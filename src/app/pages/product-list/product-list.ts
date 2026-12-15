import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest } from 'rxjs';
import { PublicCatalogService, PublicCategory, PublicProductCard } from '../../core/public-catalog.service';
import { MediaShowcase } from '../../shared/media-showcase/media-showcase';

@Component({
  selector: 'app-product-list-page',
  imports: [CurrencyPipe, FormsModule, RouterLink, MediaShowcase],
  templateUrl: './product-list.html',
  styleUrl: './product-list.scss',
})
export class ProductListPage implements OnInit {
  private readonly catalog = inject(PublicCatalogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly categories = signal<PublicCategory[]>([]);
  protected readonly items = signal<PublicProductCard[]>([]);
  protected readonly totalItems = signal(0);
  protected readonly page = signal(0);
  protected readonly size = 24;

  protected readonly selectedCategoryId = signal<number | null>(null);
  protected readonly query = signal('');

  protected readonly activeCategoryName = computed(() => {
    const id = this.selectedCategoryId();
    if (id === null) return null;
    return this.categories().find(cat => cat.id === id)?.name ?? 'Categoria';
  });

  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalItems() / this.size)));

  ngOnInit(): void {
    this.loadCategories();
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, queryParams]) => {
        const rawCat = params.get('id');
        const parsedCat = rawCat && /^\d+$/.test(rawCat) ? Number(rawCat) : null;
        this.selectedCategoryId.set(parsedCat);
        this.query.set(queryParams.get('q') ?? '');
        const rawPage = queryParams.get('page');
        this.page.set(rawPage && /^\d+$/.test(rawPage) ? Number(rawPage) : 0);
        this.loadProducts();
      });
  }

  private loadCategories(): void {
    this.catalog.home().subscribe({
      next: res => this.categories.set(res.categories),
      error: (err: HttpErrorResponse) => {
        if (err.status === 404) {
          this.catalog.markDomainUnavailable();
        }
      },
    });
  }

  protected loadProducts(): void {
    this.loading.set(true);
    this.error.set(false);
    this.catalog
      .products({
        categoryId: this.selectedCategoryId(),
        q: this.query(),
        page: this.page(),
        size: this.size,
      })
      .subscribe({
        next: res => {
          this.items.set(res.items);
          this.totalItems.set(res.totalItems);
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

  protected applySearch(): void {
    const q = this.query().trim();
    const catId = this.selectedCategoryId();
    const commands = catId !== null ? ['/categoria', catId] : ['/produtos'];
    this.router.navigate(commands, { queryParams: q ? { q } : {} });
  }

  protected goToPage(nextPage: number): void {
    if (nextPage < 0 || nextPage >= this.totalPages()) return;
    const catId = this.selectedCategoryId();
    const commands = catId !== null ? ['/categoria', catId] : ['/produtos'];
    const q = this.query().trim();
    this.router.navigate(commands, {
      queryParams: { ...(q ? { q } : {}), ...(nextPage > 0 ? { page: nextPage } : {}) },
    });
  }
}
