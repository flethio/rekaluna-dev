<!-- en -->
# Troubleshooting

Common hiccups and what to do about them.

## Printing

**Nothing happens when I press Print.**
Some browsers silently block the print dialog. Check for a blocked-popup icon in the address bar and allow popups for this site, then press Print again.

**The printout is blank or shows the wrong sheet.**
This was a mobile-layout bug (two canvases mounted at once) — fixed. If it still happens, reload the page and try again.

**Photos print with white edges on borderless paper.**
Rekaluna does not know if your printer supports borderless printing. Declare it in **Settings → Printer**, use a borderless preset, and in the print dialog set the printer's own borderless/resize option. Layouts are scaled to the exact paper size — anything past that is the driver's job.

**Landscape pages print rotated the wrong way.**
Let the print dialog handle orientation on the plain-paper sizes, or use the landscape composition which rotates onto the portrait sheet automatically. If your printer driver insists on rotating, try "Actual size / 100%" scaling.

## Photos

**A photo looks soft/blurry when printed.**
The preflight panel warns below ~150 PPI. Use a smaller photo size, or a sharper original. Screen zoom is not print quality — the PPI number in the warning is what matters.

**Crop cut off someone's head.**
Switch **Fit** instead of **Crop**, or use **Crop mode** to pan the visible area before printing.

## Files

**"This file could not be read."**
The file may be damaged, password-protected, or an unsupported type. Rekaluna reads JPEG/PNG/WebP images and PDF files. Re-save the PDF without encryption and try again.

**The app feels slow with many photos.**
Rendering happens per sheet at 300 DPI. Split very large orders into a few queue jobs instead of one gigantic layout.

## Storage

**My settings/reset disappeared.**
Local storage is per-browser, per-device, and can be cleared by "clear browsing data" or private windows. Export a backup in **Settings → Data**.

**Where did my queue go?**
The queue lives in tab memory only — closing the tab clears it. This is intentional (see [Privacy](./privacy.md)).

## Still stuck?

Open an issue on GitHub with what you were doing, what you expected, and what happened. Screenshots help.
<!-- id -->
# Kendala

Masalah umum dan cara mengatasinya.

## Mencetak

**Tidak ada yang terjadi saat menekan Cetak.**
Beberapa browser memblokir dialog cetak secara diam-diam. Periksa ikon popup yang diblokir di bilah alamat dan izinkan popup untuk situs ini, lalu tekan Cetak lagi.

**Hasil cetak kosong atau lembar yang salah.**
Ini dulu bug tata letak mobile (dua canvas terpasang sekaligus) — sudah diperbaiki. Bila masih terjadi, muat ulang halaman dan coba lagi.

**Foto tercetak dengan tepi putih di kertas tanpa margin.**
Rekaluna tidak tahu apakah printer Anda mendukung cetak tanpa margin. Nyatakan di **Pengaturan → Printer**, pakai preset tanpa margin, dan di dialog cetak atur opsi tanpa margin/resize milik printer. Tata letak disesuaikan ke ukuran kertas persis — selebihnya tugas driver.

**Halaman lanskap tercetak dengan putaran yang salah.**
Biarkan dialog cetak menangani orientasi pada kertas biasa, atau pakai komposisi lanskap yang otomatis diputar ke lembar potret. Bila driver printer memaksa memutar, coba skala "Ukuran sebenarnya / 100%".

## Foto

**Foto terlihat kurang tajam saat dicetak.**
Panel pemeriksaan memberi peringatan di bawah ~150 PPI. Gunakan ukuran foto lebih kecil, atau asal foto yang lebih tajam. Zoom layar bukan kualitas cetak — angka PPI pada peringatan itu yang penting.

**Potongan memotong kepala orang.**
Pilih **Muat** alih-alih **Potong**, atau pakai **Mode potong** untuk menggeser area terlihat sebelum mencetak.

## Berkas

**"Berkas ini tidak dapat dibaca."**
Berkas mungkin rusak, terlindungi kata sandi, atau tipe yang tidak didukung. Rekaluna membaca gambar JPEG/PNG/WebP dan berkas PDF. Simpan ulang PDF tanpa enkripsi lalu coba lagi.

**Aplikasi terasa lambat dengan banyak foto.**
Render berjalan per lembar pada 300 DPI. Pecah pesanan sangat besar menjadi beberapa pekerjaan antrean, bukan satu tata letak raksasa.

## Penyimpanan

**Pengaturan saya hilang.**
Penyimpanan lokal bersifat per-browser, per-perangkat, dan bisa terhapus oleh "hapus data browsing" atau jendela privat. Ekspor cadangan di **Pengaturan → Data**.

**Ke mana perginya antrean saya?**
Antrean hanya hidup di memori tab — menutup tab menghapusnya. Ini disengaja (lihat [Privasi](./privacy.md)).

## Masih bingung?

Buka isu di GitHub dengan cerita apa yang Anda lakukan, apa yang diharapkan, dan apa yang terjadi. Tangkapan layar sangat membantu.
