// 가상 고객 데이터 생성기. 실행: node data/make.ts
// 같은 씨앗이면 늘 같은 데이터가 나온다. 숫자는 모두 가상이다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Account, Card, Customer, DepositDetail, LoanDetail, PersonaData, Policy, Product, Reference, Screen, StandingOrder, Transaction } from '../types.ts';

const TODAY = '2026-11-27';
const AS_OF = '2026-11-27T09:00:00+09:00';
const IM = { institution: 'IM', as_of: AS_OF };
const MONTHS = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];

let seed = 20261127;
function rnd(): number {             // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a: number, b: number, step = 100) => Math.round((a + rnd() * (b - a)) / step) * step;
const pad = (n: number) => String(n).padStart(2, '0');
const at = (month: string, day: number, hh = 9) => month + '-' + pad(day) + 'T' + pad(hh) + ':00:00+09:00';

// ---------- 고객 3명. 한 사람의 1년 치 거래를 아래 생성기 하나로 만든다 ----------
// 김: 대구 29세. 조금 여유, 카드 실적이 모자라고 신용대출이 있다 (처음부터 있던 고객. 숫자가 바뀌지 않게 난수 순서를 지킨다)
// 박: 대구 34세. 빠듯하다. 구독·배달·카페가 많고 월세가 월급 이틀 전에 나간다
// 이: 경북 경산 26세. 사회초년생, 저축이 많고 대출이 작다. 대구시 정책 지역 밖이다
type Shop = [name: string, category: string, lo?: number, hi?: number];
type Flow = { day: number; dir: 'in' | 'out'; amount: number; memo: string; tx_type: Transaction['tx_type']; counterparty?: string; hh?: number; from?: string };
type Spec = {
  seed: number; customer: Customer; dem: string; chk: string; crd: string;
  flows: Flow[];                                        // 통장에서 매달 나가고 들어오는 돈. from = 이 달부터
  once: (Flow & { month: string })[];                   // 한 번만 있는 거래
  subs: [day: number, name: string, amount: number][];  // 신용카드 정기결제(구독)
  card_total: Record<string, number>; card_range: [number, number];   // 달마다 카드 실적(체크+신용) 목표. 없는 달은 범위에서 고른다
  big: [string, string][]; big_range: [number, number]; // 실적 목표가 정해지지 않은 달에 한 번 쓰는 큰 지출
  credit_shops: Shop[]; credit_count: number; credit_range: [number, number];
  check_shops: Shop[]; check_range: [number, number];
  credit_due_day: number; first_credit_due: number; fee_rate: number;
  standing_orders: StandingOrder[]; accounts: Account[]; details: PersonaData['details'];
};
const lastDay = (m: string) => (m === '2026-11' ? 27 : 28);

function makePersona(s: Spec): PersonaData {
  seed = s.seed;
  const events: { at: string; tx: Omit<Transaction, 'tx_id' | 'balance_after'> }[] = [];
  const creditByMonth: Record<string, number> = {}, checkByMonth: Record<string, number> = {};
  const flow = (m: string, f: Flow) => events.push({ at: at(m, f.day, f.hh ?? 9), tx: { account_id: s.dem, at: at(m, f.day, f.hh ?? 9), direction: f.dir, amount: f.amount, memo: f.memo, tx_type: f.tx_type, counterparty: f.counterparty } });
  const pickShop = (list: Shop[], range: [number, number]) => { const [n, c, lo, hi] = list[Math.floor(rnd() * list.length)]; return { n, c, lo: lo ?? range[0], hi: hi ?? range[1] }; };
  for (const m of MONTHS) {
    for (const f of s.flows) if (!(m === '2026-11' && f.day > 27) && !(f.from && m < f.from)) flow(m, f);
    let credit = 0;
    const card = (day: number, name: string, category: string, amount: number) => {
      events.push({ at: at(m, day, 19), tx: { card_id: s.crd, at: at(m, day, 19), direction: 'out', amount, memo: name, tx_type: 'card', merchant: { name, category }, installment_months: 0 } });
      credit += amount;
    };
    for (const [day, name, amount] of s.subs) card(day, name, '구독', amount);
    if (!s.card_total[m] && s.big.length) { const [n, c] = s.big[Math.floor(rnd() * s.big.length)]; card(1 + Math.floor(rnd() * 27), n, c, between(s.big_range[0], s.big_range[1], 1000)); }
    for (let i = 0; i < s.credit_count; i++) { const x = pickShop(s.credit_shops, s.credit_range); card(1 + Math.floor(rnd() * (lastDay(m) - 1)), x.n, x.c, between(x.lo, x.hi)); }
    creditByMonth[m] = credit;
    const target = s.card_total[m] ?? between(s.card_range[0], s.card_range[1], 1000);
    let left = target - credit, check = 0;
    while (left > 0) {
      const x = pickShop(s.check_shops, s.check_range);
      const amount = Math.min(left, between(x.lo, x.hi));
      const day = 1 + Math.floor(rnd() * lastDay(m));
      events.push({ at: at(m, day, 12), tx: { account_id: s.dem, card_id: s.chk, at: at(m, day, 12), direction: 'out', amount, memo: x.n, tx_type: 'card', merchant: { name: x.n, category: x.c } } });
      left -= amount; check += amount;
    }
    checkByMonth[m] = check;
  }
  // 신용카드 결제: 매달 결제일에 지난달 승인액
  MONTHS.forEach((m, i) => {
    const amount = i === 0 ? s.first_credit_due : creditByMonth[MONTHS[i - 1]];
    events.push({ at: at(m, s.credit_due_day, 7), tx: { account_id: s.dem, at: at(m, s.credit_due_day, 7), direction: 'out', amount, memo: 'iM신용카드 결제', tx_type: 'transfer', counterparty: 'iM카드' } });
  });
  for (const f of s.once) flow(f.month, f);

  events.sort((a, b) => a.at.localeCompare(b.at));
  // 오늘 통장 잔액(accounts의 demand 잔액)이 되도록 시작 잔액을 정한다
  const today = s.accounts.find(a => a.account_id === s.dem)!.balance;
  const net = events.reduce((x, e) => x + (e.tx.account_id === s.dem ? (e.tx.direction === 'in' ? e.tx.amount : -e.tx.amount) : 0), 0);
  let bal = today - net;
  const transactions: Transaction[] = events.map((e, i) => {
    const t: Transaction = { tx_id: 'tx_' + String(i + 1).padStart(4, '0'), ...e.tx };
    if (t.account_id === s.dem) { bal += t.direction === 'in' ? t.amount : -t.amount; t.balance_after = bal; }
    return t;
  });
  const cid = s.customer.customer_id;
  const cards: Card[] = [
    { card_id: s.chk, customer_id: cid, card_type: 'check', linked_account_id: s.dem, month_spend: checkByMonth['2026-11'] },
    { card_id: s.crd, customer_id: cid, card_type: 'credit', linked_account_id: s.dem, due_on: '2026-12-' + pad(s.credit_due_day), due_amount: creditByMonth['2026-11'], month_spend: creditByMonth['2026-11'], installment_fee_rate: s.fee_rate },
  ];
  return { customer: s.customer, accounts: s.accounts, details: s.details, transactions, standing_orders: s.standing_orders, cards };
}

const so = (order_id: string, account_id: string, order_type: StandingOrder['order_type'], payee: string, amount: number, day: number, to_account_id?: string): StandingOrder =>
  ({ order_id, account_id, ...(to_account_id ? { to_account_id } : {}), order_type, payee, amount, day, cycle: 'monthly', next_on: '2026-12-' + pad(day), status: 'active' });
const acct = (account_id: string, customer_id: string, kind: Account['kind'], product_name: string, opened_on: string, balance: number, masked_number: string, product_id?: string): Account =>
  ({ account_id, customer_id, origin: IM, kind, ...(product_id ? { product_id } : {}), product_name, opened_on, status: 'active', balance, masked_number });
const CREDIT = 'iM 직장인신용대출(가상)', INSTALL = 'iM 스마트적금(가상)';

// 김. 처음 만든 고객이라 거래 순서와 숫자를 그대로 둔다
const kim = (() => {
  const DEM = 'acc_0001', INS = 'acc_0002', DEP = 'acc_0003', LOAN = 'acc_0004', C = 'cus_0001';
  const SALARY = 2_100_000, RENT = 450_000, LOAN_BAL = 8_000_000, LOAN_RATE = 6.2, LOAN_INTEREST = Math.round(LOAN_BAL * LOAN_RATE / 100 / 12), INS_MONTHLY = 500_000, INS_PAID = 13;
  return makePersona({
    seed: 20261127, customer: { customer_id: C, birth_date: '1997-03-14', address: { sido: '대구광역시', sigungu: '수성구' }, job_type: 'employee' },
    dem: DEM, chk: 'card_0001', crd: 'card_0002',
    flows: [
      { day: 1, dir: 'out', amount: RENT, memo: '월세', tx_type: 'standing_order', counterparty: '집주인 박○○' },
      { day: 2, dir: 'out', amount: 55_000, memo: 'SKT 통신요금', tx_type: 'cms', counterparty: 'SK텔레콤' },
      { day: 5, dir: 'out', amount: LOAN_INTEREST, memo: '대출이자 iM직장인신용', tx_type: 'transfer', counterparty: 'iM 직장인신용대출' },
      { day: 10, dir: 'out', amount: 300_000, memo: 'ATM 출금', tx_type: 'atm', hh: 11 },
      { day: 10, dir: 'out', amount: 120_000, memo: '수성아파트 관리비', tx_type: 'cms', counterparty: '수성아파트' },
      { day: 20, dir: 'out', amount: 80_000, memo: '한빛생명 보험료', tx_type: 'cms', counterparty: '한빛생명' },
      { day: 25, dir: 'in', amount: SALARY, memo: '급여 (주)대구전자', tx_type: 'transfer', counterparty: '(주)대구전자', hh: 8 },
      { day: 25, dir: 'out', amount: 200_000, memo: '어머니 용돈', tx_type: 'standing_order', counterparty: '어머니' },
      { day: 26, dir: 'out', amount: INS_MONTHLY, memo: 'iM 스마트적금', tx_type: 'standing_order', counterparty: 'iM 스마트적금' },
    ],
    once: [], subs: [[5, '넷플릭스', 17_000]],
    // 카드 실적: 최근 3개월(9~11월) 중 9월만 30만 원을 넘게 해서 우대조건 하나를 "1개월 채움"으로 만든다
    card_total: { '2026-09': 335_000, '2026-10': 270_000, '2026-11': 245_000 }, card_range: [280_000, 360_000],
    big: [['여행·경조사', '여가'], ['가전', '쇼핑']], big_range: [100_000, 250_000],
    credit_shops: [['쿠팡', '쇼핑'], ['CGV', '여가'], ['무신사', '쇼핑']], credit_count: 2, credit_range: [20_000, 40_000],
    check_shops: [['GS25', '편의점'], ['맘스터치', '외식'], ['이마트', '마트'], ['다이소', '생활'], ['배달의민족', '배달'], ['올리브영', '생활'], ['교보문고', '도서']], check_range: [5_000, 45_000],
    credit_due_day: 14, first_credit_due: 96_000, fee_rate: 16.5,
    standing_orders: [
      so('so_0001', DEM, 'transfer', '월세(집주인)', RENT, 1), so('so_0002', DEM, 'cms', 'SK텔레콤 통신요금', 55_000, 2), so('so_0003', DEM, 'card_recurring', '넷플릭스', 17_000, 5),
      so('so_0007', DEM, 'cms', '수성아파트 관리비', 120_000, 10), so('so_0004', DEM, 'cms', '한빛생명 보험료', 80_000, 20), so('so_0005', DEM, 'transfer', '어머니 용돈', 200_000, 25),
      so('so_0006', DEM, 'transfer', 'iM 스마트적금', INS_MONTHLY, 26, INS),
    ],
    accounts: [
      acct(DEM, C, 'demand', 'iM 주거래통장', '2019-03-02', 1_800_000, '508-****-1123'), acct(INS, C, 'installment', INSTALL, '2025-11-26', INS_MONTHLY * INS_PAID, '508-****-2231', 'prd_ins'),
      acct(DEP, C, 'deposit', 'iM 정기예금(가상)', '2025-08-10', 4_000_000, '508-****-3340', 'prd_dep'), acct(LOAN, C, 'loan', CREDIT, '2024-12-02', LOAN_BAL, '508-****-4459', 'prd_credit'),
    ],
    details: {
      deposit: [
        { account_id: INS, monthly_amount: INS_MONTHLY, paid_count: INS_PAID, total_count: 24, base_rate: 3.0, pref_rate_applied: 3.4,
          pref_conditions: [{ condition_id: 'pc_salary', status: 'met' }, { condition_id: 'pc_card', status: 'unmet' }, { condition_id: 'pc_auto', status: 'met' }],
          maturity_on: '2027-11-26', early_termination_rate: 1.0, tax_type: 'normal' } satisfies DepositDetail,
        { account_id: DEP, base_rate: 3.0, pref_rate_applied: 3.0, pref_conditions: [], maturity_on: '2027-08-10', early_termination_rate: 1.0, tax_type: 'normal' } satisfies DepositDetail,
      ],
      loan: [{ account_id: LOAN, loan_type: 'credit', rate: LOAN_RATE, rate_type: 'variable', repay_type: 'bullet', next_payment: { on: '2026-12-05', amount: LOAN_INTEREST },
        maturity_on: '2027-12-02', prepay_fee_rate: 0.7, prepay_fee_waived_from: '2027-12-02', pref_conditions: [] } satisfies LoanDetail],
    },
  });
})();

// 박. 월급은 많지만 카드를 많이 쓰고 월세가 월급 이틀 전에 나가 월말이 빠듯하다. 우대조건은 모두 채운다
const park = (() => {
  const DEM = 'acc_1001', INS = 'acc_1002', LOAN = 'acc_1004', C = 'cus_0002';
  const LOAN_BAL = 20_000_000, LOAN_RATE = 7.4, LOAN_INTEREST = Math.round(LOAN_BAL * LOAN_RATE / 100 / 12), INS_MONTHLY = 300_000, INS_PAID = 13;
  const SUBS: [number, string, number][] = [[5, '넷플릭스', 17_000], [8, '유튜브 프리미엄', 14_900], [12, '쿠팡와우', 7_890], [18, '멜론', 10_900], [21, '디즈니플러스', 9_900]];
  return makePersona({
    seed: 20261128, customer: { customer_id: C, birth_date: '1992-06-02', address: { sido: '대구광역시', sigungu: '달서구' }, job_type: 'employee' },
    dem: DEM, chk: 'card_1001', crd: 'card_1002',
    flows: [
      { day: 2, dir: 'out', amount: 69_000, memo: 'KT 통신요금', tx_type: 'cms', counterparty: 'KT' },
      { day: 10, dir: 'out', amount: LOAN_INTEREST, memo: '대출이자 iM직장인신용', tx_type: 'transfer', counterparty: 'iM 직장인신용대출' },
      { day: 10, dir: 'out', amount: 200_000, memo: 'ATM 출금', tx_type: 'atm', hh: 11 },
      { day: 15, dir: 'out', amount: 60_000, memo: '도시가스·전기', tx_type: 'cms', counterparty: '대성에너지' },
      { day: 20, dir: 'out', amount: 120_000, memo: '삼성화재 보험료', tx_type: 'cms', counterparty: '삼성화재' },
      { day: 23, dir: 'out', amount: 650_000, memo: '월세', tx_type: 'standing_order', counterparty: '집주인 최○○' },
      { day: 25, dir: 'in', amount: 2_800_000, memo: '급여 (주)성서정밀', tx_type: 'transfer', counterparty: '(주)성서정밀', hh: 8 },
      { day: 26, dir: 'out', amount: INS_MONTHLY, memo: 'iM 스마트적금', tx_type: 'standing_order', counterparty: 'iM 스마트적금' },
    ],
    once: [], subs: SUBS,
    card_total: { '2026-09': 1_320_000, '2026-10': 1_280_000, '2026-11': 1_520_000 }, card_range: [1_150_000, 1_400_000],
    big: [['여행·경조사', '여가'], ['가전', '쇼핑']], big_range: [150_000, 400_000],
    credit_shops: [['쿠팡', '쇼핑', 15_000, 90_000], ['무신사', '쇼핑', 30_000, 120_000], ['배달의민족', '배달', 18_000, 35_000], ['마켓컬리', '마트', 25_000, 70_000], ['CGV', '여가', 14_000, 30_000]],
    credit_count: 6, credit_range: [20_000, 90_000],
    check_shops: [['스타벅스', '카페', 4_500, 7_500], ['메가커피', '카페', 2_000, 4_500], ['스타벅스', '카페', 4_500, 7_500], ['메가커피', '카페', 2_000, 4_500],
      ['배달의민족', '배달', 16_000, 32_000], ['요기요', '배달', 15_000, 28_000], ['배달의민족', '배달', 16_000, 32_000], ['GS25', '편의점', 3_000, 12_000],
      ['CU', '편의점', 3_000, 12_000], ['이마트', '마트', 30_000, 80_000], ['올리브영', '생활', 10_000, 40_000]], check_range: [5_000, 45_000],
    credit_due_day: 14, first_credit_due: 450_000, fee_rate: 18.9,
    standing_orders: [
      so('so_1001', DEM, 'transfer', '월세(집주인)', 650_000, 23), so('so_1002', DEM, 'cms', 'KT 통신요금', 69_000, 2), so('so_1003', DEM, 'cms', '대성에너지 도시가스·전기', 60_000, 15),
      so('so_1004', DEM, 'cms', '삼성화재 보험료', 120_000, 20), so('so_1005', DEM, 'transfer', 'iM 스마트적금', INS_MONTHLY, 26, INS),
      ...SUBS.map(([day, name, amount], i) => so('so_10' + (6 + i), DEM, 'card_recurring', name, amount, day)),
    ],
    accounts: [
      acct(DEM, C, 'demand', 'iM 주거래통장', '2018-05-14', 2_630_000, '508-****-7781'), acct(INS, C, 'installment', INSTALL, '2025-11-26', INS_MONTHLY * INS_PAID, '508-****-7792', 'prd_ins'),
      acct(LOAN, C, 'loan', CREDIT, '2025-03-10', LOAN_BAL, '508-****-7814', 'prd_credit'),
    ],
    details: {
      deposit: [{ account_id: INS, monthly_amount: INS_MONTHLY, paid_count: INS_PAID, total_count: 24, base_rate: 3.0, pref_rate_applied: 3.6,
        pref_conditions: [{ condition_id: 'pc_salary', status: 'met' }, { condition_id: 'pc_card', status: 'met' }, { condition_id: 'pc_auto', status: 'met' }],
        maturity_on: '2027-11-26', early_termination_rate: 1.0, tax_type: 'normal' }],
      loan: [{ account_id: LOAN, loan_type: 'credit', rate: LOAN_RATE, rate_type: 'variable', repay_type: 'bullet', next_payment: { on: '2026-12-10', amount: LOAN_INTEREST },
        maturity_on: '2028-03-10', prepay_fee_rate: 0.8, prepay_fee_waived_from: '2028-03-10', pref_conditions: [] }],
    },
  });
})();

// 이. 올해 3월 첫 월급. 예금·적금으로 많이 모으고 카드는 적게 쓴다. 대출 수수료가 12월 20일에 없어진다
const lee = (() => {
  const DEM = 'acc_2001', INS = 'acc_2002', DEP = 'acc_2003', LOAN = 'acc_2004', C = 'cus_0003';
  const LOAN_BAL = 3_000_000, LOAN_RATE = 5.1, LOAN_INTEREST = Math.round(LOAN_BAL * LOAN_RATE / 100 / 12), INS_MONTHLY = 800_000, INS_PAID = 9;
  const SUBS: [number, string, number][] = [[3, '유튜브 프리미엄', 14_900], [17, '밀리의서재', 9_900]];
  return makePersona({
    seed: 20261129, customer: { customer_id: C, birth_date: '2000-09-15', address: { sido: '경상북도', sigungu: '경산시' }, job_type: 'employee' },
    dem: DEM, chk: 'card_2001', crd: 'card_2002',
    flows: [
      { day: 10, dir: 'in', amount: 2_500_000, memo: '급여 (주)경산바이오', tx_type: 'transfer', counterparty: '(주)경산바이오', hh: 8, from: '2026-03' },
      { day: 10, dir: 'out', amount: 100_000, memo: 'ATM 출금', tx_type: 'atm', hh: 11 },
      { day: 11, dir: 'out', amount: INS_MONTHLY, memo: 'iM 스마트적금', tx_type: 'standing_order', counterparty: 'iM 스마트적금', from: '2026-03' },
      { day: 12, dir: 'out', amount: 350_000, memo: '월세', tx_type: 'standing_order', counterparty: '집주인 정○○' },
      { day: 15, dir: 'out', amount: 45_000, memo: 'LG U+ 통신요금', tx_type: 'cms', counterparty: 'LG유플러스' },
      { day: 20, dir: 'out', amount: LOAN_INTEREST, memo: '대출이자 iM직장인신용', tx_type: 'transfer', counterparty: 'iM 직장인신용대출' },
    ],
    once: [{ month: '2026-06', day: 10, dir: 'out', amount: 6_000_000, memo: 'iM 정기예금 가입', tx_type: 'transfer', counterparty: 'iM 정기예금', hh: 13 }],
    subs: SUBS,
    // 카드 실적은 석 달 모두 30만 원 아래. 이번 달에 채워도 "3개월 중 2개월"은 못 채운다
    card_total: { '2026-09': 230_000, '2026-10': 190_000, '2026-11': 150_000 }, card_range: [160_000, 260_000],
    big: [], big_range: [0, 0],
    credit_shops: [['쿠팡', '쇼핑', 15_000, 45_000], ['교보문고', '도서', 12_000, 30_000]], credit_count: 1, credit_range: [15_000, 45_000],
    check_shops: [['메가커피', '카페', 2_000, 4_500], ['메가커피', '카페', 2_000, 4_500], ['컴포즈커피', '카페', 1_800, 4_000], ['배달의민족', '배달', 15_000, 25_000],
      ['GS25', '편의점', 2_500, 9_000], ['다이소', '생활', 3_000, 15_000], ['홈플러스', '마트', 20_000, 60_000]], check_range: [5_000, 30_000],
    credit_due_day: 14, first_credit_due: 25_000, fee_rate: 14.9,
    standing_orders: [
      so('so_2001', DEM, 'transfer', '월세(집주인)', 350_000, 12), so('so_2002', DEM, 'cms', 'LG U+ 통신요금', 45_000, 15), so('so_2003', DEM, 'transfer', 'iM 스마트적금', INS_MONTHLY, 11, INS),
      ...SUBS.map(([day, name, amount], i) => so('so_200' + (4 + i), DEM, 'card_recurring', name, amount, day)),
    ],
    accounts: [
      acct(DEM, C, 'demand', 'iM 주거래통장', '2019-03-04', 5_040_000, '508-****-5512'), acct(INS, C, 'installment', INSTALL, '2026-03-11', INS_MONTHLY * INS_PAID, '508-****-5523', 'prd_ins'),
      acct(DEP, C, 'deposit', 'iM 정기예금(가상)', '2026-06-10', 6_000_000, '508-****-5534', 'prd_dep'), acct(LOAN, C, 'loan', CREDIT, '2024-06-20', LOAN_BAL, '508-****-5545', 'prd_credit'),
    ],
    details: {
      deposit: [
        { account_id: INS, monthly_amount: INS_MONTHLY, paid_count: INS_PAID, total_count: 12, base_rate: 2.8, pref_rate_applied: 3.2,
          pref_conditions: [{ condition_id: 'pc_salary', status: 'met' }, { condition_id: 'pc_card', status: 'unmet' }, { condition_id: 'pc_auto', status: 'met' }],
          maturity_on: '2027-03-11', early_termination_rate: 1.0, tax_type: 'normal' },
        { account_id: DEP, base_rate: 3.2, pref_rate_applied: 3.2, pref_conditions: [], maturity_on: '2027-06-10', early_termination_rate: 1.0, tax_type: 'normal' },
      ],
      loan: [{ account_id: LOAN, loan_type: 'credit', rate: LOAN_RATE, rate_type: 'fixed', repay_type: 'bullet', next_payment: { on: '2026-12-20', amount: LOAN_INTEREST },
        maturity_on: '2029-06-20', prepay_fee_rate: 0.7, prepay_fee_waived_from: '2026-12-20', pref_conditions: [] }],
    },
  });
})();
const PERSONAS = { kim, park, lee };

// ---------- 상품·기준 (가상 상품. 실제 iM 금리가 아니다) ----------
const products: Product[] = [
  { product_id: 'prd_ins', kind: 'installment', name: 'iM 스마트적금(가상)', risk: 'deposit', rate_table: [{ term_months: 12, rate: 2.8 }, { term_months: 24, rate: 3.0 }, { term_months: 36, rate: 3.1 }],
    pref_conditions: [
      { condition_id: 'pc_salary', label: '급여이체 월 50만 원 이상 (최근 3개월 중 2개월)', rate_add: 0.3, rule: { type: 'salary_transfer', threshold: 500_000, window: { months: 3, required: 2 } } },
      { condition_id: 'pc_card', label: 'iM카드 실적 월 30만 원 이상 (최근 3개월 중 2개월)', rate_add: 0.2, rule: { type: 'card_spend', threshold: 300_000, window: { months: 3, required: 2 } } },
      { condition_id: 'pc_auto', label: '자동이체 3건 이상', rate_add: 0.1, rule: { type: 'standing_orders', threshold: 3 } },
    ], eligibility: { age_min: 19 }, limit: { monthly_max: 1_000_000 }, checked_on: TODAY },
  { product_id: 'prd_dep', kind: 'deposit', name: 'iM 정기예금(가상)', risk: 'deposit', rate_table: [{ term_months: 6, rate: 3.0 }, { term_months: 12, rate: 3.2 }, { term_months: 24, rate: 3.0 }], pref_conditions: [], eligibility: {}, limit: { min: 1_000_000 }, checked_on: TODAY },
  { product_id: 'prd_credit', kind: 'loan', loan_type: 'credit', name: 'iM 직장인신용대출(가상)', risk: 'loan', rate_table: [{ term_months: 12, rate: 6.2 }], pref_conditions: [], eligibility: { age_min: 19 }, limit: { max: 50_000_000 }, checked_on: TODAY },
  { product_id: 'prd_jeonse', kind: 'loan', loan_type: 'jeonse', name: 'iM 청년전세대출(가상)', risk: 'loan', rate_table: [{ term_months: 24, rate: 4.2 }], pref_conditions: [], eligibility: { age_min: 19, age_max: 39 }, limit: { max: 200_000_000 }, checked_on: TODAY },
];
const policies: Policy[] = [
  { policy_id: 'pol_dg_youth_rent', name: '대구시 청년 전·월세 보증금 대출이자 지원', provider: '대구시',
    eligibility: { age_min: 19, age_max: 39, region: ['대구광역시'], notes: ['무주택', '협약 은행: iM뱅크·농협', '모집 기간 미확인'] },
    benefit: '시가 연 최대 3.5%p 이자 지원, 본인 부담 최저 연 1.5%', windows: [], source_url: 'https://www.heraldk.com/article/2026012017290008765', checked_on: '2026-01-20' },
];
const screens: Screen[] = [
  { screen_id: 'tx_history', title: '거래내역', params: [{ name: 'keyword', type: 'string' }, { name: 'from', type: 'date' }, { name: 'to', type: 'date' }] },
  { screen_id: 'loan_apply', title: '대출 신청', params: [{ name: 'product_id', type: 'string' }, { name: 'prequal_ref', type: 'string' }] },
  { screen_id: 'account_detail', title: '계좌 상세', params: [{ name: 'account_id', type: 'string' }] },
  { screen_id: 'card_bill', title: '카드 청구서', params: [] },
  { screen_id: 'standing_orders', title: '자동이체 관리', params: [] },
];
const reference: Reference = { products, policies, screens };

// ---------- 쓰기 ----------
const here = import.meta.dirname;
const write = (dir: string, name: string, v: unknown) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, name + '.json'), JSON.stringify(v, null, 2) + '\n'); };
for (const [id, p] of Object.entries(PERSONAS)) {
  const dir = join(here, id);
  for (const k of ['customer', 'accounts', 'details', 'transactions', 'standing_orders', 'cards'] as const) write(dir, k, p[k]);
  const dem = p.transactions.filter(t => t.balance_after !== undefined);
  console.log(id + ': 거래 ' + p.transactions.length + '건, 오늘 잔액 ' + p.accounts[0].balance + '원, 가장 적었던 잔액 ' + Math.min(...dem.map(t => t.balance_after!)) + '원');
}
const ref = join(here, '..', 'reference');
write(ref, 'products', reference.products);
write(ref, 'policies', reference.policies);
write(ref, 'screens', reference.screens);
