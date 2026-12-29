/**
 * Puts the built area packages next to the Explorer in a Pages build (dist/), see
 * docs/PUBLISHING.md. Run after `OSW_PAGES=1 vite build`: node scripts/pages.ts [dist]
 *
 * Only what the Explorer loads is copied, named by each area's manifest: the terrain, the aerial
 * photo, the land cover raster and the placements. The measured building meshes
 * (swissBUILDINGS3D triangles: meshes.bin, meshes.json, ground.bin, links.json) and the
 * pipeline's features.json are never published; the Explorer then builds the generated buildings.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './node-catalogue.ts';

/** Files of an area package that never leave the machine that built them. */
export const NEVER_PUBLISHED = ['meshes.bin', 'meshes.json', 'ground.bin', 'links.json', 'features.json'];

interface Manifest {
  id: string;
  terrain: { file: string };
  ortho: { file: string };
  landcover: { file: string };
  placements: string;
  attribution: string[];
  [key: string]: unknown;
}

/** The manifest as published (no references to unpublished files) and the files to copy. */
export function publishable(manifest: Manifest): { manifest: Manifest; files: string[] } {
  const files = [manifest.terrain.file, manifest.ortho.file, manifest.landcover.file, manifest.placements];
  for (const f of files) {
    if (NEVER_PUBLISHED.includes(f) || f.includes('/') || f.includes('\\')) throw new Error(`${manifest.id}: ${f} is not a publishable package file`);
  }
  if (!manifest.attribution?.length) throw new Error(`${manifest.id}: no attribution in the manifest`);
  const { meshes: _m, features: _f, ...rest } = manifest;
  return { manifest: rest as Manifest, files };
}

function main(dist: string): void {
  if (!existsSync(join(dist, 'explorer.html'))) throw new Error(`${dist}/explorer.html missing: build with OSW_PAGES=1 first`);
  const out = join(ROOT, 'world', 'out');
  const target = join(dist, 'world', 'out');
  mkdirSync(target, { recursive: true });
  copyFileSync(join(ROOT, 'world', 'areas.json'), join(dist, 'world', 'areas.json'));
  let bytes = 0;
  const areas: string[] = [];
  for (const id of readdirSync(out).sort()) {
    const mf = join(out, id, 'manifest.json');
    if (!existsSync(mf) || !existsSync(join(out, id, 'placements.json'))) continue;
    const { manifest, files } = publishable(JSON.parse(readFileSync(mf, 'utf8')) as Manifest);
    mkdirSync(join(target, id), { recursive: true });
    writeFileSync(join(target, id, 'manifest.json'), JSON.stringify(manifest, null, 1));
    for (const f of files) {
      copyFileSync(join(out, id, f), join(target, id, f));
      bytes += readFileSync(join(target, id, f)).length;
    }
    areas.push(id);
  }
  // A last guard: nothing on the never-published list anywhere in the build.
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [e.name]));
  const leaked = walk(dist).filter((f) => NEVER_PUBLISHED.includes(f));
  if (leaked.length) throw new Error(`never-published files in ${dist}: ${leaked.join(', ')}`);
  console.log(`${areas.length} areas (${(bytes / 1e6).toFixed(0)} MB) in ${target}: ${areas.join(' ')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv[2] ?? join(ROOT, 'dist'));
