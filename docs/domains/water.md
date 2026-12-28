# Water (GPT chapter 03)

Lakes, rivers, streams, shores, water structures, harbours and boats. Source: GPT's
`openHomeCycling-Chapters-01-10/03-Water` v1.0 (`catalogue.json` with 26 scenes,
`src/assign.mjs`, `src/surface.js`, `src/main.js`). Every ported entry has
`origin: { source: gpt-chapter-03, version: "1.0", entry: <GPT name> }`.

## What is where

| GPT scene | Type(s) |
|---|---|
| Large lake, Small lake, Mountain lake, Pond | `surfaces/water/lake`, `small-lake`, `mountain-lake`, `pond` |
| Wide river, Braided river | `surfaces/water/river`, `braided-river` + `ensembles/water/braided-river` + `assets/water/gravel-bar` |
| Stream, Mountain torrent | `surfaces/water/stream`, `mountain-torrent` + `ensembles/water/mountain-torrent` |
| Canal, Ditch | `surfaces/water/canal` + `ensembles/water/canal`, `surfaces/water/ditch` |
| Waterfall | `surfaces/water/waterfall` (sheet + plunge pool) + `ensembles/water/waterfall` |
| Gravel shore, Reed bed, Stone quay, Rocky shore, Beach | `ensembles/water/shore-gravel`, `shore-reed`, `shore-quay`, `shore-rock`, `shore-beach` |
| Dam, Weir, Geschiebesperre | `assets/water/dam`, `weir`, `check-dam` + `ensembles/water/check-dam-cascade` |
| Harbour | `ensembles/water/harbour`, `assets/water/harbour-breakwater`, `finger-pier` |
| Jetty, Boat slip | `assets/water/jetty`, `boat-slip` |
| Moored boats, Lake steamer, Ferry | `ensembles/water/moored-boats` + `assets/water/sailboat`, `lake-steamer`, `ferry` |
| Reservoir | `surfaces/water/reservoir` + `ensembles/water/reservoir-banks` |
| (new) | `surfaces/water/shallows`, `assets/water/rowing-boat`, `assets/water/quay-edge`, `ensembles/water/shore-grass` |
| (shore grounds) | `surfaces/water/shore-pebbles`, `river-gravel`, `drawdown-silt`, `drawdown-sand`, `quay-paving` (core kind `surface`) |

GPT's per-scene water (width, waves, flow, colour) is kept on the water surfaces as `widthM`,
`waves`, `flowMps`, `colour`. For structures and boats, whose GPT scene also had a water
section, those numbers are kept as showroom data under `preview.gptScene`.

## Kinds and generators (`generators/water/`)

| Kind | Generator | Notes |
|---|---|---|
| `water-surface` | `surface.ts` | forms `still` (area anchor), `flowing` (line anchor, centre line in flow direction), `falling` (point anchor at the foot) |
| `water-barrier` | `structures.ts` | `arch-dam`, `weir`, `check-dam`; line = crest, upstream on the left |
| `water-pier` | `structures.ts` | jetty and finger pier; line from the shore out |
| `water-quay` | `structures.ts` | `quay` (line = water edge, land on the left) and `breakwater` |
| `water-slipway` | `structures.ts` | line from the top of the ramp into the water |
| `boat` | `boats.ts` | `sailboat`, `rowing`, `paddle-steamer`, `ferry`; bow −Z, origin at the waterline |
| `gravel-bar` | `gravel-bar.ts` | stretched, squashed mound with cobbles; length along x |

Schemas: `schemas/{water-surface,water-barrier,water-pier,water-quay,water-slipway,boat,gravel-bar}.schema.json`.

**Height convention:** in the whole domain, y = 0 is the water level next to the object (the
upstream level for barriers). Quays and piers stand above it, boats float on it.

### Showroom studies (`study.ts`)

GPT showed every entry in a scene with water. The viewer passes `showroom: true` for the entry it
shows (never for children, never in the game); then the water generators add a study: the water
(surface type from `preview.water`, default lake / small lake) on GPT's gravel bank (+0.15 m),
a grass plot, a skirt to the sky's floor and seeded trees (none on the default camera side).
Surfaces use `preview.bank` (`gravel`, `sand`, `grass`) and `preview.reeds` (pond: GPT's
cattails with gaps and floating leaves). The study is left out of the framing box, so the camera
centres on the object. Weirs and check dams get the river above and the lower reach (at most
0.3 m down: the sky's showroom floor lies at −0.4 m). Ensembles carry their showroom water as
`preview.slots` (core: built only in the showroom), lifted 0.08 m above the viewer's ground plane.

**GPT's road scene (`shore-study.ts`, kind `water-study`, `assets/water/showroom-shore`):** a
port of GPT's `build()` in GPT's frame and numbers: the 6 m test road with verges and
delineators, a narrow bank strip from the verge down under the water (which starts 3 m from the
road edge; 1 m for walled shores, 9 m beach, 12 m reservoir), GPT's wobbling edges or a lens for
small waters, the far bank, trees on both sides, end walls, and per type the waterline stones,
torrent boulders, gravel bars, reeds and leaves, rock wall, quay and canal walls. It sets GPT's
Rider view (2.5 m up on the road edge, turned 45° to the water) and Raised view (18 m up behind
the road) as `userData.rider` / `userData.orbit`, with GPT's 57° lens (`fov`, honoured by the
viewer; for GPT's wider canvas the raised eye sits 25 % further back and the rider has a 72° lens). A weir stands `dropM` above
GPT's single water level, as GPT's crest did. The canal's quay rows have no railings (GPT's canal
had none); the reed and reservoir scenes leave GPT's own reeds / stones out where the ensemble
brings its own. `inGptScene()` puts structures and vessels where GPT had them: dam across the lake
11 m ahead, weir across the river beside the rider, jetty and slipway from the edge, steamer
and ferry 21 m out parallel to the road. Water types use it through `preview.scene` (inputs; their own water is then
built on GPT's outline). Ensembles use one preview slot (`follow: true` on line ensembles, the
waterfall at a point) with their GPT inputs (width, `look` colours, extras), `preview.landM` (core:
the ensemble is shown only up to the road), `preview.ownGround`; the reservoir also `liftM: 3.2`.
Showroom-only `preview.hide` (asset ids left out of slots and scatters; the quay shore hides its
rowing boats, lamps and benches) and `preview.childInputs` (inputs for the ensemble's own slots;
the harbour's quay without railing) keep the preview as GPT's without changing game content.

The waterfall ensemble stands in GPT's scene with the fall facing the road; its fall is GPT's
`foam()` sheet (one plane, fBm streaks 26 across and 3 down scrolling at 2.7/s, alpha from the
noise) with 104 foam blocks at its foot. The torrent ensemble scatters bare grey
`assets/water/bare-boulder` (GPT's rocks; also on the reservoir banks) and the torrent's foam is GPT's average (0.45). The arch dam (GPT's block wall: 1.9 m blocks in three
shades, darker concrete, a joint rib per block, crest slab, downstream railing, machine house;
in the showroom the arch bows towards the rider as GPT's did, elsewhere upstream) stands in one water across the wall with
an orbit hint across the outflow.

### The water shader (`shader.ts`)

Ported from `surface.js`, but it stays a `MeshStandardMaterial` so the viewer's and the game's sun,
ambient light and fog apply. It adds: GPT's two-sine vertex swell (damped at the bank), two
moving noise ripple layers tilting the normal, flow drift along the flow coordinate (so rivers
follow their bends and falls fall), depth tint bed → shallow turquoise → body colour by distance
from the bank, foam from flow, `foam` and a bank lip, GPT's planar reflection (mirror image
displaced by the ripples, Fresnel blend) and GPT's sun glint. `clarity` (0–1, default 0.35,
mountain lake 1) shows a pebbled bed through the shallows and weakens the mirror there (GPT's
"clear shallows"; GPT itself had only the bed tint).

**Reflections (`reflection.ts`):** as GPT, a second render of the scene from a camera mirrored at
the water level. Self-contained: a reflecting mesh registers its level with the scene it is drawn
in and chains `scene.onBeforeRender`, which draws one half-resolution (≤ 1024 px) image per level,
camera and frame, with a clipping plane at the water (an oblique near plane skews the far plane
and cuts the mountains; clipping inside a mesh's `onBeforeRender` leaks into the frame). LOD 0–1
only; at most 4 levels; far levels and sheets fall back to `skyColour`. Cost: one extra scene
render per visible water level — profile before using it on a full route (GPT's note too).
Geometry supplies `waterBank` (metres to the bank) and `waterFlow` (across, along). Animation:
`Built.update(seconds)`; the same function is also stored in `object.userData.update`.

Lake outlines are cut into a grid (cells clipped to the outline) so waves and depth tint have
vertices inside; rivers are strips across the centre line. The vertex swell is switched off on
meshes whose spacing is too coarse to carry it (> 2.6 m), to avoid aliasing.

## Rules

- `rules/water.yaml` (`domain: water-body`): every rule yields `{ surface, ensemble? }`.
  Order as in GPT: reservoir, pond, waterfall, waterways (braided river, river, steep stream →
  torrent at `gradePct ≥ 6`, stream, canal, ditch/drain), river areas, TLM `Fliessgewaesser`,
  then standing water by size and height (< 2500 m² pond, ≥ 1500 m mountain lake,
  ≥ 500 000 m² large lake); default small lake (GPT's default for known lakes).
- `rules/water-shore.yaml` (`domain: water-shore`): reservoir → drawdown banks, then `shore`
  (gravel, reedbed, quay, rock, beach, grass), then OSM fallbacks (man_made=quay,
  wetland=reedbed, natural=beach/bare_rock/cliff/shingle); default grass bank.
- `rules/water-structure.yaml` (`domain: water-structure`): waterway=dam/weir/check_dam,
  leisure=marina or harbour=yes → harbour ensemble, man_made=pier/quay/breakwater/groyne,
  leisure=slipway, route=ferry (car ferry with motor_vehicle=yes, else the steamer);
  default a jetty.

GPT's `tlm.kind` (a catalogue name passed in by the importer) is dropped: rules read only the
fields in `docs/DATA-INPUTS.md`. `osm.harbour`, `osm.route`, `osm.motor_vehicle` are plain OSM
tags read through `osm.*`.

## What the game / pipeline must feed

- **Shore lines:** the waterline as a line **with land on the left and water on the right**:
  lake outlines clockwise seen from above (negative `ringArea`), river banks with the water to
  their right. Pass the water body's tags (`osm.water`) and `shore` with each shore line. Land
  bands are at positive offsets, shallows at negative ones.
- **Waterways:** centre lines drawn in the direction of flow (OSM waterways already are), with
  `widthM` when known; the mapped width wins over the type's `widthM`.
- **Lakes:** outlines as area anchors at the water level; very large lakes (> ~1 km) should be
  tiled by the pipeline (the grid grows coarser beyond 9 000 cells at level 0).
- **Reservoirs:** draw the water `drawdownM` (2.9 m) below the mapped outline.
- **Waterfalls:** a point at the foot of the fall with `heading` (the fall faces −Z rotated by
  it). Height is not in the data; the type's `heightM` (10 m) is used.
- **Barriers:** crest line with the upstream side on its left; weirs and check dams sit at the
  upstream level and spill down `dropM`.
- **Animation:** call `update(seconds)` on built water surfaces, weirs and check dams, or
  `object.userData.update` on objects that came out of an ensemble.

## Decisions

- One water kind with three forms rather than a kind per water type: all GPT water types differ
  only in parameters.
- Shores are generic ensembles (bands + scatter + slots); no new generator was needed.
- Shallows are an animated surface type. Shore ensembles no longer draw a flat shallows band:
  it covered the lake's own shallow tint (GPT drew shallows in the water shader only).
- River-bed ensembles (`braided-river`, `mountain-torrent`, `canal`, `check-dam-cascade`) show
  their water as a showroom-only `preview.slots` water (following the line); in the game the water comes from `rules/water.yaml`.
- Boat bows point to −Z (GPT's to +Z); no names, logos or operator liveries on any vessel.
- Geschiebesperre is `assets/water/check-dam` (one barrier, OSM waterway=check_dam); GPT's
  stepped series is the `check-dam-cascade` ensemble.

## Simplified or not ported

- **Reflections:** ported (see above). A level first seen in a frame gets its image from the
  next frame on.
- **Showroom scene code** (terrain, sky dome, weather, camera, road, trees per scene) dropped.
- **Pond floating leaves** not ported (would be an aquatic plant asset in vegetation).
- **Waterfall rock face:** ported into the type (`rockFace`: GPT's 260 rocks, fewer at far levels).
- **Reservoir showroom:** shown lifted 3.2 m (`preview.liftM`) above the sky's showroom floor.
- **Ensemble content beyond the road** (trees, land bands) is not shown in the showroom
  (`preview.landM`), as GPT's scenes had none there.
- **Cascades step down** in reality; as in GPT the water stays at one level.
- **Quay walls in ensembles** are rows of 10 m `quay-edge` segments placed by fraction of the
  line: seamless on ~80 m lines only. Real quays should map `man_made=quay` to
  `assets/water/quay-edge` on the mapped line (it then follows the line exactly).
- **Ensemble offsets** for river beds and canals assume GPT's widths (55 m, 9 m, 12 m).
- **Lake steamer proportions** are GPT's (31 m); real Swiss paddle steamers are 60–70 m long.
- GPT's `froth` per-vertex patterns (torrent stripes, foam near weirs) became the `foam` value
  and foam blobs at falls and weirs.

## Core changes that would help

1. Ensemble scatter/slots: an option to pass the ensemble's own anchor (or a sub-line at an
   offset) to line-kind children, and a `repeat` row (one asset every N m along the line,
   `yaw: along`), so quay walls and canal banks follow any length exactly.
2. Ensemble offsets relative to the data's `widthM` (e.g. `from: "width/2"`), so river-bed
   ensembles fit any river width.
3. Ensembles should keep their children's `update` and `dispose` (today only `.object` is kept;
   water surfaces work around it with `object.userData.update`, and their non-cached water
   materials are not disposed when built inside an ensemble).
4. Scatter `yaw` relative to the line (like slots), so scattered benches or boats can face the
   water.
5. Done: `BuildOptions.showroom` / `ctx.showroom` (viewer only) and ensemble `preview.slots`
   plus slot `inputs` (used for the showroom water).
