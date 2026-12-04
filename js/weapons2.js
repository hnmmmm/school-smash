// 추가 무기 20종 + 비밀 무기 (제육볶음의 독가스 살포)
import * as THREE from 'three';
import { S, rnd, clamp } from './state.js?v=20261205015818';
import { camera } from './engine.js?v=20261205015818';
import { T } from './textures.js?v=20261205015818';
import { damageAt, queryBlocks, hurt, removeDyn, castPick } from './school.js?v=20261205015818';
import { knockTrees } from './city.js?v=20261205015818';
import { dust, sparks, COL, shake, crash, tone, noise, loop, decal, fireFx, dustFx, bitFx, glassSfx } from './fx.js?v=20261205015818';
import { FX, g, camFlat, std, basic, toastFn, forEachDyn, push, flash, mlight, llight, projectile, sweeper } from './wcore.js?v=20261205015818';

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const C = h => new THREE.Color(h);
const mesh = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; return m; };
const ic = s => `<svg viewBox="0 0 40 40" aria-hidden="true">${s}</svg>`;
const add = (...o) => g().add(...o);
const rem = (...o) => g().remove(...o);
// 카메라 쪽에서 목표를 지나 반대편까지 가는 직선 경로
function lane(p, back, fwd, y) {
  const [cx, cz] = camFlat(p);
  return { a: new THREE.Vector3(p.x + cx * back, y, p.z + cz * back), b: new THREE.Vector3(p.x - cx * fwd, y, p.z - cz * fwd), dx: -cx, dz: -cz };
}
function beamMesh(color, r1, r2, op) {
  const core = mesh(new THREE.CylinderGeometry(r1, r1, 1, 12, 1, true), basic({ color: new THREE.Color(...color), toneMapped: false }), false);
  const glow = mesh(new THREE.CylinderGeometry(r2, r2, 1, 16, 1, true), basic({ color: new THREE.Color(...color.map(c => Math.min(1, c / 3))), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), false);
  return [core, glow];
}
function aimBeam(meshes, src, dst) {
  for (const m of meshes) {
    m.position.copy(src).add(dst).multiplyScalar(0.5);
    m.scale.set(1, src.distanceTo(dst), 1);
    m.quaternion.setFromUnitVectors(UP, V2.copy(src).sub(dst).normalize());
  }
}

/* ---- 축구공 슛 ---- */
const soccerMat = std(0xffffff, { roughness: 0.4 }), blackMat = std(0x111111, { roughness: 0.5 });
function soccer(p) {
  const L = lane(p, 32, 0, 3.4);
  const m = new THREE.Group(); m.add(mesh(new THREE.SphereGeometry(3.2, 28, 18), soccerMat));
  for (let i = 0; i < 12; i++) { const s = mesh(new THREE.CircleGeometry(0.9, 5), blackMat, false); const n = new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - 2 * (i + 0.5) / 12), i * 2.4); s.position.copy(n).multiplyScalar(3.21); s.lookAt(n.multiplyScalar(10)); m.add(s); }
  const d = Math.hypot(p.x - L.a.x, p.z - L.a.z);
  projectile({ pos: L.a, vel: { x: L.dx * 30, y: 9 + Math.min(10, d * 0.1), z: L.dz * 30 }, r: 3.2, density: 2, mesh: m, dmgK: 7, radK: 0.06, rad0: 2.3, bounce: 0.75, life: 9 });
  tone(140, 70, 0.2, 0.4, 'square');
}

/* ---- 수박 낙하 ---- */
function melonTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#2f7d32'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 16; i++) { x.fillStyle = '#1b4d1e'; x.beginPath(); x.moveTo(i * 16, 0); for (let y = 0; y <= 128; y += 8) x.lineTo(i * 16 + Math.sin(y * 0.2 + i) * 3, y); x.lineTo(i * 16 + 7, 128); x.lineTo(i * 16 + 7, 0); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const melonMat = std(0xffffff, { map: melonTex(), roughness: 0.45 });
const RED = [C(0xe8323c), C(0xff6b6b), C(0x2a1a12)];
function melon(p) {
  const m = mesh(new THREE.SphereGeometry(4.2, 28, 18), melonMat); m.scale.set(1, 0.85, 1.15);
  const ring = mesh(new THREE.RingGeometry(5, 6, 40), basic({ color: 0xe8323c, transparent: true, opacity: 0.7, depthWrite: false }), false);
  ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, p.y + 0.2, p.z);
  add(m, ring);
  let t = 0;
  FX.push({
    update(dt) {
      t += dt; const k = Math.min(1, t / 1.1);
      m.position.set(p.x, p.y + 90 * (1 - k * k) + 3.5, p.z); m.rotation.x += dt * 3;
      if (k < 1) return true;
      const n = damageAt(p, 8, 160, { power: 10, bias: { x: 0, y: 4, z: 0 } });
      for (let i = 0; i < 160; i++) bitFx.emit(p.x, p.y + 2, p.z, rnd(14), Math.random() * 14, rnd(14), RED[i % 3], 1.5 + Math.random(), 12);
      dust(p, 60, 4, 6); shake.v += 0.6; crash(1); noise(0.4, 900, 'lowpass', 0.5);
      if (p.y < 1.5) decal(p.x, 0, p.z, 6);
      if (n > 20) toastFn('철퍽!');
      return false;
    },
    dispose() { rem(m, ring); },
  });
}

/* ---- 번개 ---- */
const boltMat = basic({ color: new THREE.Color(3, 3.4, 4), toneMapped: false });
function bolt(a, b) {
  const pts = [a.clone()];
  for (let i = 1; i < 10; i++) { const t = i / 10; pts.push(new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(rnd(4), 0, rnd(4)))); }
  pts.push(b.clone());
  const m = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.35, 5), boltMat, false);
  add(m);
  let t = 0;
  FX.push({ update(dt) { t += dt; m.visible = Math.random() > 0.3; return t < 0.3; }, dispose() { rem(m); m.geometry.dispose(); } });
}
function lightning(p) {
  const top = new THREE.Vector3(p.x + rnd(20), p.y + 160, p.z + rnd(20));
  bolt(top, p);
  damageAt(p, 5.5, 230, { power: 6, bias: { x: 0, y: 3, z: 0 } });
  sparks(p, 80, COL.cyan, 14, 10); dust(p, 30, 2, 4);
  flash.position.copy(p).y += 4; flash.intensity = 6000; flash.color.set(0xbfe8ff);
  noise(0.6, 1200, 'lowpass', 0.8); tone(80, 30, 0.6, 0.5, 'sawtooth'); shake.v += 0.5;
  const near = queryBlocks(p, 18).filter(b => b.state === 0).sort(() => Math.random() - 0.5).slice(0, 4);
  let prev = p;
  near.forEach((b, i) => setTimeout(() => {
    if (!S.W) return;
    const q = new THREE.Vector3(b.x, b.y, b.z); bolt(prev, q); prev = q;
    damageAt(q, 3.5, 160, { power: 4 }); sparks(q, 30, COL.cyan, 8, 10);
  }, 80 * (i + 1)));
  knockTrees(p, 6);
}

/* ---- 종이비행기 편대 ---- */
const paperMat = std(0xfafafa, { roughness: 0.8, side: THREE.DoubleSide, flatShading: true });
const planeGeo = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 2.2, -1.4, 0, -1.4, 0, -0.35, -1, 0, 0, 2.2, 1.4, 0, -1.4, 0, -0.35, -1], 3)); g.computeVertexNormals(); return g; })();
function planes(p) {
  const [cx, cz] = camFlat(p);
  const targets = queryBlocks(p, 16).filter(b => b.state === 0).sort(() => Math.random() - 0.5).slice(0, 24);
  for (let i = 0; i < 24; i++) {
    const m = mesh(planeGeo, paperMat); add(m);
    const start = new THREE.Vector3(p.x + cx * 70 + rnd(30), p.y + 45 + Math.random() * 25, p.z + cz * 70 + rnd(30));
    const tb = targets[i % targets.length], end = tb ? new THREE.Vector3(tb.x, tb.y, tb.z) : new THREE.Vector3(p.x + rnd(12), Math.max(0.5, p.y + rnd(4)), p.z + rnd(12));
    const dur = 1.3 + Math.random() * 1.1, delay = Math.random() * 0.8;
    let t = -delay;
    FX.push({
      update(dt) {
        t += dt; if (t < 0) { m.visible = false; return true; } m.visible = true;
        const k = Math.min(1, t / dur);
        V.lerpVectors(start, end, k); V.y += Math.sin(k * Math.PI) * 8;
        m.lookAt(V); m.position.copy(V);
        if (k < 1) return true;
        damageAt(end, 2.8, 95, { power: 4 }); dust(end, 6, 1, 2); if (Math.random() < 0.3) crash(0.3);
        return false;
      },
      dispose() { rem(m); },
    });
  }
  tone(900, 600, 0.6, 0.05, 'triangle');
}

/* ---- 로켓 주먹 ---- */
const gloveMat = std(0xd62828, { roughness: 0.35 }), cuffMat = std(0xf1f1f1, { roughness: 0.5 });
function rocketFist(p) {
  const L = lane(p, 70, 45, Math.max(2.5, p.y));
  const fist = new THREE.Group();
  const ball = mesh(new THREE.SphereGeometry(2.6, 24, 16), gloveMat); ball.scale.set(1, 0.9, 1.15);
  const cuff = mesh(new THREE.CylinderGeometry(1.8, 1.8, 2.4, 20), cuffMat); cuff.rotation.x = Math.PI / 2; cuff.position.z = -2.8;
  fist.add(ball, cuff);
  const dist = L.a.distanceTo(L.b);
  sweeper({ mesh: fist, dur: dist / 75, r: 3.2, dmg: 210, every: 0.04, opts: { power: 12, bias: { x: L.dx * 22, y: 3, z: L.dz * 22 } },
    at(k, P, m) { P.lerpVectors(L.a, L.b, k); m.position.copy(P); m.lookAt(V.copy(P).add(new THREE.Vector3(L.dx, 0, L.dz))); for (let i = 0; i < 4; i++) fireFx.emit(P.x - L.dx * 4, P.y, P.z - L.dz * 4, rnd(2), rnd(2), rnd(2), COL.fire[i % 3], 0.4, 0); },
    onTick(P) { if (Math.random() < 0.3) dust(P, 6, 2, 3); } });
  tone(200, 900, 0.5, 0.15, 'sawtooth');
}

/* ---- 거대 스프링 ---- */
const springMat = std(0xb0b6bf, { metalness: 0.85, roughness: 0.25 }), padMat = std(0xff6f00, { roughness: 0.5 });
function spring(p) {
  const grp = new THREE.Group();
  const coil = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.6) * 3, i * 0.18, Math.sin(i * 0.6) * 3))), 200, 0.45, 6), springMat);
  const pad = mesh(new THREE.CylinderGeometry(5, 5, 1.2, 28), padMat); pad.position.y = 0.6;
  const top = mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.8, 24), padMat); top.position.y = 11;
  coil.position.y = 0.6; grp.add(coil, pad, top); add(grp);
  const [cx, cz] = camFlat(p), pts = [0, 1, 2].map(i => new THREE.Vector3(p.x - cx * i * 11, p.y, p.z - cz * i * 11));
  let t = 0, hit = -1;
  FX.push({
    update(dt) {
      t += dt;
      const i = Math.min(2, Math.floor(t / 0.65)), k = (t - i * 0.65) / 0.65;
      const from = i === 0 ? V.copy(pts[0]).setY(p.y + 40) : pts[i - 1], to = pts[i];
      grp.position.lerpVectors(from, to, Math.min(1, k)); grp.position.y += Math.sin(Math.min(1, k) * Math.PI) * (i === 0 ? 0 : 14) + (i === 0 ? (1 - k) * 40 : 0);
      coil.scale.y = 0.6 + 0.4 * Math.abs(Math.cos(k * Math.PI));
      if (k >= 1 && hit < i) {
        hit = i;
        const n = damageAt(to, 7.5, 180, { power: 8, bias: { x: 0, y: -12, z: 0 } });
        dust(to, 40 + n, 4, 5); shake.v += 0.5; tone(300, 900, 0.15, 0.25, 'square'); crash(0.7); knockTrees(to, 9);
      }
      return t < 0.65 * 3 + 0.4;
    },
    dispose() { rem(grp); },
  });
}

/* ---- 빔 계열 (돋보기 햇빛, 얼음 광선, 드릴) ---- */
function holdBeam({ color, r1, r2, op, srcOff, every, onHit, light, sound, extra }) {
  let st = null;
  return {
    down() { if (st) return; const ms = beamMesh(color, r1, r2, op); add(...ms); st = { ms, acc: 0, snd: loop(sound), ex: extra ? extra.make() : null }; },
    up() { if (!st) return; st.snd.stop(); rem(...st.ms); if (st.ex) extra.dispose(st.ex); llight.intensity = 0; st = null; },
    update(dt) {
      if (!st) return;
      const p = castPick(); st.snd.set(0.12);
      const vis = !!p; for (const m of st.ms) m.visible = vis; if (st.ex) extra.show(st.ex, vis);
      if (!p) return;
      aimBeam(st.ms, V.set(p.x + srcOff[0], p.y + srcOff[1], p.z + srcOff[2]), p);
      st.ms[1].scale.x = st.ms[1].scale.z = 0.85 + Math.random() * 0.3;
      llight.color.set(light); llight.position.copy(p).y += 1.5; llight.intensity = 250 + Math.random() * 150;
      if (st.ex) extra.update(st.ex, p, dt);
      st.acc += dt; if (st.acc >= every) { st.acc = 0; onHit(p); }
    },
  };
}
const sun = holdBeam({ color: [3, 2.4, 0.9], r1: 0.5, r2: 2.2, op: 0.3, srcOff: [-40, 400, 30], every: 0.05, light: 0xffc24a, sound: 'laser',
  onHit(p) { damageAt(p, 2.3, 23, { power: 3, bias: { x: 0, y: 4, z: 0 }, vaporize: true }); sparks(p, 6, COL.fire, 5, 6); dustFx.emit(p.x, p.y + 1, p.z, rnd(0.5), 3, rnd(0.5), COL.dust[1], 2.5, -0.6); if (p.y < 0.6) decal(p.x, 0, p.z, 0.9); } });
const ICE = C(0xbfe9ff);
const ice = holdBeam({ color: [1.2, 2.6, 3.6], r1: 0.6, r2: 2.6, op: 0.35, srcOff: [30, 300, -20], every: 0.08, light: 0x9fe3ff, sound: 'ufo',
  onHit(p) {
    for (const b of queryBlocks(p, 3.6)) {
      if (b.state !== 0 || Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) > 3.8) continue;
      if (!b.frozen) { b.frozen = true; b.tint = ICE.clone(); b.armor = 0.6; b.hp = Math.min(b.hp, 10); }
      hurt(b, 1.5);
      bitFx.emit(b.x + rnd(b.hx), b.y + rnd(b.hy), b.z + rnd(b.hx), rnd(1), 1, rnd(1), COL.glass, 1, 1);
    }
  } });
const drillMat = std(0x8d939b, { metalness: 0.9, roughness: 0.3, flatShading: true });
const drill = holdBeam({ color: [2.2, 1.6, 0.6], r1: 0.25, r2: 0.6, op: 0.15, srcOff: [0, 60, 0], every: 0.05, light: 0xffa040, sound: 'rumble',
  extra: {
    make() { const m = new THREE.Group(); const c = mesh(new THREE.ConeGeometry(2.6, 9, 10), drillMat); c.rotation.x = Math.PI; c.position.y = 4.5; const s = mesh(new THREE.CylinderGeometry(1.2, 1.2, 50, 10), std(0xf2c200, { roughness: 0.5 })); s.position.y = 34; m.add(c, s); add(m); return m; },
    show(m, v) { m.visible = v; }, update(m, p, dt) { m.position.lerp(V.copy(p), 0.35); m.rotation.y += dt * 30; shake.v = Math.max(shake.v, 0.12); },
    dispose(m) { rem(m); },
  },
  onHit(p) { damageAt(p, 2.9, 32, { power: 6, bias: { x: rnd(5), y: 5, z: rnd(5) }, vaporize: true }); sparks(p, 10, COL.fire, 8, 12); if (Math.random() < 0.4) dust(p, 4, 1, 3); } });

/* ---- 인형뽑기 집게 ---- */
const clawMat = std(0xc0c7d0, { metalness: 0.85, roughness: 0.3 });
let claw = null;
function clawMesh() {
  const m = new THREE.Group();
  const hub = mesh(new THREE.CylinderGeometry(2, 2, 2, 16), clawMat);
  const rope = mesh(new THREE.CylinderGeometry(0.15, 0.15, 60, 6), std(0x222222)); rope.position.y = 31;
  m.add(hub, rope); m.fingers = [];
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Group(); f.rotation.y = i * Math.PI * 2 / 3;
    const arm = mesh(new THREE.BoxGeometry(0.7, 5, 0.7), clawMat); arm.position.set(0, -2.5, 2.2); f.add(arm); m.add(f); m.fingers.push(arm);
  }
  return m;
}
const clawW = {
  down() {
    const p = castPick(); if (!p || claw) return;
    const m = clawMesh(); add(m);
    claw = { m, phase: 'drop', t: 0, target: p.clone(), pos: new THREE.Vector3(p.x, S.W.topH + 25, p.z), got: [] };
    tone(300, 200, 0.6, 0.08, 'square');
  },
  up() { if (claw) claw.phase = 'let'; },
  update(dt) {
    if (!claw) return;
    const c = claw; c.t += dt;
    if (c.phase === 'drop') {
      c.pos.y = Math.max(c.target.y + 3, c.pos.y - 45 * dt);
      for (const f of c.m.fingers) f.rotation.x = -0.5;
      if (c.pos.y <= c.target.y + 3.01) {
        damageAt(c.target, 3, 300, { power: 1, bias: { x: 0, y: 8, z: 0 } });
        forEachDyn(b => { if (Math.hypot(b.x - c.target.x, b.y - c.target.y, b.z - c.target.z) < 5 && c.got.length < 10) c.got.push(b); });
        c.phase = 'lift'; crash(0.5);
      }
    } else if (c.phase === 'lift' || c.phase === 'let') {
      const H = S.W.topH + 18;
      c.pos.y = Math.min(H, c.pos.y + 20 * dt);
      if (S.mouseG) { c.pos.x += (S.mouseG.x - c.pos.x) * Math.min(1, dt * 2); c.pos.z += (S.mouseG.z - c.pos.z) * Math.min(1, dt * 2); }
      for (const f of c.m.fingers) f.rotation.x = c.phase === 'let' ? -0.7 : 0.25;
      if (c.phase === 'lift') for (const b of c.got) {
        if (b.state !== 1) continue;
        const v = b.body.linvel();
        b.body.setLinvel({ x: (c.pos.x - b.x) * 4 + rnd(0.5), y: (c.pos.y - 4 - b.y) * 4, z: (c.pos.z - b.z) * 4 + rnd(0.5) }, true);
      }
      if (c.phase === 'let') { c.got = []; if (c.t > 0.1 && (c.letT = (c.letT || 0) + dt) > 0.6) { rem(c.m); claw = null; return; } }
    }
    c.m.position.copy(c.pos);
  },
  deselect() { if (claw) { rem(claw.m); claw = null; } },
};

/* ---- 자석 ---- */
let mag = null;
const magRed = std(0xd32f2f, { roughness: 0.4 }), magTip = std(0xdadde2, { metalness: 0.9, roughness: 0.25 });
function magMesh() {
  const m = new THREE.Group();
  const u = mesh(new THREE.TorusGeometry(3, 1.1, 12, 24, Math.PI), magRed); u.rotation.z = Math.PI;
  for (const s of [-1, 1]) { const tip = mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 12), magTip); tip.position.set(3 * s, -0.8, 0); m.add(tip); }
  m.add(u); return m;
}
const magnetW = {
  down() { if (mag) return; const m = magMesh(); add(m); mag = { m, acc: 0, snd: loop('ufo'), pos: new THREE.Vector3() }; },
  up() {
    if (!mag) return;
    forEachDyn(b => { const dx = b.x - mag.pos.x, dy = b.y - mag.pos.y, dz = b.z - mag.pos.z, d = Math.hypot(dx, dy, dz) || 1; if (d < 14) push(b, dx / d * 40 + rnd(10), 10 + Math.random() * 10, dz / d * 40 + rnd(10), 1); });
    mag.snd.stop(); rem(mag.m); mag = null; crash(0.6);
  },
  update(dt) {
    if (!mag) return;
    const p = castPick(); if (!p) return;
    mag.pos.lerp(V.set(p.x, p.y + 9, p.z), 0.25); mag.m.position.copy(mag.pos); mag.m.rotation.y += dt;
    mag.snd.set(0.15);
    forEachDyn(b => {
      const dx = mag.pos.x - b.x, dy = mag.pos.y - b.y, dz = mag.pos.z - b.z, d = Math.hypot(dx, dy, dz) || 1;
      if (d > 40) return;
      const a = Math.min(60, 900 / (d * d + 10));
      const v = b.body.linvel();
      push(b, dx / d * a - v.x * 0.8, dy / d * a + 9.81 - v.y * 0.8, dz / d * a - v.z * 0.8, dt);
    });
    mag.acc += dt; if (mag.acc > 0.1) { mag.acc = 0; damageAt(V.set(mag.pos.x, mag.pos.y - 9, mag.pos.z), 5, 10, { power: 0, bias: { x: 0, y: 8, z: 0 } }); }
  },
  deselect() { if (mag) { mag.snd.stop(); rem(mag.m); mag = null; } },
};

/* ---- 톱날 바퀴 ---- */
const sawMat = std(0xc9ced6, { metalness: 0.9, roughness: 0.2, flatShading: true });
function saw(p) {
  const L = lane(p, 40, 30, 4.2);
  const m = new THREE.Group();
  const disc = mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.6, 24), sawMat); disc.rotation.x = Math.PI / 2;
  for (let i = 0; i < 24; i++) { const tth = mesh(new THREE.ConeGeometry(0.6, 1.2, 4), sawMat, false); const a = i / 24 * Math.PI * 2; tth.position.set(Math.cos(a) * 4.6, Math.sin(a) * 4.6, 0); tth.rotation.z = a - Math.PI / 2; disc.add(tth); }
  disc.rotation.set(0, 0, 0); const wrap = new THREE.Group(); wrap.add(disc); disc.rotation.y = 0; m.add(wrap);
  for (const d of disc.children) d.rotation.x = 0;
  const snd = loop('laser');
  sweeper({ mesh: m, dur: L.a.distanceTo(L.b) / 24, r: 4, dmg: 260, every: 0.06, opts: { power: 9, bias: { x: L.dx * 10, y: 6, z: L.dz * 10 } },
    at(k, P, mm, t) { P.lerpVectors(L.a, L.b, k); mm.position.copy(P); mm.rotation.y = Math.atan2(L.dx, L.dz) + Math.PI / 2; disc.rotation.z = -t * 20; sparks(V.set(P.x, 0.5, P.z), 4, COL.fire, 6, 10); snd.set(0.1); },
    onEnd() { snd.stop(); } });
}

/* ---- 공룡 꼬리 ---- */
const dinoMat = std(0x5a8f3c, { roughness: 0.7, flatShading: true });
function tail(p) {
  const [cx, cz] = camFlat(p), R = 30;
  const pivot = new THREE.Vector3(p.x + cx * R, 0, p.z + cz * R);
  const base = Math.atan2(p.x - pivot.x, p.z - pivot.z);
  const grp = new THREE.Group();
  const tl = mesh(new THREE.ConeGeometry(4.5, R + 6, 12), dinoMat); tl.rotation.x = Math.PI / 2; tl.position.z = (R + 6) / 2; tl.position.y = 3.5;
  for (let i = 0; i < 8; i++) { const sp = mesh(new THREE.ConeGeometry(1.2, 3, 4), std(0xe8e0c0, { flatShading: true })); sp.position.set(0, 7.5 - i * 0.45, 4 + i * 3.4); grp.add(sp); }
  grp.add(tl); grp.position.copy(pivot); add(grp);
  let t = 0, acc = 0;
  const dur = 1.2;
  FX.push({
    update(dt) {
      t += dt; acc += dt;
      const k = Math.min(1, t / dur), a = base - 1.3 + 2.6 * (k * k * (3 - 2 * k));
      grp.rotation.y = a;
      if (acc > 0.05) {
        acc = 0;
        for (const r of [12, 20, 28]) {
          V.set(pivot.x + Math.sin(a) * r, 3.5, pivot.z + Math.cos(a) * r);
          damageAt(V, 4.2, 150, { power: 8, bias: { x: Math.cos(a) * 18, y: 4, z: -Math.sin(a) * 18 } });
          knockTrees(V, 5, { x: Math.cos(a) * 10, z: -Math.sin(a) * 10 });
        }
      }
      if (k >= 1 && !this.done) { this.done = true; crash(1); }
      return t < dur + 0.5;
    },
    dispose() { rem(grp); },
  });
  noise(0.5, 400, 'bandpass', 0.4);
}

/* ---- 거대 롤러 ---- */
const yellow = std(0xf2b705, { roughness: 0.5 }), drumMat = std(0x55595f, { metalness: 0.7, roughness: 0.35 });
function roller(p) {
  const L = lane(p, 60, 50, 0);
  const m = new THREE.Group();
  const drum = mesh(new THREE.CylinderGeometry(3.4, 3.4, 16, 28), drumMat); drum.rotation.z = Math.PI / 2; drum.position.y = 3.4;
  const body = mesh(new THREE.BoxGeometry(12, 6, 10), yellow); body.position.set(0, 6, -8);
  const cab = mesh(new THREE.BoxGeometry(6, 5, 5), std(0x9fd3ff, { roughness: 0.1, metalness: 0.3 })); cab.position.set(0, 11.2, -9);
  m.add(drum, body, cab);
  const snd = loop('rumble');
  sweeper({ mesh: m, dur: L.a.distanceTo(L.b) / 13, r: 5, dmg: 200, every: 0.07, opts: { power: 7, bias: { x: L.dx * 6, y: -6, z: L.dz * 6 }, cyl: 6.5 },
    at(k, P, mm, t) { P.lerpVectors(L.a, L.b, k); mm.position.copy(P); mm.rotation.y = Math.atan2(L.dx, L.dz); drum.rotation.x = t * 4; snd.set(0.5); shake.v = Math.max(shake.v, 0.15); },
    onTick(P) {
      const rx = -L.dz, rz = L.dx;
      for (const s of [-5.5, 5.5]) damageAt(V.set(P.x + rx * s, 0, P.z + rz * s), 4, 200, { power: 7, bias: { x: L.dx * 6, y: -6, z: L.dz * 6 }, cyl: 6.5 });
    },
    onEnd() { snd.stop(); } });
}

/* ---- 우박 폭풍 ---- */
const hailMat = std(0xe8f7ff, { roughness: 0.15, metalness: 0.1 }), cloudMat = std(0x4b5563, { roughness: 1, transparent: true, opacity: 0.9, flatShading: true });
function hail(p) {
  const cloud = new THREE.Group();
  for (let i = 0; i < 9; i++) { const c = mesh(new THREE.IcosahedronGeometry(9 + Math.random() * 5, 1), cloudMat, false); c.position.set(rnd(16), rnd(2), rnd(16)); c.scale.y = 0.45; cloud.add(c); }
  cloud.position.set(p.x, p.y + 75, p.z); add(cloud);
  const snd = loop('wind');
  let t = 0, acc = 0;
  FX.push({
    update(dt) {
      t += dt; acc += dt; snd.set(0.35);
      while (acc > 0.08 && t < 5) {
        acc -= 0.08;
        const pos = new THREE.Vector3(p.x + rnd(16), p.y + 70, p.z + rnd(16));
        projectile({ pos, vel: { x: rnd(2), y: -40, z: rnd(2) }, r: 1.3, density: 7, mesh: mesh(new THREE.IcosahedronGeometry(1.3, 1), hailMat), dmgK: 3.2, radK: 0.03, rad0: 1.4, life: 4, bounce: 0.3 });
        if (Math.random() < 0.15) glassSfx();
      }
      return t < 6;
    },
    dispose() { snd.stop(); rem(cloud); },
  });
}

/* ---- 불도저 ---- */
function dozer(p) {
  const L = lane(p, 55, 45, 0);
  const m = new THREE.Group();
  const body = mesh(new THREE.BoxGeometry(9, 6, 13), yellow); body.position.y = 5;
  const cab = mesh(new THREE.BoxGeometry(6, 5, 6), std(0x9fd3ff, { roughness: 0.1, metalness: 0.3 })); cab.position.set(0, 10.5, -2);
  const blade = mesh(new THREE.BoxGeometry(16, 7, 1.2), drumMat); blade.position.set(0, 3.6, 8.5);
  for (const s of [-1, 1]) { const tr = mesh(new THREE.BoxGeometry(2.6, 3, 14), std(0x2b2b2b, { roughness: 0.9 })); tr.position.set(s * 5, 1.5, 0); m.add(tr); }
  m.add(body, cab, blade);
  const snd = loop('rumble');
  sweeper({ mesh: m, dur: L.a.distanceTo(L.b) / 10, r: 5, dmg: 260, every: 0.07, opts: { power: 6, bias: { x: L.dx * 16, y: 3, z: L.dz * 16 }, cyl: 7.5 },
    at(k, P, mm) { P.lerpVectors(L.a, L.b, k); P.x += L.dx * 8.5; P.z += L.dz * 8.5; mm.position.set(P.x - L.dx * 8.5, 0, P.z - L.dz * 8.5); mm.rotation.y = Math.atan2(L.dx, L.dz); snd.set(0.6); shake.v = Math.max(shake.v, 0.18); },
    onTick(P) {
      const rx = -L.dz, rz = L.dx;
      for (const s of [-5.5, 5.5]) damageAt(V.set(P.x + rx * s, 0, P.z + rz * s), 4, 260, { power: 6, bias: { x: L.dx * 16, y: 3, z: L.dz * 16 }, cyl: 7.5 });
      forEachDyn(b => { if (Math.hypot(b.x - P.x, b.z - P.z) < 9 && b.y < 8) push(b, L.dx * 25, 4, L.dz * 25, 0.07); });
      if (Math.random() < 0.4) dust(P, 8, 4, 3);
    },
    onEnd() { snd.stop(); } });
  tone(60, 50, 1.5, 0.2, 'sawtooth');
}

/* ---- 화산 ---- */
const rockDark = std(0x3b2f2a, { roughness: 1, flatShading: true }), lavaMat = std(0xff5a00, { emissive: 0xff3a00, emissiveIntensity: 1.6, roughness: 0.6 });
function volcano(p) {
  const base = new THREE.Vector3(p.x, 0, p.z);
  const cone = mesh(new THREE.ConeGeometry(14, 16, 18, 1, true), rockDark); cone.position.copy(base).y = 8;
  const crater = mesh(new THREE.CircleGeometry(4, 18), lavaMat, false); crater.rotation.x = -Math.PI / 2; crater.position.y = 7.6; cone.add(crater);
  add(cone); cone.scale.set(1, 0.01, 1);
  const snd = loop('rumble');
  let t = 0, acc = 0, acc2 = 0;
  FX.push({
    update(dt) {
      t += dt; acc += dt; acc2 += dt;
      const grow = Math.min(1, t / 1.2); cone.scale.y = Math.max(0.01, grow);
      mlight.position.set(base.x, 22, base.z); mlight.intensity = 600 * grow;
      shake.v = Math.max(shake.v, 0.25 * grow); snd.set(0.7 * grow);
      if (t > 1.2 && t < 8.5) {
        while (acc > 0.12) {
          acc -= 0.12;
          const a = Math.random() * 6.28, sp = 8 + Math.random() * 14;
          projectile({ pos: new THREE.Vector3(base.x, 17, base.z), vel: { x: Math.cos(a) * sp, y: 24 + Math.random() * 14, z: Math.sin(a) * sp }, r: 1.7, density: 5,
            mesh: mesh(new THREE.IcosahedronGeometry(1.7, 1), lavaMat, false), dmgK: 8, radK: 0.05, rad0: 2.8, life: 6, bounce: 0.1,
            onLand: q => { sparks(q, 20, COL.fire, 6, 8); if (q.y < 1) decal(q.x, 0, q.z, 2.2); } });
        }
        for (let i = 0; i < 6; i++) fireFx.emit(base.x + rnd(2), 17, base.z + rnd(2), rnd(4), 10 + Math.random() * 12, rnd(4), COL.fire[i % 3], 0.8, 6);
        dustFx.emit(base.x, 20, base.z, rnd(2), 6, rnd(2), COL.dust[1], 3, -1);
      } else acc = 0;
      if (acc2 > 0.1) { acc2 = 0; if (t > 1) damageAt(base, 13, 34, { power: 4, bias: { x: 0, y: 6, z: 0 }, cyl: 14 }); }
      return t < 9.5;
    },
    dispose() { snd.stop(); rem(cone); mlight.intensity = 0; },
  });
  toastFn('화산 폭발!');
}

/* ---- 중력 반전 ---- */
function gravity(p) {
  const c = new THREE.Vector3(p.x, 0, p.z), R = 20;
  const col = mesh(new THREE.CylinderGeometry(R, R, 60, 40, 1, true), basic({ color: 0xb388ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), false);
  col.position.set(c.x, 30, c.z); add(col);
  const snd = loop('hole');
  let t = 0, acc = 0, slammed = false;
  FX.push({
    update(dt) {
      t += dt; acc += dt; snd.set(0.4);
      if (t < 3) {
        if (acc > 0.2) { acc = 0; damageAt(c, R * 0.7, 55, { cyl: 60, power: 0, bias: { x: 0, y: 7, z: 0 } }); }
        forEachDyn(b => { if (Math.hypot(b.x - c.x, b.z - c.z) < R && b.y < 45) { const v = b.body.linvel(); push(b, -v.x * 0.5, 9.81 + 7 - Math.max(0, v.y - 6) * 2, -v.z * 0.5, dt); b.body.applyTorqueImpulse({ x: rnd(1) * b.body.mass() * dt, y: 0, z: rnd(1) * b.body.mass() * dt }, true); } });
        for (let i = 0; i < 4; i++) fireFx.emit(c.x + rnd(R), Math.random() * 5, c.z + rnd(R), 0, 10, 0, COL.violet[i % 3], 1, -2);
      } else if (!slammed) {
        slammed = true;
        forEachDyn(b => { if (Math.hypot(b.x - c.x, b.z - c.z) < R + 2) b.body.setLinvel({ x: rnd(3), y: -45, z: rnd(3) }, true); });
        crash(2); shake.v += 0.8;
      }
      col.material.opacity = t < 3 ? 0.12 + 0.05 * Math.sin(t * 10) : Math.max(0, 0.12 - (t - 3) * 0.2);
      return t < 4;
    },
    dispose() { snd.stop(); rem(col); },
  });
}

/* ---- 흰개미 군단 ---- */
const ANT = [C(0x7a4a24), C(0xc9a26b), C(0x3b2412)];
function termites(p) {
  const W = S.W;
  let start = null, bd = 1e9;
  for (const b of queryBlocks(p, 14)) { if (b.state !== 0) continue; const d = Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z); if (d < bd) { bd = d; start = b; } }
  if (!start) { toastFn('개미가 먹을 게 없어'); return; }
  let front = [start], t = 0, acc = 0, eaten = 0;
  const seen = new Set([start.i]);
  toastFn('흰개미 출동!');
  FX.push({
    update(dt) {
      t += dt; acc += dt;
      if (acc > 0.12) {
        acc = 0;
        const next = [];
        for (const b of front) {
          if (b.state === 0) { if (hurt(b, 45, rnd(0.5), -0.5, rnd(0.5))) eaten++; for (let i = 0; i < 2; i++) bitFx.emit(b.x + rnd(b.hx), b.y + rnd(b.hy), b.z + rnd(b.hx), rnd(1), 0.5, rnd(1), ANT[i % 3], 0.8, 2); }
          if (b.state === 0) next.push(b);
          for (const j of b.nb) { const o = W.blocks[j]; if (o.state === 0 && !seen.has(j) && Math.random() < 0.55) { seen.add(j); next.push(o); } }
        }
        front = next.sort(() => Math.random() - 0.5).slice(0, 60);
        if (Math.random() < 0.3) noise(0.15, 2500, 'bandpass', 0.05);
      }
      if (t >= 16 || !front.length) { if (eaten > 30) toastFn(`개미가 ${eaten}칸 먹었어`); return false; }
      return true;
    },
    dispose() {},
  });
}

/* ---- 쓰나미 ---- */
const waveMat = std(0x2f86c9, { roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
function tsunami(p) {
  const [cx, cz] = camFlat(p), dx = -cx, dz = -cz, rx = -dz, rz = dx;
  const start = new THREE.Vector3(p.x - dx * 140, 0, p.z - dz * 140), H = 13, Wd = 280;
  const geo = new THREE.PlaneGeometry(Wd, H, 60, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) + H / 2; pos.setZ(i, -Math.pow(y / H, 2) * 6); pos.setY(i, y); }
  geo.computeVertexNormals();
  const m = new THREE.Group(); const w = mesh(geo, waveMat, false); m.add(w);
  const foam = mesh(new THREE.BoxGeometry(Wd, 1.2, 2.5), std(0xf4fbff, { roughness: 0.6 }), false); foam.position.set(0, H, -6); m.add(foam);
  m.rotation.y = Math.atan2(dx, dz); add(m);
  const snd = loop('wind');
  let t = 0, acc = 0; const dur = 280 / 24;
  const blocks = S.W.blocks;
  FX.push({
    update(dt) {
      t += dt; acc += dt; snd.set(0.8);
      const s = 280 * Math.min(1, t / dur), fx = start.x + dx * s, fz = start.z + dz * s;
      m.position.set(fx, 0, fz);
      if (acc > 0.1) {
        acc = 0;
        for (const b of blocks) {
          if (b.state !== 0 || b.y > H - 2) continue;
          const along = (b.x - fx) * dx + (b.z - fz) * dz;
          if (along < -6 || along > 3 || Math.abs((b.x - fx) * rx + (b.z - fz) * rz) > Wd / 2) continue;
          hurt(b, 28, dx * 14, 3, dz * 14);
        }
        forEachDyn(b => { const along = (b.x - fx) * dx + (b.z - fz) * dz; if (along > -8 && along < 4 && b.y < H) push(b, dx * 30, 6, dz * 30, 0.1); });
        knockTrees(V.set(fx, 0, fz), 20, { x: dx * 10, z: dz * 10 });
        for (let i = 0; i < 20; i++) { const o = rnd(Wd / 2); bitFx.emit(fx + rx * o, H * Math.random(), fz + rz * o, dx * 6 + rnd(2), 4, dz * 6 + rnd(2), COL.glass, 1, 6); }
      }
      return t < dur;
    },
    dispose() { snd.stop(); rem(m); },
  });
  toastFn('쓰나미!');
}

/* ---- 비밀: 제육볶음의 독가스 살포 ---- */
const panMat = std(0x232323, { metalness: 0.6, roughness: 0.4 }), porkMat = std(0xb8401f, { roughness: 0.6, flatShading: true }), gasMat = basic({ color: 0x7dff4a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
const GAS = [C(0x8dff5a), C(0x5fd13b), C(0xc8ff7a), C(0x3f9e2a)];
function gas(p) {
  const c = new THREE.Vector3(p.x, 0, p.z);
  const pan = new THREE.Group();
  const dish = mesh(new THREE.CylinderGeometry(9, 7, 2.4, 32), panMat); dish.position.y = 1.2;
  const handle = mesh(new THREE.CylinderGeometry(0.8, 0.8, 12, 10), panMat); handle.rotation.z = Math.PI / 2; handle.position.set(14, 2, 0);
  pan.add(dish, handle);
  for (let i = 0; i < 26; i++) { const pk = mesh(new THREE.BoxGeometry(2.2, 0.6, 1.4), porkMat); pk.position.set(rnd(6), 2.6 + Math.random() * 0.6, rnd(6)); pk.rotation.set(rnd(0.5), Math.random() * 3, rnd(0.5)); pan.add(pk); }
  pan.position.copy(c); add(pan);
  const cloud = mesh(new THREE.SphereGeometry(1, 32, 16), gasMat, false); cloud.position.copy(c); add(cloud);
  const snd = loop('wind'), snd2 = loop('rumble');
  let t = 0, acc = 0;
  toastFn('제육볶음의 독가스 살포!!', true);
  tone(120, 40, 2.5, 0.5, 'sawtooth');
  const blocks = S.W.blocks;
  FX.push({
    update(dt) {
      t += dt; acc += dt;
      const R = Math.min(160, 8 + t * 16);
      cloud.scale.set(R, R * 0.35, R); cloud.material.opacity = 0.18 + 0.06 * Math.sin(t * 3);
      snd.set(0.6); snd2.set(0.5); shake.v = Math.max(shake.v, 0.2);
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * 6.28, r = Math.random() * R;
        dustFx.emit(c.x + Math.cos(a) * r, Math.random() * Math.min(40, R * 0.35), c.z + Math.sin(a) * r, rnd(3), 1 + Math.random() * 2, rnd(3), GAS[i % 4], 2.5, -0.3);
      }
      if (acc > 0.1) {
        acc = 0;
        for (const b of blocks) {
          if (b.state !== 0 && b.state !== 3) continue;
          if (Math.hypot(b.x - c.x, b.z - c.z) > R) continue;
          if (b.state === 0 && !b.gassed) { b.gassed = true; b.tint = new THREE.Color(0x8fcf6a); }
          hurt(b, 70, rnd(3), 2 + Math.random() * 3, rnd(3), Math.random() < 0.5);
        }
        knockTrees(c, R, { x: 0, z: 0 });
      }
      return t < 16;
    },
    dispose() { snd.stop(); snd2.stop(); rem(pan, cloud); },
  });
}

/* ---------- 목록 (가격은 weapons.js와 같이 힘에 맞춰 정함) ---------- */
export const MORE = [
  { id: 'soccer', price: 300, name: '축구공 슛', hint: '클릭한 곳으로 거대 축구공을 차', click: soccer, icon: ic('<circle cx="20" cy="20" r="16" fill="#fff" stroke="#1a1a1a" stroke-width="2"/><path d="M20 11l7 5-3 8h-8l-3-8z" fill="#1a1a1a"/>') },
  { id: 'melon', price: 800, name: '수박 낙하', hint: '클릭한 곳에 거대 수박이 떨어져', click: melon, icon: ic('<path d="M4 16a16 16 0 0 0 32 0z" fill="#2f7d32"/><path d="M7 16a13 13 0 0 0 26 0z" fill="#e8323c"/><circle cx="15" cy="21" r="1.4"/><circle cx="21" cy="24" r="1.4"/><circle cx="26" cy="20" r="1.4"/>') },
  { id: 'bolt', price: 1000, name: '번개', hint: '클릭한 곳에 번개가 떨어지고 옆으로 튀어', click: lightning, icon: ic('<path d="M23 2L9 22h9l-4 16 17-22h-9z" fill="#ffe14d" stroke="#1a1a1a" stroke-width="2" stroke-linejoin="round"/>') },
  { id: 'planes', price: 1300, name: '종이비행기', hint: '종이비행기 24대가 클릭한 곳으로 돌진해', click: planes, icon: ic('<path d="M3 20L37 6 26 34l-6-10z" fill="#fafafa" stroke="#1a1a1a" stroke-width="2" stroke-linejoin="round"/><path d="M20 24L37 6" stroke="#1a1a1a" stroke-width="1.6"/>') },
  { id: 'fist', price: 1600, name: '로켓 주먹', hint: '클릭한 곳을 뚫고 지나가는 로켓 주먹', click: rocketFist, icon: ic('<circle cx="24" cy="20" r="11" fill="#d62828" stroke="#1a1a1a" stroke-width="2"/><rect x="6" y="15" width="9" height="10" rx="2" fill="#f1f1f1" stroke="#1a1a1a" stroke-width="2"/><path d="M1 17h4M1 23h4" stroke="#ff8a1f" stroke-width="2.4"/>') },
  { id: 'spring', price: 2000, name: '점프 스프링', hint: '클릭한 곳부터 세 번 쿵쿵 뛰어', click: spring, icon: ic('<path d="M10 32h20M12 28c8-3 16 0 16-3s-16-1-16-4 16-1 16-4-16-1-16-4 16 0 16-3" fill="none" stroke="#9aa0a8" stroke-width="3"/><rect x="12" y="4" width="16" height="4" rx="1" fill="#ff6f00"/>') },
  { id: 'sun', price: 2400, name: '돋보기 햇빛', hint: '누르고 있으면 햇빛을 모아 태워 (레이저보다 약하지만 싸)', hold: sun, update: sun.update, deselect: sun.up, icon: ic('<circle cx="16" cy="16" r="10" fill="#cfe9ff" stroke="#1a1a1a" stroke-width="2.4"/><path d="M23 23l12 12" stroke="#7a4a24" stroke-width="5" stroke-linecap="round"/><circle cx="16" cy="16" r="3" fill="#ffc24a"/>') },
  { id: 'claw', price: 2800, name: '인형뽑기 집게', hint: '누르면 집게가 내려가 건물을 뜯어 올려 · 떼면 떨어뜨려', hold: clawW, update: clawW.update, deselect: clawW.deselect, realtime: true, icon: ic('<path d="M20 2v12" stroke="#222" stroke-width="2"/><circle cx="20" cy="16" r="4" fill="#c0c7d0" stroke="#1a1a1a" stroke-width="2"/><path d="M17 19l-7 9 4 6M23 19l7 9-4 6M20 20v12" fill="none" stroke="#9aa0a8" stroke-width="3"/>') },
  { id: 'magnet', price: 3000, name: '초강력 자석', hint: '누르고 있으면 파편을 끌어모으고, 떼면 사방으로 날려', hold: magnetW, update: magnetW.update, deselect: magnetW.deselect, icon: ic('<path d="M8 6v14a12 12 0 0 0 24 0V6h-7v14a5 5 0 0 1-10 0V6z" fill="#d32f2f" stroke="#1a1a1a" stroke-width="2"/><rect x="8" y="4" width="7" height="6" fill="#dadde2"/><rect x="25" y="4" width="7" height="6" fill="#dadde2"/>') },
  { id: 'ice', price: 3400, name: '얼음 광선', hint: '누르고 있으면 건물이 얼어서 살짝만 쳐도 산산조각 나', hold: ice, update: ice.update, deselect: ice.up, icon: ic('<path d="M20 3v34M5 11l30 18M35 11L5 29" stroke="#7fd3ff" stroke-width="3.4" stroke-linecap="round"/><circle cx="20" cy="20" r="4" fill="#e8f7ff"/>') },
  { id: 'drill', price: 4000, name: '거대 드릴', hint: '누르고 있으면 드릴로 뚫고 내려가', hold: drill, update: drill.update, deselect: drill.up, icon: ic('<path d="M12 4h16v8H12z" fill="#f2c200" stroke="#1a1a1a" stroke-width="2"/><path d="M11 12h18l-9 25z" fill="#8d939b" stroke="#1a1a1a" stroke-width="2" stroke-linejoin="round"/><path d="M14 18h12M16 24h8" stroke="#1a1a1a" stroke-width="1.6"/>') },
  { id: 'saw', price: 4800, name: '톱날 바퀴', hint: '클릭한 쪽으로 거대 톱날이 굴러가며 잘라', click: saw, icon: ic('<circle cx="20" cy="20" r="12" fill="#c9ced6" stroke="#1a1a1a" stroke-width="2"/><path d="M20 3l3 5h-6zM37 20l-5 3v-6zM20 37l-3-5h6zM3 20l5-3v6z" fill="#9aa0a8"/><circle cx="20" cy="20" r="3"/>') },
  { id: 'tail', price: 5500, name: '공룡 꼬리', hint: '클릭한 곳을 공룡 꼬리가 옆으로 쓸어버려', click: tail, icon: ic('<path d="M4 30c10 0 18-4 24-14 3-5 6-8 9-9-1 6-4 13-10 18-6 5-14 7-23 5z" fill="#5a8f3c" stroke="#1a1a1a" stroke-width="2"/>') },
  { id: 'roller', price: 8000, name: '거대 롤러', hint: '클릭한 쪽으로 롤러가 지나가며 납작하게 눌러', click: roller, icon: ic('<rect x="16" y="8" width="18" height="12" rx="2" fill="#f2b705" stroke="#1a1a1a" stroke-width="2"/><circle cx="12" cy="26" r="9" fill="#55595f" stroke="#1a1a1a" stroke-width="2"/><circle cx="30" cy="28" r="5" fill="#2b2b2b"/>') },
  { id: 'hail', price: 9000, name: '우박 폭풍', hint: '클릭한 곳에 5초 동안 얼음덩이가 쏟아져', click: hail, icon: ic('<path d="M9 18a8 8 0 0 1 8-9 9 9 0 0 1 17 3 6 6 0 0 1-1 12H11a6 6 0 0 1-2-6z" fill="#6b7280" stroke="#1a1a1a" stroke-width="2"/><circle cx="13" cy="31" r="2.6" fill="#cfefff"/><circle cx="21" cy="35" r="2.6" fill="#cfefff"/><circle cx="29" cy="31" r="2.6" fill="#cfefff"/>') },
  { id: 'dozer', price: 10000, name: '불도저', hint: '클릭한 쪽으로 불도저가 밀고 지나가 (1층을 밀면 와르르)', click: dozer, icon: ic('<rect x="10" y="12" width="16" height="12" fill="#f2b705" stroke="#1a1a1a" stroke-width="2"/><rect x="14" y="6" width="9" height="7" fill="#9fd3ff" stroke="#1a1a1a" stroke-width="2"/><path d="M28 10h6v18h-6" fill="#55595f" stroke="#1a1a1a" stroke-width="2"/><rect x="6" y="26" width="24" height="7" rx="3.5" fill="#2b2b2b"/>') },
  { id: 'volcano', price: 15000, name: '화산', hint: '클릭한 곳에서 화산이 솟아 용암덩이를 뿜어', click: volcano, icon: ic('<path d="M4 36l11-18h10l11 18z" fill="#3b2f2a" stroke="#1a1a1a" stroke-width="2"/><path d="M15 18l2-6 3 4 3-5 2 7z" fill="#ff5a00"/><circle cx="12" cy="7" r="2.5" fill="#ff8a1f"/><circle cx="27" cy="5" r="2" fill="#ff8a1f"/>') },
  { id: 'gravity', price: 17000, name: '중력 반전', hint: '클릭한 곳이 3초 동안 둥둥 뜨다가 쾅 내리꽂혀', click: gravity, icon: ic('<path d="M20 36V6M12 14l8-9 8 9" fill="none" stroke="#b388ff" stroke-width="3.4" stroke-linecap="round"/><rect x="8" y="26" width="8" height="8" fill="#e2d4ff" transform="rotate(-15 12 30)"/><rect x="25" y="20" width="7" height="7" fill="#e2d4ff" transform="rotate(20 28 23)"/>') },
  { id: 'termite', price: 19000, name: '흰개미 군단', hint: '클릭한 곳부터 흰개미가 16초 동안 건물을 갉아먹으며 퍼져', click: termites, icon: ic('<ellipse cx="20" cy="22" rx="6" ry="9" fill="#c9a26b" stroke="#1a1a1a" stroke-width="2"/><circle cx="20" cy="10" r="4" fill="#7a4a24"/><path d="M14 18l-8-4M14 23H5M14 28l-8 4M26 18l8-4M26 23h9M26 28l8 4" stroke="#1a1a1a" stroke-width="2"/>') },
  { id: 'tsunami', price: 24000, name: '쓰나미', hint: '카메라 쪽에서 거대한 파도가 학교를 휩쓸고 지나가', click: tsunami, icon: ic('<path d="M2 30c6-14 14-22 26-22 6 0 9 4 9 8-4-3-10-2-12 3 6-1 9 3 9 6-8-4-14 1-14 5z" fill="#2f86c9" stroke="#1a1a1a" stroke-width="2"/><path d="M2 34h36" stroke="#2f86c9" stroke-width="3"/>') },
  { id: 'gas', price: 0, secret: true, name: '제육볶음 독가스', hint: '비밀 무기: 제육볶음에서 독가스가 퍼져 학교가 통째로 녹아내려', click: gas, icon: ic('<ellipse cx="20" cy="27" rx="15" ry="6" fill="#232323"/><path d="M8 25h24" stroke="#b8401f" stroke-width="4"/><path d="M12 18c-3-4 2-6 0-10M20 18c-3-4 2-6 0-11M28 18c-3-4 2-6 0-10" fill="none" stroke="#7dff4a" stroke-width="3" stroke-linecap="round"/>') },
];
