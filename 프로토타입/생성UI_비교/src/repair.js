// 모델이 쓴 A2UI 글자를 그리기 전에 검사하고 고친다. 화면 전체를 버리지 않고 틀린 조각만 뺀다.
// 값 사전(설계/catalog/fields.json)은 make_catalog.mjs가 아래 harvest()로 정답 화면에서 뽑아 만든다:
// 은행 계산마다 쓸 수 있는 칸, 그 칸의 화면용 이름, 조절 부품. 모델은 칸을 가리키기만 하고 이름과 조절 부품은 은행 것이 쓰인다.
const OPEN = '([{', CLOSE = ')]}', CONTROLS = ['Slider', 'AmountSlider', 'Choice'], BOX = ['Column', 'Row', 'List', 'Card'];

// 따옴표와 괄호 밖의 쉼표에서만 자른다
export function splitTop(s) {
  const out = []; let depth = 0, quote = false, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { cur += c; if (c === '\\') cur += s[++i] ?? ''; else if (c === '"') quote = false; continue; }
    if (c === '"') quote = true; else if (OPEN.includes(c)) depth++; else if (CLOSE.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const callOf = raw => {
  const m = /^(\w+)\(([\s\S]*)\)$/.exec(String(raw ?? '').trim());
  return m && { fn: m[1], args: splitTop(m[2]).map(a => { const k = /^(\w+)\s*=(?!=)\s*([\s\S]*)$/.exec(a); return k ? { key: k[1], raw: k[2] } : { raw: a }; }) };
};
const parse = body => body.split('\n').map(line => { const m = /^\s*(\$\/[\w/]+|\w+)\s*=\s*(.+?)\s*$/.exec(line); return m ? { name: m[1], raw: m[2] } : { line }; });
const json = raw => { try { return JSON.parse(raw); } catch { return undefined; } };
const str = raw => (typeof json(raw) === 'string' ? json(raw) : null);
const strs = raw => { const v = json(raw); return Array.isArray(v) && v.every(x => typeof x === 'string') ? v : null; };
const norm = p => p.replace(/\[\d+\]/g, '[]').replace(/^\[\]\./, '');
// 은행 함수 호출이면 { tool, picks, single }
const bankCall = (raw, tools) => {
  const c = callOf(raw); if (!c || !tools.includes(c.fn)) return null;
  const p = c.args.find(a => a.key === 'pick') ?? c.args.find(a => !a.key), one = p && str(p.raw), many = p && strs(p.raw);
  return { tool: c.fn, picks: many ?? (one != null ? [one] : []), single: one != null };
};
// 값 여러 개를 가리키는 두 가지 표기: tool(["칸", "칸"]) 한 번, 또는 [tool("칸"), tool("칸")]
const bankMany = (raw, tools) => {
  const one = bankCall(raw, tools); if (one) return one.single ? null : one.picks.map(p => ({ tool: one.tool, pick: p }));
  if (!String(raw ?? '').trim().startsWith('[')) return null;
  const each = splitTop(String(raw).trim().slice(1, -1)).map(x => bankCall(x, tools));
  return each.length && each.every(x => x?.single) ? each.map(x => ({ tool: x.tool, pick: x.picks[0] })) : null;
};
// 따옴표 밖에서 tool( ... )을 찾아 안쪽을 바꾼다
function mapCalls(raw, tools, f) {
  let out = '', i = 0, quote = false;
  while (i < raw.length) {
    const c = raw[i];
    if (quote) { out += c; if (c === '\\') out += raw[++i] ?? ''; else if (c === '"') quote = false; i++; continue; }
    if (c === '"') { quote = true; out += c; i++; continue; }
    const m = /^(\w+)\(/.exec(raw.slice(i));
    if (m && tools.includes(m[1]) && !/\w/.test(raw[i - 1] ?? '')) {
      let depth = 0, j = i + m[0].length - 1, q = false;
      for (; j < raw.length; j++) { const d = raw[j]; if (q) { if (d === '\\') j++; else if (d === '"') q = false; } else if (d === '"') q = true; else if (d === '(') depth++; else if (d === ')' && --depth === 0) break; }
      out += m[1] + '(' + f(m[1], raw.slice(i + m[0].length, j)) + ')'; i = j + 1; continue;
    }
    out += c; i++;
  }
  return out;
}

// 정답 화면에서 은행 계산별로 값의 이름, 조절 부품, 처음 값, 나눠 보기 띠를 뽑는다
export function harvest(md, tools) {
  const out = Object.fromEntries(tools.map(t => [t, { names: {}, controls: [], defaults: {}, split: [] }]));
  for (const [, body] of md.matchAll(/<a2ui>([\s\S]*?)<\/a2ui>/g)) {
    const st = parse(body).filter(s => s.name), counts = {};
    for (const s of st) for (const m of s.raw.matchAll(/(\w+)\(/g)) if (tools.includes(m[1])) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
    const tool = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    if (!tool) continue;
    const o = out[tool], paths = [];
    for (const s of st) {
      if (s.name.startsWith('$/')) { if (Number.isFinite(Number(s.raw))) o.defaults[s.name.slice(2)] ??= Number(s.raw); continue; }
      const c = callOf(s.raw); if (!c) continue;
      const arg = k => c.args.find(a => a.key === k)?.raw;
      if (CONTROLS.includes(c.fn)) {
        const path = c.fn === 'Slider' ? c.args[3]?.raw : arg('value');
        if (path?.startsWith('$/') && !o.controls.some(x => x.path === path)) { o.controls.push({ path, line: s.name + ' = ' + s.raw }); paths.push(path); }
        continue;
      }
      const label = str(arg('label')), labels = strs(arg('labels'));
      for (const v of [arg('value'), arg('total')].map(r => bankCall(r, tools))) if (v?.single && label != null && c.fn !== 'Progress') out[v.tool].names[norm(v.picks[0])] ??= label;
      const vs = bankCall(arg('values'), tools);
      if (vs && !vs.single && labels?.length === vs.picks.length) vs.picks.forEach((p, i) => { out[vs.tool].names[norm(p)] ??= labels[i]; });
    }
    if (!o.split.length) for (const s of st) if (callOf(s.raw)?.fn === 'Share' && paths.some(p => s.raw.includes(p))) { o.split.push(s.name + ' = ' + s.raw); break; }
  }
  return out;
}

// text: 모델이 쓴 글자. F: 값 사전. args: 질문에서 읽은 계산 인자. question: 고객 질문(질문에 나온 금액은 직접 써도 된다)
export function repair(text, F, { args = {}, question = '' } = {}) {
  const diag = { renamed: 0, unnamed: 0, dropped: [], swapped: 0, inserted: 0, controls: 0, money: 0 };
  const tools = Object.keys(F).filter(k => !k.startsWith('$')), parts = F.$components ?? [];
  const src = text.replace(/<\/a2ui\w+>/g, '</a2ui>'), open = src.indexOf('<a2ui>');
  if (open < 0) return { text, diag };
  const close = src.indexOf('</a2ui>', open), body = src.slice(open + 6, close < 0 ? undefined : close);
  let st = parse(body.replace(/^\n|\n$/g, ''));
  const swap = new Map(); // 부품 이름 → 대신 놓을 이름들. []이면 뺀다
  const drop = (s, why) => { swap.set(s.name, []); diag.dropped.push(s.name + ': ' + why); };
  const used = tools.filter(t => st.some(s => s.raw && new RegExp('\\b' + t + '\\(').test(s.raw)));
  const tool = used.sort((a, b) => F[b].controls.length - F[a].controls.length)[0];
  const f = tool ? F[tool] : null, ctl = f ? Object.fromEntries(f.controls.map(c => [c.path.slice(2), c.path])) : {};

  // 1) 조절 부품: Knobs·Split과 모델이 직접 만든 조절을 은행이 정한 조절 묶음으로 바꾼다. 없으면 결론 다음에 넣는다
  if (f?.controls.length) {
    const made = withSplit => parse([...(withSplit ? f.split : []), ...f.controls.map(c => c.line)].map(l => 'k_' + l).join('\n'));
    let placed = null;
    st = st.flatMap(s => {
      const fn = callOf(s.raw)?.fn;
      if (!['Knobs', 'Split', ...CONTROLS].includes(fn) || s.name?.startsWith('$/')) return [s];
      if (placed) { swap.set(s.name, []); return []; }
      placed = made(fn === 'Split'); swap.set(s.name, placed.map(x => x.name));
      if (CONTROLS.includes(fn)) diag.swapped++;
      return placed;
    });
    if (!placed) {
      placed = made(false); diag.inserted = placed.length;
      const root = st.findIndex(s => s.name === 'root');
      st.splice(root < 0 ? st.length : root, 0, ...placed);
      swap.set('$insert', placed.map(x => x.name));
    }
    // 처음 값: 질문에서 읽은 값 → 정답 화면의 값. 같은 경로에 모델이 적은 값은 지운다
    st = st.filter(s => !(s.name?.startsWith('$/') && s.name.slice(2) in ctl));
    const data = Object.keys(ctl).map(k => [k, args[k] ?? f.defaults[k]]).filter(([, v]) => v != null).map(([k, v]) => ({ name: '$/' + k, raw: String(v) }));
    st.splice(st.findIndex(s => s.line?.trim().startsWith('surface(')) + 1, 0, ...data);
  } else st = st.filter(s => { const fn = callOf(s.raw)?.fn; if (fn === 'Knobs' || fn === 'Split') { swap.set(s.name, []); return false; } return true; });

  // 2) 은행 함수 호출: 없는 칸을 가리키면 그 부품을 뺀다. 조절 값이 묶인 인자는 그 경로로 맞춘다
  const alias = {}; // 모델이 지은 경로 → 은행 조절의 경로. 버튼 인자처럼 함수 밖에서 쓴 곳도 함께 바꾼다
  for (const s of st) {
    if (!s.raw || s.name.startsWith('$/')) continue;
    const c0 = callOf(s.raw);
    if (c0 && /^[A-Z]/.test(c0.fn) && parts.length && !parts.includes(c0.fn)) { drop(s, '없는 부품 ' + c0.fn); continue; }
    let bad = '';
    const known = (t, p) => F[t].paths.includes(norm(p)) || (bad ||= `${t}에 없는 칸 ${p}`);
    s.raw = mapCalls(s.raw, tools, (t, inner) => {
      const a = splitTop(inner).map(x => { const k = /^(\w+)\s*=(?!=)\s*([\s\S]*)$/.exec(x); return k ? { key: k[1], raw: k[2] } : { raw: x }; });
      const pickArg = a.find(x => x.key === 'pick') ?? a.find(x => !x.key);
      for (const p of strs(pickArg?.raw) ?? [str(pickArg?.raw)].filter(x => x != null)) known(t, p);
      if (t !== tool || !f.controls.length) return inner;
      const rest = a.filter(x => x !== pickArg), vals = {};
      rest.filter(x => !x.key).forEach((x, i) => { if (F[t].params[i]) vals[F[t].params[i]] = x.raw; });
      rest.filter(x => x.key).forEach(x => { vals[x.key] = x.raw; });
      for (const [k, path] of Object.entries(ctl)) if (String(vals[k] ?? '').startsWith('$/') && vals[k] !== path) alias[vals[k]] = path;
      Object.assign(vals, ctl);
      return ['pick=' + (pickArg?.raw ?? '""'), ...F[t].params.filter(k => vals[k] != null).map(k => k + '=' + vals[k])].join(', ');
    });
    // 글자 안: ${tool(pick:'칸', 인자:값)}
    s.raw = s.raw.replace(/\$\{(\w+)\(([^()]*(?:\$\{[^}]*\}[^()]*)*)\)\}/g, (all, t, inner) => {
      if (!tools.includes(t)) return all;
      const p = /pick:\s*'([^']+)'/.exec(inner); if (p) known(t, p[1]);
      if (t !== tool || !f.controls.length) return all;
      let body2 = inner;
      for (const [k, path] of Object.entries(ctl)) { const re = new RegExp('\\b' + k + ':\\s*(\\$\\{[^}]*\\}|[^,]+)'); body2 = re.test(body2) ? body2.replace(re, `${k}:\${${path.slice(1)}}`) : `${body2}, ${k}:\${${path.slice(1)}}`; }
      return '${' + t + '(' + body2 + ')}';
    });
    if (bad) { drop(s, bad); continue; }
    // 3) 값의 이름: 은행 값을 보여 주는 부품의 이름은 은행이 정한 이름으로 쓴다
    const c = callOf(s.raw); if (!c) continue;
    const arg = k => c.args.find(a => a.key === k);
    const label = arg('label'), labels = arg('labels'), one = bankCall(arg('value')?.raw ?? arg('total')?.raw, tools), many = bankMany(arg('values')?.raw, tools);
    const nameOf = (t, p) => F[t].names[norm(p)] ?? F[t].desc?.[norm(p)];
    if (one?.single && label && str(label.raw) != null && c.fn !== 'Progress') {
      const name = nameOf(one.tool, one.picks[0]);
      if (!name) diag.unnamed++; else if (name !== str(label.raw)) { label.raw = JSON.stringify(name); diag.renamed++; }
    }
    if (many && labels && strs(labels.raw)?.length === many.length) {
      const names = many.map(x => nameOf(x.tool, x.pick)), old = strs(labels.raw);
      const next = old.map((x, i) => names[i] ?? x);
      diag.unnamed += names.filter(x => !x).length; diag.renamed += next.filter((x, i) => x !== old[i]).length;
      labels.raw = JSON.stringify(next);
    }
    s.raw = c.fn + '(' + c.args.map(a => (a.key ? a.key + '=' : '') + a.raw).join(', ') + ')';
  }

  for (const [from, to] of Object.entries(alias)) {
    // 글자 밖은 $/이름, 글자 안은 ${/이름}. 뒤에 글자가 이어지면 다른 경로다
    const re = new RegExp(from.replace(/[$/]/g, '\\$&') + '(?![\\w/])', 'g');
    st = st.filter(s => s.name !== from);
    for (const s of st) if (s.raw) s.raw = s.raw.split('${' + from.slice(1) + '}').join('${' + to.slice(1) + '}').replace(re, () => to);
  }
  // 4) 빠지거나 바뀐 부품을 상자(Column 등)의 자식 목록에 반영한다
  for (const s of st) {
    const c = callOf(s.raw); if (!c || !BOX.includes(c.fn) || swap.has(s.name)) continue;
    const kids = c.args.find(a => !a.key && a.raw.startsWith('[')); if (!kids) continue;
    let list = splitTop(kids.raw.slice(1, -1)).flatMap(k => swap.get(k) ?? [k]);
    if (s.name === 'root' && swap.has('$insert')) list.splice(Math.min(1, list.length), 0, ...swap.get('$insert'));
    kids.raw = '[' + list.join(', ') + ']';
    s.raw = c.fn + '(' + c.args.map(a => (a.key ? a.key + '=' : '') + a.raw).join(', ') + ')';
  }
  st = st.filter(s => !(s.name && swap.has(s.name)));

  // 5) 세어 둔다: 조절 수, 질문에 없는 금액을 글자로 직접 쓴 곳
  const said = question.replace(/\s/g, '');
  for (const s of st) {
    if (!s.raw || callOf(s.raw)?.fn === 'FollowUps') continue; // 다음 질문 제안에 든 금액은 은행 값이 아니다
    if (CONTROLS.includes(callOf(s.raw)?.fn)) diag.controls++;
    for (const m of s.raw.replace(/\$\{[^}]*\}/g, '').matchAll(/"((?:[^"\\]|\\.)*)"/g)) for (const amt of m[1].matchAll(/\d[\d,.]*\s?(?:만|억|천)?\s?원/g)) if (!said.includes(amt[0].replace(/\s/g, ''))) diag.money++;
  }
  const fixed = st.map(s => (s.name ? `${s.name} = ${s.raw}` : s.line)).join('\n');
  return { text: src.slice(0, open) + '<a2ui>\n' + fixed + '\n</a2ui>' + (close < 0 ? '' : src.slice(close + 7)), diag };
}
