// Realistic people. tools/build_humans.py (Blender) builds assets/humans.glb: a man and a woman with skinned
// bodies, faces with expression shapes, ten hairstyles, ten garments, hats and glasses, each in a near (LOD0)
// and a far (LOD1) version, plus assets/humans_clips.json: walk, run, idle, sit, turn and talk.
// Here every person gets their own skeleton, look (sex, height, build, face, skin, hair, clothes) and
// animation. If the files cannot be loaded the game keeps the old blocky characters (assets.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { G, pick, rand, clamp, lerp, wrapAngle } from './game.js';

export const HUM = { ok: false };

// --------------------------------------------------------------------------------------------- skeleton
const PARENT = { Hips: null, Spine: 'Hips', Chest: 'Spine', Neck: 'Chest', Head: 'Neck' };
for (const s of ['L', 'R']) Object.assign(PARENT, {
  ['Clav' + s]: 'Chest', ['UpperArm' + s]: 'Clav' + s, ['LowerArm' + s]: 'UpperArm' + s, ['Hand' + s]: 'LowerArm' + s,
  ['Thigh' + s]: 'Hips', ['Shin' + s]: 'Thigh' + s, ['Foot' + s]: 'Shin' + s, ['Toe' + s]: 'Foot' + s,
});
const TOPO = Object.keys(PARENT);   // parents come first
// regions of the meshes (vertex attribute _rgn) -> palette slots; zones of skin a garment hides (_zone)
const RG = { skin: 0, lips: 1, eyew: 2, iris: 3, brow: 4, beard: 5, top: 6, trim: 7, bottom: 8, shoes: 9, sole: 10, hair: 11, nail: 12, mouth: 13, scalp: 14, hat: 15, band: 16, lens: 17, frame: 18, badge: 19 };
const NRG = 20;
const GARMENT_BITS = ['tshirt', 'tank', 'longsleeve', 'jacket', 'hoodie', 'uniform', 'dress', 'pants', 'shorts', 'skirt'];   // tools/build_humans.py
export const TOPS = ['tshirt', 'tank', 'longsleeve', 'jacket', 'hoodie', 'uniform', 'dress'];
export const BOTTOMS = ['pants', 'shorts', 'skirt'];
export const HAIRSTYLES = ['short', 'crop', 'side', 'curly', 'afro', 'long', 'bob', 'ponytail', 'bun', 'mohawk', 'buzz', 'bald'];
const MORPH = { heavy: 0, slim: 1, muscle: 2, noseW: 3, noseL: 4, jawW: 5, cheek: 6, chin: 7, blink: 8, smile: 9, frown: 10, open: 11, browUp: 12, browAngry: 13, fist: 14 };
const HAND_DY = 0.52;   // things the old code hung 0.6 m down the arm now sit in the hand

const BASE = {};        // 'm' / 'f' -> { local, inverses, order, geo: {name: [lod0, lod1]}, acc, hipsY }
let CLIPS = null;
const _v = new THREE.Vector3(), _m = new THREE.Matrix4();

export async function loadHumans() {
  try {
    const [gltf, clips] = await Promise.all([
      new GLTFLoader().loadAsync('assets/humans.glb'),
      fetch('assets/humans_clips.json').then((r) => { if (!r.ok) throw new Error('clips ' + r.status); return r.json(); }),
    ]);
    prepare(gltf.scene, clips);
    HUM.ok = true;
  } catch (e) {
    console.warn('humans.glb could not be used, keeping the old characters:', e);
    HUM.ok = false;
  }
  return HUM.ok;
}

function prepare(scene, clips) {
  scene.updateMatrixWorld(true);
  const armA = THREE.MathUtils.degToRad(clips.armA || 35);
  for (const sx of ['m', 'f']) {
    const S = sx.toUpperCase(), rig = scene.getObjectByName('Rig_' + S);
    const world = {};
    const bn = (o) => o.name.replace(/_\d+$/, '');   // the loader numbers names the two rigs share
    rig.traverse((o) => { if (o.isBone && PARENT[bn(o)] !== undefined) world[bn(o)] = o.getWorldPosition(new THREE.Vector3()); });
    // bind pose in the game's convention: every bone frame lines up with the body, the upper arms turned out
    const bindRot = {};
    for (const n of TOPO) {
      const own = n === 'UpperArmL' ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), armA)
        : n === 'UpperArmR' ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -armA) : new THREE.Quaternion();
      bindRot[n] = PARENT[n] ? bindRot[PARENT[n]].clone().multiply(own) : own;
    }
    const local = {};
    for (const n of TOPO) {
      const p = PARENT[n];
      local[n] = p ? world[n].clone().sub(world[p]).applyQuaternion(bindRot[p].clone().invert()) : world[n].clone();
    }
    const geo = {}, acc = {};
    let order = null;
    rig.traverse((o) => {
      if (!o.isMesh) return;
      const m = /^[MF]_(.+?)(\d)?$/.exec(o.name);
      if (!m) return;
      const g = o.geometry;
      if (o.isSkinnedMesh) {
        if (!order) order = o.skeleton.bones.map(bn);
        const k = m[1], lod = +(m[2] || 0);
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3);
        (geo[k] = geo[k] || [null, null])[lod] = g;
      } else {
        // hats, glasses and the badge are rigid: move them into the space of the bone they ride
        const k = m[1].replace(/^acc_/, ''), on = k === 'badge' ? 'Chest' : 'Head';
        const gg = g.clone().applyMatrix4(o.matrixWorld);
        gg.translate(-world[on].x, -world[on].y, -world[on].z);
        acc[k] = { geo: gg, on };
      }
    });
    for (const k in geo) if (!geo[k][1]) geo[k][1] = geo[k][0];
    // the inverse bind matrices of our own skeleton
    const b = buildBones(local);
    b.UpperArmL.rotation.z = armA; b.UpperArmR.rotation.z = -armA;
    b.Hips.updateMatrixWorld(true);
    const inverses = order.map((n) => b[n].matrixWorld.clone().invert());
    BASE[sx] = { local, inverses, order, geo, acc, hipsY: world.Hips.y, armA };
  }
  CLIPS = {};
  for (const [name, c] of Object.entries(clips.clips)) {
    CLIPS[name] = {
      n: c.n, secs: c.secs,
      list: Object.entries(c.bones).map(([bn, arr]) => [bn.replace('.', ''), Float32Array.from(arr)]),
      hips: Float32Array.from(c.hips),
    };
  }
}

function buildBones(local) {
  const b = {};
  for (const n of TOPO) {
    const bone = new THREE.Bone();
    bone.name = n;
    bone.position.copy(local[n]);
    if (PARENT[n]) b[PARENT[n]].add(bone);
    b[n] = bone;
  }
  return b;
}

// --------------------------------------------------------------------------------------------- looks
const SKINS = [0xf6d3b8, 0xf1c8a6, 0xe3b28e, 0xd9a47c, 0xc58c63, 0xb87d56, 0xa06844, 0x8d5a3b, 0x744528, 0x5e3a25, 0x4a2c1b, 0x3f2618];
const HAIRS = [0x0e0a08, 0x0e0a08, 0x1e140d, 0x3b2414, 0x3b2414, 0x5a3a1e, 0x6b4a26, 0x8a6236, 0xb08a50, 0xd2b47a, 0x5a1d0e, 0x8a3a1a];
const GREYS = [0x8a8a8a, 0xb8b6b2, 0xdedbd6];
const EYES = [0x3b2414, 0x3b2414, 0x4a2c18, 0x2a1a10, 0x5a4a2a, 0x3a5a7a, 0x4f7f9a, 0x4a6a3a, 0x6a6a5a];
const SHIRTS = [0xb03030, 0x2f5fa8, 0xe0e0dc, 0x2b2b2e, 0x3f7a3a, 0xd9a520, 0x7a3fa0, 0xe07a30, 0x5aa0c8, 0x8c8c86, 0xc84b78, 0xf2efe6, 0x1f6f6a, 0xe8b4c0, 0x6b8e23];
const PANTS = [0x1d2533, 0x2c2c2e, 0x55493a, 0x3a4b63, 0x6b6b66, 0x2e3d2a, 0xb3a58a, 0x27344d, 0xd8cfb8];
const SHOES = [0x111111, 0x5a3b22, 0xdddddd, 0x22223a, 0x8a1c1c, 0xe8e4da];

const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const skinTone = () => { const i = Math.floor(Math.random() * (SKINS.length - 1)); return new THREE.Color(SKINS[i]).lerp(new THREE.Color(SKINS[i + 1]), Math.random()).getHex(); };

// fills in what an older look (an old save, a shop's spread) is missing; never changes what is there
export function completeLook(look, seed) {
  const L = { ...look };
  const r = seeded(seed ?? hashLook(look));
  if (L.sex !== 'm' && L.sex !== 'f') L.sex = 'm';
  if (!(L.h > 0)) L.h = 1;
  if (L.wt === undefined) L.wt = 0;
  if (L.mu === undefined) L.mu = 0;
  if (!Array.isArray(L.face)) L.face = [0, 0, 0, 0, 0];
  if (!TOPS.includes(L.top)) L.top = 'tshirt';
  if (L.top === 'dress') L.bottom = null;
  else if (!BOTTOMS.includes(L.bottom)) L.bottom = 'pants';
  if (L.sex === 'm' && (L.top === 'dress' || L.bottom === 'skirt')) { if (L.top === 'dress') L.top = 'tshirt'; L.bottom = 'pants'; }
  if (!HAIRSTYLES.includes(L.hs)) L.hs = L.sex === 'f' ? 'long' : 'short';
  if (L.eye === undefined) L.eye = EYES[Math.floor(r() * EYES.length)];
  if (L.beard === undefined || L.sex === 'f') L.beard = 0;
  if (L.trim === undefined) L.trim = null;
  if (L.skin === undefined) L.skin = SKINS[4];
  if (L.shirt === undefined) L.shirt = SHIRTS[2];
  if (L.pants === undefined) L.pants = PANTS[0];
  if (L.hair === undefined) L.hair = HAIRS[0];
  if (L.shoes === undefined) L.shoes = SHOES[0];
  return L;
}
function hashLook(l) { let h = 7; for (const k of ['skin', 'shirt', 'pants', 'hair', 'shoes']) h = (h * 31 + ((l && l[k]) | 0)) >>> 0; return h; }
function seeded(s) { let x = (s >>> 0) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

export function randomHumanLook(kind) {
  const f = kind === 'cop' ? Math.random() < 0.3 : Math.random() < 0.5;
  const sex = f ? 'f' : 'm';
  const age = Math.random();                        // 0 young .. 1 old
  const grey = age > 0.78 && Math.random() < 0.8;
  const L = {
    sex, h: clamp(1 + gauss() * 0.045, 0.9, 1.1),
    wt: clamp(gauss() * 0.55 + age * 0.35 - 0.05, -0.8, 1), mu: clamp(Math.random() * (f ? 0.5 : 0.9) - 0.1, 0, 1),
    face: [gauss() * 0.9, gauss() * 0.9, gauss() * 0.9, gauss() * 0.9, gauss() * 0.9],
    skin: skinTone(), hair: grey ? pick(GREYS) : pick(HAIRS), eye: pick(EYES),
    beard: !f && Math.random() < 0.45 ? rand(0.25, 1) : 0,
    shirt: pick(SHIRTS), pants: pick(PANTS), shoes: pick(SHOES),
  };
  L.hs = f ? pick(['long', 'long', 'bob', 'ponytail', 'bun', 'curly', 'afro', 'side', 'short', 'crop'])
    : pick(['short', 'short', 'crop', 'side', 'buzz', 'buzz', 'curly', 'afro', 'long', 'mohawk', 'bald']);
  if (grey && !f && Math.random() < 0.4) L.hs = 'bald';
  if (f) { L.top = pick(['tshirt', 'tshirt', 'tank', 'tank', 'longsleeve', 'dress', 'dress', 'hoodie', 'jacket']); L.bottom = L.top === 'dress' ? null : pick(['pants', 'pants', 'shorts', 'skirt', 'skirt']); }
  else { L.top = pick(['tshirt', 'tshirt', 'tshirt', 'tank', 'longsleeve', 'longsleeve', 'hoodie', 'jacket', 'uniform']); L.bottom = pick(['pants', 'pants', 'pants', 'shorts', 'shorts']); }
  if (Math.random() < 0.3) L.trim = pick([0xf2f2ee, 0x111111, pick(SHIRTS)]);
  if (Math.random() < 0.08) L.glasses = pick(['nerd', 'nerd', 'shades', 'aviator']);
  if (Math.random() < 0.1) { L.hat = pick(['cap', 'cap', 'beanie', 'fedora']); L.hatC = pick([0x111111, 0xb03030, 0x2f5fa8, 0xe8e6e0, 0x6b4a26, 0x3f7a3a]); }
  if (kind === 'cop') Object.assign(L, { shirt: 0x1b2a4a, pants: 0x141c2e, shoes: 0x050505, cap: 0x10182a, top: 'uniform', bottom: 'pants', trim: 0x26385e, glasses: null, hat: null });
  if (kind === 'clerk') Object.assign(L, { shirt: pick([0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12]), top: 'uniform', bottom: f && Math.random() < 0.4 ? 'skirt' : 'pants', hat: null, trim: 0xf2f2ee });
  if (kind === 'thug') Object.assign(L, { top: pick(['tank', 'hoodie', 'jacket', 'tshirt']), shirt: pick([0x111111, 0x2b2b2e, 0x8c8c86, 0xb03030, 0xe0e0dc]), bottom: 'pants' });
  return completeLook(L);
}

// --------------------------------------------------------------------------------------------- material
// One standard material per person and mesh kind; the colour of every vertex comes from the person's palette
// (by its region), times the ambient occlusion baked in Blender. Skin under a garment is not drawn.
function humanCompile(sh) {
  const U = this.userData.U;
  sh.uniforms.uPal = U.uPal; sh.uniforms.uRough = U.uRough; sh.uniforms.uHide = U.uHide; sh.uniforms.uTat = U.uTat;
  sh.vertexShader = 'attribute float _rgn;\nattribute float _zone;\nattribute float _cov;\nattribute vec4 color;\nflat varying int vRgn;\nflat varying int vZone;\nvarying vec3 vAO;\nvarying float vHid;\nuniform int uHide;\n'
    + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRgn = int(_rgn + 0.5); vZone = int(_zone + 0.5); vAO = color.rgb;
      vHid = (int(_cov + 0.5) & uHide) != 0 ? 1.0 : 0.0;`);
  sh.fragmentShader = `uniform vec3 uPal[${NRG}];\nuniform float uRough[${NRG}];\nuniform vec4 uTat;\nflat varying int vRgn;\nflat varying int vZone;\nvarying vec3 vAO;\nvarying float vHid;\n`
    + sh.fragmentShader
      .replace('#include <color_fragment>', `if (vHid > 0.999) discard;   // only skin wholly under the garment; its edge stays under the hem
        vec3 base = uPal[vRgn];
        if (vRgn == 0 && vZone == 5 && uTat.w > 0.5) base = mix(base, uTat.rgb, 0.8);
        diffuseColor.rgb = base * vAO;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uRough[vRgn];');
}
const humanKey = () => 'human-v1';
function humanMat(U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  m.userData.U = U;
  m.onBeforeCompile = humanCompile;
  m.customProgramCacheKey = humanKey;
  return m;
}
const ROUGH = [0.55, 0.4, 0.12, 0.12, 0.85, 0.75, 0.85, 0.8, 0.85, 0.45, 0.9, 0.55, 0.35, 0.6, 0.6, 0.8, 0.8, 0.06, 0.3, 0.3];
const _c = new THREE.Color(), _c2 = new THREE.Color();
function setPalette(U, L) {
  const P = U.uPal.value;
  const set = (slot, c) => P[slot].set(c.r, c.g, c.b);
  const skin = new THREE.Color(L.skin), hair = new THREE.Color(L.hair);
  set(RG.skin, skin);
  set(RG.lips, _c.copy(skin).multiply(_c2.setRGB(0.86, 0.62, 0.6)).lerp(_c2.set(0x9a3a3a), L.sex === 'f' && L.lip ? 0.45 : 0.08));
  set(RG.eyew, _c.setRGB(0.86, 0.84, 0.8));
  set(RG.iris, _c.set(L.eye));
  set(RG.brow, _c.copy(hair).lerp(_c2.set(0x0b0806), 0.35));
  set(RG.beard, _c.copy(skin).lerp(_c2.copy(hair).multiplyScalar(0.75), Math.min(0.95, (L.beard || 0) * 0.95)));
  set(RG.top, _c.set(L.shirt));
  const top = new THREE.Color(L.shirt);
  set(RG.trim, L.trim != null ? _c.set(L.trim) : _c.copy(top).multiplyScalar(0.55));
  set(RG.bottom, _c.set(L.top === 'dress' ? L.shirt : L.pants));
  set(RG.shoes, _c.set(L.shoes));
  set(RG.sole, new THREE.Color(L.shoes).getHSL({}).l > 0.6 ? _c.set(0xe6e2da) : _c.set(0x1a1816));
  set(RG.hair, hair);
  set(RG.nail, _c.copy(skin).lerp(_c2.setRGB(0.95, 0.8, 0.78), 0.45));
  set(RG.mouth, _c.setRGB(0.12, 0.03, 0.03));
  const scalp = L.hs === 'buzz' ? 0.82 : L.hs === 'bald' ? 0 : 0.35;
  set(RG.scalp, _c.copy(skin).lerp(hair, scalp));
  set(RG.hat, _c.set(L.hat === 'police' || L.cap ? (L.cap || 0x10182a) : (L.hatC ?? 0x222222)));
  set(RG.band, _c.set(L.cap ? 0x0a0a0a : 0x151515));
  set(RG.lens, _c.set(L.glasses === 'nerd' ? 0x34444f : L.glasses === 'aviator' ? 0x5a4520 : 0x060606));
  set(RG.frame, _c.set(L.glasses === 'aviator' ? 0xd4af37 : 0x111111));
  set(RG.badge, _c.set(0xd4af37));
  U.uTat.value.set(...(L.tattoo ? new THREE.Color(L.tattoo).toArray() : [0, 0, 0]), L.tattoo ? 1 : 0);
  let mask = 0;
  for (const g of [L.top, L.bottom]) if (g) mask |= 1 << GARMENT_BITS.indexOf(g);
  U.uHide.value = mask;
}

// --------------------------------------------------------------------------------------------- a person
const HAT_HAIR = { afro: 'crop', bun: 'short', mohawk: 'crop', curly: 'short', side: 'short' };
const SPHERE = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3);
const IDENT = new THREE.Matrix4();

export function makeHuman(look) {
  const L = completeLook(look);
  const base = BASE[L.sex];
  const root = new THREE.Group(), inner = new THREE.Group();
  root.add(inner);
  inner.scale.setScalar(L.h);
  const b = buildBones(base.local);
  inner.add(b.Hips);
  const skel = new THREE.Skeleton(base.order.map((n) => b[n]), base.inverses);
  const U = { uPal: { value: Array.from({ length: NRG }, () => new THREE.Vector3()) }, uRough: { value: Float32Array.from(ROUGH) }, uHide: { value: 0 }, uTat: { value: new THREE.Vector4() } };
  setPalette(U, L);
  const mats = { body: humanMat(U), cloth: humanMat(U), hair: humanMat(U), acc: humanMat(U) };
  const hat = L.cap ? 'police' : L.hat || null;
  let hs = L.hs;
  if (hat && HAT_HAIR[hs]) hs = HAT_HAIR[hs];
  const want = [['body', 'body', mats.body], [L.top, 'top', mats.cloth]];
  if (L.bottom) want.push([L.bottom, 'bottom', mats.cloth]);
  if (hs !== 'buzz' && hs !== 'bald') want.push(['hair_' + hs, 'hair', mats.hair]);
  const meshes = [];
  for (const [key, role, mat] of want) {
    const g = base.geo[key];
    if (!g) continue;
    const m = new THREE.SkinnedMesh(g[0], mat);
    m.bind(skel, IDENT);
    m.boundingSphere = SPHERE;
    m.castShadow = m.receiveShadow = true;
    m.userData.geos = g; m.userData.role = role;
    inner.add(m);
    meshes.push(m);
  }
  const accs = [];
  const addAcc = (k) => {
    const a = base.acc[k];
    if (!a) return;
    const m = new THREE.Mesh(a.geo, mats.acc);
    m.castShadow = true;
    b[a.on].add(m); accs.push(m);
  };
  if (hat) addAcc(hat);
  if (L.glasses) addAcc('glasses_' + L.glasses);
  if (L.cap) addAcc('badge');
  const rig = {
    b, inner, skel, meshes, accs, U, look: L, base, lod: 0,
    body: meshes[0], gait: Math.random(), idleOff: Math.random() * 8, blinkT: rand(0.5, 4), blink: 0,
    face: new Float32Array(15), lookYaw: 0, lookPitch: 0, turnW: 0, turnPh: 0, lastHeading: null, sitK: 0,
  };
  applyBuild(rig);
  // the old code's names for the body parts, so everything that poses or hangs things on people keeps working
  const parts = { Pelvis: b.Hips, Torso: b.Spine, Head: b.Head, ArmL: b.UpperArmL, ArmR: b.UpperArmR, LegL: b.ThighL, LegR: b.ThighR };
  for (const [arm, hand] of [[b.UpperArmL, b.HandL], [b.UpperArmR, b.HandR]]) {
    arm.add = function (...objs) {
      for (const o of objs) {
        if (o.isBone) THREE.Object3D.prototype.add.call(this, o);
        else { o.position.y += HAND_DY; hand.add(o); }
      }
      return this;
    };
  }
  return { root, parts, rig, look: L };
}

function applyBuild(r) {
  const L = r.look;
  const heavy = Math.max(0, L.wt), slim = Math.max(0, -L.wt);
  for (const m of r.meshes) {
    const inf = m.morphTargetInfluences;
    if (!inf || !inf.length) continue;
    inf[0] = heavy; inf[1] = slim; if (inf.length > 2) inf[2] = L.mu;
    if (m === r.body && inf.length > 7) for (let i = 0; i < 5; i++) inf[3 + i] = clamp(L.face[i], -1.2, 1.2);
  }
}

function setLod(r, lod) {
  if (r.lod === lod) return;
  r.lod = lod;
  for (const m of r.meshes) {
    m.geometry = m.userData.geos[lod];
    m.updateMorphTargets();
  }
  applyBuild(r);
}

// --------------------------------------------------------------------------------------------- animation
const PI = Math.PI;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function resetPose(r) {
  for (const n of TOPO) r.b[n].rotation.set(0, 0, 0);
  r.b.Hips.position.copy(r.base.local.Hips);
}
// adds w x the clip at time t (0..1 of its loop)
function addClip(r, c, t, w, only) {
  if (w < 0.002) return;
  const f = (((t % 1) + 1) % 1) * c.n, i0 = Math.floor(f) % c.n, i1 = (i0 + 1) % c.n, a = f - Math.floor(f);
  const j0 = i0 * 3, j1 = i1 * 3;
  for (const [n, arr] of c.list) {
    if (only && !only.has(n)) continue;
    const rr = r.b[n].rotation;
    rr.x += w * (arr[j0] + (arr[j1] - arr[j0]) * a);
    rr.y += w * (arr[j0 + 1] + (arr[j1 + 1] - arr[j0 + 1]) * a);
    rr.z += w * (arr[j0 + 2] + (arr[j1 + 2] - arr[j0 + 2]) * a);
  }
  if (!only) {
    const h = c.hips, p = r.b.Hips.position;
    p.x += w * (h[j0] + (h[j1] - h[j0]) * a);
    p.y += w * (h[j0 + 1] + (h[j1 + 1] - h[j0 + 1]) * a);
    p.z += w * (h[j0 + 2] + (h[j1 + 2] - h[j0 + 2]) * a);
  }
}
// moves the pose k of the way to the clip (for the bones the clip has)
function mixClip(r, c, t, k, only) {
  if (k < 0.002) return;
  const f = (((t % 1) + 1) % 1) * c.n, i0 = Math.floor(f) % c.n, j0 = i0 * 3;
  for (const [n, arr] of c.list) {
    if (only && !only.has(n)) continue;
    const rr = r.b[n].rotation;
    rr.x += (arr[j0] - rr.x) * k; rr.y += (arr[j0 + 1] - rr.y) * k; rr.z += (arr[j0 + 2] - rr.z) * k;
  }
}
const UPPER = new Set(['UpperArmL', 'UpperArmR', 'LowerArmL', 'LowerArmR', 'HandL', 'HandR', 'Neck', 'Head', 'Spine']);
const LEGS = new Set(['ThighL', 'ThighR', 'ShinL', 'ShinR', 'FootL', 'FootR', 'ToeL', 'ToeR']);
const L1 = 0.425, L2 = 0.415;
// how far the hips come down when the thigh swings t and the knee bends k
const legDrop = (t, k) => (L1 + L2) - (L1 * Math.cos(t) + L2 * Math.cos(t + k));

function E(bone, x, y, z) { bone.rotation.set(x, y, z); }

function skiRig(q, r, st, onFoot) {
  const b = r.b, c = st.crouch || 0.4, lean = st.lean || 0, br = st.brake || 0;
  if (onFoot) q.root.rotation.set(0, q.heading + (st.board ? PI / 2 : 0), st.board ? 0 : lean * 0.35, 'YXZ');
  else q.root.rotation.set(0, st.board ? PI / 2 : 0, 0);
  let drop;
  if (st.board) {
    const tl = -0.3 - c * 0.4, tr = 0.3 + c * 0.2, kl = 0.7 + c * 0.7, kr = 0.35 + c * 0.6;
    E(b.ThighL, tl, 0, 0.3); E(b.ShinL, kl, 0, 0); E(b.FootL, -(tl + kl) * 0.6, 0, -0.3);
    E(b.ThighR, tr, 0, -0.3); E(b.ShinR, kr, 0, 0); E(b.FootR, -(tr + kr) * 0.6, 0, 0.3);
    E(b.UpperArmL, 0, 0, 1.1 + lean * 0.5); E(b.UpperArmR, 0, 0, -1.1 + lean * 0.5);
    E(b.LowerArmL, -0.25, 0, 0); E(b.LowerArmR, -0.25, 0, 0);
    E(b.Spine, 0.15 + c * 0.25, 0, -lean * 0.25);
    E(b.Neck, -0.1, -0.55, 0); E(b.Head, -0.05, -0.4, 0);
    drop = Math.min(legDrop(tl, kl), legDrop(tr, kr));
  } else {
    const splay = br * 0.22, t = st.air ? -0.9 : -0.18 - c * 0.28, k = st.air ? 1.4 : 0.36 + c * 0.6;
    E(b.ThighL, t, 0, 0.05 + splay); E(b.ThighR, t, 0, -0.05 - splay);
    E(b.ShinL, k, 0, 0); E(b.ShinR, k, 0, 0);
    E(b.FootL, -(t + k), 0, -splay * 0.8); E(b.FootR, -(t + k), 0, splay * 0.8);
    const tuck = c > 0.8;
    E(b.UpperArmL, tuck ? -1.2 : -0.55, 0, tuck ? -0.1 : 0.3); E(b.UpperArmR, tuck ? -1.2 : -0.55, 0, tuck ? 0.1 : -0.3);
    E(b.LowerArmL, tuck ? -0.9 : -0.55, 0, 0); E(b.LowerArmR, tuck ? -0.9 : -0.55, 0, 0);
    E(b.Spine, 0.25 + c * 0.45, 0, -lean * 0.15);
    E(b.Neck, -(0.25 + c * 0.45) * 0.55, 0, 0);
    drop = st.air ? 0 : legDrop(t, k);
  }
  q.root.position.y -= drop * r.look.h;
  r.fist = 1;
}

// the whole body for one frame (people.js Person.animate hands over to this when the person has a rig)
export function animateHuman(q, dt, WEAPONS) {
  const r = q.rig, b = r.b, L = r.look;
  if (!q.root.visible && q !== G.player) { if (!q.vehicle) q.root.position.copy(q.pos); return; }   // hidden: nothing to pose
  // level of detail by distance to the camera
  const cam = G.camera ? G.camera.position : null;
  q.root.getWorldPosition(_v);
  const dc = cam ? _v.distanceTo(cam) : 0;
  setLod(r, dc > (r.lod ? 20 : 26) ? 1 : 0);
  resetPose(r);
  r.fist = 0.3; r.mood = null;
  const talking = q.talkUntil > G.time;
  bodyPose(q, r, b, L, dt, WEAPONS);
  // the collarbones follow the arms a little, so lowered arms give sloping shoulders, not square ones
  const A = r.base.armA;
  b.ClavL.rotation.z += clamp((b.UpperArmL.rotation.z - A) * 0.2, -0.16, 0.2);
  b.ClavR.rotation.z += clamp((b.UpperArmR.rotation.z + A) * 0.2, -0.2, 0.16);
  if (r.lod === 0 && dc < 30) face(q, r, b, dt, talking);
}

function bodyPose(q, r, b, L, dt, WEAPONS) {
  const v = q.vehicle;
  if (!v) {
    q.root.position.copy(q.pos);
    const lying = q.dead || q.state === 'down' || q.state === 'fly';
    if (lying) {
      const target = -PI / 2;
      q.lie = (q.lie || 0) + (target - (q.lie || 0)) * Math.min(1, dt * 10);
      if (q.state === 'fly') q.lie = -PI / 2 + Math.sin(q.timer * 8) * 0.6;
      q.root.rotation.set(q.lie, q.heading, 0, 'YXZ');
      q.root.position.y += 0.12;
      const fl = q.state === 'fly' ? Math.sin(q.timer * 11) : 0;
      E(b.ThighL, 0.1 - fl * 0.5, 0, 0.12); E(b.ThighR, -0.25 + fl * 0.5, 0, -0.1);
      E(b.ShinL, 0.15 + Math.abs(fl) * 0.6, 0, 0); E(b.ShinR, 0.45, 0, 0);
      E(b.FootL, 0.5, 0, 0); E(b.FootR, 0.45, 0, 0);
      E(b.UpperArmL, -0.3 - fl, 0, 0.75); E(b.UpperArmR, 0.2 + fl, 0, -0.85);
      E(b.LowerArmL, -0.5, 0, 0); E(b.LowerArmR, -0.25, 0, 0);
      E(b.Neck, 0, q.dead ? 0.5 : 0, 0); E(b.Head, 0.1, q.dead ? 0.3 : 0, 0);
      r.mood = q.dead ? 'dead' : 'hurt';
      return;
    }
    q.lie = 0;
    q.root.rotation.set(0, q.heading, 0, 'YXZ');
    if (q.skiing && q.sk && q.sk.mode === 'ski') { skiRig(q, r, q.skiState, true); return; }
  } else if (v.skis && !q.dead) {
    q.root.position.set(0, 0.04, 0);
    skiRig(q, r, { lean: v.lean || 0, crouch: v.crouch || 0.4, board: v.board, brake: v.brake || 0, air: v.air }, false);
    return;
  } else if (v.standing && !q.dead) {
    // surfing: knees bent, arms out for balance; lying on the board to paddle out
    const lean = v.carve || 0;
    q.root.rotation.set(0, PI / 2 + (v.trickSpin || 0), lean * 0.4);
    E(b.ThighL, -0.45, 0, 0.25); E(b.ShinL, 0.75, 0, 0); E(b.FootL, -0.3, 0, -0.25);
    E(b.ThighR, 0.15, 0, -0.25); E(b.ShinR, 0.55, 0, 0); E(b.FootR, -0.7, 0, 0.25);
    E(b.UpperArmL, 0, 0, 1.2 + lean * 0.4); E(b.UpperArmR, 0, 0, -1.2 + lean * 0.4);
    E(b.LowerArmL, -0.2, 0, 0); E(b.LowerArmR, -0.2, 0, 0);
    E(b.Spine, v.riding ? 0.3 : 0.12, 0, 0); E(b.Neck, -0.15, -0.5, 0); E(b.Head, 0, -0.35, 0);
    if (!v.riding && v.paddling) {
      const s = Math.sin(G.time * 6);
      q.root.rotation.set(1.45, 0, 0);
      E(b.UpperArmL, -2.6 + s * 0.8, 0, 0.2); E(b.UpperArmR, -2.6 - s * 0.8, 0, -0.2);
      E(b.LowerArmL, -0.3 - Math.max(0, -s) * 0.6, 0, 0); E(b.LowerArmR, -0.3 - Math.max(0, s) * 0.6, 0, 0);
      E(b.ThighL, 0, 0, 0.06); E(b.ThighR, 0, 0, -0.06); E(b.ShinL, 0.1, 0, 0); E(b.ShinR, 0.1, 0, 0);
      E(b.FootL, 0.9, 0, 0); E(b.FootR, 0.9, 0, 0);
      E(b.Spine, 0, 0, 0); E(b.Neck, -0.6, 0, 0); E(b.Head, -0.3, 0, 0);
    }
    return;
  } else if (v.isCoasterCar && !q.dead) {
    // a coaster or flat-ride rider: seated, hands on the bar; on the big moments the braver ones throw their arms up
    const th = v.thrill || 0, brave = ((q.id * 7919) % 100) / 100;
    seated(b, 1.45);
    const up = q === G.player ? 0 : clamp((th - 0.25 - brave * 0.5) * 3, 0, 1), wave = Math.sin(G.time * 6 + q.id) * 0.15 * up;
    E(b.UpperArmL, lerp(-0.85, -2.9, up) + wave, 0, lerp(-0.12, 0.35, up)); E(b.UpperArmR, lerp(-0.85, -2.9, up) - wave, 0, lerp(0.12, -0.35, up));
    E(b.LowerArmL, lerp(-0.75, -0.2, up), 0, 0); E(b.LowerArmR, lerp(-0.75, -0.2, up), 0, 0);
    E(b.Spine, v.wet ? 0.25 : -0.05 * th, 0, 0);
    r.fist = up > 0.5 ? 0.3 : 1;
    r.mood = th > 0.6 ? (brave > 0.5 ? 'thrill' : 'scared') : 'happy';
    return;
  } else {
    // in a car, boat or aircraft
    seated(b, 1.25);
    if (q.dead) { E(b.Spine, 0.4, 0, 0.1); E(b.Neck, 0.4, 0.3, 0); E(b.Head, 0.3, 0, 0.2); E(b.UpperArmL, -0.2, 0, 0); E(b.UpperArmR, -0.2, 0, 0); r.mood = 'dead'; }
    else if (q.seat === 0) {
      // hands on the wheel, which turns with the steering
      const st = (v.input && v.input.steer) || 0;
      E(b.UpperArmL, -1.0 + st * 0.15, 0, -0.18); E(b.UpperArmR, -1.0 - st * 0.15, 0, 0.18);
      E(b.LowerArmL, -0.75 + st * 0.2, 0, 0); E(b.LowerArmR, -0.75 - st * 0.2, 0, 0);
      E(b.HandL, 0, 0.2, 0); E(b.HandR, 0, -0.2, 0);
      E(b.Neck, 0, st * 0.25, 0);
      r.fist = 1;
    } else {
      E(b.UpperArmL, -0.45, 0, 0.05); E(b.UpperArmR, -0.45, 0, -0.05);
      E(b.LowerArmL, -0.95, 0, 0); E(b.LowerArmR, -0.95, 0, 0);
      E(b.Neck, 0, Math.sin(G.time * 0.3 + q.id) * 0.35, 0);
    }
    return;
  }
  const sp = q.speed;
  if (q.swimming) {
    q.phase += dt * 5;
    const s = Math.sin(q.phase), c = Math.cos(q.phase);
    E(b.ThighL, -0.35 + s * 0.3, 0, 0.05); E(b.ThighR, -0.35 - s * 0.3, 0, -0.05);
    E(b.ShinL, 0.35 + c * 0.25, 0, 0); E(b.ShinR, 0.35 - c * 0.25, 0, 0);
    E(b.FootL, 0.8, 0, 0); E(b.FootR, 0.8, 0, 0);
    E(b.UpperArmL, -PI * 0.6 + s * 0.8, 0, 0.3); E(b.UpperArmR, -PI * 0.6 - s * 0.8, 0, -0.3);
    E(b.LowerArmL, -0.25 - Math.max(0, c) * 0.9, 0, 0); E(b.LowerArmR, -0.25 - Math.max(0, -c) * 0.9, 0, 0);
    E(b.Spine, 0.5, s * 0.12, 0); E(b.Neck, -0.45, -s * 0.15, 0);
    return;
  }
  // ---- on foot: idle, walk and run clips blended by speed, the steps locked to the ground covered
  const cyc = clamp(0.95 + sp * 0.42, 1.2, 3.9);
  r.gait = (r.gait + sp * dt / cyc) % 1;
  const move = sm(0.05, 0.7, sp), run = sm(2.6, 4.3, sp);
  addClip(r, CLIPS.idle, (G.time + r.idleOff) / CLIPS.idle.secs, 1 - move);
  addClip(r, CLIPS.walk, r.gait, move * (1 - run));
  addClip(r, CLIPS.run, r.gait, move * run);
  // stepping round on the spot when turning while standing
  const h = q.heading;
  if (r.lastHeading === null) r.lastHeading = h;
  const turnRate = dt > 0 ? wrapAngle(h - r.lastHeading) / dt : 0;
  r.lastHeading = h;
  const turning = sp < 0.4 && Math.abs(turnRate) > 0.9;
  r.turnW += ((turning ? 1 : 0) - r.turnW) * Math.min(1, dt * 8);
  if (r.turnW > 0.01) {
    r.turnPh = (r.turnPh + dt * clamp(Math.abs(turnRate) * 0.35, 0.9, 1.8)) % 1;
    mixClip(r, CLIPS.turn, r.turnPh, r.turnW, LEGS);
    b.Spine.rotation.y += clamp(turnRate * 0.05, -0.15, 0.15) * r.turnW;
  }
  if (q.vy !== 0) {
    // in the air: knees up, arms out
    E(b.ThighL, -0.55, 0, 0.05); E(b.ThighR, 0.2, 0, -0.05); E(b.ShinL, 0.9, 0, 0); E(b.ShinR, 0.55, 0, 0);
    E(b.FootL, 0.2, 0, 0); E(b.FootR, 0.35, 0, 0);
    E(b.UpperArmL, -0.35, 0, 0.45); E(b.UpperArmR, 0.15, 0, -0.45); E(b.LowerArmL, -0.5, 0, 0); E(b.LowerArmR, -0.4, 0, 0);
  }
  const amp = Math.min(sp / 2.2, 1);
  if (q.state === 'surrender' || q.state === 'cower') {
    E(b.UpperArmL, -PI * 0.88, 0, 0.3); E(b.UpperArmR, -PI * 0.88, 0, -0.3);
    E(b.LowerArmL, -0.65, 0, 0); E(b.LowerArmR, -0.65, 0, 0);
    E(b.HandL, -0.3, 0, 0); E(b.HandR, -0.3, 0, 0);
    r.mood = 'scared';
    if (q.state === 'cower') {
      E(b.ThighL, -1.1, 0, 0.15); E(b.ThighR, -1.1, 0, -0.15); E(b.ShinL, 1.9, 0, 0); E(b.ShinR, 1.9, 0, 0);
      E(b.FootL, -0.75, 0, 0); E(b.FootR, -0.75, 0, 0);
      E(b.Spine, 0.45, 0, 0); E(b.Chest, 0.15, 0, 0); E(b.Neck, 0.35, 0, 0);
      E(b.UpperArmL, -2.3, 0, 0.6); E(b.UpperArmR, -2.3, 0, -0.6); E(b.LowerArmL, -1.9, 0, 0); E(b.LowerArmR, -1.9, 0, 0);
      q.root.position.y -= legDrop(-1.1, 1.9) * L.h * 0.95;
      b.Hips.position.z -= 0.12;
    }
  } else if (q.aiming && q.weapon) {
    // the gun arm straight along the line of fire, the other hand coming over to support it
    const ap = q.aimPitch || 0;
    E(b.UpperArmR, -PI / 2 + ap, 0, 0); E(b.LowerArmR, 0, 0, 0); E(b.HandR, 0, 0, 0);
    if (WEAPONS[q.weapon].two) { E(b.UpperArmL, -PI / 2 + ap + 0.15, 0, -0.55); E(b.LowerArmL, -0.35, 0, 0); }
    else { E(b.UpperArmL, -PI / 2 + ap + 0.25, 0, -0.45); E(b.LowerArmL, -0.55, 0, 0); }
    b.Spine.rotation.y += 0.12; b.Neck.rotation.x = -ap * 0.5; b.Neck.rotation.y = -0.08;
    r.fist = 1; r.mood = 'angry';
  } else if (q.weapon && q.kind !== 'clerk') {
    const sw = Math.sin(r.gait * PI * 2) * amp;
    E(b.UpperArmR, -0.3 + sw * 0.25, 0, -0.1); E(b.LowerArmR, -0.55, 0, 0);
    r.fist = 1;
  }
  if (q.punchT > 0) {
    const k = Math.sin((0.3 - q.punchT) / 0.3 * PI);
    E(b.UpperArmR, -PI / 2 * k - 0.2, 0, 0.15 * k); E(b.LowerArmR, -(1 - k) * 1.7 - 0.1, 0, 0);
    E(b.UpperArmL, -0.9, 0, 0.1); E(b.LowerArmL, -1.8, 0, 0);
    b.Spine.rotation.y -= 0.35 * k; b.Chest.rotation.y -= 0.15 * k;
    r.fist = 1; r.mood = 'angry';
  }
  if (q.state === 'talk') { mixClip(r, CLIPS.talk, (G.time + r.idleOff) / CLIPS.talk.secs, 0.85 * (1 - move), UPPER); r.mood = r.mood || 'chat'; }
  if (q.state === 'flee' || q.state === 'panic') r.mood = r.mood || 'scared';
  // sitting down and standing up blend over half a second
  const sitting = q.pose === 'sit' && sp < 0.1;
  r.sitK += ((sitting ? 1 : 0) - r.sitK) * Math.min(1, dt * 5);
  if (q.pose && sp < 0.1) applyPose(q, r, b, L);
  if (r.sitK > 0.002) {
    mixClip(r, CLIPS.sit, (G.time + r.idleOff) / CLIPS.sit.secs, r.sitK);
    const drop = Math.max(0, r.base.hipsY * L.h - 0.56);
    q.root.position.y -= drop * r.sitK;
    b.Hips.position.z += 0.06 * r.sitK;
  }
}

function seated(b, knees) {
  E(b.ThighL, -1.45, 0, 0.07); E(b.ThighR, -1.45, 0, -0.07);
  E(b.ShinL, knees, 0, 0); E(b.ShinR, knees, 0, 0);
  E(b.FootL, 0.15, 0, 0); E(b.FootR, 0.15, 0, 0);
}

function applyPose(q, r, b, L) {
  const t = G.time + q.id;
  switch (q.pose) {
    case 'lie':
      q.root.rotation.set(-PI / 2, q.heading, 0, 'YXZ'); q.root.position.y += 0.12;
      E(b.UpperArmL, -2.9, 0, 0.3); E(b.UpperArmR, -2.9, 0, -0.3); E(b.LowerArmL, -0.5, 0, 0); E(b.LowerArmR, -0.5, 0, 0);
      E(b.ThighL, -0.05, 0, 0.08); E(b.ThighR, -0.25, 0, -0.06); E(b.ShinL, 0.08, 0, 0); E(b.ShinR, 0.5, 0, 0);
      E(b.FootL, 0.6, 0, 0); E(b.FootR, 0.3, 0, 0); E(b.Spine, 0, 0, 0); E(b.Neck, -0.1, 0, 0); E(b.Head, 0, 0, 0);
      r.mood = 'rest';
      break;
    case 'photo':
      E(b.UpperArmL, -1.35, 0, -0.4); E(b.UpperArmR, -1.35, 0, 0.4); E(b.LowerArmL, -0.75, 0, 0); E(b.LowerArmR, -0.75, 0, 0);
      E(b.HandL, 0.2, 0, 0); E(b.HandR, 0.2, 0, 0); b.Spine.rotation.x = -0.05; b.Neck.rotation.x = -0.05;
      r.mood = 'happy';
      break;
    case 'cheer': {
      const s = Math.sin(t * 7);
      E(b.UpperArmL, -2.85 + s * 0.3, 0, 0.3); E(b.UpperArmR, -2.85 - s * 0.3, 0, -0.3);
      E(b.LowerArmL, -0.35, 0, 0); E(b.LowerArmR, -0.35, 0, 0);
      const up = Math.max(0, s);
      q.root.position.y += up * 0.22;
      E(b.ShinL, 0.5 * (1 - up), 0, 0); E(b.ShinR, 0.5 * (1 - up), 0, 0); E(b.FootL, up * 0.5, 0, 0); E(b.FootR, up * 0.5, 0, 0);
      r.fist = 1; r.mood = 'thrill';
      break;
    }
    case 'talk':
      mixClip(r, CLIPS.talk, t / CLIPS.talk.secs, 1, UPPER);
      r.mood = 'chat';
      break;
    case 'phone':
      E(b.UpperArmR, -1.0, 0, 0.45); E(b.LowerArmR, -0.45, 0, 0); E(b.HandR, 0, 0, 0);
      E(b.UpperArmL, -0.1, 0, 0.1); E(b.LowerArmL, -0.2, 0, 0);
      b.Spine.rotation.x = 0.04; b.Neck.rotation.x = 0.25; b.Head.rotation.x = 0.15;
      break;
  }
}

// ---- the face: blinking, expressions for the moment, talking, and a glance at the player nearby
const MOODS = {
  //        smile frown open browUp browAngry
  happy: [0.7, 0, 0.05, 0.1, 0], chat: [0.35, 0, 0, 0.15, 0], thrill: [0.9, 0, 0.75, 0.4, 0], scared: [0, 0.6, 0.45, 0.9, 0],
  angry: [0, 0.5, 0.05, 0, 0.9], hurt: [0, 0.8, 0.35, 0.3, 0.5], dead: [0, 0, 0.3, 0, 0], rest: [0.15, 0, 0, 0, 0],
};
const PERS = { friendly: [0.25, 0, 0, 0.05, 0], chatty: [0.3, 0, 0, 0.1, 0], rude: [0, 0.25, 0, 0, 0.3], nervous: [0, 0.2, 0, 0.35, 0], tough: [0, 0.1, 0, 0, 0.35] };
function face(q, r, b, dt, talking) {
  const inf = r.body.morphTargetInfluences;
  if (!inf || inf.length < 15) return;
  const tgt = MOODS[r.mood] || PERS[q.personality] || MOODS.rest;
  const f = r.face;
  const k = Math.min(1, dt * 6);
  for (let i = 0; i < 5; i++) f[i] += (tgt[i] - f[i]) * k;
  let open = f[2];
  if (talking) open = Math.max(open, 0.15 + 0.35 * Math.abs(Math.sin(G.time * 13 + q.id) * Math.sin(G.time * 5.3 + q.id * 3)));
  // blinking every few seconds; the dead keep their eyes shut
  r.blinkT -= dt;
  if (r.blinkT <= 0) { r.blink = 0.16; r.blinkT = rand(1.8, 5.5) * (Math.random() < 0.15 ? 0.15 : 1); }
  let bl = 0;
  if (r.blink > 0) { r.blink -= dt; bl = Math.sin(clamp(1 - r.blink / 0.16, 0, 1) * PI); }
  if (r.mood === 'dead' || (r.mood === 'rest' && q.pose === 'lie')) bl = 1;
  inf[MORPH.blink] = bl;
  inf[MORPH.smile] = f[0]; inf[MORPH.frown] = f[1]; inf[MORPH.open] = open; inf[MORPH.browUp] = f[3]; inf[MORPH.browAngry] = f[4];
  r.fistV = (r.fistV ?? 0.12) + ((r.fist ?? 0.12) - (r.fistV ?? 0.12)) * Math.min(1, dt * 10);
  inf[MORPH.fist] = r.fistV;
  // look at the player when they are close and in front
  const P = G.player;
  let yaw = 0, pitch = 0;
  if (P && P !== q && !q.vehicle && !q.dead && !q.aiming && r.mood !== 'scared') {
    const dx = P.pos.x - q.pos.x, dz = P.pos.z - q.pos.z, d = Math.hypot(dx, dz);
    if (d < 7 && d > 0.4) {
      const rel = wrapAngle(Math.atan2(dx, dz) - q.heading);
      if (Math.abs(rel) < 1.9) { yaw = clamp(rel, -1.1, 1.1); pitch = clamp(-((P.pos.y + 1.6) - (q.pos.y + 1.6)) / d, -0.4, 0.4); }
    }
  }
  r.lookYaw += (yaw - r.lookYaw) * Math.min(1, dt * 4);
  r.lookPitch += (pitch - r.lookPitch) * Math.min(1, dt * 4);
  b.Neck.rotation.y += r.lookYaw * 0.45; b.Head.rotation.y += r.lookYaw * 0.55;
  b.Head.rotation.x += r.lookPitch * 0.6;
}
