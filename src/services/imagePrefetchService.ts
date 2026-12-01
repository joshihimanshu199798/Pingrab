import { PinItem } from '../types/pin';

export interface DecodedWallpaperAsset {
  url: string;
  width: number;
  height: number;
}

const MAX_DECODED_CACHE = 160;
const decodedCache = new Map<string, DecodedWallpaperAsset>();
const inflightDecodes = new Map<string, Promise<DecodedWallpaperAsset | null>>();

function rememberDecoded(url: string, asset: DecodedWallpaperAsset) {
  if (decodedCache.size >= MAX_DECODED_CACHE) {
    const oldestKey = decodedCache.keys().next().value;
    if (oldestKey) decodedCache.delete(oldestKey);
  }
  decodedCache.set(url, asset);
}

/**
 * Progressive Tier 1 (Grid): Returns the lightweight compressed thumbnail URL
 * (`fallbackUrl` such as Reddit `preview.redd.it` or Pinterest `/736x/`) for 60fps
 * scrolling in the 2x/3x/4x Discover grid. Full 4K `pin.imageUrl` is reserved for
 * Tier 2 (full-screen preview, split-screen compare, Studio, and downloads).
 */
export function getFastGridThumbnailUrl(pin: PinItem | null | undefined): string {
  if (!pin) return '';
  if (pin.fallbackUrl && pin.fallbackUrl !== pin.imageUrl) {
    return pin.fallbackUrl;
  }
  return pin.imageUrl || pin.fallbackUrl || '';
}

/**
 * Returns the ordered candidate URLs for decoding the highest-resolution 2K/4K wallpaper asset.
 */
export function getHighResCandidateUrls(pin: PinItem): string[] {
  const candidates: string[] = [];
  const pushUnique = (u?: string) => {
    if (u && !candidates.includes(u)) {
      candidates.push(u);
    }
  };

  pushUnique(pin.imageUrl);
  pushUnique(pin.fallbackUrl);

  const primaryRemote = pin.imageUrl || pin.fallbackUrl || '';
  if (primaryRemote.startsWith('https://')) {
    pushUnique(`/api/download?url=${encodeURIComponent(primaryRemote)}&inline=1`);
  }

  return candidates;
}

export function getDecodedAssetSync(pin: PinItem | null | undefined): DecodedWallpaperAsset | null {
  if (!pin) return null;
  if (pin.imageUrl && decodedCache.has(pin.imageUrl)) {
    return decodedCache.get(pin.imageUrl) || null;
  }
  if (pin.fallbackUrl && decodedCache.has(pin.fallbackUrl)) {
    return decodedCache.get(pin.fallbackUrl) || null;
  }
  return null;
}

export function isImageDecodedSync(url: string | null | undefined): boolean {
  if (!url) return false;
  return decodedCache.has(url);
}

function loadAndDecodeSingleUrl(url: string): Promise<DecodedWallpaperAsset | null> {
  if (!url || typeof window === 'undefined') return Promise.resolve(null);

  const cached = decodedCache.get(url);
  if (cached) return Promise.resolve(cached);

  const existing = inflightDecodes.get(url);
  if (existing) return existing;

  const promise = new Promise<DecodedWallpaperAsset | null>((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';

    let settled = false;
    const finish = (asset: DecodedWallpaperAsset | null) => {
      if (settled) return;
      settled = true;
      inflightDecodes.delete(url);
      if (asset) {
        rememberDecoded(url, asset);
      }
      resolve(asset);
    };

    const handleReady = () => {
      const finalize = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          finish({
            url,
            width: img.naturalWidth,
            height: img.naturalHeight,
          });
        } else {
          finish(null);
        }
      };

      if (typeof img.decode === 'function') {
        img.decode().then(finalize).catch(finalize);
      } else {
        finalize();
      }
    };

    img.onload = handleReady;
    img.onerror = () => finish(null);
    img.src = url;

    if (img.complete && img.naturalWidth > 0) {
      handleReady();
    }
  });

  inflightDecodes.set(url, promise);
  return promise;
}

/**
 * Preloads and decodes the highest-resolution 2K/4K wallpaper asset off the paint path
 * using `new Image()` + `img.decode()`, falling back cleanly if the primary URL fails.
 */
export async function decodeWallpaperImage(
  pin: PinItem,
  signal?: AbortSignal
): Promise<DecodedWallpaperAsset | null> {
  if (!pin || signal?.aborted) return null;

  const cached = getDecodedAssetSync(pin);
  if (cached) return cached;

  const candidates = getHighResCandidateUrls(pin);
  for (const url of candidates) {
    if (signal?.aborted) return null;
    const decoded = await loadAndDecodeSingleUrl(url);
    if (signal?.aborted) return null;
    if (decoded) {
      // Also alias under pin.imageUrl for instant subsequent sync lookups
      if (pin.imageUrl && pin.imageUrl !== decoded.url) {
        rememberDecoded(pin.imageUrl, decoded);
      }
      return decoded;
    }
  }

  return null;
}

/**
 * Low-overhead hover/touch prefetch trigger (`onPointerEnter` / `onTouchStart`).
 * Starts fetching and decoding the full-size image in the background so tap-to-open is instant.
 */
export function prefetchWallpaperImage(pin: PinItem | null | undefined): void {
  if (!pin || typeof window === 'undefined') return;
  if (pin.mediaType === 'video' || pin.videoUrl) return;
  const targetUrl = pin.imageUrl || pin.fallbackUrl;
  if (!targetUrl || decodedCache.has(targetUrl) || inflightDecodes.has(targetUrl)) return;
  void loadAndDecodeSingleUrl(targetUrl);
}
