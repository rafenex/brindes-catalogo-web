import { Injectable, inject } from '@angular/core';
import { PublicCatalogService } from './public-catalog.service';

export interface StoredCustomizationBlobs {
  key: string;
  domain: string;
  logoBlob: Blob | null;
  logoFileName: string;
  composedBlob: Blob;
  elementBlobs?: Record<string, Blob>;
  updatedAt: number;
}

const DB_NAME = 'brindes_quote_customizations_v1';
const STORE_NAME = 'customizations';

@Injectable({ providedIn: 'root' })
export class CustomizationStorageService {
  private readonly catalog = inject(PublicCatalogService);
  private dbPromise: Promise<IDBDatabase> | null = null;

  private domainKey(id: string): string {
    return `${this.catalog.currentDomain().toLowerCase()}::${id}`;
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) {
      return this.dbPromise;
    }
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('domain', 'domain', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB indisponível'));
    });
    return this.dbPromise;
  }

  async save(
    id: string,
    logoBlob: Blob | null,
    logoFileName: string,
    composedBlob: Blob,
    elementBlobs?: Record<string, Blob>,
  ): Promise<void> {
    const db = await this.openDb();
    const domain = this.catalog.currentDomain().toLowerCase();
    const record: StoredCustomizationBlobs = {
      key: this.domainKey(id),
      domain,
      logoBlob,
      logoFileName,
      composedBlob,
      elementBlobs: elementBlobs ?? {},
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async get(id: string): Promise<StoredCustomizationBlobs | null> {
    try {
      const db = await this.openDb();
      const key = this.domainKey(id);
      return await new Promise<StoredCustomizationBlobs | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve((req.result as StoredCustomizationBlobs | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async delete(id: string): Promise<void> {
    try {
      const db = await this.openDb();
      const key = this.domainKey(id);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Best-effort cleanup
    }
  }

  async clearDomain(): Promise<void> {
    try {
      const db = await this.openDb();
      const domain = this.catalog.currentDomain().toLowerCase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const index = store.index('domain');
        const req = index.openCursor(IDBKeyRange.only(domain));
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Best-effort cleanup
    }
  }
}
