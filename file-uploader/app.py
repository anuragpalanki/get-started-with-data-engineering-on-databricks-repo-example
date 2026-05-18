import os
import re
import io
import uuid
import time
import base64
import requests
import pandas as pd
from flask import Flask, render_template, jsonify, request
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

DATABRICKS_HOST = os.environ.get("DATABRICKS_HOST", "").rstrip("/")
DATABRICKS_TOKEN = os.environ.get("DATABRICKS_TOKEN", "")
DATABRICKS_WAREHOUSE_ID = os.environ.get("DATABRICKS_WAREHOUSE_ID", "")

TEMP_DIR = "/tmp/db_file_uploader"
os.makedirs(TEMP_DIR, exist_ok=True)


# ── Databricks REST helpers ───────────────────────────────────────────────────

def _headers():
    return {"Authorization": f"Bearer {DATABRICKS_TOKEN}", "Content-Type": "application/json"}


def db_get(path, params=None):
    r = requests.get(f"{DATABRICKS_HOST}{path}", headers=_headers(), params=params, timeout=30)
    r.raise_for_status()
    return r.json()


def db_post(path, body=None):
    r = requests.post(f"{DATABRICKS_HOST}{path}", headers=_headers(), json=body, timeout=120)
    r.raise_for_status()
    return r.json()


def get_warehouse_id():
    if DATABRICKS_WAREHOUSE_ID:
        return DATABRICKS_WAREHOUSE_ID
    data = db_get("/api/2.0/sql/warehouses")
    warehouses = data.get("warehouses", [])
    if not warehouses:
        raise ValueError("No SQL warehouses found. Please set DATABRICKS_WAREHOUSE_ID.")
    running = [w for w in warehouses if w.get("state") == "RUNNING"]
    return (running or warehouses)[0]["id"]


def upload_to_dbfs(dbfs_path, data_bytes):
    if len(data_bytes) <= 1_048_576:
        db_post("/api/2.0/dbfs/put", {
            "path": dbfs_path,
            "contents": base64.b64encode(data_bytes).decode(),
            "overwrite": True,
        })
    else:
        resp = db_post("/api/2.0/dbfs/create", {"path": dbfs_path, "overwrite": True})
        handle = resp["handle"]
        chunk = 1_048_576
        for i in range(0, len(data_bytes), chunk):
            db_post("/api/2.0/dbfs/add-block", {
                "handle": handle,
                "data": base64.b64encode(data_bytes[i : i + chunk]).decode(),
            })
        db_post("/api/2.0/dbfs/close", {"handle": handle})


def execute_sql(sql, timeout=600):
    wh_id = get_warehouse_id()
    resp = db_post("/api/2.0/sql/statements", {
        "warehouse_id": wh_id,
        "statement": sql,
        "wait_timeout": "50s",
        "on_wait_timeout": "CONTINUE",
    })
    stmt_id = resp["statement_id"]
    state = resp["status"]["state"]

    deadline = time.time() + timeout
    while state in ("PENDING", "RUNNING"):
        if time.time() > deadline:
            raise TimeoutError(f"SQL timed out after {timeout}s")
        time.sleep(3)
        resp = db_get(f"/api/2.0/sql/statements/{stmt_id}")
        state = resp["status"]["state"]

    if state != "SUCCEEDED":
        err = resp.get("status", {}).get("error", {})
        raise RuntimeError(err.get("message", f"SQL failed with state: {state}"))


# ── File parsing ──────────────────────────────────────────────────────────────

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
    return render_template("index.html")


@app.route("/api/status")
def status():
    if not DATABRICKS_HOST or not DATABRICKS_TOKEN:
        return jsonify({"configured": False, "error": "DATABRICKS_HOST and DATABRICKS_TOKEN must be set"})
    try:
        me = db_get("/api/2.0/preview/scim/v2/Me")
        return jsonify({
            "configured": True,
            "host": DATABRICKS_HOST,
            "user": me.get("displayName") or me.get("userName", ""),
        })
    except Exception as e:
        return jsonify({"configured": False, "error": str(e)})


@app.route("/api/catalogs")
def catalogs():
    try:
        data = db_get("/api/2.1/unity-catalog/catalogs")
        return jsonify({"catalogs": [c["name"] for c in data.get("catalogs", [])]})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/schemas")
def schemas():
    catalog = request.args.get("catalog")
    if not catalog:
        return jsonify({"error": "catalog is required"}), 400
    try:
        data = db_get("/api/2.1/unity-catalog/schemas", params={"catalog_name": catalog})
        return jsonify({"schemas": [s["name"] for s in data.get("schemas", [])]})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/tables")
def tables():
    catalog = request.args.get("catalog")
    schema = request.args.get("schema")
    if not catalog or not schema:
        return jsonify({"error": "catalog and schema are required"}), 400
    try:
        data = db_get("/api/2.1/unity-catalog/tables", params={"catalog_name": catalog, "schema_name": schema})
        return jsonify({"tables": [
            {"name": t["name"], "type": t.get("table_type", ""), "format": t.get("data_source_format", "")}
            for t in data.get("tables", [])
        ]})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/preview", methods=["POST"])
def preview():
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400
    f = request.files["file"]
    filename = f.filename or "upload"

    try:
        df = parse_file(f.stream, filename)
        upload_id = str(uuid.uuid4())
        df.to_parquet(os.path.join(TEMP_DIR, f"{upload_id}.parquet"), index=False)

        return jsonify({
            "upload_id": upload_id,
            "filename": filename,
            "columns": list(df.columns),
            "dtypes": {col: str(t) for col, t in df.dtypes.items()},
            "preview": df_to_jsonable(df.head(20)),
            "total_rows": len(df),
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 400


@app.route("/api/stage", methods=["POST"])
def stage():
    """Upload the temporary local parquet to DBFS."""
    data = request.json
    upload_id = data.get("upload_id")
    if not upload_id:
        return jsonify({"error": "upload_id is required"}), 400

    local_path = os.path.join(TEMP_DIR, f"{upload_id}.parquet")
    if not os.path.exists(local_path):
        return jsonify({"error": "Upload session not found or expired. Please re-upload the file."}), 400

    try:
        with open(local_path, "rb") as fh:
            parquet_bytes = fh.read()

        dbfs_path = f"/tmp/db_file_uploader/{upload_id}.parquet"
        upload_to_dbfs(dbfs_path, parquet_bytes)
        return jsonify({"dbfs_path": dbfs_path})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/ingest", methods=["POST"])
def ingest():
    """Execute CREATE TABLE or INSERT INTO from a staged DBFS parquet."""
    data = request.json
    upload_id = data.get("upload_id")
    dbfs_path = data.get("dbfs_path")
    catalog = data.get("catalog")
    schema = data.get("schema")
    table = data.get("table", "").strip()
    mode = data.get("mode", "create")

    if not all([upload_id, dbfs_path, catalog, schema, table]):
        return jsonify({"error": "upload_id, dbfs_path, catalog, schema, and table are required"}), 400

    local_path = os.path.join(TEMP_DIR, f"{upload_id}.parquet")

    try:
        row_count = pd.read_parquet(local_path).shape[0] if os.path.exists(local_path) else "?"

        full_table = f"`{catalog}`.`{schema}`.`{table}`"
        parquet_ref = f"parquet.`dbfs:{dbfs_path}`"

        if mode == "create":
            sql = f"CREATE TABLE {full_table} USING DELTA AS SELECT * FROM {parquet_ref}"
        else:
            sql = f"INSERT INTO {full_table} SELECT * FROM {parquet_ref}"

        execute_sql(sql)

        # cleanup
        for cleanup in [
            lambda: db_post("/api/2.0/dbfs/delete", {"path": dbfs_path, "recursive": False}),
            lambda: os.remove(local_path),
        ]:
            try:
                cleanup()
            except Exception:
                pass

        verb = "created" if mode == "create" else "appended to"
        return jsonify({
            "success": True,
            "message": f"Successfully {verb} `{catalog}`.`{schema}`.`{table}` with {row_count:,} rows.",
            "table": f"{catalog}.{schema}.{table}",
            "rows": row_count,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
