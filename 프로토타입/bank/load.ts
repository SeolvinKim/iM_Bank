// 데이터와 카탈로그를 불러온다. 정적 import라 Node와 Vite(브라우저) 둘 다 된다.
import type { PersonaData, Reference, Rule, Scenario, Tool } from './types.ts';
import customer from './data/kim/customer.json' with { type: 'json' };
import accounts from './data/kim/accounts.json' with { type: 'json' };
import details from './data/kim/details.json' with { type: 'json' };
import transactions from './data/kim/transactions.json' with { type: 'json' };
import standing_orders from './data/kim/standing_orders.json' with { type: 'json' };
import cards from './data/kim/cards.json' with { type: 'json' };
import products from './reference/products.json' with { type: 'json' };
import policies from './reference/policies.json' with { type: 'json' };
import screens from './reference/screens.json' with { type: 'json' };
import tools from '../../설계/catalog/tools.json' with { type: 'json' };
import scenarios from '../../설계/catalog/scenarios.json' with { type: 'json' };
import rules from '../../설계/catalog/rules.json' with { type: 'json' };

// JSON은 data/make.ts(타입 검사됨)가 만든다. 여기서는 타입만 붙인다.
export const KIM = { customer, accounts, details, transactions, standing_orders, cards } as unknown as PersonaData;
export const REF = { products, policies, screens } as unknown as Reference;
export const TOOLS = tools.tools as unknown as Tool[];
export const SCENARIOS = scenarios.scenarios as unknown as Scenario[];
export const RULES = rules.rules as unknown as Rule[];

