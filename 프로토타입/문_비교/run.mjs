// 문(질문의 종류를 가르는 첫 단계) 두 안을 같은 질문으로 Haiku에 돌린다.
// gate3.json = 3가지 문, gate7.json = 7가지 문, questions.json = 두 문을 만든 담당이 보지 못한 질문 40개.
// 실행: node run.mjs g3  /  node run.mjs g7  → results_g3.json, results_g7.json. 셋째 인자를 주면 파일 이름 뒤에 붙는다(반복 실행: node run.mjs g3 _r2)
// 두 안을 동시에 돌릴 때는 프로세스를 나눈다. 한 프로세스에서 같은 순간에 두 번 부르면 지시문 임시 파일 이름이 겹친다.
import fs from 'node:fs';
import path from 'node:path';
import { runClaude } from '../생성UI_비교/server/api.mjs';

const DIR = import.meta.dirname, read = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const KINDS = { g3: ['calc', 'simple', 'ask'], g7: ['urgent', 'refuse', 'calc', 'simple', 'nocalc', 'other', 'clarify'] };
const key = process.argv[2], suffix = process.argv[3] ?? '';
if (!KINDS[key]) { console.error('사용: node run.mjs g3|g7'); process.exit(1); }
const gate = read(key === 'g3' ? 'gate3.json' : 'gate7.json'), questions = read('questions.json');
const CALCS = JSON.parse(fs.readFileSync(path.join(DIR, '../../설계/catalog/tools.json'), 'utf8')).tools.filter(t => t.call === 'model').map(t => t.name);

const ask = (system, user) => new Promise(done => {
  let text = ''; const t0 = Date.now();
  runClaude('haiku', system, user, d => { text += d; }, (usage, err) => done({ text, ms: Date.now() - t0, err: String(err || '').slice(0, 200) }));
});
// 규격에 맞는 답만 받는다. 종류가 목록에 없거나 calc인데 계산 이름이 없으면 고객에게는 오류다
function parse(text) {
  let j; try { j = JSON.parse(/\{[\s\S]*\}/.exec(text)[0]); } catch { return null; }
  if (!KINDS[key].includes(j.kind) || (j.kind === 'calc' && !CALCS.includes(j.tool))) return null;
  return j;
}

const out = [];
for (const q of questions) {
  const hit = (gate.precheck ?? []).find(p => new RegExp(p.pattern).test(q.text));
  let r = hit ? { out: hit.result, by: 'precheck', ms: 0 } : null;
  for (let k = 0; !r && k < 2; k++) { // 답이 비면 한 번만 다시 부른다
    const a = await ask(gate.system, q.text);
    if (a.text.trim() || k) r = { out: parse(a.text), by: 'model', ms: a.ms, raw: a.text.slice(0, 500), err: a.err, retried: k > 0 };
  }
  out.push({ id: q.id, text: q.text, ...r });
  console.log(q.id, r.by, r.out ? r.out.kind + (r.out.tool ? ':' + r.out.tool : r.out.target ? ':' + r.out.target : '') : '오류', r.ms + 'ms');
}
fs.writeFileSync(path.join(DIR, `results_${key}${suffix}.json`), JSON.stringify(out, null, 1));
