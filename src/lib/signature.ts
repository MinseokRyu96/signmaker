import type { Font } from 'opentype.js';
import type { Decoration, Script, SignatureDesign, Stroke } from '@/types';
import { DESIGN_FONT_SIZE, DESIGN_PADDING } from '@/constants';
import { fontsForScript, getFontDef, loadFont } from './fonts';
import { composeAbstractFlourish, composeHangulSyllable, randomBrush, type BrushStyle } from './calligraphy';
import { buildSignDesign } from './signStrokes';

/** 이름에 한글(가–힣)이 하나라도 있으면 'ko', 아니면 'latin' */
export function detectScript(name: string): Script {
  return /[가-힣]/.test(name) ? 'ko' : 'latin';
}

interface StyleSpec {
  /** 영문(latin)에서만 사용 — 번들 폰트 키 */
  fontKey?: string;
  /** 한글(ko)에서만 사용 — 매 생성마다 새로 뽑는 절차적 붓터치 파라미터 */
  brush?: BrushStyle;
  styleName: string;
  description: string;
  decorations: Decoration[];
  /** 글자 간격(px, 내부 좌표계). 필기체 연결을 위해 기본 0 */
  letterSpacing: number;
  /** 첫 글자 확대 배율 (initialEmphasis용) */
  initialScale: number;
  /** true면 자모를 다 그리지 않고 전문 서명가처럼 하나의 굵은 흘림 궤적으로 축약(ko 전용) */
  abstract?: boolean;
  /** true면 획순 애니메이션과 동일한 중앙선 손글씨로 렌더(카드=애니메이션 일치) */
  sign?: boolean;
}

/**
 * 카드 슬롯 10개. 인덱스에 고정되어 있어 "다시 생성"을 눌러도 각 위치의 스타일 정체성
 * (장식·렌더 방식)은 항상 같은 자리에 나온다. 실제로 달라지는 건 그 안에서의 폰트/붓터치뿐.
 * kind: 'font'(캘리그래피 폰트) · 'brush'(절차적 붓터치, 한글만) · 'abstract'(전문 서명가, 한글만).
 * 영문(latin)은 절차적 엔진이 없어 kind와 무관하게 모두 폰트로 렌더한다.
 */
type SlotKind = 'font' | 'brush' | 'abstract' | 'sign';
const SLOT_SPECS: { decorations: Decoration[]; baseScale: number; kind: SlotKind }[] = [
  { decorations: [], baseScale: 1, kind: 'sign' },
  { decorations: ['underline'], baseScale: 1, kind: 'font' },
  { decorations: ['initialEmphasis'], baseScale: 1.4, kind: 'font' },
  { decorations: ['flourish'], baseScale: 1, kind: 'font' },
  { decorations: [], baseScale: 1, kind: 'font' },
  { decorations: ['underline'], baseScale: 1, kind: 'font' },
  { decorations: ['initialEmphasis'], baseScale: 1.35, kind: 'brush' },
  { decorations: ['flourish'], baseScale: 1, kind: 'brush' },
  { decorations: [], baseScale: 1, kind: 'brush' },
  { decorations: [], baseScale: 1.05, kind: 'abstract' },
];

function styleLabel(decorations: Decoration[], abstract?: boolean): string {
  if (abstract) return '전문 서명가';
  const parts: string[] = [];
  if (decorations.includes('initialEmphasis')) parts.push('이니셜 강조');
  if (decorations.includes('underline')) parts.push('밑줄 강조');
  if (decorations.includes('flourish')) parts.push('플로리시 장식');
  return parts.length > 0 ? parts.join(' + ') : '클래식 필기체';
}

function styleDescription(decorations: Decoration[], abstract?: boolean): string {
  if (abstract) return '이름을 하나로 이어 흘려쓴 추상 서명';
  const parts: string[] = [];
  if (decorations.includes('initialEmphasis')) parts.push('첫 글자를 크게 부각');
  if (decorations.includes('underline')) parts.push('이름 아래 흐르는 밑줄 획');
  if (decorations.includes('flourish')) parts.push('휘감기는 장식 획');
  return parts.length > 0 ? parts.join(' · ') : '군더더기 없는 기본 서명체';
}

/** 손글씨 서명 슬롯 스펙(획순 애니메이션과 동일한 중앙선 손글씨) */
function signSpec(spacing: number): StyleSpec {
  return {
    sign: true,
    styleName: '손글씨 서명',
    description: '펜으로 흘려 쓴 실제 손글씨 · 획순과 동일',
    decorations: [],
    letterSpacing: spacing,
    initialScale: 1,
  };
}

/**
 * 이름 특성(문자 체계·음절 수)을 보고 스타일 조합을 선택한다.
 * 각 카드 슬롯의 정체성(클래식/밑줄/이니셜/플로리시/전문 서명가, 영문은 폰트)은
 * 이름에만 의존해 고정되므로 "다시 생성"해도 카드 위치가 뒤섞이지 않는다.
 * variant는 그 정체성 안에서의 붓터치·자모 구조(randomBrush)만 새로 뽑는다.
 *
 * @param variant "다시 생성"마다 바뀌는 시드 — 위치가 아니라 필적만 바꾼다.
 */
function selectStyles(name: string, script: Script, variant: number): StyleSpec[] {
  const seed = [...name.trim()].length; // 음절/글자 수
  // 긴 이름은 촘촘하게, 짧은 이름은 여유있게
  const baseSpacing = script === 'ko' ? DESIGN_FONT_SIZE * 0.06 : 0;
  const spacing = baseSpacing - Math.max(0, seed - 4) * (DESIGN_FONT_SIZE * 0.012);

  if (script === 'ko') {
    const koPool = fontsForScript('ko');

    return SLOT_SPECS.map((slot, i) => {
      const rng = makeRng(hashString(`${name}::ko-style::${variant}::${i}`));
      const { decorations, baseScale, kind } = slot;
      const initialScale = decorations.includes('initialEmphasis') ? baseScale + rng() * 0.3 : baseScale;

      if (kind === 'sign') return signSpec(spacing);

      if (kind === 'abstract') {
        // 전문 서명가: 자모를 다 그리지 않고 하나의 흘림 궤적으로 축약(절차적)
        const brush = randomBrush(rng);
        return {
          brush,
          styleName: styleLabel([], true),
          description: `${styleDescription([], true)} · ${brush.label}`,
          decorations: [],
          letterSpacing: spacing,
          initialScale: 1.05 + rng() * 0.15,
          abstract: true,
        };
      }

      if (kind === 'font') {
        // 폰트는 슬롯·이름·variant로 골라 "다시 생성"마다 실제로 다른 캘리그래피 폰트가 나오게 한다
        const font = koPool[(i + seed + variant) % koPool.length];
        return {
          fontKey: font.key,
          styleName: styleLabel(decorations),
          description: `${styleDescription(decorations)} · ${font.label}`,
          decorations,
          letterSpacing: spacing,
          initialScale,
        };
      }

      // 절차적 붓터치 슬롯
      const brush = randomBrush(rng);
      return {
        brush,
        styleName: styleLabel(decorations),
        description: `${styleDescription(decorations)} · ${brush.label}`,
        decorations,
        letterSpacing: spacing,
        initialScale,
      };
    });
  }

  // 영문: 절차적 엔진이 없어 모든 슬롯을 폰트로 렌더한다(손글씨 서명 슬롯 제외)
  const pool = fontsForScript(script);
  return SLOT_SPECS.map((slot, i) => {
    const rng = makeRng(hashString(`${name}::latin-style::${variant}::${i}`));
    if (slot.kind === 'sign') return signSpec(spacing);
    // 폰트는 슬롯·이름·variant로 골라 위치는 고정하면서 "다시 생성"마다 다른 폰트가 나오게 한다
    const font = pool[(i + seed + variant) % pool.length];
    const { decorations, baseScale } = slot;
    const initialScale = decorations.includes('initialEmphasis') ? baseScale + rng() * 0.3 : baseScale;
    return {
      fontKey: font.key,
      styleName: styleLabel(decorations),
      description: `${styleDescription(decorations)} · ${font.label}`,
      decorations,
      letterSpacing: spacing,
      initialScale,
    };
  });
}

/** 문자열 → 32bit 정수 해시 (FNV-1a) */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 시드 기반 결정적 PRNG (mulberry32). 같은 이름·같은 시안은 항상 같은 손글씨 변형을 낸다. */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** [-range, range] 균등 난수 */
function jitterRange(rng: () => number, range: number): number {
  return (rng() * 2 - 1) * range;
}

type PathCommand = {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
};

/**
 * 글자 path를 pivot 기준 미세 회전·수직 흔들림·스케일로 변형한다.
 * 실제 손글씨처럼 글자마다 살짝씩 다른 기울기/크기/기준선 위치를 만든다.
 */
function jitterGlyphPath(commands: PathCommand[], pivotX: number, angleDeg: number, dy: number, scale: number): void {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const transform = (x: number, y: number): [number, number] => {
    // 스케일은 pivot 기준, 회전 후 수직 흔들림(dy) 적용
    const sx = pivotX + (x - pivotX) * scale;
    const sy = y * scale;
    const rx = pivotX + (sx - pivotX) * cos - sy * sin;
    const ry = (sx - pivotX) * sin + sy * cos + dy;
    return [rx, ry];
  };

  for (const cmd of commands) {
    if (cmd.x !== undefined && cmd.y !== undefined) [cmd.x, cmd.y] = transform(cmd.x, cmd.y);
    if (cmd.x1 !== undefined && cmd.y1 !== undefined) [cmd.x1, cmd.y1] = transform(cmd.x1, cmd.y1);
    if (cmd.x2 !== undefined && cmd.y2 !== undefined) [cmd.x2, cmd.y2] = transform(cmd.x2, cmd.y2);
  }
}

/**
 * opentype.js의 Path.toPathData()는 인접한 숫자 사이 구분자를 생략할 때가 있어,
 * 특정 좌표 조합(특히 지터로 미세 변형한 뒤)에서 브라우저가 파싱 실패하는 잘못된
 * path 문자열을 만들 수 있다. 모든 숫자 사이에 공백을 명시적으로 넣어 항상 유효하게 만든다.
 */
function formatPathCommands(commands: PathCommand[], precision = 2): string {
  const n = (v: number) => v.toFixed(precision);
  const parts: string[] = [];
  for (const cmd of commands) {
    switch (cmd.type) {
      case 'M':
        parts.push(`M ${n(cmd.x!)} ${n(cmd.y!)}`);
        break;
      case 'L':
        parts.push(`L ${n(cmd.x!)} ${n(cmd.y!)}`);
        break;
      case 'C':
        parts.push(`C ${n(cmd.x1!)} ${n(cmd.y1!)} ${n(cmd.x2!)} ${n(cmd.y2!)} ${n(cmd.x!)} ${n(cmd.y!)}`);
        break;
      case 'Q':
        parts.push(`Q ${n(cmd.x1!)} ${n(cmd.y1!)} ${n(cmd.x!)} ${n(cmd.y!)}`);
        break;
      case 'Z':
        parts.push('Z');
        break;
    }
  }
  return parts.join(' ');
}

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function extend(b: BBox, x1: number, y1: number, x2: number, y2: number): void {
  b.minX = Math.min(b.minX, x1, x2);
  b.minY = Math.min(b.minY, y1, y2);
  b.maxX = Math.max(b.maxX, x1, x2);
  b.maxY = Math.max(b.maxY, y1, y2);
}

/** 이름 → 글자별 획 path 배열 + 채움 path + 경계상자 */
function buildGlyphStrokes(
  font: Font,
  name: string,
  spec: StyleSpec,
  seed: number,
): { strokes: Stroke[]; fillPath: string; bbox: BBox } {
  // stringToGlyphs는 일부 폰트의 미지원 GSUB(ccmp) 기능에서 예외를 던진다.
  // charToGlyph로 글자별 처리 → 예외 회피 + 글자 단위 획 분해에 더 적합.
  const chars = [...name];
  const strokes: Stroke[] = [];
  const fillParts: string[] = [];
  const bbox: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const rng = makeRng(seed);

  let penX = 0;
  chars.forEach((ch, i) => {
    const glyph = font.charToGlyph(ch);
    const size = i === 0 ? DESIGN_FONT_SIZE * spec.initialScale : DESIGN_FONT_SIZE;
    const scale = size / font.unitsPerEm;
    const path = glyph.getPath(penX, 0, size);

    if (path.commands.length > 0) {
      // 손글씨처럼 글자마다 살짝 다른 기울기·기준선·크기를 준다 (사람이 쓴 듯한 미세 변형)
      const angle = jitterRange(rng, 5);
      const dy = jitterRange(rng, DESIGN_FONT_SIZE * 0.03);
      const glyphScale = 1 + jitterRange(rng, 0.065);
      jitterGlyphPath(path.commands as PathCommand[], penX, angle, dy, glyphScale);

      const d = formatPathCommands(path.commands as PathCommand[], 2);
      strokes.push({ d, kind: 'glyph' });
      fillParts.push(d);
      const gb = path.getBoundingBox();
      extend(bbox, gb.x1, gb.y1, gb.x2, gb.y2);
    }

    penX += (glyph.advanceWidth ?? 0) * scale + spec.letterSpacing;
  });

  return { strokes, fillPath: fillParts.join(' '), bbox };
}

/**
 * 이름(한글) → 초성/중성/종성을 절차적으로 합성한 획 배열 + 채움 path + 경계상자.
 * 한글이 아닌 문자(숫자·영문·낱자모 등 혼용)가 섞이면 폴백 폰트로 보완 렌더링한다.
 */
function buildHangulStrokes(
  name: string,
  spec: StyleSpec,
  brush: BrushStyle,
  seed: number,
  fallbackFont: Font,
): { strokes: Stroke[]; fillPath: string; bbox: BBox } {
  if (spec.abstract) return buildAbstractHangulStrokes(name, brush, seed, fallbackFont);

  const chars = [...name];
  const strokes: Stroke[] = [];
  const fillParts: string[] = [];
  const bbox: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const rng = makeRng(seed);

  let penX = 0;
  let prevRightEdge: number | null = null;

  chars.forEach((ch, i) => {
    const size = i === 0 ? DESIGN_FONT_SIZE * spec.initialScale : DESIGN_FONT_SIZE;
    const composed = composeHangulSyllable(ch, penX, size, rng, brush);

    if (composed) {
      composed.strokeDs.forEach((d, si) => {
        strokes.push({ d, kind: 'glyph', points: composed.strokePoints[si] });
        fillParts.push(d);
      });
      extend(bbox, composed.bbox.minX, composed.bbox.minY, composed.bbox.maxX, composed.bbox.maxY);

      // 흘림체 스타일은 음절 사이를 이어주는 연결 획을 추가해 필기 흐름을 낸다
      if (brush.connect && prevRightEdge != null) {
        const y = size * 0.82;
        const midX = (prevRightEdge + penX) / 2;
        strokes.push({ d: `M ${prevRightEdge} ${y} Q ${midX} ${y + size * 0.1} ${penX} ${y}`, kind: 'decoration' });
      }

      prevRightEdge = composed.rightEdge;
      penX = composed.rightEdge + spec.letterSpacing;
    } else {
      // 완성형 한글 음절이 아닌 문자는 번들 폰트로 보완 렌더링
      const glyph = fallbackFont.charToGlyph(ch);
      const scale = size / fallbackFont.unitsPerEm;
      const path = glyph.getPath(penX, 0, size);
      if (path.commands.length > 0) {
        const d = formatPathCommands(path.commands as PathCommand[], 2);
        strokes.push({ d, kind: 'glyph' });
        fillParts.push(d);
        const gb = path.getBoundingBox();
        extend(bbox, gb.x1, gb.y1, gb.x2, gb.y2);
      }
      prevRightEdge = null;
      penX += (glyph.advanceWidth ?? 0) * scale + spec.letterSpacing;
    }
  });

  return { strokes, fillPath: fillParts.join(' '), bbox };
}

/**
 * '전문 서명가' 스타일: 자모를 다 정직하게 그리지 않는다.
 * 첫 글자만 알아볼 수 있게 그리고, 나머지는 하나의 굵은 흘림 궤적(물결 + 마무리 루프)으로
 * 과감하게 축약해 실제 서명처럼 보이게 한다.
 */
function buildAbstractHangulStrokes(
  name: string,
  brush: BrushStyle,
  seed: number,
  fallbackFont: Font,
): { strokes: Stroke[]; fillPath: string; bbox: BBox } {
  const chars = [...name];
  const rng = makeRng(seed);
  const strokes: Stroke[] = [];
  const fillParts: string[] = [];
  const bbox: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

  // 첫 글자는 알아볼 수 있게, 더 굵고 대담한 붓으로 그려 서명의 '앵커' 역할을 하게 한다
  const anchorSize = DESIGN_FONT_SIZE * 1.05;
  const boldBrush: BrushStyle = {
    ...brush,
    strokeWidthRatio: Math.max(brush.strokeWidthRatio, 0.09),
    jitterAmp: Math.max(brush.jitterAmp, 0.03),
  };

  const first = chars[0];
  let penX: number;
  const composedFirst = composeHangulSyllable(first, 0, anchorSize, rng, boldBrush);
  if (composedFirst) {
    composedFirst.strokeDs.forEach((d, si) => {
      strokes.push({ d, kind: 'glyph', points: composedFirst.strokePoints[si] });
      fillParts.push(d);
    });
    extend(bbox, composedFirst.bbox.minX, composedFirst.bbox.minY, composedFirst.bbox.maxX, composedFirst.bbox.maxY);
    penX = composedFirst.rightEdge;
  } else {
    const glyph = fallbackFont.charToGlyph(first);
    const scale = anchorSize / fallbackFont.unitsPerEm;
    const path = glyph.getPath(0, 0, anchorSize);
    if (path.commands.length > 0) {
      const d = formatPathCommands(path.commands as PathCommand[], 2);
      strokes.push({ d, kind: 'glyph' });
      fillParts.push(d);
      const gb = path.getBoundingBox();
      extend(bbox, gb.x1, gb.y1, gb.x2, gb.y2);
    }
    penX = (glyph.advanceWidth ?? 0) * scale;
  }

  // 나머지 글자 수만큼의 리듬(굴곡)만 암시하는 하나의 흘림 궤적으로 마무리
  const remaining = chars.length - 1;
  if (remaining > 0) {
    const flourish = composeAbstractFlourish(penX + DESIGN_FONT_SIZE * 0.08, DESIGN_FONT_SIZE, remaining, rng, boldBrush);
    strokes.push({ d: flourish.d, kind: 'glyph', points: flourish.points });
    fillParts.push(flourish.d);
    flourish.points.forEach(([x, y]) => extend(bbox, x, y, x, y));
  }

  return { strokes, fillPath: fillParts.join(' '), bbox };
}

/** 장식 획(밑줄/플로리시)을 생성하고 경계상자를 확장한다 */
function buildDecorationStrokes(decorations: Decoration[], bbox: BBox): Stroke[] {
  const strokes: Stroke[] = [];
  const w = bbox.maxX - bbox.minX;
  const f = DESIGN_FONT_SIZE;

  if (decorations.includes('underline')) {
    const y = bbox.maxY + f * 0.08;
    const x0 = bbox.minX - w * 0.04;
    const x1 = bbox.maxX + w * 0.1;
    const c1x = bbox.minX + w * 0.35;
    const c1y = y + f * 0.06;
    const c2x = bbox.minX + w * 0.7;
    const c2y = y + f * 0.06;
    const yEnd = y - f * 0.05; // 오른쪽 끝을 살짝 올려 자연스러운 마무리
    strokes.push({ d: `M ${x0} ${y} C ${c1x} ${c1y} ${c2x} ${c2y} ${x1} ${yEnd}`, kind: 'decoration' });
    extend(bbox, x0, y, x1, yEnd);
    extend(bbox, c1x, c1y, c2x, c2y);
  }

  if (decorations.includes('flourish')) {
    const y = bbox.maxY + f * 0.14;
    const startX = bbox.maxX + w * 0.05;
    const endX = bbox.minX - w * 0.02;
    const dip = f * 0.28;
    // 오른쪽에서 시작해 왼쪽으로 크게 휘감고 위로 올라가는 장식 획
    const d =
      `M ${startX} ${bbox.maxY - f * 0.1} ` +
      `C ${startX + w * 0.05} ${y + dip} ${bbox.minX + w * 0.55} ${y + dip} ${bbox.minX + w * 0.4} ${y} ` +
      `S ${endX} ${y - dip * 0.6} ${endX - w * 0.02} ${bbox.minY + f * 0.2}`;
    strokes.push({ d, kind: 'decoration' });
    extend(bbox, startX, y + dip, endX - w * 0.02, bbox.minY);
  }

  return strokes;
}

/** 하나의 스타일 스펙(폰트 기반 — 영문 전체 + 한글 폰트 슬롯) → 완성된 SignatureDesign */
function composeFontDesign(font: Font, name: string, spec: StyleSpec, id: string, variant: number): SignatureDesign {
  const seed = hashString(`${name}::${spec.fontKey}::${id}::${variant}`);
  const { strokes, fillPath, bbox } = buildGlyphStrokes(font, name, spec, seed);
  const decoStrokes = buildDecorationStrokes(spec.decorations, bbox); // bbox를 확장함

  const minX = bbox.minX - DESIGN_PADDING;
  const minY = bbox.minY - DESIGN_PADDING;
  const width = bbox.maxX - bbox.minX + DESIGN_PADDING * 2;
  const height = bbox.maxY - bbox.minY + DESIGN_PADDING * 2;

  const fontDef = getFontDef(spec.fontKey!);
  const strokeWidth = DESIGN_FONT_SIZE * 0.017 * fontDef.strokeScale;

  return {
    id,
    styleName: spec.styleName,
    description: spec.description,
    fontKey: spec.fontKey!,
    decorations: spec.decorations,
    strokes: [...strokes, ...decoStrokes],
    fillPath,
    viewBox: `${minX} ${minY} ${width} ${height}`,
    width,
    height,
    strokeWidth,
  };
}

/** 하나의 스타일 스펙(한글·절차적 붓터치) → 완성된 SignatureDesign */
function composeHangulDesign(
  fallbackFont: Font,
  name: string,
  spec: StyleSpec,
  brush: BrushStyle,
  id: string,
  variant: number,
): SignatureDesign {
  const seed = hashString(`${name}::${brush.key}::${id}::${variant}`);
  const { strokes, fillPath, bbox } = buildHangulStrokes(name, spec, brush, seed, fallbackFont);
  const decoStrokes = buildDecorationStrokes(spec.decorations, bbox); // bbox를 확장함

  const minX = bbox.minX - DESIGN_PADDING;
  const minY = bbox.minY - DESIGN_PADDING;
  const width = bbox.maxX - bbox.minX + DESIGN_PADDING * 2;
  const height = bbox.maxY - bbox.minY + DESIGN_PADDING * 2;

  const strokeWidth = DESIGN_FONT_SIZE * brush.strokeWidthRatio * 0.28;

  return {
    id,
    styleName: spec.styleName,
    description: spec.description,
    fontKey: brush.key,
    decorations: spec.decorations,
    strokes: [...strokes, ...decoStrokes],
    fillPath,
    viewBox: `${minX} ${minY} ${width} ${height}`,
    width,
    height,
    strokeWidth,
  };
}

/**
 * 이름을 받아 사인 시안들을 생성한다.
 * 영문은 번들 폰트를, 한글은 초성/중성/종성을 절차적으로 합성하는 방식(calligraphy.ts)을 쓴다.
 *
 * @param variant 같은 이름으로 다시 생성할 때 손글씨 느낌(곡률·흔들림)만 새로 뽑기 위한 시드.
 *                스타일(폰트/붓 배정)은 이름 기준으로 고정되고, variant만 바뀌면 필적만 달라진다.
 */
export async function generateDesigns(rawName: string, variant = 0): Promise<SignatureDesign[]> {
  const name = rawName.trim();
  if (!name) throw new Error('이름을 입력해 주세요.');

  const script = detectScript(name);
  const specs = selectStyles(name, script, variant);

  if (script === 'ko') {
    // 절차적 슬롯의 폴백(비완성형 문자용) + 폰트 슬롯이 쓰는 캘리그래피 폰트들을 로드
    const fallbackFont = await loadFont('nanumpen');
    const fontKeys = [...new Set(specs.map((s) => s.fontKey).filter((k): k is string => !!k))];
    const fonts = await Promise.all(fontKeys.map(loadFont));
    const fontByKey = new Map(fontKeys.map((k, i) => [k, fonts[i]]));

    return specs.map((spec, i) =>
      spec.sign
        ? buildSignDesign(name, `design-${i}`)
        : spec.fontKey
          ? composeFontDesign(fontByKey.get(spec.fontKey)!, name, spec, `design-${i}`, variant)
          : composeHangulDesign(fallbackFont, name, spec, spec.brush!, `design-${i}`, variant),
    );
  }

  // 사용되는 폰트만 중복 없이 로드(손글씨 서명 슬롯 제외)
  const uniqueKeys = [...new Set(specs.map((s) => s.fontKey).filter((k): k is string => !!k))];
  const fonts = await Promise.all(uniqueKeys.map(loadFont));
  const fontByKey = new Map(uniqueKeys.map((k, i) => [k, fonts[i]]));

  return specs.map((spec, i) =>
    spec.sign
      ? buildSignDesign(name, `design-${i}`)
      : composeFontDesign(fontByKey.get(spec.fontKey!)!, name, spec, `design-${i}`, variant),
  );
}
