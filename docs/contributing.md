<!-- en -->
# Contributing

Contributions are welcome — code, docs, bug reports, and translations.

## How to contribute

1. Fork the repo and create a branch.
2. Make your change with the project's rules in mind:
   - Local-first. No feature may require uploading user files.
   - Never invent prices or printer capabilities — in code, docs, or copy.
   - Docs describe only what is implemented. `docs/` markdown is the single source of truth.
   - Keep the visual language: light background, the Rekaluna red brand accent, flat controls, no gradients or neon.
3. Run `npm run build && npm run lint && npm test` before opening a PR.
4. Open a pull request with a clear description of the problem and the fix.

## Good first contributions

- Translations (the i18n file is a simple en/id map).
- More `node:test` coverage for layout and export math.
- Accessibility improvements.

## Reporting bugs

Open an issue with steps to reproduce, expected vs. actual behavior, and your browser/OS. See [Troubleshooting](./kendala.md) first.
<!-- id -->
# Kontribusi

Kontribusi sangat dipersilakan — kode, dokumentasi, laporan bug, dan terjemahan.

## Cara berkontribusi

1. Fork repo dan buat cabang.
2. Buat perubahan dengan memperhatikan aturan proyek:
   - Local-first. Tidak ada fitur yang mengharuskan mengunggah berkas pengguna.
   - Jangan pernah mengarang harga atau kemampuan printer — di kode, dokumentasi, atau teks.
   - Dokumentasi hanya menjelaskan yang sudah diimplementasikan. Markdown `docs/` adalah sumber kebenaran tunggal.
   - Jaga bahasa visual: latar terang, aksen merah khas Rekaluna, kontrol datar, tanpa gradasi atau neon.
3. Jalankan `npm run build && npm run lint && npm test` sebelum membuka PR.
4. Buka pull request dengan deskripsi jelas tentang masalah dan perbaikannya.

## Kontribusi yang ramah pemula

- Terjemahan (berkas i18n adalah peta en/id sederhana).
- Cakupan `node:test` tambahan untuk matematika tata letak dan ekspor.
- Peningkatan aksesibilitas.

## Melaporkan bug

Buka isu dengan langkah reproduksi, perilaku yang diharapkan vs. yang terjadi, serta browser/OS Anda. Lihat [Kendala](./kendala.md) dulu.
