# Roads domain (GPT chapters 05A and 05B)

Road classes and cross-sections, road surfaces, markings, cross-section details, point features,
junctions and road structures (bridges, tunnel portals, avalanche galleries, retaining walls,
rockfall protection, level crossing, cattle grid), the rules that pick them, and road
compositions.

Sources (read only, credited in every entry's `origin`):

- **05A Roads and paths, v1.0** (`05-Roads/profiles/source`): 29 road classes in `catalogue.json`,
  `assign.mjs`, `route.mjs` (hairpins, roundabout, steps), `main.js` (cross-sections, markings,
  posts, parapets, roundabout). → `origin: { source: gpt-chapter-05a, version: "1.0" }`
- **05B Road details, v1.1** (`05-Roads/details/source`): 58 entries in `catalogue.json` (17
  surfaces, 13 cross-sections, 11 markings, 17 structures), `study.js` (all geometry), `main.js`.
  The ford of earlier versions was removed on purpose and is not ported.
  → `origin: { source: gpt-chapter-05b, version: "1.1" }`
- **Bergün v3.5** (`00-Bergun/source/src/world`): the road shader (`WAYS_FRAGMENT`: wheel-path
  wear, edge dust, age, markings faded at junctions), `continuity.ts` (junction clearance),
  `verges.ts` (verge grass, chips and ferns).

## What is where

| Folder | Kind | Count | What |
|---|---|---|---|
| `profiles/road/` | `road-profile` | 29 | Every 05A class: motorway … roundabout |
| `surfaces/road/` | `road-surface` | 18 | 17 surfaces of 05B + `dirt` (TYPES §5) |
| `assets/road/marking/` | `road-marking` | 20 | 11 markings of 05B + 9 extras the profiles need |
| `assets/road/cross-section/` | `road-component` | 11 | 9 line-type cross-sections of 05B + `cobble-margin`, `perpendicular-parking` |
| `assets/road/feature/` | `road-feature` | 4 | Speed hump, refuge island, manhole and drain, bus bay |
| `assets/structures/` | `bridge`, `tunnel-portal`, `avalanche-gallery`, `retaining-wall`, `rockfall-barrier`, `road-feature`, `road-junction` | 19 | 17 structures of 05B + `stone-parapet` (05A pass road) + `t-junction` |
| `ensembles/road/` | `road-ensemble` | 6 | Pass-road stretch, village junction, bridge crossing, gallery stretch, village street, farm track between pastures |

Generators: `generators/roads/` (one file per kind family; `common.ts` holds the path, sweep and
sheet helpers). Schemas: `schemas/<kind>.schema.json` for the 12 kinds above.
Rules: `rules/roads.yaml`, `rules/road-surface.yaml`, `rules/road-structures.yaml`.
Tests: `tests/roads.test.ts`.

ID mapping of 05B names: "Concrete beam" → `concrete-beam-bridge`, "Stone arch" →
`stone-arch-bridge`, "Steel truss" → `steel-truss-bridge`, "Dry stone" → `dry-stone-wall`,
"Cast concrete" → `concrete-retaining-wall`, "Gabions" → `gabion-wall`; the rest keep GPT's key.
05A: "Grade N · …" → `farm-track-grade-N`, "Cycle lane" → `cycle-lane` (a road with cycle lanes).

## Decisions

**Profiles are data, components and markings are references.** A profile lists, from the centre
out: median → carriageway (lanes, markings) → shoulder → kerb component → extra components →
verge → ditch component → roadside assets. Kerbs, sidewalks, gutters, ditches, cycle lanes and
parking are `road-component` entries (a list of strips from the carriageway edge outwards:
`flat`, `block`, `ditch`, `slope`), so one kerb design serves every class. A profile can override a
strip width by name (`sidewalk: { widthM }`).

**Markings are paint parameters, not objects.** A `road-marking` entry says what to paint (line,
double, crossing, transverse, triangles, symbol, bays; width, dash, gap, colour). Profiles,
components, junctions and the roundabout call `paintMarking()` to lay it on their own geometry.
Swiss style: white lines, yellow crossings, yellow cycle-lane lines and cycle symbols, yellow BUS
lettering (the plain word only), white/blue/yellow parking bays. No text on stop lines.

**Point features** (hump, island, manhole, bus bay, level crossing, cattle grid) use a `point`
anchor with the road heading; the showroom draws them on a short carriageway.

**Junctions** (`road-junction`): arms of profiles around a centre polygon. Markings start at the
junction clearance from the Bergün `continuity.ts` rule: 1.48 × the widest half-width + 0.9 m
from the node; every profile carries that value as `junction.markingClearM`. GPT's 05B junction
was two crossing 7 m roads; ours uses main-road and village-road arms with give-way and crossing.
In the Explorer a junction placement has an `area` anchor and `inputs.junction` (the layout
from `world/junctions.ts`: patch outline, trimmed arm mouths, corner fillets with the side
elements both arms share, give-way arms); the generator then draws that mapped junction instead
of the showroom one (docs/EXPLORER.md, "Junctions").

**Surfaces carry shader parameters.** `road-surface` = library material + tint + `shading`
(wear, age, dust, wheel paths, centre strip, patches, cracks, chips, paving pattern, rails). GPT
drew these as geometry; the showroom swatches still do (at LOD 0, fine overlays; LOD 0–1 wheel
paths and grass centres; LOD 2–3 the plain material). On a profile the road shader reads the
same numbers (core/materials.ts `ROAD_GLSL`, parameters from `roadLook()` in
generators/roads/common.ts): the carriageway band carries its lateral coordinate in `uv`, and the
shader draws darkened, polished wheel paths (lighter compacted ruts on gravel, polished tops on
setts), oil in the lane centres, repair patches with a dark seam, a crack network fading with
distance, dirt in the joints of paving, dust towards the edges and, without a kerb, a ragged edge
onto the verge; markings are worn paint (`PAINT_WEAR`). Verges know their distance from the road
(`spill` uv) and the terrain shader throws a little grit onto them. The mapped way draws the
surface the rules decided (`inputs.surface`, `withSurface()`: `surface=sett` is setts, not the
class's asphalt), and so does its junction patch. Library materials used: the scanned CC0
asphalt aggregate, granite setts, road gravel and stony dirt (tools/materials/cc0.json) for
asphalt, setts and cobbles, gravel and dirt; grass, rock, masonry, plaster (concrete), planks.
Surface colours are about the real albedo (new asphalt `#4f5053` ≈ 0.08 linear, worn `#6c6b69`
≈ 0.15, concrete slabs ≈ 0.35). Block strips of a component (kerbs, low walls) carry uv in metres
along the line and around the section (`Sheet.sweep(…, { uv: true })` with `Materials.swept`),
so the stone runs along the kerb on every face instead of being projected from above.

**Bridges and galleries follow a `line` anchor.** The deck or roof spans the whole line; the deck
top is at the line's height (y = 0), so the road surface continues; piers, arches and abutments
go down to `heightM` (default from the entry, or `inputs.heightM` from the data). Arches, truss
panels, hangers and gallery pillars are placed by distance along the (possibly curved) line.
Portals use a `point` anchor whose heading points into the mountain. A portal measured at a
tunnel mouth (`inputs.portal`, world/pipeline/portals.py, infrastructure.md part 3) is drawn from
its inputs instead: a face wall with the opening, its top along the hillside, a cap of ground,
the first 8 m of a lined bore, and wing walls along the approach. Walls, nets and dams use a
`line` anchor at their foot, the retained earth or the slope on the left unless `side: right`.

**Showroom geometry** stays out of the game: the GPT route (148 m, straight or curving by class),
GPT's hairpins for `pass-road`, the four-arm roundabout for `roundabout`, a 32 m flight for
`steps`, and all showroom scenery are drawn only without an anchor; `gradePct` is illustrated
only in the showroom.

**Showroom studies are GPT's, ported faithfully** (December 2026, after the first port looked far
worse than GPT): GPT's look is the baseline at LOD 0. `study.ts` ports GPT's primitives (`put`,
`box`, `tree`, `rock`, `house`, batched `quad`s), its texture layers and repeats (asphalt 2.8 m,
gravel 2.4 m, grass 2.8 m, …, relief 0.55) and colours; `scenery.ts` ports GPT 05A `build()` as
`preview.scenery` items per profile (plot, trees, houses, planters and benches, gutter, parked
cars, tufts and stones, cairns, village spur, crossing, pass-road terrain/banks/parapets/boulders,
step slopes, roundabout island); `showroom05b.ts` and `structure-study.ts` port GPT 05B
`study()` (plot or river, 95 trees, surface details, structures). Profiles carry `surfaceTint`
(GPT 05A class colour, e.g. `#616469`). Showroom objects set `ownGround` (the viewer hides its
plane) and viewer hints in `userData` (`rider` eye/target as GPT's camera, `focus` for orbit);
trees are kept off the orbit camera's line of sight. Graded studies are lifted so nothing sits
under the sky's far-terrain floor (−0.4 m).

**Road ensembles** need their own kind (`road-ensemble`): the generic ensemble generator builds
slots and scatter without an anchor, so a profile, a bridge or a wall would be drawn along its
own showroom line. `road-ensemble` builds `road:` on the ensemble's anchor and `structures:` on
slices of it (offset left/right; point structures at a fraction), then hands bands, scatter and
slots to the generic generator. Children that do not exist yet are skipped in the showroom.

**Level crossing.** GPT 05B's level crossing is served by the transit domain's
`assets/transit/level-crossing` (one type for both); `tests/roads.test.ts` counts it there.

## Rules

- `rules/roads.yaml`: GPT `assign()` in order — roundabout, pass road, trunk → main road,
  driveway / parking aisle, track grade (from `tracktype`, else from `surface`, else grade 3),
  sidewalk, path by SAC scale / bicycle, cycle lanes, old-town lane, class lookup — then TLM
  `objektart` fallbacks, default village road (GPT's default). GPT's manual hints are replaced:
  `pass` by elevation ≥ 1200 m and grade ≥ 6 %, `oldTown` by `urban: town-centre` and width ≤ 5 m.
  **Pedestrian ways are not modelled** (two rules before the sidewalk rule give `none`):
  `highway=footway` (sidewalks included), `pedestrian`, `steps` and `corridor`, and `path` /
  `bridleway` unless `bicycle=yes|designated`; footbridges (`bridge=yes`, viaduct, … but not
  boardwalk) stay modelled with their profiles below. Their meshes on the terrain caused most of
  the steps, kinks and buildings-in-way cases. The world paints the ones on the ground into the
  terrain instead (placements.json `groundWays`, docs/EXPLORER.md). The switch: `off: true` on
  those two rules (core/rules.ts) brings back the GPT profiles (sidewalk, hiking trail, old-town
  lane, pedestrian zone, footway, steps path, bridleway).
- `rules/road-surface.yaml`: OSM surface (+ smoothness for asphalt condition), track grade, TLM
  `belagsart`, aerial `surfaceGuess`, class defaults, default worn asphalt.
- `rules/road-structures.yaml`: tunnel / gallery / bridge type from `osm.tunnel`, `osm.bridge`,
  `osm.bridge:structure`, `tlm.kunstbaute`, railway, elevation, and the measured layout
  (`spanM`, `clearSpanM`, `footbridge`; docs/domains/infrastructure.md part 2); default concrete
  beam bridge. A mapped bridge (`bridge.ts`) draws the pipeline's layout: piers only on its
  supports, outside every opening, arches that clear their openings (else beam spans), abutments
  behind the deck ends, ramps at the raised ends of a footbridge.

Inputs used that `docs/DATA-INPUTS.md` does not list yet: `osm.junction`, `osm.service`,
`osm.footway`, `osm.sac_scale`, `osm.bicycle`, `osm.bridge:structure` (and in `applies:` notes
only: `osm.traffic_calming`, `osm.crossing:island`, `osm.bus_bay`, `osm.barrier`, `osm.covered`,
`osm.wall`). The pipeline should also fold `cycleway:left/right/both` into `osm.cycleway`.

**Alignment (world pipeline).** Before the world draws a road, `world/pipeline/alignment.py` refits
its OSM polyline per class (motorway, link, primary, secondary, tertiary, minor, lane, cycleway):
the vertex corners become curves no tighter than the class radius where the corridor around the
OSM line (and the buildings beside it) allows. Junction nodes stay fixed, and only the two arms
that run straight through a junction share a tangent, so real junction corners keep their angle.
Pedestrian ways are not aligned; they follow a moved vertex. Rules, limits and audit checks:
`docs/domains/infrastructure.md`, part 1.

## What the game needs (not solved here)

- **Junction clearance.** The Explorer trims each way at its junction mouth (world/junctions.ts;
  fillet radii by road class, not yet `junction.cornerRadiusM`); the game should take the same
  layout rather than Bergün's fixed `junctionClearance()`.
- **Grade separation.** Ways at different `osm.layer` / heights must not merge into one
  junction (Bergün ignores nodes more than 0.65 m apart in height). Profiles give
  `clearance.verticalM` (4.5 m roads, 4.0 m service) for the space a structure must leave.
- **Bridge deck heights.** The game keeps the road line's height across the bridge; the bridge
  needs the clearance below (`inputs.heightM`, from DEM minus road height) to size piers and
  arches. Profiles give a typical `clearance.deckThicknessM`; bridges `deck.thicknessM`.
- **Bridge type and span** from `rules/road-structures.yaml`; `maxSpanM` on each bridge is a hint
  for a rule on span length (needs a `lengthM` input).
- **Tunnels.** Only portals (one at every mapped tunnel mouth) and the first metres of bore; no
  tunnel interior or lighting run.
- **Point features** (crossings, give-way and stop lines, humps, islands, bus bays, level
  crossings, cattle grids) need a point-rule table; rule tables cannot yet say "nothing" as a
  default, so it is not written (see report).

## Simplified or not ported

- GPT's sky, weather and camera paths: viewer. Showroom houses, trees, rocks and terrain are
  GPT's primitives (showroom only); the game uses the vegetation and building domains.
- Central drainage channel of the old-town lane, meeting zone and pedestrian zone, cairns,
  stones and tufts along tracks: showroom scenery only, not profile fields yet.
- Ditch water strip of "Ditch and gutter": dropped (water domain).
- Rail portal track: a stand-in; the transit domain draws the rail profile.
- Steps handrails: one rail per side (GPT drew sloped rails per flight).
- Mapped steps (`highway=steps`) are not modelled in the world (pedestrian ways, see Rules);
  on a bridge, or with the switch off, they are a flat grey path (`profiles/road/steps-path`):
  treads along a mapped line over the terrain model did not meet the ground or the ways at their
  ends. The full flight stays in the showroom (`profiles/road/steps`).
- Roundabout: a mapped ring is drawn as a one-way profile; the island and splitter islands
  are showroom-only (island size should come from mapped data).
