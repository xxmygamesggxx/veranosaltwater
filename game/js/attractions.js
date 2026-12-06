// Parque Maravilla's attractions: one shared API for the coasters (coasters.js) and the flat rides (flatrides.js).
//  - a queue line (serpentine lanes with railings) in front of each ride's entrance; visitors (parklife.js) join it,
//    shuffle forward, board when a seat comes free, ride, and leave by the exit
//  - status: open / closed (outside opening hours) / broken (a breakdown: the ride stops dispatching until a
//    mechanic has fixed it) / maintenance (closed from the admin panel)
//  - estimated wait from the queue length, the seats per cycle and the cycle time
//  - takings: rides are included in the park ticket; each dispatch costs the park its running cost
//  - the player boards from the entrance (E): straight onto the next train, a perk of the park ticket's fast lane
import * as THREE from 'three';
import { G, clamp, rand } from './game.js';
import { UI } from './ui.js';
import { gameClock } from './weather.js';
import { groundY } from './world.js';

export const ATTRS = [];
export const PARK_HOURS = { open: 9, close: 23 };   // game hours
export const parkOpenNow = () => { const h = gameClock().h; return h >= PARK_HOURS.open && h < PARK_HOURS.close; };
const LANE = 10, ROW = 1.25, PER_LANE = 11;

// ================================================================== queues
// slot 0 is at the entrance; the line folds back and forth in lanes going away from the station
export function makeQueue(ride, entry, opts = {}) {
  const q = { list: [], entry, ride, lanes: opts.lanes || 5, dir: null, perp: null };
  q.setDir = (fromX, fromZ) => {
    let dx = entry[0] - fromX, dz = entry[1] - fromZ; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    if (opts.dir) { dx = Math.sin(opts.dir); dz = Math.cos(opts.dir); }
    q.dir = [dx, dz]; q.perp = [-dz, dx];
  };
  q.slot = (i) => {
    if (!q.dir) q.setDir(entry[0] - 1, entry[1]);
    const row = Math.floor(i / PER_LANE), k = i % PER_LANE, o = -LANE / 2 + 0.5 + k * (LANE - 1) / (PER_LANE - 1), side = row % 2 ? -o : o;
    const r = Math.min(row, q.lanes + 6);   // past the railings the line just keeps going straight back
    return [entry[0] + q.dir[0] * (1.2 + r * ROW) + q.perp[0] * side, entry[1] + q.dir[1] * (1.2 + r * ROW) + q.perp[1] * side];
  };
  q.add = (p) => { if (!q.list.includes(p)) q.list.push(p); return q.list.indexOf(p); };
  q.remove = (p) => { const i = q.list.indexOf(p); if (i >= 0) q.list.splice(i, 1); };
  q.indexOf = (p) => q.list.indexOf(p);
  return q;
}
// the railings of the switchback lanes (posts and two rails), built once the queue knows its direction
const railM = new THREE.MeshStandardMaterial({ color: 0x8a96a3, roughness: 0.4, metalness: 0.7 });
function buildRails(q, y) {
  const grp = new THREE.Group(); grp.userData.noBatch = true;
  const posts = [], rails = [];
  for (let r = 0; r <= q.lanes; r++) {
    const off = 1.2 + (r - 0.5) * ROW, cx = q.entry[0] + q.dir[0] * off, cz = q.entry[1] + q.dir[1] * off;
    // each divider leaves a gap at alternating ends so the line can turn
    const gapEnd = r % 2 ? 1 : -1, a = -LANE / 2 - 0.3, b = LANE / 2 + 0.3, s0 = r === 0 || r === q.lanes ? a : gapEnd > 0 ? a : a + 1.4, s1 = r === 0 || r === q.lanes ? b : gapEnd > 0 ? b - 1.4 : b;
    if (r === 0) continue;   // the entrance side stays open
    const x0 = cx + q.perp[0] * s0, z0 = cz + q.perp[1] * s0, x1 = cx + q.perp[0] * s1, z1 = cz + q.perp[1] * s1;
    rails.push([x0, z0, x1, z1]);
    for (let s = s0; s <= s1 + 0.01; s += 2.2) posts.push([cx + q.perp[0] * s, cz + q.perp[1] * s]);
  }
  const pg = new THREE.CylinderGeometry(0.04, 0.04, 1, 6); pg.translate(0, 0.5, 0);
  const pim = new THREE.InstancedMesh(pg, railM, posts.length), m = new THREE.Matrix4(), sc = new THREE.Vector3(), pp = new THREE.Vector3(), qq = new THREE.Quaternion();
  posts.forEach(([x, z], i) => { m.compose(pp.set(x, y, z), qq.identity(), sc.set(1, 1, 1)); pim.setMatrixAt(i, m); });
  grp.add(pim);
  const rg = new THREE.BoxGeometry(1, 0.05, 0.05), rim = new THREE.InstancedMesh(rg, railM, rails.length * 2), upv = new THREE.Vector3(0, 1, 0);
  rails.forEach(([x0, z0, x1, z1], i) => {
    const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
    qq.setFromAxisAngle(upv, a);
    for (const [k, h] of [[0, 0.95], [1, 0.55]]) { m.compose(pp.set((x0 + x1) / 2, y + h, (z0 + z1) / 2), qq, sc.set(L, 1, 1)); rim.setMatrixAt(i * 2 + k, m); }
  });
  grp.add(rim);
  G.scene.add(grp);
}

// ================================================================== attractions
// def: { key, name, kind ('coaster' | 'water' | 'flat'), thrill 0..1, kids, entry [x, z], exit [x, z], capacity (seats
//        per cycle), cycle (s), runCost ($ per dispatch), ride (the coaster / flat ride object), queue, seatList(tr) }
export function registerAttraction(def) {
  const a = Object.assign({
    status: 'open', wait: 0, served: 0, dispatches: 0, cost: 0, breakdowns: 0, brokeAt: 0, fixBy: 0, mechanic: null,
    mtbf: def.mtbf || 1500,   // mean seconds between breakdowns while operating
    runCost: def.runCost || (def.kind === 'coaster' ? 18 : def.kind === 'water' ? 12 : 6),
    playerWaiting: false, boarding: new Set(),
  }, def);
  a.queue = def.queue || makeQueue(def.ride, def.entry);
  // where riders get on: the first boarding point (for the queue's direction and its railings)
  a.setup = (y) => {
    if (a.ready) return; a.ready = true;
    const s = a.stationPoint ? a.stationPoint() : null;
    if (s) a.queue.setDir(s[0], s[1]);
    buildRails(a.queue, y);
    // the player's entrance: board the next train / car
    const k = { x: a.entry[0], z: a.entry[1], r: 3.2, open: () => a.playerBoard(), when: () => !G.player.vehicle };
    Object.defineProperty(k, 'label', { get: () => a.entranceLabel() });
    (G.kiosks || (G.kiosks = [])).push(k);
  };
  a.waitMin = () => Math.ceil((Math.floor(a.queue.list.length / Math.max(1, a.capacity)) + 0.5) * a.cycle / 60);
  a.entranceLabel = () => {
    if (a.status === 'closed') return `${a.name}: closed (opens at ${PARK_HOURS.open}:00)`;
    if (a.status === 'broken') return `${a.name}: temporarily closed (technical stop)`;
    if (a.status === 'maintenance') return `${a.name}: closed for maintenance`;
    if (a.playerWaiting) return `${a.name}: waiting for the next ${a.kind === 'flat' ? 'cycle' : 'train'}…`;
    return `Ride <b>${a.name}</b> (fast lane, queue ${a.waitMin()} min${a.kids ? ', family ride' : ''})`;
  };
  a.playerBoard = () => {
    if (a.status !== 'open') { UI.notify(a.entranceLabel()); return; }
    if (G.park && G.park.needTicket && !G.park.needTicket(a)) return;   // parklife.js: no ticket, no ride
    a.playerWaiting = true;
    UI.notify(`🎟️ <b>${a.name}</b>: fast lane. You board the next ${a.kind === 'flat' ? 'cycle' : a.kind === 'water' ? 'boat' : 'train'}.`, 3000);
  };
  // ---------------------------------------------------------------- the coaster hooks (coasters.js calls these)
  a.riderCount = (tr) => tr.cars.reduce((n, c) => n + c.seats.filter(Boolean).length, 0);
  a.loadText = (co, tr) => (a.boarding.size ? 'boarding' : `departs in ${Math.max(0, Math.ceil(tr.t))} s`);
  a.loadStep = (co, tr, dt) => {
    // the player first (fast lane), then visitors from the head of the queue, one every 0.4 s
    if (a.playerWaiting && a.status === 'open') {
      const seat = a.seatList(tr).find(([ci, k]) => !tr.cars[ci].seats[k]);
      if (seat) {
        a.playerWaiting = false;
        const car = tr.cars[seat[0]], P = G.player;
        fadeIn(() => { if (P.vehicle) P.exitVehicle(); P.enterVehicle(car, seat[1]); P.root.scale.setScalar(0.9); });
        tr.t = Math.max(tr.t, 3);
      }
    }
    tr.boardT = (tr.boardT || 0) - dt;
    if (tr.boardT > 0 || a.status !== 'open') return;
    const p = a.queue.list[0];
    if (!p) return;
    if (p.dead || p.removed) { a.queue.list.shift(); return; }
    const seat = a.seatList(tr).find(([ci, k]) => !tr.cars[ci].seats[k] && ![...a.boarding].some((b) => b.seat[0] === ci && b.seat[1] === k && b.tr === tr));
    if (!seat) return;
    a.queue.list.shift();
    const job = { p, tr, seat, t: 0 };
    a.boarding.add(job); p.attBoard = job; tr.boardT = 0.4;
    if (tr.t < 4) tr.t = 4;
  };
  a.canDispatch = (co, tr) => {
    if (a.status !== 'open') return false;
    if (a.playerWaiting && a.seatList(tr).some(([ci, k]) => !tr.cars[ci].seats[k])) return false;
    for (const j of a.boarding) if (j.tr === tr) return false;
    a.dispatches++; a.cost += a.runCost; if (G.park) G.park.costs = (G.park.costs || 0) + a.runCost;
    return true;
  };
  a.unload = (co, tr) => {
    let n = 0;
    tr.cars.forEach((car) => car.seats.forEach((p, k) => {
      if (!p) return;
      n++;
      const ex = a.exitPoint ? a.exitPoint(car, k) : a.exit || a.entry;
      if (p === G.player) {
        fadeIn(() => { p.exitVehicle(); placePerson(p, ex[0], ex[1]); });
        const L = co.stats && co.stats.lastLap;
        if (L) UI.notify(`🎢 <b>${a.name}</b>: top speed ${Math.round(L.vmax * 3.6)} km/h, ${L.gmax.toFixed(1)} g max${L.air > 0.4 ? `, ${L.air.toFixed(1)} s of airtime` : ''}. ${a.kind === 'water' ? 'You are soaked!' : 'Again?'}`, 5000);
        else UI.notify(`🎡 <b>${a.name}</b>: thanks for riding! ${a.kids ? 'Fun for the whole family.' : 'Again?'}`, 3500);
        G.parkRides = (G.parkRides || 0) + 1;
      } else {
        p.exitVehicle(); placePerson(p, ex[0] + rand(-1, 1), ex[1] + rand(-1, 1));
        if (a.kind === 'water') p.wetT = 40;
        if (p.afterRide) p.afterRide(a); else p.task = null;
      }
    }));
    a.served += n;
  };
  // ---------------------------------------------------------------- per frame: the queue shuffles forward, boarders walk to their seats
  a.update = (dt) => {
    // opening hours
    const open = parkOpenNow();
    if (!open && a.status === 'open') a.status = 'closed';
    else if (open && a.status === 'closed') a.status = 'open';
    // breakdowns while operating (a mechanic from parklife.js fixes it; if none comes, the ride's own crew does)
    if (a.status === 'open' && a.dispatches > 2 && Math.random() < dt / a.mtbf) {
      a.status = 'broken'; a.brokeAt = G.time; a.fixBy = G.time + rand(70, 160); a.breakdowns++;
      if (a.near && a.near(260)) UI.notify(`⚠️ <b>${a.name}</b> has stopped: technical problem. A mechanic is on the way.`, 4000);
      if (G.park && G.park.callMechanic) G.park.callMechanic(a);
    }
    if (a.status === 'broken' && G.time > a.fixBy && !a.mechanic) a.repaired();
    // the queue: everyone walks to their slot
    const Q = a.queue.list;
    for (let i = 0; i < Q.length; i++) {
      const p = Q[i]; if (p.dead) continue;
      const [x, z] = a.queue.slot(i); p.qx = x; p.qz = z;
    }
    // boarding: walk to the seat's door, then sit
    for (const j of [...a.boarding]) {
      const { p, tr, seat } = j; j.t += dt;
      const car = tr.cars[seat[0]];
      if (p.dead || car.seats[seat[1]] || tr.mode !== 'load') { a.boarding.delete(j); p.attBoard = null; if (!p.dead && !p.vehicle) a.queue.list.unshift(p); continue; }
      const bp = a.boardPoint(tr, seat[0], seat[1]);
      const d = Math.hypot(bp[0] - p.pos.x, bp[1] - p.pos.z);
      if (d < 0.7 || j.t > 9) { a.boarding.delete(j); p.attBoard = null; p.task = null; p.enterVehicle(car, seat[1]); }
      else { p.boardTo = bp; }
    }
    a.wait = a.waitMin();
  };
  a.repaired = () => { if (a.status === 'broken') { a.status = parkOpenNow() ? 'open' : 'closed'; a.mechanic = null; if (a.near && a.near(260)) UI.notify(`✅ <b>${a.name}</b> is running again.`, 3000); } };
  // a visitor joins the line (parklife.js). Returns false if they can't (closed / too long)
  a.join = (p) => { if (a.status !== 'open' || a.queue.list.length > 150) return false; a.queue.add(p); return true; };
  a.leave = (p) => { a.queue.remove(p); for (const j of a.boarding) if (j.p === p) a.boarding.delete(j); };
  ATTRS.push(a);
  G.parkAttr = ATTRS;
  return a;
}
// the queue / boarding walk for a visitor (parklife.js sets p.task = attTask while they are in a line)
export function attTask(p, dt) {
  if (p.vehicle) return;
  const tx = p.boardTo && p.attBoard ? p.boardTo[0] : p.qx, tz = p.boardTo && p.attBoard ? p.boardTo[1] : p.qz;
  if (tx === undefined) return;
  const d = p.goTo(tx, tz, p.attBoard ? 1.6 : 1.2, dt);
  if (d < 0.1) p.speed = 0;
}
export function updateAttractions(dt) {
  for (const a of ATTRS) a.update(dt);
}
function placePerson(p, x, z) { p.pos.set(x, groundY(x, z, p.pos.y + 3), z); p.vy = 0; }
function fadeIn(then) {
  const el = document.getElementById('fade');
  // the seat change happens now (game time, so a train can't leave without the player); the fade is only a blink
  then();
  if (!el) return;
  el.style.opacity = 1;
  setTimeout(() => { el.style.opacity = 0; }, 350);
}
