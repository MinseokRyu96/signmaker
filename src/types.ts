/**
 * 순서가 있는 하나의 잉크 획.
 * points가 있으면 애니메이션이 그 펜 순서를 그대로 따라 그린다.
 * path 길이는 렌더 시 SVGPathElement.getTotalLength()로 측정하므로 저장하지 않는다.
 */
export interface Stroke {
  d: string;
  points?: [number, number][];
}

/** 손글씨 사인 하나(획순 애니메이션/트레이싱/저장 공용) */
export interface SignatureDesign {
  id: string;
  styleName: string;
  description: string;
  /** 순서가 있는 획 배열 — 애니메이션/트레이싱 공용 */
  strokes: Stroke[];
  /** 완성 모양(채움) 미리보기용 글자 합본 path */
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
