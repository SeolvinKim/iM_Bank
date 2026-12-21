// iM뱅크 A2UI 화면 칸. 부품 정의는 parts.js, 부품 그림은 im-parts.jsx, 여기는 은행 함수 연결과 화면 칸·확인 화면이다.
// 숫자는 가짜 은행(프로토타입/bank)이 만든다. 슬라이더가 값을 바꾸면 은행 함수가 AI 없이 다시 계산된다.
// 버튼을 누르면 앱이 은행 기능을 불러 고정 확인 화면(Sheet)을 띄운다. 확인 화면은 AI가 만들지 않는다.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { z } from 'zod'; // A2UI와 같은 zod 3이어야 한다. 4와 섞이면 스키마가 깨진다(package.json)
import { ComponentContext, GenericBinder, MessageProcessor, createFunctionImplementation } from '@a2ui/web_core';
import { ButtonApi, basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { A2uiSurface } from '@a2ui/react';
import { A2uiRequestProcessor, StreamedAnswer } from '@a2ui/agent';
import DESIGN from '../../../설계/catalog/a2ui_catalog.json';
import FIELDS from '../../../설계/catalog/fields.json';
import { repair } from './repair.js';
import { situationOf } from '../../bank/situation.ts';
import { TOOLS, REF, SCENARIOS, PERSONAS } from '../../bank/load.ts';
import { homeBank } from './home-route.js';
import { IM_PARTS, num, formatWon, formatDay, formatFullDay } from './im-parts.jsx';
import './im.css';

export { formatWon, formatDay, formatFullDay };

// 가상 고객마다 은행 하나. 화면 칸(ImPane)이 persona로 고른다. 기본은 김
const SESSIONS = homeBank;
const session = SESSIONS.kim;
export const TODAY = session.today;
const PANES = new WeakMap(); // 화면의 데이터 모델 → 가상 고객과 계산 기본값
const paneOf = dm => PANES.get(dm) ?? PANES.set(dm, { defaults: {} }).get(dm);

// "curve[].balance_won"의 []는 모든 항목, "[0].items"의 [0]은 그 번째. 경로 배열이면 값 배열
export function pick(o, path) {
  if (Array.isArray(path)) return path.map(p => pick(o, p));
  const go = (v, ts) => (!ts.length ? v : ts[0] === '[]' ? (Array.isArray(v) ? v.map(x => go(x, ts.slice(1))) : []) : go(v?.[ts[0].replace(/[[\]]/g, '')], ts.slice(1)));
  return go(o, String(path ?? '').match(/\[\d*\]|[^.[\]]+/g) ?? []);
}

/* ── 함수: 은행 도구 8개 + formatWon ── */
const DYN = { integer: CommonSchemas.DynamicNumber, number: CommonSchemas.DynamicNumber, string: CommonSchemas.DynamicString, boolean: CommonSchemas.DynamicBoolean };
const bankFn = t => {
  const props = t.inputSchema.properties, req = t.inputSchema.required ?? [];
  const schema = z.object({ pick: z.union([z.string(), z.array(z.string())]),
    ...Object.fromEntries(Object.entries(props).map(([k, s]) => [k, req.includes(k) ? (DYN[s.type] ?? CommonSchemas.DynamicValue) : (DYN[s.type] ?? CommonSchemas.DynamicValue).nullish()])) });
  return createFunctionImplementation({ name: t.name, returnType: 'any', schema, description: DESIGN.functions[t.name].description }, (a, ctx) => {
    const args = {};
    // 모델이 엉뚱한 경로를 이어도(예: deposit_to=$/months) 화면 전체가 비지 않게, 형식·선택지에 안 맞는 값은 버리고 은행 기본값을 쓴다
    const fits = (s, v) => (s.enum ? s.enum.includes(v) : s.type === 'integer' || s.type === 'number' ? Number.isFinite(Number(v)) && typeof v !== 'boolean' : s.type === 'boolean' ? typeof v === 'boolean' : s.type === 'string' ? typeof v === 'string' : true);
    for (const k of Object.keys(props)) if (a[k] != null && a[k] !== '' && fits(props[k], a[k])) args[k] = props[k].type === 'integer' ? Math.round(a[k]) : props[k].type === 'number' ? Number(a[k]) : a[k];
    const pane = paneOf(ctx.dataModel);
    if (pane.tool && t.name !== pane.tool) return undefined;
    // 이전 질문의 리터럴이 재사용되더라도 비조절 인자는 현재 앱 경로(또는 은행 기본값)만 쓴다.
    if (pane.bankArgs) for (const k of Object.keys(args)) if (!FIELDS[t.name].controls.some(c => c.path === '$/' + k)) delete args[k];
    const r = (pane.session ?? session).call(t.name, { ...args, ...pane.bankArgs });
    if (!r.ok) return undefined;
    // 비워 둔 인자는 은행이 쓴 기본값을 적어 둔다. 칸이 그 값을 슬라이더 경로에 채운다
    for (const k of Object.keys(props)) if (!(k in args)) {
      const d = r.result?.[k] ?? r.result?.assumptions?.find?.(x => x.key === k)?.value;
      if (d != null && pane.defaults[k] !== d) { pane.defaults[k] = d; pane.onDefault?.(); }
    }
    const first = p => (Array.isArray(r.result) && !String(p).startsWith('[') ? '[0].' + p : p);
    return pick(r.result, Array.isArray(a.pick) ? a.pick.map(first) : first(a.pick));
  });
};
const wonFn = createFunctionImplementation({ name: 'formatWon', returnType: 'string', schema: z.object({ value: CommonSchemas.DynamicNumber }), description: DESIGN.functions.formatWon.description }, a => formatWon(a.value));

export const imCatalog = basicCatalog.derive({
  catalogId: DESIGN.catalogId,
  components: ['Text', 'Row', 'Column', 'List', 'Card', 'Divider', 'Button', 'Slider', ...IM_PARTS],
  functions: ['formatString', 'formatNumber', 'formatDate', wonFn, ...TOOLS.filter(t => t.call === 'model').map(bankFn)],
  instructions: DESIGN.instructions.split('\n').slice(2).join('\n'), // 앞 두 줄은 A2UI 기본 문구라 겹친다
});
const MODEL_TOOLS = TOOLS.filter(t => t.call === 'model');
const HEAD = `iM뱅크 앱의 홈 대화 화면이다. 고객이 말로 물으면 그 자리에 화면을 보여 준다. 오늘은 ${TODAY}.
화면의 글자는 모두 한국어로 쓴다. 모바일 화면(폭 360px)이다. 설명 글 없이 화면만 답한다.`;

/* ── 질문 하나를 두 번에 나눠 시킨다: ① 은행 계산 고르기 ② 그 계산의 상황 요약을 보고 화면 쓰기 ── */
// ① 화면을 쓰기 전에 은행이 계산해야 상황 요약이 나온다. 그래서 어느 계산인지와 질문에 나온 값만 먼저 받는다
const toolLine = t => `- ${t.name}(${Object.entries(t.inputSchema.properties).map(([k, s]) => k + ': ' + String(s.description ?? s.type).split('.')[0]).join(', ')}): ${t.description.split('.')[0]}`;
export const routerPrompt = () => `고객 질문에 답할 은행 계산 하나를 고른다. 오늘은 ${TODAY}.
JSON 한 줄만 답한다: {"tool":"이름","args":{}}
args에는 질문에 나온 값만 넣는다(금액은 원 단위 정수, 기간은 개월 수). 질문에 없는 값은 넣지 않는다.
인자를 질문에서 알 수 없어도 질문에 맞는 계산을 고른다. 비운 인자는 은행이 고객 기록으로 채운다.

${MODEL_TOOLS.map(toolLine).join('\n')}`;
export function parseRoute(text) {
  let j; try { j = JSON.parse(/\{[\s\S]*\}/.exec(text)[0]); } catch { return null; }
  const t = MODEL_TOOLS.find(x => x.name === j.tool); if (!t) return null;
  return { tool: t.name, args: Object.fromEntries(Object.entries(j.args ?? {}).filter(([k, v]) => k in t.inputSchema.properties && v != null && v !== '')) };
}
// 은행이 그 고객의 결과를 계산해 상황 낱말만 돌려준다. 금액은 모델로 가지 않는다
// 질문에 없는 조절 값은 화면과 같은 처음 값(값 사전의 defaults)으로 계산한다. 목돈 질문에 기한이 없으면 36개월
export const calculationFor = (persona, route) => {
  const f = FIELDS[route.tool], start = Object.fromEntries(Object.entries(f?.defaults ?? {}).filter(([k]) => f.params.includes(k)));
  return (SESSIONS[persona] ?? session).call(route.tool, { ...start, ...route.args, ...route.bankArgs });
};
export const situationFor = (persona, route) => {
  const r = calculationFor(persona, route);
  return r.ok ? situationOf(route.tool, r.result) : [];
};
// ② 고른 계산 하나만 실은 지시문. 계산 18개를 모두 싣는 것보다 짧다
// 버튼은 앱이 붙이므로 지시문에서 버튼 절만 뺀다. 그 뒤의 틀 예시는 남기고, 예시 안의 버튼·버튼 라벨 줄과 그 참조만 지운다
export function bodyInstructions(text) {
  const [rules, rest = ''] = text.split('### 끝: 은행 기능 버튼'), at = rest.indexOf('## 틀 예시');
  let examples = at < 0 ? '' : rest.slice(at).replace('calc_tool, some_action은', 'calc_tool은').replace('은행 함수와 버튼을', '은행 함수를');
  for (const [, button, label] of [...examples.matchAll(/^(\w+) = Button\((\w+)/gm)]) {
    examples = examples.replace(new RegExp(`^(?:${button}|${label}) = .*\\n`, 'gm'), '').replace(new RegExp(`\\b${button}, |, ${button}\\b`, 'g'), '');
  }
  return rules.split('\n').filter(line => !line.includes('Button')).join('\n') + examples;
}
const catalogs = {};
const catalogFor = tool => (catalogs[tool] ??= basicCatalog.derive({ catalogId: DESIGN.catalogId, components: ['Text', 'Row', 'Column', 'List', 'Card', 'Divider', 'Slider', ...IM_PARTS],
  functions: ['formatString', 'formatNumber', 'formatDate', wonFn, bankFn(TOOLS.find(t => t.name === tool))],
  instructions: bodyInstructions(DESIGN.instructions.split('\n').slice(2).join('\n')).replace('은행 기능 버튼과 FollowUps', 'FollowUps').replace(/은행 함수\([^)]*\)에서만/, `은행 함수(${tool})에서만`) }));
// 지시문은 계산마다 같게 둔다(모델 쪽 캐시가 맞는다). 질문마다 바뀌는 질문 값·고객 상황은 imAsk로 질문 쪽에 붙인다
// 시간에 따른 잔액: 같은 배열에 날짜(on)나 개월(month) 칸이 있는 잔액 칸만. loans[].balance_won 같은 계좌별 잔액은 시계열이 아니다
export const seriesOf = f => f.paths.filter(p => /\[\]\.\w*balance_won$/.test(p) && ['on', 'month'].some(k => f.paths.includes(p.replace(/\[\]\..*$/, '[].' + k))));
export function imPrompt(route) {
  if (!route) return HEAD + '\n\n' + new A2uiRequestProcessor([imCatalog]).promptSnippet;
  const f = FIELDS[route.tool], knobs = f.controls.map(c => c.path), series = seriesOf(f);
  const part = f.split.length ? 'Split' : 'Knobs', names = f.controls.map(c => /"([^"]+)"/.exec(c.line)?.[1]).join(', ');
  const has = path => f.paths.includes(path);
  const hints = [has('items[].status') && '조건별 충족 여부 → Checklist', (has('debits[].on') || has('events[].on')) && '날짜와 금액 → Timeline',
    has('basis[]') && route.tool.startsWith('compare_') && '대안별 비용 → Compare, 비교 근거 → Notes(fold=true)',
    has('parts[].amount_won') && (f.split.length ? '나가는 돈과 남는 돈 → Waterfall (구성 띠는 Split에 포함)' : '전체 중 구성 → Share(donut)'),
    has('capacity_won') && has('monthly_needed_won') && '여력과 필요액 → Progress(ring/half)',
    has('allocation') && '배분 전후 차이 → Compare', has('items[].monthly_won') && '항목 금액 순위 → Bars',
    has('rows[].share_pct') && "묶음별 합계 rows[].label·rows[].amount_won → 달별 묶음이면 LineChart나 Bars, 항목·가맹점별이면 Bars나 Share(donut), 요일별이면 Bars. 가장 큰 묶음 top.label·top.share_pct → Stat이나 Callout. 최근 거래 recent[] → KeyValue"].filter(Boolean);
  // 출력 구조에 이 값들이 있으면 빠뜨리지 않는다. 상황 낱말은 질문 쪽에 붙으므로 지시문은 계산마다 같다
  const keep = [
    has('short_on') && has('usual_daily_won') && "상황에 '월급 전에 잔액 부족'이 있으면 맨 위 Callout(status=\"warn\")에 하루 지출(daily_spend_won)과 잔액이 바닥나는 날(short_on)을 먼저 알린다. '평소 속도면 …'이 있으면 평소 하루 지출(usual_daily_won)과 견준다. 나갈 돈(debits_total_won)·쓸 수 있는 돈(spendable_won)·하루에 쓸 수 있는 돈(safe_daily_won)도 넣는다",
    has('pace.short_on') && "상황에 '월급까지 잔액 여유'와 '이번 달 속도면 월급 전 잔액 부족'이 함께 있으면, 고객이 정한 하루 지출(daily_spend_won)로는 월급날까지 버틴다. 맨 위 결론은 버틴다는 것이고(Callout status=\"good\"), 부족 경고는 '이번 달 속도(하루 pace.daily_won)라면 pace.short_on에 부족'처럼 그 조건을 밝혀서만 쓴다. 고객이 정한 하루 지출로 부족하다고 쓰지 않는다",
    has('monthly_comparison_won.supported') && "상황에 '이자 지원 지역·연령 해당(자격 미확인)'이 있으면 Compare에 monthly_comparison_won.rent, monthly_comparison_won.jeonse, monthly_comparison_won.supported 셋과 notes=compare_rent_vs_jeonse(\"monthly_comparison_notes\", ...)를 넣는다. 지원 확정·적용으로 단정하지 않는다. 닿을 수 있는 최대 보증금(max_deposit_won)과 남는 돈이 몇 달치인지(cash_left_months, 개월)도 보인다",
    has('status_card.text') && '조절 값에 따라 결론이 바뀌는 알림 상자(Callout)는 문장을 직접 쓰지 않고 은행이 계산한 status_card.title, status_card.text, status_card.status를 그대로 연결한다',
    has('saved_interest_won') && has('lost_interest_won') && has('fee_won') && "상황이 '순금액 양수'면 아끼는 이자(saved_interest_won)가 어떻게 나뉘는지 Share(shape=\"band\", tones=[\"green\", \"orange\", \"red\"])로 보인다. 조각은 net_won, lost_interest_won, fee_won 셋이고 그 합이 아끼는 이자다. saved_interest_won은 조각에 넣지 않는다",
    series.length && (has('min_before_won') || has('min_balance_won')) && `LineChart에 mark="min"을 넣고 가장 적을 때 금액(${['min_before_won', 'min_after_won', 'min_balance_won'].filter(has).join(', ')})을 함께 보인다`,
    has('yearly_per_million_won.prepay') && '100만 원을 1년 두면 상환으로 아끼는 이자와 예금 이자를 Compare로 나란히 보인다. Compare의 values는 yearly_per_million_won.prepay, yearly_per_million_won.deposit 두 칸이다(배분액에 따른 allocation 값이 아니다). 비상금이 몇 달치인지(emergency.months_now, emergency.months_after)도 보이고 개월 단위를 붙인다(KeyValue에 원과 섞이면 units)',
    has('max_save_won') && has('income_won') && '월급(income_won), 저축할 수 있는 최대 금액(max_save_won), 조절 뒤 남는 돈(left_won)을 보인다',
    has('months_within_capacity') && '여력대로 넣으면 걸리는 기간(months_within_capacity, 개월)과 capacity_message 문장을 빠뜨리지 않는다',
    // 은행이 만든 안내 문장이 있으면 크기 비교를 모델이 다시 쓰지 않는다. 다시 쓰다 "여력보다 커요"처럼 뒤집힌 적이 있다
    has('save_fast.message') && '은행이 만든 안내 문장 save_fast.message와 구매 시점 문구 purchase_view.labels, purchase_view.notes는 그대로 쓴다. 할부금과 저축 여력의 크기 관계를 따로 문장으로 쓰지 않는다. 크기는 burden_pct(할부금이 여력의 몇 %)를 Progress로 보인다',
    has('installment_fee_won') && has('save_months') && '할부 수수료 합계(installment_fee_won)와 모으는 데 걸리는 개월(save_months, 개월)을 빠뜨리지 않는다',
    has('accounts[].effect_won') && "계좌별 한 달 이자 손익 변화(accounts[].label, accounts[].effect_won)을 KeyValue로, 금리가 바뀌는 날(events[].on, events[].label, events[].amount_won)을 Timeline으로, 월별 순이자(curve[].on과 curve[].base_net_won·curve[].net_won 두 선, names=[\"금리 그대로\", \"변동 반영\"])를 LineChart로 보인다. 다음 달 받는 이자와 내는 이자(first_month.got_won, first_month.paid_won)를 빠뜨리지 않는다. 다른 금융사로 옮기라는 문장을 쓰지 않는다(G7)",
    has('rows[].share_pct') && "합계(total_won)와 무엇을 어떻게 묶었는지(title)를 결론에 함께 보인다. 상황에 '최근 달이 그 전 달보다 늘어남/줄어듦'이 있으면 그 차이(change_won)를 알린다. '조건에 맞는 거래 없음'이면 그래프 없이 Callout(status=\"info\")로 그 사실만 알린다",
    has('orgs[].saving_won') && "맨 위 결론은 예금 합계(saving_won)를 Stat으로 보인다. 입출금(usable_won)은 예금 합계 안에 들어 있으니 예금 합계·대출과 한 Share나 Bars에 섞지 않는다. 금융사가 둘 이상이면 금융사별 예금 합계(orgs[].org_name, orgs[].saving_won)를 Bars로 보인다. 예금에서 대출을 뺀 숫자를 만들지 않는다",
    has('locked.note') && "상황에 '지금 꺼낼 수 없는 연금저축은 계산에서 뺌'이 있으면 결론 바로 아래 Callout(status=\"info\")의 text에 locked.note를 그대로 쓴다. 연금저축을 쓸 수 있는 돈처럼 말하지 않는다",
    has('items[].status') && "상황이 '확인된 우대조건 모두 충족'이면 Progress(shape=\"ring\", tone=\"green\")로 채운 조건 수(conditions_met / conditions_total)를 먼저 보인다. '미충족 우대조건 있음'이면 놓친 금리(missed_rate, %p)와 이자(missed_interest_won)를 먼저 보이고 Checklist를 둔다",
  ].filter(Boolean);
  return [HEAD, '', new A2uiRequestProcessor([catalogFor(route.tool)]).promptSnippet, '', '## 이번 질문',
    `- 은행이 고른 계산은 ${route.tool} 하나다. 이 함수만 쓴다. 질문 끝 괄호에는 은행이 확인한 고객 상황이 있다.`,
    '- 은행 기능 버튼(Button)은 앱이 확인된 버튼으로 맨 아래에 자동 부착한다. Button과 버튼 라벨은 쓰지 않는다. 결론·근거·그래프·조절(Knobs/Split)·계산 기준(Notes)·다음 질문(FollowUps)으로 본문만 구성한다. 고객이나 질문의 금액·대상은 고정 문구로 쓰지 말고 은행 값에 연결한다.',
    '- 고객 상황(은행이 계산한 상태)에서 고객이 가장 먼저 알아야 할 것을 맨 위에 둔다. 상황이 다르면 맨 위 부품과 순서가 달라진다. 상황은 사실로만 보여 주고 그래서 무엇을 하라고 권하지 않는다(G7). 금액은 글자로 쓰지 않고 은행 함수로만 넣는다.',
    '- 값의 이름은 앱이 은행이 정한 이름으로 바꿔 쓴다. 같은 값을 다른 이름으로 두 번 넣지 않는다.',
    ...(hints.length ? [`- 이 계산의 출력 구조에서 가능한 표현: ${hints.join('; ')}. 정해진 배치가 아니므로 상황의 결론을 가장 잘 드러내는 것부터 쓴다.`] : []),
    ...(keep.length ? ['- 이 계산에서 빠뜨리지 않을 값:', ...keep.map(k => '  - ' + k)] : []),
    knobs.length ? `- 조절 부품(Slider, AmountSlider, Choice)은 직접 만들지 않는다. ctl = ${part}("${route.tool}") 한 줄을 쓰고 ctl을 root에 놓으면 앱이 ${f.split.length ? '구성 띠와 ' : ''}조절 ${knobs.length}개(${names})를 놓는다. 은행 함수 인자에는 ${knobs.join(', ')}를 넣는다.`
      : '- 이 계산에는 조절할 값이 없다. Slider를 넣지 않는다.',
    ...(series.length ? [`- 이 계산은 시간에 따른 값(${series.join(', ')})을 준다. LineChart로 그린다.`] : [])].join('\n');
}
export const imAsk = (q, route, sit = []) => route ? `${q}\n\n(고객 상황: ${sit.join(' · ') || '없음'})` : q;
// 모델이 쓴 글자를 그리기 전에 검사하고 고친다
export const fix = (text, route, question) => repair(text, FIELDS, { args: route?.args, question });

const screenParser = new A2uiRequestProcessor([imCatalog]);

// 연금저축처럼 꺼낼 수 없어 뺀 돈이 있으면 모델이 빠뜨려도 화면 두 번째 칸에 알림 상자를 붙인다(12-17 사용자 요청)
export const withLocked = (text, tool, result) => {
  if (!text || !result?.locked?.note || text.includes('locked.note')) return text;
  const root = /^root\s*=\s*Column\(\[([^\]]*)\]/m.exec(text);
  if (!root) return text;
  const kids = root[1].split(',').map(x => x.trim()).filter(Boolean);
  kids.splice(Math.min(1, kids.length), 0, 'lockedNote');
  const line = `lockedNote = Callout(title="${result.locked.label}은 빼고 계산했어요", text=formatString("\${${tool}(pick:'locked.note')}"), status="info")`;
  return text.replace(root[0], line + '\n' + root[0].replace(root[1], kids.join(', ')));
};
export function homeScreen(text, route, question, answers, result) {
  const id = MODEL_TOOLS.find(t => t.name === route.tool)?.id;
  const habit = route.tool === 'cut_habit', category = route.args.category;
  const scenario = SCENARIOS.find(s => s.tools[0] === id && (!habit || s.expect.calls[0].args.category === (category === '구독' ? '구독' : '배달')));
  const controls = FIELDS[route.tool].controls.map(c => c.path.slice(2));
  const bankArgs = Object.fromEntries(Object.entries(route.args).filter(([k]) => !controls.includes(k)));
  if (route.tool === 'split_bonus' && result) bankArgs.bonus_won = result.bonus_won;
  route = { ...route, bankArgs: { ...bankArgs, ...route.bankArgs } };
  const prepare = raw => withLocked(repair(raw, FIELDS, { args: route.args, question, tool: route.tool, result }).text.match(/<a2ui>[\s\S]*?<\/a2ui>/)?.[0], route.tool, result);
  const fixed = prepare(text), required = scenario?.expect.button;
  const button = TOOLS.find(t => t.id === required?.tool)?.name;
  if (fixed && /^root\s*=/m.test(fixed)) {
    try {
      const parts = screenParser.parseResponse(fixed).flatMap(p => p.a2ui ?? []).flatMap(m => m.createSurface?.components ?? []);
      const byId = new Map(parts.map(p => [p.id, p])), seen = new Set();
      const hasBody = id => {
        const p = byId.get(id);
        if (!p || seen.has(id)) return false;
        seen.add(id);
        if (['Column','Row','Card','List'].includes(p.component)) return [...(Array.isArray(p.children) ? p.children : []), p.child].some(hasBody);
        if (['Button','FollowUps','Slider','AmountSlider','Choice','Divider'].includes(p.component) || id.startsWith('k_')) return false;
        // 버튼 라벨·장식만 있는 화면은 결론이 아니다. 본문이 선택된 은행 계산을 실제로 참조해야 한다.
        let bound = false;
        walk(p, v => { if (v?.['@call'] === route.tool || (typeof v === 'string' && v.includes('${' + route.tool + '('))) bound = true; });
        return bound;
      };
      if (hasBody('root') && (!required || parts.some(p => {
        const e = p.action?.event;
        return p.component === 'Button' && e?.name === button && Object.entries(required.with ?? {}).every(([k, v]) => e.context?.[k] === v)
          && Object.keys(required.bind ?? {}).every(k => e.context?.[k]?.['@call'] === route.tool || controls.includes(pathOf(e.context?.[k])?.slice(1)));
      }))) return { text: fixed, route, fallbackUsed: false };
    } catch { /* 모델 화면이 해석되지 않으면 앱의 확인된 화면을 사용한다. */ }
  }
  let reference = answers[scenario?.id];
  if (reference && habit && category === '카페') reference = reference.replaceAll('배달비', '카페 지출').replaceAll('배달', '카페');
  return reference ? { text: prepare(reference), route, fallbackUsed: true } : null;
}

/* ── 앱 고정 확인 화면: 배경 조작을 막는 모달로 은행 미리 보기만 보여 준다 ── */
const AUTH = ['확인', '앱 비밀번호로 승인', 'Face ID로 승인'];
const show = f => (f.unit === 'won' ? num(f.value) + '원' : f.unit === 'date' ? (String(f.value).slice(0, 4) !== TODAY.slice(0, 4) ? formatFullDay(f.value) : formatDay(f.value)) : f.unit === 'pct' ? '연 ' + f.value + '%' : String(f.value));
// 확인 화면에 보일 인자 이름과 값. 계좌 번호(acc_…)는 내부 코드라 그 고객의 계좌 이름으로 바꾼다
export const sheetParam = (key, value, accounts = []) => ({ label: { keyword: '검색어', from: '시작일', to: '끝일', product_id: '상품', account_id: '계좌' }[key] ?? key,
  value: key === 'account_id' ? accounts.find(a => a.account_id === value)?.product_name ?? value : value });
// 확인 창 제목: 도구 설명문(개발용 문장) 대신 고객에게 묻는 말. 없으면 설명문 첫 문장
const SHEET_TITLE = { W1: '자동이체를 이렇게 등록할까요?', W2: '알림을 등록할까요?', W4: '적금을 해지하면 이렇게 돼요', W5: '대출을 미리 갚으면 이렇게 돼요' };
export function Sheet({ sheet, onClose, onNavigate, accounts }) {
  const [done, setDone] = useState(false);
  const dialogRef = useRef(null), closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement;
    dialogRef.current?.focus();
    const onKey = e => { if (e.key === 'Escape') closeRef.current?.(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (prev && typeof prev.focus === 'function' && prev.isConnected) prev.focus();
    };
  }, []);
  const tool = TOOLS.find(t => t.name === sheet.name), r = sheet.result ?? {};
  const screen = REF.screens.find(s => s.screen_id === r.screen_id);
  const fields = r.fields ?? (screen ? Object.entries(r.params ?? {}).map(([key, value]) => sheetParam(key, value, accounts))
    : r.output ? [{ label: '예상 한도', value: r.output.limit, unit: 'won' }, { label: '예상 금리', value: r.output.rate, unit: 'pct' }, { label: '유효 기간', value: r.output.valid_until, unit: 'date' }] : []);
  const blocked = !sheet.ok || r.status === 'blocked';
  const title = screen && r.fields ? `${screen.title} 조건 확인` : screen ? `${screen.title} 화면으로 이동` : SHEET_TITLE[r.tool] ?? tool?.description.split('.')[0] ?? sheet.name;
  // 알림 등록은 확인하면 알림서비스 화면의 '내가 만든 알림'에 담아 보여 준다
  const alert = r.tool === 'W2' && onNavigate ? { screen_id: 'notice_settings', params: { ...r.input, threshold_won: r.input?.threshold_won ?? r.fields?.[0]?.value } } : null;
  const goLabel = screen ? (r.fields ? `${screen.title} 화면으로 이동` : '이동') : AUTH[r.auth ?? tool?.auth ?? 0];
  const modal = (
    <div className="im-sheet-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="im-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <p className="t">{title}</p>
        <dl>{fields.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{show(f)}</dd></div>)}</dl>
        {blocked && <p className="no">{r.reason ?? '은행이 받지 않은 요청: ' + (sheet.issues ?? []).join(', ')}</p>}
        {done ? (
          <>
            <p className="ok">{screen ? `${screen.title} 화면으로 이동합니다. 약관·상품설명서 확인은 앱 가입 절차에서 진행합니다(시연).` : '요청을 받았어요. 시연이라 실제로 실행하지는 않아요.'}</p>
            <div className="act"><button type="button" onClick={onClose}>닫기</button></div>
          </>
        ) : (
          <div className="act"><button type="button" onClick={onClose}>닫기</button>{!blocked && <button type="button" className="go" onClick={() => alert ? onNavigate(alert) : screen && onNavigate ? onNavigate({ screen_id: r.screen_id, params: r.params ?? r.input ?? {} }) : setDone(true)}>{goLabel}</button>}</div>
        )}
      </div>
    </div>
  );
  return typeof document === 'undefined' ? modal : createPortal(modal, document.body);
}

/* ── 앱 고정 핵심 요약: AI 화면이 늦거나 결론·위험을 빠뜨려도 은행 계산의 결론·위험·가정과 핵심 숫자를 늘 보인다 ── */
const shown = (key, v) => (key.endsWith('_won') ? formatWon(v) : key.endsWith('_on') ? formatDay(v) : /months/.test(key) ? v + '개월'
  : key === 'missed_rate' ? v + '%p' : /pct|rate/.test(key) ? v + '%' : String(v));
// 은행 계산에 고객용 제목(status_card)이 없을 때 요약 카드 제목으로 쓰는 말. 상황 단어(situation.ts)는 모델에 주는 내부 말이라 그대로 보이지 않는다.
// 결과만 말하고 권하지 않는다(G7). 없는 단어면 제목 없이 숫자만 보인다
const HEADLINE = {
  '확인된 우대조건 모두 충족': '확인된 우대조건을 모두 채우고 있어요', '미충족 우대조건 있음': '아직 채우지 못한 우대조건이 있어요', '확인할 우대조건 없음': '확인할 우대조건이 없어요',
  '월급 전에 잔액 부족': '월급 전에 잔액이 부족해요', '월급까지 잔액 여유': '월급날까지 잔액이 버텨요',
  '이번 달 속도면 월급 전 잔액 부족': '이번 달 속도면 월급 전에 잔액이 부족해요', '이번 달 속도면 월급까지 잔액 여유': '이번 달 속도면 월급날까지 잔액이 버텨요',
  '해지 후 상환 시 순금액 양수': '적금을 깨서 갚으면 이자 차이만큼 남아요', '해지 후 상환 시 순금액 음수': '적금을 깨서 갚으면 이자 차이만큼 손해예요', '해지 후 상환 시 순금액 차이 없음': '적금을 깨서 갚아도 차이가 거의 없어요',
  '할부금은 저축 여력 안': '할부금은 지금 저축 여력 안에 들어와요', '할부금이 저축 여력을 넘음': '할부금이 지금 저축 여력을 넘어요',
  '비상금 부족': '비상금이 목표보다 부족해요', '비상금 충분': '비상금이 목표만큼 있어요',
  '연간 예상 예적금 이자가 지난 한 해 낸 대출 이자보다 작음': '앞으로 받을 이자가 지난 1년 낸 대출 이자보다 적어요',
  '연간 예상 예적금 이자가 지난 한 해 낸 대출 이자보다 큼': '앞으로 받을 이자가 지난 1년 낸 대출 이자보다 많아요',
  '연간 예상 예적금 이자와 지난 한 해 낸 대출 이자가 같음': '앞으로 받을 이자와 지난 1년 낸 대출 이자가 비슷해요',
  '월세가 월급의 사분의 일 미만': '월세는 월급의 4분의 1이 안 돼요', '월세가 월급의 사분의 일 이상': '월세가 월급의 4분의 1을 넘어요',
  '현재 중도상환수수료 있음': '지금 갚으면 중도상환수수료가 있어요', '현재 중도상환수수료 없음': '지금 갚아도 중도상환수수료가 없어요',
  '만기 수령액이 대출 잔액 미만': '적금 만기 돈으로는 대출을 다 갚기에 모자라요', '만기 수령액이 대출 잔액 이상': '적금 만기 돈으로 대출을 다 갚을 수 있어요',
  '이번 달 카드 실적 충족': '이번 달 카드 실적을 채웠어요', '이번 달 실적 충족 시 우대조건 달성': '이번 달 실적을 채우면 우대조건을 달성해요', '이번 달 실적을 채워도 우대조건 미달': '이번 달 실적을 채워도 우대조건에 못 미쳐요',
  '최근 달이 그 전 달보다 늘어남': '최근 달이 그 전 달보다 늘었어요', '최근 달이 그 전 달보다 줄어듦': '최근 달이 그 전 달보다 줄었어요', '최근 두 달이 비슷함': '최근 두 달이 비슷해요', '조건에 맞는 거래 없음': '조건에 맞는 거래가 없어요',
  '옮기면 최저 잔액이 늘어남': '옮기면 가장 적을 때 잔액이 늘어요', '옮기면 최저 잔액이 줄어듦': '옮기면 가장 적을 때 잔액이 줄어요', '옮겨도 최저 잔액이 같음': '옮겨도 가장 적을 때 잔액은 같아요',
  '저축 여력을 넘음': '지금 저축 여력을 넘어요', '이미 목표 금액 달성': '이미 목표 금액을 모았어요', '보증금 부족': '보증금이 모자라요',
};
export function BankSummary({ tool, args = {}, result }) {
  if (!result) return null;
  const id = MODEL_TOOLS.find(t => t.name === tool)?.id, habit = tool === 'cut_habit';
  // 핵심 숫자는 대표 시연(scenarios.json)이 정한 앞 두 칸이다
  const sc = SCENARIOS.find(s => s.tools[0] === id && (!habit || s.expect.calls[0].args.category === (args.category === '구독' ? '구독' : '배달')));
  const numbers = (sc?.expect.numbers ?? []).map(n => {
    const path = n.path.replace(/^T\d+\.?/, ''), key = path.split('.').pop();
    const value = pick(result, Array.isArray(result) && !path.startsWith('[') ? '[0].' + path : path);
    return { key, value, label: habit && key === 'monthly_won' && args.category ? `한 달 ${args.category} 지출` : n.label };
  }).filter(n => (typeof n.value === 'number' && Number.isFinite(n.value)) || (typeof n.value === 'string' && n.value !== '')); // 묶음별 합계(rows) 같은 목록은 한 줄 숫자로 못 보이므로 뺀다
  if (tool === 'compare_rent_vs_jeonse') numbers.push(
    { key: 'loan_limit_won', label: '전세대출 한도(추정)', value: result.loan_limit_won },
    { key: 'loan_rate_pct', label: '전세대출 연 금리(추정)', value: result.loan_rate_pct },
  );
  const card = result.status_card, title = card?.title ?? situationOf(tool, result).map(w => HEADLINE[w]).find(Boolean);
  return <section className={'home-summary ' + (card?.status ?? (result.short_on ? 'warn' : 'info'))} aria-label="핵심 요약" aria-live="polite">
    {title && <p className="t">{title}</p>}
    {card?.text && <p>{card.text}</p>}
    {!card && result.short_on && <p>하루 {formatWon(result.daily_spend_won)}씩 쓰면 {formatDay(result.short_on)}에 잔액이 0원 아래로 내려가요.</p>}
    {numbers.length > 0 && <dl>{numbers.map(n => <div key={n.label}><dt>{n.label}</dt><dd>{shown(n.key, n.value)}</dd></div>)}</dl>}
    {result.locked?.note && <p className="locked">{result.locked.note}</p>}
  </section>;
}

// 버튼 조건(?check)을 A2UI 바인더로 평가한다. 버튼을 끄는 평가와 같다. 기본 버튼은 이유 문장을 그리지 않아 앱이 칸 아래에 쓴다
export const bindChecks = (surface, ids, onChange) => ids.filter(id => surface.componentsModel.get(id)).map(id => {
  const binder = new GenericBinder(new ComponentContext(surface, id), ButtonApi.schema);
  binder.subscribe(onChange);
  return binder;
});

const pathOf = v => v?.['@path'] ?? v?.path; // A2UI 1.0은 @path, 0.9는 path
const walk = (o, f) => { f(o); if (o && typeof o === 'object') Object.values(o).forEach(v => walk(v, f)); };
/* ── 화면 칸: A2UI 글자(text)를 받아 그린다 ── */
// onNavigate: 이동 버튼을 앱 화면으로 여는 곳(없으면 확인 화면에서 끝난다)
// onControlsChange: 조절 값(은행 기본값 채움·고객 조작 결과)이 바뀔 때마다 { 인자: 값 }으로 알린다
export function ImPane({ text, streaming, persona = 'kim', route, onQuestion, onNavigate, onControlsChange }) {
  const ref = useRef();
  const [parts, setParts] = useState([]), [err, setErr] = useState(''), [sheet, setSheet] = useState(null), [checks, setChecks] = useState([]);
  const [s] = useState(() => {
    const pane = { defaults: {}, binds: [], sliders: [], checked: [], surfaces: [], session: SESSIONS[persona] ?? session, tool: route?.tool, bankArgs: route?.bankArgs };
    const toolId = route && TOOLS.find(t => t.name === route.tool)?.id;
    const buttons = toolId && new Set(SCENARIOS.filter(s => s.tools.includes(toolId)).flatMap(s => s.buttons));
    const processor = new A2uiRequestProcessor([imCatalog]);
    const renderer = new MessageProcessor([imCatalog], undefined, {
      unifiedOutbound: true,
      outboundListener: m => { // 버튼: 앱이 은행 기능을 부르고 확인 화면을 띄운다. AI를 거치지 않는다
        if (!m.action) return;
        if (buttons && !buttons.has(TOOLS.find(t => t.name === m.action.name)?.id)) return;
        const args = m.action.context ?? {}, r = pane.session.call(m.action.name, args);
        setSheet(previous => ({ key: (previous?.key ?? 0) + 1, name: m.action.name, ...r }));
      },
    });
    // 비워 둔 슬라이더 경로에 은행 기본값을 채운다
    pane.fill = () => { for (const sf of pane.surfaces) for (const [k, path] of pane.binds) if (sf.dataModel.get(path) == null && pane.defaults[k] != null) sf.dataModel.set(path, pane.defaults[k]); };
    pane.onDefault = () => setTimeout(pane.fill, 0);
    return { pane, processor, answer: new StreamedAnswer(processor, { renderer }), fed: 0, closed: false };
  });
  // 슬라이더 값에 단위를 붙인다. 기본 슬라이더는 "61000000"처럼 숫자만 보여 준다. 단위는 슬라이더가 묶인 은행 함수 인자 이름에서 안다
  useEffect(() => {
    const root = ref.current;
    const unit = path => { const ks = s.pane.binds.filter(([, p]) => p === path).map(([k]) => k), has = re => ks.some(k => re.test(k));
      return has(/_won$/) ? formatWon : has(/months?$/) ? v => v + '개월' : has(/years?$/) ? v => v + '년' : has(/(^|_)day$/) ? v => v + '일' : has(/_pct$/) ? v => v + '%' : v => v.toLocaleString('ko-KR'); };
    const paint = () => root.querySelectorAll('.a2ui-slider-container').forEach(c => {
      const out = c.querySelector('.a2ui-slider-value'), input = c.querySelector('input'), label = c.querySelector('.a2ui-slider-label')?.textContent;
      if (!input || !out) return;
      const path = s.pane.sliders.find(x => x.label === label)?.path;
      // 기존 화면의 큰 눈금에서도 하루 지출은 천 원, 목표는 백만 원 단위로 고를 수 있게 한다.
      const step = { '/daily_spend_won': 1000, '/goal_won': 1000000 }[path];
      if (Number(input.step) > step) {
        input.step = step;
        if (out.textContent) input.value = out.textContent;
      }
      input.style.setProperty('--p', ((input.value - input.min) / (input.max - input.min || 1)) * 100 + '%');
      out.dataset.show = unit(path)(Number(out.textContent || input.value));
    });
    const mo = new MutationObserver(paint);
    mo.observe(root, { subtree: true, childList: true, characterData: true });
    root.addEventListener('input', paint);
    return () => { mo.disconnect(); root.removeEventListener('input', paint); };
  }, []);
  useEffect(() => {
    if (!onQuestion) return;
    const root = ref.current, ask = event => onQuestion(event.detail);
    root.addEventListener('im-ask', ask);
    return () => root.removeEventListener('im-ask', ask);
  }, [onQuestion]);
  useEffect(() => {
    try {
      if (text.length > s.fed) { s.answer.feed(text.slice(s.fed)); s.fed = text.length; }
      if (!streaming && text && !s.closed) {
        s.closed = true; s.answer.close();
        // 은행 기본값과 슬라이더 단위를 적용할 연결 경로를 찾는다.
        walk(s.processor.parseResponse(text).flatMap(p => p.a2ui ?? []), o => {
          if (typeof o === 'string') for (const m of o.matchAll(/(\w+):\$\{(\/[^}]+)\}/g)) s.pane.binds.push([m[1], m[2]]);
          if (o?.['@call'] && o.args) for (const [k, v] of Object.entries(o.args)) if (pathOf(v)) s.pane.binds.push([k, pathOf(v)]);
          if (o?.component === 'Slider') s.pane.sliders.push({ label: o.label, path: pathOf(o.value) });
          if (o?.component === 'Button' && o['@checks']) s.pane.checked.push(o.id);
        });
      }
    } catch (e) { setErr(String(e.message).slice(0, 300)); }
    s.pane.surfaces = s.answer.parts.filter(p => p.type === 'surface').map(p => p.surface);
    for (const sf of s.pane.surfaces) PANES.set(sf.dataModel, s.pane);
    setParts([...s.answer.parts]);
    s.pane.onDefault();
  }, [text, streaming]);
  // 조절 값과 버튼 조건을 데이터 모델에서 지켜본다. 슬라이더를 움직이면 부모의 핵심 요약과 버튼 안내가 같은 값으로 바뀐다
  useEffect(() => {
    const keys = (FIELDS[route?.tool]?.controls ?? []).map(c => c.path.slice(2));
    let binders = [];
    const report = () => {
      setChecks([...new Set(binders.flatMap(b => (b.snapshot?.isValid === false ? b.snapshot.validationErrors ?? [] : [])))]);
      const dm = s.pane.surfaces[0]?.dataModel;
      if (onControlsChange && dm && keys.length) onControlsChange(Object.fromEntries(keys.map(k => [k, dm.get('/' + k)]).filter(([, v]) => v != null)));
    };
    binders = s.pane.surfaces.flatMap(sf => bindChecks(sf, s.pane.checked, report));
    const subs = s.pane.surfaces.flatMap(sf => keys.map(k => sf.dataModel.subscribe('/' + k, report)));
    report();
    return () => { binders.forEach(b => b.dispose()); subs.forEach(x => x.unsubscribe()); };
  }, [parts, onControlsChange]);
  return (
    <div ref={ref} className="im">
      {parts.map((p, i) => p.type === 'surface' ? <A2uiSurface key={p.surface.id} surface={p.surface} />
        : p.type === 'text' ? (p.text.trim() && <p key={i} className="im-say">{p.text}</p>)
        : <p key={i} className="im-crash">규격에 맞지 않아 그리지 않았다: {String(p.error?.message ?? '').slice(0, 300)}</p>)}
      {checks.map(m => <p key={m} className="im-why" role="status">{m}</p>)}
      {err && <p className="im-crash">{err}</p>}
      {sheet && <Sheet key={sheet.key} sheet={sheet} accounts={(PERSONAS[persona] ?? PERSONAS.kim).data.accounts} onClose={() => setSheet(null)} onNavigate={onNavigate && (h => { setSheet(null); onNavigate(h); })} />}
    </div>
  );
}
