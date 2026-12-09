import { useCallback } from "react";
import { useI18n } from "../../../lib/i18n";

const text = {
  en: {
    brand: "Rekaluna Print Editor", local: "Private · saved on this device", back: "Back to Workspace", newDesign: "New print design",
    recent: "Recent designs", emptyRecent: "Your local designs will appear here.", create: "Create design", custom: "Custom size", title: "Design name",
    paper: "Page size", orientation: "Orientation", portrait: "Portrait", landscape: "Landscape", width: "Width", height: "Height", mm: "mm",
    page: "Page", pages: "Pages", addPage: "Add page", duplicatePage: "Duplicate page", deletePage: "Delete page", pageLimit: "At least one page must remain.",
    addPhoto: "Add photos", select: "Select", hand: "Pan", text: "Text", rectangle: "Rectangle", circle: "Circle", line: "Line", frame: "Photo frame",
    undo: "Undo", redo: "Redo", print: "Print", preview: "Print preview", export: "Export", close: "Close", done: "Done", cancel: "Cancel",
    properties: "Properties", layers: "Layers", pageSettings: "Page", selectedObject: "Selection", noneSelected: "Select an object to edit it.",
    pageBackground: "Paper color", safeMargin: "Safe margin", bleed: "Bleed", cropMarks: "Crop marks", printQuality: "Print resolution", resolutionNote: "300 dpi is a practical default. Very large sheets may be reduced to stay within browser canvas limits.",
    crop: "Crop photo", cropHint: "Drag the photo to reposition it inside its frame.", fit: "Fit", fill: "Fill", resetCrop: "Reset crop", cropDone: "Done cropping",
    position: "Position", size: "Size", rotation: "Rotation", lockRatio: "Lock proportions", font: "Font", fontSize: "Size (pt)", textColor: "Text color", align: "Alignment", left: "Left", center: "Center", right: "Right",
    fillColor: "Fill color", borderColor: "Border", borderWidth: "Border width", opacity: "Opacity", centerHorizontal: "Center horizontally", centerVertical: "Center vertically",
    duplicate: "Duplicate", delete: "Delete", lock: "Lock", unlock: "Unlock", hide: "Hide", show: "Show", moveFront: "Bring forward", moveBack: "Send backward", rename: "Rename",
    pageDetails: "Physical size is measured at 96 CSS pixels per inch. PDF dimensions are converted to points at 72 points per inch.", localWarning: "Images and document edits stay in this browser. Fonts use local/system families; browser print settings and printer drivers still affect final output.",
    exportTitle: "Export print file", exportPdf: "PDF · all pages", exportPng: "PNG · current page", exportJpg: "JPG · current page", includeBleed: "Include bleed and crop marks", exportStart: "Download file", exporting: "Rendering…", saveNotice: "Saved locally as you work.",
    printNote: "In the print dialog, select Actual size / 100% and the matching paper. Printer drivers can override scaling and color; Rekaluna does not claim CMYK output.",
    noDesign: "This local design could not be opened.", loading: "Opening local design…", customInvalid: "Enter page dimensions between 20 and 2000 mm.",
    deleteConfirm: "Delete this design from this device?", deleteDesign: "Delete design", open: "Open", editQuickPrint: "Continue in Print Editor", touchHint: "Tap to select · use the bottom tools to edit", zoom: "Zoom", fitPage: "Fit page", percent: "Percent",
    photo: "Photo", imageFrame: "Empty photo frame", saveFailed: "Local storage is unavailable. Export a backup or use a browser with IndexedDB enabled.", unsupported: "Could not open this image in the browser.",
    untitled: "Untitled design", allDesigns: "All designs", backToDesigns: "Back to designs", designName: "Design name", saveAs: "Save a copy…", openFile: "Open", moreActions: "More actions", downloadProject: "Download project backup", printPage: "Print", working: "Working…", saved: "Saved on this device", unsavedChanges: "Saving changes…", zoomIn: "Zoom in", zoomOut: "Zoom out",
  },
  id: {
    brand: "Editor Cetak Rekaluna", local: "Privat · tersimpan di perangkat ini", back: "Kembali ke Ruang Kerja", newDesign: "Desain cetak baru",
    recent: "Desain terbaru", emptyRecent: "Desain lokal akan muncul di sini.", create: "Buat desain", custom: "Ukuran khusus", title: "Nama desain",
    paper: "Ukuran halaman", orientation: "Orientasi", portrait: "Potret", landscape: "Lanskap", width: "Lebar", height: "Tinggi", mm: "mm",
    page: "Halaman", pages: "Halaman", addPage: "Tambah halaman", duplicatePage: "Duplikasi halaman", deletePage: "Hapus halaman", pageLimit: "Minimal satu halaman harus tersisa.",
    addPhoto: "Tambah foto", select: "Pilih", hand: "Geser kanvas", text: "Teks", rectangle: "Persegi panjang", circle: "Lingkaran", line: "Garis", frame: "Bingkai foto",
    undo: "Urungkan", redo: "Ulangi", print: "Cetak", preview: "Pratinjau cetak", export: "Ekspor", close: "Tutup", done: "Selesai", cancel: "Batal",
    properties: "Properti", layers: "Lapisan", pageSettings: "Halaman", selectedObject: "Pilihan", noneSelected: "Pilih objek untuk mengubahnya.",
    pageBackground: "Warna kertas", safeMargin: "Margin aman", bleed: "Lebihan cetak", cropMarks: "Tanda potong", printQuality: "Resolusi cetak", resolutionNote: "300 dpi adalah pilihan praktis. Halaman sangat besar dapat diturunkan agar sesuai batas kanvas browser.",
    crop: "Pangkas foto", cropHint: "Seret foto untuk mengatur posisinya di dalam bingkai.", fit: "Muat", fill: "Penuhi", resetCrop: "Atur ulang pangkas", cropDone: "Selesai memangkas",
    position: "Posisi", size: "Ukuran", rotation: "Rotasi", lockRatio: "Kunci proporsi", font: "Font", fontSize: "Ukuran (pt)", textColor: "Warna teks", align: "Perataan", left: "Kiri", center: "Tengah", right: "Kanan",
    fillColor: "Warna isi", borderColor: "Bingkai", borderWidth: "Lebar bingkai", opacity: "Opasitas", centerHorizontal: "Tengahkan horizontal", centerVertical: "Tengahkan vertikal",
    duplicate: "Duplikasi", delete: "Hapus", lock: "Kunci", unlock: "Buka kunci", hide: "Sembunyikan", show: "Tampilkan", moveFront: "Maju satu lapisan", moveBack: "Mundur satu lapisan", rename: "Ganti nama",
    pageDetails: "Ukuran fisik dihitung pada 96 piksel CSS per inci. Dimensi PDF dikonversi ke poin pada 72 poin per inci.", localWarning: "Gambar dan perubahan dokumen tetap di browser ini. Font memakai keluarga lokal/sistem; pengaturan cetak browser dan driver printer tetap memengaruhi hasil.",
    exportTitle: "Ekspor berkas cetak", exportPdf: "PDF · semua halaman", exportPng: "PNG · halaman aktif", exportJpg: "JPG · halaman aktif", includeBleed: "Sertakan bleed dan tanda potong", exportStart: "Unduh berkas", exporting: "Merender…", saveNotice: "Tersimpan secara lokal saat kamu bekerja.",
    printNote: "Di dialog cetak, pilih Ukuran aktual / 100% dan ukuran kertas yang sesuai. Driver printer dapat mengubah skala dan warna; Rekaluna tidak mengklaim keluaran CMYK.",
    noDesign: "Desain lokal ini tidak dapat dibuka.", loading: "Membuka desain lokal…", customInvalid: "Masukkan ukuran halaman antara 20 hingga 2000 mm.",
    deleteConfirm: "Hapus desain ini dari perangkat?", deleteDesign: "Hapus desain", open: "Buka", editQuickPrint: "Lanjutkan di Editor Cetak", touchHint: "Ketuk untuk memilih · gunakan alat bawah untuk mengedit", zoom: "Zum", fitPage: "Sesuaikan halaman", percent: "Persen",
    photo: "Foto", imageFrame: "Bingkai foto kosong", saveFailed: "Penyimpanan lokal tidak tersedia. Ekspor cadangan atau gunakan browser dengan IndexedDB aktif.", unsupported: "Gambar ini tidak dapat dibuka di browser.",
    untitled: "Desain tanpa judul", allDesigns: "Semua desain", backToDesigns: "Kembali ke desain", designName: "Nama desain", saveAs: "Simpan salinan…", openFile: "Buka", moreActions: "Tindakan lainnya", downloadProject: "Unduh cadangan proyek", printPage: "Cetak", working: "Memproses…", saved: "Tersimpan di perangkat ini", unsavedChanges: "Menyimpan perubahan…", zoomIn: "Perbesar", zoomOut: "Perkecil",
  },
} as const;

export type EditorCopyKey = keyof typeof text.en;

export function useEditorCopy() {
  const { locale } = useI18n();
  const dictionary = text[locale] ?? text.en;
  return useCallback((key: EditorCopyKey) => dictionary[key] ?? text.en[key], [dictionary]);
}
