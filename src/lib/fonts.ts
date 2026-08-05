import { parse, type Font } from 'opentype.js';
import type { FontDef, Script } from '@/types';

/**
 * 번들된 OFL 스크립트체 폰트 목록. (public/fonts, 라이선스는 public/fonts/LICENSE.md)
 * BASE_URL을 붙여 앱인토스/서브경로 배포에서도 경로가 깨지지 않게 한다.
 */
export const FONTS: FontDef[] = [
  // 영문(로마자)
  { key: 'greatvibes', label: 'Great Vibes', file: 'fonts/GreatVibes-Regular.ttf', script: 'latin', strokeScale: 1.0 },
  { key: 'sacramento', label: 'Sacramento', file: 'fonts/Sacramento-Regular.ttf', script: 'latin', strokeScale: 1.15 },
  { key: 'parisienne', label: 'Parisienne', file: 'fonts/Parisienne-Regular.ttf', script: 'latin', strokeScale: 1.05 },
  { key: 'alexbrush', label: 'Alex Brush', file: 'fonts/AlexBrush-Regular.ttf', script: 'latin', strokeScale: 1.1 },
  { key: 'dancingscript', label: 'Dancing Script', file: 'fonts/DancingScript-Regular.ttf', script: 'latin', strokeScale: 1.0 },
  { key: 'allura', label: 'Allura', file: 'fonts/Allura-Regular.ttf', script: 'latin', strokeScale: 1.05 },
  { key: 'tangerine', label: 'Tangerine', file: 'fonts/Tangerine-Regular.ttf', script: 'latin', strokeScale: 1.4 },
  { key: 'pinyonscript', label: 'Pinyon Script', file: 'fonts/PinyonScript-Regular.ttf', script: 'latin', strokeScale: 1.1 },
  // 한글
  { key: 'nanumpen', label: '나눔손글씨 펜', file: 'fonts/NanumPenScript-Regular.ttf', script: 'ko', strokeScale: 1.2 },
  { key: 'nanumbrush', label: '나눔손글씨 붓', file: 'fonts/NanumBrushScript-Regular.ttf', script: 'ko', strokeScale: 1.35 },
  { key: 'gaegu', label: '개구쟁이', file: 'fonts/Gaegu-Regular.ttf', script: 'ko', strokeScale: 1.25 },
  { key: 'poorstory', label: '포춘 손글씨', file: 'fonts/PoorStory-Regular.ttf', script: 'ko', strokeScale: 1.1 },
  { key: 'himelody', label: '하이멜로디', file: 'fonts/HiMelody-Regular.ttf', script: 'ko', strokeScale: 1.15 },
  { key: 'dongle', label: '동글', file: 'fonts/Dongle-Regular.ttf', script: 'ko', strokeScale: 1.2 },
  { key: 'singleday', label: '싱글데이', file: 'fonts/SingleDay-Regular.ttf', script: 'ko', strokeScale: 1.15 },
  { key: 'kiranghaerang', label: '기랑해랑', file: 'fonts/KirangHaerang-Regular.ttf', script: 'ko', strokeScale: 1.2 },
];

const FONT_BY_KEY = new Map(FONTS.map((f) => [f.key, f]));

export function getFontDef(key: string): FontDef {
  const def = FONT_BY_KEY.get(key);
  if (!def) throw new Error(`알 수 없는 폰트 키: ${key}`);
  return def;
}

/** 문자 체계별 폰트 풀 */
export function fontsForScript(script: Script): FontDef[] {
  return FONTS.filter((f) => f.script === script);
}

const cache = new Map<string, Promise<Font>>();

function resolveUrl(file: string): string {
  const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
  return `${base}/${file}`;
}

/** 폰트를 파싱해 opentype Font로 로드(캐시). WOFF2가 아닌 TTF만 사용. */
export function loadFont(key: string): Promise<Font> {
  const cached = cache.get(key);
  if (cached) return cached;

  const def = getFontDef(key);
  const promise = (async () => {
    const res = await fetch(resolveUrl(def.file));
    if (!res.ok) throw new Error(`폰트 로드 실패(${def.label}): ${res.status}`);
    const buffer = await res.arrayBuffer();
    return parse(buffer);
  })();

  cache.set(key, promise);
  return promise;
}

/** 여러 폰트를 병렬 로드 */
export function loadFonts(keys: string[]): Promise<Font[]> {
  return Promise.all(keys.map(loadFont));
}
