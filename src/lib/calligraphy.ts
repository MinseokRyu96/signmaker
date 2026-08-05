/**
 * 한글 음절을 초성/중성/종성으로 분해해 절차적으로 붓글씨 획을 합성한다.
 * 폰트 글리프를 그대로 쓰는 대신, 단순 스켈레톤(직선/꺾은선)에 스무딩·굵기 변화(taper)·
 * 미세한 랜덤 흔들림을 더해 매번 조금씩 다른, 실제로 손으로 그린 듯한 사인을 만든다.
 */
import { getStroke } from 'perfect-freehand';
import { getSvgPathFromStroke } from './freehand';
import { COMPOUND_JONGSEONG, DOUBLE_CONSONANT_BASE, decomposeHangul } from './hangul';
import { BASE_CONSONANT, BASE_VOWEL, resolveChoStrokes, type SkeletonPoint, type SkeletonStroke } from './hangulStrokes';

export interface BrushStyle {
  key: string;
  label: string;
  /** 획 굵기(음절 크기 대비 비율) */
  strokeWidthRatio: number;
  thinning: number;
  smoothing: number;
  streamline: number;
  /** 완성된 잉크 획 표면에 더하는 미세 흔들림(음절 크기 대비 비율) — 질감 수준의 떨림 */
  jitterAmp: number;
  /**
   * 자모 스켈레톤 좌표 자체를 뒤트는 정도(로컬 0~100 박스 기준 픽셀).
   * jitterAmp가 표면 질감이라면 이건 글자의 실제 비율·기울기·곡률을 바꿔
   * "같은 그림이 살짝 흔들리는" 게 아니라 "다른 손글씨로 다시 쓴" 느낌을 만든다.
   */
  structureJitter: number;
  /** 음절 간 흘림 연결선 표시 여부 */
  connect: boolean;
}

/**
 * 고정된 목록에서 골라 순서만 바꾸면 결국 같은 조합이 반복된다.
 * 대신 각 파라미터를 연속적인 범위 안에서 난수로 뽑아 매번 실제로 다른 붓을 만든다.
 */
export function randomBrush(rng: () => number): BrushStyle {
  const strokeWidthRatio = 0.04 + rng() * 0.09; // 가는 펜 ~ 두꺼운 붓
  const thinning = 0.45 + rng() * 0.35;
  const smoothing = 0.4 + rng() * 0.28;
  const streamline = 0.35 + rng() * 0.28;
  const jitterAmp = 0.015 + rng() * 0.038;
  const structureJitter = 9 + rng() * 18; // 로컬 0~100 박스 기준 9~27 (자모 비율이 눈에 띄게 달라짐)
  const connect = rng() < 0.4;

  const thicknessLabel = strokeWidthRatio > 0.09 ? '두꺼운 붓' : strokeWidthRatio > 0.068 ? '중간 붓' : '가는 펜';
  const textureLabel = jitterAmp > 0.038 ? ' · 거친 질감' : '';
  const label = `${thicknessLabel}${connect ? ' · 흘림' : ''}${textureLabel}`;

  return {
    key: `r${Math.round(strokeWidthRatio * 1000)}-${Math.round(jitterAmp * 1000)}-${Math.round(structureJitter)}-${connect ? 1 : 0}`,
    label,
    strokeWidthRatio,
    thinning,
    smoothing,
    streamline,
    jitterAmp,
    structureJitter,
    connect,
  };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function extend(b: BBox, x: number, y: number): void {
  b.minX = Math.min(b.minX, x);
  b.minY = Math.min(b.minY, y);
  b.maxX = Math.max(b.maxX, x);
  b.maxY = Math.max(b.maxY, y);
}

function placeSkeleton(skeleton: SkeletonStroke, rect: Rect): SkeletonPoint[] {
  return skeleton.map(([px, py]) => [rect.x + (px / 100) * rect.w, rect.y + (py / 100) * rect.h]);
}

export type { Rect };

/**
 * 자모 스켈레톤의 각 좌표(로컬 0~100 박스 기준)를 amount만큼 뒤틀어 매 생성마다
 * 실제로 다른 비율·기울기·곡률의 글자가 나오게 한다. 시작/끝점은 다른 획과 이어지는
 * 지점이라 절반만 흔들어 자모끼리 어긋나 보이지 않게 한다.
 */
export function perturbSkeletonLocal(skeleton: SkeletonStroke, rng: () => number, amount: number): SkeletonStroke {
  const n = skeleton.length;
  return skeleton.map(([x, y], i) => {
    const isEndpoint = i === 0 || i === n - 1;
    const a = isEndpoint ? amount * 0.5 : amount;
    return [x + (rng() * 2 - 1) * a, y + (rng() * 2 - 1) * a];
  });
}

/** Catmull-Rom 스플라인으로 꺾인 스켈레톤을 부드러운 곡선 점열로 보간한다. */
export function smoothPath(points: SkeletonPoint[], samplesPerSeg: number): SkeletonPoint[] {
  if (points.length < 2) return points;
  if (points.length === 2) {
    const [a, b] = points;
    const out: SkeletonPoint[] = [];
    for (let i = 0; i <= samplesPerSeg; i++) {
      const t = i / samplesPerSeg;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return out;
  }
  const pts = [points[0], ...points, points[points.length - 1]];
  const out: SkeletonPoint[] = [];
  for (let i = 0; i < pts.length - 3; i++) {
    const [p0, p1, p2, p3] = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]];
    for (let j = 0; j < samplesPerSeg; j++) {
      const t = j / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function applyJitter(points: SkeletonPoint[], rng: () => number, amp: number): SkeletonPoint[] {
  if (amp <= 0) return points;
  const phase = rng() * Math.PI * 2;
  const freq = 1.4 + rng() * 1.2;
  return points.map((p, i) => {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const t = i / (points.length - 1 || 1);
    const offset = amp * Math.sin(t * Math.PI * freq + phase);
    return [p[0] + nx * offset, p[1] + ny * offset];
  });
}

function pressureAt(t: number): number {
  if (t < 0.15) return 0.3 + (t / 0.15) * 0.6;
  if (t > 0.82) return 0.9 - ((t - 0.82) / 0.18) * 0.6;
  return 0.9 + Math.sin(t * Math.PI) * 0.05;
}

/** 스켈레톤 하나(이미 배치 좌표)를 굵기 변화가 있는 잉크 획 path로 변환한다. */
export function strokeToTaperedPath(
  placed: SkeletonPoint[],
  rng: () => number,
  brush: BrushStyle,
  refSize: number,
): { d: string; points: SkeletonPoint[] } {
  const smoothed = smoothPath(placed, 10);
  const jittered = applyJitter(smoothed, rng, brush.jitterAmp * refSize);
  const withPressure = jittered.map((p, i): [number, number, number] => {
    const t = i / (jittered.length - 1 || 1);
    const pressure = Math.max(0.15, Math.min(1, pressureAt(t) * (1 + (rng() * 2 - 1) * 0.1)));
    return [p[0], p[1], pressure];
  });
  const outline = getStroke(withPressure, {
    size: refSize * brush.strokeWidthRatio,
    thinning: brush.thinning,
    smoothing: brush.smoothing,
    streamline: brush.streamline,
    simulatePressure: false,
    last: true,
  });
  return { d: getSvgPathFromStroke(outline), points: jittered };
}

/**
 * 자모를 하나하나 정직하게 그리는 대신, 전문 서명가처럼 나머지 글자를 하나의 이어진
 * 굵은 궤적(물결 + 마무리 루프)으로 과감하게 축약해서 그린다.
 * waveCount는 생략되는 글자 수만큼의 리듬(굴곡)만 암시하고 실제 자모 형태는 그리지 않는다.
 */
export function composeAbstractFlourish(
  startX: number,
  size: number,
  waveCount: number,
  rng: () => number,
  brush: BrushStyle,
): { d: string; points: SkeletonPoint[]; endX: number } {
  const midY = size * 0.55;
  const span = size * Math.max(1, waveCount) * 0.85;
  const endX = startX + span;

  const skeleton: SkeletonPoint[] = [[startX, midY]];
  for (let i = 1; i <= waveCount; i++) {
    const x = startX + (span * i) / (waveCount + 1);
    const dir = i % 2 === 0 ? 1 : -1;
    skeleton.push([x, midY + dir * size * (0.2 + rng() * 0.14)]);
  }
  skeleton.push([endX, midY + size * 0.05]);

  // 마무리 루프: 서명 특유의 감아 도는 꼬리
  const loopCx = endX + size * 0.22;
  const loopCy = midY + size * 0.1;
  const turns = 1.15 + rng() * 0.35;
  const loopSamples = 22;
  for (let i = 0; i <= loopSamples; i++) {
    const t = (i / loopSamples) * Math.PI * 2 * turns;
    const rMod = 1 - 0.18 * (i / loopSamples);
    skeleton.push([
      loopCx + Math.cos(t - Math.PI / 2) * size * 0.28 * rMod,
      loopCy + Math.sin(t - Math.PI / 2) * size * 0.22 * rMod,
    ]);
  }

  const { d, points } = strokeToTaperedPath(skeleton, rng, brush, size * 1.15);
  return { d, points, endX: loopCx + size * 0.28 };
}

function resolveJongStrokes(jong: string): SkeletonStroke[][] {
  const compound = COMPOUND_JONGSEONG[jong];
  if (compound) return [BASE_CONSONANT[compound[0]], BASE_CONSONANT[compound[1]]];
  const doubled = DOUBLE_CONSONANT_BASE[jong];
  if (doubled) return [BASE_CONSONANT[doubled], BASE_CONSONANT[doubled]];
  return [BASE_CONSONANT[jong]];
}

export interface ComposedSyllable {
  /** 각 획의 최종 잉크 path (모두 kind: glyph) */
  strokeDs: string[];
  /** strokeDs와 같은 순서 — 실제 펜이 지나간 점열(획순 애니메이션이 이 순서를 따라간다) */
  strokePoints: SkeletonPoint[][];
  bbox: BBox;
  /** 다음 글자 기준선 x 위치 계산을 위한 우측 경계 */
  rightEdge: number;
}

/**
 * 한글 음절 하나를 초성/중성/종성 스켈레톤으로 분해해 잉크 획들로 합성한다.
 * originX/size는 상위 이름 레이아웃에서 정한 음절 박스(정사각형) 기준.
 */
export function composeHangulSyllable(
  ch: string,
  originX: number,
  size: number,
  rng: () => number,
  brush: BrushStyle,
): ComposedSyllable | null {
  const decomp = decomposeHangul(ch);
  if (!decomp) return null;

  const hasJong = decomp.jong !== '';
  const vowel = BASE_VOWEL[decomp.jung];
  const bodyH = hasJong ? size * 0.72 : size;

  let choRect: Rect;
  let jungRect: Rect;
  if (vowel.layout === 'right') {
    choRect = { x: originX, y: 0, w: size * 0.46, h: bodyH };
    jungRect = { x: originX + size * 0.42, y: 0, w: size * 0.58, h: bodyH };
  } else {
    choRect = { x: originX, y: 0, w: size, h: bodyH * 0.46 };
    jungRect = { x: originX, y: bodyH * 0.4, w: size, h: bodyH * 0.6 };
  }

  const bbox: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const strokeDs: string[] = [];
  const strokePoints: SkeletonPoint[][] = [];

  const emitGroup = (groups: SkeletonStroke[][], rect: Rect) => {
    const rects: Rect[] =
      groups.length === 2
        ? [
            { x: rect.x, y: rect.y, w: rect.w * 0.46, h: rect.h },
            { x: rect.x + rect.w * 0.54, y: rect.y, w: rect.w * 0.46, h: rect.h },
          ]
        : [rect];
    groups.forEach((strokes, gi) => {
      strokes.forEach((skeleton) => {
        const perturbed = perturbSkeletonLocal(skeleton, rng, brush.structureJitter);
        const placed = placeSkeleton(perturbed, rects[gi]);
        const { d, points } = strokeToTaperedPath(placed, rng, brush, size);
        strokeDs.push(d);
        strokePoints.push(points);
        points.forEach(([x, y]) => extend(bbox, x, y));
      });
    });
  };

  emitGroup(resolveChoStrokes(decomp.cho), choRect);
  emitGroup([vowel.strokes], jungRect);

  if (hasJong) {
    const jongRect: Rect = { x: originX, y: bodyH, w: size, h: size - bodyH };
    emitGroup(resolveJongStrokes(decomp.jong), jongRect);
  }

  return { strokeDs, strokePoints, bbox, rightEdge: originX + size };
}
