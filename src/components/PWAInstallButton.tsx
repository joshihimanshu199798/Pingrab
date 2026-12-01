import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Compact header button: suppresses completely when already running in standalone mode
  if (variant === 'compact') {
    if (isInstalled) {
      return null;
    }

    if (isInstallable) {
      return (
        <button
          type="button"
          onClick={() => void install()}
          aria-label="Install PinGrab App"
          title="Install PinGrab App"
          className="flex h-9 sm:h-10 items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] px-3 sm:px-3.5 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden xs:inline sm:inline">Install</span>
        </button>
      );
    }

    if (isIOS) {
      return (
        <>
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            aria-label="Install PinGrab on iOS"
            title="Install PinGrab on iPhone or iPad"
            className="flex h-9 sm:h-10 items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 sm:px-3.5 text-xs font-extrabold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-[var(--pg-primary)]" aria-hidden="true" />
            <span className="hidden sm:inline">Install</span>
          </button>

          {showGuideModal && (
            <InstallGuideModal
              isIOS
              onClose={() => setShowGuideModal(false)}
            />
          )}
        </>
      );
    }

    return null;
  }

  // Card variant inside SettingsModal
  return (
    <div className="rounded-[20px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)] p-4 shadow-pg-sm space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--pg-primary)] border-[1.5px] border-[var(--pg-primary)] text-[var(--pg-primary-ink)]">
            <Smartphone className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <div className="text-xs font-extrabold text-[var(--pg-ink)]">
              Install PinGrab App (Android &amp; iOS)
            </div>
            <p className="text-[11px] font-medium text-[var(--pg-muted)] leading-snug mt-0.5">
              Full-screen app experience with offline cache &amp; PWABuilder APK support.
            </p>
          </div>
        </div>
      </div>

      {isInstalled ? (
        <div className="flex items-center gap-2 rounded-full border-[1.5px] border-[var(--pg-sage)] bg-[var(--pg-sage)] px-3.5 py-2 text-xs font-extrabold text-[var(--pg-sage-ink)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Running as installed app on your device</span>
        </div>
      ) : isInstallable ? (
        <button
          type="button"
          onClick={() => void install()}
          className="flex w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] px-4 py-2.5 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Install PinGrab App Now</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowGuideModal(true)}
          className="flex w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 py-2.5 text-xs font-extrabold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:border-[var(--pg-primary)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] active:scale-[0.98] cursor-pointer"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>
            {isIOS
              ? 'How to Install on iPhone / iPad'
              : isAndroid
                ? 'How to Install on Android / Get APK'
                : 'Install App & Android APK Guide'}
          </span>
        </button>
      )}

      {showGuideModal && (
        <InstallGuideModal
          isIOS={isIOS}
          onClose={() => setShowGuideModal(false)}
        />
      )}
    </div>
  );
};

interface InstallGuideModalProps {
  isIOS: boolean;
  onClose: () => void;
}

const InstallGuideModal: React.FC<InstallGuideModalProps> = ({ isIOS, onClose }) => {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[var(--pg-backdrop)] backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-5 text-[var(--pg-ink)] shadow-pg-xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]">
              {isIOS ? <Share className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
            </span>
            <h3 className="text-sm font-extrabold text-[var(--pg-ink)]">
              {isIOS ? 'Install on iPhone / iPad' : 'Install on Android / APK'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm hover:border-[var(--pg-primary)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] active:scale-95 transition-all duration-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="space-y-2 text-xs font-medium text-[var(--pg-muted)] leading-relaxed list-decimal list-inside">
            <li>
              Open your published PinGrab URL in <strong className="text-[var(--pg-ink)]">Safari</strong>.
            </li>
            <li>
              Tap the <strong className="text-[var(--pg-ink)]">Share</strong> icon in Safari&apos;s toolbar.
            </li>
            <li>
              Scroll down and tap <strong className="text-[var(--pg-ink)]">Add to Home Screen</strong>, then tap{' '}
              <strong className="text-[var(--pg-ink)]">Add</strong>.
            </li>
          </ol>
        ) : (
          <div className="space-y-3 text-xs font-medium text-[var(--pg-muted)] leading-relaxed">
            <ol className="space-y-1.5 list-decimal list-inside">
              <li>
                Open your published PinGrab link in <strong className="text-[var(--pg-ink)]">Chrome</strong> on Android.
              </li>
              <li>
                Tap the <strong className="text-[var(--pg-ink)]">⋮</strong> menu and choose <strong className="text-[var(--pg-ink)]">Install app</strong>{' '}
                (or <strong className="text-[var(--pg-ink)]">Add to Home screen</strong>).
              </li>
            </ol>
            <div className="rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)] p-3 text-[11px] text-[var(--pg-muted)]">
              <span className="font-extrabold text-[var(--pg-ink)]">Need a downloadable .APK?</span>{' '}
              Paste your published PinGrab URL into{' '}
              <span className="font-mono font-bold text-[var(--pg-primary)]">pwabuilder.com</span> and select{' '}
              <strong className="text-[var(--pg-ink)]">Android Package</strong> to generate a signed APK.
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] py-2.5 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[82px] left-3 z-40 flex items-center gap-2 rounded-full border-[1.5px] border-[var(--pg-amber)] bg-[var(--pg-amber)] px-3.5 py-1.5 text-[11px] font-extrabold text-[var(--pg-amber-ink)] shadow-pg-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[var(--pg-amber-ink)]" aria-hidden="true" />
      <span>Offline Mode — Showing cached wallpapers</span>
    </div>
  );
};
