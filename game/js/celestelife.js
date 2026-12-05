// Ciudad Celeste at runtime: the Torre Celeste lifts and Sky Deck, the aviation beacon.
import { G } from './game.js';
import { UI } from './ui.js';
import { menu } from './island.js';
import { CE_TOWER, CE } from './celeste.js';
import { nodes, laneStart, laneEnd, groundY } from './world.js';
import { Vehicle, copOpts } from './vehicle.js';
import { Person } from './people.js';
import { pick, rand } from './game.js';
import { Wanted } from './wanted.js';
import { randomLook } from './assets.js';

const P = () => G.player;
const kiosk = (x, z, label, open, r = 3) => (G.kiosks || (G.kiosks = [])).push({ x, z, r, label, open });
function fade(then) {
  const el = document.getElementById('fade');
  if (!el) { then(); return; }
  el.style.opacity = 1;
  setTimeout(() => { then(); setTimeout(() => { el.style.opacity = 0; }, 400); }, 700);
}
const put = (x, y, z, h) => { const p = P(); p.pos.set(x, y, z); p.vx = p.vz = p.vy = 0; p.heading = h; G.camYaw = h; };

function lobbyMenu() {
  menu('TORRE CELESTE', 'SKY DECK 440 m  •  THE TALLEST TOWER IN THE ISLES', [
    { name: 'Lift to the Sky Deck (440 m)', note: '58 seconds, ears will pop', price: 60, kind: 'custom', buy: () => { UI.closeMenu(); fade(() => { put(CE_TOWER.x + 10.5, CE_TOWER.deck + 0.3, CE_TOWER.z, Math.PI / 2); UI.notify('🗼 <b>Sky Deck, 440 m.</b> On a clear day you can see Gran Solana, Esmeralda and the Verano skyline.', 6000); }); return true; } },
    { name: 'Lobby café: espresso (+10 HP)', price: 6, kind: 'heal', value: 10 },
  ], G.ceSpots.lobby, { greet: [] });
}
function deckMenu() {
  menu('SKY DECK', '440 m ABOVE CELESTE PLAZA', [
    { name: 'Lift back down to the plaza', price: 0, kind: 'custom', buy: () => { UI.closeMenu(); fade(() => put(CE_TOWER.x + 19, 0.3, CE_TOWER.z, Math.PI / 2)); return false; } },
    { name: 'BASE jump (parachute)', note: 'security looks the other way for a fee', price: 300, kind: 'custom', buy: () => {
      UI.closeMenu(); const p = P();
      put(CE_TOWER.x + CE_TOWER.deckR + 1.5, CE_TOWER.deck + 1, CE_TOWER.z, Math.PI / 2); p.vx = 5; p.vy = 2;
      setTimeout(() => { if (!p.dead) p.openChute('chute'); }, 2600);
      UI.notify('You climb over the glass and step off Torre Celeste...', 3000); return true;
    } },
    { name: 'Coin telescope', price: 2, kind: 'custom', buy: () => { UI.notify('🔭 Far to the east the Solana Sky Tower looks tiny from up here.', 4000); return true; } },
  ], G.ceSpots.deck, { greet: [] });
}

export function initCeleste() {
  if (!G.ceSpots) return;
  kiosk(G.ceSpots.lobby[0], G.ceSpots.lobby[1], 'Torre Celeste: Sky Deck lifts', lobbyMenu, 3.5);
  kiosk(G.ceSpots.deck[0], G.ceSpots.deck[1], 'Sky Deck: lifts / BASE jump', deckMenu, 3);
}
// emergency vehicles on patrol round Celeste's streets while you're in or near the city (on top of the
// units parked at its four stations): two police cruisers, an ambulance and a fire engine
const PATROL = { police: 2, ambulance: 1, firetruck: 1 };
const patrols = [];
let patT = 0;
function spawnPatrol(model, pp) {
  const ce = nodes.filter((n) => n.ce && n.nb.length);
  for (let k = 0; k < 12; k++) {
    const A = pick(ce), a = A.i, b = pick(A.nb); if (!nodes[b].ce) continue;
    const [sx, sz] = laneStart(a, b), [ex, ez] = laneEnd(a, b), t = rand(0.1, 0.8), x = sx + (ex - sx) * t, z = sz + (ez - sz) * t;
    const d = Math.hypot(x - G.camera.position.x, z - G.camera.position.z);
    if (d < 90 || Math.hypot(x - pp.x, z - pp.z) > 700) continue;
    if (G.vehicles.some((v) => Math.hypot(v.pos.x - x, v.pos.z - z) < 12)) continue;
    const h = Math.atan2(ex - sx, ez - sz), v = new Vehicle(x, z, h, { police: true, model });
    v.pos.y = groundY(x, z, 5);
    if (model !== 'police') v.police = false;
    if (model === 'firetruck' && G.addLadder) G.addLadder(v);
    const crew = model === 'police' ? 'cop' : 'ped', look = model === 'ambulance' ? { shirt: 0xf2f2f2, pants: 0x1d2a44, cap: 0x1d2a44 } : model === 'firetruck' ? { shirt: 0x2b2416, pants: 0x2b2416, cap: 0xd8b40a } : null;
    for (const seat of [0, 1]) { const p = new Person(crew, x, z, model === 'police' ? copOpts(null) : { look }); p.enterVehicle(v, seat); if (crew === 'ped') p.crew = true; }
    v.ai = model === 'police' && Wanted.stars ? 'police' : 'traffic'; v.route = { from: a, to: b }; v.wp = [ex, ez]; v.wpType = 'end';
    v.cePatrol = model; patrols.push(v);
    return v;
  }
  return null;
}
// Torre Celeste plaza: sightseers stroll round the tower inside the ring of anchors, stop to take
// photos looking up at it, and chat; they stay on the plaza (so it's never deserted, day or night)
const TOURISTS = 26, tourists = [];
const TLOOK = () => ({ ...randomLook('ped'), shirt: pick([0xf4a261, 0xe9c46a, 0x2a9d8f, 0xe76f51, 0x8ecae6, 0xffffff]), pants: pick([0xd9c9a3, 0x5d7ea3, 0x3a3f47]), hat: Math.random() < 0.4 ? 'cap' : undefined, hatC: pick([0xffffff, 0xe63946, 0x1d3557]), glasses: Math.random() < 0.4 ? 'shades' : undefined });
const ringPt = (a, r) => [CE_TOWER.x + Math.cos(a) * r, CE_TOWER.z + Math.sin(a) * r];
function touristTask(p, dt) {
  p.timer -= dt;
  if (p.mode === 'walk') {
    const [tx, tz] = ringPt(p.ang, p.rad);
    if (p.goTo(tx, tz, p.walkSpeed, dt, 7) < 0.8) {
      if (p.timer < 0) {
        const r = Math.random();
        if (r < 0.45) { p.mode = 'photo'; p.pose = 'photo'; p.timer = rand(4, 10); if (Math.random() < 0.12) p.say(pick(['📸 It doesn\'t even fit in the frame!', 'Four hundred and forty metres...', 'Get the top in!', 'One more, one more!'])); }
        else if (r < 0.7) { p.mode = 'chat'; p.pose = 'talk'; p.timer = rand(6, 14); }
        else p.timer = rand(8, 20);
      }
      // small steps round the tower so the straight line between points never cuts through it
      p.ang += p.dirA * rand(0.15, 0.45); p.rad = Math.max(20, Math.min(36, p.rad + rand(-3, 3)));
    }
  } else {
    p.speed = 0;
    if (p.mode === 'photo') p.face(CE_TOWER.x, CE_TOWER.z, dt, 3);
    if (p.timer < 0) { p.pose = null; p.mode = 'walk'; p.timer = rand(10, 25); if (Math.random() < 0.2) p.dirA = -p.dirA; }
  }
}
function spawnTourist() {
  const a = Math.random() * Math.PI * 2, r = rand(20, 36), [x, z] = ringPt(a, r);
  const p = new Person('ped', x, z, { look: TLOOK() });
  p.walkSpeed = rand(0.9, 1.3); p.state = 'idle'; p.ceTourist = true; p.noRecycle = true;
  p.ang = a; p.rad = r; p.dirA = Math.random() < 0.5 ? 1 : -1; p.mode = 'walk'; p.timer = rand(0, 15);
  p.task = touristTask; tourists.push(p);
}
export function updateCeleste(dt) {
  if (G.ceBeacon) G.ceBeacon.visible = (G.time % 1.5) < 0.7;
  if (G.cspBeacon) G.cspBeacon.visible = (G.time % 1.2) < 0.5;          // Sky Port tower beacon
  if (G.cspRadar) G.cspRadar.rotation.y += (dt || 0.016) * 2.4;           // and its radar
  patT -= dt || 0.016; if (patT > 0) return; patT = 1.5;
  const P = G.player, pp = P.vehicle ? P.vehicle.pos : P.pos;
  for (let i = tourists.length - 1; i >= 0; i--) if (tourists[i].dead || tourists[i].removed || !tourists[i].task) tourists.splice(i, 1);
  // top the plaza up out of sight (only while the player is within ~1 km of the tower)
  const dT = Math.abs(pp.x - CE_TOWER.x) + Math.abs(pp.z - CE_TOWER.z);
  if (dT < 1000) for (let k = 0; k < 4 && tourists.length < TOURISTS; k++) spawnTourist();
  for (let i = patrols.length - 1; i >= 0; i--) { const v = patrols[i]; if (v.removed || v.dead || !v.driver || v.driver.dead || v.unit) patrols.splice(i, 1); }
  const near = pp.x > CE.minX - 500 && pp.x < CE.maxX + 400 && pp.z > CE.minZ - 400 && pp.z < CE.maxZ + 400;
  if (!near || G.vehicles.length >= 185) return;
  for (const m in PATROL) if (patrols.filter((v) => v.cePatrol === m).length < PATROL[m]) { spawnPatrol(m, pp); break; }
}
G.cePatrols = patrols;
