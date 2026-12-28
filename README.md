# openSwissWorld

Rule-based designs for a 3D Switzerland generated from open data: materials, plants, buildings,
roads, props, vehicles, the compositions they form, and the rules that decide what goes where.
Made for [openHomeCycling](https://github.com/PascalFewi/openHomeCycling), usable by anyone who
builds Swiss scenery from swisstopo, the building register and OpenStreetMap.

Nothing here is a hand-made place. Every type is a set of parameters plus a generator; rules
map real data (a building's region, use and year; a road's class and surface; a shore's type) to
types; a seed per object gives variation that stays the same on every device.

## Quick start

Node 24 or newer.

```
npm install
npm run dev        # the viewer: http://127.0.0.1:4200
npm run check      # types, catalogue validation, tests
npm run pack       # the runtime pack for the game → pack/out/
npm run offline    # one self-contained HTML viewer → dist/openSwissWorld-viewer.html
```

## The viewer

Browse every type, grouped like the folders. For the selected type:

- **Modes:** single, 16 seeds side by side, LOD 0–3 side by side, stress (up to 2000 copies with
  fps, draw calls and triangles).
- **Views:** orbit, or the cyclist's eye height. Light from any sky preset.
- **Uses / used by:** what a type is made of, and where it appears. Click to follow.
- **YAML:** edit the type live, apply, save back to the file (dev server), see the resolved
  entry with inheritance.
- **Rules:** pick a rule table, type data as JSON, see which rule fires and which type it gives.
- **Issues:** unknown references, missing generators, bad IDs.

Keys: ↑↓ browse, V next seed, L next LOD, C cyclist view, G ground, P screenshot.
Shareable state in the URL: `#id=assets/vegetation/tree/norway-spruce&seed=3&lod=1`.

## Layout

```
catalogue/      the types, one YAML file each (path = ID)
  palettes/  materials/  surfaces/  profiles/  parts/  assets/  ensembles/  biomes/  sky/
rules/          data → type decision tables, one per domain
generators/     code per kind of thing; generators/<domain>/index.ts is discovered automatically
schemas/        JSON Schema per kind; every catalogue file is validated
core/           IDs, catalogue loading, rules, materials, geometry helpers, the generator contract
viewer/         the browser app
scripts/        validate, pack, offline export
tests/          every type builds at every LOD, deterministically, with shrinking triangle counts
tools/          offline tools (the material texture baker)
docs/           how it fits together
```

## Docs

- [docs/STRUCTURE.md](docs/STRUCTURE.md): the five levels and why the repository is laid out this way
- [docs/AUTHORING.md](docs/AUTHORING.md): how to add or change a type, generator, schema or rule
- [docs/ENSEMBLES.md](docs/ENSEMBLES.md): compositions on points, lines, areas and paths
- [docs/DATA-INPUTS.md](docs/DATA-INPUTS.md): the data fields rules may use
- [docs/SHARED-IDS.md](docs/SHARED-IDS.md): which domain owns which folders
- [docs/TYPES.md](docs/TYPES.md): every type the world needs, with priorities
- [docs/DESIGN-SPEC.md](docs/DESIGN-SPEC.md): the design brief and hard requirements
- [docs/domains/](docs/domains/): notes per domain (what is ported, decisions, gaps)

## Licences

- Code (`core/`, `generators/`, `viewer/`, `scripts/`, `tests/`, `tools/`): MIT, see [LICENSE](LICENSE).
- Designs (`catalogue/`, `rules/`, `schemas/`) including textures: CC BY 4.0, see [LICENSE-ASSETS](LICENSE-ASSETS).
- No logos, brand names or operator liveries as artwork. Operator names appear only as data for
  assignment. See [ATTRIBUTION.md](ATTRIBUTION.md) for sources.
