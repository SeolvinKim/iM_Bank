import { PERSONAS, REF, TOOLS } from '../../bank/load.ts';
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
const link = (screen, args = {}) => ({ name: 'open_screen', args: { ...args, screen_id: screen } });
const fallback = () => ask('이 질문에 바로 답하기 어려워요. 확인하려는 내역을 조금 더 알려 주시거나 상담을 이용해 주세요.');

const generalSafety = /(?:분실|도난|도용|(?:보이스\s*)?피싱|스미싱|사기)\s*(?:보험(?:료)?|예방(?:법)?)/g;
export function urgentRoute(question) {
  question = question.replace(generalSafety, '');
  const direct = /피싱|스미싱|도난|해킹|도용(?!\s*예방)|지급\s*정지|사기\s*(?:를\s*)?(?:당|맞|의심|피해)|분실(?!\s*없이|률)|안전\s*계좌.{0,16}(?:이체|송금|옮)/.test(question);
  const lost = /카드|통장|지갑|휴대폰|핸드폰|신분증/.test(question) && /잃어\s*버|잃었|잃은|잃어\s*먹/.test(question);
  const unauthorized = /(?:안\s*한|모르는|한\s*적\s*없는|긁은\s*적\s*없는)\s*(?:결제|출금)/.test(question);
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
성과급 배분액이나 할부의 가격·기간처럼 화면에서 바꿀 선택값은 묻지 않는다. '성과급을 상환과 비상금에 나눠 보고 싶어'는 split_bonus, '휴대폰 할부와 모아서 사기 비교'는 compare_installment_vs_save다. 두 경우 모두 개별 조건이 없어도 계산한다.
대출 한도를 확인하는 요청은 simple의 get_prequal로 보낸다. 앱이 조회 대상으로 이어 준다. 승인 여부를 대신 판정하는 요청은 ask다.
simulate_debit_day는 날짜 변경의 영향을 계산한다. order는 월세나 관리비 같은 대상의 질문 원문이다. 대상이 없으면 clarify. '25일 뒤로'처럼 날짜가 모호하면 day를 비운다.
위 계산 가운데 딱 맞는 것이 없는 거래 합계·비교·추세·순위 질문(기간·항목·가맹점·요일 조합)은 explore_transactions로 보낸다. 한 가맹점의 최근 결제일·금액만 묻는 질문은 find_payments다.
계산: ${calculations.map(signature).join('\n')}
조회: find_payments는 args.keyword에 고객이 쓴 가맹점 이름, get_overview는 topic에 ${topics.join(', ')} 중 하나(카드 청구, 대출 납입, 예적금 만기, 자동이체, 월급 순).
이동 화면: ${screens.join(', ')}. 거래내역의 검색어나 날짜를 아는 경우만 args에 keyword, from, to를 쓴다.
미리 보기 버튼: ${previews.map(signature).join('\n')}
질문의 결과가 궁금하면 계산·조회다. 가입, 해지, 상환 등 요청은 지원되는 미리 보기까지만 고른다.`;

const isRecord = x => x != null && typeof x === 'object' && !Array.isArray(x);
function input(spec, args, question) {
  return Object.fromEntries(Object.entries(args).filter(([key, value]) => {
    if (!Object.hasOwn(spec.inputSchema.properties, key) || key.endsWith('_id') || key === 'prequal_ref') return false;
    if (key === 'keyword') return typeof value === 'string' && !!value.trim() && normalized(question).includes(normalized(value));
    const type = spec.inputSchema.properties[key].type;
    return type === 'integer' ? Number.isInteger(value) : (type === 'date' || type === 'enum' ? typeof value === 'string' : typeof value === type);
  }));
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

export function resolveHomeRoute(question, raw, persona) {
  const urgent = urgentRoute(question);
  if (urgent) return urgent;
  let data;
  try { data = JSON.parse(raw); } catch { return fallback(); }
  if (!isRecord(data) || (data.args !== undefined && !isRecord(data.args))) return fallback();
  const bank = homeBank[persona] ?? homeBank.kim, args = data.args ?? {};
  // 조회 전용 도구 이름이 명확하면 모델이 calc나 tool로 표시해도 조회로 보낸다.
  if (['calc', 'tool'].includes(data.kind) && lookups.includes(data.tool)) data = { ...data, kind: 'simple', target: data.tool };
  // 반대로 계산 도구 이름을 simple로 표시해도 계산으로 보낸다.
  const named = data.kind === 'simple' && (data.tool ?? data.target);
  if (named && calculations.some(t => t.name === named)) data = { ...data, kind: 'calc', tool: named };

  if (data.kind === 'calc') {
    const spec = calculations.find(t => t.name === data.tool);
    if (!spec) return fallback();
    const values = input(spec, args, question);
    // 금리 변동 폭은 고객이 숫자로 말했을 때만 쓴다. '이번 금리 변동'이면 비워서 은행이 가장 최근 발표된 폭을 넣게 한다
    if (spec.name === 'simulate_rate_change' && !/\d/.test(question)) delete values.rate_change_pct;
    const bankArgs = {};
    if (spec.name === 'simulate_debit_day') {
      const order = debitOrder(question, data.order, (PERSONAS[persona] ?? PERSONAS.kim).data.standing_orders);
      if (!order) return ask('어느 자동이체의 날짜를 옮길까요? 자동이체 관리에서 이름을 확인할 수 있어요.', link('standing_orders'), true);
      if (/\d+\s*일\s*(?:뒤로|후로)/.test(question) && !/매달\s*\d+\s*일/.test(question)) return ask('매달 며칠로 바꿀지 알려 주세요. 예를 들어 “매달 26일로”라고 말해 주세요.', link('standing_orders'), true);
      bankArgs.order_id = order.order_id;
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
        values.monthly_won ??= order.amount;
        if (values.day == null && args.monthly_won == null) return ask('어떤 날짜나 금액으로 바꿀까요?', link('standing_orders'), true);
      }
      if ((preview.inputSchema.required ?? []).every(k => Object.hasOwn(values, k))) return { kind: 'simple', action: { name: preview.name, args: values } };
      return ask('미리 보기에 필요한 정보가 빠졌어요. 대상과 변경하려는 내용을 알려 주세요.', undefined, true);
    }
  }
  if (data.kind === 'ask' && data.reason === 'urgent') return question.match(generalSafety) ? fallback() : { kind: 'urgent' };
  if (data.kind === 'ask' && data.reason === 'unsupported') return ask('이 요청은 홈 대화에서 처리하기 어려워요. 앱 메뉴나 상담에서 확인해 주세요.');
  if (data.kind === 'ask' && data.reason === 'clarify') return ask('어떤 내역이나 계산을 확인하고 싶으세요?', undefined, true);
  return fallback();
}

export function lookupHome(route, bank, { won, day }) {
  if (route.target === 'find_payments') {
    const r = bank.call('find_payments', route.args);
    const result = r.result, keyword = route.args.keyword;
    const message = result?.last_on ? `${keyword}에서 ${day(result.last_on)}에 ${won(result.last_amount_won)} 결제됐어요.` : `${keyword} 결제 내역을 찾지 못했어요.`;
    return { message, action: link('tx_history', { keyword }) };
  }
  const { result: r } = bank.call('get_overview');
  if (!r) return fallback();
  const fullDay = s => (/^\d{4}-\d\d-\d\d/.test(s) ? `${s.slice(0, 4)}년 ${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` : day(s));
  const dayWithYear = s => (/^\d{4}-\d\d-\d\d/.test(s) && r.as_of && s.slice(0, 4) !== r.as_of.slice(0, 4) ? fullDay(s) : day(s));
  const loan = r.loans[0], savings = r.savings.find(x => x.paid_count) ?? r.savings[0];
  const [message, destination, args] = {
    card: [r.card_bill && `${dayWithYear(r.card_bill.due_on)}에 ${won(r.card_bill.amount_won)}이 나갈 예정이에요.`, 'card_bill'],
    loan: [loan && `${loan.name}의 다음 납입일은 ${dayWithYear(loan.next_on)}이고, 예정 금액은 ${won(loan.next_amount_won)}이에요.`, 'account_detail', { account_id: loan?.account_id }],
    maturity: [savings && `${savings.name} 만기일은 ${fullDay(savings.maturity_on)}이에요.`, 'account_detail', { account_id: savings?.account_id }],
    auto: [r.standing_orders.length && `등록된 자동이체는 ${r.standing_orders.length}건이에요.`, 'standing_orders'],
    salary: [r.salary && `마지막 급여는 ${dayWithYear(r.salary.last_on)}에 들어왔고, 다음 예상일은 ${dayWithYear(r.salary.next_on)}이에요.`, 'tx_history', { keyword: '급여' }],
  }[route.topic];
  return { message: message || '확인할 수 있는 내역이 없어요.', action: link(destination, args) };
}
