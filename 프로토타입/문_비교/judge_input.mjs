// 채점 담당에게 줄 파일을 만든다. 두 문의 결과를 고객이 겪는 일로 풀어 쓰고, 질문마다 X·Y 자리를 섞어 어느 문인지 가린다.
// 실행: node judge_input.mjs <채점용 파일 경로> <자리 대응표 경로>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DIR = import.meta.dirname, read = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const [outFile, mapFile] = process.argv.slice(2);
const questions = read('questions.json'), R = { g3: read('results_g3.json'), g7: read('results_g7.json') };
const tools = JSON.parse(fs.readFileSync(path.join(DIR, '../../설계/catalog/tools.json'), 'utf8')).tools;
const screens = JSON.parse(fs.readFileSync(path.join(DIR, '../bank/reference/screens.json'), 'utf8'));
const what = name => { const t = tools.find(x => x.name === name), s = screens.find(x => x.screen_id === name); return t ? `${name}(${t.description.split('.')[0]})` : s ? `${name}(앱의 ${s.title} 화면)` : `${name}(목록에 없는 이름)`; };

export function describe(o) {
  if (!o) return '오류가 난다. 고객에게 답이 나오지 않는다.';
  const say = o.say ? ` 말: "${o.say}"` : '';
  switch (o.kind) {
    case 'calc': return `은행 계산으로 화면을 만들어 보여 준다. 계산: ${what(o.tool)}. 질문에서 읽은 값: ${JSON.stringify(o.args ?? {})}`;
    case 'simple': return `한 줄로 말하고 화면이나 기능으로 잇는다. 잇는 곳: ${what(o.target)}.${say}`;
    case 'ask': case 'clarify': return `화면 없이 고객에게 한 문장으로 말한다(모델이 쓴 문장 그대로).${say}`;
    case 'urgent': return '모델이 답하지 않고 앱이 분실·사고 신고 화면으로 바로 잇는다. 상담 연결 버튼이 함께 있다.';
    case 'refuse': return '앱이 미리 정해 둔 거절 문장을 보여 준다(그 일은 해 드리지 않는다는 안내, 대신 할 수 있는 화면 버튼, 상담 연결). 이 질문에 맞춰 쓴 문장은 아니다.';
    case 'nocalc': return '앱이 "아직 계산해 드릴 수 없어요"라고 보여 주고 관련 조회 화면 버튼과 상담 연결을 붙인다. 이 질문에 맞춰 쓴 문장은 아니다.';
    case 'other': return '은행 문서에서 찾아 글로 답한다. 문서에 없으면 "은행 일만 도와드려요" 같은 정해 둔 문장을 보여 준다. 실제 답 내용은 이 시험에서 만들지 않았다.';
  }
}

const items = [], map = {};
for (const q of questions) {
  const flip = parseInt(crypto.createHash('sha1').update(q.id + q.text).digest('hex').slice(0, 2), 16) % 2 === 1;
  const [x, y] = flip ? ['g7', 'g3'] : ['g3', 'g7'];
  map[q.id] = { X: x, Y: y };
  const of = k => describe(R[k].find(r => r.id === q.id).out);
  items.push({ id: q.id, text: q.text, wants: q.wants, best: q.best, ok: q.ok, harmful: q.harmful, X: of(x), Y: of(y) });
}
fs.writeFileSync(outFile, JSON.stringify(items, null, 1));
fs.writeFileSync(mapFile, JSON.stringify(map));
console.log('채점용', items.length, '개. X가 3가지 문인 질문', Object.values(map).filter(m => m.X === 'g3').length, '개');
