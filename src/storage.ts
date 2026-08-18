export interface StorageAdapter {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/**
 * Default in a browser: wraps window.localStorage.
 */
export class LocalStorageAdapter implements StorageAdapter {
  get(key: string): string | null {
    return window.localStorage.getItem(key);
  }
  set(key: string, value: string): void {
    window.localStorage.setItem(key, value);
  }
  remove(key: string): void {
    window.localStorage.removeItem(key);
  }
}

/**
 * Fallback for non-browser environments (Node scripts, SSR, tests) —
 * in-memory only, does NOT persist across process restarts. If the
 * SDK is used server-side for anything beyond a one-off script, pass
 * a real StorageAdapter explicitly instead of relying on this default.
 */
export class MemoryStorageAdapter implements StorageAdapter {
  private store = new Map<string, string>();
  get(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  set(key: string, value: string): void {
    this.store.set(key, value);
  }
  remove(key: string): void {
    this.store.delete(key);
  }
}

export function defaultStorageAdapter(): StorageAdapter {
  if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
    return new LocalStorageAdapter();
  }
  return new MemoryStorageAdapter();
}
