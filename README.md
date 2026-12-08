<p align="center">
  <img alt="Rekaluna" width="72" src="./public/favicon.svg" />
</p>

<h1 align="center">Rekaluna</h1>

<p align="center">
  A daily printing workspace for small print shops.<br/>
  Runs in your browser. Your files stay on your device.
</p>

<p align="center">
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-9C1C26" /></a>
</p>

---

## Why Rekaluna?

A small print shop day is a shuffle: photos here, a PDF there, paper sizes in your head, prices in a notebook. Rekaluna puts the whole loop in one place — arrange, check, price, print — without uploading anything and without an account.

## What's inside

- **Quick Print** — compose images, pasted screenshots, and PDF pages on a sheet: drag, snap, crop, layers, exact millimeter positions. Print or save as PDF.
- **Photo Sheet** — turn a folder of photos into ready-to-cut sheets: A4/Letter or 2R–12R photo paper, 1–30 per sheet, gap, white border, cut lines, fit-or-crop, PDF pages included.
- **Print Queue** — batch jobs from both tools with copies, per-job prices from your own services, paper-usage totals, and one combined print/PDF/ZIP.
- **Print Presets & preflight** — one-tap page setups, and plain-language warnings when a photo will print soft or a crop will bite.
- **Price Desk** — your services, your prices, quick transactions, change calculator. Rekaluna never invents a price.
- **Resources** — links to printer drivers and PDF tools when you need them.

Everything is processed locally in the browser. The queue lives in tab memory; settings, presets, and prices live in local storage you can export or wipe. See [docs/privacy.md](./docs/privacy.md).

## Using it

Open the app, and the Workspace lists the tools. A typical photo order:

1. **Photo Sheet** → drop the photos → pick paper and layout.
2. Read the preflight panel → press **Queue**.
3. Set copies and prices in the **Print Queue** → **Print all**.

Full guides live in the [docs](./docs/README.md) — getting started, each tool, presets, shortcuts, troubleshooting, and FAQ. The same docs are rendered inside the app at `/docs`.

## Run locally

```bash
npm install
npm run dev
```

Then open `http://localhost:5173`. For a production build: `npm run build && npm run preview`.

## Tech

React 19, Vite, TypeScript, Tailwind CSS. No backend — local-first processing (canvas, PDF generation, and ZIP exports happen on your machine). Installable as a PWA that works offline.

## Contributing

Issues and pull requests are welcome — see [docs/contributing.md](./docs/contributing.md). Bug reports with steps to reproduce are gold.

## License

[MIT](./LICENSE) © Rekaluna contributors. Icons: Font Awesome (solid + regular).
