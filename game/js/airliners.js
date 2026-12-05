// Commercial airliners: full-size twin-jets in the colours of five (fictional) airlines fly in from
// overseas, land eastbound on Verano International's runway, taxi to two new heavy stands in front
// of the terminal, turn around, push back, take off westbound and leave. High above, cruising jets
// cross the islands with contrails. Everything here is scripted (no flight physics): the jets are
// scenery the player can watch, chase and see on the phone's Flights app.
import * as THREE from 'three';
import { clamp, G, rand, pick, turnToward, headingTo } from './game.js';
import { skyAhead } from './skyline.js';
import { groundY, RUNWAY } from './world.js';
import { CSP_RW, CSP_TAXI_Z, CSP_STANDS } from './skyport.js';

export const AIRLINES = [
  { name: 'Coralis Airways', code: 'CR', body: 0xf6f6f2, stripe: 0x0e7c86, tail: 0x0e7c86, text: '#0e7c86', from: ['Lisbon', 'Madrid', 'Bogotá'] },
  { name: 'Aurelia', code: 'AU', body: 0xffffff, stripe: 0xd4a017, tail: 0x1a1f3a, text: '#1a1f3a', from: ['Paris', 'Rome', 'Geneva'] },
  { name: 'Northstar Air', code: 'NS', body: 0xeef1f5, stripe: 0xc8102e, tail: 0xc8102e, text: '#c8102e', from: ['Toronto', 'Chicago', 'New York'] },
  { name: 'Pacifica', code: 'PF', body: 0xf3f6f9, stripe: 0x2f6fdb, tail: 0x16305e, text: '#16305e', from: ['Lima', 'Santiago', 'Panamá'] },
  { name: 'Sunfare', code: 'SF', body: 0xfff7e8, stripe: 0xff7a1a, tail: 0xff7a1a, text: '#e8600a', from: ['Cancún', 'Havana', 'Kingston'] },
];
// heavy stands on the apron between the terminal and the runway (nose toward the terminal)
const STANDS = [{ x: 38, z: 362, name: 'Stand 11' }, { x: 84, z: 362, name: 'Stand 12' }];
const TAXI_Z = 412, RW_Z = RUNWAY.z, TD_X = RUNWAY.x0 + 22, LINEUP_X = RUNWAY.x1 - 14;
// the two airports jets use: both land eastbound and take off westbound; side = which way the stands lie from the runway
const AIRPORTS = [
  { code: 'VRI', city: 'Verano', stands: STANDS, taxiZ: TAXI_Z, rwZ: RW_Z, tdX: TD_X, lineupX: LINEUP_X, x0: RUNWAY.x0, side: -1, busy: null, startZ: RW_Z + 460, northTurn: true },
  { code: 'CSP', city: 'Celeste', stands: [CSP_STANDS[0], CSP_STANDS[5]], taxiZ: CSP_TAXI_Z, rwZ: CSP_RW.z, tdX: CSP_RW.x0 + 22, lineupX: CSP_RW.x1 - 14, x0: CSP_RW.x0, side: 1, busy: null, startZ: CSP_RW.z },
];
const JETS = [], CRUISERS = [];
let scene = null;
// one jet per airport moves on the apron/taxiway at a time, so arrivals and departures never cross
const others = (me, phases) => JETS.some((j) => j !== me && j.ap === me.ap && phases.includes(j.phase));

function nameTex(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const x = c.getContext('2d');
  x.font = 'italic 800 44px Segoe UI, Arial'; x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text.toUpperCase(), 256, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const SHARED = {};
function shared() {
  if (SHARED.geo) return SHARED;
  SHARED.geo = {
    body: new THREE.CylinderGeometry(2.3, 2.3, 34, 18).rotateX(Math.PI / 2),
    nose: new THREE.SphereGeometry(2.3, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2),
    tailCone: new THREE.CylinderGeometry(2.3, 0.45, 9, 18).rotateX(-Math.PI / 2),
    box: new THREE.BoxGeometry(1, 1, 1),
    engine: new THREE.CylinderGeometry(1.25, 1.05, 4.6, 16).rotateX(Math.PI / 2),
    intake: new THREE.CircleGeometry(1.05, 16),
    wheel: new THREE.CylinderGeometry(0.55, 0.55, 0.5, 10).rotateZ(Math.PI / 2),
    light: new THREE.SphereGeometry(0.22, 8, 6),
    trail: new THREE.CylinderGeometry(0.6, 2.6, 1, 8, 1, true).rotateX(Math.PI / 2),
  };
  SHARED.mat = {
    window: new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.2, metalness: 0.5 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.75 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.6 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }),
    red: new THREE.MeshBasicMaterial({ color: 0xff2a2a }), green: new THREE.MeshBasicMaterial({ color: 0x29ff6a }),
    white: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    trail: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false }),
  };
  return SHARED;
}

// a twin-jet about 42 m long and 36 m across, nose along +z, wheels at y = 0
export function makeJet(al) {
  const S = shared(), g = S.geo, m = S.mat;
  const body = new THREE.MeshStandardMaterial({ color: al.body, roughness: 0.32, metalness: 0.15 });
  const stripe = new THREE.MeshStandardMaterial({ color: al.stripe, roughness: 0.35 });
  const tail = new THREE.MeshStandardMaterial({ color: al.tail, roughness: 0.35 });
  const root = new THREE.Group();
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz);
    o.castShadow = true; root.add(o); return o;
  };
  const Y = 3.6;
  add(g.body, body, 0, Y, 0);
  add(g.nose, body, 0, Y, 17, 1, 1, 1.9);
  add(g.tailCone, body, 0, Y + 0.55, -21.5, 1, 0.82, 1);
  add(g.box, m.window, 0, Y + 0.55, 1, 4.64, 0.42, 29);            // cabin windows (both sides)
  add(g.box, m.window, 0, Y + 0.95, 19.6, 3.2, 0.55, 1.4, -0.45);  // cockpit glass
  add(g.box, stripe, 0, Y - 0.25, 0, 4.66, 0.32, 33);              // cheatline
  add(g.box, body, 0, Y - 1.35, 1, 3.4, 1.2, 12);                   // wing box fairing
  for (const s of [1, -1]) {
    add(g.box, body, s * 9.6, Y - 1.2, -1.6, 17, 0.45, 5.6, 0, s * 0.42, s * -0.06);   // wing (swept, a touch of dihedral)
    add(g.box, stripe, s * 17.3, Y - 0.05, -5.0, 0.3, 1.8, 1.4, 0, s * 0.42);          // winglet
    add(g.engine, m.metal, s * 6.8, Y - 2.25, 1.8);
    add(g.box, body, s * 6.8, Y - 1.35, 0.6, 0.5, 0.9, 3.2);                            // pylon
    const it = add(g.intake, m.dark, s * 6.8, Y - 2.25, 4.12); it.castShadow = false;
    add(g.box, body, s * 4.4, Y + 0.9, -19.4, 7.2, 0.3, 3.2, 0, s * 0.35);            // horizontal tail
    const nav = new THREE.Mesh(g.light, s > 0 ? m.green : m.red); nav.position.set(s * 17.4, Y - 0.15, -5.4); root.add(nav);
    const name = new THREE.Mesh(new THREE.PlaneGeometry(11, 1.4), new THREE.MeshBasicMaterial({ map: nameTex(al.name, al.text), transparent: true, depthWrite: false }));
    name.position.set(s * 2.34, Y + 1.25, 4); name.rotation.y = s * Math.PI / 2; root.add(name);
  }
  add(g.box, tail, 0, Y + 4.6, -19.2, 0.45, 7.4, 5.4, -0.42);       // fin
  add(g.box, stripe, 0, Y + 2.0, -17.6, 0.5, 1.3, 4.2, -0.42);
  const beacon = new THREE.Mesh(g.light, m.red); beacon.position.set(0, Y + 2.35, -2); root.add(beacon);
  const strobe = new THREE.Mesh(g.light, m.white); strobe.position.set(0, Y + 8.1, -21.6); root.add(strobe);
  // landing gear
  const gear = new THREE.Group(); root.add(gear);
  for (const [x, z] of [[0, 14.5], [2.6, -1.4], [-2.6, -1.4]]) {
    const strut = new THREE.Mesh(g.box, m.metal); strut.position.set(x, 1.1, z); strut.scale.set(0.3, Y - 1.6, 0.3); gear.add(strut);
    for (const dz of z > 10 ? [0] : [-0.7, 0.7]) { const w = new THREE.Mesh(g.wheel, m.tire); w.position.set(x + (x ? Math.sign(x) * 0.3 : 0), 0.55, z + dz); gear.add(w); }
  }
  root.userData = { gear, beacon, strobe };
  return root;
}

// ------------------------------------------------------------------ the scheduled jets
class Jet {
  constructor(i, ap) {
    this.i = i; this.ap = ap; this.stand = ap.stands[i];
    this.newFlight(i === 0 ? 'parked' : 'inbound', i === 0 ? rand(20, 50) : rand(40, 90));
  }
  newFlight(phase, t) {
    if (this.root) scene.remove(this.root);
    this.al = AIRLINES[(Math.floor(Math.random() * AIRLINES.length) + this.i * 2) % AIRLINES.length];
    this.num = this.al.code + ' ' + (100 + Math.floor(Math.random() * 899));
    this.origin = pick(this.al.from); this.dest = pick(AIRLINES[(AIRLINES.indexOf(this.al) + 1) % AIRLINES.length].from);
    this.root = makeJet(this.al); scene.add(this.root);
    this.pos = new THREE.Vector3(); this.heading = 0; this.pitch = 0; this.roll = 0; this.speed = 0;
    this.phase = phase; this.t = t; this.path = null;
    if (phase === 'parked') this.place(this.stand.x, groundY(this.stand.x, this.stand.z), this.stand.z, this.ap.side > 0 ? 0 : Math.PI);
    else { this.root.visible = false; }
  }
  place(x, y, z, h) { this.pos.set(x, y, z); this.heading = h; }
  status() {
    const p = this.phase, city = this.ap.city;
    if (p === 'inbound') return { text: 'EN ROUTE', from: this.origin, to: city, eta: Math.max(1, Math.round(this.t / 60)) + ' min' };
    if (p === 'approach' || p === 'final') return { text: 'LANDING', from: this.origin, to: city, eta: 'now' };
    if (p === 'rollout' || p === 'taxiIn') return { text: 'LANDED', from: this.origin, to: city, eta: this.stand.name };
    if (p === 'parked') return { text: this.t < 25 ? 'FINAL CALL' : 'BOARDING', from: city, to: this.dest, eta: this.stand.name };
    return { text: 'DEPARTED', from: city, to: this.dest, eta: '' };
  }
  // follow a list of [x, z] ground points at `sp` m/s; reverse = pushback
  taxi(dt, sp, reverse = false) {
    const p = this.path[0];
    if (!p) return true;
    const dx = p[0] - this.pos.x, dz = p[1] - this.pos.z, d = Math.hypot(dx, dz);
    if (d < (this.path.length > 1 ? 3 : 0.6)) { this.path.shift(); return !this.path.length; }
    const want = reverse ? headingTo(-dx, -dz) : headingTo(dx, dz);
    this.heading = turnToward(this.heading, want, 0.9 * dt);
    this.heading = Math.atan2(Math.sin(this.heading), Math.cos(this.heading));
    // pure pursuit: the jet rolls toward the point and its nose swings after it; slow in tight turns
    const err = Math.abs(Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading)));
    const step = Math.min(sp * Math.max(0.2, Math.cos(Math.min(err, 1.4))) * dt, d);
    this.pos.x += dx / d * step; this.pos.z += dz / d * step;
    this.pos.y = groundY(this.pos.x, this.pos.z);
    this.speed = sp;
    return false;
  }
  update(dt) {
    this.t -= dt;
    const P = this.phase, A_ = this.ap, s = A_.side;
    const TAXI_Z = A_.taxiZ, RW_Z = A_.rwZ, TD_X = A_.tdX, LINEUP_X = A_.lineupX;
    if (P === 'inbound') {
      if (this.t <= 0 && !A_.busy && !others(this, ['pushback', 'taxiOut'])) {
        A_.busy = this; this.phase = 'approach'; this.root.visible = true;
        // arrivals come in north of Ciudad Celeste (clear of Torre Celeste), then line up over the sea bridge
        this.place(TD_X - 2600, 300, A_.startZ, Math.PI / 2); this.speed = 78;
      }
    } else if (P === 'approach' || P === 'final') {
      // line up with the runway, then a ~4.5° glide to the touchdown zone
      const dx = TD_X - this.pos.x;
      const wantZ = RW_Z + (dx > 1400 ? (A_.startZ - RW_Z) * Math.min(1, (dx - 1400) / 1000) : 0);
      this.pos.z += (wantZ - this.pos.z) * Math.min(1, dt * 0.25);
      this.roll = (this.pos.z - wantZ) * -0.004;
      this.speed = Math.max(54, this.speed - dt * 1.2);
      this.pos.x += this.speed * dt;
      const gy = groundY(this.pos.x, RW_Z);
      if (!(this.skyT > 0)) { this.skyT = 0.4; this.skyMin = dx > 60 ? skyAhead(this.pos.x, this.pos.z, Math.PI / 2, Math.min(800, dx - 60), 70) + 50 : 0; }
      this.skyT -= dt;
      const targetY = Math.max(gy + Math.max(0, dx) * 0.079, this.skyMin);
      this.pos.y += clamp((targetY - this.pos.y) * Math.min(1, dt * 1.5), -dt * 14, dt * 18);
      this.pitch = dx < 120 ? -0.07 : -0.02;   // nose up in the flare
      this.root.userData.gear.visible = dx < 1500;
      if (dx <= 0) { this.phase = 'rollout'; this.pos.y = gy; this.pitch = 0; this.roll = 0; }
    } else if (P === 'rollout') {
      this.speed = Math.max(9, this.speed - dt * 7.5);
      this.pos.x += this.speed * dt; this.pos.z += (RW_Z - this.pos.z) * dt;
      this.pos.y = groundY(this.pos.x, this.pos.z);
      if (this.speed <= 9 && this.pos.x > this.stand.x + 12) {
        A_.busy = null; this.phase = 'taxiIn';
        this.path = [[this.pos.x + 14, TAXI_Z - 6 * s], [this.stand.x + 18, TAXI_Z], [this.stand.x, TAXI_Z + 18 * s], [this.stand.x, this.stand.z]];
      }
    } else if (P === 'taxiIn') {
      if (this.taxi(dt, this.path.length > 1 ? 7 : 3)) { this.phase = 'parked'; this.t = rand(80, 140); this.heading = s > 0 ? 0 : Math.PI; }
    } else if (P === 'parked') {
      if (this.t <= 0 && !others(this, ['approach', 'final', 'rollout', 'taxiIn'])) { this.phase = 'pushback'; this.path = [[this.stand.x, TAXI_Z]]; }
    } else if (P === 'pushback') {
      if (this.taxi(dt, 1.8, true)) { this.phase = 'taxiOut'; this.path = [[this.stand.x + 30, TAXI_Z], [LINEUP_X - 10, TAXI_Z], [LINEUP_X, RW_Z + 10 * s], [LINEUP_X - 6, RW_Z]]; }
    } else if (P === 'taxiOut') {
      if (this.path.length <= 2 && A_.busy && A_.busy !== this) return this.pose();
      if (this.path.length <= 2) A_.busy = this;
      if (this.taxi(dt, 7)) { this.phase = 'takeoff'; this.speed = 2; this.heading = -Math.PI / 2; this.pos.z = RW_Z; }
    } else if (P === 'takeoff') {
      this.speed += dt * 7.2;
      this.pos.x -= this.speed * dt;
      const gy = groundY(this.pos.x, RW_Z);
      if (this.speed > 56) {
        this.pitch = Math.max(-0.16, this.pitch - dt * 0.12); this.pos.y += this.speed * dt * Math.min(0.14, -this.pitch);
        // climb harder if the rooftops ahead need it; past the sea bridge turn out north of Ciudad Celeste
        if (!(this.skyT > 0)) { this.skyT = 0.4; this.skyMin = skyAhead(this.pos.x, this.pos.z, this.heading, 1000, 70) + 70; }
        this.skyT -= dt;
        if (this.pos.y < this.skyMin) this.pos.y += this.speed * dt * 0.2;
        if (A_.northTurn && this.pos.x < -1500) { const dz = RW_Z + 640 - this.pos.z; this.pos.z += clamp(dz, -1, 1) * this.speed * dt * 0.35; this.heading = -Math.PI / 2 + clamp(dz * 0.002, -0.35, 0.35); this.roll = clamp(dz * 0.0015, -0.3, 0.3); }
      }
      else this.pos.y = gy;
      if (this.pos.y > gy + 40) this.root.userData.gear.visible = false;
      if (this.pos.x < A_.x0 - 60) A_.busy = A_.busy === this ? null : A_.busy;
      if (this.pos.x < A_.x0 - 3000) this.newFlight('inbound', rand(60, 150));
    }
    this.pose();
  }
  pose() {
    const r = this.root;
    r.position.copy(this.pos);
    r.rotation.set(this.pitch, this.heading, this.roll, 'YXZ');
    const on = (G.time * 1.1) % 1 < 0.12;
    r.userData.beacon.visible = on; r.userData.strobe.visible = (G.time * 0.9 + 0.5) % 1 < 0.06;
  }
}

// cruising traffic far overhead, with contrails
class Cruiser {
  constructor() { this.reset(rand(0, 60)); }
  reset(wait) {
    this.wait = wait;
    if (this.root) scene.remove(this.root);
    this.al = pick(AIRLINES);
    this.root = makeJet(this.al); this.root.userData.gear.visible = false; this.root.scale.setScalar(1);
    const trail = new THREE.Mesh(shared().geo.trail, shared().mat.trail);
    trail.scale.set(1, 1, 380); trail.position.set(0, 3.4, -21 - 190); this.root.add(trail);
    scene.add(this.root); this.root.visible = false;
    const a = rand(0, Math.PI * 2), R = 3600;
    this.from = new THREE.Vector3(Math.cos(a) * R, rand(850, 1100), 300 + Math.sin(a) * R);
    const b = a + Math.PI + rand(-0.5, 0.5);
    this.to = new THREE.Vector3(Math.cos(b) * R, this.from.y, 300 + Math.sin(b) * R);
    this.k = 0; this.len = this.from.distanceTo(this.to);
  }
  update(dt) {
    if (this.wait > 0) { this.wait -= dt; return; }
    this.root.visible = true;
    this.k += 230 * dt / this.len;
    this.root.position.lerpVectors(this.from, this.to, this.k);
    this.root.rotation.set(0, headingTo(this.to.x - this.from.x, this.to.z - this.from.z), 0);
    if (this.k >= 1) this.reset(rand(70, 200));
  }
}

export function initAirliners() {
  scene = G.scene;
  for (const ap of AIRPORTS) for (let i = 0; i < ap.stands.length; i++) JETS.push(new Jet(i, ap));
  // the Sky Port's other four gates hold jets turning round (scenery with colliders)
  CSP_STANDS.slice(1, 5).forEach((st, i) => {
    const j = makeJet(AIRLINES[(i + 2) % AIRLINES.length]); j.position.set(st.x, groundY(st.x, st.z), st.z); scene.add(j);
    G.static.add({ minX: st.x - 2.4, maxX: st.x + 2.4, minZ: st.z - 22, maxZ: st.z + 20, minY: 1.3, maxY: 6 });
    G.static.add({ minX: st.x - 17, maxX: st.x + 17, minZ: st.z - 6, maxZ: st.z + 2, minY: 2, maxY: 2.8 });
  });
  for (let i = 0; i < 2; i++) CRUISERS.push(new Cruiser());
  G.airliners = JETS;
}
export function updateAirliners(dt) {
  for (const j of JETS) j.update(dt);
  for (const c of CRUISERS) c.update(dt);
}
