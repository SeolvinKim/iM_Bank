// 은행이 계산 결과에서 뽑는 상황 요약. 화면을 쓰는 모델에는 이 낱말만 간다. 금액·날짜·개월 수는 넣지 않는다.
// 기준값은 가정이다(기획안 7장): 비상금 부족은 통장으로 버티는 기간이 석 달 미만일 때.
type R = Record<string, any>;
const EMERGENCY_MONTHS = 3;
const RULES: Record<string, (r: R) => (string | false | undefined)[]> = {
  check_pref_conditions: r => [!r.length ? '확인할 우대조건 없음' : r.some((p: R) => p.conditions_unmet > 0) ? '미충족 우대조건 있음' : '확인된 우대조건 모두 충족'],
  plan_goal: r => [r.achieved ? '이미 목표 금액 달성' : r.monthly_needed_won === 0 ? '추가 저축 없이 목표 도달' : r.capacity_won <= 0 ? '저축 여력 없음' : r.within_capacity ? '저축 여력 안에서 가능' : '저축 여력을 넘음'],
  split_bonus: r => [r.emergency.months_now < EMERGENCY_MONTHS ? '비상금 부족' : '비상금 충분', r.prepay ? '대출 있음' : '대출 없음',
    r.prepay && (r.yearly_per_million_won.prepay > r.yearly_per_million_won.deposit ? '연간 상환 절감액이 예금 이자보다 큼' : r.yearly_per_million_won.prepay < r.yearly_per_million_won.deposit ? '연간 예금 이자가 상환 절감액보다 큼' : '연간 상환 절감액과 예금 이자가 같음')],
  compare_rent_vs_jeonse: r => [r.over_limit_won > 0 ? '보증금 부족' : '보증금 마련 가능', r.over_limit_won <= 0 && r.cash_left_months < 1 && '보증금을 내면 비상금이 거의 안 남음', r.policy_available && '이자 지원 지역·연령 해당(자격 미확인)'],
  simulate_debit_day: r => [r.min_before_won < 0 ? '지금 이체일이면 잔액 부족' : '지금도 잔액 부족 없음', r.gain_won > 0 ? '옮기면 최저 잔액이 늘어남' : r.gain_won < 0 ? '옮기면 최저 잔액이 줄어듦' : '옮겨도 최저 잔액이 같음'],
  compare_installment_vs_save: r => [r.burden_pct >= 100 ? '할부금이 저축 여력을 넘음' : '할부금은 저축 여력 안', r.save_fast && '여력을 모으면 더 빨리 살 수 있음'],
  // 기본 결론은 이번 달 속도(또는 고객 가정). 평소·이번 달 속도의 결론이 다를 때만 비교로 덧붙인다
  project_balance: r => [r.short_on ? '월급 전에 잔액 부족' : '월급까지 잔액 여유',
    !r.usual_short_on !== !r.short_on && (r.usual_short_on ? '평소 속도면 월급 전 잔액 부족' : '평소 속도면 월급까지 잔액 여유'),
    !r.pace?.short_on !== !r.short_on && (r.pace?.short_on ? '이번 달 속도면 월급 전 잔액 부족' : '이번 달 속도면 월급까지 잔액 여유')],
  compare_break_vs_keep: r => [r.net_won > 0 ? '해지 후 상환 시 순금액 양수' : r.net_won < 0 ? '해지 후 상환 시 순금액 음수' : '해지 후 상환 시 순금액 차이 없음'],
  split_salary: r => [r.left_won <= 0 ? '남는 돈 없음' : '남는 돈 있음'],
  cut_habit: r => [!r.items.length ? '해당 지출 내역 없음' : r.saved_monthly_won > 0 ? '지출을 줄이면 저축 여력 증가' : '저축 여력 변동 없음', r.card && (r.card.below_after ? '조정 후 카드 실적 기준 미만' : '조정 후 카드 실적 기준 이상')],
  rent_share: r => [r.rent_won * 4 >= r.income_won ? '월세가 월급의 사분의 일 이상' : '월세가 월급의 사분의 일 미만'],
  compare_prepay_timing: r => [r.fee_now_won ? '현재 중도상환수수료 있음' : '현재 중도상환수수료 없음', r.diff_won > 0 ? '면제일까지의 순이자가 현재 수수료보다 큼' : r.diff_won < 0 ? '면제일까지의 순이자가 현재 수수료보다 작음' : '면제일까지의 순이자와 현재 수수료가 같음'],
  check_maturity_payoff: r => [r.enough ? '만기 수령액이 대출 잔액 이상' : '만기 수령액이 대출 잔액 미만'],
  check_emergency_fund: r => [r.short_won > 0 ? '통장과 예금 잔액이 비상금 목표 미만' : '통장과 예금 잔액이 비상금 목표 이상'],
  compare_interest: r => [r.net_year_won > 0 ? '연간 예상 예적금 이자가 지난 한 해 낸 대출 이자보다 큼' : r.net_year_won < 0 ? '연간 예상 예적금 이자가 지난 한 해 낸 대출 이자보다 작음' : '연간 예상 예적금 이자와 지난 한 해 낸 대출 이자가 같음'],
  // 범용 데이터 블록: 무엇을 어떻게 묶었는지와 모양(추세·쏠림)만 알린다
  explore_transactions: r => [!r.count ? '조건에 맞는 거래 없음' : r.direction === 'in' ? '들어온 돈' : '나간 돈',
    { month: '달별 묶음', category: '항목별 묶음', merchant: '가맹점·받는 곳별 묶음', weekday: '요일별 묶음' }[r.group_by as string],
    (r.category || r.keyword) ? '고른 항목만' : '전체 거래',
    r.count > 0 && r.rows.length === 1 && '묶음 하나뿐',
    r.trend === 'up' ? '최근 달이 그 전 달보다 늘어남' : r.trend === 'down' ? '최근 달이 그 전 달보다 줄어듦' : r.trend === 'flat' && '최근 두 달이 비슷함',
    r.rows.length > 1 && r.top?.share_pct >= 50 && '한 묶음이 절반 이상'],
  simulate_rate_change: r => [r.variable_loan_count ? '변동금리 대출 있음' : '변동금리 대출 없음', r.variable_loan_count > 1 && '대출마다 금리 변경일이 다름',
    r.maturing_count > 0 && '반년 안에 만기 예금 있음', r.mydata_count > 0 ? '다른 금융사 계좌 포함(마이데이터)' : '아이엠뱅크 계좌만', r.unchecked.length > 0 && '조회하지 못한 금융사 있음',
    r.rate_source && '최근 발표된 금리 변동 적용(출처·발표일 있음)',
    r.rate_change_pct > 0 ? '금리 인상 가정' : r.rate_change_pct < 0 ? '금리 인하 가정' : '금리 변동 없음 가정',
    r.diff_won < 0 ? '받는 이자 − 내는 이자 감소' : r.diff_won > 0 ? '받는 이자 − 내는 이자 증가' : '받는 이자 − 내는 이자 변동 없음'],
  sum_balances: r => [!r.orgs.length ? '보여 줄 계좌 없음' : r.orgs.length > 1 ? '여러 금융사 합계' : '한 금융사 합계',
    r.orgs.some((g: R) => g.via === 'mydata') && '다른 금융사 계좌 포함(마이데이터)', r.loan_won > 0 && '대출 있음',
    r.missing.some((m: R) => m.reason === 'no_account') && '물은 금융사 중 연결된 계좌가 없는 곳 있음', r.missing.some((m: R) => m.reason !== 'no_account') && '연결하지 않았거나 조회하지 못한 금융사 있음'],
  check_card_target: r => [r.met_now ? '이번 달 카드 실적 충족' : r.counts ? '이번 달 실적 충족 시 우대조건 달성' : '이번 달 실적을 채워도 우대조건 미달'],
};
// 연금저축처럼 못 꺼내는 돈을 뺐으면 어느 도구든 이 낱말을 붙인다(화면이 그 사실을 알리게)
export const situationOf = (tool: string, result: unknown): string[] => [...(RULES[tool]?.(result as R) ?? []), (result as R)?.locked && '지금 꺼낼 수 없는 연금저축은 계산에서 뺌'].filter((x): x is string => !!x);
