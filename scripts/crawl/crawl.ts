/**
 * Bug crawl: rides every rideable way of an area in the Explorer (a running dev server) and
 * reports the visible bugs a rider meets, with evidence (scripts/crawl/page.ts runs the detectors
 * in the page, scripts/crawl/report.ts writes the reports).
 *
 *   node scripts/crawl/crawl.ts --out <dir> --areas bergun[,guarda…|all] [--spacing 50]
 *        [--centre x,z --radius 250] [--highways secondary,residential] [--limit 200] [--port 4200] [--link http://127.0.0.1:4200/explorer.html]
 *        [--no-lod] [--no-image] [--zfight] [--no-infra] [--no-ride]
 *
 * Needs Playwright's `playwright-core` and Microsoft Edge (or set OSW_PLAYWRIGHT to the module's
 * path or file URL, OSW_BROWSER to a Chromium channel). The browser runs headed (WebGL on the GPU);
 * one browser at a time, closed after each area (the GPU and memory are shared with the dev server).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Hit, Sample } from './core.ts';
import { writeArea, writeSummary, type AreaRun } from './report.ts';

const arg = (k: string, d?: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const flag = (k: string) => process.argv.includes(`--${k}`);

const out = arg('out');
if (!out) throw new Error('--out <dir> is required');
const port = arg('port', '4200');
const base = `http://127.0.0.1:${port}`;
const link = arg('link', 'http://127.0.0.1:4200/explorer.html')!;
const spacing = Number(arg('spacing', '50'));
const limit = Number(arg('limit', '0'));
const centre = arg('centre')?.split(',').map(Number) as [number, number] | undefined;
const radius = Number(arg('radius', '0'));
const image = !flag('no-image'), lod = !flag('no-lod'), zfight = flag('zfight');
const highways = arg('highways')?.split(',');

const spec = process.env.OSW_PLAYWRIGHT ?? 'playwright-core';
const { chromium } = (await import(spec)) as { chromium: any };

let areas = (arg('areas', 'bergun') ?? 'bergun').split(',');
if (areas[0] === 'all') {
  const res = await fetch(`${base}/world/areas.json`);
  areas = ((await res.json()) as { areas: Array<{ id: string }> }).areas.map((a) => a.id);
}

mkdirSync(out, { recursive: true });
const launch = () => chromium.launch({
  channel: process.env.OSW_BROWSER ?? 'msedge', headless: false,
  args: ['--use-angle=d3d11', '--window-size=1300,800', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'],
});
const runs: Array<{ run: AreaRun; clusters: ReturnType<typeof writeArea> }> = [];
const prior = join(out, 'runs.json');
try {
  for (const r of JSON.parse(readFileSync(prior, 'utf8')) as AreaRun[]) if (!areas.includes(r.area)) runs.push({ run: r, clusters: writeArea(join(out, r.area), r, link) });
} catch {
  /* first run */
}
for (const area of areas) {
  const t0 = Date.now();
  const dir = join(out, area);
  mkdirSync(join(dir, 'img'), { recursive: true });
  const browser = await launch();
  let page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e: Error) => console.log(`[${area}] pageerror`, e.message));
  await page.goto(`${base}/explorer.html#area=${area}`);
  let losses = 0;
  // A lost WebGL context (GPU memory shared with other browsers) makes every frame read meaningless:
  // reload the area and try again.
  const recover = async (): Promise<boolean> => {
    if (!(await page.evaluate(() => (window as any).__crawl.lost()).catch(() => true))) return false;
    losses++;
    console.log(`[${area}] WebGL context lost (${losses}), reloading`);
    await page.close().catch(() => undefined);
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(`${base}/explorer.html#area=${area}`);
    await attach();
    return true;
  };
  // The dev server may reload the page once when it first serves the crawl module (dependency scan).
  const attach = async () => {
    await page.waitForFunction(() => (window as any).osw?.app?.area && (window as any).osw.ready(), null, { timeout: 600000 }).catch(() => console.log(`[${area}] not ready, riding anyway`));
    await page.evaluate(async () => {
      (window as any).__crawl = await import('/scripts/crawl/page.ts' as string);
    });
  };
  await attach();
  await page.waitForTimeout(4000);
  if (!(await page.evaluate(() => !!(window as any).__crawl).catch(() => false))) await attach();
  let samples = (await page.evaluate(([sp, c, r, hw]: [number, [number, number] | undefined, number, string[] | undefined]) => (window as any).__crawl.samples(sp, c, r, hw), [spacing, centre, radius, highways])) as Sample[];
  const all = samples.length;
  if (limit > 0 && samples.length > limit) {
    const step = samples.length / limit;
    samples = Array.from({ length: limit }, (_, i) => samples[Math.floor(i * step)]!);
  }
  console.log(`[${area}] ${samples.length} of ${all} samples (${spacing} m apart)`);
  const hits: Hit[] = [];
  let unsettled = 0;
  // Area-wide: every road and rail line's turns, every bridge.
  if (!flag('no-infra')) for (const pass of ['kinkPass', 'bridges'] as const) {
    try {
      const run = () => page.evaluate(([fn, nm]: [string, string]) => (window as any).__crawl[fn](nm), [pass, pass === 'kinkPass' ? 'kink' : 'bridge']) as Promise<{ hits: Array<Omit<Hit, 'area' | 'sample'>>; images: Record<string, string>; ms: number }>;
      let res = await run();
      if (await recover()) res = await run();
      for (const [file, url] of Object.entries(res.images)) writeFileSync(join(dir, 'img', file), Buffer.from(url.split(',')[1]!, 'base64'));
      for (const h of res.hits) hits.push({ ...h, area, sample: { fid: h.placement?.fid ?? '', k: -1, highway: pass } });
      console.log(`[${area}] ${pass}: ${res.hits.length} hits (${(res.ms / 1000).toFixed(1)} s)`);
    } catch (e) {
      console.log(`[${area}] ${pass} failed: ${(e as Error).message.split('\n')[0]}`);
    }
  }
  for (let i = 0; i < (flag('no-ride') ? 0 : samples.length); i++) {
    const s = samples[i]!;
    const name = `s${String(i).padStart(4, '0')}`;
    let res: { hits: Array<Omit<Hit, 'area' | 'sample'>>; images: Record<string, string>; ms: number; settled: boolean; times: Record<string, number> };
    try {
      const run = () => page.evaluate(([smp, nm, o]: [Sample, string, { image: boolean; lod: boolean; zfight: boolean }]) => (window as any).__crawl.ride(smp, nm, o), [s, name, { image, lod, zfight }]);
      res = await run();
      if (await recover()) res = await run();
      if (await recover()) throw new Error('WebGL context lost twice');
    } catch (e) {
      console.log(`[${area}] ${name} failed: ${(e as Error).message.split('\n')[0]}`);
      continue;
    }
    if (!res.settled) unsettled++;
    for (const [file, url] of Object.entries(res.images)) writeFileSync(join(dir, 'img', file), Buffer.from(url.split(',')[1]!, 'base64'));
    for (const h of res.hits) hits.push({ ...h, area, sample: { fid: s.fid, k: s.k, highway: s.highway } });
    if (i % 10 === 0 || res.hits.length) console.log(`[${area}] ${i + 1}/${samples.length} ${s.highway} ${s.fid}#${s.k}: ${res.hits.length} hits (${(res.ms / 1000).toFixed(1)} s ${JSON.stringify(res.times)})`);
    writeFileSync(join(dir, 'hits.json'), JSON.stringify(hits));
  }
  writeFileSync(join(dir, 'hits.json'), JSON.stringify(hits));
  await page.close();
  await browser.close();
  const run: AreaRun = { area, losses, samples: all, ridden: samples.length, unsettled, lengthM: all * spacing, minutes: (Date.now() - t0) / 60000, hits };
  runs.push({ run, clusters: writeArea(dir, run, link) });
  writeFileSync(prior, JSON.stringify(runs.map((r) => r.run)));
  writeSummary(out, runs);
  console.log(`[${area}] done: ${hits.length} hits in ${run.minutes.toFixed(1)} min`);
}
