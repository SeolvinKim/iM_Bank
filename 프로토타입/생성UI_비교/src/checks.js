// 완성된 화면을 자동으로 검사한다. 화면을 읽고, 슬라이더를 옮기고, 버튼을 눌러 본다.
// 은행 도구를 부른 기록(log)과 화면 글자를 맞춰 본다.
const wait = ms => new Promise(r => setTimeout(r, ms));
const has = (text, n) => new RegExp('(^|\\D)' + n + '(\\D|$)').test(text.replace(/,/g, ''));
const first = v => Number(Array.isArray(v) ? v[0] : v);
const NONE = { text: '', textLen: 0, h: 0, sliders: 0, charts: 0, buttons: 0 };

export async function runChecks(api, log, q) {
  const out = [], add = (k, label, pass, note = '') => out.push({ k, label, pass: !!pass, note });
  const s0 = (await api?.snapshot()) || NONE;
  add('render', '화면이 그려졌다', s0.textLen > 10 && s0.h > 40, `글자 ${s0.textLen}자`);

  if (q.kind === 'lookup') {
    const call = log.findLast(e => e.name === 'find_payments');
    add('bank', '은행 도구로 조회했다', call?.result.count > 0, call ? `find_payments("${call.args.keyword}")` : '부른 기록이 없다');
    add('number', '결제일과 금액이 맞다', /11\s*[월.\-/]\s*0?5/.test(s0.text) && has(s0.text, 17000), '정답: 11월 5일, 17,000원');
    add('parts', '필요 없는 슬라이더를 넣지 않았다', s0.sliders === 0, `슬라이더 ${s0.sliders}개`);
    return out;
  }

  add('parts', '그래프, 슬라이더, 버튼이 있다', s0.charts > 0 && s0.sliders > 0 && s0.buttons > 0, `그래프 ${s0.charts}, 슬라이더 ${s0.sliders}, 버튼 ${s0.buttons}`);
  const plans = () => log.filter(e => e.name === 'plan_goal'), need = e => e?.result.monthly_needed_manwon;
  const p0 = plans().at(-1);
  add('number', '요약 숫자가 은행 계산과 같다', p0 && has(s0.text, need(p0)), p0 ? `은행 계산: 매달 ${need(p0)}만 원` : '은행 도구를 부르지 않았다');
  add('cond', '질문의 조건을 다 담았다', plans().some(e => Object.entries(q.args).every(([k, v]) => first(e.args[k]) === v)),
    '정답 조건: ' + Object.entries(q.args).map(([k, v]) => `${k}=${v}`).join(', '));

  const n0 = log.length, moved = await api.moveSlider();
  await wait(900);
  const s1 = (await api.snapshot()) || s0, p1 = plans().at(-1), viaBank = log.length > n0;
  add('slider', '슬라이더를 움직이면 은행 계산으로 다시 그린다', moved && viaBank && s1.text !== s0.text && has(s1.text, need(p1)),
    !moved ? '슬라이더가 없다' : !viaBank ? (s1.text !== s0.text ? '화면은 바뀌었지만 은행 도구를 거치지 않았다' : '반응이 없다') : `매달 ${need(p0)} → ${need(p1)}만 원`);

  const n1 = log.length, label = await api.clickAction();
  await wait(700);
  const pv = log.slice(n1).find(e => e.name === 'preview_auto_transfer'), s2 = (await api.snapshot()) || s1;
  const sent = pv && Math.round(first(pv.args.monthly_manwon)), cur = need(plans().at(-1));
  add('button', '버튼이 지금 값을 은행 기능으로 넘긴다', pv && sent === cur && /Face ID/i.test(s2.text),
    !label ? '버튼이 없다' : !pv ? `"${label}"을 눌렀지만 은행 기능을 부르지 않았다` : sent !== cur ? `넘긴 값 ${sent}, 화면 값 ${cur}`
      : !/Face ID/i.test(s2.text) ? '확인 카드에 승인 방법이 없다' : `"${label}" → 매달 ${sent}만 원, Face ID`);
  return out;
}
