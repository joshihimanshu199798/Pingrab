import { AmoledAnalysisResult, PinItem } from '../types/pin';

const SAMPLE_WIDTH = 64;
const SAMPLE_HEIGHT = 114;
const NEAR_BLACK_CHANNEL_MAX = 10;
const AMOLED_BADGE_THRESHOLD = 20;
const METRICS_CACHE_KEY = 'pingrab_amoled_metrics_v1';
const MAX_STORED_METRICS = 240;

const memoryMetricsCache = new Map<string, AmoledAnalysisResult>();
const inFlightAnalysis = new Map<string, Promise<AmoledAnalysisResult | null>>();
const crushedCanvasCache = new Map<string, OledCrushRenderResult>();

export interface OledCrushRenderResult {
  dataUrl: string;
  blob: Blob | null;
  width: number;
  height: number;
  analysis: AmoledAnalysisResult;
}

let hydratedFromStorage = false;

function hydrateMetricsCache(): void {
  if (hydratedFromStorage || typeof window === 'undefined' || !window.localStorage) return;
  hydratedFromStorage = true;
  try {
    const raw = window.localStorage.getItem(METRICS_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, AmoledAnalysisResult>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.amoledBlackPercent === 'number') {
        memoryMetricsCache.set(k, v);
      }
    }
  } catch {
    // ignore storage errors
  }
}

let persistTimer: number | null = null;
function schedulePersistMetrics(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (persistTimer !== null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(memoryMetricsCache.entries())
        .sort((a, b) => (b[1].sampledAt || 0) - (a[1].sampledAt || 0))
        .slice(0, MAX_STORED_METRICS);
      window.localStorage.setItem(METRICS_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // ignore quota errors
    }
  }, 600);
}

function getMetricCacheKey(url: string): string {
  if (!url) return '';
  if (url.startsWith('data:')) {
    return `data:${url.length}:${url.slice(0, 48)}:${url.slice(-24)}`;
  }
  return url;
}

export function getCachedAmoledAnalysis(url?: string | null): AmoledAnalysisResult | null {
  if (!url) return null;
  hydrateMetricsCache();
  return memoryMetricsCache.get(getMetricCacheKey(url)) || null;
}

/**
 * Loads an image cleanly for offscreen canvas pixel inspection,
 * automatically falling back to the same-origin proxy when a remote host blocks CORS.
 */
export async function loadCorsSafeImage(
  primaryUrl: string,
  fallbackUrl?: string
): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || !primaryUrl) return null;

  const tryLoad = (src: string, useCrossOrigin: boolean): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      if (useCrossOrigin) {
        img.crossOrigin = 'anonymous';
      }
      img.decoding = 'async';
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          resolve(img);
        } else {
          reject(new Error('Empty image dimensions'));
        }
      };
      img.onerror = () => reject(new Error('Image load error'));
      img.src = src;
    });

  const isLocalOrInline =
    primaryUrl.startsWith('data:') ||
    primaryUrl.startsWith('blob:') ||
    primaryUrl.startsWith('/');

  if (isLocalOrInline) {
    try {
      return await tryLoad(primaryUrl, !primaryUrl.startsWith('data:'));
    } catch {
      return null;
    }
  }

  // For remote HTTPS URLs, prefer same-origin proxy first if known non-CORS CDN (pinimg),
  // otherwise try direct CORS first and fall back to same-origin proxy.
  const preferProxyFirst = primaryUrl.includes('pinimg.com');
  const candidates: string[] = [];

  if (primaryUrl.startsWith('https://')) {
    const proxyPrimary = `/api/download?url=${encodeURIComponent(primaryUrl)}&inline=1`;
    if (preferProxyFirst) {
      candidates.push(proxyPrimary, primaryUrl);
    } else {
      candidates.push(primaryUrl, proxyPrimary);
    }
  }

  if (fallbackUrl && fallbackUrl !== primaryUrl) {
    if (fallbackUrl.startsWith('https://')) {
      candidates.push(`/api/download?url=${encodeURIComponent(fallbackUrl)}&inline=1`, fallbackUrl);
    } else {
      candidates.push(fallbackUrl);
    }
  }

  for (const candidate of candidates) {
    try {
      return await tryLoad(candidate, true);
    } catch {
      // try next candidate
    }
  }

  return null;
}

/**
 * Computes true-black (RGB === 0) and near-black AMOLED (R, G, B <= 10) pixel ratios
 * from an already-loaded HTMLImageElement or HTMLCanvasElement using a 64x114 offscreen canvas.
 */
export function measureAmoledFromDrawable(
  source: HTMLImageElement | HTMLCanvasElement
): AmoledAnalysisResult | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  try {
    ctx.drawImage(source, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const { data } = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const totalPixels = SAMPLE_WIDTH * SAMPLE_HEIGHT;
    let nearBlackCount = 0;
    let pureBlackCount = 0;
    let totalOledPower = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r <= NEAR_BLACK_CHANNEL_MAX && g <= NEAR_BLACK_CHANNEL_MAX && b <= NEAR_BLACK_CHANNEL_MAX) {
        nearBlackCount += 1;
        if (r === 0 && g === 0 && b === 0) {
          pureBlackCount += 1;
        }
      }
      // Gamma-linearized OLED subpixel draw (blue OLED emitters consume ~44% of white peak power)
      const rn = r / 255;
      const gn = g / 255;
      const bn = b / 255;
      totalOledPower += 0.26 * (rn * rn) + 0.30 * (gn * gn) + 0.44 * (bn * bn);
    }

    const amoledBlackPercent = Math.round((nearBlackCount / totalPixels) * 100);
    const pureBlackPercent = Math.round((pureBlackCount / totalPixels) * 100);
    const avgOledDraw = totalOledPower / Math.max(1, totalPixels);
    const estimatedBatterySavePercent = Math.max(
      0,
      Math.min(99, Math.round((1 - avgOledDraw) * 100))
    );

    return {
      amoledBlackPercent,
      pureBlackPercent,
      estimatedBatterySavePercent,
      qualifiesAmoled: amoledBlackPercent >= AMOLED_BADGE_THRESHOLD,
      sampledAt: Date.now(),
    };
  } catch {
    // Tainted canvas (CORS blocked) — never throw
    return null;
  }
}

// Lightweight concurrency queue so grid background scans never block UI or scroll
const MAX_CONCURRENT_SCANS = 3;
let activeScans = 0;
const scanQueue: Array<() => void> = [];

function runWithScanSlot<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeScans += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeScans = Math.max(0, activeScans - 1);
          const next = scanQueue.shift();
          if (next) next();
        });
    };

    if (activeScans < MAX_CONCURRENT_SCANS) {
      start();
    } else {
      scanQueue.push(start);
    }
  });
}

function yieldToIdle(): Promise<void> {
  return new Promise((resolve) => {
    const win =
      typeof window !== 'undefined'
        ? (window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          })
        : null;
    if (win && typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(() => resolve(), { timeout: 180 });
    } else {
      globalThis.setTimeout(resolve, 16);
    }
  });
}

/**
 * Fast, CORS-safe client-side AMOLED pure-black pixel meter.
 * Downsamples to 64x114 on an offscreen canvas and caches results in memory + localStorage.
 */
export async function analyzeAmoledBlackPixels(
  url: string,
  fallbackUrl?: string,
  options?: { priority?: 'high' | 'idle' }
): Promise<AmoledAnalysisResult | null> {
  if (!url || typeof document === 'undefined') return null;
  hydrateMetricsCache();

  const cacheKey = getMetricCacheKey(url);
  const existing = memoryMetricsCache.get(cacheKey);
  if (existing) return existing;

  const inflight = inFlightAnalysis.get(cacheKey);
  if (inflight) return inflight;

  const execute = async (): Promise<AmoledAnalysisResult | null> => {
    if (options?.priority !== 'high') {
      await yieldToIdle();
    }
    const img = await loadCorsSafeImage(url, fallbackUrl);
    if (!img) return null;
    const result = measureAmoledFromDrawable(img);
    if (result) {
      memoryMetricsCache.set(cacheKey, result);
      schedulePersistMetrics();
    }
    return result;
  };

  const promise = (
    options?.priority === 'high' ? execute() : runWithScanSlot(execute)
  ).finally(() => {
    inFlightAnalysis.delete(cacheKey);
  });

  inFlightAnalysis.set(cacheKey, promise);
  return promise;
}

/**
 * Convenience wrapper for analyzing a PinItem using its fastest reliable URL.
 */
export async function analyzePinAmoledPixels(
  pin: PinItem,
  options?: { priority?: 'high' | 'idle' }
): Promise<AmoledAnalysisResult | null> {
  if (!pin || pin.mediaType === 'video' || pin.videoUrl) return null;
  const targetUrl = pin.fallbackUrl || pin.imageUrl;
  return analyzeAmoledBlackPixels(targetUrl, pin.imageUrl, options);
}

/**
 * Samples a loaded HTMLImageElement or HTMLCanvasElement into a lightweight 64x114 ImageData
 * buffer once so Studio sliders can recalculate AMOLED % synchronously at 60fps during drags.
 */
export function sampleDrawableForStudio(
  source: HTMLImageElement | HTMLCanvasElement
): ImageData | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(source, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    return ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
  } catch {
    return null;
  }
}

/**
 * Pixel-level True-Black AMOLED Crush transform on a Canvas 2D ImageData buffer.
 * Maps dark gray pixels below the dynamic luminance threshold directly to pure #000000
 * with a Hermite smoothstep knee so highlights remain crisp without harsh banding.
 * strength: 0..1.5 (Studio 0%–100% maps to 0..1.0).
 */
export function applyOledCrushToImageData(imageData: ImageData, strength = 1): void {
  if (!Number.isFinite(strength) || strength <= 0) return;
  const data = imageData.data;
  const clampedStrength = Math.max(0.01, Math.min(1.5, strength));
  // 0.01 -> ~10 luma ceiling, 0.5 -> ~48, 1.0 -> ~88 dark gray pixels crushed cleanly to pure #000000
  const hardBlackCeiling = Math.round(10 + 78 * clampedStrength);
  const kneeCeiling = Math.min(220, hardBlackCeiling + Math.round(28 + 38 * clampedStrength));
  const kneeSpan = Math.max(1, kneeCeiling - hardBlackCeiling);
  const channelSlack = Math.round(8 + 14 * clampedStrength);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;

    if (luma <= hardBlackCeiling && maxC <= hardBlackCeiling + channelSlack) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
    } else if (luma < kneeCeiling) {
      const t = Math.max(0, Math.min(1, (luma - hardBlackCeiling) / kneeSpan));
      // Smoothstep curve for seamless dark roll-off into pure OLED black
      const factor = t * t * (3 - 2 * t);
      data[i] = Math.round(r * factor);
      data[i + 1] = Math.round(g * factor);
      data[i + 2] = Math.round(b * factor);
    }
  }
}

/**
 * Synchronously computes the live AMOLED pure-black percentage from a cached 64x114 ImageData
 * sample after applying True-Black AMOLED Crush (0–100%), brightness, contrast, and dim overlays.
 * Executes in <0.2ms for lag-free real-time Studio slider feedback.
 */
export function computeLiveAmoledFromSample(
  baseSample: ImageData,
  crushPercent: number,
  options?: { brightness?: number; contrast?: number; dim?: number }
): AmoledAnalysisResult {
  const src = baseSample.data;
  const copy = new Uint8ClampedArray(src);
  const brightness = (options?.brightness ?? 100) / 100;
  const contrast = (options?.contrast ?? 100) / 100;
  const dimFactor = 1 - Math.max(0, Math.min(100, options?.dim ?? 0)) / 100;

  // Apply brightness / contrast / dim first so crush reacts accurately to tonal edits
  if (brightness !== 1 || contrast !== 1 || dimFactor !== 1) {
    for (let i = 0; i < copy.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        let v = copy[i + c] * brightness;
        v = (v - 128) * contrast + 128;
        v = v * dimFactor;
        copy[i + c] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
      }
    }
  }

  const strength = Math.max(0, Math.min(100, crushPercent)) / 100;
  if (strength > 0) {
    const tempData = new ImageData(copy, baseSample.width, baseSample.height);
    applyOledCrushToImageData(tempData, strength);
  }

  const totalPixels = baseSample.width * baseSample.height;
  let nearBlackCount = 0;
  let pureBlackCount = 0;
  let totalOledPower = 0;

  for (let i = 0; i < copy.length; i += 4) {
    const r = copy[i];
    const g = copy[i + 1];
    const b = copy[i + 2];
    if (r <= NEAR_BLACK_CHANNEL_MAX && g <= NEAR_BLACK_CHANNEL_MAX && b <= NEAR_BLACK_CHANNEL_MAX) {
      nearBlackCount += 1;
      if (r === 0 && g === 0 && b === 0) {
        pureBlackCount += 1;
      }
    }
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    totalOledPower += 0.26 * (rn * rn) + 0.30 * (gn * gn) + 0.44 * (bn * bn);
  }

  const amoledBlackPercent = Math.round((nearBlackCount / totalPixels) * 100);
  const pureBlackPercent = Math.round((pureBlackCount / totalPixels) * 100);
  const avgOledDraw = totalOledPower / Math.max(1, totalPixels);
  const estimatedBatterySavePercent = Math.max(
    0,
    Math.min(99, Math.round((1 - avgOledDraw) * 100))
  );

  return {
    amoledBlackPercent,
    pureBlackPercent,
    estimatedBatterySavePercent,
    qualifiesAmoled: amoledBlackPercent >= AMOLED_BADGE_THRESHOLD,
    sampledAt: Date.now(),
  };
}

export interface TopHotspotAnalysis {
  hasHotspot: boolean;
  avgLuma: number;
  brightPixelRatio: number;
}

/**
 * Inspects the top 10% status-bar region of a sampled wallpaper to detect bright highlights
 * that would reduce legibility of white system status-bar clock & battery icons.
 */
export function detectTopStatusBarHotspot(
  baseSample: ImageData,
  crushPercent: number,
  options?: { brightness?: number; contrast?: number; dim?: number }
): TopHotspotAnalysis {
  const width = baseSample.width;
  const height = baseSample.height;
  const topRows = Math.max(2, Math.round(height * 0.1));
  const rowPixels = width * topRows;
  const src = baseSample.data;
  const sliceLen = rowPixels * 4;
  const copy = new Uint8ClampedArray(src.subarray(0, sliceLen));

  const brightness = (options?.brightness ?? 100) / 100;
  const contrast = (options?.contrast ?? 100) / 100;
  const dimFactor = 1 - Math.max(0, Math.min(100, options?.dim ?? 0)) / 100;

  if (brightness !== 1 || contrast !== 1 || dimFactor !== 1) {
    for (let i = 0; i < copy.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        let v = copy[i + c] * brightness;
        v = (v - 128) * contrast + 128;
        v = v * dimFactor;
        copy[i + c] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
      }
    }
  }

  const strength = Math.max(0, Math.min(100, crushPercent)) / 100;
  if (strength > 0) {
    const topData = new ImageData(copy, width, topRows);
    applyOledCrushToImageData(topData, strength);
  }

  let lumaSum = 0;
  let brightCount = 0;
  for (let i = 0; i < copy.length; i += 4) {
    const luma = 0.2126 * copy[i] + 0.7152 * copy[i + 1] + 0.0722 * copy[i + 2];
    lumaSum += luma;
    if (luma >= 168) {
      brightCount += 1;
    }
  }

  const avgLuma = lumaSum / Math.max(1, rowPixels);
  const brightPixelRatio = brightCount / Math.max(1, rowPixels);
  const hasHotspot = avgLuma >= 134 || brightPixelRatio >= 0.26;

  return {
    hasHotspot,
    avgLuma: Math.round(avgLuma),
    brightPixelRatio,
  };
}

/**
 * Renders a True-Black AMOLED crushed preview directly from an already-loaded HTMLImageElement
 * in memory (zero extra network fetches) for crisp real-time canvas previewing in Studio.
 */
export function renderCrushedPreviewFromDrawable(
  img: HTMLImageElement,
  crushPercent: number,
  maxEdge = 900
): { dataUrl: string; analysis: AmoledAnalysisResult } | null {
  if (typeof document === 'undefined' || !img.naturalWidth || !img.naturalHeight) return null;
  const strength = Math.max(0, Math.min(100, crushPercent)) / 100;
  if (strength <= 0) return null;

  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  const longest = Math.max(srcW, srcH);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  try {
    ctx.drawImage(img, 0, 0, outW, outH);
    const frame = ctx.getImageData(0, 0, outW, outH);
    applyOledCrushToImageData(frame, strength);
    ctx.putImageData(frame, 0, 0);

    const analysis = measureAmoledFromDrawable(canvas) || {
      amoledBlackPercent: 0,
      pureBlackPercent: 0,
      estimatedBatterySavePercent: 0,
      qualifiesAmoled: false,
      sampledAt: Date.now(),
    };

    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.9),
      analysis,
    };
  } catch {
    return null;
  }
}

/**
 * Generates an OLED-crushed preview canvas image + updated AMOLED pixel readout.
 * Caps preview dimension to maxEdge (default 1440px) for snappy real-time preview toggles,
 * or full native resolution when exporting (`forExport: true`).
 */
export async function renderOledCrushedWallpaper(
  imageUrl: string,
  fallbackUrl?: string,
  options?: { maxEdge?: number; forExport?: boolean; strength?: number }
): Promise<OledCrushRenderResult | null> {
  if (!imageUrl || typeof document === 'undefined') return null;

  const forExport = Boolean(options?.forExport);
  const maxEdge = forExport ? 4096 : (options?.maxEdge ?? 1440);
  const strength = options?.strength ?? 1;
  const cacheKey = `${getMetricCacheKey(imageUrl)}|${maxEdge}|${strength}`;

  if (!forExport) {
    const cached = crushedCanvasCache.get(cacheKey);
    if (cached) return cached;
  }

  const img = await loadCorsSafeImage(imageUrl, fallbackUrl);
  if (!img) return null;

  const srcW = img.naturalWidth || 1080;
  const srcH = img.naturalHeight || 1920;
  const longest = Math.max(srcW, srcH);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  try {
    ctx.drawImage(img, 0, 0, outW, outH);
    const frame = ctx.getImageData(0, 0, outW, outH);
    applyOledCrushToImageData(frame, strength);
    ctx.putImageData(frame, 0, 0);

    const analysis = measureAmoledFromDrawable(canvas) || {
      amoledBlackPercent: 0,
      pureBlackPercent: 0,
      estimatedBatterySavePercent: 0,
      qualifiesAmoled: false,
      sampledAt: Date.now(),
    };

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', forExport ? 0.96 : 0.92)
    );
    const dataUrl = forExport ? '' : canvas.toDataURL('image/jpeg', 0.92);

    const result: OledCrushRenderResult = {
      dataUrl,
      blob,
      width: outW,
      height: outH,
      analysis,
    };

    if (!forExport) {
      if (crushedCanvasCache.size > 16) {
        const firstKey = crushedCanvasCache.keys().next().value;
        if (firstKey) crushedCanvasCache.delete(firstKey);
      }
      crushedCanvasCache.set(cacheKey, result);
    }

    return result;
  } catch {
    return null;
  }
}

/**
 * Applies 1-Tap OLED Crush directly to an image Blob for clean full-resolution downloads.
 */
export async function applyOledCrushToBlob(blob: Blob, strength = 1): Promise<Blob> {
  if (typeof document === 'undefined') return blob;
  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for OLED crush'));
      el.src = bitmapUrl;
    });
    const w = img.naturalWidth || 1080;
    const h = img.naturalHeight || 1920;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return blob;
    ctx.drawImage(img, 0, 0, w, h);
    const frame = ctx.getImageData(0, 0, w, h);
    applyOledCrushToImageData(frame, strength);
    ctx.putImageData(frame, 0, 0);

    const mimeType = blob.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const rendered = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mimeType, 0.96)
    );
    return rendered || blob;
  } catch {
    return blob;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
