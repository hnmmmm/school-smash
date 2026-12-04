// 돈(코인), 산 무기, 스킬 트리, 학교를 부순 횟수. 이 브라우저에만 저장된다
import { S } from './state.js?v=20261205015818';

const SAVE = 'ss-save-v1';
const base = { coins: 0, owned: ['ball', 'hammer'], clears: 0, bangsan: 0, secret: false, earned: 0, skills: {} };
let st = { ...base };
try { st = { ...base, ...JSON.parse(localStorage.getItem(SAVE) || '{}') }; st.skills = st.skills || {}; } catch (e) {}
let dirty = false, frac = 0;

// 스킬 트리: 두 갈래(수익 / 파괴), 위 칸을 찍어야 아래 칸이 열린다
export const SKILLS = [
  { id: 'coin', branch: '수익', name: '돈벌이', max: 5, base: 800, desc: l => `부술 때 받는 코인 +${l * 15}%`, req: null },
  { id: 'debris', branch: '수익', name: '잔해 수당', max: 3, base: 1500, desc: l => `저절로 무너진 블록 코인 +${l * 40}%`, req: ['coin', 2] },
  { id: 'clear', branch: '수익', name: '완파 보너스', max: 3, base: 2500, desc: l => `90% 완파 보너스 ${(3000 + l * 2500).toLocaleString('ko-KR')}코인`, req: ['debris', 1] },
  { id: 'dmg', branch: '파괴', name: '파괴력', max: 5, base: 1000, desc: l => `모든 무기 피해 +${l * 10}%`, req: null },
  { id: 'rad', branch: '파괴', name: '폭발 범위', max: 3, base: 2000, desc: l => `모든 무기 범위 +${l * 7}%`, req: ['dmg', 2] },
  { id: 'cd', branch: '파괴', name: '쿨타임 감소', max: 5, base: 1500, desc: l => `모든 쿨타임 -${l * 8}%`, req: ['rad', 1] },
];
export const skillCost = (sk, lvl) => Math.round(sk.base * Math.pow(lvl + 1, 1.6) / 50) * 50;

export const E = {
  get coins() { return Math.floor(st.coins); },
  get clears() { return st.clears; },
  get bangsan() { return st.bangsan; },
  get secret() { return st.secret; },
  lvl: id => st.skills[id] || 0,
  get coinMul() { return 1 + 0.15 * this.lvl('coin'); },
  get debrisMul() { return 1 + 0.4 * this.lvl('debris'); },
  get clearBonus() { return 3000 + 2500 * this.lvl('clear'); },
  get dmgMul() { return 1 + 0.1 * this.lvl('dmg'); },
  get radMul() { return 1 + 0.07 * this.lvl('rad'); },
  get cdMul() { return 1 - 0.08 * this.lvl('cd'); },
  owns: id => st.owned.includes(id) || (id === 'gas' && st.secret),
  // 블록 값(원) → 코인. 벽 1칸 12코인, 기둥 25코인, 유리 3코인 (스킬로 늘어남)
  earnWon(won) {
    frac += won / 100000 * this.coinMul * (S.collapsing ? this.debrisMul : 1);
    if (frac >= 1) { const n = Math.floor(frac); frac -= n; st.coins += n; st.earned += n; S.coinTick = (S.coinTick || 0) + n; dirty = true; }
  },
  add(n) { st.coins += n; st.earned += n; dirty = true; },
  buy(id, price) { if (st.coins < price || this.owns(id)) return false; st.coins -= price; st.owned.push(id); dirty = true; this.save(); return true; },
  canSkill(sk) { const l = this.lvl(sk.id); if (l >= sk.max) return 'max'; if (sk.req && this.lvl(sk.req[0]) < sk.req[1]) return 'locked'; return st.coins >= skillCost(sk, l) ? 'ok' : 'poor'; },
  buySkill(sk) { if (this.canSkill(sk) !== 'ok') return false; st.coins -= skillCost(sk, this.lvl(sk.id)); st.skills[sk.id] = this.lvl(sk.id) + 1; dirty = true; this.save(); return true; },
  // 파괴율 90%를 넘긴 학교 하나를 기록. 방산중학교를 10번 부수면 비밀 무기
  clear(name) {
    st.clears++;
    let unlocked = false;
    if (/방산중/.test(name || '')) { st.bangsan++; if (st.bangsan >= 10 && !st.secret) { st.secret = true; unlocked = true; } }
    dirty = true; this.save();
    return unlocked;
  },
  save() { if (!dirty) return; dirty = false; try { localStorage.setItem(SAVE, JSON.stringify(st)); } catch (e) {} },
};
setInterval(() => E.save(), 3000);
addEventListener('beforeunload', () => E.save());
