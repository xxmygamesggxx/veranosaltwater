// Smarter police: police boats on the water, roadblocks at the bridges (3+ stars), spike strips
// that shred your tires, SWAT (vehicle.js spawns the vans at 5 stars), and the Guardia on Cayo Ceniza.
import * as THREE from 'three';
import { G, rand, pick, clamp, toLocal } from './game.js';
import { BRIDGES, groundY, isWater, isRoad, landmass, WATER_Y } from './world.js';
import { Vehicle, copOpts, copVariant } from './vehicle.js';
import { Person, npcShoot } from './people.js';
import { Boat } from './boats.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';

const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);

// ------------------------------------------------------------------ police boats
export function spawnPoliceBoat(x, z) {
  if (!isWater(x, z, 0)) {
    // walk outward until we find water
    for (let r = 10; r < 200; r += 10) for (let a = 0; a < 6.28; a += 0.5) {
      const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
      if (isWater(tx, tz, 0) && isWater(tx + 4, tz, 0) && isWater(tx, tz + 4, 0)) { x = tx; z = tz; r = 999; break; }
    }
    if (!isWater(x, z, 0)) return null;
  }
  // in the Everglades the police use airboats (speedboats run aground in the sawgrass)
  const swamp = z < -300 && z > -612 && Math.abs(x) < 270;
  const b = new Boat(swamp ? 'airboat' : 'speedboat', x, z, Math.atan2(ppos().x - x, ppos().z - z), { color: swamp ? 0x2b3d5a : 0xf0f0ec });
  b.policeBoat = true; b.police = true; b.keep = true;
  const bar = new THREE.Group();
  const mk = (hex, sx) => { const m = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 3 }); const k = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.2), m); k.position.set(sx, 0, 0); bar.add(k); return m; };
  b.redM = mk(0xff2020, 0.28); b.blueM = mk(0x2040ff, -0.28);
  bar.position.set(0, swamp ? 2.9 : 1.75, swamp ? -1.6 : -0.6); b.root.add(bar);
  const variant = copVariant(x, z);
  const d = new Person('cop', x, z, copOpts(variant)); d.enterVehicle(b, 0);
  const g = new Person('cop', x, z, copOpts(variant)); g.enterVehicle(b, 1); g.setWeapon(Wanted.stars >= 3 ? 'smg' : 'pistol');
  b.gunner = g;
  return b;
}
function updatePoliceBoat(b, dt) {
  if (b.dead || !b.driver || b.driver.dead || b.driver.kind !== 'cop') return;
  const ph = Math.floor(G.time * 6) % 2;
  b.redM.emissiveIntensity = ph ? 8 : 0.3; b.blueM.emissiveIntensity = ph ? 0.3 : 8;
  const tp = ppos(), dx = tp.x - b.pos.x, dz = tp.z - b.pos.z, d = Math.hypot(dx, dz);
  if (!Wanted.stars) { b.input.throttle = 0; b.input.brake = b.f > 0.5 ? 0.5 : 0; b.input.steer = 0; return; }
  // aim a little ahead of a moving target
  const v = P().vehicle, lead = v ? Math.min(2.2, d / 25) : 0;
  const ax = tp.x + (v ? v.vx * lead : 0), az = tp.z + (v ? v.vz * lead : 0);
  const [lx, lz] = toLocal(b.pos.x, b.pos.z, b.heading, ax, az);
  b.input.steer = clamp(-Math.atan2(lx, lz) * 1.6, -1, 1);
  b.input.throttle = d > 14 ? 1 : 0.35; b.input.brake = 0;
  // aground or pinned against something: back off for a moment, turning
  if (b.revT > 0) { b.revT -= dt; b.input.throttle = 0; b.input.brake = 1; b.input.steer = -b.input.steer; }
  else if (Math.abs(b.f) < 1 && d > 14) { b.stuckT = (b.stuckT || 0) + dt; if (b.stuckT > 1.5) { b.stuckT = 0; b.revT = 1.3; } }
  else b.stuckT = 0;
  const g = b.gunner;
  if (g && !g.dead && g.vehicle === b && d < 48) {
    g.fireCd -= dt;
    if (g.fireCd <= 0) { g.fireCd = g.weapon === 'smg' ? rand(0.12, 0.3) : rand(0.6, 1.1); npcShoot(g, P(), g.acc - d * 0.006); }
  }
}

// ------------------------------------------------------------------ spike strips
const strips = [];
const spikeGeo = new THREE.BoxGeometry(1, 0.06, 0.5);
const spikeMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, metalness: 0.6, roughness: 0.4 });
const toothMat = new THREE.MeshStandardMaterial({ color: 0xb5b8bd, metalness: 0.9, roughness: 0.3 });
export function placeSpikes(x, z, heading, width = 7) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(spikeGeo, spikeMat); base.scale.x = width; g.add(base);
  for (let i = -width / 2 + 0.2; i < width / 2; i += 0.35) {
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), toothMat); t.position.set(i, 0.1, 0); g.add(t);
  }
  const y = groundY(x, z, 20);
  g.position.set(x, y + 0.04, z); g.rotation.y = heading + Math.PI / 2;
  G.scene.add(g);
  strips.push({ g, x, z, h: heading, w: width, t: G.time });
}
function popTires(v) {
  if (v.tiresPopped || v.isBoat || v.isAircraft) return;
  v.tiresPopped = true;
  v.baseSpec = v.spec;
  v.spec = { ...v.spec, grip: v.spec.grip * 0.45, top: v.spec.top * 0.45, accel: v.spec.accel * 0.6 };
  for (const w of v.model.wheels) w.spin.scale.set(1, 0.78, 0.78);
  SFX.burst && SFX.burst(0.3, 900, 0.3, 0.6);
  if (v === P().vehicle) UI.notify('💥 <b>Spike strip!</b> Your tires are shredded. Any QuickFix garage (W) can fix them.', 5000);
}
function updateStrips() {
  for (let i = strips.length - 1; i >= 0; i--) {
    const s = strips[i];
    if (G.time - s.t > 60 && Math.hypot(ppos().x - s.x, ppos().z - s.z) > 60) { G.scene.remove(s.g); strips.splice(i, 1); continue; }
    for (const v of G.vehicles) {
      if (v.police || v.tiresPopped || v.frozen || v.speed() < 2) continue;
      const [lx, lz] = toLocal(s.x, s.z, s.h, v.pos.x, v.pos.z);
      if (Math.abs(lz) < 1.6 && Math.abs(lx) < s.w / 2 + 0.6) popTires(v);
    }
  }
}

// ------------------------------------------------------------------ roadblocks at the bridges
const blocks = [];
let blockCd = 0, spikeCd = 0, boatT = 0;
function bridgeEnds() {
  const out = [];
  for (const b of BRIDGES) for (const [along, dir] of [[b.a0 - 10, -1], [b.a1 + 10, 1]]) {
    const x = b.axis === 'x' ? along : b.c, z = b.axis === 'x' ? b.c : along;
    if (!landmass(x, z)) continue;
    // heading of traffic leaving the bridge at this end
    const h = b.axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI);
    out.push({ x, z, h, b });
  }
  return out;
}
function buildRoadblock(e) {
  const across = e.h + Math.PI / 2;
  const cx = Math.sin(across), cz = Math.cos(across);
  const variant = copVariant(e.x, e.z);
  const cars = [], cops = [];
  for (const off of [-3.2, 3.2]) {
    const x = e.x + cx * off, z = e.z + cz * off;
    const v = new Vehicle(x, z, across + (off > 0 ? 0 : Math.PI), { police: true, model: variant || undefined });
    v.parked = true; v.keep = true; v.sirenOn = true; v.roadblock = true;
    cars.push(v);
    const c = new Person('cop', x - Math.sin(e.h) * 3, z - Math.cos(e.h) * 3, copOpts(variant));
    c.state = 'pursue'; c.setWeapon(variant === 'guardia' ? 'smg' : 'pistol');
    cops.push(c);
  }
  // spikes on the approach side
  placeSpikes(e.x - Math.sin(e.h) * 9, e.z - Math.cos(e.h) * 9, e.h, 12);
  blocks.push({ e, cars, cops, t: G.time });
  UI.notify(`🚧 <b>Roadblock</b> at the end of the ${e.b.name}!`, 4000);
}
function updateRoadblocks(dt) {
  blockCd -= dt;
  const pp = ppos();
  if (Wanted.stars >= 3 && blockCd <= 0 && P().vehicle && !P().vehicle.isAircraft && !P().vehicle.isBoat) {
    blockCd = 6;
    // the far end of the bridge you're on (or about to drive onto)
    for (const e of bridgeEnds()) {
      const d = Math.hypot(pp.x - e.x, pp.z - e.z);
      if (d < 70 || d > 200) continue;
      const v = P().vehicle, f = Math.sin(v.heading) * (e.x - pp.x) + Math.cos(v.heading) * (e.z - pp.z);
      if (f < d * 0.85) continue;                                // must be roughly straight ahead
      const onB = BRIDGES.some((b) => b === e.b && (b.axis === 'x' ? Math.abs(pp.z - b.c) < 12 && pp.x > b.a0 - 60 && pp.x < b.a1 + 60 : Math.abs(pp.x - b.c) < 12 && pp.z > b.a0 - 60 && pp.z < b.a1 + 60));
      if (!onB || blocks.some((k) => k.e.x === e.x && k.e.z === e.z && G.time - k.t < 90)) continue;
      buildRoadblock(e); blockCd = 40; break;
    }
  }
  for (let i = blocks.length - 1; i >= 0; i--) {
    const k = blocks[i];
    // when the heat is off the officers drive away (the cars just become ordinary patrols)
    if (!Wanted.stars && G.time - k.t > 20) {
      for (const v of k.cars) { v.sirenOn = false; v.roadblock = false; }
      blocks.splice(i, 1);
    }
  }
}
// at 3+ stars a cruiser ahead of you throws a strip across the road
function updateSpikeDrops(dt) {
  spikeCd -= dt;
  const v = P().vehicle;
  if (Wanted.stars < 3 || spikeCd > 0 || !v || v.isBoat || v.isAircraft || v.speed() < 14) return;
  spikeCd = rand(18, 30);
  const ax = v.pos.x + Math.sin(v.heading) * 70, az = v.pos.z + Math.cos(v.heading) * 70;
  if (!isRoad(ax, az)) return;
  placeSpikes(ax, az, v.heading, 8);
  UI.notify('Police are laying a <b>spike strip</b> ahead!', 2500);
}

// ------------------------------------------------------------------ police boats join chases on the water
function updateBoatChase(dt) {
  boatT -= dt;
  if (boatT > 0) return;
  boatT = 3;
  const v = P().vehicle, onWater = (v && v.isBoat) || P().swimming;
  if (!onWater || Wanted.stars < 2) return;
  const pp = ppos();
  const active = (G.boats || []).filter((b) => b.policeBoat && !b.dead && b.driver && !b.driver.dead && Math.hypot(b.pos.x - pp.x, b.pos.z - pp.z) < 300).length;
  const want = Wanted.stars >= 4 ? 3 : 2;
  if (active < want) {
    const a = rand(0, 6.28), r = rand(90, 140);
    if (spawnPoliceBoat(pp.x + Math.cos(a) * r, pp.z + Math.sin(a) * r) && active === 0) UI.notify('🚤 <b>Police boats</b> are on the water!', 3000);
  }
}

export function initPolice() {
  // garage repairs fix shredded tires too
  const origRepair = Vehicle.prototype.repair;
  Vehicle.prototype.repair = function () {
    origRepair.call(this);
    if (this.tiresPopped) {
      this.tiresPopped = false;
      if (this.baseSpec) this.spec = this.baseSpec;
      for (const w of this.model.wheels) w.spin.scale.set(1, 1, 1);
    }
  };
}
export function updatePolice(dt) {
  for (const b of G.boats || []) if (b.policeBoat) updatePoliceBoat(b, dt);
  updateStrips();
  updateRoadblocks(dt);
  updateSpikeDrops(dt);
  updateBoatChase(dt);
}
