/**
 * Camera controls of the Explorer, in three modes; all motion is damped and frame-rate independent.
 *
 * - Map (default, like a globe viewer): left-drag pans the ground under the cursor (the grabbed point
 *   stays under the mouse), right-drag or Ctrl+drag orbits around the point under the cursor, the
 *   wheel zooms towards the cursor in steps proportional to the height above the ground. Inertia
 *   after release; at least 2 m above the ground; the view never tilts above the horizon.
 * - Fly (F): W/S A/D move along the view, E/Q up and down, with critically damped acceleration
 *   (about 0.4 s to full speed, 0.6 s to stop). Speed follows the height above the ground (5 m/s
 *   low down, about 300 m/s at 1500 m); Shift doubles it, the wheel sets a multiplier. Look by
 *   dragging, or in pointer lock (L). At least 1.5 m above the ground.
 * - Street (G): eye 1.7 m above the ground, W/S A/D walk or ride at 8 m/s, the mouse looks.
 *
 * Double-click glides to the point under the cursor (1.2 s, ease-in-out, same heading).
 */
import * as THREE from 'three';
import { angleDelta, damp, easeInOut, flySpeed, smoothDamp, smoothTimeFor } from './motion.ts';

export type Mode = 'map' | 'fly' | 'street';

const DEG = Math.PI / 180;
/** OrbitControls-style damping per frame at 60 fps. */
const DAMPING = 0.08;
const LOOK_SENSITIVITY = 0.12 * DEG; // per pixel
const LOOK_SMOOTHING = 0.15; // per frame at 60 fps
const ACCEL_TIME = smoothTimeFor(0.4);
const STOP_TIME = smoothTimeFor(0.6);
const STREET_EYE = 1.7;
const STREET_SPEED = 8;
const FLOOR: Record<Mode, number> = { map: 2, fly: 1.5, street: STREET_EYE };
const MIN_PITCH = -89 * DEG;
const MAX_PITCH = 89 * DEG;
/** Map mode keeps the view below the horizon, so the ground is always under the cursor. */
const MAP_MAX_PITCH = -2 * DEG;
const MAX_HEIGHT = 8000;

interface Glide {
  from: THREE.Vector3;
  to: THREE.Vector3;
  yaw0: number;
  yaw1: number;
  pitch0: number;
  pitch1: number;
  t: number;
  seconds: number;
}

export class Controls {
  mode: Mode = 'map';
  /** Wheel multiplier of the flying speed. */
  speedFactor = 1;
  /** Current view (yaw from −z towards −x, pitch up), and the targets the mouse sets. */
  yaw = 0;
  pitch = -0.5;
  private yawTarget = 0;
  private pitchTarget = -0.5;
  private camera: THREE.PerspectiveCamera;
  private dom: HTMLElement;
  private keys = new Set<string>();
  /** Fly and street: velocity (m/s) and its rate of change, per axis. */
  private velocity = new THREE.Vector3();
  private rate = [0, 0, 0];
  // Map mode state.
  private drag: { kind: 'pan' | 'orbit' | 'look'; x: number; y: number; grab: THREE.Vector3 | null; pivot: THREE.Vector3 | null; lastT: number } | null = null;
  private panVelocity = new THREE.Vector3();
  private orbitPending = { yaw: 0, pitch: 0, pivot: new THREE.Vector3() };
  private zoomPending = { metres: 0, point: new THREE.Vector3() };
  private glide: Glide | null = null;
  private moved = 0;
  private locked = false;
  private raycaster = new THREE.Raycaster();

  /** Ground height under a point (local frame). */
  groundAt: (x: number, z: number) => number = () => 0;
  /** The terrain point under a ray, or null. */
  hit: (ray: THREE.Ray) => THREE.Vector3 | null = () => null;
  onChange: (() => void) | null = null;
  onMode: ((mode: Mode) => void) | null = null;
  onSpeed: ((text: string) => void) | null = null;
  /** Largest |x| and |z| of the camera (set from the area size). */
  limit = Infinity;

  constructor(camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    this.camera = camera;
    this.dom = dom;
    const typing = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.('input, select, textarea');
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.setMode(this.mode === 'fly' ? 'map' : 'fly');
      if (e.code === 'KeyG') this.setMode(this.mode === 'street' ? 'map' : 'street');
      if (e.code === 'KeyM') this.setMode('map');
      if (e.code === 'KeyL' && this.mode !== 'map') this.togglePointerLock();
      if (e.code.startsWith('Key') || e.code.startsWith('Arrow')) this.glide = null;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => (this.locked = document.pointerLockElement === dom));
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => this.down(e));
    dom.addEventListener('pointermove', (e) => this.move(e));
    dom.addEventListener('pointerup', (e) => this.up(e));
    dom.addEventListener('pointercancel', (e) => this.up(e));
    dom.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    dom.addEventListener('dblclick', (e) => {
      const p = this.pointAt(e.clientX, e.clientY);
      if (p) this.flyToPoint(p);
    });
  }

  /** True when the last pointer press was a click, not a drag (for picking). */
  get clicked(): boolean {
    return this.moved < 4;
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.glide = null;
    this.drag = null;
    this.velocity.set(0, 0, 0);
    this.rate = [0, 0, 0];
    this.panVelocity.set(0, 0, 0);
    this.orbitPending.yaw = this.orbitPending.pitch = 0;
    this.zoomPending.metres = 0;
    if (mode === 'map') {
      if (this.locked) document.exitPointerLock();
      this.pitchTarget = this.pitch = Math.min(this.pitch, -15 * DEG);
    }
    if (mode === 'street') this.pitchTarget = this.pitch = THREE.MathUtils.clamp(this.pitch, -20 * DEG, 10 * DEG);
    this.yawTarget = this.yaw;
    this.onMode?.(mode);
    this.speedText();
    this.apply();
  }

  /** Places the camera at once (yaw from −z towards −x, pitch up). */
  set(position: THREE.Vector3, yaw: number, pitch: number): void {
    this.glide = null;
    this.camera.position.copy(position);
    this.yaw = this.yawTarget = yaw;
    this.pitch = this.pitchTarget = this.clampPitch(pitch);
    this.panVelocity.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.apply();
  }

  lookAt(position: THREE.Vector3, target: THREE.Vector3): void {
    const [yaw, pitch] = viewAngles(position, target);
    this.set(position, yaw, pitch);
  }

  /** Glides to a camera position and view, with ease-in-out (no jump cut). */
  glideTo(position: THREE.Vector3, yaw: number, pitch: number, seconds = 1.2): void {
    this.panVelocity.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.orbitPending.yaw = this.orbitPending.pitch = 0;
    this.zoomPending.metres = 0;
    this.glide = {
      from: this.camera.position.clone(),
      to: position.clone(),
      yaw0: this.yaw,
      yaw1: this.yaw + angleDelta(this.yaw, yaw),
      pitch0: this.pitch,
      pitch1: this.clampPitch(pitch),
      t: 0,
      seconds,
    };
  }

  glideLookAt(position: THREE.Vector3, target: THREE.Vector3, seconds = 1.2): void {
    const [yaw, pitch] = viewAngles(position, target);
    this.glideTo(position, yaw, pitch, seconds);
  }

  /** Double-click: glide towards a ground point, keeping the heading. */
  flyToPoint(p: THREE.Vector3): void {
    if (this.mode === 'street') {
      this.glideTo(new THREE.Vector3(p.x, p.y + STREET_EYE, p.z), this.yaw, this.pitch);
      return;
    }
    const d = this.camera.position.distanceTo(p);
    const pitch = Math.min(this.pitch, -12 * DEG);
    const dist = THREE.MathUtils.clamp(d * 0.4, 25, 1500);
    const dir = forward(this.yaw, pitch);
    this.glideTo(p.clone().addScaledVector(dir, -dist), this.yaw, pitch);
  }

  /** The point the view is centred on (for shadows): the terrain under the screen centre. */
  focus(): THREE.Vector3 {
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    return this.hit(new THREE.Ray(this.camera.position.clone(), dir)) ?? this.camera.position.clone().addScaledVector(dir, 200);
  }

  /** Short help for the current mode. */
  help(): Array<[string, string]> {
    const common: Array<[string, string]> = [
      ['M · F · G', 'map · fly · street mode'],
      ['double-click', 'glide there'],
      ['click', 'inspect an object'],
      ['Home', 'overview'],
      ['H', 'this help'],
    ];
    if (this.mode === 'map')
      return [['left-drag', 'pan the ground'], ['right-drag, Ctrl+drag', 'orbit around the point'], ['wheel', 'zoom to the cursor'], ...common];
    if (this.mode === 'fly')
      return [['W A S D', 'fly'], ['E / Q', 'up / down'], ['Shift', 'twice as fast'], ['wheel', 'speed factor'], ['drag', 'look around'], ['L', 'mouse look (pointer lock), Esc to leave'], ...common];
    return [['W A S D', 'walk / ride (8 m/s)'], ['Shift', 'twice as fast'], ['drag', 'look around'], ['L', 'mouse look (pointer lock), Esc to leave'], ...common];
  }

  // ── Pointer ──

  private pointAt(clientX: number, clientY: number): THREE.Vector3 | null {
    return this.hit(this.rayAt(clientX, clientY));
  }

  private rayAt(clientX: number, clientY: number): THREE.Ray {
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.ray.clone();
  }

  private down(e: PointerEvent): void {
    this.moved = 0;
    this.glide = null;
    const orbit = e.button === 2 || (e.button === 0 && (e.ctrlKey || e.metaKey));
    if (e.button !== 0 && e.button !== 2) return;
    if (this.mode === 'map') {
      this.panVelocity.set(0, 0, 0);
      const p = this.pointAt(e.clientX, e.clientY);
      const grab = p ?? this.planePoint(this.rayAt(e.clientX, e.clientY), this.groundAt(this.camera.position.x, this.camera.position.z));
      this.drag = { kind: orbit ? 'orbit' : 'pan', x: e.clientX, y: e.clientY, grab, pivot: orbit ? grab ?? this.focus() : null, lastT: performance.now() };
    } else {
      if (this.locked) return;
      this.drag = { kind: 'look', x: e.clientX, y: e.clientY, grab: null, pivot: null, lastT: performance.now() };
    }
    this.dom.setPointerCapture(e.pointerId);
  }

  private move(e: PointerEvent): void {
    if (this.locked && this.mode !== 'map') {
      this.look(e.movementX, e.movementY);
      return;
    }
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    this.moved += Math.abs(dx) + Math.abs(dy);
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.kind === 'look') this.look(dx, dy);
    else if (d.kind === 'orbit' && d.pivot) {
      this.orbitPending.pivot.copy(d.pivot);
      this.orbitPending.yaw += -dx * 0.005;
      this.orbitPending.pitch += -dy * 0.005;
    } else if (d.kind === 'pan' && d.grab) {
      // Horizontal shift that puts the grabbed point back under the cursor (exact, no lag).
      const p = this.planePoint(this.rayAt(e.clientX, e.clientY), d.grab.y);
      if (!p) return;
      const shift = d.grab.clone().sub(p).setY(0);
      const limit = this.camera.position.distanceTo(d.grab) * 0.5;
      if (shift.length() > limit) shift.setLength(limit);
      this.camera.position.add(shift);
      const now = performance.now();
      const dt = Math.max(1, now - d.lastT) / 1000;
      d.lastT = now;
      // Release velocity: smoothed over the last moves.
      this.panVelocity.lerp(shift.divideScalar(dt), 0.5);
      this.keepAbove();
      this.apply();
    }
  }

  private up(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (this.dom.hasPointerCapture(e.pointerId)) this.dom.releasePointerCapture(e.pointerId);
    // No inertia when the pointer rested before release.
    if (d?.kind === 'pan' && performance.now() - d.lastT > 80) this.panVelocity.set(0, 0, 0);
  }

  private look(dx: number, dy: number): void {
    this.yawTarget -= dx * LOOK_SENSITIVITY;
    this.pitchTarget = this.clampPitch(this.pitchTarget - dy * LOOK_SENSITIVITY);
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    this.glide = null;
    const steps = -(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) / 100;
    if (this.mode === 'map') {
      const pos = this.camera.position;
      const point = this.pointAt(e.clientX, e.clientY) ?? this.focus();
      const h = Math.max(2, pos.y - this.groundAt(pos.x, pos.z));
      this.zoomPending.point.copy(point);
      this.zoomPending.metres += steps * Math.max(2, h * 0.35);
    } else if (this.mode === 'fly') {
      this.speedFactor = THREE.MathUtils.clamp(this.speedFactor * Math.pow(1.2, steps), 0.1, 10);
      this.speedText();
    }
  }

  private togglePointerLock(): void {
    if (this.locked) document.exitPointerLock();
    else void this.dom.requestPointerLock?.();
  }

  private planePoint(ray: THREE.Ray, y: number): THREE.Vector3 | null {
    if (ray.direction.y > -1e-3) return null;
    const t = (y - ray.origin.y) / ray.direction.y;
    return t > 0 ? ray.origin.clone().addScaledVector(ray.direction, t) : null;
  }

  // ── Per frame ──

  update(dt: number): void {
    dt = Math.min(Math.max(dt, 0), 0.1);
    const pos = this.camera.position;
    let changed = false;
    if (this.glide) {
      const g = this.glide;
      g.t += dt / g.seconds;
      const k = easeInOut(g.t);
      pos.lerpVectors(g.from, g.to, k);
      this.yaw = this.yawTarget = g.yaw0 + (g.yaw1 - g.yaw0) * k;
      this.pitch = this.pitchTarget = g.pitch0 + (g.pitch1 - g.pitch0) * k;
      if (g.t >= 1) this.glide = null;
      changed = true;
    } else if (this.mode === 'map') changed = this.updateMap(dt);
    else changed = this.updateMove(dt);

    // Smoothed look (fly and street).
    if (this.mode !== 'map' && !this.glide) {
      const f = damp(LOOK_SMOOTHING, dt);
      const dyaw = this.yawTarget - this.yaw, dpitch = this.pitchTarget - this.pitch;
      if (Math.abs(dyaw) > 1e-5 || Math.abs(dpitch) > 1e-5) {
        this.yaw += dyaw * f;
        this.pitch += dpitch * f;
        changed = true;
      }
    }
    if (this.keepAbove()) changed = true;
    if (changed) this.apply();
  }

  private updateMap(dt: number): boolean {
    const pos = this.camera.position;
    let changed = false;
    const f = damp(DAMPING, dt);
    // Inertia of a pan.
    if (!this.drag && this.panVelocity.lengthSq() > 1e-4) {
      pos.addScaledVector(this.panVelocity, dt);
      this.panVelocity.multiplyScalar(Math.pow(1 - DAMPING, dt * 60));
      changed = true;
    }
    // Orbit around the pivot.
    const op = this.orbitPending;
    if (Math.abs(op.yaw) > 1e-5 || Math.abs(op.pitch) > 1e-5) {
      let dyaw = op.yaw * f, dpitch = op.pitch * f;
      op.yaw -= dyaw;
      op.pitch -= dpitch;
      const next = THREE.MathUtils.clamp(this.pitch + dpitch, MIN_PITCH, MAP_MAX_PITCH);
      dpitch = next - this.pitch;
      if (next === MIN_PITCH || next === MAP_MAX_PITCH) op.pitch = 0;
      const offset = pos.clone().sub(op.pivot);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dyaw);
      this.yaw += dyaw;
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const tilted = offset.clone().applyAxisAngle(right, dpitch);
      const candidate = op.pivot.clone().add(tilted);
      if (candidate.y >= this.groundAt(candidate.x, candidate.z) + FLOOR.map) {
        offset.copy(tilted);
        this.pitch += dpitch;
      } else op.pitch = 0; // would go under the terrain: keep the tilt
      pos.copy(op.pivot).add(offset);
      this.yawTarget = this.yaw;
      this.pitchTarget = this.pitch;
      changed = true;
    }
    // Zoom towards the cursor point.
    const zp = this.zoomPending;
    if (Math.abs(zp.metres) > 1e-3) {
      let step = zp.metres * f;
      zp.metres -= step;
      const to = zp.point.clone().sub(pos);
      const dist = to.length();
      if (step > 0 && dist - step < 3) {
        step = Math.max(0, dist - 3);
        zp.metres = 0;
      }
      if (dist > 1e-3) pos.addScaledVector(to.divideScalar(dist), step);
      if (pos.y > MAX_HEIGHT + this.groundAt(pos.x, pos.z)) zp.metres = 0;
      changed = true;
    }
    return changed;
  }

  private updateMove(dt: number): boolean {
    const k = this.keys;
    const pos = this.camera.position;
    const ground = this.groundAt(pos.x, pos.z);
    const fast = k.has('ShiftLeft') || k.has('ShiftRight') ? 2 : 1;
    const ax = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const az = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const ay = this.mode === 'fly' ? (k.has('KeyE') || k.has('Space') ? 1 : 0) - (k.has('KeyQ') || k.has('KeyC') ? 1 : 0) : 0;
    const want = new THREE.Vector3();
    if (this.mode === 'fly') {
      const speed = flySpeed(pos.y - ground) * this.speedFactor * fast;
      const fwd = forward(this.yaw, this.pitch);
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      want.addScaledVector(fwd, az).addScaledVector(right, ax).add(new THREE.Vector3(0, ay, 0));
      if (want.lengthSq() > 0) want.normalize().multiplyScalar(speed);
    } else {
      const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      want.addScaledVector(fwd, az).addScaledVector(right, ax);
      if (want.lengthSq() > 0) want.normalize().multiplyScalar(STREET_SPEED * fast);
    }
    const smooth = want.lengthSq() > 0 ? ACCEL_TIME : STOP_TIME;
    const v = this.velocity;
    v.x = smoothDamp(v.x, want.x, this.rate, 0, smooth, dt);
    v.y = smoothDamp(v.y, want.y, this.rate, 1, smooth, dt);
    v.z = smoothDamp(v.z, want.z, this.rate, 2, smooth, dt);
    const moving = v.lengthSq() > 1e-6;
    if (moving) pos.addScaledVector(v, dt);
    if (this.mode === 'street') {
      // The eye follows the ground smoothly (steps and slopes), never below it.
      const target = this.groundAt(pos.x, pos.z) + STREET_EYE;
      pos.y += (target - pos.y) * damp(0.25, dt);
      return true;
    }
    return moving;
  }

  /** Terrain-following floor of the mode. Returns true when the camera was lifted. */
  private keepAbove(): boolean {
    const p = this.camera.position;
    // Stay within reach of the area (panning and flying stop at the limit).
    const r = this.limit;
    let out = false;
    if (Math.abs(p.x) > r || Math.abs(p.z) > r) {
      p.x = THREE.MathUtils.clamp(p.x, -r, r);
      p.z = THREE.MathUtils.clamp(p.z, -r, r);
      this.panVelocity.set(0, 0, 0);
      out = true;
    }
    const floor = this.groundAt(p.x, p.z) + FLOOR[this.mode];
    if (p.y >= floor) return out;
    if (p.y >= floor) return false;
    p.y = floor;
    if (this.velocity.y < 0) this.velocity.y = 0;
    return true;
  }

  private clampPitch(p: number): number {
    return THREE.MathUtils.clamp(p, MIN_PITCH, this.mode === 'map' ? MAP_MAX_PITCH : MAX_PITCH);
  }

  private speedText(): void {
    this.onSpeed?.(this.mode === 'fly' ? `speed ×${this.speedFactor.toFixed(1)}` : this.mode === 'street' ? `${STREET_SPEED} m/s` : '');
  }

  private apply(): void {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.updateMatrixWorld();
    this.onChange?.();
  }
}

/** View direction for yaw (from −z towards −x) and pitch (up). */
export function forward(yaw: number, pitch: number): THREE.Vector3 {
  return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

function viewAngles(position: THREE.Vector3, target: THREE.Vector3): [number, number] {
  const d = target.clone().sub(position).normalize();
  return [Math.atan2(-d.x, -d.z), Math.asin(THREE.MathUtils.clamp(d.y, -1, 1))];
}
