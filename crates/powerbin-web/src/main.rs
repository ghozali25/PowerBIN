//! PowerBIN web server: the same Svelte UI as the desktop app, in a plain
//! browser, over HTTP — one branch, two front ends.
//!
//! - `POST /api/ops` runs any `pbi-ops` registry command (`doc.open`,
//!   `data.refresh`, `canvas.click`, …) against a persistent
//!   [`Workspace`], exactly like the desktop app's `ops_execute` IPC;
//!   `POST /api/ops/cancel` cancels by request id.
//! - `POST /api/app` serves the app-only commands the UI needs besides the
//!   registry (document views, object details, TMDL/Format panes) from
//!   `pbi-views`, the crate extracted from the Tauri shell so both front
//!   ends return identical shapes. Desktop-only settings (blob map, recent
//!   files, auto recovery) degrade to empty/unsupported answers.
//! - Published dashboards: a JSON registry in the data dir maps
//!   `slug -> {title, path}`. `GET /` is the landing page (embedded from `landing/`,
//!   adapted from the MIT Lumen template), `GET /d/<slug>` serves
//!   the SPA which auto-opens that dashboard, `GET /api/dashboards` lists
//!   them and `POST /api/dashboards` publishes an uploaded file. The
//!   bundled Acme Outfitters sample is published by default at
//!   `/d/acme-outfitters` when present.
//! - `POST /api/upload` stores a visitor's file in the data dir and returns
//!   its server path for `doc.open`.
//!
//! Portfolio-demo security posture (no auth yet): the workspace path policy
//! restricts reads to the data dir + sample dir and writes to the data dir,
//! uploads are size-capped, slugs are validated, and publishing never
//! overwrites without an explicit flag. Bind address is configurable;
//! put it behind a reverse proxy / memory-limited container in public.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use axum::extract::{DefaultBodyLimit, Multipart, Path as UrlPath, State};
use axum::http::{StatusCode, Uri, header};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use pbi_model::{ObjectId, SourceFormat};
use pbi_ops::{CallerKind, CommandInfo, Ctx, OpError, PathPolicy, Registry, Workspace};
use pbi_session::{CacheInfo, Session};
use pbi_views::dto::{
    AutoRecoveryDto, BlobMapDto, CacheInfoDto, DocumentSummary, DocumentViewsDto, EntryKind,
    ModelAvailability, OpenLoad, RecentFileDto,
};
use pbi_views::mapping::{self, PathInfo};
use pbi_views::views;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

#[derive(Debug, Clone)]
struct Config {
    bind: String,
    data_dir: PathBuf,
    static_dir: PathBuf,
    sample_dir: Option<PathBuf>,
    max_upload_bytes: usize,
}

impl Config {
    fn from_env() -> Self {
        let max_mb: usize = std::env::var("POWERBIN_MAX_UPLOAD_MB")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(50);
        Self {
            bind: std::env::var("POWERBIN_BIND").unwrap_or_else(|_| "127.0.0.1:8080".into()),
            data_dir: std::env::var_os("POWERBIN_DATA_DIR")
                .map_or_else(|| PathBuf::from("powerbin-data"), PathBuf::from),
            static_dir: std::env::var_os("POWERBIN_STATIC_DIR")
                .map_or_else(|| PathBuf::from("app/dist"), PathBuf::from),
            sample_dir: std::env::var_os("POWERBIN_SAMPLE_DIR")
                .map(PathBuf::from)
                .or_else(|| {
                    let p = PathBuf::from("reference/examples/acme-outfitters");
                    p.is_dir().then_some(p)
                }),
            max_upload_bytes: max_mb.saturating_mul(1024 * 1024),
        }
    }

    /// The bundled sample entry (`.pbip`) inside the sample dir, if present.
    fn sample_path(&self) -> Option<PathBuf> {
        let dir = self.sample_dir.as_ref()?;
        let mut entries: Vec<PathBuf> = std::fs::read_dir(dir)
            .ok()?
            .filter_map(Result::ok)
            .map(|e| e.path())
            .filter(|p| {
                p.extension()
                    .is_some_and(|x| x.eq_ignore_ascii_case("pbip"))
            })
            .collect();
        entries.sort();
        entries.into_iter().next()
    }
}

/// One published dashboard: shareable at `/d/<slug>`.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Dashboard {
    slug: String,
    title: String,
    /// Server path of the file/folder to open (inside data or sample dir).
    path: String,
    /// Original uploaded file name (management table "Source .pbix").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    source: Option<String>,
    /// Last publish/rename time, ISO-8601 UTC (management table "Updated").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    updated: Option<String>,
}

fn now_iso() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64);
    iso_from_unix(secs)
}

#[derive(Debug)]
struct AppState {
    config: Config,
    registry: Registry,
    policy: PathPolicy,
    blob_map: Option<PathBuf>,
    /// One workspace per published slug ("" = the default /app workspace),
    /// so dashboards never replace each other for other visitors.
    workspaces: Mutex<HashMap<String, Arc<Workspace>>>,
    requests: Mutex<HashMap<String, CancellationToken>>,
    dashboards: Mutex<Vec<Dashboard>>,
}

impl AppState {
    fn dashboards_file(&self) -> PathBuf {
        self.config.data_dir.join("dashboards.json")
    }

    /// Persisted dashboards plus the default sample (unless overridden).
    fn list_dashboards(&self) -> Vec<Dashboard> {
        let mut list = lock(&self.dashboards).clone();
        if !list.iter().any(|d| d.slug == SAMPLE_SLUG)
            && let Some(sample) = self.config.sample_path()
        {
            list.insert(
                0,
                Dashboard {
                    slug: SAMPLE_SLUG.into(),
                    title: "Acme Outfitters (sample)".into(),
                    source: sample.file_name().map(|n| n.to_string_lossy().into_owned()),
                    updated: file_mtime_iso(&sample),
                    path: sample.to_string_lossy().into_owned(),
                },
            );
        }
        list
    }

    fn save_dashboards(&self) -> std::io::Result<()> {
        let list = lock(&self.dashboards).clone();
        let text = serde_json::to_string_pretty(&list).unwrap_or_else(|_| "[]".into());
        std::fs::write(self.dashboards_file(), text)
    }

    /// The published slug matching `slug` case-insensitively, if any.
    /// Slugs are stored lowercase (`valid_slug`), but a visitor typing
    /// `/d/Acme-Outfitters` or an API client sending that slug should land
    /// on the same dashboard — and, for the sample, on the same read-only
    /// gate — instead of a 404 or, worse, an ungated workspace.
    fn canonical_slug(&self, slug: &str) -> Option<String> {
        self.list_dashboards()
            .iter()
            .find(|d| d.slug.eq_ignore_ascii_case(slug))
            .map(|d| d.slug.clone())
    }

    /// The workspace of one dashboard slug (created on first use), or the
    /// default workspace when no slug is given. Unknown slugs are refused
    /// so a typo cannot mint unbounded workspaces.
    fn workspace_for(&self, slug: Option<&str>) -> Result<Arc<Workspace>, Value> {
        let key = match slug {
            None | Some("") => String::new(),
            Some(s) => match self.canonical_slug(s) {
                Some(canonical) => canonical,
                None => return Err(app_error("notFound", format!("no dashboard '{s}'"))),
            },
        };
        let key = key.as_str();
        let mut map = lock(&self.workspaces);
        if let Some(ws) = map.get(key) {
            return Ok(Arc::clone(ws));
        }
        let ws = Workspace::with_policy(self.policy.clone());
        if let Some(map_path) = &self.blob_map {
            let _ = ws.set_default_blob_map(Some(map_path));
        }
        let ws = Arc::new(ws);
        map.insert(key.to_owned(), Arc::clone(&ws));
        Ok(ws)
    }
}

/// The bundled sample's slug: read-only (no auto-save, no overwrite).
const SAMPLE_SLUG: &str = "acme-outfitters";

/// Strips server filesystem paths from a message shown in the UI: any
/// absolute Unix/Windows path (also quoted, after `=`, or with a trailing
/// `:`/`,`/`.`) and any relative path ending in a document extension
/// collapses to its file name, so an error can never leak where files
/// live on this server (`/srv/powerbin/…`). URLs are left alone.
fn sanitize_message(message: &str) -> String {
    let mut out = String::with_capacity(message.len());
    for token in message.split_inclusive(|c: char| c.is_whitespace()) {
        let trimmed = token.trim_end();
        let suffix = &token[trimmed.len()..];
        out.push_str(&sanitize_token(trimmed));
        out.push_str(suffix);
    }
    out
}

fn sanitize_token(token: &str) -> String {
    if token.contains("://") {
        return token.to_owned();
    }
    // Find where a path starts inside the token: at the start, or right
    // after a quote/bracket/`=` (`path=/srv/…`, `"/srv/…"`, `(/srv/…)`).
    let bytes = token.as_bytes();
    let mut start = None;
    for i in 0..bytes.len() {
        let prev_ok = i == 0 || matches!(bytes[i - 1], b'"' | b'\'' | b'(' | b'[' | b'=');
        let unix = bytes[i] == b'/' && prev_ok;
        let windows = prev_ok
            && i + 2 < bytes.len()
            && bytes[i].is_ascii_alphabetic()
            && bytes[i + 1] == b':'
            && (bytes[i + 2] == b'\\' || bytes[i + 2] == b'/');
        if unix || windows {
            start = Some(i);
            break;
        }
    }
    let Some(start) = start else {
        // Relative server path (`published/x/report.pbix`): only collapse
        // tokens that end in a document extension, so prose like
        // `canvas/render` survives untouched.
        let core = token
            .trim_matches(|c| matches!(c, '"' | '\'' | '(' | ')' | '[' | ']'))
            .trim_end_matches([':', ',', '.']);
        let lower = core.to_ascii_lowercase();
        let doc_ext = [".pbip", ".pbix", ".pbit", ".tmdl", ".json", ".csv", ".xlsx"]
            .iter()
            .any(|ext| lower.ends_with(ext));
        if core.contains('/') && doc_ext {
            let base = core.rsplit('/').next().unwrap_or("file");
            return token.replacen(core, base, 1);
        }
        return token.to_owned();
    };
    // The path runs until a closing delimiter; trailing sentence
    // punctuation (`/srv/x/report.pbix:`) is not part of it.
    let rest = &token[start..];
    let end = rest
        .find(|c| matches!(c, '"' | '\'' | ')' | ']' | ',' | ';'))
        .unwrap_or(rest.len());
    let path = rest[..end].trim_end_matches([':', '.']);
    let is_unix_path = path.starts_with('/') && path[1..].contains('/');
    let is_windows_path = path.len() > 3
        && path.as_bytes()[1] == b':'
        && (path.as_bytes()[2] == b'\\' || path.as_bytes()[2] == b'/');
    if !is_unix_path && !is_windows_path {
        return token.to_owned();
    }
    let base = path
        .rsplit(['/', '\\'])
        .find(|part| !part.is_empty())
        .unwrap_or("file");
    format!("{}{base}{}", &token[..start], &rest[path.len()..])
}

/// `sanitize_message` over every string in an error's structured data, so
/// a path cannot slip out beside the (already sanitised) message.
fn sanitize_value(value: &Value) -> Value {
    match value {
        Value::String(s) => Value::String(sanitize_message(s)),
        Value::Array(items) => Value::Array(items.iter().map(sanitize_value).collect()),
        Value::Object(map) => Value::Object(
            map.iter()
                .map(|(k, v)| (k.clone(), sanitize_value(v)))
                .collect(),
        ),
        other => other.clone(),
    }
}

fn op_error_json(e: &OpError) -> Value {
    json!({"status": "error", "error": {"code": e.code.as_str(), "message": sanitize_message(&e.message), "data": e.data.as_ref().map(sanitize_value)}})
}

fn app_error(kind: &str, message: impl Into<String>) -> Value {
    json!({"status": "error", "error": {"kind": kind, "message": sanitize_message(&message.into())}})
}

/// A file's modification time as ISO-8601 UTC (the landing "Updated").
fn file_mtime_iso(path: &Path) -> Option<String> {
    let modified = std::fs::metadata(path).ok()?.modified().ok()?;
    let secs = modified
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64);
    Some(iso_from_unix(secs))
}

fn iso_from_unix(secs: i64) -> String {
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60
    )
}

fn ok(data: Value) -> Value {
    json!({"status": "ok", "data": data})
}

fn to_value<T: Serialize>(v: &T) -> Value {
    serde_json::to_value(v).unwrap_or(Value::Null)
}

// ---------------------------------------------------------------------------
// Registry commands over HTTP (the desktop `ops_execute` / `ops_cancel`)
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OpsRequest {
    request_id: String,
    id: String,
    /// Published-dashboard slug whose workspace runs this (`/d/<slug>`).
    #[serde(default)]
    slug: Option<String>,
    /// Explicit Edit mode on a published dashboard; without it mutating
    /// commands are refused (view mode is the portfolio default).
    #[serde(default)]
    edit: bool,
    #[serde(default)]
    params: Value,
}

/// Why a registry command on a published dashboard is refused, if it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum OpsGate {
    Allow,
    /// The bundled sample is read-only, Edit mode or not.
    SampleReadOnly,
    /// A published dashboard in view mode (no explicit Edit).
    ViewMode,
}

/// The read-only/view gate for `POST /api/ops` on a published slug.
///
/// Rendering needs `data.refresh` (loads the tables) and `canvas.*`
/// (render, slicer, cross-filter, drill, tooltip): both are flagged
/// `mutates_document` because they change session/interaction state, but
/// they never edit the document or the published file, so they are always
/// allowed. Every other mutating command — and `doc.save`/`doc.saveAs`
/// whatever their metadata says — is refused on the bundled sample even
/// with `edit: true` (the sample workspace is shared by every visitor, so
/// in-memory edits would leak into the next visitor's view and auto-save
/// would write to a read-only volume). On any other published dashboard
/// the same commands need explicit Edit mode.
fn ops_gate(is_sample: bool, edit: bool, id: &str, mutates_document: bool) -> OpsGate {
    let view_safe = id == "data.refresh" || id.starts_with("canvas.");
    if view_safe {
        return OpsGate::Allow;
    }
    let writes = mutates_document || matches!(id, "doc.save" | "doc.saveAs");
    if !writes {
        return OpsGate::Allow;
    }
    if is_sample {
        OpsGate::SampleReadOnly
    } else if edit {
        OpsGate::Allow
    } else {
        OpsGate::ViewMode
    }
}

async fn ops_execute(
    State(state): State<Arc<AppState>>,
    Json(req): Json<OpsRequest>,
) -> Json<Value> {
    if req.request_id.is_empty() {
        return Json(op_error_json(&OpError::invalid_params(
            "the request id is empty",
        )));
    }
    let cancel = CancellationToken::new();
    {
        let mut requests = lock(&state.requests);
        if requests.contains_key(&req.request_id) {
            return Json(op_error_json(&OpError::invalid_params(format!(
                "request {} is already running",
                req.request_id
            ))));
        }
        requests.insert(req.request_id.clone(), cancel.clone());
    }
    // Progress events have no HTTP channel yet (MVP): refresh still runs,
    // the UI just gets no per-table progress in web mode.
    // Canonicalise the slug first (case-insensitive), so the gate below
    // sees the same slug the workspace lookup does: `ACME-OUTFITTERS`
    // must hit the sample's read-only gate, not slip past it.
    let slug = req
        .slug
        .as_deref()
        .map(|s| state.canonical_slug(s).unwrap_or_else(|| s.to_owned()));
    let workspace = match state.workspace_for(slug.as_deref()) {
        Ok(ws) => ws,
        Err(e) => {
            lock(&state.requests).remove(&req.request_id);
            return Json(e);
        }
    };
    // Published dashboards are gated (see `ops_gate`): the sample refuses
    // every mutating command even in Edit mode; any other published
    // dashboard refuses them in view mode and allows them (auto-save
    // included, writing back to the /data volume) in Edit mode.
    if let Some(slug) = &slug {
        let mutates = state
            .registry
            .list()
            .iter()
            .find(|spec| spec.meta.id == req.id)
            .is_some_and(|spec| spec.meta.mutates_document);
        // The sample is the bundled one only while no published dashboard
        // overrides its slug (publishing that slug is refused, but a
        // hand-edited registry could still contain it).
        let is_sample = slug == SAMPLE_SLUG
            && !lock(&state.dashboards)
                .iter()
                .any(|d| d.slug == SAMPLE_SLUG);
        let refusal = match ops_gate(is_sample, req.edit, &req.id, mutates) {
            OpsGate::Allow => None,
            OpsGate::SampleReadOnly => {
                Some("the bundled sample is read-only; publish your own copy to make changes")
            }
            OpsGate::ViewMode => {
                Some("this published dashboard is in view mode; click Edit to make changes")
            }
        };
        if let Some(message) = refusal {
            lock(&state.requests).remove(&req.request_id);
            return Json(op_error_json(&OpError::invalid_params(message)));
        }
    }
    let ctx = Ctx::new(CallerKind::App).with_cancel(cancel);
    let result = state
        .registry
        .execute(&workspace, &req.id, req.params, &ctx)
        .await;
    lock(&state.requests).remove(&req.request_id);
    Json(match result {
        Ok(data) => ok(data),
        Err(e) => op_error_json(&e),
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CancelRequest {
    request_id: String,
}

async fn ops_cancel(
    State(state): State<Arc<AppState>>,
    Json(req): Json<CancelRequest>,
) -> Json<Value> {
    let cancelled = lock(&state.requests)
        .get(&req.request_id)
        .map(|t| t.cancel())
        .is_some();
    Json(json!({"cancelled": cancelled}))
}

async fn catalog(State(state): State<Arc<AppState>>) -> Json<Value> {
    let list: Vec<Value> = state
        .registry
        .list()
        .iter()
        .map(|spec| {
            let info = CommandInfo::of(spec, false);
            json!({
                "id": info.id, "title": info.title, "summary": info.summary,
                "category": info.category.as_str(),
                "mutatesDocument": info.mutates_document,
                "longRunning": info.long_running,
                "agentSafe": info.agent_safe,
                "writesFiles": info.writes_files,
            })
        })
        .collect();
    Json(json!(list))
}

// ---------------------------------------------------------------------------
// App-only commands (the desktop IPC commands besides the registry)
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct AppRequest {
    command: String,
    #[serde(default)]
    slug: Option<String>,
    #[serde(default)]
    #[allow(dead_code)]
    edit: bool,
    #[serde(default)]
    args: Value,
}

fn path_info(path: &Path) -> Result<PathInfo, Value> {
    if path.as_os_str().is_empty() {
        return Err(app_error("invalidArgument", "path is empty"));
    }
    let abs = std::path::absolute(path)
        .map_err(|e| app_error("io", format!("{}: {e}", path.display())))?;
    let meta = std::fs::metadata(&abs)
        .map_err(|e| app_error("notFound", format!("{}: {e}", abs.display())))?;
    let (entry_kind, size_bytes) = if meta.is_file() {
        (EntryKind::File, Some(meta.len()))
    } else if meta.is_dir() {
        (EntryKind::Directory, None)
    } else {
        return Err(app_error(
            "unsupported",
            format!("{} is neither a file nor a directory", abs.display()),
        ));
    };
    Ok(PathInfo {
        file_name: abs
            .file_name()
            .map_or_else(|| abs.to_string_lossy(), |n| n.to_string_lossy())
            .into_owned(),
        path: abs.to_string_lossy().into_owned(),
        entry_kind,
        size_bytes,
    })
}

fn cache_info(info: CacheInfo) -> CacheInfoDto {
    CacheInfoDto {
        entry: info.entry,
        size_bytes: info.size,
        modified: info
            .modified
            .map(|m| m.format("%Y-%m-%dT%H:%M:%SZ").to_string()),
    }
}

fn open_load(session: &Session, summary: &DocumentSummary) -> OpenLoad {
    let format = &session.opened().document.source.format;
    if summary.model_status.availability != ModelAvailability::Local || summary.counts.tables == 0 {
        OpenLoad::None
    } else if session.is_pbix() {
        OpenLoad::Embedded
    } else if summary.cache.is_some() {
        OpenLoad::Cache
    } else if *format == SourceFormat::Pbit {
        OpenLoad::Query
    } else {
        OpenLoad::None
    }
}

fn document_views(workspace: &Workspace, doc_id: &str) -> Result<Value, Value> {
    let entry = workspace
        .find(doc_id)
        .ok_or_else(|| app_error("noDocument", format!("no open document '{doc_id}'")))?;
    // A blank (File > New) document has no file yet: its path is just the
    // name ("Untitled"), so fall back to an unsaved-file summary instead
    // of failing with "file not found".
    let info = path_info(&entry.path()).unwrap_or_else(|_| {
        let p = entry.path();
        PathInfo {
            file_name: p
                .file_name()
                .map_or_else(|| p.to_string_lossy(), |n| n.to_string_lossy())
                .into_owned(),
            path: p.to_string_lossy().into_owned(),
            entry_kind: EntryKind::File,
            size_bytes: None,
        }
    });
    let session = entry.session();
    let opened = session.opened();
    let mut summary = mapping::summary(&opened, entry.id(), &info);
    summary.cache = session.cache_info().map(cache_info);
    summary.on_open = open_load(session, &summary);
    // Web demo: a PBIP whose sources resolve through the server blob map
    // (the published sample) refreshes on open so visitors see data at once.
    if summary.on_open == OpenLoad::None
        && summary.counts.tables > 0
        && workspace.settings().blob_map.is_some()
    {
        summary.on_open = OpenLoad::Query;
    }
    Ok(to_value(&DocumentViewsDto {
        summary,
        tree: mapping::model_tree(&opened),
        reports: mapping::report_outline(&opened),
        diagnostics: mapping::diagnostics(&opened),
        detection: mapping::detection(&opened),
    }))
}

async fn app_command(
    State(state): State<Arc<AppState>>,
    Json(req): Json<AppRequest>,
) -> Json<Value> {
    let args = &req.args;
    let workspace = match state.workspace_for(req.slug.as_deref()) {
        Ok(ws) => ws,
        Err(e) => return Json(e),
    };
    let doc_id = args
        .get("docId")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let result: Result<Value, Value> = match req.command.as_str() {
        "appVersion" => Ok(json!(env!("CARGO_PKG_VERSION"))),
        "aiDemoMode" => Ok(json!(false)),
        // No argv path on the web; the SPA auto-opens /d/<slug> instead.
        "startupPath" => Ok(Value::Null),
        "documentViews" => document_views(&workspace, doc_id),
        "objectDetails" => {
            let id = args.get("id").and_then(Value::as_u64).unwrap_or_default();
            match workspace.find(doc_id) {
                None => Err(app_error(
                    "noDocument",
                    format!("no open document '{doc_id}'"),
                )),
                Some(entry) => mapping::object_details(&entry.session().opened(), ObjectId(id))
                    .map(|d| to_value(&d))
                    .ok_or_else(|| {
                        app_error(
                            "unknownObject",
                            format!("no object #{id} in the open document"),
                        )
                    }),
            }
        }
        "tmdlView" => match workspace.find(doc_id) {
            None => Err(app_error(
                "noDocument",
                format!("no open document '{doc_id}'"),
            )),
            Some(entry) => {
                let session = entry.session();
                let opened = session.opened();
                match opened.document.model.as_ref() {
                    None => Err(app_error(
                        "unsupported",
                        "the document has no local semantic model (remote or missing)",
                    )),
                    Some(model) => Ok(to_value(&views::tmdl_view(
                        &opened,
                        model,
                        session.is_document_dirty(),
                    ))),
                }
            }
        },
        "visualFormat" => {
            let id = args
                .get("id")
                .and_then(Value::as_u64)
                .and_then(|n| u32::try_from(n).ok())
                .unwrap_or_default();
            match workspace.find(doc_id) {
                None => Err(app_error(
                    "noDocument",
                    format!("no open document '{doc_id}'"),
                )),
                Some(entry) => views::find_visual(&entry.session().document().reports, id)
                    .map(|v| to_value(&views::visual_format(v)))
                    .ok_or_else(|| {
                        app_error(
                            "unknownObject",
                            format!("no visual #{id} in the open document"),
                        )
                    }),
            }
        }
        // Desktop-only settings degrade gracefully in web mode.
        "blobMap" => Ok(to_value(&BlobMapDto {
            path: None,
            from_environment: false,
            environment_variable: None,
            error: None,
        })),
        "setBlobMap" => Err(app_error(
            "unsupported",
            "blob maps are a desktop-app setting",
        )),
        "recentFiles" | "addRecentFile" | "removeRecentFile" => {
            Ok(to_value(&Vec::<RecentFileDto>::new()))
        }
        "autoRecovery" => Ok(to_value(&AutoRecoveryDto {
            enabled: false,
            available: false,
            location: None,
        })),
        "setAutoRecovery" => Err(app_error(
            "unsupported",
            "auto recovery is a desktop-app setting",
        )),
        other => Err(app_error(
            "invalidArgument",
            format!("unknown app command '{other}'"),
        )),
    };
    Json(match result {
        Ok(data) => ok(data),
        Err(e) => e,
    })
}

// ---------------------------------------------------------------------------
// Uploads and published dashboards
// ---------------------------------------------------------------------------

fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug.len() <= 64
        && slug
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !slug.starts_with('-')
        && !slug.ends_with('-')
}

/// Why a slug was refused, suggesting the lowercase form when that alone
/// would make it valid (`Sales-2026` → try `sales-2026`).
fn slug_error(slug: &str) -> String {
    let lower = slug.to_ascii_lowercase();
    if lower != slug && valid_slug(&lower) {
        format!("slug must be lowercase letters, digits and dashes (max 64); try '{lower}'")
    } else {
        "slug must be lowercase letters, digits and dashes (max 64)".into()
    }
}

fn safe_file_name(name: &str) -> String {
    let base = Path::new(name).file_name().map_or_else(
        || "upload.pbix".to_owned(),
        |n| n.to_string_lossy().into_owned(),
    );
    let cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ') {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() || cleaned.starts_with('.') {
        "upload.pbix".into()
    } else {
        cleaned
    }
}

struct UploadedFile {
    file_name: String,
    bytes: Vec<u8>,
}

/// Reads a multipart form: text fields into a map, the `file` field as bytes.
async fn read_multipart(
    mut multipart: Multipart,
    max_bytes: usize,
) -> Result<(HashMap<String, String>, Option<UploadedFile>), Value> {
    let mut fields = HashMap::new();
    let mut file = None;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| app_error("invalidArgument", format!("multipart: {e}")))?
    {
        let name = field.name().unwrap_or_default().to_owned();
        if name == "file" {
            let file_name = safe_file_name(field.file_name().unwrap_or("upload.pbix"));
            let bytes = field
                .bytes()
                .await
                .map_err(|e| app_error("invalidArgument", format!("upload: {e}")))?;
            if bytes.len() > max_bytes {
                return Err(app_error(
                    "unsupported",
                    format!("file is larger than {} MB", max_bytes / (1024 * 1024)),
                ));
            }
            file = Some(UploadedFile {
                file_name,
                bytes: bytes.to_vec(),
            });
        } else {
            let text = field
                .text()
                .await
                .map_err(|e| app_error("invalidArgument", format!("field {name}: {e}")))?;
            fields.insert(name, text);
        }
    }
    Ok((fields, file))
}

async fn upload(State(state): State<Arc<AppState>>, multipart: Multipart) -> Json<Value> {
    let result = async {
        let (_fields, file) = read_multipart(multipart, state.config.max_upload_bytes).await?;
        let file = file.ok_or_else(|| app_error("invalidArgument", "no file field"))?;
        let dir = state.config.data_dir.join("uploads");
        std::fs::create_dir_all(&dir)
            .map_err(|e| app_error("io", format!("{}: {e}", dir.display())))?;
        let unique = format!(
            "{}-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_millis()),
            file.file_name
        );
        let path = dir.join(unique);
        std::fs::write(&path, &file.bytes)
            .map_err(|e| app_error("io", format!("{}: {e}", path.display())))?;
        Ok(json!({"path": path.to_string_lossy(), "name": file.file_name}))
    }
    .await;
    Json(match result {
        Ok(data) => ok(data),
        Err(e) => e,
    })
}

async fn list_dashboards(State(state): State<Arc<AppState>>) -> Json<Value> {
    let list: Vec<Value> = state
        .list_dashboards()
        .iter()
        .map(|d| json!({"slug": d.slug, "title": d.title, "source": d.source, "updated": d.updated.clone().or_else(|| file_mtime_iso(Path::new(&d.path))), "readOnly": d.slug == SAMPLE_SLUG, "url": format!("/d/{}", d.slug)}))
        .collect();
    Json(ok(json!(list)))
}

async fn get_dashboard(
    State(state): State<Arc<AppState>>,
    UrlPath(slug): UrlPath<String>,
) -> Response {
    match state
        .list_dashboards()
        .iter()
        .find(|d| d.slug.eq_ignore_ascii_case(&slug))
    {
        Some(d) => Json(ok(
            json!({"slug": d.slug, "title": d.title, "path": d.path, "source": d.source, "updated": d.updated.clone().or_else(|| file_mtime_iso(Path::new(&d.path))), "readOnly": d.slug == SAMPLE_SLUG}),
        ))
        .into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(app_error("notFound", format!("no dashboard '{slug}'"))),
        )
            .into_response(),
    }
}

/// `GET /api/dashboards/{slug}/export`: download the dashboard's source
/// file. A `.pbix`/`.pbit` is served as-is; a PBIP project (the bundled
/// sample) is zipped (stored, no compression) with its sibling folders so
/// the download opens as a project.
async fn export_dashboard(
    State(state): State<Arc<AppState>>,
    UrlPath(slug): UrlPath<String>,
) -> Response {
    let Some(d) = state
        .list_dashboards()
        .into_iter()
        .find(|d| d.slug.eq_ignore_ascii_case(&slug))
    else {
        return (
            StatusCode::NOT_FOUND,
            Json(app_error("notFound", format!("no dashboard '{slug}'"))),
        )
            .into_response();
    };
    let path = PathBuf::from(&d.path);
    let download = |name: String, bytes: Vec<u8>| {
        (
            [
                (header::CONTENT_TYPE, "application/octet-stream".to_owned()),
                (
                    header::CONTENT_DISPOSITION,
                    format!("attachment; filename=\"{name}\""),
                ),
            ],
            bytes,
        )
            .into_response()
    };
    let is_pbip = path
        .extension()
        .is_some_and(|x| x.eq_ignore_ascii_case("pbip"));
    if !is_pbip {
        return match std::fs::read(&path) {
            Ok(bytes) => download(
                d.source
                    .clone()
                    .unwrap_or_else(|| format!("{}.pbix", d.slug)),
                bytes,
            ),
            Err(e) => (
                StatusCode::NOT_FOUND,
                Json(app_error("notFound", format!("export: {e}"))),
            )
                .into_response(),
        };
    }
    // PBIP: zip the project folder (the .pbip plus its .Report /
    // .SemanticModel siblings and data), stored entries only.
    let Some(dir) = path.parent().map(Path::to_path_buf) else {
        return (
            StatusCode::NOT_FOUND,
            Json(app_error("notFound", "export: no project folder")),
        )
            .into_response();
    };
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    let mut stack = vec![dir.clone()];
    while let Some(cur) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&cur) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                stack.push(p);
            } else if let Ok(bytes) = std::fs::read(&p)
                && let Ok(rel) = p.strip_prefix(&dir)
            {
                files.push((rel.to_string_lossy().replace('\\', "/"), bytes));
            }
        }
    }
    files.sort_by(|a, b| a.0.cmp(&b.0));
    download(format!("{}.zip", d.slug), zip_stored(&files))
}

/// Minimal ZIP writer (stored entries, CRC-32): enough for a project
/// download without a compression dependency.
fn zip_stored(files: &[(String, Vec<u8>)]) -> Vec<u8> {
    fn crc32(data: &[u8]) -> u32 {
        let mut crc = 0xFFFF_FFFFu32;
        for &b in data {
            crc ^= u32::from(b);
            for _ in 0..8 {
                crc = if crc & 1 != 0 {
                    (crc >> 1) ^ 0xEDB8_8320
                } else {
                    crc >> 1
                };
            }
        }
        !crc
    }
    let mut out: Vec<u8> = Vec::new();
    let mut central: Vec<u8> = Vec::new();
    for (name, data) in files {
        let offset = out.len() as u32;
        let crc = crc32(data);
        let size = data.len() as u32;
        out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes());
        out.extend_from_slice(&0x0800u16.to_le_bytes()); // UTF-8 names
        out.extend_from_slice(&0u16.to_le_bytes()); // stored
        out.extend_from_slice(&0u16.to_le_bytes()); // time
        out.extend_from_slice(&0x21u16.to_le_bytes()); // date 1980-01-01
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(&(name.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(data);
        central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());
        central.extend_from_slice(&0x0800u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0x21u16.to_le_bytes());
        central.extend_from_slice(&crc.to_le_bytes());
        central.extend_from_slice(&size.to_le_bytes());
        central.extend_from_slice(&size.to_le_bytes());
        central.extend_from_slice(&(name.len() as u16).to_le_bytes());
        central.extend_from_slice(&[0u8; 12]);
        central.extend_from_slice(&offset.to_le_bytes());
        central.extend_from_slice(name.as_bytes());
    }
    let central_offset = out.len() as u32;
    out.extend_from_slice(&central);
    out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    out.extend_from_slice(&[0u8; 4]);
    out.extend_from_slice(&(files.len() as u16).to_le_bytes());
    out.extend_from_slice(&(files.len() as u16).to_le_bytes());
    out.extend_from_slice(&(central.len() as u32).to_le_bytes());
    out.extend_from_slice(&central_offset.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out
}

async fn publish_dashboard(
    State(state): State<Arc<AppState>>,
    multipart: Multipart,
) -> Json<Value> {
    let result = async {
        let (fields, file) = read_multipart(multipart, state.config.max_upload_bytes).await?;
        let slug = fields.get("slug").cloned().unwrap_or_default();
        if !valid_slug(&slug) {
            return Err(app_error("invalidArgument", slug_error(&slug)));
        }
        if slug == SAMPLE_SLUG {
            return Err(app_error(
                "unsupported",
                "that slug is the bundled read-only sample; choose another slug",
            ));
        }
        let title = fields
            .get("title")
            .filter(|t| !t.trim().is_empty())
            .cloned()
            .unwrap_or_else(|| slug.clone());
        let overwrite = fields
            .get("overwrite")
            .is_some_and(|v| v == "true" || v == "1");
        let file = file.ok_or_else(|| app_error("invalidArgument", "no file field"))?;
        {
            let list = lock(&state.dashboards);
            if !overwrite && list.iter().any(|d| d.slug == slug) {
                return Err(app_error(
                    "unsupported",
                    format!("dashboard '{slug}' already exists (pass overwrite=true to replace)"),
                ));
            }
        }
        let dir = state.config.data_dir.join("published").join(&slug);
        std::fs::create_dir_all(&dir)
            .map_err(|e| app_error("io", format!("{}: {e}", dir.display())))?;
        let path = dir.join(&file.file_name);
        std::fs::write(&path, &file.bytes)
            .map_err(|e| app_error("io", format!("{}: {e}", path.display())))?;
        let dashboard = Dashboard {
            slug: slug.clone(),
            title,
            source: Some(file.file_name.clone()),
            updated: Some(now_iso()),
            path: path.to_string_lossy().into_owned(),
        };
        {
            let mut list = lock(&state.dashboards);
            list.retain(|d| d.slug != slug);
            list.push(dashboard.clone());
        }
        state
            .save_dashboards()
            .map_err(|e| app_error("io", format!("dashboards registry: {e}")))?;
        Ok(json!({"slug": dashboard.slug, "title": dashboard.title, "url": format!("/d/{slug}")}))
    }
    .await;
    Json(match result {
        Ok(data) => ok(data),
        Err(e) => e,
    })
}

#[derive(Debug, Deserialize)]
struct RenameRequest {
    title: String,
}

async fn rename_dashboard(
    State(state): State<Arc<AppState>>,
    UrlPath(slug): UrlPath<String>,
    Json(req): Json<RenameRequest>,
) -> Response {
    let title = req.title.trim().to_owned();
    if title.is_empty() || title.len() > 120 {
        return Json(app_error(
            "invalidArgument",
            "title must be 1-120 characters",
        ))
        .into_response();
    }
    // Case-insensitive like every other slug lookup; the bundled sample
    // is not in the persisted list, so it still cannot be renamed.
    let (slug, updated) = {
        let mut list = lock(&state.dashboards);
        match list.iter_mut().find(|d| d.slug.eq_ignore_ascii_case(&slug)) {
            Some(d) => {
                d.title = title.clone();
                d.updated = Some(now_iso());
                (d.slug.clone(), Some(d.updated.clone()))
            }
            None => (slug, None),
        }
    };
    match updated {
        None => (
            StatusCode::NOT_FOUND,
            Json(app_error(
                "notFound",
                format!("no published dashboard '{slug}' (the bundled sample cannot be renamed)"),
            )),
        )
            .into_response(),
        Some(updated) => match state.save_dashboards() {
            Ok(()) => Json(ok(
                json!({"slug": slug, "title": title, "updated": updated}),
            ))
            .into_response(),
            Err(e) => Json(app_error("io", format!("dashboards registry: {e}"))).into_response(),
        },
    }
}

#[derive(Debug, Deserialize)]
struct PublishPathRequest {
    slug: String,
    #[serde(default)]
    title: Option<String>,
    path: String,
    #[serde(default)]
    overwrite: bool,
}

/// Share > Publish from inside the app: publish the currently open
/// document (already a server path: an upload or a published file) under
/// a slug, copying it into `published/<slug>/` so it stands alone.
async fn publish_from_path(
    State(state): State<Arc<AppState>>,
    Json(req): Json<PublishPathRequest>,
) -> Json<Value> {
    let result = (|| -> Result<Value, Value> {
        if !valid_slug(&req.slug) {
            return Err(app_error("invalidArgument", slug_error(&req.slug)));
        }
        if req.slug == SAMPLE_SLUG {
            return Err(app_error(
                "unsupported",
                "that slug is the bundled read-only sample; choose another slug",
            ));
        }
        let src = PathBuf::from(&req.path);
        let canon = src
            .canonicalize()
            .map_err(|e| app_error("notFound", format!("{}: {e}", src.display())))?;
        let inside = [
            &state.config.data_dir,
            state
                .config
                .sample_dir
                .as_ref()
                .unwrap_or(&state.config.data_dir),
        ]
        .iter()
        .filter_map(|r| r.canonicalize().ok())
        .any(|root| canon.starts_with(&root));
        if !inside {
            return Err(app_error(
                "pathDenied",
                "only files already on this server can be published",
            ));
        }
        {
            let list = lock(&state.dashboards);
            if !req.overwrite && list.iter().any(|d| d.slug == req.slug) {
                return Err(app_error(
                    "unsupported",
                    format!(
                        "dashboard '{}' already exists (pass overwrite=true to replace)",
                        req.slug
                    ),
                ));
            }
        }
        let file_name = safe_file_name(&canon.file_name().map_or_else(
            || "dashboard.pbix".into(),
            |n| n.to_string_lossy().into_owned(),
        ));
        let dir = state.config.data_dir.join("published").join(&req.slug);
        std::fs::create_dir_all(&dir)
            .map_err(|e| app_error("io", format!("{}: {e}", dir.display())))?;
        let dest = dir.join(&file_name);
        if canon.is_dir() {
            copy_dir(&canon, &dest).map_err(|e| app_error("io", e))?;
        } else if canon != dest.canonicalize().unwrap_or_default() {
            std::fs::copy(&canon, &dest)
                .map_err(|e| app_error("io", format!("{}: {e}", dest.display())))?;
            // A .pbip project is more than its file: copy the sibling
            // .Report/.SemanticModel folders too, or the published
            // dashboard cannot reopen.
            if canon.extension().is_some_and(|e| e == "pbip")
                && let (Some(parent), Some(stem)) =
                    (canon.parent(), canon.file_stem().and_then(|n| n.to_str()))
            {
                for suffix in ["Report", "SemanticModel"] {
                    let sibling = parent.join(format!("{stem}.{suffix}"));
                    if sibling.is_dir() {
                        copy_dir(&sibling, &dir.join(format!("{stem}.{suffix}")))
                            .map_err(|e| app_error("io", e))?;
                    }
                }
            }
        }
        let dashboard = Dashboard {
            slug: req.slug.clone(),
            title: req
                .title
                .filter(|t| !t.trim().is_empty())
                .unwrap_or_else(|| req.slug.clone()),
            source: Some(file_name),
            updated: Some(now_iso()),
            path: dest.to_string_lossy().into_owned(),
        };
        {
            let mut list = lock(&state.dashboards);
            list.retain(|d| d.slug != req.slug);
            list.push(dashboard.clone());
        }
        lock(&state.workspaces).remove(&req.slug);
        state
            .save_dashboards()
            .map_err(|e| app_error("io", format!("dashboards registry: {e}")))?;
        Ok(
            json!({"slug": dashboard.slug, "title": dashboard.title, "url": format!("/d/{}", req.slug)}),
        )
    })();
    Json(match result {
        Ok(data) => ok(data),
        Err(e) => e,
    })
}

fn copy_dir(src: &Path, dest: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dest).map_err(|e| format!("{}: {e}", dest.display()))?;
    for entry in std::fs::read_dir(src).map_err(|e| format!("{}: {e}", src.display()))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let to = dest.join(entry.file_name());
        if entry.path().is_dir() {
            copy_dir(&entry.path(), &to)?;
        } else {
            std::fs::copy(entry.path(), &to).map_err(|e| format!("{}: {e}", to.display()))?;
        }
    }
    Ok(())
}

/// Manual save target for a new, unpublished document: a fresh folder
/// under `drafts/` in the data dir for `doc.saveAs`.
async fn new_draft(State(state): State<Arc<AppState>>) -> Json<Value> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis());
    let dir = state.config.data_dir.join("drafts").join(stamp.to_string());
    match std::fs::create_dir_all(&dir) {
        Ok(()) => Json(ok(json!({"dir": dir.to_string_lossy()}))),
        Err(e) => Json(app_error("io", format!("{}: {e}", dir.display()))),
    }
}

async fn delete_dashboard(
    State(state): State<Arc<AppState>>,
    UrlPath(slug): UrlPath<String>,
) -> Response {
    // Resolve case-insensitively against the persisted list and delete by
    // the canonical slug only: the raw URL segment never reaches the
    // filesystem path below. The sample is not persisted, so it still
    // cannot be deleted.
    let slug = {
        let mut list = lock(&state.dashboards);
        match list
            .iter()
            .find(|d| d.slug.eq_ignore_ascii_case(&slug))
            .map(|d| d.slug.clone())
        {
            Some(canonical) => {
                list.retain(|d| d.slug != canonical);
                Some(canonical)
            }
            None => None,
        }
    };
    let Some(slug) = slug else {
        return (
            StatusCode::NOT_FOUND,
            Json(app_error(
                "notFound",
                "no published dashboard with that slug (the bundled sample cannot be deleted)",
            )),
        )
            .into_response();
    };
    if let Err(e) = state.save_dashboards() {
        return Json(app_error("io", format!("dashboards registry: {e}"))).into_response();
    }
    lock(&state.workspaces).remove(&slug);
    let dir = state.config.data_dir.join("published").join(&slug);
    let _ = std::fs::remove_dir_all(&dir);
    Json(ok(json!({"slug": slug, "deleted": true}))).into_response()
}

async fn sample(State(state): State<Arc<AppState>>) -> Response {
    match state.config.sample_path() {
        Some(path) => Json(ok(json!({"path": path.to_string_lossy()}))).into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(app_error("notFound", "no bundled sample on this server")),
        )
            .into_response(),
    }
}

// ---------------------------------------------------------------------------
// Landing page + static SPA
// ---------------------------------------------------------------------------

/// Landing page assets, embedded in the binary (adapted from the
/// MIT-licensed Lumen template; see `landing/LICENSE-lumen`).
/// Git commit this binary was built from, stamped at Docker build time via
/// `--build-arg POWERBIN_COMMIT=$(git rev-parse --short HEAD)`. Lets a deploy
/// be verified from `/api/version` alone, since the crate version rarely
/// changes between deploys. `"unknown"` for local builds without the arg.
const BUILD_COMMIT: &str = match option_env!("POWERBIN_COMMIT") {
    Some(commit) if !commit.is_empty() => commit,
    _ => "unknown",
};

const LANDING_HTML: &str = include_str!("../landing/index.html");
const LANDING_CSS: &str = include_str!("../landing/css/style.css");
const LANDING_MAIN_JS: &str = include_str!("../landing/js/main.js");
const LANDING_SCENE_JS: &str = include_str!("../landing/js/scene.js");
const LANDING_SWAL_JS: &str = include_str!("../landing/js/sweetalert2.min.js");

/// Documentation catalog ported from ali's PowerBA: Visuals and Designs
/// are separate pages, both in the landing design system (same header,
/// footer, colors and typography), embedded.
const DOCS_VISUALS: &str = include_str!("../docs/visuals.html");
const DOCS_DESIGNS: &str = include_str!("../docs/designs.html");
const WORLD_GEOJSON: &str = include_str!("../docs/world.geo.json");

async fn docs_asset(UrlPath(path): UrlPath<String>) -> Response {
    let (content_type, body): (&str, &str) = match path.as_str() {
        "js/bklit-charts.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../docs/js/bklit-charts.js"),
        ),
        "js/bklit-catalog.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../docs/js/bklit-catalog.js"),
        ),
        "js/powerba-anim.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../docs/js/powerba-anim.js"),
        ),
        "js/powerba-ui.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../docs/js/powerba-ui.js"),
        ),
        "css/bklit.css" => (
            "text/css; charset=utf-8",
            include_str!("../docs/css/bklit.css"),
        ),
        "css/powerba-ui.css" => (
            "text/css; charset=utf-8",
            include_str!("../docs/css/powerba-ui.css"),
        ),
        _ => return (StatusCode::NOT_FOUND, "not found").into_response(),
    };
    ([(header::CONTENT_TYPE, content_type)], body).into_response()
}

async fn landing() -> Html<&'static str> {
    Html(LANDING_HTML)
}

async fn landing_asset(UrlPath(path): UrlPath<String>) -> Response {
    let (content_type, body) = match path.as_str() {
        "css/style.css" => ("text/css; charset=utf-8", LANDING_CSS),
        "js/main.js" => ("text/javascript; charset=utf-8", LANDING_MAIN_JS),
        "js/scene.js" => ("text/javascript; charset=utf-8", LANDING_SCENE_JS),
        "js/sweetalert2.min.js" => ("text/javascript; charset=utf-8", LANDING_SWAL_JS),
        _ => return (StatusCode::NOT_FOUND, "not found").into_response(),
    };
    ([(header::CONTENT_TYPE, content_type)], body).into_response()
}

fn content_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|x| x.to_str())
        .unwrap_or_default()
    {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "map" => "application/json",
        _ => "application/octet-stream",
    }
}

/// Static files from the SPA build; `/app` and `/d/<slug>` fall back to
/// `index.html` so the SPA can route (and auto-open the slug) itself.
async fn static_file(State(state): State<Arc<AppState>>, uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let candidate = state.config.static_dir.join(path);
    // Traversal guard: only serve inside the static dir.
    let inside = candidate
        .canonicalize()
        .ok()
        .zip(state.config.static_dir.canonicalize().ok())
        .is_some_and(|(c, root)| c.starts_with(root) && c.is_file());
    let file = if inside {
        candidate
    } else if let Some(slug) = path.strip_prefix("d/") {
        // Slugs are lowercase; a case-variant address redirects to the
        // canonical one instead of 404ing.
        if let Some(canonical) = state.canonical_slug(slug)
            && canonical != slug
        {
            let query = uri.query().map_or_else(String::new, |q| format!("?{q}"));
            return (
                StatusCode::PERMANENT_REDIRECT,
                [(header::LOCATION, format!("/d/{canonical}{query}"))],
            )
                .into_response();
        }
        if !state.list_dashboards().iter().any(|d| d.slug == slug) {
            return (
                StatusCode::NOT_FOUND,
                Html(
                    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Dashboard not found · PowerBIN</title><link rel=\"stylesheet\" href=\"/landing/css/style.css\"></head><body><main><section class=\"hero\"><div class=\"wrap hero-inner\"><div class=\"hero-copy\"><h1 class=\"display\">Dashboard <em>not found.</em></h1><p class=\"lead\">No dashboard is published at that address. It may have been renamed or deleted.</p><div class=\"hero-ctas\"><a href=\"/\" class=\"btn btn-primary btn-lg\">All dashboards</a></div></div></div></section></main></body></html>".to_string()),
            )
                .into_response();
        }
        state.config.static_dir.join("index.html")
    } else if path == "app" || path.is_empty() {
        state.config.static_dir.join("index.html")
    } else {
        return (StatusCode::NOT_FOUND, "not found").into_response();
    };
    match tokio::fs::read(&file).await {
        Ok(bytes) => ([(header::CONTENT_TYPE, content_type(&file))], bytes).into_response(),
        Err(_) => (
            StatusCode::NOT_FOUND,
            "frontend build not found (run `npm run build` in app/ or set POWERBIN_STATIC_DIR)",
        )
            .into_response(),
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::from_env();
    std::fs::create_dir_all(&config.data_dir)?;
    let data_dir = std::path::absolute(&config.data_dir)?;
    let sample_dir = config
        .sample_dir
        .as_ref()
        .and_then(|p| std::path::absolute(p).ok())
        .filter(|p| p.is_dir());
    let mut read_roots = vec![data_dir.clone()];
    if let Some(sample) = &sample_dir {
        read_roots.push(sample.clone());
    }
    let policy = PathPolicy::restricted(read_roots, [data_dir.clone()])
        .map_err(|e| format!("path policy: {}", e.message))?
        .with_base_dir(data_dir.clone());
    let config = Config {
        data_dir,
        sample_dir,
        ..config
    };
    let dashboards: Vec<Dashboard> =
        std::fs::read_to_string(config.data_dir.join("dashboards.json"))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
    // Offline blob sources: POWERBIN_BLOB_MAP, else the sample's own
    // blob-map.json so the published sample refreshes with data.
    let blob_map = std::env::var_os("POWERBIN_BLOB_MAP")
        .map(PathBuf::from)
        .or_else(|| {
            config
                .sample_dir
                .as_ref()
                .map(|d| d.join("blob-map.json"))
                .filter(|p| p.is_file())
        });
    if let Some(map) = &blob_map {
        // Validate once at startup; each slug workspace applies it on creation.
        let probe = Workspace::with_policy(policy.clone());
        if let Err(e) = probe.set_default_blob_map(Some(map)) {
            eprintln!(
                "powerbin-web: blob map {} not used: {}",
                map.display(),
                e.message
            );
        }
    }
    let state = Arc::new(AppState {
        registry: pbi_ai::catalog(),
        policy,
        blob_map,
        workspaces: Mutex::new(HashMap::new()),
        requests: Mutex::new(HashMap::new()),
        dashboards: Mutex::new(dashboards),
        config,
    });
    let body_limit = state.config.max_upload_bytes + 1024 * 1024;
    let app = Router::new()
        .route("/", get(landing))
        .route("/landing/{*path}", get(landing_asset))
        .route("/visuals", get(|| async { Html(DOCS_VISUALS) }))
        .route("/designs", get(|| async { Html(DOCS_DESIGNS) }))
        .route("/docs-assets/{*path}", get(docs_asset))
        .route(
            "/assets/world.geo.json",
            get(|| async {
                (
                    [(axum::http::header::CONTENT_TYPE, "application/geo+json")],
                    WORLD_GEOJSON,
                )
            }),
        )
        .route(
            "/api/version",
            get(|| async {
                Json(json!({
                    "name": "powerbin-web",
                    "version": env!("CARGO_PKG_VERSION"),
                    "commit": BUILD_COMMIT,
                }))
            }),
        )
        .route("/api/catalog", get(catalog))
        .route("/api/ops", post(ops_execute))
        .route("/api/ops/cancel", post(ops_cancel))
        .route("/api/app", post(app_command))
        .route("/api/upload", post(upload))
        .route("/api/sample", get(sample))
        .route(
            "/api/dashboards",
            get(list_dashboards).post(publish_dashboard),
        )
        .route("/api/dashboards/from-path", post(publish_from_path))
        .route("/api/drafts/new", post(new_draft))
        .route("/api/dashboards/{slug}/export", get(export_dashboard))
        .route(
            "/api/dashboards/{slug}",
            get(get_dashboard)
                .delete(delete_dashboard)
                .patch(rename_dashboard),
        )
        .route(
            "/api/startup-path",
            get(|| async { Json(json!({"path": null})) }),
        )
        .fallback(static_file)
        .layer(DefaultBodyLimit::max(body_limit))
        .with_state(Arc::clone(&state));
    let listener = tokio::net::TcpListener::bind(&state.config.bind).await?;
    println!(
        "powerbin-web {} listening on http://{} (data: {}, static: {})",
        env!("CARGO_PKG_VERSION"),
        state.config.bind,
        state.config.data_dir.display(),
        state.config.static_dir.display()
    );
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs_are_validated() {
        assert!(valid_slug("acme-outfitters"));
        assert!(valid_slug("sales2026"));
        assert!(!valid_slug(""));
        assert!(!valid_slug("Acme"));
        assert!(!valid_slug("-acme"));
        assert!(!valid_slug("acme-"));
        assert!(!valid_slug("../etc"));
        assert!(!valid_slug("a b"));
    }

    #[test]
    fn server_paths_never_reach_the_ui() {
        assert_eq!(
            sanitize_message("cannot write /srv/powerbin/sample/AcmeOutfitters.pbip: read-only"),
            "cannot write AcmeOutfitters.pbip: read-only"
        );
        assert_eq!(
            sanitize_message(r"failed C:\data\published\x\report.pbix today"),
            "failed report.pbix today"
        );
        assert_eq!(sanitize_message("no dashboard 'x'"), "no dashboard 'x'");
        // Quoted, assigned, colon-suffixed and relative paths collapse too.
        assert_eq!(
            sanitize_message("cannot open \"/srv/powerbin/sample/Acme.pbip\" today"),
            "cannot open \"Acme.pbip\" today"
        );
        assert_eq!(
            sanitize_message("write path=/srv/powerbin/data/published/x: denied"),
            "write path=x: denied"
        );
        assert_eq!(
            sanitize_message("failed published/sales-2026/report.pbix: denied"),
            "failed report.pbix: denied"
        );
        // URLs and prose with slashes are not paths.
        assert_eq!(
            sanitize_message("see https://example.com/d/acme-outfitters for canvas/render"),
            "see https://example.com/d/acme-outfitters for canvas/render"
        );
        // Structured error data is sanitised beside the message.
        assert_eq!(
            sanitize_value(&json!({"path": "/srv/powerbin/sample/Acme.pbip", "n": 1})),
            json!({"path": "Acme.pbip", "n": 1})
        );
        assert_eq!(iso_from_unix(0), "1970-01-01T00:00:00Z");
        assert_eq!(iso_from_unix(1_767_225_600), "2026-01-01T00:00:00Z");
    }

    #[test]
    fn sample_gate_refuses_mutations_even_in_edit_mode() {
        // Mutating commands: refused on the sample whatever `edit` says.
        for edit in [false, true] {
            for id in [
                "model.measure.update",
                "data.loadCsv",
                "doc.applyEdits",
                "doc.undo",
                "doc.close",
                "doc.save",
                "doc.saveAs",
            ] {
                assert_eq!(
                    ops_gate(true, edit, id, true),
                    OpsGate::SampleReadOnly,
                    "{id} edit={edit}"
                );
            }
            // Rendering/interaction stays allowed on the sample.
            for id in ["data.refresh", "canvas.render", "canvas.setSlicer"] {
                assert_eq!(ops_gate(true, edit, id, true), OpsGate::Allow, "{id}");
            }
            // Reads stay allowed.
            assert_eq!(ops_gate(true, edit, "doc.open", false), OpsGate::Allow);
            assert_eq!(ops_gate(true, edit, "doc.inspect", false), OpsGate::Allow);
        }
        // Save is refused even if its metadata ever stops flagging it.
        assert_eq!(
            ops_gate(true, true, "doc.save", false),
            OpsGate::SampleReadOnly
        );
    }

    #[test]
    fn published_gate_needs_edit_mode_for_mutations() {
        // View mode: mutations and saves refused, rendering allowed.
        assert_eq!(
            ops_gate(false, false, "model.measure.update", true),
            OpsGate::ViewMode
        );
        assert_eq!(ops_gate(false, false, "doc.save", true), OpsGate::ViewMode);
        assert_eq!(
            ops_gate(false, false, "doc.saveAs", false),
            OpsGate::ViewMode
        );
        assert_eq!(ops_gate(false, false, "data.refresh", true), OpsGate::Allow);
        assert_eq!(ops_gate(false, false, "canvas.click", true), OpsGate::Allow);
        assert_eq!(ops_gate(false, false, "doc.open", false), OpsGate::Allow);
        // Edit mode: everything allowed (auto-save writes back).
        assert_eq!(
            ops_gate(false, true, "model.measure.update", true),
            OpsGate::Allow
        );
        assert_eq!(ops_gate(false, true, "doc.save", true), OpsGate::Allow);
        assert_eq!(ops_gate(false, true, "doc.saveAs", true), OpsGate::Allow);
    }

    #[test]
    fn slug_errors_suggest_the_lowercase_form() {
        assert_eq!(
            slug_error("Sales-2026"),
            "slug must be lowercase letters, digits and dashes (max 64); try 'sales-2026'"
        );
        assert_eq!(
            slug_error("a b"),
            "slug must be lowercase letters, digits and dashes (max 64)"
        );
    }

    #[test]
    fn file_names_are_sanitised() {
        assert_eq!(safe_file_name("../../etc/passwd"), "passwd");
        assert_eq!(safe_file_name("My Report.pbix"), "My Report.pbix");
        assert_eq!(safe_file_name(".hidden"), "upload.pbix");
    }
}
