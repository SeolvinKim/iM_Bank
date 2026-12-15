import { useCallback, useRef, useState } from 'react';
import { PERSONAS, REF } from '../../bank/load.ts';
import { situationOf } from '../../bank/situation.ts';
import { BankSummary, calculationFor, formatDay, formatWon, homeScreen, ImPane, imAsk, imPrompt, Sheet } from './im.jsx';
import { contextNote, homeBank, homePrompt, lookupHome, resolveHomeRoute, sanitizeQuestionForModel, urgentRoute } from './home-route.js';

const unavailable = '지금은 답을 준비하지 못했어요. 다시 질문하시거나 상담을 이용해 주세요.';
const examples = ['월급날까지 버틸 수 있어?', '금리 1%p 오르면 내 예금이랑 대출 이자 어떻게 돼?', '나 우대금리 다 받고 있어?', '월급에서 얼마나 저축할 수 있어?', '이번 달 카드값 얼마야?', '자동이체 뭐 걸려 있어?'];

async function modelText(live, model, system, question) {
  let text = '';
  const end = await live(model, system, question, chunk => { text += chunk; });
  return end.err && !text.trim() ? '' : text;
}

const screens = new Map(); // 세션 메모리에는 채택된 모델 원문만 둔다. 수리된 고객별 숫자는 저장하지 않는다.
export async function calculate(route, question, persona, model, live, answers, status, cache = screens) {
  const { ok, result } = calculationFor(persona, route);
  if (!ok) return { message: unavailable };
  const sit = situationOf(route.tool, result);
  const key = JSON.stringify([model, route.tool, sit]);
  const render = raw => homeScreen(raw, route, question, answers, result);
  if (cache.has(key)) {
    const screen = render(cache.get(key));
    if (screen && !screen.fallbackUsed) return { ...screen, reused: true };
    cache.delete(key);
  }
  status('계산 화면 준비 중');
  const raw = await modelText(live, model, imPrompt(route), imAsk(sanitizeQuestionForModel(question), route, sit)).catch(() => '');
  const screen = render(raw);
  // 질문의 금액·날짜·이체 대상이 글자로 고정된 원문은 다른 고객에게 재생하지 않는다.
  const words = [...raw.matchAll(/"([^"\n]*)"/g)].map(m => m[1].replace(/\$\{[^}]*\}/g, '')).join(' ');
  const literal = /\d[\d,.]*\s*(?:만|억|천)?\s*원(?!당)|(?:acc_|so_)\d+/.test(words)
    || [...question.matchAll(/\d[\d,.]*\s*(?:개월|년|월|일|%)/g)].some(([v]) => words.includes(v))
    || (route.tool === 'simulate_debit_day' && [result.payee, ...question.match(/월세|관리비|통신비|보험료/g) ?? []].some(v => v && words.includes(v)))
    || (route.tool === 'cut_habit' && words.includes(route.args.category));
  if (screen && !screen.fallbackUsed && !literal) cache.set(key, raw);
  return screen ?? { message: unavailable };
}

// 질문 분류: 모델에는 식별번호를 가린 질문과 직전 계산의 도구·고객이 말한 조건만 보낸다. 검증은 원문으로 한다
export async function routeQuestion(question, full, persona, model, live, context) {
  return urgentRoute(question) ?? resolveHomeRoute(full, await modelText(live, model, homePrompt, sanitizeQuestionForModel(full) + contextNote(context)), persona, context);
}

const actionLabel = a => a.name === 'open_screen'
  ? `${REF.screens.find(s => s.screen_id === a.args.screen_id)?.title} 보기`
  : ({ get_prequal: '가심사 조회', register_alert: '알림 설정 미리 보기', preview_auto_transfer: '자동이체 미리 보기',
    preview_open_installment: '적금 가입 화면으로 이동', preview_terminate: '적금 해지 미리 보기', preview_prepay: '대출 중도상환 미리 보기' })[a.name];

function Destination({ destination, data, onClose, onSupport }) {
  const { screen_id: id, params = {} } = destination;
  const title = { report: '분실·사고 신고', support: '상담 연결' }[id] ?? REF.screens.find(s => s.screen_id === id)?.title;
  const keyword = params?.keyword;
  const tx = id === 'tx_history' && data.transactions.filter(t =>
    (!params.from || t.at.slice(0, 10) >= params.from) && (!params.to || t.at.slice(0, 10) <= params.to) &&
    (!keyword || [t.memo, t.merchant?.name, t.counterparty].some(v => v?.toLowerCase().includes(keyword.toLowerCase()))));
  const rows = tx && tx.toSorted((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  return <section className="im-sheet home-destination" aria-label={title}>
    <p className="t">{title}</p>
    {id === 'report' && <p>카드 분실이나 본인이 하지 않은 거래는 앱의 분실·사고 신고 메뉴에서 확인해 주세요. 이 화면은 신고 경로 시연입니다.</p>}
    {id === 'support' && <p>상담 연결 경로 시연입니다.</p>}
    {keyword && <p>검색어 {keyword}</p>}
    {rows && (rows.length ? <dl>{rows.map(t => <div key={t.tx_id}><dt>{formatDay(t.at)} {t.merchant?.name || t.memo}</dt><dd>{formatWon(t.amount)}</dd></div>)}</dl> : <p>조회된 거래가 없어요.</p>)}
    {id === 'standing_orders' && <dl>{data.standing_orders.filter(o => o.status === 'active').map(o => <div key={o.order_id}><dt>{o.payee}</dt><dd>매달 {o.day}일</dd></div>)}</dl>}
    {id === 'installment_apply' && <p>약관·상품설명서 확인 후 적금 가입을 진행하는 앱 화면 시연입니다.</p>}
    {!['report', 'support', 'tx_history', 'standing_orders', 'installment_apply'].includes(id) && <p>앱 메뉴 이동 경로 시연입니다.</p>}
    <div className="act"><button type="button" onClick={onClose}>대화로 돌아가기</button>{id === 'report' && <button type="button" onClick={onSupport}>상담 연결</button>}</div>
  </section>;
}

// 대시보드의 간단한 조회 칸: 저장한 조회 답과 앱 메뉴 버튼. 누르면 홈 대화와 같은 확인 화면·이동 화면이 열린다
export function SimpleAnswer({ persona, entry }) {
  const [sheet, setSheet] = useState(null), [destination, setDestination] = useState(null);
  const { data } = PERSONAS[persona], bank = homeBank[persona];
  return <div className="im home-simple">
    {entry.message && <p className="home-message">{entry.message}</p>}
    {entry.action && <div className="home-actions"><button type="button" onClick={() => setSheet({ name: entry.action.name, ...bank.call(entry.action.name, entry.action.args) })}>{actionLabel(entry.action)}</button></div>}
    {sheet && <Sheet sheet={sheet} accounts={data.accounts} onClose={() => setSheet(null)} onNavigate={handoff => { setSheet(null); setDestination(handoff); }} />}
    {destination && <Destination destination={destination} data={data} onSupport={() => setDestination({ screen_id: 'support' })} onClose={() => setDestination(null)} />}
  </div>;
}

export function HomeChat({ live, models, answers }) {
  const field = useRef(null);
  const [persona, setPersona] = useState('kim'), [model, setModel] = useState('haiku_api');
  const [draft, setDraft] = useState(''), [entry, setEntry] = useState(null), [status, setStatus] = useState('');
  const [pending, setPending] = useState(''), [sheet, setSheet] = useState(null), [destination, setDestination] = useState(null);
  // 직전 계산 맥락 { question, tool, args, bankArgs, controls, result }. 다음 질문을 낼 때까지 남고, 새 계산이 나오면 바뀐다
  const [context, setContext] = useState(null);
  const { data } = PERSONAS[persona], bank = homeBank[persona];
  const support = () => setDestination({ screen_id: 'support' });
  const restart = () => { setContext(null); setEntry(null); setPending(''); setSheet(null); setDestination(null); };
  const onControlsChange = useCallback(controls => setContext(c => (c && JSON.stringify(c.controls) !== JSON.stringify(controls) ? { ...c, controls } : c)), []);
  // 앱 고정 핵심 요약: 은행 계산이 끝나면 화면 생성을 기다리는 동안에도, 조절 뒤에도 같은 은행 값으로 보인다
  const calc = context && (status === '계산 화면 준비 중' || entry?.kind === 'calc')
    && calculationFor(persona, { tool: context.tool, args: { ...context.args, ...context.controls }, bankArgs: context.bankArgs });
  const summary = calc?.ok && <BankSummary tool={context.tool} args={context.args} result={calc.result} />;

  async function submit(event) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || status) return;
    const full = pending ? `${pending}\n추가로 알려준 내용: ${question}` : question;
    setDraft(''); setPending(''); setEntry(null); setSheet(null); setDestination(null);
    setStatus('질문 확인 중');
    try {
      const route = await routeQuestion(question, full, persona, model, live, context);
      let response = route;
      if (route.kind === 'calc') {
        const { ok, result } = calculationFor(persona, route);
        if (ok) setContext({ question: full, tool: route.tool, args: route.args, bankArgs: route.bankArgs, controls: {}, result });
        response = await calculate(route, full, persona, model, live, answers, setStatus);
      }
      if (route.kind === 'simple' && route.target) response = lookupHome(route, bank, { won: formatWon, day: formatDay });
      if (route.clarify && !pending) setPending(question);
      setEntry({ ...response, question, kind: route.kind });
      if (route.kind === 'urgent') setDestination({ screen_id: 'report' });
    } catch {
      setEntry({ question, message: unavailable });
    } finally {
      setStatus('');
    }
  }

  function open(action) {
    setSheet({ name: action.name, ...bank.call(action.name, action.args) });
  }

  return <section className="home-chat" aria-label="홈 대화">
    <div className="home-settings">
      <label>가상 고객 <select value={persona} disabled={!!status} onChange={e => { setPersona(e.target.value); restart(); }}>{Object.entries(PERSONAS).map(([id, p]) => <option value={id} key={id}>{p.label}</option>)}</select></label>
      <label>모델 <select value={model} disabled={!!status} onChange={e => setModel(e.target.value)}>{(models.length ? models : [{ key: 'haiku', label: 'Claude Haiku' }]).map(m => <option value={m.key} key={m.key}>{m.label}</option>)}</select></label>
    </div>
    <div className="phone home-phone">
      <div className="home-balance"><span>입출금 계좌 잔액</span><strong>{formatWon(data.accounts.find(a => a.kind === 'demand' && a.status === 'active')?.balance)}</strong></div>
      <form className="home-form" onSubmit={submit}>
        <label htmlFor="home-question">{pending ? '추가로 알려 주세요' : '무엇을 확인해 볼까요?'}</label>
        <div><input ref={field} id="home-question" value={draft} onChange={e => setDraft(e.target.value)} maxLength={500} placeholder="이번 달 넷플릭스 언제 결제됐지?" required /><button className="go" disabled={!!status} type="submit">질문하기</button></div>
        {!draft && !entry && !pending && !status && <div className="home-examples" role="group" aria-label="예시 질문">{examples.map(q => <button type="button" key={q} onClick={() => { setDraft(q); field.current.focus(); }}>{q}</button>)}</div>}
        {(pending || context) && !status && <button className="home-link" type="button" onClick={restart}>새 대화 시작</button>}
      </form>
      {status && <><p role="status">{status}</p>{summary}<div className="home-skel" aria-hidden="true"><i/><i/><i/><i/></div></>}
      {entry && <article className="home-response" aria-label="답변">
        <p className="say">{entry.question}</p>
        {entry.reused && <small className="home-reused">같은 상황 화면 재사용</small>}
        {summary}
        {entry.message && <p className="home-message">{entry.message}</p>}
        {entry.text && <ImPane text={entry.text} streaming={false} persona={persona} route={entry.route} onControlsChange={onControlsChange} onQuestion={q => { setDraft(q); field.current.focus(); }} />}
        <div className="home-actions">
          {entry.kind === 'urgent' && <button type="button" onClick={() => setDestination({ screen_id: 'report' })}>분실·사고 신고 열기</button>}
          {entry.action && <button type="button" onClick={() => open(entry.action)}>{actionLabel(entry.action)}</button>}
          <button type="button" onClick={support}>상담 연결</button>
        </div>
      </article>}
      {sheet && <Sheet sheet={sheet} accounts={data.accounts} onClose={() => setSheet(null)} onNavigate={handoff => { setSheet(null); setDestination(handoff); }} />}
      {destination && <Destination destination={destination} data={data} onSupport={support} onClose={() => setDestination(null)} />}
    </div>
  </section>;
}
