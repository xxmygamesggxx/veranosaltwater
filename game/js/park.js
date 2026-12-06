// Isla Maravilla: the theme-park island in the strait west of Isla Boreal, joined to it by the Puente Maravilla.
//  - outside the gates: the bridge landing, the Avenida Maravilla, two car parks, the Gran Hotel Maravilla (north),
//    the Hotel Playa Faro on the south beach, a pier for the water shuttle
//  - inside the fence: Parque Maravilla. An entrance plaza and a shopping avenue lead to the Plaza Central and its
//    observation tower; from there paths fan out to the themed lands: Velocity Strip (north edge), Tierra Salvaje
//    (thrill rides), the west lake, Río Salvaje (water ride), Costa Coloso (giga coaster) and Pequeña Maravilla (kids)
// This module is world data + terrain only (like boreal.js); parkbuild.js adds the buildings, coasters.js /
// flatrides.js the rides, parklife.js runs the park.
import * as THREE from 'three';
import { G, seeded, clamp, lerp } from './game.js';
import * as TX from './textures.js';

export const PK = { minX: -2480, maxX: -1020, minZ: -2540, maxZ: -1310, cx: -1750, cz: -1925, rx: 712, rz: 598 };
export const PK_LAND_MIN = -0.35;
export const PK_Y = 3.5;                                                   // the park's ground level
export const PARK_IN = { minX: -2400, maxX: -1400, minZ: -2460, maxZ: -1420 };   // inside the fence
export const GATE = { x: -1400, z: -1925, w: 44 };                         // the opening in the east fence (turnstiles)
export const LAKE = { name: 'Lago Maravilla', x: -2150, z: -1790, r: 82 };
// the bridge: an arch over the strait between the two embankments (deck ends at the island's ground levels)
export const PK_BRIDGE = { axis: 'x', a0: -1066, a1: -735, c: -1925, halfW: 12, h: 12, name: 'Puente Maravilla', custom: true, y0: PK_Y, y1: 3.5 };
PK_BRIDGE.deckFn = (along) => { const b = PK_BRIDGE, t = (along - b.a0) / (b.a1 - b.a0); return lerp(b.y0, b.y1, t) + b.h * Math.sin(Math.PI * t); };
// outside the gates
export const LOTS = [
  { name: 'Aparcamiento Norte', minX: -1285, maxX: -1110, minZ: -2075, maxZ: -1945 },
  { name: 'Aparcamiento Sur', minX: -1285, maxX: -1110, minZ: -1905, maxZ: -1775 },
];
export const HOTELS = [
  { key: 'gran', name: 'Gran Hotel Maravilla', minX: -1285, maxX: -1110, minZ: -2300, maxZ: -2170, price: 320 },
  { key: 'faro', name: 'Hotel Playa Faro', minX: -1285, maxX: -1110, minZ: -1650, maxZ: -1500, price: 190 },
];
export const PIER = { minX: -1206, maxX: -1194, minZ: -1400, maxZ: -1330, y: 1.4 };
export const GATE_PLAZA = { minX: -1395, maxX: -1318, minZ: -1975, maxZ: -1875 };   // drop-off, bus stop, taxis, ticket booths
// attraction anchors (the rides' modules build around these): station entrance, footprint
export const ATTR = {
  velocity: { name: 'VERANO VELOCITY', zone: { minX: -2355, maxX: -1400, minZ: -2410, maxZ: -2205 }, entry: [-1560, -2380] },
  hybrid:   { name: 'VÍBORA', zone: { minX: -1875, maxX: -1720, minZ: -2190, maxZ: -1970 }, entry: [-1758, -2182] },
  tormenta: { name: 'TORMENTA', zone: { minX: -2290, maxX: -2025, minZ: -2075, maxZ: -1760 }, entry: [-2025, -1950] },
  coloso:   { name: 'COLOSO', zone: { minX: -2400, maxX: -1690, minZ: -1675, maxZ: -1580 }, entry: [-1747, -1680] },
  rio:      { name: 'RÍO SALVAJE', zone: { minX: -1980, maxX: -1858, minZ: -1858, maxZ: -1750 }, entry: [-1893, -1860] },
  raton:    { name: 'RATÓN FELIZ', zone: { minX: -1680, maxX: -1560, minZ: -1655, maxZ: -1603 }, entry: [-1635, -1660] },
};
export const PLAZA = { x: -1800, z: -1925, r: 56 };   // the Plaza Central (the observation tower stands in the middle)
const inR = (r, x, z, m = 0) => x >= r.minX - m && x <= r.maxX + m && z >= r.minZ - m && z <= r.maxZ + m;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const pkInR = inR;

// ---------------------------------------------------------------- the walking network (the park's paths)
// nodes {k, x, z}; edges [a, b, width]. Visitors route on it (parklife.js); the terrain paints it as paving.
export const WALK_NODES = [], WALK_EDGES = [];
const WK = {};
const wn = (k, x, z) => { WK[k] = { k, x, z, nb: [] }; WALK_NODES.push(WK[k]); };
const we = (a, b, w = 6) => { WALK_EDGES.push([a, b, w]); WK[a].nb.push(b); WK[b].nb.push(a); };
export const walkNode = (k) => WK[k];
{
  // outside: car parks and hotels to the gate plaza
  wn('o0', -1350, -1925); wn('pn', -1200, -1960); wn('ps', -1200, -1890); wn('h1', -1200, -2160); wn('h2', -1200, -1660); wn('pb', -1200, -1430);
  we('pn', 'o0', 5); we('ps', 'o0', 5); we('h1', 'pn', 5); we('h2', 'ps', 5); we('pb', 'h2', 5);
  // the gate, entrance plaza, avenue, Plaza Central (a ring round the tower)
  wn('g1', -1405, -1925); wn('e0', -1470, -1925); wn('a0', -1600, -1925);
  wn('c0', -1745, -1925); wn('c1', -1800, -1980); wn('c2', -1855, -1925); wn('c3', -1800, -1870);
  we('o0', 'g1', 12); we('g1', 'e0', 14); we('e0', 'a0', 12); we('a0', 'c0', 12);
  we('c0', 'c1', 8); we('c1', 'c2', 8); we('c2', 'c3', 8); we('c3', 'c0', 8);
  // Tierra Salvaje (thrill rides) and the Velocity Strip
  wn('n0', -1710, -1990); wn('n1', -1710, -2110); wn('n2', -1710, -2232);
  wn('r0', -1600, -2000); wn('r1', -1600, -2115); wn('r2', -1600, -2232);
  wn('v0', -1560, -2352); wn('v1', -1700, -2352);
  we('c1', 'n0', 7); we('n0', 'n1', 6); we('n1', 'n2', 6); we('a0', 'r0', 7); we('r0', 'r1', 6);   // (no r1–r2 walk: Velocity's brake run crosses there at rail height; the Strip is reached under the camelback)
  we('n0', 'r0', 6); we('n1', 'r1', 6); we('n2', 'r2', 6); we('r2', 'v0', 7); we('n2', 'v1', 6); we('v0', 'v1', 8);
  // Víbora (hybrid): its station is at the north end of its ground, reached from the Velocity Strip walk
  wn('hy', -1740, -2200); we('n2', 'hy', 6);   // (under Verano Velocity's camelback)
  // west: Tormenta and the lake
  wn('w0', -1950, -1925); wn('t0', -2015, -1950); wn('w1', -2058, -1868); wn('w2', -2080, -1700); wn('w3', -2160, -1690);
  we('c2', 'w0', 8); we('w0', 't0', 6); we('w0', 'w1', 6); we('w1', 'w2', 6); we('w2', 'w3', 5);
  // south: Río Salvaje and Coloso
  wn('s0', -1893, -1868); wn('s2', -1800, -1770); wn('s1', -1760, -1695); wn('s3', -1950, -1700);
  we('c3', 's0', 6); we('s0', 'w1', 6); we('c3', 's2', 7); we('s2', 's1', 7); we('s1', 's3', 6); we('s3', 'w2', 6);
  // Pequeña Maravilla (kids)
  wn('k0', -1640, -1862); wn('k1', -1560, -1785); wn('k2', -1640, -1712); wn('k3', -1630, -1675); wn('k4', -1480, -1712); wn('k5', -1480, -1620);
  we('a0', 'k0', 7); we('k0', 'k1', 6); we('k0', 'k2', 6); we('k1', 'k4', 6); we('k2', 'k3', 5); we('k4', 'k5', 6); we('k3', 'k5', 5); we('k2', 's2', 6);
}
export function walkRoute(a, b) {   // Dijkstra over the walk graph: list of node keys
  if (!WK[a] || !WK[b]) return null;
  const dist = { [a]: 0 }, prev = {}, open = new Set([a]);
  while (open.size) {
    let u = null, best = 1e18; for (const k of open) if (dist[k] < best) { best = dist[k]; u = k; }
    open.delete(u); if (u === b) break;
    for (const v of WK[u].nb) { const d = best + Math.hypot(WK[v].x - WK[u].x, WK[v].z - WK[u].z); if (d < (dist[v] ?? 1e18)) { dist[v] = d; prev[v] = u; open.add(v); } }
  }
  if (dist[b] === undefined) return null;
  const out = [b]; while (out[0] !== a) out.unshift(prev[out[0]]);
  return out;
}
export function nearestWalk(x, z) { let best = null, bd = 1e18; for (const n of WALK_NODES) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } } return best; }
// distance from a point to the nearest path centre line (and that path's half width)
export function pathDist(x, z) {
  let best = 1e9, hw = 0;
  for (const [a, b, w] of WALK_EDGES) {
    const A = WK[a], B = WK[b], vx = B.x - A.x, vz = B.z - A.z, t = clamp(((x - A.x) * vx + (z - A.z) * vz) / (vx * vx + vz * vz || 1), 0, 1);
    const d = Math.hypot(x - A.x - vx * t, z - A.z - vz * t); if (d < best) { best = d; hw = w / 2; }
  }
  const dp = Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.r;
  if (dp < best - hw) { best = Math.max(0, dp); hw = 0; }
  return [best, hw];
}

// ---------------------------------------------------------------- roads (cars)
export const PK_NODES = [], PK_EDGES = [];
const NK = {};
const node = (k, x, z) => { NK[k] = { k, x, z }; PK_NODES.push(NK[k]); };
const edge = (a, b, hw = 6.5) => { if (NK[a] && NK[b]) PK_EDGES.push([a, b, hw]); };
{
  node('b0', -1078, -1925); node('a1', -1190, -1925); node('j0', -1300, -1925); node('g0', -1352, -1925);
  node('n1', -1300, -2088); node('n2', -1300, -2236); node('s1', -1300, -1762); node('s2', -1300, -1575); node('s3', -1222, -1446);
  edge('b0', 'a1', 9); edge('a1', 'j0', 9); edge('j0', 'g0', 8);
  edge('j0', 'n1', 6.5); edge('n1', 'n2', 6.5); edge('j0', 's1', 6.5); edge('s1', 's2', 6.5); edge('s2', 's3', 6.5);
}
export const PK_LINK = ['b0', 'bw'];   // b0 joins Isla Boreal's road 'bw' over the bridge (world.js links the two graphs)
// blocks (pedestrian ground: not road)
export const PK_BLOCKS = [
  { ...PARK_IN, park: true }, { ...GATE_PLAZA, plaza: true },
  ...HOTELS.map((h) => ({ minX: h.minX, maxX: h.maxX, minZ: h.minZ, maxZ: h.maxZ, hotel: h.key })),
  ...LOTS.map((l) => ({ minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ, lot: true })),
];
export function pkOnBlock(x, z) { for (const b of PK_BLOCKS) if (inR(b, x, z)) return true; return false; }
export const PK_DECKS = [];    // {minX, maxX, minZ, maxZ, y}: the pier, station platforms
PK_DECKS.push({ ...PIER });

// ---------------------------------------------------------------- noise
function hash(i, j) {
  let h = Math.imul(i + 7717, 374761393) + Math.imul(j - 3313, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
}
function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s; }
// a rounded-rectangle island (superellipse, n = 4) with a slightly wobbly coast; metres inland (+) / out at sea (-)
function shoreOf(x, z) {
  const dx = (x - PK.cx) / PK.rx, dz = (z - PK.cz) / PK.rz, th = Math.atan2(dz, dx);
  const wob = 1 + 0.018 * Math.sin(3 * th + 1.3) + 0.012 * Math.sin(8 * th + 0.4) + 0.006 * Math.sin(19 * th + 2.2);
  const q = Math.pow(dx ** 4 + dz ** 4, 0.25);
  return (1 - q / wob) * 560;
}
export const pkShore = shoreOf;
// beaches: the south and west coasts are sand
const sandy = (x, z) => z > -1560 || x < -2330;
function rawHeight(x, z) {
  const s = shoreOf(x, z);
  if (s < 0) return Math.max(-14, s * 0.1 - 0.8);
  const beach = sandy(x, z) ? 46 : 18;
  let h = s < beach ? lerp(0.1, PK_Y, smooth(0, beach, s)) : PK_Y;
  h += fbm(x * 0.01 + 4.2, z * 0.01 - 1.7) * 0.5 * smooth(beach, beach + 80, s);   // the lawns roll a little
  return h;
}

// ---------------------------------------------------------------- height grid
const CELL = 2.5;
const GW = Math.round((PK.maxX - PK.minX) / CELL) + 1, GH = Math.round((PK.maxZ - PK.minZ) / CELL) + 1;
const HG = new Float32Array(GW * GH);
const ROADW = new Float32Array(GW * GH);   // 1 on a road
const PAVE = new Float32Array(GW * GH);    // 1 on a footpath / plaza
const SAND = new Uint8Array(GW * GH);
function gridH(x, z) {
  const fx = (x - PK.minX) / CELL, fz = (z - PK.minZ) / CELL;
  if (fx < 0 || fz < 0 || fx >= GW - 1 || fz >= GH - 1) return -9;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GW + i;
  return lerp(lerp(HG[k], HG[k + 1], u), lerp(HG[k + GW], HG[k + GW + 1], u), v);
}
const cellOf = (x, z) => { const i = Math.round((x - PK.minX) / CELL), j = Math.round((z - PK.minZ) / CELL); return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i; };
const flatW = (r, m) => (x, z) => smooth(m, 0, Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ)));
{
  // 1. raw terrain, then the flat zones: the park, gate plaza, car parks, hotels, the bridge embankment
  const FLAT = [PARK_IN, GATE_PLAZA, ...LOTS, ...HOTELS, { minX: -1100, maxX: -1060, minZ: -1940, maxZ: -1910 }];
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = PK.minX + i * CELL, z = PK.minZ + j * CELL, k = j * GW + i;
    let h = rawHeight(x, z);
    if (shoreOf(x, z) > 4) for (const r of FLAT) { const w = flatW(r, 30)(x, z); if (w > 0) h = lerp(h, PK_Y, w); }
    // the bridge embankment: a ramp of fill out to the abutment
    if (Math.abs(z - PK_BRIDGE.c) < PK_BRIDGE.halfW + 10 && x > -1100 && x < PK_BRIDGE.a0 + 6) h = Math.max(h, lerp(PK_Y, PK_Y - 1, smooth(PK_BRIDGE.halfW, PK_BRIDGE.halfW + 10, Math.abs(z - PK_BRIDGE.c))));
    // the lake: a bowl down to 3.5 m below the sea's level, grassy banks
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (dl < LAKE.r + 24) h = lerp(h, -3.6, smooth(LAKE.r + 24, LAKE.r - 4, dl));
    HG[k] = h;
    if (sandy(x, z) && shoreOf(x, z) < 50 && !inR(PARK_IN, x, z, 2) && !inR(HOTELS[1], x, z, -4)) SAND[k] = 1;
  }
  // 2. paths: paving along the walk graph, the Plaza Central, the entrance plaza
  for (const [a, b, w] of WALK_EDGES) {
    const A = WK[a], B = WK[b], len = Math.hypot(B.x - A.x, B.z - A.z);
    for (let s = 0; s <= len; s += 1.5) {
      const px = lerp(A.x, B.x, s / len), pz = lerp(A.z, B.z, s / len), rr = Math.ceil((w / 2 + 2) / CELL), ci = Math.round((px - PK.minX) / CELL), cj = Math.round((pz - PK.minZ) / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const d = Math.hypot(PK.minX + ii * CELL - px, PK.minZ + jj * CELL - pz), q = jj * GW + ii;
        PAVE[q] = Math.max(PAVE[q], smooth(w / 2 + 0.6, w / 2 - 0.4, d));
      }
    }
  }
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = PK.minX + i * CELL, z = PK.minZ + j * CELL, q = j * GW + i;
    const dp = Math.hypot(x - PLAZA.x, z - PLAZA.z);
    if (dp < PLAZA.r + 1) PAVE[q] = Math.max(PAVE[q], smooth(PLAZA.r + 1, PLAZA.r - 1, dp));
    if (inR(GATE_PLAZA, x, z) || inR({ minX: -1530, maxX: -1400, minZ: -1975, maxZ: -1875 }, x, z)) PAVE[q] = 1;   // gate plaza + entrance plaza
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 6 && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 1 && x > LAKE.x) PAVE[q] = Math.max(PAVE[q], 0.9);   // lakeside promenade
  }
  // 3. roads: flat at the park's level (the bridge end is part of it)
  const bestD = new Float32Array(GW * GH).fill(1e9), bestW = new Float32Array(GW * GH);
  for (const [ka, kb, hw] of PK_EDGES) {
    const a = NK[ka], b = NK[kb], len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 0; s <= len; s += 2) {
      const t = s / len, px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      const R = hw + 4, ci = Math.round((px - PK.minX) / CELL), cj = Math.round((pz - PK.minZ) / CELL), rr = Math.ceil(R / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const d = Math.hypot(PK.minX + ii * CELL - px, PK.minZ + jj * CELL - pz), k = jj * GW + ii;
        if (d < bestD[k]) { bestD[k] = d; bestW[k] = hw; }
      }
    }
  }
  for (let k = 0; k < HG.length; k++) {
    if (bestD[k] > 1e8) continue;
    const w = smooth(bestW[k] + 6, bestW[k] + 1, bestD[k]); if (w > 0) HG[k] = lerp(HG[k], PK_Y, w);
    ROADW[k] = smooth(bestW[k] + 0.6, bestW[k] - 0.4, bestD[k]);
    if (ROADW[k] > 0.5) { PAVE[k] = 0; SAND[k] = 0; }
  }
}
export function pkIn(x, z) { return x >= PK.minX && x <= PK.maxX && z >= PK.minZ && z <= PK.maxZ; }
export function pkHeight(x, z) { return gridH(x, z); }
export function pkSurface(x, z) { const k = cellOf(x, z); if (k < 0 || HG[k] < PK_LAND_MIN) return 'water'; if (ROADW[k] > 0.5) return 'road'; if (PAVE[k] > 0.5) return 'pave'; if (SAND[k]) return 'sand'; return 'grass'; }
export function pkOnSand(x, z) { const k = cellOf(x, z); return k >= 0 && SAND[k] === 1 && HG[k] > PK_LAND_MIN; }
// extra ground: the pier, station platforms, anything the rides register (each {minX..maxZ, y} or {h(x, z, y)})
export const PK_EXTRA = [];
export const pkExtraGround = {
  h(x, z, y) {
    if (x < PK.minX - 40 || x > PK.maxX + 40 || z < PK.minZ - 40 || z > PK.maxZ + 40) return null;
    for (const d of PK_DECKS) if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ && y > d.y - 2.2) return d.y;
    for (const e of PK_EXTRA) { const h = e.h(x, z, y); if (h !== null) return h; }
    return null;
  },
};
export function pkGround(x, z) { return gridH(x, z); }
export function pkArea(x, z) {
  if (x > PK_BRIDGE.a0 - 4 && x < PK_BRIDGE.a1 && Math.abs(z - PK_BRIDGE.c) < PK_BRIDGE.halfW + 2) return 'Puente Maravilla';
  if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 10) return LAKE.name;
  if (inR(PARK_IN, x, z)) {
    for (const k in ATTR) if (inR(ATTR[k].zone, x, z)) {
      if (k === 'velocity') return 'Velocity Strip';
      if (k === 'coloso') return 'Costa Coloso';
      if (k === 'tormenta') return 'Ojo de la Tormenta';
      if (k === 'rio') return 'Río Salvaje';
    }
    if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 12) return 'Plaza Central';
    if (x > -1700 && z > -1890) return 'Pequeña Maravilla';
    if (x > -1700 && z < -1985) return 'Tierra Salvaje';
    if (x > -1540) return 'Entrada Parque Maravilla';
    return 'Parque Maravilla';
  }
  for (const h of HOTELS) if (inR(h, x, z, 10)) return h.name;
  for (const l of LOTS) if (inR(l, x, z, 4)) return l.name;
  if (inR(GATE_PLAZA, x, z, 6)) return 'Puertas de Maravilla';
  const h = gridH(x, z);
  if (h < PK_LAND_MIN) return 'Estrecho Maravilla';
  if (pkOnSand(x, z)) return z > -1600 ? 'Playa Faro' : 'Playa Poniente';
  return 'Isla Maravilla';
}

// ---------------------------------------------------------------- spots the runtime fills
export const PK_SPOTS = { busStop: [-1372, -1952], taxi: [-1372, -1898], tickets: [], gate: [GATE.x, GATE.z], pier: [-1200, -1336], hotels: [], shops: [], food: [], toilets: [], firstAid: [], benches: [], photo: [], lamps: [] };

// ---------------------------------------------------------------- terrain mesh, roads, paths, the fence, the bridge, trees
export function buildMaravilla(scene, M, H) {
  const { mesh } = H;
  const R = seeded(5150);
  G.pkMap = [];
  // ---- terrain: lawn, flower beds, paving, sand, the sea bed
  {
    const STEP = 2;
    const nx = Math.floor((GW - 1) / STEP) + 1, nz = Math.floor((GH - 1) / STEP) + 1;
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
    const C = (h) => new THREE.Color(h);
    const GRASS = C(0x5f8f45), GRASS2 = C(0x76a356), PAVEC = C(0xd8c9ab), PAVE2 = C(0xc9b28e), SANDC = C(0xe4d3a1), SEA = C(0x6f7a80), ROAD = C(0x4a4e55), BANK = C(0x7c8d62), BED = C(0x6b5d4a);
    const tc = new THREE.Color();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const gi = Math.min(GW - 1, i * STEP), gj = Math.min(GH - 1, j * STEP), k = gj * GW + gi;
      const x = PK.minX + gi * CELL, z = PK.minZ + gj * CELL, h = HG[k], v = j * nx + i;
      pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
      uv[v * 2] = x / 6; uv[v * 2 + 1] = z / 6;
      const n = vnoise(x * 0.09, z * 0.09) * 0.03;
      if (h < PK_LAND_MIN) tc.copy(h > -3 && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 20 ? BANK : SEA);
      else if (SAND[k]) tc.copy(SANDC);
      else {
        tc.copy(GRASS).lerp(GRASS2, clamp(0.5 + fbm(x * 0.04, z * 0.04), 0, 1) * 0.7);
        // flower beds: bright patches in the lawns inside the park
        if (inR(PARK_IN, x, z) && fbm(x * 0.05 + 9, z * 0.05 - 3) > 0.42) tc.lerp(C([0xd2404d, 0xe0a420, 0xb04fc0, 0xe86aa0][Math.floor(hash(Math.floor(x / 9), Math.floor(z / 9)) * 4)]), 0.65);
      }
      const pv = PAVE[k];
      if (pv > 0) { tc.lerp((Math.floor(x / 3) + Math.floor(z / 3)) & 1 ? PAVEC : PAVE2, pv); }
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
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    tg.setIndex(idx); tg.computeVertexNormals();
    const grain = TX.concrete('#f2f2f2'); grain.repeat.set(1, 1);
    const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 0.92 }));
    terrain.receiveShadow = true; terrain.userData.noBatch = true; scene.add(terrain);
  }
  // ---- roads: asphalt ribbons with white edge lines and a dashed centre
  {
    const rp = [], ru = [], ri = [], dp = [];
    for (const [ka, kb, hw] of PK_EDGES) {
      const a = NK[ka], b = NK[kb], len = Math.hypot(b.x - a.x, b.z - a.z);
      const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len, px = -dz, pz = dx, base = rp.length / 3, steps = Math.max(2, Math.ceil(len / 6));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), y = gridH(x, z) + 0.06;
        rp.push(x + px * hw, y, z + pz * hw, x - px * hw, y, z - pz * hw); ru.push(0, t * len / 8, (2 * hw) / 8, t * len / 8);
        if (s < steps) { const q = base + s * 2; ri.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
      const line = (o, w, dash) => {
        for (let s = 4; s < len - 4; s += dash ? 7 : 4) {
          const s1 = Math.min(len - 4, s + (dash ? 3.5 : 4)); const x0 = a.x + dx * s + px * o, z0 = a.z + dz * s + pz * o, x1 = a.x + dx * s1 + px * o, z1 = a.z + dz * s1 + pz * o;
          const y0 = gridH(x0, z0) + 0.09, y1 = gridH(x1, z1) + 0.09;
          dp.push(x0 + px * w, y0, z0 + pz * w, x0 - px * w, y0, z0 - pz * w, x1 + px * w, y1, z1 + pz * w, x0 - px * w, y0, z0 - pz * w, x1 - px * w, y1, z1 - pz * w, x1 + px * w, y1, z1 + pz * w);
        }
      };
      line(0, 0.1, true); line(hw - 0.5, 0.08, false); line(-hw + 0.5, 0.08, false);
    }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); rg.setIndex(ri); rg.computeVertexNormals();
    const roads = new THREE.Mesh(rg, M.asphalt); roads.receiveShadow = true; roads.userData.noBatch = true; scene.add(roads);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 })); dm.userData.noBatch = true; scene.add(dm);
  }
  // ---- the fence round the park: dark green railings, one opening at the gate
  {
    const F = PARK_IN, rails = [];
    const run = (x0, z0, x1, z1) => rails.push([x0, z0, x1, z1]);
    run(F.minX, F.minZ, F.maxX, F.minZ); run(F.minX, F.maxZ, F.maxX, F.maxZ); run(F.minX, F.minZ, F.minX, F.maxZ);
    run(F.maxX, F.minZ, F.maxX, GATE.z - GATE.w / 2); run(F.maxX, GATE.z + GATE.w / 2, F.maxX, F.maxZ);
    const post = [], bar = [];
    for (const [x0, z0, x1, z1] of rails) {
      const L = Math.hypot(x1 - x0, z1 - z0);
      for (let s = 0; s <= L; s += 3) { const x = lerp(x0, x1, s / L), z = lerp(z0, z1, s / L); post.push([x, gridH(x, z), z]); }
      G.static.add({ minX: Math.min(x0, x1) - 0.15, maxX: Math.max(x0, x1) + 0.15, minZ: Math.min(z0, z1) - 0.15, maxZ: Math.max(z0, z1) + 0.15, minY: PK_Y - 2, maxY: PK_Y + 2.2 });
      for (let s = 0; s < L; s += 6) { const s1 = Math.min(L, s + 6), xm = lerp(x0, x1, (s + s1) / 2 / L), zm = lerp(z0, z1, (s + s1) / 2 / L); bar.push([xm, gridH(xm, zm), zm, s1 - s, x0 === x1]); }
    }
    const m4 = new THREE.Matrix4(), fm = new THREE.MeshStandardMaterial({ color: 0x1f4d3a, roughness: 0.55, metalness: 0.4 });
    const pg = new THREE.BoxGeometry(0.12, 2.1, 0.12); pg.translate(0, 1.05, 0);
    const pi = new THREE.InstancedMesh(pg, fm, post.length); post.forEach(([x, y, z], i) => pi.setMatrixAt(i, m4.makeTranslation(x, y, z))); pi.userData.noBatch = true; scene.add(pi);
    const bg = new THREE.BoxGeometry(1, 0.08, 0.06), bi = new THREE.InstancedMesh(bg, fm, bar.length * 3), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    bar.forEach(([x, y, z, L, alongZ], i) => { q.setFromAxisAngle(up, alongZ ? Math.PI / 2 : 0); for (let r = 0; r < 3; r++) { sv.set(L, 1, 1); pv.set(x, y + 0.35 + r * 0.75, z); m4.compose(pv, q, sv); bi.setMatrixAt(i * 3 + r, m4); } });
    bi.userData.noBatch = true; scene.add(bi);
  }
  // ---- the Puente Maravilla: a cable-stayed arch deck, two pylons, footways both sides
  buildBridgeMesh(scene, M);
  // ---- trees: round ornamental trees along the paths and in the lawns, pines on the north and east coasts, palms by the south beach
  {
    const leafy = [], pines = [], palms = [];
    const free = (x, z, r) => {
      const k = cellOf(x, z); if (k < 0 || HG[k] < 1.5 || ROADW[k] > 0 || PAVE[k] > 0.1) return false;
      for (const a in ATTR) if (inR(ATTR[a].zone, x, z, 4)) return false;
      if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 8 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 8) return false;
      for (const h of HOTELS) if (inR(h, x, z, 4)) return false;
      for (const l of LOTS) if (inR(l, x, z, 3)) return false;
      if (inR(GATE_PLAZA, x, z, 6) || inR(PIER, x, z, 8)) return false;
      if (Math.abs(z - PK_BRIDGE.c) < 30 && x > -1110) return false;
      // keep the thrill-ride and kids' plots clear (flatrides.js builds there)
      if (inR({ minX: -1700, maxX: -1420, minZ: -2250, maxZ: -1985 }, x, z) || inR({ minX: -1700, maxX: -1420, minZ: -1880, maxZ: -1430 }, x, z) || inR({ minX: -1540, maxX: -1400, minZ: -1990, maxZ: -1860 }, x, z)) return false;
      void r; return true;
    };
    // along the paths, alternating sides
    for (const [a, b, w] of WALK_EDGES) {
      const A = WK[a], B = WK[b], L = Math.hypot(B.x - A.x, B.z - A.z), nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L;
      for (let s = 8; s < L - 8; s += 13) for (const sd of [1, -1]) { const o = w / 2 + 2.6, x = lerp(A.x, B.x, s / L) + nx * o * sd, z = lerp(A.z, B.z, s / L) + nz * o * sd; if (free(x, z, 2)) leafy.push([x, gridH(x, z), z, 0.8 + R() * 0.4, R() * 6.28]); }
    }
    let tries = 0;
    while (leafy.length + pines.length + palms.length < 2600 && tries++ < 60000) {
      const x = PK.minX + R() * (PK.maxX - PK.minX), z = PK.minZ + R() * (PK.maxZ - PK.minZ);
      if (!free(x, z, 2)) continue;
      const s = shoreOf(x, z), inPark = inR(PARK_IN, x, z);
      if (s < 6) continue;
      if (SAND[cellOf(x, z)]) { if (z > -1600 && R() < 0.5) palms.push([x, gridH(x, z), z, 0.85 + R() * 0.35, R() * 6.28]); continue; }
      if (inPark) { if (fbm(x * 0.02 + 2, z * 0.02) > 0.05) leafy.push([x, gridH(x, z), z, 0.8 + R() * 0.5, R() * 6.28]); }
      else if (fbm(x * 0.012 - 5, z * 0.012 + 1) > -0.1) pines.push([x, gridH(x, z), z, 0.8 + R() * 0.6, R() * 6.28]);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    const inst = (geo, mat, list) => { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, s, r], i) => { q.setFromAxisAngle(up, r); sv.setScalar(s); pv.set(x, y - 0.1, z); m4.compose(pv, q, sv); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; im.userData.noBatch = true; scene.add(im); };
    const trunk = new THREE.CylinderGeometry(0.14, 0.22, 2.6, 6); trunk.translate(0, 1.3, 0);
    const crown = new THREE.IcosahedronGeometry(1.9, 1); crown.translate(0, 3.9, 0);
    inst(trunk, new THREE.MeshStandardMaterial({ color: 0x5a4130, roughness: 1 }), leafy);
    inst(crown, new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.85, flatShading: true }), leafy);
    const pt = new THREE.CylinderGeometry(0.16, 0.26, 2.2, 6); pt.translate(0, 1.1, 0);
    const pc = new THREE.ConeGeometry(2.0, 6.5, 7); pc.translate(0, 5, 0);
    inst(pt, new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }), pines); inst(pc, new THREE.MeshStandardMaterial({ color: 0x1f3b2c, roughness: 0.9 }), pines);
    const palmT = new THREE.CylinderGeometry(0.13, 0.22, 7, 6); palmT.translate(0, 3.5, 0);
    const fr = []; for (let a = 0; a < 7; a++) { const f = new THREE.BoxGeometry(0.5, 0.06, 3.2); f.translate(0, 0, 1.5); f.rotateX(0.45); f.rotateY(a / 7 * Math.PI * 2); f.translate(0, 7, 0); fr.push(f); }
    const frond = mergeGeos(fr);
    inst(palmT, new THREE.MeshStandardMaterial({ color: 0x8a6d4a, roughness: 1 }), palms); inst(frond, new THREE.MeshStandardMaterial({ color: 0x3e8a3a, roughness: 0.8, side: THREE.DoubleSide }), palms);
    for (const [x, y, z, s] of [...leafy, ...pines, ...palms]) G.static.add({ minX: x - 0.3 * s, maxX: x + 0.3 * s, minZ: z - 0.3 * s, maxZ: z + 0.3 * s, minY: y - 1, maxY: y + 7 * s, prop: true });
    G.pkTrees = { leafy, pines, palms };
  }
  // ---- lamp posts along the paths and roads (their heads glow at night: parklife.js turns them up)
  {
    const lamps = [];
    for (const [a, b, w] of WALK_EDGES) {
      const A = WK[a], B = WK[b], L = Math.hypot(B.x - A.x, B.z - A.z), nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L;
      for (let s = 6; s < L - 4; s += 24) { const x = lerp(A.x, B.x, s / L) + nx * (w / 2 + 0.7), z = lerp(A.z, B.z, s / L) + nz * (w / 2 + 0.7); lamps.push([x, gridH(x, z), z]); }
    }
    for (const [ka, kb, hw] of PK_EDGES) {
      const a = NK[ka], b = NK[kb], L = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
      for (let s = 10; s < L - 6; s += 30) for (const sd of [1, -1]) { const x = lerp(a.x, b.x, s / L) + nx * (hw + 1.2) * sd, z = lerp(a.z, b.z, s / L) + nz * (hw + 1.2) * sd; lamps.push([x, gridH(x, z), z]); }
    }
    const post = new THREE.CylinderGeometry(0.07, 0.1, 4.4, 6); post.translate(0, 2.2, 0);
    const head = new THREE.SphereGeometry(0.32, 10, 8); head.translate(0, 4.6, 0);
    const m4 = new THREE.Matrix4();
    const pi = new THREE.InstancedMesh(post, new THREE.MeshStandardMaterial({ color: 0x1f2a33, roughness: 0.5, metalness: 0.5 }), lamps.length);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffd08a, emissiveIntensity: 0.2 });
    const hi = new THREE.InstancedMesh(head, lampMat, lamps.length);
    lamps.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); pi.setMatrixAt(i, m4); hi.setMatrixAt(i, m4); G.static.add({ minX: x - 0.12, maxX: x + 0.12, minZ: z - 0.12, maxZ: z + 0.12, minY: y, maxY: y + 4.8, prop: true }); });
    pi.userData.noBatch = true; hi.userData.noBatch = true; scene.add(pi); scene.add(hi);
    G.pkLampMat = lampMat; PK_SPOTS.lamps = lamps;
  }
}
function mergeGeos(list) {
  const pos = [], nor = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
// The Puente Maravilla: 330 m across the strait. A four-lane deck with a footway each side, an arch rising 12 m
// mid-span (for ships), two white H-pylons with fans of stay cables, piers down into the sea.
function buildBridgeMesh(scene, M) {
  const b = PK_BRIDGE, hw = b.halfW, N = 110, foot = 3.2;
  const root = new THREE.Group(); scene.add(root);
  const pos = [], uv = [], idx = [], fp = [], fi = [], gp = [], gi = [];
  for (let i = 0; i <= N; i++) {
    const x = lerp(b.a0, b.a1, i / N), y = b.deckFn(x);
    pos.push(x, y + 0.02, b.c - hw + foot, x, y + 0.02, b.c + hw - foot); uv.push(x / 8, 0, x / 8, (2 * (hw - foot)) / 8);
    for (const s of [-1, 1]) { const z0 = b.c + s * (hw - foot), z1 = b.c + s * hw; fp.push(x, y + 0.2, z0, x, y + 0.2, z1); }
    gp.push(x, y - 0.05, b.c - hw - 0.5, x, y - 0.05, b.c + hw + 0.5, x, y - 2.2, b.c - hw - 0.5, x, y - 2.2, b.c + hw + 0.5);
    if (i < N) {
      const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      for (let s = 0; s < 2; s++) { const q = i * 4 + s * 2; fi.push(q, q + 4, q + 1, q + 1, q + 4, q + 5); }
      const g = i * 4; gi.push(g + 2, g + 6, g + 3, g + 3, g + 6, g + 7, g, g + 2, g + 4, g + 2, g + 6, g + 4, g + 1, g + 5, g + 3, g + 3, g + 5, g + 7);
    }
  }
  const mk = (p, ix, mat, u) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (u) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; m.userData.noBatch = true; root.add(m); return m; };
  mk(pos, idx, M.asphalt, uv);
  const white = new THREE.MeshStandardMaterial({ color: 0xeef0f2, roughness: 0.6, metalness: 0.1 });
  mk(fp, fi, new THREE.MeshStandardMaterial({ color: 0xb7b2a8, roughness: 0.9 }));
  mk(gp, gi, new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.8, side: THREE.DoubleSide }));
  // lane markings
  const lm = []; const lmat = new THREE.MeshBasicMaterial({ color: 0xf3f3ef });
  for (const off of [-4.4, 0, 4.4]) for (let x = b.a0 + 3; x < b.a1 - 4; x += off === 0 ? 2 : 8) {
    const x1 = x + (off === 0 ? 2 : 3.5), y0 = b.deckFn(x) + 0.05, y1 = b.deckFn(x1) + 0.05, w = off === 0 ? 0.09 : 0.07, z = b.c + off;
    lm.push(x, y0, z - w, x, y0, z + w, x1, y1, z - w, x, y0, z + w, x1, y1, z + w, x1, y1, z - w);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lm, 3)); const lmesh = new THREE.Mesh(lg, lmat); lmesh.userData.noBatch = true; root.add(lmesh);
  // railings (with colliders) and a kerb between road and footway
  const railM = new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.5, metalness: 0.6 });
  for (const s of [-1, 1]) for (let i = 0; i < 30; i++) {
    const x0 = lerp(b.a0, b.a1, i / 30), x1 = lerp(b.a0, b.a1, (i + 1) / 30), y0 = b.deckFn(x0), y1 = b.deckFn(x1), L = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
    for (const [zz, hh, th] of [[b.c + s * (hw - 0.1), 1.15, 0.07], [b.c + s * (hw - foot), 0.22, 0.25]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(L, th, th), zz === b.c + s * (hw - 0.1) ? railM : white);
      r.position.set((x0 + x1) / 2, (y0 + y1) / 2 + hh, zz); r.rotation.z = ang; r.userData.noBatch = true; root.add(r);
    }
    G.static.add({ minX: x0, maxX: x1, minZ: b.c + s * (hw - 0.1) - 0.1, maxZ: b.c + s * (hw - 0.1) + 0.1, minY: Math.min(y0, y1) - 0.2, maxY: Math.max(y0, y1) + 1.2 });
  }
  // two H-pylons, stay cables to the deck edges, piers
  const cableM = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.4, metalness: 0.7 });
  for (const t of [0.3, 0.7]) {
    const px = lerp(b.a0, b.a1, t), py = b.deckFn(px), top = py + 46;
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.2, top + 12, 2.2), white); leg.position.set(px, (top - 12) / 2, b.c + s * (hw + 1.6)); leg.castShadow = true; root.add(leg);
      G.static.add({ minX: px - 1.1, maxX: px + 1.1, minZ: b.c + s * (hw + 1.6) - 1.1, maxZ: b.c + s * (hw + 1.6) + 1.1, minY: -12, maxY: top });
      for (let k = 1; k <= 7; k++) for (const dir of [-1, 1]) {
        const ax = px + dir * k * 14, ay = b.deckFn(ax) + 0.3, az = b.c + s * (hw - 0.3), bx = px, by = top - 2 - k * 2.2, bz = b.c + s * (hw + 1.6);
        const L = Math.hypot(bx - ax, by - ay, bz - az), c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, L, 4), cableM);
        c.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); c.lookAt(bx, by, bz); c.rotateX(Math.PI / 2); c.userData.noBatch = true; root.add(c);
      }
    }
    for (const yy of [top - 1, py + 9]) { const beam = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 2 * hw + 5.4), white); beam.position.set(px, yy, b.c); root.add(beam); }
    const pier = new THREE.Mesh(new THREE.BoxGeometry(6, 14, 2 * hw + 8), new THREE.MeshStandardMaterial({ color: 0x8c9196, roughness: 0.9 })); pier.position.set(px, -12 + 7 - 1.5, b.c); root.add(pier);
  }
  for (let x = b.a0 + 20; x < b.a1 - 15; x += 34) { if (Math.abs(x - lerp(b.a0, b.a1, 0.3)) < 12 || Math.abs(x - lerp(b.a0, b.a1, 0.7)) < 12) continue; const y = b.deckFn(x); const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, y + 12, 10), new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.85 })); col.position.set(x, (y - 2.2 - 12) / 2, b.c); root.add(col); }
  // name boards at each end
  const sg = TX.sign('PUENTE MARAVILLA', 'PARQUE MARAVILLA ⟷ ISLA BOREAL', '#1b4f8a', '#ffffff');
  for (const [x, rot] of [[b.a0 + 8, -Math.PI / 2], [b.a1 - 8, Math.PI / 2]]) {
    const y = b.deckFn(x);
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.4), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.4, side: THREE.DoubleSide }));
    bd.position.set(x, y + 7, b.c); bd.rotation.y = rot; root.add(bd);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 7, 0.3), railM); p.position.set(x, y + 3.5, b.c + s * 6.8); root.add(p); }
  }
  G.pkMap.push(['#c9ccd2', b.a0, b.c - hw, b.a1 - b.a0, 2 * hw]);
}

// ---------------------------------------------------------------- minimap
export function drawParkMap(ctx, P, s) {
  const step = 5;
  for (let z = PK.minZ; z < PK.maxZ; z += step) for (let x = PK.minX; x < PK.maxX; x += step) {
    const h = gridH(x, z); if (h <= PK_LAND_MIN) continue;
    const k = cellOf(x, z);
    const c = ROADW[k] > 0.5 ? '#5a5f66' : PAVE[k] > 0.5 ? '#e3d4b4' : SAND[k] ? '#ead9a6' : inR(PARK_IN, x, z) ? '#7bb05f' : '#86b56b';
    const [a, b] = P(x, z); ctx.fillStyle = c; ctx.fillRect(a, b, step * s + 0.6, step * s + 0.6);
  }
  ctx.strokeStyle = '#1f4d3a'; ctx.lineWidth = 1.2; const [fx0, fz0] = P(PARK_IN.minX, PARK_IN.minZ); ctx.strokeRect(fx0, fz0, (PARK_IN.maxX - PARK_IN.minX) * s, (PARK_IN.maxZ - PARK_IN.minZ) * s);
  if (G.pkMap) for (const [c, x0, z0, w, d] of G.pkMap) { ctx.fillStyle = c; const [a, b] = P(x0, z0); ctx.fillRect(a, b, w * s, d * s); }
}
