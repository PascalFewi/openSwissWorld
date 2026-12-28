# The Swiss world library: structure

Proposal for a separate repository that holds every designed type (materials, plants, buildings,
props, vehicles, compositions) and the rules that place them, plus one viewer to browse, edit and
stress-test them. openHomeCycling consumes it as a built pack.

---

## 1. What GPT delivered, and why it needs restructuring

GPT's delivery (`openHomeCycling-Chapters-01-10`) has 11 independent projects, about 450 entries
and a much improved Bergün baseline (v3.5). The designs are good. The structure doesn't scale:

| Problem | Example |
|---|---|
| Each chapter has its own catalogue format | Water has `width/waves/flow/color`, trees `height/spread/base`, buildings 20 fields |
| Entries are referenced by **array index** | `assign.mjs`: `ways = {river: 4, stream: 6…}`: inserting one entry breaks every rule |
| Types, rules and showroom are mixed | Geometry lives in 90 KB `model.ts` next to camera and UI code |
| Compositions are implicit | A "Gravel shore" is drawn by viewer code; nothing says it uses pebbles, boulders and willows |
| Shared material library copied 11 times | `materials/maps.json`, 3.8 MB each, identical |
| 11 viewers | One per chapter, each with its own controls |

---

## 2. Principles

1. **One file per type**, in a folder tree that mirrors the type list. Easy to find, review and diff.
2. **Stable string IDs**, never array positions: `vegetation/tree/norway-spruce`. The pack
   build assigns compact numbers, recorded in a lock file so they stay stable across versions.
3. **Data, code and showroom separated:** a type file says *what* (parameters); a generator
   says *how* (one per kind of thing, not per type); scenes say *where to show it*.
4. **Composition by reference.** Anything bigger than a single object is an *ensemble* that
   refers to other types by ID. The viewer shows both directions: "uses" and "used by".
5. **Rules separate from types.** Which type a real object gets (data → ID) is a decision
   table in `rules/`, so types can be designed without touching the classifier and vice versa.
6. **Inheritance for variants:** `extends: buildings/engadin/engadin-house` plus the changed
   fields. Regions and eras are overrides, not copies.
7. **Every file validated** against a JSON Schema for its kind, in CI.

---

## 3. Five levels of things

Everything in the world is one of five levels. Each level only refers to levels below it.

| Level | What | Examples | Placed by |
|---|---|---|---|
| **1. Material** | A tileable surface: colour, normal, roughness, scale in metres; or a trim-sheet cell | plaster, larch timber, asphalt, gravel, window-6, shutter-louvred | used by everything above |
| **2. Part** | A small reusable mesh generator with LODs | window frame, shutter, balcony, chimney, boulder, guard-rail post, bogie | used by assets |
| **3. Asset** | A complete object, placed as one | Norway spruce, Engadin house, bench, fountain, RhB railcar, cow | data point, building shell, or scatter |
| **4. Ensemble** | A composition of assets and surfaces on a point, line or area | gravel lake shore, forest edge, farmyard, pass summit, village square, bus stop with shelter and bench | a rule, on mapped geometry |
| **5. Biome / zone** | Defaults for a whole landscape: which ensembles, palettes and densities | Engadin valley floor, Lavaux vineyards, Plateau farmland, alpine above the tree line | region + altitude + land cover |

Surfaces (ground classes, road surfaces, water) and profiles (road cross-sections) sit between
levels 1 and 4: they are materials applied to mapped geometry, plus edge rules.

### How an ensemble refers to others

Each ensemble declares **what it attaches to** (anchor) and **what it contains**:

| Anchor | Mapped geometry | Examples |
|---|---|---|
| `point` | A POI, junction, summit | pass summit, bus stop, wayside shrine, fountain square |
| `line` | An edge: shore, road side, forest edge, field boundary | gravel shore, road verge, hedge row, fence line, avalanche gallery |
| `area` | A polygon | forest interior, orchard, vineyard, farmyard, scree field, parking lot |
| `building` | A building shell | Engadin house (fits parts onto real walls and roof) |
| `path` | A track or road, in time | trains, buses, cows walking (later) |

Contents are **bands** (surfaces at a distance from the anchor), **scatter** (assets with
density, scale and spacing), **slots** (one asset at a defined spot, e.g. the bench in a bus
stop) and nested **ensembles**.

Example `ensembles/water/lake-shore-gravel.yaml`:

```yaml
id: ensembles/water/lake-shore-gravel
name: Gravel lake shore
anchor: line            # the mapped shoreline
side: land              # offsets are measured towards the land
bands:
  - { from: -4, to: 0,  surface: surfaces/water/shallows }
  - { from: 0,  to: 5,  surface: surfaces/ground/pebbles, blendM: 1.0 }
  - { from: 5,  to: 25, surface: inherit }          # whatever ground class is there
scatter:
  - { asset: assets/nature/boulder,             band: [0, 6],  per100m: 6,  scale: [0.4, 1.4] }
  - { asset: assets/vegetation/tree/willow,     band: [4, 15], per100m: 2,  avoid: [road, building, path] }
  - { asset: assets/vegetation/shrub/reed-clump, band: [-2, 1], per100m: 10, when: { exposure: sheltered } }
slots:
  - { ensemble: ensembles/water/jetty, when: { osm: man_made=pier } }
seedSalt: shore-gravel
```

`per100m` and `per100m2` keep densities independent of shape; `avoid` lists mapped features
that win (roads, buildings, rails, paths); `when` makes parts conditional on data.

---

## 4. Repository layout

```
<repo>/
  catalogue/                   # the designed things: one YAML file per type
    palettes/                  # named colours, grouped (walls, roofs, timber, vegetation…)
    materials/
      ground/  road/  wall/  roof/  timber/  stone/  metal/  water/
        plaster-lime/
          material.yaml        # scale, roughness range, variation, tint rules
          source/              # original texture maps (PNG), or the bake script parameters
      trims/                   # trim-sheet families per region: grisons/, valais/, generic/
    surfaces/                  # level 1½: ground classes, road surfaces, water surfaces
      ground/  road/  water/
    profiles/                  # road and rail cross-sections
      road/  rail/
    parts/                     # level 2: reusable mesh parts
      building/  roadside/  rail/  nature/
    assets/                    # level 3: complete objects
      vegetation/ tree/  shrub/  ground-plant/
      buildings/  engadin/  valais/  oberland/  central/  plateau/  jura/  ticino/
                  lemanic/  basel/  oldtown/  city/  agriculture/  public/  industry/  generic/
      roadside/   barrier/  delineator/  wall/  fence/
      signs/
      props/      furniture/  fountain/  lamp/  agriculture/
      transit/    rail-vehicle/  tram/  bus/  lift/  station/
      utilities/
      animals/
      nature/     boulder/  log/  stump/
      rider/
    ensembles/                 # level 4: compositions on point / line / area / building / path
      water/  forest/  farm/  village/  road/  rail/  alpine/  pois/
    biomes/                    # level 5: landscape defaults by region and altitude
    sky/                       # light, haze, clouds, presets (summer afternoon first)
  rules/                       # data → type decision tables, one per domain
    buildings.yaml  vegetation.yaml  ground.yaml  water.yaml  roads.yaml  signs.yaml  transit.yaml
  generators/                  # TypeScript: one generator per kind (tree, building, fence…)
  schemas/                     # JSON Schema per kind; CI validates every catalogue file
  scenes/                      # review and test setups, not game data
    showroom/                  # each type on a neutral stage (generated automatically)
    samples/                   # real data snippets: Bergün main street, a Lavaux slope…
    stress/                    # odd shapes, missing data, 50 seeds, 50k buildings
  viewer/                      # the one browser app (browse, edit, compare, stress)
  pack/                        # build: catalogue → runtime pack (texture arrays, catalogue.bin,
                               #   meshes, ids.lock.json) and the offline viewer HTML
  docs/                        # style guide, format, how to add a type
  LICENSE (code)  LICENSE-ASSETS  ATTRIBUTION.md
```

Folder names follow [TYPES.md](TYPES.md), so the type list, the folder tree and
the viewer's menu are the same thing.

### A type file

`catalogue/assets/buildings/engadin/engadin-house.yaml`:

```yaml
id: assets/buildings/engadin/engadin-house
name: Engadin house
kind: building                 # which generator and schema
priority: P1
region: [engadin, val-muestair]
era: traditional
use: [house, farmhouse]
palette: { facade: palettes/walls/lime, accent: palettes/shutters/alpine, timber: palettes/timber/aged }
walls: { material: materials/wall/plaster-lime, plinth: materials/stone/rubble }
openings:
  window: { part: parts/building/window-deep, trim: trims/grisons/window-6, recessM: [0.35, 0.55] }
  shutter: { part: parts/building/shutter-swing, chance: 0.8 }
  door: { part: parts/building/door-arched-barn }
ornament: { part: parts/building/sgraffito-band, chance: 0.4 }
roof: { overhangM: [0.3, 0.5], cover: materials/roof/stone-slab, measuredWeight: 0.75 }
preview: { width: 11.6, depth: 10, floors: 3 }   # showroom only; the game uses the real shell
origin: { source: gpt-chapter-08, version: 3.11, entry: engadin }
```

`origin` keeps track of where a design came from (GPT chapter and version, or our own).

### Rules

`rules/buildings.yaml`: an ordered table, first match wins, every branch ends in a default:

```yaml
- when: { region: [engadin, val-muestair], use: [house, farmhouse], builtBefore: 1919 }
  then: assets/buildings/engadin/engadin-house
- when: { region: [engadin], use: [house], builtBefore: 1919, floorsMax: 2 }
  then: assets/buildings/engadin/old-engadin-house
…
- then: assets/buildings/generic/fallback
```

The viewer can run the rules on a sample area and colour every building by the rule that
matched, so wrong assignments show up immediately.

---

## 5. The viewer

One app, generated from the catalogue, like GPT's Swiss-Architecture viewer but for everything:

- **Browse:** the folder tree as a menu, search, filter by priority, region, level.
- **Inspect:** parameters of the selected type, with live editing and "save to YAML".
- **Uses / used by:** e.g. lake shore → boulder, willow, reeds; boulder ← lake shore, scree,
  pasture. Click to follow.
- **View modes:** neutral stage, cyclist eye height, LOD 0/1/2 and impostor side by side,
  50 seeds in a grid, palette slots, seasons later.
- **Samples:** run the rules on a real data snippet (Bergün, Lavaux…) and show the result.
- **Stress:** odd shapes, missing data, many copies; fps, triangles, draw calls, texture memory.
- **Offline export:** one HTML file, like `Swiss-Architecture-v3.11.html`, to share and review.

---

## 6. Build and use in the game

`pack/` turns the catalogue into one runtime pack:

- texture arrays for materials and trims (one library, not 11 copies);
- `catalogue.bin`: compact numeric records, with `ids.lock.json` mapping string IDs to numbers;
- prebuilt meshes for parts and assets per LOD, or generator parameters for runtime building;
- rules compiled to fast lookup tables for the world pipeline.

openHomeCycling pins a pack version. The world pipeline applies the rules when it builds tiles
(stage 3 of the data plan) and stores only the numeric type ID and seed per object.

---

## 7. Licences

| What | Licence (proposal) |
|---|---|
| Code (generators, viewer, pack) | Same as openHomeCycling |
| Catalogue, palettes, textures, rules | CC BY 4.0 |
| Data samples in `scenes/samples/` | Keep each source's terms (swisstopo, GWR, OSM ODbL) |

No logos, operator names or real brands in assets (GPT's fleet entries carry names like
"SBB · Regional FLIRT" as labels only; they must not reach the artwork).

---

## 8. Migration from GPT's delivery

1. Create the repo with the layout, schemas and an empty viewer.
2. One material library: deduplicate `maps.json`, split into one folder per material.
3. Per chapter: convert catalogue entries to YAML type files with string IDs; move
   `assign.mjs` logic into `rules/`; extract geometry code from `main.js`/`model.ts` into
   generators; drop the showroom code.
4. Write the ensembles GPT's showrooms implied (shores, forest edges, farmyards…) explicitly.
5. Port the viewer features (palettes, LOD, comparison) into the one viewer.
6. Port the Bergün v3.5 renderer changes into openHomeCycling, reading the pack.
