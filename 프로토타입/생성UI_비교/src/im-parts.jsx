// iM 부품의 실제 그림. 정의(이름·속성·설명)는 parts.js 한 곳에 있고 여기서는 그리기만 한다.
// 색은 dataviz 검증기를 통과한 6색(인접 쌍 색각 이상 구분 통과, 흰 바탕)과 상태 4색이다. 글자는 색을 입히지 않고 잉크색으로 쓴다.
import { useId, useRef, useState } from 'react';
import { line as d3line, area as d3area, curveBasis, curveLinear } from 'd3-shape';
import { z } from 'zod';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { createComponentImplementation } from '@a2ui/react';
import { PARTS, STATUS } from './parts.js';

/* ── 글자 표기 ── */
export const num = n => Math.round(n).toLocaleString('ko-KR');
// 만 원으로 떨어지거나 100만 원 이상이면 "1,212만 원"·"2억 3,971만 원", 그 밖에는 "17,000원"
export function formatWon(v) {
  if (!Number.isFinite(v = Number(v))) return '';
  if (!v || (v % 10000 && Math.abs(v) < 1e6)) return num(v) + '원';
  const man = Math.round(Math.abs(v) / 10000), eok = Math.floor(man / 10000), rest = man % 10000;
  return (v < 0 ? '-' : '') + [eok && num(eok) + '억', rest && num(rest) + '만'].filter(Boolean).join(' ') + ' 원';
}
// 한 목록 안 금액들의 표기를 맞춘다. 하나라도 만 원으로 줄일 수 없으면("69,000원") 목록 전체를 원 단위까지 쓴다
// ("6만 원"과 "69,000원"이 한 목록에 섞이지 않게). 모두 줄일 수 있으면 formatWon 그대로
const short = v => !Number.isFinite(v = Number(v)) || !v || !(v % 10000 && Math.abs(v) < 1e6);
export const wonsFor = values => (list(values).filter(v => typeof v === 'number').every(short) ? formatWon : v => (Number.isFinite(Number(v)) ? num(v) + '원' : ''));
export const formatDay = s => (/^\d{4}-\d\d-\d\d/.test(s) ? `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` : String(s ?? ''));
export const formatFullDay = s => (/^\d{4}-\d\d-\d\d/.test(s) ? `${s.slice(0, 4)}년 ${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` : String(s ?? ''));
// 날짜 목록에 오늘에서 11개월 넘게 떨어진 날이 있으면 "2027.12.2"처럼 연도까지, 아니면 "12월 2일"
// shortcut: 기기의 오늘을 쓴다. 은행 기준일(as_of)을 화면에 넘기게 되면 그 날로 바꾼다
const far = s => Math.abs(Date.parse(String(s).slice(0, 10)) - Date.now()) > 330 * 864e5;
const dayFormat = dates => (list(dates).some(s => /^\d{4}-\d\d-\d\d/.test(s) && far(s))
  ? s => (/^\d{4}-\d\d-\d\d/.test(s) ? `${s.slice(0, 4)}.${+s.slice(5, 7)}.${+s.slice(8, 10)}` : String(s ?? '')) : formatDay);
// 숫자에 단위를 붙인다. 단위를 안 줬는데 1,000 이상 정수면 금액으로 본다(모델이 unit을 빠뜨려도 "783867"로 나오지 않게)
const fmt = (v, unit) => (typeof v !== 'number' ? String(v ?? '') : unit === '원' || (!unit && Number.isInteger(v) && Math.abs(v) >= 1000) ? formatWon(v) : v.toLocaleString('ko-KR') + (unit ?? ''));

// 색은 실제 iM뱅크 앱 측정값(설계/디자인시스템.html). blue는 카탈로그 이름을 지키려고 남긴 이름이고 값은 iM 민트다(기본색)
const TONE = { blue: '#00A18E', teal: '#008796', green: '#00C7A9', violet: '#8b5cf6', orange: '#eb6834', yellow: '#d9a514', gray: '#828787', red: '#D6453D' };
const SERIES = ['#00A18E', '#eb6834', '#2C5EE0', '#8b5cf6', '#d9a514', '#008796']; // 조각·선이 여러 개일 때 이 순서로 쓴다(검증한 순서)
const MARK = { info: 'i', good: '✓', warn: '!', bad: '✕', neutral: '' };
// 모델이 글자 칸에 목록을 묶으면(["월 부담", ...]) 코드처럼 찍힌다. 값이 비어 조사만 남은 문장("쓰면 에 잔액이")은 틀린 결론이 된다. 둘 다 그리지 않는다
const listy = v => Array.isArray(v) || (v != null && typeof v === 'object') || (typeof v === 'string' && /^\s*\[[\s\S]*\]\s*$/.test(v));
const holey = v => typeof v === 'string' && /(?:^|\s)(?:에|에서|에는|부터|까지)(?=[\s.,!?]|$)|undefined|NaN/.test(v);
export const plain = v => (v == null || v === '' || listy(v) || holey(v) ? '' : v);
const tone = p => ({ '--tone': TONE[p.tone] ?? TONE.blue });
const list = v => (Array.isArray(v) ? v : []);
const nums = v => list(v).map(Number).map(n => (Number.isFinite(n) ? n : 0));

const ZT = { string: CommonSchemas.DynamicString, number: CommonSchemas.DynamicNumber, strings: CommonSchemas.DynamicStringList, value: CommonSchemas.DynamicValue, bool: CommonSchemas.DynamicBoolean };
const part = (name, render) => {
  const s = PARTS[name];
  const shape = Object.fromEntries(Object.entries(s.props).map(([k, p]) => {
    // 고르는 값(색·모양)에 목록에 없는 것이 오면 화면을 통째로 버리지 않고 기본값으로 그린다. 예: tone="red", 없어진 shape="step"
    const t = p.e ? z.enum(p.e).optional().catch(undefined) : ZT[p.t];
    return [k, p.e || !s.req.includes(k) ? (p.d ? t.optional().describe(p.d) : t.optional()) : p.d ? t.describe(p.d) : t];
  }));
  return createComponentImplementation({ name, schema: z.object(shape).describe(s.d) }, ({ props }) => render(props));
};

// 모바일 기준: 마우스를 올리는 것만으로는 바뀌지 않는다. 눌러서(탭·Enter·Space) 고르고 같은 것을 다시 누르면 푼다
const tap = (on, toggle) => ({ role: 'button', tabIndex: 0, 'aria-pressed': on, onClick: toggle, onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } } });

function Chart(p) {
  const [hi, setHi] = useState(null), drag = useRef(false); // 손가락으로 짚은 자리, 누른 채 끄는 중인지
  const id = 'g' + useId().replace(/\W/g, '');
  const raw = list(p.values), lines = (Array.isArray(raw[0]) ? raw : [raw]).map(l => list(l).map(Number).filter(Number.isFinite)).filter(l => l.length > 1);
  if (!lines.length) return null;
  const labels = list(p.labels), names = list(p.names), all = lines.flat(), tg = Number(p.target), n = lines[0].length;
  const paired = labels.length === lines.length && labels.every((row, i) => Array.isArray(row) && row.length === lines[i].length);
  const times = paired ? labels.map(nums) : lines.map(line => line.map((_, j) => j));
  const marks = [...new Set(times.flat())].sort((a, b) => a - b), first = marks[0], last = marks.at(-1);
  const cursor = marks.includes(hi) ? hi : null;
  // 0 아래 값이 있으면 위쪽도 같은 높이만큼 열어 0 기준선을 가운데에 둔다: 위는 플러스, 아래는 마이너스로 한눈에 보인다.
  // 위쪽 값이 더 크면(잔액이 잠깐 0 아래로 가는 경우 등) 지금처럼 위쪽 값에 맞춘다
  const low = Math.min(...all, 0), top = Math.max(...all, tg || 0, 0, -low), span = top - low || 1;
  const L = p.axis ? 46 : 0, W = 300, H = 120, x = t => ((t - first) / (last - first || 1)) * W, y = v => H - ((v - low) / span) * H;
  const base = lines.length === 1 ? nums(p.base) : [], two = base.length === n && p.shape !== 'line'; // 아래 층(넣은 돈)이 오면 두 층으로 칠한다
  const pow = 10 ** Math.floor(Math.log10(span / 4)), gap = [1, 2, 2.5, 5, 10].map(q => q * pow).find(s => span / s <= 4); // 눈금 간격: 4칸 안쪽의 딱 떨어지는 수
  const ticks = p.axis ? Array.from({ length: Math.floor(top / gap) - Math.ceil(low / gap) + 1 }, (_, j) => (Math.ceil(low / gap) + j) * gap) : [];
  const band = (from, to) => d3area().x((_, j) => x(times[0][j])).y0((_, j) => y(from[j])).y1((_, j) => y(to[j])).curve(curveBasis)(to);
  const zero = lines[0].map(() => 0), layer = [names[0] ?? '넣은 돈', names[1] ?? '이자'], pale = `color-mix(in srgb,${(TONE[p.tone] ?? TONE.blue)} 18%,#fff)`;
  const fd = dayFormat(paired ? [] : labels), lab = t => { const v = paired ? t : labels[t]; return p.labelUnit === '날짜' ? fd(v) : `${v ?? ''}${p.labelUnit ?? ''}`; };
  const at = l => (p.mark === 'min' ? l.indexOf(Math.min(...l)) : l.length - 1); // 선마다 점과 금액을 찍을 자리
  const ev = new Map(); // 곡선 위 이벤트 점: 가로축 자리 → 이름들
  if (!paired) list(p.events).forEach((d, k) => { const j = labels.indexOf(d); if (j >= 0) ev.set(j, [...(ev.get(j) ?? []), list(p.eventLabels)[k] ?? lab(j)]); });
  const colors = lines.length > 1 ? SERIES : [TONE[p.tone] ?? TONE.blue];
  // 점을 둥근 곡선으로 잇는다. 선은 실제 값에서 조금 벗어날 수 있고, 올렸을 때 나오는 점과 숫자는 실제 값이다
  const path = (l, i) => d3line().x((_, j) => x(times[i][j])).y(v => y(v)).curve(p.eventLines ? curveLinear : curveBasis)(l);
  const filled = lines.length === 1 && p.shape !== 'line';
  const hasTarget = Number.isFinite(tg) && p.target != null;
  const end = lines[0].at(-1);
  const namedEnd = lines.length === 1 && !two && p.mark !== 'min' && names[0];
  const topPad = hasTarget && p.targetLabel ? 22 : 10;
  // 터치 스크럽: 누르면 그 자리 값을 보이고, 누른 채 끌면 따라가고, 떼도 마지막 값은 남는다. 같은 자리를 다시 누르면 푼다
  const nearest = e => {
    const r = e.currentTarget.getBoundingClientRect(), vx = ((e.clientX - r.left) / r.width) * (W + 12 + L) - 6 - L;
    return marks.reduce((best, t) => Math.abs(x(t) - vx) < Math.abs(x(best) - vx) ? t : best);
  };
  const down = e => {
    const t = nearest(e);
    if (t === cursor) { setHi(null); return; }
    e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = true; setHi(t);
  };
  const move = e => { if (drag.current) setHi(nearest(e)); };
  const up = () => { drag.current = false; };
  const key = e => {
    if (e.key === 'Escape') { setHi(null); return; }
    const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!k) return;
    e.preventDefault(); const j = marks.indexOf(cursor ?? (k > 0 ? marks[0] : last)) + (cursor == null ? 0 : k);
    setHi(marks[Math.max(0, Math.min(marks.length - 1, j))]);
  };
  const points = cursor == null ? [] : lines.flatMap((l, i) => {
    const at = times[i].indexOf(cursor);
    return at < 0 ? [] : [{ value: l[at], series: i, at }];
  });
  return (
    <figure className="im-chart im-vis">
      <svg viewBox={`${-6 - L} ${-topPad} ${W + 12 + L} ${H + topPad + 10}`} width="100%" role="img" tabIndex={0} aria-label={(names.length ? names.join(' · ') + ' 선 그래프' : '선 그래프') + '. 눌러서 끌거나 좌우 화살표로 값을 본다'} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onBlur={() => setHi(null)}>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={colors[0]} stopOpacity=".3" /><stop offset=".55" stopColor={colors[0]} stopOpacity=".1" /><stop offset="1" stopColor={colors[0]} stopOpacity="0" /></linearGradient></defs>
        {!p.axis && <g className="grid">{[1, 2].map(k => <line key={k} x1="0" x2={W} y1={(H * k) / 3} y2={(H * k) / 3} />)}</g>}
        {ticks.map(t => <g key={t} className="tick"><line x1="0" x2={W} y1={y(t)} y2={y(t)} /><text x="-7" y={y(t) + 3.5} textAnchor="end">{t ? formatWon(t).replace(/ ?원$/, '') : 0}</text></g>)}
        {low < 0 && <rect x="0" y={y(0)} width={W} height={H - y(0)} className="minus" />}
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="zero" />
        {filled && !two && <path d={band(zero, lines[0])} fill={`url(#${id})`} />}
        {two && <><path d={band(zero, base)} fill={pale} /><path d={band(base, lines[0])} fill={colors[0]} fillOpacity=".5" /></>}
        {hasTarget && <line x1="0" x2={W} y1={y(tg)} y2={y(tg)} className="goal" />}
        {namedEnd && hasTarget && end < tg && <line x1={W} x2={W} y1={y(tg)} y2={y(end)} className="date-guide" />}
        {p.eventLines && [...ev.keys()].map(j => <line key={'e' + j} x1={x(j)} x2={x(j)} y1="0" y2={H} className="date-guide" />)}
        {lines.map((l, i) => <path key={i} d={path(l, i)} className="curve" stroke={colors[i % 6]} />)}
        {!p.eventLines && [...ev.keys()].map(j => <circle key={'e' + j} cx={x(j)} cy={y(lines[0][j])} r="3.4" className={'ev' + (j === cursor ? ' on' : '')} />)}
        {cursor == null && lines.map((l, i) => <g key={i}><circle className="halo" cx={x(times[i][at(l)])} cy={y(l[at(l)])} r="11" fill={colors[i % 6]} /><circle cx={x(times[i][at(l)])} cy={y(l[at(l)])} r="5" fill={colors[i % 6]} stroke="#fff" strokeWidth="2.5" /></g>)}
        {cursor != null && <line x1={x(cursor)} x2={x(cursor)} y1="0" y2={H} className="cross" />}
        {points.map(({ value, series }) => <g key={series}><circle className="halo" cx={x(cursor)} cy={y(value)} r="11" fill={colors[series % 6]} /><circle cx={x(cursor)} cy={y(value)} r="5.5" fill={colors[series % 6]} stroke="#fff" strokeWidth="2.5" /></g>)}
        {hasTarget && p.targetLabel && <text className="goal-label" x={tg === 0 ? 4 : W - 2} y={y(tg) - 7} textAnchor={tg === 0 ? 'start' : 'end'}>{p.targetLabel}</text>}
        {namedEnd && cursor == null && <text className="goal-label" x={W - 8} y={Math.min(H - 2, y(end) + 18)} textAnchor="end">{lab(last)} {names[0]} {formatWon(end)}</text>}
      </svg>
      <figcaption className={cursor != null ? 'live' : undefined} aria-live="polite">{cursor != null
        ? <span className="pill"><span>{lab(cursor)}</span>{ev.has(cursor) && <em>{ev.get(cursor).join(', ')}</em>}<b>{two ? `${layer[0]} ${formatWon(base[points[0].at])} · ${layer[1]} ${formatWon(points[0].value - base[points[0].at])}` : points.map(({ value, series }) => (names[series] ? names[series] + ' ' : '') + formatWon(value)).join(' · ')}</b></span>
        : lines.length > 1 || namedEnd ? <><span>{lab(first)}</span>{lines.length > 1 && !paired && !p.axis && <b>{formatWon(low)} ~ {formatWon(top)}</b>}<span>{lab(last)}</span></>
        : <><span>{lab(first)}</span><b>{p.mark === 'min' && '가장 적을 때 '}{formatWon(lines[0][at(lines[0])])}</b><span>{lab(last)}</span></>}</figcaption>
      {lines.length > 1 && <ul>{lines.map((l, i) => <li key={i}><i style={{ background: colors[i % 6] }} />{names[i] ?? i + 1}{p.mark === 'min' && <small>가장 적을 때 · {lab(times[i][at(l)])}</small>}<b>{wonsFor(lines.map(x => x[at(x)]))(l[at(l)])}</b></li>)}</ul>}
      {two && <ul><li><i style={{ background: pale }} />{layer[0]}<b>{formatWon(base.at(-1))}</b></li><li><i style={{ background: colors[0], opacity: 0.5 }} />{layer[1]}<b>{formatWon(lines[0].at(-1) - base.at(-1))}</b></li></ul>}
    </figure>
  );
}

function StepsView(p) {
  const [k, setK] = useState(0), titles = list(p.titles), texts = list(p.texts), n = titles.length, at = Math.min(k, n - 1);
  if (!n) return null;
  return (
    <div className="im-steps" style={tone(p)}>
      <div className="dots" aria-hidden="true">{titles.map((_, i) => <i key={i} className={i <= at ? 'on' : ''} />)}</div>
      <div className="now" aria-live="polite"><span>{at + 1} / {n} 단계</span><b>{titles[at]}</b>{texts[at] && <p>{texts[at]}</p>}</div>
      <div className="nav"><button type="button" disabled={at === 0} onClick={() => setK(at - 1)}>이전</button><button type="button" className="go" disabled={at === n - 1} onClick={() => setK(at + 1)}>다음</button></div>
    </div>
  );
}
function TodoView(p) {
  const items = list(p.items).map(String), [done, setDone] = useState({}), n = items.filter((_, i) => done[i]).length;
  return (
    <div className="im-todo" style={tone(p)}>
      <div className="im-progress im-vis bar">
        <div className="head"><span>{p.label}</span><b>{n}개 <small>/ {items.length}개</small></b></div>
        <div className="im-track" role="img" aria-label={`${items.length}개 중 ${n}개 함`}><i style={{ width: (items.length ? n / items.length : 0) * 100 + '%' }} /></div>
      </div>
      <ul>{items.map((t, i) => <li key={i}><label><input type="checkbox" checked={!!done[i]} onChange={() => setDone({ ...done, [i]: !done[i] })} /><span>{t}</span></label></li>)}</ul>
    </div>
  );
}

const dash = (len, from, f) => ({ strokeDasharray: `${Math.max(0, f) * len} ${len}`, strokeDashoffset: -from * len }); // 길이 len짜리 선에서 from부터 f만큼만 칠한다
export function Progress(p) {
  const rawValue = Number(p.value), rawMax = Number(p.max);
  const v = Number.isFinite(rawValue) ? rawValue : 0, max = Number.isFinite(rawMax) ? rawMax : 0;
  const reached = Number(Number.isFinite(rawValue) && Number.isFinite(rawMax) && v >= 0);
  const ratio = max > 0 ? v / max : reached;
  const f = Number.isFinite(ratio * 100) ? ratio : reached;
  const text = <b>{fmt(v, p.unit)} <small>/ {fmt(max, p.unit)}</small></b>, pct = Math.round(f * 100) + '%';
  const label = p.label ? `${p.label} ${pct}` : pct;
  const over = f > 1 ? Math.min(1, Math.max(f - 1, 0.03)) : 0; // 기준을 넘으면 넘친 만큼을 진한 색으로 겹친다. 1%처럼 작아도 보이게 최소 3%로 그린다
  if (p.shape === 'ring' || p.shape === 'half') {
    const half = p.shape === 'half', R = 42, len = (half ? Math.PI : 2 * Math.PI) * R, d = half ? `M 8 54 A ${R} ${R} 0 0 1 92 54` : `M 50 8 A ${R} ${R} 0 1 1 49.99 8`;
    return (
      <figure className={'im-progress im-vis ' + p.shape} style={tone(p)}>
        <svg viewBox={half ? '0 0 100 60' : '0 0 100 100'} role="img" aria-label={label}>
          <path d={d} className="im-track" /><path d={d} className="fill" style={dash(len, 0, Math.min(1, f))} />
          {/* 넘친 만큼은 끝에 겹친다. 원은 끝이 곧 시작(맨 위)이고, 반원은 오른쪽 끝이다 */}
          {over > 0 && <><path d={d} className="gap" style={dash(len, half ? 1 - over - 0.02 : 0, over + 0.02)} /><path d={d} className="over" style={dash(len, half ? 1 - over : 0.008, over)} /></>}
          <text x="50" y={half ? 40 : 53} textAnchor="middle">{pct}</text>
          <text className="gauge-caption" x="50" y={half ? 53 : 68} textAnchor="middle">기준 대비</text>
        </svg>
        <figcaption>{p.label && <span>{p.label}</span>}{text}{over > 0 && <em className="im-over">기준보다 +{fmt(v - max, p.unit)} 더</em>}</figcaption>
      </figure>
    );
  }
  return (
    <div className="im-progress im-vis bar" style={tone(p)}>
      <div className="head"><span>{p.label}</span>{text}</div>
      <div className="im-track" role="img" aria-label={label}><i style={{ width: Math.max(0, Math.min(1, f)) * 100 + '%' }} />{over > 0 && <i className="over" style={{ width: over * 100 + '%' }} />}</div>
      {over > 0 && <em className="im-over">기준보다 +{fmt(v - max, p.unit)} 더</em>}
    </div>
  );
}

export const IM_PARTS = [
  part('Stat', p => p.value == null || p.value === '' ? null : (
    <div className={`im-stat ${p.size ?? 'md'} ${p.style ?? 'plain'}`} style={tone(p)}>
      <span className="l">{plain(p.label)}</span><b>{fmt(p.value, p.unit)}</b>{plain(p.sub) && <span className="s">{plain(p.sub)}</span>}
    </div>
  )),
  part('Tag', p => <span className={'im-tag ' + (p.status ?? 'neutral')}>{MARK[p.status] && <i>{MARK[p.status]}</i>}{p.text}</span>),
  part('Callout', p => {
    if (!plain(p.text) || holey(p.title)) return null;
    const st = STATUS.includes(p.status) ? p.status : 'info';
    return <div className={'im-callout ' + st}><i>{MARK[st]}</i><p>{plain(p.title) && <b>{plain(p.title)}</b>}{p.text}</p></div>;
  }),
  part('Progress', Progress),
  part('Share', p => {
    // 조각이나 범례 행을 누르면 그 항목을 고정해 둘 다 강조한다. 같은 것을 다시 누르면 풀린다
    const [active, setActive] = useState(null), toggle = i => () => setActive(active === i ? null : i);
    const labels = list(p.labels), vs = nums(p.values), hasNegative = vs.some(v => v < 0), total = vs.reduce((a, b) => a + b, 0) || 1;
    const tones = list(p.tones), color = i => TONE[tones[i]] ?? SERIES[i % 6];
    let cumulative = 0;
    const percentages = vs.map(v => { const before = Math.round(cumulative / total * 100); cumulative += v; return Math.round(cumulative / total * 100) - before; });
    const hold = i => ({ 'data-dim': active != null && active !== i || undefined, 'data-on': active === i || undefined, onClick: toggle(i) });
    const legend = <ul>{labels.map((l, i) => (
      <li key={i} style={{ '--c': color(i) }} {...hold(i)} {...tap(active === i, toggle(i))}><i style={{ background: color(i) }} /><span>{l}</span><b>{p.exact && Number.isFinite(vs[i]) ? `${num(vs[i])}원` : formatWon(vs[i])}</b>{!hasNegative && <small>{percentages[i]}%</small>}</li>
    ))}</ul>;
    if (hasNegative) return <figure className="im-share im-vis amounts"><figcaption>음수 금액이 있어 금액만 보여드려요.</figcaption>{legend}</figure>;
    if (vs.filter(v => v > 0).length < 2) return <figure className="im-share im-vis">{legend}</figure>; // 한 조각뿐이면 띠·도넛이 보여 줄 것이 없다
    if (p.shape === 'donut') {
      const R = 38, C = 2 * Math.PI * R, name = String(labels[active] ?? ''); let at = 0;
      return (
        <figure className="im-share im-vis donut">
          <svg viewBox="0 0 100 100" role="img" aria-label="구성 비율">
            <circle className="bed" cx="50" cy="50" r={R} />
            {vs.map((v, i) => { const len = (v / total) * C, el = v > 0 && <circle key={i} {...hold(i)} cx="50" cy="50" r={R} stroke={color(i)} strokeDasharray={`${Math.max(0, len - 1.8)} ${C}`} strokeDashoffset={-at} transform="rotate(-90 50 50)" />; at += len; return el; })}
            {active != null
              ? <><text className="name" x="50" y="45" textAnchor="middle">{name.length > 7 ? name.slice(0, 6) + '…' : name}</text><text className="pct" x="50" y="62" textAnchor="middle">{percentages[active]}%</text></>
              : p.center && <text x="50" y="54" textAnchor="middle">{p.center}</text>}
          </svg>{legend}
        </figure>
      );
    }
    // 띠 조각 글자는 바탕색 밝기에 맞춰 흰색·잉크색을 고른다
    const ink = hex => { const n = parseInt(hex.slice(1), 16), [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255]; return 0.299 * r + 0.587 * g + 0.114 * b < 150 ? '#fff' : '#1A1A1A'; };
    return <figure className="im-share im-vis band"><div className="band" role="img" aria-label="구성 비율">{vs.map((v, i) => v > 0 && <i key={i} {...hold(i)} style={{ flexGrow: v, background: color(i), color: ink(color(i)) }}>{v / total >= .11 && `${percentages[i]}%`}</i>)}</div>{legend}</figure>;
  }),
  part('Timeline', p => {
    const dates = list(p.dates), labels = list(p.labels), vs = list(p.values), fd = dayFormat(dates);
    const day = d => (fd === formatDay ? formatDay(d).replace('월 ', '/').replace('일', '') : fd(d));
    const w = wonsFor(vs); return <ol className="im-timeline im-vis" style={tone(p)}>{labels.map((l, i) => <li key={i}><time>{day(dates[i])}</time><span>{l}</span>{vs[i] != null && <b>{w(vs[i])}</b>}</li>)}</ol>;
  }),
  part('Compare', p => {
    const labels = list(p.labels), vs = list(p.values), notes = list(p.notes);
    if (vs.every(v => v == null || v === '')) return null;
    // 값이 없는 카드(예: 지원 지역 밖이라 정책 금액이 없을 때)는 빈 카드로 두지 않고 뺀다. 둘은 나란히, 셋 이상은 한 줄씩 목록으로
    const n = vs.filter(v => v != null && v !== '').length;
    return <div className={'im-compare im-vis ' + (n === 2 ? 'pair' : n > 2 ? 'rows' : 'one')} style={tone(p)}>{labels.map((l, i) => vs[i] != null && vs[i] !== '' && <div key={i} className={i === p.best ? 'best' : ''}><span>{l}</span><b>{fmt(vs[i], p.unit)}</b>{notes[i] && <small>{notes[i]}</small>}</div>)}</div>;
  }),
  part('KeyValue', p => { const vs = list(p.values), us = list(p.units), unitOf = i => us[i] || p.unit, isWon = i => typeof vs[i] === 'number' && (unitOf(i) === '원' || (!unitOf(i) && Number.isInteger(vs[i]) && Math.abs(vs[i]) >= 1000)), w = wonsFor(vs.filter((v, i) => isWon(i))); return <dl className="im-kv">{list(p.labels).map((l, i) => <div key={i}><dt>{l}</dt><dd>{isWon(i) ? w(vs[i]) : fmt(vs[i], unitOf(i))}</dd></div>)}</dl>; }),
  part('Bars', p => {
    // 세로 막대는 처음에 가장 큰 막대를 강조하고, 다른 막대를 누르면 그 막대로 옮긴다. 가로 막대는 보기만 하는 목록이다
    const vs = nums(p.values), max = Math.max(...vs.map(Math.abs), 1), size = v => (Math.abs(v) / max) * 100 + '%', biggest = vs.findIndex(v => Math.abs(v) === max);
    const [pick, setPick] = useState(null), active = pick ?? biggest;
    const total = vs.reduce((sum, v) => sum + Math.abs(v), 0);
    const w = wonsFor(vs), tones = list(p.tones), c = i => (TONE[tones[i]] ? { '--tone': TONE[tones[i]] } : undefined), one = vs.length < 2; // 막대 하나는 비교할 것이 없어 이름과 금액만
    return p.direction === 'vertical'
      ? <ul className="im-bars im-vis vertical" style={tone(p)}>{list(p.labels).map((l, i) => <li key={i} style={c(i)} data-active={i === active || undefined} {...tap(i === active, () => setPick(i))}><b>{w(vs[i])}</b>{!one && <i style={{ height: size(vs[i]) }} />}<span>{l}</span></li>)}</ul>
      : <ul className="im-bars im-vis horizontal" style={tone(p)}>{list(p.labels).map((l, i) => <li key={i} style={c(i)}><span>{l}</span><b>{w(vs[i])}</b>{!one && <><small aria-label="전체 금액 중 비율">{total ? Math.round(Math.abs(vs[i]) / total * 100) : 0}%</small><span className="trk" aria-hidden="true"><i style={{ width: size(vs[i]) }} /></span></>}</li>)}</ul>;
  }),
  part('LineChart', p => <Chart {...p} />),
  part('Checklist', p => (
    <ul className="im-check">{list(p.items).map((it, i) => <li key={i} className={it.status}><i>{{ met: '✓', unmet: '✕' }[it.status] ?? '?'}</i><span>{it.label}{it.missing && <small>{it.missing}</small>}</span></li>)}</ul>
  )),
  part('Notes', p => {
    const items = <ul className="im-notes">{list(p.items).map((s, i) => <li key={i}>{String(s)}</li>)}</ul>;
    return p.fold && p.title ? <details className="im-fold"><summary>{p.title}</summary>{items}</details> : <div>{p.title && <p className="im-notes-title">{p.title}</p>}{items}</div>;
  }),
  part('Choice', p => {
    const labels = list(p.labels);
    return (
      <div className="im-choice">
        {p.label && <span>{p.label}</span>}
        <div role="group" aria-label={p.label}>{list(p.values).map((v, i) => <button key={i} type="button" aria-pressed={Number(p.value) === Number(v)} onClick={() => p.setValue?.(Number(v))}>{labels[i] ?? String(v)}</button>)}</div>
      </div>
    );
  }),
  part('AmountSlider', p => {
    const id = useId();
    const max = Math.max(0, Number(p.max) || 0), value = Math.min(max, Math.max(0, Number(p.value) || 0));
    return (
      <div className="a2ui-slider-container" style={tone(p)}>
        <div className="a2ui-slider-header"><label htmlFor={id}>{p.label}</label><strong className="im-amount-value">{formatWon(value)}</strong></div>
        <input id={id} type="range" min={0} max={max} step={max % 100_000 === 0 ? 100_000 : max % 10_000 === 0 ? 10_000 : 1} value={value}
          disabled={!max || !p.setValue} aria-valuetext={formatWon(value)} style={{ '--p': `${max ? value / max * 100 : 0}%` }}
          onChange={e => p.setValue?.(Number(e.target.value))} />
      </div>
    );
  }),
  part('Waterfall', p => {
    const labels = list(p.labels), vs = nums(p.values);
    const total = Number(p.total ?? vs.reduce((sum, amount) => sum + amount, 0));
    const remaining = vs.at(-1) ?? total;
    return (
      <dl className="im-cash-flow" style={tone(p)}>
        <div className="cash-start"><dt>{p.label}</dt><dd>{num(total)}원</dd></div>
        {vs.slice(0, -1).map((amount, i) => (
          <div key={i}>
            <dt>{labels[i]}</dt>
            <dd>{amount > 0 ? '−' : amount < 0 ? '+' : ''}{num(Math.abs(amount))}원</dd>
          </div>
        ))}
        <div className={`cash-result${remaining < 0 ? ' short' : ''}`} aria-live="polite" aria-atomic="true">
          <dt>{remaining < 0 ? '부족한 돈' : labels.at(-1) || '남는 돈'}</dt>
          <dd>{num(Math.abs(remaining))}원</dd>
        </div>
      </dl>
    );
  }),
  part('Steps', p => <StepsView {...p} />),
  part('Todo', p => <TodoView {...p} />),
  // 누르면 그 문장이 다음 질문이 된다. 화면 칸이 'im-ask' 이벤트로 받는다
  part('FollowUps', p => (
    <div className="im-follow">{list(p.items).map((q, i) => <button key={i} type="button" onClick={e => { e.currentTarget.setAttribute('aria-pressed', 'true'); e.currentTarget.dispatchEvent(new CustomEvent('im-ask', { bubbles: true, detail: q })); }}>{q}</button>)}</div>
  )),
];
if (IM_PARTS.length !== Object.keys(PARTS).length) throw new Error('parts.js의 부품과 그림 개수가 다르다');
