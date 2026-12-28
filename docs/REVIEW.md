# State for review (first complete version, 2026-12-15)

## What is here

| | Count |
|---|---|
| Types (non-abstract) | 1,012 (1,045 files incl. abstract bases) |
| Assets | 546: buildings 109, vegetation 52 + nature 4, transit 96, props 68, agriculture 12, animals 16, utilities 26, vehicles 18, rider 9, roadside 24, signs 36, road 35, structures 18, water 13 |
| Parts | 119: building 64, roadside 33, rail 22 |
| Ensembles | 141: pois 28, utilities 21, roadside 16, ground 9, forest 8, rail 8, alpine 6, road 6, village 7, vegetation 7, street 7, farm 4, water 14 |
| Surfaces | 89: ground 53, road 18, water 18 |
| Profiles | 43: road 29, rail 14 |
| Sky | 43 presets, weather, seasons, light studies, far terrain |
| Biomes | 9 |
| Materials / palettes | 16 / 39 |
| Rule tables | 21 |
| Kinds (generators + schemas) | 73 schemas, 9 domains of generators, ~18,700 lines of TypeScript |

Checks: typecheck clean, `npm run validate` 0 errors, `npm test` 1,181 of 1,181 pass (every
type builds at LOD 0–3, deterministically, with non-increasing triangles). `npm run pack` and
`npm run offline` work.

All GPT chapters are ported (01, 02, 03, 04, 05A, 05B, 06, 07, 08, 09A, 09B, 10). Props,
agriculture, POIs and shops, animals, utilities, road vehicles and the rider are new designs.
Per-domain notes: `docs/domains/*.md`.

## Known simplifications

- Tree crowns are solid shapes (no alpha leaf cards yet); no wind or seasonal foliage.
- Water tints towards the sky instead of reflecting the scene.
- Snow, wetness and rock-through-slope are recorded as data; the ground does not show them yet.
- Paving is a joint pattern, not individual stones.
- Barriers and objects stand on flat ground (no terrain following yet).
- Buildings on L/T footprints get one roof oriented by the ridge angle; measured roof faces
  (`roofParts`) are not used yet.
- Train livery ends are approximated; no lettering or logos anywhere (on purpose).
- A vehicle at LOD 0 is ~20–40 draw calls; batching per vehicle could cut this.
- The duplicate road-side level crossing was removed; `assets/transit/level-crossing` is the one.

## Open core work (requested by the domains)

1. Alpha-masked foliage material in the kit; vertex colours kept by `MeshBatch`.
2. Anchors with heights (terrain-following barriers, bridges, rails); `riseM`/`deckHeightM` are inputs for now.
3. `avoid:` in scatter rows (needs mapped features; belongs to the world pipeline).
4. Building anchors: use `roofParts`, `partyWalls`, `frontBearingDeg` (fields exist in the anchor type).
5. A shared canvas-texture cache in the kit (sign faces).
6. The domains' own ensemble generators (`road-ensemble`, `rail-ensemble`, `roadside-edge`) can
   move to the core `ensemble` now that slots can `follow` the parent line and animations are kept.

## Done in core after the domain reports

- Ensembles: static scatter is instanced; animated children keep their animation; slots can
  `follow` the parent line (offset) or area; `when` on bands; `lodOffset` per scatter row; point
  slot offsets turn with the heading; children's `dispose` is kept.
- `measure()` hashes instance transforms, so determinism tests cover instanced placement.
- DATA-INPUTS extended with the fields the rules use (sign changes, OSM tags, `areaM2`, …).
