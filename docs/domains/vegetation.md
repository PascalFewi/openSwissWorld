# Vegetation (GPT chapter 04)

Trees, shrubs, hedges, ground plants, natural objects and woodland and verge compositions.
Source: GPT delivery `04-Vegetation/source` (Swiss Flora v1.0: `catalogue.json` with 58 studies,
`src/plants.js`, `src/main.js`, `src/assign.mjs`, `geometry.csv`) and the Bergün v3.5 renderer
(`00-Bergun/source/src/world/foliage.ts`, `world-scene.ts`).

## What was ported

All 58 GPT studies are types, each with `origin: { source: gpt-chapter-04, version: "1.0", entry: <GPT name> }`.

| Folder | Types | Notes |
|---|---|---|
| `assets/vegetation/tree/` | 32 + 3 abstract bases | 28 species and fallbacks, dead tree, snag, 2 canopy stand-ins (new); bases `base-conifer`, `base-broadleaf`, `base-fruit` |
| `assets/vegetation/shrub/` | 8 + 1 abstract base | hazel, elder, generic bush, alpine rose, juniper, dwarf shrubs, green alder, bramble |
| `assets/vegetation/hedge/` | 4 | mixed field, thuja, beech, laurel |
| `assets/vegetation/ground-plant/` | 8 | grass tufts, tall verge grass, meadow and alpine flowers, ferns, reeds, nettles, geranium box |
| `assets/nature/` | 4 | boulder, stones, stump (GPT), log (new, SHARED-IDS) |
| `ensembles/forest/` | 8 | edge, interior, distant canopy, young forest, clear-cut (GPT); interior conifer / broadleaf / larch-arolla (new variants) |
| `ensembles/vegetation/` | 8 | verge, alpine verge, avenue, poplar row, riparian belt, orchard, alpine shrubs (new compositions), seasons showroom |

GPT parameters kept as they were: `heightM` (GPT `height`), `spread` (crown diameter ÷ height),
`base` (crown start ÷ height), `colour`, `priority`. Bark colours from `plants.js`. Accents
(apples, pears, cherries, elder flowers, alpine rose blossom, blackberries) from `plants.js`.

Kinds, generators and schemas (`generators/vegetation/`, `schemas/<kind>.schema.json`):

| Kind | Generator | Shapes |
|---|---|---|
| `tree`, `shrub` | `plant.ts`, `cards.ts` (levels 0–1: GPT's card plants, `cards:` block) | crown shapes `conical` (whorls of ragged tiers), `rounded`, `oval`, `spreading`, `columnar`, `weeping`, `clustered` (pines), `bush`, `mound`, `palm` (fan palm), `bare` (dead tree), `snag` |
| `hedge` | `hedge.ts` | `clipped`, `mixed`; follows a mapped line (anchor `line`) |
| `ground-plant` | `ground-plant.ts` | `tufts`, `tall-grass`, `flowers`, `ferns`, `reeds`, `nettles`, `window-box` |
| `rock` | `rock.ts` | `boulder`, `stones`; optional moss on upward faces |
| `deadwood` | `deadwood.ts` | `log`, `stump` |

Triangles per level (seed 1234), draw calls in brackets:

| Type | LOD 0 | LOD 1 | LOD 2 | LOD 3 |
|---|---|---|---|---|
| Norway spruce | 710 (2) | 142 | 4 (1) | 4 |
| Beech | 1228 (2) | 226 | 4 (1) | 4 |
| Apple (with fruit) | 1468 (2) | 226 | 4 (1) | 4 |
| Hazel | 1228 (2) | 226 | 4 (1) | 4 |
| Mixed field hedge, 12 m | ~13k (2) | ~2.3k | 10 | 6 |
| Boulder | 180 (2) | 80 | 20 | 8 |

Levels 0–1 match GPT's geometry.csv. GPT's ceilings were 1500 / 300 / 50 at near / middle / far; ours are about 0.7–1.5k / 150–230 / ≤ 50 /
≤ 12 (a crossed silhouette). `tests/vegetation.test.ts` checks the tree budgets and draw calls.

## Decisions

- **GPT's foliage, ported faithfully (`cards.ts`).** Levels 0 and 1 of trees and shrubs are
  GPT's `plants.js`: alpha-masked leaf, needle-spray and palm cards from GPT's canvas masks
  (384 px, drawn once per material kit, cut at alpha 0.34), shaded cores, cones and limbs, every
  vertex tinted as GPT did. Forms `whorls`, `columns`, `palm`, `masses` replace GPT's index
  checks; per-species numbers (fir profile, oak sag, poplar envelope, willow/birch hangs…) are
  in each type's `cards:` block. One solid mesh plus one per mask: two or three draw calls.
  Materials are `MeshLambertMaterial` with vertex colours, cached per kit in `cards.ts`
  (the shared kit has no vertex-colour or alpha-mask material; same pattern as roadside sign
  faces). In Node there is no canvas: cards are plain quads. Levels 2–3 stay solid (plant.ts).
  The whorl stack is squeezed to the plant height (GPT's top whorl overshot by 4–10 %).
- **Far levels (2, 3)** are GPT's far level: two crossed planes (4 triangles, one draw call)
  with a silhouette canvas (192 px: trunk plus 49 leaf or needle masks, lightened) tinted by
  the crown colour. One canvas per type and leafless state, drawn with the type's nominal
  proportions; distant canopy stand-ins use it too. plant.ts's solid crowns remain only for
  types without a `cards:` block.
- **Seasons** (GPT's `season` argument): the `season` input (`summer`, `autumn`,
  `late-autumn`, `winter`, `spring`, or a `sky/seasons/*` ID) and the type's `seasons:` block:
  autumn colour (GPT's three per species), spring tint 22 % `#a2c94f` (cherry blossom 82 %
  `#fdd9dd`), evergreens frosted 38 % `#e1edef` in winter, deciduous trees bare in winter and
  late autumn (limbs and twigs near, bark-only silhouette far). Deviations from GPT: generic
  broadleaf also turns and goes bare (GPT left it green), palm keeps its colour (GPT turned it
  orange), larch needles turn `#8a7a5c` in winter. Shrubs keep their leaves in winter, as in
  GPT. Ensemble children inherit the inputs given to the ensemble; `ensembles/vegetation/seasons`
  shows five species in four seasons.
- **Ground plants and hedges** are GPT's too: three-sided cone blades, nettle/fern/flower cards,
  reed rods and cattails at GPT's clump density per patch; clipped hedges get GPT's leaf cards on
  both faces and the top; the mixed field hedge grows its `species` shrubs every 1.23 m as card
  plants into one mesh set (GPT's list: hazel, elder, generic bush, bramble, green alder); the
  geranium box is GPT's planter with 132 clumps and bloom clusters per 1.65 m.
- **Measured data wins.** A `heightM` input (vegetation height model) sets a tree's height
  (clamped to 0.25–2.5 × the type's). A `crownColour` input (aerial photo) is blended in by
  `measuredWeight` (0.25 as in GPT's `assign.mjs`; 0.1 for ornamentals), darkened by 15 % first
  because the aerial view is brighter than a crown side (Bergün v3.5).
- **Inheritance:** species extend `base-conifer`, `base-broadleaf`, `base-fruit`, `base-shrub`;
  the child lists only its numbers and crown changes.
- **Rules** (`rules/vegetation.yaml`) are deterministic: GPT picked at random from regional lists;
  now single trees get the dominant species of their place (Arolla pine and larch high in the
  Engadin, Scots pine in the dry Valais, chestnut in Ticino forests, lime in villages, beech in
  lowland forest, silver fir in montane mixed forest, spruce elsewhere, generic fallbacks), and
  the *mix* lives in the forest ensembles. Order: hedges, tree rows, areas, mapped OSM species,
  mapped genus, conifers by place, broadleaf by place, unknown leaf type, default.
  Areas return `{ area, edge, far }`: the composition inside, along the boundary, and the far
  stand-in. Young forest and clear-cut are picked by the mean canopy height (`heightM`) of a
  forest polygon.
- **Larch from the forest mix map.** The NFI forest mix rate (Waldmischungsgrad) is made from
  leaf-on and leaf-off images, so larch (deciduous) counts as broadleaf. The pipeline's `leaf`
  follows the map; the rules read a "broadleaf" tree in mountain forest as a larch: in the inner
  Alps (Grisons, Engadin, Val Müstair, Valais) above 1200 m, in the northern and southern Alps
  (Bernese Oberland, central Switzerland, Ticino) above 1400 m, above the beech belt. Below 1200 m
  in the inner-alpine valleys of Grisons (no beech there, from 900 m) tall ones (16 m and more)
  are larches and the others birches. Trees outside forest (villages, pastures) keep their rules.
  Share of single trees, conifer before → after (all 25 areas; the others unchanged): Bergün
  84 → 97 % (962 larches instead of maples and birches), Guarda 79 → 95 %, Evolène 78 → 98 %,
  Filisur 66 → 80 % (no more beech: 2869 → 0), Zermatt 87 → 96 %, Airolo 74 → 78 %, Wengen
  64 → 67 %.
- **Irregular leaf crowns.** A leaf-mass crown (`masses`) has two to four seeded lobes: limbs
  towards a lobe reach further and higher, with larger leaf masses, the others stay short; the
  whole crown leans a little to one side. Leaves of a leaf mass take 40 % of the mass's own
  roundness in their normals (`Collector.lump`), so a crown reads as lumps. The leaf mask stays
  inside a ragged circle (no square card outline); every other card lies nearly flat, so a crown
  seen from above is not a bundle of upright shards. Far silhouettes are lobed the same way.
- **Far crowns from above.** The far level adds 4 triangles (12 in all) textured with the
  crown seen from above (the right half of the silhouette canvas); crossed planes alone read
  as thin shards from a hillside or a plane.
  - Conifers: a low pyramid over the upper crown, its corners on the crossed planes, its
    normals leaning up.
  - Leaf crowns: two flat layers instead, at 56 % and 84 % of the crown (the upper smaller and
    turned 45°), each cut to the leafy disc of the top view; the pyramid's ridges and the
    planes' straight edges read as big angular shards (Wengen from above, Lavertezzo).
  - Leaf crowns are drawn with `viewFade` (foliage.ts): the side view is one cylindrical
    billboard turned towards the camera (the second plane collapses onto the axis; shadows
    keep the crossed planes), the layers show only from above (elevation over about 9°) and
    the billboard not from nearly straight above (over about 64°).
  - The silhouette's leaf puffs stay under the top of the plane (a clipped puff left a
    straight top edge).
- **Leafy crown cores.** The core inside each leaf puff (levels 0 and 1) is drawn with the
  leaf mask's dense centre instead of a plain solid colour (`leafyCore`: icosahedron faces
  mapped into the inner 28 % of the mask, same triangles and draw calls). Seen from 30-45°
  above, the plain cores showed between the cards as stacked flat plates (Wengen).
- **Broadleaf colours** are about a quarter less saturated and 15 % darker than GPT's (beech
  `#5a7d47`, lime `#708a49`, sycamore `#6d8b4e`): closer to Swiss summer foliage under the
  Explorer's light. Each tree varies in brightness (0.82–1.16), warmth and greenness.
- **Distant canopy** uses `canopy-conifer` / `canopy-broadleaf`, trees with `minLod: 2`, because
  ensemble scatter rows cannot ask for a coarser level.
- **Geranium box** height is the planted box (0.45 m); GPT's 1.8 m included the house wall shown
  in the study. **Nettles** are a ground plant (GPT listed them with shrubs).
- **Mountain pine** (upright and creeping) is in `tree/` as TYPES.md lists it with the trees;
  the creeping form is a `mound` crown.

- **Foliage light (`foliage.ts`).** Leaf and needle cards carry their crown's envelope normal
  (a crown is lit as one volume), with wrapped diffuse, translucency against the sun and a
  little wind (sway from the foot, leaf flutter; phase from the instance position). Crown cores
  get a fake ambient occlusion (darker inside and underneath); far silhouettes an occlusion
  gradient and envelope normals. All general: no rule knows which tree or place it draws.
- **Single trees in the Explorer** are instanced per type and variant, scaled to their measured
  `heightM` against the template's built height (0.2–4 ×), and tinted per instance from their
  `crownColour`, so a stand is not one repeated tree.
- **Trees stand on the ground.** A tree's foot is the lowest terrain under its trunk (centre and
  eight points at 0.35 m + 1.5 % of its height), less 5 cm: on a slope the downhill side of the
  trunk reaches the ground, the uphill side sinks into it. Before, the foot was the terrain at
  the centre and trunks floated on steep slopes.
- **No env reflection on matte materials.** three r187 multiplies a Lambert or Phong material's
  colour by `scene.environment` as a reflection; with the Explorer's sky light that turned grass
  and foliage near black in shade. The world light hook drops that term for Lambert and Phong
  materials without an env map of their own (their sky light still comes through the irradiance).
- **Meadow grass (explorer/meadow.ts)** near the camera (24 m): tufts of ten narrow, mostly
  upright blades rooted over a small patch, coloured by the aerial photo, tall on meadows,
  pastures and wild cover, short on lawns and village ground; never on paved ways, forest floor,
  rock or water, nor where the photo is dark (shade of a forest edge). Flowers grow on open land
  cover by its bloom rate, in patches, only where the photo is lit and green.

## Gaps and simplifications

- No instancing inside a type (the game instances whole types).
- Foliage costs about 0.5–1.5 ms more per frame than the plain cards (Bergün from above 9.9 →
  11.2–11.7 ms, Lavertezzo 3.0 → 3.9–4.1 ms; synced, quality medium): more triangles in the
  crowns and the foliage shader. Far trees are 12 triangles (two crossed planes split once, a
  crown-top pyramid or two flat layers). The Explorer's frame cost went down a lot in step 6b
  for other reasons (fixed object matrices, partial cell merging; docs/EXPLORER.md).
- Far leaf crowns from above read as lumps since step 8b; the layers are flat, so from about
  30–45° a crown can still look like stacked plates, and the near (level 1) cards keep some
  straight card edges.
- Brusio has no single trees in its built package (not investigated).
- Clipped hedges: the body waves ±4 % in height along the line and rounds its last 0.6 m;
  leaf shoots stand out of the top and cover the ends (beyond GPT, whose study was a straight box).
- A mixed hedge is heavy near by (about 13k triangles per 12 m at level 0, like GPT).
- **Forest densities follow GPT's studies:** edge about 2.5 trees per 100 m² over 30 m with a
  shrub mantle, ferns, stones and dead wood; interior 3.8 trees per 100 m², ferns 8 and
  stones 2.5 per 100 m², snags, dead trees, logs, stumps; distant canopy about 7 per 100 m².
  Young forest: 4 trees per 100 m² (spruce and beech at 9–28 % of full size) on grass with
  ferns and tufts; clear-cut: 1.6 stumps, logs, branches (short thin logs), ferns, tufts and
  stones per 100 m² on grass, as GPT's open plots. Both show at `previewScale: 1.5` with a
  `preview.rider` eye beside the plot (the viewer's area framing misses the irregular ring).
- Forest floors use `surfaces/ground/forest-floor-*` (environment); edge and interior do not
  share trees across the boundary.
- Rules use `areaM2` to tell areas from points; it is listed for water in DATA-INPUTS.md but
  not for vegetation. `osm.barrier` and `osm.landuse` are read too (listed under points and
  ground).

## Core changes that would help

1. **Alpha-masked, vertex-coloured foliage material** in the kit, so `cards.ts` need not cache
   its own materials and masks per kit (they are not freed by `kit.dispose()`).
2. **Vertex colours** kept by `MeshBatch` (it drops them).
3. **Ensemble scatter as instances** (`InstancedMesh` per variant and material): forest
   ensembles are now hundreds of meshes (distant canopy: 685).
4. **`lod` offset per scatter row**, to replace the canopy stand-in types.
5. **`when` on bands**, to pick the forest floor by `forestMixPct` in one ensemble.
