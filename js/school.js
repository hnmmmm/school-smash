// 학교 건물: 블록 생성, 물리 세계, 내구도(HP), 받침 계산(무너짐)
import * as THREE from 'three';
import RAPIER from 'rapier';
import { S, rnd, polyArea, inside, clamp } from './state.js?v=20261205015818';
import { scene, frame as frameCamera, camera } from './engine.js?v=20261205015818';
import { T, boxMapped, windowMapped } from './textures.js?v=20261205015818';
import { dust, shards, crash, glassSfx, shake, clearDecals, dustFx, bitFx, fireFx, sparks, COL, impact } from './fx.js?v=20261205015818';
const CHIP = [new THREE.Color(0xb7b0a4), new THREE.Color(0x8f877b), new THREE.Color(0xa4553c)];
import { buildCity, knockTrees } from './city.js?v=20261205015818';
import { E } from './economy.js?v=20261205015818';

const ST = 0.32, T_ = 0.4, MAXC = 60, BUDGET = 6800;
// 종류별 내구도. armor = 파편이 부딪혀도 이 정도 충격까지는 안 깨짐
export const KIND = {
  wall: { hp: 100, armor: 16, value: 1200000 },
  col: { hp: 200, armor: 26, value: 2500000 },
  glass: { hp: 12, armor: 2, value: 300000 },
  slab: { hp: 160, armor: 26, value: 2000000 },
};
// 건물 외관 스타일 (참고: 붉은 벽돌 + 짙은 회색 금속 기둥 + 큰 창의 요즘 학교)
const STYLES = [
  { wall: 'brick', wt: 0xffffff, low: 'brick', lt: 0xffffff, pil: 'panel', pt: 0x3b4047, par: 0x30353b, roof: 0x7a8f7c, acc: 0x2f5fb3 },
  { acc: 0xc4512f, wall: 'render', wt: 0xf0e6d2, low: 'brick', lt: 0xf2d6c8, pil: 'render', pt: 0xe2d3b8, par: 0x7d4434, roof: 0x5f8d68 },
  { wall: 'brick', wt: 0xc7aa98, low: 'brick', lt: 0xc7aa98, pil: 'panel', pt: 0x2e3339, par: 0x2a2e33, roof: 0x7f8b90 },
  { wall: 'render', wt: 0xf5f3ee, low: 'render', lt: 0xd9d8d3, pil: 'panel', pt: 0x48596b, par: 0x3c4a58, roof: 0x6c8a73, acc: 0xd06a2a },
];
// 직접 고르는 외벽 스타일
export const WALL_STYLES = {
  red: { acc: 0x2f5fb3, label: '붉은 벽돌', wall: 'brick', wt: 0xffffff, low: 'brick', lt: 0xffffff, pil: 'panel', pt: 0x3b4047, par: 0x30353b, roof: 0x7a8f7c },
  brown: { acc: 0xd8b04a, label: '갈색 벽돌', wall: 'brick', wt: 0xb59684, low: 'brick', lt: 0xb59684, pil: 'panel', pt: 0x2e3339, par: 0x2a2e33, roof: 0x7f8b90 },
  cream: { acc: 0xc4512f, label: '크림', wall: 'render', wt: 0xf0e6d2, low: 'brick', lt: 0xf2d6c8, pil: 'render', pt: 0xe2d3b8, par: 0x7d4434, roof: 0x5f8d68 },
  white: { acc: 0x2f5fb3, label: '흰색', wall: 'render', wt: 0xf7f6f2, low: 'render', lt: 0xdedcd6, pil: 'panel', pt: 0x48596b, par: 0x3c4a58, roof: 0x6c8a73 },
  gray: { acc: 0xd9792b, label: '회색', wall: 'render', wt: 0xc4c6c7, low: 'render', lt: 0xa9abad, pil: 'panel', pt: 0x4b5157, par: 0x3a3f45, roof: 0x77807c },
  yellow: { acc: 0x3e6db5, label: '연노랑', wall: 'render', wt: 0xf3e2a2, low: 'brick', lt: 0xf2d6c8, pil: 'render', pt: 0xe9d38a, par: 0x8a5a32, roof: 0x5f8d68 },
  pink: { acc: 0x4f7f5f, label: '연분홍', wall: 'render', wt: 0xf2cfc6, low: 'render', lt: 0xe2b5aa, pil: 'render', pt: 0xe8bdb1, par: 0x8d4b45, roof: 0x6c8a73 },
  sky: { acc: 0x2f5fb3, label: '하늘색', wall: 'render', wt: 0xd3e4f1, low: 'render', lt: 0xb7cde0, pil: 'panel', pt: 0x3f5f7a, par: 0x34506a, roof: 0x6c8a73 },
  orange: { acc: 0x2f5fb3, label: '주황 벽돌', wall: 'brick', wt: 0xffd6b0, low: 'brick', lt: 0xffd6b0, pil: 'render', pt: 0xece6dc, par: 0x5b3a26, roof: 0x7a8f7c },
};
const GYM = { wall: 'brick', wt: 0xffffff, low: 'brick', lt: 0xffffff, pil: 'panel', pt: 0x3b4047, par: 0x30353b, roof: 0xdde1e4 };
const MATS = {
  brick: boxMapped(new THREE.MeshStandardMaterial({ map: T.brick, bumpMap: T.brickBump, bumpScale: 1.4, roughness: 0.92 }), 2.04),
  render: boxMapped(new THREE.MeshStandardMaterial({ map: T.render, roughness: 0.85 }), 4),
  panel: boxMapped(new THREE.MeshStandardMaterial({ map: T.panel, roughness: 0.42, metalness: 0.55 }), 2),
  slab: boxMapped(new THREE.MeshStandardMaterial({ map: T.concrete, roughness: 0.95 }), 3),
  roof: boxMapped(new THREE.MeshStandardMaterial({ map: T.roof, roughness: 0.9 }), 6),
  metal: boxMapped(new THREE.MeshStandardMaterial({ map: T.metalRoof, roughness: 0.38, metalness: 0.65 }), 2),
  glass: windowMapped(new THREE.MeshStandardMaterial({ map: T.win, emissiveMap: T.winE, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.06, metalness: 0.2, envMapIntensity: 1.5 })),
};
const C = h => new THREE.Color(h);
const qY = ry => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);

function mk(kind, mat, x, y, z, hx, hy, hz, q, tint, off, v = 0) {
  const K = KIND[kind];
  return { kind, mat, x, y, z, hx, hy, hz, q: { x: q.x, y: q.y, z: q.z, w: q.w }, tint, off, v, state: 0, hp: K.hp, max: K.hp, armor: K.armor, value: K.value };
}

/* ---------- 블록 만들기 ---------- */
function genBlocks(data, bw, tile) {
  const out = [];
  data.buildings.forEach((bd, bi) => {
    const pick = data.style === 'custom' && data.custom ? data.custom : data.style && WALL_STYLES[data.style];
    const st = pick ? (bd.kind === 'gym' ? { ...pick, roof: GYM.roof } : pick) : bd.kind === 'gym' ? GYM : STYLES[(bi + (data.name || '').length) % STYLES.length];
    const roofCol = pick && pick.roofSet ? C(pick.roof) : bd.roofColor ? new THREE.Color(...bd.roofColor) : C(st.roof);
    const acc = st.acc != null ? C(st.acc) : null;
    const wt = C(st.wt), lt = C(st.lt), pt = C(st.pt), part = C(st.par);
    const ring = bd.ring, n = ring.length, sg = polyArea(ring) > 0 ? 1 : -1;
    let longest = 0, le = 0;
    for (let e = 0; e < n; e++) { const a = ring[e], b = ring[(e + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > longest) { longest = L; le = e; } }
    const edges = [];
    let along = 0;
    for (let e = 0; e < n; e++) {
      const a = ring[e], b = ring[(e + 1) % n];
      let dx = b[0] - a[0], dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      if (L >= T_ + 0.6) {
        dx /= L; dz /= L;
        const Lu = L - T_, cnt = Math.max(1, Math.round(Lu / bw));
        edges.push({ e, a, dx, dz, L, Lu, cnt, w: Lu / cnt, ix: sg > 0 ? -dz : dz, iz: sg > 0 ? dx : -dx, q: qY(Math.atan2(-dz, dx)), along });
      }
      along += L;
    }
    const gym = bd.kind === 'gym', top = bd.levels * bd.fh;
    const curtainEdge = edges.find(E => E.e === le);
    const cStart = curtainEdge && curtainEdge.cnt >= 8 && !gym ? Math.min(2, curtainEdge.cnt - 3) : -9;
    for (let f = 0; f < bd.levels; f++) {
      const base = f * bd.fh + (f ? ST : 0), avail = bd.fh - (f ? ST : 0);
      const lowH = gym ? avail * 0.5 : 1.0, upH = avail - lowH;
      for (const E of edges) {
        for (let k = 0; k < E.cnt; k++) {
          const al = T_ + (k + 0.5) * E.w, cx = E.a[0] + E.dx * al + E.ix * T_ / 2, cz = E.a[1] + E.dz * al + E.iz * T_ / 2;
          const uo = E.along + al;
          const curtain = E === curtainEdge && (k === cStart || k === cStart + 1);
          const entrance = f === 0 && E === curtainEdge && !curtain && Math.abs(k - (E.cnt - 1) / 2) < 1;
          const pillar = !curtain && !entrance && k % 3 === 0;
          const accent = acc && !gym && (k === 0 || k >= E.cnt - 2 || (E === curtainEdge && Math.abs(k - cStart) <= 3));
          if (pillar) out.push(mk('col', accent ? 'panel' : st.pil, cx, base + avail / 2, cz, E.w / 2, avail / 2, T_ / 2 + 0.06, E.q, accent ? acc : pt, [uo, base + avail / 2]));
          else if (curtain || entrance) out.push(mk('glass', 'glass', cx, base + avail / 2, cz, E.w / 2, avail / 2, T_ * 0.3, E.q, C(0xffffff), [0, 0], curtain ? 1 : 0));
          else {
            out.push(mk('wall', st.low, cx, base + lowH / 2, cz, E.w / 2, lowH / 2, T_ / 2, E.q, lt, [uo, base + lowH / 2]));
            const r = Math.random(), v = gym ? 0 : r < 0.3 ? 2 : r < 0.55 ? 3 : 0;
            const tint = C(0xffffff).multiplyScalar(0.85 + Math.random() * 0.15);
            out.push(mk('glass', 'glass', cx, base + lowH + upH / 2, cz, E.w / 2, upH / 2, T_ * 0.3, E.q, tint, [0, 0], v));
          }
        }
      }
    }
    // 옥상 난간과 계단실 유리탑
    const ptop = top + ST;
    for (const E of edges) {
      const cnt = Math.max(1, Math.round(E.Lu / (bw * 2))), w = E.Lu / cnt;
      if (!gym) for (let k = 0; k < cnt; k++) {
        const al = T_ + (k + 0.5) * w, cx = E.a[0] + E.dx * al + E.ix * T_ / 2, cz = E.a[1] + E.dz * al + E.iz * T_ / 2;
        out.push(mk('wall', 'panel', cx, ptop + 0.45, cz, w / 2, 0.45, T_ / 2 + 0.05, E.q, part, [E.along + al, ptop]));
      }
      if (E === curtainEdge && cStart >= 0) for (const k of [cStart, cStart + 1]) {
        const al = T_ + (k + 0.5) * E.w, cx = E.a[0] + E.dx * al + E.ix * (T_ / 2 + 1.2), cz = E.a[1] + E.dz * al + E.iz * (T_ / 2 + 1.2);
        out.push(mk('glass', 'glass', cx, ptop + 0.9 + bd.fh * 0.45, cz, E.w / 2, bd.fh * 0.45, 1.6, E.q, C(0xffffff), [0, 0], 1));
        out.push(mk('wall', 'panel', cx, ptop + 0.9 + bd.fh * 0.9 + 0.3, cz, E.w / 2 + 0.2, 0.3, 1.8, E.q, part, [E.along + al, 0]));
        out.push(mk('wall', 'panel', cx, ptop + 0.45, cz, E.w / 2, 0.45, 1.6, E.q, part, [E.along + al, 0]));
      }
    }
    // 현관 캐노피 (입구 위 차양)
    if (curtainEdge && !gym && bd.levels >= 2) {
      const E = curtainEdge, km = (E.cnt - 1) / 2, al = T_ + (km + 0.5) * E.w;
      const cx = E.a[0] + E.dx * al - E.ix * 1.7, cz = E.a[1] + E.dz * al - E.iz * 1.7;
      out.push(mk('slab', 'panel', cx, 3.25, cz, E.w * 1.1, 0.18, 1.7, E.q, acc || part, [0, 0]));
    }
    // 옥상 실외기·물탱크
    if (!gym && bd.levels >= 2) {
      let gx = 0, gz = 0; for (const [x, z] of ring) { gx += x; gz += z; } gx /= n; gz /= n;
      const spots = [[gx, gz], ...ring.filter((_, i) => i % Math.max(1, Math.floor(n / 3)) === 0).map(([x, z]) => [gx + (x - gx) * 0.55, gz + (z - gz) * 0.55])].slice(0, 4);
      spots.forEach(([x, z], i) => {
        if (!inside(ring, x, z)) return;
        if (i === 0) out.push(mk('wall', 'panel', x, ptop + 1.3, z, 1.6, 1.3, 1.6, curtainEdge ? curtainEdge.q : qY(0), C(0x3f74b5), [0, 0]));
        else out.push(mk('wall', 'panel', x, ptop + 0.75, z, 1.2, 0.75, 0.9, curtainEdge ? curtainEdge.q : qY(0), C(0xd6d9dc), [0, 0]));
      });
    }
    // 층 바닥과 지붕: 가장 긴 벽 방향으로 격자
    const a0 = ring[le], b0 = ring[(le + 1) % n], phi = Math.atan2(b0[1] - a0[1], b0[0] - a0[0]);
    const c = Math.cos(phi), s = Math.sin(phi);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of ring) { const u = x * c + z * s, v = -x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const nu = Math.max(1, Math.round((u1 - u0) / tile)), nv = Math.max(1, Math.round((v1 - v0) / tile));
    const su = (u1 - u0) / nu, sv = (v1 - v0) / nv, qb = qY(Math.atan2(-s, c));
    const vm = (v0 + v1) / 2, half = (v1 - v0) / 2, rise = gym ? (v1 - v0) * 0.13 : 0;
    const arcY = v => rise * (1 - ((v - vm) / half) ** 2);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const u = u0 + (i + 0.5) * su, v = v0 + (j + 0.5) * sv, x = u * c - v * s, z = u * s + v * c;
      if (!inside(ring, x, z)) continue;
      for (let f = 1; f <= bd.levels; f++) {
        const roofTop = f === bd.levels;
        if (roofTop && gym) {
          const slope = -2 * rise * (v - vm) / (half * half), ang = Math.atan(slope);
          const q = qb.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -ang));
          out.push(mk('slab', 'metal', x, top + arcY(v) + ST / 2, z, su / 2, ST / 2, sv / 2 / Math.cos(ang) + 0.05, q, roofCol, [u, v]));
        } else out.push(mk('slab', roofTop ? 'roof' : 'slab', x, f * bd.fh + ST / 2, z, su / 2, ST / 2, sv / 2, qb, roofTop ? roofCol : C(0xffffff), [u, v]));
      }
    }
    // 체육관 박공(둥근 지붕 밑 벽)
    if (gym) for (const E of edges) {
      const crossDir = Math.abs(E.dx * c + E.dz * s) < 0.5; if (!crossDir) continue;
      for (let k = 0; k < E.cnt; k++) {
        const al = T_ + (k + 0.5) * E.w, cx = E.a[0] + E.dx * al + E.ix * T_ / 2, cz = E.a[1] + E.dz * al + E.iz * T_ / 2;
        const h = arcY(-cx * s + cz * c); if (h < 0.4) continue;
        out.push(mk('wall', 'brick', cx, top + h / 2, cz, E.w / 2, h / 2, T_ / 2, E.q, C(0xffffff), [E.along + al, top + h / 2]));
      }
    }
  });
  // 교문: 벽돌 기둥 두 개 + 학교 이름 현판
  const G = data.gate;
  if (G) {
    const q = qY(Math.atan2(-G.dz, G.dx)), half = G.w / 2 + 0.7;
    for (const s of [-1, 1]) out.push(mk('col', 'brick', G.x + G.dx * half * s, 2, G.z + G.dz * half * s, 0.7, 2, 0.7, q, C(0xffffff), [s * half, 2]));
    const beam = mk('wall', 'panel', G.x, 4.4, G.z, half + 0.7, 0.4, 0.45, q, C(0x27303b), [0, 0]);
    beam.gate = true; out.push(beam);
  }
  return out;
}
function signTexture(name) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#1d2b4a'; g.fillRect(0, 0, 1024, 96);
  g.strokeStyle = '#c9a54a'; g.lineWidth = 6; g.strokeRect(6, 6, 1012, 84);
  g.fillStyle = '#f2d27a'; g.font = '700 58px "Noto Sans KR", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 512, 50, 960);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function updateSign() {
  const s = S.W.sign; if (!s) return;
  const b = s.block;
  if (b.state === 2) { s.grp.visible = false; return; }
  s.grp.position.set(b.x, b.y, b.z); s.grp.quaternion.set(b.q.x, b.q.y, b.q.z, b.q.w);
}

/* ---------- 세계 만들기 ---------- */
const CELL = 4, hk = (ix, iz) => (ix + 5000) * 10000 + (iz + 5000);
const M4 = new THREE.Matrix4(), P3 = new THREE.Vector3(), Q4 = new THREE.Quaternion(), S3 = new THREE.Vector3(), CC = new THREE.Color();
export function place(b, x, y, z, q) { P3.set(x, y, z); Q4.set(q.x, q.y, q.z, q.w); S3.set(b.hx * 2, b.hy * 2, b.hz * 2); M4.compose(P3, Q4, S3); b.mesh.setMatrixAt(b.idx, M4); b.mesh.instanceMatrix.needsUpdate = true; }
export function hide(b) { M4.makeScale(0.001, 0.001, 0.001).setPosition(0, -999, 0); b.mesh.setMatrixAt(b.idx, M4); b.mesh.instanceMatrix.needsUpdate = true; }
function tintOf(b) {
  const k = b.state === 0 ? 0.42 + 0.58 * Math.max(0, b.hp) / b.max : 0.8;
  CC.copy(b.tint).multiplyScalar(k); b.mesh.setColorAt(b.idx, CC); b.mesh.instanceColor.needsUpdate = true;
}

export function buildSchool(data) {
  S.DATA = data;
  for (const h of S.hooks.beforeReset) h();
  const old = S.W;
  if (old) {
    old.world.free(); scene.remove(old.group);
    old.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }
  dustFx.clear(); bitFx.clear(); fireFx.clear(); clearDecals(); S.smashers.clear();

  let bw = 2.6, tile = 4.5, blocks;
  for (let it = 0; it < 12; it++) { blocks = genBlocks(data, bw, tile); if (blocks.length <= BUDGET) break; bw *= 1.15; tile *= 1.15; }

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const gb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0).setFriction(0.9), gb);
  const sb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const group = new THREE.Group(); scene.add(group);
  const W = S.W = { world, eq: new RAPIER.EventQueue(true), sb, group, blocks, colMap: new Map(), dyn: [], hash: new Map(),
    broken: 0, damage: 0, dirty: false, supT: 0, stamp: 1, mesh: {}, topH: 0, total: blocks.length };

  buildCity(data, group, world);

  // 인스턴스 메시 (재질별)
  for (const k of Object.keys(MATS)) {
    const list = blocks.filter(b => b.mat === k);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const n = Math.max(1, list.length);
    const aOff = new Float32Array(n * 2), aVar = new Float32Array(n);
    list.forEach((b, i) => { aOff[i * 2] = b.off[0]; aOff[i * 2 + 1] = b.off[1]; aVar[i] = b.v; });
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(aOff, 2));
    geo.setAttribute('aVar', new THREE.InstancedBufferAttribute(aVar, 1));
    const m = new THREE.InstancedMesh(geo, MATS[k], n);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    list.forEach((b, i) => { b.mesh = m; b.idx = i; place(b, b.x, b.y, b.z, b.q); m.setColorAt(i, b.tint); });
    if (!list.length) hide({ mesh: m, idx: 0 }); else m.instanceColor.needsUpdate = true;
    W.mesh[k] = m; group.add(m);
  }

  // 교문 현판 (현판이 붙은 블록을 따라 움직인다)
  const gb2 = blocks.find(b => b.gate);
  if (gb2) {
    const mat = new THREE.MeshStandardMaterial({ map: signTexture(data.name), roughness: 0.5, metalness: 0.2 });
    const grp = new THREE.Group();
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(gb2.hx * 2 - 0.4, 0.62), mat);
      p.position.z = s * (gb2.hz + 0.02); if (s < 0) p.rotation.y = Math.PI; grp.add(p);
    }
    group.add(grp); W.sign = { grp, block: gb2 };
    updateSign();
  }

  // 충돌체, 공간 해시
  const rm = new THREE.Matrix4();
  blocks.forEach((b, i) => {
    b.i = i;
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(b.hx - 0.02, b.hy - 0.02, b.hz - 0.02)
      .setTranslation(b.x, b.y, b.z).setRotation(b.q).setFriction(0.8), sb);
    b.collider = col; W.colMap.set(col.handle, b);
    rm.makeRotationFromQuaternion(Q4.set(b.q.x, b.q.y, b.q.z, b.q.w)); const e = rm.elements;
    const ex = Math.abs(e[0]) * b.hx + Math.abs(e[4]) * b.hy + Math.abs(e[8]) * b.hz;
    const ey = Math.abs(e[1]) * b.hx + Math.abs(e[5]) * b.hy + Math.abs(e[9]) * b.hz;
    const ez = Math.abs(e[2]) * b.hx + Math.abs(e[6]) * b.hy + Math.abs(e[10]) * b.hz;
    b.ab = [b.x - ex, b.y - ey, b.z - ez, b.x + ex, b.y + ey, b.z + ez];
    W.topH = Math.max(W.topH, b.ab[4]);
    for (let x = Math.floor(b.ab[0] / CELL); x <= Math.floor(b.ab[3] / CELL); x++)
      for (let z = Math.floor(b.ab[2] / CELL); z <= Math.floor(b.ab[5] / CELL); z++) {
        const key = hk(x, z); let arr = W.hash.get(key); if (!arr) W.hash.set(key, arr = []); arr.push(i);
      }
    b.nb = new Set();
  });
  const E = 0.1;
  for (const arr of W.hash.values()) for (let x = 0; x < arr.length; x++) for (let y = x + 1; y < arr.length; y++) {
    const a = blocks[arr[x]], b = blocks[arr[y]];
    if (a.nb.has(b.i)) continue;
    const A = a.ab, B = b.ab;
    if (A[0] - E > B[3] || B[0] - E > A[3] || A[1] - E > B[4] || B[1] - E > A[4] || A[2] - E > B[5] || B[2] - E > A[5]) continue;
    a.nb.add(b.i); b.nb.add(a.i);
  }
  for (const b of blocks) {
    b.nb = [...b.nb];
    b.nw = b.nb.map(j => { const o = blocks[j]; return Math.min(b.ab[4], o.ab[4]) - Math.max(b.ab[1], o.ab[1]) > 0.05 ? 1 : 0; });
  }
  W.dist = new Int32Array(blocks.length);
  supportDist();
  for (const b of blocks) b.allow = W.dist[b.i] <= MAXC ? W.dist[b.i] + 4 : 1e9;

  frameCamera(data.radius, W.topH);
  for (const h of S.hooks.afterBuild) h();
}

function supportDist() {
  const W = S.W, d = W.dist, B = W.blocks; d.fill(1e9);
  const buckets = [[]];
  for (const b of B) if (b.state === 0 && b.ab[1] < 0.05) { d[b.i] = 0; buckets[0].push(b.i); }
  for (let c = 0; c < buckets.length && c <= MAXC; c++) {
    const bk = buckets[c]; if (!bk) continue;
    for (let k = 0; k < bk.length; k++) {
      const i = bk[k]; if (d[i] !== c) continue;
      const b = B[i];
      for (let n = 0; n < b.nb.length; n++) {
        const j = b.nb[n]; if (B[j].state !== 0) continue;
        const nd = c + b.nw[n];
        if (nd < d[j] && nd <= MAXC) { d[j] = nd; (buckets[nd] ||= []).push(j); }
      }
    }
  }
}

/* ---------- 부수기 ---------- */
// 블록 떼어내기: state 0 받침 블록 → 1 굴러다니는 파편 / 2 사라짐 / 3 쌓인 잔해(고정)
export function release(b, vx, vy, vz, vaporize) {
  const W = S.W;
  if (b.state !== 0 && b.state !== 3) return false;
  W.colMap.delete(b.collider.handle);
  W.world.removeCollider(b.collider, false);
  b.collider = null;
  if (b.state === 0) { W.broken++; W.damage += b.value; W.dirty = true; E.earnWon(b.value); }
  if (b.kind === 'glass' || vaporize) { b.state = 2; hide(b); if (b.kind === 'glass') shards(b); return true; }
  for (let i = 0; i < 3; i++) bitFx.emit(b.x + rnd(b.hx), b.y + rnd(b.hy), b.z + rnd(b.hz), vx * 0.5 + rnd(3), Math.abs(vy) * 0.3 + Math.random() * 3, vz * 0.5 + rnd(3), CHIP[i], 1 + Math.random(), 9.8);
  b.state = 1;
  const body = W.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(b.x, b.y, b.z).setRotation(b.q)
    .setLinvel(vx, vy, vz).setAngvel({ x: rnd(1.5), y: rnd(1.5), z: rnd(1.5) }).setAngularDamping(0.3));
  const col = W.world.createCollider(RAPIER.ColliderDesc.cuboid(b.hx - 0.02, b.hy - 0.02, b.hz - 0.02).setDensity(1)
    .setFriction(0.8).setRestitution(0.05).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
    .setContactForceEventThreshold(160), body);
  b.body = body; b.collider = col; b.sleepSynced = false; b.born = S.clock;
  W.colMap.set(col.handle, b); W.dyn.push(b);
  tintOf(b);
  return true;
}
// 피해 주기: HP가 다 닳으면 떨어져 나가고, 덜 닳으면 금 간 것처럼 어두워진다
export function hurt(b, dmg, vx = 0, vy = 0, vz = 0, vaporize = false) {
  if (b.state === 3) return release(b, vx, vy, vz, vaporize);
  if (b.state !== 0 || dmg <= 0) return false;
  b.hp -= dmg;
  if (b.hp <= 0) return release(b, vx, vy, vz, vaporize);
  tintOf(b);
  return false;
}
export function queryBlocks(p, r) {
  const W = S.W, out = [], st = ++W.stamp;
  for (let x = Math.floor((p.x - r) / CELL); x <= Math.floor((p.x + r) / CELL); x++)
    for (let z = Math.floor((p.z - r) / CELL); z <= Math.floor((p.z + r) / CELL); z++) {
      const arr = W.hash.get(hk(x, z)); if (!arr) continue;
      for (const i of arr) { const b = W.blocks[i]; if ((b.state === 0 || b.state === 3) && b.stamp !== st) { b.stamp = st; out.push(b); } }
    }
  return out;
}
export function wakeNear(p, r) {
  for (const b of S.W.dyn) if (b.state === 1 && Math.abs(b.x - p.x) < r && Math.abs(b.z - p.z) < r) b.body.wakeUp();
}
// 둥근 범위 피해. opts: power(밀어내는 힘), bias(추가 속도), cyl(높이 무시하는 원통), vaporize
export function damageAt(p, r, dmg, opts = {}) {
  r *= E.radMul; dmg *= E.dmgMul;
  const power = opts.power ?? 6, bias = opts.bias || { x: 0, y: 0, z: 0 };
  let n = 0, glass = 0;
  for (const b of queryBlocks(p, r + 2)) {
    const dx = b.x - p.x, dy = opts.cyl ? 0 : b.y - p.y, dz = b.z - p.z, d = Math.hypot(dx, dy, dz);
    if (opts.cyl && (b.y > opts.cyl || b.y < (opts.cylMin ?? -1))) continue;
    const reach = r + Math.min(b.hx, b.hz) * 0.4;
    if (d > reach) continue;
    const f = 1 - 0.65 * Math.min(1, d / r), inv = 1 / (d || 1);
    const was = b.state;
    if (hurt(b, dmg * f, dx * inv * power * f + bias.x * f + rnd(1.5), (opts.cyl ? 0 : dy * inv * power * f) + bias.y * f + rnd(1.5), dz * inv * power * f + bias.z * f + rnd(1.5), opts.vaporize && Math.random() < 0.6)) {
      n++; if (b.kind === 'glass') glass++;
      if (was === 0 && opts.vaporize) sparks(b, 6, COL.fire, 6);
    }
  }
  if (glass) glassSfx();
  if (n) { wakeNear(p, r + 8); impact(p, n); }
  // 주차된 차도 날아간다
  for (const c of S.W.cars || []) {
    const t = c.body.translation(), dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z, d = Math.hypot(dx, dy, dz);
    if (d > r + 3) continue;
    const k = Math.min(18, dmg / 12) * (1 - d / (r + 3)) * c.body.mass(), inv = 1 / (d || 1);
    c.body.applyImpulse({ x: dx * inv * k + bias.x * 0.3 * c.body.mass(), y: k * 0.6 + Math.max(0, bias.y) * 0.3 * c.body.mass(), z: dz * inv * k + bias.z * 0.3 * c.body.mass() }, true);
    c.body.applyTorqueImpulse({ x: rnd(k), y: rnd(k), z: rnd(k) }, true);
  }
  knockTrees(p, r * 1.1, opts.bias);
  return n;
}

/* ---------- 매 프레임 물리 ---------- */
const hits = [];
export function stepPhysics() {
  const W = S.W;
  W.world.timestep = (S.slow ? 0.25 : 1) / 60;
  W.world.step(W.eq);
  hits.length = 0;
  W.eq.drainContactForceEvents(e => {
    const h1 = e.collider1(), h2 = e.collider2();
    const s1 = S.smashers.get(h1), s2 = S.smashers.get(h2);
    if (s1 || s2) {
      const t = W.colMap.get(s1 ? h2 : h1);
      if (t && (t.state === 0 || t.state === 3)) hits.push([t, null, s1 || s2]);
      return;
    }
    const a = W.colMap.get(h1), b = W.colMap.get(h2); if (!a || !b) return;
    const imp = e.totalForceMagnitude() * W.world.timestep;
    if (a.state === 0 && b.state === 1 && imp > a.armor) hits.push([a, b, null, imp]);
    else if (b.state === 0 && a.state === 1 && imp > b.armor) hits.push([b, a, null, imp]);
  });
  let n = 0;
  for (const [t, src, sm, imp] of hits) {
    if (n > 40) break;
    if (sm) { n += sm.onHit(t) || 0; continue; }
    if (t.state !== 0) continue;
    const v = src.body.linvel();
    if (hurt(t, (imp - t.armor) * 1.6, v.x * 0.5, v.y * 0.3, v.z * 0.5)) { n++; if (t.kind !== 'glass' && Math.random() < 0.3) dust(t, 6, 1, 2); }
  }
}
export function syncDyn() {
  const W = S.W;
  let alive = 0, frozen = 0;
  const many = W.dyn.length > 1800;
  for (let i = 0; i < W.dyn.length; i++) {
    const b = W.dyn[i]; if (b.state !== 1) continue;
    const sl = b.body.isSleeping();
    if (sl && b.sleepSynced) {
      // 파편이 너무 많으면 잠든 것부터 고정 잔해로 바꿔 계산을 줄인다
      if (many && frozen < 60 && S.clock - b.born > 3) { freeze(b); frozen++; continue; }
      W.dyn[alive++] = b; continue;
    }
    const t = b.body.translation();
    if (t.y < -30) { W.world.removeRigidBody(b.body); W.colMap.delete(b.collider.handle); b.state = 2; hide(b); continue; }
    b.x = t.x; b.y = t.y; b.z = t.z;
    const r = b.body.rotation(); b.q = { x: r.x, y: r.y, z: r.z, w: r.w };
    place(b, t.x, t.y, t.z, r);
    b.sleepSynced = sl;
    W.dyn[alive++] = b;
  }
  W.dyn.length = alive;
  for (const c of W.cars || []) {
    if (c.body.isSleeping()) continue;
    const t = c.body.translation(), r = c.body.rotation();
    c.mesh.position.set(t.x, t.y, t.z); c.mesh.quaternion.set(r.x, r.y, r.z, r.w);
  }
  updateSign();
}
function freeze(b) {
  const W = S.W;
  W.colMap.delete(b.collider.handle);
  W.world.removeRigidBody(b.body); b.body = null;
  const col = W.world.createCollider(RAPIER.ColliderDesc.cuboid(b.hx - 0.02, b.hy - 0.02, b.hz - 0.02).setTranslation(b.x, b.y, b.z).setRotation(b.q).setFriction(0.8), W.sb);
  b.collider = col; W.colMap.set(col.handle, b); b.state = 3;
}
export function removeDyn(b) {
  const W = S.W;
  if (b.state !== 1) return;
  W.colMap.delete(b.collider.handle); W.world.removeRigidBody(b.body); b.body = null; b.state = 2; hide(b);
}
export function supportTick(dt, toast) {
  const W = S.W;
  W.supT += dt;
  if (!W.dirty || W.supT < 0.12) return;
  W.supT = 0; W.dirty = false;
  supportDist();
  const d = W.dist, fall = [];
  for (const b of W.blocks) if (b.state === 0 && d[b.i] > b.allow) fall.push(b);
  S.collapsing = true;
  for (const b of fall) release(b, rnd(0.6), -0.5, rnd(0.6));
  S.collapsing = false;
  if (fall.length) {
    if (fall.length > 50) { for (const b of W.dyn) if (b.state === 1) b.body.wakeUp(); }
    else for (const b of fall) wakeNear(b, 5);
    crash(Math.min(2.5, fall.length / 40));
    const c = fall[Math.floor(fall.length / 2)]; dust(c, Math.min(240, 10 + fall.length), 7, 5);
    if (fall.length > 25) { toast('와르르!'); shake.v += Math.min(0.8, fall.length / 200); }
  }
}

/* ---------- 마우스 위치 ---------- */
const rc = new THREE.Raycaster(), PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
export function castPick() {
  rc.setFromCamera(S.ndc, camera);
  const o = rc.ray.origin, d = rc.ray.direction;
  const hit = S.W.world.castRay(new RAPIER.Ray(o, d), 4000, true, undefined, undefined, undefined, undefined, c => !S.smashers.has(c.handle) && !S.cityCols.has(c.handle) && !(c.parent() && c.parent().isDynamic() && !S.W.colMap.has(c.handle)));
  if (!hit) return null;
  const t = hit.timeOfImpact ?? hit.toi;
  return new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
}
export function groundPoint(target) {
  rc.setFromCamera(S.ndc, camera);
  return rc.ray.intersectPlane(PLANE, target);
}
