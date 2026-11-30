// 가짜 은행: 카탈로그 도구 20개의 구현. 숫자는 모두 여기서만 만든다. AI는 계산하지 않는다.
// 은행 API 몫(견적 T8, 가심사 T11)은 진짜 API가 오기 전까지 단순한 식으로 흉내 낸다.
import type {
  Account, BalanceProjection, BreakCompare, DepositDetail, GoalPlan, Handoff, IncomeSummary, LoanDetail, Overview, PaymentSearch,
  PersonaData, PrefCheck, PrefCondition, Prequal, Preview, Product, Quote, Reference, RentVsJeonse, SalarySplit, SpendSummary, Tool, UpcomingDebits,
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
    const daily = a.daily_spend_won ?? ceilTo(months.map(m => p.transactions.filter(t => t.account_id && demandIds.has(t.account_id) && t.direction === 'out' && monthOf(t.at) === m && (t.tx_type === 'card' || t.tx_type === 'atm'))
      .reduce((s, t) => s + t.amount, 0)).reduce((s, x) => s + x, 0) / months.length / 30, 1000);   // 기본값: 체크카드·ATM 하루 평균
    const balance = active('demand').reduce((s, x) => s + x.balance, 0);
    let bal = balance, min = bal, short_on: string | undefined;
    const points = [{ on: today, balance_won: bal }];
    for (let d = addDays(today, 1); d <= debits.until; d = addDays(d, 1)) {
      bal -= daily + debits.items.filter(i => i.on === d).reduce((s, i) => s + i.amount_won, 0);
      points.push({ on: d, balance_won: bal });
      if (bal < min) min = bal;
      if (bal < 0 && !short_on) short_on = d;
    }
    const total = debits.items.reduce((s, i) => s + i.amount_won, 0), days = Math.max(1, daysBetween(today, debits.until));
    return {
      balance_won: balance, until: debits.until, days,
      debits: debits.items.map(i => ({ on: i.on, label: i.label, amount_won: i.amount_won })), debits_total_won: total,
      spendable_won: balance - total, safe_daily_won: Math.max(0, Math.floor((balance - total) / days / 1000) * 1000),   // 천 원 단위로 내림
      daily_spend_won: daily, points, min_balance_won: min, ...(short_on ? { short_on } : {}),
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
    const need = needFor(n);
    const bal = [start];
    for (let m = 1; m <= n; m++) bal.push(bal[m - 1] * (1 + i) + need - (w && m === wm ? w : 0));
    const step = Math.max(1, Math.round(n / 12)), curve: GoalPlan['curve'] = [];
    for (let m = 0; m <= n; m += step) curve.push({ month: m, balance_won: won(bal[m]) });
    if (curve[curve.length - 1].month !== n) curve.push({ month: n, balance_won: won(bal[n]) });
    const capacity = T2().surplus_won;
    let fit: number | undefined;         // 저축 여력만큼 넣으면 걸리는 개월 수
    if (capacity > 0) for (let m = 1; m <= 600 && fit === undefined; m++) if (needFor(m) <= capacity) fit = m;
    return { goal_won: a.goal_won, months: n, rate_pct: rate, product_id: prd.product_id, start_won: start, monthly_needed_won: need, capacity_won: capacity,
      within_capacity: need <= capacity, over_capacity_won: Math.max(0, need - capacity), ...(fit ? { months_within_capacity: fit } : {}), interest_won: won(bal[n] - start - need * n + w), final_balance_won: won(bal[n]), curve };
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
  function T10(a: { deposit_won?: number } = {}): RentVsJeonse {
    const prd = ref.products.find(x => x.loan_type === 'jeonse');
    if (!prd) throw new InputError('전세대출 상품이 없다');
    const rent = p.standing_orders.find(o => o.status === 'active' && o.payee.includes('월세'))?.amount;
    if (!rent) throw new InputError('월세 자동이체가 없다');
    const cash = [...active('demand'), ...active('deposit'), ...active('installment')].reduce((x, y) => x + y.balance, 0);
    // ponytail: 전세대출 한도를 보증금의 80%, 상품 최대 한도까지로 본다(get_prequal과 같은 가짜 식). 가심사 API가 오면 한도는 거기서 받는다
    const LTV = 0.8, cap = prd.limit?.max ?? Infinity;
    const max_deposit = Math.floor(Math.min(cash / (1 - LTV), cash + cap) / 1_000_000) * 1_000_000;
    const deposit = a.deposit_won ?? max_deposit, own = Math.min(cash, deposit), loan = deposit - own, limit = won(Math.min(cap, deposit * LTV));
    const r = prd.rate_table[0].rate, s = rateFor(ref.products.find(x => x.kind === 'deposit') ?? prd, 12);
    const monthly = (rate: number) => won(loan * rate / 100 / 12 + own * s / 100 / 12);
    const pol = ref.policies.find(x => (x.eligibility.region ?? []).some(rg => p.customer.address.sido.includes(rg)) && age() >= (x.eligibility.age_min ?? 0) && age() <= (x.eligibility.age_max ?? 200));
    const polRate = Math.max(1.5, r - 3.5);      // 시 지원 최대 3.5%p, 본인 부담 최저 1.5%
    return {
      deposit_won: deposit, max_deposit_won: max_deposit, cash_won: cash, loan_won: loan, loan_limit_won: limit, over_limit_won: Math.max(0, loan - limit), loan_rate_pct: r,
      current_rent_won: rent, jeonse_monthly_won: monthly(r), saving_monthly_won: rent - monthly(r),
      ...(pol ? { policy: { policy_id: pol.policy_id, name: pol.name, rate_pct: polRate, jeonse_monthly_won: monthly(polRate), saving_monthly_won: rent - monthly(polRate) } } : {}),
      loan_product_id: prd.product_id,
      basis: ['가진 돈(통장·예금·적금)을 모두 보증금에 넣고 모자라는 만큼 전세대출을 받는다고 계산', '전세로 옮기면 드는 돈 = 전세대출 이자 + 보증금에 넣느라 못 받는 예금 이자',
        '전세대출은 보증금의 80%까지로 봤다. 실제 한도와 금리는 가심사에서 나온다', '지금 월세 보증금, 관리비, 이사 비용은 넣지 않았다',
        ...(pol ? [pol.name + '은 자격(무주택 등)과 모집 시기를 ' + pol.provider + '가 정한다. 받는 경우의 계산만 보여 준다'] : [])],
    };
  }
  function T12(a: { save_won?: number } = {}): SalarySplit {
    const inc = T1(), sp = T2();
    const saving_now = p.standing_orders.filter(o => o.status === 'active' && o.to_account_id && o.amount).reduce((x, o) => x + (o.amount ?? 0), 0);   // 지금 적금으로 가는 자동이체
    const save = a.save_won ?? saving_now, left = inc.monthly_income_won - sp.fixed_won - sp.variable_avg_won - save;
    return {
      ...(inc.salary_day ? { salary_day: inc.salary_day } : {}), income_won: inc.monthly_income_won, fixed_won: sp.fixed_won, fixed_items: sp.fixed_items.map(f => ({ label: f.label, amount_won: f.amount_won })),
      living_won: sp.variable_avg_won, saving_now_won: saving_now, max_save_won: sp.surplus_won, save_won: save, left_won: left,
      parts: [{ label: '나갈 돈(자동이체·대출 이자)', amount_won: sp.fixed_won }, { label: '생활비(최근 3개월 평균)', amount_won: sp.variable_avg_won }, { label: '저축', amount_won: save }, { label: '남는 돈', amount_won: left }],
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

  // ---------- 버튼 도구 (미리 보기까지만) ----------
  const preview = (tool: string, auth: 0 | 1 | 2, input: object, fields: Preview['fields'], reason?: string): Preview =>
    ({ tool, status: reason ? 'blocked' : 'needs_approval', auth, input: { ...input }, fields, ...(reason ? { reason } : {}) });
  function T11(a: { product_id?: string; income_won?: number; deposit_won?: number; existing_debt_won?: number } = {}): Prequal {
    const prd = product(a.product_id) ?? ref.products.find(x => x.loan_type === 'jeonse');
    if (!prd || prd.kind !== 'loan') throw new InputError('product_id: 여신 상품이 아니다');
    const income = a.income_won ?? T1().monthly_income_won * 12, debt = a.existing_debt_won ?? active('loan').reduce((s, x) => s + x.balance, 0);
    return once('T11:' + JSON.stringify([prd.product_id, income, a.deposit_won, debt]), () => {
      // ponytail: 가짜 심사식. 현직자에게 가심사 API를 받으면 통째로 바꾼다.
      const raw = prd.loan_type === 'jeonse' ? (a.deposit_won ?? 150_000_000) * 0.8 : income * 1.2 - debt;
      const limit = Math.max(0, Math.min(prd.limit?.max ?? raw, Math.floor(raw / 1_000_000) * 1_000_000));
      return { input: { product_id: prd.product_id, income, ...(a.deposit_won ? { deposit: a.deposit_won } : {}), existing_debt: debt },
        output: { limit, rate: prd.rate_table[0].rate + (debt > income * 0.5 ? 0.5 : 0), valid_until: addDays(today, 30) } };
    });
  }
  function W1(a: { monthly_won: number; day?: number; to_account_id?: string; order_id?: string }): Preview {
    const day = a.day ?? Math.min(28, (T1().salary_day ?? 25) + 1), from = active('demand')[0];
    const to = a.to_account_id ? acct(a.to_account_id).product_name : '새 적금';
    return preview('W1', 2, a, [{ label: '보내는 계좌', value: from?.product_name ?? '' }, { label: '받는 곳', value: to }, { label: '매달', value: a.monthly_won, unit: 'won' },
      { label: '이체일', value: day }, { label: '첫 이체일', value: nextDay(today, day), unit: 'date' }]);
  }
  function W2(a: { kind: 'date' | 'balance_below' | 'window_open'; on?: string; threshold_won?: number; policy_id?: string }): Preview {
    const need = a.kind === 'date' ? a.on : a.kind === 'balance_below' ? a.threshold_won ?? T3().items[0]?.amount_won : a.policy_id;   // 기준을 비우면 다음에 나갈 돈
    const label = a.kind === 'date' ? '알릴 날짜' : a.kind === 'balance_below' ? '이 잔액 아래로 내려가면' : '모집 시작 알림';
    return preview('W2', 0, a, [{ label, value: need ?? '', ...(a.kind === 'balance_below' ? { unit: 'won' as const } : a.kind === 'date' ? { unit: 'date' as const } : {}) }],
      need === undefined ? label + ' 값이 없다' : undefined);
  }
  function W3(a: { product_id: string; monthly_won: number; term_months: number }): Preview {
    const prd = product(a.product_id);
    if (!prd) throw new InputError('product_id: 없는 상품');
    const rate = rateFor(prd, a.term_months), n = a.term_months;
    const payout = a.monthly_won * n + a.monthly_won * rate / 100 / 12 * n * (n + 1) / 2 * (1 - TAX.normal);
    const blocked = prd.risk === 'invest' ? '투자성 상품은 투자성향 확인 절차로 넘긴다 (G4)' : prd.kind !== 'installment' ? '적금 상품이 아니다' : undefined;
    return preview('W3', 2, a, [{ label: '상품', value: prd.name }, { label: '금리', value: rate, unit: 'pct' }, { label: '월 납입액', value: a.monthly_won, unit: 'won' },
      { label: '기간(개월)', value: n }, { label: '만기 예상 수령액(세후)', value: won(payout), unit: 'won' }], blocked);
  }
  function W4(a: { account_id: string }): Preview {
    const q = T8({ account_id: a.account_id, kind: 'early_termination' });
    return preview('W4', 2, a, [{ label: '지금 해지하면 받는 돈', value: q.output.payout ?? 0, unit: 'won' }, { label: '만기까지 두면', value: q.output.payout_at_maturity ?? 0, unit: 'won' },
      { label: '잃는 이자', value: (q.output.payout_at_maturity ?? 0) - (q.output.payout ?? 0), unit: 'won' }]);
  }
  function W5(a: { account_id: string; amount_won: number }): Preview {
    const q = T8({ account_id: a.account_id, kind: 'prepayment', amount_won: a.amount_won }), amount = q.input.amount ?? a.amount_won;
    return preview('W5', 2, a, [{ label: '상환 금액', value: amount, unit: 'won' }, { label: '중도상환수수료', value: q.output.fee ?? 0, unit: 'won' },
      { label: '줄어드는 이자', value: q.output.interest_saved ?? 0, unit: 'won' }, { label: '상환 뒤 대출 잔액', value: acct(a.account_id).balance - amount, unit: 'won' }]);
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

  const impl: Record<string, (a: never) => unknown> = { T1, T2, T3, T4, T5, T6, T7, T8, T9, T10, T11, T12, T13, W1, W2, W3, W4, W5, W6, W7 };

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

