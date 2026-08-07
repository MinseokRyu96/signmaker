import { defineConfig } from '@apps-in-toss/web-framework/config';

/**
 * 앱인토스(Apps in Toss) 미니앱 설정.
 * - appName: 콘솔 등록명과 동일해야 하며 딥링크(intoss://{appName})에 사용됩니다.
 * - web.commands: ait CLI가 실제로 실행하는 개발/빌드 명령. 여기서는 Vite를 사용합니다.
 *
 * 로컬 개발은 `npm run dev`(vite), 토스 샌드박스/배포는 `npm run ait:dev` / `npm run ait:build`.
 */
export default defineConfig({
  appName: 'my-sign',
  brand: {
    displayName: '나만의사인',
    primaryColor: '#3182F6',
    icon: 'https://static.toss.im/appsintoss/61085/10f109b0-7133-4e63-9d71-2edb19e1edf9.png',
  },
  web: {
    host: 'localhost',
    port: 5173,
    commands: {
      dev: 'vite',
      build: 'vite build',
    },
  },
  // 미니앱이 자체 헤더(App.tsx의 .app__header)와 뒤로가기 버튼을 이미 그리므로,
  // 네이티브 내비게이션 바의 뒤로가기/타이틀은 꺼서 중복 노출을 막는다.
  navigationBar: {
    withBackButton: false,
    withTitle: false,
  },
  permissions: [],
  outdir: 'dist',
});
