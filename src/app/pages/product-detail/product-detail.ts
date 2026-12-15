import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PublicLogoEditor, PublicLogoEditorResult } from '../../components/public-logo-editor/public-logo-editor';
import {
  buildCustomizationElementsFromLegacy,
  isSharedFolhinhaCustomizationProduct,
  normalizeProductRotation,
  recomposeCustomizationForBasePhoto,
} from '../../core/logo-canvas.util';
import { PublicCatalogService, PublicProductDetail, PublicVariant } from '../../core/public-catalog.service';
import { QuoteCartService } from '../../core/quote-cart.service';

interface ProductSelection {
  variantId: number | null;
  imageUrl: string | null;
}

interface GalleryItem {
  key: string;
  imageUrl: string;
  variantId: number | null;
  label: string;
}

@Component({
  selector: 'app-product-detail-page',
  imports: [CurrencyPipe, FormsModule, RouterLink, PublicLogoEditor],
  templateUrl: './product-detail.html',
  styleUrl: './product-detail.scss',
})
export class ProductDetailPage implements OnInit, OnDestroy {
  protected readonly catalog = inject(PublicCatalogService);
  protected readonly cart = inject(QuoteCartService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly error = signal(false);
  protected readonly product = signal<PublicProductDetail | null>(null);
  protected readonly selection = signal<ProductSelection>({ variantId: null, imageUrl: null });
  protected readonly quantity = signal(1);
  protected readonly addedFeedback = signal(false);
  protected readonly editorOpen = signal(false);
  protected readonly draftCustomization = signal<PublicLogoEditorResult | null>(null);
  protected readonly draftPreviewUrl = signal<string | null>(null);
  protected readonly addingToCart = signal(false);

  private recompositionSeq = 0;
  private pendingRecomposition: Promise<void> | null = null;

  protected readonly selectedVariant = computed<PublicVariant | null>(() => {
    const prod = this.product();
    if (!prod || prod.variants.length === 0) {
      return null;
    }
    const targetId = this.selection().variantId;
    if (targetId !== null) {
      const matched = prod.variants.find(v => v.id === targetId);
      if (matched) {
        return matched;
      }
    }
    return prod.variants[0];
  });

  protected readonly galleryItems = computed<GalleryItem[]>(() => {
    const prod = this.product();
    if (!prod) {
      return [];
    }
    const seen = new Set<string>();
    const urls: string[] = [];
    for (const url of prod.imageUrls ?? []) {
      if (url && !seen.has(url)) {
        seen.add(url);
        urls.push(url);
      }
    }
    for (const variant of prod.variants ?? []) {
      const variantUrls = [variant.imageUrl, ...(variant.imageUrls ?? [])];
      for (const url of variantUrls) {
        if (url && !seen.has(url)) {
          seen.add(url);
          urls.push(url);
        }
      }
    }
    if (urls.length === 0 && prod.imageUrl) {
      urls.push(prod.imageUrl);
    }

    return urls.map(url => {
      const matchedVariant = prod.variants.find(
        v => v.imageUrl === url || (v.imageUrls ?? []).includes(url)
      );
      return {
        key: url,
        imageUrl: url,
        variantId: matchedVariant?.id ?? null,
        label: matchedVariant ? this.variantLabel(matchedVariant) : prod.name,
      };
    });
  });

  protected readonly activeImage = computed<string | null>(() => {
    const current = this.selection().imageUrl;
    if (current) {
      return current;
    }
    const variant = this.selectedVariant();
    return (
      variant?.imageUrl ||
      variant?.imageUrls?.[0] ||
      this.product()?.imageUrls?.[0] ||
      this.product()?.imageUrl ||
      null
    );
  });

  protected readonly displayedReference = computed<string>(() => {
    return this.selectedVariant()?.reference || this.product()?.reference || '';
  });

  protected readonly displayedPrice = computed(() => {
    const variantPrice = this.selectedVariant()?.estimatedPrice;
    if (variantPrice !== null && variantPrice !== undefined) {
      return variantPrice;
    }
    return this.product()?.estimatedPrice ?? null;
  });

  protected readonly estimatedLineTotal = computed(() => {
    const unit = this.displayedPrice();
    if (unit === null) {
      return null;
    }
    return unit * this.quantity();
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const rawId = params.get('id');
      if (!rawId || !/^\d+$/.test(rawId)) {
        this.loading.set(false);
        this.notFound.set(true);
        return;
      }
      this.loadProduct(Number(rawId));
    });
  }

  ngOnDestroy(): void {
    this.clearDraftCustomization();
  }

  protected loadProduct(productId: number): void {
    this.loading.set(true);
    this.notFound.set(false);
    this.error.set(false);
    this.product.set(null);
    this.selection.set({ variantId: null, imageUrl: null });
    this.quantity.set(1);
    this.addedFeedback.set(false);
    this.clearDraftCustomization();

    this.catalog.productDetail(productId).subscribe({
      next: res => {
        this.product.set(res.product);
        const initialVariant = res.product.variants[0] ?? null;
        const initialImage =
          initialVariant?.imageUrl ||
          initialVariant?.imageUrls?.[0] ||
          res.product.imageUrls[0] ||
          res.product.imageUrl ||
          null;
        this.selection.set({
          variantId: initialVariant?.id ?? null,
          imageUrl: initialImage,
        });
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        if (err.status === 404) {
          const message = String(err.error?.messages?.[0] ?? '');
          if (message.toLowerCase().includes('domínio')) {
            this.catalog.markDomainUnavailable();
          } else {
            this.notFound.set(true);
          }
          return;
        }
        this.error.set(true);
      },
    });
  }

  protected selectVariant(variant: PublicVariant): void {
    const previousVariantId = this.selection().variantId;
    const previousImageUrl = this.selection().imageUrl;
    const nextImage =
      variant.imageUrl ||
      variant.imageUrls?.[0] ||
      this.product()?.imageUrls?.[0] ||
      this.product()?.imageUrl ||
      this.selection().imageUrl;
    this.selection.set({
      variantId: variant.id,
      imageUrl: nextImage,
    });
    if (previousVariantId !== variant.id || previousImageUrl !== nextImage) {
      this.handleSelectionChangeForDraft(variant.id, nextImage, variant.reference || this.product()?.reference || '');
    }
    this.addedFeedback.set(false);
  }

  protected selectThumbnail(item: GalleryItem): void {
    const previousVariantId = this.selection().variantId;
    const previousImageUrl = this.selection().imageUrl;
    const nextVariantId = item.variantId ?? previousVariantId;
    this.selection.set({
      variantId: nextVariantId,
      imageUrl: item.imageUrl,
    });
    if (previousVariantId !== nextVariantId || previousImageUrl !== item.imageUrl) {
      const matchedVariant = this.product()?.variants.find(v => v.id === nextVariantId) ?? null;
      const nextRef = matchedVariant?.reference || this.product()?.reference || '';
      this.handleSelectionChangeForDraft(nextVariantId, item.imageUrl, nextRef);
    }
    this.addedFeedback.set(false);
  }

  protected openLogoEditor(): void {
    this.editorOpen.set(true);
  }

  protected onLogoConfirmed(result: PublicLogoEditorResult): void {
    this.recompositionSeq++;
    this.pendingRecomposition = null;
    this.editorOpen.set(false);
    const prev = this.draftPreviewUrl();
    if (prev) {
      URL.revokeObjectURL(prev);
    }
    this.draftCustomization.set(result);
    this.draftPreviewUrl.set(URL.createObjectURL(result.composedBlob));
    this.addedFeedback.set(false);
  }

  protected onLogoRemoved(): void {
    this.editorOpen.set(false);
    this.clearDraftCustomization();
  }

  protected clearDraftCustomization(): void {
    this.recompositionSeq++;
    this.pendingRecomposition = null;
    const prev = this.draftPreviewUrl();
    if (prev) {
      URL.revokeObjectURL(prev);
    }
    this.draftPreviewUrl.set(null);
    this.draftCustomization.set(null);
  }

  private handleSelectionChangeForDraft(
    nextVariantId: number | null,
    nextImageUrl: string | null,
    nextReference: string,
  ): void {
    const currentDraft = this.draftCustomization();
    if (!currentDraft) {
      return;
    }
    if (!isSharedFolhinhaCustomizationProduct(this.product()?.reference, nextReference, nextImageUrl)) {
      this.clearDraftCustomization();
      return;
    }
    this.scheduleDraftRecomposition(currentDraft, nextVariantId, nextImageUrl, nextReference);
  }

  private scheduleDraftRecomposition(
    draftSnapshot: PublicLogoEditorResult,
    variantId: number | null,
    imageUrl: string | null,
    reference: string,
  ): void {
    const seq = ++this.recompositionSeq;
    const task = (async () => {
      const tempUrls: string[] = [];
      try {
        const rawBase = await this.loadSelectionBaseImage(variantId, imageUrl);
        if (seq !== this.recompositionSeq) {
          return;
        }
        const elements = buildCustomizationElementsFromLegacy({
          customizationElements: draftSnapshot.customizationElements,
          hasLegacyLogo: draftSnapshot.logoBlob !== null,
          logoFileName: draftSnapshot.logoFileName,
          logoPosX: draftSnapshot.transform.posX,
          logoPosY: draftSnapshot.transform.posY,
          logoScale: draftSnapshot.transform.scale,
          logoRotation: draftSnapshot.transform.rotation,
          logoRemoveWhiteBg: draftSnapshot.removeWhiteBg,
          logoWhiteBgMode: draftSnapshot.whiteBgMode,
          customTexts: draftSnapshot.customTexts,
        });
        const composedBlob = await recomposeCustomizationForBasePhoto(
          rawBase,
          reference,
          imageUrl,
          elements,
          draftSnapshot.elementBlobs ?? {},
          draftSnapshot.logoBlob,
          normalizeProductRotation(draftSnapshot.productRotation),
          blob => {
            const objUrl = URL.createObjectURL(blob);
            tempUrls.push(objUrl);
            return this.loadUrlAsImage(objUrl, false);
          },
        );
        if (seq !== this.recompositionSeq) {
          return;
        }
        const latestDraft = this.draftCustomization();
        if (!latestDraft) {
          return;
        }
        const nextUrl = URL.createObjectURL(composedBlob);
        const prevUrl = this.draftPreviewUrl();
        this.draftCustomization.set({ ...latestDraft, composedBlob });
        this.draftPreviewUrl.set(nextUrl);
        if (prevUrl) {
          URL.revokeObjectURL(prevUrl);
        }
      } catch {
        // Keep existing artwork intact if transient image load fails
      } finally {
        for (const u of tempUrls) {
          URL.revokeObjectURL(u);
        }
        if (seq === this.recompositionSeq) {
          this.pendingRecomposition = null;
        }
      }
    })();
    this.pendingRecomposition = task;
  }

  private async loadSelectionBaseImage(
    variantId: number | null,
    imageUrl: string | null,
  ): Promise<HTMLImageElement> {
    const matchedVariant = variantId
      ? this.product()?.variants.find(v => v.id === variantId) ?? null
      : null;
    const isVariantPrimaryPhoto =
      !imageUrl || (matchedVariant !== null && matchedVariant.imageUrl === imageUrl);

    if (variantId && isVariantPrimaryPhoto) {
      const domain = encodeURIComponent(this.catalog.currentDomain());
      const proxyUrl = `/api/public/catalog/variant-photo/${variantId}?domain=${domain}`;
      try {
        return await this.loadUrlAsImage(proxyUrl, true);
      } catch {
        // fallback to direct imageUrl
      }
    }
    if (imageUrl) {
      return await this.loadUrlAsImage(imageUrl, true);
    }
    if (variantId) {
      const domain = encodeURIComponent(this.catalog.currentDomain());
      return await this.loadUrlAsImage(`/api/public/catalog/variant-photo/${variantId}?domain=${domain}`, true);
    }
    throw new Error('Base image unavailable');
  }

  private loadUrlAsImage(url: string, withCors: boolean): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (withCors) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });
  }

  protected isThumbnailActive(item: GalleryItem): boolean {
    return this.activeImage() === item.imageUrl;
  }

  protected isVariantActive(variant: PublicVariant): boolean {
    return this.selectedVariant()?.id === variant.id;
  }

  protected adjustQuantity(delta: number): void {
    this.quantity.update(q => Math.max(1, Math.min(1_000_000, q + delta)));
  }

  protected onQuantityInput(rawValue: unknown): void {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed < 1) {
      this.quantity.set(1);
      return;
    }
    this.quantity.set(Math.min(1_000_000, Math.floor(parsed)));
  }

  protected async addToQuoteCart(): Promise<void> {
    const prod = this.product();
    if (!prod || this.addingToCart()) {
      return;
    }
    if (this.pendingRecomposition) {
      this.addingToCart.set(true);
      try {
        await this.pendingRecomposition;
      } finally {
        this.addingToCart.set(false);
      }
    }
    const variant = this.selectedVariant();
    const baseInput = {
      productId: prod.id,
      variantId: variant?.id ?? null,
      reference: this.displayedReference(),
      name: prod.name,
      variantLabel: variant ? this.variantLabel(variant) : null,
      imageUrl: variant?.imageUrl || variant?.imageUrls?.[0] || this.activeImage(),
      quantity: this.quantity(),
      estimatedPrice: this.displayedPrice(),
    };

    const draft = this.draftCustomization();
    if (draft) {
      this.addingToCart.set(true);
      try {
        await this.cart.addCustomizedItem(baseInput, draft);
        this.clearDraftCustomization();
        this.addedFeedback.set(true);
      } finally {
        this.addingToCart.set(false);
      }
      return;
    }

    this.cart.addItem(baseInput);
    this.addedFeedback.set(true);
  }

  protected variantLabel(variant: PublicVariant): string {
    const parts = [variant.primaryColor, variant.secondaryColor, variant.size].filter(Boolean);
    if (parts.length > 0) {
      return parts.join(' / ');
    }
    return variant.name || variant.reference || `Opção #${variant.id}`;
  }
}
