// Marina Submarina and the sea east of Isla Boreal.
// The sea floor here is real (the rest of the ocean is a flat -9 m): a kelp shelf off the coast, a slope down to
// 140 m, and the Fosa Boreal, a trench that winds north–south about 950 m offshore, 620 m deep at the bottom.
// Down there: the wreck of the Estrella Polar (salvage), hydrothermal vents, a lost research probe, and wildlife
// (humpbacks, an orca pod, sea lions in the kelp, and a wild giant squid in the trench).
// The marina (pier east of the Oceanario) rents and sells two submarines and runs a 24-seat tour sub:
//   Nautilus 2      2 seats   300 m    rent $150 per dive, buy $85,000
//   Abyss Explorer  3 seats  1000 m    rent $400 per dive, buy $240,000 (manipulator arm: salvage)
//   Turista        24 seats   tours    $45, a narrated loop: kelp, the wreck, the whales, the trench rim
// Controls: W/S thrust, A/D turn, Space rise, Shift dive, L lights, C camera, E get out (surfaced at the pier),
// R call the marina tow ($100). Sightings go in the logbook; the Oceanario's research desk pays for them.
import * as THREE from 'three';
import { G, clamp, lerp, pick, rand, turnToward } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import * as TX from './textures.js';
import { menu } from './island.js';
import { groundY, landmass, EXTRA_GROUND, WATER_Y } from './world.js';
import { collideCircle } from './physics.js';
import { Person } from './people.js';
import { recolor } from './assets.js';
import { Ride } from './esmeraldatransit.js';
import { OC_ST, SPECIES, orcaModel, squidModel, sharkModel, ellipsoid, fin, group, mergeG } from './oceanarium.js';
import { paint } from './flatrides.js';

const P = () => G.player;
const money = (n) => '$' + Math.round(n).toLocaleString();
const SURF = WATER_Y + 0.15;   // a sub's centre when it floats on the surface
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ================================================================== the sea floor
export const SEA = { x0: 1025, x1: 2700, z0: -2800, z1: -1000 };
const trenchX = (z) => 1950 + 120 * Math.sin(z / 300);
export function seabed(x, z) {
  const e = Math.min(x - SEA.x0, SEA.x1 - x, z - SEA.z0, SEA.z1 - z);
  if (e <= 0) return -9;
  const b = smooth(e / 200);
  const s = x < 1300 ? lerp(12, 32, (x - SEA.x0) / 275) : x < 1700 ? lerp(32, 140, (x - 1300) / 400) : 140 + 20 * Math.sin(z / 170);
  const d = Math.abs(x - trenchX(z)), fz = smooth((z + 2650) / 250) * smooth((-1100 - z) / 250);
  const tr = 480 * Math.exp(-((d / 110) ** 2)) * fz;
  const n = 3 * Math.sin(x / 37) * Math.cos(z / 41) + 1.5 * Math.sin((x + z) / 19);
  return -(9 + (s + tr - 9) * b) + n * b;
}
const inSea = (x, z) => x > SEA.x0 && x < SEA.x1 && z > SEA.z0 && z < SEA.z1;
// what a sub sits on: the seabed out here, the island's own ground (or the pier) elsewhere
function floorAt(x, z, y) { if (inSea(x, z) && !pierAt(x, z)) return seabed(x, z); return landmass(x, z) || pierAt(x, z) ? groundY(x, z, y) : -9; }

// ================================================================== the marina
const MAR = { x0: 993, x1: 1080, z0: -1708, z1: -1692, y: 2.0 };
const pierAt = (x, z) => x >= MAR.x0 && x <= MAR.x1 && z >= MAR.z0 && z <= MAR.z1;
const deckY = (x) => (x < 1015 ? lerp(5, MAR.y, (x - MAR.x0) / 22) : MAR.y);
const OFFICE = { x0: 1022, x1: 1036, z0: -1708, z1: -1700, desk: [1029, -1698] };

// ================================================================== the submarines
const MODELS = {
  nautilus: { name: 'Nautilus 2', seats: 2, rating: 300, rent: 150, buy: 85000, max: 5, vmax: 2, turn: 0.7, cam: 9, berth: [1050, -1685.5, Math.PI / 2], dock: [1050, -1694], arm: false, build: nautilusModel },
  abyss: { name: 'Abyss Explorer', seats: 3, rating: 1000, rent: 400, buy: 240000, max: 4.2, vmax: 2.6, turn: 0.55, cam: 11, berth: [1068, -1685, Math.PI / 2], dock: [1068, -1694], arm: true, build: abyssModel },
  turista: { name: 'Turista', seats: 25, rating: 220, max: 7, vmax: 2.2, turn: 0.35, cam: 26, berth: [1052, -1717, Math.PI / 2], dock: [1052, -1706], arm: false, build: turistaModel },
};
const mat = (c, r = 0.5, m = 0.2, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
const GLASS = () => mat(0xbfe6f5, 0.05, 0.1, { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
function vcMesh(parts, parent) { const m = new THREE.Mesh(mergeG(parts), mat(0xffffff, 0.45, 0.25, { vertexColors: true })); m.castShadow = true; parent.add(m); return m; }
function lamp(parent, x, y, z, r = 0.12) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat(0xffffff, 0.2, 0, { emissive: 0xfff2d0, emissiveIntensity: 0.4 })); m.position.set(x, y, z); parent.add(m); return m; }
const cylZ = (r0, r1, len, c, x, y, z, seg = 16) => paint(new THREE.CylinderGeometry(r0, r1, len, seg).rotateX(Math.PI / 2).translate(x, y, z), c);
function nautilusModel() {
  const g = new THREE.Group(), Y = 0xffc61a, D = 0x2b2f36;
  vcMesh([ellipsoid(1.05, 1.0, 2.4, Y, 0, 0, -0.5), paint(new THREE.BoxGeometry(0.8, 0.45, 1.3).translate(0, 1.0, -0.7), Y),
    cylZ(0.08, 0.08, 3.6, D, 0.85, -1.08, 0), cylZ(0.08, 0.08, 3.6, D, -0.85, -1.08, 0), paint(new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(0.85, -0.8, 1.0), D), paint(new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(-0.85, -0.8, 1.0), D),
    paint(new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(0.85, -0.8, -1.2), D), paint(new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(-0.85, -0.8, -1.2), D),
    cylZ(0.28, 0.28, 0.6, D, 1.05, -0.2, -2.3), cylZ(0.28, 0.28, 0.6, D, -1.05, -0.2, -2.3), cylZ(0.22, 0.22, 0.5, D, 0, 0.6, -2.6),
    paint(new THREE.BoxGeometry(1.6, 0.06, 0.5).translate(0, 0, -2.75), Y), paint(new THREE.BoxGeometry(0.06, 1.2, 0.5).translate(0, 0, -2.75), Y),
    paint(new THREE.BoxGeometry(1.4, 0.1, 1.8).translate(0, -0.72, 1.0), 0x3a3f47)], g);
  const bub = new THREE.Mesh(new THREE.SphereGeometry(1.08, 24, 16), GLASS()); bub.position.set(0, 0.05, 1.25); bub.renderOrder = 3; g.add(bub);
  const lamps = [lamp(g, 0.62, -0.62, 2.05), lamp(g, -0.62, -0.62, 2.05)];
  return { g, seatPos: [[0.38, -1.25, 1.05], [-0.38, -1.25, 1.05]], lamps, glass: bub };
}
function abyssModel() {
  const g = new THREE.Group(), W = 0xf2f2f2, O = 0xff6b1a, D = 0x2b2f36;
  vcMesh([ellipsoid(1.4, 1.3, 3.1, W, 0, 0, -0.7), paint(new THREE.BoxGeometry(1.4, 0.6, 3.2).translate(0, 1.25, -1.0), O), ellipsoid(0.9, 0.4, 1.0, O, 0, 1.25, 0.6),
    paint(new THREE.BoxGeometry(2.6, 0.25, 4.4).translate(0, -1.35, -0.2), D), cylZ(0.34, 0.34, 0.8, D, 1.45, 0, -2.8), cylZ(0.34, 0.34, 0.8, D, -1.45, 0, -2.8), cylZ(0.25, 0.25, 0.6, D, 0, -0.6, -3.6),
    paint(new THREE.BoxGeometry(2.2, 0.08, 0.7).translate(0, 0, -3.5), O), paint(new THREE.BoxGeometry(0.08, 1.8, 0.7).translate(0, 0, -3.5), O),
    paint(new THREE.BoxGeometry(2.4, 0.18, 0.2).translate(0, 1.0, 1.7), D), paint(new THREE.BoxGeometry(1.6, 0.1, 1.9).translate(0, -0.9, 1.2), 0x3a3f47)], g);
  // the manipulator arm (folds out to salvage)
  const arm = new THREE.Group(); arm.position.set(0.9, -1.1, 2.0); g.add(arm);
  vcMesh([cylZ(0.09, 0.07, 1.4, D, 0, 0, 0.7), ellipsoid(0.14, 0.14, 0.14, O, 0, 0, 1.4), paint(new THREE.BoxGeometry(0.06, 0.06, 0.4).translate(0.08, 0, 1.6), D), paint(new THREE.BoxGeometry(0.06, 0.06, 0.4).translate(-0.08, 0, 1.6), D)], arm);
  const bub = new THREE.Mesh(new THREE.SphereGeometry(1.38, 24, 16), GLASS()); bub.position.set(0, 0.1, 1.55); bub.renderOrder = 3; g.add(bub);
  const lamps = [lamp(g, 0.9, 1.0, 1.85, 0.16), lamp(g, -0.9, 1.0, 1.85, 0.16), lamp(g, 0.3, 1.0, 1.85, 0.16), lamp(g, -0.3, 1.0, 1.85, 0.16)];
  return { g, seatPos: [[0, -1.35, 1.6], [0.55, -1.35, 0.75], [-0.55, -1.35, 0.75]], lamps, arm, glass: bub };
}
function turistaModel() {
  const g = new THREE.Group(), W = 0xf4f4f0, B = 0x0f6f73, D = 0x2b2f36;
  vcMesh([paint(new THREE.BoxGeometry(3.9, 1.1, 14.4).translate(0, -1.55, 0), W), paint(new THREE.BoxGeometry(3.4, 0.6, 14.4).translate(0, 1.85, 0), W), paint(new THREE.BoxGeometry(4.24, 0.3, 14.42).translate(0, -0.95, 0), B),
    paint(new THREE.SphereGeometry(2.15, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 1.4).translate(0, 0, 7.2), W),
    paint(new THREE.ConeGeometry(2.15, 4, 20).rotateX(-Math.PI / 2).translate(0, 0, -9.2), W), paint(new THREE.BoxGeometry(1.6, 1.4, 3.2).translate(0, 2.7, 2.0), B),
    paint(new THREE.BoxGeometry(0.1, 3.2, 1.4).translate(0, 0, -10.6), B), paint(new THREE.BoxGeometry(4.6, 0.1, 1.4).translate(0, 0, -10.6), B),
    paint(new THREE.BoxGeometry(3.2, 0.1, 14).translate(0, -0.95, 0), 0x3a3f47)], g);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 14.4, 28, 1, true), GLASS()); glass.rotation.x = Math.PI / 2; glass.renderOrder = 3; g.add(glass);
  // a destination sign on the conning tower
  const s = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.9), new THREE.MeshBasicMaterial({ map: TX.sign('TURISTA', 'MARINA SUBMARINA', '#0f6f73', '#ffffff'), side: THREE.DoubleSide })); s.position.set(0.82, 2.75, 2.0); s.rotation.y = Math.PI / 2; g.add(s);
  const seatC = 0x2a5d8a, parts = [], seatPos = [[0, -1.5, 6.4]];
  parts.push(paint(new THREE.BoxGeometry(0.55, 0.4, 0.5).translate(0, -0.7, 6.4), seatC));
  for (let i = 0; i < 12; i++) { const z = 5.0 - i * 0.95; for (const x of [1.05, -1.05]) { seatPos.push([x, -1.5, z]); parts.push(paint(new THREE.BoxGeometry(0.55, 0.4, 0.5).translate(x, -0.7, z), seatC), paint(new THREE.BoxGeometry(0.55, 0.6, 0.1).translate(x, -0.25, z - 0.25), seatC)); } }
  vcMesh(parts, g);
  const lamps = [lamp(g, 1.2, -1.2, 8.4, 0.18), lamp(g, -1.2, -1.2, 8.4, 0.18)];
  return { g, seatPos, lamps, glass };
}
const SUBS = {};
class Sub extends Ride {
  constructor(key) {
    const d = MODELS[key], m = d.build();
    super(d.name, 'sub:' + key, m.g, m.seatPos, 2.6, 0);
    this.key = key; this.def = d; this.isSub = true; this.isBoat = true; this.quiet = true; this.lamps = m.lamps; this.arm = m.arm; this.glass = m.glass;
    this.vy = 0; this.pitch = 0; this.roll = 0; this.lights = false; this.camDist = d.cam; this.rental = false; this.warnT = 0;
    m.g.traverse((o) => { o.userData.noBatch = true; });
    this.park();
  }
  place(x, y, z, h) { super.place(x, y, z, h); this.root.rotation.set(this.pitch, h, this.roll, 'YXZ'); }
  park() { const b = this.def.berth; if (this.glass) this.glass.visible = true; this.pitch = this.roll = 0; this.v = this.vy = 0; this.place(b[0], SURF, b[1], b[2]); }
  depth() { return Math.max(0, WATER_Y - this.pos.y); }
  atDock() { const b = this.def.berth; return Math.hypot(this.pos.x - b[0], this.pos.z - b[1]) < 22 && this.pos.y > SURF - 1.2; }
  // one step of motion from inputs: thrust -1..1, turn -1..1 (+ = left), lift -1..1
  move(dt, thrust, turn, lift) {
    const d = this.def;
    this.v += (thrust * d.max - this.v) * Math.min(1, dt * 0.7);
    this.heading += turn * d.turn * dt * (0.45 + Math.min(1, Math.abs(this.v) / 2));
    this.vy += (lift * d.vmax - this.vy) * Math.min(1, dt * 1.2);
    let nx = this.pos.x + Math.sin(this.heading) * this.v * dt, nz = this.pos.z + Math.cos(this.heading) * this.v * dt, ny = Math.min(SURF, this.pos.y + this.vy * dt);
    if (ny >= SURF) this.vy = Math.min(0, this.vy);
    if (WATER_Y - ny > d.rating) { ny = WATER_Y - d.rating; this.vy = Math.max(0, this.vy); if (this === P().vehicle && G.time > this.warnT) { this.warnT = G.time + 5; UI.notify(`⚠️ <b>${d.name}</b>: depth limit (${d.rating} m). The hull will not take more.`, 3500); } }
    nx = clamp(nx, 1000, SEA.x1 - 5); nz = clamp(nz, SEA.z0 + 5, SEA.z1 - 5);
    const f = floorAt(nx, nz, ny), clear = d.seats > 3 ? 2.6 : 1.5;
    if (f > SURF - 0.6) { nx = this.pos.x; nz = this.pos.z; this.v *= -0.2; }            // land or the pier: no way through
    else if (ny < f + clear) { ny = f + clear; if (this.vy < -0.8 && this === P().vehicle) { SFX.thud && SFX.thud(); G.shake = 0.4; } this.vy = Math.max(0, this.vy); }
    this.pitch += (clamp(-this.vy * 0.12, -0.3, 0.3) - this.pitch) * Math.min(1, dt * 2);
    this.roll += (clamp(-turn * 0.08 * Math.min(1, Math.abs(this.v) / 3), -0.12, 0.12) - this.roll) * Math.min(1, dt * 2);
    if (ny >= SURF - 0.05) { this.pitch *= 0.9; ny = SURF + Math.sin(G.time * 1.3 + this.pos.x) * 0.06; }
    this.place(nx, ny, nz, this.heading);
  }
  ridePrompt(I) {
    const pl = P();
    if (this === TOUR.sub) return tourPrompt(I);
    const dep = Math.round(this.depth()), nearSalv = salvageNear(this);
    let t = `🛥️ <b>${this.def.name}</b> • ${dep} m${dep > 3 ? '' : ' (surfaced)'} • ${Math.round(Math.abs(this.v) * 3.6)} km/h • <b>Space</b>/<b>Shift</b> rise/dive • <b>L</b> lights • <b>C</b> camera`;
    if (nearSalv) t += this.arm ? `  •  <b>F</b> salvage: ${nearSalv.name}` : `  •  ${nearSalv.name}: only the Abyss Explorer has an arm`;
    t += this.atDock() ? '  •  <b>E</b> get out' : '  •  <b>R</b> marina tow ($100)';
    UI.prompt(t);
    if (I.pressed('KeyL')) { this.lights = !this.lights; SFX.click && SFX.click(); }
    if (I.pressed('KeyC')) CAM.pov = !CAM.pov;
    if (nearSalv && this.arm && I.pressed('KeyF')) salvage(nearSalv);
    if (this.atDock() && (I.pressed('KeyE') || I.pressed('KeyF'))) return dockOut(this);
    if (!this.atDock() && I.pressed('KeyR')) {
      if (G.time - (this.towAsk || -9) < 3) { this.towAsk = -9; if (G.money < 100) { UI.notify('🛟 The tow costs $100.', 2500); return; } G.money -= 100; this.park(); UI.notify('🛟 The marina tug brings you home. <b>$100</b>.', 3500); }
      else { this.towAsk = G.time; UI.notify('🛟 Press <b>R</b> again to call the marina tow ($100).', 3000); }
    }
    void pl;
  }
}
function dockOut(sub) {
  const pl = P(); pl.exitVehicle();
  const [x, z] = sub.def.dock; pl.pos.set(x, MAR.y, z); pl.vy = 0; pl.heading = Math.PI; G.camYaw = Math.PI;
  if (sub.rental) { sub.rental = false; UI.notify(`🛥️ Thanks for diving with Marina Submarina. The <b>${sub.def.name}</b> goes back on the rack.`, 3500); }
  sub.park(); sub.lights = false;
}

// ================================================================== the sea: floor mesh, kelp, rocks, the wreck, vents
const SEA_ROOT = new THREE.Group(); SEA_ROOT.userData.noBatch = true;
let KELP = null, KELPF = [], VENT_PTS = null, VENTS = [];
const WRECK = { x: 1450, z: -1900, h: 0.6 };
const SALV = [];   // { key, name, x, y, z, pay, done }
function buildSea() {
  G.scene.add(SEA_ROOT);
  // the floor: a 10 m grid, coloured by depth (sand on the shelf, grey rock, the black trench)
  const STEP = 10, nx = Math.ceil((SEA.x1 - SEA.x0) / STEP) + 1, nz = Math.ceil((SEA.z1 - SEA.z0) / STEP) + 1;
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), idx = [];
  const sand = new THREE.Color(0xb9a77c), rock = new THREE.Color(0x5b5d5f), deep = new THREE.Color(0x24262b), c = new THREE.Color();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = SEA.x0 + i * STEP, z = SEA.z0 + j * STEP, y = seabed(x, z), k = (j * nx + i) * 3;
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
    const t = -y; if (t < 40) c.copy(sand).lerp(rock, smooth((t - 20) / 20)); else c.copy(rock).lerp(deep, smooth((t - 140) / 200));
    c.multiplyScalar(0.85 + 0.3 * Math.abs(Math.sin(x * 0.13 + z * 0.07))); col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1; idx.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const floor = new THREE.Mesh(g, mat(0xffffff, 0.95, 0, { vertexColors: true })); floor.receiveShadow = false; floor.userData.noBatch = true; SEA_ROOT.add(floor);
  // kelp forest on the shelf: tall fronds that sway
  const kg = new THREE.PlaneGeometry(0.5, 1, 1, 6); kg.translate(0, 0.5, 0);
  KELP = new THREE.InstancedMesh(kg, mat(0x6b7a2a, 0.8, 0, { side: THREE.DoubleSide }), 520); KELP.frustumCulled = false; KELP.userData.noBatch = true;
  for (let i = 0; i < 520; i++) { const x = rand(1035, 1260), z = rand(-1880, -1540); if (pierAt(x, z)) { i--; continue; } const y = seabed(x, z), L = Math.min(-y - 1.5, rand(8, 22)); KELPF.push({ x, y, z, L, ry: rand(0, 3.14), ph: rand(0, 6) }); }
  SEA_ROOT.add(KELP); swayKelp(0);
  // rocks scattered over the floor
  const rg = new THREE.IcosahedronGeometry(1, 0), rocks = new THREE.InstancedMesh(rg, mat(0x4a4c50, 0.95, 0), 700), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < 700; i++) { const x = rand(SEA.x0 + 20, SEA.x1 - 20), z = rand(SEA.z0 + 20, SEA.z1 - 20), s = rand(1, 6); q.setFromEuler(e.set(rand(0, 3), rand(0, 3), rand(0, 3))); m4.compose(new THREE.Vector3(x, seabed(x, z) + s * 0.3, z), q, new THREE.Vector3(s, s * rand(0.5, 0.9), s * rand(0.8, 1.3))); rocks.setMatrixAt(i, m4); }
  rocks.userData.noBatch = true; SEA_ROOT.add(rocks);
  // the wreck of the Estrella Polar: a 60 m cargo ship lying on her side, broken behind the bridge
  const wy = seabed(WRECK.x, WRECK.z), W = new THREE.Group(); W.position.set(WRECK.x, wy, WRECK.z); W.rotation.y = WRECK.h; SEA_ROOT.add(W);
  const rust = 0x6b3b26, hullC = 0x3b4a52, parts = [];
  parts.push(paint(new THREE.BoxGeometry(10, 8, 36).translate(0, 4, 8), hullC), paint(new THREE.BoxGeometry(9.6, 1, 35.6).translate(0, 8.2, 8), rust), paint(new THREE.ConeGeometry(5, 9, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2).scale(1, 0.8, 1).translate(0, 4, 30), hullC));
  parts.push(paint(new THREE.BoxGeometry(9, 6, 8).translate(0, 11.5, -4), 0xd8d2c4), paint(new THREE.BoxGeometry(9.4, 0.6, 8.4).translate(0, 14.7, -4), rust), paint(new THREE.CylinderGeometry(1.2, 1.4, 6, 10).translate(0, 17, -6), 0x8a2a1f));
  parts.push(paint(new THREE.BoxGeometry(10, 7, 18).translate(0, 3.5, -22).rotateZ(0.25), hullC), paint(new THREE.BoxGeometry(0.6, 12, 0.6).rotateX(0.6).translate(0, 12, 18), rust));
  for (let i = 0; i < 4; i++) parts.push(paint(new THREE.BoxGeometry(6, 2.4, 2.4).translate(rand(-12, 12), 1.2, rand(-10, 30)).rotateY(rand(0, 3)), pick([0xa33b2a, 0x2a5d8a, 0x3a7a3a, 0xc9a227])));
  const wm = new THREE.Mesh(mergeG(parts), mat(0xffffff, 0.9, 0.3, { vertexColors: true })); wm.rotation.z = 1.1; wm.position.y = 4; wm.userData.noBatch = true; W.add(wm);
  const wp = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyEuler(new THREE.Euler(0, 0, 1.1)).add(new THREE.Vector3(0, 4, 0)).applyEuler(new THREE.Euler(0, WRECK.h, 0)).add(W.position);
  // the salvage: three things worth bringing up, and the research probe lost in the trench
  const crate = (p, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.9), mat(c, 0.6, 0.4)); m.position.copy(p); SEA_ROOT.add(m); return m; };
  const s1 = wp(0, 9, 26), s2 = wp(0, 15.5, -4), s3 = wp(-7, 0, 8);
  SALV.push({ key: 'bell', name: "the ship's bell", p: s1, pay: 2500, m: crate(s1, 0xc9a227) }, { key: 'safe', name: "the captain's safe", p: s2, pay: 6000, m: crate(s2, 0x2b2f36) }, { key: 'cargo', name: 'a sealed cargo crate', p: s3, pay: 3500, m: crate(s3, 0xa33b2a) });
  // the vents: black chimneys at the bottom of the trench, shimmering water, tube worms round their feet
  const vz = [-1820, -1850, -1880, -1905, -1935], vparts = [];
  for (const z of vz) { const x = trenchX(z) + rand(-12, 12), y = seabed(x, z), h = rand(6, 14); VENTS.push({ x, y: y + h, z }); vparts.push(paint(new THREE.CylinderGeometry(0.8, 2.2, h, 9).translate(x, y + h / 2, z), 0x1a1715)); for (let k = 0; k < 14; k++) { const a = rand(0, 6.28), r = rand(2.4, 4); vparts.push(paint(new THREE.CylinderGeometry(0.06, 0.06, rand(0.8, 1.6), 5).translate(x + Math.cos(a) * r, y + 0.6, z + Math.sin(a) * r), 0xf2f2f2), ellipsoid(0.11, 0.11, 0.11, 0xd62828, x + Math.cos(a) * r, y + 1.4, z + Math.sin(a) * r, 6)); } }
  const vm = new THREE.Mesh(mergeG(vparts), mat(0xffffff, 0.9, 0.1, { vertexColors: true })); vm.userData.noBatch = true; SEA_ROOT.add(vm);
  const vg = new THREE.BufferGeometry(), vp = new Float32Array(VENTS.length * 60 * 3); vg.setAttribute('position', new THREE.BufferAttribute(vp, 3));
  VENT_PTS = new THREE.Points(vg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.6, transparent: true, opacity: 0.7, depthWrite: false })); VENT_PTS.frustumCulled = false; SEA_ROOT.add(VENT_PTS);
  for (const v of VENTS) { const glow = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), mat(0xff7a1a, 0.3, 0, { emissive: 0xff5a00, emissiveIntensity: 2.2 })); glow.position.set(v.x, v.y, v.z); SEA_ROOT.add(glow); }
  { const z = -1980, x = trenchX(z) + 6, p = new THREE.Vector3(x, seabed(x, z) + 0.8, z); SALV.push({ key: 'probe', name: 'the lost research probe', p, pay: 8000, m: crate(p, 0xffd23f) }); }
  for (const s of SALV) if (OC_ST.salvage[s.key]) s.m.visible = false;
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function swayKelp(t) {
  KELPF.forEach((k, i) => { _q.setFromEuler(_e.set(Math.sin(t * 0.7 + k.ph) * 0.12, k.ry, Math.cos(t * 0.5 + k.ph) * 0.1)); KELP.setMatrixAt(i, _m4.compose(_v.set(k.x, k.y, k.z), _q, _s.set(1, k.L, 1))); });
  KELP.instanceMatrix.needsUpdate = true;
}
function updateVents(t) {
  const a = VENT_PTS.geometry.attributes.position;
  VENTS.forEach((v, i) => { for (let k = 0; k < 60; k++) { const ph = ((t * 0.25 + k / 60) % 1), r = 0.4 + ph * 2.5; a.setXYZ(i * 60 + k, v.x + Math.sin(k * 7.1 + t * 0.3) * r, v.y + ph * 22, v.z + Math.cos(k * 3.3 + t * 0.3) * r); } });
  a.needsUpdate = true;
}
function salvageNear(sub) { for (const s of SALV) if (!OC_ST.salvage[s.key] && sub.pos.distanceTo(s.p) < 9) return s; return null; }
function salvage(s) {
  OC_ST.salvage[s.key] = true; s.m.visible = false; G.money += s.pay; SFX.cash && SFX.cash();
  UI.notify(`🦾 The arm brings up <b>${s.name}</b>. The marina buys it from you: <b>${money(s.pay)}</b>.`, 5000);
  const left = SALV.filter((q) => !OC_ST.salvage[q.key]).length; if (!left) setTimeout(() => UI.notify('🏆 Everything worth salvaging off the Estrella Polar and the trench is up. The sea is yours.', 5000), 5200);
}

// ================================================================== wildlife out at sea
const WILD = [];   // { o, key, r, update(t) }
function humpbackModel() {
  const B = 0x2f3640, Wt = 0xd8dde2;
  const o = group([ellipsoid(1.7, 1.6, 6.5, B), ellipsoid(1.3, 0.8, 5.5, Wt, 0, -0.9, 0.8), fin(1.2, 4.6, Wt, 1.4, -0.6, 2.6, 0.4, 0, -1.9), fin(1.2, 4.6, Wt, -1.4, -0.6, 2.6, 0.4, 0, 1.9), fin(0.8, 0.6, B, 0, 1.4, -3.0)],
    [ellipsoid(0.6, 0.6, 1.6, B, 0, 0, -1.0), fin(1.4, 2.4, B, 0, 0, -2.4, 0, 0, Math.PI / 2), fin(1.4, 2.4, B, 0, 0, -2.4, 0, 0, -Math.PI / 2)], -5.6, 'x');
  return o;
}
function seaLionModel() {
  const C = 0x5a4632;
  return group([ellipsoid(0.36, 0.36, 1.1, C), ellipsoid(0.2, 0.2, 0.26, C, 0, 0.08, 1.15), fin(0.3, 0.5, C, 0.32, -0.1, 0.4, 0.3, 0, -1.9), fin(0.3, 0.5, C, -0.32, -0.1, 0.4, 0.3, 0, 1.9)], [fin(0.3, 0.5, C, 0, 0, -0.2, 0, 0, Math.PI / 2), fin(0.3, 0.5, C, 0, 0, -0.2, 0, 0, -Math.PI / 2)], -1.0, 'x');
}
function wild(o, key, r, c, opt) {
  const { rx, rz, y0, y1, w, ph = 0, tailF = 1.5, tailA = 0.3, floorClear = 6 } = opt; SEA_ROOT.add(o);
  const W = { o, key, r, update(t) {
    const a = ph + t * w, x = c[0] + Math.cos(a) * rx, z = c[1] + Math.sin(a) * rz;
    let y = (y0 + y1) / 2 + (y1 - y0) / 2 * Math.sin(t * w * 2.3 + ph); y = Math.max(y, seabed(x, z) + floorClear); y = Math.min(y, WATER_Y - 1.5);
    const dx = -Math.sin(a) * rx * w, dz = Math.cos(a) * rz * w, dy = (y1 - y0) / 2 * Math.cos(t * w * 2.3 + ph) * w * 2.3;
    o.position.set(x, y, z); o.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)) * 0.7, Math.atan2(dx, dz), 0, 'YXZ');
    const tl = o.userData.tail; if (tl) tl.rotation[o.userData.tailAxis] = Math.sin(t * tailF + ph) * tailA;
  } };
  WILD.push(W); return W;
}
let WSQUID = null;
function buildWild() {
  for (let i = 0; i < 2; i++) wild(humpbackModel(), 'humpback', 70, [1800, -1950], { rx: 230, rz: 320, y0: -38, y1: -6, w: 0.012, ph: i * 0.25, tailF: 0.9, tailA: 0.3 }).o.scale.setScalar(i ? 0.8 : 1);
  for (let i = 0; i < 4; i++) wild(orcaModel(rand(6, 8)), 'orca', 55, [1340, -1480], { rx: 160, rz: 210, y0: -22, y1: -4, w: 0.03, ph: i * 0.04, tailF: 1.8, tailA: 0.25 }).o.position.y += i;
  for (let i = 0; i < 6; i++) wild(seaLionModel(), 'sealion', 30, [1130 + i * 6, -1700 + i * 9], { rx: rand(25, 45), rz: rand(30, 60), y0: -12, y1: -2, w: rand(0.12, 0.2) * (i % 2 ? 1 : -1), ph: rand(0, 6), tailF: 4, tailA: 0.4, floorClear: 1.5 });
  for (let i = 0; i < 5; i++) wild(sharkModel(rand(2.6, 3.4), 0x4f6d8a), null, 0, [1500 + i * 60, -1600 - i * 80], { rx: rand(40, 80), rz: rand(40, 80), y0: -40, y1: -12, w: rand(0.05, 0.08) * (i % 2 ? 1 : -1), ph: rand(0, 6), tailF: 3 });
  // the wild giant squid keeps to the trench, far below the light
  WSQUID = squidModel(16); SEA_ROOT.add(WSQUID);
  WILD.push({ o: WSQUID, key: 'squid', r: 45, update(t) {
    const z = -2120 + Math.sin(t * 0.01) * 90, x = trenchX(z) + Math.sin(t * 0.017) * 25, y = seabed(x, z) + 40 + Math.sin(t * 0.05) * 15;
    WSQUID.position.set(x, y, z); WSQUID.rotation.set(0.15, Math.PI / 2 + Math.sin(t * 0.01) * 1.4, 0, 'YXZ');
    for (const arm of WSQUID.userData.arms) arm.chain.forEach((g, k) => { if (k) { g.rotation.x = Math.sin(t * 0.7 + k * 0.6 + arm.a) * (arm.tent ? 0.12 : 0.22); g.rotation.y = Math.cos(t * 0.5 + k * 0.5 + arm.a) * 0.15; } });
  } });
}

// ================================================================== sightings (the logbook)
function sight(key) {
  if (!key || OC_ST.seen[key]) return;
  OC_ST.seen[key] = true; OC_ST.records[key] = Math.round(G.time);
  const n = Object.keys(OC_ST.seen).filter((k) => SPECIES[k]).length;
  UI.notify(`📓 Logged: <b>${SPECIES[key][0]}</b> (${n}/${Object.keys(SPECIES).length}). The Oceanario's research desk pays ${money(SPECIES[key][1])} for it.`, 5000); SFX.click && SFX.click();
}
function checkSightings(sub) {
  const p = sub.pos, dep = sub.depth();
  for (const w of WILD) if (w.key && !OC_ST.seen[w.key] && p.distanceTo(w.o.position) < w.r) sight(w.key);
  if (Math.hypot(p.x - WRECK.x, p.z - WRECK.z) < 45 && dep > 30) sight('wreck');
  if (p.x < 1265 && p.z > -1885 && p.z < -1535 && dep > 4) sight('kelp');
  if (VENTS.some((v) => Math.hypot(p.x - v.x, p.z - v.z) < 60 && p.y < v.y + 60)) sight('vents');
  if (dep > 550) sight('trench');
}

// ================================================================== the camera, and what it is like underwater
const CAM = { pov: false };
let uwSphere = null, uwSurface = null, light = null, lightT = null;
const FOG_SURF = new THREE.Color(0x1b6f8c), FOG_DEEP = new THREE.Color(0x01070d);
function subCam(camera, dt) {
  const pl = P(), v = pl.vehicle;
  if (!v || !v.isSub) { underwater(camera, false); return false; }
  const seat = v.seatPos[pl.seat] || v.seatPos[0];
  if (v.glass) v.glass.visible = !CAM.pov;   // from inside, the dome would only veil the view
  if (CAM.pov) {
    const eye = new THREE.Vector3(seat[0], seat[1] + 1.55, seat[2] + 0.2).applyMatrix4(v.root.matrixWorld);
    const yaw = G.camYaw, pit = G.camPitch;
    camera.position.copy(eye); camera.up.set(0, 1, 0);
    camera.lookAt(eye.x + Math.sin(yaw) * Math.cos(pit), eye.y + Math.sin(pit), eye.z + Math.cos(yaw) * Math.cos(pit));
    if (G.time - (G.camMoveT || -9) > 1.4) G.camYaw = turnToward(G.camYaw, v.heading, dt * 2);
    camera.fov += (75 - camera.fov) * Math.min(1, dt * 4); camera.near = 0.1;
  } else {
    if (G.time - (G.camMoveT || -9) > 1.4 && Math.abs(v.v) > 0.5) { G.camYaw = turnToward(G.camYaw, v.heading, dt * 1.6); G.camPitch += (-0.18 - G.camPitch) * Math.min(1, dt * 1.5); }
    const yaw = G.camYaw, pit = G.camPitch, dx = Math.sin(yaw) * Math.cos(pit), dy = Math.sin(pit), dz = Math.cos(yaw) * Math.cos(pit);
    const tx = v.pos.x, ty = v.pos.y + (v.key === 'turista' ? 2.5 : 1.2), tz = v.pos.z, d = v.camDist;
    let cx = tx - dx * d, cy = ty - dy * d, cz = tz - dz * d;
    const f = floorAt(cx, cz, cy); if (cy < f + 1.5) cy = f + 1.5;
    if (v.pos.y > SURF - 1 && cy < WATER_Y + 0.4 && cy > WATER_Y - 1.2) cy = WATER_Y + 0.4;   // on the surface: stay above the waterline
    camera.position.set(cx, cy, cz); camera.up.set(0, 1, 0); camera.lookAt(tx, ty, tz);
    camera.fov += (65 - camera.fov) * Math.min(1, dt * 4); camera.near = 0.2;
  }
  camera.updateProjectionMatrix();
  underwater(camera, camera.position.y < WATER_Y - 0.05, v);
  return true;
}
function underwater(camera, on, v) {
  if (!uwSphere) return;
  uwSphere.visible = uwSurface.visible = on;
  if (light) { const lit = !!(v && v.lights); light.intensity = lit ? (v.key === 'turista' ? 3000 : 2000) : 0; if (v) for (const l of v.lamps || []) l.material.emissiveIntensity = lit ? (CAM.pov ? 0.2 : 2.5) : 0.4; }
  if (!on) return;
  const d = WATER_Y - camera.position.y, k = smooth(d / 260);
  const fog = G.scene.fog; if (fog) { fog.color.copy(FOG_SURF).lerp(FOG_DEEP, k); fog.near = 1; fog.far = lerp(75, v && v.lights ? 95 : 28, k); }
  uwSphere.material.color.copy(FOG_SURF).lerp(FOG_DEEP, k); uwSphere.position.copy(camera.position); uwSphere.scale.setScalar((fog ? fog.far : 75) + 10);
  uwSurface.position.set(camera.position.x, WATER_Y - 0.02, camera.position.z);
  if (G.renderer) G.renderer.toneMappingExposure *= lerp(1, 0.45, k);
}
function buildUnderwater() {
  uwSphere = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshBasicMaterial({ color: FOG_SURF, side: THREE.BackSide, fog: false }));
  uwSphere.visible = false; uwSphere.frustumCulled = false; uwSphere.userData.noBatch = true; G.scene.add(uwSphere);
  const sg = new THREE.PlaneGeometry(1600, 1600); sg.rotateX(Math.PI / 2);   // faces down: the surface seen from below
  uwSurface = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x7fd0ea, transparent: true, opacity: 0.75, side: THREE.FrontSide, depthWrite: false }));
  uwSurface.visible = false; uwSurface.userData.noBatch = true; G.scene.add(uwSurface);
  // one headlight, always in the scene (adding and removing lights would recompile every material), moved to the sub in use
  light = new THREE.SpotLight(0xe8f4ff, 0, 140, 0.55, 0.5, 1.2); lightT = new THREE.Object3D(); G.scene.add(light, lightT); light.target = lightT;
}
function aimLight(v) {
  if (!light || !v) return;
  const f = new THREE.Vector3(0, -0.4, v.key === 'turista' ? 11.5 : 3.6).applyMatrix4(v.root.matrixWorld), t = new THREE.Vector3(0, -2.5, 30).applyMatrix4(v.root.matrixWorld);
  light.position.copy(f); lightT.position.copy(t);
}

// ================================================================== the marina: pier, office, menus
function buildMarina() {
  EXTRA_GROUND.push({ h(x, z, y) { if (!pierAt(x, z) || y < MAR.y - 2.5) return null; return deckY(x); } });
  const R = new THREE.Group(); R.userData.noBatch = true; G.scene.add(R);
  const wood = mat(0x8a6a46, 0.9, 0), steel = mat(0x5b6670, 0.5, 0.6), white = mat(0xeef1f3, 0.6, 0.1), teal = mat(0x0f6f73, 0.5, 0.2);
  const addm = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; o.userData.noBatch = true; R.add(o); return o; };
  // the deck: a ramp down from the Oceanario's terrace, then flat out to the berths
  const ramp = addm(new THREE.BoxGeometry(22.4, 0.4, 16), wood, (MAR.x0 + 1015) / 2, (5 + MAR.y) / 2 - 0.2, -1700); ramp.rotation.z = Math.atan2(5 - MAR.y, 22);
  addm(new THREE.BoxGeometry(MAR.x1 - 1015, 0.4, 16), wood, (1015 + MAR.x1) / 2, MAR.y - 0.2, -1700);
  for (let x = 1018; x <= MAR.x1; x += 6) for (const z of [MAR.z0 + 0.5, MAR.z1 - 0.5]) addm(new THREE.CylinderGeometry(0.3, 0.3, 14, 8), steel, x, MAR.y - 7, z);
  for (const z of [MAR.z0, MAR.z1]) { addm(new THREE.BoxGeometry(MAR.x1 - 1015, 1.0, 0.1), steel, (1015 + MAR.x1) / 2, MAR.y + 0.5, z); }
  // railing gaps at the berths are where you step aboard; the solid rail elsewhere
  G.static.add({ minX: 1015, maxX: 1044, minZ: MAR.z0 - 0.3, maxZ: MAR.z0 + 0.1, minY: MAR.y - 1, maxY: MAR.y + 1 });
  G.static.add({ minX: 1015, maxX: 1044, minZ: MAR.z1 - 0.1, maxZ: MAR.z1 + 0.3, minY: MAR.y - 1, maxY: MAR.y + 1 });
  G.static.add({ minX: MAR.x1 - 0.2, maxX: MAR.x1 + 0.3, minZ: MAR.z0, maxZ: MAR.z1, minY: MAR.y - 1, maxY: MAR.y + 1 });
  // the office: white box, teal band, glass front, the counter just inside
  const o = OFFICE, ow = o.x1 - o.x0, od = o.z1 - o.z0;
  addm(new THREE.BoxGeometry(ow, 3.4, od), white, (o.x0 + o.x1) / 2, MAR.y + 1.7, (o.z0 + o.z1) / 2);
  addm(new THREE.BoxGeometry(ow + 0.4, 0.5, od + 0.4), teal, (o.x0 + o.x1) / 2, MAR.y + 3.6, (o.z0 + o.z1) / 2);
  addm(new THREE.BoxGeometry(ow + 1, 0.15, 3), teal, (o.x0 + o.x1) / 2, MAR.y + 3.0, o.z1 + 1.4);
  addm(new THREE.BoxGeometry(5, 1.1, 0.8), teal, o.desk[0], MAR.y + 0.55, o.z1 + 0.6);
  G.static.add({ minX: o.x0, maxX: o.x1, minZ: o.z0, maxZ: o.z1, minY: MAR.y - 1, maxY: MAR.y + 3.6 });
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.6), new THREE.MeshStandardMaterial({ map: TX.sign('MARINA SUBMARINA', 'RENTALS • SALES • TOURS • SINCE 1998', '#0f6f73', '#ffffff'), emissive: 0xffffff, emissiveIntensity: 0.3 }));
  sm.material.emissiveMap = sm.material.map; sm.position.set((o.x0 + o.x1) / 2, MAR.y + 4.6, o.z1 + 0.25); sm.userData.noBatch = true; R.add(sm);
  // a sign at the top of the ramp pointing the way
  const s2 = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.2), new THREE.MeshStandardMaterial({ map: TX.sign('SUBMARINES', '→ PIER', '#0f6f73', '#ffffff'), side: THREE.DoubleSide })); s2.position.set(MAR.x0 + 1, 7.2, -1709); s2.rotation.y = 0; s2.userData.noBatch = true; R.add(s2);
  addm(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6), steel, MAR.x0 + 1, 6, -1709.2);
  // the crew: a desk clerk and a pilot for the tour sub
  const uni = { shirt: 0x0f6f73, pants: 0x1d2b3a };
  const clerk = new Person('ped', o.desk[0], o.z1 - 0.6 + 0.2); recolor(clerk, { ...clerk.look, ...uni }); clerk.winter = true; clerk.noRecycle = true;
  clerk.task = (p, dt) => { const [x, z] = [o.desk[0], o.z1 + 0.15]; if (Math.hypot(p.pos.x - x, p.pos.z - z) > 0.5) p.goTo(x, z, 1, dt, 5); else { p.speed = 0; p.face(x, z + 5, dt, 3); } };
  // the counter
  const k = { x: o.desk[0], z: o.z1 + 2.2, r: 2.8, label: '🛥️ Marina Submarina: rentals, sales, tours', open: marinaMenu }; (G.kiosks || (G.kiosks = [])).push(k);
}
function ownedLabel(key) { return OWN.has(key) ? 'yours' : `rent ${money(MODELS[key].rent)}`; }
function takeOut(key) {
  const sub = SUBS[key], pl = P();
  if (TOUR.on) { UI.notify('🛥️ Wait for the tour to come back in.', 2500); return false; }
  if (sub.seats.some(Boolean)) { UI.notify('🛥️ That one is out already.', 2500); return false; }
  if (!OWN.has(key)) { if (G.money < sub.def.rent) { UI.notify(`🛥️ The ${sub.def.name} rents for ${money(sub.def.rent)}.`, 2500); return false; } G.money -= sub.def.rent; sub.rental = true; }
  setTimeout(() => {
    UI.closeMenu(); if (pl.vehicle) pl.exitVehicle(); sub.park(); pl.enterVehicle(sub, 0); G.camYaw = sub.heading; CAM.pov = false;
    UI.notify(`🛥️ <b>${sub.def.name}</b>: <b>W/S</b> thrust, <b>A/D</b> turn, <b>Space</b> rise, <b>Shift</b> dive, <b>L</b> lights, <b>C</b> cockpit view. Rated to ${sub.def.rating} m. ${sub.def.arm ? 'The arm (<b>F</b>) salvages. ' : ''}The Fosa Boreal is due east.`, 9000);
  }, 0);
  return false;
}
function marinaMenu() {
  const items = [];
  for (const key of ['nautilus', 'abyss']) {
    const d = MODELS[key];
    items.push({ name: `Dive in the ${d.name} (${d.seats} seats, ${d.rating} m)`, note: OWN.has(key) ? 'your sub' : 'per dive, back at the pier', price: 0, tag: OWN.has(key) ? 'free' : money(d.rent), kind: 'custom', buy: () => takeOut(key) });
  }
  items.push({ name: 'Submarine tour on the Turista', note: 'kelp • the wreck • whales • the trench rim (about 4 minutes)', price: 45, kind: 'custom', buy: () => { if (TOUR.on) { UI.notify('🛥️ The tour is out. It will be back soon.', 2500); return false; } setTimeout(() => { UI.closeMenu(); startTour(); }, 0); } });
  for (const key of ['nautilus', 'abyss']) { const d = MODELS[key]; if (!OWN.has(key)) items.push({ name: `Buy a ${d.name}`, note: 'berthed here, free dives for life', price: d.buy, kind: 'custom', buy: () => { OWN.add(key); UI.notify(`🛥️ The <b>${d.name}</b> is yours. She is berthed here at the pier; dive whenever you like.`, 5000); } }); }
  items.push({ name: 'Logbook', note: `${Object.keys(OC_ST.seen).filter((k) => SPECIES[k]).length}/${Object.keys(SPECIES).length} sightings • ${SALV.filter((s) => OC_ST.salvage[s.key]).length}/${SALV.length} salvage`, price: 0, kind: 'custom', buy: () => {
    const seen = Object.keys(SPECIES).map((k) => `${OC_ST.seen[k] ? '✅' : '▫️'} ${SPECIES[k][0]}${OC_ST.seen[k] && !OC_ST.paid[k] ? ' (not yet reported)' : ''}`).join('<br>');
    UI.notify(`📓 <b>Logbook</b><br>${seen}<br>Salvage: ${SALV.map((s) => `${OC_ST.salvage[s.key] ? '✅' : '▫️'} ${s.name}`).join(', ')}`, 12000); return false; } });
  menu('MARINA SUBMARINA', 'RENTALS • SALES • TOURS', items, [OFFICE.desk[0], OFFICE.z1 + 2.2], { greet: [], hint: 'Report your sightings at the Oceanario research desk for cash.' });
}

// ================================================================== the tour
const ROUTE = [
  { p: [1052, SURF, -1730] }, { p: [1100, -6, -1760] },
  { p: [1170, -12, -1720], stop: 10, say: '🌿 "The kelp forest. These fronds grow half a metre a day. Watch for the sea lions, they love to show off."' },
  { p: [1300, -30, -1800] }, { p: [1430, null, -1885], stop: 14, say: '⚓ "The Estrella Polar. She went down in the storm of 1987 carrying fish meal and machine parts. All 19 crew were rescued. Her bell is still somewhere aboard."' },
  { p: [1560, -25, -1880] }, { p: [1700, -18, -1950], stop: 12, say: '🐋 "Humpback territory. They come here in winter to feed. Listen: you can sometimes hear them sing through the hull."' },
  { p: [1790, -120, -1900] }, { p: [1830, -200, -1880], stop: 12, say: '🌑 "The rim of the Fosa Boreal. Below us it drops to more than six hundred metres. Our licence ends here; the Abyss Explorers go all the way down."' },
  { p: [1600, -20, -1760] }, { p: [1250, -8, -1720] }, { p: [1080, SURF, -1717] }, { p: [1052, SURF, -1717], end: true },
];
const TOUR = { on: false, sub: null, i: 0, hold: 0, pax: [], pilot: null };
function startTour() {
  const pl = P(), sub = TOUR.sub;
  if (pl.vehicle) pl.exitVehicle();
  sub.park();
  TOUR.pilot = new Person('ped', sub.pos.x, sub.pos.z); recolor(TOUR.pilot, { ...TOUR.pilot.look, shirt: 0x0f6f73, pants: 0x1d2b3a, hat: 'cap', hatC: 0x0f6f73 }); TOUR.pilot.winter = true; TOUR.pilot.noRecycle = true; TOUR.pilot.noFreeze = true; TOUR.pilot.enterVehicle(sub, 0);
  const seat = sub.freeSeat(1) > 0 ? 1 + 2 * Math.floor(Math.random() * 4) : 1; pl.enterVehicle(sub, seat);
  const n = 6 + Math.floor(Math.random() * 10);
  for (let i = 0; i < n; i++) { const s = sub.freeSeat(1); if (s < 0) break; const q = new Person('ped', sub.pos.x, sub.pos.z); q.winter = Math.random() < 0.5; q.noRecycle = true; q.noFreeze = true; q.enterVehicle(sub, s); TOUR.pax.push(q); }
  TOUR.on = true; TOUR.i = 1; TOUR.hold = 0; G.camYaw = sub.heading; CAM.pov = false;
  UI.notify('🛥️ "Welcome aboard the Turista! Seatbelts aren\'t needed, but please stay seated. We dive in a moment." (<b>C</b> window view, <b>Space</b> skip ahead)', 6000);
}
function tourPrompt(I) {
  const sub = TOUR.sub;
  UI.prompt(`🛥️ <b>Turista</b> tour • ${Math.round(sub.depth())} m • <b>C</b> camera • <b>Space</b> skip ahead`);
  if (I.pressed('KeyC')) CAM.pov = !CAM.pov;
  if (I.pressed('Space') && TOUR.on) { const nx = ROUTE.findIndex((w, k) => k > TOUR.i && (w.stop || w.end)); if (nx > 0) { TOUR.i = nx; const w = ROUTE[nx]; const y = w.p[1] ?? seabed(w.p[0], w.p[2]) + 18; sub.pitch = 0; sub.place(w.p[0], y, w.p[2], sub.heading); TOUR.hold = 0; } }
}
function updateTour(dt) {
  const sub = TOUR.sub; if (!TOUR.on) return;
  const w = ROUTE[TOUR.i]; if (!w) return endTour();
  if (TOUR.hold > 0) { TOUR.hold -= dt; sub.move(dt, 0, Math.sin(G.time * 0.3) * 0.4, 0); if (TOUR.hold <= 0) TOUR.i++; return; }
  const ty = w.p[1] ?? seabed(w.p[0], w.p[2]) + 18, dx = w.p[0] - sub.pos.x, dz = w.p[2] - sub.pos.z, d = Math.hypot(dx, dz);
  const want = Math.atan2(dx, dz), dh = Math.atan2(Math.sin(want - sub.heading), Math.cos(want - sub.heading));
  const turn = clamp(dh * 2, -1, 1), thrust = clamp(d / 25, w.end ? 0.15 : 0.35, 1) * (Math.abs(dh) > 1.2 ? 0.2 : 1), lift = clamp((ty - sub.pos.y) / 6, -1, 1);
  sub.move(dt, thrust, turn, lift); sub.lights = sub.depth() > 25 || G.night > 0.4;
  if (d < (w.end ? 3 : 8) && Math.abs(ty - sub.pos.y) < 4) {
    if (w.end) return endTour();
    if (w.stop) { TOUR.hold = w.stop; UI.notify(w.say, Math.max(6000, w.stop * 1000)); } else TOUR.i++;
  }
}
function endTour() {
  const sub = TOUR.sub, pl = P(); TOUR.on = false;
  sub.park();
  for (const q of [...TOUR.pax, TOUR.pilot]) if (q && !q.removed) { q.exitVehicle(); q.remove(); }
  TOUR.pax = []; TOUR.pilot = null;
  if (pl.vehicle === sub) { pl.exitVehicle(); const [x, z] = sub.def.dock; pl.pos.set(x, MAR.y, z); pl.vy = 0; }
  UI.notify('🛥️ "Thank you for diving with Marina Submarina! Want to go deeper? Rent your own sub at the desk."', 5000);
  sub.lights = false;
}

// ================================================================== init / update / save
const OWN = new Set();
let built = false, near = false;
export function initSubmarines() {
  if (built) return; built = true;
  buildSea(); buildWild(); buildUnderwater(); buildMarina();
  for (const k of Object.keys(MODELS)) SUBS[k] = new Sub(k);
  TOUR.sub = SUBS.turista;
  G.camOverrides = G.camOverrides || []; G.camOverrides.unshift(subCam);
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'subs', get: () => ({ own: [...OWN] }), set: (v) => { OWN.clear(); for (const k of (v && v.own) || []) if (MODELS[k]) OWN.add(k); } });
  G.subDbg = { SUBS, TOUR, OWN, SALV, WILD, VENTS, seabed, startTour, takeOut, CAM };
}
export function updateSubmarines(dt) {
  if (!built) return;
  const pl = P(), v = pl.vehicle, pp = v ? v.pos : pl.pos, t = G.time;
  const inSub = !!(v && v.isSub);
  const dCoast = Math.hypot(pp.x - 1060, pp.z + 1700);
  near = inSub || dCoast < 900;
  SEA_ROOT.visible = inSub;   // the floor and its life sit under an opaque sea: draw them only from a sub
  for (const s of Object.values(SUBS)) { s.root.visible = near || s === v; if (s !== v && !s.seats.some(Boolean) && near) { s.pos.y = SURF + Math.sin(t * 1.3 + s.pos.x) * 0.06; s.root.position.y = s.pos.y; } }
  if (TOUR.on) updateTour(dt);
  if (inSub) {
    if (v !== TOUR.sub && pl.seat === 0) { const I = v.input; v.move(dt, (I.throttle || 0) - (I.brake || 0), -(I.steer || 0), (I.up || 0) - (I.down || 0)); }
    for (const w of WILD) w.update(t);
    if (KELP) swayKelp(t);
    updateVents(t);
    checkSightings(v);
    aimLight(v);
    if (v.arm) v.arm.rotation.x = salvageNear(v) ? 0.5 + Math.sin(t * 2) * 0.1 : -0.6;
  }
}
