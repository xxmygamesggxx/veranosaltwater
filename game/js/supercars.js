// Rare supercars: seven fictional marques (each with its own body kit, performance and engine voice),
// the Prestige Autohaus showroom in Commerce Park (rotating limited stock, bespoke paint, sell-back),
// and rare sightings of them in the city's traffic. Ownership, delivery and QuickFix tuning reuse cars.js.
import * as THREE from 'three';
import { G, pick, rand } from './game.js';
import { CAR_MODELS, Vehicle } from './vehicle.js';
import { makeCarModel } from './assets.js';
import { SOL_BLOCKS } from './metro.js';
import { Person } from './people.js';
import { randomLook } from './assets.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';
import { gameClock } from './weather.js';
import { deliverCar } from './cars.js';

// ------------------------------------------------------------------ the cars
// sound: osc types, base/span (Hz over the rev range), gears, harmonic ratio of the 2nd voice,
//        3rd voice ratio + gain (character), filter brightness, turbo whistle, crackle on lift-off
export const SUPERCARS = {
  ravello: { name: 'Ravello Fiamma V12', brand: 'Ravello', asset: 'super', price: 340000, accel: 23, top: 88, grip: 11, mass: 1500, hp: 950, color: 0xc4161c,
    blurb: 'Front-mid V12 grand tourer from Maranello-style coachbuilders. Screams to 9,000 rpm.', seat: [-0.48, -0.13], rarity: 2,
    kit: { wing: 'lip', splitter: 1, scoops: 1, exhaust: 4, stripe: 0xf2c200, lights: 'twin' },
    sound: { t1: 'sawtooth', t2: 'sawtooth', base: 95, span: 330, gears: 7, r2: 1.5, r3: 3, g3: 0.25, bright: 2200, turbo: 0, crackle: 0.4 } },
  tauro: { name: 'Tauro Furia SVR', brand: 'Tauro', asset: 'super', price: 420000, accel: 24, top: 90, grip: 10.8, mass: 1550, hp: 1000, color: 0x9bd21d,
    blurb: 'Wedge-shaped naturally aspirated V10 with a fighter-jet starter button. Loud. Very loud.', seat: [-0.48, -0.13], rarity: 2,
    kit: { wing: 'tall', splitter: 2, scoops: 2, exhaust: 2, hex: 1, lights: 'y' },
    sound: { t1: 'square', t2: 'sawtooth', base: 80, span: 300, gears: 7, r2: 1.25, r3: 2.5, g3: 0.35, bright: 2600, turbo: 0, crackle: 1 } },
  halden: { name: 'Halden MX-7 Longtail', brand: 'Halden', asset: 'sports', price: 310000, accel: 25, top: 86, grip: 12, mass: 1300, hp: 820, color: 0xff7a00,
    blurb: 'Carbon tub, twin-turbo V8, dihedral doors. Built by a racing team that got bored of racing.', seat: undefined, rarity: 2,
    kit: { wing: 'long', splitter: 2, scoops: 1, exhaust: 2, snorkel: 1, lights: 'blade' },
    sound: { t1: 'sawtooth', t2: 'triangle', base: 62, span: 220, gears: 7, r2: 0.5, r3: 2, g3: 0.15, bright: 1500, turbo: 1, crackle: 0.5 } },
  belmonte: { name: 'Belmonte Vesta W16', brand: 'Belmonte', asset: 'super', price: 2900000, accel: 27, top: 118, grip: 11.5, mass: 1950, hp: 1400, color: 0x14306e,
    blurb: 'Quad-turbo W16 hyper-GT. 1,500 hp, two-tone paint, the fastest car anyone in Saltwater has seen.', seat: [-0.48, -0.13], rarity: 4,
    kit: { wing: 'active', splitter: 1, scoops: 0, exhaust: 'center', twoTone: 0x0b0b0e, horseshoe: 1, roofScoop: 1, lights: 'quad' },
    sound: { t1: 'sawtooth', t2: 'square', base: 48, span: 160, gears: 7, r2: 0.5, r3: 1.5, g3: 0.3, bright: 1100, turbo: 1.4, crackle: 0 } },
  kessler: { name: 'Kessler 9R RS', brand: 'Kessler', asset: 'sports', price: 230000, accel: 22, top: 84, grip: 12.2, mass: 1420, hp: 850, color: 0xc9ccd2,
    blurb: 'Rear-engined flat-six track weapon with a swan-neck wing. Revs like a motorbike.', seat: undefined, rarity: 1,
    kit: { wing: 'swan', splitter: 1, scoops: 1, exhaust: 2, louvres: 1, lights: 'round' },
    sound: { t1: 'square', t2: 'sawtooth', base: 88, span: 300, gears: 7, r2: 0.75, r3: 2.25, g3: 0.3, bright: 2400, turbo: 0, crackle: 0.6 } },
  vargstrom: { name: 'Vargstrom Jotun', brand: 'Vargstrom', asset: 'super', price: 2400000, accel: 28, top: 114, grip: 11.8, mass: 1400, hp: 1100, color: 0xeeeeea,
    blurb: 'Swedish-style hypercar: twin-turbo V8, gearbox with no gears, roof stows in the nose.', seat: [-0.48, -0.13], rarity: 3,
    kit: { wing: 'tall', splitter: 2, scoops: 2, exhaust: 'center', carbon: 1, snorkel: 1, lights: 'blade' },
    sound: { t1: 'sawtooth', t2: 'square', base: 58, span: 250, gears: 1, r2: 0.5, r3: 2, g3: 0.2, bright: 1800, turbo: 1.2, crackle: 0.7 } },
  ashby: { name: 'Ashby Vantor V12', brand: 'Ashby', asset: 'sports', price: 285000, accel: 21, top: 87, grip: 10.6, mass: 1700, hp: 1000, color: 0x0f4a2e,
    blurb: 'British super-GT with a long bonnet, a hand-stitched cabin and a burbling V12.', seat: undefined, rarity: 1,
    kit: { wing: 'lip', splitter: 1, scoops: 0, exhaust: 4, vents: 1, grille: 1, lights: 'slim' },
    sound: { t1: 'sawtooth', t2: 'sawtooth', base: 70, span: 250, gears: 8, r2: 1.5, r3: 0.5, g3: 0.3, bright: 1400, turbo: 0, crackle: 0.3 } },
};
for (const [k, m] of Object.entries(SUPERCARS)) { if (m.seat === undefined) delete m.seat; m.supercar = true; CAR_MODELS[k] = m; }
G.supercarKeys = Object.keys(SUPERCARS);
const BESPOKE = [['Rosso Corsa', 0xc4161c], ['Verde Mantis', 0x9bd21d], ['Papaya', 0xff7a00], ['Bleu Nuit', 0x14306e], ['GT Silver', 0xc9ccd2], ['Pearl White', 0xeeeeea],
  ['Racing Green', 0x0f4a2e], ['Giallo Modena', 0xf2c200], ['Satin Black', 0x111214], ['Viola Parsifae', 0x5b2a86], ['Miami Teal', 0x14a3a0], ['Champagne', 0xd8c9a3]];

// ------------------------------------------------------------------ body kits (added on top of the base model)
const CARBON = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.35, metalness: 0.4 });
const CHROME = new THREE.MeshStandardMaterial({ color: 0xd9dce0, roughness: 0.15, metalness: 1 });
const DARKGL = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.1, metalness: 0.6 });
const LIGHT = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe8f0ff, emissiveIntensity: 2.2 });
const TAIL = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a1a, emissiveIntensity: 1.8 });
const accentMats = new Map();
const accent = (hex) => { if (!accentMats.has(hex)) accentMats.set(hex, new THREE.MeshPhysicalMaterial({ color: hex, metalness: 0.5, roughness: 0.3, clearcoat: 1 })); return accentMats.get(hex); };
const boxCache = new Map();
function bodyBox(model, asset) {
  if (boxCache.has(asset)) return boxCache.get(asset);
  const b = new THREE.Box3();
  b.setFromBufferAttribute(model.body.geometry.attributes.position);
  boxCache.set(asset, b);
  return b;
}
export function addKit(model, spec) {
  const K = spec.kit; if (!K) return;
  const bb = bodyBox(model, spec.asset);
  const W = bb.max.x - bb.min.x, zF = bb.max.z, zR = bb.min.z, top = bb.max.y, L = zF - zR;
  const deck = bb.min.y + (top - bb.min.y) * 0.62;        // rear deck / bonnet height
  const g = new THREE.Group(); g.name = 'kit';
  const add = (w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
  const cyl = (r, len, m, x, y, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); g.add(o); return o; };
  // front splitter + rear diffuser
  if (K.splitter) {
    add(W * 0.96, 0.05, 0.35 + 0.12 * K.splitter, CARBON, 0, 0.2, zF - 0.05);
    for (let i = -2; i <= 2; i++) add(0.04, 0.22, 0.6, CARBON, i * W * 0.15, 0.26, zR + 0.25);
    add(W * 0.9, 0.04, 0.6, CARBON, 0, 0.17, zR + 0.25);
  }
  // rear wing
  const wy = deck + 0.05;
  if (K.wing === 'lip') add(W * 0.82, 0.05, 0.22, CARBON, 0, deck + 0.04, zR + 0.18, -0.2);
  else if (K.wing === 'tall' || K.wing === 'swan' || K.wing === 'long' || K.wing === 'active') {
    const h = K.wing === 'tall' ? 0.55 : K.wing === 'swan' ? 0.5 : K.wing === 'active' ? 0.22 : 0.3;
    const span = K.wing === 'long' ? W * 1.0 : W * 0.9, chord = K.wing === 'long' ? 0.55 : 0.42;
    const zw = zR + (K.wing === 'long' ? 0.25 : 0.35);
    if (K.wing === 'swan') { for (const s of [-1, 1]) { add(0.05, h, 0.1, CARBON, s * W * 0.22, wy + h / 2, zw + 0.12); add(0.05, 0.08, 0.3, CARBON, s * W * 0.22, wy + h + 0.04, zw - 0.02); } }
    else for (const s of [-1, 1]) add(0.05, h, 0.28, CARBON, s * W * 0.3, wy + h / 2, zw);
    add(span, 0.05, chord, CARBON, 0, wy + h + 0.03, zw, -0.08);
    for (const s of [-1, 1]) add(0.03, 0.2, chord + 0.08, CARBON, s * span / 2, wy + h - 0.02, zw);
  }
  // side intakes
  if (K.scoops) for (const s of [-1, 1]) {
    add(0.08, 0.26, 0.85, DARKGL, s * (W / 2 - 0.01), 0.62, zR + L * 0.36);
    if (K.scoops > 1) add(0.06, 0.14, 0.5, CARBON, s * (W / 2 + 0.02), 0.82, zR + L * 0.38, 0, 0, s * 0.3);
  }
  // exhausts
  const ey = 0.38;
  if (K.exhaust === 'center') { add(0.6, 0.16, 0.08, DARKGL, 0, ey + 0.05, zR - 0.01); cyl(0.065, 0.14, CHROME, -0.14, ey + 0.05, zR - 0.02); cyl(0.065, 0.14, CHROME, 0.14, ey + 0.05, zR - 0.02); }
  else { const n = K.exhaust || 2; for (let i = 0; i < n; i++) { const x = n === 2 ? (i ? 0.45 : -0.45) : [-0.62, -0.42, 0.42, 0.62][i]; cyl(0.06, 0.16, CHROME, x * W / 1.9, ey, zR - 0.03); } }
  // details
  if (K.stripe) { add(0.28, 0.012, L * 0.98, accent(K.stripe), -0.18, top + 0.004, (zF + zR) / 2); add(0.28, 0.012, L * 0.98, accent(K.stripe), 0.18, top + 0.004, (zF + zR) / 2); }
  if (K.hex) for (const s of [-1, 1]) add(0.32, 0.1, 0.06, DARKGL, s * W * 0.28, 0.55, zR - 0.02);
  if (K.snorkel) add(0.32, 0.18, 0.9, CARBON, 0, top + 0.08, zR + L * 0.42);
  if (K.roofScoop) add(0.26, 0.16, 0.6, DARKGL, 0, top + 0.07, zR + L * 0.45);
  if (K.louvres) for (let i = 0; i < 5; i++) add(W * 0.5, 0.03, 0.05, CARBON, 0, deck + 0.02, zR + 0.55 + i * 0.12, -0.3);
  if (K.vents) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add(0.03, 0.04, 0.32, CHROME, s * (W / 2 + 0.005), 0.72 - i * 0.07, zF - L * 0.28);
  if (K.grille) add(W * 0.5, 0.2, 0.05, CHROME, 0, 0.5, zF + 0.01);
  if (K.horseshoe) { add(0.3, 0.32, 0.05, CHROME, 0, 0.5, zF + 0.015); add(0.24, 0.26, 0.05, DARKGL, 0, 0.5, zF + 0.03); }
  if (K.twoTone) {   // the signature chrome "C" line on each flank + a dark roof
    const m = accent(K.twoTone);
    for (const s of [-1, 1]) { const x = s * (W / 2 - 0.06); add(0.03, 0.42, 0.06, CHROME, x, 0.66, zF - L * 0.52); add(0.03, 0.06, 0.55, CHROME, x, 0.86, zF - L * 0.62); add(0.03, 0.06, 0.45, CHROME, x, 0.46, zF - L * 0.6); }
    add(W * 0.55, 0.012, L * 0.4, m, 0, top + 0.004, zF - L * 0.58);
  }
  if (K.carbon) for (const s of [-1, 1]) add(0.03, 0.12, L * 0.6, CARBON, s * (W / 2 + 0.01), 0.36, (zF + zR) / 2);
  // signature lights
  const ly = deck - 0.02;
  for (const s of [-1, 1]) {
    if (K.lights === 'y') { add(0.32, 0.03, 0.03, LIGHT, s * W * 0.32, ly, zF - 0.06, 0, 0, s * 0.5); add(0.32, 0.03, 0.03, TAIL, s * W * 0.32, ly, zR + 0.02, 0, 0, -s * 0.5); }
    else if (K.lights === 'blade') { add(0.38, 0.025, 0.03, LIGHT, s * W * 0.3, ly, zF - 0.05); add(W * 0.42, 0.025, 0.03, TAIL, s * W * 0.22, ly + 0.03, zR + 0.01); }
    else if (K.lights === 'quad') { for (let i = 0; i < 4; i++) add(0.05, 0.05, 0.03, LIGHT, s * (W * 0.24 + i * 0.07), ly, zF - 0.05); add(W * 0.46, 0.03, 0.03, TAIL, s * W * 0.23, ly + 0.02, zR + 0.01); }
    else if (K.lights === 'round') { const o = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), LIGHT); o.position.set(s * W * 0.34, ly + 0.02, zF + 0.0); g.add(o); add(W * 0.46, 0.03, 0.03, TAIL, s * W * 0.23, ly + 0.02, zR + 0.01); }
    else { add(0.3, 0.035, 0.03, LIGHT, s * W * 0.33, ly, zF - 0.05); add(0.12, 0.08, 0.03, TAIL, s * W * 0.36, ly, zR + 0.01); if (K.lights === 'twin') add(0.12, 0.08, 0.03, TAIL, s * W * 0.22, ly, zR + 0.01); }
  }
  model.root.add(g);
  model.kit = g;
}

// ------------------------------------------------------------------ the showroom (Prestige Autohaus)
const SR = {};
const money = (n) => '$' + Math.round(n).toLocaleString();
function pay(n) { if (G.money < n && !G.infiniteMoney) { UI.notify(`You need ${money(n)}.`); return false; } if (!G.infiniteMoney) G.money -= n; SFX.cash(); return true; }
const dayNo = () => Math.floor((9 * 60 + G.time + (G.clockOffset || 0)) / 1440);
const isOpen = () => { const h = gameClock().h; return h >= 9 && h < 21; };
const sold = {};   // day -> keys bought that day (stock is one of each)
// today's stock: always 4 of the 7, rarer cars show up less often (deterministic per day)
function stockToday() {
  const d = dayNo(), keys = Object.keys(SUPERCARS);
  const h = (k) => { const s = Math.sin((d + 1) * 91.7 + k.length * 13.1 + k.charCodeAt(0) * 3.3 + k.charCodeAt(1)) * 43758.5; return s - Math.floor(s); };
  const ranked = keys.map((k) => ({ k, v: h(k) * (1 + SUPERCARS[k].rarity * 0.35) })).sort((a, b) => a.v - b.v);
  return ranked.slice(0, 4).map((r) => r.k);
}
const owns = (k) => (G.garage || []).find((e) => e.model === k);

function buildShowroom() {
  const blk = SOL_BLOCKS.find((b) => b.reserved === 'showroom');
  if (!blk) return;
  SR.blk = blk;
  const x0 = blk.minX + 8, x1 = blk.maxX - 8, z0 = blk.minZ + 6, z1 = z0 + 34, H = 8.5, cx = (x0 + x1) / 2;
  Object.assign(SR, { x0, x1, z0, z1, cx, door: [cx, z0 - 2.5], desk: [cx, z1 - 5] });
  const g = new THREE.Group(); g.name = 'Prestige Autohaus';
  const M = (c, r = 0.6, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const floorM = M(0xe9e7e2, 0.12, 0.1), wallM = M(0x23262b, 0.5, 0.3), glass = new THREE.MeshPhysicalMaterial({ color: 0x9fb6c4, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.2, depthWrite: false });
  const box = (w, h, d, m, x, y, z, solid) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = m !== glass; o.receiveShadow = true; g.add(o);
    if (solid) G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y - h / 2, maxY: y + h / 2 });
    return o;
  };
  // plaza + forecourt
  box(blk.maxX - blk.minX, 0.06, blk.maxZ - blk.minZ, M(0x6b6e73, 0.8), (blk.minX + blk.maxX) / 2, 0.17, (blk.minZ + blk.maxZ) / 2);
  box(x1 - x0, 0.1, z1 - z0, floorM, cx, 0.2, (z0 + z1) / 2);
  // back wall (solid, dark), side + front glass with a door gap
  box(x1 - x0, H, 0.5, wallM, cx, H / 2, z1, true);
  for (const x of [x0, x1]) box(0.3, H, z1 - z0, glass, x, H / 2, (z0 + z1) / 2, true);
  const gap = 7;
  box((x1 - x0 - gap) / 2, H, 0.2, glass, (x0 + cx - gap / 2) / 2, H / 2, z0, true);
  box((x1 - x0 - gap) / 2, H, 0.2, glass, (x1 + cx + gap / 2) / 2, H / 2, z0, true);
  box(gap, 1.6, 0.25, wallM, cx, H - 0.8, z0);                                         // door lintel
  for (let x = x0; x <= x1 + 0.1; x += (x1 - x0) / 6) box(0.25, H, 0.25, wallM, x, H / 2, z0, true);   // mullions
  box(x1 - x0 + 2, 0.5, z1 - z0 + 2, wallM, cx, H + 0.25, (z0 + z1) / 2);                 // roof slab
  box(x1 - x0 + 2, 0.12, 3, M(0x2a2d33, 0.4, 0.5), cx, H - 0.5, z0 - 1.6);               // canopy
  // sign on the roof edge
  const can = document.createElement('canvas'); can.width = 1024; can.height = 128;
  const c = can.getContext('2d'); c.fillStyle = '#0d0e10'; c.fillRect(0, 0, 1024, 128);
  c.fillStyle = '#d8c48a'; c.font = 'bold 74px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('PRESTIGE  AUTOHAUS', 512, 66);
  const tex = new THREE.CanvasTexture(can); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(26, 3.2), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(cx, H + 2.1, z0 - 1.05); sign.rotation.y = Math.PI; g.add(sign);
  box(26.4, 3.6, 0.3, wallM, cx, H + 2.1, z0 - 0.85);
  // reception desk, plants, lights
  box(6, 1.1, 1.2, M(0x0e0f11, 0.2, 0.5), cx, 0.75, SR.desk[1] + 1.4, true);
  box(6.2, 0.06, 1.4, M(0xd8c48a, 0.25, 0.9), cx, 1.33, SR.desk[1] + 1.4);
  for (const x of [x0 + 1.5, x1 - 1.5]) { box(1, 1, 1, M(0x1a1a1a), x, 0.7, z1 - 1.5, true); box(1.2, 1.6, 1.2, M(0x2f6b2a, 0.9), x, 2, z1 - 1.5); }
  for (let i = 0; i < 4; i++) { const pl = new THREE.PointLight(0xfff1d6, 25, 22, 1.6); pl.position.set(x0 + (x1 - x0) * (i + 0.5) / 4, H - 0.8, (z0 + z1) / 2); g.add(pl); }
  G.scene.add(g);
  // turntables (4 display bays) + one outside on the forecourt for today's hero car
  SR.bays = [];
  const bz = (z0 + z1) / 2 - 1;
  const bxs = [x0 + (x1 - x0) * 0.16, x0 + (x1 - x0) * 0.39, x0 + (x1 - x0) * 0.61, x0 + (x1 - x0) * 0.84];
  for (const x of bxs) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.18, 40), M(0x30333a, 0.25, 0.8)); t.position.set(x, 0.3, bz); G.scene.add(t);
    G.static.add({ minX: x - 2.5, maxX: x + 2.5, minZ: bz - 2.5, maxZ: bz + 2.5, minY: 0, maxY: 1.3 });
    SR.bays.push({ x, z: bz, disc: t, car: null, key: null, ang: Math.random() * 6 });
  }
  // the delivery spot: the curb of the street in front (z = block.minZ - 7 is the road centreline)
  SR.carSpot = [cx + 14, blk.minZ - 4.3, Math.PI / 2];
  SR.kiosk = { x: SR.desk[0], z: SR.desk[1] - 0.2, r: 3, label: 'Prestige Autohaus (supercars)', open: openShowroom };
  (G.kiosks || (G.kiosks = [])).push(SR.kiosk);
}
function displayCar(bay, key) {
  if (bay.key === key) return;
  if (bay.car) { G.scene.remove(bay.car.root); bay.car = null; }
  bay.key = key;
  if (!key) return;
  const spec = SUPERCARS[key];
  const m = makeCarModel(false, spec.color, spec.asset);
  addKit(m, spec);
  m.root.position.set(bay.x, 0.39, bay.z);
  G.scene.add(m.root);
  bay.car = m;
}
function refreshDisplay() {
  const s = stockToday(), gone = sold[dayNo()] || [];
  SR.bays.forEach((b, i) => displayCar(b, gone.includes(s[i]) ? null : s[i]));
  SR.stockDay = dayNo();
}
function staff() {
  if (SR.clerk && !SR.clerk.dead && !SR.clerk.removed) return;
  const look = { ...randomLook('ped'), shirt: 0x111214, pants: 0x111214, shoes: 0x0a0a0a };
  const p = new Person('ped', SR.desk[0], SR.desk[1] + 3, { look });
  p.name = pick(['Valentina', 'Marco', 'Sofia', 'Luca', 'Isabella']); p.noFreeze = true; p.keep = true;
  p.task = (p, dt) => { const d = p.goTo(SR.desk[0], SR.desk[1] + 2.6, 1.1, dt, 7); if (d < 0.4) { p.heading = Math.PI; p.pose = 'talk'; } };
  SR.clerk = p;
}

function openShowroom() {
  if (!isOpen()) { UI.notify('<b>Prestige Autohaus</b> is closed. Open 09:00 to 21:00, by appointment only.'); return; }
  const stock = stockToday(), gone = sold[dayNo()] || (sold[dayNo()] = []);
  const items = () => {
    const list = [];
    for (const key of stock) {
      const m = SUPERCARS[key], e = owns(key);
      if (e) continue;
      const out = gone.includes(key);
      list.push({ kind: 'custom', name: `${m.name}${m.rarity >= 3 ? '  ★ RARE' : ''}`, note: `${m.blurb} • ${Math.round(m.top * 3.6)} km/h`,
        price: m.price, disabled: out ? 'Sold. A new allocation arrives tomorrow.' : null,
        buy: () => {
          const entry = { model: key, color: m.color, up: { engine: 0, armor: 0, nitro: false } };
          G.garage.push(entry); gone.push(key);
          deliverCar(entry, SR.carSpot);
          refreshDisplay();
          UI.notify(`🔑 The <b>${m.name}</b> is yours. It's waiting at the curb outside, engine warm.`, 6000);
          SR.clerk && SR.clerk.say && SR.clerk.say(pick(['Congratulations. Please, drive it gently for the first 500 km.', 'An excellent choice. Only a handful were made.', 'Welcome to the family.']));
          SFX.star(); G.save && G.save(); return true;
        } });
    }
    const mine = (G.garage || []).filter((e) => SUPERCARS[e.model]);
    for (const e of mine) {
      const m = SUPERCARS[e.model];
      list.push({ kind: 'custom', name: `${m.name}: bring it round`, note: e.wrecked ? 'wrecked: bodyshop rebuild' : 'delivered to the curb outside',
        price: e.wrecked ? Math.round(m.price * 0.04) : 0, tag: e.wrecked ? undefined : 'DELIVER',
        disabled: G.player.vehicle === G.myCar && G.myCar && G.myCar.modelKey === e.model ? "You're driving it." : null,
        buy: () => { if (!deliverCar(e, SR.carSpot)) return false; UI.notify(`Your <b>${m.name}</b> is at the curb.`); return true; } });
      list.push({ kind: 'custom', name: `${m.name}: bespoke paint`, note: `currently ${(BESPOKE.find((b) => b[1] === e.color) || ['custom'])[0]}, choose from ${BESPOKE.length} factory colours`, price: 12000,
        buy: () => { bespokeMenu(e); return false; } });
      list.push({ kind: 'custom', name: `${m.name}: sell back`, note: 'the dealer pays 65% of list price', price: 0, tag: '+' + money(m.price * 0.65),
        disabled: G.player.vehicle && G.player.vehicle.modelKey === e.model ? 'Get out of it first.' : null,
        buy: () => {
          G.garage.splice(G.garage.indexOf(e), 1);
          if (G.myCar && G.myCar.modelKey === e.model && !G.myCar.removed) { G.myCar.remove(); G.myCar = null; }
          if (!G.infiniteMoney) G.money += Math.round(m.price * 0.65); SFX.cash();
          UI.notify(`Sold the ${m.name} for <b>${money(m.price * 0.65)}</b>.`); G.save && G.save(); return true;
        } });
    }
    if (!list.length) list.push({ kind: 'custom', name: 'Nothing in stock you don\'t already own', price: 0, disabled: 'Come back tomorrow.' });
    return list;
  };
  UI.openShop({ type: 'kiosk', kiosk: SR.kiosk, info: { title: 'PRESTIGE AUTOHAUS', sub: `TODAY'S ALLOCATION • ${stock.length} CARS • ONE OF EACH`, items, greet: ['Welcome to Prestige.', 'Can I offer you an espresso while you look?', 'Every car here is one of a handful.'] } });
}
function bespokeMenu(e) {
  const items = BESPOKE.map(([n, hex]) => ({ kind: 'custom', name: n, price: 12000, disabled: e.color === hex ? 'Already this colour.' : null,
    buy: () => {
      e.color = hex;
      if (G.myCar && !G.myCar.removed && G.myCar.modelKey === e.model) G.myCar.respray(hex);
      UI.notify(`Your ${SUPERCARS[e.model].name} is now <b>${n}</b>.`); return true;
    } }));
  UI.openShop({ type: 'kiosk', kiosk: SR.kiosk, info: { title: 'BESPOKE PAINT', sub: SUPERCARS[e.model].name.toUpperCase(), items, greet: [] } });
}

// ------------------------------------------------------------------ runtime
export function initSupercars() {
  buildShowroom();
  if (!SR.bays) return;
  refreshDisplay();
  G.showroom = SR;
}
export function updateSupercars(dt) {
  if (!SR.bays) return;
  const p = G.player.vehicle ? G.player.vehicle.pos : G.player.pos;
  const near = Math.abs(p.x - SR.cx) + Math.abs(p.z - SR.z0) < 260;
  if (near) {
    if (SR.stockDay !== dayNo()) refreshDisplay();
    for (const b of SR.bays) if (b.car) { b.ang += dt * 0.25; b.car.root.rotation.y = b.ang; b.disc.rotation.y = b.ang; }
    if (isOpen()) staff();
  }
}
G.addKit = addKit;
