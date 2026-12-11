// Isla Boreal at runtime: the weather (snow, always, with heavier spells), snow settling on cars, Puerto Aurora coming
// alive (the Aurora Eye turning and rideable, the bay lights, the cranes, the yachts), getting there and around (two
// ferries, the city bus, the ski shuttle, taxi stands), the venues (hotels, cafés, shops, the mall, the rink, the port)
// and the people (dressed for the cold: port workers, ferry passengers, photographers, café and hotel crowds).
import * as THREE from 'three';
import { G, clamp, lerp, pick, rand } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { menu } from './island.js';
import { groundY, roadInto } from './world.js';
import { collideCircle } from './physics.js';
import { Person } from './people.js';
import { recolor, makeCarModel } from './assets.js';
import { setClock } from './weather.js';
import { Ride } from './esmeraldatransit.js';
import { BO, BO_SPOTS, BO_NODES, BO_EDGES, BO_VILLAGE, BO_BASE, BO_MIRADOR, BO_PEAK, BO_CITY, BO_BAY, boIn, boHeight } from './boreal.js';
import { AURORA_EYE } from './borealcity.js';
import { PK, PK_SPOTS, PK_NODES, PK_EDGES, PK_LINK } from './park.js';

const P = () => G.player;
const money = (n) => '$' + Math.round(n).toLocaleString();
const nowMin = () => 540 + G.time + (G.clockOffset || 0);
const kiosk = (x, z, label, open, r = 2.8, when) => { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; };
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 700);
}
const placeAt = (x, z, h) => { const p = P(); if (p.vehicle) p.exitVehicle(); const [cx, cz] = collideCircle(G.static, x, z, 0.4, groundY(x, z, 600), 1.7); p.pos.set(cx, groundY(cx, cz, 600), cz); p.vy = 0; if (h !== undefined) { p.heading = h; G.camYaw = h; } };
// how far into Isla Boreal a point is (0 outside, 1 well inside): drives the snow and the cold fog
function boreality(x, z) {
  const dx = Math.max(BO.minX - x, x - BO.maxX, 0), dz = Math.max(BO.minZ - z, z - BO.maxZ, 0);
  return clamp(1 - Math.hypot(dx, dz) / 260, 0, 1);
}
const S = { hotelNights: 0, wheelRides: 0, ferries: 0, shifts: 0, visited: false };

// ===================================================================== snow
const SNOW_N = 2600, SNOW_R = 46, SNOW_H = 34;
let snow = null, snowPos = null, snowVel = null;
const SNOWY = { level: -1, target: 0, w: 0, state: '' };
// it only snows when the county's weather brings rain: rain = steady snow, thunderstorm = a blizzard; sunny, overcast and fog stay dry
const SNOW_FOR = { rain: 0.55, storm: 1 };
function buildSnow() {
  const g = new THREE.BufferGeometry();
  snowPos = new Float32Array(SNOW_N * 3); snowVel = new Float32Array(SNOW_N);
  for (let i = 0; i < SNOW_N; i++) { snowPos[i * 3] = rand(-SNOW_R, SNOW_R); snowPos[i * 3 + 1] = rand(-4, SNOW_H); snowPos[i * 3 + 2] = rand(-SNOW_R, SNOW_R); snowVel[i] = rand(1.1, 2.2); }
  g.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
  const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  snow = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.38, map: t, transparent: true, depthWrite: false, opacity: 0.9, color: 0xffffff }));
  snow.frustumCulled = false; snow.visible = false; snow.userData.noBatch = true;
  G.scene.add(snow);
}
function updateSnow(dt) {
  const cam = G.camera.position;
  SNOWY.w = boreality(cam.x, cam.z);
  const ws = (G.weather && G.weather.state) || 'clear';
  SNOWY.target = SNOW_FOR[ws] || 0;
  if (SNOWY.level < 0) SNOWY.level = SNOWY.target;   // first frame: start in step with the weather
  if (ws !== SNOWY.state) {
    if (SNOWY.state && SNOWY.w > 0.5) {
      if (ws === 'storm') UI.notify('🌨️ Blizzard on Isla Boreal. Visibility is dropping.', 4000);
      else if (ws === 'rain') UI.notify('🌨️ Snow is falling on Isla Boreal.', 3500);
    }
    SNOWY.state = ws;
  }
  SNOWY.level = lerp(SNOWY.level, SNOWY.target, Math.min(1, dt * 0.06));
  const L = SNOWY.level, w = SNOWY.w;
  G.climate = w > 0 ? { w, fogC: 0xdfe7ef, fogN: lerp(60, 8, L), fogF: lerp(900, 230, L), rain: 0 } : null;
  snow.visible = w > 0.02 && L > 0.02;
  if (!snow.visible) return;
  snow.position.set(cam.x, cam.y - 8, cam.z);
  const n = Math.floor(SNOW_N * clamp(L * 1.1, 0, 1) * w);
  snow.geometry.setDrawRange(0, n);
  const wind = Math.sin(G.time * 0.07) * (0.6 + L * 2.2), t = G.time;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    snowPos[k + 1] -= snowVel[i] * dt * (1 + L * 0.6);
    snowPos[k] += (wind + Math.sin(t * 1.3 + i) * 0.35) * dt;
    snowPos[k + 2] += Math.cos(t * 1.1 + i * 0.7) * 0.3 * dt;
    if (snowPos[k + 1] < -6) { snowPos[k + 1] = SNOW_H; snowPos[k] = rand(-SNOW_R, SNOW_R); snowPos[k + 2] = rand(-SNOW_R, SNOW_R); }
    if (snowPos[k] > SNOW_R) snowPos[k] -= 2 * SNOW_R; else if (snowPos[k] < -SNOW_R) snowPos[k] += 2 * SNOW_R;
  }
  snow.geometry.attributes.position.needsUpdate = true;
  snow.material.opacity = 0.55 + 0.4 * L;
}
function snowReport() {
  const L = SNOWY.level;
  return `${L > 0.8 ? 'Heavy snowfall' : L > 0.4 ? 'Steady snow' : L > 0.05 ? 'Light snow' : 'No snow falling'}, −${Math.round(4 + L * 8)} °C in Villa Nieve, −${Math.round(12 + L * 8)} °C at the summit. ${Math.round(120 + L * 40)} cm of base on the pistes.`;
}

// ===================================================================== Pico Boreal on the horizon
// The world's fog swallows everything past ~1 km, which would hide the highest mountain of the islands from the sea.
// A light copy of the massif (heights above 60 m, a 16 m grid) ignores the fog and fades in only from far away,
// where the real terrain has already dissolved into the haze.
let ridge = null;
function buildRidge() {
  const STEP = 16, R = 760, cx = BO_PEAK.x, cz = BO_PEAK.z, n = Math.ceil(2 * R / STEP) + 1;
  const pos = [], col = [], idx = [], id = new Int32Array(n * n).fill(-1);
  const snowC = new THREE.Color(0xf4f7fb), rockC = new THREE.Color(0x7d8794);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = cx - R + i * STEP, z = cz - R + j * STEP, h = boHeight(x, z);
    if (h < 40 || !boIn(x, z)) continue;
    id[j * n + i] = pos.length / 3;
    pos.push(x, h + 1.5, z);
    const sl = Math.hypot(boHeight(x + 4, z) - boHeight(x - 4, z), boHeight(x, z + 4) - boHeight(x, z - 4)) / 8;
    const c = snowC.clone().lerp(rockC, clamp((sl - 0.8) * 1.2, 0, 0.7)); col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
    const a = id[j * n + i], b = id[j * n + i + 1], c = id[(j + 1) * n + i], d = id[(j + 1) * n + i + 1];
    if (a >= 0 && b >= 0 && c >= 0) idx.push(a, c, b);
    if (b >= 0 && c >= 0 && d >= 0) idx.push(b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  ridge = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0, depthWrite: false }));
  ridge.userData.noBatch = true; ridge.frustumCulled = false; ridge.visible = false; ridge.renderOrder = -1;
  G.scene.add(ridge);
}
const _haze = new THREE.Color();
function updateRidge() {
  if (!ridge) return;
  const cam = G.camera.position, d = Math.hypot(cam.x - BO_PEAK.x, cam.z - BO_PEAK.z);
  // fade in from 750 m out; thick snow on the island itself hides it again
  const o = clamp((d - 750) / 250, 0, 1) * clamp(1.4 - SNOWY.w * SNOWY.level * 1.6, 0, 1) * clamp((3000 - d) / 400, 0, 1);
  ridge.visible = o > 0.02;
  if (!ridge.visible) return;
  ridge.material.opacity = o * 0.92;
  // tint toward the haze with distance (aerial perspective), and darker at night
  _haze.copy(G.scene.fog.color);
  ridge.material.color.setRGB(1, 1, 1).lerp(_haze, clamp(0.25 + (d - 750) / 4000, 0.25, 0.7));
}

// ===================================================================== snow settling on cars (and melting off them elsewhere)
const _box = new THREE.Box3(), capMat = new THREE.MeshStandardMaterial({ color: 0xf6f9fc, roughness: 0.95 });
function roofOf(v) {
  if (v._roof) return v._roof;
  const r = v.root, pos = r.position.clone(), q = r.quaternion.clone(), s = r.scale.clone();
  r.position.set(0, 0, 0); r.quaternion.identity(); r.scale.set(1, 1, 1); r.updateMatrixWorld(true);
  _box.setFromObject(r);
  r.position.copy(pos); r.quaternion.copy(q); r.scale.copy(s); r.updateMatrixWorld(true);
  v._roof = { y: _box.max.y, w: _box.max.x - _box.min.x, l: _box.max.z - _box.min.z, cz: (_box.max.z + _box.min.z) / 2 };
  return v._roof;
}
let capT = 0;
function updateCarSnow(dt) {
  capT -= dt; if (capT > 0) return; capT = 0.5;
  let budget = 3;
  for (const v of G.vehicles || []) {
    if (!v.root || v.dead || v.isBoat || v.isAircraft) continue;
    const here = boIn(v.pos.x, v.pos.z) && boHeight(v.pos.x, v.pos.z) > 0.3;
    if (here) {
      v._snowT = (v._snowT || 0) + 0.5;
      if (!v._snowCap && v._snowT > 4 && budget-- > 0) {
        const rf = roofOf(v);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(rf.w * 0.62, 0.1, rf.l * 0.36), capMat);
        cap.position.set(0, rf.y - 0.02, rf.cz - rf.l * 0.04); cap.userData.noBatch = true; cap.castShadow = false;
        const hood = new THREE.Mesh(new THREE.BoxGeometry(rf.w * 0.7, 0.06, rf.l * 0.18), capMat);
        hood.position.set(0, rf.y * 0.68, rf.cz + rf.l * 0.36); hood.userData.noBatch = true;
        v.root.add(cap); v.root.add(hood); v._snowCap = [cap, hood];
      }
    } else if (v._snowCap) {
      v._snowT = (v._snowT || 0) - 0.5;
      if (v._snowT < -60) { for (const m of v._snowCap) { v.root.remove(m); m.geometry.dispose(); } v._snowCap = null; v._snowT = 0; }
    }
  }
}

// ===================================================================== Puerto Aurora: the wheel, the bay lights, the cranes, the yachts
const WHEEL_W = 0.021;   // rad/s: one turn in ~5 minutes
let wheelCabins = [], wheelRide = null;
class WheelCabin extends Ride {
  constructor(i) {
    const g = new THREE.Group();
    const m = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.3, ...o });
    const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); g.add(o); return o; };
    const glass = m(0x9fd8ff, { transparent: true, opacity: 0.35, emissive: 0x2a6f99, emissiveIntensity: 0.25 });
    add(new THREE.SphereGeometry(1.7, 16, 12), glass, 0, 0, 0).scale.set(1, 0.8, 1.4);
    add(new THREE.CylinderGeometry(1.4, 1.4, 0.15, 16), m(0xdde3e8), 0, -1.1, 0).scale.set(1, 1, 1.4);
    add(new THREE.BoxGeometry(0.15, 1.2, 0.15), m(0xdde3e8), 0, 1.7, 0);
    add(new THREE.BoxGeometry(2, 0.35, 0.5), m(0x33475b), 0, -0.85, -1.2);
    add(new THREE.BoxGeometry(2, 0.35, 0.5), m(0x33475b), 0, -0.85, 1.2);
    g.traverse((o) => { o.userData.noBatch = true; });
    super('Aurora Eye', 'wheelcabin', g, [[-0.45, -1.37, -1.2], [0.45, -1.37, -1.2], [-0.45, -1.37, 1.2], [0.45, -1.37, 1.2]], 0.01, 0);
    this.quiet = true; this.camDist = 10; this.camH = 1.5; this.i = i;
  }
  ridePrompt(I) {
    const w = wheelRide;
    UI.prompt(`🎡 Aurora Eye — ${w ? Math.round(clamp(w.turned / (2 * Math.PI), 0, 1) * 100) : 0}% of the turn  •  <b>Space</b> skip to the end`);
    if (I.pressed('Space') && w && !w.skip) { w.skip = true; fade(() => endWheel()); }
  }
}
function wheelAngle(i) { const E = G.boWheel; return E.group.rotation.x + i * 2 * Math.PI / AURORA_EYE.cabins; }
function wheelPos(i) { const E = G.boWheel, a = wheelAngle(i); return [E.x + 2.2, E.y0 + E.hub + Math.sin(a) * (E.r - 1.2), E.z + Math.cos(a) * (E.r - 1.2)]; }
function buildWheelCabins() {
  if (!G.boWheel) return;
  for (let i = 0; i < AURORA_EYE.cabins; i++) wheelCabins.push(new WheelCabin(i));
}
function rideWheel() {
  if (!G.boWheel) return;
  // the cabin closest to the bottom of the wheel
  let best = 0, by = 1e9;
  wheelCabins.forEach((c, i) => { const y = wheelPos(i)[1]; if (y < by) { by = y; best = i; } });
  const c = wheelCabins[best];
  UI.closeMenu();
  fade(() => { const p = P(); if (p.vehicle) p.exitVehicle(); p.enterVehicle(c, 0); p.root.scale.setScalar(1); wheelRide = { c, turned: 0 }; S.wheelRides++; UI.notify('🎡 The Aurora Eye: 100 m over the bay. The view is best at the top.', 4000); });
  return true;
}
function endWheel() {
  const p = P();
  if (wheelRide && p.vehicle === wheelRide.c) { p.exitVehicle(); const b = BO_SPOTS.wheel; placeAt(b[0], b[1], -Math.PI / 2); UI.notify('🎡 Back on the ground. What a view.', 3000); }
  wheelRide = null;
}
function updateCity(dt) {
  const t = G.time, night = G.isNight;
  if (G.boWheel) {
    const E = G.boWheel;
    E.group.rotation.x += WHEEL_W * dt;
    wheelCabins.forEach((c, i) => { const [x, y, z] = wheelPos(i); c.roll = 0; c.place(x, y, z, Math.PI / 2); c.root.rotation.set(0, Math.PI / 2, Math.sin(t * 0.8 + i) * 0.02, 'YXZ'); });
    if (wheelRide) {
      wheelRide.turned += WHEEL_W * dt;
      if (wheelRide.turned >= 2 * Math.PI && !wheelRide.skip) { wheelRide.skip = true; fade(() => endWheel()); }
      if (P().vehicle !== wheelRide.c) wheelRide = null;
    }
  }
  if (G.boBayLight) {
    const h = (t * 0.02) % 1;
    G.boBayLight.emissive.setHSL(night ? h : 0.55, night ? 0.9 : 0.6, night ? 0.55 : 0.5);
    G.boBayLight.emissiveIntensity = night ? 1.6 : 0.35;
  }
  if (G.boGlobes) G.boGlobes.emissiveIntensity = night ? 1.5 : 0.35;
  for (const c of G.boCranes || []) {
    const u = 0.5 + 0.5 * Math.sin(t * 0.09 + c.ph), lift = 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(t * 0.18 + c.ph * 2));
    c.trolley.position.z = lerp(-8, 50, u);
    c.cable.scale.y = lift; c.cable.position.y = -10 * lift; c.box.position.y = -20 * lift - 1.3;
  }
  (G.boYachts || []).forEach((y, i) => { y.position.y = -0.5 + Math.sin(t * 0.8 + i * 1.7) * 0.07; y.rotation.z = Math.sin(t * 0.6 + i) * 0.02; });
}

// ===================================================================== ferries: Coral Beach ⇄ Puerto Aurora, Villa Esmeralda ⇄ Puerto Aurora
const DOCK = 40, SAIL = 46, CYCLE = 2 * (DOCK + SAIL);
const ROUTES = [
  { key: 'coral', name: 'M/V AURORA', from: () => BO_SPOTS.ferryMain, dest: 'Coral Beach (Verano)', col: 0xb3261e, phase: 0 },
  { key: 'es', name: 'M/V NIEVE', from: () => BO_SPOTS.ferryEs, dest: 'Villa Esmeralda (Isla Esmeralda)', col: 0x1f7a5c, phase: DOCK + SAIL },
];
function ferryModel(name, col) {
  const g = new THREE.Group();
  const m = (c, r = 0.7, mt = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt });
  const box = (w, h, d, mat, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  box(10, 2.8, 40, m(0x1c2a3a), 0, 0.3, 0);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(5, 8, 4), m(0x1c2a3a)); bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.scale.set(1, 1, 0.42); bow.position.set(0, 0.3, 23.5); g.add(bow);
  box(10.2, 0.4, 40.2, m(col), 0, 1.8, 0);
  box(8.6, 3, 26, m(0xf4f4f2), 0, 3.3, -4);
  box(8.7, 1, 26.1, m(0x2b4a66, 0.15, 0.5), 0, 3.6, -4);
  box(7, 2.4, 11, m(0xf4f4f2), 0, 6, -2);
  box(7.1, 0.8, 11.1, m(0x2b4a66, 0.15, 0.5), 0, 6.3, -2);
  box(8.8, 0.25, 26.2, m(0xf6f9fc, 0.95), 0, 4.9, -4);   // snow on the cabin roof
  box(7.2, 0.25, 11.2, m(0xf6f9fc, 0.95), 0, 7.3, -2);
  const fun = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, 3.2, 12), m(col)); fun.position.set(0, 8.6, -8); g.add(fun);
  const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d');
  x.fillStyle = '#1c2a3a'; x.fillRect(0, 0, 256, 48); x.fillStyle = '#fff'; x.font = 'bold 28px sans-serif'; x.textAlign = 'center'; x.fillText(name, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(11, 2), new THREE.MeshBasicMaterial({ map: t })); p.position.set(s * 5.02, 0.6, 3); p.rotation.y = s * Math.PI / 2; g.add(p); }
  g.traverse((o) => { o.userData.noBatch = true; });
  G.scene.add(g);
  return g;
}
const angTo = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
function ferryAt(R, t) {
  const A = R.from().dock, B = BO_SPOTS.ferryIsland.dock, hAB = angTo(A, B), hBA = angTo(B, A);
  const leg = (from, to, h0, h1, u) => {
    const e = u * u * (3 - 2 * u), turn = Math.min(1, u / 0.22);
    let dh = h1 - h0; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    return [lerp(from[0], to[0], e), lerp(from[1], to[1], e), h0 + dh * turn * turn * (3 - 2 * turn)];
  };
  if (t < DOCK) return [A[0], A[1], hBA, 'away', DOCK - t];
  if (t < DOCK + SAIL) return [...leg(A, B, hBA, hAB, (t - DOCK) / SAIL), 'toBoreal', DOCK + SAIL - t];
  if (t < 2 * DOCK + SAIL) return [B[0], B[1], hAB, 'boreal', 2 * DOCK + SAIL - t];
  return [...leg(B, A, hAB, hBA, (t - 2 * DOCK - SAIL) / SAIL), 'toAway', CYCLE - t];
}
// where each route's boat docks at Puerto Aurora: side by side along the pier
function routeDockB(R) { const d = BO_SPOTS.ferryIsland.dock; return R.key === 'es' ? [d[0] - 28, d[1] + 4] : d; }
function ferryAtR(R) { const B0 = BO_SPOTS.ferryIsland.dock; const saved = B0.slice(); const b = routeDockB(R); B0[0] = b[0]; B0[1] = b[1]; const r = ferryAt(R, R.t); B0[0] = saved[0]; B0[1] = saved[1]; return r; }
function ferryMenu(R, atBoreal) {
  const here = atBoreal ? BO_SPOTS.ferryIsland : R.from(), there = atBoreal ? R.from() : BO_SPOTS.ferryIsland;
  const dest = atBoreal ? R.dest : 'Puerto Aurora (Isla Boreal)';
  const items = () => {
    const [, , , st, left] = ferryAtR(R);
    const docked = atBoreal ? 'boreal' : 'away', coming = atBoreal ? 'toBoreal' : 'toAway';
    const note = st === docked ? `${R.name} is at the pier, leaves in ${Math.ceil(left)} s` : st === coming ? `${R.name} is on its way here, ${Math.ceil(left)} s` : 'across the water, next crossing soon';
    const car = G.myCar && !G.myCar.dead && !G.myCar.removed && !G.myCar.isBoat && !G.myCar.isAircraft && Math.hypot(G.myCar.pos.x - here.kiosk[0], G.myCar.pos.z - here.kiosk[1]) < 90 ? G.myCar : null;
    const list = [{ name: `Foot passenger to ${dest}`, note, price: 40, kind: 'custom', buy: () => cross(here, there, null, atBoreal, R) }];
    if (car) list.push({ name: `Passenger + your car to ${dest}`, note: 'your car rides on the car deck', price: 100, kind: 'custom', buy: () => cross(here, there, car, atBoreal, R) });
    else list.push({ name: 'Passenger + car', note: 'park your own car near the terminal first', price: 100, kind: 'custom', disabled: 'Park your own car (from the garage or the dealership) near the ferry terminal first.', buy: () => false });
    return list;
  };
  menu(`FERRY ${R.name}`, `${atBoreal ? 'PUERTO AURORA → ' + R.dest.toUpperCase() : R.dest.toUpperCase() + ' → PUERTO AURORA'}  •  every ${Math.round(CYCLE / 60 * 10) / 10} min`, items, here.kiosk, { greet: [] });
}
function cross(here, there, car, atBoreal, R) {
  UI.closeMenu();
  fade(() => {
    const a = there.arrive;
    placeAt(a[0], a[1], a[2]);
    if (car) { const c = there.car; car.pos.set(c[0], groundY(c[0], c[1], 20) + 0.5, c[1]); car.heading = c[2]; car.vx = car.vz = 0; car.vy = 0; if (car.spd !== undefined) car.spd = 0; }
    S.ferries++;
    UI.notify(!atBoreal ? `⛴️ ${R.name} into <b>Puerto Aurora</b>, Isla Boreal. Wrap up warm: the bay promenade is to the east, the ski shuttle leaves from the terminal.` : `⛴️ ${R.name} into <b>${R.dest}</b>.`, 7000);
  });
  return true;
}

// ===================================================================== buses: the city loop and the ski shuttle (Rides that follow the roads)
// the graph runs on over the Puente Maravilla: the park island's roads join Boreal's (Línea 2 goes to the park gate)
const PKN = PK_NODES.map((n) => ({ ...n, k: 'pk:' + n.k })), PKE = PK_EDGES.map(([a, b]) => ['pk:' + a, 'pk:' + b]);   // (the two islands share some node names)
const NK = Object.fromEntries([...BO_NODES, ...PKN].map((n) => [n.k, n]));
const ADJ = {}; for (const [a, b] of [...BO_EDGES, ...PKE, ['pk:' + PK_LINK[0], PK_LINK[1]]]) { (ADJ[a] || (ADJ[a] = [])).push(b); (ADJ[b] || (ADJ[b] = [])).push(a); }
function route(a, b) {   // Dijkstra over the island's road graph
  const dist = { [a]: 0 }, prev = {}, open = new Set([a]);
  while (open.size) {
    let u = null; for (const k of open) if (u === null || dist[k] < dist[u]) u = k;
    open.delete(u); if (u === b) break;
    for (const v of ADJ[u] || []) { const d = dist[u] + Math.hypot(NK[u].x - NK[v].x, NK[u].z - NK[v].z); if (dist[v] === undefined || d < dist[v]) { dist[v] = d; prev[v] = u; open.add(v); } }
  }
  const out = [b]; while (out[0] !== a) { const p = prev[out[0]]; if (!p) return null; out.unshift(p); }
  return out;
}
function linePath(keys, loop) {
  let pts = keys.map((k) => [NK[k].x, NK[k].z]);
  if (loop) pts.push(pts[0]);
  // round the corners (Chaikin), then offset to the right-hand lane
  for (let it = 0; it < 2; it++) { const q = [pts[0]]; for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; q.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]); } q.push(pts[pts.length - 1]); pts = q; }
  const out = []; let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
    const x = pts[i][0] - nx * 2.4, z = pts[i][1] - nz * 2.4;
    if (out.length) s += Math.hypot(x - out[out.length - 1].x, z - out[out.length - 1].z);
    out.push({ x, z, s });
  }
  return out;
}
function pathAt(path, s) {
  const L = path[path.length - 1].s; s = ((s % L) + L) % L;
  let lo = 0, hi = path.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path[m].s <= s) lo = m; else hi = m; }
  const a = path[lo], b = path[hi], t = (s - a.s) / (b.s - a.s || 1);
  return [lerp(a.x, b.x, t), lerp(a.z, b.z, t), Math.atan2(b.x - a.x, b.z - a.z)];
}
function nearestS(path, x, z) { let best = 0, bd = 1e9; for (const p of path) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p.s; } } return best; }
function busModel(col, label) {
  const g = new THREE.Group();
  const m = (c, r = 0.5, mt = 0.2, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt, ...o });
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(2.5, 2.4, 11), m(0xf1f3f5), 0, 1.75, 0);
  add(new THREE.BoxGeometry(2.52, 0.5, 11.02), m(col), 0, 0.85, 0);
  add(new THREE.BoxGeometry(2.54, 0.9, 9.6), m(0x2b3f52, 0.1, 0.5), 0, 2.25, -0.4);
  add(new THREE.BoxGeometry(2.3, 1.1, 0.1), m(0x2b3f52, 0.1, 0.5), 0, 2.2, 5.5);
  add(new THREE.BoxGeometry(2.5, 0.22, 10.6), m(0xf6f9fc, 0.95, 0), 0, 3.06, 0);   // snow on the roof
  for (const z of [-3.6, 3.6]) for (const s of [-1, 1]) { const w = add(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 14), m(0x1a1a1a, 0.8), s * 1.15, 0.5, z); w.rotation.z = Math.PI / 2; }
  const c = document.createElement('canvas'); c.width = 256; c.height = 40; const x = c.getContext('2d');
  x.fillStyle = '#111'; x.fillRect(0, 0, 256, 40); x.fillStyle = '#ffb000'; x.font = 'bold 26px monospace'; x.textAlign = 'center'; x.fillText(label, 128, 29);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.33), new THREE.MeshBasicMaterial({ map: tx })); sg.position.set(0, 2.86, 5.53); g.add(sg);
  g.traverse((o) => { o.userData.noBatch = true; });
  return g;
}
class BoBus extends Ride {
  constructor(line, i) {
    const seats = [[0.7, 0.75, 4.3]]; for (let r = 0; r < 4; r++) for (const sx of [-0.65, 0.65]) seats.push([sx, 0.75, 2.6 - r * 1.6]);
    super(line.name, 'bus', busModel(line.col, line.label), seats, 0.01, 0);
    this.line = line; this.s = i * line.L / line.n; this.dwell = 0; this.isBoBus = true; this.camDist = 13; this.camH = 3; this.v = 0;
    this.nextStop = 0; this.getOff = false;
  }
  ridePrompt(I) {
    const L = this.line, st = L.stops[this.nextStop];
    UI.prompt(this.dwell > 0 ? `🚌 ${L.name} at <b>${L.stops[this.atStop].name}</b>  •  <b>E</b> get off` : `🚌 ${L.name} → next stop <b>${st.name}</b>  •  <b>Space</b> skip there  •  <b>E</b> get off there`);
    if (I.pressed('KeyE')) { if (this.dwell > 0) { busGetOff(this); return; } this.getOff = !this.getOff; UI.notify(this.getOff ? `🔔 Stop requested: ${st.name}` : 'Stop request cancelled.', 1500); }
    if (I.pressed('Space') && this.dwell <= 0 && !this.skipping) { this.skipping = true; fade(() => { this.skipping = false; this.s = st.s - 0.5; }); }
  }
}
function busGetOff(bus) {
  const p = P();
  if (p.vehicle !== bus) return;
  const st = bus.line.stops[bus.atStop];
  p.exitVehicle();
  placeAt(st.kx, st.kz, bus.heading);
  UI.notify(`🚌 ${st.name}.`, 2000);
}
const LINES = [];
function buildLines() {
  const defs = [
    { key: 'L1', name: 'Bus Línea 1 • Bahía Aurora', label: 'L1 BAHÍA', col: 0x1c64d6, n: 3, loop: true, fare: 3,
      via: ['c04', 'c44', 'c84', 'c94', 'c124', 'c120', 'c80', 'c40', 'c00'],
      stops: [['c04', 'Terminal de Ferris'], ['c44', 'Hotel Aurora Arc'], ['c84', 'Aurora Eye'], ['c124', 'Terminal de Contenedores'], ['c80', 'Galería Cristal'], ['c00', 'Puerto Aurora Oeste']] },
    { key: 'SK', name: 'Ski Shuttle • Estación Pico Boreal', label: 'SKI SHUTTLE', col: 0xd62f2f, n: 2, loop: false, fare: 6,
      via: ['c24', 'f0', 'v0', 'v3'],
      stops: [['c24', 'Puerto Aurora Centro'], ['f0', 'Terminal de Ferris'], ['v0', 'Villa Nieve'], ['v3', 'Estación Pico Boreal']] },
    { key: 'L2', name: 'Bus Línea 2 • Parque Maravilla', label: 'L2 MARAVILLA', col: 0x9b5de5, n: 2, loop: false, fare: 4, pk: true,
      via: ['oc', 'c24', 'bw', 'pk:g0'],
      stops: [['oc', 'Oceanario Boreal'], ['c24', 'Puerto Aurora Centro'], ['bw', 'Puente Maravilla (Boreal)'], ['pk:g0', 'Parque Maravilla']] },
  ];
  for (const d of defs) {
    let keys = [];
    for (let i = 0; i + 1 < d.via.length; i++) { const r = route(d.via[i], d.via[i + 1]); if (!r) { console.warn('bus route gap', d.via[i], d.via[i + 1]); continue; } keys.push(...(keys.length ? r.slice(1) : r)); }
    if (d.loop) { const r = route(d.via[d.via.length - 1], d.via[0]); if (r) keys.push(...r.slice(1, -1)); }
    else keys = [...keys, ...keys.slice(0, -1).reverse().slice(0, -1)];   // there and back as one loop
    const path = linePath(keys, true), L = path[path.length - 1].s;
    const line = { ...d, path, L, stops: [], buses: [], waiting: [] };
    for (const [k, nm] of d.stops) {
      const n = NK[k];
      // a stop on each pass of the node (the shuttle passes its middle stops twice)
      // (the corners are rounded, so the path passes up to ~20 m from a junction node: take the closest point of each pass)
      const groups = [];
      for (const p of path) {
        const d = Math.hypot(p.x - n.x, p.z - n.z); if (d > 32) continue;
        const g = groups.find((q) => Math.abs(q.s - p.s) < 80);
        if (!g) groups.push({ s: p.s, d }); else if (d < g.d) { g.s = p.s; g.d = d; }
      }
      if (groups.length > 1) { groups.sort((a, b) => a.s - b.s); const f = groups[0], l = groups[groups.length - 1]; if (f.s + L - l.s < 80) groups.pop(); }   // the loop's seam
      for (const g of groups) { const st = kerbStop(path, L, g.s); line.stops.push({ name: nm, ...st }); }
    }
    line.stops.sort((a, b) => a.s - b.s);
    for (let i = 0; i < d.n; i++) { const b = new BoBus(line, i); line.buses.push(b); }
    LINES.push(line);
    // a stop sign and a kiosk at each stop
    const seen = new Set();
    for (const st of line.stops) {
      const key = st.name + Math.round(st.kx / 20); if (seen.has(key)) continue; seen.add(key);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), new THREE.MeshStandardMaterial({ color: 0x444444 }));
      pole.position.set(st.kx, groundY(st.kx, st.kz, 50) + 1.4, st.kz); pole.userData.noBatch = true; G.scene.add(pole);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.06), new THREE.MeshStandardMaterial({ color: d.col, emissive: d.col, emissiveIntensity: 0.3 }));
      plate.position.set(st.kx, groundY(st.kx, st.kz, 50) + 2.7, st.kz); plate.userData.noBatch = true; G.scene.add(plate);
      kiosk(st.kx, st.kz, '', () => waitForBus(line, st), 3.5, () => !P().vehicle && waitBus?.st !== st);
      Object.defineProperty(G.kiosks[G.kiosks.length - 1], 'label', { get: () => `🚌 ${line.name}: wait here (${st.name}) • ${etaText(line, st)}` });
      BO_SPOTS.stops.push({ line: line.key, name: st.name, x: st.kx, z: st.kz });
    }
  }
}
function etaText(line, st) {
  let best = 1e9; for (const b of line.buses) { const d = ((st.s - b.s) % line.L + line.L) % line.L; best = Math.min(best, d); }
  return best < 15 ? 'bus here now' : `next bus ~${Math.max(1, Math.round(best / 9 / 60 * 60))} s`;
}
let waitBus = null;
function waitForBus(line, st) { waitBus = { line, st }; UI.notify(`🚌 Waiting for the ${line.name.split(' •')[0]} (${money(line.fare)}${G.boSki && G.boSki.S.passUntil > nowMin() && line.key === 'SK' ? ', free with your ski pass' : ''}).`, 2500); }
// The stop's sign stands on the pavement: step right from the bus lane until clear of every road surface; beside a
// junction (a side street to the right) slide the stop along the route to the nearest stretch with a kerb.
function kerbStop(path, L, s0) {
  for (let k = 0; k <= 16; k++) {
    const s = ((s0 + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 3)) % L + L) % L, [x, z, h] = pathAt(path, s);
    const rx = -Math.cos(h), rz = Math.sin(h);
    for (let o = 2.6; o <= 9; o += 0.5) if (roadInto(x + rx * o, z + rz * o) < -0.6) return { s, x, z, kx: x + rx * o, kz: z + rz * o };
  }
  const [x, z, h] = pathAt(path, s0);
  return { s: s0, x, z, kx: x - Math.cos(h) * 2.6, kz: z + Math.sin(h) * 2.6 };
}
const BUS_V = 10, DWELL = 12;
function updateBuses(dt, near) {
  const pp = P().vehicle ? P().vehicle.pos : P().pos, nearPk = pp.x > PK.minX - 300 && pp.x < PK.maxX + 300 && pp.z > PK.minZ - 300 && pp.z < PK.maxZ + 300;
  for (const line of LINES) {
    for (const b of line.buses) {
      if (b.dwell > 0) {
        b.dwell -= dt; b.v = 0;
        // board the player waiting here
        if (waitBus && waitBus.line === line && Math.hypot(waitBus.st.x - b.pos.x, waitBus.st.z - b.pos.z) < 6 && !P().vehicle) {
          const seat = b.freeSeat(1);
          const free = line.key === 'SK' && G.boSki && G.boSki.S.passUntil > nowMin();
          if (seat > 0 && (free || G.money >= line.fare)) { if (!free) G.money -= line.fare; P().enterVehicle(b, seat); P().root.scale.setScalar(1); waitBus = null; UI.notify(`🚌 ${line.name}${free ? ' (ski pass)' : ` — ${money(line.fare)}`}.`, 2500); }
        }
        if (b.dwell <= 0) { b.dwell = 0; b.nextStop = (b.atStop + 1) % line.stops.length; }
      } else {
        const st = line.stops[b.nextStop];
        let d = ((st.s - b.s) % line.L + line.L) % line.L;
        const vt = d < 30 ? Math.max(2, BUS_V * d / 30) : BUS_V;
        b.v = lerp(b.v, vt, Math.min(1, dt * 1.2));
        const step = Math.min(b.v * dt, d);
        b.s = (b.s + step) % line.L; d -= step;
        if (d < 0.3) { b.dwell = DWELL; b.atStop = b.nextStop; if (P().vehicle === b && b.getOff) { b.getOff = false; busGetOff(b); } }
      }
      if (!(near || (line.pk && nearPk)) && P().vehicle !== b) { b.root.visible = false; continue; }
      b.root.visible = true;
      const [x, z, h] = pathAt(line.path, b.s);
      b.place(x, groundY(x, z, 400) + 0.05, z, h);
    }
  }
  if (waitBus && Math.hypot(P().pos.x - waitBus.st.kx, P().pos.z - waitBus.st.kz) > 12) waitBus = null;
  else if (waitBus && !P().vehicle) UI.prompt(`🚌 Waiting for the ${waitBus.line.name.split(' •')[0]}… ${etaText(waitBus.line, waitBus.st)}`);
}

// ===================================================================== taxi stands (a cab waits at each; the ride is a quick fade)
const STANDS = () => [
  { name: 'Terminal de Ferris', at: [BO_SPOTS.ferryIsland.kiosk[0] - 12, BO_SPOTS.ferryIsland.kiosk[1] - 14] },
  { name: 'Bahía Aurora', at: [108, -1482] },
  { name: 'Parque Maravilla', at: [PK_SPOTS.taxi[0], PK_SPOTS.taxi[1]] },
  { name: 'Villa Nieve', at: [-526, -2140] },
  { name: 'Estación Pico Boreal', at: [BO_BASE.x - 22, BO_BASE.z - 18] },
  { name: 'Mirador Boreal', at: [BO_MIRADOR.x - 16, BO_MIRADOR.z + 26] },
  { name: 'Terminal de Contenedores', at: [BO_SPOTS.portOffice ? BO_SPOTS.portOffice[0] - 10 : 780, BO_SPOTS.portOffice ? BO_SPOTS.portOffice[1] - 12 : -1350] },
];
function taxiMenu(here) {
  const list = STANDS().filter((s) => s.name !== here.name).map((s) => {
    const d = Math.hypot(s.at[0] - here.at[0], s.at[1] - here.at[1]), fare = Math.round(6 + d * 0.035);
    return { name: `Taxi to ${s.name}`, note: `${(d / 1000 * 1.3).toFixed(1)} km by road`, price: fare, kind: 'custom', buy: () => { UI.closeMenu(); fade(() => { placeAt(s.at[0] + 3, s.at[1] + 3); UI.notify(`🚕 ${s.name}. That's ${money(fare)}. Stay warm!`, 3000); }); return true; } };
  });
  menu('TAXI BOREAL', `STAND: ${here.name.toUpperCase()}  •  WINTER TYRES ON EVERY CAB`, list, here.at, { greet: [] });
}
function buildStands() {
  for (const s of STANDS()) {
    const m = makeCarModel(false, 0xf2c200, 'taxi');
    const x = s.at[0] + 4, z = s.at[1];
    m.root.position.set(x, groundY(x, z, 500), z); m.root.rotation.y = Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 1.4), capMat); cap.position.y = 1.6; m.root.add(cap);
    m.root.traverse((o) => { o.userData.noBatch = true; });
    G.scene.add(m.root);
    const sx = s.at[0] - 1, sz = s.at[1] - 3;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.06), new THREE.MeshStandardMaterial({ color: 0xf2c200, emissive: 0xf2c200, emissiveIntensity: 0.35 }));
    sign.position.set(sx, groundY(sx, sz, 500) + 2.6, sz); sign.userData.noBatch = true; G.scene.add(sign);
    kiosk(s.at[0], s.at[1], `🚕 Taxi stand: ${s.name}`, () => taxiMenu(s), 4);
    BO_SPOTS.stands.push({ name: s.name, x: s.at[0], z: s.at[1] });
  }
}

// ===================================================================== venues
const sleep = (h, msg) => { UI.closeMenu(); fade(() => { const p = P(); p.health = Math.max(p.health, 100); setClock(8); S.hotelNights++; UI.notify(msg, 6000); }); return true; };
function hotelMenu(h) {
  const at = h.at || [h.x, h.z];
  const items = [
    { name: 'A room for the night (sleep until 08:00)', note: `${h.stars}★`, price: h.price, kind: 'custom', buy: () => sleep(h, `🛏️ ${h.name}: a warm bed, snow falling past the window. Good morning!`) },
    { name: 'Hot breakfast', price: 18, kind: 'heal', value: 45 },
  ];
  if (h.spa) items.push({ name: 'Spa: sauna + hot tub in the snow', price: 60, kind: 'custom', buy: () => { const p = P(); p.health = 100; p.armor = Math.max(p.armor || 0, 25); UI.notify('♨️ Sauna, a roll in the snow, the hot tub. You feel brand new.', 4000); } });
  if (h.sky) items.push({ name: 'Lift to the Sky Deck (top of the Arc)', note: 'free for everyone', price: 0, kind: 'custom', buy: () => { UI.closeMenu(); fade(() => { const p = P(); p.pos.set(h.sky[0], h.sky[1] + 0.2, h.sky[2]); p.vy = 0; UI.notify('🌉 The Sky Deck of the Aurora Arc. <b>E</b> at the lift to go down.', 4000); }); return true; } });
  menu(h.name.toUpperCase(), `${'★'.repeat(h.stars)}  •  RECEPTION`, items, at, { greet: [] });
}
const CAFE_MENUS = {
  CAFÉ: [['Hot chocolate', 4, 15], ['Café con leche + cinnamon roll', 7, 25], ['Lingonberry waffle', 9, 30]],
  RESTAURANT: [['Cheese fondue for one', 28, 70], ['Raclette', 24, 60], ['Mulled wine', 6, 10]],
  BAR: [['Mulled wine', 6, 10], ['Hot toddy', 8, 12], ['Bowl of goulash soup', 12, 40]],
  'SUMMIT RESTAURANT': [['Mountain goulash', 19, 55], ['Hot chocolate with cream', 7, 20], ['Apple strudel', 9, 30]],
  LODGE: [['Elk stew', 22, 60], ['Hot cider', 6, 12], ['Cloudberry cake', 8, 25]],
  SEAFOOD: [['King crab legs', 42, 80], ['Fish soup', 14, 45], ['Smoked salmon sandwich', 11, 35]],
  RAMEN: [['Miso ramen', 14, 50], ['Gyoza', 8, 25], ['Hot sake', 7, 10]],
  BAKERY: [['Cardamom bun', 4, 15], ['Rye bread + soup', 9, 35], ['Coffee', 3, 8]],
  GRILL: [['Reindeer burger', 17, 55], ['Grilled char', 22, 60], ['Fries', 5, 15]],
  BISTRO: [['Croque monsieur', 12, 40], ['Onion soup', 11, 40], ['Crème brûlée', 8, 20]],
};
function cafeMenu(c) {
  const k = CAFE_MENUS[c.kind] ? c.kind : /MARISQ/.test(c.name.toUpperCase()) ? 'SEAFOOD' : /RAMEN/.test(c.name.toUpperCase()) ? 'RAMEN' : /PANAD/.test(c.name.toUpperCase()) ? 'BAKERY' : /GRILL/.test(c.name.toUpperCase()) ? 'GRILL' : /BISTR/.test(c.name.toUpperCase()) ? 'BISTRO' : 'CAFÉ';
  const items = CAFE_MENUS[k].map(([n, p, hp]) => ({ name: `${n} (+${hp} HP)`, price: p, kind: 'heal', value: hp }));
  menu(c.name.toUpperCase(), c.summit ? 'CUMBRE DEL PICO BOREAL • 440 m' : c.village ? 'VILLA NIEVE' : c.mirador ? 'MIRADOR BOREAL' : 'PUERTO AURORA', items, c.at, { greet: [] });
}
const WINTER = [[0x8b1e2d, 'Burgundy parka'], [0x1f3b5c, 'Navy down jacket'], [0x2f5d3a, 'Forest-green wool coat'], [0xe8e2d4, 'Cream fleece'], [0x111111, 'Black puffer']];
function shopMenu(s) {
  let items;
  if (s.kind === 'coats' || s.kind === 'outdoor') items = WINTER.map(([c, n]) => ({ name: `${n} + beanie`, price: s.kind === 'coats' ? 140 : 110, kind: 'custom', buy: () => { const p = P(); recolor(p, { ...p.look, top: 'jacket', shirt: c, hat: 'beanie', hatC: c === 0x111111 ? 0xb3261e : 0x222222 }); UI.notify('🧥 Much warmer.'); } }));
  else if (s.kind === 'pharmacy') items = [{ name: 'First-aid kit (+60 HP)', price: 25, kind: 'heal', value: 60 }, { name: 'Lip balm and hand warmers (+15 HP)', price: 6, kind: 'heal', value: 15 }];
  else if (s.kind === 'grocery') items = [{ name: 'Rye crispbread and cheese (+20 HP)', price: 5, kind: 'heal', value: 20 }, { name: 'Thermos of soup (+35 HP)', price: 8, kind: 'heal', value: 35 }];
  else if (s.kind === 'choc') items = [{ name: 'Box of truffles (+20 HP)', price: 14, kind: 'heal', value: 20 }, { name: 'Thick drinking chocolate (+25 HP)', price: 6, kind: 'heal', value: 25 }];
  else items = [{ name: `Browse ${s.name}`, price: 0, kind: 'custom', buy: () => { UI.notify(pick(['Nothing you need today, but it is warm in here.', 'The shopkeeper recommends coming back for the winter sale.', 'You leave with a free postcard of the Aurora Eye.'])); return false; } },
    { name: 'A souvenir snow globe of Puerto Aurora', price: 18, kind: 'custom', buy: () => UI.notify('❄️ Shake it and the tiny wheel disappears in a blizzard.') }];
  menu(s.name.toUpperCase(), 'PUERTO AURORA', items, [s.x, s.z], { greet: [] });
}
function mallMenu() {
  menu('GALERÍA CRISTAL', 'THE GLASS DOMES OF PUERTO AURORA  •  OPEN EVERY DAY', [
    ...WINTER.slice(0, 3).map(([c, n]) => ({ name: `${n} (Nordic Outfitters)`, price: 180, kind: 'custom', buy: () => { const p = P(); recolor(p, { ...p.look, top: 'jacket', shirt: c, hat: 'beanie', hatC: 0x222222 }); UI.notify('🛍️ Bought at Nordic Outfitters.'); } })),
    { name: 'Food court: cinnamon bun and coffee (+25 HP)', price: 7, kind: 'heal', value: 25 },
    { name: 'Random new outfit', price: 90, kind: 'outfit' },
  ], BO_SPOTS.mall, { greet: [] });
}
function rinkMenu() {
  menu('PISTA DE HIELO AURORA', 'OPEN-AIR ICE RINK  •  SKATE RENTAL', [
    { name: 'Skates for an hour (you skate a few laps)', price: 10, kind: 'custom', buy: () => { UI.closeMenu(); fade(() => { const p = P(); p.health = Math.min(100, p.health + 15); setClock(((nowMin() + 60) % 1440) / 60); const R = BO_SPOTS.rink; placeAt(R.hut[0], R.hut[1]); UI.notify(pick(['⛸️ An hour of laps under the lights. You only fell over twice.', '⛸️ You manage a wobbly spin. A child applauds.', '⛸️ Round and round under the Christmas tree. Lovely.']), 5000); }); return true; } },
    { name: 'Hot chocolate at the rink hut (+15 HP)', price: 4, kind: 'heal', value: 15 },
  ], BO_SPOTS.rink.hut, { greet: [] });
}
function portMenu() {
  menu('TERMINAL DE CONTENEDORES', 'PUERTO AURORA  •  PORT OFFICE', [
    { name: 'Work a shift on the quay (2 h)', note: 'lashing containers on the Boreal Star', price: 0, kind: 'custom', buy: () => { UI.closeMenu(); fade(() => { setClock(((nowMin() + 120) % 1440) / 60); const pay = 160 + Math.round(Math.random() * 60); G.money += pay; S.shifts++; SFX.cash && SFX.cash(); UI.notify(`🏗️ Two cold hours on the quay. Pay: <b>${money(pay)}</b>.`, 5000); }); return true; } },
    { name: 'Ask about the cranes', price: 0, kind: 'custom', buy: () => { UI.notify('🏗️ "Four ship-to-shore cranes, 45 m tall. In a blizzard we stop: the boxes swing like pendulums."', 6000); return false; } },
  ], BO_SPOTS.portOffice, { greet: [] });
}

// ===================================================================== people, dressed for the cold
const COATS = [0x8b1e2d, 0x1f3b5c, 0x2f5d3a, 0xe8e2d4, 0x111111, 0x5b4636, 0x6c3d8c, 0xb3261e, 0x0f6f73, 0x3a3f45];
function winterLook(base) {
  return { ...(base || {}), top: pick(['jacket', 'jacket', 'hoodie', 'longsleeve']), bottom: 'pants', shirt: pick(COATS), pants: pick([0x111111, 0x1d2b3a, 0x2b2b2b, 0x3a2a1a, 0x4a4a52]), shoes: pick([0x111111, 0x3a2414]), hat: Math.random() < 0.75 ? 'beanie' : null, hatC: pick(COATS) };
}
const actors = [];
function actor(x, z, look, task, extra = {}) {
  const q = new Person('ped', x, z);
  recolor(q, look || winterLook(q.look));
  q.noRecycle = true; q.boreal = true; q.winter = true;
  Object.assign(q, extra);
  q.task = task;
  actors.push(q);
  return q;
}
function wander(points, pause = [4, 12], speed = 1.3, pose = null) {
  return (q, dt) => {
    if (!q.wt || q.wt.until < G.time && q.wt.arrived) { const t = pick(points); q.wt = { x: t[0] + rand(-2, 2), z: t[1] + rand(-2, 2), arrived: false, until: 0 }; q.pose = null; }
    if (!q.wt.arrived) { if (q.goTo(q.wt.x, q.wt.z, speed, dt, 5) < 1) { q.wt.arrived = true; q.wt.until = G.time + rand(...pause); q.speed = 0; q.pose = pose ? (typeof pose === 'function' ? pose() : pose) : null; } }
    else q.speed = 0;
  };
}
function standAt(x, z, faceX, faceZ, pose) {
  return (q, dt) => { if (Math.hypot(q.pos.x - x, q.pos.z - z) > 0.8) { q.pose = null; q.goTo(x, z, 1.2, dt, 5); } else { q.speed = 0; q.face(faceX, faceZ, dt, 3); q.pose = typeof pose === 'function' ? pose(q) : pose; } };
}
let peopleBuilt = false;
function buildPeople() {
  peopleBuilt = true;
  // port workers: hi-vis jackets and hard hats, walking the quay between the stacks
  for (let i = 0; i < 8; i++) {
    const [x, z] = pick(BO_SPOTS.port);
    actor(x, z, { skin: pick([0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac]), shirt: pick([0xff7a00, 0xd7ff1f]), pants: 0x1d2b3a, hair: 0x2a1a10, shoes: 0x3a2414, hat: 'cap', hatC: 0xf5d000 }, wander(BO_SPOTS.port, [6, 18], 1.4, () => pick(['talk', null, 'phone'])), { name: pick(['Óscar', 'Ingrid', 'Nils', 'Rosa', 'Tomás', 'Elin']) + ' (port)' });
  }
  // photographers: at the wheel, on the promenade, on the summit deck and the Mirador terrace
  const views = [[BO_SPOTS.wheel, [AURORA_EYE.x, AURORA_EYE.z]], [[BO_BAY.x, BO_BAY.z - BO_BAY.r - 6], [BO_BAY.x, BO_BAY.z]], [[BO_BAY.x + BO_BAY.r + 6, BO_BAY.z - 20], [BO_BAY.x, BO_BAY.z]],
    [BO_SPOTS.deck, [BO_PEAK.x - 300, BO_PEAK.z + 600]], [BO_SPOTS.miradorDeck, [BO_MIRADOR.x - 200, BO_MIRADOR.z + 400]]];
  for (const [at, look] of views) if (at) for (let k = 0; k < 2; k++) { const x = at[0] + rand(-3, 3), z = at[1] + rand(-2, 2); actor(x, z, null, standAt(x, z, look[0], look[1], (q) => (Math.sin(G.time * 0.2 + q.id) > -0.2 ? 'photo' : null))); }
  // café crowds and hotel guests
  for (const c of BO_SPOTS.cafes) for (let k = 0; k < 2; k++) {
    const x = c.at[0] + rand(-3, 3), z = c.at[1] + rand(-3, 3);
    actor(x, z, null, standAt(x, z, c.at[0], c.at[1], 'talk'));
  }
  const cityPts = [...BO_SPOTS.cafes.filter((c) => !c.village && !c.summit && !c.mirador).map((c) => c.at), BO_SPOTS.mall, BO_SPOTS.wheel, ...BO_SPOTS.shops.map((s) => [s.x, s.z]), [BO_BAY.x, BO_BAY.z - BO_BAY.r - 5], [BO_BAY.x - BO_BAY.r - 5, BO_BAY.z]].filter(Boolean);
  for (let i = 0; i < 16; i++) { const [x, z] = pick(cityPts); actor(x + rand(-4, 4), z + rand(-4, 4), null, wander(cityPts, [5, 20], 1.25, () => pick([null, 'phone', 'photo', 'talk']))); }
  const hotelPts = BO_SPOTS.hotels.filter((h) => !h.village).map((h) => [h.x, h.z]);
  for (let i = 0; i < 4; i++) { const pts = [...hotelPts, BO_SPOTS.wheel, BO_SPOTS.mall]; const [x, z] = pick(pts); actor(x, z, null, wander(pts, [8, 25], 1.2, 'phone')); }
  // Villa Nieve: après-ski strollers between the shops, the cafés and the lifts
  const vPts = [BO_SPOTS.rental, BO_SPOTS.gear, BO_SPOTS.ticket, BO_SPOTS.school, ...BO_SPOTS.cafes.filter((c) => c.village).map((c) => c.at), ...BO_SPOTS.hotels.filter((h) => h.village).map((h) => h.at)].filter(Boolean);
  for (let i = 0; i < 18; i++) { const [x, z] = pick(vPts); actor(x + rand(-3, 3), z + rand(-3, 3), null, wander(vPts, [6, 22], 1.2, () => pick([null, 'talk', 'phone', 'photo']))); }
  // ferry passengers queuing on the pier
  for (const [x, z] of BO_SPOTS.ferryQueue) for (let k = 0; k < 2; k++) spawnQueuer(x + rand(-2, 2), z + rand(-2, 2));
}
const queue = [];
function spawnQueuer(x, z) {
  const q = actor(x, z, null, standAt(x, z, BO_SPOTS.ferryIsland.pier[0], BO_SPOTS.ferryIsland.pier[1] + 20, () => pick(['phone', null, null])));
  q.queuer = true; queue.push(q);
  return q;
}
// boarding and getting off at Puerto Aurora: the queue walks onto a boat that is leaving, passengers come off one that arrives
const arrivals = [];
let lastSt = {};
function updateFerryCrowd() {
  for (const R of ROUTES) {
    const st = ferryAtR(R)[3];
    if (lastSt[R.key] === 'boreal' && st === 'toAway') {
      // boarding: the queue walks to the end of the pier and onto the boat
      const pier = BO_SPOTS.ferryIsland.pier;
      for (const q of queue.splice(0)) { q.task = (qq, dt) => { qq.pose = null; if (qq.goTo(pier[0] + rand(-1, 1), pier[1], 1.6, dt, 6) < 1.5) qq.remove(); }; }
      setTimeout(() => { if (!peopleBuilt) return; for (const [x, z] of BO_SPOTS.ferryQueue) for (let k = 0; k < 2; k++) spawnQueuer(x + rand(-2, 2), z + rand(-2, 2) - 40); }, 20000);
    }
    if (lastSt[R.key] === 'toBoreal' && st === 'boreal' && actors.length < 140 && nearBoreal) {
      const pier = BO_SPOTS.ferryIsland.pier, k = BO_SPOTS.ferryIsland.kiosk;
      for (let i = 0; i < 6; i++) {
        const q = actor(pier[0] + rand(-3, 3), pier[1] - rand(0, 6), null, (qq, dt) => { qq.pose = null; if (qq.goTo(k[0] - 20 + rand(-1, 1), k[1] - 20, 1.4, dt, 6) < 2) qq.remove(); });
        arrivals.push(q);
      }
    }
    lastSt[R.key] = st;
  }
}
// residents who wander onto the island get dressed for it
let dressT = 0;
function updateDress(dt) {
  dressT -= dt; if (dressT > 0) return; dressT = 0.25;
  let n = 0;
  for (const q of G.people) {
    if (q.winter || q.dead || q.kind !== 'ped' || q.removed || q.vehicle) continue;
    if (!boIn(q.pos.x, q.pos.z)) continue;
    recolor(q, winterLook(q.look)); q.winter = true;
    if (++n >= 2) break;
  }
}

// ===================================================================== init / update
let nearBoreal = false;
export function initBoreal() {
  buildSnow();
  buildRidge();
  buildWheelCabins();
  for (const R of ROUTES) { R.boat = ferryModel(R.name, R.col); R.t = R.phase; }
  buildLines();
  buildStands();
  // ferries: a ticket desk at each end
  for (const R of ROUTES) {
    const f = R.from();
    kiosk(f.kiosk[0], f.kiosk[1], `⛴️ Ferry ${R.name} to Puerto Aurora (Isla Boreal)`, () => ferryMenu(R, false), 3);
    kiosk(BO_SPOTS.ferryIsland.kiosk[0] + (R.key === 'es' ? -4 : 0), BO_SPOTS.ferryIsland.kiosk[1], `⛴️ Ferry ${R.name} to ${R.dest}`, () => ferryMenu(R, true), 2.6);
  }
  for (const h of BO_SPOTS.hotels) { const at = h.at || [h.x, h.z]; kiosk(at[0], at[1], `${h.name}: reception`, () => hotelMenu(h), 3); }
  const arc = BO_SPOTS.hotels.find((h) => h.sky);
  if (arc) kiosk(arc.sky[0], arc.sky[2], 'Sky Deck lift: back down to the street', () => fade(() => placeAt(arc.x + 2, arc.z)), 3, () => P().pos.y > arc.sky[1] - 4);
  for (const c of BO_SPOTS.cafes) kiosk(c.at[0], c.at[1], `${c.name}`, () => cafeMenu(c), 3);
  for (const s of BO_SPOTS.shops) kiosk(s.x, s.z, s.name, () => shopMenu(s), 2.6);
  if (BO_SPOTS.mall) kiosk(BO_SPOTS.mall[0], BO_SPOTS.mall[1], 'Galería Cristal (mall)', mallMenu, 4);
  if (BO_SPOTS.rink) kiosk(BO_SPOTS.rink.hut[0], BO_SPOTS.rink.hut[1], 'Pista de Hielo Aurora: skates', rinkMenu, 3);
  if (BO_SPOTS.portOffice) kiosk(BO_SPOTS.portOffice[0], BO_SPOTS.portOffice[1], 'Port office', portMenu, 3);
  if (BO_SPOTS.wheel) kiosk(BO_SPOTS.wheel[0], BO_SPOTS.wheel[1], '🎡 Aurora Eye: ride the wheel ($15)', () => { if (G.money < 15) { UI.notify("You can't afford it."); return; } G.money -= 15; SFX.cash && SFX.cash(); rideWheel(); }, 4, () => !P().vehicle);
  // the map, the phone assistant, saves
  G.blips = G.blips || [];
  G.blips.push({ x: BO_SPOTS.ferryIsland.kiosk[0], z: BO_SPOTS.ferryIsland.kiosk[1], c: '#0d3b66', r: 3 }, { x: AURORA_EYE.x, z: AURORA_EYE.z, c: '#9fd8ff', r: 3 }, { x: BO_BASE.x, z: BO_BASE.z, c: '#d62f2f', r: 3 }, { x: BO_PEAK.x, z: BO_PEAK.z, c: '#ffffff', r: 3 }, { x: (BO_VILLAGE.minX + BO_VILLAGE.maxX) / 2, z: (BO_VILLAGE.minZ + BO_VILLAGE.maxZ) / 2, c: '#8c6a4a', r: 3 });
  for (const R of ROUTES) G.blips.push({ x: R.from().kiosk[0], z: R.from().kiosk[1], c: '#0d3b66', r: 3 });
  (G.extraPlaces || (G.extraPlaces = [])).push(
    { name: 'Puerto Aurora on Isla Boreal (ferry from Coral Beach)', keys: ['boreal', 'winter', 'snow', 'aurora', 'puerto aurora', 'cold'], at: BO_SPOTS.ferryIsland.kiosk },
    { name: 'the ski resort, Estación Pico Boreal', keys: ['ski', 'skiing', 'snowboard', 'piste', 'slopes', 'lift', 'gondola', 'resort'], at: [BO_BASE.x, BO_BASE.z] },
    { name: 'Villa Nieve, the ski village', keys: ['villa nieve', 'chalet', 'fondue', 'apres', 'après', 'ski rental'], at: [-530, -2080] },
    { name: 'the summit of Pico Boreal (440 m)', keys: ['summit', 'peak', 'pico', 'mountain', 'highest'], at: BO_SPOTS.deck || [BO_PEAK.x, BO_PEAK.z] },
    { name: 'the Aurora Eye wheel', keys: ['wheel', 'ferris', 'observation', 'aurora eye'], at: BO_SPOTS.wheel },
    { name: 'the ice rink in Puerto Aurora', keys: ['ice', 'skate', 'skating', 'rink'], at: BO_SPOTS.rink.hut },
  );
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'boreal', get: () => ({ ...S }), set: (v) => { if (v) Object.assign(S, v); } });
  G.boLife = { S, SNOWY, LINES, ROUTES, ferryAt: (k) => ferryAtR(ROUTES.find((r) => r.key === k)), actors, snowReport, rideWheel, endWheel, get wheelRide() { return wheelRide; }, get waitBus() { return waitBus; } };
  G.boSnow = { report: snowReport, get level() { return SNOWY.level; } };
}
export function updateBoreal(dt) {
  const p = P(); if (!p) return;
  const pp = p.vehicle ? p.vehicle.pos : p.pos;
  nearBoreal = pp.x > BO.minX - 500 && pp.x < BO.maxX + 500 && pp.z > BO.minZ - 500 && pp.z < BO.maxZ + 600;
  updateSnow(dt);
  updateRidge();
  // ferries sail whether or not you are near (you might be waiting at Coral Beach)
  for (const R of ROUTES) {
    R.t = (R.t + dt) % CYCLE;
    const [x, z, h] = ferryAtR(R);
    R.boat.position.set(x, -0.35 + Math.sin(G.time * 0.9 + R.phase) * 0.08, z);
    R.boat.rotation.set(Math.sin(G.time * 0.7) * 0.012, h, Math.sin(G.time * 0.8 + R.phase) * 0.018);
  }
  updateBuses(dt, nearBoreal);
  if (!nearBoreal) {
    if (peopleBuilt && Math.hypot(pp.x - BO_CITY.minX, pp.z - BO_CITY.maxZ) > 1400) { for (const q of actors.splice(0)) q.remove(); queue.length = 0; peopleBuilt = false; }
    for (const c of wheelCabins) c.root.visible = false;
    return;
  }
  for (const c of wheelCabins) c.root.visible = true;
  if (!S.visited && boIn(pp.x, pp.z)) { S.visited = true; UI.notify('🏔️ <b>Isla Boreal</b>. Snow all year, Pico Boreal (440 m) above Puerto Aurora. Ski at Villa Nieve, ride the Aurora Eye, warm up in a café.', 7000); }
  if (!peopleBuilt) buildPeople();
  for (let i = actors.length - 1; i >= 0; i--) if (actors[i].removed || actors[i].dead) actors.splice(i, 1);
  updateCity(dt);
  updateCarSnow(dt);
  updateFerryCrowd();
  updateDress(dt);
}
