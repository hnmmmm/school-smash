// 캔버스로 그리는 재질 텍스처 (벽돌, 창문, 지붕, 바닥…) 와 블록용 셰이더
import * as THREE from 'three';
import { renderer } from './engine.js?v=20261205015818';

const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
function cv(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO;
  return t;
}
function grain(g, w, h, amt) {
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
}
function blotch(g, w, h, n, col, rmax, alpha) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = Math.random() * rmax;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col.replace('A', alpha * Math.random())); gr.addColorStop(1, col.replace('A', 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

// 벽돌: 2.04m 정사각, 24단, 단마다 8장
function brick() {
  const [c, g] = cv(512), [b, bg] = cv(512);
  g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, 512, 512);
  bg.fillStyle = '#202020'; bg.fillRect(0, 0, 512, 512);
  const ch = 512 / 24;
  for (let r = 0; r < 24; r++) {
    const off = (r % 2) * 32;
    for (let k = -1; k < 9; k++) {
      const x = k * 64 + off, y = r * ch;
      const t = Math.random(), base = [172 + t * 40, 82 + t * 30, 58 + t * 22];
      if (Math.random() < 0.12) base.forEach((v, i) => base[i] = v * 0.78);
      g.fillStyle = `rgb(${base.map(Math.round).join(',')})`;
      g.fillRect(x + 2, y + 2, 60, ch - 3.5);
      bg.fillStyle = `rgb(${200 + Math.random() * 40|0},${200 + Math.random() * 40|0},${200 + Math.random() * 40|0})`;
      bg.fillRect(x + 2, y + 2, 60, ch - 3.5);
    }
  }
  grain(g, 512, 512, 26); grain(bg, 512, 512, 30);
  return [tex(c), tex(b, false)];
}
// 페인트 마감 콘크리트: 4m, 1m마다 옅은 줄눈
function render() {
  const [c, g] = cv(512);
  g.fillStyle = '#f1ede6'; g.fillRect(0, 0, 512, 512);
  blotch(g, 512, 512, 40, 'rgba(160,150,135,A)', 90, 0.12);
  g.strokeStyle = 'rgba(120,110,100,.25)'; g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke(); }
  grain(g, 512, 512, 14);
  return tex(c);
}
// 금속 패널: 2m, 50cm 세로 이음
function panel() {
  const [c, g] = cv(256);
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#c9ccd1'); gr.addColorStop(1, '#aeb2b8');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(30,30,35,.55)'; g.fillRect(i * 64, 0, 2, 256); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(i * 64 + 2, 0, 1, 256); }
  g.fillStyle = 'rgba(30,30,35,.4)'; g.fillRect(0, 127, 256, 2);
  grain(g, 256, 256, 10);
  return tex(c);
}
function concrete() {
  const [c, g] = cv(256);
  g.fillStyle = '#bdb7ad'; g.fillRect(0, 0, 256, 256);
  blotch(g, 256, 256, 30, 'rgba(90,85,78,A)', 50, 0.18);
  grain(g, 256, 256, 30);
  return tex(c);
}
// 평지붕 방수 페인트: 6m
function roof() {
  const [c, g] = cv(512);
  g.fillStyle = '#d3dbd2'; g.fillRect(0, 0, 512, 512);
  blotch(g, 512, 512, 60, 'rgba(90,100,90,A)', 70, 0.2);
  g.strokeStyle = 'rgba(60,70,60,.3)'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke(); g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.stroke(); }
  grain(g, 512, 512, 18);
  return tex(c);
}
// 체육관 금속 지붕: 2m, 40cm 골
function metalRoof() {
  const [c, g] = cv(256);
  for (let x = 0; x < 256; x++) {
    const f = (x % 51.2) / 51.2, v = f < 0.12 ? 245 : f < 0.2 ? 150 : 205 - f * 25;
    g.fillStyle = `rgb(${v},${v + 2},${v + 5})`; g.fillRect(x, 0, 1, 256);
  }
  grain(g, 256, 256, 8);
  return tex(c);
}
// 창문 4종 아틀라스 (0 블라인드, 1 커튼월 유리, 2 불 켜진 교실, 3 커튼)
function windows() {
  const [c, g] = cv(512), [e, ge] = cv(512);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, 512, 512);
  const pos = [[0, 256], [256, 256], [0, 0], [256, 0]];
  pos.forEach(([ox, oy], v) => {
    const sky = g.createLinearGradient(0, oy, 0, oy + 256);
    if (v === 1) { sky.addColorStop(0, '#9fc3dc'); sky.addColorStop(0.5, '#3f6584'); sky.addColorStop(1, '#1d3448'); }
    else if (v === 2) { sky.addColorStop(0, '#f6d9a8'); sky.addColorStop(1, '#a8794c'); }
    else { sky.addColorStop(0, '#c4dbea'); sky.addColorStop(0.55, '#6f8ea4'); sky.addColorStop(1, '#3a4e5e'); }
    g.fillStyle = sky; g.fillRect(ox, oy, 256, 256);
    if (v === 0) { for (let y = 20; y < 110; y += 7) { g.fillStyle = 'rgba(235,235,228,.85)'; g.fillRect(ox + 12, oy + y, 232, 4); } }
    if (v === 2) {
      g.fillStyle = 'rgba(255,250,235,.9)'; g.fillRect(ox + 40, oy + 26, 176, 8);
      g.fillStyle = 'rgba(90,60,40,.5)'; g.fillRect(ox + 20, oy + 180, 216, 50);
      const eg = ge.createLinearGradient(0, oy, 0, oy + 256); eg.addColorStop(0, '#ffcf8a'); eg.addColorStop(1, '#6b4422');
      ge.fillStyle = eg; ge.fillRect(ox + 14, oy + 14, 228, 228);
    }
    if (v === 3) {
      g.fillStyle = 'rgba(240,226,200,.95)'; g.fillRect(ox + 12, oy + 12, 60, 232); g.fillRect(ox + 184, oy + 12, 60, 232);
      g.fillStyle = 'rgba(0,0,0,.12)'; for (let x = 0; x < 60; x += 10) { g.fillRect(ox + 12 + x, oy + 12, 3, 232); g.fillRect(ox + 184 + x, oy + 12, 3, 232); }
    }
    // 반사 줄
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.beginPath(); g.moveTo(ox + 40, oy + 256); g.lineTo(ox + 110, oy); g.lineTo(ox + 150, oy); g.lineTo(ox + 80, oy + 256); g.fill();
    // 창틀
    const fc = v === 1 ? '#8d959d' : '#30353b', fw = v === 1 ? 6 : 13;
    g.fillStyle = fc; ge.fillStyle = '#000';
    for (const [x, y, w, h] of [[0, 0, 256, fw], [0, 256 - fw, 256, fw], [0, 0, fw, 256], [256 - fw, 0, fw, 256], [124, 0, 8, 256], [0, 82, 256, 7]]) {
      g.fillRect(ox + x, oy + y, w, h); ge.fillRect(ox + x, oy + y, w, h);
    }
  });
  const t = tex(c), te = tex(e);
  t.wrapS = t.wrapT = te.wrapS = te.wrapT = THREE.ClampToEdgeWrapping;
  return [t, te];
}
function ground(base, spots, tile) {
  const [c, g] = cv(512);
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (const [col, n, r, a] of spots) blotch(g, 512, 512, n, col, r, a);
  grain(g, 512, 512, 22);
  const t = tex(c); t.repeat.set(1 / tile, 1 / tile); return t;
}
function asphalt() {
  const [c, g] = cv(256);
  g.fillStyle = '#45474b'; g.fillRect(0, 0, 256, 256);
  blotch(g, 256, 256, 30, 'rgba(20,20,22,A)', 40, 0.3);
  grain(g, 256, 256, 40);
  const t = tex(c); t.repeat.set(1 / 5, 1 / 5); return t;
}
function pavers() {
  const [c, g] = cv(256);
  g.fillStyle = '#9d9890'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = 175 + Math.random() * 30; g.fillStyle = `rgb(${v},${v - 4},${v - 10})`; g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
  }
  grain(g, 256, 256, 18);
  const t = tex(c); t.repeat.set(1 / 2.4, 1 / 2.4); return t;
}
function fence() {
  const [c, g] = cv(128);
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = '#2f6b3d'; g.lineWidth = 3;
  for (let i = -128; i < 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke(); g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); }
  g.fillStyle = '#285c34'; g.fillRect(0, 0, 128, 6); g.fillRect(0, 122, 128, 6);
  return tex(c);
}
function net() {
  const [c, g] = cv(64);
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2;
  for (let i = 0; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(64, i); g.stroke(); }
  return tex(c);
}
function swirl() {
  const [c, g] = cv(256);
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const y = Math.random() * 256, x = Math.random() * 256, w = 30 + Math.random() * 120, a = Math.random() * 0.5;
    g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(x, y, w, 2 + Math.random() * 6); g.fillRect(x - 256, y, w, 2 + Math.random() * 6);
  }
  const t = tex(c, false); return t;
}
function radial(stops) {
  const [c, g] = cv(256), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return tex(c);
}

const [BR, BRB] = brick();
const [WIN, WINE] = windows();
export const T = {
  brick: BR, brickBump: BRB, render: render(), panel: panel(), concrete: concrete(), roof: roof(), metalRoof: metalRoof(),
  win: WIN, winE: WINE,
  grass: ground('#7f8c62', [['rgba(70,90,50,A)', 120, 60, 0.35], ['rgba(150,140,100,A)', 60, 50, 0.25]], 14),
  park: ground('#6f9450', [['rgba(50,90,40,A)', 120, 50, 0.35], ['rgba(140,160,90,A)', 60, 40, 0.25]], 10),
  dirt: ground('#c9ab7e', [['rgba(140,110,70,A)', 90, 50, 0.3], ['rgba(230,210,170,A)', 60, 40, 0.3]], 10),
  track: ground('#b4553e', [['rgba(120,40,30,A)', 60, 40, 0.3]], 6),
  turf: ground('#4f9554', [['rgba(40,90,40,A)', 80, 40, 0.3]], 6),
  asphalt: asphalt(), pavers: pavers(), fence: fence(), net: net(), swirl: swirl(),
  disk: radial([[0, 'rgba(0,0,0,0)'], [0.32, 'rgba(0,0,0,0)'], [0.36, 'rgba(255,240,210,1)'], [0.5, 'rgba(255,150,60,.85)'], [0.75, 'rgba(160,60,20,.35)'], [1, 'rgba(0,0,0,0)']]),
  glow: radial([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]),
};

// 블록 셰이더: 블록의 실제 크기(미터)로 텍스처를 입혀서 벽돌이 늘어나지 않게 하고,
// aOff로 이웃 블록과 무늬가 이어지게 한다
export function boxMapped(mat, tile) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTile = { value: 1 / tile };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aOff;\nuniform float uTile;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 bsc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 blp = position * bsc; vec3 ban = abs(normal);
        vec2 buv = ban.x > 0.5 ? vec2(blp.z, blp.y) : (ban.y > 0.5 ? vec2(blp.x, blp.z) : vec2(blp.x, blp.y));
        buv = (buv + aOff) * uTile;
        #ifdef USE_MAP
        vMapUv = buv;
        #endif
        #ifdef USE_BUMPMAP
        vBumpMapUv = buv;
        #endif`);
  };
  mat.customProgramCacheKey = () => 'boxMapped';
  return mat;
}
// 창문 블록: 블록 하나가 창 하나. aVar로 아틀라스의 네 종류 중 하나를 고른다
export function windowMapped(mat) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aVar;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 wuv = clamp(uv, 0.01, 0.99) * 0.5 + vec2(mod(aVar, 2.0), floor(aVar / 2.0)) * 0.5;
        #ifdef USE_MAP
        vMapUv = wuv;
        #endif
        #ifdef USE_EMISSIVEMAP
        vEmissiveMapUv = wuv;
        #endif`);
  };
  mat.customProgramCacheKey = () => 'windowMapped';
  return mat;
}
// 카메라가 바라보는 점 (main.js가 매 프레임 갱신)
export const camTarget = { value: new THREE.Vector3() };
// 주변 건물 셰이더: 세계 좌표로 층과 창문을 그린다 (텍스처 없이 어느 거리에서나 선명)
export function facade(mat, o) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uTarget: camTarget, uPer: { value: o.per }, uFloor: { value: o.floor }, uWx: { value: o.wx }, uWy0: { value: o.wy0 }, uWy1: { value: o.wy1 }, uSeed: { value: o.seed } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; attribute vec3 roof; varying vec3 vRoof;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * normal); vRoof = roof;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying vec3 vRoof; uniform float uPer, uFloor, uWx, uWy0, uWy1, uSeed; uniform vec3 uTarget;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // 카메라와 학교 사이를 가리는 동네 건물은 잘라내서 학교가 보이게 한다
        {
          vec3 ab = uTarget - cameraPosition; float L = max(length(ab), 1.0); vec3 dir = ab / L;
          vec3 ap = vWP - cameraPosition; float t = dot(ap, dir);
          if (t > 0.0 && t < L * 0.8 && length(ap - dir * t) < 30.0 + t * 0.15) discard;
          if (length(ap) < 30.0) discard;
        }
        float fWin = 0.0, fLit = 0.0;
        if (abs(vWN.y) < 0.5) {
          vec2 tn = normalize(vec2(-vWN.z, vWN.x));
          vec2 cell = vec2(dot(vWP.xz, tn) / uPer, vWP.y / uFloor);
          vec2 f = fract(cell);
          float w = step(uWx, f.x) * step(f.x, 1.0 - uWx) * step(uWy0, f.y) * step(f.y, uWy1) * step(0.6, cell.y);
          float h = fract(sin(dot(floor(cell), vec2(12.9898, 78.233)) + uSeed) * 43758.5453);
          vec3 gl = mix(vec3(0.09, 0.13, 0.18), vec3(0.45, 0.56, 0.66), clamp((f.y - uWy0) / (uWy1 - uWy0), 0.0, 1.0) * 0.55 + h * 0.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, gl, w);
          diffuseColor.rgb *= 1.0 - step(f.y, 0.05) * 0.15;
          fWin = w; fLit = w * step(0.88, h);
        } else { diffuseColor.rgb = vRoof.x >= 0.0 ? vRoof : diffuseColor.rgb * 0.72; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, fWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fLit * vec3(1.0, 0.72, 0.42) * 0.9;');
  };
  mat.customProgramCacheKey = () => 'facade' + o.seed;
  return mat;
}
