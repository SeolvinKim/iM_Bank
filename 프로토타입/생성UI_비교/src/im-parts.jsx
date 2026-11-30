// iM 부품의 실제 그림. 정의(이름·속성·설명)는 parts.js 한 곳에 있고 여기서는 그리기만 한다.
// 색은 dataviz 검증기를 통과한 6색(인접 쌍 색각 이상 구분 통과, 흰 바탕)과 상태 4색이다. 글자는 색을 입히지 않고 잉크색으로 쓴다.
import { useState } from 'react';
// ponytail: A2UI는 zod 3, OpenUI는 zod 4를 쓴다. 섞이면 스키마가 깨져서 A2UI가 설치한 zod를 직접 가져온다.
import { z } from '../node_modules/@a2ui/web_core/node_modules/zod';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { createComponentImplementation } from '@a2ui/react';
import { PARTS } from './parts.js';

/* ── 글자 표기 ── */
export const num = n => Math.round(n).toLocaleString('ko-KR');
// 만 원으로 떨어지거나 100만 원 이상이면 "1,212만 원"·"2억 3,971만 원", 그 밖에는 "17,000원"
export function formatWon(v) {
  if (!Number.isFinite(v = Number(v))) return '';
  if (!v || (v % 10000 && Math.abs(v) < 1e6)) return num(v) + '원';
  const man = Math.round(Math.abs(v) / 10000), eok = Math.floor(man / 10000), rest = man % 10000;
  return (v < 0 ? '-' : '') + [eok && num(eok) + '억', rest && num(rest) + '만'].filter(Boolean).join(' ') + ' 원';
}
export const formatDay = s => (/^\d{4}-\d\d-\d\d/.test(s) ? `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` : String(s ?? ''));
// 숫자에 단위를 붙인다. 단위를 안 줬는데 1,000 이상 정수면 금액으로 본다(모델이 unit을 빠뜨려도 "783867"로 나오지 않게)
const fmt = (v, unit) => (typeof v !== 'number' ? String(v ?? '') : unit === '원' || (!unit && Number.isInteger(v) && Math.abs(v) >= 1000) ? formatWon(v) : v.toLocaleString('ko-KR') + (unit ?? ''));

const TONE = { blue: '#185bb0', teal: '#0e9aa7', green: '#1baf7a', violet: '#8b5cf6', orange: '#eb6834', yellow: '#d9a514', gray: '#5b6b7a' };
const SERIES = ['#185bb0', '#eb6834', '#1baf7a', '#8b5cf6', '#d9a514', '#0e9aa7']; // 조각·선이 여러 개일 때 이 순서로 쓴다(검증한 순서)
const MARK = { info: 'i', good: '✓', warn: '!', bad: '✕', neutral: '' };
const tone = p => ({ '--tone': TONE[p.tone] ?? TONE.blue });
const list = v => (Array.isArray(v) ? v : []);
const nums = v => list(v).map(Number).map(n => (Number.isFinite(n) ? n : 0));

const ZT = { string: CommonSchemas.DynamicString, number: CommonSchemas.DynamicNumber, strings: CommonSchemas.DynamicStringList, value: CommonSchemas.DynamicValue, bool: CommonSchemas.DynamicBoolean };
const part = (name, render) => {
  const s = PARTS[name];
  const shape = Object.fromEntries(Object.entries(s.props).map(([k, p]) => {
    const t = p.d ? (p.e ? z.enum(p.e) : ZT[p.t]).describe(p.d) : p.e ? z.enum(p.e) : ZT[p.t];
    return [k, s.req.includes(k) ? t : t.optional()];
  }));
  return createComponentImplementation({ name, schema: z.object(shape).describe(s.d) }, ({ props }) => render(props));
};

function Chart(p) {
  const [hi, setHi] = useState(null); // 손가락을 올린 자리
  const raw = list(p.values), lines = (Array.isArray(raw[0]) ? raw : [raw]).map(l => list(l).map(Number).filter(Number.isFinite)).filter(l => l.length > 1);
  if (!lines.length) return null;
  const labels = list(p.labels), names = list(p.names), all = lines.flat(), tg = Number(p.target), n = lines[0].length;
  const top = Math.max(...all, tg || 0, 0), low = Math.min(...all, 0), span = top - low || 1;
  const W = 300, H = 120, x = i => (i / (n - 1)) * W, y = v => H - ((v - low) / span) * H;
  const lab = v => (p.labelUnit === '날짜' ? formatDay(v) : `${v ?? ''}${p.labelUnit ?? ''}`);
  const colors = lines.length > 1 ? SERIES : [TONE[p.tone] ?? TONE.blue];
  const pts = l => (p.shape === 'step' ? l.flatMap((v, j) => (j ? [`${x(j)},${y(l[j - 1])}`, `${x(j)},${y(v)}`] : [`0,${y(v)}`])) : l.map((v, j) => `${x(j)},${y(v)}`)).join(' ');
  const move = e => { const r = e.currentTarget.getBoundingClientRect(); setHi(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))))); };
  return (
    <figure className="im-chart im-vis">
      <svg viewBox={`0 -8 ${W} ${H + 16}`} width="100%" role="img" aria-label="선 그래프" onPointerMove={move} onPointerLeave={() => setHi(null)}>
        {low < 0 && <rect x="0" y={y(0)} width={W} height={H - y(0)} className="minus" />}
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="zero" />
        {Number.isFinite(tg) && p.target != null && <line x1="0" x2={W} y1={y(tg)} y2={y(tg)} className="goal" />}
        {p.shape === 'area' && lines.length === 1 && <polygon points={`0,${y(0)} ${pts(lines[0])} ${W},${y(0)}`} fill={colors[0]} opacity=".14" />}
        {lines.map((l, i) => <polyline key={i} points={pts(l)} stroke={colors[i % 6]} />)}
        {hi != null && <line x1={x(hi)} x2={x(hi)} y1="0" y2={H} className="cross" />}
        {hi != null && lines.map((l, i) => l[hi] != null && <circle key={i} cx={x(hi)} cy={y(l[hi])} r="4" fill={colors[i % 6]} stroke="#fff" strokeWidth="2" />)}
      </svg>
      <figcaption>{hi == null
        ? <><span>{lab(labels[0])}</span><b>{formatWon(low)} ~ {formatWon(top)}</b><span>{lab(labels.at(-1))}</span></>
        : <><span>{lab(labels[hi])}</span><b>{lines.map((l, i) => (names[i] ? names[i] + ' ' : '') + formatWon(l[hi])).join(' · ')}</b></>}</figcaption>
      {lines.length > 1 && <ul>{lines.map((l, i) => <li key={i}><i style={{ background: colors[i % 6] }} />{names[i] ?? i + 1}<b>{formatWon(l.at(-1))}</b></li>)}</ul>}
    </figure>
  );
}

const arc = (r, f) => ({ strokeDasharray: `${Math.max(0, Math.min(1, f)) * r} ${r}` }); // 길이 r짜리 선에서 f만큼만 칠한다
export const IM_PARTS = [
  part('Stat', p => (
    <div className={`im-stat ${p.size ?? 'md'} ${p.style ?? 'plain'}`} style={tone(p)}>
      <span className="l">{p.label}</span><b>{fmt(p.value, p.unit)}</b>{p.sub && <span className="s">{p.sub}</span>}
    </div>
  )),
  part('Tag', p => <span className={'im-tag ' + (p.status ?? 'neutral')}>{MARK[p.status] && <i>{MARK[p.status]}</i>}{p.text}</span>),
  part('Callout', p => (
    <div className={'im-callout ' + (p.status ?? 'info')}><i>{MARK[p.status ?? 'info']}</i><p>{p.title && <b>{p.title}</b>}{p.text}</p></div>
  )),
  part('Progress', p => {
    const v = Number(p.value) || 0, max = Number(p.max) || 1, f = v / max, text = <b>{fmt(v, p.unit)} <small>/ {fmt(max, p.unit)}</small></b>, pct = Math.round(f * 100) + '%';
    if (p.shape === 'ring' || p.shape === 'half') {
      const half = p.shape === 'half', R = 42, len = (half ? Math.PI : 2 * Math.PI) * R, d = half ? `M 8 54 A ${R} ${R} 0 0 1 92 54` : `M 50 8 A ${R} ${R} 0 1 1 49.99 8`;
      return (
        <figure className={'im-progress im-vis ' + p.shape} style={tone(p)}>
          <svg viewBox={half ? '0 0 100 60' : '0 0 100 100'} role="img" aria-label={`${p.label ?? ''} ${pct}`}>
            <path d={d} className="track" /><path d={d} className="fill" style={arc(len, f)} />
            <text x="50" y={half ? 50 : 56} textAnchor="middle">{pct}</text>
          </svg>
          <figcaption>{p.label && <span>{p.label}</span>}{text}</figcaption>
        </figure>
      );
    }
    return (
      <div className="im-progress im-vis bar" style={tone(p)}>
        <div className="head"><span>{p.label}</span>{text}</div>
        <div className="track" role="img" aria-label={pct}><i style={{ width: Math.max(0, Math.min(1, f)) * 100 + '%' }} /></div>
      </div>
    );
  }),
  part('Share', p => {
    const labels = list(p.labels), vs = nums(p.values), pos = vs.map(v => Math.max(0, v)), total = pos.reduce((a, b) => a + b, 0) || 1;
    const legend = <ul>{labels.map((l, i) => <li key={i}><i style={{ background: SERIES[i % 6] }} /><span>{l}</span><b>{formatWon(vs[i])}</b><small>{Math.round((pos[i] / total) * 100)}%</small></li>)}</ul>;
    if (p.shape === 'donut') {
      const R = 38, C = 2 * Math.PI * R; let at = 0;
      return (
        <figure className="im-share im-vis donut">
          <svg viewBox="0 0 100 100" role="img" aria-label="구성 비율">
            {pos.map((v, i) => { const len = (v / total) * C, el = <circle key={i} cx="50" cy="50" r={R} stroke={SERIES[i % 6]} strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-at} transform="rotate(-90 50 50)" />; at += len; return el; })}
            {p.center && <text x="50" y="54" textAnchor="middle">{p.center}</text>}
          </svg>{legend}
        </figure>
      );
    }
    return <figure className="im-share im-vis band"><div className="band" role="img" aria-label="구성 비율">{pos.map((v, i) => v > 0 && <i key={i} style={{ flexGrow: v, background: SERIES[i % 6] }} />)}</div>{legend}</figure>;
  }),
  part('Timeline', p => {
    const dates = list(p.dates), labels = list(p.labels), vs = list(p.values);
    return <ol className="im-timeline im-vis" style={tone(p)}>{labels.map((l, i) => <li key={i}><time>{formatDay(dates[i]).replace('월 ', '/').replace('일', '')}</time><span>{l}</span>{vs[i] != null && <b>{formatWon(vs[i])}</b>}</li>)}</ol>;
  }),
  part('Compare', p => {
    const labels = list(p.labels), vs = list(p.values), notes = list(p.notes);
    return <div className="im-compare im-vis" style={tone(p)}>{labels.map((l, i) => <div key={i} className={i === p.best ? 'best' : ''}><span>{l}</span><b>{fmt(vs[i], p.unit)}</b>{notes[i] && <small>{notes[i]}</small>}</div>)}</div>;
  }),
  part('KeyValue', p => { const vs = list(p.values); return <dl className="im-kv">{list(p.labels).map((l, i) => <div key={i}><dt>{l}</dt><dd>{fmt(vs[i], p.unit)}</dd></div>)}</dl>; }),
  part('Bars', p => {
    const vs = nums(p.values), max = Math.max(...vs.map(Math.abs), 1), size = v => (Math.abs(v) / max) * 100 + '%';
    return p.direction === 'vertical'
      ? <ul className="im-bars im-vis vertical" style={tone(p)}>{list(p.labels).map((l, i) => <li key={i}><b>{formatWon(vs[i])}</b><i style={{ height: size(vs[i]) }} /><span>{l}</span></li>)}</ul>
      : <ul className="im-bars im-vis" style={tone(p)}>{list(p.labels).map((l, i) => <li key={i}><span>{l}</span><b>{formatWon(vs[i])}</b><i style={{ width: size(vs[i]) }} /></li>)}</ul>;
  }),
  part('LineChart', p => <Chart {...p} />),
  part('Checklist', p => (
    <ul className="im-check">{list(p.items).map((it, i) => <li key={i} className={it.status}><i>{{ met: '✓', unmet: '✕' }[it.status] ?? '?'}</i><span>{it.label}{it.missing && <small>{it.missing}</small>}</span></li>)}</ul>
  )),
  part('Notes', p => {
    const items = <ul className="im-notes">{list(p.items).map((s, i) => <li key={i}>{String(s)}</li>)}</ul>;
    return p.fold && p.title ? <details className="im-fold"><summary>{p.title}</summary>{items}</details> : <div>{p.title && <p className="im-notes-title">{p.title}</p>}{items}</div>;
  }),
  // 누르면 그 문장이 다음 질문이 된다. 화면 칸이 'im-ask' 이벤트로 받는다
  part('FollowUps', p => (
    <div className="im-follow">{list(p.items).map((q, i) => <button key={i} type="button" onClick={e => { e.currentTarget.setAttribute('aria-pressed', 'true'); e.currentTarget.dispatchEvent(new CustomEvent('im-ask', { bubbles: true, detail: q })); }}>{q}</button>)}</div>
  )),
];
if (IM_PARTS.length !== Object.keys(PARTS).length) throw new Error('parts.js의 부품과 그림 개수가 다르다');
