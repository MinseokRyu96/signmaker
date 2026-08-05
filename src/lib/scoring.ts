import type { StrokeScore } from '@/types';
import { SCORING } from '@/constants';

export interface Pt {
  x: number;
  y: number;
}

/** SVGPathElement를 호길이 기준 n개의 점으로 균등 리샘플 */
export function resamplePathElement(el: SVGPathElement, n: number): Pt[] {
  const total = el.getTotalLength();
  if (!(total > 0) || n < 2) {
    const p = el.getPointAtLength(0);
    return [{ x: p.x, y: p.y }];
  }
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p = el.getPointAtLength((total * i) / (n - 1));
    pts.push({ x: p.x, y: p.y });
  }
  return pts;
}

/** 임의 폴리라인을 호길이 기준 n개의 점으로 균등 리샘플 */
export function resamplePolyline(points: Pt[], n: number): Pt[] {
  if (points.length <= 1 || n < 2) return points.slice();

  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  }
  const total = cum[cum.length - 1];
  if (total === 0) return [points[0], points[points.length - 1]];

  const out: Pt[] = [];
  let seg = 0;
  for (let i = 0; i < n; i++) {
    const target = (total * i) / (n - 1);
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg] || 1;
    const t = (target - cum[seg]) / segLen;
    out.push({
      x: points[seg].x + (points[seg + 1].x - points[seg].x) * t,
      y: points[seg].y + (points[seg + 1].y - points[seg].y) * t,
    });
  }
  return out;
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function nearestDistance(p: Pt, arr: Pt[]): number {
  let min = Infinity;
  for (const q of arr) {
    const d = dist(p, q);
    if (d < min) min = d;
  }
  return min;
}

/**
 * 사용자 경로를 기준 획과 비교해 채점한다. (PRD §5.3 · 평균 거리 매칭 1차)
 * - 대칭 평균 거리: 사용자→기준 이탈 + 기준→사용자 미커버 를 모두 반영
 * - 합격 임계값은 viewBox 대각선 비율(SCORING.passDistanceRatio)로 스케일
 *
 * @param userPoints 입력 좌표(viewBox 좌표계)
 * @param guidePoints 기준 획 리샘플 좌표(viewBox 좌표계)
 * @param diagonal   viewBox 대각선 길이
 */
export function scoreStroke(userPoints: Pt[], guidePoints: Pt[], diagonal: number): StrokeScore {
  if (userPoints.length < SCORING.minPoints) {
    return { score: 0, passed: false, meanDistance: Infinity };
  }

  const user = resamplePolyline(userPoints, SCORING.userSamples);

  // 사용자 → 기준: 얼마나 선을 잘 따라갔나
  let sumU = 0;
  for (const p of user) sumU += nearestDistance(p, guidePoints);
  const meanU = sumU / user.length;

  // 기준 → 사용자: 획 전체를 얼마나 커버했나(중간에 멈추면 커짐)
  let sumG = 0;
  for (const p of guidePoints) sumG += nearestDistance(p, user);
  const meanG = sumG / guidePoints.length;

  const meanDistance = (meanU + meanG) / 2;
  const threshold = diagonal * SCORING.passDistanceRatio;

  // meanDistance == threshold 이면 정확히 커트라인 점수가 되도록 매핑
  const raw = 100 - (meanDistance / threshold) * (100 - SCORING.passScore);
  const score = Math.max(0, Math.min(100, Math.round(raw)));

  // 평균 거리만으로는 "글자 일부만 그리고 손을 뗌"을 걸러내지 못한다.
  // 기준 획의 시작점·끝점 근처까지 실제로 그렸는지 확인해 한 글자를
  // 끝까지 따라 그리기 전에 다음 글자로 넘어가는 것을 막는다.
  const endpointTolerance = threshold * SCORING.endpointToleranceRatio;
  const startCovered = nearestDistance(guidePoints[0], user) <= endpointTolerance;
  const endCovered = nearestDistance(guidePoints[guidePoints.length - 1], user) <= endpointTolerance;

  return { score, passed: score >= SCORING.passScore && startCovered && endCovered, meanDistance };
}

/**
 * 여러 개의 기준 획 SVGPathElement를 하나의 이어진 서명으로 보고,
 * 각 획 길이에 비례한 개수로 균등 리샘플해 이어붙인다.
 * (짧은 획과 긴 획에 같은 점 개수를 주면 짧은 획이 과대 대표되는 문제 방지)
 */
export function resampleGuideElements(elements: SVGPathElement[], totalSamples: number): Pt[] {
  const lengths = elements.map((el) => el.getTotalLength());
  const totalLen = lengths.reduce((a, b) => a + b, 0) || 1;
  const pts: Pt[] = [];
  elements.forEach((el, i) => {
    const n = Math.max(3, Math.round((lengths[i] / totalLen) * totalSamples));
    pts.push(...resamplePathElement(el, n));
  });
  return pts;
}

/**
 * 펜을 여러 번 뗐다 붙여 그린 사용자 획(스트로크 배열)을 하나로 리샘플한다.
 * 스트로크 사이를 직선으로 잇지 않고 각각 독립적으로 리샘플해 이어붙인다.
 */
export function resampleUserStrokes(strokes: Pt[][], totalSamples: number): Pt[] {
  const nonEmpty = strokes.filter((s) => s.length > 0);
  if (nonEmpty.length === 0) return [];
  const lengths = nonEmpty.map((s) => {
    let len = 0;
    for (let i = 1; i < s.length; i++) len += dist(s[i - 1], s[i]);
    return len;
  });
  const totalLen = lengths.reduce((a, b) => a + b, 0) || 1;
  const pts: Pt[] = [];
  nonEmpty.forEach((s, i) => {
    const n = Math.max(2, Math.round((lengths[i] / totalLen) * totalSamples));
    pts.push(...resamplePolyline(s, n));
  });
  return pts;
}

/**
 * 한 획씩이 아니라, 이름 전체(여러 획을 이어 쓴 서명)를 한 번에 채점한다.
 * 실제 서명은 글자 수와 무관하게 한 번에 이어서 쓰기 때문에, 획 단위로 끊어
 * 채점하지 않고 전체 궤적을 기준 획 전체와 비교한다.
 *
 * @param userStrokes 사용자가 그린 완성된 스트로크들(펜을 뗀 지점마다 구분)
 * @param guidePoints resampleGuideElements로 만든 기준 전체 궤적
 * @param diagonal    viewBox 대각선 길이
 */
export function scoreWhole(userStrokes: Pt[][], guidePoints: Pt[], diagonal: number): StrokeScore {
  const totalUserPoints = userStrokes.reduce((sum, s) => sum + s.length, 0);
  if (totalUserPoints < SCORING.minPoints || guidePoints.length === 0) {
    return { score: 0, passed: false, meanDistance: Infinity };
  }

  const user = resampleUserStrokes(userStrokes, SCORING.userSamples * 2);

  let sumU = 0;
  for (const p of user) sumU += nearestDistance(p, guidePoints);
  const meanU = sumU / user.length;

  let sumG = 0;
  for (const p of guidePoints) sumG += nearestDistance(p, user);
  const meanG = sumG / guidePoints.length;

  const meanDistance = (meanU + meanG) / 2;
  const threshold = diagonal * SCORING.passDistanceRatio;

  const raw = 100 - (meanDistance / threshold) * (100 - SCORING.passScore);
  const score = Math.max(0, Math.min(100, Math.round(raw)));

  const endpointTolerance = threshold * SCORING.endpointToleranceRatio;
  const startCovered = nearestDistance(guidePoints[0], user) <= endpointTolerance;
  const endCovered = nearestDistance(guidePoints[guidePoints.length - 1], user) <= endpointTolerance;

  return { score, passed: score >= SCORING.passScore && startCovered && endCovered, meanDistance };
}
