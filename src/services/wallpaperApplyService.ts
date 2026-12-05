import { PinItem } from '../types/pin';
import {
  isNativeAndroidWallpaperAvailable,
  isNativePlatform,
  NativeWallpaperTarget,
  PinGrabWallpaper,
  renderWallpaperToBase64Png,
} from '../plugins/wallpaper';
import { slugifyQuery, triggerBlobDownload } from './downloadService';

export function toCorsCleanProxyUrl(url: string): string {
  if (!url) return '';
  if (
    url.startsWith('/') ||
    url.startsWith('data:') ||
    url.startsWith('blob:') ||
    url.startsWith(window.location.origin)
  ) {
    return url;
  }
  return `/api/download?url=${encodeURIComponent(url)}&inline=1`;
}

export type WallpaperTarget = 'lockscreen' | 'homescreen' | 'both';

export function toNativeWallpaperTarget(target: WallpaperTarget): NativeWallpaperTarget {
  if (target === 'homescreen') return 'home';
  if (target === 'lockscreen') return 'lock';
  return 'both';
}

export type WallpaperApplyMethod =
  | 'native-bridge'
  | 'os-share-sheet'
  | 'saved-to-device'
  | 'clipboard'
  | 'in-app-active';

export interface ActiveWallpaperEntry {
  pin: PinItem;
  target: WallpaperTarget;
  dimPercent: number;
  appliedAt: number;
  method: WallpaperApplyMethod;
}

export interface ActiveWallpapersState {
  lockscreen: ActiveWallpaperEntry | null;
  homescreen: ActiveWallpaperEntry | null;
}

export interface ApplyWallpaperResult {
  ok: boolean;
  cancelled?: boolean;
  needsGestureTap?: boolean;
  method: WallpaperApplyMethod;
  message: string;
  file?: File;
  blob?: Blob;
}

export interface DeviceScreenSpec {
  width: number;
  height: number;
  isMobile: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  canNativeShareFiles: boolean;
  isEmbeddedFrame: boolean;
}

export interface PlatformWallpaperStep {
  step: number;
  title: string;
  detail: string;
}

export interface PlatformWallpaperGuide {
  platformName: string;
  summary: string;
  steps: PlatformWallpaperStep[];
  supportsDirectWebApi: boolean;
}

interface NativeWallpaperWindow extends Window {
  AndroidWallpaper?: {
    setWallpaper?: (dataUrlOrUrl: string, target: WallpaperTarget) => boolean | Promise<boolean>;
  };
  Capacitor?: {
    Plugins?: {
      Wallpaper?: {
        setWallpaper?: (options: {
          base64: string;
          target: WallpaperTarget;
        }) => Promise<void>;
      };
    };
  };
}

interface ExperimentalWallpaperNavigator extends Navigator {
  wallpaper?: {
    setWallpaper?: (options: {
      blob: Blob;
      target?: WallpaperTarget;
    }) => Promise<void>;
  };
}

const ACTIVE_WALLPAPERS_STORAGE_KEY = 'pingrab_active_wallpapers_v1';
const ACTIVE_WALLPAPERS_EVENT = 'pingrab:active-wallpapers-change';

// In-memory LRU cache + in-flight deduplication so navigator.share() fires synchronously on tap
const PREPARED_FILE_CACHE = new Map<string, { file: File; blob: Blob; width: number; height: number }>();
const IN_FLIGHT_PREPARES = new Map<string, Promise<{ file: File; blob: Blob; width: number; height: number }>>();
const MAX_PREPARED_CACHE = 10;

export function getDeviceScreenSpec(): DeviceScreenSpec {
  if (typeof window === 'undefined') {
    return {
      width: 1290,
      height: 2796,
      isMobile: false,
      isIOS: false,
      isAndroid: false,
      canNativeShareFiles: false,
      isEmbeddedFrame: false,
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile =
    isIOS || isAndroid || /Mobile|Tablet|Silk|Kindle/i.test(ua) || window.innerWidth <= 900;

  const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 2));
  const rawW = Math.round((window.screen.width || window.innerWidth || 390) * dpr);
  const rawH = Math.round((window.screen.height || window.innerHeight || 844) * dpr);

  // Use crisp mobile screen resolution clamped cleanly to keep mobile encode fast (<150ms) and compatible
  const isPortrait = rawH >= rawW;
  const width =
    isMobile && isPortrait && rawW >= 640
      ? Math.min(1440, rawW)
      : isPortrait
        ? Math.min(1440, Math.max(1080, rawW))
        : 1290;
  const height =
    isMobile && isPortrait && rawH >= 1136
      ? Math.min(3120, rawH)
      : isPortrait
        ? Math.min(3120, Math.max(1920, rawH))
        : 2796;

  let canNativeShareFiles = false;
  try {
    if (
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      typeof File !== 'undefined'
    ) {
      const probe = new File([new Uint8Array([255, 216, 255, 217])], 'probe.jpg', {
        type: 'image/jpeg',
      });
      canNativeShareFiles = navigator.canShare({ files: [probe] });
    }
  } catch {
    canNativeShareFiles = false;
  }

  let isEmbeddedFrame = false;
  try {
    isEmbeddedFrame = window.self !== window.top;
  } catch {
    isEmbeddedFrame = true;
  }

  return { width, height, isMobile, isIOS, isAndroid, canNativeShareFiles, isEmbeddedFrame };
}

export function getActiveWallpapers(): ActiveWallpapersState {
  if (typeof window === 'undefined') {
    return { lockscreen: null, homescreen: null };
  }
  try {
    const raw = window.localStorage.getItem(ACTIVE_WALLPAPERS_STORAGE_KEY);
    if (!raw) return { lockscreen: null, homescreen: null };
    const parsed = JSON.parse(raw) as Partial<ActiveWallpapersState>;
    return {
      lockscreen: parsed.lockscreen?.pin?.id ? parsed.lockscreen : null,
      homescreen: parsed.homescreen?.pin?.id ? parsed.homescreen : null,
    };
  } catch {
    return { lockscreen: null, homescreen: null };
  }
}

function emitActiveWallpapersChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ACTIVE_WALLPAPERS_EVENT));
  }
}

export function saveActiveWallpaper(
  pin: PinItem,
  target: WallpaperTarget,
  dimPercent: number,
  method: WallpaperApplyMethod
): ActiveWallpapersState {
  const current = getActiveWallpapers();
  const entry: ActiveWallpaperEntry = {
    pin,
    target,
    dimPercent: Math.max(0, Math.min(80, Math.round(dimPercent))),
    appliedAt: Date.now(),
    method,
  };

  const next: ActiveWallpapersState = {
    lockscreen: target === 'lockscreen' || target === 'both' ? entry : current.lockscreen,
    homescreen: target === 'homescreen' || target === 'both' ? entry : current.homescreen,
  };

  try {
    window.localStorage.setItem(ACTIVE_WALLPAPERS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }

  emitActiveWallpapersChange();
  return next;
}

export function clearActiveWallpaper(target: WallpaperTarget): ActiveWallpapersState {
  const current = getActiveWallpapers();
  const next: ActiveWallpapersState = {
    lockscreen: target === 'lockscreen' || target === 'both' ? null : current.lockscreen,
    homescreen: target === 'homescreen' || target === 'both' ? null : current.homescreen,
  };
  try {
    window.localStorage.setItem(ACTIVE_WALLPAPERS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  emitActiveWallpapersChange();
  return next;
}

export function subscribeActiveWallpapers(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onEvent = () => listener();
  window.addEventListener(ACTIVE_WALLPAPERS_EVENT, onEvent);
  window.addEventListener('storage', onEvent);
  return () => {
    window.removeEventListener(ACTIVE_WALLPAPERS_EVENT, onEvent);
    window.removeEventListener('storage', onEvent);
  };
}

async function fetchImageBlob(src: string): Promise<Blob> {
  const res = await fetch(src, { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`Image fetch failed (${res.status})`);
  }
  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    throw new Error('Empty image payload');
  }
  return blob;
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Image decode failed'));
    };
    img.src = objectUrl;
  });
}

function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode blob'));
    reader.readAsDataURL(blob);
  });
}

export function getPreparedWallpaperCacheKey(
  pinId: string,
  dimPercent: number,
  width: number,
  height: number
): string {
  return `${pinId}:${Math.round(dimPercent)}:${width}x${height}`;
}

export function getCachedPreparedWallpaper(
  pinId: string,
  dimPercent: number,
  width: number,
  height: number
): { file: File; blob: Blob; width: number; height: number } | null {
  return PREPARED_FILE_CACHE.get(getPreparedWallpaperCacheKey(pinId, dimPercent, width, height)) || null;
}

/**
 * Prepares a crisp, device-screen-fitted JPEG File in memory so "Set as Wallpaper"
 * can invoke the native OS wallpaper/share sheet immediately with fast encoding and full mobile compatibility.
 */
export async function prepareScreenFittedWallpaperFile(
  pin: PinItem,
  options?: {
    dimPercent?: number;
    customBlob?: Blob | null;
    outputWidth?: number;
    outputHeight?: number;
    filenamePrefix?: string;
  }
): Promise<{ file: File; blob: Blob; width: number; height: number }> {
  const spec = getDeviceScreenSpec();
  const width = options?.outputWidth || spec.width;
  const height = options?.outputHeight || spec.height;
  const dimPercent = Math.max(0, Math.min(80, Math.round(options?.dimPercent || 0)));
  const slug = slugifyQuery(pin.title || 'wallpaper');
  const prefix = options?.filenamePrefix || 'pingrab-wallpaper';

  if (options?.customBlob) {
    const isPng = options.customBlob.type === 'image/png';
    const ext = isPng ? 'png' : 'jpg';
    const filename = `${prefix}-${width}x${height}-${slug}.${ext}`;
    const file = new File([options.customBlob], filename, {
      type: options.customBlob.type || 'image/jpeg',
    });
    return { file, blob: options.customBlob, width, height };
  }

  const cacheKey = getPreparedWallpaperCacheKey(pin.id, dimPercent, width, height);
  const existing = PREPARED_FILE_CACHE.get(cacheKey);
  if (existing) return existing;

  const inflight = IN_FLIGHT_PREPARES.get(cacheKey);
  if (inflight) return inflight;

  const task = (async () => {
    const candidateUrls = [
      toCorsCleanProxyUrl(pin.imageUrl || pin.fallbackUrl),
      pin.fallbackUrl && pin.fallbackUrl !== pin.imageUrl
        ? toCorsCleanProxyUrl(pin.fallbackUrl)
        : '',
      pin.imageUrl && pin.imageUrl.startsWith('https://') ? pin.imageUrl : '',
      pin.fallbackUrl &&
      pin.fallbackUrl !== pin.imageUrl &&
      pin.fallbackUrl.startsWith('https://')
        ? pin.fallbackUrl
        : '',
    ].filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx);

    let sourceBlob: Blob | null = null;
    for (const candidate of candidateUrls) {
      try {
        sourceBlob = await fetchImageBlob(candidate);
        break;
      } catch {
        // Try next candidate URL
      }
    }
    if (!sourceBlob) {
      throw new Error('Unable to load high-res wallpaper image');
    }

    try {
      let drawSource: CanvasImageSource;
      let nw = width;
      let nh = height;
      let bitmapToClose: ImageBitmap | null = null;

      if (typeof createImageBitmap === 'function') {
        try {
          const bmp = await createImageBitmap(sourceBlob);
          bitmapToClose = bmp;
          drawSource = bmp;
          nw = bmp.width || width;
          nh = bmp.height || height;
        } catch {
          const img = await loadImageFromBlob(sourceBlob);
          drawSource = img;
          nw = img.naturalWidth || width;
          nh = img.naturalHeight || height;
        }
      } else {
        const img = await loadImageFromBlob(sourceBlob);
        drawSource = img;
        nw = img.naturalWidth || width;
        nh = img.naturalHeight || height;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const scale = Math.max(width / nw, height / nh);
      const drawW = nw * scale;
      const drawH = nh * scale;
      const dx = (width - drawW) / 2;
      const dy = (height - drawH) / 2;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(drawSource, dx, dy, drawW, drawH);

      if (bitmapToClose && typeof bitmapToClose.close === 'function') {
        bitmapToClose.close();
      }

      if (dimPercent > 0) {
        ctx.fillStyle = `rgba(0, 0, 0, ${dimPercent / 100})`;
        ctx.fillRect(0, 0, width, height);
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode wallpaper'))),
          'image/jpeg',
          0.94
        );
      });

      const filename = `${prefix}-${width}x${height}-${slug}.jpg`;
      const file = new File([blob], filename, { type: 'image/jpeg' });
      const entry = { file, blob, width, height };

      if (PREPARED_FILE_CACHE.size >= MAX_PREPARED_CACHE) {
        const oldestKey = PREPARED_FILE_CACHE.keys().next().value;
        if (oldestKey) PREPARED_FILE_CACHE.delete(oldestKey);
      }
      PREPARED_FILE_CACHE.set(cacheKey, entry);
      return entry;
    } catch {
      // Safe fallback to original fetched image blob if canvas resize fails
      const ext = sourceBlob.type.includes('png') ? 'png' : 'jpg';
      const mime = sourceBlob.type.startsWith('image/') ? sourceBlob.type : 'image/jpeg';
      const filename = `${prefix}-${slug}.${ext}`;
      const file = new File([sourceBlob], filename, { type: mime });
      const entry = { file, blob: sourceBlob, width, height };
      PREPARED_FILE_CACHE.set(cacheKey, entry);
      return entry;
    }
  })();

  IN_FLIGHT_PREPARES.set(cacheKey, task);
  try {
    return await task;
  } finally {
    IN_FLIGHT_PREPARES.delete(cacheKey);
  }
}

export function getPlatformWallpaperInstructions(
  spec: DeviceScreenSpec,
  target: WallpaperTarget = 'both'
): PlatformWallpaperGuide {
  const targetText =
    target === 'lockscreen'
      ? 'Lock Screen'
      : target === 'homescreen'
        ? 'Home Screen'
        : 'Home & Lock Screens';

  const nav =
    typeof navigator !== 'undefined' ? (navigator as ExperimentalWallpaperNavigator) : null;
  const supportsDirectWebApi = Boolean(nav?.wallpaper?.setWallpaper);

  if (spec.isIOS) {
    return {
      platformName: 'iPhone / iPad',
      summary: `Open the downloaded wallpaper in Photos or the Share Sheet to set your ${targetText}.`,
      supportsDirectWebApi,
      steps: [
        {
          step: 1,
          title: 'Open in Photos or Share Sheet',
          detail: 'Tap the downloaded wallpaper in Safari Downloads (or tap Share Sheet below) and save to Photos.',
        },
        {
          step: 2,
          title: 'Tap "Use as Wallpaper"',
          detail: `Tap the Share icon, select "Use as Wallpaper", and confirm for ${targetText}.`,
        },
      ],
    };
  }

  if (spec.isAndroid) {
    return {
      platformName: 'Android Browser',
      summary: `Apply your saved high-res wallpaper from Gallery, Photos, or the Share Sheet.`,
      supportsDirectWebApi,
      steps: [
        {
          step: 1,
          title: 'Open from Gallery or Downloads',
          detail: 'Open the downloaded wallpaper in Google Photos, Gallery, or tap Share Sheet below.',
        },
        {
          step: 2,
          title: 'Tap "Set as wallpaper"',
          detail: `Tap the ⋮ menu (or "Use as"), choose "Set as wallpaper", and select ${targetText}.`,
        },
      ],
    };
  }

  const isMac =
    typeof navigator !== 'undefined' && /Mac|Darwin/i.test(navigator.platform || navigator.userAgent);

  return {
    platformName: isMac ? 'macOS' : 'Desktop',
    summary: `Apply the downloaded high-res wallpaper from your system settings or transfer it to your phone.`,
    supportsDirectWebApi,
    steps: [
      {
        step: 1,
        title: isMac ? 'Open in Finder' : 'Open Downloads',
        detail: isMac
          ? 'Locate the saved high-res wallpaper in Downloads and Control-click it.'
          : 'Locate the saved high-res wallpaper in Downloads and right-click it.',
      },
      {
        step: 2,
        title: isMac ? 'Set Desktop Picture' : 'Set as Wallpaper',
        detail: isMac
          ? 'Choose "Set Desktop Picture" (or AirDrop it to your phone Gallery).'
          : 'Choose "Set as desktop background" (or send it to your phone Gallery).',
      },
    ],
  };
}

function getTargetLabel(target: WallpaperTarget): string {
  if (target === 'lockscreen') return 'Lock Screen';
  if (target === 'homescreen') return 'Home Screen';
  return 'Home & Lock Screens';
}

/**
 * Sets a wallpaper directly from within PinGrab:
 * 1. On native Android (Capacitor APK): renders the active/edited wallpaper onto an offscreen
 *    HTML5 <canvas> as a full-res base64 PNG and invokes `PinGrabWallpaper.setWallpaper`.
 * 2. On mobile/desktop web browsers: immediately triggers a high-res download and returns
 *    status for the concise 2-step visual guide (plus optional native Share Sheet trigger).
 */
export async function applyWallpaperInApp(options: {
  pin: PinItem;
  target: WallpaperTarget;
  dimPercent?: number;
  prewarmedFile?: File | null;
  prewarmedBlob?: Blob | null;
  customBlob?: Blob | null;
  outputWidth?: number;
  outputHeight?: number;
}): Promise<ApplyWallpaperResult> {
  const {
    pin,
    target,
    dimPercent = 0,
    prewarmedFile = null,
    prewarmedBlob = null,
    customBlob = null,
    outputWidth,
    outputHeight,
  } = options;

  const targetLabel = getTargetLabel(target);
  const nativeTarget = toNativeWallpaperTarget(target);
  const spec = getDeviceScreenSpec();
  const win = typeof window !== 'undefined' ? (window as NativeWallpaperWindow) : null;
  const nav =
    typeof navigator !== 'undefined' ? (navigator as ExperimentalWallpaperNavigator) : null;

  const isCapacitorNative = isNativePlatform() || isNativeAndroidWallpaperAvailable();

  // Priority 1: Native Capacitor Android WallpaperManager Plugin (full-res offscreen PNG -> base64)
  if (isCapacitorNative) {
    try {
      const rendered = await renderWallpaperToBase64Png(
        customBlob || prewarmedBlob || pin.imageUrl || pin.fallbackUrl,
        {
          fallbackUrl: pin.fallbackUrl,
          targetWidth: outputWidth || spec.width,
          targetHeight: outputHeight || spec.height,
          dimPercent: customBlob ? 0 : dimPercent,
        }
      );

      const pluginRes = await PinGrabWallpaper.setWallpaper({
        base64: rendered.base64,
        target: nativeTarget,
      });

      if (pluginRes.success) {
        const slug = slugifyQuery(pin.title || 'wallpaper');
        const filename = `pingrab-${rendered.width}x${rendered.height}-${slug}.png`;
        const file = new File([rendered.blob], filename, { type: 'image/png' });
        saveActiveWallpaper(pin, target, dimPercent, 'native-bridge');
        return {
          ok: true,
          method: 'native-bridge',
          message: `Wallpaper applied to ${targetLabel}.`,
          file,
          blob: rendered.blob,
        };
      }
    } catch {
      // Fall through to legacy bridge / browser download fallback
    }
  }

  let file = prewarmedFile;
  let blob = prewarmedBlob || customBlob;

  if (!file || !blob) {
    const prepared = await prepareScreenFittedWallpaperFile(pin, {
      dimPercent,
      customBlob,
      outputWidth,
      outputHeight,
    });
    file = prepared.file;
    blob = prepared.blob;
  }

  // Legacy WebView / Experimental Web Wallpaper API bridge if present
  if (win?.AndroidWallpaper?.setWallpaper || nav?.wallpaper?.setWallpaper) {
    try {
      if (win?.AndroidWallpaper?.setWallpaper) {
        const dataUrl = await blobToBase64DataUrl(blob);
        const ok = await win.AndroidWallpaper.setWallpaper(dataUrl, target);
        if (ok) {
          saveActiveWallpaper(pin, target, dimPercent, 'native-bridge');
          return {
            ok: true,
            method: 'native-bridge',
            message: `Wallpaper applied to ${targetLabel}.`,
            file,
            blob,
          };
        }
      }
      if (nav?.wallpaper?.setWallpaper) {
        await nav.wallpaper.setWallpaper({ blob, target });
        saveActiveWallpaper(pin, target, dimPercent, 'native-bridge');
        return {
          ok: true,
          method: 'native-bridge',
          message: `Wallpaper applied to ${targetLabel}.`,
          file,
          blob,
        };
      }
    } catch {
      // Fall through cleanly to browser download + 2-step guide
    }
  }

  // Browser Fallback (Mobile & Desktop): Immediately trigger high-res download + show 2-step visual guide
  let savedToDevice = false;
  try {
    triggerBlobDownload(blob, file.name);
    savedToDevice = true;
  } catch {
    savedToDevice = false;
  }

  const finalMethod: WallpaperApplyMethod = savedToDevice ? 'saved-to-device' : 'in-app-active';
  saveActiveWallpaper(pin, target, dimPercent, finalMethod);

  return {
    ok: true,
    method: finalMethod,
    message: savedToDevice
      ? `Saved ${file.name}. Follow the 2 steps below to apply to your ${targetLabel}.`
      : `Prepared for ${targetLabel}. Tap Save Again below to download.`,
    file,
    blob,
  };
}

export async function enterBrowserFullscreen(el?: HTMLElement | null): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const target = (el || document.documentElement) as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  try {
    if (target.requestFullscreen) {
      await target.requestFullscreen();
      return true;
    }
    if (target.webkitRequestFullscreen) {
      await target.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Fullscreen API can be restricted inside some iframes; CSS fixed inset-0 still fills 100dvh cleanly
  }
  return false;
}

export async function exitBrowserFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
    webkitFullscreenElement?: Element | null;
  };
  try {
    if (doc.fullscreenElement && doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore
  }
}

export function isBrowserFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function getActivePortalTarget(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement || doc.webkitFullscreenElement || document.body;
}
