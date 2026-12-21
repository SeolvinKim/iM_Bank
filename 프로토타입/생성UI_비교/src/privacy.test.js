// 개인정보 마스킹 규칙 검사: 마스킹할 것은 마스킹하고, 금액·날짜·기간·금리 같은 질문 내용은 남긴다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskSensitive, privacyNotice } from './privacy.js';

const mask = t => maskSensitive(t).text;

test('식별번호를 종류별로 마스킹한다', () => {
  const cases = [
    ['내 주민번호 920602-1234567 맞아?', '내 주민번호 ******-******* 맞아?'],
    ['9206021234567로 조회해줘', '******-*******로 조회해줘'],
    ['외국인등록번호 950101-5123456', '외국인등록번호 ******-*******'],
    ['면허번호 12-34-567890-12', '면허번호 **-**-******-**'],
    ['여권 M12345678 만료', '여권 ********* 만료'],
    ['여권 M123A4567', '여권 *********'],
    ['카드 4111111111111111 정지', '카드 ****-****-****-**** 정지'],
    ['카드 1234-5678-9012-3456', '카드 ****-****-****-****'],
    ['508-1234-5678-90 계좌', '***-****-****-** 계좌'],
    ['01012345678로 연락', '***-****-****로 연락'],
    ['010-1234-5678 맞아', '***-****-**** 맞아'],
    ['메일 park.jh@example.com 로 보내줘', '메일 ****.**@*******.*** 로 보내줘'],
  ];
  for (const [q, want] of cases) assert.equal(mask(q), want, q);
});

test('화면에는 별표, AI에는 종류 이름표가 간다', () => {
  const r = maskSensitive('내 번호 010-1234-5678, 주민번호 920602-1234567, 비밀번호 1234');
  assert.equal(r.text, '내 번호 ***-****-****, 주민번호 ******-*******, 비밀번호 ****');
  assert.equal(r.forModel, '내 번호 [전화번호], 주민번호 [주민번호], 비밀번호 [비밀번호]');
  assert.doesNotMatch(r.forModel, /\d/);
});

test('비밀번호·OTP·CVC 값만 마스킹하고 낱말은 남긴다', () => {
  assert.equal(mask('비밀번호 1234 맞는지 봐줘'), '비밀번호 **** 맞는지 봐줘');
  assert.equal(mask('비번은 qwer1234'), '비번은 ****');
  assert.equal(mask('OTP 123456'), 'OTP ****');
  assert.equal(mask('cvc: 123'), 'cvc: ****');
  assert.equal(mask('보안카드 번호 4821'), '보안카드 번호 ****');
  assert.equal(mask('비밀번호 바꾸고 싶어'), '비밀번호 바꾸고 싶어');
  assert.equal(mask('shopping123 결제'), 'shopping123 결제');
});

test('금액·날짜·기간·금리는 마스킹하지 않는다', () => {
  const keep = '5,000만 원 300만원 3년 36개월 26일 12월 25일 3.5% 2026-12-25 1000000000원 1234567890123원';
  assert.equal(mask(keep), keep);
});

test('마스킹한 종류를 알려 주고, 비밀번호면 더 강하게 안내한다', () => {
  assert.equal(privacyNotice([]), null);
  assert.match(privacyNotice(maskSensitive('920602-1234567').found), /주민등록번호는 마스킹했어요/);
  assert.match(privacyNotice(maskSensitive('비밀번호 1234').found), /비밀번호·인증번호를 묻지 않아요/);
});
