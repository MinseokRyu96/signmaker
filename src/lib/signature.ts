import type { Font } from 'opentype.js';
import type { Decoration, Script, SignatureDesign, Stroke } from '@/types';
import { DESIGN_COUNT, DESIGN_FONT_SIZE, DESIGN_PADDING } from '@/constants';
import { fontsForScript, getFontDef, loadFont } from './fonts';

/** 이름에 한글(가–힣)이 하나라도 있으면 'ko', 아니면 'latin' */
export function detectScript(name: string): Script {
  return /[가-힣]/.test(name) ? 'ko' : 'latin';
}

interface StyleSpec {
  fontKey: string;
  styleName: string;
  description: string;
  decorations: Decoration[];
  /** 글자 간격(px, 내부 좌표계). 필기체 연결을 위해 기본 0 */
  letterSpacing: number;
  /** 첫 글자 확대 배율 (initialEmphasis용) */
  initialScale: number;
}

interface StyleArchetype {
  styleName: string;
  description: string;
  decorations: Decoration[];
  initialScale: number;
}

const ARCHETYPES: StyleArchetype[] = [
  { styleName: '클래식 필기체', description: '군더더기 없는 기본 서명체', decorations: [], initialScale: 1 },
  { styleName: '밑줄 강조', description: '이름 아래 흐르는 밑줄 획', decorations: ['underline'], initialScale: 1 },
  { styleName: '이니셜 강조', description: '첫 글자를 크게 부각한 스타일', decorations: ['initialEmphasis'], initialScale: 1.45 },
  { styleName: '플로리시 장식', description: '휘감기는 장식 획을 더한 스타일', decorations: ['flourish'], initialScale: 1 },
];

/**
 * 이름 특성(문자 체계·음절 수)을 보고 4가지 폰트·장식 조합을 선택한다.
 * PRD의 "LLM 스타일 선택 로직"을 결정적(deterministic) 휴리스틱으로 구현한 것.
 */
function selectStyles(name: string, script: Script): StyleSpec[] {
  const pool = fontsForScript(script);
  const seed = [...name.trim()].length; // 음절/글자 수
  // 긴 이름은 촘촘하게, 짧은 이름은 여유있게
  const baseSpacing = script === 'ko' ? DESIGN_FONT_SIZE * 0.02 : 0;
  const spacing = baseSpacing - Math.max(0, seed - 4) * (DESIGN_FONT_SIZE * 0.01);

  return Array.from({ length: DESIGN_COUNT }, (_, i) => {
    const arch = ARCHETYPES[i % ARCHETYPES.length];
    // 이름 시드로 폰트를 회전 배정 → 이름마다 조합이 달라진다
    const font = pool[(i + seed) % pool.length];
    return {
      fontKey: font.key,
      styleName: arch.styleName,
      description: `${arch.description} · ${font.label}`,
      decorations: arch.decorations,
      letterSpacing: spacing,
      initialScale: arch.initialScale,
    };
  });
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
): { strokes: Stroke[]; fillPath: string; bbox: BBox } {
  // stringToGlyphs는 일부 폰트의 미지원 GSUB(ccmp) 기능에서 예외를 던진다.
  // charToGlyph로 글자별 처리 → 예외 회피 + 글자 단위 획 분해에 더 적합.
  const chars = [...name];
  const strokes: Stroke[] = [];
  const fillParts: string[] = [];
  const bbox: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

  let penX = 0;
  chars.forEach((ch, i) => {
    const glyph = font.charToGlyph(ch);
    const size = i === 0 ? DESIGN_FONT_SIZE * spec.initialScale : DESIGN_FONT_SIZE;
    const scale = size / font.unitsPerEm;
    const path = glyph.getPath(penX, 0, size);

    if (path.commands.length > 0) {
      const d = path.toPathData(2);
      strokes.push({ d, kind: 'glyph' });
      fillParts.push(d);
      const gb = path.getBoundingBox();
      extend(bbox, gb.x1, gb.y1, gb.x2, gb.y2);
    }

    penX += (glyph.advanceWidth ?? 0) * scale + spec.letterSpacing;
  });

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

/** 하나의 스타일 스펙 → 완성된 SignatureDesign */
function composeDesign(font: Font, name: string, spec: StyleSpec, id: string): SignatureDesign {
  const { strokes, fillPath, bbox } = buildGlyphStrokes(font, name, spec);
  const decoStrokes = buildDecorationStrokes(spec.decorations, bbox); // bbox를 확장함

  const minX = bbox.minX - DESIGN_PADDING;
  const minY = bbox.minY - DESIGN_PADDING;
  const width = bbox.maxX - bbox.minX + DESIGN_PADDING * 2;
  const height = bbox.maxY - bbox.minY + DESIGN_PADDING * 2;

  const fontDef = getFontDef(spec.fontKey);
  const strokeWidth = DESIGN_FONT_SIZE * 0.017 * fontDef.strokeScale;

  return {
    id,
    styleName: spec.styleName,
    description: spec.description,
    fontKey: spec.fontKey,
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
 * 이름을 받아 4개의 사인 시안을 생성한다.
 * 필요한 폰트만 병렬 로드 후 각 스타일별로 획을 분해한다.
 */
export async function generateDesigns(rawName: string): Promise<SignatureDesign[]> {
  const name = rawName.trim();
  if (!name) throw new Error('이름을 입력해 주세요.');

  const script = detectScript(name);
  const specs = selectStyles(name, script);

  // 사용되는 폰트만 중복 없이 로드
  const uniqueKeys = [...new Set(specs.map((s) => s.fontKey))];
  const fonts = await Promise.all(uniqueKeys.map(loadFont));
  const fontByKey = new Map(uniqueKeys.map((k, i) => [k, fonts[i]]));

  return specs.map((spec, i) => {
    const font = fontByKey.get(spec.fontKey)!;
    return composeDesign(font, name, spec, `design-${i}`);
  });
}
