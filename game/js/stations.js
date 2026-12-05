// Emergency stations on every island: a hospital, a police station, a fire station and an EMS
// (ambulance) station each. The Verano mainland keeps its existing hospital and police towers and gets
// the other two; the airport island gets an airport fire station. Sites are found automatically on each
// island's real terrain: a clear, fairly flat spot beside a road, facing it, away from buildings, shops
// and the sea (Ciudad Celeste reserves four city lots instead). Each station gets its vehicles parked on
// the apron, a map marker and a desk (E). services.js dispatches ambulances and fire engines from the
// nearest station, patients go to the nearest hospital, and the wasted / busted respawn uses the nearest
// hospital / police station.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, pick } from './game.js';
import * as TX from './textures.js';
import { landmass, groundY, isWater, nodes, nearestNode, spawnPoints, parkedSpots, areaName, RUNWAY, onSand, lotList, EXTRA_GROUND, IL_N, roadInto } from './world.js';
import { CE_STATION_LOTS } from './celeste.js';
import { CSP_SPOTS } from './skyport.js';
import { Vehicle, CAR_MODELS, copOpts } from './vehicle.js';
import { Person } from './people.js';
import { UI } from './ui.js';
import { menu } from './island.js';
import { Wanted } from './wanted.js';

CAR_MODELS.firetruck = { name: 'Fire Engine', asset: 'van', price: 0, accel: 9, top: 42, grip: 6.8, mass: 5200, hp: 3200, color: 0xc8161b, lightbar: true, seat: [-0.08, 1.15] };

const SIZE = { hospital: [30, 22, 13], police: [22, 15, 8], fire: [24, 16, 9], ems: [20, 13, 6.5] };
const ISLANDS = [
  { key: 'verano', name: 'Verano', lm: [1, 5], anchor: [0, 0], kinds: ['fire', 'ems'], parking: { fire: [-100, -100], ems: [100, 100] } },
  { key: 'saltwater', name: 'Saltwater Island', lm: [2], anchor: [365, -145], fixed: { hospital: 318, ems: 352, fire: 384, police: 418 } },
  { key: 'airport', name: 'Verano International', lm: [3], anchor: [-40, 380], kinds: ['fire'] },
  { key: 'sawgrass', name: 'Sawgrass Key', lm: [4], anchor: [0, -420] },
  { key: 'solana', name: 'Gran Solana', lm: [8], anchor: [0, 640] },
  { key: 'ceniza', name: 'Cayo Ceniza', lm: [7], anchor: [880, 0] },
  { key: 'esmeralda', name: 'Isla Esmeralda', lm: [9], anchor: [-600, -420] },
  { key: 'celeste', name: 'Ciudad Celeste', lm: [10], lots: true },
  { key: 'skyport', name: 'Celeste Sky Port', lm: [11], kinds: ['fire'], site: { fire: CSP_SPOTS.fire } },
];
const NAMES = {
  verano: { fire: 'Verano Fire Station 1', ems: 'Verano EMS Station' },
  saltwater: { hospital: 'Saltwater Island Clinic', police: 'Saltwater Island Police', fire: 'Saltwater Fire Station 2', ems: 'Saltwater EMS' },
  airport: { fire: 'Airport Fire & Rescue' },
  skyport: { fire: 'Sky Port Fire & Rescue' },
  sawgrass: { hospital: 'Sawgrass Community Hospital', police: 'Sawgrass Sheriff Office', fire: 'Sawgrass Fire Station 3', ems: 'Glades EMS' },
  solana: { hospital: 'Hospital Gran Solana', police: 'Solana Police Department', fire: 'Solana Fire Station 4', ems: 'Solana EMS' },
  ceniza: { hospital: 'Hospital de Ceniza', police: 'Cuartel de la Guardia', fire: 'Bomberos de Ceniza', ems: 'Ceniza Ambulancias' },
  esmeralda: { hospital: 'Hospital Esmeralda', police: 'Policía Esmeralda', fire: 'Bomberos Esmeralda', ems: 'Esmeralda Ambulancias' },
  celeste: { hospital: 'Celeste Medical City', police: 'Celeste Police HQ', fire: 'Celeste Fire Station 8', ems: 'Celeste EMS' },
};
const OFFS = { hospital: [0, 0], police: [110, 0], fire: [-110, 0], ems: [0, 110] };
export const STATIONS = [];
G.stations = STATIONS;

// ---------------------------------------------------------------- site search
const L = (s, lx, lz) => [s.x + lx * Math.cos(s.a) + lz * Math.sin(s.a), s.z - lx * Math.sin(s.a) + lz * Math.cos(s.a)];
// road edges bucketed into 40 m cells (each edge is listed in every cell within 40 m of it)
const CELL = 40, EB = new Map();
function indexEdges() {
  EB.clear();
  for (let i = 0; i < nodes.length; i++) for (const j of nodes[i].nb) {
    if (j < i && nodes[j].nb.includes(i)) continue;
    const A = nodes[i], B = nodes[j];
    for (let cx = Math.floor((Math.min(A.x, B.x) - 40) / CELL); cx <= Math.floor((Math.max(A.x, B.x) + 40) / CELL); cx++)
      for (let cz = Math.floor((Math.min(A.z, B.z) - 40) / CELL); cz <= Math.floor((Math.max(A.z, B.z) + 40) / CELL); cz++) {
        const k = cx * 100000 + cz; (EB.get(k) || EB.set(k, []).get(k)).push([i, j]);
      }
  }
}
function edgeDist(x, z) {
  const list = EB.get(Math.floor(x / CELL) * 100000 + Math.floor(z / CELL));
  let best = { d: 999 };
  if (list) for (const [i, j] of list) {
    const A = nodes[i], B = nodes[j], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - A.x) * dx + (z - A.z) * dz) / L2)), d = Math.hypot(x - A.x - dx * t, z - A.z - dz * t);
    if (d < best.d) best = { a: i, b: j, d, t };
  }
  return best;
}
function roadPoint(e) { const A = nodes[e.a], B = nodes[e.b]; return [A.x + (B.x - A.x) * e.t, A.z + (B.z - A.z) * e.t]; }
const REJ = {}; const rej = (k) => { REJ[k] = (REJ[k] || 0) + 1; return null; }; G._stationRej = REJ;
function trySite(isl, kind, cx, cz, boxes, tol = 1.1, ftol = 0.7) {
  const [w, d] = SIZE[kind];
  const e = edgeDist(cx, cz);
  if (e.d < d / 2 + 9 || e.d > d / 2 + 24) return rej('road');
  const [rx, rz] = roadPoint(e);
  const s = { x: cx, z: cz, a: Math.atan2(rx - cx, rz - cz), w, d };
  // snap to the road's direction when the road is straight along an axis
  const q = Math.round(s.a / (Math.PI / 2)) * (Math.PI / 2); if (Math.abs(q - s.a) < 0.2) s.a = q;
  let lo = 1e9, hi = -1e9, frontLo = 1e9;
  for (let lx = -w / 2 - 2; lx <= w / 2 + 2; lx += 3) for (let lz = -d / 2 - 2; lz <= d / 2 + 12; lz += 3) {
    const [x, z] = L(s, lx, lz);
    const m = landmass(x, z), apron = lz > d / 2 + 1;
    if (!isl.lm.includes(m)) return rej('lm');
    if (isWater(x, z, 0.5) || onSand(x, z)) return rej('water');
    const g = groundY(x, z, 60); lo = Math.min(lo, g); hi = Math.max(hi, g); if (lz > d / 2 + 7) frontLo = Math.min(frontLo, g);
    if (!apron) {
      if (edgeDist(x, z).d < 9.5) return rej('edge');
      if (Math.abs(z - RUNWAY.z) < RUNWAY.halfW + 20 && x > RUNWAY.x0 - 40 && x < RUNWAY.x1 + 40) return rej('runway');
    }
  }
  if (hi - lo > tol || hi - frontLo > ftol) return rej('slope');   // the forecourt meets the street level
  s.y = hi; s.lo = lo;
  // nothing built here already
  const c = [L(s, -w / 2 - 1, -d / 2 - 1), L(s, w / 2 + 1, -d / 2 - 1), L(s, -w / 2 - 1, d / 2 + 11), L(s, w / 2 + 1, d / 2 + 11)];
  const bx0 = Math.min(...c.map((p) => p[0])), bx1 = Math.max(...c.map((p) => p[0])), bz0 = Math.min(...c.map((p) => p[1])), bz1 = Math.max(...c.map((p) => p[1]));
  for (const b of boxes) if (b.minX < bx1 && b.maxX > bx0 && b.minZ < bz1 && b.maxZ > bz0 && b.minY < s.y + 8 && b.maxY > s.y + 0.4) return rej('box');
  for (const o of STATIONS) if (Math.hypot(o.x - cx, o.z - cz) < (Math.max(o.w, o.d) + Math.max(w, d)) / 2 + 6) return rej('station');
  for (const sh of G.shops || []) if (sh.door && Math.hypot(sh.door.out[0] - cx, sh.door.out[1] - cz) < 26) return rej('shop');
  for (const k of G.kiosks || []) if (Math.hypot(k.x - cx, k.z - cz) < 24) return rej('kiosk');
  const n = /Runway|Airstrip|Pista|Golf|Fortaleza|Cerro|Volc|Bosque|Selva|National Park|Everglades|Mesa|Estadio|Plaza Las Palmas|Universidad/.exec(areaName(cx, cz));
  if (n) return rej('area');
  return s;
}
function findSite(isl, kind, tol, ftol) {
  const [ox, oz] = OFFS[kind], ax = isl.anchor[0] + ox, az = isl.anchor[1] + oz;
  const boxes = G.static.boxes.filter((b) => !b.rail && b.maxX > ax - 520 && b.minX < ax + 520 && b.maxZ > az - 520 && b.minZ < az + 520);
  const cands = [];
  for (let x = ax - 480; x <= ax + 480; x += 7) for (let z = az - 480; z <= az + 480; z += 7) {
    if (isl.lm.includes(landmass(x, z))) cands.push([x, z, (x - ax) ** 2 + (z - az) ** 2]);
  }
  cands.sort((p, q) => p[2] - q[2]);
  for (let i = 0; i < cands.length && i < 14000; i++) { const s = trySite(isl, kind, cands[i][0], cands[i][1], boxes, tol, ftol); if (s) return s; }
  return null;
}

// ---------------------------------------------------------------- buildings
const MAT = {};
function mats() {
  if (MAT.white) return MAT;
  const m = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });
  Object.assign(MAT, {
    white: m(0xf1efe9), cream: m(0xe7dcc6), grey: m(0x8f9aa6), navy: m(0x1d3e8a), brick: m(0x9a3b2c), red: m(0xc8161b), dark: m(0x2a2d31),
    glass: m(0x1c2b3a, { roughness: 0.08, metalness: 0.7, emissive: 0x3a3020, emissiveIntensity: 0.35 }),
    roll: m(0x7d1e18, { roughness: 0.55, metalness: 0.3 }), stripe: m(0x2f5fb0), conc: m(0xb9b5ac, { roughness: 0.95 }),
    pad: m(0x3b3f45), lamp: m(0xfff1cc, { emissive: 0xffe6b0, emissiveIntensity: 1.2 }),
    blue: m(0x2266ff, { emissive: 0x2266ff, emissiveIntensity: 1.5 }), redL: m(0xff2222, { emissive: 0xff2222, emissiveIntensity: 1.5 }),
  });
  return MAT;
}
function signMat(title, sub, bg, fg) { const t = TX.sign(title, sub, bg, fg); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45 }); }
function crossTex(col, bg) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 128, 128); x.fillStyle = col; x.fillRect(48, 16, 32, 96); x.fillRect(16, 48, 96, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function helipadTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#3b3f45'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#f4f4f0'; x.lineWidth = 10; x.beginPath(); x.arc(128, 128, 104, 0, 7); x.stroke();
  x.fillStyle = '#f4f4f0'; x.font = 'bold 150px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', 128, 136);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let CROSS = null, PAD = null;

// how far the forecourt may reach (local z) before it would run onto the street
function frontLimit(s) {
  const { w, d } = s;
  for (let lz = d / 2 + 12; lz > d / 2 + 1; lz -= 0.5) {
    let ok = true;
    for (let lx = -w / 2 - 2; lx <= w / 2 + 2 && ok; lx += 1) if (roadInto(...L(s, lx, lz)) > -0.4) ok = false;
    if (ok) return lz;
  }
  return d / 2 + 1;
}
// a site whose forecourt would cover the street steps back from it (when there is room behind)
function settleSite(s, isl) {
  const want = s.d / 2 + 10, F = frontLimit(s);
  if (F >= want) return s;
  const boxes = G.static.boxes.filter((b) => !b.rail && Math.abs(b.minX - s.x) < 80 && Math.abs(b.minZ - s.z) < 80);
  for (let back = 1; back <= 9; back += 1) {
    const q = { ...s, x: s.x - Math.sin(s.a) * back, z: s.z - Math.cos(s.a) * back };
    if (frontLimit(q) < s.d / 2 + 8.5) continue;   // room for the vehicles on the forecourt
    let lo = 1e9, hi = -1e9, ok = true;
    for (let lx = -s.w / 2 - 2; lx <= s.w / 2 + 2 && ok; lx += 3) for (let lz = -s.d / 2 - 2; lz <= s.d / 2 + 4 && ok; lz += 3) {
      const [x, z] = L(q, lx, lz);
      if (!isl.lm.includes(landmass(x, z)) || isWater(x, z, 0.5)) { ok = false; break; }
      const g = groundY(x, z, 60); lo = Math.min(lo, g); hi = Math.max(hi, g);
    }
    if (!ok || hi - lo > Math.max(1.2, s.y - s.lo + 0.4)) continue;
    const c = [L(q, -s.w / 2, -s.d / 2), L(q, s.w / 2, -s.d / 2), L(q, -s.w / 2, s.d / 2), L(q, s.w / 2, s.d / 2)];
    const bx0 = Math.min(...c.map((p) => p[0])), bx1 = Math.max(...c.map((p) => p[0])), bz0 = Math.min(...c.map((p) => p[1])), bz1 = Math.max(...c.map((p) => p[1]));
    if (boxes.some((b) => b.minX < bx1 && b.maxX > bx0 && b.minZ < bz1 && b.maxZ > bz0 && b.minY < hi + 8 && b.maxY > hi + 0.4)) continue;
    q.y = hi; q.lo = lo;
    return q;
  }
  return s;
}

function buildStation(s, kind, name) {
  const M = mats(), g = new THREE.Group(), [w, d, h] = SIZE[kind];
  const F = Math.max(d / 2 + 1.5, frontLimit(s)), P = Math.max(d / 2 + 1, Math.min(d / 2 + 7, F - 5));   // forecourt front, start of its ramp
  s.front = F;  const box = (mat, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); o.position.set(x, y, z); g.add(o); return o; };
  const plane = (mat, x, y, z, sx, sy, ry = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), mat); o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
  const base = s.lo - s.y - 0.6;
  box(M.conc, 0, (base + 0.03) / 2, (P - d / 2 - 2) / 2, w + 4, 0.03 - base, P + d / 2 + 2);   // level plinth + forecourt (stops short of the street)
  // the last 5 m of the forecourt ramps down (or up) to the street
  let g1 = 0, n1 = 0; for (let lx = -w / 2 - 2; lx <= w / 2 + 2; lx += 2) { const [x, z] = L(s, lx, F); g1 += groundY(x, z, s.y + 3); n1++; }
  const drop = s.y + 0.03 - g1 / n1, run = F - P;
  if (run > 0.4) { const len = Math.hypot(run, drop), r = new THREE.Mesh(new THREE.BoxGeometry(w + 4, 0.6, len), M.conc); r.position.set(0, 0.03 - drop / 2 - 0.3, (P + F) / 2); r.rotation.x = Math.atan2(drop, run); g.add(r); }
  const front = d / 2;
  if (kind === 'hospital') {
    box(M.white, 0, h / 2, 0, w, h, d);
    for (let f = 0; f < 3; f++) for (const z of [front + 0.02, -front - 0.02]) box(M.glass, 0, 2.2 + f * 4, z, w - 3, 1.6, 0.06);
    for (const x of [w / 2 + 0.02, -w / 2 - 0.02]) for (let f = 0; f < 3; f++) box(M.glass, x, 2.2 + f * 4, 0, 0.06, 1.6, d - 3);
    CROSS = CROSS || new THREE.MeshStandardMaterial({ map: crossTex('#d01818', '#ffffff'), emissive: 0xffffff, emissiveMap: crossTex('#d01818', '#ffffff'), emissiveIntensity: 0.35 });
    box(CROSS, -w / 2 + 3.5, h - 3, front + 0.06, 4, 4, 0.05);
    box(M.red, 0, 3.6, front + 3, 12, 0.4, 6); for (const x of [-5.6, 5.6]) box(M.white, x, 1.8, front + 5.6, 0.4, 3.6, 0.4);   // ER canopy
    plane(signMat('HOSPITAL', name.toUpperCase() + '  •  EMERGENCY', '#ffffff', '#c0161b'), 3, h - 2.5, front + 0.07, 16, 2.8);
    plane(signMat('EMERGENCY', 'AMBULANCE ENTRANCE', '#c0161b', '#ffffff'), 0, 4.4, front + 6.02, 10, 1.6);
    PAD = PAD || new THREE.MeshStandardMaterial({ map: helipadTex(), roughness: 0.9 });
    const hp = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), PAD); hp.rotation.x = -Math.PI / 2; hp.position.set(0, h + 0.05, -1); g.add(hp);
  } else if (kind === 'police') {
    box(M.cream, 0, h / 2, 0, w, h, d); box(M.navy, 0, h - 0.6, 0, w + 0.2, 1.2, d + 0.2);
    for (const z of [front + 0.02]) { box(M.glass, -w / 4 - 1, 4.8, z, w / 2 - 4, 1.6, 0.06); box(M.glass, w / 4 + 1, 4.8, z, w / 2 - 4, 1.6, 0.06); }
    box(M.stripe, 0, 3.2, front + 0.03, w, 0.35, 0.06);
    plane(signMat('POLICE', name.toUpperCase(), '#13274f', '#ffffff'), 0, h + 1.4, front - 0.2, 12, 2.2);
    box(M.dark, 0, h + 0.2, front - 0.2, 12.4, 0.4, 0.3);
    const lampB = box(M.blue, -3.2, 3.3, front + 0.4, 0.5, 0.5, 0.5); const lampB2 = box(M.blue, 3.2, 3.3, front + 0.4, 0.5, 0.5, 0.5); lampB.userData.keep = lampB2.userData.keep = true;
    box(M.grey, w / 2 + 2, 6, front + 6, 0.15, 12, 0.15);
    box(M.navy, w / 2 + 2.9, 11.2, front + 6, 1.6, 1, 0.04);   // flag
  } else if (kind === 'fire') {
    box(M.brick, 0, h / 2, 0, w, h, d);
    for (const x of [-7.4, 0, 7.4]) { box(M.white, x, 2.5, front + 0.04, 6.4, 5.1, 0.1); box(M.roll, x, 2.35, front + 0.1, 5.6, 4.6, 0.06); }
    box(M.brick, w / 2 - 2, h + 3.5, -d / 2 + 2, 4, 7, 4);    // hose-drying tower
    plane(signMat('FIRE STATION', name.toUpperCase(), '#c0161b', '#ffffff'), 0, h - 1.6, front + 0.07, 15, 2.4);
    box(M.white, 0, h - 0.2, 0, w + 0.3, 0.5, d + 0.3);
  } else {
    box(M.white, 0, h / 2, 0, w, h, d); box(M.red, 0, 1.2, 0, w + 0.1, 0.5, d + 0.1); box(M.stripe, 0, 1.8, 0, w + 0.1, 0.3, d + 0.1);
    for (const x of [-4.8, 4.8]) { box(M.dark, x, 2.2, front + 0.04, 6, 4.2, 0.08); }
    plane(signMat('EMS', name.toUpperCase() + '  •  24 H', '#ffffff', '#1d4fb8'), 0, h - 0.7, front + 0.06, 10, 1.6);
  }
  // front door
  box(M.glass, kind === 'fire' ? w / 2 - 2.2 : kind === 'ems' ? 0 : -w / 2 + 3, 1.3, front + 0.05, 2, 2.6, 0.08);
  // merge everything that shares a material (a station is a handful of draw calls)
  const byMat = new Map();
  g.updateMatrixWorld(true);
  for (const o of [...g.children]) {
    if (o.userData.keep) continue;
    const geo = o.geometry.clone(); geo.applyMatrix4(o.matrix);
    if (geo.index) { /* mergeGeometries needs all indexed or none: keep them indexed */ }
    (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push(geo);
    g.remove(o);
  }
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos.map((q) => (q.index ? q : q)), false);
    if (!merged) continue;
    const o = new THREE.Mesh(merged, mat); o.castShadow = true; o.receiveShadow = true; g.add(o);
  }
  g.position.set(s.x, s.y, s.z); g.rotation.y = s.a; G.scene.add(g);
  // collision: the building (rotated footprint -> bounding boxes in 2 m strips keeps it tight on angled sites)
  const axisAligned = Math.abs(Math.sin(s.a * 2)) < 0.05;
  if (axisAligned) {
    const c = [L(s, -w / 2, -d / 2), L(s, w / 2, d / 2)];
    G.static.add({ minX: Math.min(c[0][0], c[1][0]), maxX: Math.max(c[0][0], c[1][0]), minZ: Math.min(c[0][1], c[1][1]), maxZ: Math.max(c[0][1], c[1][1]), minY: s.y - 2, maxY: s.y + h + 1 });
  } else {
    for (let lx = -w / 2 + 1; lx < w / 2; lx += 2) for (let lz = -d / 2 + 1; lz < d / 2; lz += 2) {
      const [x, z] = L(s, lx, lz); G.static.add({ minX: x - 1.05, maxX: x + 1.05, minZ: z - 1.05, maxZ: z + 1.05, minY: s.y - 2, maxY: s.y + h + 1 });
    }
  }
  // no parked civilian cars on the apron
  for (let i = parkedSpots.length - 1; i >= 0; i--) {
    const p = parkedSpots[i], dx = p[0] - s.x, dz = p[1] - s.z;
    const lx = dx * Math.cos(s.a) - dz * Math.sin(s.a), lz = dx * Math.sin(s.a) + dz * Math.cos(s.a);
    if (Math.abs(lx) < w / 2 + 4 && lz > -d / 2 - 3 && lz < d / 2 + 14) parkedSpots.splice(i, 1);
  }
  for (const v of [...G.vehicles]) {
    if (v.keep || v.owned || v.driver || v === G.myCar) continue;
    const dx = v.pos.x - s.x, dz = v.pos.z - s.z;
    const lx = dx * Math.cos(s.a) - dz * Math.sin(s.a), lz = dx * Math.sin(s.a) + dz * Math.cos(s.a);
    if (Math.abs(lx) < w / 2 + 3 && lz > -d / 2 - 3 && lz < d / 2 + 13) v.remove();
  }
  return g;
}

function parkVehicle(s, kind, lx, model) {
  const [x, z] = L(s, lx, Math.max(s.d / 2 + 3.4, Math.min(s.d / 2 + 6.5, (s.front || s.d / 2 + 12) - 3.6)));
  const v = new Vehicle(x, z, s.a, { police: true, model });
  v.pos.y = groundY(x, z, s.y + 3);
  if (model === 'ambulance' || model === 'firetruck') v.police = false;
  v.parked = true; v.keep = true; v.station = s; v.home = [x, z]; v.homeH = s.a;
  if (model === 'firetruck') addLadder(v);
  return v;
}
export function addLadder(v) {
  const M = mats(), g = new THREE.Group();
  for (const x of [-0.45, 0.45]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 4.6), M.white); r.position.set(x, 2.55, -0.2); g.add(r); }
  for (let z = -2.3; z <= 2.1; z += 0.45) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.05), M.white); r.position.set(0, 2.55, z); g.add(r); }
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.18, 4.4), M.white); stripe.position.set(0, 1.0, -0.3); g.add(stripe);
  v.root.add(g);
}

// ---------------------------------------------------------------- desks (E)
function deskMenu(st) {
  const k = st.kind, items = [];
  if (k === 'hospital') {
    items.push({ name: 'Emergency treatment (full health)', price: 200, kind: 'custom', buy: () => { G.player.health = Math.max(G.player.health, 100); UI.notify(`🏥 Patched up at <b>${st.name}</b>.`, 3500); return true; } });
    items.push({ name: 'Pharmacy: painkillers (+30 HP)', price: 35, kind: 'heal', value: 30 });
  } else if (k === 'police') {
    items.push({ name: Wanted.stars ? `Turn yourself in and pay the fine (${Wanted.stars}★)` : 'Report a crime', price: Wanted.stars ? 1500 * Wanted.stars : 0, kind: 'custom', buy: () => {
      if (!Wanted.stars) { UI.notify('👮 The desk sergeant takes your statement and promises to "look into it".', 4000); return false; }
      Wanted.clear ? Wanted.clear() : (Wanted.stars = 0); UI.notify('👮 Fine paid. Your record is clean... for now.', 4000); return true;
    } });
    items.push({ name: 'Station canteen coffee (+10 HP)', price: 3, kind: 'heal', value: 10 });
  } else if (k === 'fire') {
    items.push({ name: 'Volunteer shift: take the fire engine out', note: 'it is parked outside', price: 0, kind: 'custom', buy: () => { const v = st.vehicles.find((q) => q.modelKey === 'firetruck' && !q.dead && !q.driver); UI.notify(v ? '🚒 The captain tosses you the keys. Bring it back in one piece.' : '🚒 The engine is out on a call.', 4000); if (v) v.keep = true; return false; } });
    items.push({ name: 'Fire extinguisher safety talk', price: 0, kind: 'custom', buy: () => { UI.notify('🧯 Pull the pin, aim at the base, squeeze, sweep. You feel safer already.', 4500); return false; } });
  } else {
    items.push({ name: 'First-aid kit (+40 HP)', price: 40, kind: 'heal', value: 40 });
    items.push({ name: 'Paramedic shift (take an ambulance, K for duty)', price: 0, kind: 'custom', buy: () => { UI.notify('🚑 Grab the ambulance outside and press <b>K</b> to go on duty.', 4500); return false; } });
  }
  menu(st.name.toUpperCase(), { hospital: 'HOSPITAL  •  EMERGENCY 24 H', police: 'POLICE  •  FRONT DESK', fire: 'FIRE STATION', ems: 'EMERGENCY MEDICAL SERVICES' }[k], items, st.door, { greet: [] });
}

// the plinth + forecourt is level ground (so parked and returning units sit on it, not in it)
const PADS = [];
let rampBusy = false;
EXTRA_GROUND.push({ h(x, z, y) {
  if (rampBusy) return null;   // asking for the street level under a ramp: ignore the pads
  for (let i = 0; i < PADS.length; i++) {
    const p = PADS[i];
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1 || y < p.y - 2.5) continue;
    const dx = x - p.x, dz = z - p.z, lx = dx * Math.cos(p.a) - dz * Math.sin(p.a), lz = dx * Math.sin(p.a) + dz * Math.cos(p.a);
    if (Math.abs(lx) <= p.hw && lz >= p.lz0 && lz <= p.lz1) {
      if (lz < p.lz1 - 5) return p.y;
      rampBusy = true; const g0 = groundY(x, z, y); rampBusy = false;   // the street level under the ramp
      const t = (lz - (p.lz1 - 5)) / 5; return p.y + (g0 - p.y) * t;
    }
  }
  return null;
} });
function addPad(s) {
  const hw = s.w / 2 + 2, lz0 = -s.d / 2 - 6, lz1 = s.d / 2 + 12, c = [L(s, -hw, lz0), L(s, hw, lz0), L(s, -hw, lz1), L(s, hw, lz1)];
  PADS.push({ x: s.x, z: s.z, a: s.a, hw, lz0, lz1, y: s.y + 0.03, x0: Math.min(...c.map((q) => q[0])), x1: Math.max(...c.map((q) => q[0])), z0: Math.min(...c.map((q) => q[1])), z1: Math.max(...c.map((q) => q[1])) });
}
// a city parking lot becomes the station: the building at the back, the forecourt opening on the street
const LOT_ANG = { '+z': 0, '+x': Math.PI / 2, '-z': Math.PI, '-x': -Math.PI / 2 };
const usedLots = new Set();
function lotSite(isl, kind, [tx, tz]) {
  let best = null, bd = Infinity;
  for (const l of lotList) {
    if (l.type !== 'parking' || !l.front || usedLots.has(l) || !isl.lm.includes(landmass(l.cx, l.cz))) continue;
    const dd = (l.cx - tx) ** 2 + (l.cz - tz) ** 2; if (dd < bd) { bd = dd; best = l; }
  }
  if (!best) return null;
  usedLots.add(best);
  const rot = best.front === '+x' || best.front === '-x', W = rot ? best.maxZ - best.minZ : best.maxX - best.minX, D = rot ? best.maxX - best.minX : best.maxZ - best.minZ;
  const w = Math.min(SIZE[kind][0], W - 1), d = Math.min(SIZE[kind][1], D - 10), a = LOT_ANG[best.front];
  const [x, z] = L({ x: best.cx, z: best.cz, a }, 0, -D / 2 + d / 2 + 0.5);
  return { x, z, a, w, d, y: 0.15, lo: 0.15 };
}
// Saltwater Point: a promenade along the old shore and barriers at the ends of the waterfront road
function buildSaltwaterPoint() {
  const M = mats(), g = [];
  const add = (geo, x, y, z) => { geo.translate(x, y, z); g.push(geo); };
  for (const [x0, x1] of [[IL_N.minX, 323], [337, 393], [407, IL_N.maxX]]) add(new THREE.BoxGeometry(x1 - x0, 0.15, 7), (x0 + x1) / 2, 0.075, -108.5);
  add(new THREE.BoxGeometry(IL_N.maxX - IL_N.minX, 0.15, 3), (IL_N.minX + IL_N.maxX) / 2, 0.075, IL_N.minZ + 1.5);
  const o = new THREE.Mesh(mergeGeometries(g), M.conc); o.receiveShadow = true; G.scene.add(o);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 14), new THREE.MeshStandardMaterial({ color: 0xb8b4aa, roughness: 0.85 }));
  for (const x of [IL_N.minX + 1, IL_N.maxX - 1]) { const b = bar.clone(); b.position.set(x, 0.45, -120); G.scene.add(b); G.static.add({ minX: x - 0.3, maxX: x + 0.3, minZ: -127, maxZ: -113, minY: 0, maxY: 0.9 }); }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(IL_N.maxX - IL_N.minX, 1, 0.12), M.grey); rail.position.set((IL_N.minX + IL_N.maxX) / 2, 0.65, IL_N.minZ + 0.2); G.scene.add(rail);
}

// ---------------------------------------------------------------- init
const MARK = { hospital: ['H', '#c0161b'], police: ['P', '#1d3e8a'], fire: ['F', '#e0531b'], ems: ['+', '#1d8a5a'] };
export function initStations() {
  const t0 = performance.now();
  indexEdges();
  if (IL_N) buildSaltwaterPoint();
  // the mainland's existing hospital and police towers count as stations
  if (spawnPoints.hospital) STATIONS.push({ kind: 'hospital', island: 'verano', name: 'St. Margaret Medical', x: spawnPoints.hospital[0], z: spawnPoints.hospital[1], w: 0, d: 0, door: spawnPoints.hospital, apron: spawnPoints.hospital, vehicles: [], existing: true });
  if (spawnPoints.police) STATIONS.push({ kind: 'police', island: 'verano', name: 'Verano PD Central Precinct', x: spawnPoints.police[0], z: spawnPoints.police[1], w: 0, d: 0, door: spawnPoints.police, apron: spawnPoints.police, vehicles: [], existing: true });
  const missing = [], fresh = {};
  // site searches are slow (a few seconds): remember them, keyed to the shape of the world
  const sig = 'v1:' + nodes.length + ':' + G.static.boxes.length + ':' + lotList.length;
  let cache = { sites: {} };
  try { const c = JSON.parse(localStorage.getItem('saltwater.stationSites') || 'null'); if (c && c.sig === sig) cache = c; } catch (e) { /* no cache */ }
  for (const isl of ISLANDS) {
    for (const kind of isl.kinds || ['hospital', 'police', 'fire', 'ems']) {
      let s = null;
      if (isl.lots) {
        const lot = CE_STATION_LOTS.find((q) => q.kind === kind);
        if (lot) s = { x: lot.x, z: lot.z, a: lot.a, w: SIZE[kind][0], d: SIZE[kind][1], y: 0.15, lo: 0.15 };
      } else if (isl.site && isl.site[kind]) { const q = isl.site[kind], [w, d] = SIZE[kind]; s = { x: q.x, z: q.z, a: q.a, w, d, y: 0, lo: 0 }; }
      else if (isl.parking && isl.parking[kind]) s = lotSite(isl, kind, isl.parking[kind]);
      else if (isl.fixed) { const [w, d] = SIZE[kind]; s = { x: isl.fixed[kind], z: -120 - d / 2 - 16, a: 0, w, d, y: 0, lo: 0 }; }
      else {
        const key = isl.key + ':' + kind;
        s = cache.sites[key] || findSite(isl, kind) || findSite(isl, kind, 2.6) || findSite(isl, kind, 4, 1.3);
        if (s) fresh[key] = s;
      }
      if (!s) { missing.push(`${isl.name} ${kind}`); continue; }
      if (!isl.lots) s = settleSite(s, isl);
      const name = NAMES[isl.key][kind];
      const grp = buildStation(s, kind, name); addPad(s);
      const st = { ...s, kind, island: isl.key, islandName: isl.name, name, vehicles: [], group: grp };
      st.door = L(s, kind === 'fire' ? s.w / 2 - 2.2 : kind === 'ems' ? 0 : -s.w / 2 + 3, s.d / 2 + 1.8);
      st.apron = L(s, 0, s.d / 2 + 8);
      st.node = nearestNode(...L(s, 0, s.d / 2 + 18));
      STATIONS.push(st);
      if (kind === 'hospital') st.vehicles.push(parkVehicle(s, kind, s.w / 2 - 4, 'ambulance'));
      if (kind === 'ems') { st.vehicles.push(parkVehicle(s, kind, -4.8, 'ambulance')); st.vehicles.push(parkVehicle(s, kind, 4.8, 'ambulance')); }
      if (kind === 'police') { st.vehicles.push(parkVehicle(s, kind, -5, isl.key === 'ceniza' ? 'guardia' : 'police')); st.vehicles.push(parkVehicle(s, kind, 5, isl.key === 'ceniza' ? 'guardia' : 'police')); }
      if (kind === 'fire') st.vehicles.push(parkVehicle(s, kind, 0, 'firetruck'));
      (G.kiosks || (G.kiosks = [])).push({ x: st.door[0], z: st.door[1], r: 2.6, label: name, open: () => deskMenu(st) });
    }
  }
  try { localStorage.setItem('saltwater.stationSites', JSON.stringify({ sig, sites: fresh })); } catch (e) { /* storage full */ }
  for (const st of STATIONS) if (!st.existing) (G.landmarks || (G.landmarks = [])).push({ x: st.x, z: st.z, t: MARK[st.kind][0], c: MARK[st.kind][1] });
  G.stationReport = { built: STATIONS.filter((s) => !s.existing).length, missing, ms: Math.round(performance.now() - t0) };
}

// nearest station of a kind (kinds: 'hospital' | 'police' | 'fire' | 'ems' or an array)
export function nearestStation(kinds, x, z, maxD = Infinity) {
  const ks = Array.isArray(kinds) ? kinds : [kinds];
  let best = null, bd = maxD;
  for (const s of STATIONS) { if (!ks.includes(s.kind)) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
  return best;
}
G.nearestStation = nearestStation;

// police cars roll out of the nearest station when the wanted level goes up
let lastStars = 0, cullT = 0;
export function updateStations(dt) {
  if ((cullT -= dt || 0.016) <= 0) { cullT = 0.5; const cp = G.camera.position; for (const s of STATIONS) if (s.group) s.group.visible = Math.abs(cp.x - s.x) + Math.abs(cp.z - s.z) < 1500; }
  const stars = Wanted.stars;
  if (stars > lastStars && !G.player.dead) {
    const pp = G.player.vehicle ? G.player.vehicle.pos : G.player.pos;
    const st = nearestStation('police', pp.x, pp.z, 650);
    if (st && !st.existing && G.rollOutCop) G.rollOutCop(st);
  }
  lastStars = stars;
}
G.addLadder = addLadder;
G._stationDebug = { trySite, findSite, ISLANDS, edgeDist };

// a patrol car pulls out of the station with two officers and joins the chase; the station gets a
// replacement car a couple of minutes later
G.rollOutCop = (st) => {
  if (st.rolled && G.time - st.rolled < 25) return;
  const v = st.vehicles.find((q) => (q.modelKey === 'police' || q.modelKey === 'guardia') && q.parked && !q.driver && !q.dead && !q.removed && Math.hypot(q.pos.x - q.home[0], q.pos.z - q.home[1]) < 3);
  if (!v) return;
  st.rolled = G.time;
  const variant = v.modelKey === 'guardia' ? 'guardia' : null;
  for (const seat of [0, 1]) { const c = new Person('cop', v.pos.x, v.pos.z, copOpts(variant)); c.enterVehicle(v, seat); }
  v.parked = false; v.keep = false; v.ai = 'police'; v.route = null;
  const i = st.vehicles.indexOf(v); st.vehicles.splice(i, 1);
  const home = v.home, model = v.modelKey;
  setTimeout(() => { const lx = (home[0] - st.x) * Math.cos(st.a) - (home[1] - st.z) * Math.sin(st.a); st.vehicles.push(parkVehicle(st, 'police', lx, model)); }, 150000);
  G.stationRollouts = (G.stationRollouts || 0) + 1;
};
