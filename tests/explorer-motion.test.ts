import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angleDelta, damp, easeInOut, flySpeed, smoothDamp, smoothTimeFor } from '../explorer/motion.ts';

/** Runs a speed change for `seconds` at a frame rate; returns the speed at the end. */
function run(from: number, to: number, seconds: number, fps: number, smooth: number): number {
  const rate = [0];
  let v = from;
  const dt = 1 / fps;
  for (let t = 0; t < seconds - 1e-9; t += dt) v = smoothDamp(v, to, rate, 0, smooth, dt);
  return v;
}

test('acceleration reaches full speed in about 0.4 s and stops in about 0.6 s, at 30 and 144 fps', () => {
  for (const fps of [30, 60, 144]) {
    const up = run(0, 100, 0.4, fps, smoothTimeFor(0.4));
    assert.ok(up > 92 && up <= 100.0001, `${fps} fps: ${up}`);
    const early = run(0, 100, 0.05, fps, smoothTimeFor(0.4));
    assert.ok(early < 30, `never instant (${fps} fps: ${early})`);
    const down = run(100, 0, 0.6, fps, smoothTimeFor(0.6));
    assert.ok(down < 8 && down >= -0.0001, `${fps} fps: ${down}`);
  }
  // The same path at any frame rate.
  const a = run(0, 100, 0.2, 30, smoothTimeFor(0.4)), b = run(0, 100, 0.2, 144, smoothTimeFor(0.4));
  assert.ok(Math.abs(a - b) < 2, `${a} vs ${b}`);
});

test('per-frame damping gives the same result at any frame rate', () => {
  const remaining = (fps: number) => {
    let x = 1;
    for (let i = 0; i < fps; i++) x -= x * damp(0.15, 1 / fps);
    return x;
  };
  assert.ok(Math.abs(remaining(30) - remaining(144)) < 1e-9);
  assert.ok(Math.abs(remaining(60) - Math.pow(0.85, 60)) < 1e-9);
});

test('flying speed follows the height above the ground', () => {
  assert.equal(flySpeed(0), 5);
  assert.ok(Math.abs(flySpeed(1500) - 300) < 1);
  assert.ok(flySpeed(100) > flySpeed(10));
  assert.equal(flySpeed(Number.NaN), 5);
});

test('easing and angles', () => {
  assert.equal(easeInOut(0), 0);
  assert.equal(easeInOut(1), 1);
  assert.equal(easeInOut(0.5), 0.5);
  assert.ok(easeInOut(0.1) < 0.1);
  assert.ok(Math.abs(angleDelta(3, -3) - (2 * Math.PI - 6)) < 1e-9);
});
