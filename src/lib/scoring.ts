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

  return { score, passed: score >= SCORING.passScore, meanDistance };
}
