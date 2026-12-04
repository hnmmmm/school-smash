// 무기 10종
import * as THREE from 'three';
import RAPIER from 'rapier';
import { S, rnd, clamp } from './state.js?v=20261205015818';
import { scene, camera } from './engine.js?v=20261205015818';
import { T } from './textures.js?v=20261205015818';
import { damageAt, queryBlocks, hurt, removeDyn, castPick, groundPoint, wakeNear } from './school.js?v=20261205015818';
import { knockTrees } from './city.js?v=20261205015818';
import { dust, sparks, COL, shake, crash, tone, noise, loop, decal, fireFx, dustFx, glassSfx } from './fx.js?v=20261205015818';

import { FX, WARM, g, camFlat, std, toastFn, setToast, forEachDyn, push, mlight, flash, llight } from './wcore.js?v=20261205015818';
import { MORE } from './weapons2.js?v=20261205015818';
import { E } from './economy.js?v=20261205015818';
export { setToast };
const V = new THREE.Vector3(), V2 = new THREE.Vector3();

/* 1. 쇠구슬 ------------------------------------------------------------- */
const ROPE = 16, BALL_R = 2.4;
let ball = null;
const steel = std(0x34373c, { metalness: 0.85, roughness: 0.3 });
function makeBall() {
  removeBall();
  const W = S.W;
  S.ballY = clamp(S.ballY ?? W.topH * 0.55, 3, W.topH + 4);
  const px = S.mouseG ? S.mouseG.x : 0, pz = S.mouseG ? S.mouseG.z : 0, py = S.ballY + ROPE;
  const pivot = W.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(px, py, pz));
  const body = W.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(px, py - ROPE, pz)
    .setLinearDamping(0.1).setAngularDamping(0.6).setCcdEnabled(true).setCanSleep(false));
  const col = W.world.createCollider(RAPIER.ColliderDesc.ball(BALL_R).setDensity(8).setFriction(0.4)
    .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(5), body);
  W.world.createImpulseJoint(RAPIER.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: ROPE, z: 0 }), pivot, body, true);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), steel); mesh.castShadow = true;
  const crane = new THREE.Group();
  const hook = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.8), std(0xf2c200, { roughness: 0.5 }));
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 40), std(0xf2c200, { roughness: 0.5 })); arm.position.set(0, 1.2, -18);
  crane.add(hook, arm); crane.traverse(o => o.castShadow = true);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1, 6), std(0x222222, { metalness: 0.8 }));
  const mark = new THREE.Mesh(new THREE.RingGeometry(1.4, 2, 40), new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.7, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2;
  g().add(mesh, crane, chain, mark);
  ball = { pivot, body, mesh, crane, chain, mark, px, pz, last: 0 };
  S.smashers.set(col.handle, { onHit: t => {
    const v = body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
    if (sp < 2.5 || S.clock - ball.last < 0.06) return 0;
    ball.last = S.clock;
    const k = damageAt(t, 2.4 + sp * 0.08, sp * 10, { power: 3, bias: { x: v.x * 0.9, y: v.y * 0.5 + 1, z: v.z * 0.9 } });
    dust(t, 8 + k * 3, 2, 4); crash(Math.min(1.5, 0.3 + k / 8)); shake.v += Math.min(0.4, 0.05 + k * 0.03);
    return k;
  } });
}
function removeBall() {
  if (!ball) return;
  try { S.W.world.removeRigidBody(ball.body); S.W.world.removeRigidBody(ball.pivot); } catch (e) {}
  g().remove(ball.mesh, ball.crane, ball.chain, ball.mark);
  ball = null;
}
function updateBall(dt) {
  if (!ball) return;
  if (S.mouseG) {
    const dx = S.mouseG.x - ball.px, dz = S.mouseG.z - ball.pz, d = Math.hypot(dx, dz), mx = 30 * dt;
    if (d > mx) { ball.px += dx / d * mx; ball.pz += dz / d * mx; } else { ball.px = S.mouseG.x; ball.pz = S.mouseG.z; }
  }
  if (S.keys.has('KeyQ')) S.ballY += 8 * dt;
  if (S.keys.has('KeyE')) S.ballY -= 8 * dt;
  S.ballY = clamp(S.ballY, 3, S.W.topH + 4);
  const py = S.ballY + ROPE;
  ball.pivot.setNextKinematicTranslation({ x: ball.px, y: py, z: ball.pz });
  const t = ball.body.translation();
  ball.mesh.position.set(t.x, t.y, t.z);
  ball.crane.position.set(ball.px, py + 0.7, ball.pz);
  const [cx, cz] = camFlat(ball.crane.position); ball.crane.rotation.y = Math.atan2(cx, cz);
  V.set(ball.px, py, ball.pz); V2.set(t.x, t.y + BALL_R * 0.9, t.z);
  ball.chain.position.copy(V).add(V2).multiplyScalar(0.5);
  ball.chain.scale.y = V.distanceTo(V2);
  ball.chain.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V.sub(V2).normalize());
  ball.mark.position.set(ball.px, 0.15, ball.pz);
}

/* 2. 거대 뿅망치 --------------------------------------------------------- */
const HL = 11;
const hm = { red: std(0xe53935, { roughness: 0.45 }), yel: std(0xffd400, { roughness: 0.45 }) };
function swingHammer(hit) {
  const grp = new THREE.Group(); grp.rotation.order = 'YXZ';
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, HL, 14), hm.yel); handle.rotation.x = Math.PI / 2; handle.position.z = -HL / 2;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 5.6, 28), hm.red); head.position.z = -HL;
  const c1 = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.55, 0.8, 28), hm.yel); c1.position.set(0, 3.1, -HL);
  const c2 = c1.clone(); c2.position.y = -3.1;
  for (const m of [handle, head, c1, c2]) { m.castShadow = true; grp.add(m); }
  const [dx, dz] = camFlat(hit);
  grp.position.set(hit.x + dx * HL, hit.y + 3.5, hit.z + dz * HL);
  grp.rotation.y = Math.atan2(dx, dz); grp.rotation.x = 0.4;
  g().add(grp);
  let t = 0, done = false;
  FX.push({
    update(dt) {
      t += dt;
      if (t < 0.22) grp.rotation.x = 0.4 + 1.5 * Math.sin(t / 0.22 * Math.PI / 2);
      else if (t < 0.34) { const k = (t - 0.22) / 0.12; grp.rotation.x = 1.9 * (1 - k * k); }
      else {
        if (!done) {
          done = true; grp.rotation.x = 0;
          const n = damageAt(hit, 6, 120, { power: 7, bias: { x: 0, y: -10, z: 0 } });
          dust(hit, 50 + n * 2, 3, 6); shake.v += 0.5;
          tone(700, 1500, 0.12, 0.25, 'square'); crash(0.8);
        }
        const k = t - 0.34;
        head.scale.y = 1 - 0.25 * Math.exp(-k * 10) * Math.cos(k * 40);
        if (t > 0.6) { grp.rotation.x = (t - 0.6) * 3; grp.position.y += dt * 20; }
      }
      return t < 0.95;
    },
    dispose() { g().remove(grp); },
  });
}

/* 3. 운석 --------------------------------------------------------------- */
const rockMat = std(0x4a3c33, { emissive: 0x7a2a00, roughness: 1, flatShading: true });
const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
function dropMeteor(hit) {
  const dir = new THREE.Vector3(0.35, -1, 0.25).normalize(), start = hit.clone().addScaledVector(dir, -180);
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(new THREE.IcosahedronGeometry(3.6, 1), rockMat), new THREE.Mesh(new THREE.SphereGeometry(5.4, 20, 14), glowMat));
  const ring = new THREE.Mesh(new THREE.RingGeometry(9, 10.5, 56), new THREE.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: 0.8, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(hit.x, hit.y + 0.25, hit.z);
  g().add(grp, ring);
  tone(300, 80, 1.6, 0.06, 'sawtooth');
  let t = 0;
  FX.push({
    update(dt) {
      t += dt; const k = Math.min(1, t / 1.6), e = k * k;
      grp.position.lerpVectors(start, hit, e); grp.rotation.x += dt * 4; grp.rotation.y += dt * 3;
      mlight.position.copy(grp.position); mlight.intensity = 500 * k;
      ring.scale.setScalar(1.3 - k * 0.5); ring.material.opacity = 0.4 + 0.4 * Math.sin(t * 20);
      const p = grp.position;
      for (let j = 0; j < 7; j++) fireFx.emit(p.x + rnd(2), p.y + rnd(2), p.z + rnd(2), rnd(2), rnd(2), rnd(2), COL.fire[j % 3], 0.4 + Math.random() * 0.4, 0);
      dustFx.emit(p.x, p.y, p.z, rnd(1), 1, rnd(1), COL.dust[1], 2.5, -0.2);
      if (k < 1) return true;
      const n = damageAt(hit, 13, 260, { power: 22, bias: { x: dir.x * 14, y: 8, z: dir.z * 14 } });
      dust(hit, 300, 8, 15); sparks(V.copy(hit).setY(hit.y + 1), 180, COL.fire, 25, 12);
      shake.v += 1.4; crash(2.5);
      if (hit.y < 1.5) decal(hit.x, 0, hit.z, 9);
      flash.position.copy(hit).y += 6; flash.intensity = 8000; mlight.intensity = 0;
      if (n > 40) toastFn('쾅!!');
      return false;
    },
    dispose() { g().remove(grp, ring); },
  });
}

/* 4. 볼링공 ------------------------------------------------------------- */
const bowlMats = [0x1d4ed8, 0xc0262d, 0x111111, 0x0f766e].map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 }));
let bowlI = 0;
function rollBall(hit) {
  const W = S.W, R = 3.8;
  const [dx, dz] = camFlat(hit);
  const sx = hit.x + dx * 55, sz = hit.z + dz * 55;
  const body = W.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(sx, R + 0.1, sz).setLinvel(-dx * 34, 0, -dz * 34)
    .setAngvel({ x: -dz * 34 / R, y: 0, z: dx * 34 / R }).setCcdEnabled(true).setCanSleep(false));
  const col = W.world.createCollider(RAPIER.ColliderDesc.ball(R).setDensity(4).setFriction(0.5).setRestitution(0.2)
    .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(5), body);
  const mesh = new THREE.Group();
  const sph = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 24), bowlMats[bowlI++ % 4]); sph.castShadow = true; mesh.add(sph);
  for (const [a, b] of [[0.25, 0.2], [0.42, 0.2], [0.33, 0.42]]) {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    const n = new THREE.Vector3().setFromSphericalCoords(1, a * Math.PI, b * Math.PI);
    hole.position.copy(n).multiplyScalar(R + 0.01); hole.lookAt(n.multiplyScalar(R * 2)); mesh.add(hole);
  }
  g().add(mesh);
  let last = 0, t = 0;
  S.smashers.set(col.handle, { onHit: tb => {
    const v = body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
    if (sp < 3 || S.clock - last < 0.05) return 0;
    last = S.clock;
    const k = damageAt(tb, 3.4 + sp * 0.06, sp * 9.5, { power: 4, bias: { x: v.x * 0.8, y: 2, z: v.z * 0.8 } });
    dust(tb, 6 + k * 3, 2, 4); crash(Math.min(1.5, 0.3 + k / 8)); shake.v += Math.min(0.3, k * 0.03);
    return k;
  } });
  tone(80, 60, 1.2, 0.15, 'triangle');
  FX.push({
    update(dt) {
      t += dt;
      const p = body.translation(), r = body.rotation();
      mesh.position.set(p.x, p.y, p.z); mesh.quaternion.set(r.x, r.y, r.z, r.w);
      knockTrees(p, R + 1);
      return t < 10 && p.y > -20;
    },
    dispose() { S.smashers.delete(col.handle); try { S.W.world.removeRigidBody(body); } catch (e) {} g().remove(mesh); },
  });
}

/* 5. 토네이도 ----------------------------------------------------------- */
function spawnTornado(hit) {
  const pos = new THREE.Vector3(hit.x, 0, hit.z), life = 13;
  const grp = new THREE.Group();
  const tex = T.swirl.clone(); tex.needsUpdate = true; tex.repeat.set(3, 1.5);
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(15, 2.8, 52, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x9c9384, map: tex, alphaMap: tex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  outer.position.y = 26;
  const tex2 = tex.clone(); tex2.needsUpdate = true;
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(9, 1.6, 50, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0x6f675a, map: tex2, alphaMap: tex2, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  inner.position.y = 25;
  grp.add(outer, inner); grp.position.copy(pos); g().add(grp);
  const snd = loop('wind');
  let t = 0, acc = 0;
  FX.push({
    update(dt) {
      t += dt; acc += dt;
      const fade = Math.min(1, t / 1, (life - t) / 1.5);
      if (S.mouseG && S.weapon === 'tornado') {
        const dx = S.mouseG.x - pos.x, dz = S.mouseG.z - pos.z, d = Math.hypot(dx, dz);
        if (d > 1) { pos.x += dx / d * Math.min(d, 8 * dt); pos.z += dz / d * Math.min(d, 8 * dt); }
      } else { pos.x += Math.sin(t * 0.7) * 4 * dt; pos.z += Math.cos(t * 0.5) * 4 * dt; }
      grp.position.set(pos.x + Math.sin(t * 3) * 0.8, 0, pos.z + Math.cos(t * 2.3) * 0.8);
      tex.offset.x += dt * 1.6; tex.offset.y -= dt * 0.4; tex2.offset.x += dt * 2.4;
      outer.material.opacity = 0.85 * fade; inner.material.opacity = 0.8 * fade;
      grp.scale.set(0.6 + 0.4 * fade, 1, 0.6 + 0.4 * fade);
      snd.set(0.5 * fade);
      forEachDyn(b => {
        const dx = b.x - pos.x, dz = b.z - pos.z, d = Math.hypot(dx, dz) || 1;
        if (d > 24 || b.y > 55) return;
        const k = (1 - d / 24) * fade;
        push(b, (-dz / d * 22 - dx / d * 7) * k, (16 + 11 * (b.y < 40 ? 1 : 0)) * k, (dx / d * 22 - dz / d * 7) * k, dt);
      });
      if (acc > 0.1) {
        acc = 0;
        damageAt(V.set(pos.x, 0, pos.z), 8.5, 16 * fade, { cyl: 48, power: 6, bias: { x: rnd(6), y: 9, z: rnd(6) } });
        knockTrees(pos, 12);
      }
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * 6.28, y = Math.random() * 46, r = 3 + y * 0.24;
        dustFx.emit(pos.x + Math.cos(a) * r, y, pos.z + Math.sin(a) * r, -Math.sin(a) * 16, 3, Math.cos(a) * 16, COL.dust[i % 3], 0.8, 0);
      }
      return t < life;
    },
    dispose() { snd.stop(); g().remove(grp); },
  });
}

/* 6. 지진 --------------------------------------------------------------- */
function startQuake() {
  const life = 7, snd = loop('rumble');
  let t = 0, acc = 0;
  toastFn('지진!');
  FX.push({
    update(dt) {
      t += dt; acc += dt;
      const mag = Math.pow(Math.max(0, Math.sin(Math.PI * t / life)), 0.6);
      shake.v = Math.max(shake.v, 0.7 * mag);
      snd.set(0.9 * mag);
      if (acc > 0.08) {
        acc = 0;
        const W = S.W, n = Math.floor(mag * 55);
        for (let i = 0; i < n; i++) {
          const b = W.blocks[Math.floor(Math.random() * W.blocks.length)];
          if (b.state !== 0 || Math.random() > 1.15 - b.y / (W.topH + 1)) continue;
          if (hurt(b, 60 * mag, rnd(3), 1, rnd(3)) && Math.random() < 0.3) dust(b, 8, 2, 2);
        }
        forEachDyn(b => { if (Math.random() < 0.3) push(b, rnd(30), Math.random() * 20, rnd(30), 0.08 * mag); });
        if (Math.random() < 0.3) { const b = W.blocks[Math.floor(Math.random() * W.blocks.length)]; dust(b, 10, 4, 3); }
        if (Math.random() < mag * 0.5) glassSfx();
      }
      return t < life;
    },
    dispose() { snd.stop(); },
  });
}

/* 7. 블랙홀 ------------------------------------------------------------- */
function spawnHole(hit) {
  const c = new THREE.Vector3(hit.x, Math.max(hit.y, 0) + 11, hit.z), life = 8;
  const grp = new THREE.Group(); grp.position.copy(c);
  const core = new THREE.Mesh(new THREE.SphereGeometry(2.6, 32, 20), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  const disk = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ map: T.disk, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  disk.rotation.x = -Math.PI / 2 + 0.35;
  const disk2 = disk.clone(); disk2.material = disk.material.clone(); disk2.material.opacity = 0.5; disk2.rotation.x = -Math.PI / 2 - 0.5; disk2.scale.setScalar(0.8);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0xff9a50, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.setScalar(22);
  grp.add(halo, disk, disk2, core); g().add(grp);
  const snd = loop('hole');
  let t = 0, acc = 0, eaten = 0;
  FX.push({
    update(dt) {
      t += dt; acc += dt;
      const grow = Math.min(1, t / 1.5), fade = Math.min(1, (life - t) / 0.6), s = (0.3 + 0.7 * grow) * fade;
      grp.scale.setScalar(Math.max(0.01, s));
      disk.rotation.z += dt * 2.5; disk2.rotation.z -= dt * 3.2;
      snd.set(0.5 * s);
      forEachDyn(b => {
        const dx = c.x - b.x, dy = c.y - b.y, dz = c.z - b.z, d = Math.hypot(dx, dy, dz) || 1;
        if (d > 70) return;
        if (d < 3.4 * s) { removeDyn(b); eaten++; sparks(b, 4, COL.violet, 3, 0); return; }
        const a = Math.min(90, 2600 / (d * d)) * s;
        push(b, (dx / d + dz / d * 0.35) * a, dy / d * a + 9.81 * Math.min(1, 30 / d) * s, (dz / d - dx / d * 0.35) * a, dt);
      });
      if (acc > 0.1) { acc = 0; damageAt(c, 16 * s, 60 * s, { power: -10, bias: { x: 0, y: 6, z: 0 } }); knockTrees(c, 20 * s, { x: 0, z: 0 }); }
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * 6.28, r = 10 + Math.random() * 16;
        fireFx.emit(c.x + Math.cos(a) * r, c.y + rnd(3), c.z + Math.sin(a) * r, -Math.cos(a) * r * 1.4 - Math.sin(a) * 8, 0, -Math.sin(a) * r * 1.4 + Math.cos(a) * 8, COL.violet[i % 3], 0.6, 0);
      }
      if (t >= life) { flash.position.copy(c); flash.intensity = 5000; crash(1.5); if (eaten > 20) toastFn(`${eaten}개 꿀꺽!`); return false; }
      return true;
    },
    dispose() { snd.stop(); g().remove(grp); },
  });
}

/* 8. 괴수 발 ------------------------------------------------------------ */
const scaleMat = std(0x4f8f3a, { roughness: 0.75, flatShading: true }), clawMat = std(0xf1ead8, { roughness: 0.4 });
function stomp(hit) {
  const foot = new THREE.Group();
  const sole = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), scaleMat); sole.scale.set(7.5, 3, 10); sole.position.y = 2.6;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 7, 110, 22), scaleMat); leg.position.set(0, 57, -2);
  foot.add(sole, leg);
  for (const x of [-4.2, 0, 4.2]) {
    const toe = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), scaleMat); toe.scale.set(2.4, 2.1, 3.4); toe.position.set(x, 2, 9);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3, 10), clawMat); claw.rotation.x = Math.PI / 2 + 0.5; claw.position.set(x, 1.3, 12.6);
    foot.add(toe, claw);
  }
  foot.traverse(o => o.castShadow = true);
  const [dx, dz] = camFlat(hit); foot.rotation.y = Math.atan2(-dx, -dz);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(11, 40), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(hit.x, hit.y + 0.3, hit.z);
  g().add(foot, shadow);
  tone(60, 40, 0.8, 0.2, 'sawtooth');
  let t = 0, done = false;
  FX.push({
    update(dt) {
      t += dt;
      let y;
      if (t < 0.7) { const k = t / 0.7; y = 120 * (1 - k * k * k); shadow.material.opacity = 0.5 * k; shadow.scale.setScalar(0.5 + 0.5 * k); }
      else if (t < 1.5) {
        y = 0;
        if (!done) {
          done = true;
          const n = damageAt(hit, 11, 230, { power: 9, bias: { x: 0, y: -22, z: 0 } });
          forEachDyn(b => { const ddx = b.x - hit.x, ddz = b.z - hit.z, d = Math.hypot(ddx, ddz) || 1; if (d < 25) push(b, ddx / d * 12, 8, ddz / d * 12, 1); });
          dust(hit, 260, 10, 13); shake.v += 1.3; crash(2.2); tone(50, 30, 0.6, 0.6);
          knockTrees(hit, 18);
          if (hit.y < 1.5) decal(hit.x, 0, hit.z, 10);
          if (n > 40) toastFn('쿵!!');
        }
      } else { y = (t - 1.5) * (t - 1.5) * 120; shadow.material.opacity = Math.max(0, 0.5 - (t - 1.5)); }
      foot.position.set(hit.x, hit.y + y, hit.z);
      return t < 2.6;
    },
    dispose() { g().remove(foot, shadow); },
  });
}

/* 9. UFO ---------------------------------------------------------------- */
let ufo = null;
function makeUfo() {
  removeUfo();
  const grp = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 16), std(0xc9ced6, { metalness: 0.9, roughness: 0.22 })); hull.scale.set(12, 2.4, 12);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4.8, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), std(0x9ff0ff, { roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.6 })); dome.position.y = 1.4;
  const lights = new THREE.Group();
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, l = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffe066 : 0x7dfcff, toneMapped: false })); l.position.set(Math.cos(a) * 10.5, -0.4, Math.sin(a) * 10.5); lights.add(l); }
  const under = new THREE.Mesh(new THREE.CircleGeometry(4, 32), new THREE.MeshBasicMaterial({ color: 0xb8ffb0, toneMapped: false })); under.rotation.x = Math.PI / 2; under.position.y = -2.2;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 9, 1, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0x9dff9a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  beam.visible = false;
  grp.add(hull, dome, lights, under); hull.castShadow = true;
  g().add(grp, beam);
  const p = S.mouseG ? S.mouseG.clone() : new THREE.Vector3();
  ufo = { grp, beam, lights, pos: new THREE.Vector3(p.x, 0, p.z), on: false, snd: null, acc: 0, vx: 0, vz: 0 };
}
function removeUfo() { if (!ufo) return; if (ufo.snd) ufo.snd.stop(); g().remove(ufo.grp, ufo.beam); ufo = null; }
function updateUfo(dt) {
  if (!ufo) return;
  const H = S.W.topH + 24;
  if (S.mouseG) {
    const dx = S.mouseG.x - ufo.pos.x, dz = S.mouseG.z - ufo.pos.z, d = Math.hypot(dx, dz), mx = 32 * dt;
    const mvx = d > mx ? dx / d * mx : dx, mvz = d > mx ? dz / d * mx : dz;
    ufo.pos.x += mvx; ufo.pos.z += mvz; ufo.vx = mvx / dt; ufo.vz = mvz / dt;
  }
  const y = H + Math.sin(S.clock * 2) * 0.8;
  ufo.grp.position.set(ufo.pos.x, y, ufo.pos.z);
  ufo.grp.rotation.set(clamp(ufo.vz * 0.01, -0.3, 0.3), 0, clamp(-ufo.vx * 0.01, -0.3, 0.3));
  ufo.lights.rotation.y += dt * 2;
  ufo.beam.visible = ufo.on;
  if (!ufo.on) { if (ufo.snd) { ufo.snd.stop(); ufo.snd = null; } return; }
  if (!ufo.snd) ufo.snd = loop('ufo');
  ufo.snd.set(0.25);
  ufo.beam.scale.y = y; ufo.beam.position.set(ufo.pos.x, y / 2, ufo.pos.z);
  ufo.acc += dt;
  if (ufo.acc > 0.1) { ufo.acc = 0; damageAt(ufo.pos, 8.5, 22, { cyl: y - 2, power: 0, bias: { x: 0, y: 6, z: 0 } }); knockTrees(ufo.pos, 8); }
  const top = y - 7;
  forEachDyn(b => {
    const dx = b.x - ufo.pos.x, dz = b.z - ufo.pos.z, d = Math.hypot(dx, dz);
    if (d > 10 || b.y > y) return;
    const v = b.body.linvel();
    const up = b.y < top ? 9.81 + 14 : 9.81 + (top - b.y) * 3 - v.y * 2;
    push(b, -dx * 2.5 - v.x * 1.5, up, -dz * 2.5 - v.z * 1.5, dt);
    b.body.applyTorqueImpulse({ x: 0, y: b.body.mass() * 0.5 * dt, z: 0 }, true);
  });
}

/* 10. 우주 레이저 ------------------------------------------------------- */
let laser = null;
function laserOn() {
  if (laser) return;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 4, 5), toneMapped: false }));
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x55ddff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  g().add(core, glow);
  laser = { core, glow, light: llight, snd: loop('laser'), acc: 0, dec: 0 };
}
function laserOff() { if (!laser) return; laser.snd.stop(); g().remove(laser.core, laser.glow); llight.intensity = 0; laser = null; }
function updateLaser(dt) {
  if (!laser) return;
  const p = castPick();
  laser.snd.set(0.12);
  if (!p) { laser.core.visible = laser.glow.visible = false; return; }
  laser.core.visible = laser.glow.visible = true;
  const src = V.set(p.x - 60, p.y + 600, p.z - 40);
  for (const m of [laser.core, laser.glow]) {
    m.position.copy(src).add(p).multiplyScalar(0.5);
    m.scale.set(1, src.distanceTo(p), 1);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V2.copy(src).sub(p).normalize());
  }
  laser.glow.scale.x = laser.glow.scale.z = 0.8 + Math.random() * 0.4;
  laser.light.position.copy(p).y += 1.5; laser.light.intensity = 300 + Math.random() * 200;
  laser.acc += dt; laser.dec += dt;
  if (laser.acc > 0.05) { damageAt(p, 3, 50, { power: 4, bias: { x: rnd(4), y: 6, z: rnd(4) }, vaporize: true }); laser.acc = 0; }
  sparks(p, 14, COL.cyan, 9, 12);
  if (Math.random() < 0.3) dustFx.emit(p.x, p.y, p.z, rnd(1), 2, rnd(1), COL.dust[0], 1.5, -0.5);
  if (laser.dec > 0.07 && p.y < 0.6) { decal(p.x, 0, p.z, 1.1 + Math.random() * 0.5); laser.dec = 0; }
}

/* ---------- 목록 ---------- */
const ic = s => `<svg viewBox="0 0 40 40" aria-hidden="true">${s}</svg>`;
// 가격 = 힘. 싼 무기는 조금씩, 비싼 무기는 한 번에 많이 부순다
const PRICE = { ball: 0, hammer: 0, bowling: 500, laser: 6000, foot: 6500, meteor: 7000, ufo: 11000, tornado: 13000, hole: 21000, quake: 28000 };
const BASE = [
  { id: 'ball', name: '쇠구슬', hint: '마우스를 움직여 크레인 쇠구슬을 휘둘러 · Q / E 높이', icon: ic('<path d="M20 2v16" stroke="currentColor" stroke-width="2.5"/><circle cx="20" cy="27" r="10" fill="currentColor"/><circle cx="16.5" cy="23.5" r="3" fill="#fff" opacity=".35"/>'),
    select: makeBall, deselect: removeBall, update: updateBall },
  { id: 'hammer', name: '뿅망치', hint: '부술 곳을 클릭하면 거대 뿅망치가 내려찍어', icon: ic('<rect x="6" y="6" width="28" height="13" rx="6" fill="#e53935" stroke="#1a1a1a" stroke-width="2"/><rect x="4" y="7" width="5" height="11" rx="2" fill="#ffd400" stroke="#1a1a1a" stroke-width="2"/><rect x="31" y="7" width="5" height="11" rx="2" fill="#ffd400" stroke="#1a1a1a" stroke-width="2"/><rect x="17.5" y="19" width="5" height="19" rx="2" fill="#ffd400" stroke="#1a1a1a" stroke-width="2"/>'),
    click: swingHammer },
  { id: 'meteor', name: '운석', hint: '클릭한 곳에 운석이 떨어져', icon: ic('<path d="M4 4l15 13M11 3l11 10M3 11l10 11" stroke="#ff7a1a" stroke-width="3" stroke-linecap="round"/><circle cx="26" cy="26" r="11" fill="#5a4a40" stroke="#ff7a1a" stroke-width="3"/>'),
    click: dropMeteor },
  { id: 'bowling', name: '볼링공', hint: '클릭한 곳으로 거대 볼링공이 굴러가', icon: ic('<circle cx="20" cy="20" r="16" fill="#1d4ed8" stroke="#0b1d55" stroke-width="2"/><circle cx="15" cy="13" r="2.4" fill="#0b0b0b"/><circle cx="22" cy="12" r="2.4" fill="#0b0b0b"/><circle cx="19" cy="19" r="2.6" fill="#0b0b0b"/>'),
    click: rollBall },
  { id: 'tornado', name: '토네이도', hint: '클릭해서 토네이도를 만들고, 마우스로 몰고 다녀', icon: ic('<path d="M5 6h30M8 13h24M12 20h17M15 27h10M18 34h5" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>'),
    click: spawnTornado },
  { id: 'quake', name: '지진', hint: '클릭하면 7초 동안 땅이 흔들려', icon: ic('<path d="M2 26l7-8 5 9 6-16 6 13 4-6 8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M4 34h32" stroke="currentColor" stroke-width="2.5"/>'),
    click: startQuake },
  { id: 'hole', name: '블랙홀', hint: '클릭한 곳에 블랙홀이 생겨 파편을 빨아들여', icon: ic('<ellipse cx="20" cy="20" rx="17" ry="7" fill="none" stroke="#ff9a50" stroke-width="3"/><circle cx="20" cy="20" r="7" fill="#000" stroke="#ffcf8a" stroke-width="1.5"/>'),
    click: spawnHole },
  { id: 'foot', name: '괴수 발', hint: '클릭한 곳을 거대 괴수가 밟아', icon: ic('<ellipse cx="20" cy="25" rx="11" ry="12" fill="#4f8f3a" stroke="#1a1a1a" stroke-width="2"/><circle cx="11" cy="9" r="4" fill="#4f8f3a" stroke="#1a1a1a" stroke-width="2"/><circle cx="20" cy="6" r="4" fill="#4f8f3a" stroke="#1a1a1a" stroke-width="2"/><circle cx="29" cy="9" r="4" fill="#4f8f3a" stroke="#1a1a1a" stroke-width="2"/>'),
    click: stomp },
  { id: 'ufo', name: 'UFO', hint: 'UFO가 마우스를 따라와 · 누르고 있으면 빔으로 끌어올리고, 떼면 떨어져', icon: ic('<path d="M13 16a7 7 0 0 1 14 0" fill="#9ff0ff" stroke="#1a1a1a" stroke-width="2"/><ellipse cx="20" cy="18" rx="17" ry="5" fill="#c9ced6" stroke="#1a1a1a" stroke-width="2"/><path d="M14 23l-5 14h22l-5-14" fill="#9dff9a" opacity=".6"/>'),
    select: makeUfo, deselect: removeUfo, update: updateUfo, hold: { down: () => { if (ufo) ufo.on = true; }, up: () => { if (ufo) ufo.on = false; } } },
  { id: 'laser', name: '우주 레이저', hint: '누르고 있는 동안 하늘에서 레이저가 쏟아져 · 끌어서 자르기', icon: ic('<path d="M28 2L14 38" stroke="#5fd8ff" stroke-width="6" stroke-linecap="round" opacity=".5"/><path d="M28 2L14 38" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="14" cy="36" r="4" fill="#9ff3ff"/>'),
    update: updateLaser, deselect: laserOff, hold: { down: laserOn, up: laserOff } },
];
BASE.forEach(w => { w.price = PRICE[w.id]; if (w.id === 'ball' || w.id === 'ufo') w.realtime = true; });
export const WEAPONS = [...BASE, ...MORE].sort((a, b) => (a.secret ? 1 : 0) - (b.secret ? 1 : 0) || a.price - b.price);
// 쿨타임(초). 누르고 있는 무기는 hold초까지 쓸 수 있고, 떼면 쿨타임
const CD = {
  hammer: 0.6, soccer: 1.5, bowling: 2.5, melon: 3, bolt: 3, planes: 5, fist: 4, spring: 5, saw: 7, tail: 7, meteor: 8, foot: 8,
  roller: 10, dozer: 12, hail: 14, gravity: 18, tornado: 20, volcano: 25, hole: 25, termite: 30, tsunami: 35, quake: 40, gas: 60,
  sun: [6, 3], claw: [6, 3], magnet: [8, 4], ice: [5, 5], drill: [6, 6], laser: [5, 6], ufo: [8, 5],
};
WEAPONS.forEach(w => { const c = CD[w.id]; if (Array.isArray(c)) { w.holdMax = c[0]; w.cd = c[1]; } else w.cd = c || 0; });
const byId = Object.fromEntries(WEAPONS.map(w => [w.id, w]));
const ready = {}, holding = {};
const now = () => performance.now() / 1000;
export function cdLeft(id) { const w = byId[id]; if (holding[id]) return { frac: Math.min(1, (now() - holding[id]) / w.holdMax), hold: true }; const l = (ready[id] || 0) - now(); return { frac: l > 0 ? l / (w.cd * E.cdMul) : 0, left: Math.max(0, l) }; }
const startCd = w => { ready[w.id] = now() + w.cd * E.cdMul; };
export function selectWeapon(id) {
  const prev = byId[S.weapon];
  if (prev && holding[prev.id]) weaponUp();
  if (prev && prev.deselect && S.W) prev.deselect();
  S.weapon = id;
  if (S.playing && E.owns(id) && byId[id].select) byId[id].select();
}
export function weaponDown() {
  const w = byId[S.weapon]; if (!w || !S.playing || !E.owns(w.id)) return;
  if ((ready[w.id] || 0) > now()) return 'cooldown';
  if (w.hold) { holding[w.id] = now(); return w.hold.down(); }
  if (w.click) { const p = castPick(); if (p) { w.click(p); startCd(w); } }
}
export function weaponUp() {
  const w = byId[S.weapon]; if (!w || !w.hold || !holding[w.id]) return;
  delete holding[w.id]; w.hold.up(); startCd(w);
}
export function updateWeapons(dt, real) {
  const w = byId[S.weapon];
  if (w && holding[w.id] && now() - holding[w.id] > w.holdMax) weaponUp();
  if (S.playing && w && w.update && E.owns(w.id)) w.update(w.realtime ? real : dt);
  for (let i = FX.length - 1; i >= 0; i--) if (!FX[i].update(dt)) { FX[i].dispose(); FX.splice(i, 1); }
  flash.intensity *= Math.exp(-real * 6);
}
S.hooks.beforeReset.push(() => {
  for (const f of FX) { try { f.dispose(); } catch (e) {} }
  FX.length = 0;
  removeBall(); removeUfo(); laserOff();
  for (const w of MORE) if (w.deselect) { try { w.deselect(); } catch (e) {} }
  mlight.intensity = 0; flash.intensity = 0; llight.intensity = 0;
});
S.hooks.afterBuild.push(() => { if (S.playing) selectWeapon(S.weapon); });

// 무기를 처음 쓸 때 멈칫하지 않도록 무기 재질을 미리 컴파일
let warmed = false;
export function prewarm(renderFn) {
  if (warmed) return; warmed = true;
  // 화면 밖이 아니라 카메라 바로 앞에 두고 실제 렌더 경로(후처리 포함)로 한 번 그려야 같은 셰이더가 만들어진다
  const grp = new THREE.Group();
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  grp.position.copy(camera.position).addScaledVector(fwd, 30);
  const box = new THREE.BoxGeometry();
  const mats = [glowMat, ...bowlMats,
    new THREE.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: 0.8, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xc9c0b0, map: T.swirl, alphaMap: T.swirl, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    new THREE.MeshBasicMaterial({ map: T.disk, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    new THREE.MeshBasicMaterial({ color: 0x000000 }), new THREE.MeshBasicMaterial({ color: 0x7dfcff, toneMapped: false }),
    new THREE.MeshBasicMaterial({ color: 0x55ddff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    ...WARM];
  mats.forEach((m, i) => { const me = new THREE.Mesh(box, m); me.position.set((i % 6 - 3) * 1.5, Math.floor(i / 6) * 1.5 - 1.5, 0); me.castShadow = true; grp.add(me); });
  grp.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), mats[mats.length - 1]); grp.add(cyl);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1, 2, 16), mats[5]); grp.add(ring);
  scene.add(grp); renderFn(); renderFn(); scene.remove(grp);
}
