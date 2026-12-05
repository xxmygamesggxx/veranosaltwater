// Shared game state and small helpers
export const G = {
  vehicles: [],
  people: [],
  alerts: [],
  pickups: [],
  shops: [],
  time: 0,
  dt: 0,
  money: 100000,
  paused: true,
  shake: 0,
  player: null,
  static: null,
  camYaw: 0,
  camPitch: -0.15,
};

export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

export function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
export function approach(v, t, d) {
  return v < t ? Math.min(t, v + d) : Math.max(t, v - d);
}
export function turnToward(h, target, maxStep) {
  const d = wrapAngle(target - h);
  return h + clamp(d, -maxStep, maxStep);
}
export function seeded(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Something noisy/criminal happened: nearby NPCs react
export function alert(type, x, z, radius, source) {
  G.alerts.push({ type, x, z, radius, source, t: G.time });
}
// heading h: forward = (sin h, cos h); local +x is the entity's left side
export function toLocal(px, pz, h, x, z) {
  const dx = x - px, dz = z - pz, c = Math.cos(h), s = Math.sin(h);
  return [dx * c - dz * s, dx * s + dz * c];
}
export function toWorld(px, pz, h, lx, lz) {
  const c = Math.cos(h), s = Math.sin(h);
  return [px + lx * c + lz * s, pz - lx * s + lz * c];
}
export function headingTo(dx, dz) {
  return Math.atan2(dx, dz);
}
