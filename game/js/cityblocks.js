// Gran Solana city blocks: a mix of building types in every district so streets read like a real city.
// Houses: gabled family homes, hip-roof homes, Spanish stucco, modern cubes, cottages, townhouse rows,
// villas + mansions. City: balcony apartments, brick walk-ups, offices, mixed-use (shops below, flats
// above), hotels, towers (setback, cylinder, twin, crowned, stepped), churches, schools, parks, petrol
// stations, strip malls, warehouses and car parks.
import * as THREE from 'three';
import * as TX from './textures.js';

// a gable roof prism: ridge along x, base at y = 0, centred
function prismGeo(w, d, h) {
  const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  const t = [
    [x0, 0, z1], [x1, 0, z1], [x1, h, 0], [x0, 0, z1], [x1, h, 0], [x0, h, 0],
    [x1, 0, z0], [x0, 0, z0], [x0, h, 0], [x1, 0, z0], [x0, h, 0], [x1, h, 0],
    [x1, 0, z1], [x1, 0, z0], [x1, h, 0],
    [x0, 0, z0], [x0, 0, z1], [x0, h, 0],
  ];
  const pos = new Float32Array(t.flat()), uv = new Float32Array(t.length * 2);
  t.forEach((p, i) => { uv[i * 2] = (p[0] + p[2]) / 3; uv[i * 2 + 1] = p[1] / 3; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
function scaleUV(g, su, sv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; }

export function buildCityBlocks(K) {
  const { B, M, R, GLASS, FAC, roofDark, glassDoor, poolMat, hedge, lawn, fenceMat, steelM, col, trees, palms, signQuad, isTowerLot, blocks } = K;
  const pick = (a) => a[Math.floor(R() * a.length)];
  const rr = (a, b) => a + R() * (b - a);
  const wpick = (opts) => { let s = 0; for (const o of opts) s += o[1]; let r = R() * s; for (const o of opts) { r -= o[1]; if (r <= 0) return o[0]; } return opts[0][0]; };
  const glassBase = { glass: '#2e3c4a', glassTop: '#6f8aa3', glassBot: '#1c242c' };
  const fac = (st) => { const f = TX.facade({ ...glassBase, winW: 0.5, winH: 0.5, ...st }); return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, metalness: 0.05 }); };
  const HOUSE = [
    fac({ wall: '#efe3c8', frame: '#ffffff' }), fac({ wall: '#eec3a6', frame: '#fff6e8' }), fac({ wall: '#cfe5d4', frame: '#ffffff' }),
    fac({ wall: '#bcd3e6', frame: '#ffffff' }), fac({ wall: '#f2d98c', frame: '#ffffff' }), fac({ wall: '#9a4a36', frame: '#e8e0d0', brick: true }),
    fac({ wall: '#c9a77c', frame: '#f2ece0', brick: true }), fac({ wall: '#d8cbe6', frame: '#ffffff' }), fac({ wall: '#f6f1e7', frame: '#3b3f44' }),
  ];
  const STUCCO = [fac({ wall: '#f3dcc0', frame: '#7a4a2a', winW: 0.42, winH: 0.55 }), fac({ wall: '#f7ecd9', frame: '#6b3d22', winW: 0.42, winH: 0.55 }), fac({ wall: '#e9b48f', frame: '#ffffff', winW: 0.42, winH: 0.55 })];
  const MODERN = [fac({ wall: '#f4f4f2', frame: '#1d1f22', winW: 0.9, winH: 0.72 }), fac({ wall: '#cfcfcb', frame: '#1d1f22', winW: 0.95, winH: 0.75 }), fac({ wall: '#2f3338', frame: '#c9a676', winW: 0.9, winH: 0.72 })];
  const APT = [
    fac({ wall: '#d6cbb5', frame: '#ffffff', winW: 0.6, winH: 0.55 }), fac({ wall: '#8e4a36', frame: '#d9d2c4', winW: 0.5, winH: 0.6, brick: true }),
    fac({ wall: '#6e3b2c', frame: '#efe6d6', winW: 0.5, winH: 0.6, brick: true }), fac({ wall: '#c9c6bf', frame: '#3b3f44', winW: 0.8, winH: 0.7 }),
    fac({ wall: '#e8dcc4', frame: '#5b6a75', winW: 0.65, winH: 0.6 }), fac({ wall: '#a9b8c2', frame: '#ffffff', winW: 0.65, winH: 0.6 }),
    fac({ wall: '#f0c9a0', frame: '#ffffff', winW: 0.6, winH: 0.55 }), ...FAC,
  ];
  const BRICK = [APT[1], APT[2], FAC[1]];
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const ROOFS = [0xb5532f, 0x4a4f57, 0x6b4a36, 0x3f6b4f, 0x8e2b22, 0x5a6c80, 0x8a8a82].map((c) => mat(c));
  const terracotta = ROOFS[0], white = mat(0xf2f0ea), stone = mat(0xd8d0bc), dark = mat(0x2a2c30), wood = mat(0x7a5534), gold = mat(0xd9a83a, { metalness: 0.8, roughness: 0.3 });
  const AWN = [0xc0392b, 0x2a9d8f, 0x1d3557, 0xe9c46a, 0x6d597a, 0x2b9348].map((c) => mat(c));
  const field = mat(0x4f8a3a), track = mat(0xb5553c), flowers = [0xe63946, 0xf4a261, 0xffd166, 0xb5179e, 0xffffff].map((c) => mat(c));
  const concrete = M.concrete, asphalt = M.asphalt;
  let signI = 0, hotelI = 20;

  // ---------------------------------------------------------------- lot frames
  // a lot: front-left corner (ox, oz) on the street edge, `u` runs along the street, `n` points at the street.
  // local (t along 0..W, q depth 0..D inward from the street)
  const lotFrame = (x0, x1, z0, z1, front) => {
    const F = {
      '+z': { ox: x0, oz: z1, ux: 1, uz: 0, nx: 0, nz: 1, W: x1 - x0, D: z1 - z0 },
      '-z': { ox: x1, oz: z0, ux: -1, uz: 0, nx: 0, nz: -1, W: x1 - x0, D: z1 - z0 },
      '+x': { ox: x1, oz: z1, ux: 0, uz: -1, nx: 1, nz: 0, W: z1 - z0, D: x1 - x0 },
      '-x': { ox: x0, oz: z0, ux: 0, uz: 1, nx: -1, nz: 0, W: z1 - z0, D: x1 - x0 },
    }[front];
    return { ...F, front };
  };
  const W2 = (L, t, q) => [L.ox + L.ux * t - L.nx * q, L.oz + L.uz * t - L.nz * q];
  const rect = (L, t0, t1, q0, q1) => { const a = W2(L, t0, q0), b = W2(L, t1, q1); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]; };
  const lbox = (L, t0, t1, q0, q1, y0, y1, side, top, solid = true, tile) => {
    const [x0, x1, z0, z1] = rect(L, t0, t1, q0, q1);
    B.box(x0, x1, y0, y1, z0, z1, side, top, tile || [7, 7], [8, 8]);
    if (solid) col(x0, x1, z0, z1, Math.min(0, y0), y1);
    return [x0, x1, z0, z1];
  };
  const lflat = (L, t0, t1, q0, q1, y, m, tile = 6) => { const [x0, x1, z0, z1] = rect(L, t0, t1, q0, q1); B.flat(m, x0, x1, z0, z1, y, tile); };
  // a quad on a street-facing wall at depth q (faces the street)
  const lquad = (L, m, t0, t1, q, y0, y1, uvs = [0, 0, 1, 1]) => {
    const [px, pz] = W2(L, t0, q - 0.03);
    B.quad(m, [px, y0, pz], [L.ux * (t1 - t0), 0, L.uz * (t1 - t0)], [0, y1 - y0, 0], ...uvs);
  };
  const lsign = (L, t0, t1, q, y0, y1, idx) => { const [px, pz] = W2(L, t0, q - 0.05); signQuad(idx, [px, y0, pz], [L.ux * (t1 - t0), 0, L.uz * (t1 - t0)], [0, y1 - y0, 0]); };
  const ltree = (L, t, q, s = 1, palm = false) => { const [x, z] = W2(L, t, q); (palm ? palms : trees).push({ x, y: 0.15, z, rot: R() * 6, scale: s * rr(0.85, 1.2) }); };
  // gable roof over a local rect; ridge parallel to the street (along) or across it
  const lgable = (L, t0, t1, q0, q1, y, h, m, along = true) => {
    const [x0, x1, z0, z1] = rect(L, t0 - 0.5, t1 + 0.5, q0 - 0.5, q1 + 0.5);
    const w = x1 - x0, d = z1 - z0, ridgeX = (along && L.ux !== 0) || (!along && L.ux === 0);
    const g = ridgeX ? prismGeo(w, d, h) : prismGeo(d, w, h).rotateY(Math.PI / 2);
    B.geom(g, m, new THREE.Matrix4().makeTranslation((x0 + x1) / 2, y, (z0 + z1) / 2));
  };
  const lhip = (L, t0, t1, q0, q1, y, h, m) => {
    const [x0, x1, z0, z1] = rect(L, t0 - 0.5, t1 + 0.5, q0 - 0.5, q1 + 0.5);
    const g = new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4);
    B.geom(g, m, new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, y + h / 2, (z0 + z1) / 2), new THREE.Quaternion(), new THREE.Vector3((x1 - x0) / Math.SQRT2, h, (z1 - z0) / Math.SQRT2)));
  };
  const parapet = (L, t0, t1, q0, q1, y, m = white, h = 0.9) => {
    lbox(L, t0, t1, q0, q0 + 0.3, y, y + h, m, m, false); lbox(L, t0, t1, q1 - 0.3, q1, y, y + h, m, m, false);
    lbox(L, t0, t0 + 0.3, q0, q1, y, y + h, m, m, false); lbox(L, t1 - 0.3, t1, q0, q1, y, y + h, m, m, false);
  };
  const yard = (L) => lflat(L, 0.2, L.W - 0.2, 0.2, L.D - 0.2, 0.17, lawn);
  const frontFence = (L, gap0, gap1, kind) => {
    if (kind === 'none') return;
    const m = kind === 'hedge' ? hedge : kind === 'wall' ? white : fenceMat, h = kind === 'hedge' ? 1.2 : kind === 'wall' ? 1.1 : 0.9;
    if (gap0 > 0.6) lbox(L, 0.3, gap0, 0.3, 0.5, 0.15, h, m, m, false);
    if (gap1 < L.W - 0.6) lbox(L, gap1, L.W - 0.3, 0.3, 0.5, 0.15, h, m, m, false);
  };
  const pool = (L, t0, t1, q0, q1) => { lbox(L, t0 - 0.4, t1 + 0.4, q0 - 0.4, q1 + 0.4, 0.15, 0.3, white, white, false); lflat(L, t0, t1, q0, q1, 0.31, poolMat, 4); };
  const flowerBed = (L, t0, t1, q) => { for (let t = t0; t < t1; t += 0.8) lbox(L, t, t + 0.5, q, q + 0.5, 0.15, rr(0.35, 0.6), flowers[Math.floor(R() * flowers.length)], hedge, false); };
  const door = (L, t, q, w = 1.1) => lquad(L, glassDoor, t - w / 2, t + w / 2, q, 0.2, 2.3);
  const driveway = (L, t0, t1, q1) => lflat(L, t0, t1, 0, q1, 0.19, concrete, 4);

  // ---------------------------------------------------------------- homes
  function homeBase(L, hw, hd, floors, wallM) {
    const sb = rr(4, 7), t0 = Math.max(1.2, (L.W - hw) / 2 + rr(-1.5, 1.5)), t1 = Math.min(L.W - 1.2, t0 + hw);
    yard(L);
    const top = 0.15 + floors * 3.3;
    lbox(L, t0, t1, sb, sb + hd, 0.15, top, wallM, null);
    door(L, (t0 + t1) / 2, sb); lflat(L, (t0 + t1) / 2 - 0.7, (t0 + t1) / 2 + 0.7, 0, sb, 0.2, concrete, 4);
    return { t0, t1, sb, top, q1: sb + hd };
  }
  function garageSide(L, h) {
    // an attached single garage + driveway on whichever side has room
    if (Math.max(h.t0, L.W - h.t1) < 4.8) { driveway(L, h.t0 + 0.6, h.t0 + 3.8, h.sb); lquad(L, dark, h.t0 + 0.8, h.t0 + 3.6, h.sb, 0.2, 2.4); return [h.t0, h.t0 + 4]; }
    const left = h.t0 > L.W - h.t1, g0 = left ? h.t0 - 4.4 : h.t1, g1 = left ? h.t0 : h.t1 + 4.4;
    lbox(L, g0, g1, h.sb + 0.6, h.sb + 6.6, 0.15, 3.0, fenceMat, pick(ROOFS));
    lquad(L, dark, g0 + 0.4, g1 - 0.4, h.sb + 0.6, 0.2, 2.6);
    driveway(L, g0 + 0.3, g1 - 0.3, h.sb + 0.6);
    return [g0, g1];
  }
  function houseGable(L) {
    const floors = R() < 0.55 ? 2 : 1, hw = Math.min(14, L.W - 6), hd = rr(8.5, 11.5);
    const h = homeBase(L, hw, hd, floors, pick(HOUSE));
    lgable(L, h.t0, h.t1, h.sb, h.q1, h.top, rr(2.2, 3.4), pick(ROOFS), R() < 0.7);
    const [g0, g1] = garageSide(L, h);
    if (R() < 0.5) { lbox(L, h.t0 + 1, h.t1 - 1, h.sb - 2, h.sb, 2.7, 2.9, white, white, false); for (const t of [h.t0 + 1.1, h.t1 - 1.2]) lbox(L, t, t + 0.15, h.sb - 1.9, h.sb - 1.75, 0.15, 2.7, white, white, false); }
    frontFence(L, Math.min(g0, (h.t0 + h.t1) / 2 - 0.8), Math.max(g1, (h.t0 + h.t1) / 2 + 0.8), pick(['picket', 'hedge', 'none', 'picket']));
    if (R() < 0.8) ltree(L, R() < 0.5 ? 2 : L.W - 2, 2.5);
    if (L.D - h.q1 > 8 && R() < 0.3) pool(L, h.t0 + 1, Math.min(h.t1 - 1, h.t0 + 7), h.q1 + 2, h.q1 + 5.5);
    else if (L.D - h.q1 > 5) ltree(L, rr(2, L.W - 2), L.D - 3);
  }
  function houseHip(L) {
    const floors = R() < 0.6 ? 2 : 1, hw = Math.min(12, L.W - 6), hd = rr(9, 11.5);
    const h = homeBase(L, hw, hd, floors, pick(HOUSE));
    lhip(L, h.t0, h.t1, h.sb, h.q1, h.top, rr(2.4, 3.6), pick(ROOFS));
    const [g0, g1] = garageSide(L, h);
    flowerBed(L, h.t0 + 0.3, h.t1 - 0.3, h.sb - 1.2);
    frontFence(L, Math.min(g0, (h.t0 + h.t1) / 2 - 0.8), Math.max(g1, (h.t0 + h.t1) / 2 + 0.8), pick(['hedge', 'none', 'wall']));
    if (R() < 0.7) ltree(L, rr(2, L.W - 2), L.D - 3);
  }
  function houseSpanish(L) {
    const hw = Math.min(15, L.W - 5), hd = rr(10, 13), wallM = pick(STUCCO);
    const h = homeBase(L, hw, hd, 1, wallM);
    // a partial second storey set back, terracotta coping, arched dark entry, palms
    const t2 = h.t0 + hw * rr(0.35, 0.55);
    lbox(L, h.t0, t2, h.sb + 2, h.q1, h.top, h.top + 3.3, wallM, null);
    lgable(L, h.t0, t2, h.sb + 2, h.q1, h.top + 3.3, 1.6, terracotta, false);
    lbox(L, t2, h.t1, h.sb, h.q1, h.top, h.top + 0.45, terracotta, terracotta, false);
    lbox(L, h.t0 - 0.2, h.t1 + 0.2, h.sb - 0.25, h.sb, h.top - 0.35, h.top + 0.1, terracotta, terracotta, false);
    lquad(L, dark, (h.t0 + h.t1) / 2 - 1.2, (h.t0 + h.t1) / 2 + 1.2, h.sb, 0.2, 2.8);
    driveway(L, h.t1 + 0.5 < L.W - 3 ? h.t1 + 0.5 : 0.8, h.t1 + 0.5 < L.W - 3 ? L.W - 0.8 : 3.8, h.sb);
    frontFence(L, (h.t0 + h.t1) / 2 - 1, L.W - 0.3, 'wall');
    ltree(L, 2, 2.2, 1, true); if (R() < 0.6) ltree(L, L.W - 2, L.D - 2.5, 1, true);
    if (L.D - h.q1 > 8 && R() < 0.5) pool(L, h.t0 + 1, h.t0 + 7, h.q1 + 2, h.q1 + 5.5);
  }
  function houseModern(L) {
    const hw = Math.min(14, L.W - 5), hd = rr(9, 12), wallM = pick(MODERN);
    const h = homeBase(L, hw, hd, 1, wallM);
    // an upper box cantilevered toward the street, big glass on the ground floor, flat roofs
    const sh = rr(-2, 2);
    lbox(L, h.t0 + sh, h.t1 + sh - hw * 0.25, h.sb - 2, h.q1 - 1.5, h.top, h.top + 3.3, pick(MODERN), roofDark);
    lbox(L, h.t0, h.t1, h.sb, h.q1, h.top - 0.05, h.top, roofDark, roofDark, false);
    lquad(L, glassDoor, h.t0 + 0.6, h.t0 + hw * 0.55, h.sb, 0.25, 2.9);
    lquad(L, glassDoor, h.t0 + sh + 0.6, h.t1 + sh - hw * 0.25 - 0.6, h.sb - 2, h.top + 0.4, h.top + 2.9);
    driveway(L, Math.max(0.6, h.t1 - 4), h.t1 - 0.4, h.sb);
    frontFence(L, (h.t0 + h.t1) / 2 - 1, L.W, pick(['hedge', 'wall', 'none']));
    if (L.D - h.q1 > 7) pool(L, h.t0 + 0.8, h.t1 - 0.8, h.q1 + 1.5, h.q1 + 5);
    ltree(L, 1.8, 2, 0.9);
  }
  function cottage(L) {
    const hw = Math.min(9.5, L.W - 5), hd = rr(7, 9);
    const h = homeBase(L, hw, hd, 1, pick(HOUSE));
    lgable(L, h.t0, h.t1, h.sb, h.q1, h.top, rr(3.2, 4.2), pick(ROOFS), true);
    lbox(L, h.t1 - 2.2, h.t1 - 1.4, h.sb + 2, h.sb + 2.8, h.top, h.top + 3.4, BRICK[0], dark, false);   // chimney
    flowerBed(L, 0.8, L.W - 0.8, 1.0);
    frontFence(L, (h.t0 + h.t1) / 2 - 0.7, (h.t0 + h.t1) / 2 + 0.7, 'picket');
    ltree(L, L.W - 2, L.D - 3, 1.1); ltree(L, 2, L.D - 4, 0.9);
  }
  function townRow(L) {
    // narrow terraced houses, each its own colour + height, gables facing the street
    yard(L);
    const sb = rr(2, 4), hd = rr(10, 12);
    let t = 0.5;
    while (t < L.W - 4.5) {
      const w = Math.min(rr(4.8, 6.6), L.W - 0.5 - t);
      if (w < 4) break;
      const floors = R() < 0.5 ? 3 : 2, top = 0.15 + floors * 3.3;
      lbox(L, t, t + w, sb, sb + hd, 0.15, top, pick(HOUSE), null);
      lgable(L, t + 0.1, t + w - 0.1, sb, sb + hd, top, rr(2.2, 3), pick(ROOFS), false);
      door(L, t + w * 0.3, sb, 1);
      lbox(L, t + w * 0.3 - 0.7, t + w * 0.3 + 0.7, sb - 1.2, sb, 0.15, 0.55, stone, stone, false);   // stoop
      if (R() < 0.4) lbox(L, t + w * 0.55, t + w - 0.4, sb - 0.9, sb, 3.6, 3.75, dark, dark, false);   // little balcony
      t += w;
    }
    for (let k = 0; k < 2; k++) ltree(L, rr(2, L.W - 2), 1.0, 0.8);
  }
  function villa(L) {
    yard(L);
    const wallM = R() < 0.5 ? pick(STUCCO) : pick(MODERN), hw = Math.min(L.W - 8, 22), t0 = (L.W - hw) / 2, sb = rr(5, 7), hd = Math.min(L.D - sb - 9, rr(12, 16));
    lbox(L, t0, t0 + hw, sb, sb + hd, 0.15, 4.2, wallM, roofDark);
    lbox(L, t0 + 2, t0 + hw * 0.65, sb + 1, sb + hd - 1, 4.2, 8, wallM, R() < 0.5 ? roofDark : null);
    if (wallM.map && STUCCO.includes(wallM)) lhip(L, t0 + 2, t0 + hw * 0.65, sb + 1, sb + hd - 1, 8, 2.4, terracotta);
    lquad(L, glassDoor, t0 + 1, t0 + hw - 1, sb, 0.3, 3.4);
    pool(L, t0 + 1, t0 + hw - 1, sb + hd + 2, sb + hd + 7);
    lflat(L, L.W / 2 - 2, L.W / 2 + 2, 0, sb, 0.19, concrete, 4);
    frontFence(L, L.W / 2 - 2.2, L.W / 2 + 2.2, R() < 0.5 ? 'hedge' : 'wall');
    for (const t of [2.5, L.W - 2.5]) ltree(L, t, 3, 1.1, true);
    ltree(L, 3, L.D - 3, 1.2); ltree(L, L.W - 3, L.D - 3, 1.2, true);
  }

  // ---------------------------------------------------------------- city buildings
  const floorsH = (n) => 0.15 + n * 3.5;
  function aptBalcony(L, floors, wallM) {
    const sb = 2.5, top = floorsH(floors);
    lbox(L, 1, L.W - 1, sb, L.D - 1.5, 0.15, top, wallM || pick(APT), roofDark);
    door(L, L.W / 2, sb, 2);
    const bays = Math.floor((L.W - 4) / 3.5);
    for (let f = 1; f < floors; f++) for (let k = 0; k < bays; k += 2) {
      const t = 2 + k * 3.5, y = 0.15 + f * 3.5;
      lbox(L, t, t + 3.2, sb - 1.4, sb, y - 0.1, y + 0.1, white, white, false);
      lbox(L, t, t + 3.2, sb - 1.4, sb - 1.3, y + 0.1, y + 1.05, white, white, false);
    }
    parapet(L, 1, L.W - 1, sb, L.D - 1.5, top);
    if (R() < 0.5) lbox(L, 3, 6, sb + 3, sb + 6, top, top + 2, steelM, steelM, false);
  }
  function walkup(L) {
    const floors = Math.floor(rr(4, 7)), top = floorsH(floors), m = pick(BRICK);
    lbox(L, 0.8, L.W - 0.8, 1.5, L.D - 1.5, 0.15, top, m, roofDark);
    lbox(L, 0.5, L.W - 0.5, 1.2, 1.8, top - 0.6, top + 0.2, stone, stone, false);   // cornice
    door(L, L.W / 2, 1.5, 1.6);
    lbox(L, L.W / 2 - 1.2, L.W / 2 + 1.2, 0.4, 1.5, 0.15, 0.7, stone, stone, false);
    // fire escape: landings + ladders
    for (let f = 1; f < floors; f++) { const y = 0.15 + f * 3.5; lbox(L, 2, 5.5, 0.4, 1.5, y - 0.05, y + 0.05, dark, dark, false); lbox(L, 2, 5.5, 0.4, 0.5, y + 0.05, y + 1, dark, dark, false); }
    // rooftop water tank
    if (R() < 0.6) { const [x, z] = W2(L, L.W - 5, L.D / 2); B.geom(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 12), wood, new THREE.Matrix4().makeTranslation(x, top + 2.3, z)); B.geom(new THREE.ConeGeometry(1.5, 1, 12), dark, new THREE.Matrix4().makeTranslation(x, top + 4.1, z)); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(x + a * 1 - 0.08, x + a * 1 + 0.08, top, top + 1, z + b * 1 - 0.08, z + b * 1 + 0.08, dark, dark); }
  }
  function office(L, floors) {
    const top = floorsH(floors), m = R() < 0.5 ? pick(GLASS) : pick(APT);
    lbox(L, 1.5, L.W - 1.5, 2, L.D - 2, 0.15, top, m, roofDark);
    lquad(L, glassDoor, L.W / 2 - 3, L.W / 2 + 3, 2, 0.2, 4);
    if (R() < 0.5) lbox(L, 4, L.W - 4, 4.5, L.D - 4.5, top, top + 3.5, m, roofDark);
    lbox(L, 3, L.W - 3, 0.3, 2, 4, 4.3, dark, dark, false);   // entrance canopy
  }
  function mixedUse(L) {
    const floors = Math.floor(rr(2, 6)), top = 4.6 + floors * 3.5, m = pick(APT);
    lbox(L, 0.6, L.W - 0.6, 1.2, L.D - 1, 4.6, top, m, roofDark);
    lbox(L, 0.9, L.W - 0.9, 1.5, L.D - 1, 0.15, 4.6, glassDoor, null);
    // two or three shopfronts with signs + awnings
    const n = L.W > 22 ? 3 : 2, w = (L.W - 1.2) / n;
    for (let k = 0; k < n; k++) {
      const t0 = 0.6 + k * w;
      lsign(L, t0 + 0.4, t0 + w - 0.4, 1.2, 3.5, 4.4, (signI++) % 20);
      const [x0, x1, z0, z1] = rect(L, t0 + 0.3, t0 + w - 0.3, 0, 1.2);
      B.box(x0, x1, 2.9, 3.1, z0, z1, AWN[(signI + k) % AWN.length], AWN[(signI + k) % AWN.length]);
    }
    if (R() < 0.5) for (let f = 1; f <= floors; f++) for (let t = 2; t < L.W - 4; t += 7) lbox(L, t, t + 2.6, 0.2, 1.2, 4.6 + f * 3.5 - 3.6, 4.6 + f * 3.5 - 3.4, white, white, false);
    parapet(L, 0.6, L.W - 0.6, 1.2, L.D - 1, top, stone, 0.7);
  }
  function hotel(L) {
    const floors = Math.floor(rr(10, 24));
    aptBalcony(L, floors, pick([...APT.slice(0, 7), GLASS[3]]));
    const top = floorsH(floors);
    if (hotelI < 28) lsign(L, L.W / 2 - 9, L.W / 2 + 9, 2.5, top - 6, top - 1.5, hotelI++);
    lbox(L, L.W / 2 - 5, L.W / 2 + 5, 0, 2.5, 3.8, 4.1, gold, gold, false);
  }
  // towers fill a whole lot frame
  function towerSetback(L, h, m) {
    const i1 = 2, i2 = Math.min(L.W, L.D) * 0.16, i3 = Math.min(L.W, L.D) * 0.27, t1 = h * rr(0.5, 0.7), t2 = h * 0.86;
    lbox(L, 0.5, L.W - 0.5, 0.5, L.D - 0.5, 0.15, 9, FAC[2], roofDark);
    lbox(L, i1, L.W - i1, i1, L.D - i1, 9, t1, m, roofDark);
    lbox(L, i2, L.W - i2, i2, L.D - i2, t1, t2, m, roofDark, false);
    lbox(L, i3, L.W - i3, i3, L.D - i3, t2, h, m, roofDark, false);
    const [x, z] = W2(L, L.W / 2, L.D / 2);
    if (h > 120) B.geom(new THREE.CylinderGeometry(0.25, 0.6, h * 0.15, 6), steelM, new THREE.Matrix4().makeTranslation(x, h + h * 0.075, z));
  }
  function towerCylinder(L, h, m) {
    const [x, z] = W2(L, L.W / 2, L.D / 2), r = Math.min(L.W, L.D) / 2 - 2;
    lbox(L, 0.5, L.W - 0.5, 0.5, L.D - 0.5, 0.15, 7, FAC[2], roofDark);
    const g = scaleUV(new THREE.CylinderGeometry(r, r * 1.04, h - 7, 28, 1, true), 2 * Math.PI * r / 7, (h - 7) / 7);
    B.geom(g, m, new THREE.Matrix4().makeTranslation(x, 7 + (h - 7) / 2, z));
    B.geom(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), roofDark, new THREE.Matrix4().makeTranslation(x, h, z));
    B.geom(new THREE.CylinderGeometry(r * 0.6, r * 0.75, 4, 20), m, new THREE.Matrix4().makeTranslation(x, h + 2, z));
    col(x - r * 0.72, x + r * 0.72, z - r * 0.72, z + r * 0.72, 0, h);
  }
  function towerCrown(L, h, m) {
    const i = 2.5;
    lbox(L, i, L.W - i, i, L.D - i, 0.15, h, m, roofDark);
    lhip(L, i, L.W - i, i, L.D - i, h, Math.min(L.W, L.D) * 0.7, pick([gold, dark, mat(0x2f6f5e, { metalness: 0.6, roughness: 0.35 })]));
  }
  function towerTwin(L, h, m) {
    const w = L.W / 2 - 3;
    lbox(L, 1.5, 1.5 + w, 2, L.D - 2, 0.15, h, m, roofDark);
    lbox(L, L.W - 1.5 - w, L.W - 1.5, 2, L.D - 2, 0.15, h * rr(0.8, 0.95), m, roofDark);
    lbox(L, 1.5 + w, L.W - 1.5 - w, L.D / 2 - 2, L.D / 2 + 2, h * 0.55, h * 0.55 + 4, steelM, steelM, false);   // sky bridge
  }
  function towerStepped(L, h, m) {
    let t = 1, q = 1, y = 0.15;
    for (let k = 0; k < 4; k++) {
      const y1 = y + h / 4;
      lbox(L, t, L.W - t, q, L.D - q, y, y1, m, roofDark, k === 0);
      t += Math.min(L.W, L.D) * 0.08; q += Math.min(L.W, L.D) * 0.08; y = y1;
    }
    col(...rect(L, 1, L.W - 1, 1, L.D - 1), 0, h);
  }
  function church(L) {
    yard(L);
    const nw = Math.min(12, L.W - 6), t0 = (L.W - nw) / 2, sb = 6, nd = Math.min(L.D - 9, 24);
    lbox(L, t0, t0 + nw, sb + 3, sb + nd, 0.15, 9, stone, null);
    lgable(L, t0, t0 + nw, sb + 3, sb + nd, 9, 5, ROOFS[1], false);
    lbox(L, L.W / 2 - 2.5, L.W / 2 + 2.5, sb, sb + 5, 0.15, 20, stone, stone);
    const [x, z] = W2(L, L.W / 2, sb + 2.5);
    B.geom(new THREE.ConeGeometry(3.4, 9, 4).rotateY(Math.PI / 4), ROOFS[1], new THREE.Matrix4().makeTranslation(x, 24.5, z));
    B.box(x - 0.1, x + 0.1, 29, 31.5, z - 0.1, z + 0.1, gold, gold);
    B.box(x - 0.8, x + 0.8, 30.4, 30.6, z - 0.1, z + 0.1, gold, gold);
    lquad(L, wood, L.W / 2 - 1.2, L.W / 2 + 1.2, sb, 0.2, 3.6);
    lflat(L, L.W / 2 - 3, L.W / 2 + 3, 0, sb, 0.19, M.sidewalk, 4);
    for (const t of [2.5, L.W - 2.5]) ltree(L, t, 3, 1.1);
  }
  function school(L) {
    lflat(L, 0.3, L.W - 0.3, 0.3, L.D - 0.3, 0.17, lawn);
    const m = pick([APT[0], APT[4], HOUSE[5]]);
    lbox(L, 2, L.W - 2, 3, 13, 0.15, 7.2, m, roofDark);
    lbox(L, 2, 12, 13, L.D - 3, 0.15, 7.2, m, roofDark);
    lquad(L, glassDoor, L.W / 2 - 2, L.W / 2 + 2, 3, 0.2, 3);
    // sports field with a running track
    const f0 = 15, f1 = L.W - 3, g0 = 16, g1 = L.D - 3;
    if (f1 - f0 > 14 && g1 - g0 > 10) { lflat(L, f0, f1, g0, g1, 0.19, track, 4); lflat(L, f0 + 2.5, f1 - 2.5, g0 + 2.5, g1 - 2.5, 0.2, field, 4); }
    lbox(L, L.W / 2 - 0.1, L.W / 2 + 0.1, 1.2, 1.4, 0.15, 8, steelM, steelM, false);   // flagpole
  }
  function park(L) {
    lflat(L, 0.3, L.W - 0.3, 0.3, L.D - 0.3, 0.17, lawn);
    lflat(L, L.W / 2 - 1.2, L.W / 2 + 1.2, 0.3, L.D - 0.3, 0.18, M.sidewalk, 4);
    lflat(L, 0.3, L.W - 0.3, L.D / 2 - 1.2, L.D / 2 + 1.2, 0.185, M.sidewalk, 4);
    const [x, z] = W2(L, L.W / 2, L.D / 2);
    B.geom(new THREE.CylinderGeometry(2.6, 2.8, 0.6, 20), stone, new THREE.Matrix4().makeTranslation(x, 0.45, z));
    B.geom(new THREE.CircleGeometry(2.4, 20).rotateX(-Math.PI / 2), poolMat, new THREE.Matrix4().makeTranslation(x, 0.76, z));
    B.geom(new THREE.CylinderGeometry(0.3, 0.4, 1.8, 10), stone, new THREE.Matrix4().makeTranslation(x, 1.4, z));
    col(x - 2.8, x + 2.8, z - 2.8, z + 2.8, 0, 1);
    for (let k = 0; k < Math.floor(L.W * L.D / 90); k++) { const t = rr(2, L.W - 2), q = rr(2, L.D - 2); if (Math.abs(t - L.W / 2) > 3 && Math.abs(q - L.D / 2) > 3) ltree(L, t, q, rr(0.9, 1.3), R() < 0.2); }
  }
  function gasStation(L) {
    lflat(L, 0.3, L.W - 0.3, 0.3, L.D - 0.3, 0.17, concrete, 4);
    const c0 = 3, c1 = Math.min(L.W - 3, 22), q0 = 3, q1 = 13;
    const cm = pick(AWN);
    lbox(L, c0, c1, q0, q1, 5, 5.8, cm, white, false);
    lquad(L, white, c0, c1, q0, 5, 5.8);
    for (const t of [c0 + 0.5, c1 - 1]) for (const q of [q0 + 0.5, q1 - 1]) lbox(L, t, t + 0.5, q, q + 0.5, 0.15, 5, white, white);
    for (let t = c0 + 4; t < c1 - 3; t += 6) lbox(L, t, t + 1, q0 + 4.5, q0 + 5.5, 0.15, 1.7, cm, white);
    lbox(L, 2, Math.min(L.W - 2, 18), q1 + 4, Math.min(L.D - 1.5, q1 + 14), 0.15, 4.2, pick(APT), roofDark);
    lquad(L, glassDoor, 4, 10, q1 + 4, 0.2, 3);
  }
  function stripMall(L) {
    lflat(L, 0.3, L.W - 0.3, 0.3, L.D * 0.55, 0.18, asphalt, 8);
    for (let t = 2; t < L.W - 2; t += 3) lflat(L, t - 0.06, t + 0.06, 2, 7.5, 0.2, white, 1);
    const q0 = L.D * 0.55;
    lbox(L, 1, L.W - 1, q0, L.D - 1, 0.15, 5.5, pick(APT), roofDark);
    lbox(L, 1, L.W - 1, q0 - 2.2, q0, 3.6, 3.9, white, white, false);
    const n = Math.max(2, Math.floor(L.W / 10)), w = (L.W - 2) / n;
    for (let k = 0; k < n; k++) { lquad(L, glassDoor, 1 + k * w + 0.6, 1 + (k + 1) * w - 0.6, q0, 0.2, 3.4); lsign(L, 1 + k * w + 0.6, 1 + (k + 1) * w - 0.6, q0 - 2.2, 4, 4.9, (signI++) % 20); }
  }
  function warehouse(L) {
    lflat(L, 0.3, L.W - 0.3, 0.3, L.D - 0.3, 0.17, concrete, 4);
    const h = rr(8, 13), m = pick([FAC[5], FAC[0], mat(0x8d9aa6), mat(0xb7ae9c)]);
    lbox(L, 1.5, L.W - 1.5, 7, L.D - 1.5, 0.15, h, m, roofDark);
    for (let t = 3; t < L.W - 6; t += 7) lquad(L, M.ac, t, t + 4.5, 7, 0.2, 4.6);
    lquad(L, glassDoor, L.W - 5.5, L.W - 3, 7, 0.2, 2.4);
  }
  function carPark(L) {
    lflat(L, 0.3, L.W - 0.3, 0.3, L.D - 0.3, 0.18, asphalt, 8);
    for (let t = 2; t < L.W - 2; t += 2.8) { lflat(L, t - 0.06, t + 0.06, 1.5, 6.5, 0.2, white, 1); lflat(L, t - 0.06, t + 0.06, L.D - 6.5, L.D - 1.5, 0.2, white, 1); }
    ltree(L, 1.5, L.D / 2, 0.9);
  }

  // ---------------------------------------------------------------- block layouts
  // perimeter lots facing all four streets (houses), the middle stays as back gardens
  function perimeterLots(b, depth, wmin, wmax, fn) {
    const x0 = b.minX + 2.5, x1 = b.maxX - 2.5, z0 = b.minZ + 2.5, z1 = b.maxZ - 2.5;
    const run = (a0, a1, mk) => {
      let a = a0;
      while (a1 - a >= wmin) {
        let w = rr(wmin, wmax); if (a1 - (a + w) < wmin) w = a1 - a;
        fn(mk(a, a + w)); a += w;
      }
    };
    run(x0, x1, (a, c) => lotFrame(a, c, z1 - depth, z1, '+z'));
    run(x0, x1, (a, c) => lotFrame(a, c, z0, z0 + depth, '-z'));
    run(z0 + depth, z1 - depth, (a, c) => lotFrame(x1 - depth, x1, a, c, '+x'));
    run(z0 + depth, z1 - depth, (a, c) => lotFrame(x0, x0 + depth, a, c, '-x'));
    // shared back gardens in the middle
    B.flat(lawn, x0 + depth, x1 - depth, z0 + depth, z1 - depth, 0.17, 6);
    for (let k = 0; k < 3; k++) trees.push({ x: rr(x0 + depth + 2, x1 - depth - 2), y: 0.15, z: rr(z0 + depth + 2, z1 - depth - 2), rot: R() * 6, scale: rr(1, 1.4) });
  }
  function gridLots(b, nx, nz, gap, fn) {
    const ix0 = b.minX + 3, ix1 = b.maxX - 3, iz0 = b.minZ + 3, iz1 = b.maxZ - 3, iw = ix1 - ix0, id = iz1 - iz0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = ix0 + iw * i / nx + gap / 2, x1 = ix0 + iw * (i + 1) / nx - gap / 2, z0 = iz0 + id * j / nz + gap / 2, z1 = iz0 + id * (j + 1) / nz - gap / 2;
      if (isTowerLot(x0, x1, z0, z1)) continue;
      const fr = nz > 1 ? (j === nz - 1 ? '+z' : j === 0 ? '-z' : null) : null;
      const front = fr || (nx > 1 ? (i === 0 ? '-x' : '+x') : pick(['+z', '-z']));
      fn(lotFrame(x0, x1, z0, z1, front), i, j);
    }
  }
  const HOMES = [[houseGable, 3], [houseHip, 3], [houseSpanish, 2], [houseModern, 2], [cottage, 1.2], [townRow, 1.2]];
  const CITY = (towerish, near) => (L) => {
    const maxF = Math.round(6 + 30 * near);
    const choice = wpick(towerish
      ? [['setback', 3], ['cyl', 2], ['crown', 2], ['twin', 1], ['stepped', 1.2], ['office', 1.5]]
      : [['apt', 3], ['walkup', 2.5], ['office', 1.5], ['mixed', 2.5], ['tower', 1 + near * 2], ['town', 0.8]]);
    const g = pick(GLASS);
    if (choice === 'setback') towerSetback(L, Math.round(rr(100, 150 + 90 * near) / 4) * 4, g);
    else if (choice === 'cyl') towerCylinder(L, rr(80, 140 + 80 * near), g);
    else if (choice === 'crown') towerCrown(L, rr(70, 130 + 60 * near), g);
    else if (choice === 'twin') towerTwin(L, rr(80, 160), g);
    else if (choice === 'stepped') towerStepped(L, rr(60, 120), R() < 0.5 ? g : pick(APT));
    else if (choice === 'office') office(L, Math.floor(rr(6, Math.max(8, maxF * 0.6))));
    else if (choice === 'apt') aptBalcony(L, Math.floor(rr(5, Math.max(7, maxF * 0.7))));
    else if (choice === 'walkup') walkup(L);
    else if (choice === 'mixed') mixedUse(L);
    else if (choice === 'town') townRow(L);
    else wpick([[towerCylinder, 1], [towerCrown, 1], [towerSetback, 1]])(L, rr(50, 90 + 60 * near), R() < 0.5 ? g : pick(APT));
  };

  for (const b of blocks) {
    B.box(b.minX, b.maxX, 0, 0.15, b.minZ, b.maxZ, M.concrete, M.sidewalk, [8, 8], [4, 4]);
    const near = Math.max(0, Math.min(1, 1 - (Math.hypot((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2 - 395) - 250) / 450));
    const d = b.district, r = R();
    if (b.reserved === 'shops') {
      // a shopping street: storefronts along the -z side (townshops.js), ordinary buildings behind
      const fill = d === 'commerce' || d === 'circuit' ? (L) => (R() < 0.5 ? office(L, Math.floor(rr(3, 7))) : warehouse(L))
        : d === 'garden' || d === 'westwood' ? (L) => (R() < 0.5 ? walkup(L) : townRow(L)) : CITY(false, near);
      gridLots(b, 2, 2, 6, (L, i, j) => { if (j === 1) fill(L); });
      for (let k = 0; k < 4; k++) trees.push({ x: rr(b.minX + 6, b.maxX - 6), y: 0.15, z: b.minZ + 23, rot: R() * 6, scale: rr(0.9, 1.3) });
      continue;
    }
    if (b.reserved) continue;
    // every few blocks something different: a park, a church, a school, a car park
    if (d !== 'fin' && r < 0.05) { gridLots(b, 1, 1, 0, park); continue; }
    switch (d) {
      case 'fin':
        gridLots(b, r < 0.5 ? 1 : 2, 2, 7, (L, i, j) => (R() < 0.08 ? park(L) : CITY(true, near)(L)));
        break;
      case 'down':
        gridLots(b, 2, 2, 6, (L) => { const q = R(); if (q < 0.45) CITY(true, near)(L); else if (q < 0.93) CITY(false, near)(L); else if (q < 0.97) church(L); else park(L); });
        break;
      case 'water': case 'torres':
        if (r < 0.12) { gridLots(b, 2, 1, 6, (L, i) => (i ? school(L) : park(L))); break; }
        gridLots(b, 2, 2, 6, (L) => { const q = R(); if (q < 0.1) townRow(L); else if (q < 0.15) church(L); else CITY(false, near * (d === 'water' ? 1 : 0.7))(L); });
        break;
      case 'hotel':
        gridLots(b, 2, 1, 7, (L) => (R() < 0.7 ? hotel(L) : CITY(false, near)(L)));
        break;
      case 'bazaar':
        gridLots(b, 3, 2, 4, (L) => { const q = R(); if (q < 0.62) mixedUse(L); else if (q < 0.76) townRow(L); else if (q < 0.84) walkup(L); else if (q < 0.9) church(L); else if (q < 0.95) stripMall(L); else park(L); });
        break;
      case 'garden': case 'westwood':
        if (r < 0.1) { gridLots(b, 2, 2, 5, (L, i, j) => [school, church, park, gasStation][(i + j * 2 + Math.floor(R() * 4)) % 4](L)); break; }
        if (r < 0.2) { gridLots(b, 2, 2, 6, (L) => (R() < 0.6 ? aptBalcony(L, Math.floor(rr(3, 6))) : walkup(L))); break; }
        perimeterLots(b, rr(19, 24), 12, 18, (L) => wpick(HOMES)(L));
        break;
      case 'lux':
        perimeterLots(b, 33, 24, 34, (L) => (R() < 0.75 ? villa(L) : wpick([[houseModern, 2], [houseSpanish, 2]])(L)));
        break;
      case 'commerce': case 'circuit':
        gridLots(b, 2, 2, 6, (L) => { const q = R(); if (q < 0.4) warehouse(L); else if (q < 0.6) stripMall(L); else if (q < 0.72) gasStation(L); else if (q < 0.86) office(L, Math.floor(rr(3, 8))); else carPark(L); });
        break;
      default:
        perimeterLots(b, 21, 12, 18, (L) => wpick(HOMES)(L));
    }
  }
}
