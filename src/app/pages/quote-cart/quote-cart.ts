import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PublicLogoEditor, PublicLogoEditorResult } from '../../components/public-logo-editor/public-logo-editor';
import { CustomizationElement, LogoTextItem, LogoTransform, ProductRotation, WhiteBgRemovalMode, normalizeProductRotation, resolveWhiteBgMode } from '../../core/logo-canvas.util';
import { PublicCatalogService } from '../../core/public-catalog.service';
import { QuoteCartItem, QuoteCartService, SubmitQuoteResponse } from '../../core/quote-cart.service';

@Component({
  selector: 'app-quote-cart-page',
  imports: [CurrencyPipe, FormsModule, RouterLink, PublicLogoEditor],
  templateUrl: './quote-cart.html',
  styleUrl: './quote-cart.scss',
})
export class QuoteCartPage implements OnInit {
  protected readonly catalog = inject(PublicCatalogService);
  protected readonly cart = inject(QuoteCartService);

  protected customerName = '';
  protected customerPhone = '';
  protected customerEmail = '';
  protected customerCompany = '';
  protected customerDocument = '';
  protected notes = '';

  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly submitted = signal<SubmitQuoteResponse | null>(null);

  protected readonly editingItem = signal<QuoteCartItem | null>(null);
  protected readonly editingLogoBlob = signal<Blob | null>(null);
  protected readonly editingLogoFileName = signal<string | null>(null);
  protected readonly editingTransform = signal<LogoTransform | null>(null);
  protected readonly editingRemoveWhiteBg = signal(false);
  protected readonly editingWhiteBgMode = signal<WhiteBgRemovalMode>('NONE');
  protected readonly editingCustomTexts = signal<LogoTextItem[]>([]);
  protected readonly editingProductRotation = signal<ProductRotation>(0);
  protected readonly editingProductFlipH = signal(false);
  protected readonly editingProductFlipV = signal(false);
  protected readonly editingCustomizationElements = signal<CustomizationElement[]>([]);
  protected readonly editingElementBlobs = signal<Record<string, Blob>>({});

  ngOnInit(): void {
    void this.cart.hydratePreviews();
    if (!this.catalog.company()) {
      this.catalog.home().subscribe({
        error: (err: HttpErrorResponse) => {
          if (err.status === 404) {
            this.catalog.markDomainUnavailable();
          }
        },
      });
    }
  }

  protected adjustQuantity(item: QuoteCartItem, delta: number): void {
    this.cart.updateQuantity(item.key, item.quantity + delta);
  }

  protected onQuantityInput(item: QuoteCartItem, rawValue: unknown): void {
    const parsed = Number(rawValue);
    this.cart.updateQuantity(item.key, Number.isFinite(parsed) && parsed >= 1 ? parsed : 1);
  }

  protected removeItem(key: string): void {
    this.cart.removeItem(key);
  }

  protected async openEditCustomization(item: QuoteCartItem): Promise<void> {
    this.editingLogoBlob.set(null);
    this.editingLogoFileName.set(null);
    this.editingTransform.set(null);
    this.editingRemoveWhiteBg.set(false);
    this.editingWhiteBgMode.set('NONE');
    this.editingCustomTexts.set([]);
    this.editingProductRotation.set(0);
    this.editingProductFlipH.set(false);
    this.editingProductFlipV.set(false);
    this.editingCustomizationElements.set([]);
    this.editingElementBlobs.set({});

    if (item.customization) {
      const stored = await this.cart.getStoredBlobs(item.customization.id);
      this.editingLogoBlob.set(stored?.logoBlob ?? null);
      this.editingLogoFileName.set(stored?.logoFileName ?? item.customization.logoFileName ?? null);
      this.editingTransform.set({
        posX: item.customization.posX,
        posY: item.customization.posY,
        scale: item.customization.scale,
        rotation: item.customization.rotation,
      });
      const mode = resolveWhiteBgMode(item.customization.whiteBgMode, item.customization.removeWhiteBg);
      this.editingRemoveWhiteBg.set(mode !== 'NONE');
      this.editingWhiteBgMode.set(mode);
      this.editingCustomTexts.set((item.customization.customTexts ?? []).map(t => ({ ...t })));
      this.editingProductRotation.set(normalizeProductRotation(item.customization.productRotation));
      this.editingProductFlipH.set(Boolean(item.customization.productFlipH));
      this.editingProductFlipV.set(Boolean(item.customization.productFlipV));
      this.editingCustomizationElements.set(
        (item.customization.customizationElements ?? []).map(el => ({ ...el }))
      );
      this.editingElementBlobs.set(stored?.elementBlobs ? { ...stored.elementBlobs } : {});
    }

    this.editingItem.set(item);
  }

  protected closeEditor(): void {
    this.editingItem.set(null);
  }

  protected async onEditorConfirmed(result: PublicLogoEditorResult): Promise<void> {
    const item = this.editingItem();
    this.editingItem.set(null);
    if (!item) {
      return;
    }
    await this.cart.updateItemCustomization(item.key, result);
  }

  protected async onEditorRemoved(): Promise<void> {
    const item = this.editingItem();
    this.editingItem.set(null);
    if (!item) {
      return;
    }
    await this.cart.removeItemCustomization(item.key);
  }

  protected async removeCustomization(item: QuoteCartItem): Promise<void> {
    await this.cart.removeItemCustomization(item.key);
  }

  protected lineSubtotal(item: QuoteCartItem): number | null {
    if (item.estimatedPrice === null || item.estimatedPrice === undefined) {
      return null;
    }
    return item.estimatedPrice * item.quantity;
  }

  protected submitQuote(): void {
    if (this.submitting() || this.cart.items().length === 0) {
      return;
    }

    const name = this.customerName.trim();
    const phone = this.customerPhone.trim();
    const email = this.customerEmail.trim();

    if (!name) {
      this.errorMessage.set('Informe seu nome para enviar a solicitação.');
      return;
    }
    if (!phone) {
      this.errorMessage.set('Informe seu telefone ou WhatsApp para contato.');
      return;
    }
    if (!email || !email.includes('@')) {
      this.errorMessage.set('Informe um e-mail válido para receber o retorno.');
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    this.cart
      .submit({
        customerName: name,
        customerPhone: phone,
        customerEmail: email,
        customerCompany: this.customerCompany.trim() || null,
        customerDocument: this.customerDocument.trim() || null,
        notes: this.notes.trim() || null,
      })
      .subscribe({
        next: res => {
          this.submitting.set(false);
          this.submitted.set(res);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          if (err instanceof HttpErrorResponse) {
            if (err.status === 404) {
              const msg = String(err.error?.messages?.[0] ?? '');
              if (msg.toLowerCase().includes('domínio')) {
                this.catalog.markDomainUnavailable();
                return;
              }
            }
            const serverMsg =
              err.error?.messages?.[0] ||
              err.error?.message ||
              'Não foi possível enviar sua solicitação agora. Seu carrinho foi preservado para uma nova tentativa.';
            this.errorMessage.set(String(serverMsg));
            return;
          }
          if (err instanceof Error && err.message) {
            this.errorMessage.set(err.message);
            return;
          }
          this.errorMessage.set('Não foi possível enviar sua solicitação agora. Seu carrinho foi preservado.');
        },
      });
  }
}
