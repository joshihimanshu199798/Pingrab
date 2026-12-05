import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpDown,
  CheckCircle2,
  CheckSquare,
  Clock,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Smartphone,
  X,
} from 'lucide-react';
import { BatchDownloadBar } from './components/BatchDownloadBar';
import { BottomNavBar } from './components/BottomNavBar';
import { WallpaperCategoryPack } from './components/BottomNavBarData';
import { CollectionsView } from './components/CollectionsView';
import { CompareWallpapersModal } from './components/CompareWallpapersModal';
import { FeaturedTodaySection } from './components/FeaturedTodaySection';
import { FilterModal } from './components/FilterModal';
import { LightboxModal } from './components/LightboxModal';
import { PinCard } from './components/PinCard';
import { SettingsModal } from './components/SettingsModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { SmartLibraryView } from './components/SmartLibraryView';
import { QUICK_SEARCH_TOPICS, TopCommandBar } from './components/TopCommandBar';
import { WallpaperStudioEditor } from './components/WallpaperStudioEditor';
import {
  extractDominantColorsFromImageFile,
  rankAndFilterPinsByVibePalette,
  VisualVibePalette,
} from './services/colorMatchService';
import {
  addPinsToSmartCollection,
  buildLocalStashBackup,
  clearDownloadHistory,
  clearRecentSearches,
  clearRecentlyViewedPins,
  clearSearchCacheOnly,
  createSmartCollection,
  deleteSmartCollection,
  estimatePinAmoledPercent,
  filterWallpaperFeed,
  formatRelativeTime,
  getDownloadHistory,
  getFavoritePins,
  getFeedFilterConfig,
  getRecentSearches,
  getRecentlyViewedPins,
  getSeenWallpaperIds,
  getSmartCollections,
  getTrueResolutionTier,
  getUserSettings,
  importLocalStashBackup,
  markWallpaperSeen,
  recordRecentlyViewedPin,
  removeFavoritePinIds,
  removeRecentSearch,
  renameSmartCollection,
  saveCachedSearch,
  saveFeedFilterConfig,
  saveRecentSearch,
  saveUserSettings,
  toggleFavoritePin,
  togglePinInSmartCollection,
  updateFavoritePinNote,
} from './services/cacheService';
import {
  checkAndRunScheduledRotation,
  getDailyWallpaperConfig,
  getEligibleRotationPins,
  rotateDailyWallpaper,
  saveDailyWallpaperConfig,
} from './services/dailyRotationService';
import {
  downloadBatchZip,
  downloadCropped916Wallpaper,
  downloadSinglePin,
  estimatePinsZipSizeBytes,
  triggerBlobDownload,
} from './services/downloadService';
import { useBackHandler } from './services/backNavigationService';
import { triggerHaptic } from './services/hapticService';
import { getM3Transition, M3_DURATION, M3_EASE } from './services/motionConfig';
import {
  deleteStudioLibraryEdit,
  getStudioLibraryEdits,
  saveStudioLibraryEdit,
} from './services/localPersistenceService';
import {
  createSessionSeed,
  deprioritizeSeenPins,
  fisherYatesShuffle,
  generatePreviewPins,
} from './services/previewPinGenerator';
import {
  cacheLibraryAssetsForOffline,
  getOfflineLibraryCacheStats,
} from './services/pwaLibraryCacheService';
import {
  REDDIT_LISTING_ROTATION,
  RedditListing,
} from './services/redditFeedService';
import { searchPins, SearchProgress } from './services/searchService';
import { generateTagsForPins, hydratePinsWithCachedTags } from './services/tagService';
import { buildMaterialYouAccent } from './services/themeAccentService';
import {
  ActiveWallpapersState,
  getActiveWallpapers,
  subscribeActiveWallpapers,
} from './services/wallpaperApplyService';
import {
  AppTab,
  AspectFilter,
  DailyWallpaperConfig,
  DownloadHistoryEntry,
  FeedFilterConfig,
  GridDensity,
  PinItem,
  RecentSearchEntry,
  ResolutionFilter,
  SearchMeta,
  SearchMode,
  SearchResponse,
  SmartCollection,
  SortOption,
  StudioLibraryEdit,
  ThemeVariant,
  UserSettings,
} from './types/pin';

const DEFAULT_QUERY = 'Fresh Mix';
const EXPLORE_SCROLL_KEY = 'pingrab_explore_scroll_pos_v1';

function matchesAspectFilter(w: number, h: number, filter: AspectFilter): boolean {
  if (filter === 'all') return true;
  const ratio = w / h;
  if (filter === 'phone-9-16') return ratio <= 0.68;
  if (filter === 'portrait') return ratio < 0.9;
  if (filter === 'square') return ratio >= 0.9 && ratio <= 1.12;
  return ratio > 1.12;
}

function matchesResolutionFilter(w: number, h: number, filter: ResolutionFilter): boolean {
  if (filter === 'all') return true;
  const tier = getTrueResolutionTier(w, h);
  if (filter === 'uhd-4k') return tier === '4K';
  if (filter === 'qhd-2k') return tier === '4K' || tier === '2K';
  if (filter === 'fhd-1080p') return tier === '4K' || tier === '2K' || tier === 'FHD';
  if (filter === 'hd-720p') return tier !== 'SD';
  return true;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let clean = hex.replace('#', '');
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r, g, b } = hexToRgb(hex);
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;
  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rNorm:
        h = (gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0);
        break;
      case gNorm:
        h = (bNorm - rNorm) / d + 2;
        break;
      case bNorm:
        h = (rNorm - gNorm) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: h * 360, s, l };
}

function matchesColorPalette(pin: PinItem, paletteId: string | null): boolean {
  if (!paletteId) return true;
  const hex = pin.dominantColor || '';
  const hasHex = /^#[0-9a-f]{3,6}$/i.test(hex.trim());
  const { h, s, l } = hasHex ? hexToHsl(hex.trim()) : { h: 0, s: 0, l: 0.5 };
  const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();

  switch (paletteId) {
    case 'amoled':
      return (
        Boolean(pin.isAmoled) ||
        (hasHex && l <= 0.14) ||
        /\b(amoled|oled|pitch[- ]?black|true[- ]?black|obsidian|onyx)\b/.test(corpus)
      );
    case 'crimson':
      return (
        (hasHex && (h >= 335 || h <= 16) && s >= 0.25 && l >= 0.04) ||
        /\b(crimson|red|ruby|scarlet|rose|coral|terracotta|blood|burgundy|magenta)\b/.test(corpus)
      );
    case 'cobalt':
    case 'navy':
      return (
        (hasHex && h >= 190 && h <= 255 && s >= 0.22 && l >= 0.05) ||
        /\b(cobalt|blue|sapphire|navy|cyan|azure|indigo|sky|ocean|midnight)\b/.test(corpus)
      );
    case 'emerald':
      return (
        (hasHex && h >= 95 && h <= 172 && s >= 0.16 && l >= 0.05) ||
        /\b(emerald|green|jade|forest|pine|sage|mint|botanical|leaf|flora|moss|nature)\b/.test(corpus)
      );
    case 'gold':
      return (
        (hasHex && h >= 22 && h <= 58 && s >= 0.24 && l >= 0.08) ||
        /\b(gold|amber|warm|sunset|yellow|bronze|honey|copper|golden|ochre|travertine|solar)\b/.test(corpus)
      );
    case 'monochrome':
    case 'silver':
      return (
        (hasHex && s <= 0.14 && l >= 0.08 && l <= 0.85) ||
        /\b(monochrome|silver|slate|grey|gray|concrete|basalt|brutalist|minimal|minimalist|matte|mercury|chrome|stone|marble)\b/.test(corpus)
      );
    case 'cyberpunk':
      return (
        (hasHex && s > 0.35 && ((h >= 165 && h <= 205) || (h >= 280 && h <= 345))) ||
        /\b(cyberpunk|neon|synthwave|vaporwave|hologram|laser|plasma)\b/.test(corpus)
      );
    case 'purple':
      return (
        (hasHex && h >= 255 && h <= 310 && s >= 0.2) ||
        /\b(purple|violet|lavender|amethyst|nebula|prism|dichroic)\b/.test(corpus)
      );
    default:
      return true;
  }
}

export default function App() {
  const [userSettings, setUserSettings] = useState<UserSettings>(() => getUserSettings());
  const [activeTab, setActiveTab] = useState<AppTab>('explore');
  // Keep search input clean (empty) by default unless user explicitly types a query
  const [inputValue, setInputValue] = useState('');
  const [activeQuery, setActiveQuery] = useState(DEFAULT_QUERY);
  const [rawPins, setRawPins] = useState<PinItem[]>([]);
  const [rawPinsVersion, setRawPinsVersion] = useState<number>(0);
  const [favorites, setFavorites] = useState<PinItem[]>(() => getFavoritePins());
  const [collections, setCollections] = useState<SmartCollection[]>(() =>
    getSmartCollections()
  );
  const [recentlyViewed, setRecentlyViewed] = useState<PinItem[]>(() =>
    getRecentlyViewedPins()
  );
  const [downloadHistory, setDownloadHistory] = useState<DownloadHistoryEntry[]>(() =>
    getDownloadHistory()
  );
  const [studioActivePin, setStudioActivePin] = useState<PinItem | null>(null);
  const [studioLibraryEdits, setStudioLibraryEdits] = useState<StudioLibraryEdit[]>(() =>
    getStudioLibraryEdits()
  );
  const [studioEditOverride, setStudioEditOverride] = useState<{
    pinId: string;
    editState: Record<string, unknown>;
    nonce: number;
  } | null>(null);

  const [recentlyAppliedPinId, setRecentlyAppliedPinId] = useState<string | null>(null);
  const [activeWallpapers, setActiveWallpapers] = useState<ActiveWallpapersState>(() =>
    getActiveWallpapers()
  );
  const [appliedToastMessage, setAppliedToastMessage] = useState<string | null>(null);

  useEffect(() => {
    return subscribeActiveWallpapers(() => {
      setActiveWallpapers(getActiveWallpapers());
    });
  }, []);

  const [mode, setMode] = useState<SearchMode>('live');
  const [searchMeta, setSearchMeta] = useState<SearchMeta | undefined>(undefined);
  const [cacheInfo, setCacheInfo] = useState<{
    fromCache: boolean;
    liveFetchFailed: boolean;
    cachedAt?: number;
  }>({
    fromCache: false,
    liveFetchFailed: false,
  });
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [recentSearches, setRecentSearches] = useState<RecentSearchEntry[]>(() =>
    getRecentSearches()
  );
  const [isLoading, setIsLoading] = useState(true);
  const [searchProgress, setSearchProgress] = useState<SearchProgress | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [, setIsPrefetching] = useState(false);
  const [, setHasPrefetchedNext] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [activeSearchQuery, setActiveSearchQuery] = useState<string>(DEFAULT_QUERY);
  const [hasMore, setHasMore] = useState(false);

  const prefersReducedMotion = useReducedMotion();
  const [sessionSeed, setSessionSeed] = useState<number>(() => createSessionSeed());
  const [sessionSeenIds, setSessionSeenIds] = useState<Set<string>>(() => getSeenWallpaperIds());
  const [redditListingIndex, setRedditListingIndex] = useState<number>(0);
  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [feedRefreshKey, setFeedRefreshKey] = useState(0);
  const [refreshSpinCount, setRefreshSpinCount] = useState(0);

  // Mobile Pull-to-Refresh (Discover tab)
  const [ptrPullDistance, setPtrPullDistance] = useState(0);
  const [isPtrPulling, setIsPtrPulling] = useState(false);
  const [isPtrRefreshing, setIsPtrRefreshing] = useState(false);
  const ptrStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const ptrPullingRef = useRef(false);
  const ptrHorizontalRef = useRef(false);
  const ptrThresholdHapticRef = useRef(false);
  const ptrPullDistanceRef = useRef(0);

  const [sortBy, setSortBy] = useState<SortOption>('fresh');
  const [aspectFilter, setAspectFilter] = useState<AspectFilter>('all');
  const [resolutionFilter, setResolutionFilter] = useState<ResolutionFilter>('all');
  const [colorPaletteFilter, setColorPaletteFilter] = useState<string | null>(null);
  const [hdOnly, setHdOnly] = useState(false);
  const [feedFilterConfig, setFeedFilterConfig] = useState<FeedFilterConfig>(() =>
    getFeedFilterConfig()
  );
  const [lockscreenSim, setLockscreenSim] = useState(false);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [isFiltersModalOpen, setIsFiltersModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [activeTag, setActiveTag] = useState<string | null>(null);

  // Client-side Visual Vibe & Color-Match Search State (zero-key HTML5 canvas)
  const [visualPalette, setVisualPalette] = useState<VisualVibePalette | null>(null);
  const [isExtractingVisualPalette, setIsExtractingVisualPalette] = useState(false);

  // Split-Screen 2-Wallpaper Comparison Modal State
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const [hasKeyboardHighlight, setHasKeyboardHighlight] = useState(false);
  const [lightboxPinId, setLightboxPinId] = useState<string | null>(null);
  const [customLightboxPin, setCustomLightboxPin] = useState<PinItem | null>(null);
  const [customLightboxPool, setCustomLightboxPool] = useState<PinItem[] | null>(null);
  const [lightboxInitialFullscreen, setLightboxInitialFullscreen] = useState(false);

  // Daily Wallpaper Auto-Rotation state (persisted in localStorage `pingrab_daily_wallpaper_v1`)
  const [dailyRotationConfig, setDailyRotationConfig] = useState<DailyWallpaperConfig>(() =>
    getDailyWallpaperConfig()
  );

  // Collections (Wallpapers tab) opened pack & custom collection state
  const [openedPack, setOpenedPack] = useState<WallpaperCategoryPack | null>(null);
  const [openedCustomCollectionId, setOpenedCustomCollectionId] = useState<string | null>(null);
  const [openedPackPins, setOpenedPackPins] = useState<PinItem[]>([]);

  const [isBundling, setIsBundling] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ completed: number; total: number } | null>(
    null
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const searchGenerationRef = useRef(0);
  const attemptedTagIdsRef = useRef<Set<string>>(new Set());
  const prefetchedBatchRef = useRef<{
    forCursor: string;
    response: SearchResponse;
  } | null>(null);
  const prefetchPromiseRef = useRef<{
    forCursor: string;
    promise: Promise<SearchResponse>;
  } | null>(null);

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedThemeVariant:
    | 'light'
    | 'alpine-snow'
    | 'amoled'
    | 'dark-slate'
    | 'midnight-ridge'
    | 'nanda-devi' =
    userSettings.themeVariant === 'system'
      ? systemPrefersDark
        ? 'amoled'
        : 'light'
      : userSettings.themeVariant;

  const isDark =
    resolvedThemeVariant !== 'light' && resolvedThemeVariant !== 'alpine-snow';
  const hapticsEnabled = userSettings.hapticsEnabled;
  const gridDensity = userSettings.gridDensity;
  const isShowingFavorites = activeTab === 'favorites';

  const handleUpdateSettings = useCallback((patch: Partial<UserSettings>) => {
    setUserSettings((prev) => {
      const next = { ...prev, ...patch };
      saveUserSettings(next);
      return next;
    });
  }, []);

  // Sync theme classes & mobile browser theme-color on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('theme-dark-slate', resolvedThemeVariant === 'dark-slate');
    root.classList.toggle('theme-amoled', resolvedThemeVariant === 'amoled');
    root.classList.toggle('theme-alpine-snow', resolvedThemeVariant === 'alpine-snow');
    root.classList.toggle('theme-midnight-ridge', resolvedThemeVariant === 'midnight-ridge');
    root.classList.toggle('theme-nanda-devi', resolvedThemeVariant === 'nanda-devi');

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      const colorMap: Record<typeof resolvedThemeVariant, string> = {
        light: '#F6F4EE',
        'alpine-snow': '#F3F7FB',
        'dark-slate': '#171B18',
        amoled: '#000000',
        'midnight-ridge': '#0B1018',
        'nanda-devi': '#0E1518',
      };
      themeColorMeta.setAttribute('content', colorMap[resolvedThemeVariant]);
    }
  }, [resolvedThemeVariant, isDark]);

  // Monitor browser online/offline state
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const favoriteIds = useMemo(() => new Set(favorites.map((p) => p.id)), [favorites]);
  const downloadedIds = useMemo(
    () => new Set(downloadHistory.map((d) => d.pinId)),
    [downloadHistory]
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (sortBy !== 'fresh') count++;
    if (aspectFilter !== 'all') count++;
    if (resolutionFilter !== 'all') count++;
    if (colorPaletteFilter !== null) count++;
    if (visualPalette !== null) count++;
    if (hdOnly) count++;
    if (isSelectMode) count++;
    return count;
  }, [sortBy, aspectFilter, resolutionFilter, colorPaletteFilter, visualPalette, hdOnly, isSelectMode]);

  const handleCycleGridDensity = useCallback(() => {
    if (hapticsEnabled) triggerHaptic(20);
    const nextDensity: GridDensity =
      gridDensity === 'standard'
        ? 'compact'
        : gridDensity === 'compact'
        ? 'ultra'
        : 'standard';
    handleUpdateSettings({ gridDensity: nextDensity });
  }, [hapticsEnabled, gridDensity, handleUpdateSettings]);

  const galleryGridClasses = useMemo(() => {
    if (gridDensity === 'ultra') {
      return 'grid w-full grid-cols-4 items-stretch gap-2 sm:grid-cols-5 sm:gap-2.5 md:grid-cols-6 xl:grid-cols-7';
    }
    if (gridDensity === 'compact') {
      return 'grid w-full grid-cols-3 items-stretch gap-2.5 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 xl:grid-cols-6';
    }
    return 'grid w-full grid-cols-2 items-stretch gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4';
  }, [gridDensity]);

  const skeletonBatchCount = useMemo(() => {
    if (gridDensity === 'ultra') return 8;
    if (gridDensity === 'compact') return 6;
    return 4;
  }, [gridDensity]);

  const handleToggleFavorite = useCallback(
    (pin: PinItem) => {
      if (hapticsEnabled) triggerHaptic(25);
      const updated = toggleFavoritePin(pin);
      setFavorites(updated);
    },
    [hapticsEnabled]
  );

  const showToast = useCallback((msg: string) => {
    setAppliedToastMessage(msg);
    window.setTimeout(() => {
      setAppliedToastMessage(null);
    }, 3400);
  }, []);

  const handleOpenInStudio = useCallback(
    (pin: PinItem) => {
      if (hapticsEnabled) triggerHaptic(25);
      markWallpaperSeen(pin.id);
      setStudioEditOverride(null);
      setStudioActivePin(pin);
      setRecentlyViewed(recordRecentlyViewedPin(pin));
      setLightboxPinId(null);
      setActiveTab('studio');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [hapticsEnabled]
  );

  const handleSaveToStudioLibrary = useCallback(
    (entry: StudioLibraryEdit) => {
      const { saved, edits } = saveStudioLibraryEdit(entry);
      setStudioLibraryEdits(edits);
      setDownloadHistory(getDownloadHistory());
      showToast(
        saved
          ? 'Saved edit to Library → Studio Edits.'
          : 'Storage is almost full—older edits may need clearing.'
      );
    },
    [showToast]
  );

  const handleDeleteStudioLibraryEdit = useCallback(
    (id: string) => {
      setStudioLibraryEdits(deleteStudioLibraryEdit(id));
      showToast('Removed edit from Studio Edits.');
    },
    [showToast]
  );

  const handleReopenStudioEdit = useCallback(
    (entry: StudioLibraryEdit) => {
      if (hapticsEnabled) triggerHaptic(20);
      const restoredPin: PinItem = {
        id: entry.sourcePinId || entry.id,
        title: entry.title,
        imageUrl: entry.sourceImageUrl || entry.previewDataUrl,
        fallbackUrl: entry.sourceFallbackUrl || entry.previewDataUrl,
        width: entry.width,
        height: entry.height,
        dominantColor: entry.dominantColor || '#171717',
        sourceUrl: '',
        isHdOriginal: true,
      };
      setStudioActivePin(restoredPin);
      setStudioEditOverride({
        pinId: restoredPin.id,
        editState: entry.editState || {},
        nonce: Date.now(),
      });
      setActiveTab('studio');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [hapticsEnabled]
  );

  const handleOpenPinCardLightbox = useCallback(
    (pin: PinItem, openInFullscreen = false) => {
      setHasKeyboardHighlight(false);
      setCustomLightboxPool(null);
      setCustomLightboxPin(null);
      setLightboxInitialFullscreen(Boolean(openInFullscreen));
      setLightboxPinId(pin.id);
      startTransition(() => {
        setRecentlyViewed(recordRecentlyViewedPin(pin));
      });
    },
    []
  );

  const handlePreviewFeaturedPin = useCallback(
    (pin: PinItem, allFeaturedPins: PinItem[]) => {
      setCustomLightboxPool(allFeaturedPins);
      setCustomLightboxPin(pin);
      setLightboxInitialFullscreen(true);
      setLightboxPinId(pin.id);
      startTransition(() => {
        setRecentlyViewed(recordRecentlyViewedPin(pin));
      });
    },
    []
  );

  const handleSelectTab = useCallback(
    (tab: AppTab) => {
      if (hapticsEnabled) triggerHaptic(10);

      if (activeTab === 'explore' && tab !== 'explore') {
        try {
          sessionStorage.setItem(EXPLORE_SCROLL_KEY, String(window.scrollY));
        } catch {
          // ignore
        }
      }

      if (
        tab === 'categories' &&
        activeTab === 'categories' &&
        (openedPack !== null || openedCustomCollectionId !== null)
      ) {
        setOpenedPack(null);
        setOpenedCustomCollectionId(null);
      }

      setActiveTab(tab);
      setSelectedIds(new Set());
      setActiveTag(null);

      if (tab === 'explore') {
        window.setTimeout(() => {
          try {
            const savedPos = sessionStorage.getItem(EXPLORE_SCROLL_KEY);
            if (savedPos) {
              window.scrollTo({ top: Number(savedPos), behavior: 'smooth' });
            }
          } catch {
            // ignore
          }
        }, 50);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [activeTab, hapticsEnabled, openedPack, openedCustomCollectionId]
  );

  const handlePackPinsLoaded = useCallback((pins: PinItem[]) => {
    setOpenedPackPins(pins);
  }, []);

  const triggerBackgroundPrefetch = useCallback(
    (
      query: string,
      cursor: string | null | undefined,
      searchQuery: string,
      generation: number
    ) => {
      if (!cursor || !isOnline) return;
      if (prefetchedBatchRef.current?.forCursor === cursor) return;
      if (prefetchPromiseRef.current?.forCursor === cursor) return;

      setIsPrefetching(true);
      setHasPrefetchedNext(false);

      const promise = searchPins(query, {
        cursor,
        activeSearchQuery: searchQuery,
      });

      prefetchPromiseRef.current = { forCursor: cursor, promise };

      void promise
        .then((res) => {
          if (searchGenerationRef.current !== generation) return;
          if (res.pins.length > 0) {
            prefetchedBatchRef.current = { forCursor: cursor, response: res };
            setHasPrefetchedNext(true);
          }
        })
        .catch(() => {
          // Prefetch failures are silent; loadMorePins can retry on demand
        })
        .finally(() => {
          if (prefetchPromiseRef.current?.forCursor === cursor) {
            prefetchPromiseRef.current = null;
          }
          if (searchGenerationRef.current === generation) {
            setIsPrefetching(false);
          }
        });
    },
    [isOnline]
  );

  const runSearch = useCallback(
    async (
      queryToRun: string,
      forceRefresh = false,
      overrideListing?: RedditListing,
      overrideSeed?: number,
      overrideSeen?: Set<string>
    ) => {
      const trimmed = queryToRun.trim();
      if (!trimmed) return;

      const isDiscoverMix = trimmed.toLowerCase() === 'fresh mix';
      if (!isDiscoverMix && hapticsEnabled) triggerHaptic(30);

      const generation = ++searchGenerationRef.current;
      prefetchedBatchRef.current = null;
      prefetchPromiseRef.current = null;

      setActiveTab((prev) =>
        prev === 'favorites' || prev === 'categories' || prev === 'studio'
          ? 'explore'
          : prev
      );
      setActiveQuery(trimmed);
      setActiveTag(null);
      setSelectedIds(new Set());
      setHighlightedIndex(0);
      setHasKeyboardHighlight(false);
      setLightboxPinId(null);
      setCustomLightboxPool(null);
      setLightboxInitialFullscreen(false);
      setNextCursor(null);
      setHasMore(false);

      const activeSeed = overrideSeed ?? (forceRefresh ? createSessionSeed() : sessionSeed);
      const activeSeen = overrideSeen ?? (forceRefresh ? getSeenWallpaperIds() : sessionSeenIds);
      const activeListing =
        overrideListing ?? REDDIT_LISTING_ROTATION[redditListingIndex % REDDIT_LISTING_ROTATION.length];

      if (forceRefresh && !overrideSeed) {
        setSessionSeed(activeSeed);
        setSessionSeenIds(activeSeen);
        setFeedRefreshKey((k) => k + 1);
      }

      setIsLoading(true);
      setSearchProgress(
        isDiscoverMix ? null : { loaded: 0, target: 100, page: 1 }
      );
      setIsPrefetching(false);
      setHasPrefetchedNext(false);
      setRawPins([]);
      setCacheInfo((prev) => ({ ...prev, liveFetchFailed: false }));
      attemptedTagIdsRef.current.clear();

      try {
        const response = await searchPins(trimmed, {
          targetLimit: 100,
          forceRefresh,
          sessionSeed: activeSeed,
          seenIds: activeSeen,
          redditListing: activeListing,
          onProgress: (progress) => {
            if (searchGenerationRef.current === generation && !isDiscoverMix) {
              setSearchProgress(progress);
            }
          },
          onBatch: (batchPins, batchMeta) => {
            if (searchGenerationRef.current !== generation) return;
            if (batchPins.length > 0 && !isDiscoverMix) {
              setRawPinsVersion(generation);
              setRawPins(hydratePinsWithCachedTags(batchPins));
              if (batchMeta) {
                setSearchMeta(batchMeta);
              }
              setIsLoading(false);
            }
          },
        });

        if (searchGenerationRef.current !== generation) return;

        const hydratedPins = hydratePinsWithCachedTags(response.pins);
        const preparedPins =
          isDiscoverMix || sortBy !== 'fresh'
            ? hydratedPins
            : deprioritizeSeenPins(fisherYatesShuffle(hydratedPins, activeSeed), activeSeen);

        setRawPinsVersion(generation);
        setRawPins(preparedPins);
        setMode(response.mode);
        setSearchMeta(response.meta);
        const next = response.nextCursor || null;
        const resolvedQuery = response.activeSearchQuery || trimmed;
        const moreAvailable = Boolean(response.hasMore && next);

        setNextCursor(next);
        setActiveSearchQuery(resolvedQuery);
        setHasMore(moreAvailable);
        setCacheInfo({
          fromCache: Boolean(response.fromCache),
          liveFetchFailed: Boolean(response.liveFetchFailed),
          cachedAt: response.cachedAt,
        });
        if (!isDiscoverMix) {
          setRecentSearches(saveRecentSearch(trimmed, response.pins.length, response.meta));
        }

        if (moreAvailable && next && !next.startsWith('mix:')) {
          triggerBackgroundPrefetch(trimmed, next, resolvedQuery, generation);
        }
      } finally {
        if (searchGenerationRef.current === generation) {
          setIsLoading(false);
          setSearchProgress(null);
        }
      }
    },
    [hapticsEnabled, redditListingIndex, sessionSeed, sessionSeenIds, sortBy, triggerBackgroundPrefetch]
  );

  const handleRefreshDiscoverFeed = useCallback(async () => {
    if (hapticsEnabled) triggerHaptic(10);
    setIsRefreshingFeed(true);
    setRefreshSpinCount((c) => c + 1);
    // Mark the current top visible batch as seen so refresh always pushes them down in favor of fresh art
    rawPins.slice(0, 18).forEach((p) => markWallpaperSeen(p.id));
    const nextSeed = createSessionSeed();
    const latestSeen = getSeenWallpaperIds();
    const nextListingIdx = (redditListingIndex + 1) % REDDIT_LISTING_ROTATION.length;
    const nextListing = REDDIT_LISTING_ROTATION[nextListingIdx];

    setRedditListingIndex(nextListingIdx);
    setSessionSeed(nextSeed);
    setSessionSeenIds(latestSeen);
    setSortBy('fresh');
    setHighlightedIndex(0);
    setHasKeyboardHighlight(false);
    setFeedRefreshKey((k) => k + 1);

    try {
      if (activeQuery.trim().toLowerCase() === 'fresh mix') {
        await runSearch('Fresh Mix', true, nextListing, nextSeed, latestSeen);
      } else if (mode === 'preview' || cacheInfo.liveFetchFailed || !isOnline) {
        setRawPinsVersion((v) => v + 1);
        setRawPins(hydratePinsWithCachedTags(generatePreviewPins(activeQuery, nextSeed, latestSeen)));
      } else {
        await runSearch(activeQuery, true, nextListing, nextSeed, latestSeen);
      }
    } finally {
      setIsRefreshingFeed(false);
    }
  }, [
    activeQuery,
    cacheInfo.liveFetchFailed,
    hapticsEnabled,
    isOnline,
    mode,
    rawPins,
    redditListingIndex,
    runSearch,
  ]);

  const loadMorePins = useCallback(async () => {
    const isDiscoverMix =
      activeQuery.trim().toLowerCase() === 'fresh mix' ||
      Boolean(nextCursor?.startsWith('mix:'));

    if (
      isShowingFavorites ||
      activeTab === 'categories' ||
      activeTab === 'studio' ||
      !hasMore ||
      !nextCursor ||
      isLoadingMore ||
      isLoading ||
      (!isOnline && !isDiscoverMix)
    ) {
      return;
    }

    if (hapticsEnabled) triggerHaptic(15);

    const generation = searchGenerationRef.current;
    const cursorToConsume = nextCursor;
    setIsLoadingMore(true);

    try {
      let response: SearchResponse;

      if (prefetchedBatchRef.current?.forCursor === cursorToConsume) {
        response = prefetchedBatchRef.current.response;
        prefetchedBatchRef.current = null;
        setHasPrefetchedNext(false);
      } else if (prefetchPromiseRef.current?.forCursor === cursorToConsume) {
        response = await prefetchPromiseRef.current.promise;
        prefetchedBatchRef.current = null;
        setHasPrefetchedNext(false);
      } else {
        response = await searchPins(activeQuery, {
          cursor: cursorToConsume,
          activeSearchQuery,
          sessionSeed,
          seenIds: sessionSeenIds,
        });
      }

      if (searchGenerationRef.current !== generation) return;

      if (response.pins.length > 0) {
        setRawPins((prev) => {
          const seenIds = new Set(prev.map((p) => p.id));
          const seenUrls = new Set(prev.map((p) => p.imageUrl));
          const uniqueNew = hydratePinsWithCachedTags(
            response.pins.filter((p) => !seenIds.has(p.id) && !seenUrls.has(p.imageUrl))
          );
          const orderedNew =
            isDiscoverMix || sortBy !== 'fresh'
              ? uniqueNew
              : deprioritizeSeenPins(
                  fisherYatesShuffle(uniqueNew, (sessionSeed ^ prev.length) >>> 0),
                  sessionSeenIds
                );
          const merged = [...prev, ...orderedNew];
          if (!isDiscoverMix) {
            saveCachedSearch(activeQuery, merged, searchMeta);
            setRecentSearches(saveRecentSearch(activeQuery, merged.length, searchMeta));
          }
          return merged;
        });
      }

      const followingCursor = response.nextCursor || null;
      const followingQuery = response.activeSearchQuery || activeSearchQuery;
      const moreAvailable = Boolean(
        response.hasMore && followingCursor && response.pins.length > 0
      );

      setNextCursor(followingCursor);
      setActiveSearchQuery(followingQuery);
      setHasMore(moreAvailable);

      if (moreAvailable && followingCursor && !followingCursor.startsWith('mix:')) {
        triggerBackgroundPrefetch(activeQuery, followingCursor, followingQuery, generation);
      }
    } finally {
      if (searchGenerationRef.current === generation) {
        setIsLoadingMore(false);
      }
    }
  }, [
    isShowingFavorites,
    activeTab,
    hasMore,
    nextCursor,
    isLoadingMore,
    isLoading,
    isOnline,
    hapticsEnabled,
    activeQuery,
    activeSearchQuery,
    sessionSeed,
    sessionSeenIds,
    sortBy,
    searchMeta,
    triggerBackgroundPrefetch,
  ]);

  const initialBootDoneRef = useRef(false);
  useEffect(() => {
    if (initialBootDoneRef.current) return;
    initialBootDoneRef.current = true;
    void runSearch(DEFAULT_QUERY);
  }, [runSearch]);

  // Auto-load additional matches seamlessly before reaching bottom
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    const isDiscoverMix =
      activeQuery.trim().toLowerCase() === 'fresh mix' ||
      Boolean(nextCursor?.startsWith('mix:'));

    if (
      isShowingFavorites ||
      activeTab === 'categories' ||
      activeTab === 'studio' ||
      !sentinel ||
      !hasMore ||
      isLoading ||
      isLoadingMore ||
      (!isOnline && !isDiscoverMix)
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMorePins();
        }
      },
      { rootMargin: '700px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    isShowingFavorites,
    activeTab,
    activeQuery,
    nextCursor,
    hasMore,
    isLoading,
    isLoadingMore,
    isOnline,
    loadMorePins,
  ]);

  // Progressive ML image tagging for loaded remote pins (feeds clickable hashtags in Wallpaper Preview Modal)
  useEffect(() => {
    if (isLoading || !isOnline || mode === 'preview' || rawPins.length === 0) {
      return;
    }

    const candidates = rawPins.filter(
      (p) => (!p.tags || p.tags.length === 0) && !attemptedTagIdsRef.current.has(p.id)
    );
    if (candidates.length === 0) return;

    const targets = candidates.slice(0, 24);
    targets.forEach((p) => attemptedTagIdsRef.current.add(p.id));

    const controller = new AbortController();
    const generation = searchGenerationRef.current;

    void generateTagsForPins(
      targets,
      (batchTags) => {
        if (searchGenerationRef.current !== generation) return;
        setRawPins((prev) =>
          prev.map((pin) =>
            batchTags[pin.id] ? { ...pin, tags: batchTags[pin.id] } : pin
          )
        );
      },
      controller.signal
    );

    return () => controller.abort();
  }, [rawPins, isLoading, isOnline, mode, activeQuery]);

  const activeSourcePins = isShowingFavorites ? favorites : rawPins;

  const handleToggleTag = useCallback(
    (tag: string | null) => {
      if (hapticsEnabled) triggerHaptic(15);
      if (!tag) {
        setActiveTag(null);
        return;
      }
      setActiveTag((prev) =>
        prev && prev.toLowerCase() === tag.toLowerCase() ? null : tag.toLowerCase()
      );
    },
    [hapticsEnabled]
  );

  const handleToggleCleanFeed = useCallback(() => {
    if (hapticsEnabled) triggerHaptic(20);
    setFeedFilterConfig((prev) => {
      const next: FeedFilterConfig = {
        ...prev,
        cleanFeedEnabled: !prev.cleanFeedEnabled,
      };
      saveFeedFilterConfig(next);
      return next;
    });
  }, [hapticsEnabled]);

  const visiblePins = useMemo(() => {
    let list = [...activeSourcePins];

    // Automatic wallpaper relevance, commercial domain & mobile portrait ratio filtering
    if (!isShowingFavorites) {
      list = filterWallpaperFeed(list, feedFilterConfig, {
        query: activeQuery,
        isMobileCategory: true,
        allowLandscape: aspectFilter === 'square' || aspectFilter === 'landscape',
      });
    }

    if (aspectFilter !== 'all') {
      list = list.filter((p) => matchesAspectFilter(p.width, p.height, aspectFilter));
    }

    if (resolutionFilter !== 'all') {
      list = list.filter((p) =>
        matchesResolutionFilter(p.width, p.height, resolutionFilter)
      );
    }

    if (colorPaletteFilter !== null) {
      list = list.filter((p) => matchesColorPalette(p, colorPaletteFilter));
    }

    if (hdOnly) {
      list = list.filter((p) => Math.max(p.width, p.height) >= 1080);
    }

    if (activeTag) {
      const target = activeTag.toLowerCase();
      list = list.filter((p) => p.tags?.some((t) => t.toLowerCase() === target));
    }

    if (visualPalette && visualPalette.colors.length > 0) {
      return rankAndFilterPinsByVibePalette(list, visualPalette.colors);
    }

    const queryTokens = activeQuery
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2);

    const computeQueryMatchScore = (pin: PinItem): number => {
      if (queryTokens.length === 0) return 0;
      const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();
      let hits = 0;
      for (const tok of queryTokens) {
        if (corpus.includes(tok)) hits += 1;
      }
      return hits;
    };

    const computePopularityScore = (pin: PinItem, originalIdx: number): number => {
      const favBoost = favoriteIds.has(pin.id) ? 30 : 0;
      const w = pin.width || 1080;
      const h = pin.height || 1920;
      const maxDim = Math.max(w, h);
      const resScore = maxDim >= 3840 ? 28 : maxDim >= 2560 ? 20 : maxDim >= 1920 ? 13 : 6;
      const ratio = h > 0 ? w / h : 0.5625;
      const phoneFitScore = Math.max(0, 18 - Math.abs(ratio - 0.54) * 55);
      const queryRelevance = computeQueryMatchScore(pin) * 4.5;
      const basePopularity =
        typeof pin.popularityScore === 'number'
          ? pin.popularityScore * 0.45
          : Math.max(0, 24 - originalIdx * 0.35);
      return favBoost + basePopularity + resScore + phoneFitScore + queryRelevance;
    };

    let indexed = list.map((pin, idx) => ({ pin, idx, id: pin.id }));

    if (sortBy === 'fresh') {
      // Raw Discover feed is already Fisher-Yates shuffled and seen-deprioritized per batch
      // on load/refresh so infinite scroll appending never reshuffles cards already on screen.
      if (isShowingFavorites) {
        indexed = fisherYatesShuffle(indexed, sessionSeed);
      }
    } else if (sortBy === 'highest-res') {
      indexed.sort((a, b) => {
        const areaDiff = b.pin.width * b.pin.height - a.pin.width * a.pin.height;
        if (areaDiff !== 0) return areaDiff;
        const maxDiff = Math.max(b.pin.width, b.pin.height) - Math.max(a.pin.width, a.pin.height);
        return maxDiff !== 0 ? maxDiff : a.idx - b.idx;
      });
    } else if (sortBy === 'vertical-first') {
      indexed.sort((a, b) => {
        const aRatio = a.pin.height > 0 ? a.pin.width / a.pin.height : 1;
        const bRatio = b.pin.height > 0 ? b.pin.width / b.pin.height : 1;
        const aDiff = Math.abs(aRatio - 0.535); // Ideal 9:16–9:19.5 vertical phone ratio
        const bDiff = Math.abs(bRatio - 0.535);
        if (Math.abs(aDiff - bDiff) > 0.004) return aDiff - bDiff;
        return b.pin.height - a.pin.height || a.idx - b.idx;
      });
    } else if (sortBy === 'popular') {
      indexed.sort((a, b) => {
        const diff = computePopularityScore(b.pin, b.idx) - computePopularityScore(a.pin, a.idx);
        if (Math.abs(diff) > 0.01) return diff;
        const aSeen = sessionSeenIds.has(a.pin.id) ? 1 : 0;
        const bSeen = sessionSeenIds.has(b.pin.id) ? 1 : 0;
        return aSeen - bSeen || a.idx - b.idx;
      });
    } else if (sortBy === 'newest') {
      indexed.sort((a, b) => {
        const aTime = a.pin.createdAt ?? a.pin.savedAt ?? 0;
        const bTime = b.pin.createdAt ?? b.pin.savedAt ?? 0;
        if (bTime !== aTime) return bTime - aTime;
        const aSeen = sessionSeenIds.has(a.pin.id) ? 1 : 0;
        const bSeen = sessionSeenIds.has(b.pin.id) ? 1 : 0;
        return aSeen - bSeen || a.idx - b.idx;
      });
    } else if (sortBy === 'amoled') {
      indexed.sort((a, b) => {
        const amoledDiff = estimatePinAmoledPercent(b.pin) - estimatePinAmoledPercent(a.pin);
        if (amoledDiff !== 0) return amoledDiff;
        const aSeen = sessionSeenIds.has(a.pin.id) ? 1 : 0;
        const bSeen = sessionSeenIds.has(b.pin.id) ? 1 : 0;
        return aSeen - bSeen || a.idx - b.idx;
      });
    } else if (sortBy === 'best-match') {
      indexed.sort((a, b) => {
        const matchDiff = computeQueryMatchScore(b.pin) - computeQueryMatchScore(a.pin);
        if (matchDiff !== 0) return matchDiff;
        return a.idx - b.idx;
      });
    }

    return indexed.map((entry) => entry.pin);
  }, [
    activeSourcePins,
    isShowingFavorites,
    feedFilterConfig,
    activeQuery,
    aspectFilter,
    resolutionFilter,
    colorPaletteFilter,
    visualPalette,
    hdOnly,
    activeTag,
    sortBy,
    favoriteIds,
    sessionSeed,
    sessionSeenIds,
  ]);

  // Keep highlighted index bounded when filters change
  useEffect(() => {
    if (visiblePins.length === 0) {
      setHighlightedIndex(0);
    } else if (highlightedIndex >= visiblePins.length) {
      setHighlightedIndex(visiblePins.length - 1);
    }
  }, [visiblePins.length, highlightedIndex]);

  const lightboxPool = useMemo(() => {
    if (customLightboxPool && customLightboxPool.length > 0) {
      return customLightboxPool;
    }
    if (
      activeTab === 'categories' &&
      (openedPack || openedCustomCollectionId) &&
      openedPackPins.length > 0
    ) {
      return openedPackPins;
    }
    return visiblePins;
  }, [
    customLightboxPool,
    activeTab,
    openedPack,
    openedCustomCollectionId,
    openedPackPins,
    visiblePins,
  ]);

  const lightboxIndex = useMemo(() => {
    if (!lightboxPinId) return -1;
    return lightboxPool.findIndex((p) => p.id === lightboxPinId);
  }, [lightboxPinId, lightboxPool]);

  const lightboxPin =
    lightboxIndex >= 0
      ? lightboxPool[lightboxIndex]
      : customLightboxPin && customLightboxPin.id === lightboxPinId
      ? customLightboxPin
      : null;

  const prevLightboxPin = lightboxIndex > 0 ? lightboxPool[lightboxIndex - 1] : null;
  const nextLightboxPin =
    lightboxIndex >= 0 && lightboxIndex < lightboxPool.length - 1
      ? lightboxPool[lightboxIndex + 1]
      : null;

  // Dynamic Material You Accent Engine: adapts buttons, active pills, and sliders
  // to the dominant color of the currently selected/featured wallpaper, with manual fallback.
  const activeWallpaperDominantColor = useMemo(() => {
    if (lightboxPin?.dominantColor) return lightboxPin.dominantColor;
    if (activeTab === 'studio' && studioActivePin?.dominantColor) {
      return studioActivePin.dominantColor;
    }
    if (studioActivePin?.dominantColor) return studioActivePin.dominantColor;
    if (dailyRotationConfig.activePinSnapshot?.dominantColor) {
      return dailyRotationConfig.activePinSnapshot.dominantColor;
    }
    if (visiblePins[highlightedIndex]?.dominantColor) {
      return visiblePins[highlightedIndex].dominantColor;
    }
    return visiblePins[0]?.dominantColor || favorites[0]?.dominantColor || undefined;
  }, [
    lightboxPin?.dominantColor,
    activeTab,
    studioActivePin?.dominantColor,
    dailyRotationConfig.activePinSnapshot?.dominantColor,
    visiblePins,
    highlightedIndex,
    favorites,
  ]);

  const resolvedAccentPalette = useMemo(() => {
    const manualFallback = userSettings.accentColor || '#C86D51';
    const seedHex = userSettings.dynamicWallpaperAccent
      ? activeWallpaperDominantColor || manualFallback
      : manualFallback;
    return buildMaterialYouAccent(seedHex, isDark, manualFallback);
  }, [
    userSettings.dynamicWallpaperAccent,
    userSettings.accentColor,
    activeWallpaperDominantColor,
    isDark,
  ]);

  useEffect(() => {
    const root = document.documentElement;
    const isThemeNativeAccent =
      resolvedThemeVariant === 'alpine-snow' ||
      resolvedThemeVariant === 'midnight-ridge' ||
      resolvedThemeVariant === 'nanda-devi';
    const isDefaultManual =
      !userSettings.dynamicWallpaperAccent &&
      (!userSettings.accentColor ||
        userSettings.accentColor.toUpperCase() === '#C86D51' ||
        isThemeNativeAccent);

    if (isDefaultManual) {
      root.style.removeProperty('--pg-primary');
      root.style.removeProperty('--pg-primary-hover');
      root.style.removeProperty('--pg-primary-ink');
      root.style.removeProperty('--pg-shadow-primary');
      return;
    }

    root.style.setProperty('--pg-primary', resolvedAccentPalette.primary);
    root.style.setProperty('--pg-primary-hover', resolvedAccentPalette.hover);
    root.style.setProperty('--pg-primary-ink', resolvedAccentPalette.ink);
    root.style.setProperty('--pg-shadow-primary', resolvedAccentPalette.shadowRgba);
  }, [
    userSettings.dynamicWallpaperAccent,
    userSettings.accentColor,
    resolvedThemeVariant,
    resolvedAccentPalette,
  ]);

  // Deduplicated pool of all known pins for Daily Auto-Rotation resolution
  const allKnownPins = useMemo(() => {
    const map = new Map<string, PinItem>();
    for (const p of favorites) map.set(p.id, p);
    for (const p of rawPins) if (!map.has(p.id)) map.set(p.id, p);
    for (const p of openedPackPins) if (!map.has(p.id)) map.set(p.id, p);
    for (const p of recentlyViewed) if (!map.has(p.id)) map.set(p.id, p);
    if (
      dailyRotationConfig.activePinSnapshot &&
      !map.has(dailyRotationConfig.activePinSnapshot.id)
    ) {
      map.set(dailyRotationConfig.activePinSnapshot.id, dailyRotationConfig.activePinSnapshot);
    }
    return Array.from(map.values());
  }, [favorites, rawPins, openedPackPins, recentlyViewed, dailyRotationConfig.activePinSnapshot]);

  // Keep latest pins/collections in refs so mount & visibilitychange scheduler stays crisp
  const rotationDepsRef = useRef({ favorites, collections, allKnownPins });
  rotationDepsRef.current = { favorites, collections, allKnownPins };

  useEffect(() => {
    const runScheduledCheck = (trigger: 'mount' | 'visibility') => {
      const { favorites: favs, collections: cols, allKnownPins: known } =
        rotationDepsRef.current;
      const result = checkAndRunScheduledRotation(favs, cols, trigger, known);
      setDailyRotationConfig(result.config);
      if (result.rotated && result.selectedPin) {
        showToast(`Daily Wallpaper rotated to "${result.selectedPin.title.slice(0, 36)}"`);
      }
    };

    // Check immediately on app load
    runScheduledCheck('mount');

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runScheduledCheck('visibility');
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [showToast]);

  const handleUpdateDailyRotation = useCallback(
    (patch: Partial<DailyWallpaperConfig>) => {
      if (hapticsEnabled) triggerHaptic(15);
      setDailyRotationConfig((prev) => {
        const merged: DailyWallpaperConfig = { ...prev, ...patch };
        // If user just enabled Daily Auto-Rotate and no active wallpaper is selected yet, pick one immediately
        if (merged.enabled && !merged.activePinId) {
          const eligible = getEligibleRotationPins(
            merged,
            favorites,
            collections,
            allKnownPins
          );
          if (eligible.length > 0) {
            const { config: rotatedCfg } = rotateDailyWallpaper(merged, eligible);
            return rotatedCfg;
          }
        }
        saveDailyWallpaperConfig(merged);
        return merged;
      });
    },
    [hapticsEnabled, favorites, collections, allKnownPins]
  );

  const handleRotateDailyNow = useCallback((): PinItem | null => {
    if (hapticsEnabled) triggerHaptic(30);
    const eligible = getEligibleRotationPins(
      dailyRotationConfig,
      favorites,
      collections,
      allKnownPins
    );
    const { config: updated, selectedPin } = rotateDailyWallpaper(
      dailyRotationConfig,
      eligible
    );
    setDailyRotationConfig(updated);
    if (selectedPin) {
      showToast(`Rotated daily wallpaper: "${selectedPin.title.slice(0, 36)}"`);
    } else {
      showToast('Save wallpapers or broaden filters to enable Daily Rotation.');
    }
    return selectedPin;
  }, [hapticsEnabled, dailyRotationConfig, favorites, collections, allKnownPins, showToast]);

  const handlePreviewPinInStudio = useCallback(
    (pin: PinItem) => {
      if (hapticsEnabled) triggerHaptic(20);
      setCustomLightboxPin(pin);
      setLightboxInitialFullscreen(false);
      setLightboxPinId(pin.id);
      setRecentlyViewed(recordRecentlyViewedPin(pin));
    },
    [hapticsEnabled]
  );

  const handleExportStashJson = useCallback(() => {
    if (hapticsEnabled) triggerHaptic(30);
    const backup = buildLocalStashBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(blob, `pingrab-stash-backup-${dateStamp}.json`);
    const editsCount = backup.studioLibraryEdits?.length || 0;
    showToast(
      `Exported ${backup.favorites.length} favorites, ${backup.collections.length} collections & ${editsCount} Studio edits.`
    );
  }, [hapticsEnabled, showToast]);

  const handleImportStashJson = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        try {
          const res = importLocalStashBackup(text);
          setFavorites(res.favorites);
          setCollections(res.collections);
          setStudioLibraryEdits(res.studioLibraryEdits);
          setUserSettings(res.userSettings);
          setFeedFilterConfig(res.feedFilterConfig);
          setDailyRotationConfig(res.dailyWallpaper);
          if (hapticsEnabled) triggerHaptic(35);
          showToast(
            `Restored ${res.favorites.length} favorites, ${res.collections.length} collections & ${res.studioLibraryEdits.length} Studio edits.`
          );
          if (navigator.onLine) {
            void cacheLibraryAssetsForOffline(res.favorites, res.studioLibraryEdits);
          }
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Could not import stash JSON file.'
          );
        }
      };
      reader.readAsText(file);
    },
    [hapticsEnabled, showToast]
  );

  // Proactively cache saved Library wallpaper assets into the PWA Service Worker media bucket for offline access
  useEffect(() => {
    if (!isOnline || (favorites.length === 0 && studioLibraryEdits.length === 0)) return;
    const timer = window.setTimeout(() => {
      void cacheLibraryAssetsForOffline(favorites, studioLibraryEdits);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [isOnline, favorites, studioLibraryEdits]);

  const handleSyncOfflineLibrary = useCallback(async (): Promise<number> => {
    if (hapticsEnabled) triggerHaptic(20);
    const result = await cacheLibraryAssetsForOffline(favorites, studioLibraryEdits, 80);
    const stats = await getOfflineLibraryCacheStats();
    if (result.supported) {
      showToast(
        result.totalEligible > 0
          ? `Cached ${result.cachedCount} Library wallpaper${result.cachedCount === 1 ? '' : 's'} for offline use.`
          : 'App shell ready offline. Heart wallpapers to cache them too.'
      );
    }
    return stats.cachedAssets;
  }, [favorites, studioLibraryEdits, hapticsEnabled, showToast]);

  const handleClearAllCache = useCallback(() => {
    if (hapticsEnabled) triggerHaptic(25);
    clearSearchCacheOnly();
    setRecentSearches(clearRecentSearches());
    setDownloadHistory(clearDownloadHistory());
    setRecentlyViewed(clearRecentlyViewedPins());
    showToast('Cache & history cleared while keeping Favorites, Collections & Studio Edits.');
  }, [hapticsEnabled, showToast]);

  const toggleSelectPin = useCallback(
    (id: string) => {
      if (hapticsEnabled) triggerHaptic(20);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
    },
    [hapticsEnabled]
  );

  const handleLongPressSelect = useCallback(
    (id: string) => {
      if (hapticsEnabled) triggerHaptic(35);
      setIsSelectMode(true);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    },
    [hapticsEnabled]
  );

  const handleDimensionsLoaded = useCallback((id: string, width: number, height: number) => {
    const patchList = (prev: PinItem[]) => {
      const target = prev.find((p) => p.id === id);
      if (!target || (target.width === width && target.height === height)) {
        return prev;
      }
      // Never downgrade known higher-resolution dimensions with a smaller thumbnail load
      const existingArea = (target.width || 0) * (target.height || 0);
      if (existingArea > 0 && width * height < existingArea) {
        return prev;
      }
      return prev.map((p) =>
        p.id === id
          ? {
              ...p,
              width,
              height,
              isHdOriginal: Math.max(width, height) >= 1000,
            }
          : p
      );
    };
    setRawPins(patchList);
    setOpenedPackPins(patchList);
  }, []);

  const handleSelectTop10 = useCallback(() => {
    if (hapticsEnabled) triggerHaptic(30);
    const topIds = visiblePins.slice(0, 10).map((p) => p.id);
    setIsSelectMode(true);
    setSelectedIds(new Set(topIds));
  }, [hapticsEnabled, visiblePins]);

  const handleSelectAll = useCallback(() => {
    if (hapticsEnabled) triggerHaptic(30);
    setIsSelectMode(true);
    setSelectedIds(new Set(visiblePins.map((p) => p.id)));
  }, [hapticsEnabled, visiblePins]);

  const handleClearSelection = useCallback(() => {
    if (hapticsEnabled) triggerHaptic(20);
    setSelectedIds(new Set());
    setIsSelectMode(false);
  }, [hapticsEnabled]);

  const handleSingleDownload = useCallback(
    async (pin: PinItem, index: number, dimPercent = 0) => {
      if (hapticsEnabled) triggerHaptic(40);
      await downloadSinglePin(
        pin,
        index,
        isShowingFavorites ? 'saved-wallpapers' : activeQuery,
        mode,
        dimPercent
      );
      setDownloadHistory(getDownloadHistory());
    },
    [activeQuery, hapticsEnabled, isShowingFavorites, mode]
  );

  const handleDownload916Crop = useCallback(
    async (pin: PinItem, index: number, dimPercent: number) => {
      if (hapticsEnabled) triggerHaptic(40);
      await downloadCropped916Wallpaper(
        pin,
        isShowingFavorites ? 'saved-wallpapers' : activeQuery,
        index,
        mode,
        dimPercent
      );
      setDownloadHistory(getDownloadHistory());
    },
    [activeQuery, hapticsEnabled, isShowingFavorites, mode]
  );

  const handleApplyWallpaper = useCallback(
    (pin: PinItem) => {
      if (hapticsEnabled) triggerHaptic(50);
      setRecentlyAppliedPinId(pin.id);
      setActiveWallpapers(getActiveWallpapers());
      window.setTimeout(() => {
        setRecentlyAppliedPinId(null);
      }, 3200);
    },
    [hapticsEnabled]
  );

  const handleFindSimilar = useCallback(
    async (pin: PinItem) => {
      if (hapticsEnabled) triggerHaptic(30);
      const tagSeed = pin.tags && pin.tags.length > 0 ? pin.tags.slice(0, 3).join(' ') : '';
      const fallbackQuery = `${pin.title} ${tagSeed} Phone Wallpaper 4K`.trim();
      void runSearch(fallbackQuery);
    },
    [hapticsEnabled, runSearch]
  );

  const handlePickVisualPaletteFile = useCallback(
    async (file: File) => {
      if (hapticsEnabled) triggerHaptic(25);
      setIsExtractingVisualPalette(true);
      try {
        const palette = await extractDominantColorsFromImageFile(file, 3);
        setVisualPalette(palette);
        setColorPaletteFilter(null);
        showToast(
          `Matched palette ${palette.colors.map((c) => c.hex).join(' · ')}`
        );
      } catch {
        showToast('Unable to read colors from that image.');
      } finally {
        setIsExtractingVisualPalette(false);
      }
    },
    [hapticsEnabled, showToast]
  );

  const handleClearVisualPalette = useCallback(() => {
    if (hapticsEnabled) triggerHaptic(15);
    setVisualPalette(null);
  }, [hapticsEnabled]);

  const selectedPins = useMemo((): PinItem[] => {
    if (selectedIds.size === 0) return [];
    const seen = new Set<string>();
    const result: PinItem[] = [];
    const pools = [visiblePins, openedPackPins, activeSourcePins, favorites, recentlyViewed];
    for (const pool of pools) {
      for (const pin of pool) {
        if (selectedIds.has(pin.id) && !seen.has(pin.id)) {
          seen.add(pin.id);
          result.push(pin);
        }
      }
    }
    return result;
  }, [visiblePins, openedPackPins, activeSourcePins, favorites, recentlyViewed, selectedIds]);

  const estimatedZipBytes = useMemo(
    () => estimatePinsZipSizeBytes(selectedPins),
    [selectedPins]
  );

  const resolveSelectedPins = useCallback((): PinItem[] => selectedPins, [selectedPins]);

  const handleAddSelectedToCollection = useCallback(
    (collectionId: string) => {
      const targetPins = resolveSelectedPins();
      if (targetPins.length === 0) return;
      if (hapticsEnabled) triggerHaptic(35);
      const updated = addPinsToSmartCollection(collectionId, targetPins);
      const targetCol = updated.find((c) => c.id === collectionId);
      setCollections(updated);
      setFavorites(getFavoritePins());
      setSelectedIds(new Set());
      setIsSelectMode(false);
      showToast(
        `Added ${targetPins.length} wallpaper${targetPins.length === 1 ? '' : 's'} to “${
          targetCol?.name || 'Collection'
        }”.`
      );
    },
    [resolveSelectedPins, hapticsEnabled, showToast]
  );

  const handleCreateCollectionFromSelection = useCallback(
    (name: string) => {
      const targetPins = resolveSelectedPins();
      if (targetPins.length === 0) return;
      if (hapticsEnabled) triggerHaptic(40);
      const updated = createSmartCollection(name, 'Curated wallpaper collection', {
        initialPins: targetPins,
        orientation: 'mobile',
        seedQuery: activeQuery,
      });
      setCollections(updated);
      setFavorites(getFavoritePins());
      setSelectedIds(new Set());
      setIsSelectMode(false);
      showToast(`Collection “${name}” created with ${targetPins.length} wallpapers.`);
    },
    [resolveSelectedPins, hapticsEnabled, activeQuery, showToast]
  );

  const handleCompareSelected = useCallback(() => {
    const targetPins = resolveSelectedPins();
    if (targetPins.length !== 2) return;
    if (hapticsEnabled) triggerHaptic(25);
    setIsCompareModalOpen(true);
  }, [resolveSelectedPins, hapticsEnabled]);

  const handleBatchDownloadZip = useCallback(async () => {
    const fallbackSelected = resolveSelectedPins();

    if (fallbackSelected.length === 0 || isBundling) return;

    if (hapticsEnabled) triggerHaptic(50);
    setIsBundling(true);
    setZipProgress({ completed: 0, total: fallbackSelected.length });
    try {
      const result = await downloadBatchZip(
        fallbackSelected,
        isShowingFavorites ? 'saved-wallpapers' : activeQuery,
        mode,
        (completed, total) => {
          setZipProgress({ completed, total });
        },
        'PinGrab-Pack.zip'
      );
      setDownloadHistory(getDownloadHistory());
      if (result.succeeded > 0) {
        showToast(
          `Downloaded PinGrab-Pack.zip (${result.succeeded} wallpaper${
            result.succeeded === 1 ? '' : 's'
          }).`
        );
      }
    } finally {
      setIsBundling(false);
      setZipProgress(null);
    }
  }, [
    resolveSelectedPins,
    isBundling,
    hapticsEnabled,
    isShowingFavorites,
    activeQuery,
    mode,
    showToast,
  ]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (lightboxPinId) {
          e.preventDefault();
          setLightboxPinId(null);
          setLightboxInitialFullscreen(false);
        } else if (isTyping && target === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (isTyping) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (visiblePins.length === 0) return;

      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setHasKeyboardHighlight(true);
        const nextIdx = (highlightedIndex + 1) % visiblePins.length;
        setHighlightedIndex(nextIdx);
        if (lightboxPinId) {
          setLightboxPinId(visiblePins[nextIdx].id);
        }
        return;
      }

      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setHasKeyboardHighlight(true);
        const prevIdx = (highlightedIndex - 1 + visiblePins.length) % visiblePins.length;
        setHighlightedIndex(prevIdx);
        if (lightboxPinId) {
          setLightboxPinId(visiblePins[prevIdx].id);
        }
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        if (lightboxPinId) {
          setLightboxPinId(null);
          setLightboxInitialFullscreen(false);
        } else {
          const targetPin = visiblePins[highlightedIndex] || visiblePins[0];
          if (targetPin) {
            setLightboxInitialFullscreen(false);
            setLightboxPinId(targetPin.id);
            setRecentlyViewed(recordRecentlyViewedPin(targetPin));
          }
        }
        return;
      }

      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        const targetPin = lightboxPin || visiblePins[highlightedIndex] || visiblePins[0];
        if (targetPin) {
          setLightboxInitialFullscreen(true);
          setLightboxPinId(targetPin.id);
          setRecentlyViewed(recordRecentlyViewedPin(targetPin));
        }
        return;
      }

      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        const targetPin = lightboxPin || visiblePins[highlightedIndex];
        if (targetPin) toggleSelectPin(targetPin.id);
        return;
      }

      if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const idx = lightboxIndex >= 0 ? lightboxIndex : highlightedIndex;
        const targetPin = visiblePins[idx];
        if (targetPin) {
          void handleSingleDownload(targetPin, idx);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    visiblePins,
    highlightedIndex,
    lightboxPinId,
    lightboxPin,
    lightboxIndex,
    toggleSelectPin,
    handleSingleDownload,
  ]);

  // Mobile side-swipe / hardware Back navigation layers (bottom-to-top priority)
  useBackHandler(activeTab !== 'explore', () => handleSelectTab('explore'));
  useBackHandler(
    activeTab === 'categories' && Boolean(openedPack || openedCustomCollectionId),
    () => {
      setOpenedPack(null);
      setOpenedCustomCollectionId(null);
      setOpenedPackPins([]);
    }
  );
  useBackHandler(isSelectMode, handleClearSelection);
  useBackHandler(isFiltersModalOpen, () => setIsFiltersModalOpen(false));
  useBackHandler(isSettingsModalOpen, () => setIsSettingsModalOpen(false));
  useBackHandler(isCompareModalOpen, () => setIsCompareModalOpen(false));
  useBackHandler(Boolean(lightboxPinId), () => {
    setLightboxPinId(null);
    setCustomLightboxPin(null);
    setLightboxInitialFullscreen(false);
  });

  const handleToggleTheme = () => {
    const nextVariant: ThemeVariant =
      resolvedThemeVariant === 'alpine-snow'
        ? 'midnight-ridge'
        : resolvedThemeVariant === 'midnight-ridge'
          ? 'alpine-snow'
          : isDark
            ? 'light'
            : 'amoled';
    handleUpdateSettings({
      themeVariant: nextVariant,
    });
  };

  return (
    <LayoutGroup id="pingrab-shared-lightbox">
      <div
        id="top"
        className="min-h-screen w-full max-w-full overflow-x-clip bg-[var(--pg-canvas)] text-[var(--pg-ink)]"
      >
      {activeTab !== 'studio' && (
        <TopCommandBar
          activeTab={activeTab}
          isShowingFavorites={isShowingFavorites}
          inputValue={inputValue}
          onInputChange={setInputValue}
          onSearchSubmit={(overrideQuery) => void runSearch(overrideQuery ?? inputValue)}
          activeQuery={activeQuery}
          mode={mode}
          isOnline={isOnline}
          isLoading={isLoading}
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
          gridDensity={gridDensity}
          onCycleGridDensity={handleCycleGridDensity}
          searchInputRef={searchInputRef}
          recentSearches={recentSearches}
          onRemoveRecentSearch={(q) => setRecentSearches(removeRecentSearch(q))}
          onClearRecentSearches={() => setRecentSearches(clearRecentSearches())}
          onOpenFiltersModal={() => setIsFiltersModalOpen(true)}
          visualPalette={visualPalette}
          isExtractingVisualPalette={isExtractingVisualPalette}
          onPickVisualPaletteFile={handlePickVisualPaletteFile}
          onClearVisualPalette={handleClearVisualPalette}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          activeFilterCount={activeFilterCount}
          showGridToggle={
            activeTab !== 'categories' ||
            openedPack !== null ||
            openedCustomCollectionId !== null
          }
          lockscreenSim={lockscreenSim}
          onToggleLockscreenSim={() => {
            if (hapticsEnabled) triggerHaptic(25);
            setLockscreenSim((prev) => !prev);
          }}
          colorPaletteFilter={colorPaletteFilter}
          onColorPaletteChange={(paletteId) => {
            if (hapticsEnabled) triggerHaptic(15);
            setColorPaletteFilter(paletteId);
          }}
          isSelectMode={isSelectMode}
          selectedCount={selectedIds.size}
          estimatedZipBytes={estimatedZipBytes}
          onExitSelectMode={handleClearSelection}
        />
      )}

      {/* Filters, Resolution, Grid Density & Sort Modal */}
      <FilterModal
        isOpen={isFiltersModalOpen}
        onClose={() => setIsFiltersModalOpen(false)}
        sortBy={sortBy}
        onSortChange={setSortBy}
        aspectFilter={aspectFilter}
        onAspectChange={setAspectFilter}
        resolutionFilter={resolutionFilter}
        onResolutionFilterChange={setResolutionFilter}
        colorPaletteFilter={colorPaletteFilter}
        onColorPaletteChange={setColorPaletteFilter}
        gridDensity={gridDensity}
        onGridDensityChange={(density) => handleUpdateSettings({ gridDensity: density })}
        hdOnly={hdOnly}
        onToggleHdOnly={() => setHdOnly((prev) => !prev)}
        cleanFeedEnabled={feedFilterConfig.cleanFeedEnabled}
        onToggleCleanFeed={handleToggleCleanFeed}
        blockedDomains={feedFilterConfig.blockedDomains}
        isSelectMode={isSelectMode}
        onToggleSelectMode={() => {
          setIsSelectMode((prev) => {
            if (prev) setSelectedIds(new Set());
            return !prev;
          });
        }}
        hapticsEnabled={hapticsEnabled}
        onToggleHaptics={() => {
          if (!hapticsEnabled) triggerHaptic(40);
          handleUpdateSettings({ hapticsEnabled: !hapticsEnabled });
        }}
        totalCount={visiblePins.length}
        onSelectTop10={handleSelectTop10}
        onSelectAll={handleSelectAll}
        onClearSelection={handleClearSelection}
        selectedCount={selectedIds.size}
      />

      {/* Settings & Personalization Material 3 Control Center */}
      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        settings={userSettings}
        onUpdateSettings={handleUpdateSettings}
        favoritesCount={favorites.length}
        customCollectionsCount={collections.length}
        studioEditsCount={studioLibraryEdits.length}
        activeDynamicAccentHex={resolvedAccentPalette.primary}
        onClearAllCache={handleClearAllCache}
        onClearSearchCache={() => {
          clearSearchCacheOnly();
          showToast('Search cache cleared while keeping your Saved Vault intact.');
        }}
        onClearSearchHistory={() => {
          setRecentSearches(clearRecentSearches());
          showToast('Recent search history cleared.');
        }}
        onClearDownloadHistory={() => {
          setDownloadHistory(clearDownloadHistory());
          showToast('Download log cleared.');
        }}
        onClearRecentlyViewed={() => {
          setRecentlyViewed(clearRecentlyViewedPins());
          showToast('Recently viewed history cleared.');
        }}
        onExportStashJson={handleExportStashJson}
        onImportStashJson={handleImportStashJson}
        onSyncOfflineLibrary={handleSyncOfflineLibrary}
      />

      {/* Toast Notification */}
      <AnimatePresence>
        {appliedToastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.96 }}
            className="fixed top-20 right-4 z-50 flex items-center gap-2.5 rounded-full border-[1.5px] border-[var(--pg-sage)] bg-[var(--pg-sage)] px-4 py-2.5 text-xs font-bold text-[var(--pg-sage-ink)] shadow-pg-lg"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--pg-sage-ink)]" aria-hidden="true" />
            <span>{appliedToastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <main
        onTouchStart={(e) => {
          if (
            activeTab !== 'explore' ||
            lightboxPinId ||
            isFiltersModalOpen ||
            isSettingsModalOpen ||
            isCompareModalOpen ||
            isPtrRefreshing ||
            isRefreshingFeed ||
            e.touches.length !== 1 ||
            window.scrollY > 2
          ) {
            return;
          }
          ptrStartPosRef.current = {
            x: e.touches[0].clientX,
            y: e.touches[0].clientY,
          };
          ptrPullingRef.current = false;
          ptrHorizontalRef.current = false;
          ptrThresholdHapticRef.current = false;
        }}
        onTouchMove={(e) => {
          if (!ptrStartPosRef.current || ptrHorizontalRef.current || e.touches.length !== 1) return;
          const dx = e.touches[0].clientX - ptrStartPosRef.current.x;
          const dy = e.touches[0].clientY - ptrStartPosRef.current.y;

          if (!ptrPullingRef.current) {
            if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
              ptrHorizontalRef.current = true;
              ptrStartPosRef.current = null;
              return;
            }
            if (dy > 10 && window.scrollY <= 2) {
              ptrPullingRef.current = true;
              setIsPtrPulling(true);
            } else if (dy < -4) {
              ptrStartPosRef.current = null;
              return;
            } else {
              return;
            }
          }

          if (dy <= 0) {
            ptrPullDistanceRef.current = 0;
            setPtrPullDistance(0);
            return;
          }

          const damped = Math.round(112 * (1 - Math.exp(-dy / 210)));
          ptrPullDistanceRef.current = damped;
          setPtrPullDistance(damped);

          if (damped >= 64 && !ptrThresholdHapticRef.current) {
            ptrThresholdHapticRef.current = true;
            if (hapticsEnabled) triggerHaptic(14);
          } else if (damped < 64) {
            ptrThresholdHapticRef.current = false;
          }
        }}
        onTouchEnd={() => {
          if (!ptrStartPosRef.current && !ptrPullingRef.current) return;
          const pullAmt = ptrPullDistanceRef.current;
          ptrStartPosRef.current = null;
          ptrPullingRef.current = false;
          ptrHorizontalRef.current = false;
          setIsPtrPulling(false);

          if (pullAmt >= 64 && !isPtrRefreshing && !isRefreshingFeed) {
            setIsPtrRefreshing(true);
            ptrPullDistanceRef.current = 56;
            setPtrPullDistance(56);
            void handleRefreshDiscoverFeed().finally(() => {
              window.setTimeout(() => {
                ptrPullDistanceRef.current = 0;
                setPtrPullDistance(0);
                setIsPtrRefreshing(false);
              }, 260);
            });
          } else {
            ptrPullDistanceRef.current = 0;
            setPtrPullDistance(0);
          }
        }}
        onTouchCancel={() => {
          ptrStartPosRef.current = null;
          ptrPullingRef.current = false;
          ptrHorizontalRef.current = false;
          ptrPullDistanceRef.current = 0;
          setIsPtrPulling(false);
          setPtrPullDistance(0);
        }}
        className={`relative w-full max-w-full ${
          activeTab === 'studio' ? 'pt-0 pb-0' : 'pt-3 sm:pt-4 pb-36'
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
        {activeTab === 'studio' ? (
          /* TAB 3: WALLPAPER STUDIO IMAGE EDITOR */
          <motion.div
            key="tab-studio"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={getM3Transition(prefersReducedMotion)}
            className="w-full"
          >
            <WallpaperStudioEditor
              activePin={
                studioActivePin ||
                dailyRotationConfig.activePinSnapshot ||
                visiblePins[0] ||
                favorites[0] ||
                null
              }
              availablePins={rawPins.length > 0 ? rawPins : visiblePins}
              onSelectPinForStudio={(pin) => {
                setStudioEditOverride(null);
                setStudioActivePin(pin);
                setRecentlyViewed(recordRecentlyViewedPin(pin));
              }}
              onSaveExportToFavorites={handleToggleFavorite}
              onSaveToStudioLibrary={handleSaveToStudioLibrary}
              onReopenStudioEdit={handleReopenStudioEdit}
              initialEditOverride={studioEditOverride}
              favorites={favorites}
              recentlyViewed={recentlyViewed}
              studioEdits={studioLibraryEdits}
              collections={collections}
              hasMoreDiscover={hasMore}
              isLoadingMoreDiscover={isLoadingMore}
              onLoadMoreDiscover={loadMorePins}
              dailyRotationConfig={dailyRotationConfig}
              onUpdateDailyRotation={handleUpdateDailyRotation}
              onRotateDailyNow={handleRotateDailyNow}
              onOpenInLockscreenStudio={handlePreviewPinInStudio}
              onApplyWallpaper={handleApplyWallpaper}
              userSettings={userSettings}
              isDark={isDark}
              onToggleTheme={handleToggleTheme}
            />
          </motion.div>
        ) : activeTab === 'favorites' ? (
          /* TAB 5: SMART LIBRARY & COLLECTIONS */
          <motion.div
            key="tab-favorites"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={getM3Transition(prefersReducedMotion)}
          >
          <SmartLibraryView
            favoritePins={favorites}
            collections={collections}
            studioEdits={studioLibraryEdits}
            recentlyViewed={recentlyViewed}
            downloadHistory={downloadHistory}
            selectedIds={selectedIds}
            favoriteIds={favoriteIds}
            downloadedIds={downloadedIds}
            isSelectMode={isSelectMode}
            activeLightboxPinId={lightboxPinId}
            lockscreenSim={lockscreenSim}
            gridDensity={gridDensity}
            activeTag={activeTag}
            onSelectTag={handleToggleTag}
            onToggleSelect={toggleSelectPin}
            onLongPressSelect={handleLongPressSelect}
            onToggleFavorite={handleToggleFavorite}
            onRemoveDuplicateFavorites={(idsToRemove) => {
              setFavorites(removeFavoritePinIds(idsToRemove));
              showToast(`Removed ${idsToRemove.size} duplicate wallpaper(s).`);
            }}
            onOpenLightbox={(p, openInFullscreen = false) => {
              setLightboxInitialFullscreen(Boolean(openInFullscreen));
              if (p.id.startsWith('studio-edit-')) {
                setCustomLightboxPin(p);
                setCustomLightboxPool([p]);
              } else {
                setCustomLightboxPin(null);
                setCustomLightboxPool(null);
              }
              setLightboxPinId(p.id);
              setRecentlyViewed(recordRecentlyViewedPin(p));
            }}
            onDownloadSingle={handleSingleDownload}
            onOpenInStudio={handleOpenInStudio}
            onReopenStudioEdit={handleReopenStudioEdit}
            onDeleteStudioEdit={handleDeleteStudioLibraryEdit}
            onOpenStudioTab={() => setActiveTab('studio')}
            onCreateCollection={(name, desc) => {
              setCollections(createSmartCollection(name, desc));
              showToast(`Collection "${name}" created.`);
            }}
            onRenameCollection={(id, name) => {
              setCollections(renameSmartCollection(id, name));
            }}
            onDeleteCollection={(id) => {
              setCollections(deleteSmartCollection(id));
            }}
            onTogglePinInCollection={(colId, pin) => {
              setCollections(togglePinInSmartCollection(colId, pin));
              setFavorites(getFavoritePins());
            }}
            onUpdatePinNote={(pinId, note) => {
              setFavorites(updateFavoritePinNote(pinId, note));
              showToast('Wallpaper note saved.');
            }}
            onClearRecentlyViewed={() => setRecentlyViewed(clearRecentlyViewedPins())}
            onClearDownloadHistory={() => setDownloadHistory(clearDownloadHistory())}
            onNavigateExplore={() => handleSelectTab('explore')}
          />
          </motion.div>
        ) : activeTab === 'categories' ? (
          /* TAB 2: WALLPAPERS (24 Curated Collections + User Custom Collections) */
          <motion.div
            key="tab-categories"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={getM3Transition(prefersReducedMotion)}
          >
          <CollectionsView
            openedPack={openedPack}
            onOpenPack={(pack) => {
              setOpenedPack(pack);
              if (!pack && !openedCustomCollectionId) {
                setOpenedPackPins([]);
              }
            }}
            openedCustomCollectionId={openedCustomCollectionId}
            onOpenCustomCollection={(colId) => {
              setOpenedCustomCollectionId(colId);
              if (!colId && !openedPack) {
                setOpenedPackPins([]);
              }
            }}
            collections={collections}
            favoritePins={favorites}
            studioEdits={studioLibraryEdits}
            recentlyViewed={recentlyViewed}
            packPins={openedPackPins}
            onPackPinsLoaded={handlePackPinsLoaded}
            gridDensity={gridDensity}
            onSetGridDensity={(density) => handleUpdateSettings({ gridDensity: density })}
            favoriteIds={favoriteIds}
            downloadedIds={downloadedIds}
            selectedIds={selectedIds}
            isSelectMode={isSelectMode}
            activeLightboxPinId={lightboxPinId}
            lockscreenSim={lockscreenSim}
            hapticsEnabled={hapticsEnabled}
            feedFilterConfig={feedFilterConfig}
            onToggleFavorite={handleToggleFavorite}
            onToggleSelect={toggleSelectPin}
            onLongPressSelect={handleLongPressSelect}
            onOpenLightbox={(p, openInFullscreen = false) => {
              setLightboxInitialFullscreen(Boolean(openInFullscreen));
              setLightboxPinId(p.id);
              setRecentlyViewed(recordRecentlyViewedPin(p));
            }}
            onDownload={async (p, idx) => {
              await handleSingleDownload(p, idx);
            }}
            onDimensionsLoaded={handleDimensionsLoaded}
            onShowToast={(msg) => {
              setDownloadHistory(getDownloadHistory());
              showToast(msg);
            }}
            onCreateCollection={(name, desc, options) => {
              const updated = createSmartCollection(name, desc, options);
              setCollections(updated);
              setFavorites(getFavoritePins());
              return updated;
            }}
            onRenameCollection={(id, name) => {
              setCollections(renameSmartCollection(id, name));
            }}
            onDeleteCollection={(id) => {
              setCollections(deleteSmartCollection(id));
            }}
            onTogglePinInCollection={(colId, pin) => {
              setCollections(togglePinInSmartCollection(colId, pin));
              setFavorites(getFavoritePins());
            }}
            onAddPinsToCollection={(colId, pins) => {
              const updated = addPinsToSmartCollection(colId, pins);
              setCollections(updated);
              setFavorites(getFavoritePins());
              return updated;
            }}
            onReopenStudioEdit={handleReopenStudioEdit}
          />
          </motion.div>
        ) : (
          /* TAB 1: DISCOVER */
          <motion.div
            key="tab-explore"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={getM3Transition(prefersReducedMotion)}
          >
            {/* Material 3 Pull-to-Refresh Progress Indicator */}
            {(ptrPullDistance > 4 || isPtrRefreshing) && (
              <div
                aria-live="polite"
                className="pointer-events-none fixed left-1/2 top-[76px] z-40 flex -translate-x-1/2 items-center gap-2"
                style={{
                  transform: `translate3d(-50%, ${
                    isPtrRefreshing
                      ? 14
                      : Math.min(28, Math.round(ptrPullDistance * 0.42) - 10)
                  }px, 0) scale(${
                    isPtrRefreshing
                      ? 1
                      : Math.min(1, Math.max(0.65, ptrPullDistance / 64))
                  })`,
                  opacity: isPtrRefreshing
                    ? 1
                    : Math.min(1, ptrPullDistance / 42),
                  transition: isPtrPulling
                    ? 'none'
                    : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
                }}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)]/95 text-[var(--pg-primary)] shadow-pg-lg backdrop-blur-md">
                  {isPtrRefreshing ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      style={{
                        transform: `rotate(${Math.round((ptrPullDistance / 64) * 230)}deg)`,
                      }}
                      aria-hidden="true"
                    >
                      <circle
                        cx="12"
                        cy="12"
                        r="8.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeDasharray="53.4"
                        strokeDashoffset={
                          53.4 * (1 - Math.min(0.82, (ptrPullDistance / 64) * 0.82))
                        }
                      />
                    </svg>
                  )}
                </div>
              </div>
            )}

            <div
              style={{
                transform:
                  ptrPullDistance > 0
                    ? `translate3d(0, ${Math.round(ptrPullDistance * 0.38)}px, 0)`
                    : 'none',
                transition: isPtrPulling
                  ? 'none'
                  : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
            {activeTab === 'explore' && (
              <FeaturedTodaySection
                activeQuery={activeQuery}
                sessionSeed={sessionSeed}
                seenPinIds={sessionSeenIds}
                liveFeaturedPins={rawPins
                  .filter((p) => p.id.startsWith('reddit-'))
                  .slice(0, 6)}
                onSelectTrendQuery={(trendQuery) => {
                  setInputValue('');
                  void runSearch(trendQuery);
                }}
                onPreviewFeaturedPin={handlePreviewFeaturedPin}
              />
            )}

            {/* Streamlined Gallery Header: "All Wallpapers" Left | Refresh Feed, "Select", & "Sort: Fresh Mix" Right */}
            <div className="mx-auto w-full max-w-[1440px] px-4 pt-2.5 pb-2.5 sm:px-6 lg:px-8">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--pg-ink)] truncate">
                    All Wallpapers
                  </h2>

                  {!isLoading &&
                    (cacheInfo.liveFetchFailed || !isOnline) &&
                    (isOnline ? (
                      <button
                        type="button"
                        onClick={() => void runSearch(activeQuery, true)}
                        title={
                          cacheInfo.cachedAt
                            ? `Cached ${formatRelativeTime(cacheInfo.cachedAt)} · Retry live fetch`
                            : 'Cached mode · Retry live fetch'
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--pg-amber)]/35 bg-[var(--pg-amber)]/15 px-2.5 py-1 text-xs font-semibold text-[#8A5617] dark:text-[var(--pg-amber)] transition-all duration-200 hover:bg-[var(--pg-amber)]/25 active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Cached mode · Retry</span>
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ) : (
                      <span
                        title={
                          cacheInfo.cachedAt
                            ? `Offline cache saved ${formatRelativeTime(cacheInfo.cachedAt)}`
                            : 'Offline cached wallpapers'
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--pg-amber)]/35 bg-[var(--pg-amber)]/15 px-2.5 py-1 text-xs font-semibold text-[#8A5617] dark:text-[var(--pg-amber)] whitespace-nowrap shrink-0"
                      >
                        Offline mode
                      </span>
                    ))}

                  {activeTag && (
                    <button
                      type="button"
                      onClick={() => handleToggleTag(null)}
                      title="Clear hashtag filter"
                      className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--pg-sage)] bg-[var(--pg-sage)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pg-sage-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.97] shrink-0 cursor-pointer"
                    >
                      <span>#{activeTag}</span>
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleRefreshDiscoverFeed()}
                    disabled={isLoading || isRefreshingFeed}
                    title="Refresh & shuffle Discover feed"
                    aria-label="Refresh Discover feed"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:border-[var(--pg-primary)] hover:bg-[var(--pg-surface-white)] active:scale-[0.97] disabled:opacity-45 shrink-0 cursor-pointer"
                  >
                    <motion.span
                      animate={{
                        rotate: prefersReducedMotion ? 0 : refreshSpinCount * 360,
                      }}
                      transition={{
                        duration: prefersReducedMotion ? 0 : 0.36,
                        ease: M3_EASE,
                      }}
                      className="flex items-center justify-center"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          isRefreshingFeed || isPtrRefreshing
                            ? `text-[var(--pg-primary)] ${prefersReducedMotion ? '' : 'pg-spin-360'}`
                            : ''
                        }`}
                        aria-hidden="true"
                      />
                    </motion.span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={isSelectMode}
                    onClick={() => {
                      if (hapticsEnabled) triggerHaptic(10);
                      setIsSelectMode((prev) => {
                        if (prev) setSelectedIds(new Set());
                        return !prev;
                      });
                    }}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] px-3 text-xs font-bold shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelectMode
                        ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                        : 'border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-white)]'
                    }`}
                  >
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSelectMode ? 'Done' : 'Select'}</span>
                  </button>

                  <div className="relative shrink-0">
                    <ArrowUpDown
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pg-primary)]"
                      aria-hidden="true"
                    />
                    <select
                      aria-label="Sort wallpapers"
                      value={sortBy}
                      onChange={(e) => {
                        if (hapticsEnabled) triggerHaptic(10);
                        const nextSort = e.target.value as SortOption;
                        setSortBy(nextSort);
                        if (nextSort === 'fresh' && !isShowingFavorites) {
                          const freshSeed = createSessionSeed();
                          setSessionSeed(freshSeed);
                          setFeedRefreshKey((k) => k + 1);
                          setRawPins((prev) =>
                            deprioritizeSeenPins(
                              fisherYatesShuffle(prev, freshSeed),
                              sessionSeenIds
                            )
                          );
                        }
                      }}
                      className="h-9 cursor-pointer appearance-none rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] pl-8 pr-7 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-colors hover:bg-[var(--pg-surface-white)] focus:border-[var(--pg-sage)] focus:outline-none"
                    >
                      <option value="fresh">Sort: Fresh Mix</option>
                      <option value="popular">Sort: Popular</option>
                      <option value="newest">Sort: Newest</option>
                      <option value="amoled">Sort: AMOLED %</option>
                      <option value="vertical-first">Sort: 9:16 Vertical</option>
                      <option value="highest-res">Sort: Highest 4K</option>
                      <option value="best-match">Sort: Best Match</option>
                    </select>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[9px] text-[var(--pg-muted)]"
                    >
                      ▼
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mx-auto w-full max-w-[1440px] px-4 pt-1 sm:px-6 lg:px-8">
              {/* Loading Skeletons with Live Auto-Pagination Progress */}
              {isLoading ? (
                <>
                  {searchProgress && (
                    <div className="mb-4 rounded-[20px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] px-4 py-3 shadow-pg-lg">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <div className="flex min-w-0 items-center gap-2 font-bold text-[var(--pg-ink)]">
                          <Loader2
                            className="h-4 w-4 shrink-0 animate-spin text-[var(--pg-primary)]"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            Fetching wallpapers for &ldquo;{activeQuery}&rdquo;
                            {searchProgress.page > 1 ? ` · Page ${searchProgress.page}` : ''}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--pg-muted)] tabular-nums">
                          {searchProgress.loaded} / ~{searchProgress.target}
                        </span>
                      </div>
                      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]">
                        <div
                          className="h-full rounded-full bg-[var(--pg-amber)] transition-all duration-200"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(
                                12,
                                Math.round((searchProgress.loaded / searchProgress.target) * 100)
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className={galleryGridClasses}>
                    {Array.from({ length: 12 }).map((_, i) => (
                      <div
                        key={i}
                        className="pg-skeleton-shimmer aspect-[9/19.5] w-full rounded-2xl shadow-sm"
                      />
                    ))}
                  </div>
                </>
              ) : visiblePins.length === 0 ? (
                /* Empty Search or Filter State */
                <div className="flex flex-col items-center justify-center rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] px-6 py-16 text-center shadow-pg-lg">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)] text-[var(--pg-ink)] shadow-pg-sm">
                    <ImageIcon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h2 className="mt-4 font-display text-lg font-bold text-[var(--pg-ink)]">
                    {activeSourcePins.length === 0
                      ? `No wallpapers found for “${activeQuery}”`
                      : 'No wallpapers match the current filters'}
                  </h2>
                  <p className="mt-1.5 max-w-md text-xs sm:text-sm font-medium text-[var(--pg-muted)]">
                    {activeSourcePins.length === 0
                      ? 'Try another keyword in English or any local language, or browse the Collections tab below.'
                      : `Try resetting your resolution or aspect ratio filter to see all ${activeSourcePins.length} wallpapers.`}
                  </p>
                  {activeSourcePins.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAspectFilter('all');
                        setResolutionFilter('all');
                        setColorPaletteFilter(null);
                        setVisualPalette(null);
                        setHdOnly(false);
                        setActiveTag(null);
                      }}
                      className="mt-5 inline-flex items-center gap-2 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-5 py-2.5 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset Filters</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Uniform Aspect Grid (2x Standard / 3x Compact / 4x Ultra) with Crisp M3 Shuffle/Filter Stagger */}
                  <motion.div
                    key={`${feedRefreshKey}-${activeQuery}-${activeTag || ''}-${colorPaletteFilter || ''}-${aspectFilter}-${resolutionFilter}-${sortBy}`}
                    initial={prefersReducedMotion ? false : { opacity: 0.72, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={getM3Transition(prefersReducedMotion)}
                    className={`${galleryGridClasses} ${hasMore ? 'pb-3' : 'pb-20'}`}
                  >
                    <AnimatePresence>
                      {visiblePins.map((pin, index) => {
                        const isSelected = selectedIds.has(pin.id);
                        const isHighlighted = hasKeyboardHighlight && index === highlightedIndex;
                        const isFavorite = favoriteIds.has(pin.id);
                        const isDownloaded = downloadedIds.has(pin.id);
                        const isRecentlyApplied = pin.id === recentlyAppliedPinId;
                        const isActiveLock = activeWallpapers.lockscreen?.pin.id === pin.id;
                        const isActiveHome = activeWallpapers.homescreen?.pin.id === pin.id;
                        const activeWallpaperLabel: 'Lock' | 'Home' | 'Active' | null =
                          isActiveLock && isActiveHome
                            ? 'Active'
                            : isActiveLock
                              ? 'Lock'
                              : isActiveHome
                                ? 'Home'
                                : null;

                        return (
                          <PinCard
                            key={`${isShowingFavorites ? 'fav' : rawPinsVersion}-${pin.id}`}
                            pin={pin}
                            index={index}
                            isSelected={isSelected}
                            isHighlighted={isHighlighted}
                            isFavorite={isFavorite}
                            isDownloaded={isDownloaded}
                            isRecentlyApplied={isRecentlyApplied}
                            isActiveInLightbox={lightboxPinId === pin.id}
                            activeWallpaperLabel={activeWallpaperLabel}
                            lockscreenSim={lockscreenSim}
                            isSelectMode={isSelectMode}
                            gridDensity={gridDensity}
                            activeTag={activeTag}
                            onSelectTag={handleToggleTag}
                            onToggleSelect={toggleSelectPin}
                            onLongPressSelect={handleLongPressSelect}
                            onToggleFavorite={handleToggleFavorite}
                            onOpenLightbox={handleOpenPinCardLightbox}
                            onOpenInStudio={handleOpenInStudio}
                            onDownload={handleSingleDownload}
                            onDimensionsLoaded={handleDimensionsLoaded}
                          />
                        );
                      })}
                    </AnimatePresence>
                  </motion.div>

                  {/* Infinite Scroll Pagination Sentinel & Material 3 Shimmer Skeleton Batch */}
                  {hasMore && (
                    <div ref={loadMoreSentinelRef} className="pt-1 pb-24">
                      {isLoadingMore ? (
                        <div className="space-y-4">
                          <div className={galleryGridClasses} aria-hidden="true">
                            {Array.from({ length: skeletonBatchCount }).map((_, idx) => (
                              <div
                                key={idx}
                                className="pg-skeleton-shimmer aspect-[9/19.5] w-full rounded-2xl shadow-sm"
                              />
                            ))}
                          </div>
                          <div className="flex justify-center">
                            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)]/95 px-4 py-1.5 text-xs font-semibold text-[var(--pg-muted)] shadow-pg-sm backdrop-blur-md">
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin text-[var(--pg-primary)]"
                                aria-hidden="true"
                              />
                              <span>Loading next batch…</span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-3 text-center">
                          <button
                            type="button"
                            onClick={() => void loadMorePins()}
                            className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] px-5 py-2.5 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] hover:border-transparent active:scale-[0.97] cursor-pointer"
                          >
                            <span>Load More Wallpapers</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </main>

      {/* Floating Material 3 Batch Action Bar: Download ZIP, Add to Collection, Compare (2) */}
      <BatchDownloadBar
        isSelectMode={isSelectMode}
        selectedCount={selectedIds.size}
        estimatedZipBytes={estimatedZipBytes}
        isBundling={isBundling}
        progress={zipProgress}
        collections={collections}
        onClear={handleClearSelection}
        onDownloadZip={handleBatchDownloadZip}
        onAddToCollection={handleAddSelectedToCollection}
        onCreateCollection={handleCreateCollectionFromSelection}
        onCompareSelected={handleCompareSelected}
      />

      {/* Split-Screen Side-by-Side 2-Wallpaper Comparison Modal */}
      <CompareWallpapersModal
        isOpen={isCompareModalOpen}
        pins={selectedPins.slice(0, 2)}
        favoriteIds={favoriteIds}
        onClose={() => setIsCompareModalOpen(false)}
        onToggleFavorite={handleToggleFavorite}
        onDownload={async (p, idx) => {
          await handleSingleDownload(p, idx);
        }}
        onOpenInStudio={handleOpenInStudio}
      />

      {/* Non-intrusive PWA Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Bottom Navigation Bar (5 Tabs: Discover, Search, Wallpapers, Studio, Library) */}
      <BottomNavBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        favoritesCount={favorites.length}
      />

      {/* Lightbox / Phone Lockscreen Studio & Edge-to-Edge Fullscreen Modal */}
      <LightboxModal
        pin={lightboxPin}
        prevPin={prevLightboxPin}
        nextPin={nextLightboxPin}
        pinIndex={lightboxIndex >= 0 ? lightboxIndex : 0}
        totalPins={lightboxPool.length}
        initialFullscreen={lightboxInitialFullscreen}
        defaultPreviewMode={userSettings.defaultPreviewMode}
        isSelected={lightboxPin ? selectedIds.has(lightboxPin.id) : false}
        isFavorite={lightboxPin ? favoriteIds.has(lightboxPin.id) : false}
        activeTag={activeTag}
        onSelectTag={handleToggleTag}
        onClose={() => {
          setLightboxPinId(null);
          setCustomLightboxPin(null);
          setCustomLightboxPool(null);
          setLightboxInitialFullscreen(false);
        }}
        onPrev={
          lightboxIndex > 0
            ? () => {
                const prevPin = lightboxPool[lightboxIndex - 1];
                setCustomLightboxPin(null);
                setLightboxPinId(prevPin.id);
                setRecentlyViewed(recordRecentlyViewedPin(prevPin));
              }
            : () => {}
        }
        onNext={
          lightboxIndex >= 0 && lightboxIndex < lightboxPool.length - 1
            ? () => {
                const nextPin = lightboxPool[lightboxIndex + 1];
                setCustomLightboxPin(null);
                setLightboxPinId(nextPin.id);
                setRecentlyViewed(recordRecentlyViewedPin(nextPin));
              }
            : () => {}
        }
        onToggleSelect={toggleSelectPin}
        onToggleFavorite={handleToggleFavorite}
        onDownload={async (p, idx, dimPercent) => {
          await handleSingleDownload(p, idx, dimPercent);
        }}
        onDownload916Crop={async (p, idx, dimPercent) => {
          await handleDownload916Crop(p, idx, dimPercent);
        }}
        onApplyWallpaper={handleApplyWallpaper}
        onOpenInStudio={handleOpenInStudio}
        onFindSimilar={handleFindSimilar}
        onDimensionsLoaded={handleDimensionsLoaded}
        collections={collections}
        favorites={favorites}
        allKnownPins={allKnownPins}
        dailyRotationConfig={dailyRotationConfig}
        onUpdateDailyRotation={handleUpdateDailyRotation}
        onRotateDailyNow={handleRotateDailyNow}
        onPreviewRotatedPin={handlePreviewPinInStudio}
        onTogglePinInCollection={(colId, p) => {
          setCollections(togglePinInSmartCollection(colId, p));
          setFavorites(getFavoritePins());
        }}
        onCreateCollectionWithPin={(name, p) => {
          const updated = createSmartCollection(name, '', { initialPins: [p] });
          setCollections(updated);
          setFavorites(getFavoritePins());
        }}
      />
      </div>
    </LayoutGroup>
  );
}
