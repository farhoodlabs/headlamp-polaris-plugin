import '@testing-library/jest-dom';

// Newer versions of Node define their own `localStorage` global, which hides the one
// from jsdom. It is undefined (Node 25+) or lacks its methods (some older versions)
// unless Node is started with a storage file, so replace it whenever it can't be used.
if (typeof globalThis.localStorage?.getItem !== 'function') {
  const store = new Map<string, string>();

  const storage = {
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    clear(): void {
      store.clear();
    },
    get length(): number {
      return store.size;
    },
    key(index: number): string | null {
      return [...store.keys()][index] ?? null;
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    writable: true,
    configurable: true,
  });

  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'localStorage', {
      value: storage,
      writable: true,
      configurable: true,
    });
  }
}
