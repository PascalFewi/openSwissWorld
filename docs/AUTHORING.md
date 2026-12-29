# Authoring types

How to add or port a type. Read this before touching the catalogue.

## The model in one page

- **One YAML file per type** under `catalogue/`. Its path is its ID:
  `catalogue/assets/vegetation/tree/norway-spruce.yaml` → `assets/vegetation/tree/norway-spruce`.
  Folder names and file names are lowercase-kebab ASCII (`swiss-stone-pine`, not `Arve`/`Zirbe`).
  Materials and trims are folders with `material.yaml` and their PNG maps.
- **Five levels**, each referring only to lower ones:
  1. `materials/` (and `materials/trims/`) — tileable surfaces and trim-sheet cells
  2. `parts/` — small reusable mesh generators (window frame, shutter, post, bogie)
  3. `assets/` — complete objects placed as one (tree, house, bench, railcar)
  4. `ensembles/` — compositions on a point/line/area/path (lake shore, forest edge, farmyard)
  5. `biomes/` — landscape defaults by region and altitude

  Beside them: `palettes/` (colours), `surfaces/` (ground, road, water surfaces applied to
  mapped geometry), `profiles/` (road and rail cross-sections), `sky/` (light, weather, seasons).
- **References are IDs**, written as plain strings anywhere in a file. The catalogue finds them,
  shows "uses / used by", and validation fails on unknown ones. Never refer to entries by their
  position in a list (GPT's `assign.mjs` did: `ways = {river: 4}`; that is what we replace).
- **`kind:`** selects the generator (`generators/<domain>/`) and the schema
  (`schemas/<kind>.schema.json`). One generator per kind of thing, never per type.
- **`extends:`** for variants: the child lists only what differs. Objects merge, lists replace.
  `abstract: true` for bases that are not types themselves.
- **`origin:`** on every ported entry: `{ source: gpt-chapter-04, version: "1.0", entry: "Norway spruce" }`.
- **`priority:`** P1/P2/P3 from `docs/TYPES.md`.
- **Rules** (`rules/<domain>.yaml`) map real data to IDs: ordered `when` → `then`, first match
  wins, the last rule is the default; `then: none` places nothing, `off: true` switches a rule
  off (the rules after it decide). See the header of `core/rules.ts` for the syntax. Inputs
  are documented in the file's `input:` block and must be things the data really has
  (see `docs/DATA-INPUTS.md`).

## Generators

`core/generator.ts` defines the interface. Essentials:

```ts
import type { Generator } from '../../core/generator.ts';
export const tree: Generator = {
  kind: 'tree',
  build(entry, ctx) {
    // entry: the resolved YAML. ctx.seed, ctx.lod (0 near … 3 far), ctx.materials, ctx.build(id)
    return { object, size: { width, depth, height } };
  },
};
```

- `generators/<domain>/index.ts` exports `generators: Generator[]`. It is discovered
  automatically by the viewer and the scripts; do not edit any shared registry.
- **Deterministic:** randomness only via `core/random.ts` (`rng(seedFor(ctx.seed, 'crown'))`).
  No `Math.random()`, no `Date`.
- **Levels of detail:** 0 < 30 m, 1 30–300 m, 2 > 300 m, 3 a handful of triangles
  (impostor-like). Triangle counts must not grow with the level (a test checks this).
- **Materials:** `ctx.materials.surface('materials/wall/plaster', { tint, seed, projection })`
  gives a shared, cached material with the library texture in metres. Use palette IDs for
  tints (`palettes/architecture/lime` picks a slot by seed). `ctx.materials.plain(colour)` for
  glass, paint, far LODs. Never create textures per object. Materials are cached and shared:
  never mutate one you got from the kit.
- **Batching:** use `MeshBatch` from `core/geometry.ts` to merge geometry per material, so an
  object is a few draw calls, not hundreds.
- **Children:** `ctx.build('assets/nature/boulder', { seed })` — a composition stays a reference.
- **Anchors:** if the kind attaches to mapped geometry (`building`, `line`, `area`…), read
  `ctx.anchor`; when it is absent, use `defaultAnchor(type)` from `core/geometry.ts` for the
  showroom. Real geometry wins: never replace a mapped footprint or line with sample sizes.
- **Conventions:** metres, +Y up, origin on the ground at the anchor point, front facing −Z.
- **Showroom-only values** (sample dimensions for a building, a demo layout) go under
  `preview:` in the YAML, so the game knows to ignore them.
- **Code style:** readable TypeScript, not minified. Short functions with names that say what
  they build. GPT's showroom code (`main.js`, `model.ts`) is a source of geometry ideas; port
  the geometry, drop the UI, camera and scene code. No index-based lookups.
- TypeScript is run directly by Node (type stripping): use `import type` for types, no `enum`,
  no `namespace`, no parameter properties; import local files with the `.ts` extension.

## Ensembles

`generators/core/ensemble.ts` (kind `ensemble`) handles compositions generically: `bands` of
surfaces, `scatter` rows with densities, `slots`. Write ensembles as YAML; only write a new
generator when the generic one cannot express it (then say why in the file header).

## Schemas

Every kind needs `schemas/<kind>.schema.json` (JSON Schema 2020-12):
`"$id": "<kind>"`, `"allOf": [{ "$ref": "base" }]`, the kind's properties with descriptions,
and `"unevaluatedProperties": false` so typos fail. Copy `schemas/surface.schema.json` as a start.

## Checks

```
source ~/.nvm/nvm.sh && nvm use 26
npm run typecheck      # tsc
npm run validate       # schemas, IDs, references, rules, generators
npm test               # every entry builds at every LOD, deterministic, LOD triangles shrink
```

Run them in WSL in `~/git-wsl/openSwissWorld`. All must pass before you report done.
`tests/<domain>.test.ts` may add domain checks (for example: rules pick the expected type for
sample inputs).

## Licences and content

- No logos, brand names, operator names or real trademarks in any artwork, texture or sign face.
  Operator names may appear only as metadata (`operator:` field) for assignment.
- Generic text on signs: place names from data at runtime are fine; never bake real ones in.
- Keep credits of sources in `origin` and `docs/domains/<domain>.md`.
