// 부품 견본. 부품마다 모양·색·크기 경우를 하나씩 A2UI 표기로 써 둔다. 대시보드의 "부품 견본" 탭이 실제 화면 칸으로 그린다.
// 숫자는 보기용 예시이거나 가짜 은행 값이다. 부품을 더하거나 모양을 바꾸면 여기에 경우를 더한다.
const LINES3 = '[[4300000, 9800000, 15600000, 21700000, 28100000, 34800000, 41900000], [4300000, 8100000, 12000000, 16100000, 20300000, 24700000, 29200000], [4300000, 6000000, 7600000, 9300000, 11000000, 12800000, 14600000]]';
export const GALLERY = [
  { title: '큰 숫자 (Stat)', note: '질문의 결론 값을 크게 보여 준다. 크기 2가지, 바탕 3가지(없음, 옅은 색, 테두리), 색 7가지', cases: [
    ['기본', `root = Stat(label="월급날까지 쓸 수 있는 돈", value=783867, unit="원", sub="하루 27,000원꼴이에요")`],
    ['크게 · 옅은 바탕 · 청록', `root = Stat(label="월급날까지 쓸 수 있는 돈", value=783867, unit="원", sub="하루 27,000원꼴이에요", size="lg", style="tinted", tone="teal")`],
    ['크게 · 테두리 · 주황', `root = Stat(label="덜 받고 있는 이자", value=21150, unit="원", sub="우대 조건 3개 중 1개를 놓쳤어요", size="lg", style="outline", tone="orange")`],
    ['크게 · 옅은 바탕 · 초록', `root = Stat(label="깨서 갚으면 남는 돈", value=146716, unit="원", size="lg", style="tinted", tone="green")`],
    ['둘을 나란히', `a = Stat(label="들어온 돈", value=2100000, unit="원", style="tinted", tone="blue")
b = Stat(label="나간 돈", value=1556333, unit="원", style="tinted", tone="orange")
root = Row([a, b])`],
    ['원이 아닌 단위', `a = Stat(label="여력대로 모으면", value=65, unit="개월", style="outline", tone="violet")
b = Stat(label="적금 금리", value=3.1, unit="%", style="outline", tone="violet")
root = Row([a, b])`],
  ] },
  { title: '진행·게이지 (Progress)', note: '기준에 얼마나 찼는지. 모양 3가지: 가로 막대, 원, 반원. 기준을 넘으면 넘친 만큼을 진한 색으로 겹친다', cases: [
    ['가로 막대 · 파랑', `root = Progress(label="이번 달 카드 실적", value=245000, max=300000, unit="원", shape="bar")`],
    ['원 · 보라', `root = Progress(label="내 저축 여력 / 매달 필요한 돈", value=543667, max=1030000, unit="원", shape="ring", tone="violet")`],
    ['반원 · 주황', `root = Progress(label="채운 조건", value=2, max=3, unit="개", shape="half", tone="orange")`],
    ['넘친 경우(101%) · 원 · 초록', `root = Progress(label="목표 달성", value=50330000, max=50000000, unit="원", shape="ring", tone="green")`],
    ['넘친 경우(120%) · 가로 막대 · 파랑', `root = Progress(label="이번 달 카드 실적", value=360000, max=300000, unit="원", shape="bar")`],
    ['넘친 경우(101%) · 반원 · 보라', `root = Progress(label="목표 달성", value=50330000, max=50000000, unit="원", shape="half", tone="violet")`],
    ['거의 빈 경우 · 반원 · 청록', `root = Progress(label="대출 한도 사용", value=8000000, max=200000000, unit="원", shape="half", tone="teal")`],
    ['슬라이더로 움직이는 원', `$/v = 540000
g = Progress(label="내 저축 여력 / 매달 필요한 돈", value=$/v, max=1030000, unit="원", shape="ring", tone="violet")
s = Slider("저축 여력 바꿔 보기", 0, 1030000, $/v, 20)
root = Column([g, s])`],
  ] },
  { title: '구성 (Share)', note: '전체가 어떻게 나뉘는지. 모양 2가지: 한 줄 띠, 도넛', cases: [
    ['띠 · 2조각', `root = Share(labels=["그때까지 나갈 돈", "쓸 수 있는 돈"], values=[1016133, 783867], shape="band")`],
    ['띠 · 4조각', `root = Share(labels=["나갈 돈", "생활비", "저축", "남는 돈"], values=[963333, 593000, 500000, 43667], shape="band")`],
    ['도넛 · 4조각 · 가운데 글자', `root = Share(labels=["나갈 돈", "생활비", "저축", "남는 돈"], values=[963333, 593000, 500000, 43667], shape="donut", center="월급")`],
    ['슬라이더로 움직이는 띠 (나눠 담기)', `$/save_won = 500000
m = Share(labels=split_salary("parts[].label", $/save_won), values=split_salary("parts[].amount_won", $/save_won), shape="band")
s = Slider("매달 저축할 돈", 0, 540000, $/save_won, 20)
root = Column([m, s])`],
    ['도넛 · 6조각', `root = Share(labels=["월세", "통신", "보험", "관리비", "용돈", "대출 이자"], values=[450000, 55000, 80000, 120000, 200000, 41333], shape="donut", center="고정지출")`],
  ] },
  { title: '선 그래프 (LineChart)', note: '시간에 따른 변화를 둥근 곡선으로. 모양 2가지: 아래를 옅게 칠한 면(기본), 곡선만. 그래프 위에 손가락(마우스)을 올리면 그 시점 값이 보인다', cases: [
    ['곡선만 · 목표 점선 · 파랑', `root = LineChart(labels=plan_goal("curve[].month", 50000000, 36), values=plan_goal("curve[].balance_won", 50000000, 36), labelUnit="개월", target=50000000, shape="line")`],
    ['면(기본) · 목표 점선 · 보라', `root = LineChart(labels=plan_goal("curve[].month", 50000000, 36), values=plan_goal("curve[].balance_won", 50000000, 36), labelUnit="개월", target=50000000, shape="area", tone="violet")`],
    ['날마다 바뀌는 잔액 · 청록', `root = LineChart(labels=project_balance("points[].on"), values=project_balance("points[].balance_won"), labelUnit="날짜", tone="teal")`],
    ['0 아래로 내려가는 경우', `root = LineChart(labels=project_balance("points[].on", 40000), values=project_balance("points[].balance_won", 40000), labelUnit="날짜", tone="orange")`],
    ['선 3개 · 이름표', `root = LineChart(labels=[0, 1, 2, 3, 4, 5, 6], values=${LINES3}, names=["많이 모으기", "지금처럼", "적게 모으기"], labelUnit="년")`],
    ['두 층(넣은 돈·이자) · 세로 눈금 · 초록', `root = LineChart(labels=plan_goal("curve[].month", 50000000, 60), values=plan_goal("curve[].balance_won", 50000000, 60), base=plan_goal("curve[].paid_won", 50000000, 60), names=["넣은 돈", "이자"], labelUnit="개월", axis=true, tone="green")`],
    ['세로 눈금만 · 파랑', `root = LineChart(labels=project_balance("points[].on"), values=project_balance("points[].balance_won"), labelUnit="날짜", axis=true)`],
    ['슬라이더로 움직이는 면 그래프', `$/months = 36
c = LineChart(labels=plan_goal("curve[].month", 50000000, $/months), values=plan_goal("curve[].balance_won", 50000000, $/months), labelUnit="개월", target=50000000, shape="area", tone="violet")
s = Slider("기한(개월)", 12, 120, $/months, 18)
root = Column([c, s])`],
  ] },
  { title: '고르기 칩 (Choice) · 시뮬레이터 한 장', note: '고를 값이 서너 개면 슬라이더 대신 칩. 슬라이더 여러 개와 큰 숫자, 두 층 그래프를 한 장에 묶으면 시뮬레이터가 된다', cases: [
    ['칩으로 기간 고르기', `$/months = 36
c = Choice(label="모을 기간", labels=["2년", "3년", "5년"], values=[24, 36, 60], value=$/months)
s = Stat(label="매달 넣을 돈", value=plan_goal("monthly_needed_won", 50000000, $/months), unit="원", size="lg", style="tinted")
root = Column([c, s])`],
    ['칩 4개 · 그래프와 함께', `$/months = 24
c = Choice(label="기한", labels=["1년", "2년", "3년", "5년"], values=[12, 24, 36, 60], value=$/months)
g = LineChart(labels=plan_goal("curve[].month", 30000000, $/months), values=plan_goal("curve[].balance_won", 30000000, $/months), labelUnit="개월", target=30000000, tone="violet")
root = Column([c, g])`],
    ['시뮬레이터 한 장', `$/goal_won = 50000000
$/months = 36
$/rate_pct = 3.1
t = Text("목돈 모으기 시뮬레이터")
a = Slider("목표 금액", 10000000, 100000000, $/goal_won, 18)
b = Slider("기한", 12, 120, $/months, 18)
c = Slider("금리(가정)", 0, 6, $/rate_pct, 12)
d = Divider()
h = Stat(label="매달 넣을 돈", value=plan_goal("monthly_needed_won", $/goal_won, $/months, $/rate_pct), unit="원", size="lg")
p = Stat(label="만기에 모이는 돈", value=plan_goal("final_balance_won", $/goal_won, $/months, $/rate_pct), unit="원")
i = Stat(label="그중 이자", value=plan_goal("interest_won", $/goal_won, $/months, $/rate_pct), unit="원")
r = Row([p, i])
k = LineChart(labels=plan_goal("curve[].month", $/goal_won, $/months, $/rate_pct), values=plan_goal("curve[].balance_won", $/goal_won, $/months, $/rate_pct), base=plan_goal("curve[].paid_won", $/goal_won, $/months, $/rate_pct), names=["넣은 돈", "이자"], labelUnit="개월", axis=true, tone="green")
n = Text("금리가 끝까지 같다고 가정한 예시예요", "caption")
root = Column([t, a, b, c, d, h, r, k, n])`],
  ] },
  { title: '월급 계산 내역', cases: [
    ['월급에서 생활비와 저축을 빼면', `root = Waterfall(label="월급", total=split_salary("income_won"), labels=split_salary("parts[].label"), values=split_salary("parts[].amount_won"))`],
    ['저축액을 바꿔 보기', `$/save_won = 500000
w = Waterfall(label="월급", total=split_salary("income_won", $/save_won), labels=split_salary("parts[].label", $/save_won), values=split_salary("parts[].amount_won", $/save_won), tone="teal")
s = Slider("매달 저축할 돈", 0, 1000000, $/save_won, 20)
root = Column([w, s])`],
    ['월세와 고정지출을 빼면', `root = Waterfall(label="월급", total=rent_share("income_won"), labels=rent_share("parts[].label"), values=rent_share("parts[].amount_won"), tone="orange")`],
  ] },
  { title: '단계 넘기기 (Steps) · 체크 목록 (Todo)', note: '순서가 있는 설명은 한 단계씩 넘겨 보고, 고객이 챙길 일은 직접 체크한다', cases: [
    ['4단계 · 파랑', `root = Steps(titles=["적금 해지 금액 확인", "대출 갚을 금액 확인", "적금 해지", "대출 갚기"], texts=["오늘 깨면 받는 돈과 못 받는 이자를 먼저 봐요", "갚을 돈과 중도상환수수료를 확인해요", "해지한 돈이 주거래통장으로 들어와요", "들어온 돈으로 대출을 갚고 남는 돈을 확인해요"])`],
    ['설명 없는 3단계 · 보라', `root = Steps(titles=["상품 고르기", "매달 넣을 돈 정하기", "자동이체 걸기"], tone="violet")`],
    ['할 일 4개 · 초록', `root = Todo(label="이사 전에 할 일", items=["자동이체 주소 바꾸기", "관리비 정산하기", "전입신고 하기", "가스·전기 명의 바꾸기"], tone="green")`],
  ] },
  { title: '막대 (Bars)', note: '금액 크기 비교. 방향 2가지: 가로, 세로', cases: [
    ['가로 · 3개 · 파랑', `root = Bars(labels=["아끼는 대출 이자", "잃는 적금 이자", "중도상환수수료"], values=[410537, 248371, 15450])`],
    ['가로 · 7개 · 주황', `root = Bars(labels=["월세", "통신요금", "대출 이자", "관리비", "카드 결제", "보험료", "용돈"], values=[450000, 55000, 41333, 120000, 69800, 80000, 200000], tone="orange")`],
    ['세로 · 3개 · 초록', `root = Bars(labels=["아끼는 대출 이자", "잃는 적금 이자", "수수료"], values=[410537, 248371, 15450], direction="vertical", tone="green")`],
    ['세로 · 6개 · 보라', `root = Bars(labels=["6월", "7월", "8월", "9월", "10월", "11월"], values=[620000, 540000, 710000, 580000, 593000, 245000], direction="vertical", tone="violet")`],
  ] },
  { title: '비교 카드 (Compare)', note: '선택지를 나란히 놓고 하나를 강조한다', cases: [
    ['3장 · 둘째 강조 · 청록', `root = Compare(labels=["지금 월세", "전세로 옮기면", "대구시 이자 지원"], values=[450000, 203250, 93675], unit="원", notes=["매달 내는 돈", "이자와 못 받는 예금 이자", "지원을 받는 경우"], best=1, tone="teal")`],
    ['2장 · 첫째 강조 · 보라', `root = Compare(labels=["3년 안에", "여력대로"], values=[1030000, 543667], unit="원", notes=["매달 필요한 돈", "65개월 걸려요"], best=1, tone="violet")`],
    ['4장 · 강조 없음', `root = Compare(labels=["12개월", "24개월", "36개월", "60개월"], values=[2.8, 3.0, 3.1, 3.1], unit="%")`],
  ] },
  { title: '타임라인 (Timeline)', note: '언제 무엇이 나가는지 날짜순으로', cases: [
    ['나갈 돈 7건 · 주황', `root = Timeline(dates=project_balance("debits[].on"), labels=project_balance("debits[].label"), values=project_balance("debits[].amount_won"), tone="orange")`],
    ['금액 없는 일정 · 파랑', `root = Timeline(dates=["2026-11-30", "2026-12-25", "2027-11-26"], labels=["이번 달 카드 실적 마감", "월급날", "적금 만기"])`],
  ] },
  { title: '상태 칩 (Tag) · 알림 상자 (Callout)', note: '상태 5가지: 안내, 좋음, 주의, 모자람, 중립. 색과 표시가 함께 바뀐다', cases: [
    ['상태 칩 5가지', `a = Tag(text="여력 안이에요", status="good")
b = Tag(text="49만 원 모자라요", status="bad")
c = Tag(text="마감 3일 전", status="warn")
d = Tag(text="은행 견적 기준", status="info")
e = Tag(text="가정")
root = Column([a, b, c, d, e])`],
    ['알림 상자 · 안내', `root = Callout(title="여력대로 모으면", text="65개월 걸려요. 기한을 늘려 보세요", status="info")`],
    ['알림 상자 · 주의', `root = Callout(title="깨기 전에 확인하세요", text="견적 유효 기간이 지나면 금액이 달라질 수 있어요", status="warn")`],
    ['알림 상자 · 좋음 / 모자람', `a = Callout(text="지금 속도면 목표보다 석 달 빨리 모여요", status="good")
b = Callout(title="잔액이 모자라요", text="12월 14일 카드 결제일에 6만 원이 부족해요", status="bad")
root = Column([a, b])`],
  ] },
  { title: '목록류: 조건 목록 · 이름-값 · 기준 문장 · 다음 질문', note: '', cases: [
    ['조건 목록 (Checklist)', `root = Checklist(check_pref_conditions("[0].items"))`],
    ['이름-값 (KeyValue)', `root = KeyValue(labels=["가진 돈", "필요한 전세대출", "대출 금리(연 %)"], values=[12300000, 48700000, 4.2])`],
    ['기준 문장 (Notes) · 제목', `root = Notes(items=compare_break_vs_keep("basis"), title="비교 기준")`],
    ['기준 문장 · 접어 두기 (눌러서 펼침)', `root = Notes(items=compare_break_vs_keep("basis"), title="비교 기준 보기", fold=true)`],
    ['다음 질문 (FollowUps)', `root = FollowUps(["기한을 5년으로 늘리면?", "목표를 3,000만 원으로 줄이면?", "중간에 500만 원 꺼내 써도 돼?"])`],
  ] },
  { title: 'A2UI 기본 부품', note: '글자, 버튼, 슬라이더, 카드, 구분선', cases: [
    ['버튼 3가지', `l1 = Text("이 금액으로 자동이체 걸기")
b1 = Button(l1, "primary", Event("preview_auto_transfer", {monthly_won: 500000}))
l2 = Text("적금 해지 미리 보기")
b2 = Button(l2, "default", Event("open_screen", {screen_id: "tx_history"}))
l3 = Text("거래내역에서 보기")
b3 = Button(l3, "borderless", Event("open_screen", {screen_id: "tx_history"}))
root = Column([b1, b2, b3])`],
    ['슬라이더', `$/v = 500000
root = Slider("매달 저축할 돈", 0, 1000000, $/v, 20)`],
    ['글자 크기와 구분선', `a = Text("결론 한 줄은 이렇게 굵게 나와요")
b = Text("본문 글자는 이 크기예요. 숫자는 부품이 보여 주고 글은 짧게 씁니다.")
d = Divider()
c = Text("작은 보충 글자는 이 크기예요", "caption")
root = Column([a, b, d, c])`],
    ['카드 안에 담기', `t = Text("카드 제목")
s = Stat(label="이번 달 남는 돈", value=43667, unit="원")
inner = Column([t, s])
root = Card(inner)`],
  ] },
  { title: '색 7가지', note: '부품의 tone으로 고른다. 한 화면에 2~3색까지', cases: [
    ['진행 막대로 본 7색', `a = Progress(label="blue 파랑", value=70, max=100, unit="%", tone="blue")
b = Progress(label="teal 청록", value=70, max=100, unit="%", tone="teal")
c = Progress(label="green 초록", value=70, max=100, unit="%", tone="green")
d = Progress(label="violet 보라", value=70, max=100, unit="%", tone="violet")
e = Progress(label="orange 주황", value=70, max=100, unit="%", tone="orange")
f = Progress(label="yellow 노랑", value=70, max=100, unit="%", tone="yellow")
g = Progress(label="gray 회색", value=70, max=100, unit="%", tone="gray")
root = Column([a, b, c, d, e, f, g])`],
    ['옅은 바탕 숫자로 본 색', `a = Stat(label="blue", value=1030000, unit="원", style="tinted", tone="blue")
b = Stat(label="teal", value=1030000, unit="원", style="tinted", tone="teal")
r1 = Row([a, b])
c = Stat(label="green", value=1030000, unit="원", style="tinted", tone="green")
d = Stat(label="violet", value=1030000, unit="원", style="tinted", tone="violet")
r2 = Row([c, d])
e = Stat(label="orange", value=1030000, unit="원", style="tinted", tone="orange")
f = Stat(label="yellow", value=1030000, unit="원", style="tinted", tone="yellow")
r3 = Row([e, f])
root = Column([r1, r2, r3])`],
  ] },
];
