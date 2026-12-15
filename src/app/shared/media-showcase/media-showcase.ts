import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { ImageBoundsService, ProductBounds } from '../../core/image-bounds.service';

export interface LayoutSlot {
  url: string;
  frameWidthPct: number;
  frameHeightPct: number;
  imgWidthPct: number;
  imgHeightPct: number;
  imgLeftPct: number;
  imgTopPct: number;
}

export interface ShowcaseLayoutResult {
  gapPct: number;
  slots: LayoutSlot[];
}

const MAX_HEIGHT_PCT = 80;
const MAX_TOTAL_WIDTH_PCT = 92;
const GAP_PCT = 3.5;
const WIDE_MAX_TOTAL_WIDTH_PCT = 97;
const WIDE_GAP_PCT = 1.6;

export function computeShowcaseLayout(
  entries: ReadonlyArray<{ url: string; bounds: ProductBounds }>,
): ShowcaseLayoutResult {
  if (entries.length === 0) {
    return { gapPct: 0, slots: [] };
  }

  const sumAspectRatios = entries.reduce(
    (acc, entry) => acc + Math.max(0.08, entry.bounds.aspectRatio),
    0,
  );

  const defaultAvailableWidth = MAX_TOTAL_WIDTH_PCT - (entries.length - 1) * GAP_PCT;
  const isWidthConstrained =
    entries.length > 1 && defaultAvailableWidth / sumAspectRatios < MAX_HEIGHT_PCT;

  const gapPct = entries.length > 1 ? (isWidthConstrained ? WIDE_GAP_PCT : GAP_PCT) : 0;
  const totalWidthPct = isWidthConstrained ? WIDE_MAX_TOTAL_WIDTH_PCT : MAX_TOTAL_WIDTH_PCT;
  const availableWidth = totalWidthPct - (entries.length - 1) * gapPct;
  const heightPct = Math.min(MAX_HEIGHT_PCT, availableWidth / sumAspectRatios);

  const slots: LayoutSlot[] = entries.map(({ url, bounds }) => {
    const safeRatio = Math.max(0.08, bounds.aspectRatio);
    const frameWidthPct = heightPct * safeRatio;
    return {
      url,
      frameWidthPct,
      frameHeightPct: heightPct,
      imgWidthPct: 100 / bounds.width,
      imgHeightPct: 100 / bounds.height,
      imgLeftPct: (-bounds.left / bounds.width) * 100,
      imgTopPct: (-bounds.top / bounds.height) * 100,
    };
  });

  return { gapPct, slots };
}

@Component({
  selector: 'app-media-showcase',
  template: `
    @if (normalized().length === 0) {
      <div class="placeholder">{{ fallbackLabel() }}</div>
    } @else {
      <div class="stage" [style.gap.%]="layout().gapPct">
        @for (slot of layout().slots; track slot.url) {
          <div
            class="crop-frame"
            [style.width.%]="slot.frameWidthPct"
            [style.height.%]="slot.frameHeightPct"
          >
            <img
              [src]="slot.url"
              [alt]="alt()"
              loading="lazy"
              [style.width.%]="slot.imgWidthPct"
              [style.height.%]="slot.imgHeightPct"
              [style.left.%]="slot.imgLeftPct"
              [style.top.%]="slot.imgTopPct"
            />
          </div>
        }
      </div>
    }
  `,
  styles: [`
    :host {
      display: flex;
      width: 100%;
      height: 100%;
      align-items: center;
      justify-content: center;
      background: #ffffff;
    }

    .stage {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
      overflow: hidden;
    }

    .crop-frame {
      position: relative;
      overflow: hidden;
      flex-shrink: 0;
      background: #ffffff;
    }

    .crop-frame img {
      position: absolute;
      max-width: none;
      max-height: none;
      display: block;
    }

    .placeholder {
      width: 100%;
      height: 100%;
      border-radius: var(--radius-sm, 8px);
      background: var(--brand-primary-soft, #eef2f7);
      color: var(--brand-primary, #1e3a5f);
      font-weight: 700;
      font-size: 1rem;
      display: flex;
      align-items: center;
      justify-content: center;
    }
  `],
})
export class MediaShowcase {
  private readonly boundsService = inject(ImageBoundsService);

  readonly images = input<readonly string[] | null | undefined>([]);
  readonly fallbackImage = input<string | null | undefined>(null);
  readonly alt = input('');
  readonly fallbackLabel = input('Sem foto');

  private readonly measuredBounds = signal<Record<string, ProductBounds>>({});

  protected readonly normalized = computed(() => {
    const list = (this.images() ?? []).filter((url): url is string => Boolean(url && url.trim()));
    if (list.length > 0) {
      return list.slice(0, 4);
    }
    const single = this.fallbackImage();
    return single && single.trim() ? [single.trim()] : [];
  });

  protected readonly layout = computed<ShowcaseLayoutResult>(() => {
    const urls = this.normalized();
    if (urls.length === 0) {
      return { gapPct: 0, slots: [] };
    }

    const boundsMap = this.measuredBounds();
    const entries = urls.map(url => ({
      url,
      bounds: boundsMap[url] ?? { left: 0, top: 0, width: 1, height: 1, aspectRatio: 1 },
    }));

    return computeShowcaseLayout(entries);
  });

  constructor() {
    effect(() => {
      const urls = this.normalized();
      for (const url of urls) {
        if (this.measuredBounds()[url]) continue;
        this.boundsService.detect(url).then(bounds => {
          this.measuredBounds.update(current =>
            current[url] ? current : { ...current, [url]: bounds }
          );
        });
      }
    });
  }
}
