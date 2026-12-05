// Car ownership (dealership), the QuickFix garages (repair / respray / tuning), courier jobs, and saving.
import * as THREE from 'three';
import { G, pick, rand, clamp } from './game.js';
import { SHOPINFO } from './world.js';
import { Vehicle, CAR_MODELS, DEALER_MODELS } from './vehicle.js';
import { CAR_COLORS } from './assets.js';
import { inRoom, blankAmmo } from './people.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';

const ENGINE_PRICE = [1500, 3500, 7000];
const ARMOR_PRICE = [1200, 3000, 6000];
const NITRO_PRICE = 2500;
const REGISTER_PRICE = 1000;
const REPLACE_FEE = 500;

// G.garage: the cars you own, one per model: { model, color, up: {engine, armor, nitro}, wrecked }
G.garage = [];
G.myCar = null;

const km = (ms) => Math.round(ms * 3.6);
function entryOf(model) { return G.garage.find((e) => e.model === model); }

// copy upgrades/colour from a live car into its garage entry (when it's your car)
function syncEntry(v) {
  if (!v || !v.owned) return;
  const e = entryOf(v.modelKey);
  if (e) { e.color = v.color; e.up = { ...v.up }; }
}

// ------------------------------------------------------------------ dealership
function nearestDealer(x, z) {
  let best = null, bd = Infinity;
  for (const s of G.shops) if (s.type === 'cars') { const d = Math.hypot(s.carSpot[0] - x, s.carSpot[1] - z); if (d < bd) { bd = d; best = s; } }
  return best;
}

export function deliverCar(entry, spot) {
  const P = G.player;
  if (G.myCar && !G.myCar.removed) {
    if (P.vehicle === G.myCar) { UI.notify("You're driving your car right now."); return false; }
    if (!G.myCar.dead) syncEntry(G.myCar);
    G.myCar.remove();
  }
  const [x, z, h] = spot;
  // clear the curb
  for (const v of [...G.vehicles]) if (v !== P.vehicle && !v.owned && Math.hypot(v.pos.x - x, v.pos.z - z) < 5.5) v.remove();
  const v = new Vehicle(x, z, h, { model: entry.model, color: entry.color });
  v.up = { ...entry.up };
  v.owned = true; v.keep = true; v.parked = true;
  G.myCar = v;
  entry.wrecked = false;
  return v;
}

function dealerItems(shop) {
  const items = [];
  for (const key of DEALER_MODELS) {
    const m = CAR_MODELS[key], e = entryOf(key);
    if (!e) {
      items.push({
        kind: 'custom', name: m.name, note: `${m.blurb} • ${km(m.top)} km/h`, price: m.price,
        buy: () => {
          const entry = { model: key, color: m.color ?? pick(CAR_COLORS), up: { engine: 0, armor: 0, nitro: false } };
          G.garage.push(entry);
          deliverCar(entry, shop.carSpot);
          UI.notify(`You bought a <b>${m.name}</b>! It's parked at the curb outside. Your car shows as a purple dot on the map.`, 6000);
          if (shop.clerk && !shop.clerk.dead) shop.clerk.say(pick(['Pleasure doing business!', 'Drive it like you stole it. Legally.', 'Keys are in it. Enjoy!']));
          SFX.star();
        },
      });
    } else {
      const here = G.myCar && !G.myCar.removed && !G.myCar.dead && G.myCar.modelKey === key;
      const fee = e.wrecked ? REPLACE_FEE : 0;
      items.push({
        kind: 'custom', name: `${m.name}: bring it to the curb`, note: e.wrecked ? 'wrecked, replacement fee' : 'you own this',
        price: fee, tag: fee ? '$' + fee : here ? 'OUT FRONT' : 'DELIVER',
        disabled: G.player.vehicle === G.myCar && here ? "You're driving it." : null,
        buy: () => {
          if (!deliverCar(e, shop.carSpot)) return false;
          UI.notify(`Your <b>${m.name}</b> is waiting at the curb.`);
        },
      });
    }
  }
  return items;
}
SHOPINFO.cars.items = dealerItems;
SHOPINFO.cars.hint = 'Number keys or click  •  Upgrades at any QuickFix garage (W on the map)  •  E / Esc to leave';

// ------------------------------------------------------------------ garage (QuickFix)
const GARAGE_INFO = {
  title: 'QUICKFIX AUTO', sub: 'REPAIR  •  PAINT  •  TUNING',
  hint: 'Number keys or click  •  Drive out or press Esc to leave',
  items: (shop) => garageItems(shop.vehicle),
};

function copsWatching(x, z) {
  return G.people.some((p) => p.kind === 'cop' && !p.dead && Math.hypot(p.pos.x - x, p.pos.z - z) < 45)
    || G.vehicles.some((v) => v.police && v.driver && v.driver.kind === 'cop' && !v.driver.dead && Math.hypot(v.pos.x - x, v.pos.z - z) < 45);
}

function garageItems(v) {
  const items = [];
  const dmg = v.maxHealth - v.health;
  const repair = Math.max(50, Math.ceil(dmg / v.maxHealth * 900 / 10) * 10);
  items.push({ kind: 'custom', name: 'Repair everything', note: `${Math.round(v.health / v.maxHealth * 100)}% condition`, price: dmg > 1 ? repair : 0,
    disabled: dmg <= 1 && !v.dentedFlag ? 'This car is already in perfect shape.' : null,
    buy: () => { v.repair(); v.dentedFlag = false; UI.notify('All fixed up. Good as new.'); } });
  const hot = Wanted.stars > 0;
  items.push({ kind: 'custom', name: 'Respray (new colour)', note: hot ? 'shakes off the cops if none are watching' : '', price: 150,
    buy: () => {
      let c = pick(CAR_COLORS); while (c === v.color) c = pick(CAR_COLORS);
      v.respray(c);
      if (Wanted.stars > 0) {
        if (copsWatching(v.pos.x, v.pos.z)) UI.notify("Fresh paint, but the cops saw you go in. They're still on you!");
        else { Wanted.clear(false); UI.notify('New paint job. <b>The cops lost track of you.</b>'); }
      } else UI.notify('Looking fresh.');
      syncEntry(v);
    } });
  const eng = v.up.engine;
  items.push({ kind: 'custom', name: eng < 3 ? `Engine tune, stage ${eng + 1}` : 'Engine tune (maxed)', note: 'more acceleration and top speed',
    price: eng < 3 ? ENGINE_PRICE[eng] : 0, tag: eng < 3 ? undefined : 'MAX', disabled: eng >= 3 ? 'Engine is fully tuned.' : null,
    buy: () => { v.up.engine++; UI.notify(`Engine stage ${v.up.engine} installed.`); syncEntry(v); } });
  const ar = v.up.armor;
  items.push({ kind: 'custom', name: ar < 3 ? `Armor plating, level ${ar + 1}` : 'Armor plating (maxed)', note: 'takes less crash and bullet damage',
    price: ar < 3 ? ARMOR_PRICE[ar] : 0, tag: ar < 3 ? undefined : 'MAX', disabled: ar >= 3 ? 'Armor is maxed out.' : null,
    buy: () => { v.up.armor++; UI.notify(`Armor level ${v.up.armor} fitted.`); syncEntry(v); } });
  items.push({ kind: 'custom', name: v.up.nitro ? 'Nitro kit (installed)' : 'Nitro kit', note: 'hold Shift while driving to boost',
    price: v.up.nitro ? 0 : NITRO_PRICE, tag: v.up.nitro ? 'OWNED' : undefined, disabled: v.up.nitro ? 'Nitro is already installed.' : null,
    buy: () => { v.up.nitro = true; v.nitro = 1; UI.notify('Nitro installed. <b>Hold Shift</b> while driving to boost.'); syncEntry(v); } });
  if (!v.owned) {
    items.push({ kind: 'custom', name: 'Forge papers: make this car yours', note: v.police ? '' : `keeps it as your ${v.spec.name}`, price: REGISTER_PRICE,
      disabled: v.police ? "Nobody's forging papers for a police car." : null,
      buy: () => {
        let e = entryOf(v.modelKey);
        if (!e) { e = { model: v.modelKey }; G.garage.push(e); }
        e.color = v.color; e.up = { ...v.up }; e.wrecked = false;
        if (G.myCar && G.myCar !== v && !G.myCar.removed && G.player.vehicle !== G.myCar) { if (!G.myCar.dead) syncEntry(G.myCar); G.myCar.remove(); }
        v.owned = true; v.keep = true; G.myCar = v;
        UI.notify(`The <b>${v.spec.name}</b> is yours now. Get it delivered from any Veloce Motors.`);
      } });
  }
  return items;
}

function inGarage(v) { return (G.garages || []).find((g) => inRoom(g, v.pos.x, v.pos.z)); }

function updateGarages() {
  const P = G.player, v = P.vehicle;
  const shop = G.menuShop;
  if (shop && shop.type === 'garage') {
    if (!v || v !== shop.vehicle || !inRoom(shop.garage, v.pos.x, v.pos.z)) UI.closeMenu();
    return;
  }
  if (!v || v.dead || G.uiOpen) return;
  const g = inGarage(v);
  if (!g) { if (v.garageLeft) v.garageLeft = null; return; }
  if (v.garageLeft === g) return;            // you closed the menu: don't reopen until you drive out
  if (v.speed() > 2.5) return;
  v.vx = 0; v.vz = 0; v.omega = 0;
  v.input.throttle = 0; v.input.brake = 0; v.input.steer = 0; v.input.nitro = 0;
  v.garageLeft = g;
  UI.openShop({ type: 'garage', info: GARAGE_INFO, garage: g, vehicle: v, room: g.room });
}

// ------------------------------------------------------------------ courier jobs (press J)
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 40, 24, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
beam.visible = false;
const jobEl = () => document.getElementById('job');

function jobPlaces() {
  return G.shops.map((s) => ({ name: s.info.title, p: s.door.out }))
    .concat((G.garages || []).map((g) => ({ name: 'QuickFix Auto', p: g.entry })));
}
function pickPlace(fromX, fromZ, minD, maxD, avoid) {
  const all = jobPlaces().filter((pl) => pl !== avoid);
  const ok = all.filter((pl) => { const d = Math.hypot(pl.p[0] - fromX, pl.p[1] - fromZ); return d >= minD && d <= maxD; });
  return pick(ok.length ? ok : all);
}

export function startJob() {
  const P = G.player;
  if (G.job) { UI.notify('You already have a delivery. Finish it first (or press J again to quit).'); return; }
  const pp = P.vehicle ? P.vehicle.pos : P.pos;
  const pickup = pickPlace(pp.x, pp.z, 40, 180);
  const drop = pickPlace(pickup.p[0], pickup.p[1], 140, 380, pickup);
  const dist = Math.hypot(drop.p[0] - pickup.p[0], drop.p[1] - pickup.p[1]);
  G.job = { stage: 'pickup', pickup, drop, dist, target: pickup.p, t: 45 + Math.hypot(pickup.p[0] - pp.x, pickup.p[1] - pp.z) / 7 };
  if (!beam.parent) G.scene.add(beam);
  UI.notify(`<b>Courier job:</b> pick up a package at <b>${pickup.name}</b>. Follow the yellow marker.`, 6000);
  SFX.click();
}
function endJob(msg) {
  G.job = null; beam.visible = false; jobEl().style.display = 'none';
  if (msg) UI.notify(msg, 5000);
}
function updateJob(dt) {
  const J = G.job, P = G.player;
  if (!J) return;
  if (P.dead || G.downT) { endJob('Delivery failed.'); return; }
  J.t -= dt;
  const pp = P.vehicle ? P.vehicle.pos : P.pos;
  const d = Math.hypot(J.target[0] - pp.x, J.target[1] - pp.z);
  beam.visible = true;
  beam.position.set(J.target[0], 20, J.target[1]);
  beam.material.opacity = 0.18 + 0.1 * Math.sin(G.time * 4);
  if (J.t <= 0) { endJob('<b>Too slow!</b> The delivery was cancelled.'); return; }
  const mm = Math.floor(J.t / 60), ss = String(Math.floor(J.t % 60)).padStart(2, '0');
  const where = J.stage === 'pickup' ? `Pick up the package at <b>${J.pickup.name}</b>` : `Deliver it to <b>${J.drop.name}</b>`;
  const el = jobEl();
  el.style.display = 'block';
  el.innerHTML = `${where} &nbsp; ${Math.round(d)} m &nbsp; <b>${mm}:${ss}</b>`;
  if (d < 6) {
    if (J.stage === 'pickup') {
      J.stage = 'drop'; J.target = J.drop.p; J.t = 30 + J.dist / 9;
      SFX.star();
      UI.notify(`Package collected. Deliver it to <b>${J.drop.name}</b> before the timer runs out!`, 5000);
    } else {
      const pay = Math.round(120 + J.dist * 1.6 + Math.max(0, J.t) * 6);
      G.money += pay; SFX.cash();
      endJob(`Delivered! <b>+$${pay}</b>. Press <b>J</b> for another job.`);
      G.save();
    }
  }
}

// ------------------------------------------------------------------ save / load
const SAVE_KEY = 'saltwater-save-v1';
G.save = function save() {
  const P = G.player;
  if (!P || P.dead) return;
  if (G.myCar && !G.myCar.removed && !G.myCar.dead) syncEntry(G.myCar);
  const data = {
    money: Math.floor(G.money), cash100k: true, owned: [...P.owned], ammo: P.ammo, clip: P.clip, items: P.items || {}, armor: P.armor || 0,
    garage: G.garage, myModel: G.myCar && !G.myCar.removed ? G.myCar.modelKey : null, shiftLock: !!G.shiftLock,
  };
  // other systems (missions, properties, outfits, turf...) add their own fields
  for (const x of G.saveExtras || []) { try { data[x.key] = x.get(); } catch (e) { console.warn('save', x.key, e); } }
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ }
};
export function loadGame() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { data = null; }
  if (!data) return false;
  const P = G.player;
  G.money = data.money ?? G.money;
  if (!data.cash100k) G.money = Math.max(G.money, 100000);   // everyone starts with at least $100k
  P.owned = new Set(data.owned || []);
  P.ammo = blankAmmo(data.ammo || {});
  P.clip = blankAmmo(data.clip || {});
  P.items = data.items || {};
  P.armor = data.armor || 0;
  G.garage = (data.garage || []).filter((e) => CAR_MODELS[e.model]);
  for (const e of G.garage) e.up = { engine: 0, armor: 0, nitro: false, ...(e.up || {}) };
  for (const x of G.saveExtras || []) if (data[x.key] !== undefined) { try { x.set(data[x.key]); } catch (err) { console.warn('load', x.key, err); } }
  const e = (data.myModel && entryOf(data.myModel)) || G.garage[0];
  if (e && !e.wrecked) {
    const s = nearestDealer(P.pos.x, P.pos.z);
    if (s) deliverCar(e, s.carSpot);
  }
  return true;
}
export function resetSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

// ------------------------------------------------------------------ per-frame
let saveT = 0;
export function updateCars(dt) {
  const v = G.myCar;
  if (v && v.dead && !v.wreckNoted) {
    v.wreckNoted = true;
    const e = entryOf(v.modelKey);
    if (e) { e.wrecked = true; UI.notify(`Your <b>${v.spec.name}</b> was wrecked. Veloce Motors can replace it for $${REPLACE_FEE}.`, 6000); }
  }
  if (G.input.pressed('KeyJ') && !G.uiOpen && !G.player.dead) { if (G.job) endJob('Delivery cancelled.'); else startJob(); }
  updateGarages();
  updateJob(dt);
  saveT -= dt;
  if (saveT <= 0) { saveT = 20; G.save(); }
}
addEventListener('beforeunload', () => G.save && G.save());
