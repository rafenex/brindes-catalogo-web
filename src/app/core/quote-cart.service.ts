import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, from, switchMap, tap } from 'rxjs';
import { CustomizationStorageService, StoredCustomizationBlobs } from './customization-storage.service';
import { CustomizationElement, LogoTextItem, LogoTransform, ProductRotation, WhiteBgRemovalMode, normalizeProductRotation, resolveWhiteBgMode } from './logo-canvas.util';
import { PublicCatalogService } from './public-catalog.service';

export interface QuoteCartItemCustomization {
  id: string;
  logoFileName: string;
  posX: number;
  posY: number;
  scale: number;
  rotation: number;
  removeWhiteBg: boolean;
  whiteBgMode?: WhiteBgRemovalMode;
  customTexts?: LogoTextItem[];
  productRotation?: ProductRotation;
  productFlipH?: boolean;
  productFlipV?: boolean;
  customizationElements?: CustomizationElement[];
}

export interface QuoteCartItem {
  key: string;
  productId: number;
  variantId: number | null;
  reference: string;
  name: string;
  variantLabel: string | null;
  imageUrl: string | null;
  quantity: number;
  estimatedPrice: number | null;
  customization?: QuoteCartItemCustomization | null;
}

export interface SubmitQuotePayload {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerCompany?: string | null;
  customerDocument?: string | null;
  notes?: string | null;
}

export interface SubmitQuoteResponse {
  quoteId: number;
  protocol: string;
  receivedAt: string;
  itemsCount: number;
  estimatedTotal: number | null;
  hasConsultativeItems: boolean;
}

export interface CustomizationInput {
  logoBlob: Blob | null;
  logoFileName: string;
  composedBlob: Blob;
  transform: LogoTransform;
  removeWhiteBg: boolean;
  whiteBgMode?: WhiteBgRemovalMode;
  customTexts?: LogoTextItem[];
  productRotation?: ProductRotation;
  productFlipH?: boolean;
  productFlipV?: boolean;
  customizationElements?: CustomizationElement[];
  elementBlobs?: Record<string, Blob>;
}

@Injectable({ providedIn: 'root' })
export class QuoteCartService {
  private readonly http = inject(HttpClient);
  private readonly catalog = inject(PublicCatalogService);
  private readonly customizationStorage = inject(CustomizationStorageService);
  private readonly storageKey = `brindes_quote_cart::${this.catalog.currentDomain().toLowerCase()}`;

  readonly items = signal<QuoteCartItem[]>(this.readFromStorage());
  readonly previewUrls = signal<Record<string, string>>({});

  readonly itemsCount = computed(() => this.items().length);

  readonly totalUnits = computed(() =>
    this.items().reduce((acc, item) => acc + item.quantity, 0)
  );

  readonly estimatedSubtotal = computed(() => {
    let sum = 0;
    let hasPriced = false;
    for (const item of this.items()) {
      if (item.estimatedPrice !== null && item.estimatedPrice !== undefined) {
        hasPriced = true;
        sum += item.estimatedPrice * item.quantity;
      }
    }
    return hasPriced ? sum : null;
  });

  readonly hasConsultativeItems = computed(() =>
    this.items().some(item => item.estimatedPrice === null || item.estimatedPrice === undefined)
  );

  constructor() {
    void this.hydratePreviews();
  }

  async hydratePreviews(): Promise<void> {
    const currentItems = this.items();
    const existing = this.previewUrls();
    const nextUrls: Record<string, string> = { ...existing };
    let changed = false;

    for (const item of currentItems) {
      const custId = item.customization?.id;
      if (!custId || nextUrls[custId]) {
        continue;
      }
      const stored = await this.customizationStorage.get(custId);
      if (stored?.composedBlob) {
        nextUrls[custId] = URL.createObjectURL(stored.composedBlob);
        changed = true;
      }
    }
    if (changed) {
      this.previewUrls.set(nextUrls);
    }
  }

  previewUrlFor(item: QuoteCartItem): string | null {
    const custId = item.customization?.id;
    if (custId) {
      const url = this.previewUrls()[custId];
      if (url) {
        return url;
      }
    }
    return item.imageUrl;
  }

  addItem(input: Omit<QuoteCartItem, 'key' | 'customization'>): void {
    const qty = Math.max(1, Math.floor(input.quantity || 1));
    const key = `${input.productId}:${input.variantId ?? 'base'}`;
    this.items.update(current => {
      const existing = current.find(item => item.key === key && !item.customization);
      const next = existing
        ? current.map(item =>
            item.key === key
              ? {
                  ...item,
                  quantity: item.quantity + qty,
                  estimatedPrice: input.estimatedPrice,
                  imageUrl: input.imageUrl ?? item.imageUrl,
                }
              : item
          )
        : [...current, { ...input, key, quantity: qty, customization: null }];
      this.writeToStorage(next);
      return next;
    });
  }

  async addCustomizedItem(
    input: Omit<QuoteCartItem, 'key' | 'customization'>,
    customization: CustomizationInput,
  ): Promise<void> {
    const qty = Math.max(1, Math.floor(input.quantity || 1));
    const custId = this.generateCustomizationId();
    await this.customizationStorage.save(
      custId,
      customization.logoBlob,
      customization.logoFileName,
      customization.composedBlob,
      customization.elementBlobs,
    );
    this.setPreviewUrl(custId, customization.composedBlob);

    const key = `custom:${custId}`;
    const newItem: QuoteCartItem = {
      ...input,
      key,
      quantity: qty,
      customization: {
        id: custId,
        logoFileName: customization.logoFileName,
        posX: customization.transform.posX,
        posY: customization.transform.posY,
        scale: customization.transform.scale,
        rotation: customization.transform.rotation,
        removeWhiteBg: customization.removeWhiteBg,
        whiteBgMode: resolveWhiteBgMode(customization.whiteBgMode, customization.removeWhiteBg),
        customTexts: customization.customTexts ?? [],
        productRotation: normalizeProductRotation(customization.productRotation),
        productFlipH: Boolean(customization.productFlipH),
        productFlipV: Boolean(customization.productFlipV),
        customizationElements: customization.customizationElements ?? [],
      },
    };
    this.items.update(current => {
      const next = [...current, newItem];
      this.writeToStorage(next);
      return next;
    });
  }

  async getStoredBlobs(customizationId: string): Promise<StoredCustomizationBlobs | null> {
    return this.customizationStorage.get(customizationId);
  }

  async updateItemCustomization(itemKey: string, customization: CustomizationInput): Promise<void> {
    const target = this.items().find(i => i.key === itemKey);
    if (!target) {
      return;
    }
    const custId = target.customization?.id ?? this.generateCustomizationId();
    await this.customizationStorage.save(
      custId,
      customization.logoBlob,
      customization.logoFileName,
      customization.composedBlob,
      customization.elementBlobs,
    );
    this.setPreviewUrl(custId, customization.composedBlob);

    const newKey = target.customization ? target.key : `custom:${custId}`;
    this.items.update(current => {
      const next = current.map(item =>
        item.key === itemKey
          ? {
              ...item,
              key: newKey,
              customization: {
                id: custId,
                logoFileName: customization.logoFileName,
                posX: customization.transform.posX,
                posY: customization.transform.posY,
                scale: customization.transform.scale,
                rotation: customization.transform.rotation,
                removeWhiteBg: customization.removeWhiteBg,
                whiteBgMode: resolveWhiteBgMode(customization.whiteBgMode, customization.removeWhiteBg),
                customTexts: customization.customTexts ?? [],
                productRotation: normalizeProductRotation(customization.productRotation),
                productFlipH: Boolean(customization.productFlipH),
                productFlipV: Boolean(customization.productFlipV),
                customizationElements: customization.customizationElements ?? [],
              },
            }
          : item
      );
      this.writeToStorage(next);
      return next;
    });
  }

  async removeItemCustomization(itemKey: string): Promise<void> {
    const target = this.items().find(i => i.key === itemKey);
    if (!target?.customization) {
      return;
    }
    const custId = target.customization.id;
    await this.customizationStorage.delete(custId);
    this.revokePreviewUrl(custId);

    const baseKey = `${target.productId}:${target.variantId ?? 'base'}`;
    this.items.update(current => {
      const existingBase = current.find(i => i.key === baseKey && !i.customization);
      let next: QuoteCartItem[];
      if (existingBase) {
        next = current
          .filter(i => i.key !== itemKey)
          .map(i => (i.key === baseKey ? { ...i, quantity: i.quantity + target.quantity } : i));
      } else {
        next = current.map(i =>
          i.key === itemKey ? { ...i, key: baseKey, customization: null } : i
        );
      }
      this.writeToStorage(next);
      return next;
    });
  }

  updateQuantity(key: string, quantity: number): void {
    const qty = Math.max(1, Math.min(1_000_000, Math.floor(quantity || 1)));
    this.items.update(current => {
      const next = current.map(item => (item.key === key ? { ...item, quantity: qty } : item));
      this.writeToStorage(next);
      return next;
    });
  }

  removeItem(key: string): void {
    const target = this.items().find(i => i.key === key);
    if (target?.customization?.id) {
      void this.customizationStorage.delete(target.customization.id);
      this.revokePreviewUrl(target.customization.id);
    }
    this.items.update(current => {
      const next = current.filter(item => item.key !== key);
      this.writeToStorage(next);
      return next;
    });
  }

  clear(): void {
    const urls = this.previewUrls();
    for (const url of Object.values(urls)) {
      URL.revokeObjectURL(url);
    }
    this.previewUrls.set({});
    this.items.set([]);
    this.writeToStorage([]);
    void this.customizationStorage.clearDomain();
  }

  submit(payload: SubmitQuotePayload): Observable<SubmitQuoteResponse> {
    const headers = new HttpHeaders({ 'X-Catalog-Domain': this.catalog.currentDomain() });
    const currentItems = this.items();
    const hasAnyCustomized = currentItems.some(item => Boolean(item.customization));

    const requestPayload = {
      customerName: payload.customerName.trim(),
      customerEmail: payload.customerEmail.trim(),
      customerPhone: payload.customerPhone.trim(),
      customerCompany: payload.customerCompany?.trim() || null,
      customerDocument: payload.customerDocument?.trim() || null,
      notes: payload.notes?.trim() || null,
      items: currentItems.map(item => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
        customization: item.customization
          ? {
              logoPosX: item.customization.posX,
              logoPosY: item.customization.posY,
              logoScale: item.customization.scale,
              logoRotation: item.customization.rotation,
              logoRemoveWhiteBg: item.customization.removeWhiteBg,
              logoWhiteBgMode: resolveWhiteBgMode(item.customization.whiteBgMode, item.customization.removeWhiteBg),
              customTexts: item.customization.customTexts ?? [],
              productRotation: normalizeProductRotation(item.customization.productRotation),
              customizationElements: item.customization.customizationElements ?? [],
            }
          : null,
      })),
    };

    if (!hasAnyCustomized) {
      return this.http
        .post<SubmitQuoteResponse>('/api/public/catalog/quotes', requestPayload, { headers })
        .pipe(tap(() => this.clear()));
    }

    return from(this.buildMultipartFormData(requestPayload, currentItems)).pipe(
      switchMap(formData =>
        this.http.post<SubmitQuoteResponse>('/api/public/catalog/quotes', formData, { headers })
      ),
      tap(() => this.clear()),
    );
  }

  private async buildMultipartFormData(requestPayload: unknown, currentItems: QuoteCartItem[]): Promise<FormData> {
    const formData = new FormData();
    formData.append('payload', JSON.stringify(requestPayload));

    for (let idx = 0; idx < currentItems.length; idx++) {
      const cust = currentItems[idx].customization;
      if (!cust) {
        continue;
      }
      const stored = await this.customizationStorage.get(cust.id);
      if (!stored?.composedBlob) {
        throw new Error(
          `A personalização do item "${currentItems[idx].name}" não pôde ser recuperada. Edite ou reaplique antes de enviar.`
        );
      }
      const elements = cust.customizationElements ?? [];
      const imageElements = elements.filter(el => el.type === 'IMAGE');
      if (imageElements.length > 0) {
        for (const el of imageElements) {
          const blob = stored.elementBlobs?.[el.id] ?? (imageElements.length === 1 ? stored.logoBlob : null);
          if (!blob) {
            throw new Error(
              `Uma das imagens da personalização do item "${currentItems[idx].name}" não pôde ser recuperada. Edite ou reaplique antes de enviar.`
            );
          }
          formData.append(`elementImage_${idx}_${el.id}`, blob, el.fileName || 'imagem.png');
        }
      } else if (stored.logoBlob) {
        formData.append(`logo_${idx}`, stored.logoBlob, stored.logoFileName || 'logo.png');
      }
      formData.append(`composed_${idx}`, stored.composedBlob, `previa-${idx}.png`);
    }

    return formData;
  }

  private setPreviewUrl(custId: string, blob: Blob): void {
    const prev = this.previewUrls()[custId];
    if (prev) {
      URL.revokeObjectURL(prev);
    }
    const url = URL.createObjectURL(blob);
    this.previewUrls.update(map => ({ ...map, [custId]: url }));
  }

  private revokePreviewUrl(custId: string): void {
    const prev = this.previewUrls()[custId];
    if (prev) {
      URL.revokeObjectURL(prev);
    }
    this.previewUrls.update(map => {
      const copy = { ...map };
      delete copy[custId];
      return copy;
    });
  }

  private generateCustomizationId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private readFromStorage(): QuoteCartItem[] {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeToStorage(items: QuoteCartItem[]): void {
    try {
      if (items.length === 0) {
        localStorage.removeItem(this.storageKey);
      } else {
        localStorage.setItem(this.storageKey, JSON.stringify(items));
      }
    } catch {
      // Ignore storage quota errors
    }
  }
}
