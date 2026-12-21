// Vercel 배포용 AI 호출(/api/run). 로컬 개발 서버(server/api.mjs의 runApi)와 같은 줄 단위 응답을 흘려 보낸다.
// 키는 Vercel 환경 변수 ANTHROPIC_API_KEY에서만 읽는다. 발표용 Haiku 하나만 받고, 질문은 AI로 보내기 직전에 한 번 더 마스킹한다.
import Anthropic from '@anthropic-ai/sdk';
import { maskSensitive } from '../src/privacy.js';

const MODEL = 'claude-haiku-5-5';
const PRICE = { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125 }; // 달러 / 100만 토큰

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: '요청을 읽지 못했어요' }, { status: 400 }); }
  const { model, system, user: raw } = body ?? {};
  // 앱이 보내는 모양만 받는다: 발표용 모델, 지시문, 질문(길이 제한으로 남이 대신 쓰는 것을 막는다)
  if (model !== 'haiku_api' || typeof system !== 'string' || typeof raw !== 'string' || system.length > 200_000 || raw.length > 20_000) {
    return Response.json({ error: '모델 또는 지시문이 잘못됐다' }, { status: 400 });
  }
  const key = process.env.ANTHROPIC_API_KEY;
  const user = maskSensitive(raw).forModel;
  const enc = new TextEncoder(), t0 = Date.now();
  const body$ = new ReadableStream({
    async start(controller) {
      const line = o => controller.enqueue(enc.encode(JSON.stringify(o) + '\n'));
      const done = (usage, err) => { line({ done: true, t: Date.now() - t0, usage, err }); controller.close(); };
      if (!key) return done(null, '서버에 API 키가 없어요(Vercel 환경 변수 ANTHROPIC_API_KEY)');
      const api = new Anthropic({ apiKey: key, maxRetries: 1 });
      try {
        const stream = api.messages.stream({
          model: MODEL, max_tokens: 16000, system, messages: [{ role: 'user', content: user }],
          output_config: { effort: 'low' },
          cache_control: { type: 'ephemeral' },
        }, { signal: request.signal });
        stream.on('text', d => d && line({ t: Date.now() - t0, d }));
        const msg = await stream.finalMessage();
        const u = msg.usage, cr = u.cache_read_input_tokens ?? 0, cw = u.cache_creation_input_tokens ?? 0;
        const usd = (u.input_tokens * PRICE.in + cr * PRICE.cacheRead + cw * PRICE.cacheWrite + u.output_tokens * PRICE.out) / 1e6;
        console.log(`[api] ${MODEL} 입력 ${u.input_tokens + cr + cw}(캐시 ${cr}) 출력 ${u.output_tokens} · 이번 $${usd.toFixed(4)}`);
        done({ in: u.input_tokens + cr + cw, cached: cr, out: u.output_tokens, usd },
          msg.stop_reason === 'refusal' ? '모델이 답을 거절했어요' : msg.stop_reason === 'max_tokens' ? '출력 길이 제한에 걸려 잘렸어요' : '');
      } catch (e) {
        done(null, e instanceof Anthropic.APIUserAbortError ? '멈췄어요'
          : e instanceof Anthropic.AuthenticationError ? 'API 키가 맞지 않아요'
          : e instanceof Anthropic.RateLimitError ? '요청 한도에 걸렸어요. 잠시 뒤 다시 해 주세요'
          : e instanceof Anthropic.APIError && /credit|balance/i.test(e.message) ? 'API 잔액이 부족해요'
          : String(e?.message ?? e).slice(0, 300));
      }
    },
  });
  return new Response(body$, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache' } });
}
