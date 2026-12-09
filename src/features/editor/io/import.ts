import { newId, type DesignDoc } from "../doc/design";
import type { Asset, DesignSnapshot } from "../doc/types";
import type { EditorSession } from "../engine/session";
import type { TransferImage } from "./transfer";

const MAX_IMPORT_BYTES = 200 * 1024 * 1024;
const MAX_PROJECT_FILE_BYTES = 200 * 1024 * 1024;
const PROJECT_FORMAT = "rekaluna-print-design";

async function assetFromBlob(blob: Blob, name: string): Promise<Asset> {
  if (blob.size > MAX_IMPORT_BYTES) throw new Error("This image is larger than 200 MB. Choose a smaller file to avoid exhausting browser memory.");
  if (!blob.type.startsWith("image/")) throw new Error("Choose a supported image file.");
  if (typeof createImageBitmap !== "function") throw new Error("This browser cannot decode this image format.");
  const bitmap = await createImageBitmap(blob);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const asset: Asset = {
    id: newId(),
    mime: blob.type || "image/png",
    width: bitmap.width,
    height: bitmap.height,
    name: name || "Image",
    bytes,
  };
  bitmap.close();
  return asset;
}

export async function assetFromFile(file: File) {
  return assetFromBlob(file, file.name || "Image");
}

function dataUrlBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (comma < 0 || !dataUrl.startsWith("data:image/")) throw new Error("Invalid local image data.");
  const mime = dataUrl.slice(5, dataUrl.indexOf(";") > 0 ? dataUrl.indexOf(";") : comma);
  const payload = dataUrl.slice(comma + 1);
  const binary = dataUrl.slice(0, comma).includes(";base64") ? atob(payload) : decodeURIComponent(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function importTransferImages(editor: EditorSession, images: TransferImage[], isActive: () => boolean = () => true) {
  const valid = images.filter((image) => image.src.startsWith("data:image/"));
  for (const [index, item] of valid.entries()) {
    try {
      const asset = await assetFromBlob(dataUrlBlob(item.src), item.name);
      if (!isActive()) return;
      editor.addImageAsset(asset, undefined, index, valid.length);
    } catch (error) {
      editor.toast(error instanceof Error ? error.message : `Could not import ${item.name}`);
    }
  }
}

export async function importImageFiles(editor: EditorSession, files: File[], at?: { x: number; y: number }) {
  const images = files.filter((file) => file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name));
  if (!images.length) {
    editor.toast("Choose image files to add to this page.");
    return;
  }
  for (const [index, file] of images.entries()) {
    try {
      const asset = await assetFromFile(file);
      editor.addImageAsset(asset, at, index, images.length);
    } catch (error) {
      editor.toast(error instanceof Error ? error.message : `Could not open ${file.name}`);
    }
  }
}

export async function loadDesignFile(file: File, editor: EditorSession): Promise<void> {
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) {
    const asset = await assetFromFile(file);
    editor.addImageAsset(asset);
    return;
  }
  if (file.size > MAX_PROJECT_FILE_BYTES) throw new Error("This project file is larger than 200 MB.");
  const parsed: unknown = JSON.parse(await file.text());
  if (!isRecord(parsed) || parsed.format !== PROJECT_FORMAT || parsed.version !== 1 || !isRecord(parsed.snapshot)) {
    throw new Error("This is not a Rekaluna print design file.");
  }
  const snapshot = parsed.snapshot as unknown as DesignSnapshot;
  validateSnapshot(snapshot);
  if (!Array.isArray(parsed.assets)) throw new Error("The project file is missing its image data.");
  const assets = (parsed.assets as unknown[]).map(decodeAsset);
  const current = editor.doc.toSnapshot();
  const imported: DesignSnapshot = {
    ...snapshot,
    meta: {
      ...snapshot.meta,
      id: current.meta.id,
      title: snapshot.meta.title || file.name.replace(/\.json$/i, "") || "Imported print design",
      createdAt: current.meta.createdAt,
      updatedAt: Date.now(),
    },
  };
  editor.doc.undo.stopCapturing();
  await editor.doc.load(imported, assets);
  editor.ui.set({
    activePageId: imported.pageOrder[0] ?? null,
    selection: [],
    cropId: null,
    editingTextId: null,
    inspectorTab: "page",
    tool: "select",
  });
}

export function downloadDesignJson(doc: DesignDoc) {
  const payload = {
    format: PROJECT_FORMAT,
    version: 1,
    snapshot: doc.toSnapshot(),
    assets: doc.listAssets().map((asset) => ({
      id: asset.id,
      mime: asset.mime,
      width: asset.width,
      height: asset.height,
      name: asset.name,
      credit: asset.credit,
      bytesBase64: bytesToBase64(asset.bytes),
    })),
  };
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safeName(doc.snapshot.meta.title)}.rekaluna.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function decodeAsset(input: unknown): Asset {
  if (!isRecord(input) || typeof input.id !== "string" || typeof input.mime !== "string" || !input.mime.startsWith("image/") || typeof input.name !== "string" || typeof input.width !== "number" || typeof input.height !== "number" || typeof input.bytesBase64 !== "string") {
    throw new Error("The project file contains an invalid image asset.");
  }
  const bytes = base64ToBytes(input.bytesBase64);
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw new Error("An image in this project is larger than 200 MB.");
  const asset: Asset = {
    id: input.id,
    mime: input.mime,
    name: input.name,
    width: input.width,
    height: input.height,
    bytes,
    ...(typeof input.credit === "string" ? { credit: input.credit } : {}),
  };
  return asset;
}

function validateSnapshot(snapshot: DesignSnapshot): asserts snapshot is DesignSnapshot {
  if (!isRecord(snapshot) || !isRecord(snapshot.meta) || !Array.isArray(snapshot.pageOrder) || !isRecord(snapshot.pages) || !isRecord(snapshot.elements)) {
    throw new Error("The project file contains an invalid design document.");
  }
  const meta = snapshot.meta as DesignSnapshot["meta"];
  if (!Number.isFinite(meta.width) || !Number.isFinite(meta.height) || meta.width <= 0 || meta.height <= 0 || meta.width > 100_000 || meta.height > 100_000) {
    throw new Error("The project file has invalid page dimensions.");
  }
  if (!snapshot.pageOrder.length || snapshot.pageOrder.some((id) => typeof id !== "string" || !snapshot.pages[id])) {
    throw new Error("The project file must contain at least one valid page.");
  }
  for (const id of snapshot.pageOrder) {
    const page = snapshot.pages[id];
    if (!Array.isArray(page.elementIds) || page.elementIds.some((elementId) => typeof elementId !== "string" || !snapshot.elements[elementId])) {
      throw new Error("The project file contains an invalid page layer list.");
    }
  }
  for (const element of Object.values(snapshot.elements)) {
    if (!isRecord(element) || typeof element.id !== "string" || !Number.isFinite(element.x) || !Number.isFinite(element.y) || !Number.isFinite(element.w) || !Number.isFinite(element.h) || element.w < 0 || element.h < 0) {
      throw new Error("The project file contains an invalid object.");
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)));
  }
  return btoa(chunks.join(""));
}

function safeName(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "print-design";
}
