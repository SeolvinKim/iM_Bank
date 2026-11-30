// iM 부품 목록의 한 곳짜리 정의. make_catalog.mjs가 설계/catalog/a2ui_catalog.json을 만들 때, im.jsx가 화면을 그릴 때 같이 읽는다.
// OpenUI 기본 부품(94개)에서 은행 화면에 맞는 것을 골라 A2UI 부품으로 옮겼다. 괄호 안은 본뜬 OpenUI 부품.
// 속성 표기: t = string | number | strings(글자 배열) | value(아무 값·배열) | bool, e = 고를 수 있는 값
export const TONES = ['blue', 'teal', 'green', 'violet', 'orange', 'yellow', 'gray'];
export const STATUS = ['info', 'good', 'warn', 'bad', 'neutral'];
export const UNITS = ['원', '개월', '년', '일', '%', '%p', '건', '개'];
const tone = { e: TONES, d: '색. 한 화면에서 2~3가지만 쓰고, 같은 뜻에는 같은 색을 쓴다(기본 blue)' };
const unit = { e: UNITS, d: '숫자의 단위. 원이면 "1,212만 원"처럼 줄여 보여 준다' };

export const PARTS = {
  // (MetricIndicatorInline, BoldText)
  Stat: { d: '큰 숫자 하나. 질문의 결론 값을 크게 보여 준다. 숫자 여러 개를 나란히 보이려면 Row에 Stat을 2~3개 넣는다.',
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
    req: ['text'], props: { title: { t: 'string' }, text: { t: 'string' }, status: { e: STATUS, d: '기본 info' } } },
  // (RadialChart, Percentage)
  Progress: { d: '목표·한도·기준에 얼마나 찼는지. 예: 저축 여력 54만 / 필요한 돈 103만, 카드 실적 24만 / 30만.',
    req: ['value', 'max'], props: {
      label: { t: 'string' }, value: { t: 'number', d: '지금 값' }, max: { t: 'number', d: '기준 값' }, unit,
      shape: { e: ['bar', 'ring', 'half'], d: '모양: 가로 막대, 원, 반원 게이지(기본 bar)' }, tone } },
  // (SingleStackedBarChart, PieChart)
  Share: { d: '전체를 2~6조각으로 나눈 구성. 예: 월급이 어디로 가는지. 조각마다 색이 다르고 이름·금액·비율이 함께 나온다.',
    req: ['labels', 'values'], props: {
      labels: { t: 'strings', d: '조각 이름' }, values: { t: 'value', d: '조각 값(원) 배열' },
      shape: { e: ['band', 'donut'], d: '모양: 한 줄 띠, 도넛(기본 band)' }, center: { t: 'string', d: 'donut 가운데에 쓸 글자' } } },
  // (Steps, ListBlock)
  Timeline: { d: '날짜순 목록. 언제 무엇이 나가고 들어오는지. 예: 월급날까지 나갈 돈.',
    req: ['dates', 'labels'], props: {
      dates: { t: 'value', d: '날짜(YYYY-MM-DD) 배열' }, labels: { t: 'strings', d: '항목 이름' }, values: { t: 'value', d: '금액(원) 배열' }, tone } },
  // (OverviewCardBlock, OptionCards)
  Compare: { d: '선택지 2~4개를 카드로 나란히 놓고 비교. 예: 지금 월세 / 전세로 옮기면 / 이자 지원을 받으면.',
    req: ['labels', 'values'], props: {
      labels: { t: 'strings', d: '카드 이름' }, values: { t: 'value', d: '카드 값 배열' }, unit,
      notes: { t: 'strings', d: '카드마다 한 줄 설명' }, best: { t: 'number', d: '강조할 카드 번호(0부터)' }, tone } },
  // (EntityList)
  KeyValue: { d: '이름과 값을 두 칸으로 나열. 계산에 쓴 값(잔액, 금리, 기한 등)을 보여 줄 때.',
    req: ['labels', 'values'], props: { labels: { t: 'strings' }, values: { t: 'value', d: '값 배열. 숫자면 unit을 붙인다' }, unit } },
  // (HorizontalBarChart, BarChart)
  Bars: { d: '금액 2~8개를 막대로 비교한다. 크기 차이를 보여 줄 때. 화면에서 만 원으로 줄여 보여 준다.',
    req: ['labels', 'values'], props: {
      labels: { t: 'strings', d: '막대 이름' }, values: { t: 'value', d: '막대 값(원) 배열. labels와 길이가 같다' },
      direction: { e: ['horizontal', 'vertical'], d: '가로 막대, 세로 막대(기본 horizontal)' }, tone } },
  // (LineChart, AreaChart)
  LineChart: { d: '시간에 따른 금액 변화. 세로축은 원 금액이고 만 원으로 줄여 보여 준다. 0 아래 구간은 빨갛게 칠한다. 손가락을 올리면 그 시점 값이 보인다.',
    req: ['labels', 'values'], props: {
      labels: { t: 'value', d: '가로축 값 목록. 개월 수, 연도, 날짜(YYYY-MM-DD) 중 하나' },
      values: { t: 'value', d: '세로 값(원). 선 하나는 숫자 배열, 선 여러 개는 배열의 배열' },
      names: { t: 'strings', d: '선 이름. 선이 여러 개일 때 values 순서대로' },
      labelUnit: { e: ['개월', '년', '날짜'], d: '가로축 값의 단위' }, target: { t: 'number', d: '가로 점선으로 표시할 목표 금액(원)' },
      shape: { e: ['line', 'area', 'step'], d: '모양: 선, 아래를 칠한 면, 계단(기본 line). 잔액처럼 날마다 뚝뚝 바뀌면 step' }, tone } },
  Checklist: { d: '조건 목록. 항목마다 충족(met)·미충족(unmet)·모름(unknown) 표시와 놓친 이유를 보여 준다.',
    req: ['items'], props: { items: { t: 'value', d: '[{label, status, missing?}] 배열. check_pref_conditions의 items를 그대로 넣는다' } } },
  // (Accordion, SectionBlock)
  Notes: { d: '작은 글씨 목록. 비교 기준, 가정, 계산 기준 문장을 보여 준다.',
    req: ['items'], props: { items: { t: 'value', d: '문장 배열' }, title: { t: 'string', d: '목록 제목. 예: "계산 기준"' }, fold: { t: 'bool', d: 'true면 제목만 보이고 누르면 펼쳐진다. title이 있어야 한다' } } },
  // (FollowUpBlock)
  FollowUps: { d: '고객이 이어서 물어볼 만한 질문 2~3개. 화면 맨 끝, 은행 기능 버튼 아래에 둔다.',
    req: ['items'], props: { items: { t: 'strings', d: '질문 문장. 예: "기한을 5년으로 늘리면?"' } } },
};
