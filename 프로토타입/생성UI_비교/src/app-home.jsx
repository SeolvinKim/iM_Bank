// 발표용 iM뱅크 앱(박종호). 첫 화면은 입력창 하나다. 왼쪽 위 잔액을 누르면 최근 거래가, ☰를 누르면 기존 메뉴가 열린다.
// 잔액·이체처럼 앱에 이미 있는 기능은 그 화면을 바로 열고(app-nav.js), 그 밖의 질문은 분류기 → 은행 계산 → 생성 화면으로 답한다(home-chat.jsx와 같은 흐름: 대화 맥락·식별번호 마스킹·핵심 요약 포함).
// 색·버튼은 설계/디자인시스템.html(실제 iM뱅크 앱 측정값)을 따른다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PERSONAS, REF } from '../../bank/load.ts';
import { BankSummary, calculationFor, formatDay, formatWon, ImPane, Sheet, TODAY } from './im.jsx';
import { homeBank, lookupHome, urgentRoute } from './home-route.js';
import { calculate, routeQuestion } from './home-chat.jsx';
import { ANSWERS, live } from './live.js';
import { FAVORITES, MENU, SCREEN_TITLES, quickRoute } from './app-nav.js';
import { BenefitScreen, CenterScreen, CENTERS, InstallmentScreen, LoanScreen, NoticeScreen, SecurityScreen, SupportScreen } from './app-screens.jsx';
import { CertIcon, GearIcon, HeadsetIcon, SECTION_ICON, ShieldIcon } from './menu-icons.jsx';
import { maskSensitive, privacyNotice } from './privacy.js';
import './app-home.css';
import emblem from './assets/im-emblem.png';

const PERSONA = 'park', MODEL = 'haiku_api';
const { data } = PERSONAS[PERSONA], bank = homeBank[PERSONA];
const main = data.accounts.find(a => a.kind === 'demand' && a.status === 'active');
const totalAssets = data.accounts.filter(a => a.status === 'active' && a.kind !== 'loan').reduce((s, a) => s + a.balance, 0); // 홈 맨 위 총자산(대출 제외)
const unavailable = '지금은 답을 준비하지 못했어요. 다시 질문하시거나 상담을 이용해 주세요.';
const EXAMPLES = ['월급날까지 버틸 수 있어?', '최근 3개월 배달비 달별로 보여줘', '금리 1%p 오르면 내 예금이랑 대출 이자 어떻게 돼?', '어머니께 30만원 보내줘', '나 우대금리 다 받고 있어?', '이번 달 카드값 얼마야?'];

const won = v => (v ?? 0).toLocaleString('ko-KR') + '원'; // 앱 화면은 실제 앱처럼 원 단위까지 다 쓴다(답 화면의 '263만 원'과 다르다)
const signed = t => (t.direction === 'in' ? '+' : '-') + Math.abs(t.amount).toLocaleString('ko-KR') + '원';
const txName = t => t.merchant?.name || t.counterparty || t.memo;
const time = s => s.slice(11, 16);
const byNewest = (a, b) => b.at.localeCompare(a.at);
const accountName = a => a.product_name ?? a.name;
const toWhom = name => (/^(어머니|아버지)/.test(name) ? name + '께' : name + '님께');
const actionLabel = a => a.name === 'open_screen'
  ? `${SCREEN_TITLES[a.args.screen_id] ?? REF.screens.find(s => s.screen_id === a.args.screen_id)?.title} 열기`
  : ({ get_prequal: '가심사 조회', register_alert: '알림 설정 미리 보기', preview_auto_transfer: '자동이체 미리 보기',
    preview_open_installment: '적금 가입 화면으로 이동', preview_terminate: '적금 해지 미리 보기', preview_prepay: '대출 중도상환 미리 보기' })[a.name] ?? '열기';

/* ── 음성 입력(STT): 브라우저 음성 인식. 말한 내용을 입력창에 채우고, 보내기는 고객이 누른다 ──
   아이폰 사파리는 말이 끝나도 인식을 스스로 끝내지 않거나(onend가 안 옴), 앞 인식이 마이크를 쥔 채 남아
   두 번째부터 시작이 안 되는 일이 있다. 그래서 ① 시작 전에 앞 인식을 끊고 ② 끝난 인식의 이벤트는 무시하고
   ③ 마지막 말 뒤 1.5초 조용하면 앱이 끝내고 ④ 멈춤·보내기 때는 기다리지 않고 바로 끊는다 */
function useSpeech(onText) {
  const Recognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const rec = useRef(null), quiet = useRef(0), [listening, setListening] = useState(false), [error, setError] = useState('');
  const textRef = useRef(onText);
  textRef.current = onText;
  // 지금 인식을 끊는다. 핸들러를 먼저 떼서 늦게 오는 결과가 보낸 뒤 입력창을 다시 채우지 않게 한다
  function cut() {
    clearTimeout(quiet.current);
    const r = rec.current; rec.current = null;
    if (r) { r.onresult = r.onerror = r.onend = null; try { r.abort(); } catch { /* 이미 끝났다 */ } }
    setListening(false);
  }
  useEffect(() => cut, []);
  function toggle() {
    if (!Recognition) return;
    if (rec.current) { cut(); return; }
    const r = new Recognition();
    r.lang = 'ko-KR'; r.interimResults = true; r.continuous = false;
    r.onresult = e => {
      if (rec.current !== r) return;
      textRef.current([...e.results].map(x => x[0].transcript).join(''));
      clearTimeout(quiet.current);
      quiet.current = setTimeout(() => rec.current === r && cut(), [...e.results].every(x => x.isFinal) ? 300 : 1500);
    };
    r.onerror = e => {
      if (rec.current !== r || e.error === 'aborted') return;
      setError(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? '마이크 권한을 허용해 주세요.' : e.error === 'no-speech' ? '말씀을 듣지 못했어요. 다시 눌러 말해 주세요.' : '음성 인식이 잠시 안 돼요. 다시 눌러 주세요.');
      cut();
    };
    r.onend = () => { if (rec.current === r) cut(); };
    rec.current = r; setError(''); setListening(true);
    try { r.start(); } catch { cut(); setError('음성 인식이 잠시 안 돼요. 다시 눌러 주세요.'); }
  }
  return { supported: !!Recognition, listening, error, toggle, stop: cut };
}

/* ── 아이콘: 실제 앱처럼 선 아이콘 ── */
const Icon = ({ d, size = 24 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const MenuIcon = () => <Icon d={<path d="M4 6h16M4 12h16M4 18h16" />} />;
const BackIcon = () => <Icon d={<path d="M15 5l-7 7 7 7" />} />;
const CloseIcon = () => <Icon d={<path d="M6 6l12 12M18 6L6 18" />} />;
const MicIcon = ({ size }) => <Icon size={size} d={<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></>} />;
const SendIcon = () => <Icon d={<path d="M12 19V5M6 11l6-6 6 6" />} />;
const ResetIcon = () => <Icon size={16} d={<><path d="M4 12a8 8 0 1 0 2.3-5.6" /><path d="M4 4v4h4" /></>} />;
const Signal = () => <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">{[0, 1, 2, 3].map(i => <rect key={i} x={i * 5} y={9 - i * 3} width="3" height={3 + i * 3} rx="1" fill="currentColor" />)}</svg>;
// 상태 표시줄 시계: 보는 사람 기기의 지금 시각(아이폰처럼 12시간, 오전·오후 없이). 브라우저에서 돌아서 배포한 뒤에도 그대로다.
// 발표 자료 캡처(app.html?open=…)는 화면마다 시각이 달라지지 않게 9:41로 고정한다
function Clock() {
  const fixed = document.documentElement.classList.contains('shot');
  const label = () => { const d = new Date(); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const [now, setNow] = useState(fixed ? '9:41' : label);
  useEffect(() => { if (fixed) return; const id = setInterval(() => setNow(label()), 10_000); return () => clearInterval(id); }, [fixed]);
  return <span>{now}</span>;
}
const Battery = () => <svg width="27" height="13" viewBox="0 0 27 13" aria-hidden="true"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4" /><rect x="2" y="2" width="20" height="9" rx="2" fill="currentColor" /><rect x="25" y="4.5" width="1.6" height="4" rx=".8" fill="currentColor" opacity=".4" /></svg>;
const ChevronRight = () => <Icon size={18} d={<path d="M9 6l6 6-6 6" />} />;
const SearchIcon = () => <Icon d={<><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>} />;
const StarIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#3EC7AE" d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z" /></svg>;
const Chevron = ({ open }) => <Icon size={18} d={<path d={open ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />} />;

/* ── 거래 한 줄 ── */
function TxRow({ t, showBalance }) {
  return <li className="tx">
    <div><b>{txName(t)}</b><small>{formatDay(t.at)} {time(t.at)}</small></div>
    <div className={t.direction === 'in' ? 'in' : ''}><b>{signed(t)}</b>{showBalance && t.balance_after != null && <small>잔액 {won(t.balance_after)}</small>}</div>
  </li>;
}

/* ── 기존 앱 화면(이동 화면). 실제 앱 캡처를 받기 전까지 합성 데이터로 그린다 ── */
function TransferScreen({ params, onDone }) {
  const [payeeId, setPayeeId] = useState(params.payee_id), [amount, setAmount] = useState(params.amount ? String(params.amount) : ''), [confirm, setConfirm] = useState(false), [sent, setSent] = useState(false);
  const payee = data.payees?.find(p => p.payee_id === payeeId), n = Number(amount) || 0, limit = main.transfer_limit;
  const over = n > main.balance ? '출금 가능 금액보다 커요.' : limit && n > limit.once ? `1회 이체한도 ${won(limit.once)}를 넘어요.` : '';
  if (sent) return <div className="scr-pad done"><p className="big">{toWhom(payee.name)}<br /><b>{won(n)}</b>을 보냈어요</p><p className="cap">시연 화면이라 실제로 돈이 나가지 않았어요.</p><button className="btn primary" type="button" onClick={onDone}>확인</button></div>;
  return <div className="scr-pad">
    <section className="box"><small className="lab">출금 계좌</small><p className="acc-line"><b>{accountName(main)}</b><span>{main.masked_number}</span></p><p className="cap">출금 가능 {won(main.balance)}</p></section>
    <section>
      <h3>받는 분</h3>
      {payee ? <div className="pick"><span className="avatar">{payee.name[0]}</span><div><b>{payee.name}</b><small>{payee.bank_name} {payee.masked_number}</small></div><button type="button" className="btn gray sm" onClick={() => setPayeeId(undefined)}>변경</button></div>
        : <ul className="payees">{data.payees?.toSorted((a, b) => b.favorite - a.favorite).map(p => <li key={p.payee_id}><button type="button" onClick={() => setPayeeId(p.payee_id)}>
          <span className="avatar">{p.name[0]}</span><div><b>{p.name}{p.favorite && <em> 자주</em>}</b><small>{p.bank_name} {p.masked_number}</small></div>
          {p.last_amount && <small className="last">최근 {won(p.last_amount)}</small>}</button></li>)}</ul>}
    </section>
    <section>
      <h3>보낼 금액</h3>
      <label className="amount"><input inputMode="numeric" value={amount ? Number(amount).toLocaleString('ko-KR') : ''} onChange={e => setAmount(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="얼마를 보낼까요?" aria-label="보낼 금액" /><span>원</span></label>
      <div className="quick">{[10000, 50000, 100000, 1000000].map(v => <button type="button" key={v} className="chip" onClick={() => setAmount(String(n + v))}>+{v >= 10000 ? v / 10000 + '만' : v}</button>)}</div>
      {over ? <p className="warn">{over}</p> : limit && <p className="cap">1회 한도 {won(limit.once)} · 1일 한도 {won(limit.daily)} (오늘 {won(limit.used_today)} 사용)</p>}
    </section>
    <div className="bottom"><button type="button" className="btn primary" disabled={!payee || !n || !!over} onClick={() => setConfirm(true)}>다음</button></div>
    {confirm && <div className="dim" onClick={e => e.target === e.currentTarget && setConfirm(false)}><div className="sheet" role="dialog" aria-modal="true" aria-label="이체 확인">
      <p className="t">{toWhom(payee.name)} {won(n)}을 보낼까요?</p>
      <dl><div><dt>받는 분</dt><dd>{payee.name}</dd></div><div><dt>받는 계좌</dt><dd>{payee.bank_name} {payee.masked_number}</dd></div><div><dt>출금 계좌</dt><dd>{accountName(main)}</dd></div><div><dt>수수료</dt><dd>0원</dd></div></dl>
      <div className="act"><button type="button" className="btn gray" onClick={() => setConfirm(false)}>취소</button><button type="button" className="btn primary" onClick={() => { setConfirm(false); setSent(true); }}>보내기</button></div>
    </div></div>}
  </div>;
}

/* ── 전체계좌조회(실제 앱 모양: 총자산 합계 + 분류 탭 + 분류별 카드) ── */
const ASSET_TABS = ['총자산', '계좌', '대출', '투자', '카드', '보험', '페이'];
const stamp = TODAY.replaceAll('-', '.');
function AccountsScreen({ onOpen }) {
  const [tab, setTab] = useState('총자산');
  const own = data.accounts.filter(a => a.status === 'active'), deposits = own.filter(a => a.kind !== 'loan'), loans = own.filter(a => a.kind === 'loan');
  const sum = list => list.reduce((s, a) => s + a.balance, 0);
  const loanKind = a => data.details?.loan?.find(l => l.account_id === a.account_id)?.loan_type;
  const bill = bank.call('get_overview').result.card_bill;
  const Group = ({ name, list, rows, foot }) => <section className="asset">
    <header><h3>{name}<span className="count">{list.length}</span></h3><b>{won(sum(list))}</b></header>
    <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{won(v)}</dd></div>)}</dl>
    {foot && <button type="button" className="asset-foot" onClick={foot.go}>{foot.label}<ChevronRight /></button>}
  </section>;
  const Acc = ({ a }) => <li className="asset acc"><button type="button" className="row-link" onClick={() => onOpen({ id: 'account_detail', params: { account_id: a.account_id } })}>
    <small>{accountName(a)}</small><span className="num">{a.masked_number}</span><b>{won(a.balance)}</b></button>
    {a.kind === 'demand' && <div className="two"><button type="button" className="btn gray sm" onClick={() => onOpen({ id: 'account_detail', params: { account_id: a.account_id } })}>조회</button><button type="button" className="btn gray sm" onClick={() => onOpen({ id: 'transfer', params: {} })}>이체</button></div>}</li>;
  let body;
  if (tab === '총자산') body = <>
    <Group name="계좌" list={deposits} rows={[['입출금', sum(deposits.filter(a => a.kind === 'demand'))], ['예적금', sum(deposits.filter(a => a.kind === 'deposit' || a.kind === 'installment'))], ...(deposits.some(a => a.kind === 'pension') ? [['연금', sum(deposits.filter(a => a.kind === 'pension'))]] : [])]} foot={{ label: '계좌별로 보기', go: () => setTab('계좌') }} />
    <Group name="대출" list={loans} rows={[['신용', sum(loans.filter(a => ['credit', 'overdraft'].includes(loanKind(a))))], ['담보', sum(loans.filter(a => !['credit', 'overdraft'].includes(loanKind(a))))]]} foot={{ label: '대출별로 보기', go: () => setTab('대출') }} />
    <button type="button" className="asset asset-more" onClick={() => onOpen({ id: 'mydata', params: {} })}>다른 금융사 자산 모아보기<ChevronRight /></button>
  </>;
  else if (tab === '계좌') body = <ul className="asset-list">{deposits.map(a => <Acc key={a.account_id} a={a} />)}</ul>;
  else if (tab === '대출') body = <ul className="asset-list">{loans.map(a => <Acc key={a.account_id} a={a} />)}</ul>;
  else if (tab === '카드') body = <ul className="asset-list">{data.cards.map(c => <li key={c.card_id} className="asset acc"><button type="button" className="row-link" onClick={() => onOpen({ id: 'card_bill', params: {} })}>
    <small>{c.card_name}</small><span className="num">{c.masked_number}</span><b>{bill?.card_id === c.card_id ? won(bill.amount_won) : '청구 예정 없음'}</b></button></li>)}</ul>;
  else body = <p className="empty">연결된 {tab} 자산이 없어요.</p>;
  return <div className="assets">
    <p className="stamp">{stamp} 기준</p>
    <div className="asset-tabs" role="tablist" aria-label="자산 분류">{ASSET_TABS.map((t, i) => <button type="button" role="tab" key={t} aria-selected={tab === t} className={i === 0 ? 'first' : undefined} onClick={() => setTab(t)}>{t}</button>)}</div>
    <div className="asset-body">
      {tab === '총자산' && <div className="asset-total"><small>총자산 합계</small><p>{won(sum(deposits))}</p></div>}
      {body}
    </div>
  </div>;
}

function AppScreen({ screen, onClose, onOpen }) {
  const { id, params = {} } = screen;
  const title = screen.title ?? SCREEN_TITLES[id] ?? REF.screens.find(s => s.screen_id === id)?.title ?? '화면';
  const overview = bank.call('get_overview').result;
  let body;
  if (id === 'transfer') body = <TransferScreen params={params} onDone={onClose} />;
  else if (id === 'accounts') body = <AccountsScreen onOpen={onOpen} />;
  else if (id === 'tx_history' || id === 'account_detail') {
    const acc = data.accounts.find(a => a.account_id === (params.account_id ?? main.account_id)) ?? main, kw = params.keyword?.toLowerCase();
    const rows = data.transactions.filter(t => t.account_id === acc.account_id
      && (!params.from || t.at.slice(0, 10) >= params.from) && (!params.to || t.at.slice(0, 10) <= params.to)
      && (!kw || [t.memo, t.merchant?.name, t.counterparty].some(v => v?.toLowerCase().includes(kw)))).toSorted(byNewest).slice(0, 60);
    body = <div className="scr-pad">
      <section className="box"><small className="lab">{accountName(acc)} {acc.masked_number}</small><p className="total">{acc.kind === 'loan' ? '대출 잔액 ' : ''}{won(acc.balance)}</p>
        {acc.kind === 'demand' && <div className="two"><button type="button" className="btn gray" onClick={() => onOpen({ id: 'transfer', params: {} })}>이체</button><button type="button" className="btn gray" onClick={() => onOpen({ id: 'standing_orders', params: {} })}>자동이체</button></div>}</section>
      {(kw || params.from) && <p className="cap filter">{[params.keyword && `검색어 '${params.keyword}'`, params.from && `${formatDay(params.from)}부터`, params.to && `${formatDay(params.to)}까지`].filter(Boolean).join(' · ')}</p>}
      {rows.length ? <ul className="txs">{rows.map(t => <TxRow key={t.tx_id} t={t} showBalance />)}</ul> : <p className="empty">조회된 거래가 없어요.</p>}
    </div>;
  } else if (id === 'standing_orders') {
    body = <div className="scr-pad"><section className="box"><small className="lab">매달 나가는 자동이체</small><p className="total">{won(overview.standing_total_won)}</p></section>
      <ul className="list">{data.standing_orders.filter(o => o.status === 'active').toSorted((a, b) => a.day - b.day).map(o => <li key={o.order_id}><div><b>{o.payee}</b><small>매달 {o.day}일 · 다음 {formatDay(o.next_on)}</small></div><b>{won(o.amount)}</b></li>)}</ul></div>;
  } else if (id === 'card_bill') {
    const bill = overview.card_bill, card = data.cards.find(c => c.card_id === bill?.card_id) ?? data.cards[0];
    const rows = data.transactions.filter(t => t.card_id === card.card_id).toSorted(byNewest).slice(0, 20);
    body = <div className="scr-pad"><section className="box"><small className="lab">{card.card_name} {card.masked_number}</small><p className="total">{bill ? won(bill.amount_won) : '청구 없음'}</p>{bill && <p className="cap">{formatDay(bill.due_on)} 결제 예정</p>}</section>
      <h3>최근 이용</h3><ul className="txs">{rows.map(t => <TxRow key={t.tx_id} t={t} />)}</ul></div>;
  } else if (id === 'transfer_limit') {
    const l = main.transfer_limit;
    body = <div className="scr-pad"><ul className="list"><li><span>1회 이체한도</span><b>{won(l.once)}</b></li><li><span>1일 이체한도</span><b>{won(l.daily)}</b></li><li><span>오늘 사용</span><b>{won(l.used_today)}</b></li><li><span>오늘 남은 한도</span><b>{won(l.daily - l.used_today)}</b></li></ul></div>;
  } else if (id === 'mydata') {
    const groups = Object.groupBy(data.mydata.accounts, a => a.org_name);
    body = <div className="scr-pad"><p className="cap">마이데이터로 모아 온 다른 금융사 계좌예요. ({formatDay(data.mydata.consent[0].granted_at.slice(0, 10))} 동의)</p>
      {Object.entries(groups).map(([org, list]) => <section key={org}><h3>{org}</h3><ul className="list">{list.map(a => <li key={a.account_id}><div><b>{a.product_name}</b><small>{a.masked_number}</small></div><b>{a.kind === 'loan' ? '-' : ''}{won(a.balance)}</b></li>)}</ul></section>)}</div>;
  } else if (id === 'report') {
    body = <div className="scr-pad"><p>카드 분실이나 본인이 하지 않은 거래는 바로 신고해 주세요. 신고하면 카드와 계좌 출금이 즉시 멈춰요.</p><div className="bottom"><button type="button" className="btn primary">분실·사고 신고하기</button></div><p className="cap">시연 화면이에요. 실제 신고는 iM뱅크 고객센터 1566-5050.</p></div>;
  } else if (id === 'installment_apply') body = <InstallmentScreen params={params} onDone={onClose} />;
  else if (id === 'loan_apply') body = <LoanScreen params={params} bank={bank} onDone={onClose} />;
  else if (id === 'support') body = <SupportScreen params={params} onDone={onClose} />;
  else if (id === 'notice_settings') body = <NoticeScreen params={params} />;
  else if (id === 'benefit') body = <BenefitScreen />;
  else if (id === 'security') body = <SecurityScreen />;
  else if (CENTERS[id]) body = <CenterScreen id={id} onOpen={onOpen} />;
  else {
    const facts = Object.entries(params).filter(([, v]) => v != null && v !== '');
    body = <div className="scr-pad"><p className="empty">실제 앱의 '{title}' 화면이 들어갈 자리예요.</p>
      {facts.length > 0 && <ul className="list">{facts.map(([k, v]) => <li key={k}><span>{{ monthly_won: '매달 넣을 금액', term_months: '기간', product_id: '상품', account_id: '계좌' }[k] ?? k}</span><b>{k === 'monthly_won' ? won(v) : k === 'term_months' ? v + '개월' : v}</b></li>)}</ul>}</div>;
  }
  return <div className="screen" role="dialog" aria-modal="true" aria-label={title}>
    <header className="bar"><button type="button" className="icon" aria-label="뒤로" onClick={onClose}><BackIcon /></button><h2>{CENTERS[id] ? '' : title}</h2>{id === 'accounts' ? <button type="button" className="bar-link" onClick={() => onOpen({ id: 'settings', params: {}, title: '전체계좌조회 설정' })}>설정</button> : <span className="icon" />}</header>
    <div className="scr-body">{body}</div>
  </div>;
}

/* ── 전체 메뉴(실제 앱 '전체' 화면 모양). 왼쪽 위 ☰로 연다 ── */
const go = (item, onOpen) => onOpen(item.screen ? { id: item.screen, params: {} } : { id: 'menu', params: {}, title: item.label });
function Drawer({ onClose, onOpen }) {
  const ref = useRef(null), body = useRef(null), tabs = useRef(null);
  const [q, setQ] = useState(''), [active, setActive] = useState(MENU[0].group), [open, setOpen] = useState({ 계좌조회: true });
  useEffect(() => { ref.current?.focus(); const k = e => e.key === 'Escape' && onClose(); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  const pick = item => { onClose(); go(item, onOpen); };
  const word = q.trim().replace(/\s/g, '');
  const hits = word && MENU.flatMap(g => g.items.flatMap(i => i.sub ? i.sub : [i]).map(i => ({ ...i, group: g.group }))).filter(i => i.label.replace(/\s/g, '').includes(word));
  // 본문을 내리면 지금 보이는 분류의 알약이 바뀐다(실제 앱과 같다)
  function onScroll() {
    const top = body.current.getBoundingClientRect().top + (tabs.current?.offsetHeight ?? 64) + 2;
    const cur = [...body.current.querySelectorAll('[data-group]')].findLast(el => el.getBoundingClientRect().top <= top);
    if (cur && cur.dataset.group !== active) { setActive(cur.dataset.group); showTab(cur.dataset.group); }
  }
  const showTab = g => { const t = tabs.current, b = t?.querySelector(`[data-tab="${g}"]`); if (t && b) t.scrollTo({ left: b.offsetLeft - 20 }); };
  const jump = g => {
    const b = body.current, el = b.querySelector(`[data-group="${g}"]`);
    b.scrollTo({ top: el.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop - tabs.current.offsetHeight + 1 });
    setActive(g); showTab(g);
  };
  return <nav ref={ref} className="menu" aria-label="전체 메뉴" tabIndex={-1}>
    <div className="menu-top">
      <button type="button" className="who" onClick={() => pick({ label: '내정보관리' })}>{data.customer.name}님 <ChevronRight /></button>
      <button type="button" className="logout" onClick={onClose}>로그아웃</button>
      <button type="button" className="icon" aria-label="메뉴 닫기" onClick={onClose}><CloseIcon /></button>
    </div>
    <div ref={body} className="menu-body" onScroll={onScroll}>
      <ul className="menu-quick">{[['인증서', CertIcon, 'cert_center'], ['보안', ShieldIcon, 'security_center'], ['고객센터', HeadsetIcon, 'customer_center'], ['설정', GearIcon, 'app_settings']].map(([l, I, s]) => <li key={l}><button type="button" onClick={() => onClose() || onOpen({ id: s, params: {}, title: CENTERS[s].title })}><I />{l}</button></li>)}</ul>
      <label className="menu-search"><SearchIcon /><input value={q} onChange={e => setQ(e.target.value)} placeholder="메뉴를 검색해보세요" aria-label="메뉴 검색" /></label>
      {hits ? <ul className="menu-hits">{hits.length ? hits.map(i => <li key={i.group + i.label}><button type="button" onClick={() => pick(i)}>{i.label}<small>{i.group}</small></button></li>) : <li className="none">찾는 메뉴가 없어요.</li>}</ul> : <>
        <div className="menu-fav"><h3>즐겨찾기 <StarIcon /></h3><button type="button" className="fav-set" onClick={() => pick({ label: '메뉴설정' })}>메뉴설정</button>
          <div className="fav-chips">{FAVORITES.map(i => <button type="button" key={i.label} onClick={() => pick(i)}>{i.label}</button>)}</div></div>
        <div ref={tabs} className="menu-tabs" role="tablist" aria-label="메뉴 분류">{MENU.map(g => <button type="button" role="tab" key={g.group} data-tab={g.group} aria-selected={active === g.group} onClick={() => jump(g.group)}>{g.group}</button>)}</div>
        {MENU.map(g => <section key={g.group} data-group={g.group} className="menu-sec"><h2>{g.group}{SECTION_ICON[g.group] && (I => <I size={24} />)(SECTION_ICON[g.group])}</h2><ul>{g.items.map(i => <li key={i.label}>
          {i.sub ? <><button type="button" className="menu-row" aria-expanded={!!open[i.label]} onClick={() => setOpen(o => ({ ...o, [i.label]: !o[i.label] }))}>{i.label}<Chevron open={open[i.label]} /></button>
            {open[i.label] && <ul className="menu-sub">{i.sub.map(c => <li key={c.label}><button type="button" onClick={() => pick(c)}>{c.label}</button></li>)}</ul>}</>
            : <button type="button" className="menu-row" onClick={() => pick(i)}>{i.label}</button>}</li>)}</ul></section>)}
      </>}
    </div>
  </nav>;
}

/* ── 답 하나 ── */
// 핵심 요약(main 12-15): 은행 계산이 끝나면 화면 생성을 기다리는 동안에도, 슬라이더를 움직인 뒤에도 같은 은행 값으로 맨 위에 보인다
function Summary({ ctx }) {
  if (!ctx) return null;
  const calc = calculationFor(PERSONA, { tool: ctx.tool, args: { ...ctx.args, ...ctx.controls }, bankArgs: ctx.bankArgs });
  return calc.ok ? <BankSummary tool={ctx.tool} args={ctx.args} result={calc.result} /> : null;
}

function Answer({ item, onOpen, onQuestion, onSheet, onControls }) {
  const { entry, ctx } = item;
  const onControlsChange = useCallback(controls => onControls(item.id, controls), [item.id, onControls]);
  if (!entry) return <div className="answer"><p className="status" role="status">{item.status}</p><Summary ctx={ctx} /><div className="skel" aria-hidden="true"><i /><i /><i /></div></div>;
  return <div className="answer">
    {entry.kind === 'calc' && <Summary ctx={ctx} />}
    {entry.opened && <p className="msg">{SCREEN_TITLES[entry.opened.id]} 화면을 열었어요.</p>}
    {entry.message && <p className="msg">{entry.message}</p>}
    {entry.text && <ImPane text={entry.text} streaming={false} persona={PERSONA} route={entry.route} onQuestion={onQuestion} onControlsChange={onControlsChange} onNavigate={h => onOpen({ id: h.screen_id, params: h.params })} />}
    <div className="acts">
      {entry.opened && <button type="button" className="btn gray sm" onClick={() => onOpen(entry.opened)}>{SCREEN_TITLES[entry.opened.id]} 다시 열기</button>}
      {entry.kind === 'urgent' && <button type="button" className="btn gray sm" onClick={() => onOpen({ id: 'report', params: {} })}>분실·사고 신고 열기</button>}
      {entry.action && <button type="button" className="btn gray sm" onClick={() => onSheet(entry.action)}>{actionLabel(entry.action)}</button>}
    </div>
  </div>;
}

// 앱을 열 때 시작 화면(실제 앱 첫 화면 캡처를 따름): 초록 계열 배경이 천천히 번지고 가운데 입체 로고가 세로축으로 계속 돈다.
// 아래 "iM뱅크 시작하기"(캡처의 흰 버튼)를 누르면 홈으로 넘어간다. 로고는 캡처에서 잘라 낸 그림이고, 같은 그림을 앞뒤로 겹쳐 두께를 낸다
function Splash({ onDone }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { if (!leaving) return; const t = setTimeout(onDone, 450); return () => clearTimeout(t); }, [leaving, onDone]);
  return <div className={'splash' + (leaving ? ' leaving' : '')}>
    <div className="splash-bg" aria-hidden="true"><i /><i /><i /><i /><i /></div>
    <div className="splash-emblem" aria-hidden="true">
      <div className="spin">{Array.from({ length: 9 }, (_, i) => <img key={i} src={emblem} alt="" style={{ '--z': (i - 4) * 1.6 + 'px', '--shade': i === 8 ? 1 : 0.72 + i * 0.03 }} />)}</div>
    </div>
    <p className="splash-copy">간편하게 시작하는 금융<b>iM뱅크</b></p>
    <button type="button" className="splash-start" onClick={() => setLeaving(true)} autoFocus>iM뱅크 시작하기</button>
  </div>;
}

// 발표 자료 캡처용: app.html?open=loan_apply&step=1 처럼 열면 시작 화면 없이 그 화면을 바로 연다(나머지 값은 화면 params로 넘긴다)
// open=home이면 홈(빈 대화) 그대로, q=질문을 붙이면 열자마자 그 질문을 한다
const startScreen = (() => { const q = Object.fromEntries(new URLSearchParams(location.search)); const { open: id, q: _q, ...rest } = q; if (!id) return null;
  document.documentElement.classList.add('shot');
  return { id, params: Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, /^\d+$/.test(v) ? Number(v) : v])) }; })();

function App() {
  const [splash, setSplash] = useState(!startScreen);
  const field = useRef(null), endRef = useRef(null);
  const [draft, setDraft] = useState(''), [items, setItems] = useState([]), [busy, setBusy] = useState(false), [pending, setPending] = useState('');
  const [drawer, setDrawer] = useState(false), [screens, setScreens] = useState(startScreen && startScreen.id !== 'home' ? [startScreen] : []), [sheet, setSheet] = useState(null), [focus, setFocus] = useState(false);
  const speech = useSpeech(text => setDraft(text));
  const open = s => setScreens(list => [...list, s]);
  const update = (id, patch) => setItems(list => list.map(x => (x.id === id ? { ...x, ...patch } : x)));
  // 대화 맥락(main 12-15): 가장 최근 계산의 { 질문, 도구, 인자, 조절값, 결과 }. 다음 질문이 그 조건을 이어받는다. '처음으로'면 지워진다
  const context = items.findLast(x => x.ctx)?.ctx ?? null;
  const onControls = useCallback((id, controls) => setItems(list => {
    const x = list.find(i => i.id === id);
    if (!x?.ctx || JSON.stringify(x.ctx.controls) === JSON.stringify(controls)) return list;
    return list.map(i => (i.id === id ? { ...i, ctx: { ...i.ctx, controls } } : i));
  }), []);
  const firstQ = useRef(startScreen && new URLSearchParams(location.search).get('q'));
  useEffect(() => { if (firstQ.current) { const q = firstQ.current; firstQ.current = null; ask(q); } }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [items]);

  async function ask(question) {
    question = question.trim();
    if (!question || busy) return;
    speech.stop(); // 보내면 듣기를 끝낸다(아이폰에서 인식이 남아 다음 마이크가 안 되는 것을 막는다)
    // 받자마자 식별번호·비밀번호를 마스킹한다. 이후 화면·대화 기록·분류·AI 모두 마스킹한 글자만 쓴다(privacy.js)
    const masked = maskSensitive(question), privacy = privacyNotice(masked.found);
    const shown = masked.text; question = masked.forModel; // 화면에는 별표, 분류·계산·AI에는 이름표
    const full = pending ? `${pending}\n추가로 알려준 내용: ${question}` : question, id = Date.now();
    setDraft(''); setPending(''); setBusy(true);
    setItems(list => [...list, { id, question: shown, privacy, status: '질문 확인 중' }]);
    try {
      if (urgentRoute(question)) { update(id, { entry: { kind: 'urgent', message: '바로 신고 화면을 열었어요. 출금을 먼저 막아 주세요.' } }); open({ id: 'report', params: {} }); return; }
      const quick = !pending && quickRoute(question, data);
      if (quick) { const s = { id: quick.screen, params: quick.params }; update(id, { entry: { opened: s } }); open(s); return; }
      // 분류: 모델에는 식별번호를 마스킹한 질문과 직전 계산의 도구·고객이 말한 조건만 간다(home-chat.jsx routeQuestion)
      const route = await routeQuestion(question, full, PERSONA, MODEL, live, context);
      let response = route;
      if (route.kind === 'calc') {
        const { ok, result } = calculationFor(PERSONA, route);
        if (ok) update(id, { ctx: { question: full, tool: route.tool, args: route.args, bankArgs: route.bankArgs, controls: {}, result } });
      }
      if (route.kind === 'calc') response = await calculate(route, full, PERSONA, MODEL, live, ANSWERS, s => update(id, { status: s }));
      if (route.kind === 'simple' && route.target) response = lookupHome(route, bank, { won: formatWon, day: formatDay });
      // 이동만 하는 답(메시지 없이 화면 하나)은 그 화면을 바로 연다
      if (route.kind === 'simple' && !response.message && response.action?.name === 'open_screen') {
        const s = { id: response.action.args.screen_id, params: response.action.args };
        update(id, { entry: { opened: s } }); open(s); return;
      }
      if (route.clarify) setPending(full);
      update(id, { entry: { ...response, kind: route.kind } });
      if (route.kind === 'urgent') open({ id: 'report', params: {} });
    } catch {
      update(id, { entry: { message: unavailable } });
    } finally {
      setBusy(false);
    }
  }

  // 처음으로: 대화·열린 화면·확인 창·입력 중인 글을 모두 지운다(발표 중 시연을 다시 시작할 때)
  function reset() {
    speech.stop();
    setItems([]); setScreens([]); setSheet(null); setDraft(''); setPending(''); setDrawer(false); setBusy(false);
  }
  const empty = items.length === 0;
  return <div className="app">
    <div className="status" aria-hidden="true"><Clock /><span><Signal /><Battery /></span></div>
    {splash && <Splash onDone={() => setSplash(false)} />}
    <header className="top">
      <button type="button" className="icon" aria-label="전체 메뉴" onClick={() => setDrawer(true)}><MenuIcon /></button>
      <button type="button" className="balance" onClick={() => open({ id: 'accounts', params: {} })}>
        <small>총자산</small><span><b>{won(totalAssets)}</b><ChevronRight /></span>
      </button>
      {(!empty || draft) && <button type="button" className="reset" onClick={reset}><ResetIcon />처음으로</button>}
    </header>

    <main className={empty ? 'chat empty' : 'chat'}>
      {empty ? <>
        <div className="hello"><span className="brand">iM Mine</span><p>{data.customer.name}님,</p><h1>무엇을 도와드릴까요?</h1><small>잔액·이체 같은 메뉴는 바로 열어 드리고,<br />궁금한 건 내 데이터로 화면을 만들어 보여 드려요.</small></div>
        {/* 첫 화면 가운데 큰 마이크(실제 아이폰에서 500원 동전 지름 26.5mm ≈ 150pt). 뒤에서 iM 민트 계열 아우라가 번지고 둥근 물결이 퍼진다 */}
        {speech.supported && <div className={speech.listening ? 'orb-wrap on' : 'orb-wrap'}>
          <div className="aura" aria-hidden="true"><i /><i /><i /><i /><i /></div>
          <span className="ripple" aria-hidden="true" /><span className="ripple" aria-hidden="true" /><span className="ripple" aria-hidden="true" />
          <button type="button" className="orb" aria-label={speech.listening ? '음성 입력 멈추기' : '음성으로 입력'} aria-pressed={speech.listening} onClick={speech.toggle}><MicIcon size={58} /></button>
          <p className="orb-hint">{speech.listening ? '듣고 있어요' : '눌러서 말하기'}</p>
        </div>}
      </>
        : items.map(item => <article key={item.id} className="turn"><p className="q">{item.question}</p>{item.privacy && <p className="privacy-note" role="status">{item.privacy}</p>}<Answer item={item} onOpen={open} onQuestion={q => { setDraft(q); field.current?.focus(); }} onSheet={a => setSheet({ name: a.name, ...bank.call(a.name, a.args) })} onControls={onControls} /></article>)}
      <div ref={endRef} />
    </main>

    <form className="composer" onSubmit={e => { e.preventDefault(); ask(draft); }}>
      {focus && !draft && !busy && !pending && <div className="examples" role="group" aria-label="예시 질문">{EXAMPLES.map(q => <button type="button" key={q} className="chip" onMouseDown={e => e.preventDefault()} onClick={() => ask(q)}>{q}</button>)}</div>}
      {pending && <p className="pending">조금만 더 알려 주세요. <button type="button" className="link" onClick={() => setPending('')}>새 질문하기</button></p>}
      {(speech.listening || speech.error) && <p className="hear" role="status">{speech.listening ? '듣고 있어요. 말씀이 끝나면 보내기를 눌러 주세요.' : speech.error}</p>}
      <div className="field">
        <input ref={field} value={draft} onChange={e => setDraft(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} maxLength={500} placeholder={pending ? '추가로 알려 주세요' : '무엇이든 물어보세요'} aria-label="질문" />
        {speech.supported && !empty && <button type="button" className={speech.listening ? 'mic on' : 'mic'} aria-label={speech.listening ? '음성 입력 멈추기' : '음성으로 입력'} aria-pressed={speech.listening} onClick={speech.toggle}><MicIcon /></button>}
        <button type="submit" className="send" aria-label="보내기" disabled={!draft.trim() || busy}><SendIcon /></button>
      </div>
    </form>

    {drawer && <Drawer onClose={() => setDrawer(false)} onOpen={open} />}
    {screens.map((s, i) => <AppScreen key={i} screen={s} onOpen={open} onClose={() => setScreens(list => list.slice(0, i))} />)}
    {sheet && <Sheet sheet={sheet} accounts={data.accounts} onClose={() => setSheet(null)} onNavigate={h => { setSheet(null); open({ id: h.screen_id, params: h.params }); }} />}
  </div>;
}

// 큰 화면의 휴대폰 틀(426×898)이 창에 다 들어오게 줄이는 비율. 휴대폰 화면(480px 미만)에서는 쓰지 않는다
const fit = () => document.documentElement.style.setProperty('--fit', String(Math.min(1, (innerHeight - 32) / 898, (innerWidth - 32) / 426)));
fit(); addEventListener('resize', fit);
// 휴대폰 틀 바깥의 "앱 다시 시작" 버튼(큰 화면에서만): 앱을 새로 그려 시작 화면부터 다시 보여 준다. 대화도 모두 지워진다
function Stage() {
  const [run, setRun] = useState(0);
  return <>
    <App key={run} />
    <button type="button" className="restart" onClick={() => setRun(n => n + 1)}><ResetIcon />앱 다시 시작</button>
  </>;
}
createRoot(document.getElementById('root')).render(<Stage />);
