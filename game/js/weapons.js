// Weapon wheel (hold Tab), inventory screen (I) and thrown grenades.
import * as THREE from 'three';
import { G, clamp, rand } from './game.js';
import { A } from './assets.js';
import { WEAPONS, WEAPON_ORDER } from './people.js';
import { groundY, isWater, WATER_Y } from './world.js';
import { raycastStatic } from './physics.js';
import { FX } from './effects.js';
import { SFX } from './audio.js';
import { UI } from './ui.js';
import { Wanted } from './wanted.js';

let lockMouse, wheelEl, wcv, wctx, invEl;
const wheel = { open: false, vx: 0, vy: 0, sel: -1, mx: 0, my: 0, usedMouse: false };

const CSS = `
#wheel { position: fixed; inset: 0; display: none; align-items: center; justify-content: center; z-index: 7; background: radial-gradient(circle, rgba(0,0,0,.25), rgba(0,0,0,.55)); pointer-events: auto; }
#wheel canvas { width: 520px; height: 520px; }
#inv { position: fixed; left: 50%; top: 50%; transform: translate(-50%,-50%); width: 760px; max-height: 80vh; overflow-y: auto; display: none; z-index: 7; pointer-events: auto;
  background: rgba(12,14,18,.94); border: 1px solid #ffffff22; border-radius: 10px; padding: 18px 22px; box-shadow: 0 10px 50px #000c; font-family: 'Segoe UI', Arial; }
#inv h2 { margin: 0 0 12px; font: 900 24px Impact, 'Arial Black'; letter-spacing: 1px; color: #e8b13a; display: flex; justify-content: space-between; }
#inv h2 small { font: 400 13px 'Segoe UI'; color: #fff8; letter-spacing: 0; }
#inv .sec { color: #fff8; font-size: 12px; letter-spacing: 1px; margin: 12px 0 6px; }
#inv .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
#inv .it { background: #ffffff0d; border: 1px solid #ffffff14; border-radius: 8px; padding: 9px 11px; cursor: pointer; position: relative; }
#inv .it:hover { background: #ffffff1c; }
#inv .it.on { border-color: #e8b13a; background: #e8b13a22; }
#inv .it.off { opacity: .35; cursor: default; }
#inv .it .ic { font-size: 22px; } #inv .it b { display: block; font-size: 14px; margin-top: 2px; } #inv .it span { font-size: 12px; opacity: .7; }
#inv .it .k { position: absolute; right: 8px; top: 6px; font-size: 11px; opacity: .5; }
#inv .stat { display: flex; gap: 18px; font-size: 14px; } #inv .stat div b { color: #8fe39a; }
#inv .bar { width: 160px; display: inline-block; vertical-align: middle; margin: 0 0 0 6px; }
`;

export function initWeapons(opts) {
  lockMouse = opts.lockMouse;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  wheelEl = document.createElement('div'); wheelEl.id = 'wheel';
  wcv = document.createElement('canvas'); wcv.width = 520; wcv.height = 520; wctx = wcv.getContext('2d');
  wheelEl.appendChild(wcv); document.body.appendChild(wheelEl);
  invEl = document.createElement('div'); invEl.id = 'inv'; document.body.appendChild(invEl);
  invEl.addEventListener('mousedown', (e) => e.stopPropagation());
  G.throwGrenade = throwGrenade;
  G.updateGrenades = updateGrenades;

  addEventListener('keydown', (e) => {
    if (!G.started || G.paused || !G.player || G.player.dead) return;
    if (e.code === 'Tab') {
      e.preventDefault();
      if (!e.repeat && !wheel.open && !G.uiOpen) openWheel();
    }
    if (e.code === 'KeyI' && !e.repeat) {
      if (invEl.style.display === 'block') closeInv();
      else if (!G.uiOpen) openInv();
    }
    if (e.code === 'Escape' && invEl.style.display === 'block') closeInv();
  });
  addEventListener('keyup', (e) => { if (e.code === 'Tab' && wheel.open) closeWheel(true); });
  addEventListener('blur', () => { if (wheel.open) closeWheel(false); });
  // pointer locked: accumulate mouse motion as a direction; unlocked: use the cursor position
  addEventListener('mousemove', (e) => {
    if (!wheel.open) return;
    if (document.pointerLockElement) {
      wheel.vx = clamp(wheel.vx + e.movementX, -160, 160); wheel.vy = clamp(wheel.vy + e.movementY, -160, 160);
    } else {
      const r = wcv.getBoundingClientRect();
      wheel.vx = e.clientX - (r.left + r.width / 2); wheel.vy = e.clientY - (r.top + r.height / 2);
    }
    pickFromVector(); drawWheel();
  });
  wcv.addEventListener('mousedown', (e) => { e.stopPropagation(); if (wheel.open) closeWheel(true); });
}

// ------------------------------------------------------------------ weapon wheel
const N = WEAPON_ORDER.length;
const segAngle = (i) => -Math.PI / 2 + (i / N) * Math.PI * 2;   // slot 0 at the top, clockwise
function have(w) { const P = G.player; return w === 'fists' || P.owned.has(w); }
function pickFromVector() {
  const m = Math.hypot(wheel.vx, wheel.vy);
  if (m < 30) return;
  let a = Math.atan2(wheel.vy, wheel.vx) + Math.PI / 2;
  a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const i = Math.round(a / (Math.PI * 2 / N)) % N;
  if (i !== wheel.sel) { wheel.sel = i; SFX.tone && SFX.tone(1400, 0.02, 0.06, 'square'); }
}
function openWheel() {
  wheel.open = true; G.wheelOpen = true;
  wheel.vx = wheel.vy = 0;
  wheel.sel = WEAPON_ORDER.indexOf(G.player.weapon || 'fists');
  wheelEl.style.display = 'flex';
  if (!G.downT) G.timeScale = 0.25;
  drawWheel();
}
function closeWheel(apply) {
  wheel.open = false; G.wheelOpen = false;
  wheelEl.style.display = 'none';
  if (!G.downT) G.timeScale = 1;
  const w = WEAPON_ORDER[wheel.sel];
  if (apply && w && have(w)) {
    if (G.player.equip(w) !== false) UI.notify(`${WEAPONS[w].icon} <b>${WEAPONS[w].name}</b>`, 1200);
  }
}
function ammoText(w) {
  const P = G.player, wd = WEAPONS[w];
  if (wd.clip) return `${P.clip[w] || 0} / ${P.ammo[w] || 0}`;
  if (wd.thrown) return `x${P.ammo[w] || 0}`;
  return 'melee';
}
function drawWheel() {
  const c = wctx, S = 520, cx = S / 2, cy = S / 2, R0 = 92, R1 = 240;
  c.clearRect(0, 0, S, S);
  const step = Math.PI * 2 / N;
  const cur = G.player.weapon || 'fists';
  for (let i = 0; i < N; i++) {
    const w = WEAPON_ORDER[i], wd = WEAPONS[w], a = segAngle(i), own = have(w);
    c.beginPath(); c.arc(cx, cy, R1, a - step / 2 + 0.012, a + step / 2 - 0.012); c.arc(cx, cy, R0, a + step / 2 - 0.012, a - step / 2 + 0.012, true); c.closePath();
    c.fillStyle = i === wheel.sel ? (own ? 'rgba(232,177,58,.85)' : 'rgba(120,120,120,.6)') : 'rgba(10,12,16,.78)'; c.fill();
    c.lineWidth = 2; c.strokeStyle = w === cur ? '#e8b13a' : 'rgba(255,255,255,.12)'; c.stroke();
    const rm = (R0 + R1) / 2 + 6, tx = cx + Math.cos(a) * rm, ty = cy + Math.sin(a) * rm;
    c.globalAlpha = own ? 1 : 0.28;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '34px Segoe UI Emoji, Apple Color Emoji, sans-serif'; c.fillStyle = '#fff'; c.fillText(wd.icon, tx, ty - 14);
    c.font = '700 12px Segoe UI'; c.fillStyle = i === wheel.sel && own ? '#111' : '#fff'; c.fillText(wd.name.toUpperCase(), tx, ty + 16);
    c.font = '11px Segoe UI'; c.fillStyle = i === wheel.sel && own ? '#222' : '#fffa'; c.fillText(own ? ammoText(w) : 'not owned', tx, ty + 31);
    c.globalAlpha = 1;
  }
  // centre: details of the highlighted slot
  c.beginPath(); c.arc(cx, cy, R0 - 6, 0, 7); c.fillStyle = 'rgba(10,12,16,.9)'; c.fill();
  const w = WEAPON_ORDER[wheel.sel] || cur, wd = WEAPONS[w];
  c.fillStyle = '#e8b13a'; c.font = '900 15px Impact, Arial Black'; c.fillText(wd.name.toUpperCase(), cx, cy - 18);
  c.fillStyle = '#fff'; c.font = '13px Segoe UI'; c.fillText(have(w) ? ammoText(w) : 'buy at Iron Sights', cx, cy + 2);
  const dmg = wd.pellets ? `${wd.dmg}×${wd.pellets}` : wd.dmg;
  c.fillStyle = '#fff8'; c.font = '11px Segoe UI'; c.fillText(wd.thrown ? 'blast radius 7 m' : `dmg ${dmg}${wd.range ? ` • ${wd.range} m` : ''}`, cx, cy + 22);
  c.fillText('release Tab', cx, cy + 40);
}

// ------------------------------------------------------------------ inventory screen
function openInv() {
  G.uiOpen = true; G.invOpen = true;
  if (document.pointerLockElement) document.exitPointerLock();
  G.input.mouseLeft = G.input.mouseRight = false;
  invEl.style.display = 'block'; renderInv();
}
function closeInv() {
  invEl.style.display = 'none'; G.invOpen = false;
  G.uiOpen = !!(G.menuShop || G.dialogPed || G.phoneOpen);
  if (!G.uiOpen && lockMouse) lockMouse();
}
function renderInv() {
  const P = G.player, cur = P.weapon || 'fists';
  const items = Object.entries(P.items || {}).filter(([, v]) => v.n > 0);
  const cars = (G.garage || []).length, boats = (G.boats || []).filter((b) => b.owned && !b.dead).length;
  invEl.innerHTML = `<h2>INVENTORY <small>I or Esc to close • click a weapon to equip it, an item to use it</small></h2>
    <div class="stat"><div>Cash <b>$${Math.floor(G.money).toLocaleString()}</b></div>
      <div>Health <span class="bar"><div style="width:${clamp(P.health, 0, 100)}%;background:linear-gradient(#5fd068,#2f8f3a)"></div></span></div>
      <div>Armor <span class="bar"><div style="width:${clamp(P.armor || 0, 0, 100)}%;background:linear-gradient(#7fb6ff,#3366cc)"></div></span></div></div>
    <div class="sec">WEAPONS</div><div class="grid">${WEAPON_ORDER.map((w, i) => {
      const wd = WEAPONS[w], own = have(w);
      return `<div class="it ${w === cur ? 'on' : ''} ${own ? '' : 'off'}" data-w="${w}"><span class="k">${i + 1}</span><div class="ic">${wd.icon}</div><b>${wd.name}</b><span>${own ? ammoText(w) : 'not owned'}</span></div>`;
    }).join('')}</div>
    <div class="sec">ITEMS</div><div class="grid">${items.length ? items.map(([nm, v]) => `<div class="it" data-item="${nm}"><div class="ic">🍔</div><b>${nm} ×${v.n}</b><span>+${v.hp} HP • click to use</span></div>`).join('') : '<span style="opacity:.6;font-size:13px">Nothing yet. Snacks bought at full health are kept here.</span>'}</div>
    <div class="sec">PROPERTY</div><div style="font-size:14px;opacity:.85">${cars} car${cars === 1 ? '' : 's'} • ${boats} boat${boats === 1 ? '' : 's'} • phone (C)</div>`;
  invEl.querySelectorAll('[data-w]').forEach((d) => d.onclick = () => { if (have(d.dataset.w)) { P.equip(d.dataset.w); renderInv(); } });
  invEl.querySelectorAll('[data-item]').forEach((d) => d.onclick = () => {
    const it = P.items[d.dataset.item];
    if (!it || it.n <= 0) return;
    if (P.health >= 100) { UI.notify("You're already at full health."); return; }
    it.n--; P.health = Math.min(100, P.health + it.hp); SFX.click();
    UI.notify(`${d.dataset.item}: +${it.hp} HP`); renderInv();
  });
}

// ------------------------------------------------------------------ grenades
const grenades = [];
const camDir = new THREE.Vector3();
function throwGrenade(p, power = 1) {
  const m = A.grenade.clone(true);
  G.scene.add(m);
  const [hx, hy, hz] = p.muzzlePos();
  let dx, dy, dz;
  if (p === G.player) { G.camera.getWorldDirection(camDir); dx = camDir.x; dy = camDir.y; dz = camDir.z; }
  else { dx = Math.sin(p.heading); dy = 0.2; dz = Math.cos(p.heading); }
  const sp = 17 * power;
  grenades.push({ m, x: hx, y: hy + 0.2, z: hz, vx: dx * sp, vy: dy * sp + 4.5, vz: dz * sp, t: 2.6, src: p, spin: rand(6, 12) });
  SFX.tone && SFX.tone(300, 0.08, 0.15, 'triangle');
}
function updateGrenades(dt) {
  for (let i = grenades.length - 1; i >= 0; i--) {
    const g = grenades[i];
    g.t -= dt;
    const ox = g.x, oy = g.y, oz = g.z;
    g.vy -= 18 * dt;
    g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
    // bounce off walls
    const dl = Math.hypot(g.x - ox, g.y - oy, g.z - oz);
    if (dl > 1e-4) {
      const r = raycastStatic(G.static, ox, oy, oz, (g.x - ox) / dl, (g.y - oy) / dl, (g.z - oz) / dl, dl + 0.08);
      if (r.t < dl + 0.08) { g.x = ox; g.z = oz; g.y = oy; g.vx *= -0.35; g.vz *= -0.35; g.vy *= 0.5; }
    }
    const gy = groundY(g.x, g.z, g.y + 0.5);
    if (isWater(g.x, g.z, g.y) && g.y < WATER_Y) { g.vx *= 0.9; g.vz *= 0.9; g.vy = Math.max(g.vy, -1.5); }
    else if (g.y < gy + 0.06) {
      g.y = gy + 0.06;
      if (g.vy < -2) SFX.tone && SFX.tone(900, 0.03, 0.05 * Math.min(1, -g.vy / 8), 'square');
      g.vy = -g.vy * 0.32; g.vx *= 0.6; g.vz *= 0.6; g.spin *= 0.6;
      if (Math.abs(g.vy) < 0.6) g.vy = 0;
    }
    g.m.position.set(g.x, g.y, g.z);
    g.m.rotation.x += g.spin * dt;
    if (g.t <= 0) { explodeAt(g.x, g.y, g.z, g.src); G.scene.remove(g.m); grenades.splice(i, 1); }
  }
}
export function explodeAt(x, y, z, src) {
  const under = isWater(x, z, y) && y < WATER_Y;
  if (under) { FX.splash ? FX.splash(x, WATER_Y, z) : FX.dustPuff(x, WATER_Y, z, 10); SFX.splash(G.camera.position.distanceTo(new THREE.Vector3(x, y, z))); }
  else { FX.explosion(x, y + 0.3, z); SFX.explosion(Math.hypot(G.camera.position.x - x, G.camera.position.z - z)); }
  G.shake = Math.max(G.shake || 0, clamp(1.4 - Math.hypot(G.camera.position.x - x, G.camera.position.z - z) / 40, 0, 1.4));
  G.alerts.push({ type: 'explosion', x, z, radius: 80, source: src, t: G.time });
  if (src === G.player) Wanted.crime('gunshot');
  const R = under ? 4 : 7;
  for (const p of G.people) {
    if (p.dead && p.state !== 'fly') continue;
    const o = p.vehicle ? p.vehicle.pos : p.pos;
    const d = Math.hypot(o.x - x, o.z - z, (o.y - y) * 0.6);
    if (d > R || p.vehicle) continue;
    const k = 1 - d / R;
    p.takeDamage(150 * k + 25, src, 'explosion');
    const nx = (p.pos.x - x) / (d || 1), nz = (p.pos.z - z) / (d || 1);
    p.knock(nx * 11 * k, 5 * k + 2, nz * 11 * k);
  }
  for (const v of G.vehicles.concat(G.aircraft || [], G.boats || [])) {
    if (v.dead || v.removed) continue;
    const d = Math.hypot(v.pos.x - x, v.pos.z - z);
    if (d > R + 1.5) continue;
    const k = 1 - d / (R + 1.5);
    v.lastHitBy = src;
    v.health -= 900 * k;
    v.vx += (v.pos.x - x) / (d || 1) * 6 * k; v.vz += (v.pos.z - z) / (d || 1) * 6 * k;
    if (v.health <= 0 && v.explode) v.explode();
  }
  for (const a of G.animals || []) if (!a.dead && Math.hypot(a.pos.x - x, a.pos.z - z) < R) a.takeDamage(200, src);
}
