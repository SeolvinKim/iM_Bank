// 발표 앱에서 아직 비어 있던 기존 앱 화면 6개: 예적금 가입·대출 신청·상담예약신청·알림서비스·이벤트·인증·보안.
// 실제 iM뱅크 앱 캡처(디자인시스템/캡처_2026-12-15)의 메뉴 이름과 색·버튼(설계/디자인시스템.html)을 따른다.
// 상품·금리·한도는 가상 상품(bank/reference/products.json)과 은행 계산(T11 가심사)에서 받는다. 실제로 가입·신청되지 않는다.
import { useState } from 'react';
import { PERSONAS, REF } from '../../bank/load.ts';
import { formatDay, TODAY } from './im.jsx';

const { data } = PERSONAS.park;
const main = data.accounts.find(a => a.kind === 'demand' && a.status === 'active');
const won = v => Math.round(v ?? 0).toLocaleString('ko-KR') + '원';
const man = v => (v >= 100_000_000 ? Math.floor(v / 100_000_000).toLocaleString('ko-KR') + '억 ' : '') + (v % 100_000_000 ? Math.round(v % 100_000_000 / 10_000).toLocaleString('ko-KR') + '만' : '') + '원';
const TAX = 0.154;

const Check = ({ on }) => <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill={on ? 'var(--mint)' : '#fff'} stroke={on ? 'var(--mint)' : '#C9CDCC'} /><path d="M7 12.5l3.2 3L17 9" fill="none" stroke={on ? '#fff' : '#C9CDCC'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Toggle = ({ on, onChange, label }) => <button type="button" role="switch" aria-checked={on} aria-label={label} className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)}><i /></button>;
const Steps = ({ now, names }) => <ol className="steps" aria-label="진행 단계">{names.map((n, i) => <li key={n} className={i === now ? 'on' : i < now ? 'past' : ''}>{n}</li>)}</ol>;

// 약관 동의: 전체 동의 + 항목별(금융소비자보호법 설명의무 확인 포함)
function Agree({ items, value, onChange }) {
  const all = items.every((_, i) => value[i]);
  return <section className="agree">
    <button type="button" className="agree-all" onClick={() => onChange(items.map(() => !all))}><Check on={all} /><b>전체 동의</b></button>
    <ul>{items.map((t, i) => <li key={t}><button type="button" onClick={() => onChange(value.map((v, j) => (j === i ? !v : v)))}><Check on={value[i]} /><span>{t}</span></button><span className="see">보기</span></li>)}</ul>
  </section>;
}

function Done({ title, lines, onDone }) {
  return <div className="scr-pad done"><span className="done-mark"><Check on /></span><p className="big">{title}</p>
    {lines.length > 0 && <dl className="done-list">{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    <p className="cap">시연 화면이라 실제로 가입·신청되지 않았어요.</p>
    <button className="btn primary" type="button" onClick={onDone}>확인</button></div>;
}

/* ── 예적금 가입 (AI 답의 '적금 가입' 버튼, 메뉴 예적금 > 예적금 가입) ── */
export function InstallmentScreen({ params, onDone }) {
  const prd = REF.products.find(p => p.product_id === params.product_id) ?? REF.products.find(p => p.kind === 'installment');
  const terms = prd.rate_table.map(r => r.term_months);
  const [step, setStep] = useState(params.step ?? 0), [monthly, setMonthly] = useState(String(params.monthly_won ?? 300000)), [term, setTerm] = useState(terms.includes(params.term_months) ? params.term_months : terms[0]);
  const [day, setDay] = useState(26), [agree, setAgree] = useState([false, false, false, false]), [confirm, setConfirm] = useState(false);
  const base = prd.rate_table.find(r => r.term_months === term)?.rate ?? 0, prefMax = prd.pref_conditions.reduce((s, c) => s + c.rate_add, 0);
  const n = Number(monthly) || 0, payout = n * term + n * base / 100 / 12 * term * (term + 1) / 2 * (1 - TAX);
  const over = n > 0 && n < 10000 ? '1만 원부터 넣을 수 있어요.' : prd.limit?.max && n > prd.limit.max ? `월 ${won(prd.limit.max)}까지 넣을 수 있어요.` : '';
  if (step === 3) return <Done title={<>{prd.name}<br /><b>가입을 마쳤어요</b></>} onDone={onDone} lines={[['매달', won(n)], ['기간', term + '개월'], ['자동이체', `매달 ${day}일 · ${main.product_name}`], ['만기 예상(세후)', won(payout)]]} />;
  return <div className="scr-pad">
    <Steps now={step} names={['상품 확인', '가입 정보', '약관 동의']} />
    {step === 0 && <>
      <section className="prd-head"><small className="lab">적금</small><p className="prd-name">{prd.name}</p><p className="rate">연 <b>{base.toFixed(2)}</b>% ~ <b>{(base + prefMax).toFixed(2)}</b>%</p><p className="cap">{term}개월 기준 · 세전 · {formatDay(prd.checked_on)} 고시</p></section>
      <section><h3>기간별 기본금리</h3><ul className="list">{prd.rate_table.map(r => <li key={r.term_months}><span>{r.term_months}개월</span><b>연 {r.rate.toFixed(2)}%</b></li>)}</ul></section>
      {prd.pref_conditions.length > 0 && <section><h3>우대금리 최대 연 {prefMax.toFixed(2)}%p</h3><ul className="list">{prd.pref_conditions.map(c => <li key={c.condition_id}><span>{c.label}</span><b className="plus">+{c.rate_add.toFixed(2)}%p</b></li>)}</ul></section>}
      <section className="box"><small className="lab">예금자보호</small><p className="cap dark">이 예금은 예금자보호법에 따라 원금과 소정의 이자를 합하여 1인당 1억 원까지 보호돼요.</p></section>
      <div className="bottom"><button type="button" className="btn primary" onClick={() => setStep(1)}>가입하기</button></div>
    </>}
    {step === 1 && <>
      <section><h3>매달 넣을 금액</h3>
        <label className="amount"><input inputMode="numeric" value={n ? n.toLocaleString('ko-KR') : ''} onChange={e => setMonthly(e.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="얼마씩 넣을까요?" aria-label="매달 넣을 금액" /><span>원</span></label>
        <div className="quick">{[100000, 300000, 500000].map(v => <button type="button" key={v} className={'chip' + (n === v ? ' on' : '')} onClick={() => setMonthly(String(v))}>{v / 10000}만</button>)}</div>
        {over && <p className="warn">{over}</p>}</section>
      <section><h3>기간</h3><div className="seg">{terms.map(t => <button type="button" key={t} aria-pressed={term === t} onClick={() => setTerm(t)}>{t}개월</button>)}</div></section>
      <section><h3>출금 계좌</h3><div className="box"><p className="acc-line"><b>{main.product_name}</b><span>{main.masked_number}</span></p><p className="cap">출금 가능 {won(main.balance)}</p></div></section>
      <section><h3>자동이체일</h3><div className="seg">{[1, 10, 26].map(d => <button type="button" key={d} aria-pressed={day === d} onClick={() => setDay(d)}>매달 {d}일</button>)}</div><p className="cap">월급날(25일) 다음 날로 맞춰 두었어요.</p></section>
      <section className="box"><small className="lab">만기 예상 수령액 (세후, 기본금리)</small><p className="total">{won(payout)}</p><p className="cap">원금 {won(n * term)} + 이자 {won(payout - n * term)} · 이자소득세 15.4%</p></section>
      <div className="bottom two"><button type="button" className="btn gray" onClick={() => setStep(0)}>이전</button><button type="button" className="btn primary" disabled={!n || !!over} onClick={() => setStep(2)}>다음</button></div>
    </>}
    {step === 2 && <>
      <p className="lead">가입 전에 아래 내용을 확인해 주세요.</p>
      <Agree items={['상품설명서 설명을 듣고 이해했어요 (필수)', '적립식예금 약관 (필수)', `${prd.name} 특약 (필수)`, '예금자보호법 안내 확인 (필수)']} value={agree} onChange={setAgree} />
      <section className="box"><p className="cap dark">중도에 해지하면 약정한 금리보다 낮은 중도해지 금리가 적용돼요.</p></section>
      <div className="bottom two"><button type="button" className="btn gray" onClick={() => setStep(1)}>이전</button><button type="button" className="btn primary" disabled={!agree.every(Boolean)} onClick={() => setConfirm(true)}>가입하기</button></div>
    </>}
    {confirm && <div className="dim" onClick={e => e.target === e.currentTarget && setConfirm(false)}><div className="sheet" role="dialog" aria-modal="true" aria-label="가입 확인">
      <p className="t">{prd.name}에 가입할까요?</p>
      <dl><div><dt>매달</dt><dd>{won(n)}</dd></div><div><dt>기간</dt><dd>{term}개월</dd></div><div><dt>기본금리</dt><dd>연 {base.toFixed(2)}%</dd></div><div><dt>출금 계좌</dt><dd>{main.product_name}</dd></div><div><dt>자동이체</dt><dd>매달 {day}일</dd></div></dl>
      <div className="act"><button type="button" className="btn gray" onClick={() => setConfirm(false)}>취소</button><button type="button" className="btn primary" onClick={() => { setConfirm(false); setStep(3); }}>인증하고 가입</button></div>
    </div></div>}
  </div>;
}

/* ── 대출 신청 (메뉴 대출 > 대출 신청, 주거비 비교 답의 '대출 신청' 버튼) ── */
export function LoanScreen({ params, bank, onDone }) {
  const prd = REF.products.find(p => p.product_id === params.product_id && p.kind === 'loan') ?? REF.products.find(p => p.loan_type === 'jeonse');
  const q = bank.call('T11', { product_id: prd.product_id }), pre = q.ok ? q.result.output : { limit: prd.limit.max, rate: prd.rate_table[0].rate, valid_until: TODAY };
  const term = prd.rate_table[0].term_months;
  const [step, setStep] = useState(params.step ?? 0), [amount, setAmount] = useState(String(Math.min(pre.limit, 100_000_000))), [repay, setRepay] = useState('만기일시상환'), [agree, setAgree] = useState([false, false, false, false]);
  const n = Number(amount) || 0, over = n > pre.limit ? `예상 한도 ${man(pre.limit)}를 넘어요.` : '';
  const monthlyInterest = n * pre.rate / 100 / 12;
  if (step === 3) return <Done title={<>{prd.name}<br /><b>신청을 접수했어요</b></>} onDone={onDone} lines={[['신청 금액', man(n)], ['금리(예상)', `연 ${pre.rate.toFixed(2)}%`], ['심사 결과', '1~2영업일 안에 알림으로']]} />;
  return <div className="scr-pad">
    <Steps now={step} names={['한도 확인', '신청 정보', '서류·동의']} />
    {step === 0 && <>
      <section className="prd-head"><small className="lab">{prd.loan_type === 'jeonse' ? '전세자금대출' : '신용대출'}</small><p className="prd-name">{prd.name}</p></section>
      <section className="box limit"><small className="lab">박종호님 예상 한도</small><p className="total">{man(pre.limit)}</p>
        <dl><div><dt>예상 금리</dt><dd>연 {pre.rate.toFixed(2)}%</dd></div><div><dt>대출 기간</dt><dd>{term}개월</dd></div><div><dt>결과 유효기간</dt><dd>{formatDay(pre.valid_until)}까지</dd></div></dl></section>
      <p className="cap">가심사 결과예요. 신용점수에는 영향이 없고, 서류 심사 후 한도와 금리가 달라질 수 있어요.</p>
      <section><h3>신청 자격</h3><ul className="list">
        <li><span>나이</span><b>만 {prd.eligibility.age_min ?? 19}~{prd.eligibility.age_max ?? '−'}세</b></li>
        <li><span>재직</span><b>재직 3개월 이상</b></li>
        {prd.loan_type === 'jeonse' && <li><span>임대차계약</span><b>보증금 5% 이상 납부</b></li>}</ul></section>
      <div className="bottom"><button type="button" className="btn primary" onClick={() => setStep(1)}>신청하기</button></div>
    </>}
    {step === 1 && <>
      <section><h3>필요한 금액</h3>
        <label className="amount"><input inputMode="numeric" value={n ? n.toLocaleString('ko-KR') : ''} onChange={e => setAmount(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="얼마가 필요하세요?" aria-label="신청 금액" /><span>원</span></label>
        {over ? <p className="warn">{over}</p> : <p className="cap">최대 {man(pre.limit)}</p>}</section>
      <section><h3>상환 방법</h3><div className="seg">{['만기일시상환', '원리금균등상환'].map(r => <button type="button" key={r} aria-pressed={repay === r} onClick={() => setRepay(r)}>{r}</button>)}</div></section>
      <section><h3>입금·이자 출금 계좌</h3><div className="box"><p className="acc-line"><b>{main.product_name}</b><span>{main.masked_number}</span></p></div></section>
      <section className="box"><small className="lab">{repay === '만기일시상환' ? '매달 내는 이자(예상)' : '매달 내는 원리금(예상)'}</small>
        <p className="total">{won(repay === '만기일시상환' ? monthlyInterest : n * (pre.rate / 1200) / (1 - (1 + pre.rate / 1200) ** -term))}</p><p className="cap">연 {pre.rate.toFixed(2)}% · {term}개월 기준</p></section>
      <div className="bottom two"><button type="button" className="btn gray" onClick={() => setStep(0)}>이전</button><button type="button" className="btn primary" disabled={!n || !!over} onClick={() => setStep(2)}>다음</button></div>
    </>}
    {step === 2 && <>
      <section><h3>제출 서류</h3><ul className="list docs">
        <li><div><b>재직·소득 서류</b><small>건강보험·국세청 자료를 인증서로 바로 가져와요</small></div><span className="tag">자동 제출</span></li>
        {prd.loan_type === 'jeonse' && <li><div><b>임대차계약서</b><small>확정일자를 받은 계약서 사진</small></div><button type="button" className="btn gray sm">촬영</button></li>}
        <li><div><b>신분증</b><small>주민등록증 또는 운전면허증</small></div><button type="button" className="btn gray sm">촬영</button></li></ul></section>
      <Agree items={['대출상품설명서 설명을 듣고 이해했어요 (필수)', '여신거래기본약관 (필수)', '개인(신용)정보 조회·제공 동의 (필수)', '적합성·적정성 확인 (필수)']} value={agree} onChange={setAgree} />
      <div className="bottom two"><button type="button" className="btn gray" onClick={() => setStep(1)}>이전</button><button type="button" className="btn primary" disabled={!agree.every(Boolean)} onClick={() => setStep(3)}>신청 완료</button></div>
    </>}
  </div>;
}

/* ── 상담예약신청 (메뉴 금융서비스 > 상담예약신청, 분실·사고 신고 다음) ── */
const businessDays = (from, count) => { const out = [], d = new Date(from + 'T00:00:00'); while (out.length < count) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) out.push(new Date(d)); } return out; };
const dayLabel = d => `${d.getMonth() + 1}.${d.getDate()} (${'일월화수목금토'[d.getDay()]})`;
export function SupportScreen({ params, onDone }) {
  const days = businessDays(TODAY, 5);
  const [topic, setTopic] = useState(params.topic ?? '예적금'), [how, setHow] = useState('영업점 방문'), [day, setDay] = useState(0), [slot, setSlot] = useState('10:00'), [sent, setSent] = useState(false);
  const branch = '대구 달서구 영업점(가상)', slots = ['09:30', '10:00', '11:00', '13:30', '14:30', '15:30'], full = ['11:00', '14:30'];
  if (sent) return <Done title={<>{dayLabel(days[day])} {slot}<br /><b>상담을 예약했어요</b></>} onDone={onDone} lines={[['상담 분야', topic], ['방법', how], ...(how === '영업점 방문' ? [['영업점', branch]] : [['전화 받을 번호', '010-****-7825']])]} />;
  return <div className="scr-pad">
    <section><h3>무엇을 상담할까요?</h3><div className="quick">{['예적금', '대출', '카드', '분실·사고', '자산관리', '기타'].map(t => <button type="button" key={t} className={'chip' + (topic === t ? ' on' : '')} onClick={() => setTopic(t)}>{t}</button>)}</div></section>
    <section><h3>상담 방법</h3><div className="seg">{['영업점 방문', '전화 상담'].map(h => <button type="button" key={h} aria-pressed={how === h} onClick={() => setHow(h)}>{h}</button>)}</div>
      {how === '영업점 방문' ? <div className="pick branch"><div><b>{branch}</b><small>평일 09:00~16:00 · 주소지와 가까운 곳</small></div><button type="button" className="btn gray sm">변경</button></div>
        : <p className="cap">예약한 시간에 iM뱅크 고객센터에서 전화를 드려요.</p>}</section>
    <section><h3>날짜</h3><div className="days">{days.map((d, i) => <button type="button" key={i} aria-pressed={day === i} onClick={() => setDay(i)}><small>{'일월화수목금토'[d.getDay()]}</small><b>{d.getDate()}</b></button>)}</div></section>
    <section><h3>시간</h3><div className="slots">{slots.map(s => <button type="button" key={s} disabled={full.includes(s)} aria-pressed={slot === s} onClick={() => setSlot(s)}>{s}{full.includes(s) && <small>마감</small>}</button>)}</div></section>
    <div className="bottom"><button type="button" className="btn primary" onClick={() => setSent(true)}>{dayLabel(days[day])} {slot} 예약하기</button></div>
  </div>;
}

/* ── 알림서비스 (메뉴 금융서비스 > 알림서비스, AI 답의 '알림 등록' 다음) ── */
export function NoticeScreen({ params }) {
  const [on, setOn] = useState({ inout: true, low: true, standing: true, card: true, maturity: true, rate: false, ad: false });
  const set = k => v => setOn(o => ({ ...o, [k]: v }));
  const mine = params.kind ? [{ balance_below: `잔액이 ${won(params.threshold_won)} 아래로 내려가면`, date: `${params.on ? formatDay(params.on) : ''} 알림`, spend_over: `생활비가 ${won(params.threshold_won)}을 넘으면`, window_open: '모집이 시작되면' }[params.kind]] : ['잔액이 50만 원 아래로 내려가면'];
  const Row = ({ k, t, s }) => <li><div><b>{t}</b>{s && <small>{s}</small>}</div><Toggle on={on[k]} onChange={set(k)} label={t} /></li>;
  return <div className="scr-pad">
    <section className="box"><small className="lab">받는 방법</small><p className="acc-line"><b>앱 푸시 알림</b><span>무료</span></p><p className="cap">문자(SMS) 알림은 영업점이나 고객센터에서 따로 신청해요.</p></section>
    <section><h3>내가 만든 알림</h3><ul className="list">{mine.map(m => <li key={m}><div><b>{m}</b><small>{main.product_name} · iM Mine에서 등록</small></div><Toggle on label={m} onChange={() => {}} /></li>)}</ul></section>
    <section><h3>입출금·이체</h3><ul className="list"><Row k="inout" t="입출금 알림" s={`${main.product_name} ${main.masked_number}`} /><Row k="low" t="잔액 부족 알림" s="자동이체 전날 잔액이 모자라면" /><Row k="standing" t="자동이체 출금 전 알림" s="출금 하루 전" /></ul></section>
    <section><h3>카드·예적금·대출</h3><ul className="list"><Row k="card" t="카드 결제 예정 알림" s="결제일 3일 전" /><Row k="maturity" t="만기 안내" s="예적금 만기 30일 전" /><Row k="rate" t="대출 금리 변동 안내" s="변동금리 대출 금리가 바뀌면" /></ul></section>
    <section><h3>혜택</h3><ul className="list"><Row k="ad" t="이벤트·혜택 알림 (선택)" s="마케팅 정보 수신 동의" /></ul></section>
  </div>;
}

/* ── 이벤트 (혜택 탭) ── */
const EVENTS = [
  { t: '첫 적금 가입하면 우대금리 쿠폰', s: '혜택 탭에서 받은 쿠폰을 적금 가입 때 쓰세요', to: '2026-12-31', tag: '예적금' },
  { t: '급여이체 바꾸면 이체수수료 면제', s: '월 50만 원 이상 급여가 들어오면 다른 은행 이체 수수료 0원', to: '2027-01-31', tag: '입출금' },
  { t: '연말 대구·경북 지역화폐 충전 캐시백', s: '앱에서 충전하면 결제액의 5% (월 최대 1만 원)', to: '2026-12-28', tag: '지역' },
  { t: '마이데이터 연결하고 커피 쿠폰', s: '다른 금융사 계좌를 연결하면 추첨으로 드려요', to: '2027-01-15', tag: '마이데이터' },
];
export function BenefitScreen() {
  const [tab, setTab] = useState(0);
  const left = to => Math.round((new Date(to) - new Date(TODAY)) / 86400000);
  return <div className="scr-pad">
    <div className="asset-tabs ev-tabs" role="tablist">{['진행 중인 이벤트', '당첨 확인'].map((t, i) => <button key={t} type="button" role="tab" aria-selected={tab === i} onClick={() => setTab(i)}>{t}</button>)}</div>
    {tab === 0 ? <ul className="events">{EVENTS.map(e => <li key={e.t}><span className="ev-tag">{e.tag}</span><b>{e.t}</b><small>{e.s}</small><span className="ev-date">~{formatDay(e.to)} · <em>D-{left(e.to)}</em></span></li>)}</ul>
      : <p className="empty">아직 당첨된 이벤트가 없어요.</p>}
    <p className="cap">시연용 가상 이벤트예요.</p>
  </div>;
}

/* ── 인증·보안 (전체 메뉴 맨 위 '인증서'·'보안') ── */
export function SecurityScreen() {
  const [bio, setBio] = useState(true), [abroad, setAbroad] = useState(true), [device, setDevice] = useState(true);
  return <div className="scr-pad">
    <section><h3>인증서</h3><ul className="list">
      <li><div><b>iM뱅크 인증서</b><small>유효기간 2028.03.14까지</small></div><span className="tag">사용 중</span></li>
      <li><div><b>금융인증서</b><small>클라우드 보관 · 유효기간 2027.06.02까지</small></div><span>관리</span></li>
      <li><div><b>공동인증서</b><small>이 기기에 없음</small></div><span>가져오기</span></li></ul></section>
    <section><h3>로그인·인증 방법</h3><ul className="list">
      <li><div><b>Face ID</b><small>로그인과 이체 인증에 사용</small></div><Toggle on={bio} onChange={setBio} label="Face ID" /></li>
      <li><div><b>간편비밀번호 변경</b><small>숫자 6자리</small></div><span>변경</span></li>
      <li><div><b>디지털 OTP</b><small>큰 금액 이체 인증에 사용</small></div><span className="tag">등록됨</span></li></ul></section>
    <section><h3>보안</h3><ul className="list">
      <li><div><b>해외 IP 차단</b><small>해외에서 내 계좌 로그인·이체를 막아요</small></div><Toggle on={abroad} onChange={setAbroad} label="해외 IP 차단" /></li>
      <li><div><b>단말기 지정</b><small>이 휴대폰에서만 이체할 수 있어요</small></div><Toggle on={device} onChange={setDevice} label="단말기 지정" /></li>
      <li><div><b>최근 로그인 기록</b><small>{formatDay(TODAY)} 이 기기 · iPhone</small></div><span>보기</span></li></ul></section>
  </div>;
}

/* ── 전체 메뉴 맨 위 인증서·보안·고객센터·설정 (실제 앱 캡처 2026-12-22: 큰 제목 + 줄 목록, 펼치는 줄은 +, 넘어가는 줄은 >) ── */
const Plus = () => <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 3v16M3 11h16" stroke="#555" strokeWidth="1.4" fill="none" /></svg>;
const Next = () => <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M8 4l7 7-7 7" stroke="#555" strokeWidth="1.4" fill="none" /></svg>;
export const CENTERS = {
  cert_center: { title: '인증센터', rows: [['퀵인증', '>'], ['금융인증(얼굴인증)', '>'], ['공동인증', '>'], ['인증센터 이용안내 (FAQ)', '>']] },
  security_center: { title: '보안센터', rows: [['OTP 정보관리', '+'], ['디지털 OTP', '+'], ['보안서비스', '+'], ['전자금융사기예방서비스', '+'], ['안심차단 서비스 조회/신청', '+']] },
  customer_center: { title: '고객센터', tiles: true, rows: [['사고신고/해제', '+', 'report'], ['접속비밀번호 관리', '+'], ['변경신고', '+'], ['고객상담(질문) 및 전화연결', '>', 'support'], ['고객의견', '+'], ['금융소비자보호', '+'], ['금융상품공시', '>'], ['자주하는 질문(FAQ)', '>'], ['개인정보처리방침', '>'], ['신용정보활용체제의 공시', '>']] },
  app_settings: { title: '환경설정', rows: [['앱버전안내', '>'], ['자주쓰는 메뉴 설정', '>'], ['글자크기설정', '>'], ['Language(언어)', '>'], ['흔들기 설정', '>'], ['오픈소스 라이선스', '>']] },
};
const NEXT_TITLE = { report: '분실·사고 신고', support: '상담예약신청' };
export function CenterScreen({ id, onOpen }) {
  const c = CENTERS[id];
  return <div className="center">
    <h1>{c.title}</h1>
    {c.tiles && <div className="center-tiles">
      <span><svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" fill="none" stroke="#333" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="13" width="8" height="18" rx="2" /><path d="M12 13l12-7v32l-12-7M31 12l4-3M31 22h6M31 32l4 3" /></svg>새소식</span>
      <span><svg width="48" height="44" viewBox="0 0 48 44" aria-hidden="true" fill="none" stroke="#333" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 40V6h24v34M3 40h40" /><path d="M13 12h2M19 12h2M25 12h2M13 18h2M19 18h2M25 18h2M13 24h2M19 24h2" /><path d="M37 38s-7-7-7-12a7 7 0 0 1 14 0c0 5-7 12-7 12z" fill="#fff" /><circle cx="37" cy="26" r="2.5" /></svg>영업점찾기</span>
    </div>}
    <ul className="center-list">{c.rows.map(([t, k, to]) => <li key={t}>{to
      ? <button type="button" onClick={() => onOpen({ id: to, params: {}, title: NEXT_TITLE[to] })}>{t}{k === '+' ? <Plus /> : <Next />}</button>
      : <div>{t}{k === '+' ? <Plus /> : <Next />}</div>}</li>)}</ul>
  </div>;
}
