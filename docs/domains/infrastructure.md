# Infrastructure: alignment, bridges and tunnel portals

These are the engineering rules for roads, railways and trams, and for the structures that carry
them. The pipeline applies them the same way everywhere. Every rule here has an automatic check
in `world/pipeline/audit.py`, and no rule names a place.

OpenStreetMap gives us a polyline per way and a few tags. Real infrastructure is built from
alignment elements (straights, transition curves, arcs) and from structures whose spans are
chosen around what they cross. A polyline drawn as it is has kinks at every vertex: a train
"jumps" a 12° corner, and a tram switch becomes a kink. A bridge drawn as a beam with evenly
spaced piers puts a pier in the road it crosses. Both are wrong for any data set, so we fix them
with general rules, not patches per place.

## Sources

The norms are paid documents. The values below are the usual design values from them. Where a
value is our own choice for a data-driven world (for example a tolerance), it is marked *ours*.

- **Roads (Switzerland).** VSS SN 640 080 (design speed as a design element), SN 640 100
  (horizontal alignment), SN 640 110 (vertical alignment), SN 640 105 (hairpins and the turning
  envelopes of vehicles) and SN 640 201 (geometric standard profile: clearance 4.50 m). Where the
  VSS is silent we use the German RAL 2012 / RAS-L: clothoid parameter R/3 ≤ A ≤ R, and the
  radius ratio of consecutive curves.
- **Railways (Switzerland).** Eisenbahnverordnung (EBV, SR 742.141.1) and its Ausführungsbestimmungen
  (AB-EBV), especially AB 17 (track geometry, transition curves, cant) and AB 18
  (clearance gauges, overhead contact line). For comparison: German EBO §6 (main lines R ≥ 300 m,
  other tracks ≥ 180 m, sidings down to 100 m).
- **Metre gauge and rack railways.** RhB and MGB practice: main lines R ≥ 100–120 m, Bernina
  R = 45 m, rack lines 60–80 m.
- **Trams.** BOStrab §15–17 (layout favourable to the vehicles; transition curves where the speed
  needs them) and VDV practice. Street curves are R ≥ 25 m where there is room, and down to
  14–18 m in Swiss old towns (Basel, Zürich, Bern). Turnouts are R 25–50 m.
- **Bridges.** DIN 1076 (a bridge has a clear span of 2 m or more; below that it is a culvert),
  SIA 260/261/262 (loads and concrete), and ASTRA guidelines on road structures. On the impact
  zone beside tracks: UIC 777-2 and AB-EBV (piers within 3 m of the track centre must be designed
  for train impact, so piers stay further away). On freeboard: BAFU/KOHS flood protection,
  0.5–1.5 m above the design flood.
- **Span ranges.** These are textbook figures (Leonhardt, *Vorlesungen über Massivbau* 6; Menn,
  *Prestressed Concrete Bridges*). A slab spans up to about 20 m. A beam or girder spans 20–50 m.
  A box girder spans 40–250 m. A masonry arch spans 8–40 m per arch. A steel truss spans 40–150 m.
  Cable-stayed and suspension bridges span more than 150 m (much less for footbridges).

## 1. Alignment

### 1.1 Classes and limits

Each drawn way has an alignment class. Each class has a **design minimum radius** `R_min`, a
**floor** `R_floor` and a **corridor tolerance** `tol` (`world/alignment-limits.json`, read by
the pipeline and by the bug crawl, scripts/crawl, which reports turns below `R_floor`):

- `R_min` is what the alignment fit aims for.
- `R_floor` is the tightest radius any vehicle of the class can follow. It is the turning
  envelope for roads, and wheelset and bogie geometry for rail.
- `tol` is how far the fitted centre line may leave the OSM line.

| Class | R_min (m) | R_floor (m) | tol (m) | Transition curve |
|---|---:|---:|---:|---|
| rail, standard gauge (main) | 300 | 150 | 1.5 | yes |
| rail, standard gauge (`service=*`: siding, spur, yard, crossover) | 150 | 100 | 1.0 | no |
| rail, metre gauge (gauge < 1435 or narrow_gauge) | 100 | 40 | 1.5 | yes |
| rack | 80 | 40 | 1.0 | yes |
| funicular | 100 | 40 | 0.5 | no |
| light rail, subway | 100 | 40 | 1.0 | yes |
| tram | 25 | 14 | 0.75 | short |
| motorway, trunk | 400 | 120 | 1.5 | yes |
| motorway_link, trunk_link, primary_link | 50 | 20 | 1.5 | yes |
| primary | 120 | 10 | 2.0 | yes |
| secondary | 80 | 10 | 2.0 | yes |
| tertiary | 50 | 8 | 2.0 | yes |
| unclassified, residential, road | 25 | 6 | 2.4 | no |
| living_street, service, track | 15 | 5 | 1.7 | no |
| cycleway, path with `bicycle=designated` | 10 | 3 | 1.0 | no |

Pedestrian ways (footway, path, steps, pedestrian) are not aligned: they are painted on the
ground, not drawn (rules/roads.yaml). Rail yards (`service=yard`) are not aligned either.

- The floors are vehicles' turning envelopes (SN 640 105, *ours* for the rounding). A truck or
  bus has an outer turning circle of about 12.5 m, so its centre line follows R ≈ 10 m. A car
  follows R ≈ 5–6 m. A 1435 mm bogie needs R ≥ 100–150 m, a metre gauge one 40 m, and a tram
  14 m.
- **Hairpins** (a curve that turns by 120° or more, VSS "Spitzkehre") are designed below `R_min`
  by definition. A hairpin is checked against `R_floor` only.
- `tol` is about half a carriageway for roads (the fitted line stays on the mapped road). For
  rail it is the typical OSM accuracy along a well-mapped line (*ours*).

### 1.2 Fitting an OSM polyline

The fit is a constrained smoothing, the same for every class (`world/pipeline/alignment.py`):

1. **Segments.** Aligned ways (roads that are not paths, drawn cycleways, all railways and trams)
   form a graph per family (road; rail and tram). Nodes where three or more ends meet (junctions,
   switches, crossings), nodes the other family shares (level crossings) and loose ends are
   fixed. Two ways that only meet at a shared node, with no third way there, are one segment, so
   the curve runs on through the OSM split.
2. **Tangents at fixed nodes.** At every fixed node, the two arms that continue each other best
   (deflection below 60°, measured over 6 m) form the through route. Its tangent is the bisector
   of the two arms.
   - **Rail and tram:** every other arm is a turnout. It leaves the node on the through tangent
     (the switch blades lie along the main track) and curves away with its own radius, so a switch
     is a turnout with a radius, not a kink. A diamond crossing (four arms, two through pairs)
     keeps both straight lines.
   - **Roads:** only the through pair is constrained. A side road meets a junction at an angle,
     which is what world/junctions.ts expects (kerb fillets).
   - **Chains (rail and tram).** Pieces of one class that continue each other through fixed
     nodes (the through pair at a switch, a crossing, a way split) are fitted as **one line**:
     the nodes are pinned (they stay where they are, so switches and crossings stay shared) but
     the tangent there is free, so a run of short pieces between switches (0.4–7 m in a tram
     junction or a station throat) curves through as one track instead of making a corner at
     every node. The chain's own ends keep their tangents (a turnout, a through pair with
     another class). Turnout tangents are then taken again from the fitted through track, and a
     chain ending on a turnout whose tangent moved is fitted again.
     One node is pinned per 2 m chord of the resampled line: a tram running through the nodes of
     the street it lies in (nodes half a metre apart, mapped centimetres across each other) would
     otherwise force a zig-zag; the other nodes on that chord move onto the fitted line.
   - **An end tangent the corridor cannot take.** Where a chain end's tangent bends the line
     below its floor within 6 m of the node (a turnout whose OSM arm leaves at another angle,
     buildings either side), the end tangent is first **eased**: turned towards the end's own
     direction by at most 0.8 of the angle the `align:kinked` check allows, so the node keeps a
     joint within the limit and the curve has that much more room (`align:endsEased`). If that
     still bends the line below its floor, and leaving on its own direction would not be worse,
     the end leaves on its own direction, trading a curve below the floor for an angle at the
     node (`align:endsReleased`, `align:kinked`).
   - **Short pieces (roads).** A through piece shorter than 6 m between two fixed nodes (a pair
     of junctions) has no room to turn: the through tangents at both its ends take its chord
     (when within 30° of it), and the turn moves to the longer pieces beyond.
3. **Fit.** The segment is resampled every 2 m and fitted by least squares to the OSM line, with
   a penalty on curvature (the second difference): a smoothing spline. The tangent constraints
   are ghost points beyond the fixed ends.
   - Its length scale is the chord of an `R_min` arc whose sagitta is `tol`, √(8 `R_min` `tol`):
     about 60 m on a main line, 12 m on a tram line, 22 m on a village street. Kinks at OSM
     vertices are shorter than that and go; arcs of the class are longer and stay where they
     are, so the line keeps close to the OSM line (a few centimetres on average).
   - Where the curvature is still above 1 / `R_min`, the line gets stiffer there, over a reach
     that grows while it stays so.
   - Where the line leaves its corridor, it is pulled back (its data weight rises there), and it
     is never made stiffer there again.

   The result has continuous curvature that changes linearly between straights and arcs. That is
   the cubic parabola used as a railway transition curve, which is the clothoid at small
   deflections. So there are no curvature jumps, and those jumps are what reads as "edgy".
4. **Buildings bound the corridor.** On each side, the line may move towards a building only as
   far as keeps its own half width plus 0.3 m clear of the facade (rays every 2 m, as
   `facades.py` measures a street), and never less than 0.25 m. The half width is the
   carriageway for roads, 2.2 m for railways and 1.4 m for trams; canopies over the tracks
   (`coversRail`, `building=roof`) do not count. In any direction (a corner approached on the
   diagonal), a point may not come nearer to a building than that clearance, or than the OSM line
   already was where it is nearer. A street is never pushed into the houses to gain a radius.
   (`facades.py` runs after the alignment and may still move a street between its facades; that
   is its own rule, `align:offset-facades`.)
5. **Connectivity.** Fixed nodes do not move, so junction keys, switches and bridge ends stay
   shared. A non-aligned way (a footway) that ends on a moved vertex of an aligned way moves to
   the nearest point of the fitted line.

### 1.3 When the data cannot satisfy the rules

A real tight corner (an old-town street corner, a tram round a building) can need a radius below
`R_min` within the corridor `tol`. **The data wins over `R_min`, and the floor wins over the
data.**

- The fit keeps the tightest radius the corridor allows. Such corners are counted as `tight`, not
  failed.
- Where the fit stays below `R_floor`, the corridor widens around that curve, in up to three
  steps of 1.6 times, to at most 2.5 `tol` (`FLOOR_TOL`), and the line relaxes there. The
  buildings still bound it (1.2 point 4): we do not widen the corridor towards a facade. Moving a
  street into the houses is worse than a tight corner.
- A corner that still stays below `R_floor` is a mapping error, a junction that is not mapped as
  one, or a corner hemmed in by buildings. It is counted as `sharp` and listed with its place.

The build reports per area how many pieces stay below `R_min` (`align:tight:<class>`) and below
the floor (`align:belowFloor:<class>`), and the mean offset from the OSM line
(`align:meanOffCm:road`, `…:rail`).

### 1.4 Vertical alignment

A rider feels grade and grade changes as much as bends. The vertical rules are in `profiles.py`
and run after the horizontal fit, on the fitted lines. Every railway and carriageway is fitted as
one chain across its OSM pieces, bridges and switches.

| Class | Vertical curve radius (m) | Steepest grade (MAX_GRADE) | Steepest climb ever (MAX_CLIMB) |
|---|---:|---:|---:|
| rail, standard gauge | 1500 | 7 % | 8 % |
| rack | 400 | 25 % | 50 % |
| funicular | 300 | 100 % | 100 % |
| motorway | 2000 | 6 % | 8 % |
| trunk | 1500 | 8 % | 10 % |
| primary | 600 | 10 % | 14 % |
| secondary | 400 | 12 % | 16 % |
| tertiary | 300 | 15 % | 20 % |
| unclassified, residential | 150 | 20 % | 25 % |
| living street, pedestrian | 100 | 20 % | 25 % |
| service, track | 80 | 25 % | 30 % |

- **Sources.** The radii are the VSS SN 640 110 crest and sag minima for the design speeds of the
  classes, and AB-EBV / EBO for railways. The grades are VSS practice for roads, adhesion limits
  for railways (Swiss standard gauge main lines rarely exceed 2.7 %, RhB 4.5 %, 7 % is the
  adhesion maximum), and Pilatus (48 %) for rack railways.
- **Grade.** The line is never steeper over 10 m than its class allows. Where the terrain's own
  climb over 60 m is steeper (a rack railway, a village lane), it may follow that climb up to
  `MAX_CLIMB`. Terrain the class cannot climb is spanned rather than followed: an underpass
  hump, a culvert gully, a mapped line lying across a slope.
- **Grade change.** Between two grades the line turns along a vertical curve of the class radius,
  never at a point, and ways that continue each other keep the same grade at their joint.
- **Bridge decks.** A deck is part of the chain. Its measured heights weigh far more than the
  terrain, so the chain runs onto the deck and off again along vertical curves. There is no kink
  at an abutment, and the approach ramps keep the class grade. A deck raised for clearance
  (2.1) is raised as a crest of the class radius, then at its grade, so the fit keeps it smooth.

The checks are the existing audit classes, against the class limits: `curvature:sharp` (radius),
`grade:steep` (grade), `joints:kinked` (grade jump where ways continue each other, which includes
deck ends and abutments) and `terrain:buried` / `terrain:floating`.

## 2. Bridges

A bridge is one structure per real bridge. This is the existing grouping in `bridges.py`: an OSM
outline, or decks side by side. Its axis, deck heights and extents are as before. The new rules
decide what stands below the deck. The pipeline decides; the generator (`generators/roads/bridge.ts`)
draws exactly what the pipeline decided, so the audit can check it.

### 2.1 What is crossed: openings

For every bridge, the pipeline finds every feature below the deck strip (the axis, `deckLeftM` to
the left and `deckRightM` to the right). An **opening** is the interval along the axis that has to
stay free, together with the free height it needs:

| Crossed feature | Free interval (beyond the edge of the feature) | Free height under the structure |
|---|---|---|
| roads (motorway … residential) | carriageway + 1.5 m each side | 4.50 m (SN 640 201) |
| service, track | carriageway + 1.0 m | 4.00 m |
| path, footway, cycleway | width + 0.5 m | 2.50 m |
| railway, standard gauge | track centre ± 3.5 m (impact zone of 3.0 m + pier) | 5.50 m (contact line) |
| tram | track centre ± 3.0 m | 4.80 m |
| river, canal (line or water area) | water width + 1.0 m bank each side | 1.5 m above the water level |
| stream, ditch | width + 0.5 m | 0.8 m above the water level |
| a lower bridge deck | its deck + 0.5 m | — |

Metre-gauge lines count as railways here. The free height is measured from the crossed
feature's own level (the ground over it, or the water level read beside the bridge); in the
lateral clearance beside it, from the level at the nearest station over the feature, not from a
cut slope or a bank rising beside it. A feature is found where it meets a cross-section of the
deck strip (one per axis station, about 1 m apart); a way square to the axis runs parallel to
them and can pass between two, so each feature counts within half a station spacing of itself.
Overlapping intervals merge. The gap between two carriageways (a motorway median) stays a
possible pier place if it is wider than a pier plus both clearances.

`CLEARANCE_M` in `bridges.py` (the lowest deck **surface** above the way below) is the free height
plus the thinnest structure, a 0.4 m slab: road 4.9, minor 4.4, path 2.9, rail 5.9, tram 5.2,
river 1.9, stream 1.2, a lower deck 2.9 (`FREE_M`, `SLAB_M`). A measured deck that is lower is raised (as before, along a vertical crest),
so a slab always fits.

The level of a way below is its **drawn** height, not the terrain: under a bridge the terrain
model often still shows the embankment the bridge replaces, metres above a street that runs under
it in a cutting (a rail bridge over an underpass would otherwise be lifted by the depth of the
cutting, and the tracks with it). The ways below are fitted first (without the bridges), the
decks laid over them; if the final fit draws a way below higher than that (its profile meets a
deck ramp), the decks are laid again over the final heights (`bridges:relaidOverDrawnWays`).
The terrain counts only where a way is not drawn.

### 2.2 Supports: abutments and piers

- **Abutments** stand at the two ends of the structure, outside every opening. An abutment is a
  bank seat that reaches **behind** the deck end into the embankment, never forwards into the
  span. If an OSM bridge ends inside an opening (a bridge mapped too short, or a ramp passing
  under the very end), there is **no abutment** at that end: behind the end is the way below,
  not an embankment. The build counts such an end (`bridges:endInOpening`; the audit
  `bridges:end-in-opening`), because it is a data error, not a pier site.
- **An abutment never stands on a drawn way below** (`Decks._seat`). Its footprint is 1.8 m deep
  behind the deck end and 0.25 m wider than the deck each side. Where a way (plus 0.5 m) at least
  2 m below the deck end crosses it (a path passing just beyond a bridge mapped too short), the
  abutment moves out along the axis in 0.5 m steps until it is clear, at most 8 m; the deck runs
  on to it. The feature carries the move and the depth of the ground there per end (`seatM`;
  `bridges:seatsMoved`). Where no seat within 8 m is clear, that end has no abutment
  (`bridges:seatsDropped`).
- **Piers never stand on a drawn way below** (`bridges.pier_legs`). Where a way runs along under
  the deck (an opening under the whole structure) or passes close to a support, the drawn ways
  its cross-section meets (carriageway or track plus 0.5 m, measured out to 25 m beyond the deck
  edges, so a way passing obliquely is seen whole) are kept free: the pier stands on the
  widest free part of the deck's cross-section if that is at least 1 m wide; otherwise it is a
  **portal frame**, a 0.8 m leg just beyond the ways on either side (beyond the deck edge if need
  be) and a crossbeam under the structure. The feature carries the legs per inner support
  (`pierLegsM`, offsets from the axis, left positive; `bridges:piersShifted`,
  `bridges:portals`).
- **Piers** are placed only outside openings. Supports are placed as few as possible:
  - every span is at most `SPAN_MAX`: 40 m for roads, 30 m for railways and footbridges (*ours*,
    the economic range of beam and arch bridges);
  - every opening lies within one span.
  - An opening wider than `SPAN_MAX` that is water gets river piers, evenly spaced (Basel, Geneva:
    real Rhine and Rhône bridges stand in the river).
  - An opening that is road or rail and too wide for one span (a whole rail yard) keeps one span.
    The structure type then has to carry it (2.4).
  - Within the free stretches, piers go as close as possible to an equal division.
  - An opening under the whole structure is a feature the structure runs **along**, not across
    (a boardwalk over a river bank, a deck above a parallel street): piers stand in it, and it is
    no clear span for the type (`bridges:along`).
- **Pier height** is the local ground under the deck (the ground profile every 2 m, `depthM`),
  not the deepest point of the bridge.
- The feature carries the layout (`bridges.piece_inputs`): `supportsM`, `abutments`, `openings`
  (from, to, the deepest the structure may reach below the deck, kinds), `depthM`, `spanM`,
  `clearSpanM`, `members`, and `footbridge` for a footbridge.
- A bridge whose structure is no longer than `SPAN_MAX` and crosses one opening has no pier.

### 2.3 Never closed underneath

- Under an opening, nothing solid comes lower than its free height: no pier, abutment, wing wall
  or spandrel. Girders are made shallower (down to the slab alone) where the free height leaves
  less depth.
- An arch span must clear the free height of every opening it spans. Its springings are on the
  supports and its crown is under the deck. A span where that is not possible is built as a beam
  span on the same piers. Arch viaducts with a steel or concrete span over a road are common
  (RhB).
- Between supports the structure is open down to the ground. The only solids are the piers, the
  arch rings and spandrels above the intrados, and the abutments behind the ends.
- **Too low for the slab.** Where an opening still leaves less room than the slab (an opening
  read from the lateral clearance beside a feature, a water level, a lower deck), the whole deck
  rises over it along a crest of the vertical curve radius of its ways, running out at their
  strictest grade (the shape of the clearance raise), and its ways and approach ramps follow. A
  raised deck reaches over more of a feature's lateral clearance (the opening widens to stations
  further down its ramp), so this is repeated, up to four times (`bridges:raisedForOpenings`).
  More than `RAISE_MAX_M` (2 m) in all is not a plausible error in a mapped bridge's height: it
  is a data error. The deck stays where it was measured, and the opening is recorded as
  `data-limited` in the layout (after its kinds) instead of drawing a slab into the clearance
  (`bridges:dataLimited`; the audit `bridges:closed-data`).
- **Culvert or bridge** (DIN 1076): a mapped bridge is drawn as a bridge, with a clear span of at
  least 2 m (its openings). A waterway mapped `tunnel=culvert` is a culvert: the way runs on its
  fill, and the profile already treats it so (`CULVERT_M`).

### 2.4 Structure type

`rules/road-structures.yaml` decides the type from the mapped tags, with new inputs:

- `spanM`: the longest span after supports are placed;
- `clearSpanM`: the longest opening.

The rules use them where the form depends on the span:

- an inferred stone arch (RhB lines, old-town bridges) only when `spanM` ≤ 30 m; a longer one is
  a steel truss (railways) or a concrete beam (roads);
- a footbridge (`footbridge`) over one opening longer than 60 m (`clearSpanM`) is a suspension
  bridge.

Mapped `bridge:structure`, `bridge=covered` and `bridge=viaduct` still win. A mapped arch keeps
its arches; the generator builds the spans that cannot clear their openings as beams (2.3).

The audit's span limit per form (`bridges:span`): arch 40 m, covered timber 60 m, beam and truss
150 m, suspension 300 m.

### 2.5 Construction stays on the footprint

- Every part (deck, girders, arches, spandrels, piers, railing) lies within the bridge's
  footprint. The footprint is the deck strip between the first and the last support, and the
  abutments reach at most 3 m behind the ends.
- The structure's axis is extended over a member way only where that member lies **beside** the
  axis (within the deck extents). Before, any member reaching past the end extended the axis
  straight, by up to 40 m. That built arches and abutments over the street beside a bridge whose
  pavements fan out (Bahnhofbrücke, Zürich).

### 2.6 Footbridges

Pedestrian ways on the ground are painted, not modelled (rules/roads.yaml), but a way on a bridge
is still drawn with its profile. A bridge that carries only pedestrian ways (footway, path, steps,
pedestrian, bridleway, unless bicycles may use them) is a footbridge (`footbridge`; spans up to
30 m):

- it is kept when it crosses something (an opening: water, a road or a railway); the crossing is
  a landmark the world needs (a river footbridge in a town, a gorge bridge in the Alps);
- it is also kept when nothing below it is found (`bridges:footbridgeOverNothing`, counted):
  boardwalks, raised paths, bridges over a culvert or a ditch the data does not show. Its way is
  drawn on it, so dropping the structure would leave the way floating.

A kept footbridge has a deck with its walking surface and railings. Where an end stands above the
ground (more than 0.5 m), a ramp continues the deck down to the ground at no more than 12 %, with
the same surface and railings, so no deck ends in mid-air.

On a mixed bridge (a carriageway with pavements), the footway members still count for the deck
width, so the pavements are part of the one deck.

### 2.7 Props on bridges

A point feature (a bench, a bin, a flagpole, a lamp) mapped inside a deck strip stands on the deck:
it takes the deck height there (`points.Decks`). The exception is a prop under a high deck: where
the deck is at least 4 m above the ground and a drawn road or railway (not on a bridge; a path
that is not drawn does not count) passes within 3 m, the prop stands on the ground under the bridge (a bus stop under a viaduct), unless it is a
node of the bridge way or mapped with `layer` ≥ 1. Where the deck is less than 0.3 m above the
ground (its ends), the prop stays on the ground. Before, every prop took the terrain height, so
props on decks were sunk under them or poked through them.

## 3. Tunnel portals

A way tagged `tunnel=yes` is not drawn. Where a railway or a road leaves it, the approach's terrain
carve used to run on into the hillside and leave a bare slot. `world/pipeline/portals.py` puts a
portal at every tunnel mouth instead:

- **Mouths.** An end of a `tunnel=yes` way (a railway, or a road that is not a path) that is a node
  of a drawn way of the same family, at least 5 m inside the area. Galleries
  (`tunnel=avalanche_protector`), culverts and building passages get none. Mouths within 9 m of
  each other that face the same way (two tracks, two carriageways in one bore) are one portal.
  A mouth where no drawn way ends is `unplaced` ("no drawn way ends at the tunnel mouth").
- **The carve stops.** At an end that is a mouth, the approach's carve (`ways.Carver.road`,
  `stop`) ends on a plane square to the line, `PORTAL_CARVE_M` = 2.5 m behind the mouth, without
  the round cap that dug into the hill.
- **Headwall.** A wall square to the axis at the mouth, with the opening: per way 4.8 × 6.0 m
  (standard gauge), 4.2 × 5.0 m (metre gauge), 4.0 × 4.8 m (tram), 4.4 × 4.6 m (metro), or the
  carriageway plus 1 m each side × 4.8 m (roads); a segmental arch on straight walls. Its top is
  one straight coping over the whole wall, 2 to 4 m above the crown (as much as the hillside
  behind it over the opening stands, within those). A cap of ground covers the strip behind it
  where the carve stopped. On a side without a wing wall it ends 1 m beyond the opening. The bore
  is lined for 6 m and closed by a dark plane.
- **Wing walls.** On both sides from the headwall, inside the edge of the approach's flat carve
  (2 m beyond the carved half width), angled back into the slope by 30° along the approach, as
  long as the ground outside them stands at least 0.6 m above the way, at most 20 m. Their top
  slopes straight down from the coping to 0.6 m at their end. They are 0.8 m thick at the top and
  battered out to two terrain cells (4 m) at the foot, which lies in the ground behind them.
- **Terrain.** In front of a wing wall and under its foot, the ground is lowered to the
  approach's formation, so the hillside cannot poke through the wall; behind it, ground that the
  approach's carve took away is put back, so the wall holds the hillside. In front of the
  opening, across its width (other ways running through it included), the ground stays at the
  approach's formation for 3 m (`APRON_M`) and rises from there at most at `CUT_SLOPE`, out to
  20 m: ground left between the tracks of a several-track mouth cannot stand up into the opening.
  Then, within 40 m,
  the ground behind and above every wall is cut down to the wall's top and rises from it at
  1.5 m per metre (`CUT_SLOPE`; `portals:cellsCut`): the hillside meets the coping cleanly
  instead of the wall reaching up the hillside, and beyond a wing's end it rises from the wall's
  last top. In the bore (lined for 6 m and closed by a dark plane there) and a terrain cell
  beyond, the ground goes under the floor (ways running through the opening do not stop this), so
  none shows inside the opening; the portal's cap
  covers it up to the coping. Beside it the ground stands at least at the coping, falling away
  beyond the bore at the same slope. None of this touches ground within 8 m of another drawn way (the approach and its
  simple continuations excepted).

The feature (domain `portals`, `pt:<way>:<end>`) is a point on the formation at the mouth, its yaw
into the tunnel. rules/road-structures.yaml chooses `rail-portal` or `road-portal`, and the
`tunnel-portal` generator (generators/roads/tunnel.ts) draws the measured layout. Tests:
`world/tests/test_portals.py` (mouths, grouping, openings, the carve stop, the layout, the ground
around the wings) and `tests/roads.test.ts` (the opening stays clear, the wings are drawn).

## 4. Validation

`python -m pipeline.audit` checks each rule over all areas:

| Check | Rule | Fails when |
|---|---|---|
| `align:sharp` | 1.1, 1.3 | at a drawn vertex of a road, rail or tram line, the chords to the points half a window back and ahead turn tighter than its class `R_floor` / 1.25 (hairpins included). The window is 4 m, or `R_min` / 15 where longer (20 m on a main line), so centimetre rounding does not read as a curve; a kink of angle a reads as a radius of window / 2a |
| `align:tight` | 1.3 | tighter than `R_min` / 1.25 but not below the floor, outside hairpins (counted, not failed) |
| `align:kinked` | 1.2 | at a node where two ways continue (rail and tram: also a turnout and the through arm), the direction changes by more than a curve of `R_floor` turns over 4 m either side. At a node with more arms (a diamond crossing at a small angle), an arm is paired only with the arm it continues best, so an arm and the other track's far arm are not read as a joint |
| `align:offset` | 1.2, 1.3 | a drawn line lies further from its OSM line than 2.5 `tol` + 0.25 m (between `tol` + 0.25 m and that: `align:widened`, counted; a street moved by `facades.py` between its facades: `align:offset-facades`, counted) |
| `bridges:pier-in-opening` | 2.2 | a pier station lies inside an opening (river piers in water wider than `SPAN_MAX` are counted as `bridges:river-piers`; an opening under the whole structure as `bridges:along`) |
| `bridges:closed` | 2.1, 2.3 | the free height over an opening is less than its requirement, even for the slab alone (an opening recorded as data-limited: `bridges:closed-data`, counted; one the structure runs along: `bridges:along`, counted, not checked) |
| `bridges:off-footprint` | 2.5 | the structure's deck strip leaves the footprint of the ways on bridges (+1 m) and its OSM outline (+0.5 m) by more than 5 % of its area |
| `bridges:span` | 2.2, 2.4 | a span is longer than the chosen type's form allows |
| `bridges:prop-off-deck` | 2.7 | a point feature inside a deck strip stands more than 0.3 m off the deck surface (not under a high deck beside a way: `bridges:prop-under-deck`, counted) |
| `clearance` | 2.1 | as before, against the new `CLEARANCE_M`, over the drawn way below |
| `curvature`, `grade`, `joints`, `terrain`, `buildings` | 1.4 | unchanged |

There are unit tests per rule:

- `world/tests/test_alignment.py`: a kink, a switch, a diamond crossing, continuing ways, a
  corridor-limited corner, a building beside a corner, the floor widening the corridor, a chain
  through two switches, an end tangent the corridor cannot take, a footway following a moved
  vertex, the radius measure;
- `world/tests/test_bridges.py`: openings, pier placement, river piers, footbridges, axis
  extension, a boardwalk along a river, clearance over a street drawn in a cutting or on a bank,
  a deck raised for a low opening, a data-limited opening;
- `world/tests/test_points.py`: props on a deck, on a bridge way's node, under a high deck beside
  a street, beside a bridge;
- `tests/roads.test.ts`: the generator draws the pipeline's supports, and an arch span that
  cannot clear becomes a beam;
- `tests/bridge-mesh.test.ts`: on the built areas in `world/out` (Bern-Wankdorf, Lausanne,
  Zürich; skipped when none is built), every mapped bridge is generated and its **mesh** checked:
  over each opening (its interval along the axis, within the deck width, in cross-sections
  square to the axis) no vertex or triangle comes deeper below the deck than the opening allows.
  Openings thinner than the thinnest slab, data-limited ones and ones the structure runs along
  are left out; 0.5 m at an opening's edges is left for the piers standing there.
