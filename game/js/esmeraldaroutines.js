// Isla Esmeralda: daily routines for the people on the island's three street grids:
// Villa Esmeralda (the old town around the plaza), Puerto Real (the capital) and the Costa Esmeralda hotel strip.
//
// Ordinary pedestrians near the player are given a life: a home (a town house, an apartment door, staff quarters
// in a hotel), often a job with shift hours, a wake-up time and a bedtime. Through the day they:
//  - leave home in the morning and walk to work (they go in and stay inside until the shift ends); market sellers
//    and the café barista work in the open; commuters walk to the bus stop and ride the Línea 1 bus away
//  - take a lunch break, run errands in the shops, sit on benches, meet friends and chat in the plaza, browse the
//    market, have a coffee on the Malecón, stroll the Paseo Marítimo, visit the museum, go to evening mass at Santa
//    María del Mar (and to Sunday mass), take a siesta in Villa Esmeralda, play at the casino at night
//  - walk home at bedtime and go in; at dawn they come out of the same door
// Navigation stays on the sidewalk rings and crosses the street to the next block near the corners.
// Bus riders who get off at a stop in one of these areas join in (going to work or sightseeing, then back to the bus).
// What someone is doing is kept on ped.doing, which the talk window passes on (Claude context + the offline replies).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, pick } from './game.js';
import { blocks, blockAt, ringPoint, nearestRingS } from './world.js';
import { ES_SPOTS, esHeight } from './esmeralda.js';
import { VEN } from './esmeraldavenues.js';
import { CAP_SPOTS } from './esmeraldacap.js';
import { BOARDWALK as BW } from './esmeraldacoastdata.js';

const MAX = 42;                       // people on a routine at once (all near the player)
const ADOPT_D = 220, DROP_D = 280;    // Manhattan distances from the player; main.js freezes people past 300 m
const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const nowMin = () => 540 + G.time + (G.clockOffset || 0);              // absolute game minutes (1 real s = 1 game min)
const hourNow = () => (((nowMin() / 60) % 24) + 24) % 24;
const dayNo = () => Math.floor(nowMin() / 1440);
const isSunday = () => dayNo() % 7 === 0;
const weekday = () => dayNo() % 7 !== 0 && dayNo() % 7 !== 6;
// a CD Esmeralda home match from 50 min before kick-off to 1 h after (esmeraldavenueslife.js keeps the fixtures)
function matchSoon() {
  const D = G.esVenuesDbg; if (!D || !D.kickoffsOn) return null;
  const n = nowMin();
  for (const ko of [...D.kickoffsOn(dayNo() - 1), ...D.kickoffsOn(dayNo())]) if (n > ko - 100 && n < ko + 60) return ko;
  return null;
}
const inWin = (h, a, b) => { a = ((a % 24) + 24) % 24; b = ((b % 24) + 24) % 24; return a <= b ? h >= a && h < b : h >= a || h < b; };
const untilHour = (hh) => { const n = nowMin(); let m = (((hh * 60 - (n % 1440)) % 1440) + 1440) % 1440; if (m < 0.5) m = 1440; return n + m; };
// a stable random number per person and purpose, so a person keeps their home, job and habits when met again
function hr(id, k) {
  let t = (Math.imul(id + 1, 2654435761) ^ Math.imul(k + 7, 40503)) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x45d9f3b) >>> 0; t = Math.imul(t ^ (t >>> 16), 0x45d9f3b) >>> 0;
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}
const rnd = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ the three areas and their street graph
const CL = {
  town: { name: 'Villa Esmeralda', blocks: [] },
  cap: { name: 'Puerto Real', blocks: [] },
  coast: { name: 'the Costa Esmeralda', blocks: [] },
};
function clusterOf(b) {
  if (!b || b.island !== 'es' || !b.ring) return null;
  if (b.cz < -540) return 'coast';
  if (b.cz > -250 && b.cz < -40) return 'cap';
  if (b.cx > -660 && b.cx < -470 && b.cz > -480 && b.cz < -300) return 'town';
  return null;
}
function ringNormal(b, s) {
  const r = b.ring, w = r.x1 - r.x0, h = r.z1 - r.z0;
  s = ((s % r.len) + r.len) % r.len;
  return s < w ? [0, -1] : s < w + h ? [1, 0] : s < 2 * w + h ? [0, 1] : [-1, 0];
}
// Some sidewalk rings run straight through a wall (the town shop fronts sit on the ring line), so the walking line is
// pushed out toward the kerb wherever the ring itself is blocked: rp() is the ring point actually walked.
const boxesNear = (x0, x1, z0, z1) => G.static.boxes.filter((b) => b.maxX > x0 && b.minX < x1 && b.maxZ > z0 && b.minZ < z1);
function freeAt(x, z, list = G.static.boxes) {
  const y = esHeight(x, z), r = 0.42;
  return !list.some((b) => x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ && b.maxY > y + 0.3 && b.minY < y + 1.8);
}
function buildOffsets(b) {
  const n = Math.ceil(b.ring.len), off = new Float32Array(n), near = boxesNear(b.minX - 3, b.maxX + 3, b.minZ - 3, b.maxZ + 3);
  for (let i = 0; i < n; i++) {
    const [x, z] = ringPoint(b, i), [nx, nz] = ringNormal(b, i);
    off[i] = [0, 0.9, 1.4, 1.8, 2.4, 3.0].find((o) => freeAt(x + nx * o, z + nz * o, near)) ?? 0;   // 2.4 / 3.0: a building to the kerb, walk the gutter
  }
  // widen each pushed-out stretch by a metre on both sides so people step out before the wall, not into it
  const o2 = Float32Array.from(off);
  for (let i = 0; i < n; i++) for (const d of [-1, 1]) o2[i] = Math.max(o2[i], off[(i + d + n) % n]);
  b.rtOff = o2;
}
function rp(b, s) {
  const [x, z] = ringPoint(b, s);
  if (!b.rtOff) return [x, z];
  const L = b.ring.len, i = Math.floor((((s % L) + L) % L)) % b.rtOff.length, o = b.rtOff[i];
  if (!o) return [x, z];
  const [nx, nz] = ringNormal(b, s);
  return [x + nx * o, z + nz * o];
}
function clearLine(x0, z0, x1, z1) {   // a straight walk across the street with no lamp post or bin in the way
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5), near = boxesNear(Math.min(x0, x1) - 1, Math.max(x0, x1) + 1, Math.min(z0, z1) - 1, Math.max(z0, z1) + 1);
  for (let i = 1; i < n; i++) if (!freeAt(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, near)) return false;
  return true;
}
function addLink(a, b, s, ls) {
  const [ax, az] = rp(a, s), [bx, bz] = rp(b, ls);
  const blocked = !clearLine(ax, az, bx, bz);     // kept only as a last resort (costly) so no block is cut off
  const L = a.rtLinks.get(b) || a.rtLinks.set(b, []).get(b);
  if (!L.some((c) => Math.abs(c.s - s) < 1)) L.push({ s, ls, land: rp(b, ls), blocked });
}
// crossings: from points near each corner, look straight out across the street for the next block of the same area
function buildGraph() {
  for (const b of blocks) { const c = clusterOf(b); if (!c) continue; b.rtC = c; b.rtLinks = new Map(); CL[c].blocks.push(b); buildOffsets(b); }
  for (const k in CL) for (const b of CL[k].blocks) {
    const r = b.ring, w = r.x1 - r.x0, h = r.z1 - r.z0;
    for (const c of [0, w, w + h, 2 * w + h]) for (const off of [-5, -3, 3, 5]) {
      const s = (((c + off) % r.len) + r.len) % r.len;
      const [x, z] = ringPoint(b, s), [nx, nz] = ringNormal(b, s);
      for (let d = 4; d <= 30; d += 2) {
        const qx = x + nx * d, qz = z + nz * d, nb = blockAt(qx, qz);
        if (!nb) continue;
        if (nb !== b && nb.rtC === k) {
          const ls = nearestRingS(nb, qx, qz), land = ringPoint(nb, ls);
          if (Math.hypot(land[0] - x, land[1] - z) < 32) { addLink(b, nb, s, ls); addLink(nb, b, ls, s); }
        }
        break;
      }
    }
  }
}
// next block on the way to `to` (breadth-first, cached per destination)
function nextHop(from, to) {
  if (!to.rtNext) {
    const nx = new Map([[to, to]]), q = [to], list = CL[to.rtC].blocks;
    while (q.length) { const cur = q.shift(); for (const u of list) if (!nx.has(u) && u.rtLinks.has(cur)) { nx.set(u, cur); q.push(u); } }
    to.rtNext = nx;
  }
  return to.rtNext.get(from) || null;
}
function nearestBlock(cl, x, z) {
  const b0 = blockAt(x, z); if (b0 && b0.rtC === cl) return b0;
  let best = null, bd = 1e9;
  for (const b of CL[cl].blocks) { const r = b.ring, dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1), d = Math.hypot(dx, dz); if (d < bd) { bd = d; best = b; } }
  return best;
}
const anchor = (cl, x, z) => { const b = nearestBlock(cl, x, z); return b ? { b, s: nearestRingS(b, x, z) } : null; };
const ringDist = (b, s0, s1) => { const L = b.ring.len, d = (((s1 - s0) % L) + L) % L; return Math.min(d, L - d); };

// ------------------------------------------------------------------ places
const SEATS = { town: [], cap: [], coast: [] };     // {x, z, f:[fx, fz], h, label, who}
const CHATS = { town: [], cap: [], coast: [] };     // {x, z, label, who:[3]}
const STANDS = { vendor: [], customer: [], barista: [], rail: [] };   // {x, z, h, who}
const DOORS = { hotels: [] };                       // {name, cl, x, z, b, s, via}
const SHOPS = { town: [], cap: [], coast: [] };
const STOPS = { town: [], cap: [], coast: [] };
const HOMES = { town: [] };
function door(cl, name, x, z, maxIn = 9) {
  const a = anchor(cl, x, z); if (!a) return null;
  const [rx, rz] = ringPoint(a.b, a.s), far = Math.hypot(x - rx, z - rz);
  return { name, cl, x, z, b: a.b, s: a.s, via: far > 0.6 && far < maxIn ? [[x, z]] : [] };
}
const headingOf = (fx, fz) => Math.atan2(fx, fz);
function seat(cl, x, z, fx, fz, label) {
  const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
  SEATS[cl].push({ x, z, f: [fx, fz], h: headingOf(fx, fz), label, who: null });
}

// four benches round the fountain in the Villa Esmeralda plaza (the spots existed, the benches did not) and stools
// at the café tables on the Malecón
function buildProps() {
  const teak = new THREE.MeshStandardMaterial({ color: 0x7a5534, roughness: 0.8 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.5 });
  const parts = new Map([[teak, []], [iron, []]]);
  const put = (m, geo, x, y, z, ry = 0) => { const g = geo.clone(); g.rotateY(ry); g.translate(x, y, z); parts.get(m).push(g); };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const [px, pz] = ES_SPOTS.plaza;
  const spots = [...(ES_SPOTS.plazaBenches || []), ...[[6.4, -6.4], [6.4, 6.4], [-6.4, -6.4], [-6.4, 6.4]].map(([ox, oz]) => [px + ox, pz + oz])];
  for (const [x, z] of spots) {
    const fl = Math.hypot(px - x, pz - z) || 1;
    const y = esHeight(x, z), fx = (px - x) / fl, fz = (pz - z) / fl;   // facing the fountain
    const lx = -fz, lz = fx, ry = Math.atan2(-lz, lx);                            // the long axis
    put(teak, B(1.8, 0.08, 0.5), x, y + 0.45, z, ry);
    put(teak, B(1.8, 0.5, 0.06), x - fx * 0.27, y + 0.75, z - fz * 0.27, ry);
    for (const s of [-0.75, 0.75]) put(iron, B(0.08, 0.44, 0.45), x + lx * s, y + 0.22, z + lz * s, ry);
    const diag = Math.abs(fx) > 0.2 && Math.abs(fz) > 0.2, ax = diag ? 0.55 : Math.abs(lx) * 0.9 + Math.abs(fx) * 0.3, az = diag ? 0.55 : Math.abs(lz) * 0.9 + Math.abs(fz) * 0.3;
    G.static.add({ minX: x - ax, maxX: x + ax, minZ: z - az, maxZ: z + az, minY: y, maxY: y + 0.5, prop: true });
    seat('town', x + fx * 0.05, z + fz * 0.05, fx, fz, 'a bench in the plaza of Villa Esmeralda');
  }
  // café on the Malecón: CAP_SPOTS.cafe is the cart; the four tables stand 0.5 m south of it
  const [cx, cz] = CAP_SPOTS.cafe;
  for (const tx of [-939.5, -932.5, -918.5, -911.5]) for (const s of [-1, 1]) {
    const x = tx + s * 0.85, z = cz - 0.5, y = esHeight(x, z);
    put(iron, new THREE.CylinderGeometry(0.05, 0.05, 0.42, 6), x, y + 0.21, z);
    put(teak, new THREE.CylinderGeometry(0.2, 0.2, 0.06, 10), x, y + 0.44, z);
    seat('cap', x, z, -s, 0, 'a table at the café on the Malecón');
    SEATS.cap.at(-1).cafe = true;
  }
  STANDS.barista.push({ x: cx, z: cz - 2.9, h: 0, who: null });
  for (const [m, geos] of parts) { if (!geos.length) continue; const o = new THREE.Mesh(mergeGeometries(geos, false), m); o.castShadow = true; o.receiveShadow = true; G.scene.add(o); }
}
function buildPlaces() {
  const [px, pz] = ES_SPOTS.plaza;
  // ---- Villa Esmeralda
  for (const [ox, oz] of [[9, -8], [-8, -9], [8, 8], [-2, 11]]) CHATS.town.push({ x: px + ox, z: pz + oz, label: 'in the plaza', who: [null, null, null] });
  DOORS.church = door('town', 'Santa María del Mar', -600.4, -392);
  DOORS.townhall = door('town', 'the Ayuntamiento', -526.6, -392);
  for (const [hx, hz] of ES_SPOTS.houses || []) {
    const a = anchor('town', hx, hz); if (!a) continue;
    const [rx, rz] = ringPoint(a.b, a.s), d = Math.hypot(hx - rx, hz - rz) || 1;
    HOMES.town.push({ name: 'home', cl: 'town', x: rx + (hx - rx) / d * 1.5, z: rz + (hz - rz) / d * 1.5, b: a.b, s: a.s, via: [[rx + (hx - rx) / d * 1.5, rz + (hz - rz) / d * 1.5]] });
  }
  // ---- Puerto Real
  const C = CAP_SPOTS;
  DOORS.capitol = door('cap', 'the Palacio de Gobierno', C.capitol[0], C.capitol[1]);
  DOORS.bank = door('cap', 'the Banco Nacional', C.bank[0], C.bank[1]);
  DOORS.museum = door('cap', 'the Museo Nacional', C.museum[0], C.museum[1]);
  DOORS.hotelreal = door('cap', 'the Hotel Real', C.hotel[0], C.hotel[1]);
  DOORS.market = door('cap', 'the Mercado Central', C.market[0], C.market[1] - 1.4);
  for (let k = 0; k < 6; k++) {
    const x = C.market[0] - 15 + k * 6;
    if (Math.abs(x - C.market[0]) < 2) continue;
    STANDS.vendor.push({ x, z: C.market[1] - 1.6, h: 0, who: null });
    STANDS.customer.push({ x, z: C.market[1] + 0.2, h: Math.PI, who: null });
  }
  for (const b of C.benches || []) {
    if (!b || Math.abs(b.x - C.plaza[0]) > 60 && b.z < -60) continue;         // the summit / lookout benches are not in town
    const a = anchor('cap', b.x, b.z); if (!a) continue;
    const [rx, rz] = ringPoint(a.b, a.s); if (Math.hypot(rx - b.x, rz - b.z) > 14) continue;
    const fx = -Math.sin(b.rot), fz = -Math.cos(b.rot), malecon = b.z > -60;
    seat('cap', b.x + fx * 0.05, b.z + fz * 0.05, fx, fz, malecon ? 'a bench on the Malecón' : 'a bench in the plaza by the Palacio de Gobierno');
    if (malecon) STANDS.rail.push({ x: b.x - 7, z: b.z + 0.9, h: 0, who: null });
  }
  for (const [ox, oz] of [[-8, -5], [8, 5], [0, 8]]) CHATS.cap.push({ x: C.plaza[0] + ox, z: C.plaza[1] + oz, label: 'in the plaza by the Palacio de Gobierno', who: [null, null, null] });
  // ---- Costa Esmeralda
  for (const h of ES_SPOTS.hotels || []) { const d = door('coast', h.name, h.x, h.z - (h.z < -650 ? -1 : 0)); if (d) DOORS.hotels.push(d); }
  if (ES_SPOTS.casino) DOORS.casino = door('coast', 'the Casino Esmeralda', ES_SPOTS.casino[0], ES_SPOTS.casino[1] + 0.5, 24);
  if (ES_SPOTS.gallery) DOORS.gallery = door('coast', 'the Galería Esmeralda', ES_SPOTS.gallery[0], ES_SPOTS.gallery[1] + 9, 24);
  const bz = BW.z0 - 1.4;
  for (const b of G.static.boxes) {
    if (!b.coast || Math.abs(b.maxX - b.minX - 1.8) > 0.02 || Math.abs(b.maxZ - b.minZ - 0.6) > 0.02 || Math.abs((b.minZ + b.maxZ) / 2 - bz) > 0.05) continue;
    seat('coast', (b.minX + b.maxX) / 2, bz - 0.05, 0, -1, 'a bench on the Paseo Marítimo');
  }
  for (const h of ES_SPOTS.hotels || []) if (h.z < -650) CHATS.coast.push({ x: h.x + 6, z: (BW.z0 + BW.z1) / 2, label: 'on the Paseo Marítimo', who: [null, null, null] });
  // ---- the venues (esmeraldavenues.js) lie off the street rings: a door with a longer walk from the nearest ring
  // (the paths were checked clear of colliders); inside the stadium they are part of the crowd
  const route = (cl, name, pts) => { const a = anchor(cl, pts[0][0], pts[0][1]), e = pts[pts.length - 1]; return a ? { name, cl, x: e[0], z: e[1], b: a.b, s: a.s, via: pts.slice(1), far: true } : null; };   // far: a long walk, so the stay counts from arrival
  if (VEN.mall) DOORS.mall = route('town', 'Plaza Las Palmas', [[-579, -323], [-581, -317], [-581, -300], [-587, -296], [-587, -292.5], [-587, -287]]);
  if (VEN.stadium) DOORS.stadium = route('cap', 'the Estadio Esmeralda', [[-855, -235], [-855, -244], [-855, -256], [-855, -263.5]]);
  if (VEN.uni) {
    const QX = VEN.uni.quad[0], toQuad = [[-750, -159], [-742, -160], [-722, -160], [-704, -160], [-684, -159.5], [-670, -159], [-655, -159]];
    DOORS.uniBib = route('cap', 'the Biblioteca Central', [...toQuad, [-645, -175], [QX, -186.5]]);
    DOORS.uniRect = route('cap', 'the Rectorado', [...toQuad, [-645, -145], [QX, -129.5]]);
    DOORS.uniHum = route('cap', 'the Facultad de Humanidades', [...toQuad, [-645, -166], [-620, -166], [-611.5, -159]]);
    DOORS.uniSci = route('cap', 'the Facultad de Ciencias del Mar', [...toQuad, [-657, -178], [-659.2, -186]]);
    DOORS.uniBiz = route('cap', 'the Facultad de Negocios y Turismo', [...toQuad, [-657, -140], [-659.2, -132]]);
    DOORS.faculties = [DOORS.uniHum, DOORS.uniSci, DOORS.uniBiz].filter(Boolean);
  }
  // ---- shops and bus stops in each area
  for (const sh of G.shops || []) { if (!sh.door || !sh.inside || !sh.inside.length) continue; const b = (sh.block && sh.block.rtC) ? sh.block : blockAt(sh.door.in[0], sh.door.in[1]); const c = b && b.rtC; if (c) SHOPS[c].push(sh); }
  for (const st of (G.esTransit && G.esTransit.stops) || []) {
    const k = st.kerb; if (!k) continue;
    const b = blockAt(k.x + k.rx * 2.5, k.z + k.rz * 2.5), c = b && b.rtC;
    if (c) STOPS[c].push(st);
  }
}

// ------------------------------------------------------------------ jobs and people
const JOBS = {
  town: [
    { t: 'clerk at the Ayuntamiento', door: 'townhall', a: 8, b: 15, w: 0.8 },
    { t: 'sacristan at Santa María del Mar', door: 'church', a: 7, b: 12, w: 0.15 },
    { t: 'shop assistant at {shop}', shop: true, w: 2 },
    { t: 'receptionist at {hotel}', bus: 'coast', a: 7, b: 15, w: 1.2 },
    { t: 'teller at the Banco Nacional in Puerto Real', bus: 'cap', a: 8, b: 16, w: 0.6 },
    { t: 'fisherman out of Puerto Pescador', bus: 'pescador', a: 5, b: 12, w: 0.8 },
    { t: 'shop assistant at Plaza Las Palmas', door: 'mall', a: 10, b: 18, w: 0.5 },
    { t: 'projectionist at the Cine Las Palmas', door: 'mall', a: 15, b: 23, w: 0.25 },
  ],
  cap: [
    { t: 'civil servant at the Palacio de Gobierno', door: 'capitol', a: 8, b: 16 },
    { t: 'teller at the Banco Nacional', door: 'bank', a: 9, b: 17 },
    { t: 'guide at the Museo Nacional', door: 'museum', a: 10, b: 18 },
    { t: 'fruit seller at the Mercado Central', stand: 'vendor', a: 6, b: 14 },
    { t: 'barista at the café cart on the Malecón', stand: 'barista', a: 7, b: 15 },
    { t: 'receptionist at the Hotel Real', door: 'hotelreal', a: 14, b: 22 },
    { t: 'croupier at the Casino Esmeralda', bus: 'coast', a: 18, b: 26 },
    { t: 'lecturer at the Universidad de Esmeralda', door: 'uniHum', a: 9, b: 17, w: 0.6 },
    { t: 'librarian at the Biblioteca Central', door: 'uniBib', a: 8, b: 16, w: 0.35 },
    { t: 'groundsman at the Estadio Esmeralda', door: 'stadium', a: 7, b: 15, w: 0.35 },
  ],
  coast: [
    { t: 'receptionist at {hotel}', door: 'hotel', a: 7, b: 15 },
    { t: 'waiter at {hotel}', door: 'hotel', a: 11, b: 19 },
    { t: 'barman at {hotel}', door: 'hotel', a: 16, b: 24 },
    { t: 'night porter at {hotel}', door: 'hotel', a: 22, b: 30 },
    { t: 'croupier at the Casino Esmeralda', door: 'casino', a: 18, b: 26 },
    { t: 'sales assistant at {shop} in the Galería Esmeralda', shop: true, w: 1.5 },
  ],
};
const IDLE = {
  town: ['retired teacher', 'retired fisherman', 'pensioner', 'student', 'painter', 'street musician', 'homemaker'],
  cap: ['student', 'pensioner', 'journalist', 'retired civil servant', 'lawyer', 'street vendor'],
  coast: ['tourist on holiday', 'retired expat', 'surf instructor', 'travel blogger', 'tourist on holiday'],
};
const BUS_DEST = { coast: 'the hotels on the coast', cap: 'Puerto Real', town: 'Villa Esmeralda', pescador: 'Puerto Pescador' };
const list = new Set();

function makeProfile(p, cl, visitor) {
  const id = p.id, r = (k) => hr(id, k);
  const rt = { cl, visitor, leg: 'ring', act: null, cross: null, i: 0, stallT: 0, bestD: 1e9, adopted: nowMin() };
  rt.wake = 5.5 + r(1) * 2.5;
  rt.bed = r(3) < 0.15 ? 24.5 + r(4) * 1.5 : 21.5 + r(2) * 2.5;          // a few night owls
  rt.devout = cl === 'town' && r(5) < 0.3;
  rt.siesta = cl === 'town' && r(6) < 0.35;
  rt.fan = cl === 'cap' && r(17) < 0.45;                                  // follows CD Esmeralda (goes to home matches)
  const known = G.npcMemory && G.npcMemory.has(id) && p.job;              // already told the player what they do
  const L = JOBS[cl];
  if (!known && r(7) < 0.7) {
    let tw = 0; for (const x of L) tw += x.w ?? 1;
    let q = r(8) * tw, j0 = L[0]; for (const x of L) { q -= x.w ?? 1; if (q <= 0) { j0 = x; break; } }
    const j = { ...j0 };
    if (j.shop) {         // works in one of the area's shops, during its opening hours
      const sh = SHOPS[cl][Math.floor(r(9) * SHOPS[cl].length)];
      if (sh) {
        const name = (sh.info ? sh.info.title : 'the shop').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).replace(/ (De|Del|Y) /g, (m) => m.toLowerCase());
        j.t = j.t.replace('{shop}', name);
        let a = sh.hours ? sh.hours[0] : 9, b = sh.hours ? sh.hours[1] : 18; if (b - a > 12) { a = 8; b = 16; }
        j.a = a; j.b = b;
        const an = anchor(cl, sh.door.out[0], sh.door.out[1]);
        if (an) j.doorObj = { name, cl, b: an.b, s: an.s, via: [sh.door.out, sh.door.in] };
      }
    }
    const hs = DOORS.hotels.filter((d) => d.name !== 'Brisa Suites');
    if (j.t.includes('{hotel}')) { const hh = hs[Math.floor(r(9) * hs.length)] || hs[0]; j.t = j.t.replace('{hotel}', hh ? hh.name : 'the Hotel Atalaya'); if (j.door === 'hotel') j.doorObj = hh; }
    else if (j.door) j.doorObj = DOORS[j.door];
    if (j.door && !j.doorObj) j.bus = j.bus || null;
    if (j.doorObj || j.stand || j.bus) rt.job = j;
  }
  if (!known) p.job = rt.job ? rt.job.t : IDLE[cl][Math.floor(r(10) * IDLE[cl].length)];
  const j = rt.job;
  if (j) {
    if (j.b > 24) { rt.wake = (j.b - 24) + 7 + r(11); rt.bed = (j.b - 24) + 0.4; }   // night shift: sleeps in the morning
    else { rt.wake = Math.min(rt.wake, j.a - 0.8); if (j.a < 7) rt.bed = Math.min(rt.bed, 22); }
  }
  // where they live: a town house, a hotel (staff quarters / guests) on the coast, an apartment door in the capital
  if (cl === 'town' && HOMES.town.length) rt.home = HOMES.town[Math.floor(r(12) * HOMES.town.length)];
  else if (cl === 'coast' && DOORS.hotels.length) { const hh = (j && j.doorObj && j.door === 'hotel') ? j.doorObj : DOORS.hotels[Math.floor(r(12) * DOORS.hotels.length)]; rt.home = { ...hh, name: 'home' }; }
  else {
    const bl = CL[cl].blocks.filter((b) => b.ring.len < 400), b = bl[Math.floor(r(12) * bl.length)] || CL[cl].blocks[0];
    const s = r(13) * b.ring.len, [x, z] = ringPoint(b, s), [nx, nz] = ringNormal(b, s);
    rt.home = { name: 'home', cl, x: x - nx * 1.3, z: z - nz * 1.3, b, s, via: [[x - nx * 1.3, z - nz * 1.3]] };
  }
  if (visitor) rt.home = null;
  return rt;
}

// ------------------------------------------------------------------ choosing what to do
function take(arr, p, pref) {
  const free = arr.filter((s) => !s.who || s.who === p || s.who.removed || !s.who.rt);
  if (!free.length) return null;
  if (pref != null) return free[Math.floor(pref * free.length) % free.length];
  const x = p.pos.x, z = p.pos.z;
  free.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  return free[Math.floor(Math.random() * Math.min(4, free.length))];
}
function release(rt) {
  if (!rt || !rt.act) return;
  const a = rt.act;
  if (a.spot && a.spot.who && (a.spot.who.rt === rt || !a.spot.who.rt)) a.spot.who = null;
  if (a.chat) { const k = a.chat.who.indexOf(a.who); if (k >= 0) a.chat.who[k] = null; }
}
function seatVia(st, p) {
  const [fx, fz] = st.f, rx = fz, rz = -fx;
  const dx = p.pos.x - st.x, dz = p.pos.z - st.z;
  const side = (dx * rx + dz * rz) >= 0 ? 1.35 : -1.35;
  const front = [st.x + fx * 1.0, st.z + fz * 1.0];
  if (dx * fx + dz * fz > 0) return [front];
  return [[st.x + rx * side - fx * 0.6, st.z + rz * side - fz * 0.6], [st.x + rx * side + fx * 1.0, st.z + rz * side + fz * 1.0], front];
}
const mk = (p, kind, tx, tz, o) => { const a = anchor(p.rt.cl, tx, tz); return a ? { kind, b: a.b, s: a.s, via: [], ...o } : null; };
function insideAct(p, d, until, doing) { return d ? { kind: 'inside', b: d.b, s: d.s, via: d.via.slice(), until, doing, place: d.name, far: d.far, stay: d.far && until ? until - nowMin() : 0 } : null; }
function seatAct(p, cl, until, doing, pred) {
  const st = take(SEATS[cl].filter(pred || (() => true)), p); if (!st) return null;
  st.who = p;
  const a = mk(p, 'sit', st.x, st.z, { spot: st, until, doing: doing || `taking a break on ${st.label}` });
  if (!a) { st.who = null; return null; }
  a.lazyVia = true;
  return a;
}
function standAct(p, arr, until, doing, pose, pref) {
  const st = take(arr, p, pref); if (!st) return null;
  st.who = p;
  const a = mk(p, 'stand', st.x, st.z, { spot: st, until, doing, pose, via: [[st.x, st.z]] });
  if (!a) st.who = null;
  return a;
}
function chatAct(p, cl, until) {
  const spots = CHATS[cl].filter((c) => c.who.some((w) => !w || w.removed || !w.rt));
  if (!spots.length) return null;
  // join a group that already has someone in it if there is one
  spots.sort((a, b) => b.who.filter((w) => w && w.rt).length - a.who.filter((w) => w && w.rt).length || Math.random() - 0.5);
  const c = spots[0], k = c.who.findIndex((w) => !w || w.removed || !w.rt);
  c.who[k] = p;
  const ang = k * 2.094 + (c.x + c.z) * 0.1, x = c.x + Math.sin(ang) * 0.8, z = c.z + Math.cos(ang) * 0.8;
  return mk(p, 'chat', x, z, { chat: c, who: p, until, doing: `meeting friends ${c.label}`, via: [[x, z]] });
}
function shopAct(p, cl, until) {
  const h = hourNow(), open = SHOPS[cl].filter((s) => !s.hours || inWin(h, s.hours[0], s.hours[1] - 0.3));
  const sh = open.length && pick(open); if (!sh) return null;
  return mk(p, 'shop', sh.door.out[0], sh.door.out[1], { shop: sh, via: [sh.door.out, sh.door.in, pick(sh.inside)], until, doing: `running errands at ${sh.info ? sh.info.title.replace(/\s+/g, ' ') : 'the shops'}` });
}
function strollAct(p, until) {
  const x0 = Math.min(BW.x1 - 10, Math.max(BW.x0 + 10, p.pos.x)), z = (BW.z0 + BW.z1) / 2;
  const x1 = Math.min(BW.x1 - 5, Math.max(BW.x0 + 5, x0 + (Math.random() < 0.5 ? -1 : 1) * rnd(60, 130)));
  const pts = []; for (let k = 1; k <= 6; k++) pts.push([x0 + (x1 - x0) * k / 6, z + rnd(-0.8, 0.8)]);
  return mk(p, 'stroll', x0, z, { via: [[x0, z], ...pts], until, doing: 'strolling along the Paseo Marítimo' });
}
function wanderAct(p) {
  const bl = CL[p.rt.cl].blocks, b = pick(bl), s = Math.random() * b.ring.len;
  return { kind: 'wander', b, s, via: [], until: 0, doing: `out for a walk around ${CL[p.rt.cl].name}` };
}
function busAct(p, dest, doing) {
  const stops = STOPS[p.rt.cl]; if (!stops.length) return null;
  let st = stops[0], bd = 1e9;
  for (const s of stops) { const d = Math.hypot(s.kerb.x - p.pos.x, s.kerb.z - p.pos.z); if (d < bd) { bd = d; st = s; } }
  const k = st.kerb, o = rnd(-1.6, 1.6), x = k.x + Math.sin(k.h) * o + k.rx * 0.6, z = k.z + Math.cos(k.h) * o + k.rz * 0.6;
  return mk(p, 'bus', x, z, { stop: st, via: [[x, z]], until: 0, doing: doing || `waiting for the bus to ${BUS_DEST[dest] || 'town'}`, hurry: true });
}
function homeAct(p, until, doing) {
  const rt = p.rt;
  if (!rt.home) return busAct(p, 'town', 'heading back to the bus, time to go home');
  const h = rt.home;
  return { kind: 'inside', b: h.b, s: h.s, via: h.via.slice(), until, doing: doing || 'heading home', place: 'home', home: true };
}
function workAct(p) {
  const rt = p.rt, j = rt.job, end = untilHour(j.b % 24), late = !inWin(hourNow(), j.a - 0.6, j.a);
  if (j.bus) return busAct(p, j.bus, `${late ? 'running late for work' : 'on my way to work'}, waiting for the bus to ${BUS_DEST[j.bus]}`);
  if (j.stand) {
    const a = standAct(p, STANDS[j.stand], end, j.stand === 'vendor' ? 'working at my fruit stall in the Mercado Central' : 'working the café cart on the Malecón', j.stand === 'vendor' ? 'talk' : null, hr(p.id, 14));
    if (a) { a.work = true; a.calls = j.stand; return a; }
    if (j.stand === 'barista') { rt.dayOff = dayNo(); return null; }   // one cart, one barista on shift: the other has the day off
    return insideAct(p, DOORS.market, end, `${late ? 'running late for' : 'heading to'} work at the Mercado Central`);
  }
  const a = insideAct(p, j.doorObj, end, `${late ? 'running late for work' : 'on my way to work'} at ${j.doorObj.name}`);
  if (a) a.work = true;
  return a;
}
// the next fixed point in this person's day (so a coffee does not run into their shift or bedtime)
function nextEvent(rt) {
  const hs = [rt.bed];
  if (rt.job && !rt.dayOff) hs.push(rt.job.a - 0.6);
  if (rt.devout) hs.push(18.5);
  if (rt.siesta) hs.push(14);
  if (rt.cl === 'town' && isSunday()) hs.push(9.6);
  const D = G.esVenuesDbg;
  if (rt.cl === 'cap' && rt.fan && D && D.kickoffsOn) for (const ko of D.kickoffsOn(dayNo())) if (ko - 95 > nowMin()) hs.push(((ko - 95) % 1440) / 60);   // leave for the match in time (the walk takes an hour or more)
  return Math.min(...hs.map(untilHour));
}
function weighted(opts) {
  let tot = 0; for (const o of opts) tot += Math.max(0, o[0]);
  let r = Math.random() * tot;
  for (const o of opts) { r -= Math.max(0, o[0]); if (r <= 0) return o[1]; }
  return opts.length ? opts[opts.length - 1][1] : null;
}
function freeAct(p, lunch) {
  const rt = p.rt, cl = rt.cl, h = hourNow(), cap = lunch ? untilHour(13.25) : nextEvent(rt);
  const dur = (a, b) => Math.min(cap, nowMin() + rnd(a, b));
  const day = h >= 7 && h < 21, eve = h >= 17 && h < 23, night = h >= 23 || h < 6;
  const O = [];
  const L = lunch ? ' on my lunch break' : '';
  if (cl === 'town') {
    O.push([night ? 0.3 : 3, () => seatAct(p, 'town', dur(20, 50), L ? `having lunch on a bench in the plaza` : null)]);
    O.push([eve ? 4 : night ? 0.6 : 1.5, () => chatAct(p, 'town', dur(15, 40))]);
    O.push([h >= 9 && h < 20 ? 2 : 0, () => shopAct(p, 'town', dur(8, 18))]);
    O.push([h >= 7 && h < 20 && !lunch ? (rt.devout ? 1.2 : 0.25) : 0, () => insideAct(p, DOORS.church, dur(10, 20), 'going to light a candle at Santa María del Mar')]);
    O.push([lunch ? 0 : 1.5, () => wanderAct(p)]);
    O.push([lunch ? 0 : 0.6, () => homeAct(p, dur(20, 50), 'popping home for a bit')]);
    const mall = DOORS.mall && G.esVenuesDbg && G.esVenuesDbg.mallOpen && G.esVenuesDbg.mallOpen();
    O.push([mall && h < 21 ? (lunch ? 0.6 : 1.6) : 0, () => insideAct(p, DOORS.mall, dur(30, 80), lunch ? 'grabbing lunch at the food court in Plaza Las Palmas' : pick(['going shopping at Plaza Las Palmas', 'off to buy a few things at Plaza Las Palmas', 'meeting a friend at the food court in Plaza Las Palmas']))]);
    O.push([mall && h >= 17 && h < 20.5 && !lunch ? 1.4 : 0, () => insideAct(p, DOORS.mall, dur(115, 130), 'going to see a film at the Cine Las Palmas')]);
  } else if (cl === 'cap') {
    O.push([day ? 2.5 : 0.6, () => seatAct(p, 'cap', dur(20, 45), null, (s) => !s.cafe)]);
    O.push([h >= 8 && h < 14 ? 3 : 0, () => standAct(p, STANDS.customer, dur(5, 12), 'shopping for fruit at the Mercado Central', null)]);
    O.push([h >= 7 && h < 11 ? 3 : h >= 15 && h < 21 ? 2 : lunch ? 4 : 0, () => seatAct(p, 'cap', dur(25, 45), lunch ? 'having lunch at the café on the Malecón' : 'having a coffee at the café on the Malecón', (s) => s.cafe)]);
    O.push([eve ? 3 : day ? 1 : 0.3, () => standAct(p, STANDS.rail, dur(8, 20), 'watching the sea from the Malecón', Math.random() < 0.4 ? 'phone' : null)]);
    O.push([eve ? 2.5 : 0.8, () => chatAct(p, 'cap', dur(15, 35))]);
    O.push([h >= 10 && h < 17 && !lunch ? 1.5 : 0, () => insideAct(p, DOORS.museum, dur(30, 60), 'going to see the new exhibition at the Museo Nacional')]);
    O.push([h >= 9 && h < 15 ? 1 : 0, () => insideAct(p, DOORS.bank, dur(5, 12), 'going to the Banco Nacional to sort out some paperwork')]);
    O.push([h >= 8 && h < 14 ? 1 : 0, () => insideAct(p, DOORS.market, dur(10, 25), 'doing the shopping at the Mercado Central')]);
    O.push([h >= 9 && h < 20 ? 1.5 : 0, () => shopAct(p, 'cap', dur(8, 18))]);
    O.push([lunch ? 0 : 1.5, () => wanderAct(p)]);
    O.push([lunch ? 0 : 0.5, () => homeAct(p, dur(20, 50), 'popping home for a bit')]);
    O.push([h >= 8 && h < 20 && !lunch && DOORS.uniBib ? (p.job === 'student' ? 2.5 : 0.4) : 0, () => insideAct(p, DOORS.uniBib, dur(40, 100), p.job === 'student' ? 'off to study at the Biblioteca Central' : 'going to read the papers at the Biblioteca Central')]);
  } else {
    O.push([night ? 0.6 : 2.5, () => seatAct(p, 'coast', dur(20, 50), L ? 'having lunch on a bench by the beach' : null)]);
    O.push([lunch ? 0 : night ? 0.4 : eve ? 4 : 2.5, () => strollAct(p, 0)]);
    O.push([eve ? 2 : 0.8, () => chatAct(p, 'coast', dur(15, 35))]);
    O.push([h >= 20 || h < 3 ? 3 : 0, () => insideAct(p, DOORS.casino, dur(60, 150), 'off to try my luck at the Casino Esmeralda')]);
    O.push([h >= 10 && h < 20 ? 1.2 : 0, () => insideAct(p, DOORS.gallery, dur(20, 40), 'going window shopping at the Galería Esmeralda')]);
    O.push([h >= 12 ? 1 : 0, () => { const d = pick(DOORS.hotels); return d && insideAct(p, d, dur(30, 70), `meeting a friend at the bar in ${d.name}`); }]);
    O.push([h >= 9 && h < 20 ? 1 : 0, () => shopAct(p, 'coast', dur(8, 18))]);
    O.push([lunch ? 0 : 1.2, () => wanderAct(p)]);
    O.push([lunch ? 0 : 0.5, () => homeAct(p, dur(20, 50), 'popping back to my room')]);
  }
  for (let tries = 0; tries < 5; tries++) { const f = weighted(O); const a = f && f(); if (a) { if (lunch && !/lunch/.test(a.doing)) a.doing += L; return a; } }
  return wanderAct(p);
}
function decide(p) {
  const rt = p.rt, h = hourNow();
  release(rt); rt.act = null;
  if (rt.visitor && nowMin() > rt.leaveAt) return busAct(p, 'town', 'heading back to the bus');
  // bedtime
  if (inWin(h, rt.bed, rt.wake)) return homeAct(p, untilHour(rt.wake), rt.visitor ? null : 'heading home, it is late');
  // work
  const j = rt.job;
  if (j && rt.dayOff !== dayNo()) {
    if (inWin(h, j.a - 0.6, j.b)) {
      if (!j.bus && j.a <= 11 && j.b % 24 >= 15 && inWin(h, 12.5, 13.25)) { const a = freeAct(p, true); if (a) return a; }
      const a = workAct(p); if (a) return a;
    }
  }
  // mass at Santa María del Mar: every evening for the devout, Sunday morning for most of the town
  if (rt.cl === 'town' && DOORS.church) {
    if (rt.devout && inWin(h, 18.5, 19.1)) return insideAct(p, DOORS.church, untilHour(19.8), 'going to evening mass at Santa María del Mar');
    if (isSunday() && hr(p.id, 15) < 0.6 && inWin(h, 9.6, 10.1)) return insideAct(p, DOORS.church, untilHour(11), 'going to Sunday mass at Santa María del Mar');
  }
  // match day: about half of Puerto Real follows CD Esmeralda and walks down to the Estadio for kick-off
  const ko = matchSoon();
  if (ko !== null && rt.fan && DOORS.stadium && nowMin() < ko + 50) {
    const opp = G.esVenuesDbg && G.esVenuesDbg.oppName ? G.esVenuesDbg.oppName(ko) : 'the visitors';
    const a = insideAct(p, DOORS.stadium, ko + 106 + rnd(0, 8), `${nowMin() < ko ? 'going to' : 'late for'} the CD Esmeralda match against ${opp}`);
    if (a) { a.hurry = nowMin() > ko - 50; return a; }
  }
  // students in Puerto Real go to lectures on weekday mornings
  if (rt.cl === 'cap' && p.job === 'student' && weekday() && inWin(h, 8.3, 14) && DOORS.faculties && DOORS.faculties.length) {
    const d = DOORS.faculties[Math.floor(hr(p.id, 18) * DOORS.faculties.length)];
    const a = insideAct(p, d, Math.min(untilHour(14 + hr(p.id, 19) * 3), nextEvent(rt)), `on my way to lectures at ${d.name}`);
    if (a) return a;
  }
  // siesta
  if (rt.siesta && inWin(h, 14, 15.5)) return homeAct(p, untilHour(16 + hr(p.id, 16) * 0.5), 'going home for a siesta');
  return freeAct(p, false);
}

// ------------------------------------------------------------------ moving
function stalled(rt, d, dt, lim = 2.5) { if (d < rt.bestD - 0.05) { rt.bestD = d; rt.stallT = 0; } else rt.stallT += dt; return rt.stallT > lim; }
const resetStall = (rt) => { rt.bestD = 1e9; rt.stallT = 0; };
function ringWalk(p, b, ts, dt, sp) {
  const L = b.ring.len, fwd = (((ts - p.s) % L) + L) % L, dir = fwd <= L / 2 ? 1 : -1, rem = dir > 0 ? fwd : L - fwd;
  if (rem < 0.4) { const [tx, tz] = rp(b, ts); const d = p.goTo(tx, tz, sp, dt, 6); return d < 0.6 || stalled(p.rt, d, dt, 1.5); }
  // something in the way on the sidewalk (a lamp, a bin, a parked bike): after 1.5 s without progress, aim further on
  const rt = p.rt;
  // (re-synced from where they actually stand, so the ring position cannot run off ahead of a blocked walker), and
  // switch lanes for a few seconds to step round it
  if ((rt.rwT = (rt.rwT || 0) + dt) > 1.5) {
    if (rt.rwX != null && Math.hypot(p.pos.x - rt.rwX, p.pos.z - rt.rwZ) < 0.3) {
      if (rem < 3) { rt.rwX = null; rt.rwT = 0; return true; }   // a lamp post on the corner itself: close enough
      p.s = nearestRingS(b, p.pos.x, p.pos.z) + dir * Math.min(2, rem); rt.laneT = 4;
    }
    rt.rwT = 0; rt.rwX = p.pos.x; rt.rwZ = p.pos.z;
  }
  if (rt.laneT > 0) rt.laneT -= dt;
  // two lanes, so people walking toward each other pass instead of pushing head-on (main.js separates bodies)
  const aim = () => {
    const la = p.s + dir * Math.min(1, rem), [lx, lz] = rp(b, la), [nx, nz] = ringNormal(b, la);
    const oa = b.rtOff ? b.rtOff[Math.floor(((la % L) + L) % L) % b.rtOff.length] : 0, outer = oa < 2.4;   // no outer lane where they already walk the gutter
    const lane = rt.laneT > 0 ? (dir > 0 || !outer ? 0 : 0.75) : (dir > 0 && outer ? 0.75 : 0);
    return [lx + nx * lane, lz + nz * lane];
  };
  let [ax, az] = aim();
  const [rx, rz] = rp(b, p.s);
  // progress: close to the current ring point, or already at the aim point (where the walking line steps out 3 m to
  // the gutter the ring point itself is 3 m away, and without this they would stand on the aim point for ever)
  if (Math.hypot(rx - p.pos.x, rz - p.pos.z) < 1.6 || Math.hypot(ax - p.pos.x, az - p.pos.z) < 0.8) { p.s += dir * Math.min(sp * dt, rem); [ax, az] = aim(); }
  p.goTo(ax, az, sp, dt, 5);
  return false;
}
// inside a shop (an errand cut short, a re-plan): out through its door first, or they would walk into its walls
function shopAt(p) {
  for (const sh of SHOPS[p.rt.cl]) { const r = sh.room; if (r && p.pos.x > r.minX - 0.3 && p.pos.x < r.maxX + 0.3 && p.pos.z > r.minZ - 0.3 && p.pos.z < r.maxZ + 0.3) return sh; }
  return null;
}
function checkShop(p) { const sh = shopAt(p); if (sh) { p.rt.escape = [sh.door.in, sh.door.out]; p.rt.escI = 0; } }
function reanchor(p) { checkShop(p); p.block = nearestBlock(p.rt.cl, p.pos.x, p.pos.z) || p.block; p.s = nearestRingS(p.block, p.pos.x, p.pos.z); }
function navTo(p, gb, gs, dt, sp) {
  const rt = p.rt;
  // knocked off course (or pushed through a gap): pick up the nearest sidewalk again
  if (!rt.cross) { const [qx, qz] = rp(p.block, p.s); if (Math.hypot(qx - p.pos.x, qz - p.pos.z) > 6) reanchor(p); }
  if (rt.cross) {
    const c = rt.cross;
    if (c.phase === 0) { if (ringWalk(p, p.block, c.s, dt, sp)) { c.phase = 1; resetStall(rt); } return false; }
    const d = p.goTo(c.land[0], c.land[1], sp * 1.25, dt, 7);
    if (d < 0.6) { p.block = c.to; p.s = c.ls; rt.cross = null; resetStall(rt); }
    else if (stalled(rt, d, dt, 4)) { c.link.bad = G.time; reanchor(p); rt.cross = null; resetStall(rt); }   // could not get across: carry on from wherever this is
    return false;
  }
  if (p.block === gb) return ringWalk(p, gb, gs, dt, sp);
  const nb = nextHop(p.block, gb), links = nb && p.block.rtLinks.get(nb);
  if (!links || !links.length) { rt.act = null; rt.leg = 'decide'; return false; }   // no way there: think again
  const [gx, gz] = rp(gb, gs);
  let best = links[0], bc = 1e9;
  for (const c of links) { const cost = ringDist(p.block, p.s, c.s) + Math.hypot(c.land[0] - gx, c.land[1] - gz) + (G.time - (c.bad ?? -1e9) < 60 ? 500 : 0) + (c.blocked ? 300 : 0); if (cost < bc) { bc = cost; best = c; } }
  rt.cross = { ...best, link: best, to: nb, phase: 0 }; resetStall(rt);
  return false;
}
function slide(p, x, z, dt, sp = 1.4) {   // short moves onto a seat (inside a bench's collider), no collision
  const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.03) return 0;
  const k = Math.min(1, sp * dt / d); p.pos.x += dx * k; p.pos.z += dz * k; p.speed = sp * 0.6;
  return d * (1 - k);
}
function hide(p, on) { p.asleep = on; if (on) p.root.visible = false; }
const near = (p, r) => Math.hypot(p.pos.x - ppos().x, p.pos.z - ppos().z) < r;
const CALLS = {
  vendor: ['¡Mangos, mangos frescos!', '¡Piña dulce, piña!', 'Papayas, two for a dollar!', '¡Aguacates, aguacates!', 'Fresh coconuts here!'],
  barista: ['¿Un cafecito?', 'Café con leche, fresh!', 'Best coffee on the Malecón!'],
  greet: ['¡Buenas!', '¡Hola, vecino!', '¿Qué tal?', '¡Mira quién llegó!', 'There you are!', '¡Buenas tardes!'],
};

function routineTask(p, dt) {
  const rt = p.rt;
  if (!rt) { p.task = null; return; }
  if (p.state !== 'routine') {               // just picked up, or back after a scare / a chat with the player
    p.state = 'routine'; p.pose = null; rt.cross = null; resetStall(rt);
    p.block = nearestBlock(rt.cl, p.pos.x, p.pos.z) || p.block;
    if (!(rt.leg === 'do' && rt.act && rt.act.kind === 'shop')) checkShop(p);
    if (rt.leg === 'do' && rt.act && rt.act.kind === 'inside') { if (rt.hidePos) { p.pos.x = rt.hidePos[0]; p.pos.z = rt.hidePos[1]; } hide(p, true); }   // indoors: a scare outside does not move them
    else if (rt.leg === 'do' && rt.act) { rt.leg = 'via'; rt.i = Math.max(0, (rt.act.via || []).length - 1); }
    else if (rt.leg !== 'do') { rt.leg = 'ring'; rt.ringS = nearestRingS(p.block, p.pos.x, p.pos.z); }
  }
  const a = rt.act, sp = p.walkSpeed * (a && a.hurry ? 1.35 : 1.12);
  if (rt.escape) {        // walking out of a shop: no collisions, so a door shut at closing time cannot trap anyone
    const t = rt.escape[rt.escI];
    p.face(t[0], t[1], dt, 8);
    if (slide(p, t[0], t[1], dt, p.walkSpeed) < 0.1 && ++rt.escI >= rt.escape.length) { rt.escape = null; reanchor(p); rt.ringS = p.s; if (rt.leg !== 'do') rt.leg = rt.act ? 'nav' : 'ring'; resetStall(rt); }
    return;
  }
  switch (rt.leg) {
    case 'ring': {          // onto the nearest sidewalk ring
      const [tx, tz] = rp(p.block, rt.ringS ?? (rt.ringS = nearestRingS(p.block, p.pos.x, p.pos.z)));
      const d = p.goTo(tx, tz, sp, dt, 7);
      if (d < 0.7 || stalled(rt, d, dt, 3)) { p.s = rt.ringS; rt.ringS = null; resetStall(rt); rt.leg = a ? 'nav' : 'decide'; }
      break;
    }
    case 'decide': {
      rt.act = decide(p);
      if (!rt.act) rt.act = wanderAct(p);
      p.doing = rt.act.doing; rt.leg = 'nav'; rt.cross = null; resetStall(rt);
      break;
    }
    case 'nav': {
      // a fan out on some errand that has run its time turns round for the match when it is time to go
      if (rt.fan && a.kind !== 'inside' && nowMin() > a.until && matchSoon() !== null && !/match/.test(a.doing || '')) { rt.leg = 'decide'; break; }
      if (navTo(p, a.b, a.s, dt, sp)) {
        if (a.lazyVia) a.via = seatVia(a.spot, p);
        rt.i = 0; resetStall(rt);
        rt.leg = a.via.length ? 'via' : 'arrive';
      }
      break;
    }
    case 'via': {           // off the ring to the spot: a door, a bench, a stall
      const t = a.via[rt.i];
      const d = p.goTo(t[0], t[1], a.kind === 'stroll' ? p.walkSpeed * 0.85 : sp, dt, 7);
      if (d < 0.5 || stalled(rt, d, dt)) { rt.i++; resetStall(rt); if (rt.i >= a.via.length) rt.leg = 'arrive'; }
      break;
    }
    case 'arrive': {
      const end = a.via.length ? a.via[a.via.length - 1] : null;
      const off = end ? Math.hypot(end[0] - p.pos.x, end[1] - p.pos.z) : 0;
      if (a.kind === 'wander' || a.kind === 'stroll') { rt.leg = 'back'; break; }
      if ((a.kind === 'sit' || a.kind === 'stand' || a.kind === 'chat') && off > 2.2) { rt.leg = 'back'; break; }   // could not get there
      if (a.kind === 'bus') { boardBus(p, a); return; }
      if (a.kind === 'inside') { hide(p, true); if (a.far && a.stay > 0) a.until = Math.max(a.until, nowMin() + Math.min(a.stay, 60) * 0.6); }
      if (a.kind === 'shop') { a.until = nowMin() + rnd(8, 18); }
      if (a.chat && near(p, 30) && a.chat.who.some((w) => w && w !== p && w.rt && w.rt.leg === 'do') && Math.random() < 0.6) p.say(pick(CALLS.greet), false);
      if (a.kind === 'inside') { rt.hidePos = [p.pos.x, p.pos.z]; p.doing = a.home ? 'at home' : `inside ${a.place}`; }
      rt.leg = 'do'; resetStall(rt);
      break;
    }
    case 'do': {
      if (a.kind === 'sit') {
        if (slide(p, a.spot.x, a.spot.z, dt) > 0.02) { p.face(a.spot.x + a.spot.f[0], a.spot.z + a.spot.f[1], dt, 6); break; }
        p.heading = a.spot.h; p.pose = 'sit'; p.speed = 0;
      } else if (a.kind === 'stand') {
        p.speed = 0; p.heading = a.spot.h; p.pose = a.pose || null;
        if (a.calls && near(p, 22) && Math.random() < dt * 0.06) p.say(pick(CALLS[a.calls]), false);
      } else if (a.kind === 'chat') {
        p.speed = 0; p.face(a.chat.x, a.chat.z, dt, 4);
        p.pose = a.chat.who.some((w) => w && w !== p && w.rt && w.rt.leg === 'do' && w.rt.act && w.rt.act.chat === a.chat) ? 'talk' : 'phone';
      } else if (a.kind === 'shop') { p.speed = 0; if (a.shop.clerk && !a.shop.clerk.dead) p.face(a.shop.clerkPos[0], a.shop.clerkPos[1], dt, 2); }
      if (nowMin() >= a.until) {
        p.pose = null;
        if (a.kind === 'inside') hide(p, false);
        release(rt);
        // the way out is the way in, backwards
        a.exit = a.via.slice(0, -1).reverse(); if (a.kind === 'shop') a.exit = [a.shop.door.in, a.shop.door.out];
        rt.i = 0; resetStall(rt); rt.leg = a.kind === 'sit' ? 'unseat' : 'exit';
      }
      break;
    }
    case 'unseat': {
      const f = a.via[a.via.length - 1];
      if (slide(p, f[0], f[1], dt) < 0.05) { rt.leg = 'exit'; rt.i = 0; }
      break;
    }
    case 'exit': {
      const t = a.exit[rt.i];
      if (!t) { rt.leg = 'back'; break; }
      const d = p.goTo(t[0], t[1], sp, dt, 7);
      if (d < 0.5 || stalled(rt, d, dt)) { rt.i++; resetStall(rt); }
      break;
    }
    case 'back': {          // back to the sidewalk, then on to the next thing
      if (a && a.kind !== 'shop') checkShop(p);
      p.block = nearestBlock(rt.cl, p.pos.x, p.pos.z) || p.block;
      rt.ringS = nearestRingS(p.block, p.pos.x, p.pos.z); rt.act = null; resetStall(rt);
      rt.leg = 'ring';
      break;
    }
    default: rt.leg = 'ring';
  }
}
function boardBus(p, a) {
  const st = a.stop, k = st.kerb;
  drop(p, false);
  p.state = 'routine'; p.pose = null; p.doing = a.doing; p.heading = k.h - Math.PI / 2;
  const pose = pick(['phone', null, 'phone']);
  p.task = (q) => { q.speed = 0; q.pose = pose; q.face && q.face(q.pos.x - k.rx * 5, q.pos.z - k.rz * 5, 0.016, 2); };
  st.waiting.push(p);
}

// ------------------------------------------------------------------ who is on a routine
function adopt(p, cl, visitor = false) {
  const rt = makeProfile(p, cl, visitor);
  p.rt = rt; p.task = routineTask; p.pose = null;
  if (!p.walkSpeed) p.walkSpeed = 1.4;
  p.block = nearestBlock(cl, p.pos.x, p.pos.z);
  list.add(p);
  // people already indoors for the night (main.js hides them out of sight) start at home, behind their own door
  const h = hourNow();
  if (p.asleep && !visitor) {
    const until = inWin(h, rt.bed, rt.wake) ? untilHour(rt.wake) : nowMin() + rnd(2, 30);
    const act = homeAct(p, until);
    const t = act.via[act.via.length - 1] || ringPoint(act.b, act.s);
    p.pos.set(t[0], p.pos.y, t[1]); p.block = act.b; p.s = act.s;
    rt.act = act; rt.leg = 'do'; p.doing = 'at home'; p.state = 'routine';
    return rt;
  }
  if (visitor) {
    rt.leaveAt = nowMin() + rnd(90, 240);
    const L = JOBS[cl].filter((j) => j.door);
    if (h >= 5 && h < 11 && Math.random() < 0.6 && L.length) {   // came in for the morning shift
      const j = { ...pick(L) };
      const hh = pick(DOORS.hotels);
      if (j.t.includes('{hotel}')) { j.t = j.t.replace('{hotel}', hh ? hh.name : 'the Hotel Atalaya'); j.doorObj = hh; } else j.doorObj = DOORS[j.door];
      if (j.doorObj && j.b < 24) { rt.job = j; p.job = j.t; rt.leaveAt = untilHour(j.b) + 5; }
    }
    if (!rt.job) p.job = cl === 'coast' ? 'tourist on holiday' : pick(['tourist', 'visiting family', 'day-tripper']);
  } else if (rt.job && rt.job.bus && inWin(h, rt.job.a, rt.job.b)) rt.dayOff = dayNo();   // still here in work hours: day off
  rt.leg = 'ring'; rt.ringS = nearestRingS(p.block, p.pos.x, p.pos.z);
  p.state = 'routine';
  return rt;
}
function drop(p, remove) {
  const rt = p.rt; if (!rt) return;
  release(rt); list.delete(p); p.rt = null;
  if (p.task === routineTask) p.task = null;
  p.pose = null;
  if (p.removed || p.dead || p.vehicle) return;
  if (remove && rt.visitor) { p.remove(); return; }
  if (remove) {           // the player moved on: back to plain sidewalk walking, right where they are
    const b = nearestBlock(rt.cl, p.pos.x, p.pos.z) || p.block;
    if (b) { p.block = b; p.s = nearestRingS(b, p.pos.x, p.pos.z); const [x, z] = ringPoint(b, p.s); p.pos.x = x; p.pos.z = z; }
    p.state = 'walk';    // someone indoors stays hidden (asleep); main.js lets them out at daybreak when nobody is near
    p.doing = null;
  }
}
let scanT = 0;
function updateList(dt) {
  scanT -= dt; if (scanT > 0) return; scanT = 1;
  const pp = ppos();
  for (const p of [...list]) {
    const gone = p.removed || p.dead || p.vehicle || p.task !== routineTask;
    if (gone) { const rt = p.rt; if (rt && rt.leg === 'do' && rt.act && rt.act.kind === 'inside' && !p.removed) hide(p, false); drop(p, false); continue; }
    if (Math.abs(p.pos.x - pp.x) + Math.abs(p.pos.z - pp.z) > DROP_D) drop(p, true);
  }
  // only worth doing on (or near) the island
  if (pp.x > -330 || pp.z < -900 || pp.z > 120) return;
  for (const p of G.people) {
    if (list.size >= MAX) break;
    if (p.rt || p.kind !== 'ped' || p.dead || p.removed || p.vehicle || p.task || p.state !== 'walk') continue;
    if (p.crew || p.robber || p.customerOf || p.wanted || p.busDriver || p.busRider || p === G.dialogPed || p.unconscious) continue;
    const b = p.block; if (!b || !b.rtC) continue;
    if (Math.abs(p.pos.x - pp.x) + Math.abs(p.pos.z - pp.z) > ADOPT_D) continue;
    adopt(p, b.rtC);
  }
}

// a bus rider getting off at a stop in one of the three areas joins in
function arrive(p, stop) {
  if (list.size >= MAX || !stop.kerb) return false;
  const k = stop.kerb, b = blockAt(k.x + k.rx * 2.5, k.z + k.rz * 2.5), cl = b && b.rtC;
  if (!cl) return false;
  p.state = 'walk';
  adopt(p, cl, true);
  return true;
}

export function initEsRoutines() {
  buildGraph();
  buildProps();
  buildPlaces();
  G.esRoutines = { arrive };
  G.esRoutinesDbg = {
    list, CL, SEATS, CHATS, STANDS, DOORS, SHOPS, STOPS, HOMES, decide, adopt, drop, hourNow, nextHop,
    // testing: make someone do a given thing next (sit, chat, shop, home, work, bus, stroll, market, cafe, rail)
    plan(p, kind, mins = 30) {
      const rt = p.rt; if (!rt) return null;
      release(rt);
      const u = nowMin() + mins, cl = rt.cl;
      const a = { sit: () => seatAct(p, cl, u, null, (s) => !s.cafe), chat: () => chatAct(p, cl, u), shop: () => shopAct(p, cl, u), home: () => homeAct(p, u), work: () => rt.job && workAct(p),
        bus: () => busAct(p, 'town'), stroll: () => strollAct(p, 0), market: () => standAct(p, STANDS.customer, u, 'shopping for fruit', null),
        cafe: () => seatAct(p, cl, u, 'having a coffee', (s) => s.cafe), rail: () => standAct(p, STANDS.rail, u, 'watching the sea', null),
        mall: () => insideAct(p, DOORS.mall, u, 'going shopping at Plaza Las Palmas'), stadium: () => insideAct(p, DOORS.stadium, u, 'going to the match'),
        library: () => insideAct(p, DOORS.uniBib, u, 'off to study'), hum: () => insideAct(p, DOORS.uniHum, u, 'off to lectures'), sci: () => insideAct(p, DOORS.uniSci, u, 'off to lectures'),
        biz: () => insideAct(p, DOORS.uniBiz, u, 'off to lectures'), rect: () => insideAct(p, DOORS.uniRect, u, 'off to the Rectorado') }[kind]();
      if (!a) return null;
      if (rt.leg === 'do' && rt.act && rt.act.kind === 'inside') hide(p, false);
      p.pose = null; rt.act = a; p.doing = a.doing; rt.cross = null; resetStall(rt); reanchor(p); rt.leg = 'nav';
      return a;
    },
    stats() {
      const by = {}; for (const p of list) { const a = p.rt.act, k = (a ? a.kind : '-') + ':' + p.rt.leg; by[k] = (by[k] || 0) + 1; }
      return { n: list.size, by, doing: [...list].slice(0, 12).map((p) => `${p.name} (${p.job}): ${p.doing || '-'} [${p.rt.leg}]`) };
    },
  };
}
export function updateEsRoutines(dt) {
  if (!G.player) return;
  updateList(dt);
}
