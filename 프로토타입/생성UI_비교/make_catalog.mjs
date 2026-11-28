// 설계/catalog/a2ui_catalog.json을 만든다: A2UI 기본 부품 8개 + iM 부품 4개 + 은행 함수(tools.json의 질문 단위 도구).
// 부품·지시문을 고칠 때는 이 파일을 고치고 npm run catalog (만든 뒤 check_catalog.mjs로 검사한다).
import fs from 'node:fs';
import path from 'node:path';
const DIR = path.resolve(import.meta.dirname, '../../설계/catalog');
const basic = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'node_modules/@a2ui/web_core/src/v1_0/schemas/catalogs/basic/catalog.json'), 'utf8'));
const tools = JSON.parse(fs.readFileSync(path.join(DIR, 'tools.json'), 'utf8')).tools;
const CT = n => ({ $ref: 'common_types.json#/$defs/' + n });
const pickOf = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));

const comp = (name, description, props, required) => ({
  type: 'object', description,
  properties: { component: { const: name }, ...props, weight: { $ref: '#/$defs/Weight' } },
  required: ['component', ...required],
});
const IM_COMPONENTS = {
  LineChart: comp('LineChart', '선 그래프. 세로축은 원 금액이고 화면에서 만 원으로 줄여 보여 준다. 0 아래 구간은 빨갛게 칠한다.', {
    labels: { ...CT('DynamicValue'), description: '가로축 값 목록. 개월 수, 연도, 날짜(YYYY-MM-DD) 중 하나' },
    values: { ...CT('DynamicValue'), description: '세로 값(원). 선 하나는 숫자 배열, 선 여러 개는 배열의 배열' },
    names: { ...CT('DynamicStringList'), description: '선 이름. 선이 여러 개일 때 values 순서대로' },
    labelUnit: { type: 'string', enum: ['개월', '년', '날짜'], description: '가로축 값의 단위' },
    target: { ...CT('DynamicNumber'), description: '가로 점선으로 표시할 목표 금액(원)' },
  }, ['labels', 'values']),
  Bars: comp('Bars', '금액 2~4개를 가로 막대로 나란히 비교한다. 화면에서 만 원으로 줄여 보여 준다.', {
    labels: { ...CT('DynamicStringList'), description: '막대 이름' },
    values: { ...CT('DynamicValue'), description: '막대 값(원) 배열. labels와 길이가 같다' },
  }, ['labels', 'values']),
  Checklist: comp('Checklist', '조건 목록. 항목마다 충족(met)·미충족(unmet)·모름(unknown) 표시와 놓친 이유를 보여 준다.', {
    items: { ...CT('DynamicValue'), description: '[{label, status, missing?}] 배열. check_pref_conditions의 items를 그대로 넣는다' },
  }, ['items']),
  Notes: comp('Notes', '작은 글씨 목록. 비교 기준, 가정, 계산 기준 문장을 보여 준다.', {
    items: { ...CT('DynamicValue'), description: '문장 배열' },
  }, ['items']),
};

// 질문 단위 도구의 출력 필드 (데이터스키마.md 5장). pick 설명에 쓴다
const OUTPUT = {
  PaymentSearch: 'keyword, count, rows[] {on, merchant, amount_won}, last_on, last_amount_won, pay_day, next_expected_on',
  BalanceProjection: 'daily_spend_won, until, points[] {on, balance_won}, min_balance_won, short_on(잔액이 0 아래로 가는 첫날, 없으면 비어 있음)',
  'PrefCheck[]': '계좌별 배열. [0].account_id, [0].items[] {condition_id, label, status, months_met, missing, rate_add}, [0].missed_rate(연 %p), [0].missed_interest_won',
  GoalPlan: 'goal_won, months, rate_pct, product_id, start_won, monthly_needed_won, capacity_won, within_capacity, over_capacity_won, interest_won, final_balance_won, curve[] {month, balance_won}',
  BreakCompare: 'on, termination {account_id, input {on}, output {payout, payout_at_maturity}, valid_until}, prepayment {account_id, input {on, amount}, output {fee, interest_saved}, valid_until}, lost_interest_won, saved_interest_won, fee_won, net_won',
  HousingCompare: 'years, options[] {option(jeonse·monthly·buy 순서), points[] {year, net_worth_won}, final_won}, assumptions[] {key, value}, basis[](비교 기준 문장), policies_applied[], loan_product_id',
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
  description: '원 금액을 화면 표기로 바꾼다. 1만 원 이상은 "1,212만 원", 미만은 "17,000원".',
  returnType: 'string',
  properties: { '@call': { const: 'formatWon' }, args: { type: 'object', properties: { value: { ...CT('DynamicNumber'), description: '원 금액' } }, required: ['value'], unevaluatedProperties: false } },
  required: ['@call', 'args'],
};

const model = tools.filter(t => t.call === 'model'), buttons = tools.filter(t => t.call === 'button');
for (const t of model) if (!OUTPUT[t.output]) throw new Error('OUTPUT에 ' + t.output + '의 출력 필드 목록을 더한다 (' + t.name + ')');
const arg = (k, s, req) => k + (req.includes(k) ? '' : '?') + (s.type ? ': ' + (s.type === 'integer' ? 'number' : s.type) : '');
const BUTTONS = buttons.map(t => '  - ' + t.name + '(' + Object.entries(t.inputSchema.properties).map(([k, s]) => arg(k, s, t.inputSchema.required ?? [])).join(', ') + '): ' + t.description.split('.')[0]).join('\n');
const INSTRUCTIONS = [
  'For layout, use the Row and Column components to organize other components.',
  'To put data or function results into text, use formatString("...${expression}...").',
  '',
  '## iM뱅크 홈 대화 규칙',
  '',
  '- 금액, 날짜, 계산 결과는 은행 함수(' + model.map(t => t.name).join(', ') + ')에서만 가져온다. 숫자를 직접 쓰지 않는다. 첫 인자 pick으로 출력의 어느 값을 쓸지 고른다.',
  '- 금액은 원 단위다. 글자에 넣을 때는 formatWon으로 바꾼다. 그래프와 막대에는 원 값을 그대로 넣는다.',
  "- 날짜(YYYY-MM-DD)를 글자로 보일 때는 formatDate(value:..., format:'M월 d일')를 쓴다.",
  '- 함수 표기는 두 가지다. 섞으면 값이 비거나 화면이 통째로 그려지지 않는다.',
  "  - formatString 글자 안: ${plan_goal(pick:'monthly_needed_won', goal_won:50000000, months:${/months})}처럼 '이름:값', 경로는 ${/months}",
  '  - 글자 밖(부품 인자, Event의 context): plan_goal("monthly_needed_won", 50000000, $/months)처럼 순서대로, 또는 이름=값. 경로는 $/months',
  '- root에는 부품을 직접 만든다: root = Column([...]).',
  '- Slider의 label에는 글자를 넣는다. 부품 이름을 넣는 곳은 Button의 child와 Column·Row·Card·List의 자식뿐이다.',
  '- 조건을 바꾸는 값은 Slider를 데이터 모델 경로에 묶고 같은 경로를 함수 인자에 넣는다. 처음 값을 질문에서 알 수 없으면(하루 지출, 집값 상승률 등) 경로를 비워 둔다. 앱이 은행 기본값으로 채운다.',
  '- 설명에 "고객 가정 입력"이 붙은 인자를 슬라이더로 둘 때는 이름에 "(가정)"을 붙인다(G1). 상승률·수익률 슬라이더는 최솟값을 0보다 작게 한다(G3).',
  '- 요약 문장에 결과를 만든 조건(금리, 기한, 하루 지출 등)을 함께 쓴다(G2). 예: "연 3%라면 36개월 동안 매달 99만 원"',
  '- 상품·선택지를 비교하는 화면은 비교 기준을 Notes로 보여 준다(G5).',
  '- 자격·심사 결과를 판정하는 문장("받을 수 있어요", "승인돼요")을 쓰지 않는다(G6).',
  '- 화면 순서: 요약 한 줄 → 그래프 또는 비교 → 슬라이더 → 은행 기능 버튼. 단순 조회 질문에는 슬라이더와 그래프를 넣지 않는다.',
  '- 은행 기능 버튼은 Button의 action에 Event(버튼 이름, {인자})를 넣는다. 버튼을 누르면 앱이 미리 보기, 확인 카드, 인증(Face ID 등)을 띄우므로 확인 카드와 승인 버튼은 만들지 않는다. 버튼 이름과 인자(?는 생략 가능):',
  BUTTONS,
].join('\n');
const KEEP = ['Text', 'Row', 'Column', 'List', 'Card', 'Divider', 'Button', 'Slider'];
const out = {
  $schema: 'https://a2ui.org/specification/v1_0/catalog_definition.json',
  protocolVersion: '1.0',
  title: 'iM뱅크 홈 대화 부품',
  description: 'A2UI 기본 부품 8개 + iM 부품 4개 + 은행 함수. 설계/데이터스키마.md 6장. 손으로 고치지 않는다: 프로토타입/생성UI_비교/make_catalog.mjs에서 npm run catalog로 만든다.',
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



