// Cayo Ceniza: the biggest island, a volcanic one east of Saltwater Island over the Ceniza Bridge.
// Hillside port town, a dormant volcano with a switchback road up to a research station, jungle with
// a waterfall, a smuggler's cove, an abandoned military base, a lighthouse on the south cliffs and
// its own airport. This module is pure world data + meshes (no people), so world.js can import it.
import * as THREE from 'three';
import { G, seeded, clamp, lerp } from './game.js';
import * as TX from './textures.js';
import { A, instanceModel } from './assets.js';

export const CZ = { minX: 540, maxX: 1380, minZ: -460, maxZ: 460, cx: 960, cz: 0, rx: 385, rz: 420 };
export const VOLCANO = { x: 1020, z: -70, h: 100, r: 235, crater: 40 };
export const CZ_RUNWAY = { x0: 770, x1: 1150, z: 290, halfW: 16, y: 2 };
export const CZ_PORT = { minX: 585, maxX: 790, minZ: -120, maxZ: 120 };
export const CZ_BASE = { minX: 1130, maxX: 1250, minZ: -265, maxZ: -165, y: 6 };
export const CZ_AIRPORT = { minX: 740, maxX: 1180, minZ: 200, maxZ: 330 };
export const LIGHTHOUSE = { x: 940, z: -405 };
export const COVE = { x: 1345, z: 80, r: 38 };
export const JUNGLE = { x: 1170, z: 60, r: 125 };
export const WATERFALL = { x: 1135, z: 20 };
export const STATION = { x: 968, z: -70 };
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

function shoreOf(x, z) {
  const dx = (x - CZ.cx) / CZ.rx, dz = (z - CZ.cz) / CZ.rz, th = Math.atan2(dz, dx);
  const wob = 1 + 0.045 * Math.sin(3 * th + 0.7) + 0.03 * Math.sin(7 * th + 2.1) + 0.018 * Math.sin(13 * th + 4.2);
  return { shore: (1 - Math.hypot(dx, dz) / wob) * 400, th };
}
function rawHeight(x, z) {
  const { shore, th } = shoreOf(x, z);
  let dth = th + Math.PI / 2; dth = Math.atan2(Math.sin(dth), Math.cos(dth));
  const cliff = clamp(1 - Math.abs(dth) / 0.6, 0, 1);           // the south coast is all cliffs
  let h;
  if (shore < 0) h = shore * (0.1 + cliff * 0.6) - 0.5;
  else h = Math.min(shore * 0.09, 2.5) + (fbm(x * 0.005 + 3.1, z * 0.005 - 1.7) * 0.5 + 0.35) * 26 * smooth(15, 140, shore) + cliff * 24 * smooth(0, 9, shore);
  const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (d < VOLCANO.r) {
    h += VOLCANO.h * Math.pow(1 - d / VOLCANO.r, 1.5) * (1 + 0.06 * fbm(x * 0.03, z * 0.03));
    if (d < VOLCANO.crater) h -= 38 * (1 - (d / VOLCANO.crater) ** 2);
  }
  const dc = Math.hypot(x - COVE.x, z - COVE.z);
  if (dc < COVE.r + 25) h = lerp(h, -4, smooth(COVE.r + 25, COVE.r - 5, dc));
  return h;
}

// ---------------------------------------------------------------- road network (graph nodes + edges)
export const CZ_NODES = [];       // {k, x, z}
export const CZ_EDGES = [];       // [kA, kB, halfW]
const NK = {};
const node = (k, x, z) => { NK[k] = { k, x, z }; CZ_NODES.push(NK[k]); };
const edge = (a, b, hw = 6) => CZ_EDGES.push([a, b, hw]);
{
  const PX = [610, 690, 770], PZ = [-70, 0, 70];
  for (const x of PX) for (const z of PZ) node(`p${x},${z}`, x, z);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (i < 2) edge(`p${PX[i]},${PZ[j]}`, `p${PX[i + 1]},${PZ[j]}`, 7);
    if (j < 2) edge(`p${PX[i]},${PZ[j]}`, `p${PX[i]},${PZ[j + 1]}`, 7);
  }
  const ring = [['r1', 840, 150], ['r2', 905, 205], ['r3', 1010, 205], ['r4', 1110, 205], ['r5', 1185, 160], ['r6', 1255, 40],
    ['r7', 1245, -90], ['r8', 1190, -150], ['r9', 1085, -250], ['r10', 965, -330], ['r11', 850, -270], ['r12', 775, -160]];
  for (const [k, x, z] of ring) node(k, x, z);
  edge('p770,70', 'r1');
  for (let i = 0; i < ring.length - 1; i++) edge(ring[i][0], ring[i + 1][0]);
  edge('r12', 'p770,-70');
  node('pb', 588, 0); edge('pb', 'p610,0', 7);   // the end of the Ceniza Bridge
  node('base', 1190, -215); edge('r8', 'base');
  node('lh', 945, -382); edge('r10', 'lh');
  // the volcano road: one turn of a spiral up to the research station on the west rim
  const N = 12;
  let prev = 'p770,0';
  for (let k = 0; k <= N; k++) {
    const t = k / N, r = 170 - 110 * t, a = Math.PI + t * Math.PI * 2;
    const key = 'v' + k;
    node(key, Math.round(VOLCANO.x + Math.cos(a) * r), Math.round(VOLCANO.z + Math.sin(a) * r));
    edge(prev, key, 5.5); prev = key;
  }
}
export const CZ_BRIDGE_NODE = 'pb';
export const CZ_BLOCKS = [];
for (const [x0, x1] of [[617, 683], [697, 763]]) for (const [z0, z1] of [[-63, -7], [7, 63]]) CZ_BLOCKS.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
export function czOnBlock(x, z) { for (const b of CZ_BLOCKS) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true; return false; }

// ---------------------------------------------------------------- height grid (raw terrain + flattened zones + roads)
const CELL = 2.5;
const GW = Math.round((CZ.maxX - CZ.minX) / CELL) + 1, GH = Math.round((CZ.maxZ - CZ.minZ) / CELL) + 1;
const HG = new Float32Array(GW * GH);
const ROADW = new Float32Array(GW * GH);   // 1 = road surface (for colouring)
const rectW = (r, m) => (x, z) => smooth(m, 0, Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ)));
const circW = (cx, cz, r, m) => (x, z) => smooth(r + m, r, Math.hypot(x - cx, z - cz));
const LH_Y = rawHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
const ST_Y = rawHeight(STATION.x - 8, STATION.z);
const ZONES = [
  { w: rectW(CZ_PORT, 30), t: (x) => Math.max(0.3, (x - 585) * 0.055) },
  { w: rectW(CZ_AIRPORT, 35), t: () => CZ_RUNWAY.y },
  { w: rectW(CZ_BASE, 25), t: () => CZ_BASE.y },
  { w: circW(LIGHTHOUSE.x, LIGHTHOUSE.z, 15, 12), t: () => LH_Y },
  { w: circW(STATION.x, STATION.z, 17, 10), t: () => ST_Y },
  { w: circW(1300, 80, 12, 14), t: () => 0.5 },
  { w: circW(WATERFALL.x - 14, WATERFALL.z, 11, 8), t: (x, z) => rawHeight(WATERFALL.x - 14, WATERFALL.z) - 1 },
];
export const CZ_PROFILES = [];   // per edge: {a, b, hw, len, h: [] sampled every 4 m}
{
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = CZ.minX + i * CELL, z = CZ.minZ + j * CELL;
    let h = rawHeight(x, z);
    for (const zn of ZONES) { const w = zn.w(x, z); if (w > 0) h = lerp(h, zn.t(x, z), w); }
    HG[j * GW + i] = h;
  }
  // roads: smoothed profile along each edge, then stamped into the grid
  const bestD = new Float32Array(GW * GH).fill(1e9), roadH = new Float32Array(GW * GH);
  const sampleGrid = (x, z) => gridH(x, z);
  const nodeH = {};
  for (const n of CZ_NODES) {
    let s = 0, c = 0;
    for (let a = 0; a < 6.28; a += 1.05) { s += sampleGrid(n.x + Math.cos(a) * 5, n.z + Math.sin(a) * 5); c++; }
    nodeH[n.k] = Math.max(0.4, (s / c + sampleGrid(n.x, n.z)) / 2);
  }
  for (const [ka, kb, hw] of CZ_EDGES) {
    const a = NK[ka], b = NK[kb];
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(len / 4));
    let hs = [];
    for (let i = 0; i <= n; i++) { const t = i / n; hs.push(Math.max(0.4, sampleGrid(lerp(a.x, b.x, t), lerp(a.z, b.z, t)))); }
    for (let pass = 0; pass < 3; pass++) hs = hs.map((_, i) => { let s = 0, c = 0; for (let k = -4; k <= 4; k++) { const q = hs[clamp(i + k, 0, n)]; s += q; c++; } return s / c; });
    const ca = nodeH[ka] - hs[0], cb = nodeH[kb] - hs[n];
    hs = hs.map((h, i) => h + lerp(ca, cb, i / n));
    CZ_PROFILES.push({ a, b, hw, len, n, h: hs });
    for (let s = 0; s <= len; s += 2) {
      const t = s / len, px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      const fi = t * n, i0 = Math.floor(fi), ph = lerp(hs[i0], hs[Math.min(n, i0 + 1)], fi - i0);
      const R = hw + 10, ci = Math.round((px - CZ.minX) / CELL), cj = Math.round((pz - CZ.minZ) / CELL), rr = Math.ceil(R / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj;
        if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const d = Math.hypot(CZ.minX + ii * CELL - px, CZ.minZ + jj * CELL - pz);
        const k = jj * GW + ii;
        if (d < bestD[k]) { bestD[k] = d; roadH[k] = ph; }
      }
    }
  }
  for (let k = 0; k < HG.length; k++) {
    if (bestD[k] > 1e8) continue;
    // which edge's half-width? use the widest one nearby: 7 in the port, 6 elsewhere
    const w = smooth(15.5, 7.5, bestD[k]);
    if (w > 0) HG[k] = lerp(HG[k], roadH[k], w);
    ROADW[k] = smooth(7.5, 5.5, bestD[k]);
  }
}
function gridH(x, z) {
  const fx = (x - CZ.minX) / CELL, fz = (z - CZ.minZ) / CELL;
  if (fx < 0 || fz < 0 || fx >= GW - 1 || fz >= GH - 1) return -9;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GW + i;
  return lerp(lerp(HG[k], HG[k + 1], u), lerp(HG[k + GW], HG[k + GW + 1], u), v);
}
export function czInBounds(x, z) { return x >= CZ.minX && x <= CZ.maxX && z >= CZ.minZ && z <= CZ.maxZ; }
export function czHeight(x, z) { return gridH(x, z); }
export const LAND_MIN = -0.35;
// elevated walkable spots: the lighthouse gallery
export const PLATFORMS = [];
// flat shop floors in the port (townshops.js fills these): {minX,maxX,minZ,maxZ,y}
export const CZ_FLOORS = [];
// enterable shops on the ground floors facing the main street (z = 0)
export const CZ_SHOP_LOTS = [
  { key: 'cz_bakery', x0: 624, x1: 641, z0: 11, z1: 21, front: '-z' }, { key: 'cz_pharmacy', x0: 643, x1: 660, z0: 11, z1: 21, front: '-z' },
  { key: 'cz_surf', x0: 704, x1: 721, z0: 11, z1: 21, front: '-z' }, { key: 'cz_cafe', x0: 723, x1: 740, z0: 11, z1: 21, front: '-z' },
  { key: 'cz_hardware', x0: 624, x1: 641, z0: -21, z1: -11, front: '+z' }, { key: 'cz_souvenir', x0: 704, x1: 721, z0: -21, z1: -11, front: '+z' },
];
export function czGround(x, z, y) {
  for (const f of CZ_FLOORS) if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ && y > f.y - 2) return f.y;
  for (const p of PLATFORMS) if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r && y > p.y - 1.5) return p.y;
  return gridH(x, z);
}

export function czArea(x, z) {
  if (x >= CZ_PORT.minX - 10 && x <= CZ_PORT.maxX && z >= CZ_PORT.minZ && z <= CZ_PORT.maxZ) return 'Puerto Ceniza';
  if (x >= CZ_AIRPORT.minX && x <= CZ_AIRPORT.maxX && z >= CZ_AIRPORT.minZ - 10 && z <= CZ_AIRPORT.maxZ + 10) return Math.abs(z - CZ_RUNWAY.z) < CZ_RUNWAY.halfW + 4 ? 'Pista Ceniza' : 'Aeropuerto Ceniza';
  if (x >= CZ_BASE.minX - 15 && x <= CZ_BASE.maxX + 15 && z >= CZ_BASE.minZ - 15 && z <= CZ_BASE.maxZ + 15) return 'Base Militar (abandoned)';
  if (Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 60) return 'Faro del Sur';
  if (Math.hypot(x - COVE.x, z - COVE.z) < 70) return "Smuggler's Cove";
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (dv < 60) return 'Volcán Ceniza (summit)';
  if (dv < 190) return 'Volcán Ceniza';
  if (Math.hypot(x - JUNGLE.x, z - JUNGLE.z) < JUNGLE.r + 20) return 'La Selva';
  return gridH(x, z) > LAND_MIN ? 'Cayo Ceniza' : 'Ceniza Sound';
}

// ---------------------------------------------------------------- spots other modules fill with things
export const CZ_SPOTS = {
  planes: [[1000, 248, -Math.PI / 2], [1150, 238, 0]],
  helis: [[880, 245, 0], [1160, -190, 0]],
  gate: [1060, 255, -Math.PI / 2],
  kiosk: [940, 213.5],
  arrive: [946, 212, Math.PI],
  board: [960, 214.7],
  cache: [1225, -185],
  guards: [[1160, -180], [1200, -185], [1230, -230], [1150, -250], [1185, -240], [1240, -175], [1195, -168], [1140, -205]],
  boars: [[1150, 100], [1220, 120], [1110, 140], [1240, -10], [870, -200], [900, 100]],
  parrots: [[1170, 60], [1120, 30], [1210, 0], [1180, 150]],
  stash: [1305, 70],
  market: [612, -100],
  marina: [590, 45],
  lhDoor: [LIGHTHOUSE.x, LIGHTHOUSE.z + 3.6],
  lhTop: [LIGHTHOUSE.x + 4.2, LIGHTHOUSE.z],
  glider: [STATION.x - 6, STATION.z + 7],
  crater: [VOLCANO.x, VOLCANO.z],
  houses: [],
};

// ---------------------------------------------------------------- meshes
const PASTELS = [0xf2b8a2, 0xf6d98b, 0xa9d6c4, 0x9cc3e6, 0xe6a8c8, 0xf4efe2, 0xc9e3a1, 0xf0c39a, 0xb9b3e8];
function houseFacade() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; x.fillRect(Math.random() * 128, Math.random() * 128, 3, 3); }
  x.fillStyle = '#ffffff'; x.fillRect(38, 26, 52, 70);
  x.fillStyle = '#2b3a45'; x.fillRect(43, 31, 42, 60);
  x.fillStyle = '#5a7f86'; x.fillRect(43, 31, 42, 3);
  x.fillStyle = '#ffffff'; x.fillRect(62, 31, 3, 60);
  x.fillStyle = '#3f6b4a'; x.fillRect(22, 26, 15, 70); x.fillRect(91, 26, 15, 70);
  x.strokeStyle = '#2c4f35'; for (let y = 30; y < 94; y += 6) { x.beginPath(); x.moveTo(22, y); x.lineTo(37, y); x.moveTo(91, y); x.lineTo(106, y); x.stroke(); }
  x.fillStyle = '#d8d2c4'; x.fillRect(30, 96, 68, 6);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function buildCeniza(scene, M, H) {
  const { mesh, boxGeo, DECKS } = H;
  const R = seeded(7171);
  G.czMap = [];
  // ---- terrain mesh with vertex colours
  const STEP = 2;  // every 2nd grid cell = 5 m
  const nx = Math.floor((GW - 1) / STEP) + 1, nz = Math.floor((GH - 1) / STEP) + 1;
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  const C = (h) => new THREE.Color(h);
  const SAND = C(0xd8c79a), GRASS = C(0x5d7c3c), JUNG = C(0x2f5a26), ROCK = C(0x6d655c), ASH = C(0x3e3936), DIRT = C(0x7a6448), PAVE = C(0xb5a892), SEA = C(0xa8946a), ROAD = C(0x4a4a4c);
  const tc = new THREE.Color();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const gi = Math.min(GW - 1, i * STEP), gj = Math.min(GH - 1, j * STEP), k = gj * GW + gi;
    const x = CZ.minX + gi * CELL, z = CZ.minZ + gj * CELL, h = HG[k];
    const v = j * nx + i;
    pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
    uv[v * 2] = x / 6; uv[v * 2 + 1] = z / 6;
    const hx = gridH(x + 2, z) - gridH(x - 2, z), hz = gridH(x, z + 2) - gridH(x, z - 2);
    const slope = Math.hypot(hx, hz) / 4;
    const { shore } = shoreOf(x, z);
    const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
    const n = vnoise(x * 0.08, z * 0.08) * 0.06;
    if (h < LAND_MIN) tc.copy(SEA);
    else if (h < 1.8 && shore < 30) tc.copy(SAND);
    else if (czOnBlock(x, z) || (x > CZ_PORT.minX && x < CZ_PORT.maxX && z > CZ_PORT.minZ && z < CZ_PORT.maxZ)) tc.copy(PAVE);
    else if (x > CZ_AIRPORT.minX && x < CZ_AIRPORT.maxX && z > CZ_AIRPORT.minZ && z < CZ_AIRPORT.maxZ) tc.copy(GRASS).lerp(SAND, 0.15);
    else if (dv < 120 && h > 40) tc.copy(ASH).lerp(ROCK, smooth(110, 60, h) * 0.6);
    else if (slope > 0.75) tc.copy(ROCK);
    else if (dv < VOLCANO.r && h > 18) tc.copy(DIRT).lerp(GRASS, smooth(40, 18, h));
    else if (Math.hypot(x - JUNGLE.x, z - JUNGLE.z) < JUNGLE.r) tc.copy(JUNG);
    else tc.copy(GRASS);
    if (slope > 0.45 && h > 0) tc.lerp(ROCK, smooth(0.45, 0.8, slope) * 0.7);
    tc.lerp(ROAD, ROADW[k] * 0.92);
    col[v * 3] = clamp(tc.r + n, 0, 1); col[v * 3 + 1] = clamp(tc.g + n, 0, 1); col[v * 3 + 2] = clamp(tc.b + n, 0, 1);
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    // skip quads that are entirely deep under water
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

  // ---- road ribbons + centre dashes
  {
    const rp = [], ru = [], ri = [], dp = [];
    for (const pr of CZ_PROFILES) {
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
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2));
    rg.setIndex(ri); rg.computeVertexNormals();
    const roads = new THREE.Mesh(rg, M.asphalt); roads.receiveShadow = true; roads.userData.noBatch = true; scene.add(roads);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, M.yellow); dm.userData.noBatch = true; scene.add(dm);
  }

  // helpers
  const sign = (title, sub, bg, fg, x, y, z, w, rot = 0) => {
    const t = TX.sign(title, sub, bg, fg);
    const sm = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.4 });
    const m = mesh(new THREE.PlaneGeometry(w, w * 0.2), sm, x, y, z, scene, false); m.rotation.y = rot; return m;
  };
  const gMin = (x0, x1, z0, z1) => Math.min(gridH(x0, z0), gridH(x1, z0), gridH(x0, z1), gridH(x1, z1), gridH((x0 + x1) / 2, (z0 + z1) / 2));
  const gMax = (x0, x1, z0, z1) => Math.max(gridH(x0, z0), gridH(x1, z0), gridH(x0, z1), gridH(x1, z1), gridH((x0 + x1) / 2, (z0 + z1) / 2));
  const solidBox = (w, h, d, mat, x, y0, z, col = true) => {
    const m = mesh(boxGeo(w, h, d, [4, 3.2]), mat, x, y0 + h / 2, z, scene);
    if (col) G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y0, maxY: y0 + h });
    return m;
  };
  const deck = (x0, x1, z0, z1) => {
    DECKS.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5534, roughness: 0.85 });
    mesh(new THREE.BoxGeometry(x1 - x0, 0.3, z1 - z0), wood, (x0 + x1) / 2, 0.1, (z0 + z1) / 2, scene);
    for (let x = x0 + 0.3; x <= x1; x += 5) for (const z of [z0 + 0.3, z1 - 0.3]) mesh(new THREE.CylinderGeometry(0.14, 0.14, 4, 6), wood, x, -1.8, z, scene);
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: -3, maxY: 0.2, pier: true });
    G.czMap.push(['#8a6a44', x0, z0, x1 - x0, z1 - z0]);
  };

  // ---- Puerto Ceniza: colourful stacked houses in the port blocks + up the hill
  const fac = houseFacade();
  const houseMats = PASTELS.map((c) => new THREE.MeshStandardMaterial({ map: fac, color: c, roughness: 0.9 }));
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xb4532a, roughness: 0.85 });
  const house = (x0, x1, z0, z1, floors) => {
    if (CZ_SHOP_LOTS.some((l) => x0 < l.x1 && x1 > l.x0 && z0 < l.z1 && z1 > l.z0)) { R(); R(); return; }   // a shop goes here
    const base = gMin(x0, x1, z0, z1) - 0.4, top = gMax(x0, x1, z0, z1) + floors * 3.2;
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = top - base;
    const mat = houseMats[Math.floor(R() * houseMats.length)];
    mesh(boxGeo(w, h, d, [4, 3.2]), [mat, mat, roofMat, roofMat, mat, mat], cx, base + h / 2, cz, scene);
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: base, maxY: top });
    if (R() < 0.55) { const r = mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.3, 2.2, 4), roofMat, cx, top + 1.1, cz, scene); r.rotation.y = Math.PI / 4; r.scale.set(w / Math.hypot(w, d) * 1.42, 1, d / Math.hypot(w, d) * 1.42); }
    else mesh(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4), roofMat, cx, top + 0.25, cz, scene);
    G.czMap.push(['#c9a38c', x0, z0, w, d]);
    CZ_SPOTS.houses.push([cx, cz, top]);
  };
  for (const b of CZ_BLOCKS) {
    const i0 = b.minX + 4, i1 = b.maxX - 4, j0 = b.minZ + 4, j1 = b.maxZ - 4;
    for (const zSide of [0, 1]) {
      let x = i0;
      while (x < i1 - 5) { const w = Math.min(i1 - x, 8 + R() * 5); house(x, x + w, zSide ? j1 - 10 : j0, zSide ? j1 : j0 + 10, 2 + Math.floor(R() * 2)); x += w; }
    }
    for (const xSide of [0, 1]) {
      let z = j0 + 10;
      while (z < j1 - 15) { const d = Math.min(j1 - 10 - z, 8 + R() * 5); house(xSide ? i1 - 10 : i0, xSide ? i1 : i0 + 10, z, z + d, 2 + Math.floor(R() * 2)); z += d; }
    }
  }
  // rows climbing the hill north and south of the grid
  // (none where the ring road comes into town: the same random draws are used, so every other house stays as it was)
  const rowOnRoad = (x0, x1, z0, z1) => { for (let x = x0; x <= x1; x += 1.5) for (let z = z0; z <= z1; z += 1.5) for (const [ka, kb, hw] of CZ_EDGES) { const a = NK[ka], b = NK[kb], vx = b.x - a.x, vz = b.z - a.z, t = clamp(((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz), 0, 1); if (Math.hypot(x - a.x - vx * t, z - a.z - vz * t) < hw + 1.5) return true; } return false; };
  for (const zr of [[80, 92], [-92, -80]]) for (let x = 625; x < 780; x += 11 + R() * 3) if (R() < 0.85) { if (rowOnRoad(x, x + 9, zr[0], zr[1])) { R(); R(); R(); continue; } house(x, x + 9, zr[0], zr[1], 2 + Math.floor(R() * 2)); }
  sign('PUERTO CENIZA', 'BIENVENIDOS  •  CAYO CENIZA', '#7a2e1a', '#ffe1a8', 602, gridH(602, 9) + 5, 9.5, 11, Math.PI / 2 + Math.PI);
  // fish market: an open hall on posts with stalls, and a pier
  {
    const [mx, mz] = CZ_SPOTS.market, y = gridH(mx, mz);
    const post = new THREE.MeshStandardMaterial({ color: 0xece4d4, roughness: 0.8 });
    for (const px of [-10, 0, 10]) for (const pz of [-6, 6]) solidBox(0.5, 5, 0.5, post, mx + px, y, mz + pz);
    mesh(new THREE.BoxGeometry(22, 0.4, 14), roofMat, mx, y + 5.2, mz, scene);
    const stall = new THREE.MeshStandardMaterial({ color: 0x5d88a8, roughness: 0.7 }), ice = new THREE.MeshStandardMaterial({ color: 0xdfeff6, roughness: 0.3 });
    for (const sx of [-6, 0, 6]) { solidBox(4, 1, 2, stall, mx + sx, y, mz - 2); mesh(new THREE.BoxGeometry(3.6, 0.15, 1.6), ice, mx + sx, y + 1.08, mz - 2, scene); }
    sign('MERCADO DE PESCADO', 'FRESH FISH  •  BAIT  •  TACKLE', '#1b4d6b', '#f8f2d8', mx, y + 4.2, mz + 7.05, 10, 0);
    G.czMap.push(['#c9a38c', mx - 11, mz - 7, 22, 14]);
    deck(552, 590, mz - 3, mz + 3);
    CZ_SPOTS.fishPier = [575, mz];
  }
  // marina on the west shore of the port, north of the bridge
  {
    const [kx, kz] = CZ_SPOTS.marina;
    solidBox(5, 3.2, 6, houseMats[3], kx + 4.5, gridH(kx + 4.5, kz) - 0.3, kz);
    sign('CENIZA MARINA', 'BOATS  •  JET SKIS', '#0d3b66', '#ffffff', kx + 1.95, gridH(kx, kz) + 2.6, kz, 5, -Math.PI / 2);
    deck(552, kx - 1, kz + 4, kz + 8);
    if (H.MARINAS) H.MARINAS.push({ key: 'ceniza', name: 'Ceniza Marina', kind: 'boats', kiosk: [kx, kz], spots: [[566, kz + 12, -Math.PI / 2], [576, kz + 12, -Math.PI / 2], [566, kz, -Math.PI / 2]] });
  }

  // ---- hillside homes along the volcano ring road: casitas, two-storey houses with balconies, villas
  {
    const segD = (x, z, a, b) => { const vx = b.x - a.x, vz = b.z - a.z, t = clamp(((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz), 0, 1); return Math.hypot(x - a.x - vx * t, z - a.z - vz * t); };
    const roadDist = (x, z) => { let m = 1e9; for (const [ka, kb] of CZ_EDGES) m = Math.min(m, segD(x, z, NK[ka], NK[kb])); return m; };
    const nearR = (r, x, z, m) => x > r.minX - m && x < r.maxX + m && z > r.minZ - m && z < r.maxZ + m;
    const ringE = CZ_EDGES.filter(([a, b]) => (/^r\d+$/.test(a) && /^r\d+$/.test(b)) || a === 'p770,70' || b === 'p770,-70');
    const placed = [];
    const white = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.8 });
    const tile = new THREE.MeshStandardMaterial({ color: 0x9c4a2a, roughness: 0.85 }), rail = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.5 });
    const glassM = new THREE.MeshStandardMaterial({ color: 0x5f7f96, roughness: 0.15, metalness: 0.5 });
    const hedgeM = new THREE.MeshStandardMaterial({ color: 0x3f6b2c, roughness: 1 }), poolM = new THREE.MeshStandardMaterial({ color: 0x2fb5d6, roughness: 0.1, metalness: 0.1 });
    let built = 0;
    for (const [ka, kb] of ringE) {
      const a = NK[ka], b = NK[kb], len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
      for (let s = 16; s < len - 16; s += 22 + R() * 12) for (const side of [-1, 1]) {
        const kind = R() < 0.45 ? 'casita' : R() < 0.6 ? 'two' : 'villa';
        const w = kind === 'villa' ? 14 + R() * 3 : kind === 'two' ? 9 + R() * 3 : 7.5 + R() * 2.5, d = kind === 'villa' ? 10 + R() * 2 : 7.5 + R() * 2;
        const off = 9 + d / 2 + R() * 5;
        const cx = a.x + ux * s - uz * off * side, cz = a.z + uz * s + ux * off * side;
        if (R() < 0.2) continue;
        if (nearR(CZ_AIRPORT, cx, cz, 25) || nearR(CZ_BASE, cx, cz, 25) || nearR(CZ_PORT, cx, cz, 8)) continue;
        if (Math.hypot(cx - COVE.x, cz - COVE.z) < COVE.r + 20 || Math.hypot(cx - LIGHTHOUSE.x, cz - LIGHTHOUSE.z) < 40 || Math.hypot(cx - WATERFALL.x, cz - WATERFALL.z) < 45) continue;
        if (placed.some(([px, pz, pr]) => Math.hypot(px - cx, pz - cz) < pr + Math.max(w, d) * 0.6 + 3)) continue;
        if (roadDist(cx, cz) < Math.max(w, d) / 2 + 5) continue;
        // facing the road; check the footprint is dry and not too steep
        const fx = uz * side, fz = -ux * side, rx = fz, rz = -fx;     // front dir points back at the road
        const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([i, j]) => [cx + rx * i * w / 2 + fx * j * d / 2, cz + rz * i * w / 2 + fz * j * d / 2]);
        const hs = corners.map(([x, z]) => gridH(x, z)), lo = Math.min(...hs), hi = Math.max(...hs);
        if (lo < 1.2 || hi - lo > 4.5) continue;
        placed.push([cx, cz, Math.max(w, d) * 0.6]);
        const floors = kind === 'two' ? 2 : kind === 'villa' ? 1 + (R() < 0.5 ? 1 : 0) : 1;
        const base = lo - 0.6, top = hi + floors * 3.2;
        const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = Math.atan2(fx, fz); scene.add(g);
        const mat = kind === 'villa' ? white : houseMats[Math.floor(R() * houseMats.length)];
        const bx = (W, H, D, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
        mesh(boxGeo(w, top - base, d, [4, 3.2]), [mat, mat, tile, tile, mat, mat], 0, base + (top - base) / 2, 0, g);
        bx(1.2, 2.3, 0.15, dark, 0, hi + 1.15, d / 2 + 0.05);                                       // front door
        bx(1.6, 0.25, 1.4, white, 0, hi + 0.12, d / 2 + 0.7);                                        // step
        if (kind === 'casita' || (kind === 'two' && R() < 0.5)) {                                   // hip roof
          const r = mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.6, 2.4, 4), tile, 0, top + 1.2, 0, g); r.rotation.y = Math.PI / 4; r.scale.set(w / Math.hypot(w, d) * 1.42, 1, d / Math.hypot(w, d) * 1.42);
        } else {                                                                                       // flat roof + parapet
          bx(w + 0.3, 0.6, d + 0.3, white, 0, top + 0.3, 0);
          if (R() < 0.5) for (let k = 0; k < 3; k++) bx(1.4, 0.08, 0.9, glassM, -w / 2 + 2 + k * 1.8, top + 0.75, -d / 4).rotation.x = -0.4;   // solar panels
        }
        if (kind === 'casita') { for (const px of [-w / 2 + 0.4, w / 2 - 0.4]) bx(0.2, 2.6, 0.2, white, px, hi + 1.3, d / 2 + 1.8); bx(w, 0.18, 2.2, tile, 0, hi + 2.7, d / 2 + 1.1); }
        if (kind === 'two' || (kind === 'villa' && floors === 2)) {                                    // balcony on the upper floor
          const by = hi + 3.2; bx(w * 0.7, 0.2, 1.5, white, 0, by, d / 2 + 0.75); bx(w * 0.7, 0.9, 0.06, rail, 0, by + 0.55, d / 2 + 1.48);
          bx(w * 0.25, 2, 0.08, glassM, 0, by + 1.1, d / 2 + 0.03);
        }
        // the villa terrace stops short of the road (it used to reach 7 m out, onto the carriageway)
        const T = Math.max(0, Math.min(7, off - d / 2 - 8.5));
        if (kind === 'villa' && T > 1) {                                                                // terrace, pool, hedges
          bx(w + 4, hi - base, T, white, 0, base + (hi - base) / 2 - 0.05, d / 2 + T / 2);
          if (T > 4.2) bx(w * 0.55, 0.08, Math.min(3.4, T - 1.2), poolM, -w * 0.15, hi + 0.01, d / 2 + T / 2 + 0.1);
          for (const sx of [-1, 1]) bx(0.8, 1.2, T, hedgeM, sx * (w / 2 + 1.6), hi + 0.6, d / 2 + T / 2);
          bx(w * 0.9, 2.2, 0.08, glassM, 0, hi + 1.3, d / 2 + 0.02);
        }
        // collision: the rotated footprint as 2.5 m cells (AABB per cell stays tight)
        const ext = kind === 'villa' ? d / 2 + (T > 1 ? T : 0) : kind === 'casita' ? d / 2 + 0.2 : d / 2;
        for (let i = -w / 2 + 1.25; i < w / 2; i += 2.5) for (let j = -d / 2 + 1.25; j < ext; j += 2.5) {
          const x = cx + rx * i + fx * j, z = cz + rz * i + fz * j, onTerr = j > d / 2;
          G.static.add({ minX: x - 1.25, maxX: x + 1.25, minZ: z - 1.25, maxZ: z + 1.25, minY: base, maxY: onTerr ? hi + 0.05 : top, ...(onTerr ? { prop: true } : {}) });
        }
        G.czMap.push(['#c9a38c', cx - w / 2, cz - d / 2, w, d]);
        CZ_SPOTS.houses.push([cx, cz, top]); built++;
      }
    }
    G.czRingHouses = built;
  }

  // ---- the airport
  {
    const y = CZ_RUNWAY.y, rw = CZ_RUNWAY;
    const conc = new THREE.MeshStandardMaterial({ map: TX.concrete(), roughness: 0.92, color: 0xd8d6d0 }); conc.map.repeat.set(30, 6);
    const runMat = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.95, color: 0x6e6e70 }); runMat.map.repeat.set(50, 4);
    const flat = (mat, cx, cz, w, d, dy) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(cx, y + dy, cz); m.receiveShadow = true; m.userData.noBatch = true; scene.add(m); };
    flat(runMat, (rw.x0 + rw.x1) / 2, rw.z, rw.x1 - rw.x0, rw.halfW * 2, 0.03);
    flat(conc, 980, 252, 380, 36, 0.025);
    for (let x = rw.x0 + 30; x < rw.x1 - 30; x += 16) flat(M.white, x, rw.z, 8, 0.6, 0.04);
    for (const end of [rw.x0 + 8, rw.x1 - 8]) for (let k = -5; k <= 5; k++) if (k) flat(M.white, end, rw.z + k * 2.6, 14, 1.2, 0.04);
    const termMat = new THREE.MeshStandardMaterial({ map: fac, color: 0xf4efe2, roughness: 0.9 });
    solidBox(70, 9, 12, termMat, 980, y - 0.5, 223);
    mesh(new THREE.BoxGeometry(72, 0.5, 15), roofMat, 980, y + 8.75, 223.5, scene);
    sign('AEROPUERTO CENIZA', 'CZA  •  VERANO AIR', '#0f2d4a', '#ffffff', 980, y + 6.6, 216.9, 16, Math.PI);
    // control tower + hangar
    const tw = new THREE.MeshStandardMaterial({ color: 0xcfcac0, roughness: 0.8 });
    mesh(new THREE.CylinderGeometry(2.2, 2.8, 20, 14), tw, 1100, y + 10, 228, scene);
    G.static.add({ minX: 1097.5, maxX: 1102.5, minZ: 225.5, maxZ: 230.5, minY: y, maxY: y + 24 });
    const cab = mesh(new THREE.CylinderGeometry(4.2, 3.4, 3.6, 14), M.glass, 1100, y + 21.8, 228, scene, false); cab.userData.noBatch = true;
    mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.5, 14), M.dark, 1100, y + 23.8, 228, scene);
    const wall = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.6, metalness: 0.4 });
    for (const sx of [-13, 13]) solidBox(0.6, 7, 22, wall, 1150 + sx, y, 233);
    solidBox(26, 9, 0.6, wall, 1150, y, 222);
    mesh(new THREE.BoxGeometry(27, 0.5, 23), wall, 1150, y + 7.2, 233, scene);
    G.static.add({ minX: 1137, maxX: 1163, minZ: 222, maxZ: 244, minY: y + 7, maxY: y + 7.6 });
    G.czMap.push(['#83807a', 945, 217, 70, 12], ['#6f767c', 1137, 222, 26, 22], ['#8d8b86', 790, 234, 380, 36], ['#3c3d40', rw.x0, rw.z - rw.halfW, rw.x1 - rw.x0, rw.halfW * 2]);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.8 });
    for (const [px, pz] of CZ_SPOTS.helis.slice(0, 1)) { const p = new THREE.Mesh(new THREE.CircleGeometry(7, 28), padMat); p.rotation.x = -Math.PI / 2; p.position.set(px, y + 0.04, pz); p.userData.noBatch = true; scene.add(p); }
  }

  // ---- research station on the volcano rim + lava glow in the crater
  {
    const y = ST_Y, sx = STATION.x, sz = STATION.z;
    const white = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.6 });
    solidBox(12, 4, 7, white, sx + 2, y, sz - 8);
    solidBox(6, 3.2, 6, white, sx + 10, y, sz + 6);
    const dish = mesh(new THREE.SphereGeometry(2.4, 16, 8, 0, Math.PI * 2, 0, 1.0), white, sx + 2, y + 6.2, sz - 8, scene); dish.rotation.x = -0.7;
    mesh(new THREE.CylinderGeometry(0.15, 0.15, 12, 6), M.steel, sx + 10, y + 9, sz + 6, scene);
    sign('ESTACIÓN VULCANOLÓGICA', 'CENIZA VOLCANO OBSERVATORY', '#3a2a22', '#ffcf8a', sx + 2, y + 3.1, sz - 4.45, 7, 0);
    const lava = new THREE.Mesh(new THREE.CircleGeometry(VOLCANO.crater * 0.55, 32), new THREE.MeshStandardMaterial({ color: 0x3a0d00, emissive: 0xff4a10, emissiveIntensity: 1.6, roughness: 0.6 }));
    lava.rotation.x = -Math.PI / 2; lava.position.set(VOLCANO.x, gridH(VOLCANO.x, VOLCANO.z) + 0.4, VOLCANO.z); lava.userData.noBatch = true; scene.add(lava);
    G.czLava = lava;
  }

  // ---- lighthouse on the south cliffs (climbable: the gallery is a walkable platform)
  {
    const { x, z } = LIGHTHOUSE, y = LH_Y, H = 26;
    const stripeTex = (() => { const c = document.createElement('canvas'); c.width = 16; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, 16, 64); g.fillStyle = '#c62a1e'; g.fillRect(0, 0, 16, 16); g.fillRect(0, 32, 16, 16); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const tower = mesh(new THREE.CylinderGeometry(2.6, 3.4, H, 20), new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.8 }), x, y + H / 2, z, scene);
    tower.userData.noBatch = true;
    G.static.add({ minX: x - 3, maxX: x + 3, minZ: z - 3, maxZ: z + 3, minY: y - 1, maxY: y + H - 0.2 });
    mesh(new THREE.CylinderGeometry(5, 5, 0.4, 24), M.dark, x, y + H - 0.2, z, scene);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.06, 6, 40), M.dark); rail.rotation.x = Math.PI / 2; rail.position.set(x, y + H + 1, z); scene.add(rail);
    const lamp = mesh(new THREE.CylinderGeometry(1.8, 1.8, 3, 16), new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xffe9a0, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 }), x, y + H + 1.5, z, scene, false);
    lamp.userData.noBatch = true; G.czLamp = lamp;
    mesh(new THREE.ConeGeometry(2.4, 2, 16), new THREE.MeshStandardMaterial({ color: 0xc62a1e, roughness: 0.6 }), x, y + H + 4, z, scene);
    G.static.add({ minX: x - 1.8, maxX: x + 1.8, minZ: z - 1.8, maxZ: z + 1.8, minY: y + H, maxY: y + H + 5 });
    PLATFORMS.push({ x, z, r: 4.9, y: y + H });
    CZ_SPOTS.lhTopY = y + H; CZ_SPOTS.lhBaseY = y;
    const keeper = new THREE.MeshStandardMaterial({ map: fac, color: 0xf4efe2, roughness: 0.9 });
    solidBox(8, 4, 6, keeper, x + 9, y - 0.3, z + 2);
    G.czMap.push(['#c62a1e', x - 3, z - 3, 6, 6]);
  }

  // ---- military base: walls with a gate, watchtowers, barracks, bunker
  {
    const b = CZ_BASE, y = b.y, H = 3.6;
    const wallM = new THREE.MeshStandardMaterial({ map: TX.concrete('#8f8a7c'), roughness: 0.95 });
    const seg = (x0, z0, x1, z1) => { const w = Math.max(0.7, x1 - x0), d = Math.max(0.7, z1 - z0); solidBox(w, H, d, wallM, (x0 + x1) / 2, y - 0.5, (z0 + z1) / 2); };
    seg(b.minX, b.minZ, b.maxX, b.minZ); seg(b.minX, b.minZ, b.minX, b.maxZ); seg(b.maxX, b.minZ, b.maxX, b.maxZ);
    seg(b.minX, b.maxZ, 1182, b.maxZ); seg(1198, b.maxZ, b.maxX, b.maxZ);
    const olive = new THREE.MeshStandardMaterial({ color: 0x55603f, roughness: 0.85 });
    for (const [tx, tz] of [[b.minX + 2, b.minZ + 2], [b.maxX - 2, b.minZ + 2], [b.minX + 2, b.maxZ - 2], [b.maxX - 2, b.maxZ - 2]]) {
      for (const [ox, oz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) mesh(new THREE.BoxGeometry(0.25, 8, 0.25), M.dark, tx + ox, y + 4, tz + oz, scene);
      mesh(new THREE.BoxGeometry(3.4, 0.3, 3.4), olive, tx, y + 8, tz, scene);
      mesh(new THREE.BoxGeometry(3.6, 0.3, 3.6), olive, tx, y + 10.3, tz, scene);
    }
    solidBox(30, 4, 10, olive, 1160, y, -240);
    solidBox(30, 4, 10, olive, 1160, y, -215);
    solidBox(12, 3, 8, wallM, 1225, y, -192);       // bunker with the weapons cache
    sign('ZONA MILITAR', 'PROHIBIDO EL PASO  •  RESTRICTED', '#3a3f2a', '#f0c419', 1190, y + 4.6, b.maxZ + 0.45, 8, 0);
    G.czMap.push(['#7d7a62', b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ]);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(6, 24), new THREE.MeshStandardMaterial({ color: 0x3a3d42 })); pad.rotation.x = -Math.PI / 2; pad.position.set(1160, y + 0.04, -190); pad.userData.noBatch = true; scene.add(pad);
  }

  // ---- smuggler's cove: a hidden beach, a pier and a stash under a tarp
  {
    deck(1310, 1330, 77, 83);
    const crate = new THREE.MeshStandardMaterial({ color: 0x6b4f2a, roughness: 0.9 });
    const [sx, sz] = CZ_SPOTS.stash, y = gridH(sx, sz);
    for (const [ox, oz, s] of [[0, 0, 1.2], [1.4, 0.3, 1], [0.4, 1.4, 0.9], [0.6, 0.5, 0.8]]) solidBox(s, s, s, crate, sx + ox, y + (ox === 0.6 ? 1.2 : 0), sz + oz, ox !== 0.6);
    const tarp = mesh(new THREE.BoxGeometry(3.6, 0.1, 3.4), new THREE.MeshStandardMaterial({ color: 0x2f4f6a, roughness: 0.9 }), sx + 0.7, y + 2.1, sz + 0.7, scene); tarp.rotation.z = 0.12;
  }

  // ---- waterfall in the jungle: a rock face, falling water and a pool
  {
    const { x, z } = WATERFALL, top = gridH(x, z) + 12, poolY = gridH(x - 14, z);
    const rock = new THREE.MeshStandardMaterial({ color: 0x5b5650, roughness: 1 });
    solidBox(8, top - poolY + 2, 26, rock, x - 4, poolY - 2, z);
    const wt = (() => { const c = document.createElement('canvas'); c.width = 32; c.height = 128; const g = c.getContext('2d'); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`; g.fillRect(Math.random() * 32, Math.random() * 128, 1 + Math.random() * 2, 6 + Math.random() * 16); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
    wt.repeat.set(2, 1);
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(6, top - poolY), new THREE.MeshStandardMaterial({ map: wt, color: 0xcfe8f0, transparent: true, opacity: 0.85, emissive: 0x335566, emissiveIntensity: 0.3, depthWrite: false }));
    fall.position.set(x - 8.1, (top + poolY) / 2, z); fall.rotation.y = -Math.PI / 2; fall.userData.noBatch = true; scene.add(fall);
    G.czFall = wt;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(10, 28), new THREE.MeshStandardMaterial({ color: 0x2b6a78, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.85 }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(x - 16, poolY + 0.45, z); pool.userData.noBatch = true; scene.add(pool);
  }

  // ---- vegetation: jungle trees, palms on the beaches, lamps along the roads
  {
    const trees = [], palms = [], lamps = [];
    const nearRoad = (x, z) => { const fi = (x - CZ.minX) / CELL, fj = (z - CZ.minZ) / CELL; const k = Math.round(fj) * GW + Math.round(fi); return ROADW[k] > 0.02 || (k >= 0 && k < HG.length && gridH(x, z) !== gridH(x, z)); };
    const clear = (x, z) => !czOnBlock(x, z) && !(x > CZ_PORT.minX - 5 && x < CZ_PORT.maxX + 5 && z > CZ_PORT.minZ - 5 && z < CZ_PORT.maxZ + 5)
      && !(x > CZ_AIRPORT.minX - 10 && x < CZ_AIRPORT.maxX + 10 && z > CZ_AIRPORT.minZ - 10 && z < CZ_AIRPORT.maxZ + 10)
      && !(x > CZ_BASE.minX - 8 && x < CZ_BASE.maxX + 8 && z > CZ_BASE.minZ - 8 && z < CZ_BASE.maxZ + 8)
      && Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) > 22 && Math.hypot(x - STATION.x, z - STATION.z) > 25 && Math.hypot(x - WATERFALL.x, z - WATERFALL.z) > 22;
    for (let i = 0; i < 3400; i++) {
      const x = CZ.minX + R() * (CZ.maxX - CZ.minX), z = CZ.minZ + R() * (CZ.maxZ - CZ.minZ);
      const h = gridH(x, z);
      if (h < 1.5 || nearRoad(x, z) || !clear(x, z)) continue;
      const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
      if (dv < 120 && h > 35) continue;   // bare ash up top
      const jungle = Math.hypot(x - JUNGLE.x, z - JUNGLE.z) < JUNGLE.r;
      if (!jungle && R() < 0.55) continue;
      const sl = Math.abs(gridH(x + 2, z) - gridH(x - 2, z)) + Math.abs(gridH(x, z + 2) - gridH(x, z - 2));
      if (sl > 3) continue;
      const { shore } = shoreOf(x, z);
      if (shore < 40 || (jungle && R() < 0.35)) palms.push({ x, y: h - 0.1, z, rot: R() * 6, scale: 0.8 + R() * 0.5 });
      else trees.push({ x, y: h - 0.1, z, rot: R() * 6, scale: (jungle ? 1.2 : 0.9) + R() * 0.6 });
      G.static.add({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, minY: h - 1, maxY: h + 6, prop: true });
    }
    for (const pr of CZ_PROFILES) {
      const { a, b, hw, len, n, h } = pr;
      const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
      for (let s = 15; s < len - 10; s += 32) {
        const t = s / len, fi = t * n, i0 = Math.floor(fi), y = lerp(h[i0], h[Math.min(n, i0 + 1)], fi - i0);
        const x = lerp(a.x, b.x, t) - dz * (hw + 1.2), z = lerp(a.z, b.z, t) + dx * (hw + 1.2);
        if (czOnBlock(x, z)) continue;
        lamps.push({ x, y: Math.min(y, gridH(x, z)), z, rot: Math.atan2(dx, dz) - Math.PI / 2 });
        G.static.add({ minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2, minY: y, maxY: y + 6, prop: true });
      }
    }
    instanceModel(scene, A.tree, trees);
    instanceModel(scene, A.palm, palms);
    if (A.streetlamp) instanceModel(scene, A.streetlamp, lamps);
    G.czLamps = lamps;
  }
}

// minimap: draw Cayo Ceniza onto the base map
export function drawCenizaMap(ctx, P, s) {
  const step = 5;
  for (let z = CZ.minZ; z < CZ.maxZ; z += step) for (let x = CZ.minX; x < CZ.maxX; x += step) {
    const h = gridH(x + step / 2, z + step / 2);
    if (h < LAND_MIN) continue;
    const k = Math.round((z + step / 2 - CZ.minZ) / CELL) * GW + Math.round((x + step / 2 - CZ.minX) / CELL);
    const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
    ctx.fillStyle = ROADW[k] > 0.5 ? '#555a61' : h < 1.8 ? '#d9c690' : dv < 110 && h > 40 ? '#4a4440' : h > 30 ? '#6b5a44' : Math.hypot(x - JUNGLE.x, z - JUNGLE.z) < JUNGLE.r ? '#2f5a26' : '#5f7d47';
    const [a, b] = P(x, z); ctx.fillRect(a, b, step * s + 0.6, step * s + 0.6);
  }
  ctx.fillStyle = '#3c3d40';
  { const [a, b] = P(CZ_RUNWAY.x0, CZ_RUNWAY.z - CZ_RUNWAY.halfW); ctx.fillRect(a, b, (CZ_RUNWAY.x1 - CZ_RUNWAY.x0) * s, CZ_RUNWAY.halfW * 2 * s); }
  for (const [col, x0, z0, w, d] of G.czMap || []) { ctx.fillStyle = col; const [a, b] = P(x0, z0); ctx.fillRect(a, b, w * s, d * s); }
  ctx.fillStyle = '#ff5a1f'; { const [a, b] = P(VOLCANO.x, VOLCANO.z); ctx.beginPath(); ctx.arc(a, b, 10 * s, 0, 7); ctx.fill(); }
}
