<!-- en -->
# Changelog

Notable changes to Rekaluna. Dates use the UTC timezone.

## Unreleased — 2026-12-08

### Added

- **Print Queue** — batch Quick Print and Photo Sheet jobs with per-job copies, reorder, per-job Price Desk pricing, paper-usage totals, and combined output (print / one PDF / ZIP).
- **Print Presets** — built-in page setups (A4/Letter/F4 documents, photo sheets, 2R/4R/5R crop, borderless) plus user-saved presets in the Quick Print and Photo Sheet tools.
- **Preflight check** — plain-language warnings for low-resolution images at print size, crop risk, off-page objects, and empty frames, with fix suggestions. Never blocks printing. Resolution warnings follow the image's actual fit mode.
- **Printer profile** (Settings → Printer) — you declare borderless/duplex support; presets that need a capability are marked instead of assumed.
- **Docs** — documentation renders in-app at `/docs`, sourced from the `docs/` markdown files (English and Indonesian).
- Keyboard shortcuts for print (`Ctrl P`), save PDF (`Ctrl S`), and undo/redo (`Ctrl Z` / `Ctrl Shift Z`) in the tools. Full list in [Shortcuts](./pintas.md).

### Changed

- **Quick Print editor rebuilt around the print workflow.** The page is the focus: a zoomable stage with a live page-size chip, fit / 100% zoom controls, and optional snapping. Actions appear where they belong — the selection bar shows crop, replace, fit, duplicate, rotate, arrange and delete for what's selected; page setup, object details and layers live in one slim side panel (a bottom sheet on phones).
- **Red Rekaluna identity everywhere** — the original red is the app's single accent (buttons, focus, selection, active states) across the workspace and the editor.
- Importing is batched: dropping or pasting several images creates one undo step, and unreadable or unsupported files are reported instead of failing silently.
- Undo/redo is selection-aware and reliable — drag gestures and sliders produce one history step each, and the buttons reflect what is actually possible.
- The editor is touch-ready: large handles, a fixed bottom action bar, layers that reorder without a mouse, and object/page panels as bottom sheets.

### Fixed

- Double undo/redo when `Ctrl Z` / `Ctrl Shift Z` were pressed.
- `Ctrl V` now picks the right source — pasted image files win over duplicated internal objects, never both.
- Resizing a rotated object followed the handle correctly (it previously dragged in page space).
- Cropping no longer "sticks" to the next object you select.
- Resizing squares keeps their size; only circles force a square box.
- The "Rotate" action turns objects the way the label says.
- Layer z-index keeps clean stacking order after deletes and duplicates.

## 1.0.0

First release: Quick Print sheet composer, Photo Sheet workspace (multi-photo layouts, PDF pages, PDF/JPG/ZIP export, print), Price Desk (services, transactions, change calculator, quick money), Resources hub, command palette, local-first storage with import/export.
<!-- id -->
# Catatan rilis

Perubahan penting pada Rekaluna. Tanggal memakai zona waktu UTC.

## Belum dirilis — 2026-12-08

### Ditambahkan

- **Antrean Cetak** — kumpulkan pekerjaan Quick Print dan Photo Sheet dengan salinan per pekerjaan, penyusunan ulang, harga Daftar Harga per pekerjaan, total penggunaan kertas, dan keluaran gabungan (cetak / satu PDF / ZIP).
- **Preset Cetak** — pengaturan halaman bawaan (dokumen A4/Letter/F4, photo sheet, crop 2R/4R/5R, tanpa margin) plus preset simpanan pengguna di alat Quick Print dan Photo Sheet.
- **Pemeriksaan sebelum cetak** — peringatan bahasa sederhana untuk gambar beresolusi rendah pada ukuran cetak, risiko potong, objek di luar halaman, dan bingkai kosong, beserta saran perbaikan. Tidak pernah memblokir pencetakan. Peringatan resolusi mengikuti mode pas gambar yang sebenarnya.
- **Profil printer** (Pengaturan → Printer) — Anda menyatakan dukungan tanpa margin/duplex; preset yang membutuhkan kemampuan diberi tanda, bukan diasumsikan.
- **Dokumentasi** — dirender di aplikasi pada `/docs`, bersumber dari berkas markdown `docs/` (Inggris dan Indonesia).
- Pintasan keyboard untuk cetak (`Ctrl P`), simpan PDF (`Ctrl S`), dan urungkan/ulangi (`Ctrl Z` / `Ctrl Shift Z`) di alat-alat. Daftar lengkap di [Pintasan](./pintas.md).

### Diubah

- **Editor Quick Print dibangun ulang mengikuti alur kerja percetakan.** Halaman menjadi fokus: panggung yang bisa diperbesar dengan chip ukuran halaman langsung, kontrol zoom pas / 100%, dan snapping opsional. Aksi muncul di tempatnya — bilah seleksi menampilkan crop, ganti, pas, duplikat, rotasi, susun, dan hapus untuk yang terpilih; pengaturan halaman, detail objek, dan lapisan ada di satu panel samping ramping (bottom sheet di ponsel).
- **Identitas merah Rekaluna di mana-mana** — merah khas menjadi satu-satunya aksen aplikasi (tombol, fokus, seleksi, keadaan aktif) di ruang kerja maupun editor.
- Impor berkelompok: menjatuhkan atau menempel beberapa gambar membuat satu langkah urungkan, dan berkas rusak/tidak didukung dilaporkan, bukan gagal diam-diam.
- Urungkan/ulangi kini sadar-seleksi dan andal — gestur seret dan slider menghasilkan satu langkah riwayat, dan tombolnya mencerminkan apa yang benar-benar bisa dilakukan.
- Editor siap sentuh: handle besar, bilah aksi bawah tetap, lapisan yang bisa disusun ulang tanpa tetikus, dan panel objek/halaman sebagai bottom sheet.

### Diperbaiki

- Urungkan/ulangi ganda saat `Ctrl Z` / `Ctrl Shift Z` ditekan.
- `Ctrl V` kini memilih sumber yang benar — berkas gambar tempel menang atas objek internal terduplikasi, tidak keduanya.
- Mengubah ukuran objek yang dirotasi kini mengikuti handle dengan benar (sebelumnya bergerak di ruang halaman).
- Crop tidak lagi "menempel" ke objek lain yang Anda pilih.
- Mengubah ukuran persegi mempertahankan ukurannya; hanya lingkaran yang dipaksa kotak.
- Aksi "Putar" memutar objek sesuai labelnya.
- Urutan z lapisan tetap rapi setelah hapus dan duplikat.

## 1.0.0

Rilis pertama: penyusun lembar Quick Print, ruang kerja Photo Sheet (tata letak banyak foto, halaman PDF, ekspor PDF/JPG/ZIP, cetak), Daftar Harga (layanan, transaksi, kalkulator kembalian, uang cepat), pusat Sumber Daya, palet perintah, penyimpanan lokal dengan impor/ekspor.
