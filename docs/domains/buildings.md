# Buildings domain

Ported from GPT chapter 08 (catalogue v3.11, 84 entries) and extended with the TYPES §8 types it did
not design. Two generators share the `building` kind:

- **Showroom / preview envelope: GPT's own model, ported faithfully** (`generators/buildings/gpt/`).
  GPT's hand-designed per-family model (`src/model.ts`, palette sampler, flower boxes, entrance
  frames) runs unchanged on GPT's record of the type, so every GPT type looks like GPT's at LOD 0–2
  (GPT's near, mid and far meshes); LOD 3 is a box with its roof in the same colours. Only the
  interfaces changed: records come from `gpt/data.ts` by `origin.entry` (form by `origin.note`,
  or a YAML `gpt:` block with `entry`, `form` and `set` overrides for our own types), UVs are in
  metres for our material kit, GPT texture layers map to our library, the model is turned to face −z.
  Object seed 1 is GPT's reference (variation 01, colours 01); other seeds pick a variation and a
  palette slot independently.
- **Measured footprints** (an `anchor: building`): GPT's model fitted to the plan
  (`gpt/fit.ts`). The footprint's oriented bounding rectangle gives the frame; the largest
  rectangle inside the plan gets the model (walls exactly that size, via `gptModel(..., fit)`), and
  when it covers less than 85 % a second rectangle becomes a wing (L, T and stepped plans, ≥ 80 %
  together). Houses take the floor count nearest to the measured eave and are scaled to it exactly;
  civic and farm types take it as their eave height; the rise follows the ridge, a flat measured roof
  makes a pitched house roof flat, hip/half-hip/mansard follow `anchor.roof`. The measured ridge
  decides which side is the gable; the street bearing decides the front and turns a gable type into a
  long one (and back) when the street runs along the ridge. Bespoke layouts (industry redesigns,
  castles) are squeezed into the rectangle; anything taller than the ridge + 1.6 m (towers, plant) is
  scaled down. The fit must pass a measured quality gate (`FIT_LIMITS` in `gpt/fit.ts`, the same
  everywhere): coverage ≥ 85 % (≥ 95 % for attached buildings without listed `partyWalls`); listed
  party walls met by a fitted wall (≤ 10 % of their length further than 0.5 m away), at most 35 %
  of the perimeter shared (mid-row and block buildings), and for attached buildings or buildings
  with a shop or café the street-facing edges met the same way; bespoke layouts squeezed less than
  to 85 %. Landmarks (church, chapel, tower, castle, station, lift kit tags) only need 80 %
  coverage and may be squeezed. Plans that fail keep the measured shell: the shell-fitting generator described below,
  in GPT's colours for the same seed, with GPT's roof cover moved half-way (at most ±0.12) to the
  lightness of the measured aerial roof colour (`roofColour`). Its hue is not used: aerial roof
  colours are washed out (median saturation 0.05) and the saturated ones are often moss or dust. `userData.fit` records the result (`method: 'shell'` with `reason`
  shape, coverage, party-gap, front-gap, shared or squeeze). Showroom check:
  `assets/buildings/generic/measured-study` (kind `building-study`, `generators/buildings/study.ts`)
  builds seven types on turned, L-shaped, long, hip, flat and irregular plans with the footprints
  drawn in red.
- **Showroom framing**: in the showroom only, a GPT building is turned to face +z (towards the
  reference sky's south-west sun, as GPT's study is lit) and carries `userData.orbit` / `rider`
  hints that frame it like GPT's default camera (yaw 0.55, pitch 0.245, every vertex in view). The
  game never sets `showroom`, so placed buildings keep the −Z front. The viewer also got GPT's small
  sky environment (irradiance and reflections at 0.24), which gives slate and metal roofs GPT's cool
  tone.

Changes on top of GPT, requested in review:
- Shingle walls (Appenzell, Toggenburg) use `materials/timber/shingles-scalloped` (fish-scale
  Schindelschirm, `tools/materials/shingles.ts`); shingle roofs use it too.
- Log walls use `materials/timber/logs` (horizontal Blockbau courses, `tools/materials/logs.ts`)
  instead of GPT's timber layer plus painted seams. Timber walls default to horizontal logs; vertical
  boards (`materials/timber/planks`) remain only for barns, hay barns, sheds, the sawmill, boathouse,
  garden house, lookout tower, station and Ründi/Heimatstil/farmhouse board gables.
- GPT's brick shader is `materials/wall/brick` (`tools/materials/brick.ts`).
- Terraced houses: each of the four homes gets its own facade shade (GPT already has separate
  doors, canopies and fire walls over the roof).
- Redesigned from scratch (`gpt/industry.ts`, drawn with GPT's helpers): old brick works,
  rock bunker (grass-covered mound with a concrete portal), both cable-car stations (open track
  portal with bull wheel, ropes and a parked cabin), multi-storey car park, petrol station. Cars,
  cabins and people are catalogue assets placed with the model (LOD 0–1).
- Our own types reuse GPT models through `gpt:` blocks: Simmental chalet (Oberland, painted and
  carved), office building 1900–1960 (Gründerzeit block, flat roof), shopping centre (supermarket,
  larger).

## What is here

| Folder | Types | Notes |
|---|---|---|
| `assets/buildings/generic/` | 1 + 7 abstract | `base`, `base-timber`, `base-farm`, `base-urban`, `base-modern`, `base-public`, `base-industry`; `fallback` |
| `assets/buildings/engadin/` | 2 | Engadin house, old Engadin house (both GPT variants) |
| `assets/buildings/grisons/` | 2 | Grisons stone house, Walser house |
| `assets/buildings/valais/` | 2 | Valais timber house, raccard (raised on posts and rat stones) |
| `assets/buildings/oberland/` | 2 | Oberland chalet, **Simmental chalet** (new) |
| `assets/buildings/plateau/` | 3 | Emmental farmhouse, Ründi farmhouse, Riegelhaus |
| `assets/buildings/central/` | 1 | Central Swiss house |
| `assets/buildings/appenzell/` | 2 | Appenzell house, Toggenburg house |
| `assets/buildings/jura/` | 1 | Jura farmhouse |
| `assets/buildings/lemanic/` | 3 | Vaud stone farmhouse, winegrower house, Lake Geneva house |
| `assets/buildings/ticino/` | 2 | Rustico, Ticino village house |
| `assets/buildings/basel/` | 2 | Basel timber-frame house, Basel townhouse (both GPT examples) |
| `assets/buildings/oldtown/` | 3 | row house, arcade house, oriel (Erker) house |
| `assets/buildings/city/` | 16 | Gründerzeit block, villas, detached houses by era, terraces, blocks, high-rise, holiday flats, shops, offices, **office-old** and **shopping-centre** (new) |
| `assets/buildings/agriculture/` | 13 | farmhouse with barn, timber barn, field hay barn, Maiensäss, alp hut, Spycher, loose-housing stable, tower and bunker silo, greenhouse, polytunnel, cheese dairy, machine shed |
| `assets/buildings/public/` | 35 | churches (4 forms), bell towers (4 forms), chapels, monastery, hotels, inn, huts, stations (rural/town/city/mountain), civic, school, sport, hospital, fire station, castles (3 forms), museum, lookout |
| `assets/buildings/industry/` | 19 | halls, factory, warehouse, workshop, petrol station, power station and substation, reservoir, sawmill, parking garage, bunkers (2 facades), garage, carport, garden house, tool shed, boathouse, cable-car stations |
| `parts/building/` | 64 | windows, shutters, doors and gates, balconies and galleries, chimneys, dormers, roof windows, snow guards, gutters, bands, quoins, timber framing, log corners, crenellation, arcade, loggia, oriel, external stair, canopies, flower box, woodpile, clock, towers |
| `ensembles/village/` | 7 | village square, farm cluster, old-town frontage, Engadin village street, Maiensäss group, Ticino village core, church precinct |

GPT entries with several `forms` became one type per form (church: reformed/catholic/baroque/modern,
bell tower: spire/onion/saddle/campanile, castle: castle/ruin/fortified tower, …); the later forms
`extends` the first. `origin.entry` names the GPT entry, `origin.note` the form. GPT `region`
text is kept as `regionLabel`; `region` lists our region slugs. GPT colours are kept as
`referenceColours` (used only when a palette is missing).

## Kinds and generators

- `building` (`schemas/building.schema.json`, `generators/buildings/building.ts`): anchor
  `building`. Without an anchor it builds the `preview:` envelope (showroom).
- `building-part` (`schemas/building-part.schema.json`, `generators/buildings/part.ts`): each part
  on a sample wall or roof patch. Building types reference parts by ID and may override any part
  field in place (`{ part: parts/building/window-sash, widthM: 1.2 }`).

Modules in `generators/buildings/`: `spec.ts` (reads an entry with defaults), `shell.ts` (shell from
anchor or preview, wall segments and their roles), `roof-model.ts` (roof as a height field),
`layout.ts` (openings per wall), `walls.ts`, `roof.ts`, `kit.ts`, `finish.ts` (colours and
materials), `parts/*` (one function per element), `mesh.ts` / `polygon.ts` (helpers).

## Measured meshes (the Explorer's default)

In the Explorer every measured building is, by default, its literal swissBUILDINGS3D mesh dressed
by the same rules and parts as the generated buildings (`generators/buildings/literal.ts`,
`literal-faces.ts`, `literal-functions.ts`). The mesh comes with the area package
(`world/pipeline/literal.py`: `meshes.bin`, `meshes.json`, `ground.bin`, git-ignored data like the
rest of `world/out`); what a building serves is linked by `world/place.ts` (`world/literal-links.ts`,
`links.json`). A building without a mesh (or a mesh the builder cannot use) is built as the
generated building below; `#buildings=generated` shows the generated buildings everywhere.

- **Walls** are the measured faces, grouped into planes and split where a plane has gaps; each
  becomes a wall with its own top and bottom line, role (front, party wall …) and the type's
  facade layout. Walls on a roof or high above the base keep their measured bottom.
- **Openings** stay below the measured top line and at least `SILL_M` (1 m) above the terrain
  along the wall; doors, gates and shop fronts stand at ground level (lifted a little, or dropped).
- **Roofs** are the measured planes in the type's cover; the mesh's own overhang (undersides) is the
  soffit, otherwise the eave is pushed out by the type's overhang.
- **Stages** (`inputs.literalStage`): `exact` draws the measured triangles once each; `texture`
  the exact faces with the openings as flat regions; `3d` (the Explorer's default) cuts the
  openings into the measured faces (reveals, recessed glass, sills, shutters, flower boxes,
  balconies where the face carries them; 3D parts within 30 m, flat stand-ins to 60 m) and adds
  the functions:
  - aerialway station: an open, dark hall mouth where both rope lanes fit through the wall facing
    the line (bull wheel, deck, rails, ropes and a waiting carrier inside, a hood under a low
    eave), else an outdoor rope deck with the wheel on posts; the lift ends its ropes there and a
    cable system gets a station tower outside (`generators/transit/lift.ts`, `endWallM`);
  - railway station: a platform canopy on the wall facing the track;
  - measured tower: belfry openings and a clock, no second kit tower;
  - shop POIs on a facade: a shop window in that bay; barns and gated types: a large gate.
- The rules read only the building's own inputs and mesh: nothing depends on a place.
- **Checks**: `node scripts/building-gaps.ts <out.json> <area> …` measures the open edges the
  dressing adds beyond the mesh's own (`addedM`, stage 3 by default); `tests/literal.test.ts`,
  `tests/literal-links.test.ts`.

## Fitting the real shell

Input: `ctx.anchor = { type: building, footprint, eaveM, ridgeM, roof?, ridgeAngle? }` plus the rule
inputs (`floors`, `roofMaterial`, `roofColour`, `attached`, optional `partyWalls`, `frontBearingDeg`).

1. **Footprint**: cleaned (duplicates, collinear points), any polygon. Every edge becomes a wall
   segment with its own frame, length and role (front, back, side, gable, eave, party).
2. **Roof**: the measured roof type always wins over the type's showroom shape. The roof is a
   height field over the footprint: a set of planes in the ridge frame (gable, hip, half-hip,
   mansard, shed; strips for twin, barrel, sawtooth) taking the lowest at each point, between
   `eaveM` and `ridgeM`. Roof surfaces are the footprint offset by the overhang and clipped per
   plane; wall tops follow the same height field, so gables close exactly.
3. **Storeys**: from `floors` when given, else from `eaveM` / storey height (scaled 0.75–1.6×).
4. **Openings**: per wall segment, bays of about `bayM`, with edge margins (more at reflex
   corners), a clearance below the roof line, never straddling a material change or the barn
   part. Short segments get fewer or no openings. The front gets the door (and shop/arcade/garage
   ground floor); party walls stay blank.
5. **Kit**: balconies and galleries only on segments long enough, shortened under gables and kept
   clear of reflex corners; chimneys and dormers inside the roof; `previewOnly` kit (church towers,
   petrol forecourt, turrets) is skipped on measured shells, because in the data those are
   separate shells.
6. **Colours** come from the object seed only (`seedFor(seed, 'finish/<role>')`); layout and kit
   use other salts. The same building keeps its colours across LODs and shell corrections.

Limits: one roof per footprint. A complex roof (L-, T-shapes with two ridges) is approximated by
one roof oriented by `ridgeAngle` over the whole outline; it stays inside the shell but its ridge
line differs from reality. A shell without a roof type gets the type's showroom shape. Curved walls are polylines. The
shell is assumed to stand on flat ground at its lowest point (the plinth hides small slopes).
Tower tops (spire, onion, …) are used when the type is a tower and the footprint is at most
120 m².

## Levels of detail

| LOD | Content | Typical house (Engadin house, preview) |
|---|---|---|
| 0 | window holes with reveals and recessed panes, shutters, sills, flower boxes, ornament, balconies, chimneys, gutters | ≈ 4 200 |
| 1 | flat trims instead of holes, simpler balconies, no small pieces | ≈ 1 500 |
| 2 | walls and roof, flat window trims on a few cells, no kit | ≈ 110 |
| 3 | box and roof | ≈ 14 |

The table is the measured-shell generator. The showroom (GPT model) is heavier, as GPT designed it:
ordinary houses 5 000–15 000 triangles at LOD 0 (Emmental farmhouse variations up to 27 000), 2 500–8 000
at LOD 1, 400–3 000 at LOD 2, 12–18 at LOD 3; hotels, high-rises and offices up to 32 000 at LOD 0.
Every part is at most 500 triangles at LOD 0. Tests check non-increasing counts and the house budget
(30 000 / 10 000 / 3 000 / 80).

## Rules

`rules/buildings.yaml`: explicit OSM tags first (towers, castles, sacred buildings, stations,
utilities, shops), then GWR use × region × year (× floors, footprint, roof form, roof material,
urban class, elevation), ending in `assets/buildings/generic/fallback`. Every type is reachable;
`tests/buildings.test.ts` builds one example input per rule and checks that.

## Decisions

- The showroom uses GPT's per-family model as it is (quality first); measured shells use one
  data-driven generator. Both read the same YAML entry.
- Abstract bases carry the families (timber, farm, urban, modern, public, industry); `false`
  removes an inherited layer or reference (`shutter: false`, `upper: false`).
- Shingle roofs use `materials/timber/shingles-scalloped`; glass and film roofs use plain colours.
- Regional trims were not added: no new trim images came with the port; parts use
  `materials/trims/generic/*`.
- Arched windows and doors (shell parts and GPT's `arch()`): glass, fan and stone ring follow the
  round head; bars sit 5 mm clear of the pane. GPT's station and church arches are complete; under
  the station canopy their heads are hidden only when the camera rises above the canopy.
- Glass (GPT layers 17/18) uses a port of GPT's glass shader (sky gradient on `vUv * 0.5`,
  roughness 0.22, double-sided); surface textures repeat every 2 m as in GPT (timber 1.62 m), except
  shingles, logs and trims, which keep their own scale.
- The shell fallback (plans that fail the fit gate above) takes GPT's look for the same
  seed: roof colour by cover (lightness from the measured roof colour on measured shells), frames #f5ebd5, dark #473428, metal #4d4b45 and GPT glass.
  `measured-study` shows two of them (village-inn pentagon, curved Gründerzeit corner block).
- Coplanar faces in GPT's model were separated by a few millimetres (all marked `OSW` in
  `gpt/model.ts`: panel backings, hay gable boards, canopy and deck slabs, arch bars, clock ticks,
  barge boards, glazing bars, gate ribs, sills, shutters, casings, terraced sections, hinges, carved
  bands). `node scripts/zfight-check.ts assets/buildings` and `ensembles` report nothing above
  0.02 m² except `measured-study` (see Gaps).
- In the showroom, shopfronts (`generators/props/shopfront.ts`) stand on a plaster wall with a stone
  plinth; the shop POIs preview that wall (`inputs: { wallOnly: true }`) so nothing floats.

## Gaps

- No regional trim textures (sgraffito, painted Engadin windows are geometry and plain colour).
- No interiors, no lit windows at night, no shop names or signs with text.
- Multi-roof shells (one ridge per wing) need roof faces from the data; see below.
- GPT kit tags without a counterpart (`heritage`, `vent` detail) are approximated.
- Fitted wings are clipped against each other's volumes (clean valleys, no walls or roofs inside
  another piece; only the main piece carries the door, props and chimney), but there is no valley
  flashing.
- Valais stone-slab roofs (GPT colour #77746e) render lighter than in GPT's viewer. Texture, colour,
  material, UV repeat and sun are the same; GPT's darker blue-grey comes from shadow acne on its
  inward-wound gable polygon under GPT's tight shadow camera (far 115 m, bias −1.6e-4). Applying
  GPT's shadow settings in our stage reproduces it (64,69,73 vs GPT 60,65,71); we do not copy the
  artefact.
- `measured-study` keeps 0.8 m² of coplanar faces (industrial-hall slats against their frame,
  Oberland plinth, inn shell): chance coincidences of the fitted dimensions, down from 424 m².

## What the world pipeline must supply

- The shell as `anchor: building` (footprint CCW from above, `eaveM`, `ridgeM`, `roof`,
  `ridgeAngle` from the main roof face orientation).
- Rule inputs per building (docs/DATA-INPUTS.md § Buildings), plus where known: `partyWalls`
  (indices of footprint edges shared with neighbours) and `frontBearingDeg` (bearing of the street
  the entrance faces). Without them the front is chosen from the type and the longest/southern wall.
- Better results would come from roof faces per wing (`roofParts`), which the anchor type does not
  carry yet.
