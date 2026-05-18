"use strict";

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  token: "",
  warehouseId: "",
  parquetB64: null,
  totalRows: 0,
  treeData: {},
  catalogs: [],
  busy: false,
};

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const els = {
  // connection bar
  tokenInput:     $("tokenInput"),
  toggleToken:    $("toggleToken"),
  warehouseField: $("warehouseField"),
  warehouseSelect:$("warehouseSelect"),
  connectBtn:     $("connectBtn"),
  connStatus:     $("connStatus"),
  // sidebar
  sidebar:        $("sidebar"),
  sidebarToggle:  $("sidebarToggle"),
  catalogTree:    $("catalogTree"),
  refreshBtn:     $("refreshBtn"),
  treeSearch:     $("treeSearch"),
  // upload
  dropZone:       $("dropZone"),
  fileInput:      $("fileInput"),
  browseBtn:      $("browseBtn"),
  dzIdle:         $("dzIdle"),
  dzFile:         $("dzFile"),
  dzFileName:     $("dzFileName"),
  dzFileMeta:     $("dzFileMeta"),
  dzOverlay:      $("dzOverlay"),
  clearFileBtn:   $("clearFileBtn"),
  // cards
  configCard:     $("configCard"),
  previewCard:    $("previewCard"),
  // target
  tgtCatalog:     $("tgtCatalog"),
  tgtSchema:      $("tgtSchema"),
  tgtTable:       $("tgtTable"),
  // action
  uploadBtn:      $("uploadBtn"),
  progressLog:    $("progressLog"),
  // preview
  previewBadge:   $("previewBadge"),
  previewTable:   $("previewTable"),
  toastContainer: $("toastContainer"),
};

// ── Databricks API (browser → Databricks directly) ────────────────────────────
const DB = window.DATABRICKS_HOST;

async function dbFetch(method, path, body = null, params = null) {
  const url = new URL(`${DB}${path}`);
  if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const opts = {
    method,
    headers: {
      "Authorization": `Bearer ${state.token}`,
      "Content-Type":  "application/json",
    },
  };
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(url.toString(), opts);
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.message || json.error || `HTTP ${r.status}`);
  return json;
}

const dbGet  = (path, params) => dbFetch("GET",  path, null, params);
const dbPost = (path, body)   => dbFetch("POST", path, body);

// ── Connection ────────────────────────────────────────────────────────────────
async function connect() {
  const token = els.tokenInput.value.trim();
  if (!token) { showToast("Please enter your access token", "error"); return; }
  state.token = token;

  setConnStatus("loading", "Connecting…");
  els.connectBtn.disabled = true;

  try {
    const me = await dbGet("/api/2.0/preview/scim/v2/Me");
    const user = me.displayName || me.userName || "Connected";

    // Load warehouses
    const wData = await dbGet("/api/2.0/sql/warehouses");
    const warehouses = wData.warehouses || [];
    els.warehouseSelect.innerHTML = `<option value="">Select warehouse…</option>` +
      warehouses.map(w => `<option value="${w.id}">${escHtml(w.name)} (${w.state || ""})</option>`).join("");

    // Auto-select if only one, or previously saved
    if (warehouses.length === 1) {
      els.warehouseSelect.value = warehouses[0].id;
      state.warehouseId = warehouses[0].id;
    }
    els.warehouseField.style.display = "";

    setConnStatus("ok", user);
    loadCatalogs();
  } catch (e) {
    setConnStatus("err", e.message);
    showToast(`Connection failed: ${e.message}`, "error");
  } finally {
    els.connectBtn.disabled = false;
  }
}

function setConnStatus(state, msg) {
  const icons = {
    loading: `<span class="spin-sm"></span>`,
    ok:  `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#16A34A" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`,
    err: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  };
  els.connStatus.innerHTML = `${icons[state] || ""}<span>${escHtml(msg)}</span>`;
  els.connStatus.className = `conn-status ${state}`;
}

// ── Catalog tree (browser → Databricks) ──────────────────────────────────────
async function loadCatalogs() {
  renderTreeMsg("Loading catalogs…");
  try {
    const data = await dbGet("/api/2.1/unity-catalog/catalogs");
    state.catalogs = (data.catalogs || []).map(c => c.name);
    state.treeData = {};
    state.catalogs.forEach(c => (state.treeData[c] = { loaded: false, schemas: {} }));
    await populateCatalogDropdown();
    renderTree();
  } catch (e) {
    renderTreeMsg(`⚠ ${e.message}`, true);
  }
}

function renderTreeMsg(msg, isError = false) {
  els.catalogTree.innerHTML = `<div class="tree-empty"><p ${isError ? 'style="color:#f87171"' : ""}>${escHtml(msg)}</p></div>`;
}

function renderTree(filter = "") {
  const lc = filter.toLowerCase();
  if (!state.catalogs.length) { renderTreeMsg("No catalogs found"); return; }
  const ul = document.createElement("ul");
  ul.className = "tree-node";
  state.catalogs
    .filter(c => !lc || c.toLowerCase().includes(lc))
    .forEach(cat => ul.appendChild(buildCatalogNode(cat, lc)));
  els.catalogTree.innerHTML = "";
  els.catalogTree.appendChild(ul);
}

function buildCatalogNode(cat, filter = "") {
  const info = state.treeData[cat] || {};
  const li = document.createElement("li");
  li.className = "tree-node";
  const row = mkRow("catalog", cat);
  if (info.open) row.classList.add("open");
  const children = document.createElement("ul");
  children.className = "tree-children" + (info.open ? " open" : "");
  row.addEventListener("click", async () => {
    const isOpen = children.classList.contains("open");
    if (isOpen) {
      children.classList.remove("open"); row.classList.remove("open");
      state.treeData[cat].open = false;
    } else {
      children.classList.add("open"); row.classList.add("open");
      state.treeData[cat].open = true;
      if (!state.treeData[cat].loaded) {
        children.innerHTML = `<li class="tree-loading">Loading schemas…</li>`;
        await loadSchemas(cat, children, filter);
      }
    }
  });
  if (info.loaded) buildSchemaChildren(cat, children, filter);
  li.appendChild(row); li.appendChild(children);
  return li;
}

async function loadSchemas(cat, container, filter = "") {
  try {
    const data = await dbGet("/api/2.1/unity-catalog/schemas", { catalog_name: cat });
    const schemas = (data.schemas || []).map(s => s.name);
    state.treeData[cat].loaded = true;
    state.treeData[cat].schemaList = schemas;
    schemas.forEach(s => { if (!state.treeData[cat].schemas[s]) state.treeData[cat].schemas[s] = { loaded: false, tables: [] }; });
    buildSchemaChildren(cat, container, filter);
  } catch (e) {
    container.innerHTML = `<li class="tree-loading" style="color:#f87171">Error: ${escHtml(e.message)}</li>`;
  }
}

function buildSchemaChildren(cat, container, filter = "") {
  const lc = filter.toLowerCase();
  const schemas = state.treeData[cat].schemaList || [];
  container.innerHTML = "";
  schemas
    .filter(s => !lc || s.toLowerCase().includes(lc) || cat.toLowerCase().includes(lc))
    .forEach(s => container.appendChild(buildSchemaNode(cat, s, filter)));
}

function buildSchemaNode(cat, schema, filter = "") {
  const info = state.treeData[cat].schemas[schema] || {};
  const li = document.createElement("li");
  li.className = "tree-node";
  const row = mkRow("schema", schema);
  if (info.open) row.classList.add("open");
  const children = document.createElement("ul");
  children.className = "tree-children" + (info.open ? " open" : "");
  row.addEventListener("click", async (e) => {
    e.stopPropagation();
    const isOpen = children.classList.contains("open");
    if (isOpen) {
      children.classList.remove("open"); row.classList.remove("open");
      state.treeData[cat].schemas[schema].open = false;
    } else {
      children.classList.add("open"); row.classList.add("open");
      state.treeData[cat].schemas[schema].open = true;
      selectTarget(cat, schema, null);
      if (!state.treeData[cat].schemas[schema].loaded) {
        children.innerHTML = `<li class="tree-loading">Loading tables…</li>`;
        await loadTables(cat, schema, children);
      }
    }
  });
  if (info.loaded) buildTableChildren(cat, schema, children);
  li.appendChild(row); li.appendChild(children);
  return li;
}

async function loadTables(cat, schema, container) {
  try {
    const data = await dbGet("/api/2.1/unity-catalog/tables", { catalog_name: cat, schema_name: schema });
    const tables = data.tables || [];
    state.treeData[cat].schemas[schema].loaded = true;
    state.treeData[cat].schemas[schema].tables = tables;
    buildTableChildren(cat, schema, container);
  } catch (e) {
    container.innerHTML = `<li class="tree-loading" style="color:#f87171">Error: ${escHtml(e.message)}</li>`;
  }
}

function buildTableChildren(cat, schema, container) {
  const tables = state.treeData[cat].schemas[schema].tables || [];
  container.innerHTML = "";
  if (!tables.length) { container.innerHTML = `<li class="tree-loading">No tables</li>`; return; }
  tables.forEach(tbl => {
    const li = document.createElement("li");
    li.className = "tree-node";
    const isView = tbl.table_type === "VIEW";
    const row = document.createElement("div");
    row.className = "tree-row";
    row.innerHTML = `
      <svg width="4" height="4" viewBox="0 0 4 4" style="flex-shrink:0"><circle cx="2" cy="2" r="2" fill="currentColor" opacity=".25"/></svg>
      <svg class="node-icon ${isView ? "ic-view" : "ic-table"}" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        ${isView ? `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>` : `<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/>`}
      </svg>
      <span class="node-label">${escHtml(tbl.name)}</span>`;
    row.addEventListener("click", (e) => {
      e.stopPropagation();
      selectTarget(cat, schema, tbl.name);
      document.querySelectorAll(".tree-row.selected").forEach(r => r.classList.remove("selected"));
      row.classList.add("selected");
    });
    li.appendChild(row);
    container.appendChild(li);
  });
}

function mkRow(type, label) {
  const row = document.createElement("div");
  row.className = "tree-row";
  const icons = {
    catalog: `<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>`,
    schema:  `<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>`,
  };
  row.innerHTML = `
    <svg class="caret" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="9 18 15 12 9 6"/></svg>
    <svg class="node-icon ic-${type}" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${icons[type]}</svg>
    <span class="node-label">${escHtml(label)}</span>`;
  return row;
}

// ── Target selection ──────────────────────────────────────────────────────────
async function selectTarget(catalog, schema, table) {
  els.configCard.classList.remove("d-none");
  if (!els.tgtCatalog.querySelector(`option[value="${catalog}"]`)) await populateCatalogDropdown();
  els.tgtCatalog.value = catalog;
  await populateSchemaDropdown(catalog);
  els.tgtSchema.value = schema;
  els.tgtSchema.disabled = false;
  if (table) {
    els.tgtTable.value = table;
    document.querySelector('input[name="writeMode"][value="append"]').checked = true;
  } else {
    document.querySelector('input[name="writeMode"][value="create"]').checked = true;
  }
  validateUploadBtn();
}

async function populateCatalogDropdown() {
  els.tgtCatalog.innerHTML = `<option value="">Select catalog…</option>` +
    state.catalogs.map(c => `<option value="${c}">${escHtml(c)}</option>`).join("");
}

async function populateSchemaDropdown(catalog) {
  els.tgtSchema.innerHTML = `<option value="">Loading…</option>`;
  els.tgtSchema.disabled = true;
  try {
    let schemas = state.treeData[catalog]?.schemaList;
    if (!schemas) {
      const data = await dbGet("/api/2.1/unity-catalog/schemas", { catalog_name: catalog });
      schemas = (data.schemas || []).map(s => s.name);
    }
    els.tgtSchema.innerHTML = `<option value="">Select schema…</option>` +
      schemas.map(s => `<option value="${s}">${escHtml(s)}</option>`).join("");
    els.tgtSchema.disabled = false;
  } catch {
    els.tgtSchema.innerHTML = `<option value="">Error loading</option>`;
  }
}

// ── File handling (parse via Flask, upload via browser) ────────────────────────
function initDragDrop() {
  const dz = els.dropZone;
  dz.addEventListener("click", (e) => {
    if (els.clearFileBtn.contains(e.target)) return;
    if (state.parquetB64) return;
    els.fileInput.click();
  });
  els.browseBtn.addEventListener("click", (e) => { e.stopPropagation(); els.fileInput.click(); });
  els.fileInput.addEventListener("change", () => { if (els.fileInput.files[0]) handleFile(els.fileInput.files[0]); });
  els.clearFileBtn.addEventListener("click", (e) => { e.stopPropagation(); clearFile(); });
  dz.addEventListener("dragenter", (e) => { e.preventDefault(); dz.classList.add("drag-over"); });
  dz.addEventListener("dragover",  (e) => { e.preventDefault(); dz.classList.add("drag-over"); });
  dz.addEventListener("dragleave", (e) => { if (!dz.contains(e.relatedTarget)) dz.classList.remove("drag-over"); });
  dz.addEventListener("drop", (e) => {
    e.preventDefault(); dz.classList.remove("drag-over");
    if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  });
  dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); els.fileInput.click(); } });
}

async function handleFile(file) {
  clearProgress();
  state.parquetB64 = null;
  els.dzIdle.classList.add("d-none");
  els.dzFile.classList.remove("d-none");
  els.dzFileName.textContent = file.name;
  els.dzFileMeta.textContent = "Parsing…";
  els.previewCard.classList.add("d-none");
  els.configCard.classList.remove("d-none");

  try {
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch("/api/parse", { method: "POST", body: fd });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);

    state.parquetB64 = data.parquet_b64;
    state.totalRows   = data.total_rows;
    els.dzFileMeta.textContent = `${fmtNum(data.total_rows)} rows · ${data.columns.length} columns`;
    els.fileInput.value = "";

    if (!els.tgtTable.value) els.tgtTable.value = toSnakeCase(file.name.replace(/\.[^.]+$/, ""));

    renderPreview(data);
    validateUploadBtn();
  } catch (e) {
    els.dzFileMeta.textContent = `⚠ ${e.message}`;
    showToast(e.message, "error");
  }
}

function clearFile() {
  state.parquetB64 = null;
  els.dzIdle.classList.remove("d-none");
  els.dzFile.classList.add("d-none");
  els.dzFileName.textContent = "";
  els.dzFileMeta.textContent = "";
  els.fileInput.value = "";
  els.previewCard.classList.add("d-none");
  clearProgress();
  validateUploadBtn();
}

// ── Preview ───────────────────────────────────────────────────────────────────
function renderPreview(data) {
  els.previewCard.classList.remove("d-none");
  els.previewBadge.textContent = data.total_rows > 20
    ? `First 20 of ${fmtNum(data.total_rows)} rows` : `${fmtNum(data.total_rows)} rows`;
  const thead = els.previewTable.querySelector("thead");
  const tbody = els.previewTable.querySelector("tbody");
  thead.innerHTML = `<tr>${data.columns.map(c =>
    `<th><span class="col-name">${escHtml(c)}</span><span class="col-type">${escHtml(data.dtypes[c] || "")}</span></th>`
  ).join("")}</tr>`;
  tbody.innerHTML = data.preview.map(row =>
    `<tr>${data.columns.map(c => {
      const v = row[c];
      if (v === null || v === undefined) return `<td class="null-val">null</td>`;
      return `<td title="${escHtml(String(v))}">${escHtml(String(v))}</td>`;
    }).join("")}</tr>`
  ).join("");
}

// ── Upload (DBFS + SQL — all from browser) ────────────────────────────────────
function validateUploadBtn() {
  const wh = els.warehouseSelect?.value || state.warehouseId;
  const ready = !!state.token && !!wh && !!state.parquetB64
    && !!els.tgtCatalog.value && !!els.tgtSchema.value && !!els.tgtTable.value.trim();
  els.uploadBtn.disabled = !ready || state.busy;
}

async function runUpload() {
  if (state.busy) return;
  state.busy = true;
  els.uploadBtn.disabled = true;
  clearProgress();

  const warehouseId = els.warehouseSelect.value || state.warehouseId;
  const catalog = els.tgtCatalog.value;
  const schema  = els.tgtSchema.value;
  const table   = els.tgtTable.value.trim();
  const mode    = document.querySelector('input[name="writeMode"]:checked').value;

  try {
    // Step 1: Upload parquet to DBFS from browser
    const uid = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36);
    const dbfsPath = `/tmp/db_file_uploader/${uid}.parquet`;
    const step1 = addStep("Uploading data to Databricks staging…", "running");
    await uploadParquetToDbfs(dbfsPath, state.parquetB64);
    setStep(step1, "done", "Data uploaded to staging area");

    // Step 2: Execute SQL
    const verb = mode === "create" ? "Creating Delta table" : "Appending to table";
    const step2 = addStep(`${verb} \`${catalog}.${schema}.${table}\`…`, "running");
    const fullTable  = `\`${catalog}\`.\`${schema}\`.\`${table}\``;
    const parquetRef = `parquet.\`dbfs:${dbfsPath}\``;
    const sql = mode === "create"
      ? `CREATE TABLE ${fullTable} USING DELTA AS SELECT * FROM ${parquetRef}`
      : `INSERT INTO ${fullTable} SELECT * FROM ${parquetRef}`;

    await executeSqlAndWait(warehouseId, sql);
    setStep(step2, "done", `${verb} complete`);

    // Step 3: Cleanup DBFS
    try { await dbPost("/api/2.0/dbfs/delete", { path: dbfsPath, recursive: false }); } catch {}

    const msg = `Successfully ${mode === "create" ? "created" : "appended to"} \`${catalog}.${schema}.${table}\` with ${fmtNum(state.totalRows)} rows.`;
    addBanner(msg, "success");
    showToast(msg, "success");

    // Refresh that schema in the tree next time it's opened
    if (state.treeData[catalog]?.schemas[schema]) state.treeData[catalog].schemas[schema].loaded = false;

  } catch (e) {
    addBanner(`Error: ${e.message}`, "error");
    showToast(e.message, "error");
  } finally {
    state.busy = false;
    validateUploadBtn();
  }
}

async function uploadParquetToDbfs(dbfsPath, b64) {
  // Decode base64 to raw bytes
  const binary = atob(b64);
  const bytes  = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  if (bytes.length <= 1_048_576) {
    await dbPost("/api/2.0/dbfs/put", { path: dbfsPath, contents: b64, overwrite: true });
  } else {
    const resp   = await dbPost("/api/2.0/dbfs/create", { path: dbfsPath, overwrite: true });
    const handle = resp.handle;
    const chunk  = 1_048_576;
    for (let i = 0; i < bytes.length; i += chunk) {
      const slice   = bytes.slice(i, i + chunk);
      const chunkB64 = btoa(String.fromCharCode(...slice));
      await dbPost("/api/2.0/dbfs/add-block", { handle, data: chunkB64 });
    }
    await dbPost("/api/2.0/dbfs/close", { handle });
  }
}

async function executeSqlAndWait(warehouseId, sql, timeoutMs = 600_000) {
  const resp = await dbPost("/api/2.0/sql/statements", {
    warehouse_id: warehouseId, statement: sql,
    wait_timeout: "50s", on_wait_timeout: "CONTINUE",
  });
  const stmtId = resp.statement_id;
  let state2   = resp.status?.state;
  const deadline = Date.now() + timeoutMs;

  while (state2 === "PENDING" || state2 === "RUNNING") {
    if (Date.now() > deadline) throw new Error(`SQL timed out after ${timeoutMs / 1000}s`);
    await sleep(3000);
    const poll = await dbGet(`/api/2.0/sql/statements/${stmtId}`);
    state2 = poll.status?.state;
    if (state2 !== "PENDING" && state2 !== "RUNNING") {
      if (state2 !== "SUCCEEDED") throw new Error(poll.status?.error?.message || `SQL failed: ${state2}`);
      return poll;
    }
  }
  if (state2 !== "SUCCEEDED") throw new Error(`SQL failed: ${state2}`);
}

// ── Target form events ────────────────────────────────────────────────────────
function initTargetEvents() {
  els.tgtCatalog.addEventListener("change", async () => {
    const cat = els.tgtCatalog.value;
    els.tgtSchema.innerHTML = `<option value="">Select schema…</option>`;
    els.tgtSchema.disabled = true;
    if (cat) await populateSchemaDropdown(cat);
    validateUploadBtn();
  });
  els.tgtSchema.addEventListener("change", validateUploadBtn);
  els.tgtTable.addEventListener("input", validateUploadBtn);
  els.warehouseSelect.addEventListener("change", () => {
    state.warehouseId = els.warehouseSelect.value;
    validateUploadBtn();
  });
  document.querySelectorAll('input[name="writeMode"]').forEach(r => r.addEventListener("change", validateUploadBtn));
}

// ── Progress log ──────────────────────────────────────────────────────────────
function clearProgress() { els.progressLog.innerHTML = ""; }
function addStep(text, status) {
  const div = document.createElement("div");
  div.className = `log-step ${status}`;
  div.innerHTML = `<span class="step-icon">${stepIcon(status)}</span><span>${escHtml(text)}</span>`;
  els.progressLog.appendChild(div);
  return div;
}
function setStep(el, status, text) {
  el.className = `log-step ${status}`;
  el.querySelector(".step-icon").innerHTML = stepIcon(status);
  el.querySelector("span:last-child").textContent = text;
}
function addBanner(text, type) {
  const div = document.createElement("div");
  div.className = `log-step ${type}-banner`;
  div.innerHTML = `<span class="step-icon">${type === "success" ? iconCheck() : iconX()}</span><span>${escHtml(text)}</span>`;
  els.progressLog.appendChild(div);
}
function stepIcon(s) {
  if (s === "running") return `<div class="step-spinner"></div>`;
  if (s === "done")    return iconCheck();
  if (s === "error")   return iconX();
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/></svg>`;
}
function iconCheck() { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`; }
function iconX()     { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`; }

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(msg, type = "info") {
  const t = document.createElement("div");
  t.className = `toast ${type}`;
  t.textContent = msg;
  els.toastContainer.appendChild(t);
  setTimeout(() => { t.style.opacity = "0"; t.style.transition = "opacity .3s"; setTimeout(() => t.remove(), 320); }, 4500);
}

// ── Utils ─────────────────────────────────────────────────────────────────────
function escHtml(s) {
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function fmtNum(n) { return Number(n).toLocaleString(); }
function toSnakeCase(s) { return s.replace(/[^a-zA-Z0-9]+/g,"_").replace(/([a-z])([A-Z])/g,"$1_$2").toLowerCase().replace(/^_+|_+$/g,"").slice(0,64); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── Sidebar toggle ────────────────────────────────────────────────────────────
function initSidebar() {
  els.sidebarToggle.addEventListener("click", () => els.sidebar.classList.toggle("open"));
  els.refreshBtn.addEventListener("click", loadCatalogs);
  els.treeSearch.addEventListener("input", () => renderTree(els.treeSearch.value));
}

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  // Pre-fill token from server config
  if (window.DEFAULT_TOKEN) els.tokenInput.value = window.DEFAULT_TOKEN;

  els.toggleToken.addEventListener("click", () => {
    const isHidden = els.tokenInput.type === "password";
    els.tokenInput.type = isHidden ? "text" : "password";
  });
  els.connectBtn.addEventListener("click", connect);
  els.tokenInput.addEventListener("keydown", (e) => { if (e.key === "Enter") connect(); });
  els.uploadBtn.addEventListener("click", runUpload);

  initDragDrop();
  initTargetEvents();
  initSidebar();
});
