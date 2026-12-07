// Parque Maravilla's roller coasters (and the boat ride, which runs on the same machinery).
//  - a track is authored as a sequence of elements (straight, pitch transition, banked turn, loop, roll, top hat,
//    stall...) driven by heading / pitch / roll profiles along the heart line; the frame comes straight from those
//    angles, so loops and rolls are exact. A smooth closing curve brings each circuit back into its station.
//  - trains run on it with real 1-D physics: gravity along the track, rolling resistance, air drag; LSM launches,
//    lift hills (chain / cable), magnetic trim and block brakes, station tyres; two trains on the big coasters with
//    block logic (a train is only dispatched when the one ahead is clear; the final brakes hold a train while the
//    station is busy)
//  - riders: park visitors (parklife.js) and the player board at the station; the player rides with an on-board camera
// Ride statistics, waits, breakdowns and queues go through the attraction API (G.parkAttr) shared with flatrides.js.
import * as THREE from 'three';
import { G, clamp, lerp, pick } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { pkHeight, PK_Y, PK_EXTRA, PK_SPOTS, pathDist, ATTR, LAKE } from './park.js';
import { Ride } from './esmeraldatransit.js';
import { makeQueue, registerAttraction } from './attractions.js';

const D2R = Math.PI / 180, g = 9.81;
const mat = (c, r = 0.6, m = 0.2, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
const ease = (t) => t - Math.sin(2 * Math.PI * t) / (2 * Math.PI);          // 0..1, zero slope at both ends (shaped curvature)
const sstep = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
// trapezoid curvature: ramps in over the first `a` and out over the last `a` of the element (clothoid-like entries)
function trap(t, a = 0.22) {
  const A = 1 - a;   // area under the unit trapezoid
  if (t < a) return (t * t / (2 * a)) / A;
  if (t > 1 - a) { const u = 1 - t; return (A - u * u / (2 * a)) / A; }
  return (a / 2 + (t - a)) / A;
}

// the height gained by a pitch transition from p0 to p1 (average radius r), integrated exactly as Builder.run does it
function rise(p0, p1, r) {
  const L = Math.abs(p1 - p0) * r, n = Math.max(1, Math.round(L / 0.5)), ds = L / n; let y = 0, prev = 0;
  for (let i = 1; i <= n; i++) { const o = (p1 - p0) * trap(i / n, 0.3); y += Math.sin(p0 + (prev + o) / 2) * ds; prev = o; }
  return y;
}
// ================================================================== the track builder
// The cursor walks the heart line (about 1.1 m above the rails, through the riders' chests). yaw: heading as the
// game uses it (forward = (sin yaw, cos yaw)); pitch up positive; roll positive banks to the right.
class Builder {
  constructor(x, y, z, yaw) { this.c = { x, y, z, yaw, pitch: 0, roll: 0 }; this.P = []; this.zones = []; this.L = 0; this.push(); this.marks = {}; }
  push() { const c = this.c; this.P.push([c.x, c.y, c.z, c.yaw, c.pitch, c.roll]); }
  // run an element of length L. prof(t) returns offsets from the element's start: {yaw, pitch, roll, lat}
  run(L, prof) {
    const n = Math.max(1, Math.round(L / 0.5)), ds = L / n, c = this.c;
    const y0 = c.yaw, p0 = c.pitch, r0 = c.roll; let latPrev = 0, prev = prof(0);
    for (let i = 1; i <= n; i++) {
      const o = prof(i / n);
      const yaw = y0 + (o.yaw || 0), pitch = p0 + (o.pitch || 0), roll = o.roll === undefined ? r0 : r0 + o.roll;
      const ym = (y0 + (prev.yaw || 0) + yaw) / 2, pm = (p0 + (prev.pitch || 0) + pitch) / 2;
      const cp = Math.cos(pm);
      c.x += Math.sin(ym) * cp * ds; c.y += Math.sin(pm) * ds; c.z += Math.cos(ym) * cp * ds;
      const lat = o.lat || 0;
      if (lat !== latPrev) { const rx = -Math.cos(ym), rz = Math.sin(ym); c.x += rx * (lat - latPrev); c.z += rz * (lat - latPrev); latPrev = lat; }
      c.yaw = yaw; c.pitch = pitch; c.roll = roll; prev = o;
      this.push();
    }
    this.L += L; this.wrap();
    return this;
  }
  // keep the cursor's angles in (-π, π] (a loop ends at 2π, a roll at ±2π); Track unwraps the stored roll again
  wrap() { const c = this.c, w = (a) => Math.atan2(Math.sin(a), Math.cos(a)); c.yaw = w(c.yaw); c.pitch = w(c.pitch); c.roll = w(c.roll); }
  mark(k) { this.marks[k] = this.L; return this; }
  zone(kind, len, opts = {}) { const s0 = this.L + (opts.from || 0); this.zones.push({ kind, s0, s1: s0 + len, ...opts }); return this; }
  straight(L) { return this.run(L, () => ({})); }
  rollBy(d, L) { return this.run(L, (t) => ({ roll: d * ease(t) })); }
  rollTo(target, L) { const r0 = this.c.roll; return this.run(L, (t) => ({ roll: (target - r0) * ease(t) })); }
  // change pitch with an average radius r (shaped: gentle at the ends, tightest in the middle)
  pitchTo(target, r) { const d = target - this.c.pitch; return this.run(Math.abs(d) * r, (t) => ({ pitch: d * trap(t, 0.3) })); }
  // a banked turn: `angle` (+ left), average radius r, bank (deg, into the turn), optional pitch change dp (deg) over it
  turn(angle, r, bank = 0, dp = 0, rollEnd = null, ramp = 0.22) {
    const a = angle * D2R, L = Math.abs(a) * r, b = -Math.sign(a) * bank * D2R, re = rollEnd === null ? 0 : rollEnd * D2R, r0 = this.c.roll;
    // absolute roll: the bank b in the middle, blended from the entry roll r0 and out to the exit roll re
    const rr = Math.max(ramp, 0.08), R = (t) => { const e = sstep(0, rr, t) * (1 - sstep(1 - rr, 1, t)), base = lerp(r0, re, sstep(rr, 1 - rr, t)); return base + (b - base) * e; };
    return this.run(L, (t) => ({ yaw: a * trap(t, ramp), pitch: dp * D2R * ease(t), roll: R(t) - r0 }));
  }
  // a hill: up from the current pitch to `up` (deg), over the crest and down to `down`, back to level at the bottom:
  // the crest radius sets the airtime (small = floater / ejector)
  // (it comes back down to the height it started from: a straight on the steeper side makes up any difference)
  hill(up, rIn, rCrest, down, rOut, hold = 0) {
    const p0 = this.c.pitch, a = up * D2R, d = -down * D2R;
    const dz = rise(p0, a, rIn) + rise(a, d, rCrest) + rise(d, 0, rOut);
    this.pitchTo(a, rIn); if (dz < 0) this.straight(-dz / Math.sin(a)); if (hold) this.straight(hold);
    this.pitchTo(d, rCrest); if (hold) this.straight(hold); if (dz > 0) this.straight(dz / Math.sin(-d));
    return this.pitchTo(0, rOut);
  }
  // climb at `angle` until the heart line reaches height y (then crest over with radius rc)
  climbTo(y, angle, rIn, rc) {
    const a = angle * D2R, p0 = this.c.pitch;
    const L = Math.max(0, (y - this.c.y - rise(p0, a, rIn) - rise(a, 0, rc)) / Math.sin(a));   // the crest (radius rc) is the caller's
    this.pitchTo(a, rIn); this.straight(L);
    return this;
  }
  // descend at `angle` (deg below level) until the heart line is at y, then pull out with radius r
  diveTo(y, angle, rOut) {
    const a = -angle * D2R, pull = -rise(a, 0, rOut);
    const L = Math.max(0, (this.c.y - y - pull) / Math.sin(-a));
    this.straight(L); this.pitchTo(0, rOut);
    return this;
  }
  // vertical loop (teardrop: tightest at the top), shifted sideways by `side` m so it clears itself
  loop(r, side = 3) { return this.run(2 * Math.PI * r, (t) => ({ pitch: 2 * Math.PI * ease(t), lat: side * ease(t) })); }
  // the inverting hills: up at angle a (deg, entry radius rIn), over a crest of radius rc while rolling, down and out
  // (rOut). For a zero-g feel pick rc ≈ v²/g at the crest's speed.
  rollHill(a, rIn, rc, rOut, roll) {
    const A = a * D2R; this.pitchTo(A, rIn);
    this.run(2 * A * rc, (t) => ({ pitch: -2 * A * trap(t, 0.3), roll: roll(t) }));
    return this.pitchTo(0, rOut);
  }
  // zero-g roll: a full 360° roll over the crest
  zeroG(a, rIn, rc, rOut, dir = 1) { return this.rollHill(a, rIn, rc, rOut, (t) => dir * 2 * Math.PI * ease(t)); }
  // inline twist: straight and level while rolling 360°
  twist(L, dir = 1) { return this.run(L, (t) => ({ roll: dir * 2 * Math.PI * ease(t) })); }
  // zero-g stall: roll to inverted on the way up, hang upside down over the top, roll back the same way on the way down
  stall(a, rIn, rc, rOut, dir = 1) { return this.rollHill(a, rIn, rc, rOut, (t) => dir * Math.PI * (sstep(0, 0.3, t) + sstep(0.7, 1, t))); }
  // close the circuit: a smooth curve from here to (x, y, z) arriving with heading yaw, level, unbanked. With a lead,
  // the curve ends that far short of the point and a level straight runs in (so a whole train waits on the level)
  closeTo(x, y, z, yaw, tension = 0.5, lead = 0) {
    if (lead > 0) { this.closeTo(x - Math.sin(yaw) * lead, y, z - Math.cos(yaw) * lead, yaw, tension); return this.straight(lead); }
    const c = this.c, d = Math.hypot(x - c.x, z - c.z, y - c.y), m = d * tension * 2;
    this.closeFrom = { x: +c.x.toFixed(1), y: +c.y.toFixed(1), z: +c.z.toFixed(1), yawDeg: Math.round(c.yaw / D2R), pitchDeg: Math.round(c.pitch / D2R), rollDeg: Math.round(c.roll / D2R), L: Math.round(this.L), gap: Math.round(d) };
    const t0 = [Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch)], t1 = [Math.sin(yaw), 0, Math.cos(yaw)];
    const x0 = c.x, y0 = c.y, z0 = c.z;   // the curve's fixed start (the cursor moves along it below)
    const H = (u) => { const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2; return [h00 * x0 + h10 * m * t0[0] + h01 * x + h11 * m * t1[0], h00 * y0 + h10 * m * t0[1] + h01 * y + h11 * m * t1[1], h00 * z0 + h10 * m * t0[2] + h01 * z + h11 * m * t1[2]]; };
    let len = 0, pp = H(0); const N = 400; for (let i = 1; i <= N; i++) { const q = H(i / N); len += Math.hypot(q[0] - pp[0], q[1] - pp[1], q[2] - pp[2]); pp = q; }
    const n = Math.max(2, Math.round(len / 0.5)), r0 = c.roll;
    let prevP = [x0, y0, z0];
    for (let i = 1; i <= n; i++) {
      const p = H(i / n), dx = p[0] - prevP[0], dy = p[1] - prevP[1], dz = p[2] - prevP[2], hl = Math.hypot(dx, dz);
      c.x = p[0]; c.y = p[1]; c.z = p[2]; c.yaw = Math.atan2(dx, dz); c.pitch = Math.atan2(dy, hl); c.roll = r0 * (1 - ease(i / n));
      prevP = p; this.push();
    }
    c.yaw = yaw; c.pitch = 0; c.roll = 0;   // it arrives exactly level (a lead straight after it stays level)
    this.L += len;
    return this;
  }
  // rise or fall to height y over length L along a smooth S (no change of curvature at either end)
  glideTo(y, L) {
    const dy = y - this.c.y, n = Math.max(1, Math.round(L / 0.5)), p0 = this.c.pitch;
    const h = (A) => { let s = 0; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; s += Math.sin(p0 + A * (1 - Math.cos(2 * Math.PI * t)) / 2) * L / n; } return s; };
    let lo = -1.2, hi = 1.2; for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (h(mid) < dy) lo = mid; else hi = mid; }
    const A = (lo + hi) / 2;
    return this.run(L, (t) => ({ pitch: A * (1 - Math.cos(2 * Math.PI * t)) / 2 }));
  }
}

// ================================================================== a baked track: uniform samples, frames, lookups
const STEP = 0.5;
class Track {
  constructor(b, opts) {
    // resample the builder's points at a uniform arc length (the closing curve's points are uneven)
    const P = b.P, acc = [0];
    for (let i = 1; i < P.length; i++) { while (P[i][5] - P[i - 1][5] > Math.PI) P[i][5] -= 2 * Math.PI; while (P[i][5] - P[i - 1][5] < -Math.PI) P[i][5] += 2 * Math.PI; }
    for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
    const L = acc[acc.length - 1], n = Math.floor(L / STEP);
    this.L = n * STEP; this.n = n;
    const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), U = new Float32Array(n * 3), T = new Float32Array(n * 3);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = i * STEP * L / this.L; while (j < P.length - 2 && acc[j + 1] < s) j++;
      const f = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1), 0, 1), a = P[j], c = P[j + 1];
      X[i] = lerp(a[0], c[0], f); Y[i] = lerp(a[1], c[1], f); Z[i] = lerp(a[2], c[2], f);
      // the frame's up from the authored angles (roll interpolated, yaw/pitch at the nearer sample)
      const q = f < 0.5 ? a : c, yaw = q[3], pitch = q[4], roll = lerp(a[5], c[5], f);
      const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
      const t = [sy * cp, sp, cy * cp], u0 = [-sp * sy, cp, -sp * cy], r = [t[1] * u0[2] - t[2] * u0[1], t[2] * u0[0] - t[0] * u0[2], t[0] * u0[1] - t[1] * u0[0]];
      U[i * 3] = u0[0] * Math.cos(roll) + r[0] * Math.sin(roll); U[i * 3 + 1] = u0[1] * Math.cos(roll) + r[1] * Math.sin(roll); U[i * 3 + 2] = u0[2] * Math.cos(roll) + r[2] * Math.sin(roll);
    }
    // tangents from the actual curve; up re-orthogonalised against them
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n, c = (i + 1) % n;
      let tx = X[c] - X[a], ty = Y[c] - Y[a], tz = Z[c] - Z[a]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      T[i * 3] = tx; T[i * 3 + 1] = ty; T[i * 3 + 2] = tz;
      let ux = U[i * 3], uy = U[i * 3 + 1], uz = U[i * 3 + 2]; const d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz;
      const ul = Math.hypot(ux, uy, uz) || 1; U[i * 3] = ux / ul; U[i * 3 + 1] = uy / ul; U[i * 3 + 2] = uz / ul;
    }
    Object.assign(this, { X, Y, Z, U, T, zones: b.zones, marks: b.marks, ...opts });
  }
  idx(s) { s = ((s % this.L) + this.L) % this.L; const f = s / STEP, i = Math.floor(f); return [i % this.n, (i + 1) % this.n, f - i]; }
  // heart-line point, tangent, up at arc length s (written into the given vectors)
  frame(s, p, t, u) {
    const [i, j, f] = this.idx(s), X = this.X, Y = this.Y, Z = this.Z, T = this.T, U = this.U;
    p.set(lerp(X[i], X[j], f), lerp(Y[i], Y[j], f), lerp(Z[i], Z[j], f));
    if (t) t.set(lerp(T[i * 3], T[j * 3], f), lerp(T[i * 3 + 1], T[j * 3 + 1], f), lerp(T[i * 3 + 2], T[j * 3 + 2], f)).normalize();
    if (u) u.set(lerp(U[i * 3], U[j * 3], f), lerp(U[i * 3 + 1], U[j * 3 + 1], f), lerp(U[i * 3 + 2], U[j * 3 + 2], f)).normalize();
  }
  ty(s) { const [i, j, f] = this.idx(s); return lerp(this.T[i * 3 + 1], this.T[j * 3 + 1], f); }
}

// ================================================================== meshes: rails, spine, ties, supports
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _sv = new THREE.Vector3(1, 1, 1);
// sweep a circle (or a box) of radius rad along the track, offset (ox right, oy up) from the heart line
function sweep(tr, ox, oy, rad, sides = 6, box = null) {
  const n = tr.n, pos = [], idx = [], ring = box ? 4 : sides;
  for (let i = 0; i <= n; i++) {
    tr.frame(i * STEP, _p, _t, _u); _r.crossVectors(_t, _u);   // right
    const cx = _p.x + _r.x * ox + _u.x * oy, cy = _p.y + _r.y * ox + _u.y * oy, cz = _p.z + _r.z * ox + _u.z * oy;
    for (let k = 0; k < ring; k++) {
      let a, b;
      if (box) { const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]][k]; a = corners[0] * box[0]; b = corners[1] * box[1]; }
      else { const ang = k / ring * Math.PI * 2; a = Math.cos(ang) * rad; b = Math.sin(ang) * rad; }
      pos.push(cx + _r.x * a + _u.x * b, cy + _r.y * a + _u.y * b, cz + _r.z * a + _u.z * b);
    }
    if (i < n) for (let k = 0; k < ring; k++) { const a = i * ring + k, b = i * ring + (k + 1) % ring, c = a + ring, d = b + ring; idx.push(a, c, b, b, c, d); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}
function buildTrackMesh(tr, st) {
  const grp = new THREE.Group(); grp.userData.noBatch = true;
  const railM = mat(st.rail, 0.35, 0.6), spineM = mat(st.spine, 0.45, 0.5), add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; o.userData.noBatch = true; grp.add(o); return o; };
  const g2 = st.gauge / 2, drop = 1.1;   // rails sit 1.1 m below the heart line
  if (st.kind === 'flume') {
    // a U-shaped water channel: floor, two walls, and the water sheet inside
    add(sweep(tr, 0, -drop - 0.25, 0, 0, [1.3, 0.12]), spineM);
    for (const s of [-1, 1]) add(sweep(tr, s * 1.3, -drop + 0.3, 0, 0, [0.1, 0.62]), spineM);
    const w = add(sweep(tr, 0, -drop + 0.05, 0, 0, [1.2, 0.02]), mat(0x3d8fb5, 0.05, 0.1, { transparent: true, opacity: 0.8 }));
    w.castShadow = false;
  } else {
    for (const s of [-1, 1]) add(sweep(tr, s * g2, -drop, st.railR || 0.11, 7), railM);
    if (st.kind === 'ibox') for (const s of [-1, 1]) add(sweep(tr, s * g2, -drop - 0.32, 0, 0, [0.08, 0.28]), spineM);   // hybrid: I-box rails (steel on the wooden-style structure)
    else if (st.spineBox) add(sweep(tr, 0, -drop - 0.55, 0, 0, st.spineBox), spineM);
    else add(sweep(tr, 0, -drop - 0.5, st.spineR || 0.34, 8), spineM);
    // cross ties (instanced)
    const ties = Math.floor(tr.L / 1.6), tg = new THREE.BoxGeometry(1, 1, 1), tim = new THREE.InstancedMesh(tg, spineM, ties);
    for (let i = 0; i < ties; i++) {
      tr.frame(i * 1.6, _p, _t, _u); _r.crossVectors(_t, _u);
      _m4.makeBasis(_r, _u, _t); _q.setFromRotationMatrix(_m4);
      _p.addScaledVector(_u, -drop - (st.kind === 'ibox' ? 0.3 : 0.25));
      _sv.set(st.gauge + 0.1, st.kind === 'ibox' ? 0.5 : 0.16, 0.16); _m4.compose(_p, _q, _sv); tim.setMatrixAt(i, _m4);
    }
    tim.castShadow = true; tim.userData.noBatch = true; grp.add(tim);
  }
  // LED strips along the spine for the night (parklife.js turns their glow up after dark)
  if (st.led) { const led = add(sweep(tr, 0, -drop - (st.kind === 'flume' ? 0.2 : 0.12), 0.035, 4), new THREE.MeshStandardMaterial({ color: st.led, emissive: st.led, emissiveIntensity: 0.15 })); led.castShadow = false; (G.pkGlow || (G.pkGlow = [])).push(led.material); }
  return grp;
}
// supports: columns from the ground up to the track (or a gantry beside it where the track is upside down / steep),
// wooden bents (posts + cross bracing) for the hybrid; each one a collider; none on a footpath
function buildSupports(tr, st, key) {
  const cols = [], beams = [], wood = [];
  const ground = (x, z) => (st.groundFn ? st.groundFn(x, z) : pkHeight(x, z));
  const freeAt = (x, z) => { const [d, hw] = pathDist(x, z); if (d < hw + 1.4) return false; return !(st.noSupport && st.noSupport(x, z)); };
  const every = st.supportEvery || 9;
  for (let s = 4; s < tr.L; s += every) {
    tr.frame(s, _p, _t, _u); _r.crossVectors(_t, _u);
    if (st.skipSupport && st.skipSupport(s)) continue;
    const bx = _p.x - _u.x * 1.75, by = _p.y - _u.y * 1.75, bz = _p.z - _u.z * 1.75;   // under the spine
    const gy = ground(bx, bz); if (by - gy < 1.4 && _u.y > 0.5) continue;           // at grade: on the ground (a footing in the mesh)
    if (_u.y > 0.55 && Math.abs(_t.y) < 0.85) {
      if (!freeAt(bx, bz)) continue;
      if (st.wood) { for (const sd of [-1, 1]) { const x = bx + _r.x * sd * 1.6, z = bz + _r.z * sd * 1.6; wood.push([x, gy, z, by - gy + 0.2]); } beams.push([bx, by - 0.1, bz, 3.6, Math.atan2(_r.x, _r.z)]); }
      else cols.push([bx, gy, bz, by - gy + 0.2, st.colR || 0.45]);
    } else {
      // gantry: a column to one side and a level arm across to the spine (the spine is under the rails when the
      // track is upright, over them when it is upside down, behind them when it is vertical: the arm never crosses the rails)
      for (const sd of [1, -1]) {
        // sideways, level: perpendicular to the track's horizontal direction (or along its right where it is vertical)
        let hx = _t.x, hz = _t.z, hl = Math.hypot(hx, hz), px, pz;
        if (hl > 0.2) { px = -hz / hl; pz = hx / hl; } else { const rl = Math.hypot(_r.x, _r.z) || 1; px = _r.x / rl; pz = _r.z / rl; }
        const x = bx + px * sd * 3.4, z = bz + pz * sd * 3.4;
        if (!freeAt(x, z)) continue;
        const top = by, gy2 = ground(x, z);
        if (top - gy2 < 2) break;
        cols.push([x, gy2, z, top - gy2 + 0.25, (st.colR || 0.45) * 0.85]);
        beams.push([(x + bx) / 2, top, (z + bz) / 2, Math.hypot(x - bx, z - bz) + 0.6, Math.atan2(x - bx, z - bz)]);
        break;
      }
    }
  }
  const grp = new THREE.Group(); grp.userData.noBatch = true;
  const sm = mat(st.support, 0.55, st.wood ? 0 : 0.45);
  if (cols.length) {
    const cg = new THREE.CylinderGeometry(1, 1, 1, 8); cg.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(cg, sm, cols.length);
    cols.forEach(([x, y, z, h, r], i) => { _sv.set(r, h, r); _p.set(x, y, z); _m4.compose(_p, _q.identity(), _sv); im.setMatrixAt(i, _m4); G.static.add({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, minY: y - 1, maxY: y + h, prop: true }); });
    im.castShadow = true; im.receiveShadow = true; im.userData.noBatch = true; grp.add(im);
  }
  if (beams.length) {
    const bg = new THREE.BoxGeometry(1, 0.5, 0.5), im = new THREE.InstancedMesh(bg, sm, beams.length), up = new THREE.Vector3(0, 1, 0);
    beams.forEach(([x, y, z, L, a], i) => { _q.setFromAxisAngle(up, a + Math.PI / 2); _sv.set(L, 1, 1); _p.set(x, y, z); _m4.compose(_p, _q, _sv); im.setMatrixAt(i, _m4); });
    im.castShadow = true; im.userData.noBatch = true; grp.add(im);
  }
  if (wood.length) {
    // wooden bents: two posts per bent (above), horizontal ledgers every 3 m and X bracing between the posts
    const wm = mat(st.support, 0.85, 0), pg = new THREE.BoxGeometry(0.3, 1, 0.3); pg.translate(0, 0.5, 0);
    const pim = new THREE.InstancedMesh(pg, wm, wood.length);
    wood.forEach(([x, y, z, h], i) => { _sv.set(1, h, 1); _p.set(x, y, z); _m4.compose(_p, _q.identity(), _sv); pim.setMatrixAt(i, _m4); G.static.add({ minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2, minY: y - 1, maxY: y + h, prop: true }); });
    pim.castShadow = true; pim.userData.noBatch = true; grp.add(pim);
    const brace = [];
    for (let i = 0; i + 1 < wood.length; i += 2) {
      const [x0, y0, z0, h0] = wood[i], [x1, , z1] = wood[i + 1], len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
      for (let yy = 2.5; yy < h0 - 1; yy += 3.2) { brace.push([(x0 + x1) / 2, y0 + yy, (z0 + z1) / 2, len, ang, 0]); brace.push([(x0 + x1) / 2, y0 + yy + 1.6, (z0 + z1) / 2, Math.hypot(len, 3.2), ang, Math.atan2(3.2, len)]); }
    }
    if (brace.length) {
      const bg = new THREE.BoxGeometry(1, 0.16, 0.12), bim = new THREE.InstancedMesh(bg, wm, brace.length), e = new THREE.Euler();
      brace.forEach(([x, y, z, L, a, tilt], i) => { e.set(0, a - Math.PI / 2, tilt, 'YXZ'); _q.setFromEuler(e); _sv.set(L, 1, 1); _p.set(x, y, z); _m4.compose(_p, _q, _sv); bim.setMatrixAt(i, _m4); });
      bim.userData.noBatch = true; grp.add(bim);
    }
  }
  return grp;
}

// ================================================================== trains
function carModel(st, front, rows, seatsPerRow) {
  const g = new THREE.Group(), body = mat(st.car, 0.35, 0.4), dark = mat(0x1d2024, 0.5, 0.5), seatM = mat(st.seat || 0x23262b, 0.7, 0.1), barM = mat(st.bar || 0xe8b730, 0.4, 0.6);
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const L = st.carLen, W = seatsPerRow * 0.62 + 0.35;
  // origin: on the heart line; the floor 0.85 m below it, wheels on the rails at -1.1
  add(new THREE.BoxGeometry(W, 0.3, L - 0.3), dark, 0, -0.95, 0);                  // chassis
  if (st.kind === 'flume') {
    const hull = add(new THREE.BoxGeometry(2.1, 0.75, L), body, 0, -0.65, 0); hull.material = body;
    add(new THREE.BoxGeometry(2.2, 0.12, L + 0.1), mat(0x6b4a2a, 0.8, 0), 0, -0.25, 0);   // gunwale
  } else {
    add(new THREE.BoxGeometry(W, 0.55, L - 0.4), body, 0, -0.55, 0);                 // tub
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.35, L - 0.5), body, s * (W / 2 - 0.04), -0.15, 0);   // side walls
  }
  if (front) {
    const nose = add(new THREE.ConeGeometry(W * 0.55, st.nose || 1.4, 8), body, 0, -0.55, L / 2 + (st.nose || 1.4) / 2 - 0.2); nose.rotation.x = Math.PI / 2; nose.scale.set(1, 1, 0.55);
    if (st.fin) add(new THREE.BoxGeometry(0.06, 0.6, 1.4), body, 0, -0.1, L / 2 + 0.2);
  }
  for (const s of [-1, 1]) for (const zz of [-L / 2 + 0.45, L / 2 - 0.45]) add(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 10), dark, s * (st.gauge / 2), -1.1, zz).rotation.z = Math.PI / 2;
  // seats + restraints: lap bars (family / airtime), over-the-shoulder for the inverting coasters
  const seatPos = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < seatsPerRow; c++) {
    const x = (c - (seatsPerRow - 1) / 2) * 0.62, z = L / 2 - 0.75 - r * (L - 0.6) / rows;
    add(new THREE.BoxGeometry(0.52, 0.12, 0.5), seatM, x, -0.72, z);
    add(new THREE.BoxGeometry(0.52, 0.7, 0.1), seatM, x, -0.35, z - 0.27);
    if (st.otsr) { const b = add(new THREE.TorusGeometry(0.2, 0.05, 6, 10, Math.PI), barM, x, -0.05, z - 0.02); b.rotation.set(0, Math.PI / 2, 0); }
    else add(new THREE.BoxGeometry(0.5, 0.06, 0.06), barM, x, -0.42, z + 0.2);
    seatPos.push([x, -1.25, z]);   // a seated rider's root (thighs 0.67 above it): sits on the cushion
  }
  return { g, seatPos };
}
export class CoasterCar extends Ride {
  constructor(co, i, front) {
    const { g, seatPos } = carModel(co.st, front, co.st.rows, co.st.perRow);
    super(co.name, 'coaster:' + co.key, g, seatPos, 2.2, 0);
    this.coaster = co; this.quiet = true; this.isCoasterCar = true; this.idx = i; this.thrill = 0; this.camDist = 9; this.camH = 3;
    this.root.userData.noBatch = true;
  }
  ridePrompt(I) { coasterPrompt(this, I); }
}

// ================================================================== a coaster at runtime
const COASTERS = [];
const BOARD_FROM = new Map();   // person -> boarding info
class Coaster {
  constructor(key, def, dry = false) {
    this.key = key; this.def = def; this.name = def.name; this.st = def.style; this.dry = dry;
    const b = def.build();
    this.tr = new Track(b, {}); this.closeFrom = b.closeFrom;
    this.stationS = b.marks.stop;           // where a train stops in the station (its front car)
    this.blockS = b.marks.block || 60;      // a train ahead must be past here before the next one leaves
    this.brakeS = b.marks.final;            // final brakes start (hold point)
    // station drive tyres: from the end of the final brakes round the closing curve to the stop point, and from the
    // stop point to the first lift / launch / tyres, so a train always creeps in and out of the station
    const zs = this.tr.zones, L = this.tr.L;
    const fin = zs.filter((z) => z.kind === 'brake' && z.s0 >= this.brakeS - 0.1).sort((p, q) => p.s0 - q.s0)[0];
    zs.push({ kind: 'tyres', s0: fin ? fin.s1 : this.brakeS, s1: L - 15, v: def.homeV || 5 });
    zs.push({ kind: 'tyres', s0: L - 15, s1: L + 0.01, v: 2.5 });
    zs.push({ kind: 'tyres', s0: 0, s1: this.stationS, v: 2.5 });
    const next = zs.filter((z) => z.s0 > this.stationS + 0.1).sort((p, q) => p.s0 - q.s0)[0];
    zs.push({ kind: 'tyres', s0: this.stationS - 0.5, s1: next ? next.s0 : this.stationS + 20, v: 2 });
    const scene = G.scene;
    if (dry) { this.trains = [{ cars: new Array(this.st.cars).fill(null), s: this.stationS, v: 0 }]; return; }   // physics only (tuning)
    this.track = buildTrackMesh(this.tr, this.st); scene.add(this.track);
    this.supports = buildSupports(this.tr, this.st, key); scene.add(this.supports);
    this.trains = [];
    const nT = def.trains || 1;
    for (let k = 0; k < nT; k++) {
      const cars = []; for (let i = 0; i < this.st.cars; i++) cars.push(new CoasterCar(this, i, i === 0));
      const back = (k - 1) * (this.st.cars * (this.st.carLen + 0.25) + 16);
      const tr = { cars, s: k === 0 ? this.stationS : this.brakeS + 12 - back, v: 0, mode: k === 0 ? 'load' : 'hold', t: k === 0 ? 8 : 0, id: k, riders: 0, launched: false, lap: k === 0 ? null : { t0: 0, vmax: 0, gmax: 1, gmin: 1, air: 0 } };
      this.trains.push(tr);
    }
    this.stats = { rides: 0, riders: 0, vmax: 0, gmax: 0, gmin: 9, airtime: 0, lastLap: null };
    this.placeTrains();
  }
  carS(tr, i) { return tr.s - i * (this.st.carLen + 0.25); }
  placeTrains() {
    for (const tr of this.trains) tr.cars.forEach((c, i) => {
      const s = this.carS(tr, i);
      this.tr.frame(s, _p, _t, _u); _r.crossVectors(_u, _t);   // local x (left) = up × forward
      _m4.makeBasis(_r, _u, _t); c.root.quaternion.setFromRotationMatrix(_m4); c.root.position.copy(_p);
      c.pos.copy(_p); c.heading = Math.atan2(_t.x, _t.z); c.v = tr.v; c.vx = _t.x * tr.v; c.vz = _t.z * tr.v;
      c.thrill = tr.thrill || 0;
    });
  }
  // physics for one train over dt (substepped)
  stepTrain(tr, dt) {
    const n = tr.cars.length, sp = this.st.carLen + 0.25, drag = this.st.drag || 0.0004, roll = this.st.rolling || 0.12;
    const sub = Math.max(1, Math.ceil(Math.abs(tr.v) * dt / 0.6)), h = dt / sub;
    for (let k = 0; k < sub; k++) {
      let ty = 0; for (let i = 0; i < n; i++) ty += this.tr.ty(tr.s - i * sp); ty /= n;
      let a = -g * ty - Math.sign(tr.v) * (roll + drag * tr.v * tr.v);
      const s = ((tr.s % this.tr.L) + this.tr.L) % this.tr.L;
      for (const z of this.tr.zones) {
        if (s < z.s0 || s > z.s1) continue;
        if (z.kind === 'launch' && tr.v < z.v) { a = Math.max(a, z.a); if (!tr.launched) { tr.launched = true; if (this.nearPlayer(300)) SFX.engine && 0; launchFx(this, tr); } }
        if (z.kind === 'lift' && tr.v < z.v) { tr.v = Math.min(z.v, tr.v + 4 * h); a = Math.max(0, a); }
        if (z.kind === 'trim' && tr.v > z.v) a = Math.min(a, -z.a);
        if (z.kind === 'tyres') { const want = z.v; a = clamp((want - tr.v) * 2.5, -(z.dec || 4), 3); }
        if (z.kind === 'brake') { const want = tr.mode === 'hold' ? 0 : z.v; if (tr.v > want) a = Math.min(a, -z.a); else if (tr.mode !== 'hold') a = Math.max(a, Math.min(1.5, (want - tr.v) * 2)); if (tr.mode === 'hold' && tr.v < 0.3) { tr.v = 0; a = 0; } }   // (drive tyres in the brake run move a stopped train on)
      }
      if (tr.mode === 'hold' && tr.v < 4 && !this.tr.zones.some((z) => z.kind === 'lift' && s >= z.s0 && s <= z.s1)) { a = Math.min(a, -3); if (tr.v < 0.2) { tr.v = 0; a = 0; } }
      tr.v += a * h; if (tr.v < 0 && !this.st.reverses) tr.v = Math.max(tr.v, -0.5);
      tr.s += tr.v * h;
      // forces on the riders (front car): normal g along up, lateral along right, for stats and the riders' reactions
      tr.acc = a;
    }
    tr.s = ((tr.s % this.tr.L) + this.tr.L) % this.tr.L;
  }
  nearPlayer(r) { const pp = G.player.vehicle ? G.player.vehicle.pos : G.player.pos; return Math.hypot(pp.x - this.tr.X[0], pp.z - this.tr.Z[0]) < r + 600; }
  // the vertical (along up) and lateral g a rider at arc length s feels at speed v
  gAt(s, v) {
    this.tr.frame(s - 1, _p, _t, null); const p0 = _p.clone(), t0 = _t.clone(); this.tr.frame(s + 1, _p, _t, _u);
    const k = _t.clone().sub(t0).multiplyScalar(1 / 2);   // curvature vector (dT/ds)
    const acc = k.multiplyScalar(v * v); acc.y += g;      // what the seat pushes with, per unit mass
    void p0; _r.crossVectors(_t, _u);
    return [acc.dot(_u) / g, acc.dot(_r) / g];
  }
  ahead(from, to) { return ((to - from) % this.tr.L + this.tr.L) % this.tr.L; }
  update(dt) {
    const att = this.att;
    const loading = this.trains.find((o) => o.mode === 'load');
    for (const tr of this.trains) {
      // the train ahead (nearest in the direction of travel)
      let other = null, gap = 1e9;
      for (const o of this.trains) { if (o === tr) continue; const d = this.ahead(tr.s, o.s); if (d < gap) { gap = d; other = o; } }
      if (tr.mode === 'load') {
        tr.v = 0; tr.s = this.stationS; tr.t -= dt;
        if (att) att.loadStep(this, tr, dt);
        const blocked = other && other.mode !== 'load' && this.ahead(this.stationS, other.s) < this.blockS;
        if (tr.t <= 0 && !blocked && att && att.canDispatch(this, tr)) { tr.mode = 'run'; tr.launched = false; tr.lap = { t0: G.time, vmax: 0, gmax: 0, gmin: 9, air: 0 }; tr.v = this.st.dispatchV || 1.5; this.stats.rides++; tr.riders = att.riderCount(tr); this.stats.riders += tr.riders; SFX.click && SFX.click(); }
      } else {
        // the block in front of the station: hold on the final brakes while another train is in the station
        // and keep a safe gap behind the train ahead anywhere on the circuit (boats on the flume)
        const inFinal = this.ahead(this.brakeS, tr.s) < this.ahead(this.brakeS, this.stationS);
        const tooClose = other && other.mode !== 'load' && gap < this.st.cars * (this.st.carLen + 0.25) + 14 && tr.v < 4;
        if ((inFinal && loading && loading !== tr) || tooClose) tr.mode = 'hold'; else if (tr.mode === 'hold') tr.mode = 'run';
        this.stepTrain(tr, dt);
        if (tr.lap) { const [gv] = this.gAt(tr.s, tr.v); tr.lap.vmax = Math.max(tr.lap.vmax, tr.v); tr.lap.gmax = Math.max(tr.lap.gmax, gv); tr.lap.gmin = Math.min(tr.lap.gmin, gv); if (gv < 0.25) tr.lap.air += dt; tr.thrill = clamp(Math.max(Math.abs(gv - 1) - 0.6, tr.v / 30 - 0.4), 0, 1); }
        // arrival: the train has come round past the stop point while slow → load
        const toStop = this.ahead(tr.s, this.stationS);
        if (toStop < 1.5 && tr.v < 3 && tr.lap) {
          tr.mode = 'load'; tr.s = this.stationS; tr.v = 0; tr.t = this.def.dwell || 20; tr.thrill = 0;
          const L = tr.lap; L.time = G.time - L.t0; if (L.t0) this.stats.lastLap = L; this.stats.vmax = Math.max(this.stats.vmax, L.vmax); this.stats.gmax = Math.max(this.stats.gmax, L.gmax); this.stats.gmin = Math.min(this.stats.gmin, L.gmin); this.stats.airtime = L.air;
          tr.lap = null;
          if (att) att.unload(this, tr);
        }
      }
    }
    this.placeTrains();
  }
}
// a puff of light and a whine at the launch (the LSM fins glow for a moment)
function launchFx(co, tr) {
  if (co.fx) { co.fx.material.emissiveIntensity = 2.5; co.fxT = 1.2; }
  const pp = G.player.vehicle ? G.player.vehicle.pos : G.player.pos;
  if (Math.hypot(pp.x - tr.cars[0].pos.x, pp.z - tr.cars[0].pos.z) < 260 && SFX.boost) SFX.boost();
  co.lastLaunch = G.time;
}

// ================================================================== riding (the player)
const POV = { yaw: 0, pitch: 0, mode: 'pov', prevYaw: 0, prevPitch: 0 };
function coasterPrompt(car, I) {
  const co = car.coaster, tr = co.trains.find((t) => t.cars.includes(car));
  if (tr.mode === 'load') UI.prompt(`🎢 <b>${co.name}</b> • ${co.att ? co.att.loadText(co, tr) : 'loading'}  •  <b>C</b> camera`);
  else UI.prompt(`🎢 <b>${co.name}</b>  ${Math.round(tr.v * 3.6)} km/h  •  <b>C</b> camera${co.def.skip ? '  •  <b>Space</b> skip to the end' : ''}`);
  if (I.pressed('KeyC')) POV.mode = POV.mode === 'pov' ? 'chase' : 'pov';
  if (co.def.skip && tr.mode !== 'load' && I.pressed('Space')) { tr.s = co.brakeS + 2; tr.v = 6; }
}
// the on-board camera: from the rider's eyes, looking down the track (mouse looks around, within limits)
function coasterCam(camera) {
  const P = G.player, v = P.vehicle;
  if (!v || !v.isCoasterCar) return false;
  const dy = G.camYaw - POV.prevYaw, dp = G.camPitch - POV.prevPitch; POV.prevYaw = G.camYaw; POV.prevPitch = G.camPitch;
  POV.yaw = clamp(POV.yaw + dy, -1.7, 1.7); POV.pitch = clamp(POV.pitch + dp, -0.9, 0.7);
  const seat = v.seatPos[P.seat];
  const m = v.root.matrixWorld;
  if (POV.mode === 'pov') {
    const eye = new THREE.Vector3(seat[0], seat[1] + 1.75, seat[2] + 0.05).applyMatrix4(m);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const look = new THREE.Vector3(Math.sin(POV.yaw) * Math.cos(POV.pitch), Math.sin(POV.pitch), Math.cos(POV.yaw) * Math.cos(POV.pitch)).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    camera.position.copy(eye); camera.up.copy(up); camera.lookAt(eye.clone().add(look));
    camera.fov += (78 - camera.fov) * 0.1; camera.near = 0.1; camera.updateProjectionMatrix();
  } else {
    const q = new THREE.Quaternion().setFromRotationMatrix(m), back = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const tgt = v.root.position.clone().add(new THREE.Vector3(0, 1, 0));
    const eye = tgt.clone().addScaledVector(back, 14).add(new THREE.Vector3(0, 5, 0));
    camera.position.lerp(eye, 0.2); camera.up.set(0, 1, 0); camera.lookAt(tgt);
    camera.fov += (65 - camera.fov) * 0.1; camera.updateProjectionMatrix();
  }
  return true;
}

// ================================================================== the layouts
// styles: colours, train size, restraints, track shape, physics
const STYLES = {
  velocity: { kind: 'steel', gauge: 1.2, rail: 0xd8dde3, spine: 0xc81e2e, spineBox: [0.42, 0.42], support: 0xeeeeee, colR: 0.6, car: 0xc81e2e, bar: 0x222222, seat: 0x1b1b1f, cars: 5, carLen: 2.6, rows: 2, perRow: 2, nose: 3.2, fin: true, drag: 0.00022, rolling: 0.1, led: 0xff3b3b, otsr: false, supportEvery: 10 },
  coloso:   { kind: 'steel', gauge: 1.2, rail: 0xf2f2f2, spine: 0x1d5fbf, support: 0x1d5fbf, colR: 0.75, car: 0xf4f4f0, bar: 0xffb300, cars: 8, carLen: 2.4, rows: 1, perRow: 4, nose: 1.4, drag: 0.00035, rolling: 0.11, led: 0x37a3ff, supportEvery: 11 },
  tormenta: { kind: 'steel', gauge: 1.2, rail: 0x2c3138, spine: 0x2c3138, support: 0x6b7a3a, colR: 0.5, car: 0x3d6b4a, bar: 0xd6a020, cars: 5, carLen: 2.5, rows: 2, perRow: 2, nose: 1.8, drag: 0.0004, rolling: 0.11, led: 0x4dffb0, otsr: false, supportEvery: 8 },
  hybrid:   { kind: 'ibox', gauge: 1.1, rail: 0x7b2cbf, spine: 0x7b2cbf, support: 0x8a6a46, wood: true, car: 0x7b2cbf, bar: 0xffd23f, cars: 6, carLen: 2.4, rows: 2, perRow: 2, nose: 1.2, drag: 0.0004, rolling: 0.12, led: 0xc77dff, otsr: false, supportEvery: 5 },
  raton:    { kind: 'steel', gauge: 0.9, rail: 0xffd23f, spine: 0xff6b9a, spineR: 0.22, support: 0x5ac8fa, colR: 0.25, car: 0xff6b9a, bar: 0x5ac8fa, cars: 4, carLen: 1.7, rows: 1, perRow: 2, nose: 0.9, drag: 0.0008, rolling: 0.12, led: 0xffe066, supportEvery: 5 },
  rio:      { kind: 'flume', gauge: 1.3, rail: 0x7d7468, spine: 0x8d8478, support: 0x6b5d4a, colR: 0.5, car: 0xe8973a, bar: 0x6b4a2a, cars: 1, carLen: 5.6, rows: 3, perRow: 3, nose: 1.6, drag: 0.004, rolling: 0.25, supportEvery: 7 },
};
const W_ = -Math.PI / 2, E_ = Math.PI / 2, N_ = Math.PI, S_ = 0;
const H0 = PK_Y + 1.9;   // heart line in a station (rails 0.8 m above the ground)
export const LAYOUTS = {
  // VERANO VELOCITY: the park's record breaker. A 240 m LSM launch to 268 km/h, the record straight, a climb to
  // 90 m into a banked U-turn high over the park, a long dive back to the ground, a camelback, trims, brakes and
  // a slow turn home to the station.
  velocity: {
    name: 'VERANO VELOCITY', style: STYLES.velocity, trains: 2, dwell: 22, skip: true, homeV: 8,
    build: () => {
      const x0 = -1560, b = new Builder(x0, H0, -2400, W_);
      b.straight(8).mark('stop').straight(26).zone('tyres', 34, { v: 2 }).mark('block');
      b.straight(10);
      b.zone('launch', 240, { v: 74.5, a: 11.8 }).straight(240);   // 0–268 km/h in about 6.5 s
      b.straight(40);                                               // the record straight, past the grandstand
      b.climbTo(PK_Y + 88, 24, 400, 300).pitchTo(0, 300);           // up to 90 m (ejector airtime over the crest)
      b.turn(180, 104, 66, 0, null, 0.12);                          // the big banked U-turn, 90 m up
      b.pitchTo(-24 * D2R, 300).diveTo(PK_Y + 4, 24, 520);          // the long dive back to the ground
      b.pitchTo(14 * D2R, 180).zone('trim', 140, { v: 24, a: 8, from: 34 });   // camelback (floater airtime), trims on its far side
      b.pitchTo(-14 * D2R, 280).pitchTo(0, 180).straight(23);
      b.mark('final').zone('brake', 80, { v: 6, a: 9 }).glideTo(H0, 80);   // brakes, easing down to station height
      b.turn(180, 115, 14, 0);                                      // the slow turn home
      b.closeTo(x0, H0, -2400 + 0.001, W_, 0.5, 6);     // the last 6 m level: the whole train waits on the level
      return b;
    },
  },
  // COLOSO: giga coaster. A cable lift to a 102 m (335 ft) crest, an 82° first drop, a 40° airtime hill, a climb into
  // a high overbanked turnaround at the west end, hills of 36° and 26° on the way back, two bunny hops, trims, brakes.
  coloso: {
    name: 'COLOSO', style: STYLES.coloso, trains: 2, dwell: 24, skip: true, homeV: 6,
    build: () => {
      const x0 = -1750, b = new Builder(x0, H0, -1660, W_);
      b.straight(6).mark('stop').straight(30);
      b.zone('lift', 190, { v: 7.5 }).mark('block');
      b.climbTo(PK_Y + 102, 42, 30, 24).pitchTo(0, 24);
      b.pitchTo(-82 * D2R, 16).diveTo(PK_Y + 2.2, 82, 100);        // the 82° first drop
      b.straight(10).hill(40, 70, 90, 40, 95);                      // first airtime hill
      b.pitchTo(35 * D2R, 80).straight(40);                         // up into the turnaround...
      b.turn(180, 45, 100, -70, null, 0.2);                         // ...overbanked to 100°, cresting halfway round
      b.diveTo(PK_Y + 2.5, 35, 95);
      b.hill(36, 70, 80, 36, 80).hill(26, 60, 75, 26, 70);
      for (let i = 0; i < 2; i++) b.hill(10, 80, 90, 10, 80);       // bunny hops (floater airtime)
      b.zone('trim', 50, { v: 12, a: 6 }).straight(36);
      b.mark('final').zone('brake', 60, { v: 5, a: 7 }).glideTo(H0, 60);   // brakes, easing down to station height
      b.turn(180, 43, 10, 0);
      b.closeTo(x0, H0, -1660 + 0.001, W_, 0.5);
      return b;
    },
  },
  // TORMENTA: built to the published element sequence and statistics of Jurassic World VelociCoaster (two LSM
  // launches, 0–80 and 0–113 km/h, a twisted top hat of about 47 m with an 80° drop, four inversions: an inverted
  // dive, a zero-g stall, a zero-g roll over the water and a final inline twist). Original storm theme; the geometry
  // is reconstructed from those figures to fit this site, not surveyed from the real ride.
  tormenta: {
    name: 'TORMENTA', style: STYLES.tormenta, trains: 2, dwell: 20, skip: true, homeV: 5,
    build: () => {
      const x0 = -2040, z0 = -1950, b = new Builder(x0, H0, z0, N_);
      b.straight(6).mark('stop').straight(20).mark('block');
      b.zone('launch', 56, { v: 22.3, a: 9.3 }).straight(56);                         // launch 1: 0–80 km/h
      b.turn(90, 34, 40, 16).pitchTo(0, 50);                                          // rising left turn
      b.pitchTo(-6 * D2R, 60).rollBy(-Math.PI, 26).pitchTo(-10 * D2R, 50).rollBy(-Math.PI, 26).pitchTo(0, 60);   // inversion 1: the inverted dive (back to grade, not below it)
      b.turn(180, 38, 55, 0);                                                         // the low swoop
      b.straight(10);
      b.zone('launch', 70, { v: 32.8, a: 13 }).straight(40.4);                        // launch 2: 0–118 km/h (the LSMs carry on up the hat; a little over the
                                                                                      // real 113 so the train clears the longer, gentler twisting crest; the
                                                                                      // straight is 30 m shorter so the drop lands where it always did)
      b.pitchTo(80 * D2R, 38);                                                        // up the top hat...
      // ...a long twisting crest: a quarter turn over 61 m, its curvature easing in and out (gentle where the train is
      // fast, tightest only at the very top where it is slowest: about 39 km/h over the top)
      b.run(160 * D2R * 22, (t) => ({ pitch: -160 * D2R * ease(t), yaw: -Math.PI / 2 * ease(t) }));
      b.diveTo(PK_Y + 2.4, 80, 38);                                                   // the 80° drop
      b.turn(-90, 50, 66, 0);
      b.stall(30, 60, 50, 60, 1);                                                     // inversion 2: zero-g stall
      b.pitchTo(28 * D2R, 50).straight(6).turn(160, 40, 112, -56, null, 0.2).pitchTo(0, 50);   // the high overbanked turn
      b.straight(60).zeroG(20, 60, 70, 60, -1);                                       // inversion 3: zero-g roll over the lake
      b.turn(110, 40, 65, 0).straight(10).twist(30, 1);                               // inversion 4: inline twist
      b.mark('final').zone('brake', 50, { v: 5, a: 7 }).glideTo(H0, 50);   // brakes, easing down to station height
      b.closeTo(x0, H0, z0 + 0.001, N_, 0.5, 8);
      return b;
    },
  },
  // VÍBORA: hybrid (steel I-box rails on a wooden-style structure). A chain lift to 56 m, a turn at the top, an 82°
  // drop, an airtime hill, a wave turn, a zero-g roll, a high 118° overbank, a zero-g stall, three hops, brakes.
  hybrid: {
    name: 'VÍBORA', style: STYLES.hybrid, trains: 2, dwell: 20, skip: true, homeV: 5,
    build: () => {
      const x0 = -1760, z0 = -2165, b = new Builder(x0, H0, z0, W_);
      b.straight(6).mark('stop').straight(16);
      b.zone('lift', 100, { v: 4.8 }).mark('block');
      b.climbTo(PK_Y + 56, 45, 20, 14).pitchTo(0, 14);
      b.turn(90, 14, 0);
      b.pitchTo(-82 * D2R, 12).diveTo(PK_Y + 2.6, 82, 38);          // the 82° drop
      b.hill(32, 45, 40, 32, 45);                                   // airtime hill
      b.turn(180, 32, 72, 0);                                       // wave turn
      b.zeroG(25, 40, 55, 40, 1);                                   // zero-g roll
      b.pitchTo(32 * D2R, 40).straight(4).turn(-180, 16, 118, -64, null, 0.2).pitchTo(0, 40);   // the 118° overbank, high and slow
      b.stall(24, 40, 40, 40, -1);                                  // zero-g stall
      b.turn(90, 30, 50, 0).turn(90, 28, 45, 0);
      for (let i = 0; i < 3; i++) b.hill(12, 30, 32, 12, 30);
      b.mark('final').zone('brake', 40, { v: 5, a: 6 }).glideTo(H0, 40);   // brakes, easing down to station height
      b.turn(90, 18, 15, 0);
      b.closeTo(x0, H0, z0 + 0.001, W_, 0.5);
      return b;
    },
  },
  // RATÓN FELIZ: the kids' coaster. A gentle 9 m lift, a dropping turn, two floater hops, a turn home.
  raton: {
    name: 'RATÓN FELIZ', style: STYLES.raton, trains: 1, dwell: 16, kids: true, homeV: 3,
    build: () => {
      const x0 = -1635, z0 = -1645, Y = H0 - 0.4, b = new Builder(x0, Y, z0, E_);
      b.straight(4).mark('stop').straight(10).mark('block');
      b.zone('lift', 30, { v: 3 }).climbTo(PK_Y + 9.5, 20, 14, 10).pitchTo(0, 10);
      b.straight(2).turn(-180, 20, 22, -14).pitchTo(0, 20);
      b.hill(9, 22, 22, 9, 22).hill(9, 22, 22, 9, 22);
      b.straight(22).turn(-180, 20, 18, 0);
      b.mark('final').zone('brake', 12, { v: 2.2, a: 4 }).straight(4);
      b.closeTo(x0, Y, z0 + 0.001, E_, 0.5, 4);
      return b;
    },
  },
  // RÍO SALVAJE: boats in a water channel. A slow float through the cave (the dark ride), up an 18 m lift beside the
  // waterfall, a short ridge run, the big 45° splashdown into the pool by the viewing deck, and back to the dock.
  rio: {
    name: 'RÍO SALVAJE', style: STYLES.rio, trains: 3, dwell: 14, water: true, homeV: 2.4,
    build: () => {
      const x0 = -1890, z0 = -1845, Y = PK_Y + 1.1, b = new Builder(x0, Y, z0, W_);
      b.straight(4).mark('stop').straight(12).mark('block');
      b.zone('tyres', 190, { v: 2.6 }).mark('cave0');                // the current through the cave
      b.straight(46).turn(90, 18, 0).straight(50).turn(90, 18, 0).straight(6).mark('cave1');
      b.zone('lift', 80, { v: 2.4 }).climbTo(PK_Y + 19, 20, 30, 12).pitchTo(0, 12);
      b.zone('tyres', 36, { v: 3 }).straight(8).turn(90, 14, 0);
      b.pitchTo(-45 * D2R, 16).mark('drop').diveTo(PK_Y + 0.6, 45, 18);
      b.mark('splash').zone('tyres', 30, { v: 2.4, dec: 9 }).zone('tyres', 90, { v: 2.4, from: 30 }).straight(30);
      b.turn(90, 9.3, 0);                                            // (this radius lines the channel up with the dock)
      b.mark('final').zone('brake', 8, { v: 1.8, a: 3 }).straight(8);
      b.closeTo(x0, Y, z0 + 0.001, W_, 0.5);
      return b;
    },
  },
};

// ================================================================== stations
// a covered platform beside the stop point, a queue line in front, an exit, the ride's sign
function buildStation(co) {
  const tr = co.tr, st = co.st, scene = G.scene, s0 = co.stationS - st.cars * (st.carLen + 0.25) - 2, s1 = co.stationS + 3;
  tr.frame((s0 + s1) / 2, _p, _t, _u); _r.crossVectors(_t, _u);
  const yaw = Math.atan2(_t.x, _t.z), len = s1 - s0 + 4;
  const ent = (ATTR[co.key] || {}).entry, side = co.def.platformSide || (ent && ((ent[0] - _p.x) * _r.x + (ent[1] - _p.z) * _r.z) < 0 ? -1 : 1);
  const cx = _p.x, cz = _p.z, floorY = PK_Y + 0.75;
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = yaw; scene.add(g);
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  const plat = mat(0xb9b2a6, 0.85, 0.05), roofM = mat(st.spine, 0.5, 0.3), post = mat(0x2b2f35, 0.5, 0.5);
  // local frame: +z along the track, -x = the track's right (platform on the right when side = 1)
  const px = -side * 3.2;
  add(new THREE.BoxGeometry(3.6, floorY - PK_Y + 0.4, len), plat, px, (floorY + PK_Y - 0.4) / 2, 0);
  add(new THREE.BoxGeometry(11, 0.3, len + 4), roofM, px * 0.45, PK_Y + 6.2, 0);
  for (const zz of [-len / 2, 0, len / 2]) for (const xx of [px * 2.1, side * 2.4]) add(new THREE.BoxGeometry(0.3, 6, 0.3), post, xx, PK_Y + 3.1, zz);
  // gates along the platform edge
  for (let k = 0; k < st.cars * st.rows; k++) add(new THREE.BoxGeometry(0.06, 1, 0.9), mat(0xe0b000, 0.4, 0.5), px + side * 1.75, floorY + 0.5, -len / 2 + 3 + k * (len - 6) / Math.max(1, st.cars * st.rows - 1));
  // platform as extra ground
  const wx = (x, z) => [cx + x * Math.cos(yaw) + z * Math.sin(yaw), cz - x * Math.sin(yaw) + z * Math.cos(yaw)];
  const corners = [[px - 1.8, -len / 2], [px + 1.8, -len / 2], [px - 1.8, len / 2], [px + 1.8, len / 2]].map(([x, z]) => wx(x, z));
  const bb = { minX: Math.min(...corners.map((c) => c[0])), maxX: Math.max(...corners.map((c) => c[0])), minZ: Math.min(...corners.map((c) => c[1])), maxZ: Math.max(...corners.map((c) => c[1])) };
  PK_EXTRA.push({ h: (x, z, y) => (x >= bb.minX && x <= bb.maxX && z >= bb.minZ && z <= bb.maxZ && y > floorY - 1.6 ? floorY : null) });
  // sign over the entrance
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#' + new THREE.Color(st.spine).getHexString(); x.fillRect(0, 0, 512, 128); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 64px sans-serif'; x.fillText(co.name, 256, 82);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, side: THREE.DoubleSide }));
  sign.position.set(px * 2.2, PK_Y + 7.6, 0); sign.rotation.y = -side * Math.PI / 2; g.add(sign);
  // the stop point's world position on the platform (riders walk here to board)
  co.platform = { cx, cz, yaw, px, side, floorY, len, wx };
  G.pkMap && G.pkMap.push(['#' + new THREE.Color(st.spine).getHexString(), bb.minX, bb.minZ, bb.maxX - bb.minX, bb.maxZ - bb.minZ]);
}
// the boarding point for car i seat k: on the platform beside it
export function boardPoint(co, tr, ci, k) {
  const s = co.carS(tr, ci);
  co.tr.frame(s, _p, _t, _u); _r.crossVectors(_t, _u);
  const side = co.platform.side, seat = tr.cars[ci].seatPos[k];
  return [_p.x + _r.x * side * 2.6 + _t.x * seat[2], _p.z + _r.z * side * 2.6 + _t.z * seat[2]];
}

// ================================================================== init / update
export function initCoasters() {
  for (const key in LAYOUTS) {
    const co = new Coaster(key, LAYOUTS[key]);
    COASTERS.push(co);
    buildStation(co);
    co.att = registerAttraction(coasterAttraction(co));
    co.att.setup(PK_Y);
  }
  // the launch fins on Verano Velocity glow when the train goes
  const v = COASTERS.find((c) => c.key === 'velocity');
  if (v) {
    const z = v.tr.zones.find((q) => q.kind === 'launch');
    const fins = sweepSection(v.tr, z.s0, z.s1, 0, -1.75, [0.5, 0.05]);
    const m = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x66ccff, emissiveIntensity: 0.15, metalness: 0.7, roughness: 0.3 });
    v.fx = new THREE.Mesh(fins, m); v.fx.userData.noBatch = true; G.scene.add(v.fx);
  }
  drawTracksOnMap();
  G.camOverrides = G.camOverrides || []; G.camOverrides.push(coasterCam);
  G.coasters = COASTERS;
  G.coasterDbg = { COASTERS, LAYOUTS, simulate, boardPoint };
}
function sweepSection(tr, s0, s1, ox, oy, box) {
  const pos = [], idx = []; let i = 0;
  for (let s = s0; s <= s1; s += 1, i++) {
    tr.frame(s, _p, _t, _u); _r.crossVectors(_t, _u);
    for (const [a, b2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(_p.x + _r.x * (ox + a * box[0]) + _u.x * (oy + b2 * box[1]), _p.y + _r.y * (ox + a * box[0]) + _u.y * (oy + b2 * box[1]), _p.z + _r.z * (ox + a * box[0]) + _u.z * (oy + b2 * box[1]));
    if (s + 1 <= s1) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b2 = i * 4 + (k + 1) % 4; idx.push(a, a + 4, b2, b2, a + 4, b2 + 4); }
  }
  const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setIndex(idx); g2.computeVertexNormals(); return g2;
}
let fxT = 0;
export function updateCoasters(dt) {
  if (!COASTERS.length) return;
  const pp = G.player.vehicle ? G.player.vehicle.pos : G.player.pos;
  const near = Math.hypot(pp.x + 1800, pp.z + 1925) < 2200;   // the park's rides run while anyone could see them
  for (const co of COASTERS) {
    if (!near && G.player.vehicle?.coaster !== co) { continue; }
    co.update(dt);
    if (co.fx && co.fxT > 0) { co.fxT -= dt; co.fx.material.emissiveIntensity = 0.15 + Math.max(0, co.fxT) * 2; }
  }
  fxT += dt;
}
// offline lap simulation (for tests / tuning): runs one train round from the station with no other trains
export function simulate(key, opts = {}) {
  const co = opts.dry ? new Coaster(key, LAYOUTS[key], true) : COASTERS.find((c) => c.key === key); if (!co) return null;
  const tr = { cars: co.trains[0].cars, s: co.stationS, v: co.st.dispatchV || 1.5, mode: 'run', launched: true, id: 9 };
  const dt = 1 / 60, prof = []; let gmaxAt = 0, gminAt = 0, latAt = 0; let t = 0, vmax = 0, gmax = 0, gmin = 9, latmax = 0, minCrestV = 99, air = 0, stalled = false;
  while (t < (opts.tmax || 400)) {
    co.stepTrain(tr, dt); t += dt;
    const [gv, gl] = co.gAt(tr.s, tr.v);
    vmax = Math.max(vmax, tr.v); if (gv > gmax) { gmax = gv; gmaxAt = Math.round(tr.s); } if (gv < gmin) { gmin = gv; gminAt = Math.round(tr.s); } if (Math.abs(gl) > latmax) { latmax = Math.abs(gl); latAt = Math.round(tr.s); } if (gv < 0.2) air += dt;
    if (Math.round(t * 60) % 30 === 0) prof.push([Math.round(tr.s), +(tr.v * 3.6).toFixed(0), +co.tr.Y[Math.floor(tr.s / STEP) % co.tr.n].toFixed(1), +gv.toFixed(2), +gl.toFixed(2)]);
    if (tr.v < 0.05 && t > 5 && !co.tr.zones.some((z) => tr.s >= z.s0 && tr.s <= z.s1)) { stalled = true; break; }
    if (co.ahead(tr.s, co.stationS) < 1.5 && t > 10) break;
  }
  const T = co.tr; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, ymin = 1e9;
  for (let i = 0; i < T.n; i++) { x0 = Math.min(x0, T.X[i]); x1 = Math.max(x1, T.X[i]); z0 = Math.min(z0, T.Z[i]); z1 = Math.max(z1, T.Z[i]); ymin = Math.min(ymin, T.Y[i] - pkHeight(T.X[i], T.Z[i])); }
  return { key, L: Math.round(co.tr.L), box: [Math.round(x0), Math.round(x1), Math.round(z0), Math.round(z1)], minClear: +ymin.toFixed(1), time: +t.toFixed(1), vmax_kmh: Math.round(vmax * 3.6), gmax: +gmax.toFixed(2), gmaxAt, gmin: +gmin.toFixed(2), gminAt, latmax: +latmax.toFixed(2), latAt, marks: co.tr.marks, close: co.closeFrom, airtime: +air.toFixed(1), stalled, at: Math.round(tr.s), height: +Math.max(...co.tr.Y).toFixed(1), prof: opts.prof ? prof : undefined };
}
// minimap: each track drawn in its colour
function drawTracksOnMap() {
  import('./world.js').then(({ minimapCanvas, MAP }) => {
    const c = minimapCanvas && minimapCanvas.getContext('2d'); if (!c) return;
    const P = (x, z) => [(x - MAP.x0) * MAP.s, (z - MAP.z0) * MAP.s];
    for (const co of COASTERS) {
      c.strokeStyle = '#' + new THREE.Color(co.st.spine).getHexString(); c.lineWidth = 2.2; c.beginPath();
      for (let i = 0; i <= co.tr.n; i += 6) { const k = i % co.tr.n, [a, b2] = P(co.tr.X[k], co.tr.Z[k]); if (i) c.lineTo(a, b2); else c.moveTo(a, b2); }
      c.stroke();
    }
  });
}

// ================================================================== the attraction (queue, loading, unloading)
function coasterAttraction(co) {
  const st = co.st, seats = st.cars * st.rows * st.perRow;
  const A = ATTR[co.key] || {};
  return {
    key: co.key, name: co.name, kind: co.def.water ? 'water' : 'coaster', kids: !!co.def.kids, thrill: co.def.kids ? 0.2 : co.def.water ? 0.5 : 1,
    entry: A.entry, capacity: seats * co.trains.length, cycle: (co.def.dwell || 20) + 60,
    queue: makeQueue(co, A.entry),
    ride: co,
    // seats of a train in the station, in boarding order (front to back)
    seatList(tr) { const out = []; tr.cars.forEach((c, ci) => c.seatPos.forEach((_, k) => out.push([ci, k]))); return out; },
    stationPoint: () => { const t0 = co.trains[0]; return boardPoint(co, t0, Math.floor(st.cars / 2), 0); },
    boardPoint: (tr, ci, k) => boardPoint(co, tr, ci, k),
    // the exit: off the far (front) end of the platform
    exitPoint: () => { co.tr.frame(co.stationS + 5, _p, _t, _u); _r.crossVectors(_t, _u); const sd = co.platform.side; return [_p.x + _r.x * sd * 3.4, _p.z + _r.z * sd * 3.4]; },
    near: (r) => { const pp = G.player.vehicle ? G.player.vehicle.pos : G.player.pos; return Math.hypot(pp.x - co.platform.cx, pp.z - co.platform.cz) < r; },
  };
}
export { COASTERS, coasterCam, BOARD_FROM, Builder, STYLES, H0 };
// tuning: a layout's baked track without building anything
export const dryTrack = (key) => new Coaster(key, LAYOUTS[key], true).tr;
