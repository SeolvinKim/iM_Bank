import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { makeTools, bankSelfTest } from './bank.js';
import { QUESTIONS, WAYS, LIBRARY, systemPrompt } from './ways.js';
import { runChecks } from './checks.js';
import { OpenUIPane, PickPane, HtmlPane } from './panes.jsx';
import { A2uiPane } from './a2ui.jsx';
import './app.css';

const PANES = { pick: PickPane, openui: OpenUIPane, lite: OpenUIPane, a2ui: A2uiPane, html: HtmlPane };
const WAY_KEYS = Object.keys(WAYS);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sec = ms => (ms == null ? '–' : (ms / 1000).toFixed(1) + '초');
const median = a => { const s = a.filter(v => v != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const blank = () => ({ text: '', streaming: false, status: 'idle', metrics: {}, checks: null, usage: null, err: '', tools: null, runId: 0 });

// 구독 도구를 불러 글자가 오는 대로 onChunk에 넘긴다
async function live(model, system, user, onChunk) {
  const res = await fetch('/api/run', { method: 'POST', body: JSON.stringify({ model, system, user }) });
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
// 저장해 둔 글자 흐름을 실제 시간 간격대로 다시 흘린다
async function replay(chunks, onChunk) {
  const t0 = performance.now();
  for (const c of chunks) { const w = c.t - (performance.now() - t0); if (w > 0) await sleep(w); onChunk(c.d); }
}

function App() {
  const [models, setModels] = useState([]), [q, setQ] = useState('goal'), [model, setModel] = useState('haiku');
  const [panes, setPanes] = useState(() => Object.fromEntries(WAY_KEYS.map(w => [w, blank()])));
  const [busy, setBusy] = useState(''), [runs, setRuns] = useState([]);
  const apis = useRef({});
  const patch = (way, p) => setPanes(s => ({ ...s, [way]: { ...s[way], ...p } }));
  const loadRuns = () => fetch('/api/runs').then(r => r.json()).then(setRuns);
  useEffect(() => { fetch('/api/models').then(r => r.json()).then(setModels); loadRuns(); }, []);

  async function runOne(way, qKey, modelKey, rec) {
    const Q = QUESTIONS[qKey], log = [], tools = makeTools(log), m = {}, chunks = [];
    let text = '', ticking = false;
    patch(way, { ...blank(), streaming: true, status: 'run', tools, runId: performance.now(), q: qKey, model: modelKey, replayed: !!rec });
    await sleep(60); // 칸이 새로 뜰 시간
    const t0 = performance.now(), now = () => Math.round(performance.now() - t0);
    const watch = setInterval(async () => { // 0.1초마다 화면을 들여다본다
      const api = apis.current[way];
      if (!api || ticking) return;
      ticking = true;
      const s = await api.snapshot();
      ticking = false;
      if (s && m.paint == null && s.textLen > 0 && s.h > 20) m.paint = now();
      if (s && m.touch == null && api.live() && s.sliders + s.buttons > 0) m.touch = now();
      if (m.done == null) m.elapsed = now();
      patch(way, { metrics: { ...m } });
    }, 100);
    const onChunk = d => { if (m.first == null) m.first = now(); text += d; chunks.push({ t: now(), d }); patch(way, { text }); };
    const end = rec ? (await replay(rec.chunks, onChunk), { usage: rec.usage, err: rec.err }) : await live(modelKey, systemPrompt(way), Q.text, onChunk);
    m.done = now();
    patch(way, { streaming: false });
    // 마지막 화면이 자리 잡을 시간. HTML 칸은 스크립트가 든 문서를 새로 읽어야 해서 살아날 때까지 최대 3초 기다린다
    for (let i = 0; i < 30 && (i < 10 || (way === 'html' && !apis.current[way]?.live())); i++) await sleep(100);
    await sleep(300);
    clearInterval(watch);
    while (ticking) await sleep(20);
    delete m.elapsed;
    const checks = await runChecks(apis.current[way], log, Q);
    patch(way, { status: 'done', metrics: { ...m }, checks, usage: end.usage, err: end.err });
    const out = { stamp: new Date().toLocaleString('sv-SE').replace(/[: ]/g, '-') + '-' + String(Date.now() % 1000).padStart(3, '0'),
      q: qKey, way, model: modelKey, metrics: m, checks, usage: end.usage, outChars: text.length, err: end.err, chunks, raw: text };
    if (!rec) await fetch('/api/save', { method: 'POST', body: JSON.stringify(out) });
    return out;
  }

  // 한 번에 하나씩 돌린다. 동시에 돌리면 서로 느려진다
  async function runLive(qs = [q], ms = [model], ways = WAY_KEYS, reps = 1) {
    let n = 0; const total = qs.length * ms.length * ways.length * reps;
    for (let r = 0; r < reps; r++) for (const qk of qs) for (const mk of ms) {
      setQ(qk); setModel(mk);
      setPanes(Object.fromEntries(WAY_KEYS.map(w => [w, blank()])));
      for (const w of ways) { setBusy(`실행 중 ${++n}/${total}`); await runOne(w, qk, mk); }
    }
    setBusy(''); await loadRuns();
  }
  // 저장된 기록을 세 칸에서 동시에 다시 흘린다. 구독 사용량을 쓰지 않는다
  async function replayAll() {
    setBusy('다시 보는 중');
    await Promise.all(WAY_KEYS.map(async w => {
      const last = runs.filter(r => r.q === q && r.model === model && r.way === w).sort((a, b) => a.stamp.localeCompare(b.stamp)).at(-1);
      if (!last) return patch(w, blank());
      return runOne(w, q, model, await fetch('/api/runs/' + last.file).then(r => r.json()));
    }));
    setBusy('');
  }
  useEffect(() => { window.runBatch = (o = {}) => runLive(o.qs ?? Object.keys(QUESTIONS), o.models ?? models.map(m => m.key), o.ways ?? WAY_KEYS, o.reps ?? 3); window.bankSelfTest = bankSelfTest;
    // 손으로 쓴 화면 코드를 한 칸에 흘려 검사만 해 본다(모델을 부르지 않는다)
    window.replayText = (way, qKey, text) => runOne(way, qKey, 'haiku', { chunks: text.match(/[\s\S]{1,40}/g).map((d, i) => ({ t: i * 20, d })), usage: null, err: '' }); });

  const mine = runs.filter(r => r.q === q && !(r.err && !r.outChars)); // 사용 한도 등으로 모델이 한 글자도 못 쓴 실행은 뺀다
  return (
    <div className="page">
      <p className="k">iM뱅크 홈 대화 · 생성 UI 방식 비교</p>
      <h1>같은 질문, 세 방식. 화면이 만들어지는 모습과 시간</h1>
      <div className="bar">
        <div className="seg" role="group" aria-label="질문">{Object.entries(QUESTIONS).map(([k, v]) => <button key={k} type="button" aria-pressed={q === k} disabled={!!busy} onClick={() => setQ(k)}>{v.label}</button>)}</div>
        <div className="seg" role="group" aria-label="모델">{models.map(m => <button key={m.key} type="button" aria-pressed={model === m.key} disabled={!!busy} onClick={() => setModel(m.key)}>{m.label}</button>)}</div>
        <button type="button" className="go" disabled={!!busy} onClick={() => runLive()}>실행</button>
        <button type="button" className="go ghost" disabled={!!busy || !mine.some(r => r.model === model)} onClick={replayAll}>저장된 기록 다시 보기</button>
        <span className="busy" aria-live="polite">{busy}</span>
      </div>
      <p className="say">{QUESTIONS[q].text}</p>

      <div className="cols">
        {WAY_KEYS.map(w => {
          const p = panes[w], Pane = PANES[w], m = p.metrics;
          return (
            <section key={w} className="col" data-way={w} data-status={p.status}>
              <h2>{WAYS[w].label}</h2><p className="sub">{WAYS[w].sub}</p>
              <dl className="times">
                <div><dt>첫 조각</dt><dd>{sec(m.paint)}</dd></div>
                <div><dt>만질 수 있음</dt><dd>{sec(m.touch)}</dd></div>
                <div><dt>완성</dt><dd>{m.done != null ? sec(m.done) : m.elapsed != null ? sec(m.elapsed) : '–'}</dd></div>
                <div><dt>출력</dt><dd>{p.usage?.out != null ? p.usage.out + '토큰' : p.text ? p.text.length + '자' : '–'}</dd></div>
              </dl>
              <div className="phone">{p.tools && <Pane key={p.runId} text={p.text} streaming={p.streaming} tools={p.tools} library={LIBRARY[w]} register={api => { apis.current[w] = api; }} />}</div>
              {p.err && <p className="crash">{p.err}</p>}
              {p.checks && <ul className="checks">{p.checks.map(c => <li key={c.k} className={c.pass ? 'ok' : 'no'}><b>{c.pass ? '✓' : '✕'} {c.label}</b><span>{c.note}</span></li>)}</ul>}
              {p.text && <details><summary>AI가 쓴 것 보기</summary><pre>{p.text}</pre></details>}
            </section>
          );
        })}
      </div>

      <h2 className="sec">저장된 결과: {QUESTIONS[q].label}</h2>
      <Results runs={mine} models={models} />
    </div>
  );
}

// 방식 × 모델별 가운데 값. 막대 = 완성까지, ● 첫 조각, ◆ 만질 수 있음
function Results({ runs, models }) {
  const rows = WAY_KEYS.flatMap(w => models.map(m => {
    const rs = runs.filter(r => r.way === w && r.model === m.key);
    return rs.length && { w, m, n: rs.length, paint: median(rs.map(r => r.metrics.paint)), touch: median(rs.map(r => r.metrics.touch)), done: median(rs.map(r => r.metrics.done)),
      out: median(rs.map(r => r.usage?.out)), pass: rs.reduce((a, r) => a + r.checks.filter(c => c.pass).length, 0), all: rs.reduce((a, r) => a + r.checks.length, 0) };
  })).filter(Boolean);
  if (!rows.length) return <p className="sub">아직 저장된 기록이 없다. 위에서 실행하면 여기에 쌓인다.</p>;
  const max = Math.max(...rows.map(r => r.done)), x = v => (v / max) * 100 + '%';
  return (
    <table className="res">
      <thead><tr><th>방식</th><th>모델</th><th>첫 조각</th><th>만질 수 있음</th><th>완성</th><th className="tl">0초 ~ {sec(max)}</th><th>검사 통과</th><th>출력 토큰</th><th>횟수</th></tr></thead>
      <tbody>{rows.map(r => (
        <tr key={r.w + r.m.key}><th>{WAYS[r.w].label}</th><td>{r.m.label}</td><td>{sec(r.paint)}</td><td>{sec(r.touch)}</td><td>{sec(r.done)}</td>
          <td className="tl"><div className="track" title={`첫 조각 ${sec(r.paint)}, 만질 수 있음 ${sec(r.touch)}, 완성 ${sec(r.done)}`}><i style={{ width: x(r.done) }} />
            {r.paint != null && <b className="p" style={{ left: x(r.paint) }} />}{r.touch != null && <b className="t" style={{ left: x(r.touch) }} />}</div></td>
          <td>{r.pass}/{r.all}</td><td>{r.out ?? '–'}</td><td>{r.n}</td></tr>))}</tbody>
      <caption>가운데 값. 막대 끝 = 완성, ● 첫 조각, ◆ 만질 수 있음</caption>
    </table>
  );
}

createRoot(document.getElementById('root')).render(<App />);
