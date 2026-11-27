// 방식별로 AI에게 주는 지시문. 질문, 은행 도구, 화면 규칙(순서·한국어·숫자는 은행 도구에서)은 세 방식에 같게 준다.
import { generateSystemPrompt } from '@openuidev/react-lang';
import { openuiLibrary, openuiPromptOptions } from '@openuidev/react-ui/genui-lib';
import { TOOL_SPECS, TODAY } from './bank.js';
import { a2uiPrompt } from './a2ui.jsx';

export const QUESTIONS = {
  goal: { label: '목표 역산', text: '3년 안에 5,000만 원 모으려면?', kind: 'sim', args: { goal_manwon: 5000, months: 36 } },
  netflix: { label: '넷플릭스 결제일', text: '이번 달 넷플릭스 언제 결제됐지?', kind: 'lookup' },
  fresh: { label: '처음 보는 질문', text: '2년 뒤 결혼 자금으로 3,000만 원이 필요한데, 중간에 500만 원을 꺼내 써도 돼?', kind: 'sim', args: { goal_manwon: 3000, months: 24, withdraw_manwon: 500 } },
  // A2UI 규칙을 위 세 질문으로 다듬은 뒤 넣은 질문. 규칙에 맞춰지지 않은 상태로 두 오픈소스를 비교한다
  rate: { label: '새 질문(금리)', text: '금리 4%짜리 적금으로 2년 안에 4,000만 원 모으려면 매달 얼마씩 넣어야 해?', kind: 'sim', args: { goal_manwon: 4000, months: 24, rate_pct: 4 } },
};
export const WAYS = {
  pick: { label: '화면 고르기', sub: '우리가 만든 화면 중에서 AI가 고른다' },
  openui: { label: '부품 조립 · 전체 부품', sub: 'OpenUI 기본 부품을 모두 주고 공식 지시문 그대로' },
  lite: { label: '부품 조립 · 고른 부품', sub: '같은 OpenUI, 은행 화면에 쓸 부품만 남겼다' },
  a2ui: { label: '부품 조립 · A2UI', sub: '구글 A2UI 기본 부품에 그래프 하나만 직접 더했다' },
  html: { label: 'HTML 통째로 쓰기', sub: 'AI가 화면 코드를 직접 쓴다' },
};
// 은행 화면에 쓸 부품만 남긴 목록. 부품이 줄면 지시문이 짧아져 첫 글자가 빨리 나오는지 본다
const KEEP = ['Stack', 'Card', 'CardHeader', 'TextContent', 'Callout', 'TextCallout', 'Separator', 'LineChart', 'AreaChart', 'BarChart', 'Series',
  'Table', 'Col', 'FormControl', 'Slider', 'Buttons', 'Button', 'ListBlock', 'ListItem'];
export const liteLibrary = openuiLibrary.extend({ components: { remove: Object.keys(openuiLibrary.components).filter(n => !KEEP.includes(n)) } });
export const LIBRARY = { openui: openuiLibrary, lite: liteLibrary };

const CONTEXT = `iM뱅크 앱의 홈 대화 화면이다. 고객이 말로 물으면 그 자리에 화면을 보여 준다. 오늘은 ${TODAY}.`;
const RULES = [
  '화면의 글자는 모두 한국어로 쓴다. 금액은 "만 원" 또는 "원" 단위를 붙인다.',
  '모바일 화면(폭 360px)이다. 세로로 쌓는다.',
  '금액, 날짜, 계산 결과는 반드시 은행 도구의 결과에서 가져온다. 숫자를 지어내거나 직접 계산하지 않는다.',
  '계산이 필요한 질문의 화면 순서: 요약 한 줄(큰 글자) → 그래프 → 조건을 바꾸는 슬라이더 → 은행 기능 버튼.',
  '슬라이더를 움직이면 은행 도구를 다시 불러 요약과 그래프가 바뀌어야 한다.',
  '은행 기능 버튼을 누르면 preview_auto_transfer를 부르고, 그 결과(보내는 계좌, 넣는 곳, 금액, 첫 이체일, 승인 방법)를 확인 카드로 보여 준다.',
  '단순 조회 질문에는 슬라이더와 그래프를 넣지 않는다. 답을 한눈에 보이게 한다.',
];

const sig = sch => Object.entries(sch.properties).map(([k, v]) => `${k}${sch.required?.includes(k) ? '' : '?'}: ${v.type}${v.description ? ` /* ${v.description} */` : ''}`).join(', ');
const out = sch => Object.entries(sch.properties).map(([k, v]) => v.type === 'array' ? `${k}: [{${Object.keys(v.items.properties).join(', ')}}]` : k).join(', ');
const TOOL_TEXT = TOOL_SPECS.map(t => `- ${t.name}({${sig(t.inputSchema)}}) → {${out(t.outputSchema)}}\n  ${t.description}`).join('\n');

// ① 부품 조립: OpenUI가 제공하는 공식 지시문 생성기를 그대로 쓰고, 우리 규칙과 틀 예시 하나만 더한다
const OPENUI_EXAMPLE = `Example — slider-driven simulator (pattern only; "tool_name" and "write_tool" are placeholders, use the real tools above):

root = Stack([summary, chart, control, actions, confirm])
$amount = [100]
sim = Query("tool_name", {amount: $amount}, {total: 0, points: []})
summary = TextContent("결과 " + sim.total + "만 원", "large-heavy")
chart = LineChart(sim.points.label, [Series("잔액", sim.points.value)])
control = FormControl("금액", Slider("amount", "continuous", 10, 300, 10, [100], null, null, $amount))
saveResult = Mutation("write_tool", {amount: sim.total})
actions = Buttons([Button("실행하기", @Run(saveResult), "primary")])
confirm = saveResult.status == "success" ? Callout("info", "확인해 주세요", "승인 방법: " + saveResult.data.approval) : null`;

const OPENUI_RULES = [...RULES,
  '이 대화에서는 도구를 미리 불러 볼 수 없다. Query의 기본값은 "Default values for Query results"의 모양을 그대로 쓴다.',
  'Slider의 value에 묶는 $변수는 숫자 배열이다. 예: $months = [36]. 그 $변수를 Query 인자에 그대로 넣는다.',
  '코드 펜스(```)나 설명 없이 openui-lang 코드만 출력한다.'];
// 전체 부품: OpenUI가 주는 예시 6개와 규칙을 그대로 둔다. 고른 부품: 빠진 부품을 쓰는 공식 예시는 빼고 틀 예시만 준다
const openuiPrompt = lite => generateSystemPrompt({
  library: (lite ? liteLibrary : openuiLibrary).toSpec(),
  promptOptions: {
    ...(lite ? {} : openuiPromptOptions),
    preamble: CONTEXT, tools: TOOL_SPECS, toolExamples: [OPENUI_EXAMPLE],
    additionalRules: [...(lite ? [] : openuiPromptOptions.additionalRules ?? []), ...OPENUI_RULES],
  },
});

// ② HTML 통째로 쓰기: 같은 규칙, 같은 도구. 도구는 화면 안에서 bank()로 부른다
const htmlPrompt = () => `${CONTEXT}
너는 이 화면을 HTML 문서 하나로 만든다. 답은 <!doctype html>로 시작하는 HTML만 출력한다. 설명이나 코드 펜스(\`\`\`)를 쓰지 않는다.

## 형식
- <style>과 <script>는 문서 안에 직접 쓴다. 바깥 파일, 글꼴, CDN, fetch는 쓸 수 없다(막혀 있다).
- 디자인: 흰 바탕, 글자 #152a3c, 강조 #185bb0, 선 #dbe2e9, 모서리 12px, 시스템 글꼴. 그래프는 인라인 SVG로 그린다.
- <head>와 <style>을 먼저 쓰고, <body>의 보이는 부분을 쓴 다음, <script>는 맨 끝에 둔다. 화면이 오는 대로 보이게 하기 위해서다.

## 규칙
${RULES.map(r => '- ' + r).join('\n')}

## 은행 도구
화면 안에서 \`await bank('도구이름', {인자})\`로 부른다. bank는 이미 들어 있다. 결과는 아래 모양의 객체다.
${TOOL_TEXT}

## 틀 예시 (tool_name, write_tool은 자리 표시다. 위의 실제 도구를 쓴다)
<input type="range" id="amt" min="10" max="300" step="10" value="100">
<script>
async function draw(){ const r = await bank('tool_name', {amount: +amt.value}); total.textContent = r.total + '만 원'; }
amt.addEventListener('input', draw); draw();
go.onclick = async () => { const c = await bank('write_tool', {amount: +amt.value}); card.textContent = '승인 방법: ' + c.approval; };
</script>`;

// ③ 화면 고르기: AI는 준비된 화면 이름과 값만 정한다
const pickPrompt = () => `${CONTEXT}
앱에는 미리 만든 화면이 두 개 있다. 질문에 맞는 화면을 하나 골라 JSON 한 줄만 출력한다. 설명이나 코드 펜스를 쓰지 않는다.

- goal_plan: 목표 금액을 기한 안에 모으는 계획. 요약, 그래프, 기한 슬라이더, 자동이체 버튼이 있다. 인자 {"goal_manwon": 숫자, "months": 숫자}
- payment_lookup: 가맹점 결제 내역 조회. 인자 {"keyword": "가맹점 이름"}

맞는 화면이 있으면: {"screen":"goal_plan","args":{"goal_manwon":1000,"months":12}}
질문의 조건을 화면이 다 담지 못하거나 맞는 화면이 없으면: {"screen":"none","text":"한국어 한두 문장"}
text에는 금액이나 날짜를 지어내서 쓰지 않는다.`;

// 고른 부품 쪽은 공식 지시문에서 "쓰기 전에 도구부터 불러 봐라", "끝내기 전에 처음부터 검산해라" 두 대목을 뺀다.
// 둘 다 답을 쓰기 전 생각을 길게 만든다. 검산은 모델이 아니라 화면 쪽 검사기가 한다.
const trimmed = p => p.replace(/## Data Workflow[\s\S]*?(?=## Available Tools)/, '').replace(/## Final Verification[\s\S]*?5\. [^\n]*\n/, '')
  + '\n\n미리 검토하거나 계획을 세우지 말고 곧바로 root 줄부터 쓴다.';
export const systemPrompt = way => ({ openui: () => openuiPrompt(false), lite: () => trimmed(openuiPrompt(true)), a2ui: a2uiPrompt, html: htmlPrompt, pick: pickPrompt })[way]();
// 모델이 규칙을 어기고 코드 펜스로 감싸도 화면은 그리게 한다
export const stripFence = s => s.replace(/^\s*```[a-z-]*\s*\n?/i, '').replace(/\n?```\s*$/, '');
