/**
 * Frame-rate independent motion helpers for the Explorer's camera (no DOM, unit tested).
 */

/** Share of a remaining distance to cover this frame for a per-frame factor given at 60 fps. */
export function damp(factorAt60: number, dt: number): number {
  return 1 - Math.pow(1 - factorAt60, dt * 60);
}

/**
 * Critically damped approach of `current` to `target` (Game Programming Gems 4, "SmoothDamp").
 * `rate` is the rate of change of `current` and is updated in place (rate[i]). About 95 % of a
 * step is reached after 2.4 × smoothTime; no overshoot, the same path at any frame rate.
 */
export function smoothDamp(current: number, target: number, rate: number[], i: number, smoothTime: number, dt: number): number {
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (rate[i]! + omega * change) * dt;
  rate[i] = (rate[i]! - omega * temp) * e;
  return target + (change + temp) * e;
}

/** Smooth time for "full speed after `seconds`" (95 % of the step). */
export function smoothTimeFor(seconds: number): number {
  return seconds / 2.37;
}

/** Flying speed (m/s) for a height above the ground: 5 m/s low down, about 300 m/s at 1500 m. */
export function flySpeed(heightAboveGround: number): number {
  const h = Math.max(0, Number.isFinite(heightAboveGround) ? heightAboveGround : 0);
  return Math.min(900, 5 + h * (295 / 1500));
}

/** Ease-in-out (cubic), t in 0..1. */
export function easeInOut(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

/** Shortest signed angle from a to b (radians). */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
