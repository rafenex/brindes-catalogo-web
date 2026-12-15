import { Injectable } from '@angular/core';

export interface ProductBounds {
  /** Normalized [0..1] horizontal offset of the product inside the original image */
  left: number;
  /** Normalized [0..1] vertical offset of the product inside the original image */
  top: number;
  /** Normalized (0..1] width of the product inside the original image */
  width: number;
  /** Normalized (0..1] height of the product inside the original image */
  height: number;
  /** Real pixel aspect ratio (productPixelWidth / productPixelHeight) */
  aspectRatio: number;
}

const MAX_ANALYSIS_SIDE = 160;
const WHITE_THRESHOLD = 244;
const ALPHA_THRESHOLD = 20;
const SAFETY_MARGIN_RATIO = 0.015;

@Injectable({ providedIn: 'root' })
export class ImageBoundsService {
  private readonly cache = new Map<string, Promise<ProductBounds>>();

  detect(url: string): Promise<ProductBounds> {
    const cached = this.cache.get(url);
    if (cached) {
      return cached;
    }
    const promise = this.measure(url);
    this.cache.set(url, promise);
    return promise;
  }

  private measure(url: string): Promise<ProductBounds> {
    return new Promise<ProductBounds>(resolve => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';

      img.onload = () => {
        const natW = img.naturalWidth || 1;
        const natH = img.naturalHeight || 1;
        const fullBounds: ProductBounds = {
          left: 0,
          top: 0,
          width: 1,
          height: 1,
          aspectRatio: natW / natH,
        };

        try {
          const scale = Math.min(1, MAX_ANALYSIS_SIDE / Math.max(natW, natH));
          const w = Math.max(1, Math.round(natW * scale));
          const h = Math.max(1, Math.round(natH * scale));

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            resolve(fullBounds);
            return;
          }

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const { data } = ctx.getImageData(0, 0, w, h);

          let minX = w;
          let minY = h;
          let maxX = -1;
          let maxY = -1;

          for (let y = 0; y < h; y++) {
            const rowOffset = y * w * 4;
            for (let x = 0; x < w; x++) {
              const idx = rowOffset + x * 4;
              const a = data[idx + 3];
              if (a <= ALPHA_THRESHOLD) continue;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              if (r < WHITE_THRESHOLD || g < WHITE_THRESHOLD || b < WHITE_THRESHOLD) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }

          if (maxX <= minX || maxY <= minY) {
            resolve(fullBounds);
            return;
          }

          const rawW = maxX - minX + 1;
          const rawH = maxY - minY + 1;
          const padX = Math.max(1, Math.round(rawW * SAFETY_MARGIN_RATIO));
          const padY = Math.max(1, Math.round(rawH * SAFETY_MARGIN_RATIO));

          const x0 = Math.max(0, minX - padX);
          const y0 = Math.max(0, minY - padY);
          const x1 = Math.min(w, maxX + 1 + padX);
          const y1 = Math.min(h, maxY + 1 + padY);

          const normW = Math.max(0.05, (x1 - x0) / w);
          const normH = Math.max(0.05, (y1 - y0) / h);
          const realPixelW = normW * natW;
          const realPixelH = normH * natH;

          resolve({
            left: x0 / w,
            top: y0 / h,
            width: normW,
            height: normH,
            aspectRatio: realPixelW / realPixelH,
          });
        } catch {
          // Graceful fallback if an external host blocks Canvas CORS reads
          resolve(fullBounds);
        }
      };

      img.onerror = () => {
        resolve({ left: 0, top: 0, width: 1, height: 1, aspectRatio: 1 });
      };

      img.src = url;
    });
  }
}
