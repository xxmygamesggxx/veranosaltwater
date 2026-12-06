// Redeem code on the start screen -> admin panel (F8 or ` in game).
// NOTE: this is a client-side unlock for testing. Anyone who reads the page source can bypass it;
// it only stores a SHA-256 of the code so the code itself isn't sitting in the source.
import { G } from './game.js';
import { groundY, spawnPoints, RUNWAY } from './world.js';
import { Vehicle, CAR_MODELS } from './vehicle.js';
import { Boat, BOAT_MODELS } from './boats.js';
import { Aircraft } from './aircraft.js';
import { WEAPONS, GUNS } from './people.js';
import { Wanted } from './wanted.js';
import { setClock, setWeather, WEATHER } from './weather.js';
import { CZ_SPOTS, VOLCANO, LIGHTHOUSE, COVE, CZ_RUNWAY, STATION } from './ceniza.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { BO_SPOTS, BO_PEAK, BO_BASE, BO_MIRADOR, BO_VILLAGE, LAKES, TRAILS, TRAIL_PATHS, DIFF } from './boreal.js';
import { ATTR, PLAZA, GATE, HOTELS, PK_SPOTS } from './park.js';
import { ATTRS } from './attractions.js';
import { OC_ST } from './oceanarium.js';

const HASH = 'ecee2d4d19f2ae7f6f5a1c6e793cd2168429b197cebde1d35658a85a3048a388';
const KEY = 'saltwater-admin';
async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export const Admin = { unlocked: localStorage.getItem(KEY) === HASH, open: false, inf: false, ammo: false, noWanted: false };
G.admin = Admin;

// ------------------------------------------------------------------ start screen box
export function initRedeem() {
  const inp = document.getElementById('redeemcode'), btn = document.getElementById('redeembtn'), msg = document.getElementById('redeemmsg');
  if (!inp) return;
  if (Admin.unlocked) { msg.innerHTML = '✅ Admin panel unlocked: press <b>F8</b> in game'; }
  const go = async () => {
    const code = inp.value.trim().toLowerCase();
    if (!code) return;
    if (!crypto.subtle) { msg.textContent = 'Codes need http://localhost or https.'; return; }
    if (await sha('saltwater:' + code) === HASH) {
      Admin.unlocked = true; localStorage.setItem(KEY, HASH);
      msg.innerHTML = '✅ Admin panel unlocked: press <b>F8</b> in game'; msg.style.color = '#8fe39a';
      inp.value = '';
    } else { msg.textContent = '❌ Invalid code'; msg.style.color = '#ff7a6a'; }
  };
  btn.onclick = go;
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); });
  inp.addEventListener('keyup', (e) => e.stopPropagation());
}

// ------------------------------------------------------------------ panel
const TP = () => [
  ['Veloce Motors (spawn)', spawnPoints.player[0], spawnPoints.player[1]],
  ['Downtown', 0, 0], ['Old Town', -120, 90], ['Harbor Row', 120, -90],
  ['Saltwater Island', 365, 0], ['Verano International', 0, RUNWAY.z - 40], ['Sawgrass Landing', 30, -340], ['Coral Beach', 40, -636], ['Westgate Beach', -195, 0],
  ['Ceniza Bridge', 510, 0], ['Puerto Ceniza', 690, 0], ['Ceniza airport', 960, 230], ['Volcano summit', STATION.x, STATION.z],
  ['Lighthouse', LIGHTHOUSE.x, LIGHTHOUSE.z + 6], ['Military base', 1190, -150], ["Smugglers' cove", CZ_SPOTS.stash[0], CZ_SPOTS.stash[1]],
  ['Villa Esmeralda (plaza)', -562, -380], ['Esmeralda Harbor (ferry)', -470, -404], ['Costa Esmeralda (Torre Vela)', -1070, -664], ['Playa Esmeralda', -1000, -765], ['Aeropuerto Esmeralda', -1250, -196], ['Fortaleza del Coral', -512, -548], ['Westgate ferry pier', -200, -128],
];
let el;
const CSS = `
#admin{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:760px;max-height:86vh;overflow:auto;background:rgba(12,14,20,.95);border:2px solid #e8b13a;border-radius:10px;color:#eee;font:13px 'Segoe UI',system-ui;z-index:20;padding:14px 18px;display:none;box-shadow:0 10px 40px #000}
#admin h2{margin:0 0 8px;font:900 22px Impact,'Arial Black';color:#e8b13a;letter-spacing:1px;display:flex;justify-content:space-between}
#admin h3{margin:12px 0 5px;font-size:12px;letter-spacing:1px;color:#9aa;text-transform:uppercase}
#admin button{background:#2a2f3a;border:1px solid #444b58;color:#eee;padding:5px 9px;margin:2px;border-radius:4px;cursor:pointer;font:12px 'Segoe UI'}
#admin button:hover{background:#3a4150}
#admin button.on{background:#2e7d32;border-color:#4caf50}
#admin .row{display:flex;flex-wrap:wrap;align-items:center}
#admin small{opacity:.6}`;
// Isla Boreal: places worth jumping to (read when the panel opens, after the island is built)
const BO_TP = () => [
  ['🏙️ Puerto Aurora (bay promenade)', 240, -1478], ['🎡 Aurora Eye', ...(BO_SPOTS.wheel || [344, -1400])], ['⛴️ Terminal de Ferris Aurora', ...((BO_SPOTS.ferryIsland && BO_SPOTS.ferryIsland.kiosk) || [-300, -1350])],
  ['🏗️ Container port', ...((BO_SPOTS.port && BO_SPOTS.port[0]) || [830, -1335])], ['⛸️ Ice rink', ...((BO_SPOTS.rink && BO_SPOTS.rink.hut) || [306, -1539])],
  ['🏘️ Villa Nieve (ski village)', -530, (BO_VILLAGE.minZ + BO_VILLAGE.maxZ) / 2], ['🎿 Ski base (Telecabina)', BO_BASE.x, BO_BASE.z],
  ['🏔️ Pico Boreal summit (440 m)', ...(BO_SPOTS.deck || [BO_PEAK.x, BO_PEAK.z])], ['🔭 Mirador Boreal', ...(BO_SPOTS.miradorDeck || [BO_MIRADOR.x, BO_MIRADOR.z])],
  ...LAKES.map((l) => ['🧊 ' + l.name, l.x + l.r * 0.5, l.z]),
  ['🐋 Oceanario Boreal (entrance)', 790, -1690], ['🛥️ Marina Submarina (pier)', 1029, -1694],
];
// Isla Maravilla: the park's gate, plaza, every coaster's entrance, the hotels and the shuttle pier
const PK_TP = () => [
  ['🎟️ Park gate (tickets)', GATE.x + 20, GATE.z], ['🚕 Taxi rank (gate)', ...PK_SPOTS.taxi], ['🗼 Plaza Central', PLAZA.x + PLAZA.r + 6, PLAZA.z],
  ...Object.values(ATTR).map((a) => ['🎢 ' + a.name, a.entry[0], a.entry[1]]),
  ...HOTELS.map((h) => ['🏨 ' + h.name, h.minX - 8, (h.minZ + h.maxZ) / 2]), ['⛴️ Shuttle pier', ...PK_SPOTS.pier],
];
function btn(label, fn, cls = '') { return `<button data-fn="${fn}" class="${cls}">${label}</button>`; }
function render() {
  const t = (on) => (on ? 'on' : '');
  const cars = Object.keys(CAR_MODELS), boats = Object.keys(BOAT_MODELS);
  el.innerHTML = `<h2><span>ADMIN PANEL</span><span style="font:12px 'Segoe UI';color:#aaa">F8 / \` to close</span></h2>
  <h3>Cheats</h3><div class="row">
    ${btn('∞ Infinite money', 'inf', t(Admin.inf))}${btn('God mode', 'god', t(G.godMode))}${btn('∞ Infinite ammo', 'ammo', t(Admin.ammo))}
    ${btn('Fly mode (WASD, Space/Z, Alt fast)', 'fly', t(G.flyMode))}${btn('Never wanted', 'nowanted', t(Admin.noWanted))}
    ${btn('+$1,000,000', 'million')}${btn('All weapons', 'guns')}${btn('Full health + armor', 'heal')}${btn('Fix my vehicle', 'fix')}
  </div>
  <h3>Wanted level</h3><div class="row">${[0, 1, 2, 3, 4, 5].map((n) => btn(n ? '★'.repeat(n) : 'Clear', 'star' + n)).join('')}</div>
  <h3>Spawn vehicle <small>(appears next to you)</small></h3>
  <div class="row">${cars.map((k) => btn(CAR_MODELS[k].name, 'car:' + k)).join('')}</div>
  <div class="row">${boats.map((k) => btn('🚤 ' + BOAT_MODELS[k].name, 'boat:' + k)).join('')}${btn('✈ Plane', 'air:plane')}${btn('🚁 Helicopter', 'air:heli')}${btn('✈ Airliner', 'air:airliner')}</div>
  <h3>Teleport</h3><div class="row">${TP().map((p, i) => btn(p[0], 'tp' + i)).join('')}${btn('📍 To my waypoint', 'tpwp')}</div>
  <h3>Isla Boreal <small>(the winter island)</small></h3><div class="row">${BO_TP().map((p, i) => btn(p[0], 'btp' + i)).join('')}</div>
  <div class="row">${btn('⛷️ Free skis + day pass', 'bo:skis')}${btn('🏂 Free snowboard + day pass', 'bo:board')}${btn('Own skis and board', 'bo:own')}${btn('Reset ski records', 'bo:reset')}${btn('🌨️ Blizzard (storm)', 'bo:heavy')}${btn('🌨️ Snow (rain)', 'bo:light')}</div>
  <div class="row">${TRAILS.map((T, i) => btn(`<span style="color:${T.diff === 'black' ? '#ddd' : DIFF[T.diff].c}">●</span> Ski the ${T.name}`, 'bo:run' + i)).join('')}</div>
  <h3>Isla Maravilla <small>(the theme park) • Oceanario &amp; submarines</small></h3><div class="row">${PK_TP().map((p, i) => btn(p[0], 'ptp' + i)).join('')}</div>
  <div class="row">${btn('🎟️ Free annual park pass', 'pk:pass')}${btn('🕘 Park opening time (10:00)', 'pk:open')}${btn('🔧 Fix every ride', 'pk:fix')}${btn('💥 Break a ride (mechanics test)', 'pk:break')}</div>
  <div class="row">${btn('🐋 Oceanario membership', 'pk:oc')}${btn('🛥️ Own both submarines', 'pk:subs')}${btn('🌑 Abyss Explorer at the trench', 'pk:trench')}${btn('🛥️ Join the Turista tour', 'pk:tour')}</div>
  <h3>Time &amp; weather</h3><div class="row">${[6, 9, 12, 17, 19.5, 22, 0].map((h) => btn(`${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`, 'hour' + h)).join('')}
    ${Object.keys(WEATHER).map((w) => btn(WEATHER[w].icon + ' ' + WEATHER[w].name, 'w:' + w)).join('')}</div>
  <h3>Missions</h3><div class="row">${(G.missionsAll || []).map((m, i) => btn(`${i + 1}. ${m.title}`, 'm' + i)).join('')}${btn('Unlock all', 'mall')}</div>`;
  el.querySelectorAll('button').forEach((b) => b.onclick = () => { act(b.dataset.fn); SFX.click && SFX.click(); render(); });
}
function near(dist = 7) {
  const P = G.player, o = P.vehicle ? P.vehicle.pos : P.pos, h = P.vehicle ? P.vehicle.heading : P.heading;
  return [o.x + Math.sin(h) * dist + Math.cos(h) * 2, o.z + Math.cos(h) * dist - Math.sin(h) * 2, h];
}
function teleport(x, z) {
  const P = G.player, v = P.vehicle;
  const y = groundY(x, z, 600) + 0.3;   // (600: above the 440 m summit of Pico Boreal)
  if (v) { v.pos.set(x, Math.max(y, -0.5), z); v.vx = v.vz = 0; if ('vy' in v) v.vy = 0; } else { P.pos.set(x, y, z); P.vy = 0; }
  UI.notify(`Teleported.`);
}
function act(fn) {
  const P = G.player;
  if (fn === 'inf') Admin.inf = !Admin.inf;
  else if (fn === 'god') G.godMode = !G.godMode;
  else if (fn === 'ammo') Admin.ammo = !Admin.ammo;
  else if (fn === 'fly') { G.flyMode = !G.flyMode; if (G.flyMode && P.vehicle) P.exitVehicle(); }
  else if (fn === 'nowanted') { Admin.noWanted = !Admin.noWanted; if (Admin.noWanted) Wanted.clear(false); }
  else if (fn === 'million') G.money += 1e6;
  else if (fn === 'guns') { for (const w of [...GUNS, 'knife', 'bat']) { P.owned.add(w); const wd = WEAPONS[w]; if (wd.refill) P.ammo[w] = (P.ammo[w] || 0) + wd.refill[0] * 5; else if (wd.clip) P.ammo[w] = (P.ammo[w] || 0) + wd.clip * 5; } P.equip('rifle'); P.reload(); }
  else if (fn === 'heal') { P.health = 100; P.armor = 100; }
  else if (fn === 'fix') { const v = P.vehicle; if (v) { if (v.repair) v.repair(); else v.health = v.maxHealth; } }
  else if (fn.startsWith('star')) { const n = +fn.slice(4); if (n) Wanted.setStars(n); else Wanted.clear(false); }
  else if (fn.startsWith('car:')) { const [x, z, h] = near(); const k = fn.slice(4); const police = !!CAR_MODELS[k].lightbar || k === 'police'; const v = new Vehicle(x, z, h, { model: k, police: police && k !== 'ambulance' ? true : k === 'ambulance' }); if (k === 'ambulance') v.police = false; v.owned = true; v.keep = true; v.pos.y = groundY(x, z, 10); UI.notify(`Spawned a <b>${CAR_MODELS[k].name}</b>.`); }
  else if (fn.startsWith('boat:')) { const [x, z, h] = near(9); const b = new Boat(fn.slice(5), x, z, h, { owned: true }); UI.notify(`Spawned a <b>${b.spec.name}</b>${groundY(x, z) > -1 ? ' (it works best on water)' : ''}.`); }
  else if (fn.startsWith('air:')) { const [x, z, h] = near(16); const k = fn.slice(4); const a = new Aircraft(k === 'heli' ? 'heli' : 'plane', x, z, h, k === 'airliner' ? { color: 0xf4f4f2, stripe: 0x1d5fa8, airliner: true } : { color: 0xe8e8e8, stripe: 0xc23b22 }); a.owned = true; a.stolen = true; UI.notify('Spawned an aircraft. Planes need a long, flat run to take off.'); }
  else if (fn.startsWith('tp') && fn !== 'tpwp') { const p = TP()[+fn.slice(2)]; teleport(p[1], p[2]); }
  else if (fn.startsWith('btp')) { const p = BO_TP()[+fn.slice(3)]; teleport(p[1], p[2]); }
  else if (fn.startsWith('bo:')) boAct(fn.slice(3));
  else if (fn.startsWith('ptp')) { const p = PK_TP()[+fn.slice(3)]; teleport(p[1], p[2]); }
  else if (fn.startsWith('pk:')) pkAct(fn.slice(3));
  else if (fn === 'tpwp') { if (G.waypoint) teleport(G.waypoint[0], G.waypoint[1]); else UI.notify('Set a waypoint on the phone map first (C).'); }
  else if (fn.startsWith('hour')) setClock(+fn.slice(4));
  else if (fn.startsWith('w:')) setWeather(fn.slice(2));
  else if (fn === 'mall') { if (G.missions) G.missions.done = (G.missionsAll || []).length; UI.notify('All missions marked complete.'); }
  else if (fn.startsWith('m')) { toggle(false); G.startMission && G.startMission(+fn.slice(1)); }
}
// the park, the oceanarium and the subs: passes, ride faults, and straight into a submarine
function pkAct(k) {
  const PD = G.parkDbg, SD = G.subDbg;
  if (k === 'pass') { if (PD) PD.S.annual = true; UI.notify('🎟️ Annual pass for Parque Maravilla.'); }
  else if (k === 'open') setClock(10);
  else if (k === 'fix') { for (const a of ATTRS) if (a.repaired) a.repaired(); UI.notify('🔧 Every ride is running.'); }
  else if (k === 'break') { const ok = ATTRS.filter((a) => a.status === 'open'); if (!ok.length) { UI.notify('No ride is open to break (the park opens at 9:00).'); return; } const a = ok[Math.floor(Math.random() * ok.length)]; a.status = 'broken'; a.brokeAt = G.time; a.fixBy = G.time + 150; a.breakdowns = (a.breakdowns || 0) + 1; UI.notify(`💥 <b>${a.name}</b> has broken down. A mechanic is on the way.`); }
  else if (k === 'oc') { OC_ST.annual = true; UI.notify('🐋 Oceanario annual membership.'); }
  else if (k === 'subs') { if (SD) { SD.OWN.add('nautilus'); SD.OWN.add('abyss'); } UI.notify('🛥️ The Nautilus 2 and the Abyss Explorer are yours (Marina Submarina).'); }
  else if (k === 'trench' && SD) {
    toggle(false); const P = G.player; if (P.vehicle) P.exitVehicle();
    const had = SD.OWN.has('abyss'); SD.OWN.add('abyss'); P.pos.set(1029, 2, -1694); SD.takeOut('abyss'); if (!had) SD.OWN.delete('abyss');
    setTimeout(() => { const v = SD.SUBS.abyss; if (P.vehicle !== v) return; const z = -1900, x = 1950 + 120 * Math.sin(z / 300); v.place(x, SD.seabed(x, z) + 30, z, Math.PI); v.lights = true; }, 60);
  }
  else if (k === 'tour' && SD) { toggle(false); if (SD.TOUR.on) UI.notify('The tour is already out.'); else { if (G.player.vehicle) G.player.exitVehicle(); G.player.pos.set(1029, 2, -1694); SD.startTour(); } }
}
// ski shortcuts: gear, a day pass, or straight to the top of a piste with your skis on
function boAct(k) {
  const B = G.boSki, P = G.player;
  if (!B) return;
  const S = B.S, now = 540 + G.time + (G.clockOffset || 0), day = now + 1440;
  if (k === 'skis' || k === 'board') { S.rent = { kind: k, until: day }; S.passUntil = day; UI.notify(`${k === 'board' ? '🏂 Snowboard' : '⛷️ Skis'} and a day pass. Press <b>K</b> on the snow.`); }
  else if (k === 'own') { S.own.skis = S.own.board = true; S.passUntil = day; UI.notify('You own skis and a snowboard now (switch between them at the Boreal Pro Shop).'); }
  // Boreal only snows when it rains in the county: a blizzard is a thunderstorm, steady snow is rain
  else if (k === 'heavy' || k === 'light') { setWeather(k === 'heavy' ? 'storm' : 'rain'); if (G.boLife) G.boLife.SNOWY.state = G.weather.state; UI.notify(k === 'heavy' ? '🌨️ Thunderstorm: a blizzard on Isla Boreal, rain elsewhere.' : '🌨️ Rain: steady snow on Isla Boreal.'); }
  else if (k === 'reset') { S.best = {}; S.done = {}; S.runs = 0; S.topSpeed = 0; UI.notify('Ski records cleared: the first-descent rewards are available again.'); }
  else if (k.startsWith('run')) {
    const i = +k.slice(3), T = TRAIL_PATHS[i], a = T[1], b = T[3];
    if (!S.own.skis && !S.own.board && !(S.rent && S.rent.until > now)) S.rent = { kind: 'skis', until: day };
    if (P.vehicle) { if (P.vehicle === B.skis) B.takeOffSkis(true); else P.exitVehicle(); }
    toggle(false);
    P.pos.set(a.x, groundY(a.x, a.z, 600) + 0.2, a.z); P.vy = 0; P.state = 'idle'; P.heading = Math.atan2(b.x - a.x, b.z - a.z); G.camYaw = P.heading;
    setTimeout(() => B.putOnSkis(), 50);
    UI.notify(`At the top of the <b>${TRAILS[i].name}</b>. A/D steer • S brake • W tuck • Space jump.`, 4000);
  }
}
function toggle(force) {
  if (!Admin.unlocked) return;
  Admin.open = force ?? !Admin.open;
  if (Admin.open && (G.uiOpen || G.phoneOpen) && !Admin.mine) return void (Admin.open = false);
  el.style.display = Admin.open ? 'block' : 'none';
  if (Admin.open) { Admin.mine = true; G.uiOpen = true; render(); if (document.pointerLockElement) document.exitPointerLock(); }
  else if (Admin.mine) { Admin.mine = false; G.uiOpen = false; G.lockMouse && G.lockMouse(); }
}
export function initAdmin() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  el = document.createElement('div'); el.id = 'admin'; document.body.appendChild(el);
  addEventListener('keydown', (e) => {
    if ((e.code === 'F8' || e.code === 'Backquote') && G.started) { e.preventDefault(); toggle(); }
    else if (e.code === 'Escape' && Admin.open) toggle(false);
  });
}
export function updateAdmin() {
  if (!Admin.unlocked) return;
  const P = G.player;
  if (Admin.inf) G.money = Math.max(G.money, 9999999);
  if (Admin.noWanted && Wanted.stars) Wanted.clear(false);
  if (Admin.ammo && P.weapon && WEAPONS[P.weapon].clip) { P.clip[P.weapon] = WEAPONS[P.weapon].clip; P.ammo[P.weapon] = Math.max(P.ammo[P.weapon], 999); }
  if (Admin.ammo && P.owned.has('grenade')) P.ammo.grenade = Math.max(P.ammo.grenade || 0, 20);
  if (G.godMode) P.health = Math.max(P.health, 100);
}
