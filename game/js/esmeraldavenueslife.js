// Life in Isla Esmeralda's three venues (the meshes are in esmeraldavenues.js):
//  - Estadio Esmeralda: CD Esmeralda play at home every evening at 19:00, and on Sundays at 13:00 too. A match is
//    45 min, 15 min half-time, 45 min (1 real second = 1 game minute). Within ~230 m of the pitch the match is played
//    out by 22 players, two keepers, a referee and a ball (passes, shots, saves, goals); further away the score moves
//    on by chance, minute by minute. The scoreboard, the crowd (fills an hour before kick-off), the floodlights and fans
//    walking to and from the gates follow it. Tickets ($25) at the taquilla put you in a seat in the north stand
//    (E leaves, Space skips ahead); the club shop sells the jersey, Bar El Gol food. Results are saved.
//  - Plaza Las Palmas (9:00–22:00): six shops (clothes, electronics, pharmacy, sports, jeweller, bookshop), a food
//    court, the Cine Las Palmas (a film is 2 h), shoppers who browse, eat and go to the cinema, a security guard.
//  - Universidad de Esmeralda: enrol at the Rectorado ($1,500) in one of three degrees; weekday lectures 8:00–17:00 in
//    your faculty end with a question (a right answer is a credit, two lectures a day at most); 6 credits and you
//    graduate. The library (study: the next question has one wrong answer struck out), the cafeteria, students
//    walking between faculties, sitting on benches and on the lawn, chatting.
import * as THREE from 'three';
import { G, rand, pick } from './game.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { menu } from './island.js';
import { Person } from './people.js';
import { randomLook, recolor } from './assets.js';
import { Ride } from './esmeraldatransit.js';
import { VEN } from './esmeraldavenues.js';

const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const money = (n) => '$' + Math.round(n).toLocaleString();
const nowMin = () => 540 + G.time + (G.clockOffset || 0);
const hourNow = () => (((nowMin() / 60) % 24) + 24) % 24;
const dayNo = () => Math.floor(nowMin() / 1440);
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (d = dayNo()) => d % 7 !== 0 && d % 7 !== 6;
const hhmm = (m) => { m = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`; };
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 800);
}
let hudEl = null;
function hudLine(html) {
  if (!hudEl) {
    hudEl = document.createElement('div');
    hudEl.style.cssText = 'position:fixed;top:112px;left:50%;transform:translateX(-50%);color:#fff;font:700 16px system-ui,Segoe UI,Arial;text-shadow:0 2px 4px #000;z-index:6;pointer-events:none;text-align:center';
    document.body.appendChild(hudEl);
  }
  if (hudEl.innerHTML !== html) hudEl.innerHTML = html;
}
const souvenir = (s) => (G.souvenirs || (G.souvenirs = [])).push(s);
const hash = (n) => { let x = Math.floor(n) * 2654435761 % 4294967296; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };

// saved state
const W = { results: [], match: null, tickets: 0, ticketFor: -1, films: 0, books: [], uni: { degree: null, credits: 0, graduated: false, day: -1, today: 0, boost: false, answered: 0 } };

// ================================================================== the stadium
const OPP = [
  { name: 'Verano City FC', short: 'VERANO CITY', shirt: 0x2f6fb0, pants: 0xffffff },
  { name: 'Solana United', short: 'SOLANA UTD', shirt: 0xe6a817, pants: 0x1d1d1d },
  { name: 'Celeste SC', short: 'CELESTE SC', shirt: 0x7fc8f8, pants: 0x1d3557 },
  { name: 'Ceniza Volcanes', short: 'CENIZA', shirt: 0xc0392b, pants: 0x1d1d1d },
  { name: 'Sawgrass Gators', short: 'SAWGRASS', shirt: 0x6a994e, pants: 0xf2e6c8 },
];
const HOME_XI = ['Iker Mendoza', 'Rafa Quintero', 'Toni Ferrer', 'Lucho Paredes', 'Dani Ochoa', 'Juanma Rey', 'Kike Salvatierra', 'Óscar Lugo', 'Pablo Ibarra', 'Nico Barrios', 'Santi Herrera'];
const AWAY_XI = ['Marcus Hale', 'Leo Brandt', 'Tomás Vidal', 'Jayden Cole', 'Ruben Soto', 'Andre Mills', 'Caleb Ortiz', 'Mateo Cruz', 'Devon Price', 'Luis Navarro', 'Ty Reeves'];
// a 4-4-2 for the side attacking +x: [x across the pitch -1..1 (own goal to theirs), z -1..1]
const FORM = [[-0.95, 0], [-0.62, -0.62], [-0.66, -0.2], [-0.66, 0.2], [-0.62, 0.62], [-0.18, -0.66], [-0.24, -0.22], [-0.24, 0.22], [-0.18, 0.66], [0.22, -0.2], [0.26, 0.18]];
const HALF_X = 52.5, HALF_Z = 34, GOAL_W = 3.66;

function kickoffsOn(day) { const k = [19 * 60]; if (day % 7 === 0) k.unshift(13 * 60); return k.map((m) => day * 1440 + m); }
function matchAround(n) {
  for (const d of [Math.floor(n / 1440) - 1, Math.floor(n / 1440)]) for (const ko of kickoffsOn(d)) if (n >= ko - 90 && n < ko + 130) return ko;
  return null;
}
function nextKickoff(n) { for (let d = Math.floor(n / 1440); d < Math.floor(n / 1440) + 3; d++) for (const ko of kickoffsOn(d)) if (ko > n) return ko; return null; }
const oppFor = (ko) => OPP[Math.floor(hash(ko) * OPP.length)];
// minute of play shown to the crowd: 1..45 first half, 46..90 second; 'HT' / 'FT' / null before
function clockOf(m) {
  if (m < 0) return { phase: 'pre' };
  if (m < 45) return { phase: '1st', min: Math.floor(m) + 1, play: true };
  if (m < 60) return { phase: 'ht' };
  if (m < 105) return { phase: '2nd', min: Math.floor(m) - 14, play: true };
  return { phase: 'ft' };
}
let M = null;                     // the match in its window: { ko, opp, h, a, simMin, goals:[], done }
function ensureMatch(n) {
  const ko = matchAround(n);
  if (ko === null) { M = null; W.match = null; return null; }
  if (!M || M.ko !== ko) {
    M = (W.match && W.match.ko === ko) ? W.match : { ko, opp: OPP.indexOf(oppFor(ko)), h: 0, a: 0, simMin: 0, goals: [], done: false, att: 0.6 + hash(ko + 7) * 0.32 };
    W.match = M;
  }
  return M;
}
function scoreGoal(home, minute, who, live) {
  if (!M) return;
  if (home) M.h++; else M.a++;
  M.goals.push({ home, min: minute, who });
  const near = stadiumNear();
  if (near || watching()) {
    UI.notify(`⚽ <b>${home ? '¡GOOOL!' : 'Goal'}</b> ${minute}' ${who} • CD Esmeralda ${M.h}–${M.a} ${OPP[M.opp].name}`, 5000);
    if (home) { cheer.t = 4; } else { cheer.t = 0; }
  }
  void live;
}
// the score moves on minute by minute (by chance when nobody is watching, by the live match when the player is near)
function advanceMatch(n, liveOK) {
  if (!M) return;
  const m = Math.min(105, Math.floor(n - M.ko));
  while (M.simMin < m) {
    const k = M.simMin, c = clockOf(k);
    const caughtUp = m - k <= 2;
    if (c.play && !(liveOK && caughtUp)) {
      if (Math.random() < 0.021) scoreGoal(true, c.min, pick(HOME_XI.slice(5)), false);
      if (Math.random() < 0.017) scoreGoal(false, c.min, pick(AWAY_XI.slice(5)), false);
    } else if (c.play && live.attackT <= 0) {
      // a live match: now and then one side breaks forward (a minute is one real second, so play alone is too slow to score)
      if (Math.random() < 0.075) startAttack(0); else if (Math.random() < 0.065) startAttack(1);
    }
    M.simMin++;
  }
  if (m >= 105 && !M.done) {
    M.done = true;
    W.results.unshift({ ko: M.ko, opp: M.opp, h: M.h, a: M.a });
    W.results.length = Math.min(W.results.length, 12);
    if (stadiumNear() || watching()) UI.notify(`🏁 Full time: <b>CD Esmeralda ${M.h}–${M.a} ${OPP[M.opp].name}</b>${M.h > M.a ? ' • ¡Victoria!' : M.h === M.a ? ' • a draw' : ''}`, 6000);
    G.save && G.save();
  }
}
const stadiumNear = (r = 230) => { const S = VEN.stadium, p = ppos(); return !!S && Math.hypot(p.x - S.px, p.z - S.pz) < r; };

// ---- the scoreboard
let boardKey = '';
function drawBoard() {
  const S = VEN.stadium; if (!S) return;
  const n = nowMin();
  let top, mid, bot;
  if (M) {
    const c = clockOf(n - M.ko), o = OPP[M.opp];
    top = ['CD ESMERALDA', `${M.h} - ${M.a}`, o.short];
    mid = c.phase === 'pre' ? `KICK-OFF ${hhmm(M.ko)}` : c.phase === 'ht' ? 'HALF-TIME' : c.phase === 'ft' ? 'FULL TIME' : `${c.min}'`;
    const last = M.goals[M.goals.length - 1];
    bot = last ? `⚽ ${last.min}' ${last.who.toUpperCase()}` : 'LIGA DE LAS ISLAS';
  } else {
    const ko = nextKickoff(n), o = oppFor(ko), r = W.results[0];
    top = ['ESTADIO', 'ESMERALDA', ''];
    mid = `NEXT: ${DAYS[Math.floor(ko / 1440) % 7].toUpperCase()} ${hhmm(ko)} v ${o.short}`;
    bot = r ? `LAST: CD ESMERALDA ${r.h}-${r.a} ${OPP[r.opp].short}` : '¡VAMOS ESMERALDA!';
  }
  const key = top.join('|') + mid + bot;
  if (key === boardKey) return; boardKey = key;
  const c = S.board.canvas, x = c.getContext('2d');
  x.fillStyle = '#05080b'; x.fillRect(0, 0, 1024, 320);
  x.strokeStyle = '#1f8a4c'; x.lineWidth = 8; x.strokeRect(6, 6, 1012, 308);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  if (M) {
    x.fillStyle = '#ffffff'; x.font = '700 50px Segoe UI, Arial';
    x.fillText(top[0], 230, 80); x.fillText(top[2], 794, 80);
    x.fillStyle = '#ffd24a'; x.font = '800 110px Consolas, monospace'; x.fillText(top[1], 512, 96);
    x.fillStyle = '#7dffb0'; x.font = '700 58px Consolas, monospace'; x.fillText(mid, 512, 196);
  } else {
    x.fillStyle = '#ffffff'; x.font = '800 74px Segoe UI, Arial'; x.fillText('ESTADIO ESMERALDA', 512, 84);
    x.fillStyle = '#7dffb0'; x.font = '700 44px Consolas, monospace'; x.fillText(mid, 512, 190);
  }
  x.fillStyle = '#c8d4dc'; x.font = '600 36px Segoe UI, Arial'; x.fillText(bot, 512, 270);
  S.board.tex.needsUpdate = true;
}

// ---- the crowd and the floodlights
const cheer = { t: 0, on: false };
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _yAx = new THREE.Vector3(0, 1, 0);
function crowdFill(n) {
  if (!M) return 0;
  const m = n - M.ko, att = M.att;
  if (m < -60) return 0;
  if (m < 0) return att * (m + 60) / 60;
  if (m < 105) return att;
  if (m < 125) return att * (1 - (m - 105) / 20);
  return 0;
}
let crowdN = -1;
function updateCrowd(dt) {
  const S = VEN.stadium; if (!S) return;
  const want = Math.floor(S.seats.length * crowdFill(nowMin()));
  if (want !== crowdN) { crowdN = want; S.bodies.count = S.heads.count = want; S.bodies.visible = S.heads.visible = want > 0; }
  // a goal: the stands jump for a few seconds (only drawn near the stadium)
  if (cheer.t > 0 && want > 0 && stadiumNear(400)) {
    cheer.t -= dt; cheer.on = true;
    const t = G.time * 9;
    for (let i = 0; i < want; i++) {
      const s = S.seats[i], up = Math.max(0, Math.sin(t + i * 1.7)) * 0.35 * (cheer.t > 0 ? 1 : 0);
      _m4.compose(_v.set(s.x, s.y + up, s.z), _q.setFromAxisAngle(_yAx, s.h), _one);
      S.bodies.setMatrixAt(i, _m4); S.heads.setMatrixAt(i, _m4);
    }
    S.bodies.instanceMatrix.needsUpdate = true; S.heads.instanceMatrix.needsUpdate = true;
  } else if (cheer.on) {
    cheer.on = false; cheer.t = 0;
    for (let i = 0; i < S.seats.length; i++) { const s = S.seats[i]; _m4.compose(_v.set(s.x, s.y, s.z), _q.setFromAxisAngle(_yAx, s.h), _one); S.bodies.setMatrixAt(i, _m4); S.heads.setMatrixAt(i, _m4); }
    S.bodies.instanceMatrix.needsUpdate = true; S.heads.instanceMatrix.needsUpdate = true;
  }
  const n = nowMin(), lit = M && n > M.ko - 75 && n < M.ko + 130 && (G.isNight || hourNow() >= 18);
  S.lampM.emissiveIntensity = lit ? 3.2 : 0.1;
}

// ---- the live match: 22 players, a referee, a ball
const live = { on: false, team: [[], []], ref: null, ball: null, bv: [0, 0], holder: null, holdT: 0, pauseT: 0, chaser: [null, null], chaseT: 0, lastTouch: 0, kickTeam: 0, stats: { kicks: 0, long: 0, shots: 0, attacks: 0, saves: 0 }, attackT: 0, attackTeam: 0 };
function startAttack(team) {
  if (!live.on || live.pauseT > 0 || live.holder) return;
  live.attackT = 7; live.attackTeam = team; live.lastTouch = team; live.stats.attacks++;
}
let ballMesh = null;
function footballer(team, i, opp) {
  const S = VEN.stadium, keeper = i === 0;
  const look = { ...randomLook('ped') };
  if (team === 0) Object.assign(look, keeper ? { shirt: 0xf2c14e, pants: 0x1d1d1d } : { shirt: 0x1f8a4c, pants: 0xffffff }, { hat: null, glasses: null });
  else Object.assign(look, keeper ? { shirt: 0x8e44ad, pants: 0x1d1d1d } : { shirt: opp.shirt, pants: opp.pants }, { hat: null, glasses: null });
  const [bx, bz] = homeSpot(team, i, 0, 0, true);
  const p = new Person('ped', bx, bz, { look });
  p.noRecycle = true; p.noFreeze = true; p.state = 'idle'; p.walkSpeed = 1.4;
  p.name = (team === 0 ? HOME_XI : AWAY_XI)[i]; p.fb = { team, i, keeper, kickCD: 0 };
  p.task = footballTask;
  void S;
  return p;
}
// where player i of a team stands: its formation spot, shifted with the ball (kick-off: in its own half)
function homeSpot(team, i, bx, bz, kickoff = false) {
  const S = VEN.stadium, dir = team === 0 ? 1 : -1, [fx, fz] = FORM[i];
  let x = fx * HALF_X * 0.86, z = fz * HALF_Z * 0.8;
  if (!kickoff && i) { x += (bx * dir) * 0.38; z += bz * 0.22; x = Math.max(-HALF_X + 6, Math.min(HALF_X - 4, x)); }
  if (kickoff) x = Math.min(x, -2);
  return [S.px + x * dir, S.pz + z];
}
function startLive() {
  if (live.on || !M) return;
  const S = VEN.stadium, o = OPP[M.opp];
  live.on = true;
  for (let t = 0; t < 2; t++) for (let i = 0; i < 11; i++) live.team[t].push(footballer(t, i, o));
  const rl = { ...randomLook('ped'), shirt: 0x111111, pants: 0x111111, hat: null, glasses: null };
  live.ref = new Person('ped', S.px, S.pz + 6, { look: rl }); live.ref.noRecycle = true; live.ref.noFreeze = true; live.ref.state = 'idle'; live.ref.name = 'the referee';
  live.ref.task = (q, d) => { const b = live.ball; const [tx, tz] = [b.x - 8, b.z + (b.z > S.pz ? -10 : 10)]; const dd = Math.hypot(tx - q.pos.x, tz - q.pos.z); if (dd > 1.5) q.goTo(tx, tz, Math.min(5, dd), d, 6); q.face(b.x, b.z, d, 4); };
  if (!ballMesh) {
    ballMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    ballMesh.castShadow = true; ballMesh.userData.noBatch = true; G.scene.add(ballMesh);
  }
  ballMesh.visible = true;
  live.ball = { x: S.px, z: S.pz }; live.bv = [0, 0]; live.holder = null; live.pauseT = 2; live.kickTeam = 0;
}
function stopLive() {
  if (!live.on) return;
  live.on = false;
  for (const t of live.team) { for (const p of t) if (!p.removed) p.remove(); t.length = 0; }
  if (live.ref && !live.ref.removed) live.ref.remove(); live.ref = null;
  if (ballMesh) ballMesh.visible = false;
}
const fit = (p) => !p.removed && !p.dead && (p.state === 'idle' || p.state === 'walk');
function resetKickoff(team) {
  const S = VEN.stadium;
  live.ball.x = S.px; live.ball.z = S.pz; live.bv = [0, 0]; live.holder = null; live.pauseT = 3; live.kickTeam = team;
}
function kick(p, tx, tz, speed) {
  const b = live.ball, dx = tx - b.x, dz = tz - b.z, l = Math.hypot(dx, dz) || 1;
  live.bv = [dx / l * speed, dz / l * speed]; live.holder = null; live.lastTouch = p.fb.team; p.fb.kickCD = 0.7;
  live.stats.kicks++; if (speed > 18) live.stats.long++;
}
function playerAct(p) {
  // the player on the ball decides: shoot, pass forward, or run with it
  const S = VEN.stadium, t = p.fb.team, dir = t === 0 ? 1 : -1, b = live.ball;
  const gx = S.px + dir * HALF_X, toGoal = Math.hypot(gx - b.x, S.pz - b.z);
  const attacking = live.attackT > 0 && live.attackTeam === t;
  if (attacking && toGoal >= 24) { kick(p, b.x + dir * 7, b.z + (S.pz - b.z) * 0.25 + rand(-1.5, 1.5), 8.2); live.attackT = Math.max(live.attackT, 2); return; }   // drive at goal
  if (toGoal < (attacking ? 24 : 26) && Math.random() < (attacking ? 0.9 : 0.55)) {
    const miss = Math.random() < (attacking ? 0.22 : 0.35), tz = S.pz + (miss ? pick([-1, 1]) * rand(3.9, 7) : rand(-GOAL_W + 0.4, GOAL_W - 0.4));
    live.stats.shots++; kick(p, gx + dir * 2, tz, rand(19, 25)); p.say && Math.random() < 0.2 && p.say(pick(['¡Toma!', 'Shoot!', '¡Ahí va!']), false);
    return;
  }
  const mates = live.team[t].filter((q) => q !== p && fit(q) && !q.fb.keeper);
  const ahead = mates.filter((q) => (q.pos.x - b.x) * dir > 2 && Math.hypot(q.pos.x - b.x, q.pos.z - b.z) < 30);
  const opps = live.team[1 - t].filter(fit);
  const pressed = opps.some((q) => Math.hypot(q.pos.x - b.x, q.pos.z - b.z) < 3.5);
  if (ahead.length && (pressed || Math.random() < 0.45)) {
    const q = pick(ahead), lead = 2.5;
    const tx = q.pos.x + dir * lead, tz = q.pos.z, d = Math.hypot(tx - b.x, tz - b.z);
    kick(p, tx, tz, Math.min(22, 0.85 * d + 3));
    return;
  }
  if (pressed && mates.length) { const q = pick(mates); kick(p, q.pos.x, q.pos.z, Math.min(20, 0.85 * Math.hypot(q.pos.x - b.x, q.pos.z - b.z) + 3)); return; }
  kick(p, b.x + dir * 6, b.z + rand(-2, 2) - (b.z - S.pz) * 0.1, 7.2);   // run with it
}
function footballTask(p, dt) {
  if (!live.on || !live.ball) return;
  const S = VEN.stadium, f = p.fb, b = live.ball, dir = f.team === 0 ? 1 : -1;
  f.kickCD -= dt;
  const c = M ? clockOf(nowMin() - M.ko) : { phase: 'ft' };
  if (!c.play) {
    // before the match and at half-time they wait in their half; at full time they head for the tunnel
    const [tx, tz] = c.phase === 'ft' ? VEN.stadium.tunnel : homeSpot(f.team, f.i, 0, 0, true);
    const d = Math.hypot(tx - p.pos.x, tz - p.pos.z);
    if (d > 0.8) p.goTo(tx, tz, Math.min(2.2, d), dt, 6); else p.face(S.px, S.pz, dt, 3);
    p.pose = null;
    return;
  }
  const db = Math.hypot(b.x - p.pos.x, b.z - p.pos.z);
  if (f.keeper) {
    const gx = S.px - dir * (HALF_X - 1.2);
    const coming = (live.bv[0] * -dir) > 4;
    let tz = S.pz + Math.max(-3, Math.min(3, (b.z - S.pz) * 0.18));
    if (coming && Math.abs(b.x - gx) < 20) { const tt = Math.abs((gx - b.x) / (live.bv[0] || 1)); tz = Math.max(S.pz - 3.4, Math.min(S.pz + 3.4, b.z + live.bv[1] * tt)); }
    const sp = coming ? 5 : 2.2, d = Math.hypot(gx - p.pos.x, tz - p.pos.z);
    if (live.holder === p) { p.face(S.px, S.pz, dt, 4); return; }
    if (d > 0.2) p.goTo(gx, tz, Math.min(sp, d * 3), dt, 9);
    p.face(b.x, b.z, dt, 6);
    // a save, or picking up a loose ball in his box
    const speed = Math.hypot(...live.bv);
    if (db < 1.5 && !live.holder && live.pauseT <= 0 && Math.abs(b.x - S.px) > HALF_X - 16) {
      if (speed > 12) live.attackT = 0;
      if (speed < 4 || Math.random() < (live.attackTeam !== f.team && speed > 12 ? 0.55 : 0.72)) { if (speed > 12) live.stats.saves++; live.holder = p; live.holdT = 1.4; live.bv = [0, 0]; if (speed > 12 && stadiumNear()) p.say(pick(['¡Mía!', 'Got it!', '¡Paradón!']), false); }
      else live.bv = [-live.bv[0] * 0.4, rand(-8, 8)];   // parried
    }
    return;
  }
  if (live.pauseT > 0) {   // a goal or a kick-off: everyone back to their spot
    const [tx, tz] = homeSpot(f.team, f.i, 0, 0, true);
    const d = Math.hypot(tx - p.pos.x, tz - p.pos.z); if (d > 0.6) p.goTo(tx, tz, Math.min(4, d), dt, 6); else p.face(b.x, b.z, dt, 3);
    return;
  }
  if (live.chaser[f.team] === p) {
    // the side without the ball presses a little slower than the dribbler runs
    p.goTo(b.x, b.z, live.lastTouch === f.team ? 6.4 : 5.6, dt, 10);
    if (db < 0.9) touch(p);
    return;
  }
  const [tx, tz] = homeSpot(f.team, f.i, b.x - S.px, b.z - S.pz);
  const d = Math.hypot(tx - p.pos.x, tz - p.pos.z);
  if (d > 1) p.goTo(tx, tz, Math.min(4.5, d * 0.9), dt, 6); else p.face(b.x, b.z, dt, 3);
  if (db < 0.8) touch(p);   // the ball came to him
}
// a player reaches the ball: his own side's ball he plays; the other side's he has to win (a tackle, ~1 in 3)
function touch(p) {
  const f = p.fb;
  if (f.kickCD > 0 || live.holder || Math.hypot(...live.bv) > 10) return;
  const odds = live.attackT > 0 && live.attackTeam !== f.team ? 0.08 : 0.33;
  if (live.lastTouch !== f.team && Math.random() > odds) { f.kickCD = 0.9; return; }
  if (live.attackT > 0 && live.attackTeam !== f.team) live.attackT = 0;   // won it back
  playerAct(p);
}
function updateLive(dt) {
  const S = VEN.stadium, b = live.ball;
  live.attackT -= dt;
  if (live.pauseT > 0) {
    live.attackT = 0;
    live.pauseT -= dt;
    if (live.pauseT < 1.6 && Math.abs(b.x - S.px) > HALF_X) { b.x = S.px; b.z = S.pz; live.bv = [0, 0]; }
    if (live.pauseT <= 0) {   // kick-off: the side to kick off plays it back
      const k = live.team[live.kickTeam].filter((q) => fit(q) && !q.fb.keeper);
      if (k.length) { const q = k.reduce((a, c) => (Math.hypot(c.pos.x - b.x, c.pos.z - b.z) < Math.hypot(a.pos.x - b.x, a.pos.z - b.z) ? c : a)); const dir = live.kickTeam === 0 ? 1 : -1; kick(q, b.x - dir * 12, b.z + rand(-6, 6), 11); }
    }
  }
  // who chases the ball: the nearest outfield player of each side
  live.chaseT -= dt;
  if (live.chaseT <= 0) {
    live.chaseT = 0.3;
    for (let t = 0; t < 2; t++) {
      let best = null, bd = 1e9;
      for (const q of live.team[t]) if (fit(q) && !q.fb.keeper) { const d = Math.hypot(q.pos.x - b.x, q.pos.z - b.z); if (d < bd) { bd = d; best = q; } }
      live.chaser[t] = best;
    }
  }
  // the ball
  if (live.holder) {
    const k = live.holder; b.x = k.pos.x + Math.sin(k.heading) * 0.5; b.z = k.pos.z + Math.cos(k.heading) * 0.5;
    live.holdT -= dt;
    if (live.holdT <= 0 || !fit(k)) {
      const t = k.fb.team, mates = live.team[t].filter((q) => q !== k && fit(q));
      const q = mates.length ? pick(mates) : null;
      if (q) kick(k, q.pos.x, q.pos.z, Math.min(24, 0.8 * Math.hypot(q.pos.x - b.x, q.pos.z - b.z) + 4)); else live.holder = null;
    }
  } else {
    b.x += live.bv[0] * dt; b.z += live.bv[1] * dt;
    const fr = Math.exp(-0.8 * dt); live.bv[0] *= fr; live.bv[1] *= fr;
    if (Math.hypot(...live.bv) < 0.15) live.bv = [0, 0];
    const ox = b.x - S.px, oz = b.z - S.pz;
    if (Math.abs(ox) > HALF_X && live.pauseT <= 0) {
      if (Math.abs(oz) < GOAL_W) {   // a goal: the side attacking that end scores
        const home = ox > 0, team = home ? 0 : 1;
        const sc = live.lastTouch === team && live.chaser[team] ? live.chaser[team] : pick(live.team[team].slice(5).filter(fit).concat(live.team[team].slice(1)));
        const c = clockOf(nowMin() - M.ko);
        b.x = S.px + Math.sign(ox) * (HALF_X + 1.2); live.bv = [0, 0];
        if (c.play) scoreGoal(home, c.min, sc ? sc.name : (home ? HOME_XI : AWAY_XI)[9], true);
        resetKickoff(home ? 1 : 0); live.pauseT = 4;
        live.ball.x = S.px + Math.sign(ox) * (HALF_X + 1.2);   // in the net; back to the centre spot during the pause
      } else {                       // a goal kick to the keeper at that end
        const t = ox > 0 ? 1 : 0, k = live.team[t][0];
        b.x = S.px + Math.sign(ox) * (HALF_X - 5); b.z = S.pz; live.bv = [0, 0];
        if (k && fit(k)) { live.holder = k; live.holdT = 1.5; }
      }
    }
    if (Math.abs(oz) > HALF_Z) { b.z = S.pz + Math.sign(oz) * (HALF_Z - 0.5); live.bv = [live.bv[0] * 0.3, -live.bv[1] * 0.2]; }   // a throw-in, near enough
  }
  if (ballMesh) { ballMesh.position.set(b.x, S.y0 + 0.15, b.z); ballMesh.rotation.x += live.bv[1] * dt * 9; ballMesh.rotation.z -= live.bv[0] * dt * 9; }
}

// ---- watching from a seat in the north stand
let seatRide = null;
const watching = () => !!seatRide && P().vehicle === seatRide;
function takeSeat() {
  const S = VEN.stadium;
  if (P().vehicle) { UI.notify('Get out of the vehicle first.'); return false; }
  UI.closeMenu && UI.closeMenu();
  fade(() => {
    if (!seatRide) {
      const g = new THREE.Group();
      seatRide = new Ride('Your seat · Estadio Esmeralda', 'seat', g, [[0, 0.05, 0]], 1.2, 0.9);
      seatRide.ridePrompt = (I) => seatPrompt(I);
    }
    seatRide.place(S.seat.x, S.seat.y, S.seat.z, S.seat.h);
    P().enterVehicle(seatRide, 0);
    UI.notify('🏟️ Your seat in the Tribuna Norte, row 4. <b>E</b> leave • <b>Space</b> skip ahead', 6000);
  });
  return true;
}
function leaveSeat() {
  const S = VEN.stadium;
  fade(() => {
    if (watching()) P().exitVehicle();
    const [gx, gz] = S.gates.north;
    P().pos.set(gx, S.y0 + 0.1, gz + 2); P().vy = 0; P().heading = 0; hudLine('');
    G.save && G.save();
  });
}
function skipAhead() {
  if (!M) return;
  const m = nowMin() - M.ko, c = clockOf(m);
  const to = c.phase === 'pre' ? 0 : c.phase === '1st' ? 45 : c.phase === 'ht' ? 60 : c.phase === '2nd' ? 105 : null;
  if (to === null) { UI.notify('The match is over.'); return; }
  fade(() => { G.clockOffset = (G.clockOffset || 0) + (to - m) + 0.5; UI.notify(to === 0 ? 'The teams walk out...' : to === 45 ? 'Half-time.' : to === 60 ? 'The second half begins.' : 'The final whistle.', 3000); });
}
function seatPrompt(I) {
  UI.prompt('<b>E</b> leave your seat  •  <b>Space</b> skip ahead');
  if (M) { const c = clockOf(nowMin() - M.ko); hudLine(`🏟️ CD Esmeralda <b>${M.h}–${M.a}</b> ${OPP[M.opp].name} • ${c.phase === 'pre' ? 'kick-off ' + hhmm(M.ko) : c.phase === 'ht' ? 'half-time' : c.phase === 'ft' ? 'full time' : c.min + "'"}`); }
  else hudLine('🏟️ Estadio Esmeralda • no match on');
  if (I.pressed('KeyE') || I.pressed('KeyF')) leaveSeat();
  else if (I.pressed('Space')) skipAhead();
}

// ---- fans walking to and from the gates
const fans = [];
function fanLook() { const l = { ...randomLook('ped') }; const r = Math.random(); if (r < 0.55) l.shirt = 0x1f8a4c; else if (r < 0.75) l.shirt = 0xffffff; return l; }
function spawnFan(inbound) {
  const S = VEN.stadium, [x0, x1, z0, z1] = S.plaza;
  const gates = [S.gates.north, S.gates.west, S.gates.east];
  const g = pick(gates);
  const out = g === S.gates.west ? [rand(-984, -956), S.pz + rand(-14, 14)] : g === S.gates.east ? [S.px + 92, S.pz + rand(-30, 30)] : [rand(x0, x1), z1 - rand(0, 4)];
  const [sx, sz] = inbound ? out : g, [tx, tz] = inbound ? g : out;
  const p = new Person('ped', sx + rand(-2, 2), sz + rand(-2, 2), { look: fanLook() });
  p.noRecycle = true; p.state = 'idle'; p.walkSpeed = rand(1.1, 1.5);
  p.fan = { tx: tx + rand(-1.5, 1.5), tz: tz + rand(-1.5, 1.5), stuck: 0 };
  p.task = (q, d) => {
    const f = q.fan, before = Math.hypot(f.tx - q.pos.x, f.tz - q.pos.z);
    const dd = q.goTo(f.tx, f.tz, q.walkSpeed, d, 6);
    f.stuck = before - Math.hypot(f.tx - q.pos.x, f.tz - q.pos.z) < q.walkSpeed * d * 0.2 ? f.stuck + d : 0;
    if (dd < 1.2 || f.stuck > 6) q.remove();
    else if (Math.random() < d * 0.02 && stadiumNear(60)) q.say(pick(['¡Vamos Esmeralda!', '¡Esmeralda, Esmeralda!', 'We win tonight!', '¡Dale verde!', 'Three points, easy.']), false);
  };
  fans.push(p);
}
function updateFans(dt) {
  for (let i = fans.length - 1; i >= 0; i--) if (fans[i].removed || fans[i].dead) fans.splice(i, 1);
  if (!M || !stadiumNear(320)) { if (fans.length && !stadiumNear(400)) { for (const p of fans) p.remove(); fans.length = 0; } return; }
  const m = nowMin() - M.ko;
  const inbound = m > -60 && m < 2, outbound = m > 105 && m < 128;
  if ((inbound || outbound) && fans.length < 34 && Math.random() < dt * 2.5) spawnFan(inbound);
}

// ---- the stadium's desks
function ticketMenu() {
  const n = nowMin(), ko = matchAround(n), S = VEN.stadium;
  if (ko === null || n > ko + 95) {
    const nk = nextKickoff(n);
    menu('TAQUILLA', 'ESTADIO ESMERALDA • TICKETS', [
      { name: `Next match: ${DAYS[Math.floor(nk / 1440) % 7]} ${hhmm(nk)}`, note: `CD Esmeralda v ${oppFor(nk).name} • tickets on sale 90 min before kick-off`, price: 0, kind: 'custom', buy: () => false },
      { name: 'Recent results', note: W.results.slice(0, 4).map((r) => `${r.h}–${r.a} ${OPP[r.opp].short}`).join(' • ') || 'none yet', price: 0, kind: 'custom', buy: () => false },
    ], S.ticket, { greet: [] });
    return;
  }
  const o = OPP[ensureMatch(n).opp], has = W.ticketFor === ko;
  menu('TAQUILLA', `TODAY ${hhmm(ko)} • CD ESMERALDA v ${o.name.toUpperCase()}`, [
    has ? { name: 'Take your seat', note: 'Tribuna Norte, row 4 • your ticket is paid', price: 0, kind: 'custom', buy: () => { takeSeat(); return true; } }
      : { name: 'Match ticket: Tribuna Norte', note: 'a seat by the halfway line, row 4', price: 25, tag: '$25', kind: 'custom', buy: () => { W.ticketFor = ko; W.tickets++; UI.notify('🎟️ Ticket bought. Take your seat at the taquilla or come back later.', 4000); return true; } },
    { name: 'Score so far', note: `${M.h}–${M.a}${M.goals.length ? ' • ' + M.goals.map((g) => `${g.min}' ${g.who}`).join(', ') : ''}`, price: 0, kind: 'custom', buy: () => false },
  ], S.ticket, { greet: [] });
}
function shopMenu() {
  menu('TIENDA OFICIAL', 'CD ESMERALDA', [
    { name: 'Home jersey (green and white)', price: 60, tag: '$60', kind: 'custom', buy: () => { recolor(P(), { ...P().look, shirt: 0x1f8a4c, pants: 0xffffff }); G.save && G.save(); UI.notify('💚 You pull on the green. ¡Vamos Esmeralda!'); return true; } },
    { name: 'Away jersey (white)', price: 60, tag: '$60', kind: 'custom', buy: () => { recolor(P(), { ...P().look, shirt: 0xf4f4ee, pants: 0x1f8a4c }); G.save && G.save(); UI.notify('🤍 The away kit. Smart.'); return true; } },
    { name: 'Club scarf', price: 18, tag: '$18', kind: 'custom', buy: () => { souvenir('CD Esmeralda scarf'); UI.notify('🧣 A green-and-white scarf for your collection.'); return true; } },
    { name: 'Match programme', note: 'the club, the squad, the season', price: 4, tag: '$4', kind: 'custom', buy: () => { UI.notify(`📖 CD Esmeralda, founded 1921, play in the Liga de las Islas. Captain: ${HOME_XI[5]}. Top scorer: ${HOME_XI[9]}.`, 7000); return true; } },
  ], VEN.stadium.shop, { greet: [] });
}
function barMenu() {
  menu('BAR EL GOL', 'BOCADILLOS • REFRESCOS', [
    { name: 'Bocadillo de jamón (+20 HP)', price: 6, kind: 'heal', value: 20 },
    { name: 'Empanada (+12 HP)', price: 4, kind: 'heal', value: 12 },
    { name: 'Cold refresco (+6 HP)', price: 2, kind: 'heal', value: 6 },
  ], VEN.stadium.food, { greet: [] });
}

// ================================================================== the mall
const mallOpen = () => { const h = hourNow(); return h >= 9 && h < 22; };
const closedNote = () => { UI.notify('🛍️ Plaza Las Palmas is open 9:00–22:00.'); };
const UNIT_ITEMS = {
  moda: () => [
    { name: 'New outfit (staff pick)', price: 80, kind: 'outfit' },
    { name: 'White guayabera', price: 95, tag: '$95', kind: 'custom', buy: () => { recolor(P(), { ...P().look, shirt: 0xf4f1ea }); UI.notify('👔 Crisp white linen. Very Esmeralda.'); return true; } },
    { name: 'Coral linen shirt', price: 95, tag: '$95', kind: 'custom', buy: () => { recolor(P(), { ...P().look, shirt: 0xff7f6a }); UI.notify('🪸 Coral suits you.'); return true; } },
    { name: 'Navy chinos', price: 70, tag: '$70', kind: 'custom', buy: () => { recolor(P(), { ...P().look, pants: 0x1d3557 }); UI.notify('👖 Navy chinos on.'); return true; } },
  ],
  tecno: () => [
    { name: 'Bluetooth speaker', price: 60, tag: '$60', kind: 'custom', buy: () => { souvenir('Bluetooth speaker'); UI.notify('🔊 A little speaker for the beach.'); return true; } },
    { name: 'Action camera', price: 220, tag: '$220', kind: 'custom', buy: () => { souvenir('Action camera'); UI.notify('📷 Waterproof to 30 m.'); return true; } },
    { name: 'Power bank', price: 25, tag: '$25', kind: 'custom', buy: () => { souvenir('Power bank'); UI.notify('🔋 Never run flat again.'); return true; } },
  ],
  farmacia: () => [
    { name: 'First-aid kit (+50 HP)', price: 45, kind: 'heal', value: 50 },
    { name: 'Painkillers (+20 HP)', price: 12, kind: 'heal', value: 20 },
    { name: 'Vitamin water (+8 HP)', price: 3, kind: 'heal', value: 8 },
  ],
  deportes: () => [
    { name: 'CD Esmeralda home jersey', price: 55, tag: '$55', kind: 'custom', buy: () => { recolor(P(), { ...P().look, shirt: 0x1f8a4c, pants: 0xffffff }); UI.notify('💚 ¡Vamos Esmeralda!'); return true; } },
    { name: 'Padded riding jacket (body armor)', price: 300, kind: 'armor' },
    { name: 'Match ball', price: 20, tag: '$20', kind: 'custom', buy: () => { souvenir('Football'); UI.notify('⚽ A Liga de las Islas match ball.'); return true; } },
  ],
  joyeria: () => [
    { name: 'Gold watch', price: 1200, tag: '$1,200', kind: 'custom', buy: () => { souvenir('Gold watch'); UI.notify('⌚ Eighteen carats on your wrist.'); return true; } },
    { name: 'Coral necklace', price: 340, tag: '$340', kind: 'custom', buy: () => { souvenir('Coral necklace'); UI.notify('📿 Pink coral, set in silver.'); return true; } },
  ],
  libros: () => [
    ...BOOKS.map((b) => ({ name: b.title, note: W.books.includes(b.key) ? 'you own it' : b.note, price: W.books.includes(b.key) ? 0 : b.price, tag: W.books.includes(b.key) ? '✓' : '$' + b.price, kind: 'custom', buy: () => { if (W.books.includes(b.key)) { UI.notify(`📚 ${pick(b.facts)}`, 7000); return false; } W.books.push(b.key); UI.notify(`📚 <b>${b.title}</b>. ${pick(b.facts)}`, 7000); return true; } })),
  ],
};
const BOOKS = [
  { key: 'mar', title: 'Atlas del Mar Caribe', price: 28, deg: 'mar', note: 'reefs, tides and turtles (helps in Ciencias del Mar)', facts: ['Parrotfish grind coral into the white sand of the beaches.', 'Sea turtles come back to nest on the beach where they hatched.', 'Mangrove roots shelter young fish and hold the coast together.'] },
  { key: 'tur', title: 'Manual de Turismo y Negocios', price: 26, deg: 'tur', note: 'the island economy (helps in Negocios y Turismo)', facts: ['A bus ride on Línea 1 costs $2; the teleférico to the summit, $8.', 'High season in the islands runs from December to April.', 'Profit is what is left of the revenue once the costs are paid.'] },
  { key: 'hum', title: 'Historia de Isla Esmeralda', price: 24, deg: 'hum', note: 'the island\'s past (helps in Humanidades)', facts: ['The Universidad de Esmeralda was founded in 1856; its Biblioteca Central opened in 1902.', 'The Columna de la Independencia stands in the Plaza de la República, before the domed Palacio de Gobierno.', 'Villa Esmeralda is the old town, round its fort and church.'] },
];
function unitMenu(u) {
  if (!mallOpen()) return closedNote();
  menu(u.title, u.sub + ' • PLAZA LAS PALMAS', UNIT_ITEMS[u.key](), u.counter, { greet: [] });
}
function foodMenu(c) {
  if (!mallOpen()) return closedNote();
  const items = {
    'TACOS DEL MAR': [{ name: 'Fish tacos (+20 HP)', price: 7, kind: 'heal', value: 20 }, { name: 'Shrimp burrito (+25 HP)', price: 9, kind: 'heal', value: 25 }],
    'PIZZA NONNA': [{ name: 'Slice of margherita (+15 HP)', price: 4, kind: 'heal', value: 15 }, { name: 'Whole pizza (+40 HP)', price: 14, kind: 'heal', value: 40 }],
    'JUGOS TROPICALES': [{ name: 'Mango batido (+10 HP)', price: 4, kind: 'heal', value: 10 }, { name: 'Coconut water (+6 HP)', price: 3, kind: 'heal', value: 6 }],
  }[c.title];
  menu(c.title, 'PATIO DE COMIDAS • PLAZA LAS PALMAS', items, [c.x, c.z], { greet: [] });
}
const FILMS = [
  { t: 'Marea Roja', g: 'thriller', s: 'A harbour pilot finds a ship that should not exist. You grip the armrest for two hours.' },
  { t: 'El Último Gol', g: 'sports drama', s: 'A washed-up striker coaches a village team to the island cup. The whole cinema cheers at the end.' },
  { t: 'Starfall Over Celeste', g: 'sci-fi', s: 'Lights over Ciudad Celeste, and a girl who can hear them. Gorgeous, a bit long.' },
];
function cinemaMenu() {
  if (!mallOpen()) return closedNote();
  menu('CINE LAS PALMAS', '4 SALAS • ESTRENOS • $12', FILMS.map((f) => ({
    name: `${f.t} (${f.g})`, note: 'about 2 hours', price: 12, tag: '$12', kind: 'custom', buy: () => {
      if (P().vehicle) return false;
      UI.closeMenu && UI.closeMenu();
      fade(() => { G.clockOffset = (G.clockOffset || 0) + 120; W.films++; G.save && G.save(); UI.notify(`🎬 <b>${f.t}</b>. ${f.s}`, 7000); });
      return true;
    },
  })), VEN.mall.cinema, { greet: [] });
}
// shoppers: browse the shops, eat at the food court, go to the cinema, leave
const shoppers = [];
let guard = null;
function mallRoute(p, tx, tz) {
  const A = VEN.mall.arcade, az = (A[2] + A[3]) / 2 + rand(-3, 3);
  const pts = [];
  const inArcade = p.pos.z > A[2] - 1 && p.pos.z < A[3] + 1;
  if (!inArcade) pts.push([p.pos.x, az]);
  pts.push([Math.max(A[0], Math.min(A[1], tx)), az], [tx, tz]);
  p.path = pts; p.pathI = 0; p.pose = null;
}
function follow(p, dt, speed = p.walkSpeed || 1.2) {
  if (!p.path || p.pathI >= p.path.length) return true;
  const [tx, tz] = p.path[p.pathI];
  const before = Math.hypot(tx - p.pos.x, tz - p.pos.z);
  const d = p.goTo(tx, tz, speed, dt, 7);
  if (d < 0.7) { p.pathI++; p.stuckT = 0; }
  else { const after = Math.hypot(tx - p.pos.x, tz - p.pos.z); p.stuckT = (before - after < speed * dt * 0.25) ? (p.stuckT || 0) + dt : 0; if (p.stuckT > 3) { p.pathI++; p.stuckT = 0; } }
  return p.pathI >= p.path.length;
}
function shopperNext(p) {
  const V = VEN.mall;
  if (p.seat) { p.seat.who = null; p.seat = null; }
  p.pose = null;
  const r = Math.random(), left = (p.visits = (p.visits || 0) + 1) > 4;
  if (!mallOpen() || left || r < 0.1) { p.mode = 'leave'; const d = Math.random() < 0.6 ? V.doors.south : V.doors.east; mallRoute(p, d[0], d[1]); return; }
  if (r < 0.62) { const u = pick(V.units), s = pick(u.spots); p.mode = 'browse'; p.look2 = u.counter; mallRoute(p, s[0] + rand(-0.6, 0.6), s[1] + rand(-0.6, 0.6)); return; }
  if (r < 0.85) {
    const free = V.tables.filter((t) => !t.who);
    if (free.length) { const t = pick(free); t.who = p; p.seat = t; p.mode = 'sit'; mallRoute(p, t.x, t.z); return; }
    const c = pick(V.counters); p.mode = 'browse'; p.look2 = [c.x, c.z - 3]; mallRoute(p, c.x + rand(-1.5, 1.5), c.z + 0.5); return;
  }
  p.mode = 'cinema'; mallRoute(p, V.cinema[0] + rand(-2, 2), V.cinema[1] + 0.6);
}
function shopperTask(p, dt) {
  if (p.mode === 'wait') {
    p.timer -= dt;
    if (p.seat) { p.pose = 'sit'; p.heading = Math.atan2(p.seat.fx, p.seat.fz); }
    else if (p.look2) p.face(p.look2[0], p.look2[1], dt, 3);
    if (p.timer < 0) shopperNext(p);
    return;
  }
  if (!follow(p, dt)) return;
  if (p.mode === 'leave' || p.mode === 'cinema') { if (p.seat) p.seat.who = null; p.remove(); return; }
  p.mode = 'wait'; p.timer = p.seat ? rand(40, 110) : rand(12, 35);
  if (p.seat) { p.pos.x = p.seat.x; p.pos.z = p.seat.z; }
  if (!p.seat && Math.random() < 0.25) p.pose = 'phone';
}
function spawnShopper(atDoor) {
  const V = VEN.mall, A = V.arcade;
  const [x, z] = atDoor ? (Math.random() < 0.6 ? V.doors.southIn : V.doors.eastIn) : [rand(A[0], A[1]), rand(A[2], A[3])];
  const p = new Person('ped', x, z, { look: randomLook('ped') });
  p.noRecycle = true; p.state = 'idle'; p.walkSpeed = rand(0.9, 1.25); p.task = shopperTask; p.mallNpc = true;
  shoppers.push(p); shopperNext(p);
}
function updateMall(dt) {
  const V = VEN.mall; if (!V) return;
  const p = ppos(), cx = (V.box.x0 + V.box.x1) / 2, cz = (V.box.z0 + V.box.z1) / 2, d = Math.hypot(p.x - cx, p.z - cz);
  for (let i = shoppers.length - 1; i >= 0; i--) { const q = shoppers[i]; if (q.removed || q.dead) { if (q.seat) q.seat.who = null; shoppers.splice(i, 1); } }
  if (d > 220) {
    if (shoppers.length || guard) { for (const q of shoppers) { if (q.seat) q.seat.who = null; q.remove(); } shoppers.length = 0; if (guard && !guard.removed) guard.remove(); guard = null; }
    return;
  }
  const open = mallOpen();
  if (open && (!guard || guard.removed || guard.dead)) {
    const look = { ...randomLook('ped'), shirt: 0x1d2a3a, pants: 0x1d2a3a, hat: 'cap', hatC: 0x1d2a3a };
    guard = new Person('ped', V.guard[0], V.guard[1], { look }); guard.noRecycle = true; guard.state = 'idle'; guard.name = 'Seguridad ' + pick(['Ramón', 'Inés', 'Tito', 'Maribel']);
    guard.post = 0; guard.postT = rand(20, 50);
    guard.task = (q, dd) => {
      const spots = [V.guard, [V.doors.eastIn[0] - 2, V.doors.eastIn[1] + 2], [(V.arcade[0] + V.arcade[1]) / 2, (V.arcade[2] + V.arcade[3]) / 2]];
      const [tx, tz] = spots[q.post], dist = Math.hypot(tx - q.pos.x, tz - q.pos.z);
      if (dist > 0.6) q.goTo(tx, tz, 1.0, dd, 6); else { q.face(tx, tz - 10, dd, 2); q.postT -= dd; if (q.postT < 0) { q.post = (q.post + 1) % spots.length; q.postT = rand(25, 60); } }
    };
  }
  if (!open && guard && !guard.removed) { guard.remove(); guard = null; }
  if (!open) for (const q of shoppers) if (q.mode !== 'leave') shopperNext(q);   // closing time: everyone heads for the doors
  const want = open ? (hourNow() > 17 ? 26 : 18) : 0;
  const playerInside = p.x > V.box.x0 && p.x < V.box.x1 && p.z > V.box.z0 && p.z < V.box.z1;
  if (shoppers.length < want && Math.random() < dt * 1.5) spawnShopper(playerInside || d < 60);
}

// ================================================================== the university
const DEGREES = {
  mar: { name: 'Ciencias del Mar', door: 'ciencias', q: [
    ['What grinds coral into the islands\' white sand?', 'Parrotfish', ['Sea urchins', 'Hurricanes']],
    ['What mostly causes the tides?', 'The Moon\'s gravity', ['The trade winds', 'Underwater volcanoes']],
    ['Where do sea turtles lay their eggs?', 'On sandy beaches', ['In mangrove roots', 'On coral reefs']],
    ['What builds a coral reef?', 'Tiny animals called polyps', ['Seaweed', 'Sand carried by waves']],
    ['Why do mangroves matter to the coast?', 'Their roots hold the shore and shelter young fish', ['They make the water warmer', 'They keep sharks away']],
    ['What colour does warm, stressed coral turn?', 'White (bleaching)', ['Bright red', 'Black']],
  ] },
  tur: { name: 'Negocios y Turismo', door: 'negocios', q: [
    ['How much is a ride on the Línea 1 bus?', '$2', ['$5', '$10']],
    ['What does the teleférico up Cerro Esmeralda cost?', '$8', ['$2', '$25']],
    ['When is high season in the islands?', 'December to April', ['June to August', 'September to November']],
    ['Profit is...', 'revenue minus costs', ['revenue plus costs', 'costs minus taxes']],
    ['Where does the ferry to Isla Esmeralda leave from?', 'Westgate Beach', ['The cruise terminal', 'Sawgrass Landing']],
    ['A ticket for a CD Esmeralda match at the taquilla costs...', '$25', ['$5', '$120']],
  ] },
  hum: { name: 'Humanidades', door: 'humanidades', q: [
    ['When was the Universidad de Esmeralda founded?', '1856', ['1902', '1921']],
    ['What stands in the Plaza de la República?', 'The Columna de la Independencia', ['The clock tower', 'The teleférico']],
    ['The Biblioteca Central opened in...', '1902', ['1856', '1999']],
    ['Who wrote Don Quixote?', 'Miguel de Cervantes', ['Gabriel García Márquez', 'Pablo Neruda']],
    ['Who wrote One Hundred Years of Solitude?', 'Gabriel García Márquez', ['Jorge Luis Borges', 'Isabel Allende']],
    ['What is Villa Esmeralda?', 'The old town', ['The capital\'s business district', 'The resort coast']],
  ] },
};
const uniOpen = () => { const h = hourNow(); return h >= 7 && h < 21; };
const lectureTime = () => weekday() && hourNow() >= 8 && hourNow() < 17;
function rectoradoMenu() {
  const U = W.uni, V = VEN.uni;
  if (U.graduated) {
    menu('RECTORADO', 'UNIVERSIDAD DE ESMERALDA', [{ name: `Licenciatura en ${DEGREES[U.degree].name}`, note: 'graduated • your diploma hangs in the Aula Magna photo too', price: 0, kind: 'custom', buy: () => false }], V.doors.rectorado, { greet: [] });
    return;
  }
  if (!U.degree) {
    menu('RECTORADO', 'ADMISSIONS • MATRÍCULA $1,500', Object.entries(DEGREES).map(([k, d]) => ({
      name: `Enrol: ${d.name}`, note: `lectures in the ${d.name} faculty, weekdays 8:00–17:00 • 6 credits to graduate`, price: 1500, tag: '$1,500', kind: 'custom',
      buy: () => { U.degree = k; U.credits = 0; UI.notify(`🎓 Welcome to the Universidad de Esmeralda, ${d.name}. Lectures on weekdays, 8:00–17:00, at the faculty door.`, 7000); return true; },
    })), V.doors.rectorado, { greet: [] });
    return;
  }
  const d = DEGREES[U.degree];
  menu('RECTORADO', `${d.name.toUpperCase()} • ${U.credits}/6 CREDITS`, [
    U.credits >= 6
      ? { name: 'Graduation ceremony', note: 'cap, gown, the Aula Magna • a $2,500 award from the alumni fund', price: 0, kind: 'custom', buy: () => {
        UI.closeMenu && UI.closeMenu();
        fade(() => { G.clockOffset = (G.clockOffset || 0) + 90; U.graduated = true; G.money += 2500; SFX.cash(); souvenir(`Diploma: ${d.name}`); G.save && G.save(); UI.notify(`🎓 <b>¡Enhorabuena!</b> Licenciatura en ${d.name}. The alumni fund awards you <b>$2,500</b>.`, 8000); });
        return false;
      } }
      : { name: 'Your studies', note: `${U.credits} of 6 credits • ${lectureTime() ? 'lectures are on now' : 'lectures: weekdays 8:00–17:00'}`, price: 0, kind: 'custom', buy: () => false },
  ], V.doors.rectorado, { greet: [] });
}
function facultyMenu(key) {
  const U = W.uni, V = VEN.uni, deg = Object.entries(DEGREES).find(([, d]) => d.door === key), [dk, d] = deg;
  const at = V.doors[key];
  if (U.degree !== dk) {
    menu(d.name.toUpperCase(), 'FACULTAD • UNIVERSIDAD DE ESMERALDA', [{ name: U.degree ? `You study ${DEGREES[U.degree].name}` : 'Enrol at the Rectorado first', note: U.degree ? `your lectures are at the ${DEGREES[U.degree].name} door` : 'the clock tower, north side of the quad • $1,500', price: 0, kind: 'custom', buy: () => false }], at, { greet: [] });
    return;
  }
  if (U.graduated) { UI.notify('🎓 You have already graduated.'); return; }
  if (U.day !== dayNo()) { U.day = dayNo(); U.today = 0; }
  const can = lectureTime() && U.today < 2;
  menu(d.name.toUpperCase(), `FACULTAD • ${U.credits}/6 CREDITS`, [
    { name: 'Attend a lecture (1 hour)', note: !lectureTime() ? 'lectures are on weekdays, 8:00–17:00' : U.today >= 2 ? 'two lectures a day is enough' : 'a question at the end: get it right for a credit', price: 0, kind: 'custom', disabled: can ? undefined : (lectureTime() ? 'That\'s two lectures today. Come back tomorrow.' : 'No lectures now: weekdays 8:00–17:00.'), buy: () => {
      UI.closeMenu && UI.closeMenu();
      fade(() => { G.clockOffset = (G.clockOffset || 0) + 60; U.today++; quiz(dk, at); });
      return false;
    } },
  ], at, { greet: [] });
}
function quiz(dk, at) {
  const U = W.uni, d = DEGREES[dk], [q, right, wrong] = d.q[(U.answered + Math.floor(hash(dayNo() * 3 + U.today) * d.q.length)) % d.q.length];
  let opts = [right, ...wrong];
  const help = U.boost || W.books.includes(dk);
  if (help) { opts = opts.filter((o) => o !== wrong[Math.floor(Math.random() * wrong.length)]); }
  opts.sort(() => Math.random() - 0.5);
  U.boost = false;
  menu('THE LECTURER ASKS', q.toUpperCase(), opts.map((o) => ({
    name: o, price: 0, kind: 'custom', buy: () => {
      UI.closeMenu && UI.closeMenu(); U.answered++;
      if (o === right) { U.credits = Math.min(6, U.credits + 1); UI.notify(`✅ "Correcto." A credit: <b>${U.credits}/6</b>${U.credits >= 6 ? ' • you can graduate at the Rectorado!' : ''}`, 6000); }
      else UI.notify(`❌ "No, it's ${right}." No credit this time.`, 6000);
      G.save && G.save();
      return false;
    },
  })), at, { greet: [] });
}
function libraryMenu() {
  if (!uniOpen()) { UI.notify('📚 The Biblioteca Central is open 7:00–21:00.'); return; }
  menu('BIBLIOTECA CENTRAL', 'UNIVERSIDAD DE ESMERALDA • 1902', [
    { name: 'Study for an hour', note: W.uni.degree ? 'your next lecture question will be easier' : 'enrol at the Rectorado to make use of it', price: 0, kind: 'custom', buy: () => {
      UI.closeMenu && UI.closeMenu();
      fade(() => { G.clockOffset = (G.clockOffset || 0) + 60; W.uni.boost = true; UI.notify('📚 An hour among the stacks. Your notes are in good shape.', 5000); });
      return false;
    } },
    { name: 'Read about the island', price: 0, kind: 'custom', buy: () => { UI.notify(`📖 ${pick(BOOKS.flatMap((b) => b.facts))}`, 7000); return false; } },
  ], VEN.uni.doors.biblioteca, { greet: [] });
}
function cafeMenu() {
  if (!uniOpen()) { UI.notify('☕ The cafeteria is closed.'); return; }
  menu('CAFETERÍA', 'CAMPUS', [
    { name: 'Café con leche (+5 HP)', price: 2, kind: 'heal', value: 5 },
    { name: 'Tostada with tomato (+12 HP)', price: 3, kind: 'heal', value: 12 },
    { name: 'Menú del día (+30 HP)', price: 8, kind: 'heal', value: 30 },
  ], VEN.uni.doors.cafeteria, { greet: [] });
}
// students
const students = [];
function campusRoute(p, tx, tz) {
  const [QX, QZ] = VEN.uni.quad, pts = [];
  // round the statue in the middle of the quad
  const ax = p.pos.x, az = p.pos.z, vx = tx - ax, vz = tz - az, L2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((QX - ax) * vx + (QZ - az) * vz) / L2));
  if (Math.hypot(ax + vx * t - QX, az + vz * t - QZ) < 3.5 && t > 0.05 && t < 0.95) {
    const l = Math.sqrt(L2), nx = -vz / l, nz = vx / l, s = (QX - ax) * nx + (QZ - az) * nz > 0 ? -1 : 1;
    pts.push([QX + nx * s * 4.5, QZ + nz * s * 4.5]);
  }
  pts.push([tx, tz]); p.path = pts; p.pathI = 0; p.pose = null;
}
function studentNext(p) {
  const V = VEN.uni;
  if (p.seat) { p.seat.who = null; p.seat = null; }
  p.pose = null;
  const r = Math.random(), doors = Object.values(V.doors);
  if (!uniOpen() || (p.visits = (p.visits || 0) + 1) > 5) { p.mode = 'out'; campusRoute(p, ...(Math.random() < 0.5 ? V.road : pick(doors))); return; }
  if (r < (lectureTime() ? 0.3 : 0.12)) { p.mode = 'out'; campusRoute(p, ...pick(doors)); return; }   // into a lecture
  if (r < 0.5) {
    const free = [...V.benches, ...V.cafeSeats].filter((s) => !s.who);
    if (free.length) { const s = pick(free); s.who = p; p.seat = s; p.mode = 'sit'; campusRoute(p, s.x, s.z); return; }
  }
  if (r < 0.72) { const [x0, x1, z0, z1] = V.lawn; p.mode = 'lawn'; campusRoute(p, rand(x0, x1), rand(z0, z1)); return; }
  p.mode = 'stroll'; const dd = pick(doors); campusRoute(p, dd[0] + rand(-3, 3), dd[1] + rand(-3, 3));
}
function studentTask(p, dt) {
  if (p.buddyOf) {   // walks beside a friend, talks when they stop
    const b = p.buddyOf;
    if (b.removed || b.dead) { p.buddyOf = null; studentNext(p); return; }
    if (b.mode === 'wait') { const tx = b.pos.x + Math.sin(b.heading) * 1.3, tz = b.pos.z + Math.cos(b.heading) * 1.3; const d = Math.hypot(tx - p.pos.x, tz - p.pos.z); if (d > 0.4) p.goTo(tx, tz, 1.2, dt, 6); else { p.face(b.pos.x, b.pos.z, dt, 4); p.pose = b.pose === 'sit' ? 'sit' : 'talk'; } }
    else { p.pose = null; const tx = b.pos.x - Math.cos(b.heading) * 0.9, tz = b.pos.z + Math.sin(b.heading) * 0.9; const d = Math.hypot(tx - p.pos.x, tz - p.pos.z); if (d > 0.5) p.goTo(tx, tz, Math.min(1.6, (b.walkSpeed || 1.1) + d * 0.3), dt, 6); }
    if (b.mode === 'out' && Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) < 2 && (!b.path || b.pathI >= b.path.length - 1) && Math.random() < dt) p.remove();
    return;
  }
  if (p.mode === 'wait') {
    p.timer -= dt;
    if (p.seat) { p.pose = 'sit'; p.heading = Math.atan2(p.seat.fx, p.seat.fz); }
    if (p.timer < 0) studentNext(p);
    return;
  }
  if (!follow(p, dt)) return;
  if (p.mode === 'out') { if (p.seat) p.seat.who = null; p.remove(); return; }
  const was = p.mode; p.mode = 'wait';
  if (p.seat) { p.pos.x = p.seat.x; p.pos.z = p.seat.z; p.timer = rand(50, 140); }
  else if (was === 'lawn') { p.pose = 'sit'; p.timer = rand(40, 120); }
  else { p.pose = Math.random() < 0.4 ? 'phone' : null; p.timer = rand(10, 30); }
}
function spawnStudent() {
  const V = VEN.uni, doors = Object.values(V.doors);
  const [x, z] = Math.random() < 0.3 ? V.gate : pick(doors);
  const look = { ...randomLook('ped') }; if (Math.random() < 0.3) look.hat = null;
  const p = new Person('ped', x + rand(-1, 1), z + rand(-1, 1), { look });
  p.noRecycle = true; p.state = 'idle'; p.walkSpeed = rand(1.0, 1.35); p.task = studentTask; p.uniNpc = true;
  students.push(p); studentNext(p);
  if (Math.random() < 0.3) {
    const b = new Person('ped', x + rand(-1.5, 1.5), z + rand(-1.5, 1.5), { look: randomLook('ped') });
    b.noRecycle = true; b.state = 'idle'; b.walkSpeed = p.walkSpeed; b.task = studentTask; b.uniNpc = true; b.buddyOf = p; students.push(b);
  }
}
function updateUni(dt) {
  const V = VEN.uni; if (!V) return;
  const p = ppos(), d = Math.hypot(p.x - V.quad[0], p.z - V.quad[1]);
  for (let i = students.length - 1; i >= 0; i--) { const q = students[i]; if (q.removed || q.dead) { if (q.seat) q.seat.who = null; students.splice(i, 1); } }
  if (d > 220) { if (students.length) { for (const q of students) { if (q.seat) q.seat.who = null; q.remove(); } students.length = 0; } return; }
  if (!uniOpen()) for (const q of students) if (!q.buddyOf && q.mode !== 'out') studentNext(q);   // the campus empties at night
  const want = uniOpen() ? (lectureTime() ? 22 : 30) : 0;
  if (students.length < want && Math.random() < dt * 1.2) spawnStudent();
}

// ================================================================== init / update
export function initEsVenues() {
  const S = VEN.stadium, V = VEN.mall, U = VEN.uni;
  if (!S || !V || !U) return;
  const K = (x, z, label, open, r = 2.4, when = () => !P().vehicle) => { const k = { x, z, r, label, open, when }; (G.kiosks || (G.kiosks = [])).push(k); return k; };
  K(S.ticket[0], S.ticket[1], '🎟️ Taquilla: tickets', ticketMenu, 2.6);
  K(S.shop[0], S.shop[1], '👕 Tienda Oficial CD Esmeralda', shopMenu, 2.6);
  K(S.food[0], S.food[1], '🥪 Bar El Gol', barMenu, 2.6);
  for (const u of V.units) K(u.counter[0], u.counter[1], `🛍️ ${u.title}`, () => unitMenu(u), 2.4);
  for (const c of V.counters) K(c.x, c.z, `🍽️ ${c.title}`, () => foodMenu(c), 2.2);
  K(V.cinema[0], V.cinema[1], '🎬 Cine Las Palmas ($12)', cinemaMenu, 3);
  K(U.doors.rectorado[0], U.doors.rectorado[1], '🎓 Rectorado: admissions', rectoradoMenu, 2.6);
  for (const k of ['ciencias', 'negocios', 'humanidades']) K(U.doors[k][0], U.doors[k][1], `🏛️ Facultad de ${Object.values(DEGREES).find((d) => d.door === k).name}`, () => facultyMenu(k), 2.4);
  K(U.doors.biblioteca[0], U.doors.biblioteca[1], '📚 Biblioteca Central', libraryMenu, 2.6);
  K(U.doors.cafeteria[0], U.doors.cafeteria[1], '☕ Cafetería', cafeMenu, 2.4);
  G.blips = G.blips || [];
  G.blips.push({ x: S.px, z: S.pz, c: '#1f8a4c', r: 3 }, { x: (V.box.x0 + V.box.x1) / 2, z: (V.box.z0 + V.box.z1) / 2, c: '#0f6e5a', r: 3 }, { x: U.quad[0], z: U.quad[1], c: '#1f4f66', r: 3 });
  (G.extraPlaces || (G.extraPlaces = [])).push(
    { name: 'the Estadio Esmeralda (CD Esmeralda play at 19:00)', keys: ['stadium', 'football', 'soccer', 'estadio', 'match', 'fútbol', 'futbol', 'cd esmeralda'], at: S.gates.north },
    { name: 'the Plaza Las Palmas mall', keys: ['mall', 'shopping', 'cinema', 'movie', 'film', 'plaza las palmas', 'food court', 'pharmacy', 'jeweller'], at: V.doors.south },
    { name: 'the Universidad de Esmeralda', keys: ['university', 'college', 'campus', 'universidad', 'library', 'study', 'degree'], at: U.road },
  );
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'esVenues', get: () => JSON.parse(JSON.stringify(W)), set: (v) => {
    const u0 = { degree: null, credits: 0, graduated: false, day: -1, today: 0, boost: false, answered: 0 };
    Object.assign(W, { results: [], match: null, tickets: 0, ticketFor: -1, films: 0, books: [] }, v || {});
    W.uni = { ...u0, ...((v && v.uni) || {}) }; M = null;
  } });
  G.esVenues = W;
  G.esVenuesDbg = { live, get M() { return M; }, oppName: (ko) => oppFor(ko).name, mallOpen, shoppers, students, fans, takeSeat, leaveSeat, skipAhead, ensureMatch, kickoffsOn, nextKickoff, drawBoard, quiz, DEGREES };
}
let slow = 0;
export function updateEsVenues(dt) {
  dt = dt || 0.016;
  if (!VEN.stadium) return;
  const n = nowMin();
  ensureMatch(n);
  const near = stadiumNear() || watching();
  if (M && near && n > M.ko - 20 && n < M.ko + 112) startLive(); else stopLive();
  advanceMatch(n, live.on);
  if (live.on) updateLive(dt);
  updateCrowd(dt);
  slow -= dt;
  if (slow <= 0) {
    slow = 0.25;
    drawBoard();
    updateFans(0.25);
    updateMall(0.25);
    updateUni(0.25);
  }
  if (!watching() && hudEl && hudEl.innerHTML && hudEl.innerHTML.startsWith('🏟️')) hudLine('');
}
