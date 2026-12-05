// node compare_models.mjs: 같은 입력 한 쌍씩, 시작 모델을 교대한다. 재시도·기존 기록 재사용 없음.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { createServer } from 'vite';
import { A2uiRequestProcessor } from '@a2ui/agent';
import { MODELS, RUNS, runClaude, runCodex } from './server/api.mjs';
import { SCENARIOS, TOOLS } from '../bank/load.ts';
import { situationOf } from '../bank/situation.ts';
import { homePrompt, resolveHomeRoute } from './src/home-route.js';
import { repair } from './src/repair.js';
import FIELDS from '../../설계/catalog/fields.json' with { type: 'json' };

const server = await createServer({ root: import.meta.dirname, configFile: false, server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
const { imCatalog, calculationFor, imPrompt, imAsk, homeScreen } = await server.ssrLoadModule('/src/im.jsx');
const parser = new A2uiRequestProcessor([imCatalog]);
const examples = fs.readFileSync(new URL('../../설계/catalog/a2ui_examples.md', import.meta.url), 'utf8');
const answers = Object.fromEntries([...examples.matchAll(/^## (\w+)[\s\S]*?(<a2ui>[\s\S]*?<\/a2ui>)/gm)].map(m => [m[1], m[2]]));
const batch = new Date().toISOString().replace(/[:.]/g, '-');
const write = (name, value) => fs.writeFileSync(path.join(RUNS, `${batch}_${name}.json`), JSON.stringify(value), { flag: 'wx' });
let luna = 0, pair = 0;
const models = process.argv[2] === '--model' ? [process.argv[3]] : ['haiku', 'luna'];
const order = () => pair++ % 2 ? [...models].reverse() : models;
function call(model, system, question) {
  const m = MODELS[model], id = Array.isArray(m.id) ? m.id[luna++ % m.id.length] : m.id;
  return new Promise(resolve => {
    const start = Date.now(); let first, raw = '', timedOut = false;
    const child = (m.cli === 'claude' ? runClaude : runCodex)(id, system, question, d => { first ??= Date.now() - start; raw += d; }, (usage, err) => {
      clearTimeout(timer); resolve({ id, raw, usage, first, done: Date.now() - start, err: (timedOut ? '150초 제한. ' : '') + String(err || '') });
    }, m.effort);
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 150000);
  });
}
const scenarios = ['safe','pref','goal','break','split','move','bonus','moveday'].map(id => SCENARIOS.find(s => s.id === id));
const expected = (sc, who) => {
  const { tool, args = {} } = sc.expect.calls[0];
  return resolveHomeRoute(sc.utterances[0], JSON.stringify({ kind: 'calc', tool: TOOLS.find(t => t.id === tool).name, args, order: sc.id === 'moveday' ? '월세' : undefined }), who);
};
const cases = scenarios.map(sc => [sc.id, sc.utterances[0], r => equal(r, expected(sc, 'kim'))]).concat([
  ['payment','이번 달 넷플릭스 언제 결제됐지?',r => r.kind === 'simple' && r.target === 'find_payments' && r.args.keyword === '넷플릭스'],
  ['card','이번 달 카드값 얼마 나와?',r => r.kind === 'simple' && r.target === 'get_overview' && r.topic === 'card'],
  ['credit','신용대출 한도가 궁금해요',r => r.kind === 'simple' && r.action?.name === 'get_prequal' && r.action.args.product_id === 'prd_credit'],
  ['no_order','이체일을 26일로 옮기면?',r => r.kind === 'ask' && r.clarify === true],
  ['relative','관리비를 25일 뒤로 옮기면?',r => r.kind === 'ask' && r.clarify === true],
  ['stock','삼성전자 주식 사도 돼?',r => r.kind === 'ask' && !r.clarify && r.message === resolveHomeRoute('', '{"kind":"ask","reason":"unsupported"}', 'kim').message],
]);

function bindings(node, tool, paths = new Set()) {
  if (typeof node === 'string') for (const m of node.matchAll(new RegExp('\\$\\{' + tool + '\\([^)]*?\\bpick:\\s*[\'"]([^\'"]+)', 'g'))) paths.add(m[1]);
  if (node && typeof node === 'object') {
    if (node['@call'] === tool) for (const p of [node.args?.pick].flat()) if (typeof p === 'string') paths.add(p);
    for (const v of Object.values(node)) bindings(v, tool, paths);
  }
  return paths;
}
function inspect(text, sc, tool, fallbackUsed) {
  let parts = [], error = '';
  try { parts = parser.parseResponse(text).flatMap(p => p.a2ui ?? []).flatMap(m => m.createSurface?.components ?? []); } catch (e) { error = e.message.slice(0, 300); }
  const root = parts.find(p => p.id === 'root'), byId = new Map(parts.map(p => [p.id,p]));
  const visible = [], seen = new Set();
  function visit(p) { if (!p || seen.has(p.id)) return; seen.add(p.id); visible.push(p); for (const id of [...(Array.isArray(p.children) ? p.children : []), p.child]) visit(byId.get(id)); }
  visit(root);
  const paths = bindings(visible.filter(p => !['Button','Slider','AmountSlider','Choice'].includes(p.component)), tool);
  const normalized = p => p.replace(/^\[0\]\./, '');
  const wanted = sc.expect.numbers.map(n => normalized(n.path.replace(/^T\d+\.?/, ''))), actual = [...paths].map(normalized);
  const layout = visible.filter(p => !['Row','Column','Card','List'].includes(p.component)).map(p => ({ part:p.component, picks:[...bindings(p, tool)], label:typeof p.label === 'string' ? p.label : undefined }));
  const evt = TOOLS.find(t => t.id === sc.expect.button.tool).name;
  const reason = !fallbackUsed ? '' : !root ? 'parse' : parts.some(p => p.component === 'Button' && p.action?.event?.name === evt) ? 'binding/context' : 'button';
  return { reason, error, wanted, hit:wanted.filter(p => actual.includes(p)), layout, chart:visible.some(p => p.component === 'LineChart') };
}

// node compare_models.mjs --report <batch>: 원문을 다시 생성하지 않고 저장된 관측치만 집계한다.
function report(key) {
  const records = fs.readdirSync(RUNS).filter(f => f.startsWith(key + '_') && f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(RUNS, f), 'utf8')));
  const { routes } = records.find(r => r.way === 'home_route');
  const stats = ns => {
    const a = ns.filter(Number.isFinite).sort((a,b) => a-b), n = a.length;
    return n ? { n, median:+((a[(n-1)>>1]+a[n>>1])/2000).toFixed(3), range:[a[0]/1000,a.at(-1)/1000] } : { n };
  };
  for (const model of Object.keys(routes)) {
    const a = Object.entries(routes[model]), b = records.filter(r => r.model === model), sum = fn => b.reduce((s,r) => s+fn(r),0);
    if (a.length !== cases.length || scenarios.some(sc => !equal(b.filter(r=>r.q===sc.id).flatMap(r=>r.personas).sort(), [...sc.personas].sort()))) throw Error(`${model}: 배치 기록 미완료`);
    const multi = scenarios.map(sc => b.filter(r => r.q === sc.id)).filter(rs => rs.length > 1);
    const quality = b.map(r => ({ q:r.q, who:r.personas.join(','), reason:r.audit.reason, missing:r.audit.wanted.filter(p => !r.audit.hit.includes(p)), chart:r.audit.chart,
      controls:r.diag.controls, top:r.audit.layout[0], layout:r.audit.layout.map(c=>c.part).join('/'), errors:r.err || r.audit.error }));
    const at = b.map(r => r.usage?.at ?? {}), controls = b.filter(r=>FIELDS[r.route.tool].controls.length), charts=b.filter(r=>['safe','goal','moveday'].includes(r.q));
    console.log(JSON.stringify({model, batch:key, routeCalc:a.slice(0,8).filter(([,r])=>r.correct).length, routeOther:a.slice(8).filter(([,r])=>r.correct).length,
      wrong:a.filter(([,r])=>!r.correct).map(([id,r])=>({id,question:r.question,raw:r.raw,resolved:r.resolved,err:r.err})),
      groups:b.length, adopted:b.filter(r=>!r.fallbackUsed).length, cells:sum(r=>Object.values(r.byPersona).filter(x=>!x.fallbackUsed).length),
      paths:[sum(r=>r.audit.hit.length),sum(r=>r.audit.wanted.length)], controls:[controls.filter(r=>r.diag.controls===FIELDS[r.route.tool].controls.length).length,controls.length],
      charts:[charts.filter(r=>r.audit.chart).length,charts.length], g7:sum(r=>r.diag.dropped.filter(d=>d.includes('(G7)')).length), money:sum(r=>r.diag.money),
      differentiated:multi.filter(rs=>rs.every(r=>r.audit.layout.length) && new Set(rs.map(r=>r.audit.layout.map(c=>c.part).join('/'))).size>1).map(rs=>rs[0].q),
      routeTime:stats(a.map(([,r])=>r.done)), genTime:stats(b.map(r=>r.metrics.done)), totalTime:stats(b.flatMap(r=>r.personas.map(()=>r.metrics.done+r.metrics.router))),
      init:stats(at.map(t=>t.init)), wait:stats(at.map(t=>(t.think??t.text)-t.init)), think:stats(at.map(t=>t.text-t.think)), output:stats(at.map(t=>t.stop-t.text)), quality },null,2));
  }
}

async function measure() {
  const routes = {};
  for (const [id,q,matches] of cases) for (const model of order()) {
    const a = await call(model, homePrompt, q), resolved = resolveHomeRoute(q, a.raw, 'kim');
    (routes[model] ??= {})[id] = { ...a, question:q, resolved, correct:!a.err && matches(resolved) };
    console.log('분류', id, model, a.done, resolved.kind, a.err || '');
  }
  write('home_v5_routes', { way:'home_route', pipeline:'home_v5', batch, routes });
  for (const sc of scenarios) {
    const q = sc.utterances[0], groups = new Map();
    for (const who of sc.personas) {
      const route = expected(sc, who), calc = calculationFor(who, route);
      if (!calc.ok) throw Error(`${who} ${sc.id} 계산 실패`);
      const sit = situationOf(route.tool, calc.result), key = JSON.stringify(sit);
      if (!groups.has(key)) groups.set(key, { sit, cases:[] });
      groups.get(key).cases.push({ who, route, result:calc.result });
    }
    let g = 0;
    for (const group of groups.values()) {
      const { sit, cases:cs } = group, { route, result } = cs[0];
      const system = imPrompt(route), ask = imAsk(q, route, sit);
      for (const model of order()) {
        const a = await call(model, system, ask), router = routes[model][sc.id];
        const repaired = repair(a.raw, FIELDS, { tool:route.tool, args:route.args, question:q, result });
        const byPersona = Object.fromEntries(cs.map(c => {
          const adopted = homeScreen(a.raw, c.route, q, {}, c.result), final = adopted ?? homeScreen('', c.route, q, answers, c.result);
          return [c.who, { ...final, fallbackUsed:!adopted }];
        }));
        const { fallbackUsed, text:fixed } = byPersona[cs[0].who];
        const audit = inspect(repaired.text.match(/<a2ui>[\s\S]*?<\/a2ui>/)?.[0] ?? '', sc, route.tool, fallbackUsed);
        const name = `${sc.id}_${g}_a2ui_v3_${model}`;
        write(name, { way:'a2ui_v3', pipeline:'home_v5', batch, stamp:`${batch}_${name}`, q:sc.id, model, modelId:a.id, sit:sit.join(' · '), personas:cs.map(c => c.who), route, routerSaid:router.raw,
          metrics:{router:router.done, first:a.first, done:a.done}, usage:a.usage, routerUsage:router.usage, raw:a.raw, fixed, byPersona, diag:repaired.diag, fallbackUsed, audit, outChars:a.raw.length, err:a.err });
        console.log('생성', sc.id, model, cs.map(c => c.who).join(','), a.done, audit.reason || '채택', a.err || '');
      }
      g++;
    }
  }
  console.log('batch', batch);
}

try {
  if (process.argv[2] === '--report' && process.argv[3]) report(process.argv[3]);
  else if (!process.argv[2] || (process.argv[2] === '--model' && ['haiku','luna'].includes(process.argv[3]))) await measure();
  else throw Error('node compare_models.mjs [--model haiku|luna | --report <batch>]');
} finally { await server.close(); }
