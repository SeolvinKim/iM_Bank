// 실행: node --test test.ts
// 시나리오 22개의 정답(expect)을 시나리오마다 정한 가상 고객(personas)으로 돌려 보고, 문서·카탈로그·코드가 서로 맞는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSession, modelTools, type ToolResult } from './tools.ts';
import { situationOf } from './situation.ts';
import { KIM, PERSONAS, REF, RULES, SCENARIOS, TOOLS } from './load.ts';
import type { BalanceSum, TxExplore, RateChange, BalanceProjection, BonusPlan, BreakCompare, CardTarget, InstallmentVsSave, DebitDayMove, EmergencyFund, InterestFlow, MaturityPayoff, Overview, PaymentSearch, PrefCheck, PrepayTiming, Preview, Prequal, GoalPlan, RentShare, RentVsJeonse, SalarySplit } from './types.ts';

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

test('카탈로그 도구 32개가 모두 구현돼 있다', () => {
  assert.deepEqual([...createSession().ids].sort(), TOOLS.map(t => t.id).sort());
});

test('AI에게는 질문 단위 도구 21개만 보이고, 내부 함수는 밖에서 못 부른다', () => {
  assert.equal(modelTools().length, 21);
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

// 지금 카탈로그가 버튼에 넘기는 값으로는 실행할 수 없는 조합(저축 여력·통장 잔액 초과). 나머지는 승인 화면까지 간다
// goal은 화면에서 비활성화해도 은행에 직접 요청하면 막혀야 한다
const BLOCKED = new Set(['goal:kim', 'goal:park', 'subs:park', 'delivery:park', 'phone:kim', 'phone:park',
  'interest:kim', 'interest:park']);
for (const sc of SCENARIOS) for (const who of sc.personas) {
  test('시나리오 ' + sc.id + ' · ' + who + ': 정답대로 계산되고 슬라이더·버튼이 이어진다', () => {
    assert.ok(PERSONAS[who], '없는 고객 ' + who);
    const s = createSession(PERSONAS[who].data), outs: Obj = {}, e = sc.expect;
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
      const key = sc.id + ':' + who;
      if (r.status || BLOCKED.has(key)) assert.equal(r.status, BLOCKED.has(key) ? 'blocked' : 'needs_approval', key + ' ' + String(r.reason));
      if (r.status === 'blocked') assert.match(String(r.reason), /여력|잔액/);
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
  assert.equal(goal.curve.at(-1)!.paid_won + goal.interest_won, goal.final_balance_won, '넣은 돈 + 이자 = 만기 잔액');
  assert.equal(goal.within_capacity, false, '3년 5,000만 원은 저축 여력을 넘는다');
  const fit = goal.months_within_capacity ?? 0;
  assert.ok(fit > 36 && (ok(s.call('plan_goal', { goal_won: 50_000_000, months: fit })) as GoalPlan).within_capacity, '여력대로 모으는 기한은 36개월보다 길고, 그 기한이면 여력 안이다');
  assert.ok(goal.capacity_message.includes(fit + '개월'), '여력대로 걸리는 개월을 문장으로도 알린다');

  const ph = ok(s.call('compare_installment_vs_save')) as InstallmentVsSave;
  assert.ok(ph.capacity_won > ph.installment_monthly_won && ph.save_fast!.months < ph.save_months, '저축 여력이 할부금보다 크면 여력대로 모으는 쪽이 더 빠르다');
  assert.equal((ok(s.call('compare_installment_vs_save', { price_won: 20_000_000, months: 6 })) as InstallmentVsSave).save_fast, undefined, '할부금이 저축 여력보다 크면 더 빠른 길이 없다');

  const bn = ok(s.call('split_bonus', { bonus_won: 3_000_000, prepay_won: 1_200_000, emergency_won: 800_000 })) as BonusPlan;
  assert.equal(bn.allocation!.year_gain_won, bn.allocation!.year_prepay_net_won + bn.deposit.interest_won, '1년 동안 생기는 돈 = 아끼는 대출 이자 + 예금 이자');
  assert.ok(Math.abs(bn.allocation!.year_prepay_net_won - bn.yearly_per_million_won.prepay! * 1.2) <= 1, '120만 원 상환의 1년 이득은 100만 원당 값의 1.2배다');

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

test('고객 셋은 같은 질문에 다른 결론이 나오도록 데이터가 다르다', () => {
  const run = (who: string, name: string) => ok(createSession(PERSONAS[who].data).call(name, {}));
  assert.equal((run('park', 'check_maturity_payoff') as MaturityPayoff).enough, false, '박은 적금 만기 돈으로 대출을 다 못 갚는다');
  assert.equal((run('kim', 'check_maturity_payoff') as MaturityPayoff).enough, true);
  assert.equal((run('lee', 'check_emergency_fund') as EmergencyFund).short_won, 0, '이는 비상금 목표를 넘었다');
  assert.ok((run('park', 'check_emergency_fund') as EmergencyFund).months_liquid < 2);
  assert.equal((run('lee', 'simulate_debit_day') as DebitDayMove).gain_won, 0, '이는 월세가 이미 월급 뒤라 옮겨도 같다');
  assert.ok((run('park', 'simulate_debit_day') as DebitDayMove).gain_won > 0);
  const card = (who: string) => run(who, 'check_card_target') as CardTarget;
  assert.deepEqual([card('kim').counts, card('park').met_now, card('lee').counts], [true, true, false], '김은 이번 달에 채우면 되고, 박은 이미 채웠고, 이는 채워도 모자란다');
  assert.equal((run('lee', 'compare_rent_vs_jeonse') as RentVsJeonse).policy, undefined, '이는 대구시 정책 지역 밖이다');
  assert.equal((run('park', 'check_pref_conditions') as PrefCheck[])[0].conditions_unmet, 0);
});

test('G4: 투자성 상품을 바로 실행하는 버튼 도구가 없다', () => {
  assert.ok(!TOOLS.some(t => t.risk === 'invest' && t.effect === 'execute'));
});

test('고객마다 통장 거래 잔액이 끊기지 않고, 마지막 잔액이 계좌 잔액과 같다', () => {
  for (const { data } of Object.values(PERSONAS)) for (const a of data.accounts.filter(x => x.kind === 'demand')) {
    const txs = data.transactions.filter(t => t.account_id === a.account_id);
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

test('조절값에 따라 은행 status_card 방향이 바뀌고 대구시 지원은 미확인·가정을 명시한다', () => {
  const s = createSession();
  const goalOver = ok(s.call('plan_goal', { goal_won: 50_000_000, months: 36 })) as GoalPlan;
  const goalFit = ok(s.call('plan_goal', { goal_won: 20_000_000, months: 60 })) as GoalPlan;
  assert.equal(goalOver.status_card.status, 'warn');
  assert.equal(goalFit.status_card.status, 'good');
  assert.match(goalFit.status_card.title, /여력 안/);

  const mvOk = ok(s.call('compare_rent_vs_jeonse')) as RentVsJeonse;
  assert.match(mvOk.status_card.title, /미확인/);
  assert.match(mvOk.monthly_comparison_notes[2], /미확인/);
  assert.ok(!situationOf('compare_rent_vs_jeonse', mvOk).includes('이자 지원 대상'));
  const mvShort = ok(s.call('compare_rent_vs_jeonse', { deposit_won: 150_000_000 })) as RentVsJeonse;
  assert.equal(mvShort.status_card.status, 'bad');
  assert.match(mvShort.status_card.title, /부족/);

  const fundShort = ok(s.call('check_emergency_fund', { target_months: 6 })) as EmergencyFund;
  const fundOk = ok(s.call('check_emergency_fund', { target_months: 2 })) as EmergencyFund;
  assert.equal(fundShort.status_card.status, 'warn');
  assert.equal(fundOk.status_card.status, 'good');

  const moveGain = ok(s.call('simulate_debit_day', { day: 26, daily_spend_won: 20_000 })) as DebitDayMove;
  const moveTight = ok(s.call('simulate_debit_day', { day: 1, daily_spend_won: 100_000 })) as DebitDayMove;
  assert.equal(moveGain.status_card.status, 'good');
  assert.equal(moveTight.status_card.status, 'bad');

  const spOver = ok(s.call('split_salary', { save_won: 2_000_000 })) as SalarySplit;
  const spOk = ok(s.call('split_salary', { save_won: 100_000 })) as SalarySplit;
  assert.equal(spOver.status_card.status, 'bad');
  assert.equal(spOk.status_card.status, 'good');

  const w3 = ok(s.call('preview_open_installment', { product_id: goalOver.product_id, monthly_won: 300_000, term_months: 12 })) as { screen_id?: string; auth: number; fields: { label: string; value: string }[] };
  assert.equal(w3.screen_id, 'installment_apply');
  assert.equal(w3.auth, 1);
  assert.ok(w3.fields.some(f => /약관|상품설명/.test(String(f.value))));
  assert.equal(TOOLS.find(t => t.id === 'W3')?.effect, 'handoff');
});

for (const { name } of TOOLS.filter(t => t.call === 'model' && !['find_payments', 'get_overview'].includes(t.name))) {
  test(`${name}: 세 고객의 상황 요약은 비어 있지 않고 숫자·권유가 없다`, () => {
    const summaries = Object.entries(PERSONAS).map(([who, { data }]) => {
      const args = name === 'plan_goal' ? { goal_won: 50_000_000, months: 36 } : name === 'cut_habit' ? { category: who === 'kim' ? '구독' : '배달' } : {};
      const summary = situationOf(name, ok(createSession(data).call(name, args)));
      assert.ok(summary.length && summary.every(s => s.trim()), who);
      assert.doesNotMatch(summary.join(' '), /\d|추천|권(해|장|유|합)|이득|유리|낫|나아|좋/, who);
      return summary;
    });
    if (name === 'split_bonus') assert.notDeepEqual(summaries[0], summaries[2], '비상금이 얇은 김과 넉넉한 이');
  });
}

test('금리 변동: 금리 유형마다 바뀌는 때가 다르고, 마이데이터를 켜면 답이 달라진다', () => {
  const s = createSession(), rc = (a: Obj = {}) => ok(s.call('simulate_rate_change', { rate_change_pct: 1, ...a })) as RateChange;
  const all = rc(), im = rc({ include_mydata: false }), zero = rc({ rate_change_pct: 0 });
  const by = (r: RateChange, label: string) => { const x = r.accounts.find(a => a.label.startsWith(label)); assert.ok(x, label); return x; };
  assert.equal(all.own_count, 4);
  assert.equal(all.mydata_count, 4, '김은 다른 금융사 계좌 4개');
  assert.equal(im.mydata_count, 0);
  assert.notEqual(all.diff_won, im.diff_won, '마이데이터를 켜면 순이자 차이가 달라진다');
  assert.equal(zero.diff_won, 0, '변동 폭 0이면 차이 없음');
  assert.equal(by(all, '현대캐피탈').monthly_diff_won, 0, '고정금리 대출은 그대로');
  assert.equal(by(all, 'IBK').changes_on, '2027-04-20', '변동금리 대출은 금리 변경일부터');
  assert.equal(by(all, '신한').changes_on, '2027-02-15', '정기예금은 만기 뒤부터');
  assert.equal(by(all, '카카오뱅크').changes_on, all.start_on, '수시입출금은 바로');
  assert.equal(all.next_change_on, '2026-12-02', '가장 먼저 바뀌는 대출은 iM 신용대출');
  assert.deepEqual(all.unchecked, [{ org_name: '토스뱅크', status: 'failed' }]);
  assert.match(all.status_card.text, /토스뱅크/);
  assert.equal(all.curve.length, 12);
  assert.equal(all.diff_won, all.net_won - all.base_net_won);
  const more = rc({ extra_won: 3_000_000, deposit_to: 'other' });
  assert.equal(more.deposit_to_name, '카카오뱅크 세이프박스(가상)');
  assert.ok(more.extra_gain_won > rc({ extra_won: 3_000_000 }).extra_gain_won, '금리가 높은 통장에 넣으면 이자가 더 늘어난다');
  assert.equal(rc({ months: 6 }).curve.length, 6);
  const lee = ok(createSession(PERSONAS.lee.data).call('simulate_rate_change', { rate_change_pct: 1 })) as RateChange;
  assert.equal(lee.variable_loan_count, 0);
  assert.ok(lee.diff_won > 0, '이는 대출이 고정금리라 금리가 오르면 순이자가 늘어난다');
  assert.ok(!situationOf('simulate_rate_change', lee).includes('변동금리 대출 있음'));
});

test('범용 데이터 블록(T26): 고른 거래만 세고, 묶음 합이 합계와 같고, 같은 돈을 두 번 세지 않는다', () => {
  const s = createSession(PERSONAS.park.data), x = (a: Obj = {}) => ok(s.call('explore_transactions', a)) as TxExplore;
  for (const a of [{}, { group_by: 'category' }, { group_by: 'merchant', months: 12 }, { group_by: 'weekday', category: '배달' }, { direction: 'in', months: 6 }]) {
    const r = x(a);
    assert.equal(r.rows.reduce((t, row) => t + row.amount_won, 0), r.total_won, JSON.stringify(a));
    assert.equal(r.rows.reduce((t, row) => t + row.count, 0), r.count, JSON.stringify(a));
  }
  const all = x({ group_by: 'merchant', months: 12 });
  assert.ok(!all.rows.some(row => ['iM카드', 'iM 스마트적금', 'iM 정기예금'].includes(row.label)), '카드 대금과 내 계좌 이체는 빼고 센다');
  assert.equal(x({ group_by: 'month', months: 6 }).rows.length, 6, '거래가 없는 달도 보인다');
  const mom = x({ keyword: '어머니', months: 12 });
  assert.equal(mom.total_won, 600_000, '박종호가 어머니께 보낸 돈은 설·추석 30만 원씩');
  const cafe = x({ category: '카페' }), both = x({ category: '카페,배달' });
  assert.ok(cafe.total_won > 0 && both.total_won > cafe.total_won);
  assert.notEqual(x({ months: 3 }).total_won, x({ months: 6 }).total_won, '기간 슬라이더가 결과를 바꾼다');
  assert.equal(x({ keyword: '없는가맹점' }).count, 0);
  assert.ok(situationOf('explore_transactions', x({ keyword: '없는가맹점' })).includes('조건에 맞는 거래 없음'));
  assert.equal(s.call('explore_transactions', { group_by: 'year' }).ok, false, '모르는 묶음은 되묻는다');
});

test('금리 변동: 폭을 말하지 않으면 오늘까지 발표된 가장 최근 금리 변동을 쓰고 출처를 남긴다', () => {
  const s = createSession(PERSONAS.park.data), r = ok(s.call('simulate_rate_change', {})) as RateChange;
  const latest = [...REF.rate_notices].filter(n => n.announced_on <= '2026-11-27').sort((x, y) => y.announced_on.localeCompare(x.announced_on))[0];
  assert.equal(r.rate_change_pct, latest.change_pct);
  assert.equal(r.rate_source?.title, latest.title);
  assert.ok(r.status_card.text.includes(latest.source + ' 발표'));
  const told = ok(s.call('simulate_rate_change', { rate_change_pct: 1 })) as RateChange;
  assert.equal(told.rate_change_pct, 1);
  assert.equal(told.rate_source, undefined, '발표와 다른 숫자로 말하면 그 숫자만 쓴다');
  const early = ok(createSession(PERSONAS.park.data, REF, '2026-11-01').call('simulate_rate_change', {})) as RateChange;
  assert.equal(early.rate_source, undefined, '아직 발표되지 않은 변동은 쓰지 않는다');
});

// ---------- Wave 1A 회귀: 은행 계산 정합성과 실행 조건 ----------
const sess = (who: string) => createSession(PERSONAS[who].data);
const field = (r: Preview, label: string) => r.fields.find(f => f.label === label)?.value;

test('① project_balance: 하루 지출을 비우면 그래프·최저 잔액·부족일이 이번 달 속도로, 평소 속도는 비교선으로 나온다', () => {
  const park = ok(sess('park').call('project_balance')) as BalanceProjection;
  assert.equal(park.daily_spend_won, park.pace.daily_won);
  assert.equal(park.daily_spend_won, 52_000);
  assert.equal(park.short_on, '2026-12-23');
  assert.equal(park.min_balance_won, -186_723);
  assert.equal(Math.min(...park.points.map(x => x.balance_won)), park.min_balance_won, '그래프 최저점 = 경고의 최저 잔액');
  assert.equal(park.usual_daily_won, 36_000);
  assert.equal(park.usual_min_balance_won, 261_277);
  assert.equal(park.usual_short_on, undefined);
  assert.equal(Math.min(...park.usual_points.map(x => x.balance_won)), park.usual_min_balance_won);
  assert.deepEqual(situationOf('project_balance', park), ['월급 전에 잔액 부족', '평소 속도면 월급까지 잔액 여유', '지금 꺼낼 수 없는 연금저축은 계산에서 뺌']);   // 박은 연금저축(12-17)이 있어 뺐다고 알린다
  // 고객이 하루 지출을 넣으면 그 가정으로 그리고, 이번 달·평소 속도는 비교 기준으로 남는다
  const assumed = ok(sess('park').call('project_balance', { daily_spend_won: 36_000 })) as BalanceProjection;
  assert.deepEqual(assumed.points, park.usual_points);
  assert.equal(assumed.short_on, undefined);
  assert.deepEqual([assumed.pace, assumed.usual_daily_won], [park.pace, 36_000]);
  const kim = ok(sess('kim').call('project_balance')) as BalanceProjection;
  assert.ok(!kim.short_on && !kim.usual_short_on && kim.min_balance_won > 0, '김은 두 속도 모두 버틴다');
});

test('② 전세대출: compare_rent_vs_jeonse와 get_prequal이 같은 한도·금리를 쓰고 rent_share도 같은 값을 쓴다', () => {
  for (const who of Object.keys(PERSONAS)) {
    const s = sess(who), mv = ok(s.call('compare_rent_vs_jeonse')) as RentVsJeonse;
    for (const deposit of [mv.deposit_won, 50_000_000, 123_456_789]) {
      const t = deposit === mv.deposit_won ? mv : ok(s.call('compare_rent_vs_jeonse', { deposit_won: deposit })) as RentVsJeonse;
      const pq = ok(s.call('get_prequal', { product_id: t.loan_product_id, deposit_won: deposit })) as Prequal;
      assert.equal(t.loan_limit_won, pq.output.limit, who + ' 한도 ' + deposit);
      assert.equal(t.loan_rate_pct, pq.output.rate, who + ' 금리 ' + deposit);
      assert.ok(t.funded_loan_won <= pq.output.limit);
    }
    assert.equal(mv.max_deposit_won, mv.deposit_won);
    assert.equal(mv.over_limit_won, 0, who + ' 최대 보증금은 가심사 한도 안이다');
    if (mv.policy) assert.ok(Math.abs(mv.jeonse_monthly_won - mv.policy.jeonse_monthly_won - mv.loan_won * (mv.loan_rate_pct - mv.policy.rate_pct) / 1200) <= 1, who + ' 월 부담이 가심사 금리로 계산된다');
    assert.equal((ok(s.call('rent_share')) as RentShare).jeonse_monthly_won, mv.jeonse_monthly_won);
  }
  const park = ok(sess('park').call('compare_rent_vs_jeonse')) as RentVsJeonse;
  assert.equal(park.loan_rate_pct, 4.7, '박은 기존 대출이 연소득 절반을 넘어 0.5%p 가산');
  assert.deepEqual([park.loan_limit_won, park.deposit_won], [32_000_000, 40_000_000], '발표용 박종호 데이터(12-15) 기준');
});

test('③ plan_goal: 이미 목표를 넘으면 달성 상태로 알리고 자동이체 버튼을 붙이지 않는다', () => {
  const g = ok(sess('kim').call('plan_goal', { goal_won: 10_000_000, months: 12 })) as GoalPlan;
  assert.deepEqual([g.achieved, g.can_auto_transfer, g.monthly_needed_won], [true, false, 0]);
  assert.deepEqual([g.status_card.status, g.status_card.title], ['good', '이미 목표 금액을 달성했어요']);
  assert.match(g.capacity_message, /이미/);
  assert.deepEqual(situationOf('plan_goal', g), ['이미 목표 금액 달성']);
  const lee = ok(sess('lee').call('plan_goal', { goal_won: 50_000_000, months: 36 })) as GoalPlan;
  assert.deepEqual([lee.achieved, lee.can_auto_transfer], [false, true]);
  assert.equal((ok(sess('lee').call('preview_auto_transfer', { monthly_won: lee.monthly_needed_won })) as Preview).status, 'needs_approval', 'can_auto_transfer와 W1이 같은 기준');
  const kim = ok(sess('kim').call('plan_goal', { goal_won: 50_000_000, months: 36 })) as GoalPlan;
  assert.equal(kim.can_auto_transfer, false);
  assert.equal((ok(sess('kim').call('preview_auto_transfer', { monthly_won: kim.monthly_needed_won })) as Preview).status, 'blocked');
});

test('④ simulate_debit_day: 처음 부족한 날과 가장 많이 부족한 날·금액이 그래프와 맞는다', () => {
  const r = ok(sess('park').call('simulate_debit_day', { daily_spend_won: 52_000, day: 23 })) as DebitDayMove;
  const bal = (on: string) => r.points_after.find(x => x.on === on)!.balance_won;
  assert.deepEqual([r.short_after_on, r.min_after_on, bal('2026-12-23'), r.min_after_won], ['2026-12-23', '2026-12-24', -82_723, -134_723]);
  assert.match(r.status_card.text, /12월 23일부터 잔액이 부족해지고, 12월 24일에 최대 134,723원이 부족해요\./);
  for (const who of Object.keys(PERSONAS)) for (const day of [1, 10, 20, 28]) {   // 같은 날이면 그날 부족액을 한 문장으로
    const x = ok(sess(who).call('simulate_debit_day', { daily_spend_won: 100_000, day })) as DebitDayMove;
    if (x.min_after_won >= 0) continue;
    const md = (s: string) => +s.slice(5, 7) + '월 ' + +s.slice(8, 10) + '일';
    assert.ok(x.status_card.text.includes(md(x.min_after_on) + '에 ' + (x.short_after_on === x.min_after_on ? '' : '최대 ') + (-x.min_after_won).toLocaleString('ko-KR') + '원이 부족해요'), who + day);
  }
});

test('⑤ 실행 조건: 저축 여력·보유 잔액을 넘는 자동이체·상환은 막고, 기존 적금 이체 변경과 고정지출 날짜 변경은 통과한다', () => {
  const kim = sess('kim'), park = sess('park');
  const w1 = (s: ReturnType<typeof sess>, a: Obj) => ok(s.call('preview_auto_transfer', a)) as Preview;
  const w5 = (s: ReturnType<typeof sess>, a: Obj) => ok(s.call('preview_prepay', a)) as Preview;
  // W1: 새 저축 이체는 다른 적금 이체를 뺀 여력 안에서만
  const big = w1(kim, { monthly_won: 1_030_000 });
  assert.equal(big.status, 'blocked');
  assert.match(big.reason!, /현재 월 저축 여력\(43,667원\)을 넘어/);
  assert.equal(w1(park, { monthly_won: 300_000 }).status, 'blocked');
  assert.equal(w1(kim, { monthly_won: 40_000 }).status, 'needs_approval');
  // T12 → W1: 기존 적금 이체를 바꾸면 받는 곳은 실제 적금, 구분은 변경
  const sp = ok(kim.call('split_salary', { save_won: 300_000 })) as SalarySplit;
  assert.deepEqual([sp.saving_order_id, sp.saving_to_account_id], ['so_0006', 'acc_0002']);
  const chg = w1(kim, { order_id: sp.saving_order_id, monthly_won: sp.save_won });
  assert.equal(chg.status, 'needs_approval');
  assert.deepEqual([field(chg, '받는 곳'), field(chg, '구분'), field(chg, '지금 매달')], [sp.saving_account_name, '기존 자동이체 변경', 500_000]);
  assert.equal(field(w1(kim, { to_account_id: 'acc_0002', monthly_won: 300_000 }), '구분'), '기존 자동이체 변경', '받는 계좌로도 기존 이체를 찾는다');
  assert.equal(field(w1(kim, { monthly_won: 30_000 }), '받는 곳'), '새 적금');
  assert.equal(w1(kim, { order_id: 'so_0006', monthly_won: 543_667 }).status, 'needs_approval', '바꾸는 이체 금액은 여력으로 돌려받는다');
  assert.equal(w1(kim, { order_id: 'so_0006', monthly_won: 543_668 }).status, 'blocked');
  assert.equal(w1(park, { order_id: 'so_1005', monthly_won: 300_000 }).status, 'needs_approval', '금액을 늘리지 않으면 막지 않는다');
  assert.equal(w1(park, { order_id: 'so_1001', day: 26, monthly_won: 650_000 }).status, 'needs_approval', '월세 날짜 변경은 막지 않는다');
  // W5: 통장 + 예금 안에서만. 적금을 깨서 갚는 계획의 상환액은 해지금까지 본다
  const kw = w5(kim, { account_id: 'acc_0004', amount_won: 8_000_000 });
  assert.equal(kw.status, 'blocked');
  assert.match(kw.reason!, /현재 입출금·예금 잔액\(5,800,000원\)보다 큰 금액/);
  assert.equal(w5(park, { account_id: 'acc_1004', amount_won: 20_000_000 }).status, 'blocked');
  assert.equal(w5(kim, { account_id: 'acc_0004', amount_won: 5_800_000 }).status, 'needs_approval');
  for (const s of [kim, park]) {
    const br = ok(s.call('compare_break_vs_keep')) as BreakCompare;
    const r = w5(s, { account_id: br.prepayment.account_id, amount_won: br.prepayment.input.amount });
    assert.equal(r.status, 'needs_approval');
    // 통장·예금만으로 갚을 수 있으면(발표용 박종호) 재원 칸이 없다. 적금을 깨야 할 때만 해지금을 밝힌다
    if (s === kim) assert.match(String(field(r, '상환 재원')), /해지금/);
    else assert.equal(field(r, '상환 재원'), undefined);
  }
  // T19: 지금 갚을 수 있는 금액과 전액 상환 가능 여부
  const t19 = ok(kim.call('compare_prepay_timing')) as PrepayTiming;
  assert.deepEqual([t19.payable_won, t19.can_prepay_full], [5_800_000, false]);
  const lee = ok(sess('lee').call('compare_prepay_timing')) as PrepayTiming;
  assert.deepEqual([lee.payable_won, lee.can_prepay_full], [lee.amount_won, true]);
});

test('⑥ compare_interest는 같은 시점 대출 이자를, check_emergency_fund는 바로 쓸 돈과 해지할 적금을 나눠 준다', () => {
  for (const who of Object.keys(PERSONAS)) {
    const t = ok(sess(who).call('compare_interest')) as InterestFlow;
    assert.equal(t.loan_expected_year_won, Math.round(t.loans.reduce((x, l) => x + l.balance_won * l.rate_pct / 100, 0)));
    assert.equal(t.net_expected_year_won, t.saving_year_won - t.loan_expected_year_won);
    assert.equal(t.net_year_won, t.saving_year_won - t.loan_year_won, '기존 값 유지');
    assert.ok(t.basis.some(b => /시점이 달라/.test(b)));
    const f = ok(sess(who).call('check_emergency_fund')) as EmergencyFund;
    assert.equal(f.immediate_won, f.demand_won + f.deposit_won);
    assert.match(f.status_card.text, /바로 쓸 수 있는 통장·예금/);
    if (f.short_won > 0 && f.installment_won) assert.match(f.status_card.text, /해지해야/);
  }
});

test('금융사별 잔액 합계: 말한 금융사만 더하고, 없는 곳은 알린다. \'너\'는 iM뱅크', () => {
  const s = createSession(PERSONAS.park.data);
  const sum = (orgs?: string) => ok(s.call('sum_balances', orgs == null ? {} : { orgs })) as BalanceSum;
  const both = sum('iM뱅크, 신한은행');
  assert.deepEqual(both.orgs.map(g => g.org_name), ['iM뱅크']);
  assert.equal(both.saving_won, 2_630_000 + 3_900_000 + 2_000_000, '입출금 + 적금 + 정기예금. 연금저축은 뺀다');
  assert.deepEqual(both.missing, [{ org_name: '신한은행', reason: 'no_account' }], '신한은행은 박에게 계좌가 없다');
  assert.ok(both.locked, '연금저축은 따로 알린다');
  assert.deepEqual(sum('너').orgs.map(g => g.org_name), ['iM뱅크'], '고객이 너라고 부르면 iM뱅크');
  assert.deepEqual(sum('신한카드').missing, [{ org_name: '신한카드', reason: 'not_linked' }], '신한은행과 신한카드는 다르다');
  const all = sum();
  assert.equal(all.orgs.length, 4); assert.equal(all.loan_won, 20_000_000 + 2_500_000 + 3_000_000);
  assert.equal(sum('우리').orgs[0].org_name, '우리은행');
});
