# Ensembles: how things are composed

An ensemble places other types on mapped geometry. It is the answer to "a lake shore has pebbles,
boulders, reeds and willows": the shore is an ensemble that refers to those types by ID.

## Anchors

| `anchor` | The mapped geometry | Distances mean | Density |
|---|---|---|---|
| `point` | A position (+ heading): a summit, a bus stop, a fountain | radius from the point | `per100m2` or `count` |
| `line` | A polyline: shore, road edge, forest edge, field boundary | offset from the line, positive towards `side` | `per100m` or `count` |
| `area` | A polygon: forest, orchard, farmyard, scree field | distance inwards from the edge | `per100m2` or `count` |
| `path` | A polyline in time: tracks, roads for vehicles | like `line` | like `line` |

Buildings are not ensembles: a building type fits parts to a real shell (`kind: building`).
A building *setting* (farmyard, village square) is an ensemble that places buildings.

`side` (line only): `left` (default), `right` or `both`. Left is left of the direction the line
was drawn in. For a shoreline drawn with the water on the right, `side: left` is the land.

## Contents

```yaml
bands:      # surfaces between two distances
  - { from: 0, to: 5, surface: surfaces/ground/gravel }
scatter:    # many copies by density
  - asset: assets/nature/boulder
    band: [0, 6]          # where (distances as above)
    per100m: 6            # how many
    scale: [0.4, 1.4]     # random scale
    spacing: 2            # minimum distance between copies of this row
    variants: 4           # seeded variants built once and reused (instancing-friendly)
    yaw: random           # random | along | across | degrees  (along: +X follows the line)
    when: { shore: gravel }   # only if the data says so
    maxLod: 1             # dropped beyond this level of detail
    avoid: [road, building, path]   # mapped features that win (applied by the world pipeline)
slots:      # one thing at a defined place
  - ensemble: ensembles/water/jetty
    at: { along: 0.5, offset: 2 }    # line: fraction along + offset; point/area: { x, z }
    yaw: across
    when: { "osm.man_made": pier }
```

`surface: inherit` in a band means "whatever ground class is there" (nothing is drawn).
Nested ensembles are allowed (a farmyard contains a woodpile ensemble). The viewer shows the
whole tree under "Uses" and every place a type appears under "Used by".

## Showroom

Without mapped geometry the viewer uses fixed default anchors (`defaultAnchor` in
`core/geometry.ts`): an 80 m S-curve, a 50 × 40 m field, a point, an oval path. `sample:` gives
the data inputs used for `when:` there, and `ground:` a surface to stand on. None of this is
used by the game.

## In the game

The world pipeline decides which ensemble applies (rules), then calls the same generator with
the real anchor and inputs, or bakes positions offline. Because every placement depends only on
the seed and the anchor, the result is the same on every device.
