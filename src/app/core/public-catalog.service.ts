import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { tap } from 'rxjs';

export interface PublicCompany {
  name: string;
  logoUrl: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  tagline: string | null;
  businessHours: string | null;
  whatsapp: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
}

export interface PublicBanner {
  id: number;
  imageUrl: string;
  title: string | null;
  linkUrl: string | null;
}

export interface PublicCategory {
  id: number;
  name: string;
  imageUrl: string | null;
  previewImages?: string[];
  productCount: number;
}

export interface PublicProductCard {
  id: number;
  reference: string;
  name: string;
  categoryId: number | null;
  categoryName: string | null;
  imageUrl: string | null;
  previewImages?: string[];
  estimatedPrice: number | null;
}

export interface PublicVariant {
  id: number;
  reference: string | null;
  name: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  size: string | null;
  height: number | null;
  width: number | null;
  depth: number | null;
  weightGrams: number | null;
  imageUrl: string | null;
  imageUrls: string[];
  estimatedPrice: number | null;
}

export interface PublicProductDetail {
  id: number;
  reference: string;
  name: string;
  description: string | null;
  categoryId: number | null;
  categoryName: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  estimatedPrice: number | null;
  variants: PublicVariant[];
}

export interface PublicHomeResponse {
  company: PublicCompany;
  banners: PublicBanner[];
  categories: PublicCategory[];
  featuredProducts: PublicProductCard[];
}

export interface PublicProductsResponse {
  company: PublicCompany;
  items: PublicProductCard[];
  page: number;
  size: number;
  totalItems: number;
}

export interface PublicProductDetailResponse {
  company: PublicCompany;
  product: PublicProductDetail;
}

const DEFAULT_PRIMARY_COLOR = '#1E3A5F';
const DEFAULT_SECONDARY_COLOR = '#F59E0B';

@Injectable({ providedIn: 'root' })
export class PublicCatalogService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = '/api/public/catalog';

  readonly company = signal<PublicCompany | null>(null);
  readonly domainUnavailable = signal(false);

  currentDomain(): string {
    return window.location.hostname;
  }

  private headers(): HttpHeaders {
    return new HttpHeaders({ 'X-Catalog-Domain': this.currentDomain() });
  }

  applyCompany(company: PublicCompany): void {
    this.domainUnavailable.set(false);
    this.company.set(company);
    const color = company.primaryColor && /^#[0-9A-Fa-f]{6}$/.test(company.primaryColor)
      ? company.primaryColor
      : DEFAULT_PRIMARY_COLOR;
    const secondary = company.secondaryColor && /^#[0-9A-Fa-f]{6}$/.test(company.secondaryColor)
      ? company.secondaryColor
      : DEFAULT_SECONDARY_COLOR;
    document.documentElement.style.setProperty('--brand-primary', color);
    document.documentElement.style.setProperty('--brand-secondary', secondary);
    document.title = `${company.name} — Catálogo`;
  }

  markDomainUnavailable(): void {
    this.company.set(null);
    this.domainUnavailable.set(true);
    document.documentElement.style.setProperty('--brand-primary', DEFAULT_PRIMARY_COLOR);
    document.documentElement.style.setProperty('--brand-secondary', DEFAULT_SECONDARY_COLOR);
    document.title = 'Catálogo indisponível';
  }

  home() {
    return this.http
      .get<PublicHomeResponse>(`${this.apiBase}/home`, { headers: this.headers() })
      .pipe(tap(res => this.applyCompany(res.company)));
  }

  products(options: { categoryId?: number | null; q?: string | null; page?: number; size?: number }) {
    let params = new HttpParams()
      .set('page', String(options.page ?? 0))
      .set('size', String(options.size ?? 24));
    if (options.categoryId != null) {
      params = params.set('categoryId', String(options.categoryId));
    }
    if (options.q && options.q.trim()) {
      params = params.set('q', options.q.trim());
    }
    return this.http
      .get<PublicProductsResponse>(`${this.apiBase}/products`, { headers: this.headers(), params })
      .pipe(tap(res => this.applyCompany(res.company)));
  }

  productDetail(productId: number) {
    return this.http
      .get<PublicProductDetailResponse>(`${this.apiBase}/products/${productId}`, { headers: this.headers() })
      .pipe(tap(res => this.applyCompany(res.company)));
  }
}
