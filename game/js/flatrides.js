// Parque Maravilla's flat rides. Each one is a real machine: a motion program moves its gondolas / seats, riders
// (visitors and the player) sit in them, and it runs through the shared attraction API (attractions.js): a queue
// line at its entrance, boarding, a cycle, unloading at the exit, opening hours, breakdowns and running costs.
//  - TORRE MIRADOR: the observation tower in the Plaza Central. A glass ring gondola climbs 80 m and turns once
//  - CAÍDA DEL CÓNDOR: drop tower. A slow turning climb to 64 m, a random hold, 2.75 s of free fall, magnetic brakes
//  - PÉNDULO: giant pendulum. A 22 m arm swings up to 120° each way while the 24-seat disc spins
//  - SILLAS VOLADORAS: wave swinger. The canopy lifts 8 m, spins up and tilts; the chairs fly out on their chains
//  - CARRUSEL MARAVILLA: a carousel of 24 horses that rise and fall as it turns (family)
//  - NORIA: a 46 m Ferris wheel. It steps round a gondola at a time; each gondola loads at the bottom (family)
//  - TAZAS LOCAS: spinning cups on three turntables on a turning platform (family)
// The rider's seat is a vehicle (a Ride), so the player rides with the on-board camera from coasters.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, clamp } from './game.js';
import { UI } from './ui.js';
import * as TX from './textures.js';
import { pkHeight, PLAZA } from './park.js';
import { Ride } from './esmeraldatransit.js';
import { makeQueue, registerAttraction } from './attractions.js';

const TAU = Math.PI * 2;
const ss = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const env = (T, up, down, D) => Math.min(ss(T / up), 1 - ss((T - (D - down)) / down));   // ramp up, hold, ramp down
const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 });
const GLOWS = [];
const glow = (c) => { const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.15, roughness: 0.4 }); GLOWS.push(m); return m; };
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

// ---------------------------------------------------------------- geometry helpers (one merged, vertex-coloured mesh per part)
function paint(geo, c) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  const n = g.attributes.position.count, col = new Float32Array(n * 3), cc = new THREE.Color(c);
  for (let i = 0; i < n; i++) { col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const at = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { if (rx) geo.rotateX(rx); if (ry) geo.rotateY(ry); if (rz) geo.rotateZ(rz); geo.translate(x, y, z); return geo; };
const box = (w, h, d, c, x, y, z, rx, ry, rz) => paint(at(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz), c);
const cyl = (r0, r1, h, c, x, y, z, rx, ry, rz, seg = 12) => paint(at(new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, ry, rz), c);
// a beam from a to b (thin box)
function beam(a, b, t, c) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.BoxGeometry(t, L, t); g.translate(0, L / 2, 0);
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)); g.translate(a[0], a[1], a[2]);
  return paint(g, c);
}
// a ring (lathe of a rectangle): inner radius r0, outer r1, height h
const ring = (r0, r1, h, c, y = 0, seg = 40) => paint(at(new THREE.LatheGeometry([new THREE.Vector2(r0, 0), new THREE.Vector2(r1, 0), new THREE.Vector2(r1, h), new THREE.Vector2(r0, h), new THREE.Vector2(r0, 0)], seg), 0, y, 0), c);
function meshOf(parts, parent, mat = VC, shadow = true) {
  const m = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false), mat);
  m.castShadow = shadow; m.receiveShadow = true; m.userData.noBatch = true; parent.add(m); return m;
}
// a ride chair: cushion top 0.56 above the car's origin, a back, a lap bar. The rider's root sits 0.6 below the cushion
function chairParts(c, opts = {}) {
  const p = [box(0.56, 0.12, 0.52, c, 0, 0.5, 0), box(0.56, 0.75, 0.1, c, 0, 0.9, -0.27)];
  if (opts.bar !== false) p.push(box(0.6, 0.06, 0.06, opts.bar || 0x222222, 0, 0.95, 0.42), box(0.05, 0.4, 0.05, opts.bar || 0x222222, 0.3, 0.76, 0.42), box(0.05, 0.4, 0.05, opts.bar || 0x222222, -0.3, 0.76, 0.42));
  if (opts.legs !== false) p.push(box(0.08, 0.45, 0.08, 0x555b63, 0, 0.22, 0));
  return p;
}
const SEAT = [0, -0.04, 0.05];

// ================================================================== a seat / gondola: a vehicle the riders sit in
class FlatCar extends Ride {
  constructor(fr, shape, parts, seatPos, parent) {
    const g = new THREE.Group();
    if (parts.length) meshOf(parts, g);
    super(fr.name, 'flat:' + fr.key + ':' + shape, g, seatPos, 1.6, 0);
    this.flat = fr; this.isCoasterCar = true; this.isFlatCar = true; this.quiet = true; this.thrill = 0;
    g.userData.noBatch = true; parent.add(g);
  }
  ridePrompt() { const f = this.flat; UI.prompt(`🎡 <b>${f.name}</b> • ${f.promptText(this)}`); }
}

// ================================================================== a flat ride
const FLATS = [];
class FlatRide {
  constructor(def) {
    Object.assign(this, { dwell: 20, kids: false, thrill: 0.3, runCost: 6 }, def);
    this.y = pkHeight(this.x, this.z);
    this.root = new THREE.Group(); this.root.position.set(this.x, this.y, this.z); this.root.userData.noBatch = true; G.scene.add(this.root);
    this.cars = []; this.T = 0; this.thr = 0; this.stats = { rides: 0, riders: 0 };
    this.trains = [{ cars: this.cars, mode: 'load', t: this.dwell, id: 0 }];
    const dx = Math.sin(this.eDir), dz = Math.cos(this.eDir);
    this.entry = [this.x + dx * this.eR, this.z + dz * this.eR];
    this.exit = [this.entry[0] - dz * 8 - dx * 1.5, this.entry[1] + dx * 8 - dz * 1.5];
    this.build();
    this.pose(0, 0); this.root.updateMatrixWorld(true); this.syncCars();
    this.buildSign(dx, dz);
    for (const [x, z, r, y0, y1] of this.colliders || []) G.static.add({ minX: this.x + x - r, maxX: this.x + x + r, minZ: this.z + z - r, maxZ: this.z + z + r, minY: this.y + y0, maxY: this.y + y1 });
  }
  car(shape, parts, seatPos, parent) { const c = new FlatCar(this, shape, parts, seatPos, parent); c.idx = this.cars.length; this.cars.push(c); return c; }
  buildSign(dx, dz) {
    const sx = this.entry[0] + dz * 7.5 + dx * 1, sz = this.entry[1] - dx * 7.5 + dz * 1, y = pkHeight(sx, sz);
    const tex = TX.sign(this.name, this.sub || '', this.signBg || '#7a1f5c', '#ffffff');
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.15), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, side: THREE.DoubleSide }));
    bd.position.set(sx, y + 3.6, sz); bd.rotation.y = this.eDir; bd.userData.noBatch = true; G.scene.add(bd);
    GLOWS.push(bd.material); bd.material.userData.base = 0.35;
    const posts = new THREE.Mesh(mergeGeometries([cyl(0.07, 0.07, 4.2, 0x2b3340, -2.8, 2.1, 0), cyl(0.07, 0.07, 4.2, 0x2b3340, 2.8, 2.1, 0)]), VC);
    posts.position.set(sx, y, sz); posts.rotation.y = this.eDir; posts.userData.noBatch = true; G.scene.add(posts);
  }
  // world positions of the cars (the player's position follows their seat)
  syncCars() {
    for (const c of this.cars) {
      c.root.getWorldPosition(c.pos); c.root.getWorldQuaternion(_q); _e.setFromQuaternion(_q, 'YXZ'); c.heading = _e.y;
      c.thrill = this.thr;
      if (G.player.vehicle === c) G.player.pos.copy(c.pos);
    }
  }
  seatWorld(car, k, fwd = 1.2) { _v.set(car.seatPos[k][0], 0, car.seatPos[k][2] + fwd).applyMatrix4(car.root.matrixWorld); return [_v.x, _v.z]; }
  promptText(car) {
    const tr = this.trains.find((t) => t.cars.includes(car));
    if (tr && tr.mode === 'load') return this.att && this.att.boarding.size ? 'boarding…' : `starts in ${Math.max(0, Math.ceil(tr.t))} s`;
    return this.runText ? this.runText(car) : 'enjoy the ride';
  }
  // the usual cycle: load → run the program for D seconds → unload
  update(dt) {
    const att = this.att, tr = this.trains[0];
    if (tr.mode === 'load') {
      tr.t -= dt;
      att.loadStep(this, tr, dt);
      const someone = att.riderCount(tr) > 0 || att.queue.list.length > 0 || att.playerWaiting;
      if (tr.t <= 0 && (someone || tr.t < -40) && att.canDispatch(this, tr)) {
        tr.mode = 'run'; this.T = 0; this.stats.rides++; tr.riders = att.riderCount(tr); this.stats.riders += tr.riders;
        if (this.start) this.start();
      }
    } else {
      this.T += dt;
      if (this.T >= this.D) {
        this.T = 0; tr.mode = 'load'; tr.t = this.dwell;
        this.pose(0, dt); this.root.updateMatrixWorld(true); this.syncCars();
        att.unload(this, tr);
      }
    }
    this.pose(tr.mode === 'run' ? this.T : 0, dt);
  }
  attraction() {
    const fr = this;
    return {
      key: fr.key, name: fr.name, kind: 'flat', kids: fr.kids, thrill: fr.thrill, entry: fr.entry, exit: fr.exit,
      capacity: fr.capacity || fr.cars.reduce((n, c) => n + c.seatPos.length, 0), cycle: fr.cycle || fr.D + fr.dwell,
      runCost: fr.runCost, mtbf: fr.mtbf || 1800,
      queue: makeQueue(fr, fr.entry), ride: fr,
      seatList(tr) { const out = []; tr.cars.forEach((c, ci) => c.seatPos.forEach((_, k) => out.push([ci, k]))); return out; },
      stationPoint: () => [fr.x, fr.z],
      boardPoint: (tr, ci, k) => fr.seatWorld(tr.cars[ci], k, fr.boardFwd ?? 1.2),
      exitPoint: () => [fr.exit[0] + (Math.random() - 0.5) * 2, fr.exit[1] + (Math.random() - 0.5) * 2],
      near: (r) => { const pp = G.player.vehicle ? G.player.vehicle.pos : G.player.pos; return Math.hypot(pp.x - fr.x, pp.z - fr.z) < r; },
    };
  }
}

// ================================================================== TORRE MIRADOR (observation tower, Plaza Central)
class Mirador extends FlatRide {
  build() {
    const H = 92, R = this.root;
    const st = [cyl(7.4, 7.6, 0.35, 0xd8d2c4, 0, 0.17, 0, 0, 0, 0, 40), cyl(1.5, 1.7, H, 0xf2f2f2, 0, H / 2, 0, 0, 0, 0, 20)];
    for (let y = 12; y < H; y += 14) st.push(cyl(1.62, 1.62, 0.9, 0xc81e2e, 0, y, 0, 0, 0, 0, 20));
    st.push(cyl(3.6, 2.2, 3.2, 0x2b3340, 0, H + 1.4, 0, 0, 0, 0, 20), cyl(0.18, 0.12, 12, 0xdddddd, 0, H + 9, 0));
    meshOf(st, R);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), glow(0xff2020)); lamp.position.set(0, H + 15.2, 0); R.add(lamp);
    // the ring gondola: floor, inner sleeve, roof, a glass wall, a band of lights underneath
    const gd = this.gondola = new THREE.Group(); R.add(gd);
    meshOf([ring(2.0, 6.3, 0.35, 0x39414c), ring(2.0, 2.3, 2.9, 0x8a929c), ring(2.0, 6.4, 0.3, 0xf2f2f2, 2.9), ring(6.3, 6.45, 0.25, 0xc81e2e, 2.85)], gd);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(6.25, 6.25, 2.55, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x9fc6e0, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
    glass.position.y = 1.62; glass.userData.noBatch = true; gd.add(glass);
    const band = new THREE.Mesh(new THREE.TorusGeometry(6.3, 0.09, 6, 64), glow(0xffe8a0)); band.rotation.x = Math.PI / 2; band.position.y = -0.02; gd.add(band);
    const N = 20;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, c = this.car('seat', chairParts(0x1d5fbf, { bar: false }), [SEAT], gd);
      c.root.position.set(Math.sin(a) * 4.4, 0.35, Math.cos(a) * 4.4); c.root.rotation.y = a;
    }
    this.colliders = [[0, 0, 1.7, 0, H]];
  }
  pose(T) {
    const h = T < 50 ? 80 * ss(T / 50) : T < 90 ? 80 : 80 * (1 - ss((T - 90) / 50));
    this.gondola.position.y = 0.35 + h; this.gondola.rotation.y = TAU * ss(T / this.D); this.h = h; this.thr = 0;
  }
  runText() { return `${Math.round(this.h)} m above the plaza${this.h > 70 ? ' • the whole archipelago below' : ''}`; }
}

// ================================================================== CAÍDA DEL CÓNDOR (drop tower)
class DropTower extends FlatRide {
  build() {
    const H = 78, R = this.root;
    const st = [cyl(6, 6.2, 0.35, 0xc9c2b2, 0, 0.17, 0, 0, 0, 0, 32), box(1.9, H, 1.9, 0x23285e, 0, H / 2, 0)];
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) st.push(cyl(0.22, 0.22, H, 0xe8e8e8, x * 1.05, H / 2, z * 1.05, 0, 0, 0, 8));
    for (let y = 3; y < H; y += 3) st.push(box(2.3, 0.12, 2.3, 0xe8e8e8, 0, y, 0));
    st.push(box(4.2, 3.2, 4.2, 0x23285e, 0, H + 1.6, 0), box(4.4, 0.3, 4.4, 0xffb300, 0, H + 3.3, 0));
    meshOf(st, R);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.5, 4.3), glow(0xffb300)); crown.position.y = H; R.add(crown);
    const car = this.carriage = new THREE.Group(); R.add(car);
    meshOf([ring(1.25, 3.5, 0.5, 0xffb300, 0.0, 32), ring(1.25, 1.45, 1.6, 0x23285e, 0.0, 32)], car);
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, c = this.car('seat', chairParts(0xc81e2e, { bar: 0xffb300, legs: false }), [SEAT], car);
      c.root.position.set(Math.sin(a) * 2.75, -0.05, Math.cos(a) * 2.75); c.root.rotation.y = a;
    }
    this.colliders = [[0, 0, 1.4, 0, H]];
  }
  start() { this.hold = 3 + Math.random() * 4; this.D = 35 + this.hold + 2.75 + 1.1 + 8; }
  pose(T) {
    const hold = this.hold || 4, t0 = 35 + hold;
    let y, th;
    if (T < 35) { y = 64 * ss(T / 35); th = 0.25 + 0.4 * (T / 35); this.car0Rot = TAU * ss(T / 35); }
    else if (T < t0) { y = 64; th = 0.75; this.car0Rot = 0; }
    else {
      const td = T - t0;
      if (td < 2.75) { y = 64 - 4.905 * td * td; th = 1; }
      else if (td < 3.85) { const tb = td - 2.75; y = 26.9 - (27 * tb - 12.25 * tb * tb); th = 0.9; }
      else { y = 12.02 * (1 - ss((td - 3.85) / 8)); th = 0.35; }
    }
    if (T === 0) { y = 0; th = 0; this.car0Rot = 0; }
    this.carriage.position.y = 0.45 + y; this.carriage.rotation.y = this.car0Rot || 0; this.h = y; this.thr = th;
    this.phase = T < 35 ? 'up' : T < t0 ? 'hold' : 'drop';
  }
  runText() { return this.phase === 'up' ? `climbing: ${Math.round(this.h)} m` : this.phase === 'hold' ? `${Math.round(this.h)} m up… wait for it` : 'FREE FALL!'; }
}

// ================================================================== PÉNDULO (giant pendulum)
class Pendulum extends FlatRide {
  build() {
    const RA = this.RA = 22, P = RA + 0.6, R = this.root;
    const st = [cyl(6.5, 6.7, 0.3, 0xc9c2b2, 0, 0.15, 0, 0, 0, 0, 32)];
    for (const s of [-1, 1]) {
      st.push(beam([-13, 0, s * 7.5], [0, P, s * 5.2], 1.1, 0x3a3f8f), beam([13, 0, s * 7.5], [0, P, s * 5.2], 1.1, 0x3a3f8f), beam([-6.5, P / 2, s * 6.35], [6.5, P / 2, s * 6.35], 0.6, 0x3a3f8f));
    }
    st.push(cyl(0.8, 0.8, 10.6, 0x8a929c, 0, P, 0, Math.PI / 2, 0, 0, 14));
    meshOf(st, R);
    const piv = this.pivot = new THREE.Group(); piv.position.y = P; R.add(piv);
    meshOf([box(1.1, RA - 1, 1.1, 0xff6a00, 0, -(RA - 1) / 2, 0), box(3, 3, 3, 0x3a3f8f, 0, 0, 0)], piv);
    const disc = this.disc = new THREE.Group(); disc.position.y = -RA; piv.add(disc);
    meshOf([ring(1.0, 4.9, 0.45, 0xff6a00, -0.3, 32), cyl(1.0, 1.4, 1.6, 0x3a3f8f, 0, 0.5, 0, 0, 0, 0, 16)], disc);
    const lights = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.08, 6, 48), glow(0x66ccff)); lights.rotation.x = Math.PI / 2; lights.position.y = -0.3; disc.add(lights);
    const N = 24;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, c = this.car('seat', chairParts(0x23285e, { bar: 0xffb300, legs: false }), [SEAT], disc);
      c.root.position.set(Math.sin(a) * 4.1, 0.0, Math.cos(a) * 4.1); c.root.rotation.y = a;
    }
    this.spin = 0;
    this.colliders = [[-11, 7.5, 1, 0, 6], [11, 7.5, 1, 0, 6], [-11, -7.5, 1, 0, 6], [11, -7.5, 1, 0, 6]];
  }
  pose(T, dt) {
    const A = (120 * Math.PI / 180) * (T ? env(T, 28, 24, this.D) : 0);
    const th = A * Math.sin(TAU * T / 7.2);
    this.spin += dt * 0.8 * (T ? env(T, 8, 8, this.D) : 0);
    this.pivot.rotation.z = th; this.disc.rotation.y = this.spin; this.thr = A / (120 * Math.PI / 180); this.ang = th;
  }
  runText() { return `swinging ${Math.round(Math.abs(this.ang) * 180 / Math.PI)}° • ${Math.round(this.RA * (1 - Math.cos(this.ang)))} m up`; }
}

// ================================================================== SILLAS VOLADORAS (wave swinger)
class Swings extends FlatRide {
  build() {
    const R = this.root, CH = this.CH = 7, Y0 = this.Y0 = CH + 0.62;
    meshOf([cyl(10, 10.2, 0.3, 0xd8d2c4, 0, 0.15, 0, 0, 0, 0, 40), cyl(0.95, 1.15, 19, 0x2a9d8f, 0, 9.5, 0, 0, 0, 0, 16), cyl(1.6, 1.6, 1.0, 0xe9c46a, 0, 19.3, 0, 0, 0, 0, 16)], R);
    const top = this.top = new THREE.Group(); top.position.y = Y0; R.add(top);
    // a striped canopy (vertex colours by sector) and a rim of lights
    const cone = new THREE.ConeGeometry(7.6, 2.6, 24, 1, true).toNonIndexed(); cone.translate(0, 1.3, 0);
    const pc = cone.attributes.position, col = new Float32Array(pc.count * 3), A = new THREE.Color(0xe76f51), B = new THREE.Color(0xfff3d6);
    for (let i = 0; i < pc.count; i += 3) { const cx = (pc.getX(i) + pc.getX(i + 1) + pc.getX(i + 2)) / 3, cz = (pc.getZ(i) + pc.getZ(i + 1) + pc.getZ(i + 2)) / 3; const c = Math.floor(((Math.atan2(cx, cz) + Math.PI) / TAU) * 12) % 2 ? A : B; for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3); }
    cone.setAttribute('color', new THREE.BufferAttribute(col, 3)); cone.deleteAttribute('uv');
    const canopy = new THREE.Mesh(cone, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide })); canopy.castShadow = true; canopy.userData.noBatch = true; top.add(canopy);
    meshOf([ring(1.0, 7.0, 0.35, 0x264653, 0)], top);
    const lights = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.1, 6, 64), glow(0xfff0b0)); lights.rotation.x = Math.PI / 2; top.add(lights);
    this.hinges = [];
    const N = 24;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, h = new THREE.Group(); h.position.set(Math.sin(a) * 6.5, 0, Math.cos(a) * 6.5); h.rotation.y = a; top.add(h);
      const sw = new THREE.Group(); h.add(sw); this.hinges.push(sw);
      const parts = [...chairParts([0xe76f51, 0x2a9d8f, 0xe9c46a][i % 3], { legs: false, bar: 0x333333 }), cyl(0.025, 0.025, CH, 0x9aa1a8, 0.3, 0.6 + CH / 2, 0, 0, 0, 0, 4), cyl(0.025, 0.025, CH, 0x9aa1a8, -0.3, 0.6 + CH / 2, 0, 0, 0, 0, 4)];
      const c = this.car('chair', parts, [SEAT], sw);
      c.root.position.set(0, -CH - 0.6, 0); c.root.rotation.y = Math.PI / 2;   // facing the way the canopy turns
    }
    this.rot = 0; this.phi = 0;
    this.colliders = [[0, 0, 1.15, 0, 19]];
  }
  pose(T, dt) {
    const e = T ? env(T, 10, 10, this.D) : 0, w = 1.15 * e;
    this.rot += w * dt;
    let phi = this.phi; for (let k = 0; k < 3; k++) phi = Math.atan((w * w * (6.5 + this.CH * Math.sin(phi))) / 9.81);
    this.phi += (phi - this.phi) * Math.min(1, dt * 1.6);
    const lift = 8 * (T ? env(T, 14, 12, this.D) : 0);
    this.top.position.y = this.Y0 + lift; this.top.rotation.set(0.12 * e * Math.sin(T * 0.45), this.rot, 0.12 * e * Math.cos(T * 0.45), 'YXZ');
    for (const h of this.hinges) h.rotation.x = -this.phi;
    this.thr = 0.45 * e; this.w = w;
  }
  runText() { return `flying at ${Math.round(this.w * (6.5 + this.CH * Math.sin(this.phi)) * 3.6)} km/h`; }
}

// ================================================================== CARRUSEL MARAVILLA (carousel)
class Carousel extends FlatRide {
  build() {
    const R = this.root;
    meshOf([cyl(10.4, 10.6, 0.3, 0xd8d2c4, 0, 0.15, 0, 0, 0, 0, 40), cyl(1.3, 1.3, 7.5, 0xe9c46a, 0, 3.75, 0, 0, 0, 0, 16)], R);
    const plat = this.plat = new THREE.Group(); R.add(plat);
    const cone = new THREE.ConeGeometry(10.6, 3.2, 28, 1, true).toNonIndexed(); cone.translate(0, 7.6, 0);
    const pc = cone.attributes.position, col = new Float32Array(pc.count * 3), A = new THREE.Color(0xc81e2e), B = new THREE.Color(0xfff6e6);
    for (let i = 0; i < pc.count; i += 3) { const cx = (pc.getX(i) + pc.getX(i + 1) + pc.getX(i + 2)) / 3, cz = (pc.getZ(i) + pc.getZ(i + 1) + pc.getZ(i + 2)) / 3; const c = Math.floor(((Math.atan2(cx, cz) + Math.PI) / TAU) * 14) % 2 ? A : B; for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3); }
    cone.setAttribute('color', new THREE.BufferAttribute(col, 3)); cone.deleteAttribute('uv');
    const roof = new THREE.Mesh(cone, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide })); roof.castShadow = true; roof.userData.noBatch = true; plat.add(roof);
    meshOf([cyl(9.8, 9.8, 0.4, 0x8a5a3c, 0, 0.5, 0, 0, 0, 0, 40), paint(at(new THREE.CylinderGeometry(10.5, 10.5, 0.9, 40, 1, true), 0, 5.6, 0), 0xe9c46a)], plat);
    const bulbs = new THREE.Mesh(new THREE.TorusGeometry(10.55, 0.1, 6, 80), glow(0xfff0b0)); bulbs.rotation.x = Math.PI / 2; bulbs.position.y = 5.2; plat.add(bulbs);
    const COLS = [0xfff6e6, 0x2b2b2b, 0x9b6b43, 0xd9b48f, 0xffffff];
    this.horses = [];
    for (const [r, n] of [[8.1, 14], [5.8, 10]]) for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (r < 7 ? 0.3 : 0), cc = COLS[(i + n) % COLS.length];
      const parts = [
        box(0.46, 0.5, 1.3, cc, 0, 1.05, 0), box(0.3, 0.75, 0.3, cc, 0, 1.45, 0.62, -0.5), box(0.28, 0.3, 0.55, cc, 0, 1.78, 0.85),
        box(0.1, 0.65, 0.1, cc, 0.16, 0.55, 0.45, 0.4), box(0.1, 0.65, 0.1, cc, -0.16, 0.55, 0.45, -0.2), box(0.1, 0.65, 0.1, cc, 0.16, 0.55, -0.45, -0.4), box(0.1, 0.65, 0.1, cc, -0.16, 0.55, -0.45, 0.2),
        box(0.5, 0.08, 0.5, 0xc81e2e, 0, 1.33, -0.1), cyl(0.05, 0.05, 6.2, 0xe9c46a, 0, 2.6, 0.62, 0, 0, 0, 6),
      ];
      const c = this.car('horse', parts, [[0, 0.77, -0.1]], plat);
      c.root.position.set(Math.sin(a) * r, 0.7, Math.cos(a) * r); c.root.rotation.y = a + Math.PI / 2; c.bob = i * 0.9;
      this.horses.push(c);
    }
    this.rot = 0;
    this.colliders = [[0, 0, 1.3, 0, 7.5]];
  }
  pose(T, dt) {
    const e = T ? env(T, 6, 6, this.D) : 0, w = 0.5 * e;
    this.rot += w * dt; this.plat.rotation.y = this.rot; this.ph = (this.ph || 0) + dt * 2.2 * e;
    for (const h of this.horses) h.root.position.y = 0.7 + 0.28 * Math.sin(this.ph + h.bob) * e;
    this.thr = 0.12 * e;
  }
  runText() { return 'round and round…'; }
}

// ================================================================== NORIA (Ferris wheel): steps round, one gondola loads at a time
class Ferris extends FlatRide {
  build() {
    const R = this.root, RW = this.RW = 20, HANG = 2.7, AX = this.AX = RW + HANG + 0.6, N = this.N = 16;
    const st = [box(6, 0.5, 5, 0xc9c2b2, 0, 0.25, 1.2)];
    for (const s of [-1, 1]) st.push(beam([-11, 0, s * 4.6], [0, AX, s * 2.6], 0.9, 0xf2f2f2), beam([11, 0, s * 4.6], [0, AX, s * 2.6], 0.9, 0xf2f2f2), beam([-5.5, AX / 2, s * 3.6], [5.5, AX / 2, s * 3.6], 0.5, 0xf2f2f2));
    st.push(cyl(0.7, 0.7, 5.6, 0x8a929c, 0, AX, 0, Math.PI / 2, 0, 0, 14));
    meshOf(st, R);
    const wheel = this.wheel = new THREE.Group(); wheel.position.y = AX; R.add(wheel);
    const wp = [cyl(1.6, 1.6, 3.4, 0x1d5fbf, 0, 0, 0, Math.PI / 2, 0, 0, 16)];
    for (const z of [-1.6, 1.6]) {
      wp.push(paint(at(new THREE.TorusGeometry(RW, 0.22, 6, 96), 0, 0, z), 0x1d5fbf));
      for (let i = 0; i < N; i++) { const a = (i / N) * TAU; wp.push(beam([0, 0, z * 0.6], [Math.cos(a) * RW, Math.sin(a) * RW, z], 0.18, 0xf2f2f2)); }
    }
    for (let i = 0; i < N; i++) { const a = (i / N) * TAU; wp.push(cyl(0.12, 0.12, 3.2, 0x1d5fbf, Math.cos(a) * RW, Math.sin(a) * RW, 0, Math.PI / 2, 0, 0, 6)); }
    meshOf(wp, wheel);
    for (const z of [-1.8, 1.8]) { const l = new THREE.Mesh(new THREE.TorusGeometry(RW + 0.25, 0.16, 6, 120), glow([0xff4fa3, 0x37a3ff][z > 0 ? 1 : 0])); l.position.z = z; wheel.add(l); }
    const gs = this.gGroup = new THREE.Group(); R.add(gs);
    const COLS = [0xe63946, 0xf4a261, 0xe9c46a, 0x2a9d8f, 0x457b9d, 0x9b5de5, 0xf15bb5, 0x00bbf9];
    this.trains = [];
    for (let i = 0; i < N; i++) {
      const c0 = COLS[i % COLS.length];
      const parts = [box(2.3, 0.14, 2.1, 0x39414c, 0, 0.07, 0), box(2.2, 0.5, 0.35, c0, 0, 0.4, -0.75), box(2.2, 0.5, 0.35, c0, 0, 0.4, 0.15),
        box(2.4, 0.14, 2.2, c0, 0, 2.55, 0), cyl(0.06, 0.06, HANG - 2.55 + 0.4, 0x8a929c, 0, 2.55 + (HANG - 2.55 + 0.4) / 2, 0, 0, 0, 0, 6)];
      for (const [x, z] of [[1.1, 1.0], [-1.1, 1.0], [1.1, -1.0], [-1.1, -1.0]]) parts.push(box(0.07, 2.45, 0.07, 0xdddddd, x, 1.3, z));
      parts.push(box(2.3, 0.08, 0.06, 0xdddddd, 0, 1.0, 1.02), box(2.3, 0.08, 0.06, 0xdddddd, 0, 1.0, -1.02));
      const c = this.car('gondola' + (i % COLS.length), parts, [[-0.5, 0.06, -0.55], [0.5, 0.06, -0.55], [-0.5, 0.06, 0.35], [0.5, 0.06, 0.35]], gs);
      this.trains.push({ cars: [c], mode: 'run', t: 0, id: i, riders: 0 });
    }
    this.phi = 0; this.cur = 0; this.phase = 'dwell'; this.pt = 0; this.first = true;
    this.capacity = 4; this.cycle = 12;
    this.colliders = [[-10, 4.6, 0.8, 0, 3], [10, 4.6, 0.8, 0, 3], [-10, -4.6, 0.8, 0, 3], [10, -4.6, 0.8, 0, 3]];
  }
  pose() {
    this.wheel.rotation.z = this.phi;
    for (let i = 0; i < this.N; i++) {
      const a = -Math.PI / 2 + (i / this.N) * TAU + this.phi, g = this.cars[i].root;
      g.position.set(Math.cos(a) * this.RW, this.AX + Math.sin(a) * this.RW - 2.7, 0);
      g.rotation.z = this.phase === 'move' ? Math.sin(this.pt * 2.2) * 0.03 : 0;
    }
    this.thr = 0;
  }
  update(dt) {
    const att = this.att, step = TAU / this.N;
    if (this.phase === 'dwell') {
      const tr = this.trains[this.cur];
      if (this.pt === 0) {   // arrived at the bottom: everyone aboard has been round once
        if (!this.first && att.riderCount(tr)) { tr.mode = 'load'; this.root.updateMatrixWorld(true); this.syncCars(); att.unload(this, tr); }
        this.first = false; tr.mode = 'load'; tr.t = 7;
      }
      this.pt += dt; tr.t -= dt;
      if (att.status === 'open') att.loadStep(this, tr, dt);
      if (tr.t <= 0 && att.status !== 'broken') {
        const busy = att.riderCount(tr) > 0 || att.queue.list.length > 0 || att.playerWaiting;
        if (att.status !== 'open' || !busy || att.canDispatch(this, tr)) {
          if (att.riderCount(tr)) { this.stats.rides++; this.stats.riders += att.riderCount(tr); }
          tr.mode = 'run'; this.phase = 'move'; this.pt = 0; this.phi0 = this.phi;
        }
      }
    } else {
      this.pt += dt;
      this.phi = this.phi0 + step * ss(this.pt / 4);
      if (this.pt >= 4) { this.phi = this.phi0 + step; this.phase = 'dwell'; this.pt = 0; this.cur = (this.cur + this.N - 1) % this.N; }
    }
    this.pose();
  }
  promptText(car) {
    const tr = this.trains[car.idx];
    if (tr.mode === 'load') return this.att.boarding.size ? 'boarding…' : `the wheel moves in ${Math.max(0, Math.ceil(tr.t))} s`;
    return `${Math.round(car.pos.y - this.y)} m up`;
  }
}

// ================================================================== TAZAS LOCAS (spinning cups)
class Cups extends FlatRide {
  build() {
    const R = this.root;
    meshOf([cyl(11, 11.2, 0.3, 0xf1e3f3, 0, 0.15, 0, 0, 0, 0, 40), cyl(1.4, 1.8, 2.2, 0xf15bb5, 0, 1.1, 0, 0, 0, 0, 16), paint(at(new THREE.SphereGeometry(1.6, 16, 10, 0, TAU, 0, Math.PI / 2), 0, 2.2, 0), 0xfee440)], R);
    const plat = this.plat = new THREE.Group(); R.add(plat);
    meshOf([ring(2.0, 10.4, 0.25, 0x9b5de5, 0.3)], plat);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(10.4, 0.09, 6, 80), glow(0xfee440)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.6; plat.add(rim);
    this.tables = []; this.cups = [];
    const COLS = [0xf15bb5, 0x00bbf9, 0xfee440, 0x00f5d4, 0xff8c42, 0x9b5de5];
    for (let t = 0; t < 3; t++) {
      const a = (t / 3) * TAU, tb = new THREE.Group(); tb.position.set(Math.sin(a) * 5.8, 0.55, Math.cos(a) * 5.8); plat.add(tb); this.tables.push(tb);
      meshOf([cyl(3.9, 3.9, 0.2, 0x00bbf9, 0, 0.1, 0, 0, 0, 0, 28)], tb);
      for (let k = 0; k < 2; k++) {
        const b = k * Math.PI + a, holder = new THREE.Group(); holder.position.set(Math.sin(b) * 2.1, 0.2, Math.cos(b) * 2.1); tb.add(holder);
        const cc = COLS[(t * 2 + k) % COLS.length];
        const cup = paint(new THREE.LatheGeometry([new THREE.Vector2(0.9, 0), new THREE.Vector2(1.4, 0.15), new THREE.Vector2(1.55, 0.6), new THREE.Vector2(1.5, 1.05), new THREE.Vector2(1.42, 1.05), new THREE.Vector2(1.3, 0.25), new THREE.Vector2(0.0, 0.25)], 28), cc);
        const parts = [cup, cyl(0.12, 0.12, 0.6, 0x888888, 0, 0.55, 0.7), cyl(0.45, 0.45, 0.08, 0xffffff, 0, 0.88, 0.7, 0.4), box(1.7, 0.12, 0.5, 0xffffff, 0, 0.42, -0.65), box(1.7, 0.5, 0.1, 0xffffff, 0, 0.7, -0.92)];
        const c = this.car('cup', parts, [[-0.42, -0.06, -0.62], [0.42, -0.06, -0.62], [-0.42, -0.06, -0.05], [0.42, -0.06, -0.05]], holder);
        c.spinDir = Math.random() < 0.5 ? -1 : 1; c.spinRate = 0.7 + Math.random() * 1.4; c.ang = 0;
        this.cups.push(c);
      }
    }
    this.rot = 0; this.boardFwd = 1.6;
    this.colliders = [[0, 0, 1.6, 0, 3.6]];
  }
  pose(T, dt) {
    const e = T ? env(T, 8, 8, this.D) : 0;
    this.rot += 0.35 * e * dt; this.plat.rotation.y = this.rot;
    for (const tb of this.tables) tb.rotation.y -= 0.95 * e * dt;
    for (const c of this.cups) {
      // riders turn the wheel: a cup with people in it spins harder
      const boost = c.seats.some(Boolean) ? 1.4 : 1;
      c.ang += c.spinDir * c.spinRate * boost * e * dt; c.root.rotation.y = c.ang;
    }
    if (!T) { for (const c of this.cups) { c.ang = 0; c.root.rotation.y = 0; } this.plat.rotation.y = this.rot = 0; for (const tb of this.tables) tb.rotation.y = 0; }
    this.thr = 0.35 * e;
  }
  runText() { return 'spin the wheel in the middle to go faster!'; }
}

// ================================================================== the rides, where they stand
const DEFS = [
  [Mirador, { key: 'mirador', name: 'TORRE MIRADOR', sub: 'Observation tower • 80 m • the best view of the islands', x: PLAZA.x, z: PLAZA.z, eDir: Math.PI / 2, eR: 12, D: 140, dwell: 25, thrill: 0.05, kids: true, runCost: 8, signBg: '#1d5fbf' }],
  [DropTower, { key: 'drop', name: 'CAÍDA DEL CÓNDOR', sub: 'Drop tower • 64 m • 97 km/h free fall', x: -1530, z: -2060, eDir: -Math.PI / 2, eR: 11, D: 54, dwell: 22, thrill: 0.95, runCost: 7, signBg: '#23285e' }],
  [Pendulum, { key: 'pendulum', name: 'PÉNDULO', sub: 'Giant pendulum • 120° swings • 24 seats', x: -1500, z: -2160, eDir: 0, eR: 11, D: 72, dwell: 25, thrill: 0.9, runCost: 7, signBg: '#ff6a00' }],
  [Swings, { key: 'swings', name: 'SILLAS VOLADORAS', sub: 'Wave swinger • 24 chairs', x: -1660, z: -2055, eDir: Math.PI / 2, eR: 13.5, D: 64, dwell: 22, thrill: 0.5, kids: true, runCost: 5, signBg: '#2a9d8f' }],
  [Carousel, { key: 'carousel', name: 'CARRUSEL MARAVILLA', sub: 'Carousel • 24 horses • all ages', x: -1595, z: -1735, eDir: -Math.PI / 2, eR: 13, D: 50, dwell: 18, thrill: 0.12, kids: true, runCost: 3, signBg: '#c81e2e' }],
  [Ferris, { key: 'ferris', name: 'NORIA', sub: 'Ferris wheel • 46 m • 16 gondolas', x: -1490, z: -1800, eDir: 0, eR: 6.5, D: 192, dwell: 7, thrill: 0.1, kids: true, runCost: 1, signBg: '#457b9d' }],
  [Cups, { key: 'cups', name: 'TAZAS LOCAS', sub: 'Spinning cups • family ride', x: -1535, z: -1650, eDir: Math.PI / 2, eR: 12.5, D: 75, dwell: 20, thrill: 0.35, kids: true, runCost: 3, signBg: '#9b5de5' }],
];
export function initFlatRides() {
  for (const [Cls, def] of DEFS) {
    const fr = new Cls(def);
    FLATS.push(fr);
    fr.att = registerAttraction(fr.attraction());
    fr.att.setup(fr.y);
  }
  G.pkGlow = (G.pkGlow || []).concat(GLOWS);
  G.flatRides = FLATS;
  // minimap: a dot for each ride
  import('./world.js').then(({ minimapCanvas, MAP }) => {
    const c = minimapCanvas && minimapCanvas.getContext('2d'); if (!c) return;
    for (const fr of FLATS) { const x = (fr.x - MAP.x0) * MAP.s, y = (fr.z - MAP.z0) * MAP.s; c.fillStyle = fr.signBg; c.beginPath(); c.arc(x, y, Math.max(1.5, 10 * MAP.s), 0, TAU); c.fill(); }
  });
}
export function updateFlatRides(dt) {
  if (!FLATS.length) return;
  const pp = G.player.vehicle ? G.player.vehicle.pos : G.player.pos;
  if (Math.hypot(pp.x + 1800, pp.z + 1925) > 2200 && !(G.player.vehicle && G.player.vehicle.isFlatCar)) return;
  for (const fr of FLATS) { fr.update(dt); fr.root.updateMatrixWorld(true); fr.syncCars(); }
  // the park after dark: ride lights, coaster LEDs, sign boards and the path lamps come up with the night
  const n = G.night || 0;
  if (Math.abs(n - (G.pkLit ?? -1)) > 0.01) {
    G.pkLit = n;
    for (const m of G.pkGlow || []) m.emissiveIntensity = (m.userData.base ?? 0.15) + n * (m.userData.base ? 0.9 : 2.2);
    if (G.pkLampMat) G.pkLampMat.emissiveIntensity = 0.2 + n * 2.6;
  }
}
export { FLATS, paint, box, cyl, beam, ring, meshOf, VC };
