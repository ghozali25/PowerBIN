# Rencana: ambil fitur BIcraft yang belum ada di PowerBIN

Riset 21 Des 2026 dari clone BIcraft (`digorpeptra/BIcraft`, fork
`ghozali25/BIcraft`) vs PowerBIN/DashCraft saat ini. Belum ada kode diubah;
dokumen ini daftar + penilaian port + urutan prioritas untuk keputusan ali.

## Lisensi dan atribusi (wajib)

- BIcraft: **MIT OR Apache-2.0** (`LICENSE-MIT`, `LICENSE-APACHE`), copyright
  "the BIcraft contributors". Kompatibel dengan lisensi PowerBIN yang sama.
- Setiap kode yang diport wajib membawa baris copyright BIcraft di
  `NOTICE`/`THIRD_PARTY_NOTICES.md` PowerBIN, sama seperti baris DashCraft
  yang dipertahankan. BIcraft sendiri mencontohkan ini: `NOTICE`-nya mencatat
  port dari DashCraft (xpress8, powerpivot), Microsoft ESE (xpress9, MIT),
  d3 (BSD), font OFL, dll.
- Hati-hati komponen pihak ketiga di dalam BIcraft: font (OFL, nama
  terdaftar), skema PBIR Microsoft (MIT), BPA rules Microsoft (MIT). Port
  kode BIcraft murni aman; aset/font/skema ikut aturan lisensinya masing-masing
  dan harus dicatat per komponen.

## Fakta pembanding (terverifikasi)

- Menu aktif: PowerBIN audit ribbon 105 kontrol, **35 berfungsi penuh**,
  58 penjelasan, 11 nonaktif kontekstual. BIcraft 353 command, 245 tombol
  ribbon/menu aktif sesuai state.
- Render FMCG_Export.pbix ali: PowerBIN lebih setia (combo/tabel/slicer data
  asli, pivotTable error, KPI terpotong). BIcraft hanya 5/9 visual data asli;
  visual hierarchy/expression tampil "preview" nilai karangan.
- Jadi yang diambil dari BIcraft adalah **fitur authoring/engine**, bukan
  renderer-nya. Renderer PowerBIN dipertahankan.

## Fitur BIcraft yang belum ada / lemah di PowerBIN

| Fitur | BIcraft | PowerBIN sekarang | Port realistis? |
|---|---|---|---|
| Tulis PBIX penuh (VertiPaq encoder + XPress9) | ✅ dibuka Desktop | ❌ save PBIP saja | Ya, tapi besar: `pbixwriter` 2,6k baris + encoder di `vertipaq` (11k) + `xpress9` (9k, port Microsoft ESE MIT) |
| DAX katalog 472 fungsi + validasi typed | ✅ | ⚠️ 299 fungsi | Sebagian: tambah fungsi per kelompok ke `pbi-dax`, bukan ganti engine |
| Power Query editor (tulis M dari UI) | ✅ editor + evaluator | ⚠️ refresh jalan, editor read-only | UI editor di Svelte + command registry; evaluator M PowerBIN sudah ada (384/941 fungsi) |
| Konektor data (82/~211 jalan) | ✅ SQL/PG/MySQL/dll (kebanyakan tes server palsu) | ⚠️ offline subset, blob map | Per konektor; mulai PostgreSQL (relevan Odoo ali) |
| RLS/OLS authoring + view as role | ✅ | ⚠️ view as ada, authoring tidak | Ya: command + UI role editor |
| Format pane lengkap (semua opsi terkatalog) | ✅ | ⚠️ 101 properti/13 tipe visual | Bertahap per tipe visual dari katalog BIcraft |
| Hierarchy visual (matrix/pivot expand, drill) | ⚠️ justru lemah di BIcraft (preview) | ⚠️ pivot FMCG error | **Jangan ambil dari BIcraft** — perbaiki sendiri di renderer PowerBIN |
| Custom visual .pbiviz + 14 visual sendiri | ⚠️ impor, script tidak dijalankan | ❌ (punya Animated bklit) | Rendah prioritas; bklit sudah menutup kebutuhan porto |
| Template laporan (13) + galeri ikon Lucide | ✅ | ❌ | Mudah: template PBIP + ikon MIT |
| Server multi-user OIDC + Kubernetes | ⚠️ preview, belum IdP asli | ⚠️ web slug tanpa auth | Nanti; auth sederhana dulu bila ali mau kunci upload |
| Best Practice Analyzer (BPA rules) | ✅ | ⚠️ linter 23 rules sendiri | Mudah-sedang: tambah rules dari BPARules (MIT Microsoft) |
| DirectQuery folding SQL | ⚠️ sebagian | ❌ | Besar, prioritas rendah untuk porto |
| Engine data besar (100M baris, beyond-RAM) | ✅ klaim bench sendiri | ⚠️ cukup untuk file ali | Tidak perlu sekarang |
| Undo history UI, command palette | ✅ | ⚠️ undo ada, palette tidak | Mudah di frontend |

## Urutan prioritas (dampak vs usaha)

1. **Menu nonaktif jadi aktif (gelombang 1)** — dampak langsung keluhan ali.
   Ambil pola command BIcraft untuk yang engine PowerBIN sudah bisa:
   new measure/column/table editor lengkap, hierarchy level edit, data column
   delete, format painter. Usaha sedang, tanpa port engine.
2. **Hierarchy/pivot visual diperbaiki** — bug nyata di FMCG ali; kerja di
   renderer sendiri (BIcraft tidak membantu di sini). Dampak tinggi untuk
   dashboard ali.
3. **Format pane diperluas** dari katalog BIcraft per tipe visual.
4. **RLS/OLS authoring + view as** — command registry + UI.
5. **Power Query editor** — UI tulis M di atas evaluator yang ada; konektor
   PostgreSQL pertama (nyambung Odoo ali).
6. **DAX fungsi tambahan** per kelompok dari katalog 472 (target fungsi yang
   sering dipakai dulu, dites lawan hasil Desktop seperti pola DashCraft).
7. **Tulis PBIX** — dampak besar (file hasil edit dibuka Desktop), usaha
   terbesar: port `xpress9` + VertiPaq encoder + `pbixwriter`, adaptasi ke
   model `pbi-model`. Lakukan sebagai fase sendiri dengan tes round-trip
   FMCG: buka → edit → tulis PBIX → buka lagi di PowerBIN + verifikasi
   struktur. Atribusi BIcraft + Microsoft ESE wajib di NOTICE.
8. **Template + ikon + BPA rules + command palette** — pelengkap murah.
9. **Auth server** bila ali memutuskan upload dikunci; OIDC/Kubernetes
   BIcraft tidak diambil (preview, berlebihan untuk porto).

## Yang tidak diambil

- Renderer/UI egui BIcraft (membunuh bklit/DOM; render hierarchy-nya lebih
  lemah dari PowerBIN pada file ali).
- Engine data 100M/beyond-RAM dan DirectQuery (tidak dibutuhkan porto).
- Klaim konektor 82: kebanyakan baru dites server palsu; ambil per konektor
  dengan tes layanan asli.

## Cara port yang aman

- Per fitur, bukan salin repo: baca implementasi BIcraft, port ke crate
  `pbi-*` yang setara, tes dengan FMCG_Export.pbix + Acme, catat atribusi
  di NOTICE pada commit yang sama.
- Fork `ghozali25/BIcraft` dipertahankan sebagai referensi; tidak di-merge
  ke PowerBIN (struktur crate beda total: 72 crate vs 17).
