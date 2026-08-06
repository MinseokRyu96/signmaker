/**
 * 획순 애니메이션용 "중앙선(centerline) 획" 생성기.
 *
 * signature-animation(github.com/Ayo-Osota/signature-animation, ISC) 기법을 차용한다:
 * 각 글자를 채우지 않고 하나의 연속 중앙선 stroke으로 두고 stroke-dashoffset로 "스스로
 * 그려지게(self-drawing)" 한다. 영문은 그 라이브러리의 글자 path를 그대로 쓰고, 한글은
 * 같은 방식을 자모 필순 골격(초성→중성→종성·자모 내부 획순)에 적용해 통합한다.
 */
import { getStroke } from 'perfect-freehand';
import type { SignatureDesign, Stroke } from '@/types';
import { COMPOUND_JONGSEONG, DOUBLE_CONSONANT_BASE, decomposeHangul } from './hangul';
import { BASE_CONSONANT, BASE_VOWEL, resolveChoStrokes, type SkeletonPoint, type SkeletonStroke } from './hangulStrokes';
import { getSvgPathFromStroke } from './freehand';
import { LATIN_SIGN } from './latinSignPaths';

/** Catmull-Rom 스플라인으로 꺾인 스켈레톤을 부드러운 곡선 점열로 보간한다. */
function smoothPath(points: SkeletonPoint[], samplesPerSeg: number): SkeletonPoint[] {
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

export interface SignStroke {
  /** 중앙선 path (self-drawing 대상) */
  d: string;
  /** 배치용 transform(영문 글자 이동). 한글은 좌표에 직접 반영해 없음 */
  transform?: string;
  /** 최종 좌표계 기준 중앙선 점열(리본 채움용). 영문은 곡선을 샘플링해 채운다 */
  points: [number, number][];
}

export interface SignAnimation {
  strokes: SignStroke[];
  viewBox: string;
  strokeWidth: number;
}

/** 영문 곡선 path를 좌표 점열로 샘플링(브라우저). transform(tx) 반영. */
function sampleLatinPath(d: string, tx: number, ty: number): [number, number][] {
  if (typeof document === 'undefined') return [];
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  el.setAttribute('d', d);
  const len = el.getTotalLength();
  if (!(len > 0)) return [];
  const n = Math.max(8, Math.round(len / 3));
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const p = el.getPointAtLength((i / n) * len);
    pts.push([p.x + tx, p.y + ty]);
  }
  return pts;
}

const HANGUL_RE = /[가-힣]/;

function polyToPath(pts: [number, number][]): string {
  if (pts.length === 0) return '';
  return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
}

function resolveJong(jong: string): SkeletonStroke[][] {
  const compound = COMPOUND_JONGSEONG[jong];
  if (compound) return [BASE_CONSONANT[compound[0]], BASE_CONSONANT[compound[1]]];
  const doubled = DOUBLE_CONSONANT_BASE[jong];
  if (doubled) return [BASE_CONSONANT[doubled], BASE_CONSONANT[doubled]];
  return [BASE_CONSONANT[jong]];
}

interface Rect { x: number; y: number; w: number; h: number; }

/** 한글 음절 하나의 자모 필순 중앙선(획별 점열)을 originX 기준 size 박스에 배치해 돌려준다. */
function jamoSkeleton(ch: string, originX: number, size: number): [number, number][][] {
  const decomp = decomposeHangul(ch);
  if (!decomp) return [];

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

  const out: [number, number][][] = [];
  const place = (sk: SkeletonStroke, rect: Rect): [number, number][] =>
    sk.map(([px, py]) => [rect.x + (px / 100) * rect.w, rect.y + (py / 100) * rect.h]);

  const emit = (groups: SkeletonStroke[][], rect: Rect) => {
    const rects: Rect[] =
      groups.length === 2
        ? [
            { x: rect.x, y: rect.y, w: rect.w * 0.46, h: rect.h },
            { x: rect.x + rect.w * 0.54, y: rect.y, w: rect.w * 0.46, h: rect.h },
          ]
        : [rect];
    groups.forEach((strokes, gi) => {
      strokes.forEach((sk) => out.push(smoothPath(place(sk, rects[gi]), 8)));
    });
  };

  emit(resolveChoStrokes(decomp.cho), choRect);
  emit([vowel.strokes], jungRect);
  if (hasJong) emit(resolveJong(decomp.jong), { x: originX, y: bodyH, w: size, h: size - bodyH });

  return out;
}

/** 이름 → 필순대로 self-drawing할 중앙선 획 목록 + viewBox + 획 굵기 */
export function buildSignAnimation(name: string): SignAnimation {
  const chars = [...name];
  const strokes: SignStroke[] = [];
  const pad = 10;

  if (HANGUL_RE.test(name)) {
    const size = 100;
    const spacing = size * 0.14;
    let cursor = 0;
    let maxX = 0;
    chars.forEach((ch) => {
      const jamo = jamoSkeleton(ch, cursor, size);
      if (jamo.length === 0) {
        cursor += size * 0.6 + spacing;
        return;
      }
      jamo.forEach((poly) => strokes.push({ d: polyToPath(poly), points: poly }));
      cursor += size + spacing;
      maxX = cursor - spacing;
    });
    const width = Math.max(size, maxX);
    return {
      strokes,
      viewBox: `${-pad} ${-pad} ${width + pad * 2} ${size + pad * 2}`,
      strokeWidth: size * 0.05,
    };
  }

  // 영문: signature-animation의 글자 path를 커닝(margin)대로 좌→우 배치
  const unitH = 51;
  let cursor = 0;
  let minX = 0;
  let maxX = 0;
  chars.forEach((ch) => {
    const g = LATIN_SIGN[ch] ?? LATIN_SIGN[ch.toLowerCase()] ?? LATIN_SIGN[ch.toUpperCase()];
    if (!g) {
      cursor += 14; // 공백 등
      return;
    }
    const drawX = cursor + g.ml;
    strokes.push({
      d: g.d,
      transform: `translate(${drawX.toFixed(2)} 0)`,
      points: sampleLatinPath(g.d, drawX, 0),
    });
    minX = Math.min(minX, drawX);
    maxX = Math.max(maxX, drawX + g.w);
    cursor += g.ml + g.w + g.mr;
  });
  const width = Math.max(unitH, maxX - minX);
  return {
    strokes,
    viewBox: `${minX - pad} ${-pad} ${width + pad * 2} ${unitH + pad * 2}`,
    strokeWidth: 2.2,
  };
}

/**
 * "손글씨 서명" 시안 — 획순 애니메이션과 동일한 중앙선을 채운 리본(perfect-freehand)으로
 * 만든 SignatureDesign. 그래서 이 카드는 카드/따라그리기/저장이 애니메이션과 완전히 일치한다.
 */
export function buildSignDesign(name: string, id: string): SignatureDesign {
  const anim = buildSignAnimation(name);
  const strokes: Stroke[] = [];
  const fillParts: string[] = [];

  anim.strokes.forEach((s) => {
    if (s.points.length < 2) return;
    const outline = getStroke(s.points, {
      size: anim.strokeWidth,
      thinning: 0,
      smoothing: 0.6,
      streamline: 0.4,
      simulatePressure: false,
      last: true,
    });
    const d = getSvgPathFromStroke(outline);
    strokes.push({ d, points: s.points });
    fillParts.push(d);
  });

  const [, , w, h] = anim.viewBox.split(/\s+/).map(Number);
  return {
    id,
    styleName: '손글씨 서명',
    description: '펜으로 흘려 쓴 실제 손글씨 · 획순과 동일',
    strokes,
    fillPath: fillParts.join(' '),
    viewBox: anim.viewBox,
    width: w,
    height: h,
    strokeWidth: anim.strokeWidth,
  };
}
