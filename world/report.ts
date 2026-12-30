/**
 * Per-area report of the built packages: counts per catalogue id, features that fell to a
 * table's default, unplaced features, build times. `node world/report.ts [--write]` prints it;
 * with --write it replaces the generated part of docs/REGIONS.md (between the markers).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../scripts/node-catalogue.ts';
import { summarise, type PlacementsDoc } from './format.ts';
import { builtAreas, OUT } from './place.ts';

const START = '<!-- report:start -->';
const END = '<!-- report:end -->';

interface Manifest {
  id: string;
  name: string;
  region: string;
  canton: string;
  sizeM: number;
  built: string;
  timings: Record<string, number>;
}

function table(rows: Array<[string, string | number]>, head: [string, string]): string {
  if (!rows.length) return '_none_\n';
  return [`| ${head[0]} | ${head[1]} |`, '|---|---:|', ...rows.map(([a, b]) => `| ${a} | ${b} |`)].join('\n') + '\n';
}

export function areaReport(area: string): string {
  const dir = join(OUT, area);
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;
  const doc = JSON.parse(readFileSync(join(dir, 'placements.json'), 'utf8')) as PlacementsDoc;
  const s = summarise(doc);
  const t = manifest.timings ?? {};
  const out: string[] = [];
  out.push(`### ${manifest.name} (\`${area}\`, region \`${manifest.region}\`)\n`);
  out.push(
    `${manifest.sizeM} m square · ${doc.placements.length} placements · ${doc.unplaced.length} unplaced · ` +
      `pipeline ${t.pipeline ?? '?'} s + rules ${t.place ?? '?'} s · built ${manifest.built}\n`,
  );
  out.push(`Ground without a polygon: \`${doc.background.id}\`${doc.background.rule.default ? ' (default)' : ''}\n`);
  out.push('**Placements per domain**\n');
  out.push(table(Object.entries(s.byDomain).sort((a, b) => b[1] - a[1]), ['domain', 'count']));
  const domains = ['buildings', 'trees', 'roads', 'rail', 'waterways', 'water', 'ground', 'vegetation-area', 'hedges', 'points', 'lifts', 'bridges', 'portals'];
  for (const d of domains) {
    const ids: Record<string, number> = {};
    for (const p of doc.placements) if (p.domain === d) ids[p.id] = (ids[p.id] ?? 0) + 1;
    const rows = Object.entries(ids).sort((a, b) => b[1] - a[1]);
    if (!rows.length) continue;
    out.push(`<details><summary>${d}: ${rows.length} types</summary>\n`);
    out.push(table(rows.map(([id, n]) => [`\`${id}\``, n]), ['catalogue id', 'count']));
    out.push('</details>\n');
  }
  out.push('**Fell to the table default** (the last rule: data missing or unusual)\n');
  out.push(table(Object.entries(s.defaults).map(([tb, d]) => [`${tb} → \`${d.id}\``, d.count]), ['table → default', 'count']));
  out.push('**Unplaced**\n');
  out.push(table(Object.entries(s.unplaced).sort((a, b) => b[1] - a[1]), ['domain: reason', 'count']));
  return out.join('\n');
}

/** One line per area: the headline numbers. */
export function overviewTable(areas: string[]): string {
  const rows = areas.map((area) => {
    const dir = join(OUT, area);
    const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;
    const doc = JSON.parse(readFileSync(join(dir, 'placements.json'), 'utf8')) as PlacementsDoc;
    const n = (d: string) => doc.placements.filter((p) => p.domain === d).length;
    const b = n('buildings');
    const bd = doc.placements.filter((p) => p.domain === 'buildings' && p.rule.default).length;
    const types = new Set(doc.placements.filter((p) => p.domain === 'buildings').map((p) => p.id)).size;
    const t = m.timings ?? {};
    return `| ${m.name} | ${b} | ${types} | ${b ? Math.round((100 * bd) / b) : 0} % | ${n('trees')} | ${n('roads')} | ${n('points')} | ${doc.placements.length} | ${doc.unplaced.length} | ${t.pipeline ?? '?'} s |`;
  });
  return (
    '| Area | Buildings | Building types | Buildings by default rule | Trees | Roads | Points | Placements | Unplaced | Build |\n' +
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n' +
    rows.join('\n') +
    '\n'
  );
}

export function report(): string {
  const areas = builtAreas().filter((a) => existsSync(join(OUT, a, 'placements.json')));
  return overviewTable(areas) + '\n' + areas.map(areaReport).join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = report();
  if (process.argv.includes('--write')) {
    const path = join(ROOT, 'docs', 'REGIONS.md');
    const doc = readFileSync(path, 'utf8');
    const a = doc.indexOf(START), b = doc.indexOf(END);
    if (a < 0 || b < a) throw new Error('docs/REGIONS.md needs the report markers');
    writeFileSync(path, doc.slice(0, a + START.length) + '\n\n' + text + '\n' + doc.slice(b));
    console.log(`docs/REGIONS.md: ${builtAreas().length} areas`);
  } else console.log(text);
}
