import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PublicBanner, PublicCatalogService, PublicCategory, PublicCompany, PublicProductCard } from '../../core/public-catalog.service';
import { MediaShowcase } from '../../shared/media-showcase/media-showcase';

@Component({
  selector: 'app-home-page',
  imports: [CurrencyPipe, FormsModule, RouterLink, MediaShowcase],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomePage implements OnInit {
  private readonly catalog = inject(PublicCatalogService);
  private readonly router = inject(Router);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly company = signal<PublicCompany | null>(null);
  protected readonly banners = signal<PublicBanner[]>([]);
  protected readonly activeBannerIndex = signal(0);
  protected readonly categories = signal<PublicCategory[]>([]);
  protected readonly featured = signal<PublicProductCard[]>([]);
  protected readonly query = signal('');

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.catalog.home().subscribe({
      next: res => {
        this.company.set(res.company);
        this.banners.set(res.banners ?? []);
        this.activeBannerIndex.set(0);
        this.categories.set(res.categories);
        this.featured.set(res.featuredProducts);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        if (err.status === 404) {
          this.catalog.markDomainUnavailable();
          return;
        }
        this.error.set(true);
      },
    });
  }

  protected search(): void {
    const q = this.query().trim();
    this.router.navigate(['/produtos'], { queryParams: q ? { q } : {} });
  }

  protected prevBanner(): void {
    const len = this.banners().length;
    if (len <= 1) return;
    this.activeBannerIndex.update(i => (i - 1 + len) % len);
  }

  protected nextBanner(): void {
    const len = this.banners().length;
    if (len <= 1) return;
    this.activeBannerIndex.update(i => (i + 1) % len);
  }

  protected isInternalLink(link: string | null | undefined): boolean {
    return Boolean(link && link.startsWith('/'));
  }
}
