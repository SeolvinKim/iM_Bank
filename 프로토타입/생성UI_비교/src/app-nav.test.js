import test from 'node:test';
import assert from 'node:assert/strict';
import { PERSONAS } from '../../bank/load.ts';
import { quickRoute, wonOf } from './app-nav.js';

const data = PERSONAS.park.data;
test('기존 기능 바로 이동: 이체·잔액·거래내역·자동이체', () => {
  assert.deepEqual(quickRoute('어머니께 30만원 보내줘', data), { screen: 'transfer', params: { payee_id: 'py_1001', amount: 300000 } });
  assert.equal(quickRoute('엄마한테 5만 송금', data).params.amount, 50000);
  assert.equal(quickRoute('김민수 45,000원 이체해줘', data).params.payee_id, 'py_1003');
  assert.deepEqual(quickRoute('즉시이체', data), { screen: 'transfer', params: { payee_id: undefined, amount: undefined } });
  assert.equal(quickRoute('잔액 보여줘', data).screen, 'accounts');
  assert.equal(quickRoute('신한은행 잔액 얼마야?', data), null, '금융사를 고른 잔액 질문은 합계 계산으로 보낸다');
  assert.equal(quickRoute('너한테 있는 잔액 총 얼마야?', data), null);
  assert.equal(quickRoute('거래내역', data).screen, 'tx_history');
  assert.equal(quickRoute('자동이체 목록 보여줘', data).screen, 'standing_orders');
  assert.equal(quickRoute('이체 한도 알려줘', data).screen, 'transfer_limit');
});
test('결과·가정을 묻는 질문은 바로 이동하지 않고 분류기로 보낸다', () => {
  for (const q of ['월급날까지 버틸 수 있어?', '어머니께 30만원 보내면 월급날까지 괜찮아?', '최근 3개월 배달비 달별로 보여줘', '이번 달 카드값 얼마야?', '월세 이체일 26일로 바꾸면?', '금리 1%p 오르면 내 예금이랑 대출 이자 어떻게 돼?', '자동이체 날짜 옮기면 어떻게 돼?']) assert.equal(quickRoute(q, data), null, q);
});
test('금액 읽기', () => {
  assert.equal(wonOf('30만원'), 300000);
  assert.equal(wonOf('300,000원'), 300000);
  assert.equal(wonOf('10만 원'), 100000);
  assert.equal(wonOf('어머니께'), undefined);
});
