import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  Camera,
  CheckSquare,
  Clock,
  Database,
  Grid3x3,
  LayoutGrid,
  Loader2,
  Lock,
  Moon,
  Search,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { formatRelativeTime } from '../services/cacheService';
import { VisualVibePalette } from '../services/colorMatchService';
import { formatEstimatedZipMb } from '../services/downloadService';
import { isDirectPinUrl } from '../services/searchService';
import { AppTab, GridDensity, RecentSearchEntry, SearchMode } from '../types/pin';
import { PWAInstallButton } from './PWAInstallButton';

export const QUICK_SEARCH_TOPICS: Array<{ label: string; query: string }> = [
  { label: 'Fresh Mix', query: 'Fresh Mix' },
  { label: 'AMOLED Dark 4K', query: 'AMOLED Dark Phone Wallpaper 4K' },
  { label: 'Cyberpunk Neon', query: 'Cyberpunk Neon Phone Wallpaper 4K' },
  { label: '3D Liquid Glass', query: '3D Liquid Glass iPhone Wallpaper 4K' },
  { label: 'Minimalist Nature', query: 'Minimalist Nature Phone Wallpaper 4K' },
  { label: 'Abstract Gradients', query: 'Abstract Mesh Gradient Phone Wallpaper 4K' },
  { label: 'Space & Galaxy', query: 'Deep Space Galaxy Phone Wallpaper 4K' },
  { label: 'Architecture', query: 'Dark Architecture Vertical Wallpaper 4K' },
  { label: 'Anime Lockscreen', query: 'Anime Aesthetic Phone Wallpaper HD' },
  { label: 'Supercars 9:16', query: 'Supercar Vertical Phone Wallpaper 4K' },
  { label: 'Vaporwave 80s', query: 'Retro Synthwave Vaporwave Phone Wallpaper 4K' },
  { label: 'Dark Aesthetic', query: 'Dark Aesthetic Gothic Moody Phone Wallpaper 4K' },
  { label: 'Luxury & Watches', query: 'Luxury Matte Black Gold Phone Wallpaper 4K' },
];

export interface DiscoverColorSwatch {
  id: string | null;
  label: string;
  shortLabel: string;
  swatchBackground: string;
}

export const DISCOVER_COLOR_SWATCHES: DiscoverColorSwatch[] = [
  {
    id: null,
    label: 'All Colors',
    shortLabel: 'All',
    swatchBackground:
      'conic-gradient(from 45deg, #000000, #DC2626, #2563EB, #10B981, #F59E0B, #A1A1AA, #000000)',
  },
  {
    id: 'amoled',
    label: 'Pure Black (#000000)',
    shortLabel: 'Pure Black',
    swatchBackground: '#000000',
  },
  {
    id: 'crimson',
    label: 'Crimson',
    shortLabel: 'Crimson',
    swatchBackground: '#DC2626',
  },
  {
    id: 'cobalt',
    label: 'Cobalt Blue',
    shortLabel: 'Cobalt Blue',
    swatchBackground: '#2563EB',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    shortLabel: 'Emerald',
    swatchBackground: '#10B981',
  },
  {
    id: 'gold',
    label: 'Warm Gold',
    shortLabel: 'Warm Gold',
    swatchBackground: '#F59E0B',
  },
  {
    id: 'monochrome',
    label: 'Monochrome',
    shortLabel: 'Monochrome',
    swatchBackground: 'linear-gradient(135deg, #18181B 50%, #D4D4D8 50%)',
  },
];

interface TopCommandBarProps {
  activeTab: AppTab;
  isShowingFavorites: boolean;
  inputValue: string;
  onInputChange: (val: string) => void;
  onSearchSubmit: (query?: string) => void;
  activeQuery: string;
  mode: SearchMode;
  isOnline: boolean;
  isLoading: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  gridDensity: GridDensity;
  onCycleGridDensity: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  recentSearches: RecentSearchEntry[];
  onRemoveRecentSearch: (query: string) => void;
  onClearRecentSearches: () => void;
  onOpenFiltersModal: () => void;
  onOpenVisualSearch?: () => void;
  visualPalette?: VisualVibePalette | null;
  isExtractingVisualPalette?: boolean;
  onPickVisualPaletteFile?: (file: File) => void;
  onClearVisualPalette?: () => void;
  onOpenSettings?: () => void;
  activeFilterCount: number;
  showGridToggle?: boolean;
  lockscreenSim?: boolean;
  onToggleLockscreenSim?: () => void;
  colorPaletteFilter?: string | null;
  onColorPaletteChange?: (paletteId: string | null) => void;
  isSelectMode?: boolean;
  selectedCount?: number;
  estimatedZipBytes?: number;
  onExitSelectMode?: () => void;
}

export function TopCommandBar({
  activeTab,
  isShowingFavorites,
  inputValue,
  onInputChange,
  onSearchSubmit,
  activeQuery,
  isOnline,
  isLoading,
  isDark,
  onToggleTheme,
  gridDensity,
  onCycleGridDensity,
  searchInputRef,
  recentSearches,
  onRemoveRecentSearch,
  onClearRecentSearches,
  onOpenFiltersModal,
  onOpenVisualSearch,
  visualPalette = null,
  isExtractingVisualPalette = false,
  onPickVisualPaletteFile,
  onClearVisualPalette,
  onOpenSettings,
  activeFilterCount,
  showGridToggle = true,
  lockscreenSim = false,
  onToggleLockscreenSim,
  colorPaletteFilter = null,
  onColorPaletteChange,
  isSelectMode = false,
  selectedCount = 0,
  estimatedZipBytes = 0,
  onExitSelectMode,
}: TopCommandBarProps) {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [dropdownActiveIdx, setDropdownActiveIdx] = useState(-1);
  const [canScrollTopicsRight, setCanScrollTopicsRight] = useState(true);
  const searchWrapperRef = useRef<HTMLDivElement | null>(null);
  const topicsStripRef = useRef<HTMLDivElement | null>(null);
  const visualFileInputRef = useRef<HTMLInputElement | null>(null);
  const liveDebounceRef = useRef<number | null>(null);

  const showSearchSection = activeTab === 'explore' && !isShowingFavorites;

  useEffect(() => {
    if (!showSearchSection) return;
    const el = topicsStripRef.current;
    if (!el) return;
    const updateFade = () => {
      setCanScrollTopicsRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    updateFade();
    el.addEventListener('scroll', updateFade, { passive: true });
    window.addEventListener('resize', updateFade, { passive: true });
    return () => {
      el.removeEventListener('scroll', updateFade);
      window.removeEventListener('resize', updateFade);
    };
  }, [showSearchSection]);

  const filteredRecent = useMemo(() => {
    const q = inputValue.trim().toLowerCase();
    if (!q) return recentSearches;
    const matches = recentSearches.filter((item) => item.query.toLowerCase().includes(q));
    return matches.length > 0 ? matches : recentSearches;
  }, [recentSearches, inputValue]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchWrapperRef.current &&
        !searchWrapperRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
        setDropdownActiveIdx(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      if (liveDebounceRef.current) {
        window.clearTimeout(liveDebounceRef.current);
      }
    };
  }, []);

  const clearPendingDebounce = () => {
    if (liveDebounceRef.current) {
      window.clearTimeout(liveDebounceRef.current);
      liveDebounceRef.current = null;
    }
  };

  const handleSelectRecent = (query: string) => {
    clearPendingDebounce();
    onInputChange(query);
    setIsDropdownOpen(false);
    setDropdownActiveIdx(-1);
    onSearchSubmit(query);
    searchInputRef.current?.blur();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    clearPendingDebounce();
    if (dropdownActiveIdx >= 0 && filteredRecent[dropdownActiveIdx]) {
      handleSelectRecent(filteredRecent[dropdownActiveIdx].query);
      return;
    }
    const trimmed = inputValue.trim();
    if (!trimmed) {
      onSearchSubmit('Fresh Mix');
      return;
    }
    setIsDropdownOpen(false);
    setDropdownActiveIdx(-1);
    onSearchSubmit(trimmed);
    searchInputRef.current?.blur();
  };

  const handleLiveInputChange = (nextVal: string) => {
    onInputChange(nextVal);
    setDropdownActiveIdx(-1);
    clearPendingDebounce();

    const trimmed = nextVal.trim();
    if (!trimmed) return;

    if (isDirectPinUrl(trimmed)) {
      liveDebounceRef.current = window.setTimeout(() => {
        setIsDropdownOpen(false);
        onSearchSubmit(trimmed);
      }, 240);
      return;
    }

    if (trimmed.length >= 3) {
      liveDebounceRef.current = window.setTimeout(() => {
        if (trimmed.toLowerCase() !== activeQuery.trim().toLowerCase()) {
          onSearchSubmit(trimmed);
        }
      }, 550);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen && e.key === 'ArrowDown' && filteredRecent.length > 0) {
      e.preventDefault();
      setIsDropdownOpen(true);
      setDropdownActiveIdx(0);
      return;
    }

    if (!isDropdownOpen || filteredRecent.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setDropdownActiveIdx((prev) => (prev + 1) % filteredRecent.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setDropdownActiveIdx((prev) => (prev <= 0 ? filteredRecent.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setIsDropdownOpen(false);
      setDropdownActiveIdx(-1);
    }
  };

  const pageContextLabel = isShowingFavorites
    ? 'Library'
    : activeTab === 'studio'
    ? 'Studio'
    : null;

  const gridBadgeText =
    gridDensity === 'ultra' ? '4×' : gridDensity === 'compact' ? '3×' : '2×';

  const isCompactStudioHeader = activeTab === 'studio';

  return (
    <header className="sticky top-0 z-30 w-full max-w-full border-b-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)]/95 backdrop-blur-md pt-safe transition-colors duration-200">
      <div
        className={`mx-auto w-full max-w-[1440px] px-3 sm:px-6 lg:px-8 ${
          isCompactStudioHeader ? 'py-2' : 'py-2.5'
        }`}
      >
        {/* Top Row: Brand Identity Left · Grid Toggle, Theme, Settings Right */}
        <div className="flex w-full min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                clearPendingDebounce();
                const defaultTopic = QUICK_SEARCH_TOPICS[0].query;
                onInputChange('');
                setIsDropdownOpen(false);
                onSearchSubmit(defaultTopic);
              }}
              className="flex min-w-0 items-center gap-2 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)]"
            >
              <span
                className={`flex shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm transition-transform duration-200 active:scale-[0.98] ${
                  isCompactStudioHeader ? 'h-8.5 w-8.5' : 'h-9 w-9'
                }`}
              >
                <Smartphone className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-base font-bold leading-none tracking-tight text-[var(--pg-ink)] sm:text-lg truncate">
                    PinGrab
                  </span>
                  <span className="rounded-full border border-[var(--pg-border)] bg-[var(--pg-amber)] px-2 py-0.5 font-mono text-[9px] font-bold text-[var(--pg-amber-ink)]">
                    2.0
                  </span>
                </div>
                {!isCompactStudioHeader && (
                  <span className="mt-0.5 text-[10px] font-semibold tracking-wide text-[var(--pg-muted)] truncate">
                    4K Wallpapers &amp; Studio
                  </span>
                )}
              </div>
            </a>

            {pageContextLabel && (
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-4 w-px shrink-0 bg-[var(--pg-border)]" aria-hidden="true" />
                <span className="rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)] px-2.5 py-0.5 font-display text-xs font-bold text-[var(--pg-ink)] truncate">
                  {pageContextLabel}
                </span>
              </div>
            )}

            {!isOnline && (
              <span
                className="hidden md:inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-amber)] px-3 py-1 text-xs font-bold text-[var(--pg-amber-ink)] shadow-pg-sm shrink-0"
                title="Browser is offline. Wallpapers are served from local cache."
              >
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Offline Cache</span>
              </span>
            )}
          </div>

          {/* Right Controls: Install, Grid Toggle, Theme Toggle, Settings */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PWAInstallButton variant="compact" />
            {showGridToggle && (
              <button
                type="button"
                onClick={onCycleGridDensity}
                title={`Grid Layout: ${gridBadgeText} columns`}
                aria-label={`Toggle wallpaper grid density, currently ${gridBadgeText} columns`}
                className={`flex h-9 sm:h-10 items-center gap-1.5 rounded-full border-[1.5px] px-3 text-xs font-bold shadow-pg-sm transition-all duration-200 whitespace-nowrap shrink-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] cursor-pointer ${
                  gridDensity !== 'standard'
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                }`}
              >
                {gridDensity === 'standard' ? (
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Grid3x3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="font-mono text-[11px] font-bold tabular-nums">
                  {gridBadgeText}
                </span>
              </button>
            )}

            {showGridToggle && onToggleLockscreenSim && (
              <button
                type="button"
                role="switch"
                aria-checked={lockscreenSim}
                onClick={onToggleLockscreenSim}
                title={
                  lockscreenSim
                    ? 'Lockscreen Preview: ON (tap to hide clock on grid)'
                    : 'Lockscreen Preview: OFF (tap to preview clock on grid)'
                }
                aria-label={
                  lockscreenSim
                    ? 'Disable lockscreen clock overlay on wallpaper grid'
                    : 'Enable lockscreen clock overlay on wallpaper grid'
                }
                className={`relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-[1.5px] shadow-pg-sm transition-all duration-200 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] shrink-0 cursor-pointer ${
                  lockscreenSim
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                }`}
              >
                <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span
                  className={`absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border ${
                    lockscreenSim
                      ? 'border-[var(--pg-sage)] bg-[var(--pg-sage-ink)] text-[var(--pg-sage)]'
                      : 'border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-ink)]'
                  }`}
                >
                  <Lock className="h-2 w-2 stroke-[2.5]" aria-hidden="true" />
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to Warm Cream Paper Mode' : 'Switch to OLED Dark Mode'}
              title={isDark ? 'Switch to Warm Cream Paper Mode' : 'Switch to OLED Dark Mode'}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] shrink-0 cursor-pointer"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-[var(--pg-amber)] shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-[var(--pg-ink)] shrink-0" aria-hidden="true" />
              )}
            </button>

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Open PinGrab 2.0 Settings"
                title="Settings & Personalization"
                className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] shrink-0 cursor-pointer"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Soft Organic Pill Search Bar + Warm Terracotta Search CTA + Forest Sage Category Pills */}
        {showSearchSection && (
          <div className="mt-3 w-full min-w-0 space-y-3">
            <div ref={searchWrapperRef} className="relative w-full min-w-0">
              <form onSubmit={handleSubmit} role="search" className="w-full min-w-0">
                <input
                  ref={visualFileInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Pick a local photo for Visual Vibe color-match search"
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    if (picked && onPickVisualPaletteFile) {
                      onPickVisualPaletteFile(picked);
                    }
                    // Reset so picking the same photo again triggers onChange
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <div className="flex h-12 sm:h-13 w-full min-w-0 items-center gap-2 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] pl-3.5 sm:pl-4 pr-1.5 shadow-pg-lg transition-all duration-200 focus-within:border-[var(--pg-sage)] focus-within:ring-2 focus-within:ring-[var(--pg-sage)]/20">
                  <Search className="h-4 w-4 shrink-0 text-[var(--pg-muted)]" aria-hidden="true" />

                  {/* Active 3-Color Swatch Vibe Filter Chip inside the Search Bar */}
                  {visualPalette && visualPalette.colors.length > 0 && (
                    <div
                      role="status"
                      aria-label={`Color match active: ${visualPalette.colors.map((c) => c.hex).join(', ')}`}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] pl-2 pr-1.5 shadow-pg-sm"
                    >
                      <span className="flex items-center -space-x-1">
                        {visualPalette.colors.slice(0, 3).map((swatch, idx) => (
                          <span
                            key={`${swatch.hex}-${idx}`}
                            title={`Extracted color ${idx + 1}: ${swatch.hex}`}
                            className="h-3.5 w-3.5 rounded-full border border-white/80 dark:border-black/60 shadow-xs"
                            style={{ backgroundColor: swatch.hex }}
                          />
                        ))}
                      </span>
                      <span className="hidden sm:inline text-[11px] font-bold text-[var(--pg-ink)] whitespace-nowrap">
                        Color Match
                      </span>
                      {onClearVisualPalette && (
                        <button
                          type="button"
                          onClick={onClearVisualPalette}
                          aria-label="Clear visual color-match filter"
                          title="Clear color-match filter"
                          className="flex h-5 w-5 items-center justify-center rounded-full text-[var(--pg-muted)] transition-colors hover:bg-[var(--pg-surface-alt)] hover:text-[var(--pg-ink)] cursor-pointer"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}

                  <input
                    ref={searchInputRef}
                    type="text"
                    value={inputValue}
                    onFocus={() => {
                      if (recentSearches.length > 0) {
                        setIsDropdownOpen(true);
                      }
                    }}
                    onChange={(e) => handleLiveInputChange(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    placeholder={
                      visualPalette
                        ? 'Refine color match...'
                        : 'Search 4K wallpapers or paste link...'
                    }
                    aria-label="Search 4K wallpapers or paste a direct Pinterest link"
                    aria-expanded={isDropdownOpen}
                    aria-controls="recent-searches-dropdown"
                    autoComplete="off"
                    className="min-w-0 flex-1 bg-transparent text-xs sm:text-sm font-medium text-[var(--pg-ink)] placeholder-[var(--pg-muted)]/75 focus:outline-none"
                  />

                  {/* Right Actions: Clear, Visual Color-Match Camera + Filter Sliders grouped cleanly on left of Search CTA */}
                  <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                    {inputValue && (
                      <button
                        type="button"
                        onClick={() => {
                          clearPendingDebounce();
                          onInputChange('');
                          searchInputRef.current?.focus();
                        }}
                        aria-label="Clear search query"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--pg-muted)] transition-colors hover:bg-[var(--pg-surface-alt)] hover:text-[var(--pg-primary)] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}

                    {(onPickVisualPaletteFile || onOpenVisualSearch) && (
                      <button
                        type="button"
                        disabled={isExtractingVisualPalette}
                        onClick={() => {
                          if (onPickVisualPaletteFile) {
                            visualFileInputRef.current?.click();
                          } else {
                            onOpenVisualSearch?.();
                          }
                        }}
                        aria-label="Visual Vibe & Color-Match Search by Photo"
                        title="Visual Color-Match — Pick a local photo to extract its top 3 colors and rank matching wallpapers"
                        className={`flex h-8.5 w-8.5 sm:h-9 sm:w-9 items-center justify-center rounded-full border-[1.5px] shadow-pg-sm transition-all duration-200 active:scale-[0.96] disabled:opacity-65 shrink-0 cursor-pointer ${
                          visualPalette
                            ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]'
                            : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                        }`}
                      >
                        {isExtractingVisualPalette ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Camera
                            className={`h-4 w-4 ${
                              visualPalette ? 'text-current' : 'text-[var(--pg-primary)]'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onOpenFiltersModal}
                      aria-label="Open Filters and Sort Modal"
                      title="Filters, Clean Feed, Resolution & Grid Density"
                      className="relative flex h-8.5 w-8.5 sm:h-9 sm:w-9 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.96] shrink-0 cursor-pointer"
                    >
                      <SlidersHorizontal className="h-4 w-4 text-[var(--pg-ink)]" aria-hidden="true" />
                      {activeFilterCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full border border-[var(--pg-surface)] bg-[var(--pg-primary)] px-1 font-mono text-[9px] font-bold text-[var(--pg-primary-ink)] tabular-nums">
                          {activeFilterCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="submit"
                      aria-label="Search wallpapers"
                      title="Search wallpapers"
                      disabled={isLoading}
                      className="flex h-9 w-9 sm:h-9.5 sm:w-9.5 items-center justify-center rounded-full bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-95 disabled:opacity-70 shrink-0 cursor-pointer"
                    >
                      <Search className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </form>

              {/* Recent Searches Dropdown (Triggered on focus / ArrowDown) */}
              {isDropdownOpen && recentSearches.length > 0 && (
                <div
                  id="recent-searches-dropdown"
                  role="listbox"
                  aria-label="Recent Searches"
                  className="absolute top-full right-0 left-0 z-50 mt-2.5 overflow-hidden rounded-[22px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] shadow-pg-xl"
                >
                  <div className="flex items-center justify-between border-b-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/70 px-4 py-2.5">
                    <span className="text-xs font-bold text-[var(--pg-ink)]">
                      Recent Wallpaper Searches
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClearRecentSearches();
                        setDropdownActiveIdx(-1);
                        setIsDropdownOpen(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-2.5 py-1 text-[11px] font-bold text-[var(--pg-coral)] transition-all duration-200 hover:bg-[var(--pg-coral)] hover:text-[var(--pg-coral-ink)] active:scale-[0.98] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Clear All</span>
                    </button>
                  </div>

                  <ul className="max-h-64 overflow-y-auto py-1.5">
                    {filteredRecent.map((item, idx) => {
                      const isActiveRow = idx === dropdownActiveIdx;
                      const isCurrent =
                        item.query.toLowerCase() === activeQuery.toLowerCase();

                      return (
                        <li
                          key={item.query}
                          role="option"
                          aria-selected={isActiveRow}
                          className={`group flex items-center justify-between gap-2 px-2.5 py-1 ${
                            isActiveRow ? 'bg-[var(--pg-surface-alt)]/70' : 'hover:bg-[var(--pg-surface-alt)]/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectRecent(item.query)}
                            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1.5 text-left cursor-pointer"
                          >
                            <Clock
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isCurrent ? 'text-[var(--pg-primary)]' : 'text-[var(--pg-muted)]'
                              }`}
                              aria-hidden="true"
                            />
                            <span
                              className={`truncate text-xs font-semibold ${
                                isCurrent ? 'text-[var(--pg-primary)]' : 'text-[var(--pg-ink)]'
                              }`}
                            >
                              {item.query}
                            </span>
                          </button>

                          <div className="flex items-center gap-2 pr-1 shrink-0">
                            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--pg-muted)] tabular-nums">
                              {item.hasCachedResults && (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-[var(--pg-sage)] px-2 py-0.5 text-[10px] font-bold text-[var(--pg-sage-ink)]"
                                  title="Saved offline in local cache"
                                >
                                  <Database className="h-2.5 w-2.5" aria-hidden="true" />
                                  <span>Cached</span>
                                </span>
                              )}
                              <span>{item.resultCount} walls</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatRelativeTime(item.timestamp)}</span>
                            </span>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveRecentSearch(item.query);
                              }}
                              aria-label={`Remove ${item.query} from recent searches`}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--pg-muted)] transition-colors hover:bg-[var(--pg-coral)]/15 hover:text-[var(--pg-coral)] cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>

            {/* Quick-Search Category Pills Row with Smooth Right-Edge Fade Mask */}
            <div className="relative w-full max-w-full min-w-0">
              <div
                ref={topicsStripRef}
                className={`flex w-full max-w-full min-w-0 items-center gap-2 overflow-x-auto pb-1 pr-10 no-scrollbar [-webkit-overflow-scrolling:touch] ${
                  canScrollTopicsRight
                    ? '[mask-image:linear-gradient(to_right,black_0%,black_84%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,black_0%,black_84%,transparent_100%)]'
                    : ''
                }`}
              >
                {QUICK_SEARCH_TOPICS.map((topic) => {
                  const isActive =
                    !isShowingFavorites &&
                    (activeQuery.toLowerCase() === topic.query.toLowerCase() ||
                      activeQuery.toLowerCase() === topic.label.toLowerCase());
                  return (
                    <button
                      key={topic.label}
                      type="button"
                      onClick={() => {
                        clearPendingDebounce();
                        onInputChange('');
                        setIsDropdownOpen(false);
                        onSearchSubmit(
                          isActive && topic.query !== 'Fresh Mix' ? 'Fresh Mix' : topic.query
                        );
                      }}
                      className={`h-8 rounded-full border-[1.5px] px-3.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] cursor-pointer ${
                        isActive
                          ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-pg-sm'
                          : 'border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-white)]'
                      }`}
                    >
                      {topic.label}
                    </button>
                  );
                })}
              </div>
              {canScrollTopicsRight && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[var(--pg-surface)] via-[var(--pg-surface)]/75 to-transparent"
                />
              )}
            </div>

            {/* Compact Circular Color Swatch Filter Strip */}
            {onColorPaletteChange && (
              <div
                role="group"
                aria-label="Filter wallpapers by dominant color palette"
                className="flex w-full min-w-0 items-center gap-2 overflow-x-auto pt-0.5 pb-0.5 no-scrollbar [-webkit-overflow-scrolling:touch]"
              >
                <div className="flex items-center gap-2 shrink-0">
                  {DISCOVER_COLOR_SWATCHES.map((swatch) => {
                    const isActive =
                      (swatch.id === null && colorPaletteFilter === null) ||
                      (swatch.id !== null && colorPaletteFilter === swatch.id) ||
                      (swatch.id === 'cobalt' && colorPaletteFilter === 'navy') ||
                      (swatch.id === 'monochrome' && colorPaletteFilter === 'silver');

                    return (
                      <button
                        key={swatch.shortLabel}
                        type="button"
                        onClick={() => onColorPaletteChange(isActive && swatch.id !== null ? null : swatch.id)}
                        aria-label={`Filter by ${swatch.label}`}
                        aria-pressed={isActive}
                        title={swatch.label}
                        className="group relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] cursor-pointer"
                      >
                        <span
                          aria-hidden="true"
                          style={{ background: swatch.swatchBackground }}
                          className={`block h-5.5 w-5.5 rounded-full border transition-all duration-150 ${
                            swatch.id === 'amoled'
                              ? 'border-white/40 dark:border-white/50'
                              : 'border-black/20 dark:border-white/25'
                          } ${
                            isActive
                              ? 'scale-110 ring-2 ring-[var(--pg-primary)] ring-offset-2 ring-offset-[var(--pg-surface)] shadow-pg-sm'
                              : 'group-hover:scale-105 opacity-90 group-hover:opacity-100'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                <span className="ml-0.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--pg-muted)] whitespace-nowrap shrink-0">
                  <span aria-hidden="true" className="text-[var(--pg-border)]">
                    ·
                  </span>
                  <span className={colorPaletteFilter ? 'font-bold text-[var(--pg-ink)]' : ''}>
                    {DISCOVER_COLOR_SWATCHES.find(
                      (s) =>
                        s.id === colorPaletteFilter ||
                        (s.id === 'cobalt' && colorPaletteFilter === 'navy') ||
                        (s.id === 'monochrome' && colorPaletteFilter === 'silver')
                    )?.label || 'All Colors'}
                  </span>
                  {colorPaletteFilter !== null && (
                    <button
                      type="button"
                      onClick={() => onColorPaletteChange(null)}
                      aria-label="Reset color filter to All"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--pg-surface-alt)] text-[var(--pg-ink)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] transition-colors cursor-pointer"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating Select Mode Header with Live Estimated ZIP Size Mini-Counter */}
      <AnimatePresence>
        {(isSelectMode || selectedCount > 0) && (
          <motion.div
            key="select-mode-header"
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            role="status"
            aria-live="polite"
            aria-label={`Select mode active: ${selectedCount} selected, estimated ZIP size ${formatEstimatedZipMb(estimatedZipBytes)}`}
            className="pointer-events-none absolute inset-x-0 top-full z-30 flex justify-center px-3 pt-2"
          >
            <div className="pointer-events-auto flex max-w-full items-center gap-2 sm:gap-2.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)]/95 px-2.5 py-1.5 text-[var(--pg-ink)] shadow-pg-lg backdrop-blur-lg">
              <div className="flex min-w-0 items-center gap-1.5 pl-1">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]">
                  <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="font-display text-xs font-bold tracking-tight whitespace-nowrap">
                  Select Mode
                </span>
                <span
                  aria-hidden="true"
                  className="hidden sm:inline text-[var(--pg-border)]"
                >
                  ·
                </span>
                <span className="hidden sm:inline text-[11px] font-semibold text-[var(--pg-muted)] tabular-nums whitespace-nowrap">
                  {selectedCount > 0 ? `${selectedCount} selected` : 'Tap pins'}
                </span>
              </div>

              {/* Floating Mini-Counter: Estimated Final ZIP Megabytes */}
              <motion.div
                key={Math.round(estimatedZipBytes / 50_000)}
                initial={{ scale: 0.94, opacity: 0.85 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                title={
                  selectedCount > 0
                    ? `Estimated final ZIP archive size for ${selectedCount} selected wallpaper${selectedCount === 1 ? '' : 's'}`
                    : 'Select wallpapers to estimate ZIP archive size'
                }
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold tabular-nums shadow-pg-sm transition-colors ${
                  selectedCount > 0
                    ? 'border-[var(--pg-amber)]/50 bg-[var(--pg-amber)] text-[var(--pg-amber-ink)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)] text-[var(--pg-muted)]'
                }`}
              >
                <Archive className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>~{formatEstimatedZipMb(estimatedZipBytes)}</span>
                <span className="text-[9px] font-extrabold uppercase tracking-wider opacity-80">
                  ZIP
                </span>
              </motion.div>

              {onExitSelectMode && (
                <button
                  type="button"
                  onClick={onExitSelectMode}
                  aria-label="Exit select mode"
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-2.5 text-[11px] font-bold text-[var(--pg-ink)] transition-all hover:bg-[var(--pg-surface-alt)] active:scale-95 cursor-pointer"
                >
                  <span>Done</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
