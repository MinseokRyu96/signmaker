import type { SignatureDesign } from '@/types';
import { COLORS } from '@/constants';

interface RenderOptions {
  /** 잉크 색 */
  color?: string;
  /** 배경색. null이면 투명(PNG 알파 유지) */
  background?: string | null;
}

/** 워터마크 없는 클린 SVG 문자열 생성 (PRD §5.4) */
export function buildSvgString(design: SignatureDesign, options: RenderOptions = {}): string {
  const { color = COLORS.ink, background = null } = options;
  const [, , w, h] = design.viewBox.split(' ');

  const bg = background
    ? `<rect x="${design.viewBox.split(' ')[0]}" y="${design.viewBox.split(' ')[1]}" width="${w}" height="${h}" fill="${background}"/>`
    : '';

  const glyphs = `<path d="${design.fillPath}" fill="${color}" fill-rule="nonzero"/>`;

  const decorations = design.strokes
    .filter((s) => s.kind === 'decoration')
    .map(
      (s) =>
        `<path d="${s.d}" fill="none" stroke="${color}" stroke-width="${design.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join('');

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${design.viewBox}" width="${w}" height="${h}">` +
    `${bg}${glyphs}${decorations}</svg>`
  );
}

function sanitize(name: string): string {
  return name.trim().replace(/\s+/g, '_').replace(/[^\w가-힣-]/g, '') || 'signature';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 다음 tick에 해제
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** SVG(벡터) 다운로드 */
export function exportSvg(design: SignatureDesign, name: string, options?: RenderOptions): void {
  const svg = buildSvgString(design, options);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `sign_${sanitize(name)}_${design.styleName}.svg`);
}

/** PNG(래스터) 다운로드. 투명 배경 기본, targetWidth 픽셀로 렌더 */
export async function exportPng(
  design: SignatureDesign,
  name: string,
  options: RenderOptions & { targetWidth?: number } = {},
): Promise<void> {
  const { targetWidth = 1200, ...renderOptions } = options;
  const svg = buildSvgString(design, renderOptions);
  const scale = targetWidth / design.width;
  const canvasW = Math.round(design.width * scale);
  const canvasH = Math.round(design.height * scale);

  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d 컨텍스트를 가져올 수 없습니다.');
    ctx.drawImage(img, 0, 0, canvasW, canvasH);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG 변환에 실패했습니다.');
    triggerDownload(blob, `sign_${sanitize(name)}_${design.styleName}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 사용자가 직접 따라 그린 잉크 획들로 SVG 문자열을 만든다 (워터마크 없음) */
export function buildUserTraceSvgString(
  strokeDs: string[],
  viewBox: string,
  width: number,
  height: number,
  options: RenderOptions = {},
): string {
  const { color = COLORS.ink, background = null } = options;
  const [minX, minY] = viewBox.split(' ');

  const bg = background ? `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${background}"/>` : '';
  const ink = strokeDs.map((d) => `<path d="${d}" fill="${color}"/>`).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}">${bg}${ink}</svg>`;
}

/** 사용자가 따라 그린 결과를 SVG로 저장 */
export function exportUserTraceSvg(
  strokeDs: string[],
  viewBox: string,
  width: number,
  height: number,
  name: string,
  options?: RenderOptions,
): void {
  const svg = buildUserTraceSvgString(strokeDs, viewBox, width, height, options);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `my_sign_${sanitize(name)}.svg`);
}

/** 사용자가 따라 그린 결과를 PNG로 저장 */
export async function exportUserTracePng(
  strokeDs: string[],
  viewBox: string,
  width: number,
  height: number,
  name: string,
  options: RenderOptions & { targetWidth?: number } = {},
): Promise<void> {
  const { targetWidth = 1200, ...renderOptions } = options;
  const svg = buildUserTraceSvgString(strokeDs, viewBox, width, height, renderOptions);
  const scale = targetWidth / width;
  const canvasW = Math.round(width * scale);
  const canvasH = Math.round(height * scale);

  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d 컨텍스트를 가져올 수 없습니다.');
    ctx.drawImage(img, 0, 0, canvasW, canvasH);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG 변환에 실패했습니다.');
    triggerDownload(blob, `my_sign_${sanitize(name)}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지 로드 실패'));
    img.src = src;
  });
}
