# A2UI 예시 화면 (1차 시나리오 6개)

[a2ui_catalog.json](a2ui_catalog.json)의 부품과 함수만으로 쓴 정답 화면이다. 제목의 id는 [scenarios.json](scenarios.json)의 시나리오 id다. 검사: 프로토타입/생성UI_비교에서 npm run check (A2UI 형식, 쓰는 도구, 버튼, 부품 개수를 scenarios.json의 정답과 맞춘다).

## pay

<a2ui>
surface("pay")
answer = Text(formatString("넷플릭스는 ${formatDate(value:${find_payments(pick:'last_on', keyword:'넷플릭스')}, format:'M월 d일')}에 ${formatWon(value:${find_payments(pick:'last_amount_won', keyword:'넷플릭스')})} 결제됐어요"))
next = Text(formatString("다음 결제 예상일은 ${formatDate(value:${find_payments(pick:'next_expected_on', keyword:'넷플릭스')}, format:'M월 d일')}이에요"), "caption")
goLabel = Text("거래내역에서 보기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "tx_history", keyword: "넷플릭스"}))
root = Column([answer, next, go])
</a2ui>

## safe

하루 지출의 처음 값은 질문에서 알 수 없어 비워 둔다. 앱이 은행 기본값(최근 평균)으로 채운다.

<a2ui>
surface("safe")
summary = Text(formatString("하루 ${formatWon(value:${project_balance(pick:'daily_spend_won', daily_spend_won:${/daily_spend_won})})}씩 쓴다면 월급날까지 가장 낮은 잔액은 ${formatWon(value:${project_balance(pick:'min_balance_won', daily_spend_won:${/daily_spend_won})})}예요"))
chart = LineChart(labels=project_balance("points[].on", $/daily_spend_won), values=project_balance("points[].balance_won", $/daily_spend_won), labelUnit="날짜")
spend = Slider("하루 지출(가정)", 0, 200000, $/daily_spend_won, 20)
alertLabel = Text("잔액이 10만 원 아래로 가면 알림 받기")
alert = Button(alertLabel, "primary", Event("register_alert", {kind: "balance_below", threshold_won: 100000}))
root = Column([summary, chart, spend, alert])
</a2ui>

## pref

<a2ui>
surface("pref")
summary = Text(formatString("놓친 우대 조건을 채우면 금리가 연 ${check_pref_conditions(pick:'[0].missed_rate')}%p 오르고, 이자를 ${formatWon(value:${check_pref_conditions(pick:'[0].missed_interest_won')})} 더 받아요"))
list = Checklist(check_pref_conditions("[0].items"))
payLabel = Text("적금 자동이체 매달 50만 원 걸기")
pay = Button(payLabel, "primary", Event("preview_auto_transfer", {monthly_won: 500000}))
root = Column([summary, list, pay])
</a2ui>

## goal

<a2ui>
surface("goal")
$/months = 36
summary = Text(formatString("연 ${plan_goal(pick:'rate_pct', goal_won:50000000, months:${/months})}% 적금이라면 ${/months}개월 동안 매달 ${formatWon(value:${plan_goal(pick:'monthly_needed_won', goal_won:50000000, months:${/months})})}씩 모으면 돼요"))
chart = LineChart(labels=plan_goal("curve[].month", 50000000, $/months), values=plan_goal("curve[].balance_won", 50000000, $/months), labelUnit="개월", target=50000000)
term = Slider("기한(개월)", 6, 60, $/months, 9)
saveLabel = Text("매달 자동이체 걸기")
save = Button(saveLabel, "primary", Event("preview_auto_transfer", {monthly_won: plan_goal("monthly_needed_won", 50000000, $/months)}))
root = Column([summary, chart, term, save])
</a2ui>

## break

<a2ui>
surface("break")
summary = Text(formatString("${formatDate(value:${compare_break_vs_keep(pick:'on')}, format:'M월 d일')}에 적금을 깨서 대출을 갚으면 적금 이자 ${formatWon(value:${compare_break_vs_keep(pick:'lost_interest_won')})}를 덜 받고, 대출 이자 ${formatWon(value:${compare_break_vs_keep(pick:'saved_interest_won')})}를 아껴요"))
bars = Bars(["잃는 적금 이자", "아끼는 대출 이자", "중도상환수수료"], compare_break_vs_keep(["lost_interest_won", "saved_interest_won", "fee_won"]))
basis = Text(formatString("은행 해지·중도상환 견적 기준이에요. ${formatDate(value:${compare_break_vs_keep(pick:'prepayment.valid_until')}, format:'M월 d일')}까지 유효해요"), "caption")
prepayLabel = Text("대출 중도상환 미리 보기")
prepay = Button(prepayLabel, "primary", Event("preview_prepay", {account_id: compare_break_vs_keep("prepayment.account_id"), amount_won: compare_break_vs_keep("prepayment.input.amount")}))
keepLabel = Text("적금 해지 미리 보기")
keep = Button(keepLabel, "default", Event("preview_terminate", {account_id: compare_break_vs_keep("termination.account_id")}))
root = Column([summary, bars, basis, prepay, keep])
</a2ui>

## house

집값 상승률과 예금 금리의 처음 값은 비워 둔다. 앱이 도구 출력의 assumptions 기본값으로 채운다.

<a2ui>
surface("house")
$/years = 10
summary = Text(formatString("집값이 해마다 ${/growth}% 오른다고 가정하면 ${/years}년 뒤 순자산은 전세 ${formatWon(value:${compare_housing(pick:'options[0].final_won', years:${/years}, home_price_growth_pct:${/growth}, savings_rate_pct:${/savings})})}, 월세 ${formatWon(value:${compare_housing(pick:'options[1].final_won', years:${/years}, home_price_growth_pct:${/growth}, savings_rate_pct:${/savings})})}, 매매 ${formatWon(value:${compare_housing(pick:'options[2].final_won', years:${/years}, home_price_growth_pct:${/growth}, savings_rate_pct:${/savings})})}예요"))
chart = LineChart(labels=compare_housing(pick="options[0].points[].year", years=$/years, home_price_growth_pct=$/growth, savings_rate_pct=$/savings), values=compare_housing(pick="options[].points[].net_worth_won", years=$/years, home_price_growth_pct=$/growth, savings_rate_pct=$/savings), names=["전세", "월세", "매매"], labelUnit="년")
growth = Slider("집값 상승률(가정, 연 %)", -5, 10, $/growth, 15)
savings = Slider("예금 금리(가정, 연 %)", 0, 6, $/savings, 12)
basis = Notes(compare_housing(pick="basis", years=$/years, home_price_growth_pct=$/growth, savings_rate_pct=$/savings))
limitLabel = Text("전세대출 한도·금리 조회")
limit = Button(limitLabel, "primary", Event("get_prequal", {product_id: compare_housing(pick="loan_product_id", years=$/years)}))
root = Column([summary, chart, growth, savings, basis, limit])
</a2ui>
