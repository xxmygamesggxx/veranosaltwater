// The phone (C): map with waypoints, messages with NPC contacts, weather, census, flights,
// bank, garage and settings. Plain DOM; the game keeps running behind it.
import { G, pick, rand, clamp } from './game.js';
import { MAP, minimapCanvas, areaName, groundY, landmass, nodes } from './world.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { WEATHER, gameClock, setWeather } from './weather.js';
import { startJob, deliverCar } from './cars.js';
import { CAR_MODELS } from './vehicle.js';
import { solIn, solDistrict, DISTRICT_NAMES } from './metro.js';

let el, screen, title, lockMouse, app = 'home', ctxApp = null;
const ph = { threads: {}, unread: 0, bank: [], lastMoney: null, textT: 90 };

// vehicles out right now, by kind: on the road (someone at the wheel) and parked / at their stations
function vehicleCensus() {
  const K = [['police', '🚓 Police cars'], ['ambulance', '🚑 Ambulances'], ['fire', '🚒 Fire engines'], ['car', '🚗 Cars'], ['other', '🚚 Tow & service']];
  const c = {}; for (const [k] of K) c[k] = { road: 0, parked: 0 };
  for (const v of G.vehicles) {
    if (v.removed || v.dead) continue;
    const m = v.modelKey;
    const k = m === 'ambulance' ? 'ambulance' : m === 'firetruck' ? 'fire' : (v.police || m === 'police' || m === 'guardia' || m === 'swat') ? 'police' : m === 'tow' ? 'other' : 'car';
    if (v.driver && !v.parked) c[k].road++; else c[k].parked++;
  }
  const rows = K.map(([k, n]) => `<div style="display:flex;justify-content:space-between;padding:3px 0"><span>${n}</span><span><b>${c[k].road}</b> on the road <span class="mute">• ${c[k].parked} parked</span></span></div>`).join('');
  return `<div class="card"><div class="mute" style="margin-bottom:4px">VEHICLES ACROSS THE ISLES RIGHT NOW</div>${rows}</div>`;
}// ------------------------------------------------------------------ census: districts measured from the map itself
const DENSITY = {   // people per km², scaled up so the islands read like a real county
  Downtown: 21000, 'Midtown North': 14000, Southside: 12500, 'Old Town': 9500, Westgate: 8200, 'Harbor Row': 6100, Marina: 7300,
  'Saltwater Island': 3600, 'Verano International': 380, 'Sawgrass Landing': 2100, 'Sawgrass Airstrip': 60, 'The Everglades': 22,
  'Coral Beach': 950, 'Westgate Beach': 640,
  // Gran Solana
  'Downtown Solana': 19000, 'Financial District': 16000, 'Las Torres': 13500, 'Gran Bazaar': 11000, 'Solana Waterfront': 9000, 'Hotel Row': 8000,
  Westwood: 7000, 'Palm Gardens': 6500, 'Circuit District': 5200, 'Commerce Park': 4200, 'Costa Dorada': 3800, 'Monument Plaza': 2500,
  'Playa Marina': 1800, 'Gran Playa': 1200, 'Solana Cruise Terminal': 900, 'Solana Motor Circuit': 150, 'Solana National Park': 12, 'Mesa del Salto': 8,
  'Puerto Ceniza': 11000, 'Aeropuerto Ceniza': 300, 'Cayo Ceniza': 260, 'Volcán Ceniza': 15, 'La Selva': 40, 'Faro del Sur': 30, "Smuggler's Cove": 5,
  // Isla Esmeralda
  'Costa Esmeralda': 9800, 'Puerto Real': 12000, 'Villa Esmeralda': 8200, 'Esmeralda Harbor': 2400, 'Playa Esmeralda': 1400, 'Aeropuerto Esmeralda': 240,
  'Esmeralda Golf Club': 70, 'Isla Esmeralda': 160, 'Bosque Esmeralda': 25, 'Fortaleza del Coral': 20, 'Cerro Esmeralda': 6,
  'Universidad de Esmeralda': 5200, 'Plaza Las Palmas': 1500, 'Estadio Esmeralda': 400, 'Pista Esmeralda': 120, 'Campamento La Ceiba': 30,
  // Isla Boreal
  'Puerto Aurora': 38000, 'Bahía Aurora': 2500, 'Terminal de Contenedores': 900, 'Terminal de Ferris Aurora': 300, 'Villa Nieve': 1800, 'Estación Pico Boreal': 600, 'Pico Boreal': 15, 'Mirador Boreal': 40, 'Lago Escarcha': 5, 'Laguna Azul': 5, 'Bosque Boreal': 60, 'Isla Boreal': 120, 'Estrecho Boreal': 0, 'Mar Boreal': 0, 'Fosa Boreal': 0, 'Oceanario Boreal': 60,
  // Isla Maravilla (the theme park; mostly visitors and staff, the hotels' guests)
  'Parque Maravilla': 900, 'Entrada Parque Maravilla': 1500, 'Plaza Central': 2200, 'Velocity Strip': 400, 'Tierra Salvaje': 900, 'Costa Coloso': 700, 'Río Salvaje': 600, 'Pequeña Maravilla': 1100, 'Ojo de la Tormenta': 300, 'Puertas de Maravilla': 1800, 'Playa Faro': 700, 'Playa Poniente': 60, 'Isla Maravilla': 40,
  'Cueva de los Murciélagos': 2,
  // Ciudad Celeste
  'Celeste Downtown': 26000, 'Celeste Heights': 15500, 'Celeste West End': 14000, 'Marina Celeste': 12500, 'Celeste Gate': 9000, 'Torre Celeste Plaza': 3200, 'Celeste Promenade': 1500,
  'Celeste Sky Port': 450,
  'Puerto Pescador': 1800,
};
let districts = null;
function measureDistricts() {
  const acc = {};
  const step = 8;
  for (let x = MAP.x0; x < MAP.x1; x += step) for (let z = MAP.z0; z < MAP.z1; z += step) {
    if (!landmass(x, z)) continue;
    let n = areaName(x, z);
    // towers, the falls and the show cave count toward the Gran Solana district they stand in
    if (!(n in DENSITY) && solIn(x, z) && z > 120) n = DISTRICT_NAMES[solDistrict(x, z)];
    if (!(n in DENSITY)) continue;
    const a = acc[n] || (acc[n] = { name: n, cells: 0, sx: 0, sz: 0, isl: {} });
    a.cells++; a.sx += x; a.sz += z;
    const ik = islandOf(x, z); a.isl[ik] = (a.isl[ik] || 0) + 1;
  }
  districts = Object.values(acc).map((a) => {
    const km2 = (a.cells * step * step) / 1e6;
    const island = Object.entries(a.isl).sort((p, q) => q[1] - p[1])[0][0];
    return { name: a.name, km2, cx: a.sx / a.cells, cz: a.sz / a.cells, island, base: Math.round(km2 * DENSITY[a.name] * 60 / 10) * 10 };
  }).sort((a, b) => b.base - a.base);
}
// ------------------------------------------------------------------ census by island
// landmass ids: 1 mainland, 2 Saltwater Island, 3 airport island, 4 the glades, 5 Westgate Beach, 6 piers and decks,
// 7 Cayo Ceniza, 8 Gran Solana, 9 Isla Esmeralda, 10 Ciudad Celeste, 11 Celeste Sky Port, 12 Isla Boreal, 13 Isla Maravilla
const ISLANDS = [
  { k: 'ml', name: 'Verano Mainland', ic: '🏙️', lm: [1, 5] }, { k: 'sol', name: 'Gran Solana', ic: '🌆', lm: [8] },
  { k: 'ce', name: 'Ciudad Celeste', ic: '🗼', lm: [10, 11] }, { k: 'es', name: 'Isla Esmeralda', ic: '🏝️', lm: [9] },
  { k: 'il', name: 'Saltwater Island', ic: '⚓', lm: [2] }, { k: 'cz', name: 'Cayo Ceniza', ic: '🌋', lm: [7] },
  { k: 'gl', name: 'Sawgrass Key', ic: '🐊', lm: [4] }, { k: 'al', name: 'Verano International', ic: '✈️', lm: [3] },
  { k: 'bo', name: 'Isla Boreal', ic: '🏔️', lm: [12] },
  { k: 'pk', name: 'Isla Maravilla', ic: '🎢', lm: [13] },
];
const LM_ISLAND = {}; for (const i of ISLANDS) for (const m of i.lm) LM_ISLAND[m] = i.k;
// piers and decks (6) belong to whatever island is nearest: look a little inland
function islandOf(x, z) {
  const m = landmass(x, z);
  if (LM_ISLAND[m]) return LM_ISLAND[m];
  for (let r = 10; r <= 80; r += 10) for (let a = 0; a < 6.28; a += 0.785) { const k = LM_ISLAND[landmass(x + Math.cos(a) * r, z + Math.sin(a) * r)]; if (k) return k; }
  return 'ml';
}
function islandCensus() {
  const S = {}; for (const i of ISLANDS) S[i.k] = { pop: 0, km2: 0, n: 0, out: 0, res: 0, cars: 0, cops: 0, top: null };
  for (const d of districts) { const s = S[d.island]; if (!s) continue; const p = population(d); s.pop += p; s.km2 += d.km2; s.n++; if (!s.top || p > s.top[1]) s.top = [d.name, p]; }
  for (const p of G.people) {
    if (p.dead || p.removed || p.kind === 'player') continue;
    const s = S[islandOf(p.pos.x, p.pos.z)]; if (!s) continue;
    s.out++; if (p.resident) s.res++;
  }
  for (const v of G.vehicles) {
    if (v.removed || v.dead || !v.driver || v.parked) continue;
    const s = S[islandOf(v.pos.x, v.pos.z)]; if (!s) continue;
    if (v.police || v.modelKey === 'police' || v.modelKey === 'guardia') s.cops++; else s.cars++;
  }
  const list = ISLANDS.filter((i) => S[i.k].n).sort((a, b) => S[b.k].pop - S[a.k].pop);
  const max = Math.max(...list.map((i) => S[i.k].pop));
  return `<div class="mute" style="margin:4px 2px">ISLANDS</div>${list.map((i) => { const s = S[i.k]; return `<div class="card" style="padding:8px 12px">
      <div style="display:flex;justify-content:space-between"><b>${i.ic} ${i.name}</b><span>${s.pop.toLocaleString()}</span></div>
      <div class="bar2"><div style="width:${(s.pop / max * 100).toFixed(1)}%"></div></div>
      <div class="mute">${s.km2.toFixed(2)} km² • ${Math.round(s.pop / Math.max(s.km2 * 60, 0.01)).toLocaleString()}/km² • ${s.n} district${s.n > 1 ? 's' : ''}${s.top ? ` • biggest: ${s.top[0]}` : ''}</div>
      <div class="mute">🚶 ${s.out} out now${s.res ? ` (${s.res} residents)` : ''} • 🚗 ${s.cars} car${s.cars === 1 ? '' : 's'} driving • 🚓 ${s.cops} police on patrol</div></div>`; }).join('')}
    <div class="mute" style="margin:4px 2px">DISTRICTS</div>`;
}

// ------------------------------------------------------------------ contacts
const CONTACTS = [
  { id: 'dez', name: 'Dez', role: 'Fixer', color: '#c0392b', hello: 'You looking for work? I always got something.' },
  { id: 'marco', name: 'Marco', role: 'Mechanic', color: '#d4820f', hello: 'Marco\'s Garage. Need your ride brought over? I deliver.' },
  { id: 'reyes', name: 'Officer Reyes', role: '"Friend" on the force', color: '#1d3e8a', hello: 'Don\'t text this number unless you got cash.' },
  { id: 'cab', name: 'Verano Cabs', role: 'Taxi', color: '#e0b020', hello: 'Verano Cabs! Drop a waypoint on your map and we\'ll take you there.' },
  { id: 'mom', name: 'Mom', role: 'Family', color: '#8e44ad', hello: 'Are you eating? You never call.' },
  { id: 'tina', name: 'Tina', role: 'Friend', color: '#16a085', hello: 'heyyy you coming to the beach this weekend??' },
  { id: 'lou', name: 'Big Lou', role: 'Gator Bait Bar', color: '#2d7d46', hello: 'Bar\'s open. Gators are out tonight, watch your ankles.' },
];
const contact = (id) => CONTACTS.find((c) => c.id === id);
function thread(id) { return ph.threads[id] || (ph.threads[id] = { msgs: [{ me: false, text: contact(id).hello, t: G.time }], unread: 0 }); }
function receive(id, text, notifyToo = true) {
  const t = thread(id);
  t.msgs.push({ me: false, text, t: G.time });
  if (!(app === 'thread' && ctxApp === id && isOpen())) {
    t.unread++;
    if (notifyToo) { UI.notify(`📱 <b>${contact(id).name}</b>: ${text}`, 5000); SFX.tone && SFX.tone(1046, 0.08, 0.15, 'sine'); }
  }
  render();
}
function send(id, text) { thread(id).msgs.push({ me: true, text, t: G.time }); render(); }
const later = (ms, fn) => setTimeout(fn, ms);

// other modules plug in here: extra contacts, extra replies per contact, extra apps
const EXTRA_REPLIES = {}, APP_BINDS = {};
export const phoneAPI = {
  receive: (id, text, notifyToo = true) => receive(id, text, notifyToo),
  addContact(c) { if (!contact(c.id)) CONTACTS.push(c); },
  addReplies(id, fn) { (EXTRA_REPLIES[id] || (EXTRA_REPLIES[id] = [])).push(fn); },
  addApp(app, view, bind) { if (!APPS.find((a) => a.id === app.id)) APPS.push(app); VIEWS[app.id] = view; if (bind) APP_BINDS[app.id] = bind; },
  refresh: () => render(),
  go: (a) => go(a),
  current: () => app,
  app: (id) => APPS.find((a) => a.id === id),
  isOpen: () => isOpen(),
  close: () => close(),
};
function replies(id) {
  const extra = (EXTRA_REPLIES[id] || []).flatMap((f) => f() || []);
  return [...extra, ...baseReplies(id)];
}
// reply options per contact: [label, handler]
function baseReplies(id) {
  const P = G.player;
  switch (id) {
    case 'dez': return [
      ['Got a hit for me?', () => {
        if (G.bounty && !G.bounty.target.dead) { later(900, () => receive('dez', `You already got a name. ${G.bounty.target.name}. Red dot on your map.`)); return; }
        const pp = P.vehicle ? P.vehicle.pos : P.pos;
        const cands = G.people.filter((p) => p.kind === 'ped' && !p.dead && !p.removed && !p.vehicle && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) > 40);
        if (!cands.length) { later(900, () => receive('dez', 'Streets are quiet. Hit me up later.')); return; }
        const target = pick(cands), reward = Math.round(rand(2, 5)) * 1000;
        target.name = target.name || pick(['Rico', 'Danny V', 'Slim', 'Carla M', 'Teddy', 'Nico', 'Jules']);
        G.bounty = { target, reward };
        later(1200, () => receive('dez', `Somebody wants ${target.name} gone. $${reward.toLocaleString()} when it's done. I marked them red on your map.`));
      }],
      ['Need a courier run', () => { later(800, () => { receive('dez', 'Package needs moving. Check your HUD.'); if (!G.job) startJob(); }); }],
      ['Any tips?', () => later(900, () => receive('dez', pick([
        'Armored trucks run fat on Harbor Row. Just saying.',
        'Hangars at the airport ain\'t locked. Planes, helis, take your pick.',
        'Gun shop clerk keeps the rifles behind the counter. Bring cash or bring trouble.',
        'Cops lose interest if you get out of sight long enough. Stars blink, you\'re almost clear.',
        'Airboats at Sawgrass can run right over the grass. Cops can\'t follow you in there.',
      ])))],
    ];
    case 'marco': return [
      ['Bring my car to me ($250)', () => later(1000, () => bringCar())],
      ['How much for a tune-up?', () => later(900, () => receive('marco', 'Drive into any QuickFix (W on the map). Engine, armor, nitro, paint. Cheaper than you think.'))],
    ];
    case 'reyes': return [
      [`Make my problem go away${Wanted.stars ? ` ($${(Wanted.stars * 1500).toLocaleString()})` : ''}`, () => later(1300, () => {
        if (!Wanted.stars) { receive('reyes', 'You\'re clean. Don\'t waste my time.'); return; }
        const cost = Wanted.stars * 1500;
        if (G.money < cost) { receive('reyes', `That's $${cost.toLocaleString()}. Come back when you have it.`); return; }
        G.money -= cost; Wanted.clear(false); SFX.cash();
        receive('reyes', 'Done. Your file got... misplaced. Lay low.');
      })],
      ['Where are your guys patrolling?', () => later(900, () => {
        const cops = G.people.filter((p) => p.kind === 'cop' && !p.dead).length;
        receive('reyes', `${cops} units on the street right now. Mostly downtown. Heli's parked at the airport unless you get spicy.`);
      })],
    ];
    case 'cab': return [
      ['Take me to my waypoint', () => later(700, () => taxi())],
      ['Take me to the airport', () => later(700, () => taxi([60, 318]))],
      ['Take me to Coral Beach', () => later(700, () => taxi([40, -636]))],
      ['Take me to Puerto Ceniza', () => later(700, () => taxi([690, 0]))],
    ];
    case 'mom': return [
      ['I\'m fine Ma', () => later(1500, () => receive('mom', pick(['Fine is not an answer. Eat a vegetable.', 'Call your cousin, he got a job at the airport!', 'I saw on the news there was a shootout downtown. That wasn\'t you, right??'])))],
      ['Send money? 🙏', () => later(2000, () => { const amt = 200; G.money += amt; SFX.cash(); receive('mom', `I sent you $${amt}. Don't spend it on cars.`); })],
      ['Love you', () => later(1200, () => receive('mom', '❤️ Wear sunscreen.'))],
    ];
    case 'tina': return [
      ['Yeah! Coral Beach?', () => later(1500, () => receive('tina', 'yesss. rent a board at Swell Surf, the waves are crazy rn 🏄'))],
      ['Busy, sorry', () => later(1500, () => receive('tina', 'ugh always busy. ok 🙄'))],
      ['How\'s the weather there?', () => later(1200, () => receive('tina', `it's ${WEATHER[G.weather.state].name.toLowerCase()} here lol`))],
    ];
    case 'lou': return [
      ['Save me a seat', () => later(1500, () => receive('lou', 'Always. First drink\'s on me if you shoot the gator that keeps eating my customers.'))],
      ['Where\'s good fishing?', () => later(1500, () => receive('lou', 'South end of the glades. Take an airboat from Glades Outfitters.'))],
    ];
  }
  return [];
}
function bringCar() {
  const P = G.player;
  let v = G.myCar && !G.myCar.dead && !G.myCar.removed ? G.myCar : null;
  if (!v && !(G.garage && G.garage.some((e) => !e.wrecked))) { receive('marco', 'You don\'t own a car, chief. Veloce Motors sells \'em.'); return; }
  if (G.money < 250) { receive('marco', 'That\'s $250. You\'re short.'); return; }
  if (P.vehicle) { receive('marco', 'You\'re already driving something. Get out first.'); return; }
  const pp = P.pos;
  let best = null, bd = 140;
  for (const n of nodes) { const d = Math.hypot(n.x - pp.x, n.z - pp.z); if (d < bd && d > 6) { bd = d; best = n; } }
  if (!best) { receive('marco', 'Can\'t get a truck out there. Find a road.'); return; }
  let h = 0;
  if (best.nb.length) { const o = nodes[best.nb[0]]; h = Math.atan2(o.x - best.x, o.z - best.z); }
  const sx = best.x + Math.cos(h) * 3.5, sz = best.z - Math.sin(h) * 3.5;
  const e = (v && G.garage.find((e) => e.model === v.modelKey && !e.wrecked)) || G.garage.find((e) => !e.wrecked);
  if (!e || deliverCar(e, [sx, sz, h]) === false) { receive('marco', 'Couldn\'t get your car out. Try again in a sec.'); return; }
  v = G.myCar;
  G.money -= 250; SFX.cash();
  G.waypoint = [sx, sz];
  receive('marco', `Your ${v ? v.spec.name : 'car'} is parked on the road ${Math.round(bd)} m from you. Waypoint set.`);
}
function taxi(dest) {
  const P = G.player;
  const d0 = dest || G.waypoint;
  if (!d0) { receive('cab', 'Where to? Open your map and tap a spot first.'); return; }
  if (P.vehicle) { receive('cab', 'Our driver can\'t pick you up while you\'re in a vehicle.'); return; }
  if (Wanted.stars) { receive('cab', 'Uh... the police are after you. We don\'t do getaways.'); return; }
  let best = null, bd = Infinity;
  for (const n of nodes) { const d = Math.hypot(n.x - d0[0], n.z - d0[1]); if (d < bd) { bd = d; best = n; } }
  const tx = bd < 40 && best ? best.x : d0[0], tz = bd < 40 && best ? best.z : d0[1];
  if (!landmass(tx, tz)) { receive('cab', 'That spot is in the water, boss.'); return; }
  const dist = Math.hypot(tx - P.pos.x, tz - P.pos.z);
  const fare = Math.round(25 + dist * 0.6);
  if (G.money < fare) { receive('cab', `That fare is $${fare}. You can't cover it.`); return; }
  receive('cab', `Driver's here. $${fare}, ${Math.round(dist)} m. Sit back.`);
  close();
  const fade = document.getElementById('fade');
  fade.style.opacity = 1;
  setTimeout(() => {
    G.money -= fare; SFX.cash();
    P.pos.set(tx, groundY(tx, tz, 20), tz); P.vy = 0;
    if (G.waypoint && Math.hypot(G.waypoint[0] - tx, G.waypoint[1] - tz) < 60) G.waypoint = null;
    fade.style.opacity = 0;
    UI.notify(`Verano Cabs dropped you at <b>${areaName(tx, tz)}</b>. -$${fare}`, 4000);
  }, 1300);
}
// unprompted texts now and then
const RANDOM_TEXTS = [
  ['tina', 'did u see that plane fly under the bridge?? insane'],
  ['dez', 'Heard the cops are short on units in Westgate today.'],
  ['mom', 'Your aunt says hi. She also says you owe her $40.'],
  ['lou', 'Gator got into the parking lot again. Bring a shotgun.'],
  ['marco', 'Got a new nitro kit in. Come by any QuickFix.'],
  ['cab', 'Verano Cabs: 10% off rides to the beach this weekend!'],
  ['tina', 'surf contest at Coral Beach, big tricks = big money'],
  ['reyes', 'Captain\'s on my back. If you\'re gonna do something stupid, do it out of town.'],
];

// ------------------------------------------------------------------ DOM
const CSS = `
#phone { position: fixed; right: 40px; bottom: -640px; width: 320px; height: 610px; background: #0d0f13; border: 3px solid #2b2f36; border-radius: 36px;
  box-shadow: 0 20px 60px #000c, inset 0 0 0 2px #000; transition: bottom .28s cubic-bezier(.2,.9,.3,1.1); z-index: 8; pointer-events: auto; overflow: hidden; font-family: 'Segoe UI', Arial, sans-serif; }
#phone.open { bottom: 40px; }
#phone .bar { display: flex; justify-content: space-between; align-items: center; padding: 12px 22px 4px; font-size: 13px; font-weight: 700; color: #fff; height: 20px; border: 0; background: none; margin: 0; overflow: visible; }
#phone .notch { position: absolute; left: 50%; top: 8px; width: 90px; height: 22px; margin-left: -45px; background: #000; border-radius: 12px; }
#phone .ttl { padding: 6px 18px 8px; font: 800 22px 'Segoe UI'; color: #fff; display: flex; align-items: center; gap: 10px; }
#phone .ttl button { background: #ffffff18; border: 0; color: #fff; border-radius: 12px; padding: 3px 10px; cursor: pointer; font: 700 13px 'Segoe UI'; }
#phone .scr { position: absolute; left: 0; right: 0; top: 76px; bottom: 34px; overflow-y: auto; padding: 0 14px; color: #e8ecf1; }
#phone .scr::-webkit-scrollbar { width: 0; }
#phone .home { position: absolute; left: 50%; bottom: 10px; width: 110px; height: 5px; margin-left: -55px; background: #fff8; border-radius: 3px; cursor: pointer; }
#phone .apps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px 6px; padding-top: 10px; }
#phone .app { text-align: center; cursor: pointer; font-size: 11px; color: #dfe5ec; position: relative; }
#phone .app .ic { width: 54px; height: 54px; border-radius: 15px; margin: 0 auto 5px; display: flex; align-items: center; justify-content: center; font-size: 28px; box-shadow: 0 3px 8px #0008; }
#phone .app .bd { position: absolute; right: 6px; top: -4px; background: #ff3b30; color: #fff; border-radius: 9px; min-width: 18px; height: 18px; font: 700 11px/18px 'Segoe UI'; }
#phone .wall { position: absolute; inset: 0; background: linear-gradient(160deg, #1d4f6e, #0d1b2a 55%, #3b1c32); z-index: -1; }
#phone .card { background: #ffffff10; border-radius: 14px; padding: 10px 12px; margin-bottom: 10px; }
#phone .row { display: flex; align-items: center; gap: 10px; padding: 9px 4px; border-bottom: 1px solid #ffffff12; cursor: pointer; }
#phone .row:hover { background: #ffffff0c; }
#phone .av { width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 800; color: #fff; flex: none; }
#phone .row .nm { font-weight: 700; font-size: 14px; }
#phone .row .pv { font-size: 12px; opacity: .6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 190px; }
#phone .msgs { display: flex; flex-direction: column; gap: 6px; padding-bottom: 8px; }
#phone .msg { max-width: 78%; padding: 7px 11px; border-radius: 16px; font-size: 13px; line-height: 1.3; }
#phone .msg.them { background: #2c3038; align-self: flex-start; border-bottom-left-radius: 4px; }
#phone .msg.me { background: #2f7cf6; align-self: flex-end; border-bottom-right-radius: 4px; }
#phone .rep { display: flex; flex-direction: column; gap: 5px; position: sticky; bottom: 0; background: #0d0f13; padding: 8px 0; }
#phone .rep button, #phone .btn { background: #2f7cf6; color: #fff; border: 0; border-radius: 14px; padding: 7px 12px; font: 600 13px 'Segoe UI'; cursor: pointer; text-align: left; }
#phone .btn.alt { background: #ffffff18; }
#phone canvas { display: block; border-radius: 12px; cursor: crosshair; }
#phone .big { font: 800 46px 'Segoe UI'; }
#phone .mute { opacity: .6; font-size: 12px; }
#phone .bar2 { height: 6px; background: #ffffff14; border-radius: 3px; overflow: hidden; margin-top: 4px; }
#phone .bar2 div { height: 100%; background: linear-gradient(90deg, #3aa0ff, #8f6bff); }
#phone .amt.plus { color: #5be37d; } #phone .amt.minus { color: #ff6b5a; }
`;

const APPS = [
  { id: 'map', name: 'Maps', ic: '🗺️', bg: '#2d8f5a' },
  { id: 'msgs', name: 'Messages', ic: '💬', bg: '#30c25a' },
  { id: 'weather', name: 'Weather', ic: '⛅', bg: '#2f7cf6' },
  { id: 'census', name: 'Census', ic: '👥', bg: '#8f6bff' },
  { id: 'flights', name: 'Flights', ic: '✈️', bg: '#1d5fa8' },
  { id: 'bank', name: 'Bank', ic: '💵', bg: '#1f7a4a' },
  { id: 'garage', name: 'My Stuff', ic: '🚗', bg: '#d4820f' },
  { id: 'jobs', name: 'Jobs', ic: '💼', bg: '#c0392b' },
  { id: 'settings', name: 'Settings', ic: '⚙️', bg: '#5a6270' },
];

export function initPhone(opts) {
  lockMouse = opts.lockMouse;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  el = document.createElement('div'); el.id = 'phone';
  el.innerHTML = `<div class="wall"></div><div class="notch"></div><div class="bar"><span id="phclock">09:00</span><span id="phstat">📶 🔋</span></div>
    <div class="ttl" id="phttl"></div><div class="scr" id="phscr"></div><div class="home" title="Home (Backspace)"></div>`;
  document.body.appendChild(el);
  screen = el.querySelector('#phscr'); title = el.querySelector('#phttl');
  el.querySelector('.home').onclick = () => go('home');
  el.addEventListener('mousedown', (e) => e.stopPropagation());
  measureDistricts();
  addEventListener('keydown', (e) => {
    if (!G.started || G.paused || !G.player || e.repeat) return;
    const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    if (typing && e.code !== 'Escape') return;
    if (e.code === 'KeyC') {
      if (isOpen()) close();
      else if (!G.uiOpen && !G.player.dead) open();
      return;
    }
    if (!isOpen()) return;
    if (e.code === 'Escape') { close(); e.preventDefault(); }
    if (e.code === 'Backspace') { e.preventDefault(); if (app === 'thread') go('msgs'); else go('home'); }
  });
}
export function isOpen() { return !!(el && el.classList.contains('open')); }
function open() {
  el.classList.add('open'); G.phoneOpen = true; G.uiOpen = true;
  if (document.pointerLockElement) document.exitPointerLock();
  G.input.mouseLeft = G.input.mouseRight = false;
  SFX.click(); go(app === 'thread' ? 'thread' : app);
}
function close() {
  el.classList.remove('open'); G.phoneOpen = false; G.uiOpen = !!(G.menuShop || G.dialogPed);
  if (lockMouse) lockMouse();
}
function go(a, ctx) {
  app = a; if (ctx !== undefined) ctxApp = ctx;
  render(true);
}

let mapView = null;
function render(full) {
  if (!el || !isOpen()) return;
  const A = APPS.find((x) => x.id === app);
  if (app === 'map') { if (full) buildMap(); drawMap(); return; }
  const back = app === 'home' ? '' : `<button data-go="${app === 'thread' ? 'msgs' : 'home'}">‹</button>`;
  title.innerHTML = back + (app === 'home' ? `<span style="font-weight:400;font-size:15px;opacity:.8">${WEATHER[G.weather.state].icon} ${tempF()}°F • ${areaName(pp().x, pp().z)}</span>` : app === 'thread' ? contact(ctxApp).name : A.name);
  title.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  const keepScroll = !full ? screen.scrollTop : null;
  screen.innerHTML = VIEWS[app] ? VIEWS[app]() : '';
  screen.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go, b.dataset.ctx));
  if (app === 'thread') {
    screen.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => {
      const r = replies(ctxApp)[+b.dataset.r];
      send(ctxApp, r[0]); r[1]();
    });
    screen.scrollTop = screen.scrollHeight;
  } else if (keepScroll !== null) screen.scrollTop = keepScroll;
  if (app === 'settings') bindSettings();
  if (app === 'jobs') bindJobs();
  if (app === 'census') bindCensus();
  if (APP_BINDS[app]) APP_BINDS[app](screen);
}
const pp = () => (G.player.vehicle ? G.player.vehicle.pos : G.player.pos);
const tempF = () => Math.round(WEATHER[G.weather.state].temp * 9 / 5 + 32 + Math.sin(G.time / 200) * 2);
const esc = (s) => String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
function population(d) { return Math.round(d.base * (1 + 0.004 * Math.sin(G.time / 90 + d.cx)) + G.time * d.base * 2e-6); }

const VIEWS = {
  home() {
    let unread = 0; for (const t of Object.values(ph.threads)) unread += t.unread;
    return `<div class="apps">${APPS.filter((a) => !a.installed || a.installed()).map((a) => `<div class="app" data-go="${a.id}"><div class="ic" style="background:${a.bg || a.color}">${a.ic || a.icon}</div>${a.name}${a.id === 'msgs' && unread ? `<div class="bd">${unread}</div>` : ''}</div>`).join('')}</div>
      <div class="card" style="margin-top:22px"><div class="mute">Cash</div><div style="font:800 26px 'Segoe UI';color:#8fe39a">$${Math.floor(G.money).toLocaleString()}</div>
      <div class="mute" style="margin-top:4px">${Wanted.stars ? `<b style="color:#ff6b5a">WANTED ${'★'.repeat(Wanted.stars)}</b>` : 'No warrants'}${G.bounty && !G.bounty.target.dead ? ` • Hit: <b>${esc(G.bounty.target.name)}</b>` : ''}${G.job ? ' • Courier job active' : ''}</div></div>`;
  },
  msgs() {
    return CONTACTS.map((c) => {
      const t = ph.threads[c.id], last = t ? t.msgs[t.msgs.length - 1] : { text: c.hello };
      return `<div class="row" data-go="thread" data-ctx="${c.id}"><div class="av" style="background:${c.color}">${c.name[0]}</div>
        <div style="flex:1;min-width:0"><div class="nm">${c.name} <span class="mute" style="font-weight:400">${c.role}</span></div><div class="pv">${esc(last.text)}</div></div>
        ${t && t.unread ? `<div class="bd" style="background:#2f7cf6;border-radius:9px;padding:0 6px;font-size:11px;font-weight:700">${t.unread}</div>` : ''}</div>`;
    }).join('');
  },
  thread() {
    const t = thread(ctxApp); t.unread = 0;
    return `<div class="msgs">${t.msgs.map((m) => `<div class="msg ${m.me ? 'me' : 'them'}">${esc(m.text)}</div>`).join('')}</div>
      <div class="rep">${replies(ctxApp).map((r, i) => `<button data-r="${i}">${esc(r[0])}</button>`).join('')}</div>`;
  },
  weather() {
    const W = G.weather, T = WEATHER[W.state], clk = gameClock();
    const fc = W.forecast.slice(0, 5).map((f) => {
      const m = Math.floor(9 * 60 + f.at) % 1440;
      const S = WEATHER[f.state];
      return `<div class="row" style="cursor:default"><div style="width:52px" class="mute">${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}</div><div style="font-size:22px">${S.icon}</div><div style="flex:1">${S.name}</div><b>${Math.round(S.temp * 9 / 5 + 32)}°</b></div>`;
    }).join('');
    return `<div class="card" style="text-align:center"><div class="mute">Verano County • ${clk.text}</div><div style="font-size:60px">${T.icon}</div>
      <div class="big">${tempF()}°F</div><div>${T.name}</div><div class="mute">${Math.round(WEATHER[W.state].temp)}°C • wind ${T.wind} km/h • ${T.rain ? 'rain ' + Math.round(T.rain * 100) + '%' : 'no rain'}</div></div>
      <div class="mute" style="margin:4px 2px">FORECAST</div><div class="card" style="padding:2px 10px">${fc}</div>
      <div class="mute" style="margin:4px 2px 12px">Waves at Coral Beach: ${W.state === 'storm' ? 'dangerous 🌊🌊🌊' : W.state === 'rain' || W.state === 'cloudy' ? 'good 🌊🌊' : 'clean 🌊'}</div>`;
  },
  census() {
    const live = {};
    let liveTotal = 0;
    for (const p of G.people) { if (p.dead || p.removed || p.kind === 'player') continue; const n = areaName(p.pos.x, p.pos.z); live[n] = (live[n] || 0) + 1; liveTotal++; }
    const tot = districts.reduce((s, d) => s + population(d), 0);
    const max = Math.max(...districts.map((d) => population(d)));
    return `<div class="card"><div class="mute">THE VERANO ISLES • national census</div><div class="big" style="font-size:34px">${tot.toLocaleString()}</div>
        <div class="mute">${districts.length} districts on ${new Set(districts.map((d) => d.island)).size} islands • ${liveTotal} people out on the streets</div><div class="mute" style="margin-top:4px">📍 Tap a district to pin it on your map</div></div>
      ${vehicleCensus()}
      ${islandCensus()}
      ${districts.map((d, i) => `<div class="card" data-ci="${i}" style="padding:8px 12px;cursor:pointer"><div style="display:flex;justify-content:space-between"><b>${G.waypoint && G.waypoint[0] === d.cx && G.waypoint[1] === d.cz ? '📍 ' : ''}${d.name}</b><span>${population(d).toLocaleString()}</span></div>
        <div class="bar2"><div style="width:${(population(d) / max * 100).toFixed(1)}%"></div></div>
        <div class="mute">${d.km2.toFixed(2)} km² • ${DENSITY[d.name].toLocaleString()}/km² • live: ${live[d.name] || 0}</div></div>`).join('')}`;
  },
  flights() {
    const AF = G.AIRFIELDS;
    const rows = (G.flights || []).map((fl) => {
      const s = fl.status();
      return `<div class="card"><div style="display:flex;justify-content:space-between"><b>${fl.num}</b><b style="color:${s.text === 'BOARDING' ? '#5be37d' : s.text === 'FINAL CALL' ? '#ff6b4a' : '#f0c419'}">${s.text}</b></div>
        <div style="font-size:18px;margin:4px 0">${AF[s.from].code} ✈ ${AF[s.to].code}</div><div class="mute">${AF[s.from].name} → ${AF[s.to].name}${s.eta !== '--' ? ` • departs in ${s.eta}` : ''}</div></div>`;
    }).join('');
    const intl = (G.airliners || []).map((j) => {
      const s = j.status();
      return `<div class="card"><div style="display:flex;justify-content:space-between"><b>${j.num} <span class="mute" style="font-weight:400">${j.al.name}</span></b><b style="color:${s.text === 'LANDING' || s.text === 'BOARDING' ? '#5be37d' : s.text === 'FINAL CALL' ? '#ff6b4a' : '#f0c419'}">${s.text}</b></div>
        <div class="mute">${j.ap ? j.ap.code + ' • ' : ''}${s.from} → ${s.to}${s.eta ? ' • ' + s.eta : ''}</div></div>`;
    }).join('');
    return `${rows}${intl ? `<div class="mute" style="margin:4px 2px">INTERNATIONAL • Verano International (VRI) &amp; Celeste Sky Port (CSP)</div>${intl}` : ''}<div class="card"><b>How to fly</b><div class="mute" style="margin-top:4px">Buy a ticket ($150) at the blue kiosks in the terminal, then board at the gate. Charters ($900) leave right away. Or steal something from the hangars.</div></div>`;
  },
  bank() {
    return `<div class="card"><div class="mute">Checking • Verano Federal</div><div class="big" style="font-size:36px;color:#8fe39a">$${Math.floor(G.money).toLocaleString()}</div></div>
      <div class="mute" style="margin:4px 2px">RECENT ACTIVITY</div>
      <div class="card" style="padding:2px 10px">${ph.bank.length ? ph.bank.slice().reverse().slice(0, 25).map((b) => `<div class="row" style="cursor:default"><div style="flex:1">${b.what}<div class="mute">${b.when}</div></div><b class="amt ${b.amt > 0 ? 'plus' : 'minus'}">${b.amt > 0 ? '+' : '-'}$${Math.abs(b.amt).toLocaleString()}</b></div>`).join('') : '<div class="mute" style="padding:10px 0">No transactions yet.</div>'}</div>`;
  },
  garage() {
    const P = G.player;
    const cars = (G.garage || []).map((e) => `<div class="row" style="cursor:default"><div style="font-size:22px">🚗</div><div style="flex:1">${CAR_MODELS[e.model] ? CAR_MODELS[e.model].name : e.model}<div class="mute">${e.wrecked ? 'wrecked' : G.myCar && G.myCar.modelKey === e.model ? 'out on the street' : 'in storage'}</div></div></div>`).join('');
    const boats = (G.boats || []).filter((b) => b.owned && !b.dead).map((b) => `<div class="row" style="cursor:default"><div style="font-size:22px">${b.standing ? '🏄' : '🚤'}</div><div style="flex:1">${b.spec.name}<div class="mute">${areaName(b.pos.x, b.pos.z)}</div></div></div>`).join('');
    const guns = [...(P.owned || [])].map((w) => `<span class="card" style="display:inline-block;padding:4px 10px;margin:0 4px 6px 0">${w}</span>`).join('');
    return `<div class="mute" style="margin:2px">CARS</div><div class="card" style="padding:2px 10px">${cars || '<div class="mute" style="padding:8px 0">None yet. Veloce Motors (V on the map).</div>'}</div>
      <button class="btn" data-go="thread" data-ctx="marco" style="width:100%;margin-bottom:12px">📞 Ask Marco to bring my car</button>
      <div class="mute" style="margin:2px">BOATS</div><div class="card" style="padding:2px 10px">${boats || '<div class="mute" style="padding:8px 0">None. Marinas at Westgate Beach, Coral Beach and Sawgrass.</div>'}</div>
      <div class="mute" style="margin:2px">WEAPONS</div><div>${guns || '<span class="mute">Just your fists.</span>'}</div>`;
  },
  jobs() {
    return `<div class="card"><b>📦 Courier</b><div class="mute">Pick up a package and deliver it before the timer runs out.</div><button class="btn" id="jbcour" style="margin-top:8px">${G.job ? 'Quit current delivery' : 'Start a delivery'}</button></div>
      <div class="card"><b>🎯 Hit contracts</b><div class="mute">${G.bounty && !G.bounty.target.dead ? `Target: <b>${esc(G.bounty.target.name)}</b> ($${G.bounty.reward.toLocaleString()}) — red dot on your map.` : 'Dez hands these out.'}</div><button class="btn" data-go="thread" data-ctx="dez" style="margin-top:8px">Text Dez</button></div>
      <div class="card"><b>🏄 Surf contest</b><div class="mute">Ride waves at Coral Beach. Tricks (Space) score extra. Your score is paid out when the ride ends.</div><button class="btn alt" id="jbsurf" style="margin-top:8px">Set waypoint to Swell Surf Co.</button></div>`;
  },
  settings() {
    const tg = (id, on, label) => `<div class="row" id="${id}"><div style="flex:1">${label}</div><b style="color:${on ? '#5be37d' : '#888'}">${on ? 'ON' : 'OFF'}</b></div>`;
    return `<div class="card" style="padding:2px 10px">${tg('stvoice', UI.voiceOn, 'NPC voices')}${tg('stshift', G.shiftLock, 'Shift lock')}</div>
      <div class="card"><b>Controls</b><div class="mute" style="margin-top:4px;line-height:1.5">C phone • Tab (hold) weapon wheel • I inventory<br>E enter / use • T talk • J courier<br>Planes: W/S throttle, mouse/arrows pitch, A/D roll<br>Helis: Space up, Shift down, W/S tilt, A/D yaw<br>Boats: W/S, A/D • Surf: face the beach as a wave comes</div></div>
      <div class="mute">Saltwater OS 2.0</div>`;
  },
};
function bindSettings() {
  const v = screen.querySelector('#stvoice'); if (v) v.onclick = () => { UI.voiceOn = !UI.voiceOn; if (!UI.voiceOn && window.speechSynthesis) speechSynthesis.cancel(); render(); };
  const s = screen.querySelector('#stshift'); if (s) s.onclick = () => { G.toggleShiftLock && G.toggleShiftLock(); render(); };
}
function bindCensus() {
  screen.querySelectorAll('[data-ci]').forEach((c) => c.onclick = () => {
    const d = districts[+c.dataset.ci]; if (!d) return;
    G.waypoint = [d.cx, d.cz];
    const r = Math.sqrt(d.km2 || 0.5) * 1000;
    mapView = { cx: d.cx, cz: d.cz, s: Math.max(0.35, Math.min(1.6, 180 / r)) };
    UI.notify(`📍 Pinned <b>${esc(d.name)}</b> on your map`);
    go('map');
  });
}
function bindJobs() {
  const c = screen.querySelector('#jbcour');
  if (c) c.onclick = () => { if (G.job) { G.job.t = 0; } else startJob(); setTimeout(render, 50); };
  const s = screen.querySelector('#jbsurf');
  if (s) s.onclick = () => { G.waypoint = [-60, -648]; UI.notify('Waypoint set: <b>Swell Surf Co.</b>, Coral Beach'); };
}

// ------------------------------------------------------------------ map app
let mcv, mctx, drag = null;
function buildMap() {
  title.innerHTML = '<button data-go="home">‹</button>Maps <button id="mpc" style="margin-left:auto">◎</button><button id="mpx">✕ pin</button>';
  title.querySelector('[data-go]').onclick = () => go('home');
  screen.innerHTML = '<canvas id="phmap" width="292" height="436"></canvas><div class="mute" id="mpinfo" style="margin-top:6px;text-align:center">Tap to drop a waypoint • scroll to zoom • drag to move</div>';
  mcv = screen.querySelector('#phmap'); mctx = mcv.getContext('2d');
  if (!mapView) mapView = { cx: pp().x, cz: pp().z, s: 0.55 };
  title.querySelector('#mpc').onclick = () => { mapView.cx = pp().x; mapView.cz = pp().z; drawMap(); };
  title.querySelector('#mpx').onclick = () => { G.waypoint = null; drawMap(); };
  mcv.onwheel = (e) => { e.preventDefault(); mapView.s = clamp(mapView.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 0.22, 4); drawMap(); };
  mcv.onmousedown = (e) => { drag = { x: e.offsetX, y: e.offsetY, cx: mapView.cx, cz: mapView.cz, moved: false }; };
  mcv.onmousemove = (e) => {
    if (drag && (e.buttons & 1)) {
      const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      mapView.cx = drag.cx - dx / mapView.s; mapView.cz = drag.cz - dy / mapView.s; drawMap();
    }
    const [wx, wz] = toWorldMap(e.offsetX, e.offsetY);
    const info = screen.querySelector('#mpinfo'); if (info) info.textContent = `${areaName(wx, wz)} • ${Math.round(Math.hypot(wx - pp().x, wz - pp().z))} m away`;
  };
  mcv.onmouseup = (e) => {
    if (drag && !drag.moved) {
      const [wx, wz] = toWorldMap(e.offsetX, e.offsetY);
      if (G.waypoint && Math.hypot(G.waypoint[0] - wx, G.waypoint[1] - wz) < 12 / mapView.s) G.waypoint = null;
      else { G.waypoint = [wx, wz]; SFX.click(); }
      drawMap();
    }
    drag = null;
  };
}
function toWorldMap(sx, sy) { return [mapView.cx + (sx - mcv.width / 2) / mapView.s, mapView.cz + (sy - mcv.height / 2) / mapView.s]; }
function drawMap() {
  if (!mctx) return;
  const c = mctx, Wd = mcv.width, Ht = mcv.height, v = mapView;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#2a5b78'; c.fillRect(0, 0, Wd, Ht);
  // world -> screen: (x - cx) * s + W/2 ; minimap canvas is world * MAP.s from (x0, z0)
  const k = v.s / MAP.s;
  c.setTransform(k, 0, 0, k, Wd / 2 - (v.cx - MAP.x0) * v.s, Ht / 2 - (v.cz - MAP.z0) * v.s);
  c.imageSmoothingEnabled = true;
  c.drawImage(minimapCanvas, 0, 0);
  if (G.mapRects) for (const r of G.mapRects) { c.fillStyle = r.c; c.fillRect((r.x0 - MAP.x0) * MAP.s, (r.z0 - MAP.z0) * MAP.s, r.w * MAP.s, r.d * MAP.s); }
  c.setTransform(1, 0, 0, 1, 0, 0);
  const S = (x, z) => [(x - v.cx) * v.s + Wd / 2, (z - v.cz) * v.s + Ht / 2];
  const label = (x, z, t, bg, r = 8) => { const [a, b] = S(x, z); c.fillStyle = bg; c.beginPath(); c.arc(a, b, r, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = `bold ${r + 2}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, a, b + 0.5); };
  const dot = (x, z, r, col, st) => { const [a, b] = S(x, z); c.beginPath(); c.arc(a, b, r, 0, 7); c.fillStyle = col; c.fill(); if (st) { c.lineWidth = 2; c.strokeStyle = st; c.stroke(); } };
  // district names
  c.font = `600 ${v.s > 0.9 ? 12 : 10}px Segoe UI`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const d of districts) { const [a, b] = S(d.cx, d.cz); c.fillStyle = '#0008'; c.fillText(d.name.toUpperCase(), a + 1, b + 1); c.fillStyle = '#fffd'; c.fillText(d.name.toUpperCase(), a, b); }
  const SL = { gun: ['G', '#c0392b'], burger: ['B', '#2d7d46'], pharmacy: ['+', '#2d7d46'], clothes: ['C', '#2d7d46'], cars: ['V', '#7d3cc8'] };
  for (const s of G.shops) { const [t, col] = SL[s.type] || ['$', '#2d7d46']; label(s.door.out[0], s.door.out[1], t, col); }
  if (G.garages) for (const g of G.garages) label(g.entry[0], g.entry[1], 'W', '#d4820f');
  if (G.landmarks) for (const l of G.landmarks) label(l.x, l.z, l.t, l.c);
  if (G.mapMarks) for (const m of G.mapMarks) label(m.x, m.z, m.t, m.c);
  if (G.AIRFIELDS) for (const f of Object.values(G.AIRFIELDS)) label(f.kiosk[0], f.kiosk[1], '✈', '#1d5fa8', 9);
  if (G.myCar && !G.myCar.dead && !G.myCar.removed && G.player.vehicle !== G.myCar) dot(G.myCar.pos.x, G.myCar.pos.z, 5, '#b06bff', '#fff');
  if (G.blips) for (const bl of G.blips) dot(bl.x, bl.z, (bl.r || 6) + 1, bl.c || '#ffd23f', '#000');
  if (G.job && G.job.target) dot(G.job.target[0], G.job.target[1], 7, '#ffd23f', '#000');
  if (G.bounty && !G.bounty.target.dead) dot(G.bounty.target.pos.x, G.bounty.target.pos.z, 6, '#ff2d2d', '#fff');
  if (G.waypoint) {
    const [a, b] = S(G.waypoint[0], G.waypoint[1]);
    c.fillStyle = '#f1c40f'; c.beginPath(); c.moveTo(a, b); c.arc(a, b - 14, 8, Math.PI * 0.8, Math.PI * 2.2); c.closePath(); c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1.5; c.stroke();
    const [pa, pb] = S(pp().x, pp().z); c.setLineDash([4, 5]); c.strokeStyle = '#f1c40fcc'; c.lineWidth = 2; c.beginPath(); c.moveTo(pa, pb); c.lineTo(a, b); c.stroke(); c.setLineDash([]);
  }
  // player
  const P = G.player, h = P.vehicle ? P.vehicle.heading : P.heading;
  const [px, py] = S(pp().x, pp().z);
  c.save(); c.translate(px, py); c.rotate(Math.atan2(Math.cos(h), Math.sin(h)) + Math.PI / 2);
  c.beginPath(); c.moveTo(0, -9); c.lineTo(7, 7); c.lineTo(0, 3); c.lineTo(-7, 7); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1.5; c.stroke();
  c.restore();
}

// ------------------------------------------------------------------ per-frame
let uiT = 0;
export function updatePhone(dt) {
  if (!el) return;
  // bank log: merge money changes
  if (ph.lastMoney === null) ph.lastMoney = G.money;
  const dm = Math.round(G.money - ph.lastMoney);
  if (dm !== 0) {
    const last = ph.bank[ph.bank.length - 1];
    const what = G.phoneLastReason || (dm > 0 ? 'Deposit' : 'Purchase');
    if (last && G.time - last.t < 1.5 && Math.sign(last.amt) === Math.sign(dm)) { last.amt += dm; last.t = G.time; }
    else ph.bank.push({ amt: dm, what: `${what} • ${areaName(pp().x, pp().z)}`, when: gameClock().text, t: G.time });
    if (ph.bank.length > 60) ph.bank.shift();
    ph.lastMoney = G.money;
  }
  // hit contract
  const B = G.bounty;
  if (B) {
    if (B.target.dead) {
      G.money += B.reward; SFX.cash(); G.bounty = null;
      receive('dez', `Clean work. $${B.reward.toLocaleString()} sent.`);
    } else if (B.target.removed) { G.bounty = null; receive('dez', 'Target skipped town. Forget it.'); }
  }
  // random texts
  ph.textT -= dt;
  if (ph.textT <= 0) { ph.textT = rand(150, 300); const [id, text] = pick(RANDOM_TEXTS); receive(id, text); }
  document.getElementById('phclock') && (document.getElementById('phclock').textContent = gameClock().text);
  if (isOpen()) {
    if (app === 'map') drawMap();
    else if ((uiT -= dt) <= 0 && app !== 'thread' && app !== 'settings' && !(APPS.find((a) => a.id === app) || {}).live) { uiT = 1; render(); }
  }
}
