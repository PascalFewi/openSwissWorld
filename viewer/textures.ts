/**
 * Decodes the material maps (PNG, 256 × 256) into the two packed arrays the material kit uses:
 * colour + roughness, and normal. Pixels are treated as data: no colour-space conversion.
 */
import type { Catalogue } from '../core/catalogue.ts';
import { libraryIds, type DecodedLibrary } from '../core/materials.ts';
import { mapUrl } from './load.ts';

const SIZE = 256;

async function pixels(url: string | undefined): Promise<Uint8ClampedArray | null> {
  if (!url) return null;
  const blob = await (await fetch(url)).blob();
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: SIZE, resizeHeight: SIZE });
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, SIZE, SIZE).data;
}

export async function decodeLibrary(catalogue: Catalogue): Promise<DecodedLibrary> {
  const ids = libraryIds(catalogue);
  const layer = SIZE * SIZE * 4;
  const colour = new Uint8Array(layer * ids.length);
  const normal = new Uint8Array(layer * ids.length);
  await Promise.all(
    ids.map(async (id, i) => {
      const maps = catalogue.get(id).maps as { base: string; normal: string; roughness: string };
      const [base, nrm, rough] = await Promise.all([pixels(mapUrl(id, maps.base)), pixels(mapUrl(id, maps.normal)), pixels(mapUrl(id, maps.roughness))]);
      const o = layer * i;
      for (let p = 0; p < SIZE * SIZE; p++) {
        // PNG rows run top to bottom; texture rows bottom to top.
        const x = p % SIZE, y = Math.floor(p / SIZE);
        const src = ((SIZE - 1 - y) * SIZE + x) * 4;
        const dst = o + p * 4;
        colour[dst] = base ? base[src]! : 191;
        colour[dst + 1] = base ? base[src + 1]! : 191;
        colour[dst + 2] = base ? base[src + 2]! : 191;
        colour[dst + 3] = rough ? rough[src]! : 217;
        normal[dst] = nrm ? nrm[src]! : 128;
        normal[dst + 1] = nrm ? nrm[src + 1]! : 128;
        normal[dst + 2] = nrm ? nrm[src + 2]! : 255;
        normal[dst + 3] = 255;
      }
    }),
  );
  return { size: SIZE, ids, colour, normal };
}
