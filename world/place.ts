/**
 * Applies openSwissWorld's rules (rules/*.yaml through core/rules.ts) to an area's features and
 * writes its placements: `node world/place.ts <area>[,<area>…]|all`.
 *
 * Reads world/out/<area>/features.json (written by the Python pipeline), writes
 * world/out/<area>/placements.json and adds the time taken to manifest.json. Where the area has
 * its measured building meshes (meshes.json, world/pipeline/literal.py), also links.json: what
 * each measured building serves (world/literal-links.ts).
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCatalogue, readRules, ROOT } from '../scripts/node-catalogue.ts';
import { checkPlacements, placeFeatures, type FeaturesDoc, type PlacementsDoc } from './format.ts';
import { layoutJunctions, type LayoutStats } from './junctions.ts';
import { linksOf } from './literal-links.ts';

export const OUT = join(ROOT, 'world', 'out');

export function placeArea(area: string): PlacementsDoc {
  const t0 = performance.now();
  const dir = join(OUT, area);
  const features = JSON.parse(readFileSync(join(dir, 'features.json'), 'utf8')) as FeaturesDoc;
  const catalogue = readCatalogue();
  const placed = placeFeatures(features, readRules(), { has: (id) => catalogue.has(id) });
  // Junction geometry needs the road profiles the rules chose (world/junctions.ts).
  const junctions = layoutJunctions(placed.placements, (id) => (catalogue.has(id) ? catalogue.get(id) : undefined));
  placed.unplaced.push(...junctions.unplaced);
  lastJunctionStats = junctions.stats;
  const manifestPath = join(dir, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { timings?: Record<string, number> };
  const placeS = Math.round((performance.now() - t0) / 100) / 10;
  manifest.timings = { ...(manifest.timings ?? {}), place: placeS };
  const doc: PlacementsDoc = { ...placed, built: new Date().toISOString().slice(0, 16).replace('T', ' '), timings: manifest.timings };
  const problems = checkPlacements(doc);
  if (problems.length) throw new Error(`${area}: placements fail the format check:\n  ${problems.slice(0, 10).join('\n  ')}`);
  writeFileSync(join(dir, 'placements.json'), JSON.stringify(doc));
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
  lastMeshStats = writeLinks(dir, doc, (id) => (catalogue.has(id) ? catalogue.get(id) : undefined));
  return doc;
}

/** Measured buildings of the last area placed: with a mesh, and without one (built generated). */
export let lastMeshStats: { buildings: number; mesh: number; generated: number } | null = null;

/** links.json from the placements and the area's meshes; null without meshes. */
function writeLinks(dir: string, doc: PlacementsDoc, entryOf: Parameters<typeof linksOf>[1]): typeof lastMeshStats {
  const metaPath = join(dir, 'meshes.json'), binPath = join(dir, 'meshes.bin');
  if (!existsSync(metaPath) || !existsSync(binPath)) {
    rmSync(join(dir, 'links.json'), { force: true });
    return null;
  }
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as { index: Record<string, [number, number]> };
  const bin = readFileSync(binPath);
  const data = new Float32Array(bin.buffer, bin.byteOffset, bin.byteLength / 4);
  const at = new Map(doc.placements.map((p) => [p.fid, p.at]));
  const meshOf = (fid: string) => {
    const e = meta.index[fid], p = at.get(fid);
    if (!e || !p) return undefined;
    const t = data.slice(e[0] * 9, (e[0] + e[1]) * 9);
    for (let i = 0; i + 2 < t.length; i += 3) {
      t[i] = t[i]! - p[0];
      t[i + 1] = t[i + 1]! - p[1];
      t[i + 2] = t[i + 2]! - p[2];
    }
    return t;
  };
  const links = linksOf(doc.placements, entryOf, meshOf);
  const measured = doc.placements.filter((p) => p.domain === 'buildings' && (p.anchor as { type?: string } | undefined)?.type === 'building');
  const mesh = measured.filter((p) => meta.index[p.fid]).length;
  const stats = { buildings: measured.length, mesh, generated: measured.length - mesh };
  writeFileSync(join(dir, 'links.json'), JSON.stringify({ ...links, stats }));
  return stats;
}

/** Junction layout counts of the last area placed (for the command line). */
export let lastJunctionStats: LayoutStats | null = null;

export function builtAreas(): string[] {
  if (!existsSync(OUT)) return [];
  return readdirSync(OUT)
    .filter((d) => existsSync(join(OUT, d, 'features.json')))
    .sort();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = process.argv[2] ?? 'all';
  const areas = arg === 'all' ? builtAreas() : arg.split(',');
  for (const a of areas) {
    const doc = placeArea(a);
    console.log(`${a}: ${doc.placements.length} placements, ${doc.unplaced.length} unplaced (${doc.timings.place} s); junctions ${JSON.stringify(lastJunctionStats)}; buildings ${JSON.stringify(lastMeshStats)}`);
  }
}
