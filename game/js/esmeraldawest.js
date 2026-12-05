// Isla Esmeralda's west coast and wild interior (world data + meshes; esmeraldawestlife.js runs it):
//  - Puerto Pescador: a fishing village between the west coast road and the sea. Two timber piers (you can fish
//    off them), moored fishing boats, a fish market, the Guardacostas post (coastal rescue shifts), a dive
//    centre, the Revista Esmeralda photo desk, cottages up the slope and the Faro de Poniente lighthouse
//  - five hidden places with no map marker until you find them: a smugglers' sea cave, a waterfall pool on
//    Cerro Esmeralda, a hermit's cabin near the summit, the wreck of the San Telmo and the Mirador de los Amantes
//  - dive buoys over the reef, the wreck, the cave mouth and the coral garden
import * as THREE from 'three';
import { G, seeded } from './game.js';
import * as TX from './textures.js';
import { esHeight } from './esmeralda.js';

const WATER = -0.6;
export const PESCADOR = { minX: -1600, maxX: -1495, minZ: -565, maxZ: -320 };
export const PIERS = [
  { minX: -1664, maxX: -1586, minZ: -424, maxZ: -420 }, { minX: -1672, maxX: -1662, minZ: -438, maxZ: -406 },   // pier A + T head
  { minX: -1648, maxX: -1590, minZ: -474, maxZ: -470 },                                                               // pier B
];
export const WEST_SPOTS = {
  market: [-1569, -447], marketKiosk: [-1569, -440.5],
  dive: [-1568, -397], diveKiosk: [-1568, -392.5],
  guard: [-1570, -500], guardKiosk: [-1570, -494.5], guardDock: [-1630, -414, -Math.PI / 2], rescueDrop: [-1600, -417],
  photo: [-1533, -432], photoKiosk: [-1538.5, -432],
  bar: [-1533, -462], barKiosk: [-1538.5, -462],
  lighthouse: [-1606, -328],
  fishSpots: [[-1662, -422], [-1668, -410], [-1668, -434], [-1646, -472], [-1626, -472], [-1610, -422]],
  menders: [[-1580, -431], [-1582, -458]],
  houses: [],   // [doorX, doorZ]
};
// hidden places: found by walking (or swimming / sailing) within r metres
export const HIDDEN = [
  { id: 'cave', name: 'Cueva del Contrabandista', blurb: 'a smugglers\' sea cave with a forgotten stash', x: -1588, z: -186, r: 14, reward: 1500 },
  { id: 'falls', name: 'Cascada Escondida', blurb: 'a hidden waterfall pool on Cerro Esmeralda', x: -1128, z: -298, r: 16, reward: 800 },
  { id: 'hermit', name: 'Cabaña del Ermitaño', blurb: 'a hermit\'s cabin just below the summit', x: -1226, z: -344, r: 12, reward: 600 },
  { id: 'wreck', name: 'Naufragio del San Telmo', blurb: 'the wreck of a 1700s galleon on the western reef', x: -1660, z: -662, r: 30, reward: 1200 },
  { id: 'mirador', name: 'Mirador de los Amantes', blurb: 'a lovers\' lookout on the south-east shore', x: -498, z: -628, r: 10, reward: 400 },
];
export const DIVE_SITES = [
  { id: 'reef', name: 'Arrecife de Poniente', x: -1648, z: -530, depth: 14 },
  { id: 'wreck', name: 'San Telmo wreck', x: -1672, z: -650, depth: 22, needs: 'reef' },
  { id: 'cave', name: 'Cueva del Contrabandista (sea entrance)', x: -1612, z: -176, depth: 9, hidden: 'cave' },
  { id: 'garden', name: 'Jardín de Coral', x: -1010, z: -848, depth: 11 },
];
export const westArea = (x, z) => {
  if (x >= PESCADOR.minX - 6 && x <= PESCADOR.maxX && z >= PESCADOR.minZ && z <= PESCADOR.maxZ) return 'Puerto Pescador';
  for (const p of PIERS) if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) return 'Puerto Pescador';
  return null;
};

const gh = (x, z) => Math.max(WATER, esHeight(x, z));
export function buildEsWest(scene, M, { mesh, DECKS, MARINAS }) {
  const R = seeded(6061);
  const mat = (c, r = 0.8, mt = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt });
  const col = (x0, x1, z0, z1, y0, y1, extra = {}) => G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y0, maxY: y1, ...extra });
  const box = (w, h, d, m, x, y, z, c = true, ry = 0) => {
    const o = mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, scene); o.rotation.y = ry;
    if (c && !ry) col(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - h / 2, y + h / 2);
    return o;
  };
  const wood = mat(0x8a6a48), darkWood = mat(0x5a4330), plank = mat(0xa58560), rope = mat(0xcbb98a), white = mat(0xf2efe6), rock = mat(0x6d6a64, 0.95), mossy = mat(0x55624a, 0.95);
  const sign = (t, s, bg, fg, w, h, x, y, z, ry) => { const tx = TX.sign(t, s, bg, fg); const o = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.25 }), x, y, z, scene, false); o.rotation.y = ry; return o; };

  // ---- piers: walkable decks (DECKS, y 0.25) on piles
  for (const p of PIERS) {
    DECKS.push(p);
    const w = p.maxX - p.minX, d = p.maxZ - p.minZ;
    box(w, 0.3, d, plank, (p.minX + p.maxX) / 2, 0.1, (p.minZ + p.maxZ) / 2, false);
    const piles = [];
    for (let x = p.minX + 1; x < p.maxX; x += 4) for (let z = p.minZ + 0.4; z <= p.maxZ; z += Math.max(d - 0.8, 1)) piles.push([x, z]);
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.2, 4.6, 6), darkWood, piles.length), m4 = new THREE.Matrix4();
    piles.forEach(([x, z], i) => { m4.makeTranslation(x, -1.8, z); im.setMatrixAt(i, m4); }); im.castShadow = true; scene.add(im);
  }
  // bollards and crates along pier A, lanterns at the T head
  for (let x = -1655; x < -1592; x += 12) for (const s of [-1, 1]) box(0.35, 0.6, 0.35, darkWood, x, 0.55, -422 + s * 1.7, false);
  for (const [x, z] of [[-1600, -421], [-1603, -423.4], [-1640, -473.3]]) box(1.1, 0.8, 1.1, wood, x, 0.65, z, true);
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffc870, emissiveIntensity: 1.6 });
  for (const z of [-436, -408]) { box(0.15, 3, 0.15, darkWood, -1667, 1.75, z, false); mesh(new THREE.SphereGeometry(0.28, 8, 6), lampM, -1667, 3.4, z, scene, false); }

  // ---- marina at pier B: rentals use the shared boats system
  MARINAS.push({ key: 'pescador', name: 'Puerto Pescador Boats', kind: 'boats', kiosk: [-1586, -478], spots: [[-1612, -479, -Math.PI / 2], [-1630, -479, -Math.PI / 2], [-1612, -464.5, -Math.PI / 2]] });
  box(2.4, 2.2, 1.6, mat(0x2a6f97), -1586, gh(-1586, -480) + 1.1, -480.5);
  sign('PESCADOR BOATS', 'RENT • BUY', '#2a6f97', '#ffffff', 2.4, 0.9, -1586, gh(-1586, -480) + 2.7, -479.6, 0);

  // ---- moored fishing boats (props that bob; esmeraldawestlife.js moves them)
  G.esFishBoats = [];
  const hullCols = [0x2b6cb0, 0xc0392b, 0x1f9e7a, 0xe6a817, 0xf2efe6];
  for (const [x, z, h] of [[-1678, -447, 0.15], [-1650, -428, Math.PI / 2], [-1600, -486, -1.2], [-1640, -403, 0.5]]) {
    const g = new THREE.Group(), hc = mat(hullCols[G.esFishBoats.length % hullCols.length], 0.6);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3, 1.4, 9), hc); hull.position.y = 0.2; g.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3, 4), hc); bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.scale.set(1, 1, 0.55); bow.position.set(0, 0.2, 5.6); g.add(bow);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 8.6), plank); deck.position.y = 0.92; g.add(deck);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2, 1.8, 2.4), white); cab.position.set(0, 1.9, -1.5); g.add(cab);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.5, 2.45), mat(0x203040, 0.2, 0.5)); win.position.set(0, 2.3, -1.5); g.add(win);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6), darkWood); mast.position.set(0, 3.8, 1.5); g.add(mast);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4), darkWood); boom.rotation.z = Math.PI / 2.6; boom.position.set(0.9, 3.4, 1.5); g.add(boom);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.noBatch = true; } });
    g.position.set(x, WATER, z); g.rotation.y = h; scene.add(g);
    G.esFishBoats.push({ g, x, z, h, ph: R() * 6 });
  }

  // ---- fish market: open shed with a tiled roof and stalls
  {
    const [mx, mz] = WEST_SPOTS.market, y = gh(mx, mz);
    box(18, 0.3, 11, mat(0xb9b2a4), mx, y + 0.15, mz, false);
    for (const [dx, dz] of [[-8.5, -5], [8.5, -5], [-8.5, 5], [8.5, 5], [0, -5], [0, 5]]) box(0.4, 4, 0.4, darkWood, mx + dx, y + 2.2, mz + dz);
    const roof = mesh(new THREE.ConeGeometry(12.5, 2.6, 4, 1), mat(0xb5532d, 0.9), mx, y + 5.4, mz, scene); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.62);
    col(mx - 9, mx + 9, mz - 5.5, mz + 5.5, y + 4.2, y + 6.4);
    const ice = mat(0xe6f2f5, 0.3), fishM = [mat(0x9aa7b3, 0.4, 0.5), mat(0xd35b3a, 0.5), mat(0xc9b26a, 0.5)];
    for (const dx of [-5.5, 0, 5.5]) {
      box(4.2, 0.9, 2.2, wood, mx + dx, y + 0.75, mz - 1, true);
      box(4, 0.15, 2, ice, mx + dx, y + 1.28, mz - 1, false);
      for (let k = 0; k < 7; k++) { const f = mesh(new THREE.CapsuleGeometry(0.11, 0.5, 3, 6), fishM[(k + dx) & 1 ? 0 : k % 3], mx + dx - 1.6 + k * 0.5, y + 1.42, mz - 1 + (k % 2 ? 0.4 : -0.4), scene, false); f.rotation.z = Math.PI / 2; }
    }
    sign('MERCADO DE PESCADO', 'FRESH CATCH DAILY • BAIT & TACKLE', '#1f5f7a', '#fff6e0', 9, 1.6, mx, y + 4.6, mz + 5.55, 0);
    // net racks beside it
    const netM = new THREE.MeshStandardMaterial({ color: 0x5f7f6a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 1 });
    for (const dz of [-9, -13]) { for (const dx of [-6, 6]) box(0.15, 2.6, 0.15, darkWood, mx - 10 + dx * 0.5, y + 1.3, mz + dz, false); const n = mesh(new THREE.PlaneGeometry(6, 2), netM, mx - 10, y + 1.5, mz + dz, scene, false); n.userData.noBatch = true; }
  }
  // ---- dive centre hut
  {
    const [dx, dz] = WEST_SPOTS.dive, y = gh(dx, dz);
    box(9, 3.2, 6, mat(0x2a9d8f, 0.7), dx, y + 1.6, dz - 1);
    box(9.6, 0.25, 6.8, white, dx, y + 3.35, dz - 1, false);
    sign('BUCEO ESMERALDA', 'DIVE CENTRE • GEAR • GUIDED DIVES', '#14505a', '#ffffff', 7, 1.2, dx, y + 2.5, dz + 2.05, 0);
    for (let k = 0; k < 4; k++) { const t = mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 10), mat(0xf2b705, 0.4, 0.4), dx - 4 + k * 0.5, y + 0.6, dz + 2.6, scene, false); t.castShadow = true; }
  }
  // ---- Guardacostas post: hut + raised lookout
  {
    const [gx, gz] = WEST_SPOTS.guard, y = gh(gx, gz);
    box(8, 3, 6, white, gx, y + 1.5, gz - 1);
    box(8.4, 0.5, 6.4, mat(0xe8501a, 0.6), gx, y + 3.2, gz - 1, false);
    sign('GUARDACOSTAS', 'COASTAL RESCUE • RESCATE', '#e8501a', '#ffffff', 6.5, 1.2, gx, y + 2.2, gz + 2.05, 0);
    for (const [a, b] of [[-2, -1], [2, -1], [-2, 1], [2, 1]]) box(0.2, 5, 0.2, white, gx - 7 + a * 0.6, y + 2.5, gz - 2 + b * 0.6, false);
    box(3, 0.2, 3, plank, gx - 7, y + 5, gz - 2, true);
    box(3.2, 0.15, 3.2, mat(0xe8501a, 0.6), gx - 7, y + 7, gz - 2, false);
  }
  // ---- Revista Esmeralda photo desk (a kiosk on the inland side of the coast road) + Bar La Red
  {
    const [px, pz] = WEST_SPOTS.photo, y = gh(px, pz);
    box(4, 2.6, 4, mat(0x1d3557, 0.5), px, y + 1.3, pz);
    sign('REVISTA ESMERALDA', 'PHOTO ASSIGNMENTS', '#1d3557', '#f2d16b', 3.8, 0.9, px - 2.05, y + 2.1, pz, -Math.PI / 2);
    const [bx, bz] = WEST_SPOTS.bar, yb = gh(bx, bz);
    box(7, 3, 6, mat(0xf4c89c, 0.8), bx, yb + 1.5, bz);
    box(7.4, 0.3, 6.4, mat(0xb5532d, 0.9), bx, yb + 3.15, bz, false);
    sign('BAR LA RED', 'CERVEZA • CEVICHE', '#7a3e1d', '#fff1d0', 4, 1, bx - 3.55, yb + 2.2, bz, -Math.PI / 2);
    MARINAS.push({ key: 'lared', name: 'Bar La Red', kind: 'bar', kiosk: WEST_SPOTS.barKiosk });
  }
  // ---- cottages: pastel plaster, terracotta roofs, up the slope east of the road and a few by the shore
  const pastel = [0xf3d7a0, 0xf0b9a5, 0xa8d8c8, 0x9cc6e8, 0xe8b4d0, 0xf6f1e4, 0xd2e8a8, 0xf4c89c];
  const doorM = mat(0x3a5a6a, 0.6), winM = mat(0x22303a, 0.3, 0.3), roofM = mat(0xb5532d, 0.9);
  const cottages = [[-1515, -346, -1], [-1514, -372, -1], [-1515, -398, -1], [-1512, -496, -1], [-1500, -520, -1], [-1586, -352, 1], [-1584, -372, 1], [-1578, -522, 1], [-1572, -544, 1]];
  for (const [i, [cx, cz, face]] of cottages.entries()) {
    const w = 7 + R() * 2, d = 6, h = 4.6 + (R() < 0.4 ? 2.6 : 0);
    let lo = 1e9; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lo = Math.min(lo, gh(cx + a * w / 2, cz + b * d / 2));
    const y = Math.max(lo, 0.2) - 0.6;
    box(w, h + 0.6, d, mat(pastel[i % pastel.length], 0.85), cx, y + (h + 0.6) / 2, cz);
    const roof = mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.6, 2.2, 4, 1), roofM, cx, y + h + 0.6 + 1.1, cz, scene); roof.rotation.y = Math.PI / 4; roof.scale.set(w / Math.hypot(w, d) * 1.42, 1, d / Math.hypot(w, d) * 1.42);
    const fx = cx + face * (w / 2 + 0.05);   // door on the road-facing side
    const dr = mesh(new THREE.PlaneGeometry(1.2, 2.2), doorM, fx, y + 0.6 + 1.1, cz, scene, false); dr.rotation.y = face * Math.PI / 2;
    for (const s of [-1, 1]) { const wn = mesh(new THREE.PlaneGeometry(1, 1), winM, fx, y + 0.6 + 2.2, cz + s * 2, scene, false); wn.rotation.y = face * Math.PI / 2; }
    WEST_SPOTS.houses.push([fx + face * 1.5, cz]);
  }
  // ---- Faro de Poniente
  {
    const [lx, lz] = WEST_SPOTS.lighthouse, y = gh(lx, lz);
    const red = mat(0xc0392b, 0.6);
    for (let k = 0; k < 5; k++) mesh(new THREE.CylinderGeometry(2.4 - (k + 1) * 0.18, 2.4 - k * 0.18, 4, 16), k % 2 ? red : white, lx, y + 2 + k * 4, lz, scene);
    col(lx - 2.2, lx + 2.2, lz - 2.2, lz + 2.2, y, y + 22);
    mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.4, 16), darkWood, lx, y + 20.2, lz, scene);
    const lamp = mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.8, 12), new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xffe08a, emissiveIntensity: 2.2, transparent: true, opacity: 0.85 }), lx, y + 21.3, lz, scene, false); lamp.userData.noBatch = true;
    mesh(new THREE.ConeGeometry(1.5, 1.4, 12), red, lx, y + 22.9, lz, scene);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(4, 60, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
    beam.rotation.z = Math.PI / 2; beam.position.set(30, 0, 0); const pivot = new THREE.Group(); pivot.position.set(lx, y + 21.3, lz); pivot.add(beam); scene.add(pivot); G.esLightBeam = pivot;
  }

  // ---- hidden places
  const H = Object.fromEntries(HIDDEN.map((h) => [h.id, h]));
  // sea cave: a rock arch over a dark mouth at the shoreline, a crate stash inside
  {
    const c = H.cave, y = gh(c.x, c.z);
    // the mouth opens west, onto the sea: side walls north and south, a roof slab, rock piled behind
    const rocks = [[0, -7, 8, 9, 6], [0, 7, 8, 9, 6], [0, 0, 9, 4, 20], [7, -3, 7, 7, 10], [6, 5, 8, 8, 8]];
    for (const [dx, dz, w, h, d] of rocks) { const r = mesh(new THREE.DodecahedronGeometry(1, 0), rock, c.x + dx, y + (dx === 0 && dz === 0 ? 6.5 : h / 2 - 0.5), c.z + dz, scene); r.scale.set(w / 2, h / 2, d / 2); col(c.x + dx - w / 2.4, c.x + dx + w / 2.4, c.z + dz - d / 2.4, c.z + dz + d / 2.4, y - 1, y + (dx === 0 && dz === 0 ? 9 : h - 1), dx === 0 && dz === 0 ? { noRay: true } : {}); }
    const mouth = mesh(new THREE.PlaneGeometry(9, 5), mat(0x0b0b0d, 1), c.x + 3.2, y + 2.3, c.z, scene, false); mouth.rotation.y = -Math.PI / 2;
    for (const [dx, dz] of [[-1.2, 0.5], [0.4, 1.1], [-0.2, -0.6]]) box(1, 0.8, 1, darkWood, c.x + dx, y + 0.4, c.z + dz, false);
    mesh(new THREE.CylinderGeometry(0.4, 0.4, 1, 10), mat(0x6b4a26), c.x + 1.6, y + 0.5, c.z - 0.4, scene);
  }
  // waterfall: a mossy cliff with falling water into a round pool
  {
    const f = H.falls, y = gh(f.x, f.z), ang = Math.atan2(f.x - -1200, f.z - -370);   // faces downhill, away from the peak
    const bx = f.x - Math.sin(ang) * 9, bz = f.z - Math.cos(ang) * 9;
    const cliff = mesh(new THREE.BoxGeometry(16, 14, 5), mossy, bx, y + 6, bz, scene); cliff.rotation.y = ang;
    col(bx - 6, bx + 6, bz - 6, bz + 6, y - 2, y + 13);
    const fallM = new THREE.MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.75, roughness: 0.1, emissive: 0x6fa8c8, emissiveIntensity: 0.25 });
    const fall = mesh(new THREE.PlaneGeometry(3.2, 12.5), fallM, bx + Math.sin(ang) * 2.6, y + 6.6, bz + Math.cos(ang) * 2.6, scene, false); fall.rotation.y = ang; fall.userData.noBatch = true; G.esFall = fall;
    const pool = mesh(new THREE.CircleGeometry(6.5, 28), new THREE.MeshStandardMaterial({ color: 0x2d8fa8, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.88 }), f.x, y + 0.12, f.z, scene, false);
    pool.rotation.x = -Math.PI / 2; pool.userData.noBatch = true;
    for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, r = mesh(new THREE.DodecahedronGeometry(0.9 + R() * 0.7, 0), rock, f.x + Math.cos(a) * 7, y + 0.3, f.z + Math.sin(a) * 7, scene); r.rotation.set(R(), R(), R()); }
  }
  // hermit's cabin: a weathered shack on posts, a bench and a stone fire ring
  {
    const hc = H.hermit, y = gh(hc.x, hc.z);
    box(5, 3, 4, darkWood, hc.x, y + 1.9, hc.z);
    const rf = mesh(new THREE.BoxGeometry(5.8, 0.2, 5), mat(0x4a4a44, 0.9), hc.x, y + 3.6, hc.z, scene); rf.rotation.z = 0.18;
    box(1.6, 0.4, 0.5, wood, hc.x + 3, y + 0.45, hc.z + 2.5, false);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; mesh(new THREE.DodecahedronGeometry(0.25, 0), rock, hc.x + 4 + Math.cos(a) * 0.8, y + 0.15, hc.z + 4 + Math.sin(a) * 0.8, scene, false); }
    const ember = mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 2 }), hc.x + 4, y + 0.2, hc.z + 4, scene, false); G.esEmber = ember;
  }
  // the San Telmo: a broken galleon hull heeled over on the reef, masts snapped
  {
    const w = H.wreck, g = new THREE.Group(), hullM = mat(0x3b2a1c, 0.95);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(7, 5, 26), hullM); hull.position.y = 0.3; g.add(hull);
    const stern = new THREE.Mesh(new THREE.BoxGeometry(7.4, 3, 6), hullM); stern.position.set(0, 3.4, -10); g.add(stern);
    for (const [z, h, r] of [[-3, 9, 0.35], [6, 5, -0.5]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, h), darkWood); m.position.set(0, 2.5 + h / 2, z); m.rotation.x = r; g.add(m); }
    for (let k = 0; k < 6; k++) { const rib = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4, 0.4), darkWood); rib.position.set(3.4, 1.5, 4 + k * 1.6); rib.rotation.z = 0.3; g.add(rib); }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.position.set(w.x, WATER - 1.2, w.z); g.rotation.set(0, 0.6, 0.38); scene.add(g);
    for (let k = 0; k < 7; k++) { const r = mesh(new THREE.DodecahedronGeometry(1.2 + R(), 0), rock, w.x + (R() - 0.5) * 22, WATER - 0.4, w.z + (R() - 0.5) * 22, scene); r.rotation.set(R(), R(), R()); }
    col(w.x - 4, w.x + 4, w.z - 11, w.z + 11, -3, 4.5);
  }
  // Mirador de los Amantes: a stone bench, a low wall, a lamp and a coin telescope looking out to sea
  {
    const m = H.mirador, y = gh(m.x, m.z), stone = mat(0xd8cfbf, 0.9);
    box(8, 0.8, 0.6, stone, m.x, y + 0.4, m.z - 3, true);
    box(2.4, 0.45, 0.7, stone, m.x - 1.5, y + 0.45, m.z, false);
    box(0.15, 3.4, 0.15, mat(0x1d1d1d, 0.5, 0.6), m.x + 2.5, y + 1.7, m.z + 0.5, false);
    mesh(new THREE.SphereGeometry(0.25, 8, 6), lampM, m.x + 2.5, y + 3.5, m.z + 0.5, scene, false);
    const scope = mesh(new THREE.CylinderGeometry(0.12, 0.2, 1, 8), mat(0x8a7a3a, 0.4, 0.8), m.x + 1, y + 1.35, m.z - 2.2, scene); scope.rotation.x = 1.2;
    box(0.12, 1, 0.12, mat(0x8a7a3a, 0.4, 0.8), m.x + 1, y + 0.5, m.z - 2, false);
    // padlocks on the wall: lovers leave them here
    for (let k = 0; k < 14; k++) mesh(new THREE.BoxGeometry(0.12, 0.15, 0.05), mat([0xd4af37, 0xc0392b, 0x2b6cb0][k % 3], 0.4, 0.7), m.x - 3.5 + k * 0.5, y + 0.85, m.z - 2.68, scene, false);
  }
  // ---- dive buoys
  G.esBuoys = [];
  const buoyM = mat(0xff6a1a, 0.5), flagM = new THREE.MeshStandardMaterial({ color: 0xd62828, side: THREE.DoubleSide });
  for (const s of DIVE_SITES) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), buoyM); b.position.y = 0.2; g.add(b);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2), mat(0x222222)); pole.position.y = 1.2; g.add(pole);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), flagM); fl.position.set(0.45, 1.9, 0); g.add(fl);
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.12), white); stripe.position.set(0.45, 1.9, 0.01); stripe.rotation.z = -0.55; g.add(stripe);
    g.position.set(s.x, WATER, s.z); g.traverse((o) => { o.userData.noBatch = true; }); scene.add(g);
    G.esBuoys.push({ g, s, ph: R() * 6 });
  }
}

export function drawEsWestMap(ctx, P, s) {
  ctx.fillStyle = '#b08a5a';
  for (const p of PIERS) { const [a, b] = P(p.minX, p.minZ); ctx.fillRect(a, b, (p.maxX - p.minX) * s, Math.max(1.5, (p.maxZ - p.minZ) * s)); }
  ctx.fillStyle = '#c96f4a';
  for (const [x, z] of [WEST_SPOTS.market, WEST_SPOTS.dive, WEST_SPOTS.guard, WEST_SPOTS.bar]) { const [a, b] = P(x - 4, z - 4); ctx.fillRect(a, b, 8 * s, 8 * s); }
  ctx.fillStyle = '#ffffff'; { const [a, b] = P(WEST_SPOTS.lighthouse[0] - 2.5, WEST_SPOTS.lighthouse[1] - 2.5); ctx.fillRect(a, b, 5 * s, 5 * s); }
}
