// Isla Esmeralda's west coast at runtime (meshes in esmeraldawest.js):
//  - Puerto Pescador's people keep a daily routine: fishermen go out on the piers at dawn, sell at the market
//    at midday, mend nets in the afternoon, drink at Bar La Red in the evening and sleep at home; vendors keep
//    the stalls; menders sit on the quay
//  - Guardacostas rescue shifts: swimmers in trouble round the island; reach them in the rescue boat, bring them back
//  - diving: rent gear at Buceo Esmeralda, go to a dive buoy and press E to dive (finds, coins, a rare doubloon,
//    underwater photos the magazine buys)
//  - Revista Esmeralda photo assignments: go to the landmark, press E to take the shot, paid when it's filed
//  - the hidden places: found by getting close; a reward, a map marker, and they count in the dive / photo lists
import * as THREE from 'three';
import { G, pick, rand } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { menu } from './island.js';
import { gameClock } from './weather.js';
import { groundY, WATER_Y, isWater, landmass } from './world.js';
import { Person } from './people.js';
import { randomLook } from './assets.js';
import { hudLine, openFishShop } from './life.js';
import { ES_SPOTS, ES_FORT } from './esmeralda.js';
import { WEST_SPOTS as S, HIDDEN, DIVE_SITES } from './esmeraldawest.js';

const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const money = (n) => '$' + Math.round(n).toLocaleString();
const kiosk = (x, z, label, open, r = 2.8, when) => { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; };
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 900);
}
// saved state
const W = { found: [], dives: {}, doubloons: 0, uwPhotos: 0, rescues: 0, photos: 0 };
const found = (id) => W.found.includes(id);

// ------------------------------------------------------------------ villagers and their day
const ROAD_X = -1557;                 // villagers walk along the sea-side shoulder of the coast road
const PIER_ROOT = { A: [-1588, -422], B: [-1592, -472] };
const pierOf = (z) => (Math.abs(z + 472) < Math.abs(z + 422) ? 'B' : 'A');
// a walking route between two points in the village: out to the road shoulder, along it, then in
function route(from, to) {
  const pts = [];
  const onPier = (p) => p[0] < -1586 && (Math.abs(p[1] + 422) < 16 || Math.abs(p[1] + 472) < 4);
  if (onPier(from)) { const r = PIER_ROOT[pierOf(from[1])]; pts.push([from[0], r[1]], r); }
  pts.push([ROAD_X, pts.length ? pts[pts.length - 1][1] : from[1]]);
  if (onPier(to)) { const r = PIER_ROOT[pierOf(to[1])]; pts.push([ROAD_X, r[1]], r, [to[0], r[1]], to); }
  else pts.push([ROAD_X, to[1]], to);
  return pts;
}
const villagers = [];
function villager(kind, i, home) {
  const look = { ...randomLook('ped') };
  if (kind === 'fisher') Object.assign(look, { shirt: pick([0x3b5b7a, 0x6b4a26, 0x2f4f3f, 0xd8c8a0, 0x9a2f2f]), pants: pick([0x3a3f47, 0x5d5446, 0x22303a]), hat: Math.random() < 0.6 ? 'cap' : undefined, hatC: pick([0xe8e6e0, 0x1d3557, 0xb03030]) });
  if (kind === 'vendor') Object.assign(look, { shirt: 0xf2f2f2, pants: 0x2b3a4a });
  const p = new Person('ped', home[0], home[1], { look });
  p.walkSpeed = rand(1.05, 1.35); p.state = 'idle'; p.villager = kind; p.noRecycle = true; p.home = home; p.vi = i;
  p.name = pick(['Don', 'Doña']) + ' ' + pick(['Ramón', 'Lucía', 'Tomás', 'Marisol', 'Paco', 'Inés', 'Julio', 'Rosa', 'Esteban', 'Carmen', 'Nico', 'Lupe']);
  p.task = villagerTask; p.plan = null; p.path = null;
  villagers.push(p);
  return p;
}
// what a villager should be doing at hour h: [activity, target]
function want(p, h) {
  const off = p.vi % 3 * 0.5;
  if (p.villager === 'fisher') {
    const spot = S.fishSpots[p.vi % S.fishSpots.length];
    if (h < 5 + off || h >= 21) return ['home', p.home];
    if (h < 11) return ['fish', spot];
    if (h < 13) return ['sell', [S.market[0] - 5.5 + (p.vi % 3) * 5.5, S.market[1] + 1.6]];
    if (h < 17 + off) return p.vi % 2 ? ['mend', S.menders[p.vi % 2 ? 1 : 0]] : ['fish', spot];
    return ['bar', [S.bar[0] - 6 - (p.vi % 3) * 1.4, S.bar[1] + 3 - (p.vi % 2) * 6]];
  }
  if (p.villager === 'vendor') return h >= 7 && h < 19 ? ['stall', [S.market[0] - 5.5 + p.vi * 11, S.market[1] - 3.4]] : ['home', p.home];
  if (p.villager === 'mender') return h >= 8 && h < 18 ? ['mend', S.menders[p.vi % 2]] : ['home', p.home];
  return ['home', p.home];
}
let rodGeo = null, rodMat = null;
function rod(p, on) {
  if (on && !p.rodM) {
    rodGeo = rodGeo || new THREE.CylinderGeometry(0.015, 0.03, 3.2, 5); rodMat = rodMat || new THREE.MeshStandardMaterial({ color: 0x2b2016 });
    p.rodM = new THREE.Mesh(rodGeo, rodMat); p.rodM.position.set(0.25, 1.6, 1.2); p.rodM.rotation.x = 1.0; p.root.add(p.rodM);
  } else if (!on && p.rodM) { p.root.remove(p.rodM); p.rodM = null; }
}
function villagerTask(p, dt) {
  const h = gameClock().mins / 60;
  const [act, at] = want(p, h);
  if (!p.plan || p.plan.act !== act) {
    p.plan = { act, at }; p.pose = null; rod(p, false); p.asleep = false;
    p.path = route([p.pos.x, p.pos.z], at); p.pi = 0;
  }
  if (p.path && p.pi < p.path.length) {
    const [tx, tz] = p.path[p.pi];
    if (p.goTo(tx, tz, p.walkSpeed, dt, 7) < 0.7) p.pi++;
    return;
  }
  p.speed = 0;
  switch (act) {
    case 'home': p.asleep = true; p.root.visible = false; break;
    case 'fish': {
      rod(p, true); p.face(p.pos.x - 10, p.pos.z, dt, 2);
      p.fishT = (p.fishT || rand(20, 50)) - dt;
      if (p.fishT <= 0) { p.fishT = rand(25, 70); p.catch = (p.catch || 0) + 1; if (Math.random() < 0.35 && Math.hypot(p.pos.x - ppos().x, p.pos.z - ppos().z) < 30) p.say(pick(['¡Pica, pica!', 'A snapper. Not bad.', 'The grouper are deep today.', 'Another one for the market!', 'Bah, seaweed.'])); }
      break;
    }
    case 'sell': case 'stall': p.pose = 'talk'; p.face(p.pos.x, p.pos.z + (act === 'stall' ? 10 : -10), dt, 3); break;
    case 'mend': p.pose = 'sit'; p.face(p.pos.x - 10, p.pos.z, dt, 3); break;
    case 'bar': p.pose = Math.sin(G.time * 0.3 + p.vi) > 0 ? 'talk' : null; p.face(S.bar[0], S.bar[1], dt, 2); break;
  }
}

// ------------------------------------------------------------------ coastal rescue (Guardacostas)
let rescue = null, rBoat = null;
const rBlip = { x: 0, z: 0, c: '#ff7a1a', r: 0 };
function rescueBoat() {
  if (rBoat && !rBoat.dead) return rBoat;
  const [x, z, h] = S.guardDock;
  rBoat = new G.Boat('speedboat', x, z, h, { color: 0xe8501a, owned: true });
  rBoat.rescue = true; rBoat.spec.name = 'Guardacostas launch';
  return rBoat;
}
function victimSpot() {
  const pp = ppos();
  for (let k = 0; k < 60; k++) {
    // a point 30-90 m off the island's shore, 150-700 m from the player
    const a = Math.random() * Math.PI * 2;
    let x = -1035, z = -410;
    for (let r = 0; r < 900; r += 6) { x = -1035 + Math.cos(a) * r * 1.4; z = -410 + Math.sin(a) * r; if (landmass(x, z) !== 9) break; }
    const out = rand(30, 90); x += Math.cos(a) * out * 1.4; z += Math.sin(a) * out;
    if (!isWater(x, z) || landmass(x, z)) continue;
    const d = Math.hypot(x - pp.x, z - pp.z);
    if (d < 150 || d > 700) continue;
    return [x, z];
  }
  return null;
}
function newCall() {
  const sp = victimSpot();
  if (!sp) { rescue.wait = 3; return; }
  const v = new Person('ped', sp[0], sp[1], { look: { ...randomLook('ped'), shirt: pick([0xd9a47c, 0xb87d56, 0xf1c8a6]), pants: pick([0x1d3557, 0xe63946, 0x2a9d8f]) } });
  v.pos.y = WATER_Y - 1.35; v.noRecycle = true; v.rescuee = true;
  v.task = (q) => { q.speed = 0; if (!q.vehicle) q.pose = 'cheer'; };
  rescue.v = v; rescue.t = 150; rescue.stage = 'reach';
  G.waypoint = [sp[0], sp[1]];
  UI.notify(`📻 <b>Mayday:</b> a swimmer in trouble off ${pick(['the coast', 'the reef', 'the point', 'the beach'])}. Orange dot on the map.`, 5000);
}
function startShift() {
  UI.closeMenu();
  const b = rescueBoat();
  rescue = { n: 0, earned: 0, stage: 'board', t: 0, wait: 0, away: 0 };
  G.waypoint = [b.pos.x, b.pos.z];
  UI.notify('🚤 <b>Rescue shift.</b> Your launch is tied up on the north pier. Get aboard; calls come in by radio. <b>K</b> (in the boat) ends the shift.', 7000);
  return true;
}
function endShift(msg) {
  if (!rescue) return;
  if (rescue.v && !rescue.v.removed) { if (rescue.v.vehicle) rescue.v.exitVehicle(); rescue.v.remove(); }
  UI.notify(msg || `Shift over: ${rescue.n} rescued, ${money(rescue.earned)}.`, 5000);
  rescue = null; rBlip.r = 0; hudLine(''); G.waypoint = null;
}
function updateRescue(dt) {
  if (!rescue) return;
  const v = P().vehicle;
  const inBoat = v && v === rBoat;
  if (inBoat && G.input.pressed('KeyK')) { endShift(); return; }
  if (rescue.stage === 'board') { hudLine('🚤 Board the Guardacostas launch at the north pier'); if (inBoat) { rescue.stage = 'idle'; rescue.wait = 2; } return; }
  if (!inBoat) { rescue.away += dt; if (rescue.away > 25) { endShift('You left the launch. Shift over.'); return; } hudLine(`🚤 Get back in the launch (${Math.ceil(25 - rescue.away)} s)`); return; }
  rescue.away = 0;
  if (rBoat.dead) { endShift('The launch is wrecked. Shift over.'); return; }
  if (rescue.stage === 'idle') { rescue.wait -= dt; hudLine('📻 Waiting for a call...'); rBlip.r = 0; if (rescue.wait <= 0) newCall(); return; }
  const vic = rescue.v;
  rescue.t -= dt;
  if (rescue.t <= 0 || !vic || vic.dead) {
    if (vic && !vic.removed) { if (vic.vehicle) vic.exitVehicle(); vic.remove(); }
    UI.notify('📻 Too late: a helicopter picked them up. Keep your speed up.', 4500);
    rescue.v = null; rescue.stage = 'idle'; rescue.wait = 6; return;
  }
  const tl = `  •  ⏱ ${Math.ceil(rescue.t)} s`;
  if (rescue.stage === 'reach') {
    rBlip.x = vic.pos.x; rBlip.z = vic.pos.z; rBlip.r = 6; G.waypoint = [vic.pos.x, vic.pos.z];
    const d = Math.hypot(vic.pos.x - rBoat.pos.x, vic.pos.z - rBoat.pos.z);
    hudLine(`🛟 Reach the swimmer (${Math.round(d)} m)${tl}${d < 14 ? '  •  slow down to pick them up' : ''}`);
    if (d < 7 && rBoat.speed() < 3.5) {
      if (rBoat.seats[1]) rBoat.seats[1].exitVehicle();
      vic.pose = null; vic.enterVehicle(rBoat, 1); vic.say(pick(['Gracias, gracias!', 'I thought I was done for...', 'The current just took me!']));
      rescue.stage = 'return'; rescue.t += 60;
      G.waypoint = S.rescueDrop.slice();
    }
    return;
  }
  if (rescue.stage === 'return') {
    rBlip.x = S.rescueDrop[0]; rBlip.z = S.rescueDrop[1]; rBlip.r = 6;
    const d = Math.hypot(S.rescueDrop[0] - rBoat.pos.x, S.rescueDrop[1] - rBoat.pos.z);
    hudLine(`🛟 Bring them back to Puerto Pescador (${Math.round(d)} m)${tl}`);
    if (d < 22 && rBoat.speed() < 3) {
      const pay = Math.round(300 + rescue.t * 4);
      G.money += pay; rescue.earned += pay; rescue.n++; W.rescues++; SFX.cash();
      UI.notify(`🛟 Rescued! <b>+${money(pay)}</b> (time bonus included). Rescues so far: ${W.rescues}`, 4500);
      vic.exitVehicle(); vic.pos.set(S.rescueDrop[0] + 4, 0.25, S.rescueDrop[1] - 5);
      vic.task = (q, d2) => { q.pose = null; if (q.goTo(S.bar[0] - 8, S.bar[1], 1.1, d2, 6) < 1) { q.speed = 0; q.pose = 'talk'; q.byeT = (q.byeT || 60) - d2; if (q.byeT < 0) q.remove(); } };
      rescue.v = null; rescue.stage = 'idle'; rescue.wait = rand(5, 12);
      G.save && G.save();
    }
  }
}

// ------------------------------------------------------------------ diving
let diveUntil = 0;
const diveCd = {};
const FINDS = {
  reef: [['a hawksbill turtle (photo)', 'photo', 0.35], ['a handful of old coins', 'cash', 0.3, 60, 220], ['a lost dive watch', 'cash', 0.1, 300, 300], ['nothing but parrotfish', null, 0.25]],
  wreck: [['a silver ingot', 'cash', 0.25, 400, 900], ['the ship\'s bell (photo)', 'photo', 0.25], ['a Spanish doubloon', 'doubloon', 0.12], ['a moray eel. You left quickly.', null, 0.38]],
  cave: [['a sealed smugglers\' tin', 'cash', 0.35, 250, 700], ['glowing cave shrimp (photo)', 'photo', 0.35], ['a Spanish doubloon', 'doubloon', 0.08], ['a dead end in the dark', null, 0.22]],
  garden: [['a manta ray (photo)', 'photo', 0.4], ['a sunken sunglasses stash', 'cash', 0.25, 40, 160], ['a reef shark (photo, from a respectful distance)', 'photo', 0.15], ['clouds of tiny fish', null, 0.2]],
};
function roll(list) { let r = Math.random() * list.reduce((a, f) => a + f[2], 0); for (const f of list) { r -= f[2]; if (r <= 0) return f; } return list[0]; }
function dive(site) {
  UI.closeMenu();
  if (G.time > diveUntil) { UI.notify('🤿 You need dive gear. Rent it at <b>Buceo Esmeralda</b> in Puerto Pescador.', 4500); return false; }
  if (site.needs && !W.dives[site.needs]) { UI.notify(`🤿 The San Telmo is a deep, advanced dive. Log a dive at the ${DIVE_SITES.find((d) => d.id === site.needs).name} first.`, 5000); return false; }
  if ((diveCd[site.id] || 0) > G.time) { UI.notify(`🤿 You're still off-gassing. Wait ${Math.ceil(diveCd[site.id] - G.time)} s before diving here again.`, 3500); return false; }
  const p = P();
  fade(() => {
    diveCd[site.id] = G.time + 240;
    W.dives[site.id] = (W.dives[site.id] || 0) + 1;
    const f = roll(FINDS[site.id] || FINDS.reef);
    let msg = `🤿 <b>${site.name}</b>, ${site.depth} m. You found ${f[0]}`;
    if (f[1] === 'cash') { const v = Math.round(rand(f[3], f[4])); G.money += v; SFX.cash(); msg += `: <b>+${money(v)}</b>`; }
    else if (f[1] === 'photo') { W.uwPhotos++; msg += '. Revista Esmeralda buys underwater shots'; }
    else if (f[1] === 'doubloon') { W.doubloons++; SFX.cash(); msg += `! A real piece of eight. (${W.doubloons} collected; the fort museum pays well)`; }
    else msg += '.';
    p.health = Math.min(p.maxHealth || 100, p.health + 5);
    UI.notify(msg, 7000);
    G.save && G.save();
  });
  return true;
}
function diveCentre() {
  const active = G.time < diveUntil;
  menu('BUCEO ESMERALDA', 'DIVE CENTRE • PUERTO PESCADOR', [
    { name: active ? `Dive gear (rented, ${Math.ceil((diveUntil - G.time) / 60)} min left)` : 'Rent dive gear for the day', note: 'mask, fins, tank: dive at any orange buoy', price: active ? 0 : 120, kind: 'custom', disabled: active ? 'Already rented.' : null, buy: () => { diveUntil = G.time + 1440; UI.notify('🤿 Gear rented for a day. Swim or sail to an orange <b>dive buoy</b> and press <b>E</b>.', 6000); return false; } },
    { name: 'Dive log', note: DIVE_SITES.filter((d) => !d.hidden || found(d.hidden)).map((d) => `${d.name}: ${W.dives[d.id] || 0}`).join(' • '), price: 0, kind: 'custom', buy: () => { UI.notify(`🤿 Dives: ${Object.values(W.dives).reduce((a, b) => a + b, 0)} • doubloons: ${W.doubloons} • unsold underwater photos: ${W.uwPhotos}`, 5000); return false; } },
    { name: 'Ask about dive sites', price: 0, kind: 'custom', buy: () => { UI.notify('Instructor: "Arrecife de Poniente is right off the village. Further south the San Telmo lies on the reef, but only after you\'ve logged an easier dive. There\'s coral off the big beach. And the old fishermen talk about a cave up north..."', 9000); return false; } },
  ], S.diveKiosk, { greet: [] });
}

// ------------------------------------------------------------------ Revista Esmeralda photo assignments
let job = null;
function targets() {
  const t = [
    { id: 'fort', name: 'Fortaleza del Coral', x: ES_SPOTS.fort ? ES_SPOTS.fort[0] : ES_FORT.x, z: ES_SPOTS.fort ? ES_SPOTS.fort[1] : ES_FORT.z, pay: 350 },
    { id: 'plaza', name: 'Plaza de Villa Esmeralda', x: ES_SPOTS.plaza[0], z: ES_SPOTS.plaza[1], pay: 300 },
    { id: 'faro', name: 'Faro de Poniente', x: S.lighthouse[0] + 8, z: S.lighthouse[1] - 6, pay: 150 },
    { id: 'summit', name: 'the summit of Cerro Esmeralda', x: -1200, z: -372, pay: 500 },
    { id: 'runway', name: 'Pista Esmeralda (planes on the runway)', x: -1250, z: -150, pay: 300 },
  ];
  if (ES_SPOTS.church) t.push({ id: 'church', name: 'Santa María del Mar', x: ES_SPOTS.church[0] + 4, z: ES_SPOTS.church[1], pay: 300 });
  if (ES_SPOTS.golf) t.push({ id: 'golf', name: 'Esmeralda Golf Club', x: ES_SPOTS.golf[0], z: ES_SPOTS.golf[1], pay: 350 });
  const vela = ES_SPOTS.hotels.find((h) => /Vela/.test(h.name)); if (vela) t.push({ id: 'vela', name: 'Torre Vela from the boulevard', x: vela.x, z: vela.z + 8, pay: 400 });
  for (const h of HIDDEN) if (found(h.id) && h.id !== 'wreck') t.push({ id: 'h_' + h.id, name: h.name, x: h.x, z: h.z, pay: 700 });
  return t;
}
let jobKiosk = null;
function takeJob() {
  const pool = targets().filter((t) => !job || t.id !== job.id);
  job = pick(pool);
  G.waypoint = [job.x, job.z];
  UI.closeMenu();
  UI.notify(`📷 <b>Assignment:</b> a shot of <b>${job.name}</b>. ${money(job.pay)} when it's filed. Go there and press <b>E</b>.`, 7000);
  return true;
}
function snap() {
  if (!job) return;
  const p = P();
  p.pose = 'photo'; setTimeout(() => { if (p.pose === 'photo') p.pose = null; }, 1600);
  const fl = document.createElement('div'); fl.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0.85;z-index:50;pointer-events:none;transition:opacity .5s'; document.body.appendChild(fl);
  setTimeout(() => { fl.style.opacity = 0; setTimeout(() => fl.remove(), 600); }, 60);
  SFX.tone && SFX.tone(1400, 0.05, 0.15, 'square');
  const night = G.isNight ? ' (a moody night shot: +25%)' : '';
  const pay = Math.round(job.pay * (G.isNight ? 1.25 : 1));
  G.money += pay; W.photos++; SFX.cash();
  UI.notify(`📷 Shot filed from your phone to Revista Esmeralda: <b>+${money(pay)}</b>${night}. More work at the photo desk in Puerto Pescador.`, 6000);
  job = null; G.waypoint = null;
  G.save && G.save();
}
function photoDesk() {
  menu('REVISTA ESMERALDA', 'TRAVEL • CULTURE • THE ISLAND', [
    { name: job ? `Current assignment: ${job.name}` : 'Take a photo assignment', note: job ? 'press E at the spot to shoot it' : 'a landmark somewhere on the island', price: 0, kind: 'custom', buy: () => (job ? (G.waypoint = [job.x, job.z], UI.notify('Waypoint set.'), false) : takeJob()) },
    { name: job ? 'Swap for a different assignment' : 'What do you buy?', price: 0, kind: 'custom', buy: () => (job ? takeJob() : (UI.notify('Editor: "Landmarks, the hidden corners only locals know, and underwater shots from the divers. Night shots pay a bit extra."', 7000), false)) },
    { name: `Sell underwater photos (${W.uwPhotos})`, price: 0, tag: W.uwPhotos ? money(W.uwPhotos * 150) : '—', kind: 'custom', buy: () => { if (!W.uwPhotos) { UI.notify('No underwater photos yet. Dive with a camera at the buoys.'); return false; } const v = W.uwPhotos * 150; G.money += v; W.uwPhotos = 0; SFX.cash(); UI.notify(`Sold for <b>${money(v)}</b>.`); return false; } },
    { name: 'Hidden places', note: `${W.found.length}/${HIDDEN.length} found`, price: 0, kind: 'custom', buy: () => { UI.notify(W.found.length ? `Found: ${HIDDEN.filter((h) => found(h.id)).map((h) => h.name).join(', ')}.${W.found.length < HIDDEN.length ? ' The editor smiles: "There are more."' : ' You found them all!'}` : 'Editor: "Locals say there\'s a cave the smugglers used, a waterfall nobody can find, and a hermit up on the mountain."', 8000); return false; } },
  ], S.photoKiosk, { greet: [] });
}
// the fort museum buys doubloons
function doubloonDesk() {
  if (!W.doubloons) return null;
  return { name: `Sell ${W.doubloons} Spanish doubloon${W.doubloons > 1 ? 's' : ''} to the fort museum`, price: 0, tag: money(W.doubloons * 2500), kind: 'custom', buy: () => { const v = W.doubloons * 2500; G.money += v; W.doubloons = 0; SFX.cash(); UI.notify(`The curator is delighted: <b>+${money(v)}</b>.`); return false; } };
}

// ------------------------------------------------------------------ hidden places
const hBlips = {};
function markFound(h, quiet) {
  if (hBlips[h.id]) return;
  hBlips[h.id] = { x: h.x, z: h.z, c: '#b48cff', r: 3 };
  (G.blips || (G.blips = [])).push(hBlips[h.id]);
  if (!quiet) {
    G.money += h.reward; SFX.cash();
    UI.notify(`🗝️ <b>Hidden place discovered: ${h.name}</b>. ${h.blurb[0].toUpperCase() + h.blurb.slice(1)}. <b>+${money(h.reward)}</b> (${W.found.length}/${HIDDEN.length})`, 8000);
  }
}
let hT = 0;
function updateHidden(dt) {
  hT -= dt; if (hT > 0) return; hT = 0.5;
  const pp = ppos();
  if (pp.x > -380 || pp.z > 60) return;   // nowhere near Esmeralda
  for (const h of HIDDEN) if (!found(h.id) && Math.hypot(pp.x - h.x, pp.z - h.z) < h.r) { W.found.push(h.id); markFound(h); G.save && G.save(); }
}

// ------------------------------------------------------------------ init / update
export function initEsWest() {
  // shops and desks
  kiosk(S.marketKiosk[0], S.marketKiosk[1], 'Mercado de Pescado (fishing)', () => openFishShop(S.marketKiosk, 'Mercado de Pescado'));
  kiosk(S.diveKiosk[0], S.diveKiosk[1], 'Buceo Esmeralda: dive centre', diveCentre);
  kiosk(S.photoKiosk[0], S.photoKiosk[1], 'Revista Esmeralda: photo desk', photoDesk);
  kiosk(S.guardKiosk[0], S.guardKiosk[1], 'Guardacostas: coastal rescue', () => menu('GUARDACOSTAS', 'COASTAL RESCUE • PUERTO PESCADOR', [
    { name: rescue ? 'End your rescue shift' : 'Start a rescue shift', note: rescue ? `${rescue.n} rescued so far` : 'take the launch, answer mayday calls round the island', price: 0, kind: 'custom', buy: () => (rescue ? (UI.closeMenu(), endShift(), true) : startShift()) },
    { name: 'Rescue record', note: `${W.rescues} people pulled out of the sea`, price: 0, kind: 'custom', buy: () => false },
  ], S.guardKiosk, { greet: [] }));
  // the fort museum: an extra desk by the fort for doubloons
  if (ES_SPOTS.fort) kiosk(ES_SPOTS.fort[0] + 3, ES_SPOTS.fort[1], 'Fort museum: curator', () => { const d = doubloonDesk(); menu('FORTALEZA DEL CORAL', 'MUSEUM CURATOR', d ? [d] : [{ name: 'Curator: "Bring me any Spanish gold you find on the reefs."', price: 0, kind: 'custom', buy: () => false }], [ES_SPOTS.fort[0] + 3, ES_SPOTS.fort[1]], { greet: [] }); }, 2.2);
  // dive buoys and the photo target are kiosks that only show when they apply
  for (const d of DIVE_SITES) kiosk(d.x, d.z, `🤿 Dive: ${d.name}`, () => dive(d), 7, () => !d.hidden || found(d.hidden));
  jobKiosk = kiosk(0, 0, '📷 Take the photo for Revista Esmeralda', snap, 9, () => !!job && !P().vehicle);
  // keep the target kiosk where the job is even before the player gets there (the E check uses x/z)
  Object.defineProperty(jobKiosk, 'x', { get: () => (job ? job.x : 1e6), set: () => {} });
  Object.defineProperty(jobKiosk, 'z', { get: () => (job ? job.z : 1e6), set: () => {} });
  (G.blips || (G.blips = [])).push(rBlip);
  // villagers: six fishermen, two vendors, two net menders
  const homes = S.houses.length ? S.houses : [[-1530, -400]];
  for (let i = 0; i < 6; i++) villager('fisher', i, homes[i % homes.length]);
  for (let i = 0; i < 2; i++) villager('vendor', i, homes[(i + 6) % homes.length]);
  for (let i = 0; i < 2; i++) villager('mender', i, homes[(i + 7) % homes.length]);
  // saving
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'esWest', get: () => ({ ...W, diveUntil: Math.max(0, diveUntil - G.time) }), set: (v) => {
    Object.assign(W, { found: [], dives: {}, doubloons: 0, uwPhotos: 0, rescues: 0, photos: 0 }, v || {});
    diveUntil = G.time + (v && v.diveUntil || 0);
    for (const h of HIDDEN) if (found(h.id)) markFound(h, true);
  } });
  G.esWest = W;
  // test handle (console): lets the flows be checked without moving the player
  G.esWestDbg = { villagers, victimSpot, startShift, endShift, takeJob, snap, dive, targets,
    get rescue() { return rescue; }, get job() { return job; }, get boat() { return rBoat; },
    gear: (s) => { diveUntil = G.time + s; }, cool: () => { for (const k in diveCd) delete diveCd[k]; },
    unmark: (id) => { const b = hBlips[id]; if (b) { G.blips.splice(G.blips.indexOf(b), 1); delete hBlips[id]; } } };
}
let animT = 0;
export function updateEsWest(dt) {
  dt = dt || 0.016;
  updateRescue(dt);
  updateHidden(dt);
  // scenery animation only when the camera is near the west of Esmeralda
  const c = G.camera.position;
  if (c.x > -950 || c.x < -1800 || c.z > 0 || c.z < -900) return;
  animT += dt;
  for (const b of G.esFishBoats || []) { b.g.position.y = WATER_Y + 0.15 + Math.sin(animT * 1.3 + b.ph) * 0.12; b.g.rotation.z = Math.sin(animT * 0.9 + b.ph) * 0.04; b.g.rotation.x = Math.sin(animT * 0.7 + b.ph * 2) * 0.025; }
  for (const b of G.esBuoys || []) { b.g.position.y = WATER_Y + Math.sin(animT * 1.6 + b.ph) * 0.15; b.g.rotation.z = Math.sin(animT * 1.1 + b.ph) * 0.12; }
  if (G.esLightBeam) { G.esLightBeam.rotation.y += dt * 0.9; G.esLightBeam.visible = !!G.isNight; }
  if (G.esFall) G.esFall.material.opacity = 0.65 + Math.sin(animT * 9) * 0.08;
  if (G.esEmber) G.esEmber.material.emissiveIntensity = 1.6 + Math.sin(animT * 7) * 0.5 + Math.random() * 0.3;
}
