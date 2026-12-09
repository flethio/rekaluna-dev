# Rekaluna Print Editor

The editor home is `/editor` (the site root redirects there), and designs use `/editor/:id`. Quick Print is integrated at `/editor/quick-print`; the old standalone `/print` page is removed. The editor adapts OpenTempl's source into Rekaluna's React/TypeScript/Vite app; it is not an iframe or a separately mounted OpenTempl site. The standalone OpenTempl entry page and its service worker are not used. See [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) for source, asset, and dependency notices.

## Local storage and privacy

- Design documents and image metadata are stored in this browser profile's IndexedDB; image bytes are kept separately in IndexedDB rather than inside the Yjs document. Video/audio blobs, thumbnails, upload library entries, and version history are local as well.
- The integrated editor uses its own local design store; it does not migrate designs saved by the earlier Rekaluna print-editor prototype, which used a separate storage namespace.
- Quick Print at `/editor/quick-print` hands selected image data to `/editor` in memory. The editor creates a local A4 design, imports the images into that design, and then opens `/editor/:id`; the image bytes are not put in the URL or uploaded.
- The editor has no account, telemetry, subscription, live collaboration, remote photo search, remote icon search, or remote font loading. Templates, sample photos, graphics, and Host Grotesk are bundled with the app. Background removal is optional: the first time it is used, the model is downloaded from Hugging Face and then runs in the browser; the photo itself is not uploaded.
- **Share** downloads a self-contained `.opentempl` file. Sharing is manual; no cloud link or remote copy is created. Treat that file as sensitive if it contains private images.
- Designs are device- and browser-profile-specific until exported. Clearing site data can remove them. Use the `.opentempl` export to keep a portable copy.

## Editing and export

- The editor supports multi-page designs, templates, text, local photos and media, shapes, charts, tables, QR codes, local image adjustments, background removal, guides, layers, undo/version history, presentation, and file import/export. Some typefaces named by imported templates may resolve to Host Grotesk or a system fallback if they are not installed locally.
- Page sizes use design units based on 96 px/in; print presets include A4/A3/A5 and custom formats. Quick Print's handoff intentionally starts with A4 portrait.
- Export options include PNG, JPG, WebP, PDF, SVG, PowerPoint, MP4, GIF, and `.opentempl`. The Export dialog also has a direct **Print** action for all or the current visible page. Its local print setup includes paper size (design, A3, A4, A5, Letter, or Legal), orientation, Fit/Actual size, safe margins, and auto-rotation, then opens the browser's printer dialog. PDF pages are rasterized; a print-quality setting requests 300 dpi, subject to browser canvas memory and dimension limits. Exported PDFs may include clickable links, bleed, and crop marks.
- The editor does not provide CMYK conversion, output-intent/ICC profiles, printer calibration, color proofing, or guaranteed color matching. Browser/PDF viewer/printer behavior can change scale, color, margins, and printable area. Inspect the exported file and a test print before production; physical printer output has not been certified.

## Development checks

Run `npm run build`, `npm run lint`, `npm run test:editor`, `npm run test:orientation`, `npm run test:photo-sheet`, `npm run test:opentempl-routing`, `npm run test:opentempl-print`, `npm run test:opentempl-storage`, and `npm run test:opentempl-style-scope`. The OpenTempl tests cover route translation, Quick Print's local queue/staging, separate image-byte persistence and cleanup, legacy asset migration/file compatibility, self-contained file round-trips, and route-scoped editor styles. Interactive browser/device workflows and physical printer output still require separate verification.
