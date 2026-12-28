# openHomeCycling: every type to design

All types that can appear in the world, grouped. Each is placed by data or by rule; none by hand.
Source tags: **[TLM]** swissTLM3D, **[B3D]** swissBUILDINGS3D, **[GWR]** building register,
**[OSM]** OpenStreetMap, **[GTFS]** timetable, **[DEM]** elevation, **[AIR]** aerial photo,
**[rule]** placed by our rules (no direct data).

Priority: **P1** needed for a convincing first version · **P2** soon · **P3** later.

---

## 1. Sky, light and atmosphere

| Type | Prio |
|---|---|
| Sky gradient (clear summer afternoon) | P1 |
| Clouds: fair-weather cumulus, high cirrus, overcast layer | P1 / P3 |
| Sun, sun light colour, ambient light | P1 |
| Haze by distance, valley haze, layered mountain silhouettes | P1 |
| Far terrain beyond 3 km | P1 |
| Snow on peaks above the snow line [DEM] | P2 |
| Low cloud / fog in valleys | P3 |
| Time of day, seasons, rain, snow, night | P3 |

---

## 2. Ground cover [TLM, OSM, AIR, DEM]

| Type | Prio |
|---|---|
| Meadow (mown, lowland) | P1 |
| Pasture (grazed, with cow paths) | P1 |
| Alpine meadow (above ~1800 m) | P1 |
| Alpine pasture with stones and shrubs | P1 |
| Forest floor (conifer, broadleaf) | P1 |
| Rock face, rock outcrop on steep slopes | P1 |
| Scree / talus | P1 |
| Glacier, permanent snow | P2 |
| Moraine | P2 |
| Field: wheat/barley, maize, rapeseed, sunflower, potatoes, vegetables, fallow, ploughed | P2 |
| Vineyard (rows, terraces with walls) | P2 |
| Standard orchard (high-trunk fruit trees in grass) | P2 |
| Intensive orchard (low rows, hail nets) | P3 |
| Garden (lawn, beds), allotment gardens | P2 |
| Park, cemetery | P2 |
| Sports ground: football pitch, tennis court, running track | P3 |
| Golf course | P3 |
| Scrub / bushland, green alder thicket, dwarf pine | P2 |
| Wetland, bog, reeds | P2 |
| Gravel / sand areas, gravel pits, quarries | P2 |
| Urban ground: square, courtyard, parking lot, schoolyard | P1 |
| Industrial yard, railway yard | P2 |
| Construction site | P3 |
| Ski piste in summer (cleared strips) | P3 |
| Avalanche paths (cleared strips through forest) | P3 |
| Steep slope rule (rock shows through), sunny vs shady slope rule | P1 |
| Hay windrows, freshly cut grass | P3 |

---

## 3. Water [TLM, OSM]

| Type | Prio |
|---|---|
| Lake (large, with waves) | P1 |
| Small lake, mountain lake, pond | P1 |
| River (wide, braided alpine river with gravel banks) | P1 |
| Stream, mountain torrent | P1 |
| Canal, ditch | P2 |
| Waterfall | P2 |
| Shores: gravel, reed, wall/quay, rock, beach | P2 |
| Dam, weir, river barriers (Geschiebesperre) | P2 |
| Harbour, jetty, boat slip | P3 |
| Boats: moored boats, lake steamer, ferry | P3 |
| Reservoir (Stausee) with exposed banks | P3 |

---

## 4. Vegetation

### Trees [TLM, AIR, rule]
| Type | Prio |
|---|---|
| Norway spruce | P1 |
| Silver fir | P2 |
| European larch | P1 |
| Swiss stone pine (Arve) | P2 |
| Scots pine | P2 |
| Mountain pine, upright and creeping (Legföhre) | P2 |
| Beech | P1 |
| Oak | P2 |
| Sycamore maple | P2 |
| Ash | P3 |
| Lime (village and church trees) | P2 |
| Birch | P2 |
| Poplar (rows along rivers and roads) | P2 |
| Willow (riverside) | P2 |
| Alder (riverside) | P3 |
| Sweet chestnut (Ticino) | P2 |
| Walnut | P3 |
| Fruit trees: apple, pear, cherry (standard orchard) | P2 |
| Plane tree (avenues, squares) | P3 |
| Palm, cypress (Ticino, lakes) | P3 |
| Ornamental conifers, Thuja | P3 |
| Dead tree, snag, stump | P3 |
| Generic conifer and generic broadleaf (fallbacks) | P1 |
| Forest edge vs interior, forest canopy from afar | P1 |
| Young forest / clear-cut | P3 |

### Shrubs and low vegetation
| Type | Prio |
|---|---|
| Field hedge (mixed) | P1 |
| Garden hedge (thuja, beech, laurel) | P2 |
| Hazel, elder, generic bush | P2 |
| Alpine rose, juniper, dwarf shrubs | P2 |
| Green alder | P3 |
| Bramble, nettles at edges | P3 |
| Grass tufts, tall grass at verges | P1 |
| Flowers: meadow flowers, alpine flowers | P2 |
| Ferns (forest), reeds (water) | P3 |
| Stones and boulders | P1 |
| Flower boxes on windows (geraniums) | P2 |

---

## 5. Roads and paths [OSM, TLM]

### Classes
| Type | Prio |
|---|---|
| Motorway, motorway ramp | P2 |
| Main road (trunk / primary) | P1 |
| Secondary, tertiary road | P1 |
| Unclassified / village road | P1 |
| Residential street | P1 |
| Living street / meeting zone | P2 |
| Pedestrian zone, old-town lane | P2 |
| Service road, driveway, parking aisle | P1 |
| Farm track grade 1–5 (paved → two ruts in grass) | P1 |
| Footway, sidewalk | P1 |
| Cycleway, cycle lane | P1 |
| Hiking trail, mountain trail, alpine route | P1 |
| Steps | P2 |
| Bridleway | P3 |
| Pass road with hairpins and stone walls | P1 |
| Roundabout | P2 |

### Surfaces
| Type | Prio |
|---|---|
| Asphalt (new, worn, patched, cracked) | P1 |
| Concrete (slabs, concrete track strips) | P2 |
| Gravel, fine gravel | P1 |
| Compacted / dirt | P1 |
| Grass track, grass strip in the middle | P1 |
| Paving stones (setts) | P2 |
| Cobbles (round river stones) | P2 |
| Natural stone slabs (old towns) | P3 |
| Interlocking pavers | P3 |
| Wood (bridges, boardwalks) | P2 |
| Rock (mountain trails) | P2 |

### Cross-section parts
| Type | Prio |
|---|---|
| Shoulder, verge | P1 |
| Kerb (granite, concrete), sidewalk | P1 |
| Ditch, drainage gutter | P2 |
| Cycle lane (painted, separate) | P2 |
| Bus lane, bus bay | P3 |
| Parking bays (painted, cobbled) | P2 |
| Speed bump, traffic island | P3 |
| Manholes, drains | P3 |

### Markings (Swiss style)
| Type | Prio |
|---|---|
| Centre line dashed, solid, double | P1 |
| Edge lines | P1 |
| Pedestrian crossing (yellow) | P1 |
| Give-way and stop lines | P2 |
| Arrows, cycle symbols, bus lane text (generic) | P3 |
| Parking marks (white, blue zone, yellow) | P3 |

### Junctions and structures
| Type | Prio |
|---|---|
| Junction surfaces | P1 |
| Bridges: concrete beam, stone arch, steel, wooden covered bridge, suspension footbridge, viaduct | P1–P2 |
| Tunnel portals (road and rail) | P1 |
| Avalanche gallery (roof on pillars) | P1 |
| Retaining walls: dry stone, concrete, gabions | P1 |
| Rockfall nets, rockfall dams | P2 |
| Level crossing | P2 |
| Cattle grid | P3 |
| Ford | P3 |

---

## 6. Roadside and barriers [OSM, rule]

| Type | Prio |
|---|---|
| Guard rail (steel), concrete barrier | P1 |
| Stone guard posts, low stone parapets (pass roads) | P1 |
| Delineator posts (white, with reflectors) | P1 |
| Snow poles (orange/black, on passes) | P2 |
| Kilometre / hectometre stones | P3 |
| Fences: wooden (rail, picket), barbed wire, electric pasture fence, mesh, slatted (Engadin) | P1 |
| Walls: dry stone, garden wall, old-town wall | P1 |
| Gates, field gates, barriers | P2 |
| Noise barriers | P3 |
| Snow fences, avalanche barriers on slopes | P3 |

---

## 7. Signs and traffic control [OSM, rule]

| Type | Prio |
|---|---|
| Place-name signs (entry, exit) | P2 |
| Speed limits (30, 50, 60, 80, 100, 120, zones) | P2 |
| Give way, stop, priority road | P2 |
| Pedestrian crossing sign | P2 |
| Direction signs (main, secondary, motorway colours; generic text) | P3 |
| Pass summit sign with altitude | P2 |
| Warning: gradient, hairpins, cattle, falling rocks, ice | P3 |
| Tunnel signs, "lights on" | P3 |
| Hiking signposts (yellow, generic), trail markers (yellow, white-red-white, blue-white) | P2 |
| Cycle route signs (red, generic number) | P2 |
| Traffic lights | P2 |
| Street name signs, house numbers | P3 |
| Info boards, local maps | P3 |

---

## 8. Buildings [B3D, GWR, AIR, rule]

### Traditional rural and village, by region
| Type | Region | Prio |
|---|---|---|
| Engadin house (thick stone walls, sgraffito, deep windows, arched barn door) | Engadin, Val Müstair | P1 |
| Grisons stone house (plain plaster, smaller) | Grisons valleys | P1 |
| Walser house (dark timber on stone base) | Grisons, Valais, Ticino high valleys | P2 |
| Valais timber house (dark larch, stone slab roof) | Valais | P1 |
| Valais granary / Raccard / Stadel (on stone plates) | Valais | P2 |
| Bernese Oberland chalet (wide roof, carved, inscriptions) | Bernese Oberland | P1 |
| Simmental / Saanenland chalet (richly carved, painted) | Simmental, Saanen | P2 |
| Emmental farmhouse (huge hip roof down to the ground) | Emmental, Bernese plateau | P1 |
| Bernese plateau farmhouse with Ründi (arched gable) | Bern, Fribourg | P2 |
| Central Swiss house (steep roof, small roofs over windows) | Central Switzerland | P1 |
| Appenzell house (shingled front, window bands) | Appenzell | P2 |
| Toggenburg house (shingled, wooden) | Toggenburg | P3 |
| Half-timbered house (Riegelhaus) | Zurich, Thurgau, Schaffhausen | P1 |
| Jura farmhouse (wide, low, stone, one big roof) | Jura | P1 |
| Vaud / Fribourg stone farmhouse | Vaud, Fribourg | P2 |
| Winegrower house | Lavaux, Valais, Lake Biel | P2 |
| Ticino stone house / rustico (granite, slab roof) | Ticino, Misox | P1 |
| Ticino village house (plaster, loggia, tiled roof) | Ticino | P1 |
| Lake Geneva bourgeois house (shutters, mansard) | Geneva, Vaud | P2 |

### Town and city
| Type | Prio |
|---|---|
| Old-town row house (painted facade, narrow) | P1 |
| Arcade house (Bern, Thun, Burgdorf) | P2 |
| Bay-window house (Erker, Schaffhausen, St. Gallen) | P3 |
| 19th-century city block (Gründerzeit) | P1 |
| Villa 1880–1930 | P2 |
| Heimatstil / Art Nouveau house | P3 |
| Single-family house 1930–1970 | P1 |
| Single-family house 1970–2000 | P1 |
| Modern single-family house (cube, flat roof) | P1 |
| Terraced / row houses | P2 |
| Apartment block 1950–1980 | P1 |
| High-rise, housing estate | P2 |
| Modern apartment building (after 2000) | P1 |
| Modern holiday flats in chalet style (resorts) | P2 |
| Commercial building with shops on the ground floor | P1 |
| Office building (old, glass) | P2 |
| Shopping centre, supermarket | P2 |

### Agriculture and alps
| Type | Prio |
|---|---|
| Farmhouse with attached barn | P1 |
| Barn / stable (wooden, stone base) | P1 |
| Hay barn, field barn (Heustadel) | P1 |
| Maiensäss hut | P1 |
| Alp hut, alp dairy | P1 |
| Granary (Spycher) | P2 |
| Modern stable, loose housing | P2 |
| Silo (tower, bunker) | P2 |
| Greenhouse, plastic tunnels | P2 |
| Cheese dairy (village) | P3 |
| Farm sheds, machine shed | P2 |

### Public and special
| Type | Prio |
|---|---|
| Church: Reformed (plain), Catholic, Baroque, modern | P1 |
| Church tower types: pointed spire, onion dome, saddle roof, Ticino campanile | P1 |
| Chapel, wayside chapel | P1 |
| Monastery | P3 |
| Belle Époque grand hotel | P1 |
| Village hotel, inn (Gasthaus) | P1 |
| Modern hotel | P2 |
| Mountain hut (SAC-type), pass hospice | P2 |
| Station: small rural, medium town, large city | P1 |
| Station building of mountain railways | P2 |
| Post office | P3 |
| Town hall | P2 |
| School (old with bell tower, modern) | P2 |
| Sports hall, swimming pool, ice rink | P3 |
| Hospital | P3 |
| Fire station | P3 |
| Cemetery chapel | P3 |
| Castle, castle ruin, fortified tower | P3 (landmark) |
| Museum | P3 |
| Lookout tower | P3 |

### Industry, infrastructure and small buildings
| Type | Prio |
|---|---|
| Industrial hall (sheet metal) | P1 |
| Old factory (brick, saw-tooth roof) | P2 |
| Warehouse, logistics | P2 |
| Workshop, garage business | P2 |
| Petrol station (canopy, generic) | P2 |
| Power station, substation | P2 |
| Water reservoir (buried, with door) | P3 |
| Sawmill | P3 |
| Car park building | P3 |
| Military bunker, fortress gate disguised as rock or chalet | P3 |
| Garage, carport | P1 |
| Shed, garden house | P1 |
| Boathouse | P3 |
| Cable car stations (valley, mountain) | P2 |
| Generic fallback building | P1 |

### Building parts (kit)
| Type | Prio |
|---|---|
| Roofs: gable, hip, half-hip, mansard, flat, shed, saddle with Klebdach, arched | P1 |
| Roof covers: clay tiles (plain, beaver tail), stone slabs, slate, wooden shingles, sheet metal, copper, Eternit, flat with gravel, green roof, solar panels | P1 |
| Roof overhangs, eaves, fascia boards, verge boards | P1 |
| Chimneys, dormers, roof windows, snow guards, roof hatches | P1 |
| Windows: small deep stone, chalet row, sash with shutters, large modern, shop window, round arch, church window | P1 |
| Shutters: swing (painted, chevron), roller, sliding, none | P1 |
| Doors: house, barn (arched, sliding), shop, garage | P1 |
| Balconies: wooden carved, iron, concrete, loggia | P1 |
| Facade decoration: sgraffito, painted bands, frescoes, corner stones, inscriptions, timber framing | P2 |
| Plinth, cornice, string course, sills | P1 |
| External stairs | P2 |
| Arcades | P2 |
| Bay windows (Erker) | P3 |
| Satellite dishes, air conditioners, ventilation | P3 |
| Woodpile against the wall | P2 |
| Flower boxes | P2 |

---

## 9. Rail, trams and lifts [OSM, TLM, GTFS]

| Type | Prio |
|---|---|
| Standard gauge track, narrow gauge track, tram track in street, rack railway | P1 |
| Sleepers, ballast, overhead line masts and wires | P1 |
| Platforms, shelters, station furniture | P2 |
| Level crossing barriers | P2 |
| Rail bridges and viaducts (stone arch, steel) | P1 |
| Rail tunnels, spiral tunnels, galleries | P1 |
| Trains: narrow-gauge railcar + carriages, standard-gauge regional train, intercity, freight | P2 |
| Tram (old, modern) | P2 |
| Rack railway train | P3 |
| Funicular | P3 |
| Cable cars: aerial tramway, gondola, chairlift, T-bar, material ropeway; pylons | P2 |

---

## 10. Utilities and infrastructure [OSM, TLM]

| Type | Prio |
|---|---|
| Power lines: high-voltage pylons, medium-voltage concrete/wood poles, wires | P1 |
| Transformer kiosk | P2 |
| Street lighting cables, telephone poles | P3 |
| Antenna masts, radio towers | P2 |
| Wind turbines | P3 |
| Solar fields (alpine, ground) | P3 |
| Dams (arch, gravity) | P3 |
| Water intakes, penstocks | P3 |
| Avalanche barriers, snow nets | P3 |
| Snow cannons, ski-lift huts | P3 |
| Border crossing, customs building | P3 |
| Recycling station, waste containers | P3 |

---

## 11. Street furniture and props [OSM, rule]

| Type | Prio |
|---|---|
| Bench (wooden, park, with view) | P1 |
| Picnic table, fire pit | P2 |
| Fountains: wooden trough, stone trough, town fountain with column and figure (generic) | P1 |
| Drinking water tap | P3 |
| Street lamps: old town, standard, modern, mountain village | P1 |
| Bus stop: pole, shelter | P1 |
| Letter box, parcel box | P2 |
| Waste bin, dog-waste bin | P2 |
| Bike rack, parked bikes | P2 |
| Bollards | P2 |
| Hydrant | P2 |
| Flags (Swiss, cantonal, municipal, generic), flagpoles | P2 |
| Wayside cross, shrine (Bildstock), memorial | P2 |
| Viewpoint telescope, information board | P3 |
| Phone booth | P3 |
| Playground | P3 |
| Parking meter | P3 |
| Garden furniture, trampoline, parasol | P3 |
| Garden gnome, laundry line | P3 |
| Mailboxes at the road (farms) | P3 |

---

## 12. Agriculture and countryside [rule, OSM]

| Type | Prio |
|---|---|
| Hay bales: round, wrapped white/green/black, square | P2 |
| Hay racks (Heinzen) | P3 |
| Cattle troughs | P2 |
| Feeding racks, salt licks | P3 |
| Manure heap | P3 |
| Tractors, trailers, farm machines (parked) | P3 |
| Beehives | P3 |
| Milk churns | P3 |

---

## 13. Animals [rule]

| Type | Prio |
|---|---|
| Cows (brown, black-and-white, red-and-white), with bells | P1 |
| Goats, sheep | P2 |
| Horses | P3 |
| Chickens | P3 |
| Marmots, ibex, chamois (high up) | P3 |
| Birds (circling raptors, crows) | P3 |

---

## 14. Vehicles and people [GTFS, rule]

| Type | Prio |
|---|---|
| Trains and trams (see §9) | P2 |
| Buses: generic yellow mountain bus, city bus | P2 |
| Parked cars (generic, no brands) | P3 |
| Delivery vans | P3 |
| Lake boats | P3 |
| Pedestrians, hikers, other cyclists | P3 |
| Other riders (multiplayer ghosts) | P3 |

---

## 15. Shops and POIs [OSM]

Shown as ground-floor shop windows with generic signs (no real brands), or as small set pieces.

| Type | Prio |
|---|---|
| Bakery, butcher, cheese shop, chocolate shop | P2 |
| Grocery, village shop, kiosk | P2 |
| Café, restaurant, bar, pizzeria | P2 |
| Bike shop | P2 |
| Pharmacy, bank, post office | P3 |
| Hairdresser, clothing, souvenir shop | P3 |
| Farm shop, honesty stall (self-service at the road) | P2 |
| Viewpoint | P2 |
| Pass summit (sign, hut, flags, parked motorcycles) | P2 |
| Notable fun spots: famous fountains, curiosities, Swiss icons (cheese dairy, chocolate factory, alphorn spot, cow-bell shop) | P3 |
| Landmarks (about 1,000, individual treatment) | P3, out of scope |

---

## 16. Rider and bike

| Type | Prio |
|---|---|
| Rider body, kit, helmet, shoes | P1 |
| Bikes: road, gravel, mountain, city/e-bike | P2 |
| Characters (Waggis, Samichlaus, Tell, …; real people only with consent) | P3 |

---

## Count

About 400 types, of which about 120 are P1. The first version only needs P1. Many share the
same kit parts or material and differ only in parameters.
