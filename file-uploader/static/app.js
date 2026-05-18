"use strict";

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  uploadId: null,
  dbfsPath: null,
  totalRows: 0,
  catalogs: [],
  treeData: {},   // { catalogName: { schemas: { schemaName: { tables: [] } } } }
  busy: false,
};

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const els = {
  statusDot:    $("statusDot"),
  statusText:   $("statusText"),
  catalogTree:  $("catalogTree"),
  refreshBtn:   $("refreshBtn"),
  treeSearch:   $("treeSearch"),
  // upload
  dropZone:     $("dropZone"),
  fileInput:    $("fileInput"),
  browseBtn:    $("browseBtn"),
  dzIdle:       $("dzIdle"),
  dzFile:       $("dzFile"),
  dzFileName:   $("dzFileName"),
  dzFileMeta:   $("dzFileMeta"),
  dzOverlay:    $("dzOverlay"),
  clearFileBtn: $("clearFileBtn"),
  // cards
  configCard:   $("configCard"),
  previewCard:  $("previewCard"),
  // target
  tgtCatalog:   $("tgtCatalog"),
  tgtSchema:    $("tgtSchema"),
  tgtTable:     $("tgtTable"),
  // action
  uploadBtn:    $("uploadBtn"),
  progressLog:  $("progressLog"),
  // preview
  previewBadge: $("previewBadge"),
  previewTable: $("previewTable"),
  // toast
  toastContainer: $("toastContainer"),
};

// ── API helpers ───────────────────────────────────────────────────────────────
async function apiFetch(path, options = {}) {
  const res = await fetch(path, options);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

async function apiGet(path) {
  return apiFetch(path);
}

async function apiPost(path, body) {
  return apiFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function apiUpload(file) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/preview", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

// ── Status / connection ───────────────────────────────────────────────────────
async function checkStatus() {
  els.statusDot.className = "status-dot spin";
  els.statusText.textContent = "Connecting…";
  try {
    const data = await apiGet("/api/status");
    if (data.configured) {
      els.statusDot.className = "status-dot ok";
      const hostShort = data.host.replace(/^https?:\/\//, "").split(".")[0];
      els.statusText.textContent = `${data.user} · ${hostShort}`;
      loadCatalogs();
    } else {
      els.statusDot.className = "status-dot err";
      els.statusText.textContent = "Not configured";
      renderTreeError(data.error || "Set DATABRICKS_HOST and DATABRICKS_TOKEN");
    }
  } catch (e) {
    els.statusDot.className = "status-dot err";
    els.statusText.textContent = "Connection error";
    renderTreeError(e.message);
  }
}

// ── Catalog tree ──────────────────────────────────────────────────────────────
async function loadCatalogs() {
  renderTreeLoading();
  try {
    const data = await apiGet("/api/catalogs");
    state.catalogs = data.catalogs || [];
    state.treeData = {};
    state.catalogs.forEach((c) => (state.treeData[c] = { loaded: false, schemas: {} }));
    renderTree();
  } catch (e) {
    renderTreeError(e.message);
  }
}

function renderTreeLoading() {
  els.catalogTree.innerHTML = `<div class="tree-empty"><p>Loading…</p></div>`;
}

function renderTreeError(msg) {
  els.catalogTree.innerHTML = `<div class="tree-empty"><p style="color:#f87171">⚠ ${escHtml(msg)}</p></div>`;
}

function renderTree(filter = "") {
  const lc = filter.toLowerCase();
  if (!state.catalogs.length) {
    els.catalogTree.innerHTML = `<div class="tree-empty"><p>No catalogs found</p></div>`;
    return;
  }
  const ul = document.createElement("ul");
  ul.className = "tree-node";
  state.catalogs
    .filter((c) => !lc || c.toLowerCase().includes(lc))
    .forEach((cat) => ul.appendChild(buildCatalogNode(cat, lc)));
  els.catalogTree.innerHTML = "";
  els.catalogTree.appendChild(ul);
}

function buildCatalogNode(cat, filter = "") {
  const info = state.treeData[cat] || { loaded: false, schemas: {} };
  const li = document.createElement("li");
  li.className = "tree-node";

  const row = document.createElement("div");
  row.className = "tree-row";
  row.dataset.type = "catalog";
  row.dataset.catalog = cat;
  if (info.open) row.classList.add("open");

  row.innerHTML = `
    <svg class="caret" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
      <polyline points="9 18 15 12 9 6"/>
    </svg>
    <svg class="node-icon ic-catalog" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <ellipse cx="12" cy="5" rx="9" ry="3"/>
      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/>
      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>
    </svg>
    <span class="node-label">${escHtml(cat)}</span>`;

  const children = document.createElement("ul");
  children.className = "tree-children" + (info.open ? " open" : "");

  row.addEventListener("click", async () => {
    const isOpen = children.classList.contains("open");
    if (isOpen) {
      children.classList.remove("open");
      row.classList.remove("open");
      state.treeData[cat].open = false;
    } else {
      children.classList.add("open");
      row.classList.add("open");
      state.treeData[cat].open = true;
      if (!info.loaded) {
        children.innerHTML = `<li class="tree-loading">Loading schemas…</li>`;
        await loadSchemas(cat, children, filter);
      }
    }
  });

  // populate if already loaded
  if (info.loaded) {
    buildSchemaChildren(cat, children, filter);
  }

  li.appendChild(row);
  li.appendChild(children);
  return li;
}

async function loadSchemas(cat, container, filter = "") {
  try {
    const data = await apiGet(`/api/schemas?catalog=${encodeURIComponent(cat)}`);
    const schemas = data.schemas || [];
    state.treeData[cat].loaded = true;
    schemas.forEach((s) => {
      if (!state.treeData[cat].schemas[s]) {
        state.treeData[cat].schemas[s] = { loaded: false, tables: [] };
      }
    });
    state.treeData[cat].schemaList = schemas;
    buildSchemaChildren(cat, container, filter);
  } catch (e) {
    container.innerHTML = `<li class="tree-loading" style="color:#f87171">Error: ${escHtml(e.message)}</li>`;
  }
}

function buildSchemaChildren(cat, container, filter = "") {
  const lc = filter.toLowerCase();
  const info = state.treeData[cat];
  const schemas = info.schemaList || [];
  container.innerHTML = "";
  schemas
    .filter((s) => !lc || s.toLowerCase().includes(lc) || cat.toLowerCase().includes(lc))
    .forEach((schema) => container.appendChild(buildSchemaNode(cat, schema, filter)));
}

function buildSchemaNode(cat, schema, filter = "") {
  const info = state.treeData[cat].schemas[schema] || { loaded: false, tables: [] };
  const li = document.createElement("li");
  li.className = "tree-node";

  const row = document.createElement("div");
  row.className = "tree-row";
  row.dataset.type = "schema";
  row.dataset.catalog = cat;
  row.dataset.schema = schema;
  if (info.open) row.classList.add("open");

  row.innerHTML = `
    <svg class="caret" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
      <polyline points="9 18 15 12 9 6"/>
    </svg>
    <svg class="node-icon ic-schema" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
    </svg>
    <span class="node-label">${escHtml(schema)}</span>`;

  const children = document.createElement("ul");
  children.className = "tree-children" + (info.open ? " open" : "");

  row.addEventListener("click", async (e) => {
    e.stopPropagation();
    const isOpen = children.classList.contains("open");
    if (isOpen) {
      children.classList.remove("open");
      row.classList.remove("open");
      state.treeData[cat].schemas[schema].open = false;
    } else {
      children.classList.add("open");
      row.classList.add("open");
      state.treeData[cat].schemas[schema].open = true;
      // Select schema → pre-fill target
      selectTarget(cat, schema, null);
      if (!info.loaded) {
        children.innerHTML = `<li class="tree-loading">Loading tables…</li>`;
        await loadTables(cat, schema, children);
      }
    }
  });

  if (info.loaded) buildTableChildren(cat, schema, children);

  li.appendChild(row);
  li.appendChild(children);
  return li;
}

async function loadTables(cat, schema, container) {
  try {
    const data = await apiGet(`/api/tables?catalog=${encodeURIComponent(cat)}&schema=${encodeURIComponent(schema)}`);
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
  if (!tables.length) {
    container.innerHTML = `<li class="tree-loading">No tables</li>`;
    return;
  }
  tables.forEach((tbl) => {
    const li = document.createElement("li");
    li.className = "tree-node";
    const isView = tbl.type === "VIEW";
    const row = document.createElement("div");
    row.className = "tree-row";
    row.dataset.type = "table";
    row.dataset.catalog = cat;
    row.dataset.schema = schema;
    row.dataset.table = tbl.name;
    row.innerHTML = `
      <svg width="4" height="4" viewBox="0 0 4 4" style="flex-shrink:0"><circle cx="2" cy="2" r="2" fill="currentColor" opacity=".25"/></svg>
      <svg class="node-icon ${isView ? "ic-view" : "ic-table"}" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        ${isView
          ? `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`
          : `<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/>`}
      </svg>
      <span class="node-label">${escHtml(tbl.name)}</span>`;

    row.addEventListener("click", (e) => {
      e.stopPropagation();
      selectTarget(cat, schema, tbl.name);
      // highlight
      document.querySelectorAll(".tree-row.selected").forEach((r) => r.classList.remove("selected"));
      row.classList.add("selected");
    });
    li.appendChild(row);
    container.appendChild(li);
  });
}

// ── Target selection ──────────────────────────────────────────────────────────
async function selectTarget(catalog, schema, table) {
  // Ensure config card is visible
  els.configCard.classList.remove("d-none");

  // Populate catalog dropdown if needed
  if (!els.tgtCatalog.querySelector(`option[value="${CSS.escape(catalog)}"]`)) {
    await populateCatalogDropdown();
  }
  els.tgtCatalog.value = catalog;
  await populateSchemaDropdown(catalog);
  els.tgtSchema.value = schema;
  els.tgtSchema.disabled = false;

  if (table) {
    els.tgtTable.value = table;
    document.querySelector('input[name="writeMode"][value="append"]').checked = true;
  } else {
    // schema clicked — set up for new table
    document.querySelector('input[name="writeMode"][value="create"]').checked = true;
  }
  validateUploadBtn();
}

async function populateCatalogDropdown() {
  els.tgtCatalog.innerHTML = `<option value="">Select catalog…</option>`;
  state.catalogs.forEach((c) => {
    const o = document.createElement("option");
    o.value = c;
    o.textContent = c;
    els.tgtCatalog.appendChild(o);
  });
}

async function populateSchemaDropdown(catalog) {
  els.tgtSchema.innerHTML = `<option value="">Loading…</option>`;
  els.tgtSchema.disabled = true;
  try {
    let schemas = [];
    if (state.treeData[catalog]?.loaded) {
      schemas = state.treeData[catalog].schemaList || [];
    } else {
      const data = await apiGet(`/api/schemas?catalog=${encodeURIComponent(catalog)}`);
      schemas = data.schemas || [];
    }
    els.tgtSchema.innerHTML = `<option value="">Select schema…</option>`;
    schemas.forEach((s) => {
      const o = document.createElement("option");
      o.value = s;
      o.textContent = s;
      els.tgtSchema.appendChild(o);
    });
    els.tgtSchema.disabled = false;
  } catch {
    els.tgtSchema.innerHTML = `<option value="">Error loading schemas</option>`;
  }
}

// ── File drag-and-drop ────────────────────────────────────────────────────────
function initDragDrop() {
  const dz = els.dropZone;

  dz.addEventListener("click", (e) => {
    if (e.target === els.clearFileBtn || els.clearFileBtn.contains(e.target)) return;
    if (state.uploadId) return; // already has file, let clear btn handle it
    els.fileInput.click();
  });

  els.browseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    els.fileInput.click();
  });

  els.fileInput.addEventListener("change", () => {
    if (els.fileInput.files[0]) handleFile(els.fileInput.files[0]);
  });

  els.clearFileBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    clearFile();
  });

  dz.addEventListener("dragenter", (e) => { e.preventDefault(); dz.classList.add("drag-over"); });
  dz.addEventListener("dragover",  (e) => { e.preventDefault(); dz.classList.add("drag-over"); });
  dz.addEventListener("dragleave", (e) => { if (!dz.contains(e.relatedTarget)) dz.classList.remove("drag-over"); });
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("drag-over");
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  dz.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); els.fileInput.click(); }
  });
}

// ── File handling ─────────────────────────────────────────────────────────────
async function handleFile(file) {
  clearProgress();
  state.uploadId = null;
  state.dbfsPath = null;

  // Show file name immediately
  els.dzIdle.classList.add("d-none");
  els.dzFile.classList.remove("d-none");
  els.dzFileName.textContent = file.name;
  els.dzFileMeta.textContent = "Parsing…";

  // Hide old preview
  els.previewCard.classList.add("d-none");
  els.configCard.classList.remove("d-none");

  try {
    const data = await apiUpload(file);
    state.uploadId = data.upload_id;
    state.totalRows = data.total_rows;

    els.dzFileMeta.textContent = `${fmtNum(data.total_rows)} rows · ${data.columns.length} columns`;
    els.fileInput.value = "";

    // Auto-suggest table name from filename
    if (!els.tgtTable.value) {
      els.tgtTable.value = toSnakeCase(file.name.replace(/\.[^.]+$/, ""));
    }

    renderPreview(data);
    validateUploadBtn();
  } catch (e) {
    els.dzFileMeta.textContent = `⚠ ${e.message}`;
    els.dzFile.querySelector("svg").style.color = "var(--error)";
    showToast(e.message, "error");
  }
}

function clearFile() {
  state.uploadId = null;
  state.dbfsPath = null;
  els.dzIdle.classList.remove("d-none");
  els.dzFile.classList.add("d-none");
  els.dzFile.querySelector("svg").style.color = "";
  els.dzFileName.textContent = "";
  els.dzFileMeta.textContent = "";
  els.fileInput.value = "";
  els.previewCard.classList.add("d-none");
  clearProgress();
  validateUploadBtn();
}

// ── Preview table ─────────────────────────────────────────────────────────────
function renderPreview(data) {
  els.previewCard.classList.remove("d-none");
  const note = data.total_rows > 20 ? `Showing first 20 of ${fmtNum(data.total_rows)} rows` : `${fmtNum(data.total_rows)} rows`;
  els.previewBadge.textContent = note;

  const thead = els.previewTable.querySelector("thead");
  const tbody = els.previewTable.querySelector("tbody");

  thead.innerHTML = `<tr>${data.columns.map((c) =>
    `<th><span class="col-name">${escHtml(c)}</span><span class="col-type">${escHtml(data.dtypes[c] || "")}</span></th>`
  ).join("")}</tr>`;

  tbody.innerHTML = data.preview.map((row) =>
    `<tr>${data.columns.map((c) => {
      const v = row[c];
      if (v === null || v === undefined) return `<td class="null-val">null</td>`;
      return `<td title="${escHtml(String(v))}">${escHtml(String(v))}</td>`;
    }).join("")}</tr>`
  ).join("");
}

// ── Target config events ──────────────────────────────────────────────────────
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
  document.querySelectorAll('input[name="writeMode"]').forEach((r) =>
    r.addEventListener("change", validateUploadBtn)
  );
}

function validateUploadBtn() {
  const ready = !!state.uploadId
    && !!els.tgtCatalog.value
    && !!els.tgtSchema.value
    && !!els.tgtTable.value.trim();
  els.uploadBtn.disabled = !ready || state.busy;
}

// ── Upload flow ───────────────────────────────────────────────────────────────
function initUploadBtn() {
  els.uploadBtn.addEventListener("click", runUpload);
}

async function runUpload() {
  if (state.busy) return;
  state.busy = true;
  els.uploadBtn.disabled = true;
  clearProgress();

  const catalog = els.tgtCatalog.value;
  const schema  = els.tgtSchema.value;
  const table   = els.tgtTable.value.trim();
  const mode    = document.querySelector('input[name="writeMode"]:checked').value;

  try {
    // Step 1: Upload to DBFS
    const step1 = addStep("Uploading data to staging area…", "running");
    const staged = await apiPost("/api/stage", { upload_id: state.uploadId });
    state.dbfsPath = staged.dbfs_path;
    setStep(step1, "done", "Data uploaded to staging area");

    // Step 2: Create or append Delta table
    const verb = mode === "create" ? "Creating Delta table" : "Appending to table";
    const step2 = addStep(`${verb} \`${catalog}.${schema}.${table}\`…`, "running");
    const result = await apiPost("/api/ingest", {
      upload_id: state.uploadId,
      dbfs_path: state.dbfsPath,
      catalog, schema, table, mode,
    });
    setStep(step2, "done", `${verb} complete`);

    // Success
    addBanner(result.message, "success");
    showToast(result.message, "success");

    // Refresh tree for that schema
    if (state.treeData[catalog]?.schemas[schema]) {
      state.treeData[catalog].schemas[schema].loaded = false;
    }

  } catch (e) {
    addBanner(`Error: ${e.message}`, "error");
    showToast(e.message, "error");
  } finally {
    state.busy = false;
    validateUploadBtn();
  }
}

// ── Progress log helpers ──────────────────────────────────────────────────────
function clearProgress() {
  els.progressLog.innerHTML = "";
}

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

function stepIcon(status) {
  if (status === "running") return `<div class="step-spinner"></div>`;
  if (status === "done")    return iconCheck();
  if (status === "error")   return iconX();
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/></svg>`;
}
function iconCheck() {
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`;
}
function iconX() {
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(msg, type = "info") {
  const t = document.createElement("div");
  t.className = `toast ${type}`;
  t.textContent = msg;
  els.toastContainer.appendChild(t);
  setTimeout(() => {
    t.style.opacity = "0";
    t.style.transition = "opacity .3s";
    setTimeout(() => t.remove(), 320);
  }, 4000);
}

// ── Utils ─────────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function fmtNum(n) {
  return Number(n).toLocaleString();
}

function toSnakeCase(str) {
  return str
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  initDragDrop();
  initTargetEvents();
  initUploadBtn();

  // Refresh btn
  els.refreshBtn.addEventListener("click", loadCatalogs);

  // Tree search filter
  els.treeSearch.addEventListener("input", () => {
    renderTree(els.treeSearch.value);
  });

  // Catalog dropdown on change
  await populateCatalogDropdown();

  await checkStatus();
});
