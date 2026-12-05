// Particles, tracers, muzzle flashes, decals, skid marks, explosions, pickups
import * as THREE from 'three';
import { G, rand } from './game.js';
import * as TX from './textures.js';

let dot;
class Particles {
  constructor(scene, max, size, blending, gravity = 0, drag = 0) {
    this.max = max; this.gravity = gravity; this.drag = drag; this.next = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.alpha = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    this.pa = new THREE.BufferAttribute(this.pos, 3); this.pa.setUsage(THREE.DynamicDrawUsage);
    this.ca = new THREE.BufferAttribute(this.col, 4); this.ca.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pa); geo.setAttribute('color', this.ca);
    const mat = new THREE.PointsMaterial({ size, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending, sizeAttenuation: true });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, r, g, b, a) {
    const i = this.next; this.next = (i + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = this.maxLife[i] = life;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.alpha[i] = a;
  }
  update(dt) {
    const k = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.gravity * dt;
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] *= k; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.col[i * 4 + 3] = this.alpha[i] * t;
    }
    this.pa.needsUpdate = true; this.ca.needsUpdate = true;
  }
}

export const FX = {
  init(scene) {
    dot = TX.softDot();
    this.scene = scene;
    this.smoke = new Particles(scene, 900, 2.4, THREE.NormalBlending, -0.8, 0.6);
    this.fire = new Particles(scene, 600, 1.3, THREE.AdditiveBlending, -2.5, 0.8);
    this.spark = new Particles(scene, 500, 0.12, THREE.AdditiveBlending, 9.8, 0.3);
    this.blood = new Particles(scene, 400, 0.16, THREE.NormalBlending, 9.8, 0.5);
    this.dust = new Particles(scene, 300, 0.5, THREE.NormalBlending, 1, 1.5);
    // tracers
    const N = 48;
    this.trPos = new Float32Array(N * 6); this.trCol = new Float32Array(N * 8); this.trLife = new Float32Array(N); this.trNext = 0;
    const tg = new THREE.BufferGeometry();
    this.trPA = new THREE.BufferAttribute(this.trPos, 3); this.trCA = new THREE.BufferAttribute(this.trCol, 4);
    tg.setAttribute('position', this.trPA); tg.setAttribute('color', this.trCA);
    this.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.tracers.frustumCulled = false;
    scene.add(this.tracers);
    // muzzle flash
    this.flashLight = new THREE.PointLight(0xffb060, 0, 12, 2);
    scene.add(this.flashLight);
    this.flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xffc070, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flashSprite.scale.setScalar(0.6); this.flashSprite.visible = false;
    scene.add(this.flashSprite);
    this.flashT = 0;
    // explosion light
    this.boomLight = new THREE.PointLight(0xff8030, 0, 40, 2);
    scene.add(this.boomLight);
    // decals
    const bg = new THREE.PlaneGeometry(1.8, 1.8); bg.rotateX(-Math.PI / 2);
    this.bloodDecals = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ map: TX.bloodDecal(), transparent: true, depthWrite: false, roughness: 0.2, polygonOffset: true, polygonOffsetFactor: -2 }), 60);
    this.bloodDecals.count = 0; this.bloodNext = 0; this.bloodDecals.frustumCulled = false;
    scene.add(this.bloodDecals);
    const sg = new THREE.PlaneGeometry(0.24, 0.7); sg.rotateX(-Math.PI / 2);
    this.skids = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: TX.skid(), transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -1 }), 1500);
    this.skids.count = 0; this.skidNext = 0; this.skids.frustumCulled = false;
    scene.add(this.skids);
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.up = new THREE.Vector3(0, 1, 0);
    this.cashGeo = new THREE.BoxGeometry(0.35, 0.12, 0.2);
    this.cashMat = new THREE.MeshStandardMaterial({ color: 0x3cb043, emissive: 0x1a6b1f, emissiveIntensity: 0.6, roughness: 0.5 });
  },
  sparks(x, y, z, n = 10, speed = 5) {
    for (let i = 0; i < n; i++) this.spark.emit(x, y, z, rand(-1, 1) * speed, rand(0, 1) * speed, rand(-1, 1) * speed, rand(0.2, 0.5), 1, 0.75, 0.35, 1);
  },
  bloodBurst(x, y, z, n = 14) {
    for (let i = 0; i < n; i++) this.blood.emit(x, y, z, rand(-2, 2), rand(0, 3), rand(-2, 2), rand(0.4, 0.8), 0.45, 0.02, 0.02, 1);
  },
  dustPuff(x, y, z, n = 6) {
    for (let i = 0; i < n; i++) this.dust.emit(x, y, z, rand(-1, 1), rand(0, 1.5), rand(-1, 1), rand(0.4, 0.9), 0.55, 0.52, 0.48, 0.6);
  },
  smokePuff(x, y, z, dark = 0.2, a = 0.5) {
    this.smoke.emit(x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), rand(-0.4, 0.4), rand(1, 2.2), rand(-0.4, 0.4), rand(1.5, 3), dark, dark, dark, a);
  },
  flame(x, y, z) {
    this.fire.emit(x + rand(-0.4, 0.4), y, z + rand(-0.4, 0.4), rand(-0.3, 0.3), rand(1, 3), rand(-0.3, 0.3), rand(0.3, 0.7), 1, rand(0.35, 0.6), 0.1, 0.9);
  },
  tracer(ax, ay, az, bx, by, bz) {
    const i = this.trNext; this.trNext = (i + 1) % this.trLife.length;
    this.trPos.set([ax, ay, az, bx, by, bz], i * 6);
    this.trCol.set([1, 0.85, 0.5, 0.9, 1, 0.9, 0.6, 0.2], i * 8);
    this.trLife[i] = 0.06;
  },
  muzzle(x, y, z) {
    this.flashLight.position.set(x, y, z); this.flashLight.intensity = 25;
    this.flashSprite.position.set(x, y, z); this.flashSprite.visible = true;
    this.flashSprite.material.rotation = Math.random() * 6;
    this.flashT = 0.05;
  },
  explosion(x, y, z) {
    for (let i = 0; i < 90; i++) this.fire.emit(x, y + 0.5, z, rand(-6, 6), rand(1, 9), rand(-6, 6), rand(0.4, 1.1), 1, rand(0.3, 0.7), 0.1, 1);
    for (let i = 0; i < 50; i++) this.smoke.emit(x, y + 1, z, rand(-3, 3), rand(1, 6), rand(-3, 3), rand(2, 5), 0.12, 0.11, 0.1, 0.8);
    this.sparks(x, y + 0.5, z, 60, 14);
    this.boomLight.position.set(x, y + 2, z); this.boomLight.intensity = 400;
    G.shake = Math.max(G.shake, 1.2);
  },
  bloodPool(x, y, z) {
    const i = this.bloodNext; this.bloodNext = (i + 1) % 60;
    this.q.setFromAxisAngle(this.up, Math.random() * 6);
    this.m4.compose(new THREE.Vector3(x, y + 0.02, z), this.q, new THREE.Vector3(1, 1, 1).multiplyScalar(rand(0.7, 1.2)));
    this.bloodDecals.setMatrixAt(i, this.m4);
    this.bloodDecals.count = Math.max(this.bloodDecals.count, i + 1);
    this.bloodDecals.instanceMatrix.needsUpdate = true;
  },
  skid(x, y, z, heading) {
    const i = this.skidNext; this.skidNext = (i + 1) % 1500;
    this.q.setFromAxisAngle(this.up, heading);
    this.m4.compose(new THREE.Vector3(x, y + 0.025, z), this.q, new THREE.Vector3(1, 1, 1));
    this.skids.setMatrixAt(i, this.m4);
    this.skids.count = Math.max(this.skids.count, i + 1);
    this.skids.instanceMatrix.needsUpdate = true;
  },
  dropCash(x, y, z, amount) {
    const m = new THREE.Mesh(this.cashGeo, this.cashMat);
    m.position.set(x, y + 0.3, z); m.castShadow = true;
    this.scene.add(m);
    G.pickups.push({ mesh: m, x, z, amount, t: G.time });
  },
  update(dt) {
    this.smoke.update(dt); this.fire.update(dt); this.spark.update(dt); this.blood.update(dt); this.dust.update(dt);
    for (let i = 0; i < this.trLife.length; i++) {
      if (this.trLife[i] > 0) { this.trLife[i] -= dt; if (this.trLife[i] <= 0) { this.trCol[i * 8 + 3] = 0; this.trCol[i * 8 + 7] = 0; } }
    }
    this.trPA.needsUpdate = true; this.trCA.needsUpdate = true;
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) { this.flashLight.intensity = 0; this.flashSprite.visible = false; } }
    if (this.boomLight.intensity > 0) this.boomLight.intensity = Math.max(0, this.boomLight.intensity - dt * 600);
    for (const p of G.pickups) { p.mesh.rotation.y += dt * 2; p.mesh.position.y = 0.45 + Math.sin(G.time * 3) * 0.08 + (p.y0 || 0); }
  },
};
