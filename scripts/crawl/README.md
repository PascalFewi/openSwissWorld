# Bug crawl

The crawl rides every rideable way of an area in the Explorer and reports the bugs a rider would meet. Each hit comes with an evidence image: the rider's view, with the hit marked in magenta.

The rules are general. No check knows a place, a coordinate or an id.

| File | What it does |
| --- | --- |
| [core.ts](core.ts) | Everything that runs without a browser: which ways are rideable, minimum radii per class, kinks, where the rider samples a way, image blobs, severity and clustering. Tests: [tests/crawl.test.ts](../../tests/crawl.test.ts). |
| [page.ts](page.ts) | The detectors. They run inside the Explorer page (`window.osw`). |
| [crawl.ts](crawl.ts) | The driver. It starts one browser per area, runs the infrastructure passes and the ride, and writes the hits and the images. |
| [report.ts](report.ts) | Writes `report.md` / `report.html` per area and `summary.md` across areas. |

## Running it

You need a dev server that is already running (`npm run dev`, port 4200), `playwright-core`, and Microsoft Edge. Set `OSW_PLAYWRIGHT` to the module path if `playwright-core` is not installed in the repo, and `OSW_BROWSER` to use a different Chromium channel.

```sh
node scripts/crawl/crawl.ts --out <dir> --areas bergun            # one area
node scripts/crawl/crawl.ts --out <dir> --areas all --limit 600   # every area, one after another
```

| Flag | Default | What it does |
| --- | --- | --- |
| `--areas a,b` or `all` | bergun | The areas to crawl. `all` takes the list from `world/areas.json`. |
| `--spacing` | 50 | Metres between samples along a way. |
| `--limit` | 0 (all) | The most samples per area, spread evenly. |
| `--centre x,z --radius r` | | Crawl only the samples near a point. |
| `--highways a,b` | | Crawl only these `highway` classes. |
| `--port`, `--link` | 4200 | The dev server to use. |
| `--no-infra` | | Skip the kink and bridge passes. |
| `--no-ride` | | Skip the ride and run only the kink and bridge passes. |
| `--no-lod`, `--no-image` | | Skip the LOD pass, or the image passes. |
| `--zfight` | off | Run the z-fighting pass. It is off by default; see below. |

**Load.** The crawl uses a headed browser with WebGL on the GPU. That GPU and the memory are shared with the dev server, and running several browsers at once has crashed WSL. Run one crawl at a time. The crawl closes its browser after each area. If WebGL loses its context, the crawl reloads the page and counts the loss in the report.

Never edit `page.ts` or `core.ts` while a crawl runs. Vite's hot reload would reload the crawl page.

Speed: about 1–2.5 s per sample. A full run over all 25 areas with `--limit 600` takes about 3.7 h (the cities take 25–60 min each).

## Classes

| Class | Rule |
| --- | --- |
| terrain-through-road | The terrain lies more than a few cm above the drawn road surface, across the width the rider uses. |
| hole | The sky and background are hidden and the background is painted magenta. A magenta blob where the terrain says there is ground is a hole. Blobs are dropped when they lie near the world's edge or when water lies under them (water mirrors the background). |
| inside-building | The road ahead, or the rider's eye, is inside a building's volume. The chase camera does not count. |
| wall-in-road | A building wall reaches into the drawn width of the road (at the sample: `inputs.widthsM` where the width follows the facades). |
| floating | An object stands clearly above the ground under its footprint (it gets more reach for canopies and mounted parts). |
| buried | More than half of an object's height is under the ground. |
| rope-through-mesh, pole-through-mesh | A lift rope, or a pole or lamp, passes through a building or a structure. |
| lod-pop | The view changes visibly when the rider moves a few metres and the objects change level of detail. |
| sharp-kink | A line turns tighter than the floor radius of its alignment class (`R_floor` in world/alignment-limits.json, the limits the pipeline fits to and audits: tram 14 m, siding 100 m, rail 150 m, motorway 120 m, …) by more than the audit's measuring tolerance (below `R_floor` / 1.25): the heading change over 6 m. |
| pier-in-way | A bridge support stands in the drawn width of a way under the bridge (5 rays across the way). |
| closed-under-bridge | All 5 rays across a way or a river under the deck are blocked: nothing could pass. |
| bridge-part-outside | Parts of a bridge stand more than 3 m beside its deck, or 8 m past its ends. |
| z-fighting | Two frames, with the near plane moved, compared pixel by pixel. **Off by default.** With the logarithmic depth buffer it found none of the coincident surfaces we planted, so it has no recall. Its hits were changes in shadow and light. |

## Precision (hand check)

Full run: 25 areas, up to 600 samples 50 m apart, 3.7 h. Hits are counted after the edge and chase-camera filters. "Sampled" means evidence images checked by eye; a hit counts as real only when the image (or the measurements) shows a bug a rider would notice or that breaks a rule.

| Class | Hits | Sampled | Real | Precision | Use it to drive fixes? |
| --- | ---: | ---: | ---: | ---: | --- |
| pier-in-way | 104 | 7 | 7 | 1.00 | **yes** |
| wall-in-road | 79 | 6 | 6 | 1.00 | **yes** |
| sharp-kink, tracks (rail, tram, metre gauge, funicular) | 1486 | 5 | 4 | 0.80 | **yes**. The geometry is always a real corner of the drawn polyline. Turns under 8° are hard to see at riding distance. |
| inside-building (road ahead or rider's eye) | 42 | 7 | 5 | 0.71 | **yes** |
| closed-under-bridge | 44 | 6 | 4 | 0.67 | **yes** |
| terrain-through-road | 195 | 4 | 2 | 0.50 | yes, with a look at the image (the hits under the camera cannot be seen) |
| sharp-kink, roads | 1330 | 4 | 2 | 0.50 | no. Most are real-world corners (junctions, hairpins, paths that double back). |
| buried | 127 | 8 | 4 | 0.50 | no. Real hits are mostly invisible (the prop is simply missing). Exception: props on bridges, see below. |
| floating | 117 | 7 | 3 | 0.43 | no. Most hits are machine sheds and canopies, out of frame or attached. |
| pole-through-mesh | 36 | 4 | 2 | 0.50 | no (too few hits) |
| rope-through-mesh | 1 | 1 | 0 | 0 | no |
| bridge-part-outside | 64 | 2 | 0 | 0 | no. Beam bridges with wide parts look correct. |
| hole | 460 | 5 | 0 | 0 | not yet. All were water mirroring the magenta background. With the water filter now in `page.ts`, Twann and Alpnachstad give 0 holes in 160 samples, and a terrain tile removed on purpose is still found. Re-measure on the next full run. |
| lod-pop | 3994 | 3 | 3 | 1.00 | real but minor (tree LOD swaps). It costs about 60 % of the ride time; run with `--no-lod` unless you are working on LOD. |
| z-fighting | — | — | — | — | off. It found none of the coincident surfaces we planted. |

The edge filter dropped 1596 holes at the world's edge, and 66 inside-building hits came from the crawl's own chase camera. Both rules are now in `page.ts`.

## Top bugs

Ranked by hits × class precision, trusted classes only. The tag is the step that should fix the group.

| # | Group | Hits | Most in | Step |
| ---: | --- | ---: | --- | --- |
| 1 | Standard-gauge rail drawn as a polyline: a 4–9° corner at every node instead of an arc (radius 40–75 m against a 150 m minimum) | 1006 | wassen 211, lausanne 185, winterthur 140, brig 133 | 3 alignment |
| 2 | Metre-gauge track corners, up to 29° | 327 | brusio 116, wengen 87, filisur, zermatt | 3 alignment |
| 3 | Tram corners of 8–28° (radius under 18 m), visible as angled rails | 147 | basel 60, zurich 53, geneva 25 | 3 alignment |
| 4 | Bridge supports standing in the way under the bridge (rail, footways, roads, motorway) | 104 | bern-wankdorf 29, lausanne 14, bellinzona 13 | 4 bridges |
| 5 | Terrain through the road, mostly on service roads, tracks, paths and cycleways | 195 | bellinzona 31, wengen 19, zurich 15, brusio 14 | 5 ground (paths and footways: 2) |
| 6 | Building walls reaching into residential and service roads | 51 | airolo, brig, lausanne, evolene | buildings |
| 7 | Bridges closed underneath: a stone arch or a viaduct wall over a footway, rail or river, or terrain filling the arch | 44 | lausanne 18, bern-wankdorf 7 | 4 bridges |
| 8 | Roads running inside buildings (old offices in Zurich, timber barns, industrial halls) | 42 | zurich 14, basel 5, trubschachen 4 | buildings |
| 9 | Walls and terrain in pedestrian ways and footways | 42 | zurich 10, zermatt 8, brig 7 | 2 pedestrian ways |
| 10 | Props on bridges placed at the terrain under the deck (flagpoles through the deck, benches and bins sunk) | ~35 | geneva 34 | 4 bridges |

Not ranked, because the class is not trusted yet: floating machine sheds (43) and canopies (17), which belong to buildings; floating trees are rare (6 vegetation); and holes, after the water filter.

### Top three per area

| Area | Trusted classes, hits |
| --- | --- |
| airolo | sharp-kink (track) 84, wall-in-road 12, terrain-through-road 9 |
| alpnachstad | sharp-kink (track) 19, pier-in-way 2, closed-under-bridge 2 |
| appenzell | sharp-kink (track) 24, terrain-through-road 6, closed-under-bridge 2 |
| basel | sharp-kink (track) 60, pier-in-way 8, inside-building 5 |
| bellinzona | terrain-through-road 31, sharp-kink (track) 19, pier-in-way 13 |
| bergun | sharp-kink (track) 19, pier-in-way 5, wall-in-road 5 |
| bern-wankdorf | sharp-kink (track) 84, pier-in-way 29, closed-under-bridge 7 |
| brig | sharp-kink (track) 134, wall-in-road 8, terrain-through-road 10 |
| brusio | sharp-kink (track) 116, terrain-through-road 14, wall-in-road 4 |
| epesses | sharp-kink (track) 17, pier-in-way 8, terrain-through-road 12 |
| evolene | wall-in-road 6, terrain-through-road 10 |
| filisur | sharp-kink (track) 26, pier-in-way 3, closed-under-bridge 3 |
| geneva | sharp-kink (track) 103, terrain-through-road 7, wall-in-road 2 |
| guarda | wall-in-road 3, sharp-kink (track) 1, closed-under-bridge 1 |
| lausanne | sharp-kink (track) 185, pier-in-way 14, closed-under-bridge 18 |
| lavertezzo | wall-in-road 1, terrain-through-road 1 |
| saignelegier | terrain-through-road 9, sharp-kink (track) 1, pier-in-way 1 |
| st-ursanne | sharp-kink (track) 26, terrain-through-road 3, pier-in-way 1 |
| trubschachen | sharp-kink (track) 26, inside-building 4, pier-in-way 2 |
| twann | sharp-kink (track) 14, terrain-through-road 3, inside-building 1 |
| wassen | sharp-kink (track) 212, terrain-through-road 10, pier-in-way 2 |
| wengen | sharp-kink (track) 87, terrain-through-road 19, inside-building 4 |
| winterthur | sharp-kink (track) 141, pier-in-way 4, terrain-through-road 6 |
| zermatt | sharp-kink (track) 33, wall-in-road 8, pier-in-way 1 |
| zurich | sharp-kink (track) 55, wall-in-road 10, inside-building 14 |

## Known limits

- A hit right under the rider camera is not visible in its own image. Some markers fall outside the frame.
- `buried` hits are mostly real, but you cannot see them: the object is simply missing.
- On roads, `sharp-kink` mostly finds real-world corners (junction corners, hairpins, paths that double back). The check is only trustworthy for tracks.
