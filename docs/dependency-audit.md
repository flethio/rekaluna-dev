# Dependency and asset audit

Reviewed for the integrated Rekaluna Print Editor on 2026-12-08.

## Runtime dependencies and assets

The editor uses Yjs with IndexedDB for local documents, local media/assets for images and audio/video clips, jsPDF/JSZip/PptxGenJS and related packages for exports, DOMPurify for imported SVG, and `@huggingface/transformers` for optional in-browser background removal. Direct versions and license identifiers are recorded in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md). The OpenTempl adaptation's exact source commit and MIT notice are recorded there as well.

The template packs and sample photos/objects are copied static assets under `public/templates/` and `public/library/`; Host Grotesk is bundled locally under `public/seo/fonts/`. The editor no longer calls Google Fonts, Unsplash, or Iconify, and it has no telemetry, subscription, or collaboration service wiring. Background removal is the one intentional optional network capability: the model is fetched from Hugging Face on first use, after the user invokes the feature. The input photo is processed in the browser and is not uploaded. Attribution links open third-party sites only when clicked.

## npm security audit

The vulnerable `image-size` transitive dependency of PptxGenJS is overridden to `2.0.3`; `npm audit --omit=dev` reports no vulnerabilities after the override.

The full `npm audit` still reports four moderate findings in the existing PWA build chain (`vite-plugin-pwa` → Workbox → `glob`/`minimatch`). The automatic `npm audit fix --force` recommendation would downgrade `vite-plugin-pwa` to 1.1.0, which no longer declares compatibility with this project's Vite 8 setup. No unverified downgrade was applied. Revisit the remaining development/build-chain findings when a compatible patched Workbox/PWA release is available.
