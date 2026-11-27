// 가짜 은행. 고객 한 명의 가상 데이터와 계산 도구.
// 세 방식 모두 숫자는 여기서만 가져온다. 금액 단위는 이름에 적었다(manwon = 만 원, won = 원).
export const TODAY = '2026-11-27';
const CUSTOMER = { name: '김아임', account: 'iM 주거래통장', savings_manwon: 1200, capacity_manwon: 150, payday: 25 };
const PAYMENTS = [
  { date: '2026-11-05', merchant: '넷플릭스', amount_won: 17000 }, { date: '2026-11-02', merchant: '통신요금', amount_won: 55000 },
  { date: '2026-10-05', merchant: '넷플릭스', amount_won: 17000 }, { date: '2026-10-02', merchant: '통신요금', amount_won: 55000 },
  { date: '2026-09-05', merchant: '넷플릭스', amount_won: 17000 }, { date: '2026-09-02', merchant: '통신요금', amount_won: 55000 },
];
const fv = (i, n) => (i ? ((1 + i) ** n - 1) / i : n); // 매달 1씩 넣었을 때 n개월 뒤 원리금 (기존 데모의 목표 역산과 같은 식)
// 슬라이더 부품은 값을 [36]처럼 배열로 주기도 해서 첫 값을 꺼낸다
const num = (v, d) => { if (Array.isArray(v)) v = v[0]; return Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d; };

// 목표 금액을 기한 안에 모으려면 매달 얼마가 필요한가. 지금 모은 돈에서 시작하고, 중간에 꺼내 쓰는 돈도 넣을 수 있다.
export function planGoal(a = {}) {
  const goal = num(a.goal_manwon, 5000), months = Math.max(1, Math.round(num(a.months, 36))), rate = num(a.rate_pct, 3);
  const withdraw = Math.max(0, num(a.withdraw_manwon, 0)), wm = Math.min(months, Math.max(1, Math.round(num(a.withdraw_month, months / 2))));
  const i = rate / 1200, start = CUSTOMER.savings_manwon;
  const need = Math.max(0, Math.ceil((goal - start * (1 + i) ** months + withdraw * (1 + i) ** (months - wm)) / fv(i, months)));
  const bal = [start];
  for (let m = 1; m <= months; m++) bal.push(bal[m - 1] * (1 + i) + need - (withdraw && m === wm ? withdraw : 0));
  const step = Math.max(1, Math.round(months / 12)), curve = [];
  for (let m = 0; m <= months; m += step) curve.push({ month: m, label: m + '개월', balance_manwon: Math.round(bal[m]) });
  if (curve.at(-1).month !== months) curve.push({ month: months, label: months + '개월', balance_manwon: Math.round(bal[months]) });
  return {
    goal_manwon: goal, months, rate_pct: rate, withdraw_manwon: withdraw, start_manwon: start,
    monthly_needed_manwon: need, capacity_manwon: CUSTOMER.capacity_manwon, within_capacity: need <= CUSTOMER.capacity_manwon,
    over_capacity_manwon: Math.max(0, need - CUSTOMER.capacity_manwon),
    interest_manwon: Math.round(bal[months] - start - need * months + withdraw), final_balance_manwon: Math.round(bal[months]), curve,
  };
}

export function findPayments(a = {}) {
  const kw = String(a.keyword ?? '').trim(), rows = PAYMENTS.filter(p => !kw || p.merchant.includes(kw));
  const last = rows[0], day = last ? Number(last.date.slice(8)) : null;
  return { keyword: kw, count: rows.length, rows, last_date: last?.date ?? null, last_amount_won: last?.amount_won ?? null, pay_day: day,
    next_expected_date: last ? '2026-12-' + String(day).padStart(2, '0') : null };
}

// 실행 전 미리 보기. 실제로 돈은 움직이지 않는다. 승인은 Face ID라고만 알려 준다.
export function previewAutoTransfer(a = {}) {
  const day = Math.min(28, Math.max(1, Math.round(num(a.day, CUSTOMER.payday + 1))));
  return { status: 'needs_approval', approval: 'Face ID', from_account: CUSTOMER.account, to_account: 'iM 적금 (새로 만들기)',
    monthly_manwon: Math.round(num(a.monthly_manwon, 0)), transfer_day: day, first_date: `2026-12-${String(day).padStart(2, '0')}` };
}

// AI에게 알려 주는 도구 설명. 세 방식에 같은 내용을 준다.
const n = d => ({ type: 'number', description: d }), s = d => ({ type: 'string', description: d });
export const TOOL_SPECS = [
  { name: 'plan_goal', description: '목표 금액을 기한 안에 모으려면 매달 얼마를 저축해야 하는지 은행이 계산한다. 지금 모은 돈에서 시작한다.',
    inputSchema: { type: 'object', required: ['goal_manwon', 'months'], properties: { goal_manwon: n('목표 금액(만 원)'), months: n('기한(개월)'), rate_pct: n('적금 금리 가정(연 %, 기본 3)'), withdraw_manwon: n('중간에 꺼내 쓸 돈(만 원, 기본 0)'), withdraw_month: n('꺼내는 시점(개월째, 기본 기한의 절반)') } },
    outputSchema: { type: 'object', properties: { monthly_needed_manwon: n('매달 필요한 저축액(만 원)'), capacity_manwon: n('고객의 월 저축 여력(만 원)'), within_capacity: { type: 'boolean' }, over_capacity_manwon: n('여력을 넘는 금액(만 원)'), start_manwon: n('지금 모은 돈(만 원)'), interest_manwon: n('받는 이자(만 원)'), final_balance_manwon: n('기한에 모이는 돈(만 원)'), curve: { type: 'array', description: '기간별 잔액', items: { type: 'object', properties: { month: n('개월째'), label: s('예: 12개월'), balance_manwon: n('잔액(만 원)') } } } } },
    annotations: { readOnlyHint: true } },
  { name: 'find_payments', description: '고객 거래내역에서 가맹점 이름으로 결제 내역을 찾는다. 최근 3개월.',
    inputSchema: { type: 'object', required: ['keyword'], properties: { keyword: s('가맹점 이름. 예: 넷플릭스') } },
    outputSchema: { type: 'object', properties: { count: n('건수'), last_date: s('가장 최근 결제일 YYYY-MM-DD'), last_amount_won: n('가장 최근 결제 금액(원)'), pay_day: n('매달 결제되는 날'), next_expected_date: s('다음 결제 예상일'), rows: { type: 'array', items: { type: 'object', properties: { date: s('YYYY-MM-DD'), merchant: s('가맹점'), amount_won: n('금액(원)') } } } } },
    annotations: { readOnlyHint: true } },
  { name: 'preview_auto_transfer', description: '적금 자동이체 설정을 미리 본다. 버튼을 눌렀을 때만 부른다. 결과를 확인 카드로 보여 준다. 승인은 Face ID.',
    inputSchema: { type: 'object', required: ['monthly_manwon'], properties: { monthly_manwon: n('매달 이체할 금액(만 원)'), day: n('이체일(기본 급여일 다음 날)') } },
    outputSchema: { type: 'object', properties: { status: s('needs_approval'), approval: s('Face ID'), from_account: s('보내는 계좌'), to_account: s('넣는 곳'), monthly_manwon: n('금액(만 원)'), transfer_day: n('이체일'), first_date: s('첫 이체일') } } },
];

const FN = { plan_goal: planGoal, find_payments: findPayments, preview_auto_transfer: previewAutoTransfer };
// 부른 기록을 남기는 도구 묶음. 기록으로 "화면 숫자가 은행 계산과 같은가"를 검사한다.
export function makeTools(log) {
  return Object.fromEntries(Object.entries(FN).map(([name, fn]) => [name, async args => {
    const result = fn(args || {});
    log.push({ name, args: args || {}, result, t: Math.round(performance.now()) });
    return result;
  }]));
}

// 자체 검사: 콘솔에서 bankSelfTest()
export function bankSelfTest() {
  const fails = [], ok = (c, m) => c || fails.push(m), g = planGoal({ goal_manwon: 5000, months: 36 });
  ok(g.monthly_needed_manwon === 99, '5,000만·36개월·연 3% → 매달 99만 원, 실제 ' + g.monthly_needed_manwon);
  ok(Math.abs(g.final_balance_manwon - 5000) <= 99, '역산한 금액을 넣으면 기한에 목표가 찬다');
  ok(planGoal({ goal_manwon: 5000, months: 36, rate_pct: 0 }).monthly_needed_manwon === Math.ceil(3800 / 36), '금리 0이면 (목표-모은 돈)/개월');
  ok(planGoal({ goal_manwon: 3000, months: 24, withdraw_manwon: 500 }).monthly_needed_manwon > planGoal({ goal_manwon: 3000, months: 24 }).monthly_needed_manwon, '중간에 꺼내면 더 모아야 한다');
  ok(planGoal({ goal_manwon: 9000, months: 12 }).within_capacity === false, '여력을 넘으면 표시');
  ok(g.curve[0].month === 0 && g.curve.at(-1).month === 36, '곡선은 0개월에서 기한까지');
  ok(findPayments({ keyword: '넷플릭스' }).last_date === '2026-11-05' && findPayments({ keyword: '넷플릭스' }).count === 3, '넷플릭스 최근 결제일');
  ok(previewAutoTransfer({ monthly_manwon: 99 }).transfer_day === 26, '이체일 기본값은 급여일 다음 날');
  return fails;
}
