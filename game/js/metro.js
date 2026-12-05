// Gran Solana: one giant horseshoe island wrapped around Verano International from the west, south and
// east (the north side stays open toward the mainland). Three bridges: Westway (mainland west shore),
// Eastway (mainland east shore) and the Solana Bridge (south off the airport island).
// City districts (densest next to the airport), enterable skyscrapers, the Columna del Sol monument,
// the Solana Motor Circuit, Gran Playa + Playa Marina, the cruise terminal and Solana National Park
// with its mesa, waterfall and show cave. This module is world data + meshes only; solana.js runs it.
import * as THREE from 'three';
import { G, seeded, clamp, lerp } from './game.js';
import * as TX from './textures.js';
import { A, instanceModel } from './assets.js';
import { buildCityBlocks } from './cityblocks.js';

export const SOL = { minX: -880, maxX: 1010, minZ: 80, maxZ: 1520 };
// union of overlapping rectangles: west arm, south section, south-east section, east arm
const RECTS = [[-820, -300, 100, 1400], [-500, 500, 580, 1400], [300, 960, 580, 1440], [300, 540, 120, 780]];
export const PARK = { minX: -900, maxX: -440, minZ: 750, maxZ: 1520 };
export const MESA = { x: -620, z: 1140, r0: 68, r1: 92, h: 34 };
export const CAVE = { minX: -652, maxX: -588, minZ: 1118, maxZ: 1196 };
export const CAVE_IN = { minX: -628, maxX: -612, minZ: 1192, maxZ: 1240 };
export const POOL = { x: -530, z: 1140, r: 17 };
export const LAKES = [{ x: -560, z: 900, r: 45 }, { x: -745, z: 1330, r: 34 }, { x: -705, z: 960, r: 22 }];
const RIVER = [[-530, 1140], [-516, 1060], [-530, 985], [-560, 935]];
export const MONUMENT = { x: 0, z: 990, minX: -103, maxX: 103, minZ: 847, maxZ: 1133 };
export const TRACKZONE = { minX: 545, maxX: 975, minZ: 965, maxZ: 1300 };
export const BEACH = { minX: 460, maxX: 1000, minZ: 1356, maxZ: 1520 };
export const CRUISE = { minX: 870, maxX: 1000, minZ: 690, maxZ: 860 };
export const MARINA_S = { minX: 305, maxX: 455, minZ: 1440, maxZ: 1505 };
// decks run 6 m onto the Gran Solana shore: ending at the waterline left a gap cars fell into
export const SOL_BRIDGES = [
  { axis: 'x', a0: -311, a1: -175, c: 140, halfW: 7, h: 7, name: 'Westway Bridge' },
  { axis: 'x', a0: 175, a1: 311, c: 140, halfW: 7, h: 7, name: 'Eastway Bridge' },
  { axis: 'z', a0: 488, a1: 591, c: 200, halfW: 7, h: 6, name: 'Solana Bridge' },
];
const LANDINGS = [[-305, 140], [305, 140], [200, 585], [975, 775], [380, 1440]];
const XL = [-790, -700, -610, -520, -430, -330, -220, -110, 0, 110, 200, 330, 420, 510, 620, 730, 840, 930];
const ZL = [140, 240, 340, 440, 540, 640, 740, 840, 940, 1040, 1140, 1240, 1340];
const HW = 7;
const inR = (r, x, z) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- noise
function hash(i, j) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
}
function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s; }

// ---------------------------------------------------------------- land shape
function rectSdf(r, x, z) {
  const dx = Math.max(r[0] - x, x - r[1]), dz = Math.max(r[2] - z, z - r[3]);
  if (dx <= 0 && dz <= 0) return Math.max(dx, dz);
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
}
// how far inside the coastline a point is (negative = out at sea)
export function landDepth(x, z) {
  let d = Infinity;
  for (const r of RECTS) { const s = rectSdf(r, x, z); if (s < d) d = s; }
  if (d > 60) return -d;
  let n = fbm(x * 0.011 + 5.3, z * 0.011 - 2.1) * 15 + vnoise(x * 0.05, z * 0.05) * 3;
  for (const [lx, lz] of LANDINGS) { const q = Math.hypot(x - lx, z - lz); if (q < 95) n *= smooth(35, 95, q); }
  if (x > 250 && z < 185) n = Math.max(n, 0);   // never grow toward Saltwater Island
  return -(d + n);
}
const beachy = (x, z) => (x > 450 && z > 1300) || (x < -700 && z > 1250 && z < 1400);
function parkW(x, z) { return smooth(0, 55, Math.min(-440 - x, z - 750)); }
function riverDist(x, z) {
  let best = Infinity;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az] = RIVER[i], [bx, bz] = RIVER[i + 1];
    const vx = bx - ax, vz = bz - az, t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
  }
  return best;
}
export function mesaH(x, z) {
  const md = Math.hypot(x - MESA.x, z - MESA.z);
  return MESA.h * smooth(MESA.r1, MESA.r0, md + vnoise(x * 0.06, z * 0.06) * 5);
}
function rawHeight(x, z) {
  const dep = landDepth(x, z);
  let h;
  if (dep < 0) h = Math.max(-9, -1.0 + dep * 0.12);
  else h = Math.min(0, beachy(x, z) ? -1.0 + dep * 0.035 : -1.2 + dep * 0.15);
  const pk = parkW(x, z);
  if (pk > 0 && dep > 0) {
    h += pk * (fbm(x * 0.0065 + 1.7, z * 0.0065 + 8.2) * 0.5 + 0.42) * 19 * smooth(10, 60, dep);
    h = Math.max(h, mesaH(x, z));
    for (const L of LAKES) { const d = Math.hypot(x - L.x, z - L.z); if (d < L.r + 14) h = lerp(h, -3.5, smooth(L.r + 14, L.r - 4, d)); }
    const dp = Math.hypot(x - POOL.x, z - POOL.z);
    if (dp < POOL.r + 10) h = lerp(h, -3, smooth(POOL.r + 10, POOL.r - 3, dp));
    const dr = riverDist(x, z);
    if (dr < 14) h = lerp(h, -2.2, smooth(12, 4, dr));
  }
  return h;
}

// ---------------------------------------------------------------- road graph
export const SOL_NODES = [];    // {k, x, z, park?}
export const SOL_EDGES = [];    // [kA, kB, halfW]
const NK = {};
const node = (k, x, z, extra) => { NK[k] = { k, x, z, ...extra }; SOL_NODES.push(NK[k]); return k; };
const edge = (a, b, hw = HW) => SOL_EDGES.push([a, b, hw]);
const excluded = (x, z) => (x < -440 && z > 745) || inR(MONUMENT, x, z) || inR(TRACKZONE, x, z) || inR(CRUISE, x, z);
const gk = (i, j) => `g${i},${j}`;
{
  for (let i = 0; i < XL.length; i++) for (let j = 0; j < ZL.length; j++) {
    const x = XL[i], z = ZL[j];
    if (landDepth(x, z) >= 18 && !excluded(x, z)) node(gk(i, j), x, z);
  }
  const segOk = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s <= len; s += 10) { const t = s / len, x = lerp(ax, bx, t), z = lerp(az, bz, t); if (landDepth(x, z) < 11 || excluded(x, z)) return false; }
    return true;
  };
  for (let i = 0; i < XL.length; i++) for (let j = 0; j < ZL.length; j++) {
    const a = NK[gk(i, j)]; if (!a) continue;
    const r = NK[gk(i + 1, j)], d = NK[gk(i, j + 1)];
    if (r && segOk(a.x, a.z, r.x, r.z)) edge(a.k, r.k);
    if (d && segOk(a.x, a.z, d.x, d.z)) edge(a.k, d.k);
  }
  // Solana National Park: a scenic loop road + the cave spur
  const P = [['pk1', -620, 830], ['pk2', -765, 900], ['pk3', -785, 1060], ['pk4', -772, 1280], ['pk5', -620, 1330], ['pk6', -500, 1290], ['pk7', -482, 1060], ['pk8', -498, 880]];
  for (const [k, x, z] of P) node(k, x, z, { park: true });
  for (let i = 0; i < P.length; i++) edge(P[i][0], P[(i + 1) % P.length][0], 6);
  node('pkC', -620, 1272, { park: true }); edge('pk5', 'pkC', 6);
  const near = (x, z) => SOL_NODES.find((n) => n.x === x && n.z === z);
  if (near(-610, 740)) edge(near(-610, 740).k, 'pk1', 6);
  if (near(-430, 1240)) edge('pk6', near(-430, 1240).k, 6);
  if (near(-430, 1040)) edge('pk7', near(-430, 1040).k, 6);
  // the racetrack's spectator car park
  node('trk', 730, 992); if (near(730, 940)) edge(near(730, 940).k, 'trk');
}
const nodeAt = (x, z) => SOL_NODES.find((n) => n.x === x && n.z === z);
// where the bridges meet the city grid (world.js links these to the mainland / airport nodes)
export const SOL_LINKS = { west: nodeAt(-330, 140)?.k, east: nodeAt(330, 140)?.k, south: nodeAt(200, 640)?.k };

// ---------------------------------------------------------------- districts + city blocks
export const DISTRICT_NAMES = {
  fin: 'Financial District', down: 'Downtown Solana', water: 'Solana Waterfront', hotel: 'Hotel Row', bazaar: 'Gran Bazaar',
  garden: 'Palm Gardens', commerce: 'Commerce Park', lux: 'Costa Dorada', circuit: 'Circuit District', torres: 'Las Torres',
  westwood: 'Westwood', park: 'Solana National Park', track: 'Solana Motor Circuit', monument: 'Monument Plaza',
  cruise: 'Solana Cruise Terminal', beach: 'Gran Playa', marina: 'Playa Marina',
};
export function solDistrict(x, z) {
  if (x < -440 && z > 745) return 'park';
  if (inR(TRACKZONE, x, z)) return 'track';
  if (inR(MONUMENT, x, z)) return 'monument';
  if (inR(CRUISE, x, z)) return 'cruise';
  if (x >= 455 && z > 1350) return 'beach';
  if (x >= 290 && x < 455 && z > 1375) return 'marina';
  if (x > 290 && z < 590) return z < 345 ? 'fin' : 'down';
  if (x >= -300 && x <= 300) { if (z < 720) return 'water'; if (z < 850) return 'hotel'; if (z < 1150) return 'bazaar'; return 'garden'; }
  if (x > 300) { if (z < 1000) return x < 600 ? 'commerce' : 'lux'; return 'circuit'; }
  return x > -560 ? 'torres' : 'westwood';
}
export const SOL_BLOCKS = [];
const BLOCK_IDX = {};
{
  const has = (a, b) => SOL_EDGES.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
  for (let i = 0; i < XL.length - 1; i++) for (let j = 0; j < ZL.length - 1; j++) {
    const a = gk(i, j), b = gk(i + 1, j), c = gk(i, j + 1), d = gk(i + 1, j + 1);
    if (!NK[a] || !NK[b] || !NK[c] || !NK[d]) continue;
    if (!has(a, b) || !has(a, c) || !has(b, d) || !has(c, d)) continue;
    const blk = { minX: XL[i] + HW, maxX: XL[i + 1] - HW, minZ: ZL[j] + HW, maxZ: ZL[j + 1] - HW, i, j };
    blk.district = solDistrict((blk.minX + blk.maxX) / 2, (blk.minZ + blk.maxZ) / 2);
    // the Prestige Autohaus supercar showroom takes this whole block (supercars.js builds it)
    if (blk.minX < 465 && blk.maxX > 465 && blk.minZ < 790 && blk.maxZ > 790) blk.reserved = 'showroom';
    BLOCK_IDX[i + ',' + j] = blk;
    SOL_BLOCKS.push(blk);
  }
}
function lineIdx(arr, v) { for (let i = 0; i < arr.length - 1; i++) if (v >= arr[i] && v < arr[i + 1]) return i; return -1; }
export function solOnBlock(x, z) {
  const i = lineIdx(XL, x), j = lineIdx(ZL, z);
  if (i < 0 || j < 0) return false;
  const b = BLOCK_IDX[i + ',' + j];
  return !!b && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

// ---------------------------------------------------------------- racetrack centreline
export const TRACK = { pts: [], hw: 8, len: 0, entry: [760, 1031], pitZ: 1063 };
{
  const C = [[600, 1040], [880, 1040], [915, 1072], [912, 1120], [860, 1150], [762, 1150], [730, 1180], [762, 1212], [898, 1215], [916, 1250], [880, 1272], [620, 1272], [590, 1242], [588, 1068]];
  const n = C.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = C[(i - 1 + n) % n], p1 = C[i], p2 = C[(i + 1) % n], p3 = C[(i + 2) % n];
    const seg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), steps = Math.max(2, Math.round(seg / 4));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  TRACK.pts = out;
  let L = 0; TRACK.cum = [0];
  for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); TRACK.cum.push(L); }
  TRACK.len = L;
}
function trackDist(x, z) {
  let best = Infinity; const P = TRACK.pts;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; const vx = b[0] - a[0], vz = b[1] - a[1]; const t = clamp(((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz), 0, 1); best = Math.min(best, Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t)); }
  return best;
}

// ---------------------------------------------------------------- enterable skyscrapers (elevators + floors)
export const TOWERS = [
  { key: 'sky', name: 'Solana Sky Tower', cx: 375, cz: 290, w: 40, d: 40, H: 236, door: '+z',
    floors: [{ y: 0.15, name: 'Lobby', kind: 'lobby' }, { y: 32, name: 'Floor 8 — Meridian Capital', kind: 'office' }, { y: 80, name: 'Floor 20 — Trading Floor', kind: 'office' },
      { y: 140, name: 'Floor 35 — Sky Residences', kind: 'apartment' }, { y: 200, name: 'Floor 50 — Cloud Lounge', kind: 'restaurant' }, { y: 236, name: 'Observation Deck', kind: 'roof' }] },
  { key: 'res', name: 'Torre Laguna Residences', cx: 465, cz: 490, w: 34, d: 34, H: 148, door: '-x',
    floors: [{ y: 0.15, name: 'Lobby', kind: 'lobby' }, { y: 40, name: 'Floor 10 — Offices', kind: 'office' }, { y: 88, name: 'Floor 22 — Apartments', kind: 'apartment' },
      { y: 120, name: 'Floor 30 — Penthouse', kind: 'apartment' }, { y: 148, name: 'Roof Terrace', kind: 'roof' }] },
  { key: 'hotel', name: 'Hotel Meridian Solana', cx: 55, cz: 790, w: 36, d: 30, H: 112, door: '-z',
    floors: [{ y: 0.15, name: 'Lobby & Reception', kind: 'lobby' }, { y: 24, name: 'Floor 6 — Restaurant', kind: 'restaurant' }, { y: 60, name: 'Floor 15 — Guest Rooms', kind: 'apartment' },
      { y: 112, name: 'Rooftop Pool Bar', kind: 'roof' }] },
];
for (const t of TOWERS) {
  t.minX = t.cx - t.w / 2; t.maxX = t.cx + t.w / 2; t.minZ = t.cz - t.d / 2; t.maxZ = t.cz + t.d / 2;
  t.elev = [t.cx, t.cz + 1.6];        // elevator call button, in front of the core (core faces +z)
}

// ---------------------------------------------------------------- shopping streets
// A block or two in each neighbourhood gives the street-side half (facing -z) to a row of enterable
// shops (townshops.js builds them); cityblocks.js puts ordinary buildings on the other half.
export const SOL_SHOP_LOTS = [];
{
  const WANT = { down: 2, bazaar: 2, water: 1, hotel: 1, torres: 2, garden: 1, westwood: 1, commerce: 1, circuit: 1 };
  const POOLS = {
    down: ['sol_market', 'sol_pharma', 'sol_cafe', 'sol_electronics', 'sol_sneakers', 'sol_boutique', 'sol_books', 'sol_bodega'],
    bazaar: ['sol_taqueria', 'sol_bakery', 'sol_gifts', 'sol_boutique', 'sol_icecream', 'sol_bodega', 'sol_books', 'sol_hardware'],
    water: ['sol_icecream', 'sol_gifts', 'sol_cafe', 'sol_sports'],
    hotel: ['sol_boutique', 'sol_gifts', 'sol_cafe', 'sol_pharma'],
    torres: ['sol_bodega', 'sol_taqueria', 'sol_hardware', 'sol_pharma', 'sol_bakery', 'sol_sneakers'],
    garden: ['sol_market', 'sol_bakery', 'sol_pharma', 'sol_cafe'], westwood: ['sol_market', 'sol_hardware', 'sol_taqueria', 'sol_bodega'],
    commerce: ['sol_hardware', 'sol_electronics', 'sol_sports', 'sol_taqueria'], circuit: ['sol_sports', 'sol_taqueria', 'sol_electronics', 'sol_bodega'],
  };
  const R = seeded(8086);
  const hitsTower = (x0, x1, z0, z1) => TOWERS.some((t) => x0 < t.maxX + 6 && x1 > t.minX - 6 && z0 < t.maxZ + 6 && z1 > t.minZ - 6);
  let n = 0;
  for (const [d, want] of Object.entries(WANT)) {
    const cands = SOL_BLOCKS.filter((b) => b.district === d && !b.reserved && solDistrict(b.minX + 1, b.minZ + 1) === d && solDistrict(b.maxX - 1, b.maxZ - 1) === d
      && !hitsTower(b.minX, b.maxX, b.minZ, (b.minZ + b.maxZ) / 2)).sort((a, b) => a.i - b.i || a.j - b.j);
    for (let k = 0; k < want && k < cands.length; k++) {
      const b = cands[Math.floor((k + 0.5) * cands.length / want)];
      if (b.reserved) continue;
      b.reserved = 'shops';
      const pool = POOLS[d].slice(), count = Math.min(3, Math.floor((b.maxX - b.minX - 6) / 22));
      const w = (b.maxX - b.minX - 6) / count, z0 = b.minZ + 4, depth = 15;
      for (let s = 0; s < count; s++) {
        const def = pool.splice(Math.floor(R() * pool.length), 1)[0];
        const x0 = b.minX + 3 + s * w + 1, x1 = x0 + Math.min(w - 2, 20);
        SOL_SHOP_LOTS.push({ key: `${def}_${++n}`, def, x0, x1, z0, z1: z0 + depth, front: '-z', district: d });
      }
    }
  }
}

// ---------------------------------------------------------------- height grid
const CELL = 5;
const GW = Math.round((SOL.maxX - SOL.minX) / CELL) + 1, GH = Math.round((SOL.maxZ - SOL.minZ) / CELL) + 1;
const HG = new Float32Array(GW * GH);
const ROADW = new Float32Array(GW * GH);
{
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = SOL.minX + i * CELL, z = SOL.minZ + j * CELL;
    HG[j * GW + i] = rawHeight(x, z);
  }
  // roads: flatten the park hills along the park roads; mark asphalt for colouring
  const stamp = (ax, az, bx, bz, hw, flat) => {
    const len = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s <= len; s += 2.5) {
      const t = s / len, px = lerp(ax, bx, t), pz = lerp(az, bz, t);
      const R = flat ? hw + 34 : hw + 2, ci = Math.round((px - SOL.minX) / CELL), cj = Math.round((pz - SOL.minZ) / CELL), rr = Math.ceil(R / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj;
        if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const d = Math.hypot(SOL.minX + ii * CELL - px, SOL.minZ + jj * CELL - pz), k = jj * GW + ii;
        if (flat && HG[k] > 0) HG[k] = lerp(HG[k], 0, smooth(hw + 34, hw + 3, d));
        ROADW[k] = Math.max(ROADW[k], smooth(hw + 1.5, hw - 0.5, d));
      }
    }
  };
  for (const [a, b, hw] of SOL_EDGES) stamp(NK[a].x, NK[a].z, NK[b].x, NK[b].z, hw, NK[a].park || NK[b].park || NK[a].x < -400);
  // flat pads: visitor centre, cave car park, waterfall overlook
  const pad = (cx, cz, r) => {
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = SOL.minX + i * CELL, z = SOL.minZ + j * CELL, d = Math.hypot(x - cx, z - cz);
      if (d < r + 25) { const k = j * GW + i; if (HG[k] > 0) HG[k] = lerp(HG[k], 0, smooth(r + 25, r, d)); }
    }
  };
  pad(-665, 800, 30); pad(-620, 1268, 22); pad(-498, 1150, 10);
  // the show cave: a flat floor carved into the mesa (a rock lid closes it over the top)
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = SOL.minX + i * CELL, z = SOL.minZ + j * CELL;
    if (inR(CAVE, x, z) || inR(CAVE_IN, x, z)) HG[j * GW + i] = 0;
  }
}
function gridH(x, z) {
  const fx = (x - SOL.minX) / CELL, fz = (z - SOL.minZ) / CELL;
  if (fx < 0 || fz < 0 || fx >= GW - 1 || fz >= GH - 1) return -9;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GW + i;
  return lerp(lerp(HG[k], HG[k + 1], u), lerp(HG[k + GW], HG[k + GW + 1], u), v);
}
export const SOL_LAND_MIN = -0.35;
export function solIn(x, z) { return x >= SOL.minX && x <= SOL.maxX && z >= SOL.minZ && z <= SOL.maxZ; }
export function solHeight(x, z) {
  if (inR(CAVE, x, z) || inR(CAVE_IN, x, z)) return 0;
  return gridH(x, z);
}
export const lidH = (x, z) => Math.max(10.5, mesaH(x, z));
// ground under (x, z) for something at height y: tower floors, the cave lid, sidewalks, terrain
export function solGround(x, z, y) {
  for (const t of TOWERS) {
    if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
    let g = 0.15;
    for (const f of t.floors) if (y >= f.y - 1.3) g = f.y;
    return g;
  }
  if (inR(CAVE, x, z) || inR(CAVE_IN, x, z)) return y > 9.5 ? lidH(x, z) : 0;
  if (solOnBlock(x, z)) return 0.15;
  const mdx = Math.abs(x - MONUMENT.x), mdz = Math.abs(z - MONUMENT.z), mr = Math.max(mdx, mdz);
  if (mr < 30) return mr < 15 ? 9 : mr < 23 ? 5.2 : 2.2;
  return gridH(x, z);
}
export function solArea(x, z) {
  if (gridH(x, z) <= SOL_LAND_MIN && !inR(CAVE, x, z)) {
    if (inR(MARINA_S, x, z)) return 'Playa Marina';
    if (x > -300 && x < 300 && z < 600) return 'Laguna Verano';
    return 'Bahía Solana';
  }
  if (inR(CAVE, x, z) || inR(CAVE_IN, x, z)) return 'Cueva del Eco (show cave)';
  if (Math.hypot(x - MESA.x, z - MESA.z) < MESA.r1) return 'Mesa del Salto';
  if (Math.hypot(x - POOL.x, z - POOL.z) < 45) return 'Salto Grande Falls';
  for (const t of TOWERS) if (x >= t.minX - 2 && x <= t.maxX + 2 && z >= t.minZ - 2 && z <= t.maxZ + 2) return t.name;
  return DISTRICT_NAMES[solDistrict(x, z)];
}

// ---------------------------------------------------------------- spots the runtime module fills
export const SOL_SPOTS = {
  monument: [MONUMENT.x, MONUMENT.z],
  monumentShops: [[-80, 870], [80, 870], [-80, 1110], [80, 1110]],
  visitor: [-665, 800], ranger: [-640, 815],
  caveBooth: [-604, 1250], caveGate: [-620, 1238],
  caveTrail: [[-620, 1228], [-620, 1200], [-635, 1185], [-640, 1160], [-628, 1135], [-605, 1130], [-597, 1155], [-605, 1180], [-618, 1196]],
  overlook: [-498, 1150],
  raceControl: [730, 1067], grid: [], pitGarages: [],
  beachKiosks: [], lifeguards: [],
  marinaKiosk: [380, 1432], yachtSpots: [[330, 1478, Math.PI], [362, 1478, Math.PI], [394, 1478, Math.PI], [426, 1478, Math.PI]],
  cruiseKiosk: [884, 790], cruiseDoor: [878, 775], cruiseDeck: [968, 775], shipBerth: [1012, 775],
  trackParking: [730, 990],
};

// ---------------------------------------------------------------- merged-geometry batcher (few draw calls)
class Batch {
  constructor(scene, chunk = 240) { this.scene = scene; this.chunk = chunk; this.b = new Map(); }
  bucket(mat, x, z) {
    const k = mat.uuid + '|' + Math.floor(x / this.chunk) + ',' + Math.floor(z / this.chunk);
    let b = this.b.get(k);
    if (!b) this.b.set(k, (b = { mat, p: [], n: [], u: [], i: [] }));
    return b;
  }
  // quad: origin o, right axis u, up axis v (front face = u x v); uv from (u0,v0) spanning (us, vs)
  quad(mat, o, u, v, u0, v0, us, vs) {
    const b = this.bucket(mat, o[0] + (u[0] + v[0]) / 2, o[2] + (u[2] + v[2]) / 2), base = b.p.length / 3;
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], nl = Math.hypot(nx, ny, nz) || 1;
    const P = [o, [o[0] + u[0], o[1] + u[1], o[2] + u[2]], [o[0] + u[0] + v[0], o[1] + u[1] + v[1], o[2] + u[2] + v[2]], [o[0] + v[0], o[1] + v[1], o[2] + v[2]]];
    const UV = [[u0, v0], [u0 + us, v0], [u0 + us, v0 + vs], [u0, v0 + vs]];
    for (let k = 0; k < 4; k++) { b.p.push(...P[k]); b.n.push(nx / nl, ny / nl, nz / nl); b.u.push(...UV[k]); }
    b.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  box(x0, x1, y0, y1, z0, z1, side, top, tile = [7, 7], topTile = [8, 8], bottom = false) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, t0 = tile[0], t1 = tile[1];
    this.quad(side, [x1, y0, z1], [0, 0, -d], [0, h, 0], 0, y0 / t1, d / t0, h / t1);
    this.quad(side, [x0, y0, z0], [0, 0, d], [0, h, 0], 0, y0 / t1, d / t0, h / t1);
    this.quad(side, [x0, y0, z1], [w, 0, 0], [0, h, 0], 0, y0 / t1, w / t0, h / t1);
    this.quad(side, [x1, y0, z0], [-w, 0, 0], [0, h, 0], 0, y0 / t1, w / t0, h / t1);
    if (top) this.quad(top, [x0, y1, z1], [w, 0, 0], [0, 0, -d], x0 / topTile[0], -z1 / topTile[1], w / topTile[0], d / topTile[1]);
    if (bottom) this.quad(bottom === true ? top : bottom, [x0, y0, z0], [w, 0, 0], [0, 0, d], 0, 0, w / topTile[0], d / topTile[1]);
  }
  // flat horizontal rectangle facing up
  flat(mat, x0, x1, z0, z1, y, tile = 8) { this.quad(mat, [x0, y, z1], [x1 - x0, 0, 0], [0, 0, -(z1 - z0)], x0 / tile, -z1 / tile, (x1 - x0) / tile, (z1 - z0) / tile); }
  geom(g, mat, m4) {
    const src = g.index ? g : null;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const c = new THREE.Vector3(); g.computeBoundingBox(); g.boundingBox.getCenter(c).applyMatrix4(m4);
    const b = this.bucket(mat, c.x, c.z), base = b.p.length / 3;
    const nm = new THREE.Matrix3().getNormalMatrix(m4), v = new THREE.Vector3();
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(m4); b.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z);
      b.u.push(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0);
    }
    if (src) for (let k = 0; k < g.index.count; k++) b.i.push(base + g.index.getX(k));
    else for (let k = 0; k < pos.count; k++) b.i.push(base + k);
  }
  flush(cast = true) {
    for (const b of this.b.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
      g.setIndex(b.i); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, b.mat); m.castShadow = cast; m.receiveShadow = true; m.userData.noBatch = true;
      this.scene.add(m);
    }
    this.b.clear();
  }
}

// a texture atlas of shop / hotel / brand signs (one material for all of them)
function signAtlas(names) {
  const W = 1024, RH = 128, rows = Math.ceil(names.length / 2);
  const c = document.createElement('canvas'); c.width = W; c.height = rows * RH;
  const x = c.getContext('2d');
  const BG = ['#1d3557', '#e63946', '#2a9d8f', '#f4a261', '#264653', '#6d597a', '#b56576', '#355070', '#0b6e4f', '#bc4749', '#3a0ca3', '#ff7b00'];
  names.forEach((n, i) => {
    const cx = (i % 2) * 512, cy = Math.floor(i / 2) * RH;
    x.fillStyle = BG[i % BG.length]; x.fillRect(cx, cy, 512, RH);
    x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(cx + 6, cy + 6, 500, RH - 12);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let fs = 64; x.font = `bold ${fs}px Arial Black, Impact, sans-serif`;
    while (x.measureText(n).width > 470 && fs > 20) { fs -= 4; x.font = `bold ${fs}px Arial Black, Impact, sans-serif`; }
    x.fillText(n, cx + 256, cy + RH / 2 + 2);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, uv: (i) => [(i % 2) * 0.5, 1 - (Math.floor(i / 2) + 1) / rows, 0.5, 1 / rows] };
}
const SHOP_NAMES = ['LUNA BOUTIQUE', 'CASA MODA', 'PIXEL PLANET', 'FRESCO MARKET', 'DOLCE CAFE', 'SOL BOOKS', 'ORO JEWELS', 'TOY CHEST', 'ATLAS SPORTS', 'BELLA SALON',
  'NOVA PHONES', 'PANADERIA SOL', 'CINE SOLANA', 'FARMACIA', 'MAREA SURF', 'CASA MUEBLES', 'TACO LOCO', 'GELATO MIO', 'VOLT ELECTRONICS', 'PET PALACE',
  'HOTEL MERIDIAN', 'HOTEL AZUL', 'GRAN PALMA HOTEL', 'HOTEL CORAL', 'LAS OLAS INN', 'SKYLINE SUITES', 'BRISA HOTEL', 'HOTEL SOLANA'];

// ---------------------------------------------------------------- build
export function buildSolana(scene, M, H) {
  const { mesh, boxGeo, DECKS } = H;
  const R = seeded(9191);
  G.solMap = [];
  const B = new Batch(scene, 240);
  const C = (h) => new THREE.Color(h);

  // ---- terrain mesh (vertex coloured)
  {
    const nx = GW, nz = GH;
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
    const SAND = C(0xdcc89a), GRASS = C(0x5f8240), LAWN = C(0x6d9447), FOREST = C(0x2f5226), ROCK = C(0x7a6a58), SEA = C(0xa8946a), PAVE = C(0xb7b2a8), ROAD = C(0x4a4a4c), DIRT = C(0x7c6648), CAVEF = C(0x4b4540);
    const tc = new THREE.Color();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * GW + i, x = SOL.minX + i * CELL, z = SOL.minZ + j * CELL;
      let h = HG[k];
      const v = k;
      pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
      uv[v * 2] = x / 6; uv[v * 2 + 1] = z / 6;
      const slope = Math.hypot(gridH(x + 2.5, z) - gridH(x - 2.5, z), gridH(x, z + 2.5) - gridH(x, z - 2.5)) / 5;
      const dep = landDepth(x, z), dist = solDistrict(x, z);
      const n = vnoise(x * 0.07, z * 0.07) * 0.05;
      if (h < SOL_LAND_MIN) tc.copy(SEA);
      else if (inR(CAVE, x, z) || inR(CAVE_IN, x, z)) tc.copy(CAVEF);
      else if ((beachy(x, z) && dep < 90 && z > 1340) || dep < 9) tc.copy(SAND);
      else if (dist === 'monument' || dist === 'cruise') tc.copy(PAVE);
      else if (dist === 'park') {
        const f = fbm(x * 0.02 + 9, z * 0.02 - 4);
        tc.copy(f > -0.05 ? FOREST : GRASS);
        if (h > 22) tc.lerp(ROCK, 0.45);
        if (slope > 0.6) tc.copy(ROCK);
        else if (slope > 0.35) tc.lerp(ROCK, smooth(0.35, 0.6, slope));
        if (Math.hypot(x + 665, z - 800) < 30) tc.copy(PAVE);
      } else if (dist === 'track') tc.copy(LAWN);
      else tc.copy(GRASS).lerp(LAWN, 0.4);
      tc.lerp(ROAD, ROADW[k] * 0.95);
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

  // ---- roads: edge strips trimmed at the junctions + junction squares, world-space UVs; yellow centre dashes
  {
    const ROADY = 0.06;
    for (const [ka, kb, hw] of SOL_EDGES) {
      const a = NK[ka], b = NK[kb], len = Math.hypot(b.x - a.x, b.z - a.z);
      const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len, px = -dz * hw, pz = dx * hw;
      const ax = a.x + dx * hw, az = a.z + dz * hw, L = len - 2 * hw;
      if (L <= 0) continue;
      // quad: origin at (a - perp), right = along*L ... make it face up: u = along, v = perp*2 needs u x v = +y
      const o = [ax + px, ROADY, az + pz], u = [dx * L, 0, dz * L], v = [-px * 2, 0, -pz * 2];
      const upY = u[2] * v[0] - u[0] * v[2];
      if (upY > 0) B.quad(M.asphalt, o, u, v, 0, 0, L / 8, (2 * hw) / 8);
      else B.quad(M.asphalt, [ax - px, ROADY, az - pz], u, [px * 2, 0, pz * 2], 0, 0, L / 8, (2 * hw) / 8);
      for (let s = hw + 4; s < len - hw - 4; s += 7) {
        const x0 = a.x + dx * s, z0 = a.z + dz * s;
        const wpx = -dz * 0.1, wpz = dx * 0.1;
        const uu = [dx * 3.5, 0, dz * 3.5], vv = [-wpx * 2, 0, -wpz * 2];
        if (uu[2] * vv[0] - uu[0] * vv[2] > 0) B.quad(M.yellow, [x0 + wpx, ROADY + 0.012, z0 + wpz], uu, vv, 0, 0, 1, 1);
        else B.quad(M.yellow, [x0 - wpx, ROADY + 0.012, z0 - wpz], uu, [wpx * 2, 0, wpz * 2], 0, 0, 1, 1);
      }
    }
    for (const n of SOL_NODES) {
      const hw = n.park ? 6 : HW;
      if (!SOL_EDGES.some(([a, b]) => a === n.k || b === n.k)) continue;
      B.flat(M.asphalt, n.x - hw, n.x + hw, n.z - hw, n.z + hw, ROADY + 0.003);
    }
  }

  // ---- city blocks: sidewalks + buildings by district
  const atlas = signAtlas(SHOP_NAMES);
  const signMat = new THREE.MeshStandardMaterial({ map: atlas.tex, emissive: 0xffffff, emissiveMap: atlas.tex, emissiveIntensity: 0.5, roughness: 0.5 });
  const signQuad = (idx, o, u, v) => { const [u0, v0, us, vs] = atlas.uv(idx); B.quad(signMat, o, u, v, u0, v0, us, vs); };
  const mkCurtain = (st) => { const f = TX.facade(st); return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, metalness: 0.45 }); };
  const GLASS = [
    mkCurtain({ wall: '#2c4357', frame: '#b8c4ce', glass: '#1e3a52', glassTop: '#8fb6d6', glassBot: '#10202e', winW: 1, winH: 1, curtain: true }),
    mkCurtain({ wall: '#2f4a42', frame: '#c9d3cf', glass: '#1d3b34', glassTop: '#8fc1b0', glassBot: '#0f221d', winW: 1, winH: 1, curtain: true }),
    mkCurtain({ wall: '#4a3a2a', frame: '#d6b98a', glass: '#3a2c1e', glassTop: '#c9a676', glassBot: '#1e160e', winW: 1, winH: 1, curtain: true }),
    mkCurtain({ wall: '#3a3f47', frame: '#e8e8e8', glass: '#272f3a', glassTop: '#a9bccf', glassBot: '#141a22', winW: 1, winH: 1, curtain: true }),
  ];
  const FAC = M.facades;
  const PASTEL = [0xf2e3c6, 0xe9c9b5, 0xcfe0d6, 0xd9d4ea, 0xf3d9a4, 0xe6e6e0, 0xc8dbe8].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
  const roofDark = new THREE.MeshStandardMaterial({ color: 0x55534f, roughness: 0.95 });
  const tileRoof = new THREE.MeshStandardMaterial({ color: 0xa4502e, roughness: 0.85 });
  const glassDoor = new THREE.MeshStandardMaterial({ color: 0x1d2a36, roughness: 0.08, metalness: 0.7 });
  const poolMat = new THREE.MeshStandardMaterial({ color: 0x3fb7d6, roughness: 0.05, metalness: 0.2, emissive: 0x0b4a5c, emissiveIntensity: 0.4 });
  const hedge = new THREE.MeshStandardMaterial({ color: 0x2f5a26, roughness: 1 });
  const lawn = new THREE.MeshStandardMaterial({ map: TX.grass(), roughness: 1 }); lawn.map.repeat.set(1, 1);
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.8 });
  const steelM = new THREE.MeshStandardMaterial({ color: 0xbfc5cc, roughness: 0.3, metalness: 0.85 });
  const col = (x0, x1, z0, z1, y0, y1, extra) => G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y0, maxY: y1, ...extra });
  const trees = [], palms = [], lampsSol = [];
  const isTowerLot = (x0, x1, z0, z1) => TOWERS.some((t) => x0 < t.maxX + 6 && x1 > t.minX - 6 && z0 < t.maxZ + 6 && z1 > t.minZ - 6);
  let signI = 0, hotelI = 20;

  buildCityBlocks({ B, M, R, GLASS, FAC, roofDark, glassDoor, poolMat, hedge, lawn, fenceMat, steelM, col, trees, palms, signQuad, isTowerLot, blocks: SOL_BLOCKS });

  // ---- enterable towers: shell, glass lobby, floor slabs, core + elevator doors, furniture
  const slabMat = new THREE.MeshStandardMaterial({ color: 0xd9d4ca, roughness: 0.6 });
  const carpet = new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5534, roughness: 0.7 });
  const sofaMat = new THREE.MeshStandardMaterial({ color: 0x8e3b46, roughness: 0.9 });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 0.9 });
  const doorSteel = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, roughness: 0.25, metalness: 0.9 });
  const ceilingM = M.ceiling;
  const railGlass = new THREE.MeshStandardMaterial({ color: 0x9fc3d6, transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.5, depthWrite: false });
  G.solTowerProps = [];
  for (const t of TOWERS) {
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, H: Ht } = t, cx = t.cx, cz = t.cz;
    const mat = t.key === 'hotel' ? FAC[3] : GLASS[t.key === 'sky' ? 0 : 3];
    // shell above the glass lobby (opaque from outside; you see out of it from inside)
    B.box(x0, x1, 7, Ht - 0.45, z0, z1, mat, null);
    const lob = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 6.85, z1 - z0), M.glass); lob.position.set(cx, 0.15 + 3.425, cz); lob.userData.noBatch = true; scene.add(lob);
    // perimeter walls (collision) with a 5 m door gap on the lobby's door side
    const T = 0.5, dg = 2.6;
    const wallsY = (y0, y1, door) => {
      if (door === '+z') { col(x0, cx - dg, z1 - T, z1, y0, y1); col(cx + dg, x1, z1 - T, z1, y0, y1); } else col(x0, x1, z1 - T, z1, y0, y1);
      if (door === '-z') { col(x0, cx - dg, z0, z0 + T, y0, y1); col(cx + dg, x1, z0, z0 + T, y0, y1); } else col(x0, x1, z0, z0 + T, y0, y1);
      if (door === '-x') { col(x0, x0 + T, z0, cz - dg, y0, y1); col(x0, x0 + T, cz + dg, z1, y0, y1); } else col(x0, x0 + T, z0, z1, y0, y1);
      col(x1 - T, x1, z0, z1, y0, y1);
    };
    wallsY(-1, 6.5, t.door);
    wallsY(6.5, Ht + 1.3, null);
    // elevator core (stops shy of each floor's call button)
    const kx0 = cx - 5, kx1 = cx + 5, kz0 = cz - 6, kz1 = cz + 0.6;
    B.box(kx0, kx1, 0.15, Ht - 0.2, kz0, kz1, FAC[2], roofDark);
    col(kx0, kx1, kz0, kz1, -1, Ht - 0.2);
    for (let fi = 0; fi < t.floors.length; fi++) {
      const f = t.floors[fi], y = f.y;
      // slab (top at y) for upper floors; lobby uses the sidewalk
      if (fi > 0) B.box(x0 + 0.5, x1 - 0.5, y - 0.4, y, z0 + 0.5, z1 - 0.5, slabMat, f.kind === 'roof' ? M.concrete : (f.kind === 'office' ? carpet : M.floor), [8, 8], [4, 4], slabMat);
      else B.flat(M.floor, x0 + 0.5, x1 - 0.5, z0 + 0.5, z1 - 0.5, 0.2, 4);
      if (f.kind !== 'roof') {
        const cy = fi === 0 ? 6.6 : y + 3.9;
        B.quad(ceilingM, [x0 + 0.5, cy, z0 + 0.5], [x1 - x0 - 1, 0, 0], [0, 0, z1 - z0 - 1], 0, 0, (x1 - x0) / 4, (z1 - z0) / 4);
      } else {
        // observation deck: glass balustrade + the core top as a kiosk + telescopes
        for (const [a0, a1, b0, b1] of [[x0 + 0.5, x1 - 0.5, z0 + 0.5, z0 + 0.7], [x0 + 0.5, x1 - 0.5, z1 - 0.7, z1 - 0.5], [x0 + 0.5, x0 + 0.7, z0 + 0.5, z1 - 0.5], [x1 - 0.7, x1 - 0.5, z0 + 0.5, z1 - 0.5]]) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(a1 - a0, 1.3, b1 - b0), railGlass); m.position.set((a0 + a1) / 2, y + 0.65, (b0 + b1) / 2); m.userData.noBatch = true; scene.add(m);
        }
        for (const [tx, tz] of [[x0 + 3, cz + 8], [x1 - 3, cz + 8], [cx - 8, z1 - 3], [cx + 8, z1 - 3]]) {
          B.geom(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 6), steelM, new THREE.Matrix4().makeTranslation(tx, y + 0.6, tz));
          B.geom(new THREE.CylinderGeometry(0.16, 0.12, 0.7, 8).rotateX(Math.PI / 2.4), M.dark, new THREE.Matrix4().makeTranslation(tx, y + 1.35, tz));
        }
      }
      if (f.kind === 'roof') { B.box(kx0, kx1, y, y + 3.4, kz0, kz1, FAC[2], roofDark); col(kx0, kx1, kz0, kz1, y - 0.5, y + 3.4); }
      // elevator doors on the core's +z face
      B.quad(doorSteel, [cx - 1.3, y + 0.02, kz1 + 0.04], [2.6, 0, 0], [0, 2.6, 0], 0, 0, 1, 1);
      B.quad(M.dark, [cx - 0.05, y + 0.02, kz1 + 0.05], [0.1, 0, 0], [0, 2.6, 0], 0, 0, 1, 1);
      // furniture
      const fur = (fx0, fx1, fz0, fz1, h, m, solid = true) => { B.box(fx0, fx1, y, y + h, fz0, fz1, m, m); if (solid) col(fx0, fx1, fz0, fz1, y - 0.2, y + h); };
      const spots = [];
      if (f.kind === 'lobby') {
        fur(cx - 4, cx + 4, z0 + 4, z0 + 5.2, 1.1, wood);
        fur(x0 + 3, x0 + 6, cz + 4, cz + 9, 0.8, sofaMat); fur(x1 - 6, x1 - 3, cz + 4, cz + 9, 0.8, sofaMat);
        spots.push([cx, z0 + 6.5, 'desk'], [x0 + 7.5, cz + 6, 'sit'], [x1 - 7.5, cz + 6, 'sit']);
      } else if (f.kind === 'office') {
        for (let gx = x0 + 4; gx < x1 - 6; gx += 7) for (const gz of [z0 + 4, z1 - 8]) {
          if (gx > kx0 - 3 && gx < kx1 + 1 && gz < kz1 + 2 && gz > kz0 - 3) continue;
          fur(gx, gx + 3.6, gz, gz + 1.6, 0.76, wood);
          spots.push([gx + 1.8, gz + 2.4, 'desk']);
        }
      } else if (f.kind === 'apartment') {
        fur(x0 + 2, x0 + 4.2, z0 + 2, z0 + 6, 0.6, bedMat); fur(x1 - 7, x1 - 2, z0 + 2, z0 + 3.2, 0.8, sofaMat);
        fur(x0 + 2, x0 + 8, z1 - 3, z1 - 2, 0.95, wood); fur(x1 - 6, x1 - 2, z1 - 6, z1 - 2, 0.75, wood);
        B.box(cx + 6, cx + 6.2, y, y + 3.6, z0 + 0.5, cz - 2, PASTEL[0], PASTEL[0]); col(cx + 6, cx + 6.2, z0 + 0.5, cz - 2, y - 0.2, y + 3.6);
        spots.push([x1 - 4.5, z0 + 4.5, 'sit'], [x0 + 5, z1 - 4.5, 'stand'], [x1 - 4, z1 - 7.5, 'stand']);
      } else if (f.kind === 'restaurant') {
        for (let gx = x0 + 5; gx < x1 - 4; gx += 6) for (const gz of [z0 + 5, z1 - 5]) { fur(gx - 0.7, gx + 0.7, gz - 0.7, gz + 0.7, 0.75, M.table); spots.push([gx + 1.4, gz, 'sit']); }
        fur(x0 + 2, x0 + 3.2, cz - 6, cz + 6, 1.1, wood);
        spots.push([x0 + 4.2, cz, 'desk']);
      } else {
        spots.push([x0 + 3, cz + 8, 'view'], [x1 - 3, cz - 4, 'view'], [cx + 8, z1 - 3, 'view'], [cx - 10, z0 + 3, 'view']);
      }
      G.solTowerProps.push({ tower: t.key, floor: fi, y, spots });
    }
    // name plaque by the door
    const plaque = TX.sign(t.name.toUpperCase(), t.key === 'hotel' ? 'RECEPTION  •  ROOMS  •  ROOFTOP BAR' : 'ELEVATORS TO ALL FLOORS', '#14202b', '#e8d9a8');
    const pm = new THREE.MeshStandardMaterial({ map: plaque, emissive: 0xffffff, emissiveMap: plaque, emissiveIntensity: 0.5 });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), pm); pl.userData.noBatch = true;
    if (t.door === '+z') { pl.position.set(cx, 8.6, z1 + 0.1); }
    else if (t.door === '-z') { pl.position.set(cx, 8.6, z0 - 0.1); pl.rotation.y = Math.PI; }
    else { pl.position.set(x0 - 0.1, 8.6, cz); pl.rotation.y = -Math.PI / 2; }
    scene.add(pl);
    t.doorOut = t.door === '+z' ? [cx, z1 + 3] : t.door === '-z' ? [cx, z0 - 3] : [x0 - 3, cz];
  }

  // ---- Monument Plaza: the Columna del Sol
  {
    const { minX: mx0, maxX: mx1, minZ: mz0, maxZ: mz1, x: cx, z: cz } = MONUMENT;
    const stone = new THREE.MeshStandardMaterial({ color: 0xe9e2d0, roughness: 0.7 });
    const stoneD = new THREE.MeshStandardMaterial({ color: 0xc9bfa6, roughness: 0.8 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0b040, roughness: 0.25, metalness: 1, emissive: 0x5a3a00, emissiveIntensity: 0.35 });
    const pool = new THREE.MeshStandardMaterial({ color: 0x2c6f8a, roughness: 0.03, metalness: 0.3 });
    B.box(mx0, mx1, 0, 0.18, mz0, mz1, stoneD, M.sidewalk, [8, 8], [4, 4]);
    // three-tier plinth with steps
    for (const [r, y0, y1] of [[30, 0.18, 2.2], [23, 2.2, 5.2], [15, 5.2, 9]]) { B.box(cx - r, cx + r, y0, y1, cz - r, cz + r, stone, stone, [4, 4], [4, 4]); }
    col(cx - 15, cx + 15, cz - 15, cz + 15, 0, 160);
    G.solSteps = [{ x: cx, z: cz, r: [30, 23, 15], y: [2.2, 5.2, 9] }];
    // tapered shaft + pyramidion + golden sun ring
    const shaft = new THREE.CylinderGeometry(4.6 / Math.SQRT2 * 1.0, 9.5 / Math.SQRT2 * 1.0, 140, 4, 1);
    shaft.rotateY(Math.PI / 4);
    B.geom(shaft, stone, new THREE.Matrix4().makeTranslation(cx, 9 + 70, cz));
    const pyr = new THREE.ConeGeometry(4.6 / Math.SQRT2 * 1.0 * Math.SQRT2 / Math.SQRT2, 9, 4); pyr.rotateY(Math.PI / 4);
    B.geom(pyr, gold, new THREE.Matrix4().makeTranslation(cx, 149 + 4.5, cz));
    const ring = new THREE.TorusGeometry(11, 0.9, 10, 48);
    B.geom(ring, gold, new THREE.Matrix4().makeTranslation(cx, 132, cz));
    B.geom(new THREE.TorusGeometry(11, 0.9, 10, 48).rotateY(Math.PI / 2), gold, new THREE.Matrix4().makeTranslation(cx, 132, cz));
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2, ray = new THREE.ConeGeometry(0.7, 5, 6);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -a);
      B.geom(ray, gold, new THREE.Matrix4().compose(new THREE.Vector3(cx + Math.sin(a) * 14, 132 + Math.cos(a) * 14, cz), q, new THREE.Vector3(1, 1, 1)));
    }
    // four statues on the corners of the top tier (stylised figures)
    for (const [sx, sz, rot] of [[-12, -12, Math.PI * 1.25], [12, -12, Math.PI * 0.75], [-12, 12, -Math.PI * 0.25], [12, 12, Math.PI * 0.25]]) {
      const x = cx + sx, z = cz + sz;
      B.box(x - 1.2, x + 1.2, 9, 10.2, z - 1.2, z + 1.2, stoneD, stoneD);
      B.geom(new THREE.CylinderGeometry(0.55, 0.75, 3.6, 8), gold, new THREE.Matrix4().makeTranslation(x, 12, z));
      B.geom(new THREE.SphereGeometry(0.55, 10, 8), gold, new THREE.Matrix4().makeTranslation(x, 14.3, z));
      const arm = new THREE.CylinderGeometry(0.16, 0.16, 2.6, 6);
      B.geom(arm, gold, new THREE.Matrix4().compose(new THREE.Vector3(x + Math.sin(rot) * 0.6, 14.2, z + Math.cos(rot) * 0.6), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.cos(rot) * 0.6, 0, -Math.sin(rot) * 0.6)), new THREE.Vector3(1, 1, 1)));
    }
    // reflecting pools north + south, paths, benches, tree rows
    for (const [z0, z1] of [[862, 940], [1040, 1118]]) {
      B.box(cx - 9, cx + 9, 0.18, 0.55, z0, z1, stone, null);
      B.flat(pool, cx - 8.6, cx + 8.6, z0 + 0.4, z1 - 0.4, 0.42, 6);
      col(cx - 9, cx + 9, z0, z1, 0, 0.55);
    }
    for (let k = 0; k < 9; k++) for (const s of [-1, 1]) {
      const z = 865 + k * 31; if (Math.abs(z - cz) < 36) continue;
      for (const xo of [24, 60, 92]) trees.push({ x: cx + s * xo, y: 0.18, z, rot: R() * 6, scale: 1.1 });
    }
    // souvenir kiosks + café stalls at the four corners
    const kiosk = new THREE.MeshStandardMaterial({ color: 0x2a9d8f, roughness: 0.7 });
    for (const [kx, kz] of SOL_SPOTS.monumentShops) {
      B.box(kx - 3, kx + 3, 0.18, 3, kz - 2.2, kz + 2.2, PASTEL[4], kiosk);
      col(kx - 3, kx + 3, kz - 2.2, kz + 2.2, 0, 3.2);
      B.box(kx - 3.4, kx + 3.4, 3, 3.3, kz - 2.6, kz + 2.6, kiosk, kiosk);
    }
    G.solMap.push(['#d8cfb8', mx0, mz0, mx1 - mx0, mz1 - mz0], ['#f0e7cf', cx - 30, cz - 30, 60, 60], ['#e0b040', cx - 6, cz - 6, 12, 12]);
  }

  // ---- Solana Motor Circuit: track ribbon, kerbs, start line, grid, pit lane + garages, grandstands, barriers
  const P = TRACK.pts, hwT = TRACK.hw;
  {
    const curbR = new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.6 }), curbW = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 });
    const trackMat = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.85, color: 0x77787c });
    trackMat.map.repeat.set(1, 1);
    const tp = [], tu = [], ti = [];
    for (let i = 0; i <= P.length; i++) {
      const a = P[i % P.length], b = P[(i + 1) % P.length], pz0 = P[(i - 1 + P.length) % P.length];
      let dx = b[0] - pz0[0], dz = b[1] - pz0[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      const px = -dz, pzz = dx;
      tp.push(a[0] + px * hwT, 0.07, a[1] + pzz * hwT, a[0] - px * hwT, 0.07, a[1] - pzz * hwT);
      tu.push(0, TRACK.cum[i % P.length] / 8, (2 * hwT) / 8, TRACK.cum[i % P.length] / 8);
      if (i < P.length) { const q = i * 2; ti.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      // kerbs every other segment, alternating colours
      if (i < P.length) {
        const m = (Math.floor(i / 1) % 2) ? curbR : curbW;
        for (const s of [1, -1]) {
          const ox = px * s * (hwT + 0.6), oz = pzz * s * (hwT + 0.6);
          const u = [b[0] - a[0], 0, b[1] - a[1]], v = [px * s * 1.2, 0, pzz * s * 1.2];
          const up = u[2] * v[0] - u[0] * v[2];
          const o = [a[0] + ox - px * s * 0.6, 0.085, a[1] + oz - pzz * s * 0.6];
          if (up > 0) B.quad(m, o, u, v, 0, 0, 1, 1); else B.quad(m, [o[0] + v[0], o[1], o[2] + v[2]], u, [-v[0], 0, -v[2]], 0, 0, 1, 1);
        }
      }
    }
    // verify winding: flip triangle order if the strip faces down
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2));
    g.setIndex(ti); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { for (let k = 0; k < ti.length; k += 3) { const t = ti[k + 1]; ti[k + 1] = ti[k + 2]; ti[k + 2] = t; } g.setIndex(ti); g.computeVertexNormals(); }
    const tm = new THREE.Mesh(g, trackMat); tm.receiveShadow = true; tm.userData.noBatch = true; scene.add(tm);
    // start/finish line + grid boxes on the main straight (z = 1040, running +x); grid behind the line
    const sx = 740;
    B.flat(curbW, sx - 0.8, sx + 0.8, 1040 - hwT, 1040 + hwT, 0.09, 1);
    for (let k = 0; k < 8; k++) {
      const gx = sx - 10 - k * 9, gz = 1040 + (k % 2 ? 3.5 : -3.5);
      B.flat(curbW, gx - 0.15, gx + 0.15, gz - 1.6, gz + 1.6, 0.09, 1);
      SOL_SPOTS.grid.push([gx - 2.6, gz, Math.PI / 2]);
    }
    // gantry over the line
    B.box(sx - 0.4, sx + 0.4, 0, 7.5, 1040 - hwT - 2.2, 1040 - hwT - 1.4, steelM, steelM);
    B.box(sx - 0.4, sx + 0.4, 0, 7.5, 1040 + hwT + 1.4, 1040 + hwT + 2.2, steelM, steelM);
    B.box(sx - 0.6, sx + 0.6, 6.5, 8, 1040 - hwT - 2.2, 1040 + hwT + 2.2, M.dark, M.dark);
    col(sx - 0.4, sx + 0.4, 1040 - hwT - 2.2, 1040 - hwT - 1.4, 0, 8); col(sx - 0.4, sx + 0.4, 1040 + hwT + 1.4, 1040 + hwT + 2.2, 0, 8);
    // pit lane + garages in the infield
    const pz = TRACK.pitZ;
    B.flat(trackMat, 625, 855, pz - 4, pz + 4, 0.075, 8);
    for (const [ax, bx] of [[600, 625], [855, 880]]) B.flat(trackMat, Math.min(ax, bx), Math.max(ax, bx), Math.min(1040, pz) - 2, Math.max(1040, pz) + 2, 0.072, 8);
    const garageMat = new THREE.MeshStandardMaterial({ color: 0xe8e8ea, roughness: 0.5, metalness: 0.2 });
    for (let k = 0; k < 10; k++) {
      const gx0 = 640 + k * 20, gx1 = gx0 + 18;
      B.box(gx0, gx1, 0, 7, pz + 6, pz + 22, garageMat, roofDark);
      B.quad(M.dark, [gx0 + 2, 0.05, pz + 5.95], [14, 0, 0], [0, 5, 0], 0, 0, 1, 1);
      col(gx0, gx1, pz + 6, pz + 22, 0, 7);
      SOL_SPOTS.pitGarages.push([gx0 + 9, pz + 3, Math.PI / 2]);
    }
    B.box(640, 840, 7, 11, pz + 6, pz + 22, GLASS[3], roofDark);
    // grandstands north of the main straight + along the back straight
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1f4fa8, roughness: 0.7 });
    const stand = (x0, x1, zFront, dir) => {
      for (let r = 0; r < 8; r++) {
        const z0 = zFront + dir * r * 1.6, z1 = z0 + dir * 1.6;
        B.box(x0, x1, 0, 0.6 + r * 0.85, Math.min(z0, z1), Math.max(z0, z1), r % 2 ? seatMat : M.concrete, r % 2 ? seatMat : M.concrete);
      }
      const zb = zFront + dir * 12.8;
      B.box(x0, x1, 0, 11, Math.min(zb, zb + dir * 0.6), Math.max(zb, zb + dir * 0.6), M.concrete, M.concrete);
      B.box(x0 - 1, x1 + 1, 10, 10.5, Math.min(zFront, zb), Math.max(zFront, zb), roofDark, roofDark, [8, 8], [8, 8], roofDark);
      col(x0, x1, Math.min(zFront, zb + dir * 0.6), Math.max(zFront, zb + dir * 0.6), 0, 11);
      return { x0, x1, zFront, dir };
    };
    G.solStands = [stand(612, 752, 1026, -1), stand(768, 890, 1026, -1), stand(640, 860, 1287, 1)];
    // barriers both sides (short segments so the AABBs stay thin), gaps at the entry and pit lane
    const segs = [];
    const gap = (x, z) => Math.hypot(x - TRACK.entry[0], z - TRACK.entry[1]) < 11 || (Math.abs(z - 1049) < 6 && ((x > 598 && x < 640) || (x > 842 && x < 884)));
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      for (const s of [1, -1]) {
        const off = hwT + 2.2;
        const mx = (a[0] + b[0]) / 2 - dz * s * off, mz = (a[1] + b[1]) / 2 + dx * s * off;
        if (gap(mx, mz)) continue;
        if (trackDist(mx, mz) < hwT + 1.5) continue;   // tight corners: the other side's barrier would cut the track
        segs.push({ x: mx, z: mz, len: l + 0.3, ang: Math.atan2(dx, dz) });
        const ex = dx * (l / 2 + 0.2), ez = dz * (l / 2 + 0.2);
        col(Math.min(mx - ex, mx + ex) - 0.25, Math.max(mx - ex, mx + ex) + 0.25, Math.min(mz - ez, mz + ez) - 0.25, Math.max(mz - ez, mz + ez) + 0.25, 0, 1.1, { rail: true });
      }
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 1, 1), new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.5 }), segs.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    segs.forEach((s, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.ang); m4.compose(new THREE.Vector3(s.x, 0.5, s.z), q, new THREE.Vector3(1, 1, s.len)); im.setMatrixAt(i, m4); });
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
    // spectator car park
    B.flat(M.asphalt, 610, 890, 970, 1000, 0.06, 8);
    for (let x = 615; x < 885; x += 4.5) { B.flat(M.white, x - 0.07, x + 0.07, 972, 978, 0.075, 1); }
    G.solMap.push(['#5d8444', TRACKZONE.minX, TRACKZONE.minZ, TRACKZONE.maxX - TRACKZONE.minX, TRACKZONE.maxZ - TRACKZONE.minZ], ['#6a6d72', 610, 970, 280, 30], ['#d8d8da', 640, pz + 6, 200, 16]);
  }

  // ---- Gran Playa (beach props) + Playa Marina piers
  const umbrellas = [], beds = [];
  {
    const bedMat2 = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.8 });
    for (let x = 470; x < 950; x += 7) for (const z of [1376, 1392, 1408]) {
      if (R() < 0.35) continue;
      const zz = z + (R() - 0.5) * 4, xx = x + (R() - 0.5) * 3;
      if (gridH(xx, zz) < 0) continue;
      umbrellas.push({ x: xx, y: gridH(xx, zz), z: zz, rot: R() * 6 });
      for (const o of [-1.2, 1.2]) beds.push([xx + o, zz + 1.5, gridH(xx, zz)]);
    }
    for (const [bx, bz, by] of beds) B.box(bx - 0.35, bx + 0.35, by + 0.2, by + 0.45, bz - 1, bz + 1, bedMat2, bedMat2);
    // promenade, beach shops + restaurants along it, lifeguard towers on the sand
    B.flat(M.sidewalk, 460, 960, 1348, 1358, 0.08, 4);
    const hut = new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.9 }), thatch = new THREE.MeshStandardMaterial({ color: 0xb8925a, roughness: 1 });
    const beachShops = [['Surf & Sun Shop', 'shop'], ['La Ola Restaurant', 'food'], ['Gran Playa Rentals', 'rent'], ['Coco Loco Bar', 'bar'], ['Helados Playa', 'food'], ['Beach Lifeguard HQ', 'guard']];
    beachShops.forEach(([name, kind], k) => {
      const x = 500 + k * 80, z = 1366;
      B.box(x - 5, x + 5, 0, 3.6, z - 3, z + 3, hut, thatch);
      B.geom(new THREE.ConeGeometry(7.5, 2.6, 4).rotateY(Math.PI / 4), thatch, new THREE.Matrix4().makeTranslation(x, 3.6 + 1.3, z));
      col(x - 5, x + 5, z - 3, z + 3, -2, 5);
      SOL_SPOTS.beachKiosks.push({ x, z: z - 4.2, name, kind });
    });
    const towerMat = new THREE.MeshStandardMaterial({ color: 0xe0442e, roughness: 0.7 });
    for (const x of [540, 700, 860]) {
      const z = 1412, y = gridH(x, z);
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(x + ox - 0.12, x + ox + 0.12, y, y + 3, z + oz - 0.12, z + oz + 0.12, fenceMat, fenceMat);
      B.box(x - 1.4, x + 1.4, y + 3, y + 5.2, z - 1.4, z + 1.4, towerMat, towerMat);
      SOL_SPOTS.lifeguards.push([x, z + 2.2]);
    }
    for (let x = 465; x < 960; x += 22) palms.push({ x, y: 0.08, z: 1352 + R() * 2, rot: R() * 6, scale: 0.9 + R() * 0.4 });
    // marina: a long boardwalk with finger piers
    const deck = (x0, x1, z0, z1) => {
      DECKS.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
      B.box(x0, x1, -0.05, 0.25, z0, z1, wood, wood, [4, 4], [4, 4]);
      for (let x = x0 + 0.3; x <= x1; x += 5) for (const z of [z0 + 0.3, z1 - 0.3]) B.geom(new THREE.CylinderGeometry(0.14, 0.14, 4, 6), wood, new THREE.Matrix4().makeTranslation(x, -1.8, z));
      G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: -3, maxY: 0.2, pier: true });
      G.solMap.push(['#8a6a44', x0, z0, x1 - x0, z1 - z0]);
    };
    deck(310, 450, 1436, 1446);
    for (const x of [346, 378, 410, 442]) deck(x - 1.5, x + 1.5, 1446, 1496);
    B.box(360, 400, 0, 5, 1418, 1430, PASTEL[6], thatch);
    col(360, 400, 1418, 1430, 0, 5);
    const ms = TX.sign('PLAYA MARINA', 'YACHTS  •  BOATS  •  JET SKIS  •  MOORING', '#0f3c5a', '#ffffff');
    const msm = new THREE.MeshStandardMaterial({ map: ms, emissive: 0xffffff, emissiveMap: ms, emissiveIntensity: 0.45 });
    mesh(new THREE.PlaneGeometry(18, 3.4), msm, 380, 6.8, 1430.1, scene, false).userData.noBatch = true;
  }

  // ---- Cruise terminal + quay
  {
    const { minX, maxX, minZ, maxZ } = CRUISE;
    B.flat(M.concrete, minX, 952, minZ, maxZ, 0.05, 8);
    B.box(880, 945, 0, 14, 725, 825, GLASS[1], roofDark);
    B.box(876, 949, 14, 15, 721, 829, steelM, steelM, [8, 8], [8, 8], steelM);
    for (let z = 730; z < 825; z += 12) B.box(878, 947, 15, 17.5, z, z + 1.2, steelM, steelM);
    col(880, 945, 725, 825, 0, 16);
    // quay over the water, bollards
    const dk = { minX: 945, maxX: 990, minZ: 690, maxZ: 860 };
    DECKS.push(dk);
    B.box(dk.minX, dk.maxX, -1, 0.25, dk.minZ, dk.maxZ, M.concrete, M.concrete, [8, 8], [8, 8]);
    G.static.add({ minX: dk.minX, maxX: dk.maxX, minZ: dk.minZ, maxZ: dk.maxZ, minY: -4, maxY: 0.2, pier: true });
    for (let z = 700; z < 860; z += 18) B.geom(new THREE.CylinderGeometry(0.35, 0.45, 0.9, 10), M.dark, new THREE.Matrix4().makeTranslation(987, 0.7, z));
    const cs = TX.sign('SOLANA CRUISE TERMINAL', 'CHECK-IN  •  DEPARTURES  •  ARRIVALS', '#0c2d48', '#ffffff');
    const csm = new THREE.MeshStandardMaterial({ map: cs, emissive: 0xffffff, emissiveMap: cs, emissiveIntensity: 0.5 });
    const sgn = mesh(new THREE.PlaneGeometry(34, 6), csm, 879.9, 10.5, 775, scene, false); sgn.rotation.y = -Math.PI / 2; sgn.userData.noBatch = true;
    G.solMap.push(['#9b9a95', minX, minZ, 82, maxZ - minZ], ['#d8d8da', 880, 725, 65, 100], ['#8d8b86', dk.minX, dk.minZ, dk.maxX - dk.minX, dk.maxZ - dk.minZ]);
  }

  // ---- National park: visitor centre + ranger station, lots of forest, the mesa, waterfall, show cave
  {
    const lodge = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.9 });
    const greenRoof = new THREE.MeshStandardMaterial({ color: 0x3c5a3a, roughness: 0.9 });
    B.box(-690, -640, 0, 6, 785, 805, lodge, greenRoof); col(-690, -640, 785, 805, 0, 6);
    B.box(-650, -630, 0, 4.5, 812, 822, lodge, greenRoof); col(-650, -630, 812, 822, 0, 4.5);
    const vs = TX.sign('SOLANA NATIONAL PARK', 'VISITOR CENTRE  •  TRAILS  •  RANGERS', '#2f4a2b', '#f1e6c8');
    const vsm = new THREE.MeshStandardMaterial({ map: vs, emissive: 0xffffff, emissiveMap: vs, emissiveIntensity: 0.4 });
    mesh(new THREE.PlaneGeometry(20, 3.6), vsm, -665, 7.8, 805.1, scene, false).userData.noBatch = true;
    // forest: trees + palms instanced in four chunks
    const parkTrees = [[], [], [], []];
    for (let k = 0; k < 2600; k++) {
      const x = -830 + R() * 400, z = 760 + R() * 650;
      if (x > -440 || landDepth(x, z) < 12) continue;
      if (fbm(x * 0.02 + 9, z * 0.02 - 4) < -0.12 && R() < 0.75) continue;
      const h = gridH(x, z);
      if (h < 0.2 || ROADW[Math.round((z - SOL.minZ) / CELL) * GW + Math.round((x - SOL.minX) / CELL)] > 0.05) continue;
      if (Math.hypot(x - MESA.x, z - MESA.z) < MESA.r1 + 4 && Math.hypot(x - MESA.x, z - MESA.z) > MESA.r0 - 8) continue;   // cliffs stay bare
      if (Math.hypot(x + 665, z - 800) < 34 || Math.hypot(x + 620, z - 1268) < 26) continue;
      if (x > CAVE.minX - 5 && x < CAVE.maxX + 5 && z > CAVE.minZ - 5 && z < CAVE_IN.maxZ + 3) continue;   // nothing growing inside the cave
      parkTrees[(x < -630 ? 0 : 1) + (z < 1080 ? 0 : 2)].push({ x, y: h, z, rot: R() * 6, scale: 0.9 + R() * 0.8 });
      G.static.add({ minX: x - 0.3, maxX: x + 0.3, minZ: z - 0.3, maxZ: z + 0.3, minY: h - 1, maxY: h + 6, prop: true });
    }
    for (const arr of parkTrees) instanceModel(scene, A.tree, arr);
    G.solParkTreeCount = parkTrees.reduce((s, a) => s + a.length, 0);
    // waterfall: a stream across the mesa top, the falls down the east cliff into the plunge pool + spray
    const water = new THREE.MeshStandardMaterial({ color: 0x9fd3e6, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.85 });
    const fallTex = (() => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
      x.fillStyle = '#cfeaf2'; x.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`; x.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 3, 10 + Math.random() * 40); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    fallTex.repeat.set(2, 3);
    const fallMat = new THREE.MeshStandardMaterial({ map: fallTex, transparent: true, opacity: 0.92, roughness: 0.2, emissive: 0x6c8c96, emissiveIntensity: 0.25, side: THREE.DoubleSide, depthWrite: false });
    const fx0 = MESA.x + MESA.r0 - 6, fx1 = MESA.x + MESA.r1 + 2;
    const fallG = new THREE.PlaneGeometry(14, 1, 1, 12);
    const fp = fallG.attributes.position;
    for (let k = 0; k < fp.count; k++) {
      const t = (fp.getY(k) + 0.5);   // 1 at the top, 0 at the bottom
      const x = lerp(fx1 + 2, fx0, Math.pow(t, 0.7)), y = lerp(-0.4, MESA.h + 0.3, t);
      fp.setXYZ(k, x, y, MESA.z + fp.getX(k));
    }
    fallG.computeVertexNormals();
    const fall = new THREE.Mesh(fallG, fallMat); fall.userData.noBatch = true; scene.add(fall);
    G.solFallTex = fallTex;
    const stream = new THREE.Mesh(new THREE.PlaneGeometry(fx0 - (MESA.x + 5), 9).rotateX(-Math.PI / 2), water);
    stream.position.set((fx0 + MESA.x + 5) / 2, MESA.h + 0.25, MESA.z); stream.userData.noBatch = true; scene.add(stream);
    G.solFall = { x: fx1 + 4, y: 0, z: MESA.z };
    // overlook platform with railing
    B.box(-504, -492, 0, 0.4, 1142, 1158, wood, wood);
    B.box(-504, -503.8, 0.4, 1.4, 1142, 1158, wood, wood);
    // show cave: rock walls + ceiling + lid over the top, formations, lanterns, ticket booth + turnstile
    const rock = new THREE.MeshStandardMaterial({ color: 0x5e554c, roughness: 1, side: THREE.DoubleSide });
    const rockTop = new THREE.MeshStandardMaterial({ color: 0x77705f, roughness: 1 });
    const CH = 9;
    const wall = (x0, x1, z0, z1, top = CH + 0.5) => { B.box(x0, x1, -0.5, top, z0, z1, rock, rock, [4, 4], [4, 4]); col(x0, x1, z0, z1, -1, top + 0.5); };
    wall(CAVE.minX - 1, CAVE.minX, CAVE.minZ - 1, CAVE.maxZ + 1);
    wall(CAVE.maxX, CAVE.maxX + 1, CAVE.minZ - 1, CAVE.maxZ + 1);
    wall(CAVE.minX - 1, CAVE.maxX + 1, CAVE.minZ - 1, CAVE.minZ);
    wall(CAVE.minX - 1, CAVE_IN.minX, CAVE.maxZ, CAVE.maxZ + 1);
    wall(CAVE_IN.maxX, CAVE.maxX + 1, CAVE.maxZ, CAVE.maxZ + 1);
    wall(CAVE_IN.minX - 1, CAVE_IN.minX, CAVE.maxZ, CAVE_IN.maxZ, 10.6);
    wall(CAVE_IN.maxX, CAVE_IN.maxX + 1, CAVE.maxZ, CAVE_IN.maxZ, 10.6);
    // ceiling (lumpy) seen from below, lid matching the mesa seen from above
    const roofPiece = (r, yOf, mat, up) => {
      const nx = Math.ceil((r.maxX - r.minX) / 2.5), nz = Math.ceil((r.maxZ - r.minZ) / 2.5);
      const g = new THREE.PlaneGeometry(r.maxX - r.minX + 2, r.maxZ - r.minZ + 2, nx, nz); g.rotateX(up ? -Math.PI / 2 : Math.PI / 2);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const x = p.getX(k) + (r.minX + r.maxX) / 2, z = p.getZ(k) + (r.minZ + r.maxZ) / 2; p.setXYZ(k, x, yOf(x, z), z); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.castShadow = up; m.receiveShadow = true; m.userData.noBatch = true; scene.add(m);
    };
    roofPiece(CAVE, (x, z) => CH + vnoise(x * 0.3, z * 0.3) * 0.8, rock, false);
    roofPiece(CAVE_IN, () => 6.5, rock, false);
    roofPiece(CAVE, (x, z) => lidH(x, z), rockTop, true);
    roofPiece(CAVE_IN, (x, z) => lidH(x, z), rockTop, true);
    // stalactites + stalagmites + flowstone columns
    const fm = new THREE.MeshStandardMaterial({ color: 0xbfae94, roughness: 0.7 });
    for (let k = 0; k < 70; k++) {
      const x = CAVE.minX + 3 + R() * (CAVE.maxX - CAVE.minX - 6), z = CAVE.minZ + 3 + R() * (CAVE.maxZ - CAVE.minZ - 6);
      const onTrail = SOL_SPOTS.caveTrail.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 4);
      const L = 1 + R() * 3.5;
      B.geom(new THREE.ConeGeometry(0.25 + R() * 0.4, L, 7).rotateX(Math.PI), fm, new THREE.Matrix4().makeTranslation(x, CH - L / 2, z));
      if (!onTrail && R() < 0.6) {
        const L2 = 0.8 + R() * 2.5;
        B.geom(new THREE.ConeGeometry(0.3 + R() * 0.5, L2, 7), fm, new THREE.Matrix4().makeTranslation(x + (R() - 0.5), L2 / 2, z + (R() - 0.5)));
        col(x - 0.4, x + 0.4, z - 0.4, z + 0.4, 0, L2);
      }
    }
    for (const [x, z] of [[-640, 1150], [-600, 1170], [-630, 1128]]) { B.geom(new THREE.CylinderGeometry(0.9, 1.5, CH, 9), fm, new THREE.Matrix4().makeTranslation(x, CH / 2, z)); col(x - 1.2, x + 1.2, z - 1.2, z + 1.2, 0, CH); }
    // underground pool
    B.flat(new THREE.MeshStandardMaterial({ color: 0x1d5b6b, roughness: 0.04, metalness: 0.3, emissive: 0x0a3a44, emissiveIntensity: 0.6 }), -650, -636, 1170, 1192, 0.05, 6);
    // lantern posts along the trail (glow; the real light follows the player inside)
    const lantern = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb547, emissiveIntensity: 2.5 });
    for (const [x, z] of SOL_SPOTS.caveTrail) { B.box(x + 1.6, x + 1.75, 0, 1.4, z - 0.07, z + 0.07, M.dark, M.dark); B.box(x + 1.5, x + 1.85, 1.4, 1.75, z - 0.17, z + 0.17, lantern, lantern); }
    // ticket booth + turnstile outside the mouth
    const [bx, bz] = SOL_SPOTS.caveBooth;
    B.box(bx - 2, bx + 2, 0, 3, bz - 1.6, bz + 1.6, lodge, greenRoof); col(bx - 2, bx + 2, bz - 1.6, bz + 1.6, 0, 3);
    const ts = TX.sign('CUEVA DEL ECO', 'SHOW CAVE  •  TICKETS $25  •  OPEN 8–20', '#3b2a1c', '#f3d38b');
    const tsm = new THREE.MeshStandardMaterial({ map: ts, emissive: 0xffffff, emissiveMap: ts, emissiveIntensity: 0.4 });
    const tsMesh = mesh(new THREE.PlaneGeometry(14, 2.6), tsm, -620, lidH(-620, 1236) - 1.5, CAVE_IN.maxZ + 0.6, scene, false); tsMesh.userData.noBatch = true;
    G.solCaveGate = col(CAVE_IN.minX, CAVE_IN.maxX, 1236, 1237, 0, 2.2, { gate: true });
    B.box(CAVE_IN.minX, CAVE_IN.maxX, 0.9, 1.05, 1236, 1237, steelM, steelM);
    G.solMap.push(['#7a6a58', -628, 1192, 16, 48]);
  }

  // street trees + lamps along the city blocks are added by world.js (the blocks join `blocks`);
  // extra trees/palms collected above:
  instanceModel(scene, A.tree, trees);
  for (const t of trees) G.static.add({ minX: t.x - 0.25, maxX: t.x + 0.25, minZ: t.z - 0.25, maxZ: t.z + 0.25, minY: 0, maxY: 6, prop: true });
  instanceModel(scene, A.palm, palms);
  instanceModel(scene, A.umbrella, umbrellas);
  // promenade along the lagoon (waterfront) with palms
  B.flat(M.sidewalk, -280, 290, 615, 627, 0.08, 4);
  const promPalms = [];
  for (let x = -270; x < 290; x += 18) promPalms.push({ x, y: 0.08, z: 621 + (R() - 0.5) * 2, rot: R() * 6, scale: 1 });
  instanceModel(scene, A.palm, promPalms);
  B.flush(true);
}

// ---------------------------------------------------------------- minimap
export function drawSolanaMap(ctx, P, s) {
  const step = 5;
  for (let z = SOL.minZ; z < SOL.maxZ; z += step) for (let x = SOL.minX; x < SOL.maxX; x += step) {
    const h = gridH(x, z);
    if (h <= SOL_LAND_MIN) continue;
    const d = solDistrict(x, z), dep = landDepth(x, z);
    let c = '#5f7d47';
    if ((beachy(x, z) && z > 1340) || dep < 9) c = '#d9c690';
    else if (d === 'park') c = mesaH(x, z) > 20 ? '#7d6d58' : fbm(x * 0.02 + 9, z * 0.02 - 4) > -0.05 ? '#365c2c' : '#4f7a39';
    else if (d === 'monument' || d === 'cruise') c = '#bdb6a6';
    const [a, b] = P(x, z); ctx.fillStyle = c; ctx.fillRect(a, b, step * s + 0.6, step * s + 0.6);
  }
  ctx.fillStyle = '#2a5b78';
  for (const L of LAKES) { const [a, b] = P(L.x, L.z); ctx.beginPath(); ctx.arc(a, b, L.r * s, 0, 7); ctx.fill(); }
  { const [a, b] = P(POOL.x, POOL.z); ctx.beginPath(); ctx.arc(a, b, POOL.r * s, 0, 7); ctx.fill(); }
  ctx.strokeStyle = '#2a5b78'; ctx.lineWidth = 7 * s; ctx.beginPath();
  RIVER.forEach(([x, z], i) => { const [a, b] = P(x, z); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); }); ctx.stroke();
  // roads
  ctx.strokeStyle = '#555a61'; ctx.lineCap = 'square';
  for (const [ka, kb, hw] of SOL_EDGES) {
    const a = NK[ka], b = NK[kb]; ctx.lineWidth = hw * 2 * s;
    const [ax, az] = P(a.x, a.z), [bx, bz] = P(b.x, b.z); ctx.beginPath(); ctx.moveTo(ax, az); ctx.lineTo(bx, bz); ctx.stroke();
  }
  // racetrack
  ctx.strokeStyle = '#3c3d40'; ctx.lineWidth = TRACK.hw * 2 * s; ctx.lineJoin = 'round'; ctx.beginPath();
  TRACK.pts.forEach(([x, z], i) => { const [a, b] = P(x, z); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); }); ctx.closePath(); ctx.stroke();
  if (G.solMap) for (const [c, x0, z0, w, d] of G.solMap) { ctx.fillStyle = c; const [a, b] = P(x0, z0); ctx.fillRect(a, b, w * s, d * s); }
  for (const b of SOL_BLOCKS) {
    ctx.fillStyle = { fin: '#7d8794', down: '#878d96', water: '#8f939a', hotel: '#9a9088', bazaar: '#a39280', garden: '#8a9a78', westwood: '#8a9a78', lux: '#9db08a', commerce: '#8c8a84', circuit: '#8c8a84', torres: '#928a86' }[b.district] || '#a9a59c';
    const [a, d] = P(b.minX, b.minZ); ctx.fillRect(a, d, (b.maxX - b.minX) * s, (b.maxZ - b.minZ) * s);
  }
  for (const t of TOWERS) { ctx.fillStyle = '#3d4f63'; const [a, d] = P(t.minX, t.minZ); ctx.fillRect(a, d, t.w * s, t.d * s); }
}
