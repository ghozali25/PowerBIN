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
//! - `POST /api/import-url` downloads a Google Sheets / Excel online share
//!   link (those hosts only, redirects re-checked) into the uploads dir so
//!   Get data can import it; browsers cannot fetch Excel online (CORS).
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
use pbi_model::ObjectId;
use pbi_ops::{CallerKind, CommandInfo, Ctx, OpError, PathPolicy, Registry, Workspace};
use pbi_session::{CacheInfo, Session};
use pbi_views::dto::{
    AutoRecoveryDto, BlobMapDto, CacheInfoDto, DocumentSummary, DocumentViewsDto, EntryKind,
    ModelAvailability, OpenLoad, RecentFileDto, UnrunnableTableDto,
};
use pbi_views::mapping::{self, PathInfo, clean_display_name};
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
    /// Serialises publish/delete/export of a slug: the taken-check,
    /// the file copy and the registry update are one step, so two
    /// publishes of the same slug cannot both succeed (the second
    /// overwriting the first's file) and an export cannot read a
    /// half-overwritten PBIX.
    publish_lock: Mutex<()>,
    /// Serialises registry writes so an older snapshot cannot land
    /// after a newer one.
    registry_lock: Mutex<()>,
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
        let _guard = lock(&self.registry_lock);
        let list = lock(&self.dashboards).clone();
        let text = serde_json::to_string_pretty(&list).unwrap_or_else(|_| "[]".into());
        // Atomic replace: a crash mid-write must not truncate the
        // registry and unpublish every dashboard.
        let tmp = self.config.data_dir.join(format!(
            ".dashboards-{}-{}.tmp",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_nanos())
        ));
        let written =
            std::fs::write(&tmp, text).and_then(|()| std::fs::rename(&tmp, self.dashboards_file()));
        if written.is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
        written
    }

    /// The dashboard a slug names, case-insensitively (`FMCG` finds
    /// `fmcg`, as the `/d/<slug>` redirect already promises).
    fn dashboard_for(&self, slug: &str) -> Option<Dashboard> {
        let dashboards = self.list_dashboards();
        let canonical = canonical_slug(&dashboards, slug)?.to_owned();
        dashboards.into_iter().find(|d| d.slug == canonical)
    }

    /// The workspace of one dashboard slug (created on first use), or the
    /// default workspace when no slug is given. Unknown slugs are refused
    /// so a typo cannot mint unbounded workspaces.
    fn workspace_for(&self, slug: Option<&str>) -> Result<Arc<Workspace>, Value> {
        let key = slug.unwrap_or_default();
        if !key.is_empty() && !self.list_dashboards().iter().any(|d| d.slug == key) {
            return Err(app_error("notFound", format!("no dashboard '{key}'")));
        }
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

/// Canonical slug for a case-variant request (`/d/FMCG` → `fmcg`), so the
/// page handler can redirect instead of 404ing a link someone typed or
/// pasted with capitals. Slugs are stored lowercase-only (`valid_slug`).
fn canonical_slug<'a>(dashboards: &'a [Dashboard], slug: &str) -> Option<&'a str> {
    dashboards
        .iter()
        .find(|d| d.slug.eq_ignore_ascii_case(slug.trim_end_matches('/')))
        .map(|d| d.slug.as_str())
}

/// Strips server filesystem paths from a message shown in the UI: any
/// absolute Unix/Windows path collapses to its clean file name (no
/// timestamped storage prefix), so an error can never leak where files
/// live on this server (`/srv/powerbin/...`) or what its storage names
/// look like. Internal registry tokens (`doc.saveAs`) are dropped too.
fn sanitize_message(message: &str) -> String {
    let message = message
        .replace(" (doc.saveAs)", "")
        .replace("(doc.saveAs)", "")
        .replace("doc.saveAs", "Save as project")
        .replace("cannot save: ", "");
    let mut out = String::with_capacity(message.len());
    for token in message.split_inclusive(|c: char| c.is_whitespace()) {
        let trimmed = token.trim_end();
        let suffix = &token[trimmed.len()..];
        out.push_str(&sanitize_token(trimmed));
        out.push_str(suffix);
    }
    out
}

/// One whitespace-delimited token with any absolute path or URL in it
/// collapsed to its file name. The path may carry a prefix (`path=/srv/…`,
/// `(/srv/…)`, `` `/srv/…` ``): only the path part is replaced.
fn sanitize_token(token: &str) -> String {
    // Trailing punctuation and quotes belong to the sentence, not the path.
    let core_end = token
        .trim_end_matches(|c| {
            matches!(
                c,
                ',' | ';' | ':' | '!' | '?' | ')' | ']' | '}' | '"' | '\'' | '`'
            )
        })
        .len();
    let (core, tail) = token.split_at(core_end);
    let bytes = core.as_bytes();
    let is_sep = |i: usize| {
        i == 0
            || matches!(
                bytes[i - 1],
                b'=' | b':' | b'"' | b'\'' | b'`' | b'(' | b'[' | b'{' | b'<'
            )
    };
    // A URL (`https://host/container/file.csv?sig=…`): keep only the file
    // name, never the host, container or query (which may carry a SAS).
    if let Some(scheme) = core.find("://") {
        let after = &core[scheme + 3..];
        if after.contains('/') {
            let path = after.split(['?', '#']).next().unwrap_or(after);
            let base = path
                .rsplit('/')
                .find(|part| !part.is_empty())
                .unwrap_or("file");
            return format!("{}{tail}", clean_display_name(base));
        }
    }
    // Windows drive path (`C:\data\…` or `C:/data/…`), possibly prefixed.
    for i in 0..bytes.len().saturating_sub(2) {
        if bytes[i].is_ascii_alphabetic()
            && bytes[i + 1] == b':'
            && matches!(bytes[i + 2], b'\\' | b'/')
            && is_sep(i)
        {
            let base = core[i..]
                .rsplit(['/', '\\'])
                .find(|part| !part.is_empty())
                .unwrap_or("file");
            return format!("{}{}{tail}", &core[..i], clean_display_name(base));
        }
    }
    // Unix absolute path: a `/` at a separator whose remainder has another
    // `/` (so a lone `/` or a relative `a/b` is left alone).
    for i in 0..bytes.len() {
        if bytes[i] == b'/' && is_sep(i) && core[i + 1..].contains('/') {
            let base = core[i..]
                .rsplit('/')
                .find(|part| !part.is_empty())
                .unwrap_or("file");
            return format!("{}{}{tail}", &core[..i], clean_display_name(base));
        }
    }
    // A bare timestamped storage name (`1735689600000-FMCG.pbix:`).
    let cleaned = clean_display_name(core);
    if cleaned != core && !core.contains(['/', '\\']) {
        return format!("{cleaned}{tail}");
    }
    token.to_owned()
}

/// [`sanitize_message`] applied to every string in an error's `data`, so a
/// structured payload cannot leak a server path the message hid.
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

/// Commands a published dashboard allows in view (reading) mode
/// although they are flagged `mutates_document`: rendering, slicer /
/// cross-filter interaction, and Filters pane card edits. None of
/// them writes the published file (`doc.save` stays refused).
fn view_safe_command(id: &str) -> bool {
    id == "data.refresh"
        || id.starts_with("canvas.")
        || matches!(id, "report.filter.set" | "report.filter.clear")
}

/// Why `id` may not run in the bundled sample's workspace, if it may
/// not: a new document, or opening anything but the sample itself.
/// The sample workspace is read-only and titled as the sample, so a
/// document opened there inherited both; own files belong in the
/// default (/app) workspace.
fn sample_workspace_refusal(
    id: &str,
    params: &Value,
    sample_path: Option<&str>,
) -> Option<&'static str> {
    const REASON: &str = "the bundled sample is read-only: open your own file from the app (/app), not from the sample editor";
    match id {
        "doc.new" => Some(REASON),
        "doc.open" => {
            let path = params
                .get("path")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let same = sample_path.is_some_and(|sample| {
                path.replace('\\', "/").trim_end_matches('/')
                    == sample.replace('\\', "/").trim_end_matches('/')
            });
            (!same).then_some(REASON)
        }
        _ => None,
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
    let workspace = match state.workspace_for(req.slug.as_deref()) {
        Ok(ws) => ws,
        Err(e) => {
            lock(&state.requests).remove(&req.request_id);
            return Json(e);
        }
    };
    // View mode: a published dashboard refuses mutating commands unless the
    // visitor explicitly entered Edit mode. In Edit mode doc.save/saveAs
    // are allowed: auto-save writes back to the published dashboard on
    // this server (the /data volume).
    if req.slug.is_some() {
        let mutates = state
            .registry
            .list()
            .iter()
            .find(|spec| spec.meta.id == req.id)
            .is_some_and(|spec| spec.meta.mutates_document);
        // The bundled sample is read-only: edits explore in memory, but
        // nothing is ever written back (auto-save included), so no
        // read-only-volume error can surface either.
        let is_sample = req.slug.as_deref() == Some(SAMPLE_SLUG)
            && !lock(&state.dashboards)
                .iter()
                .any(|d| d.slug == SAMPLE_SLUG);
        if is_sample && matches!(req.id.as_str(), "doc.save" | "doc.saveAs") {
            lock(&state.requests).remove(&req.request_id);
            return Json(op_error_json(&OpError::invalid_params(
                "the bundled sample is read-only; publish your own copy to save changes",
            )));
        }
        // Opening your own file (or a blank report) from the sample
        // editor must not land in the sample workspace, where it
        // inherited the sample's read-only state and title: the UI
        // detaches to /app first, and this refuses any client that
        // does not. Reopening the sample itself stays allowed.
        if is_sample {
            let sample_path = state
                .list_dashboards()
                .into_iter()
                .find(|d| d.slug == SAMPLE_SLUG)
                .map(|d| d.path);
            if let Some(reason) =
                sample_workspace_refusal(&req.id, &req.params, sample_path.as_deref())
            {
                lock(&state.requests).remove(&req.request_id);
                return Json(op_error_json(&OpError::invalid_params(reason)));
            }
        }
        let always_refused = matches!(req.id.as_str(), "doc.save" | "doc.saveAs") && !req.edit;
        // Rendering a published dashboard needs data.refresh (loads the
        // tables) and canvas.* (render, slicer, cross-filter, drill,
        // tooltip): both are flagged mutates_document because they change
        // session/interaction state, but they never edit the document or
        // the published file, so view mode must allow them.
        // report.filter.set/clear are the Filters pane's reading-mode
        // interaction, like a slicer selection: unlocked cards edit in
        // view mode (Power BI reading view), auto-save is off there and
        // doc.save stays refused below, so the published file is never
        // written. Without this the pane rendered but every Apply was
        // refused by the server.
        let view_safe = view_safe_command(&req.id);
        if always_refused || (mutates && !req.edit && !view_safe) {
            lock(&state.requests).remove(&req.request_id);
            return Json(op_error_json(&OpError::invalid_params(
                "this published dashboard is in view mode; click Edit to make changes",
            )));
        }
    }
    // A PBIX auto-saves back into its own `.pbix` file (report edits
    // only; the embedded `DataModel` is carried over untouched): a
    // published dashboard in Edit mode, and an unpublished upload/draft
    // in the default workspace. It must never go through `doc.saveAs`:
    // a PBIP project has no embedded data, so converting to one — the
    // old auto-save — left every visual with "No data" and refresh
    // chasing the author's local `File.Contents` paths. The registry's
    // `doc.save` only writes PBIP projects, so without this intercept an
    // unpublished PBIX auto-save always failed with its internal
    // "save it as a new PBIP project instead (doc.saveAs)" refusal,
    // which the UI then showed raw.
    {
        let slug = req.slug.as_deref().filter(|_| req.edit);
        let intercepted = match req.id.as_str() {
            "doc.save" if slug.is_some() || req.slug.is_none() => {
                save_pbix_in_place(&state, slug, &workspace, &req.params)
            }
            "doc.saveAs" => slug.and_then(|slug| refuse_pbip_conversion(&state, slug, &req.params)),
            _ => None,
        };
        if let Some(result) = intercepted {
            lock(&state.requests).remove(&req.request_id);
            return Json(result);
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

/// The published dashboard `slug` when its source is a `.pbix` file.
fn published_pbix(state: &AppState, slug: &str) -> Option<Dashboard> {
    state.list_dashboards().into_iter().find(|d| {
        d.slug == slug
            && Path::new(&d.path)
                .extension()
                .is_some_and(|x| x.eq_ignore_ascii_case("pbix"))
    })
}

/// What a PBIX write-back could not hold, as the user reads it. The
/// report edits were written; the model edits were not, and only Save
/// as project (a PBIP folder, with the loaded rows stored as static
/// tables where their source query cannot run here) keeps them.
const MODEL_EDITS_NOT_IN_PBIX: &str = "Report edits were saved into the PBIX file, but model \
    edits (new tables, measures or Power Query changes) cannot be stored in a PBIX file: its \
    embedded data model is read-only here. Use Save as project to keep the model edits and the \
    loaded rows in a PBIP project; reloading this page loses them.";

/// `doc.save` of a PBIX on this server: writes the report edits back
/// into the `.pbix` itself ([`pbi_core::pbix_bytes`] keeps the embedded
/// `DataModel` byte for byte and verifies the result reopens),
/// atomically replacing the file, so reopening shows the edits with
/// their data. Covers a published dashboard (`slug`, Edit mode) and an
/// unpublished upload/draft (`None`) whose file lives in the data dir.
/// `None` when this is not that case (the registry command then runs as
/// usual). Model edits cannot be written into a PBIX's embedded model:
/// the report edits are still written (persisting as much as the format
/// holds — refusing the whole save lost an added page together with the
/// Enter-data table and measure that could not be stored), the document
/// stays dirty, and the result carries a `warnings` entry naming what
/// was not written and the remedy (Save as project) — never silently
/// dropped, and never "saved" by converting to a data-less PBIP.
/// Refusals are written for the user: no internal command names, server
/// paths or storage names.
fn save_pbix_in_place(
    state: &AppState,
    slug: Option<&str>,
    workspace: &Workspace,
    params: &Value,
) -> Option<Value> {
    let doc_id = params.get("docId").and_then(Value::as_str)?;
    let entry = workspace.find(doc_id)?;
    let session = entry.session();
    if !session.is_pbix() {
        return None;
    }
    let path = match slug {
        Some(slug) => {
            let dashboard = published_pbix(state, slug)?;
            let path = PathBuf::from(&dashboard.path);
            let same_file = entry
                .path()
                .canonicalize()
                .ok()
                .zip(path.canonicalize().ok())
                .is_some_and(|(a, b)| a == b);
            if !same_file {
                return None;
            }
            path
        }
        None => {
            // Unpublished draft: only a server-owned upload in the data
            // dir may be written back; anything else keeps the registry
            // command's behaviour.
            let path = entry.path();
            let inside = path
                .canonicalize()
                .ok()
                .zip(state.config.data_dir.canonicalize().ok())
                .is_some_and(|(file, root)| file.starts_with(&root));
            if !inside
                || !path
                    .extension()
                    .is_some_and(|x| x.eq_ignore_ascii_case("pbix"))
            {
                return None;
            }
            path
        }
    };
    let refuse = |message: &str| Some(op_error_json(&OpError::unsupported(message)));
    // Model edits have nowhere to go in a PBIX (its embedded DataModel
    // is carried over untouched): write the report edits without them
    // and report the rest as a warning, below.
    let model_edits_unwritten = session.saved_document().model != session.document().model;
    if session.document().reports.len() != 1 {
        return refuse(
            "auto-save cannot write a document with more than one report back into a PBIX; \
             the file was not changed",
        );
    }
    let edited = match session.edited_opened_keeping_saved_model() {
        Ok(edited) => edited,
        // The core error names layout internals; the user gets the
        // remedy, not the plumbing.
        Err(_) => {
            return refuse(
                "auto-save cannot write this PBIX layout back in place; the file was \
                 not changed. Use Save as project to keep these edits",
            );
        }
    };
    let original = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(_) => {
            return refuse("auto-save could not read the file to save into it; it was not changed");
        }
    };
    let bytes = match pbi_core::pbix_bytes(&edited, &original) {
        Ok(bytes) => bytes,
        Err(_) => {
            return refuse(
                "auto-save cannot write this PBIX layout back in place; the file was \
                 not changed. Use Save as project to keep these edits",
            );
        }
    };
    // Replace atomically: a crash mid-write must not truncate the only
    // copy of the dashboard and its embedded data.
    let dir = path
        .parent()
        .map_or_else(|| PathBuf::from("."), Path::to_path_buf);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let tmp = dir.join(format!(".autosave-{}-{stamp}.tmp", std::process::id()));
    let written = std::fs::write(&tmp, &bytes).and_then(|()| std::fs::rename(&tmp, &path));
    if written.is_err() {
        let _ = std::fs::remove_file(&tmp);
        return refuse("auto-save could not write the file; it was not changed");
    }
    if !model_edits_unwritten {
        session.mark_document_saved();
    }
    if let Some(slug) = slug {
        {
            let mut list = lock(&state.dashboards);
            if let Some(d) = list.iter_mut().find(|d| d.slug == slug) {
                d.updated = Some(now_iso());
            }
        }
        let _ = state.save_dashboards();
    }
    Some(ok(json!({
        "projectDir": clean_display_name(&dir.to_string_lossy()),
        "written": [clean_display_name(&path.to_string_lossy())],
        "deleted": [],
        "overwritten": [],
        "revision": session.document_revision(),
        "dirty": model_edits_unwritten,
        "warnings": if model_edits_unwritten {
            vec![MODEL_EDITS_NOT_IN_PBIX]
        } else {
            Vec::new()
        },
    })))
}

/// `doc.saveAs` aimed into a published PBIX dashboard's own folder: that
/// is the old auto-save conversion, which replaced the dashboard with a
/// PBIP project carrying no embedded data. Refuse it (a stale cached
/// front end must not be able to re-break a dashboard); Save as to any
/// other folder is the user's explicit project export and still runs.
fn refuse_pbip_conversion(state: &AppState, slug: &str, params: &Value) -> Option<Value> {
    let dashboard = published_pbix(state, slug)?;
    let out_dir = params.get("outDir").and_then(Value::as_str)?;
    let slug_dir = Path::new(&dashboard.path).parent()?;
    let resolved = |p: &Path| {
        p.canonicalize()
            .unwrap_or_else(|_| std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf()))
    };
    if !resolved(Path::new(out_dir)).starts_with(resolved(slug_dir)) {
        return None;
    }
    Some(op_error_json(&OpError::unsupported(
        "saving this published PBIX as a PBIP project inside its dashboard folder would \
         drop its embedded data; auto-save writes report edits back into the .pbix instead",
    )))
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
    OpenLoad::for_document(
        &session.opened().document.source.format,
        session.is_pbix(),
        summary.cache.is_some(),
        summary.model_status.availability == ModelAvailability::Local,
        summary.counts.tables,
        summary.unrunnable_tables.is_empty(),
    )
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
    summary.unrunnable_tables = session
        .unrunnable_tables()
        .into_iter()
        .map(|t| UnrunnableTableDto {
            name: t.name,
            reason: t.reason,
        })
        .collect();
    summary.on_open = open_load(session, &summary);
    // No blob-map override here: the sample's AzureStorage.Blobs queries
    // are runnable through the server blob map, so open_load already
    // refreshes them; forcing Query for every PBIP in a blob-map
    // workspace auto-refreshed an old File.Contents project into a
    // failed 0-rows load instead of naming its unrunnable tables.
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
        "appVersion" => Ok(json!(version_string(BUILD_COMMIT))),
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

/// A publish title: trimmed, 1-120 characters (the rename rule), or
/// the slug when none was given.
fn publish_title(title: Option<&str>, slug: &str) -> Result<String, Value> {
    let title = title.map(str::trim).filter(|t| !t.is_empty());
    match title {
        None => Ok(slug.to_owned()),
        Some(t) if t.chars().count() <= 120 => Ok(t.to_owned()),
        Some(_) => Err(app_error(
            "invalidArgument",
            "title must be 1-120 characters",
        )),
    }
}

/// Whether a file may be published as a dashboard (the formats the
/// app opens as a report/model). Anything else (`.html`, `.exe`, the
/// registry itself) is refused instead of becoming a dead slug whose
/// export serves the uploaded bytes back.
fn publishable_file(path: &Path) -> bool {
    path.extension().and_then(|x| x.to_str()).is_some_and(|x| {
        ["pbix", "pbit", "pbip", "bim"]
            .iter()
            .any(|ok| x.eq_ignore_ascii_case(ok))
    })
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

/// Hosts a spreadsheet share link may live on (Get data connector). The
/// server fetches only these, over https, re-checking every redirect, so
/// the endpoint cannot be used as a general SSRF proxy.
fn spreadsheet_host_allowed(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else {
        return false;
    };
    let host = rest
        .split(['/', '?', '#'])
        .next()
        .unwrap_or_default()
        .split('@')
        .next_back()
        .unwrap_or_default()
        .split(':')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    matches!(
        host.as_str(),
        "docs.google.com"
            | "drive.google.com"
            | "onedrive.live.com"
            | "view.officeapps.live.com"
            | "sharepoint.com"
            | "1drv.ms"
    ) || host.ends_with(".sharepoint.com")
        || host.ends_with(".googleusercontent.com")
        || host.ends_with(".live.com")
        || host.ends_with(".microsoftonline.com")
}

/// Downloads `url` (spreadsheet hosts only) following at most 5 redirects,
/// each re-validated. Returns the bytes and the final content type.
fn fetch_spreadsheet(url: &str, max_bytes: usize) -> Result<(Vec<u8>, String), String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .http_status_as_error(false)
        .max_redirects(0)
        .user_agent("PowerBIN/0.6")
        .timeout_global(Some(std::time::Duration::from_secs(60)))
        .build()
        .into();
    let mut current = url.to_owned();
    for _ in 0..=5 {
        if !spreadsheet_host_allowed(&current) {
            return Err(
                "only Google Sheets and Excel online (Microsoft) share links can be imported"
                    .into(),
            );
        }
        let mut response = agent
            .get(&current)
            .call()
            .map_err(|e| format!("download failed: {e}"))?;
        let status = response.status().as_u16();
        if (300..400).contains(&status) {
            let location = response
                .headers()
                .get("location")
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| "download redirected without a location".to_owned())?
                .to_owned();
            current = if location.starts_with("https://") {
                location
            } else if let Some(path) = location.strip_prefix('/') {
                let host = current
                    .strip_prefix("https://")
                    .and_then(|r| r.split('/').next())
                    .unwrap_or_default()
                    .to_owned();
                format!("https://{host}/{path}")
            } else {
                return Err("download redirected to an unsupported address".into());
            };
            continue;
        }
        if status != 200 {
            return Err(format!(
                "download failed ({status}). Check the link is shared as anyone with the link."
            ));
        }
        let content_type = response
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default()
            .to_owned();
        let bytes = response
            .body_mut()
            .with_config()
            .limit(u64::try_from(max_bytes).unwrap_or(u64::MAX))
            .read_to_vec()
            .map_err(|e| format!("download failed: {e}"))?;
        return Ok((bytes, content_type));
    }
    Err("download redirected too many times".into())
}

#[derive(Debug, Deserialize)]
struct ImportUrlRequest {
    url: String,
}

/// `POST /api/import-url`: download a Google Sheets / Excel online link
/// into the uploads dir; the UI then imports it with `data.importTable`.
async fn import_url(
    State(state): State<Arc<AppState>>,
    Json(request): Json<ImportUrlRequest>,
) -> Json<Value> {
    let max_bytes = state.config.max_upload_bytes;
    let data_dir = state.config.data_dir.clone();
    let result = tokio::task::spawn_blocking(move || {
        let (bytes, content_type) = fetch_spreadsheet(&request.url, max_bytes)
            .map_err(|message| app_error("unsupported", message))?;
        // XLSX is a ZIP holding xl/workbook.xml; a Word/PowerPoint
        // share is a ZIP too and used to be classified xlsx, failing
        // later inside the workbook reader with a misleading error.
        // Anything else must be CSV text, not a web page.
        let is_zip = bytes.starts_with(b"PK\x03\x04");
        let is_xlsx = content_type.contains("spreadsheetml")
            || (is_zip
                && bytes
                    .windows(b"xl/workbook".len())
                    .any(|w| w == b"xl/workbook"));
        if is_zip && !is_xlsx {
            return Err(app_error(
                "unsupported",
                "that link returned an Office file that is not an Excel workbook. Share the workbook itself, or download it and use Get data \u{2192} File.",
            ));
        }
        if !is_xlsx && bytes.iter().take(512).any(|b| *b == b'<') && content_type.contains("html")
        {
            return Err(app_error(
                "unsupported",
                "that link returned a web page, not spreadsheet data. Share it as anyone with the link, or download the file and use Get data → File.",
            ));
        }
        let (name, kind) = if is_xlsx {
            ("spreadsheet.xlsx", "xlsx")
        } else {
            ("spreadsheet.csv", "csv")
        };
        let dir = data_dir.join("uploads");
        std::fs::create_dir_all(&dir)
            .map_err(|e| app_error("io", format!("{}: {e}", dir.display())))?;
        let unique = format!(
            "{}-{name}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_millis())
        );
        let path = dir.join(unique);
        std::fs::write(&path, &bytes)
            .map_err(|e| app_error("io", format!("{}: {e}", path.display())))?;
        Ok(json!({"path": path.to_string_lossy(), "kind": kind}))
    })
    .await;
    Json(match result {
        Ok(Ok(data)) => ok(data),
        Ok(Err(e)) => e,
        Err(e) => app_error("internal", format!("import failed: {e}")),
    })
}

async fn list_dashboards(State(state): State<Arc<AppState>>) -> Json<Value> {
    let list: Vec<Value> = state
        .list_dashboards()
        .iter()
        .map(|d| json!({"slug": d.slug, "title": d.title, "source": d.source.as_deref().map(clean_display_name), "updated": d.updated.clone().or_else(|| file_mtime_iso(Path::new(&d.path))), "readOnly": d.slug == SAMPLE_SLUG, "url": format!("/d/{}", d.slug)}))
        .collect();
    Json(ok(json!(list)))
}

async fn get_dashboard(
    State(state): State<Arc<AppState>>,
    UrlPath(slug): UrlPath<String>,
) -> Response {
    match state.dashboard_for(&slug) {
        Some(d) => Json(ok(
            json!({"slug": d.slug, "title": d.title, "path": d.path, "source": d.source.as_deref().map(clean_display_name), "updated": d.updated.clone().or_else(|| file_mtime_iso(Path::new(&d.path))), "readOnly": d.slug == SAMPLE_SLUG}),
        ))
        .into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(app_error("notFound", format!("no dashboard '{slug}'"))),
        )
            .into_response(),
    }
}

/// `Content-Disposition` for a download name: an ASCII fallback plus
/// the RFC 5987 UTF-8 name, so a source called `Laporan Penjualan
/// — 2026.pbix` (or with CJK characters) downloads under its own name
/// instead of underscores. Quotes/CRLF can never reach the header.
fn content_disposition(name: &str) -> String {
    let base = Path::new(name).file_name().map_or_else(
        || "dashboard.pbix".to_owned(),
        |n| n.to_string_lossy().into_owned(),
    );
    let cleaned: String = base
        .chars()
        .map(|c| if c == '"' || c.is_control() { '_' } else { c })
        .collect();
    let cleaned = if cleaned.trim().is_empty() || cleaned.starts_with('.') {
        "dashboard.pbix".to_owned()
    } else {
        cleaned
    };
    let fallback = safe_file_name(&cleaned);
    let mut encoded = String::new();
    for byte in cleaned.bytes() {
        if byte.is_ascii_alphanumeric()
            || matches!(
                byte,
                b'!' | b'#' | b'$' | b'&' | b'+' | b'-' | b'.' | b'^' | b'_' | b'`' | b'|' | b'~'
            )
        {
            encoded.push(char::from(byte));
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    format!("attachment; filename=\"{fallback}\"; filename*=UTF-8''{encoded}")
}

/// Export must not silently serve the file as it was before the
/// editor's unsaved edits: report edits are written back into the
/// PBIX first (as auto-save does), and model/Power Query edits —
/// which a PBIX's embedded model cannot hold — refuse the export
/// with the remedy instead of downloading a stale dashboard.
fn flush_unsaved_pbix(state: &AppState, dashboard: &Dashboard) -> Result<(), String> {
    flush_unsaved_pbix_at(state, Some(&dashboard.slug), Path::new(&dashboard.path))
}

/// [`flush_unsaved_pbix`] for a server file path: the open document
/// may live in its slug workspace or the default (unpublished upload)
/// workspace.
fn flush_unsaved_pbix_at(state: &AppState, slug: Option<&str>, path: &Path) -> Result<(), String> {
    let workspaces: Vec<(Option<String>, Arc<Workspace>)> = {
        let map = lock(&state.workspaces);
        match slug {
            Some(slug) => map
                .get(slug)
                .cloned()
                .map(|ws| vec![(Some(slug.to_owned()), ws)])
                .unwrap_or_default(),
            None => map
                .iter()
                .map(|(key, ws)| ((!key.is_empty()).then(|| key.clone()), Arc::clone(ws)))
                .collect(),
        }
    };
    let target = path.canonicalize().ok();
    for (slug, workspace) in &workspaces {
        for entry in workspace.documents() {
            let same_file = entry
                .path()
                .canonicalize()
                .ok()
                .zip(target.clone())
                .is_some_and(|(a, b)| a == b);
            if !same_file {
                continue;
            }
            let session = entry.session();
            if !session.is_pbix() || !session.is_document_dirty() {
                return Ok(());
            }
            // Flush the report edits into the file first (they persist
            // even when the export itself is then refused): a download
            // that silently omitted the model edits would look like a
            // complete copy, so with model edits unwritten the export
            // is refused with the remedy instead.
            let model_edits_unwritten = session.saved_document().model != session.document().model;
            return match save_pbix_in_place(
                state,
                slug.as_deref(),
                workspace,
                &json!({"docId": entry.id()}),
            ) {
                Some(result) if result.get("status").and_then(Value::as_str) == Some("ok") => {
                    if model_edits_unwritten {
                        Err(
                            "export would not include the unsaved model/Power Query edits: \
                             a PBIX cannot hold them (the report edits were saved into \
                             the file). Use Save as project to keep those edits, or undo \
                             them and export again"
                                .to_owned(),
                        )
                    } else {
                        Ok(())
                    }
                }
                Some(result) => Err(result
                    .pointer("/error/message")
                    .and_then(Value::as_str)
                    .unwrap_or("the unsaved edits could not be written into the PBIX")
                    .to_owned()),
                None => Err("the unsaved edits could not be written into the PBIX".to_owned()),
            };
        }
    }
    Ok(())
}

/// Flush unsaved edits of the open PBIP project at `path` into the
/// project folder before it is zipped for download: the zip used to
/// carry whatever auto-save last wrote, so an edit inside the debounce
/// (or after a failed auto-save) was silently missing from the export.
async fn flush_unsaved_pbip(state: &AppState, path: &Path) -> Result<(), String> {
    let workspaces: Vec<Arc<Workspace>> = lock(&state.workspaces).values().cloned().collect();
    let target = path.canonicalize().ok();
    for workspace in &workspaces {
        for entry in workspace.documents() {
            let same_file = entry
                .path()
                .canonicalize()
                .ok()
                .zip(target.clone())
                .is_some_and(|(a, b)| a == b);
            if !same_file {
                continue;
            }
            let session = entry.session();
            if !session.is_document_dirty() {
                return Ok(());
            }
            return session.save(true).await.map(|_| ()).map_err(|_| {
                "the unsaved edits could not be written into the project, so the export \
                 would be missing them; save the document and export again"
                    .to_owned()
            });
        }
    }
    Ok(())
}

#[derive(Debug, Deserialize)]
struct ExportFileRequest {
    path: String,
}

/// `POST /api/export-file`: download a PBIX/PBIT/BIM file already on
/// this server (an unpublished upload, File → Export → PBIX in the
/// editor), unsaved report edits flushed first. Only files inside
/// the data dir; the bundled sample is not exportable this way.
async fn export_file(
    State(state): State<Arc<AppState>>,
    Json(req): Json<ExportFileRequest>,
) -> Response {
    let _publish_guard = lock(&state.publish_lock);
    let canon = match PathBuf::from(&req.path).canonicalize() {
        Ok(path) => path,
        Err(e) => {
            return (
                StatusCode::NOT_FOUND,
                Json(app_error("notFound", format!("export: {e}"))),
            )
                .into_response();
        }
    };
    let inside = state
        .config
        .data_dir
        .canonicalize()
        .is_ok_and(|root| canon.starts_with(&root));
    if !inside || canon.is_dir() || !publishable_file(&canon) {
        return (
            StatusCode::FORBIDDEN,
            Json(app_error(
                "pathDenied",
                "only a .pbix, .pbit, .pbip or .bim file already on this server can be exported",
            )),
        )
            .into_response();
    }
    if canon
        .extension()
        .is_some_and(|x| x.eq_ignore_ascii_case("pbix"))
        && let Err(message) = flush_unsaved_pbix_at(&state, None, &canon)
    {
        return (
            StatusCode::CONFLICT,
            Json(app_error("unsupported", message)),
        )
            .into_response();
    }
    match std::fs::read(&canon) {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "application/octet-stream".to_owned()),
                (
                    header::CONTENT_DISPOSITION,
                    content_disposition(&clean_display_name(&canon.file_name().map_or_else(
                        || "dashboard.pbix".into(),
                        |n| n.to_string_lossy().into_owned(),
                    ))),
                ),
            ],
            bytes,
        )
            .into_response(),
        Err(e) => (
            StatusCode::NOT_FOUND,
            Json(app_error("notFound", format!("export: {e}"))),
        )
            .into_response(),
    }
}

/// `GET /api/dashboards/{slug}/export`: download the dashboard's source
/// file, unsaved report edits included. A `.pbix`/`.pbit` is served
/// as-is after that flush; a PBIP project is zipped (stored, no
/// compression) with its sibling folders so the download opens as a
/// project.
async fn export_dashboard(
    State(state): State<Arc<AppState>>,
    UrlPath(slug): UrlPath<String>,
) -> Response {
    let Some(d) = state.dashboard_for(&slug) else {
        return (
            StatusCode::NOT_FOUND,
            Json(app_error("notFound", format!("no dashboard '{slug}'"))),
        )
            .into_response();
    };
    let slug = d.slug.clone();
    let path = PathBuf::from(&d.path);
    // The PBIP flush awaits, so it runs before the publish lock is
    // taken (a std MutexGuard held across the await is not Send); the
    // dashboard is re-checked under the lock below.
    if path
        .extension()
        .is_some_and(|x| x.eq_ignore_ascii_case("pbip"))
        && let Err(message) = flush_unsaved_pbip(&state, &path).await
    {
        return (
            StatusCode::CONFLICT,
            Json(app_error("unsupported", message)),
        )
            .into_response();
    }
    // No publish/delete may swap the file mid-read (see `publish_lock`).
    let _publish_guard = lock(&state.publish_lock);
    let Some(d) = state.dashboard_for(&slug).filter(|now| now.path == d.path) else {
        return (
            StatusCode::CONFLICT,
            Json(app_error(
                "conflict",
                "the dashboard changed while its edits were being saved; export again",
            )),
        )
            .into_response();
    };
    if path
        .extension()
        .is_some_and(|x| x.eq_ignore_ascii_case("pbix"))
        && let Err(message) = flush_unsaved_pbix(&state, &d)
    {
        return (
            StatusCode::CONFLICT,
            Json(app_error("unsupported", message)),
        )
            .into_response();
    }
    let download = |name: String, bytes: Vec<u8>| {
        (
            [
                (header::CONTENT_TYPE, "application/octet-stream".to_owned()),
                (header::CONTENT_DISPOSITION, content_disposition(&name)),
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
            // The registry's `source` is a file name, but never trust it in
            // a header: quotes or CRLF would break (or inject into) the
            // Content-Disposition.
            Ok(bytes) => download(
                clean_display_name(&d.source.clone().unwrap_or_else(|| {
                    path.file_name().map_or_else(
                        || format!("{slug}.pbix"),
                        |n| n.to_string_lossy().into_owned(),
                    )
                })),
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
    let stem = path
        .file_stem()
        .map_or_else(|| slug.clone(), |n| n.to_string_lossy().into_owned());
    match collect_project_files(&dir, &stem) {
        Ok(files) => download(format!("{slug}.zip"), zip_stored(&files)),
        Err(reason) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(app_error("io", format!("export: {reason}"))),
        )
            .into_response(),
    }
}

/// Caps for a PBIP export zip (stored entries are held in memory, and the
/// ZIP fields written by [`zip_stored`] are 16/32-bit).
const MAX_EXPORT_FILES: usize = 10_000;
const MAX_EXPORT_BYTES: u64 = 512 * 1024 * 1024;

/// The files of a PBIP project for [`export_dashboard`], sorted by
/// relative path: only `<stem>.pbip` and its `<stem>.Report` /
/// `<stem>.SemanticModel` siblings — never the rest of the folder the
/// project happens to sit in (a sample in a repository folder would
/// otherwise zip the repository). Symbolic links are never followed
/// (a link inside the project must not pull files from outside it
/// into the download), and the total size is capped.
fn collect_project_files(dir: &Path, stem: &str) -> Result<Vec<(String, Vec<u8>)>, String> {
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    let mut total: u64 = 0;
    let mut stack = vec![dir.to_path_buf()];
    while let Some(cur) = stack.pop() {
        let entries =
            std::fs::read_dir(&cur).map_err(|e| format!("cannot read the project folder: {e}"))?;
        for entry in entries {
            let entry = entry.map_err(|e| format!("cannot read the project folder: {e}"))?;
            let kind = entry
                .file_type()
                .map_err(|e| format!("cannot read the project folder: {e}"))?;
            if kind.is_symlink() {
                continue;
            }
            let p = entry.path();
            if cur == dir {
                let name = entry.file_name().to_string_lossy().into_owned();
                let is_project_file = name
                    .strip_suffix(".pbip")
                    .is_some_and(|s| s.eq_ignore_ascii_case(stem))
                    || name.rsplit_once('.').is_some_and(|(s, ext)| {
                        s.eq_ignore_ascii_case(stem)
                            && (ext.eq_ignore_ascii_case("Report")
                                || ext.eq_ignore_ascii_case("SemanticModel"))
                    });
                if !is_project_file {
                    continue;
                }
            }
            if kind.is_dir() {
                stack.push(p);
                continue;
            }
            if !kind.is_file() {
                continue;
            }
            let rel = p
                .strip_prefix(dir)
                .map_err(|_| "a project file lies outside the project folder".to_owned())?;
            let name = rel.to_string_lossy().replace('\\', "/");
            let stale_source = p
                .extension()
                .is_some_and(|x| x.eq_ignore_ascii_case("pbix") || x.eq_ignore_ascii_case("pbit"));
            if name == "dashboards.json" || stale_source {
                continue;
            }
            if name.len() > usize::from(u16::MAX) || files.len() >= MAX_EXPORT_FILES {
                return Err("the project has too many files to export".into());
            }
            let size = entry
                .metadata()
                .map_err(|e| format!("cannot read a project file: {e}"))?
                .len();
            total = total.saturating_add(size);
            if total > MAX_EXPORT_BYTES {
                return Err("the project is too large to export".into());
            }
            let bytes =
                std::fs::read(&p).map_err(|e| format!("cannot read a project file: {e}"))?;
            files.push((name, bytes));
        }
    }
    files.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(files)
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
        // Taken-check + file write + registry as one step (see
        // `publish_lock`); the upload itself is already read.
        let _publish_guard = lock(&state.publish_lock);
        let slug = fields.get("slug").cloned().unwrap_or_default();
        if !valid_slug(&slug) {
            return Err(app_error(
                "invalidArgument",
                "slug must be lowercase letters, digits and dashes (max 64)",
            ));
        }
        if slug == SAMPLE_SLUG {
            return Err(app_error(
                "unsupported",
                "that slug is the bundled read-only sample; choose another slug",
            ));
        }
        let title = publish_title(fields.get("title").map(String::as_str), &slug)?;
        let overwrite = fields
            .get("overwrite")
            .is_some_and(|v| v == "true" || v == "1");
        let file = file.ok_or_else(|| app_error("invalidArgument", "no file field"))?;
        if !publishable_file(Path::new(&file.file_name)) {
            return Err(app_error(
                "invalidArgument",
                "publish a .pbix, .pbit, .pbip or .bim file",
            ));
        }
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
        if dir
            .symlink_metadata()
            .is_ok_and(|m| m.file_type().is_symlink())
        {
            return Err(app_error(
                "pathDenied",
                "the dashboard folder is a symbolic link",
            ));
        }
        std::fs::create_dir_all(&dir)
            .map_err(|e| app_error("io", format!("{}: {e}", dir.display())))?;
        let path = dir.join(&file.file_name);
        // Never write through a planted symlink to outside the slug folder.
        if path
            .symlink_metadata()
            .is_ok_and(|m| m.file_type().is_symlink())
        {
            std::fs::remove_file(&path)
                .map_err(|e| app_error("io", format!("{}: {e}", path.display())))?;
        }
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
        // Drop the slug's workspace: it may still hold the replaced file
        // open, and its auto-save would write the old document back over
        // the new upload (as `publish_from_path` already prevents).
        lock(&state.workspaces).remove(&slug);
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
    let slug = state.dashboard_for(&slug).map_or(slug, |d| d.slug);
    let title = req.title.trim().to_owned();
    if title.is_empty() || title.chars().count() > 120 {
        return Json(app_error(
            "invalidArgument",
            "title must be 1-120 characters",
        ))
        .into_response();
    }
    let updated = {
        let mut list = lock(&state.dashboards);
        match list.iter_mut().find(|d| d.slug == slug) {
            Some(d) => {
                d.title = title.clone();
                d.updated = Some(now_iso());
                Some(d.updated.clone())
            }
            None => None,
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
        // Taken-check + copy + registry as one step (see `publish_lock`).
        let _publish_guard = lock(&state.publish_lock);
        if !valid_slug(&req.slug) {
            return Err(app_error(
                "invalidArgument",
                "slug must be lowercase letters, digits and dashes (max 64)",
            ));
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
        // A dashboard is a report/model file, not any server file:
        // without this the registry itself (dashboards.json) or an
        // uploaded .html could be published under a slug.
        if canon.is_dir() || !publishable_file(&canon) {
            return Err(app_error(
                "invalidArgument",
                "publish a .pbix, .pbit, .pbip or .bim file (for a project folder, publish its .pbip file)",
            ));
        }
        let title = publish_title(req.title.as_deref(), &req.slug)?;
        {
            let list = lock(&state.dashboards);
            // Re-publishing your own slug from the very file it
            // already points at is an update, not a collision.
            let own_file = list.iter().any(|d| {
                d.slug == req.slug
                    && Path::new(&d.path)
                        .canonicalize()
                        .is_ok_and(|existing| existing == canon)
            });
            if !req.overwrite && !own_file && list.iter().any(|d| d.slug == req.slug) {
                return Err(app_error(
                    "unsupported",
                    format!(
                        "dashboard '{}' already exists (pass overwrite=true to replace)",
                        req.slug
                    ),
                ));
            }
        }
        let dir = state.config.data_dir.join("published").join(&req.slug);
        // The old auto-save converted a published PBIX to a PBIP project
        // in its own folder and repointed the registry at the `.pbip`,
        // which carries no embedded data (every visual "No data"). A
        // `.pbip` already inside the slug's folder beside a `.pbix` is
        // that conversion; never point the dashboard at it. Publishing
        // a project from anywhere else is unaffected.
        if canon
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("pbip"))
            && canon.parent().is_some_and(|parent| {
                parent
                    == dir
                        .canonicalize()
                        .unwrap_or_else(|_| std::path::absolute(&dir).unwrap_or(dir.clone()))
            })
            && std::fs::read_dir(&dir).is_ok_and(|entries| {
                entries.filter_map(Result::ok).any(|e| {
                    e.path()
                        .extension()
                        .is_some_and(|x| x.eq_ignore_ascii_case("pbix"))
                })
            })
        {
            return Err(app_error(
                "unsupported",
                "that PBIP project sits beside the published .pbix and carries no embedded \
                 data; the dashboard stays on the .pbix, whose report edits auto-save \
                 writes back into it",
            ));
        }
        // The published copy takes the clean name: an upload's
        // timestamped storage name must not become the dashboard's
        // file name, source label or download name.
        let file_name = safe_file_name(&clean_display_name(&canon.file_name().map_or_else(
            || "dashboard.pbix".into(),
            |n| n.to_string_lossy().into_owned(),
        )));
        if dir
            .symlink_metadata()
            .is_ok_and(|m| m.file_type().is_symlink())
        {
            return Err(app_error(
                "pathDenied",
                "the dashboard folder is a symbolic link",
            ));
        }
        std::fs::create_dir_all(&dir)
            .map_err(|e| app_error("io", format!("{}: {e}", dir.display())))?;
        let dest = dir.join(&file_name);
        if !canon.is_dir()
            && dest
                .symlink_metadata()
                .is_ok_and(|m| m.file_type().is_symlink())
        {
            std::fs::remove_file(&dest)
                .map_err(|e| app_error("io", format!("{}: {e}", dest.display())))?;
        }
        if canon.is_dir() {
            copy_dir(&canon, &dest).map_err(|e| app_error("io", e))?;
        } else if canon != dest.canonicalize().unwrap_or_default() {
            std::fs::copy(&canon, &dest)
                .map_err(|e| app_error("io", format!("{}: {e}", dest.display())))?;
            // A .pbip project is more than its file: copy the sibling
            // .Report/.SemanticModel folders too, or the published
            // dashboard cannot reopen. The destination folders take the
            // (sanitised) destination file's stem, which is what the
            // copied .pbip will look for. When the project already lives
            // in the slug's folder (auto-save), each sibling is its own
            // destination and `copy_dir` leaves it untouched.
            if canon
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("pbip"))
                && let (Some(parent), Some(stem)) =
                    (canon.parent(), canon.file_stem().and_then(|n| n.to_str()))
            {
                let dest_stem = Path::new(&file_name)
                    .file_stem()
                    .and_then(|n| n.to_str())
                    .unwrap_or(stem);
                for suffix in ["Report", "SemanticModel"] {
                    let sibling = parent.join(format!("{stem}.{suffix}"));
                    // A symlinked sibling could point outside the data
                    // dir; copying it would publish files the path
                    // policy never approved.
                    if sibling
                        .symlink_metadata()
                        .is_ok_and(|m| m.file_type().is_symlink())
                    {
                        return Err(app_error(
                            "pathDenied",
                            "a project folder next to the .pbip is a symbolic link",
                        ));
                    }
                    if sibling.is_dir() {
                        copy_dir(&sibling, &dir.join(format!("{dest_stem}.{suffix}")))
                            .map_err(|e| app_error("io", e))?;
                    }
                }
            }
        }
        let dashboard = Dashboard {
            slug: req.slug.clone(),
            title,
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

/// Copies a folder tree. Copying a folder onto itself is a no-op and
/// copying it into itself is refused: `std::fs::copy` of a file onto
/// itself truncates it to empty, which is exactly what auto-save's
/// publish step did to a PBIP project's `.Report`/`.SemanticModel`
/// folders when the project already lived in the slug's folder.
/// Symbolic links are skipped, never followed out of the tree.
fn copy_dir(src: &Path, dest: &Path) -> Result<(), String> {
    let src_canon = src
        .canonicalize()
        .map_err(|e| format!("{}: {e}", src.display()))?;
    // The destination as it will resolve once created. Walk up to the
    // nearest ancestor that already exists and canonicalize that, then
    // re-append the missing tail: canonicalizing only the parent (or
    // falling back to the raw path when the parent is missing too)
    // leaves a non-canonical prefix that never `starts_with` the
    // canonical source on macOS (`/var` vs `/private/var`) or Windows
    // (`C:\` vs the `\\?\C:\` verbatim form), so copying a folder into
    // a not-yet-created subfolder of itself slipped past the guard.
    let dest_abs = std::path::absolute(dest).unwrap_or_else(|_| dest.to_path_buf());
    let mut ancestor = dest_abs.as_path();
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    let dest_resolved = loop {
        if let Ok(canon) = ancestor.canonicalize() {
            break tail.iter().rev().fold(canon, |p, c| p.join(c));
        }
        match (ancestor.parent(), ancestor.components().next_back()) {
            (Some(parent), Some(component)) => {
                tail.push(component.as_os_str().to_owned());
                ancestor = parent;
            }
            _ => break dest_abs.clone(),
        }
    };
    if dest
        .symlink_metadata()
        .is_ok_and(|m| m.file_type().is_symlink())
    {
        return Err("the destination folder is a symbolic link".into());
    }
    if dest_resolved == src_canon {
        return Ok(());
    }
    if dest_resolved.starts_with(&src_canon) {
        return Err(format!(
            "cannot copy {} into itself",
            src.file_name()
                .map_or_else(|| "the folder".into(), |n| n.to_string_lossy().into_owned())
        ));
    }
    std::fs::create_dir_all(dest).map_err(|e| format!("{}: {e}", dest.display()))?;
    for entry in std::fs::read_dir(src).map_err(|e| format!("{}: {e}", src.display()))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let kind = entry.file_type().map_err(|e| e.to_string())?;
        if kind.is_symlink() {
            continue;
        }
        let to = dest.join(entry.file_name());
        if kind.is_dir() {
            copy_dir(&entry.path(), &to)?;
        } else if kind.is_file() {
            // Never copy a file onto itself (see above).
            let same = entry
                .path()
                .canonicalize()
                .ok()
                .zip(to.canonicalize().ok())
                .is_some_and(|(a, b)| a == b);
            if !same {
                std::fs::copy(entry.path(), &to).map_err(|e| format!("{}: {e}", to.display()))?;
            }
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
    let _publish_guard = lock(&state.publish_lock);
    let slug = state.dashboard_for(&slug).map_or(slug, |d| d.slug);
    // The slug becomes a folder under `published/` below: only a slug
    // `valid_slug` accepts may reach `remove_dir_all`, even if the
    // registry file was hand-edited to contain `../…`.
    if !valid_slug(&slug) {
        return (
            StatusCode::NOT_FOUND,
            Json(app_error(
                "notFound",
                format!("no published dashboard '{slug}' (the bundled sample cannot be deleted)"),
            )),
        )
            .into_response();
    }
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
    lock(&state.workspaces).remove(&slug);
    let dir = state.config.data_dir.join("published").join(&slug);
    if dir
        .symlink_metadata()
        .is_ok_and(|m| m.file_type().is_symlink())
    {
        let _ = std::fs::remove_file(&dir);
    } else {
        let _ = std::fs::remove_dir_all(&dir);
    }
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

fn version_string(commit: &str) -> String {
    let version = env!("CARGO_PKG_VERSION");
    if commit.is_empty() || commit == "unknown" {
        version.to_owned()
    } else {
        let short: String = commit.chars().take(7).collect();
        format!("{version} (commit {short})")
    }
}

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
/// Natural Earth populated places (same file pbi-render bundles):
/// the globe island geocodes city labels (Boise, Seattle) offline.
const PLACES_TSV: &str = include_str!("../../pbi-render/assets/geo/places.tsv");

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
    (
        [
            (header::CONTENT_TYPE, content_type),
            (
                header::CACHE_CONTROL,
                "public, max-age=86400, stale-while-revalidate=604800",
            ),
        ],
        body,
    )
        .into_response()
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
        // Case-variant slug (/d/FMCG): redirect to the canonical lowercase
        // address (query kept, e.g. ?edit=1) instead of a 404.
        let dashboards = state.list_dashboards();
        if let Some(canonical) = canonical_slug(&dashboards, slug)
            && canonical != slug
        {
            let location = match uri.query() {
                Some(q) => format!("/d/{canonical}?{q}"),
                None => format!("/d/{canonical}"),
            };
            return (
                StatusCode::PERMANENT_REDIRECT,
                [(header::LOCATION, location)],
            )
                .into_response();
        }
        if !dashboards.iter().any(|d| d.slug == slug) {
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
        .or_else(|| std::env::var_os("DASHCRAFT_BLOB_MAP"))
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
        publish_lock: Mutex::new(()),
        registry_lock: Mutex::new(()),
        config,
    });
    let body_limit = state.config.max_upload_bytes + 1024 * 1024;
    let app = Router::new()
        .route("/", get(landing))
        .route("/landing/{*path}", get(landing_asset))
        .route("/visuals", get(|| async { Html(DOCS_VISUALS) }))
        .route("/visuals/", get(|| async { Html(DOCS_VISUALS) }))
        .route("/designs", get(|| async { Html(DOCS_DESIGNS) }))
        .route("/designs/", get(|| async { Html(DOCS_DESIGNS) }))
        .route("/docs-assets/{*path}", get(docs_asset))
        .route(
            "/assets/world.geo.json",
            get(|| async {
                (
                    [
                        (axum::http::header::CONTENT_TYPE, "application/geo+json"),
                        (
                            axum::http::header::CACHE_CONTROL,
                            "public, max-age=86400, stale-while-revalidate=604800",
                        ),
                    ],
                    WORLD_GEOJSON,
                )
            }),
        )
        .route(
            "/assets/places.tsv",
            get(|| async {
                (
                    [
                        (
                            axum::http::header::CONTENT_TYPE,
                            "text/tab-separated-values; charset=utf-8",
                        ),
                        (
                            axum::http::header::CACHE_CONTROL,
                            "public, max-age=86400, stale-while-revalidate=604800",
                        ),
                    ],
                    PLACES_TSV,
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
        .route("/api/import-url", post(import_url))
        .route("/api/sample", get(sample))
        .route(
            "/api/dashboards",
            get(list_dashboards).post(publish_dashboard),
        )
        .route("/api/dashboards/from-path", post(publish_from_path))
        .route("/api/drafts/new", post(new_draft))
        .route("/api/export-file", post(export_file))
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
    fn view_mode_allows_filter_card_edits_but_not_authoring() {
        // Reading-mode interaction: slicers and filter cards.
        assert!(view_safe_command("canvas.setSlicer"));
        assert!(view_safe_command("report.filter.set"));
        assert!(view_safe_command("report.filter.clear"));
        assert!(view_safe_command("data.refresh"));
        // Authoring stays behind Edit mode.
        assert!(!view_safe_command("report.filter.add"));
        assert!(!view_safe_command("doc.save"));
        assert!(!view_safe_command("doc.undo"));
        assert!(!view_safe_command("model.measure.create"));
    }

    #[test]
    fn sample_workspace_refuses_own_files_and_new_documents() {
        let sample = Some("/srv/sample/AcmeOutfitters.pbip");
        assert_eq!(
            sample_workspace_refusal(
                "doc.open",
                &json!({"path": "/srv/sample/AcmeOutfitters.pbip"}),
                sample
            ),
            None,
            "reopening the sample itself"
        );
        assert!(
            sample_workspace_refusal(
                "doc.open",
                &json!({"path": "/srv/data/uploads/1735689600000-FMCG.pbip"}),
                sample
            )
            .is_some_and(|r| r.contains("/app"))
        );
        assert!(sample_workspace_refusal("doc.new", &json!({}), sample).is_some());
        assert_eq!(
            sample_workspace_refusal("data.refresh", &json!({}), sample),
            None
        );
    }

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
    fn slug_case_variants_resolve_to_the_canonical_slug() {
        let dashboards = vec![Dashboard {
            slug: "fmcg".into(),
            title: "FMCG".into(),
            path: "x".into(),
            source: None,
            updated: None,
        }];
        assert_eq!(canonical_slug(&dashboards, "FMCG"), Some("fmcg"));
        assert_eq!(canonical_slug(&dashboards, "Fmcg/"), Some("fmcg"));
        assert_eq!(canonical_slug(&dashboards, "fmcg"), Some("fmcg"));
        assert_eq!(canonical_slug(&dashboards, "nope"), None);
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
        // Timestamped storage names and internal command tokens never leak.
        assert_eq!(
            sanitize_message(
                "cannot save /srv/data/uploads/1735689600000-FMCG.pbix in place. \
                 Save it as a new PBIP project instead (doc.saveAs)."
            ),
            "cannot save FMCG.pbix in place. Save it as a new PBIP project instead."
        );
        assert_eq!(
            sanitize_message("failed 1735689600000-FMCG.pbix today"),
            "failed FMCG.pbix today"
        );
        assert_eq!(iso_from_unix(0), "1970-01-01T00:00:00Z");
        assert_eq!(iso_from_unix(1_767_225_600), "2026-01-01T00:00:00Z");
    }

    #[test]
    fn file_names_are_sanitised() {
        assert_eq!(safe_file_name("../../etc/passwd"), "passwd");
        assert_eq!(safe_file_name("My Report.pbix"), "My Report.pbix");
        assert_eq!(safe_file_name(".hidden"), "upload.pbix");
        // A registry `source` with header-breaking characters.
        let cleaned = safe_file_name("x\"\r\nSet-Cookie: y");
        assert!(!cleaned.contains(['"', '\r', '\n', ':']), "{cleaned}");
    }

    #[test]
    fn prefixed_paths_and_urls_do_not_leak() {
        assert_eq!(
            sanitize_message("open failed path=/srv/powerbin/published/fmcg/report.pbix"),
            "open failed path=report.pbix"
        );
        assert_eq!(
            sanitize_message("cannot write (/srv/powerbin/sample/report.pbip) today"),
            "cannot write (report.pbip) today"
        );
        assert_eq!(
            sanitize_message(r"failed path=C:\data\published\x\report.pbix, retry"),
            "failed path=report.pbix, retry"
        );
        assert_eq!(
            sanitize_message(
                "fetch https://acct.blob.core.windows.net/data/sales.csv?sv=2024&sig=secret failed"
            ),
            "fetch sales.csv failed"
        );
        // Relative paths and plain text stay as they are.
        assert_eq!(
            sanitize_message("definition/model.tmdl changed"),
            "definition/model.tmdl changed"
        );
        let data = sanitize_value(&json!({"conflicts": [{"path": "/srv/x/y.tmdl"}]}));
        assert_eq!(data, json!({"conflicts": [{"path": "y.tmdl"}]}));
    }

    fn scratch(name: &str) -> PathBuf {
        use std::sync::atomic::{AtomicUsize, Ordering};
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let base =
            option_env!("CARGO_TARGET_TMPDIR").map_or_else(std::env::temp_dir, PathBuf::from);
        let dir = base.join(format!(
            "powerbin-web-{name}-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn copy_dir_onto_itself_keeps_every_file() {
        // The auto-save publish step: the PBIP project already lives in
        // the slug's folder, so each sibling folder is copied onto
        // itself. That must not truncate its files.
        let root = scratch("copy-self");
        let report = root.join("Sales.Report/definition");
        std::fs::create_dir_all(&report).unwrap();
        std::fs::write(report.join("report.json"), b"{\"name\":\"Sales\"}").unwrap();
        copy_dir(&root.join("Sales.Report"), &root.join("Sales.Report")).unwrap();
        assert_eq!(
            std::fs::read(report.join("report.json")).unwrap(),
            b"{\"name\":\"Sales\"}"
        );
        // Into itself is refused, and nothing is created — also when
        // several destination levels do not exist yet, so the guard
        // cannot canonicalize the destination or its parent (the
        // macOS/Windows CI failure: a raw `/var/...` or `C:\...` tail
        // never starts with the canonical `/private/var/...` /
        // `\\?\C:\...` source).
        assert!(copy_dir(&root, &root.join("nested/copy")).is_err());
        assert!(!root.join("nested").exists());
        assert!(copy_dir(&root, &root.join("deep/nested/copy")).is_err());
        assert!(!root.join("deep").exists());
        // Same mismatch through a symlinked spelling of the source
        // (what `/var` vs `/private/var` does on macOS): refused too.
        #[cfg(unix)]
        {
            let link = scratch("copy-link");
            let alias = link.join("alias");
            std::os::unix::fs::symlink(&root, &alias).unwrap();
            assert!(copy_dir(&root, &alias.join("nested/copy")).is_err());
            assert!(!root.join("nested").exists());
            let _ = std::fs::remove_dir_all(&link);
        }
        // A normal copy still copies, missing levels included.
        let dest = scratch("copy-dest");
        copy_dir(&root.join("Sales.Report"), &dest.join("deep/Sales.Report")).unwrap();
        assert_eq!(
            std::fs::read(dest.join("deep/Sales.Report/definition/report.json")).unwrap(),
            b"{\"name\":\"Sales\"}"
        );
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&dest);
    }

    #[test]
    fn export_zip_skips_stale_sources_registry_and_links() {
        let root = scratch("export");
        std::fs::create_dir_all(root.join("Sales.Report")).unwrap();
        std::fs::write(root.join("Sales.pbip"), b"{}").unwrap();
        std::fs::write(root.join("Sales.Report/report.json"), b"{}").unwrap();
        // Left beside the project by auto-save / the registry itself.
        std::fs::write(root.join("Sales.pbix"), b"stale").unwrap();
        std::fs::write(root.join("dashboards.json"), b"[]").unwrap();
        // Unrelated neighbours of the project folder stay out.
        std::fs::write(root.join("notes.txt"), b"private").unwrap();
        std::fs::create_dir_all(root.join("Other.Report")).unwrap();
        std::fs::write(root.join("Other.Report/report.json"), b"{}").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink("/etc/hostname", root.join("Sales.Report/linked")).unwrap();
        let files = collect_project_files(&root, "Sales").unwrap();
        let names: Vec<&str> = files.iter().map(|(n, _)| n.as_str()).collect();
        assert_eq!(names, ["Sales.Report/report.json", "Sales.pbip"]);
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn publish_title_and_file_rules_match_the_form() {
        assert_eq!(publish_title(Some("  Sales  "), "sales").unwrap(), "Sales");
        assert_eq!(publish_title(None, "sales").unwrap(), "sales");
        assert_eq!(publish_title(Some("   "), "sales").unwrap(), "sales");
        assert!(publish_title(Some(&"x".repeat(121)), "sales").is_err());
        assert!(publishable_file(Path::new("FMCG.PBIX")));
        assert!(publishable_file(Path::new("a.pbit")));
        assert!(publishable_file(Path::new("a.pbip")));
        assert!(!publishable_file(Path::new("dashboards.json")));
        assert!(!publishable_file(Path::new("page.html")));
        assert!(!publishable_file(Path::new("noext")));
    }

    #[test]
    fn export_download_name_keeps_unicode_safely() {
        let header = content_disposition("Laporan \u{2014} \u{9500}\u{552e}.pbix");
        assert!(
            header.contains("filename*=UTF-8''Laporan%20%E2%80%94%20"),
            "{header}"
        );
        assert!(!header.contains(['\r', '\n']));
        let hostile = content_disposition("x\"\r\nSet-Cookie: y.pbix");
        assert!(!hostile.contains(['\r', '\n']), "{hostile}");
        assert_eq!(
            content_disposition("../../etc/passwd"),
            content_disposition("passwd")
        );
    }

    #[test]
    fn spreadsheet_import_hosts_are_google_and_microsoft_only() {
        for ok in [
            "https://docs.google.com/spreadsheets/d/x/export?format=csv",
            "https://drive.google.com/file/d/x/view",
            "https://onedrive.live.com/view.aspx?resid=1&download=1",
            "https://contoso-my.sharepoint.com/personal/x/file.xlsx",
            "https://doc-0s-sheets.googleusercontent.com/export/x",
            "https://1drv.ms/x/s!abc?download=1",
            "https://sharepoint.com/:x:/s/site/abc?download=1",
        ] {
            assert!(spreadsheet_host_allowed(ok), "{ok}");
        }
        for no in [
            "http://docs.google.com/spreadsheets/d/x/export",
            "https://example.com/sheet.csv",
            "https://docs.google.com.evil.example/sheet.csv",
            "https://evil.example@docs.google.com.evil.example/x",
            "https://127.0.0.1/admin",
            "https://1drv.ms.evil.example/x/s!abc",
        ] {
            assert!(!spreadsheet_host_allowed(no), "{no}");
        }
    }

    /// A PBIX with a model edit (new measure) and a report edit (added
    /// page): the write-back persists the page, stays dirty, and warns
    /// that only Save as project keeps the measure — it used to refuse
    /// the whole save, so a reload lost the page with the measure.
    #[test]
    fn pbix_save_persists_report_edits_and_warns_about_model_edits() {
        let sample = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../reference/samples/microsoft/Regional Sales Sample.pbix");
        if !sample.exists() {
            println!("SKIP: {} missing", sample.display());
            return;
        }
        let dir =
            std::env::temp_dir().join(format!("powerbin-web-partial-save-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("sample.pbix");
        std::fs::copy(&sample, &path).unwrap();
        let state = AppState {
            config: Config {
                bind: "127.0.0.1:0".into(),
                data_dir: dir.clone(),
                static_dir: dir.clone(),
                sample_dir: None,
                max_upload_bytes: 1024 * 1024,
            },
            registry: Registry::default_catalog(),
            policy: PathPolicy::restricted([dir.clone()], [dir.clone()]).unwrap(),
            blob_map: None,
            workspaces: Mutex::new(HashMap::new()),
            requests: Mutex::new(HashMap::new()),
            dashboards: Mutex::new(Vec::new()),
            publish_lock: Mutex::new(()),
            registry_lock: Mutex::new(()),
        };
        let workspace = state.workspace_for(None).unwrap();
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let doc_id = runtime.block_on(async {
            let ctx = Ctx::new(CallerKind::App);
            let opened = state
                .registry
                .execute(
                    &workspace,
                    "doc.open",
                    json!({"path": path.to_string_lossy(), "autoRefresh": false}),
                    &ctx,
                )
                .await
                .unwrap();
            let doc_id = opened["docId"].as_str().unwrap().to_owned();
            let table = workspace
                .find(&doc_id)
                .unwrap()
                .session()
                .document()
                .model
                .as_ref()
                .unwrap()
                .tables[0]
                .name
                .clone();
            state
                .registry
                .execute(
                    &workspace,
                    "model.measure.create",
                    json!({"docId": doc_id, "table": table, "name": "YoY Test", "expression": "1"}),
                    &ctx,
                )
                .await
                .unwrap();
            state
                .registry
                .execute(
                    &workspace,
                    "report.page.add",
                    json!({"docId": doc_id, "displayName": "YoY Page"}),
                    &ctx,
                )
                .await
                .unwrap();
            doc_id
        });
        let result = save_pbix_in_place(&state, None, &workspace, &json!({"docId": doc_id}))
            .expect("the PBIX save is intercepted");
        assert_eq!(result["status"], "ok", "{result}");
        assert_eq!(result["data"]["dirty"], true, "{result}");
        let warnings = result["data"]["warnings"].as_array().unwrap();
        assert_eq!(warnings.len(), 1, "{result}");
        assert!(
            warnings[0].as_str().unwrap().contains("Save as project"),
            "{result}"
        );
        // The file on disk has the added page and the original model.
        let reopened = pbi_core::open_path(&path, &pbi_core::OpenOptions::default()).unwrap();
        assert!(
            reopened.document.reports[0]
                .pages
                .iter()
                .any(|p| p.display_name == "YoY Page"),
            "the added page persisted in the PBIX"
        );
        assert!(
            !reopened
                .document
                .model
                .as_ref()
                .unwrap()
                .tables
                .iter()
                .flat_map(|t| &t.measures)
                .any(|m| m.name == "YoY Test"),
            "the measure is not claimed to be in the PBIX"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
