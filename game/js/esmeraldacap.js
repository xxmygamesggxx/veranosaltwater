// Puerto Real, the capital of Isla Esmeralda, on the island's north coast between the airport and Villa Esmeralda.
// World meshes only (esmeraldatransit.js runs the buses, the cable car and the capital's desks):
//  - a 3 x 3 grid of city blocks: the Plaza de la República with the Palacio de Gobierno (domed capitol) and the
//    Columna de la Independencia, the Mercado Central, two bank towers, Estación Central (the island bus terminal),
//    the Hotel Real, the Museo Nacional, pastel apartment blocks with shopfront awnings and roof clutter
//  - the Malecón: a seafront boulevard with a palm promenade, benches and a sea wall with a rail
//  - the Teleférico Cerro Esmeralda: valley station in the city, pylons over the forest, summit station + lookout
import * as THREE from 'three';
import { G, seeded, clamp, lerp } from './game.js';
import * as TX from './textures.js';
import { A, instanceModel } from './assets.js';
import { esHeight, ES_CAP, CAP_X, CAP_Z, CAP_BLOCKS, ES_TEL, ES_FLOORS, ES_NODES, ES_EDGES } from './esmeralda.js';

// spots the runtime uses (filled at build)
export const CAP_SPOTS = { market: null, capitol: null, museum: null, hotel: null, cafe: null, terminal: null, bank: null, tel: null };

export function buildEsCapital(scene, M, { mesh, boxGeo }) {
  const R = seeded(7373);
  const gh = (x, z) => esHeight(x, z);
  const gMin = (x0, x1, z0, z1) => Math.min(gh(x0, z0), gh(x1, z0), gh(x0, z1), gh(x1, z1), gh((x0 + x1) / 2, (z0 + z1) / 2));
  const mat = (c, r = 0.85, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const mapRect = (col, x0, z0, w, d) => (G.esMap || (G.esMap = [])).push([col, x0, z0, w, d]);
  // a solid box standing on y0, with a collider
  const solid = (w, h, d, m, x, y0, z, col = true, tile = null) => {
    const o = mesh(tile ? boxGeo(w, h, d, tile) : new THREE.BoxGeometry(w, h, d), m, x, y0 + h / 2, z, scene);
    if (col) G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y0, maxY: y0 + h });
    return o;
  };
  const vis = (w, h, d, m, x, y, z, cast = true) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, scene, cast);
  const sign = (t, s, bg, fg, w, x, y, z, ry) => {
    const tx = TX.sign(t, s, bg, fg);
    const o = mesh(new THREE.PlaneGeometry(w, w * 0.19), new THREE.MeshStandardMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.4 }), x, y, z, scene, false);
    o.rotation.y = ry; return o;
  };
  const white = mat(0xf4f1ea, 0.8), stone = new THREE.MeshStandardMaterial({ map: TX.concrete('#d9cdb4'), roughness: 0.9 }), dark = mat(0x2a2d33, 0.6, 0.3);
  const gold = mat(0xd9b45a, 0.3, 0.8), glass = mat(0x4f7f99, 0.12, 0.6), tile = mat(0xb4532a), green = mat(0x2f6b2c, 1), bronze = mat(0x6a5030, 0.4, 0.7);
  const paver = new THREE.MeshStandardMaterial({ map: TX.concrete('#e6dccb'), roughness: 0.85 }); paver.map.repeat.set(8, 8);
  const flat = (m, x0, x1, z0, z1, y) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m); p.rotation.x = -Math.PI / 2; p.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); p.receiveShadow = true; scene.add(p); return p; };
  const trees = [], palms = [], benches = [];
  const tree = (x, z, s = 1, palm = false) => {
    const y = gh(x, z);
    (palm ? palms : trees).push({ x, y: y - 0.05, z, rot: R() * 6, scale: (0.85 + R() * 0.35) * s });
    G.static.add({ minX: x - 0.3, maxX: x + 0.3, minZ: z - 0.3, maxZ: z + 0.3, minY: y - 1, maxY: y + 6, prop: true });
  };
  const bench = (x, z, rot) => { const y = gh(x, z); benches.push({ x, y, z, rot }); G.static.add({ minX: x - 0.8, maxX: x + 0.8, minZ: z - 0.8, maxZ: z + 0.8, minY: y, maxY: y + 0.5, prop: true }); };

  // facades: pastel residential, office curtain walls
  const FAC = [
    { wall: '#f2d7b6', frame: '#ffffff', glass: '#2b4a5c', glassTop: '#8cc0d8', glassBot: '#16303a', winW: 0.55, winH: 0.58 },
    { wall: '#cfe3d8', frame: '#ffffff', glass: '#2b4a5c', glassTop: '#8cc0d8', glassBot: '#16303a', winW: 0.5, winH: 0.6 },
    { wall: '#f4c9b8', frame: '#fff6ea', glass: '#2c4554', glassTop: '#9cc8de', glassBot: '#142a36', winW: 0.55, winH: 0.55 },
    { wall: '#e6def0', frame: '#ffffff', glass: '#283f52', glassTop: '#90bcd8', glassBot: '#132636', winW: 0.6, winH: 0.6 },
    { wall: '#fff0c2', frame: '#ffffff', glass: '#2b4a5c', glassTop: '#8cc0d8', glassBot: '#16303a', winW: 0.5, winH: 0.58 },
    { wall: '#d8e6f2', frame: '#f4f8fb', glass: '#244a66', glassTop: '#8fc6ea', glassBot: '#0f2436', winW: 0.62, winH: 0.62 },
  ].map((st) => { const f = TX.facade(st); return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, metalness: 0.12 }); });
  const OFFICE = [
    { wall: '#1f4f66', frame: '#d8e8ef', glass: '#1d4a5e', glassTop: '#8fdcef', glassBot: '#0e2a36', winW: 1, winH: 1, curtain: true },
    { wall: '#2a3b52', frame: '#e3e8ef', glass: '#22385a', glassTop: '#a6c8ee', glassBot: '#0e1d33', winW: 1, winH: 1, curtain: true },
  ].map((st) => { const f = TX.facade(st); return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, metalness: 0.45 }); });
  const awnCols = [0x1f7a5c, 0xc0392b, 0x2a6f97, 0xe6a817, 0x7b4fd0, 0xd35400].map((c) => mat(c, 0.9));

  // an apartment / office block: facade box, parapet, roof clutter, a band of shopfront awnings on the street sides
  const building = (x0, x1, z0, z1, floors, m, { shops = [], roof = true, office = false } = {}) => {
    const y = gMin(x0, x1, z0, z1) - 0.3, h = floors * 3.2 + 0.6, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    mesh(boxGeo(w, h, d, [7, 6.4]), [m, m, M.roof, M.roof, m, m], cx, y + h / 2, cz, scene);
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y, maxY: y + h });
    const top = y + h;
    if (roof) {
      for (const [ox, oz, ww, dd] of [[0, d / 2 - 0.15, w, 0.3], [0, -d / 2 + 0.15, w, 0.3], [w / 2 - 0.15, 0, 0.3, d], [-w / 2 + 0.15, 0, 0.3, d]]) vis(ww, 0.9, dd, white, cx + ox, top + 0.45, cz + oz, false);
      const n = 1 + Math.floor(R() * 3);
      for (let k = 0; k < n; k++) vis(1.4 + R() * 2, 1 + R() * 1.2, 1.4 + R() * 2, mat(0xb8bcc2, 0.6, 0.4), x0 + 3 + R() * (w - 6), top + 0.8, z0 + 3 + R() * (d - 6), false);
      if (!office && R() < 0.5) { const tx = x0 + 3 + R() * (w - 6), tz = z0 + 3 + R() * (d - 6); mesh(new THREE.CylinderGeometry(1, 1, 2, 10), mat(0x2b2b2b, 0.7), tx, top + 2.4, tz, scene, false); for (const s of [-0.6, 0.6]) vis(0.12, 1.4, 0.12, dark, tx + s, top + 0.7, tz, false); }
    }
    // shopfronts: an awning over the ground floor on each listed street side ('+z', '-z', '+x', '-x')
    for (const side of shops) {
      const am = awnCols[Math.floor(R() * awnCols.length)];
      const along = side === '+z' || side === '-z' ? w : d;
      for (let s = 2; s < along - 3; s += 6.5) {
        const len = Math.min(5.5, along - 2 - s), c = -along / 2 + s + len / 2;
        if (side === '+z' || side === '-z') { const zz = side === '+z' ? z1 + 0.8 : z0 - 0.8; const a = vis(len, 0.12, 1.7, am, cx + c, y + 3.3, zz, false); a.rotation.x = (side === '+z' ? 1 : -1) * 0.3; }
        else { const xx = side === '+x' ? x1 + 0.8 : x0 - 0.8; const a = vis(1.7, 0.12, len, am, xx, y + 3.3, cz + c, false); a.rotation.z = (side === '+x' ? -1 : 1) * 0.3; }
      }
    }
    mapRect(office ? '#9aa6b2' : '#d6b9a0', x0, z0, w, d);
    return top;
  };
  const tower = (x0, x1, z0, z1, h, m, crown = white) => {
    const y = gMin(x0, x1, z0, z1) - 0.3, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    mesh(boxGeo(w, h, d, [7, 6.4]), [m, m, M.roof, M.roof, m, m], cx, y + h / 2, cz, scene);
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y, maxY: y + h });
    vis(w + 0.6, 2.4, d + 0.6, crown, cx, y + h + 1.2, cz);
    vis(w * 0.5, 3, d * 0.5, mat(0xb8bcc2, 0.6, 0.4), cx, y + h + 3.9, cz, false);
    vis(w + 0.4, 5, d + 0.4, glass, cx, y + 2.5, cz, false);          // a glazed double-height lobby
    mapRect('#8796a4', x0, z0, w, d);
    return y + h;
  };
  const B = (i, j) => CAP_BLOCKS.find((b) => b.bi === i && b.bj === j);

  // ---- every block gets a paved sidewalk apron + kerb trees along its street sides
  for (const b of CAP_BLOCKS) {
    const y = gMin(b.minX, b.maxX, b.minZ, b.maxZ);
    for (let x = b.minX + 5; x < b.maxX - 3; x += 11) for (const z of [b.minZ + 1.2, b.maxZ - 1.2]) if (R() < 0.75) tree(x, z, 0.9);
    void y;
  }

  // ---- (1,1) Plaza de la República + Palacio de Gobierno
  {
    const b = B(1, 1), cx = (b.minX + b.maxX) / 2, y = gMin(b.minX, b.maxX, b.minZ, b.maxZ) + 0.02;
    const pl = flat(paver, b.minX, b.maxX, b.minZ, b.maxZ, y + 0.06); pl.userData.noBatch = true;
    mapRect('#cbbd9f', b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
    // the capitol on the south side, facing the plaza and the sea
    const x0 = cx - 21, x1 = cx + 21, z0 = b.minZ + 1, z1 = b.minZ + 15, H = 12, py = y - 0.3;
    solid(x1 - x0, H, z1 - z0, white, cx, py, (z0 + z1) / 2, true, [4, 3.2]);
    for (const s of [-1, 1]) solid(8, H + 2, z1 - z0 + 2, white, cx + s * 21, py, (z0 + z1) / 2);   // end pavilions
    vis(x1 - x0 + 18, 0.8, z1 - z0 + 3, stone, cx, py + H + 0.4, (z0 + z1) / 2);
    // portico: steps, eight columns, a pediment
    for (let k = 0; k < 3; k++) solid(24 - k * 1.2, 0.35, 3.2 - k * 0.9, stone, cx, py + k * 0.35, z1 + 1.6 - k * 0.45, true);
    for (let k = 0; k < 8; k++) { const c = mesh(new THREE.CylinderGeometry(0.55, 0.62, 10, 14), white, cx - 10.5 + k * 3, py + 1 + 5, z1 + 1.5, scene); void c; G.static.add({ minX: cx - 11.1 + k * 3, maxX: cx - 9.9 + k * 3, minZ: z1 + 0.9, maxZ: z1 + 2.1, minY: py, maxY: py + 11 }); }
    vis(24, 1, 3.6, white, cx, py + 11.5, z1 + 1.4);
    const ped = new THREE.Shape(); ped.moveTo(-12.5, 0); ped.lineTo(12.5, 0); ped.lineTo(0, 3.6); ped.lineTo(-12.5, 0);
    const pg = new THREE.ExtrudeGeometry(ped, { depth: 3.4, bevelEnabled: false }); pg.translate(0, 0, -1.7);
    mesh(pg, white, cx, py + 12, z1 + 1.4, scene);
    // the dome on a drum, a lantern and a flag
    const dy = py + H + 0.8;
    mesh(new THREE.CylinderGeometry(6.2, 6.6, 4.5, 24), white, cx, dy + 2.25, (z0 + z1) / 2, scene);
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; vis(0.35, 4, 0.35, stone, cx + Math.cos(a) * 6.7, dy + 2.2, (z0 + z1) / 2 + Math.sin(a) * 6.7, false); }
    mesh(new THREE.SphereGeometry(6.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x9fc7b3, 0.45, 0.35), cx, dy + 4.5, (z0 + z1) / 2, scene);
    mesh(new THREE.CylinderGeometry(0.9, 1.1, 2.6, 10), white, cx, dy + 12, (z0 + z1) / 2, scene);
    mesh(new THREE.ConeGeometry(1.1, 1.6, 10), gold, cx, dy + 14.1, (z0 + z1) / 2, scene);
    vis(0.12, 7, 0.12, dark, cx + 17, py + H + 4.3, z1 - 2, false);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), new THREE.MeshStandardMaterial({ color: 0x1f8a4c, side: THREE.DoubleSide, emissive: 0x0a2a14, emissiveIntensity: 0.3 })); flag.position.set(cx + 18.3, py + H + 6.9, z1 - 2); flag.userData.noBatch = true; scene.add(flag); G.capFlag = flag;
    sign('PALACIO DE GOBIERNO', 'REPÚBLICA DE ESMERALDA', '#f4f1ea', '#2f4a3a', 12, cx, py + 9.2, z1 + 3.25, 0);
    mapRect('#efe8da', x0 - 4, z0, 50, z1 - z0 + 3);
    CAP_SPOTS.capitol = [cx, z1 + 5.5];
    // the plaza: the Columna de la Independencia, two fountains, trees and benches
    const pz = (z1 + 3 + b.maxZ) / 2 + 2;
    solid(5, 2.2, 5, stone, cx, y, pz);
    mesh(new THREE.CylinderGeometry(0.9, 1.1, 20, 16), white, cx, y + 12.2, pz, scene);
    G.static.add({ minX: cx - 1.1, maxX: cx + 1.1, minZ: pz - 1.1, maxZ: pz + 1.1, minY: y, maxY: y + 22 });
    vis(2.6, 0.6, 2.6, stone, cx, y + 22.5, pz);
    mesh(new THREE.SphereGeometry(0.7, 12, 10), gold, cx, y + 23.8, pz, scene);
    const fig = mesh(new THREE.ConeGeometry(0.6, 2.6, 8), gold, cx, y + 25.2, pz, scene); void fig;
    vis(0.12, 1.6, 0.12, gold, cx + 0.5, y + 26.2, pz, false);
    for (const s of [-1, 1]) {
      const fx = cx + s * 16, fz = pz;
      mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.7, 24), stone, fx, y + 0.35, fz, scene);
      const w = new THREE.Mesh(new THREE.CircleGeometry(3.1, 24), mat(0x4fb7cf, 0.05, 0.2)); w.rotation.x = -Math.PI / 2; w.position.set(fx, y + 0.62, fz); w.userData.noBatch = true; scene.add(w);
      mesh(new THREE.CylinderGeometry(0.35, 0.5, 2, 10), stone, fx, y + 1.3, fz, scene);
      G.static.add({ minX: fx - 3.4, maxX: fx + 3.4, minZ: fz - 3.4, maxZ: fz + 3.4, minY: y - 1, maxY: y + 0.7 });
      for (const oz of [-9, 9]) tree(fx, fz + oz, 1.1);
      bench(fx + s * 6, fz - 4, s * Math.PI / 2); bench(fx + s * 6, fz + 4, s * Math.PI / 2);
    }
    for (const [ox, oz] of [[-24, -8], [24, -8], [-24, 9], [24, 9]]) tree(cx + ox, pz + oz, 1.2, true);
    mapRect('#e8dcc0', cx - 2.5, pz - 2.5, 5, 5);
    CAP_SPOTS.plaza = [cx, pz];
  }

  // ---- (0,1) Mercado Central: an iron-and-glass market hall
  {
    const b = B(0, 1), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, y = gMin(b.minX, b.maxX, b.minZ, b.maxZ) - 0.3;
    const w = 40, d = 26;
    solid(w, 5, d, mat(0xc98b5a, 0.9), cx, y, cz, true, [4, 3.2]);
    const vault = new THREE.CylinderGeometry(d / 2, d / 2, w, 24, 1, true, 0, Math.PI); vault.rotateZ(Math.PI / 2); vault.rotateY(0);
    const vm = mesh(vault, mat(0x6f8f7a, 0.35, 0.5), cx, y + 5, cz, scene); vm.rotation.y = 0; vm.material.side = THREE.DoubleSide;
    for (let k = -2; k <= 2; k++) vis(0.4, 0.4, d + 0.6, dark, cx + k * 9, y + 5.2, cz, false);
    for (const s of [-1, 1]) { const g = new THREE.Mesh(new THREE.CircleGeometry(d / 2, 24, 0, Math.PI), glass); g.position.set(cx + s * (w / 2 + 0.02), y + 5, cz); g.rotation.y = s * Math.PI / 2; scene.add(g); }
    sign('MERCADO CENTRAL', 'FRUTAS • PESCADO • COMIDA', '#7a2e1c', '#f6e8bf', 10, cx, y + 3.6, cz + d / 2 + 0.06, 0);
    vis(6, 3.4, 0.2, dark, cx, y + 1.7, cz + d / 2 + 0.05, false);
    for (let k = 0; k < 6; k++) { const a = vis(5, 0.12, 2, awnCols[k % awnCols.length], cx - 15 + k * 6, y + 3.3, cz + d / 2 + 1, false); a.rotation.x = 0.3; }
    mapRect('#c98b5a', cx - w / 2, cz - d / 2, w, d);
    CAP_SPOTS.market = [cx, cz + d / 2 + 2.2];
  }

  // ---- (1,0) Estación Central: the island bus terminal (the buses stop at the kerb on the north side)
  {
    const b = B(1, 0), cx = (b.minX + b.maxX) / 2, y = gMin(b.minX, b.maxX, b.minZ, b.maxZ) - 0.3;
    const z1 = b.maxZ - 6, z0 = z1 - 14;
    solid(46, 6, 14, mat(0xeef1f2, 0.6), cx, y, (z0 + z1) / 2, true, [4, 3.2]);
    vis(46.2, 3.6, 14.2, glass, cx, y + 2.1, (z0 + z1) / 2, false);
    vis(50, 0.5, 20, mat(0x1f7a5c, 0.6, 0.2), cx, y + 6.4, (z0 + z1) / 2 + 3, true);   // a green roof canopy reaching over the kerb
    for (let k = -3; k <= 3; k++) solid(0.35, 6.2, 0.35, white, cx + k * 7.5, y, b.maxZ + 0.5);
    sign('ESTACIÓN CENTRAL', 'AUTOBUSES ESMERALDA • LÍNEA 1', '#1f7a5c', '#ffffff', 12, cx, y + 5.1, z1 + 0.06, 0);
    // the south half: a parking deck
    solid(46, 7, b.maxZ - b.minZ - 26, mat(0xb9b6ae, 0.9), cx, y, (b.minZ + z0 - 4) / 2, true, [4, 3.2]);
    for (let k = 1; k <= 2; k++) vis(46.4, 0.4, b.maxZ - b.minZ - 25.6, white, cx, y + k * 3.4, (b.minZ + z0 - 4) / 2, false);
    mapRect('#1f7a5c', cx - 25, z0, 50, 20);
    CAP_SPOTS.terminal = [cx - 12, b.maxZ - 1.5];
  }

  // ---- (2,0) the bank towers
  {
    const b = B(2, 0), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    tower(b.minX + 3, b.minX + 23, b.minZ + 4, b.minZ + 24, 62, OFFICE[0], gold);
    tower(b.maxX - 22, b.maxX - 4, b.maxZ - 22, b.maxZ - 4, 44, OFFICE[1]);
    const ty = gMin(b.minX, b.maxX, b.minZ, b.maxZ);
    sign('BANCO NACIONAL', 'DE ESMERALDA', '#14213d', '#e8c77a', 10, b.minX + 13, ty + 6.3, b.minZ + 24.5, 0);
    flat(paver, b.minX, b.maxX, b.minZ, b.maxZ, ty + 0.05).userData.noBatch = true;
    tree(cx + 6, cz - 6, 1); tree(cx - 6, cz + 8, 1); bench(cx, cz + 2, 0);
    CAP_SPOTS.bank = [b.minX + 13, b.minZ + 26.5];
  }

  // ---- (2,1) Hotel Real + apartments
  {
    const b = B(2, 1);
    const top = building(b.minX + 2, b.minX + 26, b.minZ + 2, b.maxZ - 2, 10, FAC[5], { shops: ['+z'] });
    sign('HOTEL REAL', '★★★★ • PUERTO REAL', '#5a1f2c', '#f3e3b0', 9, b.minX + 14, top - 2.2, b.maxZ - 1.9, 0);
    const y = gMin(b.minX, b.maxX, b.minZ, b.maxZ);
    vis(10, 0.3, 4, mat(0x5a1f2c, 0.8), b.minX + 14, y + 3.6, b.maxZ + 0.2, false);
    building(b.maxX - 24, b.maxX - 2, b.minZ + 2, b.minZ + 20, 6, FAC[2], { shops: ['+x'] });
    building(b.maxX - 24, b.maxX - 2, b.minZ + 22, b.maxZ - 2, 5, FAC[4], { shops: ['+x', '+z'] });
    CAP_SPOTS.hotel = [b.minX + 14, b.maxZ - 0.8];
  }

  // ---- (0,0) the cable car's valley station + a small park; ( handled with the teleférico below )
  // ---- (1,2) Museo Nacional on the Malecón
  {
    const b = B(1, 2), cx = (b.minX + b.maxX) / 2, y = gMin(b.minX, b.maxX, b.minZ, b.maxZ) - 0.3;
    const z0 = b.minZ + 3, z1 = b.maxZ - 4;
    solid(40, 10, z1 - z0, mat(0xece2cc, 0.85), cx, y, (z0 + z1) / 2, true, [4, 3.2]);
    vis(42, 1, z1 - z0 + 2, stone, cx, y + 10.5, (z0 + z1) / 2);
    for (let k = 0; k < 6; k++) { mesh(new THREE.CylinderGeometry(0.5, 0.55, 8.5, 12), white, cx - 7.5 + k * 3, y + 1 + 4.25, z1 + 1.5, scene); G.static.add({ minX: cx - 8 + k * 3, maxX: cx - 7 + k * 3, minZ: z1 + 1, maxZ: z1 + 2, minY: y, maxY: y + 10 }); }
    for (let k = 0; k < 3; k++) solid(18 - k, 0.35, 3 - k * 0.8, stone, cx, y + k * 0.35, z1 + 1.5 - k * 0.4, true);
    vis(18, 0.8, 3, white, cx, y + 10.1, z1 + 1.5);
    sign('MUSEO NACIONAL', 'HISTORIA • ARTE • EL MAR', '#ece2cc', '#4a3520', 9, cx, y + 7.6, z1 + 3.1, 0);
    mapRect('#e6dcc4', cx - 20, z0, 40, z1 - z0);
    CAP_SPOTS.museum = [cx, z1 + 3.3];
  }

  // ---- the rest: pastel apartment blocks with shops on the street sides
  {
    const fill = (b, n, sides) => {
      const w = (b.maxX - b.minX - 2) / n;
      for (let k = 0; k < n; k++) {
        const x0 = b.minX + 1 + k * w, x1 = x0 + w - 1.5;
        if (b.maxZ - b.minZ > 36) {
          building(x0, x1, b.maxZ - 16, b.maxZ - 1, 4 + Math.floor(R() * 4), FAC[Math.floor(R() * FAC.length)], { shops: [sides[0]] });
          building(x0, x1, b.minZ + 1, b.minZ + 15, 3 + Math.floor(R() * 4), FAC[Math.floor(R() * FAC.length)], { shops: [sides[1] || sides[0]] });
        } else building(x0, x1, b.minZ + 1, b.maxZ - 1, 4 + Math.floor(R() * 4), FAC[Math.floor(R() * FAC.length)], { shops: sides });
      }
    };
    fill(B(0, 2), 2, ['+z', '-z']);
    fill(B(2, 2), 2, ['+z', '-z']);
    // block (0,0): apartments on the east half, the cable car station on the west (below)
    const b = B(0, 0);
    building(b.maxX - 22, b.maxX - 1, b.maxZ - 18, b.maxZ - 1, 5, FAC[1], { shops: ['+z', '+x'] });
    building(b.maxX - 22, b.maxX - 1, b.minZ + 1, b.minZ + 17, 4, FAC[3], { shops: ['+x'] });
    // café on the Malecón (ground floor of the west seafront block)
    const c = B(0, 2);
    void c;
    // a café cart on the promenade, tables between the palms and the benches
    CAP_SPOTS.cafe = [-926, CAP_Z[3] + 13];
    { const y = gh(-926, CAP_Z[3] + 13); solid(2.6, 1.1, 1.4, mat(0x1f6f8b, 0.7), -926, y, CAP_Z[3] + 11.4); vis(3, 0.12, 2.2, awnCols[0], -926, y + 2.4, CAP_Z[3] + 11.4); for (const s2 of [-1.3, 1.3]) vis(0.07, 1.3, 0.07, dark, -926 + s2, y + 1.75, CAP_Z[3] + 10.8, false); }
    for (let k = 0; k < 4; k++) { const tx = [-939.5, -932.5, -918.5, -911.5][k], tz = CAP_Z[3] + 12.5, y = gh(tx, tz); mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 12), white, tx, y + 0.75, tz, scene, false); vis(0.08, 0.75, 0.08, dark, tx, y + 0.37, tz, false); mesh(new THREE.ConeGeometry(1.4, 0.6, 8), awnCols[k % 2], tx, y + 2.5, tz, scene, false); vis(0.05, 2.2, 0.05, dark, tx, y + 1.2, tz, false); }
  }

  // ---- the Malecón: promenade paving, palms, lamps' worth of benches, a sea wall with a rail
  {
    const z0 = CAP_Z[3] + 8.5, z1 = CAP_Z[3] + 17.5, x0 = CAP_X[0] - 6, x1 = CAP_X[3] + 6;
    const y = gh((x0 + x1) / 2, (z0 + z1) / 2);
    const pm = new THREE.MeshStandardMaterial({ map: TX.concrete('#e9dfc9'), roughness: 0.85 }); pm.map.repeat.set(40, 2);
    const p = flat(pm, x0, x1, z0, z1, y + 0.06); p.userData.noBatch = true;
    // the sea wall: a stone face down to the water, a capping, a railing (a low rail collider)
    const wz = z1 + 0.6;
    vis(x1 - x0, y + 1.6, 1.2, stone, (x0 + x1) / 2, (y - 1.6) / 2 + 0.05, wz);
    vis(x1 - x0, 0.25, 1.4, white, (x0 + x1) / 2, y + 0.2, wz, false);
    for (let x = x0 + 1; x < x1; x += 2.5) vis(0.08, 1, 0.08, dark, x, y + 0.75, wz, false);
    vis(x1 - x0, 0.08, 0.1, dark, (x0 + x1) / 2, y + 1.25, wz, false);
    G.static.add({ minX: x0, maxX: x1, minZ: wz - 0.4, maxZ: wz + 0.4, minY: y - 3, maxY: y + 1.3, rail: true });
    for (let x = x0 + 6; x < x1 - 4; x += 14) { tree(x, z0 + 1.5, 1.1, true); bench(x + 7, z1 - 1.2, Math.PI); }
    mapRect('#e3d6b8', x0, z0, x1 - x0, z1 - z0);
    sign('MALECÓN DE PUERTO REAL', 'BIENVENIDOS A LA CAPITAL', '#1f6f8b', '#ffffff', 10, CAP_X[3] + 10, gh(CAP_X[3] + 10, CAP_Z[3]) + 5.4, CAP_Z[3] - 10, -Math.PI / 2);
    vis(0.25, 4.4, 0.25, dark, CAP_X[3] + 10, gh(CAP_X[3] + 10, CAP_Z[3]) + 2.2, CAP_Z[3] - 13);
    vis(0.25, 4.4, 0.25, dark, CAP_X[3] + 10, gh(CAP_X[3] + 10, CAP_Z[3]) + 2.2, CAP_Z[3] - 7);
  }

  // =================================================================== Teleférico Cerro Esmeralda
  {
    const [bx, bz] = ES_TEL.base, [tx, tz] = ES_TEL.top;
    const L = Math.hypot(tx - bx, tz - bz), dx = (tx - bx) / L, dz = (tz - bz) / L, px = -dz, pz = dx;
    const heading = Math.atan2(dx, dz);
    const yb = gh(bx, bz), yt = gh(tx, tz);
    const HANG = 5.2;   // cable above the cabin floor
    // terrain under the line (both tracks), then towers wherever the cabins would come within 16 m of the canopy
    const ground = (u) => { const x = bx + dx * L * u, z = bz + dz * L * u; return Math.max(gh(x + px * 3, z + pz * 3), gh(x - px * 3, z - pz * 3), gh(x, z)); };
    const sup = [{ u: 0, y: yb + HANG }, { u: 1, y: yt + HANG }];
    const lineY = (u) => { for (let i = 0; i + 1 < sup.length; i++) if (u <= sup[i + 1].u) return lerp(sup[i].y, sup[i + 1].y, (u - sup[i].u) / (sup[i + 1].u - sup[i].u)); return sup[sup.length - 1].y; };
    // clearance under the cabin: low over the city streets (no trees), high over the forest, low again on the
    // cleared summit; pylons never stand within 12 m of a road
    const clear = (u) => (u * L < 45 ? 5 : (1 - u) * L < 34 ? 1 : 10);
    const segD = (x, z, a, b) => { const vx = b.x - a.x, vz = b.z - a.z, t = clamp(((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz), 0, 1); return Math.hypot(x - a.x - vx * t, z - a.z - vz * t); };
    const NODE = Object.fromEntries(ES_NODES.map((n) => [n.k, n]));
    const nearRoad = (u) => { const x = bx + dx * L * u, z = bz + dz * L * u; return ES_EDGES.some(([a, b, hw]) => segD(x, z, NODE[a], NODE[b]) < hw + 12); };
    // three planned pylons give a gentle profile: out of the valley station over the avenue, a long span up the
    // forest, and a last pylon just below the summit so the cabin floats level into the top station
    let p1 = 0.14; while (nearRoad(p1) && p1 < 0.3) p1 += 0.01;
    const lift = (u, y) => sup.push({ u, y: y + HANG, tower: true });
    lift(p1, yb + 14); lift(0.55, ground(0.55) + 24); lift(0.88, yt + 1.5);
    sup.sort((a, b) => a.u - b.u);
    // safety net (if the terrain ever changes): add a pylon wherever a cabin would come within 10 m of the canopy
    for (let pass = 0; pass < 4; pass++) {
      let worst = 0, wu = -1;
      for (let u = 0.1; u < 0.9; u += 0.01) {   // (the station approaches are planned above)
        const need = ground(u) + clear(u) + HANG - lineY(u);
        if (need > worst) { worst = need; wu = u; }
      }
      if (wu < 0) break;
      let pu = wu;
      for (let k = 1; nearRoad(pu) && k < 12; k++) pu = wu + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.01;
      sup.push({ u: pu, y: ground(pu) + clear(pu) + 3 + HANG, tower: true }); sup.sort((a, b) => a.u - b.u);
    }
    const steel = mat(0x8a9097, 0.45, 0.7), red = mat(0xc0392b, 0.6), cableM = mat(0x1d1d1f, 0.5, 0.6);
    for (const s of sup) if (s.tower) {
      const x = bx + dx * L * s.u, z = bz + dz * L * s.u, g = Math.min(gh(x, z), gh(x + px * 3, z + pz * 3), gh(x - px * 3, z - pz * 3)) - 0.5, h = s.y - g + 0.6;
      const t = new THREE.Group();
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, 0.35), steel); leg.position.set(a * (1.4 - 0.5 * 0), h / 2, b * 1.1); leg.rotation.z = -a * 0.04; leg.rotation.x = b * 0.04; t.add(leg); }
      for (let yy = 4; yy < h - 2; yy += 4) for (const b of [-1.1, 1.1]) { const br = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.18, 0.18), steel); br.position.set(0, yy, b); br.rotation.z = (yy / 4 % 2 ? 0.9 : -0.9); t.add(br); }
      const arm = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.7, 0.9), red); arm.position.set(0, h, 0); t.add(arm);
      for (const s2 of [-2.6, 2.6]) { const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.6, 10), dark); sh.rotation.x = Math.PI / 2; sh.position.set(s2, h + 0.4, 0); t.add(sh); }
      t.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      t.position.set(x, g, z); t.rotation.y = heading + Math.PI / 2; scene.add(t);
      G.static.add({ minX: x - 1.6, maxX: x + 1.6, minZ: z - 1.6, maxZ: z + 1.6, minY: g, maxY: g + h });
      mapRect('#c0392b', x - 1.5, z - 1.5, 3, 3);
    }
    // the cables: one per track, straight runs between the supports (instanced thin boxes)
    const segs = [];
    for (const side of [-1, 1]) for (let i = 0; i + 1 < sup.length; i++) {
      const a = sup[i], b = sup[i + 1];
      const ax = bx + dx * L * a.u + px * 2.6 * side, az = bz + dz * L * a.u + pz * 2.6 * side, bx2 = bx + dx * L * b.u + px * 2.6 * side, bz2 = bz + dz * L * b.u + pz * 2.6 * side;
      segs.push([ax, a.y + 0.5, az, bx2, b.y + 0.5, bz2]);
    }
    for (const [ax, ay, az, bx2, by2, bz2] of segs) {
      const len = Math.hypot(bx2 - ax, by2 - ay, bz2 - az);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 5), cableM);
      c.position.set((ax + bx2) / 2, (ay + by2) / 2, (az + bz2) / 2);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx2 - ax, by2 - ay, bz2 - az).normalize());
      c.userData.noBatch = true; scene.add(c);
    }
    // a station: a raised roof on piers over the platform, a bull wheel, a sign; open on the cable side
    const station = (x, z, y, name, sub, flip) => {
      const g = new THREE.Group();
      const add = (geo, m, lx, ly, lz) => { const o = new THREE.Mesh(geo, m); o.position.set(lx, ly, lz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
      add(new THREE.BoxGeometry(12, 0.3, 16), mat(0xbdb6a6, 0.9), 0, 0.15, 0);                        // platform slab
      add(new THREE.BoxGeometry(13, 0.6, 18), mat(0xf2efe8, 0.6), 0, 7.6, 0);                         // roof
      add(new THREE.BoxGeometry(13.2, 0.4, 18.2), red, 0, 8.1, 0);
      for (const [a, b] of [[-6, -8], [6, -8], [-6, 8], [6, 8], [-6, 0], [6, 0]]) add(new THREE.BoxGeometry(0.5, 7.4, 0.5), mat(0xd9d4c8, 0.8), a, 3.7, b);
      add(new THREE.BoxGeometry(12, 3, 0.3), glass, 0, 1.6, -8);                             // the glazed back wall
      const wheel = add(new THREE.TorusGeometry(2.6, 0.18, 8, 28), dark, 0, 6.2, -5.5); wheel.rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 10), dark, 0, 6.8, -5.5);
      g.position.set(x, y, z); g.rotation.y = heading + (flip < 0 ? Math.PI : 0); scene.add(g);
      const fx = x - dx * 8.3 * flip, fz = z - dz * 8.3 * flip;
      sign(name, sub, '#c0392b', '#ffffff', 7, fx, y + 6.4, fz, heading + (flip > 0 ? Math.PI : 0));
      // the roof's piers are colliders; the platform is a floor
      for (const [a, b] of [[-6, -8], [6, -8], [-6, 8], [6, 8], [-6, 0], [6, 0]]) {
        const wx = x + Math.cos(heading) * a + Math.sin(heading) * b * (flip < 0 ? -1 : 1), wz = z - Math.sin(heading) * a + Math.cos(heading) * b * (flip < 0 ? -1 : 1);
        G.static.add({ minX: wx - 0.3, maxX: wx + 0.3, minZ: wz - 0.3, maxZ: wz + 0.3, minY: y, maxY: y + 7.4 });
      }
      ES_FLOORS.push({ minX: x - 7, maxX: x + 7, minZ: z - 7, maxZ: z + 7, y: y + 0.3 });
      mapRect('#c0392b', x - 6, z - 6, 12, 12);
    };
    station(bx, bz, yb, 'TELEFÉRICO', 'CERRO ESMERALDA • ESTACIÓN VALLE', 1);
    station(tx, tz, yt, 'TELEFÉRICO', 'ESTACIÓN CUMBRE • 1.2 KM', -1);
    // the summit lookout: a deck with a rail, a telescope, benches, a little café hut
    {
      const ox = tx + dx * 13, oz = tz + dz * 13, y = yt;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 0.4, 10), mat(0x8a6a48, 0.9)); deck.position.set(ox, y + 0.1, oz); deck.rotation.y = heading; deck.receiveShadow = true; scene.add(deck);
      ES_FLOORS.push({ minX: ox - 7, maxX: ox + 7, minZ: oz - 7, maxZ: oz + 7, y: y + 0.3 });
      for (let k = -7; k <= 7; k += 1.75) { const rx = ox + dx * 5 + px * k, rz = oz + dz * 5 + pz * k; vis(0.08, 1.1, 0.08, dark, rx, y + 0.85, rz, false); }
      const telx = ox + dx * 3.8, telz = oz + dz * 3.8;
      vis(0.12, 1.2, 0.12, dark, telx, y + 0.9, telz, false);
      const sc = mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.8, 10), bronze, telx, y + 1.6, telz, scene, false); sc.rotation.x = Math.PI / 2.4; sc.rotation.y = heading;
      bench(ox + px * 4, oz + pz * 4, heading + Math.PI); bench(ox - px * 4, oz - pz * 4, heading + Math.PI);
      const hx = ox + px * 9, hz = oz + pz * 9;
      solid(4, 2.8, 3, mat(0xf2efe8, 0.8), hx, gh(hx, hz) - 0.2, hz);
      mesh(new THREE.ConeGeometry(3.4, 1.6, 4), tile, hx, gh(hx, hz) + 3.4, hz, scene).rotation.y = Math.PI / 4;
      CAP_SPOTS.summitCafe = [hx - px * 2.6, hz - pz * 2.6];
      CAP_SPOTS.lookout = [ox + dx * 3, oz + dz * 3];
    }
    // the valley station's little park (east of it): trees, benches
    for (const [ox, oz] of [[14, -10], [16, 6], [8, 14], [-4, 16]]) tree(bx + ox, bz + oz, 1);
    bench(bx + 10, bz + 2, Math.PI / 2);
    CAP_SPOTS.tel = { base: [bx, bz], top: [tx, tz], yb, yt, L, dx, dz, px, pz, heading, sup: sup.map((s) => ({ u: s.u, y: s.y })), HANG };
  }

  instanceModel(scene, A.tree, trees);
  instanceModel(scene, A.palm, palms);
  if (A.bench) instanceModel(scene, A.bench, benches);
  CAP_SPOTS.benches = benches;   // {x, y, z, rot}: the NPC routines sit people on them (a bench faces (-sin rot, -cos rot))
}

// minimap: the cable line
export function drawEsCapitalMap(ctx, P, s) {
  const t = CAP_SPOTS.tel;
  if (!t) return;
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = Math.max(1, 1.6 * s * 2); ctx.setLineDash([4, 3]);
  const [a, b] = P(t.base[0], t.base[1]), [c, d] = P(t.top[0], t.top[1]);
  ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.setLineDash([]);
}
void clamp; void ES_CAP;
