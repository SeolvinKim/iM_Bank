// iM 부품 목록의 한 곳짜리 정의. make_catalog.mjs가 설계/catalog/a2ui_catalog.json을 만들 때, im.jsx가 화면을 그릴 때 같이 읽는다.
// OpenUI 기본 부품(94개)에서 은행 화면에 맞는 것을 골라 A2UI 부품으로 옮겼다. 괄호 안은 본뜬 OpenUI 부품.
// 속성 표기: t = string | number | strings(글자 배열) | value(아무 값·배열) | bool, e = 고를 수 있는 값
export const TONES = ['blue', 'teal', 'green', 'violet', 'orange', 'red', 'yellow', 'gray'];
export const STATUS = ['info', 'good', 'warn', 'bad', 'neutral'];
export const UNITS = ['원', '개월', '년', '일', '%', '%p', '건', '개'];
const tone = { e: TONES, d: '색. 한 화면에서 2~3가지만 쓰고, 같은 뜻에는 같은 색을 쓴다(기본 blue)' };
const unit = { e: UNITS, d: '숫자의 단위. 원이면 "1,212만 원"처럼 줄여 보여 준다' };

export const PARTS = {
  // (MetricIndicatorInline, BoldText)
  Stat: { d: '큰 숫자 하나. 질문의 결론 값에 쓴다. 화면 전체에 최대 두 개.',
    req: ['label', 'value'], props: {
      label: { t: 'string', d: '숫자 위의 작은 이름. 예: "월급날까지 쓸 수 있는 돈"' },
      value: { t: 'value', d: '숫자(은행 함수 결과) 또는 글자' }, unit,
      sub: { t: 'string', d: '숫자 아래 한 줄 보충' },
      size: { e: ['lg', 'md'], d: 'lg는 화면의 주인공 하나에만(기본 md)' },
      style: { e: ['plain', 'tinted', 'outline'], d: '바탕 모양: 없음, 옅은 색 바탕, 테두리(기본 plain)' }, tone } },
  // (Tag)
  Tag: { d: '짧은 상태 칩. 예: "여력 안", "49만 원 부족", "가정". status가 색과 표시를 정한다.',
    req: ['text'], props: { text: { t: 'string' }, status: { e: STATUS, d: 'good 좋음, warn 주의, bad 모자람·손해, info 안내(기본 neutral)' } } },
  // (TextCallout)
  Callout: { d: '눈에 띄게 알릴 한두 문장 상자. 주의할 점, 기회, 조건을 알릴 때. 한 화면에 하나만.',
    req: ['text'], props: { title: { t: 'string' }, text: { t: 'string' }, status: { t: 'string', d: 'info 안내, good 좋음, warn 주의, bad 모자람·손해, neutral 중립(기본 info). 은행 status_card.status 연결 가능' } } },
  // (RadialChart, Percentage)
  Progress: { d: '목표·한도·기준에 얼마나 찼는지. 예: 저축 여력 54만 / 필요한 돈 103만, 카드 실적 24만 / 30만. 기준을 넘으면 넘친 만큼을 진한 색으로 겹쳐 보여 준다.',
    req: ['value', 'max'], props: {
      label: { t: 'string' }, value: { t: 'number', d: '지금 값' }, max: { t: 'number', d: '기준 값' }, unit,
      shape: { e: ['bar', 'ring', 'half'], d: '모양: 가로 막대, 원, 반원 게이지(기본 bar)' }, tone } },
  // (SingleStackedBarChart, PieChart)
  Share: { d: '전체를 2~6조각으로 나눈 구성. 예: 월급이 어디로 가는지. 조각마다 색이 다르고 이름·금액·비율이 함께 나온다.',
    req: ['labels', 'values'], props: {
      labels: { t: 'strings', d: '조각 이름' }, values: { t: 'value', d: '조각 값(원) 배열' },
      tones: { t: 'strings', d: '조각 순서대로 색 지정. 보증금 부족처럼 모자란 몫은 red' },
      shape: { e: ['band', 'donut'], d: '모양: 한 줄 띠, 도넛(기본 band)' }, center: { t: 'string', d: 'donut 가운데에 쓸 글자' },
      exact: { t: 'bool', d: '금액을 원 단위 그대로 표시한다. 배분액을 더해 합계를 확인해야 할 때 쓴다' } } },
  // (Steps, ListBlock)
  Timeline: { d: '날짜순 목록. 언제 무엇이 나가고 들어오는지. 예: 월급날까지 나갈 돈.',
    req: ['dates', 'labels'], props: {
      dates: { t: 'value', d: '날짜(YYYY-MM-DD) 배열' }, labels: { t: 'strings', d: '항목 이름' }, values: { t: 'value', d: '금액(원) 배열' }, tone } },
  // (OverviewCardBlock, OptionCards)
  Compare: { d: '선택지를 카드로 비교한다. 두 개는 나란히, 세 개 이상은 위아래로 놓는다.',
    req: ['labels', 'values'], props: {
      labels: { t: 'strings', d: '카드 이름' }, values: { t: 'value', d: '카드 값 배열' }, unit,
      notes: { t: 'strings', d: '카드마다 한 줄 설명' }, best: { t: 'number', d: '강조할 카드 번호(0부터)' }, tone } },
  // (EntityList)
  KeyValue: { d: '이름과 값을 두 칸으로 나열. 계산에 쓴 값(잔액, 금리, 기한 등)을 보여 줄 때.',
    req: ['labels', 'values'], props: { labels: { t: 'strings' }, values: { t: 'value', d: '값 배열. 숫자면 unit을 붙인다' }, unit,
      units: { t: 'strings', d: '값마다 단위. 원과 개월처럼 단위가 섞이면 values 순서대로 쓴다. 예: ["원", "개월"]. 비운 자리는 unit을 쓴다' } } },
  // (HorizontalBarChart, BarChart)
  Bars: { d: '금액 2~8개를 막대로 비교한다. 크기 차이를 보여 줄 때. 화면에서 만 원으로 줄여 보여 준다.',
    req: ['labels', 'values'], props: {
      labels: { t: 'strings', d: '막대 이름' }, values: { t: 'value', d: '막대 값(원) 배열. labels와 길이가 같다' },
      direction: { e: ['horizontal', 'vertical'], d: '가로 막대, 세로 막대(기본 horizontal)' }, tone,
      tones: { t: 'strings', d: '막대마다 색. 뜻이 반대인 금액(낸 이자·받는 이자)을 나눌 때 tone 대신 쓴다. 예: ["orange", "teal"]' } } },
  // (LineChart, AreaChart)
  LineChart: { d: '시간에 따른 금액 변화를 둥근 곡선으로 보여 준다. 세로축은 원 금액이고 만 원으로 줄여 보여 준다. 0 아래 구간은 빨갛게 칠한다. 끝점을 강조하고, 손가락을 올리면 그 시점 값이 보인다.',
    req: ['labels', 'values'], props: {
      labels: { t: 'value', d: '가로축 값 목록. 개월 수, 연도, 날짜(YYYY-MM-DD) 중 하나. 기간이 다른 선을 비교하면 선마다 개월 수 배열을 넣는다' },
      values: { t: 'value', d: '세로 값(원). 선 하나는 숫자 배열, 선 여러 개는 배열의 배열' },
      names: { t: 'strings', d: '선 이름. 선이 하나면 끝점에도 붙인다. 여러 개면 values 순서대로. base를 주면 [아래 층 이름, 위 층 이름]' },
      base: { t: 'value', d: '아래 층 값(원) 배열. 예: 그때까지 넣은 돈(plan_goal의 curve[].paid_won). values와 길이가 같다. 주면 곡선 아래를 두 층으로 나눠 칠하고 끝 금액을 층마다 보여 준다. 선이 하나일 때만' },
      axis: { t: 'bool', d: 'true면 세로 눈금과 금액을 보인다(기본 false)' },
      targetLabel: { t: 'string', d: '목표 점선에 붙이는 이름과 금액' },
      labelUnit: { e: ['개월', '년', '날짜'], d: '가로축 값의 단위' }, target: { t: 'number', d: '가로 점선으로 표시할 목표 금액(원)' },
      shape: { e: ['area', 'line'], d: '모양: 곡선 아래를 옅게 칠한 면, 곡선만(기본 area). 선이 여러 개면 곡선만 그린다' }, tone,
      mark: { e: ['last', 'min'], d: '선마다 점과 금액을 찍을 자리: 끝(last), 가장 적을 때(min, 그날 날짜도 보인다). 질문이 "가장 적을 때"를 물으면 min(기본 last)' },
      events: { t: 'value', d: '곡선 위에 점으로 찍을 날짜 배열. labels 값 중에서. 예: project_balance("debits[].on"). 돈이 나가는 날이 잔액 곡선 어디인지 보여 준다' },
      eventLabels: { t: 'strings', d: 'events마다 이름. 손가락을 올리면 보인다. 예: project_balance("debits[].label")' },
      eventLines: { t: 'bool', d: 'true면 이벤트 날짜를 그래프 전체의 세로 안내선으로 표시한다' } } },
  Checklist: { d: '조건 목록. 항목마다 충족(met)·미충족(unmet)·모름(unknown) 표시와 놓친 이유를 보여 준다.',
    req: ['items'], props: { items: { t: 'value', d: '[{label, status, missing?}] 배열. check_pref_conditions의 items를 그대로 넣는다' } } },
  // (Accordion, SectionBlock)
  Notes: { d: '작은 글씨 목록. 비교 기준, 가정, 계산 기준 문장을 보여 준다.',
    req: ['items'], props: { items: { t: 'value', d: '문장 배열' }, title: { t: 'string', d: '목록 제목. 예: "계산 기준"' }, fold: { t: 'bool', d: 'true면 제목만 보이고 누르면 펼쳐진다. title이 있어야 한다' } } },
  // 고르기 칩, 계산 내역, 단계 넘기기, 체크 목록
  Choice: { d: '서너 개 중 하나를 고르는 칩. 고를 값이 2~4개로 정해진 조건(기간 1년·2년·3년 등)에 Slider 대신 쓴다. 고르면 같은 경로를 쓴 은행 함수가 다시 계산된다.',
    req: ['labels', 'values', 'value'], props: {
      label: { t: 'string', d: '칩 위의 작은 이름. 예: "모을 기간"' },
      labels: { t: 'strings', d: '칩에 쓸 글자. 예: ["2년", "3년", "5년"]' }, values: { t: 'value', d: '칩마다의 숫자 값. labels와 길이가 같다. 예: [24, 36, 60]' },
      value: { t: 'number', d: '고른 값을 담는 데이터 모델 경로. 예: $/months. 처음 값은 values 중 하나로 둔다' } } },
  AmountSlider: { d: '다른 입력값에 따라 최대 금액이 바뀌는 원 단위 금액 조절. 성과급을 여러 용도로 나눌 때 남은 금액을 max에 연결한다.',
    req: ['label', 'value', 'max'], props: {
      label: { t: 'string', d: '조절할 항목 이름' }, value: { t: 'number', d: '금액을 담는 데이터 모델 경로' },
      max: { t: 'number', d: '은행 도구에서 받아 온 최대 금액(원)' }, tone } },
  Waterfall: { d: '들어온 돈에서 여러 항목을 빼는 계산 내역. 시작 금액, 차감액, 남는 돈 또는 부족액을 원 단위로 쓴다. 예: 월급 − 고정지출 − 생활비 − 저축 = 남는 돈.',
    req: ['label', 'labels', 'values'], props: {
      label: { t: 'string', d: '시작 금액의 이름. 예: "월급"' }, total: { t: 'number', d: '시작 금액(원). 비우면 values의 합' },
      labels: { t: 'strings', d: '빠져나가는 순서대로의 이름. 마지막은 끝에 남는 돈' }, values: { t: 'value', d: '금액(원) 배열. 마지막 값은 남는 돈' }, tone } },
  Steps: { d: '순서가 있는 절차를 한 번에 한 단계씩 보여 준다. 이전·다음으로 넘긴다. 2~6단계. 필요한 서류·자격·기간을 지어내지 않는다.',
    req: ['titles'], props: { titles: { t: 'strings', d: '단계 제목' }, texts: { t: 'strings', d: '단계마다 한 줄 설명. titles와 길이가 같다' }, tone } },
  Todo: { d: '고객이 직접 체크하는 할 일 목록. 체크하면 위의 진행 막대가 찬다. 은행이 판단한 조건 충족 여부는 Checklist로 보여 준다. 항목은 고객이 말했거나 은행 함수가 준 것만 넣는다.',
    req: ['items'], props: { label: { t: 'string', d: '목록 이름. 예: "이사 전에 할 일"' }, items: { t: 'strings', d: '할 일 문장' }, tone } },
  // (FollowUpBlock)
  FollowUps: { d: '고객이 이어서 물어볼 만한 질문 2~3개. 화면 맨 끝, 은행 기능 버튼 아래에 둔다.',
    req: ['items'], props: { items: { t: 'strings', d: '질문 문장. 예: "기한을 5년으로 늘리면?"' } } },
};
