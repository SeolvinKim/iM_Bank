// Vercel 배포용 빌드: 발표 앱(app.html)만 dist에 만든다. AI 호출은 api/run.js(Vercel 서버 함수)가 맡는다.
// 대시보드·A2UI 테스트 화면과 개발 서버 플러그인(server/api.mjs)은 넣지 않는다.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, rolldownOptions: { input: 'app.html' } },
});
