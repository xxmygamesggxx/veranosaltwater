// SALTWATER — open-world crime sandbox. Entry point: rendering, input, camera, game loop.
import { LoadScreen } from './loadscreen.js';
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { G, clamp, pick, randi, wrapAngle, turnToward } from './game.js';
import { loadAssets, A } from './assets.js';
import { buildWorld, spawnPoints, groundY, WATER_Y, clearRoadProps } from './world.js';
import { vehiclePairs, vehiclePeople, manageTraffic, spawnParked, spawnNPCCar } from './vehicle.js';
import { Person, managePeople, spawnPed, initResidents, inRoom, LINES, blankAmmo, GUNS, WEAPONS } from './people.js';
import { initWeapons } from './weapons.js';
import { Wanted } from './wanted.js';
import { UI } from './ui.js';
import { FX } from './effects.js';
import { SFX } from './audio.js';
import { raycastStatic, losClear } from './physics.js';
import { updateCars, loadGame, resetSave } from './cars.js';
import { initAircraft, updateAircraft, enterAircraft, aircraftBlocking } from './aircraft.js';
import { initBoats, updateBoats, enterBoat } from './boats.js';
import { initWildlife, updateWildlife } from './wildlife.js';
import { initParkFauna } from './parkfauna.js';
import { initWeather, updateWeather } from './weather.js';
import { initPhone, updatePhone } from './phone.js';
import { updateRobbers } from './robbers.js';
import { initCeleste, updateCeleste } from './celestelife.js';
import { initStations, updateStations } from './stations.js';
import { initAirliners, updateAirliners } from './airliners.js';
import { initIsland, updateIsland } from './island.js';
import { initMissions, updateMissions } from './missions.js';
import { initPolice, updatePolice } from './police.js';
import { initLife, updateLife } from './life.js';
import { initStreet, updateStreet } from './street.js';
import { initSolana, updateSolana } from './solana.js';
import { updateServices } from './services.js';
import { initSupercars, updateSupercars } from './supercars.js';
import { initTownShops, updateTownShops } from './townshops.js';
import { initNPCBrain } from './npcbrain.js';
import { updateAirportPax } from './airportpax.js';
import { initApps, updateApps } from './apps.js';
import { initEsmeralda, updateEsmeralda } from './esmeraldalife.js';
import { initEsWest, updateEsWest } from './esmeraldawestlife.js';
import { initEsTransit, updateEsTransit, ridePrompt } from './esmeraldatransit.js';
import { initEsWild, updateEsWild } from './esmeraldawild.js';
import { initEsCoast, updateEsCoast } from './esmeraldacoast.js';
import { initEsRoutines, updateEsRoutines } from './esmeraldaroutines.js';
import { initEsVenues, updateEsVenues } from './esmeraldavenueslife.js';
import { initBorealSki, updateBorealSki } from './borealski.js';
import { initBoreal, updateBoreal } from './boreallife.js';
import { initCoasters, updateCoasters } from './coasters.js';
import { initFlatRides, updateFlatRides } from './flatrides.js';
import { initParkLife, updateParkLife } from './parklife.js';
import { initOceanarium, updateOceanarium } from './oceanarium.js';
import { initSubmarines, updateSubmarines } from './submarines.js';
import { initParkApp } from './parkapp.js';
import { updateAttractions } from './attractions.js';
import { initAdmin, initRedeem, updateAdmin } from './admin.js';

window.LINES = LINES;
window.G = G;
window.Wanted = Wanted;

// ------------------------------------------------------------------ renderer / scene
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.78;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 3000);
G.scene = scene; G.camera = camera; G.renderer = renderer;

const sky = new Sky();
sky.scale.setScalar(10000);
scene.add(sky);
const U = sky.material.uniforms;
U.turbidity.value = 5; U.rayleigh.value = 1.4; U.mieCoefficient.value = 0.004; U.mieDirectionalG.value = 0.82;
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 34), THREE.MathUtils.degToRad(140));
U.sunPosition.value.copy(sunDir);
{
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const s2 = new Sky(); s2.scale.setScalar(10000); s2.material = sky.material; envScene.add(s2);
  scene.environment = pm.fromScene(envScene, 0).texture;
  scene.environmentIntensity = 0.5;
}
scene.fog = new THREE.Fog(0xaebfcf, 180, 1100);

const hemi = new THREE.HemisphereLight(0xc4d8ff, 0x5c4e40, 0.35);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 500 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

const shopPL = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xfff0dc, 0, 16, 1.4); scene.add(l); return l; });
const sirenR = new THREE.PointLight(0xff1a1a, 0, 22, 2), sirenB = new THREE.PointLight(0x1a3cff, 0, 22, 2);
scene.add(sirenR, sirenB);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.45, 0.4, 2.2);
composer.addPass(bloom);
composer.addPass(new OutputPass());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

// ------------------------------------------------------------------ input
const keys = new Set(), pressed = new Set();
G.input = {
  down: (k) => keys.has(k), pressed: (k) => pressed.has(k),
  mouseLeft: false, mouseRight: false, mousePressed: false,
};
addEventListener('keydown', (e) => {
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'AltLeft', 'AltRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyP' && started) togglePause();
  // on foot Shift toggles shift lock; in a car it's the nitro button (held)
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat && started && !G.paused && G.player && !G.player.vehicle) toggleShiftLock();
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault(); });

// Shift lock: character always faces the camera direction, camera sits over the right shoulder
G.shiftLock = false;
function toggleShiftLock(on = !G.shiftLock) {
  G.shiftLock = on;
  document.getElementById('shiftlock').style.display = on ? 'block' : 'none';
  UI.notify(on ? '<b>Shift lock ON</b>: you face where the camera looks. A/D strafe.' : '<b>Shift lock OFF</b>', 2500);
  SFX.click();
}
addEventListener('blur', () => { keys.clear(); G.input.mouseLeft = G.input.mouseRight = false; });
canvas.addEventListener('mousedown', (e) => {
  if (!started || G.paused || G.phoneOpen || G.invOpen || G.wheelOpen) return;
  if (document.pointerLockElement !== canvas) lockMouse();
  if (e.button === 0) { G.input.mouseLeft = true; G.input.mousePressed = true; }
  if (e.button === 2) G.input.mouseRight = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) G.input.mouseLeft = false; if (e.button === 2) G.input.mouseRight = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
// Capture the mouse for camera look. Browsers can refuse (embedded views, no recent click,
// right after leaving the lock), and the refusal comes back as a rejected promise: catch it
// and fall back to plain mouse movement over the game instead of logging an error.
let lockUnavailable = false, lockWarned = false;
function lockFailed() {
  lockUnavailable = true;
  if (!lockWarned && started) {
    // embedded views (like an app's preview pane) never allow pointer lock
    lockWarned = true;
    UI.notify('This window won\'t let the game lock the mouse. Click the game again, or open <b>http://localhost:8123</b> in Chrome or Edge to keep the mouse locked in the center.', 9000);
  }
}
function lockMouse() {
  if (!canvas.requestPointerLock) { lockFailed(); return; }
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(lockFailed);
  } catch { lockFailed(); }
}
document.addEventListener('pointerlockerror', lockFailed);
addEventListener('mousemove', (e) => {
  const locked = document.pointerLockElement === canvas;
  if (locked) lockUnavailable = false;
  if (G.wheelOpen) return;   // the weapon wheel uses the mouse instead of the camera
  // without a lock, mouse movement over the game still turns the camera
  if (!locked && !(lockUnavailable && started && !G.paused && !G.uiOpen && e.target === canvas)) return;
  G.camYaw -= e.movementX * 0.0022;
  G.camPitch = clamp(G.camPitch - e.movementY * 0.0022, -1.25, 0.55);
  G.camMoveT = G.time;
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && started && !G.paused && !G.uiOpen) togglePause(true);
});

let started = false;
function togglePause(force) {
  G.paused = force === true ? true : !G.paused;
  document.getElementById('pause').style.display = G.paused ? 'flex' : 'none';
  if (!G.paused) lockMouse();
}
document.getElementById('pause').addEventListener('click', () => { togglePause(false); });

// ------------------------------------------------------------------ boot
const loadFill = document.getElementById('loadfill');
async function boot() {
  await loadAssets((f) => { loadFill.style.width = (f * 70).toFixed(0) + '%'; LoadScreen.progress(f * 0.6, 'Loading models…'); });
  LoadScreen.progress(0.62, 'Building the islands…'); await paint();
  UI.init();
  FX.init(scene);
  buildWorld(scene);
  LoadScreen.progress(0.78, 'Waking up the people…'); await paint();
  loadFill.style.width = '85%';
  G.landmarks = [];
  if (spawnPoints.hospital) G.landmarks.push({ x: spawnPoints.hospital[0], z: spawnPoints.hospital[1], t: 'H', c: '#c0161b' });
  if (spawnPoints.police) G.landmarks.push({ x: spawnPoints.police[0], z: spawnPoints.police[1], t: 'P', c: '#1d3e8a' });
  // player
  const [px, pz, ph] = spawnPoints.player;
  const P = new Person('player', px, pz, { heading: ph });
  P.name = 'You';
  P.owned = new Set(); P.ammo = blankAmmo(); P.clip = blankAmmo(); P.items = {};
  G.player = P;
  G.camYaw = ph;
  // clerks
  for (const s of G.shops) {
    const c = new Person('clerk', s.clerkPos[0], s.clerkPos[1], { heading: s.angle });
    c.shop = s; c.home = [s.clerkPos[0], s.clerkPos[1], s.angle]; c.state = 'idle';
    c.name = pick(['Sal', 'Ruth', 'Ben', 'Imani', 'Victor', 'Gloria', 'Ahmed', 'Kim']) + ' (clerk)';
    s.clerk = c;
  }
  spawnParked();
  initAircraft();
  initBoats();
  initWildlife();
  initParkFauna();
  G.lampTemplate = A.streetlamp;
  initWeather({ scene, sky: U, sun, hemi, renderer, sunDir });
  initPhone({ lockMouse });
  G.toggleShiftLock = toggleShiftLock;
  initWeapons({ lockMouse });
  G.lockMouse = lockMouse;
  // new systems register their save fields before the save is loaded
  initIsland();
  initPolice();
  initLife();
  initStreet();
  initSolana(); initSupercars(); initTownShops(); initNPCBrain(); initApps(); initEsmeralda(); initEsWest(); initEsTransit(); initEsWild(); initEsCoast(); initEsRoutines(); initEsVenues(); initBorealSki(); initBoreal(); initCoasters(); initFlatRides(); initParkLife(); initOceanarium(); initSubmarines(); initParkApp(); initAirliners(); initCeleste(); initStations();
  clearRoadProps(scene);   // nothing decorative left standing in a traffic lane
  initMissions();
  initAdmin();
  initRedeem();
  G.loadedSave = loadGame();
  if (G.loadedSave) document.getElementById('resetsave').style.display = 'inline-block';
  // the whole population exists from the start, spread over the islands (none of it ever despawns)
  for (let i = 0; i < 220; i++) spawnPed(px, pz, 6, 130);
  for (let i = 0; i < 780; i++) spawnPed(px, pz, 130, 5000);
  initResidents(px, pz);   // + 1,000 island residents (800 in Gran Solana, none in Celeste)
  for (let i = 0; i < 18; i++) spawnNPCCar(px, pz, { minD: 25, maxD: 200 });
  for (let i = 0; i < 46; i++) spawnNPCCar(px, pz, { minD: 200, maxD: 5000 });
  loadFill.style.width = '100%';
  document.getElementById('loading').style.display = 'none';
  LoadScreen.progress(0.88, 'Warming up…'); await paint();
  await warmUp();
  document.getElementById('startbtn').style.display = 'block';
  requestAnimationFrame(frame);
  LoadScreen.progress(1, 'Ready'); LoadScreen.hide();
}
const paint = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 250); });   // let the loading screen redraw (rAF is paused in a hidden tab)
// The first frames of play used to stutter: before PLAY the loop only renders, so the first simulated frame flipped
// hundreds of people and cars visible / hidden and compiled their shaders all at once. That work happens here instead,
// behind the loading screen: a moment of simulation, every shader compiled, every texture uploaded, a few frames drawn.
async function warmUp() {
  updateCamera(0.016);
  for (let i = 0; i < 24; i++) { simulate(1 / 60); if (i % 8 === 7) await paint(); }
  updateCamera(0.016);
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { renderer.compile(scene, camera); }
  LoadScreen.progress(0.95, 'Warming up…'); await paint();
  const seen = new Set();
  scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'alphaMap']) { const t = m[k]; if (t && t.isTexture && !seen.has(t)) { seen.add(t); renderer.initTexture(t); } }
  });
  for (let i = 0; i < 3; i++) { composer.render(); await paint(); }
}
// after PLAY the loading screen stays up until a dozen frames in a row come in under 45 ms (6 s at most)
let settle = null;
function settleCheck() {
  if (!settle) return;
  const now = performance.now(), ms = now - settle.last; settle.last = now;
  settle.n = ms < 45 ? settle.n + 1 : 0;
  if (settle.n >= 12 || now - settle.t0 > 6000) { settle = null; LoadScreen.hide(); }
}
document.getElementById('resetsave').addEventListener('click', () => {
  if (!confirm('Delete your saved money, weapons and cars and start over?')) return;
  G.save = () => {}; // don't re-save on unload
  resetSave(); location.reload();
});
document.getElementById('startbtn').addEventListener('click', () => {
  started = true; G.started = true; G.paused = false;
  LoadScreen.show('Entering the islands…'); LoadScreen.progress(1); settle = { n: 0, t0: performance.now(), last: performance.now() };
  setTimeout(() => { if (settle) { settle = null; LoadScreen.hide(); } }, 6500);
  document.getElementById('start').style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  SFX.init();
  lockMouse();
  if (G.loadedSave) UI.notify(`Welcome back. <b>$${Math.floor(G.money).toLocaleString()}</b> in your pocket${G.myCar ? ', and your car is parked at Veloce Motors (purple dot)' : ''}.`, 7000);
  else UI.notify('Welcome to <b>Verano City</b>. Veloce Motors, the car dealership, is right in front of you.', 6000);
  UI.notify('<b>E</b> enter cars / shop  •  <b>T</b> talk  •  <b>J</b> courier job  •  <b>V</b> on the map = car dealer, <b>W</b> = garage', 9000);
});

// ------------------------------------------------------------------ camera
const camState = { dist: 5 };
const tv = new THREE.Vector3();
function updateCamera(dt) {
  const P = G.player;
  const I = G.input;
  const rot = 1.8 * dt;
  if (I.down('ArrowLeft')) { G.camYaw += rot; G.camMoveT = G.time; }
  if (I.down('ArrowRight')) { G.camYaw -= rot; G.camMoveT = G.time; }
  if (I.down('ArrowUp')) G.camPitch = clamp(G.camPitch + rot * 0.6, -1.25, 0.55);
  if (I.down('ArrowDown')) G.camPitch = clamp(G.camPitch - rot * 0.6, -1.25, 0.55);
  // rides with their own camera (the coasters' on-board view) take over first
  if (G.camOverrides) for (const f of G.camOverrides) if (f(camera, dt)) return;
  camera.up.set(0, 1, 0);
  let tx, ty, tz, dist, shoulder;
  if (P.vehicle) {
    const v = P.vehicle;
    const air = v.isAircraft;
    if (G.time - (G.camMoveT || -9) > 1.4 && v.speed() > 2) {
      const behind = v.fwdSpeed() < -2 ? v.heading + Math.PI : v.heading;
      G.camYaw = turnToward(G.camYaw, behind, dt * 2.6);
      const pt = air ? clamp(-0.18 - v.pitch * 0.6, -0.9, 0.3) : -0.2;
      G.camPitch += (pt - G.camPitch) * Math.min(1, dt * 2);
    }
    tx = v.pos.x; ty = v.pos.y + (air ? (v.modelKey === 'airliner' ? 3.5 : 2.3) : 1.5); tz = v.pos.z;
    dist = air ? (v.modelKey === 'airliner' ? 22 : v.kind === 'plane' ? 13 : 12) + Math.min(v.speed() * 0.05, 4) : 7.2 + Math.min(v.speed() * 0.06, 2.5);
    shoulder = 0;
  } else {
    tx = P.pos.x; ty = P.pos.y + (P.dead || P.state === 'down' ? 0.6 : 1.6); tz = P.pos.z;
    dist = P.aiming ? 2.3 : G.shiftLock ? 4.0 : 4.4;
    shoulder = P.aiming ? 0.6 : G.shiftLock ? 1.0 : 0.4;
  }
  if (G.camKick) { G.camPitch = clamp(G.camPitch + G.camKick, -1.25, 0.55); G.camKick *= 0.5; if (G.camKick < 0.001) G.camKick = 0; }
  const yaw = G.camYaw, pitch = G.camPitch;
  const dx = Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);
  const ox = tx + rx * shoulder, oz = tz + rz * shoulder;
  const r = raycastStatic(G.static, ox, ty, oz, -dx, -dy, -dz, dist + 0.3, groundY(tx, tz, ty - 1) + 0.15);
  const want = Math.max(0.6, Math.min(dist, r.t - 0.3));
  camState.dist += (want - camState.dist) * (want < camState.dist ? 1 : Math.min(1, dt * 4));
  const d = camState.dist;
  camera.position.set(ox - dx * d, ty - dy * d, oz - dz * d);
  if (G.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * G.shake * 0.3;
    camera.position.y += (Math.random() - 0.5) * G.shake * 0.3;
    G.shake = Math.max(0, G.shake - dt * 2);
  }
  camera.position.y = Math.max(camera.position.y, Math.max(WATER_Y + 0.2, groundY(camera.position.x, camera.position.z, camera.position.y) + 0.25));
  tv.set(camera.position.x + dx, camera.position.y + dy, camera.position.z + dz);
  camera.lookAt(tv);
  const fov = P.vehicle ? 65 + Math.min(P.vehicle.speed() * (P.vehicle.isAircraft ? 0.15 : 0.35), 14) : P.aiming ? (P.weapon === 'sniper' ? 18 : 55) : 65;
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 5);
  // high up, a 0.1 m near plane leaves too little depth precision for the flat layers on the ground (road paint,
  // kerbs, terrain): they flicker. Push the near plane out with altitude (never past the thing being followed).
  const alt = camera.position.y - Math.max(WATER_Y, groundY(camera.position.x, camera.position.z, camera.position.y));
  camera.near = clamp(Math.min(alt * 0.02, d * 0.2), 0.1, 3);
  camera.updateProjectionMatrix();
}

// ------------------------------------------------------------------ interactions
function witnesses(x, z, r) { return G.people.some((p) => p !== G.player && !p.dead && Math.hypot(p.pos.x - x, p.pos.z - z) < r); }

function enterCar(v) {
  const P = G.player;
  if (v.speed() > 7) { UI.notify("It's moving too fast!"); return; }
  const d = v.driver;
  if (d && !d.dead) {
    d.exitVehicle();
    d.say(pick(LINES.carjacked));
    if (d.kind === 'cop') { d.state = 'pursue'; d.car = null; Wanted.crime('copCarjack'); }
    else {
      d.knock(Math.sin(v.heading + Math.PI / 2) * 2.5, 2, Math.cos(v.heading + Math.PI / 2) * 2.5);
      d.state = 'fly';
      setTimeout(() => { if (!d.dead && !d.removed) { if (d.personality === 'tough' && Math.random() < 0.6) d.startFight(P); else d.flee(P); } }, 1600);
      Wanted.crime('carjack');
    }
    alert2('carjack', v);
  } else if (d && d.dead) {
    d.exitVehicle(); d.state = 'dead';
  } else if (v.police) {
    Wanted.crime('copCarjack');
  } else if (v.owned) {
    // your own car: no alarm, no crime
  } else if (v.parked && !v.alarmed) {
    v.alarm = 12; v.alarmed = true;
    UI.notify('Car alarm!');
    if (witnesses(v.pos.x, v.pos.z, 28)) Wanted.crime('stealCar');
  }
  const pas = v.seats[1];
  if (pas && !pas.dead) { pas.exitVehicle(); if (pas.kind === 'cop') { pas.state = 'pursue'; pas.car = null; } else pas.flee(P); }
  if (G.dialogPed) UI.closeDialog();
  P.enterVehicle(v, 0);
  v.ai = null; v.parked = false; v.keep = true; v.route = null; v.deployed = false; v.sirenOn = false;
}
function alert2(type, v) { G.alerts.push({ type, x: v.pos.x, z: v.pos.z, radius: 25, source: G.player, t: G.time }); }

function exitCar() {
  const P = G.player, v = P.vehicle;
  const sp = v.speed();
  P.exitVehicle();
  if (v.isAircraft) v.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0, up: 0, down: 0 };
  if (sp > 9 && !(v.isAircraft && P.chute)) {
    P.knock(v.vx * 0.55, 2.5, v.vz * 0.55);
    P.takeDamage(Math.min(40, sp * 1.3), null, 'fall');
    v.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  }
}

function interactions() {
  const P = G.player, I = G.input;
  if (P.dead || G.downT || G.phoneOpen) { UI.prompt(''); return; }
  if (G.uiOpen) {
    UI.prompt('');
    for (let n = 1; n <= 10; n++) if (I.pressed('Digit' + (n % 10))) { if (G.menuShop) UI.shopKey(n); else if (G.dialogPed) UI.dialogKey(n); }
    if (I.pressed('Escape') || I.pressed('KeyE') || I.pressed('Backspace')) { if (G.menuShop) UI.closeMenu(); else if (G.dialogPed) UI.closeDialog(); }
    if (G.dialogPed && (G.dialogPed.dead || G.dialogPed.pos.distanceTo(P.pos) > 5)) UI.closeDialog();
    const ms = G.menuShop;
    if (ms && ms.kiosk) { if (Math.hypot(ms.kiosk[0] - P.pos.x, ms.kiosk[1] - P.pos.z) > 4 || P.vehicle) UI.closeMenu(); }
    else if (ms && ms.type !== 'garage' && !inRoom(ms, P.pos.x, P.pos.z)) UI.closeMenu();
    return;
  }
  if (P.vehicle) {
    const v = P.vehicle;
    if (v.isRide) { ridePrompt(v, I); return; }
    if (v.isAircraft && P.seat === 1 && v.ai === 'flight') {
      const fl = v.flight;
      const atGate = fl.state === 'boarding';
      UI.prompt(atGate ? `<b>E</b> Leave the plane  •  departs in ${Math.ceil(fl.timer)} s` : v.onGround ? '' : '<b>Space</b> skip to the landing  •  <b>E</b> jump out (parachute)');
      if (!atGate && I.pressed('Space') && fl.skip) fl.skip();
      if ((I.pressed('KeyE') || I.pressed('KeyF')) && (atGate || !v.onGround)) exitCar();
      return;
    }
    const sinking = v.inWater ? `<b>E</b> Bail out — the ${v.isAircraft ? 'aircraft' : v.isBoat ? 'boat' : 'car'} is sinking!` : '';
    UI.prompt(sinking || (v.isAircraft && !v.onGround ? '<b>E</b> Bail out (parachute)' : ''));
    if (I.pressed('KeyE') || I.pressed('KeyF')) exitCar();
    if (I.pressed('KeyH')) { SFX.horn(); G.alerts.push({ type: 'horn', x: P.vehicle.pos.x, z: P.vehicle.pos.z, radius: 0, t: G.time }); }
    if (P.vehicle && P.vehicle.inWater && P.vehicle.sinkT > 4) exitCar();
    return;
  }
  const opts = [];
  let eAct = null, best = 3.6;
  for (const v of G.vehicles) {
    if (v.dead || v.inWater || v.removed) continue;
    const d = Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z);
    if (d < best && Math.abs(v.pos.y - P.pos.y) < 1.5) {
      best = d;
      const occupied = v.driver && !v.driver.dead;
      eAct = { label: occupied ? (v.police ? 'Carjack the police car' : 'Carjack') : v.police ? 'Steal police car' : 'Get in', fn: () => enterCar(v) };
    }
  }
  for (const a of G.aircraft || []) {
    if (a.dead || a.inWater || !a.onGround || a.seats[0]) continue;
    const d = Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z);
    const reach = a.modelKey === 'airliner' ? 7 : a.kind === 'plane' ? 4.5 : 4;
    if (d < reach && d < best + 1.5 && Math.abs(a.pos.y - P.pos.y) < 2) {
      best = d;
      const what = a.kind === 'plane' ? 'plane' : 'helicopter';
      const label = a.ai === 'flight' ? (a.flight && a.flight.state === 'boarding' ? 'Board the flight ($150)' : null)
        : a.stolen || a.owned ? `Fly the ${what}` : a.police ? 'Steal the police helicopter' : `Steal the ${what}`;
      if (label) eAct = { label, fn: () => enterAircraft(a) };
    }
  }
  for (const b of G.boats || []) {
    if (b.dead || b.driver) continue;
    const d = Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z);
    if (d < b.radius + 2.8 && d < best + 2.5 && Math.abs(b.pos.y - P.pos.y) < 2.6) {
      best = d;
      eAct = { label: b.owned || b.stolen ? (b.standing ? 'Get on the surfboard' : `Drive the ${b.spec.name}`) : `Steal the ${b.spec.name}`, fn: () => enterBoat(b) };
    }
  }
  for (const k of G.kiosks || []) {
    if (Math.hypot(k.x - P.pos.x, k.z - P.pos.z) < k.r && (!k.when || k.when())) eAct = { label: k.label, fn: k.open };
  }
  for (const s of G.shops) {
    if (!inRoom(s, P.pos.x, P.pos.z)) continue;
    const c = s.clerk;
    const near = (p, r) => Math.hypot(p[0] - P.pos.x, p[1] - P.pos.z) < r;
    if (near(s.counter, 1.7) && c && !c.dead && c.state === 'idle') eAct = { label: s.type === 'gun' ? 'Buy weapons' : s.type === 'cars' ? 'Browse cars' : 'Buy something', fn: () => UI.openShop(s) };
    s.shelves.forEach((sh, i) => {
      if (near(sh, 1.5)) eAct = { label: 'Steal from the shelf', fn: () => shoplift(s, i) };
    });
    s.racks.forEach((rk, i) => {
      if (near(rk, 1.6)) eAct = { label: 'Grab a gun off the rack', fn: () => stealGun(s, i) };
    });
  }
  if (eAct) opts.push(`<b>E</b> ${eAct.label}`);
  let talk = null, bt = 2.8;
  const fx = Math.sin(P.heading), fz = Math.cos(P.heading);
  for (const p of G.people) {
    if (p.kind !== 'ped' || p.dead || p.vehicle || ['flee', 'fight', 'down', 'fly'].includes(p.state)) continue;
    const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d < bt) { bt = d; talk = p; }
  }
  if (talk) opts.push(`<b>T</b> Talk to ${talk.name.split(' ')[0]}`);
  UI.prompt(opts.join('&nbsp;&nbsp;&nbsp;'));
  if (eAct && (I.pressed('KeyE') || I.pressed('KeyF'))) eAct.fn();
  else if (talk && I.pressed('KeyT')) UI.openDialog(talk);
}

function clerkSees(s) {
  const c = s.clerk, P = G.player;
  return c && !c.dead && c.state === 'idle' && losClear(G.static, c.pos.x, c.pos.y + 1.6, c.pos.z, P.pos.x, P.pos.y + 1.2, P.pos.z);
}
function shoplift(s, i) {
  const P = G.player;
  s.stolen = s.stolen || {};
  if (G.time - (s.stolen[i] || -999) < 45) { UI.notify('That shelf is picked clean.'); return; }
  s.stolen[i] = G.time;
  const loot = pick([['a candy bar', 15, 0], ['an energy drink', 25, 0], ['a bottle of liquor', 0, 45], ['some cigarettes', 0, 30], ['a phone charger', 0, 25]]);
  if (loot[1]) P.health = Math.min(100, P.health + loot[1]);
  if (loot[2]) G.money += loot[2];
  UI.notify(`Pocketed ${loot[0]}${loot[1] ? ` (+${loot[1]} HP)` : ` (worth $${loot[2]})`}`);
  SFX.cash();
  if (clerkSees(s)) { s.clerk.say(pick(['Hey! You gonna pay for that?!', 'Thief! I saw that!', "I'm calling the cops!"])); Wanted.crime('shoplift'); }
}
function stealGun(s, i) {
  const P = G.player;
  s.stolen = s.stolen || {};
  if (G.time - (s.stolen['r' + i] || -999) < 120) { UI.notify('Nothing left on this rack.'); return; }
  s.stolen['r' + i] = G.time;
  const w = !P.owned.has('pistol') || Math.random() < 0.5 ? 'pistol' : 'rifle';
  P.owned.add(w); P.ammo[w] += w === 'pistol' ? 24 : 60;
  P.equip(w); P.reload();
  UI.notify(`Grabbed a <b>${w === 'pistol' ? 'pistol' : 'rifle'}</b> off the rack!`);
  if (s.clerk && !s.clerk.dead) { s.clerk.state = 'hostile'; s.clerk.timer = 25; }
  Wanted.crime('theft');
}

function updateRobbery(dt) {
  const P = G.player, c = G.robTarget;
  if (c && c.shop && !c.dead && P.weapon && !P.vehicle) {
    const s = c.shop;
    if (s.type === 'gun') {
      if (c.state !== 'hostile') { c.state = 'hostile'; c.timer = 25; Wanted.crime('robbery'); }
      return;
    }
    if (s.robbedUntil > G.time) {
      if (c.state !== 'surrender') { c.state = 'surrender'; c.say("I already gave you everything!"); }
      c.timer = 3; return;
    }
    if (c.state !== 'surrender') {
      c.state = 'surrender'; G.robProgress = 0;
      c.say(pick(["Whoa whoa! Don't shoot!", 'Okay! Okay! Take the money!', 'Please! I have kids!']));
      Wanted.crime('robbery');
      for (const p of G.people) if (p.kind === 'ped' && inRoom(s, p.pos.x, p.pos.z)) p.flee(P);
    }
    c.timer = 6;
    G.robProgress = (G.robProgress || 0) + dt;
    UI.progress('Robbing the register — keep aiming!', G.robProgress / 4);
    if (G.robProgress >= 4) {
      const cash = randi(250, 900);
      G.money += cash; SFX.cash();
      UI.notify(`Robbery: <b>+$${cash}</b>`);
      c.say('Take it and go!');
      s.robbedUntil = G.time + 240; G.robProgress = 0;
      UI.progress(null, null);
    }
  } else if (G.robProgress > 0) {
    G.robProgress = Math.max(0, G.robProgress - dt * 0.6);
    if (G.robProgress <= 0) UI.progress(null, null); else UI.progress('Robbing the register — keep aiming!', G.robProgress / 4);
  }
}

function pickups() {
  const P = G.player;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const p = G.pickups[i];
    const d = P.vehicle ? Math.hypot(P.vehicle.pos.x - p.x, P.vehicle.pos.z - p.z) : Math.hypot(P.pos.x - p.x, P.pos.z - p.z);
    if (d < (P.vehicle ? 2.5 : 1.3)) {
      G.money += p.amount; SFX.cash(); UI.notify(`Picked up <b>$${p.amount}</b>`);
      scene.remove(p.mesh); G.pickups.splice(i, 1);
    } else if (G.time - p.t > 90) { scene.remove(p.mesh); G.pickups.splice(i, 1); }
  }
}

// ------------------------------------------------------------------ death / arrest
G.onPlayerDown = (type) => {
  if (G.downT) return;
  G.downT = G.time;
  G.downType = type;
  G.timeScale = 0.4;
  if (G.dialogPed) UI.closeDialog();
  if (G.menuShop) UI.closeMenu();
  UI.big(type === 'wasted' ? 'WASTED' : 'BUSTED', type === 'wasted' ? '#d63a2f' : '#4a7bff');
  if (type === 'busted') { G.player.state = 'surrender'; G.player.aiming = false; G.player.stunT = 99; }
};
function respawn() {
  const P = G.player, type = G.downType;
  if (P.vehicle) P.exitVehicle();
  // the nearest hospital (or your home) when wasted, the nearest police station when busted
  const st = G.nearestStation && G.nearestStation(type === 'wasted' ? 'hospital' : 'police', P.pos.x, P.pos.z);
  const stSp = st && (st.existing ? null : [st.door[0] + Math.sin(st.a) * 1.5, st.door[1] + Math.cos(st.a) * 1.5, st.a + Math.PI]);
  const sp = (type === 'wasted' ? G.homeSpawn || stSp || spawnPoints.hospital : stSp || spawnPoints.police) || spawnPoints.player;
  if (st && !(type === 'wasted' && G.homeSpawn)) setTimeout(() => UI.notify(type === 'wasted' ? `🏥 Discharged from <b>${st.name}</b>.` : `👮 Released from <b>${st.name}</b>.`, 3500), 600);
  P.pos.set(sp[0], groundY(sp[0], sp[1]), sp[1]);
  P.heading = sp[2] + Math.PI; G.camYaw = P.heading;
  P.dead = false; P.health = 100; P.state = 'idle'; P.vy = 0; P.lie = 0; P.stunT = 0;
  if (type === 'busted') {
    P.owned = new Set(); P.ammo = blankAmmo(); P.clip = blankAmmo(); P.setWeapon(null); P.armor = 0;
    const fine = Math.min(G.money, 200 + Math.floor(G.money * 0.1));
    G.money -= fine; UI.notify(`Busted. Weapons confiscated, fined <b>$${fine}</b>.`);
  } else {
    const bill = Math.min(G.money, 150);
    G.money -= bill; P.armor = 0; UI.notify(`Hospital bill: <b>$${bill}</b>.`);
  }
  if (P.weaponMesh) P.weaponMesh.visible = true;
  Wanted.clear(false);
  G.downT = 0; G.timeScale = 1; G.bustT = 0;
  UI.hideBig();
}

function bustCheck(dt) {
  if (G.downT) { UI.progress(null, null); if (G.time - G.downT > 2.2) respawn(); return; }
  const P = G.player;
  const copNear = G.people.some((p) => p.kind === 'cop' && !p.dead && !p.vehicle && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 1.6);
  if (!copNear || P.vehicle) G.bustT = Math.max(0, (G.bustT || 0) - dt);
  if ((G.bustT || 0) > 1.6 && Wanted.stars > 0) G.onPlayerDown('busted');
  else if (G.bustT > 0.2) UI.progress('Getting arrested — break free!', G.bustT / 1.6);
  else if (!G.robProgress) UI.progress(null, null);
}

// ------------------------------------------------------------------ misc systems
let lightT = 0;
const shU = new THREE.Vector3(), shV = new THREE.Vector3(), shC = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function updateLights(dt) {
  const P = G.player;
  const pp = P.vehicle ? P.vehicle.pos : P.pos;
  // the shadow map covers the ground around (under) what you follow: up in the sky it stays on the ground and
  // grows in steps with altitude, and its centre snaps to whole shadow texels in the light's own axes, so the
  // shadows neither swim nor sweep across the ground as you fly
  const gy = Math.max(WATER_Y, groundY(pp.x, pp.z, pp.y + 1)), high = pp.y - gy;
  const size = high < 40 ? 75 : high < 120 ? 150 : high < 300 ? 300 : 500;
  if (sun.shadow.camera.right !== size) { Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, far: 600 }); sun.shadow.camera.updateProjectionMatrix(); }
  const cy = high < 40 ? pp.y : gy;
  shU.crossVectors(UP, sunDir).normalize(); shV.crossVectors(sunDir, shU);
  const tex = (2 * size) / 2048;
  shC.set(pp.x, cy, pp.z);
  const su = Math.round(shC.dot(shU) / tex) * tex, sv = Math.round(shC.dot(shV) / tex) * tex, sw = shC.dot(sunDir);
  shC.copy(shU).multiplyScalar(su).addScaledVector(shV, sv).addScaledVector(sunDir, sw);
  sun.target.position.copy(shC);
  sun.position.copy(shC).addScaledVector(sunDir, 250);
  lightT -= dt;
  if (lightT <= 0) {
    lightT = 0.4;
    const sorted = G.shops.concat(G.garages || []).map((s) => [s, Math.hypot(s.light[0] - camera.position.x, s.light[1] - camera.position.z)]).sort((a, b) => a[1] - b[1]);
    shopPL.forEach((l, i) => {
      const e = sorted[i];
      if (e && e[1] < 70) { l.position.set(e[0].light[0], e[0].light[2], e[0].light[1]); l.intensity = 14; } else l.intensity = 0;
    });
    // distant people: hide, and only nearby people cast shadows
    for (const p of G.people) {
      if (p.vehicle) continue;
      const d = Math.abs(p.pos.x - pp.x) + Math.abs(p.pos.z - pp.z);
      p.root.visible = d < 150 && !p.asleep;
      if (p.rig) p.rig.inner.matrixWorldAutoUpdate = p.root.visible;   // no bone matrices for people nobody sees
      const sh = d < 55;
      if (p.shadowOn !== sh) { p.shadowOn = sh; p.root.traverse((o) => { if (o.isMesh) o.castShadow = sh; }); }
    }
  }
  let best = null, bd = 80;
  for (const v of G.vehicles) if (v.police && v.sirenOn && !v.dead) { const d = v.pos.distanceTo(camera.position); if (d < bd) { bd = d; best = v; } }
  if (best) {
    const ph = Math.floor(G.time * 6) % 2;
    sirenR.position.set(best.pos.x, best.pos.y + 2.2, best.pos.z); sirenB.position.copy(sirenR.position);
    sirenR.intensity = ph ? 60 : 0; sirenB.intensity = ph ? 0 : 60;
  } else { sirenR.intensity = 0; sirenB.intensity = 0; }
  G.sirenDist = best ? bd : 999;
  G.water.material.normalMap.offset.x += dt * 0.0025;
  G.water.material.normalMap.offset.y += dt * 0.0015;
  G.water.position.x = Math.round(pp.x / 50) * 50; G.water.position.z = Math.round(pp.z / 50) * 50;
}

function updateAudio() {
  const P = G.player, v = P.vehicle;
  let rpm = 0;
  if (v && v.isAircraft) rpm = v.kind === 'plane' ? 0.3 + v.throttle * 0.9 : v.rotor * 0.55;
  else if (v && v.spec && v.spec.sound) {   // supercars: their own gearing (one long "gear" for the direct-drive Vargstrom)
    const S = v.spec.sound, s = Math.abs(v.fwdSpeed()), gw = v.spec.top * 1.05 / S.gears, gear = Math.min(S.gears - 1, Math.floor(s / gw));
    rpm = S.gears === 1 ? 0.15 + Math.min(1, s / v.spec.top) * 0.95 : 0.25 + Math.min(1, (s - gear * gw) / gw) * 0.75 + gear * 0.03;
  }
  else if (v) { const s = Math.abs(v.fwdSpeed()); const gear = Math.min(5, Math.floor(s / 11)); rpm = 0.2 + ((s - gear * 11) / 11) * 0.8 + gear * 0.05; }
  let alarm = false;
  for (const c of G.vehicles) if (c.alarm > 0 && c.pos.distanceTo(camera.position) < 45) alarm = true;
  SFX.update({
    engine: !!v && !v.dead && !v.inWater && v.health > 0 && !v.standing && !v.quiet, rpm, throttle: v ? v.input.throttle : 0,   // (quiet: skis, lift chairs, cable cars)
    snd: v && v.spec ? v.spec.sound : null,
    siren: G.sirenDist < 120 ? 1 - G.sirenDist / 120 : 0,
    skid: v ? Math.max(0, v.slip - 3) : 0, alarm,
  });
}

// people on foot push apart; only active (unfrozen) people, and only neighbours in the same 2 m grid cells
const SEP = new Map();
function separatePeople() {
  SEP.clear();
  for (const p of G.people) {
    if (p.vehicle || p.dead || p.state === 'fly' || p.frozen) continue;
    const k = (Math.floor(p.pos.x / 2) + 32768) * 65536 + Math.floor(p.pos.z / 2) + 32768;
    const c = SEP.get(k); if (c) c.push(p); else SEP.set(k, [p]);
  }
  for (const [k, cell] of SEP) {
    const cx = Math.floor(k / 65536), cz = k % 65536;   // offset cell coords
    for (let i = 0; i < cell.length; i++) {
      const a = cell[i];
      for (const [ox, oz] of [[0, 0], [1, 0], [0, 1], [1, 1], [1, -1]]) {
        const other = ox || oz ? SEP.get((cx + ox) * 65536 + cz + oz) : cell;
        if (!other) continue;
        for (let j = ox || oz ? 0 : i + 1; j < other.length; j++) {
          const b = other[j];
          sepPair(a, b);
        }
      }
    }
  }
}
function sepPair(a, b) {
  {
    {
      const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
      const d2 = dx * dx + dz * dz;
      if (!(d2 <= 0.42) || d2 < 1e-6 || Math.abs(a.pos.y - b.pos.y) > 1) return;
      const d = Math.sqrt(d2), push = (0.65 - d) * 0.5;
      a.pos.x += dx / d * push; a.pos.z += dz / d * push;
      b.pos.x -= dx / d * push; b.pos.z -= dz / d * push;
      const P = G.player;
      if ((a === P || b === P) && P.speed > 5) {
        const o = a === P ? b : a;
        if (o.kind === 'ped' && G.time - (o.bumpT || 0) > 4) { o.bumpT = G.time; o.say(pick(LINES.bump)); }
      }
    }
  }
}

function driveInput() {
  const P = G.player, v = P.vehicle, I = G.input;
  if (!v || P.seat !== 0) return;
  if (G.uiOpen) { Object.assign(v.input, { up: 0, down: 0, throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0 }); return; }
  v.input.up = I.down('Space') ? 1 : 0;
  v.input.down = I.down('ShiftLeft') || I.down('ShiftRight') ? 1 : 0;
  v.input.throttle = I.down('KeyW') ? 1 : 0;
  v.input.brake = I.down('KeyS') ? 1 : 0;
  v.input.steer = (I.down('KeyD') ? 1 : 0) - (I.down('KeyA') ? 1 : 0);
  v.input.handbrake = I.down('Space') ? 1 : 0;
  v.input.nitro = I.down('ShiftLeft') || I.down('ShiftRight') ? 1 : 0;
}

// ------------------------------------------------------------------ main loop
const clock = new THREE.Clock();
let frameN = 0;
function frame() {
  requestAnimationFrame(frame);
  let dt = Math.min(clock.getDelta(), 1 / 20);
  if (!started || G.paused) { composer.render(); return; }
  simulate(dt);
  composer.render();
  settleCheck();
}
function simulate(dt) {
  dt *= G.timeScale || 1;
  if (!(dt > 1e-5)) return; // a zero timestep would divide by zero in the physics
  G.time += dt; G.dt = dt; frameN++;
  G.alerts = G.alerts.filter((a) => G.time - a.t < 1);
  const P = G.player;
  driveInput();
  const pp = P.vehicle ? P.vehicle.pos : P.pos;
  // Nothing despawns: anything far from the player is frozen in place (and hidden) instead,
  // and picks up where it left off when you come back.
  const chase = Wanted.stars > 0;
  for (const v of G.vehicles) {
    const d = Math.abs(v.pos.x - pp.x) + Math.abs(v.pos.z - pp.z);
    const fz = v !== P.vehicle && !v.noFreeze && d > (chase && v.police ? 700 : 300);
    if (fz !== !!v.frozen) { v.frozen = fz; v.root.visible = !fz; if (fz) { v.vx = v.vz = 0; } }
  }
  for (const p of [...G.people]) {
    if (p !== P) {
      const o = p.vehicle ? p.vehicle.pos : p.pos;
      const d = Math.abs(o.x - pp.x) + Math.abs(o.z - pp.z);
      p.frozen = p.vehicle ? !!p.vehicle.frozen : d > (chase && p.kind === 'cop' ? 700 : 300) && p !== G.dialogPed && !p.noFreeze;
      if (p.vehicle) { p.root.visible = !p.frozen; p.pos.copy(p.vehicle.pos); }
      if (p.frozen) continue;
    }
    if (p.kind === 'ped' && !p.vehicle && p.state === 'walk') {
      const d = Math.abs(p.pos.x - pp.x) + Math.abs(p.pos.z - pp.z);
      // at night most people go home: out of sight they leave the streets, at dawn they come back
      // Celeste never sleeps: only one in five of its people goes home at night
      if (p.asleep || (G.isNight && p.id % 5 < (p.pos.x < -1800 ? 1 : 3) && d > 70)) {
        if (!G.isNight && d > 70) p.asleep = false;
        else { p.asleep = true; p.root.visible = false; continue; }
      }
      if (d > 120 && (frameN + p.id) % 4) continue;
      p.update(d > 120 ? dt * 4 : dt);
    } else p.update(dt);
  }
  // people on foot who can touch anything this frame (frozen ones are 300 m+ away, asleep ones are indoors):
  // the per-vehicle scans (collisions, obstacle checks, aircraft) use this instead of the whole population
  G.activePeople = G.people.filter((p) => !p.frozen && !p.vehicle && !p.removed && !p.asleep);
  const sub = Math.max(1, Math.ceil(dt / (1 / 90))), h = dt / sub;
  for (let i = 0; i < sub; i++) {
    for (const v of G.vehicles) if (!v.frozen) v.physics(h);
    for (const v of G.vehicles) if (!v.frozen) v.collideStatic();
    vehiclePairs();
  }
  vehiclePeople();
  for (const v of [...G.vehicles]) if (!v.frozen) v.update(dt);
  updateAircraft(dt);
  aircraftBlocking();
  updateBoats(dt);
  updateWildlife(dt);
  updateWeather(dt);
  updatePhone(dt);
  updateRobbers(dt);
  updateAirliners(dt);
  updateCeleste(dt);
  updateStations(dt);
  updateIsland(dt);
  updatePolice(dt);
  updateLife(dt);
  updateStreet(dt);
  updateSolana(dt); updateSupercars(dt); updateTownShops(dt); updateAirportPax(dt); updateApps(dt); updateEsmeralda(dt); updateEsWest(dt); updateEsTransit(dt); updateEsWild(dt); updateEsCoast(dt); updateEsRoutines(dt); updateEsVenues(dt); updateBorealSki(dt); updateBoreal(dt); updateCoasters(dt); updateFlatRides(dt); updateParkLife(dt); updateOceanarium(dt); updateSubmarines(dt); updateAttractions(dt);
  updateServices(dt);
  updateMissions(dt);
  updateAdmin();
  G.updateGrenades(dt);
  separatePeople();
  interactions();
  updateCars(dt);
  updateRobbery(dt);
  pickups();
  bustCheck(dt);
  Wanted.update(dt);
  manageTraffic(dt);
  managePeople(dt);
  FX.update(dt);
  updateCamera(dt);
  updateLights(dt);
  updateAudio();
  UI.update();
  sanitize();
  pressed.clear(); G.input.mousePressed = false;
}

// Safety net: if any entity ever gets a non-finite position, put it back where it last was valid
function sanitize() {
  const fix = (o) => {
    const p = o.pos;
    if (Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) {
      (o._safe || (o._safe = new THREE.Vector3())).copy(p);
      return;
    }
    console.warn('sanitize: reset non-finite position', o.kind || 'vehicle');
    if (o._safe) p.copy(o._safe); else p.set(0, 1, 0);
    if (o.vel) o.vel.set(0, 0, 0);
    if ('vy' in o) o.vy = 0;
    if ('vx' in o) { o.vx = 0; o.vz = 0; }
    if (!Number.isFinite(o.heading)) o.heading = 0;
  };
  const scrub = (o) => { // any other numeric state that went bad (spin rate, steering angle...) back to 0
    for (const k in o) if (typeof o[k] === 'number' && Number.isNaN(o[k])) o[k] = 0;
    if (o.input) for (const k in o.input) if (Number.isNaN(o.input[k])) o.input[k] = 0;
  };
  for (const v of G.vehicles) if (!Number.isFinite(v.omega + v.steerAngle + v.vx + v.vz + v.heading)) scrub(v);
  for (const p of G.people) if (!Number.isFinite(p.heading + (p.vy || 0))) scrub(p);
  for (const p of G.people) fix(p);
  for (const v of G.vehicles) fix(v);
  for (const a of G.aircraft || []) { if (!Number.isFinite(a.pitch + a.roll + a.spd + a.vy)) scrub(a); fix(a); }
  if (!Number.isFinite(G.camYaw)) G.camYaw = 0;
  if (!Number.isFinite(G.camPitch)) G.camPitch = -0.15;
  const c = G.camera.position;
  if (!Number.isFinite(c.x + c.y + c.z)) c.set(G.player.pos.x, G.player.pos.y + 3, G.player.pos.z - 6);
}

// debug helpers (browser console): dbg.stars(3), dbg.tp(x,z), dbg.rich()
window.dbg = {
  stars(n) { Wanted.heat = [0, 10, 70, 170, 300, 480][n]; Wanted.stars = n; Wanted.seenAt = G.time; },
  tp(x, z) { const P = G.player; if (P.vehicle) { P.vehicle.pos.set(x, groundY(x, z, 20), z); } else P.pos.set(x, groundY(x, z, 20), z); },
  rich() { G.money += 10000; },
  guns() { const P = G.player; for (const w of [...GUNS, 'knife', 'bat']) { P.owned.add(w); if (WEAPONS[w].refill) P.ammo[w] += WEAPONS[w].refill[0] * 2; } P.equip('pistol'); P.reload(); },
  god(on = true) { G.godMode = on; },
  // advance the simulation without rendering (testing): keys = codes held, press = codes tapped on first step
  step(seconds, keysHeld = [], press = []) {
    for (const k of keysHeld) keys.add(k);
    for (const k of press) pressed.add(k);
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) simulate(1 / 60);
    for (const k of keysHeld) keys.delete(k);
  },
  render() { composer.render(); },
  keys, pressed,
};

boot().catch((e) => {
  console.error(e);
  document.getElementById('loadtext').textContent = 'Failed to load: ' + e.message;
});
