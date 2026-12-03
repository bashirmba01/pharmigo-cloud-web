/**
 * IndexedDB Storage Service for Pharmigo Cloud ERP
 * Provides high-capacity asynchronous persistence for large-scale datasets (30,000+ products,
 * historical sales archives, and batch records) bypassing browser localStorage quota limits (~5-10MB).
 */

import { getTenantDomain, isLocalDevOrElectron } from '../utils/apiConfig.ts';

function resolveIdbName(): string {
  if (typeof window === 'undefined' || isLocalDevOrElectron()) {
    return 'PharmigoEnterpriseDB';
  }
  const safeTenant = getTenantDomain().replace(/[^a-z0-9._-]/g, '_');
  return `PharmigoEnterpriseDB_${safeTenant}`;
}

const DB_NAME = resolveIdbName();
const DB_VERSION = 1;
const STORE_NAME = 'app_keyval_store';

class IndexedDbService {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        return reject(new Error('IndexedDB not supported in this environment'));
      }

      const req = window.indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = (evt) => {
        const db = (evt.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      req.onsuccess = () => {
        resolve(req.result);
      };

      req.onerror = () => {
        console.error('Failed to open IndexedDB:', req.error);
        reject(req.error);
      };
    });

    return this.dbPromise;
  }

  /**
   * Get an item by key from IndexedDB
   */
  async get<T>(key: string, defaultVal: T): Promise<T> {
    try {
      const db = await this.getDB();
      return new Promise<T>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);

        req.onsuccess = () => {
          if (req.result !== undefined && req.result !== null) {
            resolve(req.result as T);
          } else {
            resolve(defaultVal);
          }
        };

        req.onerror = () => {
          console.warn(`IndexedDB read failed for key "${key}", using fallback`);
          resolve(defaultVal);
        };
      });
    } catch {
      return defaultVal;
    }
  }

  /**
   * Save an item by key into IndexedDB
   */
  async set<T>(key: string, value: T): Promise<boolean> {
    try {
      const db = await this.getDB();
      return new Promise<boolean>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);

        req.onsuccess = () => resolve(true);
        req.onerror = (err) => {
          console.error(`IndexedDB write failed for key "${key}":`, err);
          resolve(false);
        };
      });
    } catch (e) {
      console.error('IndexedDB write error:', e);
      return false;
    }
  }

  /**
   * Delete an item by key
   */
  async delete(key: string): Promise<boolean> {
    try {
      const db = await this.getDB();
      return new Promise<boolean>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(key);

        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  }

  /**
   * Clear entire storage
   */
  async clear(): Promise<boolean> {
    try {
      const db = await this.getDB();
      return new Promise<boolean>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.clear();

        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  }
}

export const idb = new IndexedDbService();
