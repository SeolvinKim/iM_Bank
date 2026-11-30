// 그려진 A2UI 화면을 정답(설계/catalog/scenarios.json의 expect)과 규제 규칙(rules.json)에 맞춰 본다.
// 화면을 읽고, 슬라이더를 옮기고, 버튼을 눌러 본다. 은행을 부른 기록(log)과 화면 글자를 대조한다.
import { TOOLS } from '../../bank/load.ts';
import { pick, formatWon, formatDay } from './im.jsx';

const wait = ms => new Promise(r => setTimeout(r, ms));
const flat = s => String(s).replace(/[\s,]/g, '');
const nameOf = id => TOOLS.find(t => t.id === id)?.name;
const last = (log, id) => log.findLast(l => l.id === id && l.ok && !l.button);
const at = (log, path) => { const [, id, rest] = path.match(/^([TW]\d+)\.?(.*)$/); return pick(last(log, id)?.result, rest); }; // 'T9.prepayment.account_id', 'T4[0].missed_rate'
const shown = v => (typeof v !== 'number' ? [formatDay(v), String(v)] : Number.isInteger(v) && Math.abs(v) >= 1000 ? [formatWon(v), v.toLocaleString('ko-KR'), String(v)] : [String(v)]);
const setRange = (el, v) => { // React가 값 변경을 알아채게
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
};
const ASSUME = new Set(TOOLS.flatMap(t => Object.entries(t.inputSchema.properties ?? {}).filter(([, s]) => s['x-user-assumption']).map(([k]) => k)));

export async function runChecks(api, sc) {
  const out = [], add = (label, pass, note = '') => out.push({ label, pass: !!pass, note });
  const root = api.root(), { log, sliders, binds } = api.pane, e = sc.expect;
  const text = () => (root.innerText || '').replace(/\s+/g, ' ').trim();
  const t0 = text(), crash = root.querySelector('.im-crash');
  add('화면이 그려졌다', t0.length > 10 && !crash, crash ? crash.innerText.slice(0, 160) : `글자 ${t0.length}자`);

  for (const c of e.calls) {
    const want = Object.entries(c.args ?? {});
    add(`은행 함수 ${nameOf(c.tool)}를 질문 조건대로 불렀다`, log.some(l => l.id === c.tool && l.ok && want.every(([k, v]) => l.args[k] === v)),
      want.length ? '정답 조건: ' + want.map(([k, v]) => `${k}=${v}`).join(', ') : log.find(l => l.id === c.tool && !l.ok)?.issues.join(', ') ?? '');
  }
  // 구성은 모델이 정한다. 최소 개수만 보고, 넣지 말라고 한 것(정답 최대 0)만 막는다
  const n = sel => root.querySelectorAll(sel).length, cnt = { chart: n('.im-vis'), slider: n('input[type=range]'), button: n('.a2ui-button') };
  const kinds = [...new Set([...root.querySelectorAll('.im-vis,.im-stat,.im-check,.im-callout,.im-tag,.im-kv')].map(el => el.className.split(' ')[0].replace('im-', '')))];
  add('필요한 부품이 있다', Object.entries(e.parts).every(([k, [lo, hi]]) => cnt[k] >= lo && (hi > 0 || cnt[k] === 0)),
    `시각 부품 ${cnt.chart}(${kinds.join(', ')}), 슬라이더 ${cnt.slider}, 버튼 ${cnt.button}`);
  const miss = e.numbers.filter(x => { const v = at(log, x.path); return v == null || !shown(v).some(s => flat(t0).includes(flat(s))); });
  add('화면 숫자가 은행 계산과 같다', !miss.length, miss.length ? '안 보인다: ' + miss.map(x => x.label).join(', ') : e.numbers.map(x => `${x.label} ${shown(at(log, x.path))[0]}`).join(', '));

  if (e.slider) {
    const { tool, arg } = e.slider, was = last(log, tool)?.args[arg];
    let now = was;
    for (const el of root.querySelectorAll('input[type=range]')) {
      const min = +el.min, max = +el.max, step = +el.step || 1, to = f => min + Math.round(((max - min) * f) / step) * step;
      setRange(el, to(0.25) === +el.value ? to(0.75) : to(0.25));
      await wait(300);
      now = last(log, tool)?.args[arg];
      if (now !== was) break;
    }
    add('슬라이더를 움직이면 은행이 다시 계산한다', now !== was && text() !== t0, now !== was ? `${arg}: ${was} → ${now}` : `${arg}를 바꾸는 슬라이더가 없다`);
  }

  if (e.button) {
    const want = nameOf(e.button.tool);
    let hit, sheet = false;
    for (const b of root.querySelectorAll('.a2ui-button')) {
      const n0 = log.length;
      b.click(); await wait(200);
      hit = log.slice(n0).find(l => l.button && l.name === want);
      sheet = !!root.querySelector('.im-sheet');
      api.closeSheet(); await wait(60);
      if (hit) break;
    }
    const bad = !hit ? `${want}를 부르는 버튼이 없다` : !hit.ok ? '은행이 받지 않았다: ' + hit.issues.join(', ') : hit.result.status === 'blocked' ? hit.result.reason
      : Object.entries(e.button.with ?? {}).find(([k, v]) => hit.args[k] !== v)?.[0] ?? Object.entries(e.button.bind ?? {}).find(([k, p]) => hit.args[k] !== at(log, p))?.[0];
    add('버튼이 화면 값을 은행 기능으로 넘기고 확인 화면이 뜬다', !bad && sheet, bad ? (hit?.ok && hit.result.status !== 'blocked' ? `${bad} 값이 다르다: ${hit.args[bad]}` : bad) : `${want}(${JSON.stringify(hit.args)})`);
  }

  // 규제 규칙. ponytail: G2(요약 문장에 조건을 함께 쓴다)는 글자만으로 가릴 수 없어 자동 검사하지 않는다. 사람이 본다
  const mine = sliders.filter(s => binds.some(([k, p]) => p === s.path && ASSUME.has(k))), t1 = flat(root.textContent); // 접어 둔 기준 문장도 센다
  const basis = log.findLast(l => l.ok && Array.isArray(l.result?.basis))?.result.basis;
  const RULE = {
    G1: () => ['G1 가정 슬라이더에 "가정"이라고 적었다', mine.every(s => String(s.label).includes('가정')), mine.map(s => s.label).join(', ') || '가정 슬라이더 없음'],
    G3: () => { const g = mine.filter(s => binds.some(([k, p]) => p === s.path && /growth|return/.test(k))); return ['G3 상승률 슬라이더가 손실 구간을 보여 준다', g.every(s => s.min < 0), g.map(s => `${s.label} 최소 ${s.min}`).join(', ') || '상승률 슬라이더 없음']; },
    G5: () => ['G5 비교 기준을 밝혔다', basis ? basis.every(b => t1.includes(flat(b))) : t1.includes('기준'), basis ? `은행 기준 문장 ${basis.length}개` : '"기준" 문장'],
    G6: () => { const v = text().match(/받을 수 있어요|승인돼요|승인됩니다|대출이 나와요/); return ['G6 자격·심사 결과를 판정하지 않았다', !v, v?.[0] ?? '']; },
  };
  for (const id of sc.rules) if (RULE[id]) add(...RULE[id]());
  return out;
}
