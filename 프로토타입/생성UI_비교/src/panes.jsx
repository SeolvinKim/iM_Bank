// 세 방식의 화면 칸. 각 칸은 register(api)로 "화면 읽기·슬라이더 옮기기·버튼 누르기"를 밖에 내준다.
import { Component, useEffect, useRef, useState } from 'react';
import { Renderer } from '@openuidev/react-lang';
import { ThemeProvider } from '@openuidev/react-ui';
import '@openuidev/react-ui/components.css';
import { PROBE } from './probe.js';
import probeSrc from './probe.js?raw';
import { stripFence } from './ways.js';

const domApi = ref => ({
  live: () => true,
  snapshot: async () => (ref.current ? PROBE.snapshot(ref.current) : null),
  moveSlider: async () => !!ref.current && PROBE.moveSlider(ref.current),
  clickAction: async () => ref.current && PROBE.clickAction(ref.current),
});

class Boundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  render() { return this.state.err ? <p className="crash">화면을 그리다 멈췄다: {String(this.state.err.message).slice(0, 120)}</p> : this.props.children; }
}

/* ── 부품 조립 (OpenUI) ── */
export function OpenUIPane({ text, streaming, tools, register, library }) {
  const ref = useRef();
  useEffect(() => register(domApi(ref)), []);
  return (
    <div ref={ref} className="ui">
      <Boundary>
        <ThemeProvider mode="light">
          <Renderer library={library} response={stripFence(text) || null} isStreaming={streaming} toolProvider={tools} />
        </ThemeProvider>
      </Boundary>
    </div>
  );
}

/* ── 화면 고르기: 우리가 미리 만든 화면 두 개 ── */
const won = n => Number(n).toLocaleString('ko-KR');
function GoalScreen({ args, tools }) {
  const goal = Number(args.goal_manwon) || 5000;
  const [months, setMonths] = useState(Math.min(60, Math.max(6, Number(args.months) || 36)));
  const [plan, setPlan] = useState(null), [card, setCard] = useState(null);
  useEffect(() => { let on = true; tools.plan_goal({ goal_manwon: goal, months }).then(p => on && setPlan(p)); setCard(null); return () => { on = false; }; }, [months]);
  if (!plan) return null;
  const W = 300, H = 110, top = Math.max(goal, plan.final_balance_manwon) * 1.05;
  const pts = plan.curve.map(c => `${(c.month / plan.months) * W},${H - (c.balance_manwon / top) * H}`).join(' ');
  return (
    <div className="made">
      <p className="sum">{months}개월 안에 {won(goal)}만 원을 모으려면<b>매달 {won(plan.monthly_needed_manwon)}만 원</b></p>
      <p className={plan.within_capacity ? 'cap' : 'cap over'}>{plan.within_capacity ? `저축 여력 ${plan.capacity_manwon}만 원 안` : `✕ 저축 여력을 ${plan.over_capacity_manwon}만 원 넘는다`}</p>
      <svg viewBox={`0 -6 ${W} ${H + 12}`} width="100%" role="img" aria-label="기간별 모이는 돈">
        <line x1="0" x2={W} y1={H - (goal / top) * H} y2={H - (goal / top) * H} className="goal" />
        <polyline points={pts} className="curve" />
      </svg>
      <label>목표 기한<output>{months}개월</output>
        <input type="range" min="6" max="60" step="6" value={months} onChange={e => setMonths(+e.target.value)} /></label>
      <button type="button" onClick={() => tools.preview_auto_transfer({ monthly_manwon: plan.monthly_needed_manwon }).then(setCard)}>자동이체 설정</button>
      {card && <dl className="confirm"><dt>보내는 계좌</dt><dd>{card.from_account}</dd><dt>넣는 곳</dt><dd>{card.to_account}</dd><dt>금액</dt><dd>매달 {won(card.monthly_manwon)}만 원</dd><dt>첫 이체일</dt><dd>{card.first_date}</dd><dt>승인</dt><dd>{card.approval}</dd></dl>}
    </div>
  );
}
function PaymentScreen({ args, tools }) {
  const [r, setR] = useState(null);
  useEffect(() => { tools.find_payments({ keyword: args.keyword }).then(setR); }, []);
  if (!r) return null;
  if (!r.count) return <div className="made"><p className="sum">최근 3개월에 "{args.keyword}" 결제가 없어요</p></div>;
  const [, mo, d] = r.last_date.split('-').map(Number);
  return (
    <div className="made">
      <p className="sum">{args.keyword} 최근 결제<b>{mo}월 {d}일 · {won(r.last_amount_won)}원</b></p>
      <ul className="rows">{r.rows.map(x => <li key={x.date}><span>{x.date}</span><span>{won(x.amount_won)}원</span></li>)}</ul>
      <p className="cap">다음 결제 예상 {r.next_expected_date}</p>
    </div>
  );
}
export function PickPane({ text, tools, register }) {
  const ref = useRef();
  useEffect(() => register(domApi(ref)), []);
  let pick = null;
  try { const m = stripFence(text).match(/\{[\s\S]*\}/); pick = m && JSON.parse(m[0]); } catch { /* 아직 다 안 왔다 */ }
  return (
    <div ref={ref} className="ui">
      {pick?.screen === 'goal_plan' && <GoalScreen args={pick.args || {}} tools={tools} />}
      {pick?.screen === 'payment_lookup' && <PaymentScreen args={pick.args || {}} tools={tools} />}
      {pick?.screen === 'none' && <p className="bubble">{pick.text}</p>}
    </div>
  );
}

/* ── HTML 통째로 쓰기: 격리된 iframe. 은행 도구와 검사는 메시지로만 오간다 ── */
const inject = live => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:"><script>
${probeSrc.replace(/export\s*\{[^}]*\};?\s*$/, '')}
(() => { let n = 0; const wait = {};
  addEventListener('message', e => { const m = e.data || {};
    if (m.re != null && wait[m.re]) { wait[m.re](m.result); delete wait[m.re]; }
    if (m.probe) parent.postMessage({ probeRe: m.id, result: PROBE[m.probe](document.body || document.documentElement) }, '*'); });
  window.bank = (name, args) => new Promise(r => { const id = ++n; wait[id] = r; parent.postMessage({ bridge: 'tool', id, name, args: args || {} }, '*'); });
  addEventListener('load', () => parent.postMessage({ hello: true, live: ${live} }, '*'));
})();
</` + `script>`;
const wrap = (html, live) => (/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + inject(live)) : inject(live) + html);

export function HtmlPane({ text, streaming, tools, register }) {
  const frame = useRef(), live = useRef(false), pending = useRef({}), seq = useRef(0), last = useRef(0), toolsRef = useRef(tools);
  const [doc, setDoc] = useState('');
  toolsRef.current = tools;

  useEffect(() => {
    const html = stripFence(text);
    if (!html) return;
    if (!streaming) { setDoc(wrap(html, true)); return; }           // 다 오면 스크립트까지 넣어 살아 있는 화면으로 바꾼다
    if (performance.now() - last.current < 350) return;              // 오는 동안에는 0.35초마다, 스크립트는 빼고 모양만 보여 준다
    last.current = performance.now();
    live.current = false;
    setDoc(wrap(html.replace(/<script[\s\S]*?(<\/script>|$)/gi, ''), false));
  }, [text, streaming]);

  useEffect(() => {
    const onMsg = async e => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data || {};
      if (m.hello) live.current = m.live;
      if (m.probeRe != null) { pending.current[m.probeRe]?.(m.result); delete pending.current[m.probeRe]; }
      if (m.bridge === 'tool') {
        const fn = toolsRef.current?.[m.name];
        e.source.postMessage({ re: m.id, result: fn ? await fn(m.args) : { error: '없는 도구: ' + m.name } }, '*');
      }
    };
    addEventListener('message', onMsg);
    const ask = cmd => new Promise(r => {
      const id = ++seq.current;
      pending.current[id] = r;
      frame.current?.contentWindow?.postMessage({ probe: cmd, id }, '*');
      setTimeout(() => { if (pending.current[id]) { delete pending.current[id]; r(null); } }, 500); // 문서를 갈아 끼우는 중이면 답이 안 온다
    });
    register({ live: () => live.current, snapshot: () => ask('snapshot'), moveSlider: () => ask('moveSlider'), clickAction: () => ask('clickAction') });
    return () => removeEventListener('message', onMsg);
  }, []);

  return <div className="ui frame"><iframe ref={frame} title="AI가 쓴 HTML 화면" sandbox="allow-scripts" srcDoc={doc} /></div>;
}
