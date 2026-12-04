// 국토부 브이월드 '도로명주소 건물'(LT_C_SPBD): 전국 건물 윤곽 + 지상 층수 + 건물명
// 브라우저에서 바로 부르기 위해 JSONP(callback)로 요청한다. 키는 이 컴퓨터 브라우저에만 저장된다.

const KEY = 'ss-vworld-key';
// swkgames.com 전용으로 발급받은 웹 키 (그 사이트 주소에서만 작동). 직접 넣은 키가 있으면 그걸 먼저 쓴다
export const SITE_KEY = '7FFA0E93-AB30-42EC-A290-E42775A30BD9';
export function savedKey() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
export function getKey() { return savedKey() || SITE_KEY; }
export function setKey(k) { try { k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); } catch (e) {} }

const ERR = {
  INVALID_KEY: '등록되지 않은 키야. 키를 다시 확인해 줘.',
  INCORRECT_KEY: `키에 등록한 서비스 주소가 지금 주소(${location.origin})와 달라.`,
  UNAVAILABLE_KEY: '아직 쓸 수 없는 키야 (승인 대기 중이거나 만료).',
  OVER_REQUEST_LIMIT: '오늘 브이월드 요청 한도를 다 썼어.',
};

let seq = 0;
function jsonp(url, ms = 15000) {
  return new Promise((resolve, reject) => {
    const cb = `__vw${Date.now()}_${seq++}`, s = document.createElement('script');
    const done = () => { delete window[cb]; s.remove(); clearTimeout(t); };
    const t = setTimeout(() => { done(); reject(new Error('브이월드가 응답하지 않아.')); }, ms);
    window[cb] = data => { done(); resolve(data); };
    s.onerror = () => { done(); reject(new Error('브이월드에 연결하지 못했어.')); };
    s.src = url + '&callback=' + cb;
    document.head.append(s);
  });
}

// GIS건물통합정보 (WFS): 이름 없는 별관·창고까지 다 있고, 같은 땅(지번 pnu)끼리 묶을 수 있다
export async function vworldBldgInfo(minLat, minLon, maxLat, maxLon, key = getKey()) {
  if (!key) return null;
  let dom = 'swkgames.com'; try { dom = localStorage.getItem('ss-vworld-domain') || dom; } catch (e) {}
  const url = `https://api.vworld.kr/req/wfs?key=${encodeURIComponent(key)}&domain=${encodeURIComponent(dom)}&SERVICE=WFS&version=1.1.0&request=GetFeature`
    + `&TYPENAME=lt_c_bldginfo&OUTPUT=text/javascript&SRSNAME=EPSG:4326&MAXFEATURES=1000&BBOX=${minLat},${minLon},${maxLat},${maxLon},EPSG:4326`;
  const cb = `__vwf${Date.now()}_${seq++}`;
  const data = await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    const done = () => { delete window[cb]; s.remove(); clearTimeout(t); };
    const t = setTimeout(() => { done(); reject(new Error('건물통합정보 응답 없음')); }, 20000);
    window[cb] = d => { done(); resolve(d); };
    s.onerror = () => { done(); reject(new Error('건물통합정보 연결 실패')); };
    s.src = url + '&FORMAT_OPTIONS=callback:' + cb;
    document.head.append(s);
  });
  const out = [];
  for (const f of (data && data.features) || []) {
    const p = f.properties || {}, g = f.geometry; if (!g) continue;
    const polys = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [];
    for (const poly of polys) {
      const r0 = poly[0]; if (!r0 || r0.length < 4) continue;
      const latFirst = Math.abs(r0[0][0]) < 90 && Math.abs(r0[0][1]) > 90;
      const ring = r0.map(([a, b]) => latFirst ? [a, b] : [b, a]);
      out.push({ ring, name: p.bld_nm || '', sub: p.dong_nm || '', floors: +p.grnd_flr || 0, height: +p.height || 0, area: +p.archarea || 0, pnu: p.pnu || '' });
    }
  }
  return out;
}
// 연속지적도: 지번(pnu)의 땅 경계 = 진짜 학교 부지
export async function vworldParcel(pnu, key = getKey()) {
  if (!key || !pnu) return null;
  let dom = 'swkgames.com'; try { dom = localStorage.getItem('ss-vworld-domain') || dom; } catch (e) {}
  const url = 'https://api.vworld.kr/req/data?service=data&version=2.0&request=GetFeature&data=LP_PA_CBND_BUBUN&format=json&errorFormat=json&geometry=true&crs=EPSG:4326'
    + `&attrFilter=pnu:=:${pnu}&key=${encodeURIComponent(key)}&domain=${encodeURIComponent(dom)}`;
  const r = (await jsonp(url)).response || {};
  if (r.status !== 'OK') return null;
  const rings = [];
  for (const f of r.result.featureCollection.features) {
    const g = f.geometry, polys = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates];
    for (const poly of polys) rings.push(poly[0].map(([lon, lat]) => [lat, lon]));
  }
  return rings;
}

// 키에 등록한 서비스 URL 모양(https://swkgames.com / swkgames.com / http://…)이 사람마다 달라서
// 맞는 것을 찾을 때까지 차례로 시도하고, 찾은 것을 기억해 둔다
const DOMAINS = () => {
  let saved = ''; try { saved = localStorage.getItem('ss-vworld-domain') || ''; } catch (e) {}
  return [...new Set([saved, location.origin, location.host, 'http://' + location.host, 'https://' + location.host, 'www.' + location.host, 'swkgames.com'].filter(Boolean))];
};
export async function vworldBuildings(minLat, minLon, maxLat, maxLon, key = getKey()) {
  if (!key) return null;
  let last;
  for (const dom of DOMAINS()) {
    try {
      const r = await fetchAll(minLat, minLon, maxLat, maxLon, key, dom);
      try { localStorage.setItem('ss-vworld-domain', dom); } catch (e) {}
      return r;
    } catch (e) { last = e; if (e.code !== 'INCORRECT_KEY') throw e; }
  }
  throw last;
}
async function fetchAll(minLat, minLon, maxLat, maxLon, key, domain) {
  const out = [];
  for (let page = 1; page <= 3; page++) {
    const url = 'https://api.vworld.kr/req/data?service=data&version=2.0&request=GetFeature&data=LT_C_SPBD&format=json&errorFormat=json'
      + `&size=1000&page=${page}&geometry=true&attribute=true&crs=EPSG:4326`
      + `&geomFilter=BOX(${minLon},${minLat},${maxLon},${maxLat})`
      + `&key=${encodeURIComponent(key)}&domain=${encodeURIComponent(domain)}`;
    const r = (await jsonp(url)).response || {};
    if (r.status === 'NOT_FOUND') break;
    if (r.status !== 'OK') {
      const code = r.error && r.error.code;
      const err = new Error(ERR[code] || `브이월드 오류: ${(r.error && (r.error.text || code)) || '알 수 없음'}`);
      err.code = code; throw err;
    }
    const feats = (r.result && r.result.featureCollection && r.result.featureCollection.features) || [];
    for (const f of feats) {
      const p = f.properties || {}, g = f.geometry;
      if (!g) continue;
      const polys = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [];
      for (const poly of polys) {
        const ring = poly[0].map(([lon, lat]) => [lat, lon]);
        if (ring.length > 3) out.push({ ring, name: p.buld_nm || '', sub: p.buld_nm_dc || '', floors: +p.gro_flo_co || 0 });
      }
    }
    if (!r.page || +r.page.current >= +r.page.total) break;
  }
  return out;
}
