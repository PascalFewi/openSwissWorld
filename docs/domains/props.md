# Props domain: street furniture, agriculture, farmyards, POIs and shops

Designed here (not ported): no outside delivery covered this domain. Style follows the shared
art direction (Alpine Daylight, `docs/DESIGN-SPEC.md`): a low-poly kit, shared library materials
(timber, stone, plaster, standing seam, clay tiles), palette colours, plain paint for enamel and
plastic, calm muted colours, no brands, logos or baked text.
Origin of every entry: `{ source: openswissworld, version: "0.1" }`.

## What is here

| Folder | Types | Notes |
|---|---|---|
| `assets/props/` | 49 | benches, tables, fire pit, garden and play pieces, lamps, fountains, poles and boxes, flags, shelters, crosses, shrines, woodpile, `none` |
| `assets/props/shopfront/` | 19 | 18 shop types of TYPES §15 + `generic`; all extend `generic` |
| `assets/agriculture/` | 12 | bales (round, wrapped, small and big square), hay rack, trough, feeding rack, salt lick, manure heap, beehives, bee house, milk churns |
| `ensembles/farm/` | 4 | farmyard (area), alpine pasture hut, orchard meadow (area), bale stack |
| `ensembles/pois/` | 28 | 19 `shop-*`, pass summit, viewpoint, picnic spot, village fountain square, honesty stall, cheese dairy, chapel with bench and lime, cable-car forecourt, alphorn spot |
| `ensembles/street/` | 7 | bus stop (with shelter, pole only), old-town furniture (line), shop frontage strip (line), school forecourt, playground, car park with meters (area) |

Rules: `rules/pois.yaml` (applied first to every OSM point) and `rules/props.yaml` (applied when
pois gives `assets/props/none`). Both end in `assets/props/none`: an unknown point gets nothing
rather than a guessed object.

## Kinds and generators

Seven kinds, one generator each in `generators/props/`, with `form:` choosing the shape:

| Kind | Forms |
|---|---|
| `prop-furniture` | bench, log-bench, picnic-table, fire-pit, garden-set, parasol, trampoline, swing, slide, seesaw, sandpit, laundry-line, gnome, flower-box |
| `prop-lamp` | lantern (old town), standard, modern, mountain |
| `prop-fountain` | trough (timber), stone-trough, town-fountain, tap |
| `prop-fixture` | pole-sign, post-box, bin, bike-rack, bollard, hydrant, flagpole, telescope, info-board, parking-meter, alphorn, summit-marker, none |
| `prop-structure` | bus-shelter, phone-booth, wayside-cross, shrine, memorial, honesty-stall |
| `prop-shopfront` | one shape: fascia + pictogram + blank name field, awning, blade sign, menu board, display, window frame, outdoor children |
| `farm-item` | round-bale, square-bale, hay-rack, trough, feeding-rack, salt-lick, manure-heap, beehive, milk-churns, woodpile |

`kit.ts` holds what they share:

- **Roles for levels of detail.** Each piece is `main` (LOD 0–2), `detail` (0–1), `fine` (0) or
  `coarse` (1–2, a cheap stand-in for fine pieces: a woodpile block instead of log ends, a panel
  instead of a bike-rack hoop). Round shapes lose segments with distance. LOD 3 is one box around
  the main pieces (`far: false` keeps flags and nets out of it). Children (other entries) are
  drawn up to LOD 1.
- **Seeded variants.** `variants:` lists overrides with a `name` and a `weight`; the object's seed
  picks one. Ranges `[min, max]` are picked by seed too.
- **Materials** only through the kit: `timber`, `stone`, `plaster`, `sheet`, roof tiles via
  `surface()`, tints from `colours:` (hex, list, or palette ID); `paint` and `metal` are plain
  colours. All cached and shared.

Budgets (checked by `tests/props.test.ts` over six seeds): LOD 0 ≤ 2000 triangles, LOD 1 ≤ 400
(most are 50–200), LOD 2 ≤ 200, LOD 3 = 12 (one box). Shopfronts may double LOD 0–1 for the
furniture they carry. Typical: bench 132/132/60/12, town fountain 612/390/188/12, wrapped bale
192/32/12/12.

## Design decisions

- **Pictograms are geometry**, not canvas textures (`pictograms.ts`): a few flat shapes per
  symbol (bread, cleaver, cheese, cup, cutlery, pizza, bicycle, cross, envelope, scissors,
  cow bell, churn, stop "H", info, parking…). No DOM needed in Node, sharp near, dropped with the
  fine pieces further away. Shop names and pass names are runtime text: signs carry a blank
  name field only.
- **No brands.** Letter boxes are plain yellow without marks, the post office uses a generic
  envelope on cream (not operator colours), bus stops a generic "H". Flags: the Swiss flag
  (a public symbol) and generic two-colour cantonal-style designs that copy no real arms.
- **Shopfronts are one asset per shop type**, mounted on the wall face (z = 0, street at −Z),
  carrying their outdoor furniture as children (café tables, bike rack, churns). The `shop-*`
  ensembles place that asset at a point with heading. Why children and not ensemble slots: see
  the first gap below. Shops, crafts and ground-floor or wall amenities (café, restaurant, bar,
  bank, pharmacy, post office, post box, ATM, vending machine…) are usually mapped as a node
  inside their building; `world/pipeline/points.py` (`onto_facade`) moves such a node onto that
  building's street wall: the wall spot (≥ 0.9 m from corners, on a wall ≥ 2.5 m) whose ground
  1.5 m outside is free of any building and nearest a way, plus 0.5 m per metre from the mapped
  node; two shops keep 4 m apart. The heading is the wall's outward normal.
- **Buildings come from the data.** Farmyard, chapel, pass summit, alp hut and cable-car station
  show a building only in the showroom: those slots have `when: { showroom: true }`, an input that
  only the ensemble's `sample:` sets and the pipeline never does.
- **Area ensembles place by bands from the edge** (bales at the yard edge, meters at the car park
  edge), so they fit any mapped polygon. Fences come from mapped `barrier=*` lines (roadside), not
  from the farmyard.
- **Region and altitude in rules, not in types:** mountain lamps by region or ≥ 1000 m, rustic
  view benches in the alpine zone, timber troughs outside villages, town fountains in town
  centres, stone troughs in villages.

## Gaps and requests

- **Core: point-slot offsets ignore the heading.** `generators/core/ensemble.ts` rotates a slot
  by the anchor heading but adds `at.x / at.z` unrotated, so a bus stop or pass summit with a
  heading other than 0 has its pieces in the wrong places. The point ensembles here are written in
  the anchor frame (−z towards the road), ready for the fix: rotate `(at.x, at.z)` by the heading
  before adding `anchor.at`. Shopfronts avoid it by carrying children.
- **Core: `avoid:` in scatter rows is not implemented**, so area scatter can land on mapped
  buildings or roads inside a farmyard polygon.
- **Data inputs** used that `docs/DATA-INPUTS.md` does not list under Points (they are OSM tags of
  the point, covered by "osm: OSM tags of the feature"): `osm.leisure`, `osm.emergency`,
  `osm.shelter`, `osm.shelter_type`, `osm.waste`, `osm.vending`, `osm.craft`, `osm.cuisine`,
  `osm.self_service`, `osm.mountain_pass`, `osm.building`, `osm.fee`. Suggest adding them.
- **IDs from other domains that would fit better** (closest listed ID used meanwhile):
  a farmhouse (`assets/buildings/generic/fallback` used), an alp hut
  (`assets/buildings/agriculture/field-hay-barn`), a pass hospice
  (`assets/buildings/public/village-inn`), a cable-car station
  (`assets/buildings/public/railway-station`), parked motorcycles for pass summits
  (`assets/vehicles/car-parked`), a field fence piece for yards.
- **Not done:** night lighting (lamps are not emissive), parked bikes are a simple generic
  shape, the fountain figure is one generic bannerman, no seasonal variants (bales in winter,
  flags on 1 August), no chocolate factory front (TYPES lists it among fun spots).
- **Pipeline duties:** snap shop points to the nearest wall facing a road and set the heading to
  the wall's outward normal; set point headings towards the nearest road for benches, lamps and
  bus stops.
