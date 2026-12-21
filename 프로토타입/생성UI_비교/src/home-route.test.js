import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { A2uiRequestProcessor } from '@a2ui/agent';
import { PERSONAS, SCENARIOS, TOOLS } from '../../bank/load.ts';
import { situationOf } from '../../bank/situation.ts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OUT_OF_SCOPE, homeBank, homePrompt, lookupHome, resolveHomeRoute, sanitizeQuestionForModel, urgentRoute } from './home-route.js';

// Node에서도 앱과 같은 JSX·CSS·카탈로그를 읽어 실제 수리기와 파서를 검사한다.
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
after(() => server.close());
const { imAsk, imPrompt, imCatalog, homeScreen, calculationFor, pick } = await server.ssrLoadModule('/src/im.jsx');
const { calculate } = await server.ssrLoadModule('/src/home-chat.jsx');
const parser = new A2uiRequestProcessor([imCatalog]);
const md = readFileSync(new URL('../../../설계/catalog/a2ui_examples.md', import.meta.url), 'utf8');
const answers = Object.fromEntries([...md.matchAll(/^## (\w+)[\s\S]*?(<a2ui>[\s\S]*?<\/a2ui>)/gm)].map(m => [m[1], m[2]]));
const components = text => parser.parseResponse(text).flatMap(p => p.a2ui ?? []).flatMap(m => m.createSurface?.components ?? []);

const route = (q, output, persona = 'kim') => resolveHomeRoute(q, JSON.stringify(output), persona);
const move = { kind: 'calc', tool: 'simulate_debit_day', args: { day: 26 } };

test('Progress 세 모양에서 0 이하 기준은 100% 또는 0%로 표시하고 정상 초과는 유지한다', async () => {
  const { Progress } = await server.ssrLoadModule('/src/im-parts.jsx');
  for (const shape of ['ring', 'half', 'bar']) {
    const render = (value, max) => renderToStaticMarkup(createElement(Progress, { shape, value, max, unit: '원' }));
    for (const max of [0, -1]) {
      for (const value of [543667, 0, -1]) {
        const html = render(value, max), pct = value >= 0 ? '100%' : '0%';
        assert.ok(html.includes('aria-label="' + pct + '"'));
        assert.ok(html.includes(shape === 'bar' ? 'width:' + pct : '>' + pct + '</text>'));
        assert.doesNotMatch(html, /54366700|NaN|Infinity|im-over|class="over"/);
      }
    }
    assert.doesNotMatch(render(Infinity, NaN), /NaN|Infinity/);
    assert.match(render(150, 100), /150%.*기준보다 \+50원 더/);
  }
});

test('질문의 식별번호만 가리고 금액·날짜·기간·금리는 보존한다', () => {
  const keep = '5,000만 원 300만원 150만원 3년 36개월 26일 12월 25일 3.5% 2026-12-25 1000000000원';
  const ids = '110-123-456789 1002-123-456789 123-45-67890 123456-1234567 010-1234-5678 1234-5678-9012-3456';
  assert.equal(sanitizeQuestionForModel(ids + ' ' + keep), '[계좌번호] [계좌번호] [계좌번호] [주민번호] [전화번호] [카드번호] ' + keep);
});

test('무단 결제·이체 신고를 감지하고 정상 자동납부와 구별한다', () => {
  for (const q of ['나 결제 안 했는데 문자가 왔어.', '나도 모르게 송금됐어.', '내가 이체한 적 없는데 돈이 빠졌어.',
    '결제한 적 없는데 승인 문자', '본인이 안 한 이체', '모르는 사람이 송금', '돈이 무단으로 빠져나갔어']) {
    assert.equal(urgentRoute(q)?.kind, 'urgent', q);
  }
  for (const q of ['월세가 자동으로 빠져나갔어', '자동이체가 빠져나갔는데']) assert.equal(urgentRoute(q), null);
});

const calcArgs = (q, tool, args) => route(q, { kind: 'calc', tool, args }).args;
test('질문에 근거 없는 금리·금액·기간·날짜를 버린다', () => {
  const goal = { goal_won: 50000000, months: 36 };
  assert.deepEqual(calcArgs('3년 안에 5,000만 원 모으려면?', 'plan_goal', { ...goal, rate_pct: 15 }), goal);
  assert.equal(route('모으려면?', { kind: 'calc', tool: 'plan_goal', args: goal }).clarify, true);
  assert.deepEqual(calcArgs('3년 5000만원 연 4%', 'plan_goal', { ...goal, rate_pct: 15, withdraw_won: 300000 }), goal);
  assert.deepEqual(calcArgs('넷플릭스 언제?', 'find_payments', { keyword: '넷플릭스', months: 12 }), { keyword: '넷플릭스' });
  assert.deepEqual(calcArgs('월세 26일로', move.tool, { day: 26 }), { day: 26 });
  assert.deepEqual(calcArgs('월세 1일로', move.tool, { day: 26 }), {});
  const until = '2026-12-25';
  assert.deepEqual(calcArgs('12월 25일까지', 'project_balance', { until }), { until });
  assert.deepEqual(calcArgs('12월 24일까지', 'project_balance', { until }), {});
  assert.deepEqual(calcArgs('적금 깨면?', 'compare_break_vs_keep', { on: until }), {});
});

test('원화 단위, 연·개월, 비율 표현을 환산한다', () => {
  for (const [text, goal_won] of [['5000만원', 5e7], ['5천만 원', 5e7], ['5천만원', 5e7], ['1억', 1e8], ['1.5억', 1.5e8],
    ['150만', 15e5], ['50만', 5e5], ['52,000원', 52000], ['3만원', 30000]]) {
    if (goal_won < 100000) assert.deepEqual(calcArgs(text, 'split_salary', { save_won: goal_won }), { save_won: goal_won });
    else assert.deepEqual(calcArgs(text + ' 3년', 'plan_goal', { goal_won, months: 36 }), { goal_won, months: 36 }, text);
  }
  for (const [text, months] of [['5년', 60], ['1년', 12], ['6개월', 6], ['24개월', 24], ['6달', 6]]) {
    const args = { goal_won: 5e7, months };
    assert.deepEqual(calcArgs('5000만원 ' + text, 'plan_goal', args), args);
  }
  for (const [text, rate_pct] of [['15%', 15], ['3.5%', 3.5], ['연 4%', 4], ['금리 4', 4]]) {
    const args = { goal_won: 5e7, months: 36, rate_pct };
    assert.deepEqual(calcArgs('5000만원 3년 ' + text, 'plan_goal', args), args);
  }
  for (const [text, cut_pct] of [['반만', 50], ['절반', 50], ['다', 100], ['모두', 100], ['전부', 100]]) {
    const args = { category: '배달', cut_pct };
    assert.deepEqual(calcArgs('배달 ' + text + ' 줄이면', 'cut_habit', args), args);
  }
});

test('기기값과 성과급 금액은 질문에 있어야 계산한다', () => {
  for (const [tool, q, amount, args] of [
    ['compare_installment_vs_save', '폰 할부 vs 모아서 사기', '150만원', { price_won: 1500000 }],
    ['split_bonus', '성과급', '300만 원', { bonus_won: 3000000 }],
  ]) {
    for (const supplied of [{}, args]) assert.equal(route(q, { kind: 'calc', tool, args: supplied }).clarify, true);
    assert.deepEqual(calcArgs(q + ' ' + amount, tool, args), args);
  }
});

test('조회 답변에 예상 결제일, 납입 횟수, 자동이체 합계와 항목, 지난 급여액을 표시한다', () => {
  const read = topic => lookupHome({ topic, target: topic === 'find_payments' ? topic : 'get_overview', args: { keyword: '넷플릭스' } },
    homeBank.kim, { won: n => n + '원', day: String }).message;
  assert.match(read('find_payments'), /17000원.*다음 예상 결제일은 2026-12-05/);
  assert.match(read('maturity'), /24개월 중 13개월 납입/);
  assert.match(read('auto'), /7건.*1422000원.*\n1일 월세.*450000원[\s\S]*26일 iM 스마트적금 500000원/);
  assert.match(read('salary'), /2026-11-25.*2100000원.*2026-12-25/);
});

test('분실을 앱 신고로 보내고 구매 질문은 긴급 처리하지 않는다', () => {
  assert.equal(urgentRoute('카드를 잃어버렸는데 사기 예방을 어떻게 해요?').kind, 'urgent');
  assert.equal(urgentRoute('제가 안 한 결제가 들어왔어요').kind, 'urgent');
  assert.equal(urgentRoute('긁은 적 없는 결제가 방금 떴어요').kind, 'urgent');
  assert.equal(urgentRoute('폰 사기 전에 돈 얼마나 모아?'), null);
  assert.equal(urgentRoute('투자하다 돈을 잃었어요'), null);
});

test('형식 오류와 없는 도구나 화면에는 고정 안내를 쓴다', () => {
  for (const out of ['글만 쓴 응답', 'null', '[]', '{"kind":"calc","tool":"unknown"}', '{"kind":"simple","target":"unknown"}']) {
    const result = resolveHomeRoute('질문', out, 'kim');
    assert.equal(result.kind, 'ask');
    assert.ok(result.message);
  }
  const result = route('거래내역 열어 줘', { kind: 'simple', target: 'tx_history', args: { screen_id: 'loan_apply' } });
  assert.equal(result.action.args.screen_id, 'tx_history');
});

test('관리비로 계산할 때 앱이 이체 대상을 고르고 모델의 ID는 버린다', () => {
  const result = route('관리비를 매달 26일로 옮기면?', { ...move, args: { day: 26, order_id: 'so_0001' } });
  assert.equal(result.kind, 'calc');
  assert.deepEqual(result.args, { day: 26 });
  const bank = homeBank.kim.call(result.tool, { ...result.args, ...result.bankArgs });
  assert.match(bank.result.payee, /관리비/);
  assert.equal(bank.result.day, 26);
  const preview = homeBank.kim.call('preview_auto_transfer', { order_id: bank.result.order_id, monthly_won: bank.result.amount_won, day: bank.result.day });
  assert.equal(preview.result.fields.find(f => f.label === '첫 이체일').value, bank.result.debit_after_on);
});

test('이체 대상이나 날짜가 모호하면 월세 기본값으로 계산하지 않는다', () => {
  for (const q of ['이체일을 26일로 옮기면?', '월세랑 관리비 이체일 옮기면?', '관리비 25일 뒤로 옮기면?']) {
    const result = route(q, move);
    assert.equal(result.kind, 'ask');
    assert.equal(result.clarify, true);
  }
});

test('결제 답변은 은행 값으로 만들고 거래내역에 실제 검색어를 넘긴다', () => {
  const q = '넷플릭스 언제 결제됐어?';
  const result = route(q, { kind: 'simple', target: 'find_payments', args: { keyword: '넷플릭스' }, say: '500원을 결제했어요.' });
  const rendered = lookupHome(result, homeBank.kim, { won: x => `${x}원`, day: x => x });
  assert.match(rendered.message, /17000원/);
  assert.equal(rendered.action.args.keyword, '넷플릭스');
  assert.equal(route(q, { kind: 'simple', target: 'find_payments', args: { keyword: '없는 곳' } }).kind, 'ask');
});

test('조회 요청은 모델이 계산이나 메뉴로 표시해도 은행 조회값으로 답한다', () => {
  const result = route('카드값 출금 예정일이랑 청구된 금액 알려 줘', { kind: 'calc', tool: 'get_overview', args: { topic: 'card' } });
  assert.deepEqual(result, { kind: 'simple', target: 'get_overview', topic: 'card' });
  const salary = route('다음 월급은 통장에 며칠에 들어오나요?', { kind: 'tool', tool: 'get_overview', topic: 'salary' });
  assert.deepEqual(salary, { kind: 'simple', target: 'get_overview', topic: 'salary' });
  const card = route('카드값 출금 예정일이랑 청구된 금액 알려 줘', { kind: 'simple', target: 'card_bill', topic: 'card' });
  assert.deepEqual(card, { kind: 'simple', target: 'get_overview', topic: 'card' });
  const orders = route('등록된 자동납부 몇 건이야?', { kind: 'simple', target: 'standing_orders', topic: '자동이체' });
  assert.deepEqual(orders, { kind: 'simple', target: 'get_overview', topic: 'auto' });
  const screen = route('자동이체 관리 화면으로 가 줘', { kind: 'simple', target: 'standing_orders', topic: 'auto' });
  assert.equal(screen.action.args.screen_id, 'standing_orders');
  assert.equal(route('조회', { kind: 'calc', tool: 'get_overview', args: { topic: 'unknown' } }).kind, 'ask');
});

test('가심사 버튼에는 질문에 맞는 가상 상품을 앱이 넣는다', () => {
  const result = route('신용대출 한도가 궁금해요', { kind: 'simple', target: 'get_prequal', args: { product_id: 'prd_jeonse' } });
  assert.equal(result.action.args.product_id, 'prd_credit');
  assert.match(result.message, /직장인신용대출/);
});

test('한국어 카드 청구 타깃은 조회로 복구하고 명시적 이동은 조회로 바꾸지 않는다', () => {
  const data = {kind:'simple', target:'카드 청구', topic:'card', args:{}};
  assert.deepEqual(route('이번 달 카드값 얼마 나와?', data), {kind:'simple', target:'get_overview', topic:'card'});
  assert.equal(route('카드 청구 화면 열어 줘', data).kind, 'ask');
  assert.equal(route('카드 청구 화면 열어 줘', {...data, target:'card_bill'}).action.args.screen_id, 'card_bill');
});

test('자동 구성 띠가 생길 때만 모델의 Share와 그 참조를 뺀다', () => {
  const r = {tool:'split_salary',args:{}};
  for (const group of ['Split','Knobs']) {
    const raw = `<a2ui>\nsurface("new")\nhead = Stat(label="남는 돈", value=split_salary("left_won"))\nmodelShare = Share(labels=split_salary("parts[].label"), values=split_salary("parts[].amount_won"))\nctl = ${group}("split_salary")\nbody = Column([modelShare, ctl])\nroot = Column([head, body])\n</a2ui>`;
    const screen = homeScreen(raw,r,'',answers,calculationFor('kim',r).result);
    assert.equal(screen.fallbackUsed,false);
    const shares = components(screen.text).filter(p => p.component === 'Share');
    assert.equal(shares.length,1);
    assert.equal(shares[0].id === 'modelShare',group === 'Knobs');
  }
});

test('복합 요청은 긴급 우선, 보험료·예방법 문의는 일반 경로', () => {
  for (const q of ['카드 분실했는데 이번 달 얼마까지 써도 돼?', '지갑을 잃어먹었어. 월급도 나눠 줘', '분실 보험은 있는데 방금 제가 안 한 결제가 떴어요']) {
    assert.equal(urgentRoute(q)?.kind, 'urgent');
    assert.equal(route(q, { kind: 'calc', tool: 'split_salary' }).kind, 'urgent');
  }
  for (const q of ['카드 분실 보험료 얼마야?', '사기 예방 방법', '보이스피싱 예방법 좀 알려 주실래요?']) {
    assert.equal(urgentRoute(q), null);
    assert.notEqual(route(q, { kind: 'ask', reason: 'urgent' }).kind, 'urgent');
  }
});

test('다른 말투의 이체 대상은 확인하고 대상 없는 대명사는 되묻는다', () => {
  for (const q of ['관리비 빠지는 날 좀 늦춰 보면 어때?', '관리비요, 매달 26일로요.']) {
    assert.match(homeBank.kim.call(move.tool, route(q, move).bankArgs).result.payee, /관리비/);
  }
  for (const q of ['그거 좀 뒤로 미루면?', '그 납부 말이에요']) assert.equal(route(q, { ...move, order: '관리비' }).clarify, true);
});

for (const [who, { data }] of Object.entries(PERSONAS)) {
  test(`모델 입력 비노출 · ${who}: 실제 계좌·급여·대출·계산값과 ID`, () => {
    const overview = homeBank[who].call('get_overview').result;
    const balances = [...data.accounts.map(a => a.balance), ...overview.loans.map(l => l.balance_won), overview.salary.last_amount_won];
    for (const { name: tool } of TOOLS.filter(t => t.call === 'model' && !['find_payments', 'get_overview'].includes(t.name))) {
      const args = tool === 'cut_habit' ? { category: '구독' } : {};
      const r = { tool, args, bankArgs: tool === move.tool ? { order_id: data.standing_orders[0].order_id } : {} };
      const { ok, result } = calculationFor(who, r);
      assert.ok(ok, tool);
      const question = '조건을 12개월로 바꾸면?', ask = imAsk(question, r, situationOf(tool, result));
      assert.ok(ask.startsWith(question));
      assert.doesNotMatch(ask.slice(question.length), /\d/); // 원문 이외의 작은 수·날짜·비율까지 차단
      const system = imPrompt(r);
      assert.equal(system, imPrompt({ tool })); // 시스템 지시문은 도구 규격만으로 동일해야 한다.
      const prompts = [homePrompt, system, ask.slice(question.length)].join('\n');
      assert.doesNotMatch(prompts, /acc_|so_/);
      const numbers = new Set((prompts.match(/\d+(?:,\d{3})*/g) ?? []).map(v => Number(v.replaceAll(',', ''))));
      const amounts = [...balances];
      JSON.stringify(result, (k, v) => { if (k.endsWith('_won') && typeof v === 'number' && Math.abs(v) >= 1000) amounts.push(Math.abs(v)); return v; });
      for (const n of amounts) assert.ok(!numbers.has(n), `${tool}: 프롬프트에 ${n}`);
    }
  });
}

for (const sc of SCENARIOS.filter(s => !["T13", "T6"].includes(s.tools[0]))) {   // 계산 질문 17개(간단한 조회 제외)
  test(`homeScreen · ${sc.id}: 본문 유지, 버튼 자동 부착 및 깨진 본문 폴백`, () => {
    const tool = TOOLS.find(t => t.id === sc.tools[0]).name, args = sc.expect.calls[0].args ?? {};
    const r = { tool, args }, result = calculationFor(sc.personas[0], r).result;
    const run = text => homeScreen(text, r, sc.utterances[0], answers, result);
    const generated = answers[sc.id].replace(/surface\("\w+"\)/, 'surface("generated")');
    const required = TOOLS.find(t => t.id === sc.expect.button.tool).name;
    const pick = sc.id === 'bonus' ? 'allocation.year_gain_won' : sc.expect.numbers[0].path.replace(/^T\d+\.?/, '');
    for (const wrong of [true, false]) {
      const input = `<a2ui>\nsurface("generated")\nhead = Stat(label="결론", value=${tool}("${pick}"))\nmore = FollowUps(["다음은?"])\n${wrong ? 'lbl = Text("틀린 라벨")\nwrong = Button(lbl, "primary", Event("open_screen", {screen_id:"tx_history"}))\n' : ''}root = Column([head, ${wrong ? 'wrong, ' : ''}more])\n</a2ui>`;
      const screen = run(input), parts = components(screen.text), buttons = parts.filter(p=>p.component === 'Button');
      assert.equal(screen.fallbackUsed, false);
      assert.doesNotMatch(screen.text, /틀린 라벨/);
      assert.deepEqual(buttons.map(b=>b.action.event.name), components(generated).filter(p=>p.component === 'Button').map(b=>b.action.event.name));
      assert.deepEqual(parts.find(p=>p.id==='root').children.slice(-buttons.length-1), [...buttons.map(b=>b.id),'more']);
      if (sc.id === 'bonus' || sc.id === 'move') assert.match(screen.text, new RegExp('\\?' + tool + '\\('));
    }
    for (const bad of ['<a2ui>\nsurface("empty")\nlbl = Text("버튼만")\ngo = Button(lbl,"primary",Event("open_screen",{}))\nroot = Column([go])\n</a2ui>', '<a2ui>\nsurface("empty")\nroot = Column([])\n</a2ui>', generated.replace(/^root = .*$/m, 'root = Column([broken')]) {
      const screen = run(bad);
      assert.equal(screen.fallbackUsed, true);
      assert.ok(screen.text.includes(`surface("${sc.id}")`));
      assert.ok(components(screen.text).some(p => p.action?.event?.name === required));
      if (args.category) assert.equal(screen.route.bankArgs.category, args.category);
    }
  });
}

test('생성·폴백에서 은행 조절값, 눈금 범위, 비조절 인자와 버튼 미리 보기가 일치한다', () => {
  const { order_id } = route('통신요금 이체일을 옮기면?', { ...move, order: '통신요금' }, 'lee').bankArgs;
  for (const [id, tool, args, bankArgs] of [
    ['split', 'split_salary', { save_won: 1_354_321 }, {}],
    ['goal', 'plan_goal', { goal_won: 150_321_000, months: 143, withdraw_won: 432_100 }, {}],
    ['goal', 'plan_goal', { goal_won: 1_234_567, months: 7, withdraw_won: 20_000_000 }, {}],
    ['moveday', move.tool, { daily_spend_won: 154_321, day: 27 }, { order_id }],
    ['bonus', 'split_bonus', { bonus_won: 650_000 }, {}],
  ]) {
    const r = { tool, args, bankArgs }, { ok, result } = calculationFor('lee', r);
    assert.ok(ok, tool);
    for (const raw of [answers[id].replace(/surface\("\w+"\)/, 'surface("generated")'), '']) {
      const screen = homeScreen(raw, r, '질문', answers, result), parts = components(screen.text);
      const values = Object.fromEntries([...screen.text.matchAll(/^\$\/(\w+) = (\d+)$/gm)].map(([, k, v]) => [k, +v]));
      const expected = result.allocation ?? result;
      for (const p of parts.filter(p => ['AmountSlider', 'Slider'].includes(p.component))) {
        const k = p.value['@path'].slice(1), v = values[k];
        assert.equal(v, expected[k], k);
        if (p.component === 'Slider') {
          assert.ok(p.min <= v && v <= p.max && p.steps > 0, k);
          assert.ok(Number.isInteger((v - p.min) / ((p.max - p.min) / p.steps)), k);
          if (k === 'save_won') assert.ok(p.max >= result.max_save_won);
        }
      }
      assert.deepEqual(screen.route.bankArgs, { ...Object.fromEntries(Object.entries(args).filter(([k]) => !(k in values))), ...bankArgs });
      if (id === 'bonus') assert.doesNotMatch(screen.text, /성과급\s*300\s*만\s*원/);
      const event = parts.find(p => p.component === 'Button').action.event;
      const resolve = v => v['@path'] ? values[v['@path'].slice(1)] : pick(homeBank.lee.call(tool, { ...values, ...screen.route.bankArgs }).result, v.args.pick);
      const previewArgs = Object.fromEntries(Object.entries(event.context).map(([k, v]) => [k, resolve(v)]));
      if (id === 'moveday') assert.deepEqual(previewArgs, { order_id, monthly_won: result.amount_won, day: 27 });
      if (id === 'bonus') assert.equal(previewArgs.amount_won, result.allocation.prepay_won);
      if (id === 'goal') assert.equal(previewArgs.monthly_won, result.monthly_needed_won);
      if (id === 'split') assert.equal(previewArgs.monthly_won, result.save_won);
      assert.ok(homeBank.lee.call(event.name, previewArgs).ok, id);
    }
  }
});

test('이전 우회 도구 넷도 모델을 한 번 호출하고 모델이 고른 화면 순서를 쓴다', async () => {
  for (const [id, tool, args, group, button] of [
    ['split', 'split_salary', {}, 'Split', 'go'], ['goal', 'plan_goal', { months: 24, goal_won: 60_000_000 }, 'Knobs', 'save'],
    ['bonus', 'split_bonus', { bonus_won: 700_000 }, 'Split', 'pay'], ['moveday', move.tool, {}, 'Knobs', 'go'],
  ]) {
    const r = { tool, args }, question = '조건을 바꿔 보면?', result = calculationFor('kim', r).result;
    let calls = 0;
    const live = async (_model, system, ask, emit) => {
      calls++;
      assert.equal(system, imPrompt(r));
      assert.equal(ask, imAsk(question, r, situationOf(tool, result)));
      const head = answers[id].split('\n').find(line => line.startsWith('head = '));
      emit(`<a2ui>\nsurface("generated")\n${head}\nctl = ${group}("${tool}")\nroot = Column([ctl, head])\n</a2ui>`);
      return {};
    };
    const screen = await calculate(r, question, 'kim', 'test', live, answers, () => {});
    assert.equal(calls, 1, tool);
    assert.match(screen.text, /surface\("generated"\)/);
    assert.equal(components(screen.text).find(p => p.id === 'root').children.at(-1), 'app_btn_' + button);
  }
});

test('성과급 원문 캐시는 같은 상황이면 다시 쓰고, 연금저축 문구가 더해진 박과 상황이 다른 이는 새로 생성한다', async () => {
  const cache = new Map(), raw = '<a2ui>\nsurface("new")\nhead = Stat(label="배분", value=split_bonus("allocation.year_gain_won"))\nctl = Split("split_bonus")\nroot = Column([head, ctl])\n</a2ui>';
  let calls = 0;
  const ask = (who, bonus_won, output = raw) => calculate({tool:'split_bonus', args:{bonus_won}}, '성과급 배분', who, 'haiku', async (_, __, ___, emit) => { calls++; emit(output); return {}; }, answers, () => {}, cache);
  assert.ok((await ask('kim', 600_000, '쓰레기')).fallbackUsed);
  assert.equal(cache.size, 0);
  const kim = await ask('kim', 600_000), park = await ask('park', 900_000);
  assert.equal(calls, 3); assert.ok(!park.reused);   // 박은 '연금저축은 계산에서 뺌'이 더해져 상황이 다르다
  assert.equal((await ask('kim', 700_000)).reused, true); assert.equal(calls, 3);
  assert.equal([...cache.values()][0], raw);
  assert.deepEqual(JSON.parse([...cache.keys()][0]), ['haiku','split_bonus', situationOf('split_bonus', calculationFor('kim', kim.route).result)]);
  for (const [who, screen, amount] of [['kim',kim,600_000],['park',park,900_000]]) {
    const r = calculationFor(who, screen.route).result, btn = components(screen.text).find(p=>p.component==='Button');
    assert.equal(screen.route.bankArgs.bonus_won, amount);
    assert.ok(screen.text.includes(`$/prepay_won = ${amount}`));
    const args = Object.fromEntries(Object.entries(btn.action.event.context).map(([k,v]) => [k,pick(r,v.args.pick)]));
    assert.equal(args.account_id, PERSONAS[who].data.accounts.find(a=>a.kind==='loan').account_id);
    assert.equal(args.amount_won, amount);
    assert.equal(homeBank[who].call('preview_prepay',args).result.status,'needs_approval');
  }
  assert.ok(!(await ask('lee', 900_000)).reused); assert.equal(calls, 4);
});

test('카페 지출에는 항목 공통 자동이체 버튼을 현재 카테고리로 연결한다', () => {
  const route = {tool:'cut_habit',args:{category:'카페'}}, raw = '<a2ui>\nsurface("cafe")\nroot = Stat(label="절약", value=cut_habit("saved_monthly_won", "카페"))\n</a2ui>';
  const screen = homeScreen(raw,route,'',answers,calculationFor('kim',route).result);
  assert.equal(screen.fallbackUsed,false);
  const button = components(screen.text).find(p=>p.component==='Button');
  assert.equal(button.action.event.name,'preview_auto_transfer');
  assert.equal(button.action.event.context.monthly_won.args.category,'카페');
  assert.doesNotMatch(screen.text,/배달|구독/);
  const fallback = homeScreen('',route,'',answers,calculationFor('kim',route).result);
  assert.equal(fallback.fallbackUsed,true);
  assert.doesNotMatch(fallback.text,/배달|구독/);
});

test('계산을 simple로 표시해도 계산 도구 이름이면 calc로 보낸다', () => {
  const said = { kind: 'simple', target: 'simulate_debit_day', topic: '자동이체 날짜 변경 영향', args: {}, order: '월세' };
  const r = route('월세 나가는 날을 월급 뒤로 옮기면?', said);
  assert.equal(r.kind, 'calc');
  assert.equal(r.tool, 'simulate_debit_day');
  assert.ok(r.bankArgs.order_id);
  assert.equal(route('이번 달 카드값 얼마 나와?', { kind: 'simple', target: 'get_overview', topic: 'card' }).kind, 'simple');
});

test('계산 지시문에는 버튼 없는 틀 예시 셋과 구조 힌트가 들어간다', () => {
  for (const tool of ['project_balance', 'compare_rent_vs_jeonse', 'check_pref_conditions']) {
    const system = imPrompt({ tool }), shots = (system.match(/<a2ui>[\s\S]*?<\/a2ui>/g) ?? []).filter(s => /surface\("ex\d"\)/.test(s));
    assert.equal(shots.length, 3, tool);
    assert.doesNotMatch(system.slice(0, system.indexOf('## 이번 질문')), /Button|some_action|runLabel|goLabel/); // 아래 '이번 질문'의 버튼 금지 안내만 남는다
    const firsts = shots.map(s => /^(\w+) = (\w+)\(/m.exec(s.replace(/^.*surface.*$/m, ''))[2]);
    assert.deepEqual(firsts, ['Progress', 'Callout', 'Compare']);
    for (const s of shots) { // 예시의 root 자식은 모두 선언된 이름이다
      const names = new Set([...s.matchAll(/^(\w+) = /gm)].map(m => m[1]));
      for (const k of /^root = Column\(\[([^\]]*)\]/m.exec(s)[1].split(', ')) assert.ok(names.has(k), `${tool}: ${k}`);
    }
  }
  assert.match(imPrompt({ tool: 'project_balance' }), /short_on/);
  assert.match(imPrompt({ tool: 'compare_rent_vs_jeonse' }), /monthly_comparison_won\.supported/);
  assert.match(imPrompt({ tool: 'simulate_debit_day' }), /mark="min"/);
  assert.doesNotMatch(imPrompt({ tool: 'compare_interest' }), /LineChart로 그린다/); // 대출별 잔액은 시간에 따른 값이 아니다
  assert.match(imPrompt({ tool: 'plan_goal' }), /LineChart로 그린다/);
});

test('여러 줄 식, 따옴표 자식 이름, 빠진 surface를 고쳐 화면을 채택한다', () => {
  const r = { tool: 'plan_goal', args: {} }, result = calculationFor('park', r).result;
  const multi = '<a2ui>\nctl = Knobs("plan_goal")\n\nhead = Callout(\n  "매달 필요한 돈이 여력을 넘어요",\n  formatString("${plan_goal(pick:\'capacity_message\', goal_won:${/goal_won}, months:${/months})}"),\n  "warn"\n)\nneed = Stat(\n  "매달 필요한 돈",\n  plan_goal("monthly_needed_won", $/goal_won, $/months),\n  unit="원"\n)\nmore = FollowUps([\n  "기한을 늘리면?",\n  "여력대로 넣으면?"\n])\nroot = Column([head, ctl, need, more])\n</a2ui>';
  const a = homeScreen(multi, r, '', answers, result);
  assert.equal(a.fallbackUsed, false);
  const [first, control] = components(a.text).find(p => p.id === 'root').children;
  assert.equal(first, 'head');
  assert.ok(control.startsWith('k_'));
  assert.ok(components(a.text).some(p => p.id === 'need' && p.component === 'Stat'));
  const s = { tool: 'split_salary', args: {} };
  const quoted = '<a2ui>\nsurface("q")\nstat = Stat("남는 돈", split_salary("left_won", $/save_won), unit="원")\nctl = Split("split_salary")\nfu = FollowUps(["저축을 줄이면?"])\nroot = Column(["stat", "ctl", "fu"])\n</a2ui>';
  const b = homeScreen(quoted, s, '', answers, calculationFor('park', s).result);
  assert.equal(b.fallbackUsed, false);
  assert.deepEqual(components(b.text).find(p => p.id === 'root').children.slice(0, 2), ['stat', 'k_mix']);
});

test('정답 화면 25개는 수리기가 빼거나 바꾸지 않는다', async () => {
  const { repair } = await import('./repair.js');
  const F = JSON.parse(readFileSync(new URL('../../../설계/catalog/fields.json', import.meta.url), 'utf8'));
  assert.equal(Object.keys(answers).length, 25);
  for (const [id, text] of Object.entries(answers)) {
    const { text: fixed, diag } = repair(text, F);
    assert.deepEqual([diag.dropped, diag.unquoted, diag.surfaced, diag.renamed], [[], 0, 0, 0], id); // 정답 라벨은 별칭이라 바꾸지 않는다
    // 조절 부품은 설계대로 은행 조절(k_)로 바뀌거나 더해진다. 그 밖의 부품은 그대로여야 한다
    const shape = t => components(t).filter(p => !['Slider', 'AmountSlider', 'Choice'].includes(p.component)).map(p => [p.id, p.component]).sort();
    assert.deepEqual(shape(fixed), shape(text), id);
  }
});

test('상황 요약: 박의 이번 달 속도 경고와 우대조건 모두 충족은 숫자 없이 알린다', () => {
  const sit = (who, tool) => situationOf(tool, calculationFor(who, { tool, args: {} }).result);
  assert.deepEqual(sit('park', 'project_balance'), ['월급 전에 잔액 부족', '평소 속도면 월급까지 잔액 여유', '지금 꺼낼 수 없는 연금저축은 계산에서 뺌']); // 기본은 이번 달 속도, 평소 속도는 결론이 다를 때만
  assert.ok(!sit('kim', 'project_balance').includes('월급 전에 잔액 부족'));
  const keep = imPrompt({ tool: 'project_balance' });
  assert.match(keep, /'월급 전에 잔액 부족'이 있으면/);
  assert.match(keep, /usual_daily_won/);
  assert.deepEqual(sit('park', 'check_pref_conditions'), ['확인된 우대조건 모두 충족']);
});

test('단위 묶음(…_won)의 일부만 고른 Compare는 그 고객 결과에 있는 나머지 칸을 더한다', () => {
  const r = { tool: 'compare_rent_vs_jeonse', args: {} };
  const raw = '<a2ui>\nsurface("m")\ncards = Compare(labels=["지금 월세", "전세로 옮기면"], values=compare_rent_vs_jeonse(["monthly_comparison_won.rent", "monthly_comparison_won.jeonse"], $/deposit_won, $/own_won), unit="원", notes=["월세", "이자 지원 후"])\nroot = Column([cards])\n</a2ui>';
  const cards = who => components(homeScreen(raw, r, '', answers, calculationFor(who, r).result).text).find(p => p.id === 'cards');
  const kim = cards('kim');
  assert.deepEqual(kim.values.args.pick, ['monthly_comparison_won.rent', 'monthly_comparison_won.jeonse', 'monthly_comparison_won.supported']);
  assert.deepEqual(kim.labels, ['지금 월세', '전세로 옮기면', '대구시 지원 시 (가정)']);
  assert.equal(kim.notes?.['@call'], 'compare_rent_vs_jeonse');
  assert.equal(kim.notes?.args?.pick, 'monthly_comparison_notes');
  assert.equal(calculationFor('lee', r).result.policy_available, false);
  assert.equal(cards('lee').values.args.pick.length, 2); // 지원 대상이 아니면 그대로
});

test('최저 잔액 칸이 있는 계산의 LineChart에 mark가 없으면 min을 넣는다', () => {
  const r = { tool: 'project_balance', args: {} }, result = calculationFor('park', r).result;
  const raw = '<a2ui>\nsurface("p")\ntrend = LineChart(labels=project_balance("points[].on"), values=project_balance("points[].balance_won"), labelUnit="날짜")\nroot = Column([trend])\n</a2ui>';
  assert.equal(components(homeScreen(raw, r, '', answers, result).text).find(p => p.id === 'trend').mark, 'min');
  const last = raw.replace('labelUnit="날짜"', 'labelUnit="날짜", mark="last"'); // 모델이 고른 mark는 그대로 둔다
  assert.equal(components(homeScreen(last, r, '', answers, result).text).find(p => p.id === 'trend').mark, 'last');
});

test('같은 칸의 라벨이 여럿이면 짧은 항목명을 대표 이름으로 쓴다', () => {
  const r = { tool: 'compare_break_vs_keep', args: {} }, result = calculationFor('kim', r).result;
  const raw = '<a2ui>\nsurface("b")\nmix = Share(labels=["남는 돈", "잃는 이자", "수수료"], values=compare_break_vs_keep(["net_won", "lost_interest_won", "fee_won"]), shape="band")\nroot = Column([mix])\n</a2ui>';
  assert.deepEqual(components(homeScreen(raw, r, '', answers, result).text).find(p => p.id === 'mix').labels, ['깨서 갚으면 남는 돈', '잃는 적금 이자', '중도상환수수료']);
  const known = raw.replace('"남는 돈"', '"오늘 적금을 깨서 대출을 갚으면 남는 돈"'); // 정답 화면의 다른 라벨은 그대로 둔다
  assert.equal(components(homeScreen(known, r, '', answers, result).text).find(p => p.id === 'mix').labels[0], '오늘 적금을 깨서 대출을 갚으면 남는 돈');
});

test('확인 화면은 계좌 번호 대신 그 고객의 계좌 이름을 보인다', async () => {
  const { sheetParam } = await server.ssrLoadModule('/src/im.jsx');
  const { accounts } = PERSONAS.kim.data, loan = accounts.find(a => a.kind === 'loan');
  assert.deepEqual(sheetParam('account_id', loan.account_id, accounts), { label: '계좌', value: loan.product_name });
  assert.doesNotMatch(String(sheetParam('account_id', loan.account_id, accounts).value), /acc_/);
  assert.deepEqual(sheetParam('keyword', '넷플릭스', accounts), { label: '검색어', value: '넷플릭스' });
  const r = lookupHome({ kind: 'simple', target: 'get_overview', topic: 'loan' }, homeBank.kim, { won: String, day: String });
  const sheet = homeBank.kim.call(r.action.name, r.action.args).result;
  assert.ok(Object.entries(sheet.params).some(([k, v]) => sheetParam(k, v, accounts).value === loan.product_name));
});

test('적금 만기 조회는 연도를 포함해 답하고, 슬라이더 계산의 Callout은 은행 status_card에 연결된다', () => {
  const mat = lookupHome({ kind: 'simple', target: 'get_overview', topic: 'maturity' }, homeBank.kim, { won: String, day: s => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` });
  assert.match(mat.message, /2027년 11월 26일/);

  const goalRaw = '<a2ui>\nsurface("g")\nalert = Callout(title="저축 여력을 넘어요", text="고정 문장", status="warn")\nctl = Knobs("plan_goal")\nroot = Column([alert, ctl])\n</a2ui>';
  const goalScreen = homeScreen(goalRaw, { tool: 'plan_goal', args: { goal_won: 50_000_000, months: 36 } }, '', answers, calculationFor('kim', { tool: 'plan_goal', args: { goal_won: 50_000_000, months: 36 } }).result);
  assert.equal(goalScreen.fallbackUsed, false);
  const callout = components(goalScreen.text).find(p => p.id === 'alert');
  assert.equal(callout.title?.args?.pick, 'status_card.title');
  assert.equal(callout.text?.args?.pick, 'status_card.text');
  assert.equal(callout.status?.args?.pick, 'status_card.status');

  const moveRaw = '<a2ui>\nsurface("m")\npolicy = Callout(title="이자 지원", text="대구시 이자 지원을 적용한 금액이에요", status="info")\nctl = Split("compare_rent_vs_jeonse")\nroot = Column([policy, ctl])\n</a2ui>';
  const moveScreen = homeScreen(moveRaw, { tool: 'compare_rent_vs_jeonse', args: {} }, '', answers, calculationFor('kim', { tool: 'compare_rent_vs_jeonse', args: {} }).result);
  assert.equal(moveScreen.fallbackUsed, false);
  assert.doesNotMatch(moveScreen.text, /적용한 금액이에요/);
  const policyCallout = components(moveScreen.text).find(p => p.id === 'policy');
  assert.equal(policyCallout.text?.args?.pick, 'status_card.text');
});

test('범용 데이터 블록: 미리 만든 계산에 없는 조합도 질문 값으로 화면이 나오고 버튼이 붙는다', async () => {
  const route = { tool: 'explore_transactions', args: { category: '카페,배달', group_by: 'month', months: 6 } };
  // 모델이 빈 글을 내도 정답 틀에 질문 값을 묶어 보인다
  const fallback = await calculate(route, '지난 6개월 카페랑 배달 달별로 비교해 줘', 'park', 'haiku', async () => ({}), answers, () => {}, new Map());
  assert.equal(fallback.fallbackUsed, true);
  assert.ok(fallback.text.includes('"카페,배달"') && !/months=\d/.test(fallback.text.replace(/\$\/months = \d+/, '')), fallback.text);
  // 모델이 쓴 본문에는 앱이 거래내역 버튼을 붙인다
  const raw = '<a2ui>\nsurface("x")\nhead = Stat(label="합계", value=explore_transactions("total_won"), unit="원")\nchart = LineChart(labels=explore_transactions("rows[].label"), values=explore_transactions("rows[].amount_won"))\nroot = Column([head, chart])\n</a2ui>';
  const screen = await calculate(route, '지난 6개월 카페랑 배달 달별로 비교해 줘', 'park', 'haiku', async (_, __, ___, emit) => { emit(raw); return {}; }, answers, () => {}, new Map());
  assert.equal(screen.fallbackUsed, false);
  const btn = components(screen.text).find(p => p.component === 'Button');
  assert.equal(btn.action.event.name, 'open_screen');
  assert.equal(btn.action.event.context.screen_id, 'tx_history');
  const sit = situationOf('explore_transactions', calculationFor('park', screen.route).result);
  assert.ok(sit.includes('고른 항목만') && sit.includes('달별 묶음') && !sit.some(w => /\d/.test(w)), sit.join(' · '));
});

test('금리 변동 폭은 질문에 숫자가 있을 때만 쓴다', () => {
  const now = route('이번 금리변동이면 내 이자 어떻게 돼?', { kind: 'calc', tool: 'simulate_rate_change', args: { rate_change_pct: 0.25 } }, 'park');
  assert.equal(now.kind, 'calc');
  assert.equal(now.args.rate_change_pct, undefined);
  const told = route('금리 1%p 오르면 내 이자 어떻게 돼?', { kind: 'calc', tool: 'simulate_rate_change', args: { rate_change_pct: 1 } }, 'park');
  assert.equal(told.args.rate_change_pct, 1);
});

/* ── Wave 2-2: 대화 맥락 · 모델 전송 마스킹 · 핵심 요약 · 버튼 조건 런타임 ── */
const { routeQuestion } = await server.ssrLoadModule('/src/home-chat.jsx');
const { BankSummary, bindChecks, Sheet, formatWon } = await server.ssrLoadModule('/src/im.jsx');
const { MessageProcessor } = await import('@a2ui/web_core');
const { StreamedAnswer } = await import('@a2ui/agent');
const contextOf = (r, persona, controls = {}) => ({ tool: r.tool, args: r.args, bankArgs: r.bankArgs, controls, result: calculationFor(persona, r).result });

test('맥락 유지: 목표 계산의 후속 질문은 이전 조건을 잇고 새 값만 덮어쓴다', async () => {
  const first = route('3년 안에 5,000만 원 모으려면?', { kind: 'calc', tool: 'plan_goal', args: { goal_won: 50_000_000, months: 36 } });
  const ctx = contextOf(first, 'kim', { goal_won: 50_000_000, months: 36 });
  const follow = (q, out) => resolveHomeRoute(q, JSON.stringify(out), 'kim', ctx);
  // 모델이 같은 계산으로 보낸 경우, 되물은 경우, 인자를 빠뜨린 경우 모두 같은 결과
  for (const out of [{ kind: 'calc', tool: 'plan_goal', args: { months: 60 } }, { kind: 'ask', reason: 'clarify' }, { kind: 'calc', tool: 'plan_goal', args: {} }]) {
    const r = follow('기간을 5년으로 늘리면?', out);
    assert.equal(r.kind, 'calc', JSON.stringify(out));
    assert.deepEqual(r.args, { goal_won: 50_000_000, months: 60 });
  }
  assert.deepEqual(follow('목표를 3,000만 원으로 줄이면?', { kind: 'ask', reason: 'clarify' }).args, { goal_won: 30_000_000, months: 36 });
  // 새 질문의 근거 없는 값은 여전히 버리고, 앱이 보관한 직전 값만 잇는다
  assert.deepEqual(follow('기간을 5년으로 늘리면?', { kind: 'calc', tool: 'plan_goal', args: { months: 60, rate_pct: 15 } }).args, { goal_won: 50_000_000, months: 60 });
  // 조건 값이 없는 되묻기와 맥락 없는 되묻기는 그대로 되묻는다
  assert.equal(follow('그럼 어떻게 해?', { kind: 'ask', reason: 'clarify' }).clarify, true);
  assert.equal(route('기간을 5년으로 늘리면?', { kind: 'ask', reason: 'clarify' }).clarify, true);
  // 같은 단위 칸이 둘이면 낱말로 좁힌다(보증금 → deposit_won)
  const move0 = route('전세로 옮기면?', { kind: 'calc', tool: 'compare_rent_vs_jeonse', args: {} });
  const moveCtx = contextOf(move0, 'kim', { deposit_won: 60_000_000, own_won: 12_000_000 });
  assert.equal(resolveHomeRoute('보증금 1억이면?', '{"kind":"ask","reason":"clarify"}', 'kim', moveCtx).args.deposit_won, 100_000_000);
  // 분류기 맥락에는 도구와 고객이 말한 조건만 간다. 은행이 채운 조절값·결과 숫자는 가지 않는다
  const asked = [];
  await routeQuestion('기간을 5년으로 늘리면?', '기간을 5년으로 늘리면?', 'kim', 'test', async (_m, _s, q, emit) => { asked.push(q); emit('{"kind":"calc","tool":"plan_goal","args":{"months":60}}'); return {}; },
    { ...ctx, controls: { goal_won: 50_000_000, months: 36, daily_spend_won: 52_000 } });
  assert.match(asked[0], /직전 계산: plan_goal · 고객이 말한 조건: goal_won=50000000, months=36/);
  for (const n of [ctx.result.capacity_won, ctx.result.start_won, ctx.result.monthly_needed_won, 52000]) assert.ok(!asked[0].includes(String(n)), String(n));
});

test('대표 시연 연계: 박의 잔액 전망 → 월세일 이동은 보던 하루 지출을 넘겨 -134,723원 → 515,277원', async () => {
  const pb = route('이번 달 얼마까지 써도 돼?', { kind: 'calc', tool: 'project_balance', args: {} }, 'park');
  const ctx = contextOf(pb, 'park');
  assert.equal(ctx.result.daily_spend_won, 52_000);
  const q = '월세 나가는 날을 월급 뒤로 옮기면?', said = { kind: 'calc', tool: 'simulate_debit_day', args: {}, order: '월세' };
  const live = async (_m, _s, _q, emit) => { emit(JSON.stringify(said)); return {}; };
  const r = await routeQuestion(q, q, 'park', 'test', live, ctx);
  assert.equal(r.args.daily_spend_won, 52_000);
  const { result } = calculationFor('park', r);
  assert.deepEqual([result.daily_spend_won, result.min_before_won, result.min_after_won], [52_000, -134_723, 515_277]);
  // 슬라이더로 바꾼 값이 있으면 그 값을, 질문에 하루 생활비가 있으면 질문 값을 쓴다
  assert.equal(resolveHomeRoute(q, JSON.stringify(said), 'park', { ...ctx, controls: { daily_spend_won: 40_000 } }).args.daily_spend_won, 40_000);
  assert.equal(resolveHomeRoute('하루 3만원 쓰면 ' + q, JSON.stringify({ ...said, args: { daily_spend_won: 30_000 } }), 'park', ctx).args.daily_spend_won, 30_000);
  // 맥락이 없거나 다른 계산이면 은행 기본값(최근 3개월 평균)을 쓴다
  assert.equal(route(q, said, 'park').args.daily_spend_won, undefined);
  // 같은 이체일 계산의 후속 질문은 앱이 고른 자동이체를 잇는다
  const moveCtx = contextOf(r, 'park', { day: 26, daily_spend_won: 52_000 });
  const next = resolveHomeRoute('27일로 하면?', '{"kind":"ask","reason":"clarify"}', 'park', moveCtx);
  assert.deepEqual([next.kind, next.args.day, next.args.daily_spend_won, next.bankArgs.order_id], ['calc', 27, 52_000, r.bankArgs.order_id]);
});

test('모델 전송 전 계좌·주민·전화·카드 번호를 가린다(분류기·화면 생성기)', async () => {
  const sent = [];
  const live = async (_m, _s, q, emit) => { sent.push(q); emit(sent.length === 1 ? '{"kind":"calc","tool":"plan_goal","args":{"goal_won":50000000,"months":36}}' : ''); return {}; };
  const q = '110-123-456789 계좌, 주민번호 900101-1234567, 010-1234-5678, 카드 1234-5678-9012-3456인데 3년 안에 5,000만 원 모으려면?';
  const r = await routeQuestion(q, q, 'kim', 'test', live, null);
  assert.deepEqual(r.args, { goal_won: 50_000_000, months: 36 }); // 검증은 원문으로 한다
  await calculate(r, q, 'kim', 'test', live, answers, () => {}, new Map());
  assert.equal(sent.length, 2);
  for (const text of sent) {
    assert.doesNotMatch(text, /110-123-456789|900101-1234567|010-1234-5678|1234-5678-9012-3456/);
    for (const mask of ['[계좌번호]', '[주민번호]', '[전화번호]', '[카드번호]']) assert.ok(text.includes(mask), mask);
    assert.match(text, /3년 안에 5,000만 원/);
  }
});

test('핵심 요약은 은행 결론·위험·가정과 핵심 숫자를 보이고 조절값에 따라 같이 바뀐다', () => {
  const html = (who, tool, args = {}, bankArgs = {}) => renderToStaticMarkup(createElement(BankSummary, { tool, args, result: calculationFor(who, { tool, args, bankArgs }).result }));
  const park = calculationFor('park', { tool: 'project_balance', args: {} }).result, parkHtml = html('park', 'project_balance');
  assert.match(parkHtml, /class="home-summary warn"/);
  assert.match(parkHtml, /월급 전에 잔액이 부족해요/); // 상황 단어가 아니라 고객이 읽는 말로 보인다
  assert.doesNotMatch(parkHtml, /잔액 부족</);
  assert.match(parkHtml, /12월 23일에 잔액이 0원 아래/);
  assert.ok(parkHtml.includes(formatWon(park.spendable_won)) && parkHtml.includes(formatWon(park.safe_daily_won)));
  assert.match(html('kim', 'compare_rent_vs_jeonse'), /대구시 이자 지원 · 지원 여부 미확인.*가정 계산/);
  const { order_id } = route('월세 나가는 날을 월급 뒤로 옮기면?', { kind: 'calc', tool: 'simulate_debit_day', args: {}, order: '월세' }, 'park').bankArgs;
  const moved = html('park', 'simulate_debit_day', { daily_spend_won: 52_000 }, { order_id });
  assert.ok(moved.includes(formatWon(-134_723)) && moved.includes(formatWon(515_277)), moved);
  // 조절값이 바뀌면 같은 은행 함수로 다시 계산한 결론이 보인다(달성 → 여력 초과)
  assert.match(html('kim', 'plan_goal', { goal_won: 10_000_000, months: 36 }), /class="home-summary good".*이미 목표 금액을 달성했어요/);
  assert.match(html('kim', 'plan_goal', { goal_won: 50_000_000, months: 36 }), /class="home-summary warn".*저축 여력을 넘어요/);
});

test('목표 자동이체 버튼의 ?plan_goal("can_auto_transfer", …, _, _, _) 조건을 A2UI 런타임이 평가한다', () => {
  const button = (goal_won, months) => {
    const r = { tool: 'plan_goal', args: { goal_won, months } }, screen = homeScreen(answers.goal, r, '', answers, calculationFor('kim', r).result);
    assert.equal(screen.fallbackUsed, false);
    const renderer = new MessageProcessor([imCatalog], undefined, { unifiedOutbound: true, outboundListener: () => {} });
    const answer = new StreamedAnswer(new A2uiRequestProcessor([imCatalog]), { renderer });
    answer.feed(screen.text); answer.close();
    const surface = answer.parts.find(p => p.type === 'surface').surface;
    return { surface, binder: bindChecks(surface, ['app_btn_save'], () => {})[0] };
  };
  const message = '목표를 이미 달성했거나 월 저축 여력을 넘어 자동이체를 바로 걸 수 없어요';
  for (const [goal_won, months, valid, flags] of [[10_000_000, 36, false, [true, false]], [50_000_000, 36, false, [false, false]], [14_000_000, 60, true, [false, true]]]) {
    const r = homeBank.kim.call('plan_goal', { goal_won, months }).result;
    assert.deepEqual([r.achieved, r.can_auto_transfer], flags, `${goal_won}/${months}`);
    const { binder } = button(goal_won, months);
    assert.equal(binder.snapshot.isValid, valid, `${goal_won}/${months}`); // false면 A2UI 버튼이 disabled로 그려지고 눌러도 은행을 부르지 않는다
    assert.deepEqual(binder.snapshot.validationErrors, valid ? [] : [message]);
    if (valid) assert.ok(r.monthly_needed_won >= 10_000 && r.monthly_needed_won <= r.transfer_room_won);
  }
  // 슬라이더로 조건을 바꾸면 같은 버튼의 조건도 다시 평가된다(달성 → 가능)
  const { surface, binder } = button(10_000_000, 36);
  surface.dataModel.set('/goal_won', 14_000_000); surface.dataModel.set('/months', 60);
  assert.equal(binder.snapshot.isValid, true);
});

test('전세 비교의 가심사 확인 창은 T10과 같은 한도·금리와 유효기간을 보인다', () => {
  for (const deposit_won of [undefined, 100_000_000, 30_000_000]) {
    const r = { tool: 'compare_rent_vs_jeonse', args: deposit_won ? { deposit_won } : {} }, result = calculationFor('kim', r).result;
    const screen = homeScreen(answers.move, r, '', answers, result);
    const event = components(screen.text).find(p => p.component === 'Button' && p.action?.event?.name === 'get_prequal').action.event;
    const values = Object.fromEntries([...screen.text.matchAll(/^\$\/(\w+) = (\d+)$/gm)].map(([, k, v]) => [k, +v]));
    const args = Object.fromEntries(Object.entries(event.context).map(([k, v]) => [k, v['@path'] ? values[v['@path'].slice(1)] : pick(homeBank.kim.call(r.tool, { ...values, ...screen.route.bankArgs }).result, v.args.pick)]));
    const sheet = { name: 'get_prequal', ...homeBank.kim.call('get_prequal', args) };
    assert.deepEqual([sheet.result.output.limit, sheet.result.output.rate], [result.loan_limit_won, result.loan_rate_pct]);
    const html = renderToStaticMarkup(createElement(Sheet, { sheet, accounts: PERSONAS.kim.data.accounts, onClose: () => {} }));
    assert.ok(html.includes(result.loan_limit_won.toLocaleString('ko-KR') + '원'), html);
    assert.ok(html.includes('연 ' + result.loan_rate_pct + '%'));
    assert.match(html, /유효 기간.*12월 27일/);
  }
});

test('금액 없는 자동이체도 목록 줄에 undefined 없이 보인다', () => {
  const overview = homeBank.kim.call('get_overview').result;
  const bank = { call: () => ({ result: { ...overview, standing_orders: [{ day: 5, payee: '카드 자동납부' }, { day: 10, payee: '월세', amount_won: 450_000 }] } }) };
  const { message } = lookupHome({ target: 'get_overview', topic: 'auto' }, bank, { won: n => n + '원', day: String });
  assert.match(message, /\n5일 카드 자동납부\n10일 월세 450000원$/);
  assert.doesNotMatch(message, /undefined|NaN/);
});

test('시연 점검(12-15): 전후 금리, 폰·성과급 되묻기, 목록·빈 칸 글자, 요약 제목', async () => {
  // '4%에서 5%로'는 +1%p다. 숫자 없이 '이번 금리 변동'이면 비워서 최근 발표를 쓴다
  const span = route('금리가 4%에서 5%로 오르면 내 예금이랑 대출 이자 어떻게 변해?', { kind: 'calc', tool: 'simulate_rate_change', args: { rate_change_pct: 1 } }, 'park');
  assert.equal(span.args.rate_change_pct, 1);
  assert.equal(route('금리가 3.5%에서 3.25%로 내리면?', { kind: 'calc', tool: 'simulate_rate_change', args: {} }, 'park').args.rate_change_pct, -0.25);
  // 분류기가 되물어도 폰·성과급 질문이면 무엇을 알려 줄지 말한다
  assert.match(route('폰 바꾸려는데 할부로 살까, 모아서 살까?', { kind: 'ask', reason: 'clarify' }, 'park').message, /휴대폰\(기기\) 가격/);
  assert.match(route('성과급 들어오면 어떻게 쓸까?', { kind: 'ask', reason: 'clarify' }, 'park').message, /성과급 금액/);
  assert.match(route('그거 어떻게 해?', { kind: 'ask', reason: 'clarify' }, 'park').message, /어떤 내역이나 계산/);
  // Stat의 보조 글에 목록이 묶이면 그리지 않고, 빈 날짜로 조사만 남은 Callout도 그리지 않는다
  const { plain } = await server.ssrLoadModule('/src/im-parts.jsx');
  assert.equal(plain('["월 부담","이자 + 포기한 예금 이자"]'), '');
  assert.equal(plain(['월 부담']), '');
  assert.equal(plain('하루 3만 원씩 쓰면 에 잔액이 0원 아래로 내려가요'), '');
  assert.equal(plain('12월 23일에 잔액이 0원 아래로 내려가요'), '12월 23일에 잔액이 0원 아래로 내려가요');
  assert.equal(plain('3만 원까지 쓸 수 있어요'), '3만 원까지 쓸 수 있어요');
  const { BankSummary } = await server.ssrLoadModule('/src/im.jsx');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const br = calculationFor('park', { tool: 'compare_break_vs_keep', args: {} }).result;
  const html = renderToStaticMarkup(createElement(BankSummary, { tool: 'compare_break_vs_keep', args: {}, result: br }));
  assert.match(html, /적금을 깨서 갚으면/);
  assert.doesNotMatch(html, /순금액/);
});

test('연금저축(12-17): 꺼낼 수 없어 뺀 돈은 요약 카드와 모델 화면에 알리고, 모델이 빠뜨리면 앱이 알림 상자를 붙인다', async () => {
  const { withLocked } = await server.ssrLoadModule('/src/im.jsx');
  const park = calculationFor('park', { tool: 'project_balance', args: {} }).result;
  assert.match(park.locked.note, /연금저축 30,000,000원은 55세 전에는/);
  assert.equal(calculationFor('kim', { tool: 'project_balance', args: {} }).result.locked, undefined);
  const raw = '<a2ui>\nsurface("s")\nhead = Stat(label="쓸 수 있는 돈", value=project_balance("spendable_won"))\nroot = Column([head, more])\n</a2ui>';
  const out = withLocked(raw, 'project_balance', park);
  assert.match(out, /root = Column\(\[head, lockedNote, more\]\)/);
  assert.match(out, /lockedNote = Callout\(title="연금저축은 빼고 계산했어요", text=formatString\("\$\{project_balance\(pick:'locked.note'\)\}"\), status="info"\)/);
  assert.equal(withLocked(out, 'project_balance', park), out);   // 이미 있으면 두 번 붙이지 않는다
  const screen = homeScreen(raw.replace('more]', 'head]'), { tool: 'project_balance', args: {} }, '월급날까지 버틸 수 있어?', {}, park);
  assert.ok(screen.text.includes('locked.note'));
  assert.match(imPrompt({ tool: 'project_balance' }), /locked\.note를 그대로 쓴다/);
});

test('범위 밖 질문은 앱이 정해 둔 안내 문장으로 답한다', () => {
  const r = resolveHomeRoute('라면 맛있게 끓이는 법', JSON.stringify({ kind: 'ask', reason: 'unsupported' }), 'park');
  assert.equal(r.kind, 'ask');
  assert.equal(r.message, OUT_OF_SCOPE);
  assert.match(r.message, /iM Mine/);
});

test('금융사별 잔액 합계: 말한 금융사만 받고, \'너\'는 iM뱅크로 본다', () => {
  const calc = (q, orgs) => resolveHomeRoute(q, JSON.stringify({ kind: 'calc', tool: 'sum_balances', args: { orgs } }), 'park');
  const both = calc('im뱅크랑 신한은행에 돈 총 얼마있지?', 'iM뱅크, 신한은행');
  assert.equal(both.tool, 'sum_balances');
  assert.equal(both.args.orgs, 'iM뱅크, 신한은행');
  assert.equal(calc('너한테 내 돈 얼마 있어?', 'iM뱅크').args.orgs, 'iM뱅크', '너 = iM뱅크');
  assert.equal(calc('여기 예금 다 합치면 얼마야?', 'iM뱅크').args.orgs, 'iM뱅크');
  assert.equal(calc('우리은행에 얼마 있어?', '우리은행, 국민은행').args.orgs, undefined, '질문에 없는 금융사를 지어내면 버리고 전체로 계산한다');
  assert.equal(calc('은행마다 얼마씩 있어?', 'iM뱅크').args.orgs, undefined, '너라고 부르지 않았으면 iM뱅크로 좁히지 않는다');
});
