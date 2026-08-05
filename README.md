# AI 사인 제작기 (SignMaker)

영문 이름을 입력하면 펜으로 실제 필순대로 "써 내려가는" **손글씨 사인**을 만들고, **획순 애니메이션**으로 쓰는 순서를 먼저 보여준 뒤, 손가락으로 **직접 따라 그리며 연습(채점 피드백 포함)** 할 수 있는 [앱인토스(Apps in Toss)](https://developers-apps-in-toss.toss.im/) 미니앱입니다.

## ✨ 주요 기능

| 기능 | 설명 |
|---|---|
| 이름 입력 | **영문(알파벳)** 전용, 최대 12자. 한글 등 다른 문자는 입력 시 자동으로 걸러짐 |
| 손글씨 사인 생성 | 이름을 실제 필순대로 이어지는 중앙선(centerline) 획으로 합성 — 폰트가 아니라 펜이 그은 궤적 |
| 획순 애니메이션 | 완성된 사인을 곧바로 보여주는 대신, `stroke-dashoffset`로 각 획을 필순대로 "스스로 그려지게" 재생 · 재생/일시정지/처음부터/배속(0.5x·1x·2x)/다음 획 |
| 트레이싱 연습 | Pointer Events로 터치·펜·마우스 통합 입력, `perfect-freehand`로 자연스러운 잉크 렌더링, 리샘플 후 평균 거리 채점(통과/재시도) |
| 저장 / 내보내기 | 워터마크 없는 **SVG(벡터)** · **PNG(래스터)** 다운로드 (내가 직접 따라 그린 결과도 별도 저장 가능) |
| 접근성 | 채점 피드백을 색상 + 아이콘(✓ / ↻)으로 이중 표시, 애니메이션 배속 조절 |

### 플로우

```
이름 입력(영문) → 획순 애니메이션 → 따라 그리기 연습 → 완성(SVG/PNG 저장)
```

## 🧱 기술 스택

- **미니앱 프레임워크**: `@apps-in-toss/web-framework` (WebView) + React 18 + Vite + TypeScript
- **손글씨 획 데이터**:
  - 영문: [`signature-animation`](https://github.com/Ayo-Osota/signature-animation)(ISC License) 프로젝트의 글자별 중앙선 path 데이터를 이식(`src/lib/latinSignPaths.ts`)
  - 한글: 자모(초성·중성·종성)를 필순대로 배치하는 절차적 스켈레톤(`src/lib/hangul.ts`, `hangulStrokes.ts`)
- **자연스러운 드로잉**: `perfect-freehand` (트레이싱 연습의 사용자 잉크 렌더링)
- **애니메이션**: SVG `stroke-dashoffset` + `requestAnimationFrame` (외부 애니메이션 라이브러리 없이 경량 구현)
- **채점**: 대칭 평균 거리 매칭 — `src/constants.ts`의 `SCORING`으로 임계값 조정

## 📁 구조

```
src/
├─ App.tsx                 # 화면 플로우 상태머신(입력→애니메이션→연습→완료)
├─ constants.ts            # 색상·채점 임계값·애니메이션 설정
├─ types.ts
├─ lib/
│  ├─ signStrokes.ts       # 이름 → 필순 중앙선 획(애니메이션용) + SignatureDesign(연습/저장용) 빌드
│  ├─ latinSignPaths.ts    # signature-animation 유래 영문 52자 중앙선 path 데이터
│  ├─ hangul.ts            # 한글 음절 → 초성/중성/종성 분해 유틸
│  ├─ hangulStrokes.ts     # 자모별 필순 스켈레톤 좌표
│  ├─ calligraphy.ts       # 스켈레톤 스무딩(smoothPath) 등 공용 헬퍼
│  ├─ scoring.ts           # 리샘플 + 평균 거리 채점
│  ├─ freehand.ts          # perfect-freehand outline → SVG path
│  └─ export.ts            # SVG/PNG 내보내기(시안·사용자 트레이싱 공용)
└─ components/
   ├─ NameInput.tsx        # 첫 화면(히어로 + 영문 이름 입력)
   ├─ StrokeAnimator.tsx   # 획순 애니메이션 뷰어(self-drawing)
   ├─ TracingPractice.tsx  # 트레이싱 연습 모드
   └─ SignatureThumb.tsx   # 완성 화면의 정적 사인 미리보기
```

> `signature.ts` / `fonts.ts` / `DesignCard.tsx`와 `public/fonts/` 폰트 파일들은 이전 버전(폰트 기반 시안 갤러리)의 잔재로, 현재 플로우에서는 더 이상 참조되지 않습니다. 소스에는 남아 있지만 앱 번들(JS)에는 포함되지 않습니다 — 단, `public/fonts/`는 Vite가 정적 파일을 그대로 복사하므로 빌드 산출물 용량에는 영향을 줍니다([알려진 한계](#️-알려진-한계) 참고).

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

## 🔤 출처 · 라이선스

- 영문 손글씨 획 데이터: [`Ayo-Osota/signature-animation`](https://github.com/Ayo-Osota/signature-animation) — **ISC License**
- (레거시, 미사용) 번들 폰트: `public/fonts/`는 모두 **SIL Open Font License 1.1**(상업적 이용 가능). 목록·저작권·전문은 [`public/fonts/LICENSE.md`](public/fonts/LICENSE.md) 참고.

## 🗺 로드맵

- **현재**: 영문 이름 → 손글씨 사인 1종 → 획순 애니메이션 → 트레이싱 연습 → SVG/PNG 저장
- **다음 후보**: 한글 이름 입력 재지원(필순 스켈레톤은 이미 구현됨), 손글씨 스타일 여러 종류 제공, DTW 채점 고도화, 공유 기능

## ⚠️ 알려진 한계

- **영문 이름만 지원**합니다. 한글 자모 필순 스켈레톤 자체는 `hangul.ts`/`hangulStrokes.ts`에 구현돼 있지만, 현재 입력 UI가 영문만 받도록 제한돼 있어 연결되어 있지 않습니다.
- 손글씨 스타일은 이름·문자 조합에 대해 **결정적으로 하나만** 생성됩니다(다른 느낌으로 다시 생성하는 기능 없음).
- 채점은 평균 거리 기반 1차 방식으로, 초기값은 관대하게(`passDistanceRatio: 0.06`) 설정. 피드백 기반 튜닝 권장.
- `public/fonts/`(약 37MB, 이전 버전의 폰트 기반 시안 갤러리 잔재)가 현재 앱에서는 쓰이지 않지만, Vite가 `public/`을 통째로 정적 복사하기 때문에 빌드 산출물 용량을 불필요하게 늘립니다. 실제 배포 전 정리(삭제 또는 별도 아카이브)를 권장합니다.
