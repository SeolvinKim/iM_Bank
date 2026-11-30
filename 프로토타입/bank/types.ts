// 데이터 스키마 v1의 코드 원본. 설계/데이터스키마.md 2~6장과 이름이 같아야 한다 (test.ts가 검사).
export type Won = number;
export type RatePct = number;
export type DateStr = string;
export type DateTimeStr = string;
export type Id = string;

export type Origin = { institution: string; as_of: DateTimeStr };
export type PrefStatus = 'met' | 'unmet' | 'unknown';

// 3장 고객 데이터
export type Customer = {
  customer_id: Id;
  birth_date: DateStr;
  address: { sido: string; sigungu: string };
  job_type: 'employee' | 'self_employed' | 'student' | 'none';
};

export type Account = {
  account_id: Id;
  customer_id: Id;
  origin: Origin;
  kind: 'demand' | 'deposit' | 'installment' | 'loan';
  product_id?: Id;
  product_name: string;
  opened_on: DateStr;
  status: 'active' | 'dormant' | 'closed';
  balance: Won;
  masked_number: string;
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
  linked_account_id?: Id;
  due_on?: DateStr;
  due_amount?: Won;
  month_spend: Won;
};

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
export type BalanceProjection = {
  balance_won: Won; until: DateStr; days: number;
  debits: { on: DateStr; label: string; amount_won: Won }[]; debits_total_won: Won;
  spendable_won: Won; safe_daily_won: Won;
  daily_spend_won: Won; points: { on: DateStr; balance_won: Won }[]; min_balance_won: Won; short_on?: DateStr;
};
export type PrefCheck = { account_id: Id; items: { condition_id: Id; label: string; status: PrefStatus; months_met?: number; missing?: string; rate_add: RatePct }[]; conditions_total: number; conditions_met: number; conditions_unmet: number; missed_rate: RatePct; missed_interest_won: Won; deadline_on: DateStr };
export type GoalPlan = { goal_won: Won; months: number; rate_pct: RatePct; product_id: Id; start_won: Won; monthly_needed_won: Won; capacity_won: Won; within_capacity: boolean; over_capacity_won: Won; months_within_capacity?: number; interest_won: Won; final_balance_won: Won; curve: { month: number; balance_won: Won }[] };
export type BreakCompare = { on: DateStr; termination: Quote; prepayment: Quote; lost_interest_won: Won; saved_interest_won: Won; fee_won: Won; net_won: Won; basis: string[] };
export type RentVsJeonse = {
  deposit_won: Won; max_deposit_won: Won; cash_won: Won; loan_won: Won; loan_limit_won: Won; over_limit_won: Won; loan_rate_pct: RatePct;
  current_rent_won: Won; jeonse_monthly_won: Won; saving_monthly_won: Won;
  policy?: { policy_id: Id; name: string; rate_pct: RatePct; jeonse_monthly_won: Won; saving_monthly_won: Won };
  loan_product_id: Id; basis: string[];
};
export type SalarySplit = {
  salary_day?: number; income_won: Won; fixed_won: Won; fixed_items: { label: string; amount_won: Won }[]; living_won: Won;
  saving_now_won: Won; max_save_won: Won; save_won: Won; left_won: Won; parts: { label: string; amount_won: Won }[];
};
export type Overview = {
  as_of: DateStr;
  card_bill?: { card_id: Id; due_on: DateStr; amount_won: Won };
  loans: { account_id: Id; name: string; balance_won: Won; rate_pct: RatePct; next_on: DateStr; next_amount_won: Won; maturity_on: DateStr }[];
  savings: { account_id: Id; name: string; balance_won: Won; monthly_won?: Won; paid_count?: number; total_count?: number; maturity_on: DateStr }[];
  standing_orders: { payee: string; amount_won?: Won; day: number; next_on: DateStr }[]; standing_total_won: Won;
  salary?: { day: number; last_on: DateStr; last_amount_won: Won; next_on: DateStr };
};
export type Preview = {
  tool: string;
  status: 'needs_approval' | 'blocked';
  auth: 0 | 1 | 2;
  input: Record<string, unknown>;
  fields: { label: string; value: string | number; unit?: 'won' | 'pct' | 'date' }[];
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
export type Rule = { id: string; text: string; check: 'assumption_label' | 'condition_in_text' | 'loss_range' | 'no_invest_execute' | 'compare_basis' | 'no_verdict'; how: string };
export type Scenario = { id: string; utterances: string[]; tools: string[]; buttons: string[]; rules: string[]; expect: Expect };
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
};
export type Reference = { products: Product[]; policies: Policy[]; screens: Screen[] };

