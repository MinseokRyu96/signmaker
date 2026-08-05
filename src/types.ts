/** 입력 이름의 문자 체계 */
export type Script = 'ko' | 'latin';

/** 시안에 적용할 수 있는 장식 요소 */
export type Decoration = 'underline' | 'initialEmphasis' | 'flourish';

/** 번들된 스크립트체 폰트 정의 */
export interface FontDef {
  key: string;
  /** UI에 표시할 폰트 이름 */
  label: string;
  /** public 기준 경로 (예: /fonts/GreatVibes-Regular.ttf) */
  file: string;
  /** 이 폰트가 어울리는 문자 체계 */
  script: Script;
  /** 렌더 시 획 굵기 배율(폰트별 시각 보정) */
  strokeScale: number;
}

/**
 * 순서가 있는 하나의 획.
 * - glyph: 이름의 한 글자 윤곽
 * - decoration: 밑줄·플로리시 등 장식 획
 * path 길이는 렌더 시 SVGPathElement.getTotalLength()로 측정하므로 저장하지 않는다.
 */
export interface Stroke {
  d: string;
  kind: 'glyph' | 'decoration';
  /**
   * 실제 펜이 지나간 순서의 점열(있으면 애니메이션이 이 순서를 그대로 따라 그린다).
   * 절차적 한글 붓터치 획에서만 채워지고, 폰트 글리프 기반 획(영문 등)은 없다.
   */
  points?: [number, number][];
}

/** AI가 제안하는 하나의 사인 시안 */
export interface SignatureDesign {
  id: string;
  /** 스타일 이름 (예: "우아한 필기체") */
  styleName: string;
  /** 스타일 한 줄 설명 */
  description: string;
  fontKey: string;
  decorations: Decoration[];
  /** 순서가 있는 획 배열 — 애니메이션/트레이싱 공용 */
  strokes: Stroke[];
  /** 완성 모양(채움) 썸네일용 글자 합본 path */
  fillPath: string;
  /** "minX minY width height" */
  viewBox: string;
  width: number;
  height: number;
  /** 렌더 stroke 굵기(px, viewBox 좌표계) */
  strokeWidth: number;
}

/** 트레이싱 한 획 채점 결과 */
export interface StrokeScore {
  /** 0~100 */
  score: number;
  passed: boolean;
  /** 사용자 경로 평균 이탈 거리(viewBox 좌표계) */
  meanDistance: number;
}
