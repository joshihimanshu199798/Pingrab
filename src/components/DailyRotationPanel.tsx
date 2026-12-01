import React, { useMemo } from 'react';
import {
  CalendarClock,
  Check,
  Clock,
  Film,
  Folder,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  computeNextScheduledAt,
  formatHour12,
  getEligibleRotationPins,
  isPinVideo,
} from '../services/dailyRotationService';
import { formatRelativeTime } from '../services/cacheService';
import {
  DailyWallpaperConfig,
  PinItem,
  RotationCadence,
  SmartCollection,
} from '../types/pin';

interface DailyRotationPanelProps {
  config: DailyWallpaperConfig;
  favorites: PinItem[];
  collections: SmartCollection[];
  extraKnownPins?: PinItem[];
  onUpdateConfig: (patch: Partial<DailyWallpaperConfig>) => void;
  onRotateNow: () => void;
  onPreviewPin?: (pin: PinItem) => void;
  compact?: boolean;
}

const CADENCE_OPTIONS: Array<{ value: RotationCadence; label: string }> = [
  { value: 'daily-hour', label: 'Daily at hour' },
  { value: 'every-12h', label: 'Every 12 Hours' },
  { value: 'every-24h', label: 'Every 24 Hours' },
  { value: 'on-app-open', label: 'On App Open' },
];

export function DailyRotationPanel({
  config,
  favorites,
  collections,
  extraKnownPins = [],
  onUpdateConfig,
  onRotateNow,
  onPreviewPin,
  compact = false,
}: DailyRotationPanelProps) {
  const eligiblePins = useMemo(
    () => getEligibleRotationPins(config, favorites, collections, extraKnownPins),
    [config, favorites, collections, extraKnownPins]
  );

  const seenInPoolCount = useMemo(() => {
    const eligibleSet = new Set(eligiblePins.map((p) => p.id));
    return config.seenPinIds.filter((id) => eligibleSet.has(id)).length;
  }, [config.seenPinIds, eligiblePins]);

  const activePin = useMemo(() => {
    if (config.activePinId) {
      const found =
        eligiblePins.find((p) => p.id === config.activePinId) ||
        favorites.find((p) => p.id === config.activePinId) ||
        extraKnownPins.find((p) => p.id === config.activePinId);
      if (found) return found;
    }
    return config.activePinSnapshot;
  }, [config.activePinId, config.activePinSnapshot, eligiblePins, favorites, extraKnownPins]);

  const nextScheduleLabel = useMemo(() => {
    if (!config.enabled) return 'Paused';
    if (config.cadence === 'on-app-open') return 'Next app open';
    const nextTs =
      config.nextScheduledAt ||
      computeNextScheduledAt(config.cadence, config.dailyHour, Date.now());
    if (!nextTs) return 'Scheduled';
    const d = new Date(nextTs);
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }, [config.enabled, config.cadence, config.dailyHour, config.nextScheduledAt]);

  return (
    <div className={`space-y-3 ${compact ? 'text-xs' : 'text-xs sm:text-sm'}`}>
      {/* Master Enable/Disable Header + Eligible Pool Count */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/75 px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-extrabold text-[var(--pg-ink)] text-xs">
            <CalendarClock className="h-3.5 w-3.5 text-[var(--pg-sage)] shrink-0" />
            <span className="truncate">Daily Auto-Rotate</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-[var(--pg-muted)] tabular-nums">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pg-sage)]/18 px-2 py-0.5 text-[var(--pg-sage)] font-bold">
              {eligiblePins.length} eligible
            </span>
            {config.enabled && (
              <>
                <span aria-hidden="true">·</span>
                <span>Next: {nextScheduleLabel}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          aria-label="Enable daily wallpaper auto-rotation"
          onClick={() =>
            onUpdateConfig({
              enabled: !config.enabled,
              nextScheduledAt: !config.enabled
                ? computeNextScheduledAt(config.cadence, config.dailyHour, Date.now())
                : config.nextScheduledAt,
            })
          }
          className={`relative inline-flex h-6.5 w-11.5 shrink-0 cursor-pointer rounded-full border-[1.5px] transition-colors duration-200 ${
            config.enabled
              ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)]'
              : 'border-[var(--pg-border)] bg-[var(--pg-surface)]'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-4.5 w-4.5 mt-0.5 transform rounded-full bg-[var(--pg-surface-white)] shadow-sm transition duration-200 ${
              config.enabled ? 'translate-x-5.5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {/* Active Scheduled Wallpaper Card + Instant Rotate Now */}
      <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/55 p-2.5">
        <div className="flex items-center gap-2.5">
          {activePin ? (
            <button
              type="button"
              onClick={() => onPreviewPin?.(activePin)}
              className="relative h-16 w-10 shrink-0 overflow-hidden rounded-xl bg-[var(--pg-surface-alt)] shadow-sm cursor-pointer group"
              title="Preview active scheduled wallpaper"
            >
              <img
                src={activePin.fallbackUrl || activePin.imageUrl}
                alt={activePin.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            </button>
          ) : (
            <div className="flex h-16 w-10 shrink-0 items-center justify-center rounded-xl border border-dashed border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-muted)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--pg-sage)]">
                Active Scheduled
              </span>
              {activePin && (
                <span className="rounded-full bg-[var(--pg-surface)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[var(--pg-muted)]">
                  {isPinVideo(activePin) ? 'Video' : 'Photo'}
                </span>
              )}
            </div>
            <p className="truncate text-xs font-bold text-[var(--pg-ink)] mt-0.5">
              {activePin ? activePin.title : 'Tap Rotate Now to pick first wallpaper'}
            </p>
            <div className="mt-1 flex items-center gap-2 font-mono text-[10px] font-medium text-[var(--pg-muted)] tabular-nums">
              <span>
                Queue {Math.min(seenInPoolCount, eligiblePins.length)}/{eligiblePins.length}
              </span>
              {config.lastRotatedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Rotated {formatRelativeTime(config.lastRotatedAt)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={onRotateNow}
            disabled={eligiblePins.length === 0}
            className="flex h-8.5 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--pg-primary)] px-3 text-[11px] font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Rotate Now</span>
          </button>

          {activePin && onPreviewPin && (
            <button
              type="button"
              onClick={() => onPreviewPin(activePin)}
              className="flex h-8.5 items-center justify-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 text-[11px] font-bold text-[var(--pg-ink)] transition-all hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] cursor-pointer"
            >
              Load
            </button>
          )}
        </div>
      </div>

      {/* Source Pool Selector */}
      <div className="space-y-1">
        <label className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--pg-muted)]">
          <Folder className="h-3 w-3 text-[var(--pg-sage)]" aria-hidden="true" />
          <span>Wallpaper Source</span>
        </label>
        <select
          aria-label="Daily rotation source pool"
          value={config.source}
          onChange={(e) => onUpdateConfig({ source: e.target.value })}
          className="h-9 w-full rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 text-xs font-bold text-[var(--pg-ink)] focus:border-[var(--pg-sage)] focus:outline-none cursor-pointer"
        >
          <option value="all-stash">
            All Saved Stash ({favorites.length} saved)
          </option>
          {collections.map((col) => (
            <option key={col.id} value={col.id}>
              Board: {col.name} ({col.pinIds.length})
            </option>
          ))}
        </select>
      </div>

      {/* Content Type Filters */}
      <div className="space-y-1.5">
        <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[var(--pg-muted)]">
          Content Types
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {[
            {
              key: 'includePhotos' as const,
              label: 'Photos',
              active: config.includePhotos,
              Icon: ImageIcon,
            },
            {
              key: 'includeVideos' as const,
              label: 'Videos',
              active: config.includeVideos,
              Icon: Film,
            },
          ].map(({ key, label, active, Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => onUpdateConfig({ [key]: !active })}
              className={`flex h-8 items-center justify-center gap-1 rounded-full border text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                active
                  ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-sm'
                  : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
              }`}
            >
              {active ? (
                <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Rotation Cadence + Hour Picker */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--pg-muted)]">
          <Clock className="h-3 w-3 text-[var(--pg-primary)]" aria-hidden="true" />
          <span>Rotation Cadence</span>
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {CADENCE_OPTIONS.map((opt) => {
            const active = config.cadence === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    cadence: opt.value,
                    nextScheduledAt: computeNextScheduledAt(
                      opt.value,
                      config.dailyHour,
                      Date.now()
                    ),
                  })
                }
                className={`h-8 rounded-xl border px-2 text-[11px] font-bold transition-all active:scale-[0.98] cursor-pointer truncate ${
                  active
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-sm'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {config.cadence === 'daily-hour' && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-semibold text-[var(--pg-muted)]">
              Daily trigger hour
            </span>
            <select
              aria-label="Daily rotation trigger hour"
              value={config.dailyHour}
              onChange={(e) => {
                const hour = Number(e.target.value);
                onUpdateConfig({
                  dailyHour: hour,
                  nextScheduledAt: computeNextScheduledAt('daily-hour', hour, Date.now()),
                });
              }}
              className="h-8 rounded-lg border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-2.5 font-mono text-[11px] font-bold text-[var(--pg-ink)] focus:border-[var(--pg-sage)] focus:outline-none cursor-pointer"
            >
              {Array.from({ length: 24 }).map((_, h) => (
                <option key={h} value={h}>
                  {formatHour12(h)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
}
