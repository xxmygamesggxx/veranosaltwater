// Celeste Sky Port: a floating airport moored in Celeste Sound, south of Ciudad Celeste. A 1.07 km
// steel mega-float on pontoons (landmass 11, deck at y 0 like the other flat islands), joined to the
// city's x = -2310 avenue by the Sky Port Bridge. A 1 km runway along the south edge, a parallel
// taxiway, six jet gates with air bridges in front of a 360 m glass terminal under a wave roof, a
// 66 m control tower, two maintenance hangars, a fire station (stations.js) and short-stay parking.
import * as THREE from 'three';
import { G, seeded } from './game.js';
import * as TX from './textures.js';

export const CSP = { minX: -2870, maxX: -1790, minZ: -372, maxZ: -130 };
export const CSP_RW = { x0: -2830, x1: -1830, z: -330, halfW: 22 };
export const CSP_TAXI_Z = -292;
export const CSP_BRIDGE = { axis: 'z', a0: -132, a1: 52, c: -2310, halfW: 8, h: 8, name: 'Sky Port Bridge' };
// sidewalk in front of the terminal (a pedestrian block: people walk it, ground at 0.15)
export const CSP_BLOCK = { minX: -2470, maxX: -2150, minZ: -186, maxZ: -167 };
export const TERM = { minX: -2490, maxX: -2130, minZ: -232, maxZ: -186 };
export const CSP_STANDS = [-2440, -2380, -2320, -2260, -2200, -2140].map((x, i) => ({ x, z: -258, name: 'Gate A' + (i + 1) }));
export const CSP_SPOTS = {
  kiosk: [-2296, -176], arrive: [-2290, -174.5, 0], board: [-2328, -186],
  gate: [-2080, -254, Math.PI],
  planes: [[-2810, -222, Math.PI], [-2730, -222, Math.PI]],
  fire: { x: -2620, z: -176, a: 0 },
  tower: [-2050, -205],
};
export const cspIn = (x, z) => x >= CSP.minX && x <= CSP.maxX && z >= CSP.minZ && z <= CSP.maxZ;
export const cspOnBlock = (x, z) => x >= CSP_BLOCK.minX && x <= CSP_BLOCK.maxX && z >= CSP_BLOCK.minZ && z <= CSP_BLOCK.maxZ;
export function cspArea(x, z) {
  return Math.abs(z - CSP_RW.z) < CSP_RW.halfW + 4 && x > CSP_RW.x0 - 10 && x < CSP_RW.x1 + 10 ? 'Sky Port Runway 27' : 'Celeste Sky Port';
}
// road graph: the bridge road meets a landside road along the front of the terminal
export const CSP_NODES = [{ k: 'c0', x: -2310, z: -158 }, { k: 'cw', x: -2640, z: -158 }, { k: 'ce', x: -2070, z: -158 }];
export const CSP_EDGES = [['c0', 'cw'], ['c0', 'ce']];
export const CSP_LINK = ['-2310,130', 'c0'];

export function buildSkyPort(scene, M, { mesh, boxGeo, parkedSpots }) {
  const R = seeded(9090);
  const box = (w, h, d, mat, x, y, z, col = true, cast = true) => {
    const m = mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, scene, cast);
    if (col) G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y - h / 2, maxY: y + h / 2 });
    return m;
  };
  const plane = (w, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m; };
  const W = CSP.maxX - CSP.minX, D = CSP.maxZ - CSP.minZ, CX = (CSP.minX + CSP.maxX) / 2, CZ = (CSP.minZ + CSP.maxZ) / 2;

  // ---- the float: a steel hull 4 m deep (0.6 m above the water), fender band, pontoons, mooring lines
  const hullM = new THREE.MeshStandardMaterial({ color: 0x5d6873, roughness: 0.55, metalness: 0.6 });
  const deckM = new THREE.MeshStandardMaterial({ map: TX.concrete(), roughness: 0.9, color: 0xcfd2d4 });
  deckM.map.repeat.set(W / 30, D / 30);
  mesh(boxGeo(W, 4, D, [30, 30]), [hullM, hullM, deckM, hullM, hullM, hullM], CX, -2, CZ, scene, false);
  const fender = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.6 });
  for (const s of [-1, 1]) {
    mesh(new THREE.BoxGeometry(W + 1, 0.45, 0.5), fender, CX, -0.3, CZ + s * (D / 2 + 0.2), scene, false);
    mesh(new THREE.BoxGeometry(0.5, 0.45, D + 1), fender, CX + s * (W / 2 + 0.2), -0.3, CZ, scene, false);
  }
  const pont = new THREE.MeshStandardMaterial({ color: 0x3b4650, roughness: 0.7, metalness: 0.4 });
  const pg = new THREE.CylinderGeometry(2.4, 2.4, 1, 16).rotateZ(Math.PI / 2);
  const pons = [];
  for (let x = CSP.minX + 30; x < CSP.maxX - 20; x += 62) for (const z of [CSP.minZ - 1.4, CSP.maxZ + 1.4]) pons.push([x, z, 54, 0]);
  for (let z = CSP.minZ + 30; z < CSP.maxZ - 20; z += 62) for (const x of [CSP.minX - 1.4, CSP.maxX + 1.4]) pons.push([x, z, 54, Math.PI / 2]);
  const pim = new THREE.InstancedMesh(pg, pont, pons.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  pons.forEach(([x, z, l, r], i) => { e.set(0, r, 0); q.setFromEuler(e); m4.compose(new THREE.Vector3(x, -1.5, z), q, new THREE.Vector3(l, 1, 1)); pim.setMatrixAt(i, m4); });
  scene.add(pim);
  // mooring lines out to buoys at the corners and mid-sides
  const buoyM = new THREE.MeshStandardMaterial({ color: 0xe0531b, roughness: 0.5 });
  const chainM = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.7 });
  for (const [x, z, dx, dz] of [[CSP.minX, CSP.minZ, -1, -1], [CSP.maxX, CSP.minZ, 1, -1], [CSP.minX, CSP.maxZ, -1, 1], [CSP.maxX, CSP.maxZ, 1, 1], [CX, CSP.minZ, 0, -1], [CSP.minX, CZ, -1, 0], [CSP.maxX, CZ, 1, 0]]) {
    const bx = x + dx * 26, bz = z + dz * 26;
    mesh(new THREE.SphereGeometry(1.4, 12, 8), buoyM, bx, -0.4, bz, scene, false);
    const a = new THREE.Vector3(x, -0.2, z), b = new THREE.Vector3(bx, -0.5, bz), len = a.distanceTo(b);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, len, 5), chainM);
    c.position.copy(a).add(b).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); scene.add(c);
  }

  // ---- runway 09/27, taxiway, apron
  const asph = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.95, color: 0x66676a });
  asph.map.repeat.set(120, 6);
  const RL = CSP_RW.x1 - CSP_RW.x0, RCX = (CSP_RW.x0 + CSP_RW.x1) / 2;
  plane(RL, CSP_RW.halfW * 2, asph, RCX, 0.016, CSP_RW.z);
  const taxi = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.95, color: 0x76777a }); taxi.map.repeat.set(100, 2);
  plane(RL, 22, taxi, RCX, 0.014, CSP_TAXI_Z);
  for (const x of [CSP_RW.x0 + 30, -2100, CSP_RW.x1 - 16]) plane(26, CSP_TAXI_Z - CSP_RW.z, taxi, x, 0.015, (CSP_TAXI_Z + CSP_RW.z) / 2);   // connectors
  const apronM = new THREE.MeshStandardMaterial({ map: TX.concrete(), roughness: 0.9, color: 0xe2e0da }); apronM.map.repeat.set(30, 4);
  const az0 = CSP_TAXI_Z + 11, ax0 = TERM.minX - 20, ax1 = TERM.maxX + 70;   // apron: taxiway edge to the terminal, A1 to the commuter stand
  plane(ax1 - ax0, TERM.minZ - az0, apronM, (ax0 + ax1) / 2, 0.012, (az0 + TERM.minZ) / 2);
  // paint
  const white = [], yellow = [];
  for (let x = CSP_RW.x0 + 40; x < CSP_RW.x1 - 40; x += 20) white.push([x, CSP_RW.z, 10, 0.7]);
  for (const s of [-1, 1]) white.push([RCX, CSP_RW.z + s * (CSP_RW.halfW - 1), RL - 4, 0.6]);
  for (const end of [CSP_RW.x0 + 9, CSP_RW.x1 - 9]) for (let k = -7; k <= 7; k++) if (k) white.push([end, CSP_RW.z + k * 2.6, 16, 1.3]);
  for (const end of [CSP_RW.x0 + 150, CSP_RW.x1 - 150]) for (const s of [-1, 1]) white.push([end, CSP_RW.z + s * 9, 40, 4]);   // touchdown aiming points
  for (let x = CSP_RW.x0; x < CSP_RW.x1; x += 9) yellow.push([x, CSP_TAXI_Z, 5, 0.3]);
  for (const st of CSP_STANDS) { yellow.push([st.x, (CSP_TAXI_Z + st.z) / 2 + 3, 0.3, CSP_TAXI_Z - st.z + 34]); white.push([st.x, st.z + 9, 8, 0.4]); }
  const paint = (list, mat, y) => {
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, list.length);
    list.forEach(([x, z, w, d], i) => { m4.makeScale(w, 1, d); m4.setPosition(x, y, z); im.setMatrixAt(i, m4); });
    im.receiveShadow = true; scene.add(im);
  };
  paint(white, M.white, 0.022); paint(yellow, M.yellow, 0.021);
  // runway edge, threshold and approach lights
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffd980, emissiveIntensity: 3 });
  const greenL = new THREE.MeshStandardMaterial({ color: 0x9dffb0, emissive: 0x3dff6a, emissiveIntensity: 3 });
  const blueL = new THREE.MeshStandardMaterial({ color: 0x9db8ff, emissive: 0x3d6aff, emissiveIntensity: 3 });
  const lights = [], greens = [], blues = [];
  for (let x = CSP_RW.x0 + 2; x <= CSP_RW.x1 - 2; x += 15) for (const s of [-1, 1]) lights.push([x, CSP_RW.z + s * (CSP_RW.halfW + 0.8)]);
  for (let k = -9; k <= 9; k++) for (const x of [CSP_RW.x0 - 1, CSP_RW.x1 + 1]) greens.push([x, CSP_RW.z + k * 2.4]);
  for (let x = CSP.minX + 6; x < CSP_RW.x0 - 4; x += 8) for (let k = -3; k <= 3; k++) lights.push([x, CSP_RW.z + k * 1.6]);
  for (let x = CSP_RW.x0; x <= CSP_RW.x1; x += 30) for (const s of [-1, 1]) blues.push([x, CSP_TAXI_Z + s * 11.5]);
  const lightsAt = (list, mat) => { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.3, 0.4), mat, list.length); list.forEach(([x, z], i) => { m4.makeTranslation(x, 0.15, z); im.setMatrixAt(i, m4); }); scene.add(im); };
  lightsAt(lights, lightMat); lightsAt(greens, greenL); lightsAt(blues, blueL);
  // windsock + runway number boards
  mesh(new THREE.CylinderGeometry(0.1, 0.1, 6, 6), M.white, CSP_RW.x0 + 60, 3, CSP_RW.z + 34, scene);
  const sock = mesh(new THREE.CylinderGeometry(0.5, 0.2, 3, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xff6a1a, side: THREE.DoubleSide }), CSP_RW.x0 + 61.4, 5.7, CSP_RW.z + 34, scene);
  sock.rotation.z = Math.PI / 2 - 0.25;

  // ---- terminal: glass hall under a white wave roof, air-side gates with air bridges
  const tw = TERM.maxX - TERM.minX, td = TERM.maxZ - TERM.minZ, tcx = (TERM.minX + TERM.maxX) / 2, tcz = (TERM.minZ + TERM.maxZ) / 2;
  const panelM = new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.5, metalness: 0.2 });
  const inner = new THREE.MeshStandardMaterial({ color: 0x2a3d50, roughness: 0.25, metalness: 0.6, emissive: 0x1c2a36, emissiveIntensity: 0.6 });
  box(tw - 2, 13, td - 2, inner, tcx, 6.5, tcz);                                     // the hall (solid)
  for (const s of [-1, 1]) {
    const gl = mesh(new THREE.BoxGeometry(tw, 12, 0.3), M.glass, tcx, 6.5, tcz + s * (td / 2), scene, false); gl.userData.noBatch = true;
    box(tw + 2, 1.2, 0.8, panelM, tcx, 13.2, tcz + s * (td / 2), false);             // fascia
    box(tw + 2, 0.5, 0.8, panelM, tcx, 0.25, tcz + s * (td / 2), false);
  }
  for (const s of [-1, 1]) box(1.5, 13.6, td + 1, panelM, tcx + s * tw / 2, 6.8, tcz, false);
  const mull = [];
  for (let x = TERM.minX + 6; x < TERM.maxX; x += 6) for (const z of [TERM.minZ - 0.25, TERM.maxZ + 0.25]) mull.push([x, z]);
  const mim = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 12, 0.25), panelM, mull.length);
  mull.forEach(([x, z], i) => { m4.makeTranslation(x, 6.5, z); mim.setMatrixAt(i, m4); }); mim.castShadow = true; scene.add(mim);
  // wave roof: a shallow vault (65 m radius) along the hall, overhanging both faces
  const roofM = new THREE.MeshStandardMaterial({ color: 0xf4f5f2, roughness: 0.35, metalness: 0.35, side: THREE.DoubleSide });
  const vault = new THREE.CylinderGeometry(65, 65, tw + 24, 48, 1, true, Math.PI / 2 - 0.42, 0.84).rotateZ(Math.PI / 2);
  const roof = new THREE.Mesh(vault, roofM); roof.position.set(tcx, 21.5 - 65, tcz); roof.castShadow = true; roof.receiveShadow = true; roof.userData.noBatch = true; scene.add(roof);
  G.static.add({ minX: TERM.minX - 12, maxX: TERM.maxX + 12, minZ: TERM.minZ - 6, maxZ: TERM.maxZ + 6, minY: 13.8, maxY: 21.5 });
  for (let x = TERM.minX + 10; x < TERM.maxX; x += 40) for (const s of [-1, 1]) {   // tree columns holding the overhang
    box(0.7, 14.6, 0.7, panelM, x, 7.3, tcz + s * (td / 2 + 5.5));
  }
  // drop-off canopy, doors, signs
  box(300, 0.5, 9, panelM, tcx, 7.6, TERM.maxZ + 4.5, false);
  G.static.add({ minX: tcx - 150, maxX: tcx + 150, minZ: TERM.maxZ, maxZ: TERM.maxZ + 9, minY: 7.35, maxY: 7.85 });
  for (let x = tcx - 140; x <= tcx + 140; x += 35) box(0.5, 7.4, 0.5, panelM, x, 3.7, TERM.maxZ + 8.6);
  const doorM = new THREE.MeshStandardMaterial({ color: 0x11181f, roughness: 0.1, metalness: 0.8, emissive: 0x403020, emissiveIntensity: 0.5 });
  for (const x of [-2420, -2365, -2310, -2255, -2200]) mesh(new THREE.BoxGeometry(9, 3.4, 0.2), doorM, x, 1.7, TERM.maxZ + 0.2, scene, false);
  const sg = TX.sign('CELESTE SKY PORT', 'DEPARTURES  •  ARRIVALS  •  GATES A1–A6', '#14202b', '#f3e6c4');
  const sgm = new THREE.MeshStandardMaterial({ map: sg, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: 0.55 });
  mesh(new THREE.PlaneGeometry(64, 5.4), sgm, tcx, 10.6, TERM.maxZ + 0.35, scene, false);
  const sg2 = mesh(new THREE.PlaneGeometry(64, 5.4), sgm, tcx, 10.6, TERM.minZ - 0.35, scene, false); sg2.rotation.y = Math.PI;
  // air bridges to the jets' front doors (port side, +x when the nose points +z)
  const abM = new THREE.MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.45, metalness: 0.5 });
  for (const st of CSP_STANDS) {
    const ax = st.x + 13, az = TERM.minZ - 1, bx = st.x + 3.4, bz = st.z + 13.5;
    const len = Math.hypot(bx - ax, bz - az), mid = [(ax + bx) / 2, (az + bz) / 2];
    const ab = mesh(new THREE.BoxGeometry(3, 3, len), abM, mid[0], 4.6, mid[1], scene); ab.rotation.y = Math.atan2(bx - ax, bz - az);
    mesh(new THREE.BoxGeometry(0.5, 3.1, 0.5), M.dark, bx + 0.8, 1.55, bz - 2.5, scene);
    G.static.add({ minX: Math.min(ax, bx) - 1.5, maxX: Math.max(ax, bx) + 1.5, minZ: Math.min(az, bz), maxZ: Math.max(az, bz), minY: 3.1, maxY: 6.1, noRay: true });
    G.static.add({ minX: bx + 0.55, maxX: bx + 1.05, minZ: bz - 2.75, maxZ: bz - 2.25, minY: 0, maxY: 3.1 });
    // stand number
    const n = TX.sign(st.name.split(' ')[1], '', '#f0c419', '#111111');
    mesh(new THREE.PlaneGeometry(3.2, 2.2), new THREE.MeshStandardMaterial({ map: n, emissive: 0xffffff, emissiveMap: n, emissiveIntensity: 0.3 }), st.x, 9.5, TERM.minZ - 0.4, scene, false).rotation.y = Math.PI;
  }
  // ground equipment: baggage carts and tugs beside the stands
  const cartM = new THREE.MeshStandardMaterial({ color: 0x4f5b66, roughness: 0.6 }), tugM = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.5 });
  for (const st of CSP_STANDS) for (let k = 0; k < 3; k++) box(2.2, 1.3, 3, k ? cartM : tugM, st.x - 22, 0.65, st.z + 12 - k * 4.2);

  // ---- control tower
  const [tx, tz] = CSP_SPOTS.tower;
  const twM = new THREE.MeshStandardMaterial({ color: 0xdfe2e4, roughness: 0.6 });
  mesh(new THREE.CylinderGeometry(3.6, 5.2, 56, 20), twM, tx, 28, tz, scene);
  G.static.add({ minX: tx - 4.5, maxX: tx + 4.5, minZ: tz - 4.5, maxZ: tz + 4.5, minY: 0, maxY: 63 });
  mesh(new THREE.CylinderGeometry(6.5, 4, 3, 20), twM, tx, 57, tz, scene);
  const cab = mesh(new THREE.CylinderGeometry(7.4, 6.5, 4.6, 20), new THREE.MeshPhysicalMaterial({ color: 0x5f88a8, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.6 }), tx, 60.8, tz, scene, false); cab.userData.noBatch = true;
  mesh(new THREE.CylinderGeometry(8, 8, 0.8, 20), M.dark, tx, 63.4, tz, scene);
  mesh(new THREE.CylinderGeometry(0.18, 0.18, 5, 6), M.dark, tx, 66.3, tz, scene);
  const rb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 })); rb.position.set(tx, 69, tz); scene.add(rb); G.cspBeacon = rb;
  // radar on the roof of a low ops block next to it
  box(22, 6, 14, panelM, tx + 16, 3, tz + 2);
  const radar = mesh(new THREE.BoxGeometry(6, 1.2, 0.4), M.dark, tx + 16, 8.2, tz + 2, scene, false); G.cspRadar = radar;

  // ---- maintenance hangars, open toward the runway
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.6, metalness: 0.4 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x7f878e, roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide });
  const hs = TX.sign('SKY PORT MRO', 'CELESTE AEROTECH  •  HANGAR', '#26313b', '#f0c419');
  const hsm = new THREE.MeshStandardMaterial({ map: hs, emissive: 0xffffff, emissiveMap: hs, emissiveIntensity: 0.4 });
  const HW = 64, HD = 58, HH = 13, hz0 = -246, hz1 = hz0 + HD;
  for (const hx of [-2810, -2730]) {
    box(0.8, HH, HD, wallMat, hx - HW / 2, HH / 2, (hz0 + hz1) / 2);
    box(0.8, HH, HD, wallMat, hx + HW / 2, HH / 2, (hz0 + hz1) / 2);
    box(HW, HH + 11, 0.8, wallMat, hx, (HH + 11) / 2, hz1);
    const arch = new THREE.CylinderGeometry(HW / 2 + 0.4, HW / 2 + 0.4, HD, 26, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
    const rf = mesh(arch, roofMat, hx, HH, (hz0 + hz1) / 2, scene); rf.scale.y = 0.36;
    G.static.add({ minX: hx - HW / 2, maxX: hx + HW / 2, minZ: hz0, maxZ: hz1, minY: HH + 0.4, maxY: HH + 11.5 });
    plane(HW, HD, new THREE.MeshStandardMaterial({ color: 0x5c5f63, roughness: 0.7 }), hx, 0.02, (hz0 + hz1) / 2);
    const s = mesh(new THREE.PlaneGeometry(22, 3.4), hsm, hx, HH + 4, hz0 - 0.05, scene, false); s.rotation.y = Math.PI;
  }

  // ---- landside: terminal road, short-stay parking, the Celeste end of the bridge road
  const road = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.93 }); road.map.repeat.set(70, 2);
  plane(590, 16, road, -2360, 0.006, -158);
  const park = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.93, color: 0x8a8b8e }); park.map.repeat.set(30, 2);
  plane(480, 18, park, -2320, 0.005, -140.5);
  const bridgeRoad = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.93 }); bridgeRoad.map.repeat.set(2, 10);
  plane(16, 80, bridgeRoad, CSP_BRIDGE.c, 0.007, 85);   // across Celeste's south promenade to the z = 130 avenue
  const stalls = [];
  for (let x = -2556; x <= -2084; x += 4.6) {
    if (Math.abs(x - CSP_BRIDGE.c) < 12) continue;
    stalls.push([x, -140.5, 0.15, 5.6]);
    if (R() < 0.55) parkedSpots.push([x + 2.3, -140.5, R() < 0.5 ? 0 : Math.PI]);
  }
  paint(stalls, M.white, 0.02);
  // lamps along the road and the parking
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffe0a0, emissiveIntensity: 1.4 });
  for (let x = -2640; x <= -2080; x += 40) {
    box(0.25, 8, 0.25, M.dark, x, 4, -149, true);
    mesh(new THREE.BoxGeometry(1.6, 0.25, 0.6), lampM, x, 8, -149.6, scene, false);
  }
  // the board facing the drop-off lane is drawn by aircraft.js (departures); the kiosk too
  G.cspSpots = CSP_SPOTS;
}

export function drawSkyPortMap(ctx, P, s) {
  const rect = (col, x0, z0, w, d) => { ctx.fillStyle = col; const [a, b] = P(x0, z0); ctx.fillRect(a, b, w * s, d * s); };
  rect('#6f7780', CSP.minX, CSP.minZ, CSP.maxX - CSP.minX, CSP.maxZ - CSP.minZ);
  rect('#3c3d40', CSP_RW.x0, CSP_RW.z - CSP_RW.halfW, CSP_RW.x1 - CSP_RW.x0, CSP_RW.halfW * 2);
  rect('#4a4b4f', CSP_RW.x0, CSP_TAXI_Z - 11, CSP_RW.x1 - CSP_RW.x0, 22);
  ctx.fillStyle = '#ddd'; for (let x = CSP_RW.x0 + 40; x < CSP_RW.x1 - 40; x += 20) { const [a, b] = P(x, CSP_RW.z - 0.6); ctx.fillRect(a, b, 10 * s, 1.4); }
  rect('#8d8b86', TERM.minX - 20, CSP_TAXI_Z + 11, TERM.maxX - TERM.minX + 90, TERM.minZ - CSP_TAXI_Z - 11);
  rect('#d9dcdf', TERM.minX, TERM.minZ, TERM.maxX - TERM.minX, TERM.maxZ - TERM.minZ);
  rect('#555a61', -2650, -166, 590, 16);
  rect('#6a6d72', -2560, -149.5, 480, 18);
  for (const hx of [-2810, -2730]) rect('#6f767c', hx - 32, -246, 64, 58);
  rect('#83807a', CSP_SPOTS.tower[0] - 5, CSP_SPOTS.tower[1] - 5, 10, 10);
}
