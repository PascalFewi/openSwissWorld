/**
 * Bug crawl report: per area, the hits clustered (scripts/crawl/core.ts `cluster`) and ranked by
 * severity, each with its class, position, an Explorer link (#area=…&cam=…) and its evidence
 * image; plus a summary of counts per class per area.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLASSES, cluster, severity, type BugClass, type Cluster, type Hit } from './core.ts';

export interface AreaRun {
  area: string;
  samples: number;
  ridden: number;
  unsettled: number;
  /** WebGL context losses (each reloaded the area). */
  losses?: number;
  lengthM: number;
  minutes: number;
  hits: Hit[];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const fmt = (v: number[]) => v.map((x) => x.toFixed(1)).join(', ');

export function linkOf(base: string, area: string, cam: string): string {
  return `${base}#area=${area}&cam=${cam}`;
}

export function counts(clusters: Cluster[]): Record<BugClass, { clusters: number; hits: number }> {
  const out = Object.fromEntries(CLASSES.map((c) => [c, { clusters: 0, hits: 0 }])) as Record<BugClass, { clusters: number; hits: number }>;
  for (const c of clusters) {
    out[c.cls].clusters++;
    out[c.cls].hits += c.hits.length;
  }
  return out;
}

/** Writes <dir>/report.md and <dir>/report.html for one area; returns its clusters. */
export function writeArea(dir: string, run: AreaRun, base: string): Cluster[] {
  const clusters = cluster(run.hits);
  const n = counts(clusters);
  const head = `${run.area}: ${run.ridden} of ${run.samples} samples ridden (${(run.lengthM / 1000).toFixed(1)} km of ways, ${run.unsettled} not fully built in time, ${run.losses ?? 0} GPU context losses), ${run.minutes.toFixed(1)} min`;
  const md: string[] = [`# Bug crawl: ${run.area}`, '', head, '', '| class | clusters | hits |', '| --- | ---: | ---: |'];
  for (const c of CLASSES) md.push(`| ${c} | ${n[c].clusters} | ${n[c].hits} |`);
  md.push('', '| # | class | severity | hits | at (x, y, z) | what | view |', '| ---: | --- | ---: | ---: | --- | --- | --- |');
  clusters.forEach((c, i) => {
    const t = c.top;
    md.push(`| ${i + 1} | ${c.cls} | ${c.severity.toFixed(2)} | ${c.hits.length} | ${fmt(t.at)} | ${t.detail.replace(/\|/g, '/')} | [${t.view}](${linkOf(base, run.area, t.cam)})${t.evidence ? ` · [image](img/${t.evidence})` : ''} |`);
  });
  writeFileSync(join(dir, 'report.md'), md.join('\n') + '\n');
  const rows = clusters.map((c, i) => {
    const t = c.top;
    return `<tr><td>${i + 1}</td><td class="c-${c.cls}">${c.cls}</td><td>${c.severity.toFixed(2)}</td><td>${c.hits.length}</td><td>${fmt(t.at)}<br><small>${t.distM.toFixed(0)} m from the rider</small></td>` +
      `<td>${esc(t.detail)}${t.placement ? `<br><small>${esc(t.placement.fid)}</small>` : ''}</td>` +
      `<td><a href="${esc(linkOf(base, run.area, t.cam))}">${t.view}</a></td>` +
      `<td>${t.evidence ? `<a href="img/${esc(t.evidence)}"><img src="img/${esc(t.evidence)}" loading="lazy"></a>` : ''}</td></tr>`;
  });
  const html = `<!doctype html><meta charset="utf-8"><title>Bug crawl ${esc(run.area)}</title>
<style>body{font:14px system-ui;margin:16px}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 6px;vertical-align:top}img{width:320px}small{color:#666}</style>
<h1>Bug crawl: ${esc(run.area)}</h1><p>${esc(head)}</p>
<table><tr><th>class</th><th>clusters</th><th>hits</th></tr>${CLASSES.map((c) => `<tr><td>${c}</td><td>${n[c].clusters}</td><td>${n[c].hits}</td></tr>`).join('')}</table>
<h2>Ranked</h2><table><tr><th>#</th><th>class</th><th>severity</th><th>hits</th><th>at (x, y, z)</th><th>what</th><th>view</th><th>evidence</th></tr>${rows.join('\n')}</table>`;
  writeFileSync(join(dir, 'report.html'), html);
  return clusters;
}

/** Writes <dir>/summary.md: clusters (and hits) per class per area. */
export function writeSummary(dir: string, runs: Array<{ run: AreaRun; clusters: Cluster[] }>): void {
  const md: string[] = ['# Bug crawl summary', '', 'Clusters (hits) per class per area.', '', `| area | km | samples | ${CLASSES.join(' | ')} |`, `| --- | ---: | ---: | ${CLASSES.map(() => '---:').join(' | ')} |`];
  const tot = Object.fromEntries(CLASSES.map((c) => [c, { clusters: 0, hits: 0 }])) as Record<BugClass, { clusters: number; hits: number }>;
  for (const { run, clusters } of runs) {
    const n = counts(clusters);
    for (const c of CLASSES) {
      tot[c].clusters += n[c].clusters;
      tot[c].hits += n[c].hits;
    }
    md.push(`| [${run.area}](${run.area}/report.html) | ${(run.lengthM / 1000).toFixed(1)} | ${run.ridden} | ${CLASSES.map((c) => `${n[c].clusters} (${n[c].hits})`).join(' | ')} |`);
  }
  md.push(`| **all** | | | ${CLASSES.map((c) => `**${tot[c].clusters}** (${tot[c].hits})`).join(' | ')} |`);
  writeFileSync(join(dir, 'summary.md'), md.join('\n') + '\n');
}

export { severity };
