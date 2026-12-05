// Parque Natural Cerro Esmeralda: the mountain wilderness of Isla Esmeralda (meshes + runtime in one file)
//  - four waymarked hiking trails up Cerro Esmeralda, each from a trailhead with a board:
//      Sendero de la Cascada (north coast road, past Cascada Escondida), Sendero del Valle (hill road, east),
//      Sendero del Ermitaño (south road, through the campsite and past the hermit's cabin),
//      Sendero de los Murciélagos (Puerto Pescador, past the bat cave)
//  - Campamento La Ceiba: tents, a campfire and the ranger station (rest in a tent, trail passport, bird log)
//  - miradores (Valle, Poniente) and a summit cairn; the Cueva de los Murciélagos (a discovery)
//  - wildlife: wild boars that charge hikers, deer, macaws, parrots, toucans, hummingbirds and the cave's bats
//  - activities: stamp the trail passport at every waymark post, the summit challenge (on foot, against par),
//    and the bird log (walk up to each species)
// The existing Cascada Escondida and Cabaña del Ermitaño (esmeraldawest.js) are on the trails, not rebuilt.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, rand, seeded } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { menu } from './island.js';
import { setClock } from './weather.js';
import { Animal } from './wildlife.js';
import { esHeight } from './esmeralda.js';
import { SUMMIT, CAMP, BAT_CAVE, TRAILS, MIRADORES } from './esmeraldawilddata.js';

const gh = (x, z) => Math.max(-0.6, esHeight(x, z));
const money = (n) => '$' + Math.round(n).toLocaleString();
const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const fmtT = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// bird species of the park: zone centre, colour and size
const SPECIES = [
  { id: 'guacamaya', name: 'Guacamaya roja (scarlet macaw)', color: 0xd62a1e, scale: 0.55, n: 4, zone: { x: -1120, z: -300, r: 40 } },
  { id: 'loro', name: 'Loro verde (green parrot)', color: 0x1fa84a, scale: 0.45, n: 5, zone: { x: -1285, z: -470, r: 45 } },
  { id: 'tucan', name: 'Tucán (toucan)', color: 0x1a1a1a, legs: 0xf2a81a, scale: 0.5, n: 3, zone: { x: -1090, z: -380, r: 40 } },
  { id: 'colibri', name: 'Colibrí esmeralda (hummingbird)', color: 0x1fc79a, scale: 0.22, n: 4, zone: { x: -1124, z: -306, r: 18 } },
  { id: 'murcielago', name: 'Murciélago frutero (fruit bat)', color: 0x2b2328, legs: 0x2b2328, scale: 0.32, n: 6, zone: { x: BAT_CAVE.x - 8, z: BAT_CAVE.z - 6, r: 22 } },
];
// distance from (x, z) to the nearest trail centreline
function trailDist(x, z) {
  let best = 1e9;
  for (const t of TRAILS) for (let i = 0; i + 1 < t.pts.length; i++) {
    const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], vx = bx - ax, vz = bz - az;
    const k = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    best = Math.min(best, Math.hypot(x - ax - vx * k, z - az - vz * k));
  }
  return best;
}

// ------------------------------------------------------------------ meshes
const parts = new Map();   // material -> [geometry] (merged at the end: the whole park is a few draw calls)
function put(geo, mat, x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.applyMatrix4(m);
  (parts.get(mat) || parts.set(mat, []).get(mat)).push(g);
}
const col = (x0, x1, z0, z1, y0, y1, extra = {}) => G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y0, maxY: y1, wild: true, ...extra });
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 8), ROCK = new THREE.DodecahedronGeometry(1, 0), CONE4 = new THREE.ConeGeometry(1, 1, 4);
const box = (mat, x, y, z, w, h, d, ry = 0) => put(BOX, mat, x, y, z, ry, 0, 0, w, h, d);
function signTexture(lines, bg, fg) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 288;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 288);
  x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(10, 10, 492, 268);
  x.fillStyle = fg; x.textAlign = 'center';
  lines.forEach(([t, size], i) => { x.font = `700 ${size}px Segoe UI, Arial`; x.fillText(t, 256, 70 + i * 62); });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
const signs = [];
function sign(lines, x, z, face, bg = '#3d2b1a', fg = '#f2e6c8') {
  const y = gh(x, z);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.35), new THREE.MeshStandardMaterial({ map: signTexture(lines, bg, fg), roughness: 0.9, side: THREE.DoubleSide }));
  m.position.set(x, y + 1.9, z); m.rotation.y = face; G.scene.add(m); signs.push(m);
  return y;
}

let ember = null, built = false;
function buildWild() {
  if (built) return; built = true;
  const R = seeded(7117);
  const mat = (c, r = 0.9, mt = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt });
  const dirt = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const wood = mat(0x7a5a3a), dark = mat(0x4e3826), plank = mat(0xa07c55), stone = mat(0x8d877c, 0.95), rock = mat(0x5f5c55, 0.95), canvas = [mat(0x2f6b3a), mat(0xc76a2a), mat(0x2b5d8a)], ash = mat(0x2a2522);
  const band = Object.fromEntries(TRAILS.map((t) => [t.id, mat(t.hex, 0.6)]));
  // trails: a dirt ribbon draped on the ground, 1.8 m wide
  for (const t of TRAILS) {
    const pos = [], pts = [];
    for (let i = 0; i + 1 < t.pts.length; i++) {
      const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 1.5));
      for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
    }
    pts.push(t.pts[t.pts.length - 1]);
    const side = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l * 0.9, nz = dx / l * 0.9;
      return [[p[0] + nx, gh(p[0] + nx, p[1] + nz) + 0.07, p[1] + nz], [p[0] - nx, gh(p[0] - nx, p[1] - nz) + 0.07, p[1] - nz]];
    });
    for (let i = 0; i + 1 < side.length; i++) {
      const [l0, r0] = side[i], [l1, r1] = side[i + 1];
      pos.push(...l0, ...l1, ...r0, ...r0, ...l1, ...r1);   // counter-clockwise seen from above
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    // keep each triangle facing up
    const nm = g.attributes.normal; for (let i = 0; i < nm.count; i++) if (nm.getY(i) < 0) nm.setXYZ(i, -nm.getX(i), -nm.getY(i), -nm.getZ(i));
    const o = new THREE.Mesh(g, dirt); o.receiveShadow = true; G.scene.add(o);
    // stone steps where the path is steep (the rim of the summit plateau)
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], ya = gh(ax, az), yb = gh(bx, bz);
      if (Math.abs(yb - ya) < 0.9) continue;
      const ry = Math.atan2(bx - ax, bz - az), n = Math.ceil(Math.abs(yb - ya) / 0.45);
      for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f; box(stone, x, gh(x, z) + 0.02, z, 1.7, 0.22, 1.5 / n + 0.15, ry); }
    }
    // waymark posts every ~32 m (a wooden post with the trail's colour band), stamp posts are taller with a box
    let acc = 16;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; acc += Math.hypot(bx - ax, bz - az);
      if (acc < 32) continue; acc = 0;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, x = ax - dz / l * 1.5, z = az + dx / l * 1.5, y = gh(x, z);
      put(CYL, wood, x, y + 0.6, z, 0, 0, 0, 0.16, 1.2, 0.16); put(CYL, band[t.id], x, y + 1.12, z, 0, 0, 0, 0.17, 0.16, 0.17);
    }
    t.posts = t.stamps.map(([pi, name]) => {
      const [px, pz] = t.pts[pi], [qx, qz] = t.pts[Math.min(t.pts.length - 1, pi + 1)], l = Math.hypot(qx - px, qz - pz) || 1;
      const x = px + (qz - pz) / l * 2.2, z = pz - (qx - px) / l * 2.2, y = gh(x, z);
      put(CYL, dark, x, y + 0.75, z, 0, 0, 0, 0.22, 1.5, 0.22); box(band[t.id], x, y + 1.45, z, 0.5, 0.36, 0.36);
      col(x - 0.15, x + 0.15, z - 0.15, z + 0.15, y, y + 1.6, { prop: true });
      return { x, z, name };
    });
    // trailhead board
    const [hx, hz] = t.pts[0], [nx, nz] = t.pts[1], ang = Math.atan2(hx - nx, hz - nz), bx = hx + Math.cos(ang) * 3.2, bz = hz - Math.sin(ang) * 3.2;
    let len = 0; for (let i = 0; i + 1 < t.pts.length; i++) len += Math.hypot(t.pts[i + 1][0] - t.pts[i][0], t.pts[i + 1][1] - t.pts[i][1]);
    const by = sign([['PARQUE NATURAL CERRO ESMERALDA', 26], [t.name.toUpperCase(), 34], [`Cumbre ${Math.round(len)} m  •  par ${fmtT(t.par)}`, 28], ['Sellos ' + t.stamps.length + ' + cumbre', 26]], bx, bz, ang, '#2d4a2a');
    for (const s of [-1.1, 1.1]) put(CYL, dark, bx + Math.cos(ang) * s, by + 1.2, bz - Math.sin(ang) * s, 0, 0, 0, 0.14, 2.4, 0.14);
    box(band[t.id], bx, by + 2.7, bz, 2.6, 0.18, 0.2, ang);
    col(bx - 1.3, bx + 1.3, bz - 1.3, bz + 1.3, by, by + 2.8, { prop: true, noRay: true });
    t.head = { x: bx, z: bz };
    t.len = len;
  }
  // summit cairn: a stone pile with a bronze plaque
  {
    const { x, z } = SUMMIT, y = gh(x, z);
    for (let k = 0; k < 7; k++) { const s = 1.3 - k * 0.15; put(ROCK, stone, x + (R() - 0.5) * 0.4, y + 0.4 + k * 0.42, z + (R() - 0.5) * 0.4, R() * 6, R(), R(), s, 0.5, s); }
    box(mat(0x9a7a32, 0.4, 0.8), x + 1.2, y + 0.9, z, 0.05, 0.5, 0.7);
    col(x - 1.1, x + 1.1, z - 1.1, z + 1.1, y, y + 3.2);
    sign([['CERRO ESMERALDA', 40], [`${Math.round(y)} m s.n.m.`, 34], ['Parque Natural', 28]], x + 0.2, z + 3.4, 0, '#2d4a2a');
  }
  // miradores: a stone terrace with a timber rail and a coin telescope
  for (const m of MIRADORES) {
    const y = gh(m.x, m.z), f = m.face, fx = Math.sin(f), fz = Math.cos(f), rx = Math.cos(f), rz = -Math.sin(f);
    const lo = Math.min(gh(m.x + fx * 3, m.z + fz * 3), gh(m.x - fx * 3, m.z - fz * 3));
    box(stone, m.x, (y + lo) / 2 - 0.2, m.z, 6, y - lo + 0.8, 6, f);
    for (let s = -2.6; s <= 2.6; s += 1.3) put(CYL, wood, m.x + fx * 2.8 + rx * s, y + 0.75, m.z + fz * 2.8 + rz * s, 0, 0, 0, 0.12, 1.1, 0.12);
    box(wood, m.x + fx * 2.8, y + 1.25, m.z + fz * 2.8, 5.6, 0.12, 0.14, f);
    put(CYL, mat(0x8a7a3a, 0.4, 0.8), m.x + fx * 1.6, y + 0.85, m.z + fz * 1.6, 0, 0, 0, 0.1, 1.1, 0.1);
    put(CYL, mat(0x8a7a3a, 0.4, 0.8), m.x + fx * 1.8, y + 1.45, m.z + fz * 1.8, f, 1.2, 0, 0.3, 0.9, 0.3);
    col(m.x + fx * 2.8 - 0.3 - Math.abs(rx) * 2.8, m.x + fx * 2.8 + 0.3 + Math.abs(rx) * 2.8, m.z + fz * 2.8 - 0.3 - Math.abs(rz) * 2.8, m.z + fz * 2.8 + 0.3 + Math.abs(rz) * 2.8, y, y + 1.3);
    sign([[m.name.toUpperCase(), 36], ['Parque Natural Cerro Esmeralda', 26]], m.x - fx * 3.3 + rx * 2, m.z - fz * 3.3 + rz * 2, f + Math.PI);
  }
  // Campamento La Ceiba: ranger station on posts, three tents, a fire pit with log benches, a picnic table
  {
    const c = CAMP, y = gh(c.x, c.z);
    // ranger station: floor on posts (levels the slope), timber walls, a green roof and a porch
    const sx = c.x - 8, sz = c.z - 6, sy = Math.max(gh(sx - 3, sz - 2.5), gh(sx + 3, sz - 2.5), gh(sx - 3, sz + 2.5), gh(sx + 3, sz + 2.5)) + 0.4;
    for (const [dx, dz] of [[-3, -2.5], [3, -2.5], [-3, 2.5], [3, 2.5], [-3, 4.4], [3, 4.4]]) { const gy = gh(sx + dx, sz + dz); put(CYL, dark, sx + dx, (gy + sy) / 2, sz + dz, 0, 0, 0, 0.3, sy - gy + 0.4, 0.3); }
    box(plank, sx, sy, sz + 0.95, 6.4, 0.25, 7.3);
    box(wood, sx, sy + 1.55, sz - 0.5, 6, 2.9, 4.4);
    box(mat(0x2f5a32), sx, sy + 3.3, sz - 0.5, 6.8, 0.3, 5.4);
    box(mat(0x2f5a32), sx, sy + 3.3, sz + 3.2, 6.8, 0.2, 2.2);
    box(mat(0x1d2a33, 0.3, 0.2), sx, sy + 1.2, sz + 1.75, 1.1, 2, 0.08);
    for (const s of [-2, 2]) box(mat(0xbfe4ff, 0.15, 0.3), sx + s, sy + 1.8, sz + 1.75, 1.2, 0.9, 0.06);
    col(sx - 3, sx + 3, sz - 2.7, sz + 1.7, sy - 3, sy + 3.4);
    sign([['GUARDAPARQUES', 44], ['Parque Natural Cerro Esmeralda', 26], ['Info • Descanso • Aves', 28]], sx - 1.6, sz + 4.6, 0, '#2d4a2a');
    c.desk = [sx, sz + 3.2]; c.deskY = sy;
    // tents
    [[c.x + 6, c.z - 7, 0.4], [c.x + 9, c.z + 2, -0.3], [c.x - 1, c.z + 8, 1.2]].forEach(([x, z, r], k) => {
      const ty = gh(x, z); put(CONE4, canvas[k], x, ty + 0.85, z, r + Math.PI / 4, 0, 0, 1.9, 1.7, 2.6);
      box(mat(0x111111), x + Math.sin(r) * 1.25, ty + 0.5, z + Math.cos(r) * 1.25, 0.7, 0.9, 0.05, r);
      col(x - 1.2, x + 1.2, z - 1.2, z + 1.2, ty, ty + 1.6, { noRay: true });
    });
    // fire pit, logs around it
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; put(ROCK, rock, c.x + Math.cos(a) * 1.1, y + 0.12, c.z + Math.sin(a) * 1.1, R() * 6, 0, 0, 0.28, 0.2, 0.28); }
    box(ash, c.x, y + 0.04, c.z, 1.6, 0.06, 1.6);
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI; put(CYL, dark, c.x, y + 0.2, c.z, a, 0, Math.PI / 2 - 0.35, 0.16, 1.2, 0.16); }
    ember = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 2 }));
    ember.position.set(c.x, y + 0.3, c.z); G.scene.add(ember);
    for (const a of [0.3, 2.4, 4.4]) { const x = c.x + Math.cos(a) * 3, z = c.z + Math.sin(a) * 3; put(CYL, wood, x, gh(x, z) + 0.25, z, -a, Math.PI / 2, 0, 0.45, 2.2, 0.45); }
    // picnic table
    { const x = c.x + 2, z = c.z + 12, ty = gh(x, z); box(plank, x, ty + 0.8, z, 2.2, 0.1, 0.9); for (const s of [-0.75, 0.75]) box(plank, x, ty + 0.45, z + s, 2.2, 0.08, 0.3); box(dark, x, ty + 0.4, z, 0.15, 0.8, 0.8); col(x - 1.1, x + 1.1, z - 0.5, z + 0.5, ty, ty + 0.85); }
  }
  // Cueva de los Murciélagos: a rock shell in the hillside, open to the west, dark inside, an old lantern and a bat-guano sack
  {
    const c = BAT_CAVE, y = gh(c.x, c.z);
    const rocks = [[2, -4.5, 9, 7, 3.5], [2, 4.5, 9, 7, 3.5], [3, 0, 9, 3, 11, 5.6], [7, 0, 4, 8, 11]];
    for (const [dx, dz, w, h, d, yy] of rocks) {
      put(ROCK, rock, c.x + dx, y + (yy ?? h / 2 - 0.5), c.z + dz, R(), R() * 0.3, R() * 0.3, w / 2, h / 2, d / 2);
      if (yy) continue;
      col(c.x + dx - w / 2.4, c.x + dx + w / 2.4, c.z + dz - d / 2.4, c.z + dz + d / 2.4, y - 1, y + h - 1);
    }
    col(c.x - 1, c.x + 7.5, c.z - 4.5, c.z + 4.5, y + 4.4, y + 8, { noRay: true });   // the roof
    box(mat(0x0a0a0c, 1), c.x + 4.2, y + 2, c.z, 0.2, 4, 5.2);    // darkness at the back
    box(mat(0x1a1714, 1), c.x + 2, y + 0.03, c.z, 5, 0.06, 5.5);
    put(CYL, mat(0x6b5a2a, 0.5, 0.6), c.x + 2.5, y + 0.3, c.z - 1.6, 0, 0, 0, 0.3, 0.5, 0.3);
    box(mat(0xc9b98a), c.x + 3, y + 0.3, c.z + 1.6, 0.6, 0.6, 0.5, 0.4);
    for (let k = 0; k < 8; k++) put(ROCK, rock, c.x - 3 + R() * 6, y + 0.2, c.z - 9 + R() * 18, R() * 6, R(), R(), 0.5 + R() * 0.6, 0.4, 0.5 + R() * 0.6);
  }
  // merge everything by material
  for (const [m, geos] of parts) {
    const g = mergeGeometries(geos, false); if (!g) continue;
    const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; G.scene.add(o);
  }
  parts.clear();
}
// clear trees, palms and their colliders off the trails and the built spots
function clearWildPaths() {
  const spots = [[CAMP.x, CAMP.z, 16], [CAMP.x - 8, CAMP.z - 4, 7], [BAT_CAVE.x + 2, BAT_CAVE.z, 9], [SUMMIT.x, SUMMIT.z, 4], ...MIRADORES.map((m) => [m.x, m.z, 6])];
  for (const t of TRAILS) { spots.push([t.head.x, t.head.z, 2.5]); for (const p of t.posts) spots.push([p.x, p.z, 1.6]); }
  const blocked = (x, z) => trailDist(x, z) < 2.1 || spots.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r);
  const inPark = (x, z) => x > -1520 && x < -980 && z > -560 && z < -200;
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let hidden = 0, freed = 0;
  G.scene.traverse((o) => {
    if (!o.isInstancedMesh) return;
    o.updateMatrixWorld(true); let ch = false;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld);
      const x = m4.elements[12], y = m4.elements[13], z = m4.elements[14];
      if (!inPark(x, z) || Math.abs(y - gh(x, z)) > 1.5 || !blocked(x, z)) continue;
      if (m4.elements[0] === 0 && m4.elements[5] === 0) continue;
      o.setMatrixAt(i, zero); ch = true; hidden++;
    }
    if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere && o.computeBoundingSphere(); }
  });
  for (const b of [...G.static.boxes]) {
    if (!b.prop || b.wild || b.maxX - b.minX > 3 || b.maxZ - b.minZ > 3) continue;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    if (!inPark(cx, cz) || !blocked(cx, cz)) continue;
    G.static.remove(b); freed++;
  }
  return { hidden, freed };
}

// ------------------------------------------------------------------ runtime
const W = { stamps: [], done: [], birds: [], best: {}, cave: false, master: false, nights: 0 };
const has = (arr, v) => arr.includes(v);
const parkAnimals = [];
let challenge = null;   // { t, trail }
function kiosk(x, z, label, open, r = 2.6, when) { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; }
const stampId = (t, p) => t.id + ':' + p.name;
function trailStamps(t) { return t.posts.filter((p) => has(W.stamps, stampId(t, p))).length + (has(W.stamps, t.id + ':cumbre') ? 1 : 0); }
const trailTotal = (t) => t.posts.length + 1;
function checkTrail(t) {
  if (has(W.done, t.id) || trailStamps(t) < trailTotal(t)) return;
  W.done.push(t.id); G.money += t.pay; SFX.cash();
  UI.notify(`🥾 <b>${t.name} complete!</b> Every waymark stamped. <b>+${money(t.pay)}</b> (${W.done.length}/${TRAILS.length} trails)`, 7000);
  if (W.done.length === TRAILS.length && !W.master) { W.master = true; G.money += 2500; setTimeout(() => UI.notify('🏔️ <b>Montañero de Esmeralda!</b> All four trails of the park stamped. The rangers add your name to the summit book. <b>+$2,500</b>', 8000), 2500); }
}
function stamp(t, p) {
  if (P().vehicle) return;
  const id = p ? stampId(t, p) : t.id + ':cumbre';
  if (has(W.stamps, id)) { UI.notify(`Already stamped: ${p ? p.name : 'the summit'} (${t.name}, ${trailStamps(t)}/${trailTotal(t)}).`); return; }
  W.stamps.push(id); SFX.click && SFX.click();
  UI.notify(`🟫 Stamp <b>${p ? p.name : 'Cumbre'}</b> on your trail passport: ${t.name} ${trailStamps(t)}/${trailTotal(t)}.`);
  checkTrail(t); G.save && G.save();
}
function startChallenge(t) {
  if (challenge) { UI.notify('You are already on a summit challenge.'); return false; }
  if (P().vehicle) { UI.notify('The summit challenge is on foot.'); return false; }
  challenge = { t: 0, trail: t };
  UI.closeMenu && UI.closeMenu();
  UI.notify(`⏱️ <b>Reto de la Cumbre: ${t.name}</b>. Reach the summit cairn on foot. Par ${fmtT(t.par)}. No vehicles, no cable car.`, 6000);
  return true;
}
function endChallenge(ok) {
  const c = challenge; challenge = null; hudLine('');
  if (!c) return;
  if (!ok) { UI.notify('Summit challenge abandoned.'); return; }
  const t = c.trail, prev = W.best[t.id], first = !(prev <= t.par);
  if (!prev || c.t < prev) W.best[t.id] = Math.round(c.t * 10) / 10;
  if (c.t <= t.par && first) { G.money += 500; SFX.cash(); UI.notify(`🏔️ <b>Summit in ${fmtT(c.t)}</b>, under par (${fmtT(t.par)}) on the ${t.name}! <b>+$500</b>`, 7000); }
  else UI.notify(`🏔️ Summit in <b>${fmtT(c.t)}</b> on the ${t.name} (par ${fmtT(t.par)}, best ${fmtT(W.best[t.id])}).`, 6000);
  G.save && G.save();
}
let hudEl = null;
function hudLine(html) {
  if (!hudEl) {
    hudEl = document.createElement('div');
    hudEl.style.cssText = 'position:fixed;top:88px;left:50%;transform:translateX(-50%);color:#fff;font:700 16px system-ui,Segoe UI,Arial;text-shadow:0 2px 4px #000;z-index:6;pointer-events:none;text-align:center';
    document.body.appendChild(hudEl);
  }
  if (hudEl.innerHTML !== html) hudEl.innerHTML = html;
}
function trailhead(t) {
  menu(t.name.toUpperCase(), 'PARQUE NATURAL CERRO ESMERALDA • TRAILHEAD', [
    { name: 'Trail', note: `${Math.round(t.len)} m to the summit • ${t.posts.length} waymark stamps + the summit cairn`, price: 0, kind: 'custom', buy: () => false },
    { name: challenge ? 'Abandon the summit challenge' : 'Start the summit challenge', note: `on foot, par ${fmtT(t.par)}${W.best[t.id] ? ` • your best ${fmtT(W.best[t.id])}` : ''} • $500 the first time under par`, price: 0, kind: 'custom', buy: () => (challenge ? (UI.closeMenu(), endChallenge(false), true) : startChallenge(t)) },
    { name: 'Trail passport', note: `${trailStamps(t)}/${trailTotal(t)} stamps${has(W.done, t.id) ? ' • complete' : ''}`, price: 0, kind: 'custom', buy: () => false },
    { name: 'Warning', note: 'wild boars charge hikers: keep your distance', price: 0, kind: 'custom', buy: () => false },
  ], [t.head.x, t.head.z], { greet: [] });
}
function ranger() {
  const missing = SPECIES.filter((s) => !has(W.birds, s.id));
  menu('GUARDAPARQUES', 'CAMPAMENTO LA CEIBA • PARQUE NATURAL CERRO ESMERALDA', [
    { name: 'Rest in a tent until morning', note: 'sleep at the campsite: full health, the clock goes to 07:00, game saved', price: 40, tag: '$40', kind: 'custom', buy: () => {
      if (G.money < 40) { UI.notify('Not enough money.'); return false; }
      G.money -= 40; UI.closeMenu();
      const el = document.getElementById('fade'); if (el) el.style.opacity = 1;
      setTimeout(() => { setClock(7); P().health = Math.max(P().health, P().maxHealth || 100); W.nights++; G.save && G.save(); if (el) setTimeout(() => { el.style.opacity = 0; }, 400); UI.notify('You wake up to parrots in the ceiba tree. 07:00, fully rested.'); }, 900);
      return true; } },
    { name: 'Trail passport', note: `${W.done.length}/${TRAILS.length} trails complete • ${W.stamps.length} stamps`, price: 0, kind: 'custom', buy: () => { UI.notify(TRAILS.map((t) => `${t.name}: <b>${trailStamps(t)}/${trailTotal(t)}</b>${W.best[t.id] ? ` (best ${fmtT(W.best[t.id])})` : ''}`).join('<br>'), 9000); return false; } },
    { name: 'Bird log', note: `${W.birds.length}/${SPECIES.length} species seen • $150 each, $1,000 for all`, price: 0, kind: 'custom', buy: () => { UI.notify(W.birds.length ? `Seen: ${SPECIES.filter((s) => has(W.birds, s.id)).map((s) => s.name).join(', ')}.${missing.length ? `<br>Ranger: "${missing.map(hint).join(' ')}"` : '<br>Ranger: "You\'ve seen them all. Impressive."'}` : `Ranger: "Walk up close and they'll show themselves. ${missing.slice(0, 2).map(hint).join(' ')}"`, 9000); return false; } },
    { name: 'Wildlife warning', note: 'boars live in the forest and charge anyone on foot. Deer are harmless.', price: 0, kind: 'custom', buy: () => false },
  ], CAMP.desk, { greet: [] });
}
function hint(s) {
  return { guacamaya: 'Macaws gather by the hidden waterfall.', loro: 'Parrots nest round this camp.', tucan: 'Toucans like the Mirador del Valle side.', colibri: 'Hummingbirds feed right at the waterfall pool.', murcielago: 'Bats roost in the cave above Puerto Pescador.' }[s.id];
}
function spotBirds() {
  if (P().vehicle) return;
  const pp = P().pos;
  for (const a of parkAnimals) {
    if (!a.species || a.dead || has(W.birds, a.species.id)) continue;
    if (Math.hypot(a.pos.x - pp.x, a.pos.z - pp.z) > 16) continue;
    const s = a.species; W.birds.push(s.id); G.money += 150; SFX.cash();
    UI.notify(`🐦 <b>Bird log: ${s.name}</b>. <b>+$150</b> (${W.birds.length}/${SPECIES.length})`, 6000);
    if (W.birds.length === SPECIES.length) { G.money += 1000; setTimeout(() => UI.notify('📗 <b>Bird log complete!</b> Every species of the park. The rangers pay <b>$1,000</b>.', 7000), 2000); }
    G.save && G.save();
  }
}
let caveBlip = null;
function markCave(quiet) {
  if (!caveBlip) { caveBlip = { x: BAT_CAVE.x, z: BAT_CAVE.z, c: '#b48cff', r: 3 }; (G.blips || (G.blips = [])).push(caveBlip); }
  if (!quiet) { G.money += 700; SFX.cash(); UI.notify(`🗝️ <b>Discovered: ${BAT_CAVE.name}</b>. A dry cave full of fruit bats, with an old miner's lantern. <b>+$700</b>`, 7000); }
}

export function initEsWild() {
  buildWild();
  const cleared = clearWildPaths();
  // kiosks: trailhead boards, stamp posts, the summit cairn, the ranger desk
  for (const t of TRAILS) {
    kiosk(t.head.x, t.head.z, `🥾 ${t.name}: trailhead`, () => trailhead(t), 3, () => !P().vehicle);
    for (const p of t.posts) kiosk(p.x, p.z, `🟫 Stamp: ${p.name} (${t.short})`, () => stamp(t, p), 2.4, () => !P().vehicle && !has(W.stamps, stampId(t, p)));
  }
  kiosk(SUMMIT.x, SUMMIT.z, '🟫 Stamp the summit (all trails you hiked)', () => {
    const todo = TRAILS.filter((t) => !has(W.stamps, t.id + ':cumbre') && t.posts.some((p) => has(W.stamps, stampId(t, p))));
    if (!todo.length) { UI.notify(TRAILS.some((t) => !has(W.stamps, t.id + ':cumbre')) ? 'Stamp a trail\'s waymarks on the way up, then the summit counts for that trail.' : 'Every trail already has its summit stamp.'); return; }
    for (const t of todo) stamp(t, null);
  }, 3, () => !P().vehicle);
  kiosk(CAMP.desk[0], CAMP.desk[1], 'Guardaparques: ranger station', ranger, 2.8);
  // wildlife: boars and deer in the forest, the park's birds in their haunts
  const forest = { x: -1210, z: -400, r: 150 };
  for (const [x, z] of [[-1150, -440], [-1260, -300], [-1330, -430], [-1080, -330]]) for (let i = 0; i < 2; i++) parkAnimals.push(new Animal('deer', x + rand(-4, 4), z + rand(-4, 4), { boar: true, zone: forest }));
  for (const [x, z] of [[-1180, -300], [-1240, -450], [-1120, -420]]) for (let i = 0; i < 2; i++) parkAnimals.push(new Animal('deer', x + rand(-4, 4), z + rand(-4, 4), { zone: forest }));
  for (const s of SPECIES) for (let i = 0; i < s.n; i++) {
    const a = new Animal('bird', s.zone.x + rand(-8, 8), s.zone.z + rand(-8, 8), { color: s.color, legs: s.legs || 0x333333, scale: s.scale, zone: s.zone });
    a.species = s; parkAnimals.push(a);
  }
  for (const a of parkAnimals) { a.parkHome = [a.pos.x, a.pos.z]; a.diedAt = 0; G.animals.push(a); }
  // map dots: trailheads, the campsite, the summit
  G.blips = G.blips || [];
  for (const t of TRAILS) G.blips.push({ x: t.head.x, z: t.head.z, c: t.c, r: 2 });
  G.blips.push({ x: CAMP.x, z: CAMP.z, c: '#2e8b57', r: 3 }, { x: SUMMIT.x, z: SUMMIT.z, c: '#ffffff', r: 2 });
  // saving
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'esWild', get: () => ({ ...W }), set: (v) => {
    Object.assign(W, { stamps: [], done: [], birds: [], best: {}, cave: false, master: false, nights: 0 }, v || {});
    if (W.cave) markCave(true);
  } });
  G.esWild = W;
  G.esWildDbg = { TRAILS, SPECIES, parkAnimals, cleared, stamp, startChallenge, endChallenge, trailDist, get challenge() { return challenge; } };
}
let tick = 0, animT = 0;
export function updateEsWild(dt) {
  dt = dt || 0.016;
  if (challenge) {
    challenge.t += dt;
    if (P().vehicle || P().dead) { endChallenge(false); return; }
    const pp = P().pos, d = Math.hypot(pp.x - SUMMIT.x, pp.z - SUMMIT.z);
    hudLine(`⏱️ ${challenge.trail.name}: <b>${fmtT(challenge.t)}</b> / par ${fmtT(challenge.trail.par)} • summit ${Math.round(d)} m`);
    if (d < 6) endChallenge(true);
  }
  tick -= dt;
  if (tick <= 0) {
    tick = 0.25;
    const pp = ppos();
    if (pp.x > -1530 && pp.x < -960 && pp.z > -580 && pp.z < -190) {
      spotBirds();
      if (!W.cave && !P().vehicle && Math.hypot(pp.x - BAT_CAVE.x, pp.z - BAT_CAVE.z) < 10) { W.cave = true; markCave(false); G.save && G.save(); }
    }
    // the park's animals come back a while after they die, out of sight
    for (const a of parkAnimals) {
      if (!a.dead) continue;
      if (!a.diedAt) a.diedAt = G.time;
      if (G.time - a.diedAt < 120 || Math.hypot(pp.x - a.parkHome[0], pp.z - a.parkHome[1]) < 150) continue;
      a.dead = false; a.diedAt = 0; a.state = 'idle'; a.health = a.boar ? 90 : a.kind === 'deer' ? 60 : 20;
      a.pos.set(a.parkHome[0], 0, a.parkHome[1]); a.root.rotation.set(0, 0, 0); a.place();
    }
  }
  const c = G.camera.position;
  if (ember && c.x < -1150 && c.x > -1450 && c.z < -380 && c.z > -620) { animT += dt; ember.material.emissiveIntensity = 1.6 + Math.sin(animT * 7) * 0.5 + Math.random() * 0.3; }
}
