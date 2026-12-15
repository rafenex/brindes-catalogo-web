import { Routes } from '@angular/router';
import { HomePage } from './pages/home/home';
import { ProductListPage } from './pages/product-list/product-list';
import { ProductDetailPage } from './pages/product-detail/product-detail';
import { QuoteCartPage } from './pages/quote-cart/quote-cart';

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: HomePage },
  { path: 'categoria/:id', component: ProductListPage },
  { path: 'produtos', component: ProductListPage },
  { path: 'produto/:id', component: ProductDetailPage },
  { path: 'meu-orcamento', component: QuoteCartPage },
  { path: '**', redirectTo: '' },
];
