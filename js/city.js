// 학교 주변: 땅, 운동장, 도로, 동네 건물, 나무, 울타리, 축구 골대
import * as THREE from 'three';
import RAPIER from 'rapier';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { S, inside, polyArea, centroid, segDist } from './state.js?v=20261205015818';
import { T, facade } from './textures.js?v=20261205015818';
import { noAO } from './engine.js?v=20261205015818';
const cityNoAO = [];

const C = h => new THREE.Color(h);
const flatMat = (map, color, off) => new THREE.MeshStandardMaterial({ map, color, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -off, polygonOffsetUnits: -off * 2 });
const MAT = {
  ground: new THREE.MeshStandardMaterial({ map: T.grass, roughness: 1 }),
  park: flatMat(T.park, 0xffffff, 1),
  site: flatMat(T.dirt, 0xffffff, 2),
  dirt: flatMat(T.dirt, 0xf2e2c8, 3),
  track: flatMat(T.track, 0xffffff, 3),
  turf: flatMat(T.turf, 0xffffff, 3),
  walk: flatMat(T.pavers, 0xffffff, 2),
  road: flatMat(T.asphalt, 0xffffff, 3),
  yellow: new THREE.MeshBasicMaterial({ color: 0xe8b923, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }),
  chalk: new THREE.MeshBasicMaterial({ color: 0xf4f1e8, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }),
  apt: facade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), { per: 3.3, floor: 2.8, wx: 0.07, wy0: 0.28, wy1: 0.9, seed: 1 }),
  office: facade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }), { per: 1.8, floor: 3.8, wx: 0.06, wy0: 0.12, wy1: 0.95, seed: 2 }),
  house: facade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { per: 3.6, floor: 3.0, wx: 0.28, wy0: 0.35, wy1: 0.78, seed: 3 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x5b4532, roughness: 1 }),
  crown: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }),
  fence: new THREE.MeshStandardMaterial({ map: T.fence, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }),
  post: new THREE.MeshStandardMaterial({ color: 0x2c5e37, roughness: 0.6, metalness: 0.3 }),
  goal: new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.4 }),
  hedge: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }),
  car: [0xf2f2f2, 0x1c1c1e, 0x9aa3ab, 0x2a4d8f, 0xa8231d, 0xd9d4c8, 0x3a3a3a].map(c => new THREE.MeshStandardMaterial({ color: c, vertexColors: true, roughness: 0.3, metalness: 0.45 })),
  stall: new THREE.MeshBasicMaterial({ color: 0xf4f1e8, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }),
  net: new THREE.MeshStandardMaterial({ map: T.net, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }),
};
const TINT = {
  apt: [0xf1eee7, 0xe9e1d0, 0xdfe4e8, 0xeee5dc, 0xe6ddd0],
  office: [0xb7c1cb, 0x9ca9b5, 0xd3ccc1, 0xc4b8a8, 0x8f9aa3],
  house: [0xc9906f, 0xdcc5a6, 0xb7a291, 0xe2d8c8, 0xa77c62],
};
const FLOOR = { apt: 2.8, office: 3.8, house: 3.0 };

function shapeMesh(ring, mat, y) {
  const sh = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mat);
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
  return m;
}
function ribbon(lines, wf, y) {
  const pos = [], uv = [], idx = [];
  let vi = 0;
  for (const r of lines) {
    const w = wf(r); if (!w) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 0.1) continue;
      const ux = dx / L, uz = dz / L, nx = -uz * w / 2, nz = ux * w / 2, ex = Math.min(w * 0.3, 4);
      const ax = a[0] - ux * ex, az = a[1] - uz * ex, bx = b[0] + ux * ex, bz = b[1] + uz * ex;
      for (const [x, z] of [[ax + nx, az + nz], [ax - nx, az - nz], [bx + nx, bz + nz], [bx - nx, bz - nz]]) { pos.push(x, y, z); uv.push(x, z); }
      idx.push(vi, vi + 2, vi + 1, vi + 2, vi + 3, vi + 1); vi += 4;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  g.setIndex(idx);
  return g;
}
function frameOf(ring) {
  let best = 0, phi = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; phi = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
  const c = Math.cos(phi), s = Math.sin(phi);
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const [x, z] of ring) { const u = x * c + z * s, v = -x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  if (u1 - u0 < v1 - v0) return { c: -s, s: c, u0: v0, u1: v1, v0: -u1, v1: -u0 };
  return { c, s, u0, u1, v0, v1 };
}
const xz = (f, u, v) => [u * f.c - v * f.s, u * f.s + v * f.c];

/* ---------- 나무 ---------- */
let TREES = [], treeHash = new Map(), trunkMesh = null, crownMesh = null;
const TM = new THREE.Matrix4(), TQ = new THREE.Quaternion(), TP = new THREE.Vector3(), TS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function crownGeo() {
  const a = new THREE.IcosahedronGeometry(2.5, 1); a.scale(1, 1.1, 1); a.translate(0, 4.6, 0);
  const b = new THREE.IcosahedronGeometry(1.8, 1); b.translate(0.4, 6.4, -0.2);
  const c = new THREE.IcosahedronGeometry(1.6, 1); c.translate(-1.3, 5.2, 0.8);
  return mergeGeometries([a, b, c]);
}
function setTree(i) {
  const t = TREES[i];
  TQ.setFromAxisAngle(UP, t.ry);
  if (t.fall) TQ.premultiply(new THREE.Quaternion().setFromAxisAngle(t.fall, 1.35));
  TM.compose(TP.set(t.x, 0, t.z), TQ, TS.set(t.s, t.s, t.s));
  trunkMesh.setMatrixAt(i, TM); crownMesh.setMatrixAt(i, TM);
}
export function knockTrees(p, r, bias) {
  if (!trunkMesh || r <= 0) return;
  let any = false;
  for (let x = Math.floor((p.x - r) / 10); x <= Math.floor((p.x + r) / 10); x++)
    for (let z = Math.floor((p.z - r) / 10); z <= Math.floor((p.z + r) / 10); z++) {
      for (const i of treeHash.get(x * 10007 + z) || []) {
        const t = TREES[i]; if (t.fall) continue;
        const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz); if (d > r) continue;
        let fx = dx / (d || 1), fz = dz / (d || 1);
        if (bias && Math.hypot(bias.x, bias.z) > 3) { const bl = Math.hypot(bias.x, bias.z); fx = bias.x / bl; fz = bias.z / bl; }
        t.fall = new THREE.Vector3(fz, 0, -fx).normalize();
        setTree(i); any = true;
      }
    }
  if (any) { trunkMesh.instanceMatrix.needsUpdate = true; crownMesh.instanceMatrix.needsUpdate = true; }
}

/* ---------- 만들기 ---------- */
export function buildCity(d, group, world) {
  S.cityCols = new Set();
  const cb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  // 땅
  const gg = new THREE.PlaneGeometry(6000, 6000); gg.rotateX(-Math.PI / 2);
  const uvs = gg.attributes.uv; for (let i = 0; i < uvs.count; i++) uvs.setXY(i, (uvs.getX(i) - 0.5) * 6000, (uvs.getY(i) - 0.5) * 6000);
  const ground = new THREE.Mesh(gg, MAT.ground); ground.receiveShadow = true; group.add(ground);
  const A = d.aerial;
  if (A) {
    // 실제 항공사진: 넓은 범위(z17) 위에 학교 주변 고해상도(z19)
    for (const [L, y, off] of [[A.outer, 0.02, 1], [A.inner, 0.05, 3]]) {
      if (!L) continue;
      const t = new THREE.CanvasTexture(L.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(L.xe - L.xw, L.zs - L.zn), new THREE.MeshStandardMaterial({ map: t, roughness: 1, polygonOffset: true, polygonOffsetFactor: -off, polygonOffsetUnits: -off * 2 }));
      m.rotation.x = -Math.PI / 2; m.position.set((L.xw + L.xe) / 2, y, (L.zn + L.zs) / 2); m.receiveShadow = true; group.add(m);
    }
  } else {
    for (const p of d.city.parks) group.add(shapeMesh(p, MAT.park, 0.02));
    for (const r of d.site) group.add(shapeMesh(r, MAT.site, 0.04));
  }
  for (const p of d.pitches) {
    if (!A) group.add(shapeMesh(p.ring, p.surface === 'track' ? MAT.track : p.surface === 'turf' ? MAT.turf : MAT.dirt, 0.06));
    const f = frameOf(p.ring), L = f.u1 - f.u0, D = f.v1 - f.v0;
    if (L > 40 && D > 22 && p.surface !== 'track' && !(A && p.auto)) addPitchDetails(group, f, !A);
  }

  // 도로: 보도 → 아스팔트 → 중앙 노란선
  const walks = ribbon(d.city.roads, r => r.w >= 6 ? r.w + 4 : 0, 0.05);
  const roads = ribbon(d.city.roads, r => r.w, 0.07);
  const lines = ribbon(d.city.roads, r => r.w >= 12 ? 0.35 : 0, 0.09);
  if (!A) for (const [g, m] of [[walks, MAT.walk], [roads, MAT.road], [lines, MAT.yellow]]) { const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; group.add(mesh); }

  // 동네 건물 (부술 수 없음, 충돌만)
  const geos = { apt: [], office: [], house: [] };
  let k = 0;
  for (const b of d.city.buildings) {
    const h = b.levels * FLOOR[b.type];
    let g;
    try {
      g = new THREE.ExtrudeGeometry(new THREE.Shape(b.ring.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: h, bevelEnabled: false });
    } catch (e) { continue; }
    g.rotateX(-Math.PI / 2);
    const col = C(TINT[b.type][k++ % 5]), n = g.attributes.position.count, ca = new Float32Array(n * 3), ra = new Float32Array(n * 3).fill(-1);
    for (let i = 0; i < n; i++) { ca[i * 3] = col.r; ca[i * 3 + 1] = col.g; ca[i * 3 + 2] = col.b; }
    if (b.roofColor) for (let i = 0; i < n; i++) { ra[i * 3] = b.roofColor[0]; ra[i * 3 + 1] = b.roofColor[1]; ra[i * 3 + 2] = b.roofColor[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    g.setAttribute('roof', new THREE.BufferAttribute(ra, 3));
    geos[b.type].push(g);
    const pts = []; for (const [x, z] of b.ring) pts.push(x, 0, z, x, h, z);
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
    if (desc) S.cityCols.add(world.createCollider(desc.setFriction(0.8), cb).handle);
  }
  for (const o of cityNoAO) { const i = noAO.indexOf(o); if (i >= 0) noAO.splice(i, 1); }
  cityNoAO.length = 0;
  for (const t of Object.keys(geos)) {
    if (!geos[t].length) continue;
    const m = new THREE.Mesh(mergeGeometries(geos[t]), MAT[t]);
    m.castShadow = m.receiveShadow = true; group.add(m);
    noAO.push(m); cityNoAO.push(m);
    geos[t].forEach(g => g.dispose());
  }

  // 나무가 설 수 있는 칸 (건물·도로 위는 안 됨)
  const G = 3, N = 320, occ = new Uint8Array(N * N), cell = (x, z) => { const i = Math.floor(x / G) + N / 2, j = Math.floor(z / G) + N / 2; return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
  const mark = (ring, pad) => {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let x = x0 - pad; x <= x1 + pad; x += G) for (let z = z0 - pad; z <= z1 + pad; z += G) {
      if (inside(ring, x, z) || pad > 0 && ring.some((p, i) => segDist(x, z, p[0], p[1], ring[(i + 1) % ring.length][0], ring[(i + 1) % ring.length][1]) < pad)) { const c = cell(x, z); if (c >= 0) occ[c] = 1; }
    }
  };
  for (const b of d.city.buildings) mark(b.ring, 1.5);
  for (const b of d.buildings) mark(b.ring, 3);
  for (const p of d.pitches) mark(p.ring, 1);
  for (const r of d.city.roads) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s <= L; s += 2) {
      const x = a[0] + (b[0] - a[0]) * s / L, z = a[1] + (b[1] - a[1]) * s / L;
      for (let ox = -r.w / 2 - 1; ox <= r.w / 2 + 1; ox += G) for (let oz = -r.w / 2 - 1; oz <= r.w / 2 + 1; oz += G) { const c = cell(x + ox, z + oz); if (c >= 0) occ[c] = 1; }
    }
  }
  const spots = [];
  const tryTree = (x, z) => { const c = cell(x, z); if (c >= 0 && !occ[c]) { occ[c] = 2; spots.push([x, z]); } };
  for (const [x, z] of d.city.trees) tryTree(x, z);
  for (const r of d.city.roads) {
    if (r.w < 6) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, off = r.w / 2 + 3.2;
      for (let s = 4; s < L; s += 10 + Math.random() * 3) for (const sd of [-1, 1]) tryTree(a[0] + ux * s - uz * off * sd, a[1] + uz * s + ux * off * sd);
    }
  }
  for (const r of d.site) {
    const sg = polyArea(r) > 0 ? 1 : -1;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ix = sg > 0 ? -uz : uz, iz = sg > 0 ? ux : -ux;
      for (let s = 3; s < L; s += 7 + Math.random() * 2) tryTree(a[0] + ux * s + ix * 3.5, a[1] + uz * s + iz * 3.5);
    }
  }
  for (const p of d.city.parks) {
    const area = Math.abs(polyArea(p)), n = Math.min(80, area / 140);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) { const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0); if (inside(p, x, z)) { tryTree(x, z); i++; } }
  }
  spots.length = Math.min(spots.length, 2600);
  TREES = spots.map(([x, z]) => ({ x, z, s: 0.75 + Math.random() * 0.6, ry: Math.random() * 6.28, fall: null }));
  treeHash = new Map();
  TREES.forEach((t, i) => { const key = Math.floor(t.x / 10) * 10007 + Math.floor(t.z / 10); let a = treeHash.get(key); if (!a) treeHash.set(key, a = []); a.push(i); });
  const tg = new THREE.CylinderGeometry(0.2, 0.32, 3.4, 6); tg.translate(0, 1.7, 0);
  const n = Math.max(1, TREES.length);
  trunkMesh = new THREE.InstancedMesh(tg, MAT.trunk, n);
  crownMesh = new THREE.InstancedMesh(crownGeo(), MAT.crown, n);
  const greens = [0x5f8a3e, 0x4f7d39, 0x6e9646, 0x7a9a4a, 0x48733a];
  TREES.forEach((t, i) => { setTree(i); crownMesh.setColorAt(i, C(greens[i % 5]).multiplyScalar(0.85 + Math.random() * 0.25)); });
  for (const m of [trunkMesh, crownMesh]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }

  // 울타리
  const fpos = [], fuv = [], fidx = [];
  const posts = [], hedges = [];
  d.site.forEach((r, ri) => { const sg = polyArea(r) > 0 ? 1 : -1; for (let i = 0; i < r.length; i++) {
    if (d.fenceOff && d.fenceOff.has(`${ri}:${i}`)) continue;
    const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ix = sg > 0 ? -(b[1] - a[1]) / (L || 1) : (b[1] - a[1]) / (L || 1), iz = sg > 0 ? (b[0] - a[0]) / (L || 1) : -(b[0] - a[0]) / (L || 1);
    const nseg = Math.max(1, Math.round(L / 2.5));
    for (let s = 0; s < nseg; s++) {
      const t0 = s / nseg, t1 = (s + 1) / nseg;
      const x0 = a[0] + (b[0] - a[0]) * t0, z0 = a[1] + (b[1] - a[1]) * t0, x1 = a[0] + (b[0] - a[0]) * t1, z1 = a[1] + (b[1] - a[1]) * t1;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      if (d.buildings.some(bd => inside(bd.ring, mx, mz))) continue;
      if (d.gate && Math.hypot(mx - d.gate.x, mz - d.gate.z) < d.gate.w / 2 + 2) continue;
      const vi = fpos.length / 3, len = Math.hypot(x1 - x0, z1 - z0) / 2;
      fpos.push(x0, 0, z0, x1, 0, z1, x0, 2, z0, x1, 2, z1); fuv.push(0, 0, len, 0, 0, 1, len, 1);
      fidx.push(vi, vi + 1, vi + 2, vi + 2, vi + 1, vi + 3);
      posts.push([x0, z0]);
      hedges.push([mx + ix * 0.9, mz + iz * 0.9, Math.atan2(-(z1 - z0), x1 - x0), len * 2]);
    }
  } });
  if (hedges.length) {
    // 담장 안쪽 낮은 화단 울타리(생울타리)
    const hm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), MAT.hedge, hedges.length);
    const q = new THREE.Quaternion();
    hedges.forEach(([x, z, a, l], i) => { q.setFromAxisAngle(UP, a); TM.compose(TP.set(x, 0.5, z), q, TS.set(l + 0.05, 1, 0.9)); hm.setMatrixAt(i, TM); hm.setColorAt(i, C(0x3f6f35).multiplyScalar(0.85 + Math.random() * 0.25)); });
    hm.castShadow = hm.receiveShadow = true; group.add(hm);
  }
  addParking(d, group, world);
  if (fpos.length) {
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2)); fg.setIndex(fidx); fg.computeVertexNormals();
    const fm = new THREE.Mesh(fg, MAT.fence); fm.castShadow = true; group.add(fm);
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6).translate(0, 1.1, 0), MAT.post, posts.length);
    posts.forEach(([x, z], i) => pm.setMatrixAt(i, TM.makeTranslation(x, 0, z))); pm.castShadow = true; group.add(pm);
  }
}

/* ---------- 주차장: 주차선 + 차 (차는 물리로 날아감) ---------- */
let carGeo = null;
function makeCarGeo() {
  const parts = [], col = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), cc = C(c); for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.toNonIndexed ? g : g; };
  const body = new THREE.BoxGeometry(1.8, 0.75, 4.4); body.translate(0, -0.15, 0); parts.push(col(body.toNonIndexed(), 0xffffff));
  const cab = new THREE.BoxGeometry(1.6, 0.6, 2.3); cab.translate(0, 0.5, -0.25); parts.push(col(cab.toNonIndexed(), 0x26323c));
  for (const [x, z] of [[-0.9, 1.4], [0.9, 1.4], [-0.9, -1.4], [0.9, -1.4]]) { const w = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12); w.rotateZ(Math.PI / 2); w.translate(x, -0.42, z); parts.push(col(w.toNonIndexed(), 0x111111)); }
  for (const g of parts) g.deleteAttribute('uv');
  return mergeGeometries(parts);
}
function addParking(d, group, world) {
  S.W.cars = [];
  if (!d.parking || !d.parking.length) return;
  carGeo = carGeo || makeCarGeo();
  const lines = [];
  let count = 0;
  for (const ring of d.parking) {
    const f = frameOf(ring), L = f.u1 - f.u0, D = f.v1 - f.v0;
    if (L < 6 || D < 5) continue;
    const rows = D >= 16 ? [[f.v0 + 2.6, 1], [f.v1 - 2.6, -1], ...(D >= 26 ? [[(f.v0 + f.v1) / 2 - 2.6, -1], [(f.v0 + f.v1) / 2 + 2.6, 1]] : [])] : [[(f.v0 + f.v1) / 2, 1]];
    for (const [v, dir] of rows) {
      const n = Math.floor((L - 2) / 2.6);
      for (let k = 0; k <= n; k++) {
        const u = f.u0 + 1 + k * 2.6;
        lines.push({ pts: [xz(f, u, v - 2.5), xz(f, u, v + 2.5)] });
        if (k === n || Math.random() > 0.72 || count >= 60) continue;
        const [x, z] = xz(f, u + 1.3, v);
        if (!inside(ring, x, z)) continue;
        const yaw = Math.atan2(-f.s, f.c) + (dir > 0 ? Math.PI : 0) + (Math.random() - 0.5) * 0.08;
        const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
        const mesh = new THREE.Mesh(carGeo, MAT.car[Math.floor(Math.random() * MAT.car.length)]); mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.position.set(x, 0.72, z); mesh.quaternion.copy(q); group.add(mesh);
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.72, z).setRotation(q).setCanSleep(true));
        world.createCollider(RAPIER.ColliderDesc.cuboid(0.9, 0.55, 2.2).setDensity(0.35).setFriction(0.7).setRestitution(0.15), body);
        body.sleep();
        S.W.cars.push({ body, mesh });
        count++;
      }
    }
  }
  if (lines.length) group.add(new THREE.Mesh(ribbon(lines, () => 0.15, 0.1), MAT.stall));
}

function addPitchDetails(group, f, lines = true) {
  const L = f.u1 - f.u0, D = f.v1 - f.v0, um = (f.u0 + f.u1) / 2, vm = (f.v0 + f.v1) / 2;
  // 흰 선
  const ins = 2.5, line = [[f.u0 + ins, f.v0 + ins], [f.u1 - ins, f.v0 + ins], [f.u1 - ins, f.v1 - ins], [f.u0 + ins, f.v1 - ins], [f.u0 + ins, f.v0 + ins]].map(([u, v]) => xz(f, u, v));
  const center = [[um, f.v0 + ins], [um, f.v1 - ins]].map(([u, v]) => xz(f, u, v));
  const circ = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, r = Math.min(9, D * 0.18); circ.push(xz(f, um + Math.cos(a) * r, vm + Math.sin(a) * r)); }
  if (lines) group.add(new THREE.Mesh(ribbon([{ pts: line }, { pts: center }, { pts: circ }], () => 0.18, 0.09), MAT.chalk));
  // 골대
  for (const side of [0, 1]) {
    const g = goal();
    const [x, z] = xz(f, side ? f.u1 - ins : f.u0 + ins, vm);
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(-f.s, f.c) + (side ? Math.PI : 0);
    group.add(g);
  }
}
function goal() {
  const g = new THREE.Group(), W = 7.32, H = 2.44, Dp = 2;
  const bar = (len) => new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 8), MAT.goal);
  for (const s of [-1, 1]) { const p = bar(H); p.position.set(0, H / 2, s * W / 2); g.add(p); const bp = bar(Math.hypot(Dp, H)); bp.position.set(-Dp / 2, H / 2, s * W / 2); bp.rotation.z = -Math.atan2(Dp, H); g.add(bp); }
  const cb = bar(W); cb.rotation.x = Math.PI / 2; cb.position.set(0, H, 0); g.add(cb);
  const bb = bar(W); bb.rotation.x = Math.PI / 2; bb.position.set(-Dp, 0.05, 0); g.add(bb);
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.Float32BufferAttribute([0, H, -W / 2, 0, H, W / 2, -Dp, 0, -W / 2, -Dp, 0, W / 2], 3));
  ng.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1.6, 3.6, 1.6, 0, 0, 3.6, 0], 2));
  ng.setIndex([0, 2, 1, 1, 2, 3]); ng.computeVertexNormals();
  g.add(new THREE.Mesh(ng, MAT.net));
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(-Dp, 0), new THREE.Vector2(0, H)]);
    const side = new THREE.Mesh(new THREE.ShapeGeometry(sh), MAT.net); side.position.z = s * W / 2; g.add(side);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
