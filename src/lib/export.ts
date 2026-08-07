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

/** 유니코드 안전 텍스트 → base64 (한글 등이 섞여도 깨지지 않음) */
function textToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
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

/**
 * base64 데이터를 기기에 저장한다.
 * 토스 앱 WebView 안에서는 `<a download>`/`blob:` URL 트릭이 신뢰할 수 없으므로(리소스 로딩이
 * 막히거나 조용히 실패하는 경우가 있음), 먼저 앱인토스 네이티브 브릿지(saveBase64Data)로 저장을
 * 시도한다. 이 브릿지는 토스 앱/샌드박스 밖(일반 브라우저, 로컬 개발 서버)에서는 즉시 실패하므로
 * 그 경우엔 기존 blob 다운로드로 폴백해 로컬 개발 중에도 저장 동작을 확인할 수 있게 한다.
 * 두 경로 모두 실패하면 에러를 던져 호출자가 사용자에게 실패를 알릴 수 있게 한다.
 */
async function saveOrDownload(base64: string, filename: string, mimeType: string): Promise<void> {
  try {
    await saveBase64Data({ data: base64, fileName: filename, mimeType });
    return;
  } catch {
    // 네이티브 브릿지가 없는 환경(브라우저)일 수 있으니 blob 다운로드로 폴백
  }
  const blob = base64ToBlob(base64, mimeType);
  triggerDownload(blob, filename);
}

/** SVG 문자열을 PNG로 래스터화한다. blob: URL 대신 data: URI를 써서 WebView에서도 안정적으로 로드되게 한다. */
async function rasterizeSvgToPngBase64(svg: string, width: number, height: number): Promise<string> {
  const dataUri = `data:image/svg+xml;base64,${textToBase64(svg)}`;
  const img = await loadImage(dataUri);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d 컨텍스트를 가져올 수 없습니다.');
  ctx.drawImage(img, 0, 0, width, height);

  const pngDataUri = canvas.toDataURL('image/png');
  const comma = pngDataUri.indexOf(',');
  if (comma < 0) throw new Error('PNG 변환에 실패했습니다.');
  return pngDataUri.slice(comma + 1);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지 로드에 실패했습니다.'));
    img.src = src;
  });
}

/** SVG(벡터) 저장 */
export async function exportSvg(design: SignatureDesign, name: string, options?: RenderOptions): Promise<void> {
  const svg = buildSvgString(design, options);
  await saveOrDownload(
    textToBase64(svg),
    `sign_${sanitize(name)}_${sanitize(design.styleName)}.svg`,
    'image/svg+xml',
  );
}

/** PNG(래스터) 저장. 투명 배경 기본, targetWidth 픽셀로 렌더 */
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

  const base64 = await rasterizeSvgToPngBase64(svg, canvasW, canvasH);
  await saveOrDownload(base64, `sign_${sanitize(name)}_${sanitize(design.styleName)}.png`, 'image/png');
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
  await saveOrDownload(textToBase64(svg), `my_sign_${sanitize(name)}.svg`, 'image/svg+xml');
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

  const base64 = await rasterizeSvgToPngBase64(svg, canvasW, canvasH);
  await saveOrDownload(base64, `my_sign_${sanitize(name)}.png`, 'image/png');
}
