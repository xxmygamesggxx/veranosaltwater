// Estación Pico Boreal: the ski resort on Isla Boreal.
//  build:   Villa Nieve (chalets, lodges and hotels, the rental shop, the pro shop, restaurants and cafés, the ski school,
//           the ski car park), the base area, four lifts (stations, towers, cables, carriers), the summit deck at
//           440 m with its restaurant, and the Mirador Boreal lodge at the end of the mountain road
//  runtime: the lifts run all the time and carry you (and the skiers) up; you can put on skis or a snowboard
//           anywhere on the snow (K) and actually ski: gravity down the fall line, carving, snowplough braking,
//           skating on the flat, jumps off the park's kickers and off any lip, crashes into trees and walls.
//           Timed runs on every piste, a day pass, rental and buying gear. NPC skiers do laps of the pistes.
import * as THREE from 'three';
import { G, seeded, clamp, lerp, pick, rand } from './game.js';
import * as TX from './textures.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { menu } from './island.js';
import { groundY, isWater } from './world.js';
import { collideCircle } from './physics.js';
import { Person } from './people.js';
import { recolor, randomLook } from './assets.js';
import { Ride } from './esmeraldatransit.js';
import { BO, BO_PEAK, BO_VILLAGE, BO_BASE, BO_MIRADOR, BO_SPOTS, VILLAGE_BLOCKS, LIFTS, TRAILS, TRAIL_PATHS, DIFF, boHeight, boSurface, boTrailAt, boIn } from './boreal.js';

const P = () => G.player;
const money = (n) => '$' + Math.round(n).toLocaleString();
const kiosk = (x, z, label, open, r = 2.8, when) => { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; };
const nowMin = () => 540 + G.time + (G.clockOffset || 0);
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 700);
}

// ===================================================================== build
G.buildBorealSki = (...a) => buildBorealSki(...a);
const LIFT_RT = [];   // per lift: geometry + carriers (filled by the builder, run by updateBorealSki)
export function buildBorealSki(scene, M, H) {
  const { mesh, boxGeo, parkedSpots } = H;
  const R = seeded(4401);
  const mapRect = (col, x0, z0, w, d) => G.boMap.push([col, x0, z0, w, d]);
  const mat = (c, r = 0.8, m = 0, e) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...(e || {}) });
  const vis = (w, h, d, m, x, y, z, cast = true) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, scene, cast);
  const solid = (w, h, d, m, x, y0, z, col = true, tile = [4, 3.2]) => {
    const o = mesh(boxGeo(w, h, d, tile), m, x, y0 + h / 2, z, scene);
    if (col) G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y0, maxY: y0 + h });
    return o;
  };
  const snowMat = mat(0xf6f9fc, 0.95), wood = mat(0x7a5232, 0.85), darkWood = mat(0x4a321f, 0.9), stone = new THREE.MeshStandardMaterial({ map: TX.concrete('#8f8a82'), roughness: 0.95 });
  const glassM = mat(0x2b3a48, 0.2, 0.3, { emissive: 0xffc98a, emissiveIntensity: 0.18 });
  const sign = (title, sub, bg, fg, x, y, z, w, rot = 0) => {
    const t = TX.sign(title, sub, bg, fg);
    const m = mesh(new THREE.PlaneGeometry(w, w * 0.2), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45 }), x, y, z, scene, false); m.rotation.y = rot; return m;
  };
  // a chalet: stone base, timber upper floor(s), a steep gable roof with a thick layer of snow; door faces `face` (+z/-z/+x/-x)
  const chalet = (cx, cz, w, d, floors, face, title, sub, col = '#3a2418') => {
    const y0 = boHeight(cx, cz) - 0.3, alongX = face === '+z' || face === '-z';
    solid(w, 3.2, d, stone, cx, y0, cz, true, [4, 3.2]);
    const up = (floors - 1) * 3;
    if (up > 0) solid(w, up, d, [wood, wood, wood, wood, wood, wood], cx, y0 + 3.2, cz, true, [3, 3]);
    const top = y0 + 3.2 + up, rw = alongX ? w : d, rl = alongX ? d : w, rh = rw * 0.42;
    const s = new THREE.Shape(); s.moveTo(-rw / 2 - 0.8, 0); s.lineTo(rw / 2 + 0.8, 0); s.lineTo(0, rh); s.lineTo(-rw / 2 - 0.8, 0);
    const rg = new THREE.ExtrudeGeometry(s, { depth: rl + 1.2, bevelEnabled: false }); rg.translate(0, 0, -(rl + 1.2) / 2); if (!alongX) rg.rotateY(Math.PI / 2);
    mesh(rg, darkWood, cx, top, cz, scene);
    const ss = new THREE.Shape(); ss.moveTo(-rw / 2 - 0.9, 0.12); ss.lineTo(rw / 2 + 0.9, 0.12); ss.lineTo(0, rh + 0.35); ss.lineTo(-rw / 2 - 0.9, 0.12);
    const sg = new THREE.ExtrudeGeometry(ss, { depth: rl + 1.3, bevelEnabled: false }); sg.translate(0, 0, -(rl + 1.3) / 2); if (!alongX) sg.rotateY(Math.PI / 2);
    const sm = mesh(sg, snowMat, cx, top + 0.05, cz, scene, false); sm.scale.set(1, 0.55, 1); sm.position.y = top + rh * 0.47;
    // windows (lit at night) on the front, a balcony on the upper floor
    const fz = face === '+z' ? 1 : face === '-z' ? -1 : 0, fx = face === '+x' ? 1 : face === '-x' ? -1 : 0;
    const fw = alongX ? w : d;
    for (let k = -1; k <= 1; k += 2) {
      const ox = alongX ? k * fw / 4 : 0, oz = alongX ? 0 : k * fw / 4;
      const wx = cx + ox + fx * (w / 2 + 0.06), wz = cz + oz + fz * (d / 2 + 0.06);
      const wm = vis(alongX ? 1.6 : 0.1, 1.4, alongX ? 0.1 : 1.6, glassM, wx, y0 + 1.7, wz, false); void wm;
      if (floors > 1) vis(alongX ? 1.6 : 0.1, 1.4, alongX ? 0.1 : 1.6, glassM, wx, y0 + 4.7, wz, false);
    }
    if (floors > 1) { vis(alongX ? w : 1.4, 0.2, alongX ? 1.4 : d, wood, cx + fx * (w / 2 + 0.7), y0 + 3.3, cz + fz * (d / 2 + 0.7), false); }
    const door = [cx + fx * (w / 2 + 1.2), cz + fz * (d / 2 + 1.2)];
    if (title) sign(title, sub, col, '#ffe9c4', cx + fx * (w / 2 + 0.12), y0 + 2.9, cz + fz * (d / 2 + 0.12), Math.min(fw - 1, 7), face === '+z' ? 0 : face === '-z' ? Math.PI : face === '+x' ? Math.PI / 2 : -Math.PI / 2);
    mapRect('#8c6a4a', cx - w / 2, cz - d / 2, w, d);
    return door;
  };

  // ------------------------------------------------------------ Villa Nieve
  const vb = Object.fromEntries(VILLAGE_BLOCKS.map((b) => [b.v, b]));
  {
    // nw block: the rental shop, the pro shop, the café, the fondue restaurant (doors on the main street, +x)
    const b = vb.nw, x = b.maxX - 9;
    BO_SPOTS.rental = chalet(x, b.minZ + 10, 14, 14, 2, '+x', 'ALQUILER DE ESQUÍS', 'SKI & SNOWBOARD RENTAL', '#7a1f1f');
    BO_SPOTS.gear = chalet(x, b.minZ + 30, 14, 14, 2, '+x', 'BOREAL PRO SHOP', 'SKIS • BOARDS • CLOTHING', '#1f3f7a');
    BO_SPOTS.cafes.push({ name: 'Café Avalancha', kind: 'CAFÉ', village: true, x: 0, z: 0, at: chalet(x, b.minZ + 50, 12, 12, 1, '+x', 'CAFÉ AVALANCHA', 'COFFEE • CAKE • VIN CHAUD', '#5a3a1a') });
    BO_SPOTS.cafes.push({ name: 'Le Chalet Fondue', kind: 'RESTAURANT', village: true, x: 0, z: 0, at: chalet(x, b.minZ + 70, 14, 12, 2, '+x', 'LE CHALET FONDUE', 'FONDUE • RACLETTE', '#6b2a12') });
    for (const q of [b.minX + 14, b.minX + 34]) for (const z of [b.minZ + 16, b.minZ + 46, b.minZ + 70]) chalet(q, z, 12 + R() * 4, 10 + R() * 4, 2 + Math.floor(R() * 2), '-x');
    // ne block: the lodges and the hotel (doors on the main street, -x)
    const e = vb.ne, ex = e.minX + 10;
    BO_SPOTS.hotels.push({ name: 'Lodge Pico Boreal', stars: 4, price: 260, at: chalet(ex, e.minZ + 14, 16, 22, 3, '-x', 'LODGE PICO BOREAL', '★★★★  HOTEL & SPA', '#20402a'), spa: true, village: true });
    BO_SPOTS.hotels.push({ name: 'Hostal Villa Nieve', stars: 2, price: 70, at: chalet(ex, e.minZ + 44, 14, 16, 2, '-x', 'HOSTAL VILLA NIEVE', '★★  BUDGET ROOMS', '#3a3a3a'), village: true });
    BO_SPOTS.cafes.push({ name: 'Taberna del Esquiador', kind: 'BAR', village: true, x: 0, z: 0, at: chalet(ex, e.minZ + 68, 14, 12, 2, '-x', 'TABERNA DEL ESQUIADOR', 'APRÈS-SKI BAR', '#4a1f3a') });
    for (const z of [e.minZ + 20, e.minZ + 56]) chalet(e.maxX - 14, z, 14, 14, 2, '+x');
    // se block: the big hotel and the ski school (facing the base area, +x)
    const s = vb.se;
    BO_SPOTS.hotels.push({ name: 'Grand Hotel Boreal', stars: 5, price: 480, at: chalet(s.maxX - 13, s.minZ + 24, 18, 34, 4, '+x', 'GRAND HOTEL BOREAL', '★★★★★', '#1b2a3a'), spa: true, village: true });
    BO_SPOTS.school = chalet(s.maxX - 11, s.minZ + 64, 12, 12, 1, '+x', 'ESCUELA DE ESQUÍ', 'SKI SCHOOL • LESSONS', '#b2401a');
    chalet(s.minX + 14, s.minZ + 20, 14, 14, 2, '-x'); chalet(s.minX + 14, s.minZ + 52, 14, 14, 2, '-x');
    // sw block: the ski car park
    const p = vb.sw;
    for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) if (R() < 0.6) parkedSpots.push([p.minX + 8 + k * 10, p.minZ + 10 + r * 20, r % 2 ? Math.PI : 0]);
    mapRect('#6a6d72', p.minX, p.minZ, p.maxX - p.minX, p.maxZ - p.minZ);
    sign('APARCAMIENTO ESQUÍ', 'SKI PARKING  •  FREE', '#1f4f8a', '#ffffff', p.maxX + 0.5, boHeight(p.maxX, p.minZ + 4) + 3, p.minZ + 4, 5, Math.PI / 2);
    BO_SPOTS.skiParking = [(p.minX + p.maxX) / 2, (p.minZ + p.maxZ) / 2];
    // lamps along the main street
    const lamps = [];
    for (let z = BO_VILLAGE.minZ + 10; z < BO_VILLAGE.maxZ; z += 22) for (const sx of [-10, 10]) lamps.push([-530 + sx, z]);
    const postG = new THREE.CylinderGeometry(0.07, 0.09, 4, 6); postG.translate(0, 2, 0);
    const headG = new THREE.BoxGeometry(0.5, 0.5, 0.5); headG.translate(0, 4.2, 0);
    const pi = new THREE.InstancedMesh(postG, mat(0x222222, 0.6, 0.5), lamps.length), hi = new THREE.InstancedMesh(headG, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffcf8a, emissiveIntensity: 0.6 }), lamps.length);
    const m4 = new THREE.Matrix4();
    lamps.forEach(([x, z], i) => { m4.makeTranslation(x, boHeight(x, z), z); pi.setMatrixAt(i, m4); hi.setMatrixAt(i, m4); });
    for (const im of [pi, hi]) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.userData.noBatch = true; scene.add(im); }
  }

  // ------------------------------------------------------------ the base area: ticket office, signposts, a parked piste groomer
  {
    const bx = BO_BASE.x - 12, bz = BO_BASE.z + 2, y = boHeight(bx, bz);
    solid(10, 3.4, 7, [wood, wood, snowMat, snowMat, wood, wood], bx, y - 0.2, bz, true, [3, 3]);
    vis(10.6, 0.4, 7.6, snowMat, bx, y + 3.4, bz, false);
    sign('TAQUILLA', 'LIFT PASSES • FORFAITS', '#103a63', '#ffffff', bx + 5.06, y + 2.6, bz, 5, Math.PI / 2);
    BO_SPOTS.ticket = [bx + 6.5, bz];
    mapRect('#103a63', bx - 5, bz - 3.5, 10, 7);
    // trail map board
    const tm = document.createElement('canvas'); tm.width = 512; tm.height = 320; const c = tm.getContext('2d');
    c.fillStyle = '#e9f1f8'; c.fillRect(0, 0, 512, 320); c.fillStyle = '#0d2a44'; c.font = 'bold 26px sans-serif'; c.fillText('ESTACIÓN PICO BOREAL', 18, 36); c.font = '16px sans-serif'; c.fillText('Pico Boreal 440 m  •  4 lifts  •  5 pistes  •  snowpark', 18, 60);
    TRAILS.forEach((T, i) => { c.fillStyle = DIFF[T.diff].c; c.fillRect(18, 84 + i * 40, 26, 26); c.fillStyle = '#0d2a44'; c.font = 'bold 18px sans-serif'; c.fillText(`${T.name}`, 54, 104 + i * 40); c.font = '15px sans-serif'; c.fillText(DIFF[T.diff].label, 300, 104 + i * 40); });
    const tt = new THREE.CanvasTexture(tm); tt.colorSpace = THREE.SRGBColorSpace;
    const board = mesh(new THREE.PlaneGeometry(6, 3.75), new THREE.MeshStandardMaterial({ map: tt, emissive: 0xffffff, emissiveMap: tt, emissiveIntensity: 0.3 }), bx, y + 3, bz + 6, scene, false); void board;
    vis(0.15, 3, 0.15, darkWood, bx - 2.8, y + 1.5, bz + 6); vis(0.15, 3, 0.15, darkWood, bx + 2.8, y + 1.5, bz + 6);
    // the groomer
    const gx = BO_BASE.x - 30, gz = BO_BASE.z + 40, gy = boHeight(gx, gz);
    const g = new THREE.Group(); g.position.set(gx, gy, gz); g.rotation.y = 0.6;
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 5), mat(0xd0281c, 0.5, 0.3)); body.position.y = 1.8; g.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 2), mat(0x1f2a33, 0.2, 0.4)); cab.position.set(0, 3.2, 0.6); g.add(cab);
    for (const s of [-1, 1]) { const tr = new THREE.Mesh(new THREE.BoxGeometry(1, 1.1, 5.6), mat(0x222222, 0.8)); tr.position.set(s * 1.8, 0.55, 0); g.add(tr); }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.2, 0.3), mat(0x888888, 0.5, 0.6)); blade.position.set(0, 0.8, 3.1); g.add(blade);
    const tiller = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.6, 1.4), mat(0x555555, 0.6, 0.5)); tiller.position.set(0, 0.5, -3.4); g.add(tiller);
    g.traverse((o) => { o.castShadow = true; o.userData.noBatch = true; }); scene.add(g);
    G.static.add({ minX: gx - 3, maxX: gx + 3, minZ: gz - 3.5, maxZ: gz + 3.5, minY: gy, maxY: gy + 4 });
  }

  // ------------------------------------------------------------ the summit: deck, restaurant, summit marker
  {
    const sx = BO_PEAK.x + 4, sz = BO_PEAK.z - 4, y = 440;
    const deckY = y + 0.05;   // the deck boards sit flush with the snow of the summit plateau
    solid(22, 0.6, 14, mat(0x8a6a48, 0.85), sx + 2, y - 0.55, sz - 14, false);
    for (const [x0, x1, z0, z1] of [[sx - 9, sx + 13, sz - 21, sz - 21], [sx - 9, sx - 9, sz - 21, sz - 7], [sx + 13, sx + 13, sz - 21, sz - 7]]) {
      const L = Math.hypot(x1 - x0, z1 - z0); vis(x0 === x1 ? 0.08 : L, 1.1, x0 === x1 ? L : 0.08, mat(0x9aa6b0, 0.4, 0.7), (x0 + x1) / 2, deckY + 0.55, (z0 + z1) / 2, false);
      G.static.add({ minX: Math.min(x0, x1) - 0.1, maxX: Math.max(x0, x1) + 0.1, minZ: Math.min(z0, z1) - 0.1, maxZ: Math.max(z0, z1) + 0.1, minY: deckY, maxY: deckY + 1.1 });
    }
    BO_SPOTS.deck = [sx + 2, sz - 15];
    // the telescope
    const tx = sx + 2, tz = sz - 19;
    vis(0.2, 1.1, 0.2, mat(0x333333, 0.5, 0.6), tx, deckY + 0.55, tz); const tb = vis(0.35, 0.35, 0.9, mat(0x2a6aa8, 0.4, 0.5), tx, deckY + 1.25, tz); tb.rotation.x = -0.3;
    BO_SPOTS.telescope = [tx, tz + 1.4];
    // the summit restaurant "Restaurante 440"
    const rx = sx - 20, rz = sz + 6, ry = boHeight(rx, rz) - 0.3;
    solid(16, 4, 12, [stone, stone, snowMat, snowMat, glassM, glassM], rx, ry, rz, true, [4, 3]);
    vis(17, 0.6, 13, snowMat, rx, ry + 4.3, rz, false);
    sign('RESTAURANTE 440', 'CUMBRE DEL PICO BOREAL', '#0d2a44', '#e6f2ff', rx, ry + 3.2, rz - 6.06, 6, Math.PI);
    BO_SPOTS.cafes.push({ name: 'Restaurante 440', kind: 'SUMMIT RESTAURANT', summit: true, x: rx, z: rz - 7.5, at: [rx, rz - 7.5] });
    mapRect('#6b6b6b', rx - 8, rz - 6, 16, 12);
    // the summit marker: a steel cross on a cairn
    const cx = BO_PEAK.x - 6, cz = BO_PEAK.z + 10, cy = boHeight(cx, cz);
    const cairn = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.6, 7), stone); cairn.position.set(cx, cy + 0.8, cz); scene.add(cairn);
    vis(0.25, 5, 0.25, mat(0xb8bec4, 0.3, 0.9), cx, cy + 3.5, cz); vis(2.2, 0.25, 0.25, mat(0xb8bec4, 0.3, 0.9), cx, cy + 4.8, cz);
    sign('PICO BOREAL', '440 m', '#ffffff', '#0d2a44', cx, cy + 2.2, cz + 0.2, 2.2);
    G.static.add({ minX: cx - 1.2, maxX: cx + 1.2, minZ: cz - 1.2, maxZ: cz + 1.2, minY: cy, maxY: cy + 5 });
  }

  // ------------------------------------------------------------ the Mirador Boreal lodge (end of the mountain road)
  {
    const mx = BO_MIRADOR.x + 6, mz = BO_MIRADOR.z - 10;
    const d = chalet(mx, mz, 18, 14, 2, '+z', 'MIRADOR BOREAL', 'LODGE • TERRACE • VIEWPOINT', '#20402a');
    BO_SPOTS.cafes.push({ name: 'Mirador Boreal', kind: 'LODGE', mirador: true, x: 0, z: 0, at: d });
    const y = boHeight(mx, mz + 16);
    vis(18, 0.4, 7, mat(0x8a6a48, 0.85), mx, y + 0.2, mz + 16, false);
    vis(18, 1, 0.08, mat(0x9aa6b0, 0.4, 0.7), mx, y + 0.9, mz + 19.5, false);
    G.static.add({ minX: mx - 9, maxX: mx + 9, minZ: mz + 19.4, maxZ: mz + 19.6, minY: y, maxY: y + 1.1 });
    BO_SPOTS.miradorDeck = [mx, mz + 17];
    for (let k = 0; k < 6; k++) parkedSpots.push([BO_MIRADOR.x - 22 + k * 7, BO_MIRADOR.z + 22, 0]);
  }

  // ------------------------------------------------------------ the lifts
  const steel = mat(0x8d969e, 0.4, 0.8), yellow = mat(0xf0c419, 0.5, 0.3);
  for (const L of LIFTS) {
    const ax = L.a[0], az = L.a[1], bx = L.b[0], bz = L.b[1];
    const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len, px = dz, pz = -dx;   // p: right of travel uphill
    const heading = Math.atan2(dx, dz);
    const gond = L.kind === 'gondola', HANG = gond ? 3.3 : 2.4, ST = gond ? 3.6 + 2.7 : 3.0, TW = gond ? 14 : 9, side = gond ? 3.2 : 2.6;
    const gA = boHeight(ax, az), gB = boHeight(bx, bz);
    // supports: stations at both ends, towers in between (more where the ground bulges up under the cable)
    const sup = [{ u: 0, y: gA + ST }];
    const nT = Math.max(1, Math.round(len / (gond ? 80 : 55)));
    for (let k = 1; k < nT; k++) { const u = len * k / nT; sup.push({ u, y: boHeight(ax + dx * u, az + dz * u) + TW, tower: true }); }
    sup.push({ u: len, y: gB + ST });
    const cableY = (u) => { for (let i = 0; i + 1 < sup.length; i++) if (u <= sup[i + 1].u) return lerp(sup[i].y, sup[i + 1].y, (u - sup[i].u) / (sup[i + 1].u - sup[i].u)); return sup[sup.length - 1].y; };
    for (let pass = 0; pass < 6; pass++) {
      let worst = null;
      for (let u = 6; u < len - 6; u += 4) { const g = boHeight(ax + dx * u, az + dz * u), clr = cableY(u) - HANG - 2.5 - (gond ? 2.7 : 0.6) - g; if (clr < 0 && (!worst || clr < worst.c)) worst = { u, c: clr }; }
      if (!worst) break;
      const near = sup.find((s) => s.tower && Math.abs(s.u - worst.u) < 18);
      if (near) near.y += -worst.c + 1; else { sup.push({ u: worst.u, y: boHeight(ax + dx * worst.u, az + dz * worst.u) + TW, tower: true }); sup.sort((a, b) => a.u - b.u); }
    }
    // towers
    for (const s of sup) {
      if (!s.tower) continue;
      const x = ax + dx * s.u, z = az + dz * s.u, g = boHeight(x, z), h = s.y - g + 0.4;
      vis(0.6, h, 0.6, steel, x, g + h / 2, z);
      const arm = vis(side * 2 + 1, 0.35, 0.35, steel, x, s.y + 0.2, z); arm.rotation.y = heading;
      G.static.add({ minX: x - 0.45, maxX: x + 0.45, minZ: z - 0.45, maxZ: z + 0.45, minY: g, maxY: s.y });
    }
    // cables: thin boxes along each side between supports
    const cm = mat(0x222222, 0.6, 0.6);
    for (const sd of [1, -1]) for (let i = 0; i + 1 < sup.length; i++) {
      const u0 = sup[i].u, u1 = sup[i + 1].u, y0 = sup[i].y, y1 = sup[i + 1].y, l = Math.hypot(u1 - u0, y1 - y0);
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, l), cm);
      c.position.set(ax + dx * (u0 + u1) / 2 + px * side * sd, (y0 + y1) / 2, az + dz * (u0 + u1) / 2 + pz * side * sd);
      c.rotation.order = 'YXZ'; c.rotation.y = heading; c.rotation.x = -Math.atan2(y1 - y0, u1 - u0);
      c.userData.noBatch = true; scene.add(c);
    }
    // stations: a roofed shed over the bullwheel at each end
    for (const [x, z, g, top] of [[ax, az, gA, false], [bx, bz, gB, true]]) {
      const w = side * 2 + 5, d = gond ? 14 : 9, hh = gond ? 7.5 : 5.5;
      const st = new THREE.Group(); st.position.set(x, g, z); st.rotation.y = heading;
      for (const s of [-1, 1]) for (const f of [-1, 1]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(0.4, hh, 0.4), steel); pl.position.set(s * (w / 2 - 0.3), hh / 2, f * (d / 2 - 0.3)); st.add(pl); }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 0.5, d + 1), mat(0x2d5a8c, 0.5, 0.3)); roof.position.y = hh; st.add(roof);
      const sr = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 0.35, d + 1.1), snowMat); sr.position.y = hh + 0.42; st.add(sr);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(side, 0.18, 6, 24), yellow); wheel.rotation.x = Math.PI / 2; wheel.position.set(0, ST - 0.2, top ? 2 : -2); st.add(wheel);
      const plat = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), mat(0x8a6a48, 0.85)); plat.position.y = 0.15; st.add(plat);
      st.traverse((o) => { o.castShadow = true; o.userData.noBatch = true; }); scene.add(st);
      for (const s of [-1, 1]) for (const f of [-1, 1]) { const [qx, qz] = [x + px * s * (w / 2 - 0.3) + dx * f * (d / 2 - 0.3), z + pz * s * (w / 2 - 0.3) + dz * f * (d / 2 - 0.3)]; G.static.add({ minX: qx - 0.3, maxX: qx + 0.3, minZ: qz - 0.3, maxZ: qz + 0.3, minY: g, maxY: g + hh }); }
      sign(L.name.toUpperCase(), top ? 'SUMMIT STATION' : L.kind === 'gondola' ? 'GONDOLA • TO THE SUMMIT' : 'CHAIRLIFT', '#0d2a44', '#ffffff', x - dx * (d / 2 + 0.3) * (top ? -1 : 1), g + hh - 1, z - dz * (d / 2 + 0.3) * (top ? -1 : 1), 5, heading + (top ? 0 : Math.PI));
      mapRect('#2d5a8c', x - 4, z - 4, 8, 8);
    }
    LIFT_RT.push({ L, ax, az, bx, bz, len, dx, dz, px, pz, heading, sup, cableY, HANG, side, gond, s0: R() * 100, carriers: [], waiting: [] });
  }
}

// ===================================================================== lift carriers (Rides you can sit in)
function chairModel() {
  const g = new THREE.Group();
  const m = (c, r = 0.6, mt = 0.3) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt });
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(0.08, 2.4, 0.08), m(0x555c63, 0.4, 0.8), 0, 1.25, -0.25);                 // hanger
  add(new THREE.BoxGeometry(2.6, 0.12, 0.6), m(0x1d3e66), 0, 0, 0);                                    // seat
  add(new THREE.BoxGeometry(2.6, 0.6, 0.1), m(0x1d3e66), 0, 0.35, -0.3);                               // back
  add(new THREE.BoxGeometry(2.6, 0.05, 0.05), m(0x9aa3ab, 0.4, 0.8), 0, 0.9, 0.35);                    // safety bar
  add(new THREE.BoxGeometry(2.7, 0.06, 0.06), m(0x555c63, 0.4, 0.8), 0, 2.4, -0.25);                   // grip bar
  g.traverse((o) => { o.userData.noBatch = true; });
  return { g, seatPos: [[-0.95, -0.82, 0.02], [-0.32, -0.82, 0.02], [0.32, -0.82, 0.02], [0.95, -0.82, 0.02]] };
}
function cabinModel(col) {
  const g = new THREE.Group();
  const m = (c, r = 0.5, mt = 0.3, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt, ...o });
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(2.2, 0.2, 2.2), m(col), 0, 0.1, 0);
  add(new THREE.BoxGeometry(2.2, 0.5, 2.2), m(col), 0, 2.35, 0);
  for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.1, 1.9, 2.2), m(0x9fc4dd, 0.05, 0.2, { transparent: true, opacity: 0.35 }), s * 1.05, 1.15, 0); add(new THREE.BoxGeometry(2.2, 1.9, 0.1), m(0x9fc4dd, 0.05, 0.2, { transparent: true, opacity: 0.35 }), 0, 1.15, s * 1.05); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.1, 1.9, 0.1), m(col), sx * 1.05, 1.15, sz * 1.05);
  add(new THREE.BoxGeometry(2.24, 0.2, 2.24), m(0xf6f9fc, 0.95, 0), 0, 2.7, 0);
  add(new THREE.BoxGeometry(0.1, 3.3, 0.1), m(0x555c63, 0.4, 0.8), 0, 4.25, 0);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(1.8, 0.4, 0.45), m(0x333333), 0, 0.5, s * 0.75);
  g.traverse((o) => { o.userData.noBatch = true; });
  return { g, seatPos: [[-0.45, -0.38, -0.72], [0.45, -0.38, -0.72], [-0.45, -0.38, 0.72], [0.45, -0.38, 0.72]] };
}
class Carrier extends Ride {
  constructor(lr, i) {
    const { g, seatPos } = lr.gond ? cabinModel([0xc0392b, 0x1f7a5c, 0x2c5c8a, 0xe0a020][i % 4]) : chairModel();
    super(lr.L.name, lr.gond ? 'gondola' : 'chair', g, seatPos, 0.01, 0);
    this.lift = lr; this.isCarrier = true; this.idx = i; this.quiet = true;   // no engine sound, no car radio
  }
  ridePrompt(I) {
    const lr = this.lift, up = this.s < lr.len;
    UI.prompt(`🚡 ${lr.L.name}  •  <b>Space</b> skip ahead to the ${up ? 'top' : 'bottom'}`);
    if (I.pressed('Space')) fade(() => { if (P().vehicle !== this) return; this.skipTo = up ? lr.len - 3 : 2 * lr.len - 3; });
  }
}
function carrierPose(lr, s) {
  const L2 = 2 * lr.len; s = ((s % L2) + L2) % L2;
  const up = s < lr.len, u = up ? s : L2 - s, sd = up ? 1 : -1;
  const x = lr.ax + lr.dx * u + lr.px * lr.side * sd, z = lr.az + lr.dz * u + lr.pz * lr.side * sd;
  const y = lr.cableY(u) - lr.HANG - (lr.gond ? 2.6 : 0);
  return [x, y, z, up ? lr.heading : lr.heading + Math.PI, up, u];
}

// ===================================================================== skis (a Ride the player stands on)
const SKI_MAT = { ski: [0xd62f2f, 0x1c64d6, 0x111111, 0xf0c419], board: [0x6c3d8c, 0x0f6f73, 0xe0592a] };
function skiMeshes(board, col) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.2 });
  if (board) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 1.5), m); b.position.y = 0.02; g.add(b); }
  else for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.03, 1.75), m); b.position.set(s * 0.13, 0.02, 0.1); g.add(b);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.03, 0.22), m); tip.position.set(s * 0.13, 0.07, 1.02); tip.rotation.x = -0.5; g.add(tip);
  }
  g.traverse((o) => { o.castShadow = true; o.userData.noBatch = true; });
  return g;
}
function poleMesh() {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.15, 5), new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.3, metalness: 0.8 }));
  p.position.set(0, -0.95, 0.08); p.rotation.x = 0.25; p.userData.noBatch = true;
  const basket = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 4, 10), new THREE.MeshStandardMaterial({ color: 0x111111 })); basket.rotation.x = Math.PI / 2; basket.position.y = -0.5; p.add(basket);
  return p;
}
class Skis extends Ride {
  constructor(board, col) {
    const g = new THREE.Group(); g.add(skiMeshes(board, col));
    super(board ? 'Snowboard' : 'Skis', board ? 'snowboard' : 'skis', g, [[0, 0.04, 0]], 0.01, 0);
    this.skis = true; this.quiet = true; this.board = board; this.vy = 0; this.air = false; this.lean = 0; this.crouch = 0; this.brake = 0; this.vh = new THREE.Vector2(); this.vertSpeed = 0;
  }
  speed() { return this.vh.length(); }
  fwdSpeed() { return this.vh.x * Math.sin(this.heading) + this.vh.y * Math.cos(this.heading); }
  ridePrompt(I) { skiPrompt(this, I); }
}

// ===================================================================== state
const S = { own: { skis: false, board: false }, rent: null, passUntil: -1, best: {}, done: {}, topSpeed: 0, runs: 0, jacket: null, color: 0, waxUntil: -1, lessons: 0 };
let skis = null, wearing = null, poles = [], hud = null, run = null, waitLift = null, carried = null, tipT = 0, crashT = 0, kOnAt = -1;
const hasGear = () => S.own.skis || S.own.board || (S.rent && S.rent.until > nowMin());
const gearKind = () => (S.rent && S.rent.until > nowMin() ? S.rent.kind : S.own.board && !S.own.skis ? 'board' : S.prefer === 'board' && S.own.board ? 'board' : 'skis');
const hasPass = () => S.passUntil > nowMin();

function putOnSkis(silent) {
  const p = P();
  if (p.vehicle || p.dead) return false;
  if (!hasGear()) { if (!silent) UI.notify('You need skis or a snowboard: rent them in Villa Nieve or buy your own at the Boreal Pro Shop.', 4500); return false; }
  const surf = boSurface(p.pos.x, p.pos.z);
  if (surf === 'water' || surf === 'road') { if (!silent) UI.notify('Find some snow first.'); return false; }
  const board = gearKind() === 'board';
  if (skis && (skis.board !== board)) { G.scene.remove(skis.root); skis = null; }
  if (!skis) skis = new Skis(board, (board ? SKI_MAT.board : SKI_MAT.ski)[S.color % (board ? 3 : 4)]);
  else G.scene.add(skis.root);
  skis.root.visible = true;
  skis.pos.copy(p.pos); skis.heading = p.heading; skis.vh.set(0, 0); skis.vy = 0; skis.air = false;
  skis.place(p.pos.x, p.pos.y, p.pos.z, p.heading);
  p.enterVehicle(skis, 0);
  p.root.scale.setScalar(1);
  if (!board) { poles = [poleMesh(), poleMesh()]; p.parts.ArmL.add(poles[0]); p.parts.ArmR.add(poles[1]); }
  wearing = board ? 'board' : 'skis';
  if (!silent) SFX.click && SFX.click();
  return true;
}
function takeOffSkis(quiet) {
  const p = P();
  if (!skis || p.vehicle !== skis) return;
  p.exitVehicle();
  for (const q of poles) q.parent && q.parent.remove(q);
  poles = [];
  skis.root.visible = false;
  G.scene.remove(skis.root);
  wearing = null; run = null;
  if (hud) hud.style.display = 'none';
  if (!quiet) SFX.click && SFX.click();
}
function crash(why, hurt) {
  const p = P(), sp = skis ? skis.speed() : 0;
  takeOffSkis(true);
  p.state = 'down'; p.timer = 1.8; p.vy = 0;
  if (hurt > 0) p.takeDamage(hurt, null, 'fall');
  G.shake = Math.max(G.shake || 0, 0.6);
  SFX.thud && SFX.thud(4);
  UI.notify(`💥 ${why}${sp > 12 ? ` at ${Math.round(sp * 3.6)} km/h` : ''}. <b>K</b> to put your ${S.rent && S.rent.kind === 'board' ? 'board' : 'skis'} back on.`, 3500);
  crashT = G.time;
}

// the physics: a point on the snow surface, gravity along the slope, grip across the skis, friction and drag
const _n = new THREE.Vector3();
function skiPhysics(v, dt) {
  const I = G.input;
  const x = v.pos.x, z = v.pos.z;
  const surf = boSurface(x, z);
  if (!boIn(x, z) || surf === 'water' || isWater(x, z, v.pos.y - 0.5)) { crash('Into the water', 0); return; }
  // the snow under the skis, averaged over their length (skis bridge the small terraces in the groomed slope)
  const hd = v.heading, sfx = Math.sin(hd), sfz = Math.cos(hd);
  const gAvg = (px, pz, ry) => (groundY(px, pz, ry) * 2 + groundY(px + sfx * 1.6, pz + sfz * 1.6, ry + 2) + groundY(px - sfx * 1.6, pz - sfz * 1.6, ry + 2) + groundY(px + sfx * 0.8, pz + sfz * 0.8, ry + 1) + groundY(px - sfx * 0.8, pz - sfz * 0.8, ry + 1)) / 6;
  const e = 1.6;
  const hx = (groundY(x + e, z, v.pos.y + 2) - groundY(x - e, z, v.pos.y + 2)) / (2 * e), hz = (groundY(x, z + e, v.pos.y + 2) - groundY(x, z - e, v.pos.y + 2)) / (2 * e);
  const sp = v.vh.length();
  const steer = (I.down('KeyD') || I.down('ArrowRight') ? 1 : 0) - (I.down('KeyA') || I.down('ArrowLeft') ? 1 : 0);
  const brake = I.down('KeyS'), tuck = I.down('KeyW');
  // turning: quicker when slow (step turns), still responsive at speed
  const rate = sp < 1.5 ? 2.2 : clamp(1.9 - sp / 45, 0.95, 1.9) * (v.air ? 0.35 : 1);
  v.heading -= steer * rate * dt;
  v.lean = lerp(v.lean, v.air ? 0 : -steer * clamp(sp / 14, 0.2, 1), Math.min(1, dt * 6));
  v.brake = lerp(v.brake, brake ? 1 : 0, Math.min(1, dt * 8));
  v.crouch = lerp(v.crouch, tuck ? 1 : brake ? 0.2 : 0.45, Math.min(1, dt * 5));
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  let vf = v.vh.x * fx + v.vh.y * fz, vl = v.vh.x * fz - v.vh.y * fx;   // along the skis, and across them (right)
  if (!v.air) {
    // gravity along the slope (for a surface y = h(x, z))
    const k = 18 / (1 + hx * hx + hz * hz), ax = -hx * k, az = -hz * k;
    const waxed = S.waxUntil > nowMin() ? 0.82 : 1;
    const mu = (surf === 'piste' ? 0.045 : surf === 'ice' ? 0.02 : surf === 'snow' ? 0.085 : 0.5) * waxed;
    vf += (ax * fx + az * fz) * dt;
    vl += (ax * fz - az * fx) * dt;
    // grip across the skis: carving (edges bite) or skidding (braking, ice)
    const grip = brake ? 3.2 : surf === 'ice' ? 1.6 : surf === 'road' || surf === 'pave' ? 8 : 7.5;
    vl *= Math.exp(-grip * dt);
    // friction, drag, snowplough, skating on the flat
    const drag = (tuck ? 0.0016 : 0.0032 + (brake ? 0.004 : 0)) * vf * Math.abs(vf);
    let dec = mu * 9.8 + (brake ? 5.5 + 0.12 * Math.abs(vf) : 0);
    if (surf === 'road' || surf === 'pave') dec += 4;
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), dec * dt) + drag * dt;
    if (tuck && Math.abs(vf) < 5 && (surf === 'piste' || surf === 'snow' || surf === 'ice')) vf += 2.4 * dt;   // skating / pushing with the poles
    if (I.down('KeyS') && Math.abs(vf) < 0.4) vf = 0;
    if (I.pressed('Space')) { v.vy = 4.6 + Math.min(sp, 20) * 0.04; v.air = true; v.jumped = true; }
  }
  // back to world velocity, capped
  v.vh.set(vf * fx + vl * fz, vf * fz - vl * fx);
  if (v.vh.length() > 34) v.vh.multiplyScalar(34 / v.vh.length());
  // move, collide with trees, walls, lift towers
  let nx = x + v.vh.x * dt, nz = z + v.vh.y * dt;
  const [cx, cz] = collideCircle(G.static, nx, nz, 0.4, v.pos.y + 0.2, 1.6);
  if (Math.hypot(cx - nx, cz - nz) > 0.01) {
    const hit = v.vh.length();
    if (hit > 9) { v.pos.x = cx; v.pos.z = cz; crash(pick(['Straight into a tree', 'You hit something solid', 'Wipe-out']), (hit - 8) * 2.2); return; }
    v.vh.multiplyScalar(0.35);
  }
  nx = cx; nz = cz;
  // vertical: follow the ground, or fly when it drops away faster than you fall
  const ng = Math.max(gAvg(nx, nz, v.pos.y + 0.4), groundY(nx, nz, v.pos.y + 0.4) - 0.25);
  if (v.air) {
    v.vy -= 18 * dt;
    let ny = v.pos.y + v.vy * dt;
    if (ny <= ng) {
      // landing: hard landings on the flat hurt, landings on a slope roll away
      // the speed straight into the snow (normal to the slope where you land): landing on a down-slope barely hurts
      const e2 = 0.8, lx = (groundY(nx + e2, nz, ng + 1) - groundY(nx - e2, nz, ng + 1)) / (2 * e2), lz = (groundY(nx, nz + e2, ng + 1) - groundY(nx, nz - e2, ng + 1)) / (2 * e2);
      const impact = -(v.vy - lx * v.vh.x - lz * v.vh.y) / Math.sqrt(1 + lx * lx + lz * lz);
      ny = ng; v.air = false;
      if (impact > 13) { v.pos.set(nx, ny, nz); crash('A heavy landing', (impact - 11) * 6); return; }
      if (v.airT > 0.6) { const t = v.airT; UI.notify(`🪂 ${t.toFixed(1)} s of air${v.spin ? `, ${v.spin}°` : ''}!`, 1800); S.bestAir = Math.max(S.bestAir || 0, t); }
      v.vy = lx * v.vh.x + lz * v.vh.y; v.airT = 0; v.spin = 0;   // carry on down the slope at its own rate
    } else v.airT = (v.airT || 0) + dt;
    v.pos.set(nx, ny, nz);
  } else {
    const follow = (ng - v.pos.y) / Math.max(dt, 1e-3);
    const prevVy = v.vy;
    if (follow < prevVy - 18 * dt - 4 && v.vh.length() > 9) {   // the ground falls away (a lip, the kicker's edge): take off
      v.air = true; v.airT = 0; v.vy = prevVy; v.pos.set(nx, v.pos.y + prevVy * dt, nz);
    } else { v.vy = clamp(follow, -40, 40); v.pos.set(nx, ng, nz); }
  }
  v.place(v.pos.x, v.pos.y, v.pos.z, v.heading);
  v.roll = v.lean * 0.35;
  v.root.rotation.set(0, v.heading, v.roll, 'YXZ');
  const kmh = v.vh.length() * 3.6;
  S.topSpeed = Math.max(S.topSpeed, kmh);
  // snow spray when carving hard or braking
  if (!v.air && (Math.abs(vl) > 2 || (brake && v.vh.length() > 5)) && G.fx && G.fx.puff) G.fx.puff(v.pos.x, v.pos.y + 0.1, v.pos.z);
}

function skiPrompt(v, I) {
  const p = P();
  const lift = nearLiftStation(p.pos.x, p.pos.z);
  const parts = [];
  if (lift && v.speed() < 4) parts.push(`<b>E</b> Board the ${lift.lr.L.name}${lift.down ? ' (down)' : ''}`);
  parts.push('<b>K</b> take off your ' + (v.board ? 'board' : 'skis'));
  UI.prompt(parts.join('&nbsp;&nbsp;&nbsp;'));
  if (I.pressed('KeyK') && G.time !== kOnAt) { takeOffSkis(); return; }
  if (lift && v.speed() < 4 && (I.pressed('KeyE') || I.pressed('KeyF'))) { queueForLift(lift.lr, lift.down, true); return; }
  if (I.pressed('KeyE') && !lift) takeOffSkis();
}

// ===================================================================== lifts at runtime
function nearLiftStation(x, z) {
  for (const lr of LIFT_RT) {
    if (Math.hypot(x - lr.ax, z - lr.az) < 9) return { lr, down: false };
    if (lr.gond && Math.hypot(x - lr.bx, z - lr.bz) < 10) return { lr, down: true };
  }
  return null;
}
function queueForLift(lr, down, onSkis) {
  if (!hasPass()) {
    if (G.money < 8) { UI.notify('A lift ride is $8 (or $45 for a day pass at the Taquilla). You can\'t afford it.'); return; }
    G.money -= 8; UI.notify('🎟️ Single ride: $8. A day pass at the Taquilla is better value.', 3000);
  }
  carried = onSkis ? wearing : null;
  if (onSkis) takeOffSkis(true);
  waitLift = { lr, down, t: G.time };
  UI.notify(`🚡 Waiting for the next ${lr.gond ? 'cabin' : 'chair'}…`, 1600);
}
function liftBoardWindow(lr, down) { return down ? [lr.len + 0.5, lr.len + 4.5] : [0.5, 4.5]; }
function updateLifts(dt, near) {
  for (const lr of LIFT_RT) {
    const L2 = 2 * lr.len;
    if (!lr.carriers.length) {
      const n = Math.floor(L2 / lr.L.gap);
      for (let i = 0; i < n; i++) { const c = new Carrier(lr, i); c.s = i * L2 / n; lr.carriers.push(c); }
    }
    lr.s0 = (lr.s0 + lr.L.speed * dt) % L2;
    if (!near) { for (const c of lr.carriers) c.root.visible = false; continue; }
    const n = lr.carriers.length;
    for (let i = 0; i < n; i++) {
      const c = lr.carriers[i];
      const prev = c.s;
      if (c.skipTo !== undefined) { const delta = ((c.skipTo - prev) % L2 + L2) % L2; lr.s0 = (lr.s0 + delta) % L2; for (const o of lr.carriers) o.s = (o.s + delta) % L2; c.skipTo = undefined; }
      c.s = (lr.s0 + i * L2 / n) % L2;
      const [x, y, z, h, up, u] = carrierPose(lr, c.s);
      c.root.visible = true;
      c.roll = Math.sin(G.time * 1.1 + i) * 0.03;
      c.v = lr.L.speed;
      c.place(x, y, z, h);
      // the player waiting at a station gets the next free carrier
      if (waitLift && waitLift.lr === lr && P().vehicle == null) {
        const [w0, w1] = liftBoardWindow(lr, waitLift.down);
        const seat = c.freeSeat(0);
        if (c.s >= w0 && c.s <= w1 && seat >= 0) { P().enterVehicle(c, seat); P().root.scale.setScalar(1); waitLift = null; }
      }
      // NPC skiers in the queue
      for (let k = lr.waiting.length - 1; k >= 0; k--) {
        const q = lr.waiting[k], seat = c.freeSeat(0);
        if (seat < 0 || c.s < 0.5 || c.s > 4.5) break;
        if (!q.dead && !q.vehicle && Math.hypot(q.pos.x - lr.ax, q.pos.z - lr.az) < 12) { q.enterVehicle(c, seat); q.root.scale.setScalar(1); lr.waiting.splice(k, 1); }
      }
      // unload at the far end
      const arriving = up ? u > lr.len - 3 : u < 3;
      if (arriving && (prev !== c.s)) {
        for (let si = 0; si < c.seats.length; si++) {
          const q = c.seats[si]; if (!q) continue;
          if (!up && !lr.gond) continue;   // chairs come back down empty
          q.exitVehicle();
          const ex = up ? [lr.bx + lr.dx * 6 + lr.px * (si - 1.5) * 1.2, lr.bz + lr.dz * 6 + lr.pz * (si - 1.5) * 1.2] : [lr.ax - lr.dx * 7 + lr.px * (si - 1.5), lr.az - lr.dz * 7 + lr.pz * (si - 1.5)];
          const [cx, cz] = collideCircle(G.static, ex[0], ex[1], 0.4, groundY(ex[0], ex[1], 500), 1.7);
          q.pos.set(cx, groundY(cx, cz, 500), cz); q.heading = up ? lr.heading : lr.heading + Math.PI; q.vy = 0;
          if (q === P()) {
            G.camYaw = q.heading;
            if (carried) { putOnSkis(true); carried = null; UI.notify(up ? `🏔️ ${lr.L.name}: top station${lr.gond ? ' — the summit of Pico Boreal, 440 m' : ''}. Pick a piste and go!` : '🚡 Back at the bottom.', 4000); }
            else UI.notify(up ? `🏔️ ${lr.L.name}: top station.${lr.gond ? ' The summit of Pico Boreal, 440 m. The viewing deck is just over there.' : ''}` : '🚡 Back at the bottom.', 4000);
          } else if (q.sk) npcAtTop(q, lr, up);
        }
      }
    }
  }
}

// ===================================================================== skiing NPCs
const skiers = [];
const TOPS = [];   // trails starting near each lift top / bottoms near each trail end
function pathPoint(P_, s) {
  if (s <= 0) return P_[0];
  for (let i = 1; i < P_.length; i++) if (P_[i].s >= s) { const a = P_[i - 1], b = P_[i], t = (s - a.s) / (b.s - a.s || 1); return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), y: lerp(a.y, b.y, t), dx: (b.x - a.x) / (b.s - a.s || 1), dz: (b.z - a.z) / (b.s - a.s || 1), g: (a.y - b.y) / (b.s - a.s || 1) }; }
  const e = P_[P_.length - 1]; return { ...e, dx: 0, dz: 1, g: 0 };
}
const SKILL_OK = { green: 0, blue: 0.35, red: 0.6, black: 0.8 };
function trailsFrom(x, z, skill) { const out = []; TRAILS.forEach((T, i) => { const a = TRAIL_PATHS[i][0]; if (Math.hypot(a.x - x, a.z - z) < 70 && skill >= SKILL_OK[T.diff]) out.push(i); }); return out; }
function liftsAt(x, z, skill) { return LIFT_RT.filter((lr) => Math.hypot(lr.ax - x, lr.az - z) < 90 && (skill > 0.3 || lr.L.key === 'conejo')); }
function npcAtTop(q, lr, up) {
  const opts = trailsFrom(up ? lr.bx : lr.ax, up ? lr.bz : lr.az, q.sk.skill);
  if (!opts.length) { const t = TRAILS.findIndex((T) => T.diff === 'green'); q.sk = { ...q.sk, mode: 'ski', trail: t, s: 0 }; q.pos.set(TRAIL_PATHS[t][0].x, 0, TRAIL_PATHS[t][0].z); return; }
  q.sk.mode = 'walkTo'; q.sk.trail = pick(opts); q.sk.s = 0;
}
function winterSkierLook() {
  const J = [0xd62f2f, 0x1c64d6, 0xf0c419, 0x2c7a4b, 0xe0592a, 0x6c3d8c, 0x111111, 0xffffff, 0x0f6f73, 0xff6fa8];
  return { ...randomLook('ped'), top: 'jacket', bottom: 'pants', skin: pick([0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac]), shirt: pick(J), pants: pick([0x111111, 0x1d2b3a, 0x2b2b2b, 0x3a2a1a, 0xf2f2f2]), hair: pick([0x1a1a1a, 0x4a2e15, 0xc9a050]), shoes: 0x111111, hat: 'beanie', hatC: pick(J), glasses: Math.random() < 0.6 ? 'shades' : null };
}
function makeSkier(i) {
  const t = i % TRAILS.length, P_ = TRAIL_PATHS[t];
  const s0 = Math.random() * P_[P_.length - 1].s, pp = pathPoint(P_, s0);
  const q = new Person('ped', pp.x, pp.z);
  q.noRecycle = true; q.name = pick(['Inés', 'Bruno', 'Lucía', 'Mateo', 'Sofía', 'Hugo', 'Elena', 'Pablo', 'Marta', 'Diego', 'Nora', 'Iker', 'Freya', 'Lars', 'Yuki']) + ' ' + pick(['Ruiz', 'Lind', 'Moreno', 'Haugen', 'Vidal', 'Sato', 'Novak', 'Alonso']);
  recolor(q, winterSkierLook());
  const board = Math.random() < 0.25;
  const skill = TRAILS[t].diff === 'black' ? 0.85 + Math.random() * 0.15 : Math.random();
  q.sk = { mode: 'ski', trail: t, s: s0, skill: Math.max(skill, SKILL_OK[TRAILS[t].diff]), board, ph: Math.random() * 6, v: 6, lean: 0 };
  q.skiing = true; q.skiState = { lean: 0, crouch: 0.4, board, brake: 0 };
  q.skiMesh = skiMeshes(board, (board ? SKI_MAT.board : SKI_MAT.ski)[i % (board ? 3 : 4)]);
  if (board) q.skiMesh.rotation.y = Math.PI / 2;
  q.root.add(q.skiMesh);
  q.task = skierTask;
  q.boreal = true;
  skiers.push(q);
  return q;
}
function skierTask(q, dt) {
  const k = q.sk;
  if (q.root.children.indexOf(q.skiMesh) < 0) q.root.add(q.skiMesh);   // (recolor() swaps the root)
  if (k.mode === 'ski') {
    const P_ = TRAIL_PATHS[k.trail], T = TRAILS[k.trail], end = P_[P_.length - 1].s;
    const pp = pathPoint(P_, k.s);
    const vt = clamp(4 + pp.g * 24 * (0.5 + k.skill), 4, 6 + 12 * k.skill);
    k.v = lerp(k.v, vt, Math.min(1, dt * 0.8));
    k.s += k.v * dt;
    const amp = (T.w / 2 - 3) * (0.35 + 0.5 * k.skill), w = 0.045 + 0.02 * (1 - k.skill);
    const off = Math.sin(k.s * w + k.ph) * amp, dOff = Math.cos(k.s * w + k.ph) * amp * w;
    const nx = -pp.dz, nz = pp.dx;
    const x = pp.x + nx * off, z = pp.z + nz * off;
    q.pos.x = x; q.pos.z = z;
    q.heading = Math.atan2(pp.dx + nx * dOff, pp.dz + nz * dOff);
    q.speed = 0;
    q.skiState.lean = lerp(q.skiState.lean, clamp(-Math.sin(k.s * w + k.ph) * 1.2, -1, 1), Math.min(1, dt * 4));
    q.skiState.crouch = clamp(0.3 + pp.g * 0.8, 0.3, 0.9);
    q.skiState.brake = 0;
    if (k.s >= end - 1) {
      const lifts = liftsAt(P_[P_.length - 1].x, P_[P_.length - 1].z, k.skill);
      const lr = lifts.length ? pick(lifts) : LIFT_RT[0];
      k.mode = 'toLift'; k.lift = lr;
    }
  } else if (k.mode === 'toLift') {
    const lr = k.lift, d = q.goTo(lr.ax - lr.dx * 3, lr.az - lr.dz * 3, 2.2, dt, 4);
    q.skiState.crouch = 0.2; q.skiState.lean = 0;
    if (d < 1.5) { k.mode = 'queue'; if (lr.waiting.indexOf(q) < 0) lr.waiting.unshift(q); }
  } else if (k.mode === 'queue') {
    q.speed = 0; q.face(k.lift.bx, k.lift.bz, dt, 3);
    if (k.lift.waiting.indexOf(q) < 0) k.lift.waiting.unshift(q);
  } else if (k.mode === 'walkTo') {
    const a = TRAIL_PATHS[k.trail][0], d = q.goTo(a.x, a.z, 2.5, dt, 4);
    q.skiState.crouch = 0.2; q.skiState.lean = 0;
    if (d < 2) { k.mode = 'ski'; k.s = 0; k.v = 3; }
  }
}

// ===================================================================== timed runs
function updateRun(v) {
  const x = v.pos.x, z = v.pos.z;
  if (!run) {
    TRAILS.forEach((T, i) => {
      const a = TRAIL_PATHS[i][0];
      if (!run && Math.hypot(a.x - x, a.z - z) < 12 && v.speed() > 2) { run = { i, t0: G.time, last: G.time }; UI.notify(`⏱️ <b>${T.name}</b> (${DIFF[T.diff].label}) — run started. Get to the bottom!`, 2500); }
    });
    return;
  }
  const T = TRAILS[run.i], P_ = TRAIL_PATHS[run.i], e = P_[P_.length - 1];
  let dmin = 1e9; for (let k = 0; k < P_.length; k += 3) dmin = Math.min(dmin, Math.hypot(P_[k].x - x, P_[k].z - z));
  if (dmin > 70) { UI.notify(`⏱️ Off the piste: ${T.name} run cancelled.`, 2000); run = null; return; }
  if (Math.hypot(e.x - x, e.z - z) < 16) {
    const t = G.time - run.t0, prev = S.best[T.name];
    S.runs++;
    let msg = `🏁 <b>${T.name}</b>: ${fmtT(t)}`;
    if (!prev || t < prev) { S.best[T.name] = t; if (prev) msg += ' — <b>personal best!</b>'; }
    if (!S.done[T.name]) { S.done[T.name] = true; const pay = { green: 100, blue: 200, red: 350, black: 600 }[T.diff]; G.money += pay; msg += `<br>First descent of the ${T.name}: <b>+${money(pay)}</b>`; SFX.cash && SFX.cash(); if (Object.keys(S.done).length === TRAILS.length) { G.money += 2000; msg += '<br>🏆 Every piste on Pico Boreal skied: <b>+$2,000</b>'; } }
    UI.notify(msg, 6000);
    run = null;
  }
}
const fmtT = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function updateHud(v) {
  if (!hud) { hud = document.createElement('div'); hud.style.cssText = 'position:fixed;top:92px;left:50%;transform:translateX(-50%);color:#fff;font:700 15px system-ui,Segoe UI,Arial;text-shadow:0 2px 4px #000;z-index:6;pointer-events:none;text-align:center;background:rgba(10,30,50,0.35);padding:4px 12px;border-radius:8px'; document.body.appendChild(hud); }
  hud.style.display = 'block';
  const T = boTrailAt(v.pos.x, v.pos.z);
  hud.innerHTML = `${v.board ? '🏂' : '⛷️'} ${Math.round(v.speed() * 3.6)} km/h&nbsp;&nbsp;•&nbsp;&nbsp;${Math.round(v.pos.y)} m${T ? `&nbsp;&nbsp;•&nbsp;&nbsp;<span style="color:${T.diff === 'black' ? '#ddd' : DIFF[T.diff].c}">●</span> ${T.name}` : ''}${run ? `&nbsp;&nbsp;•&nbsp;&nbsp;⏱️ ${fmtT(G.time - run.t0)}` : ''}<div style="font-weight:400;font-size:12px;opacity:.85">A/D steer • S brake • W tuck / push • Space jump</div>`;
}

// ===================================================================== menus
function rentalMenu() {
  const items = () => {
    const r = S.rent && S.rent.until > nowMin();
    return [
      { name: 'Rent skis + poles for the day', note: r ? `you have ${S.rent.kind === 'board' ? 'a board' : 'skis'} until ${clockAt(S.rent.until)}` : 'helmet included', price: r ? 0 : 35, kind: 'custom', disabled: r ? 'You already have rental gear.' : null, buy: () => { S.rent = { kind: 'skis', until: nowMin() + 1440 }; UI.notify('⛷️ Skis rented for the day. Walk onto the snow and press <b>K</b> to put them on.', 5000); return true; } },
      { name: 'Rent a snowboard for the day', note: 'boots included', price: r ? 0 : 40, kind: 'custom', disabled: r ? 'You already have rental gear.' : null, buy: () => { S.rent = { kind: 'board', until: nowMin() + 1440 }; UI.notify('🏂 Snowboard rented for the day. Press <b>K</b> on the snow to strap in.', 5000); return true; } },
      { name: 'Return the rental gear', price: 0, kind: 'custom', disabled: r ? null : 'Nothing rented.', buy: () => { if (wearing) takeOffSkis(true); S.rent = null; UI.notify('Gear returned. Thanks!'); return true; } },
      { name: 'Ski wax service (glides better today)', price: 12, kind: 'custom', buy: () => { S.waxUntil = nowMin() + 1440; UI.notify('🧴 Freshly waxed: a little faster on every piste today.'); return true; } },
    ];
  };
  menu('ALQUILER DE ESQUÍS', 'VILLA NIEVE  •  SKI & SNOWBOARD RENTAL', items, BO_SPOTS.rental, { greet: [] });
}
function gearMenu() {
  const J = [['Red race jacket', 0xd62f2f], ['Glacier blue jacket', 0x1c64d6], ['Black shell jacket', 0x111111], ['Sunburst yellow jacket', 0xf0c419]];
  const items = () => [
    { name: 'Your own skis + poles', note: S.own.skis ? 'owned' : 'yours to keep, no rental needed', price: S.own.skis ? 0 : 480, kind: 'custom', disabled: S.own.skis ? 'You own a pair.' : null, buy: () => { S.own.skis = true; S.prefer = 'skis'; UI.notify('⛷️ Your own skis! Press <b>K</b> on any snow to put them on.', 5000); return true; } },
    { name: 'Your own snowboard', note: S.own.board ? 'owned' : 'freestyle board', price: S.own.board ? 0 : 520, kind: 'custom', disabled: S.own.board ? 'You own one.' : null, buy: () => { S.own.board = true; S.prefer = 'board'; UI.notify('🏂 Your own snowboard. Press <b>K</b> on the snow to strap in.', 5000); return true; } },
    ...(S.own.skis && S.own.board ? [{ name: `Use ${S.prefer === 'board' ? 'skis' : 'the snowboard'} from now on`, price: 0, kind: 'custom', buy: () => { S.prefer = S.prefer === 'board' ? 'skis' : 'board'; if (wearing) takeOffSkis(true); UI.notify(`Switched to ${S.prefer === 'board' ? 'the snowboard' : 'skis'}.`); return true; } }] : []),
    { name: 'New colour for your skis / board', price: 60, kind: 'custom', buy: () => { S.color++; if (skis) { G.scene.remove(skis.root); if (wearing) takeOffSkis(true); skis = null; } UI.notify('🎨 Fresh paint.'); return true; } },
    ...J.map(([n, c]) => ({ name: `${n} + beanie (new outfit)`, price: 160, kind: 'custom', buy: () => { S.jacket = c; wearJacket(); UI.notify('🧥 Warm and very visible on the slopes.'); return true; } })),
    { name: 'Goggles', price: 45, kind: 'custom', buy: () => { const p = P(); recolor(p, { ...p.look, glasses: 'aviator' }); UI.notify('🥽 No more squinting into the glare.'); return true; } },
  ];
  menu('BOREAL PRO SHOP', 'SKIS  •  SNOWBOARDS  •  CLOTHING', items, BO_SPOTS.gear, { greet: [] });
}
function wearJacket() { const p = P(); if (!S.jacket || !p) return; recolor(p, { ...p.look, top: 'jacket', shirt: S.jacket, hat: 'beanie', hatC: S.jacket === 0x111111 ? 0xd62f2f : 0x111111 }); }
const clockAt = (m) => { const mm = ((Math.floor(m) % 1440) + 1440) % 1440; return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`; };
function ticketMenu() {
  const items = () => [
    { name: 'Day pass (forfait): every lift, 24 h', note: hasPass() ? `valid until ${clockAt(S.passUntil)}` : 'or $8 a ride', price: hasPass() ? 0 : 45, kind: 'custom', disabled: hasPass() ? 'Your pass is still valid.' : null, buy: () => { S.passUntil = nowMin() + 1440; UI.notify('🎟️ Day pass: every lift on Pico Boreal for 24 hours.', 4000); return true; } },
    { name: 'Trail map and your times', price: 0, kind: 'custom', buy: () => { UI.notify(TRAILS.map((T) => `<span style="color:${DIFF[T.diff].c === '#111111' ? '#ccc' : DIFF[T.diff].c}">●</span> <b>${T.name}</b> (${DIFF[T.diff].label})${S.best[T.name] ? ` — best ${fmtT(S.best[T.name])}` : S.done[T.name] ? ' ✓' : ''}`).join('<br>') + `<br>Top speed ${Math.round(S.topSpeed)} km/h • ${S.runs} runs`, 9000); return false; } },
    { name: 'Snow report', price: 0, kind: 'custom', buy: () => { UI.notify(`❄️ ${G.boSnow ? G.boSnow.report() : 'Fresh snow on all pistes.'} All 4 lifts open, all 5 pistes groomed. Snowpark open on the Pista Abetos.`, 6000); return false; } },
  ];
  menu('TAQUILLA • ESTACIÓN PICO BOREAL', 'LIFT PASSES  •  4 LIFTS  •  5 PISTES', items, BO_SPOTS.ticket, { greet: [] });
}
function schoolMenu() {
  menu('ESCUELA DE ESQUÍ', 'LESSONS FOR EVERY LEVEL', [
    { name: 'Beginner lesson (1 h on the Pista Conejo)', price: 60, kind: 'custom', buy: () => { S.lessons++; UI.notify('🎿 "Weight on the downhill ski, look where you want to go. <b>S</b> makes a pizza (snowplough) to slow down, <b>A/D</b> to turn, <b>W</b> to push on the flat."', 9000); return true; } },
    { name: 'Freestyle lesson (the snowpark)', price: 90, kind: 'custom', buy: () => { UI.notify('🏂 "Hit the kickers on the Pista Abetos with some speed and keep your skis straight. <b>Space</b> pops an ollie on the flat; any lip at speed sends you flying."', 9000); return true; } },
  ], BO_SPOTS.school, { greet: [] });
}

// ===================================================================== init / update
export function initBorealSki() {
  for (const lr of LIFT_RT) {
    kiosk(lr.ax - lr.dx * 4, lr.az - lr.dz * 4, '', () => queueForLift(lr, false, false), 6, () => !P().vehicle && !waitLift);
    G.kiosks[G.kiosks.length - 1].label = `🚡 Board the ${lr.L.name} (${hasPass() ? 'day pass' : '$8'})`;
    Object.defineProperty(G.kiosks[G.kiosks.length - 1], 'label', { get: () => `🚡 Board the ${lr.L.name} (${hasPass() ? 'day pass' : '$8'})` });
    if (lr.gond) { const k = kiosk(lr.bx + lr.dx * 2, lr.bz + lr.dz * 2, '', () => queueForLift(lr, true, false), 7, () => !P().vehicle && !waitLift); Object.defineProperty(k, 'label', { get: () => `🚡 Ride the gondola back down to Villa Nieve (${hasPass() ? 'day pass' : '$8'})` }); }
  }
  if (BO_SPOTS.rental) kiosk(BO_SPOTS.rental[0], BO_SPOTS.rental[1], 'Alquiler de Esquís: rent skis or a snowboard', rentalMenu, 3.2);
  if (BO_SPOTS.gear) kiosk(BO_SPOTS.gear[0], BO_SPOTS.gear[1], 'Boreal Pro Shop', gearMenu, 3.2);
  if (BO_SPOTS.ticket) kiosk(BO_SPOTS.ticket[0], BO_SPOTS.ticket[1], 'Taquilla: lift passes', ticketMenu, 3);
  if (BO_SPOTS.school) kiosk(BO_SPOTS.school[0], BO_SPOTS.school[1], 'Escuela de Esquí', schoolMenu, 3);
  if (BO_SPOTS.telescope) kiosk(BO_SPOTS.telescope[0], BO_SPOTS.telescope[1], 'Look through the telescope ($1)', () => { if (G.money < 1) return; G.money -= 1; UI.notify(pick(['🔭 Far to the south, the whole archipelago: the towers of Gran Solana, the Ciniza volcano, the hotels of Costa Esmeralda.', '🔭 Puerto Aurora below: the wheel turning over the bay, the cranes loading the Boreal Star.', '🔭 A skier wipes out spectacularly on the Pista Glaciar. Everyone is fine. Mostly.', '🔭 The ferry ploughing south toward Coral Beach, a white wake behind it.']), 6000); }, 2.4);
  for (let i = 0; i < 30; i++) makeSkier(i);
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'borealSki', get: () => JSON.parse(JSON.stringify(S)), set: (v) => { if (v) { Object.assign(S, v); S.own = { skis: false, board: false, ...(v.own || {}) }; S.best = v.best || {}; S.done = v.done || {}; setTimeout(wearJacket, 0); } } });
  G.boSki = { S, LIFT_RT, skiers, putOnSkis, takeOffSkis, get skis() { return skis; }, get run() { return run; }, queueForLift, nearLiftStation, get waitLift() { return waitLift; }, physics: skiPhysics };
}
export function updateBorealSki(dt) {
  const p = P(); if (!p) return;
  const pp = p.vehicle ? p.vehicle.pos : p.pos;
  const near = pp.x > BO.minX - 700 && pp.x < BO.maxX + 700 && pp.z > BO.minZ - 700 && pp.z < BO.maxZ + 900;
  updateLifts(dt, near);
  // skis
  if (skis && p.vehicle === skis) {
    if (!G.uiOpen) skiPhysics(skis, dt);
    if (skis && p.vehicle === skis) { updateHud(skis); updateRun(skis); }
  } else if (hud && hud.style.display !== 'none') hud.style.display = 'none';
  // K on the snow puts them on (once you have some gear); a tip the first time you walk onto the slopes
  if (!p.vehicle && !G.uiOpen && !p.dead && near && boIn(p.pos.x, p.pos.z)) {
    const surf = boSurface(p.pos.x, p.pos.z);
    if (G.input.pressed('KeyK') && G.time - crashT > 1.5 && p.state !== 'down' && putOnSkis()) kOnAt = G.time;   // (the ski prompt must not read this same K press as 'take them off')
    if ((surf === 'piste') && G.time > tipT) { tipT = G.time + 600; UI.notify(hasGear() ? `⛷️ Press <b>K</b> to put on your ${gearKind() === 'board' ? 'snowboard' : 'skis'}.` : '⛷️ The pistes! Rent skis or a board at the Alquiler in Villa Nieve, then press <b>K</b> on the snow.', 5000); }
  }
  // waiting at a lift: give up if you walk away
  if (waitLift && !p.vehicle) {
    const lr = waitLift.lr, sx = waitLift.down ? lr.bx : lr.ax, sz = waitLift.down ? lr.bz : lr.az;
    if (Math.hypot(p.pos.x - sx, p.pos.z - sz) > 16) { waitLift = null; if (carried) carried = null; }
    else UI.prompt(`🚡 Waiting for the next ${lr.gond ? 'cabin' : 'chair'}…`);
  }
  for (const q of skiers) if (q.vehicle && q.skiMesh && q.skiMesh.parent !== q.root) q.root.add(q.skiMesh);
}
export { rand };
