// 설계/catalog/a2ui_catalog.json 검사. A2UI가 읽는지, 은행 함수 인자가 tools.json과 같은지,
// a2ui_examples.md의 화면 22개가 scenarios.json의 정답(쓰는 도구, 버튼, 부품 개수)에 맞는지 본다.
import fs from 'node:fs';
import path from 'node:path';
import { CatalogConfig, A2uiRequestProcessor } from '@a2ui/agent';
import { repair } from './src/repair.js';

const DIR = path.resolve(import.meta.dirname, '../../설계/catalog');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const doc = JSON.parse(read('a2ui_catalog.json')), tools = JSON.parse(read('tools.json')).tools, scenarios = JSON.parse(read('scenarios.json')).scenarios;
const fields = JSON.parse(read('fields.json'));
const fails = [], ok = (c, m) => c || fails.push(m);
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

const processor = new A2uiRequestProcessor([CatalogConfig.fromPath(path.join(DIR, 'a2ui_catalog.json')).transformedCatalog]);

for (const t of tools.filter(t => t.call === 'model')) {
  const f = doc.functions[t.name]?.properties.args;
  ok(f, '은행 함수 없음: ' + t.name);
  if (!f) continue;
  ok(same(Object.keys(f.properties), ['pick', ...Object.keys(t.inputSchema.properties)]), t.name + ' 인자가 tools.json과 다르다');
  ok(same(f.required, ['pick', ...(t.inputSchema.required ?? [])]), t.name + ' 필수 인자가 tools.json과 다르다');
}
for (const t of tools.filter(t => t.call === 'button')) ok(doc.instructions.includes(t.name + '('), '지시문에 버튼 없음: ' + t.name);

const examples = Object.fromEntries([...read('a2ui_examples.md').matchAll(/^## (\w+)[\s\S]*?(<a2ui>[\s\S]*?<\/a2ui>)/gm)].map(m => [m[1], m[2]]));
const nameOf = Object.fromEntries(tools.map(t => [t.id, t.name]));
const walk = (o, f) => { if (o && typeof o === 'object') { f(o); Object.values(o).forEach(v => walk(v, f)); } };
const inRange = (v, r) => !r || (v >= r[0] && (r[1] > 0 || v === 0)); // 최소 개수만 본다. 넣지 말라고 한 것(최대 0)만 막는다
const VIS = ['LineChart', 'Bars', 'Share', 'Progress', 'Timeline', 'Compare', 'Waterfall'];
for (const s of scenarios) {
  const text = examples[s.id];
  if (!ok(text, '예시 화면 없음: ' + s.id)) continue;
  let msgs;
  try { msgs = processor.parseResponse(text).flatMap(p => p.a2ui ?? []); } catch (e) { ok(false, s.id + ' A2UI 형식 오류: ' + e.message.slice(0, 300)); continue; }
  if (/,\s*\?\w+\(/.test(text)) {
    try { processor.parseResponse(repair(text, fields, { tool: nameOf[s.tools[0]], args: s.expect.calls[0].args, question: s.utterances[0] }).text); }
    catch (e) { ok(false, s.id + ' 버튼 조건 수리 후 형식 오류: ' + e.message.slice(0, 300)); }
  }
  const comps = msgs.flatMap(m => m.createSurface?.components ?? []), calls = new Set(), events = new Set();
  walk(comps, o => { if (o['@call']) calls.add(o['@call']); if (o.event?.name) events.add(o.event.name); });
  for (const m of text.matchAll(/(\w+)\(/g)) calls.add(m[1]); // formatString 글자 안의 함수 호출
  const n = k => comps.filter(c => k.includes(c.component)).length;
  ok(s.expect.calls.every(c => calls.has(nameOf[c.tool])), s.id + ' 정답 도구를 쓰지 않았다: ' + s.expect.calls.map(c => nameOf[c.tool]));
  ok(!s.expect.button || events.has(nameOf[s.expect.button.tool]), s.id + ' 정답 버튼이 없다: ' + nameOf[s.expect.button?.tool]);
  ok([...events].every(e => s.buttons.some(b => nameOf[b] === e)), s.id + ' 시나리오에 없는 버튼: ' + [...events]);
  ok(inRange(n(VIS), s.expect.parts.chart) && inRange(n(['Slider']), s.expect.parts.slider) && inRange(n(['Button']), s.expect.parts.button),
    s.id + ' 부품 개수가 정답 범위 밖: 시각 부품 ' + n(VIS) + ', 슬라이더 ' + n(['Slider']) + ', 버튼 ' + n(['Button']));
}
console.log('A2UI 지시문 ' + processor.promptSnippet.length + '자, 예시 화면 ' + Object.keys(examples).length + '개');
if (fails.length) { console.log('실패 ' + fails.length + '개\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('통과');
