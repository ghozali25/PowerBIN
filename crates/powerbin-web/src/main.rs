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
use axum::routing::{delete, get, post};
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
}

#[derive(Debug)]
struct AppState {
    config: Config,
    registry: Registry,
    workspace: Arc<Workspace>,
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
        if !list.iter().any(|d| d.slug == "acme-outfitters")
            && let Some(sample) = self.config.sample_path()
        {
            list.insert(
                0,
                Dashboard {
                    slug: "acme-outfitters".into(),
                    title: "Acme Outfitters (sample)".into(),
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
}

fn op_error_json(e: &OpError) -> Value {
    json!({"status": "error", "error": {"code": e.code.as_str(), "message": e.message, "data": e.data}})
}

fn app_error(kind: &str, message: impl Into<String>) -> Value {
    json!({"status": "error", "error": {"kind": kind, "message": message.into()}})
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
    #[serde(default)]
    params: Value,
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
    let ctx = Ctx::new(CallerKind::App).with_cancel(cancel);
    let result = state
        .registry
        .execute(&state.workspace, &req.id, req.params, &ctx)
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

fn document_views(state: &AppState, doc_id: &str) -> Result<Value, Value> {
    let entry = state
        .workspace
        .find(doc_id)
        .ok_or_else(|| app_error("noDocument", format!("no open document '{doc_id}'")))?;
    let info = path_info(&entry.path())?;
    let session = entry.session();
    let opened = session.opened();
    let mut summary = mapping::summary(&opened, entry.id(), &info);
    summary.cache = session.cache_info().map(cache_info);
    summary.on_open = open_load(session, &summary);
    // Web demo: a PBIP whose sources resolve through the server blob map
    // (the published sample) refreshes on open so visitors see data at once.
    if summary.on_open == OpenLoad::None
        && summary.counts.tables > 0
        && state.workspace.settings().blob_map.is_some()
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
    let doc_id = args
        .get("docId")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let result: Result<Value, Value> = match req.command.as_str() {
        "appVersion" => Ok(json!(env!("CARGO_PKG_VERSION"))),
        "aiDemoMode" => Ok(json!(false)),
        // No argv path on the web; the SPA auto-opens /d/<slug> instead.
        "startupPath" => Ok(Value::Null),
        "documentViews" => document_views(&state, doc_id),
        "objectDetails" => {
            let id = args.get("id").and_then(Value::as_u64).unwrap_or_default();
            match state.workspace.find(doc_id) {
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
        "tmdlView" => match state.workspace.find(doc_id) {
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
            match state.workspace.find(doc_id) {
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
        .map(|d| json!({"slug": d.slug, "title": d.title}))
        .collect();
    Json(ok(json!(list)))
}

async fn get_dashboard(
    State(state): State<Arc<AppState>>,
    UrlPath(slug): UrlPath<String>,
) -> Response {
    match state.list_dashboards().iter().find(|d| d.slug == slug) {
        Some(d) => Json(ok(
            json!({"slug": d.slug, "title": d.title, "path": d.path}),
        ))
        .into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(app_error("notFound", format!("no dashboard '{slug}'"))),
        )
            .into_response(),
    }
}

async fn publish_dashboard(
    State(state): State<Arc<AppState>>,
    multipart: Multipart,
) -> Json<Value> {
    let result = async {
        let (fields, file) = read_multipart(multipart, state.config.max_upload_bytes).await?;
        let slug = fields.get("slug").cloned().unwrap_or_default();
        if !valid_slug(&slug) {
            return Err(app_error(
                "invalidArgument",
                "slug must be lowercase letters, digits and dashes (max 64)",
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

async fn delete_dashboard(
    State(state): State<Arc<AppState>>,
    UrlPath(slug): UrlPath<String>,
) -> Response {
    let removed = {
        let mut list = lock(&state.dashboards);
        let before = list.len();
        list.retain(|d| d.slug != slug);
        before != list.len()
    };
    if !removed {
        return (
            StatusCode::NOT_FOUND,
            Json(app_error(
                "notFound",
                format!("no published dashboard '{slug}' (the bundled sample cannot be deleted)"),
            )),
        )
            .into_response();
    }
    if let Err(e) = state.save_dashboards() {
        return Json(app_error("io", format!("dashboards registry: {e}"))).into_response();
    }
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

async fn landing() -> Html<&'static str> {
    Html(LANDING_HTML)
}

async fn landing_asset(UrlPath(path): UrlPath<String>) -> Response {
    let (content_type, body) = match path.as_str() {
        "css/style.css" => ("text/css; charset=utf-8", LANDING_CSS),
        "js/main.js" | "js/scene.js" => (
            "text/javascript; charset=utf-8",
            if path == "js/main.js" {
                LANDING_MAIN_JS
            } else {
                LANDING_SCENE_JS
            },
        ),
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
    } else if path == "app" || path.starts_with("d/") || path.is_empty() {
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
    let workspace = Workspace::with_policy(policy);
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
    if let Some(map) = &blob_map
        && let Err(e) = workspace.set_default_blob_map(Some(map))
    {
        eprintln!(
            "powerbin-web: blob map {} not used: {}",
            map.display(),
            e.message
        );
    }
    let state = Arc::new(AppState {
        registry: pbi_ai::catalog(),
        workspace: Arc::new(workspace),
        requests: Mutex::new(HashMap::new()),
        dashboards: Mutex::new(dashboards),
        config,
    });
    let body_limit = state.config.max_upload_bytes + 1024 * 1024;
    let app = Router::new()
        .route("/", get(landing))
        .route("/landing/{*path}", get(landing_asset))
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
        .route(
            "/api/dashboards/{slug}",
            get(get_dashboard).delete(delete_dashboard),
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
    fn file_names_are_sanitised() {
        assert_eq!(safe_file_name("../../etc/passwd"), "passwd");
        assert_eq!(safe_file_name("My Report.pbix"), "My Report.pbix");
        assert_eq!(safe_file_name(".hidden"), "upload.pbix");
    }
}
