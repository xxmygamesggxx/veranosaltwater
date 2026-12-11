// The Oceanario Boreal: Isla Boreal's aquarium on the east coast, past Puerto Aurora's north-east corner.
// One visitor route through five sections:
//  1. TRÓPICO: reef tanks either side of the first gallery (clownfish, tangs, angelfish over coral)
//  2. TIBURONES: an acrylic walkthrough tunnel through the shark tank (sand tigers, rays, a school of jacks)
//  3. GIGANTES: the great tank (orcas, belugas, a whale shark), seen from a glass dome on its floor and a tunnel
//     that runs on through it
//  4. ABISMO: a dark hall. The giant squid's tall tank, glowing jellyfish columns, an anglerfish with its lure,
//     and a window back into the great tank
//  5. POLAR: polar bears and penguins in separate enclosures (a solid wall between them), each with a pool you see
//     underwater through the glass
// Tickets at the hall desk (the galleries check them); the research desk buys submarine sightings (submarines.js);
// the gift shop; visitors walk the route and stop at the tanks; staff at the desks.
import * as THREE from 'three';
import { G, clamp, lerp, pick, rand } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import * as TX from './textures.js';
import { menu } from './island.js';
import { groundY, EXTRA_GROUND } from './world.js';
import { collideCircle } from './physics.js';
import { Person } from './people.js';
import { recolor } from './assets.js';
import { gameClock } from './weather.js';
import { BO_OCEAN } from './boreal.js';
import { paint, box, cyl, meshOf } from './flatrides.js';

const Y0 = BO_OCEAN.y;
const P = () => G.player;
const money = (n) => '$' + Math.round(n).toLocaleString();
const nowMin = () => 540 + G.time + (G.clockOffset || 0);
const kiosk = (x, z, label, open, r = 2.8, when) => { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; };
export const OC_HOURS = { open: 9, close: 20 };
const ocOpen = () => { const h = gameClock().h; return h >= OC_HOURS.open && h < OC_HOURS.close; };
export const OC_ST = { ticketExp: -1, annual: false, visits: 0, seen: {}, paid: {}, records: {}, salvage: {} };   // saved
const TICKET = 35;
const hasTicket = () => OC_ST.annual || nowMin() < OC_ST.ticketExp;

// ================================================================== the plan (world coordinates, floor at Y0)
const R = {
  hall: { x0: 800, x1: 840, z0: -1715, z1: -1665, h: 9 },
  trop: { x0: 840, x1: 875, z0: -1715, z1: -1665, h: 9 },
  shark: { x0: 875, x1: 935, z0: -1715, z1: -1665, h: 11 },
  giant: { x0: 935, x1: 985, z0: -1785, z1: -1615, h: 15 },
  north: { x0: 800, x1: 935, z0: -1785, z1: -1715, h: 18 },
};
const TUN = { r: 2.7, z: -1690, dome: { x: 952, z: -1690, r: 7 }, nx: 952, wz: -1760 };
const inRect = (r, x, z, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;
export const ocInside = (x, z) => Object.values(R).some((r) => inRect(r, x, z));
const inGalleries = (x, z) => inRect(R.trop, x, z) || inRect(R.shark, x, z) || inRect(R.giant, x, z) || inRect(R.north, x, z);

// ================================================================== materials
const M = {};
function mats() {
  M.wall = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.8 });
  M.facade = new THREE.MeshStandardMaterial({ color: 0x1d4f6e, roughness: 0.4, metalness: 0.3 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x0b1622, roughness: 0.9 });
  M.floor = new THREE.MeshStandardMaterial({ color: 0x2b3a46, roughness: 0.7 });
  M.carpet = new THREE.MeshStandardMaterial({ color: 0x163a5c, roughness: 0.95 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0xcfe9f5, roughness: 0.02, metalness: 0.1, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  M.water = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false });
  M.vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  M.vcGlow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.0 });
}
const ROOT = new THREE.Group(); ROOT.userData.noBatch = true;
function add(geo, mat, x, y, z, parent = ROOT, shadow = false) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; m.userData.noBatch = true; parent.add(m); return m; }
const solid = (x0, x1, z0, z1, y0, y1) => G.static.add({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), minY: y0, maxY: y1 });
// a wall from (x0, z0) to (x1, z1) (axis-aligned), with openings [[a, b], ...] along it; solid
function wall(x0, z0, x1, z1, h, mat = M.wall, gaps = [], t = 0.5, collide = true) {
  const alongX = z0 === z1, a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1), a1 = alongX ? Math.max(x0, x1) : Math.max(z0, z1);
  const cuts = [[a0, a0]]; for (const g of [...gaps].sort((p, q) => p[0] - q[0])) cuts.push(g); cuts.push([a1, a1]);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const s0 = cuts[i][1], s1 = cuts[i + 1][0]; if (s1 - s0 < 0.05) continue;
    const L = s1 - s0, mid = (s0 + s1) / 2;
    if (alongX) { add(new THREE.BoxGeometry(L, h, t), mat, mid, Y0 + h / 2, z0); if (collide) solid(s0, s1, z0 - t / 2, z0 + t / 2, Y0 - 1, Y0 + h); }
    else { add(new THREE.BoxGeometry(t, h, L), mat, x0, Y0 + h / 2, mid); if (collide) solid(x0 - t / 2, x0 + t / 2, s0, s1, Y0 - 1, Y0 + h); }
  }
  // lintels over the openings
  for (const [g0, g1] of gaps) { const L = g1 - g0, mid = (g0 + g1) / 2, lh = h - 3.6; if (lh <= 0) continue; if (alongX) add(new THREE.BoxGeometry(L, lh, t), mat, mid, Y0 + 3.6 + lh / 2, z0); else add(new THREE.BoxGeometry(t, lh, L), mat, x0, Y0 + 3.6 + lh / 2, mid); }
}
function glassPane(x0, z0, x1, z1, y0, y1, collide = true) {
  const alongX = z0 === z1, L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const g = new THREE.PlaneGeometry(L, y1 - y0); const m = add(g, M.glass, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); if (!alongX) m.rotation.y = Math.PI / 2; m.renderOrder = 3;
  // a frame round it
  const fr = alongX ? new THREE.BoxGeometry(L + 0.3, 0.25, 0.3) : new THREE.BoxGeometry(0.3, 0.25, L + 0.3);
  add(fr, M.dark, (x0 + x1) / 2, y0 + 0.12, (z0 + z1) / 2); add(fr.clone(), M.dark, (x0 + x1) / 2, y1, (z0 + z1) / 2);
  if (collide) solid(Math.min(x0, x1) - (alongX ? 0 : 0.2), Math.max(x0, x1) + (alongX ? 0 : 0.2), Math.min(z0, z1) - (alongX ? 0.2 : 0), Math.max(z0, z1) + (alongX ? 0.2 : 0), Y0 - 1, y1);
}
function waterBox(x0, x1, z0, z1, y0, y1, c, o) { const m = add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), M.water(c, o), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.renderOrder = 2; return m; }
function signBoard(x, y, z, f, w, h, title, sub, bg) {
  const tex = TX.sign(title, sub, bg, '#ffffff');
  const m = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.4, side: THREE.DoubleSide }); m.userData.base = 0.4; (G.pkGlow || (G.pkGlow = [])).push(m);
  const b = add(new THREE.PlaneGeometry(w, h), m, x, y, z); b.rotation.y = f; return b;
}
// a glass tunnel (half tube) along x or z, with a carpet floor
function tunnel(axis, a0, a1, c, r = TUN.r) {
  const L = a1 - a0, g = new THREE.CylinderGeometry(r, r, L, 28, 1, true, 0, Math.PI);
  if (axis === 'x') { g.rotateZ(Math.PI / 2); g.translate((a0 + a1) / 2, Y0, c); }
  else { g.rotateZ(Math.PI / 2); g.rotateY(Math.PI / 2); g.translate(c, Y0, (a0 + a1) / 2); }
  const m = add(g, M.glass, 0, 0, 0); m.renderOrder = 3;
  const fl = axis === 'x' ? new THREE.BoxGeometry(L, 0.12, r * 1.8) : new THREE.BoxGeometry(r * 1.8, 0.12, L);
  add(fl, M.carpet, axis === 'x' ? (a0 + a1) / 2 : c, Y0 + 0.2, axis === 'x' ? c : (a0 + a1) / 2);
  // ribs every 4 m
  for (let s = a0 + 2; s < a1; s += 4) { const rg = new THREE.TorusGeometry(r + 0.05, 0.07, 6, 24, Math.PI); if (axis === 'x') rg.rotateY(Math.PI / 2); add(rg, M.dark, axis === 'x' ? s : c, Y0, axis === 'x' ? c : s); }
}

// ================================================================== animals (procedural models; forward = +z)
const ANIMALS = [];   // { o, update(t, dt) }
function ellipsoid(rx, ry, rz, c, x = 0, y = 0, z = 0, seg = 14) { const g = new THREE.SphereGeometry(1, seg, Math.max(6, seg >> 1)); g.scale(rx, ry, rz); g.translate(x, y, z); return paint(g, c); }
function fin(w, h, c, x, y, z, rx = 0, ry = 0, rz = 0) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, w / 2, 0, h, -w / 2, 0, 0, -w / 2, 0, 0, w / 2, 0, 0, -w / 2, 0, h, -w / 2], 3)); g.computeVertexNormals(); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return paint(g, c); }
function group(bodyParts, tailParts, tailZ, tailAxis = 'y') {
  const o = new THREE.Group(); o.userData.noBatch = true;
  const b = new THREE.Mesh(mergeG(bodyParts), M.vc); b.castShadow = false; o.add(b);
  const t = new THREE.Group(); t.position.z = tailZ; o.add(t);
  if (tailParts.length) t.add(new THREE.Mesh(mergeG(tailParts), M.vc));
  o.userData.tail = t; o.userData.tailAxis = tailAxis;
  return o;
}
function mergeG(list) {
  const pos = [], nor = [], col = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; if (!g.attributes.normal) g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.getX(i), c.getY(i), c.getZ(i)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
export function sharkModel(len = 3, c = 0x7d8a94) {
  const s = len / 3;
  return group([ellipsoid(0.32 * s, 0.36 * s, 1.5 * s, c), ellipsoid(0.27 * s, 0.2 * s, 1.3 * s, 0xe8ecef, 0, -0.14 * s, 0.05), fin(0.7 * s, 0.6 * s, c, 0, 0.3 * s, 0.1), fin(0.6 * s, 0.75 * s, c, 0.25 * s, -0.12 * s, 0.4 * s, 0, 0, -1.9), fin(0.6 * s, 0.75 * s, c, -0.25 * s, -0.12 * s, 0.4 * s, 0, 0, 1.9), ellipsoid(0.05, 0.05, 0.05, 0x111111, 0.22 * s, 0.1 * s, 1.15 * s), ellipsoid(0.05, 0.05, 0.05, 0x111111, -0.22 * s, 0.1 * s, 1.15 * s)],
    [ellipsoid(0.12 * s, 0.15 * s, 0.45 * s, c, 0, 0, -0.3 * s), fin(0.5 * s, 0.85 * s, c, 0, 0, -0.65 * s, -0.5), fin(0.4 * s, 0.45 * s, c, 0, 0, -0.62 * s, Math.PI + 0.6)], -1.3 * s);
}
export function orcaModel(len = 7) {
  const s = len / 7;
  const o = group([ellipsoid(0.95 * s, 1.0 * s, 3.2 * s, 0x111418), ellipsoid(0.75 * s, 0.6 * s, 2.6 * s, 0xf2f2f2, 0, -0.42 * s, 0.4 * s), ellipsoid(0.32 * s, 0.18 * s, 0.5 * s, 0xf2f2f2, 0.62 * s, 0.35 * s, 2.0 * s), ellipsoid(0.32 * s, 0.18 * s, 0.5 * s, 0xf2f2f2, -0.62 * s, 0.35 * s, 2.0 * s),
    fin(0.9 * s, 1.8 * s, 0x111418, 0, 0.8 * s, 0.2 * s, -0.12), fin(1.0 * s, 1.1 * s, 0x111418, 0.7 * s, -0.4 * s, 1.4 * s, 0.3, 0, -2.0), fin(1.0 * s, 1.1 * s, 0x111418, -0.7 * s, -0.4 * s, 1.4 * s, 0.3, 0, 2.0)],
  [ellipsoid(0.4 * s, 0.4 * s, 1.0 * s, 0x111418, 0, 0, -0.6 * s), fin(1.0 * s, 1.5 * s, 0x111418, 0, 0, -1.4 * s, 0, 0, Math.PI / 2), fin(1.0 * s, 1.5 * s, 0x111418, 0, 0, -1.4 * s, 0, 0, -Math.PI / 2)], -2.8 * s, 'x');
  return o;
}
export function belugaModel(len = 4.5) {
  const s = len / 4.5;
  return group([ellipsoid(0.75 * s, 0.75 * s, 2.0 * s, 0xf4f6f8), ellipsoid(0.55 * s, 0.55 * s, 0.6 * s, 0xf8fafb, 0, 0.15 * s, 1.8 * s), ellipsoid(0.05, 0.05, 0.05, 0x111111, 0.4 * s, 0.1 * s, 1.85 * s), ellipsoid(0.05, 0.05, 0.05, 0x111111, -0.4 * s, 0.1 * s, 1.85 * s), fin(0.6 * s, 0.7 * s, 0xe6eaee, 0.55 * s, -0.3 * s, 1.0 * s, 0.3, 0, -2.0), fin(0.6 * s, 0.7 * s, 0xe6eaee, -0.55 * s, -0.3 * s, 1.0 * s, 0.3, 0, 2.0)],
    [ellipsoid(0.3 * s, 0.3 * s, 0.7 * s, 0xf4f6f8, 0, 0, -0.4 * s), fin(0.7 * s, 1.0 * s, 0xe6eaee, 0, 0, -0.95 * s, 0, 0, Math.PI / 2), fin(0.7 * s, 1.0 * s, 0xe6eaee, 0, 0, -0.95 * s, 0, 0, -Math.PI / 2)], -1.8 * s, 'x');
}
export function whaleSharkModel(len = 9) {
  const s = len / 9, parts = [ellipsoid(1.2 * s, 0.95 * s, 4.2 * s, 0x39495a), ellipsoid(1.0 * s, 0.6 * s, 3.8 * s, 0xd9dde2, 0, -0.45 * s, 0.2 * s), fin(1.4 * s, 1.3 * s, 0x39495a, 0, 0.8 * s, -0.6 * s), fin(1.5 * s, 1.6 * s, 0x39495a, 1.0 * s, -0.3 * s, 1.3 * s, 0, 0, -1.9), fin(1.5 * s, 1.6 * s, 0x39495a, -1.0 * s, -0.3 * s, 1.3 * s, 0, 0, 1.9)];
  for (let i = 0; i < 70; i++) { const a = rand(-1.2, 1.2), z = rand(-3.6, 3.6) * s, r = Math.sqrt(Math.max(0, 1 - (z / (4.2 * s)) ** 2)); parts.push(ellipsoid(0.06 * s, 0.06 * s, 0.06 * s, 0xf2f2f2, Math.sin(a) * 1.2 * s * r * 1.01, Math.cos(a) * 0.95 * s * r * 1.01, z, 5)); }
  return group(parts, [ellipsoid(0.4 * s, 0.5 * s, 1.0 * s, 0x39495a, 0, 0, -0.6 * s), fin(1.2 * s, 2.0 * s, 0x39495a, 0, 0, -1.5 * s, -0.4), fin(1.0 * s, 1.2 * s, 0x39495a, 0, 0, -1.4 * s, Math.PI + 0.5)], -3.8 * s);
}
export function rayModel(w = 2.2, c = 0x5b5148) {
  const o = new THREE.Group(); o.userData.noBatch = true;
  o.add(new THREE.Mesh(mergeG([ellipsoid(0.35 * w, 0.1 * w, 0.35 * w, c), ellipsoid(0.3 * w, 0.05 * w, 0.3 * w, 0xe8e2d8, 0, -0.06 * w, 0), paint(new THREE.CylinderGeometry(0.02 * w, 0.01 * w, 0.8 * w, 5).rotateX(Math.PI / 2).translate(0, 0, -0.6 * w), c)]), M.vc));
  for (const sd of [-1, 1]) { const wg = new THREE.Group(); wg.position.x = sd * 0.25 * w; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3 * w, sd * 0.55 * w, 0, 0, 0, 0, -0.3 * w], 3)); g.computeVertexNormals(); paint(g, c); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.6 })); wg.add(m); o.add(wg); (o.userData.wings || (o.userData.wings = [])).push(wg); }
  return o;
}
export function squidModel(L = 12) {
  const o = new THREE.Group(); o.userData.noBatch = true; const C = 0xa8402e, C2 = 0xc9634a;
  const mantle = paint(new THREE.CylinderGeometry(0.05, 0.6, 3.0, 14).rotateX(Math.PI / 2).translate(0, 0, 2.0), C);   // tip forward (+z): squid swim mantle-first
  o.add(new THREE.Mesh(mergeG([mantle, ellipsoid(0.5, 0.48, 0.6, C2, 0, 0, 0.3), fin(1.2, 0.9, C, 0.1, 0, 3.2, 0, 0, -Math.PI / 2), fin(1.2, 0.9, C, -0.1, 0, 3.2, 0, 0, Math.PI / 2), ellipsoid(0.16, 0.16, 0.16, 0x0a0a0a, 0.42, 0.05, 0.05), ellipsoid(0.16, 0.16, 0.16, 0x0a0a0a, -0.42, 0.05, 0.05)]), M.vc));
  o.userData.arms = [];
  const seg = (r, len, c) => paint(new THREE.CylinderGeometry(r * 0.75, r, len, 6).rotateX(-Math.PI / 2).translate(0, 0, -len / 2), c);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, tent = i === 2 || i === 7, n = tent ? 9 : 5, sl = tent ? (L - 4.5) / 9 : 0.5;
    let parent = new THREE.Group(); parent.position.set(Math.cos(a) * 0.3, Math.sin(a) * 0.3, -0.2); o.add(parent);
    const chain = [parent];
    for (let k = 0; k < n; k++) { const m = new THREE.Mesh(seg((tent ? 0.07 : 0.11) * (1 - k / (n + 2)), sl, k === n - 1 && tent ? C2 : C), M.vc); parent.add(m); const nx = new THREE.Group(); nx.position.z = -sl; parent.add(nx); chain.push(nx); parent = nx; }
    o.userData.arms.push({ chain, a, tent });
  }
  return o;
}
function jellyModel(c) {
  const o = new THREE.Group(); o.userData.noBatch = true;
  const mat = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9, transparent: true, opacity: 0.75 });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat); o.add(bell);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, t = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.006, 1.1, 4), mat); t.position.set(Math.cos(a) * 0.22, -0.55, Math.sin(a) * 0.22); o.add(t); }
  o.userData.bell = bell; return o;
}
function anglerModel() {
  const o = group([ellipsoid(0.32, 0.3, 0.36, 0x1a1410), ellipsoid(0.26, 0.08, 0.1, 0xe8e2c8, 0, -0.08, 0.32), paint(new THREE.CylinderGeometry(0.01, 0.01, 0.5, 4).rotateX(0.9).translate(0, 0.42, 0.32), 0x1a1410)], [fin(0.3, 0.3, 0x1a1410, 0, 0, -0.2, 0, 0, Math.PI / 2)], -0.3);
  const lure = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0xbfffe8, emissive: 0x9fffd8, emissiveIntensity: 2.5 })); lure.position.set(0, 0.6, 0.55); o.add(lure); o.userData.lure = lure;
  return o;
}
function penguinModel() {
  const o = new THREE.Group(); o.userData.noBatch = true;
  o.add(new THREE.Mesh(mergeG([ellipsoid(0.2, 0.32, 0.18, 0x15181c, 0, 0.36, 0), ellipsoid(0.15, 0.27, 0.08, 0xf2f2f2, 0, 0.33, 0.11), ellipsoid(0.12, 0.12, 0.12, 0x15181c, 0, 0.72, 0.02), paint(new THREE.ConeGeometry(0.035, 0.12, 6).rotateX(Math.PI / 2).translate(0, 0.71, 0.16), 0xff8a2a), ellipsoid(0.06, 0.02, 0.09, 0xff8a2a, 0.07, 0.02, 0.05), ellipsoid(0.06, 0.02, 0.09, 0xff8a2a, -0.07, 0.02, 0.05), ellipsoid(0.04, 0.04, 0.04, 0xffd23f, 0.09, 0.73, 0.06), ellipsoid(0.04, 0.04, 0.04, 0xffd23f, -0.09, 0.73, 0.06)]), M.vc));
  for (const sd of [-1, 1]) { const f = new THREE.Mesh(mergeG([ellipsoid(0.03, 0.18, 0.06, 0x15181c, 0, -0.16, 0)]), M.vc); const g = new THREE.Group(); g.position.set(sd * 0.2, 0.5, 0); g.add(f); o.add(g); (o.userData.flip || (o.userData.flip = [])).push(g); }
  return o;
}
function bearModel() {
  const o = new THREE.Group(); o.userData.noBatch = true; const W = 0xf1ecdf, W2 = 0xe3dccb;
  o.add(new THREE.Mesh(mergeG([ellipsoid(0.6, 0.55, 1.15, W, 0, 1.1, 0), ellipsoid(0.32, 0.3, 0.38, W, 0, 1.25, 1.2), ellipsoid(0.16, 0.15, 0.2, W2, 0, 1.18, 1.52), ellipsoid(0.06, 0.05, 0.05, 0x111111, 0, 1.2, 1.72), ellipsoid(0.08, 0.08, 0.05, W, 0.2, 1.52, 1.12), ellipsoid(0.08, 0.08, 0.05, W, -0.2, 1.52, 1.12), ellipsoid(0.035, 0.035, 0.035, 0x111111, 0.12, 1.35, 1.48), ellipsoid(0.035, 0.035, 0.035, 0x111111, -0.12, 1.35, 1.48)]), M.vc));
  o.userData.legs = [];
  for (const [x, z] of [[0.33, 0.7], [-0.33, 0.7], [0.33, -0.75], [-0.33, -0.75]]) { const g = new THREE.Group(); g.position.set(x, 0.85, z); g.add(new THREE.Mesh(mergeG([ellipsoid(0.17, 0.45, 0.18, W2, 0, -0.42, 0)]), M.vc)); o.add(g); o.userData.legs.push(g); }
  return o;
}
// little fish in schools: one instanced mesh per species
function schoolGeo() { return mergeG([ellipsoid(0.07, 0.11, 0.2, 0xffffff), fin(0.12, 0.14, 0xffffff, 0, 0, -0.2, 0, 0, Math.PI / 2), fin(0.12, 0.14, 0xffffff, 0, 0, -0.2, 0, 0, -Math.PI / 2)]); }
const SCHOOLS = [];
function school(n, colors, box, scale = 1, speed = 0.8) {
  const im = new THREE.InstancedMesh(schoolGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), n);
  const cc = new THREE.Color();
  const f = [];
  for (let i = 0; i < n; i++) { im.setColorAt(i, cc.set(pick(colors))); f.push({ ph: rand(0, 6.28), w: rand(0.15, 0.35) * speed * (Math.random() < 0.5 ? 1 : -1), y: rand(0.2, 0.85), ry: rand(0.3, 0.95), s: scale * rand(0.8, 1.25) }); }
  im.userData.noBatch = true; im.frustumCulled = false; ROOT.add(im);
  SCHOOLS.push({ im, f, box });
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
function updateSchools(t) {
  for (const S of SCHOOLS) {
    const { box: b } = S, cx = (b[0] + b[1]) / 2, cz = (b[2] + b[3]) / 2, rx = (b[1] - b[0]) / 2 - 0.6, rz = (b[3] - b[2]) / 2 - 0.4;
    S.f.forEach((f, i) => {
      const a = f.ph + t * f.w, x = cx + Math.cos(a) * rx * f.ry, z = cz + Math.sin(a) * rz * f.ry, y = b[4] + (b[5] - b[4]) * (f.y + 0.08 * Math.sin(t * 0.7 + f.ph));
      const h = Math.atan2(-Math.sin(a) * rx * f.w, Math.cos(a) * rz * f.w);
      _e.set(0, h + Math.sin(t * 8 + f.ph) * 0.15, 0); _q.setFromEuler(_e); _s.setScalar(f.s); _m4.compose(_p.set(x, y, z), _q, _s); S.im.setMatrixAt(i, _m4);
    });
    S.im.instanceMatrix.needsUpdate = true;
  }
}
// a swimmer on a loop in a tank: centre, radii, depth band, speed (rad/s), phase
function swimmer(o, c, opts) {
  const { rx, rz, y0, y1, w, ph = rand(0, 6.28), wob = 0.3, tailF = 2.5, tailA = 0.35 } = opts;
  o.position.set(c[0], y0, c[1]); ROOT.add(o);
  let prev = null;
  ANIMALS.push({ o, update(t) {
    const a = ph + t * w, x = c[0] + Math.cos(a) * rx, z = c[1] + Math.sin(a) * rz, y = (y0 + y1) / 2 + (y1 - y0) / 2 * Math.sin(t * w * 1.7 + ph * 2);
    const dx = -Math.sin(a) * rx * w, dz = Math.cos(a) * rz * w, dy = (y1 - y0) / 2 * Math.cos(t * w * 1.7 + ph * 2) * w * 1.7;
    o.position.set(x, y, z); o.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)) * 0.8, Math.atan2(dx, dz), Math.sin(t * 0.6 + ph) * wob * 0.3, 'YXZ');
    const tl = o.userData.tail; if (tl) tl.rotation[o.userData.tailAxis] = Math.sin(t * tailF + ph) * tailA;
    if (o.userData.wings) o.userData.wings.forEach((g, k) => { g.rotation.z = (k ? -1 : 1) * Math.sin(t * 1.6 + ph) * 0.45; });
    void prev; prev = a;
  } });
  return o;
}

// ================================================================== building the oceanarium
function coral(x, y, z, s = 1) {
  const parts = [], C = [0xff6b6b, 0xffa94d, 0xf06595, 0xcc5de8, 0x63e6be, 0xffd43b];
  for (let i = 0; i < 6; i++) { const c = pick(C), a = rand(0, 6.28), r = rand(0, 0.6) * s; if (Math.random() < 0.5) parts.push(paint(new THREE.ConeGeometry(0.15 * s, rand(0.5, 1.2) * s, 6).translate(x + Math.cos(a) * r, y + 0.4 * s, z + Math.sin(a) * r), c)); else parts.push(ellipsoid(rand(0.2, 0.4) * s, rand(0.15, 0.3) * s, rand(0.2, 0.4) * s, c, x + Math.cos(a) * r, y + 0.15 * s, z + Math.sin(a) * r, 8)); }
  return parts;
}
function rocks(x0, x1, z0, z1, y, n, c = 0x6b6258, s = 1) { const p = []; for (let i = 0; i < n; i++) p.push(ellipsoid(rand(0.6, 1.6) * s, rand(0.4, 1.2) * s, rand(0.6, 1.6) * s, c, rand(x0, x1), y, rand(z0, z1), 7)); return p; }
let PENGUINS = [], BEARS = [], SQUID = null, JELLIES = [], ANGLER = null;
function build() {
  mats();
  G.scene.add(ROOT);
  const { hall, trop, shark, giant, north } = R;
  // ---- floors and roofs (nothing casts shadows inside: the galleries are lit)
  for (const r of Object.values(R)) {
    add(new THREE.BoxGeometry(r.x1 - r.x0, 0.2, r.z1 - r.z0), r === north ? M.dark : M.floor, (r.x0 + r.x1) / 2, Y0 + 0.02, (r.z0 + r.z1) / 2);
    add(new THREE.BoxGeometry(r.x1 - r.x0 + 0.6, 0.6, r.z1 - r.z0 + 0.6), M.facade, (r.x0 + r.x1) / 2, Y0 + r.h + 0.3, (r.z0 + r.z1) / 2);
  }
  // ---- outside walls
  wall(800, -1785, 800, -1665, 9, M.facade, [[-1701, -1679]]);                              // west (the main door)
  wall(800, -1665, 875, -1665, 9, M.facade); wall(875, -1665, 935, -1665, 11, M.facade);   // south
  wall(935, -1665, 935, -1615, 15, M.facade); wall(935, -1615, 985, -1615, 15, M.facade);  // round the great tank
  wall(985, -1785, 985, -1615, 15, M.facade); wall(800, -1785, 985, -1785, 18, M.facade);  // east, north
  wall(800, -1715, 840, -1715, 9, M.wall, [[805, 835]]);                                    // hall ↔ polar (the way out)
  wall(840, -1715, 875, -1715, 9, M.wall); wall(875, -1715, 935, -1715, 11, M.wall);
  wall(840, -1715, 840, -1702, 9, M.wall); wall(840, -1678, 840, -1665, 9, M.wall);       // hall ↔ tropical
  // the entrance canopy and the name over the door
  add(new THREE.BoxGeometry(6, 0.4, 26), M.facade, 796.5, Y0 + 4.6, -1690);
  signBoard(799.6, Y0 + 7.2, -1690, -Math.PI / 2, 22, 2.6, 'OCEANARIO BOREAL', 'TROPICS • SHARKS • GIANTS OF THE SEA • THE ABYSS • POLAR', '#1d4f6e');
  // ---- the hall: ticket desk, research desk, gift shop
  meshOf([box(6, 1.1, 1.2, 0x1d4f6e, 812, Y0 + 0.55, -1670), box(6, 1.1, 1.2, 0x2a9d8f, 812, Y0 + 0.55, -1710), box(1.2, 1.1, 8, 0xe9c46a, 836, Y0 + 0.55, -1690 - 14)], ROOT);
  signBoard(812, Y0 + 3.2, -1667.2, Math.PI, 6, 1.1, 'TAQUILLA', `ADULTS ${money(TICKET)} • OPEN ${OC_HOURS.open}:00–${OC_HOURS.close}:00`, '#1d4f6e');
  signBoard(812, Y0 + 3.2, -1712.8, 0, 6, 1.1, 'INVESTIGACIÓN', 'RESEARCH DESK • SUBMARINE SIGHTINGS', '#2a9d8f');
  // ---- 1. TRÓPICO: reef tanks north and south of the gallery
  for (const [z0, z1, gz] of [[-1715, -1702, -1702], [-1678, -1665, -1678]]) {
    waterBox(840.5, 874.5, z0, z1, Y0 + 0.6, Y0 + 4.2, 0x2fb5d8, 0.22);
    add(new THREE.BoxGeometry(34, 0.6, 13), new THREE.MeshStandardMaterial({ color: 0xe9dcb4, roughness: 1 }), 857.5, Y0 + 0.3, (z0 + z1) / 2);
    glassPane(840, gz, 875, gz, Y0 + 0.6, Y0 + 4.2);
    solid(840, 875, z0, z1, Y0 - 1, Y0 + 9);
    const cp = []; for (let x = 843; x < 873; x += 3.2) cp.push(...coral(x + rand(-1, 1), Y0 + 0.6, rand(z0 + 2, z1 - 2), rand(0.8, 1.4)));
    meshOf(cp, ROOT);
    add(new THREE.BoxGeometry(34, 4, 0.3), new THREE.MeshBasicMaterial({ color: 0x0f6f9a }), 857.5, Y0 + 2.6, gz === -1702 ? z0 + 0.2 : z1 - 0.2);   // the back wall: deep blue
  }
  school(60, [0xff7b00, 0xffffff, 0xff9f1c], [841, 874, -1714, -1703, Y0 + 0.9, Y0 + 3.8], 1, 1);      // clownfish
  school(45, [0x1c64d6, 0x2b8cff, 0xffd23f], [841, 874, -1677, -1666, Y0 + 0.9, Y0 + 3.8], 1.3, 0.8);  // blue and yellow tangs
  school(25, [0xffd23f, 0x5ac8fa, 0x111111], [841, 874, -1714, -1703, Y0 + 1.2, Y0 + 3.6], 1.7, 0.6);  // angelfish
  signBoard(842, Y0 + 5.6, -1690, Math.PI / 2, 8, 1.2, '1 • TRÓPICO', 'CORAL REEFS OF THE WARM SEAS', '#e76f51');
  // ---- 2. TIBURONES: the shark tank and its tunnel
  waterBox(875.3, 934.7, -1714.7, -1665.3, Y0 + 0.4, Y0 + 10.5, 0x1d6fa0, 0.3);
  add(new THREE.BoxGeometry(60, 0.2, 50), new THREE.MeshStandardMaterial({ color: 0xcdbf98, roughness: 1 }), 905, Y0 + 0.08, -1690);
  meshOf(rocks(877, 933, -1713, -1695, Y0 + 0.4, 14, 0x5d5a55, 1.4).concat(rocks(877, 933, -1685, -1667, Y0 + 0.4, 14, 0x5d5a55, 1.4)), ROOT);
  tunnel('x', 875, 935, TUN.z);
  glassPane(875, -1715, 875, TUN.z - TUN.r, Y0, Y0 + 9); glassPane(875, TUN.z + TUN.r, 875, -1665, Y0, Y0 + 9);   // the tank's west face, seen from the reef gallery
  solid(875, 935, -1715, TUN.z - TUN.r, Y0 - 1, Y0 + 11); solid(875, 935, TUN.z + TUN.r, -1665, Y0 - 1, Y0 + 11); solid(875, 935, TUN.z - TUN.r, TUN.z + TUN.r, Y0 + 3.3, Y0 + 11);
  for (let i = 0; i < 5; i++) swimmer(sharkModel(rand(2.6, 3.4)), [905, -1690], { rx: rand(18, 26), rz: rand(12, 20), y0: Y0 + rand(3.6, 5), y1: Y0 + rand(6, 9.5), w: rand(0.07, 0.11) * (i % 2 ? 1 : -1), tailF: 3 });
  for (let i = 0; i < 2; i++) swimmer(rayModel(rand(2, 2.6)), [905, i ? -1702 : -1678], { rx: 22, rz: 6, y0: Y0 + 0.8, y1: Y0 + 1.6, w: 0.06 * (i ? 1 : -1) });
  school(40, [0xc0c8d0, 0xdfe6ea], [880, 930, -1712, -1668, Y0 + 3.6, Y0 + 9.6], 2.2, 0.5);
  signBoard(877, Y0 + 3.9, TUN.z, Math.PI / 2, 5, 0.9, '2 • TIBURONES', 'WALK UNDER THE SHARKS', '#1d4f6e');
  // ---- 3. GIGANTES: the great tank, the dome, the tunnel on through it
  waterBox(935.3, 984.7, -1784.7, -1615.3, Y0 + 0.4, Y0 + 14.5, 0x16628f, 0.34);
  add(new THREE.BoxGeometry(50, 0.2, 170), new THREE.MeshStandardMaterial({ color: 0x9fa7a0, roughness: 1 }), 960, Y0 + 0.08, -1700);
  meshOf(rocks(937, 983, -1783, -1617, Y0 + 0.4, 26, 0x4a4f55, 2.2), ROOT);
  tunnel('x', 935, TUN.dome.x - TUN.dome.r + 1, TUN.z);
  glassPane(935, -1715, 935, TUN.z - TUN.r, Y0, Y0 + 11, false); glassPane(935, TUN.z + TUN.r, 935, -1665, Y0, Y0 + 11, false);   // between the shark tank and the great tank
  { const d = TUN.dome, g = new THREE.SphereGeometry(d.r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2); const m = add(g, M.glass, d.x, Y0, d.z); m.renderOrder = 3; add(new THREE.CylinderGeometry(d.r, d.r, 0.14, 32), M.carpet, d.x, Y0 + 0.2, d.z); add(new THREE.TorusGeometry(d.r, 0.12, 6, 40), M.dark, d.x, Y0 + 0.1, d.z).rotation.x = Math.PI / 2; }
  tunnel('z', TUN.wz - TUN.r, TUN.dome.z - TUN.dome.r + 1, TUN.nx);
  tunnel('x', 935, TUN.nx + TUN.r, TUN.wz);
  // the great tank is solid except the corridors (west tunnel, dome, north tunnel, the tunnel back west)
  const d = TUN.dome, r = TUN.r, hh = Y0 + 15;
  solid(935, 985, d.z + d.r, -1615, Y0 - 1, hh);                         // south of the dome
  solid(d.x + d.r, 985, -1785, d.z + d.r, Y0 - 1, hh);                  // east of the dome and the north tunnel
  solid(935, d.x - d.r, TUN.z + r, d.z + d.r, Y0 - 1, hh); solid(935, d.x - d.r, d.z - d.r, TUN.z - r, Y0 - 1, hh);
  solid(935, TUN.nx - r, TUN.wz + r, d.z - d.r, Y0 - 1, hh); solid(TUN.nx + r, d.x + d.r, TUN.wz - r, d.z - d.r, Y0 - 1, hh);
  solid(935, d.x + d.r, -1785, TUN.wz - r, Y0 - 1, hh);
  solid(935, d.x + d.r, TUN.wz - r, d.z + d.r, Y0 + 3.3, hh);            // over the tunnels
  for (let i = 0; i < 2; i++) swimmer(orcaModel(rand(6.5, 7.5)), [960, -1700], { rx: 16, rz: 70, y0: Y0 + 4, y1: Y0 + 12, w: 0.045 * (i ? 1 : -1), ph: i * 3, tailF: 1.6, tailA: 0.25 });
  for (let i = 0; i < 3; i++) swimmer(belugaModel(rand(4, 4.8)), [962, -1700], { rx: 12, rz: 55, y0: Y0 + 3, y1: Y0 + 9, w: rand(0.05, 0.07) * (i % 2 ? 1 : -1), tailF: 1.8, tailA: 0.25 });
  swimmer(whaleSharkModel(9), [960, -1700], { rx: 14, rz: 66, y0: Y0 + 8, y1: Y0 + 12.5, w: 0.028, tailF: 1.1, tailA: 0.2, wob: 0.1 });
  school(80, [0xb8c4cc, 0x8aa0ad], [937, 983, -1780, -1620, Y0 + 3, Y0 + 13], 2.6, 0.35);
  signBoard(d.x, Y0 + 3.4, d.z + d.r - 0.4, Math.PI, 4.5, 0.8, '3 • GIGANTES', 'ORCAS • BELUGAS • WHALE SHARK', '#16628f');
  // ---- 4. ABISMO (east half of the north wing): dark hall, the squid, jellies, the anglerfish
  wall(935, -1785, 935, -1715, 18, M.dark, [[TUN.wz - r, TUN.wz + r], [-1748, -1720]], 0.5);   // the tunnel arrives; a window into the great tank
  glassPane(935, -1748, 935, -1720, Y0, Y0 + 12, true);
  wall(870, -1785, 870, -1748, 18, M.dark);                                                       // abyss ↔ polar (open to the south)
  add(new THREE.BoxGeometry(65, 17.6, 0.3), M.dark, 902.5, Y0 + 8.8, -1715.4);
  waterBox(878.3, 931.7, -1784.7, -1766.3, Y0 + 0.3, Y0 + 15.5, 0x061a2e, 0.5);
  glassPane(878, -1766, 932, -1766, Y0, Y0 + 15.5); solid(878, 932, -1785, -1766, Y0 - 1, Y0 + 18);
  meshOf(rocks(879, 931, -1784, -1772, Y0 + 0.3, 10, 0x22262b, 1.8), ROOT);
  SQUID = squidModel(12); SQUID.position.set(905, Y0 + 8, -1776); ROOT.add(SQUID);
  for (const jx of [883, 902, 921]) {
    waterBox(jx - 1.6, jx + 1.6, -1736.6, -1733.4, Y0 + 0.6, Y0 + 5, 0x0a2540, 0.45);
    add(new THREE.CylinderGeometry(1.7, 1.7, 0.6, 20), M.dark, jx, Y0 + 0.3, -1735); add(new THREE.CylinderGeometry(1.7, 1.7, 0.4, 20), M.dark, jx, Y0 + 5.2, -1735);
    add(new THREE.CylinderGeometry(1.62, 1.62, 4.4, 24, 1, true), M.glass, jx, Y0 + 2.8, -1735).renderOrder = 3;
    solid(jx - 1.7, jx + 1.7, -1736.7, -1733.3, Y0 - 1, Y0 + 5.4);
    for (let k = 0; k < 5; k++) { const j = jellyModel(pick([0x9b5de5, 0x00f5d4, 0xf15bb5, 0x5ac8fa])); j.position.set(jx + rand(-0.8, 0.8), Y0 + rand(1.6, 4.4), -1735 + rand(-0.8, 0.8)); j.userData.ph = rand(0, 6); j.userData.y0 = j.position.y; ROOT.add(j); JELLIES.push(j); }
  }
  waterBox(886, 904, -1720.6, -1716, Y0 + 0.6, Y0 + 3, 0x030b14, 0.6); glassPane(886, -1720.6, 904, -1720.6, Y0 + 0.6, Y0 + 3); solid(886, 904, -1720.6, -1715, Y0 - 1, Y0 + 3.2);
  ANGLER = anglerModel(); ANGLER.position.set(895, Y0 + 1.7, -1718.4); ANGLER.scale.setScalar(1.6); ROOT.add(ANGLER);
  signBoard(902.5, Y0 + 6.5, -1716, Math.PI, 10, 1.3, '4 • ABISMO', 'THE GIANT SQUID • LIGHTS OF THE DEEP', '#061a2e');
  // ---- 5. POLAR: bears (west) and penguins (east), a solid wall between them; glass fronts show their pools underwater
  const ice = new THREE.MeshStandardMaterial({ color: 0xf4f8fb, roughness: 0.6 }), rockM = new THREE.MeshStandardMaterial({ color: 0x8a8f95, roughness: 0.95 });
  // bears: rocky land 2.5 m up at the back, a deep pool in front of the glass
  add(new THREE.BoxGeometry(33, 2.5, 13), rockM, 819.5, Y0 + 1.25, -1778.5);
  meshOf(rocks(804, 835, -1784, -1773, Y0 + 2.5, 10, 0xe8eef2, 1.5), ROOT);
  waterBox(803.3, 835.7, -1772, -1760.3, Y0 + 0.3, Y0 + 2.3, 0x2b7da8, 0.35);
  glassPane(803, -1760, 836, -1760, Y0, Y0 + 5.5); solid(803, 836, -1785, -1760, Y0 - 1, Y0 + 9);
  add(new THREE.BoxGeometry(6, 9, 25), M.wall, 839, Y0 + 4.5, -1772.5); solid(836, 842, -1785, -1760, Y0 - 1, Y0 + 9);   // the dividing wall
  // penguins: an ice shelf at the back, a pool, the same arrangement
  add(new THREE.BoxGeometry(26, 1.6, 11), ice, 855, Y0 + 0.8, -1779.5);
  waterBox(842.3, 867.7, -1774, -1760.3, Y0 + 0.3, Y0 + 1.5, 0x3a9fc8, 0.35);
  glassPane(842, -1760, 868, -1760, Y0, Y0 + 4.5); solid(842, 868, -1785, -1760, Y0 - 1, Y0 + 9);
  wall(803, -1785, 803, -1760, 9, M.wall); wall(868, -1785, 868, -1760, 9, M.wall);
  signBoard(836, Y0 + 7, -1759.6, 0, 10, 1.3, '5 • POLAR', 'POLAR BEARS ← | → PENGUINS', '#457b9d');
  for (let i = 0; i < 2; i++) { const b = bearModel(); b.position.set(810 + i * 14, Y0 + 2.5, -1779); ROOT.add(b); BEARS.push({ o: b, x0: 806, x1: 833, mode: 'walk', t: 0, tx: 820, tz: -1779, ph: i * 2 }); }
  for (let i = 0; i < 18; i++) { const p = penguinModel(); p.position.set(rand(844, 866), Y0 + 1.6, rand(-1784, -1776)); p.rotation.y = rand(0, 6.28); ROOT.add(p); PENGUINS.push({ o: p, mode: 'stand', t: rand(2, 8), tx: 0, tz: 0, ph: rand(0, 6) }); }
  // a reef-fish school in the penguin pool? No: polar pools hold the animals only.
  // ---- the outdoor plaza: benches, a marina sign
  signBoard(830, Y0 + 3, -1640, -Math.PI / 2, 8, 1.3, 'MARINA SUBMARINA →', 'SUBMARINE RENTALS • SALES • TOURS', '#0f6f73');
  G.ocMap = true;
}

// ================================================================== animal behaviour
function updateAnimals(t, dt) {
  for (const a of ANIMALS) a.update(t, dt);
  updateSchools(t);
  // the giant squid: hangs in the dark, turns slowly, arms curling
  if (SQUID) {
    SQUID.position.set(905 + Math.sin(t * 0.05) * 16, Y0 + 8 + Math.sin(t * 0.09) * 3, -1776 + Math.sin(t * 0.07) * 3);
    SQUID.rotation.set(0.2 * Math.sin(t * 0.08), Math.PI / 2 + Math.sin(t * 0.05) * 1.2, 0, 'YXZ');
    for (const arm of SQUID.userData.arms) arm.chain.forEach((g, k) => { if (k === 0) return; g.rotation.x = Math.sin(t * 0.8 + k * 0.6 + arm.a) * (arm.tent ? 0.12 : 0.22); g.rotation.y = Math.cos(t * 0.6 + k * 0.5 + arm.a) * (arm.tent ? 0.1 : 0.18); });
  }
  for (const j of JELLIES) { const p = Math.sin(t * 1.4 + j.userData.ph); j.userData.bell.scale.set(1 + 0.15 * p, 1 - 0.18 * p, 1 + 0.15 * p); j.position.y = j.userData.y0 + Math.sin(t * 0.3 + j.userData.ph) * 0.5; }
  if (ANGLER) { ANGLER.rotation.y = Math.sin(t * 0.2) * 0.6; ANGLER.userData.lure.material.emissiveIntensity = 1.5 + Math.sin(t * 2) * 1.0; }
  // polar bears: amble about the rocks, now and then a swim along the glass
  for (const b of BEARS) {
    b.t -= dt;
    if (b.t <= 0) { b.mode = Math.random() < 0.35 ? 'swim' : Math.random() < 0.5 ? 'walk' : 'rest'; b.t = rand(8, 20); b.tx = rand(b.x0, b.x1); b.tz = b.mode === 'swim' ? rand(-1770, -1763) : rand(-1783, -1775); }
    const o = b.o, dx = b.tx - o.position.x, dz = b.tz - o.position.z, d = Math.hypot(dx, dz);
    const inPool = o.position.z > -1771.5, yT = inPool ? Y0 + 0.4 : Y0 + 2.5;
    o.position.y += (yT - o.position.y) * Math.min(1, dt * 1.5);
    if (b.mode !== 'rest' && d > 0.5) { const sp = b.mode === 'swim' ? 1.1 : 0.8; o.position.x += dx / d * sp * dt; o.position.z += dz / d * sp * dt; o.rotation.y += (Math.atan2(dx, dz) - o.rotation.y) * Math.min(1, dt * 2); }
    const step = b.mode === 'rest' || d <= 0.5 ? 0 : 1;
    o.userData.legs.forEach((g, k) => { g.rotation.x = step * Math.sin(t * (b.mode === 'swim' ? 3 : 4) + (k % 2 ? Math.PI : 0) + (k > 1 ? Math.PI / 2 : 0)) * 0.5; });
    o.rotation.x = inPool ? 0.15 : 0;
  }
  // penguins: stand, waddle, dive in, swim fast laps, climb out
  for (const p of PENGUINS) {
    const o = p.o; p.t -= dt;
    if (p.t <= 0) {
      if (p.mode === 'swim') { p.mode = 'walk'; p.tx = rand(844, 866); p.tz = rand(-1784, -1776); o.position.y = Y0 + 1.6; o.rotation.x = 0; }
      else if (Math.random() < 0.3) { p.mode = 'swim'; p.t = rand(8, 16); }
      else { p.mode = Math.random() < 0.5 ? 'walk' : 'stand'; p.tx = rand(844, 866); p.tz = rand(-1784, -1776); }
      if (p.mode !== 'swim') p.t = rand(3, 9);
    }
    if (p.mode === 'swim') {
      const a = t * 0.9 + p.ph; o.position.set(855 + Math.cos(a) * 10, Y0 + 0.9 + Math.sin(t * 2 + p.ph) * 0.3, -1767 + Math.sin(a) * 4.5);
      o.rotation.set(Math.PI / 2 - 0.2, Math.atan2(-Math.sin(a) * 10, Math.cos(a) * 4.5), 0, 'YXZ');
      o.userData.flip.forEach((g, k) => { g.rotation.z = (k ? -1 : 1) * (0.6 + Math.sin(t * 10 + p.ph) * 0.5); });
    } else {
      const dx = p.tx - o.position.x, dz = p.tz - o.position.z, d = Math.hypot(dx, dz);
      if (p.mode === 'walk' && d > 0.2) { o.position.x += dx / d * 0.45 * dt; o.position.z += dz / d * 0.45 * dt; o.rotation.y = Math.atan2(dx, dz); o.rotation.z = Math.sin(t * 9 + p.ph) * 0.12; }
      else o.rotation.z = 0;
      o.userData.flip.forEach((g, k) => { g.rotation.z = (k ? -1 : 1) * 0.15; });
    }
  }
}

// ================================================================== tickets, desks, visitors, staff
function ticketMenu() {
  menu('OCEANARIO BOREAL', `TAQUILLA • OPEN ${OC_HOURS.open}:00–${OC_HOURS.close}:00`, [
    { name: 'Entry ticket (all five galleries)', note: hasTicket() ? 'you have one' : `valid until ${OC_HOURS.close}:00`, price: TICKET, kind: 'custom', buy: () => { if (hasTicket()) { UI.notify('🎟️ Your ticket is still valid.', 2500); return false; } const m = gameClock().mins, c = OC_HOURS.close * 60; OC_ST.ticketExp = nowMin() + (m < c ? c - m : 1440 - m + c); OC_ST.visits++; UI.notify('🐋 Welcome to the Oceanario Boreal! The route starts in the reef gallery, straight ahead.', 4500); } },
    { name: 'Annual membership', note: OC_ST.annual ? 'member' : 'unlimited visits', price: 160, kind: 'custom', buy: () => { if (OC_ST.annual) return false; OC_ST.annual = true; UI.notify('🐋 Annual member: walk straight in, any day.', 3500); } },
    { name: 'Feeding times', price: 0, kind: 'custom', buy: () => { UI.notify('🦈 Sharks 11:00 • 🐧 Penguins 13:00 • 🐋 The great tank 16:00. Ask at the research desk about the submarine sightings programme.', 7000); return false; } },
  ], [812, -1673.5], { greet: [] });
}
const SPECIES = { humpback: ['Humpback whale', 400], orca: ['Wild orca pod', 350], squid: ['Giant squid (wild!)', 2500], wreck: ['The wreck of the Estrella Polar', 300], vents: ['Hydrothermal vents', 900], kelp: ['Kelp forest', 120], sealion: ['Sea lion colony', 200], trench: ['Bottom of the Fosa Boreal', 1500] };
export { SPECIES };
function researchMenu() {
  const owed = Object.keys(OC_ST.seen).filter((k) => !OC_ST.paid[k] && SPECIES[k]);
  const total = owed.reduce((n, k) => n + SPECIES[k][1], 0);
  menu('RESEARCH DESK', 'OCEANARIO BOREAL • SUBMARINE SIGHTINGS PROGRAMME', [
    { name: 'Report your sightings', note: owed.length ? owed.map((k) => SPECIES[k][0]).join(', ') : 'nothing new to report', price: 0, tag: total ? money(total) : '—', kind: 'custom', buy: () => { if (!owed.length) { UI.notify('🔬 Nothing new. Take a submarine out: the Marina Submarina is on the quay.', 4000); return false; } for (const k of owed) OC_ST.paid[k] = true; G.money += total; SFX.cash && SFX.cash(); UI.notify(`🔬 The researchers log ${owed.length} sighting${owed.length > 1 ? 's' : ''}. Paid <b>${money(total)}</b>.`, 5000); return false; } },
    { name: 'What are you looking for?', price: 0, kind: 'custom', buy: () => { const left = Object.keys(SPECIES).filter((k) => !OC_ST.seen[k]).map((k) => SPECIES[k][0]); UI.notify(`🔬 "${left.length ? `Still on our list: ${left.join(', ')}.` : 'You have found everything on our list. Remarkable.'} The Fosa Boreal trench lies east of the island, 600 m deep. Only an Abyss-class sub goes to the bottom."`, 9000); return false; } },
  ], [812, -1708.5], { greet: [] });
}
function giftMenu() {
  menu('TIENDA DEL OCEANARIO', 'GIFTS', [
    { name: 'Orca plush', price: 24, kind: 'custom', buy: () => { UI.notify('🐋 A plush orca. Very soft.', 2500); } },
    { name: 'Oceanario hoodie (navy)', price: 45, kind: 'custom', buy: () => { const pl = P(); recolor(pl, { ...pl.look, top: 'hoodie', shirt: 0x1d4f6e }); UI.notify('🧥 Warm, and it says OCEANARIO BOREAL.', 2500); } },
    { name: 'Penguin beanie', price: 18, kind: 'custom', buy: () => { const pl = P(); recolor(pl, { ...pl.look, hat: 'beanie', hatC: 0x15181c }); UI.notify('🐧 Beanie with a penguin face.', 2500); } },
  ], [834.5, -1704], { greet: [] });
}
const ROUTE = [[796, -1690], [820, -1690], [850, -1690, 'photo'], [866, -1690, 'talk'], [882, -1690], [905, -1690, 'photo'], [928, -1690], [951, -1690, 'photo'], [952, -1702], [952, -1730, 'photo'], [952, -1760], [940, -1760], [920, -1752, 'photo'], [903, -1760, 'photo'], [893, -1742, 'talk'], [895, -1724, 'photo'], [872, -1742], [855, -1752, 'photo'], [820, -1756, 'photo'], [820, -1726], [820, -1690], [796, -1690], [774, -1640]];
const VIS = [], STAFF = [];
function spawnVisitor() {
  const q = new Person('ped', 772 + rand(-3, 3), -1638 + rand(-3, 3));
  q.noRecycle = true; q.ocV = true; q.i = 0; q.wait = 0; q.noFreeze = false;
  q.task = (p, dt) => {
    if (G.time < p.wait) { p.speed = 0; return; }
    const w = ROUTE[p.i];
    if (!w) { p.remove(); return; }
    if (p.goTo(w[0] + (p.jx ??= rand(-1, 1)), w[1] + (p.jz ??= rand(-1, 1)), 1.1, dt, 6) < 0.8) {
      p.pose = null; p.jx = p.jz = undefined;
      if (w[2] && Math.random() < 0.7) { p.pose = w[2]; p.wait = G.time + rand(4, 12); }
      p.i++;
    }
  };
  VIS.push(q);
}
function buildStaff() {
  const uni = { shirt: 0x1d4f6e, pants: 0x1d2b3a, hat: 'beanie', hatC: 0x1d4f6e };
  for (const [x, z, fx, fz] of [[812, -1668.5, 812, -1680], [812, -1711.5, 812, -1700], [837.6, -1704, 830, -1704], [949, -1690, 952, -1695]]) {
    const s = new Person('ped', x, z); recolor(s, { ...s.look, ...uni }); s.winter = true; s.noRecycle = true;
    s.task = (p, dt) => { if (Math.hypot(p.pos.x - x, p.pos.z - z) > 0.6) p.goTo(x, z, 1.1, dt, 5); else { p.speed = 0; p.face(fx, fz, dt, 3); } };
    STAFF.push(s);
  }
}

// ================================================================== init / update
let built = false, near = false, spawnT = 0, feedNote = -1;
export function initOceanarium() {
  if (built) return; built = true;
  build();
  kiosk(812, -1673.5, '', ticketMenu, 2.6);
  Object.defineProperty(G.kiosks[G.kiosks.length - 1], 'label', { get: () => (ocOpen() ? `🐋 Oceanario Boreal: ${hasTicket() ? 'your ticket is valid' : `buy a ticket (${money(TICKET)})`}` : `🐋 Oceanario Boreal: closed (opens at ${OC_HOURS.open}:00)`) });
  kiosk(812, -1708.5, '🔬 Research desk: report submarine sightings', researchMenu, 2.6);
  kiosk(834.5, -1704, '🛍️ Oceanario gift shop', giftMenu, 2.6);
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'oceanario', get: () => ({ annual: OC_ST.annual, visits: OC_ST.visits, seen: OC_ST.seen, paid: OC_ST.paid, records: OC_ST.records, salvage: OC_ST.salvage }), set: (v) => { if (v) Object.assign(OC_ST, v, { ticketExp: -1 }); } });
  G.ocDbg = { R, VIS, STAFF, ANIMALS, PENGUINS, BEARS, OC_ST };
}
export function updateOceanarium(dt) {
  if (!built) return;
  const pl = P(), pp = pl.vehicle ? pl.vehicle.pos : pl.pos;
  const d = Math.hypot(pp.x - 890, pp.z - 1700 * -1);
  ROOT.visible = d < 900;
  if (d > 700) { if (near) { near = false; for (const q of [...VIS]) if (!q.removed) q.remove(); VIS.length = 0; } return; }
  if (!near) { near = true; if (!STAFF.length) buildStaff(); }
  updateAnimals(G.time, dt);
  // the galleries need a ticket (staff walk the player back to the hall)
  if (!pl.vehicle && inGalleries(pl.pos.x, pl.pos.z) && pl.pos.y < Y0 + 4) {
    if (!ocOpen()) { pl.pos.set(796, Y0, -1690); UI.notify('🐋 The Oceanario is closed. It opens at 9:00.', 3000); }
    else if (!hasTicket()) { const [x, z] = collideCircle(G.static, 826, -1690, 0.4, Y0, 1.7); pl.pos.set(x, groundY(x, z, Y0 + 3), z); UI.notify('🎟️ "Ticket, please!" The desk is just behind you.', 3000); }
  }
  // visitors through the day
  for (let i = VIS.length - 1; i >= 0; i--) if (VIS[i].removed || VIS[i].dead) VIS.splice(i, 1);
  spawnT -= dt;
  if (ocOpen() && spawnT <= 0 && VIS.length < 22) { spawnT = rand(5, 12); spawnVisitor(); }
  // feeding times: the animals gather where people can see them
  const h = gameClock().h, m = gameClock().m;
  if (m < 2 && [11, 13, 16].includes(h) && feedNote !== h && Math.hypot(pp.x - 890, pp.z + 1700) < 140) { feedNote = h; UI.notify(h === 11 ? '🦈 Shark feeding in the tunnel!' : h === 13 ? '🐧 Penguin feeding in the polar gallery!' : '🐋 Feeding time in the great tank: the orcas come right up to the dome!', 5000); }
}
export { ROOT as OC_ROOT, ellipsoid, fin, group, mergeG, M as OC_MATS };
