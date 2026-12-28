/**
 * Instanced small shapes (blades, stones, stalks, posts, markings) for ground detail and light
 * studies: one InstancedMesh per shape and material, with a colour per instance, so a field
 * with thousands of plants is a handful of draw calls.
 *
 * The unit shapes follow GPT's showroom (chapter 01/10 `geos`): a 1 m box, an icosahedron and a
 * blob of radius 1, an 8-sided cone and a 9-sided cylinder of radius 1 and height 1, all centred
 * on the origin. A size [w, h, d] scales the unit shape, so GPT's numbers port unchanged.
 */
import * as THREE from 'three';

export type Shape = 'box' | 'rock' | 'cone' | 'cylinder' | 'blob';

export const SHAPES: readonly Shape[] = ['box', 'rock', 'cone', 'cylinder', 'blob'];

function unitGeometry(shape: Shape): THREE.BufferGeometry {
  switch (shape) {
    case 'box':
      return new THREE.BoxGeometry(1, 1, 1);
    case 'rock':
      return new THREE.IcosahedronGeometry(1, 0);
    case 'cone':
      return new THREE.ConeGeometry(1, 1, 8);
    case 'cylinder':
      return new THREE.CylinderGeometry(1, 1, 1, 9);
    case 'blob':
      return new THREE.IcosahedronGeometry(1, 1);
  }
}

interface InstanceSet {
  shape: Shape;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
  colours: THREE.Color[];
}

const euler = new THREE.Euler();
const quaternion = new THREE.Quaternion();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();

export class Instances {
  private sets = new Map<string, InstanceSet>();

  /**
   * Adds one copy of a unit shape. `yaw` turns around +Y, `tilt` leans around the local Z axis
   * (both radians, applied as GPT did: Euler(0, yaw, tilt)).
   */
  add(shape: Shape, material: THREE.Material, x: number, y: number, z: number, size: readonly [number, number, number], colour: THREE.Color, yaw = 0, tilt = 0): void {
    if (!(size[0] > 0 && size[1] > 0 && size[2] > 0)) return;
    const key = `${shape}|${material.uuid}`;
    let set = this.sets.get(key);
    if (!set) {
      set = { shape, material, matrices: [], colours: [] };
      this.sets.set(key, set);
    }
    euler.set(0, yaw, tilt);
    quaternion.setFromEuler(euler);
    position.set(x, y, z);
    scale.set(size[0], size[1], size[2]);
    set.matrices.push(new THREE.Matrix4().compose(position, quaternion, scale));
    set.colours.push(colour.clone());
  }

  get count(): number {
    let n = 0;
    for (const s of this.sets.values()) n += s.matrices.length;
    return n;
  }

  /** One InstancedMesh per shape and material. Large sets (grass) cast no shadows, as in GPT. */
  build(name = 'instances'): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const set of this.sets.values()) {
      const mesh = new THREE.InstancedMesh(unitGeometry(set.shape), set.material, set.matrices.length);
      set.matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, set.colours[i]!);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = set.matrices.length < 3000;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    this.sets.clear();
    return group;
  }
}
