// The street: two gangs with turf you can take over, drive-by shooting, and the car radio
// (procedurally generated music per station + a talking DJ through speechSynthesis).
import * as THREE from 'three';
import { G, rand, pick, randi, clamp, seeded } from './game.js';
import { blocks, ringPoint, landmass, areaName } from './world.js';
import { Person, WEAPONS, shoot } from './people.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { gameClock } from './weather.js';
import { WEATHER } from './weather.js';

const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const money = (n) => '$' + Math.round(n).toLocaleString();

// ------------------------------------------------------------------ gangs + turf
const GANGS = [
  { id: 'halcones', name: 'Los Halcones', area: 'Old Town', zone: { x0: -175, z0: 0, w: 105, d: 175 }, color: '#2ecc71', shirt: 0x1f8a46, hat: 0x0f4d25, barks: ['¡Fuera de aquí!', 'Halcones run this block!', 'Wrong street, homie!'] },
  { id: 'kings', name: 'Dock Kings', area: 'Harbor Row', zone: { x0: 70, z0: -175, w: 105, d: 175 }, color: '#9b59b6', shirt: 0x5b2a86, hat: 0x2e1446, barks: ['Kings on the docks!', 'You lost, rat?', 'This is Kings turf!'] },
];
const inZone = (z, x, zz) => x >= z.x0 && x <= z.x0 + z.w && zz >= z.z0 && zz <= z.z0 + z.d;
const turf = { owner: {} };   // gang id -> 'player' once taken
let war = null, gangT = 0;
function zoneSpots(g) { return blocks.filter((b) => b.ring && b.island !== 'cz' && inZone(g.zone, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)); }
function member(g, x, z, armed, hostile) {
  const crew = turf.owner[g.id] === 'player';
  const look = { skin: pick([0xf1c8a6, 0xd9a47c, 0xb87d56, 0x8d5a3b, 0x5e3a25]), shirt: crew ? 0xe67e22 : g.shirt, pants: pick([0x1d2533, 0x2c2c2e, 0x3a4b63]), hair: 0x0e0a08, shoes: 0x111111, hat: 'beanie', hatC: crew ? 0xd35400 : g.hat };
  const m = new Person('thug', x, z, { look, health: armed ? 120 : 100, acc: 0.38 });
  m.team = crew ? 'crew' : g.id; m.gang = g.id; m.home = [x, z];
  m.name = crew ? 'Your crew' : g.name;
  m.barks = g.barks;
  // the other gang shoots on sight once you own turf
  const rival = !crew && Object.values(turf.owner).includes('player');
  m.aggroR = hostile ? 60 : rival ? 16 : 0;
  m.setWeapon(armed ? pick(['pistol', 'pistol', 'smg', 'shotgun']) : pick([null, 'bat', 'knife', 'pistol']));
  if (hostile) m.provoke();
  return m;
}
function populate(g, n) {
  const spots = zoneSpots(g);
  if (!spots.length) return;
  for (let i = 0; i < n; i++) {
    const b = pick(spots), [x, z] = ringPoint(b, rand(0, b.ring.len));
    member(g, x, z, Math.random() < 0.4, false);
  }
}
function paintTurf() {
  G.mapRects = (G.mapRects || []).filter((r) => !r.gang);
  for (const g of GANGS) G.mapRects.push({ x0: g.zone.x0, z0: g.zone.z0, w: g.zone.w, d: g.zone.d, c: turf.owner[g.id] === 'player' ? 'rgba(230,126,34,.22)' : g.color.replace(')', '') + '33', gang: true });
  for (const r of G.mapRects) if (r.gang && r.c.startsWith('#')) r.c = r.c.slice(0, 7) + '38';
}
// a war starts when you kill 3 members on their own turf within a couple of minutes
const kills = {};
function onGangKill(t, src) {
  if (src !== G.player || !t.gang || t.team === 'crew') return;
  const g = GANGS.find((k) => k.id === t.gang);
  if (war) { if (war.g === g) war.left = Math.max(0, war.left - 1); return; }
  if (turf.owner[g.id] === 'player' || !inZone(g.zone, t.pos.x, t.pos.z)) return;
  kills[g.id] = (kills[g.id] || []).filter((tt) => G.time - tt < 150).concat(G.time);
  if (kills[g.id].length >= 3) startWar(g);
  else if (kills[g.id].length === 1) UI.notify(`You're hitting <b>${g.name}</b> turf. Take out 3 of them to start a <b>turf war</b>.`, 4500);
}
function startWar(g) {
  war = { g, wave: 0, left: 0, t: 3 };
  kills[g.id] = [];
  UI.big('TURF WAR', '#e67e22'); setTimeout(() => UI.hideBig(), 2000);
  UI.notify(`⚔️ <b>Turf war</b> with ${g.name}! Survive 3 waves to take ${g.area}. Leave the area and you lose.`, 6000);
}
function updateWar(dt) {
  const g = war.g, pp = ppos();
  if (!inZone({ x0: g.zone.x0 - 40, z0: g.zone.z0 - 40, w: g.zone.w + 80, d: g.zone.d + 80 }, pp.x, pp.z) || G.downT) {
    UI.notify(`You abandoned the turf war. ${g.name} keep ${g.area}.`); war = null; return;
  }
  war.t -= dt;
  if (war.left <= 0 && war.t <= 0) {
    if (war.wave >= 3) {
      turf.owner[g.id] = 'player'; war = null; paintTurf();
      UI.big('TURF CAPTURED', '#e67e22'); setTimeout(() => UI.hideBig(), 2500);
      UI.notify(`🏴 <b>${g.area}</b> is yours! Your crew moves in, and the turf pays you every 5 minutes.`, 6000);
      // the old gang's members leave; your crew moves in
      for (const p of G.people) if (p.gang === g.id && !p.dead && p.team !== 'crew') { p.hostile = false; p.team = 'leaving'; p.aggroR = 0; }
      populate(g, 6);
      G.save && G.save();
      return;
    }
    war.wave++; war.t = 6;
    const n = 3 + war.wave * 2;
    war.left = n;
    UI.notify(`Wave ${war.wave}/3: <b>${n}</b> ${g.name} incoming!`, 3000);
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.28), r = rand(25, 45);
      const x = clamp(pp.x + Math.cos(a) * r, g.zone.x0 + 5, g.zone.x0 + g.zone.w - 5), z = clamp(pp.z + Math.sin(a) * r, g.zone.z0 + 5, g.zone.z0 + g.zone.d - 5);
      const m = member(g, x, z, true, true);
      m.warWave = true;
    }
  }
  UIline(`⚔️ Turf war vs ${g.name}  •  wave ${war.wave}/3  •  ${war.left} left`);
}
let lineEl;
function UIline(h) {
  if (!lineEl) { lineEl = document.createElement('div'); lineEl.style.cssText = 'position:fixed;top:92px;left:50%;transform:translateX(-50%);color:#ffb35a;font:700 15px system-ui,Segoe UI,Arial;text-shadow:0 2px 4px #000;z-index:6;pointer-events:none'; document.body.appendChild(lineEl); }
  lineEl.innerHTML = h;
}
let turfIncomeT = 300;
function updateGangs(dt) {
  if (war) updateWar(dt); else if (lineEl && lineEl.innerHTML) UIline('');
  gangT -= dt;
  if (gangT <= 0) {
    gangT = 4;
    const pp = ppos();
    for (const g of GANGS) {
      const alive = G.people.filter((p) => p.gang === g.id && !p.dead && (p.team === g.id || p.team === 'crew')).length;
      const cx = g.zone.x0 + g.zone.w / 2, cz = g.zone.z0 + g.zone.d / 2;
      if (alive < 7 && !war && Math.hypot(pp.x - cx, pp.z - cz) > 140) populate(g, 1);
    }
  }
  turfIncomeT -= dt;
  if (turfIncomeT <= 0) {
    turfIncomeT = 300;
    const n = GANGS.filter((g) => turf.owner[g.id] === 'player').length;
    if (n) { const pay = 1500 * n; G.money += pay; UI.notify(`🏴 Your turf paid <b>${money(pay)}</b>.`); }
  }
}

// ------------------------------------------------------------------ drive-by
const camDir = new THREE.Vector3();
function updateDriveBy(dt) {
  const p = P(), v = p.vehicle, I = G.input;
  const can = v && !v.isAircraft && !v.standing && !v.dead && !G.uiOpen && p.weapon && WEAPONS[p.weapon].clip && p.weapon !== 'sniper';
  if (!can) { if (p.dbAim) { p.dbAim = false; p.aiming = false; } return; }
  p.fireCd -= dt;
  if (I.mouseRight) {
    p.dbAim = true; p.aiming = true;
    G.camMoveT = G.time;  // stop the camera swinging back behind the car while aiming
    const wd = WEAPONS[p.weapon];
    if (I.mouseLeft && p.fireCd <= 0 && (wd.auto || I.mousePressed)) {
      if (p.clip[p.weapon] > 0) {
        p.fireCd = wd.rate * 1.15;
        p.clip[p.weapon]--;
        const cam = G.camera; cam.getWorldDirection(camDir);
        const sp = wd.spread * 1.8 + v.speed() * 0.0015;
        camDir.x += rand(-sp, sp); camDir.y += rand(-sp, sp); camDir.z += rand(-sp, sp); camDir.normalize();
        // shots leave from the side window nearest to where you aim
        const rx = -Math.cos(v.heading), rz = Math.sin(v.heading);
        const side = camDir.x * rx + camDir.z * rz > 0 ? 1 : -1;
        const mx = v.pos.x + rx * side * 1.1 + Math.sin(v.heading) * 0.2, my = v.pos.y + 1.25, mz = v.pos.z + rz * side * 1.1 + Math.cos(v.heading) * 0.2;
        const c = cam.position;
        const t0 = (mx - c.x) * camDir.x + (my - c.y) * camDir.y + (mz - c.z) * camDir.z + 0.5;
        shoot(p, c.x + camDir.x * t0, c.y + camDir.y * t0, c.z + camDir.z * t0, camDir.x, camDir.y, camDir.z, wd, [mx, my, mz]);
        if (wd.pellets) for (let i = 1; i < wd.pellets; i++) {
          const dx = camDir.x + rand(-wd.spread, wd.spread), dy = camDir.y + rand(-wd.spread, wd.spread), dz = camDir.z + rand(-wd.spread, wd.spread), l = Math.hypot(dx, dy, dz);
          shoot(p, c.x + camDir.x * t0, c.y + camDir.y * t0, c.z + camDir.z * t0, dx / l, dy / l, dz / l, { ...wd, silentPellet: true }, [mx, my, mz]);
        }
        G.camKick = (G.camKick || 0) + (wd.auto ? 0.01 : 0.025);
      } else if (I.mousePressed) { SFX.click(); p.reload(); }
    }
  } else if (p.dbAim) { p.dbAim = false; p.aiming = false; }
  if (G.input.pressed('KeyR')) p.reload();
}

// ------------------------------------------------------------------ radio
const STATIONS = [
  { name: 'Verano Wave 101.3', genre: 'synthwave', bpm: 104, root: 45, scale: [0, 3, 5, 7, 10], lead: 'sawtooth', bass: 'sawtooth', dj: 'Kat Neon', tag: 'all retro, all night' },
  { name: 'Isla Tropical 94.7', genre: 'tropical', bpm: 96, root: 50, scale: [0, 2, 4, 7, 9], lead: 'triangle', bass: 'sine', dj: 'DJ Coco', tag: 'el ritmo de la isla' },
  { name: 'Gator Country 88.1', genre: 'country', bpm: 118, root: 43, scale: [0, 2, 4, 7, 9], lead: 'square', bass: 'triangle', dj: 'Big Hank', tag: 'swamp-fried hits' },
  { name: 'Bass Coast 106.9', genre: 'hiphop', bpm: 88, root: 41, scale: [0, 3, 5, 6, 7, 10], lead: 'square', bass: 'sine', dj: 'MC Tidal', tag: 'heavy on the low end' },
  { name: 'Talk Verano 1210', genre: 'talk', bpm: 0, dj: 'Marsha Bell', tag: 'news, weather and nonsense' },
];
const R = { on: false, st: 0, gain: null, next: 0, step: 0, bar: 0, pat: null, djT: 20, speaking: false, lastV: null, off: true };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function makePattern(s, seed) {
  const rnd = seeded(seed);
  const pickN = () => s.scale[Math.floor(rnd() * s.scale.length)];
  const prog = [0, pickN(), pickN(), pickN()];
  const kick = [], snare = [], hat = [], bass = [], lead = [];
  for (let i = 0; i < 16; i++) {
    kick.push(s.genre === 'hiphop' ? [0, 7, 10].includes(i) || (i === 3 && rnd() < 0.5) : s.genre === 'tropical' ? [0, 3, 6, 8, 11, 14].includes(i) && i % 8 !== 6 || i === 0 || i === 8 : i % 4 === 0);
    snare.push(s.genre === 'tropical' ? i === 3 || i === 6 || i === 11 || i === 14 : i === 4 || i === 12);
    hat.push(s.genre === 'country' ? i % 2 === 1 : s.genre === 'hiphop' ? true : i % 2 === 0 || rnd() < 0.25);
    bass.push(s.genre === 'country' ? (i % 4 === 0 ? 0 : i % 4 === 2 ? 7 : null) : rnd() < (s.genre === 'synthwave' ? 0.85 : 0.45) ? (rnd() < 0.7 ? 0 : 12) : null);
    lead.push(rnd() < 0.42 ? pickN() + (rnd() < 0.3 ? 12 : 0) : null);
  }
  return { prog, kick, snare, hat, bass, lead };
}
function voice(t, freq, dur, type, vol, filter) {
  const c = SFX.ctx;
  const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (filter) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; o.connect(f); f.connect(g); } else o.connect(g);
  g.connect(R.gain); o.start(t); o.stop(t + dur + 0.05);
}
function drum(t, kind) {
  const c = SFX.ctx;
  if (kind === 'kick') {
    const o = c.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = c.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g); g.connect(R.gain); o.start(t); o.stop(t + 0.3);
  } else {
    const s = c.createBufferSource(); s.buffer = SFX.noise;
    const f = c.createBiquadFilter(); f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
    const g = c.createGain(); const d = kind === 'hat' ? 0.04 : 0.16;
    g.gain.setValueAtTime(kind === 'hat' ? 0.18 : 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(f); f.connect(g); g.connect(R.gain); s.start(t, Math.random()); s.stop(t + d + 0.02);
  }
}
function schedule() {
  const s = STATIONS[R.st], c = SFX.ctx;
  if (!s.bpm) return;
  const stepDur = 60 / s.bpm / 4;
  while (R.next < c.currentTime + 0.15) {
    const t = R.next, i = R.step % 16;
    if (i === 0) { R.bar++; if (R.bar % 8 === 0 || !R.pat) R.pat = makePattern(s, (R.st + 1) * 1000 + Math.floor(R.bar / 8) % 4); }
    const P_ = R.pat, chord = P_.prog[Math.floor(R.bar / 1) % 4];
    if (P_.kick[i]) drum(t, 'kick');
    if (P_.snare[i]) drum(t, 'snare');
    if (P_.hat[i]) drum(t, 'hat');
    if (P_.bass[i] !== null) voice(t, mtof(s.root - 12 + chord + P_.bass[i]), stepDur * 1.8, s.bass, 0.22, 700);
    if (P_.lead[i] !== null && R.bar % 4 !== 0) voice(t, mtof(s.root + 12 + chord + P_.lead[i]), stepDur * (s.genre === 'country' ? 1.2 : 2.2), s.lead, s.lead === 'sawtooth' ? 0.06 : 0.08, s.genre === 'synthwave' ? 2400 : 3200);
    if (i % 8 === 0) for (const n of [0, 4, 7]) voice(t, mtof(s.root + chord + n + (s.scale.includes(3) && n === 4 ? -1 : 0)), stepDur * 7.5, s.genre === 'tropical' ? 'sine' : 'triangle', 0.035, 1800);
    R.next += stepDur; R.step++;
  }
}
function djLine() {
  const s = STATIONS[R.st], clk = gameClock(), w = WEATHER[G.weather.state].name.toLowerCase();
  const area = areaName(ppos().x, ppos().z);
  const lines = [
    `You're listening to ${s.name}, ${s.tag}. I'm ${s.dj}.`,
    `It's ${clk.h > 12 ? clk.h - 12 : clk.h || 12} ${clk.m < 10 ? 'oh ' + clk.m : clk.m} ${clk.h < 12 ? 'A M' : 'P M'} in Verano County, and it's ${w} out there.`,
    Wanted.stars >= 3 ? `Traffic update: a police chase is tearing through ${area}. Stay off the roads, folks.` : `Traffic is moving fine around ${area} right now.`,
    `Shout out to everybody cruising the Ceniza Bridge tonight.`,
    `Weather desk says ${w}. Grab a board at Coral Beach if the waves are up.`,
    G.isNight ? 'Late night on the islands. Keep your headlights on and your windows down.' : 'Beautiful day in Verano. Sun is out, the radio is on.',
    `Reminder: the volcano on Cayo Ceniza is "probably" not going to erupt. Probably.`,
    `Big Lou says the gators at Sawgrass are hungry today. Lou, that is not a fun fact.`,
  ];
  if (s.genre === 'talk') lines.push('Caller on line two says he saw a guy jump off the lighthouse with a parachute. Sure you did, buddy.', 'In business news, the Tiki Hut Bar has a new owner. Rumor is they paid cash.', 'City council voted again today to not fix the potholes on Harbor Row.');
  return pick(lines);
}
function speak(text) {
  if (!window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.05; u.pitch = R.st === 2 ? 0.75 : R.st === 1 ? 1.2 : 1; u.volume = 0.9;
  const vs = speechSynthesis.getVoices().filter((v) => v.lang && v.lang.startsWith('en'));
  if (vs.length) u.voice = vs[(R.st * 3) % vs.length];
  R.speaking = true;
  u.onend = u.onerror = () => { R.speaking = false; };
  speechSynthesis.speak(u);
}
function setStation(i, announce = true) {
  R.st = i; R.pat = null; R.bar = 0; R.step = 0;
  if (SFX.ctx) R.next = SFX.ctx.currentTime + 0.05;
  if (window.speechSynthesis) speechSynthesis.cancel();
  R.speaking = false;
  R.djT = STATIONS[i].genre === 'talk' ? 2 : rand(6, 14);
  if (announce) UI.notify(`📻 <b>${STATIONS[i].name}</b>  •  ${STATIONS[i].tag}  (<b>Q</b> next, <b>Q</b> again for off)`, 2500);
}
function updateRadio(dt) {
  const v = P().vehicle;
  const inCar = v && !v.standing && !v.quiet && !v.dead && (P().seat === 0 || P().seat === 1);
  if (!SFX.ctx) return;
  if (!R.gain) { R.gain = SFX.ctx.createGain(); R.gain.gain.value = 0; R.gain.connect(SFX.master); }
  if (inCar && G.input.pressed('KeyQ') && !G.uiOpen) {
    if (R.off) { R.off = false; setStation(R.st); }
    else if (R.st === STATIONS.length - 1) { R.off = true; UI.notify('📻 Radio off'); if (window.speechSynthesis) speechSynthesis.cancel(); }
    else setStation(R.st + 1);
  }
  // a new car starts with its radio on (a random station)
  if (inCar && v !== R.lastV) { R.lastV = v; if (!G.radioOffForever) { R.off = false; setStation(v.radioSt ?? (v.radioSt = randi(0, STATIONS.length - 2)), true); } }
  if (!inCar) R.lastV = null;
  const playing = inCar && !R.off && !G.paused && !G.phoneMusic;   // the Tides app on the phone takes over
  const target = playing ? (R.speaking ? 0.12 : 0.42) : 0;
  R.gain.gain.value += (target - R.gain.gain.value) * Math.min(1, dt * 4);
  if (!playing) { if (R.speaking && window.speechSynthesis) { speechSynthesis.cancel(); R.speaking = false; } return; }
  schedule();
  R.djT -= dt;
  if (R.djT <= 0 && !R.speaking) { R.djT = STATIONS[R.st].genre === 'talk' ? rand(5, 9) : rand(40, 75); speak(djLine()); }
}

// ------------------------------------------------------------------ init + update
export function initStreet() {
  for (const g of GANGS) populate(g, 6);
  paintTurf();
  G.onThugDeath = ((prev) => (t, src) => { onGangKill(t, src); if (prev) prev(t, src); })(G.onThugDeath);
  G.saveExtras = G.saveExtras || [];
  G.saveExtras.push({ key: 'turf', get: () => turf.owner, set: (v) => { turf.owner = v || {}; paintTurf(); for (const p of G.people) if (p.gang && turf.owner[p.gang] === 'player' && p.team !== 'crew') { p.team = 'leaving'; } } });
  G.radio = R; G.radioStations = STATIONS; G.setStation = setStation;
  G.gangs = GANGS; G.turf = turf;
}
export function updateStreet(dt) {
  updateGangs(dt);
  updateDriveBy(dt);
  updateRadio(dt);
}
