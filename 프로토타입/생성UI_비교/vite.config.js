import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { apiPlugin, MODELS, RUNS } from './server/api.mjs';

// npm run dashboard: 서버 없이 더블클릭으로 여는 파일 하나(대시보드.html)를 만든다.
// A2UI 화면 테스트(a2ui-test.html)와 모델이 쓴 기록(runs/의 a2ui_v2·v3, 간단한 조회 home_simple)을 파일 안에 넣는다. 고객별 화면이 있는 기록은 원문도 넣어 지금의 수리기로 다시 그린다. 개발 서버에서는 기록을 넣지 않고(null) /api로 읽는다.
const oneFile = build => ({
  name: 'one-file',
  enforce: 'post',
  resolveId: id => (id === 'virtual:records' ? '\0records' : null),
  load: id => (id !== '\0records' ? null : 'export default ' + JSON.stringify(build ? {
    built: new Date().toLocaleString('sv-SE').slice(0, 16),
    models: Object.entries(MODELS).map(([key, m]) => ({ key, label: m.label })),
    runs: fs.readdirSync(RUNS).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(RUNS, f), 'utf8')))
      .filter(r => ['a2ui_v2', 'a2ui_v3', 'home_simple'].includes(r.way)).map(({ q, way, pipeline, model, stamp, batch, sit, personas, byPersona, metrics, err, outChars, raw, fixed, diag }) => ({ q, way, pipeline, model, stamp, batch, sit, personas, byPersona, metrics, err, outChars, raw: byPersona ? raw : fixed ?? raw, diag })),
  } : null)),
  writeBundle(opts, bundle) { // Vite가 끝까지 손본 결과를 받아 한 파일로 합치고, 나눠 쓴 폴더(dist)는 지운다
    const files = Object.values(bundle), html = files.find(f => f.fileName.endsWith('.html'));
    if (!build || !html) return;
    const js = files.filter(f => f.type === 'chunk'), css = files.filter(f => f.fileName.endsWith('.css'));
    if (js.length !== 1) throw new Error('JS 파일이 ' + js.length + '개다. 하나로 묶여야 한다');
    const shell = String(html.source).replace(/<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/, '<!--JS-->').replace(/<link rel="stylesheet"[^>]*>/g, '');
    if (!shell.includes('<!--JS-->') || /\ssrc=/.test(shell)) throw new Error('바깥 파일을 읽는 태그가 남았다');
    fs.writeFileSync(path.resolve(import.meta.dirname, '대시보드.html'), shell
      .replace('</head>', () => '<style>' + css.map(c => c.source).join('\n') + '</style></head>')
      .replace('<!--JS-->', () => '<script type="module">' + js[0].code.replaceAll('</script', '<\\/script') + '</script>'));
    fs.rmSync(opts.dir, { recursive: true });
  },
});

export default defineConfig(({ command }) => ({
  plugins: [react(), apiPlugin(), oneFile(command === 'build')],
  server: { host: '127.0.0.1', watch: { ignored: ['**/runs/**'] } }, // 기록 저장이 화면을 새로 고치지 않게 한다
  build: { modulePreload: false, cssCodeSplit: false, assetsInlineLimit: Infinity, rolldownOptions: { input: 'a2ui-test.html', output: { codeSplitting: false } } },
}));
