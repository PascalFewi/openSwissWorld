# Sample regions

One real area per region, built from open data by the world pipeline and shown in the Explorer
([EXPLORER.md](EXPLORER.md)). The areas are defined in [`world/areas.json`](../world/areas.json);
the packages are built locally and are not part of the repository.

The notes below are from looking at each area in the Explorer (an overview and a street-level view)
and from the report. The generated part at the end comes from `node world/report.ts --write`.

## Gaps in every area

- **Line features without a rule table**: fences, walls, retaining walls, power lines, aerial ways
  (chair lifts, ski lifts), avalanche barriers and power generators are listed as unplaced.
  The catalogue has no domain for them yet.
- **Road junctions** are built from the road graph ([EXPLORER.md](EXPLORER.md#junctions)); tram
  reservations between carriageways show the aerial image.
- **Register entries without a 3D shell**: buildings registered in the GWR but missing from
  swissBUILDINGS3D (usually newer than the survey) are not placed; the aerial image then shows
  their roof flat on the ground.
- **Forest polygons** are not filled with their ensemble: the measured single trees of
  Vegetation 3D stand in for them. Trees take their species and leaf type from the aerial image
  and the forest mix rate, not from a survey.
- **Buildings without a register class** are classified by their size (`use` shed, garage, barn);
  the rest fall to the default building.
- **Points**: most OSM nodes that are neither a POI nor a prop (addresses, entrances, some shops
  without a matching ensemble) give "nothing to place".
- **Tunnels and culverts** are deliberately not drawn.

## Notes per region

| Region | Area | What reads well | Known gaps |
| --- | --- | --- | --- |
| Grisons | Bergün | stone houses and holiday flats along the main street, RhB line, larch and spruce forest | ski lifts and power lines unplaced; broadleaf trees far away look like bright lollipops |
| Engadin | Guarda | Engadin houses with sgraffito bands on the terrace, the switchbacks up from the valley | 25 avalanche barriers unplaced |
| Appenzell | Appenzell | shingled Appenzell houses along the lanes, scattered farms | 230 register entries without a shell (new estates); street level is the heaviest of the villages (about 30 ms) |
| Emmental | Trubschachen | Emmental farmhouses with large roofs, valley road and rail | 10 power generators (photovoltaic fields) unplaced |
| Bernese Oberland | Wengen | chalets, timber barns and hotels; rack railway | 20 retaining walls unplaced; the car-free lanes get ordinary road profiles (kerbs, markings) |
| Valais | Evolène | dark timber houses on stone bases, maiensäss huts on the slopes | densest tree cover: street level draws about 8000 calls |
| Lavaux | Epesses/Cully | vineyard slopes down to the lake, winegrower houses | the vineyard terrace walls are not modelled; steep streams render as white cascades |
| Ticino | Lavertezzo | rustici, the Verzasca with its boulders (from the terrain model), chestnut forest | most outbuildings have no register class and are typed by their size; the aerial image shows roofs of buildings without a shell on the ground |
| Jura | Saignelégier | Jura farmhouses, wooded pastures | 140 register entries without a shell; wooded pastures read as plain meadow with trees |
| Zürich | old town | old-town row houses, Gründerzeit blocks, pedestrian lanes | 1250 points with nothing to place, walls unplaced; street level is heavy (props and dense buildings) |

Rivers: where OSM maps a river polygon (the Limmat, the Inn at Guarda, Emme and Ilfis at
Trubschachen, the Borgne at Evolène, parts of the Verzasca) it is the water surface, sloped along
the centre line; elsewhere the centre line is a ribbon, as wide as OSM `width`, else a known river
by name (Verzasca 20 m, Albula 15 m, …), else its class (river 12 m, stream 2.5 m). See
[EXPLORER.md, Rivers](EXPLORER.md#rivers). No sample area has a river polygon meeting a lake.

<!-- report:start -->

| Area | Buildings | Building types | Buildings by default rule | Trees | Roads | Points | Placements | Unplaced | Build |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Airolo TI | 635 | 40 | 4 % | 10880 | 453 | 118 | 12375 | 277 | 8.6 s |
| Alpnachstad OW (Pilatus) | 311 | 32 | 1 % | 8319 | 254 | 39 | 9155 | 122 | 4.9 s |
| Appenzell AI | 1719 | 49 | 1 % | 2353 | 2149 | 247 | 7599 | 1348 | 27.2 s |
| Basel BS | 2980 | 47 | 2 % | 4047 | 2084 | 1639 | 11549 | 2156 | 49.9 s |
| Bellinzona TI | 1819 | 52 | 3 % | 4873 | 1194 | 423 | 9045 | 879 | 23.7 s |
| Bergün/Bravuogn GR | 623 | 40 | 2 % | 7719 | 448 | 191 | 9433 | 236 | 6.2 s |
| Bern Wankdorf BE | 1053 | 44 | 7 % | 3981 | 1751 | 747 | 8333 | 1164 | 20.4 s |
| Brig VS | 2303 | 51 | 7 % | 4119 | 1129 | 418 | 8722 | 617 | 17.6 s |
| Brusio GR (Bernina line) | 391 | 40 | 0 % | 0 | 253 | 70 | 984 | 141 | 7 s |
| Epesses/Cully VD (Lavaux) | 365 | 21 | 0 % | 5395 | 386 | 39 | 6488 | 184 | 6.1 s |
| Evolène VS | 747 | 34 | 0 % | 11803 | 348 | 29 | 13195 | 176 | 6.4 s |
| Filisur GR (Landwasser viaduct) | 354 | 34 | 0 % | 10284 | 273 | 71 | 11285 | 199 | 4.9 s |
| Genève Cornavin GE | 1901 | 52 | 18 % | 1785 | 4092 | 2888 | 11905 | 2953 | 63.4 s |
| Guarda GR (Lower Engadin) | 219 | 31 | 0 % | 8581 | 209 | 76 | 9383 | 155 | 3.2 s |
| Lausanne VD | 2442 | 52 | 14 % | 2987 | 3553 | 2198 | 12469 | 2359 | 52.7 s |
| Lavertezzo TI (Verzasca) | 360 | 24 | 0 % | 21754 | 106 | 31 | 22348 | 87 | 5 s |
| Saignelégier JU (Franches-Montagnes) | 789 | 43 | 3 % | 3057 | 459 | 107 | 4664 | 361 | 8.1 s |
| Saint-Ursanne JU | 396 | 39 | 2 % | 14654 | 296 | 107 | 15737 | 201 | 6.8 s |
| Trubschachen BE (Emmental) | 468 | 35 | 1 % | 9137 | 387 | 115 | 10360 | 198 | 8.4 s |
| Twann BE (Lake Biel) | 310 | 31 | 3 % | 9281 | 304 | 81 | 10166 | 225 | 6.6 s |
| Wassen UR (Gotthard) | 223 | 33 | 0 % | 16667 | 263 | 31 | 17402 | 156 | 5.6 s |
| Wengen BE (Bernese Oberland) | 826 | 36 | 1 % | 11007 | 290 | 130 | 12484 | 201 | 9.4 s |
| Winterthur ZH | 2343 | 50 | 2 % | 3813 | 2894 | 2341 | 12595 | 2510 | 45.7 s |
| Zermatt VS | 1821 | 43 | 7 % | 7528 | 532 | 398 | 10575 | 661 | 11.1 s |
| Zürich old town ZH | 1355 | 43 | 2 % | 672 | 2249 | 2328 | 7346 | 2093 | 48.6 s |

### Airolo TI (`airolo`, region `ticino`)

1600 m square · 12375 placements · 277 unplaced · pipeline 8.6 s + rules 0.6 s · built 2026-12-28 17:42

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 10880 |
| buildings | 635 |
| roads | 453 |
| junctions | 138 |
| points | 118 |
| ground | 79 |
| waterways | 24 |
| rail | 15 |
| bridges | 15 |
| vegetation-area | 13 |
| lifts | 3 |
| water | 2 |

<details><summary>buildings: 40 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/apartment-block-1950-1980` | 94 |
| `assets/buildings/city/terraced-houses` | 84 |
| `assets/buildings/city/detached-house-1930-1970` | 53 |
| `assets/buildings/city/detached-house-1970-2000` | 51 |
| `assets/buildings/agriculture/maiensaess-hut` | 47 |
| `assets/buildings/industry/carport` | 38 |
| `assets/buildings/ticino/ticino-village-house` | 38 |
| `assets/buildings/generic/fallback` | 28 |
| `assets/buildings/agriculture/timber-barn` | 28 |
| `assets/buildings/industry/industrial-hall` | 23 |
| `assets/buildings/industry/vehicle-workshop` | 22 |
| `assets/buildings/industry/garage` | 19 |
| `assets/buildings/agriculture/machine-shed` | 18 |
| `assets/buildings/ticino/rustico` | 15 |
| `assets/buildings/industry/substation` | 15 |
| `assets/buildings/industry/parking-garage` | 7 |
| `assets/buildings/city/modern-apartments` | 6 |
| `assets/buildings/public/modern-hotel` | 5 |
| `assets/buildings/industry/garden-house` | 5 |
| `assets/buildings/generic/canopy` | 4 |
| `assets/buildings/industry/sawmill` | 3 |
| `assets/buildings/industry/tool-shed` | 3 |
| `assets/buildings/public/village-inn` | 3 |
| `assets/buildings/public/school-historic` | 3 |
| `assets/buildings/public/fire-station` | 3 |
| `assets/buildings/city/supermarket` | 2 |
| `assets/buildings/city/office-old` | 2 |
| `assets/buildings/city/commercial-street-block` | 2 |
| `assets/buildings/public/grand-hotel` | 2 |
| `assets/buildings/city/modern-cube-house` | 2 |
| `assets/buildings/industry/cable-car-valley-station` | 1 |
| `assets/buildings/oldtown/old-town-row-house` | 1 |
| `assets/buildings/public/school-modern` | 1 |
| `assets/buildings/public/cemetery-chapel` | 1 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/public/town-hall` | 1 |
| `assets/buildings/industry/brick-factory` | 1 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/industry/logistics-warehouse` | 1 |
| `assets/buildings/public/wayside-chapel` | 1 |

</details>

<details><summary>trees: 7 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 7163 |
| `assets/vegetation/tree/beech` | 1604 |
| `assets/vegetation/tree/sycamore-maple` | 1043 |
| `assets/vegetation/tree/silver-fir` | 900 |
| `assets/vegetation/tree/generic-broadleaf` | 93 |
| `assets/vegetation/tree/lime` | 72 |
| `assets/vegetation/tree/plane` | 5 |

</details>

<details><summary>roads: 20 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/service-road` | 56 |
| `profiles/road/driveway` | 44 |
| `profiles/road/main-road` | 40 |
| `profiles/road/hiking-trail` | 39 |
| `profiles/road/secondary-road` | 36 |
| `profiles/road/steps-path` | 35 |
| `profiles/road/farm-track-grade-3` | 33 |
| `profiles/road/residential-street` | 32 |
| `profiles/road/village-road` | 30 |
| `profiles/road/footway` | 29 |
| `profiles/road/farm-track-grade-1` | 17 |
| `profiles/road/parking-aisle` | 10 |
| `profiles/road/farm-track-grade-4` | 9 |
| `profiles/road/sidewalk` | 9 |
| `profiles/road/pass-road` | 8 |
| `profiles/road/motorway` | 7 |
| `profiles/road/farm-track-grade-5` | 6 |
| `profiles/road/farm-track-grade-2` | 5 |
| `profiles/road/roundabout` | 5 |
| `profiles/road/cycleway` | 3 |

</details>

<details><summary>rail: 2 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 8 |
| `profiles/rail/standard-gauge-siding` | 7 |

</details>

<details><summary>waterways: 3 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 21 |
| `surfaces/water/stream` | 2 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/reservoir` | 2 |

</details>

<details><summary>ground: 14 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/parking` | 26 |
| `surfaces/ground/meadow` | 21 |
| `surfaces/ground/forest-floor-conifer` | 13 |
| `surfaces/ground/slope-shady` | 4 |
| `surfaces/ground/slope-sunny` | 3 |
| `surfaces/ground/scrub` | 3 |
| `surfaces/ground/construction` | 2 |
| `surfaces/ground/settlement` | 1 |
| `surfaces/ground/railway-yard` | 1 |
| `surfaces/ground/industrial-yard` | 1 |
| `surfaces/ground/schoolyard` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/park` | 1 |
| `surfaces/ground/sports-football` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 13 |

</details>

<details><summary>points: 31 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/street-lamp-mountain` | 15 |
| `assets/props/hydrant` | 12 |
| `assets/props/bench-park` | 10 |
| `ensembles/pois/shop-restaurant` | 8 |
| `ensembles/pois/shop-hairdresser` | 8 |
| `ensembles/street/bus-stop-pole` | 7 |
| `ensembles/pois/shop-grocery` | 6 |
| `assets/props/wayside-shrine` | 5 |
| `ensembles/pois/shop-generic` | 5 |
| `assets/props/drinking-tap` | 4 |
| `assets/props/street-lamp-old-town` | 4 |
| `assets/props/letter-box` | 3 |
| `assets/props/memorial` | 3 |
| `ensembles/pois/shop-bank` | 3 |
| `ensembles/pois/shop-bar` | 3 |
| `assets/props/waste-bin` | 3 |
| `assets/props/bench` | 2 |
| `ensembles/pois/shop-bakery` | 2 |
| `assets/props/bench-view` | 2 |
| `assets/props/fountain-trough-stone` | 2 |
| `ensembles/pois/shop-cafe` | 1 |
| `assets/props/dog-waste-bin` | 1 |
| `ensembles/pois/cheese-dairy-front` | 1 |
| `ensembles/pois/shop-post-office` | 1 |
| `ensembles/pois/shop-pharmacy` | 1 |
| `assets/props/parking-meter` | 1 |
| `ensembles/pois/cable-car-forecourt` | 1 |
| `assets/props/information-board` | 1 |
| `ensembles/pois/shop-bike` | 1 |
| `assets/props/bike-rack` | 1 |
| `assets/props/picnic-table` | 1 |

</details>

<details><summary>lifts: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/transit/lift/aerial-tramway` | 1 |
| `assets/transit/lift/t-bar-lift` | 1 |
| `assets/transit/lift/magic-carpet` | 1 |

</details>

<details><summary>bridges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 15 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 28 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 13 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 15 |
| rules/junctions.yaml → `assets/structures/t-junction` | 135 |
| rules/ground.yaml → `surfaces/ground/meadow` | 7 |
| rules/pois.yaml → `assets/props/none` | 77 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 123 |
| buildings: register entry without a 3D shell | 60 |
| waterways: tunnel or culvert (not drawn) | 14 |
| roads: tunnel or culvert (not drawn) | 13 |
| rail: tunnel or culvert (not drawn) | 7 |
| lines: no rule table for barrier=wall | 6 |
| lines: no rule table for power=catenary_portal | 4 |
| lines: no rule table for barrier=retaining_wall | 3 |
| lines: no rule table for barrier=fence | 3 |
| roads: stub shorter than the junction it leaves | 3 |
| lines: no rule table for power=line | 2 |
| roads: inside the merged junction j:268930085:115359628 | 2 |
| junctions: merged into junction j:268930085:115359628 | 2 |
| roads: inside the merged junction j:268933380:115367823 | 2 |
| junctions: merged into junction j:268933380:115367823 | 2 |
| roads: inside the merged junction j:268960632:115372987 | 2 |
| junctions: merged into junction j:268960632:115372987 | 2 |
| lines: no rule table for barrier=ditch | 1 |
| roads: inside a building (drive-in or passage) | 1 |
| lines: no rule table for barrier=guard_rail | 1 |
| roads: inside the merged junction j:268914774:115316389 | 1 |
| junctions: merged into junction j:268914774:115316389 | 1 |
| roads: inside the merged junction j:268921665:115319183 | 1 |
| junctions: merged into junction j:268921665:115319183 | 1 |
| roads: inside the merged junction j:268925115:115356897 | 1 |
| junctions: merged into junction j:268925115:115356897 | 1 |
| roads: inside the merged junction j:268935192:115362343 | 1 |
| junctions: merged into junction j:268935192:115362343 | 1 |
| roads: inside the merged junction j:268949903:115380844 | 1 |
| junctions: merged into junction j:268949903:115380844 | 1 |
| roads: inside the merged junction j:268957089:115331191 | 1 |
| junctions: merged into junction j:268957089:115331191 | 1 |
| roads: inside the merged junction j:268970225:115359366 | 1 |
| junctions: merged into junction j:268970225:115359366 | 1 |
| roads: inside the merged junction j:268977991:115360613 | 1 |
| junctions: merged into junction j:268977991:115360613 | 1 |
| roads: inside the merged junction j:268985631:115372341 | 1 |
| junctions: merged into junction j:268985631:115372341 | 1 |
| roads: inside the merged junction j:269015460:115377367 | 1 |
| junctions: merged into junction j:269015460:115377367 | 1 |
| roads: inside the merged junction j:269019117:115377145 | 1 |
| junctions: merged into junction j:269019117:115377145 | 1 |
| roads: inside the merged junction j:269041085:115369983 | 1 |
| junctions: merged into junction j:269041085:115369983 | 1 |

### Alpnachstad OW (Pilatus) (`alpnachstad`, region `central`)

1600 m square · 9155 placements · 122 unplaced · pipeline 4.9 s + rules 0.4 s · built 2026-12-28 17:42

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 8319 |
| buildings | 311 |
| roads | 254 |
| ground | 93 |
| junctions | 64 |
| points | 39 |
| bridges | 22 |
| rail | 20 |
| vegetation-area | 15 |
| waterways | 10 |
| hedges | 4 |
| water | 3 |
| lifts | 1 |

<details><summary>buildings: 32 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/agriculture/machine-shed` | 43 |
| `assets/buildings/industry/garage` | 42 |
| `assets/buildings/agriculture/timber-barn` | 35 |
| `assets/buildings/central/central-swiss-house` | 25 |
| `assets/buildings/city/terraced-houses` | 25 |
| `assets/buildings/city/detached-house-1970-2000` | 25 |
| `assets/buildings/city/modern-cube-house` | 20 |
| `assets/buildings/industry/carport` | 18 |
| `assets/buildings/city/modern-apartments` | 17 |
| `assets/buildings/city/detached-house-1930-1970` | 10 |
| `assets/buildings/industry/garden-house` | 5 |
| `assets/buildings/agriculture/spycher` | 5 |
| `assets/buildings/generic/canopy` | 5 |
| `assets/buildings/industry/vehicle-workshop` | 4 |
| `assets/buildings/public/museum` | 4 |
| `assets/buildings/city/apartment-block-1950-1980` | 3 |
| `assets/buildings/industry/brick-factory` | 3 |
| `assets/buildings/industry/boathouse` | 3 |
| `assets/buildings/oberland/oberland-chalet` | 2 |
| `assets/buildings/agriculture/field-hay-barn` | 2 |
| `assets/buildings/public/fire-station` | 2 |
| `assets/buildings/generic/fallback` | 2 |
| `assets/buildings/public/railway-station` | 2 |
| `assets/buildings/industry/bunker-chalet` | 1 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/industry/petrol-station` | 1 |
| `assets/buildings/industry/logistics-warehouse` | 1 |
| `assets/buildings/public/village-chapel` | 1 |
| `assets/buildings/city/commercial-street-block` | 1 |
| `assets/buildings/city/grunderzeit-block` | 1 |
| `assets/buildings/public/grand-hotel` | 1 |
| `assets/buildings/public/village-inn` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/beech` | 5699 |
| `assets/vegetation/tree/norway-spruce` | 1722 |
| `assets/vegetation/tree/silver-fir` | 536 |
| `assets/vegetation/tree/generic-broadleaf` | 268 |
| `assets/vegetation/tree/lime` | 81 |
| `assets/vegetation/tree/oak` | 13 |

</details>

<details><summary>roads: 14 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/main-road` | 46 |
| `profiles/road/service-road` | 42 |
| `profiles/road/hiking-trail` | 40 |
| `profiles/road/residential-street` | 31 |
| `profiles/road/farm-track-grade-1` | 24 |
| `profiles/road/village-road` | 21 |
| `profiles/road/farm-track-grade-3` | 13 |
| `profiles/road/footway` | 12 |
| `profiles/road/parking-aisle` | 8 |
| `profiles/road/cycleway` | 7 |
| `profiles/road/steps-path` | 4 |
| `profiles/road/driveway` | 3 |
| `profiles/road/farm-track-grade-2` | 2 |
| `profiles/road/farm-track-grade-4` | 1 |

</details>

<details><summary>rail: 2 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/narrow-gauge-electrified` | 11 |
| `profiles/rail/rack-railway-locher` | 9 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 6 |
| `surfaces/water/stream` | 4 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/lake` | 3 |

</details>

<details><summary>ground: 12 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/meadow` | 43 |
| `surfaces/ground/forest-floor-broadleaf` | 15 |
| `surfaces/ground/parking` | 12 |
| `surfaces/ground/railway-yard` | 6 |
| `surfaces/ground/slope-sunny` | 3 |
| `surfaces/ground/field-fallow` | 3 |
| `surfaces/ground/sports-tennis` | 3 |
| `surfaces/ground/settlement` | 2 |
| `surfaces/ground/sports-football` | 2 |
| `surfaces/ground/garden` | 2 |
| `surfaces/ground/rock` | 1 |
| `surfaces/ground/wetland` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 15 |

</details>

<details><summary>hedges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 4 |

</details>

<details><summary>points: 10 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 29 |
| `ensembles/pois/shop-generic` | 2 |
| `assets/props/bollard` | 1 |
| `ensembles/street/bus-stop-pole` | 1 |
| `assets/props/letter-box` | 1 |
| `assets/props/dog-waste-bin` | 1 |
| `assets/props/bike-rack` | 1 |
| `assets/props/parking-meter` | 1 |
| `ensembles/pois/shop-restaurant` | 1 |
| `assets/props/picnic-table` | 1 |

</details>

<details><summary>lifts: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/transit/lift/material-ropeway` | 1 |

</details>

<details><summary>bridges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 20 |
| `assets/structures/steel-truss-bridge` | 1 |
| `assets/structures/stone-arch-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 2 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 1 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 15 |
| rules/junctions.yaml → `assets/structures/t-junction` | 63 |
| rules/ground.yaml → `surfaces/ground/meadow` | 11 |
| rules/pois.yaml → `assets/props/none` | 36 |

**Unplaced**

| domain: reason | count |
|---|---:|
| buildings: register entry without a 3D shell | 27 |
| points: the rules give nothing to place (assets/props/none) | 27 |
| lines: no rule table for barrier=retaining_wall | 11 |
| roads: tunnel or culvert (not drawn) | 10 |
| lines: no rule table for barrier=guard_rail | 6 |
| roads: stub shorter than the junction it leaves | 6 |
| waterways: tunnel or culvert (not drawn) | 3 |
| roads: inside the merged junction j:266380528:120077567 | 3 |
| lines: no rule table for barrier=fence | 2 |
| lines: no rule table for barrier=jersey_barrier | 2 |
| junctions: merged into junction j:266380528:120077567 | 2 |
| roads: inside the merged junction j:266384182:120076690 | 2 |
| junctions: merged into junction j:266384182:120076690 | 2 |
| lines: no rule table for power=line | 1 |
| lines: no rule table for barrier=wall | 1 |
| roads: inside the merged junction j:266353561:120053585 | 1 |
| junctions: merged into junction j:266353561:120053585 | 1 |
| roads: inside the merged junction j:266372372:120048086 | 1 |
| junctions: merged into junction j:266372372:120048086 | 1 |
| roads: inside the merged junction j:266379072:120076272 | 1 |
| junctions: merged into junction j:266379072:120076272 | 1 |
| roads: inside the merged junction j:266380928:120027140 | 1 |
| junctions: merged into junction j:266380928:120027140 | 1 |
| roads: inside the merged junction j:266386352:120085095 | 1 |
| junctions: merged into junction j:266386352:120085095 | 1 |
| roads: inside the merged junction j:266387208:120026143 | 1 |
| junctions: merged into junction j:266387208:120026143 | 1 |
| roads: inside the merged junction j:266407859:120057537 | 1 |
| junctions: merged into junction j:266407859:120057537 | 1 |
| roads: inside the merged junction j:266420381:120054007 | 1 |
| junctions: merged into junction j:266420381:120054007 | 1 |
| roads: shorter than its junction trims | 1 |

### Appenzell AI (`appenzell`, region `appenzell`)

1600 m square · 7599 placements · 1348 unplaced · pipeline 27.2 s + rules 1 s · built 2026-12-28 17:42

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 2353 |
| roads | 2149 |
| buildings | 1719 |
| junctions | 615 |
| points | 247 |
| ground | 221 |
| hedges | 204 |
| rail | 32 |
| waterways | 27 |
| bridges | 22 |
| vegetation-area | 6 |
| water | 3 |
| lifts | 1 |

<details><summary>buildings: 49 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/appenzell/appenzell-house` | 398 |
| `assets/buildings/city/detached-house-1970-2000` | 233 |
| `assets/buildings/city/detached-house-1930-1970` | 202 |
| `assets/buildings/city/terraced-houses` | 176 |
| `assets/buildings/city/modern-apartments` | 133 |
| `assets/buildings/industry/garage` | 101 |
| `assets/buildings/city/apartment-block-1950-1980` | 95 |
| `assets/buildings/industry/carport` | 63 |
| `assets/buildings/industry/vehicle-workshop` | 39 |
| `assets/buildings/agriculture/timber-barn` | 39 |
| `assets/buildings/agriculture/machine-shed` | 25 |
| `assets/buildings/industry/garden-house` | 24 |
| `assets/buildings/public/village-inn` | 20 |
| `assets/buildings/generic/fallback` | 18 |
| `assets/buildings/industry/industrial-hall` | 16 |
| `assets/buildings/city/office-old` | 11 |
| `assets/buildings/city/modern-cube-house` | 10 |
| `assets/buildings/city/commercial-street-block` | 10 |
| `assets/buildings/public/museum` | 9 |
| `assets/buildings/generic/canopy` | 9 |
| `assets/buildings/oldtown/old-town-row-house` | 8 |
| `assets/buildings/industry/tool-shed` | 8 |
| `assets/buildings/public/school-historic` | 8 |
| `assets/buildings/city/glass-office` | 7 |
| `assets/buildings/industry/brick-factory` | 6 |
| `assets/buildings/industry/substation` | 5 |
| `assets/buildings/public/grand-hotel` | 5 |
| `assets/buildings/public/village-chapel` | 4 |
| `assets/buildings/public/school-modern` | 4 |
| `assets/buildings/public/fire-station` | 4 |
| `assets/buildings/city/supermarket` | 4 |
| `assets/buildings/public/town-hall` | 3 |
| `assets/buildings/public/hospital` | 3 |
| `assets/buildings/public/post-office` | 2 |
| `assets/buildings/public/modern-hotel` | 2 |
| `assets/buildings/industry/logistics-warehouse` | 2 |
| `assets/buildings/agriculture/field-hay-barn` | 1 |
| `assets/buildings/industry/power-station` | 1 |
| `assets/buildings/public/railway-station` | 1 |
| `assets/buildings/public/castle` | 1 |
| `assets/buildings/industry/petrol-station` | 1 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/public/church-modern` | 1 |
| `assets/buildings/public/village-church` | 1 |
| `assets/buildings/public/swimming-pool` | 1 |
| `assets/buildings/public/station-town` | 1 |
| `assets/buildings/public/sports-hall` | 1 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/industry/parking-garage` | 1 |

</details>

<details><summary>trees: 8 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 776 |
| `assets/vegetation/tree/lime` | 674 |
| `assets/vegetation/tree/beech` | 533 |
| `assets/vegetation/tree/silver-fir` | 268 |
| `assets/vegetation/tree/generic-broadleaf` | 91 |
| `assets/vegetation/tree/oak` | 6 |
| `assets/vegetation/tree/blue-spruce` | 3 |
| `assets/vegetation/tree/thuja` | 2 |

</details>

<details><summary>roads: 19 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/residential-street` | 494 |
| `profiles/road/footway` | 390 |
| `profiles/road/service-road` | 360 |
| `profiles/road/sidewalk` | 331 |
| `profiles/road/driveway` | 259 |
| `profiles/road/tertiary-road` | 62 |
| `profiles/road/parking-aisle` | 58 |
| `profiles/road/steps-path` | 45 |
| `profiles/road/hiking-trail` | 36 |
| `profiles/road/village-road` | 30 |
| `profiles/road/cycle-lane` | 20 |
| `profiles/road/pedestrian-zone` | 18 |
| `profiles/road/farm-track-grade-1` | 11 |
| `profiles/road/farm-track-grade-3` | 9 |
| `profiles/road/secondary-road` | 7 |
| `profiles/road/roundabout` | 6 |
| `profiles/road/old-town-lane` | 6 |
| `profiles/road/farm-track-grade-2` | 6 |
| `profiles/road/cycleway` | 1 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/narrow-gauge-electrified` | 32 |

</details>

<details><summary>waterways: 3 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/stream` | 13 |
| `surfaces/water/mountain-torrent` | 13 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 3 |

</details>

<details><summary>ground: 16 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/parking` | 133 |
| `surfaces/ground/meadow` | 24 |
| `surfaces/ground/park` | 14 |
| `surfaces/ground/sports-football` | 10 |
| `surfaces/ground/garden` | 10 |
| `surfaces/ground/settlement` | 7 |
| `surfaces/ground/forest-floor-broadleaf` | 6 |
| `surfaces/ground/schoolyard` | 3 |
| `surfaces/ground/sports-running-track` | 3 |
| `surfaces/ground/sports-tennis` | 3 |
| `surfaces/ground/industrial-yard` | 2 |
| `surfaces/ground/urban-square` | 2 |
| `surfaces/ground/slope-shady` | 1 |
| `surfaces/ground/railway-yard` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/construction` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 6 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 199 |
| `assets/vegetation/hedge/mixed-field` | 5 |

</details>

<details><summary>points: 31 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 72 |
| `assets/props/bench-park` | 42 |
| `ensembles/pois/shop-generic` | 17 |
| `assets/props/waste-bin` | 14 |
| `assets/props/bollard` | 14 |
| `ensembles/street/bus-stop-pole` | 12 |
| `assets/props/hydrant` | 10 |
| `assets/props/town-fountain` | 6 |
| `ensembles/pois/shop-grocery` | 5 |
| `ensembles/pois/shop-clothing` | 5 |
| `assets/props/bike-rack` | 5 |
| `ensembles/pois/shop-bakery` | 4 |
| `assets/props/letter-box` | 4 |
| `assets/props/dog-waste-bin` | 4 |
| `ensembles/pois/shop-hairdresser` | 4 |
| `ensembles/pois/shop-restaurant` | 3 |
| `ensembles/pois/shop-cafe` | 3 |
| `assets/props/fountain-trough-stone` | 3 |
| `ensembles/street/playground` | 3 |
| `ensembles/pois/shop-cheese` | 2 |
| `assets/props/information-board` | 2 |
| `assets/props/street-lamp-old-town` | 2 |
| `ensembles/pois/shop-butcher` | 2 |
| `assets/props/street-lamp` | 2 |
| `ensembles/street/bus-stop` | 1 |
| `ensembles/pois/shop-bike` | 1 |
| `assets/props/parking-meter` | 1 |
| `ensembles/pois/shop-kiosk` | 1 |
| `assets/props/parcel-box` | 1 |
| `ensembles/pois/shop-farm` | 1 |
| `assets/props/fountain-trough` | 1 |

</details>

<details><summary>lifts: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/transit/lift/t-bar-lift` | 1 |

</details>

<details><summary>bridges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 20 |
| `assets/structures/viaduct` | 1 |
| `assets/structures/stone-arch-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 18 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 50 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 19 |
| rules/junctions.yaml → `assets/structures/t-junction` | 580 |
| rules/ground.yaml → `surfaces/ground/meadow` | 8 |
| rules/pois.yaml → `assets/props/none` | 196 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 276 |
| buildings: register entry without a 3D shell | 230 |
| roads: stub shorter than the junction it leaves | 176 |
| roads: tunnel or culvert (not drawn) | 20 |
| junctions: fewer than two drawn arms | 17 |
| waterways: tunnel or culvert (not drawn) | 16 |
| roads: inside a building (drive-in or passage) | 9 |
| lines: no rule table for barrier=fence | 9 |
| roads: shorter than its junction trims | 8 |
| lines: no rule table for barrier=wall | 6 |
| lines: no rule table for power=line | 5 |
| roads: inside the merged junction j:274850137:124364950 | 4 |
| junctions: merged into junction j:274850137:124364950 | 4 |
| roads: inside the merged junction j:274892702:124351952 | 4 |
| junctions: merged into junction j:274892702:124351952 | 4 |
| lines: no rule table for power=substation | 3 |
| lines: no rule table for barrier=gate | 3 |
| roads: inside the merged junction j:274816355:124428091 | 3 |
| junctions: merged into junction j:274816355:124428091 | 3 |
| roads: inside the merged junction j:274848338:124376755 | 3 |
| junctions: merged into junction j:274848338:124376755 | 3 |
| roads: inside the merged junction j:274860101:124487903 | 3 |
| junctions: merged into junction j:274860101:124487903 | 3 |
| roads: inside the merged junction j:274874663:124367353 | 3 |
| junctions: merged into junction j:274874663:124367353 | 3 |
| roads: inside the merged junction j:274876722:124447249 | 3 |
| junctions: merged into junction j:274876722:124447249 | 3 |
| roads: inside the merged junction j:274882137:124352915 | 3 |
| junctions: merged into junction j:274882137:124352915 | 3 |
| roads: inside the merged junction j:274882490:124374007 | 3 |
| junctions: merged into junction j:274882490:124374007 | 3 |
| roads: inside the merged junction j:274882736:124414964 | 3 |
| roads: inside the merged junction j:274884998:124394848 | 3 |
| junctions: merged into junction j:274884998:124394848 | 3 |
| roads: inside the merged junction j:274885043:124376281 | 3 |
| junctions: merged into junction j:274885043:124376281 | 3 |
| roads: inside the merged junction j:274885718:124399480 | 3 |
| junctions: merged into junction j:274885718:124399480 | 3 |
| roads: inside the merged junction j:274889270:124416766 | 3 |
| junctions: merged into junction j:274889270:124416766 | 3 |
| roads: inside the merged junction j:274896608:124374564 | 3 |
| junctions: merged into junction j:274896608:124374564 | 3 |
| roads: inside the merged junction j:274899797:124352729 | 3 |
| junctions: merged into junction j:274899797:124352729 | 3 |
| roads: inside the merged junction j:274916113:124361729 | 3 |
| junctions: merged into junction j:274916113:124361729 | 3 |
| roads: inside the merged junction j:274920349:124343909 | 3 |
| junctions: merged into junction j:274920349:124343909 | 3 |
| roads: inside the merged junction j:274935428:124332023 | 3 |
| junctions: merged into junction j:274935428:124332023 | 3 |
| roads: inside the merged junction j:274941887:124440747 | 3 |
| junctions: merged into junction j:274941887:124440747 | 3 |
| roads: inside the merged junction j:274942109:124439943 | 3 |
| junctions: merged into junction j:274942109:124439943 | 3 |
| roads: inside the merged junction j:274950023:124332307 | 3 |
| junctions: merged into junction j:274950023:124332307 | 3 |
| roads: inside the merged junction j:274815671:124439214 | 2 |
| junctions: merged into junction j:274815671:124439214 | 2 |
| roads: inside the merged junction j:274818452:124425649 | 2 |
| junctions: merged into junction j:274818452:124425649 | 2 |
| roads: inside the merged junction j:274819360:124449126 | 2 |
| junctions: merged into junction j:274819360:124449126 | 2 |
| roads: inside the merged junction j:274827204:124423622 | 2 |
| junctions: merged into junction j:274827204:124423622 | 2 |
| roads: inside the merged junction j:274844051:124407271 | 2 |
| junctions: merged into junction j:274844051:124407271 | 2 |
| roads: inside the merged junction j:274850381:124447578 | 2 |
| junctions: merged into junction j:274850381:124447578 | 2 |
| roads: inside the merged junction j:274859678:124418835 | 2 |
| junctions: merged into junction j:274859678:124418835 | 2 |
| roads: inside the merged junction j:274861130:124367054 | 2 |
| junctions: merged into junction j:274861130:124367054 | 2 |
| roads: inside the merged junction j:274864157:124464094 | 2 |
| junctions: merged into junction j:274864157:124464094 | 2 |
| roads: inside the merged junction j:274866026:124445609 | 2 |
| junctions: merged into junction j:274866026:124445609 | 2 |
| roads: inside the merged junction j:274866618:124477386 | 2 |
| junctions: merged into junction j:274866618:124477386 | 2 |
| roads: inside the merged junction j:274867633:124418524 | 2 |
| junctions: merged into junction j:274867633:124418524 | 2 |
| roads: inside the merged junction j:274869518:124479422 | 2 |
| junctions: merged into junction j:274869518:124479422 | 2 |
| roads: inside the merged junction j:274870360:124453860 | 2 |
| junctions: merged into junction j:274870360:124453860 | 2 |
| roads: inside the merged junction j:274871271:124469265 | 2 |
| junctions: merged into junction j:274871271:124469265 | 2 |
| roads: inside the merged junction j:274874966:124469911 | 2 |
| junctions: merged into junction j:274874966:124469911 | 2 |
| roads: inside the merged junction j:274875055:124370450 | 2 |
| junctions: merged into junction j:274875055:124370450 | 2 |
| roads: inside the merged junction j:274876382:124446068 | 2 |
| junctions: merged into junction j:274876382:124446068 | 2 |
| roads: inside the merged junction j:274877076:124378921 | 2 |
| junctions: merged into junction j:274877076:124378921 | 2 |
| roads: inside the merged junction j:274877662:124484929 | 2 |
| junctions: merged into junction j:274877662:124484929 | 2 |
| roads: inside the merged junction j:274877923:124361218 | 2 |
| junctions: merged into junction j:274877923:124361218 | 2 |
| roads: inside the merged junction j:274878047:124391668 | 2 |
| junctions: merged into junction j:274878047:124391668 | 2 |
| roads: inside the merged junction j:274879306:124386579 | 2 |
| junctions: merged into junction j:274879306:124386579 | 2 |
| roads: inside the merged junction j:274879948:124472456 | 2 |
| junctions: merged into junction j:274879948:124472456 | 2 |
| roads: inside the merged junction j:274880002:124448096 | 2 |
| junctions: merged into junction j:274880002:124448096 | 2 |
| roads: inside the merged junction j:274881302:124399719 | 2 |
| junctions: merged into junction j:274881302:124399719 | 2 |
| roads: inside the merged junction j:274881983:124388785 | 2 |
| junctions: merged into junction j:274881983:124388785 | 2 |
| junctions: merged into junction j:274882736:124414964 | 2 |
| roads: inside the merged junction j:274882954:124459438 | 2 |
| junctions: merged into junction j:274882954:124459438 | 2 |
| roads: inside the merged junction j:274884573:124432585 | 2 |
| junctions: merged into junction j:274884573:124432585 | 2 |
| roads: inside the merged junction j:274886443:124397063 | 2 |
| junctions: merged into junction j:274886443:124397063 | 2 |
| roads: inside the merged junction j:274889536:124395881 | 2 |
| junctions: merged into junction j:274889536:124395881 | 2 |
| roads: inside the merged junction j:274889655:124391653 | 2 |
| junctions: merged into junction j:274889655:124391653 | 2 |
| roads: inside the merged junction j:274889715:124398432 | 2 |
| junctions: merged into junction j:274889715:124398432 | 2 |
| roads: inside the merged junction j:274890106:124408611 | 2 |
| junctions: merged into junction j:274890106:124408611 | 2 |
| roads: inside the merged junction j:274890657:124362779 | 2 |
| junctions: merged into junction j:274890657:124362779 | 2 |
| roads: inside the merged junction j:274895276:124452316 | 2 |
| junctions: merged into junction j:274895276:124452316 | 2 |
| roads: inside the merged junction j:274911069:124401332 | 2 |
| junctions: merged into junction j:274911069:124401332 | 2 |
| roads: inside the merged junction j:274922680:124342425 | 2 |
| junctions: merged into junction j:274922680:124342425 | 2 |
| roads: inside the merged junction j:274939733:124345641 | 2 |
| junctions: merged into junction j:274939733:124345641 | 2 |
| roads: inside the merged junction j:274941706:124449431 | 2 |
| junctions: merged into junction j:274941706:124449431 | 2 |
| roads: inside the merged junction j:274945788:124339006 | 2 |
| junctions: merged into junction j:274945788:124339006 | 2 |
| roads: inside the merged junction j:274956467:124331194 | 2 |
| junctions: merged into junction j:274956467:124331194 | 2 |
| roads: inside the merged junction j:274958361:124336876 | 2 |
| junctions: merged into junction j:274958361:124336876 | 2 |
| roads: inside the merged junction j:274959284:124388112 | 2 |
| junctions: merged into junction j:274959284:124388112 | 2 |
| roads: inside the merged junction j:274965744:124332098 | 2 |
| junctions: merged into junction j:274965744:124332098 | 2 |
| lines: no rule table for power=minor_line | 1 |
| roads: inside the merged junction j:274818359:124418377 | 1 |
| junctions: merged into junction j:274818359:124418377 | 1 |
| roads: inside the merged junction j:274820522:124447519 | 1 |
| junctions: merged into junction j:274820522:124447519 | 1 |
| roads: inside the merged junction j:274823794:124340289 | 1 |
| junctions: merged into junction j:274823794:124340289 | 1 |
| roads: inside the merged junction j:274827179:124375593 | 1 |
| junctions: merged into junction j:274827179:124375593 | 1 |
| roads: inside the merged junction j:274828855:124404872 | 1 |
| junctions: merged into junction j:274828855:124404872 | 1 |
| roads: inside the merged junction j:274830205:124385857 | 1 |
| junctions: merged into junction j:274830205:124385857 | 1 |
| roads: inside the merged junction j:274830498:124423651 | 1 |
| junctions: merged into junction j:274830498:124423651 | 1 |
| roads: inside the merged junction j:274832603:124406500 | 1 |
| junctions: merged into junction j:274832603:124406500 | 1 |
| roads: inside the merged junction j:274834113:124406797 | 1 |
| junctions: merged into junction j:274834113:124406797 | 1 |
| roads: inside the merged junction j:274835692:124418559 | 1 |
| junctions: merged into junction j:274835692:124418559 | 1 |
| roads: inside the merged junction j:274836098:124384948 | 1 |
| junctions: merged into junction j:274836098:124384948 | 1 |
| roads: inside the merged junction j:274838368:124467297 | 1 |
| junctions: merged into junction j:274838368:124467297 | 1 |
| roads: inside the merged junction j:274838883:124418603 | 1 |
| junctions: merged into junction j:274838883:124418603 | 1 |
| roads: inside the merged junction j:274838905:124407033 | 1 |
| junctions: merged into junction j:274838905:124407033 | 1 |
| roads: inside the merged junction j:274840049:124449059 | 1 |
| junctions: merged into junction j:274840049:124449059 | 1 |
| roads: inside the merged junction j:274841459:124407149 | 1 |
| junctions: merged into junction j:274841459:124407149 | 1 |
| roads: inside the merged junction j:274841993:124440084 | 1 |
| junctions: merged into junction j:274841993:124440084 | 1 |
| roads: inside the merged junction j:274842296:124418652 | 1 |
| junctions: merged into junction j:274842296:124418652 | 1 |
| roads: inside the merged junction j:274844154:124405561 | 1 |
| junctions: merged into junction j:274844154:124405561 | 1 |
| roads: inside the merged junction j:274845432:124416817 | 1 |
| junctions: merged into junction j:274845432:124416817 | 1 |
| roads: inside the merged junction j:274846067:124390414 | 1 |
| junctions: merged into junction j:274846067:124390414 | 1 |
| roads: inside the merged junction j:274847282:124373740 | 1 |
| junctions: merged into junction j:274847282:124373740 | 1 |
| roads: inside the merged junction j:274848423:124443336 | 1 |
| junctions: merged into junction j:274848423:124443336 | 1 |
| roads: inside the merged junction j:274848479:124472232 | 1 |
| junctions: merged into junction j:274848479:124472232 | 1 |
| roads: inside the merged junction j:274848617:124372868 | 1 |
| junctions: merged into junction j:274848617:124372868 | 1 |
| roads: inside the merged junction j:274851168:124371162 | 1 |
| junctions: merged into junction j:274851168:124371162 | 1 |
| roads: inside the merged junction j:274854245:124374658 | 1 |
| junctions: merged into junction j:274854245:124374658 | 1 |
| roads: inside the merged junction j:274855887:124409943 | 1 |
| junctions: merged into junction j:274855887:124409943 | 1 |
| roads: inside the merged junction j:274856072:124372275 | 1 |
| junctions: merged into junction j:274856072:124372275 | 1 |
| roads: inside the merged junction j:274856264:124402996 | 1 |
| junctions: merged into junction j:274856264:124402996 | 1 |
| roads: inside the merged junction j:274856641:124477942 | 1 |
| junctions: merged into junction j:274856641:124477942 | 1 |
| roads: inside the merged junction j:274856991:124464204 | 1 |
| junctions: merged into junction j:274856991:124464204 | 1 |
| roads: inside the merged junction j:274859116:124444303 | 1 |
| junctions: merged into junction j:274859116:124444303 | 1 |
| roads: inside the merged junction j:274862707:124476572 | 1 |
| junctions: merged into junction j:274862707:124476572 | 1 |
| roads: inside the merged junction j:274864525:124400260 | 1 |
| junctions: merged into junction j:274864525:124400260 | 1 |
| roads: inside the merged junction j:274864583:124474515 | 1 |
| junctions: merged into junction j:274864583:124474515 | 1 |
| roads: inside the merged junction j:274865712:124358520 | 1 |
| junctions: merged into junction j:274865712:124358520 | 1 |
| roads: inside the merged junction j:274865774:124484087 | 1 |
| junctions: merged into junction j:274865774:124484087 | 1 |
| roads: inside the merged junction j:274867756:124362840 | 1 |
| junctions: merged into junction j:274867756:124362840 | 1 |
| roads: inside the merged junction j:274868700:124369400 | 1 |
| junctions: merged into junction j:274868700:124369400 | 1 |
| roads: inside the merged junction j:274869142:124457429 | 1 |
| junctions: merged into junction j:274869142:124457429 | 1 |
| roads: inside the merged junction j:274869421:124473581 | 1 |
| junctions: merged into junction j:274869421:124473581 | 1 |
| roads: inside the merged junction j:274872205:124452845 | 1 |
| junctions: merged into junction j:274872205:124452845 | 1 |
| roads: inside the merged junction j:274872287:124489172 | 1 |
| junctions: merged into junction j:274872287:124489172 | 1 |
| roads: inside the merged junction j:274872310:124454739 | 1 |
| junctions: merged into junction j:274872310:124454739 | 1 |
| roads: inside the merged junction j:274872484:124361940 | 1 |
| junctions: merged into junction j:274872484:124361940 | 1 |
| roads: inside the merged junction j:274873513:124449813 | 1 |
| junctions: merged into junction j:274873513:124449813 | 1 |
| roads: inside the merged junction j:274873704:124364532 | 1 |
| junctions: merged into junction j:274873704:124364532 | 1 |
| roads: inside the merged junction j:274873739:124482267 | 1 |
| junctions: merged into junction j:274873739:124482267 | 1 |
| roads: inside the merged junction j:274873792:124444372 | 1 |
| junctions: merged into junction j:274873792:124444372 | 1 |
| roads: inside the merged junction j:274875177:124407909 | 1 |
| junctions: merged into junction j:274875177:124407909 | 1 |
| roads: inside the merged junction j:274876403:124412208 | 1 |
| junctions: merged into junction j:274876403:124412208 | 1 |
| roads: inside the merged junction j:274876712:124388897 | 1 |
| junctions: merged into junction j:274876712:124388897 | 1 |
| roads: inside the merged junction j:274877207:124356122 | 1 |
| junctions: merged into junction j:274877207:124356122 | 1 |
| roads: inside the merged junction j:274878205:124445886 | 1 |
| junctions: merged into junction j:274878205:124445886 | 1 |
| roads: inside the merged junction j:274878479:124407968 | 1 |
| junctions: merged into junction j:274878479:124407968 | 1 |
| roads: inside the merged junction j:274879098:124427155 | 1 |
| junctions: merged into junction j:274879098:124427155 | 1 |
| roads: inside the merged junction j:274879684:124359663 | 1 |
| junctions: merged into junction j:274879684:124359663 | 1 |
| roads: inside the merged junction j:274880882:124357739 | 1 |
| junctions: merged into junction j:274880882:124357739 | 1 |
| roads: inside the merged junction j:274881945:124413175 | 1 |
| junctions: merged into junction j:274881945:124413175 | 1 |
| roads: inside the merged junction j:274882121:124393369 | 1 |
| junctions: merged into junction j:274882121:124393369 | 1 |
| roads: inside the merged junction j:274882403:124481512 | 1 |
| junctions: merged into junction j:274882403:124481512 | 1 |
| roads: inside the merged junction j:274882470:124457722 | 1 |
| junctions: merged into junction j:274882470:124457722 | 1 |
| roads: inside the merged junction j:274883821:124379269 | 1 |
| junctions: merged into junction j:274883821:124379269 | 1 |
| roads: inside the merged junction j:274883899:124412220 | 1 |
| junctions: merged into junction j:274883899:124412220 | 1 |
| roads: inside the merged junction j:274884055:124442098 | 1 |
| junctions: merged into junction j:274884055:124442098 | 1 |
| roads: inside the merged junction j:274884346:124427796 | 1 |
| junctions: merged into junction j:274884346:124427796 | 1 |
| roads: inside the merged junction j:274884458:124414215 | 1 |
| junctions: merged into junction j:274884458:124414215 | 1 |
| roads: inside the merged junction j:274885594:124487572 | 1 |
| junctions: merged into junction j:274885594:124487572 | 1 |
| roads: inside the merged junction j:274885935:124434158 | 1 |
| junctions: merged into junction j:274885935:124434158 | 1 |
| roads: inside the merged junction j:274886369:124451055 | 1 |
| junctions: merged into junction j:274886369:124451055 | 1 |
| roads: inside the merged junction j:274886614:124344431 | 1 |
| junctions: merged into junction j:274886614:124344431 | 1 |
| roads: inside the merged junction j:274886663:124384339 | 1 |
| junctions: merged into junction j:274886663:124384339 | 1 |
| roads: inside the merged junction j:274888269:124355692 | 1 |
| junctions: merged into junction j:274888269:124355692 | 1 |
| roads: inside the merged junction j:274888425:124369655 | 1 |
| junctions: merged into junction j:274888425:124369655 | 1 |
| roads: inside the merged junction j:274890157:124342529 | 1 |
| junctions: merged into junction j:274890157:124342529 | 1 |
| roads: inside the merged junction j:274890736:124450990 | 1 |
| junctions: merged into junction j:274890736:124450990 | 1 |
| roads: inside the merged junction j:274891335:124378452 | 1 |
| junctions: merged into junction j:274891335:124378452 | 1 |
| roads: inside the merged junction j:274891971:124399698 | 1 |
| junctions: merged into junction j:274891971:124399698 | 1 |
| roads: inside the merged junction j:274892063:124475881 | 1 |
| junctions: merged into junction j:274892063:124475881 | 1 |
| roads: inside the merged junction j:274892838:124394048 | 1 |
| junctions: merged into junction j:274892838:124394048 | 1 |
| roads: inside the merged junction j:274892854:124341251 | 1 |
| junctions: merged into junction j:274892854:124341251 | 1 |
| roads: inside the merged junction j:274895898:124361152 | 1 |
| junctions: merged into junction j:274895898:124361152 | 1 |
| roads: inside the merged junction j:274897057:124410818 | 1 |
| junctions: merged into junction j:274897057:124410818 | 1 |
| roads: inside the merged junction j:274897075:124455801 | 1 |
| junctions: merged into junction j:274897075:124455801 | 1 |
| roads: inside the merged junction j:274897101:124408030 | 1 |
| junctions: merged into junction j:274897101:124408030 | 1 |
| roads: inside the merged junction j:274897383:124369257 | 1 |
| junctions: merged into junction j:274897383:124369257 | 1 |
| roads: inside the merged junction j:274898299:124363091 | 1 |
| junctions: merged into junction j:274898299:124363091 | 1 |
| roads: inside the merged junction j:274898972:124358063 | 1 |
| junctions: merged into junction j:274898972:124358063 | 1 |
| roads: inside the merged junction j:274899985:124367152 | 1 |
| junctions: merged into junction j:274899985:124367152 | 1 |
| roads: inside the merged junction j:274903487:124362174 | 1 |
| junctions: merged into junction j:274903487:124362174 | 1 |
| roads: inside the merged junction j:274905141:124388301 | 1 |
| junctions: merged into junction j:274905141:124388301 | 1 |
| roads: inside the merged junction j:274908798:124379093 | 1 |
| junctions: merged into junction j:274908798:124379093 | 1 |
| roads: inside the merged junction j:274909211:124412068 | 1 |
| junctions: merged into junction j:274909211:124412068 | 1 |
| roads: inside the merged junction j:274909271:124443547 | 1 |
| junctions: merged into junction j:274909271:124443547 | 1 |
| roads: inside the merged junction j:274911433:124411647 | 1 |
| junctions: merged into junction j:274911433:124411647 | 1 |
| roads: inside the merged junction j:274911530:124335044 | 1 |
| junctions: merged into junction j:274911530:124335044 | 1 |
| roads: inside the merged junction j:274912191:124370421 | 1 |
| junctions: merged into junction j:274912191:124370421 | 1 |
| roads: inside the merged junction j:274912639:124446717 | 1 |
| junctions: merged into junction j:274912639:124446717 | 1 |
| roads: inside the merged junction j:274914023:124469126 | 1 |
| junctions: merged into junction j:274914023:124469126 | 1 |
| roads: inside the merged junction j:274914393:124336455 | 1 |
| junctions: merged into junction j:274914393:124336455 | 1 |
| roads: inside the merged junction j:274915139:124394107 | 1 |
| junctions: merged into junction j:274915139:124394107 | 1 |
| roads: inside the merged junction j:274915481:124355403 | 1 |
| junctions: merged into junction j:274915481:124355403 | 1 |
| roads: inside the merged junction j:274916706:124408901 | 1 |
| junctions: merged into junction j:274916706:124408901 | 1 |
| roads: inside the merged junction j:274918018:124421307 | 1 |
| junctions: merged into junction j:274918018:124421307 | 1 |
| roads: inside the merged junction j:274919475:124334632 | 1 |
| junctions: merged into junction j:274919475:124334632 | 1 |
| roads: inside the merged junction j:274923985:124357193 | 1 |
| junctions: merged into junction j:274923985:124357193 | 1 |
| roads: inside the merged junction j:274924814:124402070 | 1 |
| junctions: merged into junction j:274924814:124402070 | 1 |
| roads: inside the merged junction j:274926485:124355567 | 1 |
| junctions: merged into junction j:274926485:124355567 | 1 |
| roads: inside the merged junction j:274932848:124429988 | 1 |
| junctions: merged into junction j:274932848:124429988 | 1 |
| roads: inside the merged junction j:274934270:124349728 | 1 |
| junctions: merged into junction j:274934270:124349728 | 1 |
| roads: inside the merged junction j:274938204:124433560 | 1 |
| junctions: merged into junction j:274938204:124433560 | 1 |
| roads: inside the merged junction j:274938434:124346655 | 1 |
| junctions: merged into junction j:274938434:124346655 | 1 |
| roads: inside the merged junction j:274940028:124382942 | 1 |
| junctions: merged into junction j:274940028:124382942 | 1 |
| roads: inside the merged junction j:274940414:124352230 | 1 |
| junctions: merged into junction j:274940414:124352230 | 1 |
| roads: inside the merged junction j:274941054:124338830 | 1 |
| junctions: merged into junction j:274941054:124338830 | 1 |
| roads: inside the merged junction j:274943741:124445285 | 1 |
| junctions: merged into junction j:274943741:124445285 | 1 |
| roads: inside the merged junction j:274945158:124397256 | 1 |
| junctions: merged into junction j:274945158:124397256 | 1 |
| roads: inside the merged junction j:274946202:124332556 | 1 |
| junctions: merged into junction j:274946202:124332556 | 1 |
| roads: inside the merged junction j:274949389:124338037 | 1 |
| junctions: merged into junction j:274949389:124338037 | 1 |
| roads: inside the merged junction j:274951713:124343266 | 1 |
| junctions: merged into junction j:274951713:124343266 | 1 |
| roads: inside the merged junction j:274953862:124360963 | 1 |
| junctions: merged into junction j:274953862:124360963 | 1 |
| roads: inside the merged junction j:274954514:124336832 | 1 |
| junctions: merged into junction j:274954514:124336832 | 1 |
| roads: inside the merged junction j:274957520:124407943 | 1 |
| junctions: merged into junction j:274957520:124407943 | 1 |
| roads: inside the merged junction j:274957828:124335636 | 1 |
| junctions: merged into junction j:274957828:124335636 | 1 |
| roads: inside the merged junction j:274963057:124333391 | 1 |
| junctions: merged into junction j:274963057:124333391 | 1 |
| roads: inside the merged junction j:274969266:124424293 | 1 |
| junctions: merged into junction j:274969266:124424293 | 1 |

### Basel BS (`basel`, region `basel`)

1600 m square · 11549 placements · 2156 unplaced · pipeline 49.9 s + rules 0.9 s · built 2026-12-28 17:43

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 4047 |
| buildings | 2980 |
| roads | 2084 |
| points | 1639 |
| junctions | 415 |
| ground | 199 |
| rail | 126 |
| bridges | 23 |
| hedges | 22 |
| waterways | 6 |
| water | 5 |
| vegetation-area | 3 |

<details><summary>buildings: 47 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/basel/basel-townhouse` | 926 |
| `assets/buildings/city/apartment-block-1950-1980` | 512 |
| `assets/buildings/city/grunderzeit-block` | 177 |
| `assets/buildings/oldtown/old-town-row-house` | 170 |
| `assets/buildings/city/commercial-street-block` | 123 |
| `assets/buildings/city/office-old` | 116 |
| `assets/buildings/city/terraced-houses` | 100 |
| `assets/buildings/public/village-inn` | 83 |
| `assets/buildings/city/modern-apartments` | 80 |
| `assets/buildings/city/detached-house-1930-1970` | 75 |
| `assets/buildings/generic/fallback` | 69 |
| `assets/buildings/city/glass-office` | 58 |
| `assets/buildings/public/school-historic` | 57 |
| `assets/buildings/industry/garden-house` | 49 |
| `assets/buildings/city/villa` | 31 |
| `assets/buildings/public/town-hall` | 30 |
| `assets/buildings/industry/carport` | 30 |
| `assets/buildings/public/grand-hotel` | 28 |
| `assets/buildings/public/post-office` | 27 |
| `assets/buildings/industry/vehicle-workshop` | 25 |
| `assets/buildings/industry/brick-factory` | 23 |
| `assets/buildings/public/museum` | 21 |
| `assets/buildings/public/school-modern` | 20 |
| `assets/buildings/city/heimatstil-villa` | 19 |
| `assets/buildings/city/estate-high-rise` | 18 |
| `assets/buildings/industry/garage` | 15 |
| `assets/buildings/public/village-church` | 14 |
| `assets/buildings/public/modern-hotel` | 13 |
| `assets/buildings/city/supermarket` | 10 |
| `assets/buildings/industry/tool-shed` | 7 |
| `assets/buildings/industry/parking-garage` | 6 |
| `assets/buildings/basel/basel-timber-house` | 6 |
| `assets/buildings/generic/canopy` | 6 |
| `assets/buildings/city/shopping-centre` | 6 |
| `assets/buildings/public/sports-hall` | 6 |
| `assets/buildings/public/hospital` | 5 |
| `assets/buildings/agriculture/machine-shed` | 3 |
| `assets/buildings/public/church-modern` | 3 |
| `assets/buildings/industry/industrial-hall` | 3 |
| `assets/buildings/public/village-chapel` | 2 |
| `assets/buildings/city/modern-cube-house` | 2 |
| `assets/buildings/public/wayside-chapel` | 1 |
| `assets/buildings/industry/substation` | 1 |
| `assets/buildings/agriculture/timber-barn` | 1 |
| `assets/buildings/industry/power-station` | 1 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/industry/petrol-station` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 2149 |
| `assets/vegetation/tree/beech` | 1128 |
| `assets/vegetation/tree/lime` | 451 |
| `assets/vegetation/tree/generic-broadleaf` | 238 |
| `assets/vegetation/tree/oak` | 70 |
| `assets/vegetation/tree/blue-spruce` | 11 |

</details>

<details><summary>roads: 18 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/footway` | 768 |
| `profiles/road/residential-street` | 253 |
| `profiles/road/sidewalk` | 152 |
| `profiles/road/steps-path` | 149 |
| `profiles/road/meeting-zone` | 124 |
| `profiles/road/secondary-road` | 111 |
| `profiles/road/service-road` | 92 |
| `profiles/road/pedestrian-zone` | 82 |
| `profiles/road/cycle-lane` | 67 |
| `profiles/road/village-road` | 54 |
| `profiles/road/hiking-trail` | 48 |
| `profiles/road/driveway` | 47 |
| `profiles/road/tertiary-road` | 40 |
| `profiles/road/cycleway` | 27 |
| `profiles/road/main-road` | 25 |
| `profiles/road/old-town-lane` | 23 |
| `profiles/road/roundabout` | 14 |
| `profiles/road/parking-aisle` | 8 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/street-tram` | 126 |

</details>

<details><summary>waterways: 3 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/stream` | 2 |
| `surfaces/water/river` | 2 |
| `surfaces/water/mountain-torrent` | 2 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 4 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 16 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/garden` | 39 |
| `surfaces/ground/meadow` | 35 |
| `surfaces/ground/park` | 30 |
| `surfaces/ground/parking` | 30 |
| `surfaces/ground/settlement` | 14 |
| `surfaces/ground/schoolyard` | 11 |
| `surfaces/ground/sports-football` | 7 |
| `surfaces/ground/scrub` | 7 |
| `surfaces/ground/construction` | 6 |
| `surfaces/ground/urban-square` | 5 |
| `surfaces/ground/slope-shady` | 5 |
| `surfaces/ground/sports-tennis` | 4 |
| `surfaces/ground/forest-floor-broadleaf` | 3 |
| `surfaces/ground/industrial-yard` | 1 |
| `surfaces/ground/sand` | 1 |
| `surfaces/ground/railway-yard` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 3 |

</details>

<details><summary>hedges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 10 |
| `assets/vegetation/hedge/thuja` | 7 |
| `ensembles/vegetation/avenue` | 5 |

</details>

<details><summary>points: 48 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/pois/shop-generic` | 287 |
| `assets/props/bench-park` | 284 |
| `ensembles/pois/shop-restaurant` | 153 |
| `ensembles/pois/shop-clothing` | 119 |
| `assets/props/drinking-tap` | 93 |
| `assets/props/bollard` | 80 |
| `ensembles/pois/shop-hairdresser` | 73 |
| `assets/props/waste-bin` | 54 |
| `ensembles/pois/shop-cafe` | 52 |
| `ensembles/pois/shop-bar` | 52 |
| `assets/props/letter-box` | 37 |
| `assets/props/bike-rack` | 33 |
| `assets/props/memorial` | 32 |
| `ensembles/pois/shop-grocery` | 28 |
| `ensembles/street/bus-stop-pole` | 27 |
| `assets/props/street-lamp-modern` | 26 |
| `ensembles/pois/shop-pharmacy` | 23 |
| `ensembles/pois/shop-bank` | 22 |
| `ensembles/pois/shop-kiosk` | 14 |
| `assets/props/town-fountain` | 14 |
| `ensembles/pois/shop-bakery` | 13 |
| `assets/props/street-lamp-old-town` | 13 |
| `ensembles/pois/shop-chocolate` | 10 |
| `ensembles/pois/shop-souvenir` | 9 |
| `ensembles/pois/shop-bike` | 9 |
| `assets/props/street-lamp` | 9 |
| `assets/props/bench` | 8 |
| `ensembles/street/school-forecourt` | 8 |
| `assets/props/phone-booth` | 7 |
| `assets/props/information-board` | 7 |
| `assets/props/hydrant` | 7 |
| `ensembles/pois/viewpoint` | 5 |
| `ensembles/street/parking-meter` | 4 |
| `ensembles/pois/shop-pizzeria` | 4 |
| `ensembles/pois/shop-post-office` | 3 |
| `assets/props/fountain-trough-stone` | 3 |
| `assets/props/parcel-box` | 3 |
| `assets/props/dog-waste-bin` | 2 |
| `assets/props/picnic-table` | 2 |
| `assets/props/parking-meter` | 2 |
| `ensembles/pois/chapel-bench-lime` | 1 |
| `ensembles/street/playground` | 1 |
| `assets/props/fountain-trough` | 1 |
| `assets/agriculture/cattle-trough` | 1 |
| `ensembles/pois/shop-butcher` | 1 |
| `assets/props/wayside-shrine` | 1 |
| `ensembles/pois/shop-cheese` | 1 |
| `ensembles/pois/shop-farm` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 12 |
| `assets/structures/stone-arch-bridge` | 11 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 69 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 30 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 9 |
| rules/junctions.yaml → `assets/structures/t-junction` | 347 |
| rules/ground.yaml → `surfaces/ground/meadow` | 22 |
| rules/pois.yaml → `assets/props/none` | 746 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 1316 |
| lines: no rule table for barrier=wall | 224 |
| buildings: register entry without a 3D shell | 133 |
| roads: tunnel or culvert (not drawn) | 88 |
| lines: no rule table for barrier=fence | 62 |
| roads: stub shorter than the junction it leaves | 51 |
| lines: no rule table for barrier=retaining_wall | 39 |
| lines: no rule table for barrier=city_wall | 5 |
| lines: no rule table for barrier=gate | 5 |
| roads: inside the merged junction j:261130867:126705995 | 5 |
| waterways: tunnel or culvert (not drawn) | 4 |
| waterways: inside a water area (its flow reference) | 4 |
| junctions: fewer than two drawn arms | 4 |
| junctions: merged into junction j:261130867:126705995 | 4 |
| roads: inside the merged junction j:261138680:126696644 | 4 |
| buildings: no usable footprint | 3 |
| junctions: merged into junction j:261138680:126696644 | 3 |
| roads: inside the merged junction j:261192222:126710486 | 3 |
| roads: inside the merged junction j:261214360:126793502 | 3 |
| roads: inside the merged junction j:261225490:126801982 | 3 |
| junctions: merged into junction j:261225490:126801982 | 3 |
| roads: inside the merged junction j:261234832:126782833 | 3 |
| junctions: merged into junction j:261234832:126782833 | 3 |
| roads: inside a building (drive-in or passage) | 2 |
| lines: no rule table for barrier=guard_rail | 2 |
| roads: inside the merged junction j:261117815:126670950 | 2 |
| junctions: merged into junction j:261117815:126670950 | 2 |
| roads: inside the merged junction j:261118160:126670166 | 2 |
| junctions: merged into junction j:261118160:126670166 | 2 |
| roads: inside the merged junction j:261127161:126726777 | 2 |
| junctions: merged into junction j:261127161:126726777 | 2 |
| roads: inside the merged junction j:261136643:126657694 | 2 |
| junctions: merged into junction j:261136643:126657694 | 2 |
| roads: inside the merged junction j:261139572:126703774 | 2 |
| junctions: merged into junction j:261139572:126703774 | 2 |
| roads: inside the merged junction j:261150370:126712224 | 2 |
| junctions: merged into junction j:261150370:126712224 | 2 |
| roads: inside the merged junction j:261154410:126700652 | 2 |
| junctions: merged into junction j:261154410:126700652 | 2 |
| roads: inside the merged junction j:261172871:126711846 | 2 |
| junctions: merged into junction j:261172871:126711846 | 2 |
| roads: inside the merged junction j:261174128:126712911 | 2 |
| junctions: merged into junction j:261174128:126712911 | 2 |
| roads: inside the merged junction j:261179372:126678202 | 2 |
| junctions: merged into junction j:261179372:126678202 | 2 |
| junctions: merged into junction j:261192222:126710486 | 2 |
| roads: inside the merged junction j:261200005:126762812 | 2 |
| junctions: merged into junction j:261200005:126762812 | 2 |
| junctions: merged into junction j:261214360:126793502 | 2 |
| roads: inside the merged junction j:261237777:126768744 | 2 |
| junctions: merged into junction j:261237777:126768744 | 2 |
| lines: no rule table for barrier=bollard | 1 |
| roads: inside the merged junction j:261097479:126729903 | 1 |
| junctions: merged into junction j:261097479:126729903 | 1 |
| roads: inside the merged junction j:261099991:126761851 | 1 |
| junctions: merged into junction j:261099991:126761851 | 1 |
| roads: inside the merged junction j:261101524:126734918 | 1 |
| junctions: merged into junction j:261101524:126734918 | 1 |
| roads: inside the merged junction j:261105840:126683236 | 1 |
| junctions: merged into junction j:261105840:126683236 | 1 |
| roads: inside the merged junction j:261106089:126704515 | 1 |
| junctions: merged into junction j:261106089:126704515 | 1 |
| roads: inside the merged junction j:261107580:126687107 | 1 |
| junctions: merged into junction j:261107580:126687107 | 1 |
| roads: inside the merged junction j:261108758:126697886 | 1 |
| junctions: merged into junction j:261108758:126697886 | 1 |
| roads: inside the merged junction j:261109405:126690906 | 1 |
| junctions: merged into junction j:261109405:126690906 | 1 |
| roads: inside the merged junction j:261110016:126697398 | 1 |
| junctions: merged into junction j:261110016:126697398 | 1 |
| roads: inside the merged junction j:261110830:126692867 | 1 |
| junctions: merged into junction j:261110830:126692867 | 1 |
| roads: inside the merged junction j:261111707:126732780 | 1 |
| junctions: merged into junction j:261111707:126732780 | 1 |
| roads: inside the merged junction j:261114928:126749324 | 1 |
| junctions: merged into junction j:261114928:126749324 | 1 |
| roads: inside the merged junction j:261114954:126743862 | 1 |
| junctions: merged into junction j:261114954:126743862 | 1 |
| roads: inside the merged junction j:261115284:126761272 | 1 |
| junctions: merged into junction j:261115284:126761272 | 1 |
| roads: inside the merged junction j:261115699:126669162 | 1 |
| junctions: merged into junction j:261115699:126669162 | 1 |
| roads: inside the merged junction j:261115899:126770344 | 1 |
| junctions: merged into junction j:261115899:126770344 | 1 |
| roads: inside the merged junction j:261117267:126669789 | 1 |
| junctions: merged into junction j:261117267:126669789 | 1 |
| roads: inside the merged junction j:261117708:126761108 | 1 |
| junctions: merged into junction j:261117708:126761108 | 1 |
| roads: inside the merged junction j:261117909:126717797 | 1 |
| junctions: merged into junction j:261117909:126717797 | 1 |
| roads: inside the merged junction j:261122188:126671804 | 1 |
| junctions: merged into junction j:261122188:126671804 | 1 |
| roads: inside the merged junction j:261122541:126769595 | 1 |
| junctions: merged into junction j:261122541:126769595 | 1 |
| roads: inside the merged junction j:261123760:126647066 | 1 |
| junctions: merged into junction j:261123760:126647066 | 1 |
| roads: inside the merged junction j:261126926:126706821 | 1 |
| junctions: merged into junction j:261126926:126706821 | 1 |
| roads: inside the merged junction j:261129975:126758220 | 1 |
| junctions: merged into junction j:261129975:126758220 | 1 |
| roads: inside the merged junction j:261134468:126717209 | 1 |
| junctions: merged into junction j:261134468:126717209 | 1 |
| roads: inside the merged junction j:261135048:126657677 | 1 |
| junctions: merged into junction j:261135048:126657677 | 1 |
| roads: inside the merged junction j:261135726:126711050 | 1 |
| junctions: merged into junction j:261135726:126711050 | 1 |
| roads: inside the merged junction j:261138256:126709955 | 1 |
| junctions: merged into junction j:261138256:126709955 | 1 |
| roads: inside the merged junction j:261143094:126662771 | 1 |
| junctions: merged into junction j:261143094:126662771 | 1 |
| roads: inside the merged junction j:261144277:126705565 | 1 |
| junctions: merged into junction j:261144277:126705565 | 1 |
| roads: inside the merged junction j:261145839:126717973 | 1 |
| junctions: merged into junction j:261145839:126717973 | 1 |
| roads: inside the merged junction j:261146056:126702530 | 1 |
| junctions: merged into junction j:261146056:126702530 | 1 |
| roads: inside the merged junction j:261149663:126687973 | 1 |
| junctions: merged into junction j:261149663:126687973 | 1 |
| roads: inside the merged junction j:261155066:126700349 | 1 |
| junctions: merged into junction j:261155066:126700349 | 1 |
| roads: inside the merged junction j:261159814:126710004 | 1 |
| junctions: merged into junction j:261159814:126710004 | 1 |
| roads: inside the merged junction j:261164610:126686825 | 1 |
| junctions: merged into junction j:261164610:126686825 | 1 |
| roads: inside the merged junction j:261164632:126648122 | 1 |
| junctions: merged into junction j:261164632:126648122 | 1 |
| roads: inside the merged junction j:261164896:126677095 | 1 |
| junctions: merged into junction j:261164896:126677095 | 1 |
| roads: inside the merged junction j:261177354:126693708 | 1 |
| junctions: merged into junction j:261177354:126693708 | 1 |
| roads: inside the merged junction j:261177979:126688963 | 1 |
| junctions: merged into junction j:261177979:126688963 | 1 |
| roads: inside the merged junction j:261178747:126673150 | 1 |
| junctions: merged into junction j:261178747:126673150 | 1 |
| roads: inside the merged junction j:261186601:126660760 | 1 |
| junctions: merged into junction j:261186601:126660760 | 1 |
| roads: inside the merged junction j:261187480:126676715 | 1 |
| junctions: merged into junction j:261187480:126676715 | 1 |
| roads: inside the merged junction j:261187702:126680298 | 1 |
| junctions: merged into junction j:261187702:126680298 | 1 |
| roads: inside the merged junction j:261190938:126665195 | 1 |
| junctions: merged into junction j:261190938:126665195 | 1 |
| roads: inside the merged junction j:261194066:126648630 | 1 |
| junctions: merged into junction j:261194066:126648630 | 1 |
| roads: inside the merged junction j:261199630:126759278 | 1 |
| junctions: merged into junction j:261199630:126759278 | 1 |
| roads: inside the merged junction j:261203583:126760194 | 1 |
| junctions: merged into junction j:261203583:126760194 | 1 |
| roads: inside the merged junction j:261204430:126763759 | 1 |
| junctions: merged into junction j:261204430:126763759 | 1 |
| roads: inside the merged junction j:261210411:126712505 | 1 |
| junctions: merged into junction j:261210411:126712505 | 1 |
| roads: inside the merged junction j:261214898:126797059 | 1 |
| junctions: merged into junction j:261214898:126797059 | 1 |
| roads: inside the merged junction j:261215399:126759135 | 1 |
| junctions: merged into junction j:261215399:126759135 | 1 |
| roads: inside the merged junction j:261216750:126795569 | 1 |
| junctions: merged into junction j:261216750:126795569 | 1 |
| roads: inside the merged junction j:261221647:126689583 | 1 |
| junctions: merged into junction j:261221647:126689583 | 1 |
| roads: inside the merged junction j:261221959:126686648 | 1 |
| junctions: merged into junction j:261221959:126686648 | 1 |
| roads: inside the merged junction j:261233628:126698160 | 1 |
| junctions: merged into junction j:261233628:126698160 | 1 |
| roads: inside the merged junction j:261236248:126692682 | 1 |
| junctions: merged into junction j:261236248:126692682 | 1 |
| roads: inside the merged junction j:261236320:126674079 | 1 |
| junctions: merged into junction j:261236320:126674079 | 1 |
| roads: inside the merged junction j:261236339:126690476 | 1 |
| junctions: merged into junction j:261236339:126690476 | 1 |
| roads: inside the merged junction j:261239518:126707067 | 1 |
| junctions: merged into junction j:261239518:126707067 | 1 |
| roads: inside the merged junction j:261239701:126691114 | 1 |
| junctions: merged into junction j:261239701:126691114 | 1 |
| roads: inside the merged junction j:261241717:126689993 | 1 |
| junctions: merged into junction j:261241717:126689993 | 1 |
| roads: inside the merged junction j:261244373:126783165 | 1 |
| junctions: merged into junction j:261244373:126783165 | 1 |
| roads: shorter than its junction trims | 1 |

### Bellinzona TI (`bellinzona`, region `ticino`)

1600 m square · 9045 placements · 879 unplaced · pipeline 23.7 s + rules 0.7 s · built 2026-12-28 17:44

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 4873 |
| buildings | 1819 |
| roads | 1194 |
| points | 423 |
| junctions | 336 |
| ground | 281 |
| rail | 56 |
| bridges | 28 |
| vegetation-area | 14 |
| waterways | 13 |
| hedges | 6 |
| water | 2 |

<details><summary>buildings: 52 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/apartment-block-1950-1980` | 300 |
| `assets/buildings/city/detached-house-1930-1970` | 289 |
| `assets/buildings/city/modern-apartments` | 174 |
| `assets/buildings/ticino/ticino-village-house` | 117 |
| `assets/buildings/city/terraced-houses` | 112 |
| `assets/buildings/city/detached-house-1970-2000` | 77 |
| `assets/buildings/industry/vehicle-workshop` | 73 |
| `assets/buildings/industry/carport` | 70 |
| `assets/buildings/agriculture/timber-barn` | 69 |
| `assets/buildings/industry/substation` | 52 |
| `assets/buildings/agriculture/machine-shed` | 49 |
| `assets/buildings/generic/fallback` | 49 |
| `assets/buildings/industry/garage` | 46 |
| `assets/buildings/city/office-old` | 45 |
| `assets/buildings/industry/industrial-hall` | 38 |
| `assets/buildings/city/modern-cube-house` | 36 |
| `assets/buildings/ticino/rustico` | 34 |
| `assets/buildings/city/commercial-street-block` | 31 |
| `assets/buildings/generic/canopy` | 23 |
| `assets/buildings/public/school-modern` | 16 |
| `assets/buildings/industry/garden-house` | 14 |
| `assets/buildings/public/village-inn` | 13 |
| `assets/buildings/city/glass-office` | 13 |
| `assets/buildings/public/museum` | 8 |
| `assets/buildings/public/school-historic` | 6 |
| `assets/buildings/oldtown/old-town-row-house` | 6 |
| `assets/buildings/public/post-office` | 6 |
| `assets/buildings/industry/tool-shed` | 5 |
| `assets/buildings/industry/sawmill` | 4 |
| `assets/buildings/public/fire-station` | 4 |
| `assets/buildings/public/church-modern` | 4 |
| `assets/buildings/public/village-church` | 3 |
| `assets/buildings/city/supermarket` | 3 |
| `assets/buildings/public/grand-hotel` | 3 |
| `assets/buildings/public/modern-hotel` | 2 |
| `assets/buildings/public/sports-hall` | 2 |
| `assets/buildings/public/town-hall` | 2 |
| `assets/buildings/city/grunderzeit-block` | 2 |
| `assets/buildings/agriculture/tower-silo` | 2 |
| `assets/buildings/public/fortified-tower` | 2 |
| `assets/buildings/industry/petrol-station` | 2 |
| `assets/buildings/public/church-catholic` | 2 |
| `assets/buildings/public/railway-station` | 2 |
| `assets/buildings/public/castle` | 1 |
| `assets/buildings/agriculture/bunker-silo` | 1 |
| `assets/buildings/industry/parking-garage` | 1 |
| `assets/buildings/public/hospital` | 1 |
| `assets/buildings/public/castle-ruin` | 1 |
| `assets/buildings/city/shopping-centre` | 1 |
| `assets/buildings/industry/brick-factory` | 1 |
| `assets/buildings/public/village-chapel` | 1 |
| `assets/buildings/public/station-town` | 1 |

</details>

<details><summary>trees: 8 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/sweet-chestnut` | 1790 |
| `assets/vegetation/tree/norway-spruce` | 1556 |
| `assets/vegetation/tree/lime` | 1043 |
| `assets/vegetation/tree/plane` | 324 |
| `assets/vegetation/tree/generic-broadleaf` | 104 |
| `assets/vegetation/tree/cypress` | 36 |
| `assets/vegetation/tree/oak` | 19 |
| `assets/vegetation/tree/palm` | 1 |

</details>

<details><summary>roads: 22 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/residential-street` | 312 |
| `profiles/road/footway` | 194 |
| `profiles/road/service-road` | 127 |
| `profiles/road/hiking-trail` | 99 |
| `profiles/road/steps-path` | 86 |
| `profiles/road/parking-aisle` | 77 |
| `profiles/road/main-road` | 66 |
| `profiles/road/tertiary-road` | 50 |
| `profiles/road/sidewalk` | 44 |
| `profiles/road/driveway` | 35 |
| `profiles/road/cycleway` | 28 |
| `profiles/road/cycle-lane` | 23 |
| `profiles/road/pedestrian-zone` | 17 |
| `profiles/road/old-town-lane` | 11 |
| `profiles/road/village-road` | 8 |
| `profiles/road/meeting-zone` | 7 |
| `profiles/road/motorway` | 2 |
| `profiles/road/roundabout` | 2 |
| `profiles/road/farm-track-grade-3` | 2 |
| `profiles/road/farm-track-grade-1` | 2 |
| `profiles/road/farm-track-grade-2` | 1 |
| `profiles/road/farm-track-grade-5` | 1 |

</details>

<details><summary>rail: 2 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-siding` | 32 |
| `profiles/rail/standard-gauge-electrified` | 24 |

</details>

<details><summary>waterways: 3 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 9 |
| `surfaces/water/stream` | 3 |
| `surfaces/water/ditch` | 1 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 1 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 20 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/parking` | 66 |
| `surfaces/ground/meadow` | 62 |
| `surfaces/ground/rock` | 37 |
| `surfaces/ground/park` | 24 |
| `surfaces/ground/forest-floor-broadleaf` | 14 |
| `surfaces/ground/sports-football` | 13 |
| `surfaces/ground/vineyard` | 11 |
| `surfaces/ground/slope-sunny` | 9 |
| `surfaces/ground/slope-shady` | 9 |
| `surfaces/ground/sports-tennis` | 7 |
| `surfaces/ground/schoolyard` | 6 |
| `surfaces/ground/settlement` | 5 |
| `surfaces/ground/garden` | 4 |
| `surfaces/ground/railway-yard` | 3 |
| `surfaces/ground/sand` | 3 |
| `surfaces/ground/urban-square` | 2 |
| `surfaces/ground/sports-running-track` | 2 |
| `surfaces/ground/scrub` | 2 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/field-fallow` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 14 |

</details>

<details><summary>hedges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/laurel` | 4 |
| `ensembles/vegetation/avenue` | 1 |
| `ensembles/vegetation/poplar-row` | 1 |

</details>

<details><summary>points: 42 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/street/bus-stop-pole` | 51 |
| `assets/props/bench-park` | 42 |
| `assets/props/bench` | 36 |
| `ensembles/pois/shop-generic` | 35 |
| `assets/props/waste-bin` | 33 |
| `ensembles/pois/shop-restaurant` | 27 |
| `ensembles/pois/shop-clothing` | 20 |
| `ensembles/pois/shop-bar` | 19 |
| `ensembles/street/bus-stop` | 16 |
| `assets/props/letter-box` | 11 |
| `assets/props/bike-rack` | 11 |
| `assets/props/drinking-tap` | 10 |
| `assets/props/information-board` | 8 |
| `assets/props/town-fountain` | 7 |
| `ensembles/pois/shop-pharmacy` | 7 |
| `assets/props/fountain-trough` | 7 |
| `ensembles/pois/shop-grocery` | 6 |
| `assets/props/bollard` | 6 |
| `ensembles/pois/shop-cafe` | 6 |
| `ensembles/pois/shop-kiosk` | 5 |
| `ensembles/pois/shop-bank` | 5 |
| `ensembles/pois/viewpoint` | 5 |
| `ensembles/pois/shop-bakery` | 5 |
| `assets/props/hydrant` | 5 |
| `assets/props/memorial` | 4 |
| `assets/props/fountain-trough-stone` | 4 |
| `ensembles/street/school-forecourt` | 3 |
| `ensembles/pois/shop-bike` | 3 |
| `ensembles/pois/shop-hairdresser` | 3 |
| `assets/props/street-lamp-old-town` | 3 |
| `ensembles/pois/shop-souvenir` | 3 |
| `assets/props/parking-meter` | 3 |
| `ensembles/pois/picnic-spot` | 2 |
| `ensembles/street/parking-meter` | 2 |
| `ensembles/pois/shop-pizzeria` | 2 |
| `ensembles/street/playground` | 2 |
| `ensembles/pois/shop-post-office` | 1 |
| `assets/props/phone-booth` | 1 |
| `ensembles/pois/shop-butcher` | 1 |
| `assets/props/flagpole` | 1 |
| `assets/props/picnic-table` | 1 |
| `assets/props/parcel-box` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 26 |
| `assets/structures/stone-arch-bridge` | 2 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 49 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 26 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 23 |
| rules/junctions.yaml → `assets/structures/t-junction` | 294 |
| rules/ground.yaml → `surfaces/ground/meadow` | 15 |
| rules/pois.yaml → `assets/props/none` | 261 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 252 |
| buildings: register entry without a 3D shell | 157 |
| lines: no rule table for barrier=wall | 74 |
| lines: no rule table for barrier=retaining_wall | 44 |
| roads: tunnel or culvert (not drawn) | 41 |
| lines: no rule table for barrier=city_wall | 39 |
| roads: stub shorter than the junction it leaves | 19 |
| lines: no rule table for barrier=fence | 10 |
| roads: inside the merged junction j:272192803:111725555 | 9 |
| junctions: merged into junction j:272192803:111725555 | 8 |
| waterways: tunnel or culvert (not drawn) | 7 |
| roads: inside the merged junction j:272190801:111699305 | 6 |
| junctions: merged into junction j:272190801:111699305 | 6 |
| roads: inside the merged junction j:272272411:111733509 | 6 |
| junctions: merged into junction j:272272411:111733509 | 5 |
| rail: tunnel or culvert (not drawn) | 4 |
| roads: inside a building (drive-in or passage) | 4 |
| roads: inside the merged junction j:272221971:111666111 | 4 |
| junctions: merged into junction j:272221971:111666111 | 4 |
| roads: inside the merged junction j:272226509:111662824 | 4 |
| junctions: merged into junction j:272226509:111662824 | 4 |
| roads: shorter than its junction trims | 4 |
| lines: no rule table for power=line | 3 |
| roads: inside the merged junction j:272164920:111658477 | 3 |
| junctions: merged into junction j:272164920:111658477 | 3 |
| roads: inside the merged junction j:272166579:111676893 | 3 |
| junctions: merged into junction j:272166579:111676893 | 3 |
| roads: inside the merged junction j:272203654:111675171 | 3 |
| roads: inside the merged junction j:272222034:111656291 | 3 |
| lines: no rule table for barrier=kerb | 2 |
| roads: inside the merged junction j:272151904:111672893 | 2 |
| junctions: merged into junction j:272151904:111672893 | 2 |
| roads: inside the merged junction j:272189450:111678356 | 2 |
| junctions: merged into junction j:272189450:111678356 | 2 |
| roads: inside the merged junction j:272190990:111705776 | 2 |
| junctions: merged into junction j:272190990:111705776 | 2 |
| roads: inside the merged junction j:272201072:111668922 | 2 |
| junctions: merged into junction j:272203654:111675171 | 2 |
| roads: inside the merged junction j:272206676:111754461 | 2 |
| junctions: merged into junction j:272206676:111754461 | 2 |
| junctions: merged into junction j:272222034:111656291 | 2 |
| roads: inside the merged junction j:272278325:111765991 | 2 |
| junctions: merged into junction j:272278325:111765991 | 2 |
| roads: inside the merged junction j:272301430:111721639 | 2 |
| junctions: merged into junction j:272301430:111721639 | 2 |
| buildings: no usable footprint | 1 |
| waterways: inside a water area (its flow reference) | 1 |
| lines: no rule table for barrier=gate | 1 |
| roads: inside the merged junction j:272153372:111672160 | 1 |
| junctions: merged into junction j:272153372:111672160 | 1 |
| roads: inside the merged junction j:272154214:111677494 | 1 |
| junctions: merged into junction j:272154214:111677494 | 1 |
| roads: inside the merged junction j:272156507:111652644 | 1 |
| junctions: merged into junction j:272156507:111652644 | 1 |
| roads: inside the merged junction j:272158915:111688310 | 1 |
| junctions: merged into junction j:272158915:111688310 | 1 |
| roads: inside the merged junction j:272164058:111656067 | 1 |
| junctions: merged into junction j:272164058:111656067 | 1 |
| roads: inside the merged junction j:272164163:111686020 | 1 |
| junctions: merged into junction j:272164163:111686020 | 1 |
| roads: inside the merged junction j:272166689:111684686 | 1 |
| junctions: merged into junction j:272166689:111684686 | 1 |
| roads: inside the merged junction j:272166717:111663500 | 1 |
| junctions: merged into junction j:272166717:111663500 | 1 |
| roads: inside the merged junction j:272170523:111638906 | 1 |
| junctions: merged into junction j:272170523:111638906 | 1 |
| roads: inside the merged junction j:272170902:111653514 | 1 |
| junctions: merged into junction j:272170902:111653514 | 1 |
| roads: inside the merged junction j:272173403:111661097 | 1 |
| junctions: merged into junction j:272173403:111661097 | 1 |
| roads: inside the merged junction j:272174778:111647931 | 1 |
| junctions: merged into junction j:272174778:111647931 | 1 |
| roads: inside the merged junction j:272187446:111779208 | 1 |
| junctions: merged into junction j:272187446:111779208 | 1 |
| roads: inside the merged junction j:272192851:111671457 | 1 |
| junctions: merged into junction j:272192851:111671457 | 1 |
| roads: inside the merged junction j:272193534:111729596 | 1 |
| junctions: merged into junction j:272193534:111729596 | 1 |
| roads: inside the merged junction j:272197352:111725773 | 1 |
| junctions: merged into junction j:272197352:111725773 | 1 |
| roads: inside the merged junction j:272198263:111753756 | 1 |
| junctions: merged into junction j:272198263:111753756 | 1 |
| roads: inside the merged junction j:272199461:111711776 | 1 |
| junctions: merged into junction j:272199461:111711776 | 1 |
| roads: inside the merged junction j:272200588:111749119 | 1 |
| junctions: merged into junction j:272200588:111749119 | 1 |
| junctions: merged into junction j:272201072:111668922 | 1 |
| roads: inside the merged junction j:272201683:111688648 | 1 |
| junctions: merged into junction j:272201683:111688648 | 1 |
| roads: inside the merged junction j:272202245:111757282 | 1 |
| junctions: merged into junction j:272202245:111757282 | 1 |
| roads: inside the merged junction j:272212395:111793490 | 1 |
| junctions: merged into junction j:272212395:111793490 | 1 |
| roads: inside the merged junction j:272218187:111643908 | 1 |
| junctions: merged into junction j:272218187:111643908 | 1 |
| roads: inside the merged junction j:272229574:111732044 | 1 |
| junctions: merged into junction j:272229574:111732044 | 1 |
| roads: inside the merged junction j:272233754:111793914 | 1 |
| junctions: merged into junction j:272233754:111793914 | 1 |
| roads: inside the merged junction j:272236044:111703267 | 1 |
| junctions: merged into junction j:272236044:111703267 | 1 |
| roads: inside the merged junction j:272237226:111723983 | 1 |
| junctions: merged into junction j:272237226:111723983 | 1 |
| roads: inside the merged junction j:272238690:111694546 | 1 |
| junctions: merged into junction j:272238690:111694546 | 1 |
| junctions: fewer than two drawn arms | 1 |
| roads: inside the merged junction j:272240739:111714117 | 1 |
| junctions: merged into junction j:272240739:111714117 | 1 |
| roads: inside the merged junction j:272242691:111717952 | 1 |
| junctions: merged into junction j:272242691:111717952 | 1 |
| roads: inside the merged junction j:272245518:111725070 | 1 |
| junctions: merged into junction j:272245518:111725070 | 1 |
| roads: inside the merged junction j:272245865:111726043 | 1 |
| junctions: merged into junction j:272245865:111726043 | 1 |
| roads: inside the merged junction j:272249793:111779047 | 1 |
| junctions: merged into junction j:272249793:111779047 | 1 |
| roads: inside the merged junction j:272250232:111749678 | 1 |
| junctions: merged into junction j:272250232:111749678 | 1 |
| roads: inside the merged junction j:272253512:111745959 | 1 |
| junctions: merged into junction j:272253512:111745959 | 1 |
| roads: inside the merged junction j:272253619:111710958 | 1 |
| junctions: merged into junction j:272253619:111710958 | 1 |
| roads: inside the merged junction j:272256779:111714442 | 1 |
| junctions: merged into junction j:272256779:111714442 | 1 |
| roads: inside the merged junction j:272270250:111676327 | 1 |
| junctions: merged into junction j:272270250:111676327 | 1 |
| roads: inside the merged junction j:272271490:111704056 | 1 |
| junctions: merged into junction j:272271490:111704056 | 1 |
| roads: inside the merged junction j:272273637:111762540 | 1 |
| junctions: merged into junction j:272273637:111762540 | 1 |
| roads: inside the merged junction j:272273947:111787417 | 1 |
| junctions: merged into junction j:272273947:111787417 | 1 |
| roads: inside the merged junction j:272276120:111708292 | 1 |
| junctions: merged into junction j:272276120:111708292 | 1 |
| roads: inside the merged junction j:272277381:111757523 | 1 |
| junctions: merged into junction j:272277381:111757523 | 1 |
| roads: inside the merged junction j:272280669:111682650 | 1 |
| junctions: merged into junction j:272280669:111682650 | 1 |
| roads: inside the merged junction j:272283030:111708958 | 1 |
| junctions: merged into junction j:272283030:111708958 | 1 |
| roads: inside the merged junction j:272284478:111679662 | 1 |
| junctions: merged into junction j:272284478:111679662 | 1 |
| roads: inside the merged junction j:272285016:111734121 | 1 |
| junctions: merged into junction j:272285016:111734121 | 1 |
| roads: inside the merged junction j:272287217:111736595 | 1 |
| junctions: merged into junction j:272287217:111736595 | 1 |
| roads: inside the merged junction j:272289918:111792183 | 1 |
| junctions: merged into junction j:272289918:111792183 | 1 |
| roads: inside the merged junction j:272291779:111794817 | 1 |
| junctions: merged into junction j:272291779:111794817 | 1 |
| roads: inside the merged junction j:272295213:111745113 | 1 |
| junctions: merged into junction j:272295213:111745113 | 1 |
| roads: inside the merged junction j:272296208:111708543 | 1 |
| junctions: merged into junction j:272296208:111708543 | 1 |
| roads: inside the merged junction j:272296751:111697177 | 1 |
| junctions: merged into junction j:272296751:111697177 | 1 |
| roads: inside the merged junction j:272297389:111747431 | 1 |
| junctions: merged into junction j:272297389:111747431 | 1 |
| roads: inside the merged junction j:272307375:111714397 | 1 |
| junctions: merged into junction j:272307375:111714397 | 1 |

### Bergün/Bravuogn GR (`bergun`, region `grisons`)

1600 m square · 9433 placements · 236 unplaced · pipeline 6.2 s + rules 0.5 s · built 2026-12-28 17:44

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 7719 |
| buildings | 623 |
| roads | 448 |
| points | 191 |
| ground | 189 |
| junctions | 150 |
| vegetation-area | 53 |
| rail | 24 |
| bridges | 22 |
| waterways | 5 |
| lifts | 5 |
| hedges | 3 |
| water | 1 |

<details><summary>buildings: 40 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/grisons/grisons-stone-house` | 113 |
| `assets/buildings/city/chalet-holiday-flats` | 80 |
| `assets/buildings/agriculture/timber-barn` | 59 |
| `assets/buildings/agriculture/machine-shed` | 52 |
| `assets/buildings/agriculture/maiensaess-hut` | 49 |
| `assets/buildings/industry/garden-house` | 36 |
| `assets/buildings/city/apartment-block-1950-1980` | 35 |
| `assets/buildings/city/terraced-houses` | 34 |
| `assets/buildings/generic/canopy` | 27 |
| `assets/buildings/industry/garage` | 20 |
| `assets/buildings/industry/carport` | 17 |
| `assets/buildings/grisons/walser-house` | 15 |
| `assets/buildings/generic/fallback` | 14 |
| `assets/buildings/city/detached-house-1930-1970` | 9 |
| `assets/buildings/industry/vehicle-workshop` | 7 |
| `assets/buildings/public/village-inn` | 7 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 5 |
| `assets/buildings/industry/industrial-hall` | 5 |
| `assets/buildings/public/grand-hotel` | 4 |
| `assets/buildings/industry/tool-shed` | 4 |
| `assets/buildings/industry/brick-factory` | 3 |
| `assets/buildings/public/museum` | 3 |
| `assets/buildings/public/village-chapel` | 3 |
| `assets/buildings/public/village-church` | 2 |
| `assets/buildings/public/fire-station` | 2 |
| `assets/buildings/public/sports-hall` | 2 |
| `assets/buildings/industry/substation` | 2 |
| `assets/buildings/public/wayside-chapel` | 2 |
| `assets/buildings/industry/cable-car-valley-station` | 1 |
| `assets/buildings/public/church-tower` | 1 |
| `assets/buildings/city/modern-apartments` | 1 |
| `assets/buildings/public/town-hall` | 1 |
| `assets/buildings/public/post-office` | 1 |
| `assets/buildings/public/fortified-tower` | 1 |
| `assets/buildings/public/church-modern` | 1 |
| `assets/buildings/public/railway-station` | 1 |
| `assets/buildings/public/mountain-railway-station` | 1 |
| `assets/buildings/city/modern-cube-house` | 1 |
| `assets/buildings/city/commercial-street-block` | 1 |
| `assets/buildings/city/detached-house-1970-2000` | 1 |

</details>

<details><summary>trees: 8 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 6478 |
| `assets/vegetation/tree/sycamore-maple` | 964 |
| `assets/vegetation/tree/birch` | 179 |
| `assets/vegetation/tree/lime` | 68 |
| `assets/vegetation/tree/beech` | 15 |
| `assets/vegetation/tree/silver-fir` | 9 |
| `assets/vegetation/tree/generic-broadleaf` | 5 |
| `assets/vegetation/tree/thuja` | 1 |

</details>

<details><summary>roads: 16 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/hiking-trail` | 91 |
| `profiles/road/residential-street` | 86 |
| `profiles/road/driveway` | 63 |
| `profiles/road/service-road` | 52 |
| `profiles/road/farm-track-grade-3` | 33 |
| `profiles/road/secondary-road` | 26 |
| `profiles/road/footway` | 20 |
| `profiles/road/farm-track-grade-2` | 18 |
| `profiles/road/farm-track-grade-1` | 14 |
| `profiles/road/farm-track-grade-4` | 14 |
| `profiles/road/pass-road` | 9 |
| `profiles/road/steps-path` | 9 |
| `profiles/road/village-road` | 8 |
| `profiles/road/parking-aisle` | 2 |
| `profiles/road/mountain-trail` | 2 |
| `profiles/road/farm-track-grade-5` | 1 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/narrow-gauge-electrified` | 24 |

</details>

<details><summary>waterways: 3 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/stream` | 2 |
| `surfaces/water/mountain-torrent` | 2 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 1 |

</details>

<details><summary>ground: 18 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/forest-floor-conifer` | 52 |
| `surfaces/ground/meadow` | 37 |
| `surfaces/ground/parking` | 26 |
| `surfaces/ground/scrub` | 17 |
| `surfaces/ground/scree` | 13 |
| `surfaces/ground/slope-sunny` | 12 |
| `surfaces/ground/industrial-yard` | 6 |
| `surfaces/ground/sports-football` | 6 |
| `surfaces/ground/railway-yard` | 4 |
| `surfaces/ground/slope-shady` | 4 |
| `surfaces/ground/settlement` | 3 |
| `surfaces/ground/park` | 3 |
| `surfaces/ground/garden` | 1 |
| `surfaces/ground/green-alder` | 1 |
| `surfaces/ground/rock` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/sports-tennis` | 1 |
| `surfaces/ground/construction` | 1 |

</details>

<details><summary>vegetation-area: 2 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 52 |
| `ensembles/vegetation/alpine-shrubs` | 1 |

</details>

<details><summary>hedges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 3 |

</details>

<details><summary>points: 34 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/street-lamp-mountain` | 39 |
| `assets/props/hydrant` | 34 |
| `assets/props/bench` | 18 |
| `assets/props/fountain-trough-stone` | 11 |
| `assets/props/bench-view` | 10 |
| `assets/props/waste-bin` | 10 |
| `ensembles/pois/shop-restaurant` | 6 |
| `assets/props/picnic-table` | 6 |
| `ensembles/street/playground` | 4 |
| `ensembles/street/bus-stop-pole` | 3 |
| `ensembles/pois/shop-generic` | 3 |
| `ensembles/pois/picnic-spot` | 3 |
| `assets/props/drinking-tap` | 3 |
| `assets/props/dog-waste-bin` | 3 |
| `assets/props/letter-box` | 3 |
| `ensembles/pois/shop-farm` | 3 |
| `assets/props/bench-park` | 3 |
| `assets/props/information-board` | 3 |
| `assets/props/fire-pit` | 3 |
| `assets/props/flagpole` | 3 |
| `assets/props/bike-rack` | 3 |
| `ensembles/pois/shop-bank` | 2 |
| `ensembles/pois/shop-bar` | 2 |
| `assets/props/fountain-trough` | 2 |
| `ensembles/pois/shop-souvenir` | 2 |
| `ensembles/pois/cable-car-forecourt` | 1 |
| `ensembles/pois/shop-bakery` | 1 |
| `ensembles/pois/shop-hairdresser` | 1 |
| `ensembles/pois/shop-grocery` | 1 |
| `ensembles/pois/shop-post-office` | 1 |
| `ensembles/pois/viewpoint` | 1 |
| `assets/props/town-fountain` | 1 |
| `assets/props/bollard` | 1 |
| `ensembles/pois/shop-cafe` | 1 |

</details>

<details><summary>lifts: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/transit/lift/t-bar-lift` | 3 |
| `assets/transit/lift/chairlift` | 1 |
| `assets/transit/lift/magic-carpet` | 1 |

</details>

<details><summary>bridges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 19 |
| `assets/structures/stone-arch-bridge` | 2 |
| `assets/structures/viaduct` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 14 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 4 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 14 |
| rules/junctions.yaml → `assets/structures/t-junction` | 148 |
| rules/ground.yaml → `surfaces/ground/meadow` | 9 |
| rules/pois.yaml → `assets/props/none` | 159 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 91 |
| buildings: register entry without a 3D shell | 52 |
| lines: no rule table for barrier=fence | 12 |
| roads: stub shorter than the junction it leaves | 8 |
| lines: no rule table for power=line | 5 |
| lines: no rule table for barrier=wall | 5 |
| roads: inside the merged junction j:277656175:116677743 | 3 |
| roads: inside the merged junction j:277669190:116692730 | 3 |
| junctions: merged into junction j:277669190:116692730 | 3 |
| rail: tunnel or culvert (not drawn) | 2 |
| lines: no rule table for barrier=retaining_wall | 2 |
| roads: inside the merged junction j:277635725:116712789 | 2 |
| junctions: merged into junction j:277635725:116712789 | 2 |
| junctions: merged into junction j:277656175:116677743 | 2 |
| buildings: no usable footprint | 1 |
| lines: no rule table for power=minor_line | 1 |
| roads: inside a building (drive-in or passage) | 1 |
| roads: tunnel or culvert (not drawn) | 1 |
| roads: inside the merged junction j:277634188:116702830 | 1 |
| junctions: merged into junction j:277634188:116702830 | 1 |
| roads: inside the merged junction j:277638804:116712009 | 1 |
| junctions: merged into junction j:277638804:116712009 | 1 |
| roads: inside the merged junction j:277653380:116707509 | 1 |
| junctions: merged into junction j:277653380:116707509 | 1 |
| roads: inside the merged junction j:277659114:116682599 | 1 |
| junctions: merged into junction j:277659114:116682599 | 1 |
| roads: inside the merged junction j:277661080:116679170 | 1 |
| junctions: merged into junction j:277661080:116679170 | 1 |
| roads: inside the merged junction j:277661680:116680546 | 1 |
| junctions: merged into junction j:277661680:116680546 | 1 |
| roads: inside the merged junction j:277664658:116660985 | 1 |
| junctions: merged into junction j:277664658:116660985 | 1 |
| roads: inside the merged junction j:277668256:116683338 | 1 |
| junctions: merged into junction j:277668256:116683338 | 1 |
| roads: inside the merged junction j:277675014:116726805 | 1 |
| junctions: merged into junction j:277675014:116726805 | 1 |
| roads: inside the merged junction j:277687050:116657615 | 1 |
| junctions: merged into junction j:277687050:116657615 | 1 |
| roads: inside the merged junction j:277688294:116651732 | 1 |
| junctions: merged into junction j:277688294:116651732 | 1 |
| roads: inside the merged junction j:277694480:116646553 | 1 |
| junctions: merged into junction j:277694480:116646553 | 1 |
| roads: inside the merged junction j:277694595:116654805 | 1 |
| junctions: merged into junction j:277694595:116654805 | 1 |
| roads: inside the merged junction j:277696520:116674831 | 1 |
| junctions: merged into junction j:277696520:116674831 | 1 |
| roads: inside the merged junction j:277696556:116669109 | 1 |
| junctions: merged into junction j:277696556:116669109 | 1 |
| roads: inside the merged junction j:277699285:116671531 | 1 |
| junctions: merged into junction j:277699285:116671531 | 1 |
| roads: inside the merged junction j:277709729:116734381 | 1 |
| junctions: merged into junction j:277709729:116734381 | 1 |
| roads: inside the merged junction j:277712569:116662409 | 1 |
| junctions: merged into junction j:277712569:116662409 | 1 |
| roads: inside the merged junction j:277715611:116646607 | 1 |
| junctions: merged into junction j:277715611:116646607 | 1 |
| roads: inside the merged junction j:277720577:116741572 | 1 |
| junctions: merged into junction j:277720577:116741572 | 1 |

### Bern Wankdorf BE (`bern-wankdorf`, region `bern-city`)

1600 m square · 8333 placements · 1164 unplaced · pipeline 20.4 s + rules 0.8 s · built 2026-12-28 17:44

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 3981 |
| roads | 1751 |
| buildings | 1053 |
| points | 747 |
| junctions | 414 |
| ground | 227 |
| rail | 96 |
| bridges | 38 |
| vegetation-area | 16 |
| hedges | 8 |
| water | 2 |

<details><summary>buildings: 44 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/apartment-block-1950-1980` | 330 |
| `assets/buildings/city/terraced-houses` | 133 |
| `assets/buildings/city/grunderzeit-block` | 98 |
| `assets/buildings/agriculture/machine-shed` | 75 |
| `assets/buildings/generic/fallback` | 73 |
| `assets/buildings/city/detached-house-1930-1970` | 35 |
| `assets/buildings/industry/vehicle-workshop` | 33 |
| `assets/buildings/industry/carport` | 32 |
| `assets/buildings/industry/industrial-hall` | 26 |
| `assets/buildings/generic/canopy` | 26 |
| `assets/buildings/city/modern-apartments` | 25 |
| `assets/buildings/city/commercial-street-block` | 22 |
| `assets/buildings/city/glass-office` | 13 |
| `assets/buildings/industry/garden-house` | 12 |
| `assets/buildings/city/office-old` | 12 |
| `assets/buildings/industry/garage` | 10 |
| `assets/buildings/city/villa` | 9 |
| `assets/buildings/agriculture/timber-barn` | 8 |
| `assets/buildings/public/village-inn` | 7 |
| `assets/buildings/industry/brick-factory` | 7 |
| `assets/buildings/public/museum` | 6 |
| `assets/buildings/public/school-modern` | 6 |
| `assets/buildings/industry/tool-shed` | 5 |
| `assets/buildings/public/hospital` | 4 |
| `assets/buildings/public/fire-station` | 4 |
| `assets/buildings/city/supermarket` | 4 |
| `assets/buildings/city/estate-high-rise` | 4 |
| `assets/buildings/industry/logistics-warehouse` | 3 |
| `assets/buildings/public/station-town` | 3 |
| `assets/buildings/industry/power-station` | 3 |
| `assets/buildings/city/detached-house-1970-2000` | 3 |
| `assets/buildings/agriculture/bunker-silo` | 3 |
| `assets/buildings/city/heimatstil-villa` | 2 |
| `assets/buildings/public/post-office` | 2 |
| `assets/buildings/public/modern-hotel` | 2 |
| `assets/buildings/industry/substation` | 2 |
| `assets/buildings/public/village-church` | 2 |
| `assets/buildings/industry/petrol-station` | 2 |
| `assets/buildings/agriculture/field-hay-barn` | 2 |
| `assets/buildings/public/sports-hall` | 1 |
| `assets/buildings/public/station-city` | 1 |
| `assets/buildings/city/shopping-centre` | 1 |
| `assets/buildings/industry/parking-garage` | 1 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 1 |

</details>

<details><summary>trees: 8 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/beech` | 2170 |
| `assets/vegetation/tree/norway-spruce` | 615 |
| `assets/vegetation/tree/silver-fir` | 570 |
| `assets/vegetation/tree/generic-broadleaf` | 353 |
| `assets/vegetation/tree/lime` | 199 |
| `assets/vegetation/tree/oak` | 67 |
| `assets/vegetation/tree/blue-spruce` | 5 |
| `assets/vegetation/tree/thuja` | 2 |

</details>

<details><summary>roads: 20 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/footway` | 423 |
| `profiles/road/service-road` | 401 |
| `profiles/road/sidewalk` | 170 |
| `profiles/road/residential-street` | 156 |
| `profiles/road/driveway` | 85 |
| `profiles/road/cycle-lane` | 59 |
| `profiles/road/tertiary-road` | 55 |
| `profiles/road/parking-aisle` | 54 |
| `profiles/road/meeting-zone` | 53 |
| `profiles/road/main-road` | 51 |
| `profiles/road/motorway` | 50 |
| `profiles/road/hiking-trail` | 48 |
| `profiles/road/cycleway` | 37 |
| `profiles/road/steps-path` | 32 |
| `profiles/road/secondary-road` | 29 |
| `profiles/road/farm-track-grade-2` | 22 |
| `profiles/road/pedestrian-zone` | 9 |
| `profiles/road/farm-track-grade-3` | 8 |
| `profiles/road/farm-track-grade-1` | 7 |
| `profiles/road/village-road` | 2 |

</details>

<details><summary>rail: 3 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 52 |
| `profiles/rail/street-tram` | 32 |
| `profiles/rail/standard-gauge-siding` | 12 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 1 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 20 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/parking` | 52 |
| `surfaces/ground/meadow` | 51 |
| `surfaces/ground/sports-football` | 27 |
| `surfaces/ground/forest-floor-broadleaf` | 16 |
| `surfaces/ground/settlement` | 13 |
| `surfaces/ground/garden` | 11 |
| `surfaces/ground/park` | 9 |
| `surfaces/ground/construction` | 7 |
| `surfaces/ground/scrub` | 7 |
| `surfaces/ground/industrial-yard` | 6 |
| `surfaces/ground/sports-running-track` | 6 |
| `surfaces/ground/railway-yard` | 4 |
| `surfaces/ground/allotments` | 4 |
| `surfaces/ground/slope-shady` | 3 |
| `surfaces/ground/urban-square` | 3 |
| `surfaces/ground/schoolyard` | 2 |
| `surfaces/ground/scree` | 2 |
| `surfaces/ground/slope-sunny` | 2 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/rock` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 16 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/thuja` | 7 |
| `assets/vegetation/hedge/mixed-field` | 1 |

</details>

<details><summary>points: 37 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/hydrant` | 226 |
| `assets/props/street-lamp-modern` | 79 |
| `assets/props/bench-park` | 61 |
| `ensembles/pois/shop-generic` | 55 |
| `assets/props/street-lamp` | 45 |
| `assets/props/bollard` | 37 |
| `ensembles/street/bus-stop-pole` | 35 |
| `assets/props/waste-bin` | 35 |
| `ensembles/pois/shop-restaurant` | 28 |
| `ensembles/pois/shop-hairdresser` | 17 |
| `assets/props/bike-rack` | 16 |
| `ensembles/pois/shop-clothing` | 14 |
| `assets/props/letter-box` | 12 |
| `assets/props/picnic-table` | 11 |
| `ensembles/street/bus-stop` | 8 |
| `assets/props/dog-waste-bin` | 8 |
| `ensembles/pois/shop-kiosk` | 7 |
| `ensembles/pois/shop-grocery` | 6 |
| `ensembles/pois/shop-cafe` | 6 |
| `ensembles/street/school-forecourt` | 5 |
| `assets/props/town-fountain` | 5 |
| `assets/props/street-lamp-old-town` | 4 |
| `ensembles/street/parking-meter` | 3 |
| `assets/props/flagpole` | 3 |
| `ensembles/pois/shop-souvenir` | 2 |
| `ensembles/pois/shop-pharmacy` | 2 |
| `ensembles/pois/picnic-spot` | 2 |
| `assets/props/fountain-trough-stone` | 2 |
| `assets/props/bench` | 2 |
| `assets/props/parcel-box` | 2 |
| `assets/props/fire-pit` | 2 |
| `assets/props/information-board` | 2 |
| `ensembles/pois/shop-bar` | 1 |
| `ensembles/pois/shop-bank` | 1 |
| `ensembles/pois/shop-bakery` | 1 |
| `assets/props/parking-meter` | 1 |
| `ensembles/street/playground` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 36 |
| `assets/structures/stone-arch-bridge` | 2 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 73 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 50 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 32 |
| rules/junctions.yaml → `assets/structures/t-junction` | 366 |
| rules/ground.yaml → `surfaces/ground/meadow` | 11 |
| rules/pois.yaml → `assets/props/none` | 596 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 502 |
| roads: tunnel or culvert (not drawn) | 84 |
| buildings: register entry without a 3D shell | 81 |
| lines: no rule table for barrier=fence | 69 |
| lines: no rule table for barrier=retaining_wall | 38 |
| roads: stub shorter than the junction it leaves | 29 |
| lines: no rule table for power=line | 19 |
| lines: no rule table for barrier=wall | 15 |
| rail: tunnel or culvert (not drawn) | 13 |
| lines: no rule table for power=generator | 10 |
| buildings: no usable footprint | 7 |
| roads: inside the merged junction j:260190701:120091731 | 5 |
| roads: inside the merged junction j:260221156:120197486 | 5 |
| roads: inside the merged junction j:260238336:120159247 | 5 |
| junctions: merged into junction j:260238336:120159247 | 5 |
| roads: inside a building (drive-in or passage) | 4 |
| junctions: merged into junction j:260190701:120091731 | 4 |
| junctions: merged into junction j:260221156:120197486 | 4 |
| roads: inside the merged junction j:260233978:120150949 | 4 |
| junctions: merged into junction j:260233978:120150949 | 4 |
| roads: inside the merged junction j:260244124:120155326 | 4 |
| junctions: merged into junction j:260244124:120155326 | 4 |
| roads: inside the merged junction j:260253312:120198088 | 4 |
| roads: inside the merged junction j:260139245:120135746 | 3 |
| roads: inside the merged junction j:260190804:120082965 | 3 |
| junctions: merged into junction j:260253312:120198088 | 3 |
| roads: shorter than its junction trims | 3 |
| lines: no rule table for barrier=gate | 2 |
| lines: no rule table for power=portal | 2 |
| roads: inside the merged junction j:260121368:120166296 | 2 |
| junctions: merged into junction j:260121368:120166296 | 2 |
| roads: inside the merged junction j:260123931:120087861 | 2 |
| junctions: merged into junction j:260123931:120087861 | 2 |
| roads: inside the merged junction j:260124580:120196091 | 2 |
| junctions: merged into junction j:260124580:120196091 | 2 |
| roads: inside the merged junction j:260132718:120098876 | 2 |
| junctions: merged into junction j:260132718:120098876 | 2 |
| junctions: merged into junction j:260139245:120135746 | 2 |
| roads: inside the merged junction j:260164948:120076040 | 2 |
| junctions: merged into junction j:260164948:120076040 | 2 |
| roads: inside the merged junction j:260178155:120068891 | 2 |
| junctions: merged into junction j:260178155:120068891 | 2 |
| junctions: merged into junction j:260190804:120082965 | 2 |
| roads: inside the merged junction j:260193236:120161293 | 2 |
| junctions: merged into junction j:260193236:120161293 | 2 |
| roads: inside the merged junction j:260193305:120154932 | 2 |
| junctions: merged into junction j:260193305:120154932 | 2 |
| roads: inside the merged junction j:260194749:120079578 | 2 |
| junctions: merged into junction j:260194749:120079578 | 2 |
| roads: inside the merged junction j:260204164:120161314 | 2 |
| junctions: merged into junction j:260204164:120161314 | 2 |
| roads: inside the merged junction j:260209762:120165444 | 2 |
| junctions: merged into junction j:260209762:120165444 | 2 |
| roads: inside the merged junction j:260214959:120212083 | 2 |
| junctions: merged into junction j:260214959:120212083 | 2 |
| roads: inside the merged junction j:260220643:120174849 | 2 |
| junctions: merged into junction j:260220643:120174849 | 2 |
| roads: inside the merged junction j:260236239:120153737 | 2 |
| junctions: merged into junction j:260236239:120153737 | 2 |
| roads: inside the merged junction j:260237515:120157090 | 2 |
| junctions: merged into junction j:260237515:120157090 | 2 |
| roads: inside the merged junction j:260239371:120152395 | 2 |
| junctions: merged into junction j:260239371:120152395 | 2 |
| roads: inside the merged junction j:260242188:120150077 | 2 |
| junctions: merged into junction j:260242188:120150077 | 2 |
| roads: inside the merged junction j:260248725:120145330 | 2 |
| junctions: merged into junction j:260248725:120145330 | 2 |
| roads: inside the merged junction j:260255183:120145419 | 2 |
| junctions: merged into junction j:260255183:120145419 | 2 |
| roads: inside the merged junction j:260255521:120176548 | 2 |
| junctions: merged into junction j:260255521:120176548 | 2 |
| roads: inside the merged junction j:260274823:120167061 | 2 |
| junctions: merged into junction j:260274823:120167061 | 2 |
| lines: no rule table for power=substation | 1 |
| waterways: inside a water area (its flow reference) | 1 |
| lines: no rule table for barrier=guard_rail | 1 |
| lines: no rule table for barrier=sliding_gate | 1 |
| roads: inside the merged junction j:260121681:120165239 | 1 |
| junctions: merged into junction j:260121681:120165239 | 1 |
| roads: inside the merged junction j:260121790:120077144 | 1 |
| junctions: merged into junction j:260121790:120077144 | 1 |
| roads: inside the merged junction j:260122096:120197201 | 1 |
| junctions: merged into junction j:260122096:120197201 | 1 |
| roads: inside the merged junction j:260122372:120193649 | 1 |
| junctions: merged into junction j:260122372:120193649 | 1 |
| roads: inside the merged junction j:260122396:120123210 | 1 |
| junctions: merged into junction j:260122396:120123210 | 1 |
| roads: inside the merged junction j:260126488:120194376 | 1 |
| junctions: merged into junction j:260126488:120194376 | 1 |
| roads: inside the merged junction j:260131886:120137378 | 1 |
| junctions: merged into junction j:260131886:120137378 | 1 |
| roads: inside the merged junction j:260134275:120116605 | 1 |
| junctions: merged into junction j:260134275:120116605 | 1 |
| roads: inside the merged junction j:260135726:120139531 | 1 |
| junctions: merged into junction j:260135726:120139531 | 1 |
| roads: inside the merged junction j:260138475:120081401 | 1 |
| junctions: merged into junction j:260138475:120081401 | 1 |
| roads: inside the merged junction j:260139567:120140427 | 1 |
| junctions: merged into junction j:260139567:120140427 | 1 |
| roads: inside the merged junction j:260141634:120092991 | 1 |
| junctions: merged into junction j:260141634:120092991 | 1 |
| junctions: fewer than two drawn arms | 1 |
| roads: inside the merged junction j:260144631:120094020 | 1 |
| junctions: merged into junction j:260144631:120094020 | 1 |
| roads: inside the merged junction j:260151742:120158164 | 1 |
| junctions: merged into junction j:260151742:120158164 | 1 |
| roads: inside the merged junction j:260152407:120075365 | 1 |
| junctions: merged into junction j:260152407:120075365 | 1 |
| roads: inside the merged junction j:260152416:120154516 | 1 |
| junctions: merged into junction j:260152416:120154516 | 1 |
| roads: inside the merged junction j:260155582:120065552 | 1 |
| junctions: merged into junction j:260155582:120065552 | 1 |
| roads: inside the merged junction j:260158944:120071958 | 1 |
| junctions: merged into junction j:260158944:120071958 | 1 |
| roads: inside the merged junction j:260159268:120177454 | 1 |
| junctions: merged into junction j:260159268:120177454 | 1 |
| roads: inside the merged junction j:260159543:120192682 | 1 |
| junctions: merged into junction j:260159543:120192682 | 1 |
| roads: inside the merged junction j:260160408:120093796 | 1 |
| junctions: merged into junction j:260160408:120093796 | 1 |
| roads: inside the merged junction j:260164472:120180932 | 1 |
| junctions: merged into junction j:260164472:120180932 | 1 |
| roads: inside the merged junction j:260166350:120116085 | 1 |
| junctions: merged into junction j:260166350:120116085 | 1 |
| roads: inside the merged junction j:260167484:120067507 | 1 |
| junctions: merged into junction j:260167484:120067507 | 1 |
| roads: inside the merged junction j:260167654:120161611 | 1 |
| junctions: merged into junction j:260167654:120161611 | 1 |
| roads: inside the merged junction j:260169186:120089434 | 1 |
| junctions: merged into junction j:260169186:120089434 | 1 |
| roads: inside the merged junction j:260172227:120096005 | 1 |
| junctions: merged into junction j:260172227:120096005 | 1 |
| roads: inside the merged junction j:260174885:120071363 | 1 |
| junctions: merged into junction j:260174885:120071363 | 1 |
| roads: inside the merged junction j:260177019:120102885 | 1 |
| junctions: merged into junction j:260177019:120102885 | 1 |
| roads: inside the merged junction j:260179963:120193681 | 1 |
| junctions: merged into junction j:260179963:120193681 | 1 |
| roads: inside the merged junction j:260181168:120096162 | 1 |
| junctions: merged into junction j:260181168:120096162 | 1 |
| roads: inside the merged junction j:260183032:120127763 | 1 |
| junctions: merged into junction j:260183032:120127763 | 1 |
| roads: inside the merged junction j:260184650:120081318 | 1 |
| junctions: merged into junction j:260184650:120081318 | 1 |
| roads: inside the merged junction j:260186171:120157079 | 1 |
| junctions: merged into junction j:260186171:120157079 | 1 |
| roads: inside the merged junction j:260186415:120065415 | 1 |
| junctions: merged into junction j:260186415:120065415 | 1 |
| roads: inside the merged junction j:260187711:120083218 | 1 |
| junctions: merged into junction j:260187711:120083218 | 1 |
| roads: inside the merged junction j:260190260:120072740 | 1 |
| junctions: merged into junction j:260190260:120072740 | 1 |
| roads: inside the merged junction j:260192265:120091892 | 1 |
| junctions: merged into junction j:260192265:120091892 | 1 |
| roads: inside the merged junction j:260194029:120173936 | 1 |
| junctions: merged into junction j:260194029:120173936 | 1 |
| roads: inside the merged junction j:260194033:120158918 | 1 |
| junctions: merged into junction j:260194033:120158918 | 1 |
| roads: inside the merged junction j:260196050:120167649 | 1 |
| junctions: merged into junction j:260196050:120167649 | 1 |
| roads: inside the merged junction j:260196927:120069263 | 1 |
| junctions: merged into junction j:260196927:120069263 | 1 |
| roads: inside the merged junction j:260198268:120213840 | 1 |
| junctions: merged into junction j:260198268:120213840 | 1 |
| roads: inside the merged junction j:260200405:120083830 | 1 |
| junctions: merged into junction j:260200405:120083830 | 1 |
| roads: inside the merged junction j:260200530:120067387 | 1 |
| junctions: merged into junction j:260200530:120067387 | 1 |
| roads: inside the merged junction j:260201730:120164613 | 1 |
| junctions: merged into junction j:260201730:120164613 | 1 |
| roads: inside the merged junction j:260201839:120159102 | 1 |
| junctions: merged into junction j:260201839:120159102 | 1 |
| roads: inside the merged junction j:260205876:120167505 | 1 |
| junctions: merged into junction j:260205876:120167505 | 1 |
| roads: inside the merged junction j:260207131:120076794 | 1 |
| junctions: merged into junction j:260207131:120076794 | 1 |
| roads: inside the merged junction j:260207469:120160971 | 1 |
| junctions: merged into junction j:260207469:120160971 | 1 |
| roads: inside the merged junction j:260208032:120125556 | 1 |
| junctions: merged into junction j:260208032:120125556 | 1 |
| roads: inside the merged junction j:260216565:120182407 | 1 |
| junctions: merged into junction j:260216565:120182407 | 1 |
| roads: inside the merged junction j:260222567:120153185 | 1 |
| junctions: merged into junction j:260222567:120153185 | 1 |
| roads: inside the merged junction j:260225182:120151811 | 1 |
| junctions: merged into junction j:260225182:120151811 | 1 |
| roads: inside the merged junction j:260228265:120094102 | 1 |
| junctions: merged into junction j:260228265:120094102 | 1 |
| roads: inside the merged junction j:260234010:120087798 | 1 |
| junctions: merged into junction j:260234010:120087798 | 1 |
| roads: inside the merged junction j:260245019:120192818 | 1 |
| junctions: merged into junction j:260245019:120192818 | 1 |
| roads: inside the merged junction j:260246394:120189137 | 1 |
| junctions: merged into junction j:260246394:120189137 | 1 |
| roads: inside the merged junction j:260249240:120149401 | 1 |
| junctions: merged into junction j:260249240:120149401 | 1 |
| roads: inside the merged junction j:260252930:120176285 | 1 |
| junctions: merged into junction j:260252930:120176285 | 1 |
| roads: inside the merged junction j:260252950:120198904 | 1 |
| junctions: merged into junction j:260252950:120198904 | 1 |
| roads: inside the merged junction j:260253469:120223125 | 1 |
| junctions: merged into junction j:260253469:120223125 | 1 |
| roads: inside the merged junction j:260258006:120210272 | 1 |
| junctions: merged into junction j:260258006:120210272 | 1 |
| roads: inside the merged junction j:260262600:120089658 | 1 |
| junctions: merged into junction j:260262600:120089658 | 1 |
| roads: inside the merged junction j:260265330:120205323 | 1 |
| junctions: merged into junction j:260265330:120205323 | 1 |
| roads: inside the merged junction j:260266107:120215050 | 1 |
| junctions: merged into junction j:260266107:120215050 | 1 |
| roads: inside the merged junction j:260267413:120076944 | 1 |
| junctions: merged into junction j:260267413:120076944 | 1 |
| roads: inside the merged junction j:260270514:120168134 | 1 |
| junctions: merged into junction j:260270514:120168134 | 1 |

### Brig VS (`brig`, region `valais`)

1600 m square · 8722 placements · 617 unplaced · pipeline 17.6 s + rules 0.7 s · built 2026-12-28 17:44

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 4119 |
| buildings | 2303 |
| roads | 1129 |
| points | 418 |
| junctions | 326 |
| ground | 191 |
| rail | 170 |
| bridges | 26 |
| hedges | 22 |
| waterways | 10 |
| water | 6 |
| vegetation-area | 2 |

<details><summary>buildings: 51 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/agriculture/timber-barn` | 405 |
| `assets/buildings/city/apartment-block-1950-1980` | 307 |
| `assets/buildings/industry/garden-house` | 243 |
| `assets/buildings/city/modern-apartments` | 223 |
| `assets/buildings/generic/fallback` | 170 |
| `assets/buildings/city/detached-house-1930-1970` | 162 |
| `assets/buildings/agriculture/machine-shed` | 128 |
| `assets/buildings/lemanic/winegrower-house` | 117 |
| `assets/buildings/city/terraced-houses` | 96 |
| `assets/buildings/industry/carport` | 93 |
| `assets/buildings/city/detached-house-1970-2000` | 88 |
| `assets/buildings/industry/garage` | 43 |
| `assets/buildings/industry/tool-shed` | 28 |
| `assets/buildings/city/modern-cube-house` | 16 |
| `assets/buildings/generic/canopy` | 15 |
| `assets/buildings/valais/valais-timber-house` | 12 |
| `assets/buildings/public/school-modern` | 12 |
| `assets/buildings/public/monastery` | 11 |
| `assets/buildings/city/estate-high-rise` | 11 |
| `assets/buildings/agriculture/field-hay-barn` | 10 |
| `assets/buildings/public/village-chapel` | 10 |
| `assets/buildings/public/village-inn` | 10 |
| `assets/buildings/city/commercial-street-block` | 8 |
| `assets/buildings/city/supermarket` | 7 |
| `assets/buildings/public/museum` | 6 |
| `assets/buildings/public/cemetery-chapel` | 6 |
| `assets/buildings/public/wayside-chapel` | 6 |
| `assets/buildings/public/hospital` | 6 |
| `assets/buildings/city/chalet-holiday-flats` | 5 |
| `assets/buildings/public/post-office` | 4 |
| `assets/buildings/public/village-church` | 4 |
| `assets/buildings/public/fortified-tower` | 4 |
| `assets/buildings/city/glass-office` | 4 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 3 |
| `assets/buildings/public/modern-hotel` | 3 |
| `assets/buildings/public/church-tower` | 3 |
| `assets/buildings/public/station-town` | 3 |
| `assets/buildings/public/ice-rink` | 2 |
| `assets/buildings/public/church-catholic` | 2 |
| `assets/buildings/industry/vehicle-workshop` | 2 |
| `assets/buildings/industry/industrial-hall` | 2 |
| `assets/buildings/public/castle` | 2 |
| `assets/buildings/industry/parking-garage` | 2 |
| `assets/buildings/public/railway-station` | 2 |
| `assets/buildings/public/sports-hall` | 1 |
| `assets/buildings/public/school-historic` | 1 |
| `assets/buildings/oldtown/old-town-row-house` | 1 |
| `assets/buildings/public/fire-station` | 1 |
| `assets/buildings/public/church-modern` | 1 |
| `assets/buildings/public/town-hall` | 1 |
| `assets/buildings/city/office-old` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/scots-pine` | 1943 |
| `assets/vegetation/tree/beech` | 1167 |
| `assets/vegetation/tree/lime` | 838 |
| `assets/vegetation/tree/generic-broadleaf` | 156 |
| `assets/vegetation/tree/blue-spruce` | 8 |
| `assets/vegetation/tree/oak` | 7 |

</details>

<details><summary>roads: 20 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/residential-street` | 320 |
| `profiles/road/footway` | 213 |
| `profiles/road/service-road` | 180 |
| `profiles/road/sidewalk` | 72 |
| `profiles/road/hiking-trail` | 59 |
| `profiles/road/tertiary-road` | 53 |
| `profiles/road/driveway` | 46 |
| `profiles/road/parking-aisle` | 40 |
| `profiles/road/village-road` | 32 |
| `profiles/road/pedestrian-zone` | 29 |
| `profiles/road/steps-path` | 21 |
| `profiles/road/cycleway` | 18 |
| `profiles/road/main-road` | 13 |
| `profiles/road/roundabout` | 11 |
| `profiles/road/old-town-lane` | 7 |
| `profiles/road/mountain-trail` | 6 |
| `profiles/road/meeting-zone` | 4 |
| `profiles/road/farm-track-grade-3` | 2 |
| `profiles/road/cycle-lane` | 2 |
| `profiles/road/farm-track-grade-2` | 1 |

</details>

<details><summary>rail: 3 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-siding` | 93 |
| `profiles/rail/standard-gauge-electrified` | 54 |
| `profiles/rail/narrow-gauge-electrified` | 23 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/ditch` | 7 |
| `surfaces/water/mountain-torrent` | 3 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 5 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 19 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/parking` | 82 |
| `surfaces/ground/meadow` | 36 |
| `surfaces/ground/sports-football` | 18 |
| `surfaces/ground/park` | 16 |
| `surfaces/ground/railway-yard` | 8 |
| `surfaces/ground/settlement` | 7 |
| `surfaces/ground/schoolyard` | 4 |
| `surfaces/ground/allotments` | 3 |
| `surfaces/ground/forest-floor-broadleaf` | 2 |
| `surfaces/ground/industrial-yard` | 2 |
| `surfaces/ground/rock` | 2 |
| `surfaces/ground/cemetery` | 2 |
| `surfaces/ground/sports-running-track` | 2 |
| `surfaces/ground/scrub` | 2 |
| `surfaces/ground/field-fallow` | 1 |
| `surfaces/ground/construction` | 1 |
| `surfaces/ground/slope-sunny` | 1 |
| `surfaces/ground/sports-tennis` | 1 |
| `surfaces/ground/garden` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 2 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 20 |
| `ensembles/vegetation/avenue` | 2 |

</details>

<details><summary>points: 33 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/street/bus-stop-pole` | 62 |
| `assets/props/bollard` | 46 |
| `assets/props/bench` | 35 |
| `assets/props/fountain-trough-stone` | 31 |
| `assets/props/waste-bin` | 31 |
| `ensembles/pois/shop-generic` | 26 |
| `ensembles/pois/shop-restaurant` | 22 |
| `assets/props/hydrant` | 22 |
| `assets/props/bike-rack` | 20 |
| `assets/props/bench-park` | 13 |
| `ensembles/pois/shop-clothing` | 12 |
| `assets/props/parking-meter` | 12 |
| `assets/props/letter-box` | 10 |
| `assets/props/dog-waste-bin` | 10 |
| `ensembles/pois/shop-grocery` | 8 |
| `ensembles/street/bus-stop` | 7 |
| `ensembles/pois/shop-hairdresser` | 7 |
| `ensembles/pois/shop-pharmacy` | 6 |
| `assets/props/drinking-tap` | 6 |
| `ensembles/pois/shop-cafe` | 5 |
| `ensembles/pois/shop-bank` | 4 |
| `ensembles/pois/shop-bar` | 3 |
| `assets/props/street-lamp-mountain` | 3 |
| `ensembles/street/parking-meter` | 2 |
| `ensembles/pois/shop-butcher` | 2 |
| `assets/props/town-fountain` | 2 |
| `ensembles/pois/shop-post-office` | 2 |
| `ensembles/pois/shop-bakery` | 2 |
| `ensembles/pois/shop-bike` | 2 |
| `assets/props/information-board` | 2 |
| `ensembles/pois/shop-pizzeria` | 1 |
| `ensembles/pois/shop-kiosk` | 1 |
| `ensembles/street/playground` | 1 |

</details>

<details><summary>bridges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 23 |
| `assets/structures/steel-truss-bridge` | 2 |
| `assets/structures/stone-arch-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 170 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 30 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 17 |
| rules/junctions.yaml → `assets/structures/t-junction` | 302 |
| rules/ground.yaml → `surfaces/ground/meadow` | 6 |
| rules/pois.yaml → `assets/props/none` | 312 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 210 |
| buildings: register entry without a 3D shell | 73 |
| roads: tunnel or culvert (not drawn) | 46 |
| lines: no rule table for barrier=wall | 29 |
| roads: stub shorter than the junction it leaves | 22 |
| lines: no rule table for barrier=fence | 21 |
| lines: no rule table for barrier=retaining_wall | 11 |
| buildings: no usable footprint | 8 |
| waterways: tunnel or culvert (not drawn) | 7 |
| roads: inside the merged junction j:264254135:113041472 | 6 |
| waterways: inside a water area (its flow reference) | 5 |
| junctions: merged into junction j:264254135:113041472 | 5 |
| roads: inside the merged junction j:264209455:112984649 | 4 |
| lines: no rule table for power=line | 3 |
| roads: inside the merged junction j:264167204:112949924 | 3 |
| roads: inside the merged junction j:264185395:112956132 | 3 |
| junctions: merged into junction j:264185395:112956132 | 3 |
| junctions: merged into junction j:264209455:112984649 | 3 |
| junctions: merged into junction j:264167204:112949924 | 2 |
| roads: inside the merged junction j:264168641:112895513 | 2 |
| junctions: merged into junction j:264168641:112895513 | 2 |
| roads: inside the merged junction j:264200891:112986279 | 2 |
| junctions: merged into junction j:264200891:112986279 | 2 |
| roads: inside the merged junction j:264226376:112951986 | 2 |
| junctions: merged into junction j:264226376:112951986 | 2 |
| roads: inside the merged junction j:264229886:112953286 | 2 |
| junctions: merged into junction j:264229886:112953286 | 2 |
| roads: inside the merged junction j:264239161:112943622 | 2 |
| junctions: merged into junction j:264239161:112943622 | 2 |
| roads: inside the merged junction j:264239665:112957921 | 2 |
| junctions: merged into junction j:264239665:112957921 | 2 |
| roads: inside the merged junction j:264241218:112893269 | 2 |
| junctions: merged into junction j:264241218:112893269 | 2 |
| roads: inside the merged junction j:264248591:112932946 | 2 |
| junctions: merged into junction j:264248591:112932946 | 2 |
| roads: inside the merged junction j:264260556:112985119 | 2 |
| junctions: merged into junction j:264260556:112985119 | 2 |
| roads: inside the merged junction j:264267651:112919051 | 2 |
| junctions: merged into junction j:264267651:112919051 | 2 |
| roads: inside the merged junction j:264278291:113039452 | 2 |
| junctions: merged into junction j:264278291:113039452 | 2 |
| lines: no rule table for power=substation | 1 |
| lines: no rule table for barrier=gate | 1 |
| lines: no rule table for barrier=jersey_barrier | 1 |
| junctions: fewer than two drawn arms | 1 |
| roads: inside the merged junction j:264165773:112951644 | 1 |
| junctions: merged into junction j:264165773:112951644 | 1 |
| roads: inside the merged junction j:264172834:112971896 | 1 |
| junctions: merged into junction j:264172834:112971896 | 1 |
| roads: inside the merged junction j:264176159:113004038 | 1 |
| junctions: merged into junction j:264176159:113004038 | 1 |
| roads: inside the merged junction j:264177033:112961119 | 1 |
| junctions: merged into junction j:264177033:112961119 | 1 |
| roads: inside the merged junction j:264181797:112981094 | 1 |
| junctions: merged into junction j:264181797:112981094 | 1 |
| roads: inside the merged junction j:264181957:112917307 | 1 |
| junctions: merged into junction j:264181957:112917307 | 1 |
| roads: inside the merged junction j:264182437:112890862 | 1 |
| junctions: merged into junction j:264182437:112890862 | 1 |
| roads: inside the merged junction j:264183848:112957430 | 1 |
| junctions: merged into junction j:264183848:112957430 | 1 |
| roads: inside the merged junction j:264189313:112891248 | 1 |
| junctions: merged into junction j:264189313:112891248 | 1 |
| roads: inside the merged junction j:264195232:112906872 | 1 |
| junctions: merged into junction j:264195232:112906872 | 1 |
| roads: inside the merged junction j:264195252:112986215 | 1 |
| junctions: merged into junction j:264195252:112986215 | 1 |
| roads: inside the merged junction j:264196292:112941735 | 1 |
| junctions: merged into junction j:264196292:112941735 | 1 |
| roads: inside the merged junction j:264198367:112938992 | 1 |
| junctions: merged into junction j:264198367:112938992 | 1 |
| roads: inside the merged junction j:264201870:112934301 | 1 |
| junctions: merged into junction j:264201870:112934301 | 1 |
| roads: inside the merged junction j:264209887:113012561 | 1 |
| junctions: merged into junction j:264209887:113012561 | 1 |
| roads: inside the merged junction j:264210351:112938749 | 1 |
| junctions: merged into junction j:264210351:112938749 | 1 |
| roads: inside the merged junction j:264212705:113029943 | 1 |
| junctions: merged into junction j:264212705:113029943 | 1 |
| roads: inside the merged junction j:264213112:112980406 | 1 |
| junctions: merged into junction j:264213112:112980406 | 1 |
| roads: inside the merged junction j:264215554:112900735 | 1 |
| junctions: merged into junction j:264215554:112900735 | 1 |
| roads: inside the merged junction j:264215610:113021249 | 1 |
| junctions: merged into junction j:264215610:113021249 | 1 |
| roads: inside the merged junction j:264219261:112999771 | 1 |
| junctions: merged into junction j:264219261:112999771 | 1 |
| roads: inside the merged junction j:264221689:112971624 | 1 |
| junctions: merged into junction j:264221689:112971624 | 1 |
| roads: inside the merged junction j:264222199:112947922 | 1 |
| junctions: merged into junction j:264222199:112947922 | 1 |
| roads: inside the merged junction j:264224582:112956176 | 1 |
| junctions: merged into junction j:264224582:112956176 | 1 |
| roads: inside the merged junction j:264226941:112956992 | 1 |
| junctions: merged into junction j:264226941:112956992 | 1 |
| roads: inside the merged junction j:264232219:112951382 | 1 |
| junctions: merged into junction j:264232219:112951382 | 1 |
| roads: inside the merged junction j:264232393:112957747 | 1 |
| junctions: merged into junction j:264232393:112957747 | 1 |
| roads: inside the merged junction j:264234497:112956045 | 1 |
| junctions: merged into junction j:264234497:112956045 | 1 |
| roads: inside the merged junction j:264236597:112964652 | 1 |
| junctions: merged into junction j:264236597:112964652 | 1 |
| roads: inside the merged junction j:264237189:112959779 | 1 |
| junctions: merged into junction j:264237189:112959779 | 1 |
| roads: inside the merged junction j:264239094:112918796 | 1 |
| junctions: merged into junction j:264239094:112918796 | 1 |
| roads: inside the merged junction j:264240408:112898118 | 1 |
| junctions: merged into junction j:264240408:112898118 | 1 |
| roads: inside the merged junction j:264242856:113041406 | 1 |
| junctions: merged into junction j:264242856:113041406 | 1 |
| roads: inside the merged junction j:264243188:112888837 | 1 |
| junctions: merged into junction j:264243188:112888837 | 1 |
| roads: inside the merged junction j:264244413:112951254 | 1 |
| junctions: merged into junction j:264244413:112951254 | 1 |
| roads: inside the merged junction j:264244550:112937634 | 1 |
| junctions: merged into junction j:264244550:112937634 | 1 |
| roads: inside the merged junction j:264246147:112948366 | 1 |
| junctions: merged into junction j:264246147:112948366 | 1 |
| roads: inside the merged junction j:264246266:112975177 | 1 |
| junctions: merged into junction j:264246266:112975177 | 1 |
| roads: inside the merged junction j:264250018:112992203 | 1 |
| junctions: merged into junction j:264250018:112992203 | 1 |
| roads: inside the merged junction j:264251271:112977965 | 1 |
| junctions: merged into junction j:264251271:112977965 | 1 |
| roads: inside the merged junction j:264254126:112925085 | 1 |
| junctions: merged into junction j:264254126:112925085 | 1 |
| roads: inside the merged junction j:264261715:112963921 | 1 |
| junctions: merged into junction j:264261715:112963921 | 1 |
| roads: inside the merged junction j:264262511:112899177 | 1 |
| junctions: merged into junction j:264262511:112899177 | 1 |
| roads: inside the merged junction j:264265401:112915196 | 1 |
| junctions: merged into junction j:264265401:112915196 | 1 |
| roads: inside the merged junction j:264265712:112919263 | 1 |
| junctions: merged into junction j:264265712:112919263 | 1 |
| roads: inside the merged junction j:264269999:112991893 | 1 |
| junctions: merged into junction j:264269999:112991893 | 1 |
| roads: inside the merged junction j:264274953:113015918 | 1 |
| junctions: merged into junction j:264274953:113015918 | 1 |
| roads: inside the merged junction j:264280691:112920334 | 1 |
| junctions: merged into junction j:264280691:112920334 | 1 |
| roads: inside the merged junction j:264285857:112942053 | 1 |
| junctions: merged into junction j:264285857:112942053 | 1 |
| roads: inside the merged junction j:264289075:112928283 | 1 |
| junctions: merged into junction j:264289075:112928283 | 1 |
| roads: inside the merged junction j:264289083:112936059 | 1 |
| junctions: merged into junction j:264289083:112936059 | 1 |
| roads: inside the merged junction j:264300815:112963049 | 1 |
| junctions: merged into junction j:264300815:112963049 | 1 |
| roads: shorter than its junction trims | 1 |

### Brusio GR (Bernina line) (`brusio`, region `grisons`)

1600 m square · 984 placements · 141 unplaced · pipeline 7 s + rules 0.3 s · built 2026-12-28 17:45

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| buildings | 391 |
| roads | 253 |
| ground | 115 |
| junctions | 87 |
| points | 70 |
| vegetation-area | 22 |
| rail | 20 |
| bridges | 13 |
| waterways | 12 |
| water | 1 |

<details><summary>buildings: 40 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/agriculture/timber-barn` | 70 |
| `assets/buildings/city/terraced-houses` | 44 |
| `assets/buildings/agriculture/machine-shed` | 42 |
| `assets/buildings/grisons/grisons-stone-house` | 38 |
| `assets/buildings/industry/garden-house` | 29 |
| `assets/buildings/city/detached-house-1970-2000` | 25 |
| `assets/buildings/agriculture/field-hay-barn` | 21 |
| `assets/buildings/industry/carport` | 21 |
| `assets/buildings/city/detached-house-1930-1970` | 17 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 15 |
| `assets/buildings/city/apartment-block-1950-1980` | 10 |
| `assets/buildings/industry/brick-factory` | 8 |
| `assets/buildings/industry/vehicle-workshop` | 5 |
| `assets/buildings/industry/tool-shed` | 4 |
| `assets/buildings/generic/canopy` | 4 |
| `assets/buildings/city/modern-apartments` | 4 |
| `assets/buildings/public/railway-station` | 3 |
| `assets/buildings/industry/garage` | 3 |
| `assets/buildings/public/village-chapel` | 2 |
| `assets/buildings/public/church-catholic` | 2 |
| `assets/buildings/city/modern-cube-house` | 2 |
| `assets/buildings/public/church-tower` | 2 |
| `assets/buildings/public/wayside-chapel` | 2 |
| `assets/buildings/city/chalet-holiday-flats` | 2 |
| `assets/buildings/industry/substation` | 1 |
| `assets/buildings/industry/power-station` | 1 |
| `assets/buildings/public/sports-hall` | 1 |
| `assets/buildings/generic/fallback` | 1 |
| `assets/buildings/industry/industrial-hall` | 1 |
| `assets/buildings/public/school-modern` | 1 |
| `assets/buildings/public/village-church` | 1 |
| `assets/buildings/public/village-inn` | 1 |
| `assets/buildings/oldtown/old-town-row-house` | 1 |
| `assets/buildings/public/town-hall` | 1 |
| `assets/buildings/city/commercial-street-block` | 1 |
| `assets/buildings/industry/parking-garage` | 1 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/public/museum` | 1 |
| `assets/buildings/public/post-office` | 1 |
| `assets/buildings/industry/water-reservoir` | 1 |

</details>

<details><summary>roads: 15 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/service-road` | 52 |
| `profiles/road/residential-street` | 46 |
| `profiles/road/main-road` | 30 |
| `profiles/road/farm-track-grade-3` | 29 |
| `profiles/road/hiking-trail` | 20 |
| `profiles/road/village-road` | 18 |
| `profiles/road/footway` | 16 |
| `profiles/road/mountain-trail` | 11 |
| `profiles/road/farm-track-grade-1` | 7 |
| `profiles/road/driveway` | 7 |
| `profiles/road/farm-track-grade-4` | 6 |
| `profiles/road/farm-track-grade-2` | 5 |
| `profiles/road/steps-path` | 3 |
| `profiles/road/farm-track-grade-5` | 2 |
| `profiles/road/parking-aisle` | 1 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/narrow-gauge-electrified` | 20 |

</details>

<details><summary>waterways: 3 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 10 |
| `surfaces/water/river` | 1 |
| `surfaces/water/ditch` | 1 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 17 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/meadow` | 35 |
| `surfaces/ground/scree` | 17 |
| `surfaces/ground/forest-floor-broadleaf` | 14 |
| `surfaces/ground/garden` | 9 |
| `surfaces/ground/railway-yard` | 6 |
| `surfaces/ground/parking` | 6 |
| `surfaces/ground/scrub` | 5 |
| `surfaces/ground/forest-floor-conifer` | 4 |
| `surfaces/ground/orchard-standard` | 4 |
| `surfaces/ground/settlement` | 3 |
| `surfaces/ground/slope-sunny` | 3 |
| `surfaces/ground/rock` | 3 |
| `surfaces/ground/sports-football` | 2 |
| `surfaces/ground/slope-shady` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/park` | 1 |
| `surfaces/ground/sand` | 1 |

</details>

<details><summary>vegetation-area: 2 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 18 |
| `ensembles/vegetation/orchard` | 4 |

</details>

<details><summary>points: 15 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 14 |
| `assets/props/hydrant` | 14 |
| `ensembles/street/bus-stop-pole` | 11 |
| `assets/props/fountain-trough-stone` | 5 |
| `assets/props/dog-waste-bin` | 5 |
| `assets/props/wayside-shrine` | 5 |
| `assets/props/waste-bin` | 5 |
| `ensembles/pois/shop-bar` | 3 |
| `assets/props/letter-box` | 2 |
| `ensembles/pois/viewpoint` | 1 |
| `assets/props/fountain-trough` | 1 |
| `ensembles/street/bus-stop` | 1 |
| `assets/props/information-board` | 1 |
| `ensembles/pois/shop-bank` | 1 |
| `ensembles/pois/shop-restaurant` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 12 |
| `assets/structures/viaduct` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 1 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 10 |
| rules/junctions.yaml → `assets/structures/t-junction` | 82 |
| rules/ground.yaml → `surfaces/ground/meadow` | 3 |
| rules/pois.yaml → `assets/props/none` | 64 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 46 |
| buildings: register entry without a 3D shell | 25 |
| lines: no rule table for barrier=fence | 19 |
| waterways: tunnel or culvert (not drawn) | 9 |
| lines: no rule table for barrier=wall | 4 |
| lines: no rule table for power=minor_line | 3 |
| lines: no rule table for barrier=retaining_wall | 2 |
| roads: inside a building (drive-in or passage) | 2 |
| roads: inside the merged junction j:280703779:112662462 | 2 |
| junctions: merged into junction j:280703779:112662462 | 2 |
| roads: inside the merged junction j:280720411:112652636 | 2 |
| junctions: merged into junction j:280720411:112652636 | 2 |
| roads: inside the merged junction j:280730926:112641846 | 2 |
| junctions: merged into junction j:280730926:112641846 | 2 |
| roads: stub shorter than the junction it leaves | 2 |
| lines: no rule table for power=line | 1 |
| lines: no rule table for barrier=guard_rail | 1 |
| rail: tunnel or culvert (not drawn) | 1 |
| roads: inside the merged junction j:280652727:112704729 | 1 |
| junctions: merged into junction j:280652727:112704729 | 1 |
| roads: inside the merged junction j:280670371:112683001 | 1 |
| junctions: merged into junction j:280670371:112683001 | 1 |
| roads: inside the merged junction j:280701745:112660582 | 1 |
| junctions: merged into junction j:280701745:112660582 | 1 |
| roads: inside the merged junction j:280707401:112659986 | 1 |
| junctions: merged into junction j:280707401:112659986 | 1 |
| roads: inside the merged junction j:280708108:112740206 | 1 |
| junctions: merged into junction j:280708108:112740206 | 1 |
| roads: inside the merged junction j:280725670:112613589 | 1 |
| junctions: merged into junction j:280725670:112613589 | 1 |
| roads: inside the merged junction j:280732022:112629223 | 1 |
| junctions: merged into junction j:280732022:112629223 | 1 |

### Epesses/Cully VD (Lavaux) (`epesses`, region `lavaux`)

1600 m square · 6488 placements · 184 unplaced · pipeline 6.1 s + rules 0.4 s · built 2026-12-28 17:45

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 5395 |
| roads | 386 |
| buildings | 365 |
| ground | 115 |
| junctions | 89 |
| waterways | 39 |
| points | 39 |
| bridges | 21 |
| vegetation-area | 19 |
| rail | 18 |
| water | 2 |

<details><summary>buildings: 21 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/lemanic/winegrower-house` | 85 |
| `assets/buildings/agriculture/machine-shed` | 82 |
| `assets/buildings/agriculture/field-hay-barn` | 43 |
| `assets/buildings/agriculture/timber-barn` | 37 |
| `assets/buildings/city/detached-house-1930-1970` | 20 |
| `assets/buildings/industry/tool-shed` | 19 |
| `assets/buildings/city/terraced-houses` | 18 |
| `assets/buildings/industry/garden-house` | 17 |
| `assets/buildings/industry/garage` | 9 |
| `assets/buildings/industry/carport` | 9 |
| `assets/buildings/city/apartment-block-1950-1980` | 6 |
| `assets/buildings/city/detached-house-1970-2000` | 5 |
| `assets/buildings/public/village-inn` | 3 |
| `assets/buildings/city/commercial-street-block` | 2 |
| `assets/buildings/public/fortified-tower` | 2 |
| `assets/buildings/oldtown/old-town-row-house` | 2 |
| `assets/buildings/industry/vehicle-workshop` | 2 |
| `assets/buildings/public/railway-station` | 1 |
| `assets/buildings/city/supermarket` | 1 |
| `assets/buildings/industry/industrial-hall` | 1 |
| `assets/buildings/industry/brick-factory` | 1 |

</details>

<details><summary>trees: 8 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/beech` | 3747 |
| `assets/vegetation/tree/norway-spruce` | 882 |
| `assets/vegetation/tree/silver-fir` | 521 |
| `assets/vegetation/tree/generic-broadleaf` | 207 |
| `assets/vegetation/tree/oak` | 18 |
| `assets/vegetation/tree/lime` | 12 |
| `assets/vegetation/tree/blue-spruce` | 5 |
| `assets/vegetation/tree/palm` | 3 |

</details>

<details><summary>roads: 16 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/farm-track-grade-1` | 72 |
| `profiles/road/village-road` | 53 |
| `profiles/road/footway` | 52 |
| `profiles/road/tertiary-road` | 39 |
| `profiles/road/hiking-trail` | 32 |
| `profiles/road/service-road` | 29 |
| `profiles/road/motorway` | 24 |
| `profiles/road/farm-track-grade-3` | 19 |
| `profiles/road/steps-path` | 19 |
| `profiles/road/residential-street` | 13 |
| `profiles/road/driveway` | 12 |
| `profiles/road/sidewalk` | 12 |
| `profiles/road/main-road` | 6 |
| `profiles/road/farm-track-grade-2` | 2 |
| `profiles/road/farm-track-grade-4` | 1 |
| `profiles/road/cycle-lane` | 1 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 18 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 32 |
| `surfaces/water/ditch` | 7 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/small-lake` | 1 |
| `surfaces/water/lake` | 1 |

</details>

<details><summary>ground: 15 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/garden` | 31 |
| `surfaces/ground/vineyard` | 23 |
| `surfaces/ground/forest-floor-broadleaf` | 18 |
| `surfaces/ground/meadow` | 12 |
| `surfaces/ground/scrub` | 6 |
| `surfaces/ground/field-fallow` | 5 |
| `surfaces/ground/parking` | 5 |
| `surfaces/ground/railway-yard` | 4 |
| `surfaces/ground/slope-sunny` | 3 |
| `surfaces/ground/sand` | 3 |
| `surfaces/ground/settlement` | 1 |
| `surfaces/ground/industrial-yard` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/orchard-standard` | 1 |
| `surfaces/ground/park` | 1 |

</details>

<details><summary>vegetation-area: 2 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 18 |
| `ensembles/vegetation/orchard` | 1 |

</details>

<details><summary>points: 14 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/pois/viewpoint` | 6 |
| `assets/props/picnic-table` | 6 |
| `assets/props/fountain-trough` | 5 |
| `ensembles/pois/picnic-spot` | 3 |
| `assets/props/fountain-trough-stone` | 3 |
| `ensembles/street/bus-stop-pole` | 3 |
| `ensembles/pois/shop-generic` | 3 |
| `assets/props/letter-box` | 2 |
| `assets/props/bench` | 2 |
| `assets/props/bike-rack` | 2 |
| `ensembles/pois/shop-cafe` | 1 |
| `ensembles/pois/shop-grocery` | 1 |
| `ensembles/pois/shop-restaurant` | 1 |
| `assets/props/hydrant` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 20 |
| `assets/structures/steel-truss-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 35 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 14 |
| rules/junctions.yaml → `assets/structures/t-junction` | 78 |
| rules/water.yaml → `surfaces/water/small-lake` | 1 |
| rules/ground.yaml → `surfaces/ground/meadow` | 3 |
| rules/pois.yaml → `assets/props/none` | 24 |

**Unplaced**

| domain: reason | count |
|---|---:|
| buildings: register entry without a 3D shell | 62 |
| waterways: tunnel or culvert (not drawn) | 32 |
| points: the rules give nothing to place (assets/props/none) | 32 |
| roads: stub shorter than the junction it leaves | 9 |
| roads: tunnel or culvert (not drawn) | 8 |
| buildings: no usable footprint | 4 |
| lines: no rule table for power=line | 3 |
| lines: no rule table for barrier=retaining_wall | 3 |
| rail: tunnel or culvert (not drawn) | 2 |
| junctions: fewer than two drawn arms | 2 |
| roads: inside the merged junction j:254676617:114923824 | 2 |
| junctions: merged into junction j:254676617:114923824 | 2 |
| roads: inside the merged junction j:254739375:114916079 | 2 |
| junctions: merged into junction j:254739375:114916079 | 2 |
| roads: inside the merged junction j:254771311:114893487 | 2 |
| junctions: merged into junction j:254771311:114893487 | 2 |
| lines: no rule table for barrier=wall | 1 |
| roads: inside the merged junction j:254618265:114891511 | 1 |
| junctions: merged into junction j:254618265:114891511 | 1 |
| roads: inside the merged junction j:254621051:114996241 | 1 |
| junctions: merged into junction j:254621051:114996241 | 1 |
| roads: inside the merged junction j:254625047:114997500 | 1 |
| junctions: merged into junction j:254625047:114997500 | 1 |
| roads: inside the merged junction j:254647304:114998366 | 1 |
| junctions: merged into junction j:254647304:114998366 | 1 |
| roads: inside the merged junction j:254696570:114905517 | 1 |
| junctions: merged into junction j:254696570:114905517 | 1 |
| roads: inside the merged junction j:254707006:114906991 | 1 |
| junctions: merged into junction j:254707006:114906991 | 1 |
| roads: inside the merged junction j:254759689:115002006 | 1 |
| junctions: merged into junction j:254759689:115002006 | 1 |

### Evolène VS (`evolene`, region `valais`)

1600 m square · 13195 placements · 176 unplaced · pipeline 6.4 s + rules 0.4 s · built 2026-12-28 17:45

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 11803 |
| buildings | 747 |
| roads | 348 |
| junctions | 118 |
| ground | 91 |
| vegetation-area | 52 |
| points | 29 |
| bridges | 4 |
| waterways | 2 |
| water | 1 |

<details><summary>buildings: 34 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/agriculture/maiensaess-hut` | 158 |
| `assets/buildings/city/chalet-holiday-flats` | 110 |
| `assets/buildings/industry/garden-house` | 88 |
| `assets/buildings/valais/valais-timber-house` | 81 |
| `assets/buildings/agriculture/machine-shed` | 60 |
| `assets/buildings/city/apartment-block-1950-1980` | 51 |
| `assets/buildings/city/terraced-houses` | 38 |
| `assets/buildings/agriculture/timber-barn` | 34 |
| `assets/buildings/city/detached-house-1930-1970` | 26 |
| `assets/buildings/industry/garage` | 23 |
| `assets/buildings/public/village-inn` | 14 |
| `assets/buildings/valais/raccard` | 8 |
| `assets/buildings/industry/vehicle-workshop` | 7 |
| `assets/buildings/city/commercial-street-block` | 6 |
| `assets/buildings/industry/industrial-hall` | 5 |
| `assets/buildings/industry/carport` | 4 |
| `assets/buildings/industry/tool-shed` | 4 |
| `assets/buildings/public/grand-hotel` | 4 |
| `assets/buildings/public/church-catholic` | 3 |
| `assets/buildings/generic/fallback` | 3 |
| `assets/buildings/city/modern-cube-house` | 3 |
| `assets/buildings/public/museum` | 3 |
| `assets/buildings/public/modern-hotel` | 2 |
| `assets/buildings/city/modern-apartments` | 2 |
| `assets/buildings/city/supermarket` | 1 |
| `assets/buildings/industry/parking-garage` | 1 |
| `assets/buildings/public/school-modern` | 1 |
| `assets/buildings/public/cemetery-chapel` | 1 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/public/wayside-chapel` | 1 |
| `assets/buildings/public/town-hall` | 1 |
| `assets/buildings/public/church-tower` | 1 |
| `assets/buildings/industry/brick-factory` | 1 |
| `assets/buildings/oldtown/old-town-row-house` | 1 |

</details>

<details><summary>trees: 5 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 6489 |
| `assets/vegetation/tree/european-larch` | 2714 |
| `assets/vegetation/tree/sycamore-maple` | 1903 |
| `assets/vegetation/tree/birch` | 643 |
| `assets/vegetation/tree/lime` | 54 |

</details>

<details><summary>roads: 20 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/secondary-road` | 38 |
| `profiles/road/farm-track-grade-3` | 37 |
| `profiles/road/driveway` | 37 |
| `profiles/road/residential-street` | 36 |
| `profiles/road/service-road` | 29 |
| `profiles/road/tertiary-road` | 25 |
| `profiles/road/footway` | 23 |
| `profiles/road/hiking-trail` | 22 |
| `profiles/road/sidewalk` | 22 |
| `profiles/road/village-road` | 19 |
| `profiles/road/pass-road` | 12 |
| `profiles/road/farm-track-grade-2` | 11 |
| `profiles/road/mountain-trail` | 9 |
| `profiles/road/meeting-zone` | 8 |
| `profiles/road/parking-aisle` | 5 |
| `profiles/road/farm-track-grade-4` | 4 |
| `profiles/road/farm-track-grade-5` | 3 |
| `profiles/road/farm-track-grade-1` | 3 |
| `profiles/road/roundabout` | 3 |
| `profiles/road/steps-path` | 2 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 1 |
| `surfaces/water/stream` | 1 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 12 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/forest-floor-conifer` | 50 |
| `surfaces/ground/meadow` | 7 |
| `surfaces/ground/parking` | 7 |
| `surfaces/ground/scrub` | 7 |
| `surfaces/ground/slope-sunny` | 4 |
| `surfaces/ground/sports-football` | 4 |
| `surfaces/ground/scree` | 3 |
| `surfaces/ground/rock` | 2 |
| `surfaces/ground/alpine-meadow` | 2 |
| `surfaces/ground/green-alder` | 2 |
| `surfaces/ground/park` | 2 |
| `surfaces/ground/cemetery` | 1 |

</details>

<details><summary>vegetation-area: 3 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 43 |
| `ensembles/forest/interior-larch-arolla` | 7 |
| `ensembles/vegetation/alpine-shrubs` | 2 |

</details>

<details><summary>points: 12 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/street/bus-stop-pole` | 8 |
| `ensembles/pois/shop-restaurant` | 7 |
| `ensembles/pois/shop-bakery` | 3 |
| `ensembles/pois/shop-bank` | 2 |
| `assets/props/letter-box` | 2 |
| `ensembles/pois/shop-pharmacy` | 1 |
| `ensembles/pois/shop-grocery` | 1 |
| `ensembles/pois/shop-souvenir` | 1 |
| `ensembles/street/school-forecourt` | 1 |
| `ensembles/pois/shop-bike` | 1 |
| `assets/props/wayside-cross` | 1 |
| `assets/props/fountain-trough-stone` | 1 |

</details>

<details><summary>bridges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 4 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 3 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 14 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 4 |
| rules/junctions.yaml → `assets/structures/t-junction` | 112 |
| rules/ground.yaml → `surfaces/ground/meadow` | 2 |
| rules/pois.yaml → `assets/props/none` | 12 |

**Unplaced**

| domain: reason | count |
|---|---:|
| buildings: register entry without a 3D shell | 70 |
| points: the rules give nothing to place (assets/props/none) | 43 |
| roads: inside the merged junction j:260478936:110633102 | 5 |
| junctions: merged into junction j:260478936:110633102 | 4 |
| roads: inside the merged junction j:260393865:110723232 | 3 |
| roads: inside the merged junction j:260429817:110688180 | 3 |
| junctions: merged into junction j:260429817:110688180 | 3 |
| roads: stub shorter than the junction it leaves | 3 |
| junctions: merged into junction j:260393865:110723232 | 2 |
| roads: inside the merged junction j:260439973:110700603 | 2 |
| junctions: merged into junction j:260439973:110700603 | 2 |
| roads: inside the merged junction j:260443573:110692122 | 2 |
| junctions: merged into junction j:260443573:110692122 | 2 |
| waterways: inside a water area (its flow reference) | 1 |
| lines: no rule table for power=line | 1 |
| roads: inside the merged junction j:260367517:110756409 | 1 |
| junctions: merged into junction j:260367517:110756409 | 1 |
| roads: inside the merged junction j:260390506:110762926 | 1 |
| junctions: merged into junction j:260390506:110762926 | 1 |
| roads: inside the merged junction j:260394229:110723535 | 1 |
| junctions: merged into junction j:260394229:110723535 | 1 |
| roads: inside the merged junction j:260397405:110735116 | 1 |
| junctions: merged into junction j:260397405:110735116 | 1 |
| roads: inside the merged junction j:260424354:110704550 | 1 |
| junctions: merged into junction j:260424354:110704550 | 1 |
| roads: inside the merged junction j:260435374:110685759 | 1 |
| junctions: merged into junction j:260435374:110685759 | 1 |
| roads: inside the merged junction j:260440106:110682329 | 1 |
| junctions: merged into junction j:260440106:110682329 | 1 |
| roads: inside the merged junction j:260442192:110699949 | 1 |
| junctions: merged into junction j:260442192:110699949 | 1 |
| roads: inside the merged junction j:260444011:110679793 | 1 |
| junctions: merged into junction j:260444011:110679793 | 1 |
| roads: inside the merged junction j:260449100:110657354 | 1 |
| junctions: merged into junction j:260449100:110657354 | 1 |
| roads: inside the merged junction j:260453582:110683953 | 1 |
| junctions: merged into junction j:260453582:110683953 | 1 |
| roads: inside the merged junction j:260456821:110647357 | 1 |
| junctions: merged into junction j:260456821:110647357 | 1 |
| roads: inside the merged junction j:260458559:110638971 | 1 |
| junctions: merged into junction j:260458559:110638971 | 1 |
| roads: inside the merged junction j:260477272:110634663 | 1 |
| junctions: merged into junction j:260477272:110634663 | 1 |
| roads: inside the merged junction j:260477627:110633027 | 1 |
| junctions: merged into junction j:260477627:110633027 | 1 |

### Filisur GR (Landwasser viaduct) (`filisur`, region `grisons`)

1600 m square · 11285 placements · 199 unplaced · pipeline 4.9 s + rules 0.5 s · built 2026-12-28 17:45

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 10284 |
| buildings | 354 |
| roads | 273 |
| ground | 113 |
| junctions | 86 |
| points | 71 |
| rail | 40 |
| vegetation-area | 37 |
| bridges | 13 |
| hedges | 10 |
| waterways | 2 |
| water | 2 |

<details><summary>buildings: 34 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/chalet-holiday-flats` | 61 |
| `assets/buildings/agriculture/machine-shed` | 59 |
| `assets/buildings/city/terraced-houses` | 38 |
| `assets/buildings/agriculture/timber-barn` | 30 |
| `assets/buildings/agriculture/maiensaess-hut` | 29 |
| `assets/buildings/industry/garden-house` | 20 |
| `assets/buildings/grisons/grisons-stone-house` | 16 |
| `assets/buildings/industry/carport` | 12 |
| `assets/buildings/city/detached-house-1930-1970` | 11 |
| `assets/buildings/industry/garage` | 10 |
| `assets/buildings/agriculture/field-hay-barn` | 8 |
| `assets/buildings/city/apartment-block-1950-1980` | 8 |
| `assets/buildings/industry/substation` | 6 |
| `assets/buildings/public/railway-station` | 6 |
| `assets/buildings/public/wayside-chapel` | 5 |
| `assets/buildings/industry/tool-shed` | 4 |
| `assets/buildings/public/village-chapel` | 4 |
| `assets/buildings/public/grand-hotel` | 4 |
| `assets/buildings/generic/canopy` | 4 |
| `assets/buildings/city/detached-house-1970-2000` | 3 |
| `assets/buildings/agriculture/loose-housing-stable` | 2 |
| `assets/buildings/public/village-church` | 2 |
| `assets/buildings/public/museum` | 1 |
| `assets/buildings/industry/power-station` | 1 |
| `assets/buildings/industry/industrial-hall` | 1 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 1 |
| `assets/buildings/public/village-inn` | 1 |
| `assets/buildings/city/modern-cube-house` | 1 |
| `assets/buildings/city/supermarket` | 1 |
| `assets/buildings/industry/parking-garage` | 1 |
| `assets/buildings/industry/brick-factory` | 1 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/public/church-tower` | 1 |
| `assets/buildings/public/school-modern` | 1 |

</details>

<details><summary>trees: 7 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 5696 |
| `assets/vegetation/tree/beech` | 2869 |
| `assets/vegetation/tree/silver-fir` | 1070 |
| `assets/vegetation/tree/generic-broadleaf` | 530 |
| `assets/vegetation/tree/lime` | 107 |
| `assets/vegetation/tree/sycamore-maple` | 8 |
| `assets/vegetation/tree/thuja` | 4 |

</details>

<details><summary>roads: 15 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/residential-street` | 55 |
| `profiles/road/hiking-trail` | 38 |
| `profiles/road/driveway` | 29 |
| `profiles/road/service-road` | 24 |
| `profiles/road/farm-track-grade-2` | 22 |
| `profiles/road/farm-track-grade-3` | 21 |
| `profiles/road/secondary-road` | 15 |
| `profiles/road/farm-track-grade-5` | 15 |
| `profiles/road/village-road` | 13 |
| `profiles/road/farm-track-grade-4` | 12 |
| `profiles/road/footway` | 8 |
| `profiles/road/steps-path` | 8 |
| `profiles/road/mountain-trail` | 7 |
| `profiles/road/farm-track-grade-1` | 5 |
| `profiles/road/parking-aisle` | 1 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/narrow-gauge-electrified` | 40 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 1 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 1 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 13 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/scrub` | 32 |
| `surfaces/ground/forest-floor-conifer` | 20 |
| `surfaces/ground/forest-floor-broadleaf` | 17 |
| `surfaces/ground/meadow` | 15 |
| `surfaces/ground/parking` | 8 |
| `surfaces/ground/railway-yard` | 5 |
| `surfaces/ground/garden` | 4 |
| `surfaces/ground/slope-sunny` | 4 |
| `surfaces/ground/rock` | 3 |
| `surfaces/ground/settlement` | 2 |
| `surfaces/ground/golf-course` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/park` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 37 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/mixed-field` | 9 |
| `ensembles/vegetation/poplar-row` | 1 |

</details>

<details><summary>points: 23 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 17 |
| `assets/props/street-lamp-mountain` | 9 |
| `assets/props/waste-bin` | 5 |
| `ensembles/pois/viewpoint` | 4 |
| `assets/props/bench-view` | 4 |
| `ensembles/street/bus-stop-pole` | 3 |
| `assets/props/fountain-trough` | 3 |
| `assets/props/picnic-table` | 3 |
| `assets/props/hydrant` | 3 |
| `assets/props/flagpole` | 3 |
| `ensembles/pois/picnic-spot` | 2 |
| `assets/props/information-board` | 2 |
| `assets/props/wayside-cross` | 2 |
| `assets/props/fire-pit` | 2 |
| `ensembles/pois/shop-grocery` | 1 |
| `assets/props/dog-waste-bin` | 1 |
| `assets/agriculture/cattle-trough` | 1 |
| `assets/props/phone-booth` | 1 |
| `assets/props/letter-box` | 1 |
| `ensembles/pois/shop-restaurant` | 1 |
| `ensembles/pois/shop-farm` | 1 |
| `assets/props/memorial` | 1 |
| `ensembles/pois/shop-bar` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 11 |
| `assets/structures/viaduct` | 2 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 6 |
| rules/junctions.yaml → `assets/structures/t-junction` | 83 |
| rules/ground.yaml → `surfaces/ground/meadow` | 6 |
| rules/pois.yaml → `assets/props/none` | 61 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 75 |
| buildings: register entry without a 3D shell | 50 |
| lines: no rule table for barrier=retaining_wall | 10 |
| roads: tunnel or culvert (not drawn) | 8 |
| lines: no rule table for barrier=wall | 7 |
| lines: no rule table for power=minor_line | 5 |
| roads: inside the merged junction j:277165550:117204718 | 3 |
| rail: tunnel or culvert (not drawn) | 2 |
| lines: no rule table for barrier=fence | 2 |
| roads: inside the merged junction j:277078059:117177363 | 2 |
| junctions: merged into junction j:277078059:117177363 | 2 |
| roads: inside the merged junction j:277108366:117232302 | 2 |
| junctions: merged into junction j:277165550:117204718 | 2 |
| roads: stub shorter than the junction it leaves | 2 |
| buildings: no usable footprint | 1 |
| lines: no rule table for power=plant | 1 |
| lines: no rule table for power=substation | 1 |
| lines: no rule table for barrier=guard_rail | 1 |
| roads: inside the merged junction j:277049065:117285151 | 1 |
| junctions: merged into junction j:277049065:117285151 | 1 |
| roads: inside the merged junction j:277064819:117307504 | 1 |
| junctions: merged into junction j:277064819:117307504 | 1 |
| roads: inside the merged junction j:277081519:117157173 | 1 |
| junctions: merged into junction j:277081519:117157173 | 1 |
| roads: inside the merged junction j:277089700:117295134 | 1 |
| junctions: merged into junction j:277089700:117295134 | 1 |
| roads: inside the merged junction j:277098447:117301244 | 1 |
| junctions: merged into junction j:277098447:117301244 | 1 |
| junctions: merged into junction j:277108366:117232302 | 1 |
| roads: inside the merged junction j:277143602:117162661 | 1 |
| junctions: merged into junction j:277143602:117162661 | 1 |
| roads: inside the merged junction j:277162821:117158019 | 1 |
| junctions: merged into junction j:277162821:117158019 | 1 |
| roads: inside the merged junction j:277175552:117207965 | 1 |
| junctions: merged into junction j:277175552:117207965 | 1 |
| roads: inside the merged junction j:277181670:117181104 | 1 |
| junctions: merged into junction j:277181670:117181104 | 1 |
| roads: inside the merged junction j:277183546:117175362 | 1 |
| junctions: merged into junction j:277183546:117175362 | 1 |
| roads: inside the merged junction j:277184800:117162075 | 1 |
| junctions: merged into junction j:277184800:117162075 | 1 |

### Genève Cornavin GE (`geneva`, region `geneva`)

1600 m square · 11905 placements · 2953 unplaced · pipeline 63.4 s + rules 1.2 s · built 2026-12-28 17:46

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| roads | 4092 |
| points | 2888 |
| buildings | 1901 |
| trees | 1785 |
| junctions | 609 |
| ground | 416 |
| rail | 139 |
| bridges | 35 |
| water | 19 |
| hedges | 13 |
| vegetation-area | 7 |
| waterways | 1 |

<details><summary>buildings: 52 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/generic/fallback` | 351 |
| `assets/buildings/city/apartment-block-1950-1980` | 269 |
| `assets/buildings/city/grunderzeit-block` | 184 |
| `assets/buildings/industry/garden-house` | 133 |
| `assets/buildings/public/village-inn` | 86 |
| `assets/buildings/city/modern-apartments` | 84 |
| `assets/buildings/city/office-old` | 80 |
| `assets/buildings/lemanic/lake-geneva-house` | 68 |
| `assets/buildings/city/commercial-street-block` | 63 |
| `assets/buildings/city/estate-high-rise` | 61 |
| `assets/buildings/industry/vehicle-workshop` | 50 |
| `assets/buildings/agriculture/machine-shed` | 42 |
| `assets/buildings/industry/carport` | 36 |
| `assets/buildings/generic/canopy` | 30 |
| `assets/buildings/city/shopping-centre` | 29 |
| `assets/buildings/industry/brick-factory` | 27 |
| `assets/buildings/industry/tool-shed` | 24 |
| `assets/buildings/city/glass-office` | 22 |
| `assets/buildings/oldtown/old-town-row-house` | 19 |
| `assets/buildings/public/school-modern` | 19 |
| `assets/buildings/city/detached-house-1930-1970` | 17 |
| `assets/buildings/public/school-historic` | 14 |
| `assets/buildings/industry/industrial-hall` | 14 |
| `assets/buildings/public/village-church` | 13 |
| `assets/buildings/public/modern-hotel` | 13 |
| `assets/buildings/public/museum` | 13 |
| `assets/buildings/public/grand-hotel` | 12 |
| `assets/buildings/industry/garage` | 12 |
| `assets/buildings/city/supermarket` | 11 |
| `assets/buildings/agriculture/timber-barn` | 10 |
| `assets/buildings/public/post-office` | 10 |
| `assets/buildings/public/sports-hall` | 7 |
| `assets/buildings/public/hospital` | 7 |
| `assets/buildings/industry/parking-garage` | 7 |
| `assets/buildings/city/heimatstil-villa` | 7 |
| `assets/buildings/public/wayside-chapel` | 7 |
| `assets/buildings/city/terraced-houses` | 6 |
| `assets/buildings/public/town-hall` | 5 |
| `assets/buildings/public/fire-station` | 5 |
| `assets/buildings/public/church-modern` | 5 |
| `assets/buildings/public/railway-station` | 5 |
| `assets/buildings/industry/substation` | 4 |
| `assets/buildings/public/station-city` | 3 |
| `assets/buildings/city/villa` | 3 |
| `assets/buildings/public/church-tower` | 3 |
| `assets/buildings/public/station-town` | 3 |
| `assets/buildings/public/village-chapel` | 2 |
| `assets/buildings/public/church-catholic` | 2 |
| `assets/buildings/public/fortified-tower` | 1 |
| `assets/buildings/agriculture/field-hay-barn` | 1 |
| `assets/buildings/industry/power-station` | 1 |
| `assets/buildings/industry/logistics-warehouse` | 1 |

</details>

<details><summary>trees: 7 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 982 |
| `assets/vegetation/tree/beech` | 544 |
| `assets/vegetation/tree/generic-broadleaf` | 135 |
| `assets/vegetation/tree/plane` | 85 |
| `assets/vegetation/tree/oak` | 24 |
| `assets/vegetation/tree/blue-spruce` | 14 |
| `assets/vegetation/tree/palm` | 1 |

</details>

<details><summary>roads: 18 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/footway` | 1463 |
| `profiles/road/sidewalk` | 832 |
| `profiles/road/residential-street` | 463 |
| `profiles/road/cycle-lane` | 234 |
| `profiles/road/driveway` | 178 |
| `profiles/road/secondary-road` | 167 |
| `profiles/road/service-road` | 139 |
| `profiles/road/cycleway` | 125 |
| `profiles/road/steps-path` | 103 |
| `profiles/road/pedestrian-zone` | 101 |
| `profiles/road/parking-aisle` | 92 |
| `profiles/road/meeting-zone` | 58 |
| `profiles/road/tertiary-road` | 53 |
| `profiles/road/main-road` | 52 |
| `profiles/road/village-road` | 15 |
| `profiles/road/hiking-trail` | 13 |
| `profiles/road/old-town-lane` | 2 |
| `profiles/road/farm-track-grade-1` | 2 |

</details>

<details><summary>rail: 3 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 71 |
| `profiles/rail/street-tram` | 57 |
| `profiles/rail/standard-gauge-siding` | 11 |

</details>

<details><summary>waterways: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/canal` | 1 |

</details>

<details><summary>water: 4 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 15 |
| `surfaces/water/lake` | 2 |
| `surfaces/water/small-lake` | 1 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 18 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/meadow` | 123 |
| `surfaces/ground/garden` | 91 |
| `surfaces/ground/parking` | 53 |
| `surfaces/ground/park` | 52 |
| `surfaces/ground/urban-square` | 42 |
| `surfaces/ground/schoolyard` | 14 |
| `surfaces/ground/sports-football` | 11 |
| `surfaces/ground/construction` | 8 |
| `surfaces/ground/scrub` | 7 |
| `surfaces/ground/forest-floor-broadleaf` | 5 |
| `surfaces/ground/railway-yard` | 2 |
| `surfaces/ground/slope-shady` | 2 |
| `surfaces/ground/settlement` | 1 |
| `surfaces/ground/industrial-yard` | 1 |
| `surfaces/ground/orchard-standard` | 1 |
| `surfaces/ground/rock` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/forest-floor-conifer` | 1 |

</details>

<details><summary>vegetation-area: 2 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 6 |
| `ensembles/vegetation/orchard` | 1 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/laurel` | 12 |
| `assets/vegetation/hedge/mixed-field` | 1 |

</details>

<details><summary>points: 44 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/pois/shop-generic` | 362 |
| `assets/props/waste-bin` | 320 |
| `assets/props/bench-park` | 289 |
| `ensembles/pois/shop-restaurant` | 283 |
| `assets/props/bike-rack` | 236 |
| `assets/props/hydrant` | 185 |
| `ensembles/pois/shop-hairdresser` | 175 |
| `ensembles/pois/shop-bar` | 104 |
| `ensembles/pois/shop-clothing` | 88 |
| `ensembles/pois/shop-cafe` | 84 |
| `ensembles/pois/shop-grocery` | 73 |
| `assets/props/bench` | 59 |
| `assets/props/dog-waste-bin` | 57 |
| `assets/props/drinking-tap` | 53 |
| `assets/props/memorial` | 44 |
| `ensembles/street/bus-stop-pole` | 43 |
| `assets/props/bollard` | 34 |
| `ensembles/pois/shop-kiosk` | 33 |
| `ensembles/street/playground` | 29 |
| `ensembles/street/bus-stop` | 25 |
| `ensembles/pois/shop-bakery` | 25 |
| `ensembles/pois/shop-pharmacy` | 24 |
| `assets/props/letter-box` | 24 |
| `assets/props/flagpole` | 24 |
| `ensembles/pois/shop-bank` | 23 |
| `assets/props/street-lamp` | 22 |
| `assets/props/picnic-table` | 19 |
| `assets/props/parking-meter` | 18 |
| `ensembles/pois/shop-chocolate` | 17 |
| `ensembles/pois/shop-bike` | 15 |
| `ensembles/pois/shop-souvenir` | 15 |
| `assets/props/street-lamp-old-town` | 13 |
| `assets/props/street-lamp-modern` | 12 |
| `assets/props/town-fountain` | 11 |
| `ensembles/street/parking-meter` | 10 |
| `assets/props/fountain-trough-stone` | 9 |
| `assets/props/information-board` | 7 |
| `ensembles/pois/shop-butcher` | 6 |
| `ensembles/street/school-forecourt` | 5 |
| `ensembles/pois/shop-post-office` | 4 |
| `ensembles/pois/shop-pizzeria` | 4 |
| `ensembles/pois/shop-cheese` | 2 |
| `assets/props/fountain-trough` | 2 |
| `ensembles/pois/viewpoint` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 22 |
| `assets/structures/stone-arch-bridge` | 13 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 351 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 50 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 15 |
| rules/junctions.yaml → `assets/structures/t-junction` | 482 |
| rules/water.yaml → `surfaces/water/small-lake` | 1 |
| rules/ground.yaml → `surfaces/ground/meadow` | 22 |
| rules/pois.yaml → `assets/props/none` | 1506 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 1484 |
| buildings: register entry without a 3D shell | 334 |
| roads: tunnel or culvert (not drawn) | 293 |
| roads: stub shorter than the junction it leaves | 142 |
| lines: no rule table for barrier=fence | 126 |
| lines: no rule table for barrier=wall | 55 |
| lines: no rule table for barrier=handrail | 25 |
| lines: no rule table for barrier=retaining_wall | 25 |
| buildings: no usable footprint | 13 |
| roads: inside a building (drive-in or passage) | 7 |
| roads: inside the merged junction j:249917610:111799117 | 7 |
| junctions: merged into junction j:249917610:111799117 | 5 |
| roads: inside the merged junction j:249938671:111848873 | 5 |
| roads: shorter than its junction trims | 5 |
| rail: tunnel or culvert (not drawn) | 4 |
| lines: no rule table for power=generator | 4 |
| roads: inside the merged junction j:249918349:111794799 | 4 |
| junctions: merged into junction j:249938671:111848873 | 4 |
| roads: inside the merged junction j:249967876:111856311 | 4 |
| roads: inside the merged junction j:249975262:111779256 | 4 |
| junctions: merged into junction j:249975262:111779256 | 4 |
| roads: inside the merged junction j:249976430:111779434 | 4 |
| roads: inside the merged junction j:250007160:111851870 | 4 |
| roads: inside the merged junction j:250008386:111851563 | 4 |
| lines: no rule table for barrier=bollard | 3 |
| junctions: merged into junction j:249918349:111794799 | 3 |
| roads: inside the merged junction j:249930500:111901311 | 3 |
| roads: inside the merged junction j:249938580:111858144 | 3 |
| junctions: merged into junction j:249938580:111858144 | 3 |
| roads: inside the merged junction j:249952783:111849417 | 3 |
| junctions: merged into junction j:249952783:111849417 | 3 |
| junctions: merged into junction j:249967876:111856311 | 3 |
| roads: inside the merged junction j:249975939:111772937 | 3 |
| junctions: merged into junction j:249975939:111772937 | 3 |
| junctions: merged into junction j:249976430:111779434 | 3 |
| junctions: fewer than two drawn arms | 3 |
| roads: inside the merged junction j:249992792:111812141 | 3 |
| roads: inside the merged junction j:249996792:111826213 | 3 |
| roads: inside the merged junction j:249999279:111809966 | 3 |
| junctions: merged into junction j:249999279:111809966 | 3 |
| junctions: merged into junction j:250007160:111851870 | 3 |
| junctions: merged into junction j:250008386:111851563 | 3 |
| roads: inside the merged junction j:250013636:111863657 | 3 |
| junctions: merged into junction j:250013636:111863657 | 3 |
| roads: inside the merged junction j:250026835:111893080 | 3 |
| junctions: merged into junction j:250026835:111893080 | 3 |
| roads: inside the merged junction j:250058106:111775860 | 3 |
| roads: inside the merged junction j:250063675:111885175 | 3 |
| waterways: inside a water area (its flow reference) | 2 |
| lines: no rule table for barrier=guard_rail | 2 |
| lines: no rule table for barrier=kerb | 2 |
| roads: inside the merged junction j:249917710:111812387 | 2 |
| junctions: merged into junction j:249917710:111812387 | 2 |
| roads: inside the merged junction j:249920650:111818124 | 2 |
| junctions: merged into junction j:249920650:111818124 | 2 |
| roads: inside the merged junction j:249922913:111905035 | 2 |
| junctions: merged into junction j:249922913:111905035 | 2 |
| roads: inside the merged junction j:249923751:111823055 | 2 |
| junctions: merged into junction j:249923751:111823055 | 2 |
| roads: inside the merged junction j:249927883:111860049 | 2 |
| roads: inside the merged junction j:249928602:111872949 | 2 |
| junctions: merged into junction j:249928602:111872949 | 2 |
| roads: inside the merged junction j:249929099:111893216 | 2 |
| junctions: merged into junction j:249930500:111901311 | 2 |
| roads: inside the merged junction j:249932608:111816894 | 2 |
| junctions: merged into junction j:249932608:111816894 | 2 |
| roads: inside the merged junction j:249935515:111906679 | 2 |
| junctions: merged into junction j:249935515:111906679 | 2 |
| roads: inside the merged junction j:249941173:111916993 | 2 |
| junctions: merged into junction j:249941173:111916993 | 2 |
| roads: inside the merged junction j:249942066:111814988 | 2 |
| junctions: merged into junction j:249942066:111814988 | 2 |
| roads: inside the merged junction j:249980172:111849296 | 2 |
| junctions: merged into junction j:249980172:111849296 | 2 |
| roads: inside the merged junction j:249982044:111842061 | 2 |
| junctions: merged into junction j:249982044:111842061 | 2 |
| roads: inside the merged junction j:249982806:111826329 | 2 |
| junctions: merged into junction j:249982806:111826329 | 2 |
| roads: inside the merged junction j:249984920:111843660 | 2 |
| junctions: merged into junction j:249984920:111843660 | 2 |
| roads: inside the merged junction j:249989304:111891419 | 2 |
| junctions: merged into junction j:249989304:111891419 | 2 |
| junctions: merged into junction j:249992792:111812141 | 2 |
| junctions: merged into junction j:249996792:111826213 | 2 |
| roads: inside the merged junction j:249997878:111840984 | 2 |
| junctions: merged into junction j:249997878:111840984 | 2 |
| roads: inside the merged junction j:250001652:111782190 | 2 |
| junctions: merged into junction j:250001652:111782190 | 2 |
| roads: inside the merged junction j:250034074:111906833 | 2 |
| junctions: merged into junction j:250034074:111906833 | 2 |
| roads: inside the merged junction j:250037742:111914042 | 2 |
| junctions: merged into junction j:250037742:111914042 | 2 |
| junctions: merged into junction j:250058106:111775860 | 2 |
| roads: inside the merged junction j:250058594:111778651 | 2 |
| junctions: merged into junction j:250058594:111778651 | 2 |
| junctions: merged into junction j:250063675:111885175 | 2 |
| waterways: tunnel or culvert (not drawn) | 1 |
| lines: no rule table for barrier=chain | 1 |
| lines: no rule table for barrier=yes | 1 |
| roads: inside the merged junction j:249913592:111909863 | 1 |
| junctions: merged into junction j:249913592:111909863 | 1 |
| roads: inside the merged junction j:249915059:111799525 | 1 |
| junctions: merged into junction j:249915059:111799525 | 1 |
| roads: inside the merged junction j:249915132:111775016 | 1 |
| junctions: merged into junction j:249915132:111775016 | 1 |
| roads: inside the merged junction j:249916383:111830630 | 1 |
| junctions: merged into junction j:249916383:111830630 | 1 |
| roads: inside the merged junction j:249917065:111873213 | 1 |
| junctions: merged into junction j:249917065:111873213 | 1 |
| roads: inside the merged junction j:249917781:111878028 | 1 |
| junctions: merged into junction j:249917781:111878028 | 1 |
| roads: inside the merged junction j:249920376:111859419 | 1 |
| junctions: merged into junction j:249920376:111859419 | 1 |
| roads: inside the merged junction j:249920925:111853084 | 1 |
| junctions: merged into junction j:249920925:111853084 | 1 |
| roads: inside the merged junction j:249922504:111883760 | 1 |
| junctions: merged into junction j:249922504:111883760 | 1 |
| roads: inside the merged junction j:249924187:111867940 | 1 |
| junctions: merged into junction j:249924187:111867940 | 1 |
| roads: inside the merged junction j:249924832:111868564 | 1 |
| junctions: merged into junction j:249924832:111868564 | 1 |
| roads: inside the merged junction j:249925365:111882232 | 1 |
| junctions: merged into junction j:249925365:111882232 | 1 |
| roads: inside the merged junction j:249925910:111895898 | 1 |
| junctions: merged into junction j:249925910:111895898 | 1 |
| roads: inside the merged junction j:249925933:111842751 | 1 |
| junctions: merged into junction j:249925933:111842751 | 1 |
| roads: inside the merged junction j:249926986:111871041 | 1 |
| junctions: merged into junction j:249926986:111871041 | 1 |
| junctions: merged into junction j:249927883:111860049 | 1 |
| roads: inside the merged junction j:249928786:111830261 | 1 |
| junctions: merged into junction j:249928786:111830261 | 1 |
| junctions: merged into junction j:249929099:111893216 | 1 |
| roads: inside the merged junction j:249929715:111900628 | 1 |
| junctions: merged into junction j:249929715:111900628 | 1 |
| roads: inside the merged junction j:249929884:111813250 | 1 |
| junctions: merged into junction j:249929884:111813250 | 1 |
| roads: inside the merged junction j:249931478:111768706 | 1 |
| junctions: merged into junction j:249931478:111768706 | 1 |
| roads: inside the merged junction j:249932314:111890564 | 1 |
| junctions: merged into junction j:249932314:111890564 | 1 |
| roads: inside the merged junction j:249934393:111905383 | 1 |
| junctions: merged into junction j:249934393:111905383 | 1 |
| roads: inside the merged junction j:249934523:111797410 | 1 |
| junctions: merged into junction j:249934523:111797410 | 1 |
| roads: inside the merged junction j:249937679:111806290 | 1 |
| junctions: merged into junction j:249937679:111806290 | 1 |
| roads: inside the merged junction j:249938134:111884306 | 1 |
| junctions: merged into junction j:249938134:111884306 | 1 |
| roads: inside the merged junction j:249938270:111863787 | 1 |
| junctions: merged into junction j:249938270:111863787 | 1 |
| roads: inside the merged junction j:249939378:111809622 | 1 |
| junctions: merged into junction j:249939378:111809622 | 1 |
| roads: inside the merged junction j:249940135:111833395 | 1 |
| junctions: merged into junction j:249940135:111833395 | 1 |
| roads: inside the merged junction j:249943118:111808791 | 1 |
| junctions: merged into junction j:249943118:111808791 | 1 |
| roads: inside the merged junction j:249945649:111830969 | 1 |
| junctions: merged into junction j:249945649:111830969 | 1 |
| roads: inside the merged junction j:249946833:111824643 | 1 |
| junctions: merged into junction j:249946833:111824643 | 1 |
| roads: inside the merged junction j:249948223:111776590 | 1 |
| junctions: merged into junction j:249948223:111776590 | 1 |
| roads: inside the merged junction j:249949227:111779951 | 1 |
| junctions: merged into junction j:249949227:111779951 | 1 |
| roads: inside the merged junction j:249949261:111830183 | 1 |
| junctions: merged into junction j:249949261:111830183 | 1 |
| roads: inside the merged junction j:249950630:111886578 | 1 |
| junctions: merged into junction j:249950630:111886578 | 1 |
| roads: inside the merged junction j:249950874:111777087 | 1 |
| junctions: merged into junction j:249950874:111777087 | 1 |
| roads: inside the merged junction j:249953581:111812866 | 1 |
| junctions: merged into junction j:249953581:111812866 | 1 |
| roads: inside the merged junction j:249957389:111808787 | 1 |
| junctions: merged into junction j:249957389:111808787 | 1 |
| roads: inside the merged junction j:249961507:111862863 | 1 |
| junctions: merged into junction j:249961507:111862863 | 1 |
| roads: inside the merged junction j:249962715:111808278 | 1 |
| junctions: merged into junction j:249962715:111808278 | 1 |
| roads: inside the merged junction j:249963572:111779335 | 1 |
| junctions: merged into junction j:249963572:111779335 | 1 |
| roads: inside the merged junction j:249963693:111771830 | 1 |
| junctions: merged into junction j:249963693:111771830 | 1 |
| roads: inside the merged junction j:249964341:111867169 | 1 |
| junctions: merged into junction j:249964341:111867169 | 1 |
| roads: inside the merged junction j:249965168:111918838 | 1 |
| junctions: merged into junction j:249965168:111918838 | 1 |
| roads: inside the merged junction j:249965500:111775491 | 1 |
| junctions: merged into junction j:249965500:111775491 | 1 |
| roads: inside the merged junction j:249969375:111808905 | 1 |
| junctions: merged into junction j:249969375:111808905 | 1 |
| roads: inside the merged junction j:249970276:111775748 | 1 |
| junctions: merged into junction j:249970276:111775748 | 1 |
| roads: inside the merged junction j:249970529:111774719 | 1 |
| junctions: merged into junction j:249970529:111774719 | 1 |
| roads: inside the merged junction j:249971671:111838518 | 1 |
| junctions: merged into junction j:249971671:111838518 | 1 |
| roads: inside the merged junction j:249972645:111809209 | 1 |
| junctions: merged into junction j:249972645:111809209 | 1 |
| roads: inside the merged junction j:249972950:111805925 | 1 |
| junctions: merged into junction j:249972950:111805925 | 1 |
| roads: inside the merged junction j:249972972:111812187 | 1 |
| junctions: merged into junction j:249972972:111812187 | 1 |
| roads: inside the merged junction j:249973113:111779580 | 1 |
| junctions: merged into junction j:249973113:111779580 | 1 |
| roads: inside the merged junction j:249973879:111846116 | 1 |
| junctions: merged into junction j:249973879:111846116 | 1 |
| roads: inside the merged junction j:249975200:111780955 | 1 |
| junctions: merged into junction j:249975200:111780955 | 1 |
| roads: inside the merged junction j:249976506:111863093 | 1 |
| junctions: merged into junction j:249976506:111863093 | 1 |
| roads: inside the merged junction j:249977489:111846024 | 1 |
| junctions: merged into junction j:249977489:111846024 | 1 |
| roads: inside the merged junction j:249978095:111818893 | 1 |
| junctions: merged into junction j:249978095:111818893 | 1 |
| roads: inside the merged junction j:249978758:111855724 | 1 |
| junctions: merged into junction j:249978758:111855724 | 1 |
| roads: inside the merged junction j:249980121:111806376 | 1 |
| junctions: merged into junction j:249980121:111806376 | 1 |
| roads: inside the merged junction j:249982469:111808089 | 1 |
| junctions: merged into junction j:249982469:111808089 | 1 |
| roads: inside the merged junction j:249982612:111853938 | 1 |
| junctions: merged into junction j:249982612:111853938 | 1 |
| roads: inside the merged junction j:249984390:111778813 | 1 |
| junctions: merged into junction j:249984390:111778813 | 1 |
| roads: inside the merged junction j:249984847:111773891 | 1 |
| junctions: merged into junction j:249984847:111773891 | 1 |
| roads: inside the merged junction j:249985699:111813345 | 1 |
| junctions: merged into junction j:249985699:111813345 | 1 |
| roads: inside the merged junction j:249986059:111827963 | 1 |
| junctions: merged into junction j:249986059:111827963 | 1 |
| roads: inside the merged junction j:249988880:111831520 | 1 |
| junctions: merged into junction j:249988880:111831520 | 1 |
| roads: inside the merged junction j:249990036:111903422 | 1 |
| junctions: merged into junction j:249990036:111903422 | 1 |
| roads: inside the merged junction j:249991927:111795625 | 1 |
| junctions: merged into junction j:249991927:111795625 | 1 |
| roads: inside the merged junction j:249993334:111890786 | 1 |
| junctions: merged into junction j:249993334:111890786 | 1 |
| roads: inside the merged junction j:249993585:111836072 | 1 |
| junctions: merged into junction j:249993585:111836072 | 1 |
| roads: inside the merged junction j:249994400:111898090 | 1 |
| junctions: merged into junction j:249994400:111898090 | 1 |
| roads: inside the merged junction j:249995371:111921535 | 1 |
| junctions: merged into junction j:249995371:111921535 | 1 |
| roads: inside the merged junction j:249996586:111919708 | 1 |
| junctions: merged into junction j:249996586:111919708 | 1 |
| roads: inside the merged junction j:249997063:111796457 | 1 |
| junctions: merged into junction j:249997063:111796457 | 1 |
| roads: inside the merged junction j:249998497:111833280 | 1 |
| junctions: merged into junction j:249998497:111833280 | 1 |
| roads: inside the merged junction j:249999007:111779138 | 1 |
| junctions: merged into junction j:249999007:111779138 | 1 |
| roads: inside the merged junction j:249999492:111798136 | 1 |
| junctions: merged into junction j:249999492:111798136 | 1 |
| roads: inside the merged junction j:250002394:111807255 | 1 |
| junctions: merged into junction j:250002394:111807255 | 1 |
| roads: inside the merged junction j:250006492:111824506 | 1 |
| junctions: merged into junction j:250006492:111824506 | 1 |
| roads: inside the merged junction j:250008544:111836609 | 1 |
| junctions: merged into junction j:250008544:111836609 | 1 |
| roads: inside the merged junction j:250009760:111807925 | 1 |
| junctions: merged into junction j:250009760:111807925 | 1 |
| roads: inside the merged junction j:250012240:111804940 | 1 |
| junctions: merged into junction j:250012240:111804940 | 1 |
| roads: inside the merged junction j:250013249:111847181 | 1 |
| junctions: merged into junction j:250013249:111847181 | 1 |
| roads: inside the merged junction j:250013777:111843127 | 1 |
| junctions: merged into junction j:250013777:111843127 | 1 |
| roads: inside the merged junction j:250019721:111823341 | 1 |
| junctions: merged into junction j:250019721:111823341 | 1 |
| roads: inside the merged junction j:250019732:111818190 | 1 |
| junctions: merged into junction j:250019732:111818190 | 1 |
| roads: inside the merged junction j:250022417:111814449 | 1 |
| junctions: merged into junction j:250022417:111814449 | 1 |
| roads: inside the merged junction j:250023432:111839057 | 1 |
| junctions: merged into junction j:250023432:111839057 | 1 |
| roads: inside the merged junction j:250024839:111841893 | 1 |
| junctions: merged into junction j:250024839:111841893 | 1 |
| roads: inside the merged junction j:250030593:111900236 | 1 |
| junctions: merged into junction j:250030593:111900236 | 1 |
| roads: inside the merged junction j:250030882:111824082 | 1 |
| junctions: merged into junction j:250030882:111824082 | 1 |
| roads: inside the merged junction j:250030888:111879201 | 1 |
| junctions: merged into junction j:250030888:111879201 | 1 |
| roads: inside the merged junction j:250034188:111917348 | 1 |
| junctions: merged into junction j:250034188:111917348 | 1 |
| roads: inside the merged junction j:250034223:111830283 | 1 |
| junctions: merged into junction j:250034223:111830283 | 1 |
| roads: inside the merged junction j:250043586:111779992 | 1 |
| junctions: merged into junction j:250043586:111779992 | 1 |
| roads: inside the merged junction j:250044631:111882397 | 1 |
| junctions: merged into junction j:250044631:111882397 | 1 |
| roads: inside the merged junction j:250045735:111871706 | 1 |
| junctions: merged into junction j:250045735:111871706 | 1 |
| roads: inside the merged junction j:250047453:111855387 | 1 |
| junctions: merged into junction j:250047453:111855387 | 1 |
| roads: inside the merged junction j:250050248:111860862 | 1 |
| junctions: merged into junction j:250050248:111860862 | 1 |
| roads: inside the merged junction j:250051326:111787174 | 1 |
| junctions: merged into junction j:250051326:111787174 | 1 |
| roads: inside the merged junction j:250053604:111867589 | 1 |
| junctions: merged into junction j:250053604:111867589 | 1 |
| roads: inside the merged junction j:250055741:111778947 | 1 |
| junctions: merged into junction j:250055741:111778947 | 1 |
| roads: inside the merged junction j:250056982:111780718 | 1 |
| junctions: merged into junction j:250056982:111780718 | 1 |
| roads: inside the merged junction j:250057147:111777191 | 1 |
| junctions: merged into junction j:250057147:111777191 | 1 |
| roads: inside the merged junction j:250061669:111857935 | 1 |
| junctions: merged into junction j:250061669:111857935 | 1 |
| roads: inside the merged junction j:250068907:111855494 | 1 |
| junctions: merged into junction j:250068907:111855494 | 1 |
| roads: inside the merged junction j:250069595:111887501 | 1 |
| junctions: merged into junction j:250069595:111887501 | 1 |

### Guarda GR (Lower Engadin) (`guarda`, region `engadin`)

1600 m square · 9383 placements · 155 unplaced · pipeline 3.2 s + rules 0.4 s · built 2026-12-28 17:46

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 8581 |
| buildings | 219 |
| roads | 209 |
| ground | 161 |
| points | 76 |
| junctions | 57 |
| vegetation-area | 44 |
| waterways | 13 |
| bridges | 12 |
| rail | 7 |
| water | 4 |

<details><summary>buildings: 31 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/engadin/engadin-house` | 51 |
| `assets/buildings/agriculture/machine-shed` | 30 |
| `assets/buildings/agriculture/maiensaess-hut` | 26 |
| `assets/buildings/agriculture/timber-barn` | 24 |
| `assets/buildings/industry/garden-house` | 14 |
| `assets/buildings/city/chalet-holiday-flats` | 10 |
| `assets/buildings/city/terraced-houses` | 10 |
| `assets/buildings/engadin/old-engadin-house` | 8 |
| `assets/buildings/public/village-inn` | 6 |
| `assets/buildings/industry/carport` | 6 |
| `assets/buildings/industry/tool-shed` | 5 |
| `assets/buildings/industry/garage` | 4 |
| `assets/buildings/city/commercial-street-block` | 3 |
| `assets/buildings/public/wayside-chapel` | 2 |
| `assets/buildings/industry/brick-factory` | 2 |
| `assets/buildings/public/village-church` | 2 |
| `assets/buildings/city/apartment-block-1950-1980` | 2 |
| `assets/buildings/public/railway-station` | 1 |
| `assets/buildings/generic/canopy` | 1 |
| `assets/buildings/industry/industrial-hall` | 1 |
| `assets/buildings/public/village-chapel` | 1 |
| `assets/buildings/public/mountain-railway-station` | 1 |
| `assets/buildings/public/modern-hotel` | 1 |
| `assets/buildings/public/school-historic` | 1 |
| `assets/buildings/city/detached-house-1970-2000` | 1 |
| `assets/buildings/industry/vehicle-workshop` | 1 |
| `assets/buildings/city/detached-house-1930-1970` | 1 |
| `assets/buildings/public/museum` | 1 |
| `assets/buildings/public/fire-station` | 1 |
| `assets/buildings/generic/fallback` | 1 |
| `assets/buildings/industry/power-station` | 1 |

</details>

<details><summary>trees: 5 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/european-larch` | 3553 |
| `assets/vegetation/tree/norway-spruce` | 3204 |
| `assets/vegetation/tree/birch` | 1074 |
| `assets/vegetation/tree/sycamore-maple` | 719 |
| `assets/vegetation/tree/lime` | 31 |

</details>

<details><summary>roads: 18 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/hiking-trail` | 46 |
| `profiles/road/pass-road` | 27 |
| `profiles/road/residential-street` | 21 |
| `profiles/road/service-road` | 20 |
| `profiles/road/main-road` | 14 |
| `profiles/road/farm-track-grade-3` | 14 |
| `profiles/road/footway` | 12 |
| `profiles/road/farm-track-grade-2` | 11 |
| `profiles/road/mountain-trail` | 11 |
| `profiles/road/village-road` | 7 |
| `profiles/road/steps-path` | 6 |
| `profiles/road/parking-aisle` | 5 |
| `profiles/road/farm-track-grade-4` | 4 |
| `profiles/road/farm-track-grade-5` | 3 |
| `profiles/road/driveway` | 2 |
| `profiles/road/farm-track-grade-1` | 2 |
| `profiles/road/tertiary-road` | 2 |
| `profiles/road/roundabout` | 2 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/narrow-gauge-electrified` | 7 |

</details>

<details><summary>waterways: 3 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 9 |
| `surfaces/water/ditch` | 3 |
| `surfaces/water/stream` | 1 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 3 |
| `surfaces/water/pond` | 1 |

</details>

<details><summary>ground: 15 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/meadow` | 38 |
| `surfaces/ground/forest-floor-conifer` | 37 |
| `surfaces/ground/slope-sunny` | 21 |
| `surfaces/ground/scrub` | 20 |
| `surfaces/ground/rock` | 13 |
| `surfaces/ground/parking` | 7 |
| `surfaces/ground/green-alder` | 5 |
| `surfaces/ground/railway-yard` | 5 |
| `surfaces/ground/scree` | 5 |
| `surfaces/ground/settlement` | 2 |
| `surfaces/ground/garden` | 2 |
| `surfaces/ground/dwarf-pine` | 2 |
| `surfaces/ground/cemetery` | 2 |
| `surfaces/ground/sports-football` | 1 |
| `surfaces/ground/park` | 1 |

</details>

<details><summary>vegetation-area: 3 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 35 |
| `ensembles/vegetation/alpine-shrubs` | 7 |
| `ensembles/forest/interior-larch-arolla` | 2 |

</details>

<details><summary>points: 17 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench-view` | 15 |
| `assets/props/hydrant` | 14 |
| `assets/props/information-board` | 12 |
| `assets/props/bench` | 5 |
| `assets/props/fountain-trough-stone` | 4 |
| `assets/props/dog-waste-bin` | 4 |
| `assets/props/fountain-trough` | 3 |
| `ensembles/pois/shop-restaurant` | 3 |
| `ensembles/street/bus-stop-pole` | 3 |
| `ensembles/pois/village-fountain-square` | 2 |
| `assets/props/bike-rack` | 2 |
| `ensembles/pois/shop-generic` | 2 |
| `assets/props/fire-pit` | 2 |
| `assets/props/waste-bin` | 2 |
| `assets/props/letter-box` | 1 |
| `ensembles/pois/picnic-spot` | 1 |
| `ensembles/pois/shop-souvenir` | 1 |

</details>

<details><summary>bridges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/suspension-footbridge` | 8 |
| `assets/structures/concrete-beam-bridge` | 3 |
| `assets/structures/stone-arch-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 1 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 3 |
| rules/junctions.yaml → `assets/structures/t-junction` | 54 |
| rules/ground.yaml → `surfaces/ground/meadow` | 4 |
| rules/pois.yaml → `assets/props/none` | 67 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 62 |
| lines: no rule table for barrier=avalanche_protection | 25 |
| buildings: register entry without a 3D shell | 18 |
| waterways: tunnel or culvert (not drawn) | 5 |
| waterways: inside a water area (its flow reference) | 3 |
| lines: no rule table for barrier=fence | 3 |
| lines: no rule table for barrier=wall | 3 |
| rail: tunnel or culvert (not drawn) | 2 |
| lines: no rule table for power=minor_line | 2 |
| lines: no rule table for power=plant | 2 |
| roads: inside the merged junction j:280662949:118346972 | 2 |
| junctions: merged into junction j:280662949:118346972 | 2 |
| roads: inside the merged junction j:280712608:118406564 | 2 |
| junctions: merged into junction j:280712608:118406564 | 2 |
| roads: stub shorter than the junction it leaves | 2 |
| lines: no rule table for power=line | 1 |
| lines: no rule table for barrier=guard_rail | 1 |
| lines: no rule table for barrier=retaining_wall | 1 |
| roads: inside the merged junction j:280656652:118341393 | 1 |
| junctions: merged into junction j:280656652:118341393 | 1 |
| roads: inside the merged junction j:280669504:118406429 | 1 |
| junctions: merged into junction j:280669504:118406429 | 1 |
| roads: inside the merged junction j:280686734:118421383 | 1 |
| junctions: merged into junction j:280686734:118421383 | 1 |
| roads: inside the merged junction j:280693533:118349709 | 1 |
| junctions: merged into junction j:280693533:118349709 | 1 |
| roads: inside the merged junction j:280698017:118414253 | 1 |
| junctions: merged into junction j:280698017:118414253 | 1 |
| roads: inside the merged junction j:280713762:118367056 | 1 |
| junctions: merged into junction j:280713762:118367056 | 1 |
| roads: inside the merged junction j:280732917:118407851 | 1 |
| junctions: merged into junction j:280732917:118407851 | 1 |
| roads: inside the merged junction j:280755001:118417018 | 1 |
| junctions: merged into junction j:280755001:118417018 | 1 |
| roads: shorter than its junction trims | 1 |

### Lausanne VD (`lausanne`, region `lemanic`)

1600 m square · 12469 placements · 2359 unplaced · pipeline 52.7 s + rules 1.1 s · built 2026-12-28 17:47

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| roads | 3553 |
| trees | 2987 |
| buildings | 2442 |
| points | 2198 |
| junctions | 631 |
| ground | 357 |
| rail | 174 |
| hedges | 58 |
| bridges | 42 |
| vegetation-area | 13 |
| water | 12 |
| waterways | 2 |

<details><summary>buildings: 52 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/generic/fallback` | 336 |
| `assets/buildings/city/apartment-block-1950-1980` | 291 |
| `assets/buildings/lemanic/lake-geneva-house` | 259 |
| `assets/buildings/industry/garden-house` | 204 |
| `assets/buildings/agriculture/timber-barn` | 170 |
| `assets/buildings/city/grunderzeit-block` | 151 |
| `assets/buildings/lemanic/vaud-stone-farmhouse` | 117 |
| `assets/buildings/industry/carport` | 89 |
| `assets/buildings/city/commercial-street-block` | 77 |
| `assets/buildings/oldtown/old-town-row-house` | 58 |
| `assets/buildings/city/modern-apartments` | 58 |
| `assets/buildings/public/village-inn` | 52 |
| `assets/buildings/public/village-church` | 49 |
| `assets/buildings/city/office-old` | 48 |
| `assets/buildings/industry/vehicle-workshop` | 44 |
| `assets/buildings/agriculture/machine-shed` | 44 |
| `assets/buildings/public/school-modern` | 29 |
| `assets/buildings/city/estate-high-rise` | 29 |
| `assets/buildings/city/supermarket` | 29 |
| `assets/buildings/public/school-historic` | 28 |
| `assets/buildings/industry/garage` | 27 |
| `assets/buildings/industry/tool-shed` | 24 |
| `assets/buildings/generic/canopy` | 24 |
| `assets/buildings/city/shopping-centre` | 23 |
| `assets/buildings/public/museum` | 20 |
| `assets/buildings/public/hospital` | 17 |
| `assets/buildings/city/detached-house-1930-1970` | 16 |
| `assets/buildings/public/town-hall` | 14 |
| `assets/buildings/city/glass-office` | 13 |
| `assets/buildings/public/wayside-chapel` | 13 |
| `assets/buildings/public/post-office` | 11 |
| `assets/buildings/city/villa` | 9 |
| `assets/buildings/public/fire-station` | 8 |
| `assets/buildings/public/grand-hotel` | 8 |
| `assets/buildings/public/church-tower` | 8 |
| `assets/buildings/city/terraced-houses` | 5 |
| `assets/buildings/industry/brick-factory` | 5 |
| `assets/buildings/industry/industrial-hall` | 5 |
| `assets/buildings/city/heimatstil-villa` | 3 |
| `assets/buildings/public/sports-hall` | 3 |
| `assets/buildings/public/church-modern` | 3 |
| `assets/buildings/industry/parking-garage` | 3 |
| `assets/buildings/public/railway-station` | 3 |
| `assets/buildings/public/station-town` | 3 |
| `assets/buildings/industry/power-station` | 3 |
| `assets/buildings/public/modern-hotel` | 2 |
| `assets/buildings/public/village-chapel` | 2 |
| `assets/buildings/industry/petrol-station` | 1 |
| `assets/buildings/public/station-city` | 1 |
| `assets/buildings/city/modern-cube-house` | 1 |
| `assets/buildings/industry/logistics-warehouse` | 1 |
| `assets/buildings/public/church-catholic` | 1 |

</details>

<details><summary>trees: 9 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 1633 |
| `assets/vegetation/tree/beech` | 867 |
| `assets/vegetation/tree/lime` | 285 |
| `assets/vegetation/tree/plane` | 128 |
| `assets/vegetation/tree/silver-fir` | 58 |
| `assets/vegetation/tree/generic-broadleaf` | 7 |
| `assets/vegetation/tree/blue-spruce` | 5 |
| `assets/vegetation/tree/palm` | 3 |
| `assets/vegetation/tree/oak` | 1 |

</details>

<details><summary>roads: 18 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/footway` | 965 |
| `profiles/road/sidewalk` | 793 |
| `profiles/road/driveway` | 346 |
| `profiles/road/residential-street` | 285 |
| `profiles/road/steps-path` | 243 |
| `profiles/road/cycle-lane` | 151 |
| `profiles/road/tertiary-road` | 115 |
| `profiles/road/pedestrian-zone` | 115 |
| `profiles/road/service-road` | 108 |
| `profiles/road/parking-aisle` | 93 |
| `profiles/road/main-road` | 83 |
| `profiles/road/meeting-zone` | 83 |
| `profiles/road/hiking-trail` | 54 |
| `profiles/road/secondary-road` | 53 |
| `profiles/road/cycleway` | 27 |
| `profiles/road/roundabout` | 15 |
| `profiles/road/village-road` | 14 |
| `profiles/road/old-town-lane` | 10 |

</details>

<details><summary>rail: 4 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 115 |
| `profiles/rail/standard-gauge-siding` | 46 |
| `profiles/rail/standard-gauge` | 8 |
| `profiles/rail/street-tram` | 5 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/stream` | 1 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 12 |

</details>

<details><summary>ground: 18 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/parking` | 96 |
| `surfaces/ground/meadow` | 83 |
| `surfaces/ground/park` | 37 |
| `surfaces/ground/settlement` | 32 |
| `surfaces/ground/garden` | 20 |
| `surfaces/ground/sports-football` | 18 |
| `surfaces/ground/forest-floor-broadleaf` | 13 |
| `surfaces/ground/schoolyard` | 12 |
| `surfaces/ground/urban-square` | 11 |
| `surfaces/ground/scrub` | 9 |
| `surfaces/ground/sports-tennis` | 8 |
| `surfaces/ground/construction` | 7 |
| `surfaces/ground/slope-sunny` | 3 |
| `surfaces/ground/railway-yard` | 2 |
| `surfaces/ground/industrial-yard` | 2 |
| `surfaces/ground/allotments` | 2 |
| `surfaces/ground/sports-running-track` | 1 |
| `surfaces/ground/vineyard` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 13 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/laurel` | 57 |
| `ensembles/vegetation/avenue` | 1 |

</details>

<details><summary>points: 44 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/pois/shop-generic` | 289 |
| `assets/props/bollard` | 200 |
| `assets/props/bench-park` | 182 |
| `assets/props/bench` | 182 |
| `ensembles/pois/shop-restaurant` | 180 |
| `ensembles/pois/shop-clothing` | 138 |
| `assets/props/bike-rack` | 128 |
| `assets/props/hydrant` | 119 |
| `assets/props/waste-bin` | 107 |
| `ensembles/pois/shop-hairdresser` | 96 |
| `ensembles/pois/shop-bar` | 61 |
| `ensembles/pois/shop-grocery` | 53 |
| `ensembles/pois/shop-cafe` | 52 |
| `ensembles/street/bus-stop` | 51 |
| `ensembles/street/bus-stop-pole` | 43 |
| `assets/props/letter-box` | 36 |
| `ensembles/pois/shop-bakery` | 27 |
| `assets/props/street-lamp-old-town` | 27 |
| `ensembles/pois/shop-pharmacy` | 22 |
| `ensembles/pois/shop-kiosk` | 18 |
| `assets/props/town-fountain` | 17 |
| `ensembles/pois/shop-souvenir` | 17 |
| `assets/props/picnic-table` | 17 |
| `assets/props/fountain-trough-stone` | 14 |
| `assets/props/drinking-tap` | 14 |
| `assets/props/information-board` | 14 |
| `ensembles/pois/shop-chocolate` | 14 |
| `ensembles/pois/shop-bank` | 12 |
| `assets/props/street-lamp` | 9 |
| `assets/props/parking-meter` | 8 |
| `ensembles/pois/shop-bike` | 7 |
| `ensembles/street/school-forecourt` | 6 |
| `ensembles/pois/viewpoint` | 5 |
| `ensembles/pois/shop-post-office` | 5 |
| `ensembles/pois/shop-butcher` | 5 |
| `ensembles/street/parking-meter` | 4 |
| `ensembles/street/playground` | 4 |
| `assets/props/fountain-trough` | 3 |
| `assets/props/memorial` | 3 |
| `assets/props/dog-waste-bin` | 3 |
| `ensembles/pois/shop-cheese` | 2 |
| `assets/props/parcel-box` | 2 |
| `assets/agriculture/cattle-trough` | 1 |
| `ensembles/pois/shop-pizzeria` | 1 |

</details>

<details><summary>bridges: 5 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/stone-arch-bridge` | 20 |
| `assets/structures/concrete-beam-bridge` | 14 |
| `assets/structures/steel-truss-bridge` | 4 |
| `assets/structures/viaduct` | 3 |
| `assets/structures/suspension-footbridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 336 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 89 |
| rules/transit.yaml → `profiles/rail/standard-gauge` | 8 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 10 |
| rules/junctions.yaml → `assets/structures/t-junction` | 559 |
| rules/ground.yaml → `surfaces/ground/meadow` | 19 |
| rules/pois.yaml → `assets/props/none` | 1180 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 1156 |
| buildings: register entry without a 3D shell | 290 |
| roads: tunnel or culvert (not drawn) | 185 |
| lines: no rule table for barrier=wall | 101 |
| roads: stub shorter than the junction it leaves | 85 |
| lines: no rule table for barrier=retaining_wall | 52 |
| lines: no rule table for barrier=fence | 38 |
| rail: tunnel or culvert (not drawn) | 36 |
| buildings: no usable footprint | 14 |
| roads: inside a building (drive-in or passage) | 14 |
| junctions: fewer than two drawn arms | 7 |
| roads: inside the merged junction j:253812585:115150739 | 7 |
| lines: no rule table for power=generator | 6 |
| roads: inside the merged junction j:253758066:115186796 | 6 |
| junctions: merged into junction j:253812585:115150739 | 6 |
| junctions: merged into junction j:253758066:115186796 | 5 |
| roads: inside the merged junction j:253864112:115154631 | 5 |
| lines: no rule table for barrier=gate | 4 |
| junctions: merged into junction j:253864112:115154631 | 4 |
| roads: inside the merged junction j:253712756:115281197 | 3 |
| junctions: merged into junction j:253712756:115281197 | 3 |
| roads: inside the merged junction j:253767852:115146261 | 3 |
| junctions: merged into junction j:253767852:115146261 | 3 |
| roads: inside the merged junction j:253775635:115179044 | 3 |
| junctions: merged into junction j:253775635:115179044 | 3 |
| roads: inside the merged junction j:253788792:115173929 | 3 |
| junctions: merged into junction j:253788792:115173929 | 3 |
| roads: inside the merged junction j:253804767:115225121 | 3 |
| roads: inside the merged junction j:253842143:115250363 | 3 |
| junctions: merged into junction j:253842143:115250363 | 3 |
| roads: inside the merged junction j:253842990:115250692 | 3 |
| roads: inside the merged junction j:253845927:115139419 | 3 |
| junctions: merged into junction j:253845927:115139419 | 3 |
| roads: shorter than its junction trims | 3 |
| roads: inside the merged junction j:253707284:115284036 | 2 |
| junctions: merged into junction j:253707284:115284036 | 2 |
| roads: inside the merged junction j:253708284:115193249 | 2 |
| junctions: merged into junction j:253708284:115193249 | 2 |
| roads: inside the merged junction j:253719976:115195630 | 2 |
| junctions: merged into junction j:253719976:115195630 | 2 |
| roads: inside the merged junction j:253737730:115246282 | 2 |
| junctions: merged into junction j:253737730:115246282 | 2 |
| roads: inside the merged junction j:253738566:115157489 | 2 |
| junctions: merged into junction j:253738566:115157489 | 2 |
| roads: inside the merged junction j:253752415:115141094 | 2 |
| junctions: merged into junction j:253752415:115141094 | 2 |
| roads: inside the merged junction j:253752694:115204718 | 2 |
| junctions: merged into junction j:253752694:115204718 | 2 |
| roads: inside the merged junction j:253762421:115281094 | 2 |
| junctions: merged into junction j:253762421:115281094 | 2 |
| roads: inside the merged junction j:253767186:115228147 | 2 |
| junctions: merged into junction j:253767186:115228147 | 2 |
| roads: inside the merged junction j:253772491:115278062 | 2 |
| junctions: merged into junction j:253772491:115278062 | 2 |
| roads: inside the merged junction j:253777972:115212687 | 2 |
| junctions: merged into junction j:253777972:115212687 | 2 |
| roads: inside the merged junction j:253788782:115237412 | 2 |
| junctions: merged into junction j:253788782:115237412 | 2 |
| roads: inside the merged junction j:253795148:115237892 | 2 |
| junctions: merged into junction j:253795148:115237892 | 2 |
| junctions: merged into junction j:253804767:115225121 | 2 |
| roads: inside the merged junction j:253811208:115235437 | 2 |
| junctions: merged into junction j:253811208:115235437 | 2 |
| roads: inside the merged junction j:253814675:115279304 | 2 |
| junctions: merged into junction j:253814675:115279304 | 2 |
| roads: inside the merged junction j:253817387:115261070 | 2 |
| junctions: merged into junction j:253817387:115261070 | 2 |
| roads: inside the merged junction j:253819088:115146477 | 2 |
| junctions: merged into junction j:253819088:115146477 | 2 |
| roads: inside the merged junction j:253823152:115190517 | 2 |
| junctions: merged into junction j:253823152:115190517 | 2 |
| roads: inside the merged junction j:253832947:115151204 | 2 |
| junctions: merged into junction j:253832947:115151204 | 2 |
| roads: inside the merged junction j:253834359:115128471 | 2 |
| junctions: merged into junction j:253834359:115128471 | 2 |
| roads: inside the merged junction j:253842518:115204498 | 2 |
| junctions: merged into junction j:253842518:115204498 | 2 |
| junctions: merged into junction j:253842990:115250692 | 2 |
| roads: inside the merged junction j:253846126:115139161 | 2 |
| junctions: merged into junction j:253846126:115139161 | 2 |
| roads: inside the merged junction j:253848953:115140684 | 2 |
| junctions: merged into junction j:253848953:115140684 | 2 |
| roads: inside the merged junction j:253852359:115152544 | 2 |
| roads: inside the merged junction j:253863120:115225777 | 2 |
| junctions: merged into junction j:253863120:115225777 | 2 |
| lines: no rule table for barrier=block | 1 |
| waterways: tunnel or culvert (not drawn) | 1 |
| roads: inside the merged junction j:253708390:115184523 | 1 |
| junctions: merged into junction j:253708390:115184523 | 1 |
| roads: inside the merged junction j:253708814:115131527 | 1 |
| junctions: merged into junction j:253708814:115131527 | 1 |
| roads: inside the merged junction j:253709842:115203881 | 1 |
| junctions: merged into junction j:253709842:115203881 | 1 |
| roads: inside the merged junction j:253711155:115129250 | 1 |
| junctions: merged into junction j:253711155:115129250 | 1 |
| roads: inside the merged junction j:253712749:115202699 | 1 |
| junctions: merged into junction j:253712749:115202699 | 1 |
| roads: inside the merged junction j:253714350:115282096 | 1 |
| junctions: merged into junction j:253714350:115282096 | 1 |
| roads: inside the merged junction j:253717495:115273439 | 1 |
| junctions: merged into junction j:253717495:115273439 | 1 |
| roads: inside the merged junction j:253717626:115172308 | 1 |
| junctions: merged into junction j:253717626:115172308 | 1 |
| roads: inside the merged junction j:253721065:115273035 | 1 |
| junctions: merged into junction j:253721065:115273035 | 1 |
| roads: inside the merged junction j:253722448:115269506 | 1 |
| junctions: merged into junction j:253722448:115269506 | 1 |
| roads: inside the merged junction j:253723181:115252875 | 1 |
| junctions: merged into junction j:253723181:115252875 | 1 |
| roads: inside the merged junction j:253724263:115271304 | 1 |
| junctions: merged into junction j:253724263:115271304 | 1 |
| roads: inside the merged junction j:253724802:115229790 | 1 |
| junctions: merged into junction j:253724802:115229790 | 1 |
| roads: inside the merged junction j:253726446:115207628 | 1 |
| junctions: merged into junction j:253726446:115207628 | 1 |
| roads: inside the merged junction j:253729983:115260049 | 1 |
| junctions: merged into junction j:253729983:115260049 | 1 |
| roads: inside the merged junction j:253730279:115233758 | 1 |
| junctions: merged into junction j:253730279:115233758 | 1 |
| roads: inside the merged junction j:253732778:115239675 | 1 |
| junctions: merged into junction j:253732778:115239675 | 1 |
| roads: inside the merged junction j:253733621:115205994 | 1 |
| junctions: merged into junction j:253733621:115205994 | 1 |
| roads: inside the merged junction j:253736050:115205890 | 1 |
| junctions: merged into junction j:253736050:115205890 | 1 |
| roads: inside the merged junction j:253736488:115147229 | 1 |
| junctions: merged into junction j:253736488:115147229 | 1 |
| roads: inside the merged junction j:253737652:115213543 | 1 |
| junctions: merged into junction j:253737652:115213543 | 1 |
| roads: inside the merged junction j:253741065:115283954 | 1 |
| junctions: merged into junction j:253741065:115283954 | 1 |
| roads: inside the merged junction j:253746277:115156829 | 1 |
| junctions: merged into junction j:253746277:115156829 | 1 |
| roads: inside the merged junction j:253747324:115281249 | 1 |
| junctions: merged into junction j:253747324:115281249 | 1 |
| roads: inside the merged junction j:253749097:115145035 | 1 |
| junctions: merged into junction j:253749097:115145035 | 1 |
| roads: inside the merged junction j:253750207:115148738 | 1 |
| junctions: merged into junction j:253750207:115148738 | 1 |
| roads: inside the merged junction j:253751128:115151808 | 1 |
| junctions: merged into junction j:253751128:115151808 | 1 |
| roads: inside the merged junction j:253755666:115280144 | 1 |
| junctions: merged into junction j:253755666:115280144 | 1 |
| roads: inside the merged junction j:253756932:115269915 | 1 |
| junctions: merged into junction j:253756932:115269915 | 1 |
| roads: inside the merged junction j:253757824:115147542 | 1 |
| junctions: merged into junction j:253757824:115147542 | 1 |
| roads: inside the merged junction j:253760280:115168659 | 1 |
| junctions: merged into junction j:253760280:115168659 | 1 |
| roads: inside the merged junction j:253761604:115229664 | 1 |
| junctions: merged into junction j:253761604:115229664 | 1 |
| roads: inside the merged junction j:253761795:115150807 | 1 |
| junctions: merged into junction j:253761795:115150807 | 1 |
| roads: inside the merged junction j:253762028:115225253 | 1 |
| junctions: merged into junction j:253762028:115225253 | 1 |
| roads: inside the merged junction j:253765816:115166084 | 1 |
| junctions: merged into junction j:253765816:115166084 | 1 |
| roads: inside the merged junction j:253766039:115286329 | 1 |
| junctions: merged into junction j:253766039:115286329 | 1 |
| roads: inside the merged junction j:253766345:115189637 | 1 |
| junctions: merged into junction j:253766345:115189637 | 1 |
| roads: inside the merged junction j:253766851:115249518 | 1 |
| junctions: merged into junction j:253766851:115249518 | 1 |
| roads: inside the merged junction j:253767262:115264720 | 1 |
| junctions: merged into junction j:253767262:115264720 | 1 |
| roads: inside the merged junction j:253769516:115274923 | 1 |
| junctions: merged into junction j:253769516:115274923 | 1 |
| roads: inside the merged junction j:253774011:115179752 | 1 |
| junctions: merged into junction j:253774011:115179752 | 1 |
| roads: inside the merged junction j:253774976:115281956 | 1 |
| junctions: merged into junction j:253774976:115281956 | 1 |
| roads: inside the merged junction j:253775227:115235260 | 1 |
| junctions: merged into junction j:253775227:115235260 | 1 |
| roads: inside the merged junction j:253776903:115241062 | 1 |
| junctions: merged into junction j:253776903:115241062 | 1 |
| roads: inside the merged junction j:253780514:115228813 | 1 |
| junctions: merged into junction j:253780514:115228813 | 1 |
| roads: inside the merged junction j:253780602:115148654 | 1 |
| junctions: merged into junction j:253780602:115148654 | 1 |
| roads: inside the merged junction j:253781498:115231240 | 1 |
| junctions: merged into junction j:253781498:115231240 | 1 |
| roads: inside the merged junction j:253781705:115211497 | 1 |
| junctions: merged into junction j:253781705:115211497 | 1 |
| roads: inside the merged junction j:253781732:115184497 | 1 |
| junctions: merged into junction j:253781732:115184497 | 1 |
| roads: inside the merged junction j:253782183:115145825 | 1 |
| junctions: merged into junction j:253782183:115145825 | 1 |
| roads: inside the merged junction j:253783421:115221238 | 1 |
| junctions: merged into junction j:253783421:115221238 | 1 |
| roads: inside the merged junction j:253783591:115167487 | 1 |
| junctions: merged into junction j:253783591:115167487 | 1 |
| roads: inside the merged junction j:253786133:115189957 | 1 |
| junctions: merged into junction j:253786133:115189957 | 1 |
| roads: inside the merged junction j:253791114:115182551 | 1 |
| junctions: merged into junction j:253791114:115182551 | 1 |
| roads: inside the merged junction j:253792948:115163029 | 1 |
| junctions: merged into junction j:253792948:115163029 | 1 |
| roads: inside the merged junction j:253799152:115181657 | 1 |
| junctions: merged into junction j:253799152:115181657 | 1 |
| roads: inside the merged junction j:253800941:115283512 | 1 |
| junctions: merged into junction j:253800941:115283512 | 1 |
| roads: inside the merged junction j:253801482:115180523 | 1 |
| junctions: merged into junction j:253801482:115180523 | 1 |
| roads: inside the merged junction j:253804053:115225330 | 1 |
| junctions: merged into junction j:253804053:115225330 | 1 |
| roads: inside the merged junction j:253807199:115154516 | 1 |
| junctions: merged into junction j:253807199:115154516 | 1 |
| roads: inside the merged junction j:253810648:115275341 | 1 |
| junctions: merged into junction j:253810648:115275341 | 1 |
| roads: inside the merged junction j:253810714:115265819 | 1 |
| junctions: merged into junction j:253810714:115265819 | 1 |
| roads: inside the merged junction j:253810805:115219747 | 1 |
| junctions: merged into junction j:253810805:115219747 | 1 |
| roads: inside the merged junction j:253811028:115257936 | 1 |
| junctions: merged into junction j:253811028:115257936 | 1 |
| roads: inside the merged junction j:253811812:115237565 | 1 |
| junctions: merged into junction j:253811812:115237565 | 1 |
| roads: inside the merged junction j:253812482:115252398 | 1 |
| junctions: merged into junction j:253812482:115252398 | 1 |
| roads: inside the merged junction j:253814316:115247547 | 1 |
| junctions: merged into junction j:253814316:115247547 | 1 |
| roads: inside the merged junction j:253817393:115183488 | 1 |
| junctions: merged into junction j:253817393:115183488 | 1 |
| roads: inside the merged junction j:253820604:115283751 | 1 |
| junctions: merged into junction j:253820604:115283751 | 1 |
| roads: inside the merged junction j:253821599:115202508 | 1 |
| junctions: merged into junction j:253821599:115202508 | 1 |
| roads: inside the merged junction j:253825044:115212072 | 1 |
| junctions: merged into junction j:253825044:115212072 | 1 |
| roads: inside the merged junction j:253826762:115137711 | 1 |
| junctions: merged into junction j:253826762:115137711 | 1 |
| roads: inside the merged junction j:253832917:115143627 | 1 |
| junctions: merged into junction j:253832917:115143627 | 1 |
| roads: inside the merged junction j:253834410:115249871 | 1 |
| junctions: merged into junction j:253834410:115249871 | 1 |
| roads: inside the merged junction j:253834589:115273675 | 1 |
| junctions: merged into junction j:253834589:115273675 | 1 |
| roads: inside the merged junction j:253838629:115258457 | 1 |
| junctions: merged into junction j:253838629:115258457 | 1 |
| roads: inside the merged junction j:253840020:115249754 | 1 |
| junctions: merged into junction j:253840020:115249754 | 1 |
| roads: inside the merged junction j:253840665:115170072 | 1 |
| junctions: merged into junction j:253840665:115170072 | 1 |
| roads: inside the merged junction j:253841750:115144065 | 1 |
| junctions: merged into junction j:253841750:115144065 | 1 |
| roads: inside the merged junction j:253844589:115196978 | 1 |
| junctions: merged into junction j:253844589:115196978 | 1 |
| roads: inside the merged junction j:253845893:115237010 | 1 |
| junctions: merged into junction j:253845893:115237010 | 1 |
| roads: inside the merged junction j:253846355:115204072 | 1 |
| junctions: merged into junction j:253846355:115204072 | 1 |
| roads: inside the merged junction j:253848257:115137576 | 1 |
| junctions: merged into junction j:253848257:115137576 | 1 |
| roads: inside the merged junction j:253848286:115283938 | 1 |
| junctions: merged into junction j:253848286:115283938 | 1 |
| roads: inside the merged junction j:253850475:115229833 | 1 |
| junctions: merged into junction j:253850475:115229833 | 1 |
| roads: inside the merged junction j:253850766:115233416 | 1 |
| junctions: merged into junction j:253850766:115233416 | 1 |
| roads: inside the merged junction j:253850899:115197387 | 1 |
| junctions: merged into junction j:253850899:115197387 | 1 |
| junctions: merged into junction j:253852359:115152544 | 1 |
| roads: inside the merged junction j:253854478:115241744 | 1 |
| junctions: merged into junction j:253854478:115241744 | 1 |
| roads: inside the merged junction j:253855794:115145037 | 1 |
| junctions: merged into junction j:253855794:115145037 | 1 |
| roads: inside the merged junction j:253859095:115276042 | 1 |
| junctions: merged into junction j:253859095:115276042 | 1 |
| roads: inside the merged junction j:253859208:115192483 | 1 |
| junctions: merged into junction j:253859208:115192483 | 1 |
| roads: inside the merged junction j:253861915:115276423 | 1 |
| junctions: merged into junction j:253861915:115276423 | 1 |
| roads: inside the merged junction j:253862935:115201514 | 1 |
| junctions: merged into junction j:253862935:115201514 | 1 |
| roads: inside the merged junction j:253865604:115184796 | 1 |
| junctions: merged into junction j:253865604:115184796 | 1 |

### Lavertezzo TI (Verzasca) (`lavertezzo`, region `ticino`)

1600 m square · 22348 placements · 87 unplaced · pipeline 5 s + rules 0.4 s · built 2026-12-28 17:47

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 21754 |
| buildings | 360 |
| roads | 106 |
| ground | 45 |
| points | 31 |
| junctions | 18 |
| waterways | 13 |
| bridges | 9 |
| vegetation-area | 6 |
| water | 5 |
| lifts | 1 |

<details><summary>buildings: 24 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/ticino/rustico` | 117 |
| `assets/buildings/city/detached-house-1930-1970` | 50 |
| `assets/buildings/agriculture/timber-barn` | 36 |
| `assets/buildings/city/terraced-houses` | 35 |
| `assets/buildings/agriculture/machine-shed` | 32 |
| `assets/buildings/industry/garden-house` | 23 |
| `assets/buildings/city/detached-house-1970-2000` | 11 |
| `assets/buildings/ticino/ticino-village-house` | 11 |
| `assets/buildings/industry/substation` | 7 |
| `assets/buildings/industry/industrial-hall` | 6 |
| `assets/buildings/industry/garage` | 5 |
| `assets/buildings/industry/sawmill` | 4 |
| `assets/buildings/public/village-chapel` | 4 |
| `assets/buildings/industry/vehicle-workshop` | 3 |
| `assets/buildings/industry/tool-shed` | 3 |
| `assets/buildings/public/village-inn` | 2 |
| `assets/buildings/city/commercial-street-block` | 2 |
| `assets/buildings/industry/brick-factory` | 2 |
| `assets/buildings/city/apartment-block-1950-1980` | 2 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/oldtown/old-town-row-house` | 1 |
| `assets/buildings/public/modern-hotel` | 1 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/industry/carport` | 1 |

</details>

<details><summary>trees: 8 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/sweet-chestnut` | 18021 |
| `assets/vegetation/tree/beech` | 1433 |
| `assets/vegetation/tree/norway-spruce` | 1039 |
| `assets/vegetation/tree/silver-fir` | 737 |
| `assets/vegetation/tree/generic-broadleaf` | 243 |
| `assets/vegetation/tree/sycamore-maple` | 171 |
| `assets/vegetation/tree/lime` | 82 |
| `assets/vegetation/tree/oak` | 28 |

</details>

<details><summary>roads: 10 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/hiking-trail` | 40 |
| `profiles/road/tertiary-road` | 20 |
| `profiles/road/residential-street` | 13 |
| `profiles/road/mountain-trail` | 8 |
| `profiles/road/footway` | 7 |
| `profiles/road/farm-track-grade-3` | 6 |
| `profiles/road/service-road` | 4 |
| `profiles/road/steps-path` | 4 |
| `profiles/road/parking-aisle` | 3 |
| `profiles/road/driveway` | 1 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 7 |
| `surfaces/water/river` | 6 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 5 |

</details>

<details><summary>ground: 11 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/meadow` | 10 |
| `surfaces/ground/garden` | 9 |
| `surfaces/ground/parking` | 8 |
| `surfaces/ground/forest-floor-broadleaf` | 6 |
| `surfaces/ground/slope-sunny` | 4 |
| `surfaces/ground/settlement` | 2 |
| `surfaces/ground/rock` | 2 |
| `surfaces/ground/park` | 1 |
| `surfaces/ground/scree` | 1 |
| `surfaces/ground/scrub` | 1 |
| `surfaces/ground/cemetery` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 6 |

</details>

<details><summary>points: 13 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 6 |
| `assets/props/fountain-trough` | 4 |
| `assets/props/wayside-cross` | 4 |
| `ensembles/pois/shop-restaurant` | 3 |
| `ensembles/street/bus-stop-pole` | 3 |
| `assets/props/wayside-shrine` | 3 |
| `ensembles/pois/viewpoint` | 2 |
| `assets/props/bollard` | 1 |
| `assets/props/letter-box` | 1 |
| `ensembles/street/bus-stop` | 1 |
| `assets/props/hydrant` | 1 |
| `ensembles/pois/chapel-bench-lime` | 1 |
| `assets/props/parking-meter` | 1 |

</details>

<details><summary>lifts: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/transit/lift/material-ropeway` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 8 |
| `assets/structures/stone-arch-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 8 |
| rules/junctions.yaml → `assets/structures/t-junction` | 17 |
| rules/ground.yaml → `surfaces/ground/meadow` | 3 |
| rules/pois.yaml → `assets/props/none` | 25 |

**Unplaced**

| domain: reason | count |
|---|---:|
| buildings: register entry without a 3D shell | 47 |
| points: the rules give nothing to place (assets/props/none) | 26 |
| lines: no rule table for barrier=fence | 8 |
| waterways: tunnel or culvert (not drawn) | 3 |
| lines: no rule table for barrier=wall | 2 |
| roads: stub shorter than the junction it leaves | 1 |

### Saignelégier JU (Franches-Montagnes) (`saignelegier`, region `jura`)

1600 m square · 4664 placements · 361 unplaced · pipeline 8.1 s + rules 0.4 s · built 2026-12-28 17:47

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 3057 |
| buildings | 789 |
| roads | 459 |
| junctions | 147 |
| points | 107 |
| ground | 74 |
| vegetation-area | 16 |
| rail | 11 |
| hedges | 3 |
| bridges | 1 |

<details><summary>buildings: 43 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/detached-house-1970-2000` | 211 |
| `assets/buildings/city/detached-house-1930-1970` | 78 |
| `assets/buildings/industry/garage` | 54 |
| `assets/buildings/industry/carport` | 44 |
| `assets/buildings/jura/jura-farmhouse` | 43 |
| `assets/buildings/city/apartment-block-1950-1980` | 39 |
| `assets/buildings/agriculture/timber-barn` | 35 |
| `assets/buildings/city/terraced-houses` | 34 |
| `assets/buildings/industry/garden-house` | 33 |
| `assets/buildings/city/modern-apartments` | 25 |
| `assets/buildings/agriculture/machine-shed` | 23 |
| `assets/buildings/industry/vehicle-workshop` | 23 |
| `assets/buildings/city/modern-cube-house` | 21 |
| `assets/buildings/industry/industrial-hall` | 21 |
| `assets/buildings/generic/fallback` | 20 |
| `assets/buildings/city/commercial-street-block` | 12 |
| `assets/buildings/city/grunderzeit-block` | 10 |
| `assets/buildings/city/villa` | 9 |
| `assets/buildings/generic/canopy` | 7 |
| `assets/buildings/oldtown/old-town-row-house` | 5 |
| `assets/buildings/city/supermarket` | 4 |
| `assets/buildings/public/grand-hotel` | 3 |
| `assets/buildings/public/railway-station` | 3 |
| `assets/buildings/city/heimatstil-villa` | 3 |
| `assets/buildings/industry/brick-factory` | 3 |
| `assets/buildings/public/hospital` | 3 |
| `assets/buildings/public/station-town` | 2 |
| `assets/buildings/public/post-office` | 2 |
| `assets/buildings/public/fire-station` | 2 |
| `assets/buildings/agriculture/field-hay-barn` | 2 |
| `assets/buildings/public/museum` | 2 |
| `assets/buildings/industry/petrol-station` | 2 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/public/village-church` | 1 |
| `assets/buildings/public/village-inn` | 1 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/city/glass-office` | 1 |
| `assets/buildings/city/office-old` | 1 |
| `assets/buildings/public/town-hall` | 1 |
| `assets/buildings/public/modern-hotel` | 1 |
| `assets/buildings/industry/parking-garage` | 1 |
| `assets/buildings/industry/substation` | 1 |
| `assets/buildings/public/sports-hall` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/beech` | 1291 |
| `assets/vegetation/tree/norway-spruce` | 750 |
| `assets/vegetation/tree/lime` | 455 |
| `assets/vegetation/tree/silver-fir` | 453 |
| `assets/vegetation/tree/generic-broadleaf` | 106 |
| `assets/vegetation/tree/thuja` | 2 |

</details>

<details><summary>roads: 16 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/residential-street` | 121 |
| `profiles/road/sidewalk` | 70 |
| `profiles/road/service-road` | 44 |
| `profiles/road/footway` | 43 |
| `profiles/road/secondary-road` | 28 |
| `profiles/road/parking-aisle` | 27 |
| `profiles/road/hiking-trail` | 27 |
| `profiles/road/main-road` | 21 |
| `profiles/road/farm-track-grade-1` | 20 |
| `profiles/road/farm-track-grade-3` | 16 |
| `profiles/road/village-road` | 15 |
| `profiles/road/driveway` | 13 |
| `profiles/road/steps-path` | 10 |
| `profiles/road/cycleway` | 2 |
| `profiles/road/farm-track-grade-5` | 1 |
| `profiles/road/farm-track-grade-2` | 1 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/narrow-gauge-electrified` | 11 |

</details>

<details><summary>ground: 15 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/parking` | 20 |
| `surfaces/ground/meadow` | 18 |
| `surfaces/ground/forest-floor-broadleaf` | 10 |
| `surfaces/ground/sports-football` | 6 |
| `surfaces/ground/forest-floor-conifer` | 6 |
| `surfaces/ground/settlement` | 2 |
| `surfaces/ground/sports-running-track` | 2 |
| `surfaces/ground/field-fallow` | 2 |
| `surfaces/ground/park` | 2 |
| `surfaces/ground/railway-yard` | 1 |
| `surfaces/ground/industrial-yard` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/construction` | 1 |
| `surfaces/ground/slope-shady` | 1 |
| `surfaces/ground/sports-tennis` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 16 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 2 |
| `ensembles/vegetation/poplar-row` | 1 |

</details>

<details><summary>points: 26 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 16 |
| `ensembles/street/bus-stop-pole` | 14 |
| `ensembles/pois/shop-generic` | 14 |
| `assets/props/information-board` | 10 |
| `ensembles/pois/shop-grocery` | 8 |
| `assets/props/hydrant` | 7 |
| `ensembles/pois/shop-restaurant` | 4 |
| `assets/props/letter-box` | 4 |
| `assets/props/waste-bin` | 4 |
| `ensembles/pois/shop-bank` | 3 |
| `ensembles/pois/shop-cafe` | 2 |
| `ensembles/pois/shop-pharmacy` | 2 |
| `ensembles/pois/shop-kiosk` | 2 |
| `ensembles/pois/shop-bike` | 2 |
| `ensembles/street/playground` | 2 |
| `assets/props/dog-waste-bin` | 2 |
| `assets/props/bench-park` | 2 |
| `ensembles/pois/shop-bakery` | 1 |
| `assets/props/bike-rack` | 1 |
| `ensembles/pois/shop-clothing` | 1 |
| `assets/props/wayside-cross` | 1 |
| `assets/props/drinking-tap` | 1 |
| `ensembles/pois/shop-hairdresser` | 1 |
| `assets/agriculture/cattle-trough` | 1 |
| `ensembles/pois/shop-butcher` | 1 |
| `ensembles/pois/shop-bar` | 1 |

</details>

<details><summary>bridges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 20 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 1 |
| rules/junctions.yaml → `assets/structures/t-junction` | 139 |
| rules/ground.yaml → `surfaces/ground/meadow` | 5 |
| rules/pois.yaml → `assets/props/none` | 63 |

**Unplaced**

| domain: reason | count |
|---|---:|
| buildings: register entry without a 3D shell | 140 |
| points: the rules give nothing to place (assets/props/none) | 116 |
| roads: inside the merged junction j:256705278:123360323 | 7 |
| junctions: merged into junction j:256705278:123360323 | 6 |
| roads: tunnel or culvert (not drawn) | 5 |
| roads: inside the merged junction j:256652881:123401116 | 4 |
| roads: inside the merged junction j:256707559:123360957 | 4 |
| junctions: merged into junction j:256707559:123360957 | 4 |
| lines: no rule table for barrier=fence | 3 |
| roads: inside the merged junction j:256646585:123399280 | 3 |
| junctions: merged into junction j:256652881:123401116 | 3 |
| lines: no rule table for power=minor_line | 2 |
| junctions: merged into junction j:256646585:123399280 | 2 |
| roads: inside the merged junction j:256656805:123395631 | 2 |
| junctions: merged into junction j:256656805:123395631 | 2 |
| roads: inside the merged junction j:256659933:123373930 | 2 |
| junctions: merged into junction j:256659933:123373930 | 2 |
| roads: inside the merged junction j:256663754:123379872 | 2 |
| junctions: merged into junction j:256663754:123379872 | 2 |
| roads: inside the merged junction j:256669749:123405485 | 2 |
| junctions: merged into junction j:256669749:123405485 | 2 |
| roads: inside the merged junction j:256704198:123455659 | 2 |
| junctions: merged into junction j:256704198:123455659 | 2 |
| lines: no rule table for power=generator | 1 |
| roads: inside the merged junction j:256604273:123373319 | 1 |
| junctions: merged into junction j:256604273:123373319 | 1 |
| roads: inside the merged junction j:256614299:123361416 | 1 |
| junctions: merged into junction j:256614299:123361416 | 1 |
| roads: inside the merged junction j:256617578:123376838 | 1 |
| junctions: merged into junction j:256617578:123376838 | 1 |
| roads: inside the merged junction j:256619988:123393410 | 1 |
| junctions: merged into junction j:256619988:123393410 | 1 |
| roads: inside the merged junction j:256630705:123387114 | 1 |
| junctions: merged into junction j:256630705:123387114 | 1 |
| roads: inside the merged junction j:256630759:123391158 | 1 |
| junctions: merged into junction j:256630759:123391158 | 1 |
| roads: inside the merged junction j:256665417:123398534 | 1 |
| junctions: merged into junction j:256665417:123398534 | 1 |
| roads: inside the merged junction j:256668040:123432079 | 1 |
| junctions: merged into junction j:256668040:123432079 | 1 |
| roads: inside the merged junction j:256668467:123379812 | 1 |
| junctions: merged into junction j:256668467:123379812 | 1 |
| roads: inside the merged junction j:256669265:123395844 | 1 |
| junctions: merged into junction j:256669265:123395844 | 1 |
| roads: inside the merged junction j:256670022:123390357 | 1 |
| junctions: merged into junction j:256670022:123390357 | 1 |
| roads: inside the merged junction j:256670497:123402091 | 1 |
| junctions: merged into junction j:256670497:123402091 | 1 |
| roads: inside the merged junction j:256670852:123319286 | 1 |
| junctions: merged into junction j:256670852:123319286 | 1 |
| roads: inside the merged junction j:256685248:123441440 | 1 |
| junctions: merged into junction j:256685248:123441440 | 1 |
| roads: inside the merged junction j:256688457:123377219 | 1 |
| junctions: merged into junction j:256688457:123377219 | 1 |
| roads: inside the merged junction j:256698220:123349305 | 1 |
| junctions: merged into junction j:256698220:123349305 | 1 |
| roads: inside the merged junction j:256701715:123351574 | 1 |
| junctions: merged into junction j:256701715:123351574 | 1 |
| roads: inside the merged junction j:256705199:123357437 | 1 |
| junctions: merged into junction j:256705199:123357437 | 1 |
| roads: inside the merged junction j:256710319:123380701 | 1 |
| junctions: merged into junction j:256710319:123380701 | 1 |
| roads: inside the merged junction j:256718753:123453455 | 1 |
| junctions: merged into junction j:256718753:123453455 | 1 |
| roads: shorter than its junction trims | 1 |

### Saint-Ursanne JU (`st-ursanne`, region `jura`)

1600 m square · 15737 placements · 201 unplaced · pipeline 6.8 s + rules 0.5 s · built 2026-12-28 17:47

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 14654 |
| buildings | 396 |
| roads | 296 |
| ground | 135 |
| points | 107 |
| junctions | 87 |
| vegetation-area | 28 |
| hedges | 18 |
| rail | 6 |
| bridges | 5 |
| waterways | 4 |
| water | 1 |

<details><summary>buildings: 39 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/detached-house-1930-1970` | 83 |
| `assets/buildings/city/terraced-houses` | 51 |
| `assets/buildings/city/detached-house-1970-2000` | 46 |
| `assets/buildings/jura/jura-farmhouse` | 42 |
| `assets/buildings/agriculture/machine-shed` | 22 |
| `assets/buildings/industry/garage` | 20 |
| `assets/buildings/agriculture/timber-barn` | 17 |
| `assets/buildings/industry/garden-house` | 13 |
| `assets/buildings/city/villa` | 12 |
| `assets/buildings/industry/vehicle-workshop` | 11 |
| `assets/buildings/industry/carport` | 9 |
| `assets/buildings/city/apartment-block-1950-1980` | 8 |
| `assets/buildings/generic/fallback` | 7 |
| `assets/buildings/city/modern-apartments` | 5 |
| `assets/buildings/city/grunderzeit-block` | 5 |
| `assets/buildings/public/village-inn` | 5 |
| `assets/buildings/industry/industrial-hall` | 4 |
| `assets/buildings/generic/canopy` | 4 |
| `assets/buildings/public/post-office` | 3 |
| `assets/buildings/public/town-hall` | 3 |
| `assets/buildings/industry/brick-factory` | 2 |
| `assets/buildings/industry/substation` | 2 |
| `assets/buildings/public/fire-station` | 2 |
| `assets/buildings/public/museum` | 2 |
| `assets/buildings/city/heimatstil-villa` | 2 |
| `assets/buildings/public/village-church` | 2 |
| `assets/buildings/agriculture/field-hay-barn` | 2 |
| `assets/buildings/public/railway-station` | 1 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/city/modern-cube-house` | 1 |
| `assets/buildings/public/modern-hotel` | 1 |
| `assets/buildings/industry/tool-shed` | 1 |
| `assets/buildings/city/commercial-street-block` | 1 |
| `assets/buildings/city/supermarket` | 1 |
| `assets/buildings/oldtown/old-town-row-house` | 1 |
| `assets/buildings/public/school-historic` | 1 |
| `assets/buildings/public/grand-hotel` | 1 |
| `assets/buildings/public/fortified-tower` | 1 |
| `assets/buildings/public/village-chapel` | 1 |

</details>

<details><summary>trees: 7 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/beech` | 10061 |
| `assets/vegetation/tree/norway-spruce` | 2885 |
| `assets/vegetation/tree/silver-fir` | 1282 |
| `assets/vegetation/tree/lime` | 208 |
| `assets/vegetation/tree/generic-broadleaf` | 184 |
| `assets/vegetation/tree/oak` | 33 |
| `assets/vegetation/tree/thuja` | 1 |

</details>

<details><summary>roads: 20 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/hiking-trail` | 44 |
| `profiles/road/residential-street` | 31 |
| `profiles/road/secondary-road` | 27 |
| `profiles/road/service-road` | 25 |
| `profiles/road/meeting-zone` | 23 |
| `profiles/road/tertiary-road` | 22 |
| `profiles/road/footway` | 21 |
| `profiles/road/driveway` | 19 |
| `profiles/road/steps-path` | 17 |
| `profiles/road/farm-track-grade-2` | 16 |
| `profiles/road/farm-track-grade-3` | 16 |
| `profiles/road/farm-track-grade-5` | 7 |
| `profiles/road/farm-track-grade-4` | 6 |
| `profiles/road/sidewalk` | 5 |
| `profiles/road/roundabout` | 4 |
| `profiles/road/farm-track-grade-1` | 4 |
| `profiles/road/parking-aisle` | 4 |
| `profiles/road/village-road` | 3 |
| `profiles/road/pedestrian-zone` | 1 |
| `profiles/road/mountain-trail` | 1 |

</details>

<details><summary>rail: 2 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 5 |
| `profiles/rail/standard-gauge-siding` | 1 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/canal` | 2 |
| `surfaces/water/mountain-torrent` | 2 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 18 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/meadow` | 38 |
| `surfaces/ground/parking` | 29 |
| `surfaces/ground/forest-floor-broadleaf` | 28 |
| `surfaces/ground/garden` | 6 |
| `surfaces/ground/scrub` | 6 |
| `surfaces/ground/slope-sunny` | 4 |
| `surfaces/ground/settlement` | 3 |
| `surfaces/ground/industrial-yard` | 3 |
| `surfaces/ground/slope-shady` | 3 |
| `surfaces/ground/sports-football` | 3 |
| `surfaces/ground/field-fallow` | 2 |
| `surfaces/ground/railway-yard` | 2 |
| `surfaces/ground/scree` | 2 |
| `surfaces/ground/park` | 2 |
| `surfaces/ground/schoolyard` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/wetland` | 1 |
| `surfaces/ground/sand` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 28 |

</details>

<details><summary>hedges: 4 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 9 |
| `assets/vegetation/hedge/mixed-field` | 4 |
| `ensembles/vegetation/poplar-row` | 3 |
| `ensembles/vegetation/avenue` | 2 |

</details>

<details><summary>points: 29 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 19 |
| `assets/props/hydrant` | 9 |
| `assets/props/waste-bin` | 9 |
| `assets/props/information-board` | 8 |
| `ensembles/street/bus-stop-pole` | 7 |
| `assets/props/town-fountain` | 5 |
| `assets/props/bench-park` | 5 |
| `ensembles/pois/shop-generic` | 5 |
| `assets/props/dog-waste-bin` | 5 |
| `ensembles/pois/shop-restaurant` | 4 |
| `assets/props/wayside-cross` | 4 |
| `ensembles/pois/picnic-spot` | 3 |
| `ensembles/pois/viewpoint` | 3 |
| `assets/props/picnic-table` | 3 |
| `ensembles/pois/shop-hairdresser` | 2 |
| `ensembles/pois/shop-bakery` | 2 |
| `assets/props/parking-meter` | 2 |
| `ensembles/pois/shop-grocery` | 1 |
| `ensembles/pois/shop-bank` | 1 |
| `ensembles/pois/shop-post-office` | 1 |
| `ensembles/street/playground` | 1 |
| `ensembles/pois/shop-bar` | 1 |
| `ensembles/pois/cheese-dairy-front` | 1 |
| `ensembles/pois/shop-kiosk` | 1 |
| `ensembles/pois/shop-butcher` | 1 |
| `assets/props/wayside-shrine` | 1 |
| `ensembles/street/bus-stop` | 1 |
| `ensembles/pois/shop-cafe` | 1 |
| `assets/props/letter-box` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 4 |
| `assets/structures/stone-arch-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 7 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 2 |
| rules/junctions.yaml → `assets/structures/t-junction` | 78 |
| rules/ground.yaml → `surfaces/ground/meadow` | 10 |
| rules/pois.yaml → `assets/props/none` | 79 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 59 |
| buildings: register entry without a 3D shell | 42 |
| roads: tunnel or culvert (not drawn) | 15 |
| lines: no rule table for barrier=wall | 10 |
| lines: no rule table for barrier=fence | 8 |
| lines: no rule table for barrier=chain | 5 |
| roads: inside the merged junction j:257778548:124550046 | 4 |
| rail: tunnel or culvert (not drawn) | 3 |
| lines: no rule table for barrier=city_wall | 3 |
| lines: no rule table for barrier=retaining_wall | 3 |
| junctions: merged into junction j:257778548:124550046 | 3 |
| roads: inside the merged junction j:257781017:124552496 | 3 |
| junctions: merged into junction j:257781017:124552496 | 3 |
| roads: inside the merged junction j:257825227:124554053 | 3 |
| junctions: merged into junction j:257825227:124554053 | 3 |
| roads: inside the merged junction j:257826006:124554539 | 3 |
| buildings: no usable footprint | 2 |
| waterways: tunnel or culvert (not drawn) | 2 |
| lines: no rule table for power=line | 2 |
| lines: no rule table for power=cable | 2 |
| junctions: merged into junction j:257826006:124554539 | 2 |
| waterways: inside a water area (its flow reference) | 1 |
| roads: inside the merged junction j:257803937:124569340 | 1 |
| junctions: merged into junction j:257803937:124569340 | 1 |
| roads: inside the merged junction j:257829396:124549387 | 1 |
| junctions: merged into junction j:257829396:124549387 | 1 |
| roads: inside the merged junction j:257829953:124574743 | 1 |
| junctions: merged into junction j:257829953:124574743 | 1 |
| roads: inside the merged junction j:257838694:124608313 | 1 |
| junctions: merged into junction j:257838694:124608313 | 1 |
| roads: inside the merged junction j:257839030:124590973 | 1 |
| junctions: merged into junction j:257839030:124590973 | 1 |
| roads: inside the merged junction j:257844827:124599812 | 1 |
| junctions: merged into junction j:257844827:124599812 | 1 |
| roads: inside the merged junction j:257845008:124574151 | 1 |
| junctions: merged into junction j:257845008:124574151 | 1 |
| roads: inside the merged junction j:257855996:124588828 | 1 |
| junctions: merged into junction j:257855996:124588828 | 1 |
| roads: inside the merged junction j:257862061:124607244 | 1 |
| junctions: merged into junction j:257862061:124607244 | 1 |
| roads: inside the merged junction j:257867916:124621593 | 1 |
| junctions: merged into junction j:257867916:124621593 | 1 |

### Trubschachen BE (Emmental) (`trubschachen`, region `emmental`)

1600 m square · 10360 placements · 198 unplaced · pipeline 8.4 s + rules 0.4 s · built 2026-12-28 17:47

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 9137 |
| buildings | 468 |
| roads | 387 |
| junctions | 126 |
| points | 115 |
| ground | 63 |
| bridges | 20 |
| vegetation-area | 16 |
| hedges | 13 |
| rail | 10 |
| waterways | 3 |
| water | 2 |

<details><summary>buildings: 35 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/detached-house-1970-2000` | 63 |
| `assets/buildings/city/detached-house-1930-1970` | 56 |
| `assets/buildings/plateau/emmental-farmhouse` | 53 |
| `assets/buildings/agriculture/timber-barn` | 40 |
| `assets/buildings/city/apartment-block-1950-1980` | 33 |
| `assets/buildings/city/terraced-houses` | 29 |
| `assets/buildings/industry/vehicle-workshop` | 23 |
| `assets/buildings/industry/garage` | 23 |
| `assets/buildings/agriculture/machine-shed` | 22 |
| `assets/buildings/industry/carport` | 17 |
| `assets/buildings/city/modern-apartments` | 13 |
| `assets/buildings/generic/canopy` | 11 |
| `assets/buildings/industry/brick-factory` | 10 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 9 |
| `assets/buildings/industry/industrial-hall` | 9 |
| `assets/buildings/city/villa` | 7 |
| `assets/buildings/industry/tool-shed` | 7 |
| `assets/buildings/industry/substation` | 5 |
| `assets/buildings/industry/garden-house` | 4 |
| `assets/buildings/agriculture/field-hay-barn` | 4 |
| `assets/buildings/agriculture/spycher` | 3 |
| `assets/buildings/public/post-office` | 3 |
| `assets/buildings/public/museum` | 3 |
| `assets/buildings/generic/fallback` | 3 |
| `assets/buildings/oldtown/old-town-row-house` | 3 |
| `assets/buildings/public/village-inn` | 2 |
| `assets/buildings/city/office-old` | 2 |
| `assets/buildings/city/commercial-street-block` | 2 |
| `assets/buildings/city/supermarket` | 2 |
| `assets/buildings/public/railway-station` | 2 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/city/glass-office` | 1 |
| `assets/buildings/public/village-church` | 1 |
| `assets/buildings/city/grunderzeit-block` | 1 |
| `assets/buildings/public/school-modern` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 4372 |
| `assets/vegetation/tree/beech` | 3171 |
| `assets/vegetation/tree/silver-fir` | 1203 |
| `assets/vegetation/tree/generic-broadleaf` | 246 |
| `assets/vegetation/tree/lime` | 125 |
| `assets/vegetation/tree/oak` | 20 |

</details>

<details><summary>roads: 16 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/hiking-trail` | 66 |
| `profiles/road/service-road` | 58 |
| `profiles/road/residential-street` | 45 |
| `profiles/road/main-road` | 32 |
| `profiles/road/driveway` | 31 |
| `profiles/road/farm-track-grade-1` | 29 |
| `profiles/road/village-road` | 29 |
| `profiles/road/farm-track-grade-3` | 26 |
| `profiles/road/footway` | 24 |
| `profiles/road/tertiary-road` | 15 |
| `profiles/road/meeting-zone` | 10 |
| `profiles/road/steps-path` | 7 |
| `profiles/road/parking-aisle` | 5 |
| `profiles/road/farm-track-grade-2` | 5 |
| `profiles/road/sidewalk` | 3 |
| `profiles/road/farm-track-grade-4` | 2 |

</details>

<details><summary>rail: 2 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 8 |
| `profiles/rail/standard-gauge-siding` | 2 |

</details>

<details><summary>waterways: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/stream` | 3 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 1 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 12 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/forest-floor-broadleaf` | 16 |
| `surfaces/ground/parking` | 14 |
| `surfaces/ground/meadow` | 13 |
| `surfaces/ground/settlement` | 7 |
| `surfaces/ground/railway-yard` | 3 |
| `surfaces/ground/industrial-yard` | 2 |
| `surfaces/ground/field-fallow` | 2 |
| `surfaces/ground/sports-football` | 2 |
| `surfaces/ground/slope-sunny` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/slope-shady` | 1 |
| `surfaces/ground/park` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 16 |

</details>

<details><summary>hedges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 13 |

</details>

<details><summary>points: 16 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/street-lamp` | 59 |
| `assets/props/bench` | 25 |
| `ensembles/street/bus-stop-pole` | 8 |
| `assets/props/fountain-trough-stone` | 5 |
| `assets/props/waste-bin` | 3 |
| `assets/props/street-lamp-old-town` | 3 |
| `ensembles/pois/shop-restaurant` | 2 |
| `ensembles/pois/shop-cafe` | 2 |
| `ensembles/pois/shop-grocery` | 1 |
| `ensembles/pois/shop-bike` | 1 |
| `ensembles/pois/shop-chocolate` | 1 |
| `assets/props/bollard` | 1 |
| `assets/props/fire-pit` | 1 |
| `assets/props/hydrant` | 1 |
| `assets/props/letter-box` | 1 |
| `ensembles/pois/cheese-dairy-front` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 18 |
| `assets/structures/covered-timber-bridge` | 2 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 3 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 20 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 15 |
| rules/junctions.yaml → `assets/structures/t-junction` | 123 |
| rules/ground.yaml → `surfaces/ground/meadow` | 4 |
| rules/pois.yaml → `assets/props/none` | 107 |

**Unplaced**

| domain: reason | count |
|---|---:|
| buildings: register entry without a 3D shell | 65 |
| points: the rules give nothing to place (assets/props/none) | 56 |
| lines: no rule table for power=generator | 10 |
| roads: stub shorter than the junction it leaves | 5 |
| buildings: no usable footprint | 4 |
| roads: inside the merged junction j:263104273:119687745 | 4 |
| junctions: merged into junction j:263104273:119687745 | 4 |
| waterways: inside a water area (its flow reference) | 3 |
| roads: tunnel or culvert (not drawn) | 2 |
| roads: inside the merged junction j:263047760:119697588 | 2 |
| junctions: merged into junction j:263047760:119697588 | 2 |
| roads: inside the merged junction j:263096995:119679184 | 2 |
| junctions: merged into junction j:263096995:119679184 | 2 |
| roads: inside the merged junction j:263100155:119683360 | 2 |
| junctions: merged into junction j:263100155:119683360 | 2 |
| roads: inside the merged junction j:263137297:119660543 | 2 |
| lines: no rule table for barrier=retaining_wall | 1 |
| lines: no rule table for barrier=fence | 1 |
| roads: inside the merged junction j:263026362:119689964 | 1 |
| junctions: merged into junction j:263026362:119689964 | 1 |
| roads: inside the merged junction j:263037146:119677077 | 1 |
| junctions: merged into junction j:263037146:119677077 | 1 |
| roads: inside the merged junction j:263061562:119687275 | 1 |
| junctions: merged into junction j:263061562:119687275 | 1 |
| roads: inside the merged junction j:263062133:119691394 | 1 |
| junctions: merged into junction j:263062133:119691394 | 1 |
| roads: inside the merged junction j:263063933:119661853 | 1 |
| junctions: merged into junction j:263063933:119661853 | 1 |
| roads: inside the merged junction j:263073259:119682645 | 1 |
| junctions: merged into junction j:263073259:119682645 | 1 |
| roads: inside the merged junction j:263091075:119697475 | 1 |
| junctions: merged into junction j:263091075:119697475 | 1 |
| roads: inside the merged junction j:263099280:119692748 | 1 |
| junctions: merged into junction j:263099280:119692748 | 1 |
| roads: inside the merged junction j:263126305:119734357 | 1 |
| junctions: merged into junction j:263126305:119734357 | 1 |
| roads: inside the merged junction j:263133233:119668253 | 1 |
| junctions: merged into junction j:263133233:119668253 | 1 |
| junctions: merged into junction j:263137297:119660543 | 1 |
| roads: inside the merged junction j:263141307:119661412 | 1 |
| junctions: merged into junction j:263141307:119661412 | 1 |
| roads: inside the merged junction j:263160768:119628584 | 1 |
| junctions: merged into junction j:263160768:119628584 | 1 |
| roads: inside the merged junction j:263163370:119650907 | 1 |
| junctions: merged into junction j:263163370:119650907 | 1 |
| roads: inside the merged junction j:263170013:119718128 | 1 |
| junctions: merged into junction j:263170013:119718128 | 1 |

### Twann BE (Lake Biel) (`twann`, region `lake-biel`)

1600 m square · 10166 placements · 225 unplaced · pipeline 6.6 s + rules 0.4 s · built 2026-12-28 17:47

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 9281 |
| buildings | 310 |
| roads | 304 |
| points | 81 |
| ground | 77 |
| junctions | 61 |
| rail | 18 |
| hedges | 14 |
| bridges | 8 |
| waterways | 5 |
| vegetation-area | 4 |
| water | 3 |

<details><summary>buildings: 31 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/lemanic/winegrower-house` | 103 |
| `assets/buildings/city/terraced-houses` | 41 |
| `assets/buildings/city/detached-house-1930-1970` | 26 |
| `assets/buildings/agriculture/machine-shed` | 19 |
| `assets/buildings/city/detached-house-1970-2000` | 16 |
| `assets/buildings/industry/garden-house` | 13 |
| `assets/buildings/agriculture/timber-barn` | 10 |
| `assets/buildings/generic/fallback` | 10 |
| `assets/buildings/industry/brick-factory` | 7 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 7 |
| `assets/buildings/industry/garage` | 7 |
| `assets/buildings/city/modern-apartments` | 6 |
| `assets/buildings/city/apartment-block-1950-1980` | 6 |
| `assets/buildings/agriculture/field-hay-barn` | 5 |
| `assets/buildings/industry/carport` | 5 |
| `assets/buildings/industry/vehicle-workshop` | 4 |
| `assets/buildings/industry/tool-shed` | 4 |
| `assets/buildings/public/village-inn` | 4 |
| `assets/buildings/industry/substation` | 3 |
| `assets/buildings/public/museum` | 2 |
| `assets/buildings/industry/industrial-hall` | 2 |
| `assets/buildings/public/school-historic` | 1 |
| `assets/buildings/oldtown/old-town-row-house` | 1 |
| `assets/buildings/public/village-church` | 1 |
| `assets/buildings/public/grand-hotel` | 1 |
| `assets/buildings/city/commercial-street-block` | 1 |
| `assets/buildings/generic/canopy` | 1 |
| `assets/buildings/public/station-town` | 1 |
| `assets/buildings/public/fire-station` | 1 |
| `assets/buildings/public/railway-station` | 1 |
| `assets/buildings/public/post-office` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/beech` | 7711 |
| `assets/vegetation/tree/norway-spruce` | 917 |
| `assets/vegetation/tree/silver-fir` | 466 |
| `assets/vegetation/tree/generic-broadleaf` | 136 |
| `assets/vegetation/tree/lime` | 42 |
| `assets/vegetation/tree/oak` | 9 |

</details>

<details><summary>roads: 17 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/hiking-trail` | 56 |
| `profiles/road/steps-path` | 36 |
| `profiles/road/service-road` | 35 |
| `profiles/road/footway` | 32 |
| `profiles/road/residential-street` | 31 |
| `profiles/road/farm-track-grade-2` | 27 |
| `profiles/road/tertiary-road` | 21 |
| `profiles/road/sidewalk` | 13 |
| `profiles/road/farm-track-grade-3` | 10 |
| `profiles/road/main-road` | 9 |
| `profiles/road/meeting-zone` | 9 |
| `profiles/road/village-road` | 9 |
| `profiles/road/farm-track-grade-5` | 5 |
| `profiles/road/farm-track-grade-1` | 4 |
| `profiles/road/parking-aisle` | 3 |
| `profiles/road/farm-track-grade-4` | 2 |
| `profiles/road/driveway` | 2 |

</details>

<details><summary>rail: 3 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 14 |
| `profiles/rail/standard-gauge-siding` | 2 |
| `profiles/rail/standard-gauge` | 2 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 3 |
| `surfaces/water/canal` | 2 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 2 |
| `surfaces/water/lake` | 1 |

</details>

<details><summary>ground: 18 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/vineyard` | 30 |
| `surfaces/ground/parking` | 12 |
| `surfaces/ground/meadow` | 6 |
| `surfaces/ground/forest-floor-broadleaf` | 4 |
| `surfaces/ground/garden` | 4 |
| `surfaces/ground/settlement` | 3 |
| `surfaces/ground/construction` | 3 |
| `surfaces/ground/park` | 3 |
| `surfaces/ground/railway-yard` | 2 |
| `surfaces/ground/sports-football` | 2 |
| `surfaces/ground/field-fallow` | 1 |
| `surfaces/ground/industrial-yard` | 1 |
| `surfaces/ground/schoolyard` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/slope-sunny` | 1 |
| `surfaces/ground/scrub` | 1 |
| `surfaces/ground/allotments` | 1 |
| `surfaces/ground/rock` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 4 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/mixed-field` | 11 |
| `assets/vegetation/hedge/beech` | 3 |

</details>

<details><summary>points: 20 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 31 |
| `ensembles/pois/shop-generic` | 9 |
| `assets/props/waste-bin` | 8 |
| `ensembles/pois/shop-restaurant` | 5 |
| `assets/props/fountain-trough-stone` | 4 |
| `assets/props/town-fountain` | 3 |
| `assets/props/dog-waste-bin` | 3 |
| `ensembles/street/bus-stop-pole` | 3 |
| `ensembles/pois/viewpoint` | 2 |
| `assets/props/bike-rack` | 2 |
| `assets/props/hydrant` | 2 |
| `assets/props/fountain-trough` | 1 |
| `ensembles/pois/shop-bakery` | 1 |
| `ensembles/pois/shop-kiosk` | 1 |
| `ensembles/street/playground` | 1 |
| `ensembles/pois/shop-butcher` | 1 |
| `assets/props/letter-box` | 1 |
| `ensembles/pois/shop-grocery` | 1 |
| `ensembles/pois/shop-pizzeria` | 1 |
| `assets/props/parking-meter` | 1 |

</details>

<details><summary>bridges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 8 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 10 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 2 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 7 |
| rules/junctions.yaml → `assets/structures/t-junction` | 56 |
| rules/ground.yaml → `surfaces/ground/meadow` | 3 |
| rules/pois.yaml → `assets/props/none` | 59 |

**Unplaced**

| domain: reason | count |
|---|---:|
| buildings: register entry without a 3D shell | 76 |
| points: the rules give nothing to place (assets/props/none) | 70 |
| lines: no rule table for barrier=wall | 14 |
| roads: tunnel or culvert (not drawn) | 13 |
| lines: no rule table for barrier=retaining_wall | 8 |
| lines: no rule table for barrier=fence | 6 |
| lines: no rule table for power=minor_line | 5 |
| lines: no rule table for barrier=guard_rail | 4 |
| waterways: tunnel or culvert (not drawn) | 3 |
| roads: stub shorter than the junction it leaves | 2 |
| roads: inside a building (drive-in or passage) | 1 |
| roads: inside the merged junction j:257787125:121542707 | 1 |
| junctions: merged into junction j:257787125:121542707 | 1 |
| roads: inside the merged junction j:257812451:121625831 | 1 |
| junctions: merged into junction j:257812451:121625831 | 1 |
| roads: inside the merged junction j:257823785:121573322 | 1 |
| junctions: merged into junction j:257823785:121573322 | 1 |
| junctions: fewer than two drawn arms | 1 |
| roads: inside the merged junction j:257829727:121578816 | 1 |
| junctions: merged into junction j:257829727:121578816 | 1 |
| roads: inside the merged junction j:257848372:121587337 | 1 |
| junctions: merged into junction j:257848372:121587337 | 1 |
| roads: inside the merged junction j:257850324:121585746 | 1 |
| junctions: merged into junction j:257850324:121585746 | 1 |
| roads: inside the merged junction j:257855383:121589596 | 1 |
| junctions: merged into junction j:257855383:121589596 | 1 |
| roads: inside the merged junction j:257856143:121592479 | 1 |
| junctions: merged into junction j:257856143:121592479 | 1 |
| roads: inside the merged junction j:257856628:121597522 | 1 |
| junctions: merged into junction j:257856628:121597522 | 1 |
| roads: inside the merged junction j:257891249:121651015 | 1 |
| junctions: merged into junction j:257891249:121651015 | 1 |
| roads: inside the merged junction j:257906274:121658590 | 1 |
| junctions: merged into junction j:257906274:121658590 | 1 |

### Wassen UR (Gotthard) (`wassen`, region `central`)

1600 m square · 17402 placements · 156 unplaced · pipeline 5.6 s + rules 0.5 s · built 2026-12-28 17:48

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 16667 |
| roads | 263 |
| buildings | 223 |
| ground | 62 |
| junctions | 53 |
| rail | 42 |
| points | 31 |
| bridges | 24 |
| vegetation-area | 22 |
| waterways | 13 |
| water | 2 |

<details><summary>buildings: 33 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/central/central-swiss-house` | 45 |
| `assets/buildings/agriculture/timber-barn` | 39 |
| `assets/buildings/city/detached-house-1930-1970` | 18 |
| `assets/buildings/city/chalet-holiday-flats` | 14 |
| `assets/buildings/agriculture/machine-shed` | 13 |
| `assets/buildings/city/apartment-block-1950-1980` | 13 |
| `assets/buildings/agriculture/spycher` | 9 |
| `assets/buildings/agriculture/field-hay-barn` | 7 |
| `assets/buildings/city/detached-house-1970-2000` | 7 |
| `assets/buildings/industry/industrial-hall` | 5 |
| `assets/buildings/industry/garden-house` | 5 |
| `assets/buildings/industry/vehicle-workshop` | 4 |
| `assets/buildings/industry/garage` | 4 |
| `assets/buildings/city/terraced-houses` | 4 |
| `assets/buildings/public/village-inn` | 4 |
| `assets/buildings/industry/tool-shed` | 4 |
| `assets/buildings/public/museum` | 3 |
| `assets/buildings/industry/carport` | 3 |
| `assets/buildings/city/modern-apartments` | 3 |
| `assets/buildings/public/railway-station` | 2 |
| `assets/buildings/generic/canopy` | 2 |
| `assets/buildings/public/cemetery-chapel` | 2 |
| `assets/buildings/industry/sawmill` | 2 |
| `assets/buildings/public/fire-station` | 2 |
| `assets/buildings/city/commercial-street-block` | 1 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 1 |
| `assets/buildings/industry/substation` | 1 |
| `assets/buildings/oberland/oberland-chalet` | 1 |
| `assets/buildings/public/post-office` | 1 |
| `assets/buildings/city/glass-office` | 1 |
| `assets/buildings/city/office-old` | 1 |
| `assets/buildings/agriculture/loose-housing-stable` | 1 |
| `assets/buildings/industry/brick-factory` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 12108 |
| `assets/vegetation/tree/beech` | 3152 |
| `assets/vegetation/tree/silver-fir` | 879 |
| `assets/vegetation/tree/generic-broadleaf` | 441 |
| `assets/vegetation/tree/sycamore-maple` | 64 |
| `assets/vegetation/tree/lime` | 23 |

</details>

<details><summary>roads: 17 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/main-road` | 56 |
| `profiles/road/motorway` | 31 |
| `profiles/road/service-road` | 30 |
| `profiles/road/sidewalk` | 30 |
| `profiles/road/hiking-trail` | 21 |
| `profiles/road/footway` | 17 |
| `profiles/road/farm-track-grade-3` | 16 |
| `profiles/road/village-road` | 11 |
| `profiles/road/farm-track-grade-2` | 9 |
| `profiles/road/driveway` | 9 |
| `profiles/road/residential-street` | 7 |
| `profiles/road/steps-path` | 7 |
| `profiles/road/parking-aisle` | 6 |
| `profiles/road/mountain-trail` | 6 |
| `profiles/road/farm-track-grade-4` | 5 |
| `profiles/road/farm-track-grade-5` | 1 |
| `profiles/road/farm-track-grade-1` | 1 |

</details>

<details><summary>rail: 1 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 42 |

</details>

<details><summary>waterways: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 13 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/reservoir` | 1 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>ground: 10 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/forest-floor-broadleaf` | 17 |
| `surfaces/ground/parking` | 13 |
| `surfaces/ground/meadow` | 11 |
| `surfaces/ground/railway-yard` | 8 |
| `surfaces/ground/forest-floor-conifer` | 5 |
| `surfaces/ground/rock` | 4 |
| `surfaces/ground/settlement` | 1 |
| `surfaces/ground/cemetery` | 1 |
| `surfaces/ground/sports-football` | 1 |
| `surfaces/ground/schoolyard` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 22 |

</details>

<details><summary>points: 18 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/bench` | 6 |
| `assets/props/information-board` | 5 |
| `ensembles/pois/viewpoint` | 3 |
| `ensembles/street/bus-stop-pole` | 2 |
| `assets/props/parking-meter` | 2 |
| `ensembles/pois/shop-grocery` | 1 |
| `ensembles/pois/shop-bank` | 1 |
| `assets/props/fountain-trough-stone` | 1 |
| `assets/props/picnic-table` | 1 |
| `ensembles/street/playground` | 1 |
| `ensembles/pois/picnic-spot` | 1 |
| `ensembles/pois/shop-farm` | 1 |
| `assets/props/letter-box` | 1 |
| `ensembles/pois/shop-hairdresser` | 1 |
| `ensembles/pois/shop-restaurant` | 1 |
| `ensembles/pois/shop-post-office` | 1 |
| `assets/props/dog-waste-bin` | 1 |
| `assets/props/hydrant` | 1 |

</details>

<details><summary>bridges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 16 |
| `assets/structures/steel-truss-bridge` | 6 |
| `assets/structures/stone-arch-bridge` | 2 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 3 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 14 |
| rules/junctions.yaml → `assets/structures/t-junction` | 50 |
| rules/ground.yaml → `surfaces/ground/meadow` | 3 |
| rules/pois.yaml → `assets/props/none` | 20 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 55 |
| buildings: register entry without a 3D shell | 21 |
| lines: no rule table for barrier=wall | 16 |
| roads: tunnel or culvert (not drawn) | 15 |
| rail: tunnel or culvert (not drawn) | 14 |
| waterways: tunnel or culvert (not drawn) | 6 |
| lines: no rule table for power=line | 3 |
| waterways: inside a water area (its flow reference) | 2 |
| lines: no rule table for barrier=retaining_wall | 2 |
| roads: inside the merged junction j:268878113:117347252 | 2 |
| junctions: merged into junction j:268878113:117347252 | 2 |
| roads: stub shorter than the junction it leaves | 2 |
| roads: inside the merged junction j:268858951:117342032 | 1 |
| junctions: merged into junction j:268858951:117342032 | 1 |
| roads: inside the merged junction j:268869093:117344536 | 1 |
| junctions: merged into junction j:268869093:117344536 | 1 |
| roads: inside the merged junction j:268875247:117339085 | 1 |
| junctions: merged into junction j:268875247:117339085 | 1 |
| roads: inside the merged junction j:268876711:117343264 | 1 |
| junctions: merged into junction j:268876711:117343264 | 1 |
| roads: inside the merged junction j:268891398:117342133 | 1 |
| junctions: merged into junction j:268891398:117342133 | 1 |
| roads: inside the merged junction j:268894965:117330313 | 1 |
| junctions: merged into junction j:268894965:117330313 | 1 |
| roads: inside the merged junction j:268898475:117335387 | 1 |
| junctions: merged into junction j:268898475:117335387 | 1 |
| roads: inside the merged junction j:268938680:117420929 | 1 |
| junctions: merged into junction j:268938680:117420929 | 1 |

### Wengen BE (Bernese Oberland) (`wengen`, region `bernese-oberland`)

1600 m square · 12484 placements · 201 unplaced · pipeline 9.4 s + rules 0.4 s · built 2026-12-28 17:48

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 11007 |
| buildings | 826 |
| roads | 290 |
| points | 130 |
| junctions | 89 |
| ground | 55 |
| rail | 37 |
| vegetation-area | 19 |
| waterways | 14 |
| bridges | 12 |
| lifts | 4 |
| hedges | 1 |

<details><summary>buildings: 36 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/oberland/oberland-chalet` | 135 |
| `assets/buildings/agriculture/timber-barn` | 121 |
| `assets/buildings/city/apartment-block-1950-1980` | 108 |
| `assets/buildings/city/chalet-holiday-flats` | 103 |
| `assets/buildings/city/detached-house-1930-1970` | 60 |
| `assets/buildings/agriculture/spycher` | 44 |
| `assets/buildings/city/terraced-houses` | 39 |
| `assets/buildings/city/modern-apartments` | 30 |
| `assets/buildings/agriculture/machine-shed` | 24 |
| `assets/buildings/agriculture/field-hay-barn` | 22 |
| `assets/buildings/industry/garden-house` | 18 |
| `assets/buildings/industry/substation` | 14 |
| `assets/buildings/public/grand-hotel` | 13 |
| `assets/buildings/industry/brick-factory` | 11 |
| `assets/buildings/generic/fallback` | 9 |
| `assets/buildings/industry/industrial-hall` | 8 |
| `assets/buildings/public/village-inn` | 8 |
| `assets/buildings/industry/garage` | 8 |
| `assets/buildings/industry/vehicle-workshop` | 8 |
| `assets/buildings/industry/carport` | 8 |
| `assets/buildings/public/railway-station` | 7 |
| `assets/buildings/generic/canopy` | 4 |
| `assets/buildings/public/post-office` | 4 |
| `assets/buildings/public/modern-hotel` | 3 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 2 |
| `assets/buildings/city/detached-house-1970-2000` | 2 |
| `assets/buildings/industry/tool-shed` | 2 |
| `assets/buildings/public/museum` | 2 |
| `assets/buildings/industry/sawmill` | 2 |
| `assets/buildings/city/supermarket` | 1 |
| `assets/buildings/city/commercial-street-block` | 1 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/industry/cable-car-valley-station` | 1 |
| `assets/buildings/public/village-church` | 1 |
| `assets/buildings/public/church-modern` | 1 |
| `assets/buildings/city/office-old` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 6494 |
| `assets/vegetation/tree/beech` | 2856 |
| `assets/vegetation/tree/sycamore-maple` | 874 |
| `assets/vegetation/tree/silver-fir` | 600 |
| `assets/vegetation/tree/generic-broadleaf` | 102 |
| `assets/vegetation/tree/lime` | 81 |

</details>

<details><summary>roads: 13 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/residential-street` | 75 |
| `profiles/road/footway` | 56 |
| `profiles/road/hiking-trail` | 42 |
| `profiles/road/service-road` | 31 |
| `profiles/road/farm-track-grade-2` | 27 |
| `profiles/road/farm-track-grade-3` | 26 |
| `profiles/road/driveway` | 12 |
| `profiles/road/steps-path` | 8 |
| `profiles/road/mountain-trail` | 5 |
| `profiles/road/farm-track-grade-1` | 4 |
| `profiles/road/meeting-zone` | 2 |
| `profiles/road/village-road` | 1 |
| `profiles/road/farm-track-grade-5` | 1 |

</details>

<details><summary>rail: 2 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/rack-railway-800` | 34 |
| `profiles/rail/narrow-gauge-electrified` | 3 |

</details>

<details><summary>waterways: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 11 |
| `surfaces/water/ditch` | 3 |

</details>

<details><summary>ground: 11 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/meadow` | 16 |
| `surfaces/ground/forest-floor-conifer` | 13 |
| `surfaces/ground/slope-sunny` | 8 |
| `surfaces/ground/forest-floor-broadleaf` | 5 |
| `surfaces/ground/scrub` | 3 |
| `surfaces/ground/sports-tennis` | 3 |
| `surfaces/ground/garden` | 2 |
| `surfaces/ground/park` | 2 |
| `surfaces/ground/settlement` | 1 |
| `surfaces/ground/green-alder` | 1 |
| `surfaces/ground/sports-football` | 1 |

</details>

<details><summary>vegetation-area: 2 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 18 |
| `ensembles/vegetation/alpine-shrubs` | 1 |

</details>

<details><summary>hedges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 1 |

</details>

<details><summary>points: 25 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/street-lamp-mountain` | 23 |
| `assets/props/hydrant` | 18 |
| `assets/props/bench` | 17 |
| `assets/props/bench-view` | 11 |
| `assets/props/waste-bin` | 10 |
| `assets/props/information-board` | 8 |
| `ensembles/pois/shop-generic` | 6 |
| `ensembles/pois/shop-restaurant` | 4 |
| `assets/props/dog-waste-bin` | 4 |
| `ensembles/pois/shop-bar` | 3 |
| `assets/props/letter-box` | 3 |
| `assets/props/street-lamp-old-town` | 3 |
| `assets/props/memorial` | 3 |
| `ensembles/pois/shop-grocery` | 2 |
| `ensembles/pois/viewpoint` | 2 |
| `assets/props/fountain-trough-stone` | 2 |
| `ensembles/pois/shop-cafe` | 2 |
| `assets/props/bench-park` | 2 |
| `ensembles/pois/shop-kiosk` | 1 |
| `assets/props/wayside-cross` | 1 |
| `ensembles/pois/shop-souvenir` | 1 |
| `assets/agriculture/cattle-trough` | 1 |
| `ensembles/pois/picnic-spot` | 1 |
| `ensembles/pois/shop-bank` | 1 |
| `ensembles/pois/cable-car-forecourt` | 1 |

</details>

<details><summary>lifts: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/transit/lift/t-bar-lift` | 3 |
| `assets/transit/lift/aerial-tramway` | 1 |

</details>

<details><summary>bridges: 1 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 12 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 9 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 17 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 6 |
| rules/junctions.yaml → `assets/structures/t-junction` | 84 |
| rules/ground.yaml → `surfaces/ground/meadow` | 6 |
| rules/pois.yaml → `assets/props/none` | 106 |

**Unplaced**

| domain: reason | count |
|---|---:|
| buildings: register entry without a 3D shell | 73 |
| points: the rules give nothing to place (assets/props/none) | 69 |
| lines: no rule table for barrier=retaining_wall | 20 |
| rail: tunnel or culvert (not drawn) | 6 |
| roads: tunnel or culvert (not drawn) | 6 |
| waterways: tunnel or culvert (not drawn) | 6 |
| roads: inside the merged junction j:263669585:116228474 | 3 |
| junctions: merged into junction j:263669585:116228474 | 2 |
| roads: inside the merged junction j:263700723:116189719 | 2 |
| junctions: merged into junction j:263700723:116189719 | 2 |
| lines: no rule table for power=substation | 1 |
| roads: inside the merged junction j:263700006:116139897 | 1 |
| junctions: merged into junction j:263700006:116139897 | 1 |
| roads: inside the merged junction j:263701363:116164563 | 1 |
| junctions: merged into junction j:263701363:116164563 | 1 |
| roads: inside the merged junction j:263705759:116146894 | 1 |
| junctions: merged into junction j:263705759:116146894 | 1 |
| roads: inside the merged junction j:263725389:116150922 | 1 |
| junctions: merged into junction j:263725389:116150922 | 1 |
| roads: inside the merged junction j:263730672:116133002 | 1 |
| junctions: merged into junction j:263730672:116133002 | 1 |
| roads: stub shorter than the junction it leaves | 1 |

### Winterthur ZH (`winterthur`, region `plateau-east`)

1600 m square · 12595 placements · 2510 unplaced · pipeline 45.7 s + rules 1.1 s · built 2026-12-28 17:48

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 3813 |
| roads | 2894 |
| buildings | 2343 |
| points | 2341 |
| junctions | 548 |
| ground | 325 |
| rail | 158 |
| hedges | 132 |
| bridges | 20 |
| water | 11 |
| vegetation-area | 7 |
| waterways | 3 |

<details><summary>buildings: 50 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/apartment-block-1950-1980` | 395 |
| `assets/buildings/oldtown/old-town-row-house` | 284 |
| `assets/buildings/city/grunderzeit-block` | 259 |
| `assets/buildings/city/detached-house-1930-1970` | 243 |
| `assets/buildings/city/terraced-houses` | 138 |
| `assets/buildings/city/modern-apartments` | 131 |
| `assets/buildings/public/village-inn` | 71 |
| `assets/buildings/city/commercial-street-block` | 66 |
| `assets/buildings/city/villa` | 66 |
| `assets/buildings/generic/fallback` | 57 |
| `assets/buildings/industry/garage` | 56 |
| `assets/buildings/industry/carport` | 45 |
| `assets/buildings/city/heimatstil-villa` | 39 |
| `assets/buildings/industry/garden-house` | 38 |
| `assets/buildings/city/office-old` | 36 |
| `assets/buildings/agriculture/timber-barn` | 35 |
| `assets/buildings/city/glass-office` | 33 |
| `assets/buildings/industry/brick-factory` | 32 |
| `assets/buildings/city/detached-house-1970-2000` | 31 |
| `assets/buildings/generic/canopy` | 30 |
| `assets/buildings/industry/vehicle-workshop` | 25 |
| `assets/buildings/agriculture/machine-shed` | 21 |
| `assets/buildings/plateau/riegelhaus` | 21 |
| `assets/buildings/public/school-historic` | 20 |
| `assets/buildings/public/school-modern` | 20 |
| `assets/buildings/public/post-office` | 18 |
| `assets/buildings/public/museum` | 16 |
| `assets/buildings/public/hospital` | 16 |
| `assets/buildings/city/modern-cube-house` | 11 |
| `assets/buildings/industry/industrial-hall` | 10 |
| `assets/buildings/public/village-church` | 10 |
| `assets/buildings/city/supermarket` | 9 |
| `assets/buildings/public/town-hall` | 9 |
| `assets/buildings/agriculture/farmhouse-with-barn` | 7 |
| `assets/buildings/industry/tool-shed` | 7 |
| `assets/buildings/public/fire-station` | 5 |
| `assets/buildings/industry/substation` | 5 |
| `assets/buildings/city/estate-high-rise` | 4 |
| `assets/buildings/public/modern-hotel` | 4 |
| `assets/buildings/industry/parking-garage` | 4 |
| `assets/buildings/city/shopping-centre` | 3 |
| `assets/buildings/public/station-town` | 2 |
| `assets/buildings/public/grand-hotel` | 2 |
| `assets/buildings/public/railway-station` | 2 |
| `assets/buildings/public/church-modern` | 2 |
| `assets/buildings/industry/petrol-station` | 1 |
| `assets/buildings/agriculture/cheese-dairy` | 1 |
| `assets/buildings/public/village-chapel` | 1 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/public/station-city` | 1 |

</details>

<details><summary>trees: 5 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/beech` | 1440 |
| `assets/vegetation/tree/norway-spruce` | 1254 |
| `assets/vegetation/tree/lime` | 1060 |
| `assets/vegetation/tree/generic-broadleaf` | 50 |
| `assets/vegetation/tree/oak` | 9 |

</details>

<details><summary>roads: 19 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/footway` | 1040 |
| `profiles/road/sidewalk` | 408 |
| `profiles/road/residential-street` | 333 |
| `profiles/road/driveway` | 192 |
| `profiles/road/pedestrian-zone` | 141 |
| `profiles/road/parking-aisle` | 133 |
| `profiles/road/steps-path` | 127 |
| `profiles/road/main-road` | 124 |
| `profiles/road/meeting-zone` | 68 |
| `profiles/road/service-road` | 60 |
| `profiles/road/cycle-lane` | 59 |
| `profiles/road/cycleway` | 51 |
| `profiles/road/tertiary-road` | 49 |
| `profiles/road/hiking-trail` | 43 |
| `profiles/road/old-town-lane` | 31 |
| `profiles/road/village-road` | 23 |
| `profiles/road/secondary-road` | 10 |
| `profiles/road/farm-track-grade-2` | 1 |
| `profiles/road/farm-track-grade-3` | 1 |

</details>

<details><summary>rail: 2 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/standard-gauge-electrified` | 110 |
| `profiles/rail/standard-gauge-siding` | 48 |

</details>

<details><summary>waterways: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 3 |

</details>

<details><summary>water: 1 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/pond` | 11 |

</details>

<details><summary>ground: 19 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/meadow` | 90 |
| `surfaces/ground/parking` | 89 |
| `surfaces/ground/park` | 37 |
| `surfaces/ground/sports-football` | 23 |
| `surfaces/ground/schoolyard` | 19 |
| `surfaces/ground/sports-tennis` | 13 |
| `surfaces/ground/construction` | 11 |
| `surfaces/ground/forest-floor-broadleaf` | 7 |
| `surfaces/ground/sports-running-track` | 6 |
| `surfaces/ground/settlement` | 5 |
| `surfaces/ground/garden` | 5 |
| `surfaces/ground/scrub` | 4 |
| `surfaces/ground/urban-square` | 4 |
| `surfaces/ground/railway-yard` | 3 |
| `surfaces/ground/slope-sunny` | 3 |
| `surfaces/ground/allotments` | 2 |
| `surfaces/ground/industrial-yard` | 2 |
| `surfaces/ground/field-fallow` | 1 |
| `surfaces/ground/slope-shady` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 7 |

</details>

<details><summary>hedges: 4 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 79 |
| `ensembles/vegetation/avenue` | 45 |
| `assets/vegetation/hedge/mixed-field` | 6 |
| `ensembles/vegetation/poplar-row` | 2 |

</details>

<details><summary>points: 46 types</summary>

| catalogue id | count |
|---|---:|
| `assets/props/hydrant` | 297 |
| `assets/props/waste-bin` | 265 |
| `ensembles/pois/shop-generic` | 238 |
| `assets/props/bench-park` | 223 |
| `assets/props/bench` | 201 |
| `assets/props/street-lamp` | 132 |
| `assets/props/street-lamp-old-town` | 115 |
| `ensembles/pois/shop-clothing` | 106 |
| `ensembles/pois/shop-hairdresser` | 99 |
| `assets/props/bike-rack` | 87 |
| `ensembles/pois/shop-restaurant` | 87 |
| `assets/props/bollard` | 79 |
| `ensembles/street/bus-stop-pole` | 44 |
| `ensembles/pois/shop-bar` | 41 |
| `ensembles/pois/shop-cafe` | 32 |
| `ensembles/pois/shop-grocery` | 32 |
| `assets/props/information-board` | 27 |
| `assets/props/letter-box` | 25 |
| `assets/props/dog-waste-bin` | 23 |
| `assets/props/fountain-trough-stone` | 18 |
| `ensembles/pois/shop-pharmacy` | 14 |
| `ensembles/pois/shop-bakery` | 13 |
| `ensembles/pois/shop-kiosk` | 13 |
| `ensembles/street/school-forecourt` | 13 |
| `assets/props/drinking-tap` | 12 |
| `assets/props/parking-meter` | 12 |
| `ensembles/pois/shop-bike` | 11 |
| `assets/props/flagpole` | 10 |
| `ensembles/street/parking-meter` | 9 |
| `ensembles/pois/shop-bank` | 9 |
| `ensembles/street/playground` | 8 |
| `ensembles/pois/shop-souvenir` | 7 |
| `ensembles/street/bus-stop` | 6 |
| `assets/props/town-fountain` | 5 |
| `assets/props/memorial` | 5 |
| `ensembles/pois/shop-chocolate` | 4 |
| `assets/props/fountain-trough` | 4 |
| `assets/props/picnic-table` | 4 |
| `ensembles/pois/shop-pizzeria` | 3 |
| `ensembles/pois/shop-farm` | 2 |
| `ensembles/pois/shop-post-office` | 1 |
| `ensembles/pois/viewpoint` | 1 |
| `assets/props/phone-booth` | 1 |
| `ensembles/pois/shop-cheese` | 1 |
| `assets/props/bus-shelter` | 1 |
| `ensembles/pois/shop-butcher` | 1 |

</details>

<details><summary>bridges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 10 |
| `assets/structures/stone-arch-bridge` | 10 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 57 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 52 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 7 |
| rules/junctions.yaml → `assets/structures/t-junction` | 472 |
| rules/ground.yaml → `surfaces/ground/meadow` | 33 |
| rules/pois.yaml → `assets/props/none` | 1596 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 1220 |
| buildings: register entry without a 3D shell | 416 |
| roads: tunnel or culvert (not drawn) | 186 |
| roads: stub shorter than the junction it leaves | 82 |
| lines: no rule table for barrier=wall | 81 |
| lines: no rule table for barrier=fence | 48 |
| lines: no rule table for barrier=retaining_wall | 22 |
| lines: no rule table for power=generator | 12 |
| lines: no rule table for barrier=bollard | 7 |
| lines: no rule table for power=cable | 7 |
| roads: inside a building (drive-in or passage) | 6 |
| lines: no rule table for barrier=kerb | 5 |
| roads: inside the merged junction j:269675628:126169496 | 5 |
| roads: inside the merged junction j:269722983:126170096 | 5 |
| junctions: merged into junction j:269675628:126169496 | 4 |
| junctions: merged into junction j:269722983:126170096 | 4 |
| roads: inside the merged junction j:269747329:126147833 | 4 |
| roads: shorter than its junction trims | 4 |
| roads: inside the merged junction j:269648378:126249908 | 3 |
| junctions: merged into junction j:269648378:126249908 | 3 |
| roads: inside the merged junction j:269666064:126162721 | 3 |
| junctions: merged into junction j:269666064:126162721 | 3 |
| junctions: fewer than two drawn arms | 3 |
| roads: inside the merged junction j:269724661:126156931 | 3 |
| roads: inside the merged junction j:269730553:126196675 | 3 |
| junctions: merged into junction j:269747329:126147833 | 3 |
| roads: inside the merged junction j:269748486:126115261 | 3 |
| roads: inside the merged junction j:269752871:126164406 | 3 |
| waterways: tunnel or culvert (not drawn) | 2 |
| lines: no rule table for power=substation | 2 |
| roads: inside the merged junction j:269610451:126242312 | 2 |
| junctions: merged into junction j:269610451:126242312 | 2 |
| roads: inside the merged junction j:269614087:126117386 | 2 |
| junctions: merged into junction j:269614087:126117386 | 2 |
| roads: inside the merged junction j:269628125:126113666 | 2 |
| junctions: merged into junction j:269628125:126113666 | 2 |
| roads: inside the merged junction j:269628385:126207865 | 2 |
| junctions: merged into junction j:269628385:126207865 | 2 |
| roads: inside the merged junction j:269632461:126201564 | 2 |
| junctions: merged into junction j:269632461:126201564 | 2 |
| roads: inside the merged junction j:269637046:126164833 | 2 |
| junctions: merged into junction j:269637046:126164833 | 2 |
| roads: inside the merged junction j:269638859:126237533 | 2 |
| junctions: merged into junction j:269638859:126237533 | 2 |
| roads: inside the merged junction j:269643565:126163153 | 2 |
| junctions: merged into junction j:269643565:126163153 | 2 |
| roads: inside the merged junction j:269644851:126144896 | 2 |
| junctions: merged into junction j:269644851:126144896 | 2 |
| roads: inside the merged junction j:269646179:126240354 | 2 |
| junctions: merged into junction j:269646179:126240354 | 2 |
| roads: inside the merged junction j:269646894:126252683 | 2 |
| junctions: merged into junction j:269646894:126252683 | 2 |
| roads: inside the merged junction j:269649336:126231744 | 2 |
| junctions: merged into junction j:269649336:126231744 | 2 |
| roads: inside the merged junction j:269652260:126242788 | 2 |
| junctions: merged into junction j:269652260:126242788 | 2 |
| roads: inside the merged junction j:269654370:126151854 | 2 |
| junctions: merged into junction j:269654370:126151854 | 2 |
| roads: inside the merged junction j:269659770:126226114 | 2 |
| junctions: merged into junction j:269659770:126226114 | 2 |
| roads: inside the merged junction j:269666145:126237817 | 2 |
| roads: inside the merged junction j:269667204:126167894 | 2 |
| junctions: merged into junction j:269667204:126167894 | 2 |
| roads: inside the merged junction j:269667560:126142717 | 2 |
| junctions: merged into junction j:269667560:126142717 | 2 |
| roads: inside the merged junction j:269669813:126251234 | 2 |
| junctions: merged into junction j:269669813:126251234 | 2 |
| roads: inside the merged junction j:269675542:126260580 | 2 |
| junctions: merged into junction j:269675542:126260580 | 2 |
| roads: inside the merged junction j:269681322:126247459 | 2 |
| junctions: merged into junction j:269681322:126247459 | 2 |
| roads: inside the merged junction j:269690850:126239755 | 2 |
| junctions: merged into junction j:269690850:126239755 | 2 |
| roads: inside the merged junction j:269692832:126153252 | 2 |
| junctions: merged into junction j:269692832:126153252 | 2 |
| roads: inside the merged junction j:269693599:126250070 | 2 |
| junctions: merged into junction j:269693599:126250070 | 2 |
| roads: inside the merged junction j:269700029:126155907 | 2 |
| junctions: merged into junction j:269700029:126155907 | 2 |
| roads: inside the merged junction j:269709371:126144802 | 2 |
| junctions: merged into junction j:269709371:126144802 | 2 |
| roads: inside the merged junction j:269713741:126156645 | 2 |
| junctions: merged into junction j:269713741:126156645 | 2 |
| roads: inside the merged junction j:269717353:126146381 | 2 |
| junctions: merged into junction j:269717353:126146381 | 2 |
| roads: inside the merged junction j:269717807:126173230 | 2 |
| junctions: merged into junction j:269717807:126173230 | 2 |
| roads: inside the merged junction j:269718606:126155567 | 2 |
| junctions: merged into junction j:269718606:126155567 | 2 |
| roads: inside the merged junction j:269721189:126144582 | 2 |
| junctions: merged into junction j:269721189:126144582 | 2 |
| roads: inside the merged junction j:269721432:126172776 | 2 |
| junctions: merged into junction j:269721432:126172776 | 2 |
| junctions: merged into junction j:269724661:126156931 | 2 |
| roads: inside the merged junction j:269728794:126249426 | 2 |
| junctions: merged into junction j:269728794:126249426 | 2 |
| junctions: merged into junction j:269730553:126196675 | 2 |
| roads: inside the merged junction j:269736015:126157505 | 2 |
| junctions: merged into junction j:269736015:126157505 | 2 |
| roads: inside the merged junction j:269736795:126147978 | 2 |
| junctions: merged into junction j:269736795:126147978 | 2 |
| roads: inside the merged junction j:269737935:126149880 | 2 |
| junctions: merged into junction j:269737935:126149880 | 2 |
| junctions: merged into junction j:269748486:126115261 | 2 |
| roads: inside the merged junction j:269748700:126161623 | 2 |
| junctions: merged into junction j:269748700:126161623 | 2 |
| junctions: merged into junction j:269752871:126164406 | 2 |
| roads: inside the merged junction j:269754973:126184456 | 2 |
| junctions: merged into junction j:269754973:126184456 | 2 |
| roads: inside the merged junction j:269763019:126111013 | 2 |
| junctions: merged into junction j:269763019:126111013 | 2 |
| roads: inside the merged junction j:269763710:126161240 | 2 |
| junctions: merged into junction j:269763710:126161240 | 2 |
| lines: no rule table for barrier=gate | 1 |
| roads: inside the merged junction j:269609127:126237045 | 1 |
| junctions: merged into junction j:269609127:126237045 | 1 |
| roads: inside the merged junction j:269610388:126133134 | 1 |
| junctions: merged into junction j:269610388:126133134 | 1 |
| roads: inside the merged junction j:269614078:126106313 | 1 |
| junctions: merged into junction j:269614078:126106313 | 1 |
| roads: inside the merged junction j:269614159:126126971 | 1 |
| junctions: merged into junction j:269614159:126126971 | 1 |
| roads: inside the merged junction j:269616875:126177949 | 1 |
| junctions: merged into junction j:269616875:126177949 | 1 |
| roads: inside the merged junction j:269619575:126255436 | 1 |
| junctions: merged into junction j:269619575:126255436 | 1 |
| roads: inside the merged junction j:269620200:126169483 | 1 |
| junctions: merged into junction j:269620200:126169483 | 1 |
| roads: inside the merged junction j:269622563:126241753 | 1 |
| junctions: merged into junction j:269622563:126241753 | 1 |
| roads: inside the merged junction j:269626323:126123056 | 1 |
| junctions: merged into junction j:269626323:126123056 | 1 |
| roads: inside the merged junction j:269629885:126113485 | 1 |
| junctions: merged into junction j:269629885:126113485 | 1 |
| roads: inside the merged junction j:269633336:126116436 | 1 |
| junctions: merged into junction j:269633336:126116436 | 1 |
| roads: inside the merged junction j:269643587:126234902 | 1 |
| junctions: merged into junction j:269643587:126234902 | 1 |
| roads: inside the merged junction j:269643616:126258653 | 1 |
| junctions: merged into junction j:269643616:126258653 | 1 |
| roads: inside the merged junction j:269644712:126138392 | 1 |
| junctions: merged into junction j:269644712:126138392 | 1 |
| roads: inside the merged junction j:269644802:126159165 | 1 |
| junctions: merged into junction j:269644802:126159165 | 1 |
| roads: inside the merged junction j:269647669:126221518 | 1 |
| junctions: merged into junction j:269647669:126221518 | 1 |
| roads: inside the merged junction j:269650260:126228311 | 1 |
| junctions: merged into junction j:269650260:126228311 | 1 |
| roads: inside the merged junction j:269651600:126172002 | 1 |
| junctions: merged into junction j:269651600:126172002 | 1 |
| roads: inside the merged junction j:269654162:126239233 | 1 |
| junctions: merged into junction j:269654162:126239233 | 1 |
| roads: inside the merged junction j:269655554:126146528 | 1 |
| junctions: merged into junction j:269655554:126146528 | 1 |
| roads: inside the merged junction j:269656757:126234447 | 1 |
| junctions: merged into junction j:269656757:126234447 | 1 |
| roads: inside the merged junction j:269657659:126166551 | 1 |
| junctions: merged into junction j:269657659:126166551 | 1 |
| roads: inside the merged junction j:269658723:126120249 | 1 |
| junctions: merged into junction j:269658723:126120249 | 1 |
| roads: inside the merged junction j:269659799:126181369 | 1 |
| junctions: merged into junction j:269659799:126181369 | 1 |
| roads: inside the merged junction j:269660506:126213759 | 1 |
| junctions: merged into junction j:269660506:126213759 | 1 |
| roads: inside the merged junction j:269661111:126205885 | 1 |
| junctions: merged into junction j:269661111:126205885 | 1 |
| roads: inside the merged junction j:269665037:126165487 | 1 |
| junctions: merged into junction j:269665037:126165487 | 1 |
| junctions: merged into junction j:269666145:126237817 | 1 |
| roads: inside the merged junction j:269667930:126228310 | 1 |
| junctions: merged into junction j:269667930:126228310 | 1 |
| roads: inside the merged junction j:269668953:126172440 | 1 |
| junctions: merged into junction j:269668953:126172440 | 1 |
| roads: inside the merged junction j:269669437:126203855 | 1 |
| junctions: merged into junction j:269669437:126203855 | 1 |
| roads: inside the merged junction j:269670973:126250608 | 1 |
| junctions: merged into junction j:269670973:126250608 | 1 |
| roads: inside the merged junction j:269671160:126209508 | 1 |
| junctions: merged into junction j:269671160:126209508 | 1 |
| roads: inside the merged junction j:269671330:126225714 | 1 |
| junctions: merged into junction j:269671330:126225714 | 1 |
| roads: inside the merged junction j:269675607:126165810 | 1 |
| junctions: merged into junction j:269675607:126165810 | 1 |
| roads: inside the merged junction j:269678556:126241024 | 1 |
| junctions: merged into junction j:269678556:126241024 | 1 |
| roads: inside the merged junction j:269679509:126215138 | 1 |
| junctions: merged into junction j:269679509:126215138 | 1 |
| roads: inside the merged junction j:269682572:126168777 | 1 |
| junctions: merged into junction j:269682572:126168777 | 1 |
| roads: inside the merged junction j:269683574:126203205 | 1 |
| junctions: merged into junction j:269683574:126203205 | 1 |
| roads: inside the merged junction j:269684747:126239451 | 1 |
| junctions: merged into junction j:269684747:126239451 | 1 |
| roads: inside the merged junction j:269687376:126219868 | 1 |
| junctions: merged into junction j:269687376:126219868 | 1 |
| roads: inside the merged junction j:269688046:126177630 | 1 |
| junctions: merged into junction j:269688046:126177630 | 1 |
| roads: inside the merged junction j:269688545:126228857 | 1 |
| junctions: merged into junction j:269688545:126228857 | 1 |
| roads: inside the merged junction j:269692238:126156063 | 1 |
| junctions: merged into junction j:269692238:126156063 | 1 |
| roads: inside the merged junction j:269697055:126203469 | 1 |
| junctions: merged into junction j:269697055:126203469 | 1 |
| roads: inside the merged junction j:269697079:126184184 | 1 |
| junctions: merged into junction j:269697079:126184184 | 1 |
| roads: inside the merged junction j:269697206:126206117 | 1 |
| junctions: merged into junction j:269697206:126206117 | 1 |
| roads: inside the merged junction j:269697267:126206907 | 1 |
| junctions: merged into junction j:269697267:126206907 | 1 |
| roads: inside the merged junction j:269699943:126145502 | 1 |
| junctions: merged into junction j:269699943:126145502 | 1 |
| roads: inside the merged junction j:269700480:126105646 | 1 |
| junctions: merged into junction j:269700480:126105646 | 1 |
| roads: inside the merged junction j:269701207:126170299 | 1 |
| junctions: merged into junction j:269701207:126170299 | 1 |
| roads: inside the merged junction j:269702444:126159936 | 1 |
| junctions: merged into junction j:269702444:126159936 | 1 |
| roads: inside the merged junction j:269703562:126171169 | 1 |
| junctions: merged into junction j:269703562:126171169 | 1 |
| roads: inside the merged junction j:269706207:126252799 | 1 |
| junctions: merged into junction j:269706207:126252799 | 1 |
| roads: inside the merged junction j:269706985:126218225 | 1 |
| junctions: merged into junction j:269706985:126218225 | 1 |
| roads: inside the merged junction j:269708175:126221946 | 1 |
| junctions: merged into junction j:269708175:126221946 | 1 |
| roads: inside the merged junction j:269708577:126244997 | 1 |
| junctions: merged into junction j:269708577:126244997 | 1 |
| roads: inside the merged junction j:269709399:126214136 | 1 |
| junctions: merged into junction j:269709399:126214136 | 1 |
| roads: inside the merged junction j:269710704:126176786 | 1 |
| junctions: merged into junction j:269710704:126176786 | 1 |
| roads: inside the merged junction j:269711869:126245212 | 1 |
| junctions: merged into junction j:269711869:126245212 | 1 |
| roads: inside the merged junction j:269712454:126212652 | 1 |
| junctions: merged into junction j:269712454:126212652 | 1 |
| roads: inside the merged junction j:269712857:126220666 | 1 |
| junctions: merged into junction j:269712857:126220666 | 1 |
| roads: inside the merged junction j:269715142:126197743 | 1 |
| junctions: merged into junction j:269715142:126197743 | 1 |
| roads: inside the merged junction j:269716651:126208202 | 1 |
| junctions: merged into junction j:269716651:126208202 | 1 |
| roads: inside the merged junction j:269717441:126169549 | 1 |
| junctions: merged into junction j:269717441:126169549 | 1 |
| roads: inside the merged junction j:269718667:126136057 | 1 |
| junctions: merged into junction j:269718667:126136057 | 1 |
| roads: inside the merged junction j:269720924:126226860 | 1 |
| junctions: merged into junction j:269720924:126226860 | 1 |
| roads: inside the merged junction j:269723107:126173900 | 1 |
| junctions: merged into junction j:269723107:126173900 | 1 |
| roads: inside the merged junction j:269723808:126231481 | 1 |
| junctions: merged into junction j:269723808:126231481 | 1 |
| roads: inside the merged junction j:269725003:126171303 | 1 |
| junctions: merged into junction j:269725003:126171303 | 1 |
| roads: inside the merged junction j:269727945:126223008 | 1 |
| junctions: merged into junction j:269727945:126223008 | 1 |
| roads: inside the merged junction j:269728079:126253089 | 1 |
| junctions: merged into junction j:269728079:126253089 | 1 |
| roads: inside the merged junction j:269728525:126209473 | 1 |
| junctions: merged into junction j:269728525:126209473 | 1 |
| roads: inside the merged junction j:269729094:126155810 | 1 |
| junctions: merged into junction j:269729094:126155810 | 1 |
| roads: inside the merged junction j:269732284:126160079 | 1 |
| junctions: merged into junction j:269732284:126160079 | 1 |
| roads: inside the merged junction j:269732693:126229588 | 1 |
| junctions: merged into junction j:269732693:126229588 | 1 |
| roads: inside the merged junction j:269733891:126196714 | 1 |
| junctions: merged into junction j:269733891:126196714 | 1 |
| roads: inside the merged junction j:269736263:126229179 | 1 |
| junctions: merged into junction j:269736263:126229179 | 1 |
| roads: inside the merged junction j:269737429:126163808 | 1 |
| junctions: merged into junction j:269737429:126163808 | 1 |
| roads: inside the merged junction j:269738841:126117748 | 1 |
| junctions: merged into junction j:269738841:126117748 | 1 |
| roads: inside the merged junction j:269739255:126149805 | 1 |
| junctions: merged into junction j:269739255:126149805 | 1 |
| roads: inside the merged junction j:269741281:126149687 | 1 |
| junctions: merged into junction j:269741281:126149687 | 1 |
| roads: inside the merged junction j:269742832:126253784 | 1 |
| junctions: merged into junction j:269742832:126253784 | 1 |
| roads: inside the merged junction j:269743139:126176518 | 1 |
| junctions: merged into junction j:269743139:126176518 | 1 |
| roads: inside the merged junction j:269744479:126122328 | 1 |
| junctions: merged into junction j:269744479:126122328 | 1 |
| roads: inside the merged junction j:269747597:126232226 | 1 |
| junctions: merged into junction j:269747597:126232226 | 1 |
| roads: inside the merged junction j:269748021:126259756 | 1 |
| junctions: merged into junction j:269748021:126259756 | 1 |
| roads: inside the merged junction j:269751528:126211101 | 1 |
| junctions: merged into junction j:269751528:126211101 | 1 |
| roads: inside the merged junction j:269751953:126167862 | 1 |
| junctions: merged into junction j:269751953:126167862 | 1 |
| roads: inside the merged junction j:269753987:126198804 | 1 |
| junctions: merged into junction j:269753987:126198804 | 1 |
| roads: inside the merged junction j:269754177:126127839 | 1 |
| junctions: merged into junction j:269754177:126127839 | 1 |
| roads: inside the merged junction j:269757026:126123554 | 1 |
| junctions: merged into junction j:269757026:126123554 | 1 |
| roads: inside the merged junction j:269758631:126121062 | 1 |
| junctions: merged into junction j:269758631:126121062 | 1 |
| roads: inside the merged junction j:269761668:126198425 | 1 |
| junctions: merged into junction j:269761668:126198425 | 1 |
| roads: inside the merged junction j:269764383:126131785 | 1 |
| junctions: merged into junction j:269764383:126131785 | 1 |
| roads: inside the merged junction j:269764702:126198628 | 1 |
| junctions: merged into junction j:269764702:126198628 | 1 |

### Zermatt VS (`zermatt`, region `valais`)

1600 m square · 10575 placements · 661 unplaced · pipeline 11.1 s + rules 0.4 s · built 2026-12-28 17:49

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| trees | 7528 |
| buildings | 1821 |
| roads | 532 |
| points | 398 |
| ground | 105 |
| junctions | 94 |
| vegetation-area | 36 |
| rail | 29 |
| bridges | 20 |
| waterways | 7 |
| water | 3 |
| lifts | 2 |

<details><summary>buildings: 43 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/city/chalet-holiday-flats` | 351 |
| `assets/buildings/city/apartment-block-1950-1980` | 330 |
| `assets/buildings/agriculture/maiensaess-hut` | 242 |
| `assets/buildings/industry/garden-house` | 125 |
| `assets/buildings/generic/fallback` | 119 |
| `assets/buildings/agriculture/timber-barn` | 110 |
| `assets/buildings/valais/raccard` | 93 |
| `assets/buildings/grisons/walser-house` | 82 |
| `assets/buildings/city/terraced-houses` | 64 |
| `assets/buildings/public/modern-hotel` | 44 |
| `assets/buildings/city/detached-house-1930-1970` | 40 |
| `assets/buildings/agriculture/machine-shed` | 33 |
| `assets/buildings/city/modern-apartments` | 25 |
| `assets/buildings/public/village-inn` | 23 |
| `assets/buildings/public/grand-hotel` | 20 |
| `assets/buildings/industry/tool-shed` | 17 |
| `assets/buildings/city/commercial-street-block` | 16 |
| `assets/buildings/industry/garage` | 14 |
| `assets/buildings/valais/valais-timber-house` | 11 |
| `assets/buildings/industry/carport` | 7 |
| `assets/buildings/city/detached-house-1970-2000` | 6 |
| `assets/buildings/generic/canopy` | 6 |
| `assets/buildings/public/church-catholic` | 4 |
| `assets/buildings/industry/vehicle-workshop` | 4 |
| `assets/buildings/public/railway-station` | 4 |
| `assets/buildings/city/supermarket` | 3 |
| `assets/buildings/public/school-modern` | 3 |
| `assets/buildings/public/fire-station` | 3 |
| `assets/buildings/public/sports-hall` | 2 |
| `assets/buildings/public/wayside-chapel` | 2 |
| `assets/buildings/public/museum` | 2 |
| `assets/buildings/industry/substation` | 2 |
| `assets/buildings/public/post-office` | 2 |
| `assets/buildings/oldtown/old-town-row-house` | 2 |
| `assets/buildings/industry/industrial-hall` | 2 |
| `assets/buildings/industry/cable-car-valley-station` | 1 |
| `assets/buildings/city/glass-office` | 1 |
| `assets/buildings/city/office-old` | 1 |
| `assets/buildings/public/church-tower` | 1 |
| `assets/buildings/agriculture/tower-silo` | 1 |
| `assets/buildings/public/village-chapel` | 1 |
| `assets/buildings/city/shopping-centre` | 1 |
| `assets/buildings/industry/parking-garage` | 1 |

</details>

<details><summary>trees: 4 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/european-larch` | 6447 |
| `assets/vegetation/tree/birch` | 809 |
| `assets/vegetation/tree/lime` | 185 |
| `assets/vegetation/tree/norway-spruce` | 87 |

</details>

<details><summary>roads: 13 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/pedestrian-zone` | 169 |
| `profiles/road/hiking-trail` | 145 |
| `profiles/road/footway` | 120 |
| `profiles/road/steps-path` | 55 |
| `profiles/road/mountain-trail` | 14 |
| `profiles/road/farm-track-grade-3` | 8 |
| `profiles/road/old-town-lane` | 6 |
| `profiles/road/driveway` | 4 |
| `profiles/road/residential-street` | 3 |
| `profiles/road/farm-track-grade-1` | 3 |
| `profiles/road/farm-track-grade-2` | 2 |
| `profiles/road/service-road` | 2 |
| `profiles/road/farm-track-grade-4` | 1 |

</details>

<details><summary>rail: 2 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/narrow-gauge-electrified` | 18 |
| `profiles/rail/rack-railway-electrified` | 11 |

</details>

<details><summary>waterways: 3 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/mountain-torrent` | 4 |
| `surfaces/water/stream` | 2 |
| `surfaces/water/river` | 1 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 2 |
| `surfaces/water/pond` | 1 |

</details>

<details><summary>ground: 16 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/forest-floor-conifer` | 33 |
| `surfaces/ground/meadow` | 21 |
| `surfaces/ground/scree` | 8 |
| `surfaces/ground/rock` | 7 |
| `surfaces/ground/alpine-meadow` | 5 |
| `surfaces/ground/sports-tennis` | 5 |
| `surfaces/ground/settlement` | 4 |
| `surfaces/ground/park` | 4 |
| `surfaces/ground/garden` | 4 |
| `surfaces/ground/green-alder` | 3 |
| `surfaces/ground/sports-football` | 3 |
| `surfaces/ground/railway-yard` | 2 |
| `surfaces/ground/slope-sunny` | 2 |
| `surfaces/ground/cemetery` | 2 |
| `surfaces/ground/construction` | 1 |
| `surfaces/ground/urban-square` | 1 |

</details>

<details><summary>vegetation-area: 3 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior-larch-arolla` | 23 |
| `ensembles/forest/interior` | 10 |
| `ensembles/vegetation/alpine-shrubs` | 3 |

</details>

<details><summary>points: 40 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/pois/shop-restaurant` | 60 |
| `ensembles/pois/shop-generic` | 58 |
| `assets/props/bench` | 51 |
| `assets/props/waste-bin` | 28 |
| `assets/props/bench-park` | 17 |
| `ensembles/pois/shop-clothing` | 16 |
| `ensembles/pois/shop-bar` | 15 |
| `assets/props/hydrant` | 15 |
| `ensembles/street/bus-stop-pole` | 13 |
| `assets/props/bench-view` | 11 |
| `ensembles/pois/shop-grocery` | 9 |
| `ensembles/pois/shop-cafe` | 9 |
| `ensembles/pois/shop-souvenir` | 9 |
| `assets/props/letter-box` | 7 |
| `assets/props/information-board` | 6 |
| `assets/props/street-lamp-mountain` | 6 |
| `ensembles/pois/shop-pharmacy` | 5 |
| `assets/props/wayside-cross` | 5 |
| `ensembles/street/school-forecourt` | 5 |
| `ensembles/pois/viewpoint` | 5 |
| `ensembles/pois/shop-bakery` | 4 |
| `ensembles/pois/shop-chocolate` | 4 |
| `ensembles/pois/shop-hairdresser` | 4 |
| `ensembles/street/bus-stop` | 3 |
| `assets/props/drinking-tap` | 3 |
| `ensembles/pois/shop-bike` | 3 |
| `ensembles/pois/shop-bank` | 3 |
| `assets/props/picnic-table` | 3 |
| `assets/props/dog-waste-bin` | 3 |
| `ensembles/pois/cable-car-forecourt` | 2 |
| `ensembles/pois/village-fountain-square` | 2 |
| `ensembles/pois/shop-pizzeria` | 2 |
| `ensembles/pois/shop-kiosk` | 2 |
| `assets/props/fountain-trough-stone` | 2 |
| `assets/props/fountain-trough` | 2 |
| `assets/props/bike-rack` | 2 |
| `assets/props/phone-booth` | 1 |
| `assets/props/fire-pit` | 1 |
| `assets/props/memorial` | 1 |
| `assets/props/wayside-shrine` | 1 |

</details>

<details><summary>lifts: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/transit/lift/aerial-tramway` | 1 |
| `assets/transit/lift/gondola` | 1 |

</details>

<details><summary>bridges: 4 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 11 |
| `assets/structures/suspension-footbridge` | 7 |
| `assets/structures/steel-truss-bridge` | 1 |
| `assets/structures/stone-arch-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 119 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 1 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 10 |
| rules/junctions.yaml → `assets/structures/t-junction` | 86 |
| rules/ground.yaml → `surfaces/ground/meadow` | 6 |
| rules/pois.yaml → `assets/props/none` | 181 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 413 |
| buildings: register entry without a 3D shell | 108 |
| lines: no rule table for barrier=avalanche_protection | 37 |
| rail: tunnel or culvert (not drawn) | 20 |
| roads: stub shorter than the junction it leaves | 17 |
| lines: no rule table for barrier=fence | 8 |
| roads: inside a building (drive-in or passage) | 5 |
| roads: tunnel or culvert (not drawn) | 5 |
| waterways: tunnel or culvert (not drawn) | 3 |
| lines: no rule table for barrier=retaining_wall | 3 |
| buildings: no usable footprint | 2 |
| lines: no rule table for barrier=wall | 2 |
| roads: inside the merged junction j:262354171:109597768 | 2 |
| junctions: merged into junction j:262354171:109597768 | 2 |
| roads: inside the merged junction j:262432726:109736212 | 2 |
| junctions: merged into junction j:262432726:109736212 | 2 |
| lines: no rule table for power=line | 1 |
| lines: no rule table for power=substation | 1 |
| lines: no rule table for power=generator | 1 |
| waterways: inside a water area (its flow reference) | 1 |
| lifts: aerialway=funicular is neither a ropeway nor a conveyor (not drawn) | 1 |
| roads: inside the merged junction j:262345386:109601226 | 1 |
| junctions: merged into junction j:262345386:109601226 | 1 |
| junctions: fewer than two drawn arms | 1 |
| roads: inside the merged junction j:262367255:109646404 | 1 |
| junctions: merged into junction j:262367255:109646404 | 1 |
| roads: inside the merged junction j:262372615:109624774 | 1 |
| junctions: merged into junction j:262372615:109624774 | 1 |
| roads: inside the merged junction j:262389780:109679090 | 1 |
| junctions: merged into junction j:262389780:109679090 | 1 |
| roads: inside the merged junction j:262390458:109647105 | 1 |
| junctions: merged into junction j:262390458:109647105 | 1 |
| roads: inside the merged junction j:262391805:109684684 | 1 |
| junctions: merged into junction j:262391805:109684684 | 1 |
| roads: inside the merged junction j:262401140:109671668 | 1 |
| junctions: merged into junction j:262401140:109671668 | 1 |
| roads: inside the merged junction j:262407176:109692309 | 1 |
| junctions: merged into junction j:262407176:109692309 | 1 |
| roads: inside the merged junction j:262407232:109715165 | 1 |
| junctions: merged into junction j:262407232:109715165 | 1 |
| roads: inside the merged junction j:262419055:109649737 | 1 |
| junctions: merged into junction j:262419055:109649737 | 1 |
| roads: inside the merged junction j:262427232:109703909 | 1 |
| junctions: merged into junction j:262427232:109703909 | 1 |
| roads: inside the merged junction j:262444136:109700921 | 1 |
| junctions: merged into junction j:262444136:109700921 | 1 |

### Zürich old town ZH (`zurich`, region `zurich-city`)

1000 m square · 7346 placements · 2093 unplaced · pipeline 48.6 s + rules 0.6 s · built 2026-12-28 17:49

Ground without a polygon: `surfaces/ground/meadow`

**Placements per domain**

| domain | count |
|---|---:|
| points | 2328 |
| roads | 2249 |
| buildings | 1355 |
| trees | 672 |
| junctions | 303 |
| ground | 224 |
| rail | 143 |
| hedges | 39 |
| bridges | 29 |
| water | 3 |
| vegetation-area | 1 |

<details><summary>buildings: 43 types</summary>

| catalogue id | count |
|---|---:|
| `assets/buildings/oldtown/old-town-row-house` | 627 |
| `assets/buildings/public/village-inn` | 113 |
| `assets/buildings/city/office-old` | 90 |
| `assets/buildings/city/grunderzeit-block` | 84 |
| `assets/buildings/city/commercial-street-block` | 81 |
| `assets/buildings/industry/brick-factory` | 42 |
| `assets/buildings/city/apartment-block-1950-1980` | 41 |
| `assets/buildings/industry/garden-house` | 33 |
| `assets/buildings/city/glass-office` | 27 |
| `assets/buildings/public/grand-hotel` | 25 |
| `assets/buildings/generic/canopy` | 24 |
| `assets/buildings/generic/fallback` | 22 |
| `assets/buildings/public/school-historic` | 17 |
| `assets/buildings/industry/carport` | 15 |
| `assets/buildings/public/village-church` | 13 |
| `assets/buildings/public/town-hall` | 9 |
| `assets/buildings/public/museum` | 9 |
| `assets/buildings/city/supermarket` | 8 |
| `assets/buildings/city/detached-house-1930-1970` | 6 |
| `assets/buildings/city/modern-apartments` | 5 |
| `assets/buildings/public/modern-hotel` | 5 |
| `assets/buildings/public/post-office` | 5 |
| `assets/buildings/industry/parking-garage` | 5 |
| `assets/buildings/city/estate-high-rise` | 5 |
| `assets/buildings/public/railway-station` | 5 |
| `assets/buildings/industry/garage` | 4 |
| `assets/buildings/industry/tool-shed` | 4 |
| `assets/buildings/public/school-modern` | 4 |
| `assets/buildings/agriculture/machine-shed` | 3 |
| `assets/buildings/agriculture/timber-barn` | 3 |
| `assets/buildings/public/hospital` | 3 |
| `assets/buildings/city/shopping-centre` | 2 |
| `assets/buildings/city/villa` | 2 |
| `assets/buildings/city/terraced-houses` | 2 |
| `assets/buildings/industry/industrial-hall` | 2 |
| `assets/buildings/public/sports-hall` | 2 |
| `assets/buildings/public/station-town` | 2 |
| `assets/buildings/public/lookout-tower` | 1 |
| `assets/buildings/public/village-chapel` | 1 |
| `assets/buildings/industry/vehicle-workshop` | 1 |
| `assets/buildings/industry/substation` | 1 |
| `assets/buildings/public/church-catholic` | 1 |
| `assets/buildings/public/station-city` | 1 |

</details>

<details><summary>trees: 6 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/tree/norway-spruce` | 464 |
| `assets/vegetation/tree/beech` | 151 |
| `assets/vegetation/tree/lime` | 40 |
| `assets/vegetation/tree/generic-broadleaf` | 13 |
| `assets/vegetation/tree/blue-spruce` | 2 |
| `assets/vegetation/tree/oak` | 2 |

</details>

<details><summary>roads: 16 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/road/footway` | 689 |
| `profiles/road/sidewalk` | 569 |
| `profiles/road/steps-path` | 205 |
| `profiles/road/tertiary-road` | 152 |
| `profiles/road/residential-street` | 145 |
| `profiles/road/old-town-lane` | 125 |
| `profiles/road/service-road` | 107 |
| `profiles/road/pedestrian-zone` | 90 |
| `profiles/road/driveway` | 63 |
| `profiles/road/cycleway` | 26 |
| `profiles/road/cycle-lane` | 23 |
| `profiles/road/meeting-zone` | 17 |
| `profiles/road/hiking-trail` | 15 |
| `profiles/road/main-road` | 10 |
| `profiles/road/parking-aisle` | 10 |
| `profiles/road/village-road` | 3 |

</details>

<details><summary>rail: 3 types</summary>

| catalogue id | count |
|---|---:|
| `profiles/rail/street-tram` | 118 |
| `profiles/rail/standard-gauge-electrified` | 19 |
| `profiles/rail/funicular` | 6 |

</details>

<details><summary>water: 2 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/water/river` | 2 |
| `surfaces/water/pond` | 1 |

</details>

<details><summary>ground: 13 types</summary>

| catalogue id | count |
|---|---:|
| `surfaces/ground/parking` | 115 |
| `surfaces/ground/meadow` | 55 |
| `surfaces/ground/urban-square` | 14 |
| `surfaces/ground/park` | 13 |
| `surfaces/ground/garden` | 12 |
| `surfaces/ground/construction` | 5 |
| `surfaces/ground/settlement` | 2 |
| `surfaces/ground/schoolyard` | 2 |
| `surfaces/ground/scrub` | 2 |
| `surfaces/ground/railway-yard` | 1 |
| `surfaces/ground/forest-floor-conifer` | 1 |
| `surfaces/ground/sports-football` | 1 |
| `surfaces/ground/rock` | 1 |

</details>

<details><summary>vegetation-area: 1 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/forest/interior` | 1 |

</details>

<details><summary>hedges: 2 types</summary>

| catalogue id | count |
|---|---:|
| `assets/vegetation/hedge/beech` | 29 |
| `assets/vegetation/hedge/thuja` | 10 |

</details>

<details><summary>points: 42 types</summary>

| catalogue id | count |
|---|---:|
| `ensembles/pois/shop-generic` | 477 |
| `assets/props/bench-park` | 311 |
| `ensembles/pois/shop-clothing` | 278 |
| `assets/props/waste-bin` | 212 |
| `ensembles/pois/shop-restaurant` | 160 |
| `assets/props/hydrant` | 125 |
| `assets/props/bike-rack` | 113 |
| `ensembles/pois/shop-hairdresser` | 91 |
| `ensembles/pois/shop-cafe` | 70 |
| `assets/props/drinking-tap` | 70 |
| `ensembles/pois/shop-bar` | 56 |
| `assets/props/bollard` | 43 |
| `assets/props/street-lamp-old-town` | 38 |
| `assets/props/parking-meter` | 26 |
| `assets/props/street-lamp-modern` | 25 |
| `assets/props/letter-box` | 23 |
| `ensembles/pois/shop-bank` | 21 |
| `assets/props/town-fountain` | 20 |
| `ensembles/pois/shop-grocery` | 18 |
| `ensembles/pois/shop-pharmacy` | 18 |
| `ensembles/pois/shop-kiosk` | 17 |
| `assets/props/memorial` | 16 |
| `ensembles/pois/shop-chocolate` | 15 |
| `ensembles/pois/shop-souvenir` | 14 |
| `ensembles/street/bus-stop-pole` | 12 |
| `ensembles/pois/shop-bakery` | 9 |
| `assets/props/picnic-table` | 6 |
| `assets/props/fountain-trough-stone` | 6 |
| `ensembles/pois/viewpoint` | 5 |
| `assets/props/dog-waste-bin` | 5 |
| `ensembles/street/parking-meter` | 4 |
| `assets/props/information-board` | 4 |
| `ensembles/street/playground` | 3 |
| `ensembles/pois/shop-pizzeria` | 3 |
| `ensembles/pois/shop-bike` | 3 |
| `assets/props/phone-booth` | 3 |
| `ensembles/pois/shop-post-office` | 2 |
| `ensembles/pois/shop-butcher` | 2 |
| `ensembles/pois/shop-cheese` | 1 |
| `assets/props/fountain-trough` | 1 |
| `ensembles/street/school-forecourt` | 1 |
| `assets/props/parcel-box` | 1 |

</details>

<details><summary>bridges: 3 types</summary>

| catalogue id | count |
|---|---:|
| `assets/structures/concrete-beam-bridge` | 18 |
| `assets/structures/stone-arch-bridge` | 10 |
| `assets/structures/steel-truss-bridge` | 1 |

</details>

**Fell to the table default** (the last rule: data missing or unusual)

| table → default | count |
|---|---:|
| rules/buildings.yaml → `assets/buildings/generic/fallback` | 22 |
| rules/road-surface.yaml → `surfaces/road/worn-asphalt` | 34 |
| rules/road-structures.yaml → `assets/structures/concrete-beam-bridge` | 10 |
| rules/junctions.yaml → `assets/structures/t-junction` | 253 |
| rules/ground.yaml → `surfaces/ground/meadow` | 23 |
| rules/pois.yaml → `assets/props/none` | 1060 |

**Unplaced**

| domain: reason | count |
|---|---:|
| points: the rules give nothing to place (assets/props/none) | 1251 |
| roads: tunnel or culvert (not drawn) | 169 |
| lines: no rule table for barrier=wall | 112 |
| lines: no rule table for barrier=retaining_wall | 82 |
| buildings: register entry without a 3D shell | 70 |
| roads: stub shorter than the junction it leaves | 69 |
| rail: tunnel or culvert (not drawn) | 38 |
| lines: no rule table for barrier=fence | 26 |
| roads: inside a building (drive-in or passage) | 13 |
| buildings: no usable footprint | 4 |
| lines: no rule table for barrier=bollard | 4 |
| roads: inside the merged junction j:268306516:124796352 | 4 |
| roads: inside the merged junction j:268379856:124798711 | 4 |
| waterways: inside a water area (its flow reference) | 3 |
| lines: no rule table for barrier=gate | 3 |
| lines: no rule table for power=cable | 3 |
| roads: inside the merged junction j:268287132:124756013 | 3 |
| junctions: merged into junction j:268287132:124756013 | 3 |
| roads: inside the merged junction j:268298741:124784117 | 3 |
| junctions: merged into junction j:268298741:124784117 | 3 |
| junctions: merged into junction j:268306516:124796352 | 3 |
| roads: inside the merged junction j:268319567:124741264 | 3 |
| junctions: merged into junction j:268319567:124741264 | 3 |
| roads: inside the merged junction j:268348835:124792069 | 3 |
| junctions: merged into junction j:268348835:124792069 | 3 |
| junctions: merged into junction j:268379856:124798711 | 3 |
| waterways: tunnel or culvert (not drawn) | 2 |
| roads: inside the merged junction j:268295325:124757328 | 2 |
| junctions: merged into junction j:268295325:124757328 | 2 |
| roads: inside the merged junction j:268301154:124767479 | 2 |
| junctions: merged into junction j:268301154:124767479 | 2 |
| roads: inside the merged junction j:268302969:124790857 | 2 |
| junctions: merged into junction j:268302969:124790857 | 2 |
| roads: inside the merged junction j:268305526:124741925 | 2 |
| junctions: merged into junction j:268305526:124741925 | 2 |
| roads: inside the merged junction j:268308379:124797359 | 2 |
| junctions: merged into junction j:268308379:124797359 | 2 |
| roads: inside the merged junction j:268313404:124771686 | 2 |
| junctions: merged into junction j:268313404:124771686 | 2 |
| roads: inside the merged junction j:268317800:124737181 | 2 |
| junctions: merged into junction j:268317800:124737181 | 2 |
| roads: inside the merged junction j:268324439:124739918 | 2 |
| junctions: merged into junction j:268324439:124739918 | 2 |
| roads: inside the merged junction j:268326433:124722954 | 2 |
| junctions: merged into junction j:268326433:124722954 | 2 |
| roads: inside the merged junction j:268328133:124735832 | 2 |
| junctions: merged into junction j:268328133:124735832 | 2 |
| roads: inside the merged junction j:268329254:124766481 | 2 |
| junctions: merged into junction j:268329254:124766481 | 2 |
| roads: inside the merged junction j:268331597:124792431 | 2 |
| junctions: merged into junction j:268331597:124792431 | 2 |
| roads: inside the merged junction j:268334912:124793620 | 2 |
| junctions: merged into junction j:268334912:124793620 | 2 |
| roads: inside the merged junction j:268339738:124736011 | 2 |
| junctions: merged into junction j:268339738:124736011 | 2 |
| roads: inside the merged junction j:268342625:124792063 | 2 |
| junctions: merged into junction j:268342625:124792063 | 2 |
| roads: inside the merged junction j:268344131:124786492 | 2 |
| junctions: merged into junction j:268344131:124786492 | 2 |
| roads: inside the merged junction j:268346322:124751877 | 2 |
| junctions: merged into junction j:268346322:124751877 | 2 |
| roads: inside the merged junction j:268347923:124733305 | 2 |
| junctions: merged into junction j:268347923:124733305 | 2 |
| junctions: fewer than two drawn arms | 2 |
| roads: inside the merged junction j:268352405:124789953 | 2 |
| junctions: merged into junction j:268352405:124789953 | 2 |
| roads: inside the merged junction j:268354410:124758016 | 2 |
| junctions: merged into junction j:268354410:124758016 | 2 |
| roads: inside the merged junction j:268364937:124759398 | 2 |
| junctions: merged into junction j:268364937:124759398 | 2 |
| roads: inside the merged junction j:268372533:124750426 | 2 |
| junctions: merged into junction j:268372533:124750426 | 2 |
| roads: shorter than its junction trims | 2 |
| lines: no rule table for power=substation | 1 |
| lines: no rule table for barrier=handrail | 1 |
| roads: inside the merged junction j:268285501:124782468 | 1 |
| junctions: merged into junction j:268285501:124782468 | 1 |
| roads: inside the merged junction j:268285949:124764250 | 1 |
| junctions: merged into junction j:268285949:124764250 | 1 |
| roads: inside the merged junction j:268291369:124788781 | 1 |
| junctions: merged into junction j:268291369:124788781 | 1 |
| roads: inside the merged junction j:268293714:124724837 | 1 |
| junctions: merged into junction j:268293714:124724837 | 1 |
| roads: inside the merged junction j:268293813:124750055 | 1 |
| junctions: merged into junction j:268293813:124750055 | 1 |
| roads: inside the merged junction j:268293987:124779165 | 1 |
| junctions: merged into junction j:268293987:124779165 | 1 |
| roads: inside the merged junction j:268296170:124737196 | 1 |
| junctions: merged into junction j:268296170:124737196 | 1 |
| roads: inside the merged junction j:268296210:124778326 | 1 |
| junctions: merged into junction j:268296210:124778326 | 1 |
| roads: inside the merged junction j:268297620:124744322 | 1 |
| junctions: merged into junction j:268297620:124744322 | 1 |
| roads: inside the merged junction j:268298025:124796193 | 1 |
| junctions: merged into junction j:268298025:124796193 | 1 |
| roads: inside the merged junction j:268303242:124785188 | 1 |
| junctions: merged into junction j:268303242:124785188 | 1 |
| roads: inside the merged junction j:268305127:124758853 | 1 |
| junctions: merged into junction j:268305127:124758853 | 1 |
| roads: inside the merged junction j:268309119:124727992 | 1 |
| junctions: merged into junction j:268309119:124727992 | 1 |
| roads: inside the merged junction j:268309979:124772815 | 1 |
| junctions: merged into junction j:268309979:124772815 | 1 |
| roads: inside the merged junction j:268311510:124719242 | 1 |
| junctions: merged into junction j:268311510:124719242 | 1 |
| roads: inside the merged junction j:268315012:124738138 | 1 |
| junctions: merged into junction j:268315012:124738138 | 1 |
| roads: inside the merged junction j:268317086:124792995 | 1 |
| junctions: merged into junction j:268317086:124792995 | 1 |
| roads: inside the merged junction j:268319694:124738382 | 1 |
| junctions: merged into junction j:268319694:124738382 | 1 |
| roads: inside the merged junction j:268320516:124760166 | 1 |
| junctions: merged into junction j:268320516:124760166 | 1 |
| roads: inside the merged junction j:268321435:124765397 | 1 |
| junctions: merged into junction j:268321435:124765397 | 1 |
| roads: inside the merged junction j:268322533:124808930 | 1 |
| junctions: merged into junction j:268322533:124808930 | 1 |
| roads: inside the merged junction j:268323377:124753333 | 1 |
| junctions: merged into junction j:268323377:124753333 | 1 |
| roads: inside the merged junction j:268323579:124775741 | 1 |
| junctions: merged into junction j:268323579:124775741 | 1 |
| roads: inside the merged junction j:268323579:124793774 | 1 |
| junctions: merged into junction j:268323579:124793774 | 1 |
| roads: inside the merged junction j:268323996:124741602 | 1 |
| junctions: merged into junction j:268323996:124741602 | 1 |
| roads: inside the merged junction j:268324179:124784064 | 1 |
| junctions: merged into junction j:268324179:124784064 | 1 |
| roads: inside the merged junction j:268325036:124809281 | 1 |
| junctions: merged into junction j:268325036:124809281 | 1 |
| roads: inside the merged junction j:268328576:124761702 | 1 |
| junctions: merged into junction j:268328576:124761702 | 1 |
| roads: inside the merged junction j:268328796:124725340 | 1 |
| junctions: merged into junction j:268328796:124725340 | 1 |
| roads: inside the merged junction j:268332366:124779216 | 1 |
| junctions: merged into junction j:268332366:124779216 | 1 |
| roads: inside the merged junction j:268339090:124748427 | 1 |
| junctions: merged into junction j:268339090:124748427 | 1 |
| roads: inside the merged junction j:268339093:124751081 | 1 |
| junctions: merged into junction j:268339093:124751081 | 1 |
| roads: inside the merged junction j:268339186:124743532 | 1 |
| junctions: merged into junction j:268339186:124743532 | 1 |
| roads: inside the merged junction j:268340584:124729100 | 1 |
| junctions: merged into junction j:268340584:124729100 | 1 |
| roads: inside the merged junction j:268341351:124724168 | 1 |
| junctions: merged into junction j:268341351:124724168 | 1 |
| roads: inside the merged junction j:268341491:124743542 | 1 |
| junctions: merged into junction j:268341491:124743542 | 1 |
| roads: inside the merged junction j:268344405:124782911 | 1 |
| junctions: merged into junction j:268344405:124782911 | 1 |
| roads: inside the merged junction j:268345098:124712153 | 1 |
| junctions: merged into junction j:268345098:124712153 | 1 |
| roads: inside the merged junction j:268346121:124754272 | 1 |
| junctions: merged into junction j:268346121:124754272 | 1 |
| roads: inside the merged junction j:268346141:124760518 | 1 |
| junctions: merged into junction j:268346141:124760518 | 1 |
| roads: inside the merged junction j:268346681:124769669 | 1 |
| junctions: merged into junction j:268346681:124769669 | 1 |
| roads: inside the merged junction j:268348233:124794382 | 1 |
| junctions: merged into junction j:268348233:124794382 | 1 |
| roads: inside the merged junction j:268349134:124711013 | 1 |
| junctions: merged into junction j:268349134:124711013 | 1 |
| roads: inside the merged junction j:268350689:124710510 | 1 |
| junctions: merged into junction j:268350689:124710510 | 1 |
| roads: inside the merged junction j:268352054:124722208 | 1 |
| junctions: merged into junction j:268352054:124722208 | 1 |
| roads: inside the merged junction j:268356090:124754888 | 1 |
| junctions: merged into junction j:268356090:124754888 | 1 |
| roads: inside the merged junction j:268357808:124739662 | 1 |
| junctions: merged into junction j:268357808:124739662 | 1 |
| roads: inside the merged junction j:268359409:124713131 | 1 |
| junctions: merged into junction j:268359409:124713131 | 1 |
| roads: inside the merged junction j:268361476:124803684 | 1 |
| junctions: merged into junction j:268361476:124803684 | 1 |
| roads: inside the merged junction j:268363166:124733456 | 1 |
| junctions: merged into junction j:268363166:124733456 | 1 |
| roads: inside the merged junction j:268364158:124722630 | 1 |
| junctions: merged into junction j:268364158:124722630 | 1 |
| roads: inside the merged junction j:268370437:124727760 | 1 |
| junctions: merged into junction j:268370437:124727760 | 1 |
| roads: inside the merged junction j:268375026:124744311 | 1 |
| junctions: merged into junction j:268375026:124744311 | 1 |
| roads: inside the merged junction j:268375544:124732720 | 1 |
| junctions: merged into junction j:268375544:124732720 | 1 |
| roads: inside the merged junction j:268378702:124805585 | 1 |
| junctions: merged into junction j:268378702:124805585 | 1 |
| roads: inside the merged junction j:268382382:124793543 | 1 |
| junctions: merged into junction j:268382382:124793543 | 1 |

<!-- report:end -->
