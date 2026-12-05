// Procedural canvas textures (no external image files needed)
import * as THREE from 'three';

function cnv(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function noise(ctx, w, h, amt) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

export function asphalt() {
  const c = cnv(512, 512), x = c.getContext('2d');
  x.fillStyle = '#3a3b3e'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) {
    x.fillStyle = `rgba(${Math.random() < 0.5 ? '20,20,22' : '80,80,82'},${Math.random() * 0.12})`;
    x.beginPath();
    x.ellipse(Math.random() * 512, Math.random() * 512, 20 + Math.random() * 80, 10 + Math.random() * 50, Math.random() * 3, 0, 7);
    x.fill();
  }
  x.strokeStyle = 'rgba(15,15,15,0.5)';
  for (let i = 0; i < 6; i++) {
    x.lineWidth = 1 + Math.random();
    x.beginPath();
    let px = Math.random() * 512, py = Math.random() * 512;
    x.moveTo(px, py);
    for (let k = 0; k < 8; k++) { px += (Math.random() - 0.5) * 60; py += (Math.random() - 0.5) * 60; x.lineTo(px, py); }
    x.stroke();
  }
  noise(x, 512, 512, 34);
  return tex(c);
}

export function sidewalk() {
  const c = cnv(512, 512), x = c.getContext('2d');
  x.fillStyle = '#a9a69f'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16; i++) {
    x.fillStyle = `rgba(${Math.random() < 0.5 ? 60 : 200},${Math.random() < 0.5 ? 60 : 200},${Math.random() < 0.5 ? 60 : 190},0.06)`;
    x.fillRect((i % 4) * 128, Math.floor(i / 4) * 128, 128, 128);
  }
  for (let i = 0; i < 25; i++) {
    x.fillStyle = `rgba(40,35,30,${Math.random() * 0.1})`;
    x.beginPath(); x.arc(Math.random() * 512, Math.random() * 512, 5 + Math.random() * 25, 0, 7); x.fill();
  }
  x.strokeStyle = 'rgba(40,40,40,0.45)'; x.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, 512); x.stroke();
    x.beginPath(); x.moveTo(0, i * 128); x.lineTo(512, i * 128); x.stroke();
  }
  noise(x, 512, 512, 22);
  return tex(c);
}

export function grass() {
  const c = cnv(256, 256), x = c.getContext('2d');
  x.fillStyle = '#3f5a26'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const g = 70 + Math.random() * 60;
    x.fillStyle = `rgba(${g * 0.6},${g},${g * 0.35},0.6)`;
    x.fillRect(Math.random() * 256, Math.random() * 256, 1, 2 + Math.random() * 3);
  }
  return tex(c);
}

export function concrete(tint = '#8d8a84') {
  const c = cnv(256, 256), x = c.getContext('2d');
  x.fillStyle = tint; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 30; i++) {
    x.fillStyle = `rgba(30,30,30,${Math.random() * 0.08})`;
    x.fillRect(Math.random() * 256, Math.random() * 256, 30 + Math.random() * 60, 4 + Math.random() * 40);
  }
  noise(x, 256, 256, 30);
  return tex(c);
}

export function roof() {
  const c = cnv(256, 256), x = c.getContext('2d');
  x.fillStyle = '#5c5a57'; x.fillRect(0, 0, 256, 256);
  noise(x, 256, 256, 60);
  return tex(c);
}

// Building facade: one tile = 2 bays x 2 floors (7m x 7m)
export function facade(style) {
  const S = 512;
  const c = cnv(S, S), x = c.getContext('2d');
  const r = cnv(S, S), rx = r.getContext('2d');
  x.fillStyle = style.wall; x.fillRect(0, 0, S, S);
  rx.fillStyle = '#e0e0e0'; rx.fillRect(0, 0, S, S);
  if (style.brick) {
    x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 2;
    for (let yy = 0; yy < S; yy += 16) {
      x.beginPath(); x.moveTo(0, yy); x.lineTo(S, yy); x.stroke();
      for (let xx = (yy / 16) % 2 ? 0 : 24; xx < S; xx += 48) { x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx, yy + 16); x.stroke(); }
    }
  }
  noise(x, S, S, 18);
  const bays = 2, floors = 2;
  const bw = S / bays, fh = S / floors;
  for (let fy = 0; fy < floors; fy++) {
    for (let bx = 0; bx < bays; bx++) {
      const ww = bw * style.winW, wh = fh * style.winH;
      const wx = bx * bw + (bw - ww) / 2;
      const wy = fy * fh + (fh - wh) * 0.45;
      if (style.curtain) {
        // full glass with mullions
      } else {
        x.fillStyle = style.frame; x.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);
        x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(wx - 6, wy + wh + 2, ww + 12, 8);
      }
      const g = x.createLinearGradient(0, wy, 0, wy + wh);
      const lit = Math.random() < 0.12;
      if (lit) { g.addColorStop(0, '#c9b48a'); g.addColorStop(1, '#8a7452'); }
      else { g.addColorStop(0, style.glassTop); g.addColorStop(0.55, style.glass); g.addColorStop(1, style.glassBot); }
      x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
      if (Math.random() < 0.3) { x.fillStyle = 'rgba(220,215,200,0.55)'; x.fillRect(wx, wy, ww, wh * (0.2 + Math.random() * 0.5)); }
      x.fillStyle = style.frame; x.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      rx.fillStyle = '#1c1c1c'; rx.fillRect(wx, wy, ww, wh);
    }
  }
  if (style.curtain) {
    x.fillStyle = style.frame;
    for (let i = 0; i <= 4; i++) x.fillRect(i * S / 4 - 3, 0, 6, S);
    for (let i = 0; i <= 2; i++) x.fillRect(0, i * S / 2 - 10, S, 20);
  }
  return { map: tex(c), rough: tex(r, { srgb: false }) };
}

export const FACADES = [
  { wall: '#b8a98f', frame: '#e6dfd0', glass: '#2e3c4a', glassTop: '#6f8aa3', glassBot: '#1c242c', winW: 0.62, winH: 0.55 },
  { wall: '#8e4a36', frame: '#d9d2c4', glass: '#28333d', glassTop: '#5e7890', glassBot: '#161c22', winW: 0.5, winH: 0.6, brick: true },
  { wall: '#c9c6bf', frame: '#3b3f44', glass: '#2a3a48', glassTop: '#7d9ab5', glassBot: '#18222b', winW: 0.8, winH: 0.7 },
  { wall: '#3d4a55', frame: '#9aa4ad', glass: '#22313f', glassTop: '#87a6c2', glassBot: '#141c24', winW: 1.0, winH: 1.0, curtain: true },
  { wall: '#d8c7a4', frame: '#7a5c3c', glass: '#2c3642', glassTop: '#6b8297', glassBot: '#1a2027', winW: 0.55, winH: 0.5 },
  { wall: '#6f7c74', frame: '#e2e2dc', glass: '#26343f', glassTop: '#7895ad', glassBot: '#152029', winW: 0.7, winH: 0.62 },
];

export function interiorFloor() {
  const c = cnv(256, 256), x = c.getContext('2d');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    x.fillStyle = (i + j) % 2 ? '#d9d6cf' : '#bdb9b0';
    x.fillRect(i * 64, j * 64, 64, 64);
  }
  noise(x, 256, 256, 12);
  return tex(c);
}

export function interiorWall(color) {
  const c = cnv(256, 256), x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, 256, 256);
  x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 236, 256, 20);
  noise(x, 256, 256, 10);
  return tex(c);
}

export function ceiling() {
  const c = cnv(256, 256), x = c.getContext('2d');
  const e = cnv(256, 256), ex = e.getContext('2d');
  x.fillStyle = '#e8e8e4'; x.fillRect(0, 0, 256, 256);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(0,0,0,0.15)'; x.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, 256); x.stroke(); x.beginPath(); x.moveTo(0, i * 64); x.lineTo(256, i * 64); x.stroke(); }
  x.fillStyle = '#ffffff'; ex.fillStyle = '#ffffff';
  for (let i = 0; i < 2; i++) { x.fillRect(40 + i * 128, 20, 48, 216); ex.fillRect(40 + i * 128, 20, 48, 216); }
  return { map: tex(c), emissive: tex(e) };
}

export function waterNormal() {
  const S = 256;
  const h = new Float32Array(S * S);
  const waves = [];
  for (let i = 0; i < 14; i++) waves.push({ fx: Math.round((Math.random() - 0.5) * 16), fy: Math.round((Math.random() - 0.5) * 16), a: Math.random(), p: Math.random() * 7 });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin((w.fx * x + w.fy * y) / S * Math.PI * 2 + w.p) / (1 + Math.hypot(w.fx, w.fy) * 0.15);
    h[y * S + x] = v;
  }
  const c = cnv(S, S), x = c.getContext('2d');
  const img = x.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
    const dx = h[y * S + ((xx + 1) % S)] - h[y * S + ((xx - 1 + S) % S)];
    const dy = h[((y + 1) % S) * S + xx] - h[((y - 1 + S) % S) * S + xx];
    let nx = -dx * 1.4, ny = -dy * 1.4, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + xx) * 4;
    img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

export function sign(title, sub, bg, fg) {
  const c = cnv(1024, 192), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 192);
  g.addColorStop(0, bg); g.addColorStop(1, shade(bg, -0.35));
  x.fillStyle = g; x.fillRect(0, 0, 1024, 192);
  x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(10, 10, 1004, 172);
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 92px Impact, Arial Black, sans-serif';
  x.fillText(title, 512, sub ? 82 : 98);
  if (sub) { x.font = 'bold 34px Arial, sans-serif'; x.fillText(sub, 512, 152); }
  const t = tex(c, { repeat: false });
  return t;
}
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  r = Math.max(0, Math.min(255, r * (1 + f))); g = Math.max(0, Math.min(255, g * (1 + f))); b = Math.max(0, Math.min(255, b * (1 + f)));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function softDot() {
  const c = cnv(64, 64), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return tex(c, { repeat: false });
}

export function bloodDecal() {
  const c = cnv(128, 128), x = c.getContext('2d');
  x.fillStyle = 'rgba(90,0,0,0.9)';
  for (let i = 0; i < 9; i++) { x.beginPath(); x.arc(64 + (Math.random() - 0.5) * 50, 64 + (Math.random() - 0.5) * 50, 10 + Math.random() * 22, 0, 7); x.fill(); }
  return tex(c, { repeat: false });
}

export function skid() {
  const c = cnv(32, 64), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 32, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.3, 'rgba(10,10,10,0.75)'); g.addColorStop(0.7, 'rgba(10,10,10,0.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 64);
  return tex(c, { repeat: false });
}
