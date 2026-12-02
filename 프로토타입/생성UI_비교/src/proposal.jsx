// "고르는 중" 탭: ① 넘친 가로 막대 2차 안 ② UI 스킬에서 가져온 제안(지금 / 고친 뒤). ChatGPT 화면에서 가져온 6개는 실제 부품으로 옮겼다(부품 견본 탭).
// 고른 것만 im-parts.jsx·im.css에 옮기고, 이 파일과 a2ui-test.jsx의 '고르는 중' 탭은 지운다.
import { useState } from 'react';
import { ImPane } from './im.jsx';
import { formatWon } from './im-parts.jsx';

const DARK = 'color-mix(in srgb,var(--tone) 58%,#000)', PALE = 'color-mix(in srgb,var(--tone) 14%,#fff)';
const CSS = `
.pick .phone{height:auto}
.pick .hint{font-size:12px;font-weight:700;margin:0 0 6px}
.pv{display:grid;gap:20px}
.pv .pct{font-size:12px;font-weight:700;margin:0 0 -14px}
.pv .im-track i,.pv .thin i,.pv .laps i,.pv .fat b,.pv .ref,.pv .stamp u{transition:width .2s ease-out,left .2s ease-out}
.pv-slide{max-width:440px;margin-bottom:18px;border:1px solid var(--line)}
.pv .thin{display:flex;align-items:center;gap:8px;margin-top:5px}
.pv .thin span{flex:1;height:4px}
.pv .thin i,.pv .laps i{display:block;height:4px;border-radius:2px;background:${DARK}}
.pv small{font-size:12px;font-weight:700}
.pv .laps{display:grid;grid-template-columns:1fr auto;gap:3px 8px;align-items:center;margin-top:5px}
.pv .laps span{grid-column:1;height:4px;border-radius:2px;background:#eef1f4}
.pv .laps small{grid-column:2;grid-row:1/span 3}
.pv .im-track.fat{height:16px;border-radius:8px}
.pv .im-track.fat i{border-radius:8px}
.pv .fat b{position:absolute;left:4px;top:6px;height:4px;border-radius:2px;max-width:calc(100% - 8px)}
.pv .fat .in0{background:rgba(255,255,255,.9)}.pv .fat .in1{background:${DARK}}
.pv .badge{position:relative}
.pv .badge em{position:absolute;right:-4px;top:12px;transform:translateY(-50%);font-style:normal;font-size:12px;font-weight:780;color:#fff;background:${DARK};border-radius:999px;padding:2px 9px;box-shadow:0 0 0 2px #fff;white-space:nowrap}
.pv .im-track.split{display:flex;background:none;overflow:visible}
.pv .im-track.split i{flex:none}
.pv .im-track.split i:last-child{flex:1;background:${DARK}}
.pv .stamp{position:relative}
.pv .stamp u{position:absolute;top:12px;transform:translate(-50%,-50%);width:20px;height:20px;border-radius:50%;background:var(--tone);color:#fff;font-size:12px;font-weight:780;display:grid;place-items:center;text-decoration:none;box-shadow:0 0 0 2px #fff}
.pv .ref{min-width:max-content;margin-top:5px;text-align:right}
.pv .ref span{display:block;height:4px;border-radius:2px;background:#152a3c;opacity:.4}
.ticks{display:flex;gap:3px;height:24px;margin-top:8px;align-items:flex-end}
.ticks i{flex:1;height:18px;border-radius:1.5px;background:var(--tone)}
.ticks i.off{background:#e3e8ee}.ticks i.ex{background:${DARK}}.ticks i.goal{height:24px;background:#152a3c}

.pp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(560px,100%),1fr));gap:30px 26px;align-items:start}
.pp{margin:0}
.pp figcaption{margin:0 0 8px}
.pp figcaption b{display:block;font-weight:780}
.pp figcaption small{font-size:13px;font-weight:600}
.pp .pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:start}
@media (max-width:600px){.pp .pair{grid-template-columns:minmax(0,1fr)}}
.pp .blank{margin:0;padding:40px 0;text-align:center;font-size:13px;font-weight:600}
.pp .again{border:1px solid var(--line);border-radius:999px;background:#fff;padding:3px 12px;font:inherit;font-size:12px;font-weight:700;color:inherit;cursor:pointer;margin:0 0 6px 8px}

.fx1 .im-stat b{font-variant-numeric:normal}
.fx3 .im-stat b{font-weight:620}.fx3 a2ui-basic-column>a2ui-basic-text:first-child .a2ui-text{font-weight:650}
.fx4 .im-progress .im-track{stroke:${PALE}}.fx4 .im-progress.bar .im-track{background:${PALE}}
.fx6 .im-progress.ring figcaption{flex-direction:column;align-items:center;gap:0;text-align:center}
.fx12 .a2ui-button,.fx12 .im-follow button{transition:transform .16s ease-out}
.fx12 .a2ui-button:active,.fx12 .im-follow button:active{transform:scale(.97)}
.fx13 .im-progress .fill{transition:stroke-dasharray .28s ease-out}.fx13 .im-progress.bar .im-track i{transition:width .28s ease-out}
.fx14 .im-notes li{border-left:0;padding-left:14px;position:relative}
.fx14 .im-notes li::before{content:"";position:absolute;left:3px;top:.62em;width:4px;height:4px;border-radius:50%;background:#5b6b7a}
.fx15 .im-follow button{min-height:44px;padding:10px 16px}
@keyframes pp-rise{from{opacity:0;transform:translateY(8px)}}
@keyframes pp-fade{from{opacity:0}}
@keyframes pp-grow{from{transform:scaleX(.15);opacity:0}}
@keyframes pp-draw{from{stroke-dashoffset:600}}
@keyframes pp-shim{to{background-position:-200% 0}}
.fx11 a2ui-basic-column>*{animation:pp-rise .3s ease-out both}
.fx11 a2ui-basic-column>:nth-child(2){animation-delay:.06s}.fx11 a2ui-basic-column>:nth-child(3){animation-delay:.12s}.fx11 a2ui-basic-column>:nth-child(4){animation-delay:.18s}
.fx11 .im-bars i{transform-origin:left;animation:pp-grow .5s ease-out .2s both}
.fx11 .im-chart .curve{stroke-dasharray:600;animation:pp-draw .7s ease-out .3s both}
.fx11 .im-chart svg>path:not(.curve),.fx11 .im-chart circle{animation:pp-fade .4s ease-out .7s both}
@media (prefers-reduced-motion:reduce){.fx11 *{animation:none!important}}

.row2{display:flex;gap:10px}.row2>*{flex:1;min-width:0}
.delta{display:inline-flex;flex-wrap:wrap;align-items:center;gap:0 4px;justify-self:start;margin-top:4px;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;background:color-mix(in srgb,var(--c) 14%,#fff)}
.delta.good{--c:#0b7a4b}.delta.bad{--c:#a33439}
.delta i{font-style:normal;font-size:10px;color:var(--c)}.delta small{font-weight:600}
.tile{background:#f5f7f9;border-radius:16px;padding:10px}
.tile-h,.tile-f{display:flex;justify-content:space-between;font-size:13px;font-weight:650}
.tile-h{padding:2px 6px 8px}.tile-f{margin-top:8px}
.tile-in{background:#fff;border-radius:12px;padding:14px}
.tile-n{margin:0}.tile-n b{font-size:26px;font-weight:780;letter-spacing:-.03em}.tile-n small{font-size:13px;font-weight:600}
.rank{list-style:none;margin:0;padding:0}
.rank li{display:grid;grid-template-columns:1fr auto 38px;gap:0 8px;align-items:baseline;padding:9px 4px 0;font-size:14px;font-weight:650;border-radius:8px}
.rank li:hover{background:#f5f7f9}
.rank b{font-weight:780}.rank small{text-align:right;font-weight:600;font-size:12px}
.rank i{grid-column:1/-1;display:block;height:3px;border-radius:2px;background:#eef1f4;margin-top:7px}
.rank u{display:block;height:100%;border-radius:2px;background:var(--tone);opacity:.75}.rank li:hover u{opacity:1}
.cols{display:flex;align-items:flex-end;gap:6px;height:170px}
.cols button{flex:1;display:flex;flex-direction:column;align-items:center;height:100%;gap:4px;border:0;background:none;padding:0;font:inherit;font-size:12px;font-weight:650;color:inherit;cursor:pointer}
.cols b{height:18px;font-weight:780;white-space:nowrap}
.cols div{flex:1;min-height:0;width:100%;display:flex;align-items:flex-end;justify-content:center}
.cols i{display:block;width:24px;min-height:8px;border-radius:6px 6px 0 0;background:linear-gradient(var(--tone) 0 6px,color-mix(in srgb,var(--tone) 24%,#fff) 6px);transition:background .15s}
.cols .on i{background:var(--tone)}
.seg2 .band{height:28px}
.seg2 .band i{min-width:0;border-radius:4px;display:grid;align-items:center;padding-left:7px;font-style:normal;font-size:12px;font-weight:780;transition:opacity .15s}
.seg2 li{grid-template-columns:10px 1fr auto;transition:opacity .15s}
.seg2 .dim{opacity:.35}
.cmp{display:grid;gap:6px}
.cmp>div{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border-radius:12px;background:#f5f7f9;font-size:14px;font-weight:650}
.cmp small{display:block;font-size:12px;font-weight:600}
.cmp b{font-size:18px;font-weight:780;letter-spacing:-.03em;white-space:nowrap}
.cmp .best{background:color-mix(in srgb,var(--tone) 12%,#fff)}
.cmp .im-tag{margin-top:4px}
.skel{display:grid;gap:14px}
.skel i{display:block;height:12px;border-radius:6px;background:linear-gradient(90deg,#eef1f4 25%,#f7f9fb 50%,#eef1f4 75%);background-size:200% 100%;animation:pp-shim 1.4s linear infinite}
`;

/* ── ① 넘친 가로 막대 ── */
const MAX = 300000, FIXED = [309000, 360000, 750000], N = 44;
const w = x => ({ width: Math.min(1, Math.max(0, x)) * 100 + '%' });
const base = f => Math.min(1 / f, 0.97); // 축을 넘친 값까지 늘렸을 때 기준(100%)이 놓이는 자리. 넘친 쪽은 최소 3%
const over = (f, i = 0) => Math.max(f - 1 - i, 0.03); // 기준을 넘은 비율. i = 몇 바퀴째
const plus = v => <small>+{formatWon(v - MAX)}</small>;
const Full = ({ f }) => <div className="im-track"><i style={w(f)} /></div>;
const Ticks = ({ f }) => {
  const goal = f > 1 ? Math.round(N * base(f)) : N, on = f > 1 ? N : Math.round(N * f);
  return <div className="ticks">{Array.from({ length: N }, (_, i) => <i key={i} className={i >= on ? 'off' : i >= goal ? 'ex' : f > 1 && i === goal - 1 ? 'goal' : ''} />)}</div>;
};
const PLANS = [
  ['B · 1차 안 (비교용): 아래 얇은 줄 하나', (f, v) => <><Full f={f} />{f > 1 && <div className="thin"><span><i style={w(over(f))} /></span>{plus(v)}</div>}</>],
  ['B1 · 겹줄: 100%를 더 넘을 때마다 얇은 줄이 한 줄씩', (f, v) => <><Full f={f} />{f > 1 && <div className="laps">{Array.from({ length: Math.min(3, Math.ceil(f - 1)) }, (_, i) => <span key={i}><i style={w(over(f, i))} /></span>)}{plus(v)}</div>}</>],
  ['B2 · 속 줄: 굵은 막대 안에 두 바퀴째 줄', f => <div className="im-track fat"><i style={w(f)} />{f > 1 && Array.from({ length: Math.min(2, Math.ceil(f - 1)) }, (_, i) => <b key={i} className={'in' + i} style={w(over(f, i))} />)}</div>],
  ['E · 끝 배지: 막대 끝에 넘친 금액이 튀어나옴', (f, v) => <div className="badge"><Full f={f} />{f > 1 && <em>+{formatWon(v - MAX)}</em>}</div>],
  ['F · 달성 도장: 기준 자리에 ✓, 그 뒤는 덤', f => f <= 1 ? <Full f={f} /> : <div className="stamp"><div className="im-track split"><i style={w(base(f))} /><i /></div><u style={{ left: base(f) * 100 + '%' }}>✓</u></div>],
  ['G · B 뒤집기: 굵은 막대가 내 실적, 얇은 줄이 기준', f => f <= 1 ? <Full f={f} /> : <><Full f={1} /><div className="ref" style={w(base(f))}><span /><small>기준 {formatWon(MAX)}</small></div></>],
  ['H · 눈금 막대: 잘게 나눈 눈금, 기준 자리는 긴 눈금', f => <Ticks f={f} />],
];
const Bar = ({ v, tag, draw }) => (
  <>
    <p className="pct">{tag}</p>
    <div className="im-progress im-vis bar">
      <div className="head"><span>이번 달 카드 실적</span><b>{formatWon(v)} <small>/ {formatWon(MAX)}</small></b></div>
      {draw(v / MAX, v)}
    </div>
  </>
);
function OverBars() {
  const [pct, setPct] = useState(135), live = Math.round((MAX * pct) / 100000) * 1000;
  return (
    <section className="gal">
      <h2 className="sec">1. 넘친 가로 막대 · 2차 안</h2>
      <p className="sub">B를 바탕으로 한 변형 3개(B1, B2, G)와 새 방식 3개(E, F, H). 슬라이더를 움직이면 모든 안이 같이 움직인다</p>
      <div className="im pv-slide">
        <div className="a2ui-slider-header"><span>직접 움직여 보기</span><b>{pct}%</b></div>
        <input type="range" min="50" max="300" value={pct} style={{ '--p': (pct - 50) / 2.5 + '%' }} onChange={e => setPct(+e.target.value)} aria-label="기준 대비 실적 비율" />
      </div>
      <div className="gal-grid">{PLANS.map(([name, draw]) => (
        <figure key={name}><figcaption>{name}</figcaption><div className="phone"><div className="im pv">
          <Bar v={live} tag={`슬라이더 값 ${pct}%`} draw={draw} />
          {FIXED.map(v => <Bar key={v} v={v} tag={Math.round((v / MAX) * 100) + '%일 때'} draw={draw} />)}
        </div></div></figure>
      ))}</div>
    </section>
  );
}

/* ── ② 스킬에서 가져온 제안 ── */
const SER = ['#185bb0', '#eb6834', '#1baf7a', '#8b5cf6'], ON = ['#fff', '#152a3c', '#152a3c', '#fff']; // 조각 색과 그 위 글자색
const Pane = ({ id, code, fix = '' }) => <div className={'phone ' + fix}><ImPane text={`<a2ui>\nsurface("${id}")\n${code}\n</a2ui>`} streaming={false} /></div>;
const Mock = ({ children, tone }) => <div className="phone"><div className="im" style={tone && { '--tone': tone }}>{children}</div></div>;
function Replay({ children }) {
  const [k, setK] = useState(0);
  return <><button type="button" className="again" onClick={() => setK(k + 1)}>다시 보기</button><div key={k}>{children}</div></>;
}
const Delta = ({ good, text }) => <span className={'delta ' + (good ? 'good' : 'bad')}><i>▲</i>{text} <small>지난달보다</small></span>;

const SPEND = [['월세', 450000], ['통신요금', 55000], ['대출 이자', 41333], ['관리비', 120000], ['카드 결제', 69800], ['보험료', 80000], ['용돈', 200000]];
const MONTHS = [['6월', 620000], ['7월', 540000], ['8월', 710000], ['9월', 580000], ['10월', 593000], ['11월', 245000]];
const PARTS4 = [['나갈 돈', 963333], ['생활비', 593000], ['저축', 500000], ['남는 돈', 43667]];
const RENT = [['지금 월세', 450000, '매달 내는 돈'], ['전세로 옮기면', 203250, '이자와 못 받는 예금 이자'], ['대구시 이자 지원', 93675, '지원을 받는 경우']];

function Rank() {
  const rows = [...SPEND].sort((a, b) => b[1] - a[1]), total = rows.reduce((s, r) => s + r[1], 0);
  return <ul className="rank">{rows.map(([l, v]) => <li key={l}><span>{l}</span><b>{formatWon(v)}</b><small>{Math.round((v / total) * 100)}%</small><i><u style={{ width: (v / rows[0][1]) * 100 + '%' }} /></i></li>)}</ul>;
}
function Cols() {
  const [hi, setHi] = useState(null), top = Math.max(...MONTHS.map(m => m[1])), show = hi ?? MONTHS.findIndex(m => m[1] === top);
  return (
    <div className="cols" onPointerLeave={() => setHi(null)}>{MONTHS.map(([l, v], i) => (
      <button key={l} type="button" className={i === show ? 'on' : ''} onPointerEnter={() => setHi(i)} onFocus={() => setHi(i)} aria-label={`${l} ${formatWon(v)}`}>
        <b>{i === show && formatWon(v)}</b><div><i style={{ height: (v / top) * 100 + '%' }} /></div><span>{l}</span>
      </button>
    ))}</div>
  );
}
function Seg() {
  const [hi, setHi] = useState(null), total = PARTS4.reduce((s, r) => s + r[1], 0), dim = i => (hi != null && hi !== i ? 'dim' : '');
  return (
    <figure className="im-share im-vis seg2" onPointerLeave={() => setHi(null)}>
      <div className="band" role="img" aria-label="구성 비율">{PARTS4.map(([l, v], i) => <i key={l} className={dim(i)} onPointerEnter={() => setHi(i)} style={{ flex: `${v} 1 0`, background: SER[i], color: ON[i] }}>{v / total >= 0.12 && Math.round((v / total) * 100) + '%'}</i>)}</div>
      <ul>{PARTS4.map(([l, v], i) => <li key={l} className={dim(i)} onPointerEnter={() => setHi(i)}><i style={{ background: SER[i] }} /><span>{l}</span><b>{formatWon(v)}</b></li>)}</ul>
    </figure>
  );
}

const STAT = 'Stat(label="깨서 갚으면 남는 돈", value=146716, unit="원", size="lg", style="tinted", tone="green")';
const BAR82 = 'Progress(label="이번 달 카드 실적", value=245000, max=300000, unit="원", shape="bar")';
const RING = 'Progress(label="내 저축 여력 / 매달 필요한 돈", value=543667, max=1030000, unit="원", shape="ring", tone="violet")';
const FOLLOW = 'FollowUps(["기한을 5년으로 늘리면?", "목표를 3,000만 원으로 줄이면?", "중간에 500만 원 꺼내 써도 돼?"])';
const SCREEN = `t = Text("이번 달 고정지출은 62만 원이에요")
s = Stat(label="월급날까지 쓸 수 있는 돈", value=783867, unit="원", size="lg", style="tinted", tone="teal")
b = Bars(labels=["월세", "관리비", "통신요금"], values=[450000, 120000, 55000], tone="teal")
c = LineChart(labels=project_balance("points[].on"), values=project_balance("points[].balance_won"), labelUnit="날짜", tone="teal")
root = Column([t, s, b, c])`;
const SLIDE = `$/v = 540000
g = Progress(label="내 저축 여력", value=$/v, max=1030000, unit="원", shape="ring", tone="violet")
b = Progress(label="내 저축 여력", value=$/v, max=1030000, unit="원", shape="bar", tone="violet")
s = Slider("저축 여력 바꿔 보기", 0, 1030000, $/v, 20)
root = Column([g, b, s])`;

// [제목, 출처와 이유, 지금 그릴 A2UI, 고친 뒤(글자면 그 CSS만 얹은 같은 화면, 아니면 새로 그린 것)]
const GROUPS = [
  ['2. 스킬 제안 · 숫자', [
    ['큰 숫자 자간 좁히기', 'dataviz: 큰 숫자 하나에는 같은 폭 숫자를 쓰지 않는다. 지금은 1 옆이 벌어져 보인다', `root = ${STAT}`, 'fx1'],
    ['변화 칩 붙이기', 'dataviz·dashboard-design: 값 옆에 "무엇보다 얼마" 변화를 칩으로. 색은 오르내림이 아니라 좋고 나쁨', `a = Stat(label="이번 달 쓴 돈", value=593000, unit="원", sub="지난달보다 13,000원 늘었어요", style="tinted", tone="blue")
b = Stat(label="이번 달 저축", value=500000, unit="원", sub="지난달보다 5만 원 늘었어요", style="tinted", tone="teal")
root = Row([a, b])`,
      <Mock><div className="row2">
        <div className="im-stat tinted"><span className="l">이번 달 쓴 돈</span><b>593,000원</b><Delta text="13,000원" /></div>
        <div className="im-stat tinted" style={{ '--tone': '#0e9aa7' }}><span className="l">이번 달 저축</span><b>50만 원</b><Delta good text="5만 원" /></div>
      </div></Mock>],
    ['굵기 한 단계 낮추기', 'unslop: 아주 굵은 글자는 AI가 만든 티가 난다. 굵기 대신 크기로 중요도를 나눈다', `t = Text("깨서 갚으면 14만 원이 남아요")
s = ${STAT}
root = Column([t, s])`, 'fx3'],
  ]],
  ['3. 스킬 제안 · 진행', [
    ['빈 칸을 같은 색 옅은 톤으로', 'dataviz: 게이지의 안 채운 부분은 회색이 아니라 같은 색의 옅은 톤', `a = ${BAR82}
b = ${RING}
root = Column([a, b])`, 'fx4'],
    ['눈금 막대와 남은 금액 한 줄', 'dashboard-design: 목표가 있는 숫자는 잘게 나눈 눈금 + "얼마 남았어요" 한 줄', `root = ${BAR82}`,
      <Mock><div className="tile">
        <div className="tile-h"><span>이번 달 카드 실적</span><span>11월 30일까지</span></div>
        <div className="tile-in"><p className="tile-n"><b>245,000원</b> <small>/ 30만 원</small></p><Ticks f={245000 / MAX} /><div className="tile-f"><span>55,000원 남았어요</span><b>82%</b></div></div>
      </div></Mock>],
    ['원 아래 글자를 두 줄로', 'dataviz: 글자가 어색하게 꺾이면 자리를 옮긴다. 지금은 이름과 금액이 한 줄에서 서로 밀린다', `root = ${RING}`, 'fx6'],
  ]],
  ['4. 스킬 제안 · 막대·구성·비교', [
    ['가로 막대를 큰 순서 목록으로', 'dataviz·dashboard-design: 큰 것부터 줄 세우고, 줄은 얇게, 비율(%)을 함께', `root = Bars(labels=${JSON.stringify(SPEND.map(r => r[0]))}, values=${JSON.stringify(SPEND.map(r => r[1]))}, tone="orange")`, <Mock tone="#eb6834"><Rank /></Mock>],
    ['세로 막대: 같은 굵기, 값은 하나만', 'dataviz: 모든 막대에 숫자를 달지 않는다. 가장 큰 것만 보이고, 짚으면 그 막대 값이 나온다', `root = Bars(labels=${JSON.stringify(MONTHS.map(r => r[0]))}, values=${JSON.stringify(MONTHS.map(r => r[1]))}, direction="vertical", tone="violet")`, <Mock tone="#8b5cf6"><Cols /></Mock>],
    ['구성 띠에 비율 적기', 'dataviz: 띠를 굵게 하고 자리가 되는 조각에 비율을 적는다. 짚으면 그 조각만 또렷해진다', `root = Share(labels=${JSON.stringify(PARTS4.map(r => r[0]))}, values=${JSON.stringify(PARTS4.map(r => r[1]))}, shape="band")`, <Mock><Seg /></Mock>],
    ['비교 카드 3장은 줄 목록으로', 'dataviz: 글자가 칸 밖으로 넘치면 안 된다. 지금은 3장일 때 금액이 카드를 뚫고 나간다', `root = Compare(labels=${JSON.stringify(RENT.map(r => r[0]))}, values=${JSON.stringify(RENT.map(r => r[1]))}, unit="원", notes=${JSON.stringify(RENT.map(r => r[2]))}, best=2, tone="teal")`,
      <Mock tone="#0e9aa7"><div className="cmp">{RENT.map(([l, v, note], i) => (
        <div key={l} className={i === 2 ? 'best' : ''}><span>{l}<small>{note}</small>{i === 2 && <span className="im-tag good"><i>✓</i>가장 적게 내요</span>}</span><b>{formatWon(v)}</b></div>
      ))}</div></Mock>],
  ]],
  ['5. 스킬 제안 · 움직임', [
    ['화면이 차례로 떠오르기', 'emil·oil-motion·unslop: 한꺼번에 툭 나오지 않고 0.3초 안에 차례로. 막대는 자라고 선은 그려진다', SCREEN, 'fx11', true],
    ['누르면 살짝 눌리기', 'emil: 누를 수 있는 것은 누르는 순간 3% 작아진다. 버튼과 칩을 눌러 보면 된다', `l = Text("이 금액으로 자동이체 걸기")
b = Button(l, "primary", Event("preview_auto_transfer", {monthly_won: 500000}))
f = ${FOLLOW}
root = Column([b, f])`, 'fx12'],
    ['슬라이더를 따라 부드럽게', 'oil-motion: 값이 바뀌면 처음부터 다시 그리지 않고 지금 자리에서 새 자리로 움직인다. 슬라이더를 움직여 보면 된다', SLIDE, 'fx13'],
  ]],
  ['6. 스킬 제안 · 목록·손가락', [
    ['기준 문장의 왼쪽 줄 없애기', '취향 메모(왼쪽 세로 줄 금지)·unslop: 줄 대신 작은 점', 'root = Notes(items=compare_break_vs_keep("basis"), title="비교 기준")', 'fx14'],
    ['다음 질문 칩을 손가락 크기로', 'ui-ux-pro-max: 누르는 곳은 높이 44 이상. 지금은 40', `root = ${FOLLOW}`, 'fx15'],
    ['답을 만드는 동안 뼈대 보여 주기', 'dashboard-design: 기다리는 동안 최종 화면과 같은 크기의 뼈대', null,
      <Mock><div className="skel"><i style={{ width: '70%', height: 22 }} /><i style={{ height: 92, borderRadius: 16 }} /><i style={{ width: '90%' }} /><i style={{ width: '55%' }} /><i style={{ width: '75%' }} /></div></Mock>],
  ]],
];

export function Proposal() {
  let n = 0;
  return (
    <div className="pick">
      <style>{CSS}</style>
      <OverBars />
      {GROUPS.map(([title, items]) => (
        <section key={title} className="gal">
          <h2 className="sec">{title}</h2>
          <div className="pp-grid">{items.map(([name, why, code, after, replay]) => {
            const id = ++n, fixed = typeof after === 'string' ? <Pane id={`a${id}`} code={code} fix={after} /> : after;
            return (
              <figure key={id} className="pp">
                <figcaption><b>{id} · {name}</b><small>{why}</small></figcaption>
                <div className="pair">
                  <div><p className="hint">지금</p>{code ? <Pane id={`n${id}`} code={code} /> : <div className="phone"><p className="blank">첫 부품이 올 때까지 빈 칸</p></div>}</div>
                  <div><p className="hint">고친 뒤{replay && ' (움직임은 다시 보기로)'}</p>{replay ? <Replay>{fixed}</Replay> : fixed}</div>
                </div>
              </figure>
            );
          })}</div>
        </section>
      ))}
    </div>
  );
}
