// Parque Nacional Salto Grande (Gran Solana's west arm): 17 more species, each with its own behaviour.
// Grazers (deer, elk, rabbits, turkeys) feed in herds and run from danger. Predators (panthers, coyotes,
// foxes) get hungry, stalk prey and kill it. Bears forage and defend themselves. Crocodiles bask, swim and
// ambush anything drinking at the shore. Turtles bask and slip into the water. Otters play in the river.
// Herons and spoonbills wade in the shallows. Eagles circle the mesa and dive for fish. Vultures circle and
// come down to carcasses. Raccoons and armadillos come out at night. They live in G.animals with the
// Everglades animals, so bullets, cars, gunshots and the park visitors' photos all work with them.
import * as THREE from 'three';
import { G, rand, randi, pick, clamp, approach, turnToward } from './game.js';
import { A } from './assets.js';
import { groundY, isWater, WATER_Y } from './world.js';
import { PARK, MESA, LAKES, CAVE, CAVE_IN } from './metro.js';
import { gameClock } from './weather.js';
import { SFX } from './audio.js';
import { UI } from './ui.js';
import { FX } from './effects.js';

const camDist = (p) => G.camera.position.distanceTo(p);
const isNight = () => { const h = gameClock().h; return h < 6 || h >= 20; };
const inPark = (x, z) => x > PARK.minX + 8 && x < PARK.maxX - 8 && z > PARK.minZ + 8 && z < PARK.maxZ - 8 &&
  !(x > CAVE.minX - 4 && x < CAVE.maxX + 4 && z > CAVE.minZ - 4 && z < CAVE_IN.maxZ + 4);
const wet = (x, z) => isWater(x, z, 0);
const landOK = (x, z) => inPark(x, z) && !wet(x, z);

// ---------------------------------------------------------------- models (built once per species, cloned)
const MATS = {};
const mat = (c, r = 0.9) => MATS[c + ':' + r] || (MATS[c + ':' + r] = new THREE.MeshStandardMaterial({ color: c, roughness: r }));
function part(g, name, x, y, z) { const p = new THREE.Group(); p.name = name; p.position.set(x, y, z); g.add(p); return p; }
function mesh(parent, geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; }
function quad(o) {
  const g = new THREE.Group(), body = mat(o.color), dark = mat(o.dark ?? 0x1a1612);
  const L = o.len, H = o.h, BH = o.bh, BW = o.bw ?? BH;
  const b = part(g, 'Body', 0, H + BH / 2, 0);
  const cap = new THREE.CapsuleGeometry(BH / 2, Math.max(0.01, L - BH), 4, 10).rotateX(Math.PI / 2);
  mesh(b, cap, body).scale.set(BW / BH, 1, 1);
  if (o.shell) { const s = mesh(b, new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(o.shell)); s.scale.set(BW * 0.62, BH * 0.9, L * 0.55); s.position.y = -BH * 0.1; }
  if (o.belly) { const s = mesh(b, cap, mat(o.belly)); s.scale.set(BW / BH * 0.8, 0.8, 0.85); s.position.y = -BH * 0.12; }
  const head = part(g, 'Head', 0, H + BH * (o.headUp ?? 0.85), L / 2);
  const hs = o.head ?? BH * 0.7;
  mesh(head, new THREE.SphereGeometry(hs / 2, 10, 8), body, 0, 0, hs * 0.2).scale.set(1, 0.9, 1.15);
  if (o.snout) mesh(head, new THREE.BoxGeometry(hs * 0.42, hs * 0.38, o.snout), o.snoutC ? mat(o.snoutC) : body, 0, -hs * 0.12, hs * 0.45 + o.snout / 2);
  if (o.ears) for (const s of [-1, 1]) { const e = mesh(head, new THREE.ConeGeometry(hs * 0.16, o.ears, 5), o.earC ? mat(o.earC) : body, s * hs * 0.28, hs * 0.4 + o.ears / 2, 0); e.rotation.z = -s * 0.25; }
  if (o.mask) mesh(head, new THREE.BoxGeometry(hs * 1.02, hs * 0.22, hs * 0.5), dark, 0, hs * 0.06, hs * 0.3);
  mesh(head, new THREE.SphereGeometry(hs * 0.07, 5, 4), mat(0x050505, 0.2), hs * 0.25, hs * 0.12, hs * 0.55);
  mesh(head, new THREE.SphereGeometry(hs * 0.07, 5, 4), mat(0x050505, 0.2), -hs * 0.25, hs * 0.12, hs * 0.55);
  for (const [n, sx, sz] of [['LegFL', 1, 1], ['LegFR', -1, 1], ['LegBL', 1, -1], ['LegBR', -1, -1]]) {
    const leg = part(g, n, sx * BW * 0.32, H + BH * 0.15, sz * L * 0.33);
    const lh = H + BH * 0.15, lr = o.legR ?? Math.max(0.03, BH * 0.14);
    mesh(leg, new THREE.CylinderGeometry(lr, lr * 0.8, lh, 6), o.legC ? mat(o.legC) : body, 0, -lh / 2, 0);
  }
  if (o.tail) {
    const t = part(g, 'Tail', 0, H + BH * 0.6, -L / 2);
    const tr = o.tailR ?? BH * 0.12;
    const tm = mesh(t, new THREE.CylinderGeometry(tr, tr * (o.tailTip ?? 0.4), o.tail, 6).rotateX(Math.PI / 2), o.tailC ? mat(o.tailC) : body, 0, 0, -o.tail / 2);
    t.rotation.x = o.tailLift ?? 0.3;
    if (o.rings) for (let k = 1; k < 4; k++) mesh(t, new THREE.CylinderGeometry(tr * 1.05, tr * 1.05, o.tail * 0.1, 6).rotateX(Math.PI / 2), dark, 0, 0, -o.tail * k / 4);
    tm.userData.tail = true;
  }
  if (o.hump) mesh(b, new THREE.SphereGeometry(BH * 0.45, 8, 6), body, 0, BH * 0.35, L * 0.25);
  return g;
}
function recolor(src, fn) {
  const m = src.clone(true);
  m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); fn(o.material, o); } });
  return m;
}
const MODELS = {};
const BUILD = {
  elk: () => recolor(A.deer, (m) => m.color.multiply(new THREE.Color(0x9a7a5a))),
  bear: () => quad({ len: 1.9, h: 0.5, bh: 0.95, bw: 1.0, color: 0x231a14, head: 0.62, snout: 0.25, snoutC: 0x5a4636, ears: 0.14, tail: 0.12, legR: 0.13, hump: true }),
  panther: () => quad({ len: 1.5, h: 0.48, bh: 0.42, bw: 0.4, color: 0xb18a5c, belly: 0xe0cba8, head: 0.32, snout: 0.1, ears: 0.09, tail: 0.85, tailR: 0.05, tailTip: 0.8, tailLift: -0.4, legR: 0.06 }),
  coyote: () => quad({ len: 0.95, h: 0.42, bh: 0.34, color: 0x8a7458, belly: 0xc9b89a, head: 0.27, snout: 0.16, ears: 0.12, tail: 0.38, tailR: 0.07, tailLift: -0.6, legR: 0.04 }),
  fox: () => quad({ len: 0.72, h: 0.28, bh: 0.26, color: 0xc4581f, belly: 0xf2ebe0, head: 0.22, snout: 0.12, snoutC: 0xf2ebe0, ears: 0.1, earC: 0x1a1612, tail: 0.42, tailR: 0.09, tailTip: 0.3, tailLift: -0.2, legC: 0x1a1612, legR: 0.03 }),
  rabbit: () => quad({ len: 0.34, h: 0.08, bh: 0.22, bw: 0.2, color: 0x8d7b68, belly: 0xd9cdbd, head: 0.15, ears: 0.15, tail: 0.05, tailR: 0.05, tailC: 0xf4f0e8, headUp: 1.1, legR: 0.03 }),
  raccoon: () => quad({ len: 0.6, h: 0.18, bh: 0.3, color: 0x6c6a66, head: 0.22, snout: 0.07, snoutC: 0xd8d4cc, ears: 0.06, mask: true, tail: 0.32, tailR: 0.06, rings: true, tailLift: 0.1, legR: 0.03, legC: 0x2a2826 }),
  armadillo: () => quad({ len: 0.55, h: 0.08, bh: 0.24, bw: 0.3, color: 0x9e8f80, shell: 0x8a7c6c, head: 0.13, snout: 0.12, ears: 0.05, tail: 0.3, tailR: 0.05, tailTip: 0.2, tailLift: -0.15, legR: 0.03 }),
  turtle: () => quad({ len: 0.45, h: 0.05, bh: 0.12, bw: 0.4, color: 0x5a6a3a, shell: 0x3f4a26, head: 0.1, tail: 0.06, tailR: 0.03, headUp: 0.4, legR: 0.04 }),
  otter: () => quad({ len: 0.95, h: 0.12, bh: 0.2, color: 0x4a3626, belly: 0x8a6e52, head: 0.16, snout: 0.05, ears: 0.03, tail: 0.4, tailR: 0.07, tailTip: 0.2, tailLift: -0.1, legR: 0.03 }),
  croc: () => recolor(A.gator, (m) => m.color.lerp(new THREE.Color(0x6e6a4a), 0.55)),
  turkey: () => recolor(A.bird, (m) => { if (m.name === 'Feather') m.color.set(0x3a2a1e); if (m.name === 'BirdLeg') m.color.set(0xb4473a); }),
  heron: () => recolor(A.bird, (m) => { if (m.name === 'Feather') m.color.set(0x7d8ea6); if (m.name === 'BirdLeg') m.color.set(0x3a3a2a); }),
  spoonbill: () => recolor(A.bird, (m) => { if (m.name === 'Feather') m.color.set(0xe48aa3); if (m.name === 'BirdLeg') m.color.set(0x8a2f3a); }),
  eagle: () => recolor(A.bird, (m) => { if (m.name === 'Feather') m.color.set(0x3b2a1a); if (m.name === 'BirdLeg') m.color.set(0xe8b33a); }),
  vulture: () => recolor(A.bird, (m) => { if (m.name === 'Feather') m.color.set(0x1d1b1a); if (m.name === 'BirdLeg') m.color.set(0x9a8f86); }),
};
const model = (k) => (MODELS[k] || (MODELS[k] = (BUILD[k] || (() => A.deer))())).clone(true);

// ---------------------------------------------------------------- species
// cat: ground | aqua | wader | soar. diet: graze | hunt | forage | fish | scavenge
const SP = {
  deer:      { name: 'white-tailed deer', cat: 'ground', diet: 'graze', base: 'deer', hp: 60, walk: 1.3, run: 9.5, scare: 22, group: [3, 5], n: 4, home: 'forest', drinks: true, r: 0.45, y: 0.95 },
  elk:       { name: 'elk', cat: 'ground', diet: 'graze', base: 'elk', scale: 1.35, hp: 140, walk: 1.2, run: 8.5, scare: 28, group: [4, 6], n: 2, home: 'meadow', drinks: true, r: 0.6, y: 1.3 },
  bear:      { name: 'black bear', cat: 'ground', diet: 'forage', hp: 260, walk: 1.1, run: 8, scare: 0, group: [1, 1], n: 3, home: 'forest', r: 0.6, y: 0.9, defend: 6 },
  panther:   { name: 'Florida panther', cat: 'ground', diet: 'hunt', prey: ['deer', 'rabbit', 'turkey', 'armadillo', 'raccoon'], hp: 120, walk: 1.4, run: 13, scare: 30, group: [1, 1], n: 2, home: 'mesa', nocturnal: 0.5, r: 0.4, y: 0.6 },
  coyote:    { name: 'coyote', cat: 'ground', diet: 'hunt', prey: ['rabbit', 'turkey', 'armadillo'], hp: 50, walk: 1.5, run: 11, scare: 16, group: [2, 3], n: 2, home: 'meadow', nocturnal: 0.6, r: 0.3, y: 0.5, howl: true },
  fox:       { name: 'red fox', cat: 'ground', diet: 'hunt', prey: ['rabbit'], hp: 30, walk: 1.4, run: 10, scare: 15, group: [1, 1], n: 3, home: 'forest', nocturnal: 0.4, r: 0.25, y: 0.35 },
  rabbit:    { name: 'marsh rabbit', cat: 'ground', diet: 'graze', hp: 10, walk: 0.8, run: 8, scare: 10, group: [2, 4], n: 4, home: 'meadow', hop: true, r: 0.18, y: 0.2 },
  turkey:    { name: 'wild turkey', cat: 'ground', diet: 'graze', base: 'turkey', scale: 1.05, hp: 20, walk: 0.9, run: 6.5, scare: 14, group: [4, 7], n: 2, home: 'forest', bird: true, r: 0.3, y: 0.7 },
  raccoon:   { name: 'raccoon', cat: 'ground', diet: 'forage', hp: 20, walk: 0.9, run: 5.5, scare: 9, group: [1, 2], n: 3, home: 'visitor', nocturnal: 1, r: 0.22, y: 0.3 },
  armadillo: { name: 'armadillo', cat: 'ground', diet: 'forage', hp: 25, walk: 0.6, run: 4.5, scare: 7, group: [1, 1], n: 4, home: 'forest', nocturnal: 0.8, jump: true, r: 0.2, y: 0.2 },
  croc:      { name: 'American crocodile', cat: 'aqua', diet: 'hunt', prey: ['deer', 'elk', 'raccoon', 'turkey'], base: 'croc', scale: 1.5, hp: 220, walk: 1, run: 4, scare: 0, group: [1, 1], n: 4, home: 'lake', r: 0.6, y: 0.25, ambush: 6 },
  turtle:    { name: 'Florida softshell turtle', cat: 'aqua', diet: 'graze', hp: 15, walk: 0.35, run: 1.2, scare: 9, group: [2, 4], n: 3, home: 'lake', r: 0.25, y: 0.1, bask: true },
  otter:     { name: 'river otter', cat: 'aqua', diet: 'fish', hp: 25, walk: 1.2, run: 4, scare: 10, group: [2, 3], n: 2, home: 'lake', r: 0.22, y: 0.15, play: true },
  heron:     { name: 'great blue heron', cat: 'wader', diet: 'fish', base: 'heron', scale: 1.25, hp: 15, scare: 15, group: [1, 2], n: 4, home: 'lake', r: 0.25, y: 0.95 },
  spoonbill: { name: 'roseate spoonbill', cat: 'wader', diet: 'fish', base: 'spoonbill', scale: 0.95, hp: 12, scare: 13, group: [3, 5], n: 2, home: 'lake', r: 0.25, y: 0.9 },
  eagle:     { name: 'bald eagle', cat: 'soar', diet: 'fish', base: 'eagle', scale: 1.4, hp: 30, group: [1, 1], n: 2, home: 'mesa', alt: 45, circle: 40, r: 0.5, y: 0.5 },
  vulture:   { name: 'turkey vulture', cat: 'soar', diet: 'scavenge', base: 'vulture', scale: 1.2, hp: 25, group: [3, 4], n: 1, home: 'mesa', alt: 60, circle: 70, r: 0.45, y: 0.5 },
};

// habitat points
function landPt(cx, cz, r, tries = 40) {
  for (let i = 0; i < tries; i++) { const a = rand(0, 6.28), d = rand(0, r), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (landOK(x, z)) return [x, z]; }
  return null;
}
function shorePt(lake, inWater = false) {
  for (let i = 0; i < 40; i++) {
    const a = rand(0, 6.28), d = lake.r + (inWater ? rand(-10, -2) : rand(1, 7)), x = lake.x + Math.cos(a) * d, z = lake.z + Math.sin(a) * d;
    if (inPark(x, z) && wet(x, z) === inWater) return [x, z];
  }
  return [lake.x, lake.z];
}
const HOMES = {
  forest: () => landPt(-760 + rand(-80, 80), 880 + rand(-60, 300), 60),
  meadow: () => landPt(-700, 1000, 55),
  mesa: () => landPt(MESA.x, MESA.z, MESA.r1 + 10),
  visitor: () => landPt(-655, 812, 35),
  lake: () => { const l = pick(LAKES); return shorePt(l); },
};
const nearestLake = (x, z) => LAKES.reduce((b, l) => (Math.hypot(l.x - x, l.z - z) - l.r < Math.hypot(b.x - x, b.z - z) - b.r ? l : b), LAKES[0]);

// ---------------------------------------------------------------- the animal
class Critter {
  constructor(key, x, z, homeR = 35) {
    const S = SP[key];
    this.key = key; this.S = S; this.kind = key; this.species = S.name; this.zone = 'park'; this.isAnimal = true;
    this.pos = new THREE.Vector3(x, 0, z); this.home = [x, z]; this.homeR = homeR;
    this.heading = rand(0, 6.28); this.state = 'idle'; this.timer = rand(1, 6); this.phase = rand(0, 6);
    this.health = S.hp; this.dead = false; this.deadT = 0; this.hunger = rand(0, 0.7); this.alt = 0; this.vy = 0;
    this.root = model(S.base || key);
    if (S.scale) this.root.scale.setScalar(S.scale);
    this.parts = {};
    this.root.traverse((o) => { if (o.name && !this.parts[o.name]) this.parts[o.name] = o; if (o.isMesh) o.castShadow = true; });
    this.hit = [[0, S.y, 0, S.r * (S.scale || 1)], [0, S.y, S.r * 1.6, S.r * 0.7]];
    G.scene.add(this.root);
    if (S.cat === 'soar') { this.state = 'soar'; this.pos.y = groundY(x, z, 50) + S.alt; this.orbitA = rand(0, 6.28); }
    else this.place();
  }
  place(sub = 0) {
    const w = wet(this.pos.x, this.pos.z);
    const gy = groundY(this.pos.x, this.pos.z, this.pos.y + 1.5);
    this.pos.y = w ? WATER_Y - sub : gy;
  }
  takeDamage(n, src) {
    if (this.dead) return;
    this.health -= n;
    FX.bloodBurst(this.pos.x, this.pos.y + this.S.y, this.pos.z, 5);
    if (this.health <= 0) { this.die(src === G.player); return; }
    if (this.S.defend || this.S.ambush) { if (src === G.player) { this.state = 'charge'; this.timer = 8; } }
    else this.flee(src ? src.pos : G.player.pos);
  }
  die(byPlayer) {
    this.dead = true; this.state = 'dead'; this.deadT = 0;
    if (byPlayer && G.stats) G.stats.animals = (G.stats.animals || 0) + 1;
    if (this.S.cat === 'soar' || this.S.cat === 'wader' || this.S.bird) this.pos.y = Math.max(WATER_Y, groundY(this.pos.x, this.pos.z, this.pos.y));
  }
  flee(from) {
    if (this.dead || this.state === 'charge') return;
    if (this.S.cat === 'wader' || (this.S.bird && Math.random() < 0.5)) { this.takeOff(from); return; }
    if (this.S.cat === 'soar') return;
    if (this.S.jump && this.state !== 'flee') this.vy = 4;   // armadillos leap straight up when startled
    this.state = 'flee'; this.timer = rand(4, 6);
    this.heading = Math.atan2(this.pos.x - from.x, this.pos.z - from.z) + rand(-0.4, 0.4);
  }
  takeOff(from) {
    if (this.state === 'fly') return;
    this.state = 'fly'; this.timer = rand(6, 11); this.vy = 4;
    this.heading = Math.atan2(this.pos.x - from.x, this.pos.z - from.z) + rand(-0.6, 0.6);
  }
  step(sp, dt, avoidWater = true) {
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const nx = this.pos.x + fx * sp * dt, nz = this.pos.z + fz * sp * dt;
    if (avoidWater && (wet(nx + fx * 1.5, nz + fz * 1.5) || !inPark(nx, nz))) { this.heading += Math.PI * (0.5 + Math.random() * 0.5); return false; }
    if (!avoidWater && !inPark(nx, nz)) { this.heading += Math.PI * 0.7; return false; }
    // don't walk through rocks and buildings
    if (sp > 0 && groundY(nx, nz, this.pos.y + 1.5) > this.pos.y + 1.2 && !wet(nx, nz)) { this.heading += rand(1, 2.5); return false; }
    this.pos.x = nx; this.pos.z = nz;
    return true;
  }
  towards(x, z, dt, rate = 3) { this.heading = turnToward(this.heading, Math.atan2(x - this.pos.x, z - this.pos.z), dt * rate); }
  threat() {
    // the player, a vehicle, or (for prey) a hunting predator nearby
    const P = G.player, pp = P.vehicle ? P.vehicle.pos : P.pos;
    let best = null, bd = this.S.scare || 0;
    const dp = Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z);
    if (!P.dead && dp < bd * (P.vehicle ? 1.6 : 1) && Math.abs(pp.y - this.pos.y) < 6) { best = pp; bd = dp; }
    for (const a of park) {
      if (a.dead || a === this || !a.S.prey || !a.S.prey.includes(this.key)) continue;
      if (a.state !== 'stalk' && a.state !== 'chase') continue;
      const d = Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z);
      if (d < (a.state === 'chase' ? 30 : 12) && d < bd + 10) { best = a.pos; bd = d; }
    }
    return best;
  }
  update(dt) {
    const P = G.player, pp = P.vehicle ? P.vehicle.pos : P.pos;
    const dx = pp.x - this.pos.x, dz = pp.z - this.pos.z, d = Math.hypot(dx, dz);
    if (this.dead) {
      this.deadT += dt;
      // after a while the carcass is gone and a new animal wanders in from home
      if (this.deadT > 360 && d > 120) { this.dead = false; this.health = this.S.hp; this.pos.set(this.home[0], 0, this.home[1]); this.state = this.S.cat === 'soar' ? 'soar' : 'idle'; if (this.state === 'soar') this.pos.y = groundY(this.home[0], this.home[1], 60) + this.S.alt; else this.place(); this.root.rotation.set(0, 0, 0); }
      else { this.root.position.copy(this.pos); this.root.rotation.set(0, this.heading, Math.PI * 0.5); this.root.position.y += this.S.r * 0.6; }
      return;
    }
    if (d < 2.4 && P.vehicle && P.vehicle.speed() > 6 && Math.abs(pp.y - this.pos.y) < 2 && this.S.cat !== 'soar') { this.takeDamage(999, P); SFX.punch(camDist(this.pos)); return; }
    this.phase += dt;
    let sp = 0;
    switch (this.S.cat) {
      case 'ground': sp = this.ground(dt, P, d, dx, dz); break;
      case 'aqua': sp = this.aqua(dt, P, d, dx, dz); break;
      case 'wader': sp = this.wader(dt, P, d); break;
      case 'soar': sp = this.soar(dt); break;
    }
    this.animate(dt, sp);
  }
  // ------------------------------------------------ land animals
  ground(dt, P, d, dx, dz) {
    const S = this.S, onFoot = !P.vehicle && !P.dead;
    let sp = 0;
    this.hunger = Math.min(2, this.hunger + dt / 300);
    // sleepers: nocturnal animals bed down by day, everyone else mostly by night
    const sleepy = S.nocturnal ? (!isNight() && Math.random() < S.nocturnal) : (isNight() && S.diet === 'graze');
    // bears: defend themselves
    if (S.defend && onFoot && d < S.defend && this.state !== 'charge' && this.state !== 'flee') {
      this.state = 'charge'; this.timer = 5;
      if (G.time - (G.bearWarn || -99) > 25) { G.bearWarn = G.time; UI.notify('<b>Bear!</b> Back away slowly — don\'t run at it.', 3500); }
      if (camDist(this.pos) < 60) SFX.tone(85, 0.7, 0.35, 'sawtooth');
    }
    if (S.diet === 'hunt' && onFoot && d < 3.5 && this.state !== 'flee') { this.state = 'charge'; this.timer = 4; }   // cornered predators strike
    if (this.state === 'charge') {
      this.towards(P.pos.x, P.pos.z, dt, 5); sp = S.run * 0.85; this.timer -= dt;
      this.biteT = Math.max(0, (this.biteT || 0) - dt);
      if (d < 1.6 && this.biteT <= 0 && onFoot) {
        this.biteT = 1.5; const dmg = S.defend ? 20 : S.diet === 'hunt' ? 12 : 6;
        P.takeDamage(dmg, null, 'bite'); if (P.knock) P.knock(dx / (d || 1) * 4, 2.5, dz / (d || 1) * 4);
        FX.bloodBurst(P.pos.x, P.pos.y + 0.8, P.pos.z, 8); SFX.punch(camDist(this.pos));
        if (Math.random() < 0.7) { this.state = 'flee'; this.timer = 4; this.heading = Math.atan2(-dx, -dz); }
      }
      if (this.timer <= 0 || d > 22 || !onFoot) { this.state = 'idle'; this.timer = rand(3, 6); this.heading = Math.atan2(-dx, -dz); }
      this.step(sp, dt);
      return sp;
    }
    // prey and shy animals run from danger
    const t = (this.state !== 'stalk' && this.state !== 'chase' && this.state !== 'eat') ? this.threat() : null;
    if (t && S.scare) this.flee(t);
    switch (this.state) {
      case 'flee': {
        this.timer -= dt; sp = S.run;
        if (!this.step(sp, dt)) this.heading += rand(-0.6, 0.6);
        if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(2, 5); }
        break;
      }
      case 'fly': return this.flyAway(dt);
      case 'stalk': case 'chase': {
        const q = this.target;
        if (!q || q.dead && this.state === 'stalk') { this.state = 'idle'; this.timer = 3; break; }
        const qd = Math.hypot(q.pos.x - this.pos.x, q.pos.z - this.pos.z);
        this.towards(q.pos.x, q.pos.z, dt, this.state === 'chase' ? 5 : 2.5);
        if (this.state === 'stalk') { sp = S.walk * 0.7; if (qd < 18) { this.state = 'chase'; this.timer = 9; } }
        else {
          sp = S.run; this.timer -= dt;
          if (qd < 1.3 + q.S.r) {   // the kill
            if (!q.dead) q.die(false);
            this.state = 'eat'; this.timer = rand(25, 45); this.hunger = 0;
            if (camDist(this.pos) < 70) SFX.punch(camDist(this.pos));
          } else if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(10, 20); this.hunger *= 0.7; }   // it got away
        }
        this.step(sp, dt);
        break;
      }
      case 'eat': {
        this.timer -= dt; if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(5, 10); }
        break;
      }
      case 'drink': {
        const [lx, lz] = this.drinkAt;
        if (Math.hypot(lx - this.pos.x, lz - this.pos.z) > 1.5) { this.towards(lx, lz, dt); sp = S.walk; this.step(sp, dt, false); if (wet(this.pos.x, this.pos.z)) this.timer = Math.min(this.timer, 0.5); }
        this.timer -= dt; if (this.timer <= 0) { this.state = 'idle'; this.timer = 4; this.heading += Math.PI; }
        break;
      }
      case 'sleep': {
        if (!sleepy) { this.state = 'idle'; this.timer = 2; }
        break;
      }
      case 'walk': {
        this.timer -= dt; sp = S.walk;
        if (S.hop) sp = Math.sin(this.phase * 9) > 0 ? S.walk * 2.2 : 0;
        this.step(sp, dt);
        this.flock(dt);
        if (Math.hypot(this.pos.x - this.home[0], this.pos.z - this.home[1]) > this.homeR) this.towards(this.home[0], this.home[1], dt, 2);
        if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(3, 9); }
        break;
      }
      default: {   // idle: graze / forage, then decide
        this.timer -= dt;
        if (this.timer > 0) break;
        if (sleepy) { this.state = 'sleep'; break; }
        if (S.diet === 'hunt' && this.hunger > 1) {
          const q = park.filter((a) => !a.dead && S.prey.includes(a.key) && Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z) < 70)
            .sort((a, b) => Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z) - Math.hypot(b.pos.x - this.pos.x, b.pos.z - this.pos.z))[0];
          if (q) { this.state = 'stalk'; this.target = q; break; }
        }
        if (S.drinks && Math.random() < 0.15) { const l = nearestLake(this.pos.x, this.pos.z); this.drinkAt = shorePt(l); this.drinkAt = [l.x + (this.drinkAt[0] - l.x) * (l.r + 0.5) / Math.hypot(this.drinkAt[0] - l.x, this.drinkAt[1] - l.z), l.z + (this.drinkAt[1] - l.z) * (l.r + 0.5) / Math.hypot(this.drinkAt[0] - l.x, this.drinkAt[1] - l.z)]; this.state = 'drink'; this.timer = 40; break; }
        if (S.howl && isNight() && Math.random() < 0.3 && camDist(this.pos) < 200) { SFX.tone(420, 1.4, 0.12, 'sine'); setTimeout(() => SFX.tone(560, 1.1, 0.1, 'sine'), 400); }
        this.state = 'walk'; this.timer = rand(3, 9); this.heading += rand(-1.3, 1.3);
      }
    }
    if (this.vy || this.alt) { this.vy -= 18 * dt; this.alt = Math.max(0, this.alt + this.vy * dt); if (this.alt === 0) this.vy = 0; }
    this.place();
    this.pos.y += this.alt;
    return sp;
  }
  // herd animals keep near the others of their group
  flock(dt) {
    if (!this.herd || this.herd.length < 2) return;
    let cx = 0, cz = 0, n = 0;
    for (const a of this.herd) if (!a.dead && a !== this) { cx += a.pos.x; cz += a.pos.z; n++; }
    if (!n) return;
    cx /= n; cz /= n;
    if (Math.hypot(cx - this.pos.x, cz - this.pos.z) > 9) this.towards(cx, cz, dt, 1.5);
  }
  // ------------------------------------------------ crocodiles, turtles, otters
  aqua(dt, P, d, dx, dz) {
    const S = this.S, onFoot = !P.vehicle && !P.dead;
    const lake = this.lake || (this.lake = nearestLake(this.home[0], this.home[1]));
    const inW = wet(this.pos.x, this.pos.z);
    let sp = 0;
    if (S.ambush) {
      // a crocodile lies still near the edge; anything that comes to drink within reach gets lunged at
      if (this.state !== 'charge' && this.state !== 'eat') {
        if (onFoot && d < S.ambush) { this.state = 'charge'; this.timer = 3; if (G.time - (G.crocWarn || -99) > 20) { G.crocWarn = G.time; UI.notify('<b>Crocodile!</b> Get away from the water!', 2500); } }
        else {
          const q = park.find((a) => !a.dead && S.prey.includes(a.key) && Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z) < S.ambush + 2);
          if (q) { this.state = 'lunge'; this.target = q; this.timer = 2.5; }
        }
      }
      if (this.state === 'charge') {
        this.towards(P.pos.x, P.pos.z, dt, 4); sp = inW ? 3.5 : 5; this.timer -= dt;
        this.biteT = Math.max(0, (this.biteT || 0) - dt);
        if (d < 1.9 && this.biteT <= 0 && onFoot) { this.biteT = 1.4; P.takeDamage(30, null, 'bite'); if (P.knock) P.knock(dx / (d || 1) * 3, 2, dz / (d || 1) * 3); FX.bloodBurst(P.pos.x, P.pos.y + 0.5, P.pos.z, 10); SFX.punch(camDist(this.pos)); this.jaw = 0.35; }
        if (this.timer <= 0 || d > 14 || !onFoot) { this.state = 'swim'; this.timer = rand(5, 10); this.towards(lake.x, lake.z, 1, 99); }
        this.step(sp, dt, false); this.place(inW ? 0.24 : 0); return sp;
      }
      if (this.state === 'lunge') {
        const q = this.target; this.timer -= dt;
        if (!q || q.dead) { this.state = 'swim'; this.timer = 5; }
        else {
          this.towards(q.pos.x, q.pos.z, dt, 6); sp = 6; this.step(sp, dt, false);
          if (Math.hypot(q.pos.x - this.pos.x, q.pos.z - this.pos.z) < 1.6 + q.S.r) { q.die(false); this.state = 'eat'; this.timer = 40; this.jaw = 0.4; if (camDist(this.pos) < 80) SFX.splash(camDist(this.pos)); }
          else if (this.timer <= 0) { this.state = 'swim'; this.timer = 6; }
        }
        this.place(0.24); return sp;
      }
    }
    // turtles and otters slip into the water when something comes close
    if (S.scare && this.state !== 'dive') { const t = this.threat(); if (t) { this.state = 'dive'; this.timer = rand(12, 25); this.heading = Math.atan2(lake.x - this.pos.x, lake.z - this.pos.z); } }
    switch (this.state) {
      case 'dive': {
        this.timer -= dt;
        if (!inW) { sp = S.run; this.step(sp, dt, false); }
        else if (this.timer > 3) { sp = S.walk; this.step(sp, dt, false); if (!wet(this.pos.x + Math.sin(this.heading) * 2, this.pos.z + Math.cos(this.heading) * 2)) this.heading += 2; }
        if (this.timer <= 0) { this.state = 'swim'; this.timer = rand(5, 10); }
        this.place(inW ? (S.bask ? 0.9 : 0.5) : 0);
        return sp;
      }
      case 'eat': this.timer -= dt; if (this.timer <= 0) { this.state = 'swim'; this.timer = 6; } this.place(inW ? 0.24 : 0); return 0;
      case 'bask': {
        // lie on the bank in the sun, then back into the water
        if (inW) { this.towards(this.baskAt[0], this.baskAt[1], dt); sp = S.walk; this.step(sp, dt, false); }
        this.timer -= dt; if (this.timer <= 0 || isNight()) { this.state = 'swim'; this.timer = rand(8, 20); this.heading = Math.atan2(lake.x - this.pos.x, lake.z - this.pos.z); }
        this.place(inW ? 0.15 : 0); return sp;
      }
      default: {   // swim: drift around the lake
        this.state = 'swim';
        this.timer -= dt; sp = S.walk * (S.play && Math.sin(this.phase * 0.7) > 0.6 ? 2.5 : 1);
        if (!inW) { this.towards(lake.x, lake.z, dt, 3); sp = S.walk; }
        const ax = this.pos.x + Math.sin(this.heading) * 2, az = this.pos.z + Math.cos(this.heading) * 2;
        if (inW && !wet(ax, az)) this.heading += rand(1.5, 2.5);
        if (Math.hypot(this.pos.x - lake.x, this.pos.z - lake.z) > lake.r + 4) this.towards(lake.x, lake.z, dt, 2);
        this.step(sp, dt, false);
        if (S.play && Math.random() < dt * 0.05 && camDist(this.pos) < 50) FX.dustPuff(this.pos.x, WATER_Y + 0.1, this.pos.z, 1);
        if (this.timer <= 0) {
          this.heading += rand(-1.5, 1.5); this.timer = rand(5, 12);
          if ((S.bask || S.ambush) && !isNight() && Math.random() < 0.5) { this.state = 'bask'; this.baskAt = shorePt(lake); this.timer = rand(20, 50); }
        }
        this.place(inW ? (S.ambush ? 0.24 : S.bask ? 0.05 : 0.1) : 0);
        return sp;
      }
    }
  }
  // ------------------------------------------------ herons, spoonbills: wade, fish, fly off
  wader(dt, P, d) {
    if (this.state === 'fly') return this.flyAway(dt);
    const t = this.threat(); if (t) { this.takeOff(t); return 0; }
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = rand(3, 9);
      if (Math.random() < 0.35) { this.strikeT = 0.5; }   // stab at a fish
      else { this.heading += rand(-1, 1); this.stepT = rand(0.5, 2); }
    }
    if (this.stepT > 0) { this.stepT -= dt; this.step(0.5, dt, false); }
    const l = this.lake || (this.lake = nearestLake(this.home[0], this.home[1]));
    if (Math.hypot(this.pos.x - l.x, this.pos.z - l.z) > l.r + 6 || Math.hypot(this.pos.x - l.x, this.pos.z - l.z) < l.r - 8) this.towards(...shorePt(l), dt, 2);
    this.strikeT = Math.max(0, (this.strikeT || 0) - dt);
    this.place(0.35);
    return this.stepT > 0 ? 0.5 : 0;
  }
  flyAway(dt) {
    this.timer -= dt;
    const gy = Math.max(WATER_Y, groundY(this.pos.x, this.pos.z, this.pos.y));
    const want = this.timer > 2 ? gy + 14 : gy;
    this.vy = approach(this.vy, clamp(want - this.pos.y, -3, 4), dt * 3);
    this.pos.y += this.vy * dt;
    this.pos.x += Math.sin(this.heading) * (this.timer > 1 ? 8 : 3) * dt; this.pos.z += Math.cos(this.heading) * (this.timer > 1 ? 8 : 3) * dt;
    const homeD = Math.hypot(this.pos.x - this.home[0], this.pos.z - this.home[1]);
    if (homeD > 60 || !inPark(this.pos.x, this.pos.z)) this.towards(this.home[0], this.home[1], dt, 1.5);
    if (this.timer <= 0 && this.pos.y - gy < 0.6) { this.state = 'idle'; this.timer = rand(4, 10); this.place(this.S.cat === 'wader' ? 0.35 : 0); }
    return 9;
  }
  // ------------------------------------------------ eagles and vultures
  soar(dt) {
    const S = this.S;
    const carcass = S.diet === 'scavenge' ? (this.food && this.food.dead && this.food.deadT < 300 ? this.food : (this.food = park.find((a) => a.dead && a.deadT < 240 && a.S.cat !== 'soar' && Math.hypot(a.pos.x - this.home[0], a.pos.z - this.home[1]) < 220) || G.animals.find((a) => a.dead && Math.hypot(a.pos.x - this.home[0], a.pos.z - this.home[1]) < 220) || null)) : null;
    let cx = this.home[0], cz = this.home[1], alt = S.alt, rad = S.circle;
    if (carcass) {
      cx = carcass.pos.x; cz = carcass.pos.z; rad = 14;
      // circle lower and lower, then land and feed
      this.feedT = (this.feedT || 0) + dt;
      alt = Math.max(0, S.alt - this.feedT * 2.5);
    } else this.feedT = 0;
    if (S.diet === 'fish' && this.state === 'soar' && Math.random() < dt * 0.02) { const l = nearestLake(cx, cz); this.state = 'dive'; this.diveAt = shorePt(l, true); this.timer = 12; }
    const gy = groundY(this.pos.x, this.pos.z, 200);
    if (this.state === 'dive') {
      const [tx, tz] = this.diveAt; this.timer -= dt;
      this.towards(tx, tz, dt, 3);
      const hd = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      this.pos.y = approach(this.pos.y, hd < 25 ? WATER_Y + 0.5 : this.pos.y, dt * 14);
      this.pos.x += Math.sin(this.heading) * 16 * dt; this.pos.z += Math.cos(this.heading) * 16 * dt;
      if ((hd < 3 && this.pos.y < WATER_Y + 1.5) || this.timer <= 0) { if (camDist(this.pos) < 60) SFX.splash(camDist(this.pos)); this.state = 'climb'; this.timer = 8; }
      return 16;
    }
    if (this.state === 'climb') { this.timer -= dt; this.pos.y += 5 * dt; this.pos.x += Math.sin(this.heading) * 11 * dt; this.pos.z += Math.cos(this.heading) * 11 * dt; if (this.timer <= 0 || this.pos.y > gy + S.alt) this.state = 'soar'; return 11; }
    if (carcass && alt <= 0.5) {   // on the ground at the carcass, tearing at it
      const ang = this.orbitA += dt * 0.1;
      this.pos.x = approach(this.pos.x, cx + Math.cos(ang) * 1.6, dt * 3); this.pos.z = approach(this.pos.z, cz + Math.sin(ang) * 1.6, dt * 3);
      this.pos.y = Math.max(WATER_Y, groundY(this.pos.x, this.pos.z, this.pos.y + 1)); this.heading = Math.atan2(cx - this.pos.x, cz - this.pos.z);
      this.grounded = true;
      const pp = G.player.vehicle ? G.player.vehicle.pos : G.player.pos;
      if (Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z) < 10) { this.food = null; this.feedT = -20; this.grounded = false; }
      return 0;
    }
    this.grounded = false;
    this.orbitA += dt * (9 / rad);
    const tx = cx + Math.cos(this.orbitA) * rad, tz = cz + Math.sin(this.orbitA) * rad;
    this.heading = Math.atan2(tx - this.pos.x, tz - this.pos.z);
    this.pos.x = approach(this.pos.x, tx, dt * 12); this.pos.z = approach(this.pos.z, tz, dt * 12);
    this.pos.y = approach(this.pos.y, Math.max(groundY(this.pos.x, this.pos.z, 200), WATER_Y) + alt + Math.sin(this.phase * 0.3) * 3, dt * 3);
    return 9;
  }
  // ------------------------------------------------ animation
  animate(dt, sp) {
    const p = this.parts, S = this.S;
    this.root.position.copy(this.pos);
    let roll = 0;
    if (S.cat === 'soar' && !this.grounded && this.state !== 'dive') roll = -0.35;
    this.root.rotation.set(0, this.heading, roll);
    const birdLike = !!p.WingL;
    if (birdLike) {
      const flying = this.state === 'fly' || (S.cat === 'soar' && !this.grounded) || this.state === 'climb';
      const flap = flying ? (S.cat === 'soar' && this.state === 'soar' ? Math.sin(this.phase * 2) * 0.15 + 0.1 : Math.sin(this.phase * 14) * 0.9) : 0;
      if (p.WingL) p.WingL.rotation.z = flap; if (p.WingR) p.WingR.rotation.z = -flap;
      if (p.Legs) p.Legs.rotation.x = flying ? 1.3 : sp > 0.2 ? Math.sin(this.phase * 10) * 0.3 : 0;
      if (p.Neck) p.Neck.rotation.x = flying ? 1.0 : this.strikeT > 0 ? 1.4 : this.grounded || S.diet === 'graze' ? 0.6 + Math.sin(this.phase * 1.3) * 0.5 : 0.2 + Math.sin(this.phase * 0.5) * 0.1;
      return;
    }
    const gait = S.hop ? 9 : sp > 4 ? 12 : 6, amp = sp > 4 ? 0.8 : sp > 0.1 ? 0.4 : 0;
    for (const [n, s] of [['LegFL', 1], ['LegBR', 1], ['LegFR', -1], ['LegBL', -1]]) if (p[n]) p[n].rotation.x = Math.sin(this.phase * gait) * amp * s;
    if (p.Tail) p.Tail.rotation.y = Math.sin(this.phase * (sp > 0 ? 6 : 1.5)) * (S.cat === 'aqua' ? 0.4 : 0.2);
    this.jaw = Math.max(0, (this.jaw || 0) - dt);
    if (p.Head) p.Head.rotation.x = this.jaw ? -this.jaw * 1.4 : this.state === 'sleep' ? 0.5 : this.state === 'drink' || this.state === 'eat' || (this.state === 'idle' && (S.diet === 'graze' || S.diet === 'forage')) ? 0.9 : this.state === 'stalk' ? 0.25 : sp > 4 ? -0.15 : 0.05;
    if (this.state === 'sleep') { this.root.rotation.z = 1.2; this.root.position.y += S.r * 0.3; }
    if (this.state === 'stalk') this.root.position.y -= S.y * 0.15;   // crouched
    if (S.defend && this.state === 'charge' && Math.sin(this.phase * 2) > 0.7) { this.root.rotation.x = -0.9; }   // rears up
    if (sp > 4 && !S.hop) this.root.position.y += Math.abs(Math.sin(this.phase * gait)) * 0.15 * (S.scale || 1);
    if (S.hop) this.root.position.y += Math.max(0, Math.sin(this.phase * gait)) * 0.18 * (sp > 0 ? 1 : 0);
  }
}

const park = [];
export function initParkFauna() {
  G.animals = G.animals || [];
  for (const [key, S] of Object.entries(SP)) {
    for (let g = 0; g < S.n; g++) {
      const h = HOMES[S.home]();
      if (!h) continue;
      const herd = [];
      const size = randi(S.group[0], S.group[1]);
      for (let i = 0; i < size; i++) {
        let x = h[0] + rand(-6, 6), z = h[1] + rand(-6, 6);
        if (S.cat === 'aqua' || S.cat === 'wader') { const l = nearestLake(h[0], h[1]); [x, z] = shorePt(l, S.cat === 'aqua' ? Math.random() < 0.6 : Math.random() < 0.5); }
        else if (S.cat !== 'soar' && !landOK(x, z)) [x, z] = h;
        const c = new Critter(key, x, z, S.home === 'visitor' ? 30 : 45);
        c.home = h; c.herd = herd; herd.push(c);
        park.push(c); G.animals.push(c);
      }
    }
  }
  G.parkFauna = park;
}
export const PARK_SPECIES = Object.values(SP).map((s) => s.name);
