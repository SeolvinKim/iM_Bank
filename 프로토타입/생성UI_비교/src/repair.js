// 모델이 쓴 A2UI 글자를 그리기 전에 검사하고 고친다. 화면 전체를 버리지 않고 틀린 조각만 뺀다.
// 값 사전(설계/catalog/fields.json)은 make_catalog.mjs가 아래 harvest()로 정답 화면에서 뽑아 만든다:
// 은행 계산마다 쓸 수 있는 칸, 그 칸의 화면용 이름, 조절 부품. 모델은 칸을 가리키기만 하고 이름과 조절 부품은 은행 것이 쓰인다.
const OPEN = '([{', CLOSE = ')]}', CONTROLS = ['Slider', 'AmountSlider', 'Choice'], BOX = ['Column', 'Row', 'List', 'Card'];
// 선택지를 고르거나 권하는 말(G7). 정답 화면과 기록 264개에서 오탐 0개로 맞춘 목록이다
const ADVICE = /추천|권(해|장|유|합)|(는|은|기) ?게 (더 )?(좋|낫|나아|유리)|(이|가) (더 )?(낫|나아|유리)|하시길|먼저 [^"]{0,15}(하세요|부터)|하는 편이/;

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
// 줄 끝까지 따옴표·괄호 상태를 센다. 보통 따옴표는 줄을 넘지 않고, """는 넘는다
const scan = (line, { depth = 0, q = '' } = {}) => {
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '\\') i++; else if (line.startsWith(q, i)) { i += q.length - 1; q = ''; } continue; }
    if (c === '"') { q = line.startsWith('"""', i) ? '"""' : '"'; i += q.length - 1; }
    else if (OPEN.includes(c)) depth++; else if (CLOSE.includes(c)) depth = Math.max(0, depth - 1);
  }
  return { depth, q: q === '"' ? '' : q };
};
// 한 줄에 한 문장. 괄호가 닫히지 않은 여러 줄 식은 한 줄로 잇는다. 끝까지 안 닫히면 예전처럼 그 줄만 따로 둔다
const parse = body => {
  const lines = body.split('\n'), out = [];
  for (let i = 0; i < lines.length; i++) {
    let joined = lines[i], j = i, state = scan(lines[i]);
    while ((state.depth > 0 || state.q) && j + 1 < lines.length) {
      const next = lines[++j];
      joined = state.q ? joined + '\n' + next : joined.trimEnd() + (/[([{]$/.test(joined.trimEnd()) || /^\s*[)\]}]/.test(next) ? '' : ' ') + next.trim();
      state = scan(next, state);
    }
    if (state.depth > 0 || state.q) joined = lines[i]; else i = j;
    const m = /^\s*(\$\/[\w/]+|\w+)\s*=\s*([\s\S]+?)\s*$/.exec(joined);
    out.push(m ? { name: m[1], raw: m[2] } : { line: joined });
  }
  return out;
};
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
      const check = raw[i - 1] === '?';
      out += m[1] + '(' + f(m[1], raw.slice(i + m[0].length, j), check) + ')'; i = j + 1; continue;
    }
    out += c; i++;
  }
  return out;
}

// 정답 화면에서 은행 계산별로 값의 이름, 조절 부품, 처음 값, 나눠 보기 띠를 뽑는다
export function harvest(md, tools) {
  const out = Object.fromEntries(tools.map(t => [t, { names: {}, aliases: {}, controls: [], defaults: {}, split: [] }]));
  // 같은 칸에 정답 화면마다 다른 라벨이 붙으면 모두 별칭으로 두고, 대표 이름은 가장 짧은 것(긴 제목 문장보다 항목명)으로 한다
  const name = (t, p, label) => {
    const k = norm(p), o = out[t], seen = (o.aliases[k] ??= []);
    if (!seen.includes(label)) seen.push(label);
    if (o.names[k] == null || label.length < o.names[k].length) o.names[k] = label;
  };
  for (const [, body] of md.matchAll(/<a2ui>([\s\S]*?)<\/a2ui>/g)) {
    const st = parse(body).filter(s => s.name), counts = {};
    for (const s of st) for (const m of s.raw.matchAll(/(\w+)\(/g)) if (tools.includes(m[1])) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
    const tool = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    if (!tool) continue;
    const o = out[tool], paths = [];
    if (!['find_payments', 'get_overview'].includes(tool)) {
      const buttons = [];
      for (const b of st.filter(s => callOf(s.raw)?.fn === 'Button')) {
        const child = callOf(b.raw).args[0].raw, label = st.find(s => s.name === child);
        if (callOf(label?.raw)?.fn !== 'Text') throw Error(`${tool}: 버튼 라벨 없음`);
        buttons.push(`${label.name} = ${label.raw}`, `${b.name} = ${b.raw}`);
      }
      const category = tool === 'cut_habit' && /cut_habit\("saved_monthly_won", "([^"]+)"/.exec(buttons.join('\n'))?.[1];
      (o.buttons ??= {})[category || 'default'] = buttons;
      if (category === '배달') o.buttons.default = buttons; // 항목 이름 없는 공통 라벨. category 인자는 수리할 때 현재 값으로 묶는다.
    }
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
      for (const v of [arg('value'), arg('total')].map(r => bankCall(r, tools))) if (v?.single && label != null && c.fn !== 'Progress') name(v.tool, v.picks[0], label);
      const vs = bankCall(arg('values'), tools);
      if (vs && !vs.single && labels?.length === vs.picks.length) vs.picks.forEach((p, i) => name(vs.tool, p, labels[i]));
    }
    if (!o.split.length) for (const s of st) if (callOf(s.raw)?.fn === 'Share' && paths.some(p => s.raw.includes(p))) { o.split.push(s.name + ' = ' + s.raw); break; }
  }
  return out;
}

// text: 모델이 쓴 글자. F: 값 사전. args: 질문에서 읽은 계산 인자. question: 고객 질문(질문에 나온 금액은 직접 써도 된다)
export function repair(text, F, { args = {}, question = '', tool: selected, result } = {}) {
  const diag = { renamed: 0, unnamed: 0, dropped: [], swapped: 0, inserted: 0, controls: 0, money: 0, unbest: 0, expanded: 0, inlined: 0, unid: 0, unquoted: 0, surfaced: 0, completed: 0, marked: 0 };
  const tools = Object.keys(F).filter(k => !k.startsWith('$')), parts = F.$components ?? [];
  // "$ /months"처럼 띄어 쓴 경로는 붙인다. 그대로 두면 화면 전체가 문법 오류로 안 그려진다
  if (selected === 'split_bonus') text = text.replace(/성과급\s*300\s*만\s*원/g, '성과급');
  const src = text.replace(/<\/a2ui\w+>/g, '</a2ui>').replace(/\$\s+\//g, '$/'), open = src.indexOf('<a2ui>');
  if (open < 0) return { text, diag };
  const close = src.indexOf('</a2ui>', open), body = src.slice(open + 6, close < 0 ? undefined : close);
  let st = parse(body.replace(/^\n|\n$/g, ''));
  // surface(...) 줄이 빠지면 앱이 붙인다
  if (!st.some(s => /^surface\(/.test(s.line?.trim() ?? ''))) { st.unshift({ line: 'surface("s1")' }); diag.surfaced++; }
  const swap = new Map(); // 부품 이름 → 대신 놓을 이름들. []이면 뺀다
  const drop = (s, why) => { swap.set(s.name, []); diag.dropped.push(s.name + ': ' + why); };
  // 이름 없는 줄은 surface(...)만 남긴다. plan_goal(...)만 있는 줄이나 $goal_won = ... 은 화면 전체를 깨뜨린다
  st = st.filter(s => s.name || !s.line.trim() || /^surface\(/.test(s.line.trim()) || (diag.dropped.push('이름 없는 줄: ' + s.line.trim().slice(0, 40)), false));
  // 은행 계산만 담은 이름(before = calc(...))은 부품이 아니라 그려지지 않는다. 그 이름을 쓴 부품 인자 자리에 계산을 펼친다
  const vals = new Map(st.filter(s => s.raw && !s.name.startsWith('$/') && tools.includes(callOf(s.raw)?.fn)).map(s => [s.name, s.raw]));
  for (const [name] of vals) swap.set(name, []);
  st = st.filter(s => !vals.has(s.name));
  if (vals.size) for (const s of st) if (s.raw && !s.name.startsWith('$/') && !BOX.includes(callOf(s.raw)?.fn))
    s.raw = s.raw.replace(/([=[,(]\s*)(\w+)(?=\s*[,\])])/g, (all, pre, n) => (vals.has(n) ? (diag.inlined++, pre + vals.get(n)) : all));
  const used = tools.filter(t => st.some(s => s.raw && new RegExp('\\b' + t + '\\(').test(s.raw)));
  const tool = selected ?? used.sort((a, b) => F[b].controls.length - F[a].controls.length)[0];
  const f = tool ? F[tool] : null, ctl = f ? Object.fromEntries(f.controls.map(c => [c.path.slice(2), c.path])) : {};
  const appButtons = [], buttonLines = selected && (f?.buttons?.[args.category] ?? f?.buttons?.default);
  if (selected) {
    st = st.filter(s => { if (!/^Button\s*\(/.test(s.raw)) return true; swap.set(s.name, []); return false; });
    let prefix = 'app_btn_';
    while (st.some(s => s.name?.startsWith(prefix)) || [...swap.keys()].some(k => k.startsWith(prefix))) prefix += '_';
    const root = st.find(s => s.name === 'root');
    if (buttonLines?.length && root && callOf(root.raw) && callOf(root.raw).fn !== 'Column') {
      root.name = prefix + 'body';
      st.push({ name:'root', raw:`Column([${root.name}])` });
    }
    for (const s of parse((buttonLines ?? []).join('\n')).filter(s => s.name)) {
      s.name = prefix + s.name;
      if (s.raw.startsWith('Button(')) { s.raw = s.raw.replace(/^Button\((\w+)/, `Button(${prefix}$1`); appButtons.push(s.name); }
      st.splice(st.findIndex(x => x.name === 'root'), 0, s);
    }
  }

  // 1) 조절 부품: Knobs·Split과 모델이 직접 만든 조절을 은행이 정한 조절 묶음으로 바꾼다. 없으면 결론 다음에 넣는다
  if (f?.controls.length) {
    const initial = k => result?.allocation?.[k] ?? result?.[k] ?? args[k] ?? f.defaults[k];
    const controlLine = ({ path, line }) => {
      const key = path.slice(2), value = initial(key);
      if (!Number.isInteger(value)) return line;
      return line.replace(/(Slider\("[^"]+", )(\d+), (\d+), (\$\/\w+), (\d+)\)/, (_, prefix, lo, hi, bind, steps) => {
        const step = (hi - lo) / steps, min = Math.min(+lo, value);
        const max = Math.max(+hi, value, key === 'save_won' ? result?.max_save_won ?? 0 : 0);
        const gcd = (a, b) => b ? gcd(b, a % b) : a;
        const tick = gcd(step, Math.abs(value - min));
        const count = Math.ceil((max - min) / tick);
        return `${prefix}${min}, ${min + count * tick}, ${bind}, ${count})`;
      });
    };
    const made = withSplit => parse([...(withSplit ? f.split : []), ...f.controls.map(controlLine)].map(l => 'k_' + l).join('\n'));
    const modelShares = st.filter(s => callOf(s.raw)?.fn === 'Share');
    let placed = null;
    st = st.flatMap(s => {
      const fn = callOf(s.raw)?.fn;
      if (!['Knobs', 'Split', ...CONTROLS].includes(fn) || s.name?.startsWith('$/')) return [s];
      if (placed) { swap.set(s.name, []); return []; }
      placed = made(fn === 'Split'); swap.set(s.name, placed.map(x => x.name));
      if (fn === 'Split' && f.split.length) for (const share of modelShares) swap.set(share.name, []);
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
    const data = Object.keys(ctl).map(k => [k, initial(k)]).filter(([, v]) => v != null).map(([k, v]) => ({ name: '$/' + k, raw: String(v) }));
    st.splice(st.findIndex(s => s.line?.trim().startsWith('surface(')) + 1, 0, ...data);
  } else st = st.filter(s => { const fn = callOf(s.raw)?.fn; if (fn === 'Knobs' || fn === 'Split') { swap.set(s.name, []); return false; } return true; });

  // 2) 은행 함수 호출: 없는 칸을 가리키면 그 부품을 뺀다. 조절 값이 묶인 인자는 그 경로로 맞춘다
  const alias = {}; // 모델이 지은 경로 → 은행 조절의 경로. 버튼 인자처럼 함수 밖에서 쓴 곳도 함께 바꾼다
  for (const s of st) {
    if (!s.raw || s.name.startsWith('$/')) continue;
    const c0 = callOf(s.raw);
    if (c0 && /^[A-Z]/.test(c0.fn) && parts.length && !parts.includes(c0.fn)) { drop(s, '없는 부품 ' + c0.fn); continue; }
    if (c0?.fn !== 'FollowUps' && [...s.raw.matchAll(/"((?:[^"\\]|\\.)*)"/g)].some(m => ADVICE.test(m[1]))) { drop(s, '권유 문구(G7)'); continue; }
    if (c0?.fn === 'Compare' && c0.args.some(a => a.key === 'best')) { s.raw = 'Compare(' + c0.args.filter(a => a.key !== 'best').map(a => (a.key ? a.key + '=' : '') + a.raw).join(', ') + ')'; diag.unbest++; }
    // 조절 값에 따라 결론이 바뀌는 계산의 Callout은 고정 문구 대신 은행의 실시간 status_card에 연결한다
    if (selected && f?.controls.length && f.paths.includes('status_card.text') && c0?.fn === 'Callout' && !/["'](?:status_card\.text|decision\.warning)["']/.test(s.raw)) {
      s.raw = `Callout(title=${tool}("status_card.title"), text=${tool}("status_card.text"), status=${tool}("status_card.status"))`;
    }
    let bad = '';
    // 없는 칸이면 끝이 같은 칸이 하나뿐일 때 그 칸으로 채운다(year_prepay_net_won → allocation.year_prepay_net_won)
    const full = (t, p) => {
      if (F[t].paths.includes(norm(p))) return p;
      const tail = s => F[t].paths.filter(x => x.endsWith('.' + s)); // 끝이 같은 칸. 없으면 마지막 이름만 같은 칸(prepayment.account_id → prepay.account_id)
      const m = p.includes('[') ? [] : tail(p).length ? tail(p) : tail(p.split('.').pop());
      if (m.length === 1) { diag.expanded++; return m[0]; }
      bad ||= `${t}에 없는 칸 ${p}`; return p;
    };
    s.raw = mapCalls(s.raw, tools, (t, inner, check) => {
      const a = splitTop(inner).map(x => { const k = /^(\w+)\s*=(?!=)\s*([\s\S]*)$/.exec(x); return k ? { key: k[1], raw: k[2] } : { raw: x }; });
      const pickArg = a.find(x => x.key === 'pick') ?? a.find(x => !x.key);
      const many = strs(pickArg?.raw), one = str(pickArg?.raw);
      if (many) pickArg.raw = JSON.stringify(many.map(p => full(t, p))); else if (one != null) pickArg.raw = JSON.stringify(full(t, one));
      const rest = a.filter(x => x !== pickArg), vals = {};
      // Express의 ?검사는 위치 인자 뒤에 안내 문장을 받는다.
      const last = rest.at(-1), message = check && last && !last.key &&
        (rest.length > F[t].params.length || rest.some(x => x.key)) && str(last.raw) != null ? rest.pop().raw : null;
      rest.filter(x => !x.key).forEach((x, i) => { if (F[t].params[i]) vals[F[t].params[i]] = x.raw; });
      rest.filter(x => x.key).forEach(x => { vals[x.key] = x.raw; });
      if (t === selected) for (const k of F[t].params) if (!(k in ctl) && args[k] != null) vals[k] = JSON.stringify(args[k]);
      // 모델은 고객의 계좌·자동이체 번호를 모른다. 질문에서 오지 않은 id(order_id="월세" 등)는 빼고 은행 기본값을 쓴다
      for (const k of Object.keys(vals)) if (k.endsWith('_id') && str(vals[k]) != null && args[k] == null) { delete vals[k]; diag.unid++; }
      if (t === tool && f.controls.length) {
        for (const [k, path] of Object.entries(ctl)) if (String(vals[k] ?? '').startsWith('$/') && vals[k] !== path) alias[vals[k]] = path;
        Object.assign(vals, ctl);
      }
      if (check) {
        const positional = F[t].params.map(k => vals[k]);
        while (positional.length && positional.at(-1) == null) positional.pop();
        return [pickArg?.raw ?? '""', ...positional.map(v => v ?? 'null'), ...(message ? [message] : [])].join(', ');
      }
      return ['pick=' + (pickArg?.raw ?? '""'), ...F[t].params.filter(k => vals[k] != null).map(k => k + '=' + vals[k])].join(', ');
    });
    // 글자 안: ${tool(pick:'칸', 인자:값)}
    s.raw = s.raw.replace(/\$\{(\w+)\(([^()]*(?:\$\{[^}]*\}[^()]*)*)\)\}/g, (all, t, inner) => {
      if (!tools.includes(t)) return all;
      inner = inner.replace(/pick:\s*'([^']+)'/, (_, p) => `pick:'${full(t, p)}'`);
      if (t !== tool || !f.controls.length) return '${' + t + '(' + inner + ')}';
      let body2 = inner;
      for (const [k, path] of Object.entries(ctl)) { const re = new RegExp('\\b' + k + ':\\s*(\\$\\{[^}]*\\}|[^,]+)'); body2 = re.test(body2) ? body2.replace(re, `${k}:\${${path.slice(1)}}`) : `${body2}, ${k}:\${${path.slice(1)}}`; }
      return '${' + t + '(' + body2 + ')}';
    });
    if (bad) { drop(s, bad); continue; }
    // 3) 값의 이름: 은행 값을 보여 주는 부품의 이름은 은행이 정한 이름으로 쓴다
    const c = callOf(s.raw); if (!c) continue;
    const arg = k => c.args.find(a => a.key === k);
    // 이름에 단위가 붙은 묶음(monthly_comparison_won {rent, jeonse, supported})은 같은 기준의 선택지다.
    // Compare가 그중 일부만 고르면 이 고객 결과에 값이 있는 나머지 칸을 더한다. 모델이 쓴 카드 설명은 칸과 어긋날 수 있어 뺀다
    const vals0 = arg('values'), picked = c.fn === 'Compare' && result && bankMany(vals0?.raw, tools);
    // 잔액 전망을 한 선으로만 받은 경우 같은 날짜의 평소 지출 기준선을 연결한다.
    if (c.fn === 'LineChart' && tool === 'project_balance' && result?.usual_points?.length) {
      const series = bankCall(vals0?.raw, tools);
      if (series?.single && series.tool === tool && series.picks[0] === 'points[].balance_won') {
        vals0.raw = vals0.raw.replace('"points[].balance_won"', '["points[].balance_won", "usual_points[].balance_won"]');
        const names = '["이번 달 속도(가정)", "평소 3개월 평균"]';
        if (arg('names')) arg('names').raw = names;
        else c.args.push({ key: 'names', raw: names });
      }
    }
    // 금리 곡선은 차이가 아니라 그 달의 받는 이자 − 내는 이자다. 모델이 '변동 반영'처럼 뜻이 흐린 이름을 붙이면 고객이 무슨 돈인지 모른다
    if (c.fn === 'LineChart' && tool === 'simulate_rate_change' && /curve\[\]\.(?:base_)?net_won/.test(vals0?.raw ?? '')) {
      const two = /base_net_won/.test(vals0.raw) && /"curve\[\]\.net_won"/.test(vals0.raw);
      const names = two ? '["금리 그대로 · 그 달 받는−내는 이자", "금리 바뀌면 · 그 달 받는−내는 이자"]' : '["그 달 받는 이자 − 내는 이자"]';
      if (arg('names')) arg('names').raw = names; else c.args.push({ key: 'names', raw: names });
    }
    const group = picked?.length && norm(picked[0].pick).replace(/\.\w+$/, '');
    if (group && /^\w+_won$/.test(group) && picked.every(x => x.tool === tool && norm(x.pick).replace(/\.\w+$/, '') === group)) {
      const rest = Object.entries(result[group] ?? {}).filter(([k, v]) => typeof v === 'number' && !picked.some(x => norm(x.pick) === group + '.' + k)).map(([k]) => group + '.' + k);
      if (rest.length) {
        const items = vals0.raw.trim().startsWith('[') ? splitTop(vals0.raw.trim().slice(1, -1)) : null;
        vals0.raw = items ? '[' + [...items, ...rest.map(p => items.at(-1).replace(/pick="[^"]*"/, `pick="${p}"`))].join(', ') + ']'
          : vals0.raw.replace(/pick=\[[^\]]*\]/, 'pick=' + JSON.stringify([...picked.map(x => x.pick), ...rest]));
        const ls = arg('labels'), old = strs(ls?.raw);
        if (old?.length === picked.length) ls.raw = JSON.stringify([...old, ...rest.map(() => '')]);
        const notesPath = group.replace(/_won$/, '_notes'), nextArgs = c.args.filter(a => a.key !== 'notes');
        if (f?.paths.includes(notesPath)) {
          const notesCall = items ? items[0].replace(/pick="[^"]*"/, `pick="${notesPath}"`) : vals0.raw.replace(/pick=\[[^\]]*\]/, `pick="${notesPath}"`);
          nextArgs.push({ key: 'notes', raw: notesCall });
        }
        c.args.splice(0, c.args.length, ...nextArgs);
        diag.completed += rest.length;
      }
    }
    // 최저 잔액 칸이 있는 계산의 곡선은 가장 적을 때를 찍는다
    if (c.fn === 'LineChart' && !arg('mark') && ['min_balance_won', 'min_before_won'].some(p => f?.paths.includes(p))) { c.args.push({ key: 'mark', raw: '"min"' }); diag.marked++; }
    const label = arg('label'), labels = arg('labels'), one = bankCall(arg('value')?.raw ?? arg('total')?.raw, tools), many = bankMany(arg('values')?.raw, tools);
    const nameOf = (t, p) => {
      if (t === 'cut_habit' && args.category) {
        if (p === 'monthly_won') return `한 달 ${args.category} 지출`;
        if (p === 'capacity_after_won') return '줄인 뒤 저축 여력';
      }
      return F[t].names[norm(p)] ?? F[t].desc?.[norm(p)];
    };
    // 항목 이름이 질문마다 바뀌는 칸(cut_habit의 category)은 별칭으로 지키지 않는다. 다른 항목의 라벨이 남기 때문이다
    const known = (t, p, l) => !(t === 'cut_habit' && args.category) && !!F[t].aliases?.[norm(p)]?.includes(l);
    if (one?.single && F[one.tool].paths.some(x => x.startsWith(norm(one.picks[0]) + '.'))) { drop(s, '숫자 자리에 묶음 칸 ' + one.picks[0]); continue; }
    if (one?.single && label && str(label.raw) != null && c.fn !== 'Progress') {
      const name = nameOf(one.tool, one.picks[0]);
      if (!name) diag.unnamed++; else if (name !== str(label.raw) && !known(one.tool, one.picks[0], str(label.raw))) { label.raw = JSON.stringify(name); diag.renamed++; }
    }
    if (many && labels && strs(labels.raw)?.length === many.length) {
      const names = many.map(x => nameOf(x.tool, x.pick)), old = strs(labels.raw);
      const next = old.map((x, i) => (known(many[i].tool, many[i].pick, x) ? x : names[i] ?? x));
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
  const followUps = new Set(st.filter(s => callOf(s.raw)?.fn === 'FollowUps').map(s => s.name));
  const trailing = new Set(), declared = new Set(st.map(s => s.name).filter(Boolean));
  for (const s of [...st.filter(s => s.name !== 'root'), ...st.filter(s => s.name === 'root')]) {
    const c = callOf(s.raw); if (!c || !BOX.includes(c.fn) || swap.has(s.name)) continue;
    const kids = c.args.find(a => !a.key && a.raw.startsWith('[')); if (!kids) continue;
    // ["head", "chart"]처럼 따옴표로 감싼 자식 이름은 선언된 부품이면 벗긴다
    const unquote = k => { const n = str(k); return n != null && (declared.has(n) || swap.has(n)) ? (diag.unquoted++, n) : k; };
    let list = splitTop(kids.raw.slice(1, -1)).map(unquote).flatMap(k => swap.get(k) ?? [k]);
    if (s.name === 'root' && swap.has('$insert')) list.splice(Math.min(1, list.length), 0, ...swap.get('$insert'));
    if (appButtons.length) {
      list = list.filter(k => !followUps.has(k) || (trailing.add(k), false));
      if (s.name === 'root') list.push(...appButtons, ...trailing);
    }
    kids.raw = '[' + list.join(', ') + ']';
    s.raw = c.fn + '(' + c.args.map(a => (a.key ? a.key + '=' : '') + a.raw).join(', ') + ')';
  }
  st = st.filter(s => !(s.name && swap.has(s.name)));
  // 뺀 부품만 가리키던 부품(버튼 글자 등)은 root에 닿지 않아 화면 전체가 거부된다. 아무도 가리키지 않는 부품을 함께 뺀다
  for (let gone = true; gone;) {
    const refs = st.filter(s => s.raw).map(s => s.raw.replace(/"(?:[^"\\]|\\.)*"/g, '""')).join('\n');
    const orphans = st.filter(s => s.raw && s.name !== 'root' && !s.name.startsWith('$/') && !new RegExp('\\b' + s.name + '\\b').test(refs));
    orphans.forEach(s => diag.dropped.push(s.name + ': 가리키는 부품 없음'));
    st = st.filter(s => !orphans.includes(s));
    gone = orphans.length > 0;
  }

  // 5) 세어 둔다: 조절 수, 질문에 없는 금액을 글자로 직접 쓴 곳
  // 칸 이름이 per_million인 값은 "100만 원당"이 계산 단위라 금액으로 세지 않는다
  const said = question.replace(/\s/g, '') + (f?.paths.some(p => p.includes('per_million')) ? '100만원' : '');
  for (const s of st) {
    if (!s.raw || callOf(s.raw)?.fn === 'FollowUps') continue; // 다음 질문 제안에 든 금액은 은행 값이 아니다
    if (CONTROLS.includes(callOf(s.raw)?.fn)) diag.controls++;
    for (const m of s.raw.replace(/\$\{[^}]*\}/g, '').matchAll(/"((?:[^"\\]|\\.)*)"/g)) for (const amt of m[1].matchAll(/\d[\d,.]*\s?(?:만|억|천)?\s?원/g)) if (!/^0\s?원$/.test(amt[0]) && !said.includes(amt[0].replace(/\s/g, ''))) diag.money++; // 0원은 고객 금액이 아니다
  }
  const fixed = st.map(s => (s.name ? `${s.name} = ${s.raw}` : s.line)).join('\n');
  return { text: src.slice(0, open) + '<a2ui>\n' + fixed + '\n</a2ui>' + (close < 0 ? '' : src.slice(close + 7)), diag };
}
