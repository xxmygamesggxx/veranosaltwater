// Sawgrass Key (town, Everglades swamp, Coral Beach, airstrip) and Westgate Beach on the mainland
import * as THREE from 'three';
import { G, seeded } from './game.js';
import { A, instanceModel } from './assets.js';
import * as TX from './textures.js';
import { EL, GL_TOWN, GL_SPINE, GL_BEACH, WBEACH, STRIP, HAMMOCKS, DECKS, WATER_Y, boxGeo, mesh } from './world.js';

// marinas / rental counters: boats.js turns these into menus
export const MARINAS = [];
// enterable shops on the Sawgrass Landing town road (the town loop below leaves these lots empty)
export const SG_SHOP_LOTS = [
  { key: 'sg_general', x0: -177, x1: -159, z0: -320, z1: -306, front: '-z' },
  { key: 'sg_bait', x0: -133, x1: -115, z0: -320, z1: -306, front: '-z' },
  { key: 'sg_souvenir', x0: -89, x1: -71, z0: -320, z1: -306, front: '-z' },
  { key: 'sg_diner', x0: -151, x1: -133, z0: -360, z1: -344, front: '+z' },
];

export function buildIslands(scene, M) {
  const R = seeded(909);
  G.islandMap = [];
  const sandTex = TX.concrete('#d6c08a');
  const sand = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1, color: 0xf2e2b8 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5534, roughness: 0.85 });
  const thatch = new THREE.MeshStandardMaterial({ color: 0xb08a4a, roughness: 1 });
  // walkable wooden pier over the water, on posts; boats bump into it
  const deck = (x0, x1, z0, z1) => {
    DECKS.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    mesh(new THREE.BoxGeometry(w, 0.3, d), wood, cx, 0.1, cz, scene);
    const along = d > w;
    for (let t = 0; t <= (along ? d : w); t += 5) for (const s of [0.3, (along ? w : d) - 0.3]) {
      const px = along ? x0 + s : x0 + t, pz = along ? z0 + t : z0 + s;
      mesh(new THREE.CylinderGeometry(0.14, 0.14, 4, 6), wood, px, -1.8, pz, scene);
    }
    G.static.add({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: -3, maxY: 0.2, pier: true });
    G.islandMap.push(['#8a6a44', x0, z0, w, d]);
  };
  const land = (r, top, y = 0) => {
    const w = r.maxX - r.minX, d = r.maxZ - r.minZ;
    mesh(boxGeo(w, 10, d, [8, 8], [6, 6]), [M.concrete, M.concrete, top, M.concrete, M.concrete, M.concrete], (r.minX + r.maxX) / 2, y - 5, (r.minZ + r.maxZ) / 2, scene, false);
  };
  land(GL_TOWN, M.grass); land(GL_SPINE, M.asphalt); land(GL_BEACH, sand); land(WBEACH, sand);
  const flat = (mat, x, z, w, d, y = 0.012) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m;
  };
  // roads
  const road = M.asphalt;
  flat(road, -100, -330, 214, 14); flat(road, 0, -336, 14, 72); flat(road, 0, -625, 414, 14);
  // the swamp: murky shallow water over the bay, hammocks, saw grass, mangroves
  const murk = new THREE.MeshStandardMaterial({ color: 0x2c4430, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.82 });
  const swamp = new THREE.Mesh(new THREE.PlaneGeometry(EL.maxX - EL.minX, GL_TOWN.minZ - GL_BEACH.maxZ), murk);
  swamp.rotation.x = -Math.PI / 2; swamp.position.set(0, WATER_Y + 0.04, (GL_TOWN.minZ + GL_BEACH.maxZ) / 2); swamp.userData.noBatch = true;
  scene.add(swamp);
  const mangroves = [], palms = [], umbrellas = [], tufts = [];
  for (const h of HAMMOCKS) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(h.r, h.r + 2, 3, 28), M.grass);
    m.position.set(h.x, -1.45, h.z); m.receiveShadow = true; scene.add(m);
    const n = Math.round(h.r / 5);
    for (let i = 0; i < n; i++) {
      const a = R() * 6.28, d = R() * h.r * 0.7;
      const x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d;
      mangroves.push({ x, y: 0, z, rot: R() * 6, scale: 0.8 + R() * 0.6 });
      G.static.add({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, minY: -2, maxY: 5, prop: true });
    }
  }
  // mangroves also stand in the water along the edges
  for (let i = 0; i < 70; i++) {
    const x = EL.minX + 8 + R() * (EL.maxX - EL.minX - 16), z = GL_TOWN.minZ - 6 - R() * (GL_TOWN.minZ - GL_BEACH.maxZ - 12);
    if (Math.abs(x) < 22) continue;
    mangroves.push({ x, y: WATER_Y - 0.6, z, rot: R() * 6, scale: 0.7 + R() * 0.5 });
    G.static.add({ minX: x - 0.3, maxX: x + 0.3, minZ: z - 0.3, maxZ: z + 0.3, minY: -3, maxY: 5, prop: true });
  }
  instanceModel(scene, A.mangrove, mangroves);
  // saw grass tufts (instanced cones)
  const tuftGeo = new THREE.ConeGeometry(0.35, 1.3, 5); tuftGeo.translate(0, 0.65, 0);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0x8a9a3a, roughness: 1 });
  for (let i = 0; i < 1600; i++) {
    const x = EL.minX + R() * (EL.maxX - EL.minX), z = GL_TOWN.minZ - R() * (GL_TOWN.minZ - GL_BEACH.maxZ);
    if (Math.abs(x) < 11) continue;
    tufts.push([x, WATER_Y - 0.15, z, 0.6 + R() * 0.9]);
  }
  for (const h of HAMMOCKS) for (let i = 0; i < h.r * 3; i++) { const a = R() * 6.28, d = R() * h.r; tufts.push([h.x + Math.cos(a) * d, 0, h.z + Math.sin(a) * d, 0.5 + R() * 0.6]); }
  const tim = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
  const m4 = new THREE.Matrix4();
  tufts.forEach(([x, y, z, s], i) => { m4.makeScale(s, s * (0.8 + R() * 0.6), s); m4.setPosition(x, y, z); tim.setMatrixAt(i, m4); });
  tim.receiveShadow = true; scene.add(tim);

  // ---- Sawgrass Landing: a few low buildings along the town road
  const sign = (title, sub, bg, fg, x, y, z, w, rot = 0) => {
    const t = TX.sign(title, sub, bg, fg);
    const sm = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.4 });
    const m = mesh(new THREE.PlaneGeometry(w, w * 0.2), sm, x, y, z, scene, false); m.rotation.y = rot; return m;
  };
  const building = (x, z, w, d, h, fac) => {
    mesh(boxGeo(w, h, d, [7, 7], [8, 8]), [fac, fac, M.roof, M.roof, fac, fac], x, h / 2, z, scene);
    G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: 0, maxY: h });
    G.islandMap.push(['#83807a', x - w / 2, z - d / 2, w, d]);
  };
  const skipN = [-168, -124, -80], skipS = [-146], none = () => {};   // these lots are enterable shops (townshops.js)
  for (let x = -190; x <= -30; x += 22) {
    if (R() < 0.85) (skipN.includes(x) ? none : building)(x, -313, 14 + R() * 4, 14, 5 + R() * 6, M.facades[Math.floor(R() * M.facades.length)]);
    if (R() < 0.7 && x < -60) (skipS.includes(x) ? none : building)(x + 4, -352, 14 + R() * 4, 18, 4 + R() * 5, M.facades[Math.floor(R() * M.facades.length)]);
  }
  sign('SAWGRASS LANDING', 'GATEWAY TO THE GLADES', '#2f4a2a', '#f0d68a', -8, 5.5, -300.5, 10, 0);
  // Glades Outfitters: airboat rides + rentals, with a dock into the swamp
  building(30, -360, 12, 9, 4.5, M.facades[1]);
  sign('GLADES OUTFITTERS', 'AIRBOATS  •  TOURS', '#1f3a20', '#f0c419', 30, 5.2, -355.4, 10, 0);
  deck(19, 25, -398, -371.5);
  MARINAS.push({ key: 'outfitters', name: 'Glades Outfitters', kind: 'airboats', kiosk: [26, -353.5], spots: [[26.7, -384, Math.PI], [26.7, -393, Math.PI], [17.3, -390, Math.PI]] });
  // airstrip + terminal shed
  flat(road, (STRIP.x0 + STRIP.x1) / 2, STRIP.z, STRIP.x1 - STRIP.x0, STRIP.halfW * 2, 0.016);
  for (let x = STRIP.x0 + 14; x < STRIP.x1 - 14; x += 14) flat(M.white, x, STRIP.z, 7, 0.5, 0.022);
  building(213.5, -369, 37, 6, 4.5, M.facades[3]);
  sign('SAWGRASS AIRSTRIP', 'VERANO AIR  •  CHARTERS', '#0f2d4a', '#ffffff', 196, 4.0, -365.9, 9, 0);
  // gator bait bar (food) on the town road
  building(-205, -352, 12, 12, 4, M.facades[4]);
  sign("GATOR BAIT BAR", 'FRIED GATOR  •  COLD BEER', '#3a2412', '#f2a33a', -205, 4.4, -345.9, 9, 0);
  MARINAS.push({ key: 'gatorbar', name: 'Gator Bait Bar', kind: 'bar', kiosk: [-205, -344] });

  // ---- Coral Beach: huts on the sand, piers, umbrellas, palms
  const hut = (x, z, title, sub, bg, fg) => {
    mesh(new THREE.BoxGeometry(9, 3.2, 6), wood, x, 1.6, z, scene);
    const roof = mesh(new THREE.ConeGeometry(7, 2.4, 4), thatch, x, 4.4, z, scene); roof.rotation.y = Math.PI / 4;
    G.static.add({ minX: x - 4.5, maxX: x + 4.5, minZ: z - 3, maxZ: z + 3, minY: 0, maxY: 5.5 });
    sign(title, sub, bg, fg, x, 2.6, z - 3.05, 7, Math.PI);
    G.islandMap.push(['#8a6a44', x - 4.5, z - 3, 9, 6]);
  };
  hut(120, -640, 'CORAL MARINE', 'BOATS  •  JET SKIS', '#0d3b66', '#ffffff');
  hut(-60, -640, 'SWELL SURF CO.', 'BOARDS  •  JET SKI RENTAL', '#f4a261', '#1d3557');
  hut(40, -640, 'TIKI HUT', 'DRINKS  •  SNACKS', '#2a9d8f', '#fff3b0');
  MARINAS.push({ key: 'coral', name: 'Coral Marine', kind: 'boats', kiosk: [120, -645], spots: [[123.9, -672, Math.PI], [123.9, -684, Math.PI], [116.1, -678, Math.PI]] });
  MARINAS.push({ key: 'surf', name: 'Swell Surf Co.', kind: 'surf', kiosk: [-60, -645], spots: [[-60, -672, Math.PI], [-48, -670, Math.PI]] });
  MARINAS.push({ key: 'tiki', name: 'Tiki Hut', kind: 'bar', kiosk: [40, -645] });
  deck(118, 122, -692, -659.5);
  for (let x = -250; x <= 250; x += 9 + R() * 8) {
    if (Math.abs(x - 120) < 9 || Math.abs(x + 60) < 9 || Math.abs(x - 40) < 9) continue;
    if (R() < 0.75) umbrellas.push({ x, y: 0, z: -650 - R() * 6, rot: R() * 6 });
    if (R() < 0.6) { const z = -614.5; palms.push({ x: x + 3, y: 0, z, rot: R() * 6, scale: 0.8 + R() * 0.4 }); G.static.add({ minX: x + 2.7, maxX: x + 3.3, minZ: z - 0.3, maxZ: z + 0.3, minY: 0, maxY: 6, prop: true }); }
  }
  // palms + umbrellas on Westgate Beach, a rental hut and pier
  for (let z = WBEACH.minZ + 8; z < WBEACH.maxZ - 6; z += 10 + R() * 10) {
    if (Math.abs(z - 30) < 10) continue;
    if (R() < 0.7) umbrellas.push({ x: -200 - R() * 8, y: 0, z, rot: R() * 6 });
    if (R() < 0.6) { const x = -180; palms.push({ x, y: 0, z: z + 4, rot: R() * 6, scale: 0.8 + R() * 0.4 }); G.static.add({ minX: x - 0.3, maxX: x + 0.3, minZ: z + 3.7, maxZ: z + 4.3, minY: 0, maxY: 6, prop: true }); }
  }
  {
    const x = -196, z = 30;
    mesh(new THREE.BoxGeometry(6, 3.2, 9), wood, x, 1.6, z, scene);
    const roof = mesh(new THREE.ConeGeometry(7, 2.4, 4), thatch, x, 4.4, z, scene); roof.rotation.y = Math.PI / 4;
    G.static.add({ minX: x - 3, maxX: x + 3, minZ: z - 4.5, maxZ: z + 4.5, minY: 0, maxY: 5.5 });
    sign('WESTGATE BOATS', 'RENTALS  •  SALES', '#0d3b66', '#ffffff', x - 3.05, 2.6, z, 7, -Math.PI / 2);
    G.islandMap.push(['#8a6a44', x - 3, z - 4.5, 6, 9]);
    deck(-246, -214.5, 18, 22);
    MARINAS.push({ key: 'westgate', name: 'Westgate Boats', kind: 'boats', kiosk: [-200.5, 30], spots: [[-230, 23.9, -Math.PI / 2], [-230, 16.1, -Math.PI / 2], [-241, 23.9, -Math.PI / 2]] });
  }
  for (let x = -250; x <= 250; x += 14 + R() * 12) if (x < -30 || x > 60) { palms.push({ x, y: 0, z: -303 - R() * 4, rot: R() * 6, scale: 0.7 + R() * 0.4 }); }
  instanceModel(scene, A.palm, palms);
  instanceModel(scene, A.umbrella, umbrellas);
  G.beachUmbrellas = umbrellas;
}
