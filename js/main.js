// 화면, 입력, 지도 패널, 메인 루프
import * as THREE from 'three';
import RAPIER from 'rapier';
import { S } from './state.js?v=20261205015818';
import { renderer, camera, controls, render, setQuality, Q, QUALITY, canvas } from './engine.js?v=20261205015818';
import { dustFx, bitFx, fireFx, shake, audio, hit, tone } from './fx.js?v=20261205015818';
import { buildSchool, stepPhysics, syncDyn, supportTick, groundPoint, WALL_STYLES } from './school.js?v=20261205015818';
import { loadAerial } from './aerial.js?v=20261205015818';
import { WEAPONS, selectWeapon, weaponDown, weaponUp, updateWeapons, setToast, prewarm, cdLeft } from './weapons.js?v=20261205015818';
import { E, SKILLS, skillCost } from './economy.js?v=20261205015818';
import { fetchArea, parseArea, buildAt, demoSchool, schoolPnu } from './osm.js?v=20261205015818';
import { camTarget } from './textures.js?v=20261205015818';
import { getKey, setKey, savedKey, vworldBuildings, vworldBldgInfo, vworldParcel } from './vworld.js?v=20261205015818';

const $ = s => document.querySelector(s);
const loadMsg = s => { $('#loadmsg').textContent = s; };

/* ---------- 화면 ---------- */
let toastT = 0;
function toast(s, long) { const el = $('#toast'); el.textContent = s; el.classList.toggle('small', !!long); el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), long ? 2600 : 1100); }
setToast(toast);
function won(v) {
  if (v <= 0) return '0원';
  const eok = Math.floor(v / 1e8), man = Math.floor((v % 1e8) / 1e4);
  return (eok ? eok.toLocaleString('ko-KR') + '억 ' : '') + (man ? man.toLocaleString('ko-KR') + '만' : '') + '원';
}
const pctNow = () => S.W ? S.W.broken / S.W.total * 100 : 0;
let cleared = false;
function updateHud() {
  const W = S.W, p = pctNow();
  $('#pct').textContent = (p < 10 ? p.toFixed(1) : Math.floor(p)) + '%';
  $('#pbar').style.width = p + '%';
  $('#pbar').parentElement.classList.toggle('done', p >= 90);
  $('#dmg').textContent = won(W.damage);
  $('#coins').textContent = E.coins.toLocaleString('ko-KR');
  const can = p >= 90;
  $('#breset').disabled = !can;
  $('#breset').textContent = can ? '다시 세우기 R' : `다시 세우기 (90%부터)`;
  // 90%를 처음 넘기면 완파 처리: 보너스 코인 + 방산중학교 횟수
  if (can && !cleared && S.playing) {
    cleared = true;
    const bonus = E.clearBonus; E.add(bonus);
    const unlocked = E.clear(S.DATA.name);
    toast(`완파! +${bonus.toLocaleString('ko-KR')}코인`, true);
    if (unlocked) setTimeout(() => toast('비밀 무기 해금: 제육볶음의 독가스 살포!!', true), 2800);
    refreshTools();
  }
  refreshTools(true);
}

/* ---------- 무기 막대 (상점 겸용) ---------- */
const tools = $('#tools');
const tier = w => w.secret ? 'secret' : w.price >= 15000 ? 'legend' : w.price >= 5000 ? 'epic' : w.price >= 1000 ? 'rare' : 'common';
const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
WEAPONS.forEach(w => {
  const b = document.createElement('button');
  b.className = 'tool ' + tier(w); b.dataset.t = w.id;
  b.innerHTML = `<span class="k"></span><span class="ic">${w.icon}${LOCK}</span><span class="n"></span><span class="pr"></span><i class="cd"></i>`;
  b.onclick = () => clickTool(w);
  tools.append(b);
});
let armed = null, armT = 0;
function clickTool(w) {
  if (w.secret && !E.owns(w.id)) { toast(`방산중학교를 10번 완파하면 열려 (${E.bangsan}/10)`, true); return; }
  if (!E.owns(w.id)) {
    if (E.coins < w.price) { toast(`${(w.price - E.coins).toLocaleString('ko-KR')}코인 더 모아야 해`, true); return; }
    if (armed !== w.id || performance.now() - armT > 3000) { armed = w.id; armT = performance.now(); toast(`한 번 더 누르면 ${w.price.toLocaleString('ko-KR')}코인으로 구매`, true); return; }
    armed = null;
    if (E.buy(w.id, w.price)) { toast(`${w.name} 구매!`); tone(600, 1200, 0.25, 0.2, 'triangle'); refreshTools(); updateHud(); }
    return;
  }
  pickWeapon(w.id);
}
function ownedList() { return WEAPONS.filter(w => E.owns(w.id)); }
function refreshTools(cdOnly) {
  const owned = ownedList();
  for (const b of tools.children) {
    const w = WEAPONS.find(x => x.id === b.dataset.t), own = E.owns(w.id);
    const c = cdLeft(w.id);
    b.querySelector('.cd').style.setProperty('--p', (c.frac * 100).toFixed(1) + '%');
    b.classList.toggle('hold', !!c.hold);
    if (cdOnly) continue;
    b.classList.toggle('locked', !own);
    b.classList.toggle('afford', !own && !w.secret && E.coins >= w.price);
    const i = owned.indexOf(w);
    b.querySelector('.k').textContent = own && i < 10 ? (i + 1) % 10 : '';
    b.querySelector('.n').textContent = w.secret && !own ? '???' : w.name;
    b.querySelector('.pr').textContent = own ? '' : w.secret ? `방산중 ${E.bangsan}/10` : w.price.toLocaleString('ko-KR');
    b.title = w.secret && !own ? '비밀 무기' : `${w.name} · 쿨타임 ${w.cd ? w.cd + '초' : '없음'}${w.holdMax ? ` · 최대 ${w.holdMax}초 사용` : ''}`;
  }
}
function pickWeapon(id) {
  if (!E.owns(id)) return;
  selectWeapon(id);
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.t === id));
  const w = WEAPONS.find(x => x.id === id);
  $('#hint').textContent = w.hint + (w.cd ? ` · 쿨타임 ${(w.cd * E.cdMul).toFixed(1)}초` : '');
  const el = tools.querySelector(`[data-t=${id}]`); if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
S.weapon = 'ball';
refreshTools();

/* ---------- 스킬 트리 ---------- */
function renderSkills() {
  const box = $('#skillgrid'); box.innerHTML = '';
  $('#skcoins').textContent = E.coins.toLocaleString('ko-KR');
  for (const br of ['수익', '파괴']) {
    const col = document.createElement('div'); col.className = 'branch';
    const h = document.createElement('h3'); h.className = 'h'; h.textContent = br === '수익' ? '수익 갈래' : '파괴 갈래'; col.append(h);
    for (const sk of SKILLS.filter(s => s.branch === br)) {
      const l = E.lvl(sk.id), state = E.canSkill(sk);
      const n = document.createElement('button'); n.type = 'button'; n.className = 'node ' + state;
      const pips = Array.from({ length: sk.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
      n.innerHTML = `<b></b><span class="pips">${pips}</span><small class="now"></small><small class="next"></small><span class="cost"></span>`;
      n.querySelector('b').textContent = sk.name;
      n.querySelector('.now').textContent = l ? '지금: ' + sk.desc(l) : '아직 안 찍음';
      n.querySelector('.next').textContent = l < sk.max ? '다음: ' + sk.desc(l + 1) : '';
      n.querySelector('.cost').textContent = state === 'max' ? '최대' : state === 'locked' ? `${SKILLS.find(s => s.id === sk.req[0]).name} Lv${sk.req[1]} 필요` : `${skillCost(sk, l).toLocaleString('ko-KR')}코인`;
      n.onclick = () => { if (E.buySkill(sk)) { tone(500, 1000, 0.2, 0.2, 'triangle'); renderSkills(); updateHud(); refreshTools(); } else if (state === 'poor') toast('코인이 모자라', false); };
      col.append(n);
    }
    box.append(col);
  }
}
function openSkills(open) { $('#skills').hidden = !open; if (open) renderSkills(); }
$('#bskill').onclick = () => openSkills($('#skills').hidden);
$('#skclose').onclick = () => openSkills(false);
function setQ(name) { setQuality(name); $('#bq').textContent = '그래픽 ' + QUALITY[name].label; }
setQ(Q.name);
$('#bq').onclick = () => setQ(Q.name === 'high' ? 'mid' : Q.name === 'mid' ? 'low' : 'high');

/* ---------- 입력 ---------- */
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  S.keys.add(e.code);
  if (!S.playing) return;
  const m = /^Digit(\d)$/.exec(e.code), own = ownedList();
  if (m) { const i = (+m[1] + 9) % 10; if (own[i]) pickWeapon(own[i].id); }
  if (e.code === 'BracketLeft' || e.code === 'BracketRight') { const i = own.findIndex(w => w.id === S.weapon), n = own.length; pickWeapon(own[(i + (e.code === 'BracketRight' ? 1 : -1) + n) % n].id); }
  if (e.code === 'KeyK') openSkills($('#skills').hidden);
  if (e.code === 'Escape') openSkills(false);
  if (e.code === 'KeyR' && pctNow() >= 90) rebuild();
  if (e.code === 'KeyT') toggleSlow();
  if (e.code === 'KeyG') $('#bq').click();
});
addEventListener('keyup', e => S.keys.delete(e.code));
addEventListener('blur', () => { S.keys.clear(); weaponUp(); });
const setNdc = e => S.ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
canvas.addEventListener('pointermove', setNdc);
let touch = null;
canvas.addEventListener('pointerdown', e => {
  audio(); setNdc(e);
  if (e.pointerType === 'touch') { touch = { x: e.clientX, y: e.clientY, t: performance.now() }; const w = WEAPONS.find(x => x.id === S.weapon); if (w.hold) weaponDown(); return; }
  if (e.button === 0 && weaponDown() === 'cooldown') { const c = cdLeft(S.weapon); toast(`쿨타임 ${c.left.toFixed(1)}초`); }
});
addEventListener('pointerup', e => {
  if (e.pointerType === 'touch' && touch) {
    const moved = Math.hypot(e.clientX - touch.x, e.clientY - touch.y), quick = performance.now() - touch.t < 350;
    touch = null; setNdc(e);
    const w = WEAPONS.find(x => x.id === S.weapon);
    if (w.hold) weaponUp(); else if (moved < 10 && quick) weaponDown();
    return;
  }
  if (e.button === 0) weaponUp();
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
function toggleSlow() { S.slow = !S.slow; $('#bslow').classList.toggle('on', S.slow); }
$('#bslow').onclick = toggleSlow;
$('#breset').onclick = () => { if (pctNow() >= 90) rebuild(); };
$('#bpick').onclick = () => {
  S.playing = false; weaponUp(); selectWeapon(S.weapon);
  document.body.classList.remove('play'); $('#start').classList.remove('hide');
  setTimeout(() => map && map.invalidateSize(), 50);
};
function moveCam(dt) {
  let f = 0, s = 0;
  if (S.keys.has('KeyW') || S.keys.has('ArrowUp')) f++;
  if (S.keys.has('KeyS') || S.keys.has('ArrowDown')) f--;
  if (S.keys.has('KeyD') || S.keys.has('ArrowRight')) s++;
  if (S.keys.has('KeyA') || S.keys.has('ArrowLeft')) s--;
  if (!f && !s) return;
  const fw = new THREE.Vector3().subVectors(controls.target, camera.position); fw.y = 0; fw.normalize();
  const rt = new THREE.Vector3(-fw.z, 0, fw.x), sp = camera.position.distanceTo(controls.target) * 0.9 * dt;
  const mv = fw.multiplyScalar(f * sp).addScaledVector(rt, s * sp);
  camera.position.add(mv); controls.target.add(mv);
}

/* ---------- 학교 세우기 ---------- */
function build(d) {
  $('#load').classList.remove('hide'); loadMsg(`${d.name} 짓는 중…`);
  return new Promise(res => setTimeout(() => {
    try { buildSchool(d); } catch (err) { console.error(err); loadMsg('짓다가 문제가 생겼어: ' + err.message); return; }
    cleared = false; S.coinTick = 0;
    $('#sname').textContent = d.name + (d.auto ? ' (자동 건축)' : '');
    $('#osm').style.display = d.osm ? 'block' : 'none';
    updateHud();
    $('#load').classList.add('hide');
    res();
  }, 40));
}
function rebuild() { if (S.DATA) build(S.DATA); }
async function startPlaying(d) {
  S.playing = true; document.body.classList.add('play'); $('#start').classList.add('hide');
  d.style = styleFor(d.name); d.custom = d.style === 'custom' ? loadCustom(d.name) : null;
  if (d.toLL && d.aerial === undefined) {
    $('#load').classList.remove('hide'); loadMsg('항공사진 불러오는 중…');
    try { d.aerial = await loadAerial(d, (a, b) => loadMsg(`항공사진 불러오는 중… ${a}/${b}`)); } catch (e) { d.aerial = null; }
  }
  await build(d);
  pickWeapon(S.weapon);
  if (d.auto) toast('지도에 건물 정보가 없어서 학교를 자동으로 지었어', true);
  else if (d.source === 'vworld') toast('브이월드 실제 건물 윤곽과 층수로 지었어', true);
}

/* ---------- 우리 학교 외벽 색 (학교마다 기억) ---------- */
const styleKey = n => 'ss-style-' + (n || '');
function styleFor(name) { try { return localStorage.getItem(styleKey(name)) || ''; } catch (e) { return ''; } }
const customKey = n => 'ss-custom-' + (n || '');
function loadCustom(n) { try { return JSON.parse(localStorage.getItem(customKey(n)) || 'null'); } catch (e) { return null; } }
/* ---------- 학교 사진으로 색 맞추기: 사진을 올리고 외벽·포인트·지붕 자리를 눌러 색을 뽑는다 ---------- */
const PH = { target: 'wt', cols: {}, brick: false };
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
function phRender() {
  for (const b of document.querySelectorAll('#phtargets button[data-k]')) {
    b.classList.toggle('on', b.dataset.k === PH.target);
    const c = PH.cols[b.dataset.k]; b.querySelector('i').style.background = c ? hex(c) : 'transparent';
  }
  $('#phbrick').classList.toggle('on', PH.brick); $('#phpaint').classList.toggle('on', !PH.brick);
}
$('#bphoto').onclick = () => { if (!pending) return; const c = loadCustom(pending.name); PH.cols = c && c.src ? c.src : {}; PH.brick = !!(c && c.wall === 'brick'); $('#photo').hidden = false; phRender(); };
$('#phclose').onclick = () => { $('#photo').hidden = true; };
document.querySelectorAll('#phtargets button[data-k]').forEach(b => b.onclick = () => { PH.target = b.dataset.k; phRender(); });
$('#phbrick').onclick = () => { PH.brick = true; phRender(); };
$('#phpaint').onclick = () => { PH.brick = false; phRender(); };
$('#phfile').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const img = new Image();
  img.onload = () => {
    const cv = $('#phcanvas'), k = Math.min(1, 900 / img.width);
    cv.width = img.width * k; cv.height = img.height * k;
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(img.src); $('#phhint').textContent = '이제 사진에서 외벽 → 포인트 → 지붕 자리를 차례로 눌러 줘';
  };
  img.src = URL.createObjectURL(f);
};
$('#phcanvas').onclick = e => {
  const cv = $('#phcanvas'), r = cv.getBoundingClientRect();
  const x = Math.round((e.clientX - r.left) / r.width * cv.width), y = Math.round((e.clientY - r.top) / r.height * cv.height);
  const d = cv.getContext('2d').getImageData(Math.max(0, x - 3), Math.max(0, y - 3), 7, 7).data;
  let s = [0, 0, 0], n = 0; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; }
  PH.cols[PH.target] = s.map(v => v / n);
  const order = ['wt', 'acc', 'roof']; const i = order.indexOf(PH.target); if (i < 2 && !PH.cols[order[i + 1]]) PH.target = order[i + 1];
  phRender();
};
$('#phapply').onclick = () => {
  if (!pending || !PH.cols.wt) { toast('사진에서 외벽 색은 꼭 골라 줘', true); return; }
  const toHex = c => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);
  // 벽돌 텍스처는 원래 붉어서, 고른 색이 나오도록 벽돌 평균색으로 나눠 준다
  const BR = [176, 92, 66];
  const wall = PH.brick ? PH.cols.wt.map((v, i) => Math.min(255, v / BR[i] * 255)) : PH.cols.wt;
  const dark = wall.map(v => v * 0.86);
  const acc = PH.cols.acc ? toHex(PH.cols.acc) : null;
  const c = { label: '내 사진 색', wall: PH.brick ? 'brick' : 'render', wt: toHex(wall), low: PH.brick ? 'brick' : 'render', lt: toHex(dark), pil: PH.brick ? 'brick' : 'render', pt: toHex(dark), par: acc ?? toHex(wall.map(v => v * 0.5)), acc, roof: PH.cols.roof ? toHex(PH.cols.roof) : 0x6c8a73, roofSet: !!PH.cols.roof, src: PH.cols };
  try { localStorage.setItem(customKey(pending.name), JSON.stringify(c)); localStorage.setItem(styleKey(pending.name), 'custom'); } catch (e) {}
  $('#photo').hidden = true; renderStyles(pending.name); toast('사진 색을 우리 학교에 입혔어', true);
  if (S.playing && S.DATA && S.DATA.name === pending.name) { S.DATA.style = 'custom'; S.DATA.custom = c; if (pctNow() < 5) rebuild(); }
};
function renderStyles(name) {
  const box = $('#styles'); box.innerHTML = '';
  const cur = styleFor(name), cus = loadCustom(name);
  const opts = [['', '자동', null], ...(cus ? [['custom', '내 사진 색', cus]] : []), ...Object.entries(WALL_STYLES).map(([k, v]) => [k, v.label, v])];
  for (const [k, label, v] of opts) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sw' + (k === cur ? ' on' : '');
    const dot = document.createElement('i');
    dot.style.background = v ? (v.wall === 'brick' ? `linear-gradient(135deg,#b5583c,#${v.wt.toString(16).padStart(6, '0')})` : '#' + v.wt.toString(16).padStart(6, '0')) : 'conic-gradient(#b5583c,#f0e6d2,#f7f6f2,#c4c6c7,#b5583c)';
    const t = document.createElement('span'); t.textContent = label;
    b.append(dot, t);
    b.onclick = () => {
      try { k ? localStorage.setItem(styleKey(name), k) : localStorage.removeItem(styleKey(name)); } catch (e) {}
      renderStyles(name);
      if (S.playing && S.DATA && S.DATA.name === name) { S.DATA.style = k; if (pctNow() < 5) rebuild(); else toast('외벽 색은 다시 세울 때 바뀌어', true); }
    };
    box.append(b);
  }
  $('#stylebox').hidden = false;
}

/* ---------- 브이월드 키 ---------- */
function vwStatus() {
  const k = savedKey();
  $('#vwstate').textContent = k ? '내 키 사용 중: 학교를 고르면 실제 건물을 불러와' : '사이트 기본 키 사용 중 (따로 넣을 필요 없어)';
  $('#vwkey').value = k;
  $('#vwbox').classList.add('on');
}
$('#vwsave').onclick = async () => {
  const k = $('#vwkey').value.trim();
  setKey(k); vwStatus();
  if (!k) return;
  $('#vwstate').textContent = '키 확인 중…';
  try {
    await vworldBuildings(37.5658, 126.9745, 37.5668, 126.9758, k);
    $('#vwstate').textContent = '키가 잘 작동해. 이제 학교를 고르면 실제 건물을 불러와.';
  } catch (e) { $('#vwstate').textContent = '키 확인 실패: ' + e.message; }
};
$('#vwclear').onclick = () => { setKey(''); vwStatus(); };
$('#vworigin').textContent = location.host;
vwStatus();

/* ---------- 지도 패널 ---------- */
let map = null, layer = null, pending = null, marker = null, lastClick = null;
function info(s, err) { const el = $('#info'); el.textContent = s; el.classList.toggle('err', !!err); }
let vwErr = '';
async function loadAt(la, lo, name) {
  $('#go').disabled = true; $('#here').hidden = true; pending = null; lastClick = { la, lo, name, els: null, vw: null };
  const key = getKey();
  info(key ? '학교와 주변 동네를 불러오는 중… (브이월드 실제 건물 포함)' : '학교와 주변 동네를 불러오는 중…');
  if (map) { if (marker) marker.remove(); marker = L.marker([la, lo]).addTo(map); }
  const [o, v, bq] = await Promise.allSettled([
    fetchArea(la, lo, info),
    key ? vworldBuildings(la - 0.0036, lo - 0.0045, la + 0.0036, lo + 0.0045, key) : Promise.resolve(null),
    key ? vworldBldgInfo(la - 0.0017, lo - 0.0021, la + 0.0017, lo + 0.0021, key) : Promise.resolve(null),
  ]);
  const els = o.status === 'fulfilled' ? o.value : [];
  const vw = v.status === 'fulfilled' ? v.value : null;
  const bi = bq.status === 'fulfilled' ? bq.value : null;
  // 학교 땅(지번) → 지적도 경계
  const pnu = schoolPnu(bi, els, name || '', la, lo);
  let parcel = null;
  if (pnu) { info('학교 땅 경계(지적도) 불러오는 중…'); try { parcel = await vworldParcel(pnu, key); } catch (e) {} }
  lastClick.ex = { bi, pnu, parcel };
  vwErr = v.status === 'rejected' ? v.reason.message : '';
  if (o.status === 'rejected' && !vw) {
    info('지도 서버가 응답하지 않아. 여기에 학교를 새로 지을 수도 있어.', true);
    $('#here').hidden = false; return;
  }
  lastClick.els = els; lastClick.vw = vw;
  const d = parseArea(els, la, lo, name, vw, lastClick.ex);
  if (d.noSchool) {
    info('여기엔 지도에 등록된 학교가 없어. 이 자리에 학교를 지을 수 있어.' + (vwErr ? ` (브이월드: ${vwErr})` : ''), true);
    $('#here').hidden = false; return;
  }
  show(d);
}
/* ---------- 지도 편집: 건물 층수·종류, 빠진 건물/주차장 그리기, 담장 켜고 끄기 (학교마다 저장) ---------- */
const editKey = n => 'ss-edit-' + (n || '');
const bKey = b => b.ring.reduce((a, p) => [a[0] + p[0] / b.ring.length, a[1] + p[1] / b.ring.length], [0, 0]).map(v => Math.round(v)).join(',');
function loadEdit(n) { try { return { ov: {}, add: [], fence: [], ...JSON.parse(localStorage.getItem(editKey(n)) || '{}') }; } catch (e) { return { ov: {}, add: [], fence: [] }; } }
function saveEdit(n, e) { try { localStorage.setItem(editKey(n), JSON.stringify(e)); } catch (er) {} }
function applyEdits(d) {
  if (!d._base) d._base = { buildings: d.buildings.slice(), parking: (d.parking || []).slice() };
  const e = loadEdit(d.name);
  const bs = [];
  for (const b of d._base.buildings) {
    const o = e.ov[bKey(b)];
    if (o && o.del) continue;
    bs.push(o ? { ...b, levels: o.levels ?? b.levels, kind: o.kind ?? b.kind, fh: (o.kind ?? b.kind) === 'gym' ? ((o.levels ?? b.levels) <= 1 ? 9 : 6) : 3.6, est: false } : b);
  }
  const park = d._base.parking.slice();
  if (d.fromLL) for (const a of e.add) {
    const ring = a.ll.map(([la, lo]) => d.fromLL(la, lo));
    if (a.type === 'parking') park.push(ring);
    else bs.push({ ring, area: Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2), levels: a.levels || 3, kind: a.kind || 'b', fh: a.kind === 'gym' ? 9 : 3.6, label: '직접 그린 건물', drawn: a.ll });
  }
  d.buildings = bs; d.parking = park; d.fenceOff = new Set(e.fence);
}
let edLayer = null, draw = null;
function drawEditor(d) {
  if (!map || !d.toLL) return;
  if (edLayer) edLayer.remove();
  edLayer = L.layerGroup().addTo(map);
  const e = loadEdit(d.name);
  // 담장: 부지 경계 한 변씩 (초록 = 담 있음, 회색 점선 = 없음). 누르면 바뀜
  d.site.forEach((r, ri) => r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], k = `${ri}:${i}`, off = e.fence.includes(k);
    L.polyline([d.toLL(...p), d.toLL(...q)], { color: off ? '#9e9e9e' : '#2e7d32', weight: 7, opacity: 0.9, dashArray: off ? '4 6' : null })
      .bindTooltip(off ? '담 없음 (누르면 담 세우기)' : '담 있음 (누르면 없애기)').on('click', ev => {
        L.DomEvent.stop(ev); const E2 = loadEdit(d.name); const j = E2.fence.indexOf(k); j >= 0 ? E2.fence.splice(j, 1) : E2.fence.push(k); saveEdit(d.name, E2); applyEdits(d); drawEditor(d);
      }).addTo(edLayer);
  }));
  for (const ring of d.parking || []) L.polygon(ring.map(([x, z]) => d.toLL(x, z)), { color: '#455a64', weight: 1, fillColor: '#90a4ae', fillOpacity: 0.45 }).bindTooltip('주차장').addTo(edLayer);
  const col = d.source === 'vworld' ? '#1e88e5' : d.auto ? '#ff9800' : '#e53935';
  for (const b of d.buildings) {
    const pg = L.polygon(b.ring.map(([x, z]) => d.toLL(x, z)), { color: b.kind === 'gym' ? '#8e24aa' : col, weight: 2, dashArray: b.est || d.auto ? '5 4' : null, fillOpacity: 0.35 })
      .bindTooltip(`${b.label || ''} ${b.levels}층${b.kind === 'gym' ? ' 체육관' : ''}${b.est ? ' (층수 추정 · 눌러서 고치기)' : ''}`).addTo(edLayer);
    pg.on('click', ev => { L.DomEvent.stop(ev); openBEdit(d, b); });
  }
  if (draw) L.polyline(draw.pts, { color: draw.type === 'parking' ? '#455a64' : '#ff9800', weight: 3, dashArray: '6 4' }).addTo(edLayer);
}
function openBEdit(d, b) {
  const box = $('#bedit'); box.hidden = false;
  box.querySelector('.bname').textContent = b.label || '건물';
  box.querySelector('.blv').textContent = b.levels + '층';
  box.querySelector('.bgym').classList.toggle('on', b.kind === 'gym');
  const upd = ch => {
    const E2 = loadEdit(d.name);
    if (b.drawn) { const a = E2.add.find(x => JSON.stringify(x.ll) === JSON.stringify(b.drawn)); if (a) { if (ch.del) E2.add.splice(E2.add.indexOf(a), 1); else Object.assign(a, ch); } }
    else { const k = bKey(d._base.buildings.find(x => bKey(x) === bKey(b)) || b); E2.ov[k] = { ...(E2.ov[k] || {}), levels: b.levels, kind: b.kind, ...ch }; }
    saveEdit(d.name, E2); applyEdits(d); drawEditor(d); show(d, true);
    const nb = d.buildings.find(x => bKey(x) === bKey(b));
    if (nb && !ch.del) openBEdit(d, nb); else box.hidden = true;
  };
  box.querySelector('.bminus').onclick = () => upd({ levels: Math.max(1, b.levels - 1) });
  box.querySelector('.bplus').onclick = () => upd({ levels: Math.min(12, b.levels + 1) });
  box.querySelector('.bgym').onclick = () => upd({ kind: b.kind === 'gym' ? 'b' : 'gym' });
  box.querySelector('.bdel').onclick = () => upd({ del: true });
  box.querySelector('.bclose').onclick = () => { box.hidden = true; };
}
function startDraw(type) { if (!pending) return; draw = { type, pts: [] }; $('#drawbar').classList.add('on'); $('#drawhint').textContent = type === 'parking' ? '주차장 모서리를 차례로 눌러 줘' : '빠진 건물 모서리를 차례로 눌러 줘'; drawEditor(pending); }
function endDraw(save) {
  if (save && draw && draw.pts.length >= 3 && pending) {
    const E2 = loadEdit(pending.name); E2.add.push({ ll: draw.pts, type: draw.type, levels: 3, kind: 'b' }); saveEdit(pending.name, E2);
    applyEdits(pending);
  }
  draw = null; $('#drawbar').classList.remove('on'); $('#drawhint').textContent = '';
  if (pending) { drawEditor(pending); show(pending, true); }
}
$('#dbuild').onclick = () => startDraw('b');
$('#dpark').onclick = () => startDraw('parking');
$('#ddone').onclick = () => endDraw(true);
$('#dcancel').onclick = () => endDraw(false);
$('#dreset').onclick = () => { if (!pending) return; try { localStorage.removeItem(editKey(pending.name)); } catch (e) {} applyEdits(pending); drawEditor(pending); show(pending, true); };

function show(d, keepView) {
  pending = d;
  if (!d._base) applyEdits(d);
  if (map && d.toLL) {
    if (layer) layer.remove();
    layer = L.featureGroup(d.buildings.map(b => L.polygon(b.ring.map(([x, z]) => d.toLL(x, z)), { opacity: 0, fillOpacity: 0 })));
    drawEditor(d);
    if (!keepView) map.fitBounds(L.featureGroup(d.site.map(r => L.polygon(r.map(([x, z]) => d.toLL(x, z))))).getBounds(), { padding: [20, 20], maxZoom: 18 });
    $('#edbar').hidden = false;
  }
  const top = Math.max(...d.buildings.map(b => b.levels));
  const src = d.source === 'vworld' ? '실제 건물(브이월드)' : d.auto ? '건물 정보가 없어 자동 배치' : '건물: 오픈스트리트맵';
  info(`${d.name} · 건물 ${d.buildings.length}개 · 최고 ${top}층 · ${src} · 주변 건물 ${d.city.buildings.length}채` + (vwErr ? ` · 브이월드 실패: ${vwErr}` : ''), !!vwErr);
  $('#go').disabled = false;
  renderStyles(d.name);
}
async function search(q) {
  const box = $('#results'); box.innerHTML = ''; info('찾는 중…');
  let list = [];
  const add = arr => { for (const x of arr) if (!list.some(y => Math.abs(y.lat - x.lat) < 0.0008 && Math.abs(y.lon - x.lon) < 0.0008)) list.push(x); };
  const tries = [q];
  if (!/학교|초|중|고|대/.test(q)) tries.push(q + ' 학교');
  for (const t of tries) {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&countrycodes=kr&accept-language=ko&q=${encodeURIComponent(t)}`);
      if (r.ok) add((await r.json()).map(x => ({ name: x.name || x.display_name.split(',')[0], sub: x.display_name.split(',').slice(1, 5).join(','), lat: +x.lat, lon: +x.lon, school: x.type === 'school' })));
    } catch (e) {}
  }
  try {
    const r = await fetch(`https://photon.komoot.io/api/?limit=10&bbox=124,33,132,39&q=${encodeURIComponent(q)}`);
    if (r.ok) add((await r.json()).features.map(f => ({ name: f.properties.name || q, sub: [f.properties.state, f.properties.city, f.properties.district].filter(Boolean).join(' '), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], school: f.properties.osm_value === 'school' })));
  } catch (e) {}
  list.sort((a, b) => (b.school - a.school) || (b.name.includes(q) - a.name.includes(q)));
  if (!list.length) return info('검색 결과가 없어. 지도에서 학교 자리를 직접 클릭해 봐.', true);
  info(`${list.length}곳 찾았어. 골라 줘.`);
  for (const x of list.slice(0, 10)) {
    const b = document.createElement('button'); b.type = 'button';
    const t = document.createElement('div'); t.textContent = x.name;
    const s = document.createElement('small'); s.textContent = x.sub;
    b.append(t, s);
    b.onclick = () => { box.innerHTML = ''; if (map) map.setView([x.lat, x.lon], 17); loadAt(x.lat, x.lon, x.name); };
    box.append(b);
  }
}
$('#sform').addEventListener('submit', e => { e.preventDefault(); const q = $('#q').value.trim(); if (q) search(q); });
$('#go').onclick = () => { if (pending) { audio(); startPlaying(pending); } };
$('#here').onclick = () => {
  if (!lastClick) return;
  const nm = lastClick.name || $('#dname').value.trim() || '우리 학교';
  const d = buildAt(lastClick.els, lastClick.la, lastClick.lo, nm, lastClick.vw);
  show(d);
  $('#here').hidden = true;
};
$('#demo').onclick = () => { audio(); startPlaying(demoSchool($('#dname').value.trim() || '우리 학교')); };
try {
  map = L.map('map').setView([37.5665, 126.978], 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap 기여자' }).addTo(map);
  map.on('click', e => {
    if (draw) { draw.pts.push([e.latlng.lat, e.latlng.lng]); drawEditor(pending); return; }
    loadAt(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6));
  });
} catch (e) { $('#map').textContent = '지도를 불러오지 못했어.'; }

/* ---------- 타격감: 코인 숫자 튀어오르기, 화면 번쩍 ---------- */
const PV = new THREE.Vector3();
function pop(text, at) {
  PV.copy(at).project(camera);
  if (PV.z > 1) return;
  const el = document.createElement('div'); el.className = 'pop h'; el.textContent = text;
  el.style.left = ((PV.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - PV.y) / 2 * innerHeight) + 'px';
  $('#pops').append(el); setTimeout(() => el.remove(), 1000);
}
hit.flash = a => { const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = a; requestAnimationFrame(() => { f.style.transition = 'opacity .35s'; f.style.opacity = 0; }); };

/* ---------- 메인 루프 ---------- */
let last = performance.now(), acc = 0, hudT = 0;
const lastShake = new THREE.Vector3(), mg = new THREE.Vector3();
const perf = { sum: 0, n: 0 };
let popT = 0;
function tick(real) {
  // 히트스톱: 큰 한 방이 들어가면 아주 잠깐 세상이 멈칫한다
  let stop = false;
  if (hit.stop > 0) { hit.stop -= real; stop = true; }
  const dt = real * (S.slow ? 0.25 : 1) * (stop ? 0.06 : 1);
  S.clock += dt;
  if (S.W) {
    S.mouseG = groundPoint(mg) ? mg : null;
    if (S.playing) moveCam(real);
    updateWeapons(dt, real);
    if (!stop) {
      acc += real; let steps = 0;
      while (acc >= 1 / 60 && steps < 2) { stepPhysics(); acc -= 1 / 60; steps++; }
      if (steps === 2) acc = 0;
    }
    syncDyn();
    supportTick(dt, toast);
    hudT += real; if (hudT > 0.2 && S.playing) { hudT = 0; updateHud(); }
    if (S.playing) refreshTools(true);
    popT += real;
    if (popT > 0.35) { popT = 0; if (S.coinTick > 0 && S.playing) { pop(`+${S.coinTick.toLocaleString('ko-KR')}`, hit.at); S.coinTick = 0; } }
  }
  dustFx.update(dt); bitFx.update(dt); fireFx.update(dt);
  camera.position.sub(lastShake);
  controls.autoRotate = !S.playing; controls.autoRotateSpeed = 0.5;
  controls.update();
  camTarget.value.copy(controls.target);
  shake.v = Math.min(shake.v, 2.5) * Math.exp(-real * 5);
  lastShake.set((Math.random() - 0.5) * shake.v, (Math.random() - 0.5) * shake.v, (Math.random() - 0.5) * shake.v);
  camera.position.add(lastShake);
  render();
}
function loop(now) {
  requestAnimationFrame(loop);
  const gap = (now - last) / 1000; last = now;
  // 느린 컴퓨터면 그래픽을 자동으로 한 단계 낮춘다 (창이 숨겨져 멈춘 시간은 빼고)
  if (S.playing && gap < 0.2) {
    perf.sum += gap; perf.n++;
    if (perf.n >= 120) {
      const avg = perf.sum / perf.n; perf.sum = perf.n = 0;
      if (avg > 0.036 && Q.name !== 'low') { const nx = Q.name === 'high' ? 'mid' : 'low'; setQ(nx); toast(`느려서 그래픽을 '${QUALITY[nx].label}'(으)로 낮췄어 · G로 바꿀 수 있어`, true); }
    }
  }
  tick(Math.min(0.05, gap));
}

window.__game = { get W() { return S.W; }, S, tick, build, demoSchool, parseArea, buildAt, fetchArea, startPlaying, show, pickWeapon, camera };
loadMsg('물리 엔진 준비 중…');
await RAPIER.init();
loadMsg('기본 학교 짓는 중…');
await build(demoSchool('우리 학교'));
loadMsg('무기 준비 중…'); $('#load').classList.remove('hide');
await new Promise(r => setTimeout(r, 30));
prewarm(render);
$('#load').classList.add('hide');
requestAnimationFrame(loop);
