// A2UI 화면 테스트. 질문 12개를 새 부품 목록(설계/catalog/a2ui_catalog.json)으로 그리고 정답과 맞춰 본다.
// 보는 것: ① 손으로 쓴 정답 화면(a2ui_examples.md) ② 모델이 쓴 화면(runs/의 a2ui_v1 기록). 모델 실행은 개발 서버에서만 된다.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ImPane, imPrompt } from './im.jsx';
import { runChecks } from './im-checks.js';
import { SCENARIOS } from '../../bank/load.ts';
import examplesMd from '../../../설계/catalog/a2ui_examples.md?raw';
import STATIC from 'virtual:records'; // 대시보드.html로 묶을 때만 기록이 들어 있다. 개발 서버에서는 null
import './app.css';

const WAY = 'a2ui_v2'; // v2 = 부품 21개(색·모양 선택지)와 자유 구성 지시문. v1 기록은 부품 12개 때 것이라 섞지 않는다
const ANSWERS = Object.fromEntries([...examplesMd.matchAll(/^## (\w+)[\s\S]*?(<a2ui>[\s\S]*?<\/a2ui>)/gm)].map(m => [m[1], m[2]]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJson = u => fetch(u).then(r => r.json());
const sec = ms => (ms == null ? '' : (ms / 1000).toFixed(1) + '초');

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

function App() {
  const [models, setModels] = useState([]), [runs, setRuns] = useState(null), [src, setSrc] = useState('answer');
  const [shots, setShots] = useState({}), [busy, setBusy] = useState(''), [nth, setNth] = useState(0); // nth = 몇 번째 전 실행을 볼지
  const apis = useRef({});
  const patch = (id, p) => setShots(s => ({ ...s, [id]: { ...s[id], ...p } }));
  const loadRuns = async () => setRuns((STATIC?.runs ?? await getJson('/api/runs')).filter(r => r.way === WAY && !(r.err && !r.outChars)));
  useEffect(() => { (async () => setModels(STATIC?.models ?? await getJson('/api/models')))(); loadRuns(); }, []);
  const latest = (q, model) => runs.filter(r => r.q === q && r.model === model).sort((a, b) => b.stamp.localeCompare(a.stamp))[nth];
  const rounds = src === 'answer' || !runs ? 0 : Math.max(0, ...SCENARIOS.map(sc => runs.filter(r => r.q === sc.id && r.model === src).length));

  // 다 써진 글자를 칸에 넣고, 자리 잡으면 검사한다
  async function show(sc, text, extra = {}) {
    patch(sc.id, { text, streaming: false, checks: null, runId: Math.random(), ...extra });
    await sleep(500);
    const checks = text ? await runChecks(apis.current[sc.id], sc) : null;
    patch(sc.id, { checks, runId: Math.random() }); // 검사가 옮긴 슬라이더를 처음 모습으로 되돌린다
    return checks;
  }
  useEffect(() => {
    if (busy || !runs) return; // 기록을 다 읽은 뒤 한 번만 그린다. 두 번 그리면 검사가 서로의 화면을 건드린다
    SCENARIOS.forEach(async sc => {
      if (src === 'answer') return show(sc, ANSWERS[sc.id] ?? '');
      const rec = latest(sc.id, src);
      if (!rec) return patch(sc.id, { text: '', checks: null, runId: Math.random(), ms: null, err: '' });
      const full = STATIC ? rec : await getJson('/api/runs/' + rec.file);
      show(sc, full.raw, { ms: full.metrics.done, err: full.err });
    });
  }, [src, runs, nth]);

  // 모델에게 질문 12개를 하나씩 시킨다. 동시에 돌리면 서로 느려진다
  async function generate(model = src, ids = SCENARIOS.map(s => s.id)) {
    setSrc(model); setNth(0);
    for (const sc of SCENARIOS.filter(s => ids.includes(s.id))) {
      setBusy(`${sc.id} 생성 중`);
      const chunks = [], m = {}, t0 = performance.now(), now = () => Math.round(performance.now() - t0);
      let text = '';
      patch(sc.id, { text: '', streaming: true, checks: null, runId: Math.random(), ms: null, err: '' });
      const end = await live(model, imPrompt(), sc.utterances[0], d => { m.first ??= now(); text += d; chunks.push({ t: now(), d }); patch(sc.id, { text }); });
      m.done = now();
      patch(sc.id, { streaming: false, ms: m.done, err: end.err });
      await sleep(500);
      const checks = text ? await runChecks(apis.current[sc.id], sc) : [];
      patch(sc.id, { checks, runId: Math.random() });
      await fetch('/api/save', { method: 'POST', body: JSON.stringify({ stamp: new Date().toLocaleString('sv-SE').replace(/[: ]/g, '-') + '-' + String(Date.now() % 1000).padStart(3, '0'),
        q: sc.id, way: WAY, model, metrics: m, checks, usage: end.usage, outChars: text.length, err: end.err, chunks, raw: text }) });
    }
    setBusy(''); await loadRuns();
  }
  useEffect(() => { window.generate = generate; window.showText = (id, text) => show(SCENARIOS.find(s => s.id === id), text); window.panes = apis.current; }); // 콘솔에서 손으로 쓴 화면을 넣어 본다

  const all = Object.values(shots).flatMap(s => s.checks ?? []), pass = all.filter(c => c.pass).length;
  const tabs = [{ key: 'answer', label: '정답 화면' }, ...models.filter(m => !STATIC || runs?.some(r => r.model === m.key))];
  return (
    <div className="page">
      <p className="k">iM뱅크 홈 대화 · A2UI 화면 테스트{STATIC && ` · ${STATIC.built}에 묶음`}</p>
      <h1>질문 {SCENARIOS.length}개를 A2UI 부품으로 그린 화면 · 검사 {pass}/{all.length} 통과</h1>
      <div className="bar">
        <div className="seg" role="group" aria-label="누가 쓴 화면">{tabs.map(t => <button key={t.key} type="button" aria-pressed={src === t.key} disabled={!!busy} onClick={() => { setSrc(t.key); setNth(0); }}>{t.label}</button>)}</div>
        {rounds > 1 && <div className="seg" role="group" aria-label="몇 번째 실행">{Array.from({ length: Math.min(rounds, 5) }, (_, i) => <button key={i} type="button" aria-pressed={nth === i} disabled={!!busy} onClick={() => setNth(i)}>{i ? i + '번 전' : '가장 최근'}</button>)}</div>}
        {!STATIC && src !== 'answer' && <button type="button" className="go" disabled={!!busy} onClick={() => generate()}>이 모델로 {SCENARIOS.length}개 생성</button>}
        <span className="busy" aria-live="polite">{busy}</span>
      </div>
      <div className="shots">
        {SCENARIOS.map(sc => {
          const s = shots[sc.id] ?? {}, bad = s.checks?.filter(c => !c.pass).length;
          return (
            <section key={sc.id} className="shot" data-id={sc.id}>
              <p className="say">{sc.utterances[0]}</p>
              <p className={'verdict' + (bad ? ' no' : '')}>{!s.text && !s.streaming ? '기록 없음' : !s.checks ? '검사 중' : bad ? `✕ ${bad}개 실패` : `✓ ${s.checks.length}개 통과`}{s.ms != null && ` · ${sec(s.ms)}`}</p>
              <div className="phone">{(s.text || s.streaming) && <ImPane key={s.runId} text={s.text} streaming={!!s.streaming} register={api => { apis.current[sc.id] = api; }} />}</div>
              {s.err && <p className="crash">{s.err}</p>}
              {s.checks && <ul className="checks">{s.checks.map(c => <li key={c.label} className={c.pass ? 'ok' : 'no'}><b>{c.pass ? '✓' : '✕'} {c.label}</b><span>{c.note}</span></li>)}</ul>}
              {s.text && <details><summary>AI가 쓴 것 보기</summary><pre>{s.text}</pre></details>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
