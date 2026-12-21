<p align="center"><img src="docs/images/powerbin-mark.png" width="160" alt="PowerBIN logo"></p>

# PowerBIN

**Open Power BI files anywhere, offline, in a native app and CLI written in Rust.**

PBIP, PBIX and PBIT reports with their data, DAX and Power Query M engines,
and interactive report pages, on macOS, Windows and Linux. No Power BI
Desktop, no Windows VM, no sign-in.

- **Interactive reports** — slicers, cross-filtering, tooltips, scrolling
  tables and expandable matrices, drawn by built-in Rust visuals.
- **Real engines** — its own DAX and Power Query M engines, a clean-room
  VertiPaq decoder and an Arrow + DataFusion storage engine load and
  evaluate the model offline.
- **Agent-ready** — every capability is a typed command, so the app, the
  CLI, a JSON-RPC server and an MCP server for AI agents all run the same
  code.

## Get started

Needs Rust ([rustup](https://rustup.rs)) for the CLI and the app, and
Node 20.19+ or 22.12+ for the app.

```sh
git clone https://github.com/ghozali25/PowerBIN
cd PowerBIN
cargo build --release -p powerbin-cli
target/release/powerbin inspect path/to/report.pbix
```

## Web version (desktop + web, one branch)

The same Svelte UI also runs in a plain browser against `powerbin-web`, a
small Rust HTTP server over the same command registry — for sharing
published dashboards, each with its own URL (`/d/<slug>`), plus a gallery
at `/`. The bundled Acme Outfitters sample is published by default at
`/d/acme-outfitters`.

```sh
cd app && npm ci && npm run build && cd ..
cargo run --release -p powerbin-web   # http://127.0.0.1:8080/
# publish a dashboard:
curl -F slug=my-report -F title="My Report" -F file=@report.pbix \
  http://127.0.0.1:8080/api/dashboards
```

Or with Docker (arm64-friendly, e.g. a small ARM VPS next to other
services): `docker build -t powerbin-web .` then run it with a memory cap
and a data volume — see the `Dockerfile` header. Configuration is via
`POWERBIN_BIND`, `POWERBIN_DATA_DIR`, `POWERBIN_STATIC_DIR`,
`POWERBIN_SAMPLE_DIR` and `POWERBIN_MAX_UPLOAD_MB`. There is no auth yet;
reads are confined to the data/sample dirs and writes to the data dir, but
treat a public instance as a demo, not a vault.

## Status

PowerBIN is mainly a **viewer** today, with a growing set of undoable
edits saved back to PBIP projects. Advanced modeling, most of the Format
pane and Power Query editing are not there yet.

## License and attribution

PowerBIN is based on [DashCraft](https://github.com/Jxck-S/dashcraft) by
Jack Sweeney and the DashCraft contributors, and is open source under
either the [MIT License](LICENSE-MIT) or the
[Apache License, Version 2.0](LICENSE-APACHE), at your option. See
[NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

PowerBIN is an independent project, not affiliated with, endorsed or
sponsored by Microsoft. "Power BI" and "Microsoft" are trademarks of
Microsoft, used only to say which files PowerBIN opens.
