// 구글 A2UI 칸. AI는 A2UI가 정한 짧은 표기(Express)로 화면 구성을 쓰고, 앱은 등록한 부품으로만 그린다.
// A2UI 기본 부품에는 그래프가 없어서 LineChart 부품을 직접 만들어 등록했다.
// 은행 계산은 "함수"로 등록했다. 슬라이더가 데이터 값을 바꾸면 그 값을 읽는 함수가 AI 없이 다시 계산된다.
import { useEffect, useRef, useState } from 'react';
// ponytail: A2UI는 zod 3, 이 프로젝트(OpenUI)는 zod 4를 쓴다. 섞이면 스키마가 깨져서 A2UI가 설치한 zod를 직접 가져온다.
// 두 도구를 계속 같이 쓸 거면 zod를 3.25 하나로 맞춘다(OpenUI는 3.25의 zod/v4를 쓸 수 있다).
import { z } from '../node_modules/@a2ui/web_core/node_modules/zod';
import { MessageProcessor, createFunctionImplementation } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { A2uiSurface, createComponentImplementation } from '@a2ui/react';
import { A2uiRequestProcessor, StreamedAnswer } from '@a2ui/agent';
import { planGoal, findPayments, TODAY } from './bank.js';
import { PROBE } from './probe.js';
import './a2ui.css';

// 지금 그려지고 있는 A2UI 칸의 은행 도구. 함수는 부품 목록에 한 번만 등록되므로 실행마다 여기로 바꿔 끼운다.
const now = { tools: null };
const bank = (name, fn, args) => { now.tools?.[name](args); return fn(args); }; // 도구를 부른 기록을 남기고(검사용) 같은 계산 결과를 바로 돌려준다

const N = CommonSchemas.DynamicNumber;
const goalArgs = z.object({
  goal_manwon: N.describe('목표 금액(만 원)'), months: N.describe('기한(개월)'),
  rate_pct: N.optional().describe('적금 금리 가정(연 %, 기본 3)'), withdraw_manwon: N.optional().describe('중간에 꺼내 쓸 돈(만 원, 기본 0)'),
});
const payArgs = z.object({ keyword: CommonSchemas.DynamicString.describe('가맹점 이름. 예: 넷플릭스') });
const fn = (name, returnType, schema, description, run) => createFunctionImplementation({ name, returnType, schema, description }, run);
const goal = a => bank('plan_goal', planGoal, a), pay = a => bank('find_payments', findPayments, a);
const FUNCTIONS = [
  fn('goalMonthly', 'number', goalArgs, '은행 계산: 목표를 기한 안에 모으려면 매달 저축해야 하는 금액(만 원). 고객이 지금 모은 돈에서 시작한다.', a => goal(a).monthly_needed_manwon),
  fn('goalOverCapacity', 'number', goalArgs, '은행 계산: 매달 필요한 금액이 고객의 월 저축 여력(150만 원)을 넘는 금액(만 원). 여력 안이면 0.', a => goal(a).over_capacity_manwon),
  fn('goalCurveLabels', 'array', goalArgs, '은행 계산: 기간별 잔액 그래프의 가로축 글자. 예: ["0개월","3개월",...]', a => goal(a).curve.map(c => c.label)),
  fn('goalCurveValues', 'array', goalArgs, '은행 계산: 기간별 잔액(만 원). goalCurveLabels와 짝이다.', a => goal(a).curve.map(c => c.balance_manwon)),
  fn('paymentLastDate', 'string', payArgs, '은행 조회: 가장 최근 결제일. 예: "11월 5일". 결제가 없으면 빈 글자.', a => { const d = pay(a).last_date; return d ? `${+d.slice(5, 7)}월 ${+d.slice(8)}일` : ''; }),
  fn('paymentLastAmount', 'number', payArgs, '은행 조회: 가장 최근 결제 금액(원).', a => pay(a).last_amount_won ?? 0),
  fn('paymentNextDate', 'string', payArgs, '은행 조회: 다음 결제 예상일. 예: "12월 5일".', a => { const d = pay(a).next_expected_date; return d ? `${+d.slice(5, 7)}월 ${+d.slice(8)}일` : ''; }),
  fn('paymentHistory', 'array', payArgs, '은행 조회: 최근 3개월 결제 내역. 예: ["2026-11-05 · 17,000원", ...]', a => pay(a).rows.map(r => `${r.date} · ${r.amount_won.toLocaleString('ko-KR')}원`)),
];

const LineChart = createComponentImplementation({
  name: 'LineChart',
  schema: z.object({
    labels: CommonSchemas.DynamicStringList.describe('가로축 글자 목록'),
    values: CommonSchemas.DynamicValue.describe('세로 값 목록(숫자 배열). labels와 길이가 같다'),
    target: N.optional().describe('가로 점선으로 표시할 목표 값'),
  }).describe('선 그래프. 기간에 따른 금액 변화를 보여 준다.'),
}, ({ props }) => {
  const v = (Array.isArray(props.values) ? props.values : []).map(Number).filter(Number.isFinite), l = props.labels ?? [];
  if (v.length < 2) return null;
  const W = 300, H = 110, top = Math.max(...v, Number(props.target) || 0) * 1.05 || 1, y = n => H - (n / top) * H;
  return (
    <svg className="a2chart" viewBox={`0 -6 ${W} ${H + 26}`} width="100%" role="img" aria-label="선 그래프">
      {props.target != null && <line x1="0" x2={W} y1={y(props.target)} y2={y(props.target)} className="goal" />}
      <polyline points={v.map((n, i) => `${(i / (v.length - 1)) * W},${y(n)}`).join(' ')} className="curve" />
      <text x="0" y={H + 16}>{l[0]}</text><text x={W} y={H + 16} textAnchor="end">{l.at(-1)}</text>
    </svg>
  );
});

const INSTRUCTIONS = `iM뱅크 홈 대화 화면용 부품 목록이다.
- 금액, 날짜, 계산 결과는 반드시 goal*/payment* 함수로 가져온다. 숫자를 직접 쓰지 않는다.
- 조건을 바꾸는 값(기한 등)은 Slider를 데이터 모델 경로(예: /months)에 묶고, 같은 경로를 함수 인자에 넣는다. 그러면 슬라이더를 움직일 때 함수가 다시 계산된다. 그 경로의 처음 값은 데이터 모델에 넣어 둔다.
- 은행 기능 버튼의 action은 event 이름을 "preview_auto_transfer"로 하고 context에 {"monthly_manwon": 매달 금액}을 넣는다. 앱이 미리 보기 결과를 데이터 모델 /transfer 에 넣는다: {from_account, to_account, monthly_manwon, first_date, approval}. 이 경로에 묶은 Text로 확인 카드를 미리 만들어 둔다.
- 함수 표기는 두 가지다. 섞으면 값이 비거나 화면이 통째로 그려지지 않는다.
  - formatString 글자 안: \${goalMonthly(goal_manwon:5000, months:\${/months})}처럼 "이름:값", 경로는 \${/months}
  - 글자 밖(부품 인자, Event의 context): goalMonthly(5000, $/months)처럼 순서대로, 경로는 $/months
- Slider의 label에는 부품 이름이 아니라 글자를 넣는다. 부품 이름을 넣는 곳은 Button의 child와 Column·Row·Card의 자식뿐이다.
- root에는 부품을 직접 만든다: root = Column([...]). root = 다른이름 처럼 넘기면 화면이 그려지지 않는다.`;

export const imCatalog = basicCatalog.derive({
  catalogId: 'https://imbank.example/catalogs/home-chat/v1.json',
  components: ['Text', 'Row', 'Column', 'Card', 'List', 'Divider', 'Button', 'Slider', LineChart],
  functions: ['formatString', 'formatNumber', ...FUNCTIONS],
  instructions: INSTRUCTIONS,
});

const RULES = [
  '화면의 글자는 모두 한국어로 쓴다. 금액은 "만 원" 또는 "원" 단위를 붙인다.',
  '모바일 화면(폭 360px)이다. 세로로 쌓는다.',
  '계산이 필요한 질문의 화면 순서: 요약 한 줄(큰 글자) → 그래프 → 조건을 바꾸는 슬라이더 → 은행 기능 버튼 → 확인 카드.',
  '단순 조회 질문에는 슬라이더와 그래프를 넣지 않는다. 답을 한눈에 보이게 한다.',
  '설명 글 없이 화면만 답한다.',
];
// OpenUI·HTML 칸에 준 것과 같은 틀 예시. 함수·이벤트 이름은 자리 표시다
const A2UI_EXAMPLE = `## 틀 예시 (calcTotal, calcLabels, calcValues, write_action은 자리 표시다. 위의 실제 함수와 이벤트를 쓴다)
<a2ui>
surface("sim")
$/amount = 100
$/transfer = {}
summary = Text(formatString("결과 \${formatNumber(value:\${calcTotal(amount:\${/amount})})}만 원"))
chart = LineChart(calcLabels($/amount), calcValues($/amount))
control = Slider("금액", 10, 300, $/amount, 29)
runLabel = Text("실행하기")
run = Button(runLabel, "primary", Event("write_action", {amount: calcTotal($/amount)}))
confirm = Text(formatString("승인 방법: \${/transfer/approval}"), "caption")
root = Column([summary, chart, control, run, confirm])
</a2ui>`;
export const a2uiPrompt = () => `iM뱅크 앱의 홈 대화 화면이다. 고객이 말로 물으면 그 자리에 화면을 보여 준다. 오늘은 ${TODAY}.

## 규칙
${RULES.map(r => '- ' + r).join('\n')}

${new A2uiRequestProcessor([imCatalog]).promptSnippet}

${A2UI_EXAMPLE}`;

export function A2uiPane({ text, streaming, tools, register }) {
  const ref = useRef();
  const [parts, setParts] = useState([]), [err, setErr] = useState('');
  now.tools = tools;
  const [s] = useState(() => {
    const processor = new A2uiRequestProcessor([imCatalog]);
    const renderer = new MessageProcessor([imCatalog], undefined, {
      unifiedOutbound: true,
      outboundListener: async m => { // 버튼을 누르면 앱이 은행 기능을 부르고 결과를 화면 데이터에 넣는다. AI를 거치지 않는다
        if (m.action?.name !== 'preview_auto_transfer') return;
        const value = await now.tools.preview_auto_transfer(m.action.context ?? {});
        renderer.processMessages([{ version: '1.0', updateDataModel: { surfaceId: m.action.surfaceId, path: '/transfer', value } }]);
      },
    });
    return { answer: new StreamedAnswer(processor, { renderer }), fed: 0, closed: false };
  });
  useEffect(() => register({
    live: () => true,
    snapshot: async () => (ref.current ? PROBE.snapshot(ref.current) : null),
    moveSlider: async () => !!ref.current && PROBE.moveSlider(ref.current),
    clickAction: async () => ref.current && PROBE.clickAction(ref.current),
  }), []);
  useEffect(() => {
    try {
      if (text.length > s.fed) { s.answer.feed(text.slice(s.fed)); s.fed = text.length; }
      if (!streaming && text && !s.closed) { s.closed = true; s.answer.close(); }
    } catch (e) { setErr(String(e.message).slice(0, 200)); }
    setParts(s.answer.parts);
  }, [text, streaming]);
  return (
    <div ref={ref} className="ui a2">
      {parts.map((p, i) => p.type === 'surface' ? <A2uiSurface key={p.surface.id} surface={p.surface} />
        : p.type === 'text' ? (p.text.trim() && <p key={i} className="bubble">{p.text}</p>)
        : <p key={i} className="crash">이 부분은 규격에 맞지 않아 그리지 않았다: {String(p.error?.message ?? '').slice(0, 160)}</p>)}
      {err && <p className="crash">{err}</p>}
    </div>
  );
}
