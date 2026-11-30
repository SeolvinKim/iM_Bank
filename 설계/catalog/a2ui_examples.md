# A2UI 예시 화면 (1차 시나리오 6개 + 간단한 질문 6개)

[a2ui_catalog.json](a2ui_catalog.json)의 부품과 함수만으로 쓴 정답 화면이다. 제목의 id는 [scenarios.json](scenarios.json)의 시나리오 id다. 검사: 프로토타입/생성UI_비교에서 npm run catalog (A2UI 형식, 쓰는 도구, 버튼, 부품 개수를 scenarios.json의 정답과 맞춘다).

맨 위는 은행이 여러 데이터를 합쳐서 낸 결론, 맨 아래는 은행 기능 버튼과 이어서 물어볼 질문이다. 그 사이의 구성과 부품, 색, 모양은 질문마다 다르다. 모델이 이 구성을 그대로 따라야 하는 것은 아니다.

## safe

하루 지출의 처음 값은 질문에서 알 수 없어 비워 둔다. 앱이 은행 기본값(최근 평균)으로 채운다.

<a2ui>
surface("safe")
head = Stat(label=formatString("${formatDate(value:${project_balance(pick:'until')}, format:'M월 d일')} 월급날까지 쓸 수 있는 돈"), value=project_balance("spendable_won"), unit="원", sub=formatString("하루 ${formatWon(value:${project_balance(pick:'safe_daily_won')})}꼴이에요"), size="lg", style="tinted", tone="teal")
mix = Share(labels=["그때까지 나갈 돈", "쓸 수 있는 돈"], values=project_balance(["debits_total_won", "spendable_won"]), shape="band")
out = Timeline(dates=project_balance("debits[].on"), labels=project_balance("debits[].label"), values=project_balance("debits[].amount_won"), tone="orange")
trial = Text(formatString("하루 ${formatWon(value:${project_balance(pick:'daily_spend_won', daily_spend_won:${/daily_spend_won})})}씩 쓴다면 가장 적을 때 ${formatWon(value:${project_balance(pick:'min_balance_won', daily_spend_won:${/daily_spend_won})})}이 남아요"))
chart = LineChart(labels=project_balance("points[].on", $/daily_spend_won), values=project_balance("points[].balance_won", $/daily_spend_won), labelUnit="날짜", shape="step", tone="teal")
spend = Slider("하루 지출(가정)", 0, 100000, $/daily_spend_won, 20)
alertLabel = Text("나갈 돈보다 잔액이 적어지면 알림 받기")
alert = Button(alertLabel, "primary", Event("register_alert", {kind: "balance_below"}))
more = FollowUps(["월세 나가는 날을 월급 뒤로 옮기면?", "이번 달 카드값은 얼마야?"])
root = Column([head, mix, out, trial, chart, spend, alert, more])
</a2ui>

## pref

<a2ui>
surface("pref")
head = Stat(label="덜 받고 있는 이자", value=check_pref_conditions("[0].missed_interest_won"), unit="원", sub=formatString("우대 조건 ${check_pref_conditions(pick:'[0].conditions_total')}개 중 ${check_pref_conditions(pick:'[0].conditions_unmet')}개를 놓쳐서 금리가 연 ${check_pref_conditions(pick:'[0].missed_rate')}%p 낮아요"), size="lg", style="outline", tone="orange")
gauge = Progress(label="채운 조건", value=check_pref_conditions("[0].conditions_met"), max=check_pref_conditions("[0].conditions_total"), unit="개", shape="half", tone="orange")
list = Checklist(check_pref_conditions("[0].items"))
tip = Callout(title="실적은 달마다 세요", text=formatString("이번 달 마감은 ${formatDate(value:${check_pref_conditions(pick:'[0].deadline_on')}, format:'M월 d일')}이에요"), status="info")
alertLabel = Text("마감일에 알림 받기")
alert = Button(alertLabel, "primary", Event("register_alert", {kind: "date", on: check_pref_conditions("[0].deadline_on")}))
more = FollowUps(["이번 달 카드 실적 얼마나 썼어?", "조건을 다 채우면 만기에 얼마 받아?"])
root = Column([head, gauge, list, tip, alert, more])
</a2ui>

## goal

<a2ui>
surface("goal")
$/months = 36
head = Stat(label=formatString("${/months}개월 안에 모으려면 매달 필요한 돈"), value=plan_goal("monthly_needed_won", 50000000, $/months), unit="원", size="lg")
gauge = Progress(label="내 저축 여력 / 매달 필요한 돈", value=plan_goal("capacity_won", 50000000, $/months), max=plan_goal("monthly_needed_won", 50000000, $/months), unit="원", shape="ring", tone="violet")
hint = Callout(title="여력대로 모으면", text=formatString("${plan_goal(pick:'months_within_capacity', goal_won:50000000, months:${/months})}개월 걸려요. 아래에서 기한을 늘려 보세요"), status="info")
chart = LineChart(labels=plan_goal("curve[].month", 50000000, $/months), values=plan_goal("curve[].balance_won", 50000000, $/months), labelUnit="개월", target=50000000, shape="area", tone="violet")
term = Slider("기한(개월)", 12, 120, $/months, 18)
facts = KeyValue(labels=["지금 모은 돈", "적금 금리(연 %)"], values=plan_goal(["start_won", "rate_pct"], 50000000, $/months))
saveLabel = Text("이 금액으로 매달 자동이체 걸기")
save = Button(saveLabel, "primary", Event("preview_auto_transfer", {monthly_won: plan_goal("monthly_needed_won", 50000000, $/months)}))
more = FollowUps(["목표를 3,000만 원으로 줄이면?", "중간에 500만 원 꺼내 써도 돼?"])
root = Column([head, gauge, hint, chart, term, facts, save, more])
</a2ui>

## break

<a2ui>
surface("break")
head = Stat(label="오늘 적금을 깨서 대출을 갚으면 남는 돈", value=compare_break_vs_keep("net_won"), unit="원", sub="아끼는 이자에서 잃는 이자와 수수료를 뺀 금액이에요", size="lg", style="tinted", tone="green")
bars = Bars(labels=["아끼는 대출 이자", "잃는 적금 이자", "중도상환수수료"], values=compare_break_vs_keep(["saved_interest_won", "lost_interest_won", "fee_won"]), direction="vertical", tone="green")
basis = Notes(items=compare_break_vs_keep("basis"), title="비교 기준 보기", fold=true)
prepayLabel = Text("대출 중도상환 미리 보기")
prepay = Button(prepayLabel, "primary", Event("preview_prepay", {account_id: compare_break_vs_keep("prepayment.account_id"), amount_won: compare_break_vs_keep("prepayment.input.amount")}))
keepLabel = Text("적금 해지 미리 보기")
keep = Button(keepLabel, "default", Event("preview_terminate", {account_id: compare_break_vs_keep("termination.account_id")}))
more = FollowUps(["만기까지 두면 얼마 받아?", "대출 이자는 한 달에 얼마 나가?"])
root = Column([head, bars, basis, prepay, keep, more])
</a2ui>

## split

저축할 돈의 처음 값은 비워 둔다. 앱이 지금 적금으로 나가는 금액으로 채운다.

<a2ui>
surface("split")
head = Stat(label="매달 저축할 수 있는 최대 금액", value=split_salary("max_save_won"), unit="원", sub=formatString("월급 ${formatWon(value:${split_salary(pick:'income_won')})}에서 나갈 돈과 생활비를 뺀 금액이에요"), size="lg")
mix = Share(labels=split_salary("parts[].label", $/save_won), values=split_salary("parts[].amount_won", $/save_won), shape="donut", center="월급")
left = Text(formatString("매달 ${formatWon(value:${/save_won})}씩 저축하면 ${formatWon(value:${split_salary(pick:'left_won', save_won:${/save_won})})}이 남아요"))
save = Slider("매달 저축할 돈", 0, 1000000, $/save_won, 20)
goLabel = Text("급여일 다음 날 자동이체 걸기")
go = Button(goLabel, "primary", Event("preview_auto_transfer", {monthly_won: $/save_won}))
more = FollowUps(["나갈 돈이 뭐뭐야?", "이만큼 모으면 3년 뒤 얼마야?"])
root = Column([head, mix, left, save, go, more])
</a2ui>

## move

전세 보증금의 처음 값은 비워 둔다. 앱이 가진 돈과 대출 한도로 닿을 수 있는 최대 보증금으로 채운다.

<a2ui>
surface("move")
head = Text(formatString("보증금 ${formatWon(value:${/deposit_won})} 전세로 옮기면 한 달에 ${formatWon(value:${compare_rent_vs_jeonse(pick:'jeonse_monthly_won', deposit_won:${/deposit_won})})}이 들어요"))
cards = Compare(labels=["지금 월세", "전세로 옮기면", "대구시 이자 지원"], values=compare_rent_vs_jeonse(["current_rent_won", "jeonse_monthly_won", "policy.jeonse_monthly_won"], $/deposit_won), unit="원", notes=["매달 내는 돈", "이자와 못 받는 예금 이자", "지원을 받는 경우"], best=1, tone="teal")
reach = Progress(label="대출 한도 안에서 닿는 보증금", value=$/deposit_won, max=compare_rent_vs_jeonse("max_deposit_won", $/deposit_won), unit="원", shape="bar", tone="teal")
deposit = Slider("전세 보증금(가정)", 20000000, 150000000, $/deposit_won, 26)
facts = KeyValue(labels=["가진 돈", "필요한 전세대출"], values=compare_rent_vs_jeonse(["cash_won", "loan_won"], $/deposit_won), unit="원")
note = Callout(title="대구시 청년 전·월세 이자 지원", text="자격(무주택 등)과 모집 시기는 대구시가 정해요. 여기서는 지원을 받는 경우의 금액만 보여 드려요", status="info")
basis = Notes(items=compare_rent_vs_jeonse("basis", $/deposit_won), title="계산 기준 보기", fold=true)
limitLabel = Text("전세대출 한도·금리 조회")
limit = Button(limitLabel, "primary", Event("get_prequal", {product_id: compare_rent_vs_jeonse("loan_product_id", $/deposit_won), deposit_won: $/deposit_won}))
alertLabel = Text("대구시 이자 지원 모집 알림 받기")
alert = Button(alertLabel, "default", Event("register_alert", {kind: "window_open", policy_id: compare_rent_vs_jeonse("policy.policy_id", $/deposit_won)}))
more = FollowUps(["보증금 1억이면 얼마 들어?", "전세대출 한도는 얼마까지야?"])
root = Column([head, cards, reach, deposit, facts, note, basis, limit, alert, more])
</a2ui>

## pay

간단한 질문. 데이터가 거래내역 하나라 1차 시나리오가 아니다. 간단한 질문은 바로 답하고 앱에 원래 있는 메뉴 화면(여기서는 거래내역 조회)으로 가는 버튼을 붙인다(기획안 1장).

<a2ui>
surface("pay")
head = Stat(label="넷플릭스 최근 결제", value=find_payments("last_amount_won", "넷플릭스"), unit="원", sub=formatString("${formatDate(value:${find_payments(pick:'last_on', keyword:'넷플릭스')}, format:'M월 d일')}에 결제됐어요. 다음 예상일은 ${formatDate(value:${find_payments(pick:'next_expected_on', keyword:'넷플릭스')}, format:'M월 d일')}이에요"), style="outline")
goLabel = Text("거래내역에서 보기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "tx_history", keyword: "넷플릭스"}))
root = Column([head, go])
</a2ui>

## card

간단한 질문. 답 하나와 카드 청구서 화면으로 가는 버튼.

<a2ui>
surface("card")
head = Stat(label="이번 카드값", value=get_overview("card_bill.amount_won"), unit="원", sub=formatString("${formatDate(value:${get_overview(pick:'card_bill.due_on')}, format:'M월 d일')}에 결제돼요"), style="outline")
goLabel = Text("카드 청구서 보기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "card_bill"}))
root = Column([head, go])
</a2ui>

## loan

간단한 질문. 다음 이자와 납입일, 대출 계좌 상세 화면으로 가는 버튼.

<a2ui>
surface("loan")
head = Stat(label="다음 대출 이자", value=get_overview("loans[0].next_amount_won"), unit="원", sub=formatString("${formatDate(value:${get_overview(pick:'loans[0].next_on')}, format:'M월 d일')}에 나가요. ${get_overview(pick:'loans[0].name')} 연 ${get_overview(pick:'loans[0].rate_pct')}%"), style="outline")
goLabel = Text("대출 상세 보기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "account_detail", account_id: get_overview("loans[0].account_id")}))
root = Column([head, go])
</a2ui>

## maturity

간단한 질문. 만기일과 낸 개월, 적금 계좌 상세 화면으로 가는 버튼.

<a2ui>
surface("maturity")
head = Text(formatString("${get_overview(pick:'savings[0].name')} 만기는 ${formatDate(value:${get_overview(pick:'savings[0].maturity_on')}, format:'yyyy년 M월 d일')}이에요"))
paid = Progress(label="낸 개월", value=get_overview("savings[0].paid_count"), max=get_overview("savings[0].total_count"), unit="개월", shape="bar", tone="teal")
now = Stat(label="지금 모인 돈", value=get_overview("savings[0].balance_won"), unit="원")
goLabel = Text("적금 상세 보기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "account_detail", account_id: get_overview("savings[0].account_id")}))
root = Column([head, paid, now, go])
</a2ui>

## auto

간단한 질문. 합계와 날짜 순 목록, 자동이체 관리 화면으로 가는 버튼.

<a2ui>
surface("auto")
head = Stat(label="매달 자동이체", value=get_overview("standing_total_won"), unit="원", style="outline")
list = Timeline(dates=get_overview("standing_orders[].next_on"), labels=get_overview("standing_orders[].payee"), values=get_overview("standing_orders[].amount_won"), tone="blue")
goLabel = Text("자동이체 관리로 가기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "standing_orders"}))
root = Column([head, list, go])
</a2ui>

## salary

간단한 질문. 지난 월급과 다음 월급일, 거래내역(검색어 급여)으로 가는 버튼.

<a2ui>
surface("salary")
head = Stat(label="지난 월급", value=get_overview("salary.last_amount_won"), unit="원", sub=formatString("${formatDate(value:${get_overview(pick:'salary.last_on')}, format:'M월 d일')}에 들어왔어요. 다음 월급일은 ${formatDate(value:${get_overview(pick:'salary.next_on')}, format:'M월 d일')}이에요"), style="outline")
goLabel = Text("거래내역에서 보기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "tx_history", keyword: "급여"}))
root = Column([head, go])
</a2ui>
