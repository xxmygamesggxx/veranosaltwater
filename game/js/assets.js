// Loads the Blender-made GLB models and prepares them for use
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick } from './game.js';
import { HUM, loadHumans, makeHuman, randomHumanLook, completeLook } from './humans.js';

export const A = {};
const NAMES = ['car', 'sports', 'suv', 'police', 'plane', 'heli', 'wheel', 'character', 'pistol', 'rifle', 'counter', 'shelf', 'fridge',
  'gunrack', 'streetlamp', 'tree', 'trafficlight', 'bench', 'hydrant', 'bridgetower', 'awning',
  'muscle', 'super', 'van', 'pickup', 'taxi', 'smg', 'shotgun', 'sniper', 'knife', 'bat', 'grenade',
  'gator', 'bird', 'deer', 'palm', 'mangrove', 'umbrella', 'surfboard', 'speedboat', 'airboat', 'jetski'];

export async function loadAssets(onProgress) {
  const loader = new GLTFLoader();
  let done = 0;
  const total = NAMES.length + 1;
  const humans = loadHumans().then(() => onProgress && onProgress(++done / total));
  await Promise.all([humans, ...NAMES.map(async (n) => {
    const g = await loader.loadAsync('assets/' + n + '.glb');
    A[n] = g.scene;
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const m = o.material;
      if (m.name.startsWith('Glass')) {
        m.transparent = true; m.opacity = 0.42; m.roughness = 0.04; m.metalness = 0.4; m.depthWrite = false;
        o.castShadow = false;
      }
      if (m.name === 'Leaves') { m.roughness = 0.9; }
    });
    onProgress && onProgress(++done / total);
  })]);
}

// ---------- cars
export const CAR_COLORS = [0x8a0e12, 0x0d2a5c, 0x111214, 0xd9d9d6, 0x6d7075, 0x1d4d2b, 0xc79a1b, 0x4a1d5c, 0x2b6e8a, 0xb8b2a4, 0x7a2b10, 0x0b0b0c];

// Merge several meshes into one geometry (relative to `space`) with per-vertex colors -> 1 draw call
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4();
export function bake(meshes, colorOf, space, extras = []) {
  space.updateMatrixWorld(true);
  _inv.copy(space.matrixWorld).invert();
  const geos = [];
  const add = (g, c) => {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.clearGroups();
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!g.index) g.setIndex([...Array(n).keys()]);
    geos.push(g);
  };
  for (const m of meshes) {
    const g = m.geometry.clone();
    _rel.multiplyMatrices(_inv, m.matrixWorld);
    g.applyMatrix4(_rel);
    add(g, colorOf(m));
  }
  for (const [g, c] of extras) add(g, c);
  return mergeGeometries(geos, false);
}

const BODY_MAT = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.33, clearcoat: 1, clearcoatRoughness: 0.06 });
export const BURNT_MAT = new THREE.MeshStandardMaterial({ color: 0x161412, roughness: 0.95, metalness: 0.2 });
let WHEEL_GEO = null;
const WHEEL_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });

export function makeCarModel(police, color, asset = 'car') {
  const src = police ? A.police : (A[asset] || A.car);
  src.updateMatrixWorld(true);
  const root = new THREE.Group();
  const out = { root, deform: [], body: null, glass: null, tail: null, head: null, red: null, blue: null, wheels: [] };
  const bodyMeshes = [], others = [];
  src.traverse((o) => {
    if (!o.isMesh) return;
    if (['Paint', 'Trim', 'PoliceWhite'].includes(o.material.name)) bodyMeshes.push(o); else others.push(o);
  });
  const paint = new THREE.Color(police ? 0x0e0f12 : color), dark = new THREE.Color(0x080808), white = new THREE.Color(0xe8e8e8);
  const bodyGeo = bake(bodyMeshes, (m) => (m.material.name === 'Paint' ? paint : m.material.name === 'Trim' ? dark : white), src);
  const body = new THREE.Mesh(bodyGeo, BODY_MAT);
  body.castShadow = true; body.receiveShadow = true;
  root.add(body);
  out.body = body; out.deform.push(body);
  for (const o of others) {
    const g = o.geometry.clone();
    _inv.copy(src.matrixWorld).invert();
    g.applyMatrix4(_rel.multiplyMatrices(_inv, o.matrixWorld));
    const name = o.material.name;
    const m = o.material.clone();
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = name !== 'Glass';
    root.add(mesh);
    out.deform.push(mesh);
    if (name === 'Glass') out.glass = m;
    else if (name === 'TailLight') out.tail = m;
    else if (name === 'HeadLight') out.head = m;
    else if (name === 'LightBarRed') out.red = m;
    else if (name === 'LightBarBlue') out.blue = m;
  }
  for (const m of out.deform) m.userData.orig = m.geometry.attributes.position.array.slice();
  if (!WHEEL_GEO) {
    const ms = [];
    A.wheel.traverse((o) => o.isMesh && ms.push(o));
    WHEEL_GEO = bake(ms, (m) => new THREE.Color(m.material.name === 'Rubber' ? 0x121212 : 0xa9abb0), A.wheel);
  }
  // wheels: pivot (steer) -> spin
  const spots = [[0.82, 1.38, 1], [-0.82, 1.38, 1], [0.82, -1.38, 0], [-0.82, -1.38, 0]];
  for (const [x, z, front] of spots) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.37, z);
    const spin = new THREE.Mesh(WHEEL_GEO, WHEEL_MAT);
    spin.castShadow = true;
    const flip = x < 0;
    const holder = new THREE.Group();
    holder.rotation.y = flip ? Math.PI : 0;
    holder.add(spin);
    pivot.add(holder);
    root.add(pivot);
    out.wheels.push({ pivot, spin, flip, front });
  }
  return out;
}

// ---------- characters
const matCache = new Map();
function colMat(hex, rough = 0.8, metal = 0) {
  const k = hex + ':' + rough;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal }));
  return matCache.get(k);
}
const SKINS = [0xf1c8a6, 0xd9a47c, 0xb87d56, 0x8d5a3b, 0x5e3a25, 0x3f2618];
const SHIRTS = [0xb03030, 0x2f5fa8, 0xe0e0dc, 0x2b2b2e, 0x3f7a3a, 0xd9a520, 0x7a3fa0, 0xe07a30, 0x5aa0c8, 0x8c8c86, 0xc84b78];
const PANTS = [0x1d2533, 0x2c2c2e, 0x55493a, 0x3a4b63, 0x6b6b66, 0x2e3d2a, 0xb3a58a];
const HAIRS = [0x0e0a08, 0x3b2414, 0x6b4a26, 0xb08a50, 0x8a8a8a, 0x5a1d0e];

export function randomLook(kind) {
  if (HUM.ok) {
    if (kind === 'player') return completeLook({ sex: 'm', h: 1.0, wt: 0, mu: 0.35, face: [0, 0, 0.2, 0.1, 0.1], skin: 0xc68e64, shirt: 0xe8e6e0, pants: 0x27344d, hair: 0x120c08, shoes: 0x2a1a12, eye: 0x3b2414, hs: 'short', top: 'tshirt', bottom: 'pants', beard: 0.15 });
    return randomHumanLook(kind);
  }
  if (kind === 'cop') return { skin: pick(SKINS), shirt: 0x1b2a4a, pants: 0x141c2e, hair: pick(HAIRS), shoes: 0x050505, cap: 0x10182a };
  if (kind === 'clerk') return { skin: pick(SKINS), shirt: pick([0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12]), pants: pick(PANTS), hair: pick(HAIRS), shoes: 0x1a1a1a };
  if (kind === 'player') return { skin: 0xc68e64, shirt: 0xe8e6e0, pants: 0x27344d, hair: 0x120c08, shoes: 0x2a1a12 };
  return { skin: pick(SKINS), shirt: pick(SHIRTS), pants: pick(PANTS), hair: pick(HAIRS), shoes: pick([0x111111, 0x5a3b22, 0xdddddd, 0x22223a]) };
}

const CHAR_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
const PARTS = ['Pelvis', 'Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'];
const partCache = new Map();
function partGeo(name, look) {
  const key = name + ':' + look.skin + ':' + look.shirt + ':' + look.pants + ':' + look.hair + ':' + look.shoes + ':' + (look.cap || 0)
    + ':' + (look.hat || '') + ':' + (look.hatC || 0) + ':' + (look.glasses || '') + ':' + (look.tattoo || 0);
  if (partCache.has(key)) return partCache.get(key);
  const node = A.character.getObjectByName(name);
  const meshes = [];
  node.traverse((o) => o.isMesh && meshes.push(o));
  const col = (m) => new THREE.Color({ Skin: look.skin, Shirt: look.shirt, Pants: look.pants, Hair: look.hair, Shoes: look.shoes }[m.material.name] ?? 0x111111);
  const extras = [];
  if (look.cap && name === 'Head') {
    const cap = new THREE.CylinderGeometry(0.13, 0.135, 0.09, 16); cap.translate(0, 0.25, 0);
    const brim = new THREE.BoxGeometry(0.22, 0.015, 0.1); brim.translate(0, 0.215, 0.12);
    extras.push([cap, new THREE.Color(look.cap)], [brim, new THREE.Color(look.cap)]);
  }
  // player customization: hat styles, glasses, arm tattoos
  if (look.hat && name === 'Head') {
    const hc = new THREE.Color(look.hatC || 0x222222), band = new THREE.Color(0x111111);
    const g = (geo, x, y, z, col) => { geo.translate(x, y, z); extras.push([geo, col]); };
    if (look.hat === 'cap') { g(new THREE.CylinderGeometry(0.13, 0.135, 0.09, 16), 0, 0.25, 0, hc); g(new THREE.BoxGeometry(0.22, 0.015, 0.12), 0, 0.215, 0.13, hc); }
    else if (look.hat === 'beanie') { g(new THREE.SphereGeometry(0.14, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.2, 0, hc); g(new THREE.CylinderGeometry(0.142, 0.142, 0.04, 16), 0, 0.2, 0, band); }
    else if (look.hat === 'cowboy') { g(new THREE.CylinderGeometry(0.3, 0.3, 0.015, 20), 0, 0.22, 0, hc); g(new THREE.CylinderGeometry(0.11, 0.14, 0.14, 14), 0, 0.29, 0, hc); g(new THREE.CylinderGeometry(0.142, 0.142, 0.03, 14), 0, 0.24, 0, band); }
    else if (look.hat === 'fedora') { g(new THREE.CylinderGeometry(0.22, 0.22, 0.012, 20), 0, 0.22, 0, hc); g(new THREE.CylinderGeometry(0.115, 0.135, 0.13, 14), 0, 0.285, 0, hc); g(new THREE.CylinderGeometry(0.137, 0.137, 0.03, 14), 0, 0.24, 0, band); }
  }
  if (look.glasses && name === 'Head') {
    const lens = new THREE.Color(look.glasses === 'nerd' ? 0xbfd8e8 : look.glasses === 'aviator' ? 0x8a6a2a : 0x0a0a0a), frame = new THREE.Color(look.glasses === 'aviator' ? 0xd4af37 : 0x111111);
    for (const sx of [-0.05, 0.05]) { const l = new THREE.BoxGeometry(0.07, look.glasses === 'aviator' ? 0.05 : 0.04, 0.012); l.translate(sx, 0.135, 0.128); extras.push([l, lens]); }
    const br = new THREE.BoxGeometry(0.2, 0.012, 0.012); br.translate(0, 0.152, 0.13); extras.push([br, frame]);
  }
  if (look.tattoo && (name === 'ArmL' || name === 'ArmR')) {
    const t = new THREE.CylinderGeometry(0.064, 0.06, 0.1, 10); t.translate(0, -0.36, 0); extras.push([t, new THREE.Color(look.tattoo)]);
  }
  if (look.cap && name === 'Torso') {
    const badge = new THREE.BoxGeometry(0.06, 0.07, 0.01); badge.translate(0.1, 0.38, 0.125);
    extras.push([badge, new THREE.Color(0xd4af37)]);
  }
  const g = bake(meshes, col, node, extras);
  partCache.set(key, g);
  return g;
}

export function makeCharacter(look) {
  if (HUM.ok) return makeHuman(look);
  const root = new THREE.Group();
  const parts = {};
  A.character.updateMatrixWorld(true);
  for (const name of PARTS) {
    const node = A.character.getObjectByName(name);
    const part = new THREE.Group();
    part.position.copy(node.position);
    const mesh = new THREE.Mesh(partGeo(name, look), CHAR_MAT);
    mesh.castShadow = true; mesh.receiveShadow = true;
    part.add(mesh);
    root.add(part);
    parts[name] = part;
  }
  // head and arms hang off the torso, so a lean (running, skiing, sitting forward) carries them with it
  // instead of leaving the head floating where the upright torso would have been
  for (const name of ['Head', 'ArmL', 'ArmR']) { const q = parts[name]; q.position.sub(parts.Torso.position); parts.Torso.add(q); }
  return { root, parts };
}

export function recolor(person, look) {
  const m = makeCharacter(look);
  const old = person.root;
  m.root.position.copy(old.position); m.root.rotation.copy(old.rotation); m.root.scale.copy(old.scale);
  old.parent.add(m.root); old.parent.remove(old);
  person.root = m.root; person.parts = m.parts; person.look = m.look || look; person.rig = m.rig || null;
  const w = person.weapon;
  person.weaponMesh = null;
  person.setWeapon(w);
}
export { SHIRTS, PANTS };

// ---------- instancing: turn one model into InstancedMeshes placed at many transforms
export function instanceModel(scene, template, transforms) {
  if (!transforms.length) return;
  template.updateMatrixWorld(true);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
  template.traverse((o) => {
    if (!o.isMesh) return;
    const im = new THREE.InstancedMesh(o.geometry, o.material, transforms.length);
    im.castShadow = true; im.receiveShadow = true;
    transforms.forEach((t, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot || 0);
      s.setScalar(t.scale || 1);
      m.compose(new THREE.Vector3(t.x, t.y || 0, t.z), q, s);
      m.multiply(o.matrixWorld);
      im.setMatrixAt(i, m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    scene.add(im);
  });
}

export function placeModel(scene, template, x, y, z, rot = 0, scale = 1) {
  const o = template.clone(true);
  o.position.set(x, y, z);
  o.rotation.y = rot;
  o.scale.setScalar(scale);
  scene.add(o);
  return o;
}
