# openHomeCycling: world design specification

For the game design agent. This document says what to design, under which hard rules, and in
which form to deliver it, so that a script can apply the design to all of Switzerland.

---

## 1. The game in short

An open-source indoor cycling game. Players ride their home trainer for 30 minutes to 3 hours and
see their rider in 3D, camera about 6 m behind and 2.5 m above, on any real road in Switzerland.
The world is generated automatically from open data: no place is hand-built. It runs in the
browser (three.js) on ordinary laptops and tablets.

**Your job is to design rules, not places.** Every house, tree, road and meadow in the country
will be drawn by applying your rules to data. If a rule needs a human to place or model
something for a specific location, it doesn't scale and is out of scope.

---

## 2. What the data gives you

Design only with these inputs. Anything else is unknown.

| Element | Inputs available per object |
|---|---|
| **Terrain** | Height (2 m grid), slope, aspect, altitude; land cover class (see §5.B); aerial photo colour and brightness (0.1–0.4 m) |
| **Buildings** | Real 3D shape: footprint, walls, roof faces, height, eave height, roof pitch, flat or pitched. Register: use (house, farm, hotel, church, industrial, garage…), construction year or period, floors, dwellings. Location: canton, municipality, altitude. Measured from the air: roof colour and a rough roof material (tiles, stone slabs, metal, flat, copper) |
| **Trees** | Position, height, conifer or broadleaf, crown colour from the air; forest areas with conifer/broadleaf share |
| **Roads and paths** | Class (motorway … footpath), width, lanes, surface (asphalt, gravel, fine gravel, compacted, paving stones, cobbles, concrete, grass…, sometimes guessed), bridge, tunnel, one-way. Railways, rivers, streams, lakes |
| **Points** | Benches, fountains, street lamps, bus stops, wayside crosses, drinking water, viewpoints, barriers (fences, walls, hedges, guard rails) |
| **Everything** | A stable random seed per object, for variation that stays the same on every ride |

Data can be missing (a building without register data, a road without surface). **Every rule
needs a default.**

---

## 3. Hard requirements

1. **Rule-based and deterministic.** Every visual decision is a function of the inputs in §2
   plus the object's seed. Same data, same look, on every device.
2. **Real geometry stays, and may be enriched by rules.** Building footprints and heights,
   terrain and road lines come from the data and are not moved. Rules may **add** geometry to
   them: roof overhangs and eaves, window and door recesses, sills, cornices, plinths, and
   attached kit parts (shutters, balconies, chimneys, snow guards, fences).
3. **Three viewing distances.** Every element is specified for near (< 30 m), middle (30–300 m)
   and far (> 300 m). Fine patterns must turn into flat colour before they are smaller than a few
   pixels, so nothing flickers in motion.
4. **Performance budget.** 60 fps at 1080p on a mid-range laptop. What counts is the whole
   frame, not single objects:
   - **Per frame:** about 2–3 million triangles including the shadow pass, a few hundred draw
     calls. (Today's Bergün scene: about 20k triangles of buildings, 100k of roads, and roughly
     3.5 million of trees in the package, of which the visible part is drawn.)
   - **Every repeated object has a level-of-detail chain**, for example a tree: about 1–2k
     triangles within 30 m, a few hundred to 300 m, an impostor (a flat picture) beyond. Kit
     parts likewise, up to a few thousand triangles at near range. They are shared meshes drawn
     instanced, so the cost is per visible copy, not per design.
   - **No unique texture per building** (there are 3 million). Instead, a **shared material
     library** that every building draws from: tileable textures with colour, normal and
     roughness maps, and **trim sheets** (one texture holding many window, door, shutter and
     ornament designs). Facade layout (where windows go) is computed per building from rules.
   - Extra geometry per window (recess, sill, shutters as thin boxes) is allowed near the rider
     (< 50 m) and must fall back to the flat trim sheet further away.
   - Shared textures in total (materials, trim sheets, impostors, noise) ≤ 64 MB, compressed.
5. **Small per-object data.** A building gets ≤ 8 bytes of style data (kind, seed, a few
   measured values). Palettes, kinds and rules live in one shared catalogue, shipped once.
6. **One country, one style.** The same rules from Geneva to Müstair. Regional character comes
   from rules (for example roof materials in the Engadin), never from hand-made exceptions.
7. **Comfortable for hours.** No high-contrast flicker, no extreme saturation, no camera shake,
   a stable horizon, calm skies. It should be relaxing to watch at 25 km/h for two hours.
8. **Recognisable.** A local must recognise their own village: real shapes, measured roof
   colours, the right regional building types and the right trees.
9. **Readable.** Road vs path vs gravel track must be clear at a glance, also for colour-blind
   players.
10. **Own identity, legally clean.** No copying of existing games, films, brands, logos or
    artists' styles. No real trademarks on signs, vehicles or shops.

---

## 4. What suits this game, and what doesn't

| Good fit | Bad fit |
|---|---|
| Palettes and colour rules | Detailed or sculpted 3D models of single buildings |
| A shared material library: tileable textures with normal and roughness maps (plaster, wood, stone, tiles, asphalt, gravel, grass…), and trim sheets for windows, doors, shutters | Unique photo or hand-painted textures per building or place |
| Procedural patterns and variation (wear, dirt, colour shifts) on top of the materials | Surfaces that are only flat colour: they look like a prototype |
| Geometry added by rule: roof overhangs, recessed windows, sills, cornices | Hand-modelled buildings |
| Parameter ranges per kind (window size, shutter colour, timber from floor 2…) | AI-generated 3D meshes: heavy, inconsistent, hard to control |
| A small kit of low-poly parts, reused everywhere | Anything that needs manual placement |
| Light, sky, haze and fog settings | Effects that depend on a specific camera or place |
| Decision tables: data → kind → parameters | Unique "hero" art for one town (later, separately: see §8) |

AI image models are useful for **concept art** (what a kind should look like) and as a starting
point for **tileable material textures and trim sheets**, cleaned up to tile seamlessly. The
deliverable is rules, numbers and that shared library, which a script can apply everywhere.

---

## 4b. Why it looks unfinished today

The current Bergün view (screenshots in `docs/`) is a first draft. Its weaknesses, which your
design must solve:

- **Surfaces are flat colour.** Plaster, wood, roofs, roads and meadows have no material: no
  texture, no normal map, no roughness. Everything looks like painted cardboard.
- **Houses are boxes.** No roof overhang, no eaves, windows painted flush onto the wall, no
  sills, no depth. Real Swiss houses get their character from deep window recesses, wide
  overhangs, wooden balconies and the shadows these cast.
- **Lighting is simple.** Diffuse light only: no ambient occlusion, no reflections, every
  material equally dull. Corners and the ground under eaves don't darken.
- **The ground is a blurry photo** with a tint, soft and smeared at close range.
- **Trees are basic cones and balls**, with the same shape at every distance.

---

## 5. What needs to be designed

Ordered by how much of the screen each element fills from the rider camera. Road, ground and
sky make up most of the picture, so they come first.

### A. Global look

- **Art direction:** a name, the idea, the mood, 5 key rules.
- **Master palette:** 40–60 named colours (sRGB hex), grouped: ground, vegetation, walls, roofs,
  wood, stone, metal, road, water, sky, accents.
- **Shading:** smooth, banded or flat; outlines yes or no; how hard shadows are.
- **Light:** sun height, direction and colour; sky and ambient colour; one fixed summer afternoon
  first (time of day and seasons later).
- **Atmosphere:** haze by distance, which matters a lot in the mountains; fog colour and range;
  how distant mountains look.
- **Sky:** gradient and clouds.
- **Materials and shading model:** physically based materials (colour, roughness, normal map)
  or a deliberate stylised alternative; ambient occlusion (contact shadows in corners, under
  eaves, around windows); an environment light for the sky's reflection.
- **Post-processing:** tone mapping, saturation, contrast.

### B. Ground and water

For each class: a ground material from the library (with its scale, so it looks right at the
rider's feet), a colour range from the palette, a large-scale variation rule, how much aerial
brightness may modulate it (0 = pure style, 1 = photo), and how it blends into its neighbours.

- **Classes:** meadow, pasture, alpine meadow, field, vineyard, orchard, garden, park, sports
  ground, forest floor, scrub, rock, scree, glacier/snow, wetland, sand/gravel, urban ground
  (squares, courtyards, parking).
- **Terrain rules:** steepness (steep → rock shows through), altitude (greens change above the
  tree line), aspect (sunny vs shady slopes).
- **Close-range detail near the road:** grass tufts, flowers, stones, density by class.
- **Water:** lakes, rivers, streams, shorelines and banks, motion.
- **Far terrain** (beyond 3 km): a simplified version of the same rules.

### C. Roads, paths and rail

- **Cross-sections per road class:** lanes, markings, shoulder, kerb, pavement, verge, ditch.
- **Surfaces**, each a material from the library with near and far looks: asphalt, worn asphalt, concrete, gravel, fine
  gravel, compacted, farm track with grass strip, paving stones, cobbles, wood.
- **Markings:** in the Swiss manner (white lines, yellow crosswalks), without real signs.
- **Bridges:** deck, railing, piers. **Tunnels:** portals.
- **Rail:** track, sleepers, overhead line masts.
- **Roadside:** guard rails, delineator posts, snow poles on passes, walls, fence types, hedges.

### D. Vegetation

- **Tree kit:**
  - conifers: spruce, fir, larch, pine/Arolla;
  - broadleaf: generic, birch, poplar, orchard tree;
  - shrubs and hedges.
- **For each:** shape at three distances, colour from the palette, and how much of the
  measured crown colour may come through.
- **Forest:** edge vs interior, and what the canopy looks like from far away.
- **Assignment rules:** which species from conifer/broadleaf, altitude and region (for example
  larch and Arolla high in the Engadin).

### E. Buildings

The biggest design task.

1. **Type tree:** Region → Use → Era, ending in about **40 kinds**. Regions to cover:
   - Engadin / Grisons;
   - Valais (dark larch timber, stone roofs);
   - Bernese Oberland / Central Switzerland (chalets);
   - Ticino (stone houses, granite slab roofs, loggias);
   - Jura (wide farmhouses);
   - Plateau farms (large farmhouses with hip roofs);
   - Old towns (painted facades, arcades);
   - Cities (19th-century blocks, modern).
2. **Assignment table:** register data, region and shape → kind, with defaults when data is missing.
3. **Per kind, parameter ranges** (each referring to materials and trim-sheet designs from the
   library):
   - walls: palette, plaster, timber or stone, where timber starts, corner stones, plinth;
   - windows: shape, size, rows and spacing, painted surround, sgraffito or frieze bands;
   - shutters: type (swing, roller, none), colours, slats;
   - door: type, colour, position (street side);
   - ground floor: shop windows in town centres, arcades in old towns;
   - roof: material, how much measured colour vs kind colour, snow guards, chimneys;
   - attached kit parts: balconies, loggias, external stairs.
4. **Geometry rules:** roof overhang by kind and region (wide on chalets and Jura farmhouses,
   short on Engadin houses), eaves and fascia boards, window recess depth (deep in old stone
   houses), sills, cornices and string courses, plinth projection, and when they are simplified
   with distance.
5. **Special kinds:** church, chapel, hotel around 1900, station, school, barn, hay barn,
   Maiensäss hut, shed/garage, industrial hall, apartment block, modern house.

### F. Props kit

A low-poly kit, placed by the data, each part with 2–3 variants:
- bench, fountain (Brunnen), street lamp, bus stop, wayside cross;
- hiking signpost (generic yellow, no text) and pass-summit marker;
- hydrant, bin, mailbox, power poles, hay bales;
- grazing cows in pastures.

### G. Rider and bike

Proportions and bike style only, so they fit the world. The choosable characters are a separate
task (see §8).

---

## 6. What to deliver

1. **`style-guide.md`:** the one-page art bible (§5.A) with the key rules.
2. **`palette.json`:** the named colours.
3. **`catalogue.json`:** ground classes, road profiles and surfaces, tree kinds, building kinds
   and props, each with parameter ranges and the rules that assign them from the §2 inputs.
   Example of one building kind:

   ```json
   {
     "id": "engadin-house",
     "match": { "region": ["engadin", "albula"], "use": ["house", "farmhouse"], "builtBefore": 1919 },
     "walls": { "palette": ["chalk", "ochre-light", "grey-warm"], "material": "plaster", "plinth": "stone" },
     "windows": { "width": [0.5, 0.7], "spacingM": [2.2, 3.0], "deepSet": true, "surround": "painted-band" },
     "shutters": { "type": "swing", "colours": ["green-dark", "red-ox", "grey-blue"], "slats": 3 },
     "frieze": { "type": "sgraffito-band", "chance": 0.4 },
     "door": { "type": "arched-barn", "colour": ["wood-dark"] },
     "roof": { "measuredWeight": 0.75, "default": "stone-slab-grey" }
   }
   ```

4. **Concept images:** one sheet per category (ground, roads, trees, building kinds, props), and
   the 4 Bergün scenes from `PROMPT.md`. To prove the rules work nationwide, add one scene each
   in an old town (for example Bern's arcades), on a lakeshore with vineyards (Lavaux), in a
   Ticino village and in Jura farmland.
5. **Material library:** every material (plaster types, timber, stone, roof tiles, stone slabs,
   sheet metal, asphalt, gravel, cobbles, grass, rock…) with its texture size, colour, normal
   and roughness maps, scale in metres, and how it varies (wear, dirt, colour shift). Plus the
   trim sheets: which window, door, shutter and ornament designs they hold, per region.
6. **Kit list:** every part (trees, props, attached building parts) with a sketch and its levels of detail with triangle estimates.

---

## 7. Order of work

1. Art direction and global look (§5.A). The user chooses.
2. Ground, roads and sky (§5.B, §5.C): most of the screen.
3. Building kinds (§5.E): Bergün's 10 current kinds first, then the 40.
4. Vegetation (§5.D), then props (§5.F).
5. Review in the engine at fixed spots in Bergün. The engine screenshots decide, not the concept
   art.

---

## 8. Out of scope for now

- About 1,000 landmark buildings (churches, castles, famous hotels) with individual treatment.
- Choosable rider characters.
- Night, seasons and weather.
- The game interface (HUD, menus).

They will use the same palette and rules later, so keep them in mind but don't design them yet.
