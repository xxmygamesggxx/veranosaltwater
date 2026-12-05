// Isla Esmeralda: a big tropical resort island in the open sea west of the mainland. No bridge: you get there
// by ferry (Westgate Beach <-> Esmeralda Harbor), by plane (Verano Air to Aeropuerto Esmeralda) or by boat.
//  - Villa Esmeralda: a small historic port town (3x3 blocks of colonial houses, a plaza with a fountain and a
//    bandstand, the church of Santa María del Mar, the town hall), its harbour and an old sea fort on a hill
//  - Costa Esmeralda: the luxury hotel district, a 700 m beachfront boulevard of big resorts (a grand 1920s
//    hotel, slab and twin towers, a curved resort, a terraced spa, the 120 m Torre Vela, overwater villas),
//    a casino, a shopping gallery, and Playa Esmeralda in front of it all
//  - a golf club, a rainforest hill (Cerro Esmeralda) and a regional airport
// Like ceniza.js this module is world data + meshes only (no people); esmeraldalife.js runs the kiosks + ferry.
import * as THREE from 'three';
import { G, seeded, clamp, lerp } from './game.js';
import * as TX from './textures.js';
import { A, instanceModel } from './assets.js';

export const ES = { minX: -1680, maxX: -400, minZ: -880, maxZ: 40, cx: -1035, cz: -410, rx: 585, rz: 400 };
export const ES_TOWN = { minX: -652, maxX: -472, minZ: -482, maxZ: -302 };
export const ES_HARBOR = { minX: -480, maxX: -438, minZ: -472, maxZ: -318 };
export const ES_FORT = { x: -512, z: -572, r: 24, y: 7 };
export const ES_AIRPORT = { minX: -1500, maxX: -1040, minZ: -212, maxZ: -96 };
export const ES_RUNWAY = { x0: -1470, x1: -1070, z: -128, halfW: 16, y: 2 };
export const ES_RESORT = { minX: -1450, maxX: -640, minZ: -748, maxZ: -540 };
export const ES_BEACH = { minX: -1470, maxX: -620, minZ: -820, maxZ: -748 };
export const ES_GOLF = { minX: -945, maxX: -735, minZ: -525, maxZ: -378 };
export const ES_PEAK = { x: -1200, z: -370, h: 70, r: 190 };
export const ES_LAND_MIN = -0.35;
// Puerto Real: the island's capital on the north coast (esmeraldacap.js builds it, esmeraldatransit.js runs its buses + cable car)
export const ES_CAP = { minX: -962, maxX: -728, minZ: -257, maxZ: -56 };
export const CAP_X = [-950, -880, -810, -740], CAP_Z = [-245, -180, -120, -75];
export const ES_TEL = { base: [-928, -214], top: [-1190, -364] };   // Teleférico Cerro Esmeralda: valley + summit stations
// the island's big venues (esmeraldavenues.js builds them, esmeraldavenueslife.js runs them): each sits on a flattened pad
export const ES_STADIUM = { minX: -935, maxX: -775, minZ: -374, maxZ: -252, y: 6, px: -855, pz: -320 };   // Estadio Esmeralda + its north plaza
export const ES_MALL = { minX: -628, maxX: -496, minZ: -298, maxZ: -226, y: 2.2 };                           // Plaza Las Palmas + car park
export const ES_UNI = { minX: -676, maxX: -594, minZ: -206, maxZ: -112, y: 4.5 };                            // Universidad de Esmeralda
const inR = (r, x, z, m = 0) => x >= r.minX - m && x <= r.maxX + m && z >= r.minZ - m && z <= r.maxZ + m;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- noise
function hash(i, j) {
  let h = Math.imul(i + 911, 374761393) + Math.imul(j - 377, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
}
function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s; }

// a rounded-square island (superellipse) with a wobbly coast
function shoreOf(x, z) {
  const dx = (x - ES.cx) / ES.rx, dz = (z - ES.cz) / ES.rz, th = Math.atan2(dz, dx);
  const wob = 1 + 0.035 * Math.sin(3 * th + 1.3) + 0.022 * Math.sin(7 * th + 0.4) + 0.012 * Math.sin(15 * th + 2.2);
  const q = Math.cbrt(Math.abs(dx) ** 3 + Math.abs(dz) ** 3);
  return (1 - q / wob) * 420;
}
function rawHeight(x, z) {
  const shore = shoreOf(x, z);
  let h;
  if (shore < 0) h = shore * 0.12 - 0.6;
  else h = Math.min(shore * 0.07, 1.8) + (fbm(x * 0.006 + 7.3, z * 0.006 - 2.1) * 0.5 + 0.4) * 16 * smooth(25, 160, shore);
  const d = Math.hypot(x - ES_PEAK.x, z - ES_PEAK.z);
  if (d < ES_PEAK.r) h += ES_PEAK.h * Math.pow(1 - d / ES_PEAK.r, 1.6) * (1 + 0.1 * fbm(x * 0.02, z * 0.02));
  return h;
}

// ---------------------------------------------------------------- road network
export const ES_NODES = [];
export const ES_EDGES = [];
const NK = {};
const node = (k, x, z) => { NK[k] = { k, x, z }; ES_NODES.push(NK[k]); };
const edge = (a, b, hw = 6) => ES_EDGES.push([a, b, hw]);
export const TOWN_X = [-640, -588, -536, -484], TOWN_Z = [-470, -418, -366, -314];
export const BX = [-1420, -1320, -1220, -1120, -1020, -920, -820, -720];
export const BOULEVARD_Z = -650, BACK_Z = -555;
{
  // Villa Esmeralda: narrow old-town streets
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) node(`t${i}${j}`, TOWN_X[i], TOWN_Z[j]);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    if (i < 3) edge(`t${i}${j}`, `t${i + 1}${j}`, 5.5);
    if (j < 3) edge(`t${i}${j}`, `t${i}${j + 1}`, 5.5);
  }
  node('fo', -505, -538); edge('t30', 'fo', 5);                       // up to the fort
  // Costa Esmeralda: the beachfront boulevard and the back road, joined at every corner
  for (let i = 0; i < BX.length; i++) { node(`b${i}`, BX[i], BOULEVARD_Z); node(`c${i}`, BX[i], BACK_Z); edge(`b${i}`, `c${i}`, 6); }
  for (let i = 0; i + 1 < BX.length; i++) { edge(`b${i}`, `b${i + 1}`, 8); edge(`c${i}`, `c${i + 1}`, 6); }
  node('k1', -690, -525); edge('t00', 'k1', 7); edge('k1', 'c7', 7);
  // the coast road round the north of the island, past the airport and down the west side
  for (const [k, x, z] of [['a0', -1040, -205], ['a1', -1260, -205], ['a2', -1470, -225], ['w1', -1550, -340], ['w2', -1550, -470], ['w3', -1490, -580]]) node(k, x, z);
  // Puerto Real's grid sits on the coast road: in from the old town at its south-east corner, out to the airport in the west
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) node(`p${i}${j}`, CAP_X[i], CAP_Z[j]);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    if (i < 3) edge(`p${i}${j}`, `p${i + 1}${j}`, j === 3 ? 8 : 6.5);   // j = 3: the Malecón
    if (j < 3) edge(`p${i}${j}`, `p${i}${j + 1}`, 6.5);
  }
  // the road from the old town up to the capital, with a junction for the university's access road
  node('d2', -704.4, -160); node('un', -682, -160);
  edge('t03', 'd2', 7); edge('d2', 'p30', 7); edge('d2', 'un', 5.5);
  node('mk', -536, -294); edge('t23', 'mk', 5);                       // into the Plaza Las Palmas car park
  node('sw', -952, -320); edge('h2', 'sw', 5.5);                      // the stadium's west car park road
  edge('p01', 'a0', 7); edge('a0', 'a1', 7); edge('a1', 'a2', 7);
  edge('a2', 'w1', 6.5); edge('w1', 'w2', 6.5); edge('w2', 'w3', 6.5); edge('w3', 'b0', 6.5); edge('w3', 'c0', 6);
  // the hill road through the middle, with a spur to the golf club
  node('h1', -985, -440); node('h2', -990, -320); node('gc', -935, -452);
  edge('c4', 'h1', 6); edge('h1', 'h2', 6); edge('h2', 'a0', 6); edge('h1', 'gc', 5.5);
}
// pedestrian blocks (sidewalk rings): the town blocks, the resort plots and the blocks north of the boulevard
export const ES_BLOCKS = [];
export const TOWN_BLOCKS = [];
for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
  const b = { minX: TOWN_X[i] + 7, maxX: TOWN_X[i + 1] - 7, minZ: TOWN_Z[j] + 7, maxZ: TOWN_Z[j + 1] - 7, bi: i, bj: j };
  TOWN_BLOCKS.push(b); ES_BLOCKS.push(b);
}
// Puerto Real: 3 x 3 city blocks and the seafront promenade north of the Malecón
export const CAP_BLOCKS = [];
for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
  const b = { minX: CAP_X[i] + 8, maxX: CAP_X[i + 1] - 8, minZ: CAP_Z[j] + 8, maxZ: CAP_Z[j + 1] - 8, bi: i, bj: j };
  CAP_BLOCKS.push(b); ES_BLOCKS.push(b);
}
ES_BLOCKS.push({ minX: CAP_X[0] - 4, maxX: CAP_X[3] + 4, minZ: CAP_Z[3] + 9, maxZ: CAP_Z[3] + 17, promenade: true });
export const RESORT_PLOTS = [], NORTH_BLOCKS = [];
for (let i = 0; i + 1 < BX.length; i++) {
  const p = { minX: BX[i] + 9, maxX: BX[i + 1] - 9, minZ: -742, maxZ: BOULEVARD_Z - 9, i }; RESORT_PLOTS.push(p); ES_BLOCKS.push(p);
  const n = { minX: BX[i] + 7, maxX: BX[i + 1] - 7, minZ: BOULEVARD_Z + 9, maxZ: BACK_Z - 7, i }; NORTH_BLOCKS.push(n); ES_BLOCKS.push(n);
}
export function esOnBlock(x, z) { for (const b of ES_BLOCKS) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true; return false; }

// enterable shops: around the plaza in town, and the Galería Esmeralda on the boulevard
export const ES_FLOORS = [];
export const ES_SHOP_LOTS = [
  { key: 'es_cafe', x0: -579, x1: -563, z0: -440, z1: -429, front: '+z' }, { key: 'es_bakery', x0: -561, x1: -545, z0: -440, z1: -429, front: '+z' },
  { key: 'es_artisan', x0: -579, x1: -563, z0: -355, z1: -344, front: '-z' }, { key: 'es_pharmacy', x0: -561, x1: -545, z0: -355, z1: -344, front: '-z' },
  { key: 'es_market', x0: -527, x1: -511, z0: -440, z1: -429, front: '+z' }, { key: 'es_seafood', x0: -509, x1: -493, z0: -440, z1: -429, front: '+z' },
  { key: 'esr_boutique', x0: -1009, x1: -994, z0: -637, z1: -626, front: '-z' }, { key: 'esr_jewel', x0: -993, x1: -978, z0: -637, z1: -626, front: '-z' },
  { key: 'esr_swim', x0: -977, x1: -962, z0: -637, z1: -626, front: '-z' }, { key: 'esr_gelato', x0: -961, x1: -946, z0: -637, z1: -626, front: '-z' },
  { key: 'esr_deli', x0: -945, x1: -930, z0: -637, z1: -626, front: '-z' },
];

// ---------------------------------------------------------------- height grid (raw terrain + flattened zones + roads)
const CELL = 2.5;
const GW = Math.round((ES.maxX - ES.minX) / CELL) + 1, GH = Math.round((ES.maxZ - ES.minZ) / CELL) + 1;
const HG = new Float32Array(GW * GH);
const ROADW = new Float32Array(GW * GH);
const rectW = (r, m) => (x, z) => smooth(m, 0, Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ)));
const circW = (cx, cz, r, m) => (x, z) => smooth(r + m, r, Math.hypot(x - cx, z - cz));
const ZONES = [
  { w: rectW(ES_TOWN, 28), t: (x) => 0.9 + clamp((-472 - x) * 0.011, 0, 2) },
  { w: rectW(ES_HARBOR, 6), t: () => 0.7 },
  { w: circW(ES_FORT.x, ES_FORT.z, ES_FORT.r, 22), t: () => ES_FORT.y },
  { w: rectW(ES_AIRPORT, 35), t: () => ES_RUNWAY.y },
  { w: rectW(ES_RESORT, 30), t: () => 1.3 },
  { w: rectW(ES_BEACH, 14), t: (x, z) => 1.3 - 2.4 * clamp((ES_BEACH.maxZ - z) / 60, 0, 1.2) },
  { w: rectW(ES_GOLF, 30), t: (x, z) => 3 + fbm(x * 0.012, z * 0.012) * 2.5 },
  // Puerto Real: terraced from 2.6 m on the seafront to 5 m at the back; the margin fades out before the sea
  { w: (x, z) => rectW(ES_CAP, 30)(x, z) * smooth(-44, -58, z), t: (x, z) => 2.6 + clamp((CAP_Z[3] - z) * 0.014, 0, 2.6) },
  { w: circW(ES_TEL.top[0] - 5, ES_TEL.top[1] - 3, 19, 10), t: () => rawHeight(ES_TEL.top[0], ES_TEL.top[1]) - 1 },   // the summit: station + lookout
  { w: rectW(ES_STADIUM, 18), t: () => ES_STADIUM.y },
  { w: rectW(ES_MALL, 12), t: () => ES_MALL.y },
  { w: rectW(ES_UNI, 16), t: () => ES_UNI.y },
];
export const ES_PROFILES = [];
function gridH(x, z) {
  const fx = (x - ES.minX) / CELL, fz = (z - ES.minZ) / CELL;
  if (fx < 0 || fz < 0 || fx >= GW - 1 || fz >= GH - 1) return -9;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GW + i;
  return lerp(lerp(HG[k], HG[k + 1], u), lerp(HG[k + GW], HG[k + GW + 1], u), v);
}
{
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = ES.minX + i * CELL, z = ES.minZ + j * CELL;
    let h = rawHeight(x, z);
    for (const zn of ZONES) { const w = zn.w(x, z); if (w > 0) h = lerp(h, zn.t(x, z), w); }
    HG[j * GW + i] = h;
  }
  const bestD = new Float32Array(GW * GH).fill(1e9), roadH = new Float32Array(GW * GH), bestW = new Float32Array(GW * GH);
  const nodeH = {};
  for (const n of ES_NODES) {
    let s = 0, c = 0;
    for (let a = 0; a < 6.28; a += 1.05) { s += gridH(n.x + Math.cos(a) * 5, n.z + Math.sin(a) * 5); c++; }
    nodeH[n.k] = Math.max(0.5, (s / c + gridH(n.x, n.z)) / 2);
  }
  for (const [ka, kb, hw] of ES_EDGES) {
    const a = NK[ka], b = NK[kb];
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(len / 4));
    let hs = [];
    for (let i = 0; i <= n; i++) { const t = i / n; hs.push(Math.max(0.5, gridH(lerp(a.x, b.x, t), lerp(a.z, b.z, t)))); }
    for (let pass = 0; pass < 3; pass++) hs = hs.map((_, i) => { let s = 0, c = 0; for (let k = -4; k <= 4; k++) { s += hs[clamp(i + k, 0, n)]; c++; } return s / c; });
    const ca = nodeH[ka] - hs[0], cb = nodeH[kb] - hs[n];
    hs = hs.map((h, i) => h + lerp(ca, cb, i / n));
    ES_PROFILES.push({ a, b, hw, len, n, h: hs });
    for (let s = 0; s <= len; s += 2) {
      const t = s / len, px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      const fi = t * n, i0 = Math.floor(fi), ph = lerp(hs[i0], hs[Math.min(n, i0 + 1)], fi - i0);
      const R = hw + 10, ci = Math.round((px - ES.minX) / CELL), cj = Math.round((pz - ES.minZ) / CELL), rr = Math.ceil(R / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj;
        if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const d = Math.hypot(ES.minX + ii * CELL - px, ES.minZ + jj * CELL - pz);
        const k = jj * GW + ii;
        if (d < bestD[k]) { bestD[k] = d; roadH[k] = ph; bestW[k] = hw; }
      }
    }
  }
  for (let k = 0; k < HG.length; k++) {
    if (bestD[k] > 1e8) continue;
    const hw = bestW[k];
    const w = smooth(hw + 8.5, hw + 1.5, bestD[k]);
    if (w > 0) HG[k] = lerp(HG[k], roadH[k], w);
    ROADW[k] = smooth(hw + 1.5, hw - 0.5, bestD[k]);
  }
}
export function esIn(x, z) { return x >= ES.minX && x <= ES.maxX && z >= ES.minZ && z <= ES.maxZ; }
export function esHeight(x, z) { return gridH(x, z); }
export function esGround(x, z, y) {
  for (const f of ES_FLOORS) if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ && y > f.y - 2) return f.y;
  return gridH(x, z);
}
export function esArea(x, z) {
  if (inR(ES_HARBOR, x, z, 4) || (x > -440 && x < -395 && z > -405 && z < -340)) return 'Esmeralda Harbor';
  if (inR(ES_TOWN, x, z, 4)) return 'Villa Esmeralda';
  if (inR(ES_STADIUM, x, z, 4) || (x > -985 && x < -935 && Math.abs(z + 320) < 12)) return 'Estadio Esmeralda';
  if (inR(ES_MALL, x, z, 4)) return 'Plaza Las Palmas';
  if (inR(ES_UNI, x, z, 6)) return 'Universidad de Esmeralda';
  if (inR(ES_CAP, x, z, 6)) return 'Puerto Real';
  if (Math.hypot(x - ES_FORT.x, z - ES_FORT.z) < 46) return 'Fortaleza del Coral';
  if (inR(ES_AIRPORT, x, z, 10)) return Math.abs(z - ES_RUNWAY.z) < ES_RUNWAY.halfW + 4 && x > ES_RUNWAY.x0 && x < ES_RUNWAY.x1 ? 'Pista Esmeralda' : 'Aeropuerto Esmeralda';
  if (inR(ES_RESORT, x, z)) return 'Costa Esmeralda';
  const h = gridH(x, z);
  if (inR(ES_BEACH, x, z) && h > ES_LAND_MIN) return 'Playa Esmeralda';
  if (inR(ES_GOLF, x, z, 10)) return 'Esmeralda Golf Club';
  const dp = Math.hypot(x - ES_PEAK.x, z - ES_PEAK.z);
  if (h > ES_LAND_MIN) return dp < 85 ? 'Cerro Esmeralda' : dp < 265 ? 'Bosque Esmeralda' : 'Isla Esmeralda';
  return z < -780 && x > -1480 && x < -610 ? 'Bahía Esmeralda' : 'Esmeralda Sound';
}

// ---------------------------------------------------------------- spots the runtime fills with kiosks, people...
export const ES_SPOTS = {
  hotels: [],                     // {name, stars, x, z, price, spa}
  casino: null, golf: null, fort: null, church: null, gallery: null,
  ferryIsland: { kiosk: [-458, -396], arrive: [-470, -404, -Math.PI / 2], car: [-484, -426, 0], dock: [-385, -393, -Math.PI / 2] },
  ferryMain: { kiosk: [-205, -131], arrive: [-200, -128, Math.PI / 2], car: [-140, -110, 0], dock: [-272, -140, Math.PI / 2] },
  gate: [-1190, -157, Math.PI / 2], kiosk: [-1250, -191.5], arrive: [-1250, -194, 0], board: [-1268, -190.4],
  planes: [[-1380, -160, Math.PI / 2], [-1110, -160, -Math.PI / 2]], helis: [[-1330, -186, 0]],
  plaza: [-562, -392], houses: [],
};

// ---------------------------------------------------------------- meshes
const PASTELS = [0xf3d7a0, 0xf0b9a5, 0xa8d8c8, 0x9cc6e8, 0xe8b4d0, 0xf6f1e4, 0xd2e8a8, 0xf4c89c, 0xc6bde8, 0xf7e27e];
function colonialFacade(shutter) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#f6f3ec'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) { x.fillStyle = `rgba(80,60,40,${Math.random() * 0.05})`; x.fillRect(Math.random() * 128, Math.random() * 128, 3, 3); }
  x.fillStyle = '#e9e2d2'; x.fillRect(0, 0, 128, 7); x.fillRect(0, 118, 128, 10);         // cornice + plinth bands
  x.fillStyle = '#ffffff'; x.fillRect(40, 22, 48, 84);                                       // window surround
  x.fillStyle = '#26323a'; x.beginPath(); x.moveTo(45, 104); x.lineTo(45, 40); x.arc(64, 40, 19, Math.PI, 0); x.lineTo(83, 104); x.fill();   // arched window
  x.fillStyle = shutter; x.fillRect(24, 30, 15, 74); x.fillRect(89, 30, 15, 74);
  x.strokeStyle = 'rgba(0,0,0,0.25)'; for (let y = 34; y < 102; y += 5) { x.beginPath(); x.moveTo(24, y); x.lineTo(39, y); x.moveTo(89, y); x.lineTo(104, y); x.stroke(); }
  x.strokeStyle = '#1d1d1d'; x.lineWidth = 2; x.strokeRect(38, 92, 52, 14);                // iron balcony rail
  for (let k = 0; k < 8; k++) { x.beginPath(); x.moveTo(42 + k * 6.5, 92); x.lineTo(42 + k * 6.5, 106); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const RES_FAC = [
  { wall: '#f4f1ea', frame: '#ffffff', glass: '#2f5a74', glassTop: '#8cc4e0', glassBot: '#173246', winW: 0.78, winH: 0.62 },
  { wall: '#efe4cf', frame: '#d6c3a0', glass: '#2c4f5e', glassTop: '#9fd0d8', glassBot: '#16303a', winW: 0.62, winH: 0.6 },
  { wall: '#eaf2f3', frame: '#cfe3e6', glass: '#1f4a5a', glassTop: '#7fd3e0', glassBot: '#0f2730', winW: 0.9, winH: 0.72 },
  { wall: '#2a5560', frame: '#e6f2f2', glass: '#1d4a55', glassTop: '#8fe0e6', glassBot: '#0e2a30', winW: 1, winH: 1, curtain: true },
  { wall: '#284a6a', frame: '#dfe8f0', glass: '#1d3a5a', glassTop: '#9cc8ee', glassBot: '#0e1f33', winW: 1, winH: 1, curtain: true },
  { wall: '#5a4a2a', frame: '#e8c77a', glass: '#3a2c14', glassTop: '#e0b866', glassBot: '#1e160a', winW: 1, winH: 1, curtain: true },
];

export function buildEsmeralda(scene, M, H) {
  const { mesh, boxGeo, DECKS, MARINAS } = H;
  const R = seeded(5151);
  G.esMap = [];
  const mapRect = (col, x0, z0, w, d) => G.esMap.push([col, x0, z0, w, d]);

  // ---- terrain mesh with vertex colours
  {
    const STEP = 2;
    const nx = Math.floor((GW - 1) / STEP) + 1, nz = Math.floor((GH - 1) / STEP) + 1;
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
    const C = (h) => new THREE.Color(h);
    const SAND = C(0xeee2bc), GRASS = C(0x5f8a3e), JUNG = C(0x2a5b27), ROCK = C(0x6d675c), PAVE = C(0xc2ad8c), GOLF = C(0x6fb24a), SEA = C(0xbfae82), ROAD = C(0x4a4a4c), LAWN = C(0x79a84e);
    const tc = new THREE.Color();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const gi = Math.min(GW - 1, i * STEP), gj = Math.min(GH - 1, j * STEP), k = gj * GW + gi;
      const x = ES.minX + gi * CELL, z = ES.minZ + gj * CELL, h = HG[k];
      const v = j * nx + i;
      pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
      uv[v * 2] = x / 6; uv[v * 2 + 1] = z / 6;
      const slope = Math.hypot(gridH(x + 2, z) - gridH(x - 2, z), gridH(x, z + 2) - gridH(x, z - 2)) / 4;
      const shore = shoreOf(x, z), n = vnoise(x * 0.08, z * 0.08) * 0.05;
      const dp = Math.hypot(x - ES_PEAK.x, z - ES_PEAK.z);
      if (h < ES_LAND_MIN) tc.copy(SEA);
      else if (inR(ES_BEACH, x, z) || (h < 1.6 && shore < 28 && !inR(ES_TOWN, x, z) && !inR(ES_HARBOR, x, z))) tc.copy(SAND);
      else if (inR(ES_CAP, x, z, 2) || inR(ES_TOWN, x, z, 2) || inR(ES_HARBOR, x, z) || Math.hypot(x - ES_FORT.x, z - ES_FORT.z) < 20 || inR(ES_STADIUM, x, z, 2) || inR(ES_MALL, x, z, 2)) tc.copy(PAVE);
      else if (inR(ES_UNI, x, z, 2)) tc.copy(LAWN);
      else if (inR(ES_RESORT, x, z)) tc.copy(LAWN).lerp(SAND, z < -735 ? 0.6 : 0);
      else if (inR(ES_GOLF, x, z)) { tc.copy(GOLF); if ((Math.floor((x + z) / 12) & 1) === 0) tc.offsetHSL(0, 0, 0.03); }
      else if (inR(ES_AIRPORT, x, z)) tc.copy(GRASS).lerp(SAND, 0.15);
      else if (dp < ES_PEAK.r + 70) tc.copy(JUNG).lerp(ROCK, smooth(50, 72, h) * 0.6);
      else tc.copy(GRASS);
      if (slope > 0.5 && h > 0) tc.lerp(ROCK, smooth(0.5, 0.9, slope) * 0.7);
      tc.lerp(ROAD, ROADW[k] * 0.92);
      col[v * 3] = clamp(tc.r + n, 0, 1); col[v * 3 + 1] = clamp(tc.g + n, 0, 1); col[v * 3 + 2] = clamp(tc.b + n, 0, 1);
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (pos[a * 3 + 1] < -6 && pos[b * 3 + 1] < -6 && pos[c * 3 + 1] < -6 && pos[d * 3 + 1] < -6) continue;
      idx.push(a, c, b, b, c, d);
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    tg.setIndex(idx); tg.computeVertexNormals();
    const grain = TX.concrete('#f2f2f2'); grain.repeat.set(1, 1);
    const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 0.96 }));
    terrain.receiveShadow = true; terrain.userData.noBatch = true;
    scene.add(terrain);
  }

  // ---- road ribbons + centre lines
  {
    const rp = [], ru = [], ri = [], dp = [];
    for (const pr of ES_PROFILES) {
      const { a, b, hw, len, n, h } = pr;
      const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len, px = -dz, pz = dx;
      const steps = Math.max(2, Math.ceil(len / 3)), base = rp.length / 3;
      const hAt = (t) => { const fi = t * n, i0 = Math.floor(fi); return lerp(h[i0], h[Math.min(n, i0 + 1)], fi - i0); };
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), y = hAt(t) + 0.07;
        rp.push(x + px * hw, y, z + pz * hw, x - px * hw, y, z - pz * hw);
        ru.push(0, t * len / 8, (2 * hw) / 8, t * len / 8);
        if (s < steps) { const q = base + s * 2; ri.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
      if (hw < 6) continue;   // the old town's narrow lanes have no centre line
      for (let s = 10; s < len - 10; s += 6) {
        const t0 = s / len, t1 = (s + 3) / len;
        const x0 = lerp(a.x, b.x, t0), z0 = lerp(a.z, b.z, t0), x1 = lerp(a.x, b.x, t1), z1 = lerp(a.z, b.z, t1);
        const y0 = hAt(t0) + 0.1, y1 = hAt(t1) + 0.1, w = 0.09;
        dp.push(x0 + px * w, y0, z0 + pz * w, x0 - px * w, y0, z0 - pz * w, x1 + px * w, y1, z1 + pz * w,
          x0 - px * w, y0, z0 - pz * w, x1 - px * w, y1, z1 - pz * w, x1 + px * w, y1, z1 + pz * w);
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2));
    rg.setIndex(ri); rg.computeVertexNormals();
    const roads = new THREE.Mesh(rg, M.asphalt); roads.receiveShadow = true; roads.userData.noBatch = true; scene.add(roads);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, M.yellow); dm.userData.noBatch = true; scene.add(dm);
  }

  // ---- helpers
  const mat = (c, r = 0.85, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const sign = (title, sub, bg, fg, x, y, z, w, rot = 0) => {
    const t = TX.sign(title, sub, bg, fg);
    const sm = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45 });
    const m = mesh(new THREE.PlaneGeometry(w, w * 0.2), sm, x, y, z, scene, false); m.rotation.y = rot; return m;
  };
  const gMin = (x0, x1, z0, z1) => Math.min(gridH(x0, z0), gridH(x1, z0), gridH(x0, z1), gridH(x1, z1), gridH((x0 + x1) / 2, (z0 + z1) / 2));
  const gMax = (x0, x1, z0, z1) => Math.max(gridH(x0, z0), gridH(x1, z0), gridH(x0, z1), gridH(x1, z1), gridH((x0 + x1) / 2, (z0 + z1) / 2));
  const solid = (w, h, d, m, x, y0, z, col = true, tile = [4, 3.2]) => {
    const o = mesh(boxGeo(w, h, d, tile), m, x, y0 + h / 2, z, scene);
    if (col) G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y0, maxY: y0 + h });
    return o;
  };
  const vis = (w, h, d, m, x, y, z, cast = true) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, scene, cast);
  const flat = (m, x0, x1, z0, z1, y) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m); p.rotation.x = -Math.PI / 2; p.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); p.receiveShadow = true; scene.add(p); return p; };
  const hipRoof = (w, d, h, m, x, y, z) => { const r = mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.4, h, 4), m, x, y + h / 2, z, scene); r.rotation.y = Math.PI / 4; r.scale.set(w / Math.hypot(w, d) * 1.42, 1, d / Math.hypot(w, d) * 1.42); return r; };
  const gable = (w, h, len, m, x, y, z, alongX) => {
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }); g.translate(0, 0, -len / 2); if (alongX) g.rotateY(Math.PI / 2);
    return mesh(g, m, x, y, z, scene);
  };
  const wood = mat(0x7a5534), thatch = mat(0xb48c4e, 1), white = mat(0xf6f3ec, 0.8), tile = mat(0xb4532a), stone = new THREE.MeshStandardMaterial({ map: TX.concrete('#b9a88a'), roughness: 0.95 });
  const deck = (x0, x1, z0, z1) => {
    DECKS.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
    vis(x1 - x0, 0.3, z1 - z0, wood, (x0 + x1) / 2, 0.1, (z0 + z1) / 2);
    const along = z1 - z0 > x1 - x0;
    for (let t = 0; t <= (along ? z1 - z0 : x1 - x0); t += 5) for (const s of [0.3, (along ? x1 - x0 : z1 - z0) - 0.3]) {
      vis(0.28, 4, 0.28, wood, along ? x0 + s : x0 + t, -1.8, along ? z0 + t : z0 + s, false);
    }
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: -3, maxY: 0.2, pier: true });
    mapRect('#8a6a44', x0, z0, x1 - x0, z1 - z0);
  };
  const palms = [], trees = [], umbrellas = [], lamps = [];
  const palm = (x, z, s = 1) => { const y = gridH(x, z); palms.push({ x, y: y - 0.1, z, rot: R() * 6, scale: (0.85 + R() * 0.4) * s }); G.static.add({ minX: x - 0.3, maxX: x + 0.3, minZ: z - 0.3, maxZ: z + 0.3, minY: y - 1, maxY: y + 6, prop: true }); };
  const glass = mat(0x5f8fa6, 0.12, 0.6), dark = mat(0x2a2c30, 0.6, 0.3), gold = mat(0xd9b45a, 0.3, 0.8), green = mat(0x2f6b2c, 1), pool = new THREE.MeshStandardMaterial({ color: 0x35c3e0, roughness: 0.05, metalness: 0.15, emissive: 0x0b5566, emissiveIntensity: 0.35 });
  const paver = new THREE.MeshStandardMaterial({ map: TX.concrete('#e8e0d0'), roughness: 0.85 }); paver.map.repeat.set(6, 6);
  const resMats = RES_FAC.map((st) => { const f = TX.facade(st); return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, metalness: st.curtain ? 0.45 : 0.15 }); });

  // =================================================================== Villa Esmeralda
  const shutters = ['#2e6b4f', '#2c5c8a', '#7a3b2a', '#3d7f86'].map(colonialFacade);
  const houseMats = PASTELS.map((c, i) => new THREE.MeshStandardMaterial({ map: shutters[i % shutters.length], color: c, roughness: 0.9 }));
  const lotHit = (x0, x1, z0, z1) => ES_SHOP_LOTS.some((l) => x0 < l.x1 + 0.5 && x1 > l.x0 - 0.5 && z0 < l.z1 + 0.5 && z1 > l.z0 - 0.5);
  const house = (x0, x1, z0, z1, floors) => {
    if (lotHit(x0, x1, z0, z1)) { R(); R(); return; }
    const base = gMin(x0, x1, z0, z1) - 0.4, top = gMax(x0, x1, z0, z1) + floors * 3.2;
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = top - base;
    const m = houseMats[Math.floor(R() * houseMats.length)];
    mesh(boxGeo(w, h, d, [4, 3.2]), [m, m, tile, tile, m, m], cx, base + h / 2, cz, scene);
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: base, maxY: top });
    if (R() < 0.6) hipRoof(w, d, 2.2, tile, cx, top, cz);
    else { vis(w + 0.5, 0.5, d + 0.5, white, cx, top + 0.25, cz); vis(w + 0.5, 0.7, 0.3, white, cx, top + 0.7, z0 - 0.1); vis(w + 0.5, 0.7, 0.3, white, cx, top + 0.7, z1 + 0.1); }
    mapRect('#d1ab8e', x0, z0, w, d);
    ES_SPOTS.houses.push([cx, cz, top]);
  };
  for (const b of TOWN_BLOCKS) {
    if (b.bi === 1 && b.bj === 1) continue;     // the plaza
    if (b.bi === 0 && b.bj === 1) continue;     // the church
    if (b.bi === 2 && b.bj === 1) continue;     // the town hall
    const i0 = b.minX + 4, i1 = b.maxX - 4, j0 = b.minZ + 4, j1 = b.maxZ - 4;
    for (const zSide of [0, 1]) {
      let x = i0;
      while (x < i1 - 5) { const w = Math.min(i1 - x, 7 + R() * 4); house(x, x + w, zSide ? j1 - 10 : j0, zSide ? j1 : j0 + 10, 2 + Math.floor(R() * 2)); x += w; }
    }
    for (const xSide of [0, 1]) {
      let z = j0 + 10;
      while (z < j1 - 14) { const d = Math.min(j1 - 10 - z, 7 + R() * 4); house(xSide ? i1 - 9 : i0, xSide ? i1 : i0 + 9, z, z + d, 2 + Math.floor(R() * 2)); z += d; }
    }
  }
  // the plaza: fountain, bandstand, benches, trees
  {
    const [px, pz] = ES_SPOTS.plaza, y = gridH(px, pz);
    const basin = mesh(new THREE.CylinderGeometry(4.2, 4.4, 0.8, 28), stone, px, y + 0.4, pz, scene);
    const water = new THREE.Mesh(new THREE.CircleGeometry(3.9, 28), mat(0x4fb7cf, 0.05, 0.2)); water.rotation.x = -Math.PI / 2; water.position.set(px, y + 0.7, pz); water.userData.noBatch = true; scene.add(water);
    mesh(new THREE.CylinderGeometry(0.5, 0.7, 2.6, 12), stone, px, y + 1.6, pz, scene);
    mesh(new THREE.CylinderGeometry(1.4, 0.3, 0.5, 16), stone, px, y + 2.9, pz, scene);
    G.static.add({ minX: px - 4.2, maxX: px + 4.2, minZ: pz - 4.2, maxZ: pz + 4.2, minY: y - 1, maxY: y + 0.8 });
    void basin;
    // bandstand (kiosco) in the corner of the plaza
    const bx = px - 11, bz = pz + 11;
    mesh(new THREE.CylinderGeometry(4, 4.2, 0.9, 8), stone, bx, y + 0.45, bz, scene);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; vis(0.25, 3.2, 0.25, white, bx + Math.cos(a) * 3.6, y + 2.5, bz + Math.sin(a) * 3.6); }
    const cap = mesh(new THREE.ConeGeometry(4.8, 2.2, 8), mat(0x3d7f62), bx, y + 5.2, bz, scene); void cap;
    G.static.add({ minX: bx - 3.9, maxX: bx + 3.9, minZ: bz - 3.9, maxZ: bz + 3.9, minY: y - 1, maxY: y + 0.9 });
    for (const [ox, oz] of [[-13, -13], [13, -13], [13, 13], [-4, -14], [14, 2], [-14, -3]]) { const x = px + ox, z = pz + oz; trees.push({ x, y: gridH(x, z) - 0.05, z, rot: R() * 6, scale: 1 + R() * 0.3 }); G.static.add({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, minY: y, maxY: y + 6, prop: true }); }
    mapRect('#b9a58a', px - 19, pz - 19, 38, 38); mapRect('#7fb0c0', px - 4, pz - 4, 8, 8);
    ES_SPOTS.plazaBenches = [[px - 7, pz], [px + 7, pz], [px, pz - 7], [px, pz + 7]];
  }
  // Iglesia de Santa María del Mar: nave, bell tower, facing the plaza across the street
  {
    const x0 = -628, x1 = -602, z0 = -399, z1 = -385, y = gMin(x0, x1, z0, z1) - 0.3, Hn = 11;
    const cm = mat(0xf7f2e6, 0.9);
    solid(x1 - x0, Hn, z1 - z0, cm, (x0 + x1) / 2, y, (z0 + z1) / 2);
    gable(z1 - z0 + 1, 5, x1 - x0 + 1, tile, (x0 + x1) / 2, y + Hn, (z0 + z1) / 2, true);
    const fs = new THREE.Shape(); fs.moveTo(-8, 0); fs.lineTo(8, 0); fs.lineTo(8, 13); fs.quadraticCurveTo(4, 13, 0, 17.5); fs.quadraticCurveTo(-4, 13, -8, 13); fs.lineTo(-8, 0);   // curved baroque gable
    const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.8, bevelEnabled: false }); fg.rotateY(Math.PI / 2);
    mesh(fg, cm, x1, y, (z0 + z1) / 2, scene);
    vis(0.2, 4.4, 3, mat(0x4a2e1c, 0.7), x1 + 0.9, y + 2.2, (z0 + z1) / 2);                       // door
    const rose = new THREE.Mesh(new THREE.CircleGeometry(1.4, 20), mat(0x3a5a8a, 0.2, 0.4)); rose.position.set(x1 + 0.85, y + 9, (z0 + z1) / 2); rose.rotation.y = Math.PI / 2; scene.add(rose);
    sign('SANTA MARÍA DEL MAR', 'IGLESIA  •  1712', '#efe6d0', '#5a3a1e', x1 + 0.9, y + 6.4, (z0 + z1) / 2, 7, Math.PI / 2);
    const tx = -602.8, tz = -403.3, th = 22;
    solid(6.5, th, 6.5, cm, tx, y, tz);
    for (const [ox, oz, r] of [[3.3, 0, Math.PI / 2], [-3.3, 0, -Math.PI / 2], [0, 3.3, 0], [0, -3.3, Math.PI]]) { const o = vis(0.1, 3, 1.8, dark, tx + ox, y + th - 3, tz + oz, false); o.rotation.y = r + Math.PI / 2; }
    const pyr = mesh(new THREE.ConeGeometry(4.8, 6, 4), tile, tx, y + th + 3, tz, scene); pyr.rotation.y = Math.PI / 4;
    vis(0.2, 2, 0.2, gold, tx, y + th + 7, tz, false); vis(1.2, 0.2, 0.2, gold, tx, y + th + 7.4, tz, false);
    mapRect('#e8dccb', x0, z0, x1 - x0, z1 - z0); mapRect('#e8dccb', tx - 3.25, tz - 3.25, 6.5, 6.5);
    ES_SPOTS.church = [x1 + 3, (z0 + z1) / 2];
    for (const [x, z] of [[-620, -405], [-612, -379], [-626, -379]]) { trees.push({ x, y: gridH(x, z) - 0.05, z, rot: R() * 6, scale: 0.9 + R() * 0.3 }); G.static.add({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, minY: y, maxY: y + 6, prop: true }); }
  }
  // Ayuntamiento (town hall) with a clock tower, on the east side of the plaza
  {
    const x0 = -526, x1 = -504, z0 = -404, z1 = -380, y = gMin(x0, x1, z0, z1) - 0.3, Hh = 8.6;
    const ym = new THREE.MeshStandardMaterial({ map: shutters[1], color: 0xf3d58c, roughness: 0.9 });
    mesh(boxGeo(x1 - x0, Hh, z1 - z0, [4, 3.2]), [ym, ym, tile, tile, ym, ym], (x0 + x1) / 2, y + Hh / 2, (z0 + z1) / 2, scene);
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y, maxY: y + Hh });
    hipRoof(x1 - x0, z1 - z0, 3, tile, (x0 + x1) / 2, y + Hh, (z0 + z1) / 2);
    const cx = x0 + 3, cz = (z0 + z1) / 2;
    solid(5, 7, 5, white, cx, y + Hh, cz, false);
    const face = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24), mat(0xfaf6ea, 0.6)); face.position.set(cx - 2.55, y + Hh + 4.2, cz); face.rotation.y = -Math.PI / 2; scene.add(face);
    vis(0.08, 1.3, 0.12, dark, cx - 2.6, y + Hh + 4.5, cz, false); vis(0.08, 0.12, 1.0, dark, cx - 2.6, y + Hh + 4.2, cz + 0.4, false);
    const cap = mesh(new THREE.ConeGeometry(3.6, 3, 4), tile, cx, y + Hh + 8.5, cz, scene); cap.rotation.y = Math.PI / 4;
    sign('AYUNTAMIENTO', 'VILLA ESMERALDA  •  1803', '#3d5a3a', '#f6e8bf', x0 - 0.05, y + 4.2, cz, 8, -Math.PI / 2);
    vis(0.2, 3.4, 2.6, mat(0x4a2e1c, 0.7), x0 - 0.1, y + 1.7, cz, false);
    mapRect('#d9b86a', x0, z0, x1 - x0, z1 - z0);
  }
  sign('VILLA ESMERALDA', 'BIENVENIDOS  •  HISTORIC TOWN', '#2f5a46', '#f6e8bf', -478, gridH(-478, -321) + 4.6, -321.5, 10, Math.PI);

  // ---- Esmeralda Harbor: quay wall, ferry terminal, ferry pier, marina, a tavern
  {
    for (let z = ES_HARBOR.minZ; z < ES_HARBOR.maxZ; z += 8) vis(1.4, 3.2, 8, stone, ES_HARBOR.maxX + 0.7, -1.1, z + 4);
    const y = gridH(-459, -405);
    const term = new THREE.MeshStandardMaterial({ map: shutters[3], color: 0xa8d8c8, roughness: 0.9 });
    mesh(boxGeo(18, 5.2, 10, [4, 3.2]), [term, term, tile, tile, term, term], -459, y + 2.6 - 0.2, -405, scene);
    G.static.add({ minX: -468, maxX: -450, minZ: -410, maxZ: -400, minY: y - 0.2, maxY: y + 5 });
    hipRoof(18, 10, 2.4, tile, -459, y + 5, -405);
    sign('TERMINAL DE FERRIS', 'FERRY  •  WESTGATE BEACH  •  VERANO', '#0d3b66', '#ffffff', -459, y + 3.4, -399.9, 10, 0);
    deck(-440, -402, -398, -388);
    sign('FERRY', 'VILLA ESMERALDA ⇄ VERANO', '#0d3b66', '#ffffff', -404, 2.6, -387.8, 5, 0);
    vis(0.2, 2.2, 0.2, dark, -404, 1.3, -387.6, false);
    // marina + fishing boats' pier
    deck(-440, -404, -352, -348);
    for (const x of [-430, -418]) deck(x - 1, x + 1, -364, -352);
    const ty = gridH(-464, -462);
    const tav = new THREE.MeshStandardMaterial({ map: shutters[2], color: 0xf0b9a5, roughness: 0.9 });
    mesh(boxGeo(12, 4.4, 8, [4, 3.2]), [tav, tav, tile, tile, tav, tav], -464, ty + 2.0, -466, scene);
    G.static.add({ minX: -470, maxX: -458, minZ: -470, maxZ: -462, minY: ty - 0.2, maxY: ty + 4.2 });
    hipRoof(12, 8, 2, tile, -464, ty + 4.2, -466);
    sign('TABERNA DEL PUERTO', 'RON  •  MARISCOS  •  MÚSICA', '#5a2a1a', '#ffe1a8', -464, ty + 3.2, -461.9, 7, 0);
    if (MARINAS) {
      MARINAS.push({ key: 'esmeralda', name: 'Marina Esmeralda', kind: 'boats', kiosk: [-446, -356], spots: [[-424, -344, -Math.PI / 2], [-412, -344, -Math.PI / 2], [-424, -370, -Math.PI / 2]] });
      MARINAS.push({ key: 'esm_taberna', name: 'Taberna del Puerto', kind: 'bar', kiosk: [-464, -459.5] });
    }
    mapRect('#9cc3b6', -468, -410, 18, 10); mapRect('#d1ab8e', -470, -470, 12, 8);
    for (let z = -470; z < -320; z += 14) palm(-474, z + R() * 4, 0.9);
  }
  // ---- the mainland end of the ferry, on Westgate Beach
  {
    deck(-258, -214, -145, -135);
    solid(6, 3.2, 6, mat(0xa8d8c8), -201, 0, -137, true);
    hipRoof(6, 6, 1.8, tile, -201, 3.2, -137);
    sign('FERRY TO ISLA ESMERALDA', 'TICKETS  •  DEPARTURES EVERY 2½ MIN', '#0d3b66', '#ffffff', -204.05, 2.2, -137, 6, -Math.PI / 2);
  }

  // ---- Fortaleza del Coral: a square sea fort with diamond bastions on its hill
  {
    const { x, z, y } = ES_FORT, hs = 16, H = 6, t = 2.4;
    const seg = (x0, z0, x1, z1) => { const w = Math.max(t, x1 - x0), d = Math.max(t, z1 - z0); solid(w, H, d, stone, (x0 + x1) / 2, y - 0.6, (z0 + z1) / 2, true, [4, 4]); };
    seg(x - hs, z - hs, x + hs, z - hs + t); seg(x - hs, z - hs, x - hs + t, z + hs); seg(x + hs - t, z - hs, x + hs, z + hs);
    seg(x - hs, z + hs - t, x - 3.5, z + hs); seg(x + 3.5, z + hs - t, x + hs, z + hs);   // gate in the town-facing wall
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const bxx = x + sx * hs, bzz = z + sz * hs;
      const b = mesh(boxGeo(8, H + 0.6, 8, [4, 4]), stone, bxx, y - 0.6 + (H + 0.6) / 2, bzz, scene); b.rotation.y = Math.PI / 4;
      G.static.add({ minX: bxx - 4.5, maxX: bxx + 4.5, minZ: bzz - 4.5, maxZ: bzz + 4.5, minY: y - 0.6, maxY: y + H });
      const bt = mesh(new THREE.CylinderGeometry(1.4, 1.6, 2.6, 10), stone, bxx + sx * 3, y + H + 1, bzz + sz * 3, scene); void bt;   // sentry box
      const cn = mesh(new THREE.CylinderGeometry(0.3, 0.38, 3, 10), dark, bxx - sx * 1, y + H + 0.6, bzz + sz * 1, scene); cn.rotation.z = Math.PI / 2; cn.rotation.y = Math.atan2(sz, -sx);
    }
    for (let k = -2; k <= 2; k++) { const cn = mesh(new THREE.CylinderGeometry(0.28, 0.36, 2.8, 10), dark, x + k * 5, y + H + 0.5, z - hs - 0.6, scene); cn.rotation.x = Math.PI / 2; }
    vis(0.25, 12, 0.25, white, x, y + 6, z, false);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2), new THREE.MeshStandardMaterial({ color: 0x2a8a5a, side: THREE.DoubleSide })); flag.position.set(x + 1.7, y + 11, z); flag.userData.noBatch = true; scene.add(flag); G.esFlag = flag;
    sign('FORTALEZA DEL CORAL', 'MUSEO  •  1694', '#3a3024', '#f2dfb0', x, y + H - 1.2, z + hs + 0.05, 8, 0);
    mapRect('#9c8f78', x - hs, z - hs, hs * 2, hs * 2);
    ES_SPOTS.fort = [x, z + hs - 6];
  }

  // =================================================================== Costa Esmeralda
  const canopy = (cx, y, name, sub, bg, fg) => {
    for (const sx of [-6, 6]) for (const z of [-665, -671]) solid(0.35, 4.6, 0.35, white, cx + sx, y, z);
    vis(15, 0.5, 10, white, cx, y + 4.85, -668);
    sign(name, sub, bg, fg, cx, y + 5.7, -662.9, 12, 0);
  };
  const poolDeck = (x0, x1, z0, z1, y, kidney) => {
    const pd = flat(paver, x0, x1, z0, z1, y + 0.04); void pd;
    const pw = (x1 - x0) * 0.55, pdp = (z1 - z0) * 0.45, pcx = (x0 + x1) / 2 - (kidney ? 6 : 0), pcz = (z0 + z1) / 2;
    flat(pool, pcx - pw / 2, pcx + pw / 2, pcz - pdp / 2, pcz + pdp / 2, y + 0.07);
    if (kidney) { const c = new THREE.Mesh(new THREE.CircleGeometry(pdp * 0.7, 24), pool); c.rotation.x = -Math.PI / 2; c.position.set(pcx + pw / 2 + 2, y + 0.075, pcz); scene.add(c); }
    for (let x = x0 + 3; x < x1 - 3; x += 3.2) for (const z of [z0 + 2.2, z1 - 2.2]) {
      if (R() < 0.3) continue;
      const l = vis(0.9, 0.35, 2, white, x, y + 0.3, z, false); l.rotation.x = z < pcz ? 0.12 : -0.12;
    }
    for (let x = x0 + 5; x < x1 - 3; x += 9) { umbrellas.push({ x, y, z: z0 + 4.5, rot: R() * 6 }); umbrellas.push({ x: x + 4, y, z: z1 - 4.5, rot: R() * 6 }); }
    for (const x of [x0 + 1.5, x1 - 1.5]) for (let z = z0 + 2; z < z1; z += 7) palm(x, z);
    mapRect('#e8e0d0', x0, z0, x1 - x0, z1 - z0); mapRect('#35c3e0', pcx - pw / 2, pcz - pdp / 2, pw, pdp);
  };
  const hotelSpot = (name, stars, cx, price, extra = {}) => ES_SPOTS.hotels.push({ name, stars, x: cx, z: -668, price, ...extra });
  const balconies = (cx, zFront, zBack, w, y0, y1, step = 3.2) => {
    const railM = glass;
    for (let y = y0; y < y1 - 1; y += step) for (const [z, s] of [[zFront, 1], [zBack, -1]]) {
      vis(w + 1, 0.22, 1.8, white, cx, y, z + s * 0.9, false);
      vis(w + 1, 0.9, 0.06, railM, cx, y + 0.55, z + s * 1.78, false);
    }
  };
  const tower = (w, h, d, m, cx, y, cz, roofM = white) => {
    mesh(boxGeo(w, h, d, [7, 6.4]), [m, m, roofM, roofM, m, m], cx, y + h / 2, cz, scene);
    G.static.add({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: y, maxY: y + h });
    mapRect('#c7c3bb', cx - w / 2, cz - d / 2, w, d);
  };
  const by = 1.3;
  for (const p of RESORT_PLOTS) {
    const cx = (p.minX + p.maxX) / 2, x0 = p.minX, x1 = p.maxX;
    for (const x of [x0 + 0.6, x1 - 0.6]) vis(0.8, 1.2, 70, green, x, by + 0.6, -700, false);   // hedges between the resorts
    switch (p.i) {
      case 0: {   // Laguna Azul Villas: thatched lobby, garden villas and overwater bungalows
        const ly = by;
        for (const [sx, sz] of [[-8, -6], [8, -6], [-8, 6], [8, 6]]) solid(0.6, 6, 0.6, wood, cx + sx, ly, -680 + sz);
        const roof = mesh(new THREE.ConeGeometry(14, 7, 4), thatch, cx, ly + 9.5, -680, scene); roof.rotation.y = Math.PI / 4;
        G.static.add({ minX: cx - 9, maxX: cx + 9, minZ: -688, maxZ: -672, minY: ly + 5.8, maxY: ly + 12 });
        const spots = [];
        for (let k = 0; k < 26 && spots.length < 9; k++) {
          const vx = x0 + 8 + R() * (x1 - x0 - 16), vz = -738 + R() * 40;
          if (Math.abs(vx - cx) < 12 && vz > -700) continue;
          if (spots.some(([a, b]) => Math.hypot(a - vx, b - vz) < 12)) continue;
          spots.push([vx, vz]);
          solid(6, 3.4, 5, white, vx, by - 0.2, vz);
          const r = mesh(new THREE.ConeGeometry(5.2, 3, 4), thatch, vx, by + 4.6, vz, scene); r.rotation.y = Math.PI / 4;
          const pl = flat(pool, vx - 2, vx + 2, vz - 5.5, vz - 3, by + 0.06); void pl;
        }
        // the overwater villas: a jetty from the waterline, a cross walk, bungalows either side
        deck(cx - 1.6, cx + 1.6, -836, -786);
        deck(cx - 44, cx + 44, -836, -832);
        for (const s of [-1, 1]) for (const ox of [-36, -22, 22, 36]) {
          const bz = s < 0 ? -841 : -827, bxx = cx + ox;
          deck(bxx - 4.5, bxx + 4.5, bz - 4.5, bz + 4.5);
          solid(6.5, 3.2, 5.5, white, bxx, 0.25, bz + s * 0.4, true);
          const r = mesh(new THREE.ConeGeometry(5.6, 3.4, 4), thatch, bxx, 0.25 + 3.2 + 1.7, bz + s * 0.4, scene); r.rotation.y = Math.PI / 4;
          vis(3, 0.08, 2, pool, bxx, 0.42, bz - s * 3.2, false);
        }
        canopy(cx, by, 'LAGUNA AZUL VILLAS', 'OVERWATER VILLAS  •  ★★★★★', '#0b5d6b', '#f3f0de');
        hotelSpot('Laguna Azul Villas', 5, cx, 1800, { spa: true, overwater: [cx, -834] });
        break;
      }
      case 1: {   // Sol y Arena Resort & Spa: a terraced pyramid stepping down to the beach
        const m = resMats[1];
        for (let k = 0; k < 5; k++) {
          const w = 70 - 5 * k, d = 36 - 6 * k, zf = -673, zb = zf - d, y0 = by + k * 6.4;
          mesh(boxGeo(w, 6.4, d, [7, 6.4]), [m, m, white, white, m, m], cx, y0 + 3.2, zf - d / 2, scene);
          G.static.add({ minX: cx - w / 2, maxX: cx + w / 2, minZ: zb, maxZ: zf, minY: y0, maxY: y0 + 6.4 });
          if (k < 4) { vis(w - 2, 0.8, 1.2, green, cx, y0 + 6.8, zb + 2.2, false); vis(w, 1.0, 0.1, glass, cx, y0 + 6.9, zb + 0.05, false); }
        }
        mapRect('#c7c3bb', cx - 35, -709, 70, 36);
        poolDeck(x0 + 4, x1 - 4, -740, -713, by, true);
        canopy(cx, by, 'SOL Y ARENA', 'RESORT & SPA  •  ★★★★★', '#c2632a', '#fff3dc');
        hotelSpot('Sol y Arena Resort & Spa', 5, cx, 950, { spa: true });
        break;
      }
      case 2: {   // Hotel Atalaya: twin towers joined by a sky bridge
        const m = resMats[4];
        tower(22, 80, 22, m, cx - 19, by, -689); tower(22, 73.6, 22, m, cx + 19, by, -689);
        vis(16, 5, 7, glass, cx, by + 62.5, -689); vis(16, 0.5, 7.4, white, cx, by + 60, -689); vis(16, 0.5, 7.4, white, cx, by + 65, -689);
        G.static.add({ minX: cx - 8, maxX: cx + 8, minZ: -692.5, maxZ: -685.5, minY: by + 60, maxY: by + 65 });
        for (const [ox, h] of [[-19, 80], [19, 73.6]]) { vis(23, 2.4, 23, white, cx + ox, by + h + 1.2, -689); vis(1, 8, 1, white, cx + ox, by + h + 6.4, -689, false); }
        poolDeck(x0 + 4, x1 - 4, -740, -704, by, false);
        canopy(cx, by, 'HOTEL ATALAYA', 'TWIN TOWERS  •  ★★★★★', '#1d3a5a', '#e8eef6');
        hotelSpot('Hotel Atalaya', 5, cx, 1100);
        break;
      }
      case 3: {   // Torre Vela: a 120 m sail-shaped tower on a podium, the island's landmark
        const pm = resMats[0], sm = resMats[3];
        tower(64, 8, 32, pm, cx, by, -690);
        const Ht = 120, n = 18, slice = (Ht - 8) / n;
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, d = 30 * (1 - Math.pow(t, 1.8)) + 4, y0 = by + 8 + k * slice;
          const zb = -703, zc = zb + d / 2;
          mesh(boxGeo(24, slice, d, [7, 6.4]), [sm, sm, white, white, sm, sm], cx, y0 + slice / 2, zc, scene);
          G.static.add({ minX: cx - 12, maxX: cx + 12, minZ: zb, maxZ: zb + d, minY: y0, maxY: y0 + slice });
          vis(24.6, 0.3, d + 0.6, white, cx, y0 + slice, zc, false);
        }
        vis(1.2, 34, 1.2, white, cx, by + Ht + 17, -701.5);
        const beacon = mesh(new THREE.SphereGeometry(0.8, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff3a2a, emissive: 0xff2a1a, emissiveIntensity: 2 }), cx, by + Ht + 34.5, -701.5, scene, false); beacon.userData.noBatch = true; G.esBeacon = beacon;
        poolDeck(x0 + 4, x1 - 4, -740, -710, by, true);
        canopy(cx, by, 'TORRE VELA', 'HOTEL & SKY LOUNGE  •  ★★★★★', '#0f2d4a', '#f2e6c4');
        sign('TORRE VELA', '', '#0f2d4a', '#f2e6c4', cx, by + 112, -702.9 + 4.2 + 0.1, 14, 0);
        hotelSpot('Torre Vela', 5, cx, 2400, { skyLounge: true });
        ES_SPOTS.torre = [cx, -690];
        break;
      }
      case 4: {   // Mar de Jade: a curved slab wrapped around its pools
        const m = resMats[2], Rr = 40, cz0 = -740;
        for (let k = 0; k < 7; k++) {
          const th = -0.84 + k * 0.28, sx = cx + Rr * Math.sin(th), sz = cz0 + Rr * Math.cos(th);
          const h = 28.8 + 16 * Math.cos(th * 1.6);
          const g = new THREE.Group(); g.position.set(sx, 0, sz); g.rotation.y = th; scene.add(g);
          mesh(boxGeo(12.4, h, 14, [7, 6.4]), [m, m, white, white, m, m], 0, by + h / 2, 0, g);
          for (let y = by + 4; y < by + h - 2; y += 3.2) { const bl = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.22, 1.6), white); bl.position.set(0, y, -7.7); bl.castShadow = true; g.add(bl); }
          for (let i = -5; i <= 5; i += 2.5) for (let j = -6; j <= 6; j += 2.5) {
            const wx = sx + Math.cos(th) * i + Math.sin(th) * j, wz = sz - Math.sin(th) * i + Math.cos(th) * j;
            G.static.add({ minX: wx - 1.25, maxX: wx + 1.25, minZ: wz - 1.25, maxZ: wz + 1.25, minY: by, maxY: by + h });
          }
          mapRect('#c7c3bb', sx - 6.5, sz - 7, 13, 14);
        }
        poolDeck(cx - 22, cx + 22, -740, -716, by, true);
        canopy(cx, by, 'MAR DE JADE', 'RESORT  •  ★★★★', '#1f6b5a', '#eafff6');
        hotelSpot('Mar de Jade Resort', 4, cx, 620);
        break;
      }
      case 5: {   // Hotel Coral Azul: an 18-storey slab with full-width balconies
        const m = resMats[0];
        tower(70, 57.6, 16, m, cx, by, -686);
        balconies(cx, -678, -694, 70, by + 4.8, by + 57.6);
        vis(72, 3, 18, white, cx, by + 59.1, -686);
        sign('CORAL AZUL', '', '#1d5fa8', '#ffffff', cx, by + 59.1, -676.9, 16, 0);
        poolDeck(x0 + 4, x1 - 4, -740, -700, by, false);
        canopy(cx, by, 'HOTEL CORAL AZUL', 'BEACH RESORT  •  ★★★★', '#1d5fa8', '#ffffff');
        hotelSpot('Hotel Coral Azul', 4, cx, 540);
        break;
      }
      case 6: {   // Gran Hotel Esmeralda (1928): the grande dame by the old town
        const gm = new THREE.MeshStandardMaterial({ map: shutters[0], color: 0xf6e6c4, roughness: 0.9 });
        const y = by, w = 50, Hm = 17.6;
        mesh(boxGeo(w, Hm, 16, [4, 3.2]), [gm, gm, tile, tile, gm, gm], cx, y + Hm / 2, -686, scene);
        G.static.add({ minX: cx - w / 2, maxX: cx + w / 2, minZ: -694, maxZ: -678, minY: y, maxY: y + Hm });
        hipRoof(w, 16, 4, tile, cx, y + Hm, -686);
        for (const s of [-1, 1]) {
          const px = cx + s * 30;
          mesh(boxGeo(11, 24, 22, [4, 3.2]), [gm, gm, tile, tile, gm, gm], px, y + 12, -686, scene);
          G.static.add({ minX: px - 5.5, maxX: px + 5.5, minZ: -697, maxZ: -675, minY: y, maxY: y + 24 });
          const dome = mesh(new THREE.SphereGeometry(5, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x3d7f62, 0.6, 0.2), px, y + 24, -686, scene); dome.scale.y = 1.2;
          vis(0.3, 4, 0.3, gold, px, y + 31, -686, false);
          mapRect('#e8d9b8', px - 5.5, -697, 11, 22);
        }
        for (let x = cx - 24; x <= cx + 24; x += 4) solid(0.6, 4.4, 0.6, white, x, y, -676.6);   // arcade along the front
        vis(50, 0.6, 3.4, white, cx, y + 4.7, -676.6);
        mapRect('#e8d9b8', cx - 25, -694, 50, 16);
        poolDeck(x0 + 4, x1 - 4, -740, -704, by, false);
        canopy(cx, by, 'GRAN HOTEL ESMERALDA', 'EST. 1928  •  ★★★★★', '#2f5a46', '#f6e8bf');
        hotelSpot('Gran Hotel Esmeralda', 5, cx, 780, { spa: true });
        break;
      }
    }
  }
  // ---- the blocks north of the boulevard
  for (const b of NORTH_BLOCKS) {
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, y = by;
    switch (b.i) {
      case 0: {
        for (const ox of [-20, 20]) { tower(24, 32, 20, resMats[1], cx + ox, y, cz + 4); balconies(cx + ox, cz + 14, cz - 6, 24, y + 4.8, y + 32); }
        sign('RESIDENCIAS PUNTA OESTE', 'LUXURY CONDOS  •  FOR SALE', '#2c3e50', '#e8d9a8', cx, y + 3, b.minZ + 0.2 + 3, 10, Math.PI);
        break;
      }
      case 1: {
        tower(56, 38.4, 18, resMats[0], cx, y, cz + 8);
        balconies(cx, cz - 1, cz + 17, 56, y + 4.8, y + 38.4);
        poolDeck(cx - 26, cx + 26, b.minZ + 4, cz - 4, y, false);
        sign('HOTEL PALMERA', '★★★★  •  POOL BAR', '#2a7a5a', '#ffffff', cx, y + 40, cz - 1.1, 12, Math.PI);
        ES_SPOTS.hotels.push({ name: 'Hotel Palmera', stars: 4, x: cx, z: cz - 3, price: 420 });
        break;
      }
      case 2: {
        tower(40, 28.8, 20, resMats[2], cx - 16, y, cz + 6);
        const lot = flat(mat(0x4a4b4e, 0.9), cx + 8, b.maxX - 3, b.minZ + 4, b.maxZ - 4, y + 0.05); void lot;
        for (let x = cx + 11; x < b.maxX - 4; x += 3) flat(M.white, x - 0.06, x + 0.06, b.minZ + 8, b.minZ + 14, y + 0.07);
        sign('BRISA SUITES', '★★★  •  FREE PARKING', '#3c6e91', '#ffffff', cx - 16, y + 4, cz - 4.1, 9, Math.PI);
        ES_SPOTS.hotels.push({ name: 'Brisa Suites', stars: 3, x: cx - 16, z: cz - 6.5, price: 220 });
        ES_SPOTS.parking = [cx + 20, cz];
        break;
      }
      case 3: {   // Casino Esmeralda
        const gm = resMats[5];
        mesh(boxGeo(64, 14, 40, [7, 6.4]), [gm, gm, dark, dark, gm, gm], cx, y + 7, cz + 6, scene);
        G.static.add({ minX: cx - 32, maxX: cx + 32, minZ: cz - 14, maxZ: cz + 26, minY: y, maxY: y + 14 });
        vis(30, 0.6, 7, gold, cx, y + 5, cz - 17.5);
        for (const sx of [-14, 14]) solid(0.5, 5, 0.5, gold, cx + sx, y, cz - 20.5);
        const neon = TX.sign('CASINO ESMERALDA', '★  SLOTS  •  TABLES  •  OPEN 24 H  ★', '#120a1c', '#ffd34d');
        const nm = new THREE.MeshStandardMaterial({ map: neon, emissive: 0xffffff, emissiveMap: neon, emissiveIntensity: 1.1 });
        const nsg = mesh(new THREE.PlaneGeometry(26, 5.2), nm, cx, y + 11, cz - 14.1, scene, false); nsg.rotation.y = Math.PI; nsg.userData.noBatch = true;
        mapRect('#b89a4a', cx - 32, cz - 14, 64, 40);
        for (const sx of [-24, -18, 18, 24]) palm(cx + sx, cz - 19);
        ES_SPOTS.casino = [cx, cz - 16];
        break;
      }
      case 4: {   // Galería Esmeralda: shopfronts on the boulevard, a mall hall behind
        const gm = resMats[0];
        mesh(boxGeo(70, 10, 42, [7, 6.4]), [gm, gm, white, white, gm, gm], cx, y + 5, cz + 15, scene);
        G.static.add({ minX: cx - 35, maxX: cx + 35, minZ: cz - 6, maxZ: cz + 36, minY: y, maxY: y + 10 });
        sign('GALERÍA ESMERALDA', 'BOUTIQUES  •  JOYERÍA  •  GOURMET', '#14202b', '#e8d9a8', cx, y + 13.5, b.minZ + 13.5, 16, Math.PI);
        vis(0.3, 4, 0.3, white, cx, y + 11.5, b.minZ + 13.8, false);
        mapRect('#c7c3bb', cx - 35, cz - 6, 70, 42);
        ES_SPOTS.gallery = [cx, b.minZ + 3];
        break;
      }
      case 5: {
        tower(30, 51.2, 24, resMats[3], cx, y, cz + 4);
        vis(31, 2, 25, white, cx, y + 52.2, cz + 4);
        poolDeck(cx - 30, cx + 30, b.minZ + 4, cz - 12, y, true);
        sign('HOTEL CAYO VERDE', '★★★★  •  ROOFTOP POOL', '#1f5a4a', '#ffffff', cx, y + 4.2, cz - 8.1, 10, Math.PI);
        ES_SPOTS.hotels.push({ name: 'Hotel Cayo Verde', stars: 4, x: cx, z: cz - 10.5, price: 480 });
        break;
      }
      case 6: {   // Plaza del Mar: a little palm park with a bandshell
        flat(M.grass, b.minX + 3, b.maxX - 3, b.minZ + 3, b.maxZ - 3, y + 0.04);
        const shell = mesh(new THREE.SphereGeometry(9, 18, 10, 0, Math.PI, 0, Math.PI / 2), white, cx, y, cz + 20, scene); shell.rotation.y = Math.PI;
        G.static.add({ minX: cx - 9, maxX: cx + 9, minZ: cz + 20, maxZ: cz + 29, minY: y, maxY: y + 8 });
        solid(16, 1, 8, stone, cx, y, cz + 16);
        for (let k = 0; k < 14; k++) palm(b.minX + 6 + R() * (b.maxX - b.minX - 12), b.minZ + 6 + R() * (b.maxZ - b.minZ - 30));
        mapRect('#5f8f47', b.minX + 3, b.minZ + 3, b.maxX - b.minX - 6, b.maxZ - b.minZ - 6);
        break;
      }
    }
  }
  // boulevard palms in the median-side sidewalks, a welcome arch at the town end
  for (let x = BX[0] + 14; x < BX[BX.length - 1] - 8; x += 16) { if (BX.some((bx) => Math.abs(bx - x) < 10)) continue; palm(x, BOULEVARD_Z - 10.4); palm(x + 8, BOULEVARD_Z + 10.4); }
  {
    const x = -700, y = gridH(x, -600);
    for (const s of [-8, 8]) solid(1.2, 7, 1.2, white, x + s, y, -600);
    sign('COSTA ESMERALDA', 'PASEO DE LOS HOTELES', '#0b5d6b', '#f3f0de', x, y + 7.6, -600, 16, Math.PI / 2);
    sign('COSTA ESMERALDA', 'PASEO DE LOS HOTELES', '#0b5d6b', '#f3f0de', x, y + 7.6, -600.05, 16, -Math.PI / 2);
  }

  // ---- Playa Esmeralda: umbrellas, palms, lifeguard towers, a pier with a beach club, watersports
  {
    for (let x = ES_BEACH.minX + 12; x < ES_BEACH.maxX - 10; x += 7 + R() * 7) {
      if (x > BX[0] + 20 && x < BX[1] - 20) continue;    // the overwater villas' jetty
      const z = -756 - R() * 22;
      if (gridH(x, z) < 0.2) continue;
      if (R() < 0.7) umbrellas.push({ x, y: gridH(x, z), z, rot: R() * 6 });
      if (R() < 0.45) palm(x + 2, -750 + R() * 3);
    }
    for (const x of [-1260, -1060, -860, -680]) {
      const y = gridH(x, -770);
      for (const [ox, oz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) vis(0.15, 2.6, 0.15, white, x + ox, y + 1.3, -770 + oz, false);
      solid(2.4, 1.8, 2.4, mat(0xd94a3a), x, y + 2.6, -770, false);
      const r = mesh(new THREE.ConeGeometry(2.2, 1, 4), white, x, y + 4.9, -770, scene); r.rotation.y = Math.PI / 4;
      G.static.add({ minX: x - 1.2, maxX: x + 1.2, minZ: -771.2, maxZ: -768.8, minY: y, maxY: y + 4.4, prop: true });
    }
    // Muelle Esmeralda: a long pier with the beach club at its end
    deck(-1023, -1017, -858, -788);
    deck(-1032, -1008, -878, -858);
    solid(14, 3.6, 10, white, -1020, 0.25, -870, true);
    const rr = mesh(new THREE.ConeGeometry(11, 3, 4), thatch, -1020, 0.25 + 3.6 + 1.5, -870, scene); rr.rotation.y = Math.PI / 4;
    sign('BLUE MARLIN BEACH CLUB', 'CÓCTELES  •  SUNSET DJ', '#0d3b66', '#ffd166', -1020, 2.8, -864.9, 9, 0);
    if (MARINAS) {
      MARINAS.push({ key: 'esm_club', name: 'Blue Marlin Beach Club', kind: 'bar', kiosk: [-1020, -862.5] });
      // the watersports shack on the sand, jet skis waiting at the waterline
      MARINAS.push({ key: 'esm_watersports', name: 'Esmeralda Watersports', kind: 'surf', kiosk: [-1150, -764], spots: [[-1150, -800, Math.PI], [-1140, -800, Math.PI], [-1160, -802, Math.PI]] });
      MARINAS.push({ key: 'esm_chiringuito', name: 'Chiringuito La Ola', kind: 'bar', kiosk: [-860, -764] });
    }
    for (const [x, t, s, bg, fg] of [[-1150, 'ESMERALDA WATERSPORTS', 'JET SKIS  •  PADDLE  •  SNORKEL', '#f4a261', '#1d3557'], [-860, 'CHIRINGUITO LA OLA', 'MOJITOS  •  CEVICHE', '#2a9d8f', '#fff3b0']]) {
      const y = gridH(x, -760);
      solid(9, 3.2, 6, wood, x, y, -760);
      const r = mesh(new THREE.ConeGeometry(7, 2.4, 4), thatch, x, y + 4.4, -760, scene); r.rotation.y = Math.PI / 4;
      sign(t, s, bg, fg, x, y + 2.6, -763.05, 7, Math.PI);
      mapRect('#8a6a44', x - 4.5, -763, 9, 6);
    }
  }

  // ---- Aeropuerto Esmeralda
  {
    const y = ES_RUNWAY.y, rw = ES_RUNWAY;
    const runMat = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.95, color: 0x6e6e70 }); runMat.map.repeat.set(50, 4);
    const conc = new THREE.MeshStandardMaterial({ map: TX.concrete(), roughness: 0.92, color: 0xd8d6d0 }); conc.map.repeat.set(30, 4);
    const flatN = (m, x0, x1, z0, z1, dy) => { const p = flat(m, x0, x1, z0, z1, y + dy); p.userData.noBatch = true; };
    flatN(runMat, rw.x0, rw.x1, rw.z - rw.halfW, rw.z + rw.halfW, 0.03);
    flatN(conc, -1420, -1120, -170, -146, 0.025);
    for (let x = rw.x0 + 30; x < rw.x1 - 30; x += 16) flatN(M.white, x - 4, x + 4, rw.z - 0.3, rw.z + 0.3, 0.04);
    for (const end of [rw.x0 + 8, rw.x1 - 8]) for (let k = -5; k <= 5; k++) if (k) flatN(M.white, end - 7, end + 7, rw.z + k * 2.6 - 0.6, rw.z + k * 2.6 + 0.6, 0.04);
    const tm = resMats[0];
    mesh(boxGeo(80, 8, 12, [7, 6.4]), [tm, tm, white, white, tm, tm], -1260, y - 0.5 + 4, -180, scene);
    G.static.add({ minX: -1300, maxX: -1220, minZ: -186, maxZ: -174, minY: y - 0.5, maxY: y + 7.5 });
    const roof = mesh(new THREE.BoxGeometry(84, 0.6, 16), white, -1260, y + 7.8, -180.5, scene); void roof;
    for (let x = -1296; x <= -1224; x += 8) solid(0.4, 7.4, 0.4, white, x, y - 0.5, -187.8);
    sign('AEROPUERTO ESMERALDA', 'ESM  •  VERANO AIR', '#0b5d6b', '#ffffff', -1260, y + 6, -186.1, 18, Math.PI);
    mesh(new THREE.CylinderGeometry(2, 2.6, 16, 12), white, -1180, y + 8, -184, scene);
    G.static.add({ minX: -1182.5, maxX: -1177.5, minZ: -186.5, maxZ: -181.5, minY: y, maxY: y + 20 });
    const cab = mesh(new THREE.CylinderGeometry(3.8, 3.2, 3.2, 12), M.glass, -1180, y + 17.6, -184, scene, false); cab.userData.noBatch = true;
    mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.5, 12), M.dark, -1180, y + 19.4, -184, scene);
    const padM = mat(0x3a3d42, 0.8);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(7, 28), padM); pad.rotation.x = -Math.PI / 2; pad.position.set(ES_SPOTS.helis[0][0], y + 0.04, ES_SPOTS.helis[0][1]); pad.userData.noBatch = true; scene.add(pad);
    mapRect('#83807a', -1300, -186, 80, 12); mapRect('#8d8b86', -1420, -170, 300, 24); mapRect('#3c3d40', rw.x0, rw.z - rw.halfW, rw.x1 - rw.x0, rw.halfW * 2);
  }

  // ---- Esmeralda Golf Club: flags, bunkers, a clubhouse
  {
    const bunker = mat(0xeadfb8, 1), flagM = new THREE.MeshStandardMaterial({ color: 0xe23a2a, side: THREE.DoubleSide });
    for (let k = 0; k < 9; k++) {
      const x = ES_GOLF.minX + 20 + R() * (ES_GOLF.maxX - ES_GOLF.minX - 40), z = ES_GOLF.minZ + 18 + R() * (ES_GOLF.maxZ - ES_GOLF.minZ - 36);
      const y = gridH(x, z);
      const green_ = new THREE.Mesh(new THREE.CircleGeometry(7, 20), mat(0x86c95a, 0.9)); green_.rotation.x = -Math.PI / 2; green_.position.set(x, y + 0.05, z); scene.add(green_);
      vis(0.06, 2.4, 0.06, white, x, y + 1.2, z, false);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), flagM); f.position.set(x + 0.4, y + 2.15, z); scene.add(f);
      const bx = x + 10 + R() * 6, bz = z + (R() - 0.5) * 10, bk = new THREE.Mesh(new THREE.CircleGeometry(3 + R() * 2, 16), bunker); bk.rotation.x = -Math.PI / 2; bk.position.set(bx, gridH(bx, bz) + 0.04, bz); scene.add(bk);
    }
    for (let k = 0; k < 40; k++) { const x = ES_GOLF.minX + R() * (ES_GOLF.maxX - ES_GOLF.minX), z = ES_GOLF.minZ + R() * (ES_GOLF.maxZ - ES_GOLF.minZ); if (R() < 0.5) palm(x, z); }
    const cx = -930, cz = -470, y = gMin(cx - 11, cx + 11, cz - 6, cz + 6) - 0.3;
    solid(22, 4.6, 12, white, cx, y, cz);
    hipRoof(22, 12, 2.6, tile, cx, y + 4.6, cz);
    sign('ESMERALDA GOLF CLUB', 'CLUBHOUSE  •  PRO SHOP', '#2f5a26', '#f3efe0', cx - 11.05, y + 3, cz, 8, -Math.PI / 2);
    mapRect('#e8dccb', cx - 11, cz - 6, 22, 12);
    ES_SPOTS.golf = [cx - 13, cz];
  }

  // ---- vegetation: rainforest on the hill, palms along the coast, lamps on the roads
  {
    const segD = (x, z, a, b) => { const vx = b.x - a.x, vz = b.z - a.z, t = clamp(((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz), 0, 1); return Math.hypot(x - a.x - vx * t, z - a.z - vz * t); };
    const nearRoad = (x, z) => { for (const [ka, kb, hw] of ES_EDGES) if (segD(x, z, NK[ka], NK[kb]) < hw + 3) return true; return false; };
    const busy = (x, z) => inR(ES_TOWN, x, z, 6) || inR(ES_HARBOR, x, z, 6) || inR(ES_RESORT, x, z, 2) || inR(ES_AIRPORT, x, z, 12) || inR(ES_GOLF, x, z, 2) || Math.hypot(x - ES_FORT.x, z - ES_FORT.z) < 34 || inR(ES_BEACH, x, z)
      || inR(ES_CAP, x, z, 8) || inR(ES_STADIUM, x, z, 6) || inR(ES_MALL, x, z, 6) || inR(ES_UNI, x, z, 6) || Math.hypot(x - ES_TEL.top[0], z - ES_TEL.top[1]) < 32 || Math.hypot(x - ES_TEL.base[0], z - ES_TEL.base[1]) < 20;
    for (let i = 0; i < 5200; i++) {
      const x = ES.minX + R() * (ES.maxX - ES.minX), z = ES.minZ + R() * (ES.maxZ - ES.minZ);
      const h = gridH(x, z);
      if (h < 1.2 || busy(x, z)) continue;
      const dp = Math.hypot(x - ES_PEAK.x, z - ES_PEAK.z), forest = dp < ES_PEAK.r + 70;
      if (!forest && R() < 0.6) continue;
      const sl = Math.abs(gridH(x + 2, z) - gridH(x - 2, z)) + Math.abs(gridH(x, z + 2) - gridH(x, z - 2));
      if (sl > 3.2 || nearRoad(x, z)) continue;
      const shore = shoreOf(x, z);
      if (shore < 45 || (forest && R() < 0.3)) palms.push({ x, y: h - 0.1, z, rot: R() * 6, scale: 0.8 + R() * 0.5 });
      else trees.push({ x, y: h - 0.1, z, rot: R() * 6, scale: (forest ? 1.25 : 0.95) + R() * 0.6 });
      G.static.add({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, minY: h - 1, maxY: h + 6, prop: true });
    }
    for (const pr of ES_PROFILES) {
      const { a, b, hw, len, n, h } = pr;
      const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
      for (let s = 14; s < len - 10; s += hw < 6 ? 26 : 30) {
        const t = s / len, fi = t * n, i0 = Math.floor(fi), y = lerp(h[i0], h[Math.min(n, i0 + 1)], fi - i0);
        const side = (Math.floor(s / 30) & 1) ? 1 : -1;
        const x = lerp(a.x, b.x, t) - dz * (hw + 1.2) * side, z = lerp(a.z, b.z, t) + dx * (hw + 1.2) * side;
        if (lotHit(x - 1, x + 1, z - 1, z + 1)) continue;
        lamps.push({ x, y: Math.min(y, gridH(x, z)), z, rot: Math.atan2(dx, dz) - Math.PI / 2 + (side > 0 ? Math.PI : 0) });
        G.static.add({ minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2, minY: y, maxY: y + 6, prop: true });
      }
    }
    instanceModel(scene, A.tree, trees);
    instanceModel(scene, A.palm, palms);
    if (A.umbrella) instanceModel(scene, A.umbrella, umbrellas);
    if (A.streetlamp) instanceModel(scene, A.streetlamp, lamps);
    G.esLamps = lamps;
  }
}

// minimap: draw Isla Esmeralda onto the base map
export function drawEsmeraldaMap(ctx, P, s) {
  const step = 5;
  for (let z = ES.minZ; z < ES.maxZ; z += step) for (let x = ES.minX; x < ES.maxX; x += step) {
    const cx = x + step / 2, cz = z + step / 2, h = gridH(cx, cz);
    if (h < ES_LAND_MIN) continue;
    const k = Math.round((cz - ES.minZ) / CELL) * GW + Math.round((cx - ES.minX) / CELL);
    const dp = Math.hypot(cx - ES_PEAK.x, cz - ES_PEAK.z);
    ctx.fillStyle = ROADW[k] > 0.5 ? '#555a61' : inR(ES_BEACH, cx, cz) || (h < 1.6 && shoreOf(cx, cz) < 28 && !inR(ES_TOWN, cx, cz)) ? '#e3d3a0'
      : inR(ES_TOWN, cx, cz) || inR(ES_HARBOR, cx, cz) || inR(ES_CAP, cx, cz) || inR(ES_STADIUM, cx, cz) || inR(ES_MALL, cx, cz) ? '#b9a58a' : inR(ES_UNI, cx, cz) ? '#86b060' : inR(ES_GOLF, cx, cz) ? '#78b54e' : inR(ES_RESORT, cx, cz) ? '#77a356'
        : dp < ES_PEAK.r + 70 ? (h > 45 ? '#4e6b3a' : '#2f5f2a') : '#5f8747';
    const [a, b] = P(x, z); ctx.fillRect(a, b, step * s + 0.6, step * s + 0.6);
  }
  for (const [col, x0, z0, w, d] of G.esMap || []) { ctx.fillStyle = col; const [a, b] = P(x0, z0); ctx.fillRect(a, b, w * s, d * s); }
}
