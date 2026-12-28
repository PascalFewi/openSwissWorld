# Shared IDs and ownership

Each domain owns folders; only its owner creates or edits files there. Other domains may refer
to the IDs listed here before they exist: the owner must create every ID in its list, with
exactly that ID. If you need an ID from another domain that is not listed, refer to the closest
listed one and name the missing one in your report.

## Ownership

| Domain | Owns (catalogue/…) | Code and rules |
|---|---|---|
| **core** (coordinator) | `materials/` (except regional trims), `palettes/` | `core/`, `generators/core/`, `viewer/`, `scripts/`, `schemas/{base,material,trim,palette,surface,ensemble}` |
| **environment** (GPT 01, 02, 10) | `sky/`, `surfaces/ground/`, `biomes/`, `ensembles/ground/`, `ensembles/alpine/` | `generators/environment/`, `rules/ground.yaml`, `rules/sky.yaml` |
| **water** (GPT 03) | `surfaces/water/`, `assets/water/`, `ensembles/water/` | `generators/water/`, `rules/water.yaml` |
| **vegetation** (GPT 04) | `assets/vegetation/`, `assets/nature/`, `ensembles/forest/`, `ensembles/vegetation/` | `generators/vegetation/`, `rules/vegetation.yaml` |
| **roads** (GPT 05A, 05B) | `profiles/road/`, `surfaces/road/`, `assets/road/`, `assets/structures/`, `ensembles/road/` | `generators/roads/`, `rules/roads.yaml` |
| **roadside** (GPT 06, 07) | `parts/roadside/`, `assets/roadside/`, `assets/signs/`, `ensembles/roadside/` | `generators/roadside/`, `rules/roadside.yaml`, `rules/signs.yaml` |
| **buildings** (GPT 08) | `parts/building/`, `assets/buildings/`, `materials/trims/<region>/` (not `generic/`), `ensembles/village/` | `generators/buildings/`, `rules/buildings.yaml` |
| **transit** (GPT 09A, 09B) | `profiles/rail/`, `parts/rail/`, `assets/transit/`, `ensembles/rail/` | `generators/transit/`, `rules/transit.yaml` |
| **props** (new) | `assets/props/`, `assets/agriculture/`, `ensembles/farm/`, `ensembles/pois/`, `ensembles/street/` | `generators/props/`, `rules/props.yaml`, `rules/pois.yaml` |
| **life** (new) | `assets/animals/`, `assets/utilities/`, `assets/vehicles/`, `assets/rider/`, `ensembles/utilities/` | `generators/life/`, `rules/life.yaml` |

Schemas: each domain adds `schemas/<kind>.schema.json` for the kinds it introduces. Kind names
must be unique across domains; prefix if in doubt (`road-profile`, `rail-profile`).

## IDs others may rely on

### Materials (exist now)

`materials/wall/plaster`, `materials/timber/planks`, `materials/stone/masonry`,
`materials/roof/clay-tiles`, `materials/roof/stone-slabs`, `materials/metal/standing-seam`,
`materials/road/asphalt`, `materials/road/gravel`, `materials/road/cobbles`,
`materials/ground/grass`, `materials/ground/rock`,
`materials/trims/generic/window-4`, `materials/trims/generic/window-6`,
`materials/trims/generic/door-pair`, `materials/trims/generic/shutter-louvred`,
`materials/trims/generic/ornament-band`.
GPT layer numbers → IDs: `docs/gpt-material-layers.json`.

### Palettes (exist now)

`palettes/master/{ground,vegetation,walls,roofs,wood,stone,metal,road,water,sky,accents}` (named),
`palettes/architecture/{lime,aged,south,town,civic,sacred,modern,metal,stone,brick,panels,shutter,oxide,burgundy,green,timber,larch,honey,frame,trim,paint,red,cool,mineral,glass,film,base-stone,aged-oak}` (12 slots each).

### environment

`sky/presets/summer-afternoon` (the default light of the viewer),
`surfaces/ground/meadow`, `surfaces/ground/pasture`, `surfaces/ground/alpine-meadow`,
`surfaces/ground/forest-floor-conifer`, `surfaces/ground/forest-floor-broadleaf`,
`surfaces/ground/rock`, `surfaces/ground/scree`, `surfaces/ground/gravel`,
`surfaces/ground/sand`, `surfaces/ground/garden`, `surfaces/ground/urban-square`,
`surfaces/ground/courtyard`, `surfaces/ground/parking`, `surfaces/ground/wetland`.

### water

`surfaces/water/lake`, `surfaces/water/river`, `surfaces/water/stream`, `surfaces/water/shallows`,
`assets/water/jetty`, `assets/water/rowing-boat`.

### vegetation

Trees (`assets/vegetation/tree/…`): `norway-spruce`, `silver-fir`, `european-larch`,
`swiss-stone-pine`, `scots-pine`, `beech`, `oak`, `sycamore-maple`, `lime`, `birch`, `poplar`,
`willow`, `alder`, `sweet-chestnut`, `walnut`, `apple`, `pear`, `cherry`, `plane`,
`generic-conifer`, `generic-broadleaf`.
Shrubs (`assets/vegetation/shrub/…`): `hazel`, `elder`, `generic-bush`, `alpine-rose`, `juniper`.
Hedges (`assets/vegetation/hedge/…`): `mixed-field`, `thuja`, `beech`.
Ground plants (`assets/vegetation/ground-plant/…`): `grass-tufts`, `tall-verge-grass`,
`meadow-flowers`, `alpine-flowers`, `ferns`, `reeds`, `geranium-box`.
Nature (`assets/nature/…`): `boulder`, `stones`, `log`, `stump`.
Ensembles: `ensembles/forest/edge`, `ensembles/forest/interior`, `ensembles/vegetation/verge`.

### roads

`profiles/road/main-road`, `profiles/road/village-road`, `profiles/road/farm-track-grade-2`,
`profiles/road/hiking-trail`, `surfaces/road/new-asphalt`, `surfaces/road/worn-asphalt`,
`surfaces/road/gravel`, `surfaces/road/stone-setts`, `surfaces/road/river-cobbles`,
`assets/structures/road-portal`, `assets/structures/avalanche-gallery`,
`assets/structures/dry-stone-wall`.

### roadside

`assets/roadside/steel-guard-rail`, `assets/roadside/reflector-post`,
`assets/roadside/snow-pole`, `assets/roadside/timber-rail-fence`,
`assets/roadside/electric-pasture-fence`, `assets/roadside/field-gate`,
`assets/signs/village-entry`, `assets/signs/speed-50`, `assets/signs/hiking-fingerpost`,
`assets/signs/traffic-lights`.

### buildings

`assets/buildings/engadin/engadin-house`, `assets/buildings/agriculture/timber-barn`,
`assets/buildings/agriculture/field-hay-barn`, `assets/buildings/public/village-church`,
`assets/buildings/public/wayside-chapel`, `assets/buildings/public/railway-station`,
`assets/buildings/public/village-inn`, `assets/buildings/generic/fallback`.

### transit

`profiles/rail/standard-gauge`, `profiles/rail/narrow-gauge`, `profiles/rail/street-tram`,
`assets/transit/platform-shelter`, `assets/transit/level-crossing`,
`assets/transit/rhb-allegra` (metadata operator only; artwork without logos).

### props

`assets/props/bench`, `assets/props/picnic-table`, `assets/props/fountain-trough`,
`assets/props/town-fountain`, `assets/props/street-lamp`, `assets/props/bus-stop-pole`,
`assets/props/bus-shelter`, `assets/props/waste-bin`, `assets/props/letter-box`,
`assets/props/bike-rack`, `assets/props/flagpole`, `assets/props/wayside-cross`,
`assets/props/woodpile`, `assets/agriculture/hay-bale-round`,
`assets/agriculture/hay-bale-wrapped`, `assets/agriculture/cattle-trough`,
`ensembles/farm/farmyard`, `ensembles/pois/pass-summit`, `ensembles/street/bus-stop`.

### life

`assets/animals/cow`, `assets/animals/goat`, `assets/animals/sheep`,
`assets/utilities/power-pole-wood`, `assets/utilities/pylon-high-voltage`,
`assets/vehicles/tractor`, `assets/vehicles/car-parked`, `assets/vehicles/mountain-bus`,
`assets/rider/road-cyclist`.
