// 개인정보 마스킹: 고객이 채팅에 쓴 식별번호·비밀번호를 화면·AI·서버 어디에도 원문으로 남기지 않는다.
// AI로 찾지 않고 정해진 규칙(형식 + 숫자 검증)으로만 찾는다. AI에게 찾게 하면 그 자체로 원문이 AI에 가기 때문이다.
// 쓰는 곳: 1) 앱이 질문을 받자마자(화면·대화 기록도 마스킹한 글자로) 2) AI로 보내기 직전 3) 서버가 AI로 넘기기 직전(앱을 거치지 않은 요청 대비)
// 한 번에 두 가지로 만든다: 화면에는 원래 모양을 남긴 별표(text), AI에는 [전화번호] 같은 이름표(forModel).
// AI에 별표를 보내면 질문 뜻을 못 읽어 답을 놓쳤다(2026-12-22 실측). 이름표는 종류만 알려 주고 숫자는 없다

const validDate = (mm, dd) => +mm >= 1 && +mm <= 12 && +dd >= 1 && +dd <= 31;
// 화면용 별표: 숫자·영문만 *로, 하이픈·@·점은 그대로.
// 붙여 쓴 번호는 흔히 쓰는 자리 나눔으로 보여 준다(010-****-**** 모양). 비밀번호류는 길이도 숨기려고 늘 ****다
const star = m => m.replace(/[A-Za-z0-9]/g, '*');
const shape = (...sizes) => sizes.map(n => '*'.repeat(n)).join('-');
const luhn = digits => [...digits].reverse().reduce((s, c, i) => { let d = +c; if (i % 2) { d *= 2; if (d > 9) d -= 9; } return s + d; }, 0) % 10 === 0;

// 순서가 중요하다: 긴 형식(운전면허·주민번호)을 먼저 마스킹해야 뒤의 계좌번호 규칙이 잘못 먹지 않는다
const RULES = [
  // 비밀번호·OTP·CVC·보안카드: 낱말 바로 뒤의 값만 마스킹한다("비밀번호 바꾸고 싶어"는 그대로)
  [/(?<![A-Za-z])(비밀\s*번호|비번|패스워드|password|핀\s*번호|pin|otp|cvc|cvv|보안\s*카드(?:\s*번호)?)(\s*(?:은|는|이|가|:|=)?\s*)([A-Za-z0-9!@#$%^&*]{3,})/gi,
    (m, key, sep) => { const k = key.toLowerCase().replace(/\s/g, ''); const label = k === 'otp' ? 'OTP' : /cvc|cvv/.test(k) ? 'CVC' : k.startsWith('보안카드') ? '보안카드 번호' : '비밀번호'; return ['****', label, key + sep]; }],
  // 운전면허번호 12-34-567890-12
  [/(?<!\d)\d{2}-\d{2}-\d{6}-\d{2}(?!\d)/g, m => [star(m), '운전면허번호']],
  // 주민등록번호·외국인등록번호: 하이픈 있는 형식은 모두, 붙여 쓴 13자리는 생년월일이 맞을 때만. 뒷자리 첫 숫자 5~8은 외국인
  [/(?<!\d)\d{6}\s?-\s?\d{7}(?!\d)/g, m => { const f = m.replace(/\D/g, '')[6]; return [star(m), f >= '5' && f <= '8' ? '외국인등록번호' : '주민등록번호']; }],
  [/(?<!\d)\d{2}(\d{2})(\d{2})[1-8]\d{6}(?!\d|\s*(?:원|만|억))/g, (m, mm, dd) => validDate(mm, dd) ? [shape(6, 7), m[6] >= '5' ? '외국인등록번호' : '주민등록번호'] : null],
  // 여권번호: 영문 1자리 + 숫자 8자리, 또는 새 여권 M123A4567
  [/(?<![A-Za-z0-9])[MSRODmsrod](?:\d{8}|\d{3}[A-Za-z]\d{4})(?![A-Za-z0-9])/g, m => [star(m), '여권번호']],
  // 이메일
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, m => [star(m), '이메일']],
  // 휴대전화
  [/(?<!\d)01[016789][- ]?\d{3,4}[- ]?\d{4}(?!\d)/g, m => { const n = m.replace(/\D/g, '').length; return [/[- ]/.test(m) ? star(m) : shape(3, n - 7, 4), '전화번호']; }],
  // 카드번호: 4자리씩 끊은 16자리, 또는 붙여 쓴 15~16자리 중 카드 검증식(Luhn)을 통과한 것
  [/(?<![\d-])\d{4}([- ])\d{4}\1\d{4}\1\d{4}(?![\d-])/g, m => [star(m), '카드번호']],
  [/(?<!\d)\d{15,16}(?!\d)/g, m => luhn(m) ? [m.length === 16 ? shape(4, 4, 4, 4) : shape(4, 6, 5), '카드번호'] : null],
  // 계좌번호: 하이픈으로 이은 10~14자리, 또는 붙여 쓴 10~14자리(뒤에 원·만·%·년 같은 단위가 오면 금액이라 둔다)
  [/(?<!\d)\d+(?:-\d+)+(?!\d)/g, m => { const n = m.replaceAll('-', '').length; return n >= 10 && n <= 14 ? [star(m), '계좌번호'] : null; }],
  [/(?<!\d)\d{10,14}(?!\d|\s*(?:원|만|억|%|년|개월|일))/g, m => [star(m), '계좌번호']],
];

const LABEL = { 주민등록번호: '주민번호' };
// { text: 화면용(별표), forModel: AI용([전화번호] 같은 이름표), found: 마스킹한 종류(중복 없음) }
export function maskSensitive(input) {
  const found = new Set();
  let text = String(input ?? ''), forModel = text;
  for (const [re, fn] of RULES) {
    text = text.replace(re, (...args) => { const r = fn(...args); if (!r) return args[0]; found.add(r[1]); return (r[2] ?? '') + r[0]; });
    forModel = forModel.replace(re, (...args) => { const r = fn(...args); return r ? `${r[2] ?? ''}[${LABEL[r[1]] ?? r[1]}]` : args[0]; });
  }
  return { text, forModel, found: [...found] };
}

// 비밀번호처럼 은행이 절대 묻지 않는 값
const SECRETS = new Set(['비밀번호', 'OTP', 'CVC', '보안카드 번호']);
// 마스킹한 뒤 질문 밑에 보여 줄 안내. 마스킹한 게 없으면 null
export function privacyNotice(found) {
  if (!found?.length) return null;
  const secret = found.some(f => SECRETS.has(f));
  return `입력하신 ${found.join('·')}는 마스킹했어요. ${secret ? 'iM뱅크는 채팅으로 비밀번호·인증번호를 묻지 않아요. 다른 곳에도 알려 주지 마세요.' : '이런 정보는 대화에 쓰지 않아도 돼요.'}`;
}
