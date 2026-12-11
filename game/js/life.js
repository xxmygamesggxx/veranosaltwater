// Life on the islands: properties (safehouses + businesses), street races with a leaderboard,
// taxi and ambulance jobs, fishing, a dirt bike trail, and the clothing store (hats, glasses, tattoos, saved outfits).
import * as THREE from 'three';
import { G, rand, pick, randi, clamp } from './game.js';
import { blocks, ringPoint, nearestRingS, nodes, nearestNode, groundY, landmass, isWater, spawnPoints, DECKS } from './world.js';
import { MARINAS } from './islands.js';
import { CZ_SPOTS, CZ_NODES, JUNGLE, VOLCANO } from './ceniza.js';
import { Vehicle, CAR_MODELS } from './vehicle.js';
import { Person } from './people.js';
import { recolor, SHIRTS, PANTS } from './assets.js';
import { setClock, gameClock } from './weather.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { phoneAPI } from './phone.js';
import { menu } from './island.js';

const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const money = (n) => '$' + Math.round(n).toLocaleString();
const fmtT = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

// a sidewalk spot on the block nearest (x, z)
function sidewalk(x, z) {
  let best = null, bd = 1e9;
  for (const b of blocks) {
    if (!b.ring) continue;
    const s = nearestRingS(b, x, z), [px, pz] = ringPoint(b, s), d = Math.hypot(px - x, pz - z);
    if (d < bd) { bd = d; best = [px, pz]; }
  }
  return best || [x, z];
}
// a parking spot on the road next to (x, z)
function curb(x, z) {
  const n = nodes[nearestNode(x, z)], m = nodes[n.nb[0]];
  const len = Math.hypot(m.x - n.x, m.z - n.z) || 1, dx = (m.x - n.x) / len, dz = (m.z - n.z) / len;
  return [n.x + dx * 14 - dz * 4, n.z + dz * 14 + dx * 4, Math.atan2(dx, dz)];
}

// ------------------------------------------------------------------ properties
const PROPS = [
  { id: 'penthouse', name: 'Skyline Penthouse', area: 'Downtown', price: 250000, at: [12, -12], safe: true, blurb: 'Top floor, city views. Safehouse + garage.' },
  { id: 'beach', name: 'Westgate Beach House', area: 'Westgate Beach', price: 140000, at: [-172, 110], safe: true, blurb: 'Sand at the door. Safehouse + garage.' },
  { id: 'shack', name: 'Swamp Shack', area: 'Sawgrass Landing', price: 38000, at: [-60, -330], safe: true, blurb: 'Smells like gator. Safehouse + garage.' },
  { id: 'villa', name: 'Villa Ceniza', area: 'Puerto Ceniza', price: 180000, at: [700, 40], safe: true, blurb: 'Pastel walls, volcano views. Safehouse + garage.' },
  { id: 'tiki', name: 'Tiki Hut Bar', area: 'Coral Beach', price: 90000, at: [52, -642], income: 1800, blurb: 'Business: pays out every 5 minutes.' },
  { id: 'wash', name: 'Suds City Car Wash', area: 'Old Town', price: 120000, at: [-110, 70], income: 2600, blurb: 'Business: pays out every 5 minutes. Free car wash.' },
  { id: 'bar2', name: 'The Rusty Anchor', area: 'Harbor Row', price: 160000, at: [120, -60], income: 3400, blurb: 'Business: dockside bar, pays out every 5 minutes.' },
];
const owned = new Set();
let incomeT = 300;
function propPos(p) {
  if (!p._pos) {
    const lm = landmass(p.at[0], p.at[1]);
    p._pos = lm === 1 || lm === 2 || lm === 7 ? sidewalk(p.at[0], p.at[1]) : p.at;
  }
  return p._pos;
}
function openProperty(p) {
  const [x, z] = propPos(p);
  if (!owned.has(p.id)) {
    menu(p.name, p.area, [
      { name: `Buy ${p.name}`, note: p.blurb, price: p.price, kind: 'custom', buy: () => { owned.add(p.id); refreshMarks(); UI.notify(`🏠 You bought <b>${p.name}</b>!${p.income ? ` It earns ${money(p.income)} every 5 minutes.` : ' Use it to save, sleep and park your car.'}`, 6000); setTimeout(() => UI.closeMenu(), 0); } },
    ], [x, z], { hint: 'Number keys to buy  •  E / Esc to leave' });
    return;
  }
  const items = [];
  if (p.safe) {
    items.push({ name: 'Sleep until morning (saves the game)', price: 0, kind: 'custom', buy: () => { setClock(8); P().health = 100; G.save && G.save(); UI.notify('You wake up at <b>08:00</b>, fully rested. Game saved.'); setTimeout(() => UI.closeMenu(), 0); return false; } });
    items.push({ name: 'Sleep until night', price: 0, kind: 'custom', buy: () => { setClock(21); P().health = 100; G.save && G.save(); UI.notify('You wake up at <b>21:00</b>. The city lights are on.'); setTimeout(() => UI.closeMenu(), 0); return false; } });
    items.push({ name: 'Save game', price: 0, kind: 'custom', buy: () => { G.save && G.save(); UI.notify('Game saved.'); return false; } });
    items.push({ name: 'Garage: bring my car here', price: 0, kind: 'custom', buy: () => {
      const v = G.myCar;
      if (!v || v.dead || v.removed) { UI.notify('No car to bring. Buy one at Veloce Motors.'); return false; }
      if (v.driver) { UI.notify('Someone is in your car.'); return false; }
      const [cx, cz, ch] = curb(x, z);
      v.pos.set(cx, groundY(cx, cz, 10), cz); v.heading = ch; v.vx = v.vz = 0; v.frozen = false; v.root.visible = true;
      UI.notify(`Your <b>${v.spec.name}</b> is parked out front (purple dot).`); return false;
    } });
    items.push({ name: 'Set as respawn point', price: 0, kind: 'custom', buy: () => { G.homeSpawn = [x, z, 0]; UI.notify(`You'll wake up here after being wasted.`); return false; } });
  }
  if (p.income) items.push({ name: `Collect the till (${money(G.tills[p.id] || 0)})`, price: 0, kind: 'custom', buy: () => { const n = G.tills[p.id] || 0; if (!n) { UI.notify('Nothing in the till yet.'); return false; } G.money += n; G.tills[p.id] = 0; SFX.cash(); UI.notify(`Collected <b>${money(n)}</b>.`); return false; } });
  if (p.id === 'wash') items.push({ name: 'Wash + repair my car', price: 0, kind: 'custom', buy: () => { const v = G.myCar; if (v && !v.dead) { v.repair(); UI.notify('Squeaky clean.'); } return false; } });
  menu(p.name, `${p.area} • yours`, items, [x, z]);
}
function refreshMarks() {
  G.mapMarks = (G.mapMarks || []).filter((m) => !m.prop);
  for (const p of PROPS) {
    const [x, z] = propPos(p);
    G.mapMarks.push({ x, z, t: owned.has(p.id) ? (p.income ? '$' : '⌂') : '⌂', c: owned.has(p.id) ? '#27ae60' : '#7f8c8d', prop: true });
  }
}

// ------------------------------------------------------------------ races
const raceMat = new THREE.MeshBasicMaterial({ color: 0x3fd0ff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
const ringGeo = new THREE.TorusGeometry(6, 0.35, 8, 32);
let RACES = [];
function snap(x, z) { const n = nodes[nearestNode(x, z)]; return [n.x, n.z]; }
function buildRaces() {
  const czRing = ['r1', 'r3', 'r5', 'r7', 'r9', 'r11', 'r12'].map((k) => CZ_NODES.find((n) => n.k === k)).filter(Boolean).map((n) => [n.x, n.z]);
  RACES = [
    { id: 'loop', name: 'Downtown Loop', par: 75, prize: 3000, cps: [[0, 0], [150, 0], [150, 150], [-150, 150], [-150, -150], [0, -150], [0, -10]].map(([x, z]) => snap(x, z)) },
    { id: 'bridges', name: 'Three Bridges', par: 110, prize: 6000, cps: [[150, 0], [365, 0], [365, 80], [365, -80], [150, 0], [0, 150], [0, 380], [-150, 380]].map(([x, z]) => snap(x, z)) },
    { id: 'glades', name: 'Glades Sprint', par: 60, prize: 4000, cps: [[0, -150], [0, -300], [0, -450], [0, -600], [120, -636]].map(([x, z]) => snap(x, z)) },
    { id: 'ceniza', name: 'Ceniza Ring', par: 140, prize: 9000, cps: czRing.length > 3 ? czRing.concat([czRing[0]]) : [[700, 0], [900, 0]] },
  ];
  // dirt bike trail: off-road across the volcano's flank (only points on land)
  const trail = [];
  for (let i = 0; i < 9; i++) {
    const a = -0.9 + i * 0.32, r = VOLCANO.r * 0.62 + Math.sin(i * 1.7) * 18;
    const x = VOLCANO.x + Math.cos(a) * r, z = VOLCANO.z + Math.sin(a) * r;
    if (landmass(x, z) === 7) trail.push([x, z]);
  }
  RACES.push({ id: 'trail', name: 'Volcano Dirt Trail', par: 95, prize: 7000, bike: true, cps: trail });
  for (const r of RACES) r.start = r.cps[0];
  // leaderboard: your times + a few rivals so there's something to beat
  const lb = load('saltwater-races', {});
  for (const r of RACES) if (!lb[r.id]) lb[r.id] = [['Rook', r.par * 0.92], ['Vee', r.par * 1.0], ['Moss', r.par * 1.12]].map(([n, t]) => ({ n, t: Math.round(t * 10) / 10 }));
  G.raceBoard = lb;
}
function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } }
function saveBoard() { try { localStorage.setItem('saltwater-races', JSON.stringify(G.raceBoard)); } catch { /* blocked */ } }
let race = null, raceMeshes = [];
function startRace(r) {
  const v = P().vehicle;
  race = { r, i: 1, t: -3, v };
  for (const m of raceMeshes) G.scene.remove(m);
  raceMeshes = r.cps.map(([x, z], i) => {
    const m = new THREE.Mesh(ringGeo, raceMat.clone());
    m.position.set(x, groundY(x, z, 300) + 3.5, z);
    m.visible = i >= 1; G.scene.add(m); return m;
  });
  UI.notify(`🏁 <b>${r.name}</b>: ${r.cps.length - 1} checkpoints. Par ${fmtT(r.par)}.`, 4000);
}
function endRace(ok) {
  const r = race.r, t = race.t;
  for (const m of raceMeshes) G.scene.remove(m);
  raceMeshes = []; race = null;
  hudLine('');
  if (!ok) { UI.notify('Race abandoned.'); return; }
  const board = G.raceBoard[r.id];
  board.push({ n: 'You', t: Math.round(t * 10) / 10 }); board.sort((a, b) => a.t - b.t); board.splice(8);
  saveBoard();
  const place = board.findIndex((e) => e.n === 'You' && Math.abs(e.t - Math.round(t * 10) / 10) < 0.01) + 1;
  const prize = t <= r.par ? r.prize : Math.round(r.prize * 0.25);
  G.money += prize; SFX.cash();
  UI.big(place === 1 ? '1ST PLACE' : `FINISHED #${place}`, place === 1 ? '#ffd23f' : '#3fd0ff'); setTimeout(() => UI.hideBig(), 2500);
  UI.notify(`🏁 <b>${r.name}</b>: ${fmtT(t)} ${t <= r.par ? '(under par!)' : ''}  •  +${money(prize)}  •  Leaderboard in the phone's Races app.`, 7000);
}
function updateRace(dt) {
  const v = P().vehicle;
  if (!race) {
    // start prompt: stop at a start flag in a car (or on a dirt bike for the trail)
    if (!v || v.isAircraft || v.isBoat || G.missions && G.missions.active) return;
    for (const r of RACES) {
      if (Math.hypot(v.pos.x - r.start[0], v.pos.z - r.start[1]) < 9 && (!r.bike || v.isBike)) {
        hudLine(`🏁 <b>${r.name}</b> — press <b>Y</b> to race (par ${fmtT(r.par)})`);
        if (G.input.pressed('KeyY')) startRace(r);
        return;
      }
    }
    if (hudEl && hudEl.dataset.race) hudLine('');
    return;
  }
  if (!v || v !== race.v || v.dead) { endRace(false); return; }
  race.t += dt;
  if (race.t < 0) { v.input.throttle = 0; v.input.brake = 1; hudLine(`<span style="font-size:30px">${Math.ceil(-race.t)}</span>`); return; }
  const [cx, cz] = race.r.cps[race.i];
  hudLine(`🏁 ${race.r.name}  •  ${fmtT(race.t)}  •  checkpoint ${race.i}/${race.r.cps.length - 1}`);
  raceMeshes.forEach((m, i) => { m.visible = i === race.i || i === race.i + 1; m.material.opacity = i === race.i ? 0.55 : 0.18; m.rotation.y = G.time; });
  G.raceTarget = [cx, cz];
  if (Math.hypot(v.pos.x - cx, v.pos.z - cz) < 11) {
    SFX.tone && SFX.tone(1320, 0.08, 0.15, 'square');
    race.i++;
    if (race.i >= race.r.cps.length) { G.raceTarget = null; endRace(true); }
  }
}
let hudEl = null;
function hudLine(html) {
  if (!hudEl) {
    hudEl = document.createElement('div');
    hudEl.style.cssText = 'position:fixed;top:60px;left:50%;transform:translateX(-50%);color:#fff;font:700 16px system-ui,Segoe UI,Arial;text-shadow:0 2px 4px #000;z-index:6;pointer-events:none;text-align:center';
    document.body.appendChild(hudEl);
  }
  hudEl.innerHTML = html; hudEl.dataset.race = html ? '1' : '';
}

// ------------------------------------------------------------------ taxi + ambulance jobs (press K in the right vehicle)
let job = null;
function jobStart(kind) {
  job = { kind, n: 0, earned: 0, stage: 'find', fare: null };
  UI.notify(kind === 'taxi' ? '🚕 <b>On duty.</b> Pick up fares (yellow dot). <b>K</b> to go off duty.' : '🚑 <b>Paramedic on duty.</b> Reach patients (red dot) and rush them to the hospital. <b>K</b> to stop.', 5000);
  nextFare();
}
function jobStop(msg) {
  if (!job) return;
  if (job.fare && job.fare.p && job.fare.p.vehicle) job.fare.p.exitVehicle();
  if (job.fare && job.fare.p) job.fare.p.state = 'idle';
  UI.notify(msg || `Off duty. ${job.n} ${job.kind === 'taxi' ? 'fares' : 'patients'}, ${money(job.earned)} earned.`);
  job = null; G.jobBlip && (G.jobBlip.r = 0); hudLine('');
}
function nextFare() {
  const pp = ppos();
  const cands = G.people.filter((p) => p.kind === 'ped' && !p.dead && !p.vehicle && !p.asleep && p.state === 'walk' && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) > 50 && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) < 260);
  if (!cands.length) { job.stage = 'wait'; job.t = 3; return; }
  const p = pick(cands);
  job.fare = { p };
  job.stage = 'pickup';
  if (job.kind === 'amb') { p.state = 'down'; p.timer = 9999; p.lie = 1; job.t = 60; }
}
function updateJobs(dt) {
  const v = P().vehicle;
  const isTaxi = v && v.modelKey === 'taxi', isAmb = v && v.modelKey === 'ambulance';
  if (!job && (isTaxi || isAmb) && G.input.pressed('KeyK')) { jobStart(isTaxi ? 'taxi' : 'amb'); return; }
  if (!job) return;
  if (G.input.pressed('KeyK')) { jobStop(); return; }
  if (!v || (job.kind === 'taxi' ? !isTaxi : !isAmb)) { jobStop('You left the vehicle. Off duty.'); return; }
  const f = job.fare;
  G.jobTarget = null;
  if (job.stage === 'wait') { job.t -= dt; if (job.t <= 0) nextFare(); return; }
  if (job.kind === 'amb' && job.t !== undefined) {
    job.t -= dt;
    if (job.t <= 0) { if (f && f.p && f.p.vehicle) f.p.exitVehicle(); jobStop(`The patient didn't make it. Shift over: ${job.n} saved, ${money(job.earned)}.`); return; }
  }
  if (!f || !f.p || f.p.dead) { nextFare(); return; }
  const tl = job.kind === 'amb' ? `  •  ⏱ ${Math.ceil(job.t)} s` : '';
  if (job.stage === 'pickup') {
    G.jobTarget = [f.p.pos.x, f.p.pos.z];
    hudLine(`${job.kind === 'taxi' ? '🚕 Pick up the fare' : '🚑 Reach the patient'}${tl}`);
    if (Math.hypot(f.p.pos.x - v.pos.x, f.p.pos.z - v.pos.z) < 7 && v.speed() < 2) {
      if (v.seats[1]) v.seats[1].exitVehicle();
      f.p.state = 'idle'; f.p.lie = 0;
      f.p.enterVehicle(v, 1);
      const pp = v.pos;
      let dest;
      if (job.kind === 'amb') { const h = spawnPoints.hospital || [0, 0]; dest = [h[0], h[1]]; job.t += 20; }
      else {
        const opts = nodes.filter((n) => { const d = Math.hypot(n.x - pp.x, n.z - pp.z); return d > 180 && d < 650; });
        const n = opts.length ? pick(opts) : nodes[0]; dest = [n.x, n.z];
      }
      f.dest = dest; f.dist = Math.hypot(dest[0] - pp.x, dest[1] - pp.z); f.t = 0;
      job.stage = 'drive';
      if (job.kind === 'taxi') f.p.say(pick(['Take me across town, please.', 'In a bit of a hurry!', 'Nice ride. Let\'s go.', 'Airport? No, just kidding. Here.']));
    }
    return;
  }
  if (job.stage === 'drive') {
    f.t += dt;
    G.jobTarget = f.dest;
    hudLine(`${job.kind === 'taxi' ? '🚕 Drive the fare to the yellow dot' : '🚑 Rush to the hospital'}${tl}`);
    if (Math.hypot(f.dest[0] - v.pos.x, f.dest[1] - v.pos.z) < 12 && v.speed() < 3) {
      const base = job.kind === 'taxi' ? 25 + f.dist * 1.1 : 400 + f.dist * 1.5;
      const bonus = Math.max(0, f.dist / 12 - f.t) * 6 * (job.kind === 'amb' ? 2 : 1);
      const pay = Math.round(base + bonus);
      G.money += pay; job.earned += pay; job.n++;
      SFX.cash();
      UI.notify(`${job.kind === 'taxi' ? 'Fare' : 'Patient saved'}: <b>+${money(pay)}</b>${bonus > 10 ? ' (speed bonus!)' : ''}`);
      f.p.exitVehicle(); f.p.state = 'idle';
      if (job.kind === 'amb') { f.p.health = f.p.maxHealth; job.t = undefined; }
      job.fare = null; nextFare();
    }
  }
}

// ------------------------------------------------------------------ fishing (stand on a pier, X to cast)
const FISH = [['Mangrove snapper', 40, 0.3], ['Mullet', 25, 0.25], ['Redfish', 90, 0.15], ['Snook', 140, 0.1], ['Tarpon', 400, 0.06], ['Grouper', 260, 0.06], ['Old boot', 0, 0.05], ['Blue marlin', 1500, 0.015], ['Golden coin pouch', 2500, 0.005]];
let fish = null;
function rollFish() { let r = Math.random() * FISH.reduce((a, f) => a + f[2], 0); for (const f of FISH) { r -= f[2]; if (r <= 0) return f; } return FISH[0]; }
function onDeck() { const p = P(); return !p.vehicle && landmass(p.pos.x, p.pos.z) === 6 && p.pos.y > -0.3; }
function updateFishing(dt) {
  const p = P();
  if (!fish) {
    if (G.hasRod && onDeck() && !G.uiOpen) {
      if (!G.fishHint) { G.fishHint = true; UI.notify('🎣 On a pier with a rod: press <b>X</b> to cast.', 4000); }
      if (G.input.pressed('KeyX')) { fish = { t: rand(3, 9), bite: 0 }; UI.notify('🎣 Cast out... wait for a bite.', 2000); SFX.splash && SFX.splash(10); }
    }
    return;
  }
  if (!onDeck() || p.speed > 1) { fish = null; UI.notify('Reeled in.'); hudLine(''); return; }
  if (fish.bite > 0) {
    fish.bite -= dt;
    hudLine('<span style="color:#ffd23f;font-size:22px">🐟 BITE! Press X!</span>');
    if (G.input.pressed('KeyX')) {
      const f = rollFish();
      if (f[1] > 0) G.fishBag.push({ n: f[0], v: f[1] });
      UI.notify(f[1] ? `🎣 Caught a <b>${f[0]}</b>! Sell it at a fish market (worth ~${money(f[1])}).` : `🎣 You reeled in an ${f[0].toLowerCase()}. Nice.`, 4000);
      SFX.cash();
      fish = null; hudLine(''); return;
    }
    if (fish.bite <= 0) { UI.notify('It got away.'); fish = null; hudLine(''); }
    return;
  }
  fish.t -= dt; hudLine('🎣 fishing...');
  if (fish.t <= 0) { fish.bite = 1.1; SFX.tone && SFX.tone(660, 0.12, 0.2, 'sine'); }
}
function openFishShop(kiosk, title) {
  const p = P();
  const catchList = G.fishBag;
  const total = catchList.reduce((a, f) => a + f.v, 0);
  menu(title, 'bait • tackle • fresh catch', [
    { name: 'Fishing rod', note: 'cast from any pier with X', price: 150, kind: 'custom', disabled: G.hasRod ? 'You already have a rod.' : null, buy: () => { G.hasRod = true; UI.notify('🎣 Got a fishing rod. Find a pier and press <b>X</b>.'); } },
    { name: `Sell your catch (${catchList.length} fish)`, price: 0, tag: total ? money(total) : '—', kind: 'custom', buy: () => { if (!total) { UI.notify('No fish to sell.'); return false; } G.money += total; G.fishBag.length = 0; SFX.cash(); UI.notify(`Sold your catch for <b>${money(total)}</b>.`); return false; } },
  ], kiosk);
}

// ------------------------------------------------------------------ clothing store
const HATS = [['cap', 'Baseball cap', 45], ['beanie', 'Beanie', 35], ['cowboy', 'Cowboy hat', 120], ['fedora', 'Fedora', 150]];
const GLASSES = [['shades', 'Black shades', 60], ['aviator', 'Gold aviators', 180], ['nerd', 'Clear frames', 40]];
const INK = [['Tribal ink', 0x1d2a2a], ['Red rose', 0x7a1620], ['Ocean blue', 0x1b3a6b]];
const HATCOLS = [0x111111, 0xb03030, 0x2f5fa8, 0xe8e6e0, 0x6b4a26, 0x3f7a3a, 0xd9a520];
function dress(change) { const p = P(); recolor(p, { ...p.look, ...change }); G.save && G.save(); }
function clothesMenu(shop) {
  const p = P(), L = p.look;
  const items = [
    { name: 'New shirt (random colour)', price: 60, kind: 'custom', buy: () => dress({ shirt: pick(SHIRTS) }) },
    { name: 'New pants (random colour)', price: 60, kind: 'custom', buy: () => dress({ pants: pick(PANTS) }) },
  ];
  // styles (the realistic people only; the old blocky ones have one cut of everything)
  if (L.top !== undefined) {
    for (const [k, n, pr] of [['tshirt', 'T-shirt', 40], ['tank', 'Tank top', 30], ['longsleeve', 'Long-sleeve top', 55], ['hoodie', 'Hoodie', 75], ['jacket', 'Jacket', 140]].concat(L.sex === 'f' ? [['dress', 'Summer dress', 90]] : []))
      items.push({ name: L.top === k ? `${n} (new colour)` : n, price: pr, kind: 'custom', buy: () => dress({ top: k, shirt: pick(SHIRTS), bottom: k === 'dress' ? null : (L.bottom || 'pants') }) });
    for (const [k, n, pr] of [['pants', 'Trousers', 60], ['shorts', 'Shorts', 40]].concat(L.sex === 'f' ? [['skirt', 'Skirt', 50]] : []))
      items.push({ name: L.bottom === k ? `${n} (new colour)` : n, price: pr, kind: 'custom', buy: () => dress({ bottom: k, pants: pick(PANTS), top: L.top === 'dress' ? 'tshirt' : L.top }) });
    for (const [k, n] of [['short', 'Short'], ['crop', 'Crop'], ['side', 'Side part'], ['buzz', 'Buzz cut'], ['curly', 'Curls'], ['afro', 'Afro'], ['long', 'Long'], ['bob', 'Bob'], ['ponytail', 'Ponytail'], ['bun', 'Bun'], ['mohawk', 'Mohawk'], ['bald', 'Shaved']])
      items.push({ name: `Haircut: ${n}`, price: 25, kind: 'custom', disabled: L.hs === k ? 'That\'s your cut.' : null, buy: () => dress({ hs: k }) });
    if (L.sex === 'm') items.push({ name: L.beard > 0.3 ? 'Shave the beard' : 'Grow a beard', price: 15, kind: 'custom', buy: () => dress({ beard: L.beard > 0.3 ? 0.1 : 0.85 }) });
  }
  for (const [k, n, pr] of HATS) items.push({ name: L.hat === k ? `${n} (new colour)` : n, price: pr, kind: 'custom', buy: () => dress({ hat: k, hatC: pick(HATCOLS) }) });
  for (const [k, n, pr] of GLASSES) items.push({ name: n, price: pr, kind: 'custom', disabled: L.glasses === k ? 'You\'re wearing those.' : null, buy: () => dress({ glasses: k }) });
  items.push({ name: 'Take off hat & glasses', price: 0, kind: 'custom', buy: () => { dress({ hat: null, glasses: null }); return false; } });
  for (const [n, c] of INK) items.push({ name: `Tattoo: ${n}`, price: 300, kind: 'custom', disabled: L.tattoo === c ? 'Already inked.' : null, buy: () => dress({ tattoo: c }) });
  for (let i = 0; i < 3; i++) {
    const s = G.outfits[i];
    items.push({ name: `Save outfit to slot ${i + 1}${s ? ' (overwrite)' : ''}`, price: 0, kind: 'custom', buy: () => { G.outfits[i] = { ...P().look }; G.save && G.save(); UI.notify(`Outfit saved to slot ${i + 1}.`); return false; } });
    if (s) items.push({ name: `Wear outfit ${i + 1}`, price: 0, kind: 'custom', buy: () => { dress(G.outfits[i]); UI.notify(`Wearing outfit ${i + 1}.`); return false; } });
  }
  return items;
}

// ------------------------------------------------------------------ init + update
export function initLife() {
  G.tills = {}; G.outfits = [null, null, null]; G.fishBag = []; G.hasRod = false;
  G.kiosks = G.kiosks || [];
  for (const p of PROPS) { const [x, z] = propPos(p); G.kiosks.push({ x, z, r: 2.6, label: () => (owned.has(p.id) ? p.name : `${p.name} — for sale ${money(p.price)}`), open: () => openProperty(p) }); }
  // kiosk labels can be functions
  for (const k of G.kiosks) if (typeof k.label === 'function') Object.defineProperty(k, 'label', { get: k.label });
  refreshMarks();
  // clothing stores get the full menu
  for (const s of G.shops) if (s.type === 'clothes') s.info = { ...s.info, items: clothesMenu, hint: 'Number keys / click  •  outfits are saved with your game' };
  // fishing: bait shops at the Ceniza fish market and the Coral Beach pier
  if (CZ_SPOTS.market) { const k = [CZ_SPOTS.market[0] + 6, CZ_SPOTS.market[1] + 8]; G.kiosks.push({ x: k[0], z: k[1], r: 2.6, label: 'Mercado de Pescado (fishing)', open: () => openFishShop(k, 'Mercado de Pescado') }); }
  G.kiosks.push({ x: 140, z: -645, r: 2.6, label: 'Coral Bait & Tackle', open: () => openFishShop([140, -645], 'Coral Bait & Tackle') });
  // vehicles for the side jobs: an ambulance at the hospital, dirt bikes at the trailhead
  if (spawnPoints.hospital) { const [x, z, h] = curb(spawnPoints.hospital[0], spawnPoints.hospital[1]); const a = new Vehicle(x, z, h, { police: true, model: 'ambulance' }); a.police = false; a.parked = true; a.keep = true; }
  buildRaces();
  const trail = RACES.find((r) => r.id === 'trail');
  if (trail && trail.start) {
    const [tx, tz] = trail.start;
    for (let i = 0; i < 2; i++) { const b = new Vehicle(tx + 6 + i * 2.2, tz + 6, 0, { model: 'dirtbike', color: [0xe8501a, 0x2a7fe6][i] }); b.parked = true; b.keep = true; b.owned = true; }
  }
  G.blips = G.blips || [];
  for (const r of RACES) if (r.start) G.blips.push({ x: r.start[0], z: r.start[1], c: r.bike ? '#e8501a' : '#3fd0ff', r: 4 });
  G.jobBlip = { x: 0, z: 0, c: '#ffd23f', r: 0 }; G.blips.push(G.jobBlip);
  // saving
  G.saveExtras = G.saveExtras || [];
  G.saveExtras.push(
    { key: 'props', get: () => [...owned], set: (v) => { for (const id of v) owned.add(id); refreshMarks(); } },
    { key: 'tills', get: () => G.tills, set: (v) => { G.tills = v || {}; } },
    { key: 'look', get: () => P().look, set: (v) => { if (v && v.skin !== undefined) recolor(P(), v); } },
    { key: 'outfits', get: () => G.outfits, set: (v) => { G.outfits = v || [null, null, null]; } },
    { key: 'fishing', get: () => ({ rod: !!G.hasRod, fish: G.fishBag }), set: (v) => { G.hasRod = !!v.rod; G.fishBag = v.fish || []; } },
    { key: 'clock', get: () => G.clockOffset || 0, set: (v) => { G.clockOffset = v || 0; } },
    { key: 'home', get: () => G.homeSpawn || null, set: (v) => { G.homeSpawn = v || null; } },
  );
  // phone: Races app with the leaderboard, and a property list
  phoneAPI.addApp({ id: 'races', name: 'Races', icon: '🏁', color: '#0e6e8c' }, () => RACES.map((r) => {
    const b = G.raceBoard[r.id] || [];
    return `<div class="card"><b>${r.name}</b> <span class="mute">par ${fmtT(r.par)} • prize ${money(r.prize)}${r.bike ? ' • dirt bike only' : ''}</span>
      ${b.slice(0, 5).map((e, i) => `<div class="row" style="padding:3px 0"><span style="width:22px">${i + 1}.</span><span style="flex:1;${e.n === 'You' ? 'color:#ffd23f;font-weight:700' : ''}">${e.n}</span><span>${fmtT(e.t)}</span></div>`).join('')}
      <button class="btn alt" data-race="${r.id}" style="margin-top:6px">Waypoint to start</button></div>`;
  }).join('') + '<div class="mute" style="margin:6px 2px">Drive to a blue flag on the map, stop, press <b>Y</b>.</div>', (root) => {
    root.querySelectorAll('[data-race]').forEach((b) => b.onclick = () => { const r = RACES.find((k) => k.id === b.dataset.race); G.waypoint = [r.start[0], r.start[1]]; UI.notify(`Waypoint: <b>${r.name}</b> start`); });
  });
  phoneAPI.addApp({ id: 'homes', name: 'Realty', icon: '🏠', color: '#27ae60' }, () => PROPS.map((p) => `<div class="card"><b>${p.name}</b> <span class="mute">${p.area}</span><div class="mute">${p.blurb}</div>
      <div style="margin-top:4px">${owned.has(p.id) ? '<b style="color:#27ae60">OWNED</b>' + (p.income ? ` • till: ${money(G.tills[p.id] || 0)}` : '') : money(p.price)}</div>
      <button class="btn alt" data-prop="${p.id}" style="margin-top:6px">Waypoint</button></div>`).join(''), (root) => {
    root.querySelectorAll('[data-prop]').forEach((b) => b.onclick = () => { const p = PROPS.find((k) => k.id === b.dataset.prop); G.waypoint = propPos(p).slice(); UI.notify(`Waypoint: <b>${p.name}</b>`); });
  });
}
G.realty = { PROPS, owned, refreshMarks, propPos, openProperty };
export function updateLife(dt) {
  // business income every 5 minutes, into the till
  incomeT -= dt;
  if (incomeT <= 0) {
    incomeT = 300;
    let sum = 0;
    for (const p of PROPS) if (p.income && owned.has(p.id)) { G.tills[p.id] = Math.min(p.income * 6, (G.tills[p.id] || 0) + p.income); sum += p.income; }
    if (sum) UI.notify(`💼 Your businesses made <b>${money(sum)}</b>. Collect it from the till (or it piles up, max 30 min).`, 5000);
  }
  updateRace(dt);
  updateJobs(dt);
  updateFishing(dt);
  const t = G.jobTarget || G.raceTarget;
  if (G.jobBlip) { if (t && (job || race)) { G.jobBlip.x = t[0]; G.jobBlip.z = t[1]; G.jobBlip.r = 6; G.jobBlip.c = job && job.kind === 'amb' ? '#ff3b3b' : race ? '#3fd0ff' : '#ffd23f'; } else G.jobBlip.r = 0; }
}
export { PROPS, RACES, hudLine, openFishShop };
