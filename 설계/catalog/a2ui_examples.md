# A2UI 예시 화면 (1차 시나리오 6개 + 생활 질문 5개 + 추가 질문 5개 + 마이데이터 질문 1개 + 간단한 질문 6개)

[a2ui_catalog.json](a2ui_catalog.json)의 부품과 함수만으로 쓴 정답 화면이다. 제목의 id는 [scenarios.json](scenarios.json)의 시나리오 id다. 검사: 프로토타입/생성UI_비교에서 npm run catalog (A2UI 형식, 쓰는 도구, 버튼, 부품 개수를 scenarios.json의 정답과 맞춘다).

맨 위는 은행이 여러 데이터를 합쳐서 낸 결론, 맨 아래는 은행 기능 버튼과 이어서 물어볼 질문이다. 그 사이의 구성과 부품, 색, 모양은 질문마다 다르다. 모델이 이 구성을 그대로 따라야 하는 것은 아니다.

## safe

하루 지출의 처음 값은 질문에서 알 수 없어 비워 둔다. 앱이 이번 달 실제 소비 속도로 채운다. 슬라이더를 움직여도 평소 3개월 평균선은 그대로 둔다.

<a2ui>
surface("safe")
head = Stat(label=formatString("${formatDate(value:${project_balance(pick:'until')}, format:'M월 d일')} 월급날까지 쓸 수 있는 돈"), value=project_balance("spendable_won"), unit="원", sub=formatString("하루 ${formatWon(value:${project_balance(pick:'safe_daily_won')})}꼴이에요"), size="lg", style="tinted", tone="teal")
mix = Share(labels=["그때까지 나갈 돈", "쓸 수 있는 돈"], values=project_balance(["debits_total_won", "spendable_won"]), shape="band")
out = Timeline(dates=project_balance("debits[].on"), labels=project_balance("debits[].label"), values=project_balance("debits[].amount_won"), tone="orange")
trial = Text(formatString("이번 달 소비 속도를 기준으로 시작해요. 하루 ${formatWon(value:${project_balance(pick:'daily_spend_won', daily_spend_won:${/daily_spend_won})})}씩 쓰면 월급날까지 최저 잔액은 ${formatWon(value:${project_balance(pick:'min_balance_won', daily_spend_won:${/daily_spend_won})})}이에요"))
chart = LineChart(labels=project_balance("points[].on", $/daily_spend_won), values=project_balance(["points[].balance_won", "usual_points[].balance_won"], $/daily_spend_won), names=["이번 달 속도(가정)", "평소 3개월 평균"], events=project_balance("debits[].on", $/daily_spend_won), eventLabels=project_balance("debits[].label", $/daily_spend_won), mark="min", labelUnit="날짜", tone="teal")
spend = Slider("하루 지출(가정)", 0, 100000, $/daily_spend_won, 20)
alertLabel = Text("나갈 돈보다 잔액이 적어지면 알림 받기")
alert = Button(alertLabel, "primary", Event("register_alert", {kind: "balance_below"}))
more = FollowUps(["월세 나가는 날을 월급 뒤로 옮기면?", "이번 달 카드값은 얼마야?"])
root = Column([head, mix, out, trial, chart, spend, alert, more])
</a2ui>

## pref

<a2ui>
surface("pref")
head = Stat(label="덜 받고 있는 이자", value=check_pref_conditions("[0].missed_interest_won"), unit="원", sub=formatString("우대 조건 ${check_pref_conditions(pick:'[0].conditions_total')}개 중 ${check_pref_conditions(pick:'[0].conditions_met')}개를 채웠어요. 놓친 금리는 연 ${check_pref_conditions(pick:'[0].missed_rate')}%p예요"), size="lg", style="outline", tone="orange")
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
$/goal_won = 50000000
$/months = 36
head = Stat(label="매달 넣어야 할 돈", value=plan_goal("monthly_needed_won", $/goal_won, $/months), unit="원", sub=formatString("목표 ${formatWon(value:${/goal_won})} · 기한 ${/months}개월"), size="lg", style="tinted", tone="violet")
room = KeyValue(labels=["내 월 저축 여력", "여력보다 더 필요한 돈"], values=plan_goal(["capacity_won", "over_capacity_won"], $/goal_won, $/months), unit="원")
amount = Slider("목표 금액", 10000000, 100000000, $/goal_won, 18)
term = Slider("기한(개월)", 12, 120, $/months, 18)
fit = Callout(title=plan_goal("status_card.title", $/goal_won, $/months), text=plan_goal("status_card.text", $/goal_won, $/months), status=plan_goal("status_card.status", $/goal_won, $/months))
chartTitle = Text("기한까지 모이는 돈")
chart = LineChart(labels=plan_goal(["curve[].month", "curve[].month"], $/goal_won, $/months), values=plan_goal(["curve[].balance_won", "curve[].capacity_balance_won"], $/goal_won, $/months), names=["필요한 만큼 넣으면", "지금 여력대로 넣으면"], labelUnit="개월", axis=true, target=$/goal_won, targetLabel=formatString("목표 ${formatWon(value:${/goal_won})}"))
basis = Notes(items=[formatString("현재 예·적금 ${formatWon(value:${plan_goal(pick:'start_won', goal_won:${/goal_won}, months:${/months})})}부터 시작해요"), formatString("적금 금리 연 ${plan_goal(pick:'rate_pct', goal_won:${/goal_won}, months:${/months})}%를 적용한 예상이에요")], title="계산 기준", fold=true)
saveLabel = Text("이 금액으로 자동이체 미리 보기")
save = Button(saveLabel, "primary", Event("preview_auto_transfer", {monthly_won: plan_goal("monthly_needed_won", $/goal_won, $/months)}), ?plan_goal("can_auto_transfer", $/goal_won, $/months, _, _, _, "목표를 이미 달성했거나 월 저축 여력을 넘어 자동이체를 바로 걸 수 없어요"))
more = FollowUps(["목표를 3,000만 원으로 줄이면?", "중간에 500만 원 꺼내 써도 돼?"])
root = Column([head, room, fit, amount, term, chartTitle, chart, basis, save, more])
</a2ui>

## break

<a2ui>
surface("break")
head = Stat(label="오늘 적금을 깨서 대출을 갚으면 남는 돈", value=compare_break_vs_keep("net_won"), unit="원", sub="아끼는 이자에서 잃는 이자와 수수료를 뺀 금액이에요", size="lg", style="tinted", tone="green")
flowTitle = Text(formatString("아끼는 대출 이자 ${formatWon(value:${compare_break_vs_keep(pick:'saved_interest_won')})}이 이렇게 나뉘어요"))
flow = Share(labels=["깨서 갚으면 남는 돈", "잃는 적금 이자", "중도상환수수료"], values=compare_break_vs_keep(["net_won", "lost_interest_won", "fee_won"]), shape="band", tones=["green", "orange", "red"])
basis = Notes(items=compare_break_vs_keep("basis"), title="비교 기준 보기", fold=true)
prepayLabel = Text("대출 중도상환 미리 보기")
prepay = Button(prepayLabel, "primary", Event("preview_prepay", {account_id: compare_break_vs_keep("prepayment.account_id"), amount_won: compare_break_vs_keep("prepayment.input.amount")}))
keepLabel = Text("적금 해지 미리 보기")
keep = Button(keepLabel, "default", Event("preview_terminate", {account_id: compare_break_vs_keep("termination.account_id")}))
more = FollowUps(["만기까지 두면 얼마 받아?", "대출 이자는 한 달에 얼마 나가?"])
root = Column([head, flowTitle, flow, basis, prepay, keep, more])
</a2ui>

## split

저축할 돈의 처음 값은 비워 둔다. 앱이 지금 적금으로 나가는 금액으로 채운다.

<a2ui>
surface("split")
head = Stat(label="매달 저축할 수 있는 최대 금액", value=split_salary("max_save_won"), unit="원", sub=formatString("월급 ${formatWon(value:${split_salary(pick:'income_won')})}에서 나갈 돈과 생활비를 뺀 금액이에요"), size="lg")
mix = Share(labels=split_salary("parts[].label", $/save_won), values=split_salary("parts[].amount_won", $/save_won), shape="donut", center="월급", exact=true)
left = Stat(label="배분 후 남는 돈", value=split_salary("left_won", $/save_won), unit="원")
save = Slider("매달 저축할 돈", 0, 1000000, $/save_won, 20)
goLabel = Text("이 금액으로 자동이체 미리 보기")
go = Button(goLabel, "primary", Event("preview_auto_transfer", {monthly_won: $/save_won, order_id: split_salary("saving_order_id", $/save_won)}))
more = FollowUps(["나갈 돈이 뭐뭐야?", "이만큼 모으면 3년 뒤 얼마야?"])
root = Column([head, mix, left, save, go, more])
</a2ui>

## move

보증금과 그중 내 돈을 따로 바꾼다. 시작할 때는 가진 돈을 모두 넣어 닿을 수 있는 보증금으로 채운다.

<a2ui>
surface("move")
warning = Callout(text=compare_rent_vs_jeonse("decision.warning", $/deposit_won, $/own_won), status="bad")
head = Stat(label=compare_rent_vs_jeonse("decision.label", $/deposit_won, $/own_won), value=compare_rent_vs_jeonse("decision.amount_won", $/deposit_won, $/own_won), unit="원", size="lg", style="tinted", tone="teal")
deposit = Slider("전세 보증금", 10000000, 150000000, $/deposit_won, 140)
own = AmountSlider(label="보증금에 넣을 내 돈", value=$/own_won, max=compare_rent_vs_jeonse("max_own_won", $/deposit_won), tone="blue")
split = Share(labels=["내 돈", "한도 내 전세대출", "보증금 부족액"], values=compare_rent_vs_jeonse(["own_won", "funded_loan_won", "over_limit_won"], $/deposit_won, $/own_won), shape="band", tones=["blue", "teal", "red"])
cards = Compare(labels=["지금 월세", "전세로 옮기면", "대구시 지원 시 (가정)"], values=compare_rent_vs_jeonse(["monthly_comparison_won.rent", "monthly_comparison_won.jeonse", "monthly_comparison_won.supported"], $/deposit_won, $/own_won), unit="원", notes=compare_rent_vs_jeonse("monthly_comparison_notes", $/deposit_won, $/own_won), tone="teal")
reserve = Stat(label="보증금 내고 남는 비상금", value=compare_rent_vs_jeonse("decision.reserve_won", $/deposit_won, $/own_won), unit="원", sub=formatString("지금 지출 기준 ${compare_rent_vs_jeonse(pick:'cash_left_months', deposit_won:${/deposit_won}, own_won:${/own_won})}개월치"), style="outline", tone="teal")
facts = KeyValue(labels=["내 돈을 모두 넣을 때 최대 보증금", "이 보증금의 대출 한도(추정)"], values=compare_rent_vs_jeonse(["max_deposit_won", "loan_limit_won"], $/deposit_won, $/own_won), unit="원")
basis = Notes(items=compare_rent_vs_jeonse("basis", $/deposit_won, $/own_won), title="계산 기준 보기", fold=true)
limitLabel = Text("전세대출 한도·금리 조회")
limit = Button(limitLabel, "primary", Event("get_prequal", {product_id: compare_rent_vs_jeonse("loan_product_id", $/deposit_won), deposit_won: $/deposit_won}))
alertLabel = Text("대구시 이자 지원 모집 알림 받기")
alert = Button(alertLabel, "default", Event("register_alert", {kind: "window_open", policy_id: compare_rent_vs_jeonse("policy.policy_id")}), ?compare_rent_vs_jeonse("policy_available", $/deposit_won, $/own_won, "대구시 지원 지역·연령 조건에 해당할 때 설정할 수 있어요"))
more = FollowUps(["보증금 1억이면 얼마 들어?", "전세대출 한도는 얼마까지야?"])
root = Column([deposit, own, warning, head, split, cards, reserve, facts, basis, limit, alert, more])
</a2ui>

## subs

생활 질문. 같은 화면을 고객 3명에게 그린다. 모델은 은행이 계산한 숫자를 보지 않으므로 글은 누구에게나 맞게 쓴다.

<a2ui>
surface("subs")
head = Stat(label="한 달 구독료", value=cut_habit("monthly_won", "구독"), unit="원", sub=formatString("최근 3개월 평균이에요. 그만큼 1년 적금에 넣으면 ${formatWon(value:${cut_habit(pick:'year_total_won', category:'구독')})}이 모여요"), size="lg", style="tinted", tone="violet")
list = Bars(labels=cut_habit("items[].name", "구독"), values=cut_habit("items[].monthly_won", "구독"), tone="violet")
cap = Compare(labels=["지금 저축 여력", "구독을 끊으면"], values=cut_habit(["capacity_now_won", "capacity_after_won"], "구독"), unit="원", notes=["매달", "매달"], tone="teal")
facts = KeyValue(labels=["1년 동안 넣는 돈", "적금 이자(세후)"], values=cut_habit(["saved_year_won", "interest_won"], "구독"), unit="원")
goLabel = Text("구독료만큼 적금 자동이체 걸기")
go = Button(goLabel, "primary", Event("preview_auto_transfer", {monthly_won: cut_habit("saved_monthly_won", "구독")}))
more = FollowUps(["커피값 반만 줄이면?", "배달 좀 줄이면 한 달에 얼마 남아?"])
root = Column([head, list, cap, facts, go, more])
</a2ui>

## delivery

생활 질문. 김은 배달을 절반 줄여도 자동이체 최소 금액(1만 원)에 못 미쳐 박·이에게만 던진다. 줄이는 비율의 처음 값은 비워 둔다(은행 기본 50%).

<a2ui>
surface("delivery")
head = Stat(label="한 달에 남는 돈", value=cut_habit("saved_monthly_won", "배달", $/cut_pct), unit="원", sub=formatString("한 달 배달비 ${formatWon(value:${cut_habit(pick:'monthly_won', category:'배달', cut_pct:${/cut_pct})})} 중 ${/cut_pct}%를 줄이면요"), size="lg", style="tinted", tone="teal")
cap = Compare(labels=["지금 저축 여력", "줄이면"], values=cut_habit(["capacity_now_won", "capacity_after_won"], "배달", $/cut_pct), unit="원", notes=["매달", "매달"], tone="teal")
cut = Slider("줄이는 비율(%)", 0, 100, $/cut_pct, 10)
year = Text(formatString("1년이면 적금 이자까지 ${formatWon(value:${cut_habit(pick:'year_total_won', category:'배달', cut_pct:${/cut_pct})})}이 모여요"), "caption")
goLabel = Text("남는 돈만큼 적금 자동이체 걸기")
go = Button(goLabel, "primary", Event("preview_auto_transfer", {monthly_won: cut_habit("saved_monthly_won", "배달", $/cut_pct)}))
more = FollowUps(["커피값도 줄이면?", "월급 들어오면 어떻게 나눌까?"])
root = Column([head, cap, cut, year, go, more])
</a2ui>

## phone

생활 질문. 기기값 150만 원, 24개월 할부로 시작한다. 고객이 가격과 할부 기간을 바꿀 수 있다.

<a2ui>
surface("phone")
$/price_won = 1500000
$/months = 24
cards = Compare(labels=compare_installment_vs_save("purchase_view.labels", $/price_won, $/months), values=compare_installment_vs_save(["installment_total_won", "price_won"], $/price_won, $/months), unit="원", notes=compare_installment_vs_save("purchase_view.notes", $/price_won, $/months), tone="blue")
tip = Callout(text=compare_installment_vs_save("save_fast.message", $/price_won, $/months), status="good")
fee = KeyValue(labels=["할부 총수수료"], values=compare_installment_vs_save(["installment_fee_won"], $/price_won, $/months), unit="원")
price = Slider("기기값(가정)", 300000, 3000000, $/price_won, 27)
term = Choice(label="할부 기간", labels=["6개월", "12개월", "24개월", "36개월"], values=[6, 12, 24, 36], value=$/months)
burden = Progress(label="월 납입액 / 내 저축 여력", value=compare_installment_vs_save("installment_monthly_won", $/price_won, $/months), max=compare_installment_vs_save("capacity_won", $/price_won, $/months), unit="원", shape="bar", tone="orange")
basis = Notes(items=compare_installment_vs_save("basis", $/price_won, $/months), title="비교 기준", fold=true)
goLabel = Text("같은 금액으로 자동이체 미리 보기")
go = Button(goLabel, "primary", Event("preview_auto_transfer", {monthly_won: compare_installment_vs_save("save_monthly_won", $/price_won, $/months)}))
more = FollowUps(["12개월 할부면?", "지금 저축 여력은 얼마야?"])
root = Column([cards, tip, fee, price, term, burden, basis, go, more])
</a2ui>

## bonus

성과급 300만 원을 나눠 보는 예시다. 상환과 비상금을 정하면 남은 금액은 1년 예금에 들어간다. 대출 상환과 예금은 같은 1년 기준으로 비교한다.

<a2ui>
surface("bonus")
$/prepay_won = 1200000
$/emergency_won = 800000
head = Stat(label="이렇게 나누면 1년 동안 생기는 돈", value=split_bonus("allocation.year_gain_won", 3000000, $/prepay_won, $/emergency_won), unit="원", sub="성과급 300만 원 · 아끼는 대출 이자 + 예금 이자", size="lg", style="tinted", tone="blue")
mix = Share(labels=["대출 상환", "비상금", "예금에 넣을 돈"], values=split_bonus(["allocation.prepay_won", "allocation.emergency_won", "allocation.deposit_won"], 3000000, $/prepay_won, $/emergency_won), shape="band")
loan = AmountSlider(label="대출 상환액", value=$/prepay_won, max=split_bonus("allocation.max_prepay_won", 3000000, $/prepay_won, $/emergency_won), tone="blue")
cash = AmountSlider(label="비상금으로 남길 돈", value=$/emergency_won, max=split_bonus("allocation.max_emergency_won", 3000000, $/prepay_won, $/emergency_won), tone="orange")
rate = Compare(labels=["100만 원 상환 시 1년 절감 이자", "100만 원 예금 시 1년 세후 이자"], values=split_bonus(["yearly_per_million_won.prepay", "yearly_per_million_won.deposit"], 3000000, $/prepay_won, $/emergency_won), unit="원", tone="blue")
interest = KeyValue(labels=["1년 동안 아끼는 대출 이자 (수수료 차감)", "1년 예금 세후 이자"], values=split_bonus(["allocation.year_prepay_net_won", "deposit.interest_won"], 3000000, $/prepay_won, $/emergency_won), unit="원")
safe = Stat(label="배분 후 비상금", value=split_bonus("emergency.months_after", 3000000, $/prepay_won, $/emergency_won), unit="개월", sub=formatString("현재 ${split_bonus(pick:'emergency.months_now', bonus_won:3000000)}개월치"), style="tinted", tone="orange")
basis = Notes(items=split_bonus("basis", 3000000, $/prepay_won, $/emergency_won), title="계산 기준", fold=true)
payLabel = Text("대출 중도상환 미리 보기")
pay = Button(payLabel, "primary", Event("preview_prepay", {account_id: split_bonus("prepay.account_id", 3000000, $/prepay_won, $/emergency_won), amount_won: split_bonus("allocation.prepay_won", 3000000, $/prepay_won, $/emergency_won)}), ?split_bonus("allocation.can_prepay", 3000000, $/prepay_won, $/emergency_won, "상환할 금액을 정하면 미리 볼 수 있어요"))
more = FollowUps(["비상금 몇 달치 있어?", "수수료 없어지는 날까지 기다렸다 갚을까?"])
root = Column([head, mix, loan, cash, rate, safe, interest, basis, pay, more])
</a2ui>

## rentshare

생활 질문. 한도는 은행 기능(가심사)으로 넘긴다. 판정 문장을 쓰지 않는다(G6).

<a2ui>
surface("rentshare")
head = Stat(label="월급에서 월세가 차지하는 비율", value=rent_share("share_pct"), unit="%", sub=formatString("월급 ${formatWon(value:${rent_share(pick:'income_won')})} 중 월세가 ${formatWon(value:${rent_share(pick:'rent_won')})}이에요"), size="lg", style="tinted", tone="blue")
mix = Share(labels=rent_share("parts[].label"), values=rent_share("parts[].amount_won"), shape="band")
facts = KeyValue(labels=["고정지출 전체 비율"], values=rent_share(["fixed_share_pct"]), unit="%")
limitLabel = Text("전세대출 한도·금리 조회")
limit = Button(limitLabel, "primary", Event("get_prequal", {product_id: rent_share("loan_product_id")}))
more = FollowUps(["전세로 옮기면 한 달 부담이 얼마나 달라져?", "월세 나가는 날을 월급 뒤로 옮기면?"])
root = Column([head, mix, facts, limit, more])
</a2ui>

## wait

추가 질문.

<a2ui>
surface("wait")
head = Stat(label="지금 갚으면 내는 중도상환수수료", value=compare_prepay_timing("fee_now_won"), unit="원", sub=formatString("${formatDate(value:${compare_prepay_timing(pick:'waived_on')}, format:'yyyy년 M월 d일')}까지 기다리면 수수료는 없지만 그동안 이자 ${formatWon(value:${compare_prepay_timing(pick:'interest_until_waive_won')})}을 더 내요. 갚을 돈을 그동안 예금에 두면 ${formatWon(value:${compare_prepay_timing(pick:'parked_interest_won')})}을 벌어요"), size="lg")
lines = LineChart(labels=compare_prepay_timing("points[].on"), values=compare_prepay_timing(["points[].fee_won", "points[].interest_won", "points[].parked_won"]), names=["그날 갚을 때 수수료", "그날까지 더 낸 대출 이자", "그동안 예금에 두면 버는 이자"], labelUnit="날짜", shape="line")
gap = Compare(labels=["지금 갚기", "기다렸다 갚기"], values=compare_prepay_timing(["fee_now_won", "net_wait_won"]), unit="원", notes=["중도상환수수료", "더 내는 대출 이자 − 예금 이자"], tone="blue")
have = Progress(label="지금 통장·예금 / 갚을 돈", value=compare_prepay_timing("cash_won"), max=compare_prepay_timing("amount_won"), unit="원", shape="bar", tone="blue")
basis = Notes(items=compare_prepay_timing("basis"), title="비교 기준", fold=true)
payLabel = Text("지금 중도상환 미리 보기")
pay = Button(payLabel, "primary", Event("preview_prepay", {account_id: compare_prepay_timing("account_id"), amount_won: compare_prepay_timing("payable_won")}))
alertLabel = Text("수수료 없어지는 날 알림 받기")
alert = Button(alertLabel, "default", Event("register_alert", {kind: "date", on: compare_prepay_timing("waived_on")}))
more = FollowUps(["일부만 갚으면?", "적금 깨서 갚으면?"])
root = Column([head, have, lines, gap, basis, pay, alert, more])
</a2ui>

## rate

마이데이터 질문. iM 계좌와 마이데이터로 조회한 다른 금융사 예금·대출을 함께 계산한다. 금리 변동 폭은 고객이 넣는 가정값이다(G1). 다른 금융사로 옮기라고 권하지 않고 결과만 보인다(G7). 실행 버튼은 iM 기능(알림)뿐이다.

<a2ui>
surface("rate")
head = Callout(title=simulate_rate_change(pick="status_card.title", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), text=simulate_rate_change(pick="status_card.text", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), status=simulate_rate_change(pick="status_card.status", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months))
month1 = Compare(labels=["다음 달 받는 이자(세후)", "다음 달 내는 이자"], values=simulate_rate_change(pick=["first_month.got_won", "first_month.paid_won"], rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), unit="원", notes=["예금·통장", "대출"], tone="blue")
whenTitle = Text("금리가 바뀌는 때와 한 달 이자 변화")
when = Timeline(dates=simulate_rate_change(pick="events[].on", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), labels=simulate_rate_change(pick="events[].label", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), values=simulate_rate_change(pick="events[].amount_won", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), tone="orange")
perTitle = Text("계좌별 한 달 순이자 영향 (받는 이자 증가는 +, 내는 이자 증가는 −)", "caption")
per = KeyValue(labels=simulate_rate_change(pick="accounts[].label", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), values=simulate_rate_change(pick="accounts[].effect_won", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), unit="원")
trendTitle = Text("달마다 받는 이자 − 내는 이자 (−는 내는 이자가 더 많다는 뜻)", "caption")
trend = LineChart(labels=simulate_rate_change(pick="curve[].on", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), values=simulate_rate_change(pick=["curve[].base_net_won", "curve[].net_won"], rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), names=["금리 그대로", "금리 바뀌면"], labelUnit="날짜", shape="line", axis=true, tone="blue")
rate = Slider("금리 변동 폭(%p, 가정)", -2, 2, $/rate_change_pct, 16)
extra = Slider("수시입출금 통장에 더 넣을 돈", 0, 10000000, $/extra_won, 100)
term = Choice(label="계산 기간", labels=["6개월", "12개월", "24개월"], values=[6, 12, 24], value=$/months)
sums = KeyValue(labels=["기간 동안 받는 이자(세후)", "기간 동안 내는 이자", "금리 그대로일 때와 차이", "더 넣은 돈으로 늘어나는 이자"], values=simulate_rate_change(pick=["got_won", "paid_won", "diff_won", "extra_gain_won"], rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), unit="원")
basis = Notes(items=simulate_rate_change(pick="basis", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months), title="계산 기준", fold=true)
alertLabel = Text("다음 금리 변경일에 알림 받기")
alert = Button(alertLabel, "primary", Event("register_alert", {kind: "date", on: simulate_rate_change(pick="next_change_on", rate_change_pct=$/rate_change_pct, extra_won=$/extra_won, months=$/months)}))
more = FollowUps(["iM 계좌만으로 보면?", "금리가 0.5%p 내리면?", "1년 동안 이자 받은 돈이랑 낸 돈 비교해 줘"])
root = Column([head, month1, whenTitle, when, perTitle, per, trendTitle, trend, rate, extra, term, sums, basis, alert, more])
</a2ui>

## payoff

적금 만기와 대출 만기를 날짜순으로 보여 준다. 대출 상환액이 모자랄 때만 월별 저축 계획을 표시한다.

<a2ui>
surface("payoff")
head = Stat(label=check_maturity_payoff("outcome.label"), value=check_maturity_payoff("outcome.amount_won"), unit="원", sub=check_maturity_payoff("outcome.detail"), size="lg", style="outline", tone="violet")
when = Timeline(dates=check_maturity_payoff("events[].on"), labels=check_maturity_payoff("events[].label"), values=check_maturity_payoff("events[].amount_won"), tone="violet")
plan = Compare(labels=check_maturity_payoff("monthly_plan.labels"), values=check_maturity_payoff(["monthly_plan.needed_won", "monthly_plan.capacity_display_won"]), unit="원", notes=["대출 만기에 맞추려면", "기존 적금 납입 후"], tone="violet")
budget = Callout(text=check_maturity_payoff("monthly_plan.budget_message"), status="info")
facts = KeyValue(labels=["앞으로 더 넣을 적금"], values=check_maturity_payoff(["saving.still_to_pay_won"]), unit="원")
basis = Notes(items=check_maturity_payoff("basis"), title="계산 기준 보기", fold=true)
alertLabel = Text("적금 만기일에 알림 받기")
alert = Button(alertLabel, "primary", Event("register_alert", {kind: "date", on: check_maturity_payoff("saving.maturity_on")}))
more = FollowUps(["지금 적금 깨서 갚으면?", "대출 이자가 하루에 얼마씩 나가?"])
root = Column([head, when, plan, budget, facts, basis, alert, more])
</a2ui>

## fund

추가 질문. 목표 개월의 처음 값은 비워 둔다(은행 기본 6개월).

<a2ui>
surface("fund")
head = Progress(label="통장·예금으로 버티는 개월 / 목표", value=check_emergency_fund("months_liquid", $/target_months), max=check_emergency_fund("target_months", $/target_months), unit="개월", shape="half", tone="teal")
sub = Text(formatString("한 달에 ${formatWon(value:${check_emergency_fund(pick:'monthly_spend_won', target_months:${/target_months})})}을 쓴다고 계산했어요(고정지출 + 최근 3개월 생활비)"), "caption")
layers = KeyValue(labels=["통장만", "통장 + 예금", "적금까지"], values=check_emergency_fund(["months_demand", "months_liquid", "months_all"], $/target_months), unit="개월")
gap = KeyValue(labels=["목표까지 모자라는 돈", "12개월에 모으려면 매달"], values=check_emergency_fund(["short_won", "monthly_to_target_won"], $/target_months), unit="원")
status = Callout(title=check_emergency_fund("status_card.title", $/target_months), text=check_emergency_fund("status_card.text", $/target_months), status=check_emergency_fund("status_card.status", $/target_months))
term = Slider("목표(개월)", 1, 12, $/target_months, 11)
alertLabel = Text("통장이 한 달 생활비 아래로 내려가면 알림 받기")
alert = Button(alertLabel, "primary", Event("register_alert", {kind: "balance_below", threshold_won: check_emergency_fund("monthly_spend_won", $/target_months)}))
more = FollowUps(["한 달에 나가는 돈이 뭐뭐야?", "성과급 들어오면 어떻게 쓸까?"])
root = Column([head, sub, layers, gap, status, term, alert, more])
</a2ui>

## moveday

옮길 날짜는 월급 다음 날, 하루 생활비는 최근 평균으로 시작한다. 같은 생활비로 기존 이체일과 변경 이체일의 잔액을 비교한다.

<a2ui>
surface("moveday")
head = Compare(labels=["기존 최저 잔액", "바꾼 뒤 최저 잔액"], values=simulate_debit_day(pick=["min_before_won", "min_after_won"], day=$/day, daily_spend_won=$/daily_spend_won), unit="원", tone="blue")
day = Slider("자동이체일", 1, 28, $/day, 27)
spend = Slider("하루 생활비(가정)", 0, 100000, $/daily_spend_won, 20)
chartTitle = Text("앞으로 40일 동안의 잔액")
dates = Text(formatString("급여 ${formatDate(value:${simulate_debit_day(pick:'salary_on', day:${/day})}, format:'M월 d일')} · 이체 ${formatDate(value:${simulate_debit_day(pick:'debit_before_on', day:${/day})}, format:'M월 d일')} → ${formatDate(value:${simulate_debit_day(pick:'debit_after_on', day:${/day})}, format:'M월 d일')}"), "caption")
lines = LineChart(labels=simulate_debit_day(pick="points_before[].on", day=$/day, daily_spend_won=$/daily_spend_won), values=simulate_debit_day(pick=["points_before[].balance_won", "points_after[].balance_won"], day=$/day, daily_spend_won=$/daily_spend_won), names=["기존 이체일", "변경 이체일"], mark="min", labelUnit="날짜", shape="line", axis=true, target=0, targetLabel="잔액 0원", events=simulate_debit_day(pick=["salary_on", "debit_before_on", "debit_after_on"], day=$/day), eventLabels=["급여", "기존 이체", "변경 이체"], eventLines=true)
goLabel = Text("자동이체 날짜 바꾸기 미리 보기")
go = Button(goLabel, "primary", Event("preview_auto_transfer", {order_id: simulate_debit_day("order_id", $/day), monthly_won: simulate_debit_day("amount_won", $/day), day: $/day}))
more = FollowUps(["이번 달 얼마까지 써도 돼?", "월세가 내 월급에서 얼마나 차지해?"])
root = Column([head, day, spend, chartTitle, dates, lines, go, more])
</a2ui>

## interest

추가 질문.

<a2ui>
surface("interest")
head = Stat(label="향후 1년 예상 대출 이자", value=compare_interest("loan_expected_year_won"), unit="원", sub=formatString("같은 기간 예적금 세후 예상 이자는 ${formatWon(value:${compare_interest(pick:'saving_year_won')})}이에요"), size="lg", style="tinted", tone="orange")
cmp = Bars(labels=["낼 대출 이자", "받을 예적금 이자(세후)"], values=compare_interest(["loan_expected_year_won", "saving_year_won"]), direction="vertical", tones=["orange", "teal"])
gap = KeyValue(labels=["향후 1년 예상 차이 (받을 이자 − 낼 이자)", "하루 차이"], values=compare_interest(["net_expected_year_won", "net_daily_won"]), unit="원")
basis = Notes(items=compare_interest("basis"), title="계산 기준", fold=true)
payLabel = Text("대출 중도상환 미리 보기")
pay = Button(payLabel, "primary", Event("preview_prepay", {account_id: compare_interest("loans[0].account_id"), amount_won: compare_interest("loans[0].balance_won")}))
more = FollowUps(["대출 이자가 하루에 얼마씩 나가?", "적금 깨서 대출 갚을까?"])
root = Column([head, cmp, gap, basis, pay, more])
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

## explore

범용 데이터 블록(2026-12-15). 미리 만든 계산에 없는 조합의 정답 화면이다. 고른 조건(항목·가맹점·묶는 기준)은 앱이 질문 값으로 묶고, 기간만 조절한다(처음 값 3개월). 묶는 기준이 달별이면 막대가 달 순서로, 항목별이면 큰 순서로 나온다.

<a2ui>
surface("explore")
head = Stat(label="합계", value=explore_transactions(pick="total_won", months=$/months), unit="원", sub=formatString("${explore_transactions(pick:'title', months:${/months})} · 한 달 평균 ${formatWon(value:${explore_transactions(pick:'avg_month_won', months:${/months})})}"), size="lg", tone="blue")
bars = Bars(labels=explore_transactions(pick="rows[].label", months=$/months), values=explore_transactions(pick="rows[].amount_won", months=$/months), tone="blue")
term = Slider("기간(개월)", 1, 12, $/months, 11)
basis = Notes(items=explore_transactions(pick="basis", months=$/months), title="묶은 기준", fold=true)
goLabel = Text("거래내역에서 보기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "tx_history", keyword: explore_transactions(pick="keyword", months=$/months), from: explore_transactions(pick="from", months=$/months), to: explore_transactions(pick="to", months=$/months)}))
more = FollowUps(["항목별로 나눠 보면?", "가장 많이 쓴 곳은 어디야?"])
root = Column([head, bars, term, basis, go, more])
</a2ui>

## sum

금융사별 잔액 합계(2026-12-22). 고객이 말한 금융사는 앱이 질문 값으로 묶는다. '너'는 iM뱅크다. 계좌가 없거나 연결하지 않은 금융사는 Callout 문장이 알린다. 다른 금융사로 옮기라고 권하지 않는다.

<a2ui>
surface("sum")
head = Stat(label="예금 합계", value=sum_balances(pick="saving_won"), unit="원", sub=formatString("바로 쓸 수 있는 입출금 ${formatWon(value:${sum_balances(pick:'usable_won')})}"), size="lg", tone="teal")
status = Callout(title=sum_balances(pick="status_card.title"), text=sum_balances(pick="status_card.text"), status=sum_balances(pick="status_card.status"))
bars = Bars(labels=sum_balances(pick="orgs[].org_name"), values=sum_balances(pick="orgs[].saving_won"), tone="teal")
sums = KeyValue(labels=["바로 쓸 수 있는 입출금", "예금 합계", "갚아야 할 대출"], values=sum_balances(pick=["usable_won", "saving_won", "loan_won"]), unit="원")
basis = Notes(items=sum_balances(pick="basis"), title="계산 기준", fold=true)
goLabel = Text("전체계좌조회 열기")
go = Button(goLabel, "default", Event("open_screen", {screen_id: "accounts"}))
more = FollowUps(["은행마다 대출은 얼마씩이야?", "월급날까지 버틸 수 있어?"])
root = Column([head, status, bars, sums, basis, go, more])
</a2ui>
