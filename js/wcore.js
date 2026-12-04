// 무기들이 같이 쓰는 도구: 진행 중 효과 목록, 조명, 발사체(물리 공), 쓸고 지나가는 효과
import * as THREE from 'three';
import RAPIER from 'rapier';
import { S } from './state.js?v=20261205015818';
import { scene, camera } from './engine.js?v=20261205015818';
import { damageAt } from './school.js?v=20261205015818';
import { knockTrees } from './city.js?v=20261205015818';
import { dust, crash, shake } from './fx.js?v=20261205015818';

export const FX = [];      // { update(dt) → 계속이면 true, dispose() }
export const WARM = [];    // 처음 쓸 때 멈칫하지 않게 미리 컴파일할 재질
export const g = () => S.W.group;
export const camFlat = p => { const dx = camera.position.x - p.x, dz = camera.position.z - p.z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d]; };
export const std = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, ...o }); WARM.push(m); return m; };
export const basic = o => { const m = new THREE.MeshBasicMaterial(o); WARM.push(m); return m; };
let _toast = () => {};
export function setToast(f) { _toast = f; }
export function toastFn(s, l) { _toast(s, l); }
export function forEachDyn(fn) { for (const b of S.W.dyn) if (b.state === 1) fn(b); }
export function push(b, x, y, z, dt) { const m = b.body.mass(); b.body.applyImpulse({ x: x * m * dt, y: y * m * dt, z: z * m * dt }, true); }
// 조명 개수가 바뀌면 모든 재질이 다시 컴파일돼 화면이 멈추므로 조명은 미리 만들어 두고 돌려 쓴다
export const mlight = new THREE.PointLight(0xff8a2a, 0, 150, 1.5); scene.add(mlight);
export const flash = new THREE.PointLight(0xffa040, 0, 300, 1.4); scene.add(flash);
export const llight = new THREE.PointLight(0x7fe7ff, 0, 60, 1.6); scene.add(llight);

// 물리 공 발사체: 부딪히는 속도만큼 블록을 부순다
export function projectile({ pos, vel, r, density = 3, mesh, life = 8, dmgK = 8, radK = 0.06, rad0 = 2, bounce = 0.2, onLand, gravity = 1, spin = true }) {
  const W = S.W;
  const body = W.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setLinvel(vel.x, vel.y, vel.z)
    .setCcdEnabled(true).setCanSleep(false).setGravityScale(gravity).setAngvel(spin ? { x: Math.random() * 6 - 3, y: 0, z: Math.random() * 6 - 3 } : { x: 0, y: 0, z: 0 }));
  const col = W.world.createCollider(RAPIER.ColliderDesc.ball(r).setDensity(density).setFriction(0.5).setRestitution(bounce)
    .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(2), body);
  g().add(mesh);
  let last = -1, t = 0, landed = false;
  S.smashers.set(col.handle, { onHit: tb => {
    const v = body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
    if (sp < 3 || S.clock - last < 0.05) return 0;
    last = S.clock;
    const k = damageAt(tb, rad0 + sp * radK, sp * dmgK, { power: 3, bias: { x: v.x * 0.7, y: Math.max(1, v.y * 0.3), z: v.z * 0.7 } });
    if (k) { dust(tb, 6 + k * 2, 2, 4); crash(Math.min(1.5, 0.2 + k / 10)); shake.v += Math.min(0.25, k * 0.02); }
    if (onLand && !landed) { landed = true; onLand(body.translation()); }
    return k;
  } });
  const o = {
    body,
    update(dt) {
      t += dt;
      const p = body.translation(), q = body.rotation();
      mesh.position.set(p.x, p.y, p.z); mesh.quaternion.set(q.x, q.y, q.z, q.w);
      if (onLand && !landed && p.y < r + 0.6) { landed = true; onLand(p); }
      knockTrees(p, r + 1);
      return t < life && p.y > -20;
    },
    dispose() { S.smashers.delete(col.handle); try { S.W.world.removeRigidBody(body); } catch (e) {} g().remove(mesh); },
  };
  FX.push(o);
  return o;
}
// 정해진 길을 따라 움직이면서 주변을 부수는 효과 (불도저, 롤러, 쓰나미, 꼬리…)
export function sweeper({ mesh, dur, at, r, dmg, every = 0.08, opts = {}, onTick, onEnd }) {
  let t = 0, acc = 0;
  if (mesh) g().add(mesh);
  const P = new THREE.Vector3();
  FX.push({
    update(dt) {
      t += dt; acc += dt;
      const k = Math.min(1, t / dur);
      at(k, P, mesh, t);
      if (acc >= every) { acc = 0; damageAt(P, r, dmg, opts); knockTrees(P, r + 2, opts.bias); onTick && onTick(P, k); }
      if (t < dur) return true;
      onEnd && onEnd(P); return false;
    },
    dispose() { if (mesh) g().remove(mesh); },
  });
}
