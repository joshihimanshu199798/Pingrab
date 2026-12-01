import { PinItem } from '../types/pin';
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
        : 'Lock & Home Screens';

  const nav =
    typeof navigator !== 'undefined' ? (navigator as ExperimentalWallpaperNavigator) : null;
  const supportsDirectWebApi = Boolean(nav?.wallpaper?.setWallpaper);

  if (spec.isIOS) {
    return {
      platformName: 'iPhone / iPad (iOS)',
      summary: `Save the screen-fitted HD image to Photos, then apply it to your ${targetText}.`,
      supportsDirectWebApi,
      steps: [
        {
          step: 1,
          title: 'Save as Image',
          detail:
            'Tap "Save as Image" (or press & hold the fitted preview below and choose "Add to Photos").',
        },
        {
          step: 2,
          title: 'Open Photos App',
          detail: 'Open your native Photos app and select the newly saved wallpaper.',
        },
        {
          step: 3,
          title: 'Use as Wallpaper',
          detail: `Tap the Share icon (bottom-left), choose "Use as Wallpaper", and confirm for ${targetText}.`,
        },
      ],
    };
  }

  if (spec.isAndroid) {
    return {
      platformName: 'Android',
      summary: `Save the screen-fitted HD image and set it via your native Gallery or Google Photos app.`,
      supportsDirectWebApi,
      steps: [
        {
          step: 1,
          title: 'Save as Image',
          detail:
            'Tap "Save as Image" (or long-press the fitted preview below and select "Download image").',
        },
        {
          step: 2,
          title: 'Open Native Gallery / Photos',
          detail: 'Open the downloaded wallpaper from your Gallery, Files, or Google Photos app.',
        },
        {
          step: 3,
          title: 'Set as Wallpaper',
          detail: `Tap the ⋮ menu (or "More"), choose "Set as wallpaper" / "Use as", and apply to ${targetText}.`,
        },
      ],
    };
  }

  const isMac =
    typeof navigator !== 'undefined' && /Mac|Darwin/i.test(navigator.platform || navigator.userAgent);

  return {
    platformName: isMac ? 'macOS Desktop' : 'Desktop Browser',
    summary: `Web browsers restrict direct OS wallpaper changes. Save the HD image and apply it from your system settings.`,
    supportsDirectWebApi,
    steps: [
      {
        step: 1,
        title: 'Save as Image',
        detail: 'Click "Save as Image" to download the fitted wallpaper to your Downloads folder.',
      },
      {
        step: 2,
        title: isMac ? 'Reveal in Finder' : 'Open Downloads',
        detail: isMac
          ? 'Locate the saved file in Finder and right-click (Control-click) it.'
          : 'Locate the saved file in File Explorer and right-click it.',
      },
      {
        step: 3,
        title: isMac ? 'Set Desktop Picture' : 'Set as Desktop Background',
        detail: isMac
          ? 'Choose "Set Desktop Picture" (or AirDrop it to your iPhone for mobile wallpaper).'
          : 'Choose "Set as desktop background" (or transfer it to your phone Gallery).',
      },
    ],
  };
}

function getTargetLabel(target: WallpaperTarget): string {
  if (target === 'lockscreen') return 'Lock Screen';
  if (target === 'homescreen') return 'Home Screen';
  return 'Lock & Home Screens';
}

/**
 * Sets a wallpaper directly from within PinGrab:
 * 1. Uses a native Android/Capacitor wallpaper bridge or Web Wallpaper API when available.
 * 2. Invokes Web Share Level 2 (`navigator.share({ files })`) synchronously when pre-warmed
 *    to open the OS "Set as Wallpaper / Use as Wallpaper" sheet directly over the app.
 * 3. If user activation expired while downloading the image, signals `needsGestureTap: true`
 *    so a single immediate tap opens the OS sheet synchronously.
 * 4. If the browser/iframe blocks Web Share files entirely, saves the fitted HD image to
 *    device Gallery/Downloads and returns platform-specific Gallery setup guidance.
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
  const spec = getDeviceScreenSpec();
  const win = typeof window !== 'undefined' ? (window as NativeWallpaperWindow) : null;
  const nav =
    typeof navigator !== 'undefined' ? (navigator as ExperimentalWallpaperNavigator) : null;

  const hasNativeBridge = Boolean(
    win?.AndroidWallpaper?.setWallpaper ||
      win?.Capacitor?.Plugins?.Wallpaper?.setWallpaper ||
      nav?.wallpaper?.setWallpaper
  );

  let file = prewarmedFile;
  let blob = prewarmedBlob || customBlob;
  let hadAsyncPrepare = false;

  // Fast Path (Zero awaits before navigator.share):
  // When no native WebView bridge is present and the screen-fitted File is already ready in memory,
  // invoke Web Share Level 2 synchronously in the same tap turn with ONLY `{ files: [file] }`
  // (omitting title/text is essential on Android so "Set as Wallpaper", "Photos", & "Gallery" appear).
  if (
    !hasNativeBridge &&
    file &&
    blob &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        saveActiveWallpaper(pin, target, dimPercent, 'os-share-sheet');
        return {
          ok: true,
          method: 'os-share-sheet',
          message: `Sent to your device Wallpaper sheet for ${targetLabel}!`,
          file,
          blob,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          cancelled: true,
          method: 'in-app-active',
          message: 'Wallpaper sheet dismissed',
          file,
          blob,
        };
      }
      // If blocked by iframe Permissions Policy or unsupported browser, fall through cleanly to save + preview
    }
  }

  if (!file || !blob) {
    hadAsyncPrepare = true;
    const prepared = await prepareScreenFittedWallpaperFile(pin, {
      dimPercent,
      customBlob,
      outputWidth,
      outputHeight,
    });
    file = prepared.file;
    blob = prepared.blob;
  }

  // Priority 1: Direct Native Android WebView / Capacitor Wrapper Bridge (true 1-tap silent OS apply)
  if (hasNativeBridge) {
    try {
      if (win?.AndroidWallpaper?.setWallpaper) {
        const dataUrl = await blobToBase64DataUrl(blob);
        const ok = await win.AndroidWallpaper.setWallpaper(dataUrl, target);
        if (ok) {
          saveActiveWallpaper(pin, target, dimPercent, 'native-bridge');
          return {
            ok: true,
            method: 'native-bridge',
            message: `Applied directly to your ${targetLabel}!`,
            file,
            blob,
          };
        }
      }
      if (win?.Capacitor?.Plugins?.Wallpaper?.setWallpaper) {
        const dataUrl = await blobToBase64DataUrl(blob);
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        await win.Capacitor.Plugins.Wallpaper.setWallpaper({ base64, target });
        saveActiveWallpaper(pin, target, dimPercent, 'native-bridge');
        return {
          ok: true,
          method: 'native-bridge',
          message: `Applied directly to your ${targetLabel}!`,
          file,
          blob,
        };
      }
      if (nav?.wallpaper?.setWallpaper) {
        await nav.wallpaper.setWallpaper({ blob, target });
        saveActiveWallpaper(pin, target, dimPercent, 'native-bridge');
        return {
          ok: true,
          method: 'native-bridge',
          message: `Applied directly via Web Wallpaper API to your ${targetLabel}!`,
          file,
          blob,
        };
      }
    } catch {
      // Fall through to Web Share OS Sheet
    }
  }

  // Priority 2: Mobile OS Native Share / Set-as-Wallpaper Sheet (pure image file only — no text/title!)
  if (
    hadAsyncPrepare &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        saveActiveWallpaper(pin, target, dimPercent, 'os-share-sheet');
        return {
          ok: true,
          method: 'os-share-sheet',
          message: `Sent to your device Wallpaper sheet for ${targetLabel}!`,
          file,
          blob,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          cancelled: true,
          method: 'in-app-active',
          message: 'Wallpaper sheet dismissed',
          file,
          blob,
        };
      }
      // If share failed with NotAllowedError because async download consumed transient user activation
      // (and we are not inside a sandboxed iframe that blocks Web Share), ask for one instant tap now
      // that the fitted File is cached in memory.
      if (
        err instanceof Error &&
        err.name === 'NotAllowedError' &&
        hadAsyncPrepare &&
        !spec.isEmbeddedFrame
      ) {
        return {
          ok: false,
          needsGestureTap: true,
          method: 'os-share-sheet',
          message: `Wallpaper fitted to ${spec.width}×${spec.height}. Tap "Open Wallpaper Sheet" below to apply on your ${targetLabel}.`,
          file,
          blob,
        };
      }
      // Otherwise Web Share is unsupported/blocked in this browser/iframe -> fall through cleanly
    }
  }

  // Priority 3: Save screen-fitted wallpaper directly to device Gallery/Downloads so user can apply it
  let savedToDevice = false;
  try {
    triggerBlobDownload(blob, file.name);
    savedToDevice = true;
  } catch {
    savedToDevice = false;
  }

  let copiedToClipboard = false;
  if (!savedToDevice) {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined' &&
        blob.type === 'image/png'
      ) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        copiedToClipboard = true;
      }
    } catch {
      copiedToClipboard = false;
    }
  }

  const finalMethod: WallpaperApplyMethod = savedToDevice
    ? 'saved-to-device'
    : copiedToClipboard
      ? 'clipboard'
      : 'in-app-active';

  saveActiveWallpaper(pin, target, dimPercent, finalMethod);

  return {
    ok: true,
    method: finalMethod,
    message: savedToDevice
      ? spec.isEmbeddedFrame && spec.isMobile
        ? `Saved screen-fitted wallpaper for ${targetLabel}. You can also press & hold the fitted preview below to set it immediately.`
        : spec.isMobile
          ? `Saved screen-fitted wallpaper to your device for ${targetLabel}. Open it from Downloads/Gallery → Set as Wallpaper, or press & hold below.`
          : `Saved screen-fitted wallpaper (${file.name}) & marked active for ${targetLabel}.`
      : copiedToClipboard
        ? `Set active for ${targetLabel} & copied HD image to clipboard.`
        : `Set as your active ${targetLabel} wallpaper in PinGrab.`,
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
