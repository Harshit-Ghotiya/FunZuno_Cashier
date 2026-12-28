type TauriInvoke = <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

const DISK_KEY_PATTERN = /^cafe_pos_[a-z0-9_]+$/;
const MAX_KEY_LENGTH = 128;
/** Small metadata/config keys are mirrored best-effort to localStorage without risking 5 MB quota errors. */
const MIRROR_MAX_VALUE_CHARS = 64 * 1024;

const memoryCache = new Map<string, string>();
let desktopModeActive = false;
let initFailed = false;
let initPromise: Promise<void> | null = null;

type PendingDiskOp = { kind: 'set'; value: string } | { kind: 'remove' };
const pendingOps = new Map<string, PendingDiskOp>();
let flushScheduled = false;
let flushChain: Promise<void> = Promise.resolve();

function getTauriInvoke(): TauriInvoke | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    __TAURI__?: { core?: { invoke?: TauriInvoke } };
    __TAURI_INTERNALS__?: { invoke?: TauriInvoke };
  };
  return w.__TAURI__?.core?.invoke ?? w.__TAURI_INTERNALS__?.invoke ?? null;
}

function getBrowserLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    // Locked-down iframe / WebView privacy settings
  }
  return null;
}

function isValidDiskKey(key: string): boolean {
  return key.length <= MAX_KEY_LENGTH && DISK_KEY_PATTERN.test(key);
}

function mirrorToLocalStorageBestEffort(key: string, value: string): void {
  const ls = getBrowserLocalStorage();
  if (!ls) return;
  try {
    if (value.length <= MIRROR_MAX_VALUE_CHARS) {
      ls.setItem(key, value);
    } else {
      // Remove oversized mirrors so multi-year order history never exhausts WebView2's 5 MB quota.
      ls.removeItem(key);
    }
  } catch {
    // QuotaExceededError in localStorage is harmless when PC disk store is active.
  }
}

function scheduleDiskFlush(): void {
  if (flushScheduled) return;
  flushScheduled = true;

  const enqueue =
    typeof queueMicrotask === 'function'
      ? queueMicrotask
      : (cb: () => void) => {
          void Promise.resolve().then(cb);
        };

  enqueue(() => {
    flushScheduled = false;
    if (pendingOps.size === 0) return;

    const invoke = getTauriInvoke();
    if (!invoke) {
      pendingOps.clear();
      return;
    }

    const batchEntries: Record<string, string> = {};
    const removeKeys: string[] = [];
    let setCount = 0;
    let singleKey = '';
    let singleVal = '';

    pendingOps.forEach((op, k) => {
      if (op.kind === 'set') {
        batchEntries[k] = op.value;
        singleKey = k;
        singleVal = op.value;
        setCount += 1;
      } else {
        removeKeys.push(k);
      }
    });
    pendingOps.clear();

    flushChain = flushChain
      .then(async () => {
        if (setCount === 1 && removeKeys.length === 0) {
          await invoke<void>('store_write_key', { key: singleKey, value: singleVal });
        } else if (setCount > 0) {
          await invoke<void>('store_write_batch', { entries: batchEntries });
        }
        for (const key of removeKeys) {
          await invoke<void>('store_remove_key', { key });
        }
      })
      .catch((err) => {
        console.error('[ZunoDesktopStore] Disk write failed:', err);
      });
  });
}

export function isDesktopStoreAvailable(): boolean {
  if (desktopModeActive) return true;
  if (initFailed) return false;
  return getTauriInvoke() !== null;
}

export async function initDesktopStore(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const invoke = getTauriInvoke();
    if (!invoke) {
      desktopModeActive = false;
      return;
    }

    try {
      const diskEntries = await invoke<Record<string, string>>('store_load_all');
      const diskKeys = Object.keys(diskEntries || {});

      if (diskKeys.length === 0) {
        // Seamless v0.1.1 -> v0.2.0 upgrade migration: copy existing cafe_pos_* keys from localStorage to disk.
        const ls = getBrowserLocalStorage();
        const migrated: Record<string, string> = {};
        if (ls) {
          for (let i = 0; i < ls.length; i++) {
            const k = ls.key(i);
            if (k && isValidDiskKey(k)) {
              const v = ls.getItem(k);
              if (v !== null) {
                migrated[k] = v;
              }
            }
          }
        }

        if (Object.keys(migrated).length > 0) {
          await invoke<void>('store_write_batch', { entries: migrated });
          memoryCache.clear();
          for (const [k, v] of Object.entries(migrated)) {
            memoryCache.set(k, v);
          }
        } else {
          memoryCache.clear();
        }
      } else {
        memoryCache.clear();
        for (const [k, v] of Object.entries(diskEntries)) {
          memoryCache.set(k, v);
          mirrorToLocalStorageBestEffort(k, v);
        }
      }

      desktopModeActive = true;
      initFailed = false;
    } catch (err) {
      console.error('[ZunoDesktopStore] Falling back to browser storage after init error:', err);
      desktopModeActive = false;
      initFailed = true;
    }
  })();

  return initPromise;
}

export function storeGetItem(key: string): string | null {
  if (desktopModeActive) {
    if (memoryCache.has(key)) {
      return memoryCache.get(key) ?? null;
    }
    if (!isValidDiskKey(key)) {
      return getBrowserLocalStorage()?.getItem(key) ?? null;
    }
    return null;
  }

  const ls = getBrowserLocalStorage();
  if (ls) {
    try {
      return ls.getItem(key);
    } catch {
      return memoryCache.get(key) ?? null;
    }
  }
  return memoryCache.get(key) ?? null;
}

export function storeSetItem(key: string, value: string): boolean {
  if (desktopModeActive) {
    memoryCache.set(key, value);
    mirrorToLocalStorageBestEffort(key, value);
    if (isValidDiskKey(key)) {
      pendingOps.set(key, { kind: 'set', value });
      scheduleDiskFlush();
    }
    return true;
  }

  const ls = getBrowserLocalStorage();
  if (ls) {
    try {
      ls.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  memoryCache.set(key, value);
  return true;
}

export function storeRemoveItem(key: string): void {
  if (desktopModeActive) {
    memoryCache.delete(key);
    try {
      getBrowserLocalStorage()?.removeItem(key);
    } catch {
      // Ignore browser mirror cleanup errors
    }
    if (isValidDiskKey(key)) {
      pendingOps.set(key, { kind: 'remove' });
      scheduleDiskFlush();
    }
    return;
  }

  const ls = getBrowserLocalStorage();
  if (ls) {
    try {
      ls.removeItem(key);
    } catch {
      // Ignore
    }
    return;
  }
  memoryCache.delete(key);
}

export function storeListKeys(prefix?: string): string[] {
  if (desktopModeActive) {
    const out: string[] = [];
    memoryCache.forEach((_val, k) => {
      if (!prefix || k.startsWith(prefix)) {
        out.push(k);
      }
    });
    out.sort();
    return out;
  }

  const ls = getBrowserLocalStorage();
  if (ls) {
    const out: string[] = [];
    try {
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k && (!prefix || k.startsWith(prefix))) {
          out.push(k);
        }
      }
    } catch {
      // Ignore
    }
    out.sort();
    return out;
  }

  const out: string[] = [];
  memoryCache.forEach((_val, k) => {
    if (!prefix || k.startsWith(prefix)) {
      out.push(k);
    }
  });
  out.sort();
  return out;
}

export async function saveDesktopExportFile(
  filename: string,
  content: string
): Promise<{ savedToDisk: boolean; path: string | null }> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return { savedToDisk: false, path: null };
  }
  try {
    const savedPath = await invoke<string>('store_save_export', {
      filename,
      content,
    });
    return { savedToDisk: true, path: savedPath };
  } catch (err) {
    console.error('[ZunoDesktopStore] Export file write failed:', err);
    return { savedToDisk: false, path: null };
  }
}

export async function saveDailyRollingBackup(
  dateKey: string,
  backupJson: string
): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await flushChain;
    await invoke<string>('store_save_rolling_backup', {
      dateKey,
      content: backupJson,
    });
  } catch (err) {
    console.warn('[ZunoDesktopStore] Daily rolling backup skipped:', err);
  }
}
