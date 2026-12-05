// Everglades wildlife: alligators, wading birds (flamingos, egrets) and deer. They never despawn.
import * as THREE from 'three';
import { G, rand, pick, clamp, approach, turnToward } from './game.js';
import { A } from './assets.js';
import { groundY, isWater, WATER_Y, HAMMOCKS, EL, GL_TOWN, GL_BEACH } from './world.js';
import { FX } from './effects.js';
import { SFX } from './audio.js';
import { UI } from './ui.js';

const SWAMP = { minX: EL.minX + 6, maxX: EL.maxX - 6, minZ: GL_BEACH.maxZ + 6, maxZ: GL_TOWN.minZ - 4 };
const inSwamp = (x, z) => x > SWAMP.minX && x < SWAMP.maxX && z > SWAMP.minZ && z < SWAMP.maxZ;
const randomSwamp = () => [rand(SWAMP.minX, SWAMP.maxX), rand(SWAMP.minZ, SWAMP.maxZ)];
const camDist = (p) => G.camera.position.distanceTo(p);

class Animal {
  constructor(kind, x, z, opts = {}) {
    this.kind = kind; this.isAnimal = true; this.zone = opts.zone || null; this.boar = !!opts.boar;
    this.pos = new THREE.Vector3(x, 0, z);
    this.heading = rand(0, 6.28); this.state = 'idle'; this.timer = rand(1, 6); this.phase = rand(0, 6);
    this.health = kind === 'gator' ? 140 : kind === 'deer' ? 60 : 20;
    this.dead = false;
    this.root = A[kind].clone(true);
    this.parts = {};
    this.root.traverse((o) => { if (o.name) this.parts[o.name] = this.parts[o.name] || o; if (o.isMesh) o.castShadow = true; });
    if (kind === 'bird' && opts.color) {
      this.root.traverse((o) => {
        if (!o.isMesh) return;
        if (o.material.name === 'Feather') { o.material = o.material.clone(); o.material.color.set(opts.color); }
        if (o.material.name === 'BirdLeg' && opts.legs) { o.material = o.material.clone(); o.material.color.set(opts.legs); }
      });
      this.root.scale.setScalar(opts.scale || 1);
    }
    if (kind === 'gator') this.root.scale.setScalar(opts.scale || 1);
    if (this.boar) {   // wild boar: a stocky, dark, bristly deer body
      const fur = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.95 });
      this.root.traverse((o) => { if (o.isMesh) o.material = fur; });
      this.root.scale.set(0.85, 0.6, 0.8); this.health = 90;
      if (this.parts.Antlers) this.parts.Antlers.visible = false;
    }
    G.scene.add(this.root);
    this.home = [x, z];
    this.alt = 0; this.vy = 0;
    this.place();
  }
  water() { return isWater(this.pos.x, this.pos.z, 0); }
  inZone() { const z = this.zone; return z ? Math.hypot(this.pos.x - z.x, this.pos.z - z.z) < z.r : inSwamp(this.pos.x, this.pos.z); }
  homeX() { return this.zone ? this.zone.x : 0; }
  homeZ() { return this.zone ? this.zone.z : -495; }
  place() {
    const gy = groundY(this.pos.x, this.pos.z, 1);
    const wet = this.water();
    if (this.kind === 'gator') this.pos.y = wet ? WATER_Y - 0.24 : gy;
    else if (this.kind === 'bird') this.pos.y = this.state === 'fly' ? this.pos.y : (wet ? WATER_Y - 0.3 : gy);
    else this.pos.y = wet ? WATER_Y - 0.6 : gy;
  }
  takeDamage(n, src) {
    if (this.dead) return;
    this.health -= n;
    FX.bloodBurst(this.pos.x, this.pos.y + 0.4, this.pos.z, 6);
    if (this.health <= 0) { this.dead = true; this.state = 'dead'; if (src === G.player) G.stats && (G.stats.animals = (G.stats.animals || 0) + 1); }
    else if (this.kind !== 'gator') this.flee(src ? src.pos : G.player.pos);
    else if (src === G.player) { this.state = 'chase'; this.timer = 8; }
  }
  flee(from) {
    if (this.kind === 'bird') { this.takeOff(from); return; }
    this.state = 'flee'; this.timer = 4 + rand(0, 2);
    this.heading = Math.atan2(this.pos.x - from.x, this.pos.z - from.z) + rand(-0.4, 0.4);
  }
  takeOff(from) {
    if (this.state === 'fly') return;
    this.state = 'fly'; this.timer = rand(6, 10);
    this.heading = Math.atan2(this.pos.x - from.x, this.pos.z - from.z) + rand(-0.6, 0.6);
    this.vy = 4;
  }
  move(sp, dt) {
    this.pos.x += Math.sin(this.heading) * sp * dt;
    this.pos.z += Math.cos(this.heading) * sp * dt;
  }
  update(dt) {
    const P = G.player, pp = P.vehicle ? P.vehicle.pos : P.pos;
    const dx = pp.x - this.pos.x, dz = pp.z - this.pos.z, d = Math.hypot(dx, dz);
    if (this.dead) { this.root.rotation.set(0, this.heading, Math.PI * 0.9); this.root.position.copy(this.pos); this.root.position.y += 0.25; return; }
    // anything fast running into an animal kills it
    if (d < 2.2 && P.vehicle && P.vehicle.speed() > 6 && Math.abs(pp.y - this.pos.y) < 2) { this.takeDamage(999, P); SFX.punch(camDist(this.pos)); return; }
    this.phase += dt;
    if (this.kind === 'gator') this.updateGator(dt, P, d, dx, dz);
    else if (this.kind === 'bird') this.updateBird(dt, P, d);
    else this.updateDeer(dt, P, d);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;
  }
  // ---------------------------------------------------------------- alligator
  updateGator(dt, P, d, dx, dz) {
    const p = this.parts, onFoot = !P.vehicle && !P.dead;
    let sp = 0;
    this.biteT = Math.max(0, (this.biteT || 0) - dt);
    if ((this.state === 'idle' || this.state === 'swim') && onFoot && d < 7 && Math.abs(P.pos.y - this.pos.y) < 2.5) {
      this.state = 'chase'; this.timer = 6;
      if (G.time - (G.gatorWarnT || -99) > 20) { G.gatorWarnT = G.time; UI.notify('<b>Alligator!</b> Get away from the water!', 2500); }
    }
    if (this.state === 'chase') {
      this.timer -= dt;
      this.heading = turnToward(this.heading, Math.atan2(dx, dz), dt * 3);
      sp = this.water() ? 3.2 : 4.6;
      if (d < 1.6 && this.biteT <= 0 && onFoot) {
        this.biteT = 1.3; this.jaw = 0.35;
        P.takeDamage(24, null, 'bite');
        P.knock && P.knock(dx / (d || 1) * 3, 2, dz / (d || 1) * 3);
        FX.bloodBurst(P.pos.x, P.pos.y + 0.6, P.pos.z, 10);
        SFX.punch(camDist(this.pos));
      }
      if (this.timer <= 0 || d > 22 || !onFoot) { this.state = 'swim'; this.timer = rand(4, 10); this.heading += Math.PI; }
    } else {
      this.timer -= dt;
      if (this.timer <= 0) {
        // alternate basking on a bank and drifting through the water
        this.state = this.state === 'swim' && Math.random() < 0.5 ? 'idle' : 'swim';
        this.timer = this.state === 'idle' ? rand(8, 20) : rand(5, 12);
        this.heading += rand(-1.5, 1.5);
      }
      if (this.state === 'swim') sp = 1.1;
      // stay in the swamp
      if (!inSwamp(this.pos.x, this.pos.z)) this.heading = turnToward(this.heading, Math.atan2(-this.pos.x, -495 - this.pos.z), dt * 2);
    }
    this.move(sp, dt);
    this.place();
    const swim = sp > 0 ? 1 : 0.15;
    if (p.Tail) p.Tail.rotation.y = Math.sin(this.phase * (2 + sp)) * 0.35 * swim;
    this.jaw = Math.max(0, (this.jaw || 0) - dt);
    if (p.Head) p.Head.rotation.x = -this.jaw * 1.4;
    for (const [n, s] of [['LegFL', 1], ['LegBR', 1], ['LegFR', -1], ['LegBL', -1]]) if (p[n]) p[n].rotation.x = sp > 0 && !this.water() ? Math.sin(this.phase * 8) * 0.5 * s : 0;
  }
  // ---------------------------------------------------------------- wading birds
  updateBird(dt, P, d) {
    const p = this.parts;
    if (this.state === 'fly') {
      this.timer -= dt;
      const flap = Math.sin(this.phase * 14);
      if (p.WingL) p.WingL.rotation.z = flap * 0.9; if (p.WingR) p.WingR.rotation.z = -flap * 0.9;
      if (p.Legs) p.Legs.rotation.x = 1.3;
      if (p.Neck) p.Neck.rotation.x = 1.0;
      const gy = Math.max(WATER_Y, groundY(this.pos.x, this.pos.z, this.pos.y));
      const want = this.timer > 2 ? gy + 18 : gy;
      this.vy = approach(this.vy, clamp(want - this.pos.y, -3, 4), dt * 3);
      this.pos.y += this.vy * dt;
      this.move(this.timer > 1 ? 9 : 3, dt);
      if (!this.inZone()) this.heading = turnToward(this.heading, Math.atan2(this.homeX() - this.pos.x, this.homeZ() - this.pos.z), dt * 1.5);
      if (this.timer <= 0 && this.pos.y - gy < 0.6) { this.state = 'idle'; this.timer = rand(4, 12); this.place(); }
      return;
    }
    if (p.WingL) p.WingL.rotation.z = 0; if (p.WingR) p.WingR.rotation.z = 0; if (p.Legs) p.Legs.rotation.x = 0;
    if (d < 13 && !P.dead) { this.takeOff(P.vehicle ? P.vehicle.pos : P.pos); return; }
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = rand(3, 9); this.heading += rand(-1, 1); this.stepT = rand(0, 2); }
    if (this.stepT > 0) { this.stepT -= dt; this.move(0.5, dt); }
    if (p.Neck) p.Neck.rotation.x = 0.6 + Math.sin(this.phase * 0.9) * 0.6;   // feeding
    this.place();
  }
  // ---------------------------------------------------------------- deer
  updateDeer(dt, P, d) {
    const p = this.parts;
    let sp = 0;
    if (this.boar) {   // boars charge people on foot instead of running away
      const onFoot = !P.vehicle && !P.dead;
      this.biteT = Math.max(0, (this.biteT || 0) - dt);
      if (this.state !== 'charge' && this.state !== 'flee' && onFoot && d < 11) { this.state = 'charge'; this.timer = 6; }
      if (this.state === 'charge') {
        const tx = P.pos.x - this.pos.x, tz = P.pos.z - this.pos.z;
        this.heading = turnToward(this.heading, Math.atan2(tx, tz), dt * 4); sp = 7.5; this.timer -= dt;
        if (d < 1.4 && this.biteT <= 0 && onFoot) { this.biteT = 1.2; P.takeDamage(16, null, 'bite'); if (P.knock) P.knock(tx / (d || 1) * 4, 2.5, tz / (d || 1) * 4); SFX.punch(camDist(this.pos)); }
        if (this.timer <= 0 || d > 25 || !onFoot) { this.state = 'idle'; this.timer = rand(3, 6); }
      }
    } else if (this.state !== 'flee' && d < 18 && !P.dead) this.flee(P.vehicle ? P.vehicle.pos : P.pos);
    if (this.state === 'charge') {
      // movement set above
    } else if (this.state === 'flee') {
      this.timer -= dt; sp = 9;
      if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(3, 8); }
    } else {
      this.timer -= dt;
      if (this.timer <= 0) { this.state = this.state === 'walk' ? 'idle' : 'walk'; this.timer = rand(3, 8); this.heading += rand(-1.2, 1.2); }
      if (this.state === 'walk') sp = 1.3;
      // wander back toward home
      if (Math.hypot(this.pos.x - this.home[0], this.pos.z - this.home[1]) > 25) this.heading = turnToward(this.heading, Math.atan2(this.home[0] - this.pos.x, this.home[1] - this.pos.z), dt * 2);
    }
    // deer don't swim far: turn back at the water's edge
    const ax = this.pos.x + Math.sin(this.heading) * 2, az = this.pos.z + Math.cos(this.heading) * 2;
    if (isWater(ax, az, 0) && this.state !== 'flee') { this.heading += Math.PI * 0.7; sp = 0; }
    if (this.zone && this.state !== 'charge' && Math.hypot(this.pos.x - this.zone.x, this.pos.z - this.zone.z) > this.zone.r) this.heading = turnToward(this.heading, Math.atan2(this.zone.x - this.pos.x, this.zone.z - this.pos.z), dt * 3);
    this.move(sp, dt);
    this.place();
    const gait = sp > 4 ? 13 : 6;
    for (const [n, s] of [['LegFL', 1], ['LegBR', 1], ['LegFR', -1], ['LegBL', -1]]) if (p[n]) p[n].rotation.x = sp ? Math.sin(this.phase * gait) * (sp > 4 ? 0.8 : 0.35) * s : 0;
    if (p.Head) p.Head.rotation.x = this.state === 'idle' ? 1.0 : sp > 4 ? -0.2 : 0.1;
    if (sp > 4) this.pos.y += Math.abs(Math.sin(this.phase * gait)) * 0.25;
  }
}

export { Animal };
export function initWildlife() {
  G.animals = [];
  // gators: on the banks of the hammocks and out in the water
  for (let i = 0; i < 16; i++) {
    let x, z;
    if (i < 9 && HAMMOCKS[i]) { const h = HAMMOCKS[i * 3 % HAMMOCKS.length], a = rand(0, 6.28); x = h.x + Math.cos(a) * (h.r + 1); z = h.z + Math.sin(a) * (h.r + 1); }
    else [x, z] = randomSwamp();
    if (Math.abs(x) < 14) x += 30;
    const g = new Animal('gator', x, z, { scale: rand(0.85, 1.35) });
    g.state = i % 2 ? 'idle' : 'swim';
    G.animals.push(g);
  }
  // flamingos and egrets in small flocks in the shallows
  for (let f = 0; f < 6; f++) {
    const [cx, cz] = randomSwamp();
    const flamingo = f % 2 === 0;
    for (let i = 0; i < 4; i++) {
      const b = new Animal('bird', cx + rand(-6, 6), cz + rand(-6, 6), flamingo ? { color: 0xf28ca0, scale: 1 } : { color: 0xf4f4f0, legs: 0x1a1a1a, scale: 0.85 });
      G.animals.push(b);
    }
  }
  // deer on the bigger hammocks and the grass east of the town
  const homes = HAMMOCKS.filter((h) => h.r > 11).slice(0, 4).map((h) => [h.x, h.z]).concat([[120, -362], [230, -310], [-240, -365]]);
  for (const [hx, hz] of homes) for (let i = 0; i < 2; i++) G.animals.push(new Animal('deer', hx + rand(-4, 4), hz + rand(-4, 4)));
}

export function updateWildlife(dt) {
  const P = G.player, pp = P.vehicle ? P.vehicle.pos : P.pos;
  for (const a of G.animals) {
    // far away animals are frozen in place (they stay there) and hidden
    const far = Math.abs(a.pos.x - pp.x) + Math.abs(a.pos.z - pp.z) > 260;
    a.root.visible = !far;
    if (!far) a.update(dt);
  }
  // gunshots scare everything nearby
  for (const al of G.alerts) if (al.type === 'gunshot' || al.type === 'explosion') {
    for (const a of G.animals) if (!a.dead && a.kind !== 'gator' && Math.hypot(a.pos.x - al.x, a.pos.z - al.z) < 60) a.flee({ x: al.x, z: al.z });
  }
}

// bullets: test animals as spheres (people.js shoot() calls this)
export function rayAnimals(ox, oy, oz, dx, dy, dz, best) {
  let hit = null;
  for (const a of G.animals || []) {
    if (a.dead || !a.root.visible) continue;
    const s = a.hit ? a.hit : a.kind === 'gator' ? [[0, 0.25, 0, 0.55], [0, 0.25, 0.8, 0.4], [0, 0.25, -0.8, 0.4]] : a.kind === 'deer' ? [[0, 0.95, 0, 0.45], [0, 1.4, 0.55, 0.25]] : [[0, 0.95, 0, 0.25]];
    const c = Math.cos(a.heading), sn = Math.sin(a.heading);
    for (const [lx, ly, lz, r] of s) {
      const cx = a.pos.x + lx * c + lz * sn, cy = a.pos.y + ly, cz = a.pos.z - lx * sn + lz * c;
      const ex = ox - cx, ey = oy - cy, ez = oz - cz;
      const b = ex * dx + ey * dy + ez * dz, cc = ex * ex + ey * ey + ez * ez - r * r, disc = b * b - cc;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0 && t < best) { best = t; hit = a; }
    }
  }
  return hit ? { t: best, animal: hit } : null;
}
