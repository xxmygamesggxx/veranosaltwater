// Street robbers: muggers who stalk a pedestrian, a shop or the player, pull a knife or a pistol,
// take the cash and run. A patrol officer on foot answers robberies near the player, and stopping
// a robber yourself (knock-out or kill) pays a reward plus whatever they stole. Robbers are
// ordinary 'ped' people driven by a task, so they freeze, collide, bleed and flee like everyone else.
import { G, rand, randi, pick } from './game.js';
import { Person } from './people.js';
import { blocks, ringPoint, areaName, isWater, blockAt, nearestRingS } from './world.js';
import { losClear } from './physics.js';
import { randomLook } from './assets.js';
import { UI } from './ui.js';
import { FX } from './effects.js';

const ROBBERS = [];
let spawnT = 25;
const pp = () => (G.player.vehicle ? G.player.vehicle.pos : G.player.pos);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const LINES = {
  ped: ['Wallet. Now.', "Don't scream. Give me the cash.", 'Empty your pockets!', 'Phone and wallet, quick!'],
  shop: ['Open the register! NOW!', "Everybody down! This is a robbery!", 'Cash in the bag, no alarms!'],
  player: ['Hand over your cash!', "Nice and easy, give me the money.", 'Run your pockets, friend.'],
  escape: ['Move!', 'Outta my way!', 'You never saw me!'],
  caught: ['Alright, alright! I give up!', "Don't shoot! I'm done!", 'Okay! Take it back!'],
};

function robberLook() {
  const l = randomLook('ped');
  return { ...l, shirt: pick([0x1d1f24, 0x2b2b33, 0x3a2f2a, 0x22303a]), pants: pick([0x15171c, 0x23262c, 0x2b3340]), cap: pick([0x0d0d0f, 0x1a1c20, 0x3b1d1d]), shoes: 0x0a0a0a };
}

// a sidewalk point between minD and maxD from (x, z)
function streetPoint(x, z, minD, maxD) {
  const near = blocks.filter((b) => b.ring && Math.abs(b.cx - x) + Math.abs(b.cz - z) < maxD * 1.5 + 40);
  for (let i = 0; i < 25 && near.length; i++) {
    const b = pick(near), s = Math.random() * b.ring.len, [px, pz] = ringPoint(b, s), d = Math.hypot(px - x, pz - z);
    if (d >= minD && d <= maxD && !isWater(px, pz)) return [px, pz, b, s];
  }
  return null;
}

// walk/run along the sidewalk loop of the block the robber is on (never through buildings)
function ringMove(r, speed, dt) {
  const R = r.robber;
  if (!R.block) { R.block = blockAt(r.pos.x, r.pos.z) || blocks.filter((b) => b.ring).sort((a, b) => Math.hypot(a.cx - r.pos.x, a.cz - r.pos.z) - Math.hypot(b.cx - r.pos.x, b.cz - r.pos.z))[0]; R.s = nearestRingS(R.block, r.pos.x, r.pos.z); R.dir = R.dir || (Math.random() < 0.5 ? 1 : -1); }
  R.s += R.dir * speed * dt;
  const [x, z] = ringPoint(R.block, R.s + R.dir * 2);
  r.goTo(x, z, speed, dt, 8);
}
const seen = (r, x, z) => losClear(G.static, r.pos.x, r.pos.y + 1.4, r.pos.z, x, r.pos.y + 1.2, z);
function pickTarget(r) {
  const P = G.player, me = r.pos, roll = Math.random();
  if (roll < 0.18 && !P.vehicle && !P.dead && dist(P.pos, me) < 60 && seen(r, P.pos.x, P.pos.z)) return { kind: 'player', who: P };
  if (roll < 0.42) {
    const shops = (G.shops || []).filter((s) => s.door && s.clerk && !s.clerk.dead && Math.hypot(s.door.out[0] - me.x, s.door.out[1] - me.z) < 70 && s.type !== 'gun' && seen(r, s.door.out[0], s.door.out[1]));
    if (shops.length) { const s = pick(shops); return { kind: 'shop', shop: s, who: s.clerk }; }
  }
  let best = null, bd = 70;
  for (const p of G.people) {
    if (p.kind !== 'ped' || p.dead || p.vehicle || p.robber || p.state !== 'walk' || p.frozen) continue;
    const d = dist(p.pos, me);
    if (d < bd && d > 4 && seen(r, p.pos.x, p.pos.z)) { best = p; bd = d; }
  }
  return best ? { kind: 'ped', who: best } : null;
}

export function spawnRobber(x, z) {
  const at = x === undefined ? streetPoint(pp().x, pp().z, 55, 130) : [x, z];
  if (!at) return null;
  const r = new Person('ped', at[0], at[1], { look: robberLook(), health: 85 });
  r.robber = { state: 'scout', t: rand(2, 5), loot: 0, gun: Math.random() < 0.45 ? 'pistol' : 'knife' };
  r.name = pick(['Dex', 'Rico', 'Smiley', 'Juno', 'Kass', 'Vinnie', 'Tavo', 'Nix']) + ' (robber)';
  r.personality = 'tough'; r.cash = randi(5, 40); r.noFreeze = false;
  r.task = robberTask; r.state = 'robber';
  ROBBERS.push(r);
  return r;
}

function setState(r, s, t = 0) { r.robber.state = s; r.robber.t = t; }

function robberTask(r, dt) {
  const R = r.robber;
  R.t -= dt;
  if (R.state === 'scout') {
    // wander along the sidewalk looking for a mark
    ringMove(r, 1.4, dt);
    if (R.t <= 0) {
      R.target = pickTarget(r); R.t = 4;
      if (R.target) { setState(r, 'stalk', 40); R.last = null; R.moved = 0; R.atDoor = false; }
    }
    return;
  }
  const T = R.target;
  if (R.state === 'stalk') {
    if (!T || !T.who || T.who.dead || T.who.removed || (T.kind === 'player' && G.player.vehicle) || R.t <= 0) { setState(r, 'scout', 3); return; }
    const goal = T.kind === 'shop' ? (dist(r.pos, { x: T.shop.door.out[0], z: T.shop.door.out[1] }) > 1.5 && !R.atDoor ? { x: T.shop.door.out[0], z: T.shop.door.out[1] } : (R.atDoor = true, { x: T.shop.door.in[0], z: T.shop.door.in[1] })) : T.who.pos;
    // a mark that walked out of sight, or a wall in the way: give up and look again
    R.moved = (R.moved || 0) + dt;
    if (R.moved > 2) { R.moved = 0; const m = R.last ? Math.hypot(r.pos.x - R.last[0], r.pos.z - R.last[1]) : 9; R.last = [r.pos.x, r.pos.z]; if (m < 0.6) { R.block = null; R.atDoor = false; setState(r, 'scout', 2); return; } }
    const d = r.goTo(goal.x, goal.z, T.kind === 'shop' ? 2.2 : dist(r.pos, goal) > 12 ? 2.4 : 1.6, dt, 7);
    if (d < (T.kind === 'shop' ? 1.5 : 2.3)) {
      r.setWeapon(R.gun); r.aiming = true;
      r.say(pick(LINES[T.kind]));
      if (T.kind === 'ped') { T.who.state = 'surrender'; T.who.timer = 7; if (G.dialogPed === T.who) UI.closeDialog(); }
      if (T.kind === 'shop') { T.who.state = 'surrender'; T.who.timer = 8; }
      if (T.kind === 'player') UI.notify(`<b>${r.name.replace(' (robber)', '')}</b> is mugging you: fight back or lose some cash.`, 4000);
      setState(r, 'rob', T.kind === 'shop' ? 6 : 4);
      report(r, T.kind === 'shop' ? `Armed robbery at <b>${T.shop.name || 'a shop'}</b>` : 'Street robbery');
    }
    return;
  }
  if (R.state === 'rob') {
    const w = T.who;
    if (w.dead || w.removed) { setState(r, 'escape', 22); return; }
    r.face(w.pos.x, w.pos.z, dt, 10);
    if (T.kind === 'player' && dist(r.pos, w.pos) > 7) { r.say('Get back here!'); setState(r, 'stalk', 12); r.aiming = false; return; }
    if (R.t > 0) return;
    let take = 0;
    if (T.kind === 'ped') { take = w.cash || randi(20, 120); w.cash = 0; w.flee(r); }
    else if (T.kind === 'shop') { take = randi(250, 900); w.state = 'cower'; w.timer = 10; }
    else { take = Math.min(2500, Math.max(20, Math.floor(G.money * 0.08))); G.money -= take; UI.notify(`You were robbed of <b>$${take.toLocaleString()}</b>.`, 3500); }
    R.loot += take;
    r.say(pick(LINES.escape));
    setState(r, 'escape', 25);
    return;
  }
  if (R.state === 'escape') {
    r.aiming = false;
    if (!R.run) { R.run = true; R.block = null; R.dir = Math.random() < 0.5 ? 1 : -1; }
    ringMove(r, 6.2, dt);
    if (R.t <= 0) {
      // got away: blend back into the crowd (or vanish if nobody is looking)
      if (dist(r.pos, pp()) > 110) { r.remove(); return; }
      setState(r, 'scout', rand(30, 60)); R.run = null; r.setWeapon(null);
    }
    return;
  }
  if (R.state === 'caught') {
    r.aiming = false; r.state = 'surrender'; r.timer = 99;
    return;
  }
}

// ------------------------------------------------------------------ police response
function report(r, what) {
  const d = dist(r.pos, pp());
  if (d < 160) UI.notify(`🚨 ${what} near <b>${areaName(r.pos.x, r.pos.z)}</b>. Stop the robber for a reward.`, 4500);
  r.robber.reported = true;
  if (d > 220 || Math.random() < 0.25) return;
  const at = streetPoint(r.pos.x, r.pos.z, 35, 70);
  if (!at) return;
  const cop = new Person('cop', at[0], at[1]);
  cop.task = copTask; cop.chase = r; cop.taskT = 60; cop.noFreeze = true;
  r.robber.cop = cop;
}

function copTask(c, dt) {
  const r = c.chase;
  c.taskT -= dt;
  if (!r || r.removed || c.taskT <= 0) { c.task = null; c.noFreeze = false; return; }
  if (r.dead) { c.say('Suspect down. Send a bus.'); c.task = null; c.noFreeze = false; return; }
  const d = dist(c.pos, r.pos);
  if (r.robber.state === 'caught') {
    if (d > 1.6) { c.goTo(r.pos.x, r.pos.z, d > 8 ? 5.5 : 2, dt); return; }
    c.face(r.pos.x, r.pos.z, dt);
    c.cuffT = (c.cuffT || 0) + dt;
    if (c.cuffT > 6) { r.remove(); c.say('Suspect in custody.'); c.task = null; c.noFreeze = false; }
    return;
  }
  if (!c.shouted && d < 25) { c.shouted = true; c.say(pick(['Police! Stop right there!', 'Drop it! On the ground!', 'Freeze! Police!'])); }
  if (d > 1.4) c.goTo(r.pos.x, r.pos.z, 6.4, dt, 10);
  else catchRobber(r, false);
}

function catchRobber(r, byPlayer) {
  const R = r.robber;
  if (R.state === 'caught') return;
  setState(r, 'caught'); r.setWeapon(null); r.aiming = false;
  r.say(pick(LINES.caught));
  if (R.loot > 0) { FX.dropCash(r.pos.x + 0.8, r.pos.y, r.pos.z, R.loot); R.loot = 0; }
  if (byPlayer) reward(r);
}

function reward(r) {
  if (r.robber.paid) return;
  r.robber.paid = true;
  const bounty = r.robber.state === 'caught' || r.dead ? 250 : 0;
  if (!bounty) return;
  G.money += bounty;
  UI.notify(`Robber stopped! Reward: <b>$${bounty}</b>${r.dead ? '' : '. The police will take it from here.'}`, 4000);
}

// called from people.js when a robber is hurt or killed: no crime for stopping a robber
export function robberHurt(r, src) {
  if (src !== G.player) return;
  const R = r.robber;
  if (r.dead) {
    if (R.loot > 0) { FX.dropCash(r.pos.x + 0.6, r.pos.y, r.pos.z, R.loot); R.loot = 0; }
    reward(r);
    return;
  }
  if (r.health < r.maxHealth * 0.45 && R.state !== 'caught') { catchRobber(r, true); return; }
  if (R.state === 'stalk' || R.state === 'scout' || R.state === 'rob') {
    if (Math.random() < 0.5) { r.say(pick(LINES.escape)); setState(r, 'escape', 25); }
    else { r.setWeapon(R.gun); r.startFight(G.player); }
  }
}

export function updateRobbers(dt) {
  for (let i = ROBBERS.length - 1; i >= 0; i--) {
    const r = ROBBERS[i];
    if (r.removed) { ROBBERS.splice(i, 1); continue; }
    if (r.robber.state !== 'caught' || r.dead) continue;
    // caught by the player with no officer around: one is sent to make the arrest
    r.robber.ct = (r.robber.ct || 0) + dt;
    const cop = r.robber.cop;
    if ((!cop || cop.dead || cop.removed || !cop.task) && r.robber.ct > 4 && !r.robber.sent) {
      r.robber.sent = true;
      const at = streetPoint(r.pos.x, r.pos.z, 25, 50);
      if (at) { const c = new Person('cop', at[0], at[1]); c.task = copTask; c.chase = r; c.taskT = 60; c.noFreeze = true; r.robber.cop = c; }
    }
    if (r.robber.ct > 70) r.remove();
  }
  spawnT -= dt * (G.isNight ? 1.8 : 1);
  if (spawnT > 0) return;
  spawnT = rand(55, 110);
  const live = ROBBERS.filter((r) => !r.dead && r.robber.state !== 'caught').length;
  if (live < 2 && !G.player.dead) spawnRobber();
}
export function robbers() { return ROBBERS; }
G.spawnRobber = spawnRobber;
G.onRobberHurt = robberHurt;
