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
  domain?: string;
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
      m?: string;
      s?: { u?: string; x?: number; y?: number };
      p?: Array<{ u?: string; x?: number; y?: number }>;
    }
  >;
}

interface RedditListingResponse {
  data?: {
    after?: string | null;
    children?: Array<{
      kind?: string;
      data?: RedditPostData;
    }>;
  };
}

export interface RedditWallpaperPin {
  id: string;
  title: string;
  imageUrl: string;
  fallbackUrl: string;
  width: number;
  height: number;
  dominantColor: string;
  sourceUrl: string;
  isHdOriginal: boolean;
  isAmoled?: boolean;
  amoledBlackPercent?: number;
  category: string;
  tags: string[];
  popularityScore: number;
  createdAt: number;
}

const DEFAULT_SUBREDDITS = [
  'Amoledbackgrounds',
  'Verticalwallpapers',
  'MobileWallpaper',
  'iWallpaper',
];

const ALLOWED_LISTINGS = new Set(['hot', 'top', 'new', 'rising']);
const SAFE_SUB_RE = /^[a-zA-Z0-9_]{2,32}$/;
const SAFE_AFTER_RE = /^t3_[a-zA-Z0-9]{4,16}$/;

const SUBREDDIT_CATEGORY_MAP: Record<string, { category: string; color: string; amoled?: boolean }> = {
  amoledbackgrounds: { category: 'amoled-dark', color: '#000000', amoled: true },
  verticalwallpapers: { category: 'minimalist', color: '#11161F' },
  mobilewallpaper: { category: 'abstract-gradients', color: '#141821' },
  iwallpaper: { category: 'minimalist', color: '#161A22' },
};

const BLOCKED_POST_RE =
  /(\[?\brequest\b\]?|looking for|help me find|where can i find|anyone have this|what wallpaper|identify|sauce\??|nsfw|onlyfans)/i;

function unescapeUrl(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/&amp;/g, '&').trim();
}

function isAllowedImageHost(rawUrl: string): boolean {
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

function inferTags(title: string, subreddit: string, isAmoled: boolean): string[] {
  const tokens = title
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && t.length <= 16 && !/^(the|and|for|with|this|from|your|wallpaper|wallpapers|mobile|phone|4k|uhd)$/.test(t));

  const tags = new Set<string>();
  if (isAmoled) tags.add('amoled');
  tags.add(subreddit.toLowerCase());
  for (const tok of tokens) {
    tags.add(tok);
    if (tags.size >= 6) break;
  }
  return Array.from(tags);
}

function normalizeRedditPost(post: RedditPostData, fallbackSub: string): RedditWallpaperPin | null {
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

  // 1. Standard image post with Reddit preview resolutions
  const firstPreview = post.preview?.images?.[0];
  if (firstPreview?.source?.url) {
    const sourceUrl = unescapeUrl(firstPreview.source.url);
    const directUrl = unescapeUrl(post.url_overridden_by_dest || post.url);
    const directIsImage =
      /\.(jpe?g|png|webp)(\?.*)?$/i.test(directUrl) && isAllowedImageHost(directUrl);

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
    // 2. Reddit gallery post: pick first high-res vertical image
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

  if (!fullUrl || !isAllowedImageHost(fullUrl)) return null;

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
  const popularityScore = Math.min(99, Math.max(52, Math.round(52 + Math.log10(Math.max(1, rawScore) + 1) * 14)));
  const createdAt = post.created_utc ? Math.round(post.created_utc * 1000) : Date.now();

  return {
    id: `reddit-${post.id}`,
    title: title.replace(/\s*\(\d{3,4}\s*[×xX*]\s*\d{3,4}\)\s*/g, ' ').trim() || `r/${sub} Wallpaper`,
    imageUrl: fullUrl,
    fallbackUrl: isAllowedImageHost(previewUrl) ? previewUrl : fullUrl,
    width: finalW,
    height: finalH,
    dominantColor: isAmoled ? '#000000' : subMeta.color,
    sourceUrl: post.permalink ? `https://www.reddit.com${post.permalink}` : `https://www.reddit.com/r/${sub}/`,
    isHdOriginal: Math.max(finalW, finalH) >= 1440,
    isAmoled,
    amoledBlackPercent: parsedAmoledPct ?? (isAmoled ? 68 : undefined),
    category: subMeta.category,
    tags: inferTags(title, sub, isAmoled),
    popularityScore,
    createdAt,
  };
}

async function fetchSingleSubreddit(
  subreddit: string,
  listing: string,
  limit: number,
  after?: string
): Promise<{ subreddit: string; pins: RedditWallpaperPin[]; after: string | null }> {
  const params = new URLSearchParams({
    limit: String(limit),
    raw_json: '1',
  });
  if (after && SAFE_AFTER_RE.test(after)) {
    params.set('after', after);
  }
  if (listing === 'top') {
    params.set('t', 'month');
  }

  const endpoint = `https://www.reddit.com/r/${encodeURIComponent(subreddit)}/${listing}.json?${params.toString()}`;
  const res = await fetch(endpoint, {
    headers: {
      'User-Agent': 'web:pingrab-wallpaper-studio:v2.0 (by /u/pingrab_app)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(5500),
  });

  if (!res.ok) {
    throw new Error(`Reddit HTTP ${res.status}`);
  }

  const payload = (await res.json()) as RedditListingResponse;
  const children = payload?.data?.children || [];
  const pins: RedditWallpaperPin[] = [];

  for (const child of children) {
    if (!child?.data) continue;
    const normalized = normalizeRedditPost(child.data, subreddit);
    if (normalized) pins.push(normalized);
  }

  return {
    subreddit,
    pins,
    after: payload?.data?.after || null,
  };
}

export async function GET(request: Request): Promise<Response> {
  try {
    const { searchParams } = new URL(request.url);
    const rawSubs = searchParams.get('subs') || DEFAULT_SUBREDDITS.join(',');
    const requestedSubs = rawSubs
      .split(',')
      .map((s) => s.trim())
      .filter((s) => SAFE_SUB_RE.test(s))
      .slice(0, 6);
    const subs = requestedSubs.length > 0 ? requestedSubs : DEFAULT_SUBREDDITS;

    const rawListing = (searchParams.get('listing') || 'hot').toLowerCase();
    const listing = ALLOWED_LISTINGS.has(rawListing) ? rawListing : 'hot';
    const limit = Math.min(50, Math.max(15, Number(searchParams.get('limit')) || 50));

    let aftersMap: Record<string, string> = {};
    const rawAfters = searchParams.get('afters');
    if (rawAfters) {
      try {
        const parsed = JSON.parse(rawAfters) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (SAFE_SUB_RE.test(k) && typeof v === 'string' && SAFE_AFTER_RE.test(v)) {
              aftersMap[k] = v;
            }
          }
        }
      } catch {
        // ignore malformed cursor
      }
    }

    const settled = await Promise.allSettled(
      subs.map((sub) => fetchSingleSubreddit(sub, listing, limit, aftersMap[sub]))
    );

    const batches: RedditWallpaperPin[][] = [];
    const nextAfters: Record<string, string | null> = {};
    const succeededSubs: string[] = [];

    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') {
        batches.push(outcome.value.pins);
        nextAfters[outcome.value.subreddit] = outcome.value.after;
        if (outcome.value.pins.length > 0) {
          succeededSubs.push(outcome.value.subreddit);
        }
      }
    }

    // Interleave subreddits so AMOLED, Minimalist, Landscapes & Mobile feeds mix evenly
    const merged: RedditWallpaperPin[] = [];
    const seenUrls = new Set<string>();
    const maxLen = Math.max(0, ...batches.map((b) => b.length));
    for (let i = 0; i < maxLen; i++) {
      for (const batch of batches) {
        if (i >= batch.length) continue;
        const pin = batch[i];
        const key = pin.imageUrl.split('?')[0].toLowerCase();
        if (seenUrls.has(key)) continue;
        seenUrls.add(key);
        merged.push(pin);
      }
    }

    return Response.json(
      {
        pins: merged,
        nextAfters,
        listing,
        subredditsFetched: succeededSubs,
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=120',
        },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Reddit fetch failed';
    return Response.json({ pins: [], nextAfters: {}, error: message }, { status: 200 });
  }
}
