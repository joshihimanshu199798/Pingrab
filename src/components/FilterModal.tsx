import {
  CheckSquare,
  Grid3x3,
  Palette,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Vibrate,
  X,
} from 'lucide-react';
import {
  AspectFilter,
  GridDensity,
  ResolutionFilter,
  SortOption,
} from '../types/pin';

export const COLOR_PALETTE_SWATCHES = [
  { id: null, label: 'All Colors', hex: '#6B7280' },
  { id: 'amoled', label: 'Pure Black (#000000)', hex: '#000000' },
  { id: 'crimson', label: 'Crimson', hex: '#DC2626' },
  { id: 'cobalt', label: 'Cobalt Blue', hex: '#2563EB' },
  { id: 'emerald', label: 'Emerald', hex: '#10B981' },
  { id: 'gold', label: 'Warm Gold', hex: '#F59E0B' },
  { id: 'monochrome', label: 'Monochrome', hex: '#71717A' },
  { id: 'purple', label: 'Royal Purple', hex: '#7C3AED' },
  { id: 'cyberpunk', label: 'Cyberpunk Neon', hex: '#06B6D4' },
];

interface FilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  aspectFilter: AspectFilter;
  onAspectChange: (aspect: AspectFilter) => void;
  resolutionFilter: ResolutionFilter;
  onResolutionFilterChange: (res: ResolutionFilter) => void;
  colorPaletteFilter: string | null;
  onColorPaletteChange: (paletteId: string | null) => void;
  gridDensity: GridDensity;
  onGridDensityChange: (density: GridDensity) => void;
  hdOnly: boolean;
  onToggleHdOnly: () => void;
  cleanFeedEnabled: boolean;
  onToggleCleanFeed: () => void;
  blockedDomains?: string[];
  isSelectMode: boolean;
  onToggleSelectMode: () => void;
  hapticsEnabled?: boolean;
  onToggleHaptics?: () => void;
  totalCount: number;
  onSelectTop10: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  selectedCount: number;
}

const SORT_OPTIONS: Array<{ value: SortOption; label: string }> = [
  { value: 'fresh', label: 'Fresh Mix (Unseen First)' },
  { value: 'popular', label: 'Popular & Trending' },
  { value: 'newest', label: 'Newest Additions' },
  { value: 'amoled', label: 'AMOLED % (Darkest First)' },
  { value: 'vertical-first', label: '9:16 Phone Wallpapers First' },
  { value: 'highest-res', label: 'Highest 4K / HD Resolution' },
  { value: 'best-match', label: 'Best Match' },
];

const ASPECT_OPTIONS: Array<{ value: AspectFilter; label: string }> = [
  { value: 'all', label: 'All Aspect Ratios' },
  { value: 'phone-9-16', label: '9:16 Phone Lockscreen' },
  { value: 'portrait', label: 'Portrait' },
  { value: 'square', label: 'Square' },
  { value: 'landscape', label: 'Desktop / Landscape' },
];

const RESOLUTION_OPTIONS: Array<{ value: ResolutionFilter; label: string }> = [
  { value: 'all', label: 'All Resolutions' },
  { value: 'hd-720p', label: 'HD 720p+' },
  { value: 'fhd-1080p', label: 'Full HD 1080p+' },
  { value: 'qhd-2k', label: '2K QHD (1440p+)' },
  { value: 'uhd-4k', label: 'True 4K UHD' },
];

const GRID_DENSITY_OPTIONS: Array<{
  value: GridDensity;
  label: string;
  sublabel: string;
}> = [
  { value: 'standard', label: '2× Standard', sublabel: 'Large cards' },
  { value: 'compact', label: '3× Compact', sublabel: 'More wallpapers' },
  { value: 'ultra', label: '4× Ultra Grid', sublabel: 'Maximum view' },
];

export function FilterModal({
  isOpen,
  onClose,
  sortBy,
  onSortChange,
  aspectFilter,
  onAspectChange,
  resolutionFilter,
  onResolutionFilterChange,
  colorPaletteFilter,
  onColorPaletteChange,
  gridDensity,
  onGridDensityChange,
  hdOnly,
  onToggleHdOnly,
  cleanFeedEnabled,
  onToggleCleanFeed,
  blockedDomains = ['amazon', 'flipkart', 'myntra', 'temu', 'shutterstock'],
  isSelectMode,
  onToggleSelectMode,
  hapticsEnabled = true,
  onToggleHaptics,
  totalCount,
  onSelectTop10,
  onSelectAll,
  onClearSelection,
  selectedCount,
}: FilterModalProps) {
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-[var(--pg-backdrop)] backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-full sm:max-w-lg rounded-t-[24px] sm:rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-5 sm:p-6 shadow-pg-xl text-[var(--pg-ink)] max-h-[88vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b-[1.5px] border-[var(--pg-border)] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-pg-sm">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-base font-extrabold tracking-tight text-[var(--pg-ink)]">
              Filters, Resolution &amp; Grid Density
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters modal"
            className="flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:border-[var(--pg-primary)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] active:scale-95 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Grid Density / Columns Selector */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--pg-muted)] mb-2.5">
              <Grid3x3 className="h-3.5 w-3.5 text-[var(--pg-sage)]" />
              <span>Gallery Grid Density</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {GRID_DENSITY_OPTIONS.map((opt) => {
                const active = gridDensity === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onGridDensityChange(opt.value)}
                    className={`flex flex-col items-start rounded-2xl border-[1.5px] p-2.5 text-left shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                      active
                        ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                        : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                    }`}
                  >
                    <span className="text-xs font-extrabold">{opt.label}</span>
                    <span
                      className={`mt-0.5 text-[10px] font-medium ${
                        active ? 'opacity-85' : 'text-[var(--pg-muted)]'
                      }`}
                    >
                      {opt.sublabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Minimum Resolution Tier Filter */}
          <div className="border-t-[1.5px] border-[var(--pg-border-subtle)] pt-4">
            <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--pg-muted)] mb-2.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--pg-amber)]" />
              <span>Resolution Tier Filter</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {RESOLUTION_OPTIONS.map((opt) => {
                const active = resolutionFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onResolutionFilterChange(opt.value)}
                    className={`rounded-full border-[1.5px] px-3 py-2 text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] text-left truncate cursor-pointer ${
                      active
                        ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                        : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color Palette Aesthetic Filter */}
          <div className="border-t-[1.5px] border-[var(--pg-border-subtle)] pt-4">
            <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--pg-muted)] mb-2.5">
              <Palette className="h-3.5 w-3.5 text-[var(--pg-primary)]" />
              <span>Color Palette Aesthetic Filter</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {COLOR_PALETTE_SWATCHES.map((swatch) => {
                const active = colorPaletteFilter === swatch.id;
                return (
                  <button
                    key={swatch.label}
                    type="button"
                    onClick={() => onColorPaletteChange(swatch.id)}
                    className={`flex min-w-0 items-center gap-2 rounded-full border-[1.5px] px-2.5 py-2 text-left shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                      active
                        ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                        : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                    }`}
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <span className="text-[11px] font-bold truncate">{swatch.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sort By */}
          <div className="border-t-[1.5px] border-[var(--pg-border-subtle)] pt-4">
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--pg-muted)] mb-2">
              Sort Wallpapers
            </label>
            <div className="grid grid-cols-1 gap-2">
              {SORT_OPTIONS.map((opt) => {
                const active = sortBy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onSortChange(opt.value)}
                    className={`flex items-center justify-between rounded-2xl border-[1.5px] px-3.5 py-2.5 text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                      active
                        ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                        : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <span className="h-2.5 w-2.5 rounded-full bg-white/90" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Aspect Ratio Filter */}
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--pg-muted)] mb-2">
              Aspect Ratio Filter
            </label>
            <div className="grid grid-cols-2 gap-2">
              {ASPECT_OPTIONS.map((opt) => {
                const active = aspectFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onAspectChange(opt.value)}
                    className={`rounded-full border-[1.5px] px-3.5 py-2.5 text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] text-left truncate cursor-pointer ${
                      active
                        ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                        : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles: Clean Feed, HD Only, Batch Select Mode, & Haptic Feedback */}
          <div className="space-y-3 pt-3 border-t-[1.5px] border-[var(--pg-border-subtle)]">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--pg-ink)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--pg-sage)]" />
                  <span>Clean Feed (No AI / Ads)</span>
                </span>
                <span className="block text-[11px] font-medium text-[var(--pg-muted)]">
                  Hides product ads ({blockedDomains.slice(0, 4).join(', ')}, …), AI spam &amp; non-portrait tiles
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cleanFeedEnabled}
                onClick={onToggleCleanFeed}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-[1.5px] transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] ${
                  cleanFeedEnabled
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 mt-0.5 transform rounded-full bg-[var(--pg-surface-white)] shadow-sm transition duration-200 ease-in-out ${
                    cleanFeedEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <div className="min-w-0">
                <span className="block text-xs font-extrabold text-[var(--pg-ink)]">
                  HD &amp; 4K Originals Only
                </span>
                <span className="text-[11px] font-medium text-[var(--pg-muted)]">
                  Filter out standard resolution thumbnails
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hdOnly}
                onClick={onToggleHdOnly}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-[1.5px] transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] ${
                  hdOnly
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 mt-0.5 transform rounded-full bg-[var(--pg-surface-white)] shadow-sm transition duration-200 ease-in-out ${
                    hdOnly ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <div className="min-w-0">
                <span className="block text-xs font-extrabold text-[var(--pg-ink)]">
                  Batch Selection Mode
                </span>
                <span className="text-[11px] font-medium text-[var(--pg-muted)]">
                  Show checkboxes on wallpaper cards for bulk ZIP downloading
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isSelectMode}
                onClick={onToggleSelectMode}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-[1.5px] transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] ${
                  isSelectMode
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 mt-0.5 transform rounded-full bg-[var(--pg-surface-white)] shadow-sm transition duration-200 ease-in-out ${
                    isSelectMode ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {onToggleHaptics && (
              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--pg-ink)]">
                    <Vibrate className="h-3.5 w-3.5 text-[var(--pg-primary)]" />
                    <span>Haptic Feedback</span>
                  </span>
                  <span className="text-[11px] font-medium text-[var(--pg-muted)]">
                    Short vibration pulse when selecting or downloading wallpapers
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hapticsEnabled}
                  onClick={onToggleHaptics}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-[1.5px] transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] ${
                    hapticsEnabled
                      ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)]'
                      : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 mt-0.5 transform rounded-full bg-[var(--pg-surface-white)] shadow-sm transition duration-200 ease-in-out ${
                      hapticsEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            )}
          </div>

          {/* Bulk Selection Actions */}
          <div className="pt-3 border-t-[1.5px] border-[var(--pg-border-subtle)]">
            <span className="block text-xs font-extrabold uppercase tracking-wider text-[var(--pg-muted)] mb-2">
              Quick Selection ({selectedCount} selected)
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onSelectTop10}
                disabled={totalCount === 0}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-sage)] bg-[var(--pg-sage)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--pg-sage-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-sage-hover)] active:scale-[0.98] disabled:opacity-40 cursor-pointer"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                <span>Select Top 10</span>
              </button>
              {totalCount > 10 && (
                <button
                  type="button"
                  onClick={onSelectAll}
                  className="flex-1 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] cursor-pointer"
                >
                  Select All ({totalCount})
                </button>
              )}
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 inline mr-1" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] py-3 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-md transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
          >
            Apply Filters &amp; View Wallpapers
          </button>
        </div>
      </div>
    </div>
  );
}
