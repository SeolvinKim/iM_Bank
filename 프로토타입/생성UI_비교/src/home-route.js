import { PERSONAS, REF, TOOLS } from '../../bank/load.ts';
import { maskSensitive } from './privacy.js';
import { createSession } from '../../bank/tools.ts';

export const homeBank = Object.fromEntries(Object.entries(PERSONAS).map(([id, { data }]) => [id, createSession(data)]));
const lookups = ['find_payments', 'get_overview'];
const calculations = TOOLS.filter(t => t.call === 'model' && !lookups.includes(t.name));
const previews = TOOLS.filter(t => t.call === 'button' && !['open_screen', 'open_loan_application'].includes(t.name));
const screens = REF.screens.map(s => s.screen_id);
const topics = ['card', 'loan', 'maturity', 'auto', 'salary'];
const screenTopics = { card_bill: 'card', standing_orders: 'auto' };
const normalized = s => s.trim().toLowerCase().replace(/\s+/g, '');
const ask = (message, action, clarify = false) => ({ kind: 'ask', message, action, clarify });
const PHONE_PRICE = '구매하려는 휴대폰(기기) 가격을 알려 주세요. 예: "150만 원짜리 폰 할부 vs 모아서 사기"';
const BONUS_AMOUNT = '나눠 쓸 성과급 금액을 알려 주세요.';
const link = (screen, args = {}) => ({ name: 'open_screen', args: { ...args, screen_id: screen } });
// 범위 밖(은행 계산으로 답할 수 없는 질문) 안내. AI가 쓰지 않고 앱이 정해 둔 문장이다
export const OUT_OF_SCOPE = "iM Mine은 내 계좌·카드·대출로 계산하는 질문에 답해요. '월급날까지 버틸 수 있을까?'처럼 물어봐 주세요. 그 밖의 일은 앱 메뉴나 상담에서 확인해 주세요.";
const fallback = () => ask('이 질문에 바로 답하기 어려워요. 확인하려는 내역을 조금 더 알려 주시거나 상담을 이용해 주세요.');

// AI로 보내기 직전 한 번 더 마스킹한다(규칙은 privacy.js 한곳에서 관리)
export function sanitizeQuestionForModel(question) {
  return maskSensitive(question).forModel;
}

const generalSafety = /(?:분실|도난|도용|(?:보이스\s*)?피싱|스미싱|사기)\s*(?:보험(?:료)?|예방(?:법)?)/g;
export function urgentRoute(question) {
  question = question.replace(generalSafety, '');
  const direct = /피싱|스미싱|도난|해킹|도용(?!\s*예방)|지급\s*정지|사기\s*(?:를\s*)?(?:당|맞|의심|피해)|분실(?!\s*없이|률)|안전\s*계좌.{0,16}(?:이체|송금|옮)/.test(question);
  const lost = /카드|통장|지갑|휴대폰|핸드폰|신분증/.test(question) && /잃어\s*버|잃었|잃은|잃어\s*먹/.test(question);
  const unauthorized = /(?:안\s*한|모르는(?:\s*사람이)?|한\s*적\s*없는|긁은\s*적\s*없는|모르게|무단으로)\s*(?:결제|출금|이체|송금|승인)/.test(question)
    || /(?:결제|출금|이체|송금|승인)[을를]?\s*(?:안\s*했|한\s*적[이도]?\s*없|하지\s*않았)/.test(question)
    || /(?:무단으로|모르게).{0,12}빠[졌져]/.test(question);
  return direct || lost || unauthorized ? { kind: 'urgent' } : null;
}

const signature = t => {
  const keys = Object.keys(t.inputSchema.properties).filter(k => !k.endsWith('_id'));
  const required = t.inputSchema.required ?? [];
  return `${t.name}(${keys.map(k => required.includes(k) ? k : `${k}?`).join(', ')}): ${t.description.split('.')[0]}`;
};
export const homePrompt = `iM뱅크 홈 대화의 질문 분류기다. 고객의 은행 데이터는 볼 수 없다. JSON 객체 하나만 출력한다.
- 은행 계산 {"kind":"calc","tool":"계산 이름","args":{},"order":"고객이 말한 이체 대상(해당할 때만)"}
- 간단한 조회·이동 또는 미리 보기 {"kind":"simple","target":"조회·화면·버튼 이름","topic":"조회 항목","args":{},"order":"변경할 자동이체 대상(해당할 때만)"}
- 되묻기나 범위 밖 안내 {"kind":"ask","reason":"clarify|unsupported"}. 문장이나 전화번호는 쓰지 않는다.
분실·도용·피싱 의심은 {"kind":"ask","reason":"urgent"}로 표시한다. 앱에서 신고 경로를 제공한다.
은행 도구가 실제로 답하는 질문만 calc로 보낸다. 없으면 ask. 추천, 전망, 수익 보장, 승인·자격 판정, 이체 실행, 지원하지 않는 메뉴는 ask.
인자는 질문에 나온 것만 쓴다. 금액은 원, 기간은 개월이다. 계좌·자동이체·상품 번호를 만들지 않는다. 인자명 뒤 ?는 선택이다. 선택값은 몰라도 빼고 진행한다. 필수값이 빠지거나 요청 자체가 불명확하면 clarify.
성과급 배분은 split_bonus, 휴대폰 할부와 모아서 사기 비교는 compare_installment_vs_save다. 성과급 금액(bonus_won)이나 해당 기기 가격(price_won)이 질문에 없으면 각각 clarify로 되묻는다. 배분 비율이나 할부 기간은 생략할 수 있다.
대출 한도를 확인하는 요청은 simple의 get_prequal로 보낸다. 앱이 조회 대상으로 이어 준다. 승인 여부를 대신 판정하는 요청은 ask다.
월세 부담을 줄일 지원·지원금·이자 지원(대구시 청년 전·월세 지원 등)을 묻는 질문은 compare_rent_vs_jeonse다. 은행이 월세 자동이체와 주소·나이로 지역 지원의 가정 계산을 붙인다. 자격 판정이 아니므로 ask로 보내지 않는다. 무엇을 지원하는지 말하지 않은 “나 받을 수 있는 지원 있어?”, “나한테 맞는 지원·혜택·정책 있어?”도 compare_rent_vs_jeonse로 보내고 되묻지 않는다(은행이 고객의 월세 자동이체·주소·나이로 맞는 지역 지원을 찾는다).
simulate_debit_day는 날짜 변경의 영향을 계산한다. order는 월세나 관리비 같은 대상의 질문 원문이다. 대상이 없으면 clarify. '25일 뒤로'처럼 날짜가 모호하면 day를 비운다.
금융사별 잔액·예금·대출 합계를 묻는 질문은 sum_balances다. orgs에 고객이 말한 금융사 이름을 쉼표로 잇는다. 고객이 '너', '여기', '이 은행'이라고 부르는 곳은 iM뱅크다. 계좌가 없는 금융사여도 그대로 넘긴다(앱이 없다고 알린다). 예: '너한테 내 돈 얼마 있어?' → {"kind":"calc","tool":"sum_balances","args":{"orgs":"iM뱅크"}}, 'iM뱅크랑 신한은행에 총 얼마 있어?' → {"kind":"calc","tool":"sum_balances","args":{"orgs":"iM뱅크, 신한은행"}}, '은행마다 얼마씩 있어?' → {"kind":"calc","tool":"sum_balances","args":{}}
위 계산 가운데 딱 맞는 것이 없는 거래 합계·비교·추세·순위 질문(기간·항목·가맹점·요일 조합)은 explore_transactions로 보낸다. 한 가맹점의 최근 결제일·금액만 묻는 질문은 find_payments다.
계산: ${calculations.map(signature).join('\n')}
조회: find_payments는 args.keyword에 고객이 쓴 가맹점 이름, get_overview는 topic에 ${topics.join(', ')} 중 하나(카드 청구, 대출 납입, 예적금 만기, 자동이체, 월급 순).
이동 화면: ${screens.join(', ')}. 거래내역의 검색어나 날짜를 아는 경우만 args에 keyword, from, to를 쓴다.
미리 보기 버튼: ${previews.map(signature).join('\n')}
질문의 결과가 궁금하면 계산·조회다. 가입, 해지, 상환 등 요청은 지원되는 미리 보기까지만 고른다.`;

const isRecord = x => x != null && typeof x === 'object' && !Array.isArray(x);
const wonUnits = { 원: 1, 천: 1000, 만: 10000, 천만: 1e7, 억: 1e8 };
function mentionedNumber(key, value, question) {
  const q = question.replace(/(?<=\d),(?=\d{3}(?!\d))/g, '');
  if (key.endsWith('_won')) {
    for (const [, n, unit] of q.matchAll(/(\d+(?:\.\d+)?)\s*(천\s*만|억|만|천|원)/g)) {
      if (Math.round(Number(n) * wonUnits[unit.replace(/\s/g, '')]) === value) return true;
    }
  } else if (key.endsWith('months') || key === 'withdraw_month') {
    for (const [, n, unit] of q.matchAll(/(?<!\d)(\d{1,3}(?:\.\d+)?)\s*(년|개월|달)/g)) {
      if (Number(n) * (unit === '년' ? 12 : 1) === value) return true;
    }
  } else if (key.endsWith('_pct')) {
    for (const [, n] of q.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|퍼센트|프로)/g)) {
      if (Number(n) === value) return true;
    }
    if (key === 'rate_pct') {
      return [...q.matchAll(/(?:금리|이율)[는가를]?\s*(?:연\s*)?(\d+(?:\.\d+)?)(?![\d.]|\s*(?:만|원|년|개월|달|일))/g)].some(m => +m[1] === value);
    }
    if (value === 50) return /절반|반(?=만|으로|을|\s|$)/.test(q);
    if (value === 100) return /전부|모두|(?:^|\s)다(?=\s|줄|끊|없|$)/.test(q);
  } else if (key === 'day') {
    return [...q.matchAll(/(\d+)\s*일/g)].some(m => +m[1] === value);
  }
  return false;
}

// 금융사 이름은 질문에 나온 것만 받는다. '너'·'여기'·'이 은행'·'아이엠'이라고 부르면 iM뱅크로 본다
const IM_NAMES = /^(?:im|im뱅크|아이엠|아이엠뱅크|대구은행|dgb)$/i;
const YOU = /(?:^|\s)(?:너|니|너희|니네|너네)(?:한테|에게|네|희|는|가|도|랑|하고|에|의|네한테)?(?=\s|$|[?!.,])|여기|이\s*은행/;
function mentionedOrg(name, question) {
  const n = normalized(name), q = normalized(question), stem = n.replace(/(은행|뱅크|카드)$/, '');
  if (!n) return false;
  if (IM_NAMES.test(n)) return /im|아이엠|대구은행|dgb/i.test(q) || YOU.test(question);
  return q.includes(n) || (stem.length >= 2 && q.includes(stem));
}

function mentionedDate(value, question) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  for (const [, y, m, d] of question.matchAll(/(?<!\d)(?:(\d{4})\s*(?:년|[./-])\s*)?(\d{1,2})\s*(?:월|[./-])\s*(\d{1,2})(?!\d|\s*(?:%|만|억|원|개월|년))/g)) {
    if ((!y || +y === year) && +m === month && +d === day) return true;
  }
  return false;
}

function input(spec, args, question) {
  return Object.fromEntries(Object.entries(args).filter(([key, value]) => {
    if (!Object.hasOwn(spec.inputSchema.properties, key) || key.endsWith('_id') || key === 'prequal_ref') return false;
    if (key === 'keyword') return typeof value === 'string' && !!value.trim() && normalized(question).includes(normalized(value));
    if (key === 'orgs') return typeof value === 'string' && value.split(/[,，、]/).every(name => mentionedOrg(name, question));
    const { type, format } = spec.inputSchema.properties[key];
    if (type === 'integer' || type === 'number') {
      return Number.isFinite(value) && (type !== 'integer' || Number.isInteger(value)) && mentionedNumber(key, value, question);
    }
    if (type === 'date' || format === 'date') return mentionedDate(value, question);
    return typeof value === (type === 'enum' ? 'string' : type);
  }));
}

// 직전 계산의 조건만 바꾸는 후속 질문에서 바뀐 값을 읽는다. 같은 단위의 직전 조건이 하나뿐(또는 낱말로 하나로 좁혀질) 때만 그 칸으로 본다
const unitOf = k => (k.endsWith('_won') ? 'won' : k.endsWith('months') ? 'months' : k.endsWith('_pct') ? 'pct' : k === 'day' ? 'day' : '');
const keyWords = { deposit_won: /보증금/, own_won: /내\s*돈|가진\s*돈/, withdraw_won: /꺼내|빼/, prepay_won: /갚|상환/, emergency_won: /비상금/, goal_won: /목표/, daily_spend_won: /하루|생활비/ };
function changedValues(spec, question, previous) {
  const q = question.replace(/(?<=\d),(?=\d{3}(?!\d))/g, '');
  const found = {
    won: [...q.matchAll(/(\d+(?:\.\d+)?)\s*(천\s*만|억|만|천|원)/g)].map(([, n, u]) => Math.round(n * wonUnits[u.replace(/\s/g, '')])),
    months: [...q.matchAll(/(?<!\d)(\d{1,3})\s*(년|개월|달)/g)].map(([, n, u]) => n * (u === '년' ? 12 : 1)),
    pct: [...q.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|퍼센트|프로)/g)].map(m => +m[1]),
    day: [...q.matchAll(/(\d+)\s*일/g)].map(m => +m[1]),
  };
  const out = {};
  for (const [unit, values] of Object.entries(found)) {
    let keys = Object.keys(previous).filter(k => unitOf(k) === unit);
    if (keys.length > 1) keys = keys.filter(k => keyWords[k]?.test(q));
    if (new Set(values).size === 1 && keys.length === 1) out[keys[0]] = values[0];
  }
  return input(spec, out, question); // 읽은 값도 질문 근거 검증을 다시 거친다
}
// 앱이 보관한 직전 계산에서 이 도구의 인자로 쓸 수 있는 값만 남긴다(계좌·자동이체 ID 제외)
const inherited = (spec, context) => context?.tool !== spec.name ? {} : Object.fromEntries(Object.entries({ ...context.args, ...context.controls })
  .filter(([k, v]) => Object.hasOwn(spec.inputSchema.properties, k) && !k.endsWith('_id') && v != null && v !== ''));

// 분류기에 붙이는 직전 계산 맥락: 도구 이름과 고객이 질문에서 말한 조건만. 은행이 채운 기본값·조절값·잔액·ID는 보내지 않는다
export function contextNote(context) {
  if (!context?.tool) return '';
  const said = Object.entries(context.args ?? {}).filter(([k, v]) => !k.endsWith('_id') && (typeof v === 'number' || typeof v === 'string'));
  return `\n\n(직전 계산: ${context.tool}${said.length ? ` · 고객이 말한 조건: ${said.map(([k, v]) => `${k}=${v}`).join(', ')}` : ''}. 조건만 바꾸는 후속 질문이면 같은 계산으로 보내고 새로 말한 값만 args에 쓴다.)`;
}

function debitOrder(question, spoken, orders) {
  const q = normalized(question);
  const named = typeof spoken === 'string' && spoken.trim() && q.includes(normalized(spoken)) ? normalized(spoken) : '';
  const common = ['관리비', '월세'].filter(term => q.includes(term));
  if (common.length > 1) return null;
  const term = common[0] || named;
  const eligible = orders.filter(o => o.status === 'active' && o.amount > 0 && o.order_type !== 'card_recurring');
  const matches = eligible.filter(o => term ? normalized(o.payee).includes(term) : q.includes(normalized(o.payee)));
  return matches.length === 1 ? matches[0] : null;
}

// context: 앱이 보관한 직전 계산 { tool, args, bankArgs, controls, result }. 같은 계산의 후속 질문이면 검증된 이전 조건을 잇는다
export function resolveHomeRoute(question, raw, persona, context) {
  const urgent = urgentRoute(question);
  if (urgent) return urgent;
  let data;
  try { data = JSON.parse(raw); } catch { return fallback(); }
  if (!isRecord(data) || (data.args !== undefined && !isRecord(data.args))) return fallback();
  // 모델이 되물었어도 새 질문에 직전 계산의 조건 값이 분명하면 같은 계산으로 잇는다
  const previous = context?.tool && calculations.find(t => t.name === context.tool);
  if (previous && data.kind === 'ask' && data.reason === 'clarify' && Object.keys(changedValues(previous, question, inherited(previous, context))).length) {
    data = { kind: 'calc', tool: previous.name, args: {} };
  }
  const bank = homeBank[persona] ?? homeBank.kim, args = data.args ?? {};
  // 조회 전용 도구 이름이 명확하면 모델이 calc나 tool로 표시해도 조회로 보낸다.
  if (['calc', 'tool'].includes(data.kind) && lookups.includes(data.tool)) data = { ...data, kind: 'simple', target: data.tool };
  // 반대로 계산 도구 이름을 simple로 표시해도 계산으로 보낸다.
  const named = data.kind === 'simple' && (data.tool ?? data.target);
  if (named && calculations.some(t => t.name === named)) data = { ...data, kind: 'calc', tool: named };

  if (data.kind === 'calc') {
    const spec = calculations.find(t => t.name === data.tool);
    if (!spec) return fallback();
    const kept = inherited(spec, context);
    const values = { ...kept, ...changedValues(spec, question, kept), ...input(spec, args, question) };
    // 금리 변동 폭은 고객이 숫자로 말했을 때만 쓴다. '이번 금리 변동'이면 비워서 은행이 가장 최근 발표된 폭을 넣게 한다(직전 계산에서 이어받은 폭은 둔다)
    if (spec.name === 'simulate_rate_change' && !/\d/.test(question) && kept.rate_change_pct == null) delete values.rate_change_pct;
    // '4%에서 5%로'처럼 전후 금리를 말하면 그 차이가 변동 폭이다(질문에 1이라는 글자가 없어 위 검증에서 빠진다)
    const span = spec.name === 'simulate_rate_change' && question.match(/(\d+(?:\.\d+)?)\s*%\s*에서\s*(\d+(?:\.\d+)?)\s*%/);
    if (span) values.rate_change_pct = Math.round((span[2] - span[1]) * 100) / 100;
    // 대표 시연 연계: 잔액 전망 다음 이체일 계산은 고객이 보던 하루 지출(조절값 또는 은행 기본값)을 그대로 쓴다
    if (context?.tool === 'project_balance' && spec.name === 'simulate_debit_day' && values.daily_spend_won == null) {
      const daily = context.controls?.daily_spend_won ?? context.result?.daily_spend_won;
      if (Number.isFinite(daily)) values.daily_spend_won = daily;
    }
    if (spec.name === 'compare_installment_vs_save' && values.price_won == null) {
      return ask(PHONE_PRICE, undefined, true);
    }
    if (spec.name === 'split_bonus' && values.bonus_won == null) return ask(BONUS_AMOUNT, undefined, true);
    const bankArgs = {};
    if (spec.name === 'simulate_debit_day') {
      // 같은 이체일 계산의 후속 질문이면 앱이 직전에 고른 자동이체를 잇는다
      const orderId = debitOrder(question, data.order, (PERSONAS[persona] ?? PERSONAS.kim).data.standing_orders)?.order_id
        ?? (context?.tool === spec.name ? context.bankArgs?.order_id : undefined);
      if (!orderId) return ask('어느 자동이체의 날짜를 옮길까요? 자동이체 관리에서 이름을 확인할 수 있어요.', link('standing_orders'), true);
      if (/\d+\s*일\s*(?:뒤로|후로)/.test(question) && !/매달\s*\d+\s*일/.test(question)) return ask('매달 며칠로 바꿀지 알려 주세요. 예를 들어 “매달 26일로”라고 말해 주세요.', link('standing_orders'), true);
      bankArgs.order_id = orderId;
    }
    return bank.call(spec.name, { ...values, ...bankArgs }).ok
      ? { kind: 'calc', tool: spec.name, args: values, bankArgs }
      : ask('이 계산에 필요한 조건을 확인하지 못했어요. 금액이나 기간 등 바꾸려는 조건을 알려 주세요.', undefined, true);
  }

  if (data.kind === 'simple') {
    if (data.target === 'find_payments') {
      const values = input(TOOLS.find(t => t.name === data.target), args, question);
      return values.keyword ? { kind: 'simple', target: data.target, args: values }
        : ask('어느 가맹점의 결제를 찾을까요?', undefined, true);
    }
    const topic = data.topic ?? args.topic;
    if (data.target === 'get_overview' && topics.includes(topic)) return { kind: 'simple', target: data.target, topic };
    const screenTopic = Object.hasOwn(screenTopics, data.target) && screenTopics[data.target];
    const openRequested = /열어|열고|이동|들어가|(?:메뉴|화면|관리)\s*(?:으로|로)\s*(?:가|연결|보내)/.test(question);
    if (screenTopic && !openRequested && (topic || /얼마|며칠|언제|몇\s*건|몇\s*개/.test(question))) {
      return { kind: 'simple', target: 'get_overview', topic: screenTopic };
    }
    if (screens.includes(data.target)) return { kind: 'simple', action: link(data.target, input(TOOLS.find(t => t.name === 'open_screen'), args, question)) };
    const preview = previews.find(t => t.name === data.target);
    if (!preview && !openRequested && topics.includes(topic)) return { kind: 'simple', target: 'get_overview', topic };
    if (preview) {
      const values = input(preview, args, question);
      if (preview.name === 'get_prequal') {
        const loanType = /신용대출|신용\s*한도/.test(question) ? 'credit' : 'jeonse';
        const product = REF.products.find(p => p.kind === 'loan' && p.loan_type === loanType);
        if (product) {
          return { kind: 'simple', message: `가심사 시연에서 ${product.name}의 예상 한도와 금리를 확인할 수 있어요.`, action: { name: preview.name, args: { ...values, product_id: product.product_id } } };
        }
      }
      if (preview.name === 'preview_auto_transfer' && /변경|옮|바꾸|바꿔|미뤄/.test(question)) {
        const order = debitOrder(question, data.order, (PERSONAS[persona] ?? PERSONAS.kim).data.standing_orders);
        if (!order) return ask('어느 자동이체를 바꾸실 건가요?', link('standing_orders'), true);
        values.order_id = order.order_id;
        if (values.day == null && values.monthly_won == null) return ask('어떤 날짜나 금액으로 바꿀까요?', link('standing_orders'), true);
        values.monthly_won ??= order.amount;
      }
      if ((preview.inputSchema.required ?? []).every(k => Object.hasOwn(values, k))) return { kind: 'simple', action: { name: preview.name, args: values } };
      return ask('미리 보기에 필요한 정보가 빠졌어요. 대상과 변경하려는 내용을 알려 주세요.', undefined, true);
    }
  }
  if (data.kind === 'ask' && data.reason === 'urgent') return question.match(generalSafety) ? fallback() : { kind: 'urgent' };
  if (data.kind === 'ask' && data.reason === 'unsupported') return ask(OUT_OF_SCOPE);
  if (data.kind === 'ask' && data.reason === 'clarify') {
    // 분류기가 금액이 없다고 되물은 경우, 무엇을 알려 주면 되는지 말한다(계산 쪽 되묻기와 같은 문장)
    if (/폰|휴대전화|기기/.test(question) && /할부|모아/.test(question)) return ask(PHONE_PRICE, undefined, true);
    if (/성과급|보너스|상여/.test(question)) return ask(BONUS_AMOUNT, undefined, true);
    return ask('어떤 내역이나 계산을 확인하고 싶으세요?', undefined, true);
  }
  return fallback();
}

export function lookupHome(route, bank, { won, day }) {
  if (route.target === 'find_payments') {
    const r = bank.call('find_payments', route.args);
    const result = r.result, keyword = route.args.keyword;
    let message = result?.last_on ? `${keyword}에서 ${day(result.last_on)}에 ${won(result.last_amount_won)} 결제됐어요.` : `${keyword} 결제 내역을 찾지 못했어요.`;
    if (result?.last_on && result.next_expected_on) message += ` 다음 예상 결제일은 ${day(result.next_expected_on)}이에요.`;
    return { message, action: link('tx_history', { keyword }) };
  }
  const { result: r } = bank.call('get_overview');
  if (!r) return fallback();
  const fullDay = s => (/^\d{4}-\d\d-\d\d/.test(s) ? `${s.slice(0, 4)}년 ${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` : day(s));
  const dayWithYear = s => (/^\d{4}-\d\d-\d\d/.test(s) && r.as_of && s.slice(0, 4) !== r.as_of.slice(0, 4) ? fullDay(s) : day(s));
  const loan = r.loans[0], savings = r.savings.find(x => x.paid_count) ?? r.savings[0];
  const paid = savings?.paid_count != null && savings.total_count != null
    ? ` ${savings.total_count}개월 중 ${savings.paid_count}개월 납입했어요.` : '';
  const orders = r.standing_orders.map(o => `${o.day}일 ${o.payee}${o.amount_won != null ? ' ' + won(o.amount_won) : ''}`);
  const [message, destination, args] = {
    card: [r.card_bill && `${dayWithYear(r.card_bill.due_on)}에 ${won(r.card_bill.amount_won)}이 나갈 예정이에요.`, 'card_bill'],
    loan: [loan && `${loan.name}의 다음 납입일은 ${dayWithYear(loan.next_on)}이고, 예정 금액은 ${won(loan.next_amount_won)}이에요.`, 'account_detail', { account_id: loan?.account_id }],
    maturity: [savings && `${savings.name} 만기일은 ${fullDay(savings.maturity_on)}이에요.${paid}`, 'account_detail', { account_id: savings?.account_id }],
    auto: [orders.length && `등록된 자동이체는 ${orders.length}건으로 매달 총 ${won(r.standing_total_won)}이에요.\n${orders.join('\n')}`, 'standing_orders'],
    salary: [r.salary && `지난 ${dayWithYear(r.salary.last_on)}에 급여 ${won(r.salary.last_amount_won)}이 들어왔고, 다음 예상일은 ${dayWithYear(r.salary.next_on)}이에요.`, 'tx_history', { keyword: '급여' }],
  }[route.topic];
  return { message: message || '확인할 수 있는 내역이 없어요.', action: link(destination, args) };
}
