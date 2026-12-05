import { PinItem } from '../types/pin';
import { createSynthesizedDualPair } from './dualPairService';

export type RedditListing = 'hot' | 'top' | 'new' | 'rising';

export const REDDIT_DISCOVER_SUBREDDITS = [
  'Amoledbackgrounds',
  'Verticalwallpapers',
  'MobileWallpaper',
  'iWallpaper',
] as const;

export const REDDIT_LISTING_ROTATION: RedditListing[] = ['hot', 'top', 'new', 'rising'];

export interface RedditFeedResult {
  pins: PinItem[];
  nextAfters: Record<string, string | null>;
  hasMoreAfters: boolean;
  source: 'api-reddit' | 'direct-reddit' | 'none';
}

interface RedditImageResolution {
  url?: string;
  width?: number;
  height?: number;
}

interface RedditPostData {
  id?: string;
  title?: string;
  subreddit?: string;
  permalink?: string;
  url?: string;
  url_overridden_by_dest?: string;
  is_video?: boolean;
  is_gallery?: boolean;
  over_18?: boolean;
  stickied?: boolean;
  spoiler?: boolean;
  removed_by_category?: string | null;
  link_flair_text?: string | null;
  score?: number;
  ups?: number;
  created_utc?: number;
  preview?: {
    images?: Array<{
      source?: RedditImageResolution;
      resolutions?: RedditImageResolution[];
    }>;
  };
  gallery_data?: {
    items?: Array<{ media_id?: string }>;
  };
  media_metadata?: Record<
    string,
    {
      status?: string;
      e?: string;
      s?: { u?: string; x?: number; y?: number };
      p?: Array<{ u?: string; x?: number; y?: number }>;
    }
  >;
}

interface RedditListingJson {
  data?: {
    after?: string | null;
    children?: Array<{ data?: RedditPostData }>;
  };
}

const SUBREDDIT_CATEGORY_MAP: Record<
  string,
  { category: string; color: string; amoled?: boolean }
> = {
  amoledbackgrounds: { category: 'amoled-dark', color: '#000000', amoled: true },
  verticalwallpapers: { category: 'minimalist', color: '#11161F' },
  mobilewallpaper: { category: 'abstract-gradients', color: '#141821' },
  iwallpaper: { category: 'minimalist', color: '#161A22' },
};

const BLOCKED_POST_RE =
  /(\[?\brequest\b\]?|looking for|help me find|where can i find|anyone have this|what wallpaper|identify|sauce\??|nsfw|onlyfans)/i;

function unescapeUrl(raw?: string): string {
  return raw ? raw.replace(/&amp;/g, '&').trim() : '';
}

function isAllowedHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'i.redd.it' ||
      host === 'preview.redd.it' ||
      host === 'i.imgur.com' ||
      host === 'external-preview.redd.it'
    );
  } catch {
    return false;
  }
}

function isVerticalHighRes(w: number, h: number): boolean {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false;
  if (w < 720 || h < 1200) return false;
  return w / h <= 0.72;
}

function extractTitleDimensions(title: string): { width: number; height: number } | null {
  const match = title.match(/\b(\d{3,4})\s*[×xX*]\s*(\d{3,4})\b/);
  if (!match) return null;
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (isVerticalHighRes(w, h) && w <= 8640 && h <= 12000) {
    return { width: w, height: h };
  }
  return null;
}

function extractAmoledPercent(title: string, flair?: string | null): number | undefined {
  const combined = `${title} ${flair || ''}`;
  const match = combined.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(?:tb|true\s*black|amoled|black)/i);
  if (!match) return undefined;
  const pct = Math.round(Number(match[1]));
  if (pct >= 10 && pct <= 100) return pct;
  return undefined;
}

function normalizeClientRedditPost(post: RedditPostData, fallbackSub: string): PinItem | null {
  if (
    !post ||
    !post.id ||
    post.over_18 ||
    post.stickied ||
    post.is_video ||
    post.spoiler ||
    post.removed_by_category
  ) {
    return null;
  }

  const title = (post.title || '').replace(/\s+/g, ' ').trim();
  if (!title || BLOCKED_POST_RE.test(title) || /\brequest\b/i.test(post.link_flair_text || '')) {
    return null;
  }

  const sub = (post.subreddit || fallbackSub).trim();
  const subKey = sub.toLowerCase();
  const subMeta = SUBREDDIT_CATEGORY_MAP[subKey] || { category: 'discover', color: '#14171E' };

  let fullUrl = '';
  let previewUrl = '';
  let width = 0;
  let height = 0;

  const firstPreview = post.preview?.images?.[0];
  if (firstPreview?.source?.url) {
    const sourceUrl = unescapeUrl(firstPreview.source.url);
    const directUrl = unescapeUrl(post.url_overridden_by_dest || post.url);
    const directIsImage =
      /\.(jpe?g|png|webp)(\?.*)?$/i.test(directUrl) && isAllowedHost(directUrl);

    fullUrl = directIsImage ? directUrl : sourceUrl;
    width = Number(firstPreview.source.width || 0);
    height = Number(firstPreview.source.height || 0);

    const resolutions = Array.isArray(firstPreview.resolutions) ? firstPreview.resolutions : [];
    const idealThumb =
      resolutions.find((r) => (r.width || 0) >= 320 && (r.width || 0) <= 640) ||
      resolutions.find((r) => (r.width || 0) > 640 && (r.width || 0) <= 1080) ||
      resolutions[0];
    previewUrl = unescapeUrl(idealThumb?.url) || fullUrl;
  } else if (post.is_gallery && post.media_metadata) {
    const orderedIds =
      post.gallery_data?.items?.map((i) => i.media_id).filter((id): id is string => Boolean(id)) ||
      Object.keys(post.media_metadata);

    for (const mediaId of orderedIds) {
      const meta = post.media_metadata[mediaId];
      if (!meta || meta.status !== 'valid' || meta.e !== 'Image' || !meta.s?.u) continue;
      const candW = Number(meta.s.x || 0);
      const candH = Number(meta.s.y || 0);
      if (!isVerticalHighRes(candW, candH)) continue;

      fullUrl = unescapeUrl(meta.s.u);
      width = candW;
      height = candH;
      const thumbEntry =
        meta.p?.find((p) => (p.x || 0) >= 320 && (p.x || 0) <= 640) ||
        meta.p?.find((p) => (p.x || 0) > 640 && (p.x || 0) <= 1080) ||
        meta.p?.[0];
      previewUrl = unescapeUrl(thumbEntry?.u) || fullUrl;
      break;
    }
  }

  if (!fullUrl || !isAllowedHost(fullUrl)) return null;

  const titleDims = extractTitleDimensions(title);
  const finalW = titleDims && titleDims.width > width ? titleDims.width : width;
  const finalH = titleDims && titleDims.height > height ? titleDims.height : height;
  if (!isVerticalHighRes(finalW, finalH)) return null;

  const parsedAmoledPct = extractAmoledPercent(title, post.link_flair_text);
  const isAmoled =
    Boolean(subMeta.amoled) ||
    Boolean(parsedAmoledPct && parsedAmoledPct >= 40) ||
    /\b(amoled|oled|true black|pitch black)\b/i.test(title);

  const rawScore = Number(post.score ?? post.ups ?? 10);
  const popularityScore = Math.min(
    99,
    Math.max(52, Math.round(52 + Math.log10(Math.max(1, rawScore) + 1) * 14))
  );
  const createdAt = post.created_utc ? Math.round(post.created_utc * 1000) : Date.now();
  const cleanTitle =
    title.replace(/\s*\(\d{3,4}\s*[×xX*]\s*\d{3,4}\)\s*/g, ' ').trim() ||
    `r/${sub} Wallpaper`;

  const tokens = cleanTitle
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (t) =>
        t.length >= 3 &&
        t.length <= 16 &&
        !/^(the|and|for|with|this|from|your|wallpaper|wallpapers|mobile|phone|4k|uhd)$/.test(t)
    );
  const tags = Array.from(
    new Set([isAmoled ? 'amoled' : 'wallpaper', sub.toLowerCase(), ...tokens])
  ).slice(0, 6);

  return {
    id: `reddit-${post.id}`,
    title: cleanTitle,
    imageUrl: fullUrl,
    fallbackUrl: isAllowedHost(previewUrl) ? previewUrl : fullUrl,
    width: finalW,
    height: finalH,
    dominantColor: isAmoled ? '#000000' : subMeta.color,
    sourceUrl: post.permalink
      ? `https://www.reddit.com${post.permalink}`
      : `https://www.reddit.com/r/${sub}/`,
    isHdOriginal: Math.max(finalW, finalH) >= 1440,
    isAmoled,
    amoledBlackPercent: parsedAmoledPct ?? (isAmoled ? 68 : undefined),
    category: subMeta.category,
    tags,
    popularityScore,
    createdAt,
  };
}

function decorateRedditPins(rawPins: PinItem[]): PinItem[] {
  return rawPins.map((pin, idx) => ({
    ...pin,
    dualPair:
      pin.dualPair ||
      (idx % 4 === 1
        ? createSynthesizedDualPair(
            pin.id,
            pin.title,
            pin.imageUrl,
            pin.category || 'discover',
            pin.dominantColor || '#0D0E12',
            pin.width,
            pin.height
          )
        : undefined),
  }));
}

function interleaveByImageKey(batches: PinItem[][]): PinItem[] {
  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();
  const merged: PinItem[] = [];
  const maxLen = Math.max(0, ...batches.map((b) => b.length));

  for (let i = 0; i < maxLen; i++) {
    for (const batch of batches) {
      if (i >= batch.length) continue;
      const pin = batch[i];
      const key = pin.imageUrl.split('?')[0].toLowerCase();
      if (seenIds.has(pin.id) || seenUrls.has(key)) continue;
      seenIds.add(pin.id);
      seenUrls.add(key);
      merged.push(pin);
    }
  }
  return merged;
}

async function fetchRedditDirectlyFromBrowser(
  subs: readonly string[],
  listing: RedditListing,
  afters?: Record<string, string | null>,
  limit = 50,
  signal?: AbortSignal
): Promise<RedditFeedResult> {
  const settled = await Promise.allSettled(
    subs.map(async (sub) => {
      const params = new URLSearchParams({
        limit: String(limit),
        raw_json: '1',
      });
      const after = afters?.[sub];
      if (after) params.set('after', after);
      if (listing === 'top') params.set('t', 'month');

      const res = await fetch(
        `https://www.reddit.com/r/${encodeURIComponent(sub)}/${listing}.json?${params.toString()}`,
        {
          headers: { Accept: 'application/json' },
          signal,
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as RedditListingJson;
      const children = payload?.data?.children || [];
      const pins: PinItem[] = [];
      for (const child of children) {
        if (!child?.data) continue;
        const normalized = normalizeClientRedditPost(child.data, sub);
        if (normalized) pins.push(normalized);
      }
      return {
        sub,
        pins,
        after: payload?.data?.after || null,
      };
    })
  );

  const batches: PinItem[][] = [];
  const nextAfters: Record<string, string | null> = {};
  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      batches.push(outcome.value.pins);
      nextAfters[outcome.value.sub] = outcome.value.after;
    }
  }

  const merged = decorateRedditPins(interleaveByImageKey(batches));
  const hasMoreAfters = Object.values(nextAfters).some((v) => typeof v === 'string' && v.length > 0);
  return {
    pins: merged,
    nextAfters,
    hasMoreAfters,
    source: merged.length > 0 ? 'direct-reddit' : 'none',
  };
}

// Cache URL verification results in-memory so scrolling & refreshes stay instant
const IMAGE_LOAD_VERIFICATION_CACHE = new Map<string, boolean>();
const MAX_VERIFICATION_CACHE = 400;

function rememberVerification(url: string, ok: boolean): void {
  if (IMAGE_LOAD_VERIFICATION_CACHE.size >= MAX_VERIFICATION_CACHE) {
    const oldest = IMAGE_LOAD_VERIFICATION_CACHE.keys().next().value;
    if (oldest) IMAGE_LOAD_VERIFICATION_CACHE.delete(oldest);
  }
  IMAGE_LOAD_VERIFICATION_CACHE.set(url, ok);
}

/**
 * Probes a single image URL in the browser to confirm it loads cleanly, isn't a tiny
 * Reddit "image deleted" placeholder, and has a valid portrait wallpaper aspect ratio.
 */
function probePlayableImageUrl(url: string, timeoutMs = 2200): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  if (IMAGE_LOAD_VERIFICATION_CACHE.has(url)) {
    return Promise.resolve(Boolean(IMAGE_LOAD_VERIFICATION_CACHE.get(url)));
  }
  if (typeof Image === 'undefined' || typeof window === 'undefined') {
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      rememberVerification(url, ok);
      resolve(ok);
    };

    const timer = window.setTimeout(() => finish(false), timeoutMs);

    img.onload = () => {
      const w = img.naturalWidth || 0;
      const h = img.naturalHeight || 0;
      // Reject Reddit's 130x60 "If you are looking for an image, it was probably deleted" stub
      const isValidPortrait = w >= 220 && h >= 340 && w / Math.max(1, h) <= 0.85;
      finish(isValidPortrait);
    };
    img.onerror = () => finish(false);
    img.src = url;
  });
}

/**
 * Verifies live Reddit pins in bounded parallel batches so broken/CORS-blocked/deleted
 * URLs are automatically skipped before reaching the feed.
 */
export async function verifyPlayableRedditPins(
  pins: PinItem[],
  options?: { maxVerified?: number; timeoutMs?: number; concurrency?: number }
): Promise<PinItem[]> {
  if (!pins.length || typeof Image === 'undefined') return pins;

  const maxVerified = options?.maxVerified ?? 36;
  const timeoutMs = options?.timeoutMs ?? 2100;
  const concurrency = options?.concurrency ?? 10;
  const candidates = pins.slice(0, Math.min(pins.length, maxVerified + 16));
  const verified: PinItem[] = [];

  for (let i = 0; i < candidates.length && verified.length < maxVerified; i += concurrency) {
    const slice = candidates.slice(i, i + concurrency);
    const checks = await Promise.all(
      slice.map(async (pin) => {
        const thumbUrl = pin.fallbackUrl || pin.imageUrl;
        const thumbOk = await probePlayableImageUrl(thumbUrl, timeoutMs);
        if (thumbOk) return pin;

        if (pin.imageUrl && pin.imageUrl !== thumbUrl) {
          const fullOk = await probePlayableImageUrl(pin.imageUrl, timeoutMs);
          if (fullOk) {
            return { ...pin, fallbackUrl: pin.imageUrl };
          }
        }
        return null;
      })
    );

    for (const validPin of checks) {
      if (validPin && verified.length < maxVerified) {
        verified.push(validPin);
      }
    }
  }

  return verified;
}

/**
 * Fetches live high-resolution vertical wallpapers from zero-key public Reddit JSON feeds
 * (r/Amoledbackgrounds, r/Verticalwallpapers, r/MobileWallpaper, r/iWallpaper), with
 * automatic client-side image load/CORS verification so broken links are skipped.
 */
export async function fetchLiveRedditWallpapers(options?: {
  subs?: readonly string[];
  listing?: RedditListing;
  afters?: Record<string, string | null>;
  limit?: number;
  timeoutMs?: number;
  verifyImages?: boolean;
  signal?: AbortSignal;
}): Promise<RedditFeedResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { pins: [], nextAfters: {}, hasMoreAfters: false, source: 'none' };
  }

  const subs = options?.subs?.length ? options.subs : REDDIT_DISCOVER_SUBREDDITS;
  const listing: RedditListing = options?.listing || 'hot';
  const limit = options?.limit ?? 50;
  const timeoutMs = options?.timeoutMs ?? 4500;
  const shouldVerify = options?.verifyImages ?? true;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const onParentAbort = () => controller.abort();
  options?.signal?.addEventListener('abort', onParentAbort);

  const finalizeResult = async (raw: RedditFeedResult): Promise<RedditFeedResult> => {
    if (!shouldVerify || raw.pins.length === 0) return raw;
    const verifiedPins = await verifyPlayableRedditPins(raw.pins, {
      maxVerified: 32,
      timeoutMs: 2000,
      concurrency: 10,
    });
    return {
      ...raw,
      pins: verifiedPins,
      source: verifiedPins.length > 0 ? raw.source : 'none',
    };
  };

  try {
    // 1. Same-origin /api/reddit aggregator (avoids browser CORS/rate limits cleanly)
    try {
      const params = new URLSearchParams({
        subs: subs.join(','),
        listing,
        limit: String(limit),
      });
      if (options?.afters && Object.keys(options.afters).length > 0) {
        params.set('afters', JSON.stringify(options.afters));
      }

      const apiRes = await fetch(`/api/reddit?${params.toString()}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      const contentType = apiRes.headers.get('content-type') || '';
      if (apiRes.ok && contentType.includes('application/json')) {
        const payload = (await apiRes.json()) as {
          pins?: PinItem[];
          nextAfters?: Record<string, string | null>;
        };
        if (Array.isArray(payload.pins) && payload.pins.length > 0) {
          const nextAfters = payload.nextAfters || {};
          const hasMoreAfters = Object.values(nextAfters).some(
            (v) => typeof v === 'string' && v.length > 0
          );
          return await finalizeResult({
            pins: decorateRedditPins(payload.pins),
            nextAfters,
            hasMoreAfters,
            source: 'api-reddit',
          });
        }
      }
    } catch {
      // Fall through to direct browser fetch if /api/reddit is unavailable or timed out
    }

    if (controller.signal.aborted) {
      return { pins: [], nextAfters: {}, hasMoreAfters: false, source: 'none' };
    }

    // 2. Direct browser zero-key fallback to public Reddit .json endpoints
    const directRes = await fetchRedditDirectlyFromBrowser(
      subs,
      listing,
      options?.afters,
      limit,
      controller.signal
    );
    return await finalizeResult(directRes);
  } catch {
    return { pins: [], nextAfters: {}, hasMoreAfters: false, source: 'none' };
  } finally {
    window.clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onParentAbort);
  }
}
