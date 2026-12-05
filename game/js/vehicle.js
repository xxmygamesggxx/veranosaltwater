// Cars: driving physics, crash deformation, fire/explosions, AI traffic and police driving
import * as THREE from 'three';
import { G, rand, pick, clamp, lerp, wrapAngle, approach, toLocal, toWorld, alert } from './game.js';
import { makeCarModel, CAR_COLORS, BURNT_MAT } from './assets.js';
import { bridgeAt, groundY, isWater, onBridge, nodes, laneEnd, laneStart, nearestNode, findPath, WATER_Y, parkedSpots, spawnPoints } from './world.js';
import { circleAABB, losClear } from './physics.js';
import { FX } from './effects.js';
import { SFX } from './audio.js';
import { Wanted } from './wanted.js';
import { Person } from './people.js';

const CIRCLES = [-1.45, 0, 1.45];
const CR = 0.95;
const tmpBoxes = [];

function hash3(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}
function camDist(x, z) { const c = G.camera.position; return Math.hypot(c.x - x, c.z - z); }

// Car models: performance + price. All share the wheelbase, so collision and dents work the same.
export const CAR_MODELS = {
  sedan: { name: 'Marlow Sedan', asset: 'car', price: 6500, accel: 11.5, top: 46, grip: 7.5, mass: 1400, hp: 1000, blurb: 'Reliable four-door' },
  suv: { name: 'Bulwark XL', asset: 'suv', price: 12000, accel: 10, top: 42, grip: 7, mass: 2100, hp: 1600, blurb: 'Heavy, tough, rams well' },
  sports: { name: 'Kestrel GT', asset: 'sports', price: 28000, accel: 17, top: 64, grip: 9.5, mass: 1250, hp: 800, blurb: 'Fast, grippy, fragile' },
  muscle: { name: 'Brawler V8', asset: 'muscle', price: 22000, accel: 16, top: 58, grip: 6.8, mass: 1600, hp: 1100, blurb: 'Loud, fast in a line, loose in the corners', seat: [-0.25, -0.5] },
  super: { name: 'Vireo Stradale', asset: 'super', price: 95000, accel: 20, top: 74, grip: 10.5, mass: 1300, hp: 850, blurb: 'The fastest thing on four wheels', seat: [-0.48, -0.13] },
  van: { name: 'Haulmark Van', asset: 'van', price: 9000, accel: 8.5, top: 38, grip: 6.5, mass: 2400, hp: 1700, blurb: 'Slow, roomy, nobody looks twice', seat: [-0.08, 1.15] },
  pickup: { name: 'Ranchero 2500', asset: 'pickup', price: 15000, accel: 11, top: 46, grip: 7.2, mass: 2200, hp: 1600, blurb: 'Lifted pickup, eats curbs for breakfast', seat: [-0.08, 0.27] },
  taxi: { name: 'Verano Cab', asset: 'taxi', price: 7500, accel: 11.5, top: 46, grip: 7.5, mass: 1400, hp: 1000, blurb: 'Retired taxi, still has the sign', color: 0xf2c200 },
  police: { name: 'Police Cruiser', asset: 'police', price: 0, accel: 13, top: 54, grip: 8, mass: 1500, hp: 1200 },
  guardia: { name: 'Guardia Patrol', asset: 'suv', price: 0, accel: 12.5, top: 50, grip: 8, mass: 2000, hp: 1700, color: 0x2f5a2c, lightbar: true },
  swat: { name: 'SWAT Van', asset: 'van', price: 0, accel: 10, top: 46, grip: 7, mass: 3200, hp: 3200, color: 0x15171c, lightbar: true, seat: [-0.08, 1.15] },
  ambulance: { name: 'Ambulance', asset: 'van', price: 0, accel: 10, top: 48, grip: 7, mass: 2600, hp: 1800, color: 0xf2f2ee, lightbar: true, seat: [-0.08, 1.15] },
  armored: { name: 'Armored Truck', asset: 'van', price: 0, accel: 7.5, top: 38, grip: 6.5, mass: 4200, hp: 5200, color: 0x5d646b, seat: [-0.08, 1.15] },
  dirtbike: { name: 'Trailcat 450', asset: 'bike', price: 6000, accel: 16, top: 52, grip: 8.5, mass: 260, hp: 500, blurb: 'Two wheels, all terrain, no roof', bike: true },
};
// a red/blue light bar for emergency vans and SUVs that don't have one modelled
function addLightBar(model) {
  // sit on the roof: the highest point of the body, near the middle
  const box = new THREE.Box3();
  for (const m of model.deform) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
  const y = box.max.y + 0.07, z = (box.min.z + box.max.z) / 2;
  const mk = (hex, x) => {
    const m = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.6 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.22), m); b.position.set(x, y, z);
    model.root.add(b); return m;
  };
  model.red = mk(0xff2020, 0.3); model.blue = mk(0x2040ff, -0.3);
}
// a procedural dirt bike (no asset needed): frame, tank, seat, bars, two knobby wheels
function makeBikeModel(color) {
  const root = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.3 });
  const black = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.35, metalness: 0.8 });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; root.add(m); return m; };
  const body = add(new THREE.BoxGeometry(0.32, 0.32, 1.1), paint, 0, 0.78, 0.1);
  add(new THREE.BoxGeometry(0.3, 0.12, 0.8), black, 0, 0.98, -0.35);              // seat
  add(new THREE.BoxGeometry(0.22, 0.3, 0.5), steel, 0, 0.5, 0.05);                 // engine
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.8), steel, 0, 0.8, 0.85, -0.35);    // fork
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.7), black, 0, 1.18, 0.72, 0).rotation.z = Math.PI / 2; // bars
  add(new THREE.BoxGeometry(0.28, 0.05, 0.5), paint, 0, 0.92, 1.0);                // front fender
  const headM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2c0, emissiveIntensity: 4 });
  add(new THREE.BoxGeometry(0.16, 0.12, 0.05), headM, 0, 1.0, 1.05);
  const tailM = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2020, emissiveIntensity: 2 });
  add(new THREE.BoxGeometry(0.12, 0.06, 0.04), tailM, 0, 0.95, -0.78);
  const wheels = [];
  const tire = new THREE.TorusGeometry(0.3, 0.1, 8, 18); tire.rotateY(Math.PI / 2);
  for (const [z, front] of [[1.0, 1], [-0.75, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(0, 0.4, z);
    const spin = new THREE.Mesh(tire, black); spin.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 10).rotateZ(Math.PI / 2), steel); spin.add(hub);
    pivot.add(spin); root.add(pivot);
    wheels.push({ pivot, spin, flip: false, front });
  }
  for (const m of [body]) m.userData.orig = m.geometry.attributes.position.array.slice();
  return { root, deform: [body], body, glass: null, tail: tailM, head: headM, red: null, blue: null, wheels, paintMat: paint };
}
export const DEALER_MODELS = ['sedan', 'taxi', 'van', 'suv', 'pickup', 'muscle', 'sports', 'super'];
export function randomModel() {
  if (G.supercarKeys && Math.random() < 0.006) return pick(G.supercarKeys);   // a rare supercar sighting
  const r = Math.random();
  return r < 0.4 ? 'sedan' : r < 0.58 ? 'suv' : r < 0.68 ? 'taxi' : r < 0.77 ? 'van' : r < 0.86 ? 'pickup' : r < 0.93 ? 'muscle' : r < 0.985 ? 'sports' : 'super';
}

export class Vehicle {
  constructor(x, z, heading, { police = false, color, model } = {}) {
    this.police = police;
    this.modelKey = police ? (model && CAR_MODELS[model] && CAR_MODELS[model].lightbar ? model : 'police') : (model || 'sedan');
    this.spec = CAR_MODELS[this.modelKey];
    this.color = color ?? this.spec.color ?? pick(CAR_COLORS);
    this.up = { engine: 0, armor: 0, nitro: false };
    this.nitro = 1;
    if (this.spec.bike) {
      this.model = makeBikeModel(this.color); this.isBike = true;
      this.seatPos = [[0, 0.32, -0.3], [0, 0.42, -0.85]]; this.exitSide = 0.9;
    } else {
      this.model = makeCarModel(this.modelKey === 'police', this.color, this.spec.asset);
      if (this.spec.lightbar) addLightBar(this.model);
      if (this.spec.kit && G.addKit) G.addKit(this.model, this.spec);
    }
    this.glassCol = this.model.glass ? this.model.glass.color.clone() : null;
    this.root = this.model.root;
    G.scene.add(this.root);
    // on a bridge, start on the deck (a y = 0 lookup misses decks higher than 2.5 m and drops the car in the sea)
    this.pos = new THREE.Vector3(x, groundY(x, z, bridgeAt(x, z) ? 60 : 0), z);
    this.heading = heading;
    this.vx = 0; this.vz = 0; this.vy = 0; this.omega = 0;
    this.mass = this.spec.mass; this.I = this.mass * (4.6 ** 2 + 1.9 ** 2) / 12;
    this.maxHealth = this.spec.hp;
    this.health = this.spec.hp; this.dead = false; this.burnT = 0; this.inWater = false;
    this.seats = [null, null];
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    this.steerAngle = 0; this.spin = 0; this.pitch = 0; this.roll = 0;
    this.ai = null; this.parked = false; this.alarm = 0; this.sirenOn = false;
    this.slip = 0; this.accel = 0; this.latAcc = 0; this.smokeT = 0; this.hornT = 0;
    this.stuckT = 0; this.reverseT = 0; this.revSteer = 1; this.path = null; this.pathT = 0; this.pathIdx = 0;
    this.blockedT = 0; this.losT = 0; this.los = false; this.lastHitBy = null;
    G.vehicles.push(this);
    this.syncModel(0);
  }
  get driver() { return this.seats[0]; }
  armorMul() { return 1 - 0.18 * this.up.armor; }
  // fix all damage: health, dents, lights, glass
  repair() {
    this.health = this.maxHealth;
    for (const m of this.model.deform) {
      const p = m.geometry.attributes.position;
      p.array.set(m.userData.orig); p.needsUpdate = true;
      m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
    }
    const g = this.model.glass;
    if (g) { g.color.copy(this.glassCol); g.opacity = 0.42; g.roughness = 0.04; }
    if (this.model.head) this.model.head.emissiveIntensity = 4;
    this.burnT = 0;
  }
  // new paint colour (vertex colours of the baked body)
  respray(hex) {
    if (this.model.paintMat) { this.model.paintMat.color.set(hex); this.color = hex; return; }
    const col = this.model.body.geometry.attributes.color, a = col.array;
    const from = new THREE.Color(this.color), to = new THREE.Color(hex);
    for (let i = 0; i < a.length; i += 3) {
      if (Math.abs(a[i] - from.r) < 1e-4 && Math.abs(a[i + 1] - from.g) < 1e-4 && Math.abs(a[i + 2] - from.b) < 1e-4) { a[i] = to.r; a[i + 1] = to.g; a[i + 2] = to.b; }
    }
    col.needsUpdate = true;
    // the roof (cabin) is a separate cloned mesh coloured by its material
    for (const m of this.model.deform) if (m.material && m.material.name === 'Paint') m.material.color.set(hex);
    this.color = hex;
  }
  speed() { return Math.hypot(this.vx, this.vz); }
  fwdSpeed() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }

  remove() {
    G.scene.remove(this.root);
    for (const p of this.seats) if (p && p !== G.player) p.remove();
    const i = G.vehicles.indexOf(this);
    if (i >= 0) G.vehicles.splice(i, 1);
    this.removed = true;
  }

  // -------------------------------------------------------------- physics
  physics(dt) {
    if (!(dt > 0) || this.towed) return;
    const inp = this.input;
    const h = this.heading, s = Math.sin(h), c = Math.cos(h);
    const fx = s, fz = c, rx = -c, rz = s; // forward / right
    let vLong = this.vx * fx + this.vz * fz;
    let vLat = this.vx * rx + this.vz * rz;
    const gy = groundY(this.pos.x, this.pos.z, this.pos.y);
    const grounded = this.pos.y <= gy + 0.08;
    const canDrive = !this.dead && !this.inWater && this.health > 0 && this.driver && !this.driver.dead;
    const maxSteer = lerp(0.62, 0.16, clamp(Math.abs(vLong) / 40, 0, 1));
    this.steerAngle = approach(this.steerAngle, (canDrive ? inp.steer : 0) * maxSteer, dt * 3.2);
    let acc = 0;
    // nitro: hold Shift while driving a car with a nitro kit
    const boosting = canDrive && this.up.nitro && inp.nitro && inp.throttle > 0 && this.nitro > 0.02 && grounded;
    if (this.up.nitro) this.nitro = clamp(this.nitro + (boosting ? -0.28 : 0.07) * dt, 0, 1);
    this.boosting = boosting;
    const eng = 1 + 0.13 * this.up.engine;
    const accel = this.spec.accel * eng * (boosting ? 1.7 : 1);
    const top = this.spec.top * (1 + 0.07 * this.up.engine) * (boosting ? 1.3 : 1);
    if (grounded && !this.inWater) {
      if (canDrive) {
        if (inp.throttle > 0) acc += inp.throttle * accel * (1 - clamp(vLong / top, 0, 1)) * (vLong < -0.5 ? 2 : 1);
        if (inp.brake > 0) {
          if (vLong > 0.6) acc -= inp.brake * 18;
          else acc -= inp.brake * 6 * (1 - clamp(-vLong / 13, 0, 1));
        }
      } else if (inp.brake > 0 || !this.driver) acc -= Math.sign(vLong) * Math.min(Math.abs(vLong) / dt, 3);
      acc -= vLong * 0.04 + vLong * Math.abs(vLong) * 0.0022;
      if ((!inp.throttle || !canDrive) && !inp.brake) acc -= Math.sign(vLong) * Math.min(Math.abs(vLong) / dt, 0.9);
      if (inp.handbrake && canDrive) acc -= Math.sign(vLong) * Math.min(Math.abs(vLong) / dt, 5);
      // hills (Cayo Ceniza): gravity along the slope
      if (this.pos.x > 540 || (this.pos.x < -400 && this.pos.z > 700)) {
        const y = this.pos.y + 1;
        const dh = (groundY(this.pos.x + s * 1.5, this.pos.z + c * 1.5, y) - groundY(this.pos.x - s * 1.5, this.pos.z - c * 1.5, y)) / 3;
        if (Math.abs(dh) < 1.2) acc -= 9.8 * dh * 0.85;
      }
      vLong += acc * dt;
      const grip = inp.handbrake && canDrive ? 1.4 : this.spec.grip;
      this.slip = Math.abs(vLat);
      vLat *= Math.exp(-grip * dt);
      const targetOmega = -this.steerAngle * vLong / 2.7 * (inp.handbrake && canDrive ? 1.5 : 1);
      const yawRate = inp.handbrake && canDrive ? 2.5 : 7;
      this.omega += (targetOmega - this.omega) * Math.min(1, yawRate * dt);
    } else {
      this.slip = 0;
      const k = Math.exp(-(this.inWater ? 1.5 : 0.05) * dt);
      vLong *= k; vLat *= k; this.omega *= k;
    }
    this.accel = acc;
    this.latAcc = vLat * 2 + this.omega * vLong;
    this.vx = fx * vLong + rx * vLat;
    this.vz = fz * vLong + rz * vLat;
    this.heading = wrapAngle(this.heading + this.omega * dt);
    this.pos.x += this.vx * dt;
    this.pos.z += this.vz * dt;
    // vertical
    const ng = groundY(this.pos.x, this.pos.z, this.pos.y);
    // follow gentle downhill slopes (bridge ramps) instead of hopping off them
    if (this.vy === 0 && grounded && this.pos.y > ng && this.pos.y - ng < 0.25 + Math.abs(vLong) * dt * 0.3) this.pos.y = ng;
    if (this.pos.y > ng + 0.02 || this.vy > 0) {
      this.vy -= 20 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= ng) {
        if (this.vy < -7) this.damageAt(this.pos.x, this.pos.y, this.pos.z, 0, 0, -this.vy * 0.8, null, true);
        this.pos.y = ng; this.vy = 0;
      }
    } else {
      this.pos.y = ng - this.pos.y > 0.4 ? this.pos.y + (ng - this.pos.y) * Math.min(1, dt * 12) : ng;
      this.vy = 0;
    }
    // water
    if (!this.inWater && isWater(this.pos.x, this.pos.z, this.pos.y) && this.pos.y < WATER_Y + 0.3) {
      this.inWater = true; this.sinkT = 0;
      SFX.splash(camDist(this.pos.x, this.pos.z));
      for (let i = 0; i < 30; i++) FX.dust.emit(this.pos.x, WATER_Y, this.pos.z, rand(-3, 3), rand(2, 6), rand(-3, 3), 1, 0.8, 0.9, 1, 0.9);
    }
    if (this.inWater) {
      this.sinkT += dt;
      this.vy = 0;
      this.pos.y = Math.max(WATER_Y - 3, WATER_Y - 0.3 - this.sinkT * 0.35);
    }
  }

  collideStatic() {
    if (this.towed) return;
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    for (const lz of CIRCLES) {
      const cx = this.pos.x + s * lz, cz = this.pos.z + c * lz;
      G.static.query(cx - CR, cz - CR, cx + CR, cz + CR, tmpBoxes);
      for (const b of tmpBoxes) {
        if (b.maxY <= this.pos.y + 0.35 || b.minY >= this.pos.y + 1.4) continue;
        const hit = circleAABB(cx, cz, CR, b);
        if (!hit) continue;
        this.pos.x += hit.nx * hit.depth; this.pos.z += hit.nz * hit.depth;
        const rX = hit.px - this.pos.x, rZ = hit.pz - this.pos.z;
        const vpx = this.vx + this.omega * rZ, vpz = this.vz - this.omega * rX;
        const vn = vpx * hit.nx + vpz * hit.nz;
        if (vn < 0) {
          const rn = rZ * hit.nx - rX * hit.nz;
          const k = 1 / this.mass + rn * rn / this.I;
          const j = -(1.25) * vn / k;
          this.vx += j * hit.nx / this.mass; this.vz += j * hit.nz / this.mass;
          this.omega += rn * j / this.I;
          this.vx *= 0.97; this.vz *= 0.97;
          if (-vn > 2.5) this.damageAt(hit.px, this.pos.y + 0.7, hit.pz, hit.nx, hit.nz, -vn, null);
        }
      }
    }
  }

  // -------------------------------------------------------------- damage
  damageAt(wx, wy, wz, dx, dz, impact, src, fromBelow = false) {
    if (impact < 2) return;
    if (src) this.lastHitBy = src;
    if (this.dead) impact *= 0.5;
    this.health -= impact * impact * 0.85 * this.armorMul();
    const h = this.heading, c = Math.cos(h), s = Math.sin(h);
    const [lx, lz] = toLocal(this.pos.x, this.pos.z, h, wx, wz);
    const ly = fromBelow ? 0.3 : clamp(wy - this.pos.y, 0.45, 1.15);
    let ldx = dx * c - dz * s, ldz = dx * s + dz * c, ldy = 0;
    if (fromBelow) { ldx = 0; ldz = 0; ldy = 0.6; }
    const strength = Math.min(impact * 0.028, 0.42);
    const rad = Math.min(0.55 + impact * 0.06, 1.6);
    for (const m of this.model.deform) {
      const p = m.geometry.attributes.position, a = p.array, o = m.userData.orig;
      let changed = false;
      for (let i = 0; i < a.length; i += 3) {
        const ex = a[i] - lx, ey = (a[i + 1] - ly) * 0.8, ez = a[i + 2] - lz;
        const d = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (d >= rad) continue;
        let f = 1 - d / rad; f = f * f * strength * (0.6 + 0.8 * hash3(o[i], o[i + 1], o[i + 2]));
        a[i] += ldx * f; a[i + 1] += ldy * f - f * 0.22; a[i + 2] += ldz * f;
        const ox = a[i] - o[i], oy = a[i + 1] - o[i + 1], oz = a[i + 2] - o[i + 2];
        const od = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (od > 0.55) { const k = 0.55 / od; a[i] = o[i] + ox * k; a[i + 1] = o[i + 1] + oy * k; a[i + 2] = o[i + 2] + oz * k; }
        changed = true;
      }
      if (changed) { p.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere(); }
    }
    if (lz > 1.5 && impact > 7 && this.model.head) this.model.head.emissiveIntensity = 0;
    if (impact > 8 && this.model.glass) { this.model.glass.color.set(0xb9c6cc); this.model.glass.opacity = 0.75; this.model.glass.roughness = 0.6; }
    const dist = camDist(this.pos.x, this.pos.z);
    SFX.crash(impact, dist);
    FX.sparks(wx, wy, wz, Math.min(30, impact * 2), 4 + impact * 0.3);
    if (this.driver === G.player) G.shake = Math.max(G.shake, Math.min(1, impact * 0.05));
    this.dentedFlag = true;
    if (this.parked && !this.alarmed && !this.owned && impact > 3) { this.alarm = 10; this.alarmed = true; }
    // road rage: NPC driver gets out when the player rams them
    const d = this.driver;
    if (src && src === G.player && d && d !== G.player && !d.dead && impact > 6 && this.ai === 'traffic' && Math.random() < 0.35) {
      setTimeout(() => {
        if (d.vehicle !== this || d.dead) return;
        d.exitVehicle();
        d.say(pick(['Are you blind?!', 'You just hit my car!', 'Get out here!', "That's it, you're dead!"]));
        if (d.personality === 'tough' || Math.random() < 0.5) d.startFight(G.player); else d.flee(G.player);
      }, 600);
    }
  }

  bulletHit(wx, wy, wz, dx, dz, dmg, src) {
    this.lastHitBy = src;
    this.health -= dmg * 1.4 * this.armorMul();
    this.damageAt(wx, wy, wz, dx, dz, 2.6, src);
    FX.sparks(wx, wy, wz, 8, 4);
    if (this.parked && !this.alarmed && !this.owned) { this.alarm = 10; this.alarmed = true; }
  }

  explode() {
    if (this.dead) return;
    this.dead = true; this.health = 0; this.burnT = 999;
    FX.explosion(this.pos.x, this.pos.y, this.pos.z);
    SFX.explosion(camDist(this.pos.x, this.pos.z));
    alert('explosion', this.pos.x, this.pos.z, 80, this.lastHitBy);
    this.model.body.material = BURNT_MAT;
    if (this.model.glass) this.model.glass.opacity = 0;
    if (this.model.head) this.model.head.emissiveIntensity = 0;
    if (this.model.tail) this.model.tail.emissiveIntensity = 0;
    this.vy = 6; this.omega += rand(-1.5, 1.5);
    this.damageAt(this.pos.x, this.pos.y + 1.5, this.pos.z, 0, 0, 14, null, true);
    for (const p of [...this.seats]) if (p) { if (p === G.player) p.takeDamage(999, this.lastHitBy, 'explosion'); else p.die(this.lastHitBy); }
    for (const p of G.people) {
      if (p.vehicle || p.dead && p.state !== 'fly') continue;
      const d = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
      if (d < 8) {
        const k = 1 - d / 8;
        p.takeDamage(160 * k + 20, this.lastHitBy, 'explosion');
        const nx = (p.pos.x - this.pos.x) / (d || 1), nz = (p.pos.z - this.pos.z) / (d || 1);
        p.knock(nx * 12 * k, 6 * k + 2, nz * 12 * k);
      }
    }
    for (const v of G.vehicles) {
      if (v === this) continue;
      const d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z);
      if (d < 9) {
        const k = 1 - d / 9, nx = (v.pos.x - this.pos.x) / (d || 1), nz = (v.pos.z - this.pos.z) / (d || 1);
        v.vx += nx * 8 * k; v.vz += nz * 8 * k; v.vy += 3 * k;
        v.lastHitBy = this.lastHitBy;
        v.damageAt(v.pos.x - nx * 1.5, v.pos.y + 0.8, v.pos.z - nz * 1.5, nx, nz, 12 * k + 3, this.lastHitBy);
      }
    }
    if (this.lastHitBy === G.player) Wanted.crime('explosion');
  }

  // -------------------------------------------------------------- per-frame (visual + AI + status)
  update(dt) {
    if (this.ai === 'traffic') this.aiTraffic(dt);
    else if (this.ai === 'police') this.aiPolice(dt);
    else if (this.aiFn) this.aiFn(this, dt);
    else if (this.driver !== G.player) { this.input.throttle = 0; this.input.steer = 0; this.input.brake = this.speed() > 0.5 ? 0.6 : 0; }
    // fire / explosion
    if (!this.dead && this.health <= 0 && !this.inWater) {
      this.burnT += dt;
      for (let i = 0; i < 3; i++) FX.flame(...this.enginePos(), 0);
      if (this.burnT > 5) this.explode();
    }
    if (this.dead && this.burnT > 0 && Math.random() < dt * 20) { const e = this.enginePos(); FX.flame(e[0], e[1] - 0.3, e[2]); }
    this.smokeT -= dt;
    if (this.smokeT <= 0 && !this.inWater && (this.health < 420 || this.dead)) {
      this.smokeT = this.health < 200 ? 0.05 : 0.12;
      const e = this.enginePos();
      FX.smokePuff(e[0], e[1], e[2], this.health < 200 ? 0.08 : 0.55, this.health < 200 ? 0.6 : 0.35);
    }
    if (this.alarm > 0) this.alarm -= dt;
    // skid marks
    if (this.slip > 4 && this.pos.y > -0.5 && !this.inWater) {
      for (const w of this.model.wheels) if (!w.front) {
        const [wx, wz] = toWorld(this.pos.x, this.pos.z, this.heading, w.pivot.position.x, w.pivot.position.z);
        FX.skid(wx, groundY(wx, wz, this.pos.y), wz, this.heading);
      }
      if (Math.random() < 0.3) FX.smokePuff(this.pos.x, this.pos.y + 0.2, this.pos.z, 0.75, 0.25);
    }
    if (this.boosting) {
      for (const sx of [-0.45, 0.45]) {
        const [ex, ez] = toWorld(this.pos.x, this.pos.z, this.heading, sx, -2.45);
        FX.flame(ex, this.pos.y + 0.4, ez, 0);
      }
    }
    this.syncModel(dt);
  }
  enginePos() {
    const [x, z] = toWorld(this.pos.x, this.pos.z, this.heading, 0, 1.7);
    return [x, this.pos.y + 1.0, z];
  }

  syncModel(dt) {
    // body pitch/roll for weight transfer + bridge slope
    let slopePitch = 0;
    if ((this.pos.y > 0.2 && onBridge(this.pos.x, this.pos.z)) || this.pos.x > 540 || (this.pos.x < -400 && this.pos.z > 700)) {
      const s = Math.sin(this.heading), c = Math.cos(this.heading), y = this.pos.y + 0.5;
      const dh = (groundY(this.pos.x + s, this.pos.z + c, y) - groundY(this.pos.x - s, this.pos.z - c, y)) / 2;
      slopePitch = -Math.atan(dh);
    }
    const tp = slopePitch + clamp(this.accel * 0.004, -0.05, 0.05);
    const tr = clamp(this.latAcc * 0.0025, -0.06, 0.06);
    const k = Math.min(1, dt * 6);
    this.pitch += (tp - this.pitch) * k;
    this.roll += (tr - this.roll) * k;
    if (this.inWater) { this.roll = Math.sin(G.time * 1.3) * 0.05; }
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.pitch, this.heading, this.roll, 'YXZ');
    this.spin += this.fwdSpeed() * dt / 0.37;
    for (const w of this.model.wheels) {
      w.pivot.rotation.y = w.front ? -this.steerAngle : 0;
      w.spin.rotation.x = w.flip ? -this.spin : this.spin;
    }
    const braking = this.input.brake > 0 && this.fwdSpeed() > 0.5;
    if (this.model.tail && !this.dead) this.model.tail.emissiveIntensity = braking ? 9 : (this.alarm > 0 && Math.floor(G.time * 4) % 2 ? 9 : 2.2);
    if (this.model.head && !this.dead && this.model.head.emissiveIntensity > 0) this.model.head.emissiveIntensity = this.alarm > 0 && Math.floor(G.time * 4) % 2 ? 12 : 4;
    if (this.police && this.model.red) {
      const on = this.sirenOn && !this.dead;
      const ph = Math.floor(G.time * 6) % 2;
      this.model.red.emissiveIntensity = on ? (ph ? 14 : 0.3) : 0.6;
      this.model.blue.emissiveIntensity = on ? (ph ? 0.3 : 14) : 0.6;
    }
  }

  // -------------------------------------------------------------- AI
  obstacleAhead(range, ignore) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    for (const v of G.vehicles) {
      if (v === this || v === ignore) continue;
      const dx = v.pos.x - this.pos.x, dz = v.pos.z - this.pos.z;
      const along = dx * s + dz * c;
      if (along < 1 || along > range) continue;
      if (Math.abs(dx * c - dz * s) < 2.3) return v;
    }
    for (const p of G.activePeople || G.people) {
      if (p.vehicle || p.dead || p === ignore) continue;
      const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
      const along = dx * s + dz * c;
      if (along < 1 || along > range * 0.8) continue;
      if (Math.abs(dx * c - dz * s) < 1.6 && Math.abs(p.pos.y - this.pos.y) < 2) return p;
    }
    return null;
  }
  steerTo(tx, tz) {
    const [lx, lz] = toLocal(this.pos.x, this.pos.z, this.heading, tx, tz);
    return clamp(-Math.atan2(lx, lz) * 1.7, -1, 1);
  }
  speedControl(target) {
    const v = this.fwdSpeed();
    if (target <= 0.1) { this.input.throttle = 0; this.input.brake = v > 0.3 ? 1 : 0; return; }
    if (v < target - 1) { this.input.throttle = clamp((target - v) / 6, 0.35, 1); this.input.brake = 0; }
    else if (v > target + 2) { this.input.throttle = 0; this.input.brake = clamp((v - target) / 8, 0.2, 1); }
    else { this.input.throttle = 0.25; this.input.brake = 0; }
  }
  stuck(dt, wantMove) {
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      this.input.throttle = 0; this.input.brake = 1; this.input.steer = -this.revSteer;
      return true;
    }
    if (wantMove && this.speed() < 0.7) {
      this.stuckT += dt;
      if (this.stuckT > 1.8) { this.reverseT = 1.4; this.revSteer = this.input.steer >= 0 ? 1 : -1; this.stuckT = 0; this.pathT = 0; }
    } else this.stuckT = 0;
    return false;
  }
  setRoute(from, to) {
    this.route = { from, to };
    this.wp = laneEnd(from, to); this.wpType = 'end';
  }
  aiTraffic(dt) {
    const d = this.driver;
    this.input.handbrake = 0;
    if (!d || d.dead) { this.input.throttle = 0; this.input.steer = 0; this.input.brake = 1; return; }
    if (this.police && Wanted.stars > 0 && d.kind === 'cop') { this.ai = 'police'; return; }
    if (!this.route) { const n = nearestNode(this.pos.x, this.pos.z); this.setRoute(n, pick(nodes[n].nb)); }
    const dist = Math.hypot(this.wp[0] - this.pos.x, this.wp[1] - this.pos.z);
    if (dist < 5) {
      if (this.wpType === 'end') {
        const from = this.route.from, to = this.route.to;
        const opts = nodes[to].nb.filter((n) => n !== from);
        // road closed ahead (crash, ambulance at work): take another way if there is one
        const open = G.blockedEdge ? opts.filter((n) => !G.blockedEdge(to, n)) : opts;
        const next = open.length ? pick(open) : opts.length ? pick(opts) : from;
        this.route = { from: to, to: next };
        this.wp = laneStart(to, next); this.wpType = 'start';
      } else {
        this.wp = laneEnd(this.route.from, this.route.to); this.wpType = 'end';
      }
    }
    // already driving into a closed stretch: turn around (once) and go back the other way
    if (G.blockedEdge && this.wpType === 'end') {
      const inc = G.blockedEdge(this.route.from, this.route.to);
      if (inc) {
        const ix = inc.x - this.pos.x, iz = inc.z - this.pos.z, di = Math.hypot(ix, iz);
        if (di > 14 && di < 90 && ix * Math.sin(this.heading) + iz * Math.cos(this.heading) > 0) { this.route = { from: this.route.to, to: this.route.from }; this.wp = laneEnd(this.route.from, this.route.to); }
      }
    }
    if (this.stuck(dt, this.input.throttle > 0)) return;
    this.input.steer = this.steerTo(this.wp[0], this.wp[1]);
    let target = this.wpType === 'start' ? 7 : (dist < 18 ? lerp(7, 13, dist / 18) : 13);
    if (this.yieldT > 0) { this.yieldT -= dt; target = Math.min(target, 2.5); this.input.steer = clamp(this.input.steer + 0.35, -1, 1); }   // pull over for a siren
    if (Math.abs(this.input.steer) > 0.6) target = Math.min(target, 6);
    const obs = this.obstacleAhead(6 + this.speed() * 1.3);
    if (obs) {
      target = 0;
      this.blockedT += dt;
      if (this.blockedT > 2 && (obs === G.player || obs === G.player.vehicle) && G.time > this.hornT) {
        this.hornT = G.time + 3;
        if (camDist(this.pos.x, this.pos.z) < 40) SFX.horn();
        if (Math.random() < 0.5) d.say(pick(['Move it!', 'Come on, buddy!', 'Get out of the road!', 'Are you kidding me?']));
      }
      // a stopped car, someone lying in the road, or a person who just won't move: back up and go around
      if (this.blockedT > 6 && obs !== G.player && (obs.vehicle === undefined || obs.dead || obs.state === 'down' || this.blockedT > 15)) { this.reverseT = 1.2; this.revSteer = Math.random() < 0.5 ? 1 : -1; this.blockedT = 0; }
    } else this.blockedT = 0;
    this.speedControl(target);
  }
  aiPolice(dt) {
    const d = this.driver;
    this.input.handbrake = 0;
    if (!d || d.dead) { this.input.throttle = 0; this.input.steer = 0; this.input.brake = 1; this.sirenOn = false; return; }
    if (Wanted.stars === 0) {
      this.sirenOn = false; this.ai = 'traffic'; this.route = null; return;
    }
    this.sirenOn = true;
    const P = G.player;
    const T = P.vehicle || P;
    const tp = T.pos;
    const tvx = P.vehicle ? P.vehicle.vx : 0, tvz = P.vehicle ? P.vehicle.vz : 0;
    const dx = tp.x - this.pos.x, dz = tp.z - this.pos.z, dist = Math.hypot(dx, dz);
    // close enough: stop and send officers out on foot
    if (dist < 16 && (!P.vehicle || P.vehicle.speed() < 4 || P.vehicle.inWater)) {
      this.speedControl(0); this.input.steer = this.steerTo(tp.x, tp.z);
      if (this.speed() < 2.5) this.deployCops();
      return;
    }
    // can't reach the target by road (player off-road, in a park, blocked): bail out and go on foot
    const slowTarget = !P.vehicle || P.vehicle.speed() < 8;
    if (dist < 45 && slowTarget && this.speed() < 3) {
      this.closeStuckT = (this.closeStuckT || 0) + dt;
      if (this.closeStuckT > 2.5) { this.speedControl(0); this.deployCops(); return; }
    } else this.closeStuckT = 0;
    this.losT -= dt;
    if (this.losT <= 0) { this.losT = 0.5; this.los = dist < 60 && losClear(G.static, this.pos.x, this.pos.y + 1, this.pos.z, tp.x, tp.y + 1, tp.z); }
    let tx, tz, target;
    if (this.los) {
      tx = tp.x + tvx * 0.6; tz = tp.z + tvz * 0.6;
      target = clamp(dist * 0.9, 10, 36);
    } else {
      this.pathT -= dt;
      if (this.pathT <= 0 || !this.path) {
        this.pathT = 1.5;
        const [ax, az] = toWorld(this.pos.x, this.pos.z, this.heading, 0, 8);
        this.path = findPath(nearestNode(ax, az), nearestNode(tp.x, tp.z));
        this.pathIdx = 0;
      }
      let n = nodes[this.path[Math.min(this.pathIdx, this.path.length - 1)]];
      if (Math.hypot(n.x - this.pos.x, n.z - this.pos.z) < 10 && this.pathIdx < this.path.length - 1) { this.pathIdx++; n = nodes[this.path[this.pathIdx]]; }
      if (this.pathIdx >= this.path.length - 1 && Math.hypot(n.x - this.pos.x, n.z - this.pos.z) < 10) { tx = tp.x; tz = tp.z; }
      else { tx = n.x; tz = n.z; }
      target = 26;
    }
    if (this.stuck(dt, this.input.throttle > 0)) return;
    this.input.steer = this.steerTo(tx, tz);
    if (Math.abs(this.input.steer) > 0.55 && this.speed() > 13) target = 9;
    const obs = this.obstacleAhead(5 + this.speed() * 0.5, T);
    if (obs && obs !== P) this.input.steer = clamp(this.input.steer + 0.7, -1, 1);
    this.speedControl(target);
  }
  deployCops() {
    if (this.deployed) return;
    this.deployed = true;
    this.ai = null;
    for (const p of [...this.seats]) if (p && p.kind === 'cop' && !p.dead) { p.exitVehicle(); p.car = this; p.state = 'pursue'; }
  }
}

// -------------------------------------------------------------- pairwise collisions
export function vehiclePairs() {
  const V = G.vehicles;
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
    const a = V[i], b = V[j];
    if (a.towed || b.towed || a.towing === b || b.towing === a) continue;
    if (a.frozen && b.frozen) continue;
    const ddx = a.pos.x - b.pos.x, ddz = a.pos.z - b.pos.z;
    if (!(ddx * ddx + ddz * ddz <= 36) || Math.abs(a.pos.y - b.pos.y) > 1.6) continue;
    const sa = Math.sin(a.heading), ca = Math.cos(a.heading), sb = Math.sin(b.heading), cb = Math.cos(b.heading);
    for (const la of CIRCLES) for (const lb of CIRCLES) {
      const ax = a.pos.x + sa * la, az = a.pos.z + ca * la;
      const bx = b.pos.x + sb * lb, bz = b.pos.z + cb * lb;
      let nx = ax - bx, nz = az - bz;
      const d = Math.hypot(nx, nz);
      if (d >= CR * 2 || d < 1e-4) continue;
      nx /= d; nz /= d;
      const depth = CR * 2 - d;
      a.pos.x += nx * depth * 0.5; a.pos.z += nz * depth * 0.5;
      b.pos.x -= nx * depth * 0.5; b.pos.z -= nz * depth * 0.5;
      const px = (ax + bx) / 2, pz = (az + bz) / 2;
      const rax = px - a.pos.x, raz = pz - a.pos.z, rbx = px - b.pos.x, rbz = pz - b.pos.z;
      const vax = a.vx + a.omega * raz, vaz = a.vz - a.omega * rax;
      const vbx = b.vx + b.omega * rbz, vbz = b.vz - b.omega * rbx;
      const vn = (vax - vbx) * nx + (vaz - vbz) * nz;
      if (vn >= 0) continue;
      const rnA = raz * nx - rax * nz, rnB = rbz * nx - rbx * nz;
      const k = 1 / a.mass + 1 / b.mass + rnA * rnA / a.I + rnB * rnB / b.I;
      const jj = -(1.3) * vn / k;
      a.vx += jj * nx / a.mass; a.vz += jj * nz / a.mass; a.omega += rnA * jj / a.I;
      b.vx -= jj * nx / b.mass; b.vz -= jj * nz / b.mass; b.omega -= rnB * jj / b.I;
      const imp = -vn;
      if (imp > 2.5) {
        const y = (a.pos.y + b.pos.y) / 2 + 0.7;
        const srcA = b.driver === G.player ? G.player : (a.driver === G.player ? null : b.driver);
        const srcB = a.driver === G.player ? G.player : (b.driver === G.player ? null : a.driver);
        a.damageAt(px, y, pz, nx, nz, imp, srcA);
        b.damageAt(px, y, pz, -nx, -nz, imp, srcB);
        if ((a.driver === G.player && b.police) || (b.driver === G.player && a.police)) if (imp > 5) Wanted.crime('ramCop');
      }
    }
  }
}

export function vehiclePeople() {
  for (const v of G.vehicles) {
    if (v.frozen) continue;
    const sp = v.speed();
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    for (const p of G.activePeople || G.people) {
      if (p.vehicle || p.state === 'fly' || p.frozen) continue;
      const ddx = p.pos.x - v.pos.x, ddz = p.pos.z - v.pos.z;
      if (!(ddx * ddx + ddz * ddz <= 16) || Math.abs(p.pos.y - v.pos.y) > 1.5) continue;
      for (const lz of CIRCLES) {
        const cx = v.pos.x + s * lz, cz = v.pos.z + c * lz;
        let nx = p.pos.x - cx, nz = p.pos.z - cz;
        const d = Math.hypot(nx, nz);
        const R = CR + 0.3;
        if (d >= R) continue;
        nx /= d || 1; nz /= d || 1;
        const vn = v.vx * nx + v.vz * nz;
        if (vn > 3.5 && sp > 3.5) {
          if (!p.dead) {
            p.knock(v.vx * 0.85 + nx * 2, 2 + vn * 0.3, v.vz * 0.85 + nz * 2);
            p.takeDamage(vn * vn * 1.1, v.driver, 'car');
            FX.bloodBurst(p.pos.x, p.pos.y + 1, p.pos.z, 10);
            SFX.punch(camDist(p.pos.x, p.pos.z));
            v.damageAt(cx + nx * 0.9, v.pos.y + 0.7, cz + nz * 0.9, -nx, -nz, Math.min(vn * 0.4, 4), null);
            v.vx *= 0.93; v.vz *= 0.93;
            if (v.driver === G.player) Wanted.crime(p.kind === 'cop' ? 'shootCop' : 'hitPed');
          }
        } else if (!p.dead) {
          p.pos.x = cx + nx * R; p.pos.z = cz + nz * R;
        }
        break;
      }
    }
  }
}

// -------------------------------------------------------------- spawning
// police cars on Cayo Ceniza belong to the Guardia (tougher, better armed); at 5 stars SWAT vans roll out
export function copVariant(x, z = 0) { return x > 540 && z < 500 ? 'guardia' : null; }
export function copOpts(variant) {
  if (variant === 'guardia') return { variant, health: 170, acc: 0.55, look: { skin: pick([0xd9a47c, 0xb87d56, 0x8d5a3b]), shirt: 0x3b5e34, pants: 0x2a3524, hair: 0x0e0a08, shoes: 0x050505, cap: 0x23361f } };
  if (variant === 'swat') return { variant, health: 240, acc: 0.6, look: { skin: pick([0xf1c8a6, 0xb87d56, 0x5e3a25]), shirt: 0x1a1c20, pants: 0x1a1c20, hair: 0x0e0a08, shoes: 0x050505, cap: 0x0d0e10 } };
  return {};
}
export function spawnNPCCar(px, pz, { police = false, minD = 80, maxD = 220, swat = false, cz = null } = {}) {
  for (let tries = 0; tries < 14; tries++) {
    const a = Math.floor(Math.random() * nodes.length);
    if (cz !== null && !!nodes[a].cz !== cz) continue;
    const b = pick(nodes[a].nb);
    const [sx, sz] = laneStart(a, b), [ex, ez] = laneEnd(a, b);
    const t = rand(0.05, 0.9);
    const x = sx + (ex - sx) * t, z = sz + (ez - sz) * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < minD || d > maxD) continue;
    if (G.vehicles.some((v) => Math.hypot(v.pos.x - x, v.pos.z - z) < 10)) continue;
    const heading = Math.atan2(ex - sx, ez - sz);
    const variant = police ? (swat ? 'swat' : copVariant(x, z)) : null;
    const v = new Vehicle(x, z, heading, { police, model: police ? (variant || undefined) : randomModel() });
    v.pos.y = groundY(x, z, 10);
    const drv = new Person(police ? 'cop' : 'ped', x, z, police ? copOpts(variant) : {});
    drv.enterVehicle(v, 0);
    if (police) { const p2 = new Person('cop', x, z, copOpts(variant)); p2.enterVehicle(v, 1); }
    else if (Math.random() < 0.2) { const p2 = new Person('ped', x, z); p2.enterVehicle(v, 1); }
    v.ai = police && Wanted.stars > 0 ? 'police' : 'traffic';
    v.route = { from: a, to: b }; v.wp = [ex, ez]; v.wpType = 'end';
    const sp = police ? 14 : 10;
    v.vx = Math.sin(heading) * sp; v.vz = Math.cos(heading) * sp;
    return v;
  }
  return null;
}

export function spawnParked() {
  for (const [x, z, h] of parkedSpots) {
    const v = new Vehicle(x, z, h, { model: randomModel() });
    v.parked = true; v.keep = true;
  }
  if (spawnPoints.policeCars) for (const [x, z, h] of spawnPoints.policeCars) {
    const v = new Vehicle(x, z, h, { police: true });
    v.parked = true; v.keep = true;
  }
}

let manageT = 0;
export function manageTraffic(dt) {
  manageT -= dt;
  if (manageT > 0) return;
  manageT = 0.4;
  const P = G.player;
  const pp = P.vehicle ? P.vehicle.pos : P.pos;
  // Vehicles are never deleted (wrecks and abandoned cars stay put); far ones are frozen in main.js.
  // Traffic is topped up out of sight, with a hard cap on how many cars exist at all.
  if (G.vehicles.length >= 190) return;
  const traffic = G.vehicles.filter((v) => v.ai === 'traffic' && !v.police).length;
  if (traffic < TRAFFIC_POP) spawnNPCCar(pp.x, pp.z, { minD: 90, maxD: 5000 });
  // police: patrols near the player scale with the wanted level
  const patrol = G.vehicles.filter((v) => v.police && v.ai && v.driver && !v.driver.dead && Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z) < 260).length;
  // more patrols at night; Cayo Ceniza has its own (smaller but tougher) Guardia
  const onCz = (pp.x > 540 && pp.z < 500) || (pp.x < -400 && pp.x > -1700 && pp.z < 60 && pp.z > -900);   // Cayo Ceniza or Isla Esmeralda (terrain-road islands)
  const want = [2, 2, 3, 4, 5, 7][Wanted.stars] + (G.isNight ? 1 : 0) - (onCz && !Wanted.stars ? 1 : 0);
  if (patrol < want) {
    const swat = Wanted.stars >= 5 && !onCz && G.vehicles.filter((v) => v.modelKey === 'swat' && !v.dead && v.driver).length < 2 && Math.random() < 0.5;
    spawnNPCCar(pp.x, pp.z, { police: true, swat, cz: onCz, minD: Wanted.stars ? 70 : 90, maxD: Wanted.stars ? 160 : 220 });
  }
}
export const TRAFFIC_POP = 64;
