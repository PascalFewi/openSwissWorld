# Environment: sky, light, ground, seasons, biomes

Owner of `catalogue/sky/`, `catalogue/surfaces/ground/`, `catalogue/biomes/`,
`catalogue/ensembles/ground/`, `catalogue/ensembles/alpine/`, `generators/environment/`,
`rules/ground.yaml`.

Sources: GPT chapter 01 "Alpine light" (`01-Sky/source`: 53 ground studies, the sky dome,
far terrain, `assign.mjs`), chapter 10 "Seasons and weather" (`10-Seasons/source`: 23 light
studies, seasons, snow clearance), and the Bergün v3.5 style guide (`00-Bergun/source/docs/
style-guide.md`) for the reference light. GPT's code was read, not run; everything here is
rewritten as readable TypeScript and data.

## What is where

| Folder | Kind | Count | From |
|---|---|---|---|
| `sky/presets/summer-afternoon` | `sky-preset` | 1 | Ch. 01 "Summer sun" + Bergün light values |
| `sky/presets/{seasons,snow,weather,light}/` | `sky-preset` | 23 | Ch. 10 catalogue, one per study |
| `sky/weather/` | `sky-weather` | 12 | GPT's sky presets `[hour, cloud, haze, valley]` |
| `sky/seasons/` | `sky-season` | 5 | Ch. 10 season menu, `study.js` colours |
| `sky/far-terrain/` | `far-terrain` | 2 | Ch. 01 `mountains()` (+ our plateau variant) |
| `surfaces/ground/` | `ground-cover` | 53 | Ch. 01 catalogue, one per study |
| `ensembles/alpine/` | `ensemble` | 6 | Implied by ch. 01 showroom scatter |
| `ensembles/ground/` | `ensemble` | 9 | Implied by ch. 01 showroom scatter |
| `biomes/` | `biome` | 9 | Ours, built from the above |

## Kinds and generators

- **`sky-preset`, `sky-weather`, `sky-season`** (`generators/environment/sky.ts`, numbers in
  `sky-model.ts`). A preset names a weather and a season and sets the hour, snow line, sample
  elevation and road clearance; any of sun, ambient, fog, zenith colour and exposure can be
  given explicitly (the summer afternoon does, with Bergün's values). The generator returns
  `Built.environment`: sun, hemisphere ambient, linear fog, exposure, and a backdrop with GPT's
  sky dome shader (gradient, cumulus, cirrus, overcast layer, sun glow, stars, moon; clouds
  drift in `update`), rain or snow particles (kept around the camera, as GPT did), and the far
  terrain. The object is GPT's chapter 10 light study, ported faithfully in
  `season-study.ts`: the seeded test village (six houses, 130 field spruces, eleven road-side
  spruces and broadleaf trees, fences, bollards, street lamps, kerbs, snow banks, grass tufts
  and flowers) around the 6.5 m road, instanced per shape and finish, with GPT's per-pixel
  material: library textures, snow on up-facing surfaces with noise, the road clearance
  pattern and wheel tracks, wet darkening, gloss and road sheen, lamp light pools and lit
  windows after dusk, wind sway, and GPT's exponential haze plus valley fog bank (these
  materials skip the viewer's linear fog). Season colours come from the `sky-season` look
  (larches only in the autumn quadrant GPT used, when broadleaves are not bare). The study is
  turned 180° so the viewer's camera sees it as GPT's rider did. A weather or a season builds
  the same way (with the summer season or its default weather).
- **`far-terrain`** (`far-terrain.ts`): GPT's four ridge bands (650 m to 12 km) with its
  8-octave ridged noise on GPT's grid (292² at LOD 0), shaded per pixel with GPT's terrain
  shader (forest up to 1,680–2,020 m, alpine grass, rock from 2,120 m, snow above the preset's
  snow line, broad brightness noise) and hazed in the shader with GPT's exponential haze and
  valley bank towards the horizon colour (the scene's linear fog would wipe out every range
  beyond its far distance). Vertices beyond 2 km are pulled in along their view ray so the
  ranges fit inside a 3 km far plane. Inside `innerRadiusM` a flat showroom floor (`floorM`,
  GPT's 182 m grass plot #8f9d56 with the grass texture) keeps objects off the void;
  `floorM: null` cuts a hole instead, for the game.
- **`ground-cover`** (`ground-cover.ts`, `ground-material.ts`, `instances.ts`, `showroom.ts`):
  GPT drew each ground study with index-based code; here the patterns are data (`detail:`
  layers) and the generator knows six generic layer types: `lattice` (crop rows, vines, beds,
  sleepers), `scatter` (tufts, stones, bushes, ice, containers), `stripes` (furrows, walls,
  rails, hail nets), `trails` (cattle paths), `terraces` (quarry benches), `markings`
  (football, tennis, running track, parking, schoolyard, golf). Plants are built from parts with
  GPT's unit shapes, so GPT's numbers port as they were. All detail is instanced (one draw call
  per shape and material). Density 100/50/20 % at LOD 0/1/2, flat patch at LOD 3. With an
  `area` anchor the patch is the mapped polygon and detail stays inside it. The base patch uses
  GPT's ground shader (`ground-material.ts`): library texture, broad brightness noise
  (0.82 + 0.32 · noise), rock showing through on steep grass, and mowing stripes from
  `mowing:` (GPT's 3 m passes × 0.86, drawn in the shader, not as geometry). The showroom
  patch is 48 m (`preview.sizeM`); `preview.slope` rises from the near edge, as GPT's
  `high(x)`; `preview.trees` / `preview.benches` plant GPT's simple spruces and broadleaf trees,
  benches and lamps where GPT's study had them (forest floors, orchards, parks, squares, ski
  piste and avalanche path with their clearings). Every showroom patch also gets GPT's setting
  (`showroom.ts` `dressing()`: 6 m test road with verges, dashes and delineator posts along the
  near edge, trees beyond it, a tree line and three barns past the far end, a forest belt;
  `preview.dressing: false` turns it off) and a skirt down to the floor, so slopes read as a
  solid hillside. The object carries `userData.focus` (frame the patch, not the dressing) and
  `userData.rider` (eye on the test road, GPT's Rider view) and `userData.orbit` (GPT's Raised
  view from behind the road, pulled back for our narrower lens), which the viewer's cyclist and
  orbit cameras use. Slopes rise from the road edge, their face towards the road. Ploughed
  furrows carry a thin dark line between the ridges (GPT's shadowed ridge sides). `preview:` is showroom-only: in the game the
  vegetation and roadside domains place those objects. The fields `material`, `colour`,
  `scale` mean the same as in the core `surface` kind, so ensembles can use these entries as
  band surfaces.
- **`biome`** (`biome.ts`): zones by altitude with ground classes and shares, ensembles,
  trees, shrubs, buildings, palettes, a typical sky and snow line, and `applies` (region,
  urban, elevation) for the pipeline. The showroom sample is one 30 m square per zone with its
  main ground class and its ensembles on it.

Schemas: `schemas/{sky-preset,sky-weather,sky-season,far-terrain,ground-cover,biome}.schema.json`.

## Rules

`rules/ground.yaml` replaces `assign.mjs` (which used array indices). Order: ice and rock
(physical cover wins), steep grass ≥ 52° → rock, specific OSM tags (crop, sport, wetland,
amenity, place, leisure, landuse), then `landcover` with GPT's 1,800 m alpine threshold and
the sunny/shady slope studies, default meadow. GPT gave explicit TLM cover precedence; our
`landcover` is coarser than GPT's names, so specific OSM tags come first. The blends that are
not classes (rock weight from slope, snow weight from snow line and exposure, aerial
brightness) are documented in the file header and in each type's `response`.

No `rules/sky.yaml`: the light is chosen by the game (date, time, weather setting), and
`docs/DATA-INPUTS.md` has no input that would pick it. Biomes carry `applies` instead of a
rules table, because no `rules/biomes.yaml` belongs to this domain yet.

## Decisions

- **Reference light.** `sky/presets/summer-afternoon` uses the Bergün v3.5 style guide values
  (sun #FFF1D9 2.32 at 47° from 232°, hemisphere #E4EFFF/#DAC6AA 1.71, fog #D8E6F0 35–4,200 m,
  zenith #3579BF) with chapter 01's "Summer sun" clouds (32 %). All other presets derive their
  light from GPT's `lighting()` formulas.
- **Sun direction.** GPT placed the sun for the showroom camera. We keep GPT's elevation curve
  and take the azimuth from the clock (180° + 15° per hour); seasons scale the elevation
  (`sunElevationFactor`, ours: winter 0.55).
- **Haze.** GPT's exponential haze `k = 0.000022 + 0.0000023·haze` becomes linear fog with
  far = 0.33/k (this reproduces Bergün's 4,200 m at GPT's default 25 %); valley haze shortens
  it by up to 80 %, since linear fog cannot do GPT's height-dependent valley bank.
- **Night.** The moon of chapter 10 becomes a faint cool key light (0.12) when the sun is down.
- **Seasons.** Chapter 10 snow lines (3,000 / 2,450 / 800 / 1,900 / 1,600 m) win over
  chapter 01's (2,950 / 2,650 / 1,550 / 2,200 m, kept in the notes).
- **Ground repeat.** GPT's repeat length per layer (`repeatM`) is kept; `scale` is
  repeatM / material repeatMetres, so the library material tiles at GPT's size.
- **Trees, benches, animals are not ground.** GPT's ground studies also planted trees,
  barns, benches, lamps and a test road. In the game those come from ensembles (orchard, park,
  square, pasture) and the other domains; the showroom plants GPT's own simple trees, benches,
  lamps, barns and test road so each class is seen in GPT's setting.
- **Detail sizes and densities** are GPT's (crops: rows 0.92 m apart, a plant or a cluster of
  six stalks every 0.365 m, over the whole patch); tufts 120/100 m² instead of GPT's 190 near
  the road.

## Simplified or not ported

- GPT's chapter 10 per-pixel effects (snow on up-facing surfaces, wetness, lamp pools, lit
  windows, wind sway, valley fog bank) are in the light study's own materials only. Other
  domains' assets do not react to snow or rain yet; the `nightLights` flag and the `response`
  block are the data they would use. Rock showing through on steep grass stays data.
- Valley fog as a height-dependent bank: the light study has GPT's bank; the scene fog for
  everything else is approximated by shorter linear fog.
- The vineyard terraces are a gentle slope with dry stone walls every 6 m, not true steps.
- Freshly cut meadow, summer ski piste, avalanche path and intensive orchard have no data
  input; they are reached through biomes or the game (season), not through `rules/ground.yaml`.
- Moraine, permanent snow, green alder and dwarf pine rules are our approximations
  (elevation, slope), since the data has no class for them.
- GPT's barns, test road, ride camera, sliders and UI are dropped.
- Chapter 02 (ground, also this domain per SHARED-IDS) was not part of this port.

## Gaps and requests

- Ensembles reference other domains' shared IDs (boulder, stones, log, stump, shrubs, ground
  plants, trees, bench, street lamp, waste bin, town fountain, hay bales, cattle trough, cow,
  snow pole). They build once those exist.
- Not in SHARED-IDS, wanted: `assets/vegetation/shrub/green-alder` (stand-in:
  `generic-bush`), `assets/vegetation/tree/mountain-pine` (dwarf pine; ground class only).
- Core: the ensemble generator scales its showroom `ground` by `groundScale` (3×), which also
  scales ground-cover detail (tufts three times as tall). Passing an `area` anchor of the
  right size instead of scaling would fix it.
- Core: `measure()` hashes the base geometry of an InstancedMesh, not the instance matrices,
  so the determinism test does not see instance placement.
- Viewer: the sky backdrop is added at the origin; the dome shader ignores camera translation
  (rotation only), so no change is needed, but the far terrain is not re-centred on the
  camera.
- Weather entries (`sky-weather`) now carry `farTerrain` too, so GPT's ten sky presets show
  the ranges when viewed on their own.
