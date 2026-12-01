import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Camera,
  Download,
  Flashlight,
  Heart,
  Home,
  Loader2,
  Lock,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { PinItem } from '../types/pin';
import { estimatePinAmoledPercent, getTrueResolutionTier } from '../services/cacheService';
import {
  decodeWallpaperImage,
  getDecodedAssetSync,
  getFastGridThumbnailUrl,
} from '../services/imagePrefetchService';

type ComparePreviewMode = 'clean' | 'lock' | 'home';

interface CompareWallpapersModalProps {
  isOpen: boolean;
  pins: PinItem[];
  favoriteIds: Set<string>;
  onClose: () => void;
  onToggleFavorite: (pin: PinItem) => void;
  onDownload: (pin: PinItem, index: number) => Promise<void>;
  onOpenInStudio: (pin: PinItem) => void;
}

function formatClockAndDate(date: Date): { timeText: string; dateText: string } {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return {
    timeText: `${String(displayHour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    dateText: date.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }),
  };
}

interface CompareSlotProps {
  pin: PinItem;
  slotIndex: number;
  label: string;
  previewMode: ComparePreviewMode;
  isFavorite: boolean;
  timeText: string;
  dateText: string;
  onToggleFavorite: (pin: PinItem) => void;
  onDownload: (pin: PinItem, index: number) => Promise<void>;
  onOpenInStudio: (pin: PinItem) => void;
}

function ComparePhoneSlot({
  pin,
  slotIndex,
  label,
  previewMode,
  isFavorite,
  timeText,
  dateText,
  onToggleFavorite,
  onDownload,
  onOpenInStudio,
}: CompareSlotProps) {
  const fastThumb = getFastGridThumbnailUrl(pin);
  const [highResUrl, setHighResUrl] = useState<string | null>(
    () => getDecodedAssetSync(pin)?.url || null
  );
  const [isDownloading, setIsDownloading] = useState(false);

  // Load the full 4K asset only when actively opened in the comparison modal
  useEffect(() => {
    const sync = getDecodedAssetSync(pin);
    if (sync?.url) {
      setHighResUrl(sync.url);
      return;
    }
    setHighResUrl(null);
    const controller = new AbortController();
    void decodeWallpaperImage(pin, controller.signal).then((asset) => {
      if (!controller.signal.aborted && asset?.url) {
        setHighResUrl(asset.url);
      }
    });
    return () => controller.abort();
  }, [pin]);

  const activeSrc = highResUrl || fastThumb || pin.imageUrl;
  const tier = getTrueResolutionTier(pin.width, pin.height);
  const amoledPct = estimatePinAmoledPercent(pin);

  const handleDownloadClick = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      await onDownload(pin, slotIndex);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col items-center gap-2.5">
      {/* Compact slot header */}
      <div className="flex w-full items-center justify-between gap-1.5 px-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[var(--pg-muted)] uppercase">
          <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[var(--pg-surface-alt)] font-mono text-[10px] font-extrabold text-[var(--pg-ink)] border border-[var(--pg-border)]">
            {label}
          </span>
          <span className="truncate max-w-[115px] sm:max-w-[180px] normal-case text-[var(--pg-ink)]">
            {pin.title}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[10px] font-bold text-[var(--pg-muted)] tabular-nums">
          {tier} · {amoledPct}% OLED
        </span>
      </div>

      {/* Sleek 9:19.5 Phone Comparison Frame */}
      <div
        className="relative aspect-[9/19.5] w-full max-h-[58vh] overflow-hidden rounded-[22px] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg"
        style={{ backgroundColor: pin.dominantColor || '#0D0E12' }}
      >
        <img
          src={activeSrc}
          alt={pin.title}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center"
        />

        {/* Subtle pill showing full 4K upgrade readiness */}
        {!highResUrl && pin.fallbackUrl && pin.fallbackUrl !== pin.imageUrl && (
          <div className="pointer-events-none absolute top-2 right-2 z-10 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[9px] font-semibold text-white/90 backdrop-blur-md">
            <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
            <span>4K</span>
          </div>
        )}

        {/* Lockscreen Clock & Date Overlay */}
        {previewMode === 'lock' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-between bg-gradient-to-b from-black/45 via-transparent to-black/55 px-3 py-4 text-white select-none"
          >
            <div className="mt-2 flex flex-col items-center text-center drop-shadow-[0_2px_12px_rgba(0,0,0,0.75)]">
              <Lock className="mb-1 h-3 w-3 text-white/85" />
              <span className="text-[10px] sm:text-xs font-medium tracking-wide text-white/90">
                {dateText}
              </span>
              <span className="mt-0.5 font-display text-3xl sm:text-5xl font-bold leading-none tracking-tight tabular-nums text-white">
                {timeText}
              </span>
            </div>
            <div className="flex w-full flex-col gap-2">
              <div className="flex items-center justify-between px-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/90 backdrop-blur-md">
                  <Flashlight className="h-3.5 w-3.5" />
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/90 backdrop-blur-md">
                  <Camera className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mx-auto h-1 w-14 rounded-full bg-white/80" />
            </div>
          </div>
        )}

        {/* Home Screen App Grid & Dock Overlay */}
        {previewMode === 'home' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between bg-gradient-to-b from-black/20 via-transparent to-black/35 p-3 text-white select-none"
          >
            <div className="mt-2 space-y-2.5">
              {/* Miniature weather/clock widget */}
              <div className="rounded-2xl border border-white/20 bg-black/30 px-3 py-2 backdrop-blur-md">
                <div className="flex items-baseline justify-between">
                  <span className="font-display text-lg sm:text-xl font-bold tabular-nums">
                    {timeText}
                  </span>
                  <span className="text-[10px] font-semibold text-white/80">{dateText}</span>
                </div>
              </div>
              {/* 4x2 app icon grid */}
              <div className="grid grid-cols-4 gap-2 px-1">
                {['#38BDF8', '#34D399', '#F59E0B', '#F472B6', '#A78BFA', '#FB7185', '#2DD4BF', '#60A5FA'].map(
                  (bg, idx) => (
                    <div key={idx} className="flex flex-col items-center gap-1">
                      <span
                        className="h-6 w-6 sm:h-8 sm:w-8 rounded-[9px] border border-white/25 shadow-sm"
                        style={{ backgroundColor: bg, opacity: 0.9 }}
                      />
                      <span className="h-1 w-4 rounded-full bg-white/65" />
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Frosted bottom dock */}
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-2 rounded-2xl border border-white/20 bg-black/35 p-2 backdrop-blur-md">
                {['#22C55E', '#3B82F6', '#F97316', '#EAB308'].map((bg, idx) => (
                  <span
                    key={idx}
                    className="mx-auto h-6 w-6 sm:h-7 sm:w-7 rounded-[9px] border border-white/25"
                    style={{ backgroundColor: bg }}
                  />
                ))}
              </div>
              <div className="mx-auto h-1 w-14 rounded-full bg-white/80" />
            </div>
          </div>
        )}
      </div>

      {/* Resolution spec + quick actions */}
      <div className="flex w-full items-center justify-between gap-1.5 px-0.5">
        <span className="font-mono text-[10px] font-semibold text-[var(--pg-muted)] tabular-nums truncate">
          {pin.width}×{pin.height}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onToggleFavorite(pin)}
            aria-label={isFavorite ? `Remove ${pin.title} from favorites` : `Save ${pin.title} to favorites`}
            aria-pressed={isFavorite}
            className={`flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] transition-all active:scale-95 cursor-pointer ${
              isFavorite
                ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]'
                : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onOpenInStudio(pin)}
            aria-label={`Open ${pin.title} in Studio`}
            title="Edit in Studio"
            className="flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] transition-all hover:bg-[var(--pg-surface-alt)] active:scale-95 cursor-pointer"
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadClick()}
            disabled={isDownloading}
            aria-label={`Download ${pin.title}`}
            title="Download full 4K wallpaper"
            className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--pg-primary)] px-2.5 text-[11px] font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-primary-hover)] active:scale-95 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Save</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function CompareWallpapersModal({
  isOpen,
  pins,
  favoriteIds,
  onClose,
  onToggleFavorite,
  onDownload,
  onOpenInStudio,
}: CompareWallpapersModalProps) {
  const [previewMode, setPreviewMode] = useState<ComparePreviewMode>('lock');
  const [swapped, setSwapped] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!isOpen) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 20000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const validPair = pins.length >= 2 ? (swapped ? [pins[1], pins[0]] : [pins[0], pins[1]]) : null;
  const { timeText, dateText } = formatClockAndDate(now);

  return (
    <AnimatePresence>
      {isOpen && validPair && (
        <motion.div
          key="compare-wallpapers-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          role="dialog"
          aria-modal="true"
          aria-label="Compare two wallpapers side-by-side"
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pg-backdrop)] p-3 sm:p-5 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-ink)] shadow-pg-xl"
          >
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-[var(--pg-border)] px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-bold tracking-tight text-[var(--pg-ink)]">
                  Side-by-Side Compare
                </h2>
                <p className="text-[11px] font-medium text-[var(--pg-muted)]">
                  Judge clock contrast, icon clarity &amp; 4K framing together
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Shared Preview Mode Switcher */}
                <div
                  role="tablist"
                  aria-label="Preview overlay mode"
                  className="inline-flex items-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)] p-0.5"
                >
                  {(
                    [
                      { id: 'clean', label: 'Clean', icon: Sparkles },
                      { id: 'lock', label: 'Lock', icon: Lock },
                      { id: 'home', label: 'Home', icon: Home },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => {
                    const active = previewMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setPreviewMode(id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm'
                            : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                        }`}
                      >
                        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setSwapped((prev) => !prev)}
                  title="Swap left and right wallpapers"
                  aria-label="Swap left and right wallpapers"
                  className="flex h-8.5 w-8.5 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-surface-alt)] active:scale-95 cursor-pointer"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close comparison"
                  className="flex h-8.5 w-8.5 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-surface-alt)] active:scale-95 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Split-Screen Canvas */}
            <div className="overflow-y-auto px-3.5 py-4 sm:px-5 sm:py-5">
              <div className="grid grid-cols-2 items-start gap-3 sm:gap-5">
                <ComparePhoneSlot
                  pin={validPair[0]}
                  slotIndex={0}
                  label="A"
                  previewMode={previewMode}
                  isFavorite={favoriteIds.has(validPair[0].id)}
                  timeText={timeText}
                  dateText={dateText}
                  onToggleFavorite={onToggleFavorite}
                  onDownload={onDownload}
                  onOpenInStudio={(p) => {
                    onClose();
                    onOpenInStudio(p);
                  }}
                />
                <ComparePhoneSlot
                  pin={validPair[1]}
                  slotIndex={1}
                  label="B"
                  previewMode={previewMode}
                  isFavorite={favoriteIds.has(validPair[1].id)}
                  timeText={timeText}
                  dateText={dateText}
                  onToggleFavorite={onToggleFavorite}
                  onDownload={onDownload}
                  onOpenInStudio={(p) => {
                    onClose();
                    onOpenInStudio(p);
                  }}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
