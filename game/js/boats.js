// Boats, jet skis, airboats and surfboards; marinas, rentals and beach bars; surf waves at Coral Beach
import * as THREE from 'three';
import { G, clamp, rand, pick, approach } from './game.js';
import { A, BURNT_MAT } from './assets.js';
import { groundY, isWater, WATER_Y, GL_BEACH } from './world.js';
import { circleAABB } from './physics.js';
import { MARINAS } from './islands.js';
import { FX } from './effects.js';
import { SFX } from './audio.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';
import { SOL_SPOTS } from './metro.js';

export const BOAT_MODELS = {
  speedboat: { name: 'Riva Sprint', asset: 'speedboat', price: 18000, top: 27, accel: 7, turn: 0.95, radius: 1.9, health: 500,
    seats: [[0.45, 0.3, -0.2], [-0.45, 0.3, -0.2]], exitSide: 2.1, box: [-1.2, -0.4, -3.4, 1.2, 1.4, 3.1], colors: [0xf0f0ec, 0xc23b22, 0x1d3557, 0x111214] },
  jetski: { name: 'WaveRunner X', asset: 'jetski', price: 6000, rent: 250, top: 25, accel: 10, turn: 1.7, radius: 1.0, health: 260,
    seats: [[0, -0.06, -0.35], [0, -0.06, -0.85]], exitSide: 1.2, box: [-0.5, -0.2, -1.4, 0.5, 1.0, 1.3], colors: [0xe6d21a, 0x2b9ad8, 0xd83a2b, 0x35c46a] },
  airboat: { name: 'Glades Skimmer', asset: 'airboat', price: 9500, rent: 300, top: 19, accel: 6.5, turn: 1.05, radius: 1.6, health: 400, land: true,
    seats: [[0, 1.16, -0.45], [0, 0.1, 0.5]], exitSide: 1.8, box: [-1.1, -0.2, -2.6, 1.1, 2.6, 2.4], colors: [0x3f6b33, 0x5a5a4a, 0x2b3d2b] },
  surfboard: { name: 'Surfboard', asset: 'surfboard', price: 400, rent: 50, top: 3, accel: 2.5, turn: 1.6, radius: 0.6, health: 80, surf: true,
    seats: [[0, 0.09, 0]], exitSide: 1.0, box: [-0.3, -0.1, -1, 0.3, 0.3, 1], colors: [0xf2f2ea, 0xf4a261, 0x2a9d8f, 0xe63946] },
  // yachts: built in code (see makeYacht), sold at Marina Solana on Gran Solana's south shore
  cruiser: { name: 'Brisa 38', asset: 'yacht38', make: () => makeYacht(12, 1), price: 180000, top: 19, accel: 4.5, turn: 0.6, radius: 2.8, health: 1000, yacht: true,
    seats: [[0.7, 2.75, 0.6], [-0.7, 2.75, 0.6]], exitSide: 3.2, box: [-2, -0.6, -6, 2, 3.6, 6], colors: [0xf4f4f0, 0x1d3557, 0x2b2d31, 0xb8bec6] },
  yacht: { name: 'Solana 52', asset: 'yacht52', make: () => makeYacht(16.5, 2), price: 450000, top: 17, accel: 3.6, turn: 0.45, radius: 3.6, health: 1600, yacht: true,
    seats: [[0.8, 5.45, 1.6], [-0.8, 5.45, 1.6]], exitSide: 4.0, box: [-2.7, -0.6, -8.2, 2.7, 6.5, 8.2], colors: [0xf4f4f0, 0x1d3557, 0x2b2d31, 0xb8bec6] },
  superyacht: { name: 'Marea 88', asset: 'yacht88', make: () => makeYacht(27, 3), price: 1600000, top: 15, accel: 2.8, turn: 0.32, radius: 5.4, health: 3200, yacht: true,
    seats: [[1.0, 8.15, 4.2], [-1.0, 8.15, 4.2]], exitSide: 6.0, box: [-4.4, -0.6, -13.5, 4.4, 9.5, 13.5], colors: [0xf4f4f0, 0x10161f, 0x6a7480, 0xe9e2d0] },
};
// a motor yacht: dark lower hull, painted topsides (material 'Paint'), teak deck, stacked cabins with tinted glass
const YMAT = {};
function ymat(k, o) { return YMAT[k] || (YMAT[k] = new THREE.MeshStandardMaterial(o)); }
export function makeYacht(len, tiers) {
  const g = new THREE.Group(), beam = len * 0.3, hb = beam / 2;
  const plan = new THREE.Shape();   // planform in (x, -z): stern at z = -len/2, pointed bow at +len/2
  const zs = -len / 2, zb = len / 2;
  plan.moveTo(-hb * 0.92, -zs); plan.lineTo(hb * 0.92, -zs);
  plan.lineTo(hb, -(zb - len * 0.42)); plan.quadraticCurveTo(hb * 0.85, -(zb - len * 0.08), 0, -zb);
  plan.quadraticCurveTo(-hb * 0.85, -(zb - len * 0.08), -hb, -(zb - len * 0.42)); plan.closePath();
  const ext = (depth, y, m, sc = 1) => {
    const geo = new THREE.ExtrudeGeometry(plan, { depth, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, m); mesh.position.y = y; mesh.scale.set(sc, 1, sc); mesh.castShadow = true; g.add(mesh); return mesh;
  };
  const paint = ymat('paint' + len, { color: 0xf4f4f0, roughness: 0.25, metalness: 0.1 }); paint.name = 'Paint';
  const under = ymat('under', { color: 0x1b2433, roughness: 0.5 });
  const teak = ymat('teak', { color: 0xa47448, roughness: 0.8 });
  const white = ymat('white', { color: 0xf7f7f4, roughness: 0.35 });
  const glass = ymat('glass', { color: 0x10171f, roughness: 0.05, metalness: 0.8 });
  const chrome = ymat('chrome', { color: 0xdde2e6, roughness: 0.15, metalness: 1 });
  const hullH = 1.3 + len * 0.04;
  ext(0.7, -0.6, under);
  ext(hullH, 0.1, paint);
  ext(0.05, 0.1 + hullH, teak, 0.95);
  const deckY = 0.15 + hullH;
  const rail = new THREE.Mesh(new THREE.TorusGeometry(1, 0.04, 4, 40), chrome);
  rail.rotation.x = Math.PI / 2; rail.scale.set(hb * 0.9, len * 0.46, 1); rail.position.set(0, deckY + 0.9, len * 0.02); g.add(rail);
  // cabin tiers, each shorter and set back toward the stern
  let y = deckY, cl = len * 0.55, cz = -len * 0.06, cw = beam * 0.8;
  for (let t = 0; t < tiers; t++) {
    const h = 2.3;
    const box = new THREE.Mesh(new THREE.BoxGeometry(cw, h, cl), white); box.position.set(0, y + h / 2, cz); box.castShadow = true; g.add(box);
    const band = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.06, h * 0.45, cl * 0.92), glass); band.position.set(0, y + h * 0.58, cz + 0.02); g.add(band);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.9, h * 0.5, 0.2), glass); wind.position.set(0, y + h * 0.55, cz + cl / 2 + 0.05); wind.rotation.x = -0.35; g.add(wind);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.5, 0.15, cl + 0.6), white); roof.position.set(0, y + h + 0.07, cz - 0.2); g.add(roof);
    y += h + 0.15; cl *= 0.66; cz -= len * 0.03; cw *= 0.88;
  }
  // flybridge helm, radar arch, sun pad on the bow, swim platform
  const helm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 0.6), white); helm.position.set(0, y + 0.45, cz + cl * 0.5 + 1.2); g.add(helm);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(cw * 0.42, 0.12, 6, 16, Math.PI), white); arch.position.set(0, y, cz - cl * 0.2); g.add(arch);
  const radar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.18, 12), white); radar.position.set(0, y + cw * 0.42 + 0.2, cz - cl * 0.2); g.add(radar);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.5, 0.25, len * 0.14), ymat('pad', { color: 0xe9e2d0, roughness: 0.9 })); pad.position.set(0, deckY + 0.15, len * 0.3); g.add(pad);
  const swim = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.9, 0.15, 1.4), teak); swim.position.set(0, 0.35, -len / 2 - 0.6); g.add(swim);
  return g;
}
const tmpBoxes = [];
const camDist = (p) => G.camera.position.distanceTo(p);

export class Boat {
  constructor(key, x, z, heading, { color, owned = false } = {}) {
    const S = BOAT_MODELS[key];
    this.isBoat = true; this.key = key; this.modelKey = key; this.S = S;
    this.spec = { name: S.name };
    this.seatPos = S.seats; this.exitSide = S.exitSide; this.exitFwd = 0;
    this.radius = S.radius; this.hitBox = S.box; this.standing = !!S.surf;
    this.pos = new THREE.Vector3(x, WATER_Y, z);
    this.vx = 0; this.vz = 0; this.vy = 0; this.f = 0; this.heading = heading; this.pitch = 0; this.roll = 0;
    this.health = this.maxHealth = S.health; this.dead = false; this.owned = owned;
    this.seats = S.surf ? [null] : [null, null];
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0, up: 0, down: 0 };
    this.up = {}; this.nitro = 0; this.slip = 0; this.inWater = false; this.sinkT = 0; this.onLand = false;
    this.root = new THREE.Group();
    if (!A[S.asset] && S.make) A[S.asset] = S.make();
    const m = A[S.asset].clone(true);
    const c = new THREE.Color(color ?? pick(S.colors));
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (['Paint', 'Board'].includes(o.material.name)) { o.material = o.material.clone(); o.material.color.copy(c); }
    });
    this.model = m; this.root.add(m);
    this.fan = m.getObjectByName('Fan');
    G.scene.add(this.root);
    (G.boats || (G.boats = [])).push(this);
    this.bob = Math.random() * 6;
    this.sync();
  }
  get driver() { return this.seats[0]; }
  speed() { return Math.hypot(this.vx, this.vz); }
  fwdSpeed() { return this.f; }
  bulletHit(wx, wy, wz, dx, dz, dmg, src) {
    if (this.dead) return;
    this.lastHitBy = src; this.health -= dmg * 1.3;
    FX.sparks(wx, wy, wz, 6, 3);
    if (this.health <= 0) this.explode();
  }
  explode() {
    if (this.dead) return;
    this.dead = true; this.health = 0;
    FX.explosion(this.pos.x, this.pos.y + 0.8, this.pos.z);
    SFX.explosion(camDist(this.pos));
    this.model.traverse((o) => { if (o.isMesh) o.material = BURNT_MAT; });
    for (const s of [...this.seats]) if (s) { if (s === G.player) s.takeDamage(120, this.lastHitBy, 'explosion'); s.vehicle === this && s.exitVehicle(); }
    if (this.lastHitBy === G.player) Wanted.crime('explosion');
  }
  // is the water deep enough here (or, for an airboat, anywhere flat)?
  surfaceAt(x, z) {
    const gy = groundY(x, z, 0.5);
    if (isWater(x, z, 0)) return { water: true, y: WATER_Y };
    return { water: false, y: gy };
  }
  physics(dt) {
    const S = this.S, I = this.input, on = !!this.driver && !this.dead;
    let thr = on ? I.throttle : 0, rev = on ? I.brake : 0;
    if (S.surf) return this.surfPhysics(dt, on);
    const top = S.top * (this.onLand ? 0.45 : 1) * (1 + (this.up.engine || 0) * 0.08);
    this.f += (thr * S.accel - rev * S.accel * (this.f > 0.5 ? 1.2 : 0.5)) * dt;
    this.f -= this.f * Math.abs(this.f) * (S.accel / (top * top)) * dt;
    this.f -= this.f * (on ? 0.05 : 0.4) * dt;
    if (this.f < -6) this.f = -6;
    const steerK = clamp(Math.abs(this.f) / 5, 0.15, 1) * Math.sign(this.f || 1);
    this.heading -= (on ? I.steer : 0) * S.turn * steerK * dt;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    // water lets boats slide sideways a little
    const lat = -this.vx * fz + this.vz * fx;
    const nlat = lat * Math.max(0, 1 - dt * (this.onLand ? 8 : 2.2));
    this.vx = fx * this.f - fz * nlat; this.vz = fz * this.f + fx * nlat;
    const nx = this.pos.x + this.vx * dt, nz = this.pos.z + this.vz * dt;
    // the bow decides whether we run aground
    const bx = nx + fx * this.radius * 1.4 * Math.sign(this.f || 1), bz = nz + fz * this.radius * 1.4 * Math.sign(this.f || 1);
    const s = this.surfaceAt(bx, bz);
    if (!s.water && !S.land) {
      if (Math.abs(this.f) > 9) { this.health -= Math.abs(this.f) * 6; FX.sparks(bx, WATER_Y + 0.4, bz, 8, 3); SFX.crash(Math.abs(this.f), camDist(this.pos)); }
      this.f *= -0.25; this.vx *= -0.2; this.vz *= -0.2;
      if (this.health <= 0) this.explode();
      return;
    }
    if (!s.water && S.land && s.y > 1.2) { this.f *= -0.3; return; }   // airboats skim over swamp grass, not up curbs
    this.pos.x = nx; this.pos.z = nz;
    const here = this.surfaceAt(this.pos.x, this.pos.z);
    this.onLand = !here.water;
    const baseY = here.water ? WATER_Y : here.y + 0.15;
    this.bob += dt * 1.6;
    const plane = clamp(this.f / S.top, -0.3, 1);
    this.pos.y = approach(this.pos.y, baseY + (here.water ? Math.sin(this.bob) * 0.06 + plane * 0.15 : 0), dt * 3);
    this.pitch = approach(this.pitch, plane * 0.09 + (here.water ? Math.sin(this.bob * 0.7) * 0.02 : 0), dt * 0.6);
    this.roll = approach(this.roll, (on ? -I.steer : 0) * plane * 0.18 + (here.water ? Math.sin(this.bob * 0.9) * 0.025 : 0), dt * 0.8);
    // walls, piers, mangroves
    G.static.query(this.pos.x - this.radius, this.pos.z - this.radius, this.pos.x + this.radius, this.pos.z + this.radius, tmpBoxes);
    for (const b of tmpBoxes) {
      if (b.maxY <= this.pos.y || b.minY >= this.pos.y + 1.5) continue;
      const h = circleAABB(this.pos.x, this.pos.z, this.radius, b);
      if (!h) continue;
      this.pos.x += h.nx * h.depth; this.pos.z += h.nz * h.depth;
      if (Math.abs(this.f) > 8) { this.health -= Math.abs(this.f) * 4; SFX.crash(Math.abs(this.f), camDist(this.pos)); if (this.health <= 0) this.explode(); }
      this.f *= 0.3;
    }
  }
  // ------------------------------------------------------------------ surfing
  surfPhysics(dt, on) {
    const I = this.input;
    const w = waveAt(this.pos.x, this.pos.z);
    const shoreward = Math.cos(this.heading) > 0.35;   // facing +z (toward Coral Beach)
    if (this.riding) {
      if (!w || !on) { this.endRide(); }
      else {
        this.carve = approach(this.carve || 0, on ? I.steer : 0, dt * 3);
        this.heading -= this.carve * 1.3 * dt;
        this.heading = clamp(this.heading, -1.1, 1.1);
        this.f = approach(this.f, 9 + Math.abs(this.carve) * 2, dt * 4);
        this.score += dt * (10 + Math.abs(this.carve) * 15);
        if (on && G.input.pressed('Space') && !this.trickT) { this.trickT = 0.7; }
        if (this.trickT) {
          this.trickT = Math.max(0, this.trickT - dt);
          this.trickSpin = (1 - this.trickT / 0.7) * Math.PI * 2;
          if (this.trickT === 0) { this.trickSpin = 0; this.score += 120; UI.notify('Trick! <b>+120</b>', 1200); SFX.star(); }
        }
      }
    } else {
      this.paddling = on && (I.throttle > 0 || I.steer !== 0);
      this.f = approach(this.f, on ? I.throttle * 3 - I.brake * 1 : 0, dt * 2);
      if (on) this.heading -= I.steer * 1.5 * dt;
      if (w && shoreward && on && w.push > 0.6) {
        this.riding = true; this.score = 0; this.carve = 0; this.paddling = false;
        UI.notify('Riding the wave! <b>A/D</b> carve • <b>Space</b> trick', 2500);
      }
    }
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    if (this.riding && w) {
      // ride along the face of the wave: it carries you to the beach, carving moves you along it
      this.vx = fx * this.f; this.vz = WAVE.speed + (w.wave.z - 2.5 - this.pos.z) * 2;
    } else { this.vx = fx * this.f; this.vz = fz * this.f + (w ? w.push * 2.2 : 0); }
    const nx = this.pos.x + this.vx * dt, nz = this.pos.z + this.vz * dt;
    if (!isWater(nx, nz, 0)) {   // washed up on the sand
      if (this.riding) this.endRide();
      this.f = 0; this.vx = this.vz = 0;
    } else { this.pos.x = nx; this.pos.z = nz; }
    this.bob += dt * 2;
    this.pos.y = WATER_Y + 0.05 + (w ? w.h : 0) + Math.sin(this.bob) * 0.05;
    this.pitch = w ? w.slope * 0.5 : Math.sin(this.bob * 0.7) * 0.03;
    this.roll = (this.carve || 0) * 0.25;
    if (this.riding && Math.random() < dt * 25) FX.dustPuff(this.pos.x - fx, WATER_Y + 0.2, this.pos.z - fz, 1);
  }
  endRide() {
    if (!this.riding) return;
    this.riding = false; this.carve = 0; this.trickSpin = 0; this.trickT = 0;
    const pts = Math.round(this.score), cash = Math.round(pts / 4);
    if (pts > 5) { G.money += cash; SFX.cash(); G.surfBest = Math.max(G.surfBest || 0, pts); UI.notify(`Ride over: <b>${pts}</b> points • <b>+$${cash}</b>${pts >= G.surfBest ? ' • new best!' : ''}`, 3500); }
  }
  sync() {
    this.root.position.copy(this.pos);
    this.root.rotation.set(-this.pitch, this.heading, this.roll, 'YXZ');
    const d = this.driver;
    if (d && this.standing) {   // a paddling surfer lies on the board
      if (this.paddling && !this.riding) d.root.position.set(0, 0.2, -0.85); else d.root.position.set(...this.seatPos[0]);
    }
  }
  update(dt) {
    if (this.dead) {
      this.sinkT += dt;
      this.pos.y = Math.max(WATER_Y - 2.5, this.pos.y - dt * 0.3);
      if (this.sinkT < 20 && Math.random() < dt * 10) FX.smokePuff(this.pos.x, this.pos.y + 1, this.pos.z, 0.08, 0.5);
      this.sync(); return;
    }
    this.physics(dt);
    if (this.fan) this.fan.rotation.y += (this.driver ? 8 + this.input.throttle * 40 : 0) * dt;
    const sp = this.speed();
    if (!this.S.surf && !this.onLand && sp > 4 && Math.random() < dt * (sp * 1.2)) {
      const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
      FX.dustPuff(this.pos.x - fx * this.radius * 1.5 + rand(-0.5, 0.5), WATER_Y + 0.15, this.pos.z - fz * this.radius * 1.5, 2);
    }
    this.sync();
  }
}

// ------------------------------------------------------------------ waves rolling into Coral Beach
const WAVE = { z0: -775, z1: GL_BEACH.minZ - 1, speed: 6.5, x0: -250, x1: 250 };
const waves = [];
function waveAt(x, z) {
  if (x < WAVE.x0 || x > WAVE.x1) return null;
  for (const w of waves) {
    const d = w.z - z;               // the crest is ahead of (shoreward of) us
    if (d > -1.5 && d < 7) {
      const t = 1 - Math.abs(d - 2.5) / 4.5;
      return { push: clamp(t, 0, 1), h: clamp(t, 0, 1) * 0.9 * w.size, slope: d > 2.5 ? 0.25 : -0.15, wave: w };
    }
  }
  return null;
}
function updateWaves(dt) {
  for (const w of waves) {
    w.z += WAVE.speed * dt;
    if (w.z > WAVE.z1) { w.z = WAVE.z0; w.size = rand(0.7, 1.2); }
    const near = w.z > WAVE.z1 - 14;
    w.mesh.position.set(0, WATER_Y + 0.12 + w.size * 0.35, w.z);
    w.mesh.scale.set(1, 1, near ? 1.6 : 1);
    w.mesh.material.opacity = near ? 0.75 : 0.45;
  }
}

// ------------------------------------------------------------------ marinas, rentals, bars
function spotFree(s) {
  return !(G.boats || []).some((b) => !b.dead && Math.hypot(b.pos.x - s[0], b.pos.z - s[1]) < 4);
}
function freeSpot(mar) { return mar.spots.find(spotFree) || mar.spots[0]; }
function openMarina(mar) {
  const P = G.player;
  let items;
  if (mar.kind === 'bar') {
    items = () => [
      { name: 'Coconut water (+20 HP)', price: 6, kind: 'heal', value: 20 },
      { name: mar.key === 'gatorbar' ? 'Fried gator basket (+50 HP)' : 'Fish tacos (+50 HP)', price: 14, kind: 'heal', value: 50 },
      { name: mar.key === 'gatorbar' ? 'Swamp tour tip from the bartender' : 'Ask about the surf', price: 0, kind: 'custom', buy: () => {
        UI.notify(mar.key === 'gatorbar' ? 'Bartender: "Gators bask on the little islands. Don\'t walk up to one. And the airboats out back go anywhere."' : 'Bartender: "Rent a board at Swell, paddle out, face the beach and wait for a wave. Space does a trick if you\'re brave."', 7000);
        return false;
      } },
    ];
  } else {
    const keys = mar.kind === 'airboats' ? ['airboat'] : mar.kind === 'surf' ? ['surfboard', 'jetski'] : ['speedboat', 'jetski', 'airboat'];
    items = () => {
      const list = [];
      for (const k of keys) {
        const S = BOAT_MODELS[k];
        if (S.rent) list.push({ name: `Rent a ${S.name}`, note: 'yours until you leave it', price: S.rent, kind: 'custom', buy: () => giveBoat(mar, k, false) });
        if (mar.kind !== 'surf' || k === 'surfboard') list.push({ name: `Buy a ${S.name}`, note: 'kept at this marina', price: S.price, kind: 'custom', buy: () => giveBoat(mar, k, true) });
      }
      const mine = (G.boats || []).filter((b) => b.owned && !b.dead && !b.rescue && b.key !== 'surfboard');
      if (mine.length && mar.kind === 'boats') list.push({ name: 'Bring my boat here', note: `${mine[0].spec.name}`, price: 100, kind: 'custom', buy: () => {
        const b = mine[0]; if (b.driver) { UI.notify("You're on it."); return false; }
        const s = freeSpot(mar); b.pos.set(s[0], WATER_Y, s[1]); b.heading = s[2]; b.f = 0; b.vx = b.vz = 0; UI.notify(`Your ${b.spec.name} is at the dock.`); return true;
      } });
      return list;
    };
  }
  UI.openShop({ type: 'kiosk', kiosk: mar.kiosk, info: { title: mar.name.toUpperCase(), sub: mar.kind === 'bar' ? 'FOOD & DRINK' : 'MARINA', items, greet: [] } });
}
function giveBoat(mar, key, buy) {
  const s = freeSpot(mar);
  const b = new Boat(key, s[0], s[1], s[2], { owned: true });
  b.rented = !buy;
  UI.closeMenu();
  if (key === 'surfboard') {
    // surfboards go straight in the water with you on them
    G.player.enterVehicle(b, 0);
    UI.notify('<b>Surfing:</b> W paddle • A/D turn • face the beach as a wave reaches you to catch it • E to hop off', 8000);
  } else UI.notify(`Your <b>${b.spec.name}</b> is waiting at the dock.`, 4000);
  G.waypoint = [s[0], s[1]];
  if (buy) G.save && G.save();
  return true;
}

G.Boat = Boat;
export function enterBoat(b) {
  const P = G.player;
  if (!b.owned && !b.stolen) {
    b.stolen = true;
    if (b.key !== 'surfboard') { Wanted.crime('stealCar'); UI.notify(`You stole a <b>${b.spec.name}</b>.`); }
  }
  const d = b.driver;
  if (d && d !== P) d.exitVehicle();
  P.enterVehicle(b, 0);
  if (b.key === 'airboat') UI.notify('Airboats skim right over the swamp grass and little islands. Watch the mangroves.', 5000);
}

// ------------------------------------------------------------------ Marina Solana: yacht sales, customisation, berths
const YACHT_KEYS = ['cruiser', 'yacht', 'superyacht'];
const YACHT_NAMES = ['Sea Breeze', 'Salt & Gold', 'Ocean Whisper', 'La Gaviota', 'Sol Mate', 'Reel Therapy', 'Marea Alta', 'Blue Horizon', 'Knot Working', 'Aquaholic', 'Estrella del Mar', 'Second Wind'];
const YACHT_PAINT = [['Pearl white', 0xf4f4f0], ['Navy', 0x1d3557], ['Gunmetal', 0x2b2d31], ['Silver', 0xb8bec6], ['Champagne', 0xe9e2d0], ['Racing red', 0xa61e22], ['Teal', 0x1f7a74], ['Midnight black', 0x0d1117]];
const solMarina = () => ({ key: 'solmarina', name: 'Marina Solana', kind: 'yachts', kiosk: SOL_SPOTS.marinaKiosk, spots: SOL_SPOTS.yachtSpots });
const myYachts = () => (G.boats || []).filter((b) => b.owned && !b.dead && b.S.yacht);
function paintYacht(b, hex) {
  b.paint = hex;
  b.model.traverse((o) => { if (o.isMesh && o.material.name === 'Paint') { o.material = o.material.clone(); o.material.color.setHex(hex); } });
}
function spawnYacht(e, spot) {
  const b = new Boat(e.key, spot[0], spot[1], spot[2], { owned: true, color: e.paint });
  b.paint = e.paint; b.yName = e.name; b.up.engine = e.engine || 0; b.spec.name = `${e.name} (${b.S.name})`;
  return b;
}
function openYachts(mar) {
  const items = () => {
    const list = [], mine = myYachts();
    for (const k of YACHT_KEYS) {
      const S = BOAT_MODELS[k];
      list.push({ name: `Buy a ${S.name}`, note: `${Math.round(S.top * 3.6)} km/h • berth included`, price: S.price, kind: 'custom', buy: () => {
        const e = { key: k, name: pick(YACHT_NAMES), paint: S.colors[0], engine: 0 };
        const b = spawnYacht(e, freeSpot(mar)); UI.closeMenu();
        UI.notify(`The <b>${e.name}</b> is yours. She's tied up at berth ${mar.spots.indexOf(freeSpot(mar)) + 1} — swim or walk the pier and press <b>E</b>.`, 6000);
        G.waypoint = [b.pos.x, b.pos.z]; G.save && G.save(); return true;
      } });
      list.push({ name: `Charter a ${S.name} for the day`, note: 'yours until you leave the island (not saved)', price: Math.round(S.price / 150), kind: 'custom', buy: () => {
        const b = new Boat(k, ...freeSpot(mar)); b.owned = true; b.rented = true; UI.closeMenu(); UI.notify(`Your charter <b>${S.name}</b> is at the dock.`, 4000); G.waypoint = [b.pos.x, b.pos.z]; return true;
      } });
    }
    for (const b of mine.filter((y) => !y.rented)) {
      const nm = b.yName || b.S.name;
      list.push({ name: `${nm}: repaint hull`, note: YACHT_PAINT.find((c) => c[1] === b.paint)?.[0] || 'custom', price: 8000, kind: 'custom', buy: () => {
        const i = (YACHT_PAINT.findIndex((c) => c[1] === b.paint) + 1) % YACHT_PAINT.length; paintYacht(b, YACHT_PAINT[i][1]); UI.notify(`Hull painted <b>${YACHT_PAINT[i][0]}</b>.`); G.save && G.save(); return false;
      } });
      if ((b.up.engine || 0) < 3) list.push({ name: `${nm}: engine upgrade ${(b.up.engine || 0) + 1}/3`, note: '+8% top speed', price: Math.round(b.S.price * 0.08), kind: 'custom', buy: () => { b.up.engine = (b.up.engine || 0) + 1; UI.notify('Engines tuned.'); G.save && G.save(); return false; } });
      list.push({ name: `${nm}: rename`, note: 'new name on the transom', price: 500, kind: 'custom', buy: () => { b.yName = pick(YACHT_NAMES.filter((n) => n !== b.yName)); b.spec.name = `${b.yName} (${b.S.name})`; UI.notify(`She's now the <b>${b.yName}</b>.`); G.save && G.save(); return false; } });
      list.push({ name: `${nm}: bring to berth`, note: 'harbour crew fetch her', price: 500, kind: 'custom', buy: () => {
        if (b.driver) { UI.notify("You're aboard."); return false; }
        const s = freeSpot(mar); b.pos.set(s[0], WATER_Y, s[1]); b.heading = s[2]; b.f = 0; b.vx = b.vz = 0; UI.notify('She\'s at the dock.'); return true;
      } });
      list.push({ name: `${nm}: sell`, note: 'for 60% of the price', price: 0, kind: 'custom', buy: () => {
        if (b.driver) { UI.notify('Step off first.'); return false; }
        G.money += Math.round(b.S.price * 0.6 * (1 + (b.up.engine || 0) * 0.04)); SFX.cash(); b.dead = true; G.scene.remove(b.root); G.boats.splice(G.boats.indexOf(b), 1); UI.notify('Sold.'); G.save && G.save(); return true;
      } });
    }
    return list;
  };
  UI.openShop({ type: 'kiosk', kiosk: mar.kiosk, info: { title: 'MARINA SOLANA', sub: 'YACHT SALES • CHARTERS • REFITS', items, greet: ['Welcome aboard!', 'Looking to get out on the water?'] } });
}
let yachtLoad = null;
(G.saveExtras || (G.saveExtras = [])).push({ key: 'yachts',
  get: () => myYachts().filter((b) => !b.rented).map((b) => ({ key: b.key, name: b.yName, paint: b.paint, engine: b.up.engine || 0 })),
  set: (v) => { yachtLoad = v; } });

export function initBoats() {
  G.boats = G.boats || [];
  { const mar = solMarina(); G.kiosks = G.kiosks || []; G.kiosks.push({ x: mar.kiosk[0], z: mar.kiosk[1], r: 3, label: 'Yachts at Marina Solana', open: () => openYachts(mar) });
    new Boat('yacht', mar.spots[3][0], mar.spots[3][1], mar.spots[3][2], { color: 0x1d3557 }); }
  for (const mar of MARINAS) {
    (G.kiosks || (G.kiosks = [])).push({ x: mar.kiosk[0], z: mar.kiosk[1], r: 2.6,
      label: mar.kind === 'bar' ? `Order at ${mar.name}` : mar.kind === 'surf' ? 'Rent a surfboard / jet ski' : `Boats at ${mar.name}`, open: () => openMarina(mar) });
    if (mar.spots) {   // a couple of boats tied up (not yours: taking them is theft)
      const kinds = mar.kind === 'airboats' ? ['airboat', 'airboat'] : mar.kind === 'surf' ? ['jetski'] : ['speedboat', 'jetski'];
      kinds.forEach((k, i) => { const s = mar.spots[i + 1] || mar.spots[i]; new Boat(k, s[0], s[1], s[2]); });
    }
  }
  // airboats parked out on the swamp, and boats moored around the bays
  new Boat('airboat', -120, -400, 0.4); new Boat('airboat', 150, -560, -2.2);
  new Boat('speedboat', 260, -60, 0.3); new Boat('speedboat', -200, 210, 2.6); new Boat('jetski', 200, -700, 1.2);
  // waves
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(WAVE.x1 - WAVE.x0, 2.2), mat.clone());
    m.rotation.x = -Math.PI / 2; G.scene.add(m);
    waves.push({ z: WAVE.z0 + i * (WAVE.z1 - WAVE.z0) / 6, size: rand(0.7, 1.2), mesh: m });
  }
  updateWaves(0);
}

export function updateBoats(dt) {
  updateWaves(dt);
  if (yachtLoad && G.scene) { const mar = solMarina(); for (const e of yachtLoad) if (BOAT_MODELS[e.key]) spawnYacht(e, freeSpot(mar)); yachtLoad = null; }
  for (const b of G.boats) b.update(dt);
}
