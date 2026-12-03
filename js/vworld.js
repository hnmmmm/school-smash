// 국토부 브이월드 '도로명주소 건물'(LT_C_SPBD): 전국 건물 윤곽 + 지상 층수 + 건물명
// 브라우저에서 바로 부르기 위해 JSONP(callback)로 요청한다. 키는 이 컴퓨터 브라우저에만 저장된다.

const KEY = 'ss-vworld-key';
export function getKey() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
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

// 위경도 상자 안의 건물 전부 (최대 3000채)
export async function vworldBuildings(minLat, minLon, maxLat, maxLon, key = getKey()) {
  if (!key) return null;
  const out = [];
  for (let page = 1; page <= 3; page++) {
    const url = 'https://api.vworld.kr/req/data?service=data&version=2.0&request=GetFeature&data=LT_C_SPBD&format=json&errorFormat=json'
      + `&size=1000&page=${page}&geometry=true&attribute=true&crs=EPSG:4326`
      + `&geomFilter=BOX(${minLon},${minLat},${maxLon},${maxLat})`
      + `&key=${encodeURIComponent(key)}&domain=${encodeURIComponent(location.origin)}`;
    const r = (await jsonp(url)).response || {};
    if (r.status === 'NOT_FOUND') break;
    if (r.status !== 'OK') {
      const code = r.error && r.error.code;
      throw new Error(ERR[code] || `브이월드 오류: ${(r.error && (r.error.text || code)) || '알 수 없음'}`);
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
