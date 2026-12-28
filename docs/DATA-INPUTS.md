# Data inputs for rules

Rules may only read what the open data really provides. Field names below are the ones rules use;
the world pipeline (openHomeCycling `tools/world`) fills them. Anything may be missing: every
rule table ends in a default.

## Everywhere

| Field | Meaning |
|---|---|
| `seed` | Stable 32-bit seed per object (variation, never a decision on its own) |
| `region` | Region slug from the municipality: `engadin`, `val-muestair`, `grisons`, `valais`, `bernese-oberland`, `central`, `appenzell`, `toggenburg`, `plateau-east`, `plateau-west`, `basel`, `jura`, `lemanic`, `lavaux`, `ticino`, `geneva`, `zurich-city`, `bern-city`, … |
| `canton` | Two-letter canton code (`GR`, `VS`, `BE`, …) |
| `municipality` | BFS municipality number |
| `elevationM` | Height above sea level |
| `slopeDeg`, `aspectDeg` | Terrain slope and aspect (0 = north) |
| `urban` | `town-centre`, `village`, `suburb`, `rural`, `alpine` (from building density) |
| `osm` | OSM tags of the feature, nested: `osm.highway`, `osm.surface`, `osm.natural`… |
| `tlm` | swissTLM3D attributes, nested: `tlm.objektart`, `tlm.belagsart`, `tlm.kunstbaute`… |

## Buildings

| Field | Source |
|---|---|
| `use` | Simplified from GWR GKAT/GKLAS: `house`, `apartment`, `farmhouse`, `barn`, `stable`, `hotel`, `church`, `chapel`, `school`, `station`, `industrial`, `commercial`, `office`, `garage`, `shed`, `public`, `hut`, `greenhouse`, `silo`, `other` |
| `gkat`, `gklas` | Raw GWR codes |
| `year` | GWR GBAUJ, or the middle of period GBAUP |
| `floors` | GWR GASTW |
| `dwellings` | GWR GANZWHG |
| `footprintM2`, `eaveM`, `ridgeM`, `lengthM`, `widthM` | swissBUILDINGS3D shell |
| `roof` | `flat`, `gable`, `hip`, `half-hip`, `mansard`, `shed`, `complex` (from roof faces) |
| `roofPitchDeg` | Mean roof pitch |
| `roofMaterial` | Measured from the air: `tiles`, `stone`, `metal`, `flat`, `copper`, `shingles`, `unknown` |
| `roofColour` | Measured hex |
| `attached` | Shares a wall with another building (row, old town) |
| `osm.building`, `osm.shop`, `osm.amenity` | Where mapped |

## Vegetation

| Field | Source |
|---|---|
| `heightM` | swisstopo vegetation height model (single trees) |
| `leaf` | `conifer` / `broadleaf` (forest mix rate + crown colour) |
| `crownColour` | Measured hex |
| `inForest` | Inside a TLM forest polygon |
| `forestMixPct` | NFI broadleaf share 0–100 |
| `osm.natural`, `osm.leaf_type`, `osm.species`, `osm.genus`, `osm.denotation` | Where mapped |
| `landcover` | Ground class around the tree |

## Ground

| Field | Source |
|---|---|
| `landcover` | TLM Bodenbedeckung + OSM landuse/natural, simplified: `meadow`, `pasture`, `alpine-meadow`, `forest`, `rock`, `scree`, `glacier`, `wetland`, `water`, `field`, `vineyard`, `orchard`, `garden`, `park`, `cemetery`, `sports`, `urban`, `industrial`, `railway`, `construction`, `gravel` |
| `osm.landuse`, `osm.crop`, `osm.leisure`, `osm.natural`, `osm.surface` | Where mapped |
| `aerialRgb`, `aerialBrightness` | Aerial photo colour at 0.4 m |
| `areaM2` | Area of the polygon (forests, fields, water) |
| `canopyHeightM` | Mean vegetation height in the polygon (young forest, clear-cut) |

## Water

| Field | Source |
|---|---|
| `tlm.objektart` | TLM water class (See, Fliessgewaesser, …) |
| `areaM2`, `widthM`, `gradePct`, `braided` | Geometry |
| `osm.water`, `osm.waterway`, `osm.natural`, `osm.man_made`, `osm.leisure` | Where mapped |
| `shore` | `gravel`, `reedbed`, `quay`, `rock`, `beach`, `grass` (TLM/OSM, else derived) |

## Roads and rail

| Field | Source |
|---|---|
| `osm.highway`, `osm.tracktype`, `osm.surface`, `osm.smoothness`, `osm.lanes`, `osm.width`, `osm.sidewalk`, `osm.cycleway`, `osm.maxspeed`, `osm.oneway`, `osm.bridge`, `osm.tunnel`, `osm.layer` | OSM |
| `tlm.objektart`, `tlm.belagsart`, `tlm.kunstbaute` | TLM roads (class, paving, bridge/tunnel/gallery) |
| `surfaceGuess` | `paved`/`gravel` from the aerial photo, when no tag |
| `widthM`, `gradePct`, `curvature` | Geometry |
| `osm.railway`, `osm.gauge`, `osm.electrified`, `osm.usage`, `osm.service`, `osm.rack` | OSM rail |
| `operator`, `route` | Timetable (GTFS) for rolling stock, metadata only |
| `osm.junction`, `osm.service`, `osm.footway`, `osm.sac_scale`, `osm.bicycle`, `osm.bridge:structure` | OSM |
| `lengthM` | Length of the way or structure (bridge spans) |

### Derived for signs (computed by the pipeline along each road)

| Field | Meaning |
|---|---|
| `maxspeedChange` | The speed limit changes here (new value); a value alone never places a sign |
| `maxspeedZone` | Start or end of a 30/20 zone |
| `placeBoundary` | `entry` / `exit` of a built-up place (name at runtime) |
| `junction` | Kind of junction ahead: `priority`, `give-way`, `stop`, `roundabout`, `signals` |
| `tunnelPortal` | `entry` / `exit` |
| `destinationSign`, `destinations.N` | Direction sign present, with up to N destinations (runtime text) |
| `streetNameSign` | A street-name sign belongs here (runtime text) |
| `trailMark` | `yellow`, `white-red-white`, `blue-white` hiking trail marking |

## Points

`osm.amenity`, `osm.shop`, `osm.tourism`, `osm.historic`, `osm.man_made`, `osm.highway`
(street_lamp, bus_stop, traffic_signals, crossing), `osm.barrier`, `osm.power`, `osm.aerialway`,
`osm.traffic_sign`, `osm.information`, `osm.name` (runtime text only), `osm.leisure`,
`osm.emergency`, `osm.shelter`, `osm.shelter_type`, `osm.waste`, `osm.vending`, `osm.craft`,
`osm.cuisine`, `osm.self_service`, `osm.mountain_pass`, `osm.building`, `osm.fee`,
`osm.voltage`, `osm.generator:source`, `osm.plant:source`, `osm.parking`, `osm.parking:lane`.
