// 설계/catalog/a2ui_catalog.json을 만든다: A2UI 기본 부품 8개 + iM 부품(src/parts.js) + 은행 함수(tools.json의 질문 단위 도구).
// 부품은 src/parts.js, 지시문은 이 파일을 고치고 npm run catalog (만든 뒤 check_catalog.mjs로 검사한다).
import fs from 'node:fs';
import path from 'node:path';
import { PARTS } from './src/parts.js';
import { harvest } from './src/repair.js';
const DIR = path.resolve(import.meta.dirname, '../../설계/catalog');
const basic = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'node_modules/@a2ui/web_core/src/v1_0/schemas/catalogs/basic/catalog.json'), 'utf8'));
const tools = JSON.parse(fs.readFileSync(path.join(DIR, 'tools.json'), 'utf8')).tools;
const CT = n => ({ $ref: 'common_types.json#/$defs/' + n });
const pickOf = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));

const TYPE = { string: 'DynamicString', number: 'DynamicNumber', strings: 'DynamicStringList', value: 'DynamicValue', bool: 'DynamicBoolean' };
const prop = p => (p.e ? { type: 'string', enum: p.e, ...(p.d ? { description: p.d } : {}) } : { ...CT(TYPE[p.t]), ...(p.d ? { description: p.d } : {}) });
const IM_COMPONENTS = Object.fromEntries(Object.entries(PARTS).map(([name, s]) => [name, {
  type: 'object', description: s.d,
  properties: { component: { const: name }, ...Object.fromEntries(Object.entries(s.props).map(([k, p]) => [k, prop(p)])), weight: { $ref: '#/$defs/Weight' } },
  required: ['component', ...s.req],
}]));

// 질문 단위 도구의 출력 필드 (데이터스키마.md 5장). pick 설명에 쓴다
const OUTPUT = {
  PaymentSearch: 'keyword, count, rows[] {on, merchant, amount_won}, last_on, last_amount_won, pay_day, next_expected_on',
  BalanceProjection: 'balance_won(지금 잔액), until(다음 급여일), days, debits[] {on, label, amount_won}(그때까지 나갈 돈 목록), debits_total_won, spendable_won(쓸 수 있는 돈 = 잔액 − 나갈 돈), safe_daily_won(하루에 쓸 수 있는 돈), daily_spend_won(기본은 이번 달 실제 소비 속도, 입력하면 고객 가정), points[] {on, balance_won}, min_balance_won, short_on(잔액이 0 아래로 가는 첫날, 없으면 비어 있음), usual_daily_won(평소 3개월 하루 평균), usual_points[] {on, balance_won}(평소 속도 기준 잔액), usual_min_balance_won(평소 속도 기준 최저 잔액), usual_short_on(평소 속도 기준 첫 부족일, 없으면 비어 있음), pace {daily_won(이번 달 실제 하루 지출), min_balance_won, short_on}(이번 달 속도대로 쓰면), locked {won, label, note}(꺼낼 수 없어 계산에서 뺀 돈. 있을 때만)',
  'PrefCheck[]': '계좌별 배열. [0].account_id, [0].items[] {condition_id, label, status, months_met, missing, rate_add}, [0].conditions_total, [0].conditions_met(채운 조건 수), [0].conditions_unmet(놓친 조건 수), [0].missed_rate(놓친 우대금리), [0].missed_interest_won, [0].deadline_on(이번 달 실적 마감일)',
  GoalPlan: 'goal_won, months, rate_pct, product_id, start_won(지금 모은 돈), monthly_needed_won(매달 필요한 돈), capacity_won(고객의 저축 여력), capacity_message(여력 안인지, 여력대로면 몇 개월 걸리는지 알리는 문장), achieved(목표 달성 여부), can_auto_transfer(자동이체 가능 여부), transfer_room_won(기존 적금 이체를 뺀 월 저축 여력), within_capacity, over_capacity_won(월 납입 부족액), months_within_capacity(여력만큼 넣으면 걸리는 개월), interest_won, final_balance_won, capacity_balance_won(저축 여력대로 모은 기한 끝 금액), target_shortfall_won(기한 끝에 목표까지 부족한 금액), status_card {status, title, text}(조절값에 맞춰 바뀌는 은행 상태 문장), curve[] {month, balance_won, paid_won(이자를 뺀, 그때까지 넣은 돈), capacity_balance_won(저축 여력대로 모은 금액)}',
  BreakCompare: 'on, net_won(깨서 갚으면 남는 돈 = 아끼는 이자 − 잃는 이자 − 수수료. 0보다 작으면 손해), lost_interest_won, saved_interest_won, fee_won, basis[](비교 기준 문장), termination {account_id, input {on}, output {payout, payout_at_maturity}, valid_until}, prepayment {account_id, input {on, amount}, output {fee, interest_saved}, valid_until}',
  RentVsJeonse: 'deposit_won(전세 보증금), max_deposit_won(가진 돈과 대출 한도로 닿을 수 있는 최대 보증금), cash_won(가진 돈), own_won(보증금 중 내 돈), max_own_won(내 돈 조절 상한), cash_left_won(보증금에 넣고 남는 돈), cash_left_months(그 돈이 한 달 생활비의 몇 달치), loan_won(필요한 전세대출), loan_limit_won, funded_loan_won(한도 내 전세대출), over_limit_won(보증금 부족액), loan_rate_pct, current_rent_won(지금 월세), monthly_comparison_won {rent, jeonse, supported}(보증금 부족 시 비어 있음), monthly_comparison_notes[](비교 카드 설명. 지원 여부 미확인 표시 포함), decision {warning, label, amount_won, reserve_won}(보증금 부족 안내 또는 월 부담 차이와 비상금), status_card {status, title, text}(보증금 부족·지원 미확인 가정·비상금 안내), jeonse_monthly_won(가정한 대출액 기준 전세 월 부담), saving_monthly_won(월세보다 덜 드는 돈. 0보다 작으면 더 든다), policy_available(지역·연령 조건 해당), policy {policy_id, name(지원 이름), rate_pct(지원 후 내가 내는 금리), jeonse_monthly_won(지원 시 전세 월 부담), saving_monthly_won(지원 시 월세보다 덜 드는 돈)}(대구시 이자 지원을 받는 경우. rate_pct는 지원율이 아니라 지원 뒤 본인 부담 금리), loan_product_id, basis[](비교 기준 문장)',
  SalarySplit: 'salary_day, income_won(월급), fixed_won(나갈 돈), fixed_items[] {label, amount_won}, living_won(생활비 평균), saving_now_won(지금 저축), saving_order_id(기존 적금 자동이체 ID, 없으면 생략), saving_to_account_id(적금 입금 계좌 ID, 없으면 생략), saving_account_name(적금 계좌명, 없으면 생략), max_save_won(저축할 수 있는 최대 금액), save_won(저축할 돈), left_won(남는 돈), parts[] {label, amount_won}(나갈 돈·생활비·저축·남는 돈 네 조각), status_card {status, title, text}(조절값에 맞춰 바뀌는 남는 돈·부족 안내)',
  Overview: 'as_of, card_bill {card_id, due_on(결제일), amount_won(결제 금액)}, loans[] {account_id, name, balance_won, rate_pct, next_on(다음 이자 납입일), next_amount_won, maturity_on}, savings[] {account_id, name, balance_won, monthly_won, paid_count(낸 개월), total_count, maturity_on}(적금이 먼저), standing_orders[] {payee, amount_won, day, next_on}(날짜 순), standing_total_won(매달 자동이체 합계), salary {day, last_on, last_amount_won, next_on(다음 월급일)}',
  HabitCut: 'category, months(평균 낸 개월 수), items[] {name, monthly_won, count}(가맹점별 한 달 평균, 큰 순서), monthly_won(한 달 합계), cut_pct(줄이는 비율), saved_monthly_won(매달 아끼는 돈), saved_year_won, interest_won(12개월 적금 이자, 세후), year_total_won(1년 모이는 돈), rate_pct, product_id, capacity_now_won(지금 저축 여력), capacity_after_won(줄이면 저축 여력), card {threshold_won, avg_spend_won(최근 카드 실적 평균), after_won(줄이면), below_now, below_after(줄이면 우대조건 기준 아래), interest_won(그 조건의 우대이자)}(카드 실적 우대조건이 있을 때만), status_card {status, title, text}(카드 실적 기준 충족·미달 안내)',
  InstallmentVsSave: 'price_won(물건값), months(할부 개월), card_id, fee_rate_pct(할부 수수료율), installment_monthly_won(할부로 매달 내는 돈), installment_fee_won(할부 수수료 합계), installment_total_won, save_monthly_won(모으기로 매달 넣는 돈), save_months(모으는 데 걸리는 개월), save_interest_won, buy_on(모아서 살 수 있는 날), purchase_view {labels, notes}(구매 시점과 월 납입 기준), save_fast(저축 여력이 할부금보다 클 때만) {months, buy_on, message(여력을 모두 모으면 언제 살 수 있는지 알리는 문장)}, rate_pct(적금 금리), capacity_won(저축 여력), burden_pct(매달 내는 돈이 저축 여력의 몇 %), basis[](비교 기준 문장)',
  BonusPlan: 'bonus_won, allocation {prepay_won, emergency_won, deposit_won, max_prepay_won, max_emergency_won, year_prepay_net_won(1년 동안 아끼는 대출 이자, 수수료 차감), year_gain_won(1년 동안 아끼는 대출 이자 + 예금 이자), can_prepay}, yearly_per_million_won {prepay, deposit}(100만 원을 1년 두면 상환으로 아끼는 이자와 예금 세후 이자), prepay {account_id, rate_pct}, emergency {monthly_spend_won, months_now(지금 비상금 개월), months_after(넣은 뒤 개월)}, deposit {product_id, rate_pct, interest_won(1년 세후 이자)}, basis[], locked {won, label, note}(꺼낼 수 없어 계산에서 뺀 돈. 있을 때만)',
  InterestFlow: 'loans[] {account_id, name, balance_won, rate_pct, daily_won, month_won, paid_year_won}, savings[] {account_id, name, balance_won, rate_pct, daily_won, year_won}, loan_daily_won(하루 대출 이자), saving_daily_won(하루 예적금 이자), net_daily_won(받는 이자 − 내는 이자, 하루), loan_year_won(최근 12개월 낸 대출 이자), saving_year_won(1년 받는 예적금 이자, 세후), net_year_won(예상 예적금 이자 − 과거 실납부 이자), loan_expected_year_won(향후 1년 예상 대출 이자), net_expected_year_won(향후 1년 예상 이자 차이), cafe_avg_won(카페 한 번 평균 결제), basis[](계산 기준 문장)',
  RentShare: 'rent_won(월세), income_won(월급 평균), share_pct(월세 비율 %), fixed_won(고정지출), fixed_share_pct(고정지출 비율 %), left_after_rent_won(월세 내고 남는 돈), parts[] {label, amount_won}(월세·그 밖의 고정지출·남는 월급 세 조각), loan_product_id(전세대출 상품), jeonse_deposit_won, jeonse_monthly_won(같은 집을 전세로 옮기면 한 달에 드는 돈), policy_monthly_won(대구시 이자 지원을 받는 경우, 지역 밖이면 없음)',
  PrepayTiming: 'account_id, name, amount_won(갚을 돈), rate_pct, fee_now_won(지금 갚으면 수수료), waived_on(수수료 없어지는 날), days_to_waive, interest_until_waive_won(기다리는 동안 더 내는 이자), parked_rate_pct, parked_interest_won(갚을 돈을 그동안 예금에 두면 버는 이자, 세후), net_wait_won(더 내는 이자 − 예금 이자), cash_won(지금 통장·예금 잔액), payable_won(지금 갚을 수 있는 금액), can_prepay_full(전액 상환 가능 여부), now_better, diff_won(net_wait_won − 수수료), points[] {on, fee_won(그날 갚을 때 수수료), interest_won(그날까지 더 낸 이자), parked_won(그날까지 예금 이자)}, basis[](비교 기준 문장)',
  MaturityPayoff: 'saving {account_id, name, maturity_on, payout_won(만기에 받는 돈), still_to_pay_won(앞으로 더 넣을 돈)}, loan {account_id, name, maturity_on, balance_won(만기에 갚을 돈)}, gap_days(두 만기 사이 날 수), left_won(갚고 남는 돈. 모자라면 0보다 작다), enough, events[] {on, label, amount_won}(만기 일정, 날짜 순), months_to_loan, short_monthly_won(모자라면 대출 만기까지 매달 모아야 하는 돈), free_capacity_won(지금 적금을 뺀 저축 여력), within_capacity, outcome {label, amount_won(남는 돈 또는 부족액), detail}, monthly_plan {needed_won(매달 필요한 저축), capacity_won(월 저축 여력), labels, capacity_display_won(여력 또는 적자의 크기), budget_message}(부족하고 만기 전일 때만), basis[]',
  BalanceSum: 'asked[](고객이 말한 금융사), orgs[] {org_name(금융사), via, saving_won(예금 합계), usable_won(입출금), loan_won(대출), accounts[] {name, kind, balance_won}}, missing[] {org_name, reason}(물었지만 계좌가 없거나 연결하지 않은 금융사), saving_won(예금 합계), usable_won(바로 쓸 수 있는 입출금), loan_won(갚아야 할 대출), status_card {status, title, text}, basis[](계산 기준 문장), locked {won, label, note}(꺼낼 수 없어 뺀 연금저축)',
  EmergencyFund: 'monthly_spend_won(한 달에 쓰는 돈), demand_won, deposit_won, installment_won, immediate_won(바로 쓸 수 있는 통장·예금 잔액), months_demand(통장만 개월), months_liquid(통장+예금 개월), months_all(적금까지 개월), target_months(목표 개월), target_won, short_won(목표까지 모자라는 돈), monthly_to_target_won(12개월에 모으려면 매달), status_card {status, title, text}(목표 개월에 맞춰 바뀌는 달성·부족 안내), locked {won, label, note}(꺼낼 수 없어 계산에서 뺀 돈. 있을 때만)',
  DebitDayMove: 'order_id, payee, amount_won, from_day(기존 이체일), day(변경 이체일), salary_day, daily_spend_won, salary_on(다음 급여일), debit_before_on(다음 기존 이체일), debit_after_on(다음 변경 이체일), points_before[] {on, balance_won}(기존 40일 잔액), points_after[] {on, balance_won}(변경 후), min_before_won, min_before_on, min_after_won, min_after_on, gain_won(최저 잔액 차이), short_before_won, short_after_won(최저점의 부족액), short_before_on, short_after_on(잔액이 음수가 되는 첫날), status_card {status, title, text}(이체일·생활비에 맞춰 바뀌는 잔액 변화 안내)',
  RateChange: 'rate_change_pct(금리 변동 폭 %p, 가정), rate_source {title, source, announced_on, effective_on, source_url}(변동 폭을 가져온 최근 금리 발표. 있을 때만), months(계산 기간), start_on(계산 시작일), extra_won(더 넣은 돈), deposit_to, deposit_to_name(더 넣은 통장), include_mydata, accounts[] {account_id, label(계좌 이름과 금리 유형·바뀌는 때), name, org_name(금융사), via, sector(업권), kind, rate_type, balance_won, rate_now_pct, rate_after_pct, changes_on(바뀌는 날), monthly_now_won, monthly_after_won, monthly_diff_won, effect_won(한 달 이자 손익 변화), note}(iM 계좌와 마이데이터 계좌), first_month {on, got_won(다음 달 받는 이자), paid_won(다음 달 내는 이자), net_won, got_diff_won, paid_diff_won}, got_won(기간 동안 받는 이자), paid_won(기간 동안 내는 이자), net_won, base_net_won, diff_won(금리 그대로일 때보다 이자 손익), got_diff_won, paid_diff_won, extra_gain_won(더 넣은 돈으로 늘어나는 이자), curve[] {month, on, net_won(그 달 이자 손익·금리 변동), base_net_won(그 달 이자 손익·금리 그대로)}(달마다 받는 이자 − 내는 이자. 차이가 아니라 그 달 금액이고, −면 내는 이자가 더 많다), events[] {on, label, amount_won}(금리 변경일·만기 일정), next_change_on(다음 대출 금리 변경일), own_count, mydata_count, variable_loan_count, maturing_count, unchecked[] {org_name, status}(조회하지 못한 금융사), status_card {status, title, text}(변동 폭·기간에 맞춰 바뀌는 결론 문장), basis[](계산 기준 문장)',
  TxExplore: 'title(무엇을 어떻게 묶었는지 한 줄), direction, group_by, category, keyword, months(기간 개월), from, to, rows[] {label, amount_won, count, share_pct}(묶음별 합계. 달별이면 달 순서), total_won(합계), count(거래 건수), avg_month_won(한 달 평균), top {label, amount_won, share_pct}(가장 큰 묶음), trend(up 늘어남, down 줄어듦, flat 비슷함, none), change_won(최근 두 달 차이), recent[] {on, name, amount_won}(최근 거래), basis[](묶은 기준 문장)',
  CardTarget: 'account_id, condition_id, label, threshold_won(월 실적 기준), spent_won(이번 달 쓴 금액), remaining_won(더 써야 하는 금액), deadline_on, days_left, window_months, required(채워야 하는 달 수), months_met_before(지난 달들 중 채운 달), met_now(이미 조건 충족), counts(이번 달 채우면 조건이 충족되는지), rate_add, interest_won(조건을 채우면 더 받는 이자)',
};
const dyn = s => ({ integer: 'DynamicNumber', number: 'DynamicNumber', string: 'DynamicString', boolean: 'DynamicBoolean' })[s.type] ?? 'DynamicValue';
const range = s => [s.minimum != null && 'min ' + s.minimum, s.maximum != null && 'max ' + s.maximum].filter(Boolean).join(', ');
const desc = s => [s.description, range(s) && '(' + range(s) + ')', s['x-user-assumption'] && '고객 가정 입력'].filter(Boolean).join(' ');
const bankFn = t => ({
  type: 'object',
  description: t.description + '\n출력(' + t.output + '): ' + OUTPUT[t.output] +
    '\npick: 쓸 값의 경로. "monthly_needed_won", "options[0].final_won"처럼 쓰고, "curve[].balance_won"의 []는 배열의 모든 항목이다. 경로 배열을 주면 값 배열을 돌려준다.',
  returnType: 'any',
  properties: {
    '@call': { const: t.name },
    args: {
      type: 'object',
      properties: {
        pick: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], description: '쓸 출력 값의 경로' },
        ...Object.fromEntries(Object.entries(t.inputSchema.properties).map(([k, s]) => [k, { ...CT(dyn(s)), description: desc(s) }])),
      },
      required: ['pick', ...(t.inputSchema.required ?? [])],
      unevaluatedProperties: false,
    },
  },
  required: ['@call', 'args'],
});
const formatWon = {
  type: 'object',
  description: '원 금액을 화면 표기로 바꾼다. 큰 금액은 억·만 단위를 쓰고 그 밖에는 천 단위 쉼표를 쓴다. 끝 글자가 "원"이므로 뒤에는 "이에요", "을"을 붙인다.',
  returnType: 'string',
  properties: { '@call': { const: 'formatWon' }, args: { type: 'object', properties: { value: { ...CT('DynamicNumber'), description: '원 금액' } }, required: ['value'], unevaluatedProperties: false } },
  required: ['@call', 'args'],
};

const model = tools.filter(t => t.call === 'model'), buttons = tools.filter(t => t.call === 'button');
for (const t of model) if (!OUTPUT[t.output]) throw new Error('OUTPUT에 ' + t.output + '의 출력 필드 목록을 더한다 (' + t.name + ')');
// 버튼 인자에 허용 값과 설명을 함께 적는다. 빼면 모델이 화면 이름 같은 값을 지어낸다
const arg = (k, s, req) => k + (req.includes(k) ? '' : '?') + ': ' + (s.enum ? s.enum.map(v => JSON.stringify(v)).join('|') : s.type === 'integer' ? 'number' : s.type) + (s.description ? ' /* ' + s.description + ' */' : '');
const SCREENS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../bank/reference/screens.json'), 'utf8')).map(x => '"' + x.screen_id + '"(' + x.title + ')').join(', ');
// 틀 예시 셋. 구성이 서로 다르다는 것을 보여 준다. 함수·버튼 이름은 자리 표시라 정답 화면을 알려 주지 않는다
const EXAMPLE = `## 틀 예시 (calc_tool, some_action은 자리 표시다. 위의 실제 은행 함수와 버튼을 쓴다. 구성은 질문마다 달라야 한다. 아래 셋을 그대로 따라 하지 않는다)
세 예시는 첫 부품·색·배치가 모두 다르다. 상황에 맞는 것을 맨 위에 둔다. 모든 화면을 Stat으로 시작하지 않는다.

예시 1 (목표·달성): 게이지로 시작 + 결론 숫자 + 조절
<a2ui>
surface("ex1")
gauge = Progress(label="목표 대비", value=calc_tool("total_won", $/amount), max=calc_tool("target_won", $/amount), unit="원", shape="ring", tone="green")
head = Stat(label="1년 뒤 모이는 돈", value=calc_tool("total_won", $/amount), unit="원", size="lg", style="tinted", tone="teal")
control = Knobs("calc_tool")
runLabel = Text("이 금액으로 자동이체 미리 보기")
run = Button(runLabel, "primary", Event("some_action", {monthly_won: $/amount}))
more = FollowUps(["기간을 2년으로 늘리면?", "지금 넣는 돈은 얼마야?"])
root = Column([gauge, head, control, run, more])
</a2ui>

예시 2 (주의·일정과 구성): 주의 상자로 시작 + 구성 + 일정 + 접어 둔 기준
<a2ui>
surface("ex2")
alert = Callout(title="알아 두세요", text=formatString("\${formatDate(value:\${calc_tool(pick:'next_on')}, format:'M월 d일')}에 큰 돈이 나가요"), status="warn")
mix = Share(labels=calc_tool("parts[].label"), values=calc_tool("parts[].amount_won"), shape="donut", center="이번 달")
plan = Timeline(dates=calc_tool("items[].on"), labels=calc_tool("items[].label"), values=calc_tool("items[].amount_won"), tone="orange")
basis = Notes(items=calc_tool("basis"), title="계산 기준", fold=true)
goLabel = Text("그 전에 알림 받기")
go = Button(goLabel, "primary", Event("some_action", {on: calc_tool("next_on")}))
more = FollowUps(["다음 달은 어때?", "가장 큰 지출은 뭐야?"])
root = Column([alert, mix, plan, basis, go, more])
</a2ui>

예시 3 (선택지 비교와 변화): 비교 카드로 시작 + 가장 적을 때를 찍은 곡선 + 조절 + 접어 둔 기준
<a2ui>
surface("ex3")
cards = Compare(labels=["지금처럼", "바꾸면"], values=calc_tool(["keep_won", "change_won"], $/years), unit="원", notes=["매달 그대로", "매달 조금 더"], tone="violet")
trend = LineChart(labels=calc_tool("points[].on", $/years), values=calc_tool("points[].balance_won", $/years), labelUnit="날짜", shape="area", mark="min", tone="violet")
control = Knobs("calc_tool")
basis = Notes(items=calc_tool("basis", $/years), title="비교 기준", fold=true)
goLabel = Text("바꾸는 절차 보기")
go = Button(goLabel, "primary", Event("some_action", {id: calc_tool("id", $/years)}))
more = FollowUps(["기간을 늘리면?", "바꾸는 데 수수료가 있어?"])
root = Column([cards, trend, control, basis, go, more])
</a2ui>`;
const BUTTONS = buttons.map(t => '  - ' + t.name + '(' + Object.entries(t.inputSchema.properties).map(([k, s]) => arg(k, s, t.inputSchema.required ?? [])).join(', ') + '): ' + t.description.split('.')[0]).join('\n');
const INSTRUCTIONS = [
  'For layout, use the Row and Column components to organize other components.',
  'To put data or function results into text, use formatString("...${expression}...").',
  '',
  '## iM뱅크 홈 대화 규칙',
  '',
  '### 숫자와 표기',
  '- 금액, 날짜, 계산 결과는 은행 함수(' + model.map(t => t.name).join(', ') + ')에서만 가져온다. 숫자를 직접 쓰지 않는다. 첫 인자 pick으로 출력의 어느 값을 쓸지 고른다.',
  '- 금액은 원 단위다. 글자에 넣을 때는 formatWon으로 바꾼다. 부품(Stat, Bars, Share, Progress 등)에는 원 값을 그대로 넣고 unit="원"을 준다.',
  "- 날짜(YYYY-MM-DD)를 글자로 보일 때는 formatDate(value:..., format:'M월 d일')를 쓴다.",
  '- 함수 표기는 두 가지다. 섞으면 값이 비거나 화면이 통째로 그려지지 않는다.',
  "  - formatString 글자 안: ${plan_goal(pick:'monthly_needed_won', goal_won:${/goal_won}, months:${/months})}처럼 '이름:값', 경로는 ${/months}",
  '  - 글자 밖(부품 인자, Event의 context): plan_goal("monthly_needed_won", $/goal_won, $/months)처럼 순서대로, 또는 이름=값. 경로는 $/months',
  '- 한 부품은 한 줄에 쓴다. 괄호 안에서 줄을 바꾸지 않는다. 첫 줄은 surface("이름")다.',
  '- root에는 부품을 직접 만든다. 자식은 따옴표 없이 부품 이름만 쓴다: root = Column([head, chart]).',
  '- Slider의 label, min, max에는 글자와 숫자를 직접 넣는다. 부품 이름을 넣는 곳은 Button의 child와 Column·Row·Card·List의 자식뿐이다.',
  '- 조건을 바꾸는 값은 Slider를 데이터 모델 경로에 묶고 같은 경로를 함수 인자에 넣는다. 처음 값을 질문에서 알 수 없으면(하루 지출, 전세 보증금, 저축할 돈 등) 경로를 비워 둔다. 앱이 은행 기본값으로 채운다.',
  '',
  '### 화면 구성: 질문마다 다르게, 내용에 맞게',
  '- 정해진 순서나 틀은 없다. 다만 맨 위는 질문에 대한 결론이고, 맨 아래는 은행 기능 버튼과 FollowUps다.',
  '- 결론은 은행 계산에서 가져온다. 모든 화면을 Stat + Tag로 시작하지 말고, 한 화면의 Stat은 최대 두 개다. 부족·주의는 Callout(warn/bad)와 orange/red, 달성·여유는 Progress(ring/half)와 teal/green, 비교는 Compare와 violet/blue, 일정은 Timeline처럼 데이터와 상황이 첫 부품과 색을 결정한다.',
  '- 내용의 성격에 맞는 부품을 고른다:',
  '  - 결론 숫자 하나 → Stat. 세 개 이상의 근거 수치 → KeyValue',
  '  - 기준·목표·한도에 얼마나 찼나 → Progress (bar, ring, half 중에서)',
  '  - 전체가 어떻게 나뉘나 → Share (band, donut 중에서)',
  '  - 언제 무엇이 나가나 → Timeline',
  '  - 선택지 2~4개 비교 → Compare',
  '  - 금액 크기 비교 → Bars. 시간에 따른 변화 → LineChart (area, line 중에서). 넣은 돈과 이자를 나눠 보이려면 base, 세로 눈금은 axis=true',
  '  - 들어온 돈에서 여러 항목을 뺀 계산 내역 → Waterfall',
  '  - 순서가 있는 절차 → Steps. 고객이 직접 챙길 할 일 → Todo',
  '  - 조건을 채웠나 → Checklist. 계산에 쓴 값 → KeyValue. 기준 문장 → Notes(title, fold=true)',
  '  - 주의·기회 한마디 → Callout. 상태 한 단어 → Tag',
  '- 시각 부품은 한 화면에 2~3가지를 섞고, 같은 부품을 두 번 넘게 쓰지 않는다. 숫자를 글자로만 늘어놓지 않는다.',
  '- 복잡한 계산 화면에는 글자 목록(KeyValue·Notes)만 두지 말고 시각 부품(그래프·게이지·비율 띠·비교 카드·일정 등)을 1개 이상 넣는다.',
  '- 색(tone)과 모양(shape, style, size)은 내용에 맞게 고른다. 한 화면에 2~3색까지, 같은 뜻에는 같은 색. 모자람·손해·주의는 Tag나 Callout의 status(bad, warn)로 알린다.',
  '- 글은 짧게 쓴다. 한 문장에 숫자를 셋 넘게 넣지 않는다. 숫자는 부품이 보여 준다.',
  '- 슬라이더가 있으면 그 값에 따라 달라지는 부품(Stat, Progress, LineChart 등)에 같은 경로를 넣은 은행 함수를 쓴다.',
  '- 고를 값이 2~4개로 정해져 있으면(기간 1년·2년·3년 등) Slider 대신 Choice를 쓴다. 묶는 방법은 Slider와 같다.',
  '- Split은 앱이 조절과 구성 띠(Share)를 함께 펼친다. Split을 쓰는 화면에는 Share를 별도로 넣지 않는다.',
  '- 단순 조회 질문에는 슬라이더와 그래프를 넣지 않는다.',
  '',
  '### 규제',
  '- 설명에 "고객 가정 입력"이 붙은 인자를 슬라이더로 둘 때는 이름에 "(가정)"을 붙인다(G1). 상승률·수익률 슬라이더는 최솟값을 0보다 작게 한다(G3).',
  '- 결론에 결과를 만든 조건(금리, 기한, 하루 지출 등)을 함께 보여 준다(G2). 예: "연 3%라면 36개월 동안 매달 99만 원"',
  '- 상품·선택지를 비교하는 화면은 은행 함수의 basis 문장을 Notes로 보여 준다(G5).',
  '- 자격·심사 결과를 판정하는 문장("받을 수 있어요", "승인돼요")을 쓰지 않는다(G6).',
  '- 선택지 가운데 하나를 고르거나 권하지 않는다(G7). "추천해요", "~하는 게 좋아요", "먼저 ~하세요"를 쓰지 않고 Compare에 best를 넣지 않는다. 선택지마다 결과만 보여 준다.',
  '',
  '### 끝: 은행 기능 버튼',
  '- 모든 화면은 은행 기능 버튼 하나 이상으로 끝낸다. 버튼의 필수 인자는 빠짐없이 넣고, 계좌·상품 id와 금액은 은행 함수 결과에서 가져온다. 예: compare_break_vs_keep("prepayment.account_id")',
  '- 버튼 아래에 FollowUps로 이어서 물어볼 만한 질문 2~3개를 둔다.',
  '- open_screen의 screen_id는 다음 중 하나다: ' + SCREENS,
  '- 은행 기능 버튼은 Button의 action에 Event(버튼 이름, {인자})를 넣는다. 버튼을 누르면 앱이 미리 보기, 확인 카드, 인증(Face ID 등)을 띄우므로 확인 카드와 승인 버튼은 만들지 않는다. 버튼 이름과 인자(?는 생략 가능):',
  BUTTONS,
  '',
  EXAMPLE,
].join('\n');
const KEEP = ['Text', 'Row', 'Column', 'List', 'Card', 'Divider', 'Button', 'Slider'];
const out = {
  $schema: 'https://a2ui.org/specification/v1_0/catalog_definition.json',
  protocolVersion: '1.0',
  title: 'iM뱅크 홈 대화 부품',
  description: 'A2UI 기본 부품 ' + KEEP.length + '개 + iM 부품 ' + Object.keys(PARTS).length + '개 + 은행 함수. 설계/데이터스키마.md 6장. 손으로 고치지 않는다: 프로토타입/생성UI_비교의 src/parts.js와 make_catalog.mjs를 고치고 npm run catalog로 만든다.',
  catalogId: 'https://imbank.example/catalogs/home-chat/v1.json',
  instructions: INSTRUCTIONS,
  components: { ...pickOf(basic.components, KEEP), ...IM_COMPONENTS },
  functions: { ...pickOf(basic.functions, ['formatString', 'formatNumber', 'formatDate']), formatWon, ...Object.fromEntries(model.map(t => [t.name, bankFn(t)])) },
  $defs: { Weight: basic.$defs.Weight },
};
// A2UI는 anyComponent·anyFunction의 oneOf에 든 이름만 쓸 수 있게 한다. 기본 카탈로그 목록을 그대로 두면 iM 부품이 빠진다
out.$defs.anyComponent = { ...basic.$defs.anyComponent, oneOf: Object.keys(out.components).map(n => ({ $ref: '#/components/' + n })) };
out.$defs.anyFunction = { ...basic.$defs.anyFunction, oneOf: Object.keys(out.functions).map(n => ({ $ref: '#/functions/' + n })) };
fs.writeFileSync(path.join(DIR, 'a2ui_catalog.json'), JSON.stringify(out, null, 2) + '\n');
console.log('components', Object.keys(out.components).length, 'functions', Object.keys(out.functions).join(','), 'bytes', JSON.stringify(out).length);

// 값 사전(fields.json): 은행 계산마다 쓸 수 있는 칸(paths), 인자 순서(params), 그리고 정답 화면에서 뽑은 값의 화면용 이름(names)·조절 부품(controls)·처음 값(defaults)·나눠 보기 띠(split).
// 앱은 이것으로 모델이 쓴 화면을 검사하고 고친다(src/repair.js). 실서비스에서는 은행 API 응답 사양이 이 자리에 온다.
function pathsOf(spec) { // 'a, b(설명), c[] {x, y}(설명)' → 칸 ['a', 'b', 'c[]', 'c', 'c[].x', 'c[].y']과 이름으로 쓸 만한 짧은 설명 { b: '설명' }
  const s = spec.replace(/^[^,]*배열\. /, ''), out = [], desc = {};
  let i = 0;
  const skip = re => { while (i < s.length && re.test(s[i])) i++; };
  const paren = (p, name = true) => {
    if (s[i] !== '(') return;
    const from = i + 1;
    for (let d = 0; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')' && --d === 0) { i++; break; } }
    const text = s.slice(from, i - 1);
    if (name && text.length <= 24 && !/[.=]/.test(text)) desc[p] ??= text;
  };
  const list = prefix => {
    for (;;) {
      skip(/[\s,]/);
      if (i >= s.length || s[i] === '}') return;
      let name = '';
      while (i < s.length && !/[\s,{}()]/.test(s[i])) name += s[i++];
      const p = (prefix + name).replace(/^\[0\]\./, '');
      out.push(p); if (p.endsWith('[]')) out.push(p.slice(0, -2));
      paren(p); skip(/ /);
      if (s[i] === '{') { i++; list(prefix + name + '.'); i++; }
      paren(p, false); // 묶음 칸 {…} 뒤 괄호는 묶음에 대한 설명이라 이름으로 쓰지 않는다
    }
  };
  list('');
  return { paths: out, desc };
}
const found = harvest(fs.readFileSync(path.join(DIR, 'a2ui_examples.md'), 'utf8'), model.map(t => t.name));
const fields = { $components: Object.keys(out.components) };
for (const t of model) fields[t.name] = { ...pathsOf(OUTPUT[t.output]), params: Object.keys(t.inputSchema.properties), ...found[t.name] };
fs.writeFileSync(path.join(DIR, 'fields.json'), JSON.stringify(fields, null, 1) + '\n');
console.log('값 사전: 이름', Object.values(found).reduce((n, f) => n + Object.keys(f.names).length, 0), '개, 조절', Object.values(found).reduce((n, f) => n + f.controls.length, 0), '개, 앱 버튼 도구', Object.values(found).filter(f => f.buttons).length, '개');
