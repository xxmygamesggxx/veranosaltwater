// HUD, minimap, speech bubbles + voices, NPC conversations, shop menus
import * as THREE from 'three';
import { G, pick, rand, randi, clamp } from './game.js';
import { MAP, minimapCanvas, areaName } from './world.js';
import { Wanted } from './wanted.js';
import { SFX } from './audio.js';
import { recolor, SHIRTS, PANTS } from './assets.js';
import { WEAPONS, WEAPON_ORDER, GUNS } from './people.js';

const $ = (id) => document.getElementById(id);
const proj = new THREE.Vector3();

export const UI = {
  bubbles: [],
  voiceOn: true,
  init() {
    this.el = {
      money: $('money'), stars: $('stars'), weapon: $('weapon'), hp: $('hpbar'), ar: $('arbar'),
      prompt: $('prompt'), notify: $('notify'), area: $('area'), big: $('big'), prog: $('progress'), progFill: $('progfill'), progLabel: $('proglabel'),
      dialog: $('dialog'), dname: $('dname'), dtext: $('dtext'), dopts: $('dopts'), menu: $('menu'), mtitle: $('mtitle'), mitems: $('mitems'),
      bubbleLayer: $('bubbles'), cross: $('cross'), speed: $('speed'),
    };
    this.map = $('minimap'); this.mctx = this.map.getContext('2d');
    for (let i = 0; i < 5; i++) { const s = document.createElement('span'); s.textContent = '★'; this.el.stars.appendChild(s); }
    this.starEls = [...this.el.stars.children];
    if ('speechSynthesis' in window) { this.voices = []; const load = () => { this.voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en')); }; load(); speechSynthesis.onvoiceschanged = load; }
  },
  notify(html, ms = 4000) {
    const d = document.createElement('div');
    d.className = 'note'; d.innerHTML = html;
    this.el.notify.appendChild(d);
    setTimeout(() => d.classList.add('fade'), ms);
    setTimeout(() => d.remove(), ms + 600);
    while (this.el.notify.children.length > 5) this.el.notify.firstChild.remove();
  },
  flashStars() { this.el.stars.classList.remove('pulse'); void this.el.stars.offsetWidth; this.el.stars.classList.add('pulse'); },
  prompt(text) { this.el.prompt.innerHTML = text || ''; this.el.prompt.style.opacity = text ? 1 : 0; },
  big(text, color) { this.el.big.textContent = text; this.el.big.style.color = color; this.el.big.classList.add('show'); },
  hideBig() { this.el.big.classList.remove('show'); },
  progress(label, f) {
    if (f === null) { this.el.prog.style.display = 'none'; return; }
    this.el.prog.style.display = 'block'; this.el.progLabel.textContent = label; this.el.progFill.style.width = (f * 100).toFixed(0) + '%';
  },

  // ---------------------------------------------------------------- speech
  bubble(person, text, voice = true) {
    const d = document.createElement('div');
    d.className = 'bubble'; d.textContent = text;
    this.el.bubbleLayer.appendChild(d);
    this.bubbles.push({ el: d, person, until: G.time + 2.5 + text.length * 0.04 });
    if (voice) this.speak(person, text);
  },
  speak(person, text) {
    if (!this.voiceOn || !('speechSynthesis' in window)) return;
    const d = G.camera.position.distanceTo(person.pos);
    if (d > 28) return;
    if (speechSynthesis.speaking && speechSynthesis.pending) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.pitch = person.voice; u.rate = 1.05; u.volume = clamp(1 - d / 30, 0.15, 1);
    if (this.voices && this.voices.length) u.voice = this.voices[person.id % this.voices.length];
    speechSynthesis.speak(u);
  },
  updateBubbles() {
    const cam = G.camera, W = innerWidth, H = innerHeight;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (G.time > b.until || b.person.removed) { b.el.remove(); this.bubbles.splice(i, 1); continue; }
      b.person.root.getWorldPosition(proj);
      proj.y += b.person.vehicle ? 1.9 : 2.15;
      const dist = proj.distanceTo(cam.position);
      proj.project(cam);
      if (proj.z > 1 || dist > 45) { b.el.style.display = 'none'; continue; }
      b.el.style.display = 'block';
      b.el.style.transform = `translate(-50%,-100%) translate(${(proj.x * 0.5 + 0.5) * W}px,${(-proj.y * 0.5 + 0.5) * H}px)`;
    }
  },

  // ---------------------------------------------------------------- HUD
  update() {
    const P = G.player;
    this.el.money.textContent = '$' + Math.floor(G.money).toLocaleString();
    const blink = Wanted.evading && Math.floor(G.time * 3) % 2;
    this.starEls.forEach((s, i) => { s.className = i < Wanted.stars ? (blink ? 'on dim' : 'on') : ''; });
    this.el.hp.style.width = clamp(P.health, 0, 100) + '%';
    this.el.ar.style.width = clamp(P.armor, 0, 100) + '%';
    this.el.ar.parentElement.style.display = P.armor > 0 ? 'block' : 'none';
    const w = P.weapon;
    const wd = WEAPONS[w || 'fists'];
    this.el.weapon.innerHTML = `${wd.icon} ${wd.name.toUpperCase()}` + (wd.clip ? ` <b>${P.clip[w]}</b><small>/${P.ammo[w]}</small>` : wd.thrown ? ` <b>${P.ammo[w]}</b>` : '');
    const pp = P.vehicle ? P.vehicle.pos : P.pos;
    this.el.area.textContent = areaName(pp.x, pp.z);
    const aimX = P.aiming || (P.weapon && !P.vehicle && G.input.mouseLeft);
    this.el.cross.style.display = (aimX || (G.shiftLock && !P.vehicle)) && !P.dead ? 'block' : 'none';
    this.el.cross.classList.toggle('dot', !aimX);
    if (P.vehicle) {
      const v = P.vehicle;
      this.el.speed.style.display = 'block';
      const nitro = v.up && v.up.nitro ? `<div class="nitro"><div style="width:${Math.round(v.nitro * 100)}%"></div></div>` : '';
      const name = v.spec ? `<div class="carname">${v.spec.name}${v === G.myCar ? ' • yours' : ''}</div>` : '';
      if (v.isAircraft) {
        const thr = v.kind === 'plane' ? v.throttle : v.rotor;
        const lab = v.kind === 'plane' ? 'THROTTLE' : 'ROTOR';
        const warn = v.health <= 0 ? ' <b style="color:#ff5a3a">ENGINE FAILURE</b>' : v.kind === 'plane' && !v.onGround && v.spd < 26 ? ' <b style="color:#ffb43a">STALL</b>' : '';
        this.el.speed.innerHTML = `${name}${Math.round(Math.hypot(v.vx, v.vy, v.vz) * 3.6)} <small>km/h</small> &nbsp; ${Math.round(v.altitude())} <small>m ALT</small>${warn}<div class="nitro" title="${lab}"><div style="width:${Math.round(thr * 100)}%;background:#7fd0ff"></div></div>`;
      } else this.el.speed.innerHTML = `${name}${Math.round(v.speed() * 3.6)} <small>km/h</small>${nitro}`;
    }
    else this.el.speed.style.display = 'none';
    this.updateBubbles();
    this.drawMap();
  },
  drawMap() {
    const c = this.mctx, S = this.map.width, P = G.player;
    const pp = P.vehicle ? P.vehicle.pos : P.pos;
    const zoom = P.vehicle ? (P.vehicle.isAircraft ? 0.45 : 1.0) : 1.6;
    c.save();
    c.clearRect(0, 0, S, S);
    c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#2a5b78'; c.fillRect(0, 0, S, S);
    const yaw = G.camYaw;
    const theta = -Math.PI / 2 - Math.atan2(Math.cos(yaw), Math.sin(yaw));
    c.translate(S / 2, S / 2); c.rotate(theta); c.scale(zoom, zoom);
    const mx = (pp.x - MAP.x0) * MAP.s, mz = (pp.z - MAP.z0) * MAP.s;
    c.translate(-mx, -mz);
    c.drawImage(minimapCanvas, 0, 0);
    const P2 = (x, z) => [(x - MAP.x0) * MAP.s, (z - MAP.z0) * MAP.s];
    const dot = (x, z, r, col, stroke) => { const [a, b] = P2(x, z); c.beginPath(); c.arc(a, b, r / zoom, 0, 7); c.fillStyle = col; c.fill(); if (stroke) { c.lineWidth = 1.5 / zoom; c.strokeStyle = stroke; c.stroke(); } };
    const label = (x, z, txt, bg) => {
      const [a, b] = P2(x, z);
      c.save(); c.translate(a, b); c.rotate(-theta); c.scale(1 / zoom, 1 / zoom);
      c.fillStyle = bg; c.beginPath(); c.arc(0, 0, 7, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 9px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 0, 0.5);
      c.restore();
    };
    // gang turf (territory colours)
    if (G.mapRects) for (const r of G.mapRects) { const [a, b] = P2(r.x0, r.z0); c.fillStyle = r.c; c.fillRect(a, b, r.w * MAP.s, r.d * MAP.s); }
    const SL = { gun: ['G', '#c0392b'], burger: ['B', '#2d7d46'], pharmacy: ['+', '#2d7d46'], clothes: ['C', '#2d7d46'], cars: ['V', '#7d3cc8'] };
    for (const s of G.shops) { const [t, col] = SL[s.type] || ['$', '#2d7d46']; label(s.door.out[0], s.door.out[1], t, col); }
    if (G.garages) for (const g of G.garages) label(g.entry[0], g.entry[1], 'W', '#d4820f');
    if (G.job && G.job.target) { dot(G.job.target[0], G.job.target[1], 6, '#ffd23f', '#000'); }
    // mission / activity blips
    if (G.blips) for (const bl of G.blips) dot(bl.x, bl.z, bl.r || 6, bl.c || '#ffd23f', '#000');
    if (G.myCar && !G.myCar.removed && !G.myCar.dead && G.player.vehicle !== G.myCar) dot(G.myCar.pos.x, G.myCar.pos.z, 4, '#b06bff', '#fff');
    if (G.landmarks) for (const l of G.landmarks) label(l.x, l.z, l.t, l.c);
    if (G.waypoint) dot(G.waypoint[0], G.waypoint[1], 5, '#f1c40f', '#000');
    if (G.bounty && !G.bounty.target.dead) dot(G.bounty.target.pos.x, G.bounty.target.pos.z, 5, '#ff2d2d', '#fff');
    const flash = Math.floor(G.time * 5) % 2;
    for (const p of G.people) {
      if (p.kind !== 'cop' || p.dead || p.vehicle) continue;
      dot(p.pos.x, p.pos.z, 3, flash ? '#3b6cff' : '#ff3030');
    }
    for (const v of G.vehicles) if (v.police && !v.dead && v.driver) dot(v.pos.x, v.pos.z, 4, Wanted.stars ? (flash ? '#ff3030' : '#3b6cff') : '#7fa4ff', '#111');
    for (const a of G.aircraft || []) {
      if (a.dead || a === P.vehicle) continue;
      if (a.police && !a.parkedPad) dot(a.pos.x, a.pos.z, 5, flash ? '#ff3030' : '#3b6cff', '#fff');
      else if (a.ai === 'flight') dot(a.pos.x, a.pos.z, 4, '#ffffff', '#1d5fa8');
    }
    if (G.mapMarks) for (const m of G.mapMarks) label(m.x, m.z, m.t, m.c);
    // Isla Esmeralda's Línea 1 buses (the route itself is on the base image)
    if (G.esTransit) for (const b of G.esTransit.buses) if (b !== P.vehicle && b.pos) dot(b.pos.x, b.pos.z, 4, '#1f7a5c', '#fff');
    if (G.boLife) { for (const L of G.boLife.LINES) for (const b of L.buses) if (b !== P.vehicle && b.pos) dot(b.pos.x, b.pos.z, 4, '#' + L.col.toString(16).padStart(6, '0'), '#fff'); for (const R of G.boLife.ROUTES) if (R.boat) dot(R.boat.position.x, R.boat.position.z, 5, '#0d3b66', '#fff'); }
    c.restore();
    // player arrow
    const h = P.vehicle ? P.vehicle.heading : P.heading;
    const ang = Math.atan2(Math.cos(h), Math.sin(h)) + theta;
    c.save(); c.translate(S / 2, S / 2); c.rotate(ang + Math.PI / 2);
    c.beginPath(); c.moveTo(0, -8); c.lineTo(6, 6); c.lineTo(0, 3); c.lineTo(-6, 6); c.closePath();
    c.fillStyle = '#fff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#000'; c.stroke();
    c.restore();
    c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); c.lineWidth = 3; c.strokeStyle = Wanted.stars ? (flash ? '#ff3030' : '#3b6cff') : 'rgba(0,0,0,0.7)'; c.stroke();
  },

  // ---------------------------------------------------------------- conversation
  openDialog(ped) {
    G.dialogPed = ped; G.uiOpen = true;
    ped.state = 'talk';
    this.el.dname.textContent = ped.name;
    this.pedLine(ped, pick((window.LINES.greet)[ped.personality]));
    this.dialogOptions();
    this.el.dialog.style.display = 'block';
  },
  dialogOptions() {
    const opts = ['"How\'s it going?"', '"Where\'s the nearest gun shop?"', '"Seen any cops around?"', '"Hand over your wallet."', '"See you around."'];
    this.el.dopts.innerHTML = opts.map((o, i) => `<div class="opt" data-i="${i + 1}"><b>${i + 1}</b> ${o}</div>`).join('');
    this.el.dopts.querySelectorAll('.opt').forEach((d) => d.onclick = () => this.dialogKey(+d.dataset.i));
  },
  pedLine(ped, text) {
    this.el.dtext.textContent = text;
    this.speak(ped, text);
  },
  dialogKey(n) {
    const ped = G.dialogPed;
    if (!ped) return;
    const L = window.LINES;
    if (n === 1) this.pedLine(ped, pick(L.chat[ped.personality]));
    else if (n === 2) {
      const gs = G.shops.filter((s) => s.type === 'gun');
      let best = gs[0], bd = Infinity;
      for (const s of gs) { const d = Math.hypot(s.door.out[0] - ped.pos.x, s.door.out[1] - ped.pos.z); if (d < bd) { bd = d; best = s; } }
      const dx = best.door.out[0] - ped.pos.x, dz = best.door.out[1] - ped.pos.z;
      const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
      const dir = dirs[((Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) % 8) + 8) % 8];
      const m = Math.round(bd / 10) * 10;
      const base = ped.personality === 'rude' ? `Ugh. Iron Sights, about ${m} meters ${dir}. Now leave me alone.` :
        ped.personality === 'nervous' ? `G-guns? Um... there's an Iron Sights ${m} meters ${dir}. Please don't do anything crazy.` :
          `There's an Iron Sights about ${m} meters ${dir} of here.`;
      this.pedLine(ped, base);
      G.waypoint = best.door.out;
      this.notify('Gun shop marked on your map.');
    } else if (n === 3) {
      if (Wanted.stars > 0) this.pedLine(ped, pick(["Cops? They're looking for YOU! Get away from me!", "You're the guy from the news! Help!"]));
      else this.pedLine(ped, pick(L.cops[ped.personality]));
      if (Wanted.stars > 0) { const p = ped; this.closeDialog(); p.flee(G.player); }
    } else if (n === 4) {
      const refuse = ped.personality === 'tough' || (ped.personality === 'rude' && Math.random() < 0.5);
      const p = ped;
      Wanted.crime('mug');
      if (refuse) { this.pedLine(p, pick(L.mugRefuse)); this.closeDialog(); p.startFight(G.player); }
      else {
        this.pedLine(p, pick(L.mugComply));
        G.money += p.cash; SFX.cash(); this.notify(`Mugged ${p.name.split(' ')[0]} for <b>$${p.cash}</b>`);
        p.cash = 0;
        setTimeout(() => { if (G.dialogPed === p) this.closeDialog(); p.flee(G.player); }, 1200);
      }
    } else { this.pedLine(ped, pick(['Later.', 'Take care!', 'Bye.', 'Yeah, whatever.'])); const p = ped; setTimeout(() => { if (G.dialogPed === p) this.closeDialog(); }, 700); }
  },
  closeDialog() {
    const ped = G.dialogPed;
    G.dialogPed = null; G.uiOpen = !!G.menuShop;
    this.el.dialog.style.display = 'none';
    if (ped && ped.state === 'talk') ped.returnToRing();
  },

  // ---------------------------------------------------------------- shops
  openShop(shop) {
    G.menuShop = shop; G.uiOpen = true;
    this.el.mtitle.textContent = shop.info.title + (shop.info.sub ? ' — ' + shop.info.sub : '');
    this.renderShop();
    this.el.menu.style.display = 'block';
    const greet = shop.info.greet || (shop.type === 'gun' ? ['What are you looking for?', 'Cash only. No refunds.', 'Need something with a little kick?'] : ['Hi, what can I get you?', 'Welcome in!', 'Next customer!']);
    if (shop.clerk && !shop.clerk.dead) shop.clerk.say(pick(greet));
  },
  // shop.info.items is either a fixed list or a function (shop) => list, for menus that change
  // (car dealership, garage). Items of kind 'custom' run it.buy(); `tag` replaces the price label.
  shopItems(shop) { return typeof shop.info.items === 'function' ? shop.info.items(shop) : shop.info.items; },
  renderShop() {
    const shop = G.menuShop;
    const items = this.shopItems(shop);
    this.el.mitems.innerHTML = items.map((it, i) => {
      const off = it.disabled || G.money < it.price;
      const tag = it.tag ?? (it.price ? '$' + it.price.toLocaleString() : 'FREE');
      return `<div class="opt ${off ? 'poor' : ''}" data-i="${i + 1}"><b>${i < 10 ? (i + 1) % 10 : '·'}</b> ${it.name}${it.note ? ` <small style="opacity:.6">${it.note}</small>` : ''}<span>${tag}</span></div>`;
    }).join('') + `<div class="hint">${shop.info.hint || 'Number keys or click to buy  •  E / Esc to leave'}</div>`;
    this.el.mitems.querySelectorAll('.opt').forEach((d) => d.onclick = () => this.shopKey(+d.dataset.i));
  },
  shopKey(n) {
    const shop = G.menuShop, P = G.player;
    const it = shop && this.shopItems(shop)[n - 1];
    if (!it) return;
    if (it.disabled) { this.notify(it.disabled); return; }
    if (G.money < it.price) { this.notify("You can't afford that."); return; }
    if (it.kind === 'custom') {
      if (it.buy() === false) return;
      if (it.price) { G.money -= it.price; SFX.cash(); }
      if (G.menuShop) this.renderShop();
      G.save && G.save();
      return;
    }
    if (it.kind === 'weapon' && WEAPONS[it.value].melee && P.owned.has(it.value)) { this.notify('You already have one.'); return; }
    if (it.kind === 'ammoall') {
      const guns = GUNS.filter((w) => P.owned.has(w) && WEAPONS[w].refill);
      if (!guns.length) { this.notify("You don't own any guns yet."); return; }
      const cost = guns.reduce((s, w) => s + WEAPONS[w].refill[1], 0);
      if (G.money < cost) { this.notify(`That's $${cost.toLocaleString()} for all of them. You can't afford it.`); return; }
      G.money -= cost; SFX.cash();
      for (const w of guns) P.ammo[w] = (P.ammo[w] || 0) + WEAPONS[w].refill[0];
      this.notify(`Restocked ${guns.map((w) => WEAPONS[w].name).join(', ')} for <b>$${cost.toLocaleString()}</b>.`);
      this.renderShop(); G.save && G.save();
      return;
    }
    G.money -= it.price; SFX.cash();
    if (it.kind === 'weapon') {
      const w = it.value, wd = WEAPONS[w];
      P.owned.add(w);
      if (wd.buy) P.ammo[w] = (P.ammo[w] || 0) + wd.buy;
      P.equip(w);
      if (wd.clip && !P.clip[w]) P.reload();
      this.notify(`Bought <b>${wd.name}</b>. Hold <b>Tab</b> for the weapon wheel, or press <b>${WEAPON_ORDER.indexOf(w) + 1}</b>.`);
    } else if (it.kind === 'ammo') { P.ammo[it.value] += it.amount; P.owned.has(it.value) || this.notify('(You don\'t own that gun yet.)'); this.notify(`+${it.amount} ${it.value} ammo`); }
    else if (it.kind === 'armor') { P.armor = 100; this.notify('Body armor equipped.'); }
    else if (it.kind === 'heal') {
      const nm = it.name.split(' (')[0];
      if (P.health >= 100) { P.items = P.items || {}; P.items[nm] = P.items[nm] || { n: 0, hp: it.value }; P.items[nm].n++; this.notify(`${nm} saved to your inventory (<b>I</b>).`); }
      else { P.health = Math.min(100, P.health + it.value); this.notify(`${nm}: +${it.value} HP`); }
    }
    else if (it.kind === 'outfit') { recolor(P, { ...P.look, shirt: pick(SHIRTS), pants: pick(PANTS) }); this.notify('Looking sharp.'); }
    else if (it.kind === 'lottery') {
      const r = Math.random();
      const win = r < 0.02 ? 1000 : r < 0.12 ? 100 : r < 0.35 ? 20 : 0;
      G.money += win;
      this.notify(win ? `Scratch ticket: you won <b>$${win}</b>!` : 'Scratch ticket: no luck.');
    }
    this.renderShop();
    G.save && G.save();
  },
  closeMenu() { G.menuShop = null; G.uiOpen = !!G.dialogPed; this.el.menu.style.display = 'none'; },
};
