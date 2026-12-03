// 렌더러, 하늘, 조명, 후처리(앰비언트 오클루전, 블룸), 그래픽 품질
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const canvas = document.getElementById('c');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(48, 1, 1, 9000);
export const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.485;
controls.minDistance = 8;
controls.maxDistance = 900;
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

// 하늘: 늦은 오후의 따뜻한 햇빛
export const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(64), THREE.MathUtils.degToRad(215));
function makeSky(scale) {
  const s = new Sky(); s.scale.setScalar(scale);
  const u = s.material.uniforms;
  u.turbidity.value = 3.2; u.rayleigh.value = 1.3; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.86;
  u.sunPosition.value.copy(sunDir);
  return s;
}
scene.add(makeSky(7000));
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(); envScene.add(makeSky(1000));
scene.environment = pmrem.fromScene(envScene, 0, 1, 3000).texture;
scene.environmentIntensity = 0.6;
scene.fog = new THREE.Fog(0xc8d5df, 450, 2800);

export const sun = new THREE.DirectionalLight(0xffdcb0, 3.4);
sun.castShadow = true;
sun.shadow.bias = -0.0002;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xc4dcff, 0x7d6c55, 0.6));

export function frame(R, topH) {
  controls.target.set(0, topH * 0.35, 0);
  camera.position.set(R * 0.95, R * 0.62 + topH, R * 1.2);
  controls.update();
  sun.target.position.set(0, 0, 0);
  sun.position.copy(sunDir).multiplyScalar(R * 3);
  const c = sun.shadow.camera, e = R * 1.5;
  c.left = c.bottom = -e; c.right = c.top = e; c.near = 1; c.far = R * 7;
  c.updateProjectionMatrix();
}

// 그래픽 품질
export const QUALITY = {
  high: { label: '높음', pr: 1.5, shadow: 4096, ao: true, bloom: true, msaa: 4 },
  mid: { label: '보통', pr: 1, shadow: 2048, ao: false, bloom: true, msaa: 2 },
  low: { label: '낮음', pr: 0.85, shadow: 0, ao: false, bloom: false, msaa: 0 },
};
export const Q = { name: 'high', cur: QUALITY.high };
export const noAO = [];
let composer = null;
function buildComposer() {
  if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); composer = null; }
  const q = Q.cur;
  if (!q.ao && !q.bloom) return;
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples: q.msaa });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  if (q.ao) {
    const ao = new GTAOPass(scene, camera, sz.x >> 1, sz.y >> 1);
    // 먼지·불꽃 입자는 AO 계산에서 뺀다 (겹치면 아주 느려짐)
    const r0 = ao.render.bind(ao);
    ao.render = (...a) => { for (const o of noAO) o.visible = false; r0(...a); for (const o of noAO) o.visible = true; };
    ao.blendIntensity = 0.85;
    ao.updateGtaoMaterial({ radius: 1.8, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12, distanceFallOff: 1 });
    composer.addPass(ao);
  }
  if (q.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(sz.x / 2, sz.y / 2), 0.35, 0.45, 0.92));
  composer.addPass(new OutputPass());
}
export function setQuality(name) {
  Q.name = name; Q.cur = QUALITY[name];
  try { localStorage.setItem('ss-quality', name); } catch (e) {}
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.cur.pr));
  if (Q.cur.shadow) {
    sun.castShadow = true;
    if (sun.shadow.mapSize.x !== Q.cur.shadow) {
      sun.shadow.mapSize.set(Q.cur.shadow, Q.cur.shadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  } else sun.castShadow = false;
  fit();
}
export function fit() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  buildComposer();
}
let rt = 0;
addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fit, 120); });
export function render() {
  if (composer) composer.render(); else renderer.render(scene, camera);
}
let saved = 'high';
try { saved = localStorage.getItem('ss-quality') || 'high'; } catch (e) {}
setQuality(QUALITY[saved] ? saved : 'high');
