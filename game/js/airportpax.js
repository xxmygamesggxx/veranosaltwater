// Airport passengers for the Verano Air scheduled flights: boarding stairs at every gate, travellers
// (some with suitcases) walking out from the terminal, queueing at the stairs and boarding while the
// flight is BOARDING, and a planeload of arrivals coming down the stairs and heading for the terminal
// when a flight lands at the gate. Only simulated while you're near that airport.
import * as THREE from 'three';
import { G, pick, rand, toWorld } from './game.js';
import { Person } from './people.js';
import { randomLook } from './assets.js';
import { groundY } from './world.js';

const STAIR = { lx: -3.2, lz: 4.2 };   // stair foot, in the airliner's local frame (left of the forward door)
const gates = [];                       // { key, at:[x,z,h], foot, lounge, exit, pax:[], flight }
const bagMats = [0x1d1f24, 0x8a1c1c, 0x1d4f8c, 0x2f6b3a, 0x6b6f76].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
const bagGeo = new THREE.BoxGeometry(0.22, 0.5, 0.4);

function buildStairs(gt) {
  const [x, z, h] = gt.at, y = groundY(x, z);
  const g = new THREE.Group();
  const [sx, sz] = toWorld(x, z, h, gt.side * (STAIR.lx + 1.1), STAIR.lz);
  g.position.set(sx, y, sz); g.rotation.y = h + (gt.side < 0 ? Math.PI : 0);
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }), grey = new THREE.MeshStandardMaterial({ color: 0x4a4f57, roughness: 0.5, metalness: 0.5 });
  const steps = 9;
  for (let i = 0; i < steps; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.08, 1.1), grey); s.position.set(-1.9 + i * 0.25, 0.25 + i * 0.25, 0); g.add(s); }
  for (const zz of [-0.6, 0.6]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 0.06), white); r.position.set(-0.85, 1.9, zz); r.rotation.z = Math.atan2(2.25, 2.25) * 0.78; g.add(r);
    const side = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 0.08), white); side.position.set(-0.9, 1.1, zz); side.rotation.z = 0.78; g.add(side);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 1.2), grey); top.position.set(0.35, 2.3, 0); g.add(top);
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 1.6), white); base.position.set(-0.8, 0.25, 0); g.add(base);
  for (const [wx, wz] of [[-2, -0.8], [-2, 0.8], [0.4, -0.8], [0.4, 0.8]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.15, 10).rotateX(Math.PI / 2), grey); w.position.set(wx, 0.2, wz); g.add(w); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  G.scene.add(g);
}

function initGates() {
  for (const f of G.flights || []) for (const [key, at] of Object.entries(f.gates)) {
    if (gates.some((g) => g.at === at)) { gates.find((g) => g.at === at).flights.push(f); continue; }
    const field = G.AIRFIELDS[key];
    const term = field.arrive;
    const side = [1, -1].sort((a, b) => { const A = toWorld(at[0], at[1], at[2], a * STAIR.lx, STAIR.lz), B = toWorld(at[0], at[1], at[2], b * STAIR.lx, STAIR.lz); return Math.hypot(A[0] - term[0], A[1] - term[1]) - Math.hypot(B[0] - term[0], B[1] - term[1]); })[0];
    const foot = toWorld(at[0], at[1], at[2], side * (STAIR.lx - 1.4), STAIR.lz);
    const dx = term[0] - foot[0], dz = term[1] - foot[1], d = Math.hypot(dx, dz);
    const lounge = [foot[0] + dx / d * Math.min(26, d * 0.4), foot[1] + dz / d * Math.min(26, d * 0.4)];
    const gt = { key, field, at, side, foot, lounge, exit: [term[0], term[1]], pax: [], flights: [f] };
    gates.push(gt); buildStairs(gt);
  }
}

function traveller(x, z, bag) {
  const p = new Person('ped', x + rand(-1.5, 1.5), z + rand(-1.5, 1.5), { look: randomLook('ped') });
  p.walkSpeed = rand(1.15, 1.55); p.noFreeze = true; p.traveller = true;
  p.name = p.name || 'Passenger';
  if (bag) { const b = new THREE.Mesh(bagGeo, pick(bagMats)); b.position.set(0.38, 0.32, -0.05); b.castShadow = true; p.root.add(b); p.bag = b; }
  return p;
}
function walkPath(p, pts, done) {
  let i = 0, stuck = 0;
  p.task = (q, dt) => {
    if (i >= pts.length) { done(q); return; }
    const t = pts[i], before = Math.hypot(t[0] - q.pos.x, t[1] - q.pos.z);
    if (q.goTo(t[0], t[1], q.walkSpeed, dt, 7) < 0.8) { i++; stuck = 0; return; }
    const after = Math.hypot(t[0] - q.pos.x, t[1] - q.pos.z);
    stuck = before - after < q.walkSpeed * dt * 0.2 ? stuck + dt : 0;
    if (stuck > 4) { i++; stuck = 0; }
  };
}

function spawnDeparture(gt, f) {
  const p = traveller(gt.lounge[0] + rand(-3, 3), gt.lounge[1] + rand(-3, 3), Math.random() < 0.7);
  p.flight = f;
  // a queue at the stair foot: everybody lines up behind whoever is already waiting
  const q = gt.pax.filter((o) => o.flight === f && o.boarding).length;
  const [fx, fz] = gt.foot, back = gt.lounge, d = Math.hypot(back[0] - fx, back[1] - fz) || 1;
  const spot = [fx + (back[0] - fx) / d * q * 0.9, fz + (back[1] - fz) / d * q * 0.9];
  p.boarding = true;
  walkPath(p, [spot, gt.foot], (q2) => {
    if (f.state !== 'boarding') { leaveTo(q2, gt); return; }
    f.pax = (f.pax || 0) + 1; q2.remove();   // up the stairs and into the cabin
  });
  gt.pax.push(p);
}
function leaveTo(p, gt) { p.boarding = false; walkPath(p, [gt.lounge, gt.exit], (q) => q.remove()); }
function spawnArrivals(gt, f) {
  const n = Math.round(rand(8, 16));
  for (let k = 0; k < n; k++) setTimeout(() => {
    if (!near(gt)) return;
    const p = traveller(gt.foot[0], gt.foot[1], Math.random() < 0.75);
    p.say && Math.random() < 0.25 && p.say(pick(['Finally!', 'Smell that sea air.', 'Where\'s the taxi rank?', 'That landing though...', '¡Por fin!']));
    walkPath(p, [gt.lounge, gt.exit], (q) => q.remove());
    gt.pax.push(p);
  }, k * 1400);
  f.pax = 0;
}
const near = (gt) => { const P = G.player, pp = P.vehicle ? P.vehicle.pos : P.pos; return Math.abs(pp.x - gt.foot[0]) + Math.abs(pp.z - gt.foot[1]) < 320; };

let ready = false, tick = 0;
export function updateAirportPax(dt) {
  if (!ready) { if (!G.flights || !G.AIRFIELDS) return; initGates(); ready = true; G.airportGates = gates; }
  tick -= dt; if (tick > 0) return; tick = 0.5;
  for (const gt of gates) {
    gt.pax = gt.pax.filter((p) => !p.removed && !p.dead);
    const isNear = near(gt);
    if (!isNear) { for (const p of gt.pax) p.remove(); gt.pax = []; }
    for (const f of gt.flights) {
      const here = f.at === gt.key && f.plane && Math.hypot(f.plane.pos.x - gt.at[0], f.plane.pos.z - gt.at[1]) < 6;
      const key = f.state + (here ? '@' : '');
      if (f.lastKey !== undefined && f.lastKey !== key && f.state === 'boarding' && here && f.lastKey.startsWith('flying') && isNear) spawnArrivals(gt, f);
      if (f.state === 'flying' && f.lastKey === 'boarding@') for (const p of gt.pax) if (p.flight === f && p.boarding) leaveTo(p, gt);   // missed it
      f.lastKey = key;
      // boarding: a steady trickle of departing travellers until the doors close
      if (isNear && f.state === 'boarding' && here && f.timer > 9) {
        const queued = gt.pax.filter((p) => p.flight === f && p.boarding).length;
        if (queued < 10 && Math.random() < 0.55) spawnDeparture(gt, f);
      }
    }
  }
}
