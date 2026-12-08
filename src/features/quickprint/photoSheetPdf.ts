// Minimal PDF 1.4 writer for Photo Sheet exports.
// Each page is a full-page DCTDecode (JPEG) image so the exported PDF is
// pixel-consistent with the JPG/ZIP output and the live preview. Pure module:
// no DOM, no libraries — usable and testable in Node.

export interface PdfPageInput {
  jpeg: Uint8Array;
  /** Physical page size in millimeters. */
  widthMm: number;
  heightMm: number;
  /** Optional pixel size; parsed from the JPEG SOF marker when omitted. */
  widthPx?: number;
  heightPx?: number;
}

const MM_TO_PT = 72 / 25.4;

function ascii(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

/** Read pixel dimensions from the JPEG SOF0/SOF2 marker. */
export function jpegDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("Not a JPEG");
  }
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    // Standalone markers without a length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xda) break; // start of scan — no SOF found
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      return {
        height: (bytes[offset + 5] << 8) | bytes[offset + 6],
        width: (bytes[offset + 7] << 8) | bytes[offset + 8],
      };
    }
    offset += 2 + length;
  }
  throw new Error("JPEG dimensions not found");
}

function format(value: number): string {
  return value.toFixed(2);
}

/**
 * Build a PDF document whose pages carry the given JPEGs at exact physical
 * sizes. Returns the complete PDF file bytes.
 */
export function buildPdf(pages: PdfPageInput[]): Uint8Array {
  if (!pages.length) throw new Error("PDF needs at least one page");

  const chunks: Uint8Array[] = [];
  let length = 0;
  const push = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === "string" ? ascii(chunk) : chunk;
    chunks.push(bytes);
    length += bytes.length;
  };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

  const pageIds = pages.map((_, index) => 3 + index * 3);
  const objectOffsets: number[] = [0]; // object 0 is the free head

  const startObject = (id: number) => {
    objectOffsets[id] = length;
    push(`${id} 0 obj\n`);
  };

  startObject(1);
  push("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  startObject(2);
  push(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((page, index) => {
    const widthPt = page.widthMm * MM_TO_PT;
    const heightPt = page.heightMm * MM_TO_PT;
    const dims = page.widthPx && page.heightPx
      ? { width: page.widthPx, height: page.heightPx }
      : jpegDimensions(page.jpeg);
    const pageId = pageIds[index];
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    const content = `q ${format(widthPt)} 0 0 ${format(heightPt)} 0 0 cm /Im0 Do Q\n`;

    startObject(pageId);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${format(widthPt)} ${format(heightPt)}]`
      + ` /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );

    startObject(contentId);
    push(`<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);

    startObject(imageId);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${dims.width} /Height ${dims.height}`
      + ` /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
    );
    push(page.jpeg);
    push("\nendstream\nendobj\n");
  });

  const xrefOffset = length;
  const totalObjects = 2 + pages.length * 3;
  push(`xref\n0 ${totalObjects + 1}\n`);
  push("0000000000 65535 f \n");
  for (let id = 1; id <= totalObjects; id += 1) {
    const offset = objectOffsets[id] ?? 0;
    push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}
