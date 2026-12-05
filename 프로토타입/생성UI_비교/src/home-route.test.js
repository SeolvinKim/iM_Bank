import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { A2uiRequestProcessor } from '@a2ui/agent';
import { PERSONAS, SCENARIOS, TOOLS } from '../../bank/load.ts';
import { situationOf } from '../../bank/situation.ts';
import { homeBank, homePrompt, lookupHome, resolveHomeRoute, urgentRoute } from './home-route.js';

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

for (const sc of SCENARIOS.slice(0, 16)) {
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

test('성과급 원문 캐시는 김→박에서 현재 금액과 계좌를 사용하고 이는 새로 생성한다', async () => {
  const cache = new Map(), raw = '<a2ui>\nsurface("new")\nhead = Stat(label="배분", value=split_bonus("allocation.year_gain_won"))\nctl = Split("split_bonus")\nroot = Column([head, ctl])\n</a2ui>';
  let calls = 0;
  const ask = (who, bonus_won, output = raw) => calculate({tool:'split_bonus', args:{bonus_won}}, '성과급 배분', who, 'haiku', async (_, __, ___, emit) => { calls++; emit(output); return {}; }, answers, () => {}, cache);
  assert.ok((await ask('kim', 600_000, '쓰레기')).fallbackUsed);
  assert.equal(cache.size, 0);
  const kim = await ask('kim', 600_000), park = await ask('park', 900_000);
  assert.equal(calls, 2); assert.equal(park.reused, true);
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
  assert.ok(!(await ask('lee', 900_000)).reused); assert.equal(calls, 3);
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
