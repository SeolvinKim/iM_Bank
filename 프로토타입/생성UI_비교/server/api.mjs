// 구독으로 로그인된 명령줄 도구(Claude Code, Codex)를 불러 글자가 오는 대로 브라우저에 넘긴다.
// API 키는 쓰지 않는다. 이 서버는 내 PC(localhost)에서만 쓴다.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CLAUDE = path.join(process.env.APPDATA, 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe');
const CODEX = path.join(process.env.LOCALAPPDATA, 'Programs/OpenAI/Codex/bin/codex.exe');
export const MODELS = {
  haiku: { cli: 'claude', id: 'haiku', label: 'Claude Haiku' },
  sonnet: { cli: 'claude', id: 'sonnet', label: 'Claude Sonnet' },
  sonnet_think: { cli: 'claude', id: 'sonnet', label: 'Claude Sonnet (생각 보통)', effort: 'medium' }, // 기본은 생각을 짧게(low) 돌린다. 화면 구성이 달라지는지 보려고 둔 것
  luna: { cli: 'codex', id: ['yong/gpt-6-luna', 'yong2/gpt-6-luna'], label: 'GPT Luna' }, // 계정 둘(재용·재용2)을 번갈아 쓴다
  // Claude Code 구독 한도에 걸렸을 때 쓰는 경로. 같은 모델을 Codex(opencodex 라우터)로 부른다. 위 haiku·sonnet 기록과 섞지 않는다
  haiku_cx: { cli: 'codex', id: 'anthropic/claude-haiku-5-5', label: 'Claude Haiku (Codex 경유)' },
  sonnet_cx: { cli: 'codex', id: 'anthropic/claude-sonnet-5-5', label: 'Claude Sonnet (Codex 경유)' },
};
export const RUNS = path.resolve(import.meta.dirname, '../runs');
const WORK = path.join(os.tmpdir(), 'im_genui_run'); // 빈 폴더에서 실행해 저장소 지침이 딸려 가지 않게 한다
fs.mkdirSync(WORK, { recursive: true });

// 개인 설정·플러그인·훅을 빼고 부른다. 넣으면 Claude는 약 9천, Codex는 약 2만 6천 토큰이 매번 딸려 간다(2026-11-27 측정).
const CODEX_LEAN = ['plugins', 'hooks', 'apps', 'memories', 'multi_agent', 'multi_agent_v2', 'browser_use', 'computer_use',
  'image_generation', 'shell_tool', 'unified_exec', 'view_image', 'goals', 'tool_suggest', 'skill_search']
  .flatMap(f => ['--disable', f]).concat(['-c', 'project_doc_max_bytes=0', '-c', 'mcp_servers={}', '-c', 'model_reasoning_effort="low"']); // Claude 쪽 --effort low와 맞춘다

export function runClaude(id, system, user, emit, end, effort = 'low') {
  const sysFile = path.join(WORK, `sys_${process.pid}_${Date.now()}.txt`);
  fs.writeFileSync(sysFile, system);
  const env = { ...process.env }; delete env.CLAUDECODE; delete env.CLAUDE_CODE_ENTRYPOINT;
  const p = spawn(CLAUDE, ['-p', user, '--model', id, '--output-format', 'stream-json', '--include-partial-messages', '--verbose',
    '--system-prompt-file', sysFile, '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
    // --effort low: 답을 쓰기 전 "생각"을 짧게 한다. 기본값이면 Haiku가 첫 글자까지 13~15초, low면 약 3초였다(2026-11-27 측정)
    '--tools', '', '--setting-sources', '', '--effort', effort], { env, cwd: WORK, stdio: ['ignore', 'pipe', 'pipe'] });
  let buf = '', err = '', usage = null, thought = false;
  // at: 도구를 띄운 때부터 잰 시각(ms). init 도구 준비 끝, start 모델이 답을 시작, think 첫 생각, text 첫 글자, stop 답 끝, result 도구가 결과를 냄
  const t0 = Date.now(), at = {}, mark = k => { at[k] ??= Date.now() - t0; };
  p.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.type === 'system') mark('init');
      if (e.type === 'stream_event' && e.event?.type === 'message_start') mark('start');
      if (e.type === 'stream_event' && e.event?.type === 'message_stop') at.stop = Date.now() - t0;
      if (e.type === 'stream_event' && e.event?.delta?.type === 'text_delta') { mark('text'); emit(e.event.delta.text); }
      if (e.type === 'stream_event' && e.event?.delta?.type === 'thinking_delta') { mark('think'); thought = true; }
      // apiMs: 도구가 알려 주는 API 시간. 실제 걸린 시간보다 0.4~2초 크게 나와(2026-12-05, 13번) 속도 근거로는 위의 at을 쓴다. cached: 입력 중 캐시에서 읽은 토큰
      if (e.type === 'result') { usage = { in: (e.usage?.input_tokens ?? 0) + (e.usage?.cache_read_input_tokens ?? 0) + (e.usage?.cache_creation_input_tokens ?? 0), cached: e.usage?.cache_read_input_tokens ?? 0, out: e.usage?.output_tokens, thought, apiMs: e.duration_api_ms, at: { ...at, result: Date.now() - t0 } }; if (e.is_error) err += String(e.result); }
    }
  });
  p.stderr.on('data', d => err += d);
  p.on('close', () => { fs.rmSync(sysFile, { force: true }); end(usage, err); });
  return p;
}

export function runCodex(id, system, user, emit, end) {
  const p = spawn(CODEX, ['app-server', ...CODEX_LEAN], { cwd: WORK, stdio: ['pipe', 'pipe', 'pipe'] });
  const t0 = Date.now(), at = {}, mark = k => { at[k] ??= Date.now() - t0; };
  const send = o => p.stdin.write(JSON.stringify(o) + '\n');
  let buf = '', err = '', usage = null, finished = false;
  const finish = () => { if (!finished) { finished = true; mark('result'); p.kill(); end({ ...usage, thought: at.think != null, at }, err); } };
  p.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.error) { err += JSON.stringify(m.error); finish(); }
      else if (m.id === 0) { send({ method: 'initialized' }); send({ id: 1, method: 'thread/start', params: { cwd: WORK, model: id, approvalPolicy: 'never', sandbox: 'read-only', baseInstructions: system } }); }
      else if (m.id === 1) { mark('init'); send({ id: 2, method: 'turn/start', params: { threadId: m.result.thread.id, input: [{ type: 'text', text: user }] } }); }
      else if (m.method === 'turn/started') mark('start');
      else if (/^item\/reasoning\/(?:summaryTextDelta|textDelta)$/.test(m.method) && m.params.delta) mark('think');
      else if (m.method === 'item/agentMessage/delta' && m.params.delta) { mark('text'); emit(m.params.delta); }
      else if (m.method === 'item/completed' && m.params.item?.type === 'agentMessage') at.stop = Date.now() - t0;
      else if (m.method === 'thread/tokenUsage/updated') { const u = m.params.tokenUsage?.last; if (u) usage = { in: u.inputTokens, out: u.outputTokens }; }
      else if (m.method === 'turn/completed') { const t = m.params.turn; if (t.status !== 'completed') err += JSON.stringify(t.error ?? t.status); finish(); }
    }
  });
  p.stderr.on('data', () => {}); // 연결 재시도 로그가 길어 버린다
  p.on('error', e => { err += e.message; finish(); });
  p.on('close', code => { if (!finished && !err) err = `Codex exited before turn/completed (${code})`; finish(); });
  send({ id: 0, method: 'initialize', params: { clientInfo: { name: 'im_genui_compare', title: 'iM genui compare', version: '0.1.0' } } });
  return p;
}

const readBody = req => new Promise(r => { let b = ''; req.on('data', d => b += d); req.on('end', () => r(b ? JSON.parse(b) : {})); });
const json = (res, o, code = 200) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); };

let turn = 0; // 계정을 번갈아 쓰는 모델의 차례
export function apiPlugin() {
  return {
    name: 'genui-api',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res) => {
        try {
          if (req.method === 'GET' && req.url === '/models') return json(res, Object.entries(MODELS).map(([key, m]) => ({ key, label: m.label })));

          if (req.method === 'POST' && req.url === '/run') {
            const { model, system, user } = await readBody(req), m = MODELS[model];
            if (!m || typeof system !== 'string' || typeof user !== 'string') return json(res, { error: '모델 또는 지시문이 잘못됐다' }, 400);
            res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8'); res.setHeader('Cache-Control', 'no-cache');
            const t0 = Date.now(), line = o => res.write(JSON.stringify(o) + '\n');
            let timedOut = false;
            const child = (m.cli === 'claude' ? runClaude : runCodex)(Array.isArray(m.id) ? m.id[turn++ % m.id.length] : m.id, system, user,
              d => d && line({ t: Date.now() - t0, d }),
              (usage, err) => { clearTimeout(timer); line({ done: true, t: Date.now() - t0, usage, err: (timedOut ? '150초 제한으로 멈췄다. ' : '') + String(err || '').slice(0, 500) }); res.end(); }, m.effort);
            const timer = setTimeout(() => { timedOut = true; child.kill(); }, 150000); // 한 번이 멈춰도 전체 측정이 서지 않게
            res.on('close', () => child.kill()); // 브라우저가 끊으면 실행도 멈춘다
            return;
          }

          if (req.method === 'POST' && req.url === '/save') {
            const rec = await readBody(req);
            const name = `${rec.stamp}_${rec.q}_${rec.way}_${rec.model}`.replace(/[^\w.-]/g, '_') + '.json';
            fs.writeFileSync(path.join(RUNS, name), JSON.stringify(rec));
            return json(res, { saved: name });
          }

          if (req.method === 'GET' && req.url === '/runs') { // 목록에는 글자 흐름(chunks)을 빼고 보낸다
            const list = fs.readdirSync(RUNS).filter(f => f.endsWith('.json')).map(f => {
              const { chunks, raw, fixed, byPersona, audit, routes, ...meta } = JSON.parse(fs.readFileSync(path.join(RUNS, f), 'utf8'));
              return { file: f, ...meta };
            });
            return json(res, list);
          }

          const one = req.method === 'GET' && req.url.match(/^\/runs\/([\w.-]+\.json)$/);
          if (one) return json(res, JSON.parse(fs.readFileSync(path.join(RUNS, one[1]), 'utf8')));

          json(res, { error: 'not found' }, 404);
        } catch (e) { json(res, { error: String(e) }, 500); }
      });
    },
  };
}
