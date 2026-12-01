import {
  CachedSearchEntry,
  DownloadHistoryEntry,
  FeedFilterConfig,
  LocalStashBackup,
  PinItem,
  RecentSearchEntry,
  SearchMeta,
  SmartCollection,
  UserSettings,
} from '../types/pin';
import {
  getDailyWallpaperConfig,
  saveDailyWallpaperConfig,
} from './dailyRotationService';
import {
  getAllSavedStudioEdits,
  getFavoriteDualPairs,
  getOledCrushPreferences,
  getStudioLibraryEdits,
  saveAllStudioEdits,
  saveAllStudioLibraryEdits,
  saveFavoriteDualPairs,
  saveOledCrushPreferences,
} from './localPersistenceService';
import { resolveCategoryForQuery } from './previewPinGenerator';

const RECENT_SEARCHES_KEY = 'pingrab_recent_searches_v2';
const SEARCH_CACHE_KEY = 'pingrab_search_cache_v2';
const FAVORITE_WALLPAPERS_KEY = 'pingrab_favorite_wallpapers_v1';
const SMART_COLLECTIONS_KEY = 'pingrab_collections_v1';
const RECENTLY_VIEWED_KEY = 'pingrab_recently_viewed_v1';
const SEEN_WALLPAPER_IDS_KEY = 'pingrab_seen_wallpaper_ids_v1';
const DOWNLOAD_HISTORY_KEY = 'pingrab_download_history_v1';
const USER_SETTINGS_KEY = 'pingrab_user_settings_v1';
const FEED_FILTER_CONFIG_KEY = 'pingrab_feed_filter_config_v1';

const MAX_RECENT_SEARCHES = 15;
const MAX_CACHED_QUERIES = 18;
const MAX_PINS_PER_CACHE_ENTRY = 100;
const MAX_FAVORITE_WALLPAPERS = 250;
const MAX_RECENTLY_VIEWED = 60;
const MAX_SEEN_WALLPAPER_IDS = 400;
const MAX_DOWNLOAD_HISTORY = 100;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const BOTANICAL_DEFAULT_MIGRATED_KEY = 'pingrab_botanical_default_v1';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  themeVariant: 'light',
  accentColor: '#C86D51',
  dynamicWallpaperAccent: true,
  gridDensity: 'compact',
  deviceProfileId: 'fhd-plus',
  deviceWidth: 1080,
  deviceHeight: 2400,
  defaultPreviewMode: 'clean',
  downloadFormat: 'png-lossless',
  smartFilename: true,
  hapticsEnabled: true,
  preferOriginalQuality: true,
  skipDuplicateDownloads: false,
};

export const DEFAULT_FEED_FILTER_CONFIG: FeedFilterConfig = {
  cleanFeedEnabled: true,
  mobilePortraitRatioMax: 0.74,
  blockedDomains: ['amazon', 'flipkart', 'myntra', 'temu', 'shutterstock'],
  blockedKeywords: [
    'ai generated',
    'ai art',
    'midjourney',
    'stable diffusion',
    'dall-e',
    'dalle',
    'stock photo',
    'watermark',
    'shutterstock',
    'gettyimages',
    'sponsored',
    'shop now',
    'buy now',
    'for sale',
    'discount',
    'promo code',
    'affiliate',
    'product listing',
  ],
};

function normalizeKey(query: string): string {
  return query.trim().toLowerCase();
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Honest resolution tier classification based on actual pixel dimensions.
 * Never claims an image is 4K unless its real dimensions support 4K UHD.
 */
export function getTrueResolutionTier(
  w: number,
  h: number
): '4K' | '2K' | 'FHD' | 'HD' | 'SD' {
  const maxDim = Math.max(w || 0, h || 0);
  const minDim = Math.min(w || 0, h || 0);
  if (maxDim >= 3840 || (minDim >= 2160 && maxDim >= 3000)) return '4K';
  if (maxDim >= 2560 || minDim >= 1440) return '2K';
  if (maxDim >= 1920 || minDim >= 1080) return 'FHD';
  if (maxDim >= 1280 || minDim >= 720) return 'HD';
  return 'SD';
}

/**
 * Detects whether a wallpaper qualifies for an AMOLED badge based on explicit metadata,
 * pitch-black dominant color luminance, or AMOLED/OLED tags.
 */
export function isAmoledWallpaper(pin: PinItem): boolean {
  if (pin.isAmoled) return true;
  const text = `${pin.title || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();
  if (/\b(amoled|oled|true black|pitch black)\b/.test(text)) return true;

  const hex = (pin.dominantColor || '').replace('#', '').trim();
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance <= 20;
  }
  return false;
}

/**
 * Estimates AMOLED black percentage (0-100) for fast client-side sorting when pixel sampling
 * hasn't run yet on offscreen images.
 */
export function estimatePinAmoledPercent(pin: PinItem): number {
  if (typeof pin.amoledBlackPercent === 'number' && Number.isFinite(pin.amoledBlackPercent)) {
    return Math.max(0, Math.min(100, Math.round(pin.amoledBlackPercent)));
  }

  const hex = (pin.dominantColor || '').replace('#', '').trim();
  let lumScore = 0;
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum <= 3) lumScore = 76;
    else if (lum <= 10) lumScore = 62;
    else if (lum <= 20) lumScore = 44;
    else if (lum <= 38) lumScore = 24;
    else lumScore = 8;
  }

  const text = `${pin.title || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();
  const keywordBoost = /\b(amoled|oled|pitch[- ]?black|true black)\b/.test(text)
    ? 14
    : /\b(obsidian|noir|dark|midnight|void|eclipse)\b/.test(text)
      ? 6
      : 0;
  const flagBoost = pin.isAmoled ? 8 : 0;

  return Math.max(0, Math.min(98, lumScore + keywordBoost + flagBoost));
}

/**
 * Cleanup routine that removes cached search results and recent searches older than 7 days
 * to keep the app storage footprint minimal on mobile devices.
 */
export function cleanupOldCache(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const now = Date.now();

    const cacheMap = safeReadJson<Record<string, CachedSearchEntry>>(SEARCH_CACHE_KEY, {});
    let modifiedCache = false;
    for (const [k, entry] of Object.entries(cacheMap)) {
      if (now - (entry.cachedAt || 0) > SEVEN_DAYS_MS) {
        delete cacheMap[k];
        modifiedCache = true;
      }
    }
    if (modifiedCache) {
      safeWriteJson(SEARCH_CACHE_KEY, cacheMap);
    }

    const recentList = safeReadJson<RecentSearchEntry[]>(RECENT_SEARCHES_KEY, []);
    const filteredRecent = recentList.filter(
      (item) => now - (item.timestamp || 0) <= SEVEN_DAYS_MS
    );
    if (filteredRecent.length !== recentList.length) {
      safeWriteJson(RECENT_SEARCHES_KEY, filteredRecent);
    }
  } catch {
    // ignore storage errors
  }
}

export function getSearchCacheMap(): Record<string, CachedSearchEntry> {
  cleanupOldCache();
  return safeReadJson<Record<string, CachedSearchEntry>>(SEARCH_CACHE_KEY, {});
}

export function clearSearchCacheOnly(): void {
  safeWriteJson(SEARCH_CACHE_KEY, {});
}

export function getCachedSearch(query: string): CachedSearchEntry | null {
  const key = normalizeKey(query);
  if (!key) return null;
  const map = getSearchCacheMap();
  return map[key] || null;
}

export function saveCachedSearch(
  query: string,
  pins: PinItem[],
  meta?: SearchMeta
): number {
  cleanupOldCache();
  const trimmed = query.trim();
  const key = normalizeKey(trimmed);
  if (!key || pins.length === 0) return Date.now();

  const cachedAt = Date.now();
  const map = getSearchCacheMap();

  const storablePins = pins
    .slice(0, MAX_PINS_PER_CACHE_ENTRY)
    .filter((p) => !p.imageUrl.startsWith('data:'))
    .map((p) => ({
      id: p.id,
      title: p.title,
      imageUrl: p.imageUrl,
      fallbackUrl: p.fallbackUrl,
      width: p.width,
      height: p.height,
      dominantColor: p.dominantColor,
      sourceUrl: p.sourceUrl,
      isHdOriginal: p.isHdOriginal,
      tags: p.tags,
      category: p.category,
      isAmoled: p.isAmoled,
      popularityScore: p.popularityScore,
      dualPair:
        p.dualPair && !p.dualPair.homeWallpaper.imageUrl.startsWith('data:')
          ? p.dualPair
          : undefined,
    }));

  if (storablePins.length === 0) {
    return cachedAt;
  }

  map[key] = {
    query: trimmed,
    pins: storablePins,
    meta,
    cachedAt,
  };

  const sortedEntries = Object.entries(map).sort((a, b) => b[1].cachedAt - a[1].cachedAt);
  const trimmedMap = Object.fromEntries(sortedEntries.slice(0, MAX_CACHED_QUERIES));

  while (!safeWriteJson(SEARCH_CACHE_KEY, trimmedMap)) {
    const keys = Object.keys(trimmedMap);
    if (keys.length <= 1) break;
    const oldestKey = keys[keys.length - 1];
    delete trimmedMap[oldestKey];
  }

  return cachedAt;
}

export function getRecentSearches(): RecentSearchEntry[] {
  cleanupOldCache();
  const list = safeReadJson<RecentSearchEntry[]>(RECENT_SEARCHES_KEY, []);
  const cacheMap = getSearchCacheMap();
  return list.map((item) => ({
    ...item,
    hasCachedResults: Boolean(cacheMap[normalizeKey(item.query)]?.pins?.length),
  }));
}

export function saveRecentSearch(
  query: string,
  resultCount: number,
  meta?: SearchMeta
): RecentSearchEntry[] {
  cleanupOldCache();
  const trimmed = query.trim();
  if (!trimmed) return getRecentSearches();

  const key = normalizeKey(trimmed);
  const existing = safeReadJson<RecentSearchEntry[]>(RECENT_SEARCHES_KEY, []).filter(
    (entry) => normalizeKey(entry.query) !== key
  );

  const cacheMap = getSearchCacheMap();
  const updated: RecentSearchEntry[] = [
    {
      query: trimmed,
      timestamp: Date.now(),
      resultCount,
      detectedLanguage: meta?.detectedLanguage,
      hasCachedResults: Boolean(cacheMap[key]?.pins?.length),
    },
    ...existing,
  ].slice(0, MAX_RECENT_SEARCHES);

  safeWriteJson(RECENT_SEARCHES_KEY, updated);
  return updated;
}

export function removeRecentSearch(query: string): RecentSearchEntry[] {
  const key = normalizeKey(query);
  const filtered = safeReadJson<RecentSearchEntry[]>(RECENT_SEARCHES_KEY, []).filter(
    (entry) => normalizeKey(entry.query) !== key
  );
  safeWriteJson(RECENT_SEARCHES_KEY, filtered);
  return getRecentSearches();
}

export function clearRecentSearches(): RecentSearchEntry[] {
  safeWriteJson(RECENT_SEARCHES_KEY, []);
  return [];
}

/**
 * Saved Favorites Vault (Preserves existing `pingrab_favorite_wallpapers_v1` key)
 */
export function getFavoritePins(): PinItem[] {
  return safeReadJson<PinItem[]>(FAVORITE_WALLPAPERS_KEY, []);
}

export function toggleFavoritePin(pin: PinItem): PinItem[] {
  const current = getFavoritePins();
  const exists = current.some((item) => item.id === pin.id);
  const updated = exists
    ? current.filter((item) => item.id !== pin.id)
    : [{ ...pin, savedAt: pin.savedAt || Date.now() }, ...current].slice(
        0,
        MAX_FAVORITE_WALLPAPERS
      );
  safeWriteJson(FAVORITE_WALLPAPERS_KEY, updated);
  return updated;
}

export function updateFavoritePinNote(pinId: string, note: string): PinItem[] {
  const current = getFavoritePins();
  const updated = current.map((item) =>
    item.id === pinId ? { ...item, note: note.trim() } : item
  );
  safeWriteJson(FAVORITE_WALLPAPERS_KEY, updated);
  return updated;
}

export function removeFavoritePinIds(idsToRemove: Set<string>): PinItem[] {
  const current = getFavoritePins();
  const updated = current.filter((item) => !idsToRemove.has(item.id));
  safeWriteJson(FAVORITE_WALLPAPERS_KEY, updated);
  return updated;
}

export function clearFavoritePins(): PinItem[] {
  safeWriteJson(FAVORITE_WALLPAPERS_KEY, []);
  return [];
}

/**
 * Smart Collections Management
 */
export function getSmartCollections(): SmartCollection[] {
  return safeReadJson<SmartCollection[]>(SMART_COLLECTIONS_KEY, []);
}

export function createSmartCollection(
  name: string,
  description = '',
  options?: {
    orientation?: 'mobile' | 'desktop' | 'both';
    seedQuery?: string;
    initialPins?: PinItem[];
  }
): SmartCollection[] {
  const cleanName = name.trim();
  if (!cleanName) return getSmartCollections();

  const initialPins = options?.initialPins || [];
  if (initialPins.length > 0) {
    const existingFavs = getFavoritePins();
    const existingIds = new Set(existingFavs.map((f) => f.id));
    const missing = initialPins
      .filter((p) => !existingIds.has(p.id))
      .map((p) => ({ ...p, savedAt: p.savedAt || Date.now() }));
    if (missing.length > 0) {
      safeWriteJson(
        FAVORITE_WALLPAPERS_KEY,
        [...missing, ...existingFavs].slice(0, MAX_FAVORITE_WALLPAPERS)
      );
    }
  }

  const current = getSmartCollections();
  const newCol: SmartCollection = {
    id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    description: description.trim() || undefined,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    pinIds: initialPins.map((p) => p.id),
    coverImageUrl: initialPins[0]?.imageUrl,
    orientation: options?.orientation || 'both',
    seedQuery: options?.seedQuery?.trim() || undefined,
  };
  const updated = [newCol, ...current];
  safeWriteJson(SMART_COLLECTIONS_KEY, updated);
  return updated;
}

export function renameSmartCollection(collectionId: string, newName: string): SmartCollection[] {
  const cleanName = newName.trim();
  if (!cleanName) return getSmartCollections();
  const current = getSmartCollections();
  const updated = current.map((col) =>
    col.id === collectionId ? { ...col, name: cleanName, updatedAt: Date.now() } : col
  );
  safeWriteJson(SMART_COLLECTIONS_KEY, updated);
  return updated;
}

export function deleteSmartCollection(collectionId: string): SmartCollection[] {
  const current = getSmartCollections();
  const updated = current.filter((col) => col.id !== collectionId);
  safeWriteJson(SMART_COLLECTIONS_KEY, updated);
  return updated;
}

export function togglePinInSmartCollection(
  collectionId: string,
  pin: PinItem
): SmartCollection[] {
  // Ensure the pin is also stored in Favorites so its full metadata is preserved
  const favs = getFavoritePins();
  if (!favs.some((f) => f.id === pin.id)) {
    toggleFavoritePin(pin);
  }

  const current = getSmartCollections();
  const updated = current.map((col) => {
    if (col.id !== collectionId) return col;
    const exists = col.pinIds.includes(pin.id);
    const nextPinIds = exists
      ? col.pinIds.filter((id) => id !== pin.id)
      : [pin.id, ...col.pinIds];
    return {
      ...col,
      pinIds: nextPinIds,
      coverImageUrl: exists ? col.coverImageUrl : pin.imageUrl,
      updatedAt: Date.now(),
    };
  });
  safeWriteJson(SMART_COLLECTIONS_KEY, updated);
  return updated;
}

export function addPinsToSmartCollection(
  collectionId: string,
  pins: PinItem[]
): SmartCollection[] {
  if (pins.length === 0) return getSmartCollections();
  const existingFavs = getFavoritePins();
  const existingFavIds = new Set(existingFavs.map((f) => f.id));
  const missingFavs = pins
    .filter((p) => !existingFavIds.has(p.id))
    .map((p) => ({ ...p, savedAt: p.savedAt || Date.now() }));

  if (missingFavs.length > 0) {
    safeWriteJson(
      FAVORITE_WALLPAPERS_KEY,
      [...missingFavs, ...existingFavs].slice(0, MAX_FAVORITE_WALLPAPERS)
    );
  }

  const current = getSmartCollections();
  const updated = current.map((col) => {
    if (col.id !== collectionId) return col;
    const mergedIds = Array.from(new Set([...pins.map((p) => p.id), ...col.pinIds]));
    return {
      ...col,
      pinIds: mergedIds,
      coverImageUrl: col.coverImageUrl || pins[0]?.imageUrl,
      updatedAt: Date.now(),
    };
  });
  safeWriteJson(SMART_COLLECTIONS_KEY, updated);
  return updated;
}

export function movePinBetweenCollections(
  pinId: string,
  fromCollectionId: string | null,
  toCollectionId: string
): SmartCollection[] {
  const current = getSmartCollections();
  const updated = current.map((col) => {
    if (col.id === fromCollectionId) {
      return {
        ...col,
        pinIds: col.pinIds.filter((id) => id !== pinId),
        updatedAt: Date.now(),
      };
    }
    if (col.id === toCollectionId && !col.pinIds.includes(pinId)) {
      return {
        ...col,
        pinIds: [pinId, ...col.pinIds],
        updatedAt: Date.now(),
      };
    }
    return col;
  });
  safeWriteJson(SMART_COLLECTIONS_KEY, updated);
  return updated;
}

/**
 * Duplicate Detection for Saved Wallpapers
 * Groups pins that share identical image filename hashes or identical normalized title + dimensions
 */
export function findDuplicateSavedPins(pins: PinItem[]): Array<{
  signature: string;
  original: PinItem;
  duplicates: PinItem[];
}> {
  const groups = new Map<string, PinItem[]>();

  for (const pin of pins) {
    const filePart = (pin.imageUrl.split('/').pop()?.split('?')[0] || pin.imageUrl).toLowerCase();
    const key = filePart.length >= 10 ? filePart : `${pin.title.toLowerCase().trim()}-${pin.width}x${pin.height}`;
    const existing = groups.get(key) || [];
    existing.push(pin);
    groups.set(key, existing);
  }

  const results: Array<{ signature: string; original: PinItem; duplicates: PinItem[] }> = [];
  for (const [signature, group] of groups.entries()) {
    if (group.length > 1) {
      results.push({
        signature,
        original: group[0],
        duplicates: group.slice(1),
      });
    }
  }
  return results;
}

/**
 * Seen-Wallpaper Tracking (localStorage) & Recently Viewed History
 */
export function getSeenWallpaperIds(): Set<string> {
  const storedIds = safeReadJson<string[]>(SEEN_WALLPAPER_IDS_KEY, []);
  const recentPins = getRecentlyViewedPins();
  const ids = new Set<string>();
  if (Array.isArray(storedIds)) {
    for (const id of storedIds) {
      if (typeof id === 'string' && id) ids.add(id);
    }
  }
  for (const pin of recentPins) {
    if (pin?.id) ids.add(pin.id);
  }
  return ids;
}

export function markWallpaperSeen(pinId?: string | null): void {
  if (!pinId) return;
  const existing = safeReadJson<string[]>(SEEN_WALLPAPER_IDS_KEY, []);
  const filtered = Array.isArray(existing)
    ? existing.filter((id) => typeof id === 'string' && id !== pinId)
    : [];
  const next = [pinId, ...filtered].slice(0, MAX_SEEN_WALLPAPER_IDS);
  safeWriteJson(SEEN_WALLPAPER_IDS_KEY, next);
}

export function getRecentlyViewedPins(): PinItem[] {
  return safeReadJson<PinItem[]>(RECENTLY_VIEWED_KEY, []);
}

export function recordRecentlyViewedPin(pin: PinItem): PinItem[] {
  if (!pin || !pin.id) return getRecentlyViewedPins();
  markWallpaperSeen(pin.id);
  const current = getRecentlyViewedPins().filter((item) => item.id !== pin.id);
  const updated = [{ ...pin, savedAt: Date.now() }, ...current].slice(0, MAX_RECENTLY_VIEWED);
  safeWriteJson(RECENTLY_VIEWED_KEY, updated);
  return updated;
}

export function clearRecentlyViewedPins(): PinItem[] {
  safeWriteJson(RECENTLY_VIEWED_KEY, []);
  safeWriteJson(SEEN_WALLPAPER_IDS_KEY, []);
  return [];
}

/**
 * Download History & Duplicate Download Tracking
 */
export function getDownloadHistory(): DownloadHistoryEntry[] {
  return safeReadJson<DownloadHistoryEntry[]>(DOWNLOAD_HISTORY_KEY, []);
}

export function recordDownloadHistory(
  pin: PinItem,
  filename: string,
  formatLabel = 'Original'
): DownloadHistoryEntry[] {
  const current = getDownloadHistory().filter(
    (entry) => !(entry.pinId === pin.id && entry.formatLabel === formatLabel)
  );
  const entry: DownloadHistoryEntry = {
    id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    pinId: pin.id,
    title: pin.title,
    imageUrl: pin.imageUrl,
    fallbackUrl: pin.fallbackUrl,
    width: pin.width,
    height: pin.height,
    dominantColor: pin.dominantColor,
    sourceUrl: pin.sourceUrl,
    filename,
    downloadedAt: Date.now(),
    formatLabel,
  };
  const updated = [entry, ...current].slice(0, MAX_DOWNLOAD_HISTORY);
  safeWriteJson(DOWNLOAD_HISTORY_KEY, updated);
  return updated;
}

export function clearDownloadHistory(): DownloadHistoryEntry[] {
  safeWriteJson(DOWNLOAD_HISTORY_KEY, []);
  return [];
}

/**
 * User Settings Persistence
 */
export function getUserSettings(): UserSettings {
  const saved = safeReadJson<Partial<UserSettings>>(USER_SETTINGS_KEY, {});
  const migrated = safeReadJson<boolean>(BOTANICAL_DEFAULT_MIGRATED_KEY, false);
  if (!migrated) {
    safeWriteJson(BOTANICAL_DEFAULT_MIGRATED_KEY, true);
    const next: UserSettings = {
      ...DEFAULT_USER_SETTINGS,
      ...saved,
      themeVariant: 'light',
      accentColor: '#C86D51',
    };
    safeWriteJson(USER_SETTINGS_KEY, next);
    return next;
  }
  const merged: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    ...saved,
  };
  let shouldPersist = false;
  if (
    merged.themeVariant !== 'light' &&
    merged.themeVariant !== 'dark-slate' &&
    merged.themeVariant !== 'amoled' &&
    merged.themeVariant !== 'system' &&
    merged.themeVariant !== 'alpine-snow' &&
    merged.themeVariant !== 'midnight-ridge' &&
    merged.themeVariant !== 'nanda-devi'
  ) {
    merged.themeVariant = 'light';
    shouldPersist = true;
  }
  if (
    merged.accentColor === '#00F0FF' ||
    merged.accentColor === '#4F46E5' ||
    merged.accentColor === '#7C5CFA'
  ) {
    merged.accentColor = '#C86D51';
    shouldPersist = true;
  }
  if (shouldPersist) {
    safeWriteJson(USER_SETTINGS_KEY, merged);
  }
  return merged;
}

export function saveUserSettings(settings: UserSettings): UserSettings {
  safeWriteJson(BOTANICAL_DEFAULT_MIGRATED_KEY, true);
  safeWriteJson(USER_SETTINGS_KEY, settings);
  return settings;
}

export interface LocalStorageUsageStats {
  usedBytes: number;
  quotaBytes: number;
  usedPercent: number;
  keyCount: number;
}

/**
 * Measures real browser localStorage footprint across PinGrab keys.
 */
export function getLocalStorageUsageStats(): LocalStorageUsageStats {
  const quotaBytes = 5 * 1024 * 1024; // Standard ~5MB browser localStorage budget
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { usedBytes: 0, quotaBytes, usedPercent: 0, keyCount: 0 };
    }
    let usedBytes = 0;
    let keyCount = 0;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      const val = window.localStorage.getItem(key) || '';
      usedBytes += (key.length + val.length) * 2; // UTF-16 code units in Web Storage
      keyCount += 1;
    }
    const usedPercent = Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10);
    return { usedBytes, quotaBytes, usedPercent, keyCount };
  } catch {
    return { usedBytes: 0, quotaBytes, usedPercent: 0, keyCount: 0 };
  }
}

/**
 * Wallpaper Relevance & Commercial/AI Feed Filter Config (persisted in localStorage)
 */
export function getFeedFilterConfig(): FeedFilterConfig {
  const saved = safeReadJson<Partial<FeedFilterConfig>>(FEED_FILTER_CONFIG_KEY, {});
  const blockedDomains =
    Array.isArray(saved.blockedDomains) && saved.blockedDomains.length > 0
      ? saved.blockedDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
      : [...DEFAULT_FEED_FILTER_CONFIG.blockedDomains];
  const blockedKeywords =
    Array.isArray(saved.blockedKeywords) && saved.blockedKeywords.length > 0
      ? saved.blockedKeywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean)
      : [...DEFAULT_FEED_FILTER_CONFIG.blockedKeywords];

  const merged: FeedFilterConfig = {
    cleanFeedEnabled:
      typeof saved.cleanFeedEnabled === 'boolean'
        ? saved.cleanFeedEnabled
        : DEFAULT_FEED_FILTER_CONFIG.cleanFeedEnabled,
    mobilePortraitRatioMax:
      typeof saved.mobilePortraitRatioMax === 'number' &&
      saved.mobilePortraitRatioMax > 0.4 &&
      saved.mobilePortraitRatioMax <= 1.2
        ? saved.mobilePortraitRatioMax
        : DEFAULT_FEED_FILTER_CONFIG.mobilePortraitRatioMax,
    blockedDomains,
    blockedKeywords,
  };

  // Ensure config is materialized in localStorage on first read
  if (typeof window !== 'undefined' && window.localStorage && !window.localStorage.getItem(FEED_FILTER_CONFIG_KEY)) {
    safeWriteJson(FEED_FILTER_CONFIG_KEY, merged);
  }
  return merged;
}

export function saveFeedFilterConfig(config: FeedFilterConfig): FeedFilterConfig {
  safeWriteJson(FEED_FILTER_CONFIG_KEY, config);
  return config;
}

const DESKTOP_QUERY_PATTERN = /\b(desktop|16:9|ultrawide|4k monitor|laptop|macbook|pc wallpaper|widescreen|dual monitor)\b/i;

export function filterWallpaperFeed(
  pins: PinItem[],
  config: FeedFilterConfig,
  options?: {
    query?: string;
    isMobileCategory?: boolean;
    allowLandscape?: boolean;
  }
): PinItem[] {
  if (!pins.length) return pins;

  const isDesktopQuery = options?.query ? DESKTOP_QUERY_PATTERN.test(options.query) : false;
  const enforceMobilePortrait =
    Boolean(options?.isMobileCategory ?? true) &&
    !options?.allowLandscape &&
    !isDesktopQuery;

  const domains = config.blockedDomains;
  const keywords = config.blockedKeywords;

  const activeCategory = options?.query ? resolveCategoryForQuery(options.query) : null;

  const domainAndAdFiltered = pins.filter((pin) => {
    const urlCorpus = `${pin.sourceUrl || ''} ${pin.imageUrl || ''} ${pin.fallbackUrl || ''}`.toLowerCase();
    const textCorpus = `${pin.title || ''} ${(pin.tags || []).join(' ')} ${pin.category || ''}`.toLowerCase();

    // Always block commercial/product ad domains from localStorage config
    if (domains.some((domain) => urlCorpus.includes(domain) || textCorpus.includes(domain))) {
      return false;
    }

    // When Clean Feed (No AI / Ads) is enabled, exclude AI slop & commercial ad keywords
    if (config.cleanFeedEnabled) {
      if (keywords.some((kw) => textCorpus.includes(kw) || urlCorpus.includes(kw))) {
        return false;
      }
    }

    // Strict cross-category noise exclusion when a category pill is active
    if (activeCategory && activeCategory.excludeKeywords.length > 0) {
      if (activeCategory.excludeKeywords.some((bad) => textCorpus.includes(bad))) {
        return false;
      }
    }

    return true;
  });

  // Strict category relevance filtering when a known category pill is active
  let categoryFiltered = domainAndAdFiltered;
  if (activeCategory) {
    const strictMatches = domainAndAdFiltered.filter((pin) => {
      if (pin.category && pin.category === activeCategory.id) return true;
      const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();
      if (activeCategory.includeKeywords.some((kw) => corpus.includes(kw))) return true;
      // For AMOLED Dark category, also allow pins whose measured dominantColor is true pitch-black
      if (activeCategory.isAmoled && isAmoledWallpaper(pin)) return true;
      return false;
    });
    if (strictMatches.length >= 6) {
      categoryFiltered = strictMatches;
    }
  }

  if (!enforceMobilePortrait) {
    return categoryFiltered;
  }

  // Strictly enforce portrait mobile wallpaper aspect ratio (9:20 to ~2:3, rejecting square & landscape)
  const effectiveMaxRatio = Math.min(config.mobilePortraitRatioMax || 0.74, 0.74);
  const portraitFiltered = categoryFiltered.filter((pin) => {
    if (!pin.width || !pin.height || pin.width <= 0 || pin.height <= 0) return true;
    const ratio = pin.width / pin.height;
    return ratio <= effectiveMaxRatio;
  });

  // Never let landscape/square slip in when we have portrait cards; only fall back if strictly empty
  return portraitFiltered.length > 0 ? portraitFiltered : categoryFiltered;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

/**
 * Local Stash JSON Export / Import (includes Favorites, Collections, Settings, Clean Feed & Daily Auto-Rotation)
 */
export function buildLocalStashBackup(): LocalStashBackup {
  return {
    version: 4,
    exportedAt: Date.now(),
    favorites: getFavoritePins(),
    collections: getSmartCollections(),
    userSettings: getUserSettings(),
    feedFilterConfig: getFeedFilterConfig(),
    dailyWallpaper: getDailyWallpaperConfig(),
    favoriteDualPairs: getFavoriteDualPairs(),
    oledCrushPrefs: getOledCrushPreferences(),
    savedStudioEdits: getAllSavedStudioEdits(),
    studioLibraryEdits: getStudioLibraryEdits(),
  };
}

export function importLocalStashBackup(rawJson: string): {
  favorites: PinItem[];
  collections: SmartCollection[];
  studioLibraryEdits: ReturnType<typeof getStudioLibraryEdits>;
  userSettings: UserSettings;
  feedFilterConfig: FeedFilterConfig;
  dailyWallpaper: ReturnType<typeof getDailyWallpaperConfig>;
  importedCount: number;
} {
  const parsed = JSON.parse(rawJson) as Partial<LocalStashBackup>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid PinGrab stash JSON file.');
  }

  // Merge Favorites without duplicating IDs
  const existingFavs = getFavoritePins();
  const existingFavIds = new Set(existingFavs.map((p) => p.id));
  const incomingFavs = Array.isArray(parsed.favorites)
    ? parsed.favorites.filter(
        (p): p is PinItem =>
          Boolean(p && typeof p.id === 'string' && typeof p.imageUrl === 'string')
      )
    : [];
  const mergedFavs = [
    ...incomingFavs.filter((p) => !existingFavIds.has(p.id)),
    ...existingFavs,
  ].slice(0, MAX_FAVORITE_WALLPAPERS);
  safeWriteJson(FAVORITE_WALLPAPERS_KEY, mergedFavs);

  // Merge Smart Collections
  const existingCols = getSmartCollections();
  const existingColIds = new Set(existingCols.map((c) => c.id));
  const incomingCols = Array.isArray(parsed.collections)
    ? parsed.collections.filter(
        (c): c is SmartCollection =>
          Boolean(c && typeof c.id === 'string' && typeof c.name === 'string')
      )
    : [];
  const mergedCols = [
    ...incomingCols.filter((c) => !existingColIds.has(c.id)),
    ...existingCols,
  ];
  safeWriteJson(SMART_COLLECTIONS_KEY, mergedCols);

  const nextSettings = parsed.userSettings
    ? saveUserSettings({ ...getUserSettings(), ...parsed.userSettings })
    : getUserSettings();

  const nextFeedConfig = parsed.feedFilterConfig
    ? saveFeedFilterConfig({ ...getFeedFilterConfig(), ...parsed.feedFilterConfig })
    : getFeedFilterConfig();

  const nextDaily = parsed.dailyWallpaper
    ? saveDailyWallpaperConfig({ ...getDailyWallpaperConfig(), ...parsed.dailyWallpaper })
    : getDailyWallpaperConfig();

  if (Array.isArray(parsed.favoriteDualPairs)) {
    const existingPairs = getFavoriteDualPairs();
    const existingIds = new Set(existingPairs.map((p) => p.pairId));
    saveFavoriteDualPairs([
      ...parsed.favoriteDualPairs.filter((p) => p && typeof p.pairId === 'string' && !existingIds.has(p.pairId)),
      ...existingPairs,
    ]);
  }

  if (parsed.oledCrushPrefs && typeof parsed.oledCrushPrefs === 'object') {
    const current = getOledCrushPreferences();
    saveOledCrushPreferences({
      defaultEnabled: Boolean(parsed.oledCrushPrefs.defaultEnabled ?? current.defaultEnabled),
      byPinId: {
        ...current.byPinId,
        ...(parsed.oledCrushPrefs.byPinId || {}),
      },
    });
  }

  if (parsed.savedStudioEdits && typeof parsed.savedStudioEdits === 'object') {
    saveAllStudioEdits({
      ...getAllSavedStudioEdits(),
      ...parsed.savedStudioEdits,
    });
  }

  let nextStudioLibraryEdits = getStudioLibraryEdits();
  if (Array.isArray(parsed.studioLibraryEdits)) {
    const existingIds = new Set(nextStudioLibraryEdits.map((e) => e.id));
    const mergedStudioEdits = [
      ...parsed.studioLibraryEdits.filter((e) => e && typeof e.id === 'string' && !existingIds.has(e.id)),
      ...nextStudioLibraryEdits,
    ];
    nextStudioLibraryEdits = saveAllStudioLibraryEdits(mergedStudioEdits);
  }

  return {
    favorites: mergedFavs,
    collections: mergedCols,
    studioLibraryEdits: nextStudioLibraryEdits,
    userSettings: nextSettings,
    feedFilterConfig: nextFeedConfig,
    dailyWallpaper: nextDaily,
    importedCount: incomingFavs.length + incomingCols.length,
  };
}
