import * as Y from 'yjs';
import type { Asset, Id } from '../doc/types';
import type { DesignDoc } from '../doc/design';
import { getMedia } from '../io/media';

// TAVLA1 is the original design-only file, TAVLA2 adds video clips, and
// TAVLA3 stores image bytes beside (not inside) the Yjs update. The extension
// remains .opentempl; all three versions can be imported by this app.
export const TAVLA_MAGIC = new TextEncoder().encode('TAVLA1\n');
const TAVLA2_MAGIC = new TextEncoder().encode('TAVLA2\n');
const TAVLA3_MAGIC = new TextEncoder().encode('TAVLA3\n');

interface MediaHeader {
  id: Id;
  mime: string;
  size: number;
}

interface AssetHeader extends Omit<Asset, 'bytes'> {
  size: number;
}

interface TavlaHeader {
  update: number;
  media: MediaHeader[];
  assets?: AssetHeader[];
}

export async function writeTavlaFile(doc: DesignDoc): Promise<Blob> {
  const update = Y.encodeStateAsUpdate(doc.ydoc);
  const track = doc.snapshot.meta.soundtrack;
  const ids = [...new Set([...Object.values(doc.snapshot.elements).flatMap((e) => (e.type === 'video' ? [e.mediaId] : [])), ...(track ? [track.mediaId] : [])])];
  const media = (await Promise.all(ids.map(async (id) => ({ id, blob: await getMedia(id) })))).filter((m): m is { id: Id; blob: Blob } => !!m.blob);
  const assets = doc.listAssets();

  if (!assets.length && !media.length) return new Blob([TAVLA_MAGIC, update as BlobPart], { type: 'application/x-opentempl' });

  if (!assets.length) {
    const header: TavlaHeader = { update: update.length, media: media.map((m) => ({ id: m.id, mime: m.blob.type, size: m.blob.size })) };
    const hb = new TextEncoder().encode(JSON.stringify(header));
    const len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, hb.length, true);
    return new Blob([TAVLA2_MAGIC, len, hb, update as BlobPart, ...media.map((m) => m.blob)], { type: 'application/x-opentempl' });
  }

  const header: TavlaHeader = {
    update: update.length,
    assets: assets.map(({ bytes, ...asset }) => ({ ...asset, size: bytes.byteLength })),
    media: media.map((m) => ({ id: m.id, mime: m.blob.type, size: m.blob.size })),
  };
  const hb = new TextEncoder().encode(JSON.stringify(header));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, hb.length, true);
  return new Blob(
    [TAVLA3_MAGIC, len, hb, update as BlobPart, ...assets.map((asset) => asset.bytes as BlobPart), ...media.map((m) => m.blob)],
    { type: 'application/x-opentempl' },
  );
}

export function readTavlaFile(bytes: Uint8Array): { update: Uint8Array; media: { id: Id; blob: Blob }[]; assets: Asset[] } | null {
  const starts = (magic: Uint8Array) => magic.every((byte, index) => bytes[index] === byte);
  if (starts(TAVLA_MAGIC)) return { update: bytes.subarray(TAVLA_MAGIC.length), media: [], assets: [] };

  const v3 = starts(TAVLA3_MAGIC);
  if (!v3 && !starts(TAVLA2_MAGIC)) return null;
  let at = v3 ? TAVLA3_MAGIC.length : TAVLA2_MAGIC.length;
  if (at + 4 > bytes.length) return null;
  const hlen = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0, true);
  at += 4;
  if (at + hlen > bytes.length) return null;
  let header: TavlaHeader;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(at, at + hlen))) as TavlaHeader;
  } catch {
    return null;
  }
  at += hlen;
  if (!Number.isSafeInteger(header.update) || header.update < 0 || at + header.update > bytes.length) return null;
  const update = bytes.slice(at, at + header.update);
  at += header.update;

  const assets: Asset[] = [];
  if (v3) {
    for (const asset of header.assets ?? []) {
      if (!Number.isSafeInteger(asset.size) || asset.size < 0 || at + asset.size > bytes.length) return null;
      const data = bytes.slice(at, at + asset.size);
      at += asset.size;
      const { size: _size, ...metadata } = asset;
      assets.push({ ...metadata, bytes: data });
    }
  }
  const media: { id: Id; blob: Blob }[] = [];
  for (const item of header.media ?? []) {
    if (!Number.isSafeInteger(item.size) || item.size < 0 || at + item.size > bytes.length) return null;
    media.push({ id: item.id, blob: new Blob([bytes.slice(at, at + item.size)], { type: item.mime }) });
    at += item.size;
  }
  return { update, media, assets };
}
