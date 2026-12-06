// node compare_models.mjs [--model haiku|luna] [--all]: 같은 입력 한 쌍씩, 시작 모델을 교대한다. 재시도·기존 기록 재사용 없음.
// --all은 시나리오 22개(계산 16 + 간단한 조회 6)와 경계 질문 4개를 모두 돈다. 기본은 계산 8개와 분류 질문 6개.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { createServer } from 'vite';
import { A2uiRequestProcessor } from '@a2ui/agent';
import { MODELS, RUNS, runClaude, runCodex } from './server/api.mjs';
import { SCENARIOS, TOOLS } from '../bank/load.ts';
import { situationOf } from '../bank/situation.ts';
import { homeBank, homePrompt, lookupHome, resolveHomeRoute } from './src/home-route.js';
import { repair } from './src/repair.js';
import FIELDS from '../../설계/catalog/fields.json' with { type: 'json' };

const server = await createServer({ root: import.meta.dirname, configFile: false, server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
const { imCatalog, calculationFor, imPrompt, imAsk, homeScreen, formatWon, formatDay, seriesOf } = await server.ssrLoadModule('/src/im.jsx');
const parser = new A2uiRequestProcessor([imCatalog]);
const examples = fs.readFileSync(new URL('../../설계/catalog/a2ui_examples.md', import.meta.url), 'utf8');
const answers = Object.fromEntries([...examples.matchAll(/^## (\w+)[\s\S]*?(<a2ui>[\s\S]*?<\/a2ui>)/gm)].map(m => [m[1], m[2]]));
// --into <batch> --only <id,id>: 그 배치의 분류 기록은 그대로 두고 지정한 계산 시나리오의 화면만 다시 생성해 바꿔 넣는다
const opt = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const INTO = opt('--into'), ONLY = opt('--only')?.split(',');
const batch = INTO ?? new Date().toISOString().replace(/[:.]/g, '-');
const pipeline = 'home_v7';
const write = (name, value) => fs.writeFileSync(path.join(RUNS, `${batch}_${name}.json`), JSON.stringify(value), { flag: INTO ? 'w' : 'wx' });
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
// 기본은 계산 8개. --all이면 계산 16개 + 간단한 조회 6개 + 경계 4개를 모두 분류하고, 계산은 화면까지, 조회는 앱 조회 답까지 만든다
const routesFile = () => fs.readdirSync(RUNS).find(f => f.startsWith(batch + '_') && f.endsWith('_routes.json'));
const ALL = process.argv.includes('--all') || (!!INTO && JSON.parse(fs.readFileSync(path.join(RUNS, routesFile()), 'utf8')).all);
const LOOKUPS = ['find_payments', 'get_overview'], toolOf = sc => TOOLS.find(t => t.id === sc.expect.calls[0].tool).name;
const expected = (sc, who) => {
  const { args = {} } = sc.expect.calls[0];
  return resolveHomeRoute(sc.utterances[0], JSON.stringify({ kind: 'calc', tool: toolOf(sc), args, order: sc.id === 'moveday' ? '월세' : undefined }), who);
};
// 조회 정답: 고른 조회 도구와 인자(가맹점·조회 항목)가 맞고, 앱이 여는 메뉴가 시나리오의 버튼 화면과 같다. get_overview 시나리오 id는 조회 항목(topic) 이름과 같다
const simpleOk = sc => r => {
  const { args = {} } = sc.expect.calls[0], screen = sc.expect.button?.with?.screen_id;
  if (r.kind !== 'simple' || r.target !== toolOf(sc) || (args.keyword ? r.args?.keyword !== args.keyword : r.topic !== sc.id)) return false;
  return !screen || lookupHome(r, homeBank.kim, { won: formatWon, day: formatDay }).action?.args?.screen_id === screen;
};
const EDGES = [
  ['credit','신용대출 한도가 궁금해요',r => r.kind === 'simple' && r.action?.name === 'get_prequal' && r.action.args.product_id === 'prd_credit'],
  ['no_order','이체일을 26일로 옮기면?',r => r.kind === 'ask' && r.clarify === true],
  ['relative','관리비를 25일 뒤로 옮기면?',r => r.kind === 'ask' && r.clarify === true],
  ['stock','삼성전자 주식 사도 돼?',r => r.kind === 'ask' && !r.clarify && r.message === resolveHomeRoute('', '{"kind":"ask","reason":"unsupported"}', 'kim').message],
];
function plan(all) {
  const calc = all ? SCENARIOS.filter(sc => !LOOKUPS.includes(toolOf(sc))) : ['safe','pref','goal','break','split','move','bonus','moveday'].map(id => SCENARIOS.find(s => s.id === id));
  const simple = all ? SCENARIOS.filter(sc => LOOKUPS.includes(toolOf(sc))) : [];
  const edges = all ? EDGES : [['payment','이번 달 넷플릭스 언제 결제됐지?',simpleOk(SCENARIOS.find(s => s.id === 'pay'))], ['card','이번 달 카드값 얼마 나와?',simpleOk(SCENARIOS.find(s => s.id === 'card'))], ...EDGES];
  const cases = [...calc.map(sc => [sc.id, sc.utterances[0], r => equal(r, expected(sc, 'kim'))]), ...simple.map(sc => [sc.id, sc.utterances[0], simpleOk(sc)]), ...edges];
  return { calc, simple, cases };
}
const { calc: scenarios, simple: simples, cases } = plan(ALL);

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
  const layout = visible.filter(p => !['Row','Column','Card','List'].includes(p.component)).map(p => ({ part:p.component, picks:[...bindings(p, tool)], label:typeof p.label === 'string' ? p.label : undefined, tone:p.tone, tones:p.tones }));
  const evt = TOOLS.find(t => t.id === sc.expect.button.tool).name;
  const reason = !fallbackUsed ? '' : !root ? 'parse' : parts.some(p => p.component === 'Button' && p.action?.event?.name === evt) ? 'binding/context' : 'button';
  return { reason, error, wanted, hit:wanted.filter(p => actual.includes(p)), layout, chart:visible.some(p => p.component === 'LineChart') };
}

// node compare_models.mjs --report <batch>: 원문을 다시 생성하지 않고 저장된 관측치만 집계한다.
function visual(layouts, includeTones) {
  const visualParts = new Set(['Callout','Progress','Share','Timeline','Compare','KeyValue','Bars','LineChart','Checklist','Notes','Waterfall','Steps','Todo']);
  const first = {}, tones = {}, kinds = new Set(); let unique = 0, manyStats = 0, duplicateShares = 0;
  for (const layout of layouts) {
    const top = layout[0]?.part ?? '파싱 실패'; first[top] = (first[top] ?? 0) + 1;
    const parts = layout.map(p => p.part), distinct = new Set(parts.filter(p => visualParts.has(p)));
    distinct.forEach(p => kinds.add(p)); unique += distinct.size;
    manyStats += parts.filter(p => p === 'Stat').length >= 3; duplicateShares += parts.filter(p => p === 'Share').length > 1;
    for (const color of new Set(layout.flatMap(p => [p.tone,...(Array.isArray(p.tones) ? p.tones : [])]).filter(t => typeof t === 'string'))) tones[color] = (tones[color] ?? 0) + 1;
  }
  return {screens:layouts.length, kinds:[...kinds].sort(), uniquePerScreen: +(unique/layouts.length).toFixed(2), first, manyStats, duplicateShares, ...(includeTones ? {tones} : {})};
}
function report(key) {
  const records = fs.readdirSync(RUNS).filter(f => f.startsWith(key + '_') && f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(RUNS, f), 'utf8')));
  const meta = records.find(r => r.way === 'home_route'), { routes } = meta, { calc: scenarios, simple: simples, cases } = plan(!!meta.all);
  const calcIds = scenarios.map(sc => sc.id), simpleIds = simples.map(sc => sc.id);
  const stats = ns => {
    const a = ns.filter(Number.isFinite).sort((a,b) => a-b), n = a.length;
    return n ? { n, median:+((a[(n-1)>>1]+a[n>>1])/2000).toFixed(3), range:[a[0]/1000,a.at(-1)/1000] } : { n };
  };
  for (const model of Object.keys(routes)) {
    const a = Object.entries(routes[model]), b = records.filter(r => r.model === model && r.way === 'a2ui_v3'), s = records.filter(r => r.model === model && r.way === 'home_simple'), sum = fn => b.reduce((s,r) => s+fn(r),0);
    if (a.length !== cases.length || simples.some(sc => !s.some(r => r.q === sc.id)) || scenarios.some(sc => !equal(b.filter(r=>r.q===sc.id).flatMap(r=>r.personas).sort(), [...sc.personas].sort()))) throw Error(`${model}: 배치 기록 미완료`);
    const multi = scenarios.map(sc => b.filter(r => r.q === sc.id)).filter(rs => rs.length > 1);
    const quality = b.map(r => ({ q:r.q, who:r.personas.join(','), reason:r.audit.reason, missing:r.audit.wanted.filter(p => !r.audit.hit.includes(p)), chart:r.audit.chart,
      controls:r.diag.controls, top:r.audit.layout[0], layout:r.audit.layout.map(c=>c.part).join('/'), errors:r.err || r.audit.error }));
    const at = b.map(r => r.usage?.at ?? {}), controls = b.filter(r=>FIELDS[r.route.tool].controls.length), charts=b.filter(r=>seriesOf(FIELDS[r.route.tool]).length); // 시간에 따른 잔액을 주는 계산
    const simpleCells = s.flatMap(r => Object.values(r.byPersona));
    const right = ids => a.filter(([id,r]) => ids.includes(id) && r.correct).length + '/' + a.filter(([id]) => ids.includes(id)).length;
    // 최종 화면은 당시 저장한 고객별 text를 파싱만 한다. 현재의 repair를 과거 기록에 적용하지 않는다.
    const finalLayouts = b.flatMap(r => Object.values(r.byPersona).map(x => inspect(x.text, scenarios.find(s => s.id === r.q), r.route.tool, false).layout));
    console.log(JSON.stringify({model, batch:key, all:!!meta.all, routeCalc:right(calcIds), routeSimple:right(simpleIds), routeOther:right(a.map(([id]) => id).filter(id => !calcIds.includes(id) && !simpleIds.includes(id))), routeTotal:right(a.map(([id]) => id)),
      simple:{scenarios:s.length, cells:simpleCells.length, correct:simpleCells.filter(x => !x.fallbackUsed).length, wrong:s.filter(r => !r.correct).map(r => r.q), time:stats(s.map(r => r.metrics.router))},
      wrong:a.filter(([,r])=>!r.correct).map(([id,r])=>({id,question:r.question,raw:r.raw,resolved:r.resolved,err:r.err})),
      groups:b.length, adopted:b.filter(r=>!r.fallbackUsed).length, cells:sum(r=>Object.values(r.byPersona).filter(x=>!x.fallbackUsed).length),
      generatedVisual:visual(b.map(r=>r.audit.layout),false), finalVisual:visual(finalLayouts,true),
      paths:[sum(r=>r.audit.hit.length),sum(r=>r.audit.wanted.length)], controls:[controls.filter(r=>r.diag.controls===FIELDS[r.route.tool].controls.length).length,controls.length],
      charts:[charts.filter(r=>r.audit.chart).length,charts.length], g7:sum(r=>r.diag.dropped.filter(d=>d.includes('(G7)')).length), money:sum(r=>r.diag.money),
      differentiated:multi.filter(rs=>rs.every(r=>r.audit.layout.length) && new Set(rs.map(r=>r.audit.layout.map(c=>c.part).join('/'))).size>1).map(rs=>rs[0].q),
      routeTime:stats(a.map(([,r])=>r.done)), genTime:stats(b.map(r=>r.metrics.done)), totalTime:stats(b.flatMap(r=>r.personas.map(()=>r.metrics.done+r.metrics.router))),
      init:stats(at.map(t=>t.init)), wait:stats(at.map(t=>(t.think??t.text)-t.init)), think:stats(at.map(t=>t.text-t.think)), output:stats(at.map(t=>t.stop-t.text)), quality },null,2));
  }
}

async function measure() {
  if (INTO) return redo();
  const routes = {};
  for (const [id,q,matches] of cases) for (const model of order()) {
    const a = await call(model, homePrompt, q), resolved = resolveHomeRoute(q, a.raw, 'kim');
    (routes[model] ??= {})[id] = { ...a, question:q, resolved, correct:!a.err && matches(resolved) };
    console.log('분류', id, model, a.done, resolved.kind, a.err || '');
  }
  write(`${pipeline}_routes`, { way:'home_route', pipeline, batch, all:ALL, cases:cases.map(c => c[0]), routes });
  // 간단한 조회: 모델은 분류만 하고, 앱이 고객마다 은행 조회 답과 메뉴 버튼을 만든다
  for (const sc of simples) for (const model of models) {
    const said = routes[model][sc.id], correct = simpleOk(sc);
    const byPersona = Object.fromEntries(sc.personas.map(who => {
      const route = resolveHomeRoute(sc.utterances[0], said.raw, who), ok = !said.err && correct(route);
      const answer = route.kind === 'simple' && route.target ? lookupHome(route, homeBank[who], { won: formatWon, day: formatDay }) : { message: route.message, action: route.action };
      return [who, { ...answer, route, fallbackUsed: !ok }];
    }));
    const name = `${sc.id}_0_home_simple_${model}`;
    write(name, { way:'home_simple', pipeline, batch, stamp:`${batch}_${name}`, q:sc.id, model, modelId:said.id, personas:sc.personas, route:said.resolved, routerSaid:said.raw,
      metrics:{ router:said.done, done:0 }, usage:said.usage, byPersona, correct:said.correct, err:said.err });
    console.log('조회', sc.id, model, said.done, said.correct ? '정답' : '오답');
  }
  await screens(routes, scenarios);
  console.log('batch', batch);
}
async function redo() {
  const { routes } = JSON.parse(fs.readFileSync(path.join(RUNS, routesFile()), 'utf8')), picked = scenarios.filter(sc => ONLY?.includes(sc.id));
  if (!picked.length) throw Error('--only에 이 배치의 계산 시나리오 id를 준다');
  for (const sc of picked) for (const f of fs.readdirSync(RUNS).filter(f => f.startsWith(`${batch}_${sc.id}_`) && f.includes('_a2ui_v3_'))) fs.rmSync(path.join(RUNS, f));
  await screens(routes, picked);
  console.log('batch', batch, '갱신', picked.map(sc => sc.id).join(','));
}
async function screens(routes, scenarios) {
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
        write(name, { way:'a2ui_v3', pipeline, batch, stamp:`${batch}_${name}`, q:sc.id, model, modelId:a.id, sit:sit.join(' · '), personas:cs.map(c => c.who), route, routerSaid:router.raw,
          metrics:{router:router.done, first:a.first, done:a.done}, usage:a.usage, routerUsage:router.usage, raw:a.raw, fixed, byPersona, diag:repaired.diag, fallbackUsed, audit, outChars:a.raw.length, err:a.err });
        console.log('생성', sc.id, model, cs.map(c => c.who).join(','), a.done, audit.reason || '채택', a.err || '');
      }
      g++;
    }
  }
}

try {
  if (process.argv[2] === '--report' && process.argv[3]) report(process.argv[3]);
  else if (!process.argv[2] || process.argv[2] === '--all' || (process.argv[2] === '--model' && ['haiku','luna'].includes(process.argv[3]))) await measure();
  else throw Error('node compare_models.mjs [--model haiku|luna] [--all] | --report <batch>');
} finally { await server.close(); }
