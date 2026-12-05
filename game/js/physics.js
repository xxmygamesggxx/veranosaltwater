// Static collision world: axis-aligned boxes in a spatial hash
export class StaticWorld {
  constructor(cell = 16) {
    this.cell = cell;
    this.cells = new Map();
    this.boxes = [];
    this.q = 0;
  }
  add(b) {
    if (b.minY === undefined) b.minY = -30;
    if (b.maxY === undefined) b.maxY = 300;
    b._q = 0;
    this.boxes.push(b);
    const c = this.cell;
    for (let ix = Math.floor(b.minX / c); ix <= Math.floor(b.maxX / c); ix++)
      for (let iz = Math.floor(b.minZ / c); iz <= Math.floor(b.maxZ / c); iz++) {
        const k = (ix + 1000) * 4000 + (iz + 1000);
        let arr = this.cells.get(k);
        if (!arr) this.cells.set(k, (arr = []));
        arr.push(b);
      }
    return b;
  }
  remove(b) {
    const i = this.boxes.indexOf(b); if (i < 0) return;
    this.boxes.splice(i, 1);
    const c = this.cell;
    for (let ix = Math.floor(b.minX / c); ix <= Math.floor(b.maxX / c); ix++)
      for (let iz = Math.floor(b.minZ / c); iz <= Math.floor(b.maxZ / c); iz++) {
        const arr = this.cells.get((ix + 1000) * 4000 + (iz + 1000)); if (!arr) continue;
        const j = arr.indexOf(b); if (j >= 0) arr.splice(j, 1);
      }
  }
  query(minX, minZ, maxX, maxZ, out) {
    out.length = 0;
    const q = ++this.q, c = this.cell;
    const x0 = Math.floor(minX / c), x1 = Math.floor(maxX / c);
    const z0 = Math.floor(minZ / c), z1 = Math.floor(maxZ / c);
    for (let ix = x0; ix <= x1; ix++)
      for (let iz = z0; iz <= z1; iz++) {
        const arr = this.cells.get((ix + 1000) * 4000 + (iz + 1000));
        if (!arr) continue;
        for (const b of arr) if (b._q !== q) { b._q = q; out.push(b); }
      }
    return out;
  }
}

export function circleAABB(x, z, r, b) {
  const cx = x < b.minX ? b.minX : x > b.maxX ? b.maxX : x;
  const cz = z < b.minZ ? b.minZ : z > b.maxZ ? b.maxZ : z;
  const dx = x - cx, dz = z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 > r * r) return null;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, nz: dz / d, depth: r - d, px: cx, pz: cz };
  }
  const l = x - b.minX, rr = b.maxX - x, t = z - b.minZ, bt = b.maxZ - z;
  const m = Math.min(l, rr, t, bt);
  if (m === l) return { nx: -1, nz: 0, depth: l + r, px: b.minX, pz: z };
  if (m === rr) return { nx: 1, nz: 0, depth: rr + r, px: b.maxX, pz: z };
  if (m === t) return { nx: 0, nz: -1, depth: t + r, px: x, pz: b.minZ };
  return { nx: 0, nz: 1, depth: bt + r, px: x, pz: b.maxZ };
}

const tmp = [];
// Push a vertical cylinder (radius r, standing at y with height h) out of static boxes
export function collideCircle(world, x, z, r, y, h, hits) {
  world.query(x - r, z - r, x + r, z + r, tmp);
  for (const b of tmp) {
    if (b.maxY <= y + 0.3 || b.minY >= y + h) continue;
    const hit = circleAABB(x, z, r, b);
    if (hit) {
      x += hit.nx * hit.depth;
      z += hit.nz * hit.depth;
      if (hits) { hit.box = b; hits.push(hit); }
    }
  }
  return [x, z];
}

export function rayAABB(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxT) {
  let t0 = 0, t1 = maxT;
  if (Math.abs(dx) < 1e-9) { if (ox < minX || ox > maxX) return -1; }
  else { let a = (minX - ox) / dx, c = (maxX - ox) / dx; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return -1; }
  if (Math.abs(dy) < 1e-9) { if (oy < minY || oy > maxY) return -1; }
  else { let a = (minY - oy) / dy, c = (maxY - oy) / dy; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return -1; }
  if (Math.abs(dz) < 1e-9) { if (oz < minZ || oz > maxZ) return -1; }
  else { let a = (minZ - oz) / dz, c = (maxZ - oz) / dz; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return -1; }
  return t0;
}

const tmp2 = [];
// Ray vs static boxes and the ground plane. dir must be normalized.
export function raycastStatic(world, ox, oy, oz, dx, dy, dz, maxT, groundY = 0.05) {
  const ex = ox + dx * maxT, ez = oz + dz * maxT;
  world.query(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), tmp2);
  let best = maxT, box = null;
  for (const b of tmp2) {
    if (b.noRay) continue;
    const t = rayAABB(ox, oy, oz, dx, dy, dz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, best);
    if (t >= 0 && t < best) { best = t; box = b; }
  }
  if (dy < -1e-4 && oy > groundY) {
    const tg = (oy - groundY) / -dy;
    if (tg < best) { best = tg; box = 'ground'; }
  }
  return { t: best, box };
}

export function losClear(world, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.01) return true;
  const r = raycastStatic(world, ax, ay, az, dx / len, dy / len, dz / len, len, -50);
  return r.t >= len - 0.3;
}
