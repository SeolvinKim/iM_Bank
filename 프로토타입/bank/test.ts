// 실행: node --test test.ts
// 시나리오 12개의 정답(expect)을 가짜 은행으로 돌려 보고, 문서·카탈로그·코드가 서로 맞는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSession, modelTools, type ToolResult } from './tools.ts';
import { KIM, RULES, SCENARIOS, TOOLS } from './load.ts';
import type { BalanceProjection, BreakCompare, Overview, PaymentSearch, PrefCheck, GoalPlan, RentVsJeonse, SalarySplit } from './types.ts';

type Obj = Record<string, unknown>;
const ok = (r: ToolResult): unknown => { assert.equal(r.ok, true, JSON.stringify(r)); return (r as { result: unknown }).result; };
function at(outs: Obj, path: string): unknown {     // 'T9.prepayment.account_id', 'T4[0].missed_rate'
  const m = path.match(/^([TW]\d+)(.*)$/);
  assert.ok(m, path);
  let v: unknown = outs[m[1]];
  for (const k of m[2].match(/[^.[\]]+/g) ?? []) v = (v as Obj | undefined)?.[k];
  return v;
}
const spec = (id: string) => { const t = TOOLS.find(x => x.id === id); assert.ok(t, id); return t; };
const props = (id: string) => (spec(id).inputSchema as { properties: Record<string, { minimum?: number; maximum?: number; type?: string }> }).properties;

test('카탈로그 도구 20개가 모두 구현돼 있다', () => {
  assert.deepEqual([...createSession().ids].sort(), TOOLS.map(t => t.id).sort());
});

test('AI에게는 질문 단위 도구 8개만 보이고, 내부 함수는 밖에서 못 부른다', () => {
  assert.equal(modelTools().length, 8);
  const s = createSession();
  for (const t of TOOLS.filter(x => x.call === 'internal')) assert.equal((s.call(t.id) as { error?: string }).error, 'not_callable');
});

test('입력이 범위를 넘거나 모르는 항목이면 되묻는다', () => {
  const s = createSession();
  const r1 = s.call('plan_goal', { goal_won: 5000, months: 36 });        // 5천만 원을 5천 원으로 잘못 넘긴 경우
  assert.equal(r1.ok, false);
  assert.match((r1 as { issues: string[] }).issues[0], /goal_won/);
  assert.equal(s.call('plan_goal', { goal_won: 50_000_000, months: 36, goal_manwon: 5000 }).ok, false);
  assert.equal(s.call('preview_terminate', { account_id: 'acc_9999' }).ok, false);
});

for (const sc of SCENARIOS) {
  test('시나리오 ' + sc.id + ': 정답대로 계산되고 슬라이더·버튼이 이어진다', () => {
    const s = createSession(), outs: Obj = {}, e = sc.expect;
    for (const c of e.calls) outs[c.tool] = ok(s.call(c.tool, c.args ?? {}));
    for (const n of e.numbers) assert.notEqual(at(outs, n.path), undefined, n.label + ' ' + n.path);

    if (e.slider) {
      const { tool, arg } = e.slider, p = props(tool)[arg];
      assert.ok(p, arg);
      const lo = p.minimum ?? 0, hi = p.maximum ?? lo + 100;
      const v = p.type === 'integer' ? Math.round(lo + (hi - lo) / 4) : lo + (hi - lo) / 4;
      const base = e.calls.find(c => c.tool === tool)?.args ?? {};
      const moved = ok(s.call(tool, { ...base, [arg]: v }));
      assert.notDeepEqual(moved, outs[tool], '슬라이더를 움직였는데 결과가 같다');
    }

    if (e.button) {
      const args: Obj = { ...e.button.with };
      for (const [k, path] of Object.entries(e.button.bind ?? {})) args[k] = at(outs, path);
      const r = ok(s.call(e.button.tool, args)) as Obj;
      const echo = (r.input ?? r.params ?? {}) as Obj;
      for (const k of Object.keys(e.button.bind ?? {})) assert.equal(echo[k], args[k], '버튼이 넘긴 ' + k + '가 화면 값과 다르다');
      if (r.status) assert.equal(r.status, 'needs_approval', String(r.reason));
    }
    for (const id of sc.rules) assert.ok(RULES.some(x => x.id === id), id);
  });
}

test('가상 고객의 이야기가 데이터와 맞다', () => {
  const s = createSession();
  const pay = ok(s.call('find_payments', { keyword: '넷플릭스' })) as PaymentSearch;
  assert.equal(pay.last_on, '2026-11-05');
  assert.equal(pay.last_amount_won, 17_000);

  const [pref] = ok(s.call('check_pref_conditions')) as PrefCheck[];
  const byId = Object.fromEntries(pref.items.map(i => [i.condition_id, i]));
  assert.equal(byId.pc_salary.status, 'met');
  assert.equal(byId.pc_card.status, 'unmet');
  assert.equal(byId.pc_card.months_met, 1);
  assert.equal(pref.missed_rate, 0.2);

  const safe = ok(s.call('project_balance')) as BalanceProjection;
  assert.ok(safe.min_balance_won > 0 && !safe.short_on, '평소대로 쓰면 버틴다');
  const tight = ok(s.call('project_balance', { daily_spend_won: 40_000 })) as BalanceProjection;
  assert.ok(tight.short_on, '하루 4만 원이면 모자라는 날이 생긴다');
  assert.equal(safe.spendable_won, safe.balance_won - safe.debits_total_won);
  assert.ok(safe.safe_daily_won > safe.daily_spend_won && safe.safe_daily_won < 40_000, '쓸 수 있는 하루 금액은 평소 지출보다 크고 4만 원보다 작다');

  const goal = ok(s.call('plan_goal', { goal_won: 50_000_000, months: 36 })) as GoalPlan;
  assert.ok(goal.final_balance_won >= 50_000_000);
  assert.equal(goal.monthly_needed_won % 10_000, 0);
  assert.equal(goal.within_capacity, false, '3년 5,000만 원은 저축 여력을 넘는다');
  const fit = goal.months_within_capacity ?? 0;
  assert.ok(fit > 36 && (ok(s.call('plan_goal', { goal_won: 50_000_000, months: fit })) as GoalPlan).within_capacity, '여력대로 모으는 기한은 36개월보다 길고, 그 기한이면 여력 안이다');

  const br = ok(s.call('compare_break_vs_keep')) as BreakCompare;
  assert.equal(br.net_won, br.saved_interest_won - br.lost_interest_won - br.fee_won);
  assert.ok(br.fee_won > 0);
  assert.ok(br.basis.length >= 3);

  const mv = ok(s.call('compare_rent_vs_jeonse')) as RentVsJeonse;
  assert.equal(mv.deposit_won, mv.max_deposit_won);
  assert.equal(mv.over_limit_won, 0, '닿을 수 있는 보증금은 대출 한도 안이다');
  assert.ok(mv.jeonse_monthly_won < mv.current_rent_won, '그 보증금이면 지금 월세보다 덜 든다');
  assert.equal(mv.policy?.policy_id, 'pol_dg_youth_rent');
  assert.ok((mv.policy?.jeonse_monthly_won ?? Infinity) < mv.jeonse_monthly_won, '이자 지원을 받으면 더 줄어든다');
  assert.ok((ok(s.call('compare_rent_vs_jeonse', { deposit_won: 150_000_000 })) as RentVsJeonse).over_limit_won > 0, '보증금을 크게 잡으면 한도를 넘는다');

  const sp = ok(s.call('split_salary')) as SalarySplit;
  assert.equal(sp.parts.reduce((x, y) => x + y.amount_won, 0), sp.income_won, '네 조각을 더하면 월급이다');
  assert.equal(sp.save_won, 500_000);

  const ov = ok(s.call('get_overview')) as Overview;
  assert.deepEqual(ov.card_bill, { card_id: 'card_0002', due_on: '2026-12-14', amount_won: 69_800 });
  assert.equal(ov.loans[0].next_on, '2026-12-05');
  assert.equal(ov.savings[0].maturity_on, '2027-11-26', '적금이 예금보다 앞에 온다');
  assert.equal(ov.standing_orders.length, 7);
  assert.deepEqual(ov.salary, { day: 25, last_on: '2026-11-25', last_amount_won: 2_100_000, next_on: '2026-12-25' });
});

test('G4: 투자성 상품을 바로 실행하는 버튼 도구가 없다', () => {
  assert.ok(!TOOLS.some(t => t.risk === 'invest' && t.effect === 'execute'));
});

test('통장 거래 잔액이 끊기지 않고, 마지막 잔액이 계좌 잔액과 같다', () => {
  for (const a of KIM.accounts.filter(x => x.kind === 'demand')) {
    const txs = KIM.transactions.filter(t => t.account_id === a.account_id);
    for (let i = 1; i < txs.length; i++) {
      const t = txs[i], prev = txs[i - 1].balance_after ?? 0;
      assert.equal(t.balance_after, prev + (t.direction === 'in' ? t.amount : -t.amount), t.tx_id);
      assert.ok((t.balance_after ?? 0) >= 0, t.tx_id + ' 잔액이 음수');
    }
    assert.equal(txs[txs.length - 1].balance_after, a.balance);
  }
});

test('스키마 문서(1~6장)와 types.ts의 타입 이름이 같고, 도구 출력 타입이 모두 있다', () => {
  const here = import.meta.dirname;
  const md = readFileSync(join(here, '../../설계/데이터스키마.md'), 'utf8').split('## 10.')[0];
  const ts = readFileSync(join(here, 'types.ts'), 'utf8');
  const mdNames = new Set([...md.matchAll(/^type (\w+)/gm)].map(m => m[1]));
  const tsNames = new Set([...ts.matchAll(/^export type (\w+)/gm)].map(m => m[1]));
  for (const n of mdNames) assert.ok(tsNames.has(n), '문서에만 있음: ' + n);
  for (const n of tsNames) if (n !== 'PersonaData' && n !== 'Reference') assert.ok(mdNames.has(n), 'types.ts에만 있음: ' + n);
  for (const t of TOOLS) assert.ok(tsNames.has(t.output.replace('[]', '')), t.id + ' 출력 ' + t.output);
});

