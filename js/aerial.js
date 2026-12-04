// 브이월드 항공사진(위성영상) 타일을 이어 붙여서 학교와 동네 바닥에 깐다.
// 사진에서 건물 자리의 색을 뽑아 지붕 색으로도 쓴다.
import { getKey } from './vworld.js?v=20261205015818';

function tileXY(la, lo, z) {
  const n = 2 ** z, r = la * Math.PI / 180;
  return [Math.floor((lo + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)];
}
const tileLon = (x, z) => x / 2 ** z * 360 - 180;
const tileLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
function img(url, ms = 12000) {
  return new Promise(res => {
    const i = new Image(); i.crossOrigin = 'anonymous';
    const t = setTimeout(() => { i.src = ''; res(null); }, ms);
    i.onload = () => { clearTimeout(t); res(i); };
    i.onerror = () => { clearTimeout(t); res(null); };
    i.src = url;
  });
}
// 중심(la, lo)에서 반경 half(m)를 덮는 z 레벨 타일 묶음 → 캔버스 하나
async function layer(la, lo, z, half, fromLL, key, onProgress) {
  const mPerDeg = 111320, dLa = half / 110540, dLo = half / (mPerDeg * Math.cos(la * Math.PI / 180));
  const [x0, y0] = tileXY(la + dLa, lo - dLo, z), [x1, y1] = tileXY(la - dLa, lo + dLo, z);
  const nx = x1 - x0 + 1, ny = y1 - y0 + 1;
  const cv = document.createElement('canvas'); cv.width = nx * 256; cv.height = ny * 256;
  const g = cv.getContext('2d'); g.fillStyle = '#7d8a6a'; g.fillRect(0, 0, cv.width, cv.height);
  let ok = 0, done = 0;
  const jobs = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    jobs.push(img(`https://api.vworld.kr/req/wmts/1.0.0/${key}/Satellite/${z}/${ty}/${tx}.jpeg`).then(im => {
      done++; onProgress && onProgress(done, nx * ny);
      if (im) { g.drawImage(im, (tx - x0) * 256, (ty - y0) * 256); ok++; }
    }));
  }
  await Promise.all(jobs);
  if (ok < nx * ny * 0.5) return null;
  const [xw, zn] = fromLL(tileLat(y0, z), tileLon(x0, z)), [xe, zs] = fromLL(tileLat(y1 + 1, z), tileLon(x1 + 1, z));
  return { canvas: cv, xw, xe, zn, zs, data: g.getImageData(0, 0, cv.width, cv.height).data };
}
function sample(L, x, z) {
  if (!L) return null;
  const W = L.canvas.width, H = L.canvas.height;
  const u = Math.round((x - L.xw) / (L.xe - L.xw) * W), v = Math.round((z - L.zn) / (L.zs - L.zn) * H);
  if (u < 2 || v < 2 || u >= W - 2 || v >= H - 2) return null;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const k = ((v + dy) * W + (u + dx)) * 4; r += L.data[k]; gg += L.data[k + 1]; b += L.data[k + 2]; n++; }
  return [r / n, gg / n, b / n];
}
// 지붕 색: 건물 안쪽 여러 점의 색 중 밝기 가운데 값들의 평균 (그림자·난간 같은 튀는 색 제외)
function roofColor(layers, ring) {
  let cx = 0, cz = 0; for (const [x, z] of ring) { cx += x; cz += z; } cx /= ring.length; cz /= ring.length;
  const pts = [[cx, cz]];
  for (const [x, z] of ring) for (const t of [0.35, 0.6]) pts.push([cx + (x - cx) * t, cz + (z - cz) * t]);
  const cols = [];
  for (const [x, z] of pts) { const c = sample(layers[0], x, z) || sample(layers[1], x, z); if (c) cols.push(c); }
  if (cols.length < 3) return null;
  cols.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  const mid = cols.slice(Math.floor(cols.length * 0.25), Math.ceil(cols.length * 0.8));
  const avg = [0, 1, 2].map(i => mid.reduce((s, c) => s + c[i], 0) / mid.length);
  // 사진은 실제보다 탁하게 나오니 조금 밝고 선명하게
  const m = (avg[0] + avg[1] + avg[2]) / 3;
  return avg.map(v => Math.max(0, Math.min(255, m + (v - m) * 1.35 + 12)) / 255);
}
export async function loadAerial(d, onProgress) {
  if (!d.toLL || !d.fromLL) return null;
  const key = getKey(); if (!key) return null;
  const [la, lo] = d.toLL(0, 0);
  let n = 0, tot = 0;
  const prog = () => onProgress && onProgress(n, tot);
  const inner = layer(la, lo, 19, Math.min(260, d.radius + 90), d.fromLL, key, (a, b) => { n = a; tot = Math.max(tot, b); prog(); });
  const outer = layer(la, lo, 17, 720, d.fromLL, key, () => {});
  const [I, O] = await Promise.all([inner, outer]);
  if (!I && !O) return null;
  const layers = [I, O];
  for (const b of d.buildings) b.roofColor = roofColor(layers, b.ring);
  for (const b of d.city.buildings) b.roofColor = roofColor(layers, b.ring);
  for (const L of layers) if (L) delete L.data;
  return { inner: I, outer: O };
}
