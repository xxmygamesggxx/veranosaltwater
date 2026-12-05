// Isla Esmeralda at runtime: the ferry (a real boat that shuttles between Westgate Beach and Esmeralda Harbor on a
// timetable; buying a ticket takes you, and your car if it's parked near the terminal, across), hotel receptions
// (book a room to sleep and heal, spa, pool bar, a BASE jump off the Torre Vela), the casino, the golf club,
// the fort museum and the church.
import * as THREE from 'three';
import { G, pick, lerp } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { menu } from './island.js';
import { gameClock, setClock } from './weather.js';
import { groundY } from './world.js';
import { ES_SPOTS } from './esmeralda.js';

const P = () => G.player;
const money = (n) => '$' + Math.round(n).toLocaleString();
const kiosk = (x, z, label, open, r = 2.8) => (G.kiosks || (G.kiosks = [])).push({ x, z, r, label, open });
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 700);
}
const sleepTill8 = (msg) => { UI.closeMenu(); fade(() => { const p = P(); p.health = Math.max(p.health, 100); setClock(8); UI.notify(msg, 6000); }); return true; };

// ------------------------------------------------------------------ the ferry
const DOCK = 45, SAIL = 31, CYCLE = 2 * (DOCK + SAIL);
const A_ = ES_SPOTS.ferryMain, B_ = ES_SPOTS.ferryIsland;
let ferry = null, ferryT = 0;
const angTo = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
function buildFerry() {
  const g = new THREE.Group();
  const m = (c, r = 0.7, mt = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt });
  const box = (w, h, d, mat, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  box(9, 2.6, 34, m(0x0d3b66), 0, 0.3, 0);                  // hull (along local z = bow)
  const bow = new THREE.Mesh(new THREE.ConeGeometry(4.5, 7, 4), m(0x0d3b66)); bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.scale.set(1, 1, 0.42); bow.position.set(0, 0.3, 20); g.add(bow);
  box(9.2, 0.4, 34.2, m(0xffffff), 0, 1.7, 0);              // deck edge
  box(8, 2.6, 22, m(0xf4f4f2), 0, 3.1, -3);                 // main cabin
  box(8.1, 0.9, 22.1, m(0x2b4a66, 0.15, 0.5), 0, 3.4, -3);  // window band
  box(6.4, 2.2, 10, m(0xf4f4f2), 0, 5.5, -1);               // bridge deck
  box(6.5, 0.7, 10.1, m(0x2b4a66, 0.15, 0.5), 0, 5.8, -1);
  const fun = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 3, 12), m(0x1f9e7a)); fun.position.set(0, 7.6, -6); g.add(fun);
  for (const s of [-1, 1]) for (let z = -12; z <= 12; z += 6) box(0.15, 1, 0.15, m(0xffffff), s * 4.4, 2.4, z);
  const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d');
  x.fillStyle = '#0d3b66'; x.fillRect(0, 0, 256, 48); x.fillStyle = '#fff'; x.font = 'bold 28px sans-serif'; x.textAlign = 'center'; x.fillText('M/V ESMERALDA', 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), new THREE.MeshBasicMaterial({ map: t })); p.position.set(s * 4.52, 0.6, 2); p.rotation.y = s * Math.PI / 2; g.add(p); }
  g.traverse((o) => { o.userData.noBatch = true; });
  G.scene.add(g);
  return g;
}
// where the ferry is at time t of the cycle: [x, z, heading, state, secondsLeftInState]
function ferryAt(t) {
  const hAB = angTo(A_.dock, B_.dock), hBA = angTo(B_.dock, A_.dock);
  const leg = (from, to, h0, h1, u) => {
    const e = u * u * (3 - 2 * u);
    const turn = Math.min(1, u / 0.22);
    let dh = h1 - h0; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    return [lerp(from[0], to[0], e), lerp(from[1], to[1], e), h0 + dh * turn * turn * (3 - 2 * turn)];
  };
  if (t < DOCK) return [A_.dock[0], A_.dock[1], hBA, 'main', DOCK - t];
  if (t < DOCK + SAIL) return [...leg(A_.dock, B_.dock, hBA, hAB, (t - DOCK) / SAIL), 'toIsland', DOCK + SAIL - t];
  if (t < 2 * DOCK + SAIL) return [B_.dock[0], B_.dock[1], hAB, 'island', 2 * DOCK + SAIL - t];
  return [...leg(B_.dock, A_.dock, hAB, hBA, (t - 2 * DOCK - SAIL) / SAIL), 'toMain', CYCLE - t];
}
function ferryMenu(side) {
  const here = side === 'main' ? A_ : B_, there = side === 'main' ? B_ : A_;
  const dest = side === 'main' ? 'Isla Esmeralda' : 'Westgate Beach (Verano)';
  const items = () => {
    const [, , , st, left] = ferryAt(ferryT);
    const note = st === side ? `the ferry is at the pier, leaves in ${Math.ceil(left)} s` : st === (side === 'main' ? 'toMain' : 'toIsland') ? `the ferry is on its way here, ${Math.ceil(left)} s` : 'the ferry is across the water, next crossing soon';
    const car = G.myCar && !G.myCar.dead && !G.myCar.removed && !G.myCar.isBoat && !G.myCar.isAircraft && Math.hypot(G.myCar.pos.x - here.kiosk[0], G.myCar.pos.z - here.kiosk[1]) < 90 ? G.myCar : null;
    const list = [{ name: `Foot passenger to ${dest}`, note, price: 35, kind: 'custom', buy: () => cross(here, there, null) }];
    if (car) list.push({ name: `Passenger + your car to ${dest}`, note: 'your car rides on the car deck', price: 90, kind: 'custom', buy: () => cross(here, there, car) });
    else list.push({ name: 'Passenger + car', note: 'park your own car near the terminal first', price: 90, kind: 'custom', disabled: 'Park your own car (from the garage or the dealership) near the ferry terminal first.', buy: () => false });
    return list;
  };
  menu('FERRY ESMERALDA', `M/V ESMERALDA  •  WESTGATE BEACH ⇄ VILLA ESMERALDA  •  every ${Math.round(CYCLE / 60 * 10) / 10} min`, items, here.kiosk, { greet: [] });
}
function cross(here, there, car) {
  UI.closeMenu();
  fade(() => {
    const p = P(), a = there.arrive;
    if (p.vehicle) p.exitVehicle();
    p.pos.set(a[0], groundY(a[0], a[1], 20), a[1]); p.heading = a[2]; G.camYaw = a[2];
    if (car) { const c = there.car; car.pos.set(c[0], groundY(c[0], c[1], 20) + 0.5, c[1]); car.heading = c[2]; car.vx = car.vz = 0; car.vy = 0; if (car.spd !== undefined) car.spd = 0; }
    UI.notify(there === B_ ? '⛴️ Welcome to <b>Isla Esmeralda</b>! The old town is up the street, the hotels are along the south coast.' : '⛴️ Back on the mainland at <b>Westgate Beach</b>.', 6000);
  });
  return true;
}

// ------------------------------------------------------------------ hotels, casino, golf, fort, church
function hotelMenu(h) {
  const items = [
    { name: 'Book a room for the night', note: 'sleep, full health, wake at 08:00', price: h.price, kind: 'custom', buy: () => sleepTill8(`🛏️ A night at <b>${h.name}</b>. You wake up to the sound of the sea.`) },
    { name: 'Pool bar: a cocktail (+15 HP)', price: h.stars >= 5 ? 22 : 14, kind: 'heal', value: 15 },
  ];
  if (h.stars >= 5) items.splice(1, 0, { name: 'The presidential suite', note: 'sleep, full health, body armour from the butler', price: h.price * 4, kind: 'custom', buy: () => { P().armor = 100; return sleepTill8(`👑 The presidential suite at <b>${h.name}</b>. The butler leaves a "complimentary" vest by the door.`); } });
  if (h.spa) items.push({ name: 'Spa: massage & hot stones (full health)', price: 180, kind: 'custom', buy: () => { P().health = 100; UI.notify('💆 Ninety minutes later you feel brand new.', 4000); return true; } });
  if (h.overwater) items.push({ name: 'Walk me to the overwater villas', price: 0, kind: 'custom', buy: () => { UI.closeMenu(); fade(() => { const p = P(); p.pos.set(h.overwater[0], 0.3, h.overwater[1]); p.heading = Math.PI; G.camYaw = Math.PI; }); return false; } });
  if (h.skyLounge) {
    items.push({ name: 'Sky Lounge cocktail, 120 m up (+20 HP)', price: 45, kind: 'heal', value: 20 });
    items.push({ name: 'BASE jump off the roof (parachute)', note: 'the staff look away for a tip', price: 250, kind: 'custom', buy: () => { UI.closeMenu(); const p = P(); p.pos.set(h.x, 124, -705); p.vx = 0; p.vz = -4; p.vy = 2; p.heading = Math.PI; G.camYaw = Math.PI; /* off the flat back face, out over the beach */ setTimeout(() => { if (!p.dead) p.openChute('chute'); }, 1800); UI.notify('You step off the edge of the Torre Vela...', 3000); return true; } });
  }
  menu(h.name.toUpperCase(), `${'★'.repeat(h.stars)}  •  RECEPTION`, items, [h.x, h.z], { greet: [] });
}
function casinoMenu() {
  const items = [
    { name: 'Slot machine', note: 'one pull', price: 50, kind: 'custom', buy: () => {
      const r = Math.random(), win = r < 0.01 ? 5000 : r < 0.06 ? 500 : r < 0.2 ? 100 : r < 0.36 ? 50 : 0;
      G.money += win; SFX.tone && SFX.tone(win ? 1046 : 220, 0.15, 0.2, 'square');
      UI.notify(win ? `🎰 ${pick(['🍒🍒🍒', '💎💎💎', '7️⃣7️⃣7️⃣', '🍋🍋🍋'])} You win <b>${money(win)}</b>!` : `🎰 ${pick(['🍒🍋💎', '7️⃣🍒🍋', '💎🍋🍒'])} Nothing.`, 3000); return true;
    } },
    { name: 'Roulette: $500 on red', note: 'pays 2 to 1', price: 500, kind: 'custom', buy: () => { const n = Math.floor(Math.random() * 37), red = n > 0 && [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].includes(n); if (red) G.money += 1000; UI.notify(red ? `🎡 ${n} red. You win <b>$1,000</b>!` : `🎡 ${n} ${n ? 'black' : 'green'}. The house thanks you.`, 3500); return true; } },
    { name: 'High-roller blackjack', note: '$5,000 a hand', price: 5000, kind: 'custom', buy: () => { const r = Math.random(); const win = r < 0.045 ? 12500 : r < 0.47 ? 10000 : r < 0.55 ? 5000 : 0; G.money += win; UI.notify(win === 12500 ? '🃏 Blackjack! <b>$12,500</b>.' : win === 10000 ? '🃏 You beat the dealer. <b>$10,000</b>.' : win ? '🃏 Push. You get your stake back.' : '🃏 Dealer wins.', 3500); return true; } },
    { name: 'Champagne at the bar (+15 HP)', price: 30, kind: 'heal', value: 15 },
  ];
  menu('CASINO ESMERALDA', 'SLOTS  •  ROULETTE  •  BLACKJACK  •  OPEN 24 H', items, ES_SPOTS.casino, { hint: 'Number keys or click  •  Gamble responsibly  •  E / Esc to leave', greet: [] });
}
function golfMenu() {
  const items = [
    { name: 'Play 18 holes', note: 'about 4 hours', price: 250, kind: 'custom', buy: () => { UI.closeMenu(); fade(() => { setClock((gameClock().h + 4) % 24); const s = 66 + Math.floor(Math.random() * 30); UI.notify(`⛳ You shoot a <b>${s}</b> (${s <= 72 ? `${72 - s} under par, the pro shop is impressed` : `${s - 72} over par`}).`, 6000); }); return true; } },
    { name: 'Bucket of balls at the range', price: 20, kind: 'custom', buy: () => { UI.notify(`🏌️ Your best drive goes ${200 + Math.floor(Math.random() * 110)} m.`, 3500); return true; } },
    { name: 'Clubhouse lunch (+45 HP)', price: 34, kind: 'heal', value: 45 },
  ];
  menu('ESMERALDA GOLF CLUB', 'CLUBHOUSE  •  18 HOLES  •  PAR 72', items, ES_SPOTS.golf, { greet: [] });
}
const FORT_FACTS = ['The fort was built in 1694 to guard the harbour from pirates. It was attacked four times and never taken.',
  'The cannons on the sea wall could reach the far side of the strait. Two of them are originals.',
  'In 1801 the garrison hid the town\'s silver in the cellars during a hurricane. Some say not all of it came back out.',
  'The coral stone of the walls was cut from the reef off Playa Esmeralda, which is why it looks pink at sunset.'];
function fortMenu() {
  menu('FORTALEZA DEL CORAL', 'MUSEO  •  OPEN 9:00–18:00', [
    { name: 'Museum ticket', price: 8, kind: 'custom', buy: () => { const h = gameClock().h; if (h < 9 || h >= 18) { UI.notify('The museum is closed. Open 9:00 to 18:00.'); return false; } UI.notify('🏰 ' + pick(FORT_FACTS), 8000); return true; } },
    { name: 'Fire the noon cannon', note: 'a tradition since 1702', price: 25, kind: 'custom', buy: () => { SFX.explosion && SFX.explosion(10); UI.notify('💥 BOOM. Every gull in the harbour takes off at once.', 3500); return true; } },
  ], ES_SPOTS.fort, { greet: [] });
}
function churchMenu() {
  menu('SANTA MARÍA DEL MAR', 'IGLESIA  •  1712', [
    { name: 'Light a candle', price: 1, kind: 'custom', buy: () => { UI.notify('🕯️ You light a candle and sit for a moment. It\'s very quiet in here.', 4000); return true; } },
    { name: 'Climb the bell tower', price: 5, kind: 'custom', buy: () => { UI.notify('🔔 From the top you can see the whole old town, the fort and the hotel towers along the coast.', 5000); return true; } },
  ], ES_SPOTS.church, { greet: [] });
}

export function initEsmeralda() {
  ferry = buildFerry();
  ferryT = DOCK * 0.5;
  for (const h of ES_SPOTS.hotels) kiosk(h.x, h.z, `${h.name}: reception`, () => hotelMenu(h));
  kiosk(A_.kiosk[0], A_.kiosk[1], 'Ferry tickets to Isla Esmeralda', () => ferryMenu('main'), 3);
  kiosk(B_.kiosk[0], B_.kiosk[1], 'Ferry tickets to Westgate Beach', () => ferryMenu('island'), 3);
  if (ES_SPOTS.casino) kiosk(ES_SPOTS.casino[0], ES_SPOTS.casino[1], 'Casino Esmeralda', casinoMenu, 3.4);
  if (ES_SPOTS.golf) kiosk(ES_SPOTS.golf[0], ES_SPOTS.golf[1], 'Esmeralda Golf Club', golfMenu);
  if (ES_SPOTS.fort) kiosk(ES_SPOTS.fort[0], ES_SPOTS.fort[1], 'Fortaleza del Coral museum', fortMenu);
  if (ES_SPOTS.church) kiosk(ES_SPOTS.church[0], ES_SPOTS.church[1], 'Santa María del Mar', churchMenu);
  G.esmeralda = { ferryAt: () => ferryAt(ferryT), spots: ES_SPOTS };
}
export function updateEsmeralda(dt) {
  if (!ferry) return;
  ferryT = (ferryT + dt) % CYCLE;
  const [x, z, h] = ferryAt(ferryT);
  ferry.position.set(x, -0.35 + Math.sin(G.time * 0.9) * 0.08, z);
  ferry.rotation.set(Math.sin(G.time * 0.7) * 0.012, h, Math.sin(G.time * 0.8) * 0.018);
  if (G.esFlag) G.esFlag.rotation.y = Math.sin(G.time * 2.1) * 0.25;
  if (G.esBeacon) G.esBeacon.visible = (G.time % 1.6) < 0.8;
}
