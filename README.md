# AI 사인 제작기 (SignMaker)

이름/별명을 입력하면 AI가 4가지 사인 시안을 제안하고, **획순 애니메이션**으로 그리는 순서를 보여준 뒤, 손가락으로 **직접 따라 그리며 연습(채점 피드백 포함)** 할 수 있는 [앱인토스(Apps in Toss)](https://developers-apps-in-toss.toss.im/) 미니앱입니다.

> 기존 사인 생성 서비스는 완성된 "모양"만 보여줄 뿐 획순을 알려주지 않습니다. SignMaker는 한자 획순 학습 앱(Hanzi Writer 등)의 검증된 UX를 **한글/영문 사인** 도메인에 적용했습니다.

## ✨ 주요 기능

| 기능 | 설명 |
|---|---|
| 이름 입력 | 한글 · 영문(로마자) 지원, 최대 12자 |
| AI 시안 4개 생성 | `opentype.js`로 스크립트체 폰트를 글자별 획(path)으로 분해하고, 이름 특성에 따라 폰트·장식(밑줄/이니셜 강조/플로리시) 조합을 선택 |
| 획순 애니메이션 | `stroke-dasharray`/`stroke-dashoffset` 순차 드로잉 · 재생/일시정지/처음부터/배속(0.5x·1x·2x)/다음 획 |
| 트레이싱 연습 | Pointer Events로 터치·펜·마우스 통합 입력, `perfect-freehand` 렌더링, 리샘플 후 평균 거리 채점(획별 통과/재시도) |
| 저장 / 내보내기 | 워터마크 없는 **SVG(벡터)** · **PNG(래스터)** 다운로드 |
| 접근성 | 채점 피드백을 색상 + 아이콘(✓ / ↻)으로 이중 표시, 애니메이션 배속 조절 |

## 🧱 기술 스택

- **미니앱 프레임워크**: `@apps-in-toss/web-framework` (WebView) + React 18 + Vite + TypeScript
- **획 분해**: `opentype.js` (폰트 파싱 → 글자별 SVG path)
- **자연스러운 드로잉**: `perfect-freehand`
- **애니메이션**: SVG dash offset + `requestAnimationFrame` (외부 애니메이션 라이브러리 없이 경량 구현)
- **채점**: 대칭 평균 거리 매칭 (1차) — `src/constants.ts`의 `SCORING`으로 임계값 조정

## 📁 구조

```
src/
├─ App.tsx                 # 화면 플로우 상태머신(입력→시안→애니메이션→연습→완료)
├─ constants.ts            # 색상·채점 임계값·애니메이션 설정
├─ types.ts
├─ lib/
│  ├─ fonts.ts             # OFL 폰트 레지스트리 + 로드(캐시)
│  ├─ signature.ts         # 이름 → 4개 시안(획 분해 + 장식 + 스타일 선택)
│  ├─ scoring.ts           # 리샘플 + 평균 거리 채점
│  ├─ freehand.ts          # perfect-freehand → SVG path
│  └─ export.ts            # SVG/PNG 내보내기
└─ components/
   ├─ NameInput.tsx
   ├─ DesignGallery → DesignCard.tsx / SignatureThumb.tsx
   ├─ StrokeAnimator.tsx   # 획순 애니메이션 뷰어
   └─ TracingPractice.tsx  # 트레이싱 연습 모드
public/fonts/              # OFL(상업적 이용 가능) 스크립트체 폰트 + 라이선스
```

## 🚀 실행

```bash
npm install

# 로컬 개발 (Vite)
npm run dev            # http://localhost:5173

# 타입체크 & 프로덕션 빌드
npm run typecheck
npm run build          # dist/

# 앱인토스 샌드박스/배포 (ait CLI, granite.config.ts 사용)
npm run ait:dev
npm run ait:build
```

앱인토스 배포 설정은 `granite.config.ts`(`appName`, `brand`, `permissions`)에서 관리합니다.

## 🔤 폰트 & 라이선스

모든 번들 폰트는 **SIL Open Font License 1.1**(상업적 이용 가능)입니다. 목록·저작권·전문은 [`public/fonts/LICENSE.md`](public/fonts/LICENSE.md) 참고.

- 영문: Great Vibes, Sacramento, Parisienne
- 한글: 나눔손글씨 펜, 나눔손글씨 붓, 개구쟁이(Gaegu)

## 🗺 로드맵 (PRD 기준)

- **Phase 1 (MVP, 현재)**: 이름 입력 → 시안 4개 → 획순 애니메이션 → SVG/PNG 저장
- **Phase 2**: 트레이싱 연습(평균 거리 채점) — 포함됨
- **Phase 3**: DTW 채점 고도화, RNN 필기 합성 시안(영문) 실험, 공유 기능

## ⚠️ 알려진 한계 (PRD 오픈 이슈)

- 한글은 **음절 단위**로 획을 분해합니다(자소 단위 실제 획순 아님). 진짜 획순 학습은 별도 데이터 필요.
- 채점은 평균 거리 기반 1차 방식으로, 초기값은 관대하게(`passDistanceRatio: 0.06`) 설정. 피드백 기반 튜닝 권장.
- 한글 손글씨 폰트(약 3MB)를 클라이언트에서 파싱하므로, WebView 저사양 환경 성능은 추가 검증이 필요합니다.
