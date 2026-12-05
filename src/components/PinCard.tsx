import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Camera,
  Check,
  Film,
  Flashlight,
  Heart,
  ImageOff,
  Layers,
  Lock,
  Sliders,
} from 'lucide-react';
import { AmoledAnalysisResult, GridDensity, PinItem } from '../types/pin';
import {
  analyzePinAmoledPixels,
  getCachedAmoledAnalysis,
} from '../services/amoledMeterService';
import { getTrueResolutionTier, isAmoledWallpaper } from '../services/cacheService';
import { resolveDualPairForPin } from '../services/dualPairService';
import { triggerHaptic } from '../services/hapticService';
import { getFastGridThumbnailUrl } from '../services/imagePrefetchService';
import { getCardStaggerDelay, M3_DURATION, M3_EASE } from '../services/motionConfig';

interface PinCardProps {
  pin: PinItem;
  index: number;
  isSelected: boolean;
  isHighlighted: boolean;
  isFavorite: boolean;
  isDownloaded?: boolean;
  isRecentlyApplied?: boolean;
  isActiveInLightbox?: boolean;
  activeWallpaperLabel?: 'Lock' | 'Home' | 'Active' | null;
  lockscreenSim: boolean;
  isSelectMode: boolean;
  gridDensity?: GridDensity;
  activeTag?: string | null;
  onSelectTag?: (tag: string) => void;
  onToggleSelect: (id: string) => void;
  onLongPressSelect?: (id: string) => void;
  onToggleFavorite: (pin: PinItem) => void;
  onOpenLightbox: (pin: PinItem, openInFullscreen?: boolean) => void;
  onOpenInStudio?: (pin: PinItem) => void;
  onDownload?: (pin: PinItem, index: number) => Promise<void>;
  onDimensionsLoaded?: (id: string, width: number, height: number) => void;
}

function formatOverlayTimeAndDate(date: Date): { timeText: string; dateText: string } {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const timeText = `${String(displayHour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const dateText = date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return { timeText, dateText };
}

export const PinCard = React.memo(function PinCard({
  pin,
  index,
  isSelected,
  isHighlighted,
  isFavorite,
  isRecentlyApplied = false,
  isActiveInLightbox = false,
  activeWallpaperLabel = null,
  lockscreenSim,
  isSelectMode,
  gridDensity = 'compact',
  onToggleSelect,
  onLongPressSelect,
  onToggleFavorite,
  onOpenLightbox,
  onOpenInStudio,
  onDimensionsLoaded,
}: PinCardProps) {
  // Fast CDN preview (/736x/ or fallback) for grid thumbnails while keeping pin.imageUrl (/originals/) for Fullscreen Preview & Downloads
  const fastGridUrl = getFastGridThumbnailUrl(pin);
  const [imgSrc, setImgSrc] = useState(fastGridUrl);
  const [fallbackStep, setFallbackStep] = useState<0 | 1 | 2>(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [naturalDims, setNaturalDims] = useState<{ width: number; height: number } | null>(
    null
  );
  const [amoledStats, setAmoledStats] = useState<AmoledAnalysisResult | null>(() =>
    getCachedAmoledAnalysis(pin.fallbackUrl || pin.imageUrl)
  );
  const [now, setNow] = useState<Date>(() => new Date());

  const imgRef = useRef<HTMLImageElement | null>(null);
  // Long-press gesture state for entering selection mode on mobile/touch
  const longPressTimerRef = useRef<number | null>(null);
  const pressStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  // Keep image source in sync if the pin's lightweight grid thumbnail URL updates
  useEffect(() => {
    setImgSrc(fastGridUrl);
    setFallbackStep(0);
    setImgFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0 && el.currentSrc === fastGridUrl) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [fastGridUrl]);

  // Immediately mark loaded if browser already has the thumbnail decoded in cache
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [imgSrc]);

  // Fast, non-blocking idle AMOLED pure-black pixel measurement for dark candidate wallpapers
  useEffect(() => {
    if (!imgLoaded || imgFailed || pin.mediaType === 'video' || pin.videoUrl) return;
    if (amoledStats) return;

    const hex = (pin.dominantColor || '').replace('#', '').trim();
    let isDarkCandidate =
      isAmoledWallpaper(pin) ||
      (typeof pin.amoledBlackPercent === 'number' && pin.amoledBlackPercent >= 20);
    if (!isDarkCandidate && /^[0-9a-f]{6}$/i.test(hex)) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      isDarkCandidate = luma <= 64;
    }
    if (!isDarkCandidate) return;

    let cancelled = false;
    void analyzePinAmoledPixels(pin, { priority: 'idle' }).then((result) => {
      if (!cancelled && result) {
        setAmoledStats(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [imgLoaded, imgFailed, pin, amoledStats]);

  useEffect(() => {
    if (!lockscreenSim) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 20000);
    return () => window.clearInterval(id);
  }, [lockscreenSim]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const prefersReducedMotion = useReducedMotion();
  const entranceDelay = getCardStaggerDelay(index, prefersReducedMotion);
  const [heartPulseKey, setHeartPulseKey] = useState(0);
  const [isClosingMorph, setIsClosingMorph] = useState(false);
  const wasActiveInLightboxRef = useRef(isActiveInLightbox);

  useEffect(() => {
    if (wasActiveInLightboxRef.current && !isActiveInLightbox) {
      setIsClosingMorph(true);
      const timer = window.setTimeout(() => {
        setIsClosingMorph(false);
      }, 400);
      wasActiveInLightboxRef.current = isActiveInLightbox;
      return () => window.clearTimeout(timer);
    }
    wasActiveInLightboxRef.current = isActiveInLightbox;
  }, [isActiveInLightbox]);

  // Preserve full-resolution metadata dimensions; only adopt loaded naturalDims when larger than reported metadata
  const reportedArea = (pin.width || 0) * (pin.height || 0);
  const naturalArea = naturalDims ? naturalDims.width * naturalDims.height : 0;
  const useNaturalDims = Boolean(naturalDims && (reportedArea <= 0 || naturalArea > reportedArea));
  const displayWidth = useNaturalDims && naturalDims ? naturalDims.width : pin.width || 1080;
  const displayHeight = useNaturalDims && naturalDims ? naturalDims.height : pin.height || 1920;
  const trueResTier = getTrueResolutionTier(displayWidth, displayHeight);
  const resolvedAmoledPct = amoledStats
    ? amoledStats.amoledBlackPercent
    : typeof pin.amoledBlackPercent === 'number' && Number.isFinite(pin.amoledBlackPercent)
      ? Math.max(0, Math.min(100, Math.round(pin.amoledBlackPercent)))
      : null;
  const qualifiesAmoled = amoledStats
    ? amoledStats.qualifiesAmoled
    : resolvedAmoledPct !== null
      ? resolvedAmoledPct >= 20
      : isAmoledWallpaper(pin);
  const isDense = gridDensity === 'compact' || gridDensity === 'ultra';
  const isUltra = gridDensity === 'ultra';
  const unifiedMetricLabel =
    !isUltra && qualifiesAmoled
      ? resolvedAmoledPct !== null && resolvedAmoledPct >= 20
        ? `${trueResTier} · ${resolvedAmoledPct}% AMOLED`
        : `${trueResTier} · AMOLED`
      : trueResTier;
  const hasDualPair = !isUltra && Boolean(resolveDualPairForPin(pin));
  const { timeText, dateText } = formatOverlayTimeAndDate(now);
  const showSelectionChrome = isSelectMode || isSelected;

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressStartPosRef.current = null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only trigger long-press for primary touch/mouse button
    if (e.button !== 0) return;
    // Ignore presses starting on the heart button
    if ((e.target as HTMLElement).closest('button')) return;

    pressStartPosRef.current = { x: e.clientX, y: e.clientY };
    cancelLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      suppressNextClickRef.current = true;
      longPressTimerRef.current = null;
      if (onLongPressSelect) {
        onLongPressSelect(pin.id);
      } else {
        onToggleSelect(pin.id);
      }
    }, 440);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // Long-press drag cancel check
    if (pressStartPosRef.current && longPressTimerRef.current !== null) {
      const dx = Math.abs(e.clientX - pressStartPosRef.current.x);
      const dy = Math.abs(e.clientY - pressStartPosRef.current.y);
      if (dx > 8 || dy > 8) {
        cancelLongPress();
      }
    }
  };

  const handlePointerLeave = () => {
    cancelLongPress();
  };

  const handleCardActivate = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (isSelectMode) {
      onToggleSelect(pin.id);
      return;
    }
    onOpenLightbox({ ...pin, width: displayWidth, height: displayHeight }, true);
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setImgLoaded(true);
    const nw = e.currentTarget.naturalWidth;
    const nh = e.currentTarget.naturalHeight;
    if (nw > 0 && nh > 0) {
      const currentArea = (pin.width || 0) * (pin.height || 0);
      const loadedArea = nw * nh;
      // Never downgrade full-resolution 2K/4K metadata using a smaller grid thumbnail
      if (currentArea <= 0 || loadedArea > currentArea) {
        setNaturalDims({ width: nw, height: nh });
        if (!imgSrc.includes('/736x/')) {
          onDimensionsLoaded?.(pin.id, nw, nh);
        }
      }
    }
  };

  const handleImageError = () => {
    if (fallbackStep === 0 && pin.imageUrl && pin.imageUrl !== imgSrc) {
      setFallbackStep(1);
      setImgSrc(pin.imageUrl);
    } else if (
      fallbackStep < 2 &&
      (pin.fallbackUrl || pin.imageUrl).startsWith('https://')
    ) {
      setFallbackStep(2);
      const target = pin.fallbackUrl || pin.imageUrl;
      setImgSrc(`/api/download?url=${encodeURIComponent(target)}&inline=1`);
    } else {
      setImgFailed(true);
    }
  };

  return (
    <motion.article
      initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
      transition={{
        duration: prefersReducedMotion ? 0 : M3_DURATION,
        delay: entranceDelay,
        ease: M3_EASE,
      }}
      style={
        isClosingMorph
          ? { position: 'relative', zIndex: 25 }
          : { contain: 'style' }
      }
      className="group relative aspect-[9/19.5] w-full min-w-0 rounded-2xl md:hover:z-10"
    >
      <div
        role="button"
        tabIndex={0}
        data-pin-card-id={pin.id}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={cancelLongPress}
        onPointerCancel={handlePointerLeave}
        onPointerLeave={handlePointerLeave}
        onContextMenu={(e) => {
          if (isSelectMode || suppressNextClickRef.current) {
            e.preventDefault();
          }
        }}
        onClick={handleCardActivate}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardActivate();
          }
        }}
        aria-label={
          isSelectMode
            ? `${isSelected ? 'Deselect' : 'Select'} wallpaper ${pin.title}`
            : `Preview wallpaper ${pin.title}`
        }
        className={`relative h-full w-full cursor-pointer overflow-hidden rounded-2xl select-none shadow-sm transform-gpu transition-[transform,box-shadow] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none md:hover:scale-[1.02] md:hover:shadow-md active:scale-[0.97] motion-reduce:hover:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] ${
          isActiveInLightbox
            ? 'pointer-events-none'
            : isSelected
            ? 'ring-2 ring-[var(--pg-sage)] ring-offset-2 ring-offset-[var(--pg-canvas)] shadow-md'
            : isRecentlyApplied || isHighlighted
            ? 'ring-2 ring-[var(--pg-primary)]/75 ring-offset-1 ring-offset-[var(--pg-canvas)]'
            : ''
        }`}
      >
        <motion.div
          layoutId={prefersReducedMotion ? undefined : `pin-shared-media-${pin.id}`}
          transition={{
            layout: {
              type: 'spring',
              stiffness: 330,
              damping: 32,
              mass: 0.85,
            },
          }}
          style={{
            borderRadius: 16,
            backgroundColor: pin.dominantColor || 'var(--pg-surface-alt)',
          }}
          className="relative h-full w-full overflow-hidden rounded-2xl"
        >
        {/* Subtle Material 3 shimmer backdrop while image streams in */}
        {!imgLoaded && !imgFailed && (
          <div
            aria-hidden="true"
            className="pg-skeleton-shimmer absolute inset-0 rounded-2xl"
          />
        )}

        {!imgFailed ? (
          <img
            ref={imgRef}
            src={imgSrc}
            alt={pin.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onLoad={handleImageLoad}
            onError={handleImageError}
            className={`h-full w-full object-cover object-center transform-gpu transition-[filter,transform,opacity] duration-500 ease-out motion-reduce:transition-opacity md:group-hover:scale-[1.04] motion-reduce:group-hover:scale-100 ${
              imgLoaded
                ? 'opacity-100 blur-0 scale-100'
                : 'opacity-0 blur-md scale-[1.04]'
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--pg-surface-alt)] p-3 text-center text-[var(--pg-ink)]">
            <ImageOff className="h-5 w-5 text-[var(--pg-muted)]" aria-hidden="true" />
            <span className="line-clamp-2 text-[10px] font-semibold">{pin.title}</span>
          </div>
        )}

        {/* Selected subtle tint scrim */}
        {isSelected && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[3] bg-[var(--pg-sage)]/18 transition-opacity"
          />
        )}

        {/* Live Realistic Translucent Lockscreen Clock + Date & Bottom Flashlight/Camera Indicators */}
        <AnimatePresence>
          {lockscreenSim && !imgFailed && (
            <motion.div
              key="grid-lockscreen-overlay"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 z-[5] flex flex-col items-center justify-between bg-gradient-to-b from-black/48 via-transparent to-black/58 text-white select-none ${
                isUltra ? 'px-1.5 py-2' : 'px-2.5 py-3'
              }`}
            >
              <div
                className={`${
                  isUltra ? 'mt-1' : 'mt-2'
                } flex w-full flex-col items-center text-center drop-shadow-[0_2px_10px_rgba(0,0,0,0.78)]`}
              >
                <Lock className={`${isUltra ? 'mb-0.5 h-2 w-2' : 'mb-0.5 h-2.5 w-2.5'} text-white/85`} />
                <span
                  className={`${
                    isUltra
                      ? 'text-[7px] leading-tight'
                      : isDense
                        ? 'text-[8.5px] sm:text-[9.5px] leading-tight'
                        : 'text-[10px] sm:text-[11px] leading-tight'
                  } max-w-full truncate font-semibold tracking-wide text-white/90`}
                >
                  {dateText}
                </span>
                <span
                  className={`font-display tabular-nums ${
                    isUltra
                      ? 'text-[17px]'
                      : isDense
                        ? 'text-[22px] sm:text-[26px]'
                        : 'text-3xl sm:text-4xl'
                  } font-bold tracking-tight leading-none mt-0.5 text-white`}
                >
                  {timeText}
                </span>
              </div>

              <div className="flex w-full flex-col gap-1.5">
                <div className="flex items-center justify-between px-1">
                  <span
                    className={`flex ${
                      isUltra ? 'h-4 w-4' : 'h-5 w-5 sm:h-6 sm:w-6'
                    } items-center justify-center rounded-full bg-black/45 text-white/90 backdrop-blur-md border border-white/20`}
                  >
                    <Flashlight className={isUltra ? 'h-2 w-2' : 'h-2.5 w-2.5'} />
                  </span>
                  <span
                    className={`flex ${
                      isUltra ? 'h-4 w-4' : 'h-5 w-5 sm:h-6 sm:w-6'
                    } items-center justify-center rounded-full bg-black/45 text-white/90 backdrop-blur-md border border-white/20`}
                  >
                    <Camera className={isUltra ? 'h-2 w-2' : 'h-2.5 w-2.5'} />
                  </span>
                </div>
                <div className={`mx-auto h-0.5 ${isUltra ? 'w-6' : 'w-9'} rounded-full bg-white/80`} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Selection Mode Checkmark Badge (Revealed ONLY when Select mode is active or card is selected) */}
        {showSelectionChrome && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(pin.id);
            }}
            aria-label={isSelected ? `Deselect ${pin.title}` : `Select ${pin.title}`}
            aria-pressed={isSelected}
            className={`absolute top-2 left-2 z-20 flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] transition-all duration-150 active:scale-90 cursor-pointer ${
              isSelected
                ? 'border-white bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-md scale-100'
                : 'border-white/85 bg-black/35 text-transparent backdrop-blur-md hover:bg-black/50'
            }`}
          >
            <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
          </button>
        )}

        {/* Subtle translucent Active Wallpaper indicator when currently applied */}
        {!showSelectionChrome && !lockscreenSim && activeWallpaperLabel && (
          <span
            aria-label={`Active ${activeWallpaperLabel} wallpaper`}
            className="pointer-events-none absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-[var(--pg-sage)]/95 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[var(--pg-sage-ink)] shadow-sm backdrop-blur-md"
          >
            <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
            <span>{activeWallpaperLabel}</span>
          </span>
        )}

        {/* Subtle translucent Video indicator ONLY on video wallpaper pins */}
        {!showSelectionChrome &&
          !lockscreenSim &&
          !activeWallpaperLabel &&
          (pin.mediaType === 'video' || Boolean(pin.videoUrl)) && (
            <span
              aria-label="Video wallpaper"
              className="pointer-events-none absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/95 backdrop-blur-md"
            >
              <Film className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Loop</span>
            </span>
          )}

        {/* Uniform bottom gradient scrim for crisp 4K / 2K / AMOLED / DUAL badges and aligned heart button */}
        {!imgFailed && !lockscreenSim && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] h-24 bg-gradient-to-t from-black/82 via-black/32 to-transparent"
          />
        )}

        {/* Unified bottom bar: consistent resolution/AMOLED metric + DUAL badge left, action buttons right */}
        {!showSelectionChrome && !lockscreenSim && (
          <div
            className="absolute inset-x-1.5 bottom-1.5 sm:inset-x-2 sm:bottom-2 z-10 flex items-end justify-between gap-1"
          >
            <div className="pointer-events-none flex min-w-0 flex-wrap-reverse items-center gap-1">
              <span
                aria-label={
                  qualifiesAmoled && resolvedAmoledPct !== null
                    ? `${trueResTier} resolution, ${resolvedAmoledPct}% AMOLED true-black pixels`
                    : `Wallpaper tier ${unifiedMetricLabel}`
                }
                className={`inline-flex shrink-0 items-center rounded-full font-mono font-bold tracking-wide shadow-sm backdrop-blur-md border tabular-nums whitespace-nowrap ${
                  isUltra
                    ? 'px-1.5 py-0.5 text-[7.5px]'
                    : isDense
                      ? 'px-1.5 py-0.5 text-[7.5px] sm:text-[8.5px]'
                      : 'px-2 py-0.5 text-[9px]'
                } ${
                  qualifiesAmoled
                    ? 'bg-black/75 text-emerald-300 border-emerald-400/30'
                    : 'bg-black/65 text-white border-white/15'
                }`}
              >
                {unifiedMetricLabel}
              </span>
              {hasDualPair && (
                <span
                  aria-label="Dual Lock and Home wallpaper pair"
                  className={`inline-flex shrink-0 items-center gap-0.5 rounded-full bg-black/68 font-mono font-bold tracking-wider text-sky-200 shadow-sm backdrop-blur-md border border-sky-300/25 whitespace-nowrap ${
                    isDense ? 'px-1.5 py-0.5 text-[7.5px] sm:text-[8px]' : 'px-1.5 py-0.5 text-[8.5px]'
                  }`}
                >
                  <Layers className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  <span>DUAL</span>
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {onOpenInStudio && !isUltra && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic(10);
                    onOpenInStudio({ ...pin, width: displayWidth, height: displayHeight });
                  }}
                  aria-label={`Edit ${pin.title} in Wallpaper Studio`}
                  title="Edit in Studio"
                  className={`shrink-0 flex ${
                    isDense ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-8 w-8'
                  } items-center justify-center rounded-full bg-black/40 text-white/92 backdrop-blur-md transition-[transform,background-color,color] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-black/65 hover:text-white active:scale-[0.97] cursor-pointer`}
                >
                  <Sliders
                    className={isDense ? 'h-3 w-3 sm:h-3.5 sm:w-3.5' : 'h-3.5 w-3.5'}
                    aria-hidden="true"
                  />
                </button>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic(10);
                  if (!isFavorite) {
                    setHeartPulseKey((k) => k + 1);
                  }
                  onToggleFavorite(pin);
                }}
                aria-label={
                  isFavorite
                    ? `Remove ${pin.title} from favorites`
                    : `Save ${pin.title} to favorites`
                }
                aria-pressed={isFavorite}
                className={`shrink-0 flex ${
                  isUltra ? 'h-6 w-6' : isDense ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-8 w-8'
                } items-center justify-center rounded-full backdrop-blur-md transition-[transform,background-color,box-shadow] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.97] cursor-pointer ${
                  isFavorite
                    ? 'bg-[var(--pg-primary)]/95 text-white shadow-sm'
                    : 'bg-black/40 text-white/95 hover:bg-black/60'
                }`}
              >
                <motion.span
                  key={heartPulseKey}
                  initial={
                    heartPulseKey > 0 && !prefersReducedMotion
                      ? { scale: 0.72 }
                      : false
                  }
                  animate={
                    heartPulseKey > 0 && !prefersReducedMotion
                      ? { scale: [0.72, 1.28, 1] }
                      : { scale: 1 }
                  }
                  transition={{
                    duration: prefersReducedMotion ? 0 : M3_DURATION,
                    ease: M3_EASE,
                  }}
                  className="flex items-center justify-center"
                >
                  <Heart
                    className={`${
                      isUltra ? 'h-3 w-3' : isDense ? 'h-3.5 w-3.5 sm:h-4 sm:w-4' : 'h-4 w-4'
                    } ${isFavorite ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                </motion.span>
              </button>
            </div>
          </div>
        )}
        </motion.div>
      </div>
    </motion.article>
  );
});
