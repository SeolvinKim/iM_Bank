// 데이터와 카탈로그를 불러온다. 정적 import라 Node와 Vite(브라우저) 둘 다 된다.
import type { PersonaData, Reference, Rule, Scenario, Tool } from './types.ts';
import customer from './data/kim/customer.json' with { type: 'json' };
import accounts from './data/kim/accounts.json' with { type: 'json' };
import details from './data/kim/details.json' with { type: 'json' };
import transactions from './data/kim/transactions.json' with { type: 'json' };
import standing_orders from './data/kim/standing_orders.json' with { type: 'json' };
import cards from './data/kim/cards.json' with { type: 'json' };
import mydata from './data/kim/mydata.json' with { type: 'json' };
import park_customer from './data/park/customer.json' with { type: 'json' };
import park_accounts from './data/park/accounts.json' with { type: 'json' };
import park_details from './data/park/details.json' with { type: 'json' };
import park_transactions from './data/park/transactions.json' with { type: 'json' };
import park_standing_orders from './data/park/standing_orders.json' with { type: 'json' };
import park_cards from './data/park/cards.json' with { type: 'json' };
import park_mydata from './data/park/mydata.json' with { type: 'json' };
import park_payees from './data/park/payees.json' with { type: 'json' };
import lee_customer from './data/lee/customer.json' with { type: 'json' };
import lee_accounts from './data/lee/accounts.json' with { type: 'json' };
import lee_details from './data/lee/details.json' with { type: 'json' };
import lee_transactions from './data/lee/transactions.json' with { type: 'json' };
import lee_standing_orders from './data/lee/standing_orders.json' with { type: 'json' };
import lee_cards from './data/lee/cards.json' with { type: 'json' };
import lee_mydata from './data/lee/mydata.json' with { type: 'json' };
import products from './reference/products.json' with { type: 'json' };
import policies from './reference/policies.json' with { type: 'json' };
import screens from './reference/screens.json' with { type: 'json' };
import rate_notices from './reference/rate_notices.json' with { type: 'json' };
import tools from '../../설계/catalog/tools.json' with { type: 'json' };
import scenarios from '../../설계/catalog/scenarios.json' with { type: 'json' };
import rules from '../../설계/catalog/rules.json' with { type: 'json' };

// JSON은 data/make.ts(타입 검사됨)가 만든다. 여기서는 타입만 붙인다.
export const KIM = { customer, accounts, details, transactions, standing_orders, cards, mydata } as unknown as PersonaData;
const PARK = { customer: park_customer, accounts: park_accounts, details: park_details, transactions: park_transactions, standing_orders: park_standing_orders, cards: park_cards, mydata: park_mydata, payees: park_payees } as unknown as PersonaData;
const LEE = { customer: lee_customer, accounts: lee_accounts, details: lee_details, transactions: lee_transactions, standing_orders: lee_standing_orders, cards: lee_cards, mydata: lee_mydata } as unknown as PersonaData;
// 시나리오의 personas가 이 이름을 쓴다. 같은 질문을 데이터가 다른 고객에게 던져 화면이 달라지는지 본다
export const PERSONAS: Record<string, { label: string; data: PersonaData }> = {
  kim: { label: '김 · 29세 대구 · 조금 여유, 카드 실적 모자람', data: KIM },
  park: { label: '박 · 32세 대구 · 빠듯, 구독·배달 많음', data: PARK },
  lee: { label: '이 · 26세 경산 · 사회초년생, 저축 많음', data: LEE },
};
export const REF = { products, policies, screens, rate_notices } as unknown as Reference;
export const TOOLS = tools.tools as unknown as Tool[];
export const SCENARIOS = scenarios.scenarios as unknown as Scenario[];
export const RULES = rules.rules as unknown as Rule[];

