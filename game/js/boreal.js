// Isla Boreal: the winter island in the cold sea north of the archipelago, and the highest land in the Verano Isles.
//  - Pico Boreal, 440 m exactly, with the Estación Pico Boreal ski resort on its slopes (pistes from green to black,
//    a gondola and three chairlifts, a snowboard park) and Villa Nieve, the ski village at its western foot
//  - Puerto Aurora, a modern port city on the south coast built round a round bay (borealcity.js)
//  - snowy pine forest, two frozen lakes, frozen rivers in their valleys, sea cliffs on the north coast,
//    a switchback road up to the Mirador Boreal lodge
// This module is world data + terrain only; borealcity.js / borealski.js add the buildings, boreallife.js runs it.
import * as THREE from 'three';
import { G, seeded, clamp, lerp } from './game.js';
import * as TX from './textures.js';

export const BO = { minX: -800, maxX: 1080, minZ: -2780, maxZ: -1240, cx: 130, cz: -2025, rx: 900, rz: 700 };
export const BO_PEAK = { x: 170, z: -2200, h: 440, r: 700 };             // the summit: a small plateau at exactly 440 m
export const BO_SUMMIT_R = 24;
export const BO_CITY = { minX: -250, maxX: 740, minZ: -1655, maxZ: -1315 };   // Puerto Aurora (terraced 2.4 .. 4.5 m)
export const BO_BAY = { x: 240, z: -1395, r: 78, ch0: 214, ch1: 266 };      // Bahía Aurora + its channel to the sea
export const BO_PORT = { minX: 740, maxX: 1040, minZ: -1530, maxZ: -1315, y: 2.2 };   // container terminal
export const BO_VILLAGE = { minX: -650, maxX: -425, minZ: -2235, maxZ: -2025, y: 16 };  // Villa Nieve
export const BO_BASE = { x: -405, z: -2110 };                             // the foot of the pistes, by the lifts
export const BO_MIRADOR = { x: 500, z: -2005, r: 30 };                     // Mirador Boreal lodge (end of the mountain road)
export const BO_OCEAN = { minX: 795, maxX: 990, minZ: -1790, maxZ: -1600, y: 5 };   // Oceanario Boreal + Marina Submarina (oceanarium.js)
export const BO_LAND_MIN = -0.35;
export const LAKES = [
  { name: 'Lago Escarcha', x: 620, z: -2300, r: 72 },
  { name: 'Laguna Azul', x: -200, z: -1800, r: 56 },
];
export const RIVERS = [
  { name: 'Río Escarcha', w: 9, pts: [[668, -2345], [720, -2400], [800, -2460], [880, -2520], [960, -2580]] },
  { name: 'Río Azul', w: 8, pts: [[-245, -1785], [-300, -1760], [-385, -1705], [-480, -1655], [-590, -1605], [-700, -1560]] },
];
// the pistes, top to bottom. diff: green (beginner), blue (intermediate), red (advanced intermediate), black (expert)
export const TRAILS = [
  { name: 'Pista Glaciar', diff: 'black', w: 22, pts: [[156, -2204], [80, -2214], [-20, -2200], [-120, -2186], [-230, -2172], [-330, -2160], [-398, -2158]] },
  { name: 'Pista Aurora', diff: 'red', w: 26, pts: [[160, -2190], [118, -2150], [45, -2138], [0, -2092], [-62, -2108], [-112, -2062], [-172, -2044], [-252, -2060], [-332, -2096], [-398, -2112]] },
  { name: 'Pista Abetos', diff: 'blue', w: 30, pts: [[-100, -2050], [-150, -2010], [-220, -1990], [-300, -2004], [-360, -2048], [-398, -2070]] },
  { name: 'Pista Conejo', diff: 'green', w: 34, pts: [[-282, -2008], [-262, -1976], [-300, -1958], [-345, -1972], [-372, -2000], [-398, -2032]] },
  { name: 'Pista Mirador', diff: 'black', w: 28, pts: [[192, -2184], [252, -2160], [322, -2150], [378, -2112], [404, -2070], [442, -2046], [476, -2024]] },
];
export const DIFF = { green: { c: '#2f9e44', label: 'Beginner' }, blue: { c: '#1c64d6', label: 'Intermediate' }, red: { c: '#d62f2f', label: 'Advanced' }, black: { c: '#111111', label: 'Expert' } };
// lifts: [bottom, top]. The gondola goes all the way to the summit.
export const LIFTS = [
  { key: 'gondola', name: 'Telecabina Pico Boreal', kind: 'gondola', a: [-402, -2150], b: [158, -2199], speed: 6, gap: 42 },
  { key: 'abetos', name: 'Abetos Express', kind: 'chair', a: [-402, -2088], b: [-108, -2058], speed: 4.2, gap: 18 },
  { key: 'conejo', name: 'Telesilla Conejo', kind: 'chair', a: [-404, -2044], b: [-280, -2012], speed: 3, gap: 14 },
  { key: 'pico', name: 'Pico Express', kind: 'chair', a: [482, -2022], b: [190, -2188], speed: 4.6, gap: 20 },
];
// the snowboard park on the lower Pista Abetos: kickers (jump ramps) and boxes/rails
export const PARK = {
  kickers: [{ x: -168, z: -2000, h: 1.6, len: 7, w: 6 }, { x: -210, z: -1991, h: 2.2, len: 9, w: 7 }, { x: -262, z: -1995, h: 1.3, len: 6, w: 5 }],
  rails: [{ x: -238, z: -1999, len: 10, w: 0.7, h: 0.7 }],
};
const inR = (r, x, z, m = 0) => x >= r.minX - m && x <= r.maxX + m && z >= r.minZ - m && z <= r.maxZ + m;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- noise
function hash(i, j) {
  let h = Math.imul(i + 4421, 374761393) + Math.imul(j - 1977, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
}
function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s; }
function ridged(x, z) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * (1 - Math.abs(vnoise(x * f, z * f))); f *= 2.1; a *= 0.5; } return s; }

// rounded island with a wobbly coast; positive inland (metres-ish), negative out at sea
function shoreOf(x, z) {
  const dx = (x - BO.cx) / BO.rx, dz = (z - BO.cz) / BO.rz, th = Math.atan2(dz, dx);
  const wob = 1 + 0.04 * Math.sin(3 * th + 0.7) + 0.025 * Math.sin(7 * th + 2.1) + 0.012 * Math.sin(17 * th + 0.3);
  const q = Math.cbrt(Math.abs(dx) ** 3 + Math.abs(dz) ** 3);
  return (1 - q / wob) * 450;
}
function rawHeight(x, z) {
  const shore = shoreOf(x, z);
  let h;
  if (shore < 0) h = shore * 0.12 - 0.8;
  else {
    h = Math.min(shore * 0.06, 1.6) + (fbm(x * 0.005 + 3.1, z * 0.005 - 8.7) * 0.5 + 0.45) * 18 * smooth(20, 170, shore);
    // sea cliffs along the north coast
    const north = smooth(-0.25, -0.6, (z - BO.cz) / BO.rz);
    h += north * 34 * smooth(0, 22, shore) * (0.8 + 0.3 * fbm(x * 0.02, z * 0.02));
  }
  // Pico Boreal: a broad concave massif with ridges, steep at the top and gentle at the foot
  const d = Math.hypot(x - BO_PEAK.x, z - BO_PEAK.z);
  if (d < BO_PEAK.r) {
    const t = d / BO_PEAK.r, f = Math.pow(1 - t, 1.8);
    h += BO_PEAK.h * f * (1 + 0.1 * (ridged(x * 0.012, z * 0.012) - 0.6) * smooth(0.05, 0.4, t));
  }
  return h;
}

// ---------------------------------------------------------------- road network
export const BO_NODES = [];
export const BO_EDGES = [];
const NK = {};
const node = (k, x, z) => { NK[k] = { k, x, z }; BO_NODES.push(NK[k]); };
const edge = (a, b, hw = 6.5) => { if (NK[a] && NK[b]) BO_EDGES.push([a, b, hw]); };
export const BCX = [-220, -140, -60, 20, 100, 160, 240, 320, 380, 460, 540, 620, 700];
export const BCZ = [-1630, -1560, -1490, -1420, -1350];
const MID = (i) => i >= 5 && i <= 7;   // the columns over the bay: only the rows north of it
{
  for (let i = 0; i < BCX.length; i++) for (let j = 0; j < BCZ.length; j++) if (!MID(i) || j <= 2) node(`c${i}${j}`, BCX[i], BCZ[j]);
  for (let i = 0; i < BCX.length; i++) for (let j = 0; j < BCZ.length; j++) {
    if (i + 1 < BCX.length) edge(`c${i}${j}`, `c${i + 1}${j}`, j === 2 ? 8 : j === 4 ? 7.5 : 6.5);   // j = 2: the Bayfront, j = 4: Avenida del Puerto
    if (j + 1 < BCZ.length) edge(`c${i}${j}`, `c${i}${j + 1}`, 6.5);
  }
  // round the bay: the Bayfront row j = 2 runs on from x = 100 over the top to x = 380 (already via the mid columns)
  // the container terminal, east of the city
  node('p0', 790, -1420); node('p1', 900, -1420); node('p2', 1010, -1420); node('p3', 900, -1355);
  edge('c124', 'p3', 7); edge('c123', 'p0', 7.5); edge('p0', 'p1', 7.5); edge('p1', 'p2', 7.5); edge('p1', 'p3', 7);
  // the ferry terminal at the west end of the Avenida del Puerto
  node('f0', -300, -1350); edge('c04', 'f0', 7);
  // the Oceanario Boreal, past the city's north-east corner
  node('oc', 786, -1630); edge('c120', 'oc', 7);
  // the valley road to Villa Nieve and the ski resort
  for (const [k, x, z] of [['w1', -330, -1720], ['w2', -450, -1820], ['w3', -525, -1930], ['v0', -530, -2030], ['v1', -530, -2128], ['v2', -530, -2225], ['v3', -440, -2128], ['vp', -610, -2128]]) node(k, x, z);
  edge('c00', 'w1', 7); edge('w1', 'w2', 7); edge('w2', 'w3', 7); edge('w3', 'v0', 7);
  edge('v0', 'v1', 7); edge('v1', 'v2', 6.5); edge('v1', 'v3', 7); edge('v1', 'vp', 6.5);
  // the road to the Puente Maravilla (Isla Maravilla, west across the strait): from the valley road to the bridge's embankment
  node('bw', -724, -1925); edge('bw', 'w3', 8);
  // the mountain road: switchbacks from the top of the city up to the Mirador Boreal lodge
  const sw = [[600, -1840], [306, -1700], [530, -1898], [305, -1790], [414, -1888]];
  sw.forEach(([x, z], i) => node(`s${i}`, x, z));
  node('m0', BO_MIRADOR.x - 8, BO_MIRADOR.z + 26);
  edge('c80', 's0', 6.5); for (let i = 0; i + 1 < sw.length; i++) edge(`s${i}`, `s${i + 1}`, 6.5); edge(`s${sw.length - 1}`, 'm0', 6.5);
}
// pedestrian blocks (sidewalk rings): the city blocks, the bay promenade, the village
export const BO_BLOCKS = [];
export const CITY_BLOCKS = [];
for (let i = 0; i + 1 < BCX.length; i++) for (let j = 0; j + 1 < BCZ.length; j++) {
  if ((MID(i) || MID(i + 1)) && j >= 2) continue;   // the bay
  const b = { minX: BCX[i] + 9, maxX: BCX[i + 1] - 9, minZ: BCZ[j] + 9, maxZ: BCZ[j + 1] - 9, bi: i, bj: j, city: true };
  CITY_BLOCKS.push(b); BO_BLOCKS.push(b);
}
// the promenade strips: west and east shores of the bay, and the seafront south of the Avenida del Puerto
export const PROMENADES = [
  { minX: BCX[4] + 9, maxX: 158, minZ: BCZ[2] + 9, maxZ: BCZ[4] + 4, side: 'w' },
  { minX: 322, maxX: BCX[8] - 9, minZ: BCZ[2] + 9, maxZ: BCZ[4] + 4, side: 'e' },
  { minX: BCX[0] - 20, maxX: BCX[4] + 50, minZ: BCZ[4] + 9, maxZ: BO_CITY.maxZ - 2, side: 'sw' },
  { minX: BCX[8] - 50, maxX: BCX[12] + 20, minZ: BCZ[4] + 9, maxZ: BO_CITY.maxZ - 2, side: 'se' },
];
for (const p of PROMENADES) BO_BLOCKS.push({ ...p, promenade: true });
export const VILLAGE_BLOCKS = [
  { minX: -642, maxX: -540, minZ: -2120, maxZ: -2038, v: 'nw' }, { minX: -642, maxX: -540, minZ: -2218, maxZ: -2137, v: 'sw' },
  { minX: -520, maxX: -432, minZ: -2120, maxZ: -2038, v: 'ne' }, { minX: -520, maxX: -432, minZ: -2218, maxZ: -2137, v: 'se' },
];
for (const b of VILLAGE_BLOCKS) BO_BLOCKS.push({ ...b, village: true });
export function boOnBlock(x, z) { for (const b of BO_BLOCKS) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true; return false; }

// decks, piers, pontoons, footbridges and the park's ramps: extra ground above the terrain or the water
export const BO_DECKS = [];   // {minX, maxX, minZ, maxZ, y}
export const BO_RAMPS = [];   // {x, z, cos, sin, len, w, h, kind}

// ---------------------------------------------------------------- height grid
const CELL = 2.5;
const GW = Math.round((BO.maxX - BO.minX) / CELL) + 1, GH = Math.round((BO.maxZ - BO.minZ) / CELL) + 1;
const HG = new Float32Array(GW * GH);
const ROADW = new Float32Array(GW * GH);   // 1 on a road
const PISTE = new Uint8Array(GW * GH);     // 1..5: which trail (+1) grooms this cell
const ICE = new Uint8Array(GW * GH);       // frozen lake / river
const rectW = (r, m) => (x, z) => smooth(m, 0, Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ)));
const circW = (cx, cz, r, m) => (x, z) => smooth(r + m, r, Math.hypot(x - cx, z - cz));
function gridH(x, z) {
  const fx = (x - BO.minX) / CELL, fz = (z - BO.minZ) / CELL;
  if (fx < 0 || fz < 0 || fx >= GW - 1 || fz >= GH - 1) return -9;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GW + i;
  return lerp(lerp(HG[k], HG[k + 1], u), lerp(HG[k + GW], HG[k + GW + 1], u), v);
}
const cellOf = (x, z) => { const i = Math.round((x - BO.minX) / CELL), j = Math.round((z - BO.minZ) / CELL); return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i; };
function inBay(x, z) {
  if (Math.hypot(x - BO_BAY.x, z - BO_BAY.z) < BO_BAY.r) return true;
  return x > BO_BAY.ch0 && x < BO_BAY.ch1 && z > BO_BAY.z && z < BO_CITY.maxZ + 30;
}
export const BO_PROFILES = [];
export const TRAIL_PATHS = [];   // per trail: resampled centre line [{x, z, y, s}] top -> bottom
export const LAKE_Y = [];
const SUMMIT_Y = BO_PEAK.h;
{
  // 1. raw terrain + flattened zones
  const cityT = (x, z) => 2.4 + clamp((BCZ[4] - z) * 0.0075, 0, 2.1);
  const ZONES = [
    { w: rectW(BO_CITY, 55), t: cityT },
    { w: rectW(BO_PORT, 40), t: () => BO_PORT.y },
    { w: rectW(BO_VILLAGE, 45), t: () => BO_VILLAGE.y },
    { w: circW(BO_BASE.x - 4, BO_BASE.z, 44, 40), t: () => BO_VILLAGE.y + 2.5 },   // the base area by the lifts
    { w: circW(BO_MIRADOR.x, BO_MIRADOR.z, BO_MIRADOR.r, 26), t: () => rawHeight(BO_MIRADOR.x, BO_MIRADOR.z) },
    { w: circW(BO_PEAK.x, BO_PEAK.z, BO_SUMMIT_R, 14), t: () => SUMMIT_Y },
    { w: circW(-726, -1925, 15, 16), t: () => 3.5 },   // the Puente Maravilla's embankment (its deck ends at 3.5 m)
    { w: rectW(BO_OCEAN, 30), t: () => BO_OCEAN.y },   // the Oceanario Boreal's level site and its quay
  ];
  for (const L of LAKES) { L.y = Math.round(rawHeight(L.x, L.z) - 6); LAKE_Y.push(L.y); }
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = BO.minX + i * CELL, z = BO.minZ + j * CELL;
    let h = rawHeight(x, z);
    for (const zn of ZONES) { const w = zn.w(x, z); if (w > 0) h = lerp(h, zn.t(x, z), w); }
    // frozen lakes: a flat sheet of ice in a shallow bowl
    for (const L of LAKES) { const d = Math.hypot(x - L.x, z - L.z); if (d < L.r + 30) { const w = smooth(L.r + 30, L.r, d); h = lerp(h, L.y, w); if (d < L.r) ICE[j * GW + i] = 1; } }
    HG[j * GW + i] = h;
  }
  // 2. rivers: a V-shaped valley with a frozen bed falling steadily to the sea
  for (const Rv of RIVERS) {
    const pts = []; for (let k = 0; k + 1 < Rv.pts.length; k++) { const [ax, az] = Rv.pts[k], [bx, bz] = Rv.pts[k + 1], L = Math.hypot(bx - ax, bz - az); for (let s = 0; s < L; s += 3) pts.push([lerp(ax, bx, s / L), lerp(az, bz, s / L)]); }
    pts.push(Rv.pts[Rv.pts.length - 1]);
    const y0 = Math.max(0.2, gridH(pts[0][0], pts[0][1]) - 0.5);
    let bed = pts.map(([x, z], k) => Math.min(gridH(x, z) - 2.5, lerp(y0, -1.2, k / (pts.length - 1))));
    for (let k = 1; k < bed.length; k++) bed[k] = Math.min(bed[k], bed[k - 1]);   // always downhill
    pts.forEach(([x, z], k) => {
      const R = Rv.w + 40, rr = Math.ceil(R / CELL), ci = Math.round((x - BO.minX) / CELL), cj = Math.round((z - BO.minZ) / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const d = Math.hypot(BO.minX + ii * CELL - x, BO.minZ + jj * CELL - z), q = jj * GW + ii;
        const t = Math.max(bed[k], 0.05) + Math.max(0, d - Rv.w / 2) ** 1.35 * 0.55;   // valley sides
        if (t < HG[q]) HG[q] = t;
        if (d < Rv.w / 2 && bed[k] > -0.9) ICE[q] = 1;
      }
    });
  }
  // 3. the pistes: a groomed ribbon whose centre line only ever falls, with no side tilt
  TRAILS.forEach((T, ti) => {
    const pts = []; let acc = 0;
    for (let k = 0; k + 1 < T.pts.length; k++) {
      const [ax, az] = T.pts[k], [bx, bz] = T.pts[k + 1], L = Math.hypot(bx - ax, bz - az);
      for (let s = 0; s < L; s += 3) pts.push({ x: lerp(ax, bx, s / L), z: lerp(az, bz, s / L), s: acc + s });
      acc += L;
    }
    const e = T.pts[T.pts.length - 1]; pts.push({ x: e[0], z: e[1], s: acc });
    let hs = pts.map((p) => gridH(p.x, p.z));
    for (let pass = 0; pass < 4; pass++) hs = hs.map((_, k) => { let s = 0, c = 0; for (let q = -5; q <= 5; q++) { s += hs[clamp(k + q, 0, hs.length - 1)]; c++; } return s / c; });
    hs[0] = Math.min(hs[0], gridH(pts[0].x, pts[0].z));
    for (let k = 1; k < hs.length; k++) hs[k] = Math.min(hs[k], hs[k - 1] - 0.15);   // keep falling
    // even the run out by difficulty: blend toward a constant grade (the gentler the run, the more), then smooth again
    const ev = { black: 0.3, red: 0.5, blue: 0.6, green: 0.7 }[T.diff], h0 = hs[0], h1 = hs[hs.length - 1];
    hs = hs.map((h, k) => lerp(h, lerp(h0, h1, k / (hs.length - 1)), ev));
    for (let pass = 0; pass < 3; pass++) hs = hs.map((_, k) => { if (k === 0 || k === hs.length - 1) return hs[k]; let s = 0, c = 0; for (let q = -4; q <= 4; q++) { s += hs[clamp(k + q, 0, hs.length - 1)]; c++; } return s / c; });
    for (let k = 1; k < hs.length; k++) hs[k] = Math.min(hs[k], hs[k - 1] - 0.15);
    pts.forEach((p, k) => { p.y = hs[k]; });
    TRAIL_PATHS.push(pts);
    const bestD = new Map();
    pts.forEach((p, k) => {
      const R = T.w / 2 + 10, rr = Math.ceil(R / CELL), ci = Math.round((p.x - BO.minX) / CELL), cj = Math.round((p.z - BO.minZ) / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const d = Math.hypot(BO.minX + ii * CELL - p.x, BO.minZ + jj * CELL - p.z), q = jj * GW + ii;
        const b = bestD.get(q); if (!b || d < b[0]) bestD.set(q, [d, k]);
      }
    });
    // the cell's height: the centre line's, interpolated between the two samples either side of it
    // (taking the nearest sample's height made 3 m stairs down the steep runs: every one a ski-jump lip)
    const yAt = (q, k) => {
      const cx = BO.minX + (q % GW) * CELL, cz = BO.minZ + Math.floor(q / GW) * CELL, p = pts[k];
      for (const n of [k + 1, k - 1]) {
        const o = pts[n]; if (!o) continue;
        const sx = o.x - p.x, sz = o.z - p.z, L2 = sx * sx + sz * sz || 1, t = ((cx - p.x) * sx + (cz - p.z) * sz) / L2;
        if (t >= 0) return lerp(p.y, o.y, Math.min(t, 1));
      }
      return p.y;
    };
    for (const [q, [d, k]] of bestD) {
      const y = yAt(q, k);
      const w = smooth(T.w / 2 + 10, T.w / 2 - 1, d);
      if (w > 0) HG[q] = lerp(HG[q], y, w);
      if (d < T.w / 2) PISTE[q] = ti + 1;
    }
  });
  // groomed means smooth: blur the piste cells a few times (stamping from several samples leaves ±1 m ripples,
  // and at 60 km/h a ripple on a 40° face is a ski jump onto a flat spot)
  {
    const cells = []; for (let k = 0; k < PISTE.length; k++) if (PISTE[k]) cells.push(k);
    const tmp = new Float32Array(cells.length);
    for (let pass = 0; pass < 4; pass++) {
      cells.forEach((k, n) => {
        const i = k % GW, j = (k - i) / GW; let s = 0, c = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue; s += HG[jj * GW + ii]; c++; }
        tmp[n] = s / c;
      });
      cells.forEach((k, n) => { HG[k] = tmp[n]; });
    }
  }
  // 4. roads: smoothed profiles, cut and filled into the terrain
  const bestD = new Float32Array(GW * GH).fill(1e9), roadH = new Float32Array(GW * GH), bestW = new Float32Array(GW * GH);
  const nodeH = {};
  for (const n of BO_NODES) { let s = 0, c = 0; for (let a = 0; a < 6.28; a += 1.05) { s += gridH(n.x + Math.cos(a) * 6, n.z + Math.sin(a) * 6); c++; } nodeH[n.k] = Math.max(0.6, (s / c + gridH(n.x, n.z)) / 2); }
  for (const [ka, kb, hw] of BO_EDGES) {
    const a = NK[ka], b = NK[kb];
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(len / 4));
    let hs = [];
    for (let i = 0; i <= n; i++) { const t = i / n; hs.push(Math.max(0.6, gridH(lerp(a.x, b.x, t), lerp(a.z, b.z, t)))); }
    for (let pass = 0; pass < 4; pass++) hs = hs.map((_, i) => { let s = 0, c = 0; for (let k = -5; k <= 5; k++) { s += hs[clamp(i + k, 0, n)]; c++; } return s / c; });
    const ca = nodeH[ka] - hs[0], cb = nodeH[kb] - hs[n];
    hs = hs.map((h, i) => h + lerp(ca, cb, i / n));
    // no steeper than 11 % where the ends allow it: pull the profile toward the straight line between its ends where it is too steep
    const segL = len / n, maxD = Math.max(0.11, Math.abs(hs[n] - hs[0]) / len + 0.01) * segL;   // (or the average grade, where the ends demand more)
    for (let pass = 0; pass < 40; pass++) {
      for (let i = 1; i < n; i++) hs[i] = clamp(hs[i], hs[i - 1] - maxD, hs[i - 1] + maxD);
      for (let i = n - 1; i > 0; i--) hs[i] = clamp(hs[i], hs[i + 1] - maxD, hs[i + 1] + maxD);
    }
    BO_PROFILES.push({ a, b, hw, len, n, h: hs });
    for (let s = 0; s <= len; s += 2) {
      const t = s / len, px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      const fi = t * n, i0 = Math.floor(fi), ph = lerp(hs[i0], hs[Math.min(n, i0 + 1)], fi - i0);
      const R = hw + 12, ci = Math.round((px - BO.minX) / CELL), cj = Math.round((pz - BO.minZ) / CELL), rr = Math.ceil(R / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj;
        if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const d = Math.hypot(BO.minX + ii * CELL - px, BO.minZ + jj * CELL - pz), k = jj * GW + ii;
        if (d < bestD[k]) { bestD[k] = d; roadH[k] = ph; bestW[k] = hw; }
      }
    }
  }
  for (let k = 0; k < HG.length; k++) {
    if (bestD[k] > 1e8) continue;
    const hw = bestW[k], w = smooth(hw + 10, hw + 1.5, bestD[k]);
    if (w > 0) HG[k] = lerp(HG[k], roadH[k], w);
    ROADW[k] = smooth(hw + 1.5, hw - 0.5, bestD[k]);
    if (ROADW[k] > 0.5) ICE[k] = 0;
  }
  // 5. the bay: a deep round basin with quay walls, and the summit: never above 440 m
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = BO.minX + i * CELL, z = BO.minZ + j * CELL, k = j * GW + i;
    if (inBay(x, z)) HG[k] = -4;
    if (HG[k] > SUMMIT_Y) HG[k] = SUMMIT_Y;
  }
  // the park: kickers and a box on the lower Pista Abetos, each facing down the piste
  const T2 = TRAIL_PATHS[2];
  const dirAt = (x, z) => { let bi = 0, bd = 1e9; T2.forEach((p, k) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; bi = k; } }); const a = T2[Math.max(0, bi - 2)], b = T2[Math.min(T2.length - 1, bi + 2)]; const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
  for (const k of PARK.kickers) { const [dx, dz] = dirAt(k.x, k.z); BO_RAMPS.push({ x: k.x, z: k.z, cos: dx, sin: dz, len: k.len, w: k.w, h: k.h, kind: 'kicker' }); }
  for (const r of PARK.rails) { const [dx, dz] = dirAt(r.x, r.z); BO_RAMPS.push({ x: r.x, z: r.z, cos: dx, sin: dz, len: r.len, w: r.w, h: r.h, kind: 'box' }); }
}
export function boIn(x, z) { return x >= BO.minX && x <= BO.maxX && z >= BO.minZ && z <= BO.maxZ; }
export function boHeight(x, z) { return gridH(x, z); }
export function boGround(x, z) { return gridH(x, z); }
export function boSurface(x, z) {   // what is underfoot: 'road' | 'piste' | 'ice' | 'snow' | 'pave' | 'water'
  const k = cellOf(x, z); if (k < 0) return 'water';
  if (HG[k] < BO_LAND_MIN) return 'water';
  if (ROADW[k] > 0.5) return 'road';
  if (PISTE[k]) return 'piste';
  if (ICE[k]) return 'ice';
  if (inR(BO_CITY, x, z) || inR(BO_PORT, x, z) || inR(BO_VILLAGE, x, z) || inR(BO_OCEAN, x, z, 4)) return 'pave';
  return 'snow';
}
export function boTrailAt(x, z) { const k = cellOf(x, z); return k >= 0 && PISTE[k] ? TRAILS[PISTE[k] - 1] : null; }
export function boInBay(x, z) { return inBay(x, z); }
// extra ground (decks, pontoons, the footbridge, the park's ramps): height or null
const rampH = (r, x, z) => {
  const ex = x - r.x, ez = z - r.z, u = ex * r.cos + ez * r.sin, v = -ex * r.sin + ez * r.cos;   // u along the fall line
  if (Math.abs(v) > r.w / 2) return null;
  if (r.kind === 'kicker') { if (u < -r.len || u > 0) return null; const t = (u + r.len) / r.len; return r.h * Math.pow(t, 1.6); }
  if (u < -r.len / 2 || u > r.len / 2) return null; return r.h;
};
export const boExtraGround = {
  h(x, z, y) {
    if (x < BO.minX || x > BO.maxX || z < BO.minZ || z > BO.maxZ) return null;
    for (const d of BO_DECKS) if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ && y > d.y - 2.2) return d.y;
    for (const r of BO_RAMPS) {
      if (Math.abs(x - r.x) > r.len + r.w || Math.abs(z - r.z) > r.len + r.w) continue;
      const h = rampH(r, x, z); if (h === null) continue;
      const g = gridH(x, z); if (y > g + h - 1.4) return g + h;
    }
    return null;
  },
};
export function boArea(x, z) {
  if (inBay(x, z)) return 'Bahía Aurora';
  if (inR(BO_PORT, x, z, 6)) return 'Terminal de Contenedores';
  if (inR(BO_OCEAN, x, z, 12)) return 'Oceanario Boreal';
  if (x < -150 && x > -330 && z > BCZ[4] - 10 && z < BO_CITY.maxZ + 80) return 'Terminal de Ferris Aurora';
  if (inR(BO_CITY, x, z, 8)) {
    for (const p of PROMENADES) if (inR(p, x, z, 2)) return 'Bahía Aurora';
    return 'Puerto Aurora';
  }
  if (inR(BO_VILLAGE, x, z, 10)) return 'Villa Nieve';
  const h = gridH(x, z);
  if (h < BO_LAND_MIN) return z > -1500 ? 'Estrecho Boreal' : 'Mar Boreal';
  const dp = Math.hypot(x - BO_PEAK.x, z - BO_PEAK.z);
  if (dp < 70) return 'Pico Boreal';
  if (Math.hypot(x - BO_MIRADOR.x, z - BO_MIRADOR.z) < 60) return 'Mirador Boreal';
  for (const L of LAKES) if (Math.hypot(x - L.x, z - L.z) < L.r + 12) return L.name;
  const k = cellOf(x, z);
  if ((k >= 0 && PISTE[k]) || Math.hypot(x - BO_BASE.x, z - BO_BASE.z) < 60) return 'Estación Pico Boreal';
  return dp < 520 ? 'Bosque Boreal' : 'Isla Boreal';
}

// ---------------------------------------------------------------- spots the runtime fills
export const BO_SPOTS = {
  ferryIsland: { kiosk: [-232, -1327], arrive: [-240, -1335, Math.PI], car: [-262, -1345, -Math.PI / 2], dock: [-196, -1238, Math.PI] },
  ferryEs: { kiosk: [-446, -366], arrive: [-452, -372, -Math.PI / 2], car: [-484, -440, 0], dock: [-385, -350, -Math.PI / 2] },
  ferryMain: { kiosk: [34, -641], arrive: [36, -645, Math.PI], car: [70, -625, Math.PI / 2], dock: [44, -702, Math.PI] },
  hotels: [], shops: [], cafes: [], rental: null, gear: null, deck: null, wheel: null, lifts: {}, stands: [], stops: [], photo: [], port: [], ferryQueue: [],
};

// ---------------------------------------------------------------- terrain, roads, pistes, forest, markers
export function buildBoreal(scene, M, H) {
  const { mesh } = H;
  const R = seeded(8086);
  G.boMap = [];
  // ---- terrain mesh with vertex colours: snow everywhere, rock on the steep faces, ice, pavement, roads
  {
    const STEP = 2;
    const nx = Math.floor((GW - 1) / STEP) + 1, nz = Math.floor((GH - 1) / STEP) + 1;
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
    const C = (h) => new THREE.Color(h);
    const SNOW = C(0xf4f7fb), SNOW2 = C(0xdfe7f0), GROOM = C(0xfbfdff), ROCK = C(0x55585d), ICEC = C(0xbfd9ea), PAVE = C(0xc9ced4), ROAD = C(0x5b5e63), SEA = C(0x6f7a80), SHORE = C(0x8a8a86);
    const tc = new THREE.Color();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const gi = Math.min(GW - 1, i * STEP), gj = Math.min(GH - 1, j * STEP), k = gj * GW + gi;
      const x = BO.minX + gi * CELL, z = BO.minZ + gj * CELL, h = HG[k];
      const v = j * nx + i;
      pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
      uv[v * 2] = x / 6; uv[v * 2 + 1] = z / 6;
      const slope = Math.hypot(gridH(x + 2, z) - gridH(x - 2, z), gridH(x, z + 2) - gridH(x, z - 2)) / 4;
      const n = vnoise(x * 0.07, z * 0.07) * 0.035;
      if (h < BO_LAND_MIN) tc.copy(SEA);
      else if (ICE[k]) tc.copy(ICEC);
      else if (inR(BO_CITY, x, z, 1) || inR(BO_PORT, x, z, 1) || inR(BO_VILLAGE, x, z, 1)) tc.copy(PAVE).lerp(SNOW, 0.35);
      else if (PISTE[k]) { tc.copy(GROOM); if ((Math.floor((x * 0.7 + z) * 1.6) & 1) === 0) tc.offsetHSL(0, 0, -0.012); }
      else { tc.copy(SNOW).lerp(SNOW2, clamp(0.5 + fbm(x * 0.03, z * 0.03), 0, 1) * 0.6); if (h < 2.2 && shoreOf(x, z) < 25) tc.lerp(SHORE, 0.5); }
      if (slope > 0.85 && h > 0 && !PISTE[k]) tc.lerp(ROCK, smooth(0.85, 1.4, slope) * 0.85);
      tc.lerp(ROAD, ROADW[k] * 0.9);
      col[v * 3] = clamp(tc.r + n, 0, 1); col[v * 3 + 1] = clamp(tc.g + n, 0, 1); col[v * 3 + 2] = clamp(tc.b + n * 0.8, 0, 1);
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (pos[a * 3 + 1] < -5 && pos[b * 3 + 1] < -5 && pos[c * 3 + 1] < -5 && pos[d * 3 + 1] < -5) continue;
      idx.push(a, c, b, b, c, d);
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    tg.setIndex(idx); tg.computeVertexNormals();
    const grain = TX.concrete('#f6f6f6'); grain.repeat.set(1, 1);
    const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 0.9 }));
    terrain.receiveShadow = true; terrain.userData.noBatch = true;
    scene.add(terrain);
  }
  // ---- road ribbons (ploughed, a little snow at the edges), centre lines, snow banks
  {
    const rp = [], ru = [], ri = [], dp = [], bp = [];
    for (const pr of BO_PROFILES) {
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
      for (let s = 10; s < len - 10; s += 6) {
        const t0 = s / len, t1 = (s + 3) / len;
        const x0 = lerp(a.x, b.x, t0), z0 = lerp(a.z, b.z, t0), x1 = lerp(a.x, b.x, t1), z1 = lerp(a.z, b.z, t1);
        const y0 = hAt(t0) + 0.1, y1 = hAt(t1) + 0.1, w = 0.09;
        dp.push(x0 + px * w, y0, z0 + pz * w, x0 - px * w, y0, z0 - pz * w, x1 + px * w, y1, z1 + pz * w,
          x0 - px * w, y0, z0 - pz * w, x1 - px * w, y1, z1 - pz * w, x1 + px * w, y1, z1 + pz * w);
      }
      // ploughed snow banks along the verges outside the city
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      if (!inR(BO_CITY, mx, mz) && !inR(BO_PORT, mx, mz) && !inR(BO_VILLAGE, mx, mz)) {
        for (const side of [1, -1]) for (let s = 6; s < len - 6; s += 4) {
          const t0 = s / len, t1 = Math.min(1, (s + 4) / len);
          const o = side * (hw + 0.9), w = 0.7;
          const x0 = lerp(a.x, b.x, t0) + px * o, z0 = lerp(a.z, b.z, t0) + pz * o, x1 = lerp(a.x, b.x, t1) + px * o, z1 = lerp(a.z, b.z, t1) + pz * o;
          const y0 = hAt(t0), y1 = hAt(t1), top = 0.55;
          bp.push(x0 - px * w, y0, z0 - pz * w, x0, y0 + top, z0, x1 - px * w, y1, z1 - pz * w, x0, y0 + top, z0, x1, y1 + top, z1, x1 - px * w, y1, z1 - pz * w,
            x0, y0 + top, z0, x0 + px * w, y0, z0 + pz * w, x1, y1 + top, z1, x0 + px * w, y0, z0 + pz * w, x1 + px * w, y1, z1 + pz * w, x1, y1 + top, z1);
        }
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2));
    rg.setIndex(ri); rg.computeVertexNormals();
    const roadMat = M.asphalt.clone(); roadMat.color = new THREE.Color(0xe6eaf0);   // a cold, pale, salted asphalt
    G.boRoadMat = roadMat;
    const roads = new THREE.Mesh(rg, roadMat); roads.receiveShadow = true; roads.userData.noBatch = true; scene.add(roads);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, M.yellow); dm.userData.noBatch = true; scene.add(dm);
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.computeVertexNormals();
    const banks = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: 0xf2f5f9, roughness: 0.95 })); banks.receiveShadow = true; banks.userData.noBatch = true; scene.add(banks);
  }
  // ---- snowy pine forest (instanced): trunks + three tiers of needles, each capped with snow
  const pines = [];
  {
    let tries = 0;
    while (pines.length < 4200 && tries++ < 90000) {
      const x = BO.minX + R() * (BO.maxX - BO.minX), z = BO.minZ + R() * (BO.maxZ - BO.minZ);
      const h = gridH(x, z); if (h < 2.5 || h > 330) continue;
      if (fbm(x * 0.008 + 11, z * 0.008 - 4) < -0.18 + h * 0.0012) continue;    // clearings, thinner higher up
      if (shoreOf(x, z) < 18 || inR(BO_CITY, x, z, 25) || inR(BO_PORT, x, z, 20) || inR(BO_VILLAGE, x, z, 12) || inR(BO_OCEAN, x, z, 18)) continue;
      if (Math.hypot(x - BO_BASE.x, z - BO_BASE.z) < 70 || Math.hypot(x - BO_MIRADOR.x, z - BO_MIRADOR.z) < 45) continue;
      const k = cellOf(x, z); if (k < 0 || ROADW[k] > 0 || ICE[k]) continue;
      let clear = true;
      for (const T of TRAIL_PATHS) { for (let q = 0; q < T.length; q += 3) if (Math.abs(T[q].x - x) < 32 && Math.abs(T[q].z - z) < 32 && Math.hypot(T[q].x - x, T[q].z - z) < TRAILS[TRAIL_PATHS.indexOf(T)].w / 2 + 5) { clear = false; break; } if (!clear) break; }
      if (!clear) continue;
      for (const Lf of LIFTS) { const ax = Lf.a[0], az = Lf.a[1], bx = Lf.b[0], bz = Lf.b[1], L = Math.hypot(bx - ax, bz - az), t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (L * L), 0, 1); if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < 9) { clear = false; break; } }
      if (!clear) continue;
      const slope = Math.hypot(gridH(x + 2, z) - gridH(x - 2, z), gridH(x, z + 2) - gridH(x, z - 2)) / 4;
      if (slope > 1.1) continue;
      const s = 0.75 + R() * 0.7;
      pines.push({ x, y: h - 0.2, z, s, rot: R() * 6.28 });
      G.static.add({ minX: x - 0.35 * s, maxX: x + 0.35 * s, minZ: z - 0.35 * s, maxZ: z + 0.35 * s, minY: h - 1, maxY: h + 9 * s, prop: true });
    }
    G.boPines = pines;
    const trunk = new THREE.CylinderGeometry(0.16, 0.26, 2.2, 6); trunk.translate(0, 1.1, 0);
    const tiers = [];
    for (const [r, h, y] of [[2.1, 3.0, 2.0], [1.6, 2.6, 3.6], [1.0, 2.2, 5.1]]) {
      const c = new THREE.ConeGeometry(r, h, 7); c.translate(0, y + h / 2, 0); tiers.push([c, 0x1f3b2c]);
      const sc = new THREE.ConeGeometry(r * 0.72, h * 0.42, 7); sc.translate(0, y + h * 0.79, 0); tiers.push([sc, 0xf3f6fa]);
    }
    const merged = mergeColored(tiers);
    const mats = [new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })];
    const geos = [trunk, merged];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), pv = new THREE.Vector3();
    geos.forEach((g, gi) => {
      const im = new THREE.InstancedMesh(g, mats[gi], pines.length);
      pines.forEach((p, i) => { q.setFromAxisAngle(up, p.rot); sv.setScalar(p.s); pv.set(p.x, p.y, p.z); m4.compose(pv, q, sv); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; im.userData.noBatch = true;
      scene.add(im);
    });
  }
  // ---- piste markers: coloured poles down both edges, a sign at the top of each run, trail map boards
  {
    const poles = { green: [], blue: [], red: [], black: [] };
    TRAILS.forEach((T, ti) => {
      const P = TRAIL_PATHS[ti];
      for (let k = 4; k < P.length - 2; k += 9) {
        const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
        for (const s of [1, -1]) { const x = P[k].x + nx * s * (T.w / 2 + 0.5), z = P[k].z + nz * s * (T.w / 2 + 0.5); poles[T.diff].push([x, gridH(x, z), z]); }
      }
      const t0 = P[0], t1 = P[3];
      const sg = TX.sign(T.name.toUpperCase(), DIFF[T.diff].label, DIFF[T.diff].c, '#ffffff');
      const board = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.8), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.35 }));
      const ang = Math.atan2(t1.x - t0.x, t1.z - t0.z), ox = Math.cos(ang) * (T.w / 2 + 2), oz = -Math.sin(ang) * (T.w / 2 + 2);
      const bx = t1.x + ox, bz = t1.z + oz;
      board.position.set(bx, gridH(bx, bz) + 2.4, bz); board.rotation.y = ang + Math.PI; scene.add(board);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), new THREE.MeshStandardMaterial({ color: 0x333333 })); post.position.set(bx, gridH(bx, bz) + 1.1, bz); scene.add(post);
    });
    const pg = new THREE.CylinderGeometry(0.04, 0.04, 1.8, 5); pg.translate(0, 0.9, 0);
    const m4 = new THREE.Matrix4();
    for (const d in poles) {
      if (!poles[d].length) continue;
      const im = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: d === 'black' ? 0x111111 : new THREE.Color(DIFF[d].c), roughness: 0.5 }), poles[d].length);
      poles[d].forEach(([x, y, z], i) => im.setMatrixAt(i, m4.makeTranslation(x, y, z)));
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.userData.noBatch = true; scene.add(im);
    }
    // the park: kickers (wedges) and a box, built on the groomed snow
    const parkMat = new THREE.MeshStandardMaterial({ color: 0xfbfdff, roughness: 0.8 }), boxMat = new THREE.MeshStandardMaterial({ color: 0xe0592a, roughness: 0.5, metalness: 0.3 });
    for (const r of BO_RAMPS) {
      const g = new THREE.BufferGeometry(), N = 8, P_ = [], I = [];
      for (let i = 0; i <= N; i++) for (const v of [-r.w / 2, r.w / 2]) {
        const u = r.kind === 'kicker' ? -r.len + r.len * i / N : -r.len / 2 + r.len * i / N;
        const x = r.x + u * r.cos - v * r.sin, z = r.z + u * r.sin + v * r.cos, gy = gridH(x, z);
        const hh = r.kind === 'kicker' ? r.h * Math.pow(i / N, 1.6) : r.h;
        P_.push(x, gy + hh, z, x, gy - 0.3, z);
      }
      for (let i = 0; i < N; i++) { const a = i * 4; I.push(a, a + 4, a + 2, a + 2, a + 4, a + 6, a + 1, a + 3, a + 5, a + 3, a + 7, a + 5, a, a + 1, a + 4, a + 1, a + 5, a + 4, a + 2, a + 6, a + 3, a + 3, a + 6, a + 7); }
      const e = N * 4; I.push(e, e + 1, e + 2, e + 1, e + 3, e + 2);
      g.setAttribute('position', new THREE.Float32BufferAttribute(P_, 3)); g.setIndex(I); g.computeVertexNormals();
      const m = new THREE.Mesh(g, r.kind === 'kicker' ? parkMat : boxMat); m.castShadow = true; m.receiveShadow = true; m.userData.noBatch = true; scene.add(m);
    }
  }
  // ---- frozen-lake signs, the river footbridges: nothing to build (the ice is the terrain colour); quay walls of the bay
  {
    const wall = new THREE.MeshStandardMaterial({ map: TX.concrete('#9da3aa'), roughness: 0.9 });
    const segs = 48;
    for (let i = 0; i < segs; i++) {
      const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2, am = (a0 + a1) / 2;
      const x = BO_BAY.x + Math.cos(am) * (BO_BAY.r + 0.4), z = BO_BAY.z + Math.sin(am) * (BO_BAY.r + 0.4);
      if (z > BO_BAY.z + 20 && Math.abs(x - BO_BAY.x) < (BO_BAY.ch1 - BO_BAY.ch0) / 2 + 2) continue;   // the channel mouth
      const top = gridH(x + Math.cos(am) * 3, z + Math.sin(am) * 3);
      const len = 2 * Math.PI * BO_BAY.r / segs + 0.3;
      const w = mesh(new THREE.BoxGeometry(0.8, top + 5, len), wall, x, (top - 5) / 2, z, scene, false); w.rotation.y = -am;
    }
    for (const sx of [BO_BAY.ch0, BO_BAY.ch1]) { const zA = BO_BAY.z + BO_BAY.r * 0.6, zB = BO_CITY.maxZ + 4, top = gridH(sx + (sx < BO_BAY.x ? -3 : 3), (zA + zB) / 2); mesh(new THREE.BoxGeometry(0.8, top + 5, zB - zA), wall, sx, (top - 5) / 2, (zA + zB) / 2, scene, false); }
    // the city's sea wall
    const sz = BO_CITY.maxZ + 0.4;
    for (const [x0, x1] of [[BO_CITY.minX, BO_BAY.ch0], [BO_BAY.ch1, BO_PORT.maxX]]) mesh(new THREE.BoxGeometry(x1 - x0, 8, 0.8), wall, (x0 + x1) / 2, -2.2, sz, scene, false);
  }
}
function mergeColored(list) {
  const pos = [], nor = [], col = [], idx = []; let off = 0;
  for (const [g0, hex] of list) {
    const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals();
    const c = new THREE.Color(hex), p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); idx.push(off + i); }
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- minimap
export function drawBorealMap(ctx, P, s) {
  const step = 5;
  for (let z = BO.minZ; z < BO.maxZ; z += step) for (let x = BO.minX; x < BO.maxX; x += step) {
    const h = gridH(x, z);
    if (h <= BO_LAND_MIN) continue;
    const k = cellOf(x, z);
    let c;
    if (ICE[k]) c = '#a9cbe0';
    else if (PISTE[k]) c = '#ffffff';
    else if (inR(BO_CITY, x, z) || inR(BO_PORT, x, z) || inR(BO_VILLAGE, x, z)) c = '#b9bec5';
    else { const sh = clamp(h / 440, 0, 1); const g = Math.round(222 + sh * 33); c = `rgb(${g - 6},${g},${Math.min(255, g + 8)})`; }
    const [a, b] = P(x, z); ctx.fillStyle = c; ctx.fillRect(a, b, step * s + 0.6, step * s + 0.6);
  }
  // contour-ish shading of the forest
  ctx.fillStyle = 'rgba(40,80,60,0.55)';
  for (const p of G.boPines || []) { const [a, b] = P(p.x, p.z); ctx.fillRect(a - 0.8, b - 0.8, 1.6, 1.6); }
  // roads
  ctx.strokeStyle = '#555a61'; ctx.lineCap = 'round';
  for (const [ka, kb, hw] of BO_EDGES) { const a = NK[ka], b = NK[kb]; ctx.lineWidth = hw * 2 * s; const [ax, az] = P(a.x, a.z), [bx, bz] = P(b.x, b.z); ctx.beginPath(); ctx.moveTo(ax, az); ctx.lineTo(bx, bz); ctx.stroke(); }
  // pistes: a thin coloured centre line
  TRAILS.forEach((T, ti) => { ctx.strokeStyle = DIFF[T.diff].c; ctx.lineWidth = 2; ctx.beginPath(); TRAIL_PATHS[ti].forEach((p, i) => { const [a, b] = P(p.x, p.z); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); }); ctx.stroke(); });
  // lifts: dashed black lines
  ctx.strokeStyle = '#222'; ctx.lineWidth = 1.4; ctx.setLineDash([4, 3]);
  for (const L of LIFTS) { const [a, b] = P(L.a[0], L.a[1]), [c, d] = P(L.b[0], L.b[1]); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }
  ctx.setLineDash([]);
  // buildings (borealcity.js / borealski.js record their footprints)
  if (G.boMap) for (const [c, x0, z0, w, d] of G.boMap) { ctx.fillStyle = c; const [a, b] = P(x0, z0); ctx.fillRect(a, b, w * s, d * s); }
  // the summit
  const [px, pz] = P(BO_PEAK.x, BO_PEAK.z); ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.moveTo(px, pz - 6); ctx.lineTo(px + 5, pz + 4); ctx.lineTo(px - 5, pz + 4); ctx.closePath(); ctx.fill();
}
