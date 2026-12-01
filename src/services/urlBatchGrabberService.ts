import { getTrueResolutionTier } from './cacheService';
import { PinItem } from '../types/pin';

export type ImportedUrlOrientation = 'mobile' | 'desktop';

export interface StagedUrlImportItem {
  id: string;
  url: string;
  status: 'validating' | 'valid' | 'invalid';
  title: string;
  width: number;
  height: number;
  orientation: ImportedUrlOrientation;
  orientationLabel: 'Mobile (9:16)' | 'Desktop (16:9)';
  resTier: '4K' | '2K' | 'FHD' | 'HD' | 'SD';
  dominantColor: string;
  errorReason?: string;
}

export interface ParsedBatchUrlResult {
  urls: string[];
  invalidSyntaxCount: number;
  duplicateCount: number;
}

export const SAMPLE_IMPORT_URLS = [
  '/src/assets/images/pin_aesthetic_wallpaper_1794872455350.jpg',
  '/src/assets/images/cyberpunk_neon_vertical_1795750244998.jpg',
  '/src/assets/images/cat_liquid_glass_1794931010010.jpg',
  '/src/assets/images/luxury_obsidian_gold_1795750249826.jpg',
];

function isSafeImageUrl(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;

  // Allow relative local asset paths (e.g. /src/assets/images/...)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return /^\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+$/.test(trimmed);
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Parses one-per-line or comma-separated image URLs from pasted text,
 * stripping surrounding quotes/whitespace, deduplicating, and validating URL syntax.
 */
export function parsePastedImageUrls(rawText: string): ParsedBatchUrlResult {
  if (!rawText.trim()) {
    return { urls: [], invalidSyntaxCount: 0, duplicateCount: 0 };
  }

  // Split by newlines first, then split comma-separated entries without breaking URLs that lack comma separators
  const rawTokens = rawText
    .split(/\r?\n/)
    .flatMap((line) => line.split(/\s*,\s*(?=(?:https?:\/\/|\/))/i))
    .flatMap((chunk) => {
      // Also handle plain comma-separated list of tokens on one line when commas separate distinct URLs or invalid tokens
      if (!chunk.includes(',')) return [chunk];
      const parts = chunk.split(',');
      // If every non-empty part looks like a URL or distinct token (not a query param like ?w=1080,h=1920), split them
      const looksLikeList = parts.filter((p) => p.trim()).every((p) => /^(https?:\/\/|\/)/i.test(p.trim()));
      return looksLikeList ? parts : [chunk];
    })
    .map((token) => token.trim().replace(/^["'<(\[]+|["'>)\]]+$/g, '').trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const urls: string[] = [];
  let invalidSyntaxCount = 0;
  let duplicateCount = 0;

  for (const token of rawTokens) {
    if (!isSafeImageUrl(token)) {
      invalidSyntaxCount++;
      continue;
    }
    if (seen.has(token)) {
      duplicateCount++;
      continue;
    }
    seen.add(token);
    urls.push(token);
  }

  return { urls, invalidSyntaxCount, duplicateCount };
}

export function deriveTitleFromImageUrl(url: string, fallbackIndex: number): string {
  try {
    const pathname = url.startsWith('/')
      ? url.split('?')[0]
      : new URL(url).pathname;
    const filename = decodeURIComponent(pathname.split('/').pop() || '');
    const stem = filename.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();
    // Strip trailing long numeric timestamps (e.g., _1794872455350)
    const cleaned = stem.replace(/\b\d{10,}\b/g, '').replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 3 && !/^[0-9a-f]{16,}$/i.test(cleaned)) {
      return cleaned
        .split(' ')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ')
        .slice(0, 64);
    }
  } catch {
    // Fallback below
  }
  return `Imported Wallpaper #${fallbackIndex + 1}`;
}

function trySampleDominantHex(img: HTMLImageElement): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return '#18181B';
    ctx.drawImage(img, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    const count = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
    }
    const r = Math.round(rSum / count);
    const g = Math.round(gSum / count);
    const b = Math.round(bSum / count);
    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  } catch {
    // Cross-origin image without CORS headers: fall back cleanly without failing validation
    return '#18181B';
  }
}

/**
 * Validates an image URL 100% client-side by loading it into an offscreen HTMLImageElement
 * to inspect naturalWidth x naturalHeight and auto-tag as Mobile (9:16) or Desktop (16:9).
 */
export function probeImageUrlClientSide(
  url: string,
  index: number,
  timeoutMs = 10000
): Promise<StagedUrlImportItem> {
  const id = `url-probe-${index}-${url}`;
  const title = deriveTitleFromImageUrl(url, index);

  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';

    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({
        id,
        url,
        status: 'invalid',
        title,
        width: 0,
        height: 0,
        orientation: 'mobile',
        orientationLabel: 'Mobile (9:16)',
        resTier: 'SD',
        dominantColor: '#18181B',
        errorReason: 'Timed out loading image',
      });
    }, timeoutMs);

    const finish = (item: StagedUrlImportItem) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(item);
    };

    img.onload = () => {
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      if (nw < 64 || nh < 64) {
        finish({
          id,
          url,
          status: 'invalid',
          title,
          width: nw,
          height: nh,
          orientation: 'mobile',
          orientationLabel: 'Mobile (9:16)',
          resTier: 'SD',
          dominantColor: '#18181B',
          errorReason: `Image too small (${nw}×${nh})`,
        });
        return;
      }

      const isDesktop = nw > nh * 1.05;
      const orientation: ImportedUrlOrientation = isDesktop ? 'desktop' : 'mobile';
      const orientationLabel = isDesktop ? 'Desktop (16:9)' : 'Mobile (9:16)';
      const dominantColor = trySampleDominantHex(img);

      finish({
        id,
        url,
        status: 'valid',
        title,
        width: nw,
        height: nh,
        orientation,
        orientationLabel,
        resTier: getTrueResolutionTier(nw, nh),
        dominantColor,
      });
    };

    img.onerror = () => {
      finish({
        id,
        url,
        status: 'invalid',
        title,
        width: 0,
        height: 0,
        orientation: 'mobile',
        orientationLabel: 'Mobile (9:16)',
        resTier: 'SD',
        dominantColor: '#18181B',
        errorReason: 'Could not load image from URL',
      });
    };

    img.src = url;
  });
}

export function buildPinsFromStagedUrls(items: StagedUrlImportItem[]): {
  pins: PinItem[];
  collectionOrientation: 'mobile' | 'desktop' | 'both';
} {
  const validItems = items.filter((item) => item.status === 'valid');
  const now = Date.now();

  const pins: PinItem[] = validItems.map((item, idx) => {
    const cleanHash = Math.abs(
      item.url.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)
    ).toString(36);

    const isDark = (() => {
      const hex = item.dominantColor.replace('#', '');
      if (hex.length !== 6) return false;
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b <= 24;
    })();

    return {
      id: `imported-${cleanHash}-${now}-${idx}`,
      title: item.title,
      imageUrl: item.url,
      fallbackUrl: item.url,
      width: item.width,
      height: item.height,
      dominantColor: item.dominantColor,
      sourceUrl: item.url,
      isHdOriginal: Math.max(item.width, item.height) >= 1000,
      isAmoled: isDark,
      tags: [
        'imported',
        item.orientation === 'desktop' ? 'desktop' : 'mobile',
        item.orientation === 'desktop' ? '16:9' : '9:16',
        item.resTier.toLowerCase(),
      ],
      savedAt: now,
    };
  });

  const hasMobile = validItems.some((item) => item.orientation === 'mobile');
  const hasDesktop = validItems.some((item) => item.orientation === 'desktop');
  const collectionOrientation: 'mobile' | 'desktop' | 'both' =
    hasMobile && hasDesktop ? 'both' : hasDesktop ? 'desktop' : 'mobile';

  return { pins, collectionOrientation };
}
