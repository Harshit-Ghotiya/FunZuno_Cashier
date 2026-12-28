import { useCallback, useEffect, useState } from 'react';
import { buildLocalStorageBackupPayload } from '../storage';
import {
  APP_FALLBACK_VERSION,
  checkForCafeUpdate,
  getAppRuntimeInfo,
  installCafeUpdate,
  isDesktopUpdaterAvailable,
  UpdateCheckResult,
  UpdateProgressEvent,
} from '../lib/updater';

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'restarting'
  | 'error';

export interface AppUpdaterController {
  isDesktop: boolean;
  currentVersion: string;
  status: UpdaterStatus;
  badgeLabel: string;
  badgeTone: 'neutral' | 'info' | 'ok' | 'warn' | 'danger';
  statusMessage: string;
  pendingUpdate: UpdateCheckResult | null;
  progress: UpdateProgressEvent | null;
  isBusy: boolean;
  checkForUpdates: () => Promise<void>;
  installUpdate: () => Promise<void>;
}

const DEFAULT_DESKTOP_MESSAGE =
  'Manual-only updates: connect to Wi-Fi/internet when ready and click Check for Updates. Your orders, shifts, customers, tables, and printer settings stay untouched, an automatic pre-update safety backup is saved first, and updated menu items & dish photos sync automatically after restart.';

const DEFAULT_BROWSER_MESSAGE =
  'Signed GitHub Releases updates run inside the installed Zuno Star Cafe POS desktop app. In browser mode, you can still use Re-sync Bundled Menu below to refresh menu items and dish photos.';

export function useAppUpdater(
  onShowToast: (msg: string, type?: 'success' | 'warning' | 'error' | 'info') => void
): AppUpdaterController {
  const isDesktop = isDesktopUpdaterAvailable();
  const [currentVersion, setCurrentVersion] = useState<string>(APP_FALLBACK_VERSION);
  const [status, setStatus] = useState<UpdaterStatus>('idle');
  const [pendingUpdate, setPendingUpdate] = useState<UpdateCheckResult | null>(null);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(
    isDesktop ? DEFAULT_DESKTOP_MESSAGE : DEFAULT_BROWSER_MESSAGE
  );

  useEffect(() => {
    if (!isDesktop) return;
    let active = true;
    void getAppRuntimeInfo().then((info) => {
      if (active && info?.version) {
        setCurrentVersion(info.version);
      }
    });
    return () => {
      active = false;
    };
  }, [isDesktop]);

  const isBusy =
    status === 'checking' ||
    status === 'downloading' ||
    status === 'installing' ||
    status === 'restarting';

  const checkForUpdates = useCallback(async () => {
    if (!isDesktop || isBusy) return;
    setStatus('checking');
    setProgress(null);
    setStatusMessage('Checking GitHub Releases for a signed Zuno Star Cafe POS update...');

    try {
      const res = await checkForCafeUpdate();
      if (res.currentVersion) {
        setCurrentVersion(res.currentVersion);
      }
      if (res.available && res.version) {
        setPendingUpdate(res);
        setStatus('available');
        setStatusMessage(
          `Signed update v${res.version} found (installed: v${res.currentVersion || currentVersion}). Click Download & Install Update when the counter is idle.`
        );
        onShowToast(
          `Zuno Star Cafe POS v${res.version} is available! Click Download & Install Update to apply.`,
          'success'
        );
      } else {
        setPendingUpdate(null);
        setStatus('up_to_date');
        const ver = res.currentVersion || currentVersion;
        setStatusMessage(`Zuno Star Cafe POS is already on the latest release (v${ver}).`);
        onShowToast('Zuno Star Cafe POS is already on the latest version.', 'info');
      }
    } catch (err) {
      setPendingUpdate(null);
      setStatus('error');
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : 'Could not check for updates.';
      setStatusMessage(msg);
      onShowToast(msg, 'warning');
    }
  }, [isDesktop, isBusy, currentVersion, onShowToast]);

  const installUpdate = useCallback(async () => {
    if (!isDesktop || isBusy) return;
    if (!pendingUpdate?.available) {
      onShowToast('Click Check for Updates first.', 'warning');
      return;
    }

    setStatus('downloading');
    setProgress({ stage: 'downloading', downloaded: 0, total: null, percent: 0 });
    setStatusMessage('Downloading and verifying signed installer from GitHub...');

    try {
      const backupJson = buildLocalStorageBackupPayload();
      await installCafeUpdate(backupJson, (ev) => {
        setProgress(ev);
        if (ev.stage === 'downloading') {
          setStatus('downloading');
        } else if (ev.stage === 'installing') {
          setStatus('installing');
          setStatusMessage(
            'Signature verified! Saving pre-update safety backup and launching installer...'
          );
        } else if (ev.stage === 'restarting') {
          setStatus('restarting');
          setStatusMessage('Update installed! Restarting Zuno Star Cafe POS...');
        }
      });
    } catch (err) {
      setStatus('error');
      setProgress(null);
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : 'Update installation failed.';
      setStatusMessage(msg);
      onShowToast(msg, 'error');
    }
  }, [isDesktop, isBusy, pendingUpdate, onShowToast]);

  let badgeLabel = `v${currentVersion} · Offline Ready`;
  let badgeTone: AppUpdaterController['badgeTone'] = 'neutral';

  if (!isDesktop) {
    badgeLabel = `v${currentVersion} · Browser Mode`;
    badgeTone = 'warn';
  } else if (status === 'checking') {
    badgeLabel = 'Checking...';
    badgeTone = 'info';
  } else if (status === 'available' && pendingUpdate?.version) {
    badgeLabel = `Update v${pendingUpdate.version} Ready`;
    badgeTone = 'ok';
  } else if (status === 'up_to_date') {
    badgeLabel = `v${currentVersion} · Up to Date`;
    badgeTone = 'ok';
  } else if (status === 'downloading') {
    const pct =
      progress && typeof progress.percent === 'number'
        ? `${progress.percent}%`
        : `${Math.round((progress?.downloaded ?? 0) / 1024)} KB`;
    badgeLabel = `Downloading ${pct}`;
    badgeTone = 'info';
  } else if (status === 'installing') {
    badgeLabel = 'Installing...';
    badgeTone = 'info';
  } else if (status === 'restarting') {
    badgeLabel = 'Restarting...';
    badgeTone = 'ok';
  } else if (status === 'error') {
    badgeLabel = 'Offline / Check Failed';
    badgeTone = 'warn';
  }

  return {
    isDesktop,
    currentVersion,
    status,
    badgeLabel,
    badgeTone,
    statusMessage,
    pendingUpdate,
    progress,
    isBusy,
    checkForUpdates,
    installUpdate,
  };
}
