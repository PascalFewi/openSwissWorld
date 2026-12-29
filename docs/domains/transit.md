# Transit (GPT chapters 09A and 09B)

Railways, trams, funiculars, rack railways, aerial ropeways, their structures and stations,
and the rolling stock that runs on them. Sources:

- GPT `09-Transit/infrastructure` v1.0: 25 scenes (track types, structures, stations, generic
  vehicles, lifts). Entries carry `origin: { source: gpt-chapter-09a, version: "1.0", entry }`.
- GPT `09-Transit/fleet` v2.1: 40 vehicle records (`ch01`–`ch40`, Swiss operators). Entries
  carry `origin: { source: gpt-chapter-09b, version: "2.1", entry: chNN }` and a note with the
  GPT label.

## What is where

| GPT scene / record | Type(s) |
|---|---|
| standard, narrow, rack, street, funicular, wire | `profiles/rail/standard-gauge`, `narrow-gauge`, `rack-railway`, `street-tram`, `funicular`, `standard-gauge-electrified` (+ masts in `parts/rail/catenary-mast*`) |
| (new track) | `profiles/rail/standard-gauge-siding`, `narrow-gauge-electrified`, `rack-railway-electrified`, `rack-railway-standard-gauge`, `rack-railway-800`, `rack-railway-locher`, `tram-reserved`, `tram-grass` |
| viaduct, truss, tunnel, spiral, gallery | `assets/transit/structure/stone-arch-viaduct`, `steel-truss-bridge`, `rail-tunnel-portal`, `spiral-tunnel`, `protective-gallery`; new: `girder-bridge` |
| platform, crossing | `assets/transit/platform-shelter`, `station/platform`, `station/platform-clock`, `station/platform-lamp`, `assets/transit/level-crossing`; new: other `station/*` furniture, signals, buffer stop, unguarded crossing |
| regional, intercity, freight, alpine, cog, funicular, tram, vintage | `assets/transit/rail-vehicle/generic-*`, `assets/transit/tram/generic-modern-tram`, `generic-heritage-tram` |
| aerial, gondola, chair, drag, material | `assets/transit/lift/aerial-tramway`, `gondola`, `chairlift`, `t-bar-lift`, `material-ropeway` + cabins, pylons and terminals in `parts/rail/lift-*` |
| fleet ch01–ch31 | `assets/transit/rail-vehicle/<operator>-<type>` (ch11 is the shared `assets/transit/rhb-allegra`) |
| fleet ch32–ch40 | `assets/transit/tram/<operator>-tram` (ch39 `trn-littorail`) |
| GPT body families | 22 abstract `family/*` entries that the fleet `extends` |

Ensembles in `ensembles/rail/`: `station-platform`, `rural-halt`, `tram-stop`,
`line-section-electrified`, `mountain-line-section`, `rack-line-section`, `gondola-line`,
`chairlift-line`.

## Kinds and generators (`generators/transit/`)

| Kind | Generator | Notes |
|---|---|---|
| `rail-profile` | `profile.ts` | along a line: ballast or street embedding, sleepers, rails (grooved for trams), rack (Abt/Riggenbach/Strub/Locher), haulage rope, catenary or trolley wire with masts as parts. `railTopM()` gives the rail head height for vehicles |
| `rail-part` | `parts/` | bogies, trucks, pantograph, bow collector, masts, track panel, pylons, carriers, terminals (`shape`) |
| `rail-vehicle` | `vehicle/` | cars from GPT's body, nose, band, window and door data; families via `extends`; liveries as colour schemes (`liveryChoices` picked by seed) |
| `rail-structure` | `structures/` | bridges and galleries repeat a module along the line; tunnels put portals at both ends |
| `rail-fixture` | `fixtures/` | platforms along a line; furniture, signals, crossings at a point |
| `lift` | `lift.ts` | along a line from bottom to top station; carriers circulate (or shuttle for aerial tramways) in `update` |
| `rail-ensemble` | `ensemble.ts` | core ensemble (bands, scatter, slots) plus `along` items built on the same line with an offset, and showroom vehicles |

Frame: vehicles are drawn along +x and turned to face −Z. All seven kinds have schemas.

## Rules

| File | Domain | Picks |
|---|---|---|
| `rules/transit.yaml` | `transit` | track profile from railway, gauge, rack, electrified, usage, service, embedded, surface, region |
| `rules/transit-fleet.yaml` | `transit-fleet` | vehicle from GTFS operator and route category, gauge, rack, region, canton |
| `rules/transit-structures.yaml` | `transit-structures` | bridge, tunnel, gallery, spiral tunnel |
| `rules/transit-lifts.yaml` | `transit-lifts` | lift from `aerialway=*` |
| `rules/transit-stations.yaml` | `transit-stations` | platform composition, signals, buffer stops, level crossings |

Gauge compatibility: every fleet rule and every gauge-specific profile rule tests `gaugeMm` in a
range that contains its type's gauge (checked by `tests/transit.test.ts`). A standard-gauge
operator on metre-gauge track falls through to the generic narrow-gauge railcar.

**Alignment (world pipeline).** OSM draws a track as a polyline, so a train would turn by a few
degrees at every vertex. `world/pipeline/alignment.py` refits every railway, metre-gauge, rack,
funicular, light-rail and tram line in its class corridor to curves no tighter than the class
radius (standard gauge 300 m, metre gauge 100 m, tram 25 m, …). Through tracks keep a common
tangent at switches and crossings, and a diverging track leaves a switch on the through tangent.
A track that runs on through several switches is fitted as one line through them (the switch
nodes pinned), so the short pieces OSM draws between switches make no corners.
Yards are not aligned. Rules, limits and audit checks: `docs/domains/infrastructure.md`, part 1.

## Placing trains from the timetable (gap)

Nothing here reads the timetable. The intended path: the game matches a GTFS trip to OSM ways,
picks the vehicle with `transit-fleet`, and builds it with a `line` anchor along the route,
`inputs.startM` (distance of the train head from the line start at time 0) and `inputs.speedMs`.
`update(seconds)` moves the cars bogie by bogie (loops if the line is closed, back and forth
otherwise). Vehicles must be lifted by `railTopM(profile)` of the profile under them. Level
crossings expose `object.userData.setBarriers(closed01)` for the game to drive from train
positions; in the showroom they cycle by themselves.

## Decisions and simplifications

- Viewer showroom dressing (only when `ctx.showroom`, never in the game): a vehicle stands on
  its track (`preview.track`, else derived from gauge, rack, tram and traction), under the
  overhead line when electric, trams in the street with lane dashes and gullies; the platform
  shelter stands on GPT's platform scene (platform, track, hanging clock, lamps). Rack cars are
  shown level like GPT; their `gradePct` stays as data. Only funiculars keep
  `preview.gradePct`.
- Operator names live only in `operator`, `routes` and `origin`; no logos, lettering or
  trademarks in the artwork. Name boards and clocks are blank.
- Driving ends are GPT's `cab()` and `drivingEnd()` ported line by line (`vehicle/nose.ts`):
  ringed fronts with GPT's paint rules, recessed head/tail light strips, destination display with
  its LED line, wipers, mirrors and coupler; `nose.centrePost` adds the dark post GPT draws on
  locomotives, FLIRT- and Tango-like fronts. The three swept profiles (`swept-high-speed`,
  `swept-driving-trailer`, `swept-regional`) carry their own paint layout in code, as in GPT, so
  their families have no `cabBands`. Per-kind and per-entry paint rules of `cab()` are `cabBands`.
- Glass uses GPT's glazing (a painted sky reflection, lighter towards the top of each pane).
- Some RhB end panels and operator-specific trims were dropped. The articulated railcar keeps
  its pantograph on the first car.
- Showroom only: bridges stand on the ground (deck raised to the bridge height) and a single
  tunnel portal faces −Z, with GPT's rocky mound round it.
- Rigi: Arth (canton SZ) vs Vitznau (otherwise), both standard gauge.
- Narrow-gauge platforms use `rural-halt` (low platform).
- Lifts ending at a measured station (the Explorer's default buildings, see
  [buildings](buildings.md#measured-meshes-the-explorers-default)): world/place.ts links the lift
  to the station (`links.json`: `liftEnds` the rope height the station allows, `liftWalls` the
  distance from the line's end out to the station's wall). The lift then ends its ropes on the
  station's rope deck just outside the wall (`stationRopeEnd`, gauge / 2 + `ROPE_DECK_M`), a
  cable system gets a station tower `STATION_TOWER_M` (18 m) out unless a mapped support stands
  there, and its carriers run between the first and last support. With the generated buildings
  the lift keeps its own terminals.
- The six shared IDs sit flat in `assets/transit/` as published; the rest use subfolders.

## Gaps and wishes for core

- Anchors are flat: no terrain height, so rise comes from `inputs.riseM` (lifts),
  `inputs.deckHeightM` (bridges) and `inputs.uphillSide` (galleries). Spiral tunnels need a
  `turnDeg` input. These inputs and the route category should go into `DATA-INPUTS.md`.
- The core ensemble gives children no anchor or offset, drops their `update`, and fails on
  missing IDs; `rail-ensemble` works around this.
- Moving trains are one mesh batch per car (static ones are merged); instancing would cut draw
  calls for busy stations.
