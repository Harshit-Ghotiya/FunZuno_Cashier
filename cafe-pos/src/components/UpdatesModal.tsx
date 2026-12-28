import { useEffect, useRef } from 'react';
import { AppUpdaterController } from '../hooks/useAppUpdater';
import { CheckCircle2, Download, RefreshCw, ShieldCheck, X } from 'lucide-react';

interface UpdatesModalProps {
  open: boolean;
  onClose: () => void;
  updater: AppUpdaterController;
  menuItemCount: number;
  photoCount: number;
  onSyncBundledMenu?: () => void;
}

function badgeClasses(tone: AppUpdaterController['badgeTone']): string {
  switch (tone) {
    case 'ok':
      return 'bg-[#EAF5EE] text-[#256044] border-[#256044]/25';
    case 'info':
      return 'bg-[#EDF3E4] text-[#3D580B] border-[#3D580B]/30';
    case 'warn':
      return 'bg-[#FFF2D1] text-[#825400] border-[#825400]/30';
    case 'danger':
      return 'bg-[#FDECEC] text-[#AD3030] border-[#AD3030]/30';
    default:
      return 'bg-[#F7F6F3] text-[#282824] border-[#DEDFD8]';
  }
}

export function UpdatesModal({
  open,
  onClose,
  updater,
  menuItemCount,
  photoCount,
  onSyncBundledMenu,
}: UpdatesModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const {
    isDesktop,
    status,
    badgeLabel,
    badgeTone,
    statusMessage,
    pendingUpdate,
    progress,
    isBusy,
    checkForUpdates,
    installUpdate,
  } = updater;

  const isInstalling =
    status === 'downloading' || status === 'installing' || status === 'restarting';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Progressive-enhancement fallback for closedby="any" on browsers without closedBy support (e.g., WKWebView/Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = !isInstalling && isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && !isInstalling && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [open, isInstalling]);

  const progressPercent =
    typeof progress?.percent === 'number'
      ? Math.max(0, Math.min(100, progress.percent))
      : status === 'installing' || status === 'restarting'
        ? 100
        : null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="updates-modal-title"
      className="cafe-dialog w-[calc(100vw-2rem)] max-w-[520px] no-print"
      {...({ closedby: isInstalling ? 'none' : 'any' } as Record<string, string>)}
      onCancel={(e) => {
        if (isInstalling) {
          e.preventDefault();
        }
      }}
      onClose={(e) => {
        const dialog = e.currentTarget;
        dialog.returnValue = '';
        if (!dialog.open) {
          onClose();
        }
      }}
    >
      <div
        className="w-full bg-[#FFFFFF] rounded-xl border border-[#DEDFD8] flex flex-col overflow-hidden"
        style={{ boxShadow: '0 12px 32px rgba(35,30,20,0.18)' }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#DEDFD8] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[#EDF3E4] text-[#3D580B] flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </span>
            <h1
              id="updates-modal-title"
              className="font-serif font-semibold text-[19px] leading-tight text-[#282824] truncate"
            >
              Zuno Star Cafe POS Updates
            </h1>
          </div>
          <button
            type="button"
            disabled={isInstalling}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close updates dialog"
            className="w-10 h-10 -mr-1.5 rounded-lg flex items-center justify-center text-[#63635D] hover:bg-[#F7F6F3] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#63635D]">
              Signed GitHub Releases
            </span>
            <span
              aria-live="polite"
              className={`text-[12px] font-semibold px-2.5 py-1 rounded-full border tabular-nums ${badgeClasses(
                badgeTone
              )}`}
            >
              {badgeLabel}
            </span>
          </div>

          <p className="text-[13px] leading-relaxed text-[#63635D]" aria-live="polite">
            {statusMessage}
          </p>

          {isInstalling && (
            <div className="flex flex-col gap-1.5">
              <div className="h-2.5 w-full rounded-full bg-[#EFE9DF] overflow-hidden">
                <div
                  className="h-full bg-[#3D580B] transition-all duration-200 rounded-full"
                  style={{ width: `${progressPercent ?? 20}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#63635D] tabular-nums">
                <span>
                  {status === 'downloading'
                    ? 'Downloading signed installer — please wait until finished...'
                    : status === 'installing'
                      ? 'Verifying signature & saving safety backup — do not close...'
                      : 'Restarting Zuno Star Cafe POS...'}
                </span>
                {progressPercent !== null && <span>{progressPercent}%</span>}
              </div>
            </div>
          )}

          {pendingUpdate?.available && pendingUpdate.body && (
            <div className="rounded-lg border border-[#DEDFD8] bg-[#F7F6F3] p-3.5 text-[12px] text-[#282824] whitespace-pre-wrap leading-relaxed">
              <div className="font-semibold text-[#63635D] uppercase tracking-wider text-[10px] mb-1">
                What&apos;s in v{pendingUpdate.version}
              </div>
              {pendingUpdate.body}
            </div>
          )}

          <div className="rounded-lg border border-[#DEDFD8] bg-[#F7F6F3] px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px] text-[#63635D]">
            <span className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#256044] shrink-0" />
              <span>Menu &amp; dish photos sync automatically after update</span>
            </span>
            <span className="font-semibold text-[#282824] tabular-nums shrink-0">
              {menuItemCount} items · {photoCount} photos
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#DEDFD8] bg-[#F7F6F3]/60 flex items-center justify-end gap-2 flex-wrap">
          {onSyncBundledMenu && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onSyncBundledMenu}
              className="h-[42px] px-4 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-40 flex items-center gap-1.5 mr-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
            >
              <RefreshCw className="w-4 h-4 text-[#3D580B]" />
              Re-sync Bundled Menu
            </button>
          )}

          <button
            type="button"
            disabled={isInstalling}
            onClick={() => dialogRef.current?.close()}
            className="h-[42px] px-4 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
          >
            Close
          </button>

          {isDesktop && (
            <button
              type="button"
              autoFocus={!pendingUpdate?.available}
              disabled={isBusy}
              onClick={() => void checkForUpdates()}
              className="h-[42px] px-4 rounded-lg border border-[#282824] bg-[#282824] text-white text-[13px] font-semibold hover:bg-black disabled:opacity-50 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-1"
            >
              <RefreshCw className={`w-4 h-4 ${status === 'checking' ? 'animate-spin' : ''}`} />
              {status === 'checking' ? 'Checking...' : 'Check for Updates'}
            </button>
          )}

          {isDesktop && pendingUpdate?.available && (
            <button
              type="button"
              autoFocus
              disabled={isBusy}
              onClick={() => void installUpdate()}
              className="h-[42px] px-4 rounded-lg bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609] disabled:opacity-50 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-1"
            >
              {isInstalling ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              {isInstalling ? 'Updating...' : 'Download & Install Update'}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
