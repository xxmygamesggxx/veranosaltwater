// Parque Maravilla at work: the buildings people use, the people who use them, and the park's books.
//  - the gate (arch, turnstiles), ticket booths (day pass / annual pass: the rides check it), shops, food stalls,
//    toilets, first aid, guest services (park report, ride status board), benches, two hotels, the car parks,
//    the water shuttle to Puerto Aurora; Isla Boreal's taxis serve the gate plaza (boreallife.js)
//  - visitors arrive from the car parks and hotels, buy a ticket, and spend the day: they pick rides that suit them
//    (kids keep to the family rides), queue, ride, get soaked on Río Salvaje, eat, use the toilets, rest, shop, and
//    leave at closing time. Their cars fill the car parks
//  - staff: ride operators at every entrance, ticket sellers, vendors, gate security, two mechanics who walk to a
//    broken ride and fix it
//  - the books: takings (tickets, food, shops, hotel rooms) against running costs (each dispatch) and wages
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, pick, rand, clamp } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import * as TX from './textures.js';
import { menu } from './island.js';
import { groundY } from './world.js';
import { Person } from './people.js';
import { recolor } from './assets.js';
import { gameClock, setClock } from './weather.js';
import { collideCircle } from './physics.js';
import { BO_SPOTS } from './boreal.js';
import { PK_SPOTS, GATE, HOTELS, LOTS, PIER, WALK_EDGES, walkRoute, nearestWalk, walkNode, pathDist, pkHeight } from './park.js';
import { ATTRS, PARK_HOURS, parkOpenNow, attTask } from './attractions.js';
import { paint, box, cyl, meshOf, VC } from './flatrides.js';

const P = () => G.player;
const money = (n) => '$' + Math.round(n).toLocaleString();
const nowMin = () => 540 + G.time + (G.clockOffset || 0);
const kiosk = (x, z, label, open, r = 2.8, when) => { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; };
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 700);
}
const placeAt = (x, z) => { const p = P(); if (p.vehicle) p.exitVehicle(); const [cx, cz] = collideCircle(G.static, x, z, 0.4, groundY(x, z, 600), 1.7); p.pos.set(cx, groundY(cx, cz, 600), cz); p.vy = 0; };
const glowList = [];
function glowMat(c, base = 0.35) { const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: base }); m.userData.base = base; glowList.push(m); return m; }

// ================================================================== saved state and the park's books
const S = { annual: false, rides: 0, spent: 0, nights: 0 };
const PARK = {
  revenue: 0, costs: 0, wages: 0, guestsToday: 0, ticketsSold: 0, mealsSold: 0, ticketExp: -1,
  prices: { adult: 65, kid: 45, annual: 390 },
};
// the player's ticket: a day pass lasts until closing time; the annual pass forever
const minsToClose = () => { const m = gameClock().mins, c = PARK_HOURS.close * 60; return m < c ? c - m : 1440 - m + c; };
function hasTicket() { return S.annual || nowMin() < PARK.ticketExp; }
function buyDayPass() { PARK.ticketExp = nowMin() + minsToClose(); }
PARK.needTicket = () => {
  if (hasTicket()) return true;
  UI.notify('🎟️ You need a park ticket for the rides. Buy one at the <b>taquillas</b> by the gate (Puertas de Maravilla).', 5000);
  return false;
};

// ================================================================== buildings
// a facade box: UVs in metres so the window texture tiles evenly on every face
function facadeBox(w, h, d, tileW = 7, tileH = 6.4) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * size[f][0] / tileW, uv.getY(i) * size[f][1] / tileH); }
  return g;
}
const FAC = {};
function facadeMat(key, st) {
  if (FAC[key]) return FAC[key];
  const f = TX.facade(st); f.map.wrapS = f.map.wrapT = THREE.RepeatWrapping; f.map.repeat.set(1, 1);
  const m = new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 0.9, metalness: 0.1, emissive: 0xffe2b0, emissiveMap: f.map, emissiveIntensity: 0.06 });
  m.userData.base = 0.06; glowList.push(m);
  return (FAC[key] = m);
}
// a sign board facing direction f (radians, forward = (sin f, cos f))
function signBoard(x, y, z, f, w, h, title, sub, bg, fg = '#ffffff') {
  const tex = TX.sign(title, sub, bg, fg);
  const m = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, side: THREE.DoubleSide });
  m.userData.base = 0.35; glowList.push(m);
  const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); b.position.set(x, y, z); b.rotation.y = f; b.userData.noBatch = true; G.scene.add(b);
  return b;
}
// a park stall / shop: walls on three sides, an open counter front, a striped awning, a sign. Returns its spots
function stall(def) {
  const { x, z, f, w = 12, d = 9, h = 4.2, color = 0xf4e9d8, trim = 0x7a1f5c, name, sub = '', bg = '#7a1f5c' } = def;
  const y = pkHeight(x, z), fx = Math.sin(f), fz = Math.cos(f);
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = f; grp.userData.noBatch = true; G.scene.add(grp);
  const parts = [
    box(w, h, 0.3, color, 0, h / 2, -d / 2), box(0.3, h, d, color, -w / 2, h / 2, 0), box(0.3, h, d, color, w / 2, h / 2, 0),
    box(w + 0.6, 0.35, d + 0.6, trim, 0, h + 0.17, 0), box(w, 0.15, d, 0xcfc6b4, 0, 0.07, 0),
    box(w - 1, 1.05, 0.6, trim, 0, 0.52, d / 2 - 0.5), box(w - 1, 0.08, 0.8, 0xf2f2f2, 0, 1.08, d / 2 - 0.5),
  ];
  for (let i = 0; i < 8; i++) parts.push(box(w / 8, 0.12, 1.8, i % 2 ? 0xffffff : trim, -w / 2 + w / 16 + i * w / 8, h - 0.4, d / 2 + 0.8, -0.35));
  meshOf(parts, grp);
  signBoard(x + fx * (d / 2 + 0.25), y + h + 1.0, z + fz * (d / 2 + 0.25), f, Math.min(w, 9), 1.4, name, sub, bg);
  // the walls behind the counter are solid (the front 2.5 m is the vendor's side of the counter)
  {
    const lx = [-w / 2, w / 2], lz = [-d / 2, d / 2 - 2.5], c = Math.cos(f), s = Math.sin(f);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const a of lx) for (const b of lz) { const wx = x + a * c + b * s, wz = z - a * s + b * c; x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz); }
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y, maxY: y + h + 0.5 });
  }
  // where things happen: the counter (vendor inside), the customer's spot outside, a door point for visitors
  const out = (o) => [x + fx * o, z + fz * o];
  return { at: out(d / 2 + 2.2), vendor: out(d / 2 - 1.3), door: out(d / 2 + 1.6), x, z, f, name };
}

// ================================================================== the places
const PLACES = { booths: [], food: [], shops: [], wc: [], aid: null, guest: null, benches: [], shed: [-1460, -2000], hotels: [] };
const FOOD = {
  'TAQUERÍA TORMENTA': [['Tacos al pastor (3)', 9, 35], ['Quesadilla', 7, 30], ['Horchata', 4, 10]],
  'PIZZERÍA COLOSO': [['Slice of pizza', 6, 30], ['Whole pizza', 18, 70], ['Lemonade', 4, 10]],
  'BURGER VELOCITY': [['Velocity burger + fries', 14, 55], ['Hot dog', 7, 30], ['Milkshake', 6, 15]],
  'DULCES RATÓN': [['Candy floss', 5, 10], ['Caramel apple', 5, 15], ['Ice lolly', 3, 8]],
  'HELADERÍA MARAVILLA': [['Two scoops', 5, 12], ['Sundae', 8, 20], ['Iced coffee', 5, 10]],
  'CHURRERÍA': [['Churros + chocolate', 7, 25], ['Churros (6)', 5, 18], ['Hot chocolate', 4, 12]],
};
function foodMenu(s) {
  const items = FOOD[s.name].map(([n, p, hp]) => ({ name: n, price: p, kind: 'custom', buy: () => { const pl = P(); pl.health = Math.min(100, pl.health + hp); PARK.revenue += p; PARK.mealsSold++; S.spent += p; UI.notify(`🍴 ${n}: +${hp} HP`, 2500); } }));
  menu(s.name, 'PARQUE MARAVILLA', items, s.at, { greet: [] });
}
function souvenirMenu(s) {
  const hat = (label, hatType, c, price) => ({ name: label, price, kind: 'custom', buy: () => { const pl = P(); recolor(pl, { ...pl.look, hat: hatType, hatC: c }); PARK.revenue += price; S.spent += price; UI.notify(`🛍️ ${label}: looking good.`, 2500); } });
  menu(s.name, 'SOUVENIRS • PARQUE MARAVILLA', [
    hat('Maravilla cap (purple)', 'cap', 0x7a1f5c, 22), hat('Velocity cap (red)', 'cap', 0xc81e2e, 22), hat('Coloso cap (blue)', 'cap', 0x1d5fbf, 22),
    { name: 'Maravilla T-shirt', price: 28, kind: 'custom', buy: () => { const pl = P(); recolor(pl, { ...pl.look, shirt: pick([0x7a1f5c, 0xc81e2e, 0x1d5fbf, 0x2a9d8f]) }); PARK.revenue += 28; S.spent += 28; UI.notify('🛍️ A Parque Maravilla T-shirt.', 2500); } },
    { name: 'On-ride photo (your last ride)', price: 15, kind: 'custom', buy: () => { if (!S.rides) { UI.notify('📸 Ride something first: the cameras are on the big drops.', 3000); return false; } PARK.revenue += 15; S.spent += 15; UI.notify('📸 There you are, mid-scream. Framed and bagged.', 3000); } },
  ], s.at, { greet: [] });
}
function rideBoard() {
  return ATTRS.map((a) => `${a.status === 'open' ? '🟢' : a.status === 'broken' ? '🔴' : '⚪'} <b>${a.name}</b>: ${a.status === 'open' ? `${a.waitMin()} min` : a.status === 'broken' ? 'technical stop' : a.status}`).join('<br>');
}
function parkReport() {
  const profit = PARK.revenue - PARK.costs - PARK.wages;
  const top = [...ATTRS].sort((p, q) => q.served - p.served).slice(0, 3).map((a) => `${a.name} (${a.served})`).join(', ');
  return `🎢 <b>Parque Maravilla today</b><br>Guests in the park: <b>${VIS.length}</b> • tickets sold: ${PARK.ticketsSold} • meals: ${PARK.mealsSold}<br>Takings: <b>${money(PARK.revenue)}</b> • ride running costs: ${money(PARK.costs)} • wages: ${money(PARK.wages)}<br>Result: <b>${profit >= 0 ? '+' : ''}${money(profit)}</b><br>Riders: ${ATTRS.reduce((n, a) => n + a.served, 0)} • breakdowns: ${ATTRS.reduce((n, a) => n + a.breakdowns, 0)}<br>Most popular: ${top || '—'}`;
}
function guestMenu(s) {
  menu('GUEST SERVICES', `OPEN ${PARK_HOURS.open}:00–${PARK_HOURS.close}:00 • LOST & FOUND • INFO`, [
    { name: 'Ride status board', price: 0, kind: 'custom', buy: () => { UI.notify(rideBoard(), 12000); return false; } },
    { name: 'Park report (management)', price: 0, kind: 'custom', buy: () => { UI.notify(parkReport(), 12000); return false; } },
    { name: 'Your visit', price: 0, kind: 'custom', buy: () => { UI.notify(`🎟️ ${S.annual ? 'Annual pass holder' : hasTicket() ? `Day pass valid until ${PARK_HOURS.close}:00` : 'No ticket yet'} • rides taken: ${S.rides} • spent here: ${money(S.spent)}`, 6000); return false; } },
  ], s.at, { greet: [] });
}
function ticketMenu(b) {
  menu('TAQUILLA', `PARQUE MARAVILLA • OPEN ${PARK_HOURS.open}:00–${PARK_HOURS.close}:00 • ALL RIDES INCLUDED, FAST LANE FOR TICKET HOLDERS`, [
    { name: 'Day pass (adult)', note: hasTicket() ? 'you already have one' : `valid until ${PARK_HOURS.close}:00`, price: PARK.prices.adult, kind: 'custom', buy: () => { if (hasTicket()) { UI.notify('🎟️ Your ticket is still valid.', 2500); return false; } buyDayPass(); PARK.revenue += PARK.prices.adult; PARK.ticketsSold++; S.spent += PARK.prices.adult; UI.notify(`🎟️ Day pass: every ride, fast lane included, until ${PARK_HOURS.close}:00. Have fun!`, 4000); } },
    { name: 'Annual pass', note: S.annual ? 'you have one' : 'every day, forever', price: PARK.prices.annual, kind: 'custom', buy: () => { if (S.annual) { UI.notify('🎟️ You already hold an annual pass.', 2500); return false; } S.annual = true; PARK.revenue += PARK.prices.annual; S.spent += PARK.prices.annual; UI.notify('🎟️ Annual pass! Walk straight onto any ride, any day.', 4000); } },
    { name: 'Opening hours and prices', price: 0, kind: 'custom', buy: () => { UI.notify(`🕘 Open ${PARK_HOURS.open}:00–${PARK_HOURS.close}:00. Day pass ${money(PARK.prices.adult)} (children ${money(PARK.prices.kid)}), annual pass ${money(PARK.prices.annual)}. Rides: 6 coasters and 7 flat rides.`, 7000); return false; } },
  ], b.at, { greet: [] });
}
const sleepHotel = (h) => { UI.closeMenu(); fade(() => { const pl = P(); pl.health = Math.max(pl.health, 100); setClock(8); S.nights++; PARK.revenue += h.price; buyDayPass(); PARK.ticketExp = nowMin() + (PARK_HOURS.close - 8) * 60; UI.notify(`🛏️ ${h.name}: good morning! Your room includes today's park pass.`, 6000); }); return true; };
function hotelMenu(h) {
  menu(h.name.toUpperCase(), `${h.key === 'gran' ? '★★★★★' : '★★★★'} • RECEPTION • PARK TICKETS INCLUDED`, [
    { name: 'A room for the night (sleep until 08:00, park pass included)', price: h.price, kind: 'custom', buy: () => sleepHotel(h) },
    { name: h.key === 'gran' ? 'Dinner at the Gran Comedor' : 'Beach-bar dinner', price: h.key === 'gran' ? 45 : 24, kind: 'custom', buy: () => { const pl = P(); pl.health = 100; PARK.revenue += h.key === 'gran' ? 45 : 24; UI.notify('🍽️ A long dinner with a view of the rides lit up.', 3500); } },
  ], h.at, { greet: [] });
}

function buildPlaces() {
  const N = 0, Sx = Math.PI;   // facing +z (south) / -z (north)
  // ---- the gate: an arch over the opening in the fence, turnstiles, security
  {
    const gx = GATE.x, gz = GATE.z, y = pkHeight(gx, gz), half = GATE.w / 2;
    const parts = [];
    for (const s of [-1, 1]) parts.push(box(2.6, 12, 2.6, 0x7a1f5c, 0, 6, s * (half + 1.3)), box(3.2, 1, 3.2, 0xe9c46a, 0, 12.4, s * (half + 1.3)));
    parts.push(box(2, 2.2, GATE.w + 5.2, 0x7a1f5c, 0, 10.4, 0));
    for (let k = -6; k <= 6; k++) parts.push(box(1.2, 1.0, 0.18, 0x8a929c, -1.5, 0.5, k * 2.6), cyl(0.09, 0.09, 0.9, 0xc0c4c8, -1.5, 0.95, k * 2.6 + 0.5, Math.PI / 2, 0, 0, 6));
    const grp = new THREE.Group(); grp.position.set(gx, y, gz); grp.userData.noBatch = true; G.scene.add(grp); meshOf(parts, grp);
    for (const s of [-1, 1]) G.static.add({ minX: gx - 1.3, maxX: gx + 1.3, minZ: gz + s * (half + 1.3) - 1.3, maxZ: gz + s * (half + 1.3) + 1.3, minY: y, maxY: y + 12 });
    signBoard(gx + 1.05, y + 10.4, gz, Math.PI / 2, 30, 2.1, 'PARQUE MARAVILLA', 'ISLA MARAVILLA • 6 COASTERS • 7 FLAT RIDES • OPEN 9:00–23:00', '#7a1f5c');
    signBoard(gx - 1.05, y + 10.4, gz, -Math.PI / 2, 30, 2.1, 'HASTA PRONTO', 'THANKS FOR VISITING PARQUE MARAVILLA', '#7a1f5c');
    const bulbs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, GATE.w + 5), glowMat(0xfff0b0, 0.2)); bulbs.position.set(gx + 1.1, y + 9.1, gz); G.scene.add(bulbs);
    kiosk(gx + 2, gz, '', () => { UI.notify(hasTicket() ? '🎟️ Ticket scanned. ¡Bienvenido a Parque Maravilla!' : '🎟️ No ticket yet: the taquillas are just outside, either side of the plaza. You can walk in, but the rides check tickets.', 4500); }, 6, () => !P().vehicle);
    Object.defineProperty(G.kiosks[G.kiosks.length - 1], 'label', { get: () => (parkOpenNow() ? `🎟️ Turnstiles: ${hasTicket() ? 'show your ticket' : 'no ticket yet'}` : `🎟️ The park is closed (opens at ${PARK_HOURS.open}:00)`) });
  }
  // ---- ticket booths either side of the gate plaza
  for (const [x, z, f] of [[-1384, -1966, N], [-1384, -1884, Sx]]) {
    const b = stall({ x, z, f, w: 8, d: 5, h: 3.6, color: 0xfff6e6, trim: 0x7a1f5c, name: 'TAQUILLA', sub: `TICKETS • DAY PASS ${money(PARK.prices.adult)}`, bg: '#7a1f5c' });
    PLACES.booths.push(b);
    kiosk(b.at[0], b.at[1], '🎟️ Taquilla: buy a park ticket', () => ticketMenu(b), 3);
  }
  // ---- the entrance avenue: shops north, food and toilets south
  const sv = stall({ x: -1440, z: -1948, f: N, w: 14, d: 10, color: 0xfff6e6, trim: 0x7a1f5c, name: 'TIENDA MARAVILLA', sub: 'SOUVENIRS • CAPS • SHIRTS • ON-RIDE PHOTOS' });
  PLACES.shops.push(sv); kiosk(sv.at[0], sv.at[1], '🛍️ Tienda Maravilla: souvenirs', () => souvenirMenu(sv), 3.2);
  const gs = stall({ x: -1475, z: -1948, f: N, w: 12, d: 10, color: 0xe8f1f8, trim: 0x1d5fbf, name: 'GUEST SERVICES', sub: 'INFO • RIDE STATUS • LOST & FOUND', bg: '#1d5fbf' });
  PLACES.guest = gs; kiosk(gs.at[0], gs.at[1], 'ℹ️ Guest Services: ride status, park report', () => guestMenu(gs), 3.2);
  const aid = stall({ x: -1510, z: -1948, f: N, w: 12, d: 10, color: 0xffffff, trim: 0xc81e2e, name: 'PRIMEROS AUXILIOS', sub: 'FIRST AID • FREE', bg: '#c81e2e' });
  PLACES.aid = aid; kiosk(aid.at[0], aid.at[1], '⛑️ First aid (free)', () => { const pl = P(); pl.health = 100; UI.notify('⛑️ The park nurse patches you up. Free of charge.', 3000); }, 3.2);
  const ice = stall({ x: -1440, z: -1902, f: Sx, w: 12, d: 9, color: 0xfff1f6, trim: 0xf15bb5, name: 'HELADERÍA MARAVILLA', sub: 'ICE CREAM', bg: '#f15bb5' });
  const wc1 = stall({ x: -1475, z: -1902, f: Sx, w: 12, d: 9, color: 0xe6e6e6, trim: 0x457b9d, name: 'ASEOS', sub: 'TOILETS • BABY CHANGE', bg: '#457b9d' });
  const chu = stall({ x: -1510, z: -1902, f: Sx, w: 12, d: 9, color: 0xfff3d6, trim: 0xe76f51, name: 'CHURRERÍA', sub: 'CHURROS • HOT CHOCOLATE', bg: '#e76f51' });
  PLACES.wc.push(wc1);
  // ---- around the park: food stalls, more toilets, the mechanics' workshop
  const taq = stall({ x: -1905, z: -1910, f: Math.PI, w: 11, d: 8, color: 0xfff3d6, trim: 0x2a9d8f, name: 'TAQUERÍA TORMENTA', sub: 'TACOS • QUESADILLAS', bg: '#2a9d8f' });
  const piz = stall({ x: -1786, z: -1810, f: -Math.PI / 2, w: 11, d: 8, color: 0xfff6e6, trim: 0x1d5fbf, name: 'PIZZERÍA COLOSO', sub: 'PIZZA BY THE SLICE', bg: '#1d5fbf' });
  const bur = stall({ x: -1690, z: -2128, f: -Math.PI / 2, w: 11, d: 8, color: 0xfff6e6, trim: 0xc81e2e, name: 'BURGER VELOCITY', sub: 'BURGERS • HOT DOGS', bg: '#c81e2e' });
  const dul = stall({ x: -1655, z: -1695, f: Math.PI / 2, w: 9, d: 7, color: 0xfff1f6, trim: 0xff6b9a, name: 'DULCES RATÓN', sub: 'SWEETS', bg: '#ff6b9a' });
  const wc2 = stall({ x: -1815, z: -1815, f: Math.PI / 2, w: 10, d: 8, color: 0xe6e6e6, trim: 0x457b9d, name: 'ASEOS', sub: 'TOILETS', bg: '#457b9d' });
  PLACES.wc.push(wc2);
  for (const s of [ice, chu, taq, piz, bur, dul]) { PLACES.food.push(s); kiosk(s.at[0], s.at[1], `🍴 ${s.name}`, () => foodMenu(s), 3.2); }
  for (const s of PLACES.wc) kiosk(s.at[0], s.at[1], '🚻 Toilets', () => UI.notify('🚻 Ahh. Much better.', 2000), 3);
  const shed = stall({ x: PLACES.shed[0], z: PLACES.shed[1], f: -Math.PI / 2, w: 12, d: 10, color: 0xb7bcc2, trim: 0x39414c, name: 'TALLER', sub: 'RIDE MAINTENANCE • STAFF ONLY', bg: '#39414c' });
  PLACES.shedAt = shed.door;
  // ---- benches along the paths (visitors rest on them)
  {
    const parts = [], tracks = G.coasters || [], flats = G.flatRides || [];
    const clear = (x, z) => {
      for (const co of tracks) { const T = co.tr; for (let i = 0; i < T.n; i += 4) if (Math.abs(T.X[i] - x) < 12 && Math.abs(T.Z[i] - z) < 12 && T.Y[i] - pkHeight(x, z) < 10) return false; }
      for (const fr of flats) if (Math.hypot(fr.x - x, fr.z - z) < 28) return false;
      for (const a of ATTRS) if (Math.hypot(a.entry[0] - x, a.entry[1] - z) < 20) return false;
      return true;
    };
    let side = 1;
    for (const [ka, kb, w] of WALK_EDGES) {
      const A = walkNode(ka), B = walkNode(kb), L = Math.hypot(B.x - A.x, B.z - A.z), dx = (B.x - A.x) / L, dz = (B.z - A.z) / L, nx = -dz, nz = dx;
      if (ka.startsWith('o') || ka.startsWith('p') || ka.startsWith('h')) continue;   // outside the park
      for (let s = 20; s < L - 15; s += 45) {
        side = -side; const o = w / 2 + 1.1, x = A.x + dx * s + nx * o * side, z = A.z + dz * s + nz * o * side;
        if (!clear(x, z)) continue;
        const f = Math.atan2(-nx * side, -nz * side), y = pkHeight(x, z);
        const g = [box(1.8, 0.08, 0.5, 0x8a5a3c, 0, 0.46, 0), box(1.8, 0.45, 0.06, 0x8a5a3c, 0, 0.75, -0.24), box(0.08, 0.46, 0.5, 0x2b3340, -0.8, 0.23, 0), box(0.08, 0.46, 0.5, 0x2b3340, 0.8, 0.23, 0)];
        for (const gg of g) { gg.rotateY(f); gg.translate(x, y, z); parts.push(gg); }
        PLACES.benches.push({ x: x + Math.sin(f) * 0.15, z: z + Math.cos(f) * 0.15, f, used: null });
      }
    }
    if (parts.length) { const m = new THREE.Mesh(mergeGeometries(parts), VC); m.receiveShadow = true; m.userData.noBatch = true; G.scene.add(m); }
  }
  // ---- the hotels: the Gran Hotel tower (north) and the Hotel Playa Faro (south beach)
  for (const h of HOTELS) {
    const cx = (h.minX + h.maxX) / 2, cz = (h.minZ + h.maxZ) / 2, y = pkHeight(cx, cz), gran = h.key === 'gran';
    const W = gran ? 70 : 90, D = gran ? 26 : 22, H = gran ? 44.8 : 16;
    const mat = facadeMat(h.key, gran ? { wall: '#efe6d2', frame: '#7a1f5c', glass: '#2a3644', glassTop: '#9fb8cf', glassBot: '#18212b', winW: 0.72, winH: 0.66 } : { wall: '#f6f1e6', frame: '#2a9d8f', glass: '#26323e', glassTop: '#8fc0c9', glassBot: '#16222a', winW: 0.8, winH: 0.6 });
    const body = new THREE.Mesh(facadeBox(W, H, D), mat); body.position.set(cx, y + H / 2, cz - 8); body.castShadow = true; body.receiveShadow = true; body.userData.noBatch = true; G.scene.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 1, 1.2, D + 1), new THREE.MeshStandardMaterial({ color: gran ? 0x7a1f5c : 0x2a9d8f, roughness: 0.6 })); roof.position.set(cx, y + H + 0.6, cz - 8); G.scene.add(roof);
    // the entrance canopy faces the avenue (east)
    const canopyX = cx + W / 2 - 12;
    const can = new THREE.Mesh(mergeGeometries([box(14, 0.4, 8, 0xe9c46a, 0, 4.2, 0), cyl(0.15, 0.15, 4.2, 0xdddddd, -6.5, 2.1, 3.5), cyl(0.15, 0.15, 4.2, 0xdddddd, 6.5, 2.1, 3.5)]), VC);
    can.position.set(canopyX, y, cz - 8 + D / 2 + 3.5); G.scene.add(can);
    G.static.add({ minX: cx - W / 2, maxX: cx + W / 2, minZ: cz - 8 - D / 2, maxZ: cz - 8 + D / 2, minY: y, maxY: y + H + 1.2 });
    signBoard(cx, y + H + 3.2, cz - 8 + D / 2 + 0.6, 0, gran ? 34 : 30, gran ? 4 : 3.2, h.name.toUpperCase(), gran ? 'PARQUE MARAVILLA RESORT' : 'BEACH HOTEL • PARQUE MARAVILLA', gran ? '#7a1f5c' : '#2a9d8f');
    const hh = { ...h, at: [canopyX, cz - 8 + D / 2 + 5] };
    PLACES.hotels.push(hh);
    kiosk(hh.at[0], hh.at[1], `🏨 ${h.name}: reception`, () => hotelMenu(hh), 3.5);
  }
  // ---- the car parks: visitors' cars (the lots fill up as the park does)
  {
    const slots = [];
    for (const l of LOTS) for (let x = l.minX + 6; x < l.maxX - 4; x += 2.8) for (const z of [l.minZ + 8, l.minZ + 14, l.minZ + 34, l.minZ + 40, l.minZ + 60, l.minZ + 66, l.minZ + 86, l.minZ + 92, l.minZ + 112, l.minZ + 118]) if (z < l.maxZ - 4) slots.push([x, z]);
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    const carG = mergeGeometries([paint(new THREE.BoxGeometry(1.8, 0.75, 4.2).translate(0, 0.6, 0), 0xffffff), paint(new THREE.BoxGeometry(1.6, 0.6, 2.2).translate(0, 1.25, -0.2), 0x9fb3c4)]);
    const im = new THREE.InstancedMesh(carG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.4 }), slots.length);
    const m4 = new THREE.Matrix4(), cc = new THREE.Color(), COLS = [0xc81e2e, 0xf2f2f2, 0x111111, 0x1d5fbf, 0x8a929c, 0x2a9d8f, 0xe9c46a, 0x5b4636];
    slots.forEach(([x, z], i) => { m4.makeRotationY(Math.random() < 0.5 ? 0 : Math.PI); m4.setPosition(x, pkHeight(x, z), z); im.setMatrixAt(i, m4); im.setColorAt(i, cc.set(pick(COLS))); });
    im.count = 0; im.castShadow = true; im.userData.noBatch = true; G.scene.add(im);
    PLACES.lot = { im, max: slots.length };
  }
  // ---- the water shuttle at the pier ↔ Puerto Aurora's ferry terminal
  {
    const [px, pz] = PK_SPOTS.pier;
    signBoard(px + 4, pkHeight(px + 4, pz) + 3, pz - 4, -Math.PI / 2, 5, 1, 'LANCHA MARAVILLA', 'WATER SHUTTLE • PUERTO AURORA', '#1d5fbf');
    kiosk(px, pz - 6, '⛴️ Water shuttle to Puerto Aurora ($8)', () => { if (G.money < 8) { UI.notify("You can't afford the fare."); return; } G.money -= 8; SFX.cash && SFX.cash(); fade(() => { const k = BO_SPOTS.ferryIsland.kiosk; placeAt(k[0] - 6, k[1] - 6); UI.notify('⛴️ Puerto Aurora ferry terminal. The shuttle back leaves from here.', 3500); }); }, 3.5);
    const k = BO_SPOTS.ferryIsland.kiosk;
    kiosk(k[0] - 6, k[1] + 4, '⛴️ Water shuttle to Parque Maravilla ($8)', () => { if (G.money < 8) { UI.notify("You can't afford the fare."); return; } G.money -= 8; SFX.cash && SFX.cash(); fade(() => { placeAt(px, pz - 10); UI.notify('⛴️ Isla Maravilla pier. The park gate is a short walk north.', 3500); }); }, 3);
  }
}

// ================================================================== people
const VIS = [], STAFF = [];
const PARK_SHIRTS = [0xe63946, 0xf4a261, 0xe9c46a, 0x2a9d8f, 0x457b9d, 0x9b5de5, 0xf15bb5, 0xffffff, 0x1d3557, 0x06d6a0];
const UNIFORM = { shirt: 0x7a1f5c, pants: 0x1d2b3a, shoes: 0x111111, hat: 'cap', hatC: 0x7a1f5c };
function person(x, z, look, extra) {
  const q = new Person('ped', x, z);
  recolor(q, { ...q.look, ...look });
  q.noRecycle = true; q.winter = true; q.boreal = true; q.parkP = true;
  Object.assign(q, extra);
  return q;
}
// walk a list of points, then call done
function walk(q, pts, done, speed = 1.35) { q.go = { pts, i: 0, done, speed }; q.pose = null; }
function routeTo(q, x, z) {
  const a = nearestWalk(q.pos.x, q.pos.z), b = nearestWalk(x, z), keys = walkRoute(a.k, b.k) || [a.k];
  const pts = keys.map((k) => { const n = walkNode(k); return [n.x + rand(-1.2, 1.2), n.z + rand(-1.2, 1.2)]; });
  pts.push([x, z]);
  return pts;
}
function stepGo(q, dt) {
  const g = q.go; if (!g) return false;
  const [x, z] = g.pts[g.i];
  if (q.goTo(x, z, g.speed * (q.wetT > 0 ? 0.85 : 1), dt, 6) < (g.i === g.pts.length - 1 ? 0.6 : 1.6)) {
    g.i++;
    if (g.i >= g.pts.length) { q.go = null; q.speed = 0; g.done && g.done(q); }
  }
  return true;
}
const near = (q, r = 45) => { const pp = P().vehicle ? P().vehicle.pos : P().pos; return Math.hypot(pp.x - q.pos.x, pp.z - q.pos.z) < r; };
const say = (q, lines, chance = 0.5) => { if (near(q, 30) && Math.random() < chance) q.say(pick(lines)); };

// ---------------------------------------------------------------- visitors
function spawnVisitor(inside) {
  let x, z;
  if (inside) { const keys = ['c0', 'c1', 'c2', 'c3', 'a0', 'n1', 'r0', 'k1', 'k2', 's2', 'w0', 'w1', 'e0']; const n = walkNode(pick(keys)); x = n.x + rand(-3, 3); z = n.z + rand(-3, 3); }
  else { const n = walkNode(pick(['pn', 'ps', 'pn', 'ps', 'h1', 'h2', 'pb'])); x = n.x + rand(-4, 4); z = n.z + rand(-4, 4); }
  const kid = Math.random() < 0.22;
  const q = person(x, z, { shirt: pick(PARK_SHIRTS), pants: pick([0x1d2b3a, 0x2b2b2b, 0xd8c9ab, 0x3a5a8c, 0x5b4636]), hat: Math.random() < 0.25 ? 'cap' : null, hatC: pick(PARK_SHIRTS) }, {
    parkV: true, noFreeze: true, kid, thrill: kid ? rand(0, 0.45) : rand(0.05, 1), hunger: rand(0, 0.6), bladder: rand(0, 0.5), tired: rand(0, 0.4),
    leaveAt: nowMin() + rand(150, 600), stage: inside ? 'decide' : 'arrive', rides: 0, wetT: 0,
  });
  q.task = visitorTask;
  if (!inside) PARK.guestsToday++;
  VIS.push(q);
  return q;
}
function removeVisitor(q) {
  for (const a of ATTRS) a.leave(q);
  if (q.bench) { q.bench.used = null; q.bench = null; }
  const i = VIS.indexOf(q); if (i >= 0) VIS.splice(i, 1);
  if (!q.removed) q.remove();
}
function pickRide(q) {
  const open = ATTRS.filter((a) => a.status === 'open' && a.queue.list.length < 140 && !(q.kid && a.thrill > 0.55 && !a.kids) && a !== q.lastRide);
  if (!open.length) return null;
  let best = null, bs = -1;
  for (const a of open) {
    const match = 1 - Math.abs(a.thrill - q.thrill) * 0.8, fam = q.kid && a.kids ? 1.5 : 1;
    const d = Math.hypot(a.entry[0] - q.pos.x, a.entry[1] - q.pos.z);
    const s = (match * fam * rand(0.5, 1.5)) / (1 + a.waitMin() / 20) / (1 + d / 600);
    if (s > bs) { bs = s; best = a; }
  }
  return best;
}
const RIDE_LINES = { coaster: ['¡Otra vez!', 'My legs are jelly!', 'That drop!!', 'Best. Ride. Ever.', '¡Qué miedo!'], water: ['¡Estoy empapado!', 'Soaked to the bone!', 'Worth it.', 'My shoes are full of water…'], flat: ['Wheee!', 'Again, again!', 'I feel dizzy…', '¡Qué divertido!'] };
function afterRide(q, a) {
  q.task = visitorTask; q.stage = 'decide'; q.rides++; q.lastRide = a; q.tired += 0.12; q.hunger += 0.08;
  if (a.kind === 'water') { q.wetT = 45; wetLook(q, true); }
  say(q, RIDE_LINES[a.kind] || RIDE_LINES.flat, 0.45);
  if (a.thrill > 0.6 && Math.random() < 0.3) { q.pose = 'cheer'; q.wait = G.time + 2.5; q.stage = 'pause'; }
}
function wetLook(q, wet) {
  if (wet && !q.dryLook) { q.dryLook = q.look; const c = new THREE.Color(q.look.shirt).multiplyScalar(0.55).getHex(), pc = new THREE.Color(q.look.pants).multiplyScalar(0.6).getHex(); recolor(q, { ...q.look, shirt: c, pants: pc }); }
  else if (!wet && q.dryLook) { recolor(q, q.dryLook); q.dryLook = null; }
}
function goDo(q, at, then, stage) { q.stage = stage; walk(q, routeTo(q, at[0], at[1]), then); }
function visitorTask(q, dt) {
  if (q.wetT > 0) { q.wetT -= dt; if (q.wetT <= 0) wetLook(q, false); else if (Math.random() < dt * 0.02) say(q, ['*squelch*', 'Brrr, still dripping.', 'Should have worn a poncho.'], 0.6); }
  q.hunger += dt * 0.0018; q.bladder += dt * 0.0015; q.tired += dt * 0.0008;
  if (stepGo(q, dt)) return;
  if (q.stage === 'pause' || q.stage === 'eat' || q.stage === 'rest' || q.stage === 'wc' || q.stage === 'buy' || q.stage === 'photo') {
    q.speed = 0;
    if (q.bench) q.face(q.bench.x + Math.sin(q.bench.f) * 3, q.bench.z + Math.cos(q.bench.f) * 3, dt, 4);
    if (G.time < q.wait) return;
    if (q.stage === 'wc') q.root.visible = true;
    if (q.bench) { q.bench.used = null; q.bench = null; }
    q.pose = null; q.stage = 'decide';
  }
  if (q.stage === 'arrive') {   // buy a ticket first
    const b = pick(PLACES.booths);
    goDo(q, [b.at[0] + rand(-1.5, 1.5), b.at[1] + rand(-0.5, 0.5)], (qq) => { qq.stage = 'pause'; qq.pose = 'talk'; qq.wait = G.time + rand(3, 6); const pr = qq.kid ? PARK.prices.kid : PARK.prices.adult; PARK.revenue += pr; PARK.ticketsSold++; }, 'walk');
    return;
  }
  if (q.stage === 'leave') return;
  if (q.stage !== 'decide') return;
  // what next?
  if (!parkOpenNow() || nowMin() > q.leaveAt || q.tired > 1.4) {
    q.stage = 'leave'; const home = walkNode(pick(['pn', 'ps', 'h1', 'h2', 'pb']));
    walk(q, [...routeTo(q, walkNode('g1').x, walkNode('g1').z), ...routeTo({ pos: { x: walkNode('g1').x, z: walkNode('g1').z } }, home.x, home.z)], (qq) => removeVisitor(qq));
    return;
  }
  if (q.bladder > 1 && PLACES.wc.length) {
    const w = PLACES.wc.reduce((m, s) => (Math.hypot(s.door[0] - q.pos.x, s.door[1] - q.pos.z) < Math.hypot(m.door[0] - q.pos.x, m.door[1] - q.pos.z) ? s : m));
    goDo(q, w.door, (qq) => { qq.stage = 'wc'; qq.root.visible = false; qq.wait = G.time + rand(15, 30); qq.bladder = 0; }, 'walk');
    return;
  }
  if (q.hunger > 1 && PLACES.food.length) {
    const s = PLACES.food.reduce((m, f) => (Math.hypot(f.at[0] - q.pos.x, f.at[1] - q.pos.z) < Math.hypot(m.at[0] - q.pos.x, m.at[1] - q.pos.z) ? f : m));
    goDo(q, [s.at[0] + rand(-2, 2), s.at[1] + rand(-0.5, 0.5)], (qq) => {
      const [n, p] = pick(FOOD[s.name]); PARK.revenue += p; PARK.mealsSold++; qq.hunger = 0;
      qq.stage = 'eat'; qq.pose = 'phone'; qq.wait = G.time + rand(20, 40); say(qq, [`Mmm, ${n.toLowerCase()}.`, '¡Qué rico!', 'Just what I needed.'], 0.3);
    }, 'walk');
    return;
  }
  if (q.tired > 0.8) {
    const free = PLACES.benches.filter((b) => !b.used).sort((p, r) => Math.hypot(p.x - q.pos.x, p.z - q.pos.z) - Math.hypot(r.x - q.pos.x, r.z - q.pos.z))[0];
    if (free && Math.hypot(free.x - q.pos.x, free.z - q.pos.z) < 250) {
      free.used = q;
      goDo(q, [free.x, free.z], (qq) => { qq.bench = free; qq.pos.set(free.x, qq.pos.y + 0.05, free.z); qq.stage = 'rest'; qq.pose = 'sit'; qq.wait = G.time + rand(25, 60); qq.tired = 0.1; }, 'walk');
      return;
    }
  }
  const r = Math.random();
  if (r < 0.08 && PLACES.shops.length) {
    const s = pick(PLACES.shops);
    goDo(q, [s.at[0] + rand(-2, 2), s.at[1]], (qq) => { qq.stage = 'buy'; qq.pose = 'talk'; qq.wait = G.time + rand(6, 12); if (Math.random() < 0.5) { const p = pick([15, 22, 28]); PARK.revenue += p; if (Math.random() < 0.4) recolor(qq, { ...qq.look, hat: 'cap', hatC: pick([0x7a1f5c, 0xc81e2e, 0x1d5fbf]) }); } }, 'walk');
    return;
  }
  if (r < 0.16) {   // a photo of the nearest coaster
    const co = (G.coasters || []).reduce((m, c) => { const d = Math.hypot(c.trains[0].cars[0].pos.x - q.pos.x, c.trains[0].cars[0].pos.z - q.pos.z); return !m || d < m[1] ? [c, d] : m; }, null);
    if (co) { q.stage = 'photo'; q.pose = 'photo'; q.wait = G.time + rand(4, 8); q.face(co[0].trains[0].cars[0].pos.x, co[0].trains[0].cars[0].pos.z, 1, 100); return; }
  }
  const a = pickRide(q);
  if (!a) { q.stage = 'pause'; q.pose = 'phone'; q.wait = G.time + 10; return; }
  goDo(q, [a.entry[0] + rand(-1, 1), a.entry[1] + rand(-1, 1)], (qq) => {
    if (a.status !== 'open' || !a.join(qq)) { qq.stage = 'pause'; qq.pose = 'talk'; qq.wait = G.time + 4; say(qq, ['Closed? Typical.', 'Maybe later.', 'Aww…'], 0.5); qq.lastRide = a; return; }
    qq.task = attTask; qq.qT = G.time; qq.qA = a; qq.afterRide = (ride) => afterRide(qq, ride);
  }, 'walk');
}

// ---------------------------------------------------------------- staff
function standTask(x, z, fx, fz, poseFn) {
  return (q, dt) => {
    if (stepGo(q, dt)) return;
    if (Math.hypot(q.pos.x - x, q.pos.z - z) > 0.8) { q.pose = null; q.goTo(x, z, 1.2, dt, 5); }
    else { q.speed = 0; q.face(fx, fz, dt, 3); q.pose = poseFn ? poseFn(q) : null; }
  };
}
const MECH = [];
function buildStaff() {
  // ride operators beside each entrance (they phone it in when their ride breaks down)
  for (const a of ATTRS) {
    const q = a.queue; if (!q.dir) continue;
    const ox = a.entry[0] - q.dir[0] * 1.5 - q.perp[0] * 6.5, oz = a.entry[1] - q.dir[1] * 1.5 - q.perp[1] * 6.5;
    const s = person(ox, oz, UNIFORM, { staff: 'operator', ride: a });
    s.task = standTask(ox, oz, a.entry[0] + q.dir[0] * 6, a.entry[1] + q.dir[1] * 6, () => (a.status === 'broken' ? 'phone' : a.status === 'open' ? null : 'talk'));
    STAFF.push(s);
  }
  // vendors and ticket sellers behind their counters, security at the gate
  for (const s of [...PLACES.booths, ...PLACES.food, ...PLACES.shops, PLACES.guest, PLACES.aid]) {
    const v = person(s.vendor[0], s.vendor[1], { ...UNIFORM, shirt: s === PLACES.aid ? 0xffffff : UNIFORM.shirt, hat: s === PLACES.aid ? null : 'cap' }, { staff: 'vendor' });
    v.task = standTask(s.vendor[0], s.vendor[1], s.at[0], s.at[1]);
    STAFF.push(v);
  }
  for (const dz of [-14, 14]) { const gx = GATE.x - 4, gz = GATE.z + dz; const g = person(gx, gz, { shirt: 0x1d2b3a, pants: 0x111111, hat: 'cap', hatC: 0x111111 }, { staff: 'security' }); g.task = standTask(gx, gz, gx + 10, gz); STAFF.push(g); }
  // the mechanics wait at the workshop
  for (let i = 0; i < 2; i++) {
    const [x, z] = [PLACES.shedAt[0] - 2 + i * 4, PLACES.shedAt[1]];
    const m = person(x, z, { shirt: 0xf4a261, pants: 0x1d3557, hat: 'cap', hatC: 0xf4a261 }, { staff: 'mechanic', home: [x, z], job: null, noFreeze: true });
    m.task = mechTask; MECH.push(m); STAFF.push(m);
  }
}
function mechTask(m, dt) {
  if (stepGo(m, dt)) return;
  if (m.job) {
    const a = m.job;
    if (m.stage === 'go') { m.stage = 'fix'; m.until = G.time + rand(20, 35); m.pose = 'talk'; if (a.near && a.near(60)) m.say('Let me take a look…'); }
    if (m.stage === 'fix') {
      m.speed = 0; m.face(a.entry[0], a.entry[1], dt, 3);
      if (G.time > m.until) { a.repaired(); m.job = null; m.pose = null; m.stage = 'home'; walk(m, routeTo(m, m.home[0], m.home[1]), null, 1.5); }
    }
    return;
  }
  if (Math.hypot(m.pos.x - m.home[0], m.pos.z - m.home[1]) > 1) { if (!m.go) walk(m, routeTo(m, m.home[0], m.home[1]), null, 1.5); return; }
  m.speed = 0; m.pose = 'phone';
}
PARK.callMechanic = (a) => {
  const m = MECH.find((x) => !x.job && !x.removed && !x.dead);
  if (!m) return;   // both busy: the ride's own crew sorts it out (attractions.js repairs it after a while)
  m.job = a; m.stage = 'go'; m.jobT = G.time; a.mechanic = m;
  const q = a.queue, wx = a.entry[0] - (q.dir ? q.dir[0] * 2 : 0), wz = a.entry[1] - (q.dir ? q.dir[1] * 2 : 0);
  walk(m, routeTo(m, wx, wz), null, 1.7);
};

// ================================================================== init / update
let built = false, spawnT = 0, nearPark = false, wageT = 0;
const PCX = -1750, PCZ = -1925;
export function initParkLife() {
  if (built || !ATTRS.length) return;
  built = true;
  G.park = PARK;
  buildPlaces();
  G.pkGlow = (G.pkGlow || []).concat(glowList);
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'park', get: () => ({ ...S }), set: (v) => { if (v) Object.assign(S, v); } });
  G.parkDbg = { VIS, STAFF, MECH, PLACES, PARK, S, spawnVisitor };
}
// how busy the park is at this hour (0..1)
function crowd() { const h = gameClock().h + gameClock().m / 60; if (h < PARK_HOURS.open || h >= PARK_HOURS.close - 0.5) return 0; return clamp(0.35 + 0.65 * Math.sin(Math.PI * (h - PARK_HOURS.open) / (PARK_HOURS.close - PARK_HOURS.open)), 0, 1); }
export function updateParkLife(dt) {
  if (!built) return;
  const pp = P().vehicle ? P().vehicle.pos : P().pos, d = Math.hypot(pp.x - PCX, pp.z - PCZ);
  // the player's own rides (for the souvenir photo and the visit summary)
  if (G.parkRides && G.parkRides !== S.lastRides) { S.rides += G.parkRides - (S.lastRides || 0); S.lastRides = G.parkRides; }
  // people only while the player is near (staff stay; visitors go home when the player leaves)
  if (d < 1100 && !nearPark) { nearPark = true; if (!STAFF.length) buildStaff(); const n = Math.round(70 * crowd() * 0.6); for (let i = 0; i < n; i++) spawnVisitor(true); }
  if (d > 1500 && nearPark) { nearPark = false; for (const q of [...VIS]) removeVisitor(q); }
  if (!nearPark) return;
  // wages: every staff member, park hours only (a game minute per second)
  if (parkOpenNow()) { wageT += dt; if (wageT > 1) { PARK.wages += STAFF.length * 18 / 60 * wageT; wageT = 0; } }
  PARK.costs = ATTRS.reduce((n, a) => n + a.cost, 0);
  // arrivals
  const target = Math.round(80 * crowd());
  spawnT -= dt;
  if (spawnT <= 0 && VIS.length < target) { spawnT = rand(1.5, 4); spawnVisitor(false); }
  // housekeeping: give up on very long waits, stranded queuers, mechanics who never arrived (far away)
  for (const q of [...VIS]) {
    if (q.dead || q.removed) { removeVisitor(q); continue; }
    if (q.task === attTask && !q.vehicle && !q.attBoard && q.qA && G.time - q.qT > 900) { q.qA.leave(q); q.task = visitorTask; q.stage = 'pause'; q.pose = 'talk'; q.wait = G.time + 3; say(q, ['This queue is ridiculous.', 'Forget it.'], 0.6); }
    if (q.task === attTask && q.qA && q.qA.status !== 'open' && !q.vehicle && !q.attBoard) { q.qA.leave(q); q.task = visitorTask; q.stage = 'decide'; }
  }
  for (const m of MECH) if (m.job && G.time - m.jobT > 420) { m.job.repaired(); m.job = null; m.stage = 'home'; }
  // the car parks fill as the park does
  if (PLACES.lot) PLACES.lot.im.count = Math.min(PLACES.lot.max, Math.round(PARK.guestsToday * 0.15 + VIS.length * 0.6 + 12 * crowd()));
}
export { PARK, VIS, STAFF };
