import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { apiPlugin } from './server/api.mjs';

export default defineConfig({
  plugins: [react(), apiPlugin()],
  server: { host: '127.0.0.1', watch: { ignored: ['**/runs/**'] } }, // 기록 저장이 화면을 새로 고치지 않게 한다
});
