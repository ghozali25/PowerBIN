# PowerBIN — Plan: Web version + Animated style convert

Agreed with ali, 21 Dec 2026. Desktop + web in ONE branch (`main`).
Web is for portfolio demo. Host: VPS `secretlab` (ARM aarch64, 12 GB RAM,
runs Odoo) as separate memory-limited container; domain planned
`powerbin.hiddenlab.me`. No accounts, no Microsoft-style licensing:
self-hosted, visitors view without login.

## Phase 1 — Web MVP (in progress, 21 Dec 2026)

- New crate `crates/powerbin-web` (Axum): serves the Svelte frontend,
  `POST /api/ops` runs the same `pbi_ops` command registry as desktop,
  persistent document workspace, cancel/catalog/version endpoints.
- Frontend transport switch: Tauri IPC on desktop, HTTP fetch in browser.
  Same Svelte code, desktop behavior unchanged.
- Upload from browser (size cap, path-traversal guard: only data dir +
  sample dir openable). Optional password lock for upload (ali to decide).
- Published dashboards: gallery at `/`, each dashboard at `/d/<slug>`
  (slug chosen by ali at publish), sample Acme Outfitters at
  `/d/acme-outfitters` so visitors see a live dashboard immediately.
- Dockerfile (ARM64-compatible) + reverse proxy + HTTPS on secretlab.
- Verification rule (ali, 20 Dec 2026): full local-vs-remote hash diff
  before every push, generated-docs tests before push, never claim green
  before CI gate is green on GitHub.

## Phase 2 — Animated style (from ali's PowerBA)

Source: ghozali25/PowerBA (https://ghozali25.github.io/PowerBA/) —
React bklit charts + effects (Particle Line, Aurora Strands, Glitch Bars,
Glyph Rain, Slice Sparks, Warm Glow, Light Band), design variants per
chart (gauge has 13). PowerBIN visuals are stiff because they replicate
the PBIX exactly; PowerBA is animated but weaker engine. Combine:
PowerBIN brain (DAX, slicers, cross-filter), PowerBA face.

- Two render modes: **Fidelity** (current, exact PBIX look, default) and
  **Animated** (bklit charts + effects, for portfolio/presentation).
- bklit React components mounted as islands inside the Svelte frontend,
  one per visual; data still computed by the PowerBIN engine.
- bklit charts added to PowerBIN's chart list (Visualizations pane) as
  official visual choices alongside fidelity charts.
- One **Convert Style** menu in the Home ribbon (new "Style" group):
  convert all visuals on page/report Fidelity <-> Animated, or per
  selected visual + effect choice. Same toggle on published `/d/<slug>`
  pages for visitors.
- Convert changes drawing only — data, fields, filters, slicers,
  cross-filter unchanged.
- Style choice persists: saved with the document (PowerBIN metadata,
  PBIX/PBIP original stays valid for Power BI Desktop). Reopening keeps
  the style; changing it means converting again via the same menu.
  Published dashboard shows the last saved style; re-publish updates the
  same URL.
- Mapping (initial): column/bar -> bklit Bar (opt. Glitch Bars),
  line -> Line/Particle Line, area -> Area gradient, donut/pie ->
  Ring/Pie, gauge -> 13 PowerBA variants, card/KPI -> animated number,
  table/matrix/slicer stay fidelity. Then sankey, radar, waterfall, etc.
- Before coding phase 2: present full mapping list for ali's approval.

## Not now

- Indonesian UI: not needed (ali, 20 Dec 2026).
- PostgreSQL/Odoo connector: not yet (ali, 20 Dec 2026).
- release.yml / fuzz.yml / screen-reader.yml workflows: adapt later.
- Env vars still `DASHCRAFT_*`: rename later.
