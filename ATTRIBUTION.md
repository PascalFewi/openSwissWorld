# Attribution

## Designs

- First versions of the sky, ground, water, vegetation, road, roadside, sign, architecture,
  transit and season designs were produced with an AI design agent (GPT) from the openHomeCycling
  design brief, delivered as "openHomeCycling Chapters 01–10", and restructured here. Each
  ported entry records its source chapter and version in `origin`.
- The material textures were synthesized procedurally (`tools/materials/bake.py` and the Node
  generators in `tools/materials/`), except seven photo-scanned ground and road materials from
  ambientCG (https://ambientcg.com, CC0 1.0: Asphalt015, PavingStones070, Gravel022, Ground081,
  Ground085, Grass004, Rock030), converted by `tools/materials/import_cc0.py`; each one's
  `material.yaml` and `tools/materials/cc0.json` record the source asset.
- Props, agriculture, animals, utilities, vehicles and the rider were designed in this
  repository (`origin.source: openswissworld`).

## Data the rules are written for (not included here)

When these designs are applied to real data, credit the data sources:

- © swisstopo: swissALTI3D, swissSURFACE3D, SWISSIMAGE, swissBUILDINGS3D, swissTLM3D, vegetation height model
- Federal Register of Buildings and Dwellings (GWR) © BFS
- Forest mix rate, National Forest Inventory © BAFU/WSL
- © OpenStreetMap contributors, ODbL
- Swiss public transport timetable: opentransportdata.swiss
