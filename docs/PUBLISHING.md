# Publishing the Explorer on GitHub Pages

`.github/workflows/pages.yml` builds the Explorer and the area packages from open data and
deploys them to GitHub Pages. It is **disabled**: it has no trigger other than
`workflow_dispatch` (started by hand), and Pages is not switched on for the repository, so even
a manual run stops at the deploy job. Nothing is public until both steps below are done.

## What a run does

1. `npm ci`, the Python packages of `world/requirements.txt`, then `npm run check`.
2. Restores the download cache (swisstopo tiles, the building register, other downloads).
3. Downloads the current OpenStreetMap extract of Switzerland from Geofabrik (about 500 MB).
4. `python -m pipeline.build --area <areas>` (from world/): one pass over the OSM extract for
   all areas, then each area; swisstopo data that is not cached is fetched through the STAC
   API.
5. `node world/place.ts <areas>`: the rules.
6. Saves the download cache.
7. `OSW_PAGES=1 vite build --base /<repository>/`: the viewer (`index.html`) and the Explorer
   (`explorer.html`). Without `OSW_PAGES` the build is the viewer alone, as before.
8. `node scripts/pages.ts dist`: copies each area's manifest and the files the Explorer loads
   (terrain, aerial photo, land cover, placements) to `dist/world/out/<area>/`, plus
   `world/areas.json`.
9. Uploads `dist/` and deploys it. The Explorer is at
   `https://<user>.github.io/<repository>/explorer.html`.

## What is never published

- **No data in git.** The repository holds code, designs and rules only. `world/out/`,
  `world/cache/` and the download cache (`~/.cache/osw-world` or `$OSW_WORLD_CACHE`) are
  ignored or outside the repository; the workflow fetches everything it needs on every run.
- **No measured building meshes.** `meshes.bin`, `meshes.json`, `ground.bin` and `links.json`
  (swissBUILDINGS3D triangles) and the pipeline's `features.json` are not copied;
  `scripts/pages.ts` stops the build if one of them ends up in `dist/` anyway. Without the
  meshes, the published Explorer shows the generated buildings (the same as
  `&buildings=generated` locally).

## Attribution

Every area's `manifest.json` lists its sources, and the Explorer's footer shows them with the
designs' licence whenever an area is loaded:

- © swisstopo: swissALTI3D, swissSURFACE3D, SWISSIMAGE, swissBUILDINGS3D, Vegetation 3D;
- Forest mix rate, Swiss National Forest Inventory © BAFU/WSL;
- Federal Statistical Office (BFS): Federal Register of Buildings and Dwellings (GWR);
- © OpenStreetMap contributors, ODbL;
- Designs openSwissWorld (CC BY 4.0).

`scripts/pages.ts` refuses an area whose manifest has no attribution.

## Data licences

Check the current terms before enabling; this is a summary, not legal advice.

| Source | Terms | What it asks of the published site |
|---|---|---|
| swisstopo (terrain, aerial photo, surface model, buildings, vegetation) | swisstopo open government data (free use, including commercial) | the source "© swisstopo" next to the data |
| BFS: building register (GWR) | opendata.swiss "open use, must provide the source" | name the source |
| BAFU/WSL: forest mix rate (NFI) | opendata.swiss "open use, must provide the source" | name the source |
| OpenStreetMap | Open Database License (ODbL) 1.0 | "© OpenStreetMap contributors" with a link to the licence; the published `placements.json` and manifests contain data derived from OSM, so that derived database is offered under the ODbL as well |

The designs are CC BY 4.0 (`LICENSE-ASSETS`) and the code MIT (`LICENSE`).

## Costs and limits

The repository is public, so GitHub-hosted runners cost nothing. The limits that matter:

| Limit | Value | This site |
|---|---|---|
| Job time | 6 h per job (the workflow sets 120 min) | about 15 min with a warm cache, 30–45 min cold (estimate below) |
| Runner | 4 CPUs, 16 GB RAM, about 14 GB free disk | the OSM pass and the largest areas (Basel, Geneva, Lausanne) fit; the download cache and output need about 5 GB |
| Actions cache | 10 GB per repository, entries unused for 7 days are evicted | about 2.5 GB (tiles, building register, other downloads) |
| Pages site size | 1 GB | about 0.35 GB for all 25 areas without meshes (8–27 MB each) |
| Pages bandwidth | soft limit 100 GB per month | one area loaded is 10–27 MB, so roughly 5,000 area loads a month |

**Time, from local builds of all 25 areas** (`timings` in each manifest): the pipeline takes 5–75 s
per area with downloads cached (about 10 min for all 25), the rules 0.3–1 s per area; reading the
OSM extract once for all areas about 3 min; the Explorer build about a minute. A cold run also
downloads about 2.5 GB from swisstopo and other sources plus 0.5 GB from Geofabrik.

## Decision: all 25 areas by default

Building all 25 areas in CI is feasible: well inside the job time, the runner's memory and disk,
the cache quota and the Pages size limit. The workflow's `areas` input defaults to `all`. A
smaller set is only an option for a quicker trial run or if the bandwidth limit becomes a
problem: enter ids separated by commas, for example
`bergun,zurich,lausanne,wengen,lavertezzo` (one each of mountain railway, old town, city with
trams, resort and valley).

## Enabling it

1. Repository Settings > Pages > Build and deployment > Source: **GitHub Actions**. This creates
   the `github-pages` environment the deploy job uses.
2. Actions > Explorer on GitHub Pages > Run workflow, with `all` or a list of areas.
3. Open `https://<user>.github.io/<repository>/explorer.html` and check that the footer shows
   the attribution for each area.

To publish automatically later (for example weekly with a fresh OSM extract), add a `schedule`
trigger. `tests/pages.test.ts` checks that the workflow has no automatic trigger, so change that
test at the same time.

To take the site down: Settings > Pages > Unpublish, or switch Pages off.
