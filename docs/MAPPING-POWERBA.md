# Mapping PowerBA → PowerBIN (riset struktur, 21 Des 2026)

Tujuan: halaman publish PowerBIN tampil **1:1 seperti dashboard PowerBA**
(video FMCG Export ali), bukan canvas fidelity Power BI + overlay effect.
Dokumen ini hasil riset struktur kedua repo; belum ada kode yang diubah.

## 1. Struktur PowerBA (`ghozali25/PowerBA`, master `26d35ba`)

Situs statis GitHub Pages. Tiga lapis:

### 1a. Halaman dashboard (contoh `fmcg.html`, 342 baris + data tertanam)

- **Layout kartu absolut** di halaman 1280×720: tiap visual adalah
  `<div class="v" data-vid="...">` dengan posisi/ukuran piksel persis
  (kpis, combo, tblYear, dest/map, donut, pivot) + 2 slicer dropdown
  (Year, Country) + judul. Kartu membulat, bayangan lembut
  (`css/powerba-ui.css`, `css/parity.css`, `css/ux.css`).
- **Data tertanam di halaman**: `const DATA=[[...],...]` baris mentah
  `[year, month, category, invoice, customer, destenation, qty, totalPrice]`
  (7.701 baris Sales). Tidak ada server: semua agregasi di browser.
  `assets/fmcg-export.json` adalah spec dashboard hasil ekstraksi PBIX
  (nama, halaman, visual + posisi); `assets/world.geo.json` geometri peta.
- **`render()` satu fungsi**: filter baris oleh slicer (`sel.year`,
  `sel.country`) lalu gambar ulang SEMUA visual dari baris terfilter:
  - KPI: 4 kartu HTML (label, delta % tahun terakhir vs sebelumnya,
    angka besar, sparkline bklit `renderSpark`, tooltip detail).
  - Combo Total Revenue: bklit React `PowerBABklit.renderCombo`
    (bar totalPrice + line invoice, dua sumbu).
  - Donut Category Product: bklit React `renderDonut`
    (slice + angka total di tengah + legend persen).
  - Map Destination: **ECharts** `map`/`effectScatter` di atas
    `world.geo.json` (filled choropleth log-scale atau bubble ripple,
    fokus region/negara, klik untuk fokus). Catatan: globe berputar di
    video ali berasal dari katalog (`js/bklit-catalog.js` geo family:
    globe trackball quaternion + tabel "facing viewer"), bukan fmcg.html
    versi clone ini — perlu konfirmasi versi live vs clone.
  - Tabel By Year + pivot Destination×Country: HTML `<table>` biasa.
- **Editor bawaan**: tombol Edit membuka panel Fields/Properties,
  drag/resize kartu, rename judul — mode view adalah default.

### 1b. Katalog visual (`visuals.html` 173 baris, `designs.html` 237 baris)

- `js/bklit-catalog.js` (1.118 baris): 42 kartu visual. Chart bklit
  dirender React via `PowerBABklit.renderCatalog(el, type, data, design)`;
  sisanya (globe, choropleth, effect, chart non-bklit) digambar
  canvas/SVG di file ini, termasuk 7 effect dan geo family.
- `designs.html`: varian desain per chart (gauge 13, KPI 12 tema, dll)
  memakai `renderDesignCombo` + selector desain katalog.
- Data katalog adalah data contoh tetap `{months, cats, dests}`.

### 1c. Mesin chart & animasi

- **bklit React**: sumber `bklit-src/` (registry shadcn-style, MIT) +
  `bklit-entry.tsx` (API `renderCombo/renderDonut/renderSpark/
  renderCatalog/renderVisual`, React root per elemen via WeakMap) +
  `bklit-group-a/b/c.tsx`. Di-build jadi `js/bklit-charts.js` (bundle).
  Dependensi: react 19, motion, d3-*, @base-ui/react, @number-flow/react.
  CSS: `css/bklit.css` hasil build `css/bklit-input.css` (Tailwind),
  variabel `--chart-1..5`.
- **ECharts** (`js/echarts.min.js`): map/globe-adjacent, tabel editor,
  fallback katalog.
- **`js/powerba-anim.js`** (213 baris): lapisan animasi global —
  membungkus `echarts.init/setOption` (gradient, stagger
  `animationDelay`, universalTransition, replay saat masuk viewport via
  IntersectionObserver), count-up angka KPI (`.kpi .n`), sparkline draw.
  Inilah yang membuat dashboard terasa hidup; chart-nya sendiri statis
  tanpa file ini.
- Lainnya: `js/pbix-*.js` + `js/dax.js` (parser PBIX di browser untuk
  viewer/editor), `js/editor.js`, `js/powerba-ui.js` (drawer navigasi
  D/V/S, tema), SweetAlert2.

## 2. Struktur PowerBIN (`~/workspace/powerbin-src`)

- **Engine Rust** (`crates/pbi-*`): buka PBIX/PBIP, DAX, refresh,
  `canvas.render` menghasilkan SVG fidelity per halaman; ops registry
  (`export.visualData` = data ringkasan per visual sebagai CSV,
  filter/slicer/cross-filter sudah diterapkan).
- **Frontend Svelte** (`app/src/`): `App.svelte` (4.218 baris, shell +
  view mode `/d/<slug>`), `components/views/ReportCanvas.svelte`
  (1.857 baris, canvas SVG fidelity + interaksi edit),
  `components/AnimatedVisual.svelte` (250 baris, overlay per visual),
  `lib/animated.ts` (registry 48 chart + renderer SVG + style
  localStorage), `lib/fx.ts` (7 effect canvas rAF),
  `lib/backend.ts` (transport ops HTTP/Tauri, `visualDataCsv`).
- **bklit vendored** (`app/src/bklit/`, 2,7 MB): salinan persis
  `bklit-src/` + entry/group dari PowerBA + `bklit.css`. Sudah ter-bundle
  dan dipanggil AnimatedVisual untuk chart yang punya komponen bklit;
  sisanya jatuh ke renderer SVG `animated.ts` + effect `fx.ts`.
- **View mode**: `/d/<slug>` default view (tanpa ribbon/pane edit),
  tombol Edit eksplisit, guard server menolak mutasi/save untuk slug.
  Yang dirender tetap **canvas fidelity**, bukan layout kartu PowerBA.

### Gap inti

| Aspek | PowerBA | PowerBIN sekarang |
|---|---|---|
| Layout publish | Kartu dashboard membulat, judul + slicer di atas | Halaman fidelity Power BI persis PBIX |
| KPI | Kartu sparkline+delta+tooltip, count-up | Visual card fidelity / overlay angka |
| Combo/donut | bklit React di kartu | bklit hanya bila visual di-convert manual |
| Map/globe | ECharts map + globe katalog berputar | Tidak ada (stylised tile-grid) |
| Tabel | HTML rapi di kartu | Tabel fidelity |
| Slicer | Dropdown Year/Country menggerakkan semua | Slicer fidelity di canvas |
| Animasi | powerba-anim global (stagger, replay, count-up) | Entrance per overlay + effect canvas |
| Data | Baris mentah tertanam, agregasi browser | Engine Rust, visualData per visual |

## 3. Mapping konkret

Prinsip: **mode dashboard PowerBA adalah permukaan view publish baru**,
bukan overlay di canvas. Editor fidelity tetap untuk Edit.

| Komponen PowerBA | Taruh di PowerBIN | Data dibutuhkan | Gap |
|---|---|---|---|
| Layout kartu + judul + slicer (`fmcg.html` + `powerba-ui.css`) | Komponen baru `app/src/components/views/DashboardView.svelte`, dipakai `App.svelte` saat `viewMode` | Daftar visual halaman + rect + judul dari `documentViews` | Pemetaan rect PBIX → grid kartu; CSS kartu diport dari powerba-ui.css |
| KPI card (HTML + `renderSpark` + count-up) | Di DashboardView, per visual card/kpi | Nilai + seri sparkline + delta: `export.visualData` visual terkait / measure | Delta YoY butuh seri waktu; count-up dari powerba-anim diport ke `lib/` |
| Combo (`renderCombo`) | bklit vendored yang sudah ada, dipanggil DashboardView | Baris `{date,totalPrice,invoice}` dari visualData combo | Adapter CSV→ComboRow generik (2 measure) |
| Donut (`renderDonut`) | bklit vendored | `{label,value,color}` dari visualData donut/pie | Adapter generik kategori+measure |
| Map ECharts + `world.geo.json` | Tambah echarts + geojson ke `app/` (bundle terpisah, lazy) | Kategori negara + measure dari visualData map | Dependensi baru besar; kode map fmcg diport |
| Globe katalog (trackball + facing table) | Port geo family `js/bklit-catalog.js` ke `app/src/lib/globe.ts` | Sama seperti map | Belum ada sama sekali di PowerBIN |
| Tabel HTML | DashboardView render `<table>` dari visualData | Baris+kollom visualData | Format angka compact seperti PowerBA |
| Slicer dropdown | DashboardView, menggerakkan canvas ops slicer yang ada | Nilai slicer dari documentViews | Sinkronisasi state slicer ↔ engine |
| `powerba-anim.js` | Port ke `app/src/lib/powerbaAnim.ts`, aktif di DashboardView | — | Membungkus echarts + count-up + replay viewport |
| Katalog 42 + designs | Tetap di Visualizations pane editor (sudah masuk) | Data contoh katalog | Bukan bagian dashboard publish |
| Effect 7 (`fx.ts`) | Opsional per kartu dashboard | — | Sudah ada; jangan menimpa fidelity lagi |

## 4. Urutan pengerjaan terstruktur

1. **DashboardView kerangka**: layout kartu dari rect visual halaman,
   judul, slicer dropdown; visual belum dikenal jatuh ke SVG fidelity
   di dalam kartu. Verifikasi visual lokal vs screenshot PowerBA.
2. **KPI + combo + donut + tabel** memakai bklit vendored + adapter
   visualData; count-up + sparkline.
3. **powerba-anim port**: stagger/replay/count-up global di dashboard.
4. **Map ECharts + world.geo.json**, lalu **globe katalog**.
5. **Slicer/cross-filter** dashboard menggerakkan engine; guard view
   mode tetap.
6. Satu push → CI/Docker hijau → ali pull → nilai dari screenshot.
   Tidak ada klaim 1:1 sebelum langkah 6.

## 5. Risiko

- **Data generik vs FMCG**: PowerBA dashboard ditulis tangan per
  dashboard (DATA tertanam, agregasi khusus). PowerBIN harus generik
  dari visual PBIX apa pun — adapter per tipe visual adalah pekerjaan
  inti, hasil untuk PBIX lain bisa berbeda dari FMCG.
- **Delta/sparkline KPI** tidak selalu bisa diturunkan dari visualData
  card tunggal; mungkin perlu query measure tambahan ke engine.
- **Bundle**: echarts + geojson + bklit menambah ukuran; lazy-load
  hanya di view mode.
- **Globe versi live vs clone**: video ali menunjukkan globe di
  dashboard FMCG, clone fmcg.html memakai map ECharts — konfirmasi
  sumber globe dashboard sebelum port.
- **Dua permukaan render** (fidelity editor vs dashboard view) harus
  tetap sinkron soal slicer/filter agar angka tidak beda.

## Koreksi + implementasi (21 Des 2026, ali "ya kerjakan")

- Semua chart/map dari **bklit, tanpa ECharts** (koreksi ali).
- DashboardView kartu PowerBA di view mode publish (`DashboardView.svelte`,
  AnimatedVisual `forceAnimated`).
- Flow dokumen: slug **pilihan user** saat publish (SweetAlert, bentrok
  ditolak jelas, tanpa auto -2), save manual draft ke data dir, rename
  judul, **auto-save** debounce 2 dtk ke server (/data) + indikator
  "Saved HH:MM" untuk dashboard ber-slug di Edit mode.
- Halaman dokumentasi `/visuals` + `/designs` port PowerBA (bklit),
  terhubung dari landing.
