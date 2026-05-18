import os
import re
import io
import base64
import requests
import pandas as pd
from flask import Flask, render_template, jsonify, request
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

DATABRICKS_HOST  = os.environ.get("DATABRICKS_HOST", "").rstrip("/")
DATABRICKS_TOKEN = os.environ.get("DATABRICKS_TOKEN", "")


# ── File parsing helpers ──────────────────────────────────────────────────────

def sanitize_col(name):
    name = re.sub(r"[^\w]", "_", str(name).strip())
    if name and name[0].isdigit():
        name = "_" + name
    return name or "_col"


def parse_file(stream, filename):
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext in ("csv", "txt"):
        df = pd.read_csv(stream)
    elif ext == "tsv":
        df = pd.read_csv(stream, sep="\t")
    elif ext == "json":
        df = pd.read_json(stream)
    elif ext in ("jsonl", "ndjson"):
        df = pd.read_json(stream, lines=True)
    elif ext == "parquet":
        df = pd.read_parquet(stream)
    elif ext in ("xlsx", "xls"):
        df = pd.read_excel(stream)
    elif ext == "orc":
        df = pd.read_orc(stream)
    elif ext == "xml":
        df = pd.read_xml(stream)
    elif ext == "avro":
        try:
            import fastavro
            df = pd.DataFrame(list(fastavro.reader(stream)))
        except ImportError:
            raise ValueError("Avro support requires fastavro. Run: pip install fastavro")
    else:
        try:
            df = pd.read_csv(stream)
        except Exception:
            raise ValueError(f"Unsupported file format: .{ext}")
    df.columns = [sanitize_col(c) for c in df.columns]
    return df


def df_to_jsonable(df):
    rows = []
    for _, row in df.iterrows():
        r = {}
        for col, val in row.items():
            try:
                is_na = pd.isna(val)
            except Exception:
                is_na = False
            if is_na:
                r[col] = None
            elif hasattr(val, "item"):
                r[col] = val.item()
            elif hasattr(val, "isoformat"):
                r[col] = val.isoformat()
            else:
                r[col] = val
        rows.append(r)
    return rows


# ── Routes ────────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    # Host and token are passed to the template so the browser can call
    # Databricks directly (bypassing any server-side IP restrictions).
    return render_template("index.html",
                           databricks_host=DATABRICKS_HOST,
                           default_token=DATABRICKS_TOKEN)


@app.route("/api/parse", methods=["POST"])
def parse():
    """Parse the uploaded file and return a preview + parquet bytes (base64).
    All Databricks API calls happen browser-side using the user's IP."""
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400
    f = request.files["file"]
    filename = f.filename or "upload"

    try:
        df = parse_file(f.stream, filename)

        buf = io.BytesIO()
        df.to_parquet(buf, index=False)
        buf.seek(0)
        parquet_b64 = base64.b64encode(buf.read()).decode()

        return jsonify({
            "filename": filename,
            "columns": list(df.columns),
            "dtypes": {col: str(t) for col, t in df.dtypes.items()},
            "preview": df_to_jsonable(df.head(20)),
            "total_rows": len(df),
            "parquet_b64": parquet_b64,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 400


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
