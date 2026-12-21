// 가상 고객 데이터 생성기. 실행: node data/make.ts
// 같은 씨앗이면 늘 같은 데이터가 나온다. 숫자는 모두 가상이다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Account, Card, Customer, DepositDetail, LoanDetail, Mydata, MydataAccount, Payee, PersonaData, Policy, Product, RateNotice, Reference, Screen, StandingOrder, Transaction } from '../types.ts';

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
// 박: 대구 32세. 빠듯하다. 구독·배달·카페가 많고 월세가 월급 이틀 전에 나간다. 발표 고객 '박종호'(2026-12-15부터 화면에는 이 고객 한 명만 쓴다)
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
  payees?: Omit<Payee, 'customer_id' | 'last_sent_at' | 'last_amount'>[];   // 즉시이체 받는 사람. 최근 보낸 날·금액은 거래에서 찾는다
  limit?: { once: number; daily: number };                                    // 입출금 계좌 이체 한도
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
  const tail = (id: string) => id.slice(-4);   // 화면에 보이는 카드 번호 끝 4자리(가상)
  const cards: Card[] = [
    { card_id: s.chk, customer_id: cid, card_type: 'check', card_name: 'iM 체크카드(가상)', masked_number: '9410-****-****-' + tail(s.chk), brand: 'iM카드', linked_account_id: s.dem, month_spend: checkByMonth['2026-11'] },
    { card_id: s.crd, customer_id: cid, card_type: 'credit', card_name: 'iM 신용카드(가상)', masked_number: '9420-****-****-' + tail(s.crd), brand: 'iM카드', linked_account_id: s.dem, due_on: '2026-12-' + pad(s.credit_due_day), due_amount: creditByMonth['2026-11'], month_spend: creditByMonth['2026-11'], installment_fee_rate: s.fee_rate },
  ];
  // 이체 한도와 받는 사람은 발표 고객에게만 있다. 오늘 쓴 한도와 최근 보낸 돈은 거래에서 계산한다
  const sent = transactions.filter(t => t.account_id === s.dem && t.direction === 'out' && (t.tx_type === 'transfer' || t.tx_type === 'standing_order'));
  const accounts = s.limit ? s.accounts.map(a => a.account_id !== s.dem ? a
    : { ...a, transfer_limit: { ...s.limit!, used_today: sent.filter(t => t.at.startsWith(TODAY)).reduce((x, t) => x + t.amount, 0) } }) : s.accounts;
  const payees: Payee[] | undefined = s.payees?.map(p => {
    const last = sent.filter(t => t.counterparty === p.name).at(-1);
    return { ...p, customer_id: cid, ...(last ? { last_sent_at: last.at, last_amount: last.amount } : {}) };
  });
  return { customer: s.customer, accounts, details: s.details, transactions, standing_orders: s.standing_orders, cards, ...(payees ? { payees } : {}) };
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
        maturity_on: '2027-12-02', prepay_fee_rate: 0.7, prepay_fee_waived_from: '2027-12-02', pref_conditions: [], rate_reset: { months: 6, next_on: '2026-12-02' } } satisfies LoanDetail],
    },
  });
})();

// 박. 월급은 많지만 카드를 많이 쓰고 월세가 월급 이틀 전에 나가 월말이 빠듯하다. 우대조건은 모두 채운다
const park = (() => {
  const DEM = 'acc_1001', INS = 'acc_1002', DEP = 'acc_1003', LOAN = 'acc_1004', C = 'cus_0002';
  const LOAN_BAL = 20_000_000, LOAN_RATE = 7.4, LOAN_INTEREST = Math.round(LOAN_BAL * LOAN_RATE / 100 / 12), INS_MONTHLY = 300_000, INS_PAID = 13;
  const SUBS: [number, string, number][] = [[5, '넷플릭스', 17_000], [8, '유튜브 프리미엄', 14_900], [12, '쿠팡와우', 7_890], [18, '멜론', 10_900], [21, '디즈니플러스', 9_900]];
  return makePersona({
    seed: 20261128, customer: { customer_id: C, name: '박종호', birth_date: '1994-06-02', address: { sido: '대구광역시', sigungu: '달서구' }, job_type: 'employee' },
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
    // 가족·친구에게 보낸 돈(받는 사람 목록의 최근 보낸 돈이 여기서 나온다)
    once: [
      { month: '2026-02', day: 13, dir: 'out', amount: 300_000, memo: '설 용돈', tx_type: 'transfer', counterparty: '어머니', hh: 20 },
      { month: '2026-04', day: 18, dir: 'out', amount: 100_000, memo: '결혼 축의금', tx_type: 'transfer', counterparty: '김민수', hh: 10 },
      { month: '2026-06', day: 12, dir: 'out', amount: 100_000, memo: '생일 축하', tx_type: 'transfer', counterparty: '박지호', hh: 21 },
      { month: '2026-09', day: 23, dir: 'out', amount: 300_000, memo: '추석 용돈', tx_type: 'transfer', counterparty: '어머니', hh: 20 },
      { month: '2026-11', day: 8, dir: 'out', amount: 45_000, memo: '저녁 더치페이', tx_type: 'transfer', counterparty: '김민수', hh: 22 },
    ],
    subs: SUBS,
    payees: [
      { payee_id: 'py_1001', name: '어머니', relation: '가족', bank_name: 'NH농협은행', masked_number: '352-****-1182', favorite: true },
      { payee_id: 'py_1002', name: '박지호', relation: '가족', bank_name: '카카오뱅크', masked_number: '3333-**-***5021', favorite: true },
      { payee_id: 'py_1003', name: '김민수', relation: '친구', bank_name: '신한은행', masked_number: '110-***-482913', favorite: false },
      { payee_id: 'py_1004', name: '집주인 최○○', relation: '집주인', bank_name: 'iM뱅크', masked_number: '508-****-2210', favorite: false },
    ],
    limit: { once: 5_000_000, daily: 10_000_000 },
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
      acct(DEP, C, 'deposit', 'iM 정기예금(가상)', '2025-09-15', 2_000_000, '508-****-7803', 'prd_dep'),   // 18개월. 반년 안에 만기(금리 변동의 재예치 장면)
      acct(LOAN, C, 'loan', CREDIT, '2025-03-10', LOAN_BAL, '508-****-7814', 'prd_credit'),
      acct('acc_1005', C, 'pension', 'iM 연금저축(가상)', '2015-03-02', 30_000_000, '508-****-7825'),   // 연금저축(12-21: 2.6억은 30대 납입 한도 연 1,800만 원으로 불가능해 현실 금액으로). 55세 전엔 못 꺼내 어떤 계산에도 안 들어간다
    ],
    details: {
      deposit: [{ account_id: INS, monthly_amount: INS_MONTHLY, paid_count: INS_PAID, total_count: 24, base_rate: 3.0, pref_rate_applied: 3.6,
        pref_conditions: [{ condition_id: 'pc_salary', status: 'met' }, { condition_id: 'pc_card', status: 'met' }, { condition_id: 'pc_auto', status: 'met' }],
        maturity_on: '2027-11-26', early_termination_rate: 1.0, tax_type: 'normal' },
        { account_id: DEP, base_rate: 3.0, pref_rate_applied: 3.0, pref_conditions: [], maturity_on: '2027-03-15', early_termination_rate: 1.0, tax_type: 'normal' }],
      loan: [{ account_id: LOAN, loan_type: 'credit', rate: LOAN_RATE, rate_type: 'variable', repay_type: 'bullet', next_payment: { on: '2026-12-10', amount: LOAN_INTEREST },
        maturity_on: '2028-03-10', prepay_fee_rate: 0.8, prepay_fee_waived_from: '2028-03-10', pref_conditions: [], rate_reset: { months: 6, next_on: '2027-03-10' } }],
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

// ---------- 마이데이터 (합성) ----------
// 다른 금융사 계좌를 마이데이터로 조회했다고 가정한 값이다. 1차 도구는 읽지 않고 금리 변동 계산(simulate_rate_change)만 읽는다.
// 마이데이터는 조회 전용이라 이 계좌들로 이체·해지·상환을 하지 않는다. 실행은 iM 기능으로만 잇는다.
const MD_ASOF = '2026-11-27T08:30:00+09:00';
const mdAcct = (account_id: string, customer_id: string, institution: string, org_name: string, sector: MydataAccount['sector'], kind: Account['kind'], product_name: string, opened_on: string, balance: number, masked_number: string, rate_pct?: number): MydataAccount =>
  ({ account_id, customer_id, origin: { institution, as_of: MD_ASOF, via: 'mydata' }, kind, product_name, opened_on, status: 'active', balance, masked_number, org_name, sector, ...(rate_pct != null ? { rate_pct } : {}) });
const fetched = (customer_id: string, rows: [institution: string, org_name: string, status: 'ok' | 'failed' | 'not_linked', count?: number][]) =>
  rows.map(([institution, org_name, status, count]) => ({ customer_id, source: 'mydata', institution, org_name, status, ...(count != null ? { count } : {}), as_of: MD_ASOF }));
const consent = (customer_id: string) => [{ customer_id, scope: '은행·카드·할부금융 계좌 기본정보와 금리', granted_at: '2026-09-01T10:00:00+09:00', expires_on: '2027-09-01' }];
const MYDATA: Record<keyof typeof PERSONAS, Mydata> = {
  // 김: 다른 은행에 고정금리 예금(곧 만기)과 수시입출금, 변동금리 신용대출, 할부금융 자동차 할부(고정)가 있다. 토스뱅크는 조회 실패
  kim: { consent: consent('cus_0001'),
    accounts: [
      mdAcct('md_0101', 'cus_0001', 'SHINHAN', '신한은행', '은행', 'deposit', '신한 쏠편한 정기예금(가상)', '2026-02-15', 5_000_000, '110-***-1001'),
      mdAcct('md_0102', 'cus_0001', 'KAKAOBANK', '카카오뱅크', '은행', 'demand', '카카오뱅크 세이프박스(가상)', '2024-05-02', 3_000_000, '3333-**-1002', 2.0),
      mdAcct('md_0103', 'cus_0001', 'IBK', 'IBK기업은행', '은행', 'loan', 'IBK 직장인신용대출(가상)', '2025-04-20', 10_000_000, '010-***-1003'),
      mdAcct('md_0104', 'cus_0001', 'HYUNDAICAP', '현대캐피탈', '할부금융', 'loan', '현대캐피탈 자동차 할부(가상)', '2025-09-01', 6_000_000, 'HC-****-1004'),
    ],
    details: {
      deposit: [{ account_id: 'md_0101', base_rate: 3.1, pref_rate_applied: 3.1, pref_conditions: [], maturity_on: '2027-02-15', early_termination_rate: 1.0, tax_type: 'normal' }],
      loan: [
        { account_id: 'md_0103', loan_type: 'credit', rate: 5.1, rate_type: 'variable', repay_type: 'bullet', next_payment: { on: '2026-12-20', amount: 42_500 }, maturity_on: '2028-04-20', prepay_fee_rate: 0.7, pref_conditions: [], rate_reset: { months: 6, next_on: '2027-04-20' } },
        { account_id: 'md_0104', loan_type: 'credit', rate: 5.9, rate_type: 'fixed', repay_type: 'equal_payment', next_payment: { on: '2026-12-01', amount: 141_000 }, maturity_on: '2029-09-01', prepay_fee_rate: 1.0, pref_conditions: [] },
      ] },
    fetched: fetched('cus_0001', [['SHINHAN', '신한은행', 'ok', 1], ['KAKAOBANK', '카카오뱅크', 'ok', 1], ['IBK', 'IBK기업은행', 'ok', 1], ['HYUNDAICAP', '현대캐피탈', 'ok', 1], ['TOSSBANK', '토스뱅크', 'failed']]) },
  // 박: 예금은 거의 없고 다른 곳의 대출이 많다. 하나은행 마이너스통장은 변동금리, 카드론은 고정. 신한카드는 연결하지 않았다
  park: { consent: consent('cus_0002'),
    accounts: [
      mdAcct('md_0201', 'cus_0002', 'WOORI', '우리은행', '은행', 'demand', '우리 WON 통장(가상)', '2016-03-02', 400_000, '1002-***-2001', 0.1),
      mdAcct('md_0202', 'cus_0002', 'HANA', '하나은행', '은행', 'loan', '하나 마이너스통장(가상)', '2025-01-15', 2_500_000, '620-***-2002'),
      mdAcct('md_0203', 'cus_0002', 'KBCARD', 'KB국민카드', '카드', 'loan', 'KB국민카드 카드론(가상)', '2026-05-08', 3_000_000, 'KB-****-2003'),
    ],
    details: {
      deposit: [],
      loan: [
        { account_id: 'md_0202', loan_type: 'overdraft', rate: 7.2, rate_type: 'variable', repay_type: 'bullet', next_payment: { on: '2026-12-15', amount: 15_000 }, maturity_on: '2027-01-15', limit: 5_000_000, prepay_fee_rate: 0, pref_conditions: [], rate_reset: { months: 3, next_on: '2027-01-15' } },
        { account_id: 'md_0203', loan_type: 'credit', rate: 13.9, rate_type: 'fixed', repay_type: 'equal_payment', next_payment: { on: '2026-12-08', amount: 145_000 }, maturity_on: '2028-05-08', prepay_fee_rate: 1.5, pref_conditions: [] },
      ] },
    fetched: fetched('cus_0002', [['WOORI', '우리은행', 'ok', 1], ['HANA', '하나은행', 'ok', 1], ['KBCARD', 'KB국민카드', 'ok', 1], ['SHINHANCARD', '신한카드', 'not_linked']]) },
  // 이: 대출은 iM 고정금리뿐이고 다른 은행에 수시입출금과 곧 만기인 정기예금이 있다
  lee: { consent: consent('cus_0003'),
    accounts: [
      mdAcct('md_0301', 'cus_0003', 'TOSSBANK', '토스뱅크', '은행', 'demand', '토스뱅크 통장(가상)', '2023-08-01', 2_000_000, '1000-**-3001', 1.8),
      mdAcct('md_0302', 'cus_0003', 'KAKAOBANK', '카카오뱅크', '은행', 'deposit', '카카오뱅크 정기예금(가상)', '2026-01-20', 3_000_000, '3333-**-3002'),
    ],
    details: { deposit: [{ account_id: 'md_0302', base_rate: 3.3, pref_rate_applied: 3.3, pref_conditions: [], maturity_on: '2027-01-20', early_termination_rate: 1.0, tax_type: 'normal' }], loan: [] },
    fetched: fetched('cus_0003', [['TOSSBANK', '토스뱅크', 'ok', 1], ['KAKAOBANK', '카카오뱅크', 'ok', 1]]) },
};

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
  { screen_id: 'installment_apply', title: '적금 가입', params: [{ name: 'product_id', type: 'string' }, { name: 'monthly_won', type: 'number' }, { name: 'term_months', type: 'number' }] },   // 12-09 W3 바뀜(json에만 있던 것을 생성기에 맞춤)
];
// 최근 발표된 금리 변동(실제 발표). 실제 서비스에서는 은행 금리 변경 고시·한국은행 발표를 자동으로 받아 채운다. 가장 최근에 알린 것을 쓴다
// 2026-12-15 확인: 한국은행 통화정책방향(2026.11.26). iM뱅크의 12월 금리 변경 공지는 찾지 못해 넣지 않았다
const rate_notices: RateNotice[] = [
  { notice_id: 'rn_bok_261126', title: '한국은행 기준금리 인상(연 3.00% → 3.25%)', source: '한국은행', announced_on: '2026-11-26', effective_on: '2026-11-26', change_pct: 0.25,
    note: '금융통화위원회 통화정책방향 결정. 다음 결정 때까지 연 3.25%로 운용', source_url: 'https://www.bok.or.kr/portal/bbs/P0000559/view.do?depth=200690&menuNo=200690&nttId=11067084&programType=newsData&relate=Y' },
];
const reference: Reference = { products, policies, screens, rate_notices };

// ---------- 쓰기 ----------
const here = import.meta.dirname;
const write = (dir: string, name: string, v: unknown) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, name + '.json'), JSON.stringify(v, null, 2) + '\n'); };
for (const [id, p] of Object.entries(PERSONAS)) {
  const dir = join(here, id);
  for (const k of ['customer', 'accounts', 'details', 'transactions', 'standing_orders', 'cards'] as const) write(dir, k, p[k]);
  write(dir, 'mydata', MYDATA[id as keyof typeof PERSONAS]);
  if (p.payees) write(dir, 'payees', p.payees);
  const dem = p.transactions.filter(t => t.balance_after !== undefined);
  console.log(id + ': 거래 ' + p.transactions.length + '건, 오늘 잔액 ' + p.accounts[0].balance + '원, 가장 적었던 잔액 ' + Math.min(...dem.map(t => t.balance_after!)) + '원');
}
const ref = join(here, '..', 'reference');
write(ref, 'products', reference.products);
write(ref, 'policies', reference.policies);
write(ref, 'screens', reference.screens);
write(ref, 'rate_notices', reference.rate_notices);
