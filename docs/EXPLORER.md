# Explorer and world pipeline

The Explorer (`explorer.html`, code in `explorer/`) is a free flight over real Swiss sample areas.
Every object is a catalogue entry, chosen by the rules (`rules/*.yaml`) from open data and built
by the registry, the same way as in the viewer. Nothing in an area is hand-placed.

```
open data ──► world/pipeline (Python) ──► features.json ──► world/place.ts (rules) ──► placements.json ──► Explorer
              terrain, aerial, OSM, GWR,       measured inputs        core/rules.ts            catalogue ids
              swissBUILDINGS3D, trees
```

The Python pipeline only measures: it writes what each real object is (its inputs from
[DATA-INPUTS.md](DATA-INPUTS.md)). The decision which catalogue entry to build is made in
TypeScript with `core/rules.ts`, so the rules work the same everywhere.

## Data rights

The fetched data and the built area packages are **not part of the repository** and are never
bundled into the offline viewer:

- download cache: `~/.cache/osw-world` (outside the repository, override with `OSW_WORLD_CACHE`);
- area packages: `world/out/<area>/` (git-ignored, served by the dev server; `vite build`
  builds `index.html` only). This includes the measured building meshes (`meshes.bin`,
  `meshes.json`, `ground.bin`, `links.json`): swissBUILDINGS3D triangles, never committed, never
  in a Pages build or a container image.
- the Pages build ([PUBLISHING.md](PUBLISHING.md), a workflow started by hand only) fetches and
  builds the areas itself and publishes the Explorer with each area's terrain, aerial photo, land
  cover and placements, without the meshes and `features.json`.

Sources and licences, shown in the Explorer's footer and listed in every `manifest.json`:

- swisstopo: swissALTI3D, swissSURFACE3D (bridge decks only), SWISSIMAGE 10 cm, swissBUILDINGS3D 3.0,
  Vegetation 3D (open data, attribution
  "© swisstopo");
- Swiss Federal Statistical Office: Federal Register of Buildings and Dwellings (GWR), open data;
- WSL/BAFU: forest mix rate from the Swiss National Forest Inventory;
- OpenStreetMap contributors (ODbL): roads, paths, rail, water, land cover, points.

## Setup (once)

Python 3.11+ with the packages of `world/requirements.txt`, for example with uv:

```sh
uv venv ~/venvs/osw-world
VIRTUAL_ENV=~/venvs/osw-world uv pip install -r world/requirements.txt
```

The OpenStreetMap extract of Switzerland (`switzerland-latest.osm.pbf`, about 500 MB, from
Geofabrik) goes into the cache folder, or set `OSW_WORLD_PBF` to an existing copy (a symlink works).
Everything else is downloaded on first use: swisstopo tiles through the STAC API, the building
register per canton, the forest mix raster.

## Building an area

Areas are defined in [`world/areas.json`](../world/areas.json): an id, a name, the centre in LV95
(EPSG:2056), the side length in metres, the region and canton (rule inputs).

```sh
cd world
~/venvs/osw-world/bin/python -m pipeline.build --area bergun        # one area
~/venvs/osw-world/bin/python -m pipeline.build --area bergun,guarda # several
~/venvs/osw-world/bin/python -m pipeline.build --area all
cd ..
node world/place.ts bergun        # apply the rules (or: all)
node world/report.ts --write      # update docs/REGIONS.md
```

`pipeline.build` ends with the area's measured building meshes (`world/pipeline/literal.py`:
`meshes.bin`, `meshes.json`, `ground.bin`); `world/place.ts` then links what each measured
building serves (`world/literal-links.ts`: the rope of a lift ending at a station, a station's
track; `links.json`) and prints how many buildings have a mesh and how many are built generated.
`python -m pipeline.literal bergun` (from world/) writes the meshes alone; place the area again
afterwards.

`pipeline.build` options: `--cache DIR`, `--pbf FILE`, `--out DIR` (default `world/out`),
`--ortho PX` (aerial texture size, default 4096). Reading the OSM extract is one pass for all
requested areas (about 3 minutes for Switzerland); the result is cached per area, so later builds of
the same area take 10–30 s.

To add an area: add an entry to `world/areas.json`, build it, place it, look at it in the Explorer
and check the report (defaults, unplaced features).

## Running the Explorer

Start the dev server (`npm run dev`) and open <http://127.0.0.1:4200/explorer.html>. Areas without a
built package are greyed out in the picker.

Three camera modes (the mode button in the header cycles them; H shows the controls of the current
mode). All motion is damped and independent of the frame rate.

| Mode | Input | Action |
| --- | --- | --- |
| **Map** (M, default) | left-drag | pan: the grabbed ground point stays under the cursor, with inertia |
| | right-drag, Ctrl+drag | orbit around the point under the cursor (never below the terrain) |
| | wheel | zoom towards the cursor, in steps proportional to the height above the ground |
| **Fly** (F) | W A S D, E / Q | move along the view, up / down (about 0.4 s to full speed, 0.6 s to stop) |
| | | speed follows the height: 5 m/s near the ground, about 300 m/s at 1500 m |
| | Shift, wheel | twice as fast; speed factor |
| | drag, L | look around; pointer lock (Esc leaves) |
| **Street** (G) | W A S D | walk or ride at 8 m/s, eye 1.7 m above the ground |
| | drag, L | look around; pointer lock |
| all | double-click | glide to that point (1.2 s, same heading) |
| | click | inspect: catalogue id, the rule that chose it, all inputs |
| | Home, Overview | glide back to the whole area |
| | B | ground data: land-cover classes, then ground surfaces, as flat false colours with a legend (share of the area per class); B again: back to the aerial |
| | H | help |

The camera keeps at least 2 m (map), 1.5 m (fly) above the ground and stays within 1.2 area sizes
of the centre. Changing the area glides to its overview instead of cutting.

The header has the area picker, the ground detail switch (fine ground grain near the camera, on
top of the aerial image, see below) and a detail factor for the level-of-detail distances. The
footer shows frame time, triangles, draw calls, objects and the attribution. The URL keeps the area and the
camera (`#area=bergun&cam=x,y,z,yaw,pitch`), so a view can be shared and reloaded.

**Buildings.** By default every measured building is its literal swissBUILDINGS3D mesh, dressed
by the rules at stage 3 (`generators/buildings/literal.ts`, see
[buildings](domains/buildings.md#measured-meshes-the-explorers-default)). A building without a mesh,
or an area built without meshes, gets the generated building. URL flags, for comparison:

| Flag | Buildings |
| --- | --- |
| (none) | measured meshes, stage 3: openings cut into the measured faces, functions (station mouths, belfries, canopies, gates) |
| `&stage=texture` | measured meshes, stage 2: the exact faces with the type's textures, openings flat |
| `&stage=exact` | measured meshes, stage 1: the measured triangles as they are |
| `&buildings=generated` | the generated buildings (catalogue models fitted to the footprints) everywhere |
| `&buildings=shell` | the measured shells (footprint, eave, ridge) everywhere |

Lifts ending at a measured station end their ropes on its rope deck (stage 3 only).

### How the scene is made

- **Terrain**: swissALTI3D at 2 m, as 8×8 chunks with skirts, the SWISSIMAGE aerial draped on it.
  Road and rail corridors are carved into the terrain by the pipeline, river beds lowered, lakes flat (see [Rivers](#rivers)).
  Where facades line a street (within 6 m of its edge), the ground from the edge to the facades
  is carved flat at the road's height (the street space: pavements and forecourts), never below
  the facing building's lowest ground. The ground between the arms of a junction (the patch
  disc and the corner rays) is a filler: it never takes a node under a way's own carriageway or
  shoulder, so at a hairpin or a narrow junction no other height shows through the road.
- **Ground detail**: the aerial image is the ground colour; near the camera a fine grain only
  modulates its brightness (normalised to the material's mean, at most ±22–40 %), so it never
  contradicts the photo:
  - the shader classifies each aerial pixel: vegetation (excess green) gets the grass grain; grey,
    unsaturated ground gets the hard material of the land cover under it (asphalt, gravel, rock,
    cobbles) or the asphalt grain if that cover is vegetation; shadows, roofs and red-brown soil
    get nothing. So a lawn inside a residential polygon reads as grass and a farm lane in a meadow
    as grain, whatever the coarse land cover says;
  - `landcover.png` holds the ground feature index; each feature's rule decision (surfaces/ground/…)
    gives the hard material and its repeat. Patterned paving comes only from explicitly mapped
    ground (`place=square` → urban-square). The coarse `urban` land cover is a whole village or
    quarter (roofs, streets, yards, lawns), so it maps to `surfaces/ground/settlement`, which has
    no pattern (GPT gave it square and courtyard cobbles, which drew bricks over lawns and roofs);
  - each grain is two samples (the material at its scale plus a fine grain at 0.57× rotated 37°,
    blended by a slow 9 m noise), so the tile repeat does not show; it fades where the screen
    pixel footprint reaches the aerial pixel size (the photo has the detail there) and beyond
    90–180 m. Close up (under 6 m) the grain may take up to ±40 % (±22 % from 45 m), and the
    material's normal map tilts the terrain normal (within 20–70 m), so meadow, gravel and rock
    are not a flat print at bike height;
  - vegetation pixels get the meadow grass grain (the scanned CC0 meadow, tools/materials/cc0.json),
    except where the land cover is a natural floor (a ground material that is not road or
    vegetation: forest floor under forest, rock face on rock), which lies under the crowns and
    shrubs the photo shows; grey pixels on vegetation cover get the scanned asphalt grain;
  - patches finer than the photo's pixel (0.5–6 m noise): drier and lusher grass, darker and
    lighter stains on hard ground.
- **Ground near roads and open land** (explorer/ortho.ts, terrain.ts, meadow.ts):
  - the aerial image loses the ways the scene draws itself: the catalogue cross-section of every
    road and rail line (plus 0.8 m, soft edge) and every junction patch is cut out and filled from
    the ground around it (pull–push on canvases, tunnels excepted), so no photographed asphalt
    shows beside a modelled road;
  - pedestrian ways are not modelled (rules/roads.yaml) but painted: every way in
    `groundWays` is stroked into the photo in its decided surface's catalogue colour (soft edge).
    Paved ways cover the photo completely (its baked shadows and parked things would show
    otherwise) and are drawn 1.2 m wider than mapped (OSM lines lie off the photo, lanes and steps
    are paved wall to wall); unbound surfaces are painted at half strength at their width (the
    photo of a trail already shows it). The land-cover layer under a way becomes its surface's
    material: on paved ways the terrain shader draws that texture at full contrast with its
    relief close up (setts, slabs, asphalt as on a modelled road), on unbound ones it is the grain;
    no tufts grow on them;
  - verges, grass centres and grass banks of roads, junctions and rail (any sheet of the grass
    library material) are drawn with the terrain's own shading, the photo looked up by world
    position: the ground beside a road is the ground of the area, not a uniform green stripe;
  - open ground (ground surfaces of grass in the catalogue groups Grassland, Slope studies, Crops,
    Cultivation, Recreation) gets a shadow lift: pixels far darker than their 12 m neighbourhood or
    than the slot's typical lit luminance in this area are lifted (the photo's baked tree shadows);
  - every land-cover class is checked against its own photo colour in the area (`classColours`,
    at load, no data change: per library layer the median chroma of its lit pixels, the 75th
    percentile of the chroma distance as its spread, the 60th percentile luminance as its lit
    level). A strongly coloured pixel far outside the class's spread (cars, roofs, awnings and
    the red or green smears they leave where the photo was cleared of the ways, e.g. on unmapped
    paving in Basel) takes the class colour at its own brightness; grey pixels are kept, and so
    are leaf-green pixels on a class whose ground is not vegetation (lawns between houses). A pixel
    under half its class's lit level (slope and building shadows in the photo, dense canopy with
    no 3D trees: beside the Bellinzona track, under the Lausanne steps) is lifted towards 70 % of
    it. The same rule is applied to the coarse photo samples the delight below uses, so the
    delight does not bring the smear or the shade back. The class colours are looked up from a
    map per land-cover cell, blurred over about 8 m and filtered (`classColourMap`): with the
    class looked up per cell, the land-cover grid's staircase showed on steep banks, where the
    photo is stretched down the slope, as large teeth of light and dark (Bellinzona's rail
    cutting). The check costs no measurable frame time (A/B in one session, zurich-park and
    bergun-street: within ±1 ms noise both ways);
  - every ground but paved ways is delit (ground detail on): the photo keeps its colour at about
    25 m and its brightness at about 100 m (or the slot's typical lit level on open ground, if
    brighter); finer contrast is compressed, darks much more than lights. Shade wider than 25 m
    takes the colour at 100 m, open ground in a fully shaded neighbourhood takes its slot's
    typical lit colour, and blue never exceeds the larger of red and green (shade in the photo is
    blue). Near the camera the grain and the scene's own light carry the detail. The bumps that
    stood out before were real swissALTI3D relief (the terrain is the DTM, checked against the raw
    tiles: median difference 0, only road and rail cuts differ), made heavier by baked shading;
  - the photo's own sun is divided out first: per area, the photo's log luminance (pixels of
    about 8 m) is fitted against the terrain normal by least squares (`photoSun`, at load, no
    data change), and its horizontal part (damped to 70 %, at most 1.5) gives a factor per pixel
    from the smooth terrain normal, so slopes facing the photo's sun are darkened, slopes facing
    away lightened (×0.55–2), and the scene's sun shades them again. Fitted gradients: Brusio
    (−0.36, 1.04), Zermatt (0.14, 1.49), Wengen (0.93, 0.37), Lausanne (−0.07, 0.26) (east,
    south). A toe keeps deep shade and dense canopy dark green instead of black (luminance
    √(L² + 0.05²));
  - steep ground (beyond about 35°, normal from screen derivatives) samples its grain and paved
    way colour on the three world planes (triplanar; a plane under 6 % weight is skipped) instead
    of stretching the top view down the slope; there the photo's contrast and the bump are
    dropped. A paved way steeper than about 16–28° is drawn as a flight of steps: dark risers
    (which also turn the normal downhill) and light nosings every 16 cm of height, within 90 m
    of the camera (Lausanne's stairs);
  - flowers come from the surface's catalogue scatter (flowered parts: rate × chance × 12, in
    patches, each colour in its own patches): 3D tufts and flowers within 24/34 m of the camera
    (instanced, world-anchored, only where the photo is green and not on paved ways; tufts take
    the photo's colour), procedural dots on the terrain beyond, fading to their mean colour.
    Green means vegetation: green over red and blue together and over blue alone, with chroma
    of at least about 10 % of the brightness, so grey and grey-cyan paving with a faint green
    cast (unmapped squares, the smears of the cleared ways) grows nothing; meadows keep their
    density (Wengen within 2 %).
- **Objects**: every placement is built through the registry with its seed, LOD, anchor and inputs.
  - Unique objects (buildings on their measured meshes or shells, roads, rail, rivers, lakes, hedges) are
    built once per LOD when first needed, nearest first, within a time budget per frame.
  - Lines are built flat by the generators and draped: every vertex is lifted to the height of the
    nearest point of its line (the road's own profile), so cross-sections stay level.
  - River areas are draped the same way on their flow reference (below); lakes stay flat.
  - At LOD 2 and 3, buildings, roads, rail and hedges of a 200 m cell are merged into one mesh per
    material (tints baked into vertex colours): every object of the cell settled at LOD 2 or 3,
    while finer objects of the same cell stay on their own beside the merged mesh. When the set
    of merged objects changes, the cell is merged again within the frame's build budget. (Before,
    one finer object kept its whole cell unmerged: Appenzell from 45 m drew 4165 calls, now 2233.)
  - Static objects have fixed matrices (`freeze`, explorer/objects.ts) and the scene does not
    auto-update its own matrix: three otherwise recomputed the world matrix of every object of
    the area (20 000 and more, hidden levels included) twice a frame, 4–7 ms of CPU in a town.
    Animated objects (lifts, water) keep three's automatic matrices.
  - The terrain height (`Heightfield.at`) is taken on the drawn terrain triangles, not
    bilinear, so trees, grass and roads meet the surface that is drawn.
  - Single trees and props are instanced: one template per (catalogue id, seed variant, inputs);
    trees use one template per 3 m height near the camera and one shared template far away,
    each instance scaled to its measured height.
- **Sky and light** (explorer/scene.ts, explorer/light/): the viewer's
  `sky/presets/summer-afternoon` environment; the far-terrain backdrop is left out (the area itself
  is the terrain). The world light (default; `#light=old` keeps the viewer's look):
  - sun shaded by the terrain and, beyond the shadow map, by the baked surface model of trees and
    buildings; indirect light from the sky dome (prefiltered, with a ground bounce and a veil of
    sun-coloured light that takes the saturated zenith blue out of the shade);
  - the indirect light is reduced by the terrain's sky view and by the depth under the canopy and
    roofs around (the surface model averaged over about 22 m), and the hidden part of the sky is
    replaced by the bounce of the lit surroundings (façades, slopes: a light, slightly warm
    albedo under part sun, part sky). Shade in a street is then a neutral, slightly warm grey;
  - ground facing away from the sun (a backlit slope, normal not near horizontal) gets more of
    that bounce in the lower part of its view, in proportion to how far it faces away: it looks
    across at ground that faces the sun (Brusio's valley wall against the light). Walls and
    sunlit ground are unchanged;
  - tone curve: Neutral's shoulder with a smaller toe (0.01 instead of 0.04 subtracted, quadratic
    below 0.02). Neutral's own toe crushed shade (outdoors 0.01–0.08 linear) and, subtracting the
    same amount from every channel, turned a cool dark grey navy;
  - the same at every quality level (`#quality=low|medium|high` changes the pixel ratio and the
    shadows only).
- **Surface albedos**: road surfaces carry about their real albedo (linear): new asphalt 0.08,
  worn asphalt 0.15, cracked 0.14, setts 0.17, concrete slabs 0.35. Kerbs and other block strips
  are mapped along their length (`Sheet.sweep(…, { uv: true })`, the `uv` projection), so the
  stone runs along the kerb on its faces.

Level-of-detail distances (m, at detail factor 1):

| Domain | LOD 0 up to | LOD 1 up to | LOD 2 up to | hidden past |
| --- | ---: | ---: | ---: | ---: |
| buildings | 60 | 180 | 400 | – |
| roads, rail | 60 | 220 | 500 | – |
| rivers | 80 | 300 | 900 | – |
| hedges | 50 | 180 | 400 | 1200 |
| trees | 45 | 170 | 650 | – |
| props, POIs | 30 | 90 | 260 | 400 |

Forest polygons are not filled with their ensemble: the measured single trees of Vegetation 3D
stand in for them.

### Rivers

Where OpenStreetMap maps a river as an area (`natural=water` + `water=river|stream|canal`, or the
older `waterway=riverbank`), that polygon is the water surface; elsewhere the waterway's centre
line is drawn as a ribbon. `world/pipeline/rivers.py`:

- **Level.** A centre line's water level is the terrain along it, never rising downstream,
  0.15 m below it; within 40 m of a lake it blends into the lake's level (no step where a river
  leaves or enters a lake). A river polygon has no single level: every point lies at the level of
  the nearest point of the centre lines inside it (of the biggest class there: river and canal
  before stream). Those centre-line parts are written with the polygon as `flow`; the Explorer
  lifts every vertex of the surface onto them and lets the ripples drift along them. Sloped water
  has no single mirror plane, so river areas, like waterways, get the sky colour instead of the
  planar reflection. A polygon without a centre line gets a flat level from its shore, like a lake.
- **Ground.** Under a river polygon the ground is carved 0.5 m below the local level at the shore,
  0.25 m deeper per metre inwards, at most 1.6 m. The surface is drawn half a terrain cell wider
  than the polygon (under the bank, where the carved ground rises between two terrain nodes), but
  not into a lake. Islands (holes) stay dry.
- **No double water.** Centre-line parts inside any water polygon (river or lake) are not drawn;
  lines entirely inside one are listed in `unplaced` as "inside a water area (its flow reference)".
- **Width of the ribbon** (waterways without a polygon), recorded as `widthM` and `widthFrom`:
  OSM `width` (`osm`), else a known large river by a word of its name (`name`: Rhein 80 m,
  Rhône and Aare 50–60 m, Reuss and Limmat 40 m, Ticino 35 m, Inn, Emme and Linth 25 m, Verzasca
  20 m, Albula 15 m, …), else
  the class (`class`: river 12 m, canal 6 m, stream 2.5 m, ditch and drain 1.2 m). The channel is
  carved to the same width. swissTLM3D is not read yet; aerial widths are not measured.

Tests: `tests/world.test.ts` (flow reference, nearest level), `tests/water.test.ts` (river area
mesh with islands), `world/tests/test_rivers.py` (widths, hidden centre lines, sloped level,
lake junction; `cd world && ~/venvs/osw-world/bin/python -m unittest discover -s tests`).

### Lifts

Mapped ropeways (`aerialway=cable_car|gondola|mixed_lift|chair_lift|t-bar|j-bar|platter|drag_lift|rope_tow|goods`)
are their own domain, `lifts` (world/pipeline/lifts.py, rules/transit-lifts.yaml):

- The line runs straight from the lower to the upper end (OSM draws aerialways uphill; the terrain
  decides when both ends lie in the area) and is clipped to the area.
- Its inputs carry the terrain under the line (`groundM`, 5 m steps), the mapped pylons
  (`aerialway=pylon` nodes on the way, `pylonsM`) and what stands at each end (`ends`).
  generators/transit/lift.ts puts the pylons on that ground, makes them taller until the rope
  clears it (10 m for a cable car, 6 m gondola, 5 m chairlift, 3.5 m T-bar), and adds a pylon
  where a span has none. The Explorer does not drape lifts.
- **Stations replace the building, 1:1.** The measured building nearest to a line end (within
  6 m) gets `lift` and `liftEnd`. For cable cars, gondolas and chairlifts, rules/buildings.yaml
  then builds it as the cable-car valley or mountain station on its own footprint, and the lift
  draws no terminal there. Drag lifts and material ropeways keep a plain building (their hut).
  Only an end with nothing mapped (`open`) gets the lift's own terminal; at the area edge (`cut`)
  the rope runs on.
- An `aerialway=station` node mapped inside its station building is moved 3 m in front of it,
  towards the nearest road, so its forecourt (benches, board, flags) stands outside. A station
  node belongs to the lift whose end is nearest (within 60 m, input `lift`); only cable car,
  gondola and chairlift stations get the forecourt (rules/pois.yaml), drag-lift stations none.
- Magic carpets (`aerialway=magic_carpet`) are conveyor belts lying on the ground
  (generators/transit/conveyor.ts, assets/transit/lift/magic-carpet): they follow the terrain in
  1 m steps, under an arched gallery. They have no stations. `zip_line` is listed as unplaced.
- A station building turns its rope side (the portal of GPT's station models) towards its own
  line: the pipeline passes the bearing the rope leaves in (`anchor.lineBearingDeg`), and the fit
  (generators/buildings/gpt/fit.ts) uses it instead of the street.

### Bridges

The terrain (swissALTI3D) is the ground with bridges removed, so a deck drawn straight between the
terrain at its two ends sags onto the road below it. world/pipeline/bridges.py does the same for
every bridge in every area:

- **Measured deck**: heights from swissSURFACE3D (the 0.5 m surface model, which still has the
  bridges), sampled along the centre line and across the deck, then a running median. Only the
  1 km tiles a bridge touches are downloaded. A deck is rejected when the samples are noisy (tree
  crowns over a footbridge), mostly missing, or more than 4 m off the ground at an abutment; it
  then runs straight between its ends (`bridges:measured`, `bridges:straight`). An end where
  bridge ways meet (a viaduct mapped in pieces, an interchange) is not an abutment: it is not
  checked against the ground, and a straight deck runs to the measured neighbour's height there.
- **Stacked decks**: where a bridge with a higher OSM `layer` passes over another, the surface
  model sees the upper deck; the lower deck's samples under it are skipped and interpolated.
- **Clearance**: where a deck crosses a way that is not on a bridge, it stays at least
  `CLEARANCE_M` above that way as drawn over its width (the free height plus the 0.4 m slab: road
  4.9 m, track or service 4.4, path 2.9, railway 5.9, tram 5.2, river 1.9, stream 1.2). A deck that
  is too low is lifted there to 0.15 m more than that (the profile fits above and below move by a
  decimetre or so), running out along the deck over a crest of its class's vertical curve radius,
  then at its grade (`bridges:raisedForClearance`); the profile fit keeps that shape.
- **Approaches**: the ways meeting a deck end ramp to it at their own grade (railway 3.5 %, tram
  6 %, road 8 %, track 10 %, path 12 %); roads through the junction network, whose node heights
  on a deck are the deck's.
- The ground under a deck is kept below it, as before.
- **One bridge, one structure**: OSM maps a town bridge as several ways (carriageway, tram
  tracks, pavements). Bridge ways inside the same OSM bridge outline (`man_made=bridge`, on its
  layer or at its deck height), or side by side (deck edges ≤ 1.5 m apart, parallel within 25°,
  heights within 1.5 m, over at least half of the shorter way), are one bridge
  (`bridges:groups`, `bridges:grouped`). Layer tags are not compared side by side (pavements
  often lack one); two mapped outlines side by side stay two bridges. The ways keep their own
  deck heights (levelling them across bent their profiles and approaches); the structure's deck
  lies under the lowest of them, smoothed, so ways a little higher read as kerbs.
- **Structure**: each bridge is a `bridges` feature (`br:<outline or way id>`): an axis (the
  longest way that is not a path or tram track, extended over all members) with deck heights, and
  the deck's extent left and right of it (`deckLeftM`, `deckRightM`; an outline widens it by at
  most 5 m). rules/road-structures.yaml decides it once from the main way's tags plus the
  outline's bridge tags (`bridge:structure`, name): deck, girders or arches, piers and abutments
  down to the measured height below the deck (`heightM`), railings on the outer edges only. The
  ways are drawn on top. Mapped beam bridges stay beam bridges; short rail bridges (≤ 25 m) are
  concrete beam bridges, longer ones in Graubünden stone arch viaducts, elsewhere steel trusses;
  tram tracks never make a railway truss.

### Tunnel portals

Every tunnel mouth (an end of a `tunnel=yes` railway or road where a drawn way of the same family
continues) gets a portal, `portals` feature `pt:<way>:<end>` (world/pipeline/portals.py; rules in
[infrastructure](domains/infrastructure.md#3-tunnel-portals)): the approach's carve stops 2.5 m
behind the mouth, a headwall with the opening stands at the mouth under one straight coping 2 to
4 m above the crown, and thin wing walls angled back into the slope retain the cut along the
approach, their tops sloping down to the ground; the ground in front of them and of the opening
is lowered to the way, the hillside behind them kept, and behind and above every wall cut down to its top, rising
from it at 1.5 m per metre. Build stats: `portals`, `portals:rail`, `portals:road`,
`portals:noWay`, `portals:cellsLowered`, `portals:cellsRetained`, `portals:cellsCut`.

### Profiles

Railways and roads change grade along vertical curves; heights read from the terrain alone are
noisy and dip at bridge ends. world/pipeline/profiles.py fits every railway and carriageway as one
line, the same everywhere:

- **Chains**: ways of one family (railways; roads) are joined where they continue (at a node, the
  straightest pair), across OSM pieces, bridges and switches.
- **Fit**: a smoothing spline through the terrain every 2 m (bridge decks weigh far more),
  stiffened until the curvature stays within the class's minimum vertical curve radius
  (`CURVE_R_M`: railway 1500 m, rack 400 m, funicular 300 m; motorway 2000 m down to service roads
  and tracks 80 m).
- **Terrain tolerance**: the line then leaves the terrain by at most `TOLERANCE_M` (roads 1 m,
  motorways 1.5 m, railways 6 m); larger differences are real changes of grade, which it follows.
  Exempt: the ramps up to a deck, the last 40 m before a tunnel portal (the hillside above is not
  the track's ground) and culverts (8 m either side of a waterway crossed without a bridge).
- **Grade**: every class has a steepest grade (`MAX_GRADE`: railway 7 %, rack 25 %, motorway 6 %,
  primary 10 % … tracks 25 %). Terrain the line could not climb, the parts outside the band
  between the highest grade-limited profile under the terrain and the lowest one over it, is not
  its ground: a hump it passes through (an underpass in an embankment), a gully it crosses on a
  fill, a slope where the mapped line lies a few metres off. The line spans it, straight between
  the ground on either side. Where the terrain's own climb over 60 m (a least-squares slope) is
  steeper than the class allows, that climb (+15 %) is the limit instead, up to the steepest the
  class is ever built (`MAX_CLIMB`: rack 50 %, railway 8 %, primary 14 %, minor roads 25 %,
  tracks 30 %): a rack railway up a 48 % mountainside follows it, a main road mapped across a
  36 % slope does not, and a hump a few tens of metres wide barely moves the trend.
- **Structures the terrain leaves out**: a steep stretch may be a ramp on a viaduct or behind a
  retaining wall that OSM does not tag as a bridge (swissALTI3D removes such structures too).
  From where the surface model (swissSURFACE3D) leaves the terrain to where it meets it again
  (within 300 m), the line takes the surface model if that is a smooth deck the class can climb
  (`profiles:onStructureM`); tree crowns, a cliff, or a surface that never meets the terrain
  again keep the stretch spanned.
- **Junctions stay on the ground**: a vertex where three or more road arms meet is never treated
  as terrain the line cannot climb; every road meeting there reaches it at grade. A road that
  cannot make the step next to a junction ramps steeply instead of burying the junction.
- **Rings**: a chain that ends where it starts (a roundabout) closes without a step; the
  difference is spread around it.
- **Order**: railways first, then roads by class, longest first; a later chain keeps the heights an
  earlier one set at shared vertices (switches, junctions, level crossings). Junction nodes take
  the fitted heights; an arm that still differs is blended to the node with a cosine over the
  length two vertical curves of its class need for the difference (at least 10 m).

Paths and street trams keep their own heights (paths follow the terrain, trams the road).

### Audit

`python -m pipeline.audit [area ...]` (from world/) checks every built area against these rules:

- `clearance`: bridge decks over the ways below;
- `curvature`: the vertical curve radius of every railway and road;
- `grade`: no railway or road steeper over 10 m than its class, or than its own climb over 60 m
  where that is steeper;
- `joints`: no jump in grade where two ways continue each other;
- `terrain`: no railway or road (not on a bridge) more than 3 m under the terrain over 20 m,
  except within 150 m of a tunnel portal (a cutting, a gallery); lines more than 6 m above it are
  counted (`terrain:floating`), not failed (ramps on structures OSM does not tag);
- `buildings`: no building standing in a road or railway (its drawn width), counted per class
  (`buildings:in-<class>`); canopies and passages are exempt (see Streets between buildings);
- `street`: the built terrain rises no more than 0.3 m above a drawn road, in the carriageway
  (`street:through`, the terrain showing through the road) or between its edge and the facades
  along it (`street:bank`, through the pavement); counted when 4 m or more of the road is affected.

Ways the rules do not model (`none` in rules/roads.yaml: pedestrian ways; not in
placements.json) are left out of every check; `--all-ways` checks them too.

It prints the worst places in local coordinates and exits with 1 when a check fails, so a fix is
measured across all areas, not at the one place someone looked. Besides the sample areas,
world/areas.json lists audit areas (`"set": "audit"`) spread over Switzerland for what the samples
do not have: the Bernina and Landwasser viaducts, the Gotthard loops and portals, the Pilatus and
Gornergrat rack railways, motorway interchanges, the rail yards and bridges of Basel, Geneva,
Lausanne, Bern and Winterthur.

### Streets between buildings

OpenStreetMap gives a street's line and class, rarely its width; the class's typical width drawn
through an old town runs into the houses. world/pipeline/facades.py fits the street to the
footprints instead, the same rule everywhere:

- **Width**: where a street has no `width` tag, rays left and right every few metres find the
  facades; the street takes the narrow end of the gap (20th percentile, minus 0.15 m on either
  side), never less than its class minimum. Pavements and verges shrink first, then the
  carriageway (`inputs.widthM`, `widthFrom: buildings`; generators/roads/profile.ts
  `mappedProfile`). Open streets keep their class profile; a tagged width is the carriageway.
  Where the gap varies along a street, its width follows it (`inputs.widthsM`, one width per
  point of the line): at each point the gap there (never below the class minimum, never above
  the class width), the narrowest within two points either side, averaged over the same window,
  so it is never wider than the gap at any point, right to the ends: a junction draws each arm
  at its end's width (world/junctions.ts). The generator draws it in stretches over which it varies by
  less than 0.2 m, each at its narrowest (generators/roads/profile.ts `widthStretches`); the
  audit's `buildings` check measures each segment at its own width.
- **Line**: where a facade is nearer than half the width (on one side, or both), the line moves
  away from it by what it needs, tapered over 6 m at the ends (a dead end is not bent at its tip:
  where it ends at a building it is cut instead, below); where the move fades out, the street
  narrows by what it did not move, down to its class's least width; where both are near, it runs in
  the middle. Moved only, a street keeps its own profile. Besides the rays, the nearest building
  in any direction counts on its side (a corner passed diagonally, a narrow building between two
  rays), and a building only a few metres long gets the full move, not a smoothed fraction.
- **Passages**: a path through a building (an arcade, a covered passage) is not drawn inside it:
  the part within a footprint (shrunk 0.3 m) is cut (`roads:passageM`). Minor streets (service,
  pedestrian, living street, track) likewise: their part inside a building is a drive-in, an
  underground car park or an arcade (`roads:driveInM`), however short. Residential and
  unclassified streets and sidings are cut only where they pass at least 3 m through a building
  (an arcade, a goods shed; `rail:driveInM`), not across a corner, which the line moves off
  instead, or where they end inside one. Such a street first moves off the facades over its whole
  piece, then is cut: the part it keeps has the line it had (a fresh fade towards the cut would
  bend its last metres). Its free end (no other road there) stops where it no longer fits: 0.5 m
  in front of a wall, or half the class's least width beside one (service 1.25 m), a driveway
  squeezed along a house on a slope ends there. Main roads are never cut. A cut end (at a building or at the area's edge) keeps no vertex within 0.25 m of it: a
  stub of a few centimetres, rounded when written, would turn the line by degrees.
- **Roofs over ways**: footprints mapped `building=roof`, or covering a railway by more than 60 %
  (platform roofs, train sheds), are canopies (assets/buildings/generic/canopy: posts and a roof,
  open on all sides) instead of a closed house over the tracks.

The audit's `buildings` check measures what is left.

**Footprints are the walls** (world/pipeline/buildings.py `_footprint`): the floor's outline when
the shell has one; otherwise a horizontal cut through the walls 1 m below the lowest eave, so a
roof that overhangs the walls (swisstopo's single-sheet roofs, as in Bergün) does not widen the
building. Loose ends of the cut within 1 m are joined, and a single open chain (a wall shared with
an attached neighbour is not in the mesh) is closed by the line between its ends. When the cut
gives no plausible outline (50–102 % of the roof's), the roof outline less 0.4 m is kept as before.
Shops and wall amenities (world/pipeline/points.py `onto_facade`) go onto the street wall of the
building they are mapped in, or of the nearest building within 2.5 m when mapped on the pavement
in front of it.

### Junctions

OpenStreetMap draws every road on its own; where roads meet they share a node. Drawn one by one,
each road's verge, kerb and pavement would lie across the other carriageways. Junctions are
built in two steps:

- **Graph** (`world/pipeline/junctions.py`, called from `ways.py`). Carriageways (roads with a
  default width, not paths, areas or tunnels) are counted per node (a way's end counts once, an
  inner node twice). Ways are split at every node with three or more carriageway ends; each edge
  end at a shared node takes the node's height, blended into the road's own profile over 10 m, so
  the arms meet without a step. One `junctions` feature per node lists its arms (`arms`: edge fid
  and which end); a joint of two ways becomes a junction when it bends by more than 25° or the
  road class changes. Paths and tram lines are not arms; street trams take the height of the
  road they lie on. The ground under a junction is carved like a road: a disc at the node and,
  between neighbouring arms, a fan of rays whose height blends the two arms' heights (the nearer
  arm weighing more).
- **Geometry** (`world/junctions.ts`, at place time, because the widths come from the profiles
  the rules choose). Arms are sorted by angle; for each pair of neighbours the facing carriageway
  edges are intersected and rounded with a fillet (radius 4 m for residential and service roads,
  6 m for tertiary and secondary, 9 m for primary and trunk, smaller where the arms are short or
  the angle is acute; straight across at 165–195°, round the node on the back of a bend). Each arm
  is trimmed to where its corners end (at least 1 m, at most 20 m, at most its share of an edge
  that has a junction at both ends). Junctions whose trims would overlap (less than the edge
  between them, within 14 m) are merged into one patch; the edges between them are absorbed, as are
  stubs shorter than their junction. The patch outline runs mouth, corner, mouth, …. A merged
  cluster, an outline that crosses itself, or one covering more than 1.6 times its carriageways
  becomes instead the union of pieces (`union` in the stats): each arm's carriageway up to its
  mouth, the absorbed edges, a disc at each node (no wider than the nearest mouth) and the
  fillet corners; corner kerbs and verges stay where they do not lie on another piece. Two arms
  of a sharp fork (under 45°) that part at different heights (more than 15 % across) are left open:
  they overlap near the node instead of twisting the patch.
- **Heights.** A 1 m height grid (`inputs.junction.grid`) covers the patch: every arm (up to a
  little past its mouth) and every absorbed edge gives the height of its surface beside a point,
  the nearest weighing most, so the patch takes each arm's height at its mouth and blends between
  them. The generator cuts the patch into grid cells (1 m at LOD 0, 2, 4, 8 m further out; exactly
  along the outline, by refined marching squares for a union) so the surface follows the grid
  rather than spanning the junction with a few large triangles. The Explorer then lifts patches
  and road cross-sections wherever the terrain mesh would rise within 3 cm of them
  (`GROUND_CLEAR_M`, explorer/objects.ts); for roads the terrain is taken as its highest point
  within a metre of each vertex, so it does not poke through between two road vertices (dark
  terrain patches on gravel tracks).
- **Drawing.** The junction placement (`assets/structures/t-junction` or `four-way-junction`,
  rules/junctions.yaml) carries the layout in `inputs.junction` (outline with heights, arms with
  their mouths, corners with the side elements both arms share) and an `area` anchor; the
  generator (`generators/roads/junction.ts`) then draws the patch in the main arm's surface, the
  corner kerbs, pavements and verges (only those both arms have, narrowed to what fits) and
  give-way lines on the lower arms where a road of tertiary class or above passes. The showroom
  (no area anchor) draws the catalogue junctions as before. Trimmed roads (`inputs.trimM`) end flush
  at the mouth with markings stopping there.
- **Side clipping.** Verges, pavements and roadside posts of every road are cut where they would
  lie on another carriageway, a junction patch or an embedded tram track at the same level (within
  1.5 m height): `inputs.sideReach` gives, per side, the stretches and the room left. This also
  handles carriageways that touch without a shared node (dual carriageways, parallel streets).

Tests: `tests/junctions.test.ts` (T, X, acute Y, five arms, two junctions 6 m apart merging,
dual-carriageway verge clip, a T on a slope, a cluster as a union; patch and roads covering the
carriageways without gap or overlap; the patch mesh covering its outline or union).
Known limits: tram-only reservations between carriageways (Zürich Central) show the aerial
image; in clusters a corner piece can lie over the start of another arm (same surface, the patch
a few millimetres above); profile widths ignore OSM `lanes`; no zebra crossings yet.

`window.osw` offers hooks for scripted screenshots: `osw.ready()`, `osw.look(ex, ez, eyeAboveGround,
tx, tz, targetAboveGround)`, `osw.camera('x,y,z,yaw,pitch')`, `osw.pick(px, py)`, `osw.stats()`.

## Package format

`world/out/<area>/`:

| File | Content |
| --- | --- |
| `manifest.json` | `format: "osw-area"`, id, name, region, canton, LV95 origin (the area centre), bounds, `baseM` (height of local y = 0), terrain grid info, attribution, timings |
| `terrain.bin` | heights (after carving) as uint16 little-endian, row-major from north-west, height a.s.l. = `minM + value × scaleM` (`manifest.terrain`: cols, rows, stepM, minM, scaleM) |
| `ortho.jpg` | aerial texture over the whole area, north up |
| `landcover.png` | ground feature index + 1 per pixel (RGB 24 bit, 0 = background) |
| `features.json` | what the pipeline measured (`format: "osw-features"`) |
| `placements.json` | what the rules decided (`format: "osw-placements"`) |
| `meshes.bin`, `meshes.json` | the measured swissBUILDINGS3D triangles (float32 x y z in the local frame) and their index by building fid (`format: "osw-literal-meshes"`) |
| `ground.bin` | the terrain around each measured building on a 1 m grid (float32; `meshes.json` `ground`: fid → first value, x0, z0, nx, nz) |
| `links.json` | what each measured building serves (`format: "osw-literal-links"`: `links` rope / rail, `liftEnds`, `liftWalls`; `stats`: buildings with and without a mesh), by world/place.ts |

Local frame: x = east − E₀, z = −(north − N₀) (south), y = height − `baseM`, in metres.

### Features (`features.json`)

One entry per real object, written by the Python pipeline:

```json
{
  "fid": "b:37F17730-…",          // stable id: b: building, r: road, t: tree, p: OSM node, …
  "domain": "buildings",           // buildings | roads | rail | waterways | water | ground | trees | hedges | points
  "source": { "egid": "3103996", "swissbuildings3d": "…" },
  "seed": 3513892133,              // from the source id, stable between builds
  "at": [-0.8, 81.1, 8.5],         // local frame
  "yaw": 0,
  "inputs": { "region": "grisons", "use": "hotel", "year": 1900, "floors": 3, "eaveM": 11.33, … },
  "anchor": { "type": "building", "footprint": [[x, z], …], "eaveM": 11.33, "ridgeM": 15.31, "roof": "gable", "ridgeAngle": 0.4 }
}
```

Lines (roads, rail, waterways, hedges) carry `line: [[x, y, z], …]` relative to `at`, with the
heights of the carved profile; areas (water, ground) carry `ring: [[x, z], …]`, water areas may
carry `holes` (islands, rings like `ring`) and river areas `flow: [[[x, y, z], …], …]`, the centre
lines inside them with their water level (relative to `at`; see [Rivers](#rivers)). Features that
cannot be placed (unsupported OSM objects, register entries without a building shell, waterways
inside a water polygon) are listed in `unplaced` with a reason.

### Placements (`placements.json`)

Written by `world/place.ts` with `placeFeatures()` from `world/format.ts`:

```json
{
  "fid": "b:37F17730-…",
  "domain": "buildings",
  "id": "assets/buildings/public/village-inn",          // catalogue id to build
  "rule": { "table": "rules/buildings.yaml", "domain": "buildings", "index": 44, "default": false },
  "extra": [ … ],                                      // further tables consulted (road surface; pois before props)
  "also": { "surface": "surfaces/roads/asphalt" },     // other named results of the decision
  "seed": 3513892133,
  "at": [-0.8, 81.1, 8.5],
  "yaw": 0,
  "inputs": { … },                                     // passed to the generator as `inputs`
  "anchor": { "type": "building", … },                 // or line (with "heights") or area (ring, holes)
  "heights": [ … ],
  "flow": [ … ]                                        // river areas: the flow reference (features.json)
}
```

Decision order per feature domain: buildings → `buildings`; roads → `roads` then `road-surface`;
rail → `transit`; waterways and lakes → `water-body`; ground → `ground` (and `vegetation` for
forest, orchard, heath, scrub); trees and hedges → `vegetation`; points → `pois`, then `props`
when the POI table says `assets/props/none`; bridges and tunnel portals → `road-structures`. A decision that names an id missing from the
catalogue, or "none", goes to `unplaced`. `checkPlacements()` checks a document (used by the tests
and on load).

`groundWays` (optional): the roads the rules give `none` (pedestrian ways) that lie on the ground
(not a bridge, tunnel, corridor, indoor, covered or below level 0), for the Explorer to paint:
`{ fid, surface, widthM, at, points }` with the decided road surface, the mapped or fitted width
(else the class default of world/pipeline/ways.py) and the line as [x, z] relative to `at`.

## Code

| Path | What |
| --- | --- |
| `world/areas.json` | the sample areas |
| `world/pipeline/` | Python: `build.py` (CLI), `fetch.py` (HTTP cache, STAC), `terrain.py`, `aerial.py`, `tiles3d.py` (swissBUILDINGS3D / Vegetation 3D tiles), `osm.py`, `register.py` (GWR), `buildings.py`, `ways.py`, `rivers.py` (water areas, river levels and widths), `landcover.py`, `trees.py`, `points.py`, `literal.py` (measured building meshes); `world/tests/` (unittest) |
| `world/format.ts` | feature and placement types, `placeFeatures`, `checkPlacements`, `summarise` |
| `world/place.ts`, `world/report.ts` | rules step and report |
| `world/literal-links.ts` | measured buildings' links (lift ropes, station tracks), written by place.ts |
| `explorer/` | `app.ts` (page, loading, inspect, help), `scene.ts` (renderer, sky, light), `terrain.ts`, `objects.ts` (LOD, cache, instancing, merging), `controls.ts` (map, fly, street), `motion.ts` (damping helpers) |
| `tests/world.test.ts`, `tests/explorer-motion.test.ts` | placement format and rule application; frame-rate independent motion |
