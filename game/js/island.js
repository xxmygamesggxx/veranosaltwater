// Cayo Ceniza at runtime: lighthouse, hang glider, smuggler's stash, the military base and its guards,
// boars and parrots, cliff diving, crater smoke, and the island's own police (the Guardia).
import * as THREE from 'three';
import { G, rand, pick, randi } from './game.js';
import { CZ_SPOTS, VOLCANO, LIGHTHOUSE, COVE, JUNGLE, STATION, CZ_BASE } from './ceniza.js';
import { groundY, landmass, isWater, WATER_Y } from './world.js';
import { Person, WEAPONS } from './people.js';
import { Animal } from './wildlife.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { FX } from './effects.js';

const P = () => G.player;
export function menu(title, sub, items, kiosk, extra = {}) {
  UI.openShop({ type: 'kiosk', kiosk, info: { title, sub, items, hint: extra.hint, greet: extra.greet } });
}
export function giveWeapon(w, mags = 2) {
  const p = P();
  p.owned.add(w);
  const wd = WEAPONS[w];
  if (wd.refill) p.ammo[w] = (p.ammo[w] || 0) + wd.refill[0] * mags;
  else if (wd.clip) p.ammo[w] = (p.ammo[w] || 0) + wd.clip * mags;
}
function teleport(x, z, y) {
  const p = P();
  if (p.vehicle) p.exitVehicle();
  p.pos.set(x, y ?? groundY(x, z, 500), z); p.vy = 0;
}

const CAMO = () => ({ skin: pick([0xd9a47c, 0xb87d56, 0x8d5a3b, 0x5e3a25]), shirt: 0x4a5a32, pants: 0x3b4429, hair: 0x0e0a08, shoes: 0x1a1a12, cap: 0x3b4a28 });
function spawnGuard(i) {
  const [x, z] = CZ_SPOTS.guards[i];
  const g = new Person('thug', x, z, { look: CAMO(), health: 140, acc: 0.5 });
  g.team = 'guards'; g.aggroR = 32; g.home = [x, z]; g.name = 'Base guard';
  g.barks = ['Intruder!', 'Restricted area! Open fire!', 'Contact! Contact!', '¡Alto ahí!'];
  g.setWeapon(i % 3 === 0 ? 'smg' : 'rifle');
  g.guardIdx = i;
  return g;
}

let guards = [], deadAt = {}, smokeT = 0, prevLm = 0, fallTop = null, wasSwim = false;
export function initIsland() {
  const S = CZ_SPOTS;
  G.kiosks = G.kiosks || [];
  // lighthouse: climb the stairs, and from the top, a base jump with a parachute
  const lhTopY = S.lhTopY || 30, lhBaseY = S.lhBaseY || 8;
  G.kiosks.push({ x: S.lhDoor[0], z: S.lhDoor[1], r: 2.5, label: 'Climb the lighthouse', when: () => P().pos.y < lhBaseY + 6,
    open: () => { teleport(S.lhTop[0], S.lhTop[1], lhTopY + 0.2); UI.notify('You climb the 148 steps to the lantern gallery. <b>E</b> at the rail for options.', 4000); } });
  G.kiosks.push({ x: S.lhTop[0], z: S.lhTop[1], r: 3, label: 'Lighthouse gallery', when: () => P().pos.y > lhTopY - 3,
    open: () => menu('Faro Ceniza', 'lantern gallery', [
      { name: 'Climb back down', price: 0, kind: 'custom', buy: () => { UI.closeMenu(); teleport(S.lhDoor[0], S.lhDoor[1] + 2); return false; } },
      { name: 'BASE jump (parachute)', price: 0, note: 'the keeper looks the other way', kind: 'custom', buy: () => { UI.closeMenu(); jumpFrom(S.lhTop[0] + 3, S.lhTop[1], lhTopY + 1, Math.PI / 2, 'chute'); return false; } },
      { name: 'Hang glider launch', price: 150, kind: 'custom', buy: () => { setTimeout(() => { UI.closeMenu(); jumpFrom(S.lhTop[0] + 3, S.lhTop[1], lhTopY + 1, Math.PI / 2, 'glider'); }, 0); } },
    ], S.lhTop) });
  // hang glider rental at the research station near the summit
  G.kiosks.push({ x: S.glider[0], z: S.glider[1], r: 3, label: 'Hang glider rental',
    open: () => menu('Volcán Air Sports', 'tandem-free since 2019', [
      { name: 'Hang glider: launch off the crater rim', price: 250, kind: 'custom', buy: () => { setTimeout(() => { UI.closeMenu(); jumpFrom(S.glider[0], S.glider[1], groundY(S.glider[0], S.glider[1], 300) + 30, Math.atan2(-S.glider[0] + 960, -S.glider[1]), 'glider'); }, 0); } },
      { name: 'Parachute jump (heli drop 300 m)', price: 400, kind: 'custom', buy: () => { setTimeout(() => { UI.closeMenu(); jumpFrom(S.glider[0], S.glider[1], 300, 0, 'chute', true); }, 0); } },
    ], S.glider, { hint: 'Glider: <b>A/D</b> turn, <b>W</b> dive, <b>S</b> flare. Parachute: free fall, then it opens.' }) });
  // smuggler's stash in the cove
  G.kiosks.push({ x: S.stash[0], z: S.stash[1], r: 3, label: "Search the smugglers' crates", open: () => {
    if (G.time < (G.stashT || 0)) { UI.notify('Already picked clean. The smugglers restock every few days.'); return; }
    G.stashT = G.time + 600;
    const cash = randi(2500, 6000); G.money += cash; SFX.cash();
    giveWeapon('shotgun', 2);
    UI.notify(`Smugglers' stash: <b>+$${cash.toLocaleString()}</b> and a sawn-off shotgun.`, 5000);
  } });
  // military weapons cache inside the base
  G.kiosks.push({ x: S.cache[0], z: S.cache[1], r: 3, label: 'Break open the weapons cache', open: () => {
    if (G.time < (G.cacheT || 0)) { UI.notify('The cache is empty. The army restocks it every 15 minutes.'); return; }
    G.cacheT = G.time + 900;
    for (const w of ['rifle', 'sniper', 'smg', 'grenade']) giveWeapon(w, 3);
    P().armor = 100;
    UI.notify('<b>Weapons cache:</b> rifle, sniper, SMG, grenades and body armor!', 5000);
    for (const g of guards) if (!g.dead) g.provoke();
    Wanted.crime('theft');
  } });
  // base guards
  guards = S.guards.map((_, i) => spawnGuard(i));
  G.onThugDeath = ((prev) => (t, src) => { if (t.guardIdx !== undefined) deadAt[t.guardIdx] = G.time; if (prev) prev(t, src); })(G.onThugDeath);
  // wildlife: boars in the jungle, parrots in the canopy
  const jz = { x: JUNGLE.x, z: JUNGLE.z, r: JUNGLE.r };
  for (const [x, z] of S.boars) {
    const zone = Math.hypot(x - JUNGLE.x, z - JUNGLE.z) < JUNGLE.r + 20 ? jz : { x, z, r: 45 };
    for (let i = 0; i < 2; i++) G.animals.push(new Animal('deer', x + rand(-4, 4), z + rand(-4, 4), { boar: true, zone }));
  }
  const PARROT = [0x1fa84a, 0xe63a2a, 0x2a7fe6, 0xf2c21a];
  S.parrots.forEach(([x, z], k) => { for (let i = 0; i < 4; i++) G.animals.push(new Animal('bird', x + rand(-5, 5), z + rand(-5, 5), { color: PARROT[(k + i) % 4], legs: 0x333333, scale: 0.45, zone: jz })); });
  // map icons
  G.blips = G.blips || [];
  G.blips.push({ x: S.cache[0], z: S.cache[1], c: '#c0392b', r: 3 }, { x: S.stash[0], z: S.stash[1], c: '#f1c40f', r: 3 }, { x: S.glider[0], z: S.glider[1], c: '#3498db', r: 3 }, { x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, c: '#ffffff', r: 3 });
  // phone: the Guardia's number (pay off a local wanted level)
  G.czReady = true;
}

// jump off something high: a parachute (opens after a short free fall) or a hang glider
function jumpFrom(x, z, y, heading, kind, freefall = false) {
  const p = P();
  if (p.vehicle) p.exitVehicle();
  p.pos.set(x, y, z); p.heading = heading; G.camYaw = heading; p.vy = 1.5;
  if (kind === 'glider') { p.openChute('glider'); UI.notify('Hang glider: <b>A/D</b> turn, <b>W</b> dive, <b>S</b> slow down. Land anywhere.', 5000); }
  else if (freefall) { UI.notify('Free fall! Press <b>Space</b> to open the parachute.', 4000); G.pendingChute = true; }
  else { setTimeout(() => { if (!p.dead && p.pos.y - groundY(p.pos.x, p.pos.z, p.pos.y) > 3) p.openChute('chute'); }, 900); }
}

export function updateIsland(dt) {
  if (!G.czReady) return;
  const p = P();
  const pp = p.vehicle ? p.vehicle.pos : p.pos;
  const nearCz = pp.x > 480;
  // free fall: Space opens the chute (or it opens itself low down)
  if (G.pendingChute && !p.vehicle) {
    const agl = p.pos.y - groundY(p.pos.x, p.pos.z, p.pos.y);
    if (G.input.pressed('Space') || agl < 60) { G.pendingChute = false; p.openChute('chute'); }
    if (agl < 0.5 || p.swimming) G.pendingChute = false;
  }
  // --- jurisdiction: crossing onto Cayo Ceniza, the mainland police lose interest
  const lm = landmass(pp.x, pp.z);
  if (lm && lm !== 6) {
    if (lm === 7 && prevLm && prevLm !== 7) {
      if (Wanted.stars > 0) {
        const before = Wanted.stars;
        Wanted.setStars(Math.max(0, before - 2));
        UI.notify(`<b>Cayo Ceniza</b>: the mainland police have no jurisdiction here. Wanted ${'★'.repeat(before)} → ${'★'.repeat(Wanted.stars) || 'none'}. The local <b>Guardia</b> hits harder, though.`, 7000);
        // mainland cruisers give up the chase at the bridge
        for (const v of G.vehicles) if (v.police && v.modelKey === 'police' && v.ai === 'police') { v.ai = 'traffic'; v.sirenOn = false; v.route = null; }
      } else UI.notify('Welcome to <b>Cayo Ceniza</b>. Island law here is the Guardia: fewer of them, much tougher.', 5000);
    } else if (prevLm === 7 && lm !== 7 && Wanted.stars > 0) {
      const before = Wanted.stars;
      Wanted.setStars(Math.max(0, before - 1));
      UI.notify('Back on the mainland. The Guardia stop at the bridge.', 4000);
      for (const v of G.vehicles) if (v.modelKey === 'guardia' && v.ai === 'police') { v.ai = 'traffic'; v.sirenOn = false; v.route = null; }
    }
    prevLm = lm;
  }
  // --- cliff diving: fall from 10 m+ into the water for cash
  if (!p.vehicle && !p.dead) {
    const agl = p.pos.y - Math.max(WATER_Y, groundY(p.pos.x, p.pos.z, p.pos.y));
    if (agl > 1.2 && !p.swimming) fallTop = Math.max(fallTop ?? p.pos.y, p.pos.y);
    else if (!p.swimming && agl <= 0.05 && !isWater(p.pos.x, p.pos.z, p.pos.y)) fallTop = null;   // landed on solid ground
    if (p.swimming && !wasSwim && fallTop !== null) {
      const h = fallTop - WATER_Y;
      if (h > 10 && !p.chute) {
        const pay = Math.round(h * 25);
        G.money += pay; SFX.cash();
        const best = Math.max(G.diveBest || 0, h); const rec = h > (G.diveBest || 0);
        G.diveBest = best;
        UI.notify(`🌊 <b>Cliff dive: ${h.toFixed(1)} m</b> +$${pay}${rec ? '  •  new personal best!' : ''}`, 4000);
      }
      fallTop = null;
    }
    wasSwim = p.swimming;
  }
  if (!nearCz) return;
  // --- guards come back after a while (only while you're away)
  for (const i in deadAt) {
    const [gx, gz] = CZ_SPOTS.guards[i];
    if (G.time - deadAt[i] > 300 && Math.hypot(pp.x - gx, pp.z - gz) > 180) { delete deadAt[i]; guards[i] = spawnGuard(+i); }
  }
  // --- scenery: crater smoke, lava glow, waterfall, lighthouse lamp
  smokeT -= dt;
  const camD = Math.hypot(G.camera.position.x - VOLCANO.x, G.camera.position.z - VOLCANO.z);
  if (smokeT <= 0 && camD < 700) {
    smokeT = 0.18;
    const top = groundY(VOLCANO.x, VOLCANO.z, 300);
    FX.smokePuff(VOLCANO.x + rand(-10, 10), Math.max(top, VOLCANO.h - 12) + rand(0, 4), VOLCANO.z + rand(-10, 10), 0.45, 2.2);
  }
  if (G.czLava) G.czLava.material.emissiveIntensity = 1.4 + Math.sin(G.time * 1.7) * 0.4 + Math.sin(G.time * 5.3) * 0.15;
  if (G.czFall) G.czFall.offset.y -= dt * 0.9;
  if (G.czLamp) G.czLamp.material.emissiveIntensity = (0.5 + (G.night || 0) * 4) * (Math.sin(G.time * 2.2) > 0.2 ? 1 : 0.35);
}
