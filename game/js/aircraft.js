// Planes and helicopters: flyable aircraft parked at the airport, the police helicopter,
// and the scheduled Verano Air flights between Verano International and Sawgrass Airstrip.
import * as THREE from 'three';
import { G, clamp, rand, pick, approach, turnToward, wrapAngle, alert } from './game.js';
import { skyAhead } from './skyline.js';
import { A, BURNT_MAT } from './assets.js';
import { groundY, isWater, WATER_Y, AIRPORT, RUNWAY, STRIP } from './world.js';
import { CZ_SPOTS, CZ_RUNWAY } from './ceniza.js';
import { ES_SPOTS, ES_RUNWAY } from './esmeralda.js';
import { CSP_SPOTS } from './skyport.js';
import { circleAABB, losClear } from './physics.js';
import { FX } from './effects.js';
import { SFX } from './audio.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';

const SPECS = {
  plane: { name: 'Albatross 180', health: 700, seats: [[0, 0.28, 1.45], [0, 0.28, 0.5]], exitSide: 2.4, radius: 1.4, box: [-0.75, 0.2, -4.4, 0.75, 2.2, 4.7] },
  heli: { name: 'Hummingbird H2', health: 600, seats: [[0.3, 0.42, 0.95], [-0.3, 0.42, 0.95]], exitSide: 1.9, radius: 1.5, box: [-1, 0.1, -2, 1, 2.8, 6.3] },
  airliner: { name: 'Verano Air', health: 1400, seats: [[0, 0.75, 2.4], [0.4, 0.75, 0.2]], exitSide: 3.5, radius: 2.2, box: [-1.1, 0.3, -6.6, 1.1, 3.3, 7], scale: 1.5 },
};
const tmpBoxes = [];
const camDist = (p) => G.camera.position.distanceTo(p);

export class Aircraft {
  constructor(kind, x, z, heading, { color = 0xe8e6e0, stripe, police = false, airliner = false } = {}) {
    this.isAircraft = true;
    this.kind = kind;              // 'plane' | 'heli'
    this.police = police;
    this.modelKey = airliner ? 'airliner' : kind;
    const S = SPECS[this.modelKey];
    this.spec = { name: police ? 'Police Air 1' : S.name };
    this.seatPos = S.seats; this.exitSide = S.exitSide; this.exitFwd = 0.3;
    this.radius = S.radius; this.hitBox = S.box;
    this.pos = new THREE.Vector3(x, groundY(x, z, 5), z);
    this.vx = 0; this.vy = 0; this.vz = 0; this.spd = 0; this.sink = 0;
    this.heading = heading; this.pitch = 0; this.roll = 0;
    this.throttle = 0; this.rotor = 0;
    this.health = this.maxHealth = S.health;
    this.seats = [null, null];
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0, up: 0, down: 0 };
    this.up = {}; this.nitro = 0; this.slip = 0;
    this.inWater = false; this.sinkT = 0; this.dead = false; this.onGround = true;
    this.home = [x, z, heading];
    this.ai = null;
    // model
    this.root = new THREE.Group();
    const m = A[kind].clone(true);
    if (S.scale) m.scale.setScalar(S.scale);
    const paint = new THREE.Color(police ? 0x14213d : color), str = new THREE.Color(stripe ?? (police ? 0xf2f2f2 : 0x8a1a10));
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      const n = o.material.name;
      if (n === 'Paint') { o.material = o.material.clone(); o.material.color.copy(paint); }
      else if (n === 'Stripe') { o.material = o.material.clone(); o.material.color.copy(str); }
    });
    this.model = m;
    this.root.add(m);
    this.prop = m.getObjectByName('Prop');
    this.rotorObj = m.getObjectByName('Rotor');
    this.tailRotor = m.getObjectByName('TailRotor');
    G.scene.add(this.root);
    this.sync();
    (G.aircraft || (G.aircraft = [])).push(this);
  }
  get driver() { return this.seats[0]; }
  speed() { return Math.hypot(this.vx, this.vz); }
  fwdSpeed() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }
  altitude() { return Math.max(0, this.pos.y - Math.max(WATER_Y, groundY(this.pos.x, this.pos.z, this.pos.y))); }
  sync() {
    this.root.position.copy(this.pos);
    this.root.rotation.set(-this.pitch, this.heading, this.roll, 'YXZ');
  }

  // ------------------------------------------------------------------ damage
  bulletHit(wx, wy, wz, dx, dz, dmg, src) {
    if (this.dead) return;
    this.lastHitBy = src;
    this.health -= dmg * 1.3;
    FX.sparks(wx, wy, wz, 8, 4);
    if (this.health <= 0 && this.onGround) this.explode();
  }
  explode() {
    if (this.dead) return;
    this.dead = true; this.health = 0; this.burnT = 30;
    const p = this.pos;
    FX.explosion(p.x, p.y + 1, p.z); FX.explosion(p.x + rand(-2, 2), p.y + 1.5, p.z + rand(-2, 2));
    SFX.explosion(camDist(p));
    alert('explosion', p.x, p.z, 90, this.lastHitBy);
    this.model.traverse((o) => { if (o.isMesh) { if (o.material.name.startsWith('Glass')) o.visible = false; else o.material = BURNT_MAT; } });
    for (const s of [...this.seats]) if (s) { if (s === G.player) s.takeDamage(999, this.lastHitBy, 'explosion'); else { s.exitVehicle(); s.die(this.lastHitBy); } }
    for (const q of G.people) {
      if (q.vehicle || q.dead) continue;
      const d = Math.hypot(q.pos.x - p.x, q.pos.z - p.z);
      if (d < 10 && Math.abs(q.pos.y - p.y) < 6) {
        const k = 1 - d / 10;
        q.takeDamage(170 * k + 20, this.lastHitBy, 'explosion');
        q.knock((q.pos.x - p.x) / (d || 1) * 12 * k, 6 * k + 2, (q.pos.z - p.z) / (d || 1) * 12 * k);
      }
    }
    for (const v of G.vehicles) {
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      if (d < 10 && Math.abs(v.pos.y - p.y) < 6) {
        const k = 1 - d / 10, nx = (v.pos.x - p.x) / (d || 1), nz = (v.pos.z - p.z) / (d || 1);
        v.vx += nx * 8 * k; v.vz += nz * 8 * k;
        v.damageAt(v.pos.x - nx * 1.5, v.pos.y + 0.8, v.pos.z - nz * 1.5, nx, nz, 12 * k + 3, this.lastHitBy);
      }
    }
    if (this.lastHitBy === G.player) Wanted.crime(this.police ? 'killCop' : 'explosion');
    this.vx *= 0.2; this.vz *= 0.2; this.spd = 0; this.throttle = 0; this.rotor = 0;
  }
  crash() {
    if (this.driver === G.player) this.lastHitBy = this.lastHitBy || G.player;
    this.explode();
  }

  // ------------------------------------------------------------------ collisions shared by both kinds
  hitStatic(r, y0, y1) {
    G.static.query(this.pos.x - r, this.pos.z - r, this.pos.x + r, this.pos.z + r, tmpBoxes);
    for (const b of tmpBoxes) {
      if (b.rail || b.maxY <= y0 || b.minY >= y1) continue;
      const h = circleAABB(this.pos.x, this.pos.z, r, b);
      if (h) return h;
    }
    return null;
  }
  // highest roof under a circle (to keep AI aircraft above buildings)
  roofUnder(x, z, r) {
    G.static.query(x - r, z - r, x + r, z + r, tmpBoxes);
    let top = 0;
    for (const b of tmpBoxes) if (!b.rail && b.maxY < 250 && b.maxY > top) top = b.maxY;
    return top;
  }
  checkWater() {
    if (this.inWater) return;
    if (isWater(this.pos.x, this.pos.z, this.pos.y) && this.pos.y < WATER_Y + 0.5) {
      this.inWater = true;
      SFX.splash(camDist(this.pos));
      for (let i = 0; i < 12; i++) FX.dustPuff(this.pos.x + rand(-3, 3), WATER_Y + 0.3, this.pos.z + rand(-3, 3), 3);
      if (this.speed() > 22 || this.vy < -10) this.crash();
      this.health = 0; this.throttle = 0;
    }
  }

  // ------------------------------------------------------------------ player-flown physics
  flyPlane(dt) {
    const I = this.input, on = !!this.driver && !this.dead && this.health > 0 && !this.inWater;
    this.throttle = clamp(this.throttle + (on ? I.throttle - I.brake : -1) * 0.6 * dt, 0, 1);
    const L = clamp((this.spd - 20) / 14, 0, 1);        // lift builds from 20 to 34 m/s
    const pitchIn = on ? I.up - I.down : 0;
    if (!this.onGround) {
      this.roll += ((on ? I.steer * 0.95 : 0) - this.roll) * Math.min(1, dt * 2.2);
      this.pitch += pitchIn * 0.55 * dt * (0.35 + 0.65 * L);
      if (!pitchIn) this.pitch = approach(this.pitch, 0.03, dt * 0.12);   // gently trims back to level
      if (L < 1) this.pitch -= (1 - L) * 0.7 * dt;       // stall: the nose drops
      if (!on) this.pitch -= 0.25 * dt;
      this.pitch = clamp(this.pitch, -1.0, 0.7);
      this.heading -= Math.sin(this.roll) * 0.85 * dt * (0.3 + 0.7 * L);
      this.sink = approach(this.sink, (1 - L) * 13 + (on ? 0 : 3), dt * 6);
    } else {
      this.roll = approach(this.roll, 0, dt * 2);
      this.sink = 0;
      if (on) this.heading -= I.steer * 0.75 * dt * clamp(this.spd / 5, 0, 1);
      if (L > 0.75 && pitchIn > 0) this.pitch += 0.45 * dt; else this.pitch = Math.max(0, this.pitch - 0.5 * dt);
      this.pitch = clamp(this.pitch, 0, 0.3);
    }
    let acc = this.throttle * 12 - 0.0034 * this.spd * this.spd - 9.8 * Math.sin(this.pitch);
    if (this.onGround) acc -= 0.6 + (on && I.brake && this.throttle < 0.05 ? 7 : 0) + (on ? 0 : 3);
    this.spd = Math.max(0, this.spd + acc * dt);
    const cp = Math.cos(this.pitch);
    this.vx = Math.sin(this.heading) * cp * this.spd;
    this.vz = Math.cos(this.heading) * cp * this.spd;
    this.vy = this.onGround ? 0 : Math.sin(this.pitch) * this.spd * L - this.sink;
    if (this.onGround && L >= 0.8 && this.pitch > 0.06) { this.onGround = false; this.vy = 1; }
    this.pos.x += this.vx * dt; this.pos.y += this.vy * dt; this.pos.z += this.vz * dt;
    this.pos.y = Math.min(this.pos.y, 450);
    const gy = groundY(this.pos.x, this.pos.z, this.pos.y + 2);
    if (this.onGround) {
      if (gy < this.pos.y - 0.6) this.onGround = false;   // rolled off the edge
      else this.pos.y = gy;
    } else if (this.pos.y <= gy && gy > -5) {
      if (-this.vy > 6.5 || Math.abs(this.roll) > 0.45 || this.pitch < -0.22) { this.pos.y = gy; this.crash(); return; }
      this.onGround = true; this.pos.y = gy; this.pitch = clamp(this.pitch, 0, 0.25); this.roll = 0; this.sink = 0;
      G.shake = Math.max(G.shake || 0, 0.3);
    }
    const h = this.hitStatic(this.radius, this.pos.y + 0.3, this.pos.y + 2.2);
    if (h) {
      if (this.spd > 10) { this.crash(); return; }
      this.pos.x += h.nx * h.depth; this.pos.z += h.nz * h.depth; this.spd *= 0.2;
    }
    this.checkWater();
  }
  flyHeli(dt) {
    const I = this.input, on = !!this.driver && !this.dead && this.health > 0 && !this.inWater;
    this.rotor = approach(this.rotor, on ? 1 : 0, dt * (on ? 0.4 : 0.15));
    const lift = this.rotor > 0.8;
    const up = on ? I.up - I.down : 0;
    if (lift) this.vy += (up * 8 - this.vy) * Math.min(1, dt * 2.5);
    else this.vy -= 9.8 * (1 - this.rotor * 0.9) * dt;
    const air = !this.onGround;
    this.pitch = approach(this.pitch, on && air ? (I.brake - I.throttle) * 0.32 : 0, dt * 0.9);
    this.roll = approach(this.roll, on && air ? I.steer * 0.14 : 0, dt * 0.8);
    if (on && this.rotor > 0.5) this.heading -= I.steer * 1.5 * dt;
    const a = -Math.sin(this.pitch) * 50;
    this.vx += Math.sin(this.heading) * a * dt; this.vz += Math.cos(this.heading) * a * dt;
    const drag = air ? 0.5 : 6;
    this.vx -= this.vx * Math.min(1, drag * dt); this.vz -= this.vz * Math.min(1, drag * dt);
    this.pos.x += this.vx * dt; this.pos.y += this.vy * dt; this.pos.z += this.vz * dt;
    this.pos.y = Math.min(this.pos.y, 450);
    const gy = groundY(this.pos.x, this.pos.z, this.pos.y + 2);
    if (this.pos.y <= gy && gy > -5) {
      if (this.vy < -9 || (air && this.speed() > 20)) { this.pos.y = gy; this.crash(); return; }
      if (air) G.shake = Math.max(G.shake || 0, 0.2);
      this.pos.y = gy; this.vy = Math.max(0, this.vy); this.onGround = true;
    } else if (this.pos.y > gy + 0.05) this.onGround = false;
    // the main rotor clips walls before the body does
    if (this.rotor > 0.4 && this.hitStatic(4.4, this.pos.y + 2.8, this.pos.y + 3.4)) { this.crash(); return; }
    const h = this.hitStatic(this.radius, this.pos.y + 0.2, this.pos.y + 2.8);
    if (h) {
      if (this.speed() > 12) { this.crash(); return; }
      this.pos.x += h.nx * h.depth; this.pos.z += h.nz * h.depth; this.vx *= 0.3; this.vz *= 0.3;
    }
    this.checkWater();
  }

  // ------------------------------------------------------------------ AI: fly a list of waypoints
  // waypoint: {x, y, z, spd, ground} (y ignored on the ground)
  followRoute(dt) {
    const wp = this.route[this.wi];
    if (!wp) return true;
    const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z, dh = Math.hypot(dx, dz);
    this.spd = approach(this.spd, wp.spd, dt * (wp.spd > this.spd ? (wp.ground ? 3 : 4) : (wp.brake || 5)));
    const want = Math.atan2(dx, dz);
    const prevH = this.heading;
    if (dh > 1.5) this.heading = turnToward(this.heading, want, dt * (wp.ground ? 0.9 : wp.turn || 0.55) * (this.spd > 0.5 ? 1 : 0));
    if (wp.align !== undefined) this.heading = turnToward(this.heading, wp.align, dt * 0.25);
    const turnRate = wrapAngle(this.heading - prevH) / Math.max(dt, 1e-4);
    this.roll = approach(this.roll, wp.ground ? 0 : clamp(-turnRate * 1.3, -0.6, 0.6), dt * 0.8);
    this.vx = Math.sin(this.heading) * this.spd; this.vz = Math.cos(this.heading) * this.spd;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    const gy = groundY(this.pos.x, this.pos.z, this.pos.y + 2);
    if (wp.ground) {
      this.vy = 0; this.pos.y = gy; this.onGround = true;
      this.pitch = approach(this.pitch, wp.rotate ? 0.12 : 0, dt * 0.3);
    } else {
      this.onGround = false;
      const tEta = Math.max(0.5, dh / Math.max(this.spd, 5));
      // never lower than the rooftops along the way (re-checked a few times a second)
      if (!(this.skyT > 0)) { this.skyT = 0.4; const look = wp.touchdown || wp.approach ? Math.min(700, dh - 40) : 900; this.skyMin = look > 0 ? Math.max(skyAhead(this.pos.x, this.pos.z, this.heading, look, 70), skyAhead(this.pos.x, this.pos.z, Math.atan2(dx, dz), Math.min(look, dh), 70)) + 45 : 0; }
      this.skyT -= dt;
      const wantY = Math.max(wp.y, this.skyMin || 0);
      const vy = clamp((wantY - this.pos.y) / Math.min(tEta, 12), -7, wantY > wp.y ? 14 : 9);
      this.vy = approach(this.vy, vy, dt * 4);
      this.pos.y = Math.max(gy, this.pos.y + this.vy * dt);
      this.pitch = approach(this.pitch, Math.atan2(this.vy, Math.max(this.spd, 8)) + 0.04, dt * 0.5);
    }
    // reached it (or flew past it)
    const fwd = dx * Math.sin(this.heading) + dz * Math.cos(this.heading);
    if (dh < (wp.ground ? 2.5 : 18) || (fwd < 0 && dh < 60 && !wp.ground)) this.wi++;
    return this.wi >= this.route.length;
  }

  // ------------------------------------------------------------------ AI: police helicopter
  aiPolice(dt) {
    const P = G.player, tp = P.vehicle ? P.vehicle.pos : P.pos;
    this.rotor = approach(this.rotor, this.parkedPad ? 0 : 1, dt * 0.4);
    if (this.parkedPad) return;
    if (Wanted.stars < 3 && !this.returning) { this.returning = true; }
    if (this.returning && Wanted.stars >= 3) this.returning = false;
    let tx, ty, tz;
    if (this.returning) {
      [tx, tz] = this.home; ty = 40;
      const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      if (d < 6) ty = groundY(tx, tz, 5);
      if (d < 6 && this.pos.y - ty < 0.4) { this.parkedPad = true; this.vx = this.vz = this.vy = 0; this.pitch = 0; this.roll = 0; this.onGround = true; this.pos.y = ty; return; }
    } else {
      this.orbit = (this.orbit || 0) + dt * 0.3;
      tx = tp.x + Math.cos(this.orbit) * 32; tz = tp.z + Math.sin(this.orbit) * 32;
      ty = Math.max(tp.y, 0) + 26;
    }
    ty = Math.max(ty, this.roofUnder(tx, tz, 10) + 14, this.roofUnder(this.pos.x, this.pos.z, 10) + 12);
    if (this.returning && Math.hypot(tx - this.pos.x, tz - this.pos.z) < 6) ty = Math.min(ty, groundY(tx, tz, 5));
    const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
    const sp = Math.min(32, d * 0.8);
    const wvx = d > 0.1 ? dx / d * sp : 0, wvz = d > 0.1 ? dz / d * sp : 0;
    this.vx = approach(this.vx, wvx, dt * 9); this.vz = approach(this.vz, wvz, dt * 9);
    this.vy = approach(this.vy, clamp((ty - this.pos.y) * 0.8, -8, 9), dt * 6);
    this.pos.x += this.vx * dt; this.pos.y += this.vy * dt; this.pos.z += this.vz * dt;
    this.onGround = false;
    const face = this.returning ? Math.atan2(dx, dz) : Math.atan2(tp.x - this.pos.x, tp.z - this.pos.z);
    this.heading = turnToward(this.heading, face, dt * 1.6);
    const fwd = this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading);
    const side = -this.vx * Math.cos(this.heading) + this.vz * Math.sin(this.heading);
    this.pitch = approach(this.pitch, -fwd * 0.012, dt * 0.8);
    this.roll = approach(this.roll, side * 0.01, dt * 0.8);
    if (this.returning) return;
    // the spotter keeps you in sight: hard to lose the cops while it's overhead
    const dist = Math.hypot(tp.x - this.pos.x, tp.z - this.pos.z);
    const sees = dist < 140 && losClear(G.static, this.pos.x, this.pos.y + 1, this.pos.z, tp.x, tp.y + 1.2, tp.z);
    if (sees) Wanted.seenAt = G.time;
    // marksman at 4+ stars
    this.fireT = (this.fireT || 0) - dt;
    if (Wanted.stars >= 4 && sees && dist < 90 && this.fireT <= 0 && !P.dead) {
      this.fireT = 1.1;
      const ox = this.pos.x, oy = this.pos.y + 1.2, oz = this.pos.z;
      const hit = Math.random() < 0.38;
      const ex = tp.x + (hit ? 0 : rand(-3, 3)), ey = tp.y + 1.1, ez = tp.z + (hit ? 0 : rand(-3, 3));
      FX.tracer(ox, oy, oz, ex, ey, ez); FX.muzzle(ox, oy, oz);
      SFX.gunshot(camDist(this.pos), true);
      if (hit) {
        const v = P.vehicle;
        if (v && v.bulletHit) v.bulletHit(ex, ey, ez, ex - ox, ez - oz, 14, null);
        if (!v || Math.random() < 0.3) P.takeDamage(9, null, 'bullet');
      } else FX.dustPuff(ex, groundY(ex, ez, ey), ez, 3);
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (this.dead) {
      this.burnT -= dt;
      if (this.burnT > 0 && Math.random() < dt * 14) FX.flame(this.pos.x + rand(-1, 1), this.pos.y + 1, this.pos.z + rand(-1, 1));
      if (this.burnT > 0 && Math.random() < dt * 8) FX.smokePuff(this.pos.x, this.pos.y + 2, this.pos.z, 0.08, 0.6);
      // a wreck that was still airborne falls
      const gy = groundY(this.pos.x, this.pos.z, this.pos.y + 2);
      if (this.pos.y > gy + 0.05 && !this.inWater) { this.vy -= 9.8 * dt; this.pos.y = Math.max(gy, this.pos.y + this.vy * dt); this.pos.x += this.vx * dt; this.pos.z += this.vz * dt; }
      else if (isWater(this.pos.x, this.pos.z, this.pos.y)) { this.inWater = true; this.pos.y = Math.max(WATER_Y - 3, this.pos.y - dt * 0.6); }
      this.sync();
      return;
    }
    if (this.inWater) {
      this.sinkT += dt;
      this.pos.y = Math.max(WATER_Y - 3.2, this.pos.y - dt * 0.35);
      this.vx *= 0.97; this.vz *= 0.97;
      this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    } else if (this.ai === 'police') this.aiPolice(dt);
    else if (this.ai === 'flight') this.flight.step(dt);
    else if (this.kind === 'plane') this.flyPlane(dt);
    else this.flyHeli(dt);
    if (this.dead) return;
    // damaged and airborne: engine dies, smoke trail, it will crash on landing
    if (this.health <= 0 && !this.onGround && !this.inWater) {
      this.failing = true;
      if (Math.random() < dt * 20) FX.smokePuff(this.pos.x, this.pos.y + 1.5, this.pos.z, 0.05, 0.6);
    } else if (this.health < this.maxHealth * 0.35 && Math.random() < dt * 6) FX.smokePuff(this.pos.x, this.pos.y + 1.8, this.pos.z, 0.15, 0.4);
    if (this.failing && this.onGround) this.explode();
    // spin the prop / rotors
    const spin = this.kind === 'plane' ? (this.ai === 'flight' ? (this.flight.engineOn ? 1 : 0) : (this.driver && this.health > 0 ? 0.25 + this.throttle : this.spd > 1 ? 0.2 : 0)) : this.rotor;
    if (this.prop) this.prop.rotation.y += spin * 55 * dt;
    if (this.rotorObj) this.rotorObj.rotation.y += spin * 38 * dt;
    if (this.tailRotor) this.tailRotor.rotation.x += spin * 60 * dt;
    // rotor wash kicks up dust near the ground
    if (this.kind === 'heli' && this.rotor > 0.7 && this.altitude() < 12 && Math.random() < dt * 10) {
      FX.dustPuff(this.pos.x + rand(-5, 5), groundY(this.pos.x, this.pos.z, this.pos.y) + 0.2, this.pos.z + rand(-5, 5), 2);
    }
    this.sync();
  }
}

// ------------------------------------------------------------------ Verano Air scheduled flights
// Two routes: Verano International <-> Sawgrass Airstrip, and Verano International <-> Aeropuerto Ceniza.
const GATE_INTL = [118, 404, Math.PI / 2];
const GATE_INTL2 = [-30, 398, Math.PI / 2];
const GATE_GLADES = [228, -355, -Math.PI / 2];
const GATE_CZ = CZ_SPOTS.gate;
const GATE_INTL3 = [-100, 396, Math.PI / 2];
const GATE_ES = ES_SPOTS.gate;
const GATE_INTL4 = [-155, 398, Math.PI / 2];
const GATE_CSP = CSP_SPOTS.gate;
export const AIRFIELDS = {
  intl: { key: 'intl', name: 'Verano International', code: 'VRI', kiosk: [60, 320.6], arrive: [66, 321.6, Math.PI] },
  glades: { key: 'glades', name: 'Sawgrass Airstrip', code: 'SGK', kiosk: [203, -364.5], arrive: [198, -363.5, Math.PI] },
  ceniza: { key: 'ceniza', name: 'Aeropuerto Ceniza', code: 'CZA', kiosk: CZ_SPOTS.kiosk, arrive: CZ_SPOTS.arrive },
  esmeralda: { key: 'esmeralda', name: 'Aeropuerto Esmeralda', code: 'ESM', kiosk: ES_SPOTS.kiosk, arrive: ES_SPOTS.arrive },
  celeste: { key: 'celeste', name: 'Celeste Sky Port', code: 'CSP', kiosk: CSP_SPOTS.kiosk, arrive: CSP_SPOTS.arrive },
};
const W = (x, z, spd, o = {}) => ({ x, z, y: o.y ?? 0, spd, ...o });
const g = { ground: true };
const CY = CZ_RUNWAY.y, EY = ES_RUNWAY.y;
const ROUTES = {
  'intl>celeste': () => [
    W(-160, 412, 5, g), W(-178, 440, 6, g),
    W(-60, 440, 40, { ground: true, rotate: true }), W(60, 440, 44, { y: 18 }),
    // round the south of Verano, then west along the open water between Isla Esmeralda and Celeste
    W(220, 320, 50, { y: 60 }), W(120, 40, 55, { y: 95 }), W(-300, 60, 55, { y: 100 }), W(-900, 60, 55, { y: 110 }),
    W(-1450, 50, 52, { y: 100 }), W(-1700, -110, 48, { y: 70 }), W(-1690, -270, 44, { y: 40 }),
    W(-1760, -330, 40, { y: 22, approach: true }),
    W(-1890, -330, 30, { y: 1.2, align: -Math.PI / 2, touchdown: true }), W(-2240, -330, 4, { ground: true, brake: 6 }),
    W(-2250, -300, 5, g), W(-2110, -292, 6, g), W(GATE_CSP[0], GATE_CSP[1], 3, g),
  ],
  'celeste>intl': () => [
    W(-2080, -275, 5, g), W(-2060, -292, 6, g), W(-1862, -292, 7, g), W(-1846, -330, 4, g),
    W(-1990, -330, 40, { ground: true, rotate: true }), W(-2150, -330, 44, { y: 18 }),
    // out over the open sea, a right-hand turn south of the Sky Port, then east past Esmeralda's north shore
    W(-2450, -420, 50, { y: 60 }), W(-2330, -570, 52, { y: 90 }), W(-1900, -560, 55, { y: 110 }), W(-1760, 0, 55, { y: 110 }),
    W(-1500, 60, 55, { y: 110 }), W(-850, 40, 52, { y: 90 }), W(-560, 150, 50, { y: 75 }), W(-560, 360, 48, { y: 55 }),
    W(-430, 440, 42, { y: 36 }), W(-330, 440, 40, { y: 24, approach: true }),
    W(-176, 440, 30, { y: 1.2, align: Math.PI / 2, touchdown: true }), W(40, 440, 4, { ground: true, brake: 5 }),
    W(70, 418, 6, g), W(-120, 412, 6, g), W(GATE_INTL4[0], GATE_INTL4[1], 3, g),
  ],
  'intl>glades': () => [
    W(60, 412, 7, g), W(-150, 412, 8, g), W(-178, 440, 6, g),
    W(-60, 440, 40, { ground: true, rotate: true }), W(60, 440, 44, { y: 18 }),
    W(200, 330, 50, { y: 80 }), W(255, 170, 55, { y: 105 }), W(330, -160, 55, { y: 95 }),
    W(120, -470, 50, { y: 70 }), W(-140, -420, 44, { y: 40 }), W(-60, -340, 38, { y: 18, approach: true }),
    W(48, -340, 30, { y: 1.2, align: Math.PI / 2, touchdown: true }), W(185, -340, 4, { ground: true, brake: 6 }),
    W(228, -340, 6, g), W(GATE_GLADES[0], GATE_GLADES[1], 3, g),
  ],
  'glades>intl': () => [
    W(240, -340, 6, g), W(232, -340, 4, g), W(130, -340, 40, { ground: true, rotate: true }),
    W(20, -340, 44, { y: 20 }), W(-260, -200, 52, { y: 75 }), W(-340, 120, 55, { y: 95 }),
    W(-430, 340, 48, { y: 60 }), W(-330, 440, 40, { y: 26, approach: true }),
    W(-176, 440, 30, { y: 1.2, align: Math.PI / 2, touchdown: true }), W(40, 440, 4, { ground: true, brake: 5 }),
    W(80, 412, 7, g), W(GATE_INTL[0], GATE_INTL[1], 3, g),
  ],
  'intl>ceniza': () => [
    W(-60, 412, 7, g), W(-150, 412, 8, g), W(-178, 440, 6, g),
    W(-60, 440, 40, { ground: true, rotate: true }), W(60, 440, 44, { y: 18 }),
    // north of Gran Solana's towers (the Sky Tower stands on the runway's extended centre line)
    W(200, 330, 50, { y: 80 }), W(330, 180, 52, { y: 110 }), W(520, 215, 48, { y: 70 }), W(640, 290, 40, { y: 16 + CY, approach: true }),
    W(800, 290, 30, { y: 1.2 + CY, align: Math.PI / 2, touchdown: true }), W(1000, 290, 4, { ground: true, brake: 6 }),
    W(1035, 268, 6, g), W(GATE_CZ[0], GATE_CZ[1], 3, g),
  ],
  'intl>esmeralda': () => [
    W(-100, 412, 7, g), W(-150, 412, 8, g), W(-178, 440, 6, g),
    W(-60, 440, 40, { ground: true, rotate: true }), W(60, 440, 44, { y: 18 }),
    W(220, 320, 50, { y: 60 }), W(120, 40, 55, { y: 95 }), W(-260, -70, 55, { y: 90 }), W(-680, -110, 50, { y: 55 }),
    W(-900, -128, 40, { y: 20 + EY, approach: true }),
    W(-1078, -128, 30, { y: 1.2 + EY, align: -Math.PI / 2, touchdown: true }), W(-1290, -128, 4, { ground: true, brake: 6 }),
    W(-1300, -150, 6, g), W(-1215, -157, 5, g), W(GATE_ES[0], GATE_ES[1], 3, g),
  ],
  'esmeralda>intl': () => [
    W(-1215, -157, 6, g), W(-1440, -157, 7, g), W(-1462, -128, 4, g),
    W(-1330, -128, 40, { ground: true, rotate: true }), W(-1180, -128, 44, { y: 18 + EY }),
    W(-850, -60, 50, { y: 60 }), W(-560, 150, 52, { y: 75 }), W(-560, 360, 48, { y: 55 }),
    W(-430, 440, 42, { y: 36 }), W(-330, 440, 40, { y: 24, approach: true }),
    W(-176, 440, 30, { y: 1.2, align: Math.PI / 2, touchdown: true }), W(40, 440, 4, { ground: true, brake: 5 }),
    W(70, 418, 6, g), W(-60, 404, 5, g), W(GATE_INTL3[0], GATE_INTL3[1], 3, g),
  ],
  'ceniza>intl': () => [
    W(1110, 262, 6, g), W(1150, 280, 5, g), W(1160, 290, 4, g),
    W(1040, 290, 40, { ground: true, rotate: true }), W(920, 290, 44, { y: 18 + CY }),
    W(700, 250, 50, { y: 80 }), W(520, 180, 55, { y: 110 }), W(300, 170, 55, { y: 110 }), W(150, 240, 52, { y: 95 }),
    W(-200, 250, 48, { y: 80 }), W(-460, 360, 42, { y: 45 }), W(-330, 440, 40, { y: 22, approach: true }),
    W(-176, 440, 30, { y: 1.2, align: Math.PI / 2, touchdown: true }), W(40, 440, 4, { ground: true, brake: 5 }),
    W(70, 418, 6, g), W(10, 404, 5, g), W(GATE_INTL2[0], GATE_INTL2[1], 3, g),
  ],
};
class Flight {
  // a: home airfield, b: the other one; gates: {field: [x, z, heading]}
  constructor(num, a, b, gates, timer = 50) {
    this.num = num;
    this.a = a; this.b = b; this.gates = gates;
    this.at = a;
    this.state = 'boarding';
    this.timer = timer;
    this.engineOn = false;
    this.spawnPlane();
  }
  spawnPlane() {
    const gt = this.gates[this.at];
    this.plane = new Aircraft('plane', gt[0], gt[1], gt[2], { color: 0xf4f4f2, stripe: this.b === 'ceniza' ? 0xd8462b : this.b === 'esmeralda' ? 0x1f9e7a : this.b === 'celeste' ? 0x7b4fd0 : 0x1d5fa8, airliner: true });
    this.plane.ai = 'flight'; this.plane.flight = this;
  }
  get dest() { return this.at === this.a ? this.b : this.a; }
  serves(field) { return field === this.a || field === this.b; }
  status() {
    const mm = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    if (this.state === 'boarding') return { from: this.at, to: this.dest, text: this.timer < 15 ? 'FINAL CALL' : 'BOARDING', eta: mm(this.timer) };
    if (this.state === 'grounded') return { from: this.at, to: this.dest, text: 'DELAYED', eta: mm(this.timer) };
    return { from: this.dest === this.a ? this.b : this.a, to: this.dest, text: this.landed ? 'LANDED' : 'IN FLIGHT', eta: '--' };
  }
  step(dt) {
    const p = this.plane;
    if (this.state === 'boarding') {
      this.engineOn = this.timer < 8;
      p.spd = 0; p.vx = p.vz = 0;
      this.timer -= dt;
      if (this.timer <= 0) { this.state = 'flying'; this.landed = false; p.route = ROUTES[this.at + '>' + this.dest](); p.wi = 0; this.engineOn = true; }
      return;
    }
    const wp = p.route[p.wi];
    if (wp && wp.touchdown && p.pos.y < groundY(p.pos.x, p.pos.z, p.pos.y + 3) + 2.5) this.landed = true;
    if (p.followRoute(dt)) {
      this.at = this.dest; this.state = 'boarding'; this.timer = 60; this.engineOn = false;
      const pas = p.seats[1];
      if (pas === G.player) {
        pas.exitVehicle();
        const a = AIRFIELDS[this.at].arrive;
        pas.pos.set(a[0], groundY(a[0], a[1]), a[1]); pas.heading = a[2]; G.camYaw = a[2];
        UI.notify(`Welcome to <b>${AIRFIELDS[this.at].name}</b>. Thank you for flying Verano Air.`, 5000);
      }
    }
  }
  // the passenger skips the flight: jump to final approach
  skip() {
    const p = this.plane;
    if (this.state !== 'flying') return;
    const i = p.route.findIndex((w) => w.approach);
    if (i < 0 || p.wi > i) return;
    const prev = p.route[i - 1], w = p.route[i];
    p.pos.set(prev.x, prev.y, prev.z); p.wi = i; p.spd = 45; p.vy = 0;
    p.heading = Math.atan2(w.x - prev.x, w.z - prev.z);
    G.camYaw = p.heading;
  }
}

// ------------------------------------------------------------------ setup + per-frame management
let boardTex, boardCtx, boardT = 0;
export function initAircraft() {
  G.aircraft = G.aircraft || [];
  const colors = [0xe8e6e0, 0xc23b22, 0x1d4f8c, 0xe0b020, 0x2f6b3a];
  AIRPORT.planeSpots.forEach(([x, z, h], i) => new Aircraft('plane', x, z, h, { color: colors[i % colors.length] }));
  AIRPORT.heliSpots.forEach(([x, z, h], i) => {
    if (i === 2) { const ph = new Aircraft('heli', x, z, h, { police: true }); ph.home = [x, z]; ph.ai = 'police'; ph.parkedPad = true; G.policeHeli = ph; }
    else new Aircraft('heli', x, z, h, { color: i ? 0x111214 : 0xc23b22, stripe: 0xd8d8d8 });
  });
  // one light plane waits at the Sawgrass strip too, and a few on Cayo Ceniza
  new Aircraft('plane', 150, -352, -Math.PI / 2, { color: 0x2b6e8a, stripe: 0xf0c419 });
  CZ_SPOTS.planes.forEach(([x, z, h], i) => new Aircraft('plane', x, z, h, { color: i ? 0x55603f : 0xf0e6d0, stripe: i ? 0x222222 : 0xd8462b }));
  CZ_SPOTS.helis.forEach(([x, z, h], i) => new Aircraft('heli', x, z, h, { color: i ? 0x55603f : 0x1d6a8c, stripe: 0xf0c419 }));
  // Isla Esmeralda: private jets and a resort helicopter
  ES_SPOTS.planes.forEach(([x, z, h], i) => { const a = new Aircraft('plane', x, z, h, { color: i ? 0x1a1a1a : 0xf4f4f2, stripe: i ? 0xd9b45a : 0x1f9e7a }); a.pos.y = groundY(x, z, 10); });
  // Celeste Sky Port: two light planes in the maintenance hangars
  CSP_SPOTS.planes.forEach(([x, z, h], i) => new Aircraft('plane', x, z, h, { color: i ? 0x2a2f45 : 0xf4f4f2, stripe: i ? 0xd9b45a : 0x7b4fd0 }));
  ES_SPOTS.helis.forEach(([x, z, h]) => { const a = new Aircraft('heli', x, z, h, { color: 0xf4f4f2, stripe: 0x1f9e7a }); a.pos.y = groundY(x, z, 10); });
  G.flights = [
    new Flight('VA ' + (100 + Math.floor(Math.random() * 400)), 'intl', 'glades', { intl: GATE_INTL, glades: GATE_GLADES }, 50),
    new Flight('VA ' + (500 + Math.floor(Math.random() * 400)), 'intl', 'ceniza', { intl: GATE_INTL2, ceniza: GATE_CZ }, 85),
    new Flight('VA ' + (900 + Math.floor(Math.random() * 99)), 'intl', 'esmeralda', { intl: GATE_INTL3, esmeralda: GATE_ES }, 120),
    new Flight('VA ' + (40 + Math.floor(Math.random() * 59)), 'celeste', 'intl', { celeste: GATE_CSP, intl: GATE_INTL4 }, 70),
  ];
  G.AIRFIELDS = AIRFIELDS;
  // departures boards
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  boardCtx = c.getContext('2d'); boardTex = new THREE.CanvasTexture(c); boardTex.colorSpace = THREE.SRGBColorSpace;
  const bm = new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false });
  const b1 = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), bm); b1.position.set(100, 5, 319.75); G.scene.add(b1);
  const b2 = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), bm); b2.position.set(214, 2.6, -365.85); G.scene.add(b2);
  { const [ex, ez] = ES_SPOTS.board; const b4 = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), bm); b4.position.set(ex, groundY(ex, ez) + 4.4, ez); b4.rotation.y = Math.PI; G.scene.add(b4); }
  { const [cx, cz] = CSP_SPOTS.board; const b5 = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), bm); b5.position.set(cx, 5.2, cz + 0.45); G.scene.add(b5); }
  const [bx, bz] = CZ_SPOTS.board;
  const b3 = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), bm); b3.position.set(bx, groundY(bx, bz) + 4.2, bz - 1.9); b3.rotation.y = Math.PI; G.scene.add(b3);
  drawBoard();
  // ticket kiosks
  const km = new THREE.MeshStandardMaterial({ color: 0x1d5fa8, roughness: 0.4, metalness: 0.3 });
  const scr = new THREE.MeshStandardMaterial({ color: 0x9fd0ff, emissive: 0x4aa3ff, emissiveIntensity: 1.2 });
  for (const f of Object.values(AIRFIELDS)) {
    const [x, z] = f.kiosk, y = groundY(x, z);
    const face = f.key === 'ceniza' || f.key === 'esmeralda' ? -1 : 1;
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.6), km); k.position.set(x, y + 0.8, z); k.castShadow = true; G.scene.add(k);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.5), scr); s.position.set(x, y + 1.3, z + 0.31 * face); if (face < 0) s.rotation.y = Math.PI; G.scene.add(s);
    G.static.add({ minX: x - 0.45, maxX: x + 0.45, minZ: z - 0.3, maxZ: z + 0.3, minY: y, maxY: y + 1.6 });
    (G.kiosks || (G.kiosks = [])).push({ x, z, r: 2.2, label: 'Buy a plane ticket', open: () => openTickets(f) });
  }
}
function drawBoard() {
  const c = boardCtx;
  c.fillStyle = '#0b0f14'; c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#f0c419'; c.font = 'bold 30px monospace'; c.fillText('DEPARTURES', 16, 40);
  c.fillStyle = '#7f8a96'; c.font = '18px monospace'; c.fillText('FLIGHT  FROM  TO    STATUS      TIME', 16, 76);
  let y = 112;
  for (const fl of G.flights) {
    const s = fl.status();
    c.fillStyle = '#e8eef4'; c.font = 'bold 22px monospace';
    c.fillText(`${fl.num.padEnd(7)} ${AIRFIELDS[s.from].code}   ${AIRFIELDS[s.to].code}   `, 16, y);
    c.fillStyle = s.text === 'FINAL CALL' ? '#ff6b4a' : s.text === 'BOARDING' ? '#5be37d' : '#f0c419';
    c.fillText(s.text.padEnd(11) + ' ' + s.eta, 290 - 4, y);
    y += G.flights.length > 3 ? 30 : 36;
  }
  c.fillStyle = '#7f8a96'; c.font = '16px monospace'; c.fillText('Tickets at the blue kiosks  •  Charter flights any time', 16, 236);
  boardTex.needsUpdate = true;
}
function openTickets(field) {
  const items = () => {
    const list = [];
    for (const fl of G.flights) {
      if (!fl.serves(field.key)) continue;
      const s = fl.status();
      const here = fl.state === 'boarding' && fl.at === field.key;
      const other = AIRFIELDS[fl.a === field.key ? fl.b : fl.a];
      list.push({ name: `${fl.num} to ${other.name}`, note: here ? `boarding, departs in ${s.eta}` : `next departure from here later (${s.text.toLowerCase()})`, price: 150, kind: 'custom',
        disabled: here ? null : 'That flight is not boarding here right now. Check the departures board.',
        buy: () => { boardFlight(fl); } });
    }
    for (const other of Object.values(AIRFIELDS)) if (other.key !== field.key) list.push({ name: `Private charter to ${other.name}`, note: 'leave right now', price: other.key === 'ceniza' || field.key === 'ceniza' || other.key === 'esmeralda' || field.key === 'esmeralda' ? 1200 : 900, kind: 'custom', buy: () => { charter(other); } });
    list.push({ name: field.key === 'ceniza' ? 'Scenic helicopter tour of the volcano' : field.key === 'esmeralda' ? 'Scenic helicopter tour of Isla Esmeralda' : field.key === 'celeste' ? 'Helicopter tour round Torre Celeste' : 'Scenic helicopter tour of Verano', note: '2 minutes, lands back here', price: 400, kind: 'custom', buy: () => { tour(field); } });
    return list;
  };
  UI.openShop({ type: 'kiosk', kiosk: field.kiosk, info: { title: 'VERANO AIR', sub: 'TICKETS', items, hint: 'Number keys or click  •  E / Esc to close', greet: [] } });
}
function boardFlight(fl) {
  UI.closeMenu();
  const P = G.player;
  if (fl.plane.seats[1]) { UI.notify('The flight is full.'); return false; }
  P.enterVehicle(fl.plane, 1);
  UI.notify(`Boarded <b>${fl.num}</b>. Sit back and relax. <b>Space</b> skips ahead to the landing.`, 6000);
  return true;
}
function fade(then) {
  const el = document.getElementById('fade');
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 700);
}
function charter(dest) {
  UI.closeMenu();
  fade(() => {
    const P = G.player, a = dest.arrive;
    P.pos.set(a[0], groundY(a[0], a[1], 20), a[1]); P.heading = a[2]; G.camYaw = a[2];
    UI.notify(`Your charter landed at <b>${dest.name}</b>.`, 5000);
  });
}
function tour(field) {
  UI.closeMenu();
  const P = G.player, k = field.kiosk;
  const off = field.key === 'intl' ? 12 : field.key === 'celeste' ? 30 : field.key === 'ceniza' || field.key === 'esmeralda' ? -14 : -12;
  const h = new Aircraft('heli', k[0] + 12, k[1] + off, 0, { color: 0xf0c419, stripe: 0x111111 });
  h.rotor = 1; h.ai = 'flight';
  const sx = h.pos.x, sz = h.pos.z, gy = h.pos.y;
  const r = field.key === 'celeste'
    ? [W(sx, sz, 2, { y: gy + 30 }), W(-2365, 300, 26, { y: 180, turn: 0.9 }), W(-2240, 440, 22, { y: 300, turn: 0.9 }), W(-2365, 570, 22, { y: 380, turn: 0.9 }), W(-2490, 440, 22, { y: 460, turn: 0.9 }),
      W(-2365, 300, 24, { y: 300, turn: 0.9 }), W(-2000, 0, 28, { y: 120, turn: 0.9 }), W(sx, sz + 3, 12, { y: gy + 25, turn: 0.9 }), W(sx, sz, 2, { y: gy + 0.5, turn: 0.9 })]
    : field.key === 'esmeralda'
    ? [W(sx, sz, 2, { y: gy + 30 }), W(-1200, -370, 26, { y: 130, turn: 0.9 }), W(-1020, -760, 26, { y: 150, turn: 0.9 }), W(-700, -680, 26, { y: 90, turn: 0.9 }),
      W(-540, -420, 28, { y: 60, turn: 0.9 }), W(-900, -200, 28, { y: 70, turn: 0.9 }), W(sx, sz + 3, 12, { y: gy + 25, turn: 0.9 }), W(sx, sz, 2, { y: gy + 0.5, turn: 0.9 })]
    : field.key === 'ceniza'
    ? [W(sx, sz, 2, { y: gy + 30 }), W(1020, -70, 26, { y: 150, turn: 0.9 }), W(1300, 60, 26, { y: 70, turn: 0.9 }), W(940, -420, 28, { y: 60, turn: 0.9 }),
      W(650, 0, 28, { y: 70, turn: 0.9 }), W(sx, sz + 3, 12, { y: gy + 25, turn: 0.9 }), W(sx, sz, 2, { y: gy + 0.5, turn: 0.9 })]
    : [W(sx, sz, 2, { y: 30 }), W(0, 0, 26, { y: 110, turn: 0.9 }), W(380, 0, 26, { y: 80, turn: 0.9 }), W(0, -480, 28, { y: 70, turn: 0.9 }),
      W(-200, -200, 28, { y: 90, turn: 0.9 }), W(sx, sz + 3, 12, { y: 25, turn: 0.9 }), W(sx, sz, 2, { y: 0.5, turn: 0.9 })];
  h.route = r; h.wi = 0;
  h.flight = { engineOn: true, step: (dt) => { if (h.followRoute(dt)) { if (h.seats[1] === G.player) G.player.exitVehicle(); h.ai = null; h.rotor = 0.9; h.stolen = true; } } };
  P.enterVehicle(h, 1);
  UI.notify('Enjoy the tour! (E to bail out with a parachute)', 5000);
}

// player gets into an aircraft (E)
export function enterAircraft(v) {
  const P = G.player;
  if (v.ai === 'flight' && v.flight && v.flight.state === 'boarding') {
    if (G.money < 150) { UI.notify('A ticket costs $150. Buy one at the blue kiosk.'); return; }
    // walking up to the plane at the gate = boarding without a ticket: the crew takes payment
    G.money -= 150; SFX.cash();
    boardFlight(v.flight);
    return;
  }
  if (v.ai === 'flight') { UI.notify("You can't get into a moving airliner."); return; }
  if (v.ai === 'police' && v.parkedPad) { v.ai = null; v.parkedPad = false; G.policeHeli = null; }
  if (!v.stolen && !v.owned) {
    v.stolen = true;
    Wanted.crime('stealAircraft');
    UI.notify(v.police ? 'You stole the <b>police helicopter</b>!' : `You stole a <b>${v.kind === 'plane' ? 'plane' : 'helicopter'}</b>! Airport security is calling it in.`, 4500);
  }
  P.enterVehicle(v, 0);
  v.ai = null;
  if (v.kind === 'plane') UI.notify('<b>Plane:</b> W/S throttle • A/D bank • Space pull up • Shift dive • reach ~120 km/h, then pull up to take off', 9000);
  else UI.notify('<b>Helicopter:</b> Space climb • Shift descend • W/S tilt forward/back • A/D turn. The rotor needs a few seconds to spin up.', 9000);
}

let respawnT = 0;
export function updateAircraft(dt) {
  for (const a of G.aircraft) a.update(dt);
  for (const f of G.flights) {
    // hijacked or destroyed: Verano Air brings in a replacement plane after a while
    if (f.state !== 'grounded' && (f.plane.dead || f.plane.ai !== 'flight')) {
      f.state = 'grounded'; f.timer = 90;
    }
    if (f.state === 'grounded') {
      f.timer -= dt;
      if (f.timer <= 0) { f.state = 'boarding'; f.timer = 60; f.spawnPlane(); }
    }
  }
  // the police helicopter launches from its pad at 3 stars
  const ph = G.policeHeli;
  if (Wanted.stars >= 3) {
    if (ph && ph.parkedPad && !ph.dead) { ph.parkedPad = false; ph.returning = false; UI.notify('A <b>police helicopter</b> is on its way.', 3500); }
    if (!ph || ph.dead) {
      respawnT -= dt;
      if (respawnT <= 0) {
        respawnT = 60;
        const pad = AIRPORT.heliSpots[2];
        const n = new Aircraft('heli', pad[0], pad[1], pad[2], { police: true });
        n.home = [pad[0], pad[1]]; n.ai = 'police'; n.rotor = 0.5; G.policeHeli = n;
        UI.notify('Another <b>police helicopter</b> is in the air.', 3500);
      }
    }
  }
  boardT -= dt;
  if (boardT <= 0) { boardT = 1; drawBoard(); }
}

// collisions between parked aircraft and cars / walkers (they're solid on the ground)
export function aircraftBlocking() {
  for (const a of G.aircraft) {
    if (!a.onGround || a.inWater) continue;
    const r = a.radius + 1.2;
    for (const v of G.vehicles) {
      const dx = v.pos.x - a.pos.x, dz = v.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d < r + 1 && d > 0.01 && Math.abs(v.pos.y - a.pos.y) < 2) {
        const push = (r + 1 - d);
        v.pos.x += dx / d * push; v.pos.z += dz / d * push;
        const vn = v.vx * dx / d + v.vz * dz / d;
        if (vn < 0) { v.vx -= vn * dx / d * 1.3; v.vz -= vn * dz / d * 1.3; if (-vn > 4) v.damageAt(v.pos.x - dx / d * 2, v.pos.y + 0.8, v.pos.z - dz / d * 2, dx / d, dz / d, -vn, null); }
      }
    }
    for (const p of G.activePeople || G.people) {
      if (p.vehicle) continue;
      const dx = p.pos.x - a.pos.x, dz = p.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d < a.radius + 0.3 && d > 0.01 && Math.abs(p.pos.y - a.pos.y) < 2.5) { const k = (a.radius + 0.3 - d) / d; p.pos.x += dx * k; p.pos.z += dz * k; }
    }
  }
}
