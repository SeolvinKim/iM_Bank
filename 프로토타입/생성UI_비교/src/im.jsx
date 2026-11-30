// iM뱅크 A2UI 화면 칸. 부품 정의는 parts.js, 부품 그림은 im-parts.jsx, 여기는 은행 함수 연결과 화면 칸·확인 화면이다.
// 숫자는 가짜 은행(프로토타입/bank)이 만든다. 슬라이더가 값을 바꾸면 은행 함수가 AI 없이 다시 계산된다.
// 버튼을 누르면 앱이 은행 기능을 불러 고정 확인 화면(Sheet)을 띄운다. 확인 화면은 AI가 만들지 않는다.
import { useEffect, useRef, useState } from 'react';
// ponytail: A2UI는 zod 3, OpenUI는 zod 4를 쓴다. 섞이면 스키마가 깨져서 A2UI가 설치한 zod를 직접 가져온다.
import { z } from '../node_modules/@a2ui/web_core/node_modules/zod';
import { MessageProcessor, createFunctionImplementation } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { A2uiSurface } from '@a2ui/react';
import { A2uiRequestProcessor, StreamedAnswer } from '@a2ui/agent';
import DESIGN from '../../../설계/catalog/a2ui_catalog.json';
import { createSession } from '../../bank/tools.ts';
import { TOOLS, REF } from '../../bank/load.ts';
import { IM_PARTS, num, formatWon, formatDay } from './im-parts.jsx';
import './im.css';

export { formatWon, formatDay };

const session = createSession();
export const TODAY = session.today;
const PANES = new WeakMap(); // 화면의 데이터 모델 → 그 칸의 기록(은행 호출, 빈 경로에 넣을 기본값)
const paneOf = dm => PANES.get(dm) ?? PANES.set(dm, { log: [], defaults: {} }).get(dm);

// "curve[].balance_won"의 []는 모든 항목, "[0].items"의 [0]은 그 번째. 경로 배열이면 값 배열
export function pick(o, path) {
  if (Array.isArray(path)) return path.map(p => pick(o, p));
  const go = (v, ts) => (!ts.length ? v : ts[0] === '[]' ? (Array.isArray(v) ? v.map(x => go(x, ts.slice(1))) : []) : go(v?.[ts[0].replace(/[[\]]/g, '')], ts.slice(1)));
  return go(o, String(path ?? '').match(/\[\d*\]|[^.[\]]+/g) ?? []);
}

/* ── 함수: 은행 도구 8개 + formatWon ── */
const DYN = { integer: CommonSchemas.DynamicNumber, number: CommonSchemas.DynamicNumber, string: CommonSchemas.DynamicString, boolean: CommonSchemas.DynamicBoolean };
const bankFn = t => {
  const props = t.inputSchema.properties, req = t.inputSchema.required ?? [];
  const schema = z.object({ pick: z.union([z.string(), z.array(z.string())]),
    ...Object.fromEntries(Object.entries(props).map(([k, s]) => [k, req.includes(k) ? (DYN[s.type] ?? CommonSchemas.DynamicValue) : (DYN[s.type] ?? CommonSchemas.DynamicValue).nullish()])) });
  return createFunctionImplementation({ name: t.name, returnType: 'any', schema, description: DESIGN.functions[t.name].description }, (a, ctx) => {
    const args = {};
    for (const k of Object.keys(props)) if (a[k] != null && a[k] !== '') args[k] = props[k].type === 'integer' ? Math.round(a[k]) : a[k];
    const r = session.call(t.name, args), pane = paneOf(ctx.dataModel);
    pane.log.push({ id: t.id, name: t.name, args, ...r });
    if (!r.ok) return undefined;
    // 비워 둔 인자는 은행이 쓴 기본값을 적어 둔다. 칸이 그 값을 슬라이더 경로에 채운다
    for (const k of Object.keys(props)) if (!(k in args)) {
      const d = r.result?.[k] ?? r.result?.assumptions?.find?.(x => x.key === k)?.value;
      if (d != null && pane.defaults[k] !== d) { pane.defaults[k] = d; pane.onDefault?.(); }
    }
    const first = p => (Array.isArray(r.result) && !String(p).startsWith('[') ? '[0].' + p : p);
    return pick(r.result, Array.isArray(a.pick) ? a.pick.map(first) : first(a.pick));
  });
};
const wonFn = createFunctionImplementation({ name: 'formatWon', returnType: 'string', schema: z.object({ value: CommonSchemas.DynamicNumber }), description: DESIGN.functions.formatWon.description }, a => formatWon(a.value));

export const imCatalog = basicCatalog.derive({
  catalogId: DESIGN.catalogId,
  components: ['Text', 'Row', 'Column', 'List', 'Card', 'Divider', 'Button', 'Slider', ...IM_PARTS],
  functions: ['formatString', 'formatNumber', 'formatDate', wonFn, ...TOOLS.filter(t => t.call === 'model').map(bankFn)],
  instructions: DESIGN.instructions.split('\n').slice(2).join('\n'), // 앞 두 줄은 A2UI 기본 문구라 겹친다
});
export const imPrompt = () => `iM뱅크 앱의 홈 대화 화면이다. 고객이 말로 물으면 그 자리에 화면을 보여 준다. 오늘은 ${TODAY}.
화면의 글자는 모두 한국어로 쓴다. 모바일 화면(폭 360px)이다. 설명 글 없이 화면만 답한다.

${new A2uiRequestProcessor([imCatalog]).promptSnippet}`;

/* ── 앱 고정 확인 화면: 은행이 돌려준 미리 보기만 보여 준다 ── */
const AUTH = ['확인', '앱 비밀번호로 승인', 'Face ID로 승인'];
const show = f => (f.unit === 'won' ? num(f.value) + '원' : f.unit === 'date' ? formatDay(f.value) : f.unit === 'pct' ? '연 ' + f.value + '%' : String(f.value));
function Sheet({ sheet, onClose }) {
  const [done, setDone] = useState(false);
  const tool = TOOLS.find(t => t.name === sheet.name), r = sheet.result ?? {};
  const screen = REF.screens.find(s => s.screen_id === r.screen_id);
  const fields = r.fields ?? (screen ? Object.entries(r.params ?? {}).map(([label, value]) => ({ label: { keyword: '검색어', from: '시작일', to: '끝일', product_id: '상품' }[label] ?? label, value }))
    : r.output ? [{ label: '예상 한도', value: r.output.limit, unit: 'won' }, { label: '예상 금리', value: r.output.rate, unit: 'pct' }, { label: '유효 기간', value: r.output.valid_until, unit: 'date' }] : []);
  const blocked = !sheet.ok || r.status === 'blocked';
  return (
    <div className="im-sheet" role="dialog" aria-label="확인 화면">
      <p className="t">{screen ? screen.title + ' 화면으로 이동' : tool?.description.split('.')[0] ?? sheet.name}</p>
      <dl>{fields.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{show(f)}</dd></div>)}</dl>
      {blocked && <p className="no">{r.reason ?? '은행이 받지 않은 요청: ' + (sheet.issues ?? []).join(', ')}</p>}
      {done ? <p className="ok">승인 요청됨. 시연이라 실제로 실행하지 않는다</p>
        : <div className="act"><button type="button" onClick={onClose}>닫기</button>{!blocked && <button type="button" className="go" onClick={() => setDone(true)}>{screen ? '이동' : AUTH[r.auth ?? tool?.auth ?? 0]}</button>}</div>}
    </div>
  );
}

const pathOf = v => v?.['@path'] ?? v?.path; // A2UI 1.0은 @path, 0.9는 path
const walk = (o, f) => { f(o); if (o && typeof o === 'object') Object.values(o).forEach(v => walk(v, f)); };
/* ── 화면 칸: AI가 쓴 A2UI 글자(text)를 받아 그린다. register(api)로 검사기에 화면과 기록을 내준다 ── */
export function ImPane({ text, streaming, register }) {
  const ref = useRef();
  const [parts, setParts] = useState([]), [err, setErr] = useState(''), [sheet, setSheet] = useState(null);
  const [s] = useState(() => {
    const pane = { log: [], defaults: {}, binds: [], sliders: [], surfaces: [] };
    const processor = new A2uiRequestProcessor([imCatalog]);
    const renderer = new MessageProcessor([imCatalog], undefined, {
      unifiedOutbound: true,
      outboundListener: m => { // 버튼: 앱이 은행 기능을 부르고 확인 화면을 띄운다. AI를 거치지 않는다
        if (!m.action) return;
        const args = m.action.context ?? {}, r = session.call(m.action.name, args);
        pane.log.push({ button: true, id: TOOLS.find(t => t.name === m.action.name)?.id, name: m.action.name, args, ...r });
        setSheet({ key: pane.log.length, name: m.action.name, ...r });
      },
    });
    // 비워 둔 슬라이더 경로에 은행 기본값을 채운다
    pane.fill = () => { for (const sf of pane.surfaces) for (const [k, path] of pane.binds) if (sf.dataModel.get(path) == null && pane.defaults[k] != null) sf.dataModel.set(path, pane.defaults[k]); };
    pane.onDefault = () => setTimeout(pane.fill, 0);
    return { pane, processor, answer: new StreamedAnswer(processor, { renderer }), fed: 0, closed: false };
  });
  useEffect(() => register?.({ root: () => ref.current, pane: s.pane, closeSheet: () => setSheet(null) }), []);
  // 슬라이더 값에 단위를 붙인다. 기본 슬라이더는 "61000000"처럼 숫자만 보여 준다. 단위는 슬라이더가 묶인 은행 함수 인자 이름에서 안다
  useEffect(() => {
    const root = ref.current;
    const unit = path => { const ks = s.pane.binds.filter(([, p]) => p === path).map(([k]) => k), has = re => ks.some(k => re.test(k));
      return has(/_won$/) ? formatWon : has(/months?$/) ? v => v + '개월' : has(/years?$/) ? v => v + '년' : has(/_pct$/) ? v => v + '%' : v => v.toLocaleString('ko-KR'); };
    const paint = () => root.querySelectorAll('.a2ui-slider-container').forEach(c => {
      const out = c.querySelector('.a2ui-slider-value'), input = c.querySelector('input'), label = c.querySelector('.a2ui-slider-label')?.textContent;
      if (out && input) out.dataset.show = unit(s.pane.sliders.find(x => x.label === label)?.path)(Number(out.textContent || input.value)); // 칸 안의 글자가 실제 값이다. input은 눈금에 맞춰 반올림된다
    });
    const mo = new MutationObserver(paint);
    mo.observe(root, { subtree: true, childList: true, characterData: true });
    root.addEventListener('input', paint);
    return () => { mo.disconnect(); root.removeEventListener('input', paint); };
  }, []);
  useEffect(() => {
    try {
      if (text.length > s.fed) { s.answer.feed(text.slice(s.fed)); s.fed = text.length; }
      if (!streaming && text && !s.closed) {
        s.closed = true; s.answer.close();
        // 어느 인자가 어느 경로에 묶였는지, 슬라이더가 어느 경로를 쥐는지 적어 둔다 (기본값 채우기와 규칙 검사에 쓴다)
        walk(s.processor.parseResponse(text).flatMap(p => p.a2ui ?? []), o => {
          if (typeof o === 'string') for (const m of o.matchAll(/(\w+):\$\{(\/[^}]+)\}/g)) s.pane.binds.push([m[1], m[2]]);
          if (o?.['@call'] && o.args) for (const [k, v] of Object.entries(o.args)) if (pathOf(v)) s.pane.binds.push([k, pathOf(v)]);
          if (o?.component === 'Slider') s.pane.sliders.push({ label: o.label, min: o.min, max: o.max, path: pathOf(o.value) });
        });
      }
    } catch (e) { setErr(String(e.message).slice(0, 300)); }
    s.pane.surfaces = s.answer.parts.filter(p => p.type === 'surface').map(p => p.surface);
    for (const sf of s.pane.surfaces) PANES.set(sf.dataModel, s.pane);
    setParts([...s.answer.parts]);
    s.pane.onDefault();
  }, [text, streaming]);
  return (
    <div ref={ref} className="im">
      {parts.map((p, i) => p.type === 'surface' ? <A2uiSurface key={p.surface.id} surface={p.surface} />
        : p.type === 'text' ? (p.text.trim() && <p key={i} className="im-say">{p.text}</p>)
        : <p key={i} className="im-crash">규격에 맞지 않아 그리지 않았다: {String(p.error?.message ?? '').slice(0, 300)}</p>)}
      {err && <p className="im-crash">{err}</p>}
      {sheet && <Sheet key={sheet.key} sheet={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
