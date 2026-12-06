// Weather: clear / cloudy / rain / storm / fog, blended over time, with rain streaks and lightning.
// Also keeps the in-game clock (1 real second = 1 game minute) and a forecast the phone shows.
import * as THREE from 'three';
import { G, pick, rand, lerp } from './game.js';
import { SFX } from './audio.js';
import { UI } from './ui.js';

export const WEATHER = {
  clear:  { name: 'Sunny',        icon: '☀️', fog: [180, 1100], fogC: 0xaebfcf, sun: 2.6, hemi: 0.35, rain: 0,   turb: 5,  temp: 31, wind: 8, exp: 0.78 },
  cloudy: { name: 'Overcast',     icon: '☁️', fog: [120, 800],  fogC: 0x9ba7b3, sun: 1.2, hemi: 0.6,  rain: 0,   turb: 12, temp: 27, wind: 16, exp: 0.66 },
  rain:   { name: 'Rain',         icon: '🌧️', fog: [60, 460],   fogC: 0x7f8a96, sun: 0.55, hemi: 0.62, rain: 0.6, turb: 16, temp: 24, wind: 22, exp: 0.56 },
  storm:  { name: 'Thunderstorm', icon: '⛈️', fog: [40, 300],   fogC: 0x5e6773, sun: 0.3, hemi: 0.5,  rain: 1,   turb: 20, temp: 22, wind: 45, exp: 0.45 },
  fog:    { name: 'Fog',          icon: '🌫️', fog: [12, 170],   fogC: 0xc3cbd2, sun: 0.9, hemi: 0.65, rain: 0,   turb: 14, temp: 25, wind: 4, exp: 0.7 },
};
// what tends to follow what (Florida-ish: sunny, afternoon storms)
const NEXT = {
  clear: ['clear', 'clear', 'cloudy', 'cloudy', 'fog'],
  cloudy: ['clear', 'rain', 'rain', 'storm', 'cloudy'],
  rain: ['cloudy', 'storm', 'clear', 'rain'],
  storm: ['rain', 'rain', 'cloudy'],
  fog: ['clear', 'cloudy'],
};

let L; // lights and scene handles from main.js
const cur = { fogN: 180, fogF: 1100, sun: 2.6, hemi: 0.35, rain: 0, turb: 5, exp: 0.78 };
const fogCol = new THREE.Color(0xaebfcf), tmpC = new THREE.Color();
let rainMesh, flash = 0, nextBolt = 8;

export function initWeather(handles) {
  L = handles;
  G.weather = { state: 'clear', until: rand(200, 320), forecast: [] };
  let s = 'clear', t = G.weather.until;
  for (let i = 0; i < 5; i++) { s = pick(NEXT[s]); G.weather.forecast.push({ state: s, at: t }); t += rand(200, 360); }
  // rain: short vertical streaks in a box that follows the camera
  const N = 3200, pos = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) {
    const x = rand(-40, 40), y = rand(-5, 30), z = rand(-40, 40);
    pos.set([x, y, z, x + 0.05, y - 0.7, z + 0.03], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  rainMesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xb8c8d8, transparent: true, opacity: 0, depthWrite: false }));
  rainMesh.frustumCulled = false; rainMesh.visible = false;
  L.scene.add(rainMesh);
}

export function setWeather(state) {
  const W = G.weather;
  W.state = state; W.until = G.time + rand(200, 360);
}

// 1 real second = 1 game minute. G.clockOffset (minutes) lets the admin panel / sleeping skip time.
export function gameClock() {
  const m = ((Math.floor(9 * 60 + G.time + (G.clockOffset || 0)) % 1440) + 1440) % 1440;
  return { h: Math.floor(m / 60), m: m % 60, mins: m, text: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` };
}
export function setClock(h) { // jump the clock to hour h (0..24)
  const now = gameClock().mins;
  G.clockOffset = (G.clockOffset || 0) + ((h * 60 - now) + 1440) % 1440;
}

// ------------------------------------------------------------------ day / night
// daylight 0 (night) .. 1 (full day). Sunrise ~6:00, sunset ~19:30.
export function daylight() {
  const h = gameClock().mins / 60 + (G.time % 1) / 60;
  const e = Math.sin(Math.PI * (h - 6) / 13.5);
  return Math.max(0, Math.min(1, e * 2.2 + 0.08));
}
let DN = null;
function initDayNight() {
  const { scene } = L;
  DN = { lights: [], glow: null, heads: [], signs: [], night: 0, t: 0 };
  // warm pools of light from the nearest street lamps
  for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffc27a, 0, 26, 1.6); scene.add(l); DN.lights.push(l); }
  // lamp heads: where the light bulb sits on the street lamp model
  const lamps = (G.lampPositions || []).concat(G.czLamps || []);
  let hx = 0, hy = 5.6, hz = 0;
  if (G.lampTemplate) {
    const b = new THREE.Box3().setFromObject(G.lampTemplate), c = b.getCenter(new THREE.Vector3());
    hx = c.x * 2; hz = c.z * 2; hy = b.max.y - 0.25;
  }
  DN.heads = lamps.map((p) => {
    const r = p.rot || 0, c = Math.cos(r), s = Math.sin(r);
    return { x: p.x + hx * c + hz * s, y: (p.y || 0) + hy, z: p.z - hx * s + hz * c };
  });
  const g = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }), Math.max(1, DN.heads.length));
  const m4 = new THREE.Matrix4();
  DN.heads.forEach((h, i) => g.setMatrixAt(i, m4.makeTranslation(h.x, h.y, h.z)));
  g.count = DN.heads.length; g.visible = false; g.frustumCulled = false;
  scene.add(g); DN.glow = g;
  // neon / store signs: every material lit by its own texture gets brighter at night
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const mt of Array.isArray(o.material) ? o.material : [o.material]) {
      if (mt && mt.emissiveMap && !mt._dnBase && mt.emissiveIntensity < 1) { mt._dnBase = mt.emissiveIntensity; DN.signs.push(mt); }
    }
  });
  // the player's headlights
  const hl = new THREE.SpotLight(0xfff4e0, 0, 60, 0.55, 0.5, 1.2);
  scene.add(hl, hl.target); DN.headlight = hl;
}
const tmpV = new THREE.Vector3();
function updateDayNight(dt, weatherSun, weatherHemi, weatherExp) {
  if (!DN) initDayNight();
  const day = daylight(), night = 1 - day;
  DN.night = night; G.night = night; G.isNight = night > 0.6;
  const clk = gameClock(), h = clk.mins / 60;
  // sun travels east->west; at night the "sun" light becomes dim blue moonlight from the other side
  const elev = Math.sin(Math.PI * (h - 6) / 13.5) * 62;        // degrees above horizon
  const az = THREE.MathUtils.degToRad(90 + (h - 6) / 13.5 * 180);
  const up = Math.max(elev, -8);
  L.sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - up), az);
  L.sky.sunPosition.value.copy(L.sunDir);
  if (elev < 4) {                                                // moon: always fairly high, opposite side
    L.sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(50), az + Math.PI);
  }
  const moon = elev < 4;
  L.sun.color.setHex(moon ? 0x9fb4ff : elev < 15 ? 0xffc890 : 0xfff0d8);
  L.sun.intensity = moon ? 0.22 : weatherSun * Math.min(1, 0.25 + day);
  L.hemi.intensity = weatherHemi * (0.25 + 0.75 * day) + 0.04;
  L.hemi.color.setHex(day > 0.5 ? 0xc4d8ff : 0x5a6fa8);
  L.scene.environmentIntensity = 0.5 * (0.12 + 0.88 * day);
  if (L.renderer) L.renderer.toneMappingExposure = weatherExp * (0.75 + 0.25 * day) + (flash > 0.25 ? 0.5 : 0);
  L.scene.fog.color.multiplyScalar(0.18 + 0.82 * day);
  // lamps, neon, headlights
  const lit = night > 0.35;
  DN.glow.visible = lit;
  for (const mt of DN.signs) mt.emissiveIntensity = mt._dnBase * (1 + night * 3.2);
  DN.t -= dt;
  if (DN.t <= 0) {
    DN.t = 0.5;
    const cam = G.camera.position;
    const near = lit ? DN.heads.map((p) => [p, Math.abs(p.x - cam.x) + Math.abs(p.z - cam.z)]).filter((e) => e[1] < 140).sort((a, b) => a[1] - b[1]) : [];
    DN.lights.forEach((l, i) => {
      const e = near[i];
      if (e) { l.position.set(e[0].x, e[0].y - 0.4, e[0].z); l.intensity = 70 * night; } else l.intensity = 0;
    });
  }
  // every car's headlights glow brighter at night; the player's car casts a real beam
  for (const v of G.vehicles) {
    const hd = v.model && v.model.head;
    if (hd && hd.emissiveIntensity > 0 && !v.dead) hd.emissiveIntensity = Math.max(hd.emissiveIntensity, 4 + night * 10);
  }
  const P = G.player, pv = P && P.vehicle;
  const hl = DN.headlight;
  if (pv && !pv.isBoat && !pv.isAircraft && night > 0.3 && !pv.dead) {
    const fx = Math.sin(pv.heading), fz = Math.cos(pv.heading);
    hl.position.set(pv.pos.x + fx * 2.2, pv.pos.y + 0.9, pv.pos.z + fz * 2.2);
    hl.target.position.set(pv.pos.x + fx * 20, pv.pos.y - 1, pv.pos.z + fz * 20);
    hl.intensity = 260 * night;
  } else hl.intensity = 0;
}

export function updateWeather(dt) {
  const W = G.weather;
  if (G.time > W.until) {
    const f = W.forecast.shift();
    W.state = f.state; W.until = W.forecast.length ? W.forecast[0].at : G.time + 300;
    const last = W.forecast[W.forecast.length - 1] || f;
    W.forecast.push({ state: pick(NEXT[last.state]), at: Math.max(last.at, G.time) + rand(200, 360) });
    if (W.state === 'storm') UI.notify('⛈️ <b>Storm warning</b> for Verano County. Expect heavy rain and lightning.', 5000);
  }
  const T = WEATHER[W.state];
  const k = Math.min(1, dt * 0.08);          // ~15 s blend
  cur.fogN = lerp(cur.fogN, T.fog[0], k); cur.fogF = lerp(cur.fogF, T.fog[1], k);
  cur.sun = lerp(cur.sun, T.sun, k); cur.hemi = lerp(cur.hemi, T.hemi, k);
  cur.rain = lerp(cur.rain, T.rain, k); cur.turb = lerp(cur.turb, T.turb, k); cur.exp = lerp(cur.exp, T.exp, k);
  fogCol.lerp(tmpC.setHex(T.fogC), k);
  L.scene.fog.near = cur.fogN; L.scene.fog.far = cur.fogF; L.scene.fog.color.copy(fogCol);
  // a local climate (Isla Boreal): G.climate = { w: 0..1 how much it applies here, fogC, fogN, fogF, rain: 0..1 kept }
  const C = G.climate, cw = C && C.w > 0 ? C.w : 0;
  if (cw) {
    L.scene.fog.near = lerp(cur.fogN, Math.min(cur.fogN, C.fogN), cw); L.scene.fog.far = lerp(cur.fogF, Math.min(cur.fogF, C.fogF), cw);
    L.scene.fog.color.lerp(tmpC.setHex(C.fogC), cw);
  }
  L.sky.turbidity.value = cur.turb;
  L.sky.rayleigh.value = 1.4 + (cur.turb - 5) * 0.05;
  // lightning
  if (W.state === 'storm') {
    nextBolt -= dt;
    if (nextBolt <= 0) {
      nextBolt = rand(5, 16); flash = 1;
      const d = rand(200, 900);
      setTimeout(() => SFX.burst && SFX.burst(2.5, 140, 0.5, 1.2 / (1 + d / 400)), d * 2.9);
    }
  }
  flash = Math.max(0, flash - dt * 4);
  const fl = flash > 0.5 ? 1 : flash > 0.25 ? 0 : flash > 0 ? 0.7 : 0;
  updateDayNight(dt, cur.sun, cur.hemi, cur.exp);
  L.sun.intensity += fl * 3;
  L.hemi.intensity += fl * 2.5;
  // rain follows the camera; streaks fall and wrap
  const r = cur.rain * (cw ? lerp(1, C.rain || 0, cw) : 1);   // (it snows instead of raining on Isla Boreal)
  rainMesh.visible = r > 0.02;
  if (rainMesh.visible) {
    const cam = G.camera.position;
    rainMesh.position.set(cam.x, cam.y - 8, cam.z);
    rainMesh.material.opacity = r * 0.6;
    const p = rainMesh.geometry.attributes.position.array;
    const fall = 26 * dt, drift = (T.wind / 60) * dt * 6;
    const n = Math.floor((p.length / 6) * Math.min(1, 0.35 + r));
    for (let i = 0; i < p.length; i += 6) {
      if (i / 6 > n) { p[i + 1] = p[i + 4] = -999; continue; }
      p[i + 1] -= fall; p[i + 4] -= fall; p[i] += drift; p[i + 3] += drift;
      if (p[i + 1] < -5 || p[i + 1] < -900) {
        const x = rand(-40, 40), y = rand(22, 30), z = rand(-40, 40);
        p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = x + 0.05 + drift * 2; p[i + 4] = y - 0.5 - r * 0.5; p[i + 5] = z + 0.03;
      }
    }
    rainMesh.geometry.attributes.position.needsUpdate = true;
  }
  G.raining = r > 0.3;   // vehicles could use this for grip
}
