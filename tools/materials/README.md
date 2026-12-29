# Shared surface library

All 16 layers were synthesized for this project. No external image pack is required. See library.json for the layer order, mean roughness and nominal metric repeats. The renderer loads maps.json once. The channels directory contains separate losslessly unpacked colour, tangent normal and roughness PNGs for reuse. Rows in PNG exports run top to bottom. Source array coordinates have the origin at the bottom left.

## Packing

Two RGBA8 texture arrays, each with 16 layers of 256 by 256 texels. First array RGB is relative colour (0.75 neutral, shader exponent 1.65) multiplied into the building tint, measured roof or land class. A is scalar roughness. In the second array RGB is a tangent-space normal encoded as 0.5 + 0.5 N. Treat these arrays as data. Do not apply automatic gamma conversion. At close range the shader builds a local frame with UV derivatives. Mipmaps and a distance fade reduce fine detail in motion. The two arrays occupy 8 MiB before mipmaps, about 10.67 MiB with mipmaps. Alternate PNG exports are not loaded by the game.

## UV conventions

Layers 0–10 repeat. Timber runs vertically along V. Roof row orientation is derived from face normals. Meadow and road textures use horizontal metres. Rock uses three projections weighted by slope. Trim sheets occupy the last five layers of the same library to avoid bleeding between designs. Layers 11 and 12 span one four-pane or six-pane opening. Layer 13 covers a door leaf pair, 14 covers a louvred shutter, 15 repeats a geometric border. Older dwellings and hotels get six panes. Shutter hues depend on the seed. Deep old-house surrounds and a seeded ornament band distinguish the Grisons study. Different national trim families have yet to be authored.

## Rebuild

Run python3 materials/bake.py with NumPy and SciPy available, then python3 materials/export.py to regenerate the convenience exports. The source generator uses periodic filters, modular joints, toroidal stone cells and wrapped finite differences. Install no Python packages for normal game builds.

## Node generators

Newer catalogue materials are synthesized by small TypeScript scripts run directly by Node 24 (type stripping, no build step). They need only pngjs from the dev dependencies. Run from the repository root:

    node tools/materials/shingles.ts   # catalogue/materials/timber/shingles-scalloped
    node tools/materials/logs.ts       # catalogue/materials/timber/logs
    node tools/materials/brick.ts      # catalogue/materials/wall/brick

Each script writes base.png, normal.png and roughness.png (256 by 256) and material.yaml, including the measured roughnessMean, into its catalogue folder. Set OSW_PREVIEW to a directory to also get 2 by 2 tiled previews: raw base, tinted with the default colour, and tinted and lit through the normal map.

- shingles.ts: fish-scale timber shingles (Appenzell and Toggenburg Schindelschirm). The tile is 0.96 m with 12 shingles of 8 cm and 16 rows of 6 cm. Rows are offset by half a shingle and have semicircular butts pointing down, a shadow under each butt and a tapered relief.
- logs.ts: horizontal log wall (Blockbau). The tile is 1.6 m with 10 courses of 16 cm. It has dark recessed joints, a rounded log profile, horizontal grain, per-log tone, knots and checks, and no butt joints.
- brick.ts: red brick in running bond. The tile is 1.5 m with 6 bricks across (24 cm brick and 1 cm joint) and 20 courses (6.5 cm brick and 1 cm joint). It has per-brick tone and a hue jitter, some darker overburnt bricks, and lighter recessed mortar with higher roughness.

synth.ts holds the shared helpers: a seeded PRNG and integer hash (no Math.random, so output is reproducible), tileable value noise and fBm, height-to-normal conversion with wrapped differences, and the PNG and YAML writer. Conventions match the shader. Base is relative colour with a mean of about 0.75, so the tint comes through unchanged. Normals are encoded 0.5 + 0.5 N, with R pointing right (+u) and G pointing up (+v, world up on walls). Roughness is greyscale. PNG row 0 is the top of the texture. Every lattice and cell lookup wraps modulo the tile, so the maps tile seamlessly.

## Scanned CC0 materials

Seven ground and road materials are photo scans from ambientCG (https://ambientcg.com, CC0 1.0), listed with their source asset, tile size and settings in cc0.json: asphalt aggregate, granite setts, road gravel, stony dirt path, forest floor, meadow grass and rock face. Download the 1K-JPG zips of the assets into one folder and run

    python3 tools/materials/import_cc0.py <download dir>

It removes the photo's large-scale shading (so the tile repeat does not show), damps the colour so the catalogue tint decides the hue, and writes base.png (relative colour, mean 0.75), normal.png (OpenGL), roughness.png (256 by 256) and material.yaml with the source recorded.
