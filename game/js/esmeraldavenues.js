// Isla Esmeralda's three big venues (world meshes + colliders; esmeraldavenueslife.js runs them):
//  - Estadio Esmeralda: an 8,000-seat football stadium between the golf club and Puerto Real. A real pitch with
//    lines and goals, stepped stands on all four sides (each row is a collider you can stand on), roofs over the
//    long sides, four floodlight masts, a scoreboard the runtime draws on, and a seated crowd (two instanced
//    meshes) that fills up on match days. Gates in the middle of the north stand and both ends; a plaza with the
//    ticket office and the club shop on the capital side, a car park on the hill road
//  - Plaza Las Palmas: a walk-in shopping mall on the north edge of Villa Esmeralda. A skylit arcade with six open
//    shop units, a food court with tables, the Cine Las Palmas, two entrances, and a car park beside the police station
//  - Universidad de Esmeralda: a campus round a quad east of the capital road. Three faculties, the library, the
//    Rectorado with its clock tower, a cafeteria pavilion, paths, benches and trees, a gate arch on the access road
import * as THREE from 'three';
import { G, seeded } from './game.js';
import * as TX from './textures.js';
import { A, instanceModel } from './assets.js';
import { esHeight, ES_STADIUM, ES_MALL, ES_UNI } from './esmeralda.js';

// spots and handles the runtime uses (filled at build)
export const VEN = { stadium: null, mall: null, uni: null };

export function buildEsVenues(scene, M, { mesh, boxGeo, parkedSpots }) {
  const R = seeded(4242);
  const mat = (c, r = 0.8, m = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
  const mapRect = (col, x0, z0, w, d) => (G.esMap || (G.esMap = [])).push([col, x0, z0, w, d]);
  const col = (x0, x1, z0, z1, y0, y1, extra = {}) => G.static.add({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), minY: y0, maxY: y1, ...extra });
  // a box from (x0..x1, z0..z1) standing on y0, h tall, with a collider unless c is false
  const blk = (x0, x1, z0, z1, y0, h, m, c = true, cast = true) => {
    const o = mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), h, Math.abs(z1 - z0)), m, (x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2, scene, cast);
    if (c) col(x0, x1, z0, z1, y0, y0 + h);
    return o;
  };
  const flat = (m, x0, x1, z0, z1, y) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m); p.rotation.x = -Math.PI / 2; p.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); p.receiveShadow = true; scene.add(p); return p; };
  // a sign facing +z (ry 0), -z (PI), +x (PI/2), -x (-PI/2)
  const sign = (t, s, bg, fg, w, x, y, z, ry) => {
    const tx = TX.sign(t, s, bg, fg);
    const o = mesh(new THREE.PlaneGeometry(w, w * 0.19), new THREE.MeshStandardMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.35 }), x, y, z, scene, false);
    o.rotation.y = ry; return o;
  };
  const facade = (st, metal = 0.12) => { const f = TX.facade(st); return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, metalness: metal }); };
  const hipRoof = (w, d, h, m, x, y, z) => { const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1); g.rotateY(Math.PI / 4); const o = mesh(g, m, x, y + h / 2, z, scene); o.scale.set(w + 1.2, h, d + 1.2); return o; };
  const trees = [], palms = [], benches = [];
  const tree = (x, z, palm = false, s = 1) => { const y = esHeight(x, z); (palm ? palms : trees).push({ x, y: y - 0.05, z, rot: R() * 6, scale: (0.85 + R() * 0.3) * s }); col(x - 0.3, x + 0.3, z - 0.3, z + 0.3, y - 1, y + 6, { prop: true }); };
  const bench = (x, z, rot) => { const y = esHeight(x, z); benches.push({ x, y, z, rot }); col(x - 0.8, x + 0.8, z - 0.8, z + 0.8, y, y + 0.5, { prop: true }); };
  const white = mat(0xf2f0ea, 0.7), conc = new THREE.MeshStandardMaterial({ map: TX.concrete('#c9c3b6'), roughness: 0.92 }), dark = mat(0x2a2d33, 0.6, 0.3);
  const green = mat(0x1f8a4c, 0.7), steel = mat(0x9aa2aa, 0.45, 0.7), tile = mat(0xb4532a, 0.85);
  const paver = new THREE.MeshStandardMaterial({ map: TX.concrete('#e6dccb'), roughness: 0.85 }); paver.map.repeat.set(10, 10);

  // ================================================================== Estadio Esmeralda
  {
    const S = ES_STADIUM, y0 = S.y, PX = S.px, PZ = S.pz;
    const FX = 62, FZ = 42, OX = 80, OZ = 54;           // the bowl's inner edge and outer edge (half sizes)
    const GAP = 4;                                       // half width of each gate
    const SIDE_ROWS = 12, END_ROWS = 18, RD = 0.9;
    const rowH = (k) => 1.2 + 0.5 * (k + 1);              // top of row k above the pitch
    // ---- the pitch: mown stripes and lines on a canvas
    {
      const ppm = 8, cw = 124 * ppm, chh = 84 * ppm, c = document.createElement('canvas'); c.width = cw; c.height = chh;
      const x = c.getContext('2d');
      for (let i = 0; i < 124 / 5.5; i++) { x.fillStyle = i % 2 ? '#3f8a35' : '#4a9a3e'; x.fillRect(i * 5.5 * ppm, 0, 5.5 * ppm + 1, chh); }
      const P = (mx, mz) => [(mx + 62) * ppm, (mz + 42) * ppm];   // metres from the centre spot -> canvas
      x.strokeStyle = '#f4f4ee'; x.lineWidth = 0.14 * ppm;
      const rect = (ax, az, bx, bz) => { const [a, b] = P(ax, az), [c2, d] = P(bx, bz); x.strokeRect(a, b, c2 - a, d - b); };
      rect(-52.5, -34, 52.5, 34);
      x.beginPath(); x.moveTo(...P(0, -34)); x.lineTo(...P(0, 34)); x.stroke();
      x.beginPath(); x.arc(...P(0, 0), 9.15 * ppm, 0, 7); x.stroke();
      for (const s of [-1, 1]) {
        rect(s * 52.5, -20.16, s * (52.5 - 16.5), 20.16); rect(s * 52.5, -9.16, s * (52.5 - 5.5), 9.16);
        x.beginPath(); x.arc(...P(s * 41.5, 0), 9.15 * ppm, s > 0 ? Math.PI - 0.93 : -0.93, s > 0 ? Math.PI + 0.93 : 0.93); x.stroke();
        x.fillStyle = '#f4f4ee'; x.beginPath(); x.arc(...P(s * 41.5, 0), 0.25 * ppm, 0, 7); x.fill();
        for (const t of [-1, 1]) { x.beginPath(); x.arc(...P(s * 52.5, t * 34), 1 * ppm, 0, 7); x.stroke(); }
      }
      x.fillStyle = '#f4f4ee'; x.beginPath(); x.arc(...P(0, 0), 0.3 * ppm, 0, 7); x.fill();
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
      const pitch = flat(new THREE.MeshStandardMaterial({ map: tx, roughness: 0.95 }), PX - FX, PX + FX, PZ - FZ, PZ + FZ, y0 + 0.04);
      pitch.userData.noBatch = true;
      mapRect('#4a9a3e', PX - FX, PZ - FZ, FX * 2, FZ * 2);
    }
    // ---- goals: posts, crossbar, a see-through net
    const netM = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    const postM = mat(0xffffff, 0.4);
    for (const s of [-1, 1]) {
      const gx = PX + s * 52.5;
      for (const t of [-1, 1]) { mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.44, 8), postM, gx, y0 + 1.22, PZ + t * 3.66, scene); col(gx - 0.1, gx + 0.1, PZ + t * 3.66 - 0.1, PZ + t * 3.66 + 0.1, y0, y0 + 2.44); }
      const bar = mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.32, 8), postM, gx, y0 + 2.44, PZ, scene); bar.rotation.x = Math.PI / 2;
      const back = mesh(new THREE.PlaneGeometry(7.32, 2.44), netM, gx + s * 2, y0 + 1.22, PZ, scene, false); back.rotation.y = Math.PI / 2; back.userData.noBatch = true;
      const top = mesh(new THREE.PlaneGeometry(2, 7.32), netM, gx + s, y0 + 2.44, PZ, scene, false); top.rotation.x = -Math.PI / 2; top.userData.noBatch = true;
      for (const t of [-1, 1]) { const sd = mesh(new THREE.PlaneGeometry(2, 2.44), netM, gx + s, y0 + 1.22, PZ + t * 3.66, scene, false); sd.userData.noBatch = true; }
      col(gx + s * 2 - 0.1, gx + s * 2 + 0.1, PZ - 3.7, PZ + 3.7, y0, y0 + 2.44);   // the back of the net stops a person
    }
    // ---- the stands: one stepped row at a time (each a collider), green and white seats
    const seatG = mat(0x1f8a4c, 0.6), seatW = mat(0xe8e8e2, 0.6);
    const rowMat = (k) => [conc, conc, k % 4 < 2 ? seatG : seatW, conc, conc, conc];
    const seats = [];   // crowd seats: {x, y, z, h}
    const pushSeats = (ax, az, bx, bz, y, h, sp = 0.78) => { const L = Math.hypot(bx - ax, bz - az), n = Math.floor(L / sp); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; seats.push({ x: ax + (bx - ax) * t, y, z: az + (bz - az) * t, h }); } };
    const row = (x0, x1, z0, z1, k, seatsAlongX, face) => {
      const h = rowH(k), m = mesh(boxGeo(Math.abs(x1 - x0), h, Math.abs(z1 - z0), [6, 3]), rowMat(k), (x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2, scene);
      void m; col(x0, x1, z0, z1, y0, y0 + h);
      if (seatsAlongX) pushSeats(x0 + 0.4, (z0 + z1) / 2, x1 - 0.4, (z0 + z1) / 2, y0 + h, face);
      else pushSeats((x0 + x1) / 2, z0 + 0.4, (x0 + x1) / 2, z1 - 0.4, y0 + h, face);
    };
    for (let k = 0; k < SIDE_ROWS; k++) {
      const zn = PZ + FZ + k * RD, zs = PZ - FZ - k * RD;
      // north stand (a gate through the middle), south stand (whole)
      row(PX - FX, PX - GAP, zn, zn + RD, k, true, Math.PI); row(PX + GAP, PX + FX, zn, zn + RD, k, true, Math.PI);
      row(PX - FX, PX + FX, zs - RD, zs, k, true, 0);
    }
    for (let k = 0; k < END_ROWS; k++) {
      for (const s of [-1, 1]) {
        const x0 = PX + s * (FX + k * RD), x1 = x0 + s * RD;
        row(x0, x1, PZ - OZ, PZ - GAP, k, false, s > 0 ? -Math.PI / 2 : Math.PI / 2); row(x0, x1, PZ + GAP, PZ + OZ, k, false, s > 0 ? -Math.PI / 2 : Math.PI / 2);
      }
    }
    // a walkway behind the side stands up to the outer wall
    const topS = rowH(SIDE_ROWS - 1), topE = rowH(END_ROWS - 1);
    for (const s of [-1, 1]) {
      const z0 = PZ + s * (FZ + SIDE_ROWS * RD), z1 = PZ + s * OZ;
      blk(PX - FX, PX - GAP, z0, z1, y0, topS, conc); if (s < 0) blk(PX - GAP, PX + GAP, z0, z1, y0, topS, conc);
      blk(PX + GAP, PX + FX, z0, z1, y0, topS, conc);
    }
    // the outer wall: white with a green band; gaps at the three gates
    const wallH = 11, band = (x0, x1, z0, z1) => mesh(new THREE.BoxGeometry(Math.abs(x1 - x0) + 0.1, 1.4, Math.abs(z1 - z0) + 0.1), green, (x0 + x1) / 2, y0 + wallH - 2.2, (z0 + z1) / 2, scene, false);
    const wall = (x0, x1, z0, z1) => { blk(x0, x1, z0, z1, y0, wallH, white); band(x0, x1, z0, z1); };
    wall(PX - OX, PX - GAP, PZ + OZ, PZ + OZ + 0.6); wall(PX + GAP, PX + OX, PZ + OZ, PZ + OZ + 0.6);          // north (gate)
    wall(PX - OX, PX + OX, PZ - OZ - 0.6, PZ - OZ);                                                          // south
    for (const s of [-1, 1]) { const x = PX + s * OX; wall(x, x + s * 0.6, PZ - OZ, PZ - GAP); wall(x, x + s * 0.6, PZ + GAP, PZ + OZ); }   // ends (gates)
    for (const [gx, gz, w, d] of [[PX, PZ + OZ + 0.3, GAP * 2, 0.6], [PX - OX - 0.3, PZ, 0.6, GAP * 2], [PX + OX + 0.3, PZ, 0.6, GAP * 2]]) {
      blk(gx - w / 2 - 0.2, gx + w / 2 + 0.2, gz - d / 2 - 0.2, gz + d / 2 + 0.2, y0 + 4.6, 1.2, green, false);   // a lintel over each gate
    }
    // the gate tunnels: walls at the sides keep people out of the stands' insides (the stand rows already block)
    // ---- roofs over the long sides, on columns along the outer wall
    for (const s of [-1, 1]) {
      const zc = PZ + s * (OZ - 6.5), roof = mesh(new THREE.BoxGeometry(FX * 2 + 6, 0.5, 14), mat(0xe9edf0, 0.5, 0.4), PX, y0 + 17, zc, scene);
      roof.rotation.x = s * 0.07;
      for (let x = PX - FX; x <= PX + FX + 0.1; x += 15.5) { mesh(new THREE.CylinderGeometry(0.35, 0.45, 17, 10), steel, x, y0 + 8.5, PZ + s * (OZ + 1.2), scene); col(x - 0.45, x + 0.45, PZ + s * (OZ + 1.2) - 0.45, PZ + s * (OZ + 1.2) + 0.45, y0, y0 + 17); }
    }
    // ---- floodlights at the four corners
    const lampM = new THREE.MeshStandardMaterial({ color: 0xfffbe8, emissive: 0xfff4d0, emissiveIntensity: 0.1, roughness: 0.3 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = PX + sx * (OX + 4), z = PZ + sz * (OZ + 4);
      mesh(new THREE.CylinderGeometry(0.5, 0.9, 34, 10), steel, x, y0 + 17, z, scene); col(x - 0.9, x + 0.9, z - 0.9, z + 0.9, y0, y0 + 34);
      const head = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 0.5), dark); head.add(frame);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 0.2), lampM); l.position.set(-2.4 + i * 1.6, -1.2 + j * 1.2, 0.3); head.add(l); }
      head.position.set(x, y0 + 35, z); head.lookAt(PX, y0, PZ); head.traverse((o) => { o.userData.noBatch = true; }); scene.add(head);
    }
    // ---- the scoreboard, high on the east end, facing the pitch (the runtime draws on it)
    const bc = document.createElement('canvas'); bc.width = 1024; bc.height = 320;
    const btx = new THREE.CanvasTexture(bc); btx.colorSpace = THREE.SRGBColorSpace;
    const board = mesh(new THREE.PlaneGeometry(20, 6.25), new THREE.MeshStandardMaterial({ map: btx, emissive: 0xffffff, emissiveMap: btx, emissiveIntensity: 0.9 }), PX + OX - 1.2, y0 + topE + 5.4, PZ, scene, false);
    board.rotation.y = -Math.PI / 2; board.userData.noBatch = true;
    blk(PX + OX - 0.9, PX + OX - 0.3, PZ - 10.5, PZ + 10.5, y0 + topE, 8.8, dark, false);
    for (const t of [-8, 8]) blk(PX + OX - 0.8, PX + OX - 0.4, PZ + t - 0.2, PZ + t + 0.2, y0, topE + 2, steel, false);
    // ---- the north plaza: paving, ticket office, club shop, the big sign, trees, benches
    const pl = flat(paver, S.minX, S.maxX, PZ + OZ + 0.6, S.maxZ, y0 + 0.03); pl.userData.noBatch = true;
    mapRect('#cbbd9f', S.minX, PZ + OZ, S.maxX - S.minX, S.maxZ - PZ - OZ);
    sign('ESTADIO ESMERALDA', 'CD ESMERALDA • LIGA DE LAS ISLAS', '#1f8a4c', '#ffffff', 26, PX, y0 + 8.4, PZ + OZ + 0.65, 0);
    const booth = (x, title, sub, bg) => {
      const z = PZ + OZ + 6;
      blk(x - 3, x + 3, z - 1.5, z + 1.5, y0, 3.2, white);
      blk(x - 3.4, x + 3.4, z - 1.9, z + 2.4, y0 + 3.2, 0.3, mat(bg, 0.6), false);
      sign(title, sub, bg, '#ffffff', 5.6, x, y0 + 2.4, z + 1.52, 0);
      return [x, z + 3];
    };
    const ticket = booth(PX - 34, 'TAQUILLA', 'TICKETS • ENTRADAS', '#1f8a4c');
    const shop = booth(PX + 34, 'TIENDA OFICIAL', 'CD ESMERALDA', '#c0392b');
    const food = booth(PX + 62, 'BAR EL GOL', 'BOCADILLOS • REFRESCOS', '#e6a817');
    for (let x = S.minX + 8; x < S.maxX - 4; x += 16) if (Math.abs(x - PX) > 10) tree(x, S.maxZ - 2.5, true, 0.9);
    bench(PX - 16, PZ + OZ + 10, Math.PI); bench(PX + 16, PZ + OZ + 10, Math.PI);
    // ---- the west car park on the hill road
    for (let x = -984; x <= -956; x += 5.5) for (const sz of [-1, 1]) if (R() < 0.55) parkedSpots.push([x, -320 + sz * 7.2, sz > 0 ? Math.PI / 2 : -Math.PI / 2]);
    // ---- the crowd: a body and a head per seat, two instanced meshes (the runtime sets how many are in)
    const BODY = new THREE.BoxGeometry(0.44, 0.62, 0.3); BODY.translate(0, 0.31, 0);
    const HEAD = new THREE.IcosahedronGeometry(0.13, 0); HEAD.translate(0, 0.78, 0);
    // the player's seat (north stand, row 4, just east of the gate) stays empty
    const seat = { x: PX + 12, z: PZ + FZ + 3 * RD + RD / 2, y: y0 + rowH(3), h: Math.PI };
    for (let i = seats.length - 1; i >= 0; i--) { const s = seats[i]; if (Math.abs(s.x - seat.x) < 1.2 && Math.abs(s.z - seat.z) < 0.5) seats.splice(i, 1); }
    for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }   // shuffled: a part-full crowd is spread out
    const bodies = new THREE.InstancedMesh(BODY, new THREE.MeshStandardMaterial({ roughness: 0.8 }), seats.length);
    const heads = new THREE.InstancedMesh(HEAD, new THREE.MeshStandardMaterial({ roughness: 0.7 }), seats.length);
    const SHIRTS = [0x1f8a4c, 0x1f8a4c, 0x1f8a4c, 0xffffff, 0xffffff, 0x2f6fb0, 0xc0392b, 0xe6a817, 0x222222, 0x8e44ad];
    const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
    seats.forEach((s, i) => {
      m4.compose(v.set(s.x, s.y, s.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.h), one);
      bodies.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
      bodies.setColorAt(i, c.setHex(SHIRTS[Math.floor(R() * SHIRTS.length)])); heads.setColorAt(i, c.setHex(SKIN[Math.floor(R() * SKIN.length)]));
    });
    for (const im of [bodies, heads]) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.count = 0; im.visible = false; im.frustumCulled = false; im.userData.noBatch = true; im.castShadow = false; scene.add(im); }
    mapRect('#e8e8e2', PX - OX, PZ - OZ, OX * 2, FZ * 0 + OZ - FZ);
    mapRect('#e8e8e2', PX - OX, PZ + FZ, OX * 2, OZ - FZ);
    mapRect('#e8e8e2', PX - OX, PZ - FZ, OX - FX, FZ * 2);
    mapRect('#e8e8e2', PX + FX, PZ - FZ, OX - FX, FZ * 2);
    VEN.stadium = {
      px: PX, pz: PZ, y0, half: [52.5, 34], goalW: 3.66, gates: { north: [PX, PZ + OZ + 3], west: [PX - OX - 3, PZ], east: [PX + OX + 3, PZ] },
      tunnel: [PX - FX + 1, PZ], ticket, shop, food, seat, seats, bodies, heads, board: { canvas: bc, tex: btx }, lampM,
      plaza: [S.minX + 6, S.maxX - 6, PZ + OZ + 4, S.maxZ - 2],
    };
  }

  // ================================================================== Plaza Las Palmas (mall)
  {
    const y = ES_MALL.y, X0 = -626, X1 = -548, Z0 = -290, Z1 = -230, H = 9;
    const CZ0 = -268, CZ1 = -252;                       // the arcade (east-west)
    const ent = [-592, -582], eEnt = [-264, -256];      // south and east entrances
    const glassFac = facade({ wall: '#e9ecef', frame: '#ffffff', glass: '#2a4d62', glassTop: '#9fd0e6', glassBot: '#14303e', winW: 0.9, winH: 0.75, curtain: true }, 0.35);
    const wallM = new THREE.MeshStandardMaterial({ map: TX.interiorWall ? TX.interiorWall('#efe9df') : null, color: 0xefe9df, roughness: 0.85 });
    const outer = (x0, x1, z0, z1) => { const o = mesh(boxGeo(Math.abs(x1 - x0), H, Math.abs(z1 - z0), [7, 6.4]), [glassFac, glassFac, M.roof, M.roof, glassFac, glassFac], (x0 + x1) / 2, y + H / 2, (z0 + z1) / 2, scene); void o; col(x0, x1, z0, z1, y, y + H); };
    outer(X0, ent[0], Z0, Z0 + 0.5); outer(ent[1], X1, Z0, Z0 + 0.5);                       // south (entrance)
    outer(X0, X1, Z1 - 0.5, Z1);                                                             // north
    outer(X0, X0 + 0.5, Z0, Z1);                                                             // west
    outer(X1 - 0.5, X1, Z0, eEnt[0]); outer(X1 - 0.5, X1, eEnt[1], Z1);                      // east (entrance)
    blk(ent[0], ent[1], Z0, Z0 + 0.5, y + 4.5, H - 4.5, glassFac, true); blk(X1 - 0.5, X1, eEnt[0], eEnt[1], y + 4.5, H - 4.5, glassFac, true);   // over the doors
    // roof: two slabs and a glass skylight over the arcade
    blk(X0, X1, CZ1, Z1, y + H, 0.6, M.roof); blk(X0, X1, Z0, CZ0, y + H, 0.6, M.roof);
    const sky = blk(X0, X1, CZ0, CZ1, y + H + 0.2, 0.2, M.glass, true, false); sky.userData.noBatch = true;
    for (let x = X0 + 6; x < X1; x += 6) blk(x - 0.15, x + 0.15, CZ0, CZ1, y + H - 0.1, 0.3, steel, false, false);
    // inside: floor, lit ceiling, the arcade's fascia band
    const fl = flat(M.floor, X0 + 0.5, X1 - 0.5, Z0 + 0.5, Z1 - 0.5, y + 0.03); fl.userData.noBatch = true;
    for (const [z0, z1] of [[CZ1, Z1 - 0.5], [Z0 + 0.5, CZ0]]) { const ce = mesh(new THREE.PlaneGeometry(X1 - X0 - 1, z1 - z0), M.ceiling, (X0 + X1) / 2, y + H - 0.05, (z0 + z1) / 2, scene, false); ce.rotation.x = Math.PI / 2; }
    blk(X0 + 0.5, X1 - 0.5, CZ1, CZ1 + 0.4, y + 4.4, H - 4.4, wallM, false, false);           // the north row's fascia
    // ---- six open shop units on the north side
    const UNITS = [
      { key: 'moda', title: 'MODA BRISA', sub: 'ROPA • CLOTHING', bg: '#d35480', goods: [0xd35480, 0x2a6f97, 0xf2c14e, 0x6a994e] },
      { key: 'tecno', title: 'TECNOMAR', sub: 'ELECTRÓNICA', bg: '#2a6f97', goods: [0x222222, 0x555555, 0x2a6f97, 0xdddddd] },
      { key: 'farmacia', title: 'FARMACIA LAS PALMAS', sub: 'SALUD • 24 H', bg: '#27ae60', goods: [0xffffff, 0x27ae60, 0xe74c3c, 0xf1c40f] },
      { key: 'deportes', title: 'DEPORTES CARIBE', sub: 'SPORTS • CD ESMERALDA', bg: '#1f8a4c', goods: [0x1f8a4c, 0xffffff, 0xe67e22, 0x2c3e50] },
      { key: 'joyeria', title: 'JOYERÍA CORAL', sub: 'RELOJES • JOYAS', bg: '#7b4fd0', goods: [0xd9b45a, 0xc0c0c0, 0x7b4fd0, 0xffffff] },
      { key: 'libros', title: 'LIBRERÍA ATLÁNTICA', sub: 'LIBROS • MAPAS', bg: '#8e5a2b', goods: [0x8e5a2b, 0xc0392b, 0x2a6f97, 0xf2e6c8] },
    ];
    const uw = (X1 - X0 - 1) / UNITS.length, units = [];
    UNITS.forEach((u, i) => {
      const ux0 = X0 + 0.5 + i * uw, ux1 = ux0 + uw, cx = (ux0 + ux1) / 2;
      if (i) blk(ux0 - 0.15, ux0 + 0.15, CZ1, Z1 - 0.5, y, H, wallM);                         // partition
      blk(cx - 3, cx + 3, Z1 - 4.2, Z1 - 3, y, 1.05, mat(0xf4f1ea, 0.4));                    // counter
      for (const [k, gc] of u.goods.entries()) {                                             // shelves with goods
        const sx = k < 2 ? ux0 + 0.9 : ux1 - 0.9, sz = CZ1 + 4 + (k % 2) * 6;
        blk(sx - 0.5, sx + 0.5, sz - 2.4, sz + 2.4, y, 2.2, mat(0xd8d2c6, 0.7));
        for (let l = 0; l < 3; l++) blk(sx - 0.42, sx + 0.42, sz - 2.2, sz + 2.2, y + 0.45 + l * 0.6, 0.3, mat(gc, 0.6), false, false);
      }
      sign(u.title, u.sub, u.bg, '#ffffff', Math.min(uw - 1.5, 9), cx, y + 5.6, CZ1 - 0.05, Math.PI);
      units.push({ ...u, x: cx, z: CZ1 + 2.2, door: [cx, CZ1 - 1.5], counter: [cx, Z1 - 5.2], spots: [[ux0 + 2.2, CZ1 + 7], [ux1 - 2.2, CZ1 + 10], [cx, CZ1 + 5]] });
    });
    // ---- the food court (south-west) and the Cine Las Palmas (south-east)
    const fcX0 = X0 + 0.5, fcX1 = ent[0] - 2, counters = [], tables = [];
    [['TACOS DEL MAR', '#e67e22'], ['PIZZA NONNA', '#c0392b'], ['JUGOS TROPICALES', '#27ae60']].forEach(([t, bg], i) => {
      const cx = fcX0 + 5 + i * 10;
      blk(cx - 3.5, cx + 3.5, Z0 + 0.5, Z0 + 3, y, 3.2, wallM); blk(cx - 3.5, cx + 3.5, Z0 + 3, Z0 + 4, y, 1.05, mat(0xf4f1ea, 0.4));
      sign(t, 'PATIO DE COMIDAS', bg, '#ffffff', 6.4, cx, y + 4.2, Z0 + 3.05, 0);
      counters.push({ title: t, x: cx, z: Z0 + 5.6 });
    });
    const teak = mat(0x8a6a48, 0.7);
    for (const tx of [fcX0 + 6, fcX0 + 14, fcX0 + 22]) for (const tz of [CZ0 - 9.5, CZ0 - 4]) {
      blk(tx - 0.6, tx + 0.6, tz - 0.6, tz + 0.6, y, 0.76, teak);
      for (const [ox, oz] of [[-1.15, 0], [1.15, 0]]) { const sx = tx + ox, sz = tz + oz; mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.45, 10), dark, sx, y + 0.225, sz, scene); tables.push({ x: sx, z: sz, fx: -Math.sign(ox), fz: 0, who: null }); }
    }
    blk(ent[1] + 2, X1 - 0.5, CZ0 - 0.4, CZ0, y, H, wallM);                                    // the cinema's wall on the arcade
    sign('CINE LAS PALMAS', '4 SALAS • ESTRENOS', '#1d1d2b', '#f2c14e', 10, (ent[1] + 2 + X1) / 2, y + 5.4, CZ0 + 0.05, 0);
    for (let k = 0; k < 3; k++) { const px = ent[1] + 6 + k * 7; const po = mesh(new THREE.PlaneGeometry(2.2, 3.2), mat([0x8e44ad, 0x2a6f97, 0xc0392b][k], 0.5, 0, { emissive: [0x5a1f7a, 0x123a5a, 0x6a1a12][k], emissiveIntensity: 0.6 }), px, y + 2.1, CZ0 + 0.06, scene, false); void po; }
    const cinema = [(ent[1] + 2 + X1) / 2, CZ0 + 1.6];
    // ---- outside: the big sign, a canopy over the south door, palms, benches, the car park
    sign('PLAZA LAS PALMAS', 'CENTRO COMERCIAL • TIENDAS • CINE', '#0f6e5a', '#ffffff', 18, (ent[0] + ent[1]) / 2, y + H - 1.7, Z0 - 0.06, Math.PI);
    blk(ent[0] - 2, ent[1] + 2, Z0 - 4, Z0, y + 4.3, 0.3, mat(0x0f6e5a, 0.6), false);
    for (const x of [X0 + 4, X0 + 16, X0 + 28, X1 - 28, X1 - 16, X1 - 4]) tree(x, Z0 - 5, true);
    bench(ent[0] - 8, Z0 - 3, 0); bench(ent[1] + 8, Z0 - 3, 0);
    const lot = { x0: -532, x1: -500, z0: -296, z1: -234 };
    {
      const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d');
      x.fillStyle = '#3a3b3e'; x.fillRect(0, 0, 256, 512); x.strokeStyle = '#eeeeee'; x.lineWidth = 2;
      const sx = 256 / (lot.x1 - lot.x0), sz = 512 / (lot.z1 - lot.z0);
      for (let z = lot.z0 + 2; z <= lot.z1 - 2; z += 2.8) for (const [a, b] of [[lot.x0, lot.x0 + 5], [lot.x1 - 5, lot.x1]]) { x.beginPath(); x.moveTo((a - lot.x0) * sx, (z - lot.z0) * sz); x.lineTo((b - lot.x0) * sx, (z - lot.z0) * sz); x.stroke(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const lp = flat(new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }), lot.x0, lot.x1, lot.z0, lot.z1, y + 0.04); lp.userData.noBatch = true;
      for (let z = lot.z0 + 3.4; z < lot.z1 - 1; z += 2.8) { if (R() < 0.55) parkedSpots.push([lot.x0 + 2.6, z, -Math.PI / 2]); if (R() < 0.55) parkedSpots.push([lot.x1 - 2.6, z, Math.PI / 2]); }
      mapRect('#555a61', lot.x0, lot.z0, lot.x1 - lot.x0, lot.z1 - lot.z0);
    }
    mapRect('#dfe6ea', X0, Z0, X1 - X0, Z1 - Z0);
    VEN.mall = {
      box: { x0: X0, x1: X1, z0: Z0, z1: Z1 }, y, arcade: [X0 + 3, X1 - 3, CZ0 + 1.5, CZ1 - 1.5], units, counters, tables, cinema,
      doors: { south: [(ent[0] + ent[1]) / 2, Z0 - 2.5], southIn: [(ent[0] + ent[1]) / 2, Z0 + 3], east: [X1 + 2.5, (eEnt[0] + eEnt[1]) / 2], eastIn: [X1 - 3, (eEnt[0] + eEnt[1]) / 2] },
      guard: [(ent[0] + ent[1]) / 2 + 3.5, Z0 + 2.2], lot,
    };
  }

  // ================================================================== Universidad de Esmeralda
  {
    const y = ES_UNI.y, U = ES_UNI;
    const QX = -634, QZ = -159;                         // the middle of the quad
    const stones = [
      facade({ wall: '#f1e3c6', frame: '#ffffff', glass: '#2b4a5c', glassTop: '#8cc0d8', glassBot: '#16303a', winW: 0.5, winH: 0.62 }),
      facade({ wall: '#e9d2b0', frame: '#fff6ea', glass: '#2c4554', glassTop: '#9cc8de', glassBot: '#142a36', winW: 0.5, winH: 0.6 }),
      facade({ wall: '#f4ead8', frame: '#ffffff', glass: '#283f52', glassTop: '#90bcd8', glassBot: '#132636', winW: 0.55, winH: 0.62 }),
    ];
    const hall = (x0, x1, z0, z1, floors, m) => {
      const h = floors * 3.4 + 0.6, w = x1 - x0, d = z1 - z0;
      mesh(boxGeo(w, h, d, [7, 6.8]), [m, m, M.roof, M.roof, m, m], (x0 + x1) / 2, y + h / 2 - 0.3, (z0 + z1) / 2, scene);
      col(x0, x1, z0, z1, y - 0.3, y + h);
      hipRoof(w, d, 3.2, tile, (x0 + x1) / 2, y + h - 0.3, (z0 + z1) / 2);
      mapRect('#e2cfae', x0, z0, w, d);
      return y + h;
    };
    // west: two wings with the gate between them
    hall(-676, -662, -206, -166, 3, stones[0]); hall(-676, -662, -154, -112, 3, stones[0]);
    blk(-677, -661, -166.2, -153.8, y + 6.5, 2.2, white, false);
    sign('UNIVERSIDAD DE ESMERALDA', 'FUNDADA EN 1856', '#1f4f66', '#f4f1ea', 11, -677.1, y + 7.6, -160, -Math.PI / 2);
    sign('UNIVERSIDAD DE ESMERALDA', 'FUNDADA EN 1856', '#1f4f66', '#f4f1ea', 11, -660.9, y + 7.6, -160, Math.PI / 2);
    // east: humanities; south: the library with a portico; north: the Rectorado and its clock tower
    hall(-608, -594, -200, -118, 3, stones[1]);
    hall(-656, -612, -206, -192, 2, stones[2]);
    for (let k = 0; k < 8; k++) { const x = -651 + k * 5; mesh(new THREE.CylinderGeometry(0.42, 0.5, 6.4, 12), white, x, y + 3.2, -190.6, scene); col(x - 0.5, x + 0.5, -191.1, -190.1, y, y + 6.4); }
    blk(-654, -614, -192, -189.6, y + 6.4, 0.7, white, false);
    hall(-656, -612, -126, -112, 3, stones[2]);
    {
      const tx = QX, tz = -119, h = 27;
      blk(tx - 3.5, tx + 3.5, tz - 3.5, tz + 3.5, y, h, white);
      const cc = document.createElement('canvas'); cc.width = cc.height = 256; const g = cc.getContext('2d');
      g.fillStyle = '#f7f3e8'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 8; g.stroke();
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.fillStyle = '#222'; g.fillRect(128 + Math.sin(a) * 96 - 4, 128 - Math.cos(a) * 96 - 10, 8, 20); }
      g.lineCap = 'round'; g.lineWidth = 10; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 50, 128 - 30); g.stroke(); g.lineWidth = 6; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 - 10, 128 - 90); g.stroke();
      const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace;
      const cm = new THREE.MeshStandardMaterial({ map: ct, transparent: true, emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: 0.25 });
      for (const [ox, oz, ry] of [[0, -3.56, Math.PI], [0, 3.56, 0], [3.56, 0, Math.PI / 2], [-3.56, 0, -Math.PI / 2]]) { const f = mesh(new THREE.PlaneGeometry(4.4, 4.4), cm, tx + ox, y + h - 4, tz + oz, scene, false); f.rotation.y = ry; f.userData.noBatch = true; }
      hipRoof(7, 7, 6, tile, tx, y + h, tz);
      mapRect('#c9b48f', tx - 3.5, tz - 3.5, 7, 7);
    }
    sign('RECTORADO', 'AULA MAGNA', '#1f4f66', '#f4f1ea', 7, QX, y + 4.4, -126.08, Math.PI);
    sign('BIBLIOTECA', 'BIBLIOTECA CENTRAL • 1902', '#1f4f66', '#f4f1ea', 7, QX, y + 7.6, -189.5, 0);
    sign('CIENCIAS DEL MAR', 'FACULTAD', '#1f4f66', '#f4f1ea', 6, -661.9, y + 4.2, -186, Math.PI / 2);
    sign('NEGOCIOS Y TURISMO', 'FACULTAD', '#1f4f66', '#f4f1ea', 6, -661.9, y + 4.2, -132, Math.PI / 2);
    sign('HUMANIDADES', 'FACULTAD DE ARTES Y LETRAS', '#1f4f66', '#f4f1ea', 6, -608.1, y + 4.2, -159, -Math.PI / 2);
    // the cafeteria pavilion and its terrace
    blk(-621, -611, -146, -139, y, 3.4, white); hipRoof(10, 7, 1.8, tile, -616, y + 3.4, -142.5);
    sign('CAFETERÍA', 'CAMPUS', '#c0392b', '#ffffff', 4.6, -616, y + 2.6, -146.06, Math.PI);
    const cafeSeats = [];
    for (const [tx, tz] of [[-620, -151], [-613, -151], [-620, -156], [-613, -156]]) {
      blk(tx - 0.5, tx + 0.5, tz - 0.5, tz + 0.5, y, 0.76, mat(0xf2f0ea, 0.5));
      for (const ox of [-1.05, 1.05]) { mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.45, 10), dark, tx + ox, y + 0.225, tz, scene); cafeSeats.push({ x: tx + ox, z: tz, fx: -Math.sign(ox), fz: 0, who: null }); }
    }
    // the quad: cross paths, the founder's statue, benches, trees
    const pv = (x0, x1, z0, z1) => { const p = flat(paver, x0, x1, z0, z1, y + 0.03); p.userData.noBatch = true; };
    pv(-661, -609, QZ - 2, QZ + 2); pv(QX - 2, QX + 2, -191, -127); pv(-682, -661, QZ - 3, QZ + 3);
    blk(QX - 1.6, QX + 1.6, QZ - 1.6, QZ + 1.6, y, 1.6, conc);
    mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.4, 10), mat(0x6a5030, 0.4, 0.7), QX, y + 2.8, QZ, scene);
    mesh(new THREE.SphereGeometry(0.32, 12, 8), mat(0x6a5030, 0.4, 0.7), QX, y + 4.2, QZ, scene);
    const benchSeats = [];
    for (const [bx, bz, rot] of [[-648, QZ - 4, Math.PI], [-620, QZ - 4, Math.PI], [-648, QZ + 4, 0], [-620, QZ + 4, 0], [QX - 4, -176, -Math.PI / 2], [QX + 4, -176, Math.PI / 2], [QX - 4, -140, -Math.PI / 2], [QX + 4, -140, Math.PI / 2]]) {
      bench(bx, bz, rot); benchSeats.push({ x: bx, z: bz, fx: -Math.sin(rot), fz: -Math.cos(rot), who: null });
    }
    for (const [x, z] of [[-652, -182], [-616, -182], [-652, -136], [-646, -170], [-622, -170], [-646, -148], [-628, -186], [-640, -132]]) tree(x, z, false, 1.05);
    for (const [x, z] of [[-680, -170], [-680, -150], [-590, -205], [-590, -114]]) tree(x, z, true);
    VEN.uni = {
      y, quad: [QX, QZ], gate: [-670, QZ], road: [-684, QZ],
      doors: { ciencias: [-660.4, -186], negocios: [-660.4, -132], humanidades: [-609.6, -159], biblioteca: [QX, -188.6], rectorado: [QX, -127.6], cafeteria: [-616, -147.4] },
      benches: benchSeats, cafeSeats, lawn: [-657, -612, -188, -130],
    };
  }

  instanceModel(scene, A.tree, trees);
  instanceModel(scene, A.palm, palms);
  if (A.bench) instanceModel(scene, A.bench, benches);
}
