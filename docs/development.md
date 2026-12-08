<!-- en -->
# Development

Rekaluna is a React 19 + Vite + TypeScript single-page app with a Tailwind CSS design system.

## Run locally

```bash
npm install
npm run dev
```

The dev server listens on `0.0.0.0:5173`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Type-check (`tsc -b`) and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | oxlint |
| `npm test` | `node --test tests/*.test.mjs` |

> On Node 22+, run the tests as `node --test tests/*.test.mjs` — a bare directory path is not resolved by the test runner.

## Project map

- `src/features/quickprint/` — Quick Print editor, Photo Sheet workspace, and the export pipeline (PDF 1.4 writer, ZIP, 300 DPI JPEG rendering).
- `src/features/queue/` — Print Queue and the combined job renderer.
- `src/features/pricedesk/` — Price Desk.
- `src/lib/` — storage, i18n, icons, commands, presets, preflight, motion.
- `src/components/` — app shell, modals, shared UI.
- `docs/` — Markdown documentation, rendered in-app at `/docs` (single source of truth).

## Conventions

- Local-first: no network calls in features. New capabilities must default to on-device processing.
- No invented prices or printer capabilities anywhere in code or copy.
- `docs/` markdown is the single source of truth — the site renders the same files.
- Tests are plain `node:test` files with no extra runner. The suite covers Photo Sheet layout math, PDF structure and the export pipeline, queue pricing math, preflight warnings, and editor interaction math (`editor-core.test.mjs`); `quickprint-orientation.test.mjs` guard-checks editor source invariants.
<!-- id -->
# Pengembangan

Rekaluna adalah aplikasi single-page React 19 + Vite + TypeScript dengan sistem desain Tailwind CSS.

## Menjalankan secara lokal

```bash
npm install
npm run dev
```

Server dev mendengarkan `0.0.0.0:5173`.

## Skrip

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server dev |
| `npm run build` | Cek tipe (`tsc -b`) dan build ke `dist/` |
| `npm run preview` | Menyajikan build produksi |
| `npm run lint` | oxlint |
| `npm test` | `node --test tests/*.test.mjs` |

> Di Node 22+, jalankan test sebagai `node --test tests/*.test.mjs` — path direktori mentah tidak dibaca oleh test runner.

## Peta proyek

- `src/features/quickprint/` — editor Quick Print, ruang kerja Photo Sheet, dan pipeline ekspor (penulis PDF 1.4, ZIP, render JPEG 300 DPI).
- `src/features/queue/` — Antrean Cetak dan renderer pekerjaan gabungan.
- `src/features/pricedesk/` — Daftar Harga.
- `src/lib/` — penyimpanan, i18n, ikon, perintah, preset, pemeriksaan, motion.
- `src/components/` — shell aplikasi, modal, UI bersama.
- `docs/` — dokumentasi Markdown, dirender di aplikasi pada `/docs` (sumber kebenaran tunggal).

## Konvensi

- Local-first: tidak ada panggilan jaringan di fitur. Kemampuan baru harus diproses di perangkat.
- Tidak ada harga atau kemampuan printer yang dikarang di mana pun.
- Markdown `docs/` adalah sumber kebenaran tunggal — situs merender berkas yang sama.
- Test adalah berkas `node:test` polos tanpa runner tambahan. Suite mencakup matematika tata letak Photo Sheet, struktur PDF dan pipeline ekspor, matematika harga antrean, peringatan pemeriksaan, dan matematika interaksi editor (`editor-core.test.mjs`); `quickprint-orientation.test.mjs` menjaga invarian sumber editor.
