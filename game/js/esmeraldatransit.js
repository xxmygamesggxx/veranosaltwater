// Isla Esmeralda transport + Puerto Real's desks, at runtime (meshes of the city and the cable line: esmeraldacap.js)
//  - Autobuses Esmeralda, Línea 1: three buses drive a loop of the island on the real roads (Puerto Real, the
//    airport, Puerto Pescador, the Costa Esmeralda boulevard, Villa Esmeralda, the ferry, back to the capital),
//    keep to the right-hand lane, slow for corners, brake for cars and people, stop at 8 shelters. People wait at
//    the stops, get on and off. You can ride: board at a stop ($2, or a day pass), E asks for the next stop,
//    Space skips ahead to it.
//  - Teleférico Cerro Esmeralda: two cabins shuttle (one up, one down) between the valley station in Puerto
//    Real and the summit; ride for $8.
//  - Puerto Real's desks: Mercado Central, the Palacio de Gobierno, the Museo Nacional, the Hotel Real, the
//    Malecón café, the bus terminal, the summit café and its telescope.
import * as THREE from 'three';
import { G, pick, rand, clamp, lerp } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { menu } from './island.js';
import { gameClock, setClock } from './weather.js';
import { groundY, MAP, minimapCanvas, roadInto } from './world.js';
import { Person } from './people.js';
import { randomLook } from './assets.js';
import { hudLine } from './life.js';
import { ES_NODES, ES_EDGES } from './esmeralda.js';
import { CAP_SPOTS } from './esmeraldacap.js';

const P = () => G.player;
const money = (n) => '$' + Math.round(n).toLocaleString();
const kiosk = (x, z, label, open, r = 2.8, when) => { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; };
const dynLabel = (k, fn) => Object.defineProperty(k, 'label', { get: fn, set: () => {} });
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 700);
}
const mat = (c, r = 0.7, m = 0.1, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
const NODE = Object.fromEntries(ES_NODES.map((n) => [n.k, n]));
const SEAT_Y = -0.67;   // a seated character's thighs are 0.67 above its root: root = bench height - 0.67
let passUntil = 0;

// ================================================================== the bus route
const ROUTE = ['p01', 'a0', 'a1', 'a2', 'w1', 'w2', 'w3', 'b0', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'c7', 'k1',
  't00', 't01', 't11', 't21', 't31', 't32', 't33', 't23', 't13', 't03', 'p30', 'p31', 'p21', 'p11', 'p12', 'p02'];
const STOP_DEFS = [
  ['Estación Central', 'Puerto Real', [-857, -183]], ['Mercado Central', 'Puerto Real', [-915, -122]],
  ['Aeropuerto', 'Aeropuerto Esmeralda', [-1250, -207]], ['Puerto Pescador', 'the fishing village', [-1548, -440]],
  ['Playa Esmeralda', 'Costa Esmeralda', [-1170, -648]], ['Casino · Torre Vela', 'Costa Esmeralda', [-870, -648]],
  ['Plaza de Villa Esmeralda', 'Villa Esmeralda', [-562, -420]], ['Ferry · Esmeralda Harbor', 'Villa Esmeralda', [-482, -392]],
  ['Plaza Las Palmas', 'the Plaza Las Palmas mall', [-588, -314]], ['Universidad', 'the Universidad de Esmeralda', [-697, -178]],
];
const LANE = 2.3, VMAX = 12.5, STEP = 1;
let PX, PZ, PY, PH, VM, N = 0, LEN = 0;
const stops = [];
function buildPath() {
  const pts = ROUTE.map((k) => [NODE[k].x, NODE[k].z]);
  const n = pts.length;
  // offset each corner into the right-hand lane (miter of the two segment normals)
  const off = pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const d1 = norm(p[0] - a[0], p[1] - a[1]), d2 = norm(b[0] - p[0], b[1] - p[1]);
    const r1 = [-d1[1], d1[0]], r2 = [-d2[1], d2[0]];   // right of travel: (-dz, dx)
    let mx = r1[0] + r2[0], mz = r1[1] + r2[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const k = LANE / Math.max(0.5, mx * r1[0] + mz * r1[1]);
    return [p[0] + mx * k, p[1] + mz * k];   // keep right, like the island's traffic (world.js laneEnd)
  });
  // round the corners (Chaikin, closed loop)
  let poly = off;
  for (let it = 0; it < 3; it++) { const q = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } poly = q; }
  // resample every metre
  const xs = [], zs = [];
  let carry = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = carry;
    while (t < l) { xs.push(a[0] + (b[0] - a[0]) * t / l); zs.push(a[1] + (b[1] - a[1]) * t / l); t += STEP; }
    carry = t - l;
  }
  N = xs.length; LEN = N * STEP;
  PX = Float32Array.from(xs); PZ = Float32Array.from(zs); PY = new Float32Array(N); PH = new Float32Array(N); VM = new Float32Array(N);
  for (let i = 0; i < N; i++) PY[i] = groundY(PX[i], PZ[i], 30);
  const ys = PY.slice(); for (let i = 0; i < N; i++) { let s = 0; for (let k = -4; k <= 4; k++) s += ys[(i + k + N) % N]; PY[i] = s / 9; }
  for (let i = 0; i < N; i++) { const a = (i - 2 + N) % N, b = (i + 2) % N; PH[i] = Math.atan2(PX[b] - PX[a], PZ[b] - PZ[a]); }
  for (let i = 0; i < N; i++) {
    const a = PH[(i - 6 + N) % N], b = PH[(i + 6) % N];
    let dh = Math.abs(b - a); if (dh > Math.PI) dh = 2 * Math.PI - dh;
    const R = 12 / Math.max(dh, 1e-3);
    VM[i] = clamp(Math.sqrt(2.2 * R), 3.2, VMAX);
  }
  // look ahead: never arrive at a bend faster than its speed
  for (let pass = 0; pass < 2; pass++) for (let i = N - 1; i >= 0; i--) VM[i] = Math.min(VM[i], Math.sqrt(VM[(i + 1) % N] ** 2 + 2 * 1.6 * STEP));
  for (const [name, area, at] of STOP_DEFS) {
    let best = 1e9, bi = 0;
    for (let i = 0; i < N; i++) { const d = (PX[i] - at[0]) ** 2 + (PZ[i] - at[1]) ** 2; if (d < best) { best = d; bi = i; } }
    stops.push({ name, area, s: bi * STEP, i: bi, waiting: [] });
  }
  stops.sort((a, b) => a.s - b.s);
}
function norm(x, z) { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; }
function sample(s) {
  s = ((s % LEN) + LEN) % LEN;
  const f = s / STEP, i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
  let dh = PH[j] - PH[i]; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
  return [lerp(PX[i], PX[j], t), lerp(PY[i], PY[j], t), lerp(PZ[i], PZ[j], t), PH[i] + dh * t, i];
}
const ahead = (from, to) => ((to - from) % LEN + LEN) % LEN;
function kerbAt(s) {
  const [x, , z, h] = sample(s);
  let hw = 6.5, best = 1e9;
  for (const [a, b, w] of ES_EDGES) { const A = NODE[a], B = NODE[b]; const vx = B.x - A.x, vz = B.z - A.z, t = clamp(((x - A.x) * vx + (z - A.z) * vz) / (vx * vx + vz * vz), 0, 1); const d = Math.hypot(x - A.x - vx * t, z - A.z - vz * t); if (d < best) { best = d; hw = w; } }
  const rx = -Math.cos(h), rz = Math.sin(h);
  return { x, z, h, rx, rz, o: hw - LANE + 1.9 };
}
// is the shelter's footprint (4.2 m along the kerb, roof front to back panel) clear of every road surface?
function shelterClear(x, z, rx, rz) {
  const fx = rz, fz = -rx;   // along the road
  for (const a of [-2.4, 0, 2.4]) for (const c of [-0.9, 0.2, 1.2]) if (roadInto(x + fx * a + rx * c, z + fz * a + rz * c) > -0.15) return false;
  return true;
}
// The kerb beside a stop: from the lane out past the road edge. The nearest road's half width is only a first guess:
// beside a junction (a side road, a car park mouth) the shelter would stand on the asphalt, so it steps further out,
// and if that is not enough the stop slides along the route to the nearest clear stretch of kerb (the bus stops there).
function kerb(stop) {
  for (let k = 0; k <= 24; k++) {
    const ds = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 3;
    const b = kerbAt(stop.s + ds);
    for (let extra = 0; extra <= 3; extra += 0.5) {
      const x = b.x + b.rx * (b.o + extra), z = b.z + b.rz * (b.o + extra);
      if (!shelterClear(x, z, b.rx, b.rz)) continue;
      if (ds) { stop.s = ((stop.s + ds) % LEN + LEN) % LEN; stop.i = Math.round(stop.s / STEP) % N; }
      return { x, z, h: b.h, rx: b.rx, rz: b.rz };
    }
  }
  const b = kerbAt(stop.s);   // nowhere clear nearby: keep the old spot
  return { x: b.x + b.rx * b.o, z: b.z + b.rz * b.o, h: b.h, rx: b.rx, rz: b.rz };
}

// ================================================================== a ride: the base for a bus or a cabin
export class Ride {
  constructor(name, modelKey, root, seatPos, exitSide, exitFwd) {
    this.isRide = true; this.modelKey = modelKey; this.spec = { name }; this.root = root; G.scene.add(root);
    this.seatPos = seatPos; this.seats = seatPos.map(() => null); this.exitSide = exitSide; this.exitFwd = exitFwd;
    this.pos = new THREE.Vector3(); this.heading = 0; this.vx = 0; this.vz = 0; this.v = 0;
    this.up = {}; this.nitro = 0; this.slip = 0; this.inWater = false; this.sinkT = 0; this.health = this.maxHealth = 1000; this.dead = false;
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  }
  speed() { return Math.abs(this.v); }
  fwdSpeed() { return this.v; }
  freeSeat(from = 1) { for (let i = from; i < this.seats.length; i++) if (!this.seats[i]) return i; return -1; }
  place(x, y, z, h) {
    const dt = Math.max(G.dt || 1 / 60, 1e-3);
    this.vx = (x - this.pos.x) / dt; this.vz = (z - this.pos.z) / dt;
    if (Math.hypot(this.vx, this.vz) > 60) this.vx = this.vz = 0;   // a teleport (skip), not a speed
    this.pos.set(x, y, z); this.heading = h;
    this.root.position.copy(this.pos); this.root.rotation.set(0, h, this.roll || 0, 'YXZ');
    if (G.player.vehicle === this) G.player.pos.copy(this.pos);
  }
}

// ------------------------------------------------------------------ the bus
function busModel(num) {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  const body = mat(0xf4f4f0, 0.45, 0.2), green = mat(0x1f7a5c, 0.5, 0.2), dark = mat(0x1c1f24, 0.6, 0.3);
  const glassM = mat(0x2b4a5a, 0.08, 0.4, { transparent: true, opacity: 0.42 });
  add(new THREE.BoxGeometry(2.5, 1.05, 11), body, 0, 0.88, 0);                 // lower body
  add(new THREE.BoxGeometry(2.52, 0.32, 11.02), green, 0, 0.62, 0);           // livery stripe
  add(new THREE.BoxGeometry(2.52, 0.16, 11.02), green, 0, 1.36, 0);
  add(new THREE.BoxGeometry(2.5, 1.15, 10.4), glassM, 0, 1.98, -0.3);         // window band (see the riders)
  for (let z = -5; z <= 4.6; z += 1.6) add(new THREE.BoxGeometry(2.54, 1.15, 0.12), body, 0, 1.98, z);   // pillars
  add(new THREE.BoxGeometry(2.5, 1.15, 0.5), glassM, 0, 1.98, 5.25);          // windscreen
  add(new THREE.BoxGeometry(2.5, 0.42, 11), body, 0, 2.76, 0);                // roof
  add(new THREE.BoxGeometry(1.6, 0.35, 3.2), mat(0xd8dadc, 0.5, 0.4), 0, 3.12, -1.5);   // roof A/C
  add(new THREE.BoxGeometry(2.3, 0.08, 10.6), dark, 0, 0.92, 0);              // floor
  // destination sign
  const c = document.createElement('canvas'); c.width = 256; c.height = 40; const x = c.getContext('2d');
  x.fillStyle = '#111'; x.fillRect(0, 0, 256, 40); x.fillStyle = '#ffb02e'; x.font = 'bold 26px monospace'; x.textAlign = 'center'; x.fillText(`${num}  CIRCULAR`, 128, 29);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.32), new THREE.MeshBasicMaterial({ map: t })); sg.position.set(0, 2.72, 5.52); g.add(sg);
  // side name
  const c2 = document.createElement('canvas'); c2.width = 512; c2.height = 64; const y = c2.getContext('2d');
  y.fillStyle = '#1f7a5c'; y.font = 'bold 40px sans-serif'; y.textAlign = 'center'; y.fillText('AUTOBUSES ESMERALDA', 256, 46);
  const t2 = new THREE.CanvasTexture(c2); t2.colorSpace = THREE.SRGBColorSpace;
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.62), new THREE.MeshBasicMaterial({ map: t2, transparent: true })); p.position.set(s * 1.265, 1.05, -0.8); p.rotation.y = s * Math.PI / 2; g.add(p); }
  // doors on the right (local -x): front and middle
  for (const z of [3.9, -0.6]) add(new THREE.BoxGeometry(0.06, 2.2, 1.2), mat(0x2b3a40, 0.2, 0.5, { transparent: true, opacity: 0.75 }), -1.27, 1.45, z);
  // lights
  const hl = mat(0xffffff, 0.3, 0, { emissive: 0xfff2c8, emissiveIntensity: 1.6 }), tl = mat(0x8a1010, 0.3, 0, { emissive: 0xff2010, emissiveIntensity: 1.2 });
  for (const s of [-0.9, 0.9]) { add(new THREE.BoxGeometry(0.4, 0.22, 0.06), hl, s, 0.75, 5.51); add(new THREE.BoxGeometry(0.3, 0.4, 0.06), tl, s, 0.9, -5.51); }
  // wheels
  const wg = new THREE.CylinderGeometry(0.5, 0.5, 0.36, 16); wg.rotateZ(Math.PI / 2);
  const wm = mat(0x151515, 0.8);
  for (const z of [3.7, -3.4]) for (const s of [-1.12, 1.12]) add(wg, wm, s, 0.5, z);
  // seats
  const seatM = mat(0x2a5d8a, 0.8);
  const seatPos = [[0.62, 0.95 + 0.45 + SEAT_Y, 4.35]];
  for (let z = 2.55; z >= -4.5; z -= 1.17) for (const s of [0.62, -0.62]) { seatPos.push([s, 0.95 + 0.45 + SEAT_Y, z]); add(new THREE.BoxGeometry(0.5, 0.45, 0.45), seatM, s, 0.95 + 0.22, z + 0.05); add(new THREE.BoxGeometry(0.5, 0.6, 0.1), seatM, s, 1.67, z - 0.22); }
  add(new THREE.BoxGeometry(0.55, 0.45, 0.5), seatM, 0.62, 1.17, 4.4);
  g.traverse((o) => { o.userData.noBatch = true; });
  return { g, seatPos };
}
const buses = [];
class Bus extends Ride {
  constructor(i, s0) {
    const { g, seatPos } = busModel(1);
    super('Autobús Esmeralda · Línea 1', 'bus', g, seatPos, 2.05, 3.7);
    this.isBus = true; this.num = i + 1; this.s = s0; this.mode = 'drive'; this.dwellT = 0; this.stopIx = this.nextStop();
    this.camDist = 13; this.camH = 2.8;
    const [x, y, z, h] = sample(s0); this.place(x, y, z, h); this.vx = this.vz = 0;
    const d = new Person('ped', x, z, { look: { ...randomLook('ped'), shirt: 0x1f7a5c, pants: 0x22303a, hat: 'cap', hatC: 0x1f7a5c } });
    d.noRecycle = true; d.busDriver = true; d.enterVehicle(this, 0); d.name = 'Driver ' + pick(['Rosario', 'Hernán', 'Yolanda', 'Fermín', 'Ana']);
    for (let k = 0; k < 3 + Math.floor(Math.random() * 3); k++) this.addRider();
  }
  nextStop() { let bi = 0, bd = 1e9; for (let k = 0; k < stops.length; k++) { const d = ahead(this.s + 0.5, stops[k].s); if (d < bd) { bd = d; bi = k; } } return bi; }
  addRider(p) {
    const seat = this.freeSeat(1);
    if (seat < 0) return false;
    if (!p) { p = new Person('ped', this.pos.x, this.pos.z); p.noRecycle = true; }
    p.task = null; p.pose = null; p.busRider = true;
    return p.enterVehicle(this, seat);
  }
  update(dt) {
    const stop = stops[this.stopIx];
    if (this.mode === 'dwell') {
      this.v = 0; this.dwellT -= dt;
      if (this.autoOff > 0 && (this.autoOff -= dt) <= 0 && P().vehicle === this) getOff(this);
      this.dwellWork(stop, dt);
      if (this.dwellT <= 0) { this.mode = 'drive'; this.stopIx = (this.stopIx + 1) % stops.length; if (P().vehicle === this) { UI.notify(`🚌 Next stop: <b>${stops[this.stopIx].name}</b>`, 2500); } }
    } else {
      const dStop = ahead(this.s, stop.s);
      let vt = VM[Math.floor(((this.s % LEN) + LEN) % LEN / STEP) % N];
      vt = Math.min(vt, Math.sqrt(2 * 1.5 * Math.max(0, dStop - 0.4)));
      // blocked for long (a car stopped in the lane, someone standing in the road): sound the horn, then nudge through
      const obs = G.time < this.nudgeT ? 99 : this.obstacle();
      if (obs < 4 && this.v < 0.5) { this.blockT = (this.blockT || 0) + dt; if (this.blockT > 10) { this.nudgeT = G.time + 4; this.blockT = 0; if (Math.hypot(P().pos.x - this.pos.x, P().pos.z - this.pos.z) < 80) SFX.horn(); } } else this.blockT = 0;
      if (obs < 40) vt = Math.min(vt, Math.sqrt(2 * 3.2 * Math.max(0, obs - 3)));
      this.v = this.v < vt ? Math.min(vt, this.v + 1.3 * dt) : Math.max(vt, this.v - 4.5 * dt);
      this.s = (this.s + this.v * dt) % LEN;
      if (dStop < 0.8 && this.v < 0.8) this.arrive(stop);
    }
    let [x, y, z, h] = sample(this.s);
    // pull in to the kerb at a stop (and back out into the lane after it)
    const st = stops[this.stopIx], pv = stops[(this.stopIx - 1 + stops.length) % stops.length];
    const dA = this.mode === 'dwell' ? 0 : ahead(this.s, st.s), dB = ahead(pv.s, this.s);
    const sm = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
    const pull = Math.max((st.pull || 0) * sm(1 - dA / 30), this.mode === 'dwell' ? 0 : (pv.pull || 0) * sm(1 - dB / 25));
    if (pull > 0) { x -= Math.cos(h) * pull; z += Math.sin(h) * pull; }
    this.place(x, y, z, h);
    this.push();
  }
  // distance to the nearest thing in the lane ahead (cars, the player, people, another bus)
  obstacle() {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    let best = 99;
    const test = (px, pz, w) => {
      const dx = px - this.pos.x, dz = pz - this.pos.z, along = dx * s + dz * c - 5.5;
      if (along < -1 || along > 40) return;
      if (Math.abs(dx * c - dz * s) < w) best = Math.min(best, Math.max(0, along));
    };
    for (const v of G.vehicles) if (!v.removed && !v.dead && !v.frozen) test(v.pos.x, v.pos.z, 2.3);
    for (const b of buses) if (b !== this) test(b.pos.x - Math.sin(b.heading) * 5.5, b.pos.z - Math.cos(b.heading) * 5.5, 2.4);
    const pl = P(); if (!pl.vehicle && !pl.dead) test(pl.pos.x, pl.pos.z, 1.7);
    for (const p of G.activePeople || []) if (p !== pl && !p.dead) test(p.pos.x, p.pos.z, 1.5);
    return best;
  }
  // a moving bus is solid: shove people and cars out of its footprint
  push() {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const out = (o, r, isCar) => {
      const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z;
      if (Math.abs(dx) > 9 || Math.abs(dz) > 9 || Math.abs(o.pos.y - this.pos.y) > 2.5) return;
      const al = dx * s + dz * c, lat = dx * c - dz * s;
      if (Math.abs(al) > 5.5 + r || Math.abs(lat) > 1.25 + r) return;
      const pl = 1.25 + r - Math.abs(lat), pa = 5.5 + r - Math.abs(al);
      if (pl < pa) { const k = Math.sign(lat || 1) * pl; o.pos.x += c * k; o.pos.z -= s * k; }
      else { const k = Math.sign(al || 1) * pa; o.pos.x += s * k; o.pos.z += c * k; }
      if (isCar) { o.vx *= 0.6; o.vz *= 0.6; }
    };
    const pl = P(); if (!pl.vehicle) out(pl, 0.35);
    for (const p of G.activePeople || []) if (p !== pl) out(p, 0.3);
    for (const v of G.vehicles) if (!v.removed && !v.dead && v !== pl.vehicle) out(v, 1.0, true);
  }
  arrive(stop) {
    this.mode = 'dwell'; this.dwellT = stop.name === 'Estación Central' ? 16 : 10; this.v = 0;
    SFX.tone && SFX.tone(660, 0.08, 0.06, 'sine');
    const pl = P(), near = Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) < 220 || pl.vehicle === this;
    if (pl.vehicle === this) {
      if (this.request) { this.request = false; this.autoOff = 0.5; }
      else UI.notify(`🚌 <b>${stop.name}</b>${stop.area !== stop.name ? `, ${stop.area}` : ''}. <b>E</b> to get off.`, 3500);
    }
    // a couple of riders get off here (only worth doing where someone can see it)
    if (!near) return;
    const riders = this.seats.filter((p, i) => i > 0 && p && p !== pl && !p.dead);
    for (let k = Math.floor(Math.random() * 3); k > 0 && riders.length; k--) {
      const p = riders.splice(Math.floor(Math.random() * riders.length), 1)[0];
      p.exitVehicle(); p.busRider = false;
      if (G.esRoutines && G.esRoutines.arrive(p, stop)) continue;   // off to work / sightseeing in town (esmeraldaroutines.js)
      const kb = kerb(stop), dir = Math.random() < 0.5 ? 1 : -1, tx = kb.x + Math.sin(kb.h) * dir * rand(18, 30), tz = kb.z + Math.cos(kb.h) * dir * rand(18, 30);
      let life = 40;
      p.task = (q, d) => { life -= d; if (q.goTo(tx, tz, 1.2, d, 6) < 1) { q.speed = 0; } if (life < 0 && Math.hypot(q.pos.x - P().pos.x, q.pos.z - P().pos.z) > 40) q.remove(); };
    }
  }
  dwellWork(stop, dt) {
    // waiting people walk to the front door and get on
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const doorX = this.pos.x + s * 3.9 - c * 2, doorZ = this.pos.z + c * 3.9 + s * 2;
    for (const p of [...stop.waiting]) {
      if (p.removed || p.dead) { stop.waiting.splice(stop.waiting.indexOf(p), 1); continue; }
      if (this.freeSeat(1) < 0) break;
      p.task = (q, d) => { q.pose = null; if (q.goTo(doorX, doorZ, 1.4, d, 8) < 0.9) { stop.waiting.splice(stop.waiting.indexOf(q), 1); this.addRider(q); } };
    }
    void dt;
  }
}

// ------------------------------------------------------------------ riding (the player)
function board(bus) {
  UI.closeMenu && UI.closeMenu();
  const pl = P();
  if (G.time > passUntil) { if (G.money < 2) { UI.notify('You need $2 for the bus.'); return false; } G.money -= 2; }
  const seat = bus.freeSeat(1);
  if (seat < 0) { UI.notify('🚌 The bus is full. Wait for the next one.'); return false; }
  pl.enterVehicle(bus, seat);
  bus.request = false;
  UI.notify(`🚌 Línea 1. Next stop: <b>${stops[(bus.stopIx + (bus.mode === 'dwell' ? 1 : 0)) % stops.length].name}</b>. <b>E</b> request a stop • <b>Space</b> skip ahead`, 5000);
  return true;
}
function getOff(ride) {
  const pl = P();
  if (pl.vehicle !== ride) return;
  pl.exitVehicle();
  hudLine('');
}
function busPrompt(bus, I) {
  const stop = stops[bus.stopIx];
  if (bus.mode === 'dwell') {
    UI.prompt(`<b>E</b> Get off at ${stop.name}  •  departs in ${Math.ceil(bus.dwellT)} s`);
    hudLine(`🚌 Línea 1 • ${stop.name}`);
    if (I.pressed('KeyE') || I.pressed('KeyF')) getOff(bus);
    return;
  }
  const d = ahead(bus.s, stop.s);
  UI.prompt(bus.request ? `🔔 Stop requested: ${stop.name}` : '<b>E</b> Request the next stop  •  <b>Space</b> skip ahead to it');
  hudLine(`🚌 Next stop: ${stop.name} (${Math.round(d)} m)`);
  if ((I.pressed('KeyE') || I.pressed('KeyF')) && !bus.request) { bus.request = true; SFX.tone && SFX.tone(990, 0.12, 0.08, 'sine'); }
  if (I.pressed('Space')) fade(() => { if (P().vehicle !== bus) return; bus.s = (stop.s - 1.5 + LEN) % LEN; bus.v = 2; });
}

// ================================================================== the teleférico
let tel = null;
const T_TRIP = 75, T_DWELL = 22, T_CYCLE = 2 * (T_TRIP + T_DWELL);
function cabinModel(col) {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const red = mat(col, 0.45, 0.25), white = mat(0xf4f4f0, 0.5, 0.2), dark = mat(0x22252a, 0.5, 0.6);
  const glassM = mat(0x2b4a5a, 0.08, 0.4, { transparent: true, opacity: 0.38 });
  add(new THREE.BoxGeometry(2.3, 0.14, 2.9), dark, 0, 0.07, 0);
  add(new THREE.BoxGeometry(2.3, 0.75, 2.9), red, 0, 0.5, 0);
  add(new THREE.BoxGeometry(2.3, 1.25, 2.9), glassM, 0, 1.5, 0);
  for (const [x, z] of [[-1.12, -1.42], [1.12, -1.42], [-1.12, 1.42], [1.12, 1.42]]) add(new THREE.BoxGeometry(0.1, 1.25, 0.1), white, x, 1.5, z);
  add(new THREE.BoxGeometry(2.4, 0.3, 3), red, 0, 2.27, 0);
  add(new THREE.BoxGeometry(0.14, 2.6, 0.14), dark, 0, 3.6, 0);            // hanger
  add(new THREE.BoxGeometry(0.5, 0.35, 1.2), dark, 0, 4.95, 0);            // grip on the cable
  const seatM = mat(0x7a5534, 0.8);
  for (const z of [-0.95, 0.4]) add(new THREE.BoxGeometry(2, 0.12, 0.45), seatM, 0, 0.5, z + 0.05);
  g.traverse((o) => { o.userData.noBatch = true; });
  const sy = 0.56 + SEAT_Y;
  return { g, seatPos: [[0.5, sy, -0.95], [-0.5, sy, -0.95], [0.5, sy, 0.4], [-0.5, sy, 0.4]] };
}
class Cabin extends Ride {
  constructor(side, col) {
    const { g, seatPos } = cabinModel(col);
    super('Teleférico Cerro Esmeralda', 'cabin', g, seatPos, 1.85, 0);
    this.isCabin = true; this.quiet = true; this.side = side; this.camDist = 9; this.camH = 1.6; this.u = 0;
  }
}
// where the cabins are: phase t of the cycle -> cabin A's position along the line (0 valley, 1 summit), state
function telAt(t) {
  const e = (x) => { const k = clamp(x, 0, 1); return k < 0.12 ? 0.5 * (k / 0.12) ** 2 * 0.24 : k > 0.88 ? 1 - 0.5 * ((1 - k) / 0.12) ** 2 * 0.24 : 0.12 + (k - 0.12) * (0.76 / 0.76); };
  if (t < T_DWELL) return { u: 0, st: 'valley', left: T_DWELL - t };
  if (t < T_DWELL + T_TRIP) return { u: e((t - T_DWELL) / T_TRIP), st: 'up', left: T_DWELL + T_TRIP - t };
  if (t < 2 * T_DWELL + T_TRIP) return { u: 1, st: 'summit', left: 2 * T_DWELL + T_TRIP - t };
  return { u: 1 - e((t - 2 * T_DWELL - T_TRIP) / T_TRIP), st: 'down', left: T_CYCLE - t };
}
function lineY(u) { const sup = tel.T.sup; for (let i = 0; i + 1 < sup.length; i++) if (u <= sup[i + 1].u) return lerp(sup[i].y, sup[i + 1].y, (u - sup[i].u) / (sup[i + 1].u - sup[i].u)); return sup[sup.length - 1].y; }
function updateTel(dt) {
  if (!tel) return;
  tel.t = (tel.t + dt) % T_CYCLE;
  const a = telAt(tel.t), T = tel.T;
  for (const c of tel.cabins) {
    const u = c.side > 0 ? a.u : 1 - a.u;
    const x = T.base[0] + T.dx * T.L * u + T.px * 2.6 * c.side, z = T.base[1] + T.dz * T.L * u + T.pz * 2.6 * c.side;
    const y = lineY(u) - T.HANG;
    const moving = a.st === 'up' || a.st === 'down';
    c.roll = moving ? Math.sin(G.time * 1.3 + c.side) * 0.02 : 0;
    c.v = moving ? T.L / T_TRIP * (u > c.u ? 1 : -1) : 0;
    c.u = u;
    c.place(x, y, z, T.heading);
  }
}
// which cabin is docked at this end, if any
function docked(end) {
  if (!tel) return null;
  const a = telAt(tel.t);
  if (a.st !== 'valley' && a.st !== 'summit') return null;   // jig-back: while stopped there is a cabin at each end
  return tel.cabins.find((c) => (end === 0 ? c.u < 0.01 : c.u > 0.99)) || null;
}
function boardCabin(end) {
  UI.closeMenu && UI.closeMenu();
  const c = docked(end);
  if (!c) return false;
  if (G.money < 8) { UI.notify('The teleférico is $8.'); return false; }
  const seat = c.freeSeat(1);
  if (seat < 0) { UI.notify('🚡 This cabin is full.'); return false; }
  G.money -= 8; P().enterVehicle(c, seat);
  UI.notify(`🚡 Teleférico Cerro Esmeralda: ${end === 0 ? 'up to the summit, 300 m of cable over the forest' : 'down to Puerto Real'}. <b>Space</b> skips the ride.`, 5000);
  return true;
}
function cabinPrompt(c, I) {
  const a = telAt(tel.t);
  if (a.st === 'valley' || a.st === 'summit') {
    UI.prompt(`<b>E</b> Get off at the ${c.u > 0.5 ? 'summit' : 'valley'} station  •  leaves in ${Math.ceil(a.left)} s`);
    hudLine(`🚡 ${c.u > 0.5 ? 'Estación Cumbre, 66 m above the city' : 'Estación Valle, Puerto Real'}`);
    if (I.pressed('KeyE') || I.pressed('KeyF')) getOff(c);
    return;
  }
  const goingUp = (a.st === 'up') === (c.side > 0);
  UI.prompt('<b>Space</b> skip to the station');
  hudLine(`🚡 ${goingUp ? 'Up to the summit' : 'Down to Puerto Real'} • ${Math.ceil(a.left)} s • ${Math.round(c.pos.y - groundY(c.pos.x, c.pos.z, c.pos.y))} m above the forest`);
  if (I.pressed('Space')) fade(() => { if (P().vehicle !== c) return; tel.t = (a.st === 'up' ? T_DWELL + T_TRIP : T_CYCLE - 0.01) % T_CYCLE + 0.05; });
}

// ================================================================== Puerto Real's desks
const sleepTill8 = (msg) => { UI.closeMenu(); fade(() => { const p = P(); p.health = Math.max(p.health, 100); setClock(8); UI.notify(msg, 6000); }); return true; };
const CAP_FACTS = ['Puerto Real became the capital in 1821, when the governor moved here from Villa Esmeralda because the harbour was deeper.',
  'The dome of the Palacio is covered in copper from the old mine on Cerro Esmeralda. It went green within ten years.',
  'The Columna de la Independencia is exactly as tall as the old fort\'s flagpole was. Nobody remembers why that mattered.',
  'The national assembly meets in the east wing. Debates about the ferry timetable have lasted up to nine hours.'];
const MUSEUM_FACTS = ['A room of Taíno carvings found in the caves of the north coast.',
  'The figurehead of the San Telmo, the wreck that divers visit south of Puerto Pescador.',
  'A 3 m model of the island made in 1890 for a world fair. The airport is missing, for obvious reasons.',
  'Hurricane records going back to 1712, written in the margins of the church registers.'];
function initDesks() {
  const S = CAP_SPOTS;
  if (S.market) kiosk(S.market[0], S.market[1], 'Mercado Central', () => menu('MERCADO CENTRAL', 'PUERTO REAL • FRUTAS • PESCADO • COMIDA', [
    { name: 'Empanadas de pescado (+20 HP)', price: 6, kind: 'heal', value: 20 },
    { name: 'Plato del día: rice, beans, fried plantain (+50 HP)', price: 14, kind: 'heal', value: 50 },
    { name: 'Fresh mango juice (+10 HP)', price: 3, kind: 'heal', value: 10 },
    { name: 'Ask the stallholders for news', price: 0, kind: 'custom', buy: () => { UI.notify(pick(['"The buses? Every couple of minutes, if Hernán isn\'t driving."', '"Take the teleférico at sunset. Trust me."', '"The fishermen in Puerto Pescador sell cheaper, but it\'s a long ride."', '"They say there\'s a cave up north the smugglers used."']), 6000); return false; } },
  ], S.market, { greet: [] }), 3.2);
  if (S.capitol) kiosk(S.capitol[0], S.capitol[1], 'Palacio de Gobierno', () => menu('PALACIO DE GOBIERNO', 'REPÚBLICA DE ESMERALDA • VISITAS 9:00–17:00', [
    { name: 'Guided tour', price: 0, kind: 'custom', buy: () => { const h = gameClock().h; if (h < 9 || h >= 17) { UI.notify('Tours run from 9:00 to 17:00.'); return false; } UI.notify('🏛️ ' + pick(CAP_FACTS), 8000); return false; } },
    { name: 'Watch the changing of the guard', price: 0, kind: 'custom', buy: () => { UI.notify('💂 Two guards in white march across the plaza, stamp, turn, and stand very still. A child copies them perfectly.', 6000); return false; } },
  ], S.capitol, { greet: [] }), 3.4);
  if (S.museum) kiosk(S.museum[0], S.museum[1], 'Museo Nacional', () => menu('MUSEO NACIONAL', 'HISTORIA • ARTE • EL MAR • 9:00–18:00', [
    { name: 'Museum ticket', price: 10, kind: 'custom', buy: () => { const h = gameClock().h; if (h < 9 || h >= 18) { UI.notify('The museum is closed. Open 9:00 to 18:00.'); return false; } UI.notify('🖼️ ' + pick(MUSEUM_FACTS), 8000); return true; } },
  ], S.museum, { greet: [] }), 3.2);
  if (S.hotel) kiosk(S.hotel[0], S.hotel[1], 'Hotel Real: reception', () => menu('HOTEL REAL', '★★★★ • PUERTO REAL', [
    { name: 'A room for the night', note: 'sleep, full health, wake at 08:00', price: 260, kind: 'custom', buy: () => sleepTill8('🛏️ A night at the <b>Hotel Real</b>. Church bells and buses wake you at eight.') },
    { name: 'Rooftop bar: a mojito (+15 HP)', price: 12, kind: 'heal', value: 15 },
  ], S.hotel, { greet: [] }));
  if (S.cafe) kiosk(S.cafe[0], S.cafe[1], 'Café del Malecón', () => menu('CAFÉ DEL MALECÓN', 'CAFÉ • PASTELITOS • VISTA AL MAR', [
    { name: 'Café con leche (+10 HP)', price: 3, kind: 'heal', value: 10 },
    { name: 'Pastelito de guayaba (+15 HP)', price: 4, kind: 'heal', value: 15 },
  ], S.cafe, { greet: [] }));
  if (S.terminal) kiosk(S.terminal[0], S.terminal[1] - 2.5, 'Estación Central: tickets & timetable', () => menu('ESTACIÓN CENTRAL', 'AUTOBUSES ESMERALDA • LÍNEA 1 CIRCULAR', () => [
    { name: G.time < passUntil ? `Day pass (valid ${Math.ceil((passUntil - G.time) / 60)} more min)` : 'Day pass: unlimited rides', note: 'otherwise $2 a ride, pay as you board', price: G.time < passUntil ? 0 : 10, kind: 'custom', disabled: G.time < passUntil ? 'You already have one.' : null, buy: () => { passUntil = G.time + 1800; UI.notify('🎫 Day pass: ride any bus free for the next 30 minutes.'); return false; } },
    { name: 'Timetable: when is the next bus here?', price: 0, kind: 'custom', buy: () => { UI.notify(`🚌 ${etaText(stops[0])}`, 5000); return false; } },
    { name: 'Route map', price: 0, kind: 'custom', buy: () => { UI.notify(`🚌 Línea 1: ${stops.map((s) => s.name).join(' → ')} → back to Estación Central. Three buses on the loop.`, 9000); return false; } },
  ], S.terminal, { greet: [] }), 2.6);
  if (S.summitCafe) kiosk(S.summitCafe[0], S.summitCafe[1], 'Kiosco La Cumbre', () => menu('KIOSCO LA CUMBRE', 'CERRO ESMERALDA • ESTACIÓN CUMBRE', [
    { name: 'Hot chocolate (+15 HP)', price: 5, kind: 'heal', value: 15 },
    { name: 'Postcard of the island', price: 2, kind: 'custom', buy: () => { UI.notify('📮 A postcard: the whole island from up here, the capital, the old town, the hotel towers on the beach.', 5000); return true; } },
  ], S.summitCafe, { greet: [] }));
  if (S.lookout) kiosk(S.lookout[0], S.lookout[1], 'Look through the telescope ($1)', () => { if (G.money < 1) return; G.money -= 1; UI.notify(pick(['🔭 You find the ferry halfway across the strait, a wake like a white thread behind it.', '🔭 Puerto Real\'s green dome, the plaza, a bus pulling out of Estación Central.', '🔭 The San Telmo wreck: a dark shape on the reef off the south-west coast.', '🔭 The Torre Vela, and further away, the towers of Gran Solana on the horizon.']), 6000); }, 2.4);
}
function etaText(stop) {
  let best = 1e9, b = null;
  for (const bus of buses) {
    if (bus.mode === 'dwell' && bus.stopIx === stops.indexOf(stop)) return `A bus is here now, leaving in ${Math.ceil(bus.dwellT)} s.`;
    const d = ahead(bus.s, stop.s); if (d < best) { best = d; b = bus; }
  }
  const legs = stops.filter((s) => ahead(b.s, s.s) < best).length;
  return `Next bus in about ${Math.max(1, Math.round((best / 9 + legs * 10) / 60 * 10) / 10)} min (${Math.round(best)} m away).`;
}

// ================================================================== init / update
const shelters = [];
function buildShelters() {
  const green = mat(0x1f7a5c, 0.5, 0.2), glassM = mat(0x8fb7c8, 0.1, 0.3, { transparent: true, opacity: 0.45 }), dark = mat(0x2a2d33, 0.6, 0.4), seatM = mat(0x9aa3ab, 0.5, 0.5);
  for (const st of stops) {
    const k = kerb(st), y = groundY(k.x, k.z, 30), g = new THREE.Group();
    const add = (geo, m, x, yy, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, yy, z); o.castShadow = true; g.add(o); return o; };
    add(new THREE.BoxGeometry(4.2, 0.15, 1.8), green, 0, 2.6, 0.2);           // roof (local z = away from the road)
    add(new THREE.BoxGeometry(4, 2.3, 0.06), glassM, 0, 1.3, 1.05);           // back panel
    for (const x of [-2, 2]) add(new THREE.BoxGeometry(0.1, 2.6, 0.1), dark, x, 1.3, 1);
    add(new THREE.BoxGeometry(2.6, 0.1, 0.45), seatM, 0, 0.5, 0.75);
    // the stop sign: a pole with a green plate
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#1f7a5c'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 44px sans-serif'; x.fillText('🚌 1', 128, 52);
    x.font = 'bold 22px sans-serif'; x.fillText(st.name.toUpperCase().slice(0, 22), 128, 100);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    add(new THREE.BoxGeometry(0.08, 3, 0.08), dark, 2.6, 1.5, -0.3);
    for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshBasicMaterial({ map: t, side: THREE.FrontSide })); p.position.set(2.6, 2.75, -0.3 + s * 0.05); p.rotation.y = s > 0 ? 0 : Math.PI; g.add(p); }
    g.traverse((o) => { o.userData.noBatch = true; });
    // face away from the road: local +z points from the kerb outwards (along the bus's right)
    g.position.set(k.x, y, k.z); g.rotation.y = Math.atan2(k.rx, k.rz); G.scene.add(g);
    const bx = k.x + k.rx * 1.05, bz = k.z + k.rz * 1.05;
    G.static.add({ minX: bx - (Math.abs(k.rz) * 2 + 0.1), maxX: bx + (Math.abs(k.rz) * 2 + 0.1), minZ: bz - (Math.abs(k.rx) * 2 + 0.1), maxZ: bz + (Math.abs(k.rx) * 2 + 0.1), minY: y, maxY: y + 2.6 });
    st.kerb = k; st.y = y; st.pull = Math.max(0, Math.hypot(k.x - PX[st.i], k.z - PZ[st.i]) - 3.4);
    shelters.push(g);
    // kiosks: board the bus when it is here, otherwise the timetable
    const here = () => buses.find((b) => b.mode === 'dwell' && stops[b.stopIx] === st);
    const kb = kiosk(k.x - k.rx * 0.6, k.z - k.rz * 0.6, '', () => { const b = here(); if (b) board(b); }, 3.4, () => !!here() && !P().vehicle);
    dynLabel(kb, () => { const b = here(); return b ? `🚌 Board Línea 1 → ${stops[(b.stopIx + 1) % stops.length].name} (${G.time < passUntil ? 'day pass' : '$2'})` : 'Bus stop'; });
    const ki = kiosk(k.x + k.rx * 0.4, k.z + k.rz * 0.4, '', () => UI.notify(`🚌 <b>${st.name}</b> • Línea 1 Circular. ${etaText(st)}`, 4500), 2.6, () => !here() && !P().vehicle);
    dynLabel(ki, () => `🚌 Bus stop: ${st.name} (timetable)`);
    (G.blips || (G.blips = [])).push({ x: k.x, z: k.z, c: '#1f9e6c', r: 2 });
  }
}
let waitT = 0;
function updateStops(dt) {
  waitT -= dt; if (waitT > 0) return; waitT = 1;
  const pl = P(), pp = pl.vehicle ? pl.vehicle.pos : pl.pos;
  for (const st of stops) {
    if (!st.kerb) continue;
    const d = Math.hypot(st.kerb.x - pp.x, st.kerb.z - pp.z);
    // people only gather at stops near the player; far away they quietly go home
    if (d > 260) { for (const p of st.waiting) if (!p.removed) p.remove(); st.waiting.length = 0; continue; }
    if (st.waiting.length < 3 && Math.random() < 0.08 && d > 25) {
      const k = st.kerb, o = rand(-1.6, 1.6);
      const p = new Person('ped', k.x + Math.sin(k.h) * o + k.rx * 0.6, k.z + Math.cos(k.h) * o + k.rz * 0.6);
      p.noRecycle = true; p.heading = k.h - Math.PI / 2;
      const pose = pick(['phone', null, null, 'talk']);
      p.task = (q) => { q.speed = 0; q.pose = pose; q.face && q.face(q.pos.x - k.rx * 5, q.pos.z - k.rz * 5, 0.016, 2); };
      st.waiting.push(p);
    }
  }
}
// minimap: Línea 1 drawn once onto the shared map image (HUD minimap and the phone map), a stop dot at each stop
function drawRouteOnMap() {
  const c = minimapCanvas && minimapCanvas.getContext('2d');
  if (!c || !N) return;
  const P = (x, z) => [(x - MAP.x0) * MAP.s, (z - MAP.z0) * MAP.s];
  c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
  for (const [w, col] of [[4.2, 'rgba(255,255,255,0.85)'], [2.4, '#1f7a5c']]) {
    c.lineWidth = w; c.strokeStyle = col; c.beginPath();
    for (let i = 0; i <= N; i += 3) { const [a, b] = P(PX[i % N], PZ[i % N]); if (i) c.lineTo(a, b); else c.moveTo(a, b); }
    c.closePath(); c.stroke();
  }
  for (const st of stops) { const [a, b] = P(PX[st.i], PZ[st.i]); c.beginPath(); c.arc(a, b, 3.2, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = '#1f7a5c'; c.stroke(); }
  c.restore();
}
export function initEsTransit() {
  buildPath();
  buildShelters();     // first: a stop beside a junction may slide along the route, and the map dots follow it
  drawRouteOnMap();
  for (let i = 0; i < 3; i++) buses.push(new Bus(i, (i / 3) * LEN + 5));
  const T = CAP_SPOTS.tel;
  if (T) {
    tel = { T, t: T_DWELL * 0.3, cabins: [new Cabin(1, 0xc0392b), new Cabin(-1, 0x1f7a5c)] };
    // a couple of tourists already riding
    for (const c of tel.cabins) { const p = new Person('ped', T.base[0], T.base[1]); p.noRecycle = true; p.enterVehicle(c, 2 + (c.side > 0 ? 0 : 1)); }
    updateTel(0);
    for (const end of [0, 1]) {
      const [x, z] = end === 0 ? T.base : T.top;
      const k = kiosk(x, z, '', () => boardCabin(end), 4.2, () => !!docked(end) && !P().vehicle);
      dynLabel(k, () => `🚡 Ride the Teleférico ${end === 0 ? 'up to the summit' : 'down to Puerto Real'} ($8)`);
      const ki = kiosk(x, z, '', () => { const a = telAt(tel.t); UI.notify(`🚡 Teleférico Cerro Esmeralda: the cabin ${a.st === 'up' || a.st === 'down' ? `arrives in ${Math.ceil(a.left)} s` : `at the other station leaves in ${Math.ceil(a.left)} s`}. $8 a ride.`, 4500); }, 4.2, () => !docked(end) && !P().vehicle);
      dynLabel(ki, () => '🚡 Teleférico: next cabin');
    }
  }
  initDesks();
  G.esTransit = { buses, stops, get tel() { return tel; }, telAt, docked, board, boardCabin, getOff, etaText, len: () => LEN };
}
export function updateEsTransit(dt) {
  if (!N) return;
  for (const b of buses) b.update(dt);
  updateTel(dt);
  updateStops(dt);
  if (G.capFlag) G.capFlag.rotation.y = Math.sin(G.time * 2.2) * 0.25;
}
// main.js interactions(): the player is riding one of these
export function ridePrompt(v, I) {
  if (v.isBus) busPrompt(v, I);
  else if (v.isCabin) cabinPrompt(v, I);
  else if (v.ridePrompt) v.ridePrompt(I);   // other rides (the parasail) bring their own prompt
}
