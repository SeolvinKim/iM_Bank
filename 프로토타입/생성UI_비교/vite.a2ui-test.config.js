// 전체 측정이 도는 동안 A2UI 칸을 따로 시험하려고 둔 설정. 캐시 폴더를 나눠 본 서버를 건드리지 않는다.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({ plugins: [react()], cacheDir: 'node_modules/.vite-a2ui', server: { host: '127.0.0.1' } });
