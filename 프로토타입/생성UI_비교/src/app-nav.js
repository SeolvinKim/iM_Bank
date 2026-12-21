// 발표용 앱의 기존 기능 바로 이동. 이미 앱에 있는 화면(잔액·이체·거래내역·자동이체)을 부르는 짧은 요청은
// 모델을 부르지 않고 그 화면을 바로 연다(돈도 들지 않는다). 결과·비교·가정이 붙은 질문은 모델 분류기로 넘긴다.

// 기존 앱의 전체 메뉴. 실제 iM뱅크 앱 '전체' 화면(2026-12-15 캡처)의 분류·항목 이름과 순서를 그대로 따른다.
// screen이 있는 항목은 AppScreen이 그리는 합성 화면을 열고, 없는 항목은 '실제 앱 화면이 들어갈 자리'를 연다.
// sub는 캡처에서 펼친 모습을 본 하위 메뉴(계좌조회만 확인했다). 나머지 펼침 항목은 하위 이름을 지어내지 않고 바로 연다.
const m = (label, screen) => (screen ? { label, screen } : { label });
export const MENU = [
  { group: '조회·관리', items: [
    { label: '계좌조회', sub: [m('전체계좌조회', 'accounts'), m('거래내역조회', 'tx_history'), m('해지계좌조회'), m('휴면계좌조회'), m('만기재예치 내역조회'), m('계약서류조회')] },
    m('계좌관리'), m('출금계좌관리'), m('안전계좌'), m('보안계좌'), m('수표조회'), m('B2B조회'), m('고객확인제도 등록'), m('본인확인서 등록'), m('개인채무자보호법 관련조회'), m('내정보관리')] },
  { group: '이체', items: [m('계좌이체', 'transfer'), m('이체결과조회'), m('자동이체', 'standing_orders'), m('ATM출금'), m('받기'), m('대학기부금 이체'), m('이체관리', 'transfer_limit'), m('착오송금 반환동의')] },
  { group: '공과금', items: [m('납부'), m('납부내역조회'), m('대학등록금'), m('법원업무'), m('국민주택채권'), m('공공기관공채')] },
  { group: '예적금', items: [m('입출금 가입'), m('예적금 가입', 'installment_apply'), m('해지관리'), m('수수료면제통장'), m('무통장식전환'), m('기부금(사랑나눔통장)'), m('상품관리'), m('상품만기관리'), m('주택청약')] },
  { group: '카드', items: [m('카드 가입'), m('이용내역', 'card_bill'), m('실적충족현황'), m('내카드관리'), m('분실관리', 'report'), m('BC카드 대금결제'), m('배송조회/사용등록'), m('한도조회/변경'), m('차량구매캐시백서비스'), m('일부결제금액이월약정(리볼빙)'), m('단기카드대출(현금서비스)'), m('장기카드대출(카드론)'), m('마이태그')] },
  { group: '퇴직연금', items: [m('연금상품조회'), m('연금 가져오기'), m('개인형IRP 신규'), m('퇴직연금 현황'), m('퇴직연금 입금'), m('퇴직연금 운용'), m('퇴직연금 ETF'), m('디폴트옵션'), m('IRP 연금수령'), m('실물이전')] },
  { group: '대출', items: [m('대출 신청', 'loan_apply'), m('신청'), m('동의'), m('서류 제출'), m('약정'), m('조회 및 실행'), m('상환'), m('관리')] },
  { group: '펀드', items: [m('펀드 가입'), m('조회'), m('입금/환매 예약'), m('상품관리')] },
  { group: '로디', items: [m('서비스 안내'), m('신규 설계'), m('MY포트폴리오'), m('추가입금'), m('환매'), m('리밸런싱'), m('상품관리'), m('글로벌 시황/이슈'), m('FAQ')] },
  { group: '외환', items: [m('외화예금가입'), m('환율'), m('환전'), m('외화이체'), m('국내송금'), m('해외송금'), m('거래외국환은행지정'), m('환테크'), m('외국통화 보유점 조회'), m('QR해외결제(GLN)'), m('외화예금')] },
  { group: '신탁', items: [m('신탁 가입'), m('신탁계좌조회'), m('특정금전신탁(MMT)분할해지'), m('ETF 해지/해지예약'), m('신탁 목표수익률 등록/변경'), m('연금신탁채권형 만기변경')] },
  { group: 'ISA', items: [m('일임형ISA 가입'), m('일임형ISA 보유자산현황조회'), m('일임형ISA 해지예약등록'), m('신탁형ISA 관리')] },
  { group: '보험/노란우산', items: [m('보험/노란우산 가입'), m('최근설계보험'), m('보험 조회'), m('노란우산 조회')] },
  { group: '금융서비스', items: [m('마이데이터', 'mydata'), m('오픈뱅킹'), m('예적금 금리비교'), m('계좌통합관리서비스'), m('증명서/서류'), m('개인채무조정'), m('알림서비스', 'notice_settings'), m('연금 받는 계좌변경'), m('포용금융라운지'), m('정책자금 추천'), m('사업자 세금 환급 받기'), m('NFT지갑'), m('iM뱅크셀프창구'), m('인터넷뱅킹가입'), m('iM뱅크앱 가입/해지')] },
  { group: '생활서비스', items: [m('주류구매전용카드'), m('학생증(신분증) 신청'), m('iM외국인 등록금 결제 서비스'), m('iM모임라운지'), m('iM투자라운지'), m('상담예약신청', 'support')] },
];
// 전체 메뉴 맨 위 즐겨찾기(실제 앱 기본값)
export const FAVORITES = [m('계좌이체', 'transfer'), m('거래내역조회', 'tx_history'), m('이벤트', 'benefit')];

export const SCREEN_TITLES = {
  accounts: '전체계좌조회', transfer: '계좌이체', tx_history: '거래내역조회', standing_orders: '자동이체', transfer_limit: '이체한도 조회',
  card_bill: '카드 이용내역', installment_apply: '예적금 가입', loan_apply: '대출 신청', account_detail: '거래내역조회', mydata: '마이데이터',
  benefit: '이벤트', security: '인증·보안', notice_settings: '알림서비스', report: '분실·사고 신고', support: '상담예약신청',
};

// 결과를 묻거나 가정을 붙인 질문의 말. 이런 말이 있으면 바로 이동하지 않고 분류기로 보낸다
const thinking = /하면|되면|버틸|남아|남을|남는|까지|얼마나|어떻게|비교|줄이|늘리|바꾸|바꿔|옮기|옮겨|오르|내리|모으|모아|저축|가능|될까|할까|괜찮|왜|언제|며칠|평균|지난|최근|이번\s*달|달에|개월|추세/;
const KINDS = { 엄마: '어머니', 어머님: '어머니', 동생: '박지호', 친구: '김민수', 집주인: '집주인' };

// "30만원", "300,000원", "5만", "10만 원" → 원. 못 읽으면 undefined
export function wonOf(text) {
  const m = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(만|천)?\s*원?/g)?.find(s => /원|만|천/.test(s));
  if (!m) return undefined;
  const [, n, unit] = m.match(/(\d[\d,]*(?:\.\d+)?)\s*(만|천)?/);
  const v = Number(n.replace(/,/g, '')) * (unit === '만' ? 10000 : unit === '천' ? 1000 : 1);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : undefined;
}

export function payeeOf(text, payees = []) {
  const byName = payees.find(p => text.includes(p.name) || text.includes(p.name.replace(/\s*[○◯]+$/, '').replace(/\s+\S*○.*$/, '')));
  if (byName) return byName;
  const word = Object.keys(KINDS).find(k => text.includes(k));
  return word ? payees.find(p => p.name.startsWith(KINDS[word])) : undefined;
}

// 바로 이동할 화면 { screen, params } 또는 null(분류기로 보낸다)
export function quickRoute(question, data) {
  const q = question.trim();
  if (!q || q.length > 40 || thinking.test(q)) return null;
  if (/자동\s*이체/.test(q)) return /열어|보여|관리|목록|확인/.test(q) || q.replace(/\s/g, '') === '자동이체' ? { screen: 'standing_orders', params: {} } : null;
  if (/한도/.test(q) && /이체/.test(q)) return { screen: 'transfer_limit', params: {} };
  if (/보내|송금|이체/.test(q)) {
    const payee = payeeOf(q, data.payees), amount = wonOf(q);
    return { screen: 'transfer', params: { payee_id: payee?.payee_id, amount } };
  }
  // 금융사를 고르거나 합계를 묻는 잔액 질문은 화면 열기가 아니라 금융사별 합계 계산(sum_balances)으로 보낸다
  if (/잔액|잔고|전체\s*계좌|내\s*계좌|통장에\s*얼마/.test(q)) return /은행|뱅크|카드|증권|총|합|모두|전부|마다|별로|(?:^|\s)너|여기/.test(q) ? null : { screen: 'accounts', params: {} };
  if (/거래\s*내역|입출금\s*내역|쓴\s*내역/.test(q)) return { screen: 'tx_history', params: {} };
  if (/마이\s*데이터|다른\s*은행/.test(q) && /보여|열어|모아/.test(q)) return { screen: 'mydata', params: {} };
  return null;
}
