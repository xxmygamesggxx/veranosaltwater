// AppCove: the phone's app store, and the apps you can install from it.
//   Snacky (food delivery), ParkSpot (parking), Tides (radio), Buzzline (social), SOS 911 (emergency),
//   Casa Market (property market, an upgrade of the Realty app), and games: Nova Drift (space shooter),
//   Stackfall (falling blocks), Grid Pop (block puzzle) and Pocket Pal (AI chatbot).
// People on the street use the same apps: they stop to post on Buzzline, order Snacky (a courier walks the
// food over) and book Verano Cabs (a taxi drives over and picks them up).
import * as THREE from 'three';
import { G, pick, rand, clamp, toWorld } from './game.js';
import { phoneAPI } from './phone.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { Person } from './people.js';
import { Vehicle, CAR_MODELS, spawnNPCCar } from './vehicle.js';
import { nodes, nearestNode, findPath, areaName, groundY, isWater, landmass, parkedSpots } from './world.js';
import { WEATHER, gameClock } from './weather.js';
import { Wanted } from './wanted.js';
import { losClear } from './physics.js';

const S = { installed: new Set(), installing: {}, posts: [], followers: 14, hi: { nova: 0, stack: 0, pop: 0 }, chat: [], order: null, meter: 0, ticketT: 0, mday: -1, sales: [] };
const P = () => G.player;
const pp = () => (P().vehicle ? P().vehicle.pos : P().pos);
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const money = (n) => '$' + Math.round(n).toLocaleString();
const dist = (x, z) => Math.hypot(x - pp().x, z - pp().z);
const fmtD = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const day = () => Math.floor((540 + G.time + (G.clockOffset || 0)) / 1440);
const wxName = () => (WEATHER[G.weather && G.weather.state] || { name: 'Sunny' }).name;
// deterministic noise for prices and generated names
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function seeded(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const FIRST = ['Marisol', 'Dante', 'Keisha', 'Tomás', 'Brooke', 'Andre', 'Lupe', 'Nate', 'Yesenia', 'Cody', 'Priya', 'Hector', 'Jade', 'Rafa', 'Tamsin', 'Omar', 'Gabi', 'Wes', 'Inés', 'Darnell'];
const LASTI = ['R.', 'M.', 'K.', 'V.', 'P.', 'S.', 'T.', 'D.', 'L.', 'B.'];
const AVC = ['#e0245e', '#1f6feb', '#16a34a', '#f59e0b', '#7c3aed', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7', '#f97316'];

// ======================================================================== catalog
const CATALOG = [
  { id: 'snacky', name: 'Snacky', ic: '🍔', bg: '#ff6a13', cat: 'Food & Drink', rating: 4.6, size: '38 MB', blurb: 'Order from local kitchens and a courier walks it to you, wherever you are. Food heals.' },
  { id: 'parkspot', name: 'ParkSpot', ic: '🅿️', bg: '#1f6feb', cat: 'Navigation', rating: 4.2, size: '21 MB', blurb: 'Live free spaces in every lot, street parking rates, and a meter for your car. Downtown wardens do write tickets.' },
  { id: 'tides', name: 'Tides', ic: '🎵', bg: '#e0245e', cat: 'Music', rating: 4.8, size: '64 MB', blurb: 'Three island radio stations, live: Salt FM, Ceniza Caliente and Neon 88. Keeps playing with the phone away.' },
  { id: 'buzz', name: 'Buzzline', ic: '📣', bg: '#7c3aed', cat: 'Social', rating: 4.1, size: '88 MB', blurb: 'What the islands are talking about right now. Post, collect likes and grow your following.' },
  { id: 'sos', name: 'SOS 911', ic: '🚨', bg: '#d62828', cat: 'Emergency', rating: 4.9, size: '9 MB', blurb: 'Call an ambulance or a patrol car to your location, and see live incidents around you.' },
  { id: 'nova', name: 'Nova Drift', ic: '🚀', bg: '#0b1d3a', cat: 'Games', rating: 4.7, size: '52 MB', blurb: 'Neon arcade shooter. Drift through waves of saucers and rocks. Arrows/mouse to fly, Space/click to fire.' },
  { id: 'stack', name: 'Stackfall', ic: '🧱', bg: '#14b8a6', cat: 'Games', rating: 4.5, size: '17 MB', blurb: 'Falling glass blocks. Fill rows to clear them. ← → move, ↑ rotate, ↓ drop, Space slam.' },
  { id: 'pop', name: 'Grid Pop', ic: '🟪', bg: '#f59e0b', cat: 'Games', rating: 4.6, size: '24 MB', blurb: 'Drag pieces onto the 8×8 board. Fill a row or column to pop it. No timer, no pressure.' },
  { id: 'pal', name: 'Pocket Pal', ic: '🤖', bg: '#ff5fa2', cat: 'Assistant', rating: 4.4, size: '31 MB', blurb: 'Your AI buddy. Ask it anything: tips, ideas, directions, or just chat.' },
];
const installed = (id) => S.installed.has(id);

// ======================================================================== small shared bits
function phoneMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.012), new THREE.MeshStandardMaterial({ color: 0x111316, roughness: 0.4 }));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.13), new THREE.MeshBasicMaterial({ color: pick([0x6fb6ff, 0xffb86b, 0xc69bff, 0x8be9a8]) }));
  scr.position.z = 0.0065; g.add(body, scr);
  g.position.set(0.02, -0.62, 0.07); g.rotation.set(-0.9, 0, 0);
  return g;
}
const bagMat = new THREE.MeshStandardMaterial({ color: 0xff6a13, roughness: 0.7 });
const bagGeo = new THREE.BoxGeometry(0.46, 0.44, 0.3), smallBag = new THREE.BoxGeometry(0.22, 0.26, 0.14);
function onLand(x, z) { return landmass(x, z) && !isWater(x, z, 0); }
// a spot around a point, on land, with a clear walk (line of sight) to the point
function spotNear(x, z, r0, r1) {
  const y = groundY(x, z, 50) + 1;
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * Math.PI * 2, r = rand(r0, r1) * (k < 24 ? 1 : 0.6), sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r;
    if (!onLand(sx, sz)) continue;
    const sy = groundY(sx, sz, y + 4) + 1;
    if (Math.abs(sy - y) < 3 && losClear(G.static, sx, sy, sz, x, y, z) && losClear(G.static, sx, sy + 0.8, sz, x, y + 0.8, z)) return [sx, sz];
  }
  return null;
}
// a person stops and uses their phone for a while, then carries on
function usePhone(p, secs, done) {
  const m = phoneMesh(); p.parts.ArmR.add(m); p.phoneM = m;
  let t = secs;
  p.task = (q, dt) => {
    q.speed = 0; q.pose = 'phone';
    t -= dt;
    if (t <= 0) { stopPhone(q); q.task = null; done && done(q); }
  };
}
function stopPhone(p) { if (p.phoneM) { p.phoneM.parent && p.phoneM.parent.remove(p.phoneM); p.phoneM = null; } p.pose = null; }
function resume(p) { stopPhone(p); p.task = null; p.app = null; if (!p.dead && !p.removed) p.returnToRing(); }

// ======================================================================== Snacky (food delivery)
const MENUS = {
  burger: [['Double Stack Burger', 9, 45], ['Fries & Shake', 6, 25], ['Family Bucket', 22, 100]],
  diner: [['Big Breakfast', 11, 50], ["Gator Po'boy", 13, 55], ['Key Lime Pie', 6, 20]],
  cafe: [['Tapas Plate', 12, 45], ['Café con Leche', 4, 15], ['Paella for Two', 24, 100]],
  bakery: [['Pastelitos (6)', 7, 30], ['Cuban Bread', 4, 15], ['Tres Leches Cake', 14, 60]],
};
let KITCHENS = null;
function kitchens() {
  if (KITCHENS) return KITCHENS;
  KITCHENS = [];
  const title = (t) => t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  let n = 0;
  for (const s of G.shops) {
    if (s.type === 'burger') KITCHENS.push({ shop: s, name: `Big Bite Burgers #${++n}`, kind: 'burger', rating: (4 + hash(n) * 0.8).toFixed(1) });
    if (s.type === 'town' && (s.info.style === 'diner' || s.info.style === 'bakery')) KITCHENS.push({ shop: s, name: title(s.info.title), kind: s.info.style === 'bakery' ? 'bakery' : s.info.cafe || s.def === 'cz_cafe' ? 'cafe' : 'diner', hours: s.info.hours, rating: (4.1 + hash(s.key.length * 7 + KITCHENS.length) * 0.8).toFixed(1) });
  }
  return KITCHENS;
}
const kOpen = (k) => { if (!k.hours) return true; const h = gameClock().h; return h >= k.hours[0] && h < k.hours[1]; };
const kPos = (k) => k.shop.door.out;
const COURIER_LOOK = { shirt: 0xff6a13, pants: 0x22252b, cap: 0xff6a13 };
// a courier walks from somewhere nearby to a person (the player or an NPC) with a Snacky bag
function sendCourier(target, onArrive, onFail) {
  const t = target.pos, st = spotNear(t.x, t.z, 26, 38);
  if (!st) { onFail && onFail(); return null; }
  const c = new Person('ped', st[0], st[1], { look: COURIER_LOOK });
  c.noFreeze = true; c.courier = true; c.name = pick(FIRST) + ' (Snacky)';
  const bag = new THREE.Mesh(bagGeo, bagMat); bag.position.set(0, 1.28, -0.27); bag.castShadow = true; c.root.add(bag);
  let t0 = 0, done = false, stuckT = 0, lastD = 1e9;
  c.task = (q, dt) => {
    t0 += dt;
    if (done) return;
    // blocked by something: hop to a fresh spot with a clear path
    const dd = Math.hypot(target.pos.x - q.pos.x, target.pos.z - q.pos.z);
    stuckT = dd > lastD - 0.02 ? stuckT + dt : 0; lastD = dd;
    if (stuckT > 3) { stuckT = 0; const s2 = spotNear(target.pos.x, target.pos.z, 8, 16); if (s2) q.pos.set(s2[0], groundY(s2[0], s2[1], q.pos.y + 3), s2[1]); }
    if (target.dead || target.removed || t0 > 80 || Math.hypot(target.pos.x - q.pos.x, target.pos.z - q.pos.z) > 160) { done = true; leave(q); onFail && onFail(); return; }
    const d = q.goTo(target.pos.x, target.pos.z, 2.8, dt, 8);
    if (d < 1.5 && !target.vehicle) { done = true; q.face(target.pos.x, target.pos.z, 1); q.root.remove(bag); onArrive(q); setTimeout(() => leave(q), 1800); }
  };
  return c;
}
function leave(c) {
  if (c.dead || c.removed) return;
  const a = Math.random() * 6.28; let t = 0;
  c.task = (q, dt) => { t += dt; q.goTo(q.pos.x + Math.cos(a) * 5, q.pos.z + Math.sin(a) * 5, 1.6, dt, 6); if (t > 14) q.remove(); };
}
function placeOrder(k, item) {
  if (S.order) { UI.notify('You already have an order on the way.'); return; }
  if (!kOpen(k)) { UI.notify(`${k.name} is closed right now.`); return; }
  const [x, z] = kPos(k), d = dist(x, z), fee = 5 + Math.round(d / 150), total = item[1] + fee;
  if (G.money < total) { UI.notify(`That's ${money(total)} with delivery. You're short.`); return; }
  G.phoneLastReason = `Snacky • ${k.name}`; G.money -= total; SFX.cash();
  const eta = clamp(18 + d / 14, 20, 75);
  S.order = { k, item, total, placed: G.time, eta, phase: 'cooking', courier: null };
  UI.notify(`🍔 Order placed: <b>${item[0]}</b> from ${k.name}. ETA ${Math.round(eta)} s.`, 4000);
}
function updateOrder() {
  const o = S.order; if (!o) return;
  const el = G.time - o.placed;
  if (o.phase === 'cooking' && el > o.eta * 0.45) { o.phase = 'enroute'; }
  if (o.phase === 'enroute' && el > o.eta) {
    if (P().vehicle) { if (!o.waitNote) { o.waitNote = true; UI.notify('🛵 Your Snacky courier is here. Get out of the vehicle to collect.'); } return; }
    o.phase = 'arriving';
    o.courier = sendCourier(P(), (c) => {
      c.say(pick([`Snacky for you! ${o.item[0]}, enjoy.`, 'Order up! Careful, it\'s hot.', 'Here you go. Five stars, yeah? 🙏']));
      P().health = Math.min(P().maxHealth || 100, P().health + o.item[2]);
      UI.notify(`🍔 You ate the <b>${o.item[0]}</b>. +${o.item[2]} health.`, 3500); SFX.tone(880, 0.1, 0.2);
      S.order = null;
    }, () => { if (S.order === o) { o.phase = 'enroute'; o.placed = G.time - o.eta + 8; } });
    if (!o.courier) o.phase = 'enroute';
  }
}
function viewSnacky() {
  const o = S.order;
  let h = '';
  if (o) {
    const el = G.time - o.placed, pc = clamp(el / o.eta, 0, 1);
    const st = { cooking: '👩‍🍳 The kitchen is cooking your order', enroute: '🛵 Courier on the way', arriving: '🚶 Courier walking up to you' }[o.phase];
    h += `<div class="card"><b>${esc(o.item[0])}</b> <span class="mute">from ${esc(o.k.name)} • ${money(o.total)}</span><div style="margin-top:4px">${st}</div>
      <div class="bar2"><div style="width:${(pc * 100).toFixed(0)}%;background:linear-gradient(90deg,#ff6a13,#ffc14d)"></div></div><div class="mute">${o.phase === 'arriving' ? 'any second now' : `about ${Math.max(0, Math.round(o.eta - el))} s`}</div></div>`;
  }
  h += '<div class="mute" style="margin:4px 2px">KITCHENS NEAR YOU</div>';
  const ks = kitchens().map((k) => ({ k, d: dist(...kPos(k)) })).sort((a, b) => a.d - b.d);
  for (const { k, d } of ks) {
    const open = kOpen(k);
    h += `<div class="card" style="padding:8px 12px${open ? '' : ';opacity:.55'}"><div style="display:flex;justify-content:space-between"><b>${esc(k.name)}</b><span>★ ${k.rating}</span></div>
      <div class="mute">${areaName(...kPos(k))} • ${fmtD(d)} • ${open ? `delivery ${money(5 + Math.round(d / 150))}` : `closed (opens ${k.hours[0]}:00)`}</div>
      ${open ? MENUS[k.kind].map((it, i) => `<button class="btn alt" data-ord="${KITCHENS.indexOf(k)}:${i}" style="width:100%;margin-top:5px;display:flex;justify-content:space-between"><span>${esc(it[0])} <span class="mute">+${it[2]} hp</span></span><b>${money(it[1])}</b></button>`).join('') : ''}</div>`;
  }
  return h;
}
function bindSnacky(root) { root.querySelectorAll('[data-ord]').forEach((b) => (b.onclick = () => { const [k, i] = b.dataset.ord.split(':').map(Number); placeOrder(KITCHENS[k], MENUS[KITCHENS[k].kind][i]); phoneAPI.refresh(); })); }

// ======================================================================== ParkSpot
let LOTS = null;
const PAID = { Downtown: 6, 'Midtown North': 5, Southside: 3, 'Old Town': 3, 'Harbor Row': 4, Marina: 4, Westgate: 2, 'Puerto Ceniza': 3 };
function lots() {
  if (LOTS) return LOTS;
  LOTS = [];
  // the city's parking bays (where parked cars spawn), grouped into lots
  for (const [x, z] of parkedSpots) {
    const l = LOTS.find((q) => Math.hypot(q.x - x, q.z - z) < 40);
    if (l) { l.sx += x; l.sz += z; l.n++; l.x = l.sx / l.n; l.z = l.sz / l.n; } else LOTS.push({ x, z, sx: x, sz: z, n: 1 });
  }
  for (const l of LOTS) { l.cap = l.n * 2 + 4; l.area = areaName(l.x, l.z); l.rate = PAID[l.area] ? Math.max(1, PAID[l.area] - 2) : 0; }
  for (const g of G.garages || []) LOTS.push({ x: g.entry[0], z: g.entry[1], cap: 12, area: areaName(g.entry[0], g.entry[1]), rate: 0, garage: true, name: g.name || 'QuickFix garage' });
  return LOTS;
}
function lotFree(l) {
  let occ = 0;
  for (const v of G.vehicles) if (!v.dead && v.speed() < 0.5 && Math.abs(v.pos.x - l.x) < 26 && Math.abs(v.pos.z - l.z) < 26) occ++;
  return Math.max(0, l.cap - occ);
}
const streetRate = (x, z) => PAID[areaName(x, z)] || 0;
function viewPark() {
  const c = G.myCar && !G.myCar.dead && !G.myCar.removed ? G.myCar : null;
  let h = '';
  if (c) {
    const rate = streetRate(c.pos.x, c.pos.z), paidLeft = Math.max(0, S.meter - G.time);
    h += `<div class="card"><b>🚗 ${esc(c.spec.name)}</b><div class="mute">${areaName(c.pos.x, c.pos.z)} • ${fmtD(dist(c.pos.x, c.pos.z))} away${c.driver === P() ? ' • you\'re driving it' : ''}</div>
      <div style="margin-top:4px">${rate ? `Street parking here: <b>${money(rate)}/h</b> • ${paidLeft > 0 ? `<b style="color:#5be37d">meter paid, ${Math.ceil(paidLeft / 60)} game-h left</b>` : '<b style="color:#ff6b5a">meter not paid</b>'}` : 'Free parking here.'}</div>
      ${rate ? `<button class="btn" id="pkpay" style="margin-top:6px">Pay meter: 2 hours for ${money(rate * 2)}</button>` : ''}
      <button class="btn alt" id="pkcar" style="margin-top:6px">Waypoint to my car</button></div>`;
  } else h += '<div class="card mute">No car of yours on the street. Buy one at a dealer and ParkSpot will watch its meter.</div>';
  h += `<div class="mute" style="margin:4px 2px">LOTS NEAR YOU • ${S.tickets || 0} ticket${S.tickets === 1 ? '' : 's'} so far</div>`;
  const ls = lots().map((l) => ({ l, d: dist(l.x, l.z) })).sort((a, b) => a.d - b.d).slice(0, 8);
  for (const { l, d } of ls) {
    const free = lotFree(l), pc = free / l.cap;
    h += `<div class="card" style="padding:8px 12px"><div style="display:flex;justify-content:space-between"><b>${l.garage ? '🔧 ' + esc(l.name) : '🅿️ ' + esc(l.area) + ' lot'}</b><b style="color:${pc > 0.4 ? '#5be37d' : pc > 0.1 ? '#f0c419' : '#ff6b5a'}">${free} free</b></div>
      <div class="mute">${fmtD(d)} • ${l.cap} spaces • ${l.rate ? money(l.rate) + '/h' : 'free'}</div>
      <div class="bar2"><div style="width:${((1 - pc) * 100).toFixed(0)}%;background:${pc > 0.4 ? '#2f7cf6' : '#ff6b5a'}"></div></div>
      <button class="btn alt" data-lot="${LOTS.indexOf(l)}" style="margin-top:6px">Navigate</button></div>`;
  }
  return h + '<div class="mute" style="margin:2px 2px 12px">Street parking in the paid districts is checked by wardens. Unpaid cars get a $45 ticket.</div>';
}
function bindPark(root) {
  const pay = root.querySelector('#pkpay');
  if (pay) pay.onclick = () => { const c = G.myCar, r = streetRate(c.pos.x, c.pos.z) * 2; if (G.money < r) { UI.notify('Not enough cash.'); return; } G.phoneLastReason = 'ParkSpot meter'; G.money -= r; SFX.cash(); S.meter = Math.max(S.meter, G.time) + 120; S.meterAt = [c.pos.x, c.pos.z]; UI.notify(`🅿️ Meter paid for 2 hours (${money(r)}).`); phoneAPI.refresh(); };
  const car = root.querySelector('#pkcar');
  if (car) car.onclick = () => { G.waypoint = [G.myCar.pos.x, G.myCar.pos.z]; UI.notify('Waypoint set: <b>your car</b>'); };
  root.querySelectorAll('[data-lot]').forEach((b) => (b.onclick = () => { const l = LOTS[+b.dataset.lot]; G.waypoint = [l.x, l.z]; UI.notify(`Waypoint set: <b>${esc(l.garage ? l.name : l.area + ' lot')}</b>`); }));
}
// parking wardens: your car left on a paid street without a meter gets ticketed
function updateParking(dt) {
  const c = G.myCar;
  if (!c || c.dead || c.removed || c.driver || c.speed() > 0.3 || !streetRate(c.pos.x, c.pos.z)) { S.ticketT = 0; return; }
  if (S.meter > G.time && S.meterAt && Math.hypot(S.meterAt[0] - c.pos.x, S.meterAt[1] - c.pos.z) < 30) { S.ticketT = 0; return; }
  if (lots().some((l) => Math.abs(l.x - c.pos.x) < 24 && Math.abs(l.z - c.pos.z) < 24 && !l.rate)) return;
  S.ticketT += dt;
  if (S.ticketT > 300) {
    S.ticketT = -300; S.tickets = (S.tickets || 0) + 1;
    G.phoneLastReason = 'Parking ticket'; G.money -= 45;
    UI.notify(`🅿️ Parking ticket! Your ${c.spec.name} in ${areaName(c.pos.x, c.pos.z)}: <b>$45</b>. ${installed('parkspot') ? 'Pay the meter in ParkSpot.' : 'Get ParkSpot on AppCove to pay meters.'}`, 6000);
  }
}

// ======================================================================== Tides (procedural radio)
const STATIONS = [
  { name: 'Salt FM 94.1', genre: 'Island house', bpm: 120, col: '#0ea5e9' },
  { name: 'Ceniza Caliente 101.7', genre: 'Dembow & reggaetón', bpm: 96, col: '#f97316' },
  { name: 'Neon 88', genre: 'Synthwave', bpm: 104, col: '#d946ef' },
];
const ARTISTS = ['Coral Static', 'DJ Manglar', 'La Ceniza', 'Palm Theory', 'Lil Sargazo', 'Brisa Nova', 'The Tidelines', 'Marea Roja', 'Sunset Arcade', 'Nightjar 86', 'Señorita Volcán', 'Kid Hurricane'];
const WORDS = ['Saltwater', 'Midnight', 'Ceniza', 'Neon', 'Coral', 'Fuego', 'Ocean', 'Drive', 'Palms', 'Heat', 'Lights', 'Tide', 'Corazón', 'Skyline', 'Summer', 'Lava', 'Velvet', 'Mirage'];
const PROGS = [[0, 5, 3, 4], [0, 3, 4, 4], [5, 3, 0, 4], [0, 4, 5, 3], [1, 4, 0, 0], [5, 4, 3, 4]];
const SCALE = [0, 2, 3, 5, 7, 8, 10];   // natural minor
const R = { on: false, st: 0, vol: 0.55, gain: null, step: 0, next: 0, song: null, timer: null, bars: 0 };
function newSong() {
  const r = seeded(Math.floor(Math.random() * 1e9)), S0 = STATIONS[R.st];
  const w = () => WORDS[Math.floor(r() * WORDS.length)];
  R.song = { title: r() < 0.5 ? `${w()} ${w()}` : `${w()} (${w()} Mix)`, artist: ARTISTS[Math.floor(r() * ARTISTS.length)], root: 45 + Math.floor(r() * 8), prog: PROGS[Math.floor(r() * PROGS.length)], r, bpm: S0.bpm + Math.floor(r() * 7) - 3, started: G.time };
  R.bars = 0;
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function chordNotes(deg) { const s = R.song, n = []; for (const k of [0, 2, 4]) { const i = deg + k; n.push(s.root + SCALE[i % 7] + 12 * Math.floor(i / 7)); } return n; }
function voice(type, f, t, dur, vol, cut = 2400, f2) {
  const c = SFX.ctx, o = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  fl.type = 'lowpass'; fl.frequency.value = cut;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(fl); fl.connect(g); g.connect(R.gain); o.start(t); o.stop(t + dur + 0.05);
}
function noiseHit(t, dur, vol, freq, type) {
  const c = SFX.ctx, s = c.createBufferSource(), g = c.createGain(), fl = c.createBiquadFilter();
  s.buffer = SFX.noise; fl.type = type; fl.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(R.gain); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
const kick = (t) => voice('sine', 150, t, 0.32, 0.9, 900, 42);
function playStep(i, t, sixteenth) {
  const s = R.song, bar = Math.floor(i / 16), st = i % 16, ch = chordNotes(s.prog[bar % 4]), r = s.r;
  const intro = R.bars < 2;
  if (R.st === 0) {           // house
    if (st % 4 === 0) kick(t);
    if (st % 4 === 2) noiseHit(t, 0.06, 0.18, 7000, 'highpass');
    if (!intro && (st === 4 || st === 12)) noiseHit(t, 0.16, 0.35, 1500, 'bandpass');
    if (!intro && st % 4 === 2) voice('sawtooth', mtof(ch[0] - 12), t, sixteenth * 1.6, 0.22, 500);
    if ([3, 6, 11].includes(st)) for (const n of ch) voice('square', mtof(n + 12), t, sixteenth * 1.2, 0.05, 2600);
    if (st === 0) for (const n of ch) voice('sawtooth', mtof(n), t, sixteenth * 15, 0.035, 1100);
  } else if (R.st === 1) {    // dembow
    if (st % 4 === 0) kick(t);
    if ([3, 6, 11, 14].includes(st)) noiseHit(t, 0.12, 0.32, 2200, 'bandpass');
    if (st % 2 === 1) noiseHit(t, 0.03, 0.1, 8000, 'highpass');
    if (!intro && [0, 7, 8, 10].includes(st)) voice('sine', mtof(ch[0] - 12), t, sixteenth * 2.2, 0.45, 300);
    if (!intro && r() < 0.35 && st % 2 === 0) voice('triangle', mtof(ch[Math.floor(r() * 3)] + 12), t, sixteenth * 1.5, 0.16, 3000);
    if (st === 0) for (const n of ch) voice('triangle', mtof(n + 12), t, sixteenth * 3, 0.06, 2000);
  } else {                    // synthwave
    if (st === 0 || st === 8 || (st === 10 && bar % 2)) kick(t);
    if (st === 4 || st === 12) { noiseHit(t, 0.22, 0.38, 1800, 'bandpass'); voice('triangle', 190, t, 0.12, 0.2, 2000, 120); }
    if (st % 2 === 0) noiseHit(t, 0.04, 0.08, 9000, 'highpass');
    if (!intro && st % 2 === 0) voice('sawtooth', mtof(ch[0] - 12 + (st % 4 === 2 ? 12 : 0)), t, sixteenth * 1.8, 0.16, 700);
    if (!intro) voice('square', mtof(ch[st % 3] + 12 + (st >= 8 ? 12 : 0)), t, sixteenth * 0.9, 0.045, 2400);
    if (st === 0) for (const n of ch) voice('sawtooth', mtof(n), t, sixteenth * 16, 0.04, 1400);
  }
}
function radioTick() {
  if (!R.on || !SFX.ctx) return;
  const c = SFX.ctx, sixteenth = 60 / R.song.bpm / 4;
  if (R.next < c.currentTime) R.next = c.currentTime + 0.05;
  while (R.next < c.currentTime + 0.15) {
    playStep(R.step, R.next, sixteenth);
    R.step++; R.next += sixteenth;
    if (R.step % 16 === 0) { R.bars++; if (R.bars >= 40) { newSong(); R.step = 0; announce(); } }
  }
}
function announce() { if (installed('tides')) UI.notify(`🎵 ${STATIONS[R.st].name}: <b>${esc(R.song.title)}</b> by ${esc(R.song.artist)}`, 3500); }
function radioOn(st) {
  SFX.init(); if (!SFX.ctx) return;
  if (!R.gain) { R.gain = SFX.ctx.createGain(); R.gain.connect(SFX.master); }
  R.gain.gain.value = R.vol;
  R.st = st; R.on = true; G.phoneMusic = true; R.step = 0; R.next = 0; newSong(); announce();
  if (!R.timer) R.timer = setInterval(radioTick, 30);
}
function radioOff() { R.on = false; G.phoneMusic = false; if (R.timer) { clearInterval(R.timer); R.timer = null; } }
function viewTides() {
  const s = R.song;
  return `<div class="card" style="text-align:center;background:linear-gradient(160deg,${STATIONS[R.st].col}55,#ffffff08)"><div class="mute">${R.on ? 'NOW PLAYING' : 'RADIO OFF'}</div>
      <div style="font-size:54px;margin:6px 0">${R.on ? '📻' : '🔇'}</div>
      <div style="font:800 17px 'Segoe UI'">${R.on ? esc(s.title) : '—'}</div><div class="mute">${R.on ? esc(s.artist) + ' • ' + STATIONS[R.st].name : 'Pick a station'}</div>
      <div style="display:flex;gap:6px;justify-content:center;margin-top:10px"><button class="btn" id="tdtog">${R.on ? '⏸ Stop' : '▶ Play'}</button><button class="btn alt" id="tdskip">⏭ Next song</button></div>
      <div style="margin-top:10px" class="mute">Volume <input id="tdvol" type="range" min="0" max="100" value="${Math.round(R.vol * 100)}" style="width:150px;vertical-align:middle"></div></div>
    <div class="mute" style="margin:4px 2px">STATIONS</div>
    ${STATIONS.map((st, i) => `<div class="row" data-st="${i}"><div class="av" style="background:${st.col}">${['🌊', '🔥', '🌆'][i]}</div><div style="flex:1"><div class="nm">${st.name}</div><div class="pv">${st.genre} • ${st.bpm} bpm</div></div>${R.on && R.st === i ? '<b style="color:#5be37d">LIVE</b>' : ''}</div>`).join('')}
    <div class="mute" style="margin:8px 2px 12px">Every song is composed live on your phone. It keeps playing when you close the phone, and the car radio stays quiet while it does.</div>`;
}
function bindTides(root) {
  root.querySelector('#tdtog').onclick = () => { R.on ? radioOff() : radioOn(R.st); phoneAPI.refresh(); };
  root.querySelector('#tdskip').onclick = () => { if (!R.on) radioOn(R.st); else { newSong(); R.step = 0; announce(); } phoneAPI.refresh(); };
  const v = root.querySelector('#tdvol'); v.oninput = () => { R.vol = v.value / 100; if (R.gain) R.gain.gain.value = R.vol; };
  root.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => { radioOn(+b.dataset.st); phoneAPI.refresh(); }));
}

// ======================================================================== Buzzline (social)
const HANDLE = '@saltwater_you';
const GENERIC = [
  'who else is stuck in traffic on the bridge rn 😩', 'cafecito #3 of the day. no regrets ☕', 'the sunset tonight is unreal 🌅', 'just saw a gator cross the road like he paid taxes 🐊',
  'reminder: sunscreen is not optional', 'my cat knocked my phone off the balcony. phone fine. cat smug.', 'why is everyone here so good at dominoes', 'manifesting a supercar 🙏🏎️',
  'beach > work. that\'s the post.', 'heard sirens all night downtown, anyone know what happened?', 'iguana in my pool again. third time this week 🦎', 'need a roommate in Old Town, no drama pls',
  'the airport coffee is a crime and someone should be arrested', 'new mural on Harbor Row goes HARD 🎨', 'who parks like this 😤🅿️', 'started surfing. mostly started falling.',
];
function addPost(p) {
  p.id = (S.pid = (S.pid || 0) + 1); p.t = gameClock().text; p.likes = p.likes || Math.floor(rand(0, 40)); p.replies = p.replies || [];
  S.posts.unshift(p); if (S.posts.length > 80) S.posts.pop();
  if (installed('buzz') && phoneAPI.isOpen() && phoneAPI.current() === 'buzz' && !(document.activeElement && document.activeElement.tagName === 'INPUT')) phoneAPI.refresh();
}
function npcHandle(name) { const [a, b] = (name || pick(FIRST) + ' ' + pick(LASTI)).split(' '); return { who: `${a} ${(b || '')[0] || ''}.`.trim(), handle: '@' + (a + (b || '')).toLowerCase().replace(/[^a-z]/g, '').slice(0, 10) + Math.floor(rand(1, 99)) }; }
function genText(p) {
  const here = p ? areaName(p.pos.x, p.pos.z) : pick(['Downtown', 'Old Town', 'Coral Beach', 'Puerto Ceniza', 'Westgate', 'Harbor Row']);
  const opts = [() => pick(GENERIC), () => `${wxName().toLowerCase()} again in ${here}. ${pick(['love it', 'send help', 'perfect beach day', 'my hair is ruined', 'classic'])}`];
  if (G.flights && G.flights.length) opts.push(() => { const f = pick(G.flights), s = f.status(); return `${s.text === 'BOARDING' ? 'boarding' : 'waiting on'} ${f.num} ${s.text === 'BOARDING' ? 'rn' : 'and it says ' + s.text.toLowerCase()} ✈️ ${G.AIRFIELDS[s.to] ? 'see you soon ' + G.AIRFIELDS[s.to].name : ''}`; });
  if (G.incidents && G.incidents.length) opts.push(() => { const i = pick(G.incidents); return i.type === 'wreck' ? `huge wreck in ${areaName(i.x, i.z)}, tow truck on scene, take another way 🚧` : `ambulance just flew past in ${areaName(i.x, i.z)}, hope everyone's ok 🙏`; });
  if (Wanted.stars >= 2) opts.push(() => `cops EVERYWHERE in ${areaName(pp().x, pp().z)} rn. somebody is in big trouble 🚓🚓`, () => `helicopter circling ${areaName(pp().x, pp().z)} for like 10 min now 🚁`);
  if (P().vehicle && P().vehicle.spec && P().vehicle.spec.supercar && dist(p ? p.pos.x : pp().x, p ? p.pos.z : pp().z) < 120) opts.push(() => `just saw a ${P().vehicle.spec.name} rip through ${here} 😍 who IS that`);
  if (R.on && R.song) opts.push(() => `"${R.song.title}" by ${R.song.artist} on ${STATIONS[R.st].name} 🔥🔥`);
  if (kitchens().length) opts.push(() => `${pick(kitchens()).name} on Snacky never misses 🍔`);
  opts.push(() => `took a Verano Cab across ${here}, driver had Ceniza Caliente on full blast 💃`);
  return pick(opts)();
}
function npcPost(p) {
  const h = npcHandle(p && p.name);
  addPost({ ...h, av: pick(AVC), text: genText(p), near: !!p, place: p ? areaName(p.pos.x, p.pos.z) : null });
}
const REPLIES_Q = ['honestly no idea 😂', 'ask Pocket Pal lol', 'try Old Town, always something going on', 'yes!! 100%', 'depends who\'s asking 👀'];
const REPLIES = ['lmaooo', 'real 💯', 'this is so you', 'W post', 'who asked 😂', 'say less', 'facts', 'hahaha stop', '🔥🔥🔥', 'need the full story', 'ratio', 'be safe out there!!'];
function myPost(text) {
  text = text.trim().slice(0, 200); if (!text) return;
  const p = { who: 'You', handle: HANDLE, av: '#2f7cf6', text, mine: true, likes: 0, place: areaName(pp().x, pp().z) };
  addPost(p);
  const reach = S.followers + Wanted.stars * 40;
  S.followers += Math.floor(rand(0, 3 + reach / 25));
  for (let k = 0; k < 6; k++) setTimeout(() => { p.likes += Math.floor(rand(0, 2 + reach / 12)); }, 2500 * (k + 1));
  const nrep = Math.floor(rand(1, 3.5));
  for (let k = 0; k < nrep; k++) setTimeout(() => {
    const h = npcHandle();
    p.replies.push({ ...h, text: pick(text.includes('?') ? REPLIES_Q : REPLIES) });
    if (k === 0) UI.notify(`📣 <b>${h.who}</b> replied to your Buzz.`, 3000);
  }, 4000 + k * 5000 + rand(0, 3000));
}
function viewBuzz() {
  return `<div class="card" style="display:flex;gap:6px;align-items:center;padding:8px"><input id="bzin" maxlength="200" placeholder="What's happening on the islands?" style="flex:1;min-width:0;background:#ffffff14;border:0;border-radius:12px;color:#fff;padding:8px 10px;font:13px 'Segoe UI'"><button class="btn" id="bzgo">Post</button></div>
    <div class="mute" style="margin:0 2px 6px">${HANDLE} • <b>${S.followers.toLocaleString()}</b> followers <button class="btn alt" id="bzloc" style="padding:2px 8px;font-size:11px;margin-left:6px">📍 Check in</button> <button class="btn alt" id="bzref" style="padding:2px 8px;font-size:11px">↻</button></div>
    ${S.posts.slice(0, 40).map((p) => `<div class="card" style="padding:8px 10px"><div style="display:flex;gap:8px"><div class="av" style="background:${p.av};width:32px;height:32px;font-size:13px">${esc(p.who[0])}</div>
      <div style="flex:1;min-width:0"><div><b>${esc(p.who)}</b> <span class="mute">${esc(p.handle)} • ${p.t}${p.place ? ' • ' + esc(p.place) : ''}${p.near ? ' • 📍near you' : ''}</span></div><div style="margin:2px 0 4px;font-size:13px">${esc(p.text)}</div>
      <div class="mute" style="cursor:pointer" data-like="${p.id}">${p.liked ? '❤️' : '🤍'} ${p.likes}  •  💬 ${p.replies.length}</div>
      ${p.replies.map((r) => `<div style="font-size:12px;margin-top:3px;padding-left:8px;border-left:2px solid #ffffff22"><b>${esc(r.who)}</b> ${esc(r.text)}</div>`).join('')}</div></div></div>`).join('') || '<div class="mute">Nothing yet. Say something!</div>'}`;
}
function bindBuzz(root) {
  const inp = root.querySelector('#bzin');
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { myPost(inp.value); phoneAPI.refresh(); } };
  inp.onkeyup = inp.onkeypress = (e) => e.stopPropagation();
  root.querySelector('#bzgo').onclick = () => { myPost(inp.value); phoneAPI.refresh(); };
  root.querySelector('#bzloc').onclick = () => { myPost(`checking in at ${areaName(pp().x, pp().z)} 📍 ${wxName().toLowerCase()} and vibes`); phoneAPI.refresh(); };
  root.querySelector('#bzref').onclick = () => phoneAPI.refresh();
  root.querySelectorAll('[data-like]').forEach((b) => (b.onclick = () => { const p = S.posts.find((q) => q.id === +b.dataset.like); if (p) { p.liked = !p.liked; p.likes += p.liked ? 1 : -1; phoneAPI.refresh(); } }));
}

// ======================================================================== SOS 911
function viewSOS() {
  const inc = (G.incidents || []).map((i) => ({ i, d: dist(i.x, i.z) })).sort((a, b) => a.d - b.d).slice(0, 8);
  const units = (G.services && G.services.units) || [];
  const cops = G.vehicles.filter((v) => v.police && v.driver && !v.dead && dist(v.pos.x, v.pos.z) < 300).length;
  return `<div class="card" style="text-align:center"><div style="font:800 30px 'Segoe UI';color:#ff5a5a">911</div><div class="mute">Verano County Emergency Services</div></div>
    <button class="btn" id="sosamb" style="width:100%;margin-bottom:8px;background:#d62828">🚑 Ambulance to my location</button>
    <button class="btn" id="soscop" style="width:100%;margin-bottom:8px;background:#1d3e8a">🚓 Send a patrol car</button>
    <div class="mute" style="margin:4px 2px">UNITS: ${units.filter((u) => u.kind === 'ambulance').length} ambulance • ${units.filter((u) => u.kind === 'tow').length} tow • ${cops} patrol cars near you</div>
    <div class="mute" style="margin:8px 2px 4px">LIVE INCIDENTS</div>
    ${inc.map(({ i, d }) => `<div class="card" style="padding:8px 12px"><b>${i.call ? '📞 Your 911 call' : i.type === 'wreck' ? '🚧 Vehicle wreck' : i.p && i.p.dead ? '⚠️ Fatality' : '🤕 Person injured'}</b> <span class="mute">${areaName(i.x, i.z)} • ${fmtD(d)}</span>
      <div class="mute">${i.unit ? (i.unit.phase === 'drive' ? (i.type === 'wreck' ? 'Tow truck en route' : 'Ambulance en route') : 'Crew on scene') : 'Waiting for a unit'}${i.block ? ' • lane closed' : ''}</div></div>`).join('') || '<div class="card mute">All quiet. No incidents near you.</div>'}
    <div class="mute" style="margin:6px 2px 12px">The ambulance treats you where you stand (EMS bill $150). Stay on foot and close by.</div>`;
}
function bindSOS(root) {
  root.querySelector('#sosamb').onclick = () => {
    const err = G.services && G.services.callAmbulance ? G.services.callAmbulance() : 'Dispatch is offline.';
    UI.notify(err ? `🚑 ${err}` : '🚑 Dispatcher: "An ambulance is on its way. Stay where you are."', 4500); phoneAPI.refresh();
  };
  root.querySelector('#soscop').onclick = () => {
    if (Wanted.stars) { UI.notify('🚓 Dispatcher: "Caller ID matches a wanted suspect... units are already looking for you."', 5000); return; }
    const v = spawnNPCCar(pp().x, pp().z, { police: true, minD: 60, maxD: 150 });
    UI.notify(v ? '🚓 Dispatcher: "A patrol car is heading to your area."' : '🚓 Dispatcher: "No units free right now."', 4000);
  };
}

// ======================================================================== Casa Market (property market)
const AREA_SEED = (a) => [...a].reduce((s, c) => s + c.charCodeAt(0), 0);
const idx = (d, a) => 1 + 0.08 * Math.sin(d * 0.21 + a) + 0.03 * Math.sin(d * 0.57 + a * 0.3) + 0.015 * (hash(d * 7 + a) - 0.5) + d * 0.003;
function reprice() {
  const RL = G.realty; if (!RL) return;
  const d = day();
  if (d === S.mday) return;
  S.mday = d;
  for (const p of RL.PROPS) { p.base = p.base || p.price; p.price = Math.round(p.base * idx(d, AREA_SEED(p.area)) / 500) * 500; }
  // what everyone else bought and sold today
  const r = seeded(d * 9973 + 17), kinds = ['Casita', 'Two-storey house', 'Villa with pool', 'Condo', 'Townhouse', 'Beach bungalow', 'Loft'];
  const where = ['Ring Road, Cayo Ceniza', 'Old Town', 'Westgate', 'Midtown North', 'Harbor Row', 'Coral Beach', 'Sawgrass Landing', 'Southside'];
  S.sales = [];
  for (let k = 0; k < 5; k++) { const w = where[Math.floor(r() * where.length)]; S.sales.push({ what: kinds[Math.floor(r() * kinds.length)], where: w, price: Math.round((90 + r() * 420) * idx(d, AREA_SEED(w))) * 1000, who: FIRST[Math.floor(r() * FIRST.length)] + ' ' + LASTI[Math.floor(r() * LASTI.length)] }); }
}
function viewCasa() {
  const RL = G.realty; if (!RL) return '<div class="mute">Market offline.</div>';
  reprice();
  const d = day(), pts = [];
  for (let k = 0; k < 14; k++) pts.push(idx(d - 13 + k, 0));
  const mn = Math.min(...pts), mx = Math.max(...pts);
  const poly = pts.map((v, k) => `${(k / 13 * 260 + 6).toFixed(1)},${(70 - (v - mn) / (mx - mn || 1) * 60).toFixed(1)}`).join(' ');
  const ch = (pts[13] / pts[12] - 1) * 100;
  return `<div class="card"><div class="mute">ISLANDS HOME PRICE INDEX • 14 days</div><div style="font:800 24px 'Segoe UI'">${(pts[13] * 100).toFixed(1)} <span style="font-size:14px;color:${ch >= 0 ? '#5be37d' : '#ff6b5a'}">${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(2)}%</span></div>
      <svg width="272" height="76" style="display:block;margin-top:4px"><polyline points="${poly}" fill="none" stroke="${ch >= 0 ? '#5be37d' : '#ff6b5a'}" stroke-width="2.5" stroke-linejoin="round"/></svg></div>
    <div class="mute" style="margin:4px 2px">LISTINGS • you can buy and sell right here</div>
    ${RL.PROPS.map((p) => { const own = RL.owned.has(p.id), c = (idx(d, AREA_SEED(p.area)) / idx(d - 1, AREA_SEED(p.area)) - 1) * 100; return `<div class="card" style="padding:8px 12px"><div style="display:flex;justify-content:space-between"><b>${esc(p.name)}</b><span style="color:${c >= 0 ? '#5be37d' : '#ff6b5a'}">${c >= 0 ? '+' : ''}${c.toFixed(1)}%</span></div>
      <div class="mute">${esc(p.area)} • ${esc(p.blurb)}</div><div style="margin-top:3px"><b>${money(p.price)}</b>${own ? ' • <b style="color:#27ae60">OWNED</b>' + (p.income ? ` • till ${money(G.tills[p.id] || 0)}` : '') : ''}</div>
      <div style="display:flex;gap:6px;margin-top:6px">${own ? `<button class="btn" data-sell="${p.id}" style="background:#a33">Sell for ${money(p.price * 0.92)}</button>` : `<button class="btn" data-buy="${p.id}">Buy</button>`}<button class="btn alt" data-wp="${p.id}">Waypoint</button></div></div>`; }).join('')}
    <div class="mute" style="margin:4px 2px">SOLD TODAY ON CASA MARKET</div>
    <div class="card" style="padding:2px 10px">${S.sales.map((s) => `<div class="row" style="cursor:default"><div style="flex:1">${s.what}, ${s.where}<div class="mute">bought by ${s.who}</div></div><b>${money(s.price)}</b></div>`).join('')}</div>`;
}
function bindCasa(root) {
  const RL = G.realty;
  root.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => {
    const p = RL.PROPS.find((q) => q.id === b.dataset.buy);
    if (G.money < p.price) { UI.notify(`You need ${money(p.price)}.`); return; }
    G.phoneLastReason = `Casa Market • ${p.name}`; G.money -= p.price; SFX.cash(); RL.owned.add(p.id); RL.refreshMarks(); G.save && G.save();
    UI.notify(`🏠 You bought <b>${p.name}</b> for ${money(p.price)}.`, 5000); phoneAPI.refresh();
  }));
  root.querySelectorAll('[data-sell]').forEach((b) => (b.onclick = () => {
    const p = RL.PROPS.find((q) => q.id === b.dataset.sell), v = Math.round(p.price * 0.92);
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = `Tap again to sell for ${money(v)}`; return; }
    G.phoneLastReason = `Casa Market • sold ${p.name}`; G.money += v + (G.tills[p.id] || 0); G.tills[p.id] = 0; SFX.cash(); RL.owned.delete(p.id); RL.refreshMarks();
    const [x, z] = RL.propPos(p); if (G.homeSpawn && Math.hypot(G.homeSpawn[0] - x, G.homeSpawn[1] - z) < 5) G.homeSpawn = null;
    G.save && G.save(); UI.notify(`🏠 Sold <b>${p.name}</b> for ${money(v)}.`, 5000); phoneAPI.refresh();
  }));
  root.querySelectorAll('[data-wp]').forEach((b) => (b.onclick = () => { const p = RL.PROPS.find((q) => q.id === b.dataset.wp); G.waypoint = RL.propPos(p).slice(); UI.notify(`Waypoint: <b>${p.name}</b>`); }));
}

// ======================================================================== games: shared canvas + keys
let game = null;   // { id, cv, step(dt), key(e, down), draw() }
function mountGame(root, id, make) {
  const cv = root.querySelector('canvas');
  const g = make(cv, cv.getContext('2d'));
  g.id = id; g.cv = cv; game = g;
  let last = performance.now();
  const loop = (now) => {
    if (game !== g || !cv.isConnected) { if (game === g) game = null; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (phoneAPI.isOpen()) { g.step(dt); g.draw(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
addEventListener('keydown', (e) => { if (game && game.cv.isConnected && phoneAPI.isOpen() && game.key(e.code, true)) { e.preventDefault(); e.stopPropagation(); } }, true);
addEventListener('keyup', (e) => { if (game && game.cv.isConnected && phoneAPI.isOpen() && game.key(e.code, false)) { e.preventDefault(); e.stopPropagation(); } }, true);
function saveHi(id, v) { if (v > S.hi[id]) { S.hi[id] = v; G.save && G.save(); return true; } return false; }
const gameView = (id, h = 420, extra = '') => `<canvas width="292" height="${h}" style="cursor:default;background:#000;touch-action:none"></canvas>${extra}`;

// ---------------------------------------------------------------- Nova Drift (space shooter)
function makeNova(cv, c) {
  const W = cv.width, H = cv.height;
  const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, z: rand(0.3, 1.5) }));
  let st;
  const reset = () => { st = { ship: { x: W / 2, y: H - 40, vx: 0, inv: 2 }, shots: [], foes: [], eshots: [], parts: [], pups: [], score: 0, lives: 3, wave: 0, waveT: 1.5, cd: 0, twin: 0, over: false, banner: 0 }; };
  reset();
  const K = {}; let mouseX = null, firing = false;
  cv.onmousemove = (e) => { mouseX = e.offsetX; };
  cv.onmouseleave = () => { mouseX = null; };
  cv.onmousedown = () => { firing = true; if (st.over) reset(); };
  cv.onmouseup = () => { firing = false; };
  const boom = (x, y, col, n = 14) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = rand(30, 160); st.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: rand(0.3, 0.8), col }); } };
  const spawnWave = () => {
    st.wave++; st.banner = 2;
    const n = 4 + st.wave * 2;
    for (let i = 0; i < n; i++) {
      const r = Math.random(), kind = st.wave > 1 && r < 0.25 ? 'orb' : r < 0.6 ? 'drifter' : 'rock';
      st.foes.push({ kind, x: rand(20, W - 20), y: -20 - i * 38, vy: kind === 'rock' ? rand(40, 75) : rand(35, 55) + st.wave * 3, ph: Math.random() * 6, hp: kind === 'rock' ? 3 : kind === 'orb' ? 2 : 1, r: kind === 'rock' ? rand(11, 16) : 10, cd: rand(1, 3), spin: rand(-2, 2), a: 0 });
    }
  };
  return {
    key(code, down) { const m = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'f' }[code]; if (!m) return false; K[m] = down; if (down && m === 'f' && st.over) reset(); return true; },
    step(dt) {
      for (const s of stars) { s.y += s.z * 40 * dt; if (s.y > H) { s.y = 0; s.x = Math.random() * W; } }
      if (st.over) return;
      const sh = st.ship;
      let ax = (K.r ? 1 : 0) - (K.l ? 1 : 0);
      if (mouseX !== null && !K.l && !K.r) ax = clamp((mouseX - sh.x) / 30, -1, 1);
      sh.vx = sh.vx * 0.86 + ax * 32; sh.x = clamp(sh.x + sh.vx * dt * 6, 12, W - 12);
      sh.y = clamp(sh.y + ((K.d ? 1 : 0) - (K.u ? 1 : 0)) * 160 * dt, H * 0.5, H - 20);
      sh.inv -= dt; st.cd -= dt; st.twin -= dt; st.banner -= dt;
      if ((K.f || firing) && st.cd <= 0) {
        st.cd = 0.17;
        if (st.twin > 0) { st.shots.push({ x: sh.x - 7, y: sh.y - 10 }, { x: sh.x + 7, y: sh.y - 10 }); } else st.shots.push({ x: sh.x, y: sh.y - 12 });
        SFX.tone(1400, 0.04, 0.05, 'square', 700);
      }
      for (const b of st.shots) b.y -= 420 * dt;
      st.shots = st.shots.filter((b) => b.y > -10 && !b.hit);
      if (!st.foes.length && st.waveT <= 0) st.waveT = 1.6;
      if (st.waveT > 0) { st.waveT -= dt; if (st.waveT <= 0) spawnWave(); }
      for (const f of st.foes) {
        f.ph += dt * 2; f.a += f.spin * dt;
        f.y += f.vy * dt;
        if (f.kind === 'drifter') f.x += Math.sin(f.ph) * 70 * dt;
        if (f.kind === 'orb' && f.y > 0) { f.cd -= dt; if (f.cd <= 0) { f.cd = rand(1.4, 2.6); const a = Math.atan2(sh.y - f.y, sh.x - f.x); st.eshots.push({ x: f.x, y: f.y, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130 }); } }
        if (f.y > H + 20) { f.y = -30; f.x = rand(20, W - 20); }
        for (const b of st.shots) if (!b.hit && Math.hypot(b.x - f.x, b.y - f.y) < f.r + 3) {
          b.hit = true; f.hp--;
          if (f.hp <= 0) {
            f.dead = true; st.score += f.kind === 'orb' ? 150 : f.kind === 'rock' ? 80 : 50; boom(f.x, f.y, f.kind === 'orb' ? '#ff9f43' : f.kind === 'rock' ? '#b8c2cc' : '#ff4fd8');
            SFX.burst && SFX.burst(0.18, 900, 0.8, 0.18);
            if (f.kind === 'rock' && f.r > 12) for (const s of [-1, 1]) st.foes.push({ kind: 'rock', x: f.x + s * 6, y: f.y, vy: f.vy + 20, ph: 0, hp: 1, r: 8, cd: 9, spin: rand(-3, 3), a: 0, dx: s });
            if (Math.random() < 0.08) st.pups.push({ x: f.x, y: f.y });
          }
        }
        if (sh.inv <= 0 && Math.hypot(sh.x - f.x, sh.y - f.y) < f.r + 8) { f.dead = true; hit(); }
      }
      st.foes = st.foes.filter((f) => !f.dead);
      for (const e of st.eshots) { e.x += e.vx * dt; e.y += e.vy * dt; if (sh.inv <= 0 && Math.hypot(e.x - sh.x, e.y - sh.y) < 8) { e.dead = true; hit(); } }
      st.eshots = st.eshots.filter((e) => !e.dead && e.y < H + 10 && e.y > -10 && e.x > -10 && e.x < W + 10);
      for (const p of st.pups) { p.y += 60 * dt; if (Math.hypot(p.x - sh.x, p.y - sh.y) < 16) { p.dead = true; st.twin = 10; SFX.star(); } }
      st.pups = st.pups.filter((p) => !p.dead && p.y < H + 10);
      for (const p of st.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
      st.parts = st.parts.filter((p) => p.t > 0);
      function hit() { st.lives--; sh.inv = 2; boom(sh.x, sh.y, '#3df5ff', 24); SFX.tone(160, 0.3, 0.2, 'sawtooth', 50); if (st.lives <= 0) { st.over = true; st.newHi = saveHi('nova', st.score); } }
    },
    draw() {
      c.fillStyle = '#05060f'; c.fillRect(0, 0, W, H);
      for (const s of stars) { c.fillStyle = `rgba(180,200,255,${s.z / 1.6})`; c.fillRect(s.x, s.y, s.z * 1.4, s.z * 1.4); }
      c.shadowBlur = 10;
      for (const f of st.foes) {
        c.save(); c.translate(f.x, f.y); c.rotate(f.a);
        if (f.kind === 'drifter') { c.shadowColor = c.strokeStyle = '#ff4fd8'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -11); c.lineTo(10, 0); c.lineTo(0, 11); c.lineTo(-10, 0); c.closePath(); c.stroke(); c.fillStyle = '#ff4fd833'; c.fill(); }
        else if (f.kind === 'orb') { c.shadowColor = c.strokeStyle = '#ff9f43'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 10, 0, 7); c.stroke(); c.fillStyle = '#ff9f43'; c.beginPath(); c.arc(0, 0, 3.5 + Math.sin(f.ph * 3) * 1.5, 0, 7); c.fill(); }
        else { c.shadowColor = c.strokeStyle = '#b8c2cc'; c.lineWidth = 2; c.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28, r = f.r * (0.75 + 0.25 * Math.sin(k * 3.1 + f.r)); k ? c.lineTo(Math.cos(a) * r, Math.sin(a) * r) : c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.stroke(); }
        c.restore();
      }
      c.fillStyle = c.shadowColor = '#7dffb0'; for (const b of st.shots) c.fillRect(b.x - 1.5, b.y - 6, 3, 10);
      c.fillStyle = c.shadowColor = '#ffcf5a'; for (const e of st.eshots) { c.beginPath(); c.arc(e.x, e.y, 3, 0, 7); c.fill(); }
      for (const p of st.pups) { c.shadowColor = c.strokeStyle = '#3df5ff'; c.lineWidth = 2; c.strokeRect(p.x - 7, p.y - 7, 14, 14); c.fillStyle = '#3df5ff'; c.font = 'bold 10px Arial'; c.textAlign = 'center'; c.fillText('2×', p.x, p.y + 4); }
      for (const p of st.parts) { c.fillStyle = c.shadowColor = p.col; c.globalAlpha = clamp(p.t * 2, 0, 1); c.fillRect(p.x, p.y, 2.5, 2.5); }
      c.globalAlpha = 1;
      const sh = st.ship;
      if (!st.over && (sh.inv <= 0 || Math.floor(sh.inv * 10) % 2)) {
        c.shadowColor = c.strokeStyle = '#3df5ff'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(sh.x, sh.y - 13); c.lineTo(sh.x + 10, sh.y + 9); c.lineTo(sh.x, sh.y + 4); c.lineTo(sh.x - 10, sh.y + 9); c.closePath(); c.stroke();
        c.fillStyle = c.shadowColor = `rgba(255,${140 + Math.random() * 80},60,.9)`; c.beginPath(); c.moveTo(sh.x - 4, sh.y + 7); c.lineTo(sh.x, sh.y + 12 + Math.random() * 7); c.lineTo(sh.x + 4, sh.y + 7); c.fill();
      }
      c.shadowBlur = 0;
      c.fillStyle = '#fff'; c.font = "700 13px 'Segoe UI'"; c.textAlign = 'left'; c.fillText(`${st.score}`, 8, 18); c.textAlign = 'right'; c.fillText('▲'.repeat(Math.max(0, st.lives)) + (st.twin > 0 ? '  2×' : ''), W - 8, 18);
      c.textAlign = 'center';
      if (st.banner > 0 && !st.over) { c.globalAlpha = clamp(st.banner, 0, 1); c.font = "800 22px 'Segoe UI'"; c.fillStyle = '#3df5ff'; c.fillText(`WAVE ${st.wave}`, W / 2, H / 2 - 30); c.globalAlpha = 1; }
      if (st.over) {
        c.fillStyle = '#000a'; c.fillRect(0, 0, W, H); c.fillStyle = '#ff4fd8'; c.font = "800 28px 'Segoe UI'"; c.fillText('NOVA DRIFT', W / 2, H / 2 - 40);
        c.fillStyle = '#fff'; c.font = "600 15px 'Segoe UI'"; c.fillText(`Score ${st.score}${st.newHi ? '  • NEW BEST!' : ''}`, W / 2, H / 2 - 8); c.fillText(`Best ${S.hi.nova}`, W / 2, H / 2 + 14);
        c.fillStyle = '#9ab'; c.font = "13px 'Segoe UI'"; c.fillText('Space or click to fly again', W / 2, H / 2 + 44);
      }
    },
  };
}

// ---------------------------------------------------------------- Stackfall (falling blocks)
const SHAPES = { I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]], S: [[1, 0], [2, 0], [0, 1], [1, 1]], Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]] };
const SCOL = { I: '#3dd6f5', O: '#ffd23f', T: '#b06bff', S: '#5be37d', Z: '#ff5a6a', J: '#4f7dff', L: '#ff9a3c' };
function makeStack(cv, c) {
  const W = cv.width, H = cv.height, CW = 10, CH = 20, sz = 18, ox = 8, oy = 10;
  let st;
  const bag = []; const nextType = () => { if (!bag.length) bag.push(...Object.keys(SHAPES).sort(() => Math.random() - 0.5)); return bag.pop(); };
  const reset = () => { st = { grid: Array.from({ length: CH }, () => Array(CW).fill(null)), cur: null, next: nextType(), t: 0, score: 0, lines: 0, level: 1, over: false, flash: [], flashT: 0 }; spawn(); };
  const cells = (p) => p.cells.map(([x, y]) => [x + p.x, y + p.y]);
  const fits = (p) => cells(p).every(([x, y]) => x >= 0 && x < CW && y < CH && (y < 0 || !st.grid[y][x]));
  function spawn() { const t = st.next; st.next = nextType(); st.cur = { t, cells: SHAPES[t].map((a) => a.slice()), x: 3, y: -1 }; if (!fits(st.cur)) { st.over = true; st.newHi = saveHi('stack', st.score); } }
  function rotate() { if (st.cur.t === 'O') return; const p = { ...st.cur, cells: st.cur.cells.map(([x, y]) => [2 - y, x]) }; for (const k of [0, -1, 1, -2, 2]) { const q = { ...p, x: p.x + k }; if (fits(q)) { st.cur = q; SFX.click(); return; } } }
  function move(dx, dy) { const q = { ...st.cur, x: st.cur.x + dx, y: st.cur.y + dy }; if (fits(q)) { st.cur = q; return true; } return false; }
  function lock() {
    for (const [x, y] of cells(st.cur)) { if (y < 0) { st.over = true; st.newHi = saveHi('stack', st.score); return; } st.grid[y][x] = st.cur.t; }
    const full = []; for (let y = 0; y < CH; y++) if (st.grid[y].every(Boolean)) full.push(y);
    if (full.length) { st.flash = full; st.flashT = 0.22; st.score += [0, 100, 300, 500, 800][full.length] * st.level; st.lines += full.length; st.level = 1 + Math.floor(st.lines / 10); SFX.tone(660 + full.length * 110, 0.15, 0.15, 'triangle'); }
    else SFX.tone(220, 0.05, 0.12, 'square');
    spawn();
  }
  function clearFlash() { for (const y of st.flash) { st.grid.splice(y, 1); st.grid.unshift(Array(CW).fill(null)); } st.flash = []; }
  reset();
  const block = (x, y, col, ghost) => {
    const px = ox + x * sz, py = oy + y * sz;
    if (ghost) { c.strokeStyle = col + '88'; c.lineWidth = 1.5; c.strokeRect(px + 1.5, py + 1.5, sz - 3, sz - 3); return; }
    const g = c.createLinearGradient(px, py, px + sz, py + sz); g.addColorStop(0, '#ffffffaa'); g.addColorStop(0.25, col); g.addColorStop(1, col + 'aa');
    c.fillStyle = g; c.fillRect(px + 1, py + 1, sz - 2, sz - 2); c.fillStyle = '#ffffff55'; c.fillRect(px + 3, py + 3, sz - 10, 3);
  };
  const btns = [['◀', 'l'], ['⟳', 'u'], ['▶', 'r'], ['▼', 'd'], ['⤓', 'f']];
  cv.onmousedown = (e) => {
    if (st.over) { reset(); return; }
    const bx = e.offsetX, by = e.offsetY;
    if (by > H - 44) { const i = Math.floor(bx / (W / btns.length)); act(btns[i][1]); }
  };
  function act(a) { if (st.over || st.flashT > 0) return; if (a === 'l') move(-1, 0); if (a === 'r') move(1, 0); if (a === 'u') rotate(); if (a === 'd') { if (!move(0, 1)) lock(); else st.score += 1; } if (a === 'f') { let n = 0; while (move(0, 1)) n++; st.score += n * 2; lock(); } }
  let rep = null, repT = 0;
  return {
    key(code, down) {
      const m = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'f' }[code]; if (!m) return false;
      if (down) { if (st.over && m === 'f') { reset(); return true; } act(m); if (m !== 'u' && m !== 'f') { rep = m; repT = 0.17; } } else if (rep === m) rep = null;
      return true;
    },
    step(dt) {
      if (st.over) return;
      if (st.flashT > 0) { st.flashT -= dt; if (st.flashT <= 0) clearFlash(); return; }
      if (rep) { repT -= dt; if (repT <= 0) { repT = 0.05; act(rep); } }
      st.t += dt;
      const fall = Math.max(0.08, 0.75 - (st.level - 1) * 0.07);
      if (st.t > fall) { st.t = 0; if (!move(0, 1)) lock(); }
    },
    draw() {
      c.fillStyle = '#0c1322'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#ffffff08'; c.fillRect(ox, oy, CW * sz, CH * sz);
      c.strokeStyle = '#ffffff0d'; c.lineWidth = 1;
      for (let x = 0; x <= CW; x++) { c.beginPath(); c.moveTo(ox + x * sz, oy); c.lineTo(ox + x * sz, oy + CH * sz); c.stroke(); }
      for (let y = 0; y <= CH; y++) { c.beginPath(); c.moveTo(ox, oy + y * sz); c.lineTo(ox + CW * sz, oy + y * sz); c.stroke(); }
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (st.grid[y][x]) block(x, y, st.flash.includes(y) ? '#ffffff' : SCOL[st.grid[y][x]]);
      if (st.cur && !st.over && st.flashT <= 0) {
        let gy = 0; while (fits({ ...st.cur, y: st.cur.y + gy + 1 })) gy++;
        for (const [x, y] of cells({ ...st.cur, y: st.cur.y + gy })) if (y >= 0) block(x, y, SCOL[st.cur.t], true);
        for (const [x, y] of cells(st.cur)) if (y >= 0) block(x, y, SCOL[st.cur.t]);
      }
      const sx = ox + CW * sz + 12;
      c.fillStyle = '#9fb3c8'; c.font = "700 11px 'Segoe UI'"; c.textAlign = 'left';
      c.fillText('NEXT', sx, 22);
      for (const [x, y] of SHAPES[st.next]) { const px = sx + x * 14, py = 32 + y * 14; c.fillStyle = SCOL[st.next]; c.fillRect(px, py, 12, 12); }
      const rows = [['SCORE', st.score], ['LINES', st.lines], ['LEVEL', st.level], ['BEST', S.hi.stack]];
      rows.forEach(([k, v], i) => { c.fillStyle = '#9fb3c8'; c.font = "700 11px 'Segoe UI'"; c.fillText(k, sx, 90 + i * 44); c.fillStyle = '#fff'; c.font = "800 17px 'Segoe UI'"; c.fillText(String(v), sx, 108 + i * 44); });
      btns.forEach(([t], i) => { const bw = W / btns.length; c.fillStyle = '#ffffff14'; c.fillRect(i * bw + 3, H - 40, bw - 6, 34); c.fillStyle = '#fff'; c.font = "700 16px 'Segoe UI'"; c.textAlign = 'center'; c.fillText(t, i * bw + bw / 2, H - 17); });
      if (st.over) { c.fillStyle = '#000b'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.fillStyle = '#3dd6f5'; c.font = "800 28px 'Segoe UI'"; c.fillText('STACKFALL', W / 2, H / 2 - 40); c.fillStyle = '#fff'; c.font = "600 15px 'Segoe UI'"; c.fillText(`Score ${st.score}${st.newHi ? ' • NEW BEST!' : ''}`, W / 2, H / 2 - 8); c.fillStyle = '#9ab'; c.font = "13px 'Segoe UI'"; c.fillText('Space or click to play again', W / 2, H / 2 + 22); }
    },
  };
}

// ---------------------------------------------------------------- Grid Pop (block puzzle)
const PIECES = [[[0, 0]], [[0, 0], [1, 0]], [[0, 0], [0, 1]], [[0, 0], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2]], [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]], [[0, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [1, 1]],
  [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [0, 1], [0, 2], [0, 3]], [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], [[0, 0], [1, 0], [2, 0], [1, 1]], [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]];
const PCOL = ['#ff5a8a', '#ffb02e', '#5bd96b', '#38bdf8', '#a78bfa', '#f472b6', '#facc15', '#2dd4bf'];
function makePop(cv, c) {
  const W = cv.width, H = cv.height, N = 8, cs = 32, gx = (W - N * cs) / 2, gy = 34;
  let st, drag = null;
  const newTray = () => [0, 1, 2].map(() => ({ cells: pick(PIECES), col: pick(PCOL) }));
  const reset = () => { st = { grid: Array.from({ length: N }, () => Array(N).fill(null)), tray: newTray(), score: 0, combo: 0, over: false, parts: [], pop: [] }; };
  reset();
  const fits = (pc, ox, oy) => pc.cells.every(([x, y]) => ox + x >= 0 && ox + x < N && oy + y >= 0 && oy + y < N && !st.grid[oy + y][ox + x]);
  const anyFit = (pc) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (fits(pc, x, y)) return true; return false; };
  const slot = (i) => [W / 6 + i * W / 3, gy + N * cs + 62];
  const pw = (pc) => Math.max(...pc.cells.map((p) => p[0])) + 1, ph = (pc) => Math.max(...pc.cells.map((p) => p[1])) + 1;
  function place(pc, ox, oy) {
    for (const [x, y] of pc.cells) st.grid[oy + y][ox + x] = pc.col;
    st.score += pc.cells.length;
    const rows = [], cols = [];
    for (let i = 0; i < N; i++) { if (st.grid[i].every(Boolean)) rows.push(i); if (st.grid.every((r) => r[i])) cols.push(i); }
    const n = rows.length + cols.length;
    if (n) {
      st.combo++; st.score += n * 10 * n * st.combo;
      const clr = new Set();
      for (const y of rows) for (let x = 0; x < N; x++) clr.add(x + ',' + y);
      for (const x of cols) for (let y = 0; y < N; y++) clr.add(x + ',' + y);
      for (const k of clr) { const [x, y] = k.split(',').map(Number); const col = st.grid[y][x]; st.grid[y][x] = null; for (let j = 0; j < 4; j++) st.parts.push({ x: gx + x * cs + cs / 2, y: gy + y * cs + cs / 2, vx: rand(-90, 90), vy: rand(-140, 20), t: rand(0.4, 0.8), col }); }
      st.pop = [`${n > 1 ? n + '× ' : ''}POP!${st.combo > 1 ? ' combo ' + st.combo : ''}`, 1.2];
      SFX.tone(700 + n * 120, 0.18, 0.18, 'triangle'); setTimeout(() => SFX.tone(1050 + n * 120, 0.15, 0.15, 'triangle'), 90);
    } else { st.combo = 0; SFX.tone(330, 0.05, 0.12, 'sine'); }
  }
  const at = (e) => [e.offsetX, e.offsetY];
  cv.onmousedown = (e) => {
    if (st.over) { reset(); return; }
    const [mx, my] = at(e);
    st.tray.forEach((pc, i) => { if (!pc) return; const [sx, sy] = slot(i); if (Math.abs(mx - sx) < W / 6 && Math.abs(my - sy) < 48) drag = { i, mx, my }; });
  };
  cv.onmousemove = (e) => { if (drag) [drag.mx, drag.my] = at(e); };
  const target = () => { const pc = st.tray[drag.i]; const ox = Math.round((drag.mx - gx) / cs - pw(pc) / 2), oy = Math.round((drag.my - 44 - gy) / cs - ph(pc) / 2); return [ox, oy]; };
  const drop = () => {
    if (!drag) return;
    const pc = st.tray[drag.i], [ox, oy] = target();
    if (fits(pc, ox, oy)) { place(pc, ox, oy); st.tray[drag.i] = null; if (st.tray.every((t) => !t)) st.tray = newTray(); if (!st.tray.some((t) => t && anyFit(t))) { st.over = true; st.newHi = saveHi('pop', st.score); } }
    drag = null;
  };
  cv.onmouseup = drop; cv.onmouseleave = drop;
  const cell = (x, y, s, col, a = 1) => {
    c.globalAlpha = a; c.fillStyle = col; c.beginPath(); c.roundRect(x + 1.5, y + 1.5, s - 3, s - 3, 6); c.fill();
    c.fillStyle = '#ffffff55'; c.beginPath(); c.roundRect(x + 4, y + 4, s - 8, (s - 8) * 0.35, 4); c.fill();
    c.fillStyle = '#0000002a'; c.fillRect(x + 4, y + s - 7, s - 8, 3); c.globalAlpha = 1;
  };
  return {
    key(code, down) { if (code === 'Space' && down && st.over) { reset(); return true; } return false; },
    step(dt) { for (const p of st.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 400 * dt; p.t -= dt; } st.parts = st.parts.filter((p) => p.t > 0); if (st.pop[1] > 0) st.pop[1] -= dt; },
    draw() {
      const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2b1a4a'); bg.addColorStop(1, '#13203f'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
      c.fillStyle = '#fff'; c.font = "800 18px 'Segoe UI'"; c.textAlign = 'left'; c.fillText(String(st.score), 14, 24); c.textAlign = 'right'; c.font = "600 12px 'Segoe UI'"; c.fillStyle = '#c9b8ff'; c.fillText(`best ${S.hi.pop}`, W - 14, 22);
      c.fillStyle = '#0005'; c.beginPath(); c.roundRect(gx - 4, gy - 4, N * cs + 8, N * cs + 8, 10); c.fill();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (st.grid[y][x]) cell(gx + x * cs, gy + y * cs, cs, st.grid[y][x]); else { c.fillStyle = '#ffffff0c'; c.beginPath(); c.roundRect(gx + x * cs + 2, gy + y * cs + 2, cs - 4, cs - 4, 5); c.fill(); } }
      if (drag) { const pc = st.tray[drag.i], [ox, oy] = target(); if (fits(pc, ox, oy)) for (const [x, y] of pc.cells) cell(gx + (ox + x) * cs, gy + (oy + y) * cs, cs, pc.col, 0.35); }
      st.tray.forEach((pc, i) => {
        if (!pc) return;
        if (drag && drag.i === i) { for (const [x, y] of pc.cells) cell(drag.mx - pw(pc) * cs / 2 + x * cs, drag.my - 44 - ph(pc) * cs / 2 + y * cs, cs, pc.col, 0.92); return; }
        const s = 16, [sx, sy] = slot(i), ok = anyFit(pc);
        for (const [x, y] of pc.cells) cell(sx - pw(pc) * s / 2 + x * s, sy - ph(pc) * s / 2 + y * s, s, ok ? pc.col : '#555', ok ? 1 : 0.6);
      });
      for (const p of st.parts) { c.globalAlpha = clamp(p.t * 2, 0, 1); c.fillStyle = p.col; c.fillRect(p.x - 3, p.y - 3, 6, 6); } c.globalAlpha = 1;
      if (st.pop[1] > 0) { c.globalAlpha = clamp(st.pop[1], 0, 1); c.textAlign = 'center'; c.fillStyle = '#ffe14d'; c.font = "900 26px 'Segoe UI'"; c.fillText(st.pop[0], W / 2, gy + N * cs / 2 - (1.2 - st.pop[1]) * 30); c.globalAlpha = 1; }
      if (st.over) { c.fillStyle = '#000b'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.fillStyle = '#ff5a8a'; c.font = "900 30px 'Segoe UI'"; c.fillText('GRID POP', W / 2, H / 2 - 40); c.fillStyle = '#fff'; c.font = "600 15px 'Segoe UI'"; c.fillText(`No moves left • ${st.score}${st.newHi ? ' • NEW BEST!' : ''}`, W / 2, H / 2 - 8); c.fillStyle = '#c9b8ff'; c.font = "13px 'Segoe UI'"; c.fillText('Click to play again', W / 2, H / 2 + 22); }
    },
  };
}

// ---------------------------------------------------------------- Pocket Pal (AI chatbot)
let palOnline = null, palBusy = false;
function palLocal(t) {
  const s = t.toLowerCase(), area = areaName(pp().x, pp().z), clk = gameClock().text;
  const R0 = [
    [/^(hi|hey|hello|hola|yo|sup)\b/, () => pick([`Hey! 👋 You're in ${area} right now. What's up?`, 'Hi hi! What can I do for you?', `¡Hola! It's ${clk} and ${wxName().toLowerCase()}. Need anything?`])],
    [/money|cash|rich|earn|job/, () => pick(['Quick cash ideas: courier runs (J), Dez\'s contracts in Messages, races (blue flags), or buy a business on Casa Market. It pays every 5 minutes.', 'Businesses on Casa Market pay into a till. The Rusty Anchor pays the most.', 'Fishing! Grab a rod at a bait shop and sell the catch.'])],
    [/car|supercar|drive|garage/, () => 'Everyday cars are at Veloce Motors (V on the map). The really rare stuff is at Prestige Autohaus in Commerce Park on Gran Solana. The stock changes every day.'],
    [/hungry|food|eat|health|heal/, () => `Open Snacky and a courier walks the food to you. It heals too. ${kitchens().length} kitchens deliver right now.`],
    [/park|ticket|meter/, () => 'ParkSpot shows free spaces and lets you pay the meter. Downtown wardens are strict!'],
    [/music|song|radio/, () => R.on ? `You're listening to "${R.song.title}" by ${R.song.artist} on ${STATIONS[R.st].name}. Good taste.` : 'Try Tides! Salt FM for house, Ceniza Caliente for dembow, Neon 88 for synthwave.'],
    [/fly|plane|airport|flight/, () => 'Verano International has scheduled flights. Buy a ticket at the blue kiosks ($150), or a charter for $900 if you\'re in a hurry.'],
    [/weather|rain|sun/, () => `It's ${wxName().toLowerCase()} right now. The Weather app has the forecast.`],
    [/time|clock/, () => `It's ${clk}.`],
    [/where am i|location/, () => `You're in ${area}.`],
    [/cop|police|wanted|star/, () => Wanted.stars ? `You've got ${Wanted.stars} star${Wanted.stars > 1 ? 's' : ''}. Break line of sight and lie low. Officer Reyes in Messages can make it go away... for a price.` : 'No warrants. Keep it that way 😇'],
    [/joke|funny|laugh/, () => pick(['Why did the iguana fall out of the tree? It was a little cold-blooded about it. 🦎', 'I asked the volcano how it was doing. It said it was about to blow up. 🌋', 'What do you call a gator in a vest? An investigator. 🐊'])],
    [/game|bored|play/, () => 'AppCove has Nova Drift, Stackfall and Grid Pop. Grid Pop is the chill one.'],
    [/who are you|what are you|your name/, () => 'I\'m Pocket Pal, your pocket-sized island buddy 🤖✨'],
    [/thank|thx|ty\b/, () => pick(['Anytime! 💖', 'You got it!', 'Happy to help 😊'])],
    [/love|like you/, () => 'Aww 🥹 I like you too. Professionally.'],
    [/bye|later|cya/, () => 'Later! Stay safe out there 🌴'],
  ];
  for (const [re, f] of R0) if (re.test(s)) return f();
  return pick([`Hmm, I'm not sure about that one. I'm better with island stuff: money, cars, food, music, flights.`, `Interesting! Tell me more?`, `I'm on the offline brain right now, so I keep it simple. Try asking me how to make money or where to get a car.`]);
}
async function palSend(text) {
  text = text.trim().slice(0, 400); if (!text || palBusy) return;
  S.chat.push({ who: 'me', text }); palBusy = true; phoneAPI.refresh();
  let reply = null, src = 'offline';
  try {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ say: text, history: S.chat.slice(-13, -1), context: { area: areaName(pp().x, pp().z), time: gameClock().text, weather: wxName(), money: Math.floor(G.money), wanted: Wanted.stars, apps: [...S.installed] } }) });
    clearTimeout(tm);
    if (r.ok) { const j = await r.json(); if (j.reply) { reply = j.reply; src = 'claude'; } }
  } catch { /* offline */ }
  palOnline = src === 'claude';
  if (!reply) { await new Promise((r) => setTimeout(r, 500)); reply = palLocal(text); }
  S.chat.push({ who: 'pal', text: reply, src }); palBusy = false;
  if (phoneAPI.current() === 'pal') phoneAPI.refresh();
}
function viewPal() {
  return `<div class="mute" style="margin:0 2px 6px">${palOnline === true ? '🟢 Connected to Claude' : palOnline === false ? '⚪ Offline brain (no AI service)' : 'Say hi!'}</div><div class="msgs" id="palmsgs">${(S.chat.length ? S.chat : [{ who: 'pal', text: 'Hey, I\'m Pocket Pal! 🤖 Ask me anything: money, cars, food, music, or just chat.' }]).map((m) => `<div class="msg ${m.who === 'me' ? 'me' : 'them'}" style="${m.who === 'me' ? '' : 'background:#3a2340'}">${esc(m.text)}</div>`).join('')}${palBusy ? '<div class="msg them" style="background:#3a2340">…</div>' : ''}</div>
    <div class="rep" style="flex-direction:row"><input id="palin" maxlength="400" placeholder="Message Pocket Pal" style="flex:1;min-width:0;background:#ffffff14;border:0;border-radius:14px;color:#fff;padding:8px 10px;font:13px 'Segoe UI'"><button id="palgo" style="background:#ff5fa2">➤</button></div>`;
}
function bindPal(root) {
  const inp = root.querySelector('#palin');
  const go = () => { const v = inp.value; inp.value = ''; palSend(v); };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); };
  inp.onkeyup = inp.onkeypress = (e) => e.stopPropagation();
  root.querySelector('#palgo').onclick = go;
  root.scrollTop = root.scrollHeight;
  setTimeout(() => inp.focus(), 30);
}

// ======================================================================== AppCove (the store)
function viewStore() {
  const cats = [...new Set(CATALOG.map((a) => a.cat))];
  return `<div class="card" style="background:linear-gradient(135deg,#0ea5e9,#7c3aed);"><div style="font:800 18px 'Segoe UI'">AppCove</div><div style="font-size:12px;opacity:.9">Apps made on the islands. All free.</div></div>
    ${CATALOG.map((a) => { const ins = S.installing[a.id]; const pc = ins ? clamp((G.time - ins) / 2.2, 0, 1) : 0; return `<div class="row" style="cursor:default;align-items:flex-start"><div class="ic" style="width:46px;height:46px;border-radius:13px;background:${a.bg};display:flex;align-items:center;justify-content:center;font-size:24px;flex:none">${a.ic}</div>
      <div style="flex:1;min-width:0"><div class="nm">${a.name}</div><div class="mute" style="font-size:11px">${a.cat} • ★ ${a.rating} • ${a.size}</div><div style="font-size:12px;opacity:.85;margin-top:2px">${a.blurb}</div>
      ${ins ? `<div class="bar2"><div style="width:${(pc * 100).toFixed(0)}%"></div></div>` : ''}</div>
      <button class="btn ${installed(a.id) ? 'alt' : ''}" data-get="${a.id}" style="flex:none;padding:5px 12px">${installed(a.id) ? 'OPEN' : ins ? '…' : 'GET'}</button></div>`; }).join('')}
    <div class="mute" style="margin:8px 2px 12px">${cats.length} categories • installed apps show up on your home screen</div>`;
}
function bindStore(root) {
  root.querySelectorAll('[data-get]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.get;
    if (installed(id)) { phoneAPI.go(id); return; }
    if (S.installing[id]) return;
    S.installing[id] = G.time; SFX.click(); phoneAPI.refresh();
    setTimeout(() => { delete S.installing[id]; S.installed.add(id); G.save && G.save(); const a = CATALOG.find((x) => x.id === id); UI.notify(`${a.ic} <b>${a.name}</b> installed.`, 2500); SFX.star(); phoneAPI.refresh(); }, 2200);
  }));
}

// ======================================================================== NPCs using their phones
const taxis = [];
function npcActivity() {
  const c = pp();
  const cands = G.people.filter((p) => p.kind === 'ped' && p.state === 'walk' && !p.task && !p.app && !p.traveller && !p.crew && !p.courier && !p.vehicle && !p.dead && !p.removed
    && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) > 12 && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 75);
  if (!cands.length) return;
  const p = pick(cands), r = Math.random();
  if (r < 0.5) {             // post on Buzzline
    p.app = 'buzz';
    usePhone(p, rand(4, 7), (q) => { npcPost(q); resume(q); });
  } else if (r < 0.75) {     // order food
    p.app = 'snacky';
    usePhone(p, rand(3, 5), (q) => {
      let waited = 0;
      q.task = (z, dt) => { z.speed = 0; waited += dt; if (waited > 70) resume(z); };
      const cr = sendCourier(q, (cc) => {
        cc.say(pick([`Snacky for ${(q.name || 'you').split(' ')[0]}?`, 'Order for you!', 'Enjoy your food!']), false);
        const b = new THREE.Mesh(smallBag, bagMat); b.position.set(0.36, 0.55, 0.05); q.root.add(b);
        setTimeout(() => { if (!q.removed) q.root.remove(b); }, 40000);
        if (Math.random() < 0.3) setTimeout(() => npcPost(q), 6000);
        resume(q);
      }, () => resume(q));
      if (!cr) resume(q);
    });
  } else if (taxis.length < 2) {   // book a cab
    p.app = 'taxi';
    usePhone(p, rand(3, 5), (q) => { if (!bookTaxi(q)) resume(q); });
  }
}
function bookTaxi(p) {
  const goal = nearestNode(p.pos.x, p.pos.z), gn = nodes[goal];
  if (!gn || Math.hypot(gn.x - p.pos.x, gn.z - p.pos.z) > 30) return false;
  const cam = G.camera.position, cands = [];
  for (let i = 0; i < nodes.length; i++) { const n = nodes[i]; if (!n.nb.length || n.park) continue; const d = Math.hypot(n.x - gn.x, n.z - gn.z); if (d > 70 && d < 170 && Math.hypot(n.x - cam.x, n.z - cam.z) > 45) cands.push(i); }
  let path = null;
  for (let k = 0; k < 6 && cands.length && !path; k++) { const s = cands.splice(Math.floor(Math.random() * cands.length), 1)[0]; const pa = findPath(s, goal); if (pa.length > 1) path = pa; }
  if (!path || !G.services) return false;
  const n0 = nodes[path[0]], n1 = nodes[path[1]];
  const v = new Vehicle(n0.x, n0.z, Math.atan2(n1.x - n0.x, n1.z - n0.z), { model: 'taxi' });
  v.pos.y = groundY(n0.x, n0.z, 10); v.keep = true; v.noFreeze = true;
  const drv = new Person('ped', n0.x, n0.z); drv.enterVehicle(v, 0);
  // pull up at the kerb: the point on the road nearest the passenger, a little toward their side
  const e = G.services.nearestEdge(p.pos.x, p.pos.z);
  let curb = [p.pos.x, p.pos.z];
  if (e) { const A = nodes[e.a], B = nodes[e.b], cx = A.x + (B.x - A.x) * e.t, cz = A.z + (B.z - A.z) * e.t, k = Math.min(3, e.d) / (e.d || 1); curb = [cx + (p.pos.x - cx) * k, cz + (p.pos.z - cz) * k]; }
  const u = { v, pts: G.services.lanePts(path, curb), wi: 0, t: 0, phase: 'drive', p, inc: { v: p } };
  taxis.push(u);
  let waitT = 0;
  p.task = (q, dt) => { q.speed = 0; waitT += dt; if (u.phase === 'drive' && Math.random() < dt * 0.3) q.face(v.pos.x, v.pos.z, dt); };
  const done = (pickedUp) => {
    v.aiFn = null; v.keep = false; v.noFreeze = false;
    if (v.driver && !v.driver.dead) { v.ai = 'traffic'; v.route = null; }
    const i = taxis.indexOf(u); if (i >= 0) taxis.splice(i, 1);
    if (!pickedUp) resume(p);
  };
  v.aiFn = (vv, dt) => {
    u.t += dt;
    if (vv.dead || !vv.driver || vv.driver.dead || p.dead || p.removed || ['flee', 'fight', 'down', 'surrender', 'cower'].includes(p.state) || u.t > 80) { done(false); return; }
    if (u.phase === 'drive') {
      const d = G.services.drive(u, dt, 13, 2);
      if (d < 6 && vv.speed() < 1.2) { u.phase = 'board'; u.t = 0; if (Math.random() < 0.4) p.say(pick(['That\'s my cab!', 'Right on time.', 'Over here!']), false); }
    } else {
      vv.speedControl(0);
      const [dx, dz] = toWorld(vv.pos.x, vv.pos.z, vv.heading, -1.7, 0);
      p.task = (q, dt2) => {
        const dd = q.goTo(dx, dz, 1.6, dt2, 7);
        if (dd < 1.0 || (u.t > 10 && dd < 4)) { q.task = null; stopPhone(q); if (q.enterVehicle(vv, 1)) { q.app = null; done(true); } else resume(q); }
        else if (u.t > 18) done(false);
      };
    }
  };
  return true;
}

// ======================================================================== init + update
export function initApps() {
  for (const a of CATALOG) a.installed = () => installed(a.id);
  phoneAPI.addApp({ id: 'store', name: 'AppCove', ic: '🛍️', bg: '#0ea5e9' }, viewStore, bindStore);
  phoneAPI.addApp(CATALOG[0], viewSnacky, bindSnacky);
  phoneAPI.addApp(CATALOG[1], viewPark, bindPark);
  phoneAPI.addApp(CATALOG[2], viewTides, bindTides);
  phoneAPI.addApp({ ...CATALOG[3], live: true }, viewBuzz, bindBuzz);
  CATALOG[3].live = true;
  phoneAPI.addApp(CATALOG[4], viewSOS, bindSOS);
  // the old Realty app becomes the Casa Market property market
  const rl = phoneAPI.app('homes');
  if (rl) { rl.name = 'Casa Market'; rl.ic = '🏘️'; rl.bg = '#27ae60'; }
  phoneAPI.addApp({ id: 'homes' }, viewCasa, bindCasa);
  CATALOG[5].live = CATALOG[6].live = CATALOG[7].live = CATALOG[8].live = true;
  phoneAPI.addApp(CATALOG[5], () => gameView('nova', 440), (root) => mountGame(root, 'nova', makeNova));
  phoneAPI.addApp(CATALOG[6], () => gameView('stack', 420), (root) => mountGame(root, 'stack', makeStack));
  phoneAPI.addApp(CATALOG[7], () => gameView('pop', 440), (root) => mountGame(root, 'pop', makePop));
  phoneAPI.addApp(CATALOG[8], viewPal, bindPal);
  // a few posts already on the feed
  for (let k = 0; k < 6; k++) npcPost(null);
  for (const p of S.posts) p.t = '08:' + String(10 + Math.floor(Math.random() * 49)).padStart(2, '0');
  G.saveExtras = G.saveExtras || [];
  G.saveExtras.push({ key: 'apps', get: () => ({ installed: [...S.installed], hi: S.hi, followers: S.followers, tickets: S.tickets || 0, radio: { st: R.st, vol: R.vol } }),
    set: (v) => { if (!v) return; for (const id of v.installed || []) S.installed.add(id); Object.assign(S.hi, v.hi || {}); S.followers = v.followers || S.followers; S.tickets = v.tickets || 0; if (v.radio) { R.st = v.radio.st || 0; R.vol = v.radio.vol ?? 0.55; } } });
  G.apps = { S, R, CATALOG, npcActivity, bookTaxi, sendCourier, npcPost, palLocal, lots, kitchens };
}
let npcT = 6, slowT = 0, feedT = 25;
export function updateApps(dt) {
  if (!G.player) return;
  npcT -= dt; slowT -= dt; feedT -= dt;
  if (npcT <= 0) { npcT = rand(7, 14); npcActivity(); }
  if (feedT <= 0) { feedT = rand(25, 50); npcPost(null); }
  if (slowT <= 0) { slowT = 1; updateOrder(); updateParking(1); reprice(); }
}
