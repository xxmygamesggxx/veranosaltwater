// Story missions: seven jobs that unlock one after another, handed out by text message
// (Marco, Dez, Big Lou, Officer Reyes, Tina). Progress is saved.
import * as THREE from 'three';
import { G, rand, pick, toLocal, clamp } from './game.js';
import { nodes, landmass, groundY, isWater, AIRPORT, WATER_Y, HAMMOCKS } from './world.js';
import { Vehicle } from './vehicle.js';
import { Person, npcShoot } from './people.js';
import { Boat } from './boats.js';
import { MARINAS } from './islands.js';
import { CZ_AIRPORT, CZ_NODES, STATION, CZ_SPOTS, CZ_BASE } from './ceniza.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { phoneAPI } from './phone.js';
import { spawnPoliceBoat } from './police.js';

const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const near = (x, z, r) => Math.hypot(ppos().x - x, ppos().z - z) < r;
const money = (n) => '$' + n.toLocaleString();

// ------------------------------------------------------------------ HUD: objective line + beacon
let hud, beacon, blip = { x: 0, z: 0, c: '#ffd23f', r: 7 };
function initHud() {
  hud = document.createElement('div');
  hud.id = 'objective';
  hud.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);background:rgba(10,12,16,.72);color:#fff;font:600 15px/1.35 system-ui,Segoe UI,Arial;padding:8px 16px;border-radius:8px;display:none;z-index:6;text-align:center;max-width:70vw;border-left:4px solid #ffd23f;pointer-events:none';
  document.body.appendChild(hud);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  beacon = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 60, 20, 1, true), mat);
  beacon.visible = false; beacon.renderOrder = 5;
  G.scene.add(beacon);
}
function setObjective(text, target) {
  M.text = text; M.target = target || null;
  hud.innerHTML = text; hud.style.display = text ? 'block' : 'none';
  const i = G.blips.indexOf(blip);
  if (target && i < 0) G.blips.push(blip); else if (!target && i >= 0) G.blips.splice(i, 1);
}

// ------------------------------------------------------------------ helpers
function nodeIn(test) {
  const c = nodes.map((n, i) => [n, i]).filter(([n]) => test(n.x, n.z) && n.nb && n.nb.length);
  return c.length ? pick(c) : [nodes[0], 0];
}
function laneSpot(test) {
  const [n, i] = nodeIn(test);
  const j = pick(n.nb), m = nodes[j];
  const len = Math.hypot(m.x - n.x, m.z - n.z), dx = (m.x - n.x) / len, dz = (m.z - n.z) / len;
  const t = Math.min(16, len * 0.4);
  // right-hand lane, ~2.5 m from the centre line
  return { x: n.x + dx * t - dz * 2.6, z: n.z + dz * t + dx * 2.6, h: Math.atan2(dx, dz), a: i, b: j };
}
function enemy(x, z, weapon, opts = {}) {
  const e = new Person('thug', x, z, { health: opts.health || 110, acc: opts.acc || 0.4, look: opts.look });
  e.team = 'enemy'; e.aggroR = opts.aggroR ?? 0; e.home = [x, z]; e.name = opts.name || 'Guard';
  e.barks = opts.barks || ['Get him!', 'You picked the wrong truck!', 'Light him up!'];
  if (weapon) e.setWeapon(weapon);
  if (opts.hostile) e.provoke();
  return e;
}
function cashBag(x, z) {
  const g = new THREE.Group();
  const bag = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4f6b2d, roughness: 0.9 }));
  bag.scale.set(1, 0.8, 1); bag.position.y = 0.3; g.add(bag);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.02), new THREE.MeshStandardMaterial({ color: 0x3cb043, emissive: 0x1a6b1f, emissiveIntensity: 0.8 }));
  tag.position.set(0, 0.35, 0.33); g.add(tag);
  g.position.set(x, groundY(x, z, 2), z);
  G.scene.add(g);
  return g;
}

// ------------------------------------------------------------------ the missions
// each: from (contact), title, pitch (text), reward, steps: [{ text, start?, target?, update(dt) -> true|'fail: reason' }]
const MISSIONS = [
  {
    id: 'hotwheels', from: 'marco', title: 'Hot Wheels', reward: 8000,
    pitch: 'Got a client who wants a Vireo Stradale. There\'s one parked in the Marina district. Bring it to my garage without wrecking it.',
    setup(c) {
      const s = laneSpot((x, z) => x > 80 && x < 165 && z > 20 && z < 165);
      c.car = new Vehicle(s.x, s.z, s.h, { model: 'super', color: 0xd81b1b });
      c.car.parked = true; c.car.keep = true; c.car.missionCar = true;
    },
    steps: [
      { text: 'Steal the red <b>Vireo Stradale</b> in the Marina', target: (c) => c.car.pos, update: (dt, c) => (c.car.dead ? 'fail:The car was destroyed.' : P().vehicle === c.car) },
      { text: 'The owner called the cops. <b>Lose them</b>', start: () => Wanted.setStars(Math.max(Wanted.stars, 2)), update: (dt, c) => (c.car.dead ? 'fail:The car was destroyed.' : Wanted.stars === 0) },
      { text: 'Deliver the car to <b>Marco\'s garage</b> (keep it in one piece)', target: () => garageSpot(), update: (dt, c) => {
        if (c.car.dead) return 'fail:The car was destroyed.';
        const g = garageSpot();
        return P().vehicle === c.car && near(g.x, g.z, 9) && c.car.speed() < 3;
      } },
    ],
    finish(c) {
      const dmg = 1 - c.car.health / c.car.maxHealth;
      P().exitVehicle(); c.car.ai = null; c.car.owned = false; c.car.parked = true;
      const pay = Math.round(this.reward * (1 - dmg * 0.6));
      return { pay, msg: dmg > 0.2 ? `It's scratched up, so I'm knocking some off. ${money(pay)}.` : `Not a scratch! ${money(pay)}, like I promised.` };
    },
  },
  {
    id: 'armored', from: 'dez', title: 'Iron Box', reward: 25000,
    pitch: 'Armored truck does a pickup run through Harbor Row. Stop it, crack it, grab the bags. The guards will be armed.',
    setup(c) {
      const s = laneSpot((x, z) => x > 75 && x < 165 && z < -20 && z > -165);
      const v = new Vehicle(s.x, s.z, s.h, { model: 'armored' });
      const d = new Person('ped', s.x, s.z); d.enterVehicle(v, 0); d.name = 'Truck driver';
      v.ai = 'traffic'; v.route = { from: s.a, to: s.b }; v.wp = [nodes[s.b].x, nodes[s.b].z]; v.wpType = 'end';
      v.keep = true; c.truck = v;
    },
    steps: [
      { text: 'Stop the <b>armored truck</b> in Harbor Row (shoot it or ram it)', target: (c) => c.truck.pos, update: (dt, c) => {
        const v = c.truck;
        return v.dead || v.health < v.maxHealth * 0.6 || !v.driver || v.driver.dead || v.driver === P();
      } },
      { text: 'Deal with the <b>guards</b> and grab the <b>cash bags</b>', start(c) {
        const v = c.truck; v.ai = null;
        for (const s of [...v.seats]) if (s && s !== P()) { s.exitVehicle(); s.flee && s.flee(P()); }
        const bx = v.pos.x - Math.sin(v.heading) * 3.4, bz = v.pos.z - Math.cos(v.heading) * 3.4;
        c.bags = [cashBag(bx, bz), cashBag(bx + 0.8, bz + 0.4)];
        c.guards = [enemy(bx + 2, bz + 2, 'pistol', { hostile: true, health: 120 }), enemy(bx - 2, bz + 1, 'smg', { hostile: true, health: 120 })];
        Wanted.crime('robbery');
      }, target: (c) => c.bags[0] && c.bags[0].position, update(dt, c) {
        for (let i = c.bags.length - 1; i >= 0; i--) if (!P().vehicle && near(c.bags[i].position.x, c.bags[i].position.z, 1.6)) { G.scene.remove(c.bags[i]); c.bags.splice(i, 1); SFX.cash(); UI.notify('Grabbed a cash bag!'); }
        return c.bags.length === 0;
      } },
      { text: '<b>Lose the cops</b> with the money', start: () => Wanted.setStars(Math.max(Wanted.stars, 3)), update: () => Wanted.stars === 0 },
    ],
    cleanup(c) { if (c.bags) for (const b of c.bags) G.scene.remove(b); },
  },
  {
    id: 'airboat', from: 'lou', title: 'Swamp Getaway', reward: 12000,
    pitch: 'My cousin\'s cargo got hot. An airboat\'s waiting at Glades Outfitters. Run it to the old hammock in the west swamp, cops will be on the water.',
    setup(c) {
      const m = MARINAS.find((k) => k.key === 'outfitters');
      const [x, z, h] = m ? m.spots[0] : [26.7, -384, Math.PI];
      c.boat = new Boat('airboat', x, z, h, { owned: true });
      const hm = HAMMOCKS.filter((k) => k.x < -150).sort((a, b) => a.z - b.z)[0] || { x: -220, z: -560, r: 8 };
      c.drop = { x: hm.x + hm.r + 3, z: hm.z };
    },
    steps: [
      { text: 'Get on the <b>airboat</b> at Glades Outfitters', target: (c) => c.boat.pos, update: (dt, c) => (c.boat.dead ? 'fail:The airboat was destroyed.' : P().vehicle === c.boat) },
      { text: 'Run the cargo to the <b>west hammock</b>. Police boats incoming!', start(c) {
        Wanted.setStars(Math.max(Wanted.stars, 2));
        c.cops = [spawnPoliceBoat(c.boat.pos.x + 30, c.boat.pos.z - 40), spawnPoliceBoat(c.boat.pos.x - 40, c.boat.pos.z - 70)].filter(Boolean);
      }, target: (c) => c.drop, update: (dt, c) => (c.boat.dead ? 'fail:The airboat was destroyed.' : P().vehicle === c.boat && near(c.drop.x, c.drop.z, 12)) },
    ],
    finish() { Wanted.clear(false); return { msg: 'Cousin picked it up. Cops lost you in the sawgrass. Drinks on me.' }; },
  },
  {
    id: 'wings', from: 'dez', title: 'Wings', reward: 20000,
    pitch: 'Buyer on Cayo Ceniza wants a plane, no paperwork. Grab one from the hangars at Verano International and land it at the Ceniza airport.',
    steps: [
      { text: 'Steal a <b>plane</b> from the airport hangars', target: () => (AIRPORT.hangars[0] ? { x: AIRPORT.hangars[0].x, z: AIRPORT.hangars[0].z0 } : { x: 0, z: 400 }), update: () => { const v = P().vehicle; return !!(v && v.isAircraft && v.kind === 'plane' && v.ai !== 'flight'); } },
      { text: 'Fly east and <b>land at Cayo Ceniza airport</b>', target: () => ({ x: (CZ_AIRPORT.minX + CZ_AIRPORT.maxX) / 2, z: 290 }), update: () => {
        const v = P().vehicle;
        if (!v) return 'fail:You left the plane.';
        if (v.dead) return 'fail:The plane was destroyed.';
        return v.onGround && v.speed() < 4 && v.pos.x > CZ_AIRPORT.minX && v.pos.x < CZ_AIRPORT.maxX && v.pos.z > CZ_AIRPORT.minZ && v.pos.z < CZ_AIRPORT.maxZ;
      } },
    ],
    finish() { const v = P().vehicle; if (v) { v.owned = true; v.stolen = true; } Wanted.clear(false); return { msg: 'Smooth landing. The buyer says keep it, he wanted the cargo inside. Your cut is wired.' }; },
  },
  {
    id: 'coral', from: 'reyes', title: 'Coral Chase', reward: 15000,
    pitch: 'Off the books: smugglers are running a speedboat off Coral Beach. Take them out and I\'ll make it worth your while. Rent a boat at Coral Marine.',
    setup(c) {
      c.boat = new Boat('speedboat', 40, -760, Math.PI, { color: 0x111214 });
      const d = new Person('thug', 40, -760, { health: 120 }); d.team = 'enemy'; d.enterVehicle(c.boat, 0); d.name = 'Smuggler';
      const g = new Person('thug', 40, -760, { health: 100, acc: 0.35 }); g.team = 'enemy'; g.enterVehicle(c.boat, 1); g.setWeapon('smg'); g.name = 'Smuggler';
      c.gunner = g; c.boat.keep = true;
    },
    steps: [
      { text: 'Get on the water (<b>Coral Marine</b> rents boats)', target: () => ({ x: 120, z: -645 }), update: () => { const v = P().vehicle; return !!(v && v.isBoat); } },
      { text: 'Sink the <b>smugglers\' speedboat</b>', target: (c) => c.boat.pos, update(dt, c) {
        const b = c.boat;
        if (b.dead || !b.driver || b.driver.dead) return true;
        const pp = ppos(), dx = b.pos.x - pp.x, dz = b.pos.z - pp.z, d = Math.hypot(dx, dz);
        if (d > 700) return 'fail:The smugglers got away.';
        // flee from the player, along the coast, away from land
        const ax = b.pos.x + dx / d * 60, az = Math.min(-700, b.pos.z + dz / d * 60 - 20);
        const [lx, lz] = toLocal(b.pos.x, b.pos.z, b.heading, ax, az);
        b.input.steer = clamp(-Math.atan2(lx, lz) * 1.7, -1, 1);
        b.input.throttle = d < 120 ? 0.92 : 0.55; b.input.brake = 0;
        const g = c.gunner;
        if (g && !g.dead && g.vehicle === b && d < 45) { g.fireCd -= dt; if (g.fireCd <= 0) { g.fireCd = rand(0.15, 0.35); npcShoot(g, P(), 0.28); } }
        return false;
      } },
    ],
    finish() { Wanted.clear(false); return { msg: 'Nice work. Your record\'s clean too, consider it a bonus.' }; },
  },
  {
    id: 'lava', from: 'tina', title: 'Lava Run', reward: 10000,
    pitch: 'ok so there\'s a dare going around: drive the volcano road on Cayo Ceniza to the research station in 90 seconds, then hang glide down to Puerto Ceniza. you in?? 🌋',
    steps: [
      { text: 'Drive to the <b>start of the volcano road</b> (Puerto Ceniza)', target: () => volcanoStart(), update: () => { const s = volcanoStart(); const v = P().vehicle; return !!(v && !v.isAircraft && !v.isBoat && near(s.x, s.z, 10)); } },
      { text: 'Race to the <b>research station</b>!', start: (c) => { c.t = 90; }, target: () => ({ x: STATION.x, z: STATION.z }), update(dt, c) {
        c.t -= dt; setObjective(`Race to the <b>research station</b>!  <span style="color:${c.t < 15 ? '#ff6a4a' : '#ffd23f'}">${Math.max(0, c.t).toFixed(1)} s</span>`, M.target);
        if (c.t <= 0) return 'fail:Too slow!';
        return near(STATION.x, STATION.z, 16);
      } },
      { text: 'Rent a <b>hang glider</b> at the station (blue dot) and glide to the <b>Puerto Ceniza plaza</b>', target: () => ({ x: 690, z: 0 }), update(dt, c) {
        if (P().chute && P().chuteKind === 'glider') c.glided = true;
        if (c.glided && !P().chute && !P().vehicle) return near(690, 0, 35) ? true : 'fail:Missed the landing zone.';
        return false;
      } },
    ],
    finish() { return { msg: 'OMG you actually did it 😱 the group chat is losing it. here\'s the pot!!' }; },
  },
  {
    id: 'base', from: 'dez', title: 'Ash & Iron', reward: 50000,
    pitch: 'The big one. That army base on Cayo Ceniza is sitting on files that\'d set us up for life. Clear the guards, take the documents from the bunker, get off the island.',
    steps: [
      { text: 'Get to the <b>military base</b> on Cayo Ceniza', target: () => ({ x: 1190, z: -150 }), update: () => near(1190, -165, 40) },
      { text: '<b>Eliminate the guards</b>', start: () => { for (const g of G.people) if (g.team === 'guards' && !g.dead) g.provoke(); }, target: () => {
        const g = G.people.find((p) => p.team === 'guards' && !p.dead); return g ? g.pos : null;
      }, update: () => {
        const left = G.people.filter((p) => p.team === 'guards' && !p.dead && Math.hypot(p.pos.x - 1190, p.pos.z - 215) < 120).length;
        if (left) setObjective(`<b>Eliminate the guards</b> (${left} left)`, M.target);
        return left === 0;
      } },
      { text: 'Take the <b>documents</b> from the bunker', target: () => ({ x: CZ_SPOTS.cache[0], z: CZ_SPOTS.cache[1] }), update: () => !P().vehicle && near(CZ_SPOTS.cache[0], CZ_SPOTS.cache[1], 2.5) },
      { text: 'The Guardia is coming! <b>Escape</b> and lose them', start: () => Wanted.setStars(4), update: () => Wanted.stars === 0 },
    ],
    finish() { return { msg: 'Legend. Those files are worth more than the island. That\'s it, you\'re made. Story complete. 🏆' }; },
  },
];
function garageSpot() { const g = G.garages && G.garages[0]; return g ? { x: g.entry[0], z: g.entry[1] } : { x: 0, z: 0 }; }
function volcanoStart() { const n = CZ_NODES.find((k) => k.k === 'v0') || { x: 770, z: 0 }; return { x: n.x, z: n.z }; }

// ------------------------------------------------------------------ runner
const M = { done: 0, active: null, step: 0, ctx: null, text: '', target: null };
G.missions = M;
export function missionList() { return MISSIONS.map((m, i) => ({ title: m.title, from: m.from, reward: m.reward, done: i < M.done, current: i === M.done })); }

function startMission(i) {
  const m = MISSIONS[i];
  if (!m || M.active) return;
  M.active = m; M.step = -1; M.ctx = {}; M.index = i;
  if (m.setup) m.setup(M.ctx);
  UI.big(m.title.toUpperCase(), '#ffd23f');
  setTimeout(() => UI.hideBig(), 2200);
  nextStep();
}
function nextStep() {
  const m = M.active;
  M.step++;
  const s = m.steps[M.step];
  if (!s) { completeMission(); return; }
  if (s.start) s.start(M.ctx);
  setObjective(s.text, s.target ? s.target(M.ctx) : null);
  SFX.tone && SFX.tone(880, 0.1, 0.12, 'triangle');
}
function completeMission() {
  const m = M.active, i = M.index;
  const res = (m.finish && m.finish.call(m, M.ctx)) || {};
  const pay = res.pay ?? m.reward;
  G.money += pay; SFX.cash();
  cleanup();
  M.done = Math.max(M.done, i + 1);
  UI.big('MISSION PASSED', '#3ecf6e'); setTimeout(() => UI.hideBig(), 2600);
  UI.notify(`<b>${m.title}</b> complete: <b>+${money(pay)}</b>`, 6000);
  phoneAPI.receive(m.from, res.msg || 'Good work.', false);
  G.save && G.save();
  offerNext(15000);
}
function failMission(reason) {
  const m = M.active;
  cleanup();
  UI.big('MISSION FAILED', '#d63a2f'); setTimeout(() => UI.hideBig(), 2600);
  UI.notify(`<b>${m.title}</b> failed: ${reason} Text ${contactName(m.from)} to try again.`, 6000);
}
function cleanup() {
  const m = M.active;
  if (m && m.cleanup) m.cleanup(M.ctx);
  M.active = null; M.ctx = null;
  setObjective('', null);
}
function contactName(id) { return { dez: 'Dez', marco: 'Marco', lou: 'Big Lou', reyes: 'Officer Reyes', tina: 'Tina' }[id] || id; }
function offerNext(delay) {
  const m = MISSIONS[M.done];
  if (!m) return;
  setTimeout(() => { if (!M.active && MISSIONS[M.done] === m) phoneAPI.receive(m.from, `${m.pitch} (Reply in Messages to start "${m.title}".)`); }, delay);
}

export function initMissions() {
  initHud();
  G.blips = G.blips || [];
  G.saveExtras = G.saveExtras || [];
  G.saveExtras.push({ key: 'missions', get: () => M.done, set: (v) => { M.done = v | 0; } });
  for (const id of ['dez', 'marco', 'lou', 'reyes', 'tina']) {
    phoneAPI.addReplies(id, () => {
      const m = MISSIONS[M.done];
      if (M.active && M.active.from === id) return [[`Abort "${M.active.title}"`, () => failMission('You called it off.')]];
      if (!M.active && m && m.from === id) return [[`🎯 Mission: ${m.title} (${money(m.reward)})`, () => setTimeout(() => startMission(M.done), 600)]];
      return [];
    });
  }
  G.startMission = (i) => { if (M.active) cleanup(); startMission(i); };
  G.missionsAll = MISSIONS;
  offerNext(25000);
}

export function updateMissions(dt) {
  const m = M.active;
  if (!m) return;
  if (G.downT) { failMission(G.downType === 'busted' ? 'You got busted.' : 'You died.'); return; }
  const s = m.steps[M.step];
  if (s.target) { const t = s.target(M.ctx); M.target = t; }
  const t = M.target;
  if (t) {
    blip.x = t.x; blip.z = t.z;
    beacon.visible = true;
    beacon.position.set(t.x, (t.y ?? groundY(t.x, t.z, 50)) + 30, t.z);
    beacon.material.opacity = 0.2 + Math.sin(G.time * 4) * 0.08;
  } else beacon.visible = false;
  const r = s.update(dt, M.ctx);
  if (r === true) nextStep();
  else if (typeof r === 'string' && r.startsWith('fail:')) failMission(r.slice(5));
}
export function missionHudHidden() { beacon.visible = false; }
