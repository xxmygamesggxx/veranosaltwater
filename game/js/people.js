// People: pedestrians, shop clerks, police officers and the player
import * as THREE from 'three';
import { G, rand, randi, pick, clamp, lerp, wrapAngle, turnToward, alert, toWorld, toLocal, headingTo } from './game.js';
import { A, makeCharacter, randomLook } from './assets.js';
import { animateHuman } from './humans.js';
import { collideCircle, losClear, raycastStatic, rayAABB } from './physics.js';
import { groundY, isWater, blocks, ringPoint, nearestRingS, WATER_Y, blockAt, onBlock } from './world.js';
import { FX } from './effects.js';
import { SFX } from './audio.js';
import { UI } from './ui.js';
import { Wanted } from './wanted.js';
import { rayAnimals } from './wildlife.js';

// buy: rounds you get with the gun; refill: rounds and price of "ammo for everything"
// hold / muzzle: where the model sits in the hand and where bullets leave it (model space, metres)
export const WEAPONS = {
  fists: { name: 'Fists', melee: true, rate: 0.45, dmg: 15, icon: '✊' },
  knife: { name: 'Combat Knife', melee: true, rate: 0.42, dmg: 45, knock: 0, hold: 0.02, icon: '🔪' },
  bat: { name: 'Baseball Bat', melee: true, rate: 0.65, dmg: 34, knock: 7, reach: 2.3, hold: 0.0, icon: '🏏' },
  pistol: { name: 'Pistol', dmg: 34, rate: 0.2, clip: 12, spread: 0.008, range: 130, auto: false, buy: 36, refill: [48, 90], hold: 0.02, muzzle: 0.2, icon: '🔫' },
  smg: { name: 'Vector SMG', dmg: 18, rate: 0.065, clip: 32, spread: 0.024, range: 110, auto: true, buy: 96, refill: [128, 220], hold: 0.03, muzzle: 0.36, two: true, icon: '🔫' },
  shotgun: { name: 'Pump Shotgun', dmg: 15, pellets: 8, rate: 0.85, clip: 6, spread: 0.055, range: 45, auto: false, buy: 24, refill: [24, 160], hold: 0.05, muzzle: 0.7, two: true, heavy: true, icon: '💥' },
  rifle: { name: 'Assault Rifle', dmg: 27, rate: 0.095, clip: 30, spread: 0.016, range: 170, auto: true, buy: 90, refill: [120, 260], hold: 0.05, muzzle: 0.66, two: true, heavy: true, icon: '🎯' },
  sniper: { name: 'Sniper Rifle', dmg: 150, rate: 1.25, clip: 5, spread: 0.0008, range: 420, auto: false, buy: 20, refill: [20, 300], hold: 0.05, muzzle: 0.95, two: true, heavy: true, scope: true, icon: '🔭' },
  grenade: { name: 'Grenade', thrown: true, rate: 0.9, buy: 5, refill: [5, 750], hold: 0.0, icon: '💣' },
};
export const WEAPON_ORDER = ['fists', 'knife', 'bat', 'pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'grenade'];
export const GUNS = WEAPON_ORDER.filter((w) => WEAPONS[w].clip || WEAPONS[w].thrown);
export function blankAmmo(src = {}) { const o = {}; for (const w of GUNS) o[w] = src[w] || 0; return o; }

const FIRST = ['Marco', 'Dana', 'Luis', 'Keisha', 'Tom', 'Priya', 'Andre', 'Mei', 'Rosa', 'Jamal', 'Olga', 'Derek', 'Nina', 'Carlos', 'Beth', 'Yusuf', 'Tasha', 'Hank', 'Sofia', 'Rick', 'Lena', 'Omar', 'Gwen', 'Tyrell'];
const LAST = ['Alvarez', 'Brooks', 'Chen', 'Dawson', 'Ellis', 'Fontaine', 'Garza', 'Huang', 'Ivanova', 'Jones', 'Kowalski', 'Lopez', 'Moreno', 'Nguyen', 'Okafor', 'Price', 'Reyes', 'Sato', 'Turner', 'Vance'];

export const LINES = {
  greet: {
    friendly: ["Oh, hi there! Beautiful day, isn't it?", 'Hey! You look lost. Need a hand?', 'Afternoon! What can I do for you?'],
    rude: ['What do you want?', "Make it quick, I'm busy.", 'Do I know you?'],
    nervous: ['Uh... h-hi? Is something wrong?', 'Oh! You scared me.', "Please, I don't want any trouble."],
    tough: ['You got a problem?', "Talk. I'm listening.", 'Careful, friend.'],
    chatty: ['Oh hi! Did you see the traffic on the bridge today? Insane!', 'Hey hey! You look like someone with a story.', 'Finally, someone to talk to!'],
  },
  chat: {
    friendly: ['I come down here every day for coffee. Best part of my morning.', 'My kid just started at the community college. So proud.', 'You should check out the island sometime. Quieter over there.'],
    rude: ["I'm not here to make friends.", 'Weather, sports, whatever. Can I go now?', "You're blocking the sidewalk, you know that?"],
    nervous: ['I-I just moved here. Everyone drives like maniacs.', 'Somebody got mugged right here last week...', 'I keep hearing sirens. Is that normal?'],
    tough: ["I used to box. Don't let the shirt fool you.", "This neighborhood's mine. Been here thirty years.", "People think they can push me around. They can't."],
    chatty: ['So my landlord says the rent goes up AGAIN, and I said—', 'Have you tried Big Bun? The Double Bun meal changed my life.', 'I heard the mayor owns half the parking lots. Just saying.'],
  },
  cops: {
    friendly: ['The precinct is over in Harbor Row. Officers are usually nice enough.', "They patrol a lot more around downtown lately."],
    rude: ["Why, you planning something? Leave me out of it.", 'Ask them yourself.'],
    nervous: ['P-please don\'t tell me something\'s about to happen...', "I don't know anything about the police!"],
    tough: ["Cops? They don't come down here unless they have to.", "Ran from 'em once. Don't recommend it."],
    chatty: ["My cousin's a cop! Well, mall cop. Same thing, right?", 'They chased some guy across the bridge yesterday. Wild.'],
  },
  mugComply: ['Okay, okay! Take it! Just don\'t hurt me!', "Here, it's all I've got!", 'Fine! Take the wallet!'],
  mugRefuse: ['Ha! Try it.', "You picked the wrong person.", 'Not today, punk.'],
  bump: ['Hey, watch it!', 'Excuse you!', 'Seriously?', 'Watch where you\'re going!'],
  flee: ['Help! Somebody help!', 'Run! He\'s crazy!', 'Call the police!', 'Oh my god!'],
  carjacked: ["Hey! That's my car!", 'No no no! My car!', 'Somebody stop him! He took my car!'],
};

let nextId = 1;
const tmpV = new THREE.Vector3();

// Keeps heads inside the cabin: measures, once per car model and seat, how far the seated
// head reaches above the roof and lowers the seat (and, if that is not enough, shrinks the
// rider a little) until it clears by a few centimetres.
const SEAT_FIT = new Map();
const _fitRay = new THREE.Raycaster(), _fitBox = new THREE.Box3(), _fitC = new THREE.Vector3();
// the skiing pose: knees bent by `crouch`, body leaning into the turn, poles out (skis) or side-on stance (snowboard)
function skiPose(q, st, onFoot) {
  const p = q.parts, c = st.crouch || 0.4, lean = st.lean || 0, br = st.brake || 0;
  if (onFoot) { q.root.rotation.set(0, q.heading + (st.board ? Math.PI / 2 : 0), st.board ? 0 : lean * 0.35, 'YXZ'); q.root.position.y -= c * 0.22; }
  else q.root.rotation.set(0, st.board ? Math.PI / 2 : 0, 0);
  if (st.board) {
    p.LegL.rotation.set(-0.3 - c * 0.4, 0, 0.3); p.LegR.rotation.set(0.3 + c * 0.2, 0, -0.3);
    p.ArmL.rotation.set(0, 0, 1.1 + lean * 0.5); p.ArmR.rotation.set(0, 0, -1.1 + lean * 0.5);
    p.Torso.rotation.set(0.15 + c * 0.25, 0, -lean * 0.25);
    return;
  }
  const splay = br * 0.22;   // snowplough: legs apart
  p.LegL.rotation.set(-0.18 - c * 0.28, 0, 0.05 + splay); p.LegR.rotation.set(-0.18 - c * 0.28, 0, -0.05 - splay);
  if (st.air) { p.LegL.rotation.x = p.LegR.rotation.x = -0.9; }
  const tuck = c > 0.8;
  p.ArmL.rotation.set(tuck ? -1.2 : -0.55, 0, tuck ? -0.1 : 0.3); p.ArmR.rotation.set(tuck ? -1.2 : -0.55, 0, tuck ? 0.1 : -0.3);
  p.Torso.rotation.set(0.25 + c * 0.45, 0, -lean * 0.15);
}
function fitSeat(p, v, seat) {
  const key = v.modelKey + ':' + seat + ':' + (v.seatPos ? 'p' : 's');
  let fit = SEAT_FIT.get(key);
  if (!fit) {
    fit = { dy: 0, s: 0.9 };
    const r = v.root, pos = r.position.clone(), q = r.quaternion.clone();
    r.position.set(0, 0, 0); r.quaternion.identity(); r.updateMatrixWorld(true);
    p.root.traverse((o) => { if (o.isSkinnedMesh) o.boundingBox = null; });   // measured in the seated pose
    _fitBox.setFromObject(p.root); _fitBox.getCenter(_fitC);
    const headTop = _fitBox.max.y, base = p.root.position.y;
    const mine = new Set(); p.root.traverse((o) => mine.add(o));
    const meshes = []; r.traverse((o) => { if (o.isMesh && o.visible && !mine.has(o)) meshes.push(o); });
    _fitRay.set(new THREE.Vector3(_fitC.x, headTop + 4, _fitC.z), new THREE.Vector3(0, -1, 0));
    const hit = _fitRay.intersectObjects(meshes, false).find((h) => h.point.y > _fitBox.min.y + 0.5);
    if (hit) {
      const need = headTop - hit.point.y + 0.06;
      if (need > 0) {
        fit.dy = -Math.min(need, 0.16);
        const rest = need + fit.dy, tall = headTop - base;
        if (rest > 0 && tall > 0.5) fit.s = 0.9 * Math.max(0.74, 1 - rest / tall);
      }
    }
    r.position.copy(pos); r.quaternion.copy(q); r.updateMatrixWorld(true);
    SEAT_FIT.set(key, fit);
  }
  p.root.position.y += fit.dy;
  p.root.scale.setScalar(fit.s);
}

export class Person {
  constructor(kind, x, z, opts = {}) {
    this.id = nextId++;
    this.kind = kind;
    this.look = opts.look || randomLook(kind);
    const m = makeCharacter(this.look);
    this.root = m.root; this.parts = m.parts; this.rig = m.rig || null;
    if (m.look) this.look = m.look;
    G.scene.add(this.root);
    this.pos = new THREE.Vector3(x, groundY(x, z), z);
    this.heading = opts.heading || 0;
    this.vy = 0; this.vx = 0; this.vz = 0; this.speed = 0;
    this.health = opts.health || (kind === 'cop' ? 120 : kind === 'player' ? 100 : kind === 'clerk' ? 80 : kind === 'thug' ? 110 : 70);
    this.maxHealth = this.health;
    this.acc = opts.acc || 0.42;           // shooting accuracy (cops, thugs)
    this.variant = opts.variant || null;   // cops: 'guardia' | 'swat'
    this.armor = 0;
    this.state = 'idle'; this.timer = 0; this.phase = Math.random() * 6;
    this.weapon = null; this.weaponMesh = null; this.vehicle = null; this.seat = 0;
    this.personality = pick(['friendly', 'rude', 'nervous', 'tough', 'chatty', 'friendly']);
    this.name = (kind === 'cop' ? 'Officer ' + pick(LAST) : pick(FIRST) + ' ' + pick(LAST));
    this.voice = rand(0.75, 1.35);
    this.cash = randi(8, 140);
    this.fireCd = 0; this.aiming = false; this.dead = false; this.deadT = 0; this.punchT = 0;
    this.alertT = Math.random() * 0.3; this.losT = 0; this.los = false;
    this.swimming = false; this.aimPitch = 0;
    G.people.push(this);
  }
  remove() {
    if (this.vehicle) { const v = this.vehicle; v.seats[this.seat] = null; v.root.remove(this.root); }
    G.scene.remove(this.root);
    const i = G.people.indexOf(this);
    if (i >= 0) G.people.splice(i, 1);
    this.removed = true;
  }
  say(text, voice = true) { UI.bubble(this, text, voice); this.talkUntil = G.time + 1.2 + text.length * 0.05; }

  // -------------------------------------------------------------- equipment
  setWeapon(name) {
    if (this.weaponMesh) { this.weaponMesh.parent.remove(this.weaponMesh); this.weaponMesh = null; }
    this.weapon = name && name !== 'fists' ? name : null;
    if (this.weapon) {
      const w = A[this.weapon].clone(true);
      w.position.set(0, -0.6, WEAPONS[this.weapon].hold ?? 0.02);
      w.rotation.x = Math.PI / 2;
      this.parts.ArmR.add(w);
      this.weaponMesh = w;
    }
  }
  muzzlePos() {
    if (this.weaponMesh) {
      this.weaponMesh.updateWorldMatrix(true, false);
      tmpV.set(0, 0.04, WEAPONS[this.weapon].muzzle ?? 0.2).applyMatrix4(this.weaponMesh.matrixWorld);
      return [tmpV.x, tmpV.y, tmpV.z];
    }
    const [x, z] = toWorld(this.pos.x, this.pos.z, this.heading, -0.2, 0.6);
    return [x, this.pos.y + 1.45, z];
  }

  // -------------------------------------------------------------- vehicles
  enterVehicle(v, seat) {
    if (v.seats[seat]) return false;
    this.vehicle = v; this.seat = seat; v.seats[seat] = this;
    v.root.add(this.root);
    // seat height follows the body style (low coupe, tall SUV)
    const seatY = v.modelKey === 'sports' ? -0.46 : v.modelKey === 'suv' ? -0.02 : -0.24;
    if (v.seatPos) this.root.position.set(...v.seatPos[seat]);
    else if (v.spec && v.spec.seat) this.root.position.set(seat === 0 ? 0.42 : -0.42, v.spec.seat[0], v.spec.seat[1]);
    else this.root.position.set(seat === 0 ? 0.42 : -0.42, seatY, v.modelKey === 'sports' ? -0.3 : -0.15);
    this.root.rotation.set(0, 0, 0);
    this.root.scale.setScalar(0.9);
    if (this.rig) this.animate(0);   // seated before the head is measured against the roof
    if (!v.isAircraft && !v.isBoat && v.modelKey !== 'dirtbike') fitSeat(this, v, seat);
    this.state = 'driving'; this.aiming = false;
    if (this.weaponMesh) this.weaponMesh.visible = false;
    return true;
  }
  exitVehicle() {
    const v = this.vehicle;
    if (!v) return;
    v.seats[this.seat] = null;
    v.root.remove(this.root);
    G.scene.add(this.root);
    this.root.scale.setScalar(1);
    const side = (this.seat === 0 ? 1 : -1) * (v.exitSide || 1.45);
    let [x, z] = toWorld(v.pos.x, v.pos.z, v.heading, side, v.exitFwd || 0.1);
    [x, z] = collideCircle(G.static, x, z, 0.33, v.pos.y, 1.8);
    this.pos.set(x, Math.max(v.pos.y, groundY(x, z, v.pos.y + 1)), z);
    // bailing out of an aircraft high up: open a parachute
    if (v.isAircraft && this.pos.y - groundY(x, z, this.pos.y) > 8) { this.vy = 0; this.vx = 0; this.vz = 0; this.openChute('chute'); }
    this.heading = v.heading;
    this.vehicle = null;
    this.state = 'idle';
    if (this.weaponMesh) this.weaponMesh.visible = true;
    if (v.inWater) { this.pos.y = WATER_Y - 1.35; }
    if (this === G.player) { v.input = { throttle: 0, brake: v.speed() < 6 ? 1 : 0, steer: 0, handbrake: v.speed() < 6 ? 1 : 0 }; }
  }

  // parachute ('chute') or hang glider ('glider'): slow fall, removed on landing (vertical())
  openChute(kind = 'chute') {
    if (this.chuteMesh) this.root.remove(this.chuteMesh);
    let m;
    if (kind === 'glider') {
      const shape = new THREE.Shape(); shape.moveTo(0, 2.4); shape.lineTo(4.6, -1.2); shape.lineTo(-4.6, -1.2); shape.closePath();
      const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2);
      m = new THREE.Group();
      const wing = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf0c419, roughness: 0.7, side: THREE.DoubleSide }));
      wing.position.y = 2.5; wing.rotation.x = -0.12; m.add(wing);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0x222222 }));
      bar.position.set(0, 1.7, 0.3); m.add(bar);
    } else {
      m = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 6, 0, Math.PI * 2, 0, 1.1),
        new THREE.MeshStandardMaterial({ color: 0xd8462b, roughness: 0.8, side: THREE.DoubleSide }));
      m.position.y = 4.2; m.scale.y = 0.6;
    }
    this.chuteMesh = m; this.chute = true; this.chuteKind = kind;
    this.root.add(m);
  }

  // -------------------------------------------------------------- movement
  move(vx, vz, dt) {
    let nx = this.pos.x + vx * dt, nz = this.pos.z + vz * dt;
    if (this.kind !== 'player' && !this.swimOK && isWater(nx, nz, this.pos.y) && !this.swimming) return false;
    [nx, nz] = collideCircle(G.static, nx, nz, 0.33, this.pos.y, 1.8);
    this.pos.x = nx; this.pos.z = nz;
    return true;
  }
  goTo(tx, tz, speed, dt, turnRate = 8) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return 0;
    const sp = Math.min(speed, d / dt);
    this.heading = turnToward(this.heading, headingTo(dx, dz), turnRate * dt);
    this.move(dx / d * sp, dz / d * sp, dt);
    this.speed = sp;
    return d;
  }
  face(x, z, dt, rate = 8) { this.heading = turnToward(this.heading, headingTo(x - this.pos.x, z - this.pos.z), rate * dt); }

  // -------------------------------------------------------------- health
  takeDamage(amount, src, type = 'melee') {
    if (this.dead) return;
    if (this === G.player && G.godMode) return;
    if (this.armor > 0 && type !== 'fall') { const a = Math.min(this.armor, amount * 0.7); this.armor -= a; amount -= a; }
    this.health -= amount;
    if (type === 'bullet' || type === 'melee') FX.bloodBurst(this.pos.x, this.pos.y + 1.2, this.pos.z, type === 'bullet' ? 12 : 5);
    if (this.health <= 0) { this.die(src); return; }
    if (this.robber && G.onRobberHurt) { G.onRobberHurt(this, src); return; } // stopping a robber is not a crime
    if (src === G.player && this !== G.player) {
      if (this.kind === 'cop') Wanted.crime('shootCop');
      else if (this.kind === 'thug') this.provoke();
      else Wanted.crime('assault');
    }
    if (this.kind === 'ped' && !this.vehicle) {
      if (type === 'melee' && src && this.personality === 'tough' && Math.random() < 0.8) this.startFight(src);
      else this.flee(src);
    }
    if (this.kind === 'clerk' && src === G.player) {
      if (this.shop.type === 'gun') this.state = 'hostile'; else { this.state = 'cower'; this.timer = 15; }
    }
    if (this.kind === 'cop' && src && src !== this && src.kind !== 'cop') this.state = this.vehicle ? this.state : 'pursue';
  }
  die(src) {
    if (this.dead) return;
    this.dead = true; this.health = 0; this.deadT = G.time;
    if (this.state !== 'fly') this.state = 'dead';
    this.aiming = false;
    if (this === G.player) { G.onPlayerDown && G.onPlayerDown('wasted'); return; }
    if (!this.vehicle) setTimeout(() => !this.removed && FX.bloodPool(this.pos.x, this.pos.y, this.pos.z), 400);
    if (this.kind === 'thug' && G.onThugDeath) G.onThugDeath(this, src);
    if (this.robber && G.onRobberHurt) G.onRobberHurt(this, src);
    if (src === G.player && !this.robber) {
      Wanted.crime(this.kind === 'cop' ? 'killCop' : this.kind === 'thug' ? 'gunshot' : 'kill');
      if (this.cash > 0 && !this.vehicle) { FX.dropCash(this.pos.x + rand(-0.5, 0.5), this.pos.y, this.pos.z + rand(-0.5, 0.5), this.cash); this.cash = 0; }
    }
    if (this.weaponMesh) this.weaponMesh.visible = false;
    alert('scream', this.pos.x, this.pos.z, 25, src);
  }
  knock(vx, vy, vz) {
    if (this.vehicle) return;
    this.state = 'fly'; this.vx = vx; this.vz = vz; this.vy = vy; this.timer = 0;
    this.koHit = Math.hypot(vx, vz) > 6 || vy > 5;   // a hard hit (car, blast) knocks people out cold
    this.pos.y += 0.1;
  }
  flee(src) {
    if (this.kind !== 'ped' || this.dead || this.vehicle) return;
    this.state = 'flee'; this.timer = rand(7, 12);
    this.fleeFrom = src && src.pos ? src : { pos: { x: src?.x ?? this.pos.x, z: src?.z ?? this.pos.z } };
    if (Math.random() < 0.35) this.say(pick(LINES.flee), false);
    if (G.dialogPed === this) UI.closeDialog();
  }
  startFight(target) {
    if (this.dead || this.vehicle) return;
    this.state = 'fight'; this.target = target; this.timer = 20;
    if (G.dialogPed === this) UI.closeDialog();
  }

  // -------------------------------------------------------------- combat
  punch(power, wd = WEAPONS.fists) {
    this.punchT = 0.3;
    let best = null, bd = wd.reach || 1.9;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    for (const p of G.people) {
      if (p === this || p.dead || p.vehicle) continue;
      const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d < bd && (dx * fx + dz * fz) / (d || 1) > 0.5 && Math.abs(p.pos.y - this.pos.y) < 1) { best = p; bd = d; }
    }
    if (best) {
      SFX.punch(G.camera.position.distanceTo(this.pos));
      best.takeDamage(power, this, 'melee');
      if (this === G.player && best.kind === 'cop' && !best.dead) {
        // a punch breaks the arrest: the cop goes down for a moment, then comes back for another try
        const wasArresting = (G.bustT || 0) > 0.05;
        G.bustT = 0;
        best.knock(fx * 4.5, 3, fz * 4.5);
        best.say(pick(['Ugh! Resisting arrest!', 'You just made it worse!', 'Get back here!']), false);
        if (wasArresting) UI.notify('You <b>broke free</b>! The cop will try again, so run.', 2500);
      } else if (wd.knock && !best.dead) best.knock(fx * wd.knock, 2.5, fz * wd.knock);
      else if (!best.dead && best.state !== 'fight') best.move(fx * 18, fz * 18, 0.03);
      else if (best.dead && best.state !== 'fly') best.knock(fx * 3, 2, fz * 3);
      alert('fight', this.pos.x, this.pos.z, 18, this);
    }
    return best;
  }

  // -------------------------------------------------------------- update
  update(dt) {
    if (this.removed) return;
    if (this.state === 'fly') { this.updateFly(dt); this.animate(dt); return; }
    if (this.dead) { this.animate(dt); return; }
    if (this.vehicle) { this.animate(dt); return; }
    this.fireCd -= dt; this.punchT -= dt;
    this.speed = 0;
    if (this.state === 'down' && this.kind !== 'ped') {
      this.timer -= dt;
      if (this.timer < 0) this.state = this.kind === 'cop' ? 'pursue' : 'idle';
      this.vertical(dt); this.animate(dt);
      return;
    }
    if (this.kind !== 'player') this.checkAlerts(dt);
    if (this.kind === 'player') this.updatePlayer(dt);
    else if (this.kind === 'ped') { if (this.task && !['flee', 'fight', 'down', 'talk', 'surrender', 'cower'].includes(this.state)) this.task(this, dt); else this.updatePed(dt); }
    else if (this.kind === 'cop') { if (this.task && Wanted.stars === 0) this.task(this, dt); else this.updateCop(dt); }
    else if (this.kind === 'clerk') this.updateClerk(dt);
    else if (this.kind === 'thug') this.updateThug(dt);
    this.vertical(dt);
    this.animate(dt);
  }
  vertical(dt) {
    const gy = groundY(this.pos.x, this.pos.z, this.pos.y);
    if (isWater(this.pos.x, this.pos.z, this.pos.y) && this.pos.y < WATER_Y - 0.9) {
      if (!this.swimming) { SFX.splash(G.camera.position.distanceTo(this.pos)); if (this.weaponMesh) this.weaponMesh.visible = false; }
      this.swimming = true; this.pos.y = WATER_Y - 1.35; this.vy = 0;
      return;
    }
    if (this.swimming) { this.swimming = false; if (this.weaponMesh) this.weaponMesh.visible = true; }
    // NPC skiers (Isla Boreal) ride the snow down 40° faces: they stay on it rather than "falling" and landing hard
    if (this.skiing && !this.vehicle && !this.dead && this.pos.y < gy + 4) { this.pos.y = gy; this.vy = 0; return; }
    if (this.chute &&(this.pos.y <= gy + 0.05 || this.swimming || this.dead)) {
      this.chute = false;
      if (this.chuteMesh) this.root.remove(this.chuteMesh);
    }
    if (this.pos.y > gy + 0.01 || this.vy > 0) {
      this.vy -= 18 * dt;
      if (this.chute) this.vy = Math.max(this.vy, this.chuteKind === 'glider' ? (this.gliderDive ? -6 : -1.6) : -4.5);
      if (this.kind === 'player' && G.flyMode) this.vy = 0;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= gy) {
        if (this.vy < -13) this.takeDamage((-this.vy - 13) * 9, null, 'fall');
        this.pos.y = gy; this.vy = 0;
      }
    } else { this.pos.y = gy; this.vy = 0; }
  }
  updateFly(dt) {
    this.timer += dt;
    this.vy -= 18 * dt;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt; this.pos.y += this.vy * dt;
    const [nx, nz] = collideCircle(G.static, this.pos.x, this.pos.z, 0.3, this.pos.y, 1.0);
    if (nx !== this.pos.x || nz !== this.pos.z) { this.vx *= -0.3; this.vz *= -0.3; this.pos.x = nx; this.pos.z = nz; }
    const gy = groundY(this.pos.x, this.pos.z, this.pos.y);
    if (this.pos.y <= gy) {
      this.pos.y = gy;
      if (this.vy < -4) { this.vy *= -0.3; this.vx *= 0.5; this.vz *= 0.5; FX.dustPuff(this.pos.x, gy, this.pos.z); }
      else this.vy = 0;
      this.vx *= 0.85; this.vz *= 0.85;
      if (Math.hypot(this.vx, this.vz) < 0.5 && this.timer > 0.4) {
        if (this.dead) { this.state = 'dead'; FX.bloodPool(this.pos.x, this.pos.y, this.pos.z); }
        else { this.state = 'down'; this.timer = 1.8; if (this.kind === 'ped' && this.koHit) { this.unconscious = true; this.timer = rand(90, 160); } this.koHit = false; }
      }
    }
    if (isWater(this.pos.x, this.pos.z, this.pos.y) && this.pos.y < WATER_Y - 0.9) { this.state = this.dead ? 'dead' : 'down'; this.pos.y = WATER_Y - 1.35; }
  }
  checkAlerts(dt) {
    this.alertT -= dt;
    if (this.alertT > 0) return;
    this.alertT = 0.3;
    for (const a of G.alerts) {
      if (G.time - a.t > 0.6) continue;
      const d = Math.hypot(a.x - this.pos.x, a.z - this.pos.z);
      if (d > a.radius) continue;
      if (this.kind === 'ped') {
        if (['flee', 'fight', 'down'].includes(this.state)) continue;
        if (a.type === 'fight' && a.source && a.source !== this && this.personality === 'tough' && d < 6 && Math.random() < 0.15) this.startFight(a.source);
        else if (a.source !== this) this.flee(a.source || a);
      } else if (this.kind === 'thug') {
        if ((a.type === 'gunshot' || a.type === 'explosion') && a.source === G.player && d < 30) this.provoke();
      } else if (this.kind === 'clerk') {
        if (!this.shop) continue;
        const inside = inRoom(this.shop, a.x, a.z) || d < 10;
        if (a.type === 'gunshot' && inside && a.source === G.player) {
          if (this.shop.type === 'gun') { this.state = 'hostile'; this.timer = 25; }
          else if (this.state !== 'surrender') { this.state = 'cower'; this.timer = 15; }
        }
      }
    }
  }

  // -------------------------------------------------------------- pedestrians
  initWalk(block, s) {
    this.state = 'walk'; this.block = block; this.s = s; this.dir = Math.random() < 0.5 ? 1 : -1;
    this.walkSpeed = rand(1.2, 1.6); this.lastShopCheck = 0;
  }
  updatePed(dt) {
    switch (this.state) {
      case 'walk': {
        const b = this.block;
        const [tx, tz] = ringPoint(b, this.s);
        const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
        if (d < 1.2) this.s += this.dir * this.walkSpeed * dt;
        this.goTo(...ringPoint(b, this.s + this.dir * 1.0), this.walkSpeed, dt, 5);
        // corner: maybe cross the street
        const r = b.ring, w = r.x1 - r.x0, h = r.z1 - r.z0;
        const corners = [0, w, w + h, 2 * w + h];
        const sm = ((this.s % r.len) + r.len) % r.len;
        for (const c of corners) {
          if (Math.abs(sm - c) < 0.08 && G.time - (this.crossT || 0) > 8) {
            this.crossT = G.time;
            if (Math.random() < 0.3) {
              const [px, pz] = ringPoint(b, c - this.dir * 2);
              const [cx, cz] = ringPoint(b, c);
              let vx = cx - px, vz = cz - pz; const l = Math.hypot(vx, vz) || 1; vx /= l; vz /= l;
              const tx2 = cx + vx * 18, tz2 = cz + vz * 18;
              const nb = blockAt(tx2, tz2);
              if (nb && nb !== b && nb.island === b.island) { this.state = 'cross'; this.target = [tx2, tz2]; this.nextBlock = nb; }
            }
          }
        }
        // shops
        if (G.time - this.lastShopCheck > 1) {
          this.lastShopCheck = G.time;
          for (const sh of G.shops) {
            if (sh.block !== b || sh.clerk?.dead) continue;
            if (Math.hypot(sh.door.out[0] - this.pos.x, sh.door.out[1] - this.pos.z) < 2.5 && Math.random() < 0.3) {
              this.state = 'shop'; this.shop = sh;
              this.path = [sh.door.out, sh.door.in, pick(sh.inside)]; this.pathI = 0; this.timer = rand(8, 18);
              break;
            }
          }
        }
        break;
      }
      case 'cross': {
        const d = this.goTo(this.target[0], this.target[1], this.walkSpeed * 1.3, dt, 6);
        if (d < 0.6) { this.block = this.nextBlock; this.s = nearestRingS(this.block, this.pos.x, this.pos.z); this.state = 'walk'; }
        break;
      }
      case 'shop': {
        if (this.pathI < this.path.length) {
          const p = this.path[this.pathI];
          if (this.goTo(p[0], p[1], this.walkSpeed, dt, 6) < 0.5) this.pathI++;
        } else {
          this.timer -= dt;
          if (this.timer < 0) {
            if (!this.leaving) { this.leaving = true; this.path = [this.shop.door.in, this.shop.door.out]; this.pathI = 0; }
            else { this.leaving = false; this.state = 'walk'; this.s = nearestRingS(this.block, this.pos.x, this.pos.z); }
          } else if (this.shop.clerk && Math.random() < dt * 0.3) this.face(this.shop.clerkPos[0], this.shop.clerkPos[1], dt);
        }
        break;
      }
      case 'flee': {
        this.timer -= dt;
        const fp = this.fleeFrom.pos;
        let dx = this.pos.x - fp.x, dz = this.pos.z - fp.z;
        const l = Math.hypot(dx, dz) || 1;
        // when cornered inside a shop, head for the door
        const sh = G.shops.find((s) => inRoom(s, this.pos.x, this.pos.z));
        if (sh) { this.goTo(sh.door.out[0], sh.door.out[1], 5, dt, 10); }
        else {
          const moved = this.move(dx / l * 5, dz / l * 5, dt);
          if (!moved) this.heading += dt * 3;
          this.heading = turnToward(this.heading, headingTo(dx, dz), 8 * dt);
          this.speed = 5;
        }
        if (this.timer < 0) this.returnToRing();
        break;
      }
      case 'surrender': {   // hands up (being robbed): stay put, then go back to the sidewalk
        this.timer -= dt;
        if (this.timer < 0) this.returnToRing();
        break;
      }
      case 'return': {
        const [tx, tz] = ringPoint(this.block, this.s);
        if (this.goTo(tx, tz, this.walkSpeed * 1.2, dt) < 0.8) this.state = 'walk';
        break;
      }
      case 'fight': {
        const t = this.target;
        this.timer -= dt;
        if (!t || t.dead || t.vehicle || this.timer < 0 || Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) > 25) { this.returnToRing(); break; }
        const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
        if (d > 1.3) this.goTo(t.pos.x, t.pos.z, 4.6, dt, 10);
        else {
          this.face(t.pos.x, t.pos.z, dt, 12);
          if (this.fireCd <= 0) { this.fireCd = rand(0.7, 1.1); this.punch(7); }
        }
        break;
      }
      case 'down': {
        this.timer -= dt;
        if (this.timer < 0) { this.unconscious = false; this.handled = false; this.flee(G.player); }
        break;
      }
      case 'talk': {
        const P = G.player;
        this.face(P.pos.x, P.pos.z, dt);
        if (G.dialogPed !== this) this.returnToRing();
        break;
      }
      case 'idle': {
        this.returnToRing();
        break;
      }
    }
  }
  returnToRing() {
    if (!this.block) { const b = blockAt(this.pos.x, this.pos.z); if (b) this.block = b; else { this.state = 'idle'; return; } }
    if (!this.walkSpeed) this.walkSpeed = 1.4;
    if (!this.dir) this.dir = 1;
    this.s = nearestRingS(this.block, this.pos.x, this.pos.z);
    this.state = 'return';
  }

  // -------------------------------------------------------------- clerk
  updateClerk(dt) {
    const P = G.player;
    if (this.state === 'hostile') {
      if (!this.weapon) { this.setWeapon('rifle'); this.say(pick(['Wrong store, pal!', 'You picked the wrong shop!', 'Get out of my store!'])); }
      this.timer -= dt;
      const d = P.pos.distanceTo(this.pos);
      this.face(P.pos.x, P.pos.z, dt, 10);
      this.aiming = true;
      this.losT -= dt;
      if (this.losT <= 0) { this.losT = 0.3; this.los = !P.dead && !P.vehicle && d < 25 && losClear(G.static, this.pos.x, this.pos.y + 1.5, this.pos.z, P.pos.x, P.pos.y + 1.3, P.pos.z); }
      if (this.los && this.fireCd <= 0) { this.fireCd = rand(0.35, 0.7); npcShoot(this, P, 0.5); }
      if (this.timer < 0 && !this.los) { this.state = 'idle'; this.aiming = false; this.setWeapon(null); }
      return;
    }
    if (this.state === 'cower' || this.state === 'surrender') {
      this.timer -= dt;
      if (this.timer < 0) this.state = 'idle';
    }
    if (this.state === 'idle') {
      this.heading = turnToward(this.heading, this.home[2], dt * 4);
      if (Math.hypot(this.home[0] - this.pos.x, this.home[1] - this.pos.z) > 0.3) this.goTo(this.home[0], this.home[1], 1.5, dt);
    }
  }

  // -------------------------------------------------------------- thugs: gang members, base guards, mission enemies
  // team: 'halcones' | 'kings' | 'guards' | 'enemy' | 'crew' (yours: never hostile). aggroR > 0: turns hostile on sight.
  updateThug(dt) {
    const P = G.player;
    const tp = P.vehicle ? P.vehicle.pos : P.pos;
    const dx = tp.x - this.pos.x, dz = tp.z - this.pos.z, d = Math.hypot(dx, dz);
    if (this.team === 'crew') this.hostile = false;
    else if (!this.hostile && !P.dead && (this.aggroR || 0) > d) {
      this.losT -= dt;
      if (this.losT <= 0) { this.losT = 0.5; this.los = losClear(G.static, this.pos.x, this.pos.y + 1.5, this.pos.z, tp.x, tp.y + 1.2, tp.z); }
      if (this.los) this.provoke();
    }
    if (this.hostile && (P.dead || d > 80)) { this.hostile = false; this.aiming = false; }
    if (!this.hostile) {
      this.aiming = false;
      const [hx, hz] = this.home || [this.pos.x, this.pos.z];
      this.timer -= dt;
      if (this.timer <= 0) { this.timer = rand(3, 8); this.wander = [hx + rand(-5, 5), hz + rand(-5, 5)]; }
      if (this.wander) { if (this.goTo(this.wander[0], this.wander[1], 1.2, dt, 5) < 0.5) this.wander = null; }
      else if (d < 8) this.face(tp.x, tp.z, dt, 3);
      return;
    }
    this.losT -= dt;
    if (this.losT <= 0) { this.losT = 0.3; this.los = d < 45 && losClear(G.static, this.pos.x, this.pos.y + 1.5, this.pos.z, tp.x, tp.y + 1.2, tp.z); }
    const wd = this.weapon ? WEAPONS[this.weapon] : WEAPONS.fists;
    if (wd.clip) {
      if (this.los && d < 38) {
        this.aiming = true; this.face(tp.x, tp.z, dt, 10);
        if (d > 12) this.move(dx / d * 1.5, dz / d * 1.5, dt);
        if (this.fireCd <= 0) { this.fireCd = wd.auto ? rand(0.12, 0.3) : rand(0.5, 1.0); npcShoot(this, P, this.acc - d * 0.008); }
      } else { this.aiming = false; this.goTo(tp.x, tp.z, 5, dt, 10); }
    } else {
      this.aiming = false;
      if (d > 1.3) this.goTo(tp.x, tp.z, 5.2, dt, 10);
      else { this.face(tp.x, tp.z, dt, 12); if (this.fireCd <= 0) { this.fireCd = rand(0.6, 1.0); this.punch(wd.melee && wd.dmg ? wd.dmg * 0.4 : 9, wd); } }
    }
  }
  provoke() {
    if (this.hostile || this.team === 'crew' || this.dead) return;
    this.hostile = true; this.timer = 0;
    if (this.barks && Math.random() < 0.6) this.say(pick(this.barks));
    for (const o of G.people) if (o !== this && o.kind === 'thug' && o.team === this.team && !o.dead && !o.hostile && Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < 30) o.hostile = true;
    if (G.onThugProvoked) G.onThugProvoked(this);
  }

  // -------------------------------------------------------------- police on foot
  updateCop(dt) {
    const P = G.player;
    const tp = P.vehicle ? P.vehicle.pos : P.pos;
    const dx = tp.x - this.pos.x, dz = tp.z - this.pos.z, d = Math.hypot(dx, dz);
    const car = this.car && !this.car.removed && !this.car.dead && !this.car.inWater ? this.car : null;
    if (Wanted.stars === 0 || P.dead || (P.vehicle && d > 35 && car)) {
      this.aiming = false;
      if (this.weapon) this.setWeapon(null);
      if (car) {
        const [ex, ez] = toWorld(car.pos.x, car.pos.z, car.heading, car.seats[0] ? -1.4 : 1.4, 0);
        if (this.goTo(ex, ez, 5.5, dt) < 1.6) {
          const seat = car.seats[0] ? 1 : 0;
          if (!car.seats[seat] && this.enterVehicle(car, seat)) {
            if (seat === 0) { car.ai = 'police'; car.deployed = false; car.route = null; }
          }
        }
      } else if (Wanted.stars === 0) {
        if (!this.block) this.block = blockAt(this.pos.x, this.pos.z);
        if (this.block) this.goTo(...ringPoint(this.block, nearestRingS(this.block, this.pos.x, this.pos.z) + 3), 1.4, dt);
        this.leaveT = (this.leaveT || 0) + dt;
      } else {
        this.goTo(tp.x, tp.z, 6, dt);
      }
      return;
    }
    // SWAT always carry rifles; the Guardia on Cayo Ceniza draw earlier and carry SMGs
    const armed = Wanted.stars >= 4 || this.variant === 'swat' || (this.variant === 'guardia' && Wanted.stars >= 2);
    const gun = this.variant === 'swat' ? 'rifle' : this.variant === 'guardia' && Wanted.stars >= 3 ? 'smg' : 'pistol';
    if (armed && this.weapon !== gun) { this.setWeapon(gun); }
    if (!armed && this.weapon) this.setWeapon(null);
    this.losT -= dt;
    if (this.losT <= 0) { this.losT = 0.35; this.los = d < 40 && losClear(G.static, this.pos.x, this.pos.y + 1.5, this.pos.z, tp.x, tp.y + 1.2, tp.z); }
    if (armed) {
      if (d < 26 && this.los) {
        this.aiming = true;
        this.face(tp.x, tp.z, dt, 10);
        if (d > 9) this.move(dx / d * 1.2, dz / d * 1.2, dt);
        if (this.fireCd <= 0) {
          this.fireCd = this.weapon === 'pistol' ? rand(0.55, 1.1) : rand(0.15, 0.4);
          if (!this.warned) { this.warned = true; this.say(pick(this.variant === 'guardia' ? ['¡Alto! ¡Guardia Ceniza!', '¡Suelta el arma!', 'Drop it! Island police!'] : this.variant === 'swat' ? ['SWAT! Get on the ground!', 'Target sighted. Engaging.'] : ['Drop the weapon!', 'Shots fired! Take him down!', 'Freeze! Police!'])); this.fireCd = 0.8; }
          else npcShoot(this, P, this.acc - d * 0.009);
        }
      } else { this.aiming = false; this.goTo(tp.x, tp.z, 5.8, dt, 10); }
    } else {
      this.aiming = false;
      if (d > 1.2) this.goTo(tp.x, tp.z, 6.0, dt, 10);
      else this.face(tp.x, tp.z, dt);
      if (!this.shouted && d < 12) { this.shouted = true; this.say(pick(['Stop! Police!', "You're under arrest!", 'Freeze! Hands where I can see them!'])); }
      if (!P.vehicle && d < 1.5 && !P.swimming) G.bustT = (G.bustT || 0) + dt * 1.6;
      if (P.vehicle && P.vehicle.speed() < 1.5 && d < 3.6 && !P.vehicle.inWater) {
        this.say("Out of the car! Now!");
        P.exitVehicle(); P.stunT = 0.8;
      }
    }
  }

  // -------------------------------------------------------------- player
  updatePlayer(dt) {
    const I = G.input;
    if (this.stunT > 0) { this.stunT -= dt; this.speed = 0; return; }
    if (G.uiOpen) return;
    // weapons: number keys pick a slot directly, Q cycles, Tab opens the weapon wheel (weapons.js)
    for (let n = 1; n <= 9; n++) if (I.pressed('Digit' + n)) this.equip(WEAPON_ORDER[n - 1]);
    if (I.pressed('KeyQ')) {
      const list = WEAPON_ORDER.filter((w) => w === 'fists' || this.owned.has(w));
      this.equip(list[(list.indexOf(this.weapon || 'fists') + 1) % list.length]);
    }
    if (I.pressed('KeyR')) this.reload();
    if (G.wheelOpen) return;
    // hang glider: always flying forward, A/D turn, W dive (faster), S flare (slower)
    if (this.chute && this.chuteKind === 'glider') {
      const st = (I.down('KeyD') ? 1 : 0) - (I.down('KeyA') ? 1 : 0);
      this.heading -= st * 1.0 * dt;
      this.gliderDive = I.down('KeyW');
      const sp = this.gliderDive ? 19 : I.down('KeyS') ? 9 : 14;
      this.move(Math.sin(this.heading) * sp, Math.cos(this.heading) * sp, dt);
      this.speed = sp;
      if (G.time - (G.camMoveT || -9) > 1.2) G.camYaw = turnToward(G.camYaw, this.heading, dt * 2);
      return;
    }
    // admin fly mode (noclip-ish): WASD along the camera, Space up, Z down, Alt fast
    if (G.flyMode) {
      const yaw = G.camYaw, f = (I.down('KeyW') ? 1 : 0) - (I.down('KeyS') ? 1 : 0), r = (I.down('KeyD') ? 1 : 0) - (I.down('KeyA') ? 1 : 0);
      const sp = (I.down('AltLeft') ? 90 : 30) * dt;
      this.pos.x += (Math.sin(yaw) * f - Math.cos(yaw) * r) * sp;
      this.pos.z += (Math.cos(yaw) * f + Math.sin(yaw) * r) * sp;
      this.pos.y += ((I.down('Space') ? 1 : 0) - (I.down('KeyZ') ? 1 : 0)) * sp;
      this.pos.y = Math.max(this.pos.y, groundY(this.pos.x, this.pos.z, this.pos.y));
      this.vy = 0; this.heading = yaw; this.speed = 0;
      return;
    }
    // movement relative to camera
    const mx = (I.down('KeyD') ? 1 : 0) - (I.down('KeyA') ? 1 : 0);
    const mz = (I.down('KeyW') ? 1 : 0) - (I.down('KeyS') ? 1 : 0);
    const yaw = G.camYaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
    let dx = fx * mz + rx * mx, dz = fz * mz + rz * mx;
    const l = Math.hypot(dx, dz);
    this.aiming = !!(I.mouseRight && this.weapon && !WEAPONS[this.weapon].melee && !this.swimming);
    const firing = I.mouseLeft && !this.swimming;
    const sprint = I.down('AltLeft') || I.down('AltRight');
    const sp = this.swimming ? 2.4 : this.aiming ? 2.4 : sprint ? 7.0 : G.shiftLock && mz < 0 ? 3.2 : 4.3;
    if (l > 0) {
      dx /= l; dz /= l;
      this.move(dx * sp, dz * sp, dt);
      this.speed = sp;
      if (!this.aiming && !(firing && this.weapon) && !G.shiftLock) this.heading = turnToward(this.heading, headingTo(dx, dz), 12 * dt);
    }
    if (G.shiftLock || this.aiming || (firing && this.weapon) || (firing && !this.weapon && l === 0)) this.heading = turnToward(this.heading, yaw, 20 * dt);
    this.aimPitch = clamp(-G.camPitch - 0.1, -0.8, 0.8);
    if (I.pressed('Space') && !this.swimming && this.pos.y <= groundY(this.pos.x, this.pos.z, this.pos.y) + 0.02) this.vy = 5.6;
    // attack
    if (firing && this.fireCd <= 0) {
      const wd = WEAPONS[this.weapon || 'fists'];
      if (wd.melee) {
        if (I.mousePressed) { this.fireCd = wd.rate; this.punch(wd.dmg, wd); }
      } else if (wd.thrown) {
        if (I.mousePressed && this.ammo.grenade > 0) {
          this.fireCd = wd.rate; this.ammo.grenade--; this.punchT = 0.3;
          G.throwGrenade && G.throwGrenade(this, this.aiming ? 1.25 : 1);
          if (this.ammo.grenade <= 0) setTimeout(() => this.weapon === 'grenade' && this.equip('fists'), 400);
        }
      } else {
        if (wd.auto || I.mousePressed) {
          if (this.clip[this.weapon] > 0) {
            this.fireCd = wd.rate;
            this.clip[this.weapon]--;
            playerShoot(this, wd);
          } else if (I.mousePressed) { SFX.click(); this.reload(); }
        }
      }
    }
    // robbery: aiming a gun at a clerk
    G.robTarget = null;
    if (this.aiming) {
      const ax = Math.sin(G.camYaw), az = Math.cos(G.camYaw);
      for (const p of G.people) {
        if (p.kind !== 'clerk' || p.dead) continue;
        const ex = p.pos.x - this.pos.x, ez = p.pos.z - this.pos.z;
        const el = Math.hypot(ex, ez);
        if (el > 13 || el < 0.3) continue;
        // within ~17 degrees of where the player is aiming (wider when very close)
        if ((ex * ax + ez * az) / el > (el < 4 ? 0.9 : 0.955)) { G.robTarget = p; break; }
      }
    }
  }
  equip(w) {
    if (!w || (w !== 'fists' && !this.owned.has(w))) return false;
    if (w === 'grenade' && !(this.ammo.grenade > 0)) { UI.notify('Out of grenades.'); return false; }
    if ((this.weapon || 'fists') === w) return true;
    this.setWeapon(w === 'fists' ? null : w);
    if (this.vehicle && this.weaponMesh) this.weaponMesh.visible = false;
    const wd = WEAPONS[w];
    if (wd.clip && !this.clip[w] && this.ammo[w]) this.reload();
    SFX.click();
    return true;
  }
  reload() {
    const w = this.weapon;
    if (!w || !WEAPONS[w].clip) return;
    const need = WEAPONS[w].clip - this.clip[w];
    const take = Math.min(need, this.ammo[w]);
    if (take <= 0) return;
    this.ammo[w] -= take; this.clip[w] += take;
    this.fireCd = 1.1;
    SFX.click();
  }

  // -------------------------------------------------------------- animation
  animate(dt) {
    if (this.rig) { animateHuman(this, dt, WEAPONS); return; }
    const p = this.parts;
    if (!this.vehicle) {
      this.root.position.copy(this.pos);
      const lying = this.dead || this.state === 'down' || this.state === 'fly';
      if (lying) {
        const target = -Math.PI / 2;
        this.lie = (this.lie || 0) + (target - (this.lie || 0)) * Math.min(1, dt * 10);
        if (this.state === 'fly') this.lie = -Math.PI / 2 + Math.sin(this.timer * 8) * 0.6;
        this.root.rotation.set(this.lie, this.heading, 0, 'YXZ');
        this.root.position.y += 0.14;
        p.LegL.rotation.x = 0.1; p.LegR.rotation.x = -0.15; p.ArmL.rotation.set(-0.3, 0, 0.6); p.ArmR.rotation.set(0.2, 0, -0.7);
        p.Torso.rotation.x = 0;
        return;
      }
      this.lie = 0;
      this.root.rotation.set(0, this.heading, 0, 'YXZ');
      if (this.skiing && this.sk && this.sk.mode === 'ski') { skiPose(this, this.skiState, true); return; }
    } else if (this.vehicle.skis && !this.dead) {
      // skiing / snowboarding (Isla Boreal): knees bent, leaning into the turn, poles out
      const v = this.vehicle;
      this.root.position.set(0, 0.04, 0);
      skiPose(this, { lean: v.lean || 0, crouch: v.crouch || 0.4, board: v.board, brake: v.brake || 0, air: v.air }, false);
      return;
    } else if (this.vehicle.standing && !this.dead) {
      // surfing: knees bent, arms out for balance
      const v = this.vehicle, lean = v.carve || 0;
      this.root.rotation.set(0, Math.PI / 2 + (v.trickSpin || 0), lean * 0.4);
      p.LegL.rotation.set(-0.35, 0, 0.25); p.LegR.rotation.set(0.25, 0, -0.25);
      p.ArmL.rotation.set(0, 0, 1.2 + lean * 0.4); p.ArmR.rotation.set(0, 0, -1.2 + lean * 0.4);
      p.Torso.rotation.x = v.riding ? 0.25 : 0.1;
      if (!v.riding && v.paddling) { this.root.rotation.set(1.45, 0, 0); p.ArmL.rotation.set(-2.6 + Math.sin(G.time * 6) * 0.8, 0, 0.2); p.ArmR.rotation.set(-2.6 - Math.sin(G.time * 6) * 0.8, 0, -0.2); p.LegL.rotation.set(0, 0, 0); p.LegR.rotation.set(0, 0, 0); }
      return;
    } else if (this.vehicle.isCoasterCar && !this.dead) {
      // a coaster or flat-ride rider: seated, hands on the bar; on the big moments the braver ones throw their arms up
      const v = this.vehicle, th = v.thrill || 0, brave = ((this.id * 7919) % 100) / 100;
      p.LegL.rotation.set(-1.45, 0, 0.05); p.LegR.rotation.set(-1.45, 0, -0.05);
      const up = this === G.player ? 0 : clamp((th - 0.25 - brave * 0.5) * 3, 0, 1), wave = Math.sin(G.time * 6 + this.id) * 0.15 * up;
      p.ArmL.rotation.set(lerp(-0.9, -2.9, up) + wave, 0, lerp(-0.15, 0.35, up)); p.ArmR.rotation.set(lerp(-0.9, -2.9, up) - wave, 0, lerp(0.15, -0.35, up));
      p.Torso.rotation.x = v.wet ? 0.25 : -0.05 * th;
      return;
    } else {
      p.LegL.rotation.set(-1.45, 0, 0.05); p.LegR.rotation.set(-1.45, 0, -0.05);
      if (this.dead) { p.Torso.rotation.x = 0.4; p.ArmL.rotation.set(-0.2, 0, 0); p.ArmR.rotation.set(-0.2, 0, 0); }
      else if (this.seat === 0) { p.ArmL.rotation.set(-1.15, 0, -0.2); p.ArmR.rotation.set(-1.15, 0, 0.2); p.Torso.rotation.x = 0; }
      else { p.ArmL.rotation.set(-0.5, 0, 0); p.ArmR.rotation.set(-0.5, 0, 0); }
      return;
    }
    const sp = this.speed;
    if (this.swimming) {
      this.phase += dt * 5;
      p.LegL.rotation.x = -0.4 + Math.sin(this.phase) * 0.3; p.LegR.rotation.x = -0.4 - Math.sin(this.phase) * 0.3;
      p.ArmL.rotation.set(-Math.PI * 0.6 + Math.sin(this.phase) * 0.8, 0, 0.3); p.ArmR.rotation.set(-Math.PI * 0.6 - Math.sin(this.phase) * 0.8, 0, -0.3);
      p.Torso.rotation.x = 0.5;
      return;
    }
    this.phase += dt * (sp > 0.1 ? 2.4 + sp * 1.25 : 0);
    const amp = Math.min(sp / 2.2, 1) * (sp > 5 ? 0.9 : sp > 3 ? 0.7 : 0.45);
    const sw = Math.sin(this.phase) * amp;
    const inAir = this.vy !== 0;
    p.LegL.rotation.set(inAir ? -0.5 : sw, 0, 0);
    p.LegR.rotation.set(inAir ? 0.3 : -sw, 0, 0);
    p.ArmL.rotation.set(-sw * 0.8, 0, 0.08);
    p.ArmR.rotation.set(sw * 0.8, 0, -0.08);
    p.Torso.rotation.x = sp > 5 ? 0.18 : sp > 3 ? 0.08 : Math.sin(G.time * 1.5 + this.id) * 0.01;
    if (this.state === 'surrender' || this.state === 'cower') {
      p.ArmL.rotation.set(-Math.PI * 0.92, 0, 0.25); p.ArmR.rotation.set(-Math.PI * 0.92, 0, -0.25);
      if (this.state === 'cower') { p.LegL.rotation.x = -0.9; p.LegR.rotation.x = -0.9; this.root.position.y -= 0.35; p.Torso.rotation.x = 0.4; }
    } else if (this.aiming && this.weapon) {
      p.ArmR.rotation.set(-Math.PI / 2 + this.aimPitch, 0, 0);
      if (WEAPONS[this.weapon].two) p.ArmL.rotation.set(-Math.PI / 2 + this.aimPitch + 0.15, 0, -0.55);
      else p.ArmL.rotation.set(-Math.PI / 2 + this.aimPitch + 0.1, 0, -0.35);
    } else if (this.weapon && this.kind !== 'clerk') {
      p.ArmR.rotation.set(-0.35 + sw * 0.3, 0, -0.1);
    }
    if (this.punchT > 0) {
      const k = Math.sin((0.3 - this.punchT) / 0.3 * Math.PI);
      p.ArmR.rotation.set(-Math.PI / 2 * k - 0.2, 0, 0.15 * k);
    }
    if (this.state === 'talk') { p.ArmL.rotation.set(-0.35 + Math.sin(G.time * 3 + this.id) * 0.25, 0, 0.15); }
    if (this.pose && sp < 0.1) this.applyPose(p);
  }
  applyPose(p) {
    const t = G.time + this.id;
    switch (this.pose) {
      case 'sit': p.LegL.rotation.set(-1.45, 0, 0.05); p.LegR.rotation.set(-1.45, 0, -0.05); p.ArmL.rotation.set(-0.6, 0, 0); p.ArmR.rotation.set(-0.6, 0, 0); p.Torso.rotation.x = 0; this.root.position.y -= 0.42; break;
      case 'lie': this.root.rotation.set(-Math.PI / 2, this.heading, 0, 'YXZ'); this.root.position.y += 0.14; p.ArmL.rotation.set(-2.9, 0, 0.3); p.ArmR.rotation.set(-2.9, 0, -0.3); p.LegL.rotation.x = 0; p.LegR.rotation.x = 0; break;
      case 'photo': p.ArmL.rotation.set(-1.5, 0, -0.45); p.ArmR.rotation.set(-1.5, 0, 0.45); p.Torso.rotation.x = -0.05; break;
      case 'cheer': p.ArmL.rotation.set(-2.9 + Math.sin(t * 7) * 0.3, 0, 0.3); p.ArmR.rotation.set(-2.9 - Math.sin(t * 7) * 0.3, 0, -0.3); this.root.position.y += Math.max(0, Math.sin(t * 7)) * 0.25; break;
      case 'talk': p.ArmL.rotation.set(-0.4 + Math.sin(t * 3) * 0.3, 0, 0.15); p.ArmR.rotation.set(-0.3 - Math.sin(t * 2.3) * 0.25, 0, -0.15); break;
      case 'phone': p.ArmR.rotation.set(-1.15, 0, 0.55); p.ArmL.rotation.set(-0.15, 0, 0.08); p.Torso.rotation.x = 0.05; break;
    }
  }
}

export function inRoom(shop, x, z) {
  const r = shop.room;
  return x > r.minX - 0.2 && x < r.maxX + 0.2 && z > r.minZ - 0.2 && z < r.maxZ + 0.2;
}

// -------------------------------------------------------------- shooting
function rayPerson(p, ox, oy, oz, dx, dy, dz) {
  let best = Infinity, head = false;
  let spheres;
  if (p.vehicle) {
    p.root.getWorldPosition(tmpV);
    spheres = [[tmpV.x, tmpV.y + 1.1, tmpV.z, 0.33, false]];
  } else if (p.dead || p.state === 'down') {
    const [bx, bz] = toWorld(p.pos.x, p.pos.z, p.heading, 0, -0.8);
    spheres = [[bx, p.pos.y + 0.25, bz, 0.45, false]];
  } else {
    const crouch = p.state === 'cower' ? -0.35 : 0;
    spheres = [[p.pos.x, p.pos.y + 1.25 + crouch, p.pos.z, 0.3, false], [p.pos.x, p.pos.y + 1.7 + crouch, p.pos.z, 0.15, true], [p.pos.x, p.pos.y + 0.55, p.pos.z, 0.26, false]];
  }
  for (const [cx, cy, cz, r, h] of spheres) {
    const ex = ox - cx, ey = oy - cy, ez = oz - cz;
    const b = ex * dx + ey * dy + ez * dz;
    const c = ex * ex + ey * ey + ez * ez - r * r;
    const disc = b * b - c;
    if (disc < 0) continue;
    let t = -b - Math.sqrt(disc);
    if (t < 0) t = -b + Math.sqrt(disc);
    if (t > 0 && t < best) { best = t; head = h; }
  }
  return [best, head];
}
function rayCar(v, ox, oy, oz, dx, dy, dz, maxT) {
  const [lx, lz] = toLocal(v.pos.x, v.pos.z, v.heading, ox, oz);
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const ldx = dx * c - dz * s, ldz = dx * s + dz * c;
  const b = v.hitBox;
  if (b) return rayAABB(lx, oy - v.pos.y, lz, ldx, dy, ldz, b[0], b[1], b[2], b[3], b[4], b[5], maxT);
  return rayAABB(lx, oy - v.pos.y, lz, ldx, dy, ldz, -0.95, 0.28, -2.35, 0.95, 1.48, 2.35, maxT);
}

export function shoot(shooter, ox, oy, oz, dx, dy, dz, wd, muzzle, dmgScale = 1) {
  let best = wd.range, kind = null, target = null, head = false;
  const st = raycastStatic(G.static, ox, oy, oz, dx, dy, dz, best);
  if (st.t < best) { best = st.t; kind = 'static'; }
  for (const p of G.people) {
    if (p === shooter || p.removed || (p.dead && p.state !== 'dead')) continue;
    if (shooter.vehicle && p.vehicle === shooter.vehicle) continue;
    const ex = p.pos.x - ox, ez = p.pos.z - oz;
    if (p.vehicle === null && Math.abs(ex * dz - ez * dx) > 1.5) continue;
    const [t, h] = rayPerson(p, ox, oy, oz, dx, dy, dz);
    if (t < best) { best = t; kind = 'person'; target = p; head = h; }
  }
  for (const v of G.vehicles.concat(G.aircraft || [], G.boats || [])) {
    if (shooter.vehicle === v || v.removed) continue;
    const t = rayCar(v, ox, oy, oz, dx, dy, dz, best);
    if (t >= 0 && t < best) {
      // shots through the windows can hit occupants
      best = t; kind = 'car'; target = v;
      for (const p of v.seats) if (p && p !== shooter) {
        const [tp] = rayPerson(p, ox, oy, oz, dx, dy, dz);
        if (tp < t + 1.6 && Math.random() < 0.55) { best = tp; kind = 'person'; target = p; break; }
      }
    }
  }
  const an = rayAnimals(ox, oy, oz, dx, dy, dz, best);
  if (an) { best = an.t; kind = 'animal'; target = an.animal; }
  const hx = ox + dx * best, hy = oy + dy * best, hz = oz + dz * best;
  if (kind === 'animal') target.takeDamage(wd.dmg * dmgScale, shooter);
  FX.tracer(muzzle[0], muzzle[1], muzzle[2], hx, hy, hz);
  if (!wd.silentPellet) FX.muzzle(muzzle[0], muzzle[1], muzzle[2]);
  const camD = G.camera.position.distanceTo(shooter.pos);
  if (!wd.silentPellet) SFX.gunshot(camD, !!wd.heavy);
  if (kind === 'static') { FX.sparks(hx, hy, hz, 5, 3); FX.dustPuff(hx, hy, hz, 4); }
  else if (kind === 'person') target.takeDamage(wd.dmg * dmgScale * (head ? 3 : 1), shooter, 'bullet');
  else if (kind === 'car') target.bulletHit(hx, hy, hz, dx, dz, wd.dmg * dmgScale, shooter);
  if (!wd.silentPellet) {
    alert('gunshot', ox, oz, 70, shooter);
    if (shooter === G.player) Wanted.crime('gunshot');
  }
  return { kind, target, point: [hx, hy, hz] };
}

const camDir = new THREE.Vector3(), tmpD = new THREE.Vector3();
function playerShoot(p, wd) {
  const cam = G.camera;
  cam.getWorldDirection(camDir);
  const spread = wd.spread * (p.aiming ? 1 : 2.5) * (p.speed > 3 ? 2 : 1);
  camDir.x += rand(-spread, spread); camDir.y += rand(-spread, spread); camDir.z += rand(-spread, spread);
  camDir.normalize();
  const c = cam.position;
  const t0 = (p.pos.x - c.x) * camDir.x + (p.pos.y + 1.4 - c.y) * camDir.y + (p.pos.z - c.z) * camDir.z + 0.6;
  const ox = c.x + camDir.x * t0, oy = c.y + camDir.y * t0, oz = c.z + camDir.z * t0;
  const mz = p.muzzlePos();
  shoot(p, ox, oy, oz, camDir.x, camDir.y, camDir.z, wd, mz);
  // shotgun: the rest of the pellets fan out from the same shot
  if (wd.pellets) {
    const quiet = { ...wd, silentPellet: true };
    cam.getWorldDirection(tmpD);
    for (let i = 1; i < wd.pellets; i++) {
      const s = wd.spread * (p.aiming ? 1 : 1.4);
      const dx = tmpD.x + rand(-s, s), dy = tmpD.y + rand(-s, s), dz = tmpD.z + rand(-s, s);
      const l = Math.hypot(dx, dy, dz);
      shoot(p, ox, oy, oz, dx / l, dy / l, dz / l, quiet, mz);
    }
  }
  G.camKick = (G.camKick || 0) + (wd.auto ? 0.012 : wd.heavy ? 0.05 : 0.03);
}

export function npcShoot(p, target, accuracy) {
  const wd = WEAPONS[p.weapon || 'pistol'];
  const m = p.muzzlePos();
  const tp = target.vehicle ? target.vehicle.pos : target.pos;
  const ty = tp.y + (target.vehicle ? 1.0 : 1.25);
  let dx = tp.x - m[0], dy = ty - m[1], dz = tp.z - m[2];
  const l = Math.hypot(dx, dy, dz);
  dx /= l; dy /= l; dz /= l;
  const moving = target.vehicle ? target.vehicle.speed() : target.speed || 0;
  const hitChance = clamp(accuracy - moving * 0.025, 0.06, 0.65);
  if (Math.random() > hitChance) {
    const miss = 0.05 + Math.random() * 0.06;
    dx += rand(-1, 1) * miss; dy += rand(-0.5, 1) * miss; dz += rand(-1, 1) * miss;
  }
  const n = Math.hypot(dx, dy, dz);
  shoot(p, m[0], m[1], m[2], dx / n, dy / n, dz / n, wd, m, p.kind === 'cop' ? 0.45 : 0.5);
}

// -------------------------------------------------------------- spawning / population
export function spawnPed(px, pz, minD = 35, maxD = 120) {
  // prefer blocks near the player, so the far islands get people too
  const near = blocks.filter((b) => b.ring && Math.abs(b.cx - px) + Math.abs(b.cz - pz) < maxD * 1.6 + 60);
  for (let tries = 0; tries < 10; tries++) {
    const b = pick(near.length ? near : blocks);
    const s = Math.random() * b.ring.len;
    const [x, z] = ringPoint(b, s);
    const d = Math.hypot(x - px, z - pz);
    if (d < minD || d > maxD) continue;
    const p = new Person('ped', x, z);
    p.initWalk(b, s);
    return p;
  }
  return null;
}

let popT = 0;
export function managePeople(dt) {
  popT -= dt;
  if (popT > 0) return;
  popT = 0.25;
  const P = G.player;
  const pp = P.vehicle ? P.vehicle.pos : P.pos;
  // Nobody is ever deleted: people far away are frozen (see main.js), bodies stay where they fell.
  // The living population is topped up out of sight so the streets never empty out.
  let walkers = 0, residents = 0;
  const resN = {};
  for (const p of G.people) {
    if (p.resident) { if (!p.dead && !p.removed) { resN[p.resident] = (resN[p.resident] || 0) + 1; residents++; } continue; }
    if (p.kind === 'ped' && !p.dead && !p.removed && !p.vehicle) walkers++;
  }
  if (walkers < PED_POP && G.people.length - residents < 1350) spawnPed(pp.x, pp.z, 70, 5000);
  // the island residents: dead ones are replaced out of sight, one per tick, on the same island
  for (const k in RESIDENTS) if ((resN[k] || 0) < RESIDENTS[k]) { spawnResident(k, pp.x, pp.z); break; }
  // Big-city density: Celeste is huge with wide avenues, so a share of a world-wide population spread
  // over every block leaves it looking empty. While the player is there, keep the streets around them busy.
  if (pp.x < -1800 && pp.z > 30 && pp.z < 870) {
    let local = 0;
    for (const p of G.people) if (p.kind === 'ped' && !p.dead && !p.removed && !p.vehicle && Math.abs(p.pos.x - pp.x) + Math.abs(p.pos.z - pp.z) < 300) local++;
    for (let i = 0; i < 4 && local < CE_LOCAL; i++, local++) {
      if (G.people.length - residents < 1350) { if (!spawnPed(pp.x, pp.z, 60, 230)) break; continue; }
      // at the cap nobody is deleted: an ordinary walker far away (no job, no shop, no crew) moves to Celeste
      const far = G.people.find((p) => p.kind === 'ped' && !p.dead && !p.removed && !p.vehicle && p.state === 'walk'
        && !p.crew && !p.robber && !p.customerOf && !p.shop && !p.task && !p.wanted && !p.resident
        && Math.abs(p.pos.x - pp.x) + Math.abs(p.pos.z - pp.z) > 1200);
      if (!far || !relocatePed(far, pp.x, pp.z, 60, 230)) break;
    }
  }
}
const CE_LOCAL = 190;
function relocatePed(p, px, pz, minD, maxD) {
  const near = blocks.filter((b) => b.ring && Math.abs(b.cx - px) + Math.abs(b.cz - pz) < maxD * 1.6 + 60);
  for (let tries = 0; tries < 10 && near.length; tries++) {
    const b = pick(near), s = Math.random() * b.ring.len;
    const [x, z] = ringPoint(b, s);
    const d = Math.hypot(x - px, z - pz);
    if (d < minD || d > maxD) continue;
    p.pos.set(x, groundY(x, z), z); p.asleep = false; p.vx = p.vz = 0;
    p.initWalk(b, s);
    return true;
  }
  return false;
}
export const PED_POP = 1000;

// Island residents: 1,000 more people on top of the shared population, each tied to an island by quota.
// Gran Solana gets 800 (its big grid felt empty), the rest go to the smaller islands; Celeste gets none.
// Block island tags: 'sol' Gran Solana, false Verano mainland, true Saltwater Island, 'cz' Cayo Ceniza, 'es' Isla Esmeralda.
export const RESIDENTS = { sol: 800, ml: 75, il: 40, es: 55, cz: 30, bo: 60 };
const RES_TAG = { sol: 'sol', ml: false, il: true, es: 'es', cz: 'cz', bo: 'bo' };
const resBlocks = {};
function islandBlocks(k) { return resBlocks[k] || (resBlocks[k] = blocks.filter((b) => b.ring && b.island === RES_TAG[k])); }
export function spawnResident(k, px, pz, minD = 70) {
  const list = islandBlocks(k);
  if (!list.length) return null;
  for (let tries = 0; tries < 10; tries++) {
    const b = pick(list), s = Math.random() * b.ring.len;
    const [x, z] = ringPoint(b, s);
    if (Math.hypot(x - px, z - pz) < minD) continue;
    const p = new Person('ped', x, z);
    p.resident = k;
    p.initWalk(b, s);
    return p;
  }
  return null;
}
// at start: the whole resident population at once, spread over every block of its island
export function initResidents(px, pz) {
  for (const k in RESIDENTS) for (let i = 0; i < RESIDENTS[k]; i++) spawnResident(k, px, pz, 6);
}
