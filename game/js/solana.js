// Gran Solana at runtime: skyscraper elevators + the people who work and live upstairs, Monument Plaza
// visitors, the Solana Motor Circuit (scheduled races with NPC drivers, spectators, player entries),
// Gran Playa beach life + lifeguards, the cruise terminal (tickets, check-in, boarding, a ship that sails
// a timetable and comes back), the national park (rangers, visitors) and the Cueva del Eco show cave.
import * as THREE from 'three';
import { G, pick, rand, randi, clamp, lerp, wrapAngle, toLocal, toWorld, turnToward } from './game.js';
import { Person } from './people.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { groundY, isWater, EXTRA_GROUND, blocks, blockAt, WATER_Y } from './world.js';
import { TOWERS, MONUMENT, SOL_SPOTS, TRACK, CAVE, CAVE_IN, MESA, POOL } from './metro.js';
import { gameClock, setClock } from './weather.js';
import { Vehicle } from './vehicle.js';
import { menu } from './island.js';
import { randomLook } from './assets.js';

const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const near = (x, z, r) => { const p = ppos(); return Math.abs(p.x - x) + Math.abs(p.z - z) < r; };
const inR = (r, x, z) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
const money = (n) => '$' + Math.round(n).toLocaleString();
function pay(n) { if (G.money < n && !G.infiniteMoney) { UI.notify(`You need ${money(n)}.`); return false; } if (!G.infiniteMoney) G.money -= n; SFX.cash(); return true; }
const LOOKS = {
  ranger: { shirt: 0x4b5d32, pants: 0x5a4a32, cap: 0x3a4a28, hat: 'cowboy', hatC: 0x6b5634 },
  lifeguard: { shirt: 0xd8342a, pants: 0xd8342a, cap: 0xd8342a, glasses: 'shades' },
  crew: { shirt: 0xf2f2f2, pants: 0x1d2a44, cap: 0xf2f2f2 },
  office: () => ({ shirt: pick([0xf2f2f2, 0xcfd8e6, 0x2b3a55, 0x6b6f76]), pants: pick([0x22252b, 0x3a3f47, 0x1d2a44]) }),
  tourist: () => ({ shirt: pick([0xf4a261, 0xe9c46a, 0x2a9d8f, 0xe76f51, 0x8ecae6, 0xffffff]), pants: pick([0xd9c9a3, 0x5d7ea3, 0x3a3f47]), hat: Math.random() < 0.4 ? 'cap' : undefined, hatC: pick([0xffffff, 0xe63946, 0x1d3557]), glasses: Math.random() < 0.4 ? 'shades' : undefined }),
  swim: () => ({ shirt: pick([0xd9a47c, 0xb87d56, 0xf1c8a6, 0x8d5a3b]), pants: pick([0x1d3557, 0xe63946, 0x2a9d8f, 0xf4a261]), glasses: Math.random() < 0.5 ? 'shades' : undefined }),
};
function npc(x, z, lookKind, y) {
  const base = typeof LOOKS[lookKind] === 'function' ? LOOKS[lookKind]() : (LOOKS[lookKind] || {});
  const look = { ...randomLook('ped'), ...base };
  if (lookKind === 'swim') look.shirt = look.skin;
  const p = new Person('ped', x, z, { look });
  if (y !== undefined) p.pos.y = y;
  p.walkSpeed = rand(1.1, 1.5);
  p.state = 'idle';
  return p;
}
// small path follower for tasks: returns true when the last point is reached
function follow(p, dt, speed = p.walkSpeed || 1.3) {
  if (!p.path || p.pathI >= p.path.length) return true;
  const [tx, tz] = p.path[p.pathI];
  const before = Math.hypot(tx - p.pos.x, tz - p.pos.z);
  const d = p.goTo(tx, tz, speed, dt, 7);
  if (d < 0.7) { p.pathI++; p.stuckT = 0; }
  else {
    const after = Math.hypot(tx - p.pos.x, tz - p.pos.z);
    p.stuckT = (before - after < speed * dt * 0.25) ? (p.stuckT || 0) + dt : 0;
    if (p.stuckT > 3) { p.pathI++; p.stuckT = 0; }   // give up on a blocked point
  }
  return p.pathI >= p.path.length;
}
const setPath = (p, pts) => { p.path = pts; p.pathI = 0; p.pose = null; };
function leaveToStreet(p) { p.task = null; p.pose = null; const b = blockAt(p.pos.x, p.pos.z); if (b) p.block = b; p.returnToRing(); }

// =====================================================================================================
// 1. Skyscraper elevators
// =====================================================================================================
let ov = null, rideS = null;
const floorNum = (t, i) => { const f = t.floors[i]; const m = /Floor (\d+)/.exec(f.name); return f.kind === 'lobby' ? 'L' : m ? m[1] : f.kind === 'roof' ? 'R' : String(i); };
function floorIndex(t, y) { let fi = 0; t.floors.forEach((f, i) => { if (y >= f.y - 1.3) fi = i; }); return fi; }
function elevatorMenu(t) {
  const cur = floorIndex(t, P().pos.y);
  menu(t.name.toUpperCase(), `ELEVATOR — you are on ${t.floors[cur].name}`, t.floors.map((f, i) => ({
    name: `${floorNum(t, i)} · ${f.name}`, price: 0, kind: 'custom', disabled: i === cur, note: i === cur ? 'you are here' : '',
    buy: () => { UI.closeMenu(); startRide(t, cur, i); return false; },
  })), t.elev);
}
function startRide(t, from, to) {
  const dur = clamp(1.4 + Math.abs(t.floors[to].y - t.floors[from].y) / 40, 1.8, 6.5);
  rideS = { t, from, to, T: 0, dur };
  ov.style.opacity = 1; ov.style.pointerEvents = 'auto';
  SFX.tone(988, 0.12, 0.2, 'sine');
}
function updateRide(dt) {
  if (!rideS) return;
  const { t, from, to } = rideS, p = P();
  rideS.T += dt;
  const k = clamp(rideS.T / rideS.dur, 0, 1), e = k * k * (3 - 2 * k);
  const a = t.floors[from].y, b = t.floors[to].y, y = lerp(a, b, e);
  // the indicator counts real floors (4 m each)
  const n = Math.round(y / 4);
  ov.innerHTML = `<div style="font:700 15px system-ui;letter-spacing:3px;opacity:.7">${t.name.toUpperCase()}</div><div style="font:800 76px system-ui;margin:10px 0">${b > a ? '▲' : '▼'} ${n === 0 ? 'L' : n}</div><div style="font:600 14px system-ui;opacity:.75">${t.floors[to].name}</div>`;
  p.pos.set(t.elev[0], a, t.elev[1] + 0.8); p.vy = 0; p.vx = p.vz = 0;
  if (k >= 1) {
    p.pos.set(t.elev[0], b + 0.05, t.elev[1] + 1.2); p.heading = 0;
    ov.style.opacity = 0; ov.style.pointerEvents = 'none';
    SFX.tone(1318, 0.18, 0.25, 'sine'); setTimeout(() => SFX.tone(1046, 0.25, 0.22, 'sine'), 160);
    UI.notify(`<b>${t.floors[to].name}</b>${t.floors[to].kind === 'roof' ? ' — mind the edge.' : ''}`, 2500);
    rideS = null;
  }
}
// people who work and live upstairs; now and then one of them takes the elevator
const towerPeople = [];
function spawnTowerPeople(t) {
  if (t.spawned) return; t.spawned = true;
  for (const fl of G.solTowerProps.filter((q) => q.tower === t.key)) {
    for (const [x, z, kind] of fl.spots) {
      if (Math.random() < 0.15) continue;
      const p = npc(x, z, t.key === 'hotel' && kind === 'desk' ? 'crew' : 'office', fl.y);
      p.tower = t; p.floor = fl.floor; p.spot = [x, z, kind]; p.nextMove = G.time + rand(20, 90);
      p.task = towerTask; p.mode = 'stay';
      towerPeople.push(p);
    }
  }
}
function towerTask(p, dt) {
  const t = p.tower;
  if (p.mode === 'stay') {
    const [x, z, kind] = p.spot;
    if (Math.hypot(x - p.pos.x, z - p.pos.z) > 0.6) { p.goTo(x, z, 1.2, dt, 6); p.pose = null; return; }
    p.pose = kind === 'sit' || kind === 'desk' ? (kind === 'desk' && t.key !== 'hotel' ? 'sit' : kind === 'sit' ? 'sit' : null) : kind === 'view' ? 'photo' : null;
    if (kind === 'view') p.face(x + (x - t.cx), z + (z - t.cz), dt, 2);
    if (G.time > p.nextMove) { p.mode = 'toElev'; p.pose = null; setPath(p, [[t.elev[0], t.elev[1] + 1.5], [t.elev[0], t.elev[1] + 0.3]]); }
  } else if (p.mode === 'toElev') {
    if (follow(p, dt)) {
      p.mode = 'riding'; p.root.visible = false; p.rideT = rand(3, 6);
      const opts = t.floors.map((_, i) => i).filter((i) => i !== p.floor && G.solTowerProps.some((q) => q.tower === t.key && q.floor === i));
      p.floor = pick(opts.length ? opts : [0]);
    }
  } else if (p.mode === 'riding') {
    p.rideT -= dt;
    p.pos.set(t.elev[0], -50, t.elev[1]);
    if (p.rideT < 0) {
      const fl = G.solTowerProps.find((q) => q.tower === t.key && q.floor === p.floor);
      p.pos.set(t.elev[0], fl.y, t.elev[1] + 0.6); p.root.visible = true;
      p.spot = pick(fl.spots); p.mode = 'stay'; p.nextMove = G.time + rand(40, 140);
      if (near(t.cx, t.cz, 60) && Math.abs(P().pos.y - fl.y) < 3) { SFX.tone(1318, 0.15, 0.15, 'sine'); }
    }
  }
}
function initTowers() {
  ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;background:radial-gradient(circle at 50% 45%,#2a2f36,#0b0d10);color:#ffd88a;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:40;opacity:0;pointer-events:none;transition:opacity .35s;text-align:center';
  document.body.appendChild(ov);
  for (const t of TOWERS) {
    G.kiosks.push({ x: t.elev[0], z: t.elev[1] + 1.1, r: 2.4, label: 'Call the elevator', open: () => elevatorMenu(t) });
    G.blips.push({ x: t.cx, z: t.cz, c: '#7fb2ff', r: 3 });
  }
  const hotel = TOWERS.find((t) => t.key === 'hotel'), sky = TOWERS.find((t) => t.key === 'sky');
  const roofY = (t) => t.floors[t.floors.length - 1].y;
  // hotel reception: book a room (sleep till morning, full health)
  G.kiosks.push({ x: hotel.cx, z: hotel.minZ + 2.8, r: 2.6, label: 'Hotel Meridian reception', when: () => P().pos.y < 3, open: () => menu('HOTEL MERIDIAN SOLANA', 'RECEPTION', [
    { name: 'Book a room for the night (sleep, heal, wake at 08:00)', price: 280, kind: 'custom', buy: () => { UI.closeMenu(); P().health = P().maxHealth || 100; setClock(8); UI.notify('🛏️ You sleep like a baby. Breakfast is on the 6th floor.', 5000); return true; } },
    { name: 'Late check-out spa day (+armor)', price: 450, kind: 'custom', buy: () => { P().armor = Math.max(P().armor || 0, 60); UI.notify('Massage, sauna, cucumber water. You feel bulletproof (sort of).'); return true; } },
    { name: 'Ask about the rooftop bar', price: 0, kind: 'custom', buy: () => { UI.notify('Receptionist: "Elevator behind me, all the way up. Sunset happy hour 18–20."', 5000); return false; } },
  ], [hotel.cx, hotel.minZ + 7]) });
  // rooftop bar + restaurants
  for (const t of TOWERS) for (const f of t.floors) if (f.kind === 'restaurant' || (t.key === 'hotel' && f.kind === 'roof')) {
    G.kiosks.push({ x: t.minX + 4.4, z: t.cz, r: 3, label: `Order at ${f.name.replace(/.*— /, '')}`, when: () => Math.abs(P().pos.y - f.y) < 2, open: () => menu(f.name.toUpperCase(), t.name, [
      { name: 'Espresso (+15 HP)', price: 6, kind: 'heal', value: 15 }, { name: 'Chef\'s tasting menu (+80 HP)', price: 120, kind: 'heal', value: 80 },
      { name: 'Signature cocktail "Columna del Sol"', price: 22, kind: 'heal', value: 10 },
    ], [t.minX + 4.4, t.cz]) });
  }
  // observation deck: telescopes + a BASE jump for the brave
  G.kiosks.push({ x: sky.minX + 3, z: sky.cz + 8, r: 2.6, label: 'Coin telescope', when: () => P().pos.y > roofY(sky) - 2, open: () => menu('OBSERVATION DECK', `${roofY(sky)} m above Gran Solana`, [
    { name: 'Look at the Columna del Sol', price: 1, kind: 'custom', buy: () => { UI.notify('Through the lens: the golden sun ring of the Columna del Sol, 132 m up, glinting over Monument Plaza.', 6000); return true; } },
    { name: 'Look at the Motor Circuit', price: 1, kind: 'custom', buy: () => { UI.notify(`The Solana Motor Circuit — ${race.state === 'racing' ? 'a race is on right now! Cars screaming down the main straight.' : 'quiet. Next event at ' + nextRaceText() + '.'}`, 6000); return true; } },
    { name: 'Look at the cruise terminal', price: 1, kind: 'custom', buy: () => { UI.notify(`The cruise ship is ${ship.state === 'sailing' ? 'out at sea' : 'alongside the terminal'}.`, 5000); return true; } },
    { name: 'BASE jump (parachute)', price: 0, note: 'nobody is watching', kind: 'custom', buy: () => { UI.closeMenu(); const p = P(); p.pos.set(sky.maxX + 2, roofY(sky) + 0.5, sky.cz); p.vx = 4; p.vy = 2; setTimeout(() => p.openChute('chute'), 1600); UI.notify('You climb the rail and jump...', 3000); return false; } },
  ], [sky.minX + 3, sky.cz + 8]) });
}

// =====================================================================================================
// 2. Monument Plaza visitors (+ souvenir kiosks, café)
// =====================================================================================================
const MON = { x: MONUMENT.x, z: MONUMENT.z };
const plazaPts = [];
for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, r = k % 2 ? 40 : 62; plazaPts.push([MON.x + Math.sin(a) * r, MON.z + Math.cos(a) * r]); }
const visitors = [];
function spawnVisitor(fromStreet) {
  let x, z;
  if (fromStreet) { const sides = [[MON.x - 115, MON.z + rand(-120, 120)], [MON.x + 115, MON.z + rand(-120, 120)], [MON.x + rand(-90, 90), 840], [MON.x + rand(-90, 90), 1140]]; [x, z] = pick(sides); }
  else[x, z] = pick(plazaPts);
  const p = npc(x, z, 'tourist');
  p.task = visitorTask; p.mode = 'arrive'; p.left = randi(3, 6);
  setPath(p, [pick(plazaPts)]);
  visitors.push(p);
  return p;
}
function visitorTask(p, dt) {
  switch (p.mode) {
    case 'arrive': case 'walk':
      if (follow(p, dt)) {
        p.left--;
        const r = Math.random();
        if (p.left <= 0) { p.mode = 'leave'; setPath(p, [[MON.x + pick([-112, 112]), MON.z + rand(-100, 100)]]); }
        else if (r < 0.4) { p.mode = 'photo'; p.timer = rand(3, 6); p.pose = 'photo'; if (Math.random() < 0.5) p.say(pick(['📸', 'Say cheese!', 'One more!', 'Wow, look how tall it is!', '📸 #ColumnaDelSol'])); }
        else if (r < 0.6) {
          const friend = visitors.find((q) => q !== p && !q.removed && q.mode === 'walk' && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 40);
          if (friend) { p.mode = 'meet'; p.friend = friend; friend.mode = 'meet'; friend.friend = p; p.timer = friend.timer = rand(8, 14); if (Math.random() < 0.5) p.say(pick(['Hey! Over here!', 'There you are!', 'Fancy meeting you here!'])); }
          else { p.mode = 'walk'; setPath(p, [pick(plazaPts)]); }
        } else if (r < 0.78) { p.mode = 'shop'; const k = pick(SOL_SPOTS.monumentShops); setPath(p, [[k[0], k[1] + (k[1] < MON.z ? 3.2 : -3.2)]]); }
        else { p.mode = 'walk'; setPath(p, [pick(plazaPts)]); }
      }
      break;
    case 'photo':
      p.face(MON.x, MON.z, dt, 4); p.timer -= dt;
      if (p.timer < 0) { p.pose = null; p.mode = 'walk'; setPath(p, [pick(plazaPts)]); }
      break;
    case 'meet': {
      const f = p.friend;
      if (!f || f.removed || f.dead) { p.mode = 'walk'; setPath(p, [pick(plazaPts)]); break; }
      const d = Math.hypot(f.pos.x - p.pos.x, f.pos.z - p.pos.z);
      if (d > 1.6) p.goTo(f.pos.x, f.pos.z, 1.3, dt); else { p.face(f.pos.x, f.pos.z, dt); p.pose = 'talk'; }
      p.timer -= dt;
      if (p.timer < 0) { p.pose = null; p.mode = 'walk'; p.friend = null; setPath(p, [pick(plazaPts)]); }
      break;
    }
    case 'shop':
      if (follow(p, dt)) { p.mode = 'browse'; p.timer = rand(4, 9); }
      break;
    case 'browse':
      p.timer -= dt;
      if (p.timer < 0) { if (Math.random() < 0.4) p.say(pick(['I\'ll take the snow globe!', 'Two coffees please.', 'How much for the postcard?'])); p.mode = 'walk'; setPath(p, [pick(plazaPts)]); }
      break;
    case 'leave':
      if (follow(p, dt)) { const i = visitors.indexOf(p); if (i >= 0) visitors.splice(i, 1); leaveToStreet(p); }
      break;
  }
}
function initMonument() {
  const [a, b, c, d] = SOL_SPOTS.monumentShops;
  const souv = (k) => G.kiosks.push({ x: k[0], z: k[1] + (k[1] < MON.z ? 3 : -3), r: 2.6, label: 'Souvenir kiosk', open: () => menu('COLUMNA DEL SOL', 'SOUVENIRS', [
    { name: 'Snow globe with a tiny Columna', price: 15, kind: 'custom', buy: () => { (G.souvenirs || (G.souvenirs = [])).push('snow globe'); UI.notify('🎁 Snow globe added to your souvenirs.'); return true; } },
    { name: '"I climbed the Columna" T-shirt', price: 25, kind: 'custom', buy: () => { (G.souvenirs || (G.souvenirs = [])).push('t-shirt'); UI.notify('👕 Nice shirt. You didn\'t climb it, though.'); return true; } },
    { name: 'Golden model monument', price: 60, kind: 'custom', buy: () => { (G.souvenirs || (G.souvenirs = [])).push('model'); UI.notify('🗽 A golden replica, 30 cm tall.'); return true; } },
    { name: 'Postcard set', price: 5, kind: 'custom', buy: () => { (G.souvenirs || (G.souvenirs = [])).push('postcards'); return true; } },
  ], k) });
  souv(a); souv(d);
  const cafe = (k) => G.kiosks.push({ x: k[0], z: k[1] + (k[1] < MON.z ? 3 : -3), r: 2.6, label: 'Plaza café', open: () => menu('CAFÉ DE LA PLAZA', 'COFFEE • CHURROS • ICE CREAM', [
    { name: 'Café con leche (+15 HP)', price: 4, kind: 'heal', value: 15 }, { name: 'Churros (+25 HP)', price: 6, kind: 'heal', value: 25 }, { name: 'Ice cream (+10 HP)', price: 3, kind: 'heal', value: 10 },
  ], k) });
  cafe(b); cafe(c);
  G.blips.push({ x: MON.x, z: MON.z, c: '#e0b040', r: 5 });
}
function updateMonument(dt) {
  if (!near(MON.x, MON.z, 380)) return;
  const live = visitors.filter((v) => !v.removed && !v.dead).length;
  if (live < 26 && Math.random() < dt * (live < 10 ? 4 : 0.5)) spawnVisitor(live >= 10);
}

// =====================================================================================================
// 3. Solana Motor Circuit
// =====================================================================================================
const RACE_HOURS = [10, 13, 16, 19];
const race = { state: 'idle', cars: [], laps: 3, t: 0, player: null, results: [], spectators: null };
function nextRaceHour() { const h = gameClock().h; return RACE_HOURS.find((x) => x > h) ?? RACE_HOURS[0]; }
function nextRaceText() { return `${String(nextRaceHour()).padStart(2, '0')}:00`; }
const TP = TRACK.pts, TN = TP.length;
let START_IDX = 0;
function trackIdx(x, z, hint) {
  let best = hint ?? 0, bd = Infinity;
  const from = hint === undefined ? 0 : hint - 12, to = hint === undefined ? TN : hint + 30;
  for (let k = from; k < to; k++) { const i = ((k % TN) + TN) % TN, d = (TP[i][0] - x) ** 2 + (TP[i][1] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
const RACERS = [['Rafa "Turbo" Medina', 0xd62828], ['Kenji Arata', 0xf2f2f2], ['Lucía Ferro', 0x1d3557], ['Mo Haddad', 0x2a9d8f], ['Petra Novák', 0xf4a261], ['Diego Salas', 0x111214], ['Ama Owusu', 0x7b2cbf]];
function startRace(withPlayer) {
  if (race.state !== 'idle') return;
  race.state = 'grid'; race.t = 6; race.results = []; race.cars = [];
  const grid = SOL_SPOTS.grid;
  const n = withPlayer ? 6 : 7;
  for (let i = 0; i < n; i++) {
    const s = grid[i + (withPlayer ? 1 : 0)];
    const v = new Vehicle(s[0], s[1], s[2], { model: pick(G.supercarKeys && G.supercarKeys.length ? G.supercarKeys : ['super', 'sports', 'muscle']), color: RACERS[i][1] });
    v.pos.y = groundY(s[0], s[1], 5);
    const d = new Person('ped', s[0], s[1]); d.name = RACERS[i][0]; d.enterVehicle(v, 0);
    v.ai = 'race'; v.keep = true; v.noFreeze = true; v.raceName = RACERS[i][0];
    v.skill = rand(0.86, 0.98);
    race.cars.push({ v, name: RACERS[i][0], idx: trackIdx(s[0], s[1]), lap: 0, prog: 0, done: false, side: i % 2 ? 1 : -1 });
  }
  if (withPlayer) {
    const s = grid[0], p = P();
    let v = p.vehicle;
    if (!v || v.isBoat || v.isAircraft) {
      if (p.vehicle) p.exitVehicle();
      v = new Vehicle(s[0], s[1], s[2], { model: pick(G.supercarKeys && G.supercarKeys.length ? G.supercarKeys : ['super']), color: 0xffc300 });
      v.owned = true; v.keep = true;
      p.enterVehicle(v, 0);
    }
    v.pos.set(s[0], groundY(s[0], s[1], 5), s[1]); v.heading = s[2]; v.vx = v.vz = 0; v.omega = 0;
    race.player = { v, name: 'You', idx: trackIdx(s[0], s[1]), lap: 0, prog: 0, done: false, isPlayer: true };
    race.cars.push(race.player);
    UI.notify('🏁 You\'re on pole! Wait for the lights... 3 laps.', 4000);
  } else race.player = null;
  if (near(760, 1100, 600)) UI.notify(`🏁 <b>Solana Grand Prix</b> is about to start at the Motor Circuit!`, 5000);
}
function raceAI(c, dt) {
  const v = c.v, I = v.input;
  const sp = v.speed();
  c.idx = trackIdx(v.pos.x, v.pos.z, c.idx);
  // look ahead along the racing line, but never so far that the straight line to the target cuts the inside of a bend
  let LA = 5 + Math.floor(sp * 0.32);
  while (LA > 2) {
    const [qx, qz] = TP[(c.idx + LA) % TN], cx = qx - v.pos.x, cz = qz - v.pos.z, cl = Math.hypot(cx, cz) || 1;
    let dev = 0;
    for (let k = 1; k < LA; k++) { const [mx, mz] = TP[(c.idx + k) % TN]; dev = Math.max(dev, Math.abs(((mx - v.pos.x) * cz - (mz - v.pos.z) * cx) / cl)); }
    if (dev < 3.5) break;
    LA--;
  }
  const [tx, tz] = TP[(c.idx + LA) % TN];
  // how hard is the road ahead bending?
  let bend = 0;
  for (let k = 4; k <= 36; k += 4) {
    const a = TP[(c.idx + k - 4) % TN], b = TP[(c.idx + k) % TN], c2 = TP[(c.idx + k + 4) % TN];
    const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]), h2 = Math.atan2(c2[0] - b[0], c2[1] - b[1]);
    bend = Math.max(bend, Math.abs(wrapAngle(h2 - h1)) * (1 - k / 60));
  }
  const top = (v.spec.top || 60) * v.skill;
  let target = clamp(lerp(top, 13, clamp(bend / 0.32, 0, 1)), 13, top);
  if (race.state !== 'racing' || c.done) target = c.done ? 8 : 0;
  // slipstream / avoid the car in front: aim a bit to the side
  let ox = 0;
  const obs = v.obstacleAhead(6 + sp * 0.5);
  if (obs && race.state === 'racing') { ox = c.side * 3.5; target = Math.min(target, (typeof obs.speed === 'function' ? obs.speed() : 0) + 2); }
  let gx = tx, gz = tz;
  if (ox) { const h = Math.atan2(tx - v.pos.x, tz - v.pos.z); gx += Math.cos(h) * ox; gz -= Math.sin(h) * ox; }
  I.steer = v.steerTo(gx, gz);
  I.handbrake = 0; I.nitro = 0;
  if (v.stuck(dt, I.throttle > 0 && race.state === 'racing')) return;
  v.speedControl(target);
}
function updateRace(dt) {
  if (race.state === 'idle') {
    const c = gameClock();
    if (RACE_HOURS.includes(c.h) && c.m < 2 && G.time - (race.lastStart || -999) > 100) { race.lastStart = G.time; startRace(false); }
    return;
  }
  const watching = near(760, 1120, 700);
  if (race.state === 'grid') {
    race.t -= dt;
    for (const c of race.cars) if (!c.isPlayer) raceAI(c, dt);
    if (race.player && race.player.v.speed() > 3 && race.t > 0.3) { race.player.v.vx *= 0.5; race.player.v.vz *= 0.5; }
    if (watching && race.t < 3 && Math.ceil(race.t) !== race.lastBeep) { race.lastBeep = Math.ceil(race.t); if (race.player) UI.big(String(race.lastBeep), '#ffcc00'); SFX.tone(660, 0.18, 0.25, 'square'); }
    if (race.t <= 0) { race.state = 'racing'; race.t = 0; if (race.player) UI.big('GO!', '#00ff66'); if (watching) SFX.tone(1320, 0.4, 0.3, 'square'); setTimeout(() => UI.hideBig(), 900); }
    return;
  }
  if (race.state === 'racing') {
    race.t += dt;
    if (!watching && !race.player) {   // nobody's watching: the event plays out off-screen
      if (race.t > 150) finishRaceOffscreen();
      return;
    }
    for (const c of race.cars) {
      if (!c.isPlayer) raceAI(c, dt);
      else c.idx = trackIdx(c.v.pos.x, c.v.pos.z, c.idx);
      // lap counting across the start line (idx wraps near the line)
      const prevProg = c.prog;
      let p = TRACK.cum[c.idx] + c.lap * TRACK.len;
      if (p < prevProg - TRACK.len * 0.5) { c.lap++; p += TRACK.len; }
      if (p > prevProg + TRACK.len * 0.5) p -= TRACK.len;   // reversed over the line
      c.prog = p;
      // a car that has made no progress for a while (spun into the barrier, tangled with others) is put back on the line
      if (!c.isPlayer && !c.done) {
        if (c.prog > (c.best || 0) + 2) { c.best = c.prog; c.stallT = 0; }
        else if ((c.stallT = (c.stallT || 0) + dt) > 6) {
          const j = (c.idx + 3) % TN, [ax, az] = TP[j], [bx, bz] = TP[(j + 1) % TN];
          c.v.pos.set(ax, groundY(ax, az, 5) + 0.05, az); c.v.heading = Math.atan2(bx - ax, bz - az); c.v.vx = c.v.vz = 0; c.v.reverseT = 0; c.v.stuckT = 0;
          c.stallT = 0; c.idx = j;
        }
      }
      if (!c.done && c.prog >= TRACK.len * race.laps + TRACK.cum[START_IDX]) {
        c.done = true; race.results.push(c);
        if (c.isPlayer) playerFinished(race.results.length);
        else if (watching && race.results.length === 1) UI.notify(`🏁 ${c.name} wins the Solana Grand Prix!`, 4000);
      }
      if (c.isPlayer && (c.v.dead || P().vehicle !== c.v)) { c.done = true; c.dnf = true; UI.notify('You left the race. DNF.'); race.player = null; }
    }
    if (race.player && !race.player.done) {
      const order = [...race.cars].sort((a, b) => b.prog - a.prog);
      const pos = order.indexOf(race.player) + 1;
      raceHud(`🏁 Lap ${Math.min(race.laps, race.player.lap + 1)}/${race.laps} — P${pos}/${race.cars.length}`);
    }
    if (race.cars.every((c) => c.done || c.v.dead) || race.t > 420) endRace();
  }
}
function playerFinished(pos) {
  const prize = [6000, 3000, 1500][pos - 1] || 0;
  if (prize) { G.money += prize; SFX.cash(); }
  UI.big(pos === 1 ? 'WINNER!' : `P${pos}`, pos === 1 ? '#ffd700' : '#ffffff');
  setTimeout(() => UI.hideBig(), 2500);
  UI.notify(`🏁 You finished <b>P${pos}</b>${prize ? ` — prize ${money(prize)}` : ''}.`, 6000);
  raceHud('');
}
function finishRaceOffscreen() {
  const order = race.cars.map((c) => ({ c, r: Math.random() * c.v.skill })).sort((a, b) => b.r - a.r);
  race.results = order.map((o) => o.c);
  race.lastWinner = race.results[0].name;
  endRace();
}
function endRace() {
  race.lastWinner = race.results[0] ? race.results[0].name : race.lastWinner;
  // NPC cars drive into the pit garages and park there
  race.cars.forEach((c, i) => {
    if (c.isPlayer) return;
    const g = SOL_SPOTS.pitGarages[i % SOL_SPOTS.pitGarages.length];
    c.v.noFreeze = false; c.v.pos.set(g[0], groundY(g[0], g[1], 5), g[1] + 9); c.v.heading = g[2] + Math.PI / 2; c.v.vx = c.v.vz = 0; c.v.ai = null; c.v.parked = true;
    c.v.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1, nitro: 0 };
  });
  race.state = 'idle'; race.cars = []; race.player = null; raceHud('');
}
// spectators: instanced figures in the grandstands that jump up during a race
let specMesh = null; const specData = [];
function initSpectators() {
  const geo = new THREE.CapsuleGeometry(0.28, 0.75, 2, 6); geo.translate(0, 0.65, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  for (const st of G.solStands || []) {
    for (let r = 0; r < 8; r += 2) for (let x = st.x0 + 1; x < st.x1 - 1; x += 1.4) {
      if (Math.random() < 0.3) continue;
      const z = st.zFront + st.dir * (r * 1.6 + 1.2), y = 0.6 + r * 0.85;
      specData.push({ x, y, z, ph: Math.random() * 6, rot: st.dir < 0 ? 0 : Math.PI });
    }
  }
  specMesh = new THREE.InstancedMesh(geo, mat, specData.length);
  const c = new THREE.Color();
  specData.forEach((s, i) => { c.setHSL(Math.random(), 0.6, 0.5); specMesh.setColorAt(i, c); });
  setSpectators(0);
  specMesh.castShadow = true; G.scene.add(specMesh);
}
const _m = new THREE.Matrix4();
function setSpectators(t) {
  const excited = race.state === 'racing' || race.state === 'grid';
  specData.forEach((s, i) => {
    const j = excited ? Math.max(0, Math.sin(t * 7 + s.ph)) * 0.35 : 0;
    _m.makeTranslation(s.x, s.y + j, s.z); specMesh.setMatrixAt(i, _m);
  });
  specMesh.instanceMatrix.needsUpdate = true;
}
let specT = 0;
let hud = null;
function raceHud(t) { if (!hud) { hud = document.createElement('div'); hud.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,.6);color:#fff;font:800 20px system-ui;padding:6px 16px;border-radius:8px;z-index:20;pointer-events:none'; document.body.appendChild(hud); } hud.textContent = t; hud.style.display = t ? 'block' : 'none'; }
function initRaceKiosk() {
  START_IDX = trackIdx(740, 1040);
  const [kx, kz] = SOL_SPOTS.raceControl;
  G.kiosks.push({ x: kx, z: kz, r: 3, label: 'Race Control', open: () => menu('SOLANA MOTOR CIRCUIT', `RACE CONTROL — events at ${RACE_HOURS.map((h) => h + ':00').join(', ')}`, [
    { name: race.state === 'idle' ? 'Enter a race now (3 laps vs 6 drivers)' : 'A race is in progress', price: 500, disabled: race.state !== 'idle', note: 'prizes $6,000 / $3,000 / $1,500 • bring your own car or take a loaner', kind: 'custom', buy: () => { UI.closeMenu(); startRace(true); return true; } },
    { name: `Next scheduled event: ${nextRaceText()}`, price: 0, kind: 'custom', note: race.lastWinner ? `last winner: ${race.lastWinner}` : '', buy: () => false },
    { name: 'Pit-lane hot lap tips', price: 0, kind: 'custom', buy: () => { UI.notify('Brake early for the hairpin after the back straight, the long left onto the main straight is flat out.', 6000); return false; } },
  ], [kx, kz]) });
  G.blips.push({ x: 760, z: 1150, c: '#ff4040', r: 4 });
  initSpectators();
}

// =====================================================================================================
// 4. Gran Playa: beachgoers, lifeguards, shops; Playa Marina NPC boats
// =====================================================================================================
const beachFolk = [];
const sandPt = () => { for (let k = 0; k < 20; k++) { const x = rand(470, 950), z = rand(1368, 1418); if (groundY(x, z) > -0.1 && !isWater(x, z)) return [x, z]; } return [600, 1380]; };
const waterPt = () => [rand(480, 940), rand(1446, 1470)];
function beachTask(p, dt) {
  switch (p.mode) {
    case 'sun': p.pose = 'lie'; p.timer -= dt; if (p.timer < 0) { p.pose = null; p.mode = Math.random() < 0.5 ? 'swim' : 'stroll'; setPath(p, [p.mode === 'swim' ? waterPt() : sandPt()]); p.timer = rand(25, 60); } break;
    case 'stroll': if (follow(p, dt, 1.1)) { p.mode = Math.random() < 0.6 ? 'sun' : 'play'; p.timer = rand(20, 70); } break;
    case 'play': { p.pose = 'cheer'; p.timer -= dt; if (p.timer < 0) { p.pose = null; p.mode = 'stroll'; setPath(p, [sandPt()]); } break; }
    case 'swim':
      if (p.swimming) { p.timer -= dt; if (p.pathI >= p.path.length || p.timer < 0) { if (p.timer < 0) { p.mode = 'back'; setPath(p, [sandPt()]); } else setPath(p, [waterPt()]); } }
      p.swimOK = true; follow(p, dt, p.swimming ? 0.9 : 1.2);
      break;
    case 'back': p.swimOK = true; if (follow(p, dt, 1.0)) { p.swimOK = false; p.mode = 'sun'; p.timer = rand(30, 80); } break;
  }
}
const lifeguards = [];
function initBeach() {
  for (const k of SOL_SPOTS.beachKiosks) {
    const items = k.kind === 'food' ? [{ name: 'Fish tacos (+40 HP)', price: 12, kind: 'heal', value: 40 }, { name: 'Paella for one (+70 HP)', price: 24, kind: 'heal', value: 70 }, { name: 'Mango smoothie (+15 HP)', price: 6, kind: 'heal', value: 15 }]
      : k.kind === 'bar' ? [{ name: 'Coco Loco (+15 HP)', price: 9, kind: 'heal', value: 15 }, { name: 'Ice-cold lemonade (+10 HP)', price: 4, kind: 'heal', value: 10 }]
        : k.kind === 'guard' ? [{ name: 'First aid (full health)', price: 0, kind: 'custom', buy: () => { P().health = P().maxHealth || 100; UI.notify('The lifeguard patches you up. "Stay between the flags!"'); return true; } }, { name: 'Swim conditions', price: 0, kind: 'custom', buy: () => { UI.notify(`Lifeguard: "${G.weather && G.weather.state === 'storm' ? 'Red flag. Nobody swims today.' : 'Green flag! Water\'s 27°C. Stay inside the buoys."'}`, 5000); return false; } }]
          : k.kind === 'rent' ? null
            : [{ name: 'Sunscreen SPF 50', price: 12, kind: 'custom', buy: () => { UI.notify('🧴 Slathered. You won\'t burn today.'); return true; } }, { name: 'Beach towel', price: 18, kind: 'custom', buy: () => { (G.souvenirs || (G.souvenirs = [])).push('towel'); return true; } }, { name: 'Sunglasses', price: 35, kind: 'custom', buy: () => { P().look.glasses = 'shades'; import('./assets.js').then((m) => m.recolor && m.recolor(P(), P().look)); UI.notify('😎 Looking sharp.'); return true; } }];
    if (items) G.kiosks.push({ x: k.x, z: k.z, r: 2.8, label: k.name, open: () => menu(k.name.toUpperCase(), 'GRAN PLAYA', items, [k.x, k.z]) });
  }
  G.blips.push({ x: 700, z: 1395, c: '#f2d16b', r: 4 });
}
function updateBeach(dt) {
  if (!near(700, 1400, 420)) return;
  if (!lifeguards.length) for (const [x, z] of SOL_SPOTS.lifeguards) { const p = npc(x, z, 'lifeguard'); p.task = (q, d) => { q.face(q.pos.x, 1500, d, 2); }; p.name = 'Lifeguard ' + p.name.split(' ')[0]; lifeguards.push(p); }
  const live = beachFolk.filter((v) => !v.removed && !v.dead).length;
  if (live < 34 && Math.random() < dt * 5) {
    const [x, z] = sandPt(); const p = npc(x, z, 'swim'); p.task = beachTask; p.mode = pick(['sun', 'sun', 'stroll', 'swim']); p.timer = rand(20, 80); setPath(p, [p.mode === 'swim' ? waterPt() : sandPt()]); beachFolk.push(p);
  }
  // lifeguards keep an eye on the player
  const pl = P();
  if (pl.swimming && pl.pos.z > 1495 && pl.pos.x > 460 && pl.pos.x < 960 && G.time - (G.lgWarn || 0) > 25) {
    G.lgWarn = G.time;
    const lg = lifeguards.filter((q) => !q.dead).sort((a, b) => Math.hypot(a.pos.x - pl.pos.x, a.pos.z - pl.pos.z) - Math.hypot(b.pos.x - pl.pos.x, b.pos.z - pl.pos.z))[0];
    if (lg) { lg.say(pick(['🎺 *whistle* Swim back inside the buoys!', 'Hey! Too far out! Come back in!', '*whistle* Currents are strong out there!'])); SFX.tone(2400, 0.5, 0.25, 'sine'); }
  }
}
// NPC boaters: speedboats and yachts doing laps off the south coast and back to the marina
const boaters = [];
const BOAT_LOOP = [[380, 1530], [560, 1560], [820, 1580], [980, 1520], [1080, 1400], [900, 1640], [600, 1660], [330, 1600]];
function updateBoaters(dt) {
  if (!near(600, 1500, 650)) return;
  if (!G.Boat) return;
  if (boaters.length < 5 && Math.random() < dt * 0.3) {
    const s = pick(BOAT_LOOP), b = new G.Boat(pick(['speedboat', 'speedboat', 'jetski', 'yacht']), s[0], s[1], rand(0, 6));
    const d = new Person('ped', s[0], s[1]); d.enterVehicle(b, 0);
    b.npcWp = randi(0, BOAT_LOOP.length - 1); boaters.push(b);
  }
  for (const b of boaters) {
    if (b.dead || b.driver === G.player || !b.driver || b.driver.dead) continue;
    const [tx, tz] = BOAT_LOOP[b.npcWp];
    if (Math.hypot(tx - b.pos.x, tz - b.pos.z) < 25) b.npcWp = (b.npcWp + 1) % BOAT_LOOP.length;
    const [lx, lz] = toLocal(b.pos.x, b.pos.z, b.heading, tx, tz);
    b.input.steer = clamp(-Math.atan2(lx, lz) * 1.5, -1, 1); b.input.throttle = 0.55; b.input.brake = 0;
  }
}

// =====================================================================================================
// 5. Cruise terminal + ship
// =====================================================================================================
const BERTH = SOL_SPOTS.shipBerth;          // [x, z]; ship lies along z, bow toward +z
const DECK = 6.0;                            // walkable main deck (world y)
const HULL = { x: 11.5, z0: -70, z1: 72 }, SUPER = { x: 8, z0: -38, z1: 50 };
const ROUTE = [[BERTH[0], BERTH[1]], [1012, 900], [1100, 1150], [1300, 1300], [1450, 1050], [1400, 750], [1250, 560], [1012, 560], [1012, 700], [BERTH[0], BERTH[1]]];
const DEPART_HOURS = [7, 15, 23];
const ship = { state: 'boarding', s: 0, x: BERTH[0], z: BERTH[1], h: 0, path: [], len: 0, group: null, aboard: new Set(), disembarkT: 0 };
{
  // densify the route with Catmull-Rom so the ship can follow it smoothly
  const C = ROUTE, out = [];
  for (let i = 0; i < C.length - 1; i++) {
    const p0 = C[Math.max(0, i - 1)], p1 = C[i], p2 = C[i + 1], p3 = C[Math.min(C.length - 1, i + 2)];
    const n = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 8));
    for (let s = 0; s < n; s++) {
      const t = s / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(C[C.length - 1]);
  ship.path = out; ship.cum = [0];
  for (let i = 1; i < out.length; i++) ship.cum.push(ship.cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  ship.len = ship.cum[ship.cum.length - 1];
}
function pathAt(s) {
  const C = ship.cum; let i = 1;
  while (i < C.length - 1 && C[i] < s) i++;
  const a = ship.path[i - 1], b = ship.path[i], t = clamp((s - C[i - 1]) / ((C[i] - C[i - 1]) || 1), 0, 1);
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), Math.atan2(b[0] - a[0], b[1] - a[1])];
}
const shipLocal = (x, z) => toLocal(ship.x, ship.z, ship.h, x, z);   // [lx (left/+x at h=0), lz (fwd)]
const shipWorld = (lx, lz) => toWorld(ship.x, ship.z, ship.h, lx, lz);
const onHull = (lx, lz) => Math.abs(lx) < HULL.x && lz > HULL.z0 && lz < HULL.z1;
const docked = () => ship.state === 'boarding' || ship.state === 'disembark';
const GANG = { x0: 986, x1: 1001, z0: BERTH[1] - 4.5, z1: BERTH[1] + 4.5 };
function buildShip() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.5 });
  const navy = new THREE.MeshStandardMaterial({ color: 0x14284a, roughness: 0.6 });
  const red = new THREE.MeshStandardMaterial({ color: 0xa3161e, roughness: 0.6 });
  const teak = new THREE.MeshStandardMaterial({ color: 0xb08356, roughness: 0.8 });
  const win = new THREE.MeshStandardMaterial({ color: 0x1b2a3a, roughness: 0.1, metalness: 0.6, emissive: 0xffe2a0, emissiveIntensity: 0.0 });
  const pool = new THREE.MeshStandardMaterial({ color: 0x35b6d8, roughness: 0.05, emissive: 0x0b4a5c, emissiveIntensity: 0.4 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xf28c28, roughness: 0.6 });
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  // hull: lower navy, upper white, a pointed bow
  box(24, 5, 140, navy, 0, -1.5, -1);
  box(24, 3.6, 140, white, 0, 2.8, -1);
  const bow = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 8.6, 3, 1, false, -Math.PI / 6, Math.PI / 3 * 2), white);
  bow.rotation.y = 0; bow.scale.set(1, 1, 1.4); bow.position.set(0, 0.3, 69); g.add(bow);
  box(23.6, 0.2, 140, teak, 0, DECK - WATER_Y - 0.1 - 0.0, -1);
  // superstructure: cabins with balconies + windows, bridge at the front, funnel
  const sx = SUPER.x * 2, sz = SUPER.z1 - SUPER.z0, scz = (SUPER.z0 + SUPER.z1) / 2;
  for (let k = 0; k < 5; k++) {
    const y = DECK - WATER_Y + 1.4 + k * 2.8;
    box(sx - k * 0.4, 2.8, sz - k * 2, white, 0, y, scz);
    box(sx - k * 0.4 + 0.06, 1.1, sz - k * 2 - 1, win, 0, y + 0.2, scz);
  }
  box(sx + 4, 3, 7, white, 0, DECK - WATER_Y + 15.5, SUPER.z1 - 6);
  box(sx + 4.1, 1.2, 0.2, win, 0, DECK - WATER_Y + 16, SUPER.z1 - 2.4);
  const fun = box(5, 8, 9, red, 0, DECK - WATER_Y + 19, -10); fun.scale.set(1, 1, 1);
  box(5.2, 1.2, 9.2, navy, 0, DECK - WATER_Y + 23.4, -10);
  // lido deck: pool + sun loungers at the stern
  box(9, 0.3, 14, pool, 0, DECK - WATER_Y + 0.05, -55);
  for (let k = 0; k < 8; k++) for (const s of [-1, 1]) box(0.8, 0.35, 2, white, s * 7.5, DECK - WATER_Y + 0.25, -64 + k * 2.6);
  // lifeboats along the sides + railings
  for (let k = 0; k < 7; k++) for (const s of [-1, 1]) box(1.6, 1.4, 7, orange, s * 9.4, DECK - WATER_Y + 4.6, -30 + k * 11);
  const rail = new THREE.MeshStandardMaterial({ color: 0xdcdcdc, roughness: 0.4, metalness: 0.6 });
  for (const s of [-1, 1]) box(0.12, 1.1, 140, rail, s * 11.8, DECK - WATER_Y + 0.55, -1);
  box(23.6, 1.1, 0.12, rail, 0, DECK - WATER_Y + 0.55, -71);
  g.userData.win = win;
  const nameTex = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d'); x.fillStyle = '#14284a'; x.fillRect(0, 0, 512, 96); x.fillStyle = '#fff'; x.font = 'bold 56px Georgia, serif'; x.textAlign = 'center'; x.fillText('SOLANA SERENADE', 256, 66); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 4.8), new THREE.MeshStandardMaterial({ map: nameTex })); m.position.set(s * 12.05, 0, 40); m.rotation.y = s * Math.PI / 2; g.add(m); }
  G.scene.add(g);
  ship.group = g;
  // gangway (only while docked)
  const gw = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.3, 3), new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.4, metalness: 0.7 }));
  gw.position.set((GANG.x0 + GANG.x1) / 2, (0.25 + DECK) / 2, BERTH[1]); gw.rotation.z = Math.atan2(DECK - 0.25, GANG.x1 - GANG.x0);
  G.scene.add(gw); ship.gangway = gw;
}
function placeShip() {
  ship.group.position.set(ship.x, WATER_Y + Math.sin(G.time * 0.6) * 0.05, ship.z);
  ship.group.rotation.y = ship.h;
  ship.gangway.visible = docked();
}
// passengers: arrive, check in on the quay, queue, board, roam the deck, sail, come back, disembark, leave
const pax = [];
const CHECKIN = [[958, 748], [958, 756], [958, 764]];
function spawnPassenger() {
  const p = npc(rand(858, 866), rand(745, 805), 'tourist');
  p.task = paxTask; p.mode = 'arrive';
  setPath(p, [[872, p.pos.z < 775 ? 718 : 832], [954, p.pos.z < 775 ? 718 : 832], pick(CHECKIN)]);
  if (Math.random() < 0.3) p.say(pick(['Our first cruise! 🛳️', 'I hope there\'s a buffet.', 'Did you pack the sunscreen?']));
  pax.push(p);
}
function paxTask(p, dt) {
  switch (p.mode) {
    case 'arrive': if (follow(p, dt)) { p.mode = 'checkin'; p.timer = rand(3, 7); p.face(965, p.pos.z, 1, 99); } break;
    case 'checkin': p.timer -= dt; if (p.timer < 0) { p.ticket = true; p.mode = 'queue'; setPath(p, [[980, BERTH[1] + rand(-3, 3)]]); } break;
    case 'queue':
      if (follow(p, dt) && ship.state === 'boarding' && ship.aboard.size < 48) { p.mode = 'gang'; setPath(p, [[GANG.x0, BERTH[1]], [GANG.x1 + 2, BERTH[1]]]); }
      break;
    case 'gang':
      if (follow(p, dt, 1.2)) { p.mode = 'aboard'; p.L = shipLocal(p.pos.x, p.pos.z); p.LT = null; ship.aboard.add(p); }
      break;
    case 'aboard': case 'leaveShip': {
      // walk in ship-local coordinates: the deck moves under them
      if (!p.LT || Math.hypot(p.LT[0] - p.L[0], p.LT[1] - p.L[1]) < 0.5) {
        if (p.mode === 'leaveShip') {
          if (p.LT && p.LT.exit) { ship.aboard.delete(p); p.mode = 'off'; const [wx, wz] = shipWorld(p.L[0], p.L[1]); p.pos.set(wx, DECK, wz); setPath(p, [[GANG.x0 - 1, BERTH[1]], [954, 832], [872, 832], [850, 832]]); break; }
          p.LT = [-HULL.x + 0.8, 0]; p.LT.exit = true;   // the gangway door (port side, midships)
        } else {
          p.pose = null;
          const r = Math.random();
          p.LT = r < 0.35 ? [rand(-6, 6), rand(-66, -45)] : r < 0.7 ? [pick([-1, 1]) * rand(8.6, 11), rand(-36, 48)] : [rand(-10, 10), rand(52, 68)];
          p.waitT = rand(4, 16);
        }
      }
      if (p.waitT > 0 && p.mode === 'aboard' && Math.hypot(p.LT[0] - p.L[0], p.LT[1] - p.L[1]) < 0.6) { p.waitT -= dt; p.pose = p.L[1] < -44 ? 'lie' : (Math.abs(p.L[0]) > 8.5 ? 'photo' : null); if (p.waitT <= 0) p.LT = null; break; }
      const dx = p.LT[0] - p.L[0], dz = p.LT[1] - p.L[1], d = Math.hypot(dx, dz), sp = Math.min(1.2, d / Math.max(dt, 1e-3));
      p.L[0] += dx / (d || 1) * sp * dt; p.L[1] += dz / (d || 1) * sp * dt;
      // keep out of the superstructure
      if (Math.abs(p.L[0]) < SUPER.x + 0.4 && p.L[1] > SUPER.z0 - 0.4 && p.L[1] < SUPER.z1 + 0.4) p.L[0] = Math.sign(p.L[0] || 1) * (SUPER.x + 0.45);
      p.Lh = Math.atan2(dx, dz); p.speed = sp;
      break;
    }
    case 'off': if (follow(p, dt)) { const i = pax.indexOf(p); if (i >= 0) pax.splice(i, 1); leaveToStreet(p); } break;
  }
}
function carryAboard() {
  for (const p of ship.aboard) {
    if (p.removed || p.dead) { ship.aboard.delete(p); continue; }
    const [wx, wz] = shipWorld(p.L[0], p.L[1]);
    p.pos.set(wx, DECK, wz); p.heading = ship.h + (p.Lh || 0);
    p.root.position.copy(p.pos);
  }
}
let cruiseTicket = false;
function nextDeparture() { const h = gameClock().h; return DEPART_HOURS.find((x) => x > h) ?? DEPART_HOURS[0]; }
function updateShip(dt) {
  const prev = { x: ship.x, z: ship.z, h: ship.h };
  const c = gameClock();
  if (ship.state === 'boarding') {
    if (DEPART_HOURS.includes(c.h) && c.m < 3 && G.time - (ship.lastDep || -999) > 60) {
      ship.lastDep = G.time; ship.state = 'sailing'; ship.s = 0; ship.v = 0;
      SFX.tone(98, 1.6, 0.35, 'sawtooth'); setTimeout(() => SFX.tone(98, 1.6, 0.35, 'sawtooth'), 1900);
      if (near(BERTH[0], BERTH[1], 600)) UI.notify('🛳️ <b>Solana Serenade</b> sounds its horn and casts off!', 5000);
      for (const p of pax) if (p.mode === 'queue' || p.mode === 'gang') { p.mode = 'off'; setPath(p, [[954, 832], [872, 832], [850, 832]]); p.say && Math.random() < 0.5 && p.say('We missed the boat!'); }
    }
  } else if (ship.state === 'sailing') {
    const remain = ship.len - ship.s;
    const target = remain < 140 ? Math.max(1.2, remain / 140 * 7) : 7.5;
    ship.v = lerp(ship.v || 0, target, Math.min(1, dt * (ship.s < 80 ? 0.15 : 0.4)));
    ship.s += ship.v * dt;
    if (ship.s >= ship.len) {
      ship.s = ship.len; ship.state = 'disembark'; ship.disembarkT = 40;
      if (near(BERTH[0], BERTH[1], 600)) UI.notify('🛳️ The <b>Solana Serenade</b> is back alongside. Passengers disembarking.', 5000);
      for (const p of ship.aboard) { p.mode = 'leaveShip'; p.LT = null; }
      if (cruiseTicket && P().onShip) { G.money += 0; UI.notify('Welcome back! Hope you enjoyed the cruise. 🌅', 4000); cruiseTicket = false; }
    }
    const [x, z, h] = pathAt(ship.s); ship.x = x; ship.z = z; ship.h = h;
  } else if (ship.state === 'disembark') {
    ship.disembarkT -= dt;
    if (ship.disembarkT < 0 && ship.aboard.size === 0) { ship.state = 'boarding'; ship.s = 0; [ship.x, ship.z] = BERTH; ship.h = 0; }
  }
  // carry the player if standing on deck
  const pl = P();
  pl.onShip = false;
  if (!pl.vehicle) {
    const [lx, lz] = toLocal(prev.x, prev.z, prev.h, pl.pos.x, pl.pos.z);
    if (onHull(lx, lz) && Math.abs(pl.pos.y - DECK) < 1.6) {
      pl.onShip = true;
      const [wx, wz] = toWorld(ship.x, ship.z, ship.h, lx, lz);
      pl.pos.x = wx; pl.pos.z = wz; pl.heading += ship.h - prev.h;
      // superstructure + railings (ship-local collision)
      let [ax, az] = shipLocal(pl.pos.x, pl.pos.z);
      if (Math.abs(ax) < SUPER.x + 0.35 && az > SUPER.z0 - 0.35 && az < SUPER.z1 + 0.35) {
        const pushX = SUPER.x + 0.36 - Math.abs(ax), pushZ = Math.min(az - (SUPER.z0 - 0.36), SUPER.z1 + 0.36 - az);
        if (pushX < pushZ) ax = Math.sign(ax || 1) * (SUPER.x + 0.36); else az = az - (SUPER.z0 - 0.36) < SUPER.z1 + 0.36 - az ? SUPER.z0 - 0.36 : SUPER.z1 + 0.36;
      }
      const atGang = docked() && ax < -HULL.x + 1.5 && Math.abs(az) < 4.5;
      if (!atGang) { ax = clamp(ax, -HULL.x + 0.3, HULL.x - 0.3); az = clamp(az, HULL.z0 + 0.3, HULL.z1 - 0.3); }
      const [fx, fz] = shipWorld(ax, az); pl.pos.x = fx; pl.pos.z = fz;
    }
  }
  // ticket check on the gangway
  if (docked() && !pl.vehicle && inR({ minX: GANG.x0 + 3, maxX: GANG.x1, minZ: GANG.z0, maxZ: GANG.z1 }, pl.pos.x, pl.pos.z) && !cruiseTicket && ship.state === 'boarding') {
    pl.pos.x = GANG.x0 - 0.5;
    if (G.time - (G.tixWarn || 0) > 3) { G.tixWarn = G.time; UI.notify('🎫 Crew: "Boarding pass, please!" Buy a ticket at the terminal.', 3500); }
  }
  carryAboard();
  placeShip();
  const night = G.isNight ? 1.4 : 0;
  ship.group.userData.win.emissiveIntensity = night;
}
// the deck (and gangway) count as ground for everyone
EXTRA_GROUND.push({
  h(x, z, y) {
    if (Math.abs(x - ship.x) > 80 || Math.abs(z - ship.z) > 80) return null;
    if (docked() && x >= GANG.x0 && x <= GANG.x1 + 1 && z >= GANG.z0 && z <= GANG.z1) { const h = lerp(0.25, DECK, clamp((x - GANG.x0) / (GANG.x1 - GANG.x0), 0, 1)); if (y > h - 2.5) return h; }
    const [lx, lz] = toLocal(ship.x, ship.z, ship.h, x, z);
    if (onHull(lx, lz) && y > DECK - 3) return DECK;
    return null;
  },
});
function initCruise() {
  buildShip(); placeShip();
  const k = [873, 790];
  G.kiosks.push({ x: k[0], z: k[1], r: 3, label: 'Cruise tickets', open: () => menu('SOLANA CRUISE TERMINAL', `M/S SOLANA SERENADE — departures ${DEPART_HOURS.map((h) => String(h).padStart(2, '0') + ':00').join(' • ')}`, [
    { name: cruiseTicket ? 'You have a boarding pass' : 'Sunset cruise ticket (boarding pass)', price: 350, disabled: cruiseTicket, note: ship.state === 'boarding' ? `now boarding — departs ${String(nextDeparture()).padStart(2, '0')}:00` : ship.state === 'sailing' ? 'ship is at sea; your pass is for the next sailing' : 'disembarking', kind: 'custom', buy: () => { cruiseTicket = true; UI.notify('🎫 Boarding pass bought. Check in on the quay (behind the terminal) and walk up the gangway.', 6000); G.waypoint = [GANG.x0, BERTH[1]]; return true; } },
    { name: 'Timetable', price: 0, kind: 'custom', buy: () => { UI.notify(`The Solana Serenade sails at ${DEPART_HOURS.map((h) => h + ':00').join(', ')} for a ~5 hour loop around the bay, then returns here.`, 6000); return false; } },
  ], k) });
  for (const c of CHECKIN) G.kiosks.push({ x: c[0] - 1.5, z: c[1], r: 1.8, label: 'Check-in desk', open: () => { UI.notify(cruiseTicket ? '✅ Checked in. Walk up the gangway when the ship is boarding.' : 'No booking under your name. Tickets are sold at the front of the terminal.', 4000); } });
  G.blips.push({ x: 910, z: 775, c: '#ffffff', r: 4 });
  // check-in desks on the quay
  const desk = new THREE.MeshStandardMaterial({ color: 0x24476b, roughness: 0.6 });
  for (const [x, z] of CHECKIN) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 3), desk); m.position.set(x + 1.6, 0.8, z); G.scene.add(m); G.static.add({ minX: x + 1, maxX: x + 2.2, minZ: z - 1.5, maxZ: z + 1.5, minY: 0, maxY: 1.4 }); }
}
function updateCruise(dt) {
  updateShip(dt);
  if (near(910, 775, 380) && ship.state === 'boarding') {
    const waiting = pax.filter((p) => !p.removed && !p.dead && p.mode !== 'off').length;
    if (waiting < 22 && Math.random() < dt * 1.2) spawnPassenger();
  }
}

// =====================================================================================================
// 6. National park: rangers + visitors, the waterfall, Cueva del Eco
// =====================================================================================================
const PARK_POIS = { visitor: [-655, 812], lake: [-560, 950], overlook: [-500, 1152], cave: [-608, 1254], meadow: [-700, 1000], lake2: [-745, 1290], ridge: [-760, 1160] };
const parkFolk = [];
let caveTicket = 0;   // expires (G.time)
const caveOpen = () => { const h = gameClock().h; return h >= 8 && h < 20; };
function parkVisitorTask(p, dt) {
  switch (p.mode) {
    case 'go':
      if (follow(p, dt)) {
        const at = p.goal;
        if (at === 'cave' && caveOpen() && Math.random() < 0.7) { p.mode = 'booth'; setPath(p, [[SOL_SPOTS.caveBooth[0] - 3, SOL_SPOTS.caveBooth[1]]]); }
        else { p.mode = 'look'; p.timer = rand(6, 14); p.pose = 'photo'; if (Math.random() < 0.3) p.say(pick(['📸 Look at that view!', 'Is that a heron?', 'Shh, there\'s a deer!', 'The waterfall is so loud!'])); }
      }
      break;
    case 'look': {
      p.timer -= dt;
      const animal = (G.animals || []).find((a) => !a.dead && Math.abs(a.pos.x - p.pos.x) + Math.abs(a.pos.z - p.pos.z) < 30);
      if (animal) p.face(animal.pos.x, animal.pos.z, dt, 3); else if (p.goal === 'overlook') p.face(POOL.x - 20, POOL.z, dt, 3);
      if (p.timer < 0) { p.pose = null; nextPOI(p); }
      break;
    }
    case 'booth': if (follow(p, dt)) { p.mode = 'pay'; p.timer = 3; p.face(SOL_SPOTS.caveBooth[0], SOL_SPOTS.caveBooth[1], 1, 99); } break;
    case 'pay': p.timer -= dt; if (p.timer < 0) { p.caveTicket = true; p.mode = 'cave'; setPath(p, [...SOL_SPOTS.caveTrail, [-620, 1244]]); } break;
    case 'cave':
      if (p.pathI > 2 && p.pathI < SOL_SPOTS.caveTrail.length - 1 && Math.random() < dt * 0.15) { p.pose = 'photo'; p.timer2 = 2.5; if (Math.random() < 0.4) p.say(pick(['Helloooo... oooo... ooo', 'Look at those stalactites!', 'It\'s so cold in here.'])); }
      if (p.timer2 > 0) { p.timer2 -= dt; break; }
      p.pose = null;
      if (follow(p, dt, 1.0)) { p.caveTicket = false; nextPOI(p); }
      break;
  }
}
function nextPOI(p) {
  const keys = Object.keys(PARK_POIS).filter((k) => k !== p.goal);
  p.goal = pick(keys); p.mode = 'go';
  const [x, z] = PARK_POIS[p.goal];
  setPath(p, [[x + rand(-6, 6), z + rand(-6, 6)]]);
}
function initPark() {
  const [bx, bz] = SOL_SPOTS.caveBooth;
  G.kiosks.push({ x: bx - 3, z: bz, r: 2.8, label: 'Cueva del Eco tickets', open: () => menu('CUEVA DEL ECO', `SHOW CAVE • open 08:00–20:00 • ${caveOpen() ? 'OPEN' : 'CLOSED'}`, [
    { name: G.time < caveTicket ? 'You have a ticket (valid 2 hours)' : 'Adult ticket — guided trail, 2 hours', price: 25, disabled: !caveOpen() || G.time < caveTicket, kind: 'custom', note: caveOpen() ? 'the turnstile opens for ticket holders' : 'come back after 08:00', buy: () => { caveTicket = G.time + 120; UI.notify('🎫 Ticket bought. Walk up to the turnstile at the cave mouth.', 4000); return true; } },
    { name: 'About the cave', price: 0, kind: 'custom', buy: () => { UI.notify('Cueva del Eco: a limestone cave under the Mesa del Salto. Stalactites, flowstone columns and an underground pool. Shout and it shouts back.', 7000); return false; } },
  ], [bx - 3, bz]) });
  G.kiosks.push({ x: PARK_POIS.visitor[0], z: PARK_POIS.visitor[1], r: 3, label: 'Visitor centre', open: () => menu('SOLANA NATIONAL PARK', 'VISITOR CENTRE', [
    { name: 'Park map (marks the falls + cave)', price: 0, kind: 'custom', buy: () => { G.waypoint = [-500, 1150]; UI.notify('Waypoint set to the Salto Grande overlook. The cave is south of the mesa.', 5000); return false; } },
    { name: 'Wildlife guide', price: 0, kind: 'custom', buy: () => { const sp = [...new Set((G.animals || []).filter((a) => a.zone === 'park').map((a) => a.species || a.kind))]; UI.notify(`Species recorded in the park: <b>${sp.length}</b> — ${sp.join(', ') || 'rangers are still counting'}.`, 8000); return false; } },
    { name: 'Trail snacks (+25 HP)', price: 5, kind: 'heal', value: 25 },
    { name: 'Binoculars (souvenir)', price: 40, kind: 'custom', buy: () => { (G.souvenirs || (G.souvenirs = [])).push('binoculars'); return true; } },
  ], PARK_POIS.visitor) });
  G.blips.push({ x: -620, z: 1140, c: '#5fbf5f', r: 5 });
  // light that follows you through the cave
  caveLight = new THREE.PointLight(0xffc87a, 0, 22, 1.6); G.scene.add(caveLight);
}
let caveLight = null, rangers = [];
function updatePark(dt) {
  if (G.solFallTex) G.solFallTex.offset.y = (G.solFallTex.offset.y + dt * 1.3) % 1;
  // the turnstile: opens for ticket holders and anyone walking out
  const gate = G.solCaveGate;
  if (gate) {
    let open = false;
    for (const q of [P(), ...parkFolk]) {
      if (!q || q.removed || q.vehicle) continue;
      if (Math.abs(q.pos.x + 620) < 9 && Math.abs(q.pos.z - 1236.5) < 3.2 && ((q === P() ? G.time < caveTicket : q.caveTicket) || q.pos.z < 1236.5)) open = true;
    }
    gate.minY = open ? -100 : 0; gate.maxY = open ? -99 : 2.2;
    const pl = P();
    if (!open && Math.abs(pl.pos.x + 620) < 8 && pl.pos.z > 1236 && pl.pos.z < 1240 && G.time - (G.caveWarn || 0) > 4) { G.caveWarn = G.time; UI.notify(caveOpen() ? '🎫 The turnstile needs a ticket (booth to the right).' : 'The cave is closed for the night (open 08:00–20:00).', 3500); }
  }
  const pl = P(), inCave = inR(CAVE, pl.pos.x, pl.pos.z) || inR(CAVE_IN, pl.pos.x, pl.pos.z);
  if (caveLight) { caveLight.intensity = inCave && pl.pos.y < 6 ? 30 : 0; if (inCave) caveLight.position.set(pl.pos.x, 4.5, pl.pos.z + 1); }
  if (inCave && !G.wasInCave) UI.notify('🦇 <b>Cueva del Eco</b>. Mind your head.', 3000);
  G.wasInCave = inCave;
  if (!near(-620, 1050, 520)) return;
  if (!rangers.length) {
    for (const [x, z] of [PARK_POIS.visitor, PARK_POIS.overlook, PARK_POIS.cave]) {
      const r = npc(x + 2, z + 2, 'ranger'); r.name = 'Ranger ' + r.name.split(' ')[1];
      r.task = (p, d) => { if (follow(p, d, 1.2)) { p.goal = pick(Object.keys(PARK_POIS)); const [gx, gz] = PARK_POIS[p.goal]; setPath(p, [[gx + 3, gz - 3]]); if (Math.random() < 0.3 && near(p.pos.x, p.pos.z, 30)) p.say(pick(['Stay on the trails, please.', 'Don\'t feed the animals!', 'The falls are best around sunset.', 'Keep your distance from the bears.'])); } };
      setPath(r, [[x - 5, z + 5]]); rangers.push(r);
    }
  }
  const live = parkFolk.filter((v) => !v.removed && !v.dead).length;
  if (live < 18 && Math.random() < dt * 1.5) {
    const start = pick([PARK_POIS.visitor, PARK_POIS.cave, PARK_POIS.overlook]);
    const p = npc(start[0] + rand(-5, 5), start[1] + rand(-5, 5), 'tourist'); p.task = parkVisitorTask; nextPOI(p); parkFolk.push(p);
  }
}

// =====================================================================================================
export function initSolana() {
  G.kiosks = G.kiosks || []; G.blips = G.blips || [];
  initTowers();
  initMonument();
  initRaceKiosk();
  initBeach();
  initCruise();
  initPark();
  G.solana = { race, ship, startRace, towers: TOWERS, pax, visitors, beachFolk, parkFolk, startRide, cruise: () => cruiseTicket, setCruiseTicket: (v) => { cruiseTicket = v; }, caveTicket: () => caveTicket, setCaveTicket: (v) => { caveTicket = v; } };
}
export function updateSolana(dt) {
  updateRide(dt);
  for (const t of TOWERS) if (!t.spawned && near(t.cx, t.cz, 260)) spawnTowerPeople(t);
  updateMonument(dt);
  updateRace(dt);
  if (specMesh && near(760, 1120, 500)) { specT += dt; if (specT > 0.08) { specT = 0; setSpectators(G.time); } }
  updateBeach(dt);
  updateBoaters(dt);
  updateCruise(dt);
  updatePark(dt);
}
