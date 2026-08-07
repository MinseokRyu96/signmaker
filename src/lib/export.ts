import { saveBase64Data } from '@apps-in-toss/web-framework';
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

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${design.viewBox}" width="${w}" height="${h}">${bg}${glyphs}</svg>`;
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

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // "data:<mime>;base64,AAAA..." → 순수 base64만 추출
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('파일을 읽는 데 실패했습니다.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * 파일을 기기에 저장한다.
 * 토스 앱 WebView 안에서는 `<a download>` blob 트릭이 동작하지 않으므로, 먼저 앱인토스
 * 네이티브 브릿지(saveBase64Data)로 저장을 시도한다. 이 브릿지는 토스 앱/샌드박스 밖
 * (일반 브라우저, 로컬 개발 서버)에서는 즉시 실패하므로 그 경우엔 기존 blob 다운로드로
 * 폴백해 로컬 개발 중에도 저장 동작을 확인할 수 있게 한다.
 */
async function saveFile(blob: Blob, filename: string, mimeType: string): Promise<void> {
  try {
    const data = await blobToBase64(blob);
    await saveBase64Data({ data, fileName: filename, mimeType });
  } catch {
    triggerDownload(blob, filename);
  }
}

/** SVG(벡터) 저장 */
export async function exportSvg(design: SignatureDesign, name: string, options?: RenderOptions): Promise<void> {
  const svg = buildSvgString(design, options);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  await saveFile(blob, `sign_${sanitize(name)}_${sanitize(design.styleName)}.svg`, 'image/svg+xml');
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
    await saveFile(blob, `sign_${sanitize(name)}_${sanitize(design.styleName)}.png`, 'image/png');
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
export async function exportUserTraceSvg(
  strokeDs: string[],
  viewBox: string,
  width: number,
  height: number,
  name: string,
  options?: RenderOptions,
): Promise<void> {
  const svg = buildUserTraceSvgString(strokeDs, viewBox, width, height, options);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  await saveFile(blob, `my_sign_${sanitize(name)}.svg`, 'image/svg+xml');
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
    await saveFile(blob, `my_sign_${sanitize(name)}.png`, 'image/png');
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
