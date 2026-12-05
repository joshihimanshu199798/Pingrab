import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Check,
  CheckCircle2,
  Edit3,
  FolderHeart,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Monitor,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_PACK_FALLBACK_COVER,
  WALLPAPER_CATEGORY_PACKS,
  WallpaperCategoryPack,
} from './BottomNavBarData';
import { PinCard } from './PinCard';
import {
  analyzePinAmoledPixels,
  getCachedAmoledAnalysis,
} from '../services/amoledMeterService';
import { useBackHandler } from '../services/backNavigationService';
import { getFeedFilterConfig } from '../services/cacheService';
import { downloadBatchZip } from '../services/downloadService';
import { triggerHaptic } from '../services/hapticService';
import { getCardStaggerDelay, getM3Transition, M3_DURATION, M3_EASE } from '../services/motionConfig';
import {
  dedupePackPins,
  filterCuratedPackPins,
  getCuratedFallbackPinsForPack,
} from '../services/packFilterService';
import { fetchLiveRedditWallpapers } from '../services/redditFeedService';
import { searchPins } from '../services/searchService';
import {
  AutoSmartCollection,
  buildAutoCuratedSmartCollections,
} from '../services/smartCollectionsService';
import { hydratePinsWithCachedTags } from '../services/tagService';
import {
  buildPinsFromStagedUrls,
  parsePastedImageUrls,
  probeImageUrlClientSide,
  SAMPLE_IMPORT_URLS,
  StagedUrlImportItem,
} from '../services/urlBatchGrabberService';
import {
  AmoledAnalysisResult,
  FeedFilterConfig,
  GridDensity,
  PinItem,
  SearchMode,
  SmartCollection,
  StudioLibraryEdit,
} from '../types/pin';

export type PackDeviceFilter = 'all' | 'mobile' | 'desktop' | 'custom';

interface CollectionsViewProps {
  openedPack: WallpaperCategoryPack | null;
  onOpenPack: (pack: WallpaperCategoryPack | null) => void;
  openedCustomCollectionId: string | null;
  onOpenCustomCollection: (colId: string | null) => void;
  collections: SmartCollection[];
  favoritePins: PinItem[];
  studioEdits?: StudioLibraryEdit[];
  recentlyViewed: PinItem[];
  packPins: PinItem[];
  onPackPinsLoaded: (pins: PinItem[], mode: SearchMode) => void;
  gridDensity: GridDensity;
  onSetGridDensity: (density: GridDensity) => void;
  favoriteIds: Set<string>;
  downloadedIds: Set<string>;
  selectedIds: Set<string>;
  isSelectMode?: boolean;
  activeLightboxPinId?: string | null;
  lockscreenSim: boolean;
  hapticsEnabled: boolean;
  feedFilterConfig?: FeedFilterConfig;
  onToggleFavorite: (pin: PinItem) => void;
  onToggleSelect: (id: string) => void;
  onLongPressSelect?: (id: string) => void;
  onOpenLightbox: (pin: PinItem, openInFullscreen?: boolean) => void;
  onDownload?: (pin: PinItem, index: number) => Promise<void>;
  onDimensionsLoaded: (id: string, width: number, height: number) => void;
  onShowToast: (message: string) => void;
  onCreateCollection: (
    name: string,
    description: string,
    options?: {
      orientation?: 'mobile' | 'desktop' | 'both';
      seedQuery?: string;
      initialPins?: PinItem[];
    }
  ) => SmartCollection[];
  onRenameCollection: (collectionId: string, newName: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onTogglePinInCollection: (collectionId: string, pin: PinItem) => void;
  onAddPinsToCollection: (collectionId: string, pins: PinItem[]) => SmartCollection[];
  onReopenStudioEdit?: (entry: StudioLibraryEdit) => void;
}

const SEED_THEME_PRESETS = [
  'AMOLED Crimson Dark 4K',
  'Minimalist Titanium 4K',
  'Neon Tokyo Rain 4K',
  'Golden Hour Alpine 4K',
];

export function CollectionsView({
  openedPack,
  onOpenPack,
  openedCustomCollectionId,
  onOpenCustomCollection,
  collections,
  favoritePins,
  studioEdits = [],
  recentlyViewed,
  packPins,
  onPackPinsLoaded,
  gridDensity,
  favoriteIds,
  downloadedIds,
  selectedIds,
  isSelectMode = false,
  activeLightboxPinId = null,
  lockscreenSim,
  hapticsEnabled,
  feedFilterConfig,
  onToggleFavorite,
  onToggleSelect,
  onLongPressSelect,
  onOpenLightbox,
  onDownload,
  onDimensionsLoaded,
  onShowToast,
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
  onTogglePinInCollection,
  onAddPinsToCollection,
  onReopenStudioEdit,
}: CollectionsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [openedSmartCollectionId, setOpenedSmartCollectionId] = useState<string | null>(null);
  const [deviceFilter, setDeviceFilter] = useState<PackDeviceFilter>('all');
  const [canScrollFilterRight, setCanScrollFilterRight] = useState(false);
  const filterStripRef = useRef<HTMLDivElement | null>(null);
  const [isLoadingPack, setIsLoadingPack] = useState(false);
  const [packMode, setPackMode] = useState<SearchMode>('live');
  const [isBundlingZip, setIsBundlingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ completed: number; total: number } | null>(
    null
  );
  const [heroCoverFailed, setHeroCoverFailed] = useState(false);
  const [verifiedAmoledById, setVerifiedAmoledById] = useState<
    Record<string, AmoledAnalysisResult>
  >({});

  // Create Collection Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [newColOrientation, setNewColOrientation] = useState<'both' | 'mobile' | 'desktop'>(
    'both'
  );
  const [newColSeedQuery, setNewColSeedQuery] = useState('');
  const [isSeedingCollection, setIsSeedingCollection] = useState(false);

  // Custom Collection Detail Editing & Wallpaper Picker State
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [isAddPickerOpen, setIsAddPickerOpen] = useState(false);
  const [pickerSourceTab, setPickerSourceTab] = useState<'search' | 'favorites' | 'recent'>(
    'search'
  );
  const [pickerSearchQuery, setPickerSearchQuery] = useState('');
  const [pickerSearchResults, setPickerSearchResults] = useState<PinItem[]>([]);
  const [isSearchingPicker, setIsSearchingPicker] = useState(false);

  // Client-Side Batch URL Grabber State
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [bulkUrlsText, setBulkUrlsText] = useState('');
  const [bulkTargetCollectionId, setBulkTargetCollectionId] = useState<string>('__new__');
  const [bulkNewColName, setBulkNewColName] = useState('');
  const [stagedUrlItems, setStagedUrlItems] = useState<StagedUrlImportItem[]>([]);
  const probeCacheRef = useRef<Map<string, StagedUrlImportItem>>(new Map());
  const probeGenRef = useRef(0);

  const parsedBatchUrls = useMemo(() => parsePastedImageUrls(bulkUrlsText), [bulkUrlsText]);
  const validStagedItems = useMemo(
    () => stagedUrlItems.filter((item) => item.status === 'valid'),
    [stagedUrlItems]
  );
  const invalidStagedItems = useMemo(
    () => stagedUrlItems.filter((item) => item.status === 'invalid'),
    [stagedUrlItems]
  );
  const isValidatingStagedUrls = useMemo(
    () => stagedUrlItems.some((item) => item.status === 'validating'),
    [stagedUrlItems]
  );

  // Automatically validate pasted URLs 100% client-side by probing naturalWidth x naturalHeight
  useEffect(() => {
    if (!isBulkImportOpen) return;

    const urls = parsedBatchUrls.urls;
    if (urls.length === 0) {
      probeGenRef.current++;
      setStagedUrlItems([]);
      return;
    }

    const gen = ++probeGenRef.current;
    const debounceTimer = window.setTimeout(() => {
      if (probeGenRef.current !== gen) return;

      // Immediately render cached results or validating placeholders for every detected URL
      const initialList: StagedUrlImportItem[] = urls.map((url, idx) => {
        const cached = probeCacheRef.current.get(url);
        if (cached) return cached;
        return {
          id: `url-probe-${idx}-${url}`,
          url,
          status: 'validating',
          title: 'Checking image…',
          width: 0,
          height: 0,
          orientation: 'mobile',
          orientationLabel: 'Mobile (9:16)',
          resTier: 'SD',
          dominantColor: '#18181B',
        };
      });
      setStagedUrlItems(initialList);

      // Probe any uncached URLs in parallel client-side
      urls.forEach((url, idx) => {
        if (probeCacheRef.current.has(url)) return;
        void probeImageUrlClientSide(url, idx).then((result) => {
          probeCacheRef.current.set(url, result);
          if (probeGenRef.current !== gen) return;
          setStagedUrlItems((prev) =>
            prev.map((entry) => (entry.url === url ? result : entry))
          );
        });
      });
    }, 260);

    return () => window.clearTimeout(debounceTimer);
  }, [isBulkImportOpen, parsedBatchUrls.urls]);

  useEffect(() => {
    const el = filterStripRef.current;
    if (!el) return;
    const updateFade = () => {
      setCanScrollFilterRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    updateFade();
    el.addEventListener('scroll', updateFade, { passive: true });
    window.addEventListener('resize', updateFade, { passive: true });
    return () => {
      el.removeEventListener('scroll', updateFade);
      window.removeEventListener('resize', updateFade);
    };
  }, [collections.length, openedPack, openedCustomCollectionId]);

  useBackHandler(isCreateModalOpen, () => setIsCreateModalOpen(false));
  useBackHandler(isAddPickerOpen, () => setIsAddPickerOpen(false));
  useBackHandler(isBulkImportOpen, () => setIsBulkImportOpen(false));
  useBackHandler(Boolean(openedSmartCollectionId), () => setOpenedSmartCollectionId(null));

  // Auto-Curated Smart Collections dynamically derived from saved Library items
  const autoSmartCollections = useMemo<AutoSmartCollection[]>(
    () => buildAutoCuratedSmartCollections(favoritePins, studioEdits),
    [favoritePins, studioEdits]
  );

  const openedSmartCollection = useMemo(
    () => autoSmartCollections.find((sc) => sc.id === openedSmartCollectionId) || null,
    [autoSmartCollections, openedSmartCollectionId]
  );

  // In-memory cache per curated pack + device filter for instant repeat opens
  const packCacheRef = useRef<Map<string, { pins: PinItem[]; mode: SearchMode }>>(new Map());
  const loadGenRef = useRef(0);
  const lastShuffledIdRef = useRef<string | null>(null);

  const openedCustomCollection = useMemo(
    () => collections.find((c) => c.id === openedCustomCollectionId) || null,
    [collections, openedCustomCollectionId]
  );

  const isInsideAnyPack = Boolean(openedPack || openedCustomCollection || openedSmartCollection);

  // Map favorite & recent pins for fast custom collection resolution
  const knownPinsMap = useMemo(() => {
    const map = new Map<string, PinItem>();
    for (const p of recentlyViewed) map.set(p.id, p);
    for (const p of favoritePins) map.set(p.id, p);
    return map;
  }, [favoritePins, recentlyViewed]);

  const enrichedCustomCollections = useMemo(() => {
    return collections.map((col) => {
      const pins = col.pinIds
        .map((id) => knownPinsMap.get(id))
        .filter((p): p is PinItem => Boolean(p));
      return {
        col,
        pins,
        coverUrl:
          col.coverImageUrl ||
          pins[0]?.imageUrl ||
          DEFAULT_PACK_FALLBACK_COVER,
      };
    });
  }, [collections, knownPinsMap]);

  const filteredCustomCollections = useMemo(() => {
    if (deviceFilter === 'all' || deviceFilter === 'custom') {
      return enrichedCustomCollections;
    }
    return enrichedCustomCollections.filter(
      ({ col }) => !col.orientation || col.orientation === 'both' || col.orientation === deviceFilter
    );
  }, [enrichedCustomCollections, deviceFilter]);

  const filteredCuratedPacks = useMemo(() => {
    if (deviceFilter === 'custom') return [];
    if (deviceFilter === 'all') return WALLPAPER_CATEGORY_PACKS;
    return WALLPAPER_CATEGORY_PACKS.filter((p) => p.orientations.includes(deviceFilter));
  }, [deviceFilter]);

  const activePackQuery = useMemo(() => {
    if (!openedPack) return '';
    if (deviceFilter === 'desktop') return openedPack.desktopQuery;
    if (deviceFilter === 'all' && !openedPack.orientations.includes('mobile')) {
      return openedPack.desktopQuery;
    }
    return openedPack.query;
  }, [openedPack, deviceFilter]);

  // Sync packPins when a Custom Collection is opened
  useEffect(() => {
    if (!openedCustomCollection) return;
    const resolvedPins = openedCustomCollection.pinIds
      .map((id) => knownPinsMap.get(id))
      .filter((p): p is PinItem => Boolean(p));
    onPackPinsLoaded(resolvedPins, 'live');
    setPackMode('live');
    setIsLoadingPack(false);
  }, [openedCustomCollection, knownPinsMap, onPackPinsLoaded]);

  // Sync packPins when an Auto-Curated Smart Collection is opened
  useEffect(() => {
    if (!openedSmartCollection) return;
    onPackPinsLoaded(openedSmartCollection.pins, 'live');
    setPackMode('live');
    setIsLoadingPack(false);
  }, [openedSmartCollection, onPackPinsLoaded]);

  const activeFeedConfig = useMemo(
    () => feedFilterConfig || getFeedFilterConfig(),
    [feedFilterConfig]
  );

  const loadCuratedPackFeed = React.useCallback(
    async (
      pack: WallpaperCategoryPack,
      query: string,
      gen: number,
      forceRefresh = false
    ) => {
      const cacheKey = `${pack.id}::${query}`;
      const filterOpts = {
        query,
        isMobileCategory: deviceFilter !== 'desktop',
        allowLandscape: deviceFilter === 'desktop',
      };
      const isAmoledPack = pack.id === 'amoled-wallpapers';
      const curatedPackFallbacks = getCuratedFallbackPinsForPack(pack);

      const applyStrictPackCuration = (rawPins: PinItem[], topUpWithCurated: boolean): PinItem[] => {
        const hydrated = hydratePinsWithCachedTags(rawPins);
        let strict = filterCuratedPackPins(hydrated, pack, activeFeedConfig, filterOpts);
        if (topUpWithCurated && strict.length < 16 && curatedPackFallbacks.length > 0) {
          strict = filterCuratedPackPins(
            dedupePackPins([...strict, ...curatedPackFallbacks]),
            pack,
            activeFeedConfig,
            filterOpts
          );
        }
        return strict;
      };

      if (isAmoledPack) {
        // Immediately seed verified true-black curated OLED wallpapers while live r/Amoledbackgrounds + search stream in
        const seedAmoled = applyStrictPackCuration(curatedPackFallbacks, false);
        if (loadGenRef.current === gen && seedAmoled.length > 0) {
          onPackPinsLoaded(seedAmoled, 'live');
          setIsLoadingPack(false);
        }

        const [redditOutcome, searchOutcome] = await Promise.allSettled([
          fetchLiveRedditWallpapers({
            subs: ['Amoledbackgrounds'],
            listing: forceRefresh ? 'top' : 'hot',
            limit: 50,
            timeoutMs: 4200,
          }),
          searchPins(query, {
            targetLimit: Math.max(36, pack.wallCount + 12),
            forceRefresh,
          }),
        ]);

        if (loadGenRef.current !== gen) return;

        const redditPins =
          redditOutcome.status === 'fulfilled' ? redditOutcome.value.pins : [];
        const searchResultPins =
          searchOutcome.status === 'fulfilled' ? searchOutcome.value.pins : [];
        const resolvedMode: SearchMode =
          redditPins.length > 0 ||
          (searchOutcome.status === 'fulfilled' && searchOutcome.value.mode === 'live')
            ? 'live'
            : 'cached';

        const curatedFinal = applyStrictPackCuration(
          dedupePackPins([...redditPins, ...curatedPackFallbacks, ...searchResultPins]),
          true
        );

        packCacheRef.current.set(cacheKey, { pins: curatedFinal, mode: resolvedMode });
        setPackMode(resolvedMode);
        onPackPinsLoaded(curatedFinal, resolvedMode);
        setIsLoadingPack(false);
        return;
      }

      try {
        const res = await searchPins(query, {
          targetLimit: Math.max(32, pack.wallCount + 10),
          forceRefresh,
          onBatch: (batchPins) => {
            if (loadGenRef.current !== gen || batchPins.length === 0) return;
            const strictBatch = applyStrictPackCuration(batchPins, false);
            if (strictBatch.length > 0) {
              onPackPinsLoaded(strictBatch, 'live');
              setIsLoadingPack(false);
            }
          },
        });
        if (loadGenRef.current !== gen) return;
        const strictFinal = applyStrictPackCuration(res.pins, true);
        packCacheRef.current.set(cacheKey, { pins: strictFinal, mode: res.mode });
        setPackMode(res.mode);
        onPackPinsLoaded(strictFinal, res.mode);
      } finally {
        if (loadGenRef.current === gen) {
          setIsLoadingPack(false);
        }
      }
    },
    [activeFeedConfig, deviceFilter, onPackPinsLoaded]
  );

  // Fetch pins when a Curated Pack is opened
  useEffect(() => {
    if (!openedPack || !activePackQuery) return;

    const cacheKey = `${openedPack.id}::${activePackQuery}`;
    const cached = packCacheRef.current.get(cacheKey);
    if (cached && cached.pins.length > 0) {
      onPackPinsLoaded(cached.pins, cached.mode);
      setPackMode(cached.mode);
      setIsLoadingPack(false);
      return;
    }

    const gen = ++loadGenRef.current;
    setIsLoadingPack(true);
    void loadCuratedPackFeed(openedPack, activePackQuery, gen, false);
  }, [openedPack, activePackQuery, onPackPinsLoaded, loadCuratedPackFeed]);

  // Real-time client-side HTML5 Canvas pixel verification for the AMOLED Wallpapers pack:
  // measures true-black pixel ratio on remote candidates and automatically evicts any image < 50% true-black.
  useEffect(() => {
    if (!openedPack || openedPack.id !== 'amoled-wallpapers' || packPins.length === 0) return;

    let cancelled = false;
    const cachedUpdates: Record<string, AmoledAnalysisResult> = {};
    const toScan: PinItem[] = [];

    for (const pin of packPins) {
      if (verifiedAmoledById[pin.id]) continue;
      const targetUrl = pin.fallbackUrl || pin.imageUrl;
      const cached = getCachedAmoledAnalysis(targetUrl);
      if (cached) {
        cachedUpdates[pin.id] = cached;
      } else if (!pin.id.startsWith('curated-') && !pin.id.startsWith('studio-')) {
        toScan.push(pin);
      }
    }

    if (Object.keys(cachedUpdates).length > 0) {
      setVerifiedAmoledById((prev) => ({ ...prev, ...cachedUpdates }));
    }

    if (toScan.length === 0) return;

    void (async () => {
      const BATCH_SIZE = 4;
      for (let i = 0; i < toScan.length; i += BATCH_SIZE) {
        if (cancelled) return;
        const slice = toScan.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          slice.map(async (pin) => {
            const analysis = await analyzePinAmoledPixels(pin, { priority: 'idle' });
            return { id: pin.id, analysis };
          })
        );
        if (cancelled) return;
        const nextEntries: Record<string, AmoledAnalysisResult> = {};
        for (const item of results) {
          if (item.analysis) {
            nextEntries[item.id] = item.analysis;
          }
        }
        if (Object.keys(nextEntries).length > 0) {
          setVerifiedAmoledById((prev) => ({ ...prev, ...nextEntries }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [openedPack, packPins, verifiedAmoledById]);

  const handleSelectCuratedPack = (pack: WallpaperCategoryPack) => {
    if (hapticsEnabled) triggerHaptic(10);
    setOpenedSmartCollectionId(null);
    onOpenCustomCollection(null);
    onOpenPack(pack);
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  };

  const handleSelectCustomCollection = (col: SmartCollection) => {
    if (hapticsEnabled) triggerHaptic(10);
    setOpenedSmartCollectionId(null);
    onOpenPack(null);
    onOpenCustomCollection(col.id);
    setIsRenaming(false);
    setIsAddPickerOpen(false);
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  };

  const handleSelectSmartCollection = (smartCol: AutoSmartCollection) => {
    if (hapticsEnabled) triggerHaptic(10);
    onOpenPack(null);
    onOpenCustomCollection(null);
    setOpenedSmartCollectionId(smartCol.id);
    setIsRenaming(false);
    setIsAddPickerOpen(false);
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  };

  const handleBackToOverview = () => {
    if (hapticsEnabled) triggerHaptic(10);
    setOpenedSmartCollectionId(null);
    onOpenPack(null);
    onOpenCustomCollection(null);
    setIsRenaming(false);
    setIsAddPickerOpen(false);
  };

  const handleCreateCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newColName.trim();
    if (!cleanName || isSeedingCollection) return;

    if (hapticsEnabled) triggerHaptic(30);
    const seed = newColSeedQuery.trim();
    let initialPins: PinItem[] = [];

    if (seed) {
      setIsSeedingCollection(true);
      try {
        const res = await searchPins(seed, { targetLimit: 12 });
        initialPins = hydratePinsWithCachedTags(res.pins).slice(0, 12);
      } catch {
        initialPins = [];
      } finally {
        setIsSeedingCollection(false);
      }
    }

    const updated = onCreateCollection(cleanName, newColDesc.trim(), {
      orientation: newColOrientation,
      seedQuery: seed || undefined,
      initialPins,
    });

    const createdCol = updated[0];
    setNewColName('');
    setNewColDesc('');
    setNewColSeedQuery('');
    setNewColOrientation('both');
    setIsCreateModalOpen(false);

    if (createdCol) {
      onOpenPack(null);
      onOpenCustomCollection(createdCol.id);
      if (initialPins.length === 0) {
        setIsAddPickerOpen(true);
      }
      onShowToast(
        initialPins.length > 0
          ? `Created "${createdCol.name}" with ${initialPins.length} wallpapers`
          : `Created "${createdCol.name}" — add wallpapers anytime`
      );
    }
  };

  const handlePickerSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = pickerSearchQuery.trim();
    if (!q || isSearchingPicker) return;
    setIsSearchingPicker(true);
    try {
      const res = await searchPins(q, { targetLimit: 24 });
      setPickerSearchResults(hydratePinsWithCachedTags(res.pins));
    } finally {
      setIsSearchingPicker(false);
    }
  };

  const openBulkImportModal = (preferredCollectionId?: string) => {
    if (hapticsEnabled) triggerHaptic(20);
    const defaultTarget =
      preferredCollectionId || openedCustomCollection?.id || '__new__';
    setBulkTargetCollectionId(defaultTarget);
    setBulkNewColName('');
    setIsBulkImportOpen(true);
  };

  const handleRemoveStagedUrl = (urlToRemove: string) => {
    if (hapticsEnabled) triggerHaptic(15);
    const remainingUrls = parsedBatchUrls.urls.filter((u) => u !== urlToRemove);
    setBulkUrlsText(remainingUrls.join('\n'));
    setStagedUrlItems((prev) => prev.filter((item) => item.url !== urlToRemove));
  };

  const handleRemoveFailedStagedUrls = () => {
    if (hapticsEnabled) triggerHaptic(15);
    const failedSet = new Set(invalidStagedItems.map((i) => i.url));
    const keptUrls = parsedBatchUrls.urls.filter((u) => !failedSet.has(u));
    setBulkUrlsText(keptUrls.join('\n'));
    setStagedUrlItems((prev) => prev.filter((item) => item.status !== 'invalid'));
  };

  const handleSaveBatchImportedUrls = (e: React.FormEvent) => {
    e.preventDefault();
    if (validStagedItems.length === 0 || isValidatingStagedUrls) return;
    if (hapticsEnabled) triggerHaptic(30);

    const { pins, collectionOrientation } = buildPinsFromStagedUrls(validStagedItems);
    if (pins.length === 0) return;

    const isCreatingNew = bulkTargetCollectionId === '__new__' || collections.length === 0;
    const targetName = isCreatingNew
      ? bulkNewColName.trim() || 'My Imported Picks'
      : collections.find((c) => c.id === bulkTargetCollectionId)?.name || 'Custom Collection';

    if (isCreatingNew) {
      const mobileCount = validStagedItems.filter((i) => i.orientation === 'mobile').length;
      const desktopCount = validStagedItems.filter((i) => i.orientation === 'desktop').length;
      const summaryParts: string[] = [];
      if (mobileCount > 0) summaryParts.push(`${mobileCount} Mobile (9:16)`);
      if (desktopCount > 0) summaryParts.push(`${desktopCount} Desktop (16:9)`);

      onCreateCollection(
        targetName,
        `Imported ${pins.length} wallpaper${pins.length === 1 ? '' : 's'}${
          summaryParts.length > 0 ? ` · ${summaryParts.join(' & ')}` : ''
        }`,
        {
          orientation: collectionOrientation,
          initialPins: pins,
        }
      );
    } else {
      onAddPinsToCollection(bulkTargetCollectionId, pins);
    }

    onShowToast(
      `Saved ${pins.length} wallpaper${pins.length === 1 ? '' : 's'} to "${targetName}"`
    );
    setBulkUrlsText('');
    setBulkNewColName('');
    setStagedUrlItems([]);
    setIsBulkImportOpen(false);
  };

  // Strictly filtered & pixel-verified wallpapers currently visible in the opened pack
  const displayedPackPins = useMemo(() => {
    if (openedCustomCollection || openedSmartCollection) {
      return packPins;
    }
    if (!openedPack) return packPins;
    return filterCuratedPackPins(packPins, openedPack, activeFeedConfig, {
      query: activePackQuery,
      isMobileCategory: deviceFilter !== 'desktop',
      allowLandscape: deviceFilter === 'desktop',
      verifiedAmoledMap:
        openedPack.id === 'amoled-wallpapers' ? verifiedAmoledById : undefined,
    });
  }, [
    openedCustomCollection,
    openedSmartCollection,
    openedPack,
    packPins,
    activeFeedConfig,
    activePackQuery,
    deviceFilter,
    verifiedAmoledById,
  ]);

  const handleRetryPack = () => {
    if (!openedPack || !activePackQuery) return;
    const cacheKey = `${openedPack.id}::${activePackQuery}`;
    packCacheRef.current.delete(cacheKey);
    const gen = ++loadGenRef.current;
    setIsLoadingPack(true);
    void loadCuratedPackFeed(openedPack, activePackQuery, gen, true);
  };

  const handleShuffleRandom = () => {
    if (displayedPackPins.length === 0) return;
    if (hapticsEnabled) triggerHaptic(10);
    const candidates =
      displayedPackPins.length > 1
        ? displayedPackPins.filter((p) => p.id !== lastShuffledIdRef.current)
        : displayedPackPins;
    const chosen =
      candidates[Math.floor(Math.random() * candidates.length)] || displayedPackPins[0];
    lastShuffledIdRef.current = chosen.id;
    onOpenLightbox(chosen, true);
  };

  const handleDownloadPackZip = async () => {
    const title =
      openedPack?.title || openedCustomCollection?.name || openedSmartCollection?.title;
    const slug =
      openedPack?.id ||
      openedCustomCollection?.name ||
      openedSmartCollection?.id ||
      'collection';
    if (!title || displayedPackPins.length === 0 || isBundlingZip) return;
    if (hapticsEnabled) triggerHaptic(45);
    setIsBundlingZip(true);
    const bundleList = displayedPackPins.slice(0, Math.min(displayedPackPins.length, 30));
    setZipProgress({ completed: 0, total: bundleList.length });
    try {
      const { succeeded } = await downloadBatchZip(
        bundleList,
        `${slug}-pack`,
        packMode,
        (completed, total) => {
          setZipProgress({ completed, total });
        }
      );
      onShowToast(`Downloaded ${title} (${succeeded} wallpapers) as .ZIP`);
    } finally {
      setIsBundlingZip(false);
      setZipProgress(null);
    }
  };

  const packGridClasses = useMemo(() => {
    if (gridDensity === 'ultra') {
      return 'grid w-full grid-cols-4 gap-2 sm:grid-cols-5 sm:gap-2.5 md:grid-cols-6';
    }
    if (gridDensity === 'compact') {
      return 'grid w-full grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5';
    }
    return 'grid w-full grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4';
  }, [gridDensity]);

  const filterOptions: Array<{ id: PackDeviceFilter; label: string }> = [
    { id: 'all', label: `All (${WALLPAPER_CATEGORY_PACKS.length + collections.length})` },
    { id: 'mobile', label: 'Mobile (9:16)' },
    { id: 'desktop', label: 'Desktop (16:9)' },
    { id: 'custom', label: `My Collections (${collections.length})` },
  ];

  const activeDetailTitle =
    openedPack?.title || openedCustomCollection?.name || openedSmartCollection?.title || '';
  const activeDetailSubtitle =
    openedPack?.subtitle ||
    openedCustomCollection?.description ||
    openedSmartCollection?.subtitle ||
    'Your personal curated wallpaper collection';
  const activeDetailCover =
    openedPack?.imageUrl ||
    openedCustomCollection?.coverImageUrl ||
    openedSmartCollection?.pins[0]?.fallbackUrl ||
    openedSmartCollection?.pins[0]?.imageUrl ||
    displayedPackPins[0]?.fallbackUrl ||
    displayedPackPins[0]?.imageUrl ||
    DEFAULT_PACK_FALLBACK_COVER;
  const activeDetailBadge = openedPack
    ? openedPack.badge
    : openedSmartCollection
      ? openedSmartCollection.badgeLabel
      : 'Custom Pack';

  useEffect(() => {
    setHeroCoverFailed(false);
  }, [activeDetailCover]);

  const activeWallCount =
    isLoadingPack && displayedPackPins.length === 0
      ? openedPack?.wallCount ?? 0
      : displayedPackPins.length;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pb-10 sm:px-6 lg:px-8">
      <AnimatePresence mode="wait">
        {!isInsideAnyPack ? (
          /* COLLECTIONS OVERVIEW GRID (Curated + User Custom Collections) */
          <motion.section
            key="collections-overview"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={getM3Transition(prefersReducedMotion)}
            aria-label="Wallpaper Category Packs"
          >
            <div className="mb-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-amber)] px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pg-amber-ink)] shadow-pg-sm">
                    <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {WALLPAPER_CATEGORY_PACKS.length} Curated Packs · {collections.length} Custom
                    </span>
                  </div>
                  <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-[var(--pg-ink)] sm:text-2xl">
                    4K Mobile &amp; Desktop Wallpaper Packs
                  </h1>
                  <p className="mt-1 text-xs font-medium text-[var(--pg-muted)] sm:text-sm">
                    Explore curated packs, build your own collections, bundle .ZIP archives, or shuffle random picks.
                  </p>
                </div>

                {/* Overview Collection Actions */}
                <div className="flex flex-wrap items-center gap-2.5">
                    <button
                    type="button"
                    onClick={() => openBulkImportModal()}
                    className="inline-flex h-10 items-center gap-2 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-surface-alt)] active:scale-[0.97] cursor-pointer"
                  >
                    <Link2 className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                    <span>Import URLs</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (hapticsEnabled) triggerHaptic(10);
                      setIsCreateModalOpen(true);
                    }}
                    className="inline-flex h-10 items-center gap-2 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-4.5 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-primary-hover)] active:scale-[0.97] cursor-pointer"
                  >
                    <FolderPlus className="h-4 w-4" aria-hidden="true" />
                    <span>Create Collection</span>
                  </button>
                </div>
              </div>

              {/* Device Aspect Ratio & Custom Collections Filter Bar with Smooth Right-Edge Fade Mask */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative max-w-full overflow-hidden rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] shadow-pg-sm">
                  <div
                    ref={filterStripRef}
                    role="tablist"
                    aria-label="Filter collections by device orientation or custom"
                    className={`flex max-w-full items-center gap-1.5 overflow-x-auto p-1.5 no-scrollbar [-webkit-overflow-scrolling:touch] ${
                      canScrollFilterRight
                        ? 'pr-9 [mask-image:linear-gradient(to_right,black_0%,black_84%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,black_0%,black_84%,transparent_100%)]'
                        : ''
                    }`}
                  >
                    {filterOptions.map((opt) => {
                      const isActive = deviceFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => {
                            if (hapticsEnabled) triggerHaptic(10);
                            setDeviceFilter(opt.id);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-1.5 text-xs font-bold transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] active:scale-[0.97] cursor-pointer ${
                            isActive
                              ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-pg-sm'
                              : 'border-transparent text-[var(--pg-muted)] hover:border-[var(--pg-border-subtle)] hover:bg-[var(--pg-surface-white)] hover:text-[var(--pg-ink)]'
                          }`}
                        >
                          {opt.id === 'mobile' && (
                            <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          {opt.id === 'desktop' && (
                            <Monitor className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          {opt.id === 'custom' && (
                            <FolderHeart className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {canScrollFilterRight && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 right-0 w-9 bg-gradient-to-l from-[var(--pg-surface)] via-[var(--pg-surface)]/80 to-transparent"
                    />
                  )}
                </div>

                <span className="font-mono text-[11px] font-bold text-[var(--pg-muted)] tabular-nums">
                  Showing {filteredCustomCollections.length + filteredCuratedPacks.length} collections
                </span>
              </div>
            </div>

            {/* AUTO-CURATED SMART COLLECTIONS SECTION (Generated automatically from saved Library items) */}
            {autoSmartCollections.length > 0 && (
              <div className="mb-7">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-pg-sm">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-display text-sm sm:text-base font-bold text-[var(--pg-ink)]">
                        Auto-Curated Smart Collections
                      </h2>
                    </div>
                    <span className="rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--pg-ink)] tabular-nums shadow-pg-sm">
                      {autoSmartCollections.length}
                    </span>
                  </div>
                  <span className="hidden sm:inline text-[11px] font-medium text-[var(--pg-muted)]">
                    Auto-grouped from your Library · Zero manual tagging
                  </span>
                </div>

                <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4">
                  {autoSmartCollections.map((smartCol, index) => {
                    const coverSrc =
                      smartCol.pins[0]?.fallbackUrl || smartCol.pins[0]?.imageUrl || null;
                    const KindIcon =
                      smartCol.kind === 'pure-amoled'
                        ? Zap
                        : smartCol.kind === 'dual-pairs'
                          ? Layers
                          : smartCol.kind === 'studio-edits'
                            ? Sliders
                            : Palette;
                    return (
                      <motion.button
                        key={smartCol.id}
                        type="button"
                        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{
                          duration: prefersReducedMotion ? 0 : M3_DURATION,
                          delay: getCardStaggerDelay(index, prefersReducedMotion),
                          ease: M3_EASE,
                        }}
                        onClick={() => handleSelectSmartCollection(smartCol)}
                        className="group relative flex h-[154px] sm:h-[172px] w-full min-w-0 flex-col justify-between overflow-hidden rounded-[22px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-3 sm:p-3.5 text-left text-white shadow-pg-md transition-[transform,box-shadow] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none hover:-translate-y-0.5 hover:shadow-pg-lg active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] cursor-pointer"
                        style={
                          coverSrc
                            ? undefined
                            : {
                                background: `linear-gradient(145deg, ${smartCol.accentHex}dd 0%, #14171a 100%)`,
                              }
                        }
                      >
                        {coverSrc && (
                          <img
                            src={coverSrc}
                            alt=""
                            aria-hidden="true"
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        )}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/20"
                        />

                        <div className="relative z-10 flex w-full items-center justify-between gap-1">
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-white/20 bg-black/55 px-2 py-0.5 font-mono text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
                            {smartCol.kind === 'color-group' ? (
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 rounded-full ring-1 ring-white/50"
                                style={{ backgroundColor: smartCol.accentHex }}
                              />
                            ) : (
                              <KindIcon className="h-2.5 w-2.5" aria-hidden="true" />
                            )}
                            <span>{smartCol.badgeLabel}</span>
                          </span>

                          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-white/20 bg-white/15 px-2 py-0.5 font-mono text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-white backdrop-blur-md tabular-nums">
                            {smartCol.pins.length} {smartCol.pins.length === 1 ? 'WALL' : 'WALLS'}
                          </span>
                        </div>

                        <div className="relative z-10 min-w-0">
                          <h3 className="font-display text-sm sm:text-[15px] font-bold tracking-tight text-white line-clamp-1">
                            {smartCol.title}
                          </h3>
                          <p className="mt-0.5 line-clamp-2 text-[10.5px] font-medium leading-snug text-white/80">
                            {smartCol.pins.length > 0
                              ? smartCol.subtitle
                              : smartCol.kind === 'studio-edits'
                                ? 'Save edits from Studio to populate automatically'
                                : 'Save matching wallpapers to Library to auto-fill'}
                          </p>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* USER CUSTOM COLLECTIONS SECTION */}
            {(filteredCustomCollections.length > 0 || deviceFilter === 'custom') && (
              <div className="mb-7">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm">
                      <FolderHeart className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <h2 className="font-display text-sm sm:text-base font-bold text-[var(--pg-ink)]">
                      Your Custom Collections
                    </h2>
                    <span className="rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--pg-ink)] tabular-nums shadow-pg-sm">
                      {filteredCustomCollections.length}
                    </span>
                  </div>
                </div>

                {filteredCustomCollections.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-[24px] border-[1.5px] border-dashed border-[var(--pg-border)] bg-[var(--pg-surface)] px-6 py-12 text-center shadow-pg-md">
                    <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm">
                      <FolderPlus className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <h3 className="font-display text-base font-bold text-[var(--pg-ink)]">
                      Create Your First Custom Collection
                    </h3>
                    <p className="mt-1 max-w-md text-xs font-medium text-[var(--pg-muted)]">
                      Organize your favorite 4K wallpapers into custom packs with .ZIP export and random shuffle.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsCreateModalOpen(true)}
                      className="mt-4 inline-flex items-center gap-2 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-5 py-2 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>New Collection</span>
                    </button>
                  </div>
                ) : (
                  <div
                    key={`custom-grid-${deviceFilter}`}
                    className="grid w-full grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
                  >
                    {filteredCustomCollections.map(({ col, pins, coverUrl }, index) => (
                      <motion.button
                        key={col.id}
                        type="button"
                        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{
                          duration: prefersReducedMotion ? 0 : M3_DURATION,
                          delay: getCardStaggerDelay(index, prefersReducedMotion),
                          ease: M3_EASE,
                        }}
                        onClick={() => handleSelectCustomCollection(col)}
                        className="group relative flex h-[176px] sm:h-[200px] w-full min-w-0 flex-col justify-between overflow-hidden rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[#2C332D] p-3 sm:p-4 text-left text-white shadow-pg-md transition-[transform,box-shadow] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none hover:-translate-y-0.5 hover:shadow-pg-lg active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] cursor-pointer"
                      >
                        <img
                          src={coverUrl}
                          alt=""
                          aria-hidden="true"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2C332D]/95 via-[#2C332D]/50 to-[#2C332D]/25"
                        />

                        <div className="relative z-10 flex w-full items-center justify-between gap-1">
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-white/25 bg-[var(--pg-primary)] px-2 py-0.5 font-mono text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[var(--pg-primary-ink)] shadow-pg-sm">
                            <span>CUSTOM</span>
                          </span>

                          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] px-2 py-0.5 font-mono text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[var(--pg-ink)] shadow-pg-sm tabular-nums">
                            {pins.length} WALLS
                          </span>
                        </div>

                        <div className="relative z-10 min-w-0">
                          <h3 className="font-display text-sm sm:text-base font-bold tracking-tight text-white line-clamp-1">
                            {col.name}
                          </h3>
                          <p className="mt-0.5 line-clamp-2 text-[11px] font-medium leading-snug text-white/85">
                            {col.description || 'Tap to view wallpapers, add picks, or export .ZIP'}
                          </p>
                        </div>
                      </motion.button>
                    ))}

                    {/* Quick "+ Create Collection" Tile */}
                    <button
                      type="button"
                      onClick={() => setIsCreateModalOpen(true)}
                      className="flex h-[176px] sm:h-[200px] w-full min-w-0 flex-col items-center justify-center gap-2 rounded-[24px] border-[1.5px] border-dashed border-[var(--pg-border)] bg-[var(--pg-surface)] p-4 text-center shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-white)] active:scale-[0.98] cursor-pointer"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm">
                        <Plus className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="font-display text-xs sm:text-sm font-bold text-[var(--pg-ink)]">
                        New Collection
                      </span>
                      <span className="text-[11px] font-medium text-[var(--pg-muted)]">
                        Build a custom 4K pack
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* CURATED WALLPAPER PACKS SECTION */}
            {filteredCuratedPacks.length > 0 && (
              <div>
                {filteredCustomCollections.length > 0 && (
                  <div className="mb-3 flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-amber)] text-[var(--pg-amber-ink)] shadow-pg-sm">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <h2 className="font-display text-sm sm:text-base font-bold text-[var(--pg-ink)]">
                      Curated 4K Collections
                    </h2>
                    <span className="rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--pg-ink)] tabular-nums shadow-pg-sm">
                      {filteredCuratedPacks.length}
                    </span>
                  </div>
                )}

                <div
                  key={`curated-grid-${deviceFilter}`}
                  className="grid w-full grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
                >
                  {filteredCuratedPacks.map((pack, index) => (
                    <motion.button
                      key={pack.id}
                      type="button"
                      initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={{
                        duration: prefersReducedMotion ? 0 : M3_DURATION,
                        delay: getCardStaggerDelay(index, prefersReducedMotion),
                        ease: M3_EASE,
                      }}
                      onClick={() => handleSelectCuratedPack(pack)}
                      className="group relative flex h-[176px] sm:h-[200px] w-full min-w-0 flex-col justify-between overflow-hidden rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[#2C332D] p-3 sm:p-4 text-left text-white shadow-pg-md transition-[transform,box-shadow] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none hover:-translate-y-0.5 hover:shadow-pg-lg active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] cursor-pointer"
                    >
                      {pack.isNew && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-5 top-0 z-10 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[var(--pg-primary)] to-transparent opacity-90"
                        />
                      )}
                      <img
                        src={pack.imageUrl}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2C332D]/95 via-[#2C332D]/50 to-[#2C332D]/20 transition-opacity group-hover:via-[#2C332D]/40"
                      />

                      {/* Top Row: Two Crisp Non-Truncating Pills — Concise Category Left · Wall Count Right */}
                      <div className="relative z-10 flex w-full items-center justify-between gap-1">
                        <span
                          title={pack.isNew ? `${pack.badge} — Newly updated pack` : pack.badge}
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)]/95 px-2 py-0.5 font-mono text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[var(--pg-ink)] shadow-pg-sm backdrop-blur-sm"
                        >
                          {pack.isNew && (
                            <span
                              aria-label="New pack"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pg-primary)] shadow-[0_0_6px_var(--pg-primary)]"
                            />
                          )}
                          <span>{pack.badge}</span>
                        </span>

                        <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[var(--pg-border)] bg-[var(--pg-amber)] px-2 py-0.5 font-mono text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[var(--pg-amber-ink)] shadow-pg-sm tabular-nums">
                          {pack.wallCount} WALLS
                        </span>
                      </div>

                      {/* Bottom Title & Description */}
                      <div className="relative z-10 min-w-0">
                        <h2 className="font-display text-sm sm:text-base font-bold tracking-tight text-white line-clamp-1">
                          {pack.title}
                        </h2>
                        <p className="mt-0.5 line-clamp-2 text-[11px] font-medium leading-snug text-white/85">
                          {pack.subtitle}
                        </p>
                      </div>
                    </motion.button>
                  ))}
                </div>
              </div>
            )}
          </motion.section>
        ) : (
          /* INTERACTIVE PACK DETAIL VIEW (Works identically for Smart Collections, Curated Packs & Custom Collections) */
          <motion.section
            key={`pack-detail-${openedPack?.id || openedCustomCollection?.id || openedSmartCollection?.id}`}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={getM3Transition(prefersReducedMotion)}
            aria-label={`${activeDetailTitle} Pack Detail`}
          >
            {/* Top Back Navigation */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleBackToOverview}
                className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 py-1.5 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-surface-alt)] active:scale-[0.97] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                <span>All Packs</span>
              </button>

              <div className="flex items-center gap-2">
                {openedCustomCollection && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(openedCustomCollection.name);
                        setIsRenaming((prev) => !prev);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 py-1.5 text-[11px] font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3 text-[var(--pg-primary)]" aria-hidden="true" />
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const name = openedCustomCollection.name;
                        const id = openedCustomCollection.id;
                        handleBackToOverview();
                        onDeleteCollection(id);
                        onShowToast(`Deleted "${name}" collection`);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-3 py-1.5 text-[11px] font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </>
                )}

                <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--pg-ink)] shadow-pg-sm">
                  {openedSmartCollection ? (
                    <>
                      <Sparkles className="h-3 w-3 text-[var(--pg-sage)]" aria-hidden="true" />
                      <span>Smart Collection</span>
                    </>
                  ) : openedCustomCollection ? (
                    <>
                      <FolderHeart className="h-3 w-3 text-[var(--pg-primary)]" aria-hidden="true" />
                      <span>
                        {openedCustomCollection.orientation === 'desktop'
                          ? '16:9 Custom'
                          : openedCustomCollection.orientation === 'mobile'
                          ? '9:16 Custom'
                          : 'Custom Collection'}
                      </span>
                    </>
                  ) : deviceFilter === 'desktop' ? (
                    <>
                      <Monitor className="h-3 w-3 text-[var(--pg-sage)]" aria-hidden="true" />
                      <span>16:9 Desktop Mode</span>
                    </>
                  ) : (
                    <>
                      <Smartphone className="h-3 w-3 text-[var(--pg-sage)]" aria-hidden="true" />
                      <span>9:16 Mobile Mode</span>
                    </>
                  )}
                </span>
              </div>
            </div>

            {/* Inline Rename Form for Custom Collection */}
            {openedCustomCollection && isRenaming && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (renameDraft.trim()) {
                    onRenameCollection(openedCustomCollection.id, renameDraft.trim());
                    setIsRenaming(false);
                    onShowToast(`Renamed collection to "${renameDraft.trim()}"`);
                  }
                }}
                className="mb-4 flex items-center gap-2 rounded-[20px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-3 shadow-pg-md"
              >
                <input
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  placeholder="Collection name..."
                  autoFocus
                  className="h-9 flex-1 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-semibold text-[var(--pg-ink)] placeholder-[var(--pg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-sage)]"
                />
                <button
                  type="submit"
                  className="h-9 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-4 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                >
                  Save Name
                </button>
                <button
                  type="button"
                  onClick={() => setIsRenaming(false)}
                  className="h-9 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] cursor-pointer"
                >
                  Cancel
                </button>
              </form>
            )}

            {/* Pack Header Banner — Clean Hero with Zero Ghost Alt Text & Balanced Side-by-Side Actions */}
            <div className="relative mb-5 overflow-hidden rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[#1F2621] p-4 sm:p-6 text-white shadow-pg-lg">
              {!heroCoverFailed && activeDetailCover && (
                <img
                  src={activeDetailCover}
                  alt=""
                  aria-hidden="true"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroCoverFailed(true)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
                />
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1D241F]/96 via-[#1F2621]/82 to-[#1D241F]/52"
              />

              <div className="relative z-10 flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between">
                <div className="min-w-0 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--pg-ink)] shadow-pg-sm">
                      {openedCustomCollection ? (
                        <FolderHeart className="h-3 w-3 text-[var(--pg-primary)]" aria-hidden="true" />
                      ) : openedPack?.isNew ? (
                        <span
                          aria-label="New pack"
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pg-primary)] shadow-[0_0_6px_var(--pg-primary)]"
                        />
                      ) : null}
                      <span>{activeDetailBadge}</span>
                    </span>
                    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-[var(--pg-border)] bg-[var(--pg-amber)] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--pg-amber-ink)] shadow-pg-sm tabular-nums">
                      {activeWallCount} {activeWallCount === 1 ? 'WALL' : 'WALLS'}
                    </span>
                  </div>

                  <h1 className="mt-2.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    {activeDetailTitle}
                  </h1>
                  <p className="mt-1 text-xs font-medium text-white/85 sm:text-sm">
                    {activeDetailSubtitle}
                  </p>
                </div>

                {/* Pack Detail Actions: Balanced Single-Row Shuffle Random + Download Pack (.ZIP) */}
                <div className="flex w-full flex-col gap-2 lg:w-auto lg:items-end shrink-0">
                  {openedCustomCollection && (
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                      <button
                        type="button"
                        onClick={() => openBulkImportModal(openedCustomCollection.id)}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] whitespace-nowrap cursor-pointer"
                      >
                        <Link2 className="h-4 w-4 shrink-0 text-[var(--pg-primary)]" aria-hidden="true" />
                        <span>Import URLs</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsAddPickerOpen((prev) => !prev)}
                        className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                          isAddPickerOpen
                            ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                            : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                        }`}
                      >
                        <Plus
                          className={`h-4 w-4 shrink-0 ${isAddPickerOpen ? '' : 'text-[var(--pg-primary)]'}`}
                          aria-hidden="true"
                        />
                        <span>{isAddPickerOpen ? 'Done Adding' : 'Add Wallpapers'}</span>
                      </button>
                    </div>
                  )}

                  <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:flex-nowrap sm:items-center">
                    {/* Shuffle Random */}
                    <button
                      type="button"
                      onClick={handleShuffleRandom}
                      disabled={isLoadingPack || displayedPackPins.length === 0}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 sm:px-4 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-surface-alt)] active:scale-[0.97] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <Shuffle className="h-3.5 w-3.5 shrink-0 text-[var(--pg-amber)]" aria-hidden="true" />
                      <span>Shuffle Random</span>
                    </button>

                    {/* Download Pack (.ZIP) */}
                    <button
                      type="button"
                      onClick={() => void handleDownloadPackZip()}
                      disabled={isLoadingPack || displayedPackPins.length === 0 || isBundlingZip}
                      className="inline-flex h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-3.5 sm:px-4.5 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-primary-hover)] active:scale-[0.97] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                    >
                      {isBundlingZip ? (
                        <>
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                          <span>
                            {zipProgress
                              ? `Bundling ${zipProgress.completed}/${zipProgress.total}…`
                              : 'Creating .ZIP…'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Archive className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Download Pack (.ZIP)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Inline Wallpaper Picker Panel for Custom Collections */}
            <AnimatePresence>
              {openedCustomCollection && isAddPickerOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="mb-5 rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-4 shadow-pg-md"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-sm font-bold text-[var(--pg-ink)]">
                        Add Wallpapers to &ldquo;{openedCustomCollection.name}&rdquo;
                      </h2>
                      <p className="text-[11px] font-medium text-[var(--pg-muted)]">
                        Search 4K wallpapers or pick from your Favorites &amp; Recent views.
                      </p>
                    </div>

                    <div className="flex items-center gap-1 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] p-1">
                      {(
                        [
                          { id: 'search', label: 'Search 4K' },
                          { id: 'favorites', label: `Favorites (${favoritePins.length})` },
                          { id: 'recent', label: `Recent (${recentlyViewed.length})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPickerSourceTab(tab.id)}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                            pickerSourceTab === tab.id
                              ? 'bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                              : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {pickerSourceTab === 'search' && (
                    <form onSubmit={handlePickerSearch} className="mb-3 flex gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pg-muted)]" />
                        <input
                          type="text"
                          value={pickerSearchQuery}
                          onChange={(e) => setPickerSearchQuery(e.target.value)}
                          placeholder="Search 4K theme to add (e.g., Red Cyberpunk, AMOLED Car)..."
                          className="h-9 w-full rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] pl-9 pr-4 text-xs font-semibold text-[var(--pg-ink)] placeholder-[var(--pg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-sage)]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isSearchingPicker}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-4.5 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                      >
                        {isSearchingPicker ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span>Search</span>
                        )}
                      </button>
                    </form>
                  )}

                  {(() => {
                    const pickerItems =
                      pickerSourceTab === 'search'
                        ? pickerSearchResults
                        : pickerSourceTab === 'favorites'
                        ? favoritePins
                        : recentlyViewed;

                    if (pickerItems.length === 0) {
                      return (
                        <div className="rounded-2xl border-[1.5px] border-dashed border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)]/70 py-8 text-center text-xs font-medium text-[var(--pg-muted)]">
                          {pickerSourceTab === 'search'
                            ? 'Enter a theme above to discover wallpapers you can tap to add.'
                            : 'No wallpapers here yet.'}
                        </div>
                      );
                    }

                    const colIdSet = new Set(openedCustomCollection.pinIds);

                    return (
                      <div className="grid max-h-[320px] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-5 md:grid-cols-6">
                        {pickerItems.slice(0, 30).map((item) => {
                          const isAdded = colIdSet.has(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => onTogglePinInCollection(openedCustomCollection.id, item)}
                              className={`group relative aspect-[9/14] overflow-hidden rounded-2xl border-[1.5px] transition-all duration-200 cursor-pointer ${
                                isAdded
                                  ? 'border-[var(--pg-sage)] ring-2 ring-[var(--pg-sage)]'
                                  : 'border-[var(--pg-border-subtle)] opacity-90 hover:border-[var(--pg-border)] hover:opacity-100'
                              }`}
                            >
                              <img
                                src={item.fallbackUrl || item.imageUrl}
                                alt={item.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                              <span
                                className={`absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--pg-border)] shadow-pg-sm ${
                                  isAdded
                                    ? 'bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                                    : 'bg-[var(--pg-surface-white)] text-[var(--pg-ink)]'
                                }`}
                              >
                                {isAdded ? (
                                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                                ) : (
                                  <Plus className="h-3.5 w-3.5" />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Pack Wallpapers Grid */}
            {isLoadingPack ? (
              <div className={packGridClasses}>
                {Array.from({ length: 12 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[9/15] w-full animate-pulse rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] shadow-pg-sm"
                  />
                ))}
              </div>
            ) : displayedPackPins.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] px-6 py-16 text-center shadow-pg-md">
                <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-amber)] text-[var(--pg-amber-ink)] shadow-pg-sm">
                  <ImageIcon className="h-6 w-6" />
                </span>
                <p className="font-display text-base font-bold text-[var(--pg-ink)]">
                  {openedCustomCollection
                    ? `"${openedCustomCollection.name}" has no wallpapers yet`
                    : openedSmartCollection
                      ? `No saved items in "${openedSmartCollection.title}" yet`
                      : `Unable to load wallpapers for ${activeDetailTitle}`}
                </p>
                <p className="mt-1 text-xs font-medium text-[var(--pg-muted)]">
                  {openedCustomCollection
                    ? 'Use "Add Wallpapers" above to search 4K picks or add from your Favorites.'
                    : openedSmartCollection
                      ? openedSmartCollection.kind === 'studio-edits'
                        ? 'Customize a wallpaper in Studio and tap "Save to Library" — it will appear here automatically.'
                        : 'Heart wallpapers in Discover or Collections and they will auto-curate here with zero tagging.'
                      : 'Check your connection or retry fetching this pack.'}
                </p>
                {openedCustomCollection ? (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIsAddPickerOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-4.5 py-2 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Wallpapers</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openBulkImportModal(openedCustomCollection.id)}
                      className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4.5 py-2 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] cursor-pointer"
                    >
                      <Link2 className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                      <span>Bulk Import URLs</span>
                    </button>
                  </div>
                ) : openedSmartCollection ? (
                  <button
                    type="button"
                    onClick={handleBackToOverview}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-5 py-2 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                    <span>Back to Collections</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRetryPack}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-5 py-2 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry Pack</span>
                  </button>
                )}
              </div>
            ) : (
              <div className={`${packGridClasses} pb-12`}>
                {displayedPackPins.map((pin, index) => {
                  const linkedStudioEdit = openedSmartCollection?.studioEditByPinId?.[pin.id];
                  return (
                    <div key={pin.id} className="relative">
                      <PinCard
                        pin={pin}
                        index={index}
                        isSelected={selectedIds.has(pin.id)}
                        isHighlighted={false}
                        isFavorite={favoriteIds.has(pin.id)}
                        isDownloaded={downloadedIds.has(pin.id)}
                        isActiveInLightbox={activeLightboxPinId === pin.id}
                        lockscreenSim={lockscreenSim}
                        isSelectMode={isSelectMode}
                        gridDensity={gridDensity}
                        onToggleSelect={onToggleSelect}
                        onLongPressSelect={onLongPressSelect}
                        onToggleFavorite={onToggleFavorite}
                        onOpenLightbox={(p, full) => {
                          if (linkedStudioEdit && onReopenStudioEdit && !full) {
                            onReopenStudioEdit(linkedStudioEdit);
                            return;
                          }
                          onOpenLightbox(p, full);
                        }}
                        onDownload={onDownload}
                        onDimensionsLoaded={onDimensionsLoaded}
                      />
                      {linkedStudioEdit && onReopenStudioEdit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onReopenStudioEdit(linkedStudioEdit);
                          }}
                          title="Re-edit recipe in Studio"
                          className="absolute top-2 right-2 z-20 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-md transition-all hover:bg-[var(--pg-primary)] active:scale-95 cursor-pointer"
                        >
                          <Sliders className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      )}
                      {openedCustomCollection && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePinInCollection(openedCustomCollection.id, pin);
                          }}
                          title={`Remove from ${openedCustomCollection.name}`}
                          aria-label={`Remove from ${openedCustomCollection.name}`}
                          className="absolute top-2 right-2 z-20 flex h-6.5 w-6.5 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-all duration-200 hover:bg-[var(--pg-primary)] active:scale-95 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* CREATE CUSTOM COLLECTION MODAL */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => !isSeedingCollection && setIsCreateModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pg-backdrop)] backdrop-blur-sm p-4"
          >
            <motion.form
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onSubmit={handleCreateCustomSubmit}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md overflow-hidden rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-5 text-[var(--pg-ink)] shadow-pg-xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm">
                    <FolderPlus className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-base font-bold text-[var(--pg-ink)]">
                      Create Wallpaper Collection
                    </h2>
                    <p className="text-[11px] font-medium text-[var(--pg-muted)]">
                      Organize 4K wallpapers with Shuffle &amp; .ZIP export
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] active:scale-[0.98] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--pg-ink)]">
                    Collection Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    placeholder="e.g., My OLED Rotation"
                    autoFocus
                    className="mt-1.5 h-10 w-full rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-semibold text-[var(--pg-ink)] placeholder-[var(--pg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-sage)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--pg-ink)]">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={newColDesc}
                    onChange={(e) => setNewColDesc(e.target.value)}
                    placeholder="Deep pitch-black & terracotta lockscreens"
                    className="mt-1.5 h-10 w-full rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-medium text-[var(--pg-ink)] placeholder-[var(--pg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-sage)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--pg-ink)]">
                    Display Orientation
                  </label>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'both', label: 'All Devices' },
                        { id: 'mobile', label: 'Mobile (9:16)' },
                        { id: 'desktop', label: 'Desktop (16:9)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setNewColOrientation(opt.id)}
                        className={`rounded-full border-[1.5px] py-2 text-[11px] font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                          newColOrientation === opt.id
                            ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                            : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--pg-ink)]">
                    Auto-Fill with Theme (Optional)
                  </label>
                  <input
                    type="text"
                    value={newColSeedQuery}
                    onChange={(e) => setNewColSeedQuery(e.target.value)}
                    placeholder="Leave empty to hand-pick, or enter e.g. Red Moon 4K"
                    className="mt-1.5 h-10 w-full rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-medium text-[var(--pg-ink)] placeholder-[var(--pg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-sage)]"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SEED_THEME_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setNewColSeedQuery(preset)}
                        className={`rounded-full border-[1.5px] px-2.5 py-1 text-[10px] font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                          newColSeedQuery === preset
                            ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                            : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSeedingCollection}
                  onClick={() => setIsCreateModalOpen(false)}
                  className="h-10 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newColName.trim() || isSeedingCollection}
                  className="inline-flex h-10 items-center gap-2 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-5 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                >
                  {isSeedingCollection ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Populating…</span>
                    </>
                  ) : (
                    <>
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>Create Collection</span>
                    </>
                  )}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CLIENT-SIDE URL BATCH GRABBER MODAL */}
      <AnimatePresence>
        {isBulkImportOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setIsBulkImportOpen(false)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--pg-backdrop)] backdrop-blur-sm p-0 sm:p-4"
          >
            <motion.form
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onSubmit={handleSaveBatchImportedUrls}
              onClick={(e) => e.stopPropagation()}
              className="relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] sm:rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-5 text-[var(--pg-ink)] shadow-pg-xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm">
                    <Link2 className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-[var(--pg-ink)] truncate">
                      Import Wallpaper URLs
                    </h2>
                    <p className="text-[11px] font-medium text-[var(--pg-muted)] truncate">
                      Paste image URLs to auto-detect resolution, Mobile/Desktop ratio &amp; save locally
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsBulkImportOpen(false)}
                  aria-label="Close import URLs modal"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] active:scale-[0.98] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <div className="mt-4 space-y-4 overflow-y-auto pr-0.5">
                {/* Destination Collection + Optional Custom Name */}
                <div className="space-y-2">
                  <label
                    htmlFor="bulk-target-collection"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[var(--pg-ink)]"
                  >
                    Save To Collection
                  </label>

                  {collections.length > 0 && (
                    <select
                      id="bulk-target-collection"
                      value={bulkTargetCollectionId}
                      onChange={(e) => setBulkTargetCollectionId(e.target.value)}
                      className="h-10 w-full rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-semibold text-[var(--pg-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-sage)]"
                    >
                      <option value="__new__">+ Create New Collection</option>
                      {collections.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.name} ({col.pinIds.length} walls)
                        </option>
                      ))}
                    </select>
                  )}

                  {(bulkTargetCollectionId === '__new__' || collections.length === 0) && (
                    <input
                      id={collections.length === 0 ? 'bulk-target-collection' : 'bulk-new-col-name'}
                      type="text"
                      value={bulkNewColName}
                      onChange={(e) => setBulkNewColName(e.target.value)}
                      placeholder="Collection Name (optional, e.g. My OLED Picks)"
                      className="h-10 w-full rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-semibold text-[var(--pg-ink)] placeholder-[var(--pg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-sage)]"
                    />
                  )}
                </div>

                {/* Multi-line or Comma-Separated Image URLs Input */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="bulk-pin-urls-textarea"
                      className="block text-[11px] font-bold uppercase tracking-wider text-[var(--pg-ink)]"
                    >
                      Image URLs (Line or Comma-Separated)
                    </label>
                    <div className="flex items-center gap-2">
                      {!bulkUrlsText.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            if (hapticsEnabled) triggerHaptic(15);
                            setBulkUrlsText(SAMPLE_IMPORT_URLS.join('\n'));
                            if (!bulkNewColName.trim()) {
                              setBulkNewColName('My OLED Picks');
                            }
                          }}
                          className="rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--pg-primary)] transition-colors hover:bg-[var(--pg-surface-alt)] cursor-pointer"
                        >
                          Try Sample URLs
                        </button>
                      )}
                      {bulkUrlsText.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setBulkUrlsText('');
                            setStagedUrlItems([]);
                          }}
                          className="text-[11px] font-bold text-[var(--pg-primary)] hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    id="bulk-pin-urls-textarea"
                    rows={4}
                    value={bulkUrlsText}
                    onChange={(e) => setBulkUrlsText(e.target.value)}
                    placeholder={`https://example.com/oled-crimson-4k.jpg\nhttps://example.com/cyberpunk-city.png, https://example.com/minimal-desk.webp`}
                    className="mt-1.5 w-full resize-y rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] p-3.5 font-mono text-[11px] leading-relaxed text-[var(--pg-ink)] placeholder-[var(--pg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-sage)]"
                  />
                  {parsedBatchUrls.invalidSyntaxCount > 0 && (
                    <p className="mt-1 text-[10.5px] font-medium text-[var(--pg-muted)]">
                      Ignored {parsedBatchUrls.invalidSyntaxCount} invalid URL{' '}
                      {parsedBatchUrls.invalidSyntaxCount === 1 ? 'entry' : 'entries'}
                      {parsedBatchUrls.duplicateCount > 0
                        ? ` · ${parsedBatchUrls.duplicateCount} duplicate skipped`
                        : ''}
                    </p>
                  )}
                </div>

                {/* Live Thumbnail Preview & Auto-Tagged Validation Grid */}
                {stagedUrlItems.length > 0 && (
                  <div className="rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/65 p-3.5 shadow-pg-sm">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1 text-[var(--pg-ink)]">
                          {isValidatingStagedUrls ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--pg-primary)]" />
                              <span>Validating dimensions…</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--pg-sage)]" />
                              <span className="tabular-nums">
                                {validStagedItems.length} ready to save
                              </span>
                            </>
                          )}
                        </span>
                        {invalidStagedItems.length > 0 && (
                          <span className="font-mono text-[10px] text-[var(--pg-primary)] tabular-nums">
                            · {invalidStagedItems.length} failed
                          </span>
                        )}
                      </div>

                      {invalidStagedItems.length > 0 && (
                        <button
                          type="button"
                          onClick={handleRemoveFailedStagedUrls}
                          className="rounded-full border border-[var(--pg-border)] bg-[var(--pg-amber)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--pg-amber-ink)] transition-all hover:brightness-95 active:scale-95 cursor-pointer"
                        >
                          Remove Failed ({invalidStagedItems.length})
                        </button>
                      )}
                    </div>

                    <div className="grid max-h-60 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
                      {stagedUrlItems.map((item) => (
                        <div
                          key={item.url}
                          className={`group relative overflow-hidden rounded-2xl border-[1.5px] bg-[var(--pg-surface-white)] transition-all ${
                            item.status === 'invalid'
                              ? 'border-[var(--pg-primary)]/50'
                              : item.status === 'valid'
                              ? 'border-[var(--pg-border)]'
                              : 'border-[var(--pg-border-subtle)]'
                          }`}
                        >
                          {/* Remove Thumbnail Button */}
                          <button
                            type="button"
                            onClick={() => handleRemoveStagedUrl(item.url)}
                            aria-label={`Remove ${item.title}`}
                            title="Remove from batch"
                            className="absolute top-1.5 right-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md transition-all hover:bg-[var(--pg-primary)] active:scale-90 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          {/* Thumbnail Preview Area */}
                          <div className="relative h-28 w-full overflow-hidden bg-[#111214]">
                            {item.status === 'valid' ? (
                              <>
                                <img
                                  src={item.url}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover object-center"
                                />
                                <div
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
                                />
                                {/* Auto-Tagged Orientation Pill */}
                                <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 font-mono text-[8.5px] font-bold text-white backdrop-blur-md border border-white/15">
                                  {item.orientation === 'desktop' ? (
                                    <Monitor className="h-2.5 w-2.5 text-sky-300" aria-hidden="true" />
                                  ) : (
                                    <Smartphone className="h-2.5 w-2.5 text-emerald-300" aria-hidden="true" />
                                  )}
                                  <span>{item.orientationLabel}</span>
                                </span>
                              </>
                            ) : item.status === 'validating' ? (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-white/75">
                                <Loader2 className="h-5 w-5 animate-spin text-[var(--pg-amber)]" />
                                <span className="text-[10px] font-semibold">Loading…</span>
                              </div>
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-white/80">
                                <AlertCircle className="h-5 w-5 text-[var(--pg-primary)]" />
                                <span className="text-[10px] font-semibold leading-tight">
                                  {item.errorReason || 'Failed to load'}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Dimensions & Title Metadata */}
                          <div className="px-2.5 py-2">
                            <p className="truncate text-[10.5px] font-bold text-[var(--pg-ink)]">
                              {item.status === 'valid' ? item.title : item.url}
                            </p>
                            <p className="mt-0.5 font-mono text-[9.5px] font-semibold text-[var(--pg-muted)] tabular-nums truncate">
                              {item.status === 'valid'
                                ? `${item.width}×${item.height} · ${item.resTier}`
                                : item.status === 'validating'
                                ? 'Probing size…'
                                : 'Invalid image URL'}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsBulkImportOpen(false)}
                  className="h-10 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4.5 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={validStagedItems.length === 0 || isValidatingStagedUrls}
                  className="inline-flex h-10 items-center gap-2 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-5 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                >
                  {isValidatingStagedUrls ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Validating…</span>
                    </>
                  ) : (
                    <>
                      <FolderHeart className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Save {validStagedItems.length > 0 ? validStagedItems.length : ''} to My Collections
                      </span>
                    </>
                  )}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
