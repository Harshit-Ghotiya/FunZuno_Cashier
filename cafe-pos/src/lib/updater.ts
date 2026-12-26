declare const __CAFE_POS_VERSION__: string | undefined;

export const APP_FALLBACK_VERSION =
  typeof __CAFE_POS_VERSION__ === 'string' && __CAFE_POS_VERSION__.trim()
    ? __CAFE_POS_VERSION__.trim()
    : '0.1.0';

export interface AppRuntimeInfo {
  platform: string;
  arch: string;
  version: string;
  isDebug: boolean;
}

export interface UpdateCheckResult {
  available: boolean;
  currentVersion: string;
  version: string | null;
  date: string | null;
  body: string | null;
}

export interface UpdateProgressEvent {
  stage: 'downloading' | 'installing' | 'restarting' | string;
  downloaded: number;
  total: number | null;
  percent: number | null;
}

type TauriInvoke = <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type TauriUnlisten = () => void;
type TauriListen = <T = unknown>(
  event: string,
  handler: (event: { payload: T }) => void
) => Promise<TauriUnlisten>;

interface TauriGlobal {
  __TAURI__?: {
    core?: { invoke?: TauriInvoke };
    event?: { listen?: TauriListen };
  };
  __TAURI_INTERNALS__?: {
    invoke?: TauriInvoke;
  };
}

function getTauriInvoke(): TauriInvoke | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as TauriGlobal;
  return w.__TAURI__?.core?.invoke ?? w.__TAURI_INTERNALS__?.invoke ?? null;
}

function getTauriListen(): TauriListen | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as TauriGlobal;
  return w.__TAURI__?.event?.listen ?? null;
}

export function isDesktopUpdaterAvailable(): boolean {
  return getTauriInvoke() !== null;
}

export async function getAppRuntimeInfo(): Promise<AppRuntimeInfo | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke<AppRuntimeInfo>('app_runtime_info');
  } catch {
    return null;
  }
}

export async function checkForCafeUpdate(): Promise<UpdateCheckResult> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    throw new Error(
      'In-app signed updates require the installed Cafe POS desktop app.'
    );
  }
  return invoke<UpdateCheckResult>('app_check_update');
}

export async function installCafeUpdate(
  backupJson: string,
  onProgress?: (event: UpdateProgressEvent) => void
): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    throw new Error(
      'In-app signed updates require the installed Cafe POS desktop app.'
    );
  }

  let unlisten: TauriUnlisten | null = null;
  const listen = getTauriListen();
  if (listen && onProgress) {
    try {
      unlisten = await listen<UpdateProgressEvent>('cafe-pos://update-progress', (ev) => {
        if (ev?.payload) {
          onProgress(ev.payload);
        }
      });
    } catch {
      unlisten = null;
    }
  }

  try {
    await invoke<void>('app_install_update', { backupJson });
  } finally {
    if (unlisten) {
      unlisten();
    }
  }
}
