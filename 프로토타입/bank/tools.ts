// 가짜 은행: 카탈로그 도구 33개의 구현. 숫자는 모두 여기서만 만든다. AI는 계산하지 않는다.
// 은행 API 몫(견적 T8, 가심사 T11)은 진짜 API가 오기 전까지 단순한 식으로 흉내 낸다.
import type { Locked,
  Account, BalanceProjection, BalanceSum, BonusPlan, BreakCompare, CardTarget, DebitDayMove, DepositDetail, EmergencyFund, GoalPlan, HabitCut, Handoff, IncomeSummary, InstallmentVsSave, InterestFlow, LoanDetail,
  MaturityPayoff, Overview, PaymentSearch, PrepayTiming, RateChange, RentShare, TxExplore,
  PersonaData, PrefCheck, PrefCondition, Prequal, Preview, Product, Quote, Reference, RentVsJeonse, SalarySplit, SpendSummary, StandingOrder, Tool, UpcomingDebits,
} from './types.ts';
import { KIM, REF, TOOLS } from './load.ts';
import { validate } from './validate.ts';

// ---------- 날짜 ----------
const DAY = 86_400_000;
const d2n = (s: string) => Date.parse(s + 'T00:00:00Z');
const n2d = (n: number) => new Date(n).toISOString().slice(0, 10);
const addDays = (s: string, k: number) => n2d(d2n(s) + k * DAY);
const daysBetween = (a: string, b: string) => Math.round((d2n(b) - d2n(a)) / DAY);
function addMonths(s: string, k: number): string {
  const [y, m, d] = s.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
  return n2d(Date.UTC(y, m - 1 + k, Math.min(d, last)));
}
const monthOf = (s: string) => s.slice(0, 7);
const lastMonths = (today: string, n: number) => Array.from({ length: n }, (_, i) => monthOf(addMonths(today.slice(0, 8) + '01', -i))).reverse();
function nextDay(today: string, day: number): string {   // today 다음에 오는 day일
  const d = Math.min(day, 28);
  const thisMonth = today.slice(0, 8) + String(d).padStart(2, '0');
  return thisMonth > today ? thisMonth : addMonths(thisMonth, 1);
}
function nextTransferOn(today: string, order: StandingOrder, day = order.day): string {
  const scheduled = order.next_on > today ? order.next_on : nextDay(today, order.day);
  if (day === order.day) return scheduled;
  // 다음 예정 이체가 있는 달을 기준으로 옮겨서 이미 납부한 달에 다시 출금하지 않는다.
  const moved = scheduled.slice(0, 8) + String(day).padStart(2, '0');
  return moved > today ? moved : addMonths(moved, 1);
}
const TAX: Record<DepositDetail['tax_type'], number> = { normal: 0.154, tax_free: 0, preferential: 0.095 };
const won = (n: number) => Math.round(n);
const ceilTo = (n: number, unit: number) => Math.ceil(n / unit) * unit;

export class InputError extends Error {}
export type ToolResult = { ok: true; result: unknown } | { ok: false; error: 'unknown_tool' | 'not_callable' | 'invalid_input'; issues: string[] };

export function createSession(p: PersonaData = KIM, ref: Reference = REF, today = '2026-11-27') {
  const cache = new Map<string, unknown>();
  const once = <T>(key: string, f: () => T): T => { if (!cache.has(key)) cache.set(key, f()); return cache.get(key) as T; };   // 은행 값은 한 번만 받는다 (원칙 5)

  const acct = (id: string): Account => { const a = p.accounts.find(x => x.account_id === id); if (!a) throw new InputError('account_id: 없는 계좌 ' + id); return a; };
  const active = (kind: Account['kind']) => p.accounts.filter(a => a.kind === kind && a.status === 'active');
  const product = (id?: string): Product | undefined => ref.products.find(x => x.product_id === id);
  const depDetail = (id: string) => p.details.deposit.find(x => x.account_id === id);
  const loanDetail = (id: string) => p.details.loan.find(x => x.account_id === id);
  const demandIds = new Set(active('demand').map(a => a.account_id));
  const age = () => { const [y, m, d] = p.customer.birth_date.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number); return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0); };
  const cardSpend = (month: string) => p.transactions.filter(t => t.card_id && t.direction === 'out' && monthOf(t.at) === month).reduce((s, t) => s + t.amount, 0);
  const rateFor = (prd: Product, months: number) => (prd.rate_table.find(r => r.term_months >= months) ?? prd.rate_table[prd.rate_table.length - 1]).rate;

  // ---------- 내부 함수 ----------
  function T1(a: { months?: number } = {}): IncomeSummary {
    const months = lastMonths(today, a.months ?? 12);
    const sal = p.transactions.filter(t => t.direction === 'in' && t.memo.includes('급여'));
    const by_month = months.map(m => ({ month: m, amount_won: sal.filter(t => monthOf(t.at) === m).reduce((s, t) => s + t.amount, 0) }));
    const got = by_month.filter(x => x.amount_won > 0);
    const days = sal.map(t => Number(t.at.slice(8, 10)));
    const salary_day = days.length ? days.sort((x, y) => days.filter(v => v === y).length - days.filter(v => v === x).length)[0] : undefined;
    return { salary_day, monthly_income_won: got.length ? won(got.reduce((s, x) => s + x.amount_won, 0) / got.length) : 0, by_month, confidence: got.length >= 3 ? 'high' : 'low' };
  }
  function T2(a: { months?: number } = {}): SpendSummary {
    const months = lastMonths(today, (a.months ?? 3) + 1).slice(0, -1);   // 이번 달은 덜 끝나서 뺀다
    const fixed_items: SpendSummary['fixed_items'] = p.standing_orders.filter(o => o.status === 'active' && !o.to_account_id && o.amount)
      .map(o => ({ label: o.payee, amount_won: o.amount ?? 0, source: o.order_type === 'card_recurring' ? 'card' as const : 'standing_order' as const }));
    for (const l of p.details.loan) fixed_items.push({ label: acct(l.account_id).product_name + ' 이자', amount_won: l.next_payment.amount, source: 'pattern' });
    const recurring = new Set(p.standing_orders.filter(o => o.order_type === 'card_recurring').map(o => o.payee));
    const variable = months.map(m => p.transactions.filter(t => t.direction === 'out' && monthOf(t.at) === m &&
      ((t.tx_type === 'card' && !recurring.has(t.merchant?.name ?? '')) || t.tx_type === 'atm')).reduce((s, t) => s + t.amount, 0));
    const fixed_won = fixed_items.reduce((s, x) => s + x.amount_won, 0), variable_avg_won = won(variable.reduce((s, x) => s + x, 0) / months.length);
    return { fixed_won, variable_avg_won, surplus_won: T1().monthly_income_won - fixed_won - variable_avg_won, fixed_items };
  }
  const nextSalary = () => nextDay(today, T1().salary_day ?? 25);
  // 가심사(T11)와 주거 비교(T10)가 같이 쓰는 대출 한도·금리. 연소득·기존 대출 기본값도 같다
  // ponytail: 가짜 심사식. 현직자에게 가심사 API를 받으면 통째로 바꾼다.
  const prequalBase = () => ({ income: T1().monthly_income_won * 12, debt: active('loan').reduce((s, x) => s + x.balance, 0) });
  function loanTerms(prd: Product, deposit: number, income: number, debt: number) {
    const raw = prd.loan_type === 'jeonse' ? deposit * 0.8 : income * 1.2 - debt;
    return { limit: Math.max(0, Math.min(prd.limit?.max ?? raw, Math.floor(raw / 1_000_000) * 1_000_000)), rate: prd.rate_table[0].rate + (debt > income * 0.5 ? 0.5 : 0) };
  }
  const savingOrders = () => p.standing_orders.filter(o => o.status === 'active' && o.to_account_id && o.amount);   // 내 적금으로 가는 자동이체
  // 저축 자동이체에 더 쓸 수 있는 돈 = 저축 여력 − 이미 나가는 다른 적금 이체. except = 금액을 바꾸는 기존 이체(새 금액으로 대체된다)
  const savingRoom = (except?: StandingOrder) => T2().surplus_won - savingOrders().filter(o => o !== except).reduce((s, o) => s + o.amount!, 0);
  function T3(a: { until?: string } = {}): UpcomingDebits {
    const until = a.until ?? nextSalary(), items: UpcomingDebits['items'] = [];
    for (const o of p.standing_orders) {
      if (o.status !== 'active' || o.order_type === 'card_recurring' || !o.amount) continue;   // 카드 정기결제는 카드값으로 나간다
      for (let d = o.next_on; d <= until; d = addMonths(d, 1)) if (d > today) items.push({ on: d, label: o.payee, amount_won: o.amount, from_account_id: o.account_id });
    }
    const dem = active('demand')[0]?.account_id ?? '';
    for (const l of p.details.loan) for (let d = l.next_payment.on; d <= until; d = addMonths(d, 1)) if (d > today) items.push({ on: d, label: acct(l.account_id).product_name + ' 이자', amount_won: l.next_payment.amount, from_account_id: dem });
    for (const c of p.cards) if (c.due_on && c.due_amount && c.due_on > today && c.due_on <= until) items.push({ on: c.due_on, label: '신용카드 결제', amount_won: c.due_amount, from_account_id: c.linked_account_id ?? dem });
    items.sort((x, y) => x.on.localeCompare(y.on));
    return { until, items };
  }
  function T8(a: { account_id: string; kind: Quote['kind']; on?: string; amount_won?: number }): Quote {
    const on = a.on ?? today;
    return once('T8:' + JSON.stringify([a.account_id, a.kind, on, a.amount_won]), () => {
      const ac = acct(a.account_id);
      if (a.kind === 'early_termination') {
        const dd = depDetail(ac.account_id);
        if (!dd) throw new InputError('account_id: 예적금 계좌가 아니다');
        const tax = 1 - TAX[dd.tax_type];
        let now: number, mat: number;
        if (ac.kind === 'installment' && dd.monthly_amount && dd.paid_count && dd.total_count) {
          const m = dd.monthly_amount, k = dd.paid_count, n = dd.total_count;        // 적금 단리: 회차마다 남은 개월만큼 이자
          now = m * dd.early_termination_rate / 100 / 12 * (k * (k + 1) / 2);
          mat = m * dd.pref_rate_applied / 100 / 12 * (k * n - k * (k - 1) / 2);
        } else {
          const held = daysBetween(ac.opened_on, on), term = daysBetween(ac.opened_on, dd.maturity_on);
          now = ac.balance * dd.early_termination_rate / 100 * held / 365;
          mat = ac.balance * dd.pref_rate_applied / 100 * term / 365;
        }
        return { account_id: ac.account_id, kind: a.kind, input: { on }, output: { payout: won(ac.balance + now * tax), payout_at_maturity: won(ac.balance + mat * tax) }, valid_until: on };
      }
      const ld = loanDetail(ac.account_id);
      if (!ld) throw new InputError('account_id: 대출 계좌가 아니다');
      const amount = Math.min(a.amount_won ?? ac.balance, ac.balance);
      const waived = ld.prepay_fee_waived_from;
      const fee = waived && on < waived ? amount * ld.prepay_fee_rate / 100 * daysBetween(on, waived) / daysBetween(ac.opened_on, waived) : 0;
      const interest_saved = amount * ld.rate / 100 * Math.max(0, daysBetween(on, ld.maturity_on)) / 365;
      return { account_id: ac.account_id, kind: a.kind, input: { on, amount }, output: { fee: won(fee), interest_saved: won(interest_saved) }, valid_until: on };
    });
  }

  // ---------- AI가 부르는 도구 ----------
  function T4(a: { account_id?: string } = {}): PrefCheck[] {
    const inc = T1(), out: PrefCheck[] = [];
    const targets = [...p.details.deposit, ...p.details.loan].filter(d => !a.account_id || d.account_id === a.account_id);
    for (const d of targets) {
      const ac = acct(d.account_id), prd = product(ac.product_id);
      if (!prd || !prd.pref_conditions.length) continue;
      const items = prd.pref_conditions.map(c => judge(c, inc));
      const missed_rate = Math.round(items.filter(i => i.status === 'unmet').reduce((s, i) => s + i.rate_add, 0) * 100) / 100;
      const dd = depDetail(ac.account_id);
      let missed = 0;
      if (dd?.monthly_amount && dd.total_count) missed = dd.monthly_amount * missed_rate / 100 / 12 * dd.total_count * (dd.total_count + 1) / 2 * (1 - TAX[dd.tax_type]);
      else missed = ac.balance * missed_rate / 100;
      out.push({ account_id: ac.account_id, items, conditions_total: items.length, conditions_met: items.filter(i => i.status === 'met').length, conditions_unmet: items.filter(i => i.status === 'unmet').length,
        missed_rate, missed_interest_won: won(missed), deadline_on: addDays(addMonths(today.slice(0, 8) + '01', 1), -1) });   // 실적은 달마다 센다. 마감 = 이번 달 말일
    }
    return out;
  }
  function judge(c: PrefCondition, inc: IncomeSummary): PrefCheck['items'][number] {
    const base = { condition_id: c.condition_id, label: c.label, rate_add: c.rate_add };
    const th = c.rule.threshold ?? 0, w = c.rule.window ?? { months: 1, required: 1 };
    const months = lastMonths(today, w.months);
    let values: number[];
    if (c.rule.type === 'salary_transfer') values = months.map(m => inc.by_month.find(x => x.month === m)?.amount_won ?? 0);
    else if (c.rule.type === 'card_spend') { if (!p.cards.length) return { ...base, status: 'unknown', missing: '카드 자료가 없다' }; values = months.map(cardSpend); }
    else if (c.rule.type === 'standing_orders') values = [p.standing_orders.filter(o => o.status === 'active' && demandIds.has(o.account_id) && o.order_type !== 'card_recurring').length];
    else if (c.rule.type === 'balance') values = [active('demand').reduce((s, x) => s + x.balance, 0)];
    else return { ...base, status: 'unknown', missing: '은행 기록으로 확인할 수 없는 조건' };
    const months_met = values.filter(v => v >= th).length;
    const met = months_met >= Math.min(w.required, values.length);
    return { ...base, status: met ? 'met' : 'unmet', ...(c.rule.window ? { months_met } : {}),
      ...(met ? {} : { missing: c.rule.window ? (w.required - months_met) + '개월 더 필요 (최근 ' + w.months + '개월 중 ' + months_met + '개월 채움)' : '기준 ' + th + '에 못 미침' }) };
  }
  function T5(a: { daily_spend_won?: number; until?: string } = {}): BalanceProjection {
    const debits = T3({ until: a.until });
    const months = lastMonths(today, 4).slice(0, -1);
    const spentIn = (m: string) => p.transactions.filter(t => t.account_id && demandIds.has(t.account_id) && t.direction === 'out' && monthOf(t.at) === m && (t.tx_type === 'card' || t.tx_type === 'atm'))
      .reduce((s, t) => s + t.amount, 0);
    const usualDaily = ceilTo(months.map(spentIn).reduce((s, x) => s + x, 0) / months.length / 30, 1000);   // 평소: 최근 3개월 체크카드·ATM 하루 평균
    // 이번 달 실제로 쓰는 속도(같은 기준: 통장에서 나간 체크카드·ATM). 고객이 하루 지출을 넣지 않으면 그래프와 결론은 이 속도로 그린다
    const paceDaily = ceilTo(spentIn(monthOf(today)) / Number(today.slice(8, 10)), 1000);
    const daily = a.daily_spend_won ?? paceDaily;
    const balance = active('demand').reduce((s, x) => s + x.balance, 0);
    const run = (dd: number) => {
      let bal = balance, min = bal, short_on: string | undefined;
      const points = [{ on: today, balance_won: bal }];
      for (let d = addDays(today, 1); d <= debits.until; d = addDays(d, 1)) {
        bal -= dd + debits.items.filter(i => i.on === d).reduce((s, i) => s + i.amount_won, 0);
        points.push({ on: d, balance_won: bal });
        if (bal < min) min = bal;
        if (bal < 0 && !short_on) short_on = d;
      }
      return { points, min, short_on };
    };
    const { points, min, short_on } = run(daily), pace = run(paceDaily), usual = run(usualDaily);   // pace·usual은 비교선
    const total = debits.items.reduce((s, i) => s + i.amount_won, 0), days = Math.max(1, daysBetween(today, debits.until));
    return {
      balance_won: balance, until: debits.until, days,
      debits: debits.items.map(i => ({ on: i.on, label: i.label, amount_won: i.amount_won })), debits_total_won: total,
      spendable_won: balance - total, safe_daily_won: Math.max(0, Math.floor((balance - total) / days / 1000) * 1000),   // 천 원 단위로 내림
      daily_spend_won: daily, points, min_balance_won: min, ...(short_on ? { short_on } : {}),
      pace: { daily_won: paceDaily, min_balance_won: pace.min, ...(pace.short_on ? { short_on: pace.short_on } : {}) },
      usual_daily_won: usualDaily, usual_points: usual.points, usual_min_balance_won: usual.min, ...(usual.short_on ? { usual_short_on: usual.short_on } : {}),
      ...lockedNote(),
    };
  }
  function T6(a: { keyword: string; months?: number }): PaymentSearch {
    const kw = a.keyword.trim(), from = lastMonths(today, a.months ?? 3)[0] + '-01';
    const rows = p.transactions.filter(t => t.direction === 'out' && t.at.slice(0, 10) >= from && (t.merchant?.name ?? t.memo).includes(kw))
      .map(t => ({ on: t.at.slice(0, 10), merchant: t.merchant?.name ?? t.memo, amount_won: t.amount })).sort((x, y) => y.on.localeCompare(x.on));
    const last = rows[0];
    return { keyword: kw, count: rows.length, rows, ...(last ? { last_on: last.on, last_amount_won: last.amount_won, pay_day: Number(last.on.slice(8)), next_expected_on: addMonths(last.on, 1) } : {}) };
  }
  function T7(a: { goal_won: number; months: number; rate_pct?: number; withdraw_won?: number; withdraw_month?: number }): GoalPlan {
    const prd = ref.products.find(x => x.kind === 'installment' && x.risk === 'deposit');
    if (!prd) throw new InputError('적금 상품이 없다');
    const w = a.withdraw_won ?? 0;
    const start = [...active('deposit'), ...active('installment')].reduce((s, x) => s + x.balance, 0);
    const needFor = (m: number) => {     // m개월 안에 모으려면 매달 넣을 돈. 만 원 단위로 올림
      const j = (a.rate_pct ?? rateFor(prd, m)) / 1200, at = Math.min(m, a.withdraw_month ?? Math.round(m / 2)), f = j ? ((1 + j) ** m - 1) / j : m;
      return Math.max(0, ceilTo((a.goal_won - start * (1 + j) ** m + w * (1 + j) ** (m - at)) / f, 10_000));
    };
    const n = a.months, rate = a.rate_pct ?? rateFor(prd, n), i = rate / 1200, wm = Math.min(n, a.withdraw_month ?? Math.round(n / 2));
    const need = needFor(n), capacity = T2().surplus_won, affordable = Math.max(0, capacity);
    const bal = [start], atCapacity = [start];
    for (let m = 1; m <= n; m++) {
      const withdrawal = m === wm ? w : 0;
      bal.push(bal[m - 1] * (1 + i) + need - withdrawal);
      atCapacity.push(atCapacity[m - 1] * (1 + i) + affordable - withdrawal);
    }
    const step = Math.max(1, Math.round(n / 12)), curve: GoalPlan['curve'] = [];
    const point = (m: number) => ({ month: m, balance_won: won(bal[m]), paid_won: start + need * m - (w && m >= wm ? w : 0), capacity_balance_won: won(atCapacity[m]) });
    for (let m = 0; m <= n; m += step) curve.push(point(m));
    if (curve[curve.length - 1].month !== n) curve.push(point(n));
    const capacity_balance_won = won(atCapacity[n]);
    let fit: number | undefined;         // 저축 여력만큼 넣으면 걸리는 개월 수
    if (capacity > 0) for (let m = 1; m <= 600 && fit === undefined; m++) if (needFor(m) <= capacity) fit = m;
    const achieved = need === 0 && start >= a.goal_won;   // 지금 예적금만으로 이미 목표를 넘었다
    const capacity_message = achieved ? `지금 예적금 ${start.toLocaleString('ko-KR')}원으로 목표 금액을 이미 넘었어요. 매달 더 넣지 않아도 돼요.`
      : need === 0 ? '지금 모은 돈에 이자가 붙으면 기한 안에 목표에 닿아요. 매달 더 넣지 않아도 돼요.'
      : need <= capacity ? `지금 저축 여력 안에서 모을 수 있어요. 매달 ${(capacity - need).toLocaleString('ko-KR')}원이 남아요.`
      : fit ? `지금 저축 여력대로 모으면 ${fit}개월 걸려요. 기한보다 ${fit - n}개월 더 필요해요.`
      : '지금은 매달 남는 돈이 없어서 저축 여력만으로는 모으기 어려워요.';
    const status_card: GoalPlan['status_card'] = need === 0
      ? { status: 'good', title: achieved ? '이미 목표 금액을 달성했어요' : '더 넣지 않아도 목표에 닿아요', text: capacity_message }
      : need <= capacity
        ? { status: 'good', title: '저축 여력 안에서 모을 수 있어요', text: `매달 ${(capacity - need).toLocaleString('ko-KR')}원이 남아요.` }
        : { status: 'warn', title: capacity <= 0 ? '지금 저축 여력이 없어요' : '저축 여력을 넘어요', text: capacity_message };
    return { goal_won: a.goal_won, months: n, rate_pct: rate, product_id: prd.product_id, start_won: start, monthly_needed_won: need, capacity_won: capacity, capacity_message,
      achieved, can_auto_transfer: need >= 10_000 && need <= savingRoom(), transfer_room_won: savingRoom(),   // W1과 같은 기준: 만 원 이상이고 다른 적금 이체를 뺀 여력 안
      within_capacity: need <= capacity, over_capacity_won: Math.max(0, need - capacity), ...(fit ? { months_within_capacity: fit } : {}), interest_won: won(bal[n] - start - need * n + w), final_balance_won: won(bal[n]),
      capacity_balance_won, target_shortfall_won: Math.max(0, a.goal_won - capacity_balance_won), status_card, curve };
  }
  function T9(a: { deposit_account_id?: string; loan_account_id?: string; on?: string } = {}): BreakCompare {
    const dep = a.deposit_account_id ?? active('installment')[0]?.account_id ?? active('deposit')[0]?.account_id;
    const loan = a.loan_account_id ?? active('loan')[0]?.account_id;
    if (!dep || !loan) throw new InputError('깰 적금이나 갚을 대출이 없다');
    const on = a.on ?? today;
    const termination = T8({ account_id: dep, kind: 'early_termination', on });
    const payout = termination.output.payout ?? 0;
    const prepayment = T8({ account_id: loan, kind: 'prepayment', on, amount_won: Math.min(payout, acct(loan).balance) });
    const lost = (termination.output.payout_at_maturity ?? 0) - payout, saved = prepayment.output.interest_saved ?? 0, fee = prepayment.output.fee ?? 0;
    return { on, termination, prepayment, lost_interest_won: lost, saved_interest_won: saved, fee_won: fee, net_won: saved - lost - fee,
      basis: ['적금을 ' + on + '에 해지하고 받은 돈을 모두 대출 상환에 쓴다고 계산', '잃는 이자 = 만기까지 뒀을 때 받는 돈에서 지금 해지하면 받는 돈을 뺀 금액(세후)',
        '아끼는 이자 = 갚은 금액에 대출 만기까지 붙을 이자', '은행 견적 기준이고 ' + termination.valid_until + '까지 유효하다'] };
  }
  function T10(a: { deposit_won?: number; own_won?: number } = {}): RentVsJeonse {
    const prd = ref.products.find(x => x.loan_type === 'jeonse');
    if (!prd) throw new InputError('전세대출 상품이 없다');
    const rent = p.standing_orders.find(o => o.status === 'active' && o.payee.includes('월세'))?.amount;
    if (!rent) throw new InputError('월세 자동이체가 없다');
    const cash = [...active('demand'), ...active('deposit'), ...active('installment')].reduce((x, y) => x + y.balance, 0);
    // 한도·금리는 get_prequal(T11)과 같은 loanTerms로 받는다. 가심사 API가 오면 둘 다 거기서 받는다
    const { income, debt } = prequalBase(), terms = (dep: number) => loanTerms(prd, dep, income, debt), cap = prd.limit?.max ?? Infinity;
    let max_deposit = Math.floor(Math.min(cash / 0.2, cash + cap) / 1_000_000) * 1_000_000;
    while (max_deposit > 0 && max_deposit - cash > terms(max_deposit).limit) max_deposit -= 1_000_000;   // 한도를 100만 원 단위로 내리므로 그만큼 낮춰 맞춘다
    const deposit = a.deposit_won ?? max_deposit, max_own = Math.min(cash, deposit);
    const { limit, rate: r } = terms(deposit);
    const own = Math.min(a.own_won ?? max_own, max_own), loan = deposit - own;
    const funded_loan = Math.min(loan, limit), gap = loan - funded_loan;
    const left = cash - own;   // 보증금에 넣고 남는 돈. 한 달 생활비의 몇 달치인지 같이 본다
    const s = rateFor(ref.products.find(x => x.kind === 'deposit') ?? prd, 12);
    const monthly = (rate: number) => won(loan * rate / 100 / 12 + own * s / 100 / 12);
    const pol = ref.policies.find(x => (x.eligibility.region ?? []).some(rg => p.customer.address.sido.includes(rg)) && age() >= (x.eligibility.age_min ?? 0) && age() <= (x.eligibility.age_max ?? 200));
    const polRate = Math.max(1.5, r - 3.5);      // 시 지원 최대 3.5%p, 본인 부담 최저 1.5%
    const standard = monthly(r), supported = pol ? monthly(polRate) : undefined, delta = rent - standard;
    const deposit_hint = gap <= max_own - own ? '내 돈을 더 넣거나 보증금을 낮춰 보세요.' : '보증금을 낮춰 보세요.';
    const decision = gap > 0 ? {
      warning: `보증금이 ${gap.toLocaleString('ko-KR')}원 부족해요. ${deposit_hint}`,
    } : {
      label: delta > 0 ? '지금 월세보다 매달 덜 드는 돈' : delta < 0 ? '지금 월세보다 매달 더 드는 돈' : '지금 월세와 월 부담 차이',
      amount_won: Math.abs(delta), reserve_won: left,
    };
    const leftMonths = r1(left / spendMonthly());
    const monthly_comparison_notes = gap ? [] : ['월 부담', '이자 + 포기한 예금 이자', ...(pol ? ['지원 여부 미확인 · 무주택·모집 기간 별도 확인'] : [])];
    const status_card: RentVsJeonse['status_card'] = gap > 0
      ? { status: 'bad', title: '보증금이 부족해요', text: decision.warning! }
      : pol
        ? { status: 'info', title: '대구시 이자 지원 · 지원 여부 미확인', text: `주소와 나이만 확인한 가정 계산이에요. 무주택·소득·모집 기간은 ${pol.provider} 기준을 따로 확인해야 해요.` }
        : leftMonths < 1
          ? { status: 'warn', title: '보증금을 내면 비상금이 1달치 미만이에요', text: `남는 돈은 ${left.toLocaleString('ko-KR')}원(한 달 생활비의 ${leftMonths}개월치)이에요.` }
          : { status: 'info', title: '보증금 마련 후 남는 비상금', text: `남는 돈은 ${left.toLocaleString('ko-KR')}원(한 달 생활비의 ${leftMonths}개월치)이에요.` };
    return {
      deposit_won: deposit, max_deposit_won: max_deposit, cash_won: cash, own_won: own, max_own_won: max_own, cash_left_won: left, cash_left_months: leftMonths,
      loan_won: loan, loan_limit_won: limit, funded_loan_won: funded_loan, over_limit_won: gap, loan_rate_pct: r,
      current_rent_won: rent, jeonse_monthly_won: standard, saving_monthly_won: delta,
      ...(pol && supported !== undefined ? { policy: { policy_id: pol.policy_id, name: pol.name, rate_pct: polRate, jeonse_monthly_won: supported, saving_monthly_won: rent - supported } } : {}),
      monthly_comparison_won: gap ? {} : { rent, jeonse: standard, supported }, monthly_comparison_notes, decision, status_card, policy_available: !!pol,
      loan_product_id: prd.product_id,
      basis: ['가진 돈(통장·예금·적금) 중 보증금에 넣을 돈을 정하고, 나머지는 전세대출로 충당한다고 가정했다. 예·적금 해지에 따른 손실은 반영하지 않았다', '전세로 옮기면 드는 돈 = 전세대출 이자 + 보증금에 넣느라 못 받는 예금 이자',
        '전세대출 한도는 보증금의 80%(100만 원 단위 내림, 상품 최대 한도 이내), 금리는 기존 대출이 연소득의 절반을 넘으면 0.5%p를 더해 가심사와 같은 식으로 봤다. 실제 한도와 금리는 가심사에서 나온다', '지금 월세 보증금, 관리비, 이사 비용은 넣지 않았다',
        ...(pol ? [pol.name + '은 자격(무주택 등)과 모집 시기를 ' + pol.provider + '가 정한다. 받는 경우의 계산만 보여 준다'] : [])],
    };
  }
  function T12(a: { save_won?: number } = {}): SalarySplit {
    const inc = T1(), sp = T2();
    const saving_now = savingOrders().reduce((x, o) => x + (o.amount ?? 0), 0);   // 지금 적금으로 가는 자동이체
    // ponytail: 적금 이체가 여럿이면 첫 번째만 버튼(W1 order_id)에 붙인다. 여럿을 나눠 바꾸게 되면 목록으로 준다
    const so = savingOrders()[0];
    const save = a.save_won ?? saving_now, left = inc.monthly_income_won - sp.fixed_won - sp.variable_avg_won - save;
    const status_card: SalarySplit['status_card'] = left < 0
      ? { status: 'bad', title: '배분한 금액이 월급을 넘어요', text: `지출과 저축을 합치면 매달 ${(-left).toLocaleString('ko-KR')}원이 부족해요.` }
      : left === 0
        ? { status: 'warn', title: '남는 돈이 없어요', text: '나갈 돈·생활비·저축을 빼면 매달 남는 돈이 0원이에요.' }
        : { status: 'good', title: '배분 뒤 남는 돈이 있어요', text: `지출과 저축을 빼고 매달 ${left.toLocaleString('ko-KR')}원이 남아요.` };
    return {
      ...(inc.salary_day ? { salary_day: inc.salary_day } : {}), income_won: inc.monthly_income_won, fixed_won: sp.fixed_won, fixed_items: sp.fixed_items.map(f => ({ label: f.label, amount_won: f.amount_won })),
      living_won: sp.variable_avg_won, saving_now_won: saving_now, max_save_won: sp.surplus_won, save_won: save, left_won: left,
      ...(so ? { saving_order_id: so.order_id, saving_to_account_id: so.to_account_id!, saving_account_name: acct(so.to_account_id!).product_name } : {}),
      parts: [{ label: '나갈 돈(자동이체·대출 이자)', amount_won: sp.fixed_won }, { label: '생활비(최근 3개월 평균)', amount_won: sp.variable_avg_won }, { label: '저축', amount_won: save }, { label: '남는 돈', amount_won: left }],
      status_card,
    };
  }
  function T13(): Overview {     // 간단한 질문용: 계산 없이 지금 상태만 모은다
    const isActive = (id: string) => acct(id).status === 'active';
    const bill = p.cards.find(c => c.card_type === 'credit' && c.due_on && c.due_amount && c.due_on >= today);
    const orders = p.standing_orders.filter(o => o.status === 'active').sort((x, y) => x.next_on.localeCompare(y.next_on));
    const sal = p.transactions.filter(t => t.direction === 'in' && t.memo.includes('급여')).reduce<(typeof p.transactions)[number] | undefined>((x, t) => (!x || t.at > x.at ? t : x), undefined);
    const day = T1().salary_day;
    return {
      as_of: today,
      ...(bill?.due_on && bill.due_amount ? { card_bill: { card_id: bill.card_id, due_on: bill.due_on, amount_won: bill.due_amount } } : {}),
      loans: p.details.loan.filter(l => isActive(l.account_id)).map(l => ({ account_id: l.account_id, name: acct(l.account_id).product_name, balance_won: acct(l.account_id).balance,
        rate_pct: l.rate, next_on: l.next_payment.on, next_amount_won: l.next_payment.amount, maturity_on: l.maturity_on })),
      savings: p.details.deposit.filter(d => isActive(d.account_id)).map(d => ({ account_id: d.account_id, name: acct(d.account_id).product_name, balance_won: acct(d.account_id).balance,
        ...(d.monthly_amount && d.paid_count && d.total_count ? { monthly_won: d.monthly_amount, paid_count: d.paid_count, total_count: d.total_count } : {}), maturity_on: d.maturity_on })),
      standing_orders: orders.map(o => ({ payee: o.payee, ...(o.amount ? { amount_won: o.amount } : {}), day: o.day, next_on: o.next_on })),
      standing_total_won: orders.reduce((s, o) => s + (o.amount ?? 0), 0),
      ...(sal && day ? { salary: { day, last_on: sal.at.slice(0, 10), last_amount_won: sal.amount, next_on: nextSalary() } } : {}),
    };
  }

  // ---------- 생활 질문과 추가 질문 (2026-11-30) ----------
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const sumBal = (kind: Account['kind']) => active(kind).reduce((s, x) => s + x.balance, 0);
  // 연금저축은 55세 전엔 꺼낼 수 없어 잔액·비상금·성과급 계산에 넣지 않는다. 있으면 결과에 그 사실을 붙인다
  const lockedNote = (): { locked?: Locked } => { const won = sumBal('pension'); return won > 0 ? { locked: { won, label: '연금저축', note: `연금저축 ${won.toLocaleString('ko-KR')}원은 55세 전에는 꺼낼 수 없어서 이 계산에 넣지 않았어요.` } } : {}; };
  const spendMonthly = () => { const s = T2(); return s.fixed_won + s.variable_avg_won; };   // 한 달에 쓰는 돈(저축은 빼고)
  const installProduct = () => { const x = ref.products.find(y => y.kind === 'installment' && y.risk === 'deposit'); if (!x) throw new InputError('적금 상품이 없다'); return x; };
  const rentOrder = () => { const o = p.standing_orders.find(x => x.status === 'active' && x.payee.includes('월세')); if (!o?.amount) throw new InputError('월세 자동이체가 없다'); return o; };
  const mainLoan = () => { const ac = active('loan')[0], ld = ac && loanDetail(ac.account_id); if (!ac || !ld) throw new InputError('대출이 없다'); return { ac, ld }; };
  const monthEnd = () => addDays(addMonths(today.slice(0, 8) + '01', 1), -1);
  const recurringNames = () => new Set(p.standing_orders.filter(o => o.order_type === 'card_recurring').map(o => o.payee));

  function T14(a: { category: '구독' | '카페' | '배달'; cut_pct?: number }): HabitCut {
    const months = lastMonths(today, 4).slice(0, -1), cut = a.cut_pct ?? (a.category === '구독' ? 100 : 50);
    const by = new Map<string, { won: number; count: number }>();
    for (const t of p.transactions) if (t.direction === 'out' && t.merchant?.category === a.category && months.includes(monthOf(t.at))) {
      const x = by.get(t.merchant.name) ?? { won: 0, count: 0 };
      x.won += t.amount; x.count++; by.set(t.merchant.name, x);
    }
    const items = [...by].map(([name, x]) => ({ name, monthly_won: won(x.won / months.length), count: x.count })).sort((x, y) => y.monthly_won - x.monthly_won);
    const monthly = items.reduce((s, x) => s + x.monthly_won, 0), saved = Math.floor(monthly * cut / 100 / 100) * 100;
    const prd = installProduct(), rate = rateFor(prd, 12), interest = won(saved * rate / 100 / 12 * 78 * (1 - TAX.normal));   // 12개월 적금 단리: 회차마다 남은 개월만큼
    const cap = T2().surplus_won;
    // 줄이는 돈은 모두 카드 결제라 카드 실적도 그만큼 준다. 카드 실적 우대조건이 걸린 예적금이 있으면 기준 아래로 내려가는지 본다
    let card: HabitCut['card'];
    try {
      const c = T24(), avg = won(months.reduce((s, m) => s + cardSpend(m), 0) / months.length);
      card = { threshold_won: c.threshold_won, avg_spend_won: avg, after_won: avg - saved, below_now: avg < c.threshold_won, below_after: avg - saved < c.threshold_won, interest_won: c.interest_won };
    } catch (e) { if (!(e instanceof InputError)) throw e; }   // 카드 실적 우대조건이 없으면 비운다
    const status_card: HabitCut['status_card'] = card
      ? (card.below_after
        ? { status: 'warn', title: '카드 실적 기준 아래로 내려갈 수 있어요', text: `줄이면 최근 3개월 평균 카드 사용액이 ${card.after_won.toLocaleString('ko-KR')}원이 되어 우대 기준(${card.threshold_won.toLocaleString('ko-KR')}원)에 못 미쳐요.` }
        : { status: 'good', title: '카드 실적 기준을 유지해요', text: `줄여도 최근 3개월 평균 카드 사용액(${card.after_won.toLocaleString('ko-KR')}원)이 우대 기준(${card.threshold_won.toLocaleString('ko-KR')}원) 이상이에요.` })
      : undefined;
    return { category: a.category, months: months.length, items, monthly_won: monthly, cut_pct: cut, saved_monthly_won: saved, saved_year_won: saved * 12, interest_won: interest,
      year_total_won: saved * 12 + interest, rate_pct: rate, product_id: prd.product_id, capacity_now_won: cap, capacity_after_won: cap + saved, ...(card ? { card } : {}), ...(status_card ? { status_card } : {}) };
  }
  function T15(a: { price_won?: number; months?: number } = {}): InstallmentVsSave {
    const card = p.cards.find(c => c.card_type === 'credit' && c.installment_fee_rate);
    if (!card?.installment_fee_rate) throw new InputError('할부 수수료율이 있는 신용카드가 없다');
    const price = a.price_won ?? 1_500_000, n = a.months ?? 24, i = card.installment_fee_rate / 1200;
    const pay = Math.ceil(price * i / (1 - (1 + i) ** -n) / 10) * 10;   // 원리금 균등. 10원 단위로 올림
    const prd = installProduct(), rate = rateFor(prd, 12), j = rate / 1200;
    let m = 0, bal = 0;
    while (bal < price) { bal = bal * (1 + j) + pay; m++; }   // 할부와 같은 금액을 매달 적금에 넣으면 몇 달 뒤에 값이 모이나
    const cap = T2().surplus_won;
    const buy_on = addMonths(today, m), [buy_year, buy_month] = buy_on.split('-');
    let save_fast: InstallmentVsSave['save_fast'];   // 저축 여력이 할부금보다 크면 여력을 모두 모을 때가 더 빠르다
    if (cap > pay) {
      let k = 0, b = 0;
      while (b < price) { b = b * (1 + j) + cap; k++; }
      save_fast = { months: k, buy_on: addMonths(today, k), message: `저축 여력(월 ${cap.toLocaleString('ko-KR')}원)을 모두 모으면 ${k}개월 뒤 수수료 없이 살 수 있어요.` };
    }
    return { price_won: price, months: n, card_id: card.card_id, fee_rate_pct: card.installment_fee_rate, installment_monthly_won: pay, installment_fee_won: pay * n - price, installment_total_won: pay * n,
      save_monthly_won: pay, save_months: m, save_interest_won: won(bal - pay * m), buy_on, ...(save_fast ? { save_fast } : {}), rate_pct: rate, capacity_won: cap, burden_pct: cap > 0 ? Math.round(pay / cap * 100) : 100,
      purchase_view: {
        labels: ['지금 구매 · 할부', `${m}개월 뒤 구매`],
        notes: [`${n}개월 동안 매달 ${pay.toLocaleString('ko-KR')}원`, `${buy_year}년 ${Number(buy_month)}월 · 같은 금액을 매달 저축`],
      },
      basis: ['할부는 카드 할부 수수료율 연 ' + card.installment_fee_rate + '%로 매달 같은 금액을 낸다고 계산', '모아서 사기는 할부와 같은 금액을 매달 적금(연 ' + rate + '%, 세전)에 넣는다고 계산',
        '물건값은 고객이 넣은 값이다', '할부 수수료율은 카드사가 정하고 바뀔 수 있다'] };
  }
  function T16(a: { bonus_won?: number; prepay_won?: number; emergency_won?: number } = {}): BonusPlan {
    const bonus = a.bonus_won ?? 3_000_000;
    const loan = active('loan').map(ac => ({ ac, ld: loanDetail(ac.account_id) })).filter(x => x.ld).sort((x, y) => y.ld!.rate - x.ld!.rate)[0];
    const split = a.prepay_won != null || a.emergency_won != null;
    const loanLimit = Math.min(bonus, loan?.ac.balance ?? 0);
    const prepayAmount = split ? Math.min(a.prepay_won ?? 0, loanLimit) : loanLimit;
    const emergencyAmount = split ? Math.min(a.emergency_won ?? 0, bonus - prepayAmount) : bonus;
    const depositAmount = split ? bonus - prepayAmount - emergencyAmount : bonus;
    let prepay: BonusPlan['prepay'];
    if (loan) {
      const q = T8({ account_id: loan.ac.account_id, kind: 'prepayment', amount_won: prepayAmount });
      const saved = q.output.interest_saved ?? 0, fee = q.output.fee ?? 0;
      prepay = { account_id: loan.ac.account_id, amount_won: prepayAmount, rate_pct: loan.ld!.rate, saved_won: saved, fee_won: fee, net_won: saved - fee };
    }
    const spend = spendMonthly(), cash = sumBal('demand');
    const dep = ref.products.find(x => x.kind === 'deposit');
    if (!dep) throw new InputError('예금 상품이 없다');
    const rate = rateFor(dep, 12);
    const yearNet = (amount: number) => {   // 예금과 같은 1년 기준으로 본 상환 이득. 만기가 1년 안이면 만기까지
      if (!loan || amount <= 0) return 0;
      const q = T8({ account_id: loan.ac.account_id, kind: 'prepayment', amount_won: amount }), days = Math.max(1, daysBetween(today, loan.ld!.maturity_on));
      return won((q.output.interest_saved ?? 0) * Math.min(1, 365 / days) - (q.output.fee ?? 0));
    };
    const depositInterest = (amount: number) => won(amount * rate / 100 * (1 - TAX.normal));
    const unit = Math.min(1_000_000, loan?.ac.balance ?? 0), yearPrepay = yearNet(prepayAmount);
    return { bonus_won: bonus, ...lockedNote(), ...(prepay ? { prepay } : {}),
      ...(split ? { allocation: { prepay_won: prepayAmount, emergency_won: emergencyAmount, deposit_won: depositAmount,
        max_prepay_won: Math.min(loanLimit, bonus - emergencyAmount), max_emergency_won: bonus - prepayAmount,
        prepay_net_won: prepay?.net_won ?? 0, year_prepay_net_won: yearPrepay, year_gain_won: yearPrepay + depositInterest(depositAmount), can_prepay: prepayAmount > 0 } } : {}),
      yearly_per_million_won: { ...(unit ? { prepay: won(yearNet(unit) / unit * 1_000_000) } : {}), deposit: depositInterest(1_000_000) },
      emergency: { monthly_spend_won: spend, months_now: r1(cash / spend), months_after: r1((cash + emergencyAmount) / spend) },
      deposit: { product_id: dep.product_id, rate_pct: rate, interest_won: depositInterest(depositAmount) },
      basis: ['대출 상환은 금리가 가장 높은 대출에 갚는다고 보고, ' + (split ? '아끼는 이자는 예금과 같은 1년 치만 세고 중도상환 수수료(은행 견적)를 뺀 값' : '아끼는 이자는 대출 만기까지, 수수료는 은행 견적 기준'),
        '비상금은 통장 잔액을 한 달에 쓰는 돈(고정지출 + 최근 3개월 생활비)으로 나눈 개월 수',
        '예금은 1년 정기예금 연 ' + rate + '%의 세후 이자', split ? '상환과 비상금을 제외한 나머지를 예금에 넣는다고 계산' : '성과급 전액을 각 용도에 썼을 때의 결과를 각각 비교'] };
  }
  function T17(): InterestFlow {
    const from = addMonths(today, -12);
    // shortcut: 대출이자 출금을 적요("대출이자")로만 찾아 첫 대출에 붙인다. 대출이 여러 개면 계좌별 납입 내역 API로 바꾼다
    const paid = p.transactions.filter(t => t.direction === 'out' && t.memo.includes('대출이자') && t.at.slice(0, 10) > from).reduce((s, t) => s + t.amount, 0);
    const loans = active('loan').flatMap((ac, i) => { const ld = loanDetail(ac.account_id); return ld ? [{ account_id: ac.account_id, name: ac.product_name, balance_won: ac.balance, rate_pct: ld.rate,
      daily_won: won(ac.balance * ld.rate / 100 / 365), month_won: won(ac.balance * ld.rate / 100 / 12), paid_year_won: i ? 0 : paid }] : []; });
    const savings = [...active('installment'), ...active('deposit')].flatMap(ac => { const dd = depDetail(ac.account_id); if (!dd) return [];
      const k = dd.pref_rate_applied / 100 * (1 - TAX[dd.tax_type]);
      return [{ account_id: ac.account_id, name: ac.product_name, balance_won: ac.balance, rate_pct: dd.pref_rate_applied, daily_won: won(ac.balance * k / 365), year_won: won(ac.balance * k) }]; });
    const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
    const ld = sum(loans, x => x.daily_won), sd = sum(savings, x => x.daily_won), ly = sum(loans, x => x.paid_year_won), sy = sum(savings, x => x.year_won);
    const le = won(sum(loans, x => x.balance_won * x.rate_pct / 100));   // 앞으로 1년 낼 대출 이자(지금 잔액·금리 기준). 받는 이자와 같은 시점
    const cafe = p.transactions.filter(t => t.direction === 'out' && t.merchant?.category === '카페');
    return { loans, savings, loan_daily_won: ld, saving_daily_won: sd, net_daily_won: sd - ld, loan_year_won: ly, saving_year_won: sy, net_year_won: sy - ly,
      loan_expected_year_won: le, net_expected_year_won: sy - le,
      ...(cafe.length ? { cafe_avg_won: won(sum(cafe, t => t.amount) / cafe.length) } : {}),
      basis: ['낸 이자(loan_year_won)는 지난 12개월 통장에서 실제로 나간 대출이자', '받는 이자는 지금 예적금 잔액에 적용 금리를 1년 붙인 세후 금액(만기에 한꺼번에 들어온다)',
        '낼 이자(loan_expected_year_won)는 지금 대출 잔액에 지금 금리를 1년 붙인 금액. 받는 이자와 같은 앞으로 1년 기준이다',
        '지난 1년 실제 낸 이자와 앞으로 1년 받을 이자는 시점이 달라, 같은 기준 비교는 낼 이자(앞으로 1년)와 받는 이자로 한다', '하루 이자 = 잔액 × 금리 ÷ 365'] };
  }
  function T18(): RentShare {
    const rent = rentOrder().amount!, inc = T1().monthly_income_won, sp = T2(), prd = ref.products.find(x => x.loan_type === 'jeonse');
    if (!prd || !inc) throw new InputError('월급이나 전세대출 상품이 없다');
    const j = T10();   // 같은 집을 전세로 옮기면(가진 돈과 대출 한도로 닿는 최대 보증금) 한 달에 드는 돈
    return { rent_won: rent, income_won: inc, share_pct: r1(rent / inc * 100), fixed_won: sp.fixed_won, fixed_share_pct: r1(sp.fixed_won / inc * 100), left_after_rent_won: inc - rent,
      parts: [{ label: '월세', amount_won: rent }, { label: '그 밖의 고정지출', amount_won: sp.fixed_won - rent }, { label: '고정지출 빼고 남는 월급', amount_won: inc - sp.fixed_won }], loan_product_id: prd.product_id,
      jeonse_deposit_won: j.deposit_won, jeonse_monthly_won: j.jeonse_monthly_won, ...(j.policy ? { policy_monthly_won: j.policy.jeonse_monthly_won } : {}) };
  }
  function T19(a: { amount_won?: number } = {}): PrepayTiming {
    const { ac, ld } = mainLoan(), amount = Math.min(a.amount_won ?? ac.balance, ac.balance);
    const waived = ld.prepay_fee_waived_from && ld.prepay_fee_waived_from > today ? ld.prepay_fee_waived_from : today;
    const fee = (on: string) => T8({ account_id: ac.account_id, kind: 'prepayment', on, amount_won: amount }).output.fee ?? 0;
    const interest = (on: string) => won(amount * ld.rate / 100 * daysBetween(today, on) / 365);   // 기다리는 동안 더 내는 이자
    const dep = ref.products.find(x => x.kind === 'deposit');
    if (!dep) throw new InputError('예금 상품이 없다');
    const cash = sumBal('demand') + sumBal('deposit'), held = Math.min(amount, cash);   // 갚을 돈 중 지금 통장·예금에 있는 만큼만 예금 이자를 센다
    const prk = rateFor(dep, 12), park = (on: string) => won(held * prk / 100 * daysBetween(today, on) / 365 * (1 - TAX.normal));   // 그 돈을 그동안 예금에 두면 버는 이자(세후)
    const days = daysBetween(today, waived), n = Math.min(12, Math.max(2, Math.ceil(days / 30)));
    const points = Array.from({ length: days ? n + 1 : 1 }, (_, k) => { const on = addDays(today, Math.round(days * k / n)); return { on, fee_won: fee(on), interest_won: interest(on), parked_won: park(on) }; });
    const fee0 = fee(today), wait = interest(waived), parked = park(waived);
    return { account_id: ac.account_id, name: ac.product_name, amount_won: amount, rate_pct: ld.rate, fee_now_won: fee0, waived_on: waived, days_to_waive: days,
      interest_until_waive_won: wait, parked_rate_pct: prk, parked_interest_won: parked, net_wait_won: wait - parked, cash_won: cash,
      payable_won: held, can_prepay_full: cash >= amount,   // 지금 통장·예금으로 바로 갚을 수 있는 금액. 넘으면 상환 미리 보기(W5)가 막힌다
      now_better: wait - parked > fee0, diff_won: wait - parked - fee0, points,
      basis: ['수수료는 은행 견적 기준. 남은 기간에 비례해 줄어 ' + waived + '에 없어진다', '기다리는 동안 더 내는 이자 = 갚을 돈 × 연 ' + ld.rate + '% × 기다리는 날 ÷ 365',
        '갚을 돈 중 지금 통장·예금에 있는 만큼을 그동안 1년 정기예금 연 ' + prk + '%에 둔다고 보고 세후 이자를 뺐다. 실제 예금 기간과 금리는 다를 수 있다'] };
  }
  function T20(): MaturityPayoff {
    const sv = active('installment')[0] ?? active('deposit')[0], dd = sv && depDetail(sv.account_id);
    if (!sv || !dd) throw new InputError('예적금이 없다');
    const { ac, ld } = mainLoan(), tax = 1 - TAX[dd.tax_type];
    let payout: number, still = 0;
    if (dd.monthly_amount && dd.total_count) {   // 적금: 남은 회차까지 다 넣는다고 보고 만기에 받는 돈
      const m = dd.monthly_amount, n = dd.total_count;
      payout = won(m * n + m * dd.pref_rate_applied / 100 / 12 * n * (n + 1) / 2 * tax);
      still = m * (n - (dd.paid_count ?? 0));
    } else payout = won(sv.balance + sv.balance * dd.pref_rate_applied / 100 * daysBetween(sv.opened_on, dd.maturity_on) / 365 * tax);
    const gap_days = daysBetween(dd.maturity_on, ld.maturity_on);
    const left = (gap_days >= 0 ? payout : 0) - ac.balance;
    // 모자라면 대출 만기까지 매달 모아야 하는 돈을, 지금 넣는 적금을 뺀 저축 여력과 비교한다
    const days_to_loan = daysBetween(today, ld.maturity_on);
    const months = days_to_loan > 0 ? Math.max(1, Math.round(days_to_loan / 30.4)) : 0;
    const short_monthly = left < 0 && months > 0 ? ceilTo(-left / months, 10_000) : 0;
    const free = T2().surplus_won - (dd.monthly_amount ?? 0);
    let timing = `대출 만기까지 약 ${months}개월 남았어요`;
    if (days_to_loan < 0) timing = '대출 만기가 지났어요';
    else if (days_to_loan === 0) timing = '오늘이 대출 만기예요';
    else if (gap_days < 0) timing = '예·적금 만기금이 대출 만기보다 늦게 들어와요';
    const outcome = left < 0
      ? { label: '대출 만기에 모자라는 돈', amount_won: -left, detail: timing }
      : { label: '대출을 갚고 남는 돈', amount_won: left, detail: '예·적금 만기금으로 대출을 다 갚을 수 있어요' };
    const monthly_plan = left < 0 && months > 0 ? {
      needed_won: short_monthly,
      capacity_won: free,
      labels: ['매달 더 모을 돈', free < 0 ? '지금 예산도 매달 부족' : '지금 더 모을 수 있는 돈'],
      capacity_display_won: Math.abs(free),
      budget_message: short_monthly > free
        ? `기존 적금도 유지하려면 지금 예산에서 매달 ${(short_monthly - free).toLocaleString('ko-KR')}원을 더 마련해야 해요.`
        : '지금 예산 안에서 이 금액을 더 모을 수 있어요.',
    } : undefined;
    const events = [{ on: dd.maturity_on, label: sv.product_name + ' 만기', amount_won: payout }, { on: ld.maturity_on, label: ac.product_name + ' 만기 상환', amount_won: -ac.balance }].sort((x, y) => x.on.localeCompare(y.on));
    return { saving: { account_id: sv.account_id, name: sv.product_name, maturity_on: dd.maturity_on, payout_won: payout, still_to_pay_won: still },
      loan: { account_id: ac.account_id, name: ac.product_name, maturity_on: ld.maturity_on, balance_won: ac.balance },
      gap_days, left_won: left, enough: left >= 0, events, outcome, monthly_plan,
      months_to_loan: months, short_monthly_won: short_monthly, free_capacity_won: free, within_capacity: left >= 0 || (months > 0 && short_monthly <= free),
      basis: ['적금은 남은 회차를 모두 넣고 지금 적용 금리로 만기까지 둔다고 계산(세후)', '대출은 만기에 한꺼번에 갚는 금액(지금 잔액)', '금리가 바뀌면 숫자도 바뀐다',
        '대출 만기보다 늦게 들어오는 예·적금 만기금은 상환에 쓸 수 있는 돈에서 뺐다',
        '모자라는 돈은 대출 만기까지 매달 나눠 모은다고 보고, 저축 여력(월급 − 고정지출 − 생활비)에서 지금 넣는 적금을 뺀 금액과 비교한다'] };
  }
  function T21(a: { target_months?: number } = {}): EmergencyFund {
    const spend = spendMonthly(), d = sumBal('demand'), dp = sumBal('deposit'), ins = sumBal('installment'), t = a.target_months ?? 6;
    const target = spend * t, now = d + dp, short = Math.max(0, target - now);   // now = 바로 쓸 수 있는 돈(통장 + 예금). 적금은 해지해야 쓸 수 있어 빼고 따로 보인다
    const nowText = `바로 쓸 수 있는 통장·예금 ${now.toLocaleString('ko-KR')}원은 ${r1(now / spend)}개월치예요.`;
    const insText = ins ? ` 적금 ${ins.toLocaleString('ko-KR')}원은 해지해야 쓸 수 있고, 해지하면 모두 ${r1((now + ins) / spend)}개월치예요.` : '';
    const status_card: EmergencyFund['status_card'] = short > 0
      ? { status: 'warn', title: '목표에 못 미쳐요', text: `${nowText} 목표 ${t}개월치까지 ${short.toLocaleString('ko-KR')}원이 더 필요해요.${insText}` }
      : { status: 'good', title: '목표를 채웠어요', text: `${nowText} 적금을 깨지 않고 목표 ${t}개월치 이상 버틸 수 있어요.` };
    return { monthly_spend_won: spend, demand_won: d, deposit_won: dp, installment_won: ins, immediate_won: now, months_demand: r1(d / spend), months_liquid: r1(now / spend), months_all: r1((now + ins) / spend),
      target_months: t, target_won: target, short_won: short, monthly_to_target_won: ceilTo(short / 12, 10_000), status_card, ...lockedNote() };
  }
  // 금융사별 잔액 합계. 고객이 '너'·'여기'라고 부르면 iM뱅크다(분류기도 그렇게 넘기지만 여기서 한 번 더 받는다)
  function T27(a: { orgs?: string } = {}): BalanceSum {
    const IM = 'iM뱅크', norm = (s: string) => s.toLowerCase().replace(/\s/g, '');
    const alias = /^(im|im뱅크|아이엠|아이엠뱅크|대구은행|dgb|dgb대구은행|너|니|너희|니네|너네|너희은행|여기|이은행|이앱)$/;
    const asked = [...new Set((a.orgs ?? '').split(/[,，、]/).map(s => s.trim()).filter(Boolean).map(s => (alias.test(norm(s)) ? IM : s)))];
    type Org = BalanceSum['orgs'][number];
    const groups = new Map<string, Org>(), add = (org: string, via: Org['via'], acc: Account) => {
      if (acc.status !== 'active' || acc.kind === 'pension') return;
      const g = groups.get(org) ?? { org_name: org, via, saving_won: 0, usable_won: 0, loan_won: 0, accounts: [] };
      if (acc.kind === 'loan') g.loan_won += acc.balance; else { g.saving_won += acc.balance; if (acc.kind === 'demand') g.usable_won += acc.balance; }
      g.accounts.push({ name: acc.product_name, kind: acc.kind, balance_won: acc.balance }); groups.set(org, g);
    };
    p.accounts.forEach(x => add(IM, 'own', x));
    (p.mydata?.accounts ?? []).forEach(x => add(x.org_name, 'mydata', x));
    const sectorOf = (org: string) => (org === IM ? '은행' : p.mydata?.accounts.find(x => x.org_name === org)?.sector ?? (/카드$/.test(org) ? '카드' : '은행'));
    const same = (want: string, org: string) => {   // '우리'는 우리은행, '신한은행'은 신한카드가 아니다
      const w = norm(want), o = norm(org), stem = (s: string) => s.replace(/(은행|뱅크|카드|bank)$/, '');
      if (w === o) return true;
      if (stem(w) !== stem(o)) return false;
      return !/(은행|카드)$/.test(w) || (w.endsWith('은행') ? sectorOf(org) === '은행' : sectorOf(org) === '카드');
    };
    const orgs = asked.length ? asked.flatMap(w => [...groups.values()].filter(g => same(w, g.org_name))) : [...groups.values()];
    const missing: BalanceSum['missing'] = asked.filter(w => !orgs.some(g => same(w, g.org_name))).map(w => {
      const f = (p.mydata?.fetched ?? []).find(x => same(w, x.org_name));
      return { org_name: f?.org_name ?? w, reason: !f ? 'no_account' : f.status === 'not_linked' ? 'not_linked' : 'failed' };
    });
    const tot = (k: 'saving_won' | 'usable_won' | 'loan_won') => orgs.reduce((s, g) => s + g[k], 0);
    const saving = tot('saving_won'), usable = tot('usable_won'), loan = tot('loan_won'), w = (n: number) => n.toLocaleString('ko-KR') + '원';
    const names = orgs.map(g => g.org_name).join('·');
    const miss = missing.map(m => m.reason === 'no_account' ? `${m.org_name}에는 연결된 계좌가 없어요. 마이데이터로 연결하면 함께 볼 수 있어요.`
      : m.reason === 'not_linked' ? `${m.org_name}는 마이데이터 연결을 하지 않아 빠졌어요.` : `${m.org_name}는 지금 조회하지 못해 빠졌어요.`).join(' ');
    const status_card: BalanceSum['status_card'] = !orgs.length
      ? { status: 'warn', title: '보여 드릴 계좌가 없어요', text: miss }
      : { status: 'info', title: `${asked.length ? names : '연결된 모든 금융사'} ${!saving && loan ? `대출 ${w(loan)}` : `예금 합계 ${w(saving)}`}`,
          text: `바로 쓸 수 있는 입출금 ${w(usable)}, 예금·적금까지 ${w(saving)}이에요.${loan ? ` 갚아야 할 대출은 ${w(loan)} 남아 있어요.` : ''}${miss ? ' ' + miss : ''}` };
    return { asked, orgs, missing, saving_won: saving, usable_won: usable, loan_won: loan, status_card,
      basis: [`iM뱅크 잔액은 ${today} 기준, 다른 금융사는 마이데이터로 조회한 값이다`, '예금 합계 = 입출금 + 정기예금 + 적금, 대출은 남은 원금이다'],
      ...(orgs.some(g => g.via === 'own') ? lockedNote() : {}) };
  }
  function T22(a: { day?: number; order_id?: string; daily_spend_won?: number } = {}): DebitDayMove {
    const o = a.order_id ? p.standing_orders.find(x => x.order_id === a.order_id && x.status === 'active') : rentOrder();
    if (!o?.amount || o.order_type === 'card_recurring') throw new InputError('order_id: 날짜를 옮길 수 있는 자동이체가 아니다');
    const inc = T1(), sal = inc.salary_day ?? 25, to = a.day ?? Math.min(28, sal + 1);
    const daily = a.daily_spend_won ?? T5().usual_daily_won, until = addDays(today, 40);   // 기본은 평소(최근 3개월) 속도
    const salary_on = nextDay(today, sal), debit_before_on = nextTransferOn(today, o), debit_after_on = nextTransferOn(today, o, to);
    const flows: { on: string; won: number }[] = [];
    const repeat = (into: typeof flows, from: string, w: number) => { for (let d = from; d <= until; d = addMonths(d, 1)) if (d > today) into.push({ on: d, won: w }); };
    for (const x of p.standing_orders) if (x !== o && x.status === 'active' && x.order_type !== 'card_recurring' && x.amount) repeat(flows, x.next_on, -x.amount);
    for (const l of p.details.loan) repeat(flows, l.next_payment.on, -l.next_payment.amount);
    for (const c of p.cards) if (c.due_on && c.due_amount && c.due_on > today && c.due_on <= until) flows.push({ on: c.due_on, won: -c.due_amount });
    repeat(flows, salary_on, inc.monthly_income_won);
    const run = (on: string) => {
      const f = [...flows];
      repeat(f, on, -o.amount!);
      let bal = sumBal('demand'), min = bal, minOn = today, short: string | undefined;
      const points = [{ on: today, balance_won: bal }];
      for (let d = addDays(today, 1); d <= until; d = addDays(d, 1)) {
        bal += f.filter(x => x.on === d).reduce((s, x) => s + x.won, 0) - daily;
        points.push({ on: d, balance_won: bal });
        if (bal < min) { min = bal; minOn = d; }
        if (bal < 0 && !short) short = d;
      }
      return { points, min, minOn, short };
    };
    const b = run(debit_before_on), af = run(debit_after_on), gain = af.min - b.min;
    const md = (s: string) => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`;
    // 처음 모자라는 날과 가장 많이 모자라는 날이 다르면 둘을 나눠 말한다
    const shortText = !af.short ? '' : af.short === af.minOn ? `${md(af.minOn)}에 ${(-af.min).toLocaleString('ko-KR')}원이 부족해요.`
      : `${md(af.short!)}부터 잔액이 부족해지고, ${md(af.minOn)}에 최대 ${(-af.min).toLocaleString('ko-KR')}원이 부족해요.`;
    const status_card: DebitDayMove['status_card'] = af.min < 0
      ? { status: 'bad', title: '옮겨도 잔액이 모자라요', text: `${gain > 0 ? `최저 잔액은 ${gain.toLocaleString('ko-KR')}원 늘지만 ` : gain < 0 ? `최저 잔액이 ${(-gain).toLocaleString('ko-KR')}원 줄어 ` : ''}${shortText}` }
      : b.min < 0
        ? { status: 'good', title: '옮기면 잔액 부족이 없어져요', text: `최저 잔액이 ${gain.toLocaleString('ko-KR')}원 늘어 0원 아래로 내려가지 않아요.` }
        : gain > 0
          ? { status: 'good', title: '옮기면 최저 잔액이 늘어나요', text: `기존보다 최저 잔액이 ${gain.toLocaleString('ko-KR')}원 늘어요.` }
          : gain < 0
            ? { status: 'warn', title: '옮기면 최저 잔액이 줄어들어요', text: `기존보다 최저 잔액이 ${(-gain).toLocaleString('ko-KR')}원 줄어요.` }
            : { status: 'info', title: '옮겨도 최저 잔액이 같아요', text: '지금도, 옮겨도 잔액이 모자라지 않아요.' };
    return { order_id: o.order_id, payee: o.payee, amount_won: o.amount, from_day: o.day, day: to, salary_day: sal, daily_spend_won: daily,
      salary_on, debit_before_on, debit_after_on,
      points_before: b.points, points_after: af.points, min_before_won: b.min, min_before_on: b.minOn, min_after_won: af.min, min_after_on: af.minOn, gain_won: gain,
      short_before_won: Math.max(0, -b.min), short_after_won: Math.max(0, -af.min), status_card,
      ...(b.short ? { short_before_on: b.short } : {}), ...(af.short ? { short_after_on: af.short } : {}) };
  }
  function T24(): CardTarget {
    for (const d of p.details.deposit) {
      const ac = acct(d.account_id), c = product(ac.product_id)?.pref_conditions.find(x => x.rule.type === 'card_spend');
      if (!c || ac.status !== 'active') continue;
      const th = c.rule.threshold ?? 0, w = c.rule.window ?? { months: 1, required: 1 }, now = monthOf(today), spent = cardSpend(now);
      const before = lastMonths(today, w.months).filter(m => m !== now && cardSpend(m) >= th).length;
      const met = before + (spent >= th ? 1 : 0) >= w.required;
      const interest = d.monthly_amount && d.total_count ? d.monthly_amount * c.rate_add / 100 / 12 * d.total_count * (d.total_count + 1) / 2 * (1 - TAX[d.tax_type]) : ac.balance * c.rate_add / 100;
      return { account_id: ac.account_id, condition_id: c.condition_id, label: c.label, threshold_won: th, spent_won: spent, remaining_won: Math.max(0, th - spent), deadline_on: monthEnd(),
        days_left: daysBetween(today, monthEnd()), window_months: w.months, required: w.required, months_met_before: before, met_now: met, counts: !met && before + 1 >= w.required,
        rate_add: c.rate_add, interest_won: won(interest) };
    }
    throw new InputError('카드 실적 우대조건이 있는 예적금이 없다');
  }

  // 시장금리가 rate_change_pct만큼 바뀐다고 가정하고(G1) iM 계좌와 마이데이터 계좌의 이자를 다음 달부터 월별로 굴린다.
  // 수시입출금은 바로, 정기예금·적금은 만기 뒤 같은 금리 + 변동 폭으로 다시 맡길 때부터, 변동금리 대출은 금리 변경일이 든 달부터 바뀐다. 고정금리 대출은 그대로다.
  // shortcut: 잔액은 그대로 둔다(적금만 매달 납입을 더한다). 할부 원금 상환은 반영하지 않는다
  const DEMAND_RATE = 0.1;   // 가정: iM 수시입출금 금리(데이터에 없음)
  function T25(a: { rate_change_pct?: number; extra_won?: number; deposit_to?: 'iM' | 'other'; months?: number; include_mydata?: boolean } = {}): RateChange {
    // 변동 폭을 말하지 않으면('이번 금리 변동') 오늘까지 발표된 금리 변동 중 가장 최근 것을 쓴다. 넣은 폭이 그 발표와 같아도 출처를 밝힌다(화면 슬라이더가 발표 값으로 시작할 때)
    const latest = [...(ref.rate_notices ?? [])].filter(n => n.announced_on <= today).sort((x, y) => y.announced_on.localeCompare(x.announced_on))[0];
    const notice = a.rate_change_pct == null || a.rate_change_pct === latest?.change_pct ? latest : undefined;
    const d = a.rate_change_pct ?? notice?.change_pct ?? 0.25, months = a.months ?? 12, extra = a.extra_won ?? 0, withMd = a.include_mydata ?? true;
    const start = addMonths(today.slice(0, 8) + '01', 1), end = addMonths(start, months);
    const md = withMd ? p.mydata : undefined;
    type Row = { id: string; name: string; org: string; via: 'own' | 'mydata'; sector: string; kind: 'deposit' | 'loan'; type: 'demand' | 'fixed' | 'variable'; bal: number; rate: number;
      tax: number; mat?: string; monthly?: number; left?: number; reset?: string };
    const rows: Row[] = [];
    const own = (x: Account) => x.status === 'active';
    for (const x of p.accounts.filter(own)) {
      const base = { id: x.account_id, name: x.product_name, org: 'iM뱅크', via: 'own' as const, sector: '은행', bal: x.balance };
      if (x.kind === 'demand') rows.push({ ...base, kind: 'deposit', type: 'demand', rate: DEMAND_RATE, tax: TAX.normal });
      else if (x.kind === 'loan') { const ld = loanDetail(x.account_id); if (ld) rows.push({ ...base, kind: 'loan', type: ld.rate_type, rate: ld.rate, tax: 0, reset: ld.rate_reset?.next_on }); }
      else { const dd = depDetail(x.account_id); if (dd) rows.push({ ...base, kind: 'deposit', type: 'fixed', rate: dd.pref_rate_applied, tax: TAX[dd.tax_type], mat: dd.maturity_on,
        monthly: dd.monthly_amount, left: (dd.total_count ?? 0) - (dd.paid_count ?? 0) }); }
    }
    for (const x of md?.accounts.filter(own) ?? []) {
      const base = { id: x.account_id, name: x.product_name, org: x.org_name, via: 'mydata' as const, sector: x.sector, bal: x.balance };
      if (x.kind === 'demand') rows.push({ ...base, kind: 'deposit', type: 'demand', rate: x.rate_pct ?? DEMAND_RATE, tax: TAX.normal });
      else if (x.kind === 'loan') { const ld = md!.details.loan.find(y => y.account_id === x.account_id); if (ld) rows.push({ ...base, kind: 'loan', type: ld.rate_type, rate: ld.rate, tax: 0, reset: ld.rate_reset?.next_on }); }
      else { const dd = md!.details.deposit.find(y => y.account_id === x.account_id); if (dd) rows.push({ ...base, kind: 'deposit', type: 'fixed', rate: dd.pref_rate_applied, tax: TAX[dd.tax_type], mat: dd.maturity_on,
        monthly: dd.monthly_amount, left: (dd.total_count ?? 0) - (dd.paid_count ?? 0) }); }
    }
    const demands = rows.filter(r => r.type === 'demand');
    const target = (a.deposit_to === 'other' && demands.find(r => r.via === 'mydata')) || demands.find(r => r.via === 'own') || demands[0];
    // 변동금리 대출의 첫 변경일: 다음 변경일에서 주기만큼 더해 계산 시작일 이후로 맞춘다
    const resetOn = (r: Row) => { let on = r.reset ?? start; const m = [...p.details.loan, ...(md?.details.loan ?? [])].find(l => l.account_id === r.id)?.rate_reset?.months ?? 12; while (on < start) on = addMonths(on, m); return on; };
    const changesOn = (r: Row) => r.type === 'demand' ? start : r.type === 'variable' ? resetOn(r) : r.kind === 'deposit' ? r.mat : undefined;
    const rateAt = (r: Row, on: string, dd: number) => {
      if (r.type === 'demand') return Math.max(0, r.rate + dd);
      if (r.type === 'variable') return monthOf(on) >= monthOf(resetOn(r)) ? Math.max(0, r.rate + dd) : r.rate;
      if (r.kind === 'deposit' && r.mat && on > r.mat) return Math.max(0, r.rate + dd);   // 만기 뒤 다시 맡긴다고 가정
      return r.rate;
    };
    const monthInterest = (r: Row, bal: number, rate: number) => bal * rate / 100 / 12 * (r.kind === 'deposit' ? 1 - r.tax : 1);
    const run = (dd: number, add: number) => {
      const bal = new Map(rows.map(r => [r.id, r.bal + (r === target ? add : 0)])), left = new Map(rows.map(r => [r.id, r.left ?? 0]));
      return Array.from({ length: months }, (_, i) => {
        const on = addMonths(start, i);
        let got = 0, paid = 0;
        for (const r of rows) {
          const v = monthInterest(r, bal.get(r.id)!, rateAt(r, on, dd));
          if (r.kind === 'deposit') got += v; else paid += v;
          if (r.monthly && left.get(r.id)! > 0 && (!r.mat || on <= r.mat)) { bal.set(r.id, bal.get(r.id)! + r.monthly); left.set(r.id, left.get(r.id)! - 1); }
        }
        return { month: i + 1, on, got: won(got), paid: won(paid) };
      });
    };
    const chg = run(d, extra), base = run(0, extra), noExtra = run(d, 0);
    const sum = (xs: { got: number; paid: number }[], k: 'got' | 'paid') => xs.reduce((s, x) => s + x[k], 0);
    const got = sum(chg, 'got'), paid = sum(chg, 'paid'), bGot = sum(base, 'got'), bPaid = sum(base, 'paid');
    const md2 = (s: string) => (s.slice(0, 4) !== today.slice(0, 4) ? s.slice(0, 4) + '년 ' : '') + `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`;
    const accounts: RateChange['accounts'] = rows.map(r => {
      const on = changesOn(r), bal = r.bal + (r === target ? extra : 0);
      const after = on ? Math.max(0, r.rate + d) : r.rate;   // 바뀌는 날 이후의 금리
      const now = won(monthInterest(r, bal, r.rate)), next = won(monthInterest(r, bal, after));
      const note = r.type === 'demand' ? '수시입출금: 은행 고시 금리가 같은 폭으로 바로 바뀐다고 가정'
        : r.type === 'variable' ? `변동금리: ${md2(on!)} 금리 변경일부터 반영`
        : r.kind === 'deposit' ? `고정금리: 만기(${md2(r.mat!)})까지 가입 금리 유지, 다시 맡기면 바뀐다고 가정`
        : '고정금리 대출: 금리가 바뀌지 않음';
      const kindWord = r.type === 'demand' ? '수시입출금, 바로' : r.type === 'variable' ? `변동, ${md2(on!)}부터` : r.kind === 'deposit' ? '고정, 만기 뒤' : '고정, 그대로';
      return { account_id: r.id, label: `${r.name.replace('(가상)', '')} (${kindWord})`, name: r.name, org_name: r.org, via: r.via, sector: r.sector, kind: r.kind, rate_type: r.type, balance_won: bal, rate_now_pct: r.rate,
        rate_after_pct: Math.round(after * 100) / 100, ...(on ? { changes_on: on } : {}), monthly_now_won: now, monthly_after_won: next, monthly_diff_won: next - now, effect_won: r.kind === 'deposit' ? next - now : now - next, note };   // effect_won: 받는 이자 − 내는 이자에 더해지는 한 달 금액
    });
    const changing = accounts.filter(x => x.changes_on && x.rate_type !== 'demand' && x.changes_on < end).sort((x, y) => x.changes_on!.localeCompare(y.changes_on!));
    const way = (n: number) => (n > 0 ? '늘어남' : n < 0 ? '줄어듦' : '변동 없음');
    const events = changing.map(x => ({ on: x.changes_on!, amount_won: Math.abs(x.monthly_diff_won),
      label: x.kind === 'loan' ? `${x.org_name} 대출 금리 변경 · 내는 이자 ${way(x.monthly_diff_won)}` : `${x.org_name} 예금 만기 · 다시 맡기면 받는 이자 ${way(x.monthly_diff_won)}` }));
    const firstLoan = changing.find(x => x.kind === 'loan');
    const diff = (got - paid) - (bGot - bPaid), gd = got - bGot, pd = paid - bPaid;
    const dTxt = (d > 0 ? '+' : '') + d + '%p', fmt = (n: number) => Math.abs(n).toLocaleString('ko-KR') + '원';
    const when = firstLoan ? `대출 이자는 ${md2(firstLoan.changes_on!)}부터 바뀌고` : '대출 이자는 그대로이고';
    const unchecked = (md?.fetched ?? []).filter(f => f.status !== 'ok').map(f => ({ org_name: f.org_name, status: f.status }));
    const missing = unchecked.length ? ` ${unchecked.map(x => x.org_name).join(', ')}는 ${unchecked.every(x => x.status === 'not_linked') ? '연결하지 않아' : '조회하지 못해'} 계산에서 빠졌어요.` : '';
    // 결론은 '받는 이자 − 내는 이자' 식 대신 고객에게 무슨 뜻인지(더 나가요·덜 받아요·더 받아요·덜 나가요)로 말하고, 설명에 받는 이자·내는 이자 변화를 따로 적는다
    const both = `받는 이자는 ${gd ? fmt(gd) + (gd > 0 ? ' 늘고' : ' 줄고') : '그대로이고'}, 내는 이자는 ${pd ? fmt(pd) + (pd > 0 ? ' 늘어요' : ' 줄어요') : '그대로예요'}.`;
    const assume = notice ? `${notice.source} 발표(${md2(notice.announced_on)}, ${dTxt}) 적용` : `금리 ${dTxt} 가정`;
    const status_card: RateChange['status_card'] = d === 0
      ? { status: 'info', title: '금리 변동 폭이 0이에요', text: '변동 폭을 바꾸면 계좌마다 언제 얼마나 바뀌는지 다시 계산해요.' + missing }
      : diff < 0 ? { status: 'warn', title: `${months}개월 동안 이자로 ${fmt(diff)} ${pd > 0 && pd >= -gd ? '더 나가요' : '덜 받아요'}`, text: `${assume}. ${both} ${when}, 예금은 만기 뒤 다시 맡길 때부터 바뀌어요.${missing}` }
      : diff > 0 ? { status: 'good', title: `${months}개월 동안 이자로 ${fmt(diff)} ${gd > 0 && gd >= -pd ? '더 받아요' : '덜 나가요'}`, text: `${assume}. ${both} ${when}, 예금은 만기 뒤 다시 맡길 때부터 바뀌어요.${missing}` }
      : { status: 'info', title: `${months}개월 동안 이자는 그대로예요`, text: `${assume}에서도 계산 기간 안에 바뀌는 계좌가 없어요.${missing}` };
    return {
      rate_change_pct: d, months, start_on: start, extra_won: extra, deposit_to: target?.via === 'mydata' ? 'other' : 'iM', deposit_to_name: target?.name ?? '', include_mydata: withMd,
      accounts, first_month: { on: start, got_won: chg[0].got, paid_won: chg[0].paid, net_won: chg[0].got - chg[0].paid, got_diff_won: chg[0].got - base[0].got, paid_diff_won: chg[0].paid - base[0].paid },
      got_won: got, paid_won: paid, net_won: got - paid, base_net_won: bGot - bPaid, diff_won: diff, got_diff_won: got - bGot, paid_diff_won: paid - bPaid,
      extra_gain_won: got - sum(noExtra, 'got'),
      curve: chg.map((x, i) => ({ month: x.month, on: x.on, net_won: x.got - x.paid, base_net_won: base[i].got - base[i].paid })),
      events, next_change_on: firstLoan?.changes_on ?? events[0]?.on ?? start,
      own_count: rows.filter(r => r.via === 'own').length, mydata_count: rows.filter(r => r.via === 'mydata').length,
      variable_loan_count: rows.filter(r => r.type === 'variable').length, maturing_count: rows.filter(r => r.mat && r.mat <= addMonths(today, 6)).length,
      unchecked, status_card,
      ...(notice ? { rate_source: { title: notice.title, source: notice.source, announced_on: notice.announced_on, effective_on: notice.effective_on, source_url: notice.source_url } } : {}),
      basis: [notice ? `금리 변동 폭은 ${notice.source} 발표 '${notice.title}'(${notice.announced_on})의 ${dTxt}를 썼다. 기준금리가 바뀌어도 예금·대출 금리가 같은 폭으로 바뀐다는 보장은 없어 같은 폭을 가정했다` : '금리 변동 폭은 고객이 넣는 가정값이다. 기준금리가 바뀌어도 예금·대출 금리가 같은 폭으로 바뀐다는 보장은 없다',
        '수시입출금은 다음 달부터, 정기예금·적금은 만기 뒤 같은 금리 + 변동 폭으로 다시 맡길 때부터, 변동금리 대출은 금리 변경일이 든 달부터 바뀐다. 고정금리 대출은 그대로다',
        '한 달 이자 = 잔액 × 금리 ÷ 12. 예금 이자는 세후, 잔액은 그대로(적금만 매달 납입 반영)',
        `iM 수시입출금 금리는 연 ${DEMAND_RATE}%로 가정했다`,
        ...(withMd ? ['다른 금융사 계좌는 마이데이터로 조회한 값이다(조회 전용). 조회하지 못한 곳은 계산에서 빠진다'] : ['iM뱅크 계좌만 계산했다'])],
    };
  }

  // ---------- 버튼 도구 (미리 보기까지만) ----------
  const preview = (tool: string, auth: 0 | 1 | 2, input: object, fields: Preview['fields'], reason?: string): Preview =>
    ({ tool, status: reason ? 'blocked' : 'needs_approval', auth, input: { ...input }, fields, ...(reason ? { reason } : {}) });
  function T11(a: { product_id?: string; income_won?: number; deposit_won?: number; existing_debt_won?: number } = {}): Prequal {
    const prd = product(a.product_id) ?? ref.products.find(x => x.loan_type === 'jeonse');
    if (!prd || prd.kind !== 'loan') throw new InputError('product_id: 여신 상품이 아니다');
    const base = prequalBase(), income = a.income_won ?? base.income, debt = a.existing_debt_won ?? base.debt;
    return once('T11:' + JSON.stringify([prd.product_id, income, a.deposit_won, debt]), () => {
      const { limit, rate } = loanTerms(prd, a.deposit_won ?? 150_000_000, income, debt);
      return { input: { product_id: prd.product_id, income, ...(a.deposit_won ? { deposit: a.deposit_won } : {}), existing_debt: debt },
        output: { limit, rate, valid_until: addDays(today, 30) } };
    });
  }
  function W1(a: { monthly_won: number; day?: number; to_account_id?: string; order_id?: string }): Preview {
    // 기존 이체 변경: order_id로, 없으면 같은 적금 계좌로 가는 이체로 찾는다
    const order = a.order_id ? p.standing_orders.find(o => o.order_id === a.order_id && o.status === 'active')
      : a.to_account_id ? savingOrders().find(o => o.to_account_id === a.to_account_id) : undefined;
    if (a.order_id && !order) return preview('W1', 2, a, [], '변경할 자동이체가 없다');
    const day = a.day ?? order?.day ?? Math.min(28, (T1().salary_day ?? 25) + 1);
    const from = order ? acct(order.account_id) : active('demand')[0];
    const toId = a.to_account_id ?? order?.to_account_id;
    const to = toId ? acct(toId).product_name : (order?.payee ?? '새 적금');
    const firstOn = order ? nextTransferOn(today, order, day) : nextDay(today, day);
    // 새 저축 이체나 저축 이체 증액은 여력 안에서만. 월세 같은 고정지출 이체(받는 계좌 없음)의 날짜 변경은 막지 않는다
    const saving = !order || !!order.to_account_id, room = savingRoom(order);
    const blocked = saving && a.monthly_won > (order?.amount ?? 0) && a.monthly_won > room
      ? `현재 월 저축 여력(${Math.max(0, room).toLocaleString('ko-KR')}원)을 넘어 자동이체를 실행할 수 없어요. 금액을 줄이거나 기간을 조정해 주세요.` : undefined;
    return preview('W1', 2, a, [{ label: '구분', value: order ? '기존 자동이체 변경' : '새 자동이체 등록' }, { label: '보내는 계좌', value: from?.product_name ?? '' }, { label: '받는 곳', value: to },
      ...(order?.amount && order.amount !== a.monthly_won ? [{ label: '지금 매달', value: order.amount, unit: 'won' as const }] : []), { label: '매달', value: a.monthly_won, unit: 'won' },
      { label: '이체일', value: day }, { label: '첫 이체일', value: firstOn, unit: 'date' }], blocked);
  }
  function W2(a: { kind: 'date' | 'balance_below' | 'spend_over' | 'window_open'; on?: string; threshold_won?: number; policy_id?: string }): Preview {
    const need = a.kind === 'date' ? a.on : a.kind === 'balance_below' ? a.threshold_won ?? T3({ until: addDays(today, 31) }).items[0]?.amount_won : a.kind === 'spend_over' ? a.threshold_won : a.policy_id;   // 잔액 기준을 비우면 한 달 안에 다음에 나갈 돈
    const label = { date: '알릴 날짜', balance_below: '이 잔액 아래로 내려가면', spend_over: '이번 달 생활비가 이 금액을 넘으면', window_open: '모집 시작 알림' }[a.kind];
    return preview('W2', 0, a, [{ label, value: need ?? '', ...(a.kind === 'balance_below' || a.kind === 'spend_over' ? { unit: 'won' as const } : a.kind === 'date' ? { unit: 'date' as const } : {}) }],
      need === undefined ? label + ' 값이 없다' : undefined);
  }
  function W3(a: { product_id: string; monthly_won: number; term_months: number }): Preview {
    const prd = product(a.product_id);
    if (!prd) throw new InputError('product_id: 없는 상품');
    const rate = rateFor(prd, a.term_months), n = a.term_months;
    const payout = a.monthly_won * n + a.monthly_won * rate / 100 / 12 * n * (n + 1) / 2 * (1 - TAX.normal);
    const blocked = prd.risk === 'invest' ? '투자성 상품은 투자성향 확인 절차로 넘긴다 (G4)' : prd.kind !== 'installment' ? '적금 상품이 아니다' : undefined;
    return {
      ...preview('W3', 1, a, [{ label: '상품', value: prd.name }, { label: '금리', value: rate, unit: 'pct' }, { label: '월 납입액', value: a.monthly_won, unit: 'won' },
        { label: '기간(개월)', value: n }, { label: '만기 예상 수령액(세후)', value: won(payout), unit: 'won' },
        { label: '다음 단계', value: '약관·상품설명서 확인 후 가입' }], blocked),
      ...(blocked ? {} : { screen_id: 'installment_apply' }),
    };
  }
  function W4(a: { account_id: string }): Preview {
    const q = T8({ account_id: a.account_id, kind: 'early_termination' });
    return preview('W4', 2, a, [{ label: '지금 해지하면 받는 돈', value: q.output.payout ?? 0, unit: 'won' }, { label: '만기까지 두면', value: q.output.payout_at_maturity ?? 0, unit: 'won' },
      { label: '잃는 이자', value: (q.output.payout_at_maturity ?? 0) - (q.output.payout ?? 0), unit: 'won' }]);
  }
  function W5(a: { account_id: string; amount_won: number }): Preview {
    const q = T8({ account_id: a.account_id, kind: 'prepayment', amount_won: a.amount_won }), amount = q.input.amount ?? a.amount_won, bal = acct(a.account_id).balance;
    const cash = sumBal('demand') + sumBal('deposit');   // 바로 쓸 수 있는 돈
    // 적금을 깨서 갚는 계획(compare_break_vs_keep)의 상환액이면 그 적금 해지금까지 재원으로 본다
    // ponytail: 계획을 상환액이 해지금(대출 잔액 이내)과 같은지로 알아본다. 버튼이 재원 계좌를 넘기게 되면 그 값으로 바꾼다
    const fund = amount > cash ? active('installment').find(x => Math.min(T8({ account_id: x.account_id, kind: 'early_termination' }).output.payout ?? 0, bal) === amount) : undefined;
    const blocked = amount > cash && !fund
      ? `현재 입출금·예금 잔액(${cash.toLocaleString('ko-KR')}원)보다 큰 금액은 바로 상환할 수 없어요. 상환 금액을 보유 잔액 안으로 낮춰 주세요.` : undefined;
    return preview('W5', 2, a, [{ label: '상환 금액', value: amount, unit: 'won' }, ...(fund ? [{ label: '상환 재원', value: fund.product_name + ' 해지금 포함(해지 먼저)' }] : []),
      { label: '중도상환수수료', value: q.output.fee ?? 0, unit: 'won' },
      { label: '줄어드는 이자', value: q.output.interest_saved ?? 0, unit: 'won' }, { label: '상환 뒤 대출 잔액', value: bal - amount, unit: 'won' }], blocked);
  }
  function W6(a: { product_id: string; prequal_ref?: string }): Handoff {
    if (!product(a.product_id)) throw new InputError('product_id: 없는 상품');
    return { screen_id: 'loan_apply', params: { product_id: a.product_id, ...(a.prequal_ref ? { prequal_ref: a.prequal_ref } : {}) }, auth: 1 };
  }
  function W7(a: { screen_id: string; keyword?: string; from?: string; to?: string; account_id?: string }): Handoff {
    const sc = ref.screens.find(x => x.screen_id === a.screen_id);
    if (!sc) throw new InputError('screen_id: 없는 화면 ' + a.screen_id);
    if (a.account_id) acct(a.account_id);
    const params: Record<string, string> = {};
    for (const k of ['keyword', 'from', 'to', 'account_id'] as const) if (a[k] && sc.params.some(x => x.name === k)) params[k] = a[k] as string;
    return { screen_id: sc.screen_id, params, auth: 1 };
  }

  // ---------- 범용 데이터 블록 (2026-12-15) ----------
  // 미리 만든 계산(T4~T25)에 없는 조합을 위해, 거래를 조건으로 골라(항목·가맹점·기간·방향) 묶고(달·항목·가맹점·요일) 합계·비교·추세를 낸다.
  // 같은 돈을 두 번 세지 않게 신용카드 대금 결제와 내 계좌로 옮긴 돈(적금·예금 납입)은 뺀다. 카드 승인은 승인 건으로 센다
  const CAT_RULES: [RegExp, string][] = [[/급여/, '급여'], [/월세|관리비/, '주거'], [/통신/, '통신'], [/보험/, '보험'], [/가스|전기|수도/, '공과금'],
    [/대출이자/, '대출이자'], [/ATM|출금/, '현금 인출'], [/용돈|축의|생일|더치|축하/, '송금'], [/이자/, '이자']];
  const catOf = (t: PersonaData['transactions'][number]) => t.merchant?.category ?? CAT_RULES.find(([re]) => re.test(t.memo + ' ' + (t.counterparty ?? '')))?.[1] ?? '기타';
  const ownNames = p.accounts.filter(a => a.kind === 'deposit' || a.kind === 'installment').map(a => a.product_name.replace(/\(가상\)$/, ''));   // 대출 이자는 지출이라 빼지 않는다
  const isMove = (t: PersonaData['transactions'][number]) => t.counterparty === 'iM카드' || (!!t.counterparty && ownNames.some(n => t.counterparty!.startsWith(n) || n.startsWith(t.counterparty!.replace(/ 가입$/, ''))));
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  function T26(a: { group_by?: TxExplore['group_by']; category?: string; keyword?: string; months?: number; direction?: 'in' | 'out' } = {}): TxExplore {
    const months = a.months ?? 3, dir = a.direction ?? 'out', group = a.group_by ?? 'month';
    const span = lastMonths(today, months), from = span[0] + '-01', to = today;
    const cats = (a.category ?? '').split(/[,·/ ]+/).map(x => x.trim()).filter(Boolean), kw = (a.keyword ?? '').trim();
    const picked = p.transactions.filter(t => t.direction === dir && t.at.slice(0, 10) >= from && t.at.slice(0, 10) <= to && !isMove(t)
      && (!cats.length || cats.includes(catOf(t)))
      && (!kw || [t.merchant?.name, t.counterparty, t.memo].some(v => v?.includes(kw))));
    const keyOf = (t: typeof picked[number]) => group === 'month' ? monthOf(t.at) : group === 'category' ? catOf(t)
      : group === 'weekday' ? WEEK[new Date(t.at).getDay()] + '요일' : (t.merchant?.name ?? t.counterparty ?? t.memo);
    const by = new Map<string, { won: number; count: number }>();
    if (group === 'month') for (const m of span) by.set(m, { won: 0, count: 0 });   // 거래가 없는 달도 0으로 보인다
    for (const t of picked) { const k = keyOf(t), x = by.get(k) ?? { won: 0, count: 0 }; x.won += t.amount; x.count++; by.set(k, x); }
    const total = picked.reduce((x, t) => x + t.amount, 0);
    const share = (v: number) => total ? Math.round(v / total * 1000) / 10 : 0;
    const label = (k: string) => group === 'month' ? Number(k.slice(5)) + '월' + (k === monthOf(today) ? '(' + Number(today.slice(8)) + '일까지)' : '') : k;
    let rows = [...by].map(([k, x]) => ({ key: k, label: label(k), amount_won: x.won, count: x.count, share_pct: share(x.won) }));
    rows = group === 'month' ? rows.sort((x, y) => x.key.localeCompare(y.key))
      : group === 'weekday' ? rows.sort((x, y) => (WEEK.indexOf(x.key[0]) + 6) % 7 - (WEEK.indexOf(y.key[0]) + 6) % 7)
      : rows.sort((x, y) => y.amount_won - x.amount_won);
    if (rows.length > 8) {   // 항목·가맹점이 많으면 큰 7개와 '그 밖'으로 줄인다
      const rest = rows.slice(7), won_ = rest.reduce((x, r) => x + r.amount_won, 0);
      rows = [...rows.slice(0, 7), { key: '그 밖', label: '그 밖', amount_won: won_, count: rest.reduce((x, r) => x + r.count, 0), share_pct: share(won_) }];
    }
    const big = rows.filter(r => r.key !== '그 밖').sort((x, y) => y.amount_won - x.amount_won)[0];
    // 추세: 이번 달은 아직 끝나지 않았으므로 마지막 온전한 달과 그 전 달을 비교한다
    const full = group === 'month' ? rows.filter(r => r.key !== monthOf(today)) : [];
    const [prev, last] = full.slice(-2), change = prev && last ? last.amount_won - prev.amount_won : 0;
    const trend: TxExplore['trend'] = !(prev && last) ? 'none' : Math.abs(change) <= Math.max(prev.amount_won, 1) * 0.05 ? 'flat' : change > 0 ? 'up' : 'down';
    const what = [cats.join('·'), kw].filter(Boolean).join(' ');
    const groupName = { month: '달별', category: '항목별', merchant: '가맹점·받는 곳별', weekday: '요일별' }[group];
    return {
      title: `최근 ${months}개월 ${what ? what + ' ' : ''}${dir === 'out' ? '지출' : '들어온 돈'}, ${groupName}`,
      direction: dir, group_by: group, ...(cats.length ? { category: cats.join(',') } : {}), keyword: kw, months, from, to,
      rows: rows.map(({ key, ...r }) => r), total_won: total, count: picked.length, avg_month_won: won(total / months),
      ...(big && big.amount_won ? { top: { label: big.label, amount_won: big.amount_won, share_pct: big.share_pct } } : {}),
      trend, change_won: change,
      recent: picked.toSorted((x, y) => y.at.localeCompare(x.at)).slice(0, 5).map(t => ({ on: t.at.slice(0, 10), name: t.merchant?.name ?? t.counterparty ?? t.memo, amount_won: t.amount })),
      basis: [`${from}부터 ${to}까지 통장·카드 거래 기준이에요. 이번 달은 ${Number(today.slice(8))}일까지예요.`,
        '신용카드 대금 결제와 내 계좌로 옮긴 돈(적금·예금 납입)은 같은 돈을 두 번 세지 않도록 뺐어요.',
        '항목은 카드 가맹점 업종과 거래 적요로 나눴어요.'],
    };
  }

  const impl: Record<string, (a: never) => unknown> = { T1, T2, T3, T4, T5, T6, T7, T8, T9, T10, T11, T12, T13, T14, T15, T16, T17, T18, T19, T20, T21, T22, T24, T25, T26, T27, W1, W2, W3, W4, W5, W6, W7 };

  // 바깥(AI·버튼)에서 들어오는 유일한 입구. 입력 검사는 여기서만 한다.
  function call(idOrName: string, args: Record<string, unknown> = {}): ToolResult {
    const spec = TOOLS.find(t => t.id === idOrName || t.name === idOrName);
    if (!spec) return { ok: false, error: 'unknown_tool', issues: [idOrName] };
    if (spec.call === 'internal') return { ok: false, error: 'not_callable', issues: [spec.id + '는 내부 함수다'] };
    const issues = validate(spec.inputSchema, args);
    if (issues.length) return { ok: false, error: 'invalid_input', issues };
    try { return { ok: true, result: (impl[spec.id] as (a: unknown) => unknown)(args) }; }
    catch (e) { if (e instanceof InputError) return { ok: false, error: 'invalid_input', issues: [e.message] }; throw e; }
  }
  return { call, today, ids: Object.keys(impl) };
}

const spec = (t: Tool) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema });
export const modelTools = () => TOOLS.filter(t => t.call === 'model').map(spec);    // AI에게 주는 목록
export const buttonTools = () => TOOLS.filter(t => t.call === 'button').map(t => ({ ...spec(t), auth: t.auth, effect: t.effect, risk: t.risk }));

