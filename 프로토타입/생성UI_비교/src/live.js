// 모델 호출(/api/run 스트리밍)과 정답 화면 묶음. a2ui-test(대시보드)와 app(발표용 앱)이 같이 쓴다
import examplesMd from '../../../설계/catalog/a2ui_examples.md?raw';

export const ANSWERS = Object.fromEntries([...examplesMd.matchAll(/^## (\w+)[\s\S]*?(<a2ui>[\s\S]*?<\/a2ui>)/gm)].map(m => [m[1], m[2]]));

// 모델을 불러 글자가 오는 대로 onChunk에 넘긴다
export async function live(model, system, user, onChunk) {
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
