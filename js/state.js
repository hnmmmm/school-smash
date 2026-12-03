// 여러 모듈이 함께 쓰는 게임 상태
import * as THREE from 'three';

export const S = {
  W: null,            // 현재 물리 세계와 블록 (school.js가 채움)
  DATA: null,         // 지금 세운 학교 데이터
  playing: false,
  slow: false,
  clock: 0,
  ndc: new THREE.Vector2(),   // 마우스 화면 좌표 (-1..1)
  keys: new Set(),
  smashers: new Map(),
  cityCols: new Set(),        // 동네 건물 충돌체 (클릭 대상에서 뺀다)        // 충돌체 handle → { onHit(block) } (쇠구슬, 볼링공)
  hooks: { beforeReset: [], afterBuild: [] },
};

export const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 이름으로 고정되는 난수 (같은 학교는 같은 동네가 생기도록)
export function seeded(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function polyArea(r) {
  let a = 0;
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
export function inside(r, x, z) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}
export function centroid(r) {
  let x = 0, z = 0;
  for (const p of r) { x += p[0]; z += p[1]; }
  return [x / r.length, z / r.length];
}
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  let t = L ? ((px - ax) * dx + (pz - az) * dz) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
