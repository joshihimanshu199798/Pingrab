import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Download,
  Home,
  Layers,
  Loader2,
  Lock,
  Share2,
  Smartphone,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useBackHandler } from '../services/backNavigationService';
import { triggerBlobDownload } from '../services/downloadService';
import {
  applyWallpaperInApp,
  ApplyWallpaperResult,
  getActivePortalTarget,
  getCachedPreparedWallpaper,
  getDeviceScreenSpec,
  getPlatformWallpaperInstructions,
  prepareScreenFittedWallpaperFile,
  WallpaperTarget,
} from '../services/wallpaperApplyService';
import { PinItem } from '../types/pin';

interface SetWallpaperSheetProps {
  isOpen: boolean;
  pin: PinItem | null;
  dimPercent?: number;
  onChangeDimPercent?: (dim: number) => void;
  /** Optional already-rendered custom blob (e.g., Studio export PNG) */
  customBlob?: Blob | null;
  customBadgeLabel?: string;
  outputWidth?: number;
  outputHeight?: number;
  onClose: () => void;
  onApplied?: (target: WallpaperTarget, result: ApplyWallpaperResult) => void;
}

export function SetWallpaperSheet({
  isOpen,
  pin,
  dimPercent = 0,
  onChangeDimPercent,
  customBlob = null,
  customBadgeLabel,
  outputWidth,
  outputHeight,
  onClose,
  onApplied,
}: SetWallpaperSheetProps) {
  useBackHandler(isOpen, onClose);

  const spec = useMemo(() => getDeviceScreenSpec(), []);
  const targetW = outputWidth || spec.width;
  const targetH = outputHeight || spec.height;

  const [localDim, setLocalDim] = useState<number>(dimPercent);
  const [isPrewarming, setIsPrewarming] = useState<boolean>(false);
  const [preparedEntry, setPreparedEntry] = useState<{
    file: File;
    blob: Blob;
    width: number;
    height: number;
  } | null>(null);
  const [applyingTarget, setApplyingTarget] = useState<WallpaperTarget | null>(null);
  const [gesturePending, setGesturePending] = useState<{
    target: WallpaperTarget;
    file: File;
    blob: Blob;
    message: string;
  } | null>(null);
  const [appliedOutcome, setAppliedOutcome] = useState<{
    target: WallpaperTarget;
    result: ApplyWallpaperResult;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPlatformGuide, setShowPlatformGuide] = useState<boolean>(false);
  const [portalTarget, setPortalTarget] = useState<Element | null>(() => getActivePortalTarget());
  const prewarmTimerRef = useRef<number | null>(null);

  const platformGuide = useMemo(
    () => getPlatformWallpaperInstructions(spec, appliedOutcome?.target || 'both'),
    [spec, appliedOutcome?.target]
  );

  // Always portal into the active fullscreen element (if browser fullscreen is active) or document.body
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncPortal = () => setPortalTarget(getActivePortalTarget());
    syncPortal();
    document.addEventListener('fullscreenchange', syncPortal);
    document.addEventListener('webkitfullscreenchange', syncPortal as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', syncPortal);
      document.removeEventListener('webkitfullscreenchange', syncPortal as EventListener);
    };
  }, [isOpen]);

  // Live object URL for the screen-fitted blob so mobile users can press-and-hold directly if needed
  const activePreviewBlob =
    appliedOutcome?.result.blob || gesturePending?.blob || preparedEntry?.blob || null;
  const [fittedPreviewUrl, setFittedPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !activePreviewBlob) {
      setFittedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(activePreviewBlob);
    setFittedPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [isOpen, activePreviewBlob]);

  useEffect(() => {
    setLocalDim(dimPercent);
  }, [dimPercent]);

  // Reset confirmation when opened on a new pin
  useEffect(() => {
    if (!isOpen) {
      setApplyingTarget(null);
      setGesturePending(null);
      setErrorMsg(null);
      return;
    }
    setAppliedOutcome(null);
    setGesturePending(null);
    setErrorMsg(null);
  }, [isOpen, pin?.id]);

  // Pre-warm screen-fitted JPEG File immediately so navigator.share({ files }) fires synchronously on tap!
  useEffect(() => {
    if (!isOpen || !pin) return;

    let cancelled = false;
    const cached =
      !customBlob ? getCachedPreparedWallpaper(pin.id, localDim, targetW, targetH) : null;

    if (cached) {
      setPreparedEntry(cached);
      setIsPrewarming(false);
      return;
    }

    setIsPrewarming(true);
    if (prewarmTimerRef.current) window.clearTimeout(prewarmTimerRef.current);

    prewarmTimerRef.current = window.setTimeout(() => {
      void prepareScreenFittedWallpaperFile(pin, {
        dimPercent: localDim,
        customBlob,
        outputWidth: targetW,
        outputHeight: targetH,
      })
        .then((entry) => {
          if (!cancelled) {
            setPreparedEntry(entry);
            setErrorMsg(null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPreparedEntry(null);
          }
        })
        .finally(() => {
          if (!cancelled) setIsPrewarming(false);
        });
    }, customBlob ? 0 : 10);

    return () => {
      cancelled = true;
      if (prewarmTimerRef.current) window.clearTimeout(prewarmTimerRef.current);
    };
  }, [isOpen, pin, localDim, customBlob, targetW, targetH]);

  const handleDimChange = (value: number) => {
    setLocalDim(value);
    onChangeDimPercent?.(value);
  };

  const handleApply = async (
    target: WallpaperTarget,
    overrideEntry?: { file: File; blob: Blob }
  ) => {
    if (!pin || applyingTarget) return;
    setApplyingTarget(target);
    setErrorMsg(null);
    try {
      const cachedSync =
        overrideEntry ||
        preparedEntry ||
        (!customBlob ? getCachedPreparedWallpaper(pin.id, localDim, targetW, targetH) : null);

      const result = await applyWallpaperInApp({
        pin,
        target,
        dimPercent: localDim,
        prewarmedFile: cachedSync?.file || null,
        prewarmedBlob: cachedSync?.blob || null,
        customBlob,
        outputWidth: targetW,
        outputHeight: targetH,
      });

      if (result.file && result.blob && !preparedEntry) {
        setPreparedEntry({
          file: result.file,
          blob: result.blob,
          width: targetW,
          height: targetH,
        });
      }

      if (result.cancelled) {
        setApplyingTarget(null);
        return;
      }

      if (result.needsGestureTap && result.file && result.blob) {
        setGesturePending({
          target,
          file: result.file,
          blob: result.blob,
          message: result.message,
        });
        setApplyingTarget(null);
        return;
      }

      setGesturePending(null);
      setAppliedOutcome({ target, result });
      onApplied?.(target, result);
    } catch {
      setErrorMsg('Could not prepare this wallpaper right now. Please try again.');
    } finally {
      setApplyingTarget(null);
    }
  };

  const handleOptionalSaveCopy = () => {
    const file = gesturePending?.file || appliedOutcome?.result.file || preparedEntry?.file;
    const blob = gesturePending?.blob || appliedOutcome?.result.blob || preparedEntry?.blob;
    if (!file || !blob) return;
    triggerBlobDownload(blob, file.name);
  };

  const targetTitle = (t: WallpaperTarget) =>
    t === 'lockscreen'
      ? 'Lock Screen'
      : t === 'homescreen'
        ? 'Home Screen'
        : 'Lock & Home Screens';

  const sheetContent = (
    <AnimatePresence>
      {isOpen && pin && (
        <motion.div
          key="set-wallpaper-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[140] flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <motion.div
            key="set-wallpaper-sheet-panel"
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 32, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[26px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-5 text-[var(--pg-ink)] shadow-pg-xl space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            {/* Header with live mini preview */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative h-14 w-9 shrink-0 overflow-hidden rounded-xl border border-[var(--pg-border)] bg-black shadow-pg-sm">
                  <img
                    src={pin.fallbackUrl || pin.imageUrl}
                    alt={pin.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  {localDim > 0 && !customBlob && (
                    <div
                      aria-hidden="true"
                      style={{ backgroundColor: `rgba(0, 0, 0, ${localDim / 100})` }}
                      className="absolute inset-0"
                    />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pg-sage)]/15 px-2 py-0.5 text-[10px] font-extrabold text-[var(--pg-sage)]">
                      <Smartphone className="h-3 w-3" aria-hidden="true" />
                      <span>Direct In-App Apply</span>
                    </span>
                    {customBadgeLabel && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pg-primary)]/15 px-2 py-0.5 text-[10px] font-extrabold text-[var(--pg-primary)]">
                        <Layers className="h-3 w-3" aria-hidden="true" />
                        <span>{customBadgeLabel}</span>
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 truncate font-display text-base font-extrabold text-[var(--pg-ink)]">
                    Set as Wallpaper
                  </h3>
                  <p className="text-[11px] font-medium text-[var(--pg-muted)]">
                    {isPrewarming
                      ? `Fitting to ${targetW}×${targetH} screen…`
                      : `Screen-fitted ${targetW}×${targetH} · No download step needed`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close set wallpaper sheet"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] transition-colors hover:border-[var(--pg-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Optional Quick OLED Dim Control */}
            {!customBlob && (
              <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/75 px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--pg-ink)]">
                    <Sun className="h-3.5 w-3.5 text-[var(--pg-amber)]" aria-hidden="true" />
                    <span>Clock &amp; Icon Readability Dim</span>
                  </span>
                  <span className="font-mono text-[10.5px] font-bold text-[var(--pg-muted)] tabular-nums">
                    {localDim === 0 ? 'Original' : `-${localDim}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={localDim}
                  onChange={(e) => handleDimChange(Number(e.target.value))}
                  aria-label="Dim wallpaper brightness before applying"
                  className="h-1.5 w-full cursor-pointer accent-[var(--pg-primary)]"
                />
              </div>
            )}

            {/* Applied Success State OR Gesture Tap Ready OR Direct Target Picker */}
            {gesturePending ? (
              <div className="rounded-2xl border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)]/10 p-4 space-y-3">
                <div className="space-y-1">
                  <p className="text-xs font-extrabold text-[var(--pg-ink)]">
                    Wallpaper Fitted &amp; Ready
                  </p>
                  <p className="text-[11.5px] font-medium leading-relaxed text-[var(--pg-muted)]">
                    {gesturePending.message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void handleApply(gesturePending.target, {
                      file: gesturePending.file,
                      blob: gesturePending.blob,
                    })
                  }
                  disabled={applyingTarget !== null}
                  className="flex w-full h-11 items-center justify-center gap-2 rounded-full bg-[var(--pg-primary)] px-4 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-md transition-all hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                >
                  {applyingTarget ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Smartphone className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Open Device Wallpaper Sheet</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOptionalSaveCopy}
                    className="flex-1 inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 text-xs font-bold text-[var(--pg-ink)] hover:border-[var(--pg-sage)] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save to Gallery Instead</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGesturePending(null)}
                    className="inline-flex h-9.5 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-xs font-bold text-[var(--pg-muted)] hover:text-[var(--pg-ink)] cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : appliedOutcome ? (
              <div className="rounded-2xl border-[1.5px] border-[var(--pg-sage)] bg-[var(--pg-sage)]/12 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--pg-sage)]" />
                  <div className="space-y-1">
                    <p className="text-xs font-extrabold text-[var(--pg-ink)]">
                      {targetTitle(appliedOutcome.target)} Wallpaper Ready
                    </p>
                    <p className="text-[11.5px] font-medium leading-relaxed text-[var(--pg-muted)]">
                      {appliedOutcome.result.message}
                    </p>
                  </div>
                </div>

                {appliedOutcome.result.method !== 'native-bridge' &&
                  appliedOutcome.result.method !== 'os-share-sheet' && (
                    <div className="rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface-white)]/92 p-3.5 space-y-3">
                      <div className="flex items-center gap-3">
                        {fittedPreviewUrl && (
                          <div className="relative h-24 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--pg-border)] bg-black shadow-pg-sm">
                            <img
                              src={fittedPreviewUrl}
                              alt={`Screen-fitted ${pin.title}`}
                              className="h-full w-full object-cover select-auto"
                            />
                          </div>
                        )}
                        <div className="min-w-0 space-y-1">
                          <p className="text-[11px] font-extrabold text-[var(--pg-ink)]">
                            {platformGuide.platformName} · Set via Gallery
                          </p>
                          <p className="text-[10.5px] font-medium leading-snug text-[var(--pg-muted)]">
                            {platformGuide.summary}
                          </p>
                          {spec.isEmbeddedFrame && spec.isMobile && (
                            <p className="text-[10px] font-semibold text-[var(--pg-primary)]">
                              Embedded preview frames block direct OS sheets — use the steps below or open in your browser tab.
                            </p>
                          )}
                        </div>
                      </div>

                      <ol className="space-y-2 border-t border-[var(--pg-border)]/70 pt-2.5">
                        {platformGuide.steps.map((item) => (
                          <li key={item.step} className="flex items-start gap-2.5 text-[11px]">
                            <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[var(--pg-sage)]/18 font-mono text-[10px] font-extrabold text-[var(--pg-sage)]">
                              {item.step}
                            </span>
                            <div className="min-w-0 leading-snug">
                              <span className="font-extrabold text-[var(--pg-ink)]">
                                {item.title}:{' '}
                              </span>
                              <span className="text-[var(--pg-muted)]">{item.detail}</span>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[var(--pg-sage)] px-4 text-xs font-extrabold text-[var(--pg-sage-ink)] shadow-pg-sm transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Done</span>
                  </button>
                  {spec.canNativeShareFiles &&
                    !spec.isEmbeddedFrame &&
                    appliedOutcome.result.file &&
                    appliedOutcome.result.blob &&
                    appliedOutcome.result.method !== 'os-share-sheet' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleApply(appliedOutcome.target, {
                            file: appliedOutcome.result.file!,
                            blob: appliedOutcome.result.blob!,
                          })
                        }
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[var(--pg-primary)] px-3.5 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm active:scale-[0.98] cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>OS Wallpaper Sheet</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => setAppliedOutcome(null)}
                    className="inline-flex h-10 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-xs font-bold text-[var(--pg-ink)] hover:border-[var(--pg-primary)] cursor-pointer"
                  >
                    Apply Another
                  </button>
                  {appliedOutcome.result.blob && (
                    <button
                      type="button"
                      onClick={handleOptionalSaveCopy}
                      title="Save a screen-fitted JPEG copy to device storage"
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 text-[11px] font-bold text-[var(--pg-muted)] hover:text-[var(--pg-ink)] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save Copy</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Target 1: Set Both (Primary Terracotta CTA) */}
                <button
                  type="button"
                  onClick={() => void handleApply('both')}
                  disabled={applyingTarget !== null}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] px-4 py-3.5 text-left text-[var(--pg-primary-ink)] shadow-pg-md transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/18">
                      <Sparkles className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold">Set Home &amp; Lock Screens</p>
                      <p className="text-[10.5px] opacity-90">
                        Apply instantly across both screens
                      </p>
                    </div>
                  </div>
                  {applyingTarget === 'both' ? (
                    <Loader2 className="h-4.5 w-4.5 shrink-0 animate-spin" />
                  ) : (
                    <span className="rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider">
                      Apply
                    </span>
                  )}
                </button>

                {/* Target 2 & 3: Lock Screen / Home Screen */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleApply('lockscreen')}
                    disabled={applyingTarget !== null}
                    className="flex items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 py-3 text-left text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:border-[var(--pg-sage)] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold">
                        <Lock className="h-3.5 w-3.5 text-[var(--pg-sage)] shrink-0" aria-hidden="true" />
                        <span className="truncate">Lock Screen</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-[var(--pg-muted)]">
                        Clock &amp; lock view
                      </p>
                    </div>
                    {applyingTarget === 'lockscreen' && (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--pg-sage)]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleApply('homescreen')}
                    disabled={applyingTarget !== null}
                    className="flex items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 py-3 text-left text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:border-[var(--pg-sage)] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold">
                        <Home className="h-3.5 w-3.5 text-[var(--pg-sage)] shrink-0" aria-hidden="true" />
                        <span className="truncate">Home Screen</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-[var(--pg-muted)]">
                        App icons backdrop
                      </p>
                    </div>
                    {applyingTarget === 'homescreen' && (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--pg-sage)]" />
                    )}
                  </button>
                </div>

                {errorMsg && (
                  <p className="rounded-xl bg-[var(--pg-coral)]/15 px-3 py-2 text-[11px] font-bold text-[var(--pg-coral)]">
                    {errorMsg}
                  </p>
                )}

                {/* Direct Save as Image + Platform Gallery Guide Toggle */}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (preparedEntry) {
                        triggerBlobDownload(preparedEntry.blob, preparedEntry.file.name);
                        setShowPlatformGuide(true);
                      } else {
                        void handleApply('both');
                      }
                    }}
                    disabled={applyingTarget !== null}
                    className="flex-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-xs font-bold text-[var(--pg-ink)] transition-colors hover:border-[var(--pg-primary)] cursor-pointer disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                    <span>Save as Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPlatformGuide((v) => !v)}
                    aria-expanded={showPlatformGuide}
                    className="inline-flex h-10 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)] px-3.5 text-[11px] font-bold text-[var(--pg-muted)] transition-colors hover:text-[var(--pg-ink)] cursor-pointer"
                  >
                    {showPlatformGuide ? 'Hide Steps' : `${platformGuide.platformName.split(' ')[0]} Guide`}
                  </button>
                </div>

                {showPlatformGuide && (
                  <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/80 p-3.5 space-y-2.5">
                    <p className="text-[11px] font-extrabold text-[var(--pg-ink)]">
                      How to set on {platformGuide.platformName}
                    </p>
                    <ol className="space-y-1.5">
                      {platformGuide.steps.map((item) => (
                        <li key={item.step} className="flex items-start gap-2 text-[11px] leading-snug">
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--pg-primary)]/15 font-mono text-[9.5px] font-extrabold text-[var(--pg-primary)]">
                            {item.step}
                          </span>
                          <span className="text-[var(--pg-muted)]">
                            <strong className="font-bold text-[var(--pg-ink)]">{item.title}:</strong>{' '}
                            {item.detail}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                <p className="text-center text-[10.5px] font-medium text-[var(--pg-muted)]">
                  {spec.canNativeShareFiles && !spec.isEmbeddedFrame
                    ? spec.isIOS
                      ? 'Opens your iPhone Wallpaper sheet directly — tap "Use as Wallpaper".'
                      : 'Opens your phone Wallpaper sheet directly — tap "Set as Wallpaper".'
                    : spec.isMobile
                      ? 'Saves screen-fitted HD image with step-by-step Gallery wallpaper instructions.'
                      : 'Saves screen-fitted HD image with platform setup instructions.'}
                </p>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined' || !portalTarget) return null;
  return createPortal(sheetContent, portalTarget);
}
