import JSZip from 'jszip';
import {
  DownloadFormatQuality,
  DualWallpaperPair,
  PinItem,
  SearchMode,
} from '../types/pin';
import { getUserSettings, recordDownloadHistory } from './cacheService';
import { renderHomeCompanionBlob } from './dualPairService';
import {
  bakeRemixedBlob,
  hasActiveQuickRemix,
  QuickAspectPreset,
} from './remixBakeService';
import { get736xFallbackUrl, upgradePinUrl } from './searchService';
import { DOWNLOAD_FORMAT_OPTIONS } from './themeAccentService';

export function slugifyQuery(query: string): string {
  return (
    query
      .toLowerCase()
      .trim()
      .replace(/https?:\/\/(www\.)?pinterest\.[a-z.]+\/pin\//gi, 'pin-')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'pingrab'
  );
}

/**
 * Generates meaningful filenames including title, resolution dimensions, and index
 */
export function buildPinFilename(
  queryOrTitle: string,
  index: number,
  ext = 'jpg',
  width?: number,
  height?: number
): string {
  const settings = getUserSettings();
  return buildConfiguredFilename(queryOrTitle, width, height, ext, {
    smartFilename: settings.smartFilename,
    index,
  });
}

/**
 * Formats wallpaper download filenames honoring Settings "Smart Filename"
 * (`PinGrab-[Title]-[Resolution].ext` when enabled, or concise slug when disabled).
 */
export function buildConfiguredFilename(
  rawTitle: string,
  width?: number,
  height?: number,
  ext = 'png',
  options?: {
    smartFilename?: boolean;
    suffix?: string;
    index?: number;
  }
): string {
  const smart = options?.smartFilename ?? getUserSettings().smartFilename ?? true;
  const cleanSuffix = options?.suffix ? `-${options.suffix.replace(/^-+/, '')}` : '';
  const dimsPart = width && height ? `${Math.round(width)}x${Math.round(height)}` : 'HD';

  if (smart) {
    const titlePart =
      (rawTitle || 'Wallpaper')
        .replace(/#[^\s#]+/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 42) || 'Wallpaper';
    return `PinGrab-${titlePart}-${dimsPart}${cleanSuffix}.${ext}`;
  }

  const slug = slugifyQuery(rawTitle || 'wallpaper');
  const idxPart =
    typeof options?.index === 'number' ? `-${String(options.index + 1).padStart(2, '0')}` : '';
  return `${slug}${cleanSuffix}${idxPart}.${ext}`;
}

/**
 * Transcodes an image Blob to the user's configured format (`PNG Lossless`,
 * `JPEG 95% High`, or `WebP Optimized`) via offscreen HTML5 Canvas `toBlob()`.
 */
export async function convertBlobToConfiguredFormat(
  blob: Blob,
  formatOverride?: DownloadFormatQuality
): Promise<{ blob: Blob; ext: 'png' | 'jpg' | 'webp'; label: string }> {
  const formatId = formatOverride ?? getUserSettings().downloadFormat ?? 'png-lossless';
  const spec =
    DOWNLOAD_FORMAT_OPTIONS.find((opt) => opt.id === formatId) || DOWNLOAD_FORMAT_OPTIONS[0];

  if (typeof document === 'undefined' || blob.type.startsWith('video/')) {
    return { blob, ext: spec.ext, label: spec.label };
  }

  const currentType = (blob.type || '').toLowerCase();
  if (
    (spec.mimeType === 'image/png' && currentType === 'image/png') ||
    (spec.mimeType === 'image/webp' && currentType === 'image/webp')
  ) {
    return { blob, ext: spec.ext, label: spec.label };
  }

  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = bitmapUrl;
    });
    const w = img.naturalWidth || 1080;
    const h = img.naturalHeight || 1920;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob, ext: spec.ext, label: spec.label };
    ctx.drawImage(img, 0, 0, w, h);

    const rendered = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), spec.mimeType, spec.quality)
    );
    if (!rendered) return { blob, ext: spec.ext, label: spec.label };
    return { blob: rendered, ext: spec.ext, label: spec.label };
  } catch {
    return { blob, ext: currentType.includes('png') ? 'png' : 'jpg', label: spec.label };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

async function fetchWithRetry(url: string, retries = 2): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
      if (res.status === 404 || res.status === 400) return res;
    } catch (err) {
      lastErr = err;
    }
    if (attempt < retries) {
      await new Promise((r) => window.setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network request failed');
}

export async function fetchPinBlob(
  pin: PinItem,
  filename: string,
  mode: SearchMode
): Promise<Blob> {
  const isPinimg = pin.imageUrl.includes('i.pinimg.com/');
  const highResUrl = isPinimg ? upgradePinUrl(pin.imageUrl) : pin.imageUrl;
  const fallback736Url = isPinimg
    ? get736xFallbackUrl(pin.fallbackUrl || pin.imageUrl)
    : pin.fallbackUrl;

  if (highResUrl.startsWith('data:')) {
    const res = await fetch(highResUrl);
    return await res.blob();
  }

  if (highResUrl.startsWith('/')) {
    const res = await fetch(highResUrl);
    if (!res.ok) throw new Error('Failed to load local asset');
    return await res.blob();
  }

  if (mode === 'live' && highResUrl.startsWith('https://')) {
    try {
      const proxyUrl = `/api/download?url=${encodeURIComponent(
        highResUrl
      )}&filename=${encodeURIComponent(filename)}`;
      const res = await fetchWithRetry(proxyUrl, 1);
      if (res.ok) {
        return await res.blob();
      }
    } catch {
      // Fall through to fallback proxy
    }

    if (fallback736Url && fallback736Url !== highResUrl && fallback736Url.startsWith('https://')) {
      try {
        const fallbackProxyUrl = `/api/download?url=${encodeURIComponent(
          fallback736Url
        )}&filename=${encodeURIComponent(filename)}`;
        const fallbackRes = await fetchWithRetry(fallbackProxyUrl, 1);
        if (fallbackRes.ok) {
          return await fallbackRes.blob();
        }
      } catch {
        // Fall through to direct fetch
      }
    }
  }

  const directRes = await fetchWithRetry(highResUrl, 1);
  if (directRes.ok) {
    return await directRes.blob();
  }

  if (fallback736Url && fallback736Url !== highResUrl) {
    const fallbackDirect = await fetchWithRetry(fallback736Url, 1);
    if (fallbackDirect.ok) {
      return await fallbackDirect.blob();
    }
  }

  throw new Error(`Unable to download image (HTTP ${directRes.status})`);
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

export function openUrlInNewTab(url: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export interface DirectDownloadResult {
  status: 'downloaded' | 'opened-tab';
  filename: string;
  url?: string;
}

function formatPreviewTitle(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[^a-zA-Z0-9\s-]+/g, ' ')
    .trim();
  if (!cleaned) return 'Wallpaper';
  const words = cleaned
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  const joined = words.join('-').slice(0, 42).replace(/-+$/g, '');
  return joined || 'Wallpaper';
}

function inferImageExtension(blobType: string, sourceUrl: string): 'png' | 'jpg' {
  const normalizedType = blobType.toLowerCase();
  if (normalizedType.includes('png')) return 'png';
  if (normalizedType.includes('jpeg') || normalizedType.includes('jpg')) return 'jpg';
  if (/\.png(\?.*)?$/i.test(sourceUrl)) return 'png';
  return 'jpg';
}

export function buildPreviewWallpaperFilename(
  title: string,
  width: number,
  height: number,
  ext: 'jpg' | 'png' | 'mp4' = 'jpg',
  dimPercent = 0
): string {
  const cleanTitle = formatPreviewTitle(title);
  const w = Math.max(1, Math.round(width || 1080));
  const h = Math.max(1, Math.round(height || 1920));
  const dimSuffix = dimPercent > 0 ? `-Dim${Math.round(dimPercent)}` : '';
  return `PinGrab-${cleanTitle}-${w}x${h}${dimSuffix}.${ext}`;
}

async function convertWebpBlobToJpeg(blob: Blob): Promise<Blob> {
  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode WebP image'));
      el.src = bitmapUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 1080;
    canvas.height = img.naturalHeight || 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const converted = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95)
    );
    return converted || blob;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

async function tryFetchMediaBlob(url: string, expectVideo: boolean): Promise<Blob | null> {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      return null;
    }
    if (expectVideo && contentType && !contentType.startsWith('video/') && !contentType.includes('octet-stream')) {
      return null;
    }
    if (!expectVideo && contentType && !contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
      return null;
    }
    const blob = await res.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

/**
 * Directly downloads the full-resolution wallpaper from the preview screen as a Blob
 * (`PinGrab-[Title]-[Resolution].jpg` or `.png`), revoking the temporary object URL afterward.
 * Supports OLED crush processing, Home Wall companion rendering, and clean new-tab CORS fallback.
 */
export async function downloadPreviewWallpaper(
  pin: PinItem,
  options?: {
    width?: number;
    height?: number;
    dimPercent?: number;
    vignettePercent?: number;
    blurPx?: number;
    grainPercent?: number;
    aspectPreset?: QuickAspectPreset;
    oledCrush?: boolean;
    dualWallRole?: 'lock' | 'home';
    dualPair?: DualWallpaperPair | null;
  }
): Promise<DirectDownloadResult> {
  const isVideo = Boolean(pin.mediaType === 'video' || pin.videoUrl);
  const clampedDim = Math.max(0, Math.min(70, options?.dimPercent ?? 0));
  const clampedVignette = Math.max(0, Math.min(70, options?.vignettePercent ?? 0));
  const clampedBlur = Math.max(0, Math.min(24, options?.blurPx ?? 0));
  const clampedGrain = Math.max(0, Math.min(50, options?.grainPercent ?? 0));
  const aspectPreset = options?.aspectPreset ?? 'original';
  const oledCrush = Boolean(options?.oledCrush && !isVideo);
  const isHomeCompanion = Boolean(
    !isVideo && options?.dualWallRole === 'home' && options?.dualPair
  );
  let width = options?.width || pin.width || 1080;
  let height = options?.height || pin.height || 1920;
  const baseTitle = isHomeCompanion
    ? options?.dualPair?.homeWallpaper.title || `${pin.title} Home`
    : pin.title && pin.title.trim().length > 1
      ? pin.title
      : 'Wallpaper';
  const titleSeed = oledCrush ? `${baseTitle} OLED` : baseTitle;

  const remixOpts = {
    blurPx: clampedBlur,
    dimPercent: clampedDim,
    vignettePercent: clampedVignette,
    grainPercent: clampedGrain,
    aspectPreset,
    oledCrush,
  };

  // Synthesized / matched Home Wall companion download
  if (isHomeCompanion && options?.dualPair) {
    let homeBlob = await renderHomeCompanionBlob(pin, options.dualPair, {
      width,
      height,
      dimPercent: 0,
      oledCrush: false,
    });
    if (homeBlob) {
      if (hasActiveQuickRemix(remixOpts)) {
        const baked = await bakeRemixedBlob(homeBlob, remixOpts);
        homeBlob = baked.blob;
        width = baked.width;
        height = baked.height;
      }
      const homeFilename = buildPreviewWallpaperFilename(
        titleSeed,
        width,
        height,
        'jpg',
        clampedDim
      );
      triggerBlobDownload(homeBlob, homeFilename);
      recordDownloadHistory(
        pin,
        homeFilename,
        `Home Wall · ${width}×${height}${oledCrush ? ' · OLED' : ''}`
      );
      return { status: 'downloaded', filename: homeFilename };
    }
  }

  const rawPrimaryUrl = isVideo
    ? pin.videoUrl || pin.imageUrl || pin.fallbackUrl
    : pin.imageUrl || pin.fallbackUrl;
  const isPinimg = !isVideo && rawPrimaryUrl.includes('i.pinimg.com/');
  const highResUrl = isPinimg ? upgradePinUrl(rawPrimaryUrl) : rawPrimaryUrl;
  const fallbackUrl = isVideo
    ? pin.fallbackUrl
    : isPinimg
      ? get736xFallbackUrl(pin.fallbackUrl || rawPrimaryUrl)
      : pin.fallbackUrl;

  const initialExt: 'jpg' | 'png' | 'mp4' = isVideo
    ? 'mp4'
    : inferImageExtension('', highResUrl);
  const provisionalName = buildPreviewWallpaperFilename(
    titleSeed,
    width,
    height,
    initialExt,
    isVideo ? 0 : clampedDim
  );

  let rawBlob: Blob | null = null;

  if (highResUrl.startsWith('data:') || highResUrl.startsWith('blob:') || highResUrl.startsWith('/')) {
    rawBlob = await tryFetchMediaBlob(highResUrl, isVideo);
  } else if (highResUrl.startsWith('https://')) {
    const proxyUrl = `/api/download?url=${encodeURIComponent(highResUrl)}&filename=${encodeURIComponent(provisionalName)}`;
    rawBlob = await tryFetchMediaBlob(proxyUrl, isVideo);

    if (!rawBlob) {
      rawBlob = await tryFetchMediaBlob(highResUrl, isVideo);
    }

    if (!rawBlob && fallbackUrl && fallbackUrl !== highResUrl && fallbackUrl.startsWith('https://')) {
      const fallbackProxyUrl = `/api/download?url=${encodeURIComponent(fallbackUrl)}&filename=${encodeURIComponent(provisionalName)}`;
      rawBlob =
        (await tryFetchMediaBlob(fallbackProxyUrl, isVideo)) ||
        (await tryFetchMediaBlob(fallbackUrl, isVideo));
    }
  }

  if (!rawBlob) {
    const safeTargetUrl = highResUrl || fallbackUrl;
    if (safeTargetUrl && /^https?:\/\//i.test(safeTargetUrl)) {
      openUrlInNewTab(safeTargetUrl);
      return {
        status: 'opened-tab',
        filename: provisionalName,
        url: safeTargetUrl,
      };
    }
    throw new Error('Unable to fetch wallpaper file');
  }

  let finalBlob = rawBlob;
  let finalExt: 'jpg' | 'png' | 'webp' | 'mp4' = isVideo
    ? 'mp4'
    : inferImageExtension(rawBlob.type, highResUrl);

  if (!isVideo) {
    if (hasActiveQuickRemix(remixOpts)) {
      const baked = await bakeRemixedBlob(finalBlob, remixOpts);
      finalBlob = baked.blob;
      width = baked.width;
      height = baked.height;
    }
    const converted = await convertBlobToConfiguredFormat(finalBlob);
    finalBlob = converted.blob;
    finalExt = converted.ext;
  }

  const userSettings = getUserSettings();
  const finalFilename = isVideo
    ? buildPreviewWallpaperFilename(titleSeed, width, height, 'mp4', 0)
    : buildConfiguredFilename(titleSeed, width, height, finalExt, {
        smartFilename: userSettings.smartFilename,
        suffix: clampedDim > 0 ? `dim${clampedDim}` : undefined,
      });

  triggerBlobDownload(finalBlob, finalFilename);
  recordDownloadHistory(
    pin,
    finalFilename,
    isVideo
      ? `${width}×${height} Video`
      : `${width}×${height} ${finalExt.toUpperCase()}${oledCrush ? ' · OLED' : ''}${clampedBlur > 0 ? ` · ${clampedBlur}px Blur` : ''}${clampedDim > 0 ? ` · ${clampedDim}% Dim` : ''}`
  );

  return {
    status: 'downloaded',
    filename: finalFilename,
  };
}

export interface DualPairDownloadResult {
  status: 'zip' | 'separate' | 'opened-tab';
  filename: string;
  filesCount: number;
}

/**
 * Downloads both Lock Screen and matching Home Screen wallpapers together as a client-side `.zip`
 * bundle via JSZip, with clean fallback to two individual file downloads if ZIP creation fails.
 */
export async function downloadDualWallpaperPair(
  pin: PinItem,
  dualPair: DualWallpaperPair,
  options?: {
    width?: number;
    height?: number;
    dimPercent?: number;
    vignettePercent?: number;
    blurPx?: number;
    grainPercent?: number;
    aspectPreset?: QuickAspectPreset;
    oledCrush?: boolean;
  }
): Promise<DualPairDownloadResult> {
  let width = options?.width || pin.width || 1080;
  let height = options?.height || pin.height || 1920;
  const clampedDim = Math.max(0, Math.min(70, options?.dimPercent ?? 0));
  const oledCrush = Boolean(options?.oledCrush);
  const remixOpts = {
    blurPx: Math.max(0, Math.min(24, options?.blurPx ?? 0)),
    dimPercent: clampedDim,
    vignettePercent: Math.max(0, Math.min(70, options?.vignettePercent ?? 0)),
    grainPercent: Math.max(0, Math.min(50, options?.grainPercent ?? 0)),
    aspectPreset: options?.aspectPreset ?? 'original',
    oledCrush,
  };

  // 1. Fetch primary Lock Screen blob
  const rawPrimaryUrl = pin.imageUrl || pin.fallbackUrl;
  const isPinimg = rawPrimaryUrl.includes('i.pinimg.com/');
  const highResUrl = isPinimg ? upgradePinUrl(rawPrimaryUrl) : rawPrimaryUrl;

  let lockBlob: Blob | null = null;
  if (highResUrl.startsWith('data:') || highResUrl.startsWith('blob:') || highResUrl.startsWith('/')) {
    lockBlob = await tryFetchMediaBlob(highResUrl, false);
  } else if (highResUrl.startsWith('https://')) {
    const proxyUrl = `/api/download?url=${encodeURIComponent(highResUrl)}&filename=lock.jpg`;
    lockBlob =
      (await tryFetchMediaBlob(proxyUrl, false)) ||
      (await tryFetchMediaBlob(highResUrl, false));
  }

  if (!lockBlob) {
    if (highResUrl && /^https?:\/\//i.test(highResUrl)) {
      openUrlInNewTab(highResUrl);
      return {
        status: 'opened-tab',
        filename: `${formatPreviewTitle(dualPair.pairName)}.jpg`,
        filesCount: 1,
      };
    }
    throw new Error('Unable to fetch Lock Screen wallpaper for dual pair');
  }

  if (hasActiveQuickRemix(remixOpts)) {
    const bakedLock = await bakeRemixedBlob(lockBlob, remixOpts);
    lockBlob = bakedLock.blob;
    width = bakedLock.width;
    height = bakedLock.height;
  } else if (lockBlob.type.toLowerCase().includes('webp')) {
    lockBlob = await convertWebpBlobToJpeg(lockBlob);
  }

  const lockExt = inferImageExtension(lockBlob.type, highResUrl);
  const lockFilename = `01-Lock-${buildPreviewWallpaperFilename(
    oledCrush ? `${dualPair.pairName} OLED` : dualPair.pairName,
    width,
    height,
    lockExt,
    clampedDim
  )}`;

  // 2. Render matching softened Home Screen companion blob
  let homeBlob = await renderHomeCompanionBlob(pin, dualPair, {
    width,
    height,
    dimPercent: 0,
    oledCrush: false,
  });
  if (homeBlob && hasActiveQuickRemix(remixOpts)) {
    const bakedHome = await bakeRemixedBlob(homeBlob, remixOpts);
    homeBlob = bakedHome.blob;
  }
  const homeFilename = `02-Home-${buildPreviewWallpaperFilename(
    oledCrush ? `${dualPair.pairName} OLED` : dualPair.pairName,
    width,
    height,
    'jpg',
    clampedDim
  )}`;

  // 3. Bundle into a single client-side ZIP using JSZip (fallback to separate downloads if ZIP fails)
  const zipFilename = `PinGrab-${formatPreviewTitle(dualPair.pairName)}-DualPair${oledCrush ? '-OLED' : ''}.zip`;
  try {
    const zip = new JSZip();
    zip.file(lockFilename, lockBlob);
    if (homeBlob) {
      zip.file(homeFilename, homeBlob);
    }
    const zipBlob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 5 },
    });
    triggerBlobDownload(zipBlob, zipFilename);
    recordDownloadHistory(
      pin,
      zipFilename,
      `Dual Pair ZIP${oledCrush ? ' · OLED' : ''}`
    );
    return {
      status: 'zip',
      filename: zipFilename,
      filesCount: homeBlob ? 2 : 1,
    };
  } catch {
    // Clean individual file fallback
    triggerBlobDownload(lockBlob, lockFilename);
    if (homeBlob) {
      window.setTimeout(() => {
        triggerBlobDownload(homeBlob, homeFilename);
      }, 320);
    }
    recordDownloadHistory(
      pin,
      lockFilename,
      `Dual Pair (2 Files)${oledCrush ? ' · OLED' : ''}`
    );
    return {
      status: 'separate',
      filename: lockFilename,
      filesCount: homeBlob ? 2 : 1,
    };
  }
}

export async function applyDimmingToBlob(
  blob: Blob,
  dimPercent: number
): Promise<Blob> {
  const clamped = Math.max(0, Math.min(80, dimPercent));
  if (clamped <= 0) return blob;

  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for dimming'));
      el.src = bitmapUrl;
    });

    const w = img.naturalWidth || 1080;
    const h = img.naturalHeight || 1920;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;

    ctx.drawImage(img, 0, 0, w, h);
    ctx.fillStyle = `rgba(0, 0, 0, ${clamped / 100})`;
    ctx.fillRect(0, 0, w, h);

    const mimeType = blob.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const rendered = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mimeType, 0.95)
    );
    return rendered || blob;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function downloadSinglePin(
  pin: PinItem,
  index: number,
  query: string,
  mode: SearchMode,
  dimPercent = 0
): Promise<string> {
  const clampedDim = Math.max(0, Math.min(80, dimPercent));
  const nameSeed = pin.title && pin.title.length > 3 ? pin.title : query;
  const userSettings = getUserSettings();
  const rawBlob = await fetchPinBlob(
    pin,
    buildPinFilename(nameSeed, index, 'jpg', pin.width, pin.height),
    mode
  );
  const dimmedBlob = clampedDim > 0 ? await applyDimmingToBlob(rawBlob, clampedDim) : rawBlob;
  const converted = await convertBlobToConfiguredFormat(dimmedBlob, userSettings.downloadFormat);

  const filename = buildConfiguredFilename(nameSeed, pin.width, pin.height, converted.ext, {
    smartFilename: userSettings.smartFilename,
    suffix: clampedDim > 0 ? `dim${clampedDim}` : undefined,
    index,
  });

  triggerBlobDownload(converted.blob, filename);
  recordDownloadHistory(
    pin,
    filename,
    `${pin.width}×${pin.height} ${converted.label}${clampedDim > 0 ? ` · ${clampedDim}% Dim` : ''}`
  );
  return filename;
}

export async function downloadBatchZip(
  pins: PinItem[],
  query: string,
  mode: SearchMode,
  onProgress?: (completed: number, total: number, failedCount: number) => void,
  zipFilename = 'PinGrab-Pack.zip'
): Promise<{ succeeded: number; failed: number }> {
  const zip = new JSZip();
  const folderName = slugifyQuery(query);
  const folder = zip.folder(folderName) || zip;

  let completed = 0;
  let succeeded = 0;
  let failed = 0;
  const total = pins.length;
  const usedFilenames = new Set<string>();
  onProgress?.(0, total, 0);

  for (let i = 0; i < pins.length; i++) {
    const pin = pins[i];
    const nameSeed = pin.title && pin.title.length > 3 ? pin.title : query;
    let filename = buildPinFilename(nameSeed, i, 'jpg', pin.width, pin.height);
    if (usedFilenames.has(filename)) {
      filename = `pingrab-${slugifyQuery(nameSeed)}-${pin.id}-${i + 1}.jpg`;
    }
    usedFilenames.add(filename);

    try {
      const blob = await fetchPinBlob(pin, filename, mode);
      folder.file(filename, blob);
      recordDownloadHistory(pin, filename, 'Batch ZIP');
      succeeded += 1;
    } catch {
      failed += 1;
    } finally {
      completed += 1;
      onProgress?.(completed, total, failed);
    }
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  triggerBlobDownload(zipBlob, zipFilename);
  return { succeeded, failed };
}

/**
 * Exports a center-cropped 9:16 (1080x1920 FHD) mobile lockscreen wallpaper with optional dark dimming (0-80%)
 */
export async function downloadCropped916Wallpaper(
  pin: PinItem,
  query: string,
  index: number,
  mode: SearchMode,
  dimPercent = 0
): Promise<string> {
  const clampedDim = Math.max(0, Math.min(80, dimPercent));
  const nameSeed = pin.title && pin.title.length > 3 ? pin.title : query;
  const dimSuffix = clampedDim > 0 ? `-dim${clampedDim}` : '';
  const filename = `pingrab-${slugifyQuery(nameSeed)}-1080x1920-9x16${dimSuffix}-${String(
    index + 1
  ).padStart(2, '0')}.jpg`;
  const rawBlob = await fetchPinBlob(pin, filename, mode);
  const bitmapUrl = URL.createObjectURL(rawBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode wallpaper image'));
      el.src = bitmapUrl;
    });

    const targetW = 1080;
    const targetH = 1920;
    const targetRatio = targetW / targetH;
    const srcW = img.naturalWidth || pin.width || 1080;
    const srcH = img.naturalHeight || pin.height || 1920;
    const srcRatio = srcW / srcH;

    let cropW = srcW;
    let cropH = srcH;
    let cropX = 0;
    let cropY = 0;

    if (srcRatio > targetRatio) {
      cropW = srcH * targetRatio;
      cropX = (srcW - cropW) / 2;
    } else {
      cropH = srcW / targetRatio;
      cropY = (srcH - cropH) / 2;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      triggerBlobDownload(rawBlob, filename);
      recordDownloadHistory(pin, filename, '9:16 Lockscreen');
      return filename;
    }

    ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);

    if (clampedDim > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${clampedDim / 100})`;
      ctx.fillRect(0, 0, targetW, targetH);
    }

    const croppedBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95)
    );

    triggerBlobDownload(croppedBlob || rawBlob, filename);
    recordDownloadHistory(
      pin,
      filename,
      `9:16 Crop (1080×1920${clampedDim > 0 ? ` · ${clampedDim}% Dim` : ''})`
    );
    return filename;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Estimates the compressed byte footprint of a single pin inside a PinGrab ZIP archive.
 * Uses exact decoded length for inline data URLs and resolution/format-aware heuristics
 * for remote high-resolution wallpapers and video loops so UI counters update instantly
 * without triggering network HEAD requests.
 */
export function estimatePinZipBytes(pin: PinItem): number {
  const ZIP_ENTRY_OVERHEAD_BYTES = 128;
  const DEFLATE_MEDIA_FACTOR = 0.985;

  const url = (pin.imageUrl || pin.fallbackUrl || '').trim();

  if (url.startsWith('data:')) {
    const commaIdx = url.indexOf(',');
    if (commaIdx > 0) {
      const header = url.slice(0, commaIdx).toLowerCase();
      const payload = url.slice(commaIdx + 1);
      if (header.includes(';base64')) {
        const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
        const decodedBytes = Math.max(1024, Math.floor((payload.length * 3) / 4) - padding);
        return Math.round(decodedBytes * DEFLATE_MEDIA_FACTOR) + ZIP_ENTRY_OVERHEAD_BYTES;
      }
      return Math.max(1024, payload.length) + ZIP_ENTRY_OVERHEAD_BYTES;
    }
  }

  if (pin.mediaType === 'video' || Boolean(pin.videoUrl)) {
    return Math.round(3_400_000 * DEFLATE_MEDIA_FACTOR) + ZIP_ENTRY_OVERHEAD_BYTES;
  }

  const width = pin.width && pin.width > 0 ? pin.width : 1080;
  const height = pin.height && pin.height > 0 ? pin.height : 1920;
  const pixels = width * height;

  const lowerUrl = url.toLowerCase();
  let bytesPerPixel = 0.27; // High-quality JPEG default
  if (lowerUrl.includes('.png') || lowerUrl.includes('fm=png') || lowerUrl.includes('format=png')) {
    bytesPerPixel = 0.54;
  } else if (
    lowerUrl.includes('.webp') ||
    lowerUrl.includes('fm=webp') ||
    lowerUrl.includes('format=webp')
  ) {
    bytesPerPixel = 0.19;
  }

  const highQualityBoost =
    lowerUrl.includes('/originals/') || lowerUrl.includes('q=95') || lowerUrl.includes('q=100')
      ? 1.12
      : 1;

  const rawEstimatedBytes = Math.min(
    14_000_000,
    Math.max(140_000, Math.round(pixels * bytesPerPixel * highQualityBoost))
  );

  return Math.round(rawEstimatedBytes * DEFLATE_MEDIA_FACTOR) + ZIP_ENTRY_OVERHEAD_BYTES;
}

/**
 * Estimates total final ZIP size in bytes for an array of selected pins.
 */
export function estimatePinsZipSizeBytes(pins: PinItem[]): number {
  if (!pins.length) return 0;
  const ZIP_EOCD_BYTES = 22;
  let total = ZIP_EOCD_BYTES;
  for (const pin of pins) {
    total += estimatePinZipBytes(pin);
  }
  return total;
}

/**
 * Formats an estimated ZIP byte total into a crisp megabyte string (e.g. "4.6 MB").
 */
export function formatEstimatedZipMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return '<0.1 MB';
  if (mb >= 100) return `${Math.round(mb)} MB`;
  return `${mb.toFixed(1)} MB`;
}

