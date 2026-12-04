// 지도 데이터 가져오기 → 학교와 주변 동네 데이터로 바꾸기
// 학교 건물 정보가 없으면 부지 안에 학교를 자동으로 짓고, 주변 건물이 적으면 동네를 만들어 채운다
import { seeded, polyArea, inside, centroid, segDist, clamp } from './state.js?v=20261205015818';

const SCH = /^(school|university|college|kindergarten)$/;

/* ---------- 가져오기 ---------- */
async function osmApi(la, lo) {
  const d = 0.0036, e = d * 1.25;
  const r = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${lo - e},${la - d},${lo + e},${la + d}`, { signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error('osm api ' + r.status);
  const els = (await r.json()).elements, nodes = new Map(), ways = new Map(), out = [];
  for (const el of els) if (el.type === 'node') { nodes.set(el.id, el); if (el.tags) out.push(el); }
  for (const el of els) if (el.type === 'way') {
    const geometry = el.nodes.map(id => nodes.get(id)).filter(Boolean).map(n => ({ lat: n.lat, lon: n.lon }));
    ways.set(el.id, geometry); out.push({ ...el, geometry });
  }
  for (const el of els) if (el.type === 'relation')
    out.push({ ...el, members: el.members.map(m => m.type === 'way' && ways.has(m.ref) ? { ...m, geometry: ways.get(m.ref) } : m) });
  return out;
}
async function overpass(la, lo) {
  const d = 0.0036, e = d * 1.25, bb = `${la - d},${lo - e},${la + d},${lo + e}`;
  const q = `[out:json][timeout:25];(way(${bb})[building];way(${bb})[highway];way(${bb})[amenity];relation(${bb})[amenity];relation(${bb})[building];way(${bb})[leisure];way(${bb})[landuse];way(${bb})[natural];node(${bb})[natural=tree];);out geom;`;
  for (const url of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return (await r.json()).elements;
    } catch (err) {}
  }
  throw new Error('overpass');
}
export async function fetchArea(la, lo, msg) {
  try { return await osmApi(la, lo); } catch (e) {}
  msg && msg('다른 지도 서버에서 다시 찾는 중…');
  return overpass(la, lo);
}

/* ---------- 도형 ---------- */
function ringsOf(el) {
  if (el.type === 'way' && el.geometry && el.geometry.length > 2) return [el.geometry.map(g => [g.lat, g.lon])];
  if (el.type !== 'relation' || !el.members) return [];
  const segs = el.members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry && m.geometry.length > 1).map(m => m.geometry.map(g => [g.lat, g.lon]));
  const eq = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7, out = [];
  while (segs.length) {
    let cur = segs.shift();
    for (let guard = 0; guard < 500 && !eq(cur[0], cur[cur.length - 1]); guard++) {
      const end = cur[cur.length - 1], j = segs.findIndex(s => eq(s[0], end) || eq(s[s.length - 1], end));
      if (j < 0) break;
      const s = segs.splice(j, 1)[0];
      cur = cur.concat(eq(s[0], end) ? s.slice(1) : s.reverse().slice(1));
    }
    if (cur.length > 2) out.push(cur);
  }
  return out;
}
function projector(lat0, lon0) {
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180), kz = 110540;
  return {
    f: (la, lo) => [(lo - lon0) * kx, -(la - lat0) * kz],
    inv: (x, z) => [lat0 - z / kz, lon0 + x / kx],
  };
}
function clean(pts, closed = true) {
  let p = pts;
  if (closed && p.length > 1 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.3) p = p.slice(0, -1);
  return p.filter((q, i) => i === 0 || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 0.4);
}
// 가장 작은 회전 직사각형 (부지 안에 학교를 배치할 때 씀)
function obb(ring) {
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], phi = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(phi), s = Math.sin(phi);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of ring) { const u = x * c + z * s, v = -x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, c, s, u0, u1, v0, v1 };
  }
  if (best.u1 - best.u0 < best.v1 - best.v0) { // 긴 쪽을 u로
    const { c, s, u0, u1, v0, v1 } = best;
    best = { area: best.area, c: -s, s: c, u0: v0, u1: v1, v0: -u1, v1: -u0 };
  }
  return best;
}
const toXZ = (o, u, v) => [u * o.c - v * o.s, u * o.s + v * o.c];

/* ---------- 학교 건물 층수 ---------- */
function schoolLevels(t, area) {
  const lv = parseFloat(t['building:levels']), h = parseFloat(t.height);
  const gym = /gym|sports_hall|sports_centre/.test(t.building || '') || /체육관|강당|다목적/.test(t.name || '');
  if (lv > 0) return { levels: clamp(Math.round(lv), 1, 8), fh: gym && lv <= 2 ? 6 : 3.6, kind: gym ? 'gym' : 'b' };
  if (h > 0) return { levels: clamp(Math.round(h / 3.6), 1, 8), fh: 3.6, kind: gym ? 'gym' : 'b' };
  if (gym) return { levels: 1, fh: 9, kind: 'gym' };
  if (area < 90) return { levels: 1, fh: 3.4, kind: 'b' };
  if (t.building === 'school' || area > 500) return { levels: 4, fh: 3.6, kind: 'b' };
  return { levels: 3, fh: 3.6, kind: 'b' };
}
function cityLevels(t, area, rng) {
  const lv = parseFloat(t['building:levels']), h = parseFloat(t.height), b = t.building || 'yes';
  let levels;
  if (lv > 0) levels = lv;
  else if (h > 0) levels = h / 3;
  else if (/apartments|residential/.test(b) && area > 250) levels = 14 + Math.floor(rng() * 10);
  else if (/house|detached|semidetached|terrace|hut|shed|garage/.test(b)) levels = 2;
  else if (/commercial|retail|office|hotel/.test(b)) levels = 4 + Math.floor(rng() * 6);
  else if (/industrial|warehouse/.test(b)) levels = 2;
  else levels = area > 1200 ? 6 : area > 300 ? 4 : 2 + Math.floor(rng() * 2);
  levels = clamp(Math.round(levels), 1, 45);
  const type = levels >= 8 || /apartments/.test(b) ? 'apt' : /commercial|retail|office|hotel/.test(b) || levels >= 5 ? 'office' : 'house';
  return { levels, type };
}
const ROADW = { motorway: 22, trunk: 18, primary: 16, secondary: 13, tertiary: 10, residential: 7, unclassified: 7, living_street: 6, service: 4.5, pedestrian: 5, motorway_link: 8, trunk_link: 8, primary_link: 8, secondary_link: 7, tertiary_link: 6 };

/* ---------- 주변 동네 (지도 데이터) ---------- */
function cityFrom(els, P, siteRings, rng) {
  const city = { buildings: [], roads: [], trees: [], parks: [], parking: [] };
  const inSite = (x, z, m = 0) => siteRings.some(r => inside(r, x, z)) || (m > 0 && siteRings.some(r => r.some((p, i) => segDist(x, z, p[0], p[1], r[(i + 1) % r.length][0], r[(i + 1) % r.length][1]) < m)));
  for (const el of els) {
    const t = el.tags; if (!t) continue;
    if (el.type === 'node') { if (t.natural === 'tree') city.trees.push(P.f(el.lat, el.lon)); continue; }
    if (t.amenity === 'parking' && el.type !== 'node') {
      for (const r of ringsOf(el)) { const ring = clean(r.map(([a, b]) => P.f(a, b))); if (ring.length > 2) city.parking.push(ring); }
      continue;
    }
    if (t.highway && ROADW[t.highway] && el.geometry) {
      const pts = clean(el.geometry.map(g => P.f(g.lat, g.lon)), false);
      if (pts.length > 1) city.roads.push({ pts, w: ROADW[t.highway] * (t.lanes ? clamp(+t.lanes / 2, 0.7, 2) : 1) });
      continue;
    }
    if (/park|garden|pitch|playground/.test(t.leisure || '') || /grass|forest|recreation_ground|village_green|meadow/.test(t.landuse || '') || /wood|scrub|grassland/.test(t.natural || '')) {
      for (const r of ringsOf(el)) { const ring = clean(r.map(([a, b]) => P.f(a, b))); if (ring.length > 2 && !inSite(...centroid(ring))) city.parks.push(ring); }
      continue;
    }
    if (t.building && !SCH.test(t.amenity || '')) {
      for (const r of ringsOf(el)) {
        const ring = clean(r.map(([a, b]) => P.f(a, b))); if (ring.length < 3) continue;
        const area = Math.abs(polyArea(ring)); if (area < 20) continue;
        const [cx, cz] = centroid(ring); if (inSite(cx, cz) || Math.hypot(cx, cz) > 420) continue;
        city.buildings.push({ ring, ...cityLevels(t, area, rng) });
      }
    }
  }
  city.buildings.sort((a, b) => Math.hypot(...centroid(a.ring)) - Math.hypot(...centroid(b.ring)));
  city.buildings.length = Math.min(city.buildings.length, 450);
  return city;
}

/* ---------- 부지 안에 학교 자동 배치 ---------- */
export function autoSchool(site) {
  const o = obb(site), L = o.u1 - o.u0, D = o.v1 - o.v0, m = 7;
  const fits = ring => ring.every(([x, z]) => inside(site, x, z)) && inside(site, ...centroid(ring));
  const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => toXZ(o, u, v));
  const shrink = (ring, k) => { const [cx, cz] = centroid(ring); return ring.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k]); };
  const place = ring => { for (let k = 1; k > 0.55; k -= 0.09) { const r = shrink(ring, k); if (fits(r)) return r; } return null; };
  const buildings = [], pitches = [];
  const big = L > 95 && D > 60;
  const depth = 16, mainLen = Math.min(L * (big ? 0.62 : 0.85), 115);
  const vTop = o.v1 - m;
  // 본관 (ㄱ자)
  const mu0 = o.u0 + m, mu1 = mu0 + mainLen;
  let main;
  if (big) {
    const wingLen = Math.min(D * 0.38, 42);
    main = [[mu0, vTop], [mu1, vTop], [mu1, vTop - depth], [mu0 + 15, vTop - depth], [mu0 + 15, vTop - depth - wingLen], [mu0, vTop - depth - wingLen]].map(([u, v]) => toXZ(o, u, v));
  } else main = rect(mu0, vTop - Math.min(depth, D - 2 * m), mu1, vTop);
  const mp = place(main);
  if (mp) buildings.push({ ring: mp, levels: L > 160 ? 5 : 4, fh: 3.6, kind: 'b' });
  if (big) {
    // 체육관
    const gu1 = o.u1 - m, gu0 = Math.max(mu1 + 8, gu1 - 36);
    if (gu1 - gu0 > 18) { const g = place(rect(gu0, vTop - 26, gu1, vTop)); if (g) buildings.push({ ring: g, levels: 1, fh: 9, kind: 'gym' }); }
    // 별관
    const au0 = mu1 - 34, au1 = mu1;
    const av1 = vTop - depth - 12, av0 = av1 - 15;
    if (av0 > o.v0 + D * 0.45) { const a = place(rect(au0, av0, au1, av1)); if (a) buildings.push({ ring: a, levels: 3, fh: 3.6, kind: 'b' }); }
    // 운동장
    const pv1 = vTop - depth - (av0 > o.v0 + D * 0.45 ? 40 : 14), pv0 = o.v0 + m + 2;
    const pu0 = o.u0 + m + 22, pu1 = o.u1 - m - 4;
    if (pv1 - pv0 > 25 && pu1 - pu0 > 40) { const p = place(rect(pu0, pv0, pu1, pv1)); if (p) pitches.push({ ring: p, surface: 'dirt', auto: true }); }
  }
  if (!buildings.length) {
    const [cx, cz] = centroid(site);
    buildings.push({ ring: [[cx - 30, cz - 8], [cx + 30, cz - 8], [cx + 30, cz + 8], [cx - 30, cz + 8]], levels: 4, fh: 3.6, kind: 'b' });
  }
  return { buildings, pitches };
}

/* ---------- 빈 땅에 운동장 ---------- */
function autoField(site, buildings) {
  if (!site) return null;
  const o = obb(site), L = o.u1 - o.u0, D = o.v1 - o.v0;
  const blocked = (x, z) => buildings.some(b => inside(b.ring, x, z) || b.ring.some((p, i) => { const q = b.ring[(i + 1) % b.ring.length]; return segDist(x, z, p[0], p[1], q[0], q[1]) < 6; }));
  for (let s = 0.85; s >= 0.3; s -= 0.05) {
    const w = L * s, h = Math.min(D * s, w / 1.45);
    if (w < 32 || h < 20) break;
    for (let fv = 0; fv <= 1.001; fv += 0.125) for (let fu = 0; fu <= 1.001; fu += 0.125) {
      const u0 = o.u0 + (L - w) * fu, v0 = o.v0 + (D - h) * fv;
      let ok = true;
      for (let i = 0; i <= 5 && ok; i++) for (let j = 0; j <= 5 && ok; j++) {
        const [x, z] = toXZ(o, u0 + 2 + (w - 4) * i / 5, v0 + 2 + (h - 4) * j / 5);
        if (!inside(site, x, z) || blocked(x, z)) ok = false;
      }
      if (ok) return [[u0, v0], [u0 + w, v0], [u0 + w, v0 + h], [u0, v0 + h]].map(([u, v]) => toXZ(o, u, v));
    }
  }
  return null;
}
/* ---------- 교문: 부지 경계 중 도로에 가장 가까운 곳 ---------- */
function gateOf(d) {
  const site = d.site.slice().sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)))[0];
  if (!site) return null;
  let best = null;
  for (let i = 0; i < site.length; i++) {
    const a = site[i], b = site[(i + 1) % site.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 16) continue;
    for (let t = 0.15; t <= 0.851; t += 0.05) {
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      if (d.buildings.some(bd => inside(bd.ring, x, z) || bd.ring.some((p, k) => { const q = bd.ring[(k + 1) % bd.ring.length]; return segDist(x, z, p[0], p[1], q[0], q[1]) < 7; }))) continue;
      if (d.pitches.some(p => inside(p.ring, x, z))) continue;
      let rd = 1e9;
      for (const r of d.city.roads) for (let k = 1; k < r.pts.length; k++) rd = Math.min(rd, segDist(x, z, r.pts[k - 1][0], r.pts[k - 1][1], r.pts[k][0], r.pts[k][1]) - r.w / 2);
      const score = rd + Math.abs(t - 0.5) * 6;
      if (!best || score < best.score) best = { score, x, z, dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L };
    }
  }
  return best && { x: best.x, z: best.z, dx: best.dx, dz: best.dz, w: 8, name: d.name };
}

/* ---------- 동네 자동 생성 ---------- */
function genCity(d, rng) {
  const c = d.city;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const r of d.site.concat(d.buildings.map(b => b.ring))) for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const roadsWas = c.roads.length;
  if (roadsWas < 6) {
    const o = 9;
    const R = [[x0 - o, z0 - o], [x1 + o, z0 - o], [x1 + o, z1 + o], [x0 - o, z1 + o], [x0 - o, z0 - o]];
    c.roads.push({ pts: R, w: 12 });
    for (let x = x0 - o - 120; x > -420; x -= 120) c.roads.push({ pts: [[x, -420], [x, 420]], w: 9 });
    for (let x = x1 + o + 120; x < 420; x += 120) c.roads.push({ pts: [[x, -420], [x, 420]], w: 9 });
    for (let z = z0 - o - 110; z > -420; z -= 110) c.roads.push({ pts: [[-420, z], [420, z]], w: 9 });
    for (let z = z1 + o + 110; z < 420; z += 110) c.roads.push({ pts: [[-420, z], [420, z]], w: 9 });
    c.roads.push({ pts: [[x0 - o, (z0 + z1) / 2], [-420, (z0 + z1) / 2]], w: 16 });
    c.roads.push({ pts: [[x1 + o, (z0 + z1) / 2], [420, (z0 + z1) / 2]], w: 16 });
  }
  // 지도에 건물이 빽빽하면 거의 안 채우고, 비어 있으면 빈 땅에 동네를 채운다
  if (c.buildings.length >= 350 || (d.vworld && c.buildings.length >= 30)) return;
  const occ = c.buildings.map(b => { const [cx, cz] = centroid(b.ring); let r = 0; for (const [x, z] of b.ring) r = Math.max(r, Math.hypot(x - cx, z - cz)); return [cx, cz, r]; });
  const nearRoad = (x, z, r) => c.roads.some(rd => rd.pts.some((p, i) => i > 0 && segDist(x, z, rd.pts[i - 1][0], rd.pts[i - 1][1], p[0], p[1]) < rd.w / 2 + r + 3));
  const nearSite = (x, z, r) => x > x0 - 18 - r && x < x1 + 18 + r && z > z0 - 18 - r && z < z1 + 18 + r;
  let added = 0;
  for (let gx = -400; gx <= 400; gx += 34) for (let gz = -400; gz <= 400; gz += 34) {
    if (added > 320) break;
    const x = gx + (rng() - 0.5) * 14, z = gz + (rng() - 0.5) * 14, dist = Math.hypot(x, z);
    if (dist > 410) continue;
    const roll = rng();
    let w, l, levels, type;
    if (roll < 0.45) { w = 15; l = 38 + rng() * 14; levels = 13 + Math.floor(rng() * 12); type = 'apt'; }
    else if (roll < 0.72) { w = 16 + rng() * 10; l = 18 + rng() * 14; levels = 3 + Math.floor(rng() * 6); type = 'office'; }
    else { w = 9 + rng() * 4; l = 11 + rng() * 5; levels = 2 + Math.floor(rng() * 3); type = 'house'; }
    const ang = rng() < 0.5 ? 0 : Math.PI / 2, rr = Math.hypot(w, l) / 2;
    if (c.parks.some(p => inside(p, x, z))) continue;
    if (nearSite(x, z, rr + (type === 'apt' ? 40 : type === 'office' ? 15 : 0)) || nearRoad(x, z, Math.min(w, l) / 2) || occ.some(([ox, oz, or]) => Math.hypot(ox - x, oz - z) < or + rr * 0.85 + 4)) continue;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const ring = [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]].map(([u, v]) => [x + u * ca - v * sa, z + u * sa + v * ca]);
    c.buildings.push({ ring, levels, type }); occ.push([x, z, rr]); added++;
  }
}

/* ---------- 공통 마무리: 학교 중심을 원점으로 ---------- */
function finalize(d, P) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const b of d.buildings) for (const [x, z] of b.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sh = r => r.map(([x, z]) => [x - cx, z - cz]);
  d.buildings.forEach(b => b.ring = sh(b.ring));
  d.site = d.site.map(sh);
  d.pitches.forEach(p => p.ring = sh(p.ring));
  d.city.buildings.forEach(b => b.ring = sh(b.ring));
  d.city.roads.forEach(r => r.pts = sh(r.pts));
  d.city.parks = d.city.parks.map(sh);
  d.city.parking = (d.city.parking || []).map(sh);
  d.parking = d.city.parking.filter(r => { const [x, z] = centroid(r); return d.site.some(s => inside(s, x, z) || s.some(p => Math.hypot(p[0] - x, p[1] - z) < 45)); });
  d.city.trees = sh(d.city.trees).filter(([x, z]) => Math.hypot(x, z) < 430);
  d.city.buildings = d.city.buildings.filter(b => Math.hypot(...centroid(b.ring)) < 440);
  d.radius = Math.max(50, Math.hypot(x1 - x0, z1 - z0) / 2);
  d.toLL = P ? (x, z) => P.inv(x + cx, z + cz) : null;
  d.fromLL = P ? (la, lo) => { const [x, z] = P.f(la, lo); return [x - cx, z - cz]; } : null;
  d.gate = gateOf(d);
  return d;
}

/* ---------- 브이월드 건물 ---------- */
const nrm = s => (s || '').replace(/\s|\(.*?\)/g, '');
function vwLevels(b, area) {
  const gym = /체육관|강당|다목적|체육/.test(b.name + b.sub);
  if (b.floors > 0) return { levels: clamp(b.floors, 1, 8), fh: gym && b.floors <= 2 ? (b.floors === 1 ? 9 : 6) : 3.6, kind: gym ? 'gym' : 'b' };
  return schoolLevels({ name: b.name + b.sub }, area);
}
function vwCity(vw, P, inSite, rng) {
  const out = [];
  for (const b of vw) {
    const ring = clean(b.ring.map(([a, c]) => P.f(a, c))); if (ring.length < 3) continue;
    const area = Math.abs(polyArea(ring)); if (area < 20) continue;
    const [cx, cz] = centroid(ring); if (inSite(cx, cz) || Math.hypot(cx, cz) > 430) continue;
    const levels = b.floors > 0 ? clamp(b.floors, 1, 60) : area > 600 ? 5 : 2 + Math.floor(rng() * 2);
    out.push({ ring, levels, type: levels >= 8 || /아파트/.test(b.name) ? 'apt' : levels >= 5 ? 'office' : 'house' });
  }
  out.sort((a, b) => Math.hypot(...centroid(a.ring)) - Math.hypot(...centroid(b.ring)));
  out.length = Math.min(out.length, 600);
  return out;
}
// 학교 이름이 붙은 브이월드 건물들 (지도에 학교 부지가 없을 때 쓴다)
function vwByName(vw, name, la, lo) {
  const nm = nrm(name); if (nm.length < 3) return [];
  return vw.filter(b => {
    const n = nrm(b.name); if (!n) return false;
    const hit = n.includes(nm) || (n.length >= 4 && /학교/.test(n) && nm.includes(n));
    const c = b.ring[0];
    return hit && Math.hypot((c[0] - la) * 110540, (c[1] - lo) * 88000) < 400;
  });
}

/* ---------- 지도 데이터 → 학교 ---------- */
// 학교 건물이 놓인 땅의 지번(pnu) 찾기: 이름이 맞는 건물 → 클릭한 부지 안의 가장 큰 건물
export function schoolPnu(bi, els, name, la, lo) {
  if (!bi || !bi.length) return '';
  const nm = nrm(name), dist = b => { const c = b.ring[0]; return Math.hypot((c[0] - la) * 110540, (c[1] - lo) * 88000); };
  const named = bi.filter(b => { const n = nrm(b.name); return n && nm.length >= 3 && (n.includes(nm) || (n.length >= 4 && /학교/.test(n) && nm.includes(n))) && dist(b) < 450; }).sort((a, b) => dist(a) - dist(b));
  if (named.length) return named[0].pnu;
  const sites = els.filter(el => el.tags && SCH.test(el.tags.amenity || '')).flatMap(el => ringsOf(el));
  const inLL = (r, p) => inside(r.map(([a, b]) => [b, a]), p[1], p[0]);
  const site = sites.find(r => inLL(r, [la, lo]));
  if (!site) return '';
  const inner = bi.filter(b => inLL(site, b.ring[0])).sort((a, b) => b.area - a.area);
  return inner.length ? inner[0].pnu : '';
}
function biLevels(b, area) {
  const gym = /체육관|강당|다목적|체육/.test(b.name + b.sub);
  const fl = b.floors || (b.height > 2 ? Math.round(b.height / 3.6) : 0);
  if (fl > 0) return { levels: clamp(fl, 1, 8), fh: gym && fl <= 2 ? (fl === 1 ? 9 : 6) : 3.6, kind: gym ? 'gym' : 'b' };
  if (area < 60) return { levels: 1, fh: 3.2, kind: 'b', est: true };
  if (area < 220) return { levels: 2, fh: 3.6, kind: 'b', est: true };
  return { levels: 3, fh: 3.6, kind: 'b', est: true };
}
export function parseArea(els, la, lo, name, vw, ex = {}) {
  const sites = els.filter(el => el.tags && SCH.test(el.tags.amenity || '')).map(el => ({ el, rings: ringsOf(el) })).filter(s => s.rings.length);
  const inLL = (r, p) => inside(r.map(([a, b]) => [b, a]), p[1], p[0]);
  const cenLL = r => r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]);
  let site = sites.find(s => s.rings.some(r => inLL(r, [la, lo])));
  if (!site && sites.length) {
    const near = sites.map(s => { const c = cenLL(s.rings[0]); return { s, d: Math.hypot((c[0] - la) * 110540, (c[1] - lo) * 88000) }; }).sort((a, b) => a.d - b.d)[0];
    if (near.d <= 260) site = near.s;
  }
  if (!site && vw && name) {
    // 지도에 부지가 없어도, 브이월드에 학교 이름이 붙은 건물이 있으면 그 둘레를 부지로 삼는다
    const mine = vwByName(vw, name, la, lo);
    if (mine.length) {
      let a0 = 90, a1 = -90, o0 = 180, o1 = -180;
      for (const b of mine) for (const [a, o] of b.ring) { a0 = Math.min(a0, a); a1 = Math.max(a1, a); o0 = Math.min(o0, o); o1 = Math.max(o1, o); }
      const pa = 0.00035, po = 0.00045;
      site = { el: { type: 'pseudo', tags: { name } }, rings: [[[a0 - pa, o0 - po], [a0 - pa, o1 + po], [a1 + pa, o1 + po], [a1 + pa, o0 - po]]] };
    }
  }
  // 지적도의 학교 땅 경계가 있으면 그게 진짜 부지 (담장도 이 선을 따라간다)
  if (ex.parcel && ex.parcel.length) site = { el: site ? site.el : { type: 'pseudo', tags: { name } }, rings: ex.parcel, parcel: true };
  if (!site) return { noSchool: true };
  const t = site.el.tags, [lat0, lon0] = cenLL(site.rings[0]), P = projector(lat0, lon0);
  const rng = seeded(t.name || name || 'school');
  const siteRings = site.rings.map(r => clean(r.map(([a, b]) => P.f(a, b)))).filter(r => r.length > 2);
  const buildings = [], pitches = [];
  const inSite = (x, z) => siteRings.some(r => inside(r, x, z));
  for (const el of els) {
    if (!el.tags) continue;
    if (el.tags.building) {
      for (const r of ringsOf(el)) {
        const ring = clean(r.map(([a, b]) => P.f(a, b))); if (ring.length < 3) continue;
        const area = Math.abs(polyArea(ring)); if (area < 15) continue;
        if (inSite(...centroid(ring)) || el === site.el) buildings.push({ ring, area, ...schoolLevels(el.tags, area) });
      }
    } else if (/pitch|track/.test(el.tags.leisure || '')) {
      for (const r of ringsOf(el)) {
        const ring = clean(r.map(([a, b]) => P.f(a, b)));
        // 옆 학교와 같이 쓰는 운동장처럼 부지 경계에 걸쳐 있어도 포함한다
        if (ring.length > 2 && (inSite(...centroid(ring)) || ring.some(([x, z]) => inSite(x, z))))
          pitches.push({ ring, surface: el.tags.leisure === 'track' ? 'track' : /grass|turf/.test(el.tags.surface || '') ? 'turf' : 'dirt' });
      }
    }
  }
  // 브이월드에 부지 안 건물이 있으면 그걸 쓴다 (실제 윤곽 + 실제 층수)
  let source = buildings.length ? 'osm' : 'auto';
  if (vw && vw.length) {
    const vb = [];
    for (const b of vw) {
      const ring = clean(b.ring.map(([a, c]) => P.f(a, c))); if (ring.length < 3) continue;
      const area = Math.abs(polyArea(ring)); if (area < 15) continue;
      if (inSite(...centroid(ring))) vb.push({ ring, area, ...vwLevels(b, area) });
    }
    if (vb.length) { buildings.length = 0; buildings.push(...vb); source = 'vworld'; }
  }
  // 건물통합정보: 같은 지번의 건물 전부 (별관·체육관·창고까지)
  const schoolBi = new Set();
  if (ex.bi && ex.pnu) {
    const nm = nrm(name), bb = [];
    for (const b of ex.bi) {
      const n = nrm(b.name), mine = b.pnu === ex.pnu || (n && nm.length >= 3 && n.includes(nm));
      if (!mine) continue;
      const ring = clean(b.ring.map(([a, c]) => P.f(a, c))); if (ring.length < 3) continue;
      const area = Math.abs(polyArea(ring)); if (area < 12) continue;
      if (Math.hypot(...centroid(ring)) > 400) continue;
      schoolBi.add(b);
      bb.push({ ring, area, label: [b.name, b.sub].filter(Boolean).join(' ') || '이름 없는 건물', ...biLevels(b, area) });
    }
    if (bb.length) { buildings.length = 0; buildings.push(...bb); source = 'vworld'; }
  }
  let auto = false;
  if (!buildings.length) {
    auto = true;
    const big = siteRings.slice().sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)))[0];
    const a = autoSchool(big);
    buildings.push(...a.buildings);
    if (!pitches.length) pitches.push(...a.pitches);
  }
  buildings.sort((a, b) => (b.area || 0) - (a.area || 0)); buildings.length = Math.min(buildings.length, 16);
  // 지도에 운동장이 없으면 부지 안 빈 땅에서 가장 넓은 자리에 운동장을 만든다
  if (!pitches.length) {
    const big = siteRings.slice().sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)))[0];
    const f = autoField(big, buildings);
    if (f) pitches.push({ ring: f, surface: 'dirt', auto: true });
  }
  const city = cityFrom(els, P, siteRings, rng);
  if (vw && vw.length) { const vc = vwCity(vw, P, inSite, rng); if (vc.length) city.buildings = vc; }
  if (ex.bi && ex.bi.length) {
    // 가까운 동네는 건물통합정보(더 촘촘), 먼 곳은 도로명주소 건물
    const others = ex.bi.filter(b => !schoolBi.has(b)).map(b => ({ ...b, floors: b.floors || (b.height > 2 ? Math.round(b.height / 3) : 0) }));
    const near = vwCity(others, P, inSite, rng);
    let r = 0; for (const b of near) r = Math.max(r, Math.hypot(...centroid(b.ring)));
    const far = city.buildings.filter(b => Math.hypot(...centroid(b.ring)) > r - 20);
    city.buildings = near.concat(far);
  }
  const d = { name: t.name || name || '이름 없는 학교', osm: true, parcel: !!site.parcel, auto, source: auto ? 'auto' : source, vworld: !!(vw && vw.length), buildings, site: siteRings, pitches, city };
  genCity(d, rng);
  return finalize(d, P);
}
// 지도에 학교가 없을 때: 클릭한 자리에 학교를 새로 짓는다
export function buildAt(els, la, lo, name, vw) {
  const P = projector(la, lo), rng = seeded(name || `${la},${lo}`);
  const site = [[-85, -65], [85, -65], [85, 65], [-85, 65]];
  const a = autoSchool(site);
  const big = [site.map(([x, z]) => [x * 1.15, z * 1.2])];
  const city = cityFrom(els || [], P, big, rng);
  if (vw && vw.length) { const vc = vwCity(vw, P, (x, z) => inside(big[0], x, z), rng); if (vc.length) city.buildings = vc; }
  city.roads = city.roads.filter(r => !r.pts.some(([x, z]) => Math.abs(x) < 90 && Math.abs(z) < 70));
  const d = { name: name || '우리 학교', osm: !!els, auto: true, source: 'auto', vworld: !!(vw && vw.length), buildings: a.buildings, site: [site], pitches: a.pitches, city };
  genCity(d, rng);
  return finalize(d, P);
}
export function demoSchool(name) {
  const rng = seeded(name || '우리 학교');
  const d = {
    name: name || '우리 학교', osm: false, auto: false,
    buildings: [
      { ring: [[-60, -10], [30, -10], [30, 6], [-44, 6], [-44, 40], [-60, 40]], levels: 4, fh: 3.6, kind: 'b' },
      { ring: [[45, -10], [75, -10], [75, 8], [45, 8]], levels: 3, fh: 3.6, kind: 'b' },
      { ring: [[40, 25], [76, 25], [76, 52], [40, 52]], levels: 1, fh: 9, kind: 'gym' },
    ],
    site: [[[-78, -84], [90, -84], [90, 62], [-78, 62]]],
    pitches: [{ ring: [[-40, -74], [64, -74], [64, -22], [-40, -22]], surface: 'dirt' }],
    city: { buildings: [], roads: [], trees: [], parks: [], parking: [] },
  };
  genCity(d, rng);
  return finalize(d, null);
}
