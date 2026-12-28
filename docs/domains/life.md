# Life domain: animals, utilities, road vehicles, rider and bike

Designed here (not ported): no outside delivery covered this domain. Style follows the shared
art direction (`docs/DESIGN-SPEC.md`): rule-based, low-poly, a few draw calls per object, calm
muted colours, gentle motion only, no brands, logos, liveries or baked text. Origin of every
entry: `{ source: openswissworld, version: "0.1" }`.

## What is here

| Folder | Types | Notes |
|---|---|---|
| `assets/animals/` | 16 | cow (mixed coats) + brown Swiss, black-and-white, red-and-white, Hérens; goat; sheep + Valais black-nosed; horse; marmot; ibex; chamois; chicken; crow; alpine chough; circling raptor |
| `assets/utilities/` | 26 | pylons (two-level, barrel, sub-transmission), poles (timber, concrete, with transformer, telephone), five power-line types, transformer kiosk, ski-lift hut, border booth, water intake, antenna mast and monopole, radio tower, wind turbine, two solar fields, penstock, snow cannon and lance, recycling station |
| `assets/vehicles/` | 18 | five car bodies + `car-parked` (seeded pick), delivery van, mountain bus, city bus, tractor, farm trailer, loader wagon, mountain transporter, motor mower, pedestrian, hiker, other cyclist, commuter on an e-bike |
| `assets/rider/` | 4 + 5 | riders: road (the player, `road-cyclist`), gravel, mountain, city; `bike/`: road, gravel, mountain, city, e-bike |
| `ensembles/utilities/` | 21 | herds (5 cow breeds + alp), goats on rocks, two sheep flocks, marmot colony, ibex, chamois, horse paddock, chickens, birds overhead, parked-car row (line) and lot (area), tractor at a field gate, transformer at the village edge, border crossing, power line over a pasture |

All shared IDs of `docs/SHARED-IDS.md` exist: `assets/animals/{cow,goat,sheep}`,
`assets/utilities/{power-pole-wood,pylon-high-voltage}`,
`assets/vehicles/{tractor,car-parked,mountain-bus}`, `assets/rider/road-cyclist`.

## Kinds and generators (`generators/life/`)

| Kind | File | What |
|---|---|---|
| `animal` | `animal.ts` | Quadruped: lofted body, neck and head (elliptic rings), rod legs, horns by type (`short`, `curved-back`, `ridged`, `hook`, `spiral`), ears, tail, beard, mane, udder, bell. Coats are lists; one is picked by seed. Patches: seeded 3D noise sorts body faces into base and patch materials (no textures). Poses by seed weight: grazing (the neck is lowered until the muzzle reaches the grass), standing, lying, upright (marmot sentinel). |
| `bird` | `bird.ts` | `circling` (origin = circle centre; soars, banks, rare wing beats) or `ground` (pecks). |
| `power-support` | `power.ts` | Lattice pylon (legs with a waist, X bracing, truss arms, peaks, suspension strings) or timber/concrete pole (cross-arm, braces, pin insulators, optional transformer). `attachPoints(entry)` gives the wire points from the same parameters. |
| `power-line` | `power.ts` | Line anchor: supports every `spanM` (count rounded to fit the line), turned square to it, wires sagging as parabolas (`sagRatio`), bundles per phase, earth wires. Supports are built with `ctx.build`. |
| `tower-mast` | `structures.ts` | Lattice, tube or concrete shaft; platforms, panel antennas in three sectors, dishes, banded spike. |
| `wind-turbine` | `structures.ts` | Tower, nacelle, hub, blades; the rotor turns at `rpm`. |
| `solar-field` | `structures.ts` | Area anchor: rows clipped to the polygon, tables on posts facing south. |
| `penstock` | `structures.ts` | Line anchor: pipe on saddles, anchor blocks at ends and bends. |
| `utility-building` | `structures.ts` | Footprint, flat/mono/gable roof, doors, windows, vents on named faces; optional canopy, barrier boom, intake grate. Walls and roofs use library materials. |
| `waste-containers` | `structures.ts` | A row of igloo bottle banks, skips, columns and bins on a pad. |
| `snow-cannon` | `structures.ts` | Fan gun (wheeled or on a tower) or lance; aim by seed. |
| `road-vehicle` | `vehicle.ts` | `car`/`van`/`bus` from a side profile (hood, screen, roof, rear as shares of the length, belt line) extruded to the width, cabin, glass panes (full, cab, band), wheels, lamps; `tractor`, `transporter`, `trailer`, `loader-wagon`, `mower` from boxes and rods. `pick: [ids]` builds one listed type by seed. |
| `bike` | `bike.ts` | Frame from stack, reach, head and seat angles, chain stays, BB drop, rake (the fork length is solved so the front axle sits at wheel height); drop/flat/riser/swept bars; suspension fork; fenders, rack, chain guard, kickstand, lights, battery, motor. Exposes a rig (`rigOf`): saddle, cranks, pedals, wheels, grips. |
| `rider` | `rider.ts` | Body on a referenced bike. Saddle height from the leg length; the torso leans until the arms reach the grips (any bike, any body height); legs follow the pedals by two-bone IK with a little ankling. |
| `figure` | `rider.ts` | Pedestrians and hikers standing or walking (in place), and other cyclists (the rider code at one level coarser). |

`kit.ts` (parameters, colours, rods, lofts, cards, noise) and `body.ts` (proportions from the
stature, kit colours, segment meshes between joints, IK, baking) are shared.

## Design decisions

- **One parametric generator per kind of thing**: every species is the same `animal` code with
  different numbers; breeds `extends` the cow and change only `coats` (and size for Hérens).
- **Coats without textures.** Patches are a face split by seeded noise into two shared plain
  materials; at LOD 2+ the coat turns into the blended colour so nothing flickers.
- **Calm animation, only near.** `update(seconds)` exists at LOD 0 for animals (head nods while
  grazing, slow look-around, tail swish), always for the circling raptor and the turbine rotor,
  at LOD 0–1 for riders. Everything depends only on the seed (phases) and the time.
  The rider's upper body is still while pedalling: no rocking, as the spec asks for comfort.
- **The rider fits any bike.** Saddle height = 0.845 × inseam (0.47 × stature); lean is
  searched so shoulder-to-wrist ≈ 0.9 × arm length. Measured: road 39° back angle, gravel 43°,
  MTB 54°, city 75°; knee angle 62–140° round the crank.
- **Characters later.** Body height and build, skin, hair, every kit colour, sleeves, leg cover,
  helmet style and colour, headwear, backpack and poles are parameters; a character type will
  set these (and could add extras) without new code.
- **Herds are ensembles.** Rules return an ensemble per pasture polygon (`count` + `spacing`),
  so density does not depend on the polygon's shape, and herd size stays plausible.
- **Supports and wires agree** because both read `attachPoints(entry)`.
- **Bus colours**: a plain generic yellow with a grey band for mountain routes, no horn emblem or
  text; city buses in plain generic colours.

## Triangles (seed 1234, LOD 0 / 1 / 2 / 3)

| Type | Triangles |
|---|---|
| cow | 932 / 200 / 28 / 12 |
| goat · sheep · horse · marmot | 780 · 664 · 676 · 664 at LOD 0; ≤ 184 at LOD 1; 28; 12 |
| car-parked | 556 / 172 / 24 / 12 |
| mountain bus | 604 / 184 / 24 / 12 |
| tractor | 628 / 176 / 24 / 12 |
| road bike | 2932 / 1168 / 250 / 28 |
| road-cyclist (rider + bike) | 3944 / 1658 / 428 / 146 |
| pylon-high-voltage | 1540 / 408 / 96 / 32 |
| power-line-high-voltage (2 spans, 640 m) | 7116 / 2160 / 540 / 96 |

## Rules

- `rules/life.yaml` (utilities): `osm.power` line/minor_line/tower/pole/transformer/substation,
  `osm.man_made` pipeline/mast/tower/communications_tower/utility_pole/snow_cannon,
  `osm.aerialway=station`, `osm.barrier=border_control`, `osm.amenity=recycling`; concrete
  poles on the Plateau and around towns, timber elsewhere. Default: timber pole.
- `rules/life-animals.yaml`: ibex (rock/scree ≥ 2300 m), chamois (≥ 1600 m), marmots (alpine
  meadow ≥ 2000 m, slope ≥ 12°), black-nosed sheep (Valais ≥ 1800 m), sheep (≥ 1900 m), goats
  (≥ 1100 m, slope ≥ 25°), Hérens cows (Valais 1100–1900 m), alp herd (≥ 1300 m), then lowland
  breeds by region (red-and-white west and Bernese Oberland, brown Swiss in the mountains and
  east-central, black-and-white on the eastern Plateau), mixed herd, horses
  (`osm.leisure=horse_riding`), chickens (farmyard). Default: birds overhead.
- `rules/life-vehicles.yaml`: parking → lot, farmyard → tractor at a gate, residential streets
  in settlements → parked-car row, bus trips (`route`) → city or mountain bus. Default: a parked car.

## Simplified or left out

- Dams, lake boats: water domain. Trains and trams: transit. Avalanche barriers, snow nets:
  roadside ("snow fences, avalanche barriers on slopes" is in its list).
- Street-lighting cables: not modelled separately; `telephone-line` covers light overhead cables.
- Voltage is not a rule input, so every `power=line` gets the two-level pylon; sub-transmission
  and barrel pylons exist for when `osm.voltage` is added.
- Wind and solar are not assigned by rules: `power=generator/plant` does not say the source
  without `generator:source` / `plant:source`.
- Animal legs do not bend at real joints when lying (simple folded rods); no walking animals
  (needs path anchors and the game's movement).
- Figures walk in place: moving them along paths is the game's job (anchor type `path`).
- Ensembles do not call children's `update`, so herds in an ensemble do not animate (see below).
- Wires are drawn as thin 3–4 sided tubes; at LOD 3 they are left out.

## Gaps and wishes for core

- **Ensemble children are not animated**: `generators/core/ensemble.ts` clones built children
  and drops their `update`. Wish: collect children's `update` (per variant, applied to clones,
  or per copy with its own seed) into the ensemble's `update`.
- **Anchors are not passed to children**: a `power-line` slot in an ensemble uses its own
  showroom line, not the ensemble's geometry. Wish: a slot option to pass the anchor (or a
  sub-line) through.
- **Data inputs** wanted: `osm.voltage`, `osm.generator:source`/`osm.plant:source`,
  `osm.cables`, `osm.parking` / `osm.parking:lane` for street parking, `osm.animal` /
  `osm.meadow` for paddocks.
- Wanted from other domains (not in SHARED-IDS): none required; used `assets/nature/{boulder,stones}`,
  `assets/agriculture/{cattle-trough,hay-bale-round}`, `assets/roadside/field-gate`,
  `assets/vegetation/hedge/mixed-field`, `assets/props/bench`, `surfaces/ground/*`.
