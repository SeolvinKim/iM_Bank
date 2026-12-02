// 은행이 계산 결과에서 뽑는 상황 요약. 화면을 쓰는 모델에는 이 낱말만 간다. 금액·날짜·개월 수는 넣지 않는다.
// 기준값은 가정이다(기획안 7장): 비상금 부족은 통장으로 버티는 기간이 석 달 미만일 때.
type R = Record<string, any>;
const EMERGENCY_MONTHS = 3;
const RULES: Record<string, (r: R) => (string | false | undefined)[]> = {
  plan_goal: r => [r.capacity_won <= 0 ? '저축 여력 없음' : r.within_capacity ? '저축 여력 안에서 가능' : '저축 여력을 넘음'],
  split_bonus: r => [r.emergency.months_now < EMERGENCY_MONTHS ? '비상금 부족' : '비상금 충분', r.prepay ? '대출 있음' : '대출 없음',
    r.prepay && (r.yearly_per_million_won.prepay > r.yearly_per_million_won.deposit ? '대출 상환이 예금보다 이자 이득 큼' : '예금이 대출 상환보다 이자 이득 큼')],
  compare_rent_vs_jeonse: r => [r.over_limit_won > 0 ? '보증금 부족' : '보증금 마련 가능', r.over_limit_won <= 0 && r.cash_left_months < 1 && '보증금을 내면 비상금이 거의 안 남음', r.policy_available && '이자 지원 대상'],
  simulate_debit_day: r => [r.min_before_won < 0 ? '지금 이체일이면 잔액 부족' : '지금도 잔액 부족 없음', r.gain_won > 0 ? '옮기면 최저 잔액이 늘어남' : '옮겨도 차이 없음'],
  compare_installment_vs_save: r => [r.burden_pct >= 100 ? '할부금이 저축 여력을 넘음' : '할부금은 저축 여력 안', r.save_fast && '여력을 모으면 더 빨리 살 수 있음'],
  project_balance: r => [r.short_on ? '월급 전에 잔액 부족' : '월급까지 잔액 여유'],
  compare_break_vs_keep: r => [r.net_won > 0 ? '깨서 갚는 쪽이 이득' : '그대로 두는 쪽이 이득'],
  split_salary: r => [r.left_won < 0 ? '남는 돈 없음' : '남는 돈 있음'],
};
export const situationOf = (tool: string, result: unknown): string[] => (RULES[tool]?.(result as R) ?? []).filter((x): x is string => !!x);
