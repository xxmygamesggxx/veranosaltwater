// Emergency services. Anyone left unconscious or dead in the street gets an ambulance: the paramedics drive
// over with lights and siren, treat the patient, revive them on the spot or load them up, and rush them to
// Verano General. Wrecked and abandoned cars on the road get a tow truck that hooks them and hauls them to
// the impound lot. While an incident blocks a road, cones go out and traffic reroutes around it (cars pick
// another way at the junction, or turn around if they're already heading into it), and cars ahead of a
// siren pull over.
import * as THREE from 'three';
import { G, rand, pick, clamp, toWorld } from './game.js';
import { nodes, nearestNode, findPath, laneEnd, laneStart, spawnPoints, isWater, groundY } from './world.js';
import { Vehicle, CAR_MODELS } from './vehicle.js';
import { Person } from './people.js';
import { SFX } from './audio.js';
import { UI } from './ui.js';
import { FX } from './effects.js';

CAR_MODELS.tow = { name: 'Tow Truck', asset: 'pickup', price: 0, accel: 9.5, top: 40, grip: 7, mass: 3000, hp: 2200, color: 0xf2a900, lightbar: true, seat: [-0.08, 0.27] };

const INC = [];            // { type: 'injured' | 'wreck', x, z, a, b, d, block, p | v, unit, cones }
const units = [];
const P = () => G.player;
const ppos = () => (P().vehicle ? P().vehicle.pos : P().pos);
const man = (x, z, o) => Math.abs(o.x - x) + Math.abs(o.z - z);
const camD = (x, z) => Math.hypot(G.camera.position.x - x, G.camera.position.z - z);
const IMPOUND = [375, 640];   // the lot in Gran Solana's commerce district
const MAX = { ambulance: 3, tow: 3, fire: 2 };
const STATION_KINDS = { ambulance: ['ems', 'hospital'], fire: ['fire'] };
const burning = (v) => v && !v.removed && (v.burnT > 0 || (!v.dead && v.health <= 0));
// where a patient goes: the nearest hospital (falls back to Verano General)
function hospitalFor(x, z) { const st = G.nearestStation && G.nearestStation('hospital', x, z); return st ? (st.existing ? st.door : st.apron) : (spawnPoints.hospital || [-100, 100]); }

// nearest road edge to a point
function nearestEdge(x, z) {
  let best = null;
  for (let i = 0; i < nodes.length; i++) {
    const A = nodes[i];
    if (Math.abs(A.x - x) + Math.abs(A.z - z) > 260) continue;
    for (const j of A.nb) {
      if (j < i && Math.abs(nodes[j].x - x) + Math.abs(nodes[j].z - z) <= 260) continue;   // each edge once
      const B = nodes[j], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - A.x) * dx + (z - A.z) * dz) / L2, 0, 1), px = A.x + dx * t, pz = A.z + dz * t, d = Math.hypot(x - px, z - pz);
      if (!best || d < best.d) best = { a: i, b: j, d, t };
    }
  }
  return best;
}
G.blockedEdge = (a, b) => { for (const i of INC) if (i.block && ((i.a === a && i.b === b) || (i.a === b && i.b === a))) return i; return null; };
G.incidents = INC;

// ---------------------------------------------------------------- cones around a blocked lane
const coneGeo = new THREE.ConeGeometry(0.22, 0.7, 10), coneMat = new THREE.MeshStandardMaterial({ color: 0xff6a00, emissive: 0x401800, roughness: 0.6 });
const stripeGeo = new THREE.CylinderGeometry(0.15, 0.17, 0.1, 10), stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x444444 });
function placeCones(inc) {
  const A = nodes[inc.a], B = nodes[inc.b], L = Math.hypot(B.x - A.x, B.z - A.z) || 1, dx = (B.x - A.x) / L, dz = (B.z - A.z) / L;
  const g = new THREE.Group();
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
    const along = s * (7 + k * 2.2), side = (k - 1.5) * 1.6;
    const x = inc.x + dx * along - dz * side, z = inc.z + dz * along + dx * side;
    const y = groundY(x, z, 5);
    const c = new THREE.Mesh(coneGeo, coneMat); c.position.set(x, y + 0.35, z); c.castShadow = true; g.add(c);
    const st = new THREE.Mesh(stripeGeo, stripeMat); st.position.set(x, y + 0.42, z); g.add(st);
  }
  G.scene.add(g); inc.cones = g;
}
function clearIncident(inc) {
  if (inc.cones) { G.scene.remove(inc.cones); inc.cones = null; }
  const i = INC.indexOf(inc); if (i >= 0) INC.splice(i, 1);
}

// ---------------------------------------------------------------- spotting incidents
const KO_LINES = ['Somebody call an ambulance!', 'Oh my god, are they okay?', 'Don\'t move them! I\'m calling 911!', 'Is he breathing?'];
function scan() {
  const pp = ppos();
  for (const p of G.people) {
    if (p === P() || p.vehicle || p.removed || p.handled || p.crew) continue;
    if (!(p.dead || (p.state === 'down' && p.unconscious))) continue;
    if (man(p.pos.x, p.pos.z, pp) > 280 || isWater(p.pos.x, p.pos.z, 0)) continue;
    const e = nearestEdge(p.pos.x, p.pos.z);
    if (!e) continue;
    p.handled = true;
    INC.push({ type: 'injured', p, x: p.pos.x, z: p.pos.z, a: e.a, b: e.b, d: e.d, block: e.d < 6, t: G.time });
    // a bystander calls it in
    const w = G.people.find((q) => q.kind === 'ped' && !q.dead && !q.vehicle && q.state === 'walk' && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 25);
    if (w && Math.random() < 0.6) w.say(pick(KO_LINES));
  }
  for (const v of G.vehicles) {
    if (v.handled || v.towed || v.owned || v.keep || v === G.myCar || v.unit || v.isBike && v.owned) continue;
    if (v.driver && !v.driver.dead) continue;
    if (!v.dead && v.health <= 0) continue;   // still burning
    const abandoned = !v.dead && !v.parked && !v.ai && v.speed() < 0.5 && v.health < v.maxHealth * 0.55;
    if (!v.dead && !abandoned) continue;
    if (man(v.pos.x, v.pos.z, pp) > 280 || v.inWater) continue;
    const e = nearestEdge(v.pos.x, v.pos.z);
    if (!e || e.d > 9) continue;
    v.handled = true;
    const inc = { type: 'wreck', v, x: v.pos.x, z: v.pos.z, a: e.a, b: e.b, d: e.d, block: true, t: G.time };
    INC.push(inc); placeCones(inc);
  }
  // incidents that sorted themselves out
  for (const inc of [...INC]) {
    if (inc.unit) continue;
    if (inc.type === 'injured' && (inc.p.removed || (!inc.p.dead && inc.p.state !== 'down'))) { inc.p.handled = false; clearIncident(inc); }
    if (inc.type === 'wreck' && inc.v.removed) clearIncident(inc);
  }
}

// ---------------------------------------------------------------- units
const CREW_LOOK = {
  ambulance: { shirt: 0xf2f2f2, pants: 0x1d2a44, cap: 0x1d2a44 },
  fire: { shirt: 0x2b2416, pants: 0x2b2416, cap: 0xd8b40a },
  tow: { shirt: 0xe08a00, pants: 0x3a3f47, cap: 0x222222 },
};
function addBoom(v) {
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.5, metalness: 0.6 });
  const g = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 2.4), steel); arm.position.set(0, 1.55, -1.9); arm.rotation.x = 0.5; g.add(arm);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, 0.35), steel); post.position.set(0, 1.25, -1.1); g.add(post);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5), steel); chain.position.set(0, 1.55, -2.95); g.add(chain);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 5, 10, Math.PI * 1.4), steel); hook.position.set(0, 1.05, -2.95); g.add(hook);
  v.root.add(g);
  // amber beacons instead of red/blue
  for (const m of [v.model.red, v.model.blue]) if (m) { m.color.set(0xffa000); m.emissive.set(0xffa000); }
}
function startNode(inc) {
  const cam = G.camera.position;
  const cands = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n.nb.length || n.park) continue;
    const d = Math.hypot(n.x - inc.x, n.z - inc.z);
    if (d < 110 || d > 280) continue;
    if (Math.hypot(n.x - cam.x, n.z - cam.z) < 90) continue;
    cands.push(i);
  }
  const goal = Math.hypot(nodes[inc.a].x - inc.x, nodes[inc.a].z - inc.z) < Math.hypot(nodes[inc.b].x - inc.x, nodes[inc.b].z - inc.z) ? inc.a : inc.b;
  for (let k = 0; k < 8 && cands.length; k++) {
    const s = cands.splice(Math.floor(Math.random() * cands.length), 1)[0];
    const path = findPath(s, goal);
    if (path.length > 1) return { s, path };
  }
  return null;
}
// lane waypoints along a node path, then the final point
function lanePts(path, end) {
  const pts = [];
  for (let i = 0; i + 1 < path.length; i++) { pts.push(laneStart(path[i], path[i + 1], 6)); pts.push(laneEnd(path[i], path[i + 1], 6)); }
  if (end) pts.push(end);
  return pts;
}
// the nearest station of the right kind with a road to the incident: its parked unit pulls out of the apron
function fromStation(inc, kind) {
  if (!STATION_KINDS[kind] || !G.stations) return null;
  const goal = Math.hypot(nodes[inc.a].x - inc.x, nodes[inc.a].z - inc.z) < Math.hypot(nodes[inc.b].x - inc.x, nodes[inc.b].z - inc.z) ? inc.a : inc.b;
  const sts = G.stations.filter((s) => STATION_KINDS[kind].includes(s.kind) && !s.existing && Math.hypot(s.x - inc.x, s.z - inc.z) < 1100)
    .sort((p, q) => Math.hypot(p.x - inc.x, p.z - inc.z) - Math.hypot(q.x - inc.x, q.z - inc.z));
  const model = kind === 'fire' ? 'firetruck' : 'ambulance';
  for (const s of sts.slice(0, 3)) {
    const path = s.node === goal ? [goal] : findPath(s.node, goal);
    if (!path.length || (path[0] !== s.node && path.length < 2)) continue;
    const v = s.vehicles.find((q) => q.modelKey === model && q.parked && !q.driver && !q.dead && !q.removed && Math.hypot(q.pos.x - q.home[0], q.pos.z - q.home[1]) < 3);
    return { s, path, v };
  }
  return null;
}
function dispatch(inc) {
  const kind = inc.type === 'wreck' ? (burning(inc.v) && !inc.fireDone ? 'fire' : 'tow') : 'ambulance';
  if (units.filter((u) => u.kind === kind && !u.done).length >= MAX[kind]) return;
  const fs = fromStation(inc, kind);
  if (kind === 'fire' && !fs) { if (G.time - inc.t > 40) inc.fireDone = true; return; }   // no fire station in reach: the tow comes once it burns out
  const st = fs || startNode(inc);
  if (!st) return;
  let v;
  if (fs && fs.v) { v = fs.v; v.parked = false; v.vx = v.vz = 0; }
  else if (fs) { v = new Vehicle(fs.s.apron[0], fs.s.apron[1], fs.s.a, { model: kind === 'fire' ? 'firetruck' : kind }); v.pos.y = groundY(fs.s.apron[0], fs.s.apron[1], fs.s.y + 3); if (kind === 'fire' && G.addLadder) G.addLadder(v); }
  else {
    const n0 = nodes[st.path[0]], n1 = nodes[st.path[1]];
    v = new Vehicle(n0.x, n0.z, Math.atan2(n1.x - n0.x, n1.z - n0.z), { model: kind });
    v.pos.y = groundY(n0.x, n0.z, 10);
  }
  v.police = false;
  v.keep = true; v.noFreeze = true;
  if (kind === 'tow') addBoom(v);
  const n0 = v.pos;
  const crew = [0, 1].slice(0, kind === 'tow' ? 1 : 2).map((s) => {
    const p = new Person('ped', n0.x, n0.z, { look: CREW_LOOK[kind] });
    p.crew = true; p.noFreeze = true; p.name = (kind === 'tow' ? 'Tow driver ' : kind === 'fire' ? 'Firefighter ' : 'Paramedic ') + (p.name || '').split(' ')[0];
    p.enterVehicle(v, s); return p;
  });
  const pts = lanePts(st.path, [inc.x, inc.z]);
  if (fs) pts.unshift(fs.s.apron, toWorld(fs.s.apron[0], fs.s.apron[1], fs.s.a, 0, 8));
  const u = { kind, v, crew, inc, phase: 'drive', pts, wi: 0, t: 0, wreck: inc.v || null, station: fs ? fs.s : null };
  v.unit = u; v.aiFn = unitAI; inc.unit = u; units.push(u);
  if (kind === 'ambulance' && inc.p && !inc.p.dead) inc.p.timer = Math.max(inc.p.timer, 400);   // stays out until treated
}

// drive along u.pts; returns distance left to the last point
function drive(u, dt, top, stopAt) {
  const v = u.v, I = v.input;
  let [tx, tz] = u.pts[Math.min(u.wi, u.pts.length - 1)];
  let d = Math.hypot(tx - v.pos.x, tz - v.pos.z);
  while (u.wi < u.pts.length - 1 && d < 7) { u.wi++; [tx, tz] = u.pts[u.wi]; d = Math.hypot(tx - v.pos.x, tz - v.pos.z); }
  const last = u.wi >= u.pts.length - 1;
  if (v.stuck(dt, I.throttle > 0)) return d;
  I.handbrake = 0;
  I.steer = v.steerTo(tx, tz);
  let target = top;
  if (Math.abs(I.steer) > 0.55) target = Math.min(target, 8);
  if (last) target = Math.min(target, Math.max(0, (d - stopAt) * 0.8));
  const obs = v.obstacleAhead(6 + v.speed() * 0.9, u.inc && u.inc.v);
  if (obs) {
    if (obs.ai === 'traffic') obs.yieldT = 3;            // you hear the siren: pull over
    if (obs.kind) target = Math.min(target, 2);
    I.steer = clamp(I.steer - 0.6, -1, 1);                 // pass on the left
    target = Math.min(target, 9);
  }
  v.speedControl(target);
  return last ? d : 999;
}
function lights(v, on) {
  v.sirenOn = on;
  const ph = Math.floor(G.time * 6) % 2;
  if (v.model.red) v.model.red.emissiveIntensity = on ? (ph ? 14 : 0.3) : 0.6;
  if (v.model.blue) v.model.blue.emissiveIntensity = on ? (ph ? 0.3 : 14) : 0.6;
  if (on && Math.random() < 0.02 && camD(v.pos.x, v.pos.z) < 120) SFX.tone(ph ? 960 : 720, 0.35, 0.08, 'sine');
}
// crew on foot walk inside their own update (so their legs animate); the unit AI just sets where to
const crewTask = (p, dt) => { if (p.goal && Math.hypot(p.goal[0] - p.pos.x, p.goal[1] - p.pos.z) > 0.9) p.goTo(p.goal[0], p.goal[1], 2.6, dt, 8); };
function crewWalk(p, x, z) { p.goal = [x, z]; p.task = crewTask; return Math.hypot(x - p.pos.x, z - p.pos.z) <= 1.0; }
function backToCab(u, dt) {
  let all = true;
  u.crew.forEach((p, s) => {
    if (p.dead || p.vehicle) return;
    const [x, z] = toWorld(u.v.pos.x, u.v.pos.z, u.v.heading, s === 0 ? 1.6 : -1.6, 0.4);
    if (crewWalk(p, x, z)) { p.task = null; p.goal = null; p.pose = null; p.enterVehicle(u.v, s); } else all = false;
  });
  return all;
}
// a station's own unit drives home and parks on the apron again; the crew go back inside
function goHome(u) {
  const v = u.v, s = u.station;
  if (!s || !v.home || v.dead) return false;
  routeTo(u, s.apron[0], s.apron[1]); u.pts.push([v.home[0], v.home[1]]); u.phase = 'home'; u.t = 0;
  return true;
}
function parkHome(u) {
  const v = u.v;
  v.pos.set(v.home[0], groundY(v.home[0], v.home[1], v.pos.y + 3), v.home[1]); v.heading = v.homeH; v.vx = v.vz = v.vy = 0; v.omega = 0;
  for (const p of u.crew) { if (p.vehicle) p.exitVehicle(); p.remove(); }
  u.crew.length = 0;
  lights(v, false); u.done = true; v.aiFn = null; v.unit = null; v.noFreeze = false; v.parked = true; v.ai = null; v.route = null; v.input.throttle = 0;
  const i = units.indexOf(u); if (i >= 0) units.splice(i, 1);
}
function finish(u) {
  if (u.phase !== 'home' && goHome(u)) return;
  u.done = true;
  const v = u.v;
  lights(v, false);
  v.aiFn = null; v.unit = null; v.noFreeze = false; v.keep = false;
  if (v.driver && !v.driver.dead) { v.ai = 'traffic'; v.route = null; }
  for (const p of u.crew) p.noFreeze = false;
  const i = units.indexOf(u); if (i >= 0) units.splice(i, 1);
}
function routeTo(u, x, z) {
  const v = u.v;
  const [ax, az] = toWorld(v.pos.x, v.pos.z, v.heading, 0, 10);
  const path = findPath(nearestNode(ax, az), nearestNode(x, z));
  u.pts = lanePts(path, [x, z]); u.wi = 0;
}

function unitAI(v, dt) {
  const u = v.unit;
  if (!u) return;
  u.t += dt;
  const inc = u.inc, far = man(v.pos.x, v.pos.z, ppos()) > 420;
  // crew killed or the van wrecked: the call is dropped
  if (v.dead || u.crew.every((p) => p.dead)) { if (inc) { inc.unit = null; if (inc.p) inc.p.handled = false; } finish(u); return; }
  if (u.phase === 'home') {
    lights(v, false);
    const d = drive(u, dt, 13, 0.5);
    if ((d < 2.5 && v.speed() < 1.5) || far || u.t > 120) parkHome(u);
    return;
  }
  if (u.kind === 'ambulance') ambulanceAI(u, dt, far); else if (u.kind === 'fire') fireAI(u, dt, far); else towAI(u, dt, far);
}

const MED_LINES = ['Sir? Can you hear me?', 'Pulse is weak — let\'s move!', 'Get the stretcher!', 'Stay with me, buddy.', 'Clear the area, please!'];
function ambulanceAI(u, dt, far) {
  const v = u.v, inc = u.inc, p = inc && inc.p;
  switch (u.phase) {
    case 'drive': {
      lights(v, true);
      if (inc.call) {
        // a 911 call from the player's phone: cancelled if they wander off or die before the crew gets there
        if (p.dead || Math.hypot(p.pos.x - inc.x, p.pos.z - inc.z) > 70 || p.vehicle) { clearIncident(inc); u.phase = 'leave'; UI.notify('🚑 Ambulance call cancelled: the crew couldn\'t find you.', 4000); break; }
      } else if (!p || p.removed || (!p.dead && p.state !== 'down')) { clearIncident(inc); u.phase = 'leave'; break; }
      // far from anyone watching: skip the drive
      if (far && u.t > 4) { const [x, z] = toWorld(inc.x, inc.z, 0, 3.5, -8); v.pos.set(x, groundY(x, z, 5), z); v.vx = v.vz = 0; }
      const d = drive(u, dt, 22, 7);
      if (d < 9 && v.speed() < 1.5) {
        u.phase = 'out'; u.t = 0; v.speedControl(0);
        u.crew.forEach((q) => { q.exitVehicle(); q.state = 'idle'; q.task = crewTask; q.goal = null; });
        if (Math.random() < 0.6) u.crew[0].say(pick(MED_LINES));
      } else if (u.t > 90) { const [x, z] = [inc.x + 6, inc.z]; v.pos.set(x, groundY(x, z, 5), z); }   // stuck forever: arrives anyway
      break;
    }
    case 'out': {
      lights(v, true); v.speedControl(0);
      let all = true;
      u.crew.forEach((q, s) => { if (!q.dead && !crewWalk(q, p.pos.x + (s ? -1 : 1), p.pos.z + 0.6)) all = false; else q.face(p.pos.x, p.pos.z, dt); });
      if (all || u.t > 20) { u.phase = 'treat'; u.t = 0; u.crew.forEach((q) => { q.pose = 'sit'; }); }
      break;
    }
    case 'treat': {
      lights(v, true); v.speedControl(0);
      u.crew.forEach((q) => { q.face(p.pos.x, p.pos.z, dt); q.speed = 0; });
      if (u.t > 2.5 && !u.said) { u.said = true; u.crew[u.crew.length - 1].say(pick(MED_LINES)); }
      if (u.t > 9) {
        u.crew.forEach((q) => { q.pose = null; });
        if (inc.call) {
          const bill = 150;
          p.health = Math.max(p.health, p.maxHealth || 100);
          G.phoneLastReason = 'Verano EMS call-out'; G.money -= bill;
          u.crew[0].say(pick(['All patched up. Take it easy.', 'You\'re good to go. Drink some water.', 'Vitals look fine. Stay out of trouble.']));
          UI.notify(`🚑 The paramedics patched you up. EMS bill: <b>$${bill}</b>.`, 4500);
          u.patient = null;
        } else if (!p.dead && Math.random() < 0.45) {
          // comes round on the spot
          p.unconscious = false; p.state = 'idle'; p.timer = 0; p.handled = false;
          p.say(pick(['Wh-what happened?', 'Ugh... my head.', 'I\'m okay... I think.', 'Thank you. Thank you so much.']));
          setTimeout(() => { if (!p.dead && !p.removed) p.returnToRing(); }, 2500);
          u.patient = null;
        } else {
          // onto the stretcher and into the back
          u.patient = { look: p.look, alive: !p.dead, name: p.name };
          p.remove();
          if (camD(v.pos.x, v.pos.z) < 60) UI.notify(p.dead ? '🚑 The paramedics take the body away.' : `🚑 The paramedics load the patient and head for <b>${(G.nearestStation && G.nearestStation('hospital', v.pos.x, v.pos.z) || { name: 'Verano General' }).name}</b>.`, 3000);
        }
        clearIncident(inc); u.inc = null;
        u.phase = 'board'; u.t = 0;
      }
      break;
    }
    case 'board':
      lights(v, !!(u.patient && u.patient.alive)); v.speedControl(0);
      if (backToCab(u, dt) || u.t > 25) {
        for (const q of u.crew) if (!q.vehicle && !q.dead) q.enterVehicle(v, u.crew.indexOf(q));
        if (u.patient) { const h = hospitalFor(v.pos.x, v.pos.z); u.hosp = h; routeTo(u, h[0], h[1]); u.phase = 'hospital'; u.t = 0; }
        else u.phase = 'leave';
      }
      break;
    case 'hospital': {
      lights(v, u.patient.alive);
      const h = u.hosp || hospitalFor(v.pos.x, v.pos.z);
      const d = drive(u, dt, u.patient.alive ? 22 : 15, 4);
      if ((d < 8 && v.speed() < 2) || far || u.t > 150) {
        if (u.patient.alive) {
          // discharged a while later, walking out of the front door
          const pt = u.patient;
          setTimeout(() => { const q = new Person('ped', h[0], h[1], { look: pt.look }); if (pt.name) q.name = pt.name; q.returnToRing(); }, 60000);
        }
        u.patient = null; u.phase = 'leave';
      }
      break;
    }
    case 'leave': finish(u); break;
  }
}

function towAI(u, dt, far) {
  const v = u.v, inc = u.inc, w = u.wreck, drv = u.crew[0];
  switch (u.phase) {
    case 'drive': {
      lights(v, true);
      if (!w || w.removed) { if (inc) clearIncident(inc); u.phase = 'leave'; break; }
      if (far && u.t > 4) { const [x, z] = toWorld(w.pos.x, w.pos.z, w.heading, 0, 9); v.pos.set(x, groundY(x, z, 5), z); v.heading = w.heading + Math.PI; v.vx = v.vz = 0; }
      // pull up nose to nose, then turn around so the boom faces the wreck
      const d = drive(u, dt, 18, 9);
      if (d < 11 && v.speed() < 1.5) { u.phase = 'hookup'; u.t = 0; drv.exitVehicle(); drv.state = 'idle'; drv.task = crewTask; drv.goal = null; drv.say(pick(['Alright, let\'s get this cleared.', 'Another one...', 'Hold tight, folks, road\'s closed.'])); }
      else if (u.t > 90) { const [x, z] = toWorld(w.pos.x, w.pos.z, w.heading, 0, 9); v.pos.set(x, groundY(x, z, 5), z); }
      break;
    }
    case 'hookup': {
      lights(v, true); v.speedControl(0);
      const [hx, hz] = toWorld(w.pos.x, w.pos.z, w.heading, 1.4, 2.6);
      if (crewWalk(drv, hx, hz) || u.t > 15) {
        drv.face(w.pos.x, w.pos.z, dt); drv.pose = 'photo';
        u.hookT = (u.hookT || 0) + dt;
        if (u.hookT > 5) {
          drv.pose = null;
          // the truck backs up to the wreck: line it up nose-to-tail
          w.towed = v; w.vx = w.vz = w.vy = 0; v.towing = w;
          const [tx, tz] = toWorld(w.pos.x, w.pos.z, w.heading, 0, 7.2);
          v.pos.set(tx, groundY(tx, tz, 5), tz); v.heading = w.heading + Math.PI; v.vx = v.vz = 0;
          u.phase = 'board'; u.t = 0;
          if (camD(v.pos.x, v.pos.z) < 60) SFX.tone(180, 0.6, 0.15, 'square');
        }
      }
      break;
    }
    case 'board':
      lights(v, true); v.speedControl(0);
      if (backToCab(u, dt) || u.t > 20) { if (!drv.vehicle && !drv.dead) drv.enterVehicle(v, 0); routeTo(u, IMPOUND[0], IMPOUND[1]); u.phase = 'tow'; u.t = 0; }
      break;
    case 'tow': {
      lights(v, u.t < 20);
      drive(u, dt, 14, 4);
      if (inc && u.t > 4 && Math.hypot(v.pos.x - inc.x, v.pos.z - inc.z) > 25) { clearIncident(inc); u.inc = null; }   // road reopens
      const atLot = Math.hypot(v.pos.x - IMPOUND[0], v.pos.z - IMPOUND[1]) < 15;
      if (atLot || far || u.t > 240) {
        if (u.inc) { clearIncident(u.inc); u.inc = null; }
        v.towing = null; if (w) { w.towed = null; w.remove(); }
        u.phase = 'leave';
      }
      break;
    }
    case 'leave': finish(u); break;
  }
}

// fire engine: pulls up short of the burning wreck, the crew run out hoses and put it out, then the tow is called
const FIRE_LINES = ['Get a line on it!', 'Stand back, folks!', 'Water on! Water on!', 'Knock it down, knock it down!', 'Watch the fuel tank!'];
function fireAI(u, dt, far) {
  const v = u.v, inc = u.inc, w = u.wreck;
  switch (u.phase) {
    case 'drive': {
      lights(v, true);
      if (!w || w.removed || !burning(w)) { if (inc) { inc.fireDone = true; inc.unit = null; } u.inc = null; u.phase = 'leave'; break; }
      if (far && u.t > 4) { const [x, z] = toWorld(w.pos.x, w.pos.z, w.heading, 0, -14); v.pos.set(x, groundY(x, z, 5), z); v.vx = v.vz = 0; }
      const d = drive(u, dt, 20, 13);
      if (d < 16 && v.speed() < 1.5) {
        u.phase = 'out'; u.t = 0; v.speedControl(0);
        u.crew.forEach((q) => { q.exitVehicle(); q.state = 'idle'; q.task = crewTask; q.goal = null; });
        u.crew[0].say(pick(FIRE_LINES));
      } else if (u.t > 90) { const [x, z] = toWorld(w.pos.x, w.pos.z, w.heading, 0, -14); v.pos.set(x, groundY(x, z, 5), z); }
      break;
    }
    case 'out': {
      lights(v, true); v.speedControl(0);
      let all = true;
      u.crew.forEach((q, s) => {
        const a = Math.atan2(v.pos.x - w.pos.x, v.pos.z - w.pos.z) + (s ? 0.5 : -0.5);
        if (!q.dead && !crewWalk(q, w.pos.x + Math.sin(a) * 6, w.pos.z + Math.cos(a) * 6)) all = false; else q.face(w.pos.x, w.pos.z, dt);
      });
      if (all || u.t > 15) { u.phase = 'spray'; u.t = 0; }
      break;
    }
    case 'spray': {
      lights(v, true); v.speedControl(0);
      for (const q of u.crew) {
        if (q.dead) continue;
        q.face(w.pos.x, w.pos.z, dt); q.speed = 0;
        if (camD(q.pos.x, q.pos.z) < 160) for (let k = 0; k < 3; k++) {
          const dx = w.pos.x - q.pos.x, dz = w.pos.z - q.pos.z, L = Math.hypot(dx, dz) || 1, sp = 9 + Math.random() * 3;
          FX.dust.emit(q.pos.x + dx / L * 0.6, q.pos.y + 1.2, q.pos.z + dz / L * 0.6, dx / L * sp + (Math.random() - 0.5), 2.4 + Math.random(), dz / L * sp + (Math.random() - 0.5), 0.7, 0.78, 0.88, 1, 0.75);
        }
      }
      if (u.t > 3 && Math.random() < dt * 6) FX.smokePuff(w.pos.x, w.pos.y + 1.5, w.pos.z, 0.05, 0.85);
      if (u.t > 2.5 && !u.said) { u.said = true; if (u.crew[1]) u.crew[1].say(pick(FIRE_LINES)); }
      if (u.t > 7) {
        if (!w.dead) { w.dead = true; w.health = 0; }   // never let it blow up under the hoses
        w.burnT = 0;
        if (inc) { inc.fireDone = true; inc.unit = null; inc.t = G.time - 6; }   // the tow is called right away
        u.inc = null; u.phase = 'board'; u.t = 0;
        u.crew[0].say(pick(["Fire's out. Call the tow.", 'All clear!', 'Knocked down. Nice work.']));
        if (camD(v.pos.x, v.pos.z) < 80) UI.notify('🚒 The fire crew put out the burning wreck.', 3000);
      }
      break;
    }
    case 'board':
      lights(v, false); v.speedControl(0);
      if (backToCab(u, dt) || u.t > 25) { for (const q of u.crew) if (!q.vehicle && !q.dead) q.enterVehicle(v, u.crew.indexOf(q)); u.phase = 'leave'; }
      break;
    case 'leave': finish(u); break;
  }
}

// a towed car hangs off the boom: follows the truck with its front wheels lifted
function updateTowed() {
  for (const u of units) {
    const v = u.v, w = v.towing;
    if (!w || w.removed) continue;
    const [x, z] = toWorld(v.pos.x, v.pos.z, v.heading, 0, -6.6);
    w.pos.set(x, groundY(x, z, v.pos.y + 1) + 0.35, z);
    w.heading = v.heading; w.vx = w.vz = w.vy = 0; w.omega = 0;
    w.root.position.copy(w.pos);
    w.root.rotation.set(-0.16, w.heading, 0, 'YXZ');
  }
}

let scanT = 0, dispT = 0;
export function updateServices(dt) {
  scanT -= dt; dispT -= dt;
  if (scanT <= 0) { scanT = 1.5; scan(); }
  if (dispT <= 0) {
    dispT = 2;
    for (const inc of INC) if (!inc.unit && G.time - inc.t > (inc.type === 'wreck' ? 12 : 6)) { dispatch(inc); break; }
  }
  updateTowed();
  // incidents nobody is near any more just wait (frozen like everything else) until the player comes back
}
// a 911 call from the phone: an ambulance comes to the player and treats them where they stand
function callAmbulance() {
  const P0 = P();
  if (P0.dead || P0.vehicle) return 'You need to be on foot for the paramedics to treat you.';
  if (INC.some((i) => i.call && !i.done)) return 'An ambulance is already on its way to you.';
  if (units.filter((u) => u.kind === 'ambulance' && !u.done).length >= MAX.ambulance) return 'All ambulances are busy. Try again in a minute.';
  const e = nearestEdge(P0.pos.x, P0.pos.z);
  if (!e || e.d > 60) return 'No road near you. Get closer to a street.';
  const inc = { type: 'injured', call: true, p: P0, x: P0.pos.x, z: P0.pos.z, a: e.a, b: e.b, d: e.d, block: false, t: G.time };
  INC.push(inc); dispatch(inc);
  if (!inc.unit) { clearIncident(inc); return 'Dispatch couldn\'t route a unit to you. Try again in a moment.'; }
  return null;
}
G.services = { incidents: INC, units, dispatch, callAmbulance, drive, lanePts, nearestEdge, lights };
