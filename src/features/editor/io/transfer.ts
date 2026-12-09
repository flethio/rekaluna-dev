export interface TransferImage {
  src: string;
  name: string;
}

let queued: TransferImage[] = [];
const staged = new Map<string, TransferImage[]>();

// Quick Print can hand its already-open local image data straight to the Editor
// during an SPA route change. Nothing is written to a URL or sent off-device.
export function queueEditorTransfer(images: TransferImage[]) {
  queued = images.filter((image) => image.src.startsWith("data:image/") && !!image.name);
}

export function takeEditorTransfer() {
  const images = queued;
  queued = [];
  return images;
}

export function stageEditorTransfer(designId: string, images: TransferImage[]) {
  if (images.length) staged.set(designId, images);
}

export function takeEditorTransferForDesign(designId: string) {
  const images = staged.get(designId) ?? [];
  staged.delete(designId);
  return images;
}
