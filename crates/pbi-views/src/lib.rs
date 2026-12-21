//! UI projections of an open document, shared by the desktop app
//! (`powerbin-app`, over Tauri IPC) and the web server (`powerbin-web`, over
//! HTTP): the DTOs the Svelte UI receives besides the registry commands
//! ([`dto`]), the mapping from `pbi-model` / `pbi-core` into them
//! ([`mapping`]) and the pane views built on top ([`views`]: TMDL view,
//! Format pane, report theme).
//!
//! Extracted from `app/src-tauri` so both front ends serve byte-identical
//! shapes from one branch. The optional `specta` feature derives
//! `specta::Type` for the desktop app's TypeScript binding export; the web
//! server leaves it off and serializes the DTOs as plain JSON.

pub mod dto;
pub mod mapping;
pub mod views;
