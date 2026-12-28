/**
 * Showroom generators for the library itself: a material on a few shapes, a trim-sheet cell,
 * a palette as swatches, a surface as a ground patch.
 */
import * as THREE from 'three';
import type { Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';

/** A material on a wall, a ball and a ground patch, at true scale. */
export const material: Generator = {
  kind: 'material',
  build(entry, ctx) {
    const segments = [48, 24, 12, 6][ctx.lod]!;
    const m = ctx.materials.surface(entry.id, { seed: ctx.seed });
    const top = ctx.materials.surface(entry.id, { seed: ctx.seed, projection: 'top' });
    const batch = new MeshBatch();
    batch.add(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), top, new THREE.Matrix4().setPosition(0, 0.01, 0));
    batch.box(m, 3, 3, 0.4, -1.2, 1.5, -2.2);
    batch.add(new THREE.SphereGeometry(0.8, segments, segments / 2), m, new THREE.Matrix4().setPosition(1.4, 0.8, 0.6));
    return { object: batch.build(entry.id), size: { width: 6, depth: 6, height: 3 } };
  },
};

/** One trim-sheet cell (a window, a door leaf, a shutter) on a 1 × 1 m plane, upright. */
export const trim: Generator = {
  kind: 'trim',
  build(entry, ctx) {
    const w = Number(entry.widthM) || 1;
    const h = Number(entry.heightM) || 1.4;
    const m = ctx.materials.surface(entry.id, { projection: 'uv', side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    mesh.position.y = h / 2 + 0.3;
    const group = new THREE.Group();
    group.add(mesh);
    return { object: group, size: { width: w, depth: 0.2, height: h + 0.3 } };
  },
};

/** A palette as a row of swatches, named colours with their order kept. */
export const palette: Generator = {
  kind: 'palette',
  build(entry, ctx) {
    const colours: string[] = Array.isArray(entry.colours) ? (entry.colours as string[]) : Object.values((entry.named as Record<string, string>) ?? {});
    const batch = new MeshBatch();
    const cols = Math.min(8, colours.length || 1);
    colours.forEach((c, i) => {
      const x = (i % cols) - (cols - 1) / 2;
      const z = Math.floor(i / cols);
      batch.box(ctx.materials.plain(c, { roughness: 0.9 }), 0.9, 0.9, 0.12, x, 0.6, z * 1.1);
    });
    return { object: batch.build(entry.id, false), size: { width: cols, depth: Math.ceil(colours.length / cols), height: 1.2 } };
  },
};

/** A ground, road or water surface as a 30 × 30 m patch with gentle relief. */
export const surface: Generator = {
  kind: 'surface',
  build(entry, ctx) {
    const size = Number(entry.previewM) || 30;
    const n = [60, 30, 12, 4][ctx.lod]!;
    const g = new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position');
    const relief = Number(entry.reliefM ?? 0.25);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, relief * (Math.sin(x * 0.21) * Math.cos(z * 0.17) + 0.5 * Math.sin(x * 0.07 + z * 0.11)));
    }
    g.computeVertexNormals();
    const m = ctx.materials.surface((entry.material as string) ?? null, {
      tint: (entry.colour as string) ?? undefined,
      seed: ctx.seed,
      projection: 'top',
      scale: Number(entry.scale) || 1,
      roughness: entry.roughness as number | undefined,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    const group = new THREE.Group();
    group.add(mesh);
    return { object: group, size: { width: size, depth: size, height: 1 } };
  },
};
