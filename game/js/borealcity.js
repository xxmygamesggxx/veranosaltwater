// Puerto Aurora: Isla Boreal's modern port city, built round the round Bahía Aurora.
//  - a skyline of glass towers that rises toward the bay (offices east, residential towers west, hotels on the water)
//  - the Hotel Aurora Arc: two 150 m towers that lean together and meet in a sky deck over the west shore
//  - the Aurora Eye, a 92 m observation wheel on the east shore; the Galería Cristal, a mall under glass domes;
//    the Pista de Hielo Aurora (an open-air ice rink); a lit promenade all round the bay with a footbridge over its mouth
//  - the marina (pontoons + yachts inside the bay), the ferry terminal and its pier at the west end of the seafront,
//    and the container terminal in the east: stacks, four ship-to-shore cranes, a moored container ship, warehouses
import * as THREE from 'three';
import { G, seeded, clamp, lerp } from './game.js';
import * as TX from './textures.js';
import { BO_CITY, BO_BAY, BO_PORT, BO_SPOTS, BO_DECKS, BCX, BCZ, CITY_BLOCKS, PROMENADES, boHeight } from './boreal.js';

export const AURORA_EYE = { x: 352, z: -1400, r: 44, hub: 50, cabins: 24 };   // the wheel turns in the x = const plane, facing the bay
export const RINK = { minX: 258, maxX: 302, minZ: -1546, maxZ: -1508 };
export function buildBorealCity(scene, M, H) {
  const { mesh, boxGeo, parkedSpots } = H;
  const R = seeded(2718);
  const mapRect = (col, x0, z0, w, d) => G.boMap.push([col, x0, z0, w, d]);
  const mat = (c, r = 0.8, m = 0, e) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...(e || {}) });
  const gMin = (x0, x1, z0, z1) => Math.min(boHeight(x0, z0), boHeight(x1, z0), boHeight(x0, z1), boHeight(x1, z1), boHeight((x0 + x1) / 2, (z0 + z1) / 2));
  const solid = (w, h, d, m, x, y0, z, col = true, tile = [8, 7]) => {
    const o = mesh(boxGeo(w, h, d, tile), m, x, y0 + h / 2, z, scene);
    if (col) G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y0, maxY: y0 + h });
    return o;
  };
  const vis = (w, h, d, m, x, y, z, cast = true) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, scene, cast);
  const snowMat = mat(0xf6f9fc, 0.95);
  const snowCap = (w, d, x, y, z) => vis(w + 0.3, 0.35, d + 0.3, snowMat, x, y + 0.17, z, false);   // snow lying on every flat roof

  // glass towers: curtain-wall facades in cold blues and teals, faintly lit windows (the day/night system brightens them)
  const STYLES = [
    { wall: '#3c5466', frame: '#a9b8c4', glass: '#1e3446', glassTop: '#8fb3cf', glassBot: '#122030', winW: 1, winH: 1, curtain: true },
    { wall: '#2e4a52', frame: '#c4d0d6', glass: '#1a3038', glassTop: '#7fb5c2', glassBot: '#0f1d24', winW: 1, winH: 1, curtain: true },
    { wall: '#4a4f58', frame: '#d9dde2', glass: '#232c38', glassTop: '#9fb2c9', glassBot: '#151b24', winW: 1, winH: 1, curtain: true },
    { wall: '#d8dadc', frame: '#5d6670', glass: '#2a3644', glassTop: '#8aa5bd', glassBot: '#18212b', winW: 0.78, winH: 0.72 },
    { wall: '#b9c2c8', frame: '#ffffff', glass: '#26323e', glassTop: '#7e9cb6', glassBot: '#141c24', winW: 0.7, winH: 0.66 },
    { wall: '#7c8a93', frame: '#e8ecef', glass: '#233140', glassTop: '#90acc4', glassBot: '#131b24', winW: 0.86, winH: 0.8 },
  ];
  const towerMats = STYLES.map((st) => { const f = TX.facade(st); return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, metalness: st.curtain ? 0.5 : 0.15, emissive: 0xffe2b0, emissiveMap: f.map, emissiveIntensity: 0.06 }); });
  const roofMat = mat(0x6d737a, 0.8), podMat = mat(0xa7adb3, 0.7), crownMat = mat(0x9ec9e8, 0.2, 0.6, { emissive: 0x6fb8ff, emissiveIntensity: 0.35 });
  const tower = (x, z, w, d, h, mi, crown = false) => {
    const y0 = gMin(x - w / 2, x + w / 2, z - d / 2, z + d / 2) - 0.3;
    const m = towerMats[mi % towerMats.length];
    solid(w, h, d, [m, m, roofMat, roofMat, m, m], x, y0, z, true, [8, 7]);
    snowCap(w, d, x, y0 + h, z);
    if (crown) { vis(w * 0.7, 6, d * 0.7, crownMat, x, y0 + h + 3, z); snowCap(w * 0.7, d * 0.7, x, y0 + h + 6, z); vis(0.4, 14, 0.4, mat(0xcccccc, 0.4, 0.8), x, y0 + h + 13, z); }
    mapRect('#7f8891', x - w / 2, z - d / 2, w, d);
    return y0 + h;
  };
  const distBay = (x, z) => Math.hypot(x - BO_BAY.x, z - BO_BAY.z);

  // ================================================================== the blocks
  for (const b of CITY_BLOCKS) {
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, bw = b.maxX - b.minX, bd = b.maxZ - b.minZ;
    if (b.bi === 5 && b.bj === 1) continue;   // the Galería Cristal (below)
    if (b.bi === 6 && b.bj === 1) continue;   // the ice rink square
    if (b.bi === 11 && b.bj === 3) continue;  // the port gate: a bus depot and parking
    const near = Math.exp(-distBay(cx, cz) / 230);
    const podH = 7 + R() * 5;
    const y0 = gMin(b.minX, b.maxX, b.minZ, b.maxZ) - 0.3;
    // podium: shops / lobbies over the whole block, set back from the pavement
    const pm = [podMat, podMat, roofMat, roofMat, podMat, podMat];
    solid(bw - 4, podH, bd - 4, pm, cx, y0, cz, true, [6, 4]);
    snowCap(bw - 4, bd - 4, cx, y0 + podH, cz);
    mapRect('#9aa1a8', b.minX + 2, b.minZ + 2, bw - 4, bd - 4);
    // shop windows along the street side of the podium: a lit band
    const band = mat(0x2b3a48, 0.2, 0.4, { emissive: 0xffd9a0, emissiveIntensity: 0.12 });
    for (const s of [-1, 1]) vis(bw - 4.4, 3.2, 0.2, band, cx, y0 + 2, cz + s * (bd / 2 - 1.9), false);
    // towers on the podium: one or two, taller near the bay
    const twoT = bw > 50 && R() < 0.65;
    const n = twoT ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const tw = twoT ? 18 + R() * 6 : 24 + R() * 8, td = 18 + R() * 10;
      const tx = twoT ? cx + (k ? 1 : -1) * (bw / 4 - 1) : cx + (R() - 0.5) * 6, tz = cz + (R() - 0.5) * 6;
      const h = 34 + near * 140 * (0.65 + R() * 0.55) + (b.bi >= 8 ? 15 : 0);
      tower(tx, tz, tw, td, h, Math.floor(R() * 6), h > 110);
    }
    BO_SPOTS.shops.push({ x: cx, z: b.maxZ + 0.5, name: null, bi: b.bi, bj: b.bj });
  }

  // ================================================================== Hotel Aurora Arc: two towers leaning together over the west shore
  {
    const baseX0 = 118, baseX1 = 150, z0 = -1452, z1 = -1376, zc = (z0 + z1) / 2, y0 = gMin(baseX0 - 10, baseX1 + 10, z0, z1) - 0.2;
    const glass = towerMats[1], deckM = mat(0xdfe6ec, 0.4, 0.3);
    const legs = [[z0 + 9, 1], [z1 - 9, -1]];   // two slabs, leaning toward each other (along z)
    const segH = 6, segs = 24, H_ = segs * segH;
    for (const [lz, dir] of legs) {
      for (let s = 0; s < segs; s++) {
        const t = s / segs, lean = Math.pow(t, 1.8) * 26 * dir;
        const w = 30 - t * 6, d = 16;
        const o = mesh(boxGeo(w, segH + 0.02, d, [8, 7]), glass, (baseX0 + baseX1) / 2, y0 + s * segH + segH / 2, lz + lean, scene);
        if (s < 4) G.static.add({ minX: (baseX0 + baseX1) / 2 - w / 2, maxX: (baseX0 + baseX1) / 2 + w / 2, minZ: lz + lean - d / 2, maxZ: lz + lean + d / 2, minY: y0, maxY: y0 + (s + 1) * segH });
        void o;
      }
    }
    // the sky deck joining the tops, with a glowing rim and snow on it
    vis(34, 4, 48, deckM, (baseX0 + baseX1) / 2, y0 + H_ + 2, zc);
    vis(34.5, 0.6, 48.5, crownMat, (baseX0 + baseX1) / 2, y0 + H_ + 0.4, zc, false);
    snowCap(34, 48, (baseX0 + baseX1) / 2, y0 + H_ + 4, zc);
    // the lobby between the legs
    solid(30, 12, 40, [podMat, podMat, roofMat, roofMat, podMat, podMat], (baseX0 + baseX1) / 2, y0, zc, true, [6, 4]);
    snowCap(30, 40, (baseX0 + baseX1) / 2, y0 + 12, zc);
    mapRect('#6f8aa6', baseX0, z0, baseX1 - baseX0, z1 - z0);
    const sg = TX.sign('HOTEL AURORA ARC', '★★★★★  •  SKY DECK 150 M', '#0f2236', '#bfe3ff');
    const s = mesh(new THREE.PlaneGeometry(14, 2.8), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.5 }), baseX1 + 0.3, y0 + 9, zc, scene, false); s.rotation.y = Math.PI / 2;
    BO_SPOTS.hotels.push({ name: 'Hotel Aurora Arc', stars: 5, x: baseX1 + 3, z: zc, price: 420, sky: [(baseX0 + baseX1) / 2, y0 + H_ + 4.2, zc] });
    BO_SPOTS.arcDeckY = y0 + H_ + 4.2;
    G.boDecks = G.boDecks || [];
    BO_DECKS.push({ minX: baseX0 - 2, maxX: baseX1 + 2, minZ: zc - 24, maxZ: zc + 24, y: y0 + H_ + 4.2 });
  }

  // ================================================================== the Aurora Eye
  {
    const E = AURORA_EYE, y0 = boHeight(E.x, E.z);
    const steel = mat(0xdde3e8, 0.35, 0.7), lightM = mat(0xffffff, 0.3, 0.2, { emissive: 0x9fd8ff, emissiveIntensity: 0.6 });
    const g = new THREE.Group(); g.position.set(E.x, y0 + E.hub, E.z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(E.r, 0.7, 8, 96), steel); rim.rotation.y = Math.PI / 2; g.add(rim);
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(E.r - 3, 0.35, 6, 96), lightM); rim2.rotation.y = Math.PI / 2; g.add(rim2);
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, sp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, E.r, 4), steel); sp.position.set(0, Math.sin(a) * E.r / 2, Math.cos(a) * E.r / 2); sp.rotation.x = a - Math.PI / 2; sp.rotation.x = -a + Math.PI / 2; g.add(sp); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 6, 16), steel); hub.rotation.z = Math.PI / 2; g.add(hub);
    g.traverse((o) => { o.userData.noBatch = true; });
    scene.add(g);
    // A-frame legs on both sides
    for (const s of [-1, 1]) for (const f of [-1, 1]) {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1, Math.hypot(E.hub, 24), 8), steel);
      lg.position.set(E.x + s * 4, y0 + E.hub / 2, E.z + f * 12); lg.rotation.x = -f * Math.atan2(24, E.hub); lg.userData.noBatch = true; scene.add(lg);
      G.static.add({ minX: E.x + s * 4 - 1, maxX: E.x + s * 4 + 1, minZ: E.z + f * 24 - 1.2, maxZ: E.z + f * 24 + 1.2, minY: y0, maxY: y0 + 6 });
    }
    // boarding platform
    solid(10, 0.6, 12, mat(0x9aa3ab, 0.7), E.x, y0, E.z, false);
    mapRect('#c0d6e8', E.x - 3, E.z - E.r, 6, E.r * 2);
    G.boWheel = { group: g, ...E, y0, base: [E.x - 8, E.z] };
    BO_SPOTS.wheel = [E.x - 8, E.z];
  }

  // ================================================================== Galería Cristal (glass-domed mall) and the ice rink
  {
    const b = CITY_BLOCKS.find((q) => q.bi === 5 && q.bj === 1);
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, w = b.maxX - b.minX - 4, d = b.maxZ - b.minZ - 4, y0 = gMin(b.minX, b.maxX, b.minZ, b.maxZ) - 0.3;
    const wall = mat(0xe9edf1, 0.6);
    solid(w, 10, d, [wall, wall, roofMat, roofMat, wall, wall], cx, y0, cz, true, [6, 4]);
    const domeM = new THREE.MeshPhysicalMaterial({ color: 0xbfe2ff, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.3, emissive: 0x4fa3e0, emissiveIntensity: 0.15 });
    for (const [dx, r] of [[-14, 13], [10, 17], [26, 9]]) {
      const dm = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeM); dm.position.set(cx + dx * (w / 70), y0 + 10, cz); dm.userData.noBatch = true; scene.add(dm);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.25, 6, 40), mat(0xf4f8fb, 0.4, 0.5)); ring.rotation.x = Math.PI / 2; ring.position.set(cx + dx * (w / 70), y0 + 10.1, cz); scene.add(ring);
    }
    const sg = TX.sign('GALERÍA CRISTAL', 'SHOPPING • DINING • CINEMA', '#123049', '#e6f4ff');
    const s = mesh(new THREE.PlaneGeometry(16, 3.2), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.5 }), cx, y0 + 7, b.maxZ - 1.7, scene, false);
    void s;
    mapRect('#a9c6dc', cx - w / 2, cz - d / 2, w, d);
    BO_SPOTS.mall = [cx, b.maxZ + 1.2];
    // the rink square next door: an ice sheet with boards, a skate hut and lights
    const r = RINK, ry = gMin(r.minX, r.maxX, r.minZ, r.maxZ) + 0.12;
    const ice = new THREE.Mesh(new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ), mat(0xdff2ff, 0.05, 0.1)); ice.rotation.x = -Math.PI / 2; ice.position.set((r.minX + r.maxX) / 2, ry, (r.minZ + r.maxZ) / 2); ice.receiveShadow = true; scene.add(ice);
    const board = mat(0xffffff, 0.5);
    for (const [x0, z0, x1, z1] of [[r.minX, r.minZ, r.maxX, r.minZ], [r.minX, r.maxZ, (r.minX + r.maxX) / 2 - 2.5, r.maxZ], [(r.minX + r.maxX) / 2 + 2.5, r.maxZ, r.maxX, r.maxZ], [r.minX, r.minZ, r.minX, r.maxZ], [r.maxX, r.minZ, r.maxX, r.maxZ]]) {
      const L = Math.hypot(x1 - x0, z1 - z0); const o = vis(x0 === x1 ? 0.2 : L, 1.1, x0 === x1 ? L : 0.2, board, (x0 + x1) / 2, ry + 0.55, (z0 + z1) / 2, false);
      void o; G.static.add({ minX: Math.min(x0, x1) - 0.1, maxX: Math.max(x0, x1) + 0.1, minZ: Math.min(z0, z1) - 0.1, maxZ: Math.max(z0, z1) + 0.1, minY: ry, maxY: ry + 1.1 });
    }
    // (a 5 m gap in the south boards lets you step onto the ice)
    solid(8, 3.4, 5, [wall, wall, roofMat, roofMat, wall, wall], r.maxX + 5, ry - 0.1, r.maxZ + 3.5, true, [4, 3]);
    snowCap(8, 5, r.maxX + 5, ry + 3.3, r.maxZ + 3.5);
    mapRect('#dff2ff', r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    BO_SPOTS.rink = { ...r, y: ry, hut: [r.maxX + 5, r.maxZ + 7] };
    // a big decorated tree in the square, on the paved strip west of the rink (north of the rink is the street)
    const tx = r.minX - 6, tz = (r.minZ + r.maxZ) / 2, ty = boHeight(tx, tz);
    const tree = new THREE.Mesh(new THREE.ConeGeometry(4, 14, 10), mat(0x1d4430, 0.9)); tree.position.set(tx, ty + 7.5, tz); scene.add(tree);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), mat(0xffe27a, 0.3, 0.2, { emissive: 0xffd34a, emissiveIntensity: 1.2 })); star.position.set(tx, ty + 15.2, tz); scene.add(star);
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 90);
    const m4 = new THREE.Matrix4(), cols = [0xff4040, 0xffd040, 0x40a0ff, 0x60ff80, 0xffffff];
    for (let i = 0; i < 90; i++) { const t = i / 90, a = t * 40, rr = 3.8 * (1 - t) + 0.3; bulbs.setMatrixAt(i, m4.makeTranslation(tx + Math.cos(a) * rr, ty + 1 + t * 13, tz + Math.sin(a) * rr)); bulbs.setColorAt(i, new THREE.Color(cols[i % cols.length])); }
    bulbs.instanceMatrix.needsUpdate = true; bulbs.userData.noBatch = true; scene.add(bulbs);
    G.static.add({ minX: tx - 2, maxX: tx + 2, minZ: tz - 2, maxZ: tz + 2, minY: ty, maxY: ty + 15 });
  }

  // ================================================================== the promenade round the bay: lamps, light strip, benches, the footbridge
  {
    const lampPos = [];
    const segs = 40;
    for (let i = 0; i < segs; i++) {
      const a = i / segs * Math.PI * 2, x = BO_BAY.x + Math.cos(a) * (BO_BAY.r + 3), z = BO_BAY.z + Math.sin(a) * (BO_BAY.r + 3);
      if (z > BO_BAY.z + 20 && Math.abs(x - BO_BAY.x) < (BO_BAY.ch1 - BO_BAY.ch0) / 2 + 3) continue;
      lampPos.push({ x, y: boHeight(x, z), z, rot: -a });
    }
    // the coloured light strip on the quay edge (boreallife.js cycles its colour at night)
    const strip = new THREE.Mesh(new THREE.TorusGeometry(BO_BAY.r + 0.9, 0.18, 6, 120), new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0x58c8ff, emissiveIntensity: 0.4 }));
    strip.rotation.x = Math.PI / 2; strip.position.set(BO_BAY.x, boHeight(BO_BAY.x, BO_BAY.z - BO_BAY.r - 4) + 0.15, BO_BAY.z); strip.userData.noBatch = true; scene.add(strip);
    G.boBayLight = strip.material;
    // lamps: a slim post with a glowing globe
    const postG = new THREE.CylinderGeometry(0.08, 0.1, 4.6, 6); postG.translate(0, 2.3, 0);
    const globeG = new THREE.SphereGeometry(0.32, 10, 8); globeG.translate(0, 4.8, 0);
    const posts = new THREE.InstancedMesh(postG, mat(0x2c3238, 0.5, 0.6), lampPos.length), globes = new THREE.InstancedMesh(globeG, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1cf, emissiveIntensity: 0.5 }), lampPos.length);
    const m4 = new THREE.Matrix4();
    lampPos.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); posts.setMatrixAt(i, m4); globes.setMatrixAt(i, m4); G.static.add({ minX: p.x - 0.15, maxX: p.x + 0.15, minZ: p.z - 0.15, maxZ: p.z + 0.15, minY: p.y, maxY: p.y + 4.6, prop: true }); });
    for (const im of [posts, globes]) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.userData.noBatch = true; scene.add(im); }
    G.boGlobes = globes.material;
    (G.czLamps || (G.czLamps = []));   // (the shared lamp-light pool uses world lamps; the globes glow on their own)
    // railings on the quay edge
    const railM = mat(0x9aa6b0, 0.4, 0.7);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(BO_BAY.r + 0.5, 0.05, 4, 120), railM); rail.rotation.x = Math.PI / 2; rail.position.set(BO_BAY.x, strip.position.y + 0.95, BO_BAY.z); rail.userData.noBatch = true; scene.add(rail);
    // the footbridge over the bay mouth: a shallow arch with a flat deck you can walk
    const fz = -1336, fy = Math.max(boHeight(BO_BAY.ch0 - 4, fz), boHeight(BO_BAY.ch1 + 4, fz)) + 0.05;
    BO_DECKS.push({ minX: BO_BAY.ch0 - 2, maxX: BO_BAY.ch1 + 2, minZ: fz - 3, maxZ: fz + 3, y: fy });
    vis(BO_BAY.ch1 - BO_BAY.ch0 + 4, 0.35, 6, mat(0xe4e8ec, 0.5, 0.2), (BO_BAY.ch0 + BO_BAY.ch1) / 2, fy - 0.18, fz);
    const arch = new THREE.Mesh(new THREE.TorusGeometry((BO_BAY.ch1 - BO_BAY.ch0) / 2 + 2, 0.3, 6, 32, Math.PI), mat(0xf2f4f6, 0.3, 0.6)); arch.position.set((BO_BAY.ch0 + BO_BAY.ch1) / 2, fy, fz); scene.add(arch);
    for (const s of [-1, 1]) vis(BO_BAY.ch1 - BO_BAY.ch0 + 4, 1, 0.08, railM, (BO_BAY.ch0 + BO_BAY.ch1) / 2, fy + 0.5, fz + s * 2.9, false);
    mapRect('#e4e8ec', BO_BAY.ch0 - 2, fz - 3, BO_BAY.ch1 - BO_BAY.ch0 + 4, 6);
    // benches and planted pines on the promenade strips
    for (const p of PROMENADES) {
      const along = p.maxX - p.minX > p.maxZ - p.minZ;
      for (let t = 10; t < (along ? p.maxX - p.minX : p.maxZ - p.minZ) - 8; t += 22) {
        const x = along ? p.minX + t : (p.side === 'w' ? p.minX + 4 : p.maxX - 4), z = along ? p.maxZ - 3 : p.minZ + t;
        const y = boHeight(x, z);
        vis(along ? 2 : 0.6, 0.45, along ? 0.6 : 2, mat(0x6b4a2e, 0.8), x, y + 0.45, z);
        const pine = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5, 7), mat(0x24483a, 0.9)); pine.position.set(x + (along ? 6 : 0), y + 3, z + (along ? 0 : 6)); scene.add(pine);
        const pc = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 7), snowMat); pc.position.set(x + (along ? 6 : 0), y + 4.7, z + (along ? 0 : 6)); scene.add(pc);
        G.static.add({ minX: x + (along ? 6 : 0) - 0.4, maxX: x + (along ? 6 : 0) + 0.4, minZ: z + (along ? 0 : 6) - 0.4, maxZ: z + (along ? 0 : 6) + 0.4, minY: y, maxY: y + 5, prop: true });
      }
    }
    // cafés and restaurants on the promenade: kiosks with a little glass pavilion each
    const pav = (x, z, name, kind, rot = 0) => {
      const y = boHeight(x, z);
      const g = new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 4.5), new THREE.MeshPhysicalMaterial({ color: 0xd8ecf7, transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.2, emissive: 0xffd9a0, emissiveIntensity: 0.15 }));
      g.position.set(x, y + 1.6, z); g.rotation.y = rot; g.userData.noBatch = true; scene.add(g);
      vis(6.4, 0.3, 4.9, snowMat, x, y + 3.35, z, false);
      const sg = TX.sign(name.toUpperCase(), kind, '#1b2c3a', '#ffe6b0');
      const s = mesh(new THREE.PlaneGeometry(5, 1), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.5 }), x, y + 3.9, z, scene, false); s.rotation.y = rot;
      G.static.add({ minX: x - 3, maxX: x + 3, minZ: z - 2.2, maxZ: z + 2.2, minY: y, maxY: y + 3.2 });
      const fx = Math.sin(rot) * 3.4, fz2 = Math.cos(rot) * 3.4;
      BO_SPOTS.cafes.push({ name, kind, x: x + fx, z: z + fz2, at: [x, z] });
      mapRect('#c9a77a', x - 3, z - 2.2, 6, 4.4);
    };
    pav(140, -1340, 'Café Escarcha', 'CAFÉ • HOT CHOCOLATE');
    pav(-120, -1330, 'Marisquería del Puerto', 'SEAFOOD RESTAURANT');
    pav(30, -1330, 'Panadería Aurora', 'BAKERY • CAFÉ');
    pav(400, -1330, 'Ramen Boreal', 'NOODLE BAR');
    pav(560, -1330, 'Grill del Muelle', 'STEAKHOUSE');
    pav(340, -1470, 'Bistró de la Rueda', 'BISTRO', Math.PI / 2);
  }

  // ================================================================== the marina in the bay: pontoons and yachts
  {
    const py = boHeight(BO_BAY.x - BO_BAY.r - 4, BO_BAY.z) - 0.25;
    const wood = mat(0x8a6a48, 0.85);
    const deck = (x0, x1, z0, z1) => { BO_DECKS.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y: py }); vis(x1 - x0, 0.3, z1 - z0, wood, (x0 + x1) / 2, py - 0.15, (z0 + z1) / 2, false); mapRect('#8a6a44', x0, z0, x1 - x0, z1 - z0); };
    deck(BO_BAY.x - BO_BAY.r - 2, BO_BAY.x - 20, BO_BAY.z - 1.5, BO_BAY.z + 1.5);    // the main walkway from the west quay
    for (const fx of [BO_BAY.x - 62, BO_BAY.x - 44, BO_BAY.x - 26]) deck(fx - 1, fx + 1, BO_BAY.z - 26, BO_BAY.z + 26);
    const hullM = mat(0xf7f8fa, 0.35, 0.1), cabM = mat(0x1c2a36, 0.2, 0.5), teak = mat(0xa27b55, 0.8);
    const yachts = [];
    for (const fx of [BO_BAY.x - 62, BO_BAY.x - 44, BO_BAY.x - 26]) for (const s of [-1, 1]) for (const dz of [-16, 0, 16]) {
      if (R() < 0.25) continue;
      const L = 9 + R() * 7, x = fx + s * 4.5, z = BO_BAY.z + dz;
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, L), hullM); hull.position.y = 0.3; g.add(hull);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3, 4), hullM); bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.scale.set(1, 1, 0.5); bow.position.set(0, 0.3, L / 2 + 1.2); g.add(bow);
      const dk = new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, L * 0.9), teak); dk.position.y = 1.15; g.add(dk);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, L * 0.45), cabM); cab.position.set(0, 1.8, -L * 0.05); g.add(cab);
      const snow = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, L * 0.45), snowMat); snow.position.set(0, 2.5, -L * 0.05); g.add(snow);
      if (R() < 0.5) { const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, L * 1.2, 5), hullM); mast.position.set(0, 1.2 + L * 0.6, L * 0.1); g.add(mast); }
      g.position.set(x, -0.5, z); g.rotation.y = R() < 0.5 ? 0 : Math.PI;
      g.traverse((o) => { o.userData.noBatch = true; o.castShadow = true; });
      scene.add(g); yachts.push(g);
    }
    G.boYachts = yachts;
    BO_SPOTS.marina = [BO_BAY.x - BO_BAY.r - 4, BO_BAY.z];
  }

  // ================================================================== the ferry terminal and its pier (west end of the seafront)
  {
    const fx = -205, qz = BO_CITY.maxZ;
    const y = boHeight(fx - 30, qz - 15);
    const wall = mat(0xe8ecef, 0.5), glass = new THREE.MeshPhysicalMaterial({ color: 0xa8cfe6, transparent: true, opacity: 0.5, roughness: 0.05, metalness: 0.3 });
    solid(40, 8, 18, [wall, wall, roofMat, roofMat, glass, glass], fx - 40, y, qz - 14, true, [6, 4]);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 44, 24, 1, false, 0, Math.PI), mat(0xcfd8df, 0.4, 0.4)); roof.rotation.z = Math.PI / 2; roof.scale.set(1, 1, 0.45); roof.position.set(fx - 40, y + 8, qz - 14); roof.userData.noBatch = true; scene.add(roof);
    const rs = new THREE.Mesh(new THREE.CylinderGeometry(14.2, 14.2, 44, 24, 1, false, Math.PI * 0.25, Math.PI * 0.5), snowMat); rs.rotation.z = Math.PI / 2; rs.scale.set(1, 1, 0.46); rs.position.set(fx - 40, y + 8.1, qz - 14); rs.userData.noBatch = true; scene.add(rs);
    const sg = TX.sign('TERMINAL DE FERRIS', 'PUERTO AURORA  •  CORAL BEACH  •  ESMERALDA', '#0d3b66', '#ffffff');
    mesh(new THREE.PlaneGeometry(14, 2.8), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.5 }), fx - 40, y + 6, qz - 4.8, scene, false);
    mapRect('#cfd8df', fx - 60, qz - 23, 40, 18);
    // the pier: a long deck straight out to sea, at quay height
    const py = boHeight(fx, qz - 3) + 0.02;
    BO_DECKS.push({ minX: fx - 7, maxX: fx + 7, minZ: qz - 2, maxZ: qz + 66, y: py });
    vis(14, 0.5, 68, mat(0x9ca4ab, 0.8), fx, py - 0.25, qz + 32, false);
    for (let z = qz + 4; z < qz + 66; z += 8) for (const s of [-1, 1]) vis(0.6, py + 6, 0.6, mat(0x5a5f64, 0.9), fx + s * 6.5, (py - 6) / 2, z, false);
    for (const s of [-1, 1]) vis(0.1, 1, 66, mat(0x9aa6b0, 0.4, 0.7), fx + s * 6.9, py + 0.5, qz + 33, false);
    mapRect('#9ca4ab', fx - 7, qz - 2, 14, 68);
    Object.assign(BO_SPOTS.ferryIsland, { kiosk: [fx - 3, qz - 4], arrive: [fx - 6, qz - 8, Math.PI], car: [fx - 60, qz - 36, Math.PI / 2], dock: [fx + 14, qz + 46, Math.PI], pier: [fx, qz + 60] });
    BO_SPOTS.ferryQueue = [[fx, qz + 30], [fx + 2, qz + 40], [fx - 2, qz + 50]];
  }

  // ================================================================== the container terminal
  {
    const P_ = BO_PORT, y = P_.y;
    const COLS = [0xb0392b, 0x1f5f9e, 0x2c7a4b, 0xd18b1f, 0x6c3d8c, 0x8d8f93, 0xc4c7ca, 0x0f6f73, 0xa44f2b];
    const boxes = [];
    const stackRow = (x0, x1, z) => {
      let any = false, top = 0;
      for (let x = x0; x + 12.2 <= x1; x += 12.6) {
        const n = 1 + Math.floor(R() * 4);
        for (let k = 0; k < n; k++) boxes.push({ x: x + 6.1, y: y + 1.3 + k * 2.6, z, c: COLS[Math.floor(R() * COLS.length)] });
        top = Math.max(top, n * 2.6); any = true;
      }
      if (any) G.static.add({ minX: x0, maxX: x1, minZ: z - 1.25, maxZ: z + 1.25, minY: y, maxY: y + top });
    };
    for (const [x0, x1] of [[760, 890], [910, 1030]]) for (let z = -1505; z < -1432; z += 3.4) stackRow(x0, x1, z);
    for (const [x0, x1] of [[760, 890], [910, 1030]]) for (let z = -1405; z < -1368; z += 3.4) stackRow(x0, x1, z);
    const cg = new THREE.BoxGeometry(12.2, 2.55, 2.44);
    const im = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.3 }), boxes.length);
    const m4 = new THREE.Matrix4();
    boxes.forEach((b, i) => { im.setMatrixAt(i, m4.makeTranslation(b.x, b.y, b.z)); im.setColorAt(i, new THREE.Color(b.c)); });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; im.userData.noBatch = true; scene.add(im);
    // snow on the top containers (one white lid per stack top)
    const lids = boxes.filter((b, i) => !boxes[i + 1] || boxes[i + 1].x !== b.x || boxes[i + 1].z !== b.z);
    const lid = new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 0.12, 2.44), snowMat, lids.length);
    lids.forEach((b, i) => lid.setMatrixAt(i, m4.makeTranslation(b.x, b.y + 1.33, b.z)));
    lid.instanceMatrix.needsUpdate = true; lid.computeBoundingSphere(); lid.userData.noBatch = true; scene.add(lid);
    mapRect('#8d6e5e', 760, -1505, 270, 75); mapRect('#8d6e5e', 760, -1405, 270, 38);
    // ship-to-shore cranes on the quay, booms out over the water
    const craneM = mat(0xd9a21b, 0.5, 0.4), dark = mat(0x2a2c30, 0.6, 0.4);
    const cranes = [];
    for (const cx of [800, 860, 920, 980]) {
      const g = new THREE.Group(); g.position.set(cx, y, P_.maxZ - 12);
      for (const sx of [-7, 7]) for (const sz of [-8, 8]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 40, 1.2), craneM); l.position.set(sx, 20, sz); g.add(l); }
      for (const sz of [-8, 8]) { const t = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.6, 1.2), craneM); t.position.set(0, 40, sz); g.add(t); }
      const boom = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 70), craneM); boom.position.set(0, 44, 22); g.add(boom);
      const back = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 20), craneM); back.position.set(0, 44, -18); g.add(back);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), dark); cab.position.set(0, 41, 20); g.add(cab);
      const trolley = new THREE.Group(); const tb = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 3), dark); trolley.add(tb);
      const cable = new THREE.Mesh(new THREE.BoxGeometry(0.1, 20, 0.1), dark); cable.position.y = -10; trolley.add(cable);
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.44, 2.55, 12.2), new THREE.MeshStandardMaterial({ color: COLS[cranes.length * 2], roughness: 0.7 })); box.position.y = -21; box.rotation.y = Math.PI / 2; trolley.add(box);
      trolley.position.set(0, 42.5, 10); g.add(trolley);
      const snow = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 90), snowMat); snow.position.set(0, 45.3, 12); g.add(snow);
      g.traverse((o) => { o.userData.noBatch = true; o.castShadow = true; });
      scene.add(g);
      for (const sx of [-7, 7]) for (const sz of [-8, 8]) G.static.add({ minX: cx + sx - 0.6, maxX: cx + sx + 0.6, minZ: P_.maxZ - 12 + sz - 0.6, maxZ: P_.maxZ - 12 + sz + 0.6, minY: y, maxY: y + 40 });
      cranes.push({ g, trolley, cable, box, ph: R() * 6, x: cx });
      mapRect('#d9a21b', cx - 7, P_.maxZ - 20, 14, 16);
    }
    G.boCranes = cranes;
    // the container ship moored along the quay
    {
      const g = new THREE.Group(); g.position.set(890, 0, P_.maxZ + 17);
      const hull = new THREE.Mesh(new THREE.BoxGeometry(190, 12, 28), mat(0x23313d, 0.6, 0.3)); hull.position.y = 1; g.add(hull);
      const band = new THREE.Mesh(new THREE.BoxGeometry(190.2, 2.5, 28.2), mat(0x9e2b25, 0.7)); band.position.y = -3.8; g.add(band);
      const bowM = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 12, 16, 1, false, 0, Math.PI), mat(0x23313d, 0.6, 0.3)); bowM.rotation.y = Math.PI / 2; bowM.position.set(95, 1, 0); bowM.rotation.z = 0; g.add(bowM);
      const house = new THREE.Mesh(new THREE.BoxGeometry(14, 20, 26), mat(0xf2f2ee, 0.6)); house.position.set(-78, 17, 0); g.add(house);
      const hsnow = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.3, 26.2), snowMat); hsnow.position.set(-78, 27.2, 0); g.add(hsnow);
      const funnel = new THREE.Mesh(new THREE.BoxGeometry(6, 8, 6), mat(0x9e2b25, 0.6)); funnel.position.set(-86, 31, 0); g.add(funnel);
      const sb = [];
      for (let x = -66; x < 88; x += 12.6) for (let zz = -11; zz <= 11; zz += 2.5) { const n = 2 + Math.floor(R() * 4); for (let k = 0; k < n; k++) sb.push([x, 8.3 + k * 2.6, zz]); }
      const si = new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 2.55, 2.44), new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.3 }), sb.length);
      sb.forEach(([x, yy, zz], i) => { si.setMatrixAt(i, m4.makeTranslation(x, yy, zz)); si.setColorAt(i, new THREE.Color(COLS[Math.floor(R() * COLS.length)])); });
      si.instanceMatrix.needsUpdate = true; g.add(si);
      const sg = TX.sign('BOREAL STAR', 'PUERTO AURORA', '#23313d', '#ffffff');
      const nm = new THREE.Mesh(new THREE.PlaneGeometry(22, 4.4), new THREE.MeshBasicMaterial({ map: sg })); nm.position.set(60, 4, -14.1); nm.rotation.y = Math.PI; g.add(nm);
      g.traverse((o) => { o.userData.noBatch = true; o.castShadow = true; });
      scene.add(g);
      G.static.add({ minX: 795, maxX: 985, minZ: P_.maxZ + 3, maxZ: P_.maxZ + 31, minY: -6, maxY: 40 });
      mapRect('#23313d', 795, P_.maxZ + 3, 190, 28);
    }
    // warehouses and the port office
    const shed = mat(0x5f7380, 0.7, 0.3), shedR = mat(0x9aa3ab, 0.6, 0.4);
    for (const [x, z, w, d] of [[1000, -1470, 50, 30], [1000, -1385, 46, 26], [790, -1350, 40, 16]]) {
      if (Math.abs(x - 900) < 30) continue;
      solid(w, 11, d, [shed, shed, shedR, shedR, shed, shed], x, y - 0.2, z, true, [6, 5]);
      snowCap(w, d, x, y + 10.8, z);
      mapRect('#6f7d88', x - w / 2, z - d / 2, w, d);
    }
    BO_SPOTS.port = [[830, -1335], [880, -1338], [940, -1336], [985, -1340], [870, -1426], [950, -1430], [1015, -1428]];
    BO_SPOTS.portOffice = [790, -1340];
    const sg = TX.sign('TERMINAL DE CONTENEDORES', 'PUERTO AURORA  •  AUTHORISED STAFF ONLY', '#2a2f35', '#ffd34a');
    mesh(new THREE.PlaneGeometry(12, 2.4), new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.4 }), 760, y + 4, -1426, scene, false).rotation.y = -Math.PI / 2;
  }

  // ================================================================== parked cars on the city streets and the port gate
  for (let j = 0; j < BCZ.length; j++) for (let i = 0; i + 1 < BCX.length; i++) {
    if ((i >= 4 && i <= 7) && j >= 2) continue;
    if (R() < 0.55) continue;
    const z = BCZ[j] + 5.4, x = BCX[i] + 18 + R() * (BCX[i + 1] - BCX[i] - 36);
    parkedSpots.push([x, z, Math.PI / 2]);
  }
  const depot = CITY_BLOCKS.find((q) => q.bi === 11 && q.bj === 3);
  if (depot) {
    for (let k = 0; k < 6; k++) parkedSpots.push([depot.minX + 8 + k * 8, (depot.minZ + depot.maxZ) / 2, 0]);
    mapRect('#6a6d72', depot.minX, depot.minZ, depot.maxX - depot.minX, depot.maxZ - depot.minZ);
    BO_SPOTS.depot = [(depot.minX + depot.maxX) / 2, depot.minZ];
  }
  // shop names for the city kiosks (boreallife.js turns them into menus)
  const NAMES = [['Abrigos Polar', 'coats'], ['Montaña Sport', 'outdoor'], ['Joyería Aurora', 'jewel'], ['Farmacia Boreal', 'pharmacy'], ['Librería del Puerto', 'books'], ['Chocolatería Nieve', 'choc'], ['Electrónica Faro', 'tech'], ['Supermercado Ártico', 'grocery']];
  BO_SPOTS.shops = BO_SPOTS.shops.filter((s) => s.bj <= 3).slice(0, NAMES.length * 2);
  BO_SPOTS.shops.forEach((s, i) => { const [n, k] = NAMES[i % NAMES.length]; s.name = n; s.kind = k; });
  void clamp; void lerp;
}
