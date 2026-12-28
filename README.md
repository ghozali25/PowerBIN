<p align="center"><img src="docs/images/powerbin-mark.png" width="160" alt="PowerBIN logo"></p>

# PowerBIN

**Open Power BI files anywhere — browser, native app and CLI written in Rust.**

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

## Screenshots

![PowerBIN tour: dashboard, editor and globe chart](docs/images/powerbin-tour.gif)

**Published dashboard** — the bundled Acme Outfitters sample in view mode,
with slicers, KPI cards and animated charts.
**Dashboard terbit** — contoh Acme Outfitters dalam mode lihat, dengan
slicer, kartu KPI dan chart beranimasi.

![Acme Outfitters dashboard in PowerBIN view mode](docs/images/powerbin-dashboard.png)

**Report editor** — ribbon, Filters, Visualizations and Data panes around
the canvas.
**Editor laporan** — ribbon, panel Filters, Visualizations dan Data di
sekeliling kanvas.

![PowerBIN report editor with Filters, Visualizations and Data panes](docs/images/powerbin-editor.png)

**Globe chart** — plain country names, pins and the Facing Viewer panel.
**Chart globe** — nama negara polos, pin dan panel Facing Viewer.

![PowerBIN globe chart with country labels and Facing Viewer panel](docs/images/powerbin-globe.png)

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

Desktop and web live on the same `main` branch and share the engine crates
and the Svelte UI; only the transport differs (Tauri IPC vs HTTP). The web
server, `powerbin-web`, is a small Rust (Axum) HTTP server over the same
command registry. It serves:

- a **landing page** at `/` with the live list of published dashboards;
- **published dashboards** at `/d/<slug>` — shareable URLs that open the
  report in the browser with slicers and cross-filtering, no sign-in;
- **upload/publish**: post a PBIX/PBIT file with a slug and title and it
  gets its own `/d/<slug>` URL (the landing page has a form for this);
- the full app at `/app` for opening your own file in the browser.

The bundled Acme Outfitters sample is published by default at
`/d/acme-outfitters`. A public instance runs at
[powerbin.hiddenlab.me](https://powerbin.hiddenlab.me).

```sh
cd app && npm ci && npm run build && cd ..
cargo run --release -p powerbin-web   # http://127.0.0.1:8080/
# publish a dashboard:
curl -F slug=my-report -F title="My Report" -F file=@report.pbix \
  http://127.0.0.1:8080/api/dashboards
# then open http://127.0.0.1:8080/d/my-report
```

### Deploy with Docker

The image is multi-arch friendly (build it on/for the target arch, e.g.
linux/arm64 on a small ARM VPS next to other services). The container
listens on 8080; map any free host port, cap the memory and keep published
dashboards in a volume:

```sh
git clone https://github.com/ghozali25/PowerBIN && cd PowerBIN
docker build --build-arg POWERBIN_COMMIT=$(git rev-parse --short HEAD) -t powerbin-web .
docker run -d --name powerbin-web --restart unless-stopped \
  --memory=1g -p 127.0.0.1:8090:8080 -v powerbin-data:/data powerbin-web
curl http://localhost:8090/api/version
# {"name":"powerbin-web","version":"0.6.0","commit":"<short HEAD>"} — the
# commit field proves which build is live after a redeploy.
```

Put a reverse proxy (nginx/Caddy) with HTTPS in front for a public
hostname. Configuration is via `POWERBIN_BIND`, `POWERBIN_DATA_DIR`,
`POWERBIN_STATIC_DIR`, `POWERBIN_SAMPLE_DIR` and
`POWERBIN_MAX_UPLOAD_MB`. There is no auth yet; reads are confined to the
data/sample dirs and writes to the data dir, but treat a public instance
as a demo, not a vault.

CI runs on every push to `main` (fmt, clippy, tests on Linux/macOS/Windows,
app build, cargo-deny) and is currently green.

## Status

PowerBIN is mainly a **viewer** today, with a growing set of undoable
edits saved back to PBIP projects. Advanced modeling, most of the Format
pane and Power Query editing are not there yet.

## Update Docker
```sh
docker pull ghcr.io/ghozali25/powerbin-web:latest && docker rm -f powerbin-web && docker run -d --name powerbin-web --restart unless-stopped --memory=1g -p 127.0.0.1:8090:8080 -v powerbin-data:/data ghcr.io/ghozali25/powerbin-web:latest && sleep 3 && curl -s http://localhost:8090/api/version
```

## License and attribution

PowerBIN is based on the DashCraft contributors, and is open source under
either the [MIT License](LICENSE-MIT) or the
[Apache License, Version 2.0](LICENSE-APACHE), at your option. See
[NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

PowerBIN is an independent project, not affiliated with, endorsed or
sponsored by Microsoft. "Power BI" and "Microsoft" are trademarks of
Microsoft, used only to say which files PowerBIN opens.
