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

// ---------- 고객 1명: 대구 사는 29세 직장인, 월세, 적금·예금·신용대출 ----------
const customer: Customer = { customer_id: 'cus_0001', birth_date: '1997-03-14', address: { sido: '대구광역시', sigungu: '수성구' }, job_type: 'employee' };

const DEM = 'acc_0001', INS = 'acc_0002', DEP = 'acc_0003', LOAN = 'acc_0004';
const CHK = 'card_0001', CRD = 'card_0002';
const SALARY = 2_100_000, RENT = 450_000, LOAN_BAL = 8_000_000, LOAN_RATE = 6.2;
const LOAN_INTEREST = Math.round(LOAN_BAL * LOAN_RATE / 100 / 12);
const INS_MONTHLY = 500_000, INS_PAID = 13;

const standing_orders: StandingOrder[] = [
  { order_id: 'so_0001', account_id: DEM, order_type: 'transfer', payee: '월세(집주인)', amount: RENT, day: 1, cycle: 'monthly', next_on: '2026-12-01', status: 'active' },
  { order_id: 'so_0002', account_id: DEM, order_type: 'cms', payee: 'SK텔레콤 통신요금', amount: 55_000, day: 2, cycle: 'monthly', next_on: '2026-12-02', status: 'active' },
  { order_id: 'so_0003', account_id: DEM, order_type: 'card_recurring', payee: '넷플릭스', amount: 17_000, day: 5, cycle: 'monthly', next_on: '2026-12-05', status: 'active' },
  { order_id: 'so_0007', account_id: DEM, order_type: 'cms', payee: '수성아파트 관리비', amount: 120_000, day: 10, cycle: 'monthly', next_on: '2026-12-10', status: 'active' },
  { order_id: 'so_0004', account_id: DEM, order_type: 'cms', payee: '한빛생명 보험료', amount: 80_000, day: 20, cycle: 'monthly', next_on: '2026-12-20', status: 'active' },
  { order_id: 'so_0005', account_id: DEM, order_type: 'transfer', payee: '어머니 용돈', amount: 200_000, day: 25, cycle: 'monthly', next_on: '2026-12-25', status: 'active' },
  { order_id: 'so_0006', account_id: DEM, to_account_id: INS, order_type: 'transfer', payee: 'iM 스마트적금', amount: INS_MONTHLY, day: 26, cycle: 'monthly', next_on: '2026-12-26', status: 'active' },
];

// 카드 실적 = 체크카드 + 신용카드. 최근 3개월(9~11월) 중 9월만 30만 원을 넘게 해서 우대조건 하나를 "1개월 채움"으로 만든다.
const CARD_TOTAL: Record<string, number> = { '2026-09': 335_000, '2026-10': 270_000, '2026-11': 245_000 };
const CHECK_SHOPS = [['GS25', '편의점'], ['스타벅스', '카페'], ['이마트', '마트'], ['다이소', '생활'], ['배달의민족', '배달'], ['올리브영', '생활'], ['교보문고', '도서']];
const CREDIT_SHOPS = [['쿠팡', '쇼핑'], ['CGV', '여가'], ['무신사', '쇼핑']];

type Ev = { at: string; tx: Omit<Transaction, 'tx_id' | 'balance_after'> };
const events: Ev[] = [];
const creditByMonth: Record<string, number> = {};
const checkByMonth: Record<string, number> = {};
const lastDay = (m: string) => (m === '2026-11' ? 27 : 28);

for (const m of MONTHS) {
  const acc = (day: number, direction: 'in' | 'out', amount: number, memo: string, tx_type: Transaction['tx_type'], counterparty?: string, hh = 9) => {
    if (m === '2026-11' && day > 27) return;
    events.push({ at: at(m, day, hh), tx: { account_id: DEM, at: at(m, day, hh), direction, amount, memo, tx_type, counterparty } });
  };
  acc(1, 'out', RENT, '월세', 'standing_order', '집주인 박○○');
  acc(2, 'out', 55_000, 'SKT 통신요금', 'cms', 'SK텔레콤');
  acc(5, 'out', LOAN_INTEREST, '대출이자 iM직장인신용', 'transfer', 'iM 직장인신용대출');
  acc(10, 'out', 300_000, 'ATM 출금', 'atm', undefined, 11);
  acc(10, 'out', 120_000, '수성아파트 관리비', 'cms', '수성아파트');
  acc(20, 'out', 80_000, '한빛생명 보험료', 'cms', '한빛생명');
  acc(25, 'in', SALARY, '급여 (주)대구전자', 'transfer', '(주)대구전자', 8);
  acc(25, 'out', 200_000, '어머니 용돈', 'standing_order', '어머니');
  acc(26, 'out', INS_MONTHLY, 'iM 스마트적금', 'standing_order', 'iM 스마트적금');

  // 신용카드 승인: 넷플릭스 + 2건
  let credit = 0;
  const card = (day: number, name: string, category: string, amount: number) => {
    events.push({ at: at(m, day, 19), tx: { card_id: CRD, at: at(m, day, 19), direction: 'out', amount, memo: name, tx_type: 'card', merchant: { name, category }, installment_months: 0 } });
    credit += amount;
  };
  card(5, '넷플릭스', '구독', 17_000);
  if (!CARD_TOTAL[m]) { const [n, c] = [['여행·경조사', '여가'], ['가전', '쇼핑']][Math.floor(rnd() * 2)]; card(1 + Math.floor(rnd() * 27), n, c, between(100_000, 250_000, 1000)); }
  for (let i = 0; i < 2; i++) { const [n, c] = CREDIT_SHOPS[Math.floor(rnd() * CREDIT_SHOPS.length)]; card(1 + Math.floor(rnd() * (lastDay(m) - 1)), n, c, between(20_000, 40_000)); }
  creditByMonth[m] = credit;

  // 체크카드: 목표 실적까지
  const target = CARD_TOTAL[m] ?? between(280_000, 360_000, 1000);
  let left = target - credit, check = 0;
  while (left > 0) {
    const [n, c] = CHECK_SHOPS[Math.floor(rnd() * CHECK_SHOPS.length)];
    const amount = Math.min(left, between(5_000, 45_000));
    const day = 1 + Math.floor(rnd() * lastDay(m));
    events.push({ at: at(m, day, 12), tx: { account_id: DEM, card_id: CHK, at: at(m, day, 12), direction: 'out', amount, memo: n, tx_type: 'card', merchant: { name: n, category: c } } });
    left -= amount; check += amount;
  }
  checkByMonth[m] = check;
}
// 신용카드 결제: 매달 14일에 지난달 승인액
MONTHS.forEach((m, i) => {
  const amount = i === 0 ? 96_000 : creditByMonth[MONTHS[i - 1]];
  events.push({ at: at(m, 14, 7), tx: { account_id: DEM, at: at(m, 14, 7), direction: 'out', amount, memo: 'iM신용카드 결제', tx_type: 'transfer', counterparty: 'iM카드' } });
});

events.sort((a, b) => a.at.localeCompare(b.at));
// 오늘 잔액이 1,800,000원이 되도록 시작 잔액을 정한다
const net = events.reduce((s, e) => s + (e.tx.account_id === DEM ? (e.tx.direction === 'in' ? e.tx.amount : -e.tx.amount) : 0), 0);
const DEM_TODAY = 1_800_000;
let bal = DEM_TODAY - net;
const transactions: Transaction[] = events.map((e, i) => {
  const t: Transaction = { tx_id: 'tx_' + String(i + 1).padStart(4, '0'), ...e.tx };
  if (t.account_id === DEM) { bal += t.direction === 'in' ? t.amount : -t.amount; t.balance_after = bal; }
  return t;
});

const accounts: Account[] = [
  { account_id: DEM, customer_id: 'cus_0001', origin: IM, kind: 'demand', product_name: 'iM 주거래통장', opened_on: '2019-03-02', status: 'active', balance: DEM_TODAY, masked_number: '508-****-1123' },
  { account_id: INS, customer_id: 'cus_0001', origin: IM, kind: 'installment', product_id: 'prd_ins', product_name: 'iM 스마트적금(가상)', opened_on: '2025-11-26', status: 'active', balance: INS_MONTHLY * INS_PAID, masked_number: '508-****-2231' },
  { account_id: DEP, customer_id: 'cus_0001', origin: IM, kind: 'deposit', product_id: 'prd_dep', product_name: 'iM 정기예금(가상)', opened_on: '2025-08-10', status: 'active', balance: 4_000_000, masked_number: '508-****-3340' },
  { account_id: LOAN, customer_id: 'cus_0001', origin: IM, kind: 'loan', product_id: 'prd_credit', product_name: 'iM 직장인신용대출(가상)', opened_on: '2024-12-02', status: 'active', balance: LOAN_BAL, masked_number: '508-****-4459' },
];

const details: PersonaData['details'] = {
  deposit: [
    { account_id: INS, monthly_amount: INS_MONTHLY, paid_count: INS_PAID, total_count: 24, base_rate: 3.0, pref_rate_applied: 3.4,
      pref_conditions: [{ condition_id: 'pc_salary', status: 'met' }, { condition_id: 'pc_card', status: 'unmet' }, { condition_id: 'pc_auto', status: 'met' }],
      maturity_on: '2027-11-26', early_termination_rate: 1.0, tax_type: 'normal' } satisfies DepositDetail,
    { account_id: DEP, base_rate: 3.0, pref_rate_applied: 3.0, pref_conditions: [], maturity_on: '2027-08-10', early_termination_rate: 1.0, tax_type: 'normal' } satisfies DepositDetail,
  ],
  loan: [
    { account_id: LOAN, loan_type: 'credit', rate: LOAN_RATE, rate_type: 'variable', repay_type: 'bullet', next_payment: { on: '2026-12-05', amount: LOAN_INTEREST },
      maturity_on: '2027-12-02', prepay_fee_rate: 0.7, prepay_fee_waived_from: '2027-12-02', pref_conditions: [] } satisfies LoanDetail,
  ],
};

const cards: Card[] = [
  { card_id: CHK, customer_id: 'cus_0001', card_type: 'check', linked_account_id: DEM, month_spend: checkByMonth['2026-11'] },
  { card_id: CRD, customer_id: 'cus_0001', card_type: 'credit', linked_account_id: DEM, due_on: '2026-12-14', due_amount: creditByMonth['2026-11'], month_spend: creditByMonth['2026-11'] },
];

const persona: PersonaData = { customer, accounts, details, transactions, standing_orders, cards };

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
const kim = join(here, 'kim');
write(kim, 'customer', persona.customer);
write(kim, 'accounts', persona.accounts);
write(kim, 'details', persona.details);
write(kim, 'transactions', persona.transactions);
write(kim, 'standing_orders', persona.standing_orders);
write(kim, 'cards', persona.cards);
const ref = join(here, '..', 'reference');
write(ref, 'products', reference.products);
write(ref, 'policies', reference.policies);
write(ref, 'screens', reference.screens);
console.log('kim: 거래 ' + transactions.length + '건, 오늘 잔액 ' + DEM_TODAY + '원, 시작 잔액 ' + (DEM_TODAY - net) + '원');

