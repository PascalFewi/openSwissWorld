"""Imports CC0 photo-scanned materials (ambientCG) into the shared library.

    python3 tools/materials/import_cc0.py <download dir>

The download dir holds one folder per source asset with the ambientCG 1K-JPG files
(`<asset>/<asset>_1K-JPG_Color.jpg`, `_NormalGL.jpg`, `_Roughness.jpg`); get them from
https://ambientcg.com/get?file=<asset>_1K-JPG.zip. tools/materials/cc0.json lists what is imported
and where it goes. Needs NumPy and Pillow.

The library convention (core/materials.ts) is relative colour: the shader multiplies the tint by
(base / 0.75) ^ 1.65, so the tint is the mean colour and the texture only the variation around it.
Per layer this tool:
- removes the photo's large-scale shading (divides by a wrapped Gaussian blur of a quarter tile),
  which would otherwise repeat visibly with every tile;
- keeps the colour variation, damped by `chroma` (default 0.6) so the surface's tint decides the hue;
- writes base = 0.75 · variation ^ (1 / 1.65), the OpenGL normal map (renormalised after
  resampling, x/y scaled by `normal`) and the roughness, each 256 × 256, and the material.yaml
  with the measured roughnessMean.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SIZE = 256


def _srgb_to_linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _blur_wrapped(a: np.ndarray, sigma: float) -> np.ndarray:
    """Gaussian blur with wrap-around (the tile is periodic), per channel, via the FFT."""
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx * fx + fy * fy))
    if a.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[..., k]) * g)) for k in range(a.shape[2])], axis=-1)


def _load(path: Path, mode: str) -> np.ndarray:
    im = Image.open(path).convert(mode).resize((SIZE, SIZE), Image.LANCZOS)
    return np.asarray(im, dtype=np.float64) / 255.0


def convert(src: Path, spec: dict) -> dict:
    asset = spec["source"]
    colour = _srgb_to_linear(_load(src / asset / f"{asset}_1K-JPG_Color.jpg", "RGB"))
    shade = _blur_wrapped(colour, SIZE / 4)
    rel = colour / np.maximum(shade, 1e-4)
    lum = rel @ np.array([0.2126, 0.7152, 0.0722])
    chroma = float(spec.get("chroma", 0.6))
    rel = lum[..., None] + chroma * (rel - lum[..., None])
    rel = np.clip(rel / rel.reshape(-1, 3).mean(axis=0), 0.05, 4.0)
    base = np.clip(0.75 * rel ** (1 / 1.65), 0, 1)

    n = _load(src / asset / f"{asset}_1K-JPG_NormalGL.jpg", "RGB") * 2 - 1
    n[..., :2] *= float(spec.get("normal", 1.0))
    n[..., 2] = np.maximum(n[..., 2], 0.05)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    normal = 0.5 + 0.5 * n

    rough = _load(src / asset / f"{asset}_1K-JPG_Roughness.jpg", "L")
    # The scans' roughness ranges differ; the variation is kept (halved) around the mean the
    # material should have.
    target = float(spec.get("roughness", rough.mean()))
    rough = np.clip(target + 0.5 * (rough - rough.mean()), 0.2, 1.0)

    out = ROOT / "catalogue" / (spec["id"] + "")
    out.mkdir(parents=True, exist_ok=True)
    Image.fromarray((base * 255 + 0.5).astype(np.uint8), "RGB").save(out / "base.png", optimize=True)
    Image.fromarray((normal * 255 + 0.5).astype(np.uint8), "RGB").save(out / "normal.png", optimize=True)
    Image.fromarray((rough * 255 + 0.5).astype(np.uint8), "L").save(out / "roughness.png", optimize=True)
    usage = ", ".join(spec["usage"])
    yaml = (
        f"name: {spec['name']}\n"
        "kind: material\n"
        "priority: P1\n"
        f"repeatMetres: {spec['sizeM']}\n"
        f"colour: \"{spec['colour']}\"\n"
        f"usage: [{usage}]\n"
        "uv: Horizontal metres\n"
        f"roughnessMean: {float(rough.mean()):.3f}\n"
        "maps: { base: base.png, normal: normal.png, roughness: roughness.png }\n"
        f"source: \"ambientCG {asset} (CC0 1.0, https://ambientcg.com/a/{asset}), converted by tools/materials/import_cc0.py\"\n"
        f"origin: {{ source: ambientcg, entry: {asset}, note: CC0 1.0 photo-scanned material }}\n"
    )
    (out / "material.yaml").write_text(yaml, encoding="utf-8")
    return {"id": spec["id"], "roughnessMean": round(float(rough.mean()), 3)}


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    src = Path(sys.argv[1])
    manifest = json.loads((Path(__file__).parent / "cc0.json").read_text(encoding="utf-8"))
    for spec in manifest["materials"]:
        print(convert(src, spec))
    return 0


if __name__ == "__main__":
    sys.exit(main())
