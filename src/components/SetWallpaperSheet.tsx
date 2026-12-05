import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Download,
  Home,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Share2,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import { isNativeAndroidWallpaperAvailable, isNativePlatform } from '../plugins/wallpaper';
import { useBackHandler } from '../services/backNavigationService';
import { triggerBlobDownload } from '../services/downloadService';
import { triggerHaptic } from '../services/hapticService';
import { getM3Transition } from '../services/motionConfig';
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
  /** Optional already-rendered custom blob (e.g., Studio export PNG or Quick Remix PNG) */
  customBlob?: Blob | null;
  /** Optional lazy async renderer called right before applying when no customBlob is pre-supplied */
  onRenderCustomBlob?: () => Promise<Blob | null>;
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
  onRenderCustomBlob,
  customBadgeLabel,
  outputWidth,
  outputHeight,
  onClose,
  onApplied,
}: SetWallpaperSheetProps) {
  useBackHandler(isOpen, onClose);
  const prefersReducedMotion = useReducedMotion();

  const spec = useMemo(() => getDeviceScreenSpec(), []);
  const isNativeAndroid = useMemo(
    () => isNativeAndroidWallpaperAvailable() || isNativePlatform(),
    []
  );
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
  const [appliedOutcome, setAppliedOutcome] = useState<{
    target: WallpaperTarget;
    result: ApplyWallpaperResult;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [portalTarget, setPortalTarget] = useState<Element | null>(() => getActivePortalTarget());
  const prewarmTimerRef = useRef<number | null>(null);

  const platformGuide = useMemo(
    () => getPlatformWallpaperInstructions(spec, appliedOutcome?.target || 'both'),
    [spec, appliedOutcome?.target]
  );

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

  const activePreviewBlob =
    appliedOutcome?.result.blob || customBlob || preparedEntry?.blob || null;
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

  useEffect(() => {
    if (!isOpen) {
      setApplyingTarget(null);
      setErrorMsg(null);
      return;
    }
    setAppliedOutcome(null);
    setErrorMsg(null);
  }, [isOpen, pin?.id]);

  // Pre-warm screen-fitted wallpaper file in background so apply/download is instant
  useEffect(() => {
    if (!isOpen || !pin) return;
    if (onRenderCustomBlob && !customBlob) {
      setIsPrewarming(false);
      return;
    }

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
    }, customBlob ? 0 : 16);

    return () => {
      cancelled = true;
      if (prewarmTimerRef.current) window.clearTimeout(prewarmTimerRef.current);
    };
  }, [isOpen, pin, localDim, customBlob, onRenderCustomBlob, targetW, targetH]);

  const handleDimChange = (value: number) => {
    setLocalDim(value);
    onChangeDimPercent?.(value);
  };

  const handleApply = async (target: WallpaperTarget) => {
    if (!pin || applyingTarget) return;
    triggerHaptic(10);
    setApplyingTarget(target);
    setErrorMsg(null);

    try {
      let resolvedCustomBlob = customBlob;
      if (!resolvedCustomBlob && onRenderCustomBlob) {
        resolvedCustomBlob = await onRenderCustomBlob();
      }

      const cachedSync =
        !resolvedCustomBlob
          ? preparedEntry || getCachedPreparedWallpaper(pin.id, localDim, targetW, targetH)
          : null;

      const result = await applyWallpaperInApp({
        pin,
        target,
        dimPercent: resolvedCustomBlob ? 0 : localDim,
        prewarmedFile: cachedSync?.file || null,
        prewarmedBlob: cachedSync?.blob || null,
        customBlob: resolvedCustomBlob,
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

      setAppliedOutcome({ target, result });
      onApplied?.(target, result);

      // On native Android WallpaperManager completion, close automatically after brief confirmation
      if (result.method === 'native-bridge') {
        window.setTimeout(() => {
          onClose();
        }, 900);
      }
    } catch {
      setErrorMsg('Could not prepare this wallpaper right now. Please try again.');
    } finally {
      setApplyingTarget(null);
    }
  };

  const handleOpenShareSheet = async () => {
    const file = appliedOutcome?.result.file || preparedEntry?.file;
    if (!file || typeof navigator === 'undefined' || typeof navigator.share !== 'function') return;
    try {
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
      }
    } catch {
      // User dismissed or browser blocked share sheet
    }
  };

  const handleDownloadAgain = () => {
    const file = appliedOutcome?.result.file || preparedEntry?.file;
    const blob = appliedOutcome?.result.blob || preparedEntry?.blob;
    if (!file || !blob) return;
    triggerBlobDownload(blob, file.name);
  };

  const targetTitle = (t: WallpaperTarget) =>
    t === 'lockscreen'
      ? 'Lock Screen'
      : t === 'homescreen'
        ? 'Home Screen'
        : 'Both (Home & Lock)';

  const sheetContent = (
    <AnimatePresence>
      {isOpen && pin && (
        <motion.div
          key="set-wallpaper-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={getM3Transition(prefersReducedMotion)}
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
            role="dialog"
            aria-modal="true"
            aria-label="Set as Wallpaper"
            initial={prefersReducedMotion ? false : { y: 28, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { y: 20, opacity: 0, scale: 0.98 }}
            transition={getM3Transition(prefersReducedMotion)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[26px] border border-[var(--pg-border)] bg-[var(--pg-surface)] px-5 pt-3 pb-6 text-[var(--pg-ink)] shadow-pg-xl space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            {/* Material 3 Bottom Sheet Drag Handle */}
            <div
              aria-hidden="true"
              className="mx-auto h-1.5 w-10 rounded-full bg-[var(--pg-border)] sm:hidden"
            />

            {/* Header with crisp thumbnail preview */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative h-14 w-9 shrink-0 overflow-hidden rounded-xl border border-[var(--pg-border)] bg-black shadow-pg-sm">
                  <img
                    src={fittedPreviewUrl || pin.fallbackUrl || pin.imageUrl}
                    alt={pin.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  {localDim > 0 && !customBlob && !onRenderCustomBlob && (
                    <div
                      aria-hidden="true"
                      style={{ backgroundColor: `rgba(0, 0, 0, ${localDim / 100})` }}
                      className="absolute inset-0"
                    />
                  )}
                </div>

                <div className="min-w-0">
                  <h3 className="truncate font-display text-base font-extrabold text-[var(--pg-ink)]">
                    Set as Wallpaper
                  </h3>
                  <p className="mt-0.5 truncate text-[11.5px] font-medium text-[var(--pg-muted)]">
                    {isNativeAndroid
                      ? `Native Android · ${targetW}×${targetH} PNG`
                      : customBadgeLabel
                        ? `${customBadgeLabel} · ${targetW}×${targetH}`
                        : isPrewarming
                          ? `Preparing ${targetW}×${targetH} high-res…`
                          : `High-res ${targetW}×${targetH}`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close set wallpaper sheet"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] transition-colors hover:border-[var(--pg-primary)] cursor-pointer"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            {/* Optional Quick Readability Dim Slider when not applying an edited Studio render */}
            {!customBlob && !onRenderCustomBlob && !appliedOutcome && (
              <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/75 px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[var(--pg-ink)]">
                    <Sun className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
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

            {/* Applied Confirmation OR 3-Target Material 3 Selection */}
            {appliedOutcome ? (
              <div className="space-y-3.5">
                <div className="rounded-2xl border border-[var(--pg-sage)]/55 bg-[var(--pg-sage)]/12 p-3.5 flex items-start gap-3">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[var(--pg-sage)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-extrabold text-[var(--pg-ink)]">
                      {appliedOutcome.result.method === 'native-bridge'
                        ? `Applied to ${targetTitle(appliedOutcome.target)}`
                        : `High-Res Downloaded for ${targetTitle(appliedOutcome.target)}`}
                    </p>
                    <p className="text-[11.5px] font-medium leading-relaxed text-[var(--pg-muted)]">
                      {appliedOutcome.result.message}
                    </p>
                  </div>
                </div>

                {/* Concise 2-Step Visual Guide for Web Browsers */}
                {appliedOutcome.result.method !== 'native-bridge' && (
                  <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-white)] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--pg-muted)]">
                        2-Step Quick Apply · {platformGuide.platformName}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      {platformGuide.steps.slice(0, 2).map((item, idx) => (
                        <div
                          key={item.step}
                          className="flex items-start gap-3 rounded-xl border border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)]/60 p-2.5"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--pg-primary)]/14 text-[var(--pg-primary)]">
                            {idx === 0 ? (
                              <ImageIcon className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Smartphone className="h-4 w-4" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-[var(--pg-ink)]">
                              {item.step}. {item.title}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[var(--pg-muted)]">
                              {item.detail}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--pg-primary)] px-4 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Done</span>
                  </button>

                  {appliedOutcome.result.method !== 'native-bridge' &&
                    spec.canNativeShareFiles &&
                    !spec.isEmbeddedFrame &&
                    appliedOutcome.result.file && (
                      <button
                        type="button"
                        onClick={() => void handleOpenShareSheet()}
                        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-bold text-[var(--pg-ink)] hover:border-[var(--pg-primary)] cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                        <span>Share Sheet</span>
                      </button>
                    )}

                  {appliedOutcome.result.method !== 'native-bridge' && appliedOutcome.result.blob && (
                    <button
                      type="button"
                      onClick={handleDownloadAgain}
                      aria-label="Download wallpaper again"
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-alt)] px-3.5 text-xs font-bold text-[var(--pg-ink)] hover:border-[var(--pg-primary)] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save Again</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Option 1: Home Screen */}
                <button
                  type="button"
                  onClick={() => void handleApply('homescreen')}
                  disabled={applyingTarget !== null}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 py-3 text-left text-[var(--pg-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:border-[var(--pg-primary)] active:scale-[0.97] disabled:opacity-60 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--pg-surface-alt)] text-[var(--pg-primary)]">
                      <Home className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[var(--pg-ink)]">Home Screen</p>
                      <p className="text-[11px] font-medium text-[var(--pg-muted)]">
                        Set behind app icons and widgets
                      </p>
                    </div>
                  </div>
                  {applyingTarget === 'homescreen' ? (
                    <Loader2 className="h-4.5 w-4.5 shrink-0 animate-spin text-[var(--pg-primary)]" />
                  ) : (
                    <span className="text-xs font-bold text-[var(--pg-primary)]">Apply</span>
                  )}
                </button>

                {/* Option 2: Lock Screen */}
                <button
                  type="button"
                  onClick={() => void handleApply('lockscreen')}
                  disabled={applyingTarget !== null}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 py-3 text-left text-[var(--pg-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:border-[var(--pg-primary)] active:scale-[0.97] disabled:opacity-60 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--pg-surface-alt)] text-[var(--pg-sage)]">
                      <Lock className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[var(--pg-ink)]">Lock Screen</p>
                      <p className="text-[11px] font-medium text-[var(--pg-muted)]">
                        Set for clock and lock screen view
                      </p>
                    </div>
                  </div>
                  {applyingTarget === 'lockscreen' ? (
                    <Loader2 className="h-4.5 w-4.5 shrink-0 animate-spin text-[var(--pg-sage)]" />
                  ) : (
                    <span className="text-xs font-bold text-[var(--pg-sage)]">Apply</span>
                  )}
                </button>

                {/* Option 3: Both (Home & Lock) — Primary Material 3 CTA */}
                <button
                  type="button"
                  onClick={() => void handleApply('both')}
                  disabled={applyingTarget !== null}
                  className="flex min-h-[58px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--pg-primary)] bg-[var(--pg-primary)] px-4 py-3 text-left text-[var(--pg-primary-ink)] shadow-pg-md transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-primary-hover)] active:scale-[0.97] disabled:opacity-60 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/18">
                      <Layers className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold">Both (Home &amp; Lock)</p>
                      <p className="text-[11px] opacity-90">
                        {isNativeAndroid
                          ? 'Applies directly via Android WallpaperManager'
                          : 'Downloads high-res PNG with 2-step guide'}
                      </p>
                    </div>
                  </div>
                  {applyingTarget === 'both' ? (
                    <Loader2 className="h-4.5 w-4.5 shrink-0 animate-spin" />
                  ) : (
                    <span className="text-xs font-extrabold uppercase tracking-wide">Set Both</span>
                  )}
                </button>

                {errorMsg && (
                  <p className="rounded-xl bg-[var(--pg-coral)]/15 px-3 py-2 text-xs font-bold text-[var(--pg-coral)]">
                    {errorMsg}
                  </p>
                )}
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
