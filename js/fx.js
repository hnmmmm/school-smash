// 먼지·파편·불꽃 입자, 바닥 자국, 합성 효과음
import * as THREE from 'three';
import { scene, noAO } from './engine.js?v=20261205015818';
import { rnd } from './state.js?v=20261205015818';

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}
const DOT = softDot();

export class Particles {
  constructor(cap, size, opacity, additive, drag, soft = true) {
    this.cap = cap; this.i = 0; this.drag = drag;
    this.p = new Float32Array(cap * 3).fill(-9999);
    this.c = new Float32Array(cap * 3);
    this.v = new Float32Array(cap * 3);
    this.l = new Float32Array(cap);
    this.g = new Float32Array(cap);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.c, 3));
    this.geo = geo;
    const mat = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, opacity, depthWrite: false,
      map: soft ? DOT : null, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    if (additive) mat.toneMapped = false;
    this.pts = new THREE.Points(geo, mat);
    this.pts.frustumCulled = false;
    scene.add(this.pts); noAO.push(this.pts);
  }
  emit(x, y, z, vx, vy, vz, col, life, grav) {
    const i = this.i, k = i * 3; this.i = (i + 1) % this.cap;
    this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z;
    this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz;
    this.c[k] = col.r; this.c[k + 1] = col.g; this.c[k + 2] = col.b;
    this.l[i] = life; this.g[i] = grav;
  }
  update(dt) {
    const d = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.cap; i++) {
      if (this.l[i] <= 0) continue;
      const k = i * 3;
      this.l[i] -= dt;
      if (this.l[i] <= 0) { this.p[k + 1] = -9999; continue; }
      this.v[k] *= d; this.v[k + 1] = this.v[k + 1] * d - this.g[i] * dt; this.v[k + 2] *= d;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      if (this.p[k + 1] < 0.1) { this.p[k + 1] = 0.1; this.v[k + 1] *= -0.2; }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
  clear() { this.l.fill(0); this.p.fill(-9999); }
}
export const dustFx = new Particles(5000, 2.0, 0.45, false, 1.5);
export const bitFx = new Particles(4000, 0.5, 0.95, false, 0.3, false);
export const fireFx = new Particles(4000, 1.6, 0.9, true, 1.2);
const C = h => new THREE.Color(h);
export const COL = {
  dust: [C(0xb8ad9c), C(0x9a917f), C(0xd1c7b4)],
  glass: C(0xc6ecfb),
  fire: [C(0xff8a1f), C(0xffc23d), C(0xff4d0d)],
  cyan: [C(0x9ff3ff), C(0xffffff), C(0x5fd8ff)],
  violet: [C(0xffb36b), C(0xffe7b0), C(0xff7a3d)],
  green: [C(0x9dff9a), C(0xd8ffd0)],
};
export function dust(p, n, spread, speed) {
  n = Math.min(n, 140);
  for (let i = 0; i < n; i++) dustFx.emit(p.x + rnd(spread), p.y + rnd(spread * 0.5), p.z + rnd(spread),
    rnd(speed), Math.random() * speed * 0.7, rnd(speed), COL.dust[i % 3], 1.4 + Math.random() * 2.6, -0.4);
}
export function shards(b) {
  for (let i = 0; i < 16; i++) bitFx.emit(b.x + rnd(b.hx), b.y + rnd(b.hy), b.z + rnd(b.hx), rnd(4), Math.random() * 4, rnd(4), COL.glass, 1.5 + Math.random(), 9.8);
}
export function sparks(p, n, cols, speed, grav = 9) {
  for (let i = 0; i < n; i++) fireFx.emit(p.x, p.y, p.z, rnd(speed), Math.random() * speed, rnd(speed), cols[i % cols.length], 0.3 + Math.random() * 0.6, grav);
}
export const shake = { v: 0 };
// 타격감: 많이 부술수록 화면이 크게 흔들리고, 큰 한 방에는 잠깐 멈칫(히트스톱)과 번쩍임
export const hit = { stop: 0, last: 0, at: new THREE.Vector3(), flash: () => {} };
export function impact(p, n) {
  hit.at.set(p.x, p.y, p.z);
  shake.v += Math.min(0.7, n * 0.035);
  const now = performance.now();
  if (n >= 10 && now - hit.last > 280) {
    hit.last = now;
    hit.stop = Math.min(0.13, 0.03 + n * 0.0025);
    if (n >= 25) hit.flash(Math.min(0.55, n / 120));
  }
}

// 바닥 자국 (그을음, 운석 구덩이): 하나의 InstancedMesh를 돌려 쓴다
const DEC = 500;
const decalMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x2a221c, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), DEC);
decalMesh.frustumCulled = false; decalMesh.renderOrder = 2;
const M = new THREE.Matrix4();
let di = 0;
export function clearDecals() { M.makeScale(0, 0, 0); for (let i = 0; i < DEC; i++) decalMesh.setMatrixAt(i, M); decalMesh.instanceMatrix.needsUpdate = true; }
clearDecals();
scene.add(decalMesh); noAO.push(decalMesh);
export function decal(x, y, z, r) {
  M.makeScale(r, 1, r).setPosition(x, y + 0.08, z);
  decalMesh.setMatrixAt(di, M); di = (di + 1) % DEC; decalMesh.instanceMatrix.needsUpdate = true;
}

// 효과음 (전부 코드로 합성)
let AC = null, NB = null, lastCrash = 0, master = null;
export function audio() {
  try {
    if (!AC) {
      AC = new AudioContext();
      master = AC.createGain(); master.gain.value = 0.8; master.connect(AC.destination);
      NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
      const d = NB.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (AC.state === 'suspended') AC.resume();
  } catch (e) { AC = null; }
}
export function noise(dur, freq, type, vol) {
  if (!AC) return;
  const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = NB; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur);
}
export function tone(f0, f1, dur, vol, type = 'sine') {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}
export function crash(size) {
  const now = performance.now(); if (now - lastCrash < 70) return; lastCrash = now;
  noise(0.3 + size * 0.9, 250 + 500 / (1 + size), 'lowpass', Math.min(0.9, 0.25 + size * 0.3));
  tone(90, 35, 0.25 + size * 0.3, Math.min(0.7, 0.2 + size * 0.25));
}
let lastGlass = 0;
export function glassSfx() {
  const now = performance.now(); if (now - lastGlass < 60) return; lastGlass = now;
  noise(0.2, 3500, 'highpass', 0.08); tone(2400 + Math.random() * 1500, 1800, 0.12, 0.03, 'triangle');
}
// 계속 나는 소리 (토네이도 바람, 레이저, 블랙홀 웅웅)
export function loop(kind) {
  if (!AC) return { set() {}, stop() {} };
  const g = AC.createGain(); g.gain.value = 0; g.connect(master);
  let src, f;
  if (kind === 'wind' || kind === 'rumble') {
    src = AC.createBufferSource(); src.buffer = NB; src.loop = true;
    f = AC.createBiquadFilter(); f.type = kind === 'wind' ? 'bandpass' : 'lowpass'; f.frequency.value = kind === 'wind' ? 500 : 90; f.Q.value = kind === 'wind' ? 0.8 : 0.7;
    src.connect(f).connect(g);
  } else {
    src = AC.createOscillator();
    src.type = kind === 'laser' ? 'sawtooth' : kind === 'ufo' ? 'sine' : 'triangle';
    src.frequency.value = kind === 'laser' ? 120 : kind === 'ufo' ? 220 : 45;
    const lfo = AC.createOscillator(), lg = AC.createGain();
    lfo.frequency.value = kind === 'ufo' ? 5 : 30; lg.gain.value = kind === 'ufo' ? 40 : 8;
    lfo.connect(lg).connect(src.frequency); lfo.start();
    f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'laser' ? 1800 : 900;
    src.connect(f).connect(g);
  }
  src.start();
  return {
    set(v) { g.gain.setTargetAtTime(v, AC.currentTime, 0.05); },
    stop() { g.gain.setTargetAtTime(0, AC.currentTime, 0.05); setTimeout(() => { try { src.stop(); } catch (e) {} }, 400); },
  };
}
