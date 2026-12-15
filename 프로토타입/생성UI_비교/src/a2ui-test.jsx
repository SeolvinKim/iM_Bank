// A2UI 정답 화면, 부품 견본, 모델이 생성한 화면을 보는 대시보드다.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ImPane, imPrompt, imAsk, routerPrompt, parseRoute, situationFor, fix, homeScreen, calculationFor, formatWon, formatDay } from './im.jsx';
import { SCENARIOS, PERSONAS, TOOLS } from '../../bank/load.ts';
import { BankSummary } from './im.jsx';
import { homeBank, lookupHome } from './home-route.js';
import { GALLERY } from './gallery.js';
import { HomeChat, SimpleAnswer } from './home-chat.jsx';
import examplesMd from '../../../설계/catalog/a2ui_examples.md?raw';
import STATIC from 'virtual:records'; // 대시보드.html로 묶을 때만 기록이 들어 있다. 개발 서버에서는 null
import './app.css';

// v2 = 질문만 보고 화면을 한 번에 쓴다. v3 = 은행 계산 고르기 → 고객별 상황 요약 → 상황마다 화면 쓰기 → 검사·수리. v1 기록은 부품 12개 때 것이라 섞지 않는다
// home_simple = 간단한 조회. 모델은 분류만 하고 앱이 은행 조회 답과 메뉴 버튼을 만든다
const WAYS = ['a2ui_v2', 'a2ui_v3', 'home_simple'];
const stampNow = () => new Date().toLocaleString('sv-SE').replace(/[: ]/g, '-') + '-' + String(Date.now() % 1000).padStart(3, '0');
const ANSWERS = Object.fromEntries([...examplesMd.matchAll(/^## (\w+)[\s\S]*?(<a2ui>[\s\S]*?<\/a2ui>)/gm)].map(m => [m[1], m[2]]));
const getJson = u => fetch(u).then(r => r.json());
const sec = ms => (ms == null ? '' : (ms / 1000).toFixed(1) + '초');
// 질문 × 가상 고객. 모델은 고객 숫자를 보지 않는다. 은행이 준 상황 요약이 같은 고객끼리는 같은 화면을 쓰고, 숫자는 고객마다 은행이 채운다
const CASES = SCENARIOS.flatMap(sc => sc.personas.map(p => ({ sc, p, key: sc.id + '@' + p })));
const casesOf = sc => CASES.filter(c => c.sc === sc);

// 구독 도구를 불러 글자가 오는 대로 onChunk에 넘긴다
async function live(model, system, user, onChunk) {
  const res = await fetch('/api/run', { method: 'POST', body: JSON.stringify({ model, system, user }) });
  if (!res.ok) return { usage: null, err: `모델 요청 오류 (${res.status})` };
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '', end = { usage: null, err: '' };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
      if (m.done) end = { usage: m.usage, err: m.err }; else if (m.d) onChunk(m.d);
      if (m.error) end.err = m.error;
    }
  }
  return end;
}

function DashboardPane({ sc, persona, shot }) {
  const [controls, setControls] = useState({});
  const tool = shot.route?.tool ?? TOOLS.find(t => t.id === sc.tools[0])?.name;
  const summary = ['project_balance', 'simulate_debit_day', 'compare_rent_vs_jeonse'].includes(tool);
  const route = shot.route ?? (summary ? { tool, args: {} } : undefined);
  const calc = summary && calculationFor(persona, { ...route, args: { ...route.args, ...controls } });
  return <>
    {calc?.ok && <BankSummary tool={tool} result={calc.result} />}
    <ImPane text={shot.text} streaming={!!shot.streaming} persona={persona} route={route} onControlsChange={summary ? setControls : undefined} />
  </>;
}

function App() {
  const [models, setModels] = useState([]), [runs, setRuns] = useState(null), [src, setSrc] = useState(STATIC ? 'answer' : 'home');
  const [shots, setShots] = useState({}), [busy, setBusy] = useState(''), [nth, setNth] = useState(0); // nth = 몇 번째 전 실행을 볼지
  const patch = (id, p) => setShots(s => ({ ...s, [id]: { ...s[id], ...p } }));
  const loadRuns = async () => setRuns((STATIC?.runs ?? await getJson('/api/runs')).filter(r => WAYS.includes(r.way) && (r.pipeline?.startsWith('home_v') || !(r.err && !r.outChars))));
  useEffect(() => { (async () => setModels(STATIC?.models ?? await getJson('/api/models')))(); loadRuns(); }, []);
  // 한 번 돌린 묶음(batch) 안에서 그 고객의 상황으로 쓴 기록을 찾는다. v2 기록은 고객 구분이 없다
  const batches = (q, model) => [...new Set(runs.filter(r => r.q === q && r.model === model).map(r => r.batch ?? r.stamp))].sort().reverse();
  const latest = (q, model, p) => { const b = batches(q, model)[nth]; return runs.find(r => r.q === q && r.model === model && (r.batch ?? r.stamp) === b && (!r.personas || r.personas.includes(p))); };
  const home = src === 'home';
  const rounds = home || src === 'answer' || !runs ? 0 : Math.max(0, ...SCENARIOS.map(sc => batches(sc.id, src).length));

  useEffect(() => {
    if (busy || !runs || home || src === 'answer' || src === 'gallery') return;
    let active = true;
    const got = {}, read = rec => (STATIC ? rec : (got[rec.file] ??= getJson('/api/runs/' + rec.file)));
    CASES.forEach(async c => {
      const rec = latest(c.sc.id, src, c.p), full = rec && await read(rec);
      if (!active) return;
      if (full?.way === 'home_simple') {
        const savedSimple = full.byPersona[c.p];
        const fresh = savedSimple?.route?.kind === 'simple' && savedSimple.route.target
          ? { ...lookupHome(savedSimple.route, homeBank[c.p], { won: formatWon, day: formatDay }), route: savedSimple.route, fallbackUsed: savedSimple.fallbackUsed }
          : savedSimple;
        return patch(c.key, { text: '', simple: fresh, streaming: false, runId: rec.stamp, ms: full.metrics.router, err: full.err, sit: '' });
      }
      // v3 기록은 원문을 지금의 수리 단계로 다시 고쳐 그린다. 수리를 고치면 모델을 다시 부르지 않고 효과를 본다
      // home_v4부터는 고객별 화면이 있다. 원문을 지금의 수리기로 그 고객 계산에 맞춰 다시 그린다. 수리를 고치면 모델을 다시 부르지 않고 효과를 본다
      const saved = full?.byPersona?.[c.p], again = saved?.route && full.raw && homeScreen(full.raw, saved.route, c.sc.utterances[0], ANSWERS, calculationFor(c.p, saved.route).result);
      const final = again ? { ...again, fallbackUsed: again.fallbackUsed } : saved;
      const text = final?.text ?? (full?.route && full.raw ? fix(full.raw, full.route, c.sc.utterances[0]).text : full?.fixed ?? full?.raw ?? '');
      patch(c.key, { text, simple: null, route:final?.route, fallbackUsed:final?.fallbackUsed, streaming: false, runId: rec?.stamp, ms: full?.metrics && (full.metrics.router ?? 0) + full.metrics.done, err: full?.err, sit: full?.sit });
    });
    return () => { active = false; };
  }, [src, runs, nth, busy]);

  // 질문을 하나씩 시킨다. 동시에 돌리면 서로 느려진다. ① 은행 계산을 고르게 하고 ② 은행이 고객별 상황 요약을 내면 ③ 상황마다 화면을 한 번 쓰게 한다
  // reuse: 계산·질문 값·상황이 같은 화면을 이미 썼으면 다시 쓰지 않는다. 화면에는 고객 숫자가 없어 그대로 쓴다. say: 질문의 몇 번째 말투로 물을지
  async function generate(model = src, ids = SCENARIOS.map(s => s.id), { reuse = false, say = 0 } = {}) {
    setSrc(model); setNth(0);
    const report = [];
    const keyOf = (route, sit) => JSON.stringify([route?.tool, Object.entries(route?.args ?? {}).sort(), sit]);
    const old = reuse ? (await getJson('/api/runs')).filter(r => r.way === 'a2ui_v3' && r.model === model && r.route && !r.err && !r.metrics?.reused).sort((a, b) => (a.stamp < b.stamp ? 1 : -1)) : [];
    for (const sc of SCENARIOS.filter(s => ids.includes(s.id))) {
      const q = sc.utterances[say] ?? sc.utterances[0], batch = stampNow(), all = casesOf(sc), t0 = performance.now();
      setBusy(`${sc.id} 계산 고르는 중`);
      all.forEach(c => patch(c.key, { text: '', simple: null, streaming: true, runId: Math.random(), ms: null, err: '', sit: '' }));
      let said = '';
      const routed = await live(model, routerPrompt(), q, d => { said += d; }), route = parseRoute(said), router = Math.round(performance.now() - t0);
      const groups = new Map();
      for (const c of all) { const sit = route ? situationFor(c.p, route).join(' · ') : ''; groups.set(sit, [...(groups.get(sit) ?? []), c]); }
      for (const [sit, cs] of groups) {
        setBusy(`${sc.id} 화면 쓰는 중${sit && ' (' + sit + ')'}`);
        const chunks = [], m = { router }, s0 = performance.now(), now = () => Math.round(performance.now() - s0), each = p => cs.forEach(c => patch(c.key, p));
        let text = '', end = {}, fixed;
        const hit = route && old.find(r => keyOf(r.route, r.sit) === keyOf(route, sit));
        if (hit) { text = (await getJson('/api/runs/' + hit.file)).raw; fixed = fix(text, route, q); m.reused = hit.file; }
        else for (let k = 0; k < 2; k++) { // root가 없는 빈 화면이면 한 번만 다시 쓴다. 시간은 두 번을 합친 값이다
          text = ''; chunks.length = 0;
          end = await live(model, imPrompt(route), imAsk(q, route, sit ? sit.split(' · ') : []), d => { m.first ??= now(); text += d; chunks.push({ t: now(), d }); each({ text }); });
          fixed = fix(text, route, q);
          if (/^root\s*=/m.test(fixed.text)) break;
          m.retried = true;
        }
        m.done = now();
        const err = end.err || (route ? '' : '은행 계산을 고르지 못했다');
        each({ text: fixed.text, streaming: false, runId: Math.random(), ms: router + m.done, err, sit });
        await fetch('/api/save', { method: 'POST', body: JSON.stringify({ stamp: stampNow(), batch, q: sc.id, way: 'a2ui_v3', model, sit, personas: cs.map(c => c.p), route, routerSaid: said.slice(0, 300),
          metrics: m, usage: end.usage, routerUsage: routed.usage, outChars: text.length, err, chunks, raw: text, fixed: fixed.text, diag: fixed.diag }) });
        report.push({ q: sc.id, sit, personas: cs.map(c => c.p), tool: route?.tool, args: route?.args, ms: m, in: end.usage?.in, routerIn: routed.usage?.in, diag: fixed.diag, err });
      }
    }
    await loadRuns(); setBusy('');
    return report;
  }
  useEffect(() => { window.generate = generate; });
  const tabs = [...(STATIC ? [] : [{ key: 'home', label: '홈 대화' }]), { key: 'answer', label: '정답 화면' }, { key: 'gallery', label: '부품 견본' }, ...models.filter(m => !STATIC || runs?.some(r => r.model === m.key))];
  const gallery = src === 'gallery';
  return (
    <div className="page">
      <p className="k">iM뱅크 홈 대화 · A2UI{STATIC && ` · ${STATIC.built}에 묶음`}</p>
      <h1>{tabs.find(t => t.key === src)?.label}</h1>
      <div className="bar">
        <div className="seg" role="group" aria-label="누가 쓴 화면">{tabs.map(t => <button key={t.key} type="button" aria-pressed={src === t.key} disabled={!!busy} onClick={() => { if (t.key !== src) { setShots({}); setSrc(t.key); } setNth(0); }}>{t.label}</button>)}</div>
        {rounds > 1 && <div className="seg" role="group" aria-label="몇 번째 실행">{Array.from({ length: Math.min(rounds, 5) }, (_, i) => <button key={i} type="button" aria-pressed={nth === i} disabled={!!busy} onClick={() => setNth(i)}>{i ? i + '번 전' : '가장 최근'}</button>)}</div>}
        {!STATIC && !home && src !== 'answer' && !gallery && <button type="button" className="go" disabled={!!busy} onClick={() => generate()}>이 모델로 질문 {SCENARIOS.length}개 생성</button>}
        <span className="busy" aria-live="polite">{busy}</span>
      </div>
      {home && <HomeChat live={live} models={models} answers={ANSWERS} />}
      {gallery && GALLERY.map((g, i) => (
        <section key={g.title} className="gal">
          <h2 className="sec">{g.title}</h2>
          {g.note && <p className="sub">{g.note}</p>}
          <div className="gal-grid">{g.cases.map(([name, code], j) => (
            <figure key={name}><figcaption>{name}</figcaption><div className="phone"><ImPane text={`<a2ui>\nsurface("g${i}_${j}")\n${code}\n</a2ui>`} streaming={false} /></div></figure>
          ))}</div>
        </section>
      ))}
      {!home && <div hidden={gallery}>
        {SCENARIOS.map(sc => (
          <section key={sc.id} className="q" data-id={sc.id}>
            <p className="say">{sc.utterances[0]}</p>
            <div className="shots">{casesOf(sc).map(({ p, key }) => {
              const s = src === 'answer' ? { text: ANSWERS[sc.id], runId: 'answer' } : shots[key] ?? {};
              return (
                <div key={key} className="shot" data-id={key} data-run={s.runId}>
                  <p className="who">{PERSONAS[p].label}{s.sit && <small> · 상황: {s.sit}</small>}</p>
                  {src !== 'answer' && (!s.text && !s.streaming && !s.simple ? <p className="verdict">기록 없음</p> : s.ms != null && <p className="verdict">{sec(s.ms)}</p>)}
                  {s.simple && <small>간단한 조회 · 분류만 실행{s.simple.fallbackUsed && ' · 분류 오답'}</small>}
                  {!s.simple && s.fallbackUsed && <small>필수 검증 후 정답 화면 사용</small>}
                  <div className="phone">{s.simple && <SimpleAnswer key={s.runId} persona={p} entry={s.simple} />}{(s.text || s.streaming) && <DashboardPane key={s.runId} sc={sc} persona={p} shot={s} />}</div>
                  {s.err && <p className="crash">{s.err}</p>}
                </div>
              );
            })}</div>
            {src !== 'answer' && shots[casesOf(sc)[0].key]?.text && <details><summary>AI가 쓴 것 보기</summary><pre>{shots[casesOf(sc)[0].key].text}</pre></details>}
          </section>
        ))}
      </div>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
