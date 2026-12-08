<!-- en -->
# Changelog

Notable changes to Rekaluna. Dates use the UTC timezone.

## Unreleased — 2026-12-08

### Added

- **Print Queue** — batch Quick Print and Photo Sheet jobs with per-job copies, reorder, per-job Price Desk pricing, paper-usage totals, and combined output (print / one PDF / ZIP).
- **Print Presets** — built-in page setups (A4/Letter/F4 documents, photo sheets, 2R/4R/5R crop, borderless) plus user-saved presets in the Quick Print and Photo Sheet tools.
- **Preflight check** — plain-language warnings for low-resolution images at print size, crop risk, off-page objects, and empty frames, with fix suggestions. Never blocks printing.
- **Printer profile** (Settings → Printer) — you declare borderless/duplex support; presets that need a capability are marked instead of assumed.
- **Docs** — documentation renders in-app at `/docs`, sourced from the `docs/` markdown files (English and Indonesian).
- Keyboard shortcuts for print (`Ctrl P`), save PDF (`Ctrl S`), and undo/redo (`Ctrl Z` / `Ctrl Shift Z`) in the tools. Full list in [Shortcuts](./pintas.md).

### Changed

- The app's primary accent is now indigo across every surface (buttons, focus, active states).
- App shell now mounts each page once (mobile and desktop share one content tree), fixing duplicate paste handlers and mobile print output.
- Workspace quick actions include Photo Sheet one tap away.

### Removed

- Default seeded prices in Price Desk. Rekaluna never invents prices — services start empty and are defined by the shop.

## 1.0.0

First release: Quick Print sheet composer, Photo Sheet workspace (multi-photo layouts, PDF pages, PDF/JPG/ZIP export, print), Price Desk (services, transactions, change calculator, quick money), Resources hub, command palette, local-first storage with import/export.
<!-- id -->
# Catatan rilis

Perubahan penting pada Rekaluna. Tanggal memakai zona waktu UTC.

## Belum dirilis — 2026-12-08

### Ditambahkan

- **Antrean Cetak** — kumpulkan pekerjaan Quick Print dan Photo Sheet dengan salinan per pekerjaan, penyusunan ulang, harga Daftar Harga per pekerjaan, total penggunaan kertas, dan keluaran gabungan (cetak / satu PDF / ZIP).
- **Preset Cetak** — pengaturan halaman bawaan (dokumen A4/Letter/F4, photo sheet, crop 2R/4R/5R, tanpa margin) plus preset simpanan pengguna di alat Quick Print dan Photo Sheet.
- **Pemeriksaan sebelum cetak** — peringatan bahasa sederhana untuk gambar beresolusi rendah pada ukuran cetak, risiko potong, objek di luar halaman, dan bingkai kosong, beserta saran perbaikan. Tidak pernah memblokir pencetakan.
- **Profil printer** (Pengaturan → Printer) — Anda menyatakan dukungan tanpa margin/duplex; preset yang membutuhkan kemampuan diberi tanda, bukan diasumsikan.
- **Dokumentasi** — dirender di aplikasi pada `/docs`, bersumber dari berkas markdown `docs/` (Inggris dan Indonesia).
- Pintasan keyboard untuk cetak (`Ctrl P`), simpan PDF (`Ctrl S`), dan urungkan/ulangi (`Ctrl Z` / `Ctrl Shift Z`) di alat-alat. Daftar lengkap di [Pintasan](./pintas.md).

### Diubah

- Aksen utama aplikasi kini indigo di semua permukaan (tombol, fokus, keadaan aktif).
- Shell aplikasi kini memasang tiap halaman sekali (mobile dan desktop berbagi satu pohon konten), memperbaiki handler tempel ganda dan hasil cetak mobile.
- Aksi cepat Ruang Kerja kini memuat Photo Sheet sekali ketuk.

### Dihapus

- Harga bawaan di Daftar Harga. Rekaluna tidak pernah mengarang harga — layanan mulai kosong dan ditentukan oleh percetakan Anda.

## 1.0.0

Rilis pertama: penyusun lembar Quick Print, ruang kerja Photo Sheet (tata letak banyak foto, halaman PDF, ekspor PDF/JPG/ZIP, cetak), Daftar Harga (layanan, transaksi, kalkulator kembalian, uang cepat), pusat Sumber Daya, palet perintah, penyimpanan lokal dengan impor/ekspor.
