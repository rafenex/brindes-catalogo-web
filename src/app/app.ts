import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { PublicCatalogService } from './core/public-catalog.service';
import { QuoteCartService } from './core/quote-cart.service';

@Component({
  selector: 'app-root',
  imports: [FormsModule, RouterLink, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly catalog = inject(PublicCatalogService);
  protected readonly cart = inject(QuoteCartService);
  private readonly router = inject(Router);
  protected readonly searchTerm = signal('');

  protected submitSearch(): void {
    const q = this.searchTerm().trim();
    this.router.navigate(['/produtos'], { queryParams: q ? { q } : {} });
  }

  protected initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(part => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  protected whatsappHref(raw: string | null | undefined): string | null {
    const digits = (raw ?? '').replace(/\D+/g, '');
    if (!digits) return null;
    const withCountry = digits.length <= 11 ? `55${digits}` : digits;
    return `https://wa.me/${withCountry}`;
  }
}
