// 데이터 스키마 v1의 코드 원본. 설계/데이터스키마.md 2~6장과 이름이 같아야 한다 (test.ts가 검사).
export type Won = number;
export type RatePct = number;
export type DateStr = string;
export type DateTimeStr = string;
export type Id = string;

export type Origin = { institution: string; as_of: DateTimeStr; via?: 'own' | 'mydata' };   // via가 없으면 iM 자체 데이터
export type PrefStatus = 'met' | 'unmet' | 'unknown';

// 3장 고객 데이터
export type Customer = {
  customer_id: Id;
  name?: string;                 // 화면 인사에 쓰는 가상 이름(발표 고객 박종호)
  birth_date: DateStr;
  address: { sido: string; sigungu: string };
  job_type: 'employee' | 'self_employed' | 'student' | 'none';
};

export type Account = {
  account_id: Id;
  customer_id: Id;
  origin: Origin;
  kind: 'demand' | 'deposit' | 'installment' | 'loan' | 'pension';   // pension: 연금저축. 55세 전엔 못 꺼내 계산(잔액·비상금·목표·금리)에 넣지 않는다
  product_id?: Id;
  product_name: string;
  opened_on: DateStr;
  status: 'active' | 'dormant' | 'closed';
  balance: Won;
  masked_number: string;
  transfer_limit?: { once: Won; daily: Won; used_today: Won };   // 입출금 계좌의 이체 한도(가상)
};

export type DepositDetail = {
  account_id: Id;
  monthly_amount?: Won;
  paid_count?: number;
  total_count?: number;
  base_rate: RatePct;
  pref_rate_applied: RatePct;
  pref_conditions: { condition_id: Id; status: PrefStatus }[];
  maturity_on: DateStr;
  early_termination_rate: RatePct;
  tax_type: 'normal' | 'tax_free' | 'preferential';
};

export type LoanDetail = {
  account_id: Id;
  loan_type: 'credit' | 'overdraft' | 'jeonse' | 'mortgage' | 'deposit_backed';
  rate: RatePct;
  rate_type: 'fixed' | 'variable';
  repay_type: 'bullet' | 'equal_payment' | 'equal_principal';
  next_payment: { on: DateStr; amount: Won };
  maturity_on: DateStr;
  limit?: Won;
  prepay_fee_rate: RatePct;
  prepay_fee_waived_from?: DateStr;
  pref_conditions: { condition_id: Id; status: PrefStatus }[];
  rate_reset?: { months: number; next_on: DateStr };   // 변동금리: 금리를 다시 정하는 주기와 다음 변경일
};

export type Transaction = {
  tx_id: Id;
  account_id?: Id;
  card_id?: Id;
  at: DateTimeStr;
  direction: 'in' | 'out';
  amount: Won;
  balance_after?: Won;
  memo: string;
  tx_type: 'transfer' | 'card' | 'standing_order' | 'cms' | 'atm' | 'interest' | 'fee';
  counterparty?: string;
  merchant?: { name: string; category?: string };
  installment_months?: number;
};

export type StandingOrder = {
  order_id: Id;
  account_id: Id;
  to_account_id?: Id;            // 내 다른 계좌로 보내는 저축 이체. 지출로 세지 않는다
  order_type: 'transfer' | 'cms' | 'card_recurring';
  payee: string;
  amount?: Won;
  day: number;
  cycle: 'monthly' | 'weekly' | 'yearly';
  next_on: DateStr;
  status: 'active' | 'paused';
};

export type Card = {
  card_id: Id;
  customer_id: Id;
  card_type: 'check' | 'credit';
  card_name?: string;            // 화면에 보이는 카드 이름(가상)
  masked_number?: string;
  brand?: string;
  linked_account_id?: Id;
  due_on?: DateStr;
  due_amount?: Won;
  month_spend: Won;
  installment_fee_rate?: RatePct;   // 신용카드 할부 수수료율(연 %)
};

// 즉시이체에서 고르는 받는 사람. last_*는 거래내역(counterparty)에서 계산한다
export type Payee = { payee_id: Id; customer_id: Id; name: string; relation: '가족' | '친구' | '집주인' | '기타'; bank_name: string; masked_number: string; favorite: boolean; last_sent_at?: DateTimeStr; last_amount?: Won };

// 3장 끝: 마이데이터 묶음. 다른 금융사 계좌는 여기로만 들어온다. 지금은 금리 변동 계산(T25)만 읽는다
export type MydataAccount = Account & { org_name: string; sector: '은행' | '카드' | '할부금융' | '보험' | '증권' | '전자금융'; rate_pct?: RatePct };   // rate_pct: 수시입출금 금리
export type FetchResult = { customer_id: Id; source: string; institution: string; org_name: string; status: 'ok' | 'failed' | 'not_linked'; count?: number; as_of: DateTimeStr };
export type Consent = { customer_id: Id; scope: string; granted_at: DateTimeStr; expires_on?: DateStr };
export type Mydata = { consent: Consent[]; accounts: MydataAccount[]; details: { deposit: DepositDetail[]; loan: LoanDetail[] }; fetched: FetchResult[] };

// 4장 상품·기준 데이터
export type Product = {
  product_id: Id;
  kind: Account['kind'];
  loan_type?: LoanDetail['loan_type'];
  name: string;
  risk: 'deposit' | 'loan' | 'invest';
  rate_table: { term_months: number; rate: RatePct }[];
  pref_conditions: PrefCondition[];
  eligibility: { age_min?: number; age_max?: number; income_max?: Won; region?: string[] };
  limit?: { min?: Won; max?: Won; monthly_max?: Won };
  checked_on: DateStr;
};

export type PrefCondition = {
  condition_id: Id;
  label: string;
  rate_add: RatePct;
  rule: {
    type: 'salary_transfer' | 'card_spend' | 'standing_orders' | 'balance' | 'manual';
    threshold?: number;
    window?: { months: number; required: number };
  };
};

export type Policy = {
  policy_id: Id;
  name: string;
  provider: string;
  eligibility: Product['eligibility'] & { notes: string[] };
  benefit: string;
  windows: { from: DateStr; to: DateStr }[];
  source_url: string;
  checked_on: DateStr;
};

export type Prequal = {
  input: { product_id: Id; income: Won; deposit?: Won; existing_debt: Won };
  output: { limit: Won; rate: RatePct; valid_until: DateStr };
};

export type Quote = {
  account_id: Id;
  kind: 'early_termination' | 'prepayment';
  input: { on: DateStr; amount?: Won };
  output: { payout?: Won; payout_at_maturity?: Won; fee?: Won; interest_saved?: Won };
  valid_until: DateStr;
};

export type Screen = { screen_id: Id; title: string; params: { name: string; type: 'string' | 'date' | 'number' }[] };

// 5장 도구의 출력
export type IncomeSummary = { salary_day?: number; monthly_income_won: Won; by_month: { month: string; amount_won: Won }[]; confidence: 'high' | 'low' };
export type SpendSummary = { fixed_won: Won; variable_avg_won: Won; surplus_won: Won; fixed_items: { label: string; amount_won: Won; source: 'standing_order' | 'card' | 'pattern' }[] };
export type UpcomingDebits = { until: DateStr; items: { on: DateStr; label: string; amount_won: Won; from_account_id: Id }[] };
export type PaymentSearch = { keyword: string; count: number; rows: { on: DateStr; merchant: string; amount_won: Won }[]; last_on?: DateStr; last_amount_won?: Won; pay_day?: number; next_expected_on?: DateStr };
// 연금저축처럼 지금 꺼낼 수 없어 계산에서 뺀 돈. 화면이 '왜 이 돈은 안 셌는지' 알려 준다
export type Locked = { won: Won; label: string; note: string };
export type BalanceProjection = {
  locked?: Locked;
  balance_won: Won; until: DateStr; days: number;
  debits: { on: DateStr; label: string; amount_won: Won }[]; debits_total_won: Won;
  spendable_won: Won; safe_daily_won: Won;
  daily_spend_won: Won; points: { on: DateStr; balance_won: Won }[]; min_balance_won: Won; short_on?: DateStr;
  pace: { daily_won: Won; min_balance_won: Won; short_on?: DateStr };   // 이번 달 실제 쓰는 속도로 굴렸을 때. daily_spend_won을 비우면 위 points·min_balance_won·short_on과 같다
  usual_daily_won: Won; usual_points: { on: DateStr; balance_won: Won }[]; usual_min_balance_won: Won; usual_short_on?: DateStr;   // 비교선: 평소(최근 3개월 체크카드·ATM 하루 평균) 속도
};
export type PrefCheck = { account_id: Id; items: { condition_id: Id; label: string; status: PrefStatus; months_met?: number; missing?: string; rate_add: RatePct }[]; conditions_total: number; conditions_met: number; conditions_unmet: number; missed_rate: RatePct; missed_interest_won: Won; deadline_on: DateStr };
export type GoalPlan = { goal_won: Won; months: number; rate_pct: RatePct; product_id: Id; start_won: Won; monthly_needed_won: Won; capacity_won: Won; capacity_message: string; achieved: boolean; can_auto_transfer: boolean; transfer_room_won: Won; within_capacity: boolean; over_capacity_won: Won; months_within_capacity?: number; interest_won: Won; final_balance_won: Won; capacity_balance_won: Won; target_shortfall_won: Won; status_card: { status: 'info' | 'good' | 'warn' | 'bad'; title: string; text: string }; curve: { month: number; balance_won: Won; paid_won: Won; capacity_balance_won: Won }[] };
export type BreakCompare = { on: DateStr; termination: Quote; prepayment: Quote; lost_interest_won: Won; saved_interest_won: Won; fee_won: Won; net_won: Won; basis: string[] };
export type RentVsJeonse = {
  deposit_won: Won; max_deposit_won: Won; cash_won: Won; own_won: Won; cash_left_won: Won; cash_left_months: number; loan_won: Won; loan_limit_won: Won; over_limit_won: Won; loan_rate_pct: RatePct;
  max_own_won: Won; funded_loan_won: Won; monthly_comparison_won: { rent?: Won; jeonse?: Won; supported?: Won }; monthly_comparison_notes: string[]; policy_available: boolean;
  decision: { warning?: string; label?: string; amount_won?: Won; reserve_won?: Won };
  status_card: { status: 'info' | 'good' | 'warn' | 'bad'; title: string; text: string };
  current_rent_won: Won; jeonse_monthly_won: Won; saving_monthly_won: Won;
  policy?: { policy_id: Id; name: string; rate_pct: RatePct; jeonse_monthly_won: Won; saving_monthly_won: Won };
  loan_product_id: Id; basis: string[];
};
export type SalarySplit = {
  salary_day?: number; income_won: Won; fixed_won: Won; fixed_items: { label: string; amount_won: Won }[]; living_won: Won;
  saving_now_won: Won; max_save_won: Won; save_won: Won; left_won: Won; parts: { label: string; amount_won: Won }[];
  saving_order_id?: Id; saving_to_account_id?: Id; saving_account_name?: string;   // 지금 적금으로 가는 자동이체. 저축액을 바꾸는 버튼(W1)이 order_id로 넘긴다
  status_card: { status: 'info' | 'good' | 'warn' | 'bad'; title: string; text: string };
};
export type Overview = {
  as_of: DateStr;
  card_bill?: { card_id: Id; due_on: DateStr; amount_won: Won };
  loans: { account_id: Id; name: string; balance_won: Won; rate_pct: RatePct; next_on: DateStr; next_amount_won: Won; maturity_on: DateStr }[];
  savings: { account_id: Id; name: string; balance_won: Won; monthly_won?: Won; paid_count?: number; total_count?: number; maturity_on: DateStr }[];
  standing_orders: { payee: string; amount_won?: Won; day: number; next_on: DateStr }[]; standing_total_won: Won;
  salary?: { day: number; last_on: DateStr; last_amount_won: Won; next_on: DateStr };
};
export type HabitCut = {       // 습관 하나(구독·카페·배달)를 줄이면 모이는 돈
  category: string; months: number; items: { name: string; monthly_won: Won; count: number }[]; monthly_won: Won;
  cut_pct: number; saved_monthly_won: Won; saved_year_won: Won; interest_won: Won; year_total_won: Won; rate_pct: RatePct; product_id: Id;
  capacity_now_won: Won; capacity_after_won: Won;
  card?: { threshold_won: Won; avg_spend_won: Won; after_won: Won; below_now: boolean; below_after: boolean; interest_won: Won };   // 줄이면 카드 실적 우대조건 기준 아래로 내려가는지
  status_card?: { status: 'info' | 'good' | 'warn' | 'bad'; title: string; text: string };
};
export type InstallmentVsSave = {   // 카드 할부로 사기와 같은 금액을 모아서 사기
  price_won: Won; months: number; card_id: Id; fee_rate_pct: RatePct; installment_monthly_won: Won; installment_fee_won: Won; installment_total_won: Won;
  save_monthly_won: Won; save_months: number; save_interest_won: Won; buy_on: DateStr; rate_pct: RatePct; capacity_won: Won; burden_pct: number; basis: string[];
  purchase_view: { labels: string[]; notes: string[] };
  save_fast?: { months: number; buy_on: DateStr; message: string };
};
export type BonusPlan = {      // 성과급 전액을 각 용도에 쓰는 비교 또는 사용자가 정한 배분 결과
  locked?: Locked;
  bonus_won: Won;
  allocation?: { prepay_won: Won; emergency_won: Won; deposit_won: Won; max_prepay_won: Won; max_emergency_won: Won; prepay_net_won: Won; year_prepay_net_won: Won; year_gain_won: Won; can_prepay: boolean };
  yearly_per_million_won: { prepay?: Won; deposit: Won };
  prepay?: { account_id: Id; amount_won: Won; rate_pct: RatePct; saved_won: Won; fee_won: Won; net_won: Won };
  emergency: { monthly_spend_won: Won; months_now: number; months_after: number };
  deposit: { product_id: Id; rate_pct: RatePct; interest_won: Won };
  basis: string[];
};
export type InterestFlow = {   // 대출로 내는 이자와 예적금으로 받는 이자
  loans: { account_id: Id; name: string; balance_won: Won; rate_pct: RatePct; daily_won: Won; month_won: Won; paid_year_won: Won }[];
  savings: { account_id: Id; name: string; balance_won: Won; rate_pct: RatePct; daily_won: Won; year_won: Won }[];
  loan_daily_won: Won; saving_daily_won: Won; net_daily_won: Won; loan_year_won: Won; saving_year_won: Won; net_year_won: Won; cafe_avg_won?: Won; basis: string[];
  loan_expected_year_won: Won; net_expected_year_won: Won;   // 같은 시점 비교: 앞으로 1년 낼 대출 이자(지금 잔액·금리)와 saving_year_won − 그 값
};
export type RentShare = { rent_won: Won; income_won: Won; share_pct: number; fixed_won: Won; fixed_share_pct: number; left_after_rent_won: Won; parts: { label: string; amount_won: Won }[]; loan_product_id: Id;
  jeonse_deposit_won: Won; jeonse_monthly_won: Won; policy_monthly_won?: Won };
export type PrepayTiming = {   // 중도상환수수료가 없어지는 날까지 기다릴 때와 지금 갚을 때
  account_id: Id; name: string; amount_won: Won; rate_pct: RatePct; fee_now_won: Won; waived_on: DateStr; days_to_waive: number;
  interest_until_waive_won: Won; parked_rate_pct: RatePct; parked_interest_won: Won; net_wait_won: Won; cash_won: Won; payable_won: Won; can_prepay_full: boolean;
  now_better: boolean; diff_won: Won; points: { on: DateStr; fee_won: Won; interest_won: Won; parked_won: Won }[]; basis: string[];
};
export type MaturityPayoff = { // 예적금 만기 돈으로 대출 만기 상환
  saving: { account_id: Id; name: string; maturity_on: DateStr; payout_won: Won; still_to_pay_won: Won };
  loan: { account_id: Id; name: string; maturity_on: DateStr; balance_won: Won };
  gap_days: number; left_won: Won; enough: boolean; events: { on: DateStr; label: string; amount_won: Won }[]; basis: string[];
  months_to_loan: number; short_monthly_won: Won; free_capacity_won: Won; within_capacity: boolean;
  outcome: { label: string; amount_won: Won; detail: string };
  monthly_plan?: { needed_won: Won; capacity_won: Won; labels: string[]; capacity_display_won: Won; budget_message: string };
};
export type EmergencyFund = {  // 수입이 끊겨도 버티는 개월 수
  locked?: Locked;
  monthly_spend_won: Won; demand_won: Won; deposit_won: Won; installment_won: Won; immediate_won: Won; months_demand: number; months_liquid: number; months_all: number;
  target_months: number; target_won: Won; short_won: Won; monthly_to_target_won: Won;
  status_card: { status: 'info' | 'good' | 'warn' | 'bad'; title: string; text: string };
};
export type DebitDayMove = {   // 자동이체 날짜를 옮기기 전과 후의 통장 잔액(월급 포함 40일)
  order_id: Id; payee: string; amount_won: Won; from_day: number; day: number; salary_day: number; daily_spend_won: Won;
  salary_on: DateStr; debit_before_on: DateStr; debit_after_on: DateStr;
  points_before: { on: DateStr; balance_won: Won }[]; points_after: { on: DateStr; balance_won: Won }[];
  min_before_won: Won; min_before_on: DateStr; min_after_won: Won; min_after_on: DateStr; gain_won: Won; short_before_on?: DateStr; short_after_on?: DateStr;
  short_before_won: Won; short_after_won: Won;
  status_card: { status: 'info' | 'good' | 'warn' | 'bad'; title: string; text: string };
};
export type CardTarget = {     // 카드 실적 우대조건까지 이번 달 남은 금액
  account_id: Id; condition_id: Id; label: string; threshold_won: Won; spent_won: Won; remaining_won: Won; deadline_on: DateStr; days_left: number;
  window_months: number; required: number; months_met_before: number; met_now: boolean; counts: boolean; rate_add: RatePct; interest_won: Won;
};
export type TxExplore = {     // 범용 데이터 블록(2026-12-15): 거래를 조건으로 골라 묶고 합계·비교·추세를 낸다. 미리 만든 계산에 없는 조합에 쓴다
  title: string;                 // 무엇을 묶었는지 한 줄(예: '최근 3개월 카페 지출, 달별')
  direction: 'in' | 'out';
  group_by: 'month' | 'category' | 'merchant' | 'weekday';
  category?: string;             // 고른 항목(쉼표로 여럿)
  keyword: string;               // 고른 가맹점·받는 사람. 거래내역 화면 검색어로 넘긴다
  months: number;
  from: DateStr; to: DateStr;
  rows: { label: string; amount_won: Won; count: number; share_pct: number }[];   // 달별이면 달 순서, 그 밖에는 큰 순서
  total_won: Won;
  count: number;
  avg_month_won: Won;            // 한 달 평균
  top?: { label: string; amount_won: Won; share_pct: number };   // 가장 큰 묶음
  trend: 'up' | 'down' | 'flat' | 'none';   // 달별일 때 마지막 온전한 달과 그 전 달 비교. 그 밖에는 none
  change_won: Won;               // 그 두 달의 차이(늘면 양수)
  recent: { on: DateStr; name: string; amount_won: Won }[];   // 최근 거래 5건
  basis: string[];               // 묶은 기준 문장
};

export type RateChange = {     // 시장금리가 바뀐다고 가정할 때 iM 계좌와 마이데이터 계좌의 이자가 언제 얼마나 바뀌나
  rate_change_pct: number; months: number; start_on: DateStr; extra_won: Won; deposit_to: 'iM' | 'other'; deposit_to_name: string; include_mydata: boolean;
  accounts: { account_id: Id; label: string; name: string; org_name: string; via: 'own' | 'mydata'; sector: string; kind: 'deposit' | 'loan'; rate_type: 'demand' | 'fixed' | 'variable';
    balance_won: Won; rate_now_pct: RatePct; rate_after_pct: RatePct; changes_on?: DateStr; monthly_now_won: Won; monthly_after_won: Won; monthly_diff_won: Won; effect_won: Won; note: string }[];
  first_month: { on: DateStr; got_won: Won; paid_won: Won; net_won: Won; got_diff_won: Won; paid_diff_won: Won };
  got_won: Won; paid_won: Won; net_won: Won; base_net_won: Won; diff_won: Won; got_diff_won: Won; paid_diff_won: Won; extra_gain_won: Won;
  curve: { month: number; on: DateStr; net_won: Won; base_net_won: Won }[];
  events: { on: DateStr; label: string; amount_won: Won }[]; next_change_on: DateStr;
  own_count: number; mydata_count: number; variable_loan_count: number; maturing_count: number;
  unchecked: { org_name: string; status: FetchResult['status'] }[];
  status_card: { status: 'info' | 'good' | 'warn' | 'bad'; title: string; text: string }; basis: string[];
  rate_source?: { title: string; source: string; announced_on: DateStr; effective_on: DateStr; source_url: string };   // 변동 폭을 최근 발표에서 가져왔을 때만
};
export type BalanceSum = {  // 금융사별 잔액 합계(T27). 연금저축은 55세 전에 못 꺼내 예금 합계에서 빼고 locked로 따로 준다
  asked: string[];   // 고객이 말한 금융사(비면 연결된 전체)
  orgs: { org_name: string; via: 'own' | 'mydata'; saving_won: Won; usable_won: Won; loan_won: Won; accounts: { name: string; kind: Account['kind']; balance_won: Won }[] }[];
  missing: { org_name: string; reason: 'no_account' | 'not_linked' | 'failed' }[];   // 물었지만 보여 줄 계좌가 없는 금융사
  saving_won: Won; usable_won: Won; loan_won: Won;
  status_card: { status: 'info' | 'good' | 'warn' | 'bad'; title: string; text: string }; basis: string[];
  locked?: Locked;
};
export type Preview = {
  tool: string;
  status: 'needs_approval' | 'blocked';
  auth: 0 | 1 | 2;
  input: Record<string, unknown>;
  fields: { label: string; value: string | number; unit?: 'won' | 'pct' | 'date' }[];
  screen_id?: Id;
  reason?: string;
};
export type Handoff = { screen_id: Id; params: Record<string, string | number>; auth: 0 | 1 | 2 };

// 6장 카탈로그
export type JsonSchema = Record<string, unknown>;
export type Source = { id: string; name: string; entity: string; status: 'synthetic' | 'requested' | 'confirmed'; field_map?: Record<string, string> };
export type Tool = {
  id: string;
  name: string;
  call: 'model' | 'button' | 'internal';
  description: string;
  reads: string[];
  uses?: string[];
  inputSchema: JsonSchema;
  output: string;
  effect?: 'execute' | 'handoff' | 'notify';
  auth?: 0 | 1 | 2;
  risk?: 'none' | 'deposit' | 'loan' | 'invest';
};
export type Rule = { id: string; text: string; check: 'assumption_label' | 'condition_in_text' | 'loss_range' | 'no_invest_execute' | 'compare_basis' | 'no_verdict' | 'no_advice'; how: string };
export type Scenario = { id: string; utterances: string[]; personas: string[]; tools: string[]; buttons: string[]; rules: string[]; expect: Expect };
export type Expect = {
  calls: { tool: string; args?: Record<string, unknown> }[];
  parts: { chart?: [number, number]; slider?: [number, number]; button?: [number, number] };
  numbers: { path: string; label: string }[];
  slider?: { tool: string; arg: string };
  button?: { tool: string; with?: Record<string, unknown>; bind?: Record<string, string> };
};

// 한 고객의 데이터 묶음 (data/<persona>/)
export type PersonaData = {
  customer: Customer;
  accounts: Account[];
  details: { deposit: DepositDetail[]; loan: LoanDetail[] };
  transactions: Transaction[];
  standing_orders: StandingOrder[];
  cards: Card[];
  mydata?: Mydata;   // 마이데이터로 조회한 다른 금융사 데이터(합성)
  payees?: Payee[];  // 즉시이체 받는 사람(발표 고객만)
};
// 최근 발표된 금리 변동(한국은행 결정·은행 금리 변경 고시). '이번 금리 변동'처럼 폭을 말하지 않은 금리 변동 질문은 가장 최근에 알린 것을 쓴다
export type RateNotice = { notice_id: Id; title: string; source: string; announced_on: DateStr; effective_on: DateStr; change_pct: number; note: string; source_url: string };
export type Reference = { products: Product[]; policies: Policy[]; screens: Screen[]; rate_notices: RateNotice[] };

