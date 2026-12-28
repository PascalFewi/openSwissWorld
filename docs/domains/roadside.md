# Roadside and signs (GPT chapters 06 and 07)

Guard rails, posts, snow poles, fences, walls, gates, noise and snow protection; Swiss-style
traffic signs, place-name signs, wayfinding and traffic lights.

Source: `openHomeCycling-Chapters-01-10/06-Roadside/source` (`catalogue.json`: 23 roadside and
35 sign entries; geometry in `src/study.js`, faces in `src/sign.js`, assignment in
`src/assign.mjs`). The integrated Bergün barriers (`00-Bergun/.../world-scene.ts`) are pre-baked
vertex data with no design parameters, so there was nothing to port from them.

## What is where

| Folder | Kind | Count | What |
|---|---|---|---|
| `parts/roadside/` | `roadside-part` | 33 | Posts, pickets, details (solids) and rails (cross-sections swept along a line) |
| `assets/roadside/` | `barrier` | 17 | Linear: guard rails (steel, timber), concrete barrier, stone guard posts, pass parapet, five fences, Engadin slats, three walls, noise screen, snow fence, avalanche rack |
| `assets/roadside/` | `roadside-object` | 7 | Reflector post, snow pole, kilometre and hectometre stones, garden and field gates, barrier arm |
| `assets/signs/` | `sign` | 36 | All 35 GPT signs plus `generic-plate` (the rules' default) |
| `ensembles/roadside/` | `ensemble` | 8 | Point groups: village entry/exit, crossings (zebra, signalled), minor-road junction, tunnel approach, pass-summit signs, hiking junction |
| `ensembles/roadside/` | `roadside-edge` | 8 | Line groups: pass-road, mountain-road, rural-road, bridge, motorway and bare edges; pasture and garden boundaries |

Rules: `rules/roadside.yaml` (mapped barriers, then road edges), `rules/signs.yaml`.

Generators (`generators/roadside/`): `pieces.ts` (boxes, cylinders, beams, striped poles, shared
shades), `lines.ts` (offset, simplify, sweep, split), `part.ts`, `barrier.ts`, `object.ts`,
`faces.ts` (sign faces, ported from `sign.js`), `sign.ts`, `edge.ts`.

## Decisions

- **Barriers are data, not code per type.** A barrier lists rows of parts: `posts` repeated at a
  spacing (also pickets and slats, with random height), `rails` swept along the mapped line
  (W-beam, wires, tapes, wall bodies, coping, noise panels), `courses` of single stones for
  masonry, and a `far` strip for level 3. Parts are merged into the barrier's batch, so 100 m of
  fence is a few draw calls. Curves follow the mapped polyline; GPT's straight demo runs along z
  are gone.
- **Local frame of a barrier:** z along the line, x to its left; the traffic side is −x. Point
  objects and signs face −Z towards the traffic.
- **Levels of detail:** single stones and pickets give way to swept bodies or screens at level 2
  (`minLod`/`maxLod` per row); the line is simplified with distance; level 3 is one strip, or
  nothing for sparse things (stone posts, wire fences).
- **GPT's look is the baseline at level 0** (re-checked side by side against GPT's viewer).
  Ported from `study.js`: concrete barrier as 3 m blocks with a flared foot and differing shades
  (a continuous New-Jersey body from level 2); chain mesh as diagonal wires every 0.18 m
  (`lattice`, level 0; a see-through panel from level 1); barbs as small X crosses every 0.31 m;
  coping as single 1 m blocks (`posts` rows with `heightM`); noise screen as 12 stacked boards
  (3 concrete, 6 green, 3 pale timber); square timber posts and full-width marks for trail
  markers; dark reflectors on guard-rail posts; dimly lit red and amber lenses with black rims on
  traffic lights. Steel is light galvanised grey: metalness stays ≤ 0.25 (without an
  environment map, higher values render nearly black).
- **W-beam:** a true W section instead of GPT's two tilted strips, in GPT's colours.
- **Sign faces** glow (emissive 0.45 of the face texture, 768 px textures) so they read as bright
  as GPT's unlit faces.
- **Sign faces** are drawn on a canvas in the 100 × 100 unit space of `sign.js`, with the same
  colours and shapes, rewritten readably. Text is drawn with an aspect correction so letters are
  not stretched on wide panels (GPT's were). One texture per distinct face (design, values,
  aspect), cached per material kit; panel geometry (circle, triangle, octagon, diamond, arrow)
  matches the drawn outline, the plate has an aluminium back and edge. In Node there is no
  canvas: faces fall back to their main colour (`typeof document` guard), so tests and the pack
  build without a DOM.
- **No real names baked in:** names are runtime inputs (`{ input: osm.name, placeholder: … }`);
  the placeholders are GPT's fictional names (Tannwil, Seedorf, Sattelpass 2 170 m, Lindenweg,
  Alp/See/Pass …), a list of which the seed picks from (seed 1: GPT's). Pass altitude from
  `elevationM`, house numbers from `osm.addr:housenumber`, fingerpost destinations from
  `destinations.N.name/time` (time shown smaller beneath the name when given), cycle route
  numbers from `route.ref`. Wide panels widen their lettering (up to 1.6×) towards GPT's.
- **Showroom setting** (`showroom.ts`, viewer only, no anchor): GPT's test road, verges,
  delineators, trees and barns, reusing the environment domain's `dressing()`; barriers run
  straight beside the road, signs and stones face the rider, gates and the barrier arm stand
  across from the road; `preview: { slope: true }` adds GPT's grass slope (snow fence,
  avalanche rack), `preview: { wall: true }` the house wall behind a house number,
  `preview: { placement: side }` turns gates. The viewer gets `focus` and `rider` hints.
- **Traffic lights** are a `sign` (post, housing piece, three lens panels with the green lit),
  not a canvas face as in GPT.
- **Hiking fingers** are printed on both sides (GPT: front only) and, as in GPT, all face the road;
  seen from the front the viewer's right is −x of the sign frame.
- **Road edges** need a generator of their own (`roadside-edge`): the generic ensemble cannot
  hand its line to a child barrier, and its scatter is random by density, while delineators and
  snow poles stand at a regular spacing facing the traffic on each side. Offsets are measured
  from the road edge (`widthM / 2`), the anchor being the road centre line.
- **Rules** replace GPT's index lookups. Signs are placed where something changes (derived
  inputs `maxspeedChange`, `maxspeedZone`, `placeBoundary`, `junction`, `tunnelPortal`,
  `destinationSign`, `streetNameSign`, `trailMark`) or where a sign is mapped; a `maxspeed` value
  alone places nothing (tested). Unknown mapped signs get a neutral blue `generic-plate`, never a
  sign with a meaning. Road edges end in `bare-edge` (nothing generic in built-up areas, on
  tracks or without data).
- **Added (not designed by GPT):** `timber-guard-rail` (common on scenic mountain roads),
  `generic-plate`, all ensembles.

## Gaps and simplifications

- Terrain: bases stand on y = 0; projecting posts onto the terrain and breaking spans at
  driveways and crossings is the pipeline's job (GPT README). Gaps for gates are supported in
  `roadside-edge` (`gaps`).
- Snow fences and avalanche racks lean on flat ground; on real slopes they should follow the
  terrain normal.
- The derived sign inputs above are not yet in `docs/DATA-INPUTS.md`; the pipeline must provide
  them (documented in the `input:` block of `rules/signs.yaml`).
- `osm.unit: hm` for hectometre stones is GPT's convention, not an OSM tag.
- Sign faces: no real sign standard was copied; colours and symbols are original approximations
  in the Swiss manner. Swiss secondary-road place-name signs (white) are not separate types.
- `assets/structures/dry-stone-wall` (roads) and `assets/roadside/dry-stone-wall` both exist:
  the roads one is a structure (retaining), this one a field boundary barrier.
- Credits: designs by GPT chapter 06/07 v1.0 (see `origin` on every entry).
