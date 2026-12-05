// Ciudad Celeste: a reclaimed-land skyscraper city far west of Gran Solana, reached over the
// 1 km Celeste Sea Bridge from Westwood (a low concrete causeway on piers with three white
// cable-stayed pylons in the middle). A straight boulevard runs from the bridge to Celeste Plaza,
// where Torre Celeste (520 m, more than twice the Solana Sky Tower) rises out of a net of cables.
// Flat land (landmass 10): roads at y 0, sidewalk blocks at 0.15, like the Verano mainland, so the
// shared systems (traffic, lights, pedestrians, markings, census) work here unchanged.
import * as THREE from 'three';
import { G, seeded, clamp } from './game.js';
import * as TX from './textures.js';

export const CE = { minX: -2915, maxX: -1815, minZ: 45, maxZ: 855, cx: -2365, cz: 450, rx: 548, rz: 405 };
const PW = 5;   // superellipse power: a rounded-square island
export function ceIn(x, z) {
  if (x < CE.minX || x > CE.maxX || z < CE.minZ || z > CE.maxZ) return false;
  return Math.abs((x - CE.cx) / CE.rx) ** PW + Math.abs((z - CE.cz) / CE.rz) ** PW <= 1;
}
export function ceNear(x, z, m = 160) { return x > CE.minX - m && x < CE.maxX + m && z > CE.minZ - m && z < CE.maxZ + m; }

const XL = [-2800, -2700, -2600, -2500, -2420, -2310, -2200, -2100, -2000, -1900];
const ZL = [130, 210, 290, 360, 440, 520, 600, 680, 770];
const HW = 8;
export const CE_TOWER = { x: -2365, z: 440, h: 520, deck: 440, deckR: 13 };
export const CE_PLAZA = { minX: XL[4] + HW, maxX: XL[5] - HW, minZ: ZL[3] + HW, maxZ: ZL[5] - HW };
export const CE_BRIDGE = { axis: 'x', a0: -1838, a1: -822, c: 440, halfW: 9, h: 12, ramp: 150, name: 'Celeste Sea Bridge', custom: true };

// ---------------------------------------------------------------- road graph
export const CE_NODES = [], CE_EDGES = [];
const ck = (i, j) => 'ce' + i + '_' + j;
for (let i = 0; i < XL.length; i++) for (let j = 0; j < ZL.length; j++) CE_NODES.push({ k: ck(i, j), x: XL[i], z: ZL[j] });
for (let i = 0; i < XL.length; i++) for (let j = 0; j < ZL.length; j++) {
  if (i < XL.length - 1 && !(i === 4 && j === 4)) CE_EDGES.push([ck(i, j), ck(i + 1, j)]);   // the plaza interrupts z=440
  if (j < ZL.length - 1) CE_EDGES.push([ck(i, j), ck(i, j + 1)]);
}
export const CE_LINK = ck(XL.length - 1, 4);   // east end of the boulevard, where the bridge lands

// ---------------------------------------------------------------- blocks + districts
// lots kept free for the island's emergency stations (stations.js builds them): block i,j + lot index
export const CE_STATION_LOTS = [];
const RESERVED = { '1,1,1': 'hospital', '7,1,0': 'police', '1,6,3': 'fire', '7,6,2': 'ems' };
// street-level shops facing Torre Celeste Plaza (townshops.js builds them): three units per lot
export const CE_SHOP_LOTS = [];
const SHOP_LOTS = { '4,2,2': ['ce_market', 'ce_cafe', 'ce_pharmacy'], '4,2,3': ['ce_electronics', 'ce_boutique', 'ce_sushi'], '4,5,0': ['ce_gelato', 'ce_books', 'ce_sports'], '4,5,1': ['ce_jewel', 'ce_burger', 'ce_gifts'] };
export const CE_BLOCKS = [];
const BIDX = {};
for (let i = 0; i < XL.length - 1; i++) for (let j = 0; j < ZL.length - 1; j++) {
  if (i === 4 && j === 4) continue;   // merged into the plaza block (j = 3)
  const b = { minX: XL[i] + HW, maxX: XL[i + 1] - HW, minZ: ZL[j] + HW, maxZ: ZL[j + 1] - HW, i, j };
  if (i === 4 && j === 3) { b.maxZ = ZL[5] - HW; b.plaza = true; }
  b.district = ceDistrict((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
  BIDX[i + ',' + j] = b; if (b.plaza) BIDX[i + ',4'] = b;
  CE_BLOCKS.push(b);
}
function lineIdx(arr, v) { for (let i = 0; i < arr.length - 1; i++) if (v >= arr[i] && v < arr[i + 1]) return i; return -1; }
export function ceOnBlock(x, z) {
  const i = lineIdx(XL, x), j = lineIdx(ZL, z);
  if (i < 0 || j < 0) return false;
  const b = BIDX[i + ',' + j];
  return !!b && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}
function ceDistrict(x, z) {
  if (Math.abs(x - CE_TOWER.x) < 70 && Math.abs(z - CE_TOWER.z) < 95) return 'Torre Celeste Plaza';
  if (x > -2060) return 'Celeste Gate';
  if (z < 300) return 'Celeste Heights';
  if (z > 610) return 'Marina Celeste';
  if (x < -2560) return 'Celeste West End';
  return 'Celeste Downtown';
}
export function ceArea(x, z) {
  if (!ceIn(x, z)) return 'Celeste Sound';
  if (x < XL[0] - 14 || x > XL[XL.length - 1] + 14 || z < ZL[0] - 14 || z > ZL[ZL.length - 1] + 14) return 'Celeste Promenade';
  return ceDistrict(x, z);
}
export const CE_DENSITY = { 'Celeste Downtown': 26000, 'Celeste Heights': 15500, 'Marina Celeste': 12500, 'Celeste West End': 14000, 'Celeste Gate': 9000, 'Torre Celeste Plaza': 3200, 'Celeste Promenade': 1500 };

// ---------------------------------------------------------------- build
const GLASS_STYLES = [
  { wall: '#8fa9bb', frame: '#d7dee5', glass: '#203448', glassTop: '#8fb6d6', glassBot: '#122030', winW: 0.92, winH: 0.84 },
  { wall: '#b49a6a', frame: '#e9dcc0', glass: '#3a3024', glassTop: '#d9b77a', glassBot: '#1e1810', winW: 0.9, winH: 0.8 },
  { wall: '#aeb4ba', frame: '#eef0f2', glass: '#2b3642', glassTop: '#a8bccd', glassBot: '#18202a', winW: 0.86, winH: 0.88 },
  { wall: '#3d4752', frame: '#7c8792', glass: '#16202b', glassTop: '#5d7a96', glassBot: '#0b1118', winW: 0.94, winH: 0.9 },
  { wall: '#6f9c9a', frame: '#d6e6e4', glass: '#173236', glassTop: '#7fc4c0', glassBot: '#0d1d20', winW: 0.9, winH: 0.82 },
];
export function buildCeleste(scene, M, { mesh, boxGeo }) {
  const R = seeded(7711);
  const mats = GLASS_STYLES.map((st) => { const f = TX.facade(st); f.map.repeat.set(1, 1); return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 0.6, metalness: 0.45 }); });
  const crownM = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.4, metalness: 0.5 });
  const podiumM = new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.8 });
  const sandM = new THREE.MeshStandardMaterial({ color: 0xe2d3a8, roughness: 1 });
  const waterBlue = new THREE.MeshStandardMaterial({ color: 0x2aa7c9, roughness: 0.1, metalness: 0.2 });
  const lightM = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffe0a0, emissiveIntensity: 1.2 });

  // ---- land: sandy shore (superellipse) + asphalt grid + promenade lawn
  const shape = new THREE.Shape();
  for (let k = 0; k <= 128; k++) {
    const a = k / 128 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const x = CE.cx + CE.rx * Math.sign(c) * Math.abs(c) ** (2 / PW), z = CE.cz + CE.rz * Math.sign(s) * Math.abs(s) ** (2 / PW);
    if (k === 0) shape.moveTo(x, -z); else shape.lineTo(x, -z);
  }
  const land = new THREE.Mesh(new THREE.ShapeGeometry(shape), sandM); land.rotation.x = -Math.PI / 2; land.position.y = -0.02; land.receiveShadow = true; scene.add(land);
  // seawall skirt so the island has an edge from the water
  const skirt = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xc7bda6, roughness: 0.9 }));
  skirt.rotation.x = -Math.PI / 2; skirt.position.y = -3.05; scene.add(skirt);
  const gw = XL[XL.length - 1] - XL[0] + 2 * HW + 24, gd = ZL[ZL.length - 1] - ZL[0] + 2 * HW + 24;
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(gw + 40, gd + 40), M.grass); lawn.rotation.x = -Math.PI / 2;
  lawn.position.set((XL[0] + XL[XL.length - 1]) / 2, -0.01, (ZL[0] + ZL[ZL.length - 1]) / 2); scene.add(lawn);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(gw - 24 + 2, gd - 24 + 2), M.asphalt); road.rotation.x = -Math.PI / 2;
  road.material = M.asphalt; road.position.set((XL[0] + XL[XL.length - 1]) / 2, 0.005, (ZL[0] + ZL[ZL.length - 1]) / 2); road.receiveShadow = true; scene.add(road);
  // the boulevard from the city grid to the bridge, and from the bridge onto Westwood's grid
  const blvd = (x0, x1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 2 * HW), M.asphalt); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.012, CE_BRIDGE.c); m.receiveShadow = true; scene.add(m); };
  blvd(XL[XL.length - 1], CE_BRIDGE.a0 + 2); blvd(CE_BRIDGE.a1 - 2, -790);

  // ---- blocks: sidewalk slabs, then towers on 2x2 lots
  const doors = [];
  for (const b of CE_BLOCKS) {
    const w = b.maxX - b.minX, d = b.maxZ - b.minZ, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    mesh(boxGeo(w, 0.15, d, [4, 4]), [M.concrete, M.concrete, M.sidewalk, M.concrete, M.concrete, M.concrete], cx, 0.075, cz, scene, false);
    if (b.plaza) continue;
    const lots = [];
    for (const [fx, fz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const lx0 = b.minX + 4 + fx * (w - 8) / 2, lz0 = b.minZ + 4 + fz * (d - 8) / 2;
      lots.push({ minX: lx0 + 2, maxX: lx0 + (w - 8) / 2 - 2, minZ: lz0 + 2, maxZ: lz0 + (d - 8) / 2 - 2, front: fz ? 1 : -1 });
    }
    // one lot in five is a pool garden or a low mall podium instead of a tower
    for (const [li, l] of lots.entries()) {
      const lw = l.maxX - l.minX, ld = l.maxZ - l.minZ, lx = (l.minX + l.maxX) / 2, lz = (l.minZ + l.maxZ) / 2;
      const res = RESERVED[b.i + ',' + b.j + ',' + li];
      if (res) { CE_STATION_LOTS.push({ kind: res, x: lx, z: lz, w: lw, d: ld, a: l.front > 0 ? 0 : Math.PI }); continue; }
      const sh = SHOP_LOTS[b.i + ',' + b.j + ',' + li];
      if (sh) {
        const uw = (lw - 3) / 3, z0 = l.front > 0 ? l.maxZ - 14 : l.minZ, z1 = z0 + 14;
        sh.forEach((key, k) => CE_SHOP_LOTS.push({ key, x0: l.minX + k * (uw + 1.5), x1: l.minX + k * (uw + 1.5) + uw, z0, z1, front: l.front > 0 ? '+z' : '-z' }));
        continue;
      }
      const r = R();
      if (r < 0.1) {
        mesh(boxGeo(lw, 0.3, ld, [6, 6]), M.grass, lx, 0.3, lz, scene, false);
        mesh(new THREE.BoxGeometry(lw * 0.5, 0.2, ld * 0.4), waterBlue, lx, 0.42, lz, scene, false);
        continue;
      }
      const dist = Math.hypot(lx - CE_TOWER.x, lz - CE_TOWER.z);
      let h = clamp(62 + 250 * Math.exp(-dist / 360) * (0.62 + R() * 0.6), 55, 330);
      h = Math.round(h / 3.6) * 3.6;
      const mat = mats[Math.floor(R() * mats.length)];
      const kind = r < 0.2 ? 'podium' : r < 0.45 ? 'setback' : r < 0.62 ? 'round' : r < 0.74 ? 'twin' : 'box';
      const tw = lw - 2, td = ld - 2;
      if (kind === 'podium') {
        const ph = 14;
        mesh(boxGeo(lw, ph, ld, [7, 7]), [podiumM, podiumM, M.roof, M.roof, mat, mat], lx, ph / 2 + 0.15, lz, scene);
        G.static.add({ minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ, minY: 0, maxY: ph + 0.15 });
        const t2 = h * 0.7;
        mesh(boxGeo(tw * 0.55, t2, td * 0.55, [7, 7]), [mat, mat, M.roof, M.roof, mat, mat], lx, ph + t2 / 2 + 0.15, lz, scene);
        G.static.add({ minX: lx - tw * 0.275, maxX: lx + tw * 0.275, minZ: lz - td * 0.275, maxZ: lz + td * 0.275, minY: ph, maxY: ph + t2 + 0.15 });
      } else if (kind === 'round') {
        const rr = Math.min(tw, td) / 2;
        const cyl = new THREE.CylinderGeometry(rr, rr * 1.04, h, 20, 1);
        const uv = cyl.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (2 * Math.PI * rr) / 7, uv.getY(k) * h / 7);
        mesh(cyl, mat, lx, h / 2 + 0.15, lz, scene);
        mesh(new THREE.CylinderGeometry(rr * 0.75, rr, 8, 20), crownM, lx, h + 4.15, lz, scene);
        G.static.add({ minX: lx - rr * 0.88, maxX: lx + rr * 0.88, minZ: lz - rr * 0.88, maxZ: lz + rr * 0.88, minY: 0, maxY: h + 8 });
      } else if (kind === 'setback') {
        let y = 0.15, sw = tw, sd = td;
        for (const f of [0.55, 0.3, 0.15]) {
          const sh = h * f;
          mesh(boxGeo(sw, sh, sd, [7, 7]), [mat, mat, M.roof, M.roof, mat, mat], lx, y + sh / 2, lz, scene);
          G.static.add({ minX: lx - sw / 2, maxX: lx + sw / 2, minZ: lz - sd / 2, maxZ: lz + sd / 2, minY: y - 0.15, maxY: y + sh });
          y += sh; sw *= 0.78; sd *= 0.78;
        }
        mesh(new THREE.CylinderGeometry(0.4, 0.9, h * 0.12, 6), crownM, lx, y + h * 0.06, lz, scene);
      } else if (kind === 'twin') {
        const sw = tw * 0.4;
        for (const s of [-1, 1]) {
          mesh(boxGeo(sw, h, td, [7, 7]), [mat, mat, M.roof, M.roof, mat, mat], lx + s * (tw / 2 - sw / 2), h / 2 + 0.15, lz, scene);
          G.static.add({ minX: lx + s * (tw / 2 - sw / 2) - sw / 2, maxX: lx + s * (tw / 2 - sw / 2) + sw / 2, minZ: lz - td / 2, maxZ: lz + td / 2, minY: 0, maxY: h + 0.15 });
        }
        mesh(boxGeo(tw - 2 * sw + 0.4, 7, td * 0.5, [7, 7]), [mat, mat, crownM, crownM, mat, mat], lx, h * 0.78, lz, scene);   // sky bridge
      } else {
        mesh(boxGeo(tw, h, td, [7, 7]), [mat, mat, M.roof, M.roof, mat, mat], lx, h / 2 + 0.15, lz, scene);
        mesh(boxGeo(tw * 0.7, 6, td * 0.7, [7, 7]), crownM, lx, h + 3.15, lz, scene);
        G.static.add({ minX: lx - tw / 2, maxX: lx + tw / 2, minZ: lz - td / 2, maxZ: lz + td / 2, minY: 0, maxY: h + 6.15 });
      }
      // lobby entrance on the street side
      const face = kind === 'round' ? Math.min(tw, td) / 2 : kind === 'podium' ? ld / 2 : td / 2;
      doors.push({ x: lx, z: lz + l.front * (face + 0.06), a: l.front > 0 ? 0 : Math.PI, w: Math.min(7, tw * 0.4) });
    }
  }
  // doors: glass, frame, canopy, light strip (instanced)
  {
    const unit = new THREE.BoxGeometry(1, 1, 1), dm = new THREE.Object3D();
    const glass = new THREE.MeshStandardMaterial({ color: 0x1b2733, roughness: 0.06, metalness: 0.8, emissive: 0x4a3a20, emissiveIntensity: 0.45 });
    const parts = [[glass, (d) => [0, 2, 0.08, d.w, 3.8, 0.12]], [crownM, (d) => [0, 4.2, 0.12, d.w + 1, 0.5, 0.25]], [M.dark, (d) => [0, 4.7, 1.8, d.w + 3, 0.35, 3.6]], [lightM, (d) => [0, 4.5, 3.55, d.w + 2.8, 0.12, 0.08]]];
    for (const [mat, fn] of parts) {
      const im = new THREE.InstancedMesh(unit, mat, doors.length);
      doors.forEach((d, i) => {
        const [lx, ly, lz, sx, sy, sz] = fn(d), c = Math.cos(d.a), s = Math.sin(d.a);
        dm.position.set(d.x + lx * c + lz * s, 0.15 + ly, d.z - lx * s + lz * c); dm.rotation.set(0, d.a, 0); dm.scale.set(sx, sy, sz); dm.updateMatrix();
        im.setMatrixAt(i, dm.matrix);
      });
      im.receiveShadow = true; scene.add(im);
    }
  }
  G.ceDoors = doors.length;

  buildTorre(scene, M, mesh, lightM);
  buildSeaBridge(scene, M, lightM);
}

// ---------------------------------------------------------------- Torre Celeste
function buildTorre(scene, M, mesh, lightM) {
  const T = CE_TOWER;
  const prof = [[13, 0], [12, 30], [10.5, 110], [9, 190], [7.6, 270], [6.4, 340], [5.4, 400], [5.0, 428], [6.8, 434], [7.2, 446], [6.4, 454], [4.4, 462], [2.8, 478], [1.5, 496], [0.6, 510], [0.12, 520]];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  const spireM = new THREE.MeshStandardMaterial({ color: 0xece4d2, roughness: 0.22, metalness: 0.7, emissive: 0x5a4524, emissiveIntensity: 0.22 });
  const spire = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), spireM);
  spire.position.set(T.x, 0.15, T.z); spire.castShadow = true; spire.userData.noBatch = true; scene.add(spire);
  // light bands up the shaft
  for (let y = 40; y < 420; y += 38) {
    const r = prof.reduce((a, p, i) => (p[1] <= y && prof[i + 1] && prof[i + 1][1] > y ? p[0] + (prof[i + 1][0] - p[0]) * (y - p[1]) / (prof[i + 1][1] - p[1]) : a), 6);
    const band = new THREE.Mesh(new THREE.TorusGeometry(r + 0.05, 0.18, 6, 28), lightM); band.rotation.x = Math.PI / 2; band.position.set(T.x, y, T.z); band.userData.noBatch = true; scene.add(band);
  }
  // the cable net: 28 anchors on a ring, each strung to the shaft at ten heights
  const pos = [];
  const N = 28, AR = 42;
  const rAt = (y) => { for (let i = 0; i < prof.length - 1; i++) if (y >= prof[i][1] && y <= prof[i + 1][1]) return prof[i][0] + (prof[i + 1][0] - prof[i][0]) * (y - prof[i][1]) / (prof[i + 1][1] - prof[i][1]); return 1; };
  for (let k = 0; k < N; k++) {
    const a = k / N * Math.PI * 2, ax = T.x + Math.cos(a) * AR, az = T.z + Math.sin(a) * AR;
    for (let j = 0; j < 10; j++) {
      const y = 40 + j * 28, r = rAt(y), b = a + (j % 2 ? 0.55 : -0.55) * (1 - j / 14);
      pos.push(ax, 2.5, az, T.x + Math.cos(b) * r, y, T.z + Math.sin(b) * r);
    }
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xf3e6c4, transparent: true, opacity: 0.7 })));
  const anchorM = new THREE.MeshStandardMaterial({ color: 0xdcd4c4, roughness: 0.5, metalness: 0.4 });
  for (let k = 0; k < N; k++) {
    const a = k / N * Math.PI * 2;
    mesh(new THREE.BoxGeometry(1.6, 3, 1.6), anchorM, T.x + Math.cos(a) * AR, 1.65, T.z + Math.sin(a) * AR, scene);
    G.static.add({ minX: T.x + Math.cos(a) * AR - 0.8, maxX: T.x + Math.cos(a) * AR + 0.8, minZ: T.z + Math.sin(a) * AR - 0.8, maxZ: T.z + Math.sin(a) * AR + 0.8, minY: 0, maxY: 3 });
  }
  G.static.add({ minX: T.x - 12, maxX: T.x + 12, minZ: T.z - 12, maxZ: T.z + 12, minY: 0, maxY: 430 });
  G.static.add({ minX: T.x - 5, maxX: T.x + 5, minZ: T.z - 5, maxZ: T.z + 5, minY: 430, maxY: 520 });
  // plaza: fountain pools and palms between the anchors and the plaza edge
  const water = new THREE.MeshStandardMaterial({ color: 0x3fb3d6, roughness: 0.05, metalness: 0.3, emissive: 0x0b3a4a, emissiveIntensity: 0.4 });
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(46, 0.3, 10), water, T.x, 0.3, T.z + s * 58, scene, false);
  // Sky Deck at 440 m: a glass-railed ring you can walk on
  const deckM = new THREE.MeshStandardMaterial({ color: 0xd9d4c9, roughness: 0.6 });
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(T.deckR, T.deckR, 0.6, 32), deckM); deck.position.set(T.x, T.deck - 0.3, T.z); deck.userData.noBatch = true; scene.add(deck);
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(T.deckR, T.deckR, 1.3, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xbfd6e6, transparent: true, opacity: 0.3, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  rail.position.set(T.x, T.deck + 0.65, T.z); rail.userData.noBatch = true; scene.add(rail);
  G.ceDeck = { h(x, z, y) { const d = Math.hypot(x - T.x, z - T.z); return y > T.deck - 6 && d < T.deckR ? T.deck : null; } };
  // aviation beacon
  const bc = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 })); bc.position.set(T.x, 520.6, T.z); scene.add(bc); G.ceBeacon = bc;
  // lobby pavilion on the east side of the plaza
  const lobby = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 15.5, 9, 28, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ color: 0x1d2a36, roughness: 0.08, metalness: 0.7, emissive: 0x4a3a20, emissiveIntensity: 0.4, side: THREE.DoubleSide }));
  lobby.position.set(T.x, 4.65, T.z); lobby.userData.noBatch = true; scene.add(lobby);
  const sg = TX.sign('TORRE CELESTE', 'SKY DECK 440 m  •  LIFTS  •  OPEN 24 H', '#14202b', '#f3e6c4');
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.5 }));
  sm.position.set(T.x + 15.7, 11, T.z); sm.rotation.y = Math.PI / 2; scene.add(sm);
  G.ceSpots = { lobby: [T.x + 17.5, T.z], deck: [T.x + 9.5, T.z] };
}

// ---------------------------------------------------------------- the Celeste Sea Bridge
export function ceDeckH(along) {
  const b = CE_BRIDGE, t = Math.min(along - b.a0, b.a1 - along);
  if (t <= 0) return 0;
  const u = clamp(t / b.ramp, 0, 1);
  return b.h * u * u * (3 - 2 * u);
}
export const CE_PYLONS = [-1470, -1330, -1190];
function buildSeaBridge(scene, M, lightM) {
  const b = CE_BRIDGE, z = b.c, hw = b.halfW;
  // deck strip
  const N = Math.ceil((b.a1 - b.a0) / 6), pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const x = b.a0 + (b.a1 - b.a0) * i / N, y = ceDeckH(x) + 0.03;
    pos.push(x, y, z - hw, x, y, z + hw); uv.push(x / 8, 0, x / 8, (2 * hw) / 8);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const deck = new THREE.Mesh(geo, M.asphalt); deck.receiveShadow = true; scene.add(deck);
  // box girder, piers, barriers, lamps (instanced unit boxes)
  const unit = new THREE.BoxGeometry(1, 1, 1), dm = new THREE.Object3D();
  const girder = [], piers = [], walls = [], lamps = [], heads = [];
  for (let i = 0; i < N; i++) {
    const xa = b.a0 + (b.a1 - b.a0) * i / N, xb = b.a0 + (b.a1 - b.a0) * (i + 1) / N, ya = ceDeckH(xa), yb = ceDeckH(xb);
    const L = Math.hypot(xb - xa, yb - ya), ang = Math.atan2(yb - ya, xb - xa), mx = (xa + xb) / 2, my = (ya + yb) / 2;
    girder.push([mx, my - 1.1, z, L + 0.05, 2.1, 2 * hw - 2, ang]);
    for (const s of [-1, 1]) walls.push([mx, my + 0.55, z + s * (hw + 0.25), L + 0.05, 1.1, 0.5, ang]);
  }
  for (let x = b.a0 + 25; x < b.a1 - 10; x += 50) {
    const y = ceDeckH(x);
    if (y < 1.5) continue;
    piers.push([x, (y - 2.2 - 14) / 2, z, 3.2, y - 2.2 + 14, 2 * hw - 4, 0]);
    piers.push([x, y - 2.6, z, 4, 1, 2 * hw + 1, 0]);   // pier cap
    G.static.add({ minX: x - 1.6, maxX: x + 1.6, minZ: z - hw + 2, maxZ: z + hw - 2, minY: -14, maxY: y - 2.2, noRay: false });
  }
  for (let x = b.a0 + 20; x < b.a1; x += 40) for (const s of [-1, 1]) {
    const y = ceDeckH(x);
    lamps.push([x, y + 4.6, z + s * (hw - 0.2), 0.22, 9, 0.22, 0]);
    heads.push([x, y + 9.1, z + s * (hw - 1.1), 1.8, 0.2, 0.5, 0]);
  }
  const put = (list, mat, shadow = true) => {
    const im = new THREE.InstancedMesh(unit, mat, list.length);
    list.forEach(([x, y, zz, sx, sy, sz, ang], i) => { dm.position.set(x, y, zz); dm.rotation.set(0, 0, ang); dm.scale.set(sx, sy, sz); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); });
    im.castShadow = shadow; im.receiveShadow = true; scene.add(im);
  };
  const concrete = new THREE.MeshStandardMaterial({ color: 0xcfcac0, roughness: 0.85 });
  put(girder, concrete); put(piers, concrete); put(walls, M.concrete); put(lamps, M.dark, false); put(heads, lightM, false);
  // barrier colliders so cars stay on the deck
  for (const s of [-1, 1]) for (let x = b.a0 - 2; x < b.a1 + 2; x += 10) G.static.add({ minX: x, maxX: x + 10.5, minZ: z + s * (hw + 0.25) - 0.25, maxZ: z + s * (hw + 0.25) + 0.25, minY: -30, maxY: 40, rail: true, noRay: true });
  // three white cable-stayed pylons with harps of stay cables
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.45 });
  const cab = [];
  for (const px of CE_PYLONS) {
    const y0 = ceDeckH(px), top = y0 + 74;
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, top + 14, 2.6), white); p.position.set(px, (top - 14) / 2, z + s * (hw + 1.9)); p.castShadow = true; scene.add(p);
      G.static.add({ minX: px - 1.1, maxX: px + 1.1, minZ: z + s * (hw + 1.9) - 1.3, maxZ: z + s * (hw + 1.9) + 1.3, minY: -14, maxY: top });
      for (let k = 1; k <= 9; k++) for (const dir of [-1, 1]) {
        const dx = dir * k * 7.2, ty = top - 4 - k * 2.6;
        cab.push(px, ty, z + s * (hw + 1.9), px + dx, ceDeckH(px + dx) + 0.8, z + s * (hw + 0.6));
      }
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2, 2.4, 2 * hw + 6), white); beam.position.set(px, y0 - 1.5, z); scene.add(beam);
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    for (const s of [-1, 1]) { const r = red.clone(); r.position.set(px, top + 0.4, z + s * (hw + 1.9)); scene.add(r); }
  }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cab, 3));
  scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0xffffff })));
  // bridge sign at the Westwood end
  const sg = TX.sign('CELESTE SEA BRIDGE', '1.0 km  •  CIUDAD CELESTE  →', '#0f2d4a', '#ffffff');
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.2), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.4, side: THREE.DoubleSide }));
  sm.position.set(b.a1 - 30, ceDeckH(b.a1 - 30) + 7.5, z); sm.rotation.y = Math.PI / 2; scene.add(sm);
  const gantry = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 2 * hw + 1), M.dark); gantry.position.set(b.a1 - 30.4, ceDeckH(b.a1 - 30) + 8.8, z); scene.add(gantry);
}

// ---------------------------------------------------------------- map
export function drawCelesteMap(ctx, P, s) {
  ctx.fillStyle = '#d8cba2';
  ctx.beginPath();
  for (let k = 0; k <= 96; k++) {
    const a = k / 96 * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    const [x, y] = P(CE.cx + CE.rx * Math.sign(c) * Math.abs(c) ** (2 / PW), CE.cz + CE.rz * Math.sign(sn) * Math.abs(sn) ** (2 / PW));
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.fill();
  const rect = (col, x0, z0, w, d) => { ctx.fillStyle = col; const [a, b] = P(x0, z0); ctx.fillRect(a, b, w * s, d * s); };
  rect('#5f8747', XL[0] - 30, ZL[0] - 30, XL[XL.length - 1] - XL[0] + 60, ZL[ZL.length - 1] - ZL[0] + 60);
  rect('#555a61', XL[0] - HW, ZL[0] - HW, XL[XL.length - 1] - XL[0] + 2 * HW, ZL[ZL.length - 1] - ZL[0] + 2 * HW);
  rect('#555a61', XL[XL.length - 1], CE_BRIDGE.c - HW, CE_BRIDGE.a0 - XL[XL.length - 1] + 4, 2 * HW);
  rect('#6d7178', CE_BRIDGE.a0, CE_BRIDGE.c - CE_BRIDGE.halfW, CE_BRIDGE.a1 - CE_BRIDGE.a0, CE_BRIDGE.halfW * 2);
  rect('#555a61', CE_BRIDGE.a1 - 2, CE_BRIDGE.c - HW, -790 - CE_BRIDGE.a1 + 2, 2 * HW);
  rect('#c9c2ae', CE_PLAZA.minX, CE_PLAZA.minZ, CE_PLAZA.maxX - CE_PLAZA.minX, CE_PLAZA.maxZ - CE_PLAZA.minZ);
  ctx.fillStyle = '#e8d9a8'; const [tx, tz] = P(CE_TOWER.x, CE_TOWER.z); ctx.beginPath(); ctx.arc(tx, tz, 42 * s, 0, 7); ctx.fill();
  ctx.fillStyle = '#9a8f78'; ctx.beginPath(); ctx.arc(tx, tz, 12 * s, 0, 7); ctx.fill();
}
