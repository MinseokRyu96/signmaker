import { defineConfig } from '@apps-in-toss/web-framework/config';

/**
 * 앱인토스(Apps in Toss) 미니앱 설정.
 * - appName: 콘솔 등록명과 동일해야 하며 딥링크(intoss://{appName})에 사용됩니다.
 * - web.commands: ait CLI가 실제로 실행하는 개발/빌드 명령. 여기서는 Vite를 사용합니다.
 *
 * 로컬 개발은 `npm run dev`(vite), 토스 샌드박스/배포는 `npm run ait:dev` / `npm run ait:build`.
 */
export default defineConfig({
  appName: 'signmaker',
  brand: {
    displayName: 'AI 사인 제작기',
    primaryColor: '#3182F6',
    icon: '',
  },
  web: {
    host: 'localhost',
    port: 5173,
    commands: {
      dev: 'vite',
      build: 'vite build',
    },
  },
  permissions: [],
  outdir: 'dist',
});
