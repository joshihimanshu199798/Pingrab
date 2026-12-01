import { PinItem, StudioLibraryEdit } from '../types/pin';

/**
 * Matches the Workbox runtime cache name in vite.config.ts so assets proactively
 * cached here are served seamlessly offline by the Service Worker.
 */
export const OFFLINE_MEDIA_CACHE_NAME = 'pingrab-media-cache';

export interface OfflineCacheSyncResult {
  cachedCount: number;
  totalEligible: number;
  supported: boolean;
}

export interface OfflineCacheStats {
  cachedAssets: number;
  cacheSupported: boolean;
}

function isCacheStorageAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    'caches' in window &&
    typeof window.caches?.open === 'function'
  );
}

function resolveCacheableUrl(raw?: string): string | null {
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return null;
  if (raw.startsWith('/')) return raw;
  if (raw.startsWith('https://')) {
    return `/api/download?url=${encodeURIComponent(raw)}&inline=1`;
  }
  return null;
}

function resolveCacheableUrlsForPin(pin: PinItem): string[] {
  const urls: string[] = [];
  for (const raw of [pin.fallbackUrl, pin.imageUrl]) {
    const resolved = resolveCacheableUrl(raw);
    if (resolved) urls.push(resolved);
  }
  return Array.from(new Set(urls));
}

/**
 * Proactively caches saved Library wallpapers (Favorites + Studio Edit source images)
 * into the PWA Cache Storage bucket so saved wallpapers load instantly offline.
 */
export async function cacheLibraryAssetsForOffline(
  favoritePins: PinItem[],
  studioEdits: StudioLibraryEdit[] = [],
  maxItems = 60
): Promise<OfflineCacheSyncResult> {
  if (!isCacheStorageAvailable()) {
    return { cachedCount: 0, totalEligible: 0, supported: false };
  }

  const urlsToCache: string[] = [];
  for (const pin of favoritePins.slice(0, maxItems)) {
    const resolved = resolveCacheableUrlsForPin(pin);
    if (resolved.length > 0) {
      urlsToCache.push(resolved[0]);
    }
  }
  for (const edit of studioEdits.slice(0, 24)) {
    const resolved =
      resolveCacheableUrl(edit.sourceFallbackUrl) || resolveCacheableUrl(edit.sourceImageUrl);
    if (resolved) {
      urlsToCache.push(resolved);
    }
  }

  const uniqueUrls = Array.from(new Set(urlsToCache));
  if (uniqueUrls.length === 0) {
    return { cachedCount: 0, totalEligible: 0, supported: true };
  }

  try {
    const cache = await window.caches.open(OFFLINE_MEDIA_CACHE_NAME);
    let cachedCount = 0;

    // Fetch in small parallel batches of 4 to avoid saturating bandwidth
    const BATCH_SIZE = 4;
    for (let i = 0; i < uniqueUrls.length; i += BATCH_SIZE) {
      const batch = uniqueUrls.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (url) => {
          try {
            const existing = await cache.match(url);
            if (existing) {
              cachedCount += 1;
              return;
            }
            const response = await fetch(url, { credentials: 'same-origin' });
            if (response.ok) {
              await cache.put(url, response.clone());
              cachedCount += 1;
            }
          } catch {
            // Skip unreachable individual assets cleanly when offline
          }
        })
      );
    }

    return {
      cachedCount,
      totalEligible: uniqueUrls.length,
      supported: true,
    };
  } catch {
    return { cachedCount: 0, totalEligible: uniqueUrls.length, supported: true };
  }
}

/**
 * Counts how many wallpaper media entries are currently cached for offline playback.
 */
export async function getOfflineLibraryCacheStats(): Promise<OfflineCacheStats> {
  if (!isCacheStorageAvailable()) {
    return { cachedAssets: 0, cacheSupported: false };
  }
  try {
    const cache = await window.caches.open(OFFLINE_MEDIA_CACHE_NAME);
    const keys = await cache.keys();
    return {
      cachedAssets: keys.length,
      cacheSupported: true,
    };
  } catch {
    return { cachedAssets: 0, cacheSupported: true };
  }
}
