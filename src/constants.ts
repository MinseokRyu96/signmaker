/**
 * 앱 전역 설정값. PRD §5.3 / §10 에 따라 채점 관대함(threshold)은
 * 이곳에서 조정한다. 초기값은 "느슨하게" 잡고 사용자 피드백으로 튜닝한다.
 */

/** 시안 생성 시 내부 좌표계에서 사용하는 기준 글자 크기(px) */
export const DESIGN_FONT_SIZE = 200;

/** viewBox 여백 (px, 내부 좌표계) */
export const DESIGN_PADDING = 40;

/** 최대 입력 글자 수 */
export const MAX_NAME_LENGTH = 12;

/** 생성할 시안 개수 */
export const DESIGN_COUNT = 10;

/** 트레이싱 채점 설정 */
export const SCORING = {
  /** 기준 path를 몇 개의 점으로 리샘플할지 */
  guideSamples: 120,
  /** 사용자 경로를 몇 개의 점으로 리샘플할지 */
  userSamples: 80,
  /**
   * 합격 허용 이탈 거리. viewBox 대각선 길이에 대한 비율.
   * 값이 클수록 관대하다. (초기: 넉넉하게 6%)
   */
  passDistanceRatio: 0.06,
  /** 합격 점수 커트라인 (0~100) */
  passScore: 60,
  /** 최소 입력 점 개수(너무 짧은 낙서 방지) */
  minPoints: 8,
  /**
   * 기준 획의 시작/끝 지점을 "커버했다"고 인정할 허용 거리.
   * threshold(passDistanceRatio 기준 거리)에 곱하는 배율.
   * 이 값보다 시작/끝점에서 멀면 글자를 끝까지 그리지 않은 것으로 보고 불합격 처리한다.
   */
  endpointToleranceRatio: 1.5,
} as const;

/** 획순 애니메이션 설정 */
export const ANIMATION = {
  /** path 길이(px) 당 재생 시간(ms) — 1x 기준 */
  msPerUnit: 2.2,
  /** 한 획 최소/최대 재생 시간(ms) */
  minStrokeMs: 350,
  maxStrokeMs: 2200,
  /** 획과 획 사이 간격(ms) */
  gapMs: 180,
  /** 선택 가능한 배속 */
  speeds: [0.5, 1, 2] as const,
} as const;

/** 토스 스타일 색상 팔레트 */
export const COLORS = {
  primary: '#3182F6',
  primaryDark: '#1B64DA',
  ink: '#191F28',
  guide: '#D1D6DB',
  success: '#00C471',
  danger: '#F04452',
  bg: '#FFFFFF',
  bgSoft: '#F2F4F6',
  textStrong: '#191F28',
  textWeak: '#8B95A1',
} as const;
