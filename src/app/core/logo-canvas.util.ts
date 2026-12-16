export type WhiteBgRemovalMode = 'NONE' | 'BACKGROUND' | 'ALL_WHITE';
export type ProductRotation = 0 | 90 | 180 | 270;
export type CustomizationElementType = 'IMAGE' | 'TEXT';
export type TextLeadingIcon = 'NONE' | 'PHONE' | 'MOBILE' | 'WHATSAPP';

export const TEXT_LEADING_ICON_SIZE_RATIO = 0.92;
export const TEXT_LEADING_ICON_GAP_RATIO = 0.28;
export const TEXT_LEADING_ICON_ADVANCE_RATIO = TEXT_LEADING_ICON_SIZE_RATIO + TEXT_LEADING_ICON_GAP_RATIO;

export function normalizeTextLeadingIcon(value?: string | null): TextLeadingIcon {
  if (value === 'PHONE' || value === 'MOBILE' || value === 'WHATSAPP') {
    return value;
  }
  return 'NONE';
}

export const MAX_CUSTOMIZATION_IMAGES = 5;
export const MAX_CUSTOMIZATION_TEXTS = 20;

export interface ImageCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CustomizationElement {
  id: string;
  type: CustomizationElementType;
  imageUrl?: string | null;
  fileName?: string | null;
  posX: number;
  posY: number;
  scale?: number | null;
  rotation: number;
  removeWhiteBg?: boolean | null;
  whiteBgMode?: WhiteBgRemovalMode | null;
  text?: string | null;
  fontSize?: number | null;
  color?: string | null;
  fontFamily?: string | null;
  cropX?: number | null;
  cropY?: number | null;
  cropW?: number | null;
  cropH?: number | null;
  leadingIcon?: TextLeadingIcon | null;
}

export function normalizeImageCropRect(el: {
  cropX?: number | null;
  cropY?: number | null;
  cropW?: number | null;
  cropH?: number | null;
  leadingIcon?: TextLeadingIcon | null;
} | null | undefined): ImageCropRect | null {
  if (!el) return null;
  const { cropX, cropY, cropW, cropH } = el;
  if (
    cropX == null || cropY == null || cropW == null || cropH == null ||
    !Number.isFinite(cropX) || !Number.isFinite(cropY) || !Number.isFinite(cropW) || !Number.isFinite(cropH)
  ) {
    return null;
  }
  const x = Math.max(0, Math.min(0.95, cropX));
  const y = Math.max(0, Math.min(0.95, cropY));
  const w = Math.max(0.05, Math.min(1 - x, cropW));
  const h = Math.max(0.05, Math.min(1 - y, cropH));
  if (x <= 0.002 && y <= 0.002 && w >= 0.996 && h >= 0.996) {
    return null;
  }
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
}

export function resolveImageCropPixels(
  imgWidth: number,
  imgHeight: number,
  crop: ImageCropRect | null,
): { sx: number; sy: number; sw: number; sh: number } {
  if (!crop) {
    return { sx: 0, sy: 0, sw: imgWidth, sh: imgHeight };
  }
  const sx = Math.max(0, Math.min(imgWidth - 1, Math.round(crop.x * imgWidth)));
  const sy = Math.max(0, Math.min(imgHeight - 1, Math.round(crop.y * imgHeight)));
  const sw = Math.max(1, Math.min(imgWidth - sx, Math.round(crop.w * imgWidth)));
  const sh = Math.max(1, Math.min(imgHeight - sy, Math.round(crop.h * imgHeight)));
  return { sx, sy, sw, sh };
}

export interface RenderableImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface ProportionalRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const FOLHINHA_SHARED_LAYOUT_REFERENCES = new Set([
  'CAL0019AZ',
  'CAL0019PR',
  'CAL0019VD',
  '19A',
  '19P',
  '19V',
  'CAL0020AZ',
  'CAL0020PR',
  'CAL0020VD',
  '20A',
  '20P',
  '20V',
]);
const FOLHINHA_SHARED_URL_PATTERN = /(?:^|[^A-Z0-9])CAL00(?:19|20)(?:AZ|PR|VD)(?:$|[^A-Z0-9])/i;

/**
 * Shared validated code/description rectangle on 600x600 CAL0019/CAL0020 folhinha photos:
 * x=225, y=45, width=150, height=63 (proportional to original image dimensions).
 */
export const FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT: ProportionalRect = {
  x: 225 / 600,
  y: 45 / 600,
  width: 150 / 600,
  height: 63 / 600,
};

/** Alias kept for backwards compatibility with existing imports. */
export const CAL0019_WHITE_MASK_RECT: ProportionalRect = FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT;

const FOLHINHA_PARENT_REFERENCES = new Set(['19', '20', 'CAL0019', 'CAL0020']);

export function isSharedFolhinhaCustomizationProduct(
  productReference?: string | null,
  variantReference?: string | null,
  imageUrl?: string | null,
): boolean {
  const prod = (productReference ?? '').trim().toUpperCase();
  if (prod && FOLHINHA_PARENT_REFERENCES.has(prod)) {
    return true;
  }
  return getBasePhotoWhiteMaskRegions(variantReference, imageUrl).length > 0;
}

export function getBasePhotoWhiteMaskRegions(
  reference?: string | null,
  imageUrl?: string | null,
): ProportionalRect[] {
  const normalizedRef = (reference ?? '').trim().toUpperCase();
  if (normalizedRef && FOLHINHA_SHARED_LAYOUT_REFERENCES.has(normalizedRef)) {
    return [FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT];
  }
  const rawUrl = (imageUrl ?? '').trim();
  if (rawUrl && FOLHINHA_SHARED_URL_PATTERN.test(rawUrl)) {
    return [FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT];
  }
  return [];
}

export function resolveBasePhotoDimensions(
  source: HTMLImageElement | HTMLCanvasElement,
): { width: number; height: number } {
  const anySrc = source as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return {
    width: anySrc.naturalWidth || anySrc.width || 800,
    height: anySrc.naturalHeight || anySrc.height || 800,
  };
}

/**
 * Applies proportional white cleanup masks on an in-memory canvas BEFORE product rotation,
 * preserving the original catalog photo and avoiding storage of cleaned copies.
 */
export function prepareCleanedBasePhoto(
  baseImage: HTMLImageElement | HTMLCanvasElement,
  reference?: string | null,
  imageUrl?: string | null,
): HTMLImageElement | HTMLCanvasElement {
  const masks = getBasePhotoWhiteMaskRegions(reference, imageUrl);
  if (masks.length === 0) {
    return baseImage;
  }
  const { width, height } = resolveBasePhotoDimensions(baseImage);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return baseImage;
  }
  ctx.drawImage(baseImage, 0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#FFFFFF';
  for (const rect of masks) {
    ctx.fillRect(
      rect.x * canvas.width,
      rect.y * canvas.height,
      rect.width * canvas.width,
      rect.height * canvas.height,
    );
  }
  return canvas;
}

export function normalizeProductRotation(value?: number | null): ProductRotation {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  const mod = ((Math.round(value) % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) {
    return mod;
  }
  return 0;
}

export interface ProductOrientationState {
  rotation: ProductRotation;
  flipH: boolean;
  flipV: boolean;
}

export interface CanvasZoomViewport {
  zoom: number;
  panX: number;
  panY: number;
}

export const MIN_PREVIEW_ZOOM = 1;
export const MAX_PREVIEW_ZOOM = 4;

export function clampCanvasPan(
  panX: number,
  panY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number,
): { panX: number; panY: number } {
  if (zoom <= 1 || canvasWidth <= 0 || canvasHeight <= 0) {
    return { panX: 0, panY: 0 };
  }
  const minPanX = canvasWidth * (1 - zoom);
  const minPanY = canvasHeight * (1 - zoom);
  return {
    panX: Math.max(minPanX, Math.min(0, panX)),
    panY: Math.max(minPanY, Math.min(0, panY)),
  };
}

export function computeCursorAnchoredZoom(
  current: CanvasZoomViewport,
  cursorX: number,
  cursorY: number,
  canvasWidth: number,
  canvasHeight: number,
  wheelDeltaY: number,
): CanvasZoomViewport {
  if (canvasWidth <= 0 || canvasHeight <= 0 || wheelDeltaY === 0) {
    return current;
  }
  const factor = wheelDeltaY < 0 ? 1.18 : 1 / 1.18;
  let nextZoom = Math.max(MIN_PREVIEW_ZOOM, Math.min(MAX_PREVIEW_ZOOM, current.zoom * factor));
  if (nextZoom < 1.03 && wheelDeltaY > 0) {
    nextZoom = 1;
  }
  nextZoom = Number(nextZoom.toFixed(4));
  if (nextZoom <= 1) {
    return { zoom: 1, panX: 0, panY: 0 };
  }
  const logicalX = (cursorX - current.panX) / current.zoom;
  const logicalY = (cursorY - current.panY) / current.zoom;
  const rawPanX = cursorX - logicalX * nextZoom;
  const rawPanY = cursorY - logicalY * nextZoom;
  const clamped = clampCanvasPan(rawPanX, rawPanY, canvasWidth, canvasHeight, nextZoom);
  return {
    zoom: nextZoom,
    panX: clamped.panX,
    panY: clamped.panY,
  };
}

/**
 * Applies a +/-90 degree clockwise rotation to the current preview orientation
 * while preserving existing screen-space flips (R(+-90) * S(sx, sy) = S(sy, sx) * R(+-90)).
 */
export function rotateProductOrientationStep(
  current: ProductOrientationState,
  direction: 1 | -1,
): ProductOrientationState {
  return {
    rotation: normalizeProductRotation(current.rotation + (direction === 1 ? 90 : -90)),
    flipH: current.flipV,
    flipV: current.flipH,
  };
}

export function rotatedDimensions(
  naturalWidth: number,
  naturalHeight: number,
  productRotation: ProductRotation,
): { width: number; height: number } {
  const w = Math.max(1, naturalWidth || 800);
  const h = Math.max(1, naturalHeight || 800);
  return productRotation === 90 || productRotation === 270
    ? { width: h, height: w }
    : { width: w, height: h };
}

function normalizeAngle180(deg: number): number {
  let next = deg;
  while (next > 180) next -= 360;
  while (next < -180) next += 360;
  return next;
}

export function rotateOverlayByStep90(
  direction: 1 | -1,
  oldBaseWidth: number,
  oldBaseHeight: number,
  transform: LogoTransform,
  texts: LogoTextItem[],
): { transform: LogoTransform; texts: LogoTextItem[] } {
  const aspectRatio = Math.max(0.1, oldBaseWidth / Math.max(1, oldBaseHeight));
  const mapPoint = (x: number, y: number) =>
    direction === 1 ? { x: 1 - y, y: x } : { x: y, y: 1 - x };
  const angleDelta = direction === 1 ? 90 : -90;

  const nextLogoPos = mapPoint(transform.posX, transform.posY);
  const nextTransform: LogoTransform = {
    posX: nextLogoPos.x,
    posY: nextLogoPos.y,
    scale: Math.max(0.05, Math.min(2.0, transform.scale * aspectRatio)),
    rotation: normalizeAngle180(transform.rotation + angleDelta),
  };

  const nextTexts = texts.map(t => {
    const p = mapPoint(t.posX, t.posY);
    return {
      ...t,
      posX: p.x,
      posY: p.y,
      fontSize: Math.max(0.02, Math.min(0.25, t.fontSize * aspectRatio)),
      rotation: normalizeAngle180((t.rotation || 0) + angleDelta),
    };
  });

  return { transform: nextTransform, texts: nextTexts };
}

export interface LogoTransform {
  posX: number;
  posY: number;
  scale: number;
  rotation: number;
}

export interface LogoTextItem {
  id: string;
  text: string;
  posX: number;
  posY: number;
  fontSize: number;
  color: string;
  rotation: number;
  fontFamily?: string | null;
  leadingIcon?: TextLeadingIcon | null;
}

export const TEXT_COLOR_SWATCHES = ['#111827', '#FFFFFF', '#1E3A8A', '#B91C1C', '#047857', '#D97706'];

export const DEFAULT_TEXT_FONT = 'Arial, Helvetica, sans-serif';

export const TEXT_FONT_OPTIONS: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'Padrão (Arial)', value: DEFAULT_TEXT_FONT },
  { label: 'Clássica (Georgia)', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Moderna (Verdana)', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Geométrica (Futura)', value: 'Futura, "Century Gothic", "Trebuchet MS", Arial, sans-serif' },
  { label: 'Fina (Trebuchet)', value: '"Trebuchet MS", Helvetica, sans-serif' },
];

export const TEXT_LEADING_ICON_OPTIONS: ReadonlyArray<{ value: TextLeadingIcon; label: string }> = [
  { value: 'NONE', label: 'Sem ícone' },
  { value: 'PHONE', label: 'Telefone' },
  { value: 'MOBILE', label: 'Celular' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
];

export async function ensureCanvasFontLoaded(fontFamily?: string | null, fontPx = 24): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) {
    return;
  }
  const family = (fontFamily || DEFAULT_TEXT_FONT).trim();
  if (!family) {
    return;
  }
  try {
    await document.fonts.load(`700 ${Math.max(12, Math.round(fontPx))}px ${family}`);
  } catch {
    // Ignore font loading errors and proceed with fallback
  }
}

export function drawTextLeadingIcon(
  ctx: CanvasRenderingContext2D,
  icon: TextLeadingIcon,
  leftX: number,
  centerY: number,
  size: number,
  color: string,
): void {
  if (icon === 'NONE' || size <= 0) {
    return;
  }
  const scale = size / 24;
  ctx.save();
  ctx.translate(leftX, centerY - size / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (icon === 'PHONE') {
    const pathData =
      'M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.24.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z';
    if (typeof Path2D !== 'undefined') {
      ctx.fill(new Path2D(pathData));
    } else {
      ctx.fillRect(5, 4, 14, 16);
    }
  } else if (icon === 'MOBILE') {
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect?.(6.5, 2.5, 11, 19, 2.4);
    if (!ctx.roundRect) {
      ctx.rect(6.5, 2.5, 11, 19);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10.5, 5.5);
    ctx.lineTo(13.5, 5.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 18.2, 1.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'WHATSAPP') {
    const bubblePath =
      'M12 2a9.93 9.93 0 0 0-8.48 15.16L2 22l4.98-1.48A9.96 9.96 0 1 0 12 2zm0 18.1a8.12 8.12 0 0 1-4.14-1.14l-.3-.18-2.95.88.89-2.88-.19-.3A8.13 8.13 0 1 1 12 20.1zm4.47-6.08c-.24-.12-1.45-.72-1.67-.8-.22-.08-.39-.12-.55.12-.16.24-.63.8-.78.96-.14.16-.29.18-.53.06a6.65 6.65 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.42-.06-.12-.55-1.33-.75-1.82-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.42.06-.64.3-.22.24-.85.83-.85 2.02s.87 2.34.99 2.5c.12.16 1.71 2.61 4.14 3.66.58.25 1.03.4 1.38.51.58.18 1.11.16 1.53.1.47-.07 1.45-.59 1.65-1.16.2-.57.2-1.06.14-1.16-.06-.1-.22-.16-.46-.28z';
    if (typeof Path2D !== 'undefined') {
      ctx.fill(new Path2D(bubblePath));
    } else {
      ctx.beginPath();
      ctx.arc(12, 12, 9.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function resolveWhiteBgMode(
  mode?: string | null,
  legacyRemoveWhiteBg?: boolean | null,
): WhiteBgRemovalMode {
  if (mode === 'ALL_WHITE' || mode === 'BACKGROUND' || mode === 'NONE') {
    return mode;
  }
  return legacyRemoveWhiteBg ? 'BACKGROUND' : 'NONE';
}

export interface WhiteBackgroundRemovalOptions {
  threshold?: number;
  maxChroma?: number;
  feather?: boolean;
}

export const DEFAULT_LOGO_TRANSFORM: LogoTransform = {
  posX: 0.5,
  posY: 0.5,
  scale: 0.35,
  rotation: 0,
};

const ACCEPTED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const ACCEPTED_EXTENSIONS = /\.(png|jpe?g)$/i;

export function isAcceptedLogoFile(file: File | null | undefined): boolean {
  if (!file) {
    return false;
  }
  const type = (file.type || '').toLowerCase();
  if (ACCEPTED_MIME_TYPES.has(type)) {
    return true;
  }
  return ACCEPTED_EXTENSIONS.test(file.name || '');
}

/**
 * Removes white and near-white pixels connected to the four outer edges of the image
 * using 4-connected BFS flood-fill. Isolated white regions inside the artwork are preserved.
 */
export function removeWhiteBackgroundFromImageData(
  source: ImageData,
  options: WhiteBackgroundRemovalOptions = {},
): ImageData {
  const threshold = options.threshold ?? 235;
  const maxChroma = options.maxChroma ?? 26;
  const feather = options.feather ?? true;

  const { width, height } = source;
  const output = new ImageData(new Uint8ClampedArray(source.data), width, height);
  const data = output.data;
  const totalPixels = width * height;
  if (totalPixels === 0) {
    return output;
  }

  const visited = new Uint8Array(totalPixels);
  const removed = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const isBorderWhiteOrTransparent = (pixelIndex: number): boolean => {
    const offset = pixelIndex * 4;
    const a = data[offset + 3];
    if (a <= 10) {
      return true;
    }
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
    return min >= threshold && (max - min) <= maxChroma;
  };

  const enqueue = (x: number, y: number): void => {
    const idx = y * width + x;
    if (visited[idx] || !isBorderWhiteOrTransparent(idx)) {
      return;
    }
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    removed[idx] = 1;
    data[idx * 4 + 3] = 0;

    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  if (feather) {
    const featherMin = Math.max(195, threshold - 35);
    const featherChroma = maxChroma + 10;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (removed[idx]) {
          continue;
        }
        const touchesRemoved =
          (x > 0 && removed[idx - 1] === 1) ||
          (x + 1 < width && removed[idx + 1] === 1) ||
          (y > 0 && removed[idx - width] === 1) ||
          (y + 1 < height && removed[idx + width] === 1);
        if (!touchesRemoved) {
          continue;
        }
        const offset = idx * 4;
        const a = data[offset + 3];
        if (a === 0) {
          continue;
        }
        const r = data[offset];
        const g = data[offset + 1];
        const b = data[offset + 2];
        const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
        const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
        if (min >= featherMin && (max - min) <= featherChroma) {
          const factor = (threshold - min) / Math.max(1, threshold - featherMin);
          data[offset + 3] = Math.round(a * Math.max(0, Math.min(1, factor)));
        }
      }
    }
  }

  return output;
}

export function createWhiteBackgroundRemovedCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  options?: WhiteBackgroundRemovalOptions,
): HTMLCanvasElement {
  const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const processed = removeWhiteBackgroundFromImageData(imageData, options);
  ctx.putImageData(processed, 0, 0);
  return canvas;
}

/**
 * Removes ALL white and near-white pixels across the entire logo (including enclosed
 * white regions inside letters and symbols), applying smooth edge anti-aliasing and
 * white halo decontamination while preserving the logo's original colors.
 */
export function removeAllWhiteFromImageData(
  source: ImageData,
  options: WhiteBackgroundRemovalOptions = {},
): ImageData {
  const threshold = options.threshold ?? 235;
  const maxChroma = options.maxChroma ?? 26;
  const feather = options.feather ?? true;
  const featherMin = Math.max(175, threshold - 50);
  const featherChroma = maxChroma + 18;

  const { width, height } = source;
  const output = new ImageData(new Uint8ClampedArray(source.data), width, height);
  const data = output.data;
  const totalPixels = width * height;

  for (let i = 0; i < totalPixels; i++) {
    const offset = i * 4;
    const a = data[offset + 3];
    if (a <= 10) {
      data[offset + 3] = 0;
      continue;
    }

    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const chroma = max - min;

    if (min >= threshold && chroma <= maxChroma) {
      data[offset + 3] = 0;
      continue;
    }

    if (feather && min >= featherMin && chroma <= featherChroma) {
      const lumFactor = Math.max(0, Math.min(1, (threshold - min) / Math.max(1, threshold - featherMin)));
      const chromaFactor = chroma <= maxChroma
        ? 0
        : Math.max(0, Math.min(1, (chroma - maxChroma) / Math.max(1, featherChroma - maxChroma)));
      const keepAlpha = Math.max(lumFactor, chromaFactor);
      const nextAlpha = Math.round(a * keepAlpha);
      data[offset + 3] = nextAlpha;

      if (nextAlpha > 0 && keepAlpha < 0.98) {
        const inv = 1 - keepAlpha;
        data[offset] = Math.max(0, Math.min(255, Math.round((r - 255 * inv) / keepAlpha)));
        data[offset + 1] = Math.max(0, Math.min(255, Math.round((g - 255 * inv) / keepAlpha)));
        data[offset + 2] = Math.max(0, Math.min(255, Math.round((b - 255 * inv) / keepAlpha)));
      }
    }
  }

  return output;
}

export function createAllWhiteRemovedCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  options?: WhiteBackgroundRemovalOptions,
): HTMLCanvasElement {
  const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const processed = removeAllWhiteFromImageData(imageData, options);
  ctx.putImageData(processed, 0, 0);
  return canvas;
}

export function createProcessedLogoCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  mode: WhiteBgRemovalMode,
  options?: WhiteBackgroundRemovalOptions,
): HTMLCanvasElement | null {
  if (mode === 'BACKGROUND') {
    return createWhiteBackgroundRemovedCanvas(source, options);
  }
  if (mode === 'ALL_WHITE') {
    return createAllWhiteRemovedCanvas(source, options);
  }
  return null;
}

export function measureLogoTextBox(
  ctx: CanvasRenderingContext2D,
  item: LogoTextItem,
  baseWidth: number,
  baseHeight: number,
): { cx: number; cy: number; width: number; height: number; fontPx: number } {
  const fontPx = Math.max(8, Math.round(baseWidth * item.fontSize));
  const lines = (item.text || ' ').split('\n');
  const icon = normalizeTextLeadingIcon(item.leadingIcon);
  const iconAdvancePx = icon !== 'NONE' ? fontPx * TEXT_LEADING_ICON_ADVANCE_RATIO : 0;
  ctx.save();
  ctx.font = `700 ${fontPx}px ${item.fontFamily || DEFAULT_TEXT_FONT}`;
  let maxLineWidth = 0;
  for (let i = 0; i < lines.length; i++) {
    const w = ctx.measureText(lines[i] || ' ').width + (i === 0 ? iconAdvancePx : 0);
    if (w > maxLineWidth) {
      maxLineWidth = w;
    }
  }
  ctx.restore();
  const lineHeight = fontPx * 1.18;
  const width = Math.max(24, maxLineWidth + 12);
  const height = Math.max(16, lines.length > 1 ? lineHeight * lines.length + 4 : fontPx * 1.25);
  return {
    cx: baseWidth * item.posX,
    cy: baseHeight * item.posY,
    width,
    height,
    fontPx,
  };
}

export function renderLogoComposition(
  ctx: CanvasRenderingContext2D,
  baseImage: CanvasImageSource,
  baseWidth: number,
  baseHeight: number,
  logoSource: CanvasImageSource | null,
  logoWidth: number,
  logoHeight: number,
  transform: LogoTransform,
  texts: LogoTextItem[] = [],
  productRotation: ProductRotation = 0,
  productFlipH = false,
  productFlipV = false,
): void {
  ctx.clearRect(0, 0, baseWidth, baseHeight);
  if (productRotation === 0 && !productFlipH && !productFlipV) {
    ctx.drawImage(baseImage, 0, 0, baseWidth, baseHeight);
  } else {
    ctx.save();
    ctx.translate(baseWidth / 2, baseHeight / 2);
    if (productFlipH || productFlipV) {
      ctx.scale(productFlipH ? -1 : 1, productFlipV ? -1 : 1);
    }
    if (productRotation !== 0) {
      ctx.rotate((productRotation * Math.PI) / 180);
    }
    if (productRotation === 90 || productRotation === 270) {
      ctx.drawImage(baseImage, -baseHeight / 2, -baseWidth / 2, baseHeight, baseWidth);
    } else {
      ctx.drawImage(baseImage, -baseWidth / 2, -baseHeight / 2, baseWidth, baseHeight);
    }
    ctx.restore();
  }

  if (logoSource && logoWidth > 0 && logoHeight > 0) {
    const drawWidth = baseWidth * transform.scale;
    const drawHeight = drawWidth * (logoHeight / logoWidth);
    const centerX = baseWidth * transform.posX;
    const centerY = baseHeight * transform.posY;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate((transform.rotation * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(logoSource, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
    ctx.restore();
  }

  for (const item of texts) {
    const content = (item.text || '').trim();
    if (!content) {
      continue;
    }
    const fontPx = Math.max(10, Math.round(baseWidth * item.fontSize));
    ctx.save();
    ctx.translate(baseWidth * item.posX, baseHeight * item.posY);
    ctx.rotate(((item.rotation || 0) * Math.PI) / 180);
    ctx.font = `700 ${fontPx}px Arial, Helvetica, sans-serif`;
    ctx.fillStyle = item.color || '#111827';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(content, 0, 0);
    ctx.restore();
  }
}

export function exportComposedImageBlob(
  baseImage: HTMLImageElement,
  logoSource: HTMLImageElement | HTMLCanvasElement | null,
  logoWidth: number,
  logoHeight: number,
  transform: LogoTransform,
  texts: LogoTextItem[] = [],
  productRotation: ProductRotation = 0,
): Promise<Blob> {
  const maxDim = 1600;
  const dims = rotatedDimensions(baseImage.naturalWidth || 800, baseImage.naturalHeight || 800, productRotation);
  let width = dims.width;
  let height = dims.height;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('Canvas 2D context unavailable'));
  }

  renderLogoComposition(ctx, baseImage, width, height, logoSource, logoWidth, logoHeight, transform, texts, productRotation);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error('Não foi possível exportar a imagem composta.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export function rotateCustomizationElementsByStep90(
  direction: 1 | -1,
  oldBaseWidth: number,
  oldBaseHeight: number,
  elements: CustomizationElement[],
): CustomizationElement[] {
  const aspectRatio = Math.max(0.1, oldBaseWidth / Math.max(1, oldBaseHeight));
  const mapPoint = (x: number, y: number) =>
    direction === 1 ? { x: 1 - y, y: x } : { x: y, y: 1 - x };
  const angleDelta = direction === 1 ? 90 : -90;

  return elements.map(el => {
    const p = mapPoint(el.posX, el.posY);
    if (el.type === 'IMAGE') {
      const baseScale = el.scale ?? DEFAULT_LOGO_TRANSFORM.scale;
      return {
        ...el,
        posX: p.x,
        posY: p.y,
        scale: Math.max(0.05, Math.min(2.0, baseScale * aspectRatio)),
        rotation: normalizeAngle180((el.rotation || 0) + angleDelta),
      };
    }
    const baseFont = el.fontSize ?? 0.055;
    return {
      ...el,
      posX: p.x,
      posY: p.y,
      fontSize: Math.max(0.02, Math.min(0.25, baseFont * aspectRatio)),
      rotation: normalizeAngle180((el.rotation || 0) + angleDelta),
    };
  });
}

export function getCustomizationElementBox(
  ctx: CanvasRenderingContext2D,
  el: CustomizationElement,
  baseWidth: number,
  baseHeight: number,
  imageSources: Map<string, RenderableImageSource>,
): { cx: number; cy: number; width: number; height: number; rotationRad: number } | null {
  if (el.type === 'IMAGE') {
    const img = imageSources.get(el.id);
    if (!img || img.width <= 0 || img.height <= 0) {
      return null;
    }
    const scale = el.scale ?? DEFAULT_LOGO_TRANSFORM.scale;
    const crop = normalizeImageCropRect(el);
    const { sw, sh } = resolveImageCropPixels(img.width, img.height, crop);
    const width = baseWidth * scale;
    const height = width * (sh / sw);
    return {
      cx: baseWidth * el.posX,
      cy: baseHeight * el.posY,
      width,
      height,
      rotationRad: ((el.rotation || 0) * Math.PI) / 180,
    };
  }
  const content = (el.text || '').trim();
  if (!content) {
    return null;
  }
  const box = measureLogoTextBox(
    ctx,
    {
      id: el.id,
      text: content,
      posX: el.posX,
      posY: el.posY,
      fontSize: el.fontSize ?? 0.055,
      color: el.color || '#111827',
      rotation: el.rotation || 0,
      fontFamily: el.fontFamily || DEFAULT_TEXT_FONT,
      leadingIcon: normalizeTextLeadingIcon(el.leadingIcon),
    },
    baseWidth,
    baseHeight,
  );
  return {
    cx: box.cx,
    cy: box.cy,
    width: box.width,
    height: box.height,
    rotationRad: ((el.rotation || 0) * Math.PI) / 180,
  };
}

export function hitTestTopmostElement(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  baseWidth: number,
  baseHeight: number,
  elements: CustomizationElement[],
  imageSources: Map<string, RenderableImageSource>,
): CustomizationElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    const box = getCustomizationElementBox(ctx, el, baseWidth, baseHeight, imageSources);
    if (!box) {
      continue;
    }
    const dx = x - box.cx;
    const dy = y - box.cy;
    const cos = Math.cos(-box.rotationRad);
    const sin = Math.sin(-box.rotationRad);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    const pad = el.type === 'TEXT' ? 6 : 0;
    if (
      Math.abs(localX) <= box.width / 2 + pad &&
      Math.abs(localY) <= box.height / 2 + pad
    ) {
      return el;
    }
  }
  return null;
}

export function renderMultiElementComposition(
  ctx: CanvasRenderingContext2D,
  baseImage: CanvasImageSource,
  baseWidth: number,
  baseHeight: number,
  elements: CustomizationElement[],
  imageSources: Map<string, RenderableImageSource>,
  productRotation: ProductRotation = 0,
  productFlipH = false,
  productFlipV = false,
): void {
  ctx.clearRect(0, 0, baseWidth, baseHeight);
  if (productRotation === 0 && !productFlipH && !productFlipV) {
    ctx.drawImage(baseImage, 0, 0, baseWidth, baseHeight);
  } else {
    ctx.save();
    ctx.translate(baseWidth / 2, baseHeight / 2);
    if (productFlipH || productFlipV) {
      ctx.scale(productFlipH ? -1 : 1, productFlipV ? -1 : 1);
    }
    if (productRotation !== 0) {
      ctx.rotate((productRotation * Math.PI) / 180);
    }
    if (productRotation === 90 || productRotation === 270) {
      ctx.drawImage(baseImage, -baseHeight / 2, -baseWidth / 2, baseHeight, baseWidth);
    } else {
      ctx.drawImage(baseImage, -baseWidth / 2, -baseHeight / 2, baseWidth, baseHeight);
    }
    ctx.restore();
  }

  for (const el of elements) {
    if (el.type === 'IMAGE') {
      const img = imageSources.get(el.id);
      if (!img || img.width <= 0 || img.height <= 0) {
        continue;
      }
      const scale = el.scale ?? DEFAULT_LOGO_TRANSFORM.scale;
      const crop = normalizeImageCropRect(el);
      const { sx, sy, sw, sh } = resolveImageCropPixels(img.width, img.height, crop);
      const drawWidth = baseWidth * scale;
      const drawHeight = drawWidth * (sh / sw);
      const centerX = baseWidth * el.posX;
      const centerY = baseHeight * el.posY;

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(((el.rotation || 0) * Math.PI) / 180);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (crop) {
        ctx.drawImage(img.source, sx, sy, sw, sh, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
      } else {
        ctx.drawImage(img.source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
      }
      ctx.restore();
    } else if (el.type === 'TEXT') {
      const raw = (el.text || '').trim();
      if (!raw) {
        continue;
      }
      const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) {
        continue;
      }
      const fontPx = Math.max(8, Math.round(baseWidth * (el.fontSize ?? 0.055)));
      const lineHeight = fontPx * 1.18;
      const color = el.color || '#111827';
      const icon = normalizeTextLeadingIcon(el.leadingIcon);
      ctx.save();
      ctx.translate(baseWidth * el.posX, baseHeight * el.posY);
      ctx.rotate(((el.rotation || 0) * Math.PI) / 180);
      ctx.font = `700 ${fontPx}px ${el.fontFamily || DEFAULT_TEXT_FONT}`;
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      for (let i = 0; i < lines.length; i++) {
        const yOffset = (i - (lines.length - 1) / 2) * lineHeight;
        if (i === 0 && icon !== 'NONE') {
          const iconSize = fontPx * TEXT_LEADING_ICON_SIZE_RATIO;
          const iconGap = fontPx * TEXT_LEADING_ICON_GAP_RATIO;
          const textW = ctx.measureText(lines[0]).width;
          const totalW = iconSize + iconGap + textW;
          const startX = -totalW / 2;
          drawTextLeadingIcon(ctx, icon, startX, yOffset, iconSize, color);
          ctx.textAlign = 'left';
          ctx.fillText(lines[0], startX + iconSize + iconGap, yOffset);
        } else {
          ctx.textAlign = 'center';
          ctx.fillText(lines[i], 0, yOffset);
        }
      }
      ctx.restore();
    }
  }
}

export function exportMultiElementComposedBlob(
  baseImage: HTMLImageElement | HTMLCanvasElement,
  elements: CustomizationElement[],
  imageSources: Map<string, RenderableImageSource>,
  productRotation: ProductRotation = 0,
  productFlipH = false,
  productFlipV = false,
): Promise<Blob> {
  const maxDim = 1600;
  const baseDims = resolveBasePhotoDimensions(baseImage);
  const dims = rotatedDimensions(baseDims.width, baseDims.height, productRotation);
  let width = dims.width;
  let height = dims.height;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('Canvas 2D context unavailable'));
  }

  renderMultiElementComposition(
    ctx,
    baseImage,
    width,
    height,
    elements,
    imageSources,
    productRotation,
    productFlipH,
    productFlipV,
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error('Não foi possível exportar a imagem composta.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export async function recomposeCustomizationForBasePhoto(
  rawBaseImage: HTMLImageElement | HTMLCanvasElement,
  reference: string | null | undefined,
  imageUrl: string | null | undefined,
  elements: CustomizationElement[],
  elementBlobs: Record<string, Blob>,
  legacyLogoBlob: Blob | null,
  productRotation: ProductRotation,
  loadBlobImage: (blob: Blob) => Promise<HTMLImageElement>,
  productFlipH = false,
  productFlipV = false,
): Promise<Blob> {
  const cleanedBase = prepareCleanedBasePhoto(rawBaseImage, reference, imageUrl);
  const imageSources = new Map<string, RenderableImageSource>();
  let imgIndex = 0;

  for (const el of elements) {
    if (el.type !== 'IMAGE') continue;
    const blob = elementBlobs[el.id] ?? (imgIndex === 0 ? legacyLogoBlob : null);
    imgIndex++;
    if (!blob) continue;
    const img = await loadBlobImage(blob);
    const mode = resolveWhiteBgMode(el.whiteBgMode, el.removeWhiteBg);
    const processed = createProcessedLogoCanvas(img, mode);
    imageSources.set(el.id, {
      source: processed ?? img,
      width: img.naturalWidth,
      height: img.naturalHeight,
    });
  }

  return exportMultiElementComposedBlob(
    cleanedBase,
    elements,
    imageSources,
    productRotation,
    productFlipH,
    productFlipV,
  );
}

export interface FolhinhaArtBuilderInput {
  logoMode: 'text' | 'image';
  logoText?: string | null;
  logoImage?: {
    fileName: string;
    width: number;
    height: number;
  } | null;
  phone?: string | null;
  website?: string | null;
  description?: string | null;
  address?: string | null;
  textColor?: string | null;
}

export interface PersonalizationStripArea {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Known white advertising strip on 600x600 CAL0019 and CAL0020 folhinhas
 * (measured inner white area x=108..489, y=31..136, inset by 4px safety margin).
 * Other folhinha/calendar models can reuse the same layout by configuring their strip area.
 */
export const FOLHINHA_CAL0019_CAL0020_STRIP_AREA: PersonalizationStripArea = {
  left: 112 / 600,
  top: 35 / 600,
  width: 374 / 600,
  height: 98 / 600,
};

/**
 * Default centered composition area for products without a fixed personalization strip
 * (e.g. pens, mugs, notebooks, bags). Keeps the original catalog photo untouched.
 */
export const DEFAULT_GENERIC_PERSONALIZATION_AREA: PersonalizationStripArea = {
  left: 0.16,
  top: 0.34,
  width: 0.68,
  height: 0.32,
};

export const FULL_CANVAS_PERSONALIZATION_BOUNDS: PersonalizationStripArea = {
  left: 0.03,
  top: 0.03,
  width: 0.94,
  height: 0.94,
};

export function resolveFolhinhaPersonalizationStrip(
  productReference?: string | null,
  variantReference?: string | null,
  imageUrl?: string | null,
): PersonalizationStripArea | null {
  if (isSharedFolhinhaCustomizationProduct(productReference, variantReference, imageUrl)) {
    return FOLHINHA_CAL0019_CAL0020_STRIP_AREA;
  }
  return null;
}

export const FOLHINHA_HEADER_SAFE_AREA = {
  centerX: FOLHINHA_CAL0019_CAL0020_STRIP_AREA.left + FOLHINHA_CAL0019_CAL0020_STRIP_AREA.width / 2,
  maxWidth: FOLHINHA_CAL0019_CAL0020_STRIP_AREA.width * 0.94,
  topY: FOLHINHA_CAL0019_CAL0020_STRIP_AREA.top,
  bottomY: FOLHINHA_CAL0019_CAL0020_STRIP_AREA.top + FOLHINHA_CAL0019_CAL0020_STRIP_AREA.height,
} as const;

export type TextWidthMeasurer = (
  text: string,
  fontSizeNorm: number,
  fontFamily: string,
) => number;

let sharedMeasureCanvas: HTMLCanvasElement | null = null;

function estimateProportionalTextWidth(
  text: string,
  fontSizeNorm: number,
  fontFamily: string,
): number {
  const familyFactor = /impact/i.test(fontFamily)
    ? 0.92
    : /georgia|times/i.test(fontFamily)
      ? 1.03
      : /verdana/i.test(fontFamily)
        ? 1.12
        : 1.0;
  let units = 0;
  for (const ch of text) {
    if (ch === ' ') {
      units += 0.28;
    } else if (/[ilIjtfr.,;:'"!|()\-]/.test(ch)) {
      units += 0.31;
    } else if (/[mwMWGOQD@]/.test(ch)) {
      units += 0.78;
    } else if (/[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(ch)) {
      units += 0.65;
    } else {
      units += 0.52;
    }
  }
  return units * fontSizeNorm * familyFactor;
}

export function createCanvasTextMeasurer(refWidth = 600): TextWidthMeasurer {
  return (text: string, fontSizeNorm: number, fontFamily: string): number => {
    if (!text) {
      return 0;
    }
    if (typeof document !== 'undefined') {
      if (!sharedMeasureCanvas) {
        sharedMeasureCanvas = document.createElement('canvas');
      }
      const ctx = sharedMeasureCanvas.getContext('2d');
      if (ctx) {
        const fontPx = Math.max(8, Math.round(refWidth * fontSizeNorm));
        ctx.font = `700 ${fontPx}px ${fontFamily || DEFAULT_TEXT_FONT}`;
        return ctx.measureText(text).width / refWidth;
      }
    }
    return estimateProportionalTextWidth(text, fontSizeNorm, fontFamily || DEFAULT_TEXT_FONT);
  };
}

const DEFAULT_TEXT_MEASURER = createCanvasTextMeasurer(600);

const DANGLING_CONNECTORS = new Set([
  'a', 'o', 'e', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'com', 'para', 'por', 'ou', 'nº', 'n°',
]);

function tokenizeForSmartWrap(normalized: string): string[] {
  const rawWords = normalized.split(' ').filter(Boolean);
  const tokens: string[] = [];
  for (let i = 0; i < rawWords.length; i++) {
    const word = rawWords[i];
    // Keep "City - UF" (e.g. "Suzano - SP") atomic so it stays together when there is space
    if (
      i + 2 < rawWords.length &&
      (rawWords[i + 1] === '-' || rawWords[i + 1] === '–') &&
      /^[A-Z]{2}$/.test(rawWords[i + 2])
    ) {
      tokens.push(`${word} ${rawWords[i + 1]} ${rawWords[i + 2]}`);
      i += 2;
      continue;
    }
    // Keep standalone dash attached to previous token so a new line never starts with "-"
    if ((word === '-' || word === '–') && tokens.length > 0) {
      tokens[tokens.length - 1] = `${tokens[tokens.length - 1]} ${word}`;
      continue;
    }
    tokens.push(word);
  }
  return tokens;
}

export function wrapMeasuredTextToFitWidth(
  rawText: string,
  fontSizeNorm: number,
  maxWidthNorm: number,
  fontFamily: string = DEFAULT_TEXT_FONT,
  maxLines = 2,
  measureText: TextWidthMeasurer = DEFAULT_TEXT_MEASURER,
): string[] {
  const normalized = rawText.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!normalized) {
    return [];
  }
  const tolerance = 1.005;
  if (maxLines <= 1 || measureText(normalized, fontSizeNorm, fontFamily) <= maxWidthNorm * tolerance) {
    return [normalized];
  }

  const tokens = tokenizeForSmartWrap(normalized);
  if (tokens.length <= 1) {
    return [normalized];
  }

  if (maxLines === 2) {
    let bestSplit: [string, string] | null = null;
    let bestScore = -Infinity;

    for (let i = 1; i < tokens.length; i++) {
      const line1 = tokens.slice(0, i).join(' ');
      const line2 = tokens.slice(i).join(' ');
      const w1 = measureText(line1, fontSizeNorm, fontFamily);
      const w2 = measureText(line2, fontSizeNorm, fontFamily);
      if (w1 > maxWidthNorm * tolerance || w2 > maxWidthNorm * tolerance) {
        continue;
      }

      const balance = 1 - Math.abs(w1 - w2) / Math.max(maxWidthNorm, 0.01);
      let pauseBonus = 0;
      if (/[,;:]$/.test(line1)) {
        pauseBonus += 0.35;
      } else if (/[-–|]$/.test(line1)) {
        pauseBonus += 0.25;
      }
      const lastWord = line1.split(' ').pop()?.toLowerCase().replace(/[.,;:\-–]/g, '') ?? '';
      if (DANGLING_CONNECTORS.has(lastWord)) {
        pauseBonus -= 0.22;
      }
      const score = balance * 0.65 + pauseBonus;
      if (score > bestScore) {
        bestScore = score;
        bestSplit = [line1, line2];
      }
    }

    if (bestSplit) {
      return bestSplit;
    }
  }

  // Greedy word-boundary wrap fallback for 3+ lines or tight width
  const lines: string[] = [];
  let current = '';
  for (const token of tokens) {
    if (!current) {
      current = token;
      continue;
    }
    const candidate = `${current} ${token}`;
    if (measureText(candidate, fontSizeNorm, fontFamily) <= maxWidthNorm * tolerance) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      lines.push(current);
      current = token;
    } else {
      current = candidate;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

export function wrapTextToFitWidth(
  rawText: string,
  fontSizeNorm: number,
  maxWidthNorm: number,
  maxLines = 3,
): string[] {
  return wrapMeasuredTextToFitWidth(
    rawText,
    fontSizeNorm,
    maxWidthNorm,
    DEFAULT_TEXT_FONT,
    maxLines,
    DEFAULT_TEXT_MEASURER,
  );
}

export interface FolhinhaArtFieldStyleOverride {
  posX?: number;
  posY?: number;
  fontSize?: number;
  color?: string;
  fontFamily?: string;
  scale?: number;
  whiteBgMode?: WhiteBgRemovalMode;
  cropX?: number | null;
  cropY?: number | null;
  cropW?: number | null;
  cropH?: number | null;
  leadingIcon?: TextLeadingIcon | null;
}

export const FOLHINHA_ART_ELEMENT_IDS = {
  logoImage: 'art-logo-img',
  logoText: 'art-logo-txt',
  description: 'art-desc',
  phone: 'art-phone',
  website: 'art-site',
  address: 'art-address',
} as const;

/**
 * Generates independent editable CustomizationElements using the standard
 * Folhinhas e Calendários composition relative to the product's personalization strip:
 * - Top-left: logo image (largest proportional fit) or typed name
 * - Top-right: description centered on top (single line when readable), prominent phone below, optional site below phone
 * - Bottom full-width: dedicated address row with clear separation from top row
 * Preserves per-element style overrides and deterministic IDs across live edits.
 */
export function buildFolhinhaArtElements(
  input: FolhinhaArtBuilderInput,
  stripArea: PersonalizationStripArea = FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
  styleOverrides: Record<string, FolhinhaArtFieldStyleOverride> = {},
  measureText: TextWidthMeasurer = DEFAULT_TEXT_MEASURER,
): CustomizationElement[] {
  const defaultColor = input.textColor && /^#[0-9A-Fa-f]{6}$/.test(input.textColor)
    ? input.textColor
    : '#111827';
  const lineHeightFactor = 1.18;
  const minFontSize = 0.015;

  const padX = stripArea.width * 0.015;
  const padY = stripArea.height * 0.03;
  const innerLeft = stripArea.left + padX;
  const innerRight = stripArea.left + stripArea.width - padX;
  const innerWidth = Math.max(0.1, innerRight - innerLeft);
  const innerTop = stripArea.top + padY;
  const innerBottom = stripArea.top + stripArea.height - padY;
  const innerHeight = Math.max(0.05, innerBottom - innerTop);
  const centerX = innerLeft + innerWidth / 2;

  const hasImageLogo =
    input.logoMode === 'image' &&
    Boolean(input.logoImage && input.logoImage.width > 0 && input.logoImage.height > 0);
  const logoText = input.logoMode === 'text' ? (input.logoText ?? '').trim() : '';
  const hasLeft = hasImageLogo || logoText.length > 0;

  const descText = (input.description ?? '').trim();
  const phoneText = (input.phone ?? '').trim();
  const websiteText = (input.website ?? '').trim();
  const hasRight = descText.length > 0 || phoneText.length > 0 || websiteText.length > 0;

  const addressText = (input.address ?? '').trim();
  const hasBottom = addressText.length > 0;

  if (!hasLeft && !hasRight && !hasBottom) {
    return [];
  }

  const resolveColor = (id: string) => {
    const ov = styleOverrides[id]?.color;
    return ov && /^#[0-9A-Fa-f]{6}$/.test(ov) ? ov : defaultColor;
  };
  const resolveFontFamily = (id: string) => styleOverrides[id]?.fontFamily || DEFAULT_TEXT_FONT;
  const resolveLeadingIcon = (id: string) => normalizeTextLeadingIcon(styleOverrides[id]?.leadingIcon);
  const resolvePosX = (id: string, autoX: number) => {
    const ov = styleOverrides[id]?.posX;
    return ov !== undefined && Number.isFinite(ov) ? Math.max(0.02, Math.min(0.98, ov)) : autoX;
  };
  const resolvePosY = (id: string, autoY: number) => {
    const ov = styleOverrides[id]?.posY;
    return ov !== undefined && Number.isFinite(ov) ? Math.max(0.02, Math.min(0.98, ov)) : autoY;
  };

  const fitAutoTextBlock = (
    raw: string,
    maxW: number,
    maxH: number,
    maxFont: number,
    maxLines: number,
    singleLineMinFont: number,
    fontFamily: string,
    leadingIcon: TextLeadingIcon = 'NONE',
  ): { lines: string[]; fontSize: number; heightNorm: number } => {
    const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 120);
    const iconAdvanceFactor = leadingIcon !== 'NONE' ? TEXT_LEADING_ICON_ADVANCE_RATIO : 0;
    const refW = Math.max(0.001, measureText(clean, 0.02, fontFamily) + 0.02 * iconAdvanceFactor);
    const singleLineByW = 0.02 * (maxW / refW);
    const singleLineByH = maxH / lineHeightFactor;
    const singleLineFont = Math.min(maxFont, singleLineByW, singleLineByH);

    if (maxLines <= 1 || singleLineFont >= singleLineMinFont) {
      const chosen = Math.max(minFontSize, singleLineFont);
      return {
        lines: [clean],
        fontSize: chosen,
        heightNorm: chosen * lineHeightFactor,
      };
    }

    const effectiveMaxW = (font: number) => Math.max(0.04, maxW - font * iconAdvanceFactor);
    let bestLines = wrapMeasuredTextToFitWidth(clean, minFontSize, effectiveMaxW(minFontSize), fontFamily, maxLines, measureText);
    let bestFont = minFontSize;

    const steps = 16;
    let lo = minFontSize;
    let hi = Math.min(maxFont, maxH / (2 * lineHeightFactor));
    if (hi < lo) {
      hi = lo;
    }

    for (let i = 0; i < steps; i++) {
      const mid = (lo + hi) / 2;
      const candidate = wrapMeasuredTextToFitWidth(clean, mid, effectiveMaxW(mid), fontFamily, maxLines, measureText);
      const estW = Math.max(
        ...candidate.map((l, idx) => measureText(l, mid, fontFamily) + (idx === 0 ? mid * iconAdvanceFactor : 0)),
        0,
      );
      const estH = candidate.length * mid * lineHeightFactor;
      if (estW <= maxW * 1.005 && estH <= maxH * 1.01) {
        bestFont = mid;
        bestLines = candidate;
        lo = mid;
      } else {
        hi = mid;
      }
    }

    return {
      lines: bestLines,
      fontSize: bestFont,
      heightNorm: bestLines.length * bestFont * lineHeightFactor,
    };
  };

  const resolveTextBlock = (
    id: string,
    raw: string,
    maxW: number,
    maxLines: number,
    autoFit: { lines: string[]; fontSize: number; heightNorm: number },
  ): { lines: string[]; fontSize: number } => {
    const fontFamily = resolveFontFamily(id);
    const icon = resolveLeadingIcon(id);
    const iconAdvanceFactor = icon !== 'NONE' ? TEXT_LEADING_ICON_ADVANCE_RATIO : 0;
    const manualFont = styleOverrides[id]?.fontSize;
    if (manualFont !== undefined && Number.isFinite(manualFont)) {
      const clampedFont = Math.max(minFontSize, Math.min(0.20, manualFont));
      const effectiveW = Math.max(0.04, maxW - clampedFont * iconAdvanceFactor);
      const lines = wrapMeasuredTextToFitWidth(raw, clampedFont, effectiveW, fontFamily, maxLines, measureText);
      return { lines, fontSize: clampedFont };
    }
    return { lines: autoFit.lines, fontSize: autoFit.fontSize };
  };

  const elements: CustomizationElement[] = [];
  const hasTopRow = hasLeft || hasRight;

  // 1. Reserve dedicated bottom row for address using auto-fit height so resizing address never shifts top row
  let bottomH = 0;
  let addressAutoFit: { lines: string[]; fontSize: number; heightNorm: number } | null = null;
  if (hasBottom) {
    const maxBottomH = hasTopRow ? innerHeight * 0.27 : innerHeight;
    addressAutoFit = fitAutoTextBlock(
      addressText,
      innerWidth,
      maxBottomH,
      hasTopRow ? 0.024 : 0.032,
      hasTopRow ? 2 : 3,
      0.0165,
      resolveFontFamily(FOLHINHA_ART_ELEMENT_IDS.address),
    );
    bottomH = Math.min(maxBottomH, addressAutoFit.heightNorm);
  }

  const rowGap = hasTopRow && hasBottom ? Math.max(0.012, innerHeight * 0.10) : 0;
  const topH = hasTopRow ? Math.max(0.04, innerHeight - bottomH - rowGap) : 0;
  const topCenterY = innerTop + topH / 2;

  // 2. Horizontal split for top row (left: logo/name, right: description + prominent phone + site)
  const colGap = hasLeft && hasRight ? innerWidth * 0.035 : 0;
  const leftW = hasLeft ? (hasRight ? (innerWidth - colGap) * 0.42 : innerWidth) : 0;
  const rightW = hasRight ? (hasLeft ? (innerWidth - colGap) * 0.58 : innerWidth) : 0;
  const leftCenterX = hasRight ? innerLeft + leftW / 2 : centerX;
  const rightCenterX = hasLeft ? innerRight - rightW / 2 : centerX;

  // 3. Top-left: Logo (largest proportional fit inside leftW x topH) or typed name
  if (hasImageLogo && input.logoImage) {
    const id = FOLHINHA_ART_ELEMENT_IDS.logoImage;
    const crop = normalizeImageCropRect(styleOverrides[id]);
    const effW = crop ? input.logoImage.width * crop.w : input.logoImage.width;
    const effH = crop ? input.logoImage.height * crop.h : input.logoImage.height;
    const aspect = effW / Math.max(1, effH);
    const autoScale = Math.max(0.05, Math.min(leftW, topH * aspect));
    const overrideScale = styleOverrides[id]?.scale;
    const scaleNorm =
      overrideScale !== undefined && Number.isFinite(overrideScale)
        ? Math.max(0.05, Math.min(1.5, overrideScale))
        : autoScale;
    const mode = styleOverrides[id]?.whiteBgMode ?? 'NONE';
    elements.push({
      id,
      type: 'IMAGE',
      imageUrl: null,
      fileName: input.logoImage.fileName || 'logo.png',
      posX: Number(resolvePosX(id, leftCenterX).toFixed(4)),
      posY: Number(resolvePosY(id, topCenterY).toFixed(4)),
      scale: Number(scaleNorm.toFixed(4)),
      rotation: 0,
      removeWhiteBg: mode !== 'NONE',
      whiteBgMode: mode,
      cropX: crop ? crop.x : null,
      cropY: crop ? crop.y : null,
      cropW: crop ? crop.w : null,
      cropH: crop ? crop.h : null,
    });
  } else if (logoText) {
    const id = FOLHINHA_ART_ELEMENT_IDS.logoText;
    const autoFit = fitAutoTextBlock(
      logoText,
      leftW,
      topH,
      Math.min(0.055, topH * 0.72),
      2,
      0.022,
      resolveFontFamily(id),
    );
    const resolved = resolveTextBlock(id, logoText, leftW, 2, autoFit);
    elements.push({
      id,
      type: 'TEXT',
      text: resolved.lines.join('\n').slice(0, 120),
      posX: Number(resolvePosX(id, leftCenterX).toFixed(4)),
      posY: Number(resolvePosY(id, topCenterY).toFixed(4)),
      fontSize: Number(resolved.fontSize.toFixed(4)),
      color: resolveColor(id),
      fontFamily: resolveFontFamily(id),
      rotation: 0,
    });
  }

  // 4. Top-right: auto-layout positions use autoFit heights so resizing one field never moves siblings
  if (hasRight) {
    type RightSpec = {
      id: string;
      raw: string;
      weight: number;
      maxFont: number;
      maxLines: number;
      singleLineMinFont: number;
    };
    const activeRight: RightSpec[] = [];
    const count = (descText ? 1 : 0) + (phoneText ? 1 : 0) + (websiteText ? 1 : 0);

    if (descText) {
      activeRight.push({
        id: FOLHINHA_ART_ELEMENT_IDS.description,
        raw: descText,
        weight: count === 3 ? 0.28 : count === 2 ? (phoneText ? 0.40 : 0.54) : 1,
        maxFont: count === 3 ? 0.023 : count === 2 ? 0.026 : 0.032,
        maxLines: 2,
        singleLineMinFont: count === 3 ? 0.0165 : 0.017,
      });
    }
    if (phoneText) {
      activeRight.push({
        id: FOLHINHA_ART_ELEMENT_IDS.phone,
        raw: phoneText,
        weight: count === 3 ? 0.44 : count === 2 ? 0.60 : 1,
        maxFont: count === 3 ? 0.038 : count === 2 ? 0.044 : 0.048,
        maxLines: 1,
        singleLineMinFont: count === 3 ? 0.022 : 0.024,
      });
    }
    if (websiteText) {
      activeRight.push({
        id: FOLHINHA_ART_ELEMENT_IDS.website,
        raw: websiteText,
        weight: count === 3 ? 0.28 : count === 2 ? (phoneText ? 0.40 : 0.46) : 1,
        maxFont: count === 3 ? 0.021 : count === 2 ? 0.024 : 0.030,
        maxLines: 1,
        singleLineMinFont: 0.015,
      });
    }

    const innerGap =
      activeRight.length > 1
        ? Math.max(activeRight.length === 3 ? 0.004 : 0.006, topH * (activeRight.length === 3 ? 0.065 : 0.09))
        : 0;
    const usableRightH = Math.max(0.03, topH - innerGap * (activeRight.length - 1));

    const autoFitted = activeRight.map(spec => ({
      spec,
      autoFit: fitAutoTextBlock(
        spec.raw,
        rightW,
        usableRightH * spec.weight,
        spec.maxFont,
        spec.maxLines,
        spec.singleLineMinFont,
        resolveFontFamily(spec.id),
        resolveLeadingIcon(spec.id),
      ),
    }));

    const totalRightH =
      autoFitted.reduce((sum, item) => sum + item.autoFit.heightNorm, 0) +
      innerGap * Math.max(0, autoFitted.length - 1);
    let cursorY = innerTop + Math.max(0, (topH - totalRightH) / 2);

    for (const item of autoFitted) {
      const autoY = cursorY + item.autoFit.heightNorm / 2;
      cursorY += item.autoFit.heightNorm + innerGap;
      const resolved = resolveTextBlock(item.spec.id, item.spec.raw, rightW, item.spec.maxLines, item.autoFit);
      const icon = resolveLeadingIcon(item.spec.id);
      elements.push({
        id: item.spec.id,
        type: 'TEXT',
        text: resolved.lines.join('\n').slice(0, 120),
        posX: Number(resolvePosX(item.spec.id, rightCenterX).toFixed(4)),
        posY: Number(resolvePosY(item.spec.id, autoY).toFixed(4)),
        fontSize: Number(resolved.fontSize.toFixed(4)),
        color: resolveColor(item.spec.id),
        fontFamily: resolveFontFamily(item.spec.id),
        leadingIcon: icon,
        rotation: 0,
      });
    }
  }

  // 5. Bottom row: Address centered across full strip width
  if (hasBottom && addressAutoFit) {
    const id = FOLHINHA_ART_ELEMENT_IDS.address;
    const addressY = hasTopRow ? innerBottom - bottomH / 2 : innerTop + innerHeight / 2;
    const resolved = resolveTextBlock(id, addressText, innerWidth, hasTopRow ? 2 : 3, addressAutoFit);
    elements.push({
      id,
      type: 'TEXT',
      text: resolved.lines.join('\n').slice(0, 120),
      posX: Number(resolvePosX(id, centerX).toFixed(4)),
      posY: Number(resolvePosY(id, addressY).toFixed(4)),
      fontSize: Number(resolved.fontSize.toFixed(4)),
      color: resolveColor(id),
      fontFamily: resolveFontFamily(id),
      rotation: 0,
    });
  }

  return elements;
}

function getNormalizedElementRect(
  el: CustomizationElement,
  logoAspect: number | null,
  measureText: TextWidthMeasurer,
): { left: number; right: number; top: number; bottom: number } {
  if (el.type === 'IMAGE') {
    const w = el.scale ?? DEFAULT_LOGO_TRANSFORM.scale;
    const h = logoAspect && logoAspect > 0 ? w / logoAspect : w;
    return {
      left: el.posX - w / 2,
      right: el.posX + w / 2,
      top: el.posY - h / 2,
      bottom: el.posY + h / 2,
    };
  }
  const fontSize = el.fontSize ?? 0.02;
  const fontFamily = el.fontFamily || DEFAULT_TEXT_FONT;
  const icon = normalizeTextLeadingIcon(el.leadingIcon);
  const iconAdvance = icon !== 'NONE' ? fontSize * TEXT_LEADING_ICON_ADVANCE_RATIO : 0;
  const lines = (el.text || ' ').split('\n');
  const maxW = Math.max(
    ...lines.map((l, idx) => measureText(l || ' ', fontSize, fontFamily) + (idx === 0 ? iconAdvance : 0)),
    0.01,
  );
  const h = lines.length * fontSize * 1.18;
  return {
    left: el.posX - maxW / 2,
    right: el.posX + maxW / 2,
    top: el.posY - h / 2,
    bottom: el.posY + h / 2,
  };
}

export function checkFolhinhaElementFitsInStrip(
  targetId: string,
  elements: CustomizationElement[],
  stripArea: PersonalizationStripArea = FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
  logoAspect: number | null = null,
  measureText: TextWidthMeasurer = DEFAULT_TEXT_MEASURER,
): boolean {
  const target = elements.find(el => el.id === targetId);
  if (!target) {
    return false;
  }

  const padX = stripArea.width * 0.015;
  const padY = stripArea.height * 0.03;
  const innerLeft = stripArea.left + padX;
  const innerRight = stripArea.left + stripArea.width - padX;
  const innerTop = stripArea.top + padY;
  const innerBottom = stripArea.top + stripArea.height - padY;

  const targetRect = getNormalizedElementRect(target, logoAspect, measureText);
  const eps = 0.001;
  if (
    targetRect.left < innerLeft - eps ||
    targetRect.right > innerRight + eps ||
    targetRect.top < innerTop - eps ||
    targetRect.bottom > innerBottom + eps
  ) {
    return false;
  }

  const gap = 0.004;
  for (const other of elements) {
    if (other.id === targetId) continue;
    const otherRect = getNormalizedElementRect(other, logoAspect, measureText);
    const overlaps =
      targetRect.left < otherRect.right + gap &&
      targetRect.right > otherRect.left - gap &&
      targetRect.top < otherRect.bottom + gap &&
      targetRect.bottom > otherRect.top - gap;
    if (overlaps) {
      return false;
    }
  }

  return true;
}

export function findMaxFittingFolhinhaFontSize(
  targetId: string,
  requestedFontSize: number,
  currentFontSize: number,
  input: FolhinhaArtBuilderInput,
  stripArea: PersonalizationStripArea = FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
  styleOverrides: Record<string, FolhinhaArtFieldStyleOverride> = {},
  measureText: TextWidthMeasurer = DEFAULT_TEXT_MEASURER,
  boundsArea: PersonalizationStripArea = stripArea,
): number {
  const clampedReq = Math.max(0.015, Math.min(0.12, requestedFontSize));
  if (clampedReq <= currentFontSize) {
    return Number(clampedReq.toFixed(4));
  }

  const logoAspect =
    input.logoMode === 'image' && input.logoImage && input.logoImage.height > 0
      ? input.logoImage.width / input.logoImage.height
      : null;

  const fitsAt = (size: number): boolean => {
    const nextOverrides: Record<string, FolhinhaArtFieldStyleOverride> = {
      ...styleOverrides,
      [targetId]: { ...(styleOverrides[targetId] ?? {}), fontSize: size },
    };
    const elements = buildFolhinhaArtElements(input, stripArea, nextOverrides, measureText);
    return checkFolhinhaElementFitsInStrip(targetId, elements, boundsArea, logoAspect, measureText);
  };

  if (fitsAt(clampedReq)) {
    return Number(clampedReq.toFixed(4));
  }

  if (!fitsAt(currentFontSize)) {
    return Number(currentFontSize.toFixed(4));
  }

  let lo = currentFontSize;
  let hi = clampedReq;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (fitsAt(mid)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Number(lo.toFixed(4));
}

export function buildCustomizationElementsFromLegacy(legacy: {
  customizationElements?: CustomizationElement[] | null;
  hasLegacyLogo?: boolean;
  logoFileName?: string | null;
  logoPosX?: number | null;
  logoPosY?: number | null;
  logoScale?: number | null;
  logoRotation?: number | null;
  logoRemoveWhiteBg?: boolean | null;
  logoWhiteBgMode?: string | null;
  customTexts?: LogoTextItem[] | null;
}): CustomizationElement[] {
  if (legacy.customizationElements && legacy.customizationElements.length > 0) {
    return legacy.customizationElements.map((el, idx) => {
      if (el.type === 'IMAGE') {
        const mode = resolveWhiteBgMode(el.whiteBgMode, el.removeWhiteBg);
        return {
          id: el.id || `img-${idx + 1}`,
          type: 'IMAGE' as const,
          imageUrl: el.imageUrl ?? null,
          fileName: el.fileName ?? null,
          posX: Number.isFinite(el.posX) ? el.posX : DEFAULT_LOGO_TRANSFORM.posX,
          posY: Number.isFinite(el.posY) ? el.posY : DEFAULT_LOGO_TRANSFORM.posY,
          scale: Number.isFinite(el.scale) ? (el.scale as number) : DEFAULT_LOGO_TRANSFORM.scale,
          rotation: Number.isFinite(el.rotation) ? el.rotation : 0,
          removeWhiteBg: mode !== 'NONE',
          whiteBgMode: mode,
          cropX: normalizeImageCropRect(el)?.x ?? null,
          cropY: normalizeImageCropRect(el)?.y ?? null,
          cropW: normalizeImageCropRect(el)?.w ?? null,
          cropH: normalizeImageCropRect(el)?.h ?? null,
        };
      }
      return {
        id: el.id || `txt-${idx + 1}`,
        type: 'TEXT' as const,
        text: el.text || '',
        posX: Number.isFinite(el.posX) ? el.posX : 0.5,
        posY: Number.isFinite(el.posY) ? el.posY : 0.72,
        fontSize: Number.isFinite(el.fontSize) ? (el.fontSize as number) : 0.055,
        color: el.color || '#111827',
        rotation: Number.isFinite(el.rotation) ? el.rotation : 0,
        fontFamily: el.fontFamily || DEFAULT_TEXT_FONT,
        leadingIcon: normalizeTextLeadingIcon(el.leadingIcon),
      };
    });
  }

  const result: CustomizationElement[] = [];
  if (legacy.hasLegacyLogo) {
    const mode = resolveWhiteBgMode(legacy.logoWhiteBgMode, legacy.logoRemoveWhiteBg);
    result.push({
      id: 'img-1',
      type: 'IMAGE',
      imageUrl: null,
      fileName: legacy.logoFileName ?? 'logo.png',
      posX: legacy.logoPosX ?? DEFAULT_LOGO_TRANSFORM.posX,
      posY: legacy.logoPosY ?? DEFAULT_LOGO_TRANSFORM.posY,
      scale: legacy.logoScale ?? DEFAULT_LOGO_TRANSFORM.scale,
      rotation: legacy.logoRotation ?? DEFAULT_LOGO_TRANSFORM.rotation,
      removeWhiteBg: mode !== 'NONE',
      whiteBgMode: mode,
    });
  }
  for (let i = 0; i < (legacy.customTexts?.length ?? 0); i++) {
    const t = legacy.customTexts![i];
    if (!t) continue;
    result.push({
      id: t.id || `txt-${i + 1}`,
      type: 'TEXT',
      text: t.text || '',
      posX: t.posX ?? 0.5,
      posY: t.posY ?? 0.72,
      fontSize: t.fontSize ?? 0.055,
      color: t.color || '#111827',
      rotation: t.rotation ?? 0,
      fontFamily: t.fontFamily || DEFAULT_TEXT_FONT,
      leadingIcon: normalizeTextLeadingIcon(t.leadingIcon),
    });
  }
  return result;
}
