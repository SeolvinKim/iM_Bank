// 설계/catalog/a2ui_catalog.json을 만든다: A2UI 기본 부품 8개 + iM 부품(src/parts.js) + 은행 함수(tools.json의 질문 단위 도구).
// 부품은 src/parts.js, 지시문은 이 파일을 고치고 npm run catalog (만든 뒤 check_catalog.mjs로 검사한다).
import fs from 'node:fs';
import path from 'node:path';
import { PARTS } from './src/parts.js';
const DIR = path.resolve(import.meta.dirname, '../../설계/catalog');
const basic = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'node_modules/@a2ui/web_core/src/v1_0/schemas/catalogs/basic/catalog.json'), 'utf8'));
const tools = JSON.parse(fs.readFileSync(path.join(DIR, 'tools.json'), 'utf8')).tools;
const CT = n => ({ $ref: 'common_types.json#/$defs/' + n });
const pickOf = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));

const TYPE = { string: 'DynamicString', number: 'DynamicNumber', strings: 'DynamicStringList', value: 'DynamicValue', bool: 'DynamicBoolean' };
const prop = p => (p.e ? { type: 'string', enum: p.e, ...(p.d ? { description: p.d } : {}) } : { ...CT(TYPE[p.t]), ...(p.d ? { description: p.d } : {}) });
const IM_COMPONENTS = Object.fromEntries(Object.entries(PARTS).map(([name, s]) => [name, {
  type: 'object', description: s.d,
  properties: { component: { const: name }, ...Object.fromEntries(Object.entries(s.props).map(([k, p]) => [k, prop(p)])), weight: { $ref: '#/$defs/Weight' } },
  required: ['component', ...s.req],
}]));

// 질문 단위 도구의 출력 필드 (데이터스키마.md 5장). pick 설명에 쓴다
const OUTPUT = {
  PaymentSearch: 'keyword, count, rows[] {on, merchant, amount_won}, last_on, last_amount_won, pay_day, next_expected_on',
  BalanceProjection: 'balance_won(지금 잔액), until(다음 급여일), days, debits[] {on, label, amount_won}(그때까지 나갈 돈 목록), debits_total_won, spendable_won(쓸 수 있는 돈 = 잔액 − 나갈 돈), safe_daily_won(하루에 쓸 수 있는 돈), daily_spend_won, points[] {on, balance_won}, min_balance_won, short_on(잔액이 0 아래로 가는 첫날, 없으면 비어 있음)',
  'PrefCheck[]': '계좌별 배열. [0].account_id, [0].items[] {condition_id, label, status, months_met, missing, rate_add}, [0].conditions_total, [0].conditions_met(채운 조건 수), [0].conditions_unmet(놓친 조건 수), [0].missed_rate(연 %p), [0].missed_interest_won, [0].deadline_on(이번 달 실적 마감일)',
  GoalPlan: 'goal_won, months, rate_pct, product_id, start_won(지금 모은 돈), monthly_needed_won(매달 필요한 돈), capacity_won(고객의 저축 여력), within_capacity, over_capacity_won(모자라는 돈), months_within_capacity(여력만큼 넣으면 걸리는 개월), interest_won, final_balance_won, curve[] {month, balance_won}',
  BreakCompare: 'on, net_won(깨서 갚으면 남는 돈 = 아끼는 이자 − 잃는 이자 − 수수료. 0보다 작으면 손해), lost_interest_won, saved_interest_won, fee_won, basis[](비교 기준 문장), termination {account_id, input {on}, output {payout, payout_at_maturity}, valid_until}, prepayment {account_id, input {on, amount}, output {fee, interest_saved}, valid_until}',
  RentVsJeonse: 'deposit_won(전세 보증금), max_deposit_won(가진 돈과 대출 한도로 닿을 수 있는 최대 보증금), cash_won(가진 돈), loan_won(필요한 전세대출), loan_limit_won, over_limit_won(한도를 넘는 금액), loan_rate_pct, current_rent_won(지금 월세), jeonse_monthly_won(전세로 옮기면 한 달에 드는 돈), saving_monthly_won(월세보다 덜 드는 돈. 0보다 작으면 더 든다), policy {policy_id, name, rate_pct, jeonse_monthly_won, saving_monthly_won}(대구시 이자 지원을 받는 경우), loan_product_id, basis[](비교 기준 문장)',
  SalarySplit: 'salary_day, income_won(월급), fixed_won(나갈 돈), fixed_items[] {label, amount_won}, living_won(생활비 평균), saving_now_won(지금 저축), max_save_won(저축할 수 있는 최대 금액), save_won(저축할 돈), left_won(남는 돈), parts[] {label, amount_won}(나갈 돈·생활비·저축·남는 돈 네 조각)',
  Overview: 'as_of, card_bill {card_id, due_on(결제일), amount_won(결제 금액)}, loans[] {account_id, name, balance_won, rate_pct, next_on(다음 이자 납입일), next_amount_won, maturity_on}, savings[] {account_id, name, balance_won, monthly_won, paid_count(낸 개월), total_count, maturity_on}(적금이 먼저), standing_orders[] {payee, amount_won, day, next_on}(날짜 순), standing_total_won(매달 자동이체 합계), salary {day, last_on, last_amount_won, next_on(다음 월급일)}',
};
const dyn = s => ({ integer: 'DynamicNumber', number: 'DynamicNumber', string: 'DynamicString', boolean: 'DynamicBoolean' })[s.type] ?? 'DynamicValue';
const range = s => [s.minimum != null && 'min ' + s.minimum, s.maximum != null && 'max ' + s.maximum].filter(Boolean).join(', ');
const desc = s => [s.description, range(s) && '(' + range(s) + ')', s['x-user-assumption'] && '고객 가정 입력'].filter(Boolean).join(' ');
const bankFn = t => ({
  type: 'object',
  description: t.description + '\n출력(' + t.output + '): ' + OUTPUT[t.output] +
    '\npick: 쓸 값의 경로. "monthly_needed_won", "options[0].final_won"처럼 쓰고, "curve[].balance_won"의 []는 배열의 모든 항목이다. 경로 배열을 주면 값 배열을 돌려준다.',
  returnType: 'any',
  properties: {
    '@call': { const: t.name },
    args: {
      type: 'object',
      properties: {
        pick: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], description: '쓸 출력 값의 경로' },
        ...Object.fromEntries(Object.entries(t.inputSchema.properties).map(([k, s]) => [k, { ...CT(dyn(s)), description: desc(s) }])),
      },
      required: ['pick', ...(t.inputSchema.required ?? [])],
      unevaluatedProperties: false,
    },
  },
  required: ['@call', 'args'],
});
const formatWon = {
  type: 'object',
  description: '원 금액을 화면 표기로 바꾼다. 100만 원 이상이거나 만 원 단위로 떨어지면 "1,212만 원"·"2억 3,971만 원", 그 밖에는 "17,000원". 끝 글자가 "원"이므로 뒤에는 "이에요", "을"을 붙인다.',
  returnType: 'string',
  properties: { '@call': { const: 'formatWon' }, args: { type: 'object', properties: { value: { ...CT('DynamicNumber'), description: '원 금액' } }, required: ['value'], unevaluatedProperties: false } },
  required: ['@call', 'args'],
};

const model = tools.filter(t => t.call === 'model'), buttons = tools.filter(t => t.call === 'button');
for (const t of model) if (!OUTPUT[t.output]) throw new Error('OUTPUT에 ' + t.output + '의 출력 필드 목록을 더한다 (' + t.name + ')');
// 버튼 인자에 허용 값과 설명을 함께 적는다. 빼면 모델이 화면 이름 같은 값을 지어낸다
const arg = (k, s, req) => k + (req.includes(k) ? '' : '?') + ': ' + (s.enum ? s.enum.map(v => JSON.stringify(v)).join('|') : s.type === 'integer' ? 'number' : s.type) + (s.description ? ' /* ' + s.description + ' */' : '');
const SCREENS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../bank/reference/screens.json'), 'utf8')).map(x => '"' + x.screen_id + '"(' + x.title + ')').join(', ');
// 틀 예시 셋. 구성이 서로 다르다는 것을 보여 준다. 함수·버튼 이름은 자리 표시라 정답 화면을 알려 주지 않는다
const EXAMPLE = `## 틀 예시 (calc_tool, some_action은 자리 표시다. 위의 실제 은행 함수와 버튼을 쓴다. 구성은 질문마다 달라야 한다. 아래 셋을 그대로 따라 하지 않는다)

예시 1: 결론 숫자 + 기준 대비 게이지 + 조절
<a2ui>
surface("ex1")
$/amount = 100000
head = Stat(label="1년 뒤 모이는 돈", value=calc_tool("total_won", $/amount), unit="원", size="lg", style="tinted", tone="teal")
state = Tag(text="목표까지 조금 남았어요", status="warn")
gauge = Progress(label="목표 대비", value=calc_tool("total_won", $/amount), max=calc_tool("target_won", $/amount), unit="원", shape="ring", tone="teal")
control = Slider("매달 넣을 돈", 10000, 300000, $/amount, 29)
runLabel = Text("이 금액으로 자동이체 미리 보기")
run = Button(runLabel, "primary", Event("some_action", {monthly_won: $/amount}))
more = FollowUps(["기간을 2년으로 늘리면?", "지금 넣는 돈은 얼마야?"])
root = Column([head, state, gauge, control, run, more])
</a2ui>

예시 2: 숫자 둘 + 구성 + 일정 + 알림
<a2ui>
surface("ex2")
left = Stat(label="들어온 돈", value=calc_tool("in_won"), unit="원")
right = Stat(label="나간 돈", value=calc_tool("out_won"), unit="원", tone="orange")
top = Row([left, right])
mix = Share(labels=calc_tool("parts[].label"), values=calc_tool("parts[].amount_won"), shape="donut", center="이번 달")
plan = Timeline(dates=calc_tool("items[].on"), labels=calc_tool("items[].label"), values=calc_tool("items[].amount_won"))
note = Callout(title="알아 두세요", text=formatString("\${formatDate(value:\${calc_tool(pick:'next_on')}, format:'M월 d일')}에 큰 돈이 나가요"), status="warn")
goLabel = Text("그 전에 알림 받기")
go = Button(goLabel, "primary", Event("some_action", {on: calc_tool("next_on")}))
root = Column([top, mix, plan, note, go])
</a2ui>

예시 3: 선택지 비교 + 변화 + 접어 둔 기준
<a2ui>
surface("ex3")
head = Text(formatString("\${/years}년 뒤에는 두 번째가 \${formatWon(value:\${calc_tool(pick:'gap_won', years:\${/years})})} 더 남아요"))
cards = Compare(labels=["지금처럼", "바꾸면"], values=calc_tool(["keep_won", "change_won"], $/years), unit="원", notes=["매달 그대로", "매달 조금 더"], best=1, tone="violet")
trend = LineChart(labels=calc_tool("points[].year", $/years), values=calc_tool("points[].balance_won", $/years), labelUnit="년", shape="area", tone="violet")
period = Slider("기간(년)", 1, 10, $/years, 9)
basis = Notes(items=calc_tool("basis", $/years), title="계산 기준", fold=true)
goLabel = Text("바꾸는 절차 보기")
go = Button(goLabel, "primary", Event("some_action", {id: calc_tool("id", $/years)}))
root = Column([head, cards, trend, period, basis, go])
</a2ui>`;
const BUTTONS = buttons.map(t => '  - ' + t.name + '(' + Object.entries(t.inputSchema.properties).map(([k, s]) => arg(k, s, t.inputSchema.required ?? [])).join(', ') + '): ' + t.description.split('.')[0]).join('\n');
const INSTRUCTIONS = [
  'For layout, use the Row and Column components to organize other components.',
  'To put data or function results into text, use formatString("...${expression}...").',
  '',
  '## iM뱅크 홈 대화 규칙',
  '',
  '### 숫자와 표기',
  '- 금액, 날짜, 계산 결과는 은행 함수(' + model.map(t => t.name).join(', ') + ')에서만 가져온다. 숫자를 직접 쓰지 않는다. 첫 인자 pick으로 출력의 어느 값을 쓸지 고른다.',
  '- 금액은 원 단위다. 글자에 넣을 때는 formatWon으로 바꾼다. 부품(Stat, Bars, Share, Progress 등)에는 원 값을 그대로 넣고 unit="원"을 준다.',
  "- 날짜(YYYY-MM-DD)를 글자로 보일 때는 formatDate(value:..., format:'M월 d일')를 쓴다.",
  '- 함수 표기는 두 가지다. 섞으면 값이 비거나 화면이 통째로 그려지지 않는다.',
  "  - formatString 글자 안: ${plan_goal(pick:'monthly_needed_won', goal_won:50000000, months:${/months})}처럼 '이름:값', 경로는 ${/months}",
  '  - 글자 밖(부품 인자, Event의 context): plan_goal("monthly_needed_won", 50000000, $/months)처럼 순서대로, 또는 이름=값. 경로는 $/months',
  '- root에는 부품을 직접 만든다: root = Column([...]).',
  '- Slider의 label, min, max에는 글자와 숫자를 직접 넣는다. 부품 이름을 넣는 곳은 Button의 child와 Column·Row·Card·List의 자식뿐이다.',
  '- 조건을 바꾸는 값은 Slider를 데이터 모델 경로에 묶고 같은 경로를 함수 인자에 넣는다. 처음 값을 질문에서 알 수 없으면(하루 지출, 전세 보증금, 저축할 돈 등) 경로를 비워 둔다. 앱이 은행 기본값으로 채운다.',
  '',
  '### 화면 구성: 질문마다 다르게, 내용에 맞게',
  '- 정해진 순서나 틀은 없다. 다만 맨 위는 질문에 대한 결론이고, 맨 아래는 은행 기능 버튼과 FollowUps다.',
  '- 결론은 은행 함수가 여러 데이터를 합쳐서 낸 값(쓸 수 있는 돈, 필요한 돈과 저축 여력, 남는 돈, 달라지는 부담)이다. Stat(size="lg")이나 짧은 한 문장으로 보여 준다. 계산 과정을 설명하는 문장으로 시작하지 않는다.',
  '- 내용의 성격에 맞는 부품을 고른다:',
  '  - 결론 숫자 하나 → Stat. 숫자 2~3개를 나란히 → Row 안에 Stat 여러 개',
  '  - 기준·목표·한도에 얼마나 찼나 → Progress (bar, ring, half 중에서)',
  '  - 전체가 어떻게 나뉘나 → Share (band, donut 중에서)',
  '  - 언제 무엇이 나가나 → Timeline',
  '  - 선택지 2~4개 비교 → Compare',
  '  - 금액 크기 비교 → Bars. 시간에 따른 변화 → LineChart (line, area, step 중에서)',
  '  - 조건을 채웠나 → Checklist. 계산에 쓴 값 → KeyValue. 기준 문장 → Notes(title, fold=true)',
  '  - 주의·기회 한마디 → Callout. 상태 한 단어 → Tag',
  '- 시각 부품은 한 화면에 2~3가지를 섞고, 같은 부품을 두 번 넘게 쓰지 않는다. 숫자를 글자로만 늘어놓지 않는다.',
  '- 색(tone)과 모양(shape, style, size)은 내용에 맞게 고른다. 한 화면에 2~3색까지, 같은 뜻에는 같은 색. 모자람·손해·주의는 Tag나 Callout의 status(bad, warn)로 알린다.',
  '- 글은 짧게 쓴다. 한 문장에 숫자를 셋 넘게 넣지 않는다. 숫자는 부품이 보여 준다.',
  '- 슬라이더가 있으면 그 값에 따라 달라지는 부품(Stat, Progress, LineChart 등)에 같은 경로를 넣은 은행 함수를 쓴다.',
  '- 단순 조회 질문에는 슬라이더와 그래프를 넣지 않는다.',
  '',
  '### 규제',
  '- 설명에 "고객 가정 입력"이 붙은 인자를 슬라이더로 둘 때는 이름에 "(가정)"을 붙인다(G1). 상승률·수익률 슬라이더는 최솟값을 0보다 작게 한다(G3).',
  '- 결론에 결과를 만든 조건(금리, 기한, 하루 지출 등)을 함께 보여 준다(G2). 예: "연 3%라면 36개월 동안 매달 99만 원"',
  '- 상품·선택지를 비교하는 화면은 은행 함수의 basis 문장을 Notes로 보여 준다(G5).',
  '- 자격·심사 결과를 판정하는 문장("받을 수 있어요", "승인돼요")을 쓰지 않는다(G6).',
  '',
  '### 끝: 은행 기능 버튼',
  '- 모든 화면은 은행 기능 버튼 하나 이상으로 끝낸다. 버튼의 필수 인자는 빠짐없이 넣고, 계좌·상품 id와 금액은 은행 함수 결과에서 가져온다. 예: compare_break_vs_keep("prepayment.account_id")',
  '- 버튼 아래에 FollowUps로 이어서 물어볼 만한 질문 2~3개를 둔다.',
  '- open_screen의 screen_id는 다음 중 하나다: ' + SCREENS,
  '- 은행 기능 버튼은 Button의 action에 Event(버튼 이름, {인자})를 넣는다. 버튼을 누르면 앱이 미리 보기, 확인 카드, 인증(Face ID 등)을 띄우므로 확인 카드와 승인 버튼은 만들지 않는다. 버튼 이름과 인자(?는 생략 가능):',
  BUTTONS,
  '',
  EXAMPLE,
].join('\n');
const KEEP = ['Text', 'Row', 'Column', 'List', 'Card', 'Divider', 'Button', 'Slider'];
const out = {
  $schema: 'https://a2ui.org/specification/v1_0/catalog_definition.json',
  protocolVersion: '1.0',
  title: 'iM뱅크 홈 대화 부품',
  description: 'A2UI 기본 부품 ' + KEEP.length + '개 + iM 부품 ' + Object.keys(PARTS).length + '개 + 은행 함수. 설계/데이터스키마.md 6장. 손으로 고치지 않는다: 프로토타입/생성UI_비교의 src/parts.js와 make_catalog.mjs를 고치고 npm run catalog로 만든다.',
  catalogId: 'https://imbank.example/catalogs/home-chat/v1.json',
  instructions: INSTRUCTIONS,
  components: { ...pickOf(basic.components, KEEP), ...IM_COMPONENTS },
  functions: { ...pickOf(basic.functions, ['formatString', 'formatNumber', 'formatDate']), formatWon, ...Object.fromEntries(model.map(t => [t.name, bankFn(t)])) },
  $defs: { Weight: basic.$defs.Weight },
};
// A2UI는 anyComponent·anyFunction의 oneOf에 든 이름만 쓸 수 있게 한다. 기본 카탈로그 목록을 그대로 두면 iM 부품이 빠진다
out.$defs.anyComponent = { ...basic.$defs.anyComponent, oneOf: Object.keys(out.components).map(n => ({ $ref: '#/components/' + n })) };
out.$defs.anyFunction = { ...basic.$defs.anyFunction, oneOf: Object.keys(out.functions).map(n => ({ $ref: '#/functions/' + n })) };
fs.writeFileSync(path.join(DIR, 'a2ui_catalog.json'), JSON.stringify(out, null, 2) + '\n');
console.log('components', Object.keys(out.components).length, 'functions', Object.keys(out.functions).join(','), 'bytes', JSON.stringify(out).length);
