// Costa Esmeralda additions (meshes + runtime), built on the existing hotels, umbrellas, lifeguard towers, pier and
// watersports shack in esmeralda.js:
//  - Paseo Marítimo: a timber boardwalk between the hotels and the sand, with lamps (lit at night) and benches
//  - each hotel's beach: rows of sun loungers with towels in the hotel's colour; rent one to doze off (an hour
//    passes, full health) or order a cocktail to it
//  - beach life: sunbathers on towels, swimmers, people strolling, four lifeguards in the towers who whistle at
//    anyone swimming past the buoy line, a beach volleyball game with a ball in play
//  - Helados La Ola: an ice-cream cart; work a shift selling to sunbathers who wave you over
//  - parasailing from Esmeralda Watersports: a 70 s flight towed behind a speedboat along the coast
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, rand, pick, seeded } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { menu } from './island.js';
import { Person } from './people.js';
import { randomLook } from './assets.js';
import { esHeight } from './esmeralda.js';
import { Ride } from './esmeraldatransit.js';
import { BOARDWALK as BW, COURT, BUOY_Z, BUOY_RUNS, CART, PARASAIL, TOWERS, BEACH_HOTELS } from './esmeraldacoastdata.js';

const WATER = -0.6;
const gh = (x, z) => Math.max(WATER, esHeight(x, z));
const money = (n) => '$' + Math.round(n).toLocaleString();
const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 800);
}
let hudEl = null;
function hudLine(html) {
  if (!hudEl) {
    hudEl = document.createElement('div');
    hudEl.style.cssText = 'position:fixed;top:112px;left:50%;transform:translateX(-50%);color:#fff;font:700 16px system-ui,Segoe UI,Arial;text-shadow:0 2px 4px #000;z-index:6;pointer-events:none;text-align:center';
    document.body.appendChild(hudEl);
  }
  if (hudEl.innerHTML !== html) hudEl.innerHTML = html;
}

// ------------------------------------------------------------------ meshes
const parts = new Map();
function put(geo, mat, x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.applyMatrix4(m);
  (parts.get(mat) || parts.set(mat, []).get(mat)).push(g);
}
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10), SPH = new THREE.SphereGeometry(0.5, 12, 8);
const box = (m, x, y, z, w, h, d, ry = 0, rx = 0) => put(BOX, m, x, y, z, ry, rx, 0, w, h, d);
const col = (x0, x1, z0, z1, y0, y1, extra = {}) => G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y0, maxY: y1, coast: true, ...extra });
// anything already standing at (x, z) within r (palms, towers, shacks)?
const taken = (x, z, r) => G.static.boxes.some((b) => !b.coast && x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ && b.maxY > gh(x, z) + 0.2 && b.minY < gh(x, z) + 2);
function signMesh(t1, t2, bg, fg, w, h) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 512, 256); x.fillStyle = fg; x.textAlign = 'center';
  x.font = '700 64px Segoe UI, Arial'; x.fillText(t1, 256, 112); x.font = '600 38px Segoe UI, Arial'; x.fillText(t2, 256, 186);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));
  G.scene.add(m); return m;
}

const loungers = [], towels = [], lampMats = [];
let ball = null, built = false;
function buildCoast() {
  if (built) return; built = true;
  const R = seeded(8128);
  const mat = (c, r = 0.8, mt = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt });
  const plank = mat(0xb08a5a, 0.9), plank2 = mat(0x9a7448, 0.9), white = mat(0xf4f2ec, 0.6), teak = mat(0x8a5a32, 0.7), iron = mat(0x2a2d30, 0.5, 0.6), orange = mat(0xff7a1a, 0.5), rope = mat(0xe8e0c8, 0.9), net = mat(0x1a1a1a, 0.9);
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff4d0, emissive: 0xffd890, emissiveIntensity: 0.2 }); lampMats.push(lampM);
  const towelM = new Map(); const towelMat = (c) => towelM.get(c) || towelM.set(c, mat(c, 0.95)).get(c);
  // the instanced umbrellas and palms on the beach: where they stand, so new things go round them (or clear them)
  const inst = [];
  const m4 = new THREE.Matrix4();
  G.scene.traverse((o) => {
    if (!o.isInstancedMesh) return;
    o.updateMatrixWorld(true);
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld);
      const x = m4.elements[12], y = m4.elements[13], z = m4.elements[14];
      if (x < BW.x0 - 15 || x > BW.x1 + 15 || z > BW.z1 + 1 || z < -800 || Math.abs(y - gh(x, z)) > 1.5) continue;
      if (m4.elements[0] === 0 && m4.elements[5] === 0) continue;
      inst.push({ o, i, x, z });
    }
  });
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), touched = new Set();
  const clearAt = (test) => { for (const it of inst) if (!it.gone && test(it.x, it.z)) { it.o.setMatrixAt(it.i, zero); touched.add(it.o); it.gone = true; } };
  const instNear = (x, z, r) => inst.some((it) => !it.gone && Math.hypot(it.x - x, it.z - z) < r);

  // ---- Paseo Marítimo: boardwalk in 10 m sections, lamps on the sea side, benches facing the sea
  for (let x = BW.x0; x < BW.x1; x += 10) {
    const cx = x + 5, y = gh(cx, (BW.z0 + BW.z1) / 2);
    box((x / 10) & 1 ? plank : plank2, cx, y + 0.06, (BW.z0 + BW.z1) / 2, 9.94, 0.2, BW.z1 - BW.z0);
  }
  for (let x = BW.x0 + 8; x < BW.x1; x += 26) {
    const z = BW.z0 - 0.35, y = gh(x, z);
    if (taken(x, z, 0.5)) continue;
    put(CYL, iron, x, y + 2, z, 0, 0, 0, 0.12, 4, 0.12); box(iron, x, y + 4, z + 0.3, 0.08, 0.08, 0.7); put(SPH, lampM, x, y + 3.85, z + 0.6, 0, 0, 0, 0.36, 0.36, 0.36);
    col(x - 0.1, x + 0.1, z - 0.1, z + 0.1, y, y + 4, { prop: true });
  }
  for (let x = BW.x0 + 21; x < BW.x1; x += 39) {
    const z = BW.z0 - 1.4, y = gh(x, z);
    if (taken(x, z, 1)) continue;
    box(teak, x, y + 0.45, z, 1.8, 0.08, 0.5); box(teak, x, y + 0.75, z + 0.27, 1.8, 0.5, 0.06, 0, 0.15);
    for (const s of [-0.75, 0.75]) box(iron, x + s, y + 0.22, z, 0.08, 0.44, 0.45);
    col(x - 0.9, x + 0.9, z - 0.3, z + 0.3, y, y + 0.5);
  }
  // ---- sun loungers in front of each hotel: two rows, the back raised towards the hotel
  BEACH_HOTELS.forEach(([x0, x1, name, c], hi) => {
    const tm = towelMat(c);
    for (const z of [-753, -758.5]) for (let x = x0 + 6; x < x1 - 5; x += 5.5) {
      if (taken(x, z, 1.4)) continue;
      const y = gh(x, z);
      box(white, x, y + 0.22, z - 0.25, 0.7, 0.1, 1.4); box(white, x, y + 0.48, z + 0.62, 0.7, 0.1, 0.75, 0, 0.75);
      for (const [dx, dz] of [[-0.3, -0.85], [0.3, -0.85], [-0.3, 0.35], [0.3, 0.35]]) box(white, x + dx, y + 0.1, z + dz, 0.06, 0.2, 0.06);
      box(tm, x, y + 0.285, z - 0.2, 0.6, 0.03, 1.25);
      loungers.push({ x, z, hi });
    }
    // the hotel's beach desk sign, on the sand side of the boardwalk
    const kx = (x0 + x1) / 2, kz = -748.6, ky = gh(kx, kz);
    if (!taken(kx, kz, 0.6)) { put(CYL, teak, kx, ky + 0.8, kz, 0, 0, 0, 0.1, 1.6, 0.1); const s = signMesh(name.toUpperCase(), 'TUMBONAS • CÓCTELES', '#' + c.toString(16).padStart(6, '0'), '#ffffff', 1.4, 0.7); s.position.set(kx, ky + 1.75, kz - 0.06); s.rotation.y = Math.PI; }
    BEACH_HOTELS[hi].desk = [kx, kz];
  });
  clearAt((x, z) => loungers.some((l) => Math.abs(l.x - x) < 0.9 && Math.abs(l.z - z) < 1.6));
  // ---- towels on the sand for the sunbathers
  const TOWEL_C = [0xe63946, 0xf4a261, 0x2a9d8f, 0x457b9d, 0xffd166, 0xef476f, 0x06d6a0, 0xf8f9fa];
  for (let k = 0, tries = 0; k < 70 && tries < 600; tries++) {
    const x = BW.x0 + 10 + R() * (BW.x1 - BW.x0 - 20), z = -764 - R() * 20;
    if (x > -1374 && x < -1366) continue;                                                     // the villas' jetty
    if (x > -1036 && x < -1004) continue;                                                      // the pier
    if (Math.abs(x - COURT.x) < COURT.w / 2 + 4 && Math.abs(z - COURT.z) < COURT.d / 2 + 4) continue;
    if (TOWERS.some((t) => Math.abs(t - x) < 4 && Math.abs(z + 770) < 4)) continue;
    if (gh(x, z) < 0.15 || taken(x, z, 1.4) || instNear(x, z, 1.4) || towels.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) continue;
    const ry = R() * 0.6 - 0.3;
    box(towelMat(TOWEL_C[k % TOWEL_C.length]), x, gh(x, z) + 0.03, z, 0.9, 0.025, 1.8, ry);
    towels.push({ x, z, ry, who: null }); k++;
  }
  // ---- the swim zone: orange buoys on a rope
  for (const [a, b] of BUOY_RUNS) {
    for (let x = a; x <= b; x += 6) put(SPH, orange, x, WATER + 0.1, BUOY_Z, 0, 0, 0, 0.55, 0.45, 0.55);
    box(rope, (a + b) / 2, WATER + 0.12, BUOY_Z, b - a, 0.04, 0.04);
  }
  // ---- beach volleyball: lines, posts and the net
  {
    const { x, z, w, d } = COURT, y = gh(x, z);
    clearAt((ix, iz) => Math.abs(ix - x) < w / 2 + 2.5 && Math.abs(iz - z) < d / 2 + 2.5);
    for (const s of [-1, 1]) { box(white, x + s * w / 2, gh(x + s * w / 2, z) + 0.03, z, 0.08, 0.02, d); box(white, x, gh(x, z + s * d / 2) + 0.03, z + s * d / 2, w, 0.02, 0.08); }
    for (const s of [-1, 1]) { const pz = z + s * (d / 2 + 0.7), py = gh(x, pz); put(CYL, white, x, py + 1.3, pz, 0, 0, 0, 0.1, 2.6, 0.1); col(x - 0.08, x + 0.08, pz - 0.08, pz + 0.08, py, py + 2.6, { prop: true }); }
    box(net, x, y + 2.0, z, 0.03, 0.9, d + 1.3); box(white, x, y + 2.47, z, 0.05, 0.07, d + 1.4);
    ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffe066, roughness: 0.6 }));
    ball.position.set(x, y + 1, z); ball.castShadow = true; G.scene.add(ball);
  }
  // ---- Helados La Ola: an ice-cream cart under a striped umbrella
  {
    const { x, z } = CART, y = gh(x, z);
    clearAt((ix, iz) => Math.hypot(ix - x, iz - z) < 2.5);
    box(mat(0xffd6e0, 0.5), x, y + 0.75, z, 1.7, 0.9, 0.9); box(white, x, y + 1.24, z, 1.75, 0.08, 0.95);
    for (const s of [-0.6, 0.6]) put(CYL, iron, x + s, y + 0.25, z + 0.47, 0, 0, Math.PI / 2, 0.5, 0.08, 0.5);
    put(CYL, iron, x - 0.7, y + 1.8, z, 0, 0, 0, 0.05, 2.2, 0.05);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.6, 8), mat(0xff6f91, 0.7)); umb.position.set(x - 0.7, y + 3.05, z); umb.castShadow = true; G.scene.add(umb);
    const s = signMesh('HELADOS LA OLA', 'COCO • MANGO • FRESA', '#ff6f91', '#ffffff', 1.6, 0.8); s.position.set(x, y + 0.78, z + 0.47); s.rotation.y = 0;
    col(x - 0.9, x + 0.9, z - 0.5, z + 0.5, y, y + 1.3);
  }
  // ---- the parasail board beside the watersports shack
  {
    const [x, z] = PARASAIL.kiosk, y = gh(x, z);
    for (const s of [-0.6, 0.6]) put(CYL, teak, x + s, y + 1, z + 0.8, 0, 0, 0, 0.1, 2, 0.1);
    const s = signMesh('PARASAIL', '70 s OVER THE COAST • $120', '#f4a261', '#1d3557', 1.6, 0.8); s.position.set(x, y + 1.8, z + 0.86); s.rotation.y = Math.PI;
  }
  for (const o of touched) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere && o.computeBoundingSphere(); }
  for (const [m, geos] of parts) {
    const g = mergeGeometries(geos, false); if (!g) continue;
    const o = new THREE.Mesh(g, m); o.castShadow = m !== plank && m !== plank2; o.receiveShadow = true; G.scene.add(o);
  }
  parts.clear();
}

// ------------------------------------------------------------------ beach life
const W = { sales: 0, earned: 0, bestShift: 0, parasails: 0, lounges: 0 };
const folk = [], guards = [], players = [];
function npc(x, z, kind) {
  const look = { ...randomLook('ped') };
  if (kind === 'swim') look.shirt = look.skin;
  if (kind === 'guard') Object.assign(look, { shirt: 0xd8342a, pants: 0xd8342a, glasses: 'shades', hat: 'cap', hatC: 0xd8342a });
  if (kind === 'volley') Object.assign(look, { shirt: pick([0x1d3557, 0xe63946]), pants: 0x222222 });
  const p = new Person('ped', x, z, { look });
  p.walkSpeed = rand(1.0, 1.4); p.state = 'idle'; p.noRecycle = true; p.coastNpc = true;
  return p;
}
function follow(p, dt, speed = p.walkSpeed || 1.2) {
  if (!p.path || p.pathI >= p.path.length) return true;
  const [tx, tz] = p.path[p.pathI];
  const before = Math.hypot(tx - p.pos.x, tz - p.pos.z);
  const d = p.goTo(tx, tz, speed, dt, 7);
  if (d < 0.7) { p.pathI++; p.stuckT = 0; }
  else { const after = Math.hypot(tx - p.pos.x, tz - p.pos.z); p.stuckT = (before - after < speed * dt * 0.25) ? (p.stuckT || 0) + dt : 0; if (p.stuckT > 3) { p.pathI++; p.stuckT = 0; } }
  return p.pathI >= p.path.length;
}
const setPath = (p, pts) => { p.path = pts; p.pathI = 0; p.pose = null; };
// people only live on the stretch of beach round the player (the game hides people past ~100 m and freezes them past 300 m)
const span = () => { const px = ppos().x; return [Math.max(BW.x0 + 10, px - 170), Math.min(BW.x1 - 10, px + 170)]; };
const sandPt = () => { for (let k = 0; k < 20; k++) { const [a, b] = span(), x = rand(a, b), z = rand(-786, -750); if (gh(x, z) > 0.1 && !(x > -1036 && x < -1004)) return [x, z]; } return [-1100, -765]; };
const waterPt = () => { const [a, b] = span(), ok = BUOY_RUNS.map(([r0, r1]) => [Math.max(r0 + 8, a), Math.min(r1 - 8, b)]).filter(([r0, r1]) => r1 - r0 > 10); const run = ok.length ? pick(ok) : [-1300, -1060]; return [rand(run[0], run[1]), rand(BUOY_Z + 12, -803)]; };
function freeTowel() { const [a, b] = span(), f = towels.filter((t) => !t.who && t.x > a && t.x < b); return f.length ? pick(f) : null; }
function release(p) { if (p.towel) { p.towel.who = null; p.towel = null; } }
function beachTask(p, dt) {
  if (p.wantsIce) { p.pose = 'cheer'; p.face(P().pos.x, P().pos.z, dt, 4); return; }
  switch (p.mode) {
    case 'goSun': if (follow(p, dt)) { p.mode = 'sun'; p.timer = rand(40, 120); p.heading = p.towel ? p.towel.ry + Math.PI : p.heading; } break;
    case 'sun': p.pose = 'lie'; p.timer -= dt; if (p.timer < 0) { p.pose = null; release(p); p.mode = Math.random() < 0.55 ? 'swim' : 'stroll'; setPath(p, [p.mode === 'swim' ? waterPt() : sandPt()]); p.timer = rand(30, 70); } break;
    case 'stroll': if (follow(p, dt, 1.0)) { const t = freeTowel(); if (t && Math.random() < 0.7) { t.who = p; p.towel = t; p.mode = 'goSun'; setPath(p, [[t.x, t.z]]); } else { p.mode = 'stroll'; setPath(p, [sandPt()]); } } break;
    case 'swim':
      p.swimOK = true;
      if (follow(p, dt, p.swimming ? 0.8 : 1.2)) { p.timer -= 4; setPath(p, [waterPt()]); }
      p.timer -= dt; if (p.timer < 0) { p.mode = 'back'; setPath(p, [sandPt()]); }
      break;
    case 'back': p.swimOK = true; if (follow(p, dt, 1.0)) { p.swimOK = false; p.mode = 'stroll'; setPath(p, [sandPt()]); } break;
  }
}
function spawnFolk() {
  const t = freeTowel();
  const swim = Math.random() < 0.25;
  const [x, z] = swim ? waterPt() : t ? [t.x + rand(-6, 6), t.z + rand(-6, 6)] : sandPt();
  const p = npc(x, z, 'swim'); p.task = beachTask;
  if (swim) { p.swimOK = true; p.mode = 'swim'; p.timer = rand(20, 60); setPath(p, [waterPt()]); }
  else if (t) { t.who = p; p.towel = t; p.mode = 'goSun'; setPath(p, [[t.x, t.z]]); }
  else { p.mode = 'stroll'; setPath(p, [sandPt()]); }
  folk.push(p);
}
let near = false;
function despawnAll() {
  for (const p of [...folk, ...guards, ...players]) { release(p); if (!p.removed) p.remove(); }
  folk.length = 0; guards.length = 0; players.length = 0;
  for (const t of towels) t.who = null;
  if (job && job.cust) { job.cust = null; marker.visible = false; }
}
function spawnFixed() {
  TOWERS.forEach((x, i) => { const p = npc(x + 1.6, -767.5, 'guard'); p.name = 'Socorrista ' + pick(['Iván', 'Sol', 'Marco', 'Nerea', 'Dani', 'Lía']); p.task = (q, d) => { q.face(q.pos.x, -900, d, 2); }; p.ti = i; guards.push(p); });
  const { x, z } = COURT;
  for (const [dx, dz] of [[-5, -2], [-5, 2], [5, -2], [5, 2]]) { const p = npc(x + dx, z + dz, 'volley'); p.spot = [x + dx, z + dz]; p.task = (q, d) => { q.goTo(q.spot[0], q.spot[1], 1.6, d, 6); q.face(ball.position.x, ball.position.z, d, 6); q.pose = q.jumpT > 0 ? 'cheer' : null; q.jumpT = (q.jumpT || 0) - d; }; players.push(p); }
}
// the volleyball rally: the ball arcs from one player to another across the net, now and then a point
const rally = { from: 0, to: 2, t: 0, T: 1.6 };
function updateRally(dt) {
  if (!ball) return;
  const live = players.filter((p) => !p.dead && !p.removed);
  const posOf = (i) => { const p = live[i % Math.max(1, live.length)]; return p ? [p.pos.x, p.pos.z] : [COURT.x + (i < 2 ? -5 : 5), COURT.z]; };
  rally.t += dt;
  if (rally.t >= rally.T) {
    rally.t = 0; rally.from = rally.to;
    const side = rally.from < 2 ? 0 : 1, mate = side * 2 + (1 - (rally.from % 2));
    rally.to = Math.random() < 0.35 ? mate : (1 - side) * 2 + (Math.random() < 0.5 ? 0 : 1);
    rally.T = rally.to === mate ? 1.1 : 1.6;
    const hitter = live[rally.from]; if (hitter) hitter.jumpT = 0.35;
    if (Math.random() < 0.06 && hitter) hitter.say(pick(['¡Punto!', '¡Vamos!', 'Mine!', '¡Arriba!']), false);
  }
  const [ax, az] = posOf(rally.from), [bx, bz] = posOf(rally.to), k = rally.t / rally.T, y0 = gh(COURT.x, COURT.z);
  ball.position.set(ax + (bx - ax) * k, y0 + 2.2 + Math.sin(k * Math.PI) * (rally.to % 2 === rally.from % 2 && (rally.to < 2) === (rally.from < 2) ? 2.5 : 5), az + (bz - az) * k);
}
// lifeguards whistle at swimmers past the buoys
function updateGuards() {
  const pl = P();
  if (!pl.swimming || pl.vehicle || pl.pos.z > BUOY_Z - 4 || pl.pos.z < -960 || pl.pos.x < BW.x0 || pl.pos.x > BW.x1) return;
  if (G.time - (G.esLgWarn || -99) < 25) return;
  G.esLgWarn = G.time;
  const lg = guards.filter((q) => !q.dead).sort((a, b) => Math.abs(a.pos.x - pl.pos.x) - Math.abs(b.pos.x - pl.pos.x))[0];
  if (lg) { lg.say(pick(['🎺 *whistle* ¡Detrás de las boyas! Back inside the buoys!', 'Hey! Too far out! Come back in!', '*whistle* The current is strong past the buoys!'])); SFX.tone && SFX.tone(2400, 0.5, 0.25, 'sine'); }
}

// ------------------------------------------------------------------ Helados La Ola: the ice-cream job
let job = null, jobKiosk = null;
const marker = new THREE.Group();
{
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 10), new THREE.MeshStandardMaterial({ color: 0xd9a35b, roughness: 0.8 })); cone.rotation.x = Math.PI; marker.add(cone);
  const sc = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), new THREE.MeshStandardMaterial({ color: 0xff8fb1, emissive: 0xff5a8a, emissiveIntensity: 0.6 })); sc.position.y = 0.26; marker.add(sc);
  marker.visible = false;
}
function startJob() {
  if (job) return false;
  job = { sales: 0, earned: 0, cust: null, custT: 0, wait: 2 };
  UI.closeMenu && UI.closeMenu();
  UI.notify('🍦 <b>Helados La Ola</b>: you\'ve got the cooler. Sunbathers wave when they want an ice cream: walk over and press <b>E</b>. Come back to the cart to finish.', 7000);
  return true;
}
function endJob() {
  if (!job) return;
  const j = job; job = null; hudLine('');
  if (j.cust) { j.cust.wantsIce = false; j.cust.pose = null; }
  marker.visible = false;
  W.bestShift = Math.max(W.bestShift, j.earned);
  UI.notify(`🍦 Shift over: <b>${j.sales}</b> ice creams, <b>${money(j.earned)}</b> earned.${j.earned && j.earned >= W.bestShift ? ' Your best shift yet!' : ''}`, 6000);
  G.save && G.save();
}
function sell() {
  const c = job && job.cust;
  if (!c || P().vehicle) return;
  const pay = 6 + Math.floor(Math.random() * 5), tip = Math.random() < 0.4 ? 2 + Math.floor(Math.random() * 6) : 0;
  G.money += pay + tip; SFX.cash();
  job.sales++; job.earned += pay + tip; W.sales++; W.earned += pay + tip;
  c.say(pick(['¡Gracias!', 'Mmm, mango!', 'Perfect, thank you!', '¡Qué rico!', 'Finally, I was melting.']), false);
  c.wantsIce = false; c.pose = null; job.cust = null; marker.visible = false; job.wait = 3 + Math.random() * 5;
  let bonus = 0; if (job.sales % 10 === 0) { bonus = 50; G.money += 50; job.earned += 50; W.earned += 50; }
  UI.notify(`🍦 Sold! <b>+${money(pay)}</b>${tip ? ` +${money(tip)} tip` : ''}${bonus ? ` • 10 in a row: <b>+$50</b> from the boss` : ''}`, 3500);
}
function updateJob(dt) {
  if (!job) return;
  const pp = P().pos;
  if (job.cust && (job.cust.removed || job.cust.dead)) { job.cust = null; marker.visible = false; }
  if (!job.cust) {
    job.wait -= dt;
    if (job.wait < 0) {
      const cands = folk.filter((p) => p.mode === 'sun' && !p.dead && !p.removed && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) > 10 && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) < 70);
      if (cands.length) { const c = pick(cands); c.wantsIce = true; job.cust = c; job.custT = 55; marker.visible = true; c.say(pick(['¡Heladero! Over here!', '¡Un helado, por favor!', 'Ice cream! Here!']), false); }
      else job.wait = 2;
    }
  } else {
    job.custT -= dt;
    const c = job.cust; marker.position.set(c.pos.x, c.pos.y + 2.5 + Math.sin(G.time * 3) * 0.12, c.pos.z); marker.rotation.y += dt * 2;
    if (job.custT < 0) { c.wantsIce = false; c.pose = null; c.say('Forget it...', false); job.cust = null; marker.visible = false; job.wait = 2; }
  }
  const d = job.cust ? Math.round(Math.hypot(job.cust.pos.x - pp.x, job.cust.pos.z - pp.z)) : null;
  hudLine(`🍦 Helados La Ola • ${job.sales} sold • ${money(job.earned)}${d !== null ? ` • customer waving ${d} m away (${Math.ceil(job.custT)} s)` : ' • waiting for a customer'}`);
}

// ------------------------------------------------------------------ parasailing
let sail = null;
function buildSail() {
  // the rig is the ride (the player sits in the harness); the boat is scenery that tows it
  const g = new THREE.Group();
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const canopyM = new THREE.MeshStandardMaterial({ color: 0xf4a261, roughness: 0.7, side: THREE.DoubleSide });
  const can = add(new THREE.SphereGeometry(4.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), canopyM, 0, 6.2, 0); can.scale.set(1, 0.55, 0.8);
  add(new THREE.CylinderGeometry(4.25, 4.25, 0.5, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x1d3557, side: THREE.DoubleSide }), 0, 6.4, 0).scale.set(1, 1, 0.8);
  const lineM = new THREE.MeshBasicMaterial({ color: 0x333333 });
  for (const [x, z] of [[-3.6, 0], [3.6, 0], [0, 2.8], [0, -2.8]]) { const l = add(new THREE.CylinderGeometry(0.015, 0.015, 1, 4), lineM, x / 2, 3.6, z / 2); const len = Math.hypot(x, 5.4, z); l.scale.y = len; l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 5.4, z).normalize()); }
  add(new THREE.BoxGeometry(0.9, 0.08, 0.5), new THREE.MeshStandardMaterial({ color: 0x1d3557 }), 0, 0.5, 0);
  g.traverse((o) => { o.userData.noBatch = true; });
  const rig = new Ride('Parasail · Esmeralda Watersports', 'parasail', g, [[0, 0.55, 0]], 1.2, 0);
  rig.ridePrompt = (I) => sailPrompt(I);
  g.visible = false;
  // the speedboat
  const b = new THREE.Group();
  const hullM = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.4 }), trimM = new THREE.MeshStandardMaterial({ color: 0xf4a261 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1, 7), hullM); hull.position.y = 0.3; b.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.2, 4), hullM); bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.position.set(0, 0.3, 4.5); bow.scale.set(1.4, 1, 0.6); b.add(bow);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.2, 7.05), trimM); stripe.position.y = 0.55; b.add(stripe);
  const cons = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.8), new THREE.MeshStandardMaterial({ color: 0x2a2d30 })); cons.position.set(0, 1.2, 0.8); b.add(cons);
  const drv = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0xf4a261 })); drv.position.set(0, 1.4, 0); b.add(drv);
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x8a5a3a })); hd.position.set(0, 2.1, 0); b.add(hd);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4), new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.7 })); post.position.set(0, 1.4, -3); b.add(post);
  b.traverse((o) => { if (o.isMesh) o.castShadow = true; o.userData.noBatch = true; });
  b.visible = false; G.scene.add(b);
  const tow = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 4), lineM); tow.visible = false; G.scene.add(tow);
  sail = { rig, boat: b, tow, t: 0, T: 70, active: false, th0: 0 };
}
function loopAt(t) {
  const L = PARASAIL.loop, th = sail.th0 + (t / sail.T) * Math.PI * 2;
  const x = L.x + L.rx * Math.cos(th), z = L.z + L.rz * Math.sin(th);
  const dx = -L.rx * Math.sin(th), dz = L.rz * Math.cos(th);
  return { x, z, h: Math.atan2(dx, dz) };
}
function startSail() {
  if (sail.active) return false;
  if (P().vehicle) { UI.notify('Get out of the vehicle first.'); return false; }
  if (G.money < 120) { UI.notify('Parasailing is $120.'); return false; }
  UI.closeMenu && UI.closeMenu();
  G.money -= 120; SFX.cash();
  fade(() => {
    sail.active = true; sail.t = 0; sail.th0 = Math.PI / 2;      // start on the shore side of the loop
    sail.rig.root.visible = true; sail.boat.visible = true; sail.tow.visible = true;
    updateSail(0);
    P().enterVehicle(sail.rig, 0);
    W.parasails++;
    UI.notify('🪂 <b>Parasail</b>: hold on! A lap of the coast behind the boat. <b>Space</b> ends the ride early.', 6000);
  });
  return true;
}
function endSail() {
  if (!sail.active) return;
  fade(() => {
    sail.active = false;
    if (P().vehicle === sail.rig) P().exitVehicle();
    const [x, z] = PARASAIL.kiosk; P().pos.set(x, gh(x, z - 3) + 0.1, z - 3); P().vy = 0; P().heading = Math.PI;
    sail.rig.root.visible = false; sail.boat.visible = false; sail.tow.visible = false; hudLine('');
    UI.notify('🪂 Back on the sand. The crew unclips your harness: "¡Qué vista, eh?"', 5000);
    G.save && G.save();
  });
}
function sailPrompt(I) {
  UI.prompt('<b>Space</b> end the ride');
  if (I.pressed('Space')) endSail();
}
const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
function updateSail(dt) {
  if (!sail || !sail.active) return;
  sail.t += dt;
  if (sail.t >= sail.T) { sail.t = sail.T; if (!sail.ending) { sail.ending = true; endSail(); setTimeout(() => { sail.ending = false; }, 1500); } }
  const b = loopAt(sail.t), k = sail.t, alt = 3 + 32 * Math.min(1, k / 12) * Math.min(1, (sail.T - k) / 10);
  sail.boat.position.set(b.x, WATER + 0.1 + Math.sin(G.time * 2.2) * 0.08, b.z); sail.boat.rotation.set(-0.05, b.h, Math.sin(G.time * 1.3) * 0.03, 'YXZ');
  // the rig trails behind and above the boat, swinging gently
  const back = 22 + alt * 0.5, rx = b.x - Math.sin(b.h) * back, rz = b.z - Math.cos(b.h) * back, ry = WATER + alt;
  sail.rig.roll = Math.sin(G.time * 0.8) * 0.06;
  sail.rig.place(rx, ry, rz, b.h);
  // the tow line from the boat's post to the harness
  const sx = b.x - Math.sin(b.h) * 3, sz = b.z - Math.cos(b.h) * 3, sy = WATER + 2;
  _d.set(rx - sx, ry + 0.5 - sy, rz - sz); const len = _d.length();
  sail.tow.position.set((rx + sx) / 2, (ry + 0.5 + sy) / 2, (rz + sz) / 2); sail.tow.scale.set(1, len, 1); sail.tow.quaternion.setFromUnitVectors(_up, _d.normalize());
  if (P().vehicle === sail.rig) hudLine(`🪂 Parasail • ${Math.round(alt)} m up • ${Math.ceil(sail.T - sail.t)} s left`);
}

// ------------------------------------------------------------------ desks and init
function cartMenu() {
  menu('HELADOS LA OLA', 'PASEO MARÍTIMO • COSTA ESMERALDA', [
    { name: job ? 'End your shift' : 'Work a shift selling ice cream', note: job ? `${job.sales} sold, ${money(job.earned)} so far` : 'sunbathers wave you over • $6–10 a cone plus tips, $50 every 10', price: 0, kind: 'custom', buy: () => (job ? (UI.closeMenu(), endJob(), true) : startJob()) },
    { name: 'Coconut ice cream (+15 HP)', price: 4, kind: 'heal', value: 15 },
    { name: 'Mango sorbet (+10 HP)', price: 3, kind: 'heal', value: 10 },
    { name: 'Your record', note: `${W.sales} ice creams sold • ${money(W.earned)} earned • best shift ${money(W.bestShift)}`, price: 0, kind: 'custom', buy: () => false },
  ], CART.kiosk, { greet: [] });
}
function loungerMenu(h) {
  const [, , name] = h;
  menu(name.toUpperCase(), 'BEACH SERVICE • SUN LOUNGERS', [
    { name: 'Rent a sun lounger and doze off', note: 'an hour passes in the sun • full health', price: 15, tag: '$15', kind: 'custom', buy: () => {
      if (G.money < 15) { UI.notify('Not enough money.'); return false; }
      if (job || (sail && sail.active)) { UI.notify('Not now: you\'re busy.'); return false; }
      G.money -= 15; UI.closeMenu();
      fade(() => { G.clockOffset = (G.clockOffset || 0) + 60; P().health = Math.max(P().health, P().maxHealth || 100); W.lounges++; G.save && G.save(); UI.notify(`🏖️ An hour on a ${name} lounger. The waves, the breeze... You wake up fully rested.`, 6000); });
      return true; } },
    { name: 'Piña colada to your lounger (+15 HP)', price: 9, kind: 'heal', value: 15 },
    { name: 'Fresh coconut (+10 HP)', price: 5, kind: 'heal', value: 10 },
  ], h.desk, { greet: [] });
}
export function initEsCoast() {
  buildCoast();
  buildSail();
  G.scene.add(marker);
  const K = (x, z, label, open, r = 2.6, when) => { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; };
  K(CART.kiosk[0], CART.kiosk[1], '🍦 Helados La Ola', cartMenu, 2.6);
  K(PARASAIL.kiosk[0], PARASAIL.kiosk[1], '🪂 Parasailing ($120)', () => menu('PARASAIL', 'ESMERALDA WATERSPORTS', [
    { name: 'Parasail flight', note: '70 s towed along the coast, up to 35 m • no experience needed', price: 120, tag: '$120', kind: 'custom', buy: () => startSail() },
    { name: 'Your flights', note: `${W.parasails} so far`, price: 0, kind: 'custom', buy: () => false },
  ], PARASAIL.kiosk, { greet: [] }), 2.2, () => !P().vehicle);
  for (const h of BEACH_HOTELS) if (h.desk) K(h.desk[0], h.desk[1], `🏖️ ${h[2]}: beach service`, () => loungerMenu(h), 2.4, () => !P().vehicle);
  jobKiosk = K(0, 0, '🍦 Sell an ice cream', sell, 2.6, () => !!(job && job.cust) && !P().vehicle);
  Object.defineProperty(jobKiosk, 'x', { get: () => (job && job.cust ? job.cust.pos.x : 1e6), set: () => {} });
  Object.defineProperty(jobKiosk, 'z', { get: () => (job && job.cust ? job.cust.pos.z : 1e6), set: () => {} });
  G.blips = G.blips || [];
  G.blips.push({ x: CART.x, z: CART.z, c: '#ff8fb1', r: 2 }, { x: PARASAIL.kiosk[0], z: PARASAIL.kiosk[1], c: '#f4a261', r: 2 });
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'esCoast', get: () => ({ ...W }), set: (v) => { Object.assign(W, { sales: 0, earned: 0, bestShift: 0, parasails: 0, lounges: 0 }, v || {}); } });
  G.esCoast = W;
  G.esCoastDbg = { loungers, towels, folk, guards, players, startJob, endJob, sell, startSail, endSail, get job() { return job; }, get sail() { return sail; }, rally };
}
let tick = 0;
export function updateEsCoast(dt) {
  dt = dt || 0.016;
  updateSail(dt);
  updateJob(dt);
  tick -= dt;
  const pp = ppos();
  const isNear = Math.abs(pp.x + 1045) + Math.abs(pp.z + 770) < 520;
  if (tick <= 0) {
    tick = 0.5;
    if (isNear && !near) { near = true; spawnFixed(); }
    if (!isNear && near) { near = false; despawnAll(); if (job) endJob(); }
    if (near) {
      for (let i = folk.length - 1; i >= 0; i--) {
        const q = folk[i], far = Math.abs(q.pos.x - pp.x) > 260;
        if (far && !(job && job.cust === q) && !q.removed) q.remove();
        if (q.removed || q.dead) { release(q); folk.splice(i, 1); }
      }
      if (folk.length < 40) spawnFolk();
      updateGuards();
    }
    for (const m of lampMats) m.emissiveIntensity = G.isNight ? 2.2 : 0.2;
  }
  if (near) updateRally(dt);
}
