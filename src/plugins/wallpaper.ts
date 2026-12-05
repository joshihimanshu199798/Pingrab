export type NativeWallpaperTarget = 'home' | 'lock' | 'both';

export interface SetWallpaperOptions {
  base64: string;
  target: NativeWallpaperTarget;
}

export interface SetWallpaperResult {
  success: boolean;
  fallback?: boolean;
  message?: string;
}

export interface PinGrabWallpaperPlugin {
  setWallpaper(options: SetWallpaperOptions): Promise<SetWallpaperResult>;
}

interface CapacitorBridgeWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    registerPlugin?: <T>(pluginName: string, implementations?: Record<string, unknown>) => T;
    Plugins?: {
      PinGrabWallpaper?: PinGrabWallpaperPlugin;
      Wallpaper?: {
        setWallpaper?: (options: {
          base64: string;
          target: string;
        }) => Promise<{ success?: boolean } | void>;
      };
    };
  };
}

function getCapacitorBridge(): CapacitorBridgeWindow['Capacitor'] | null {
  if (typeof window === 'undefined') return null;
  return (window as CapacitorBridgeWindow).Capacitor || null;
}

/**
 * Returns true when running inside a native Capacitor runtime (e.g., PinGrab Android APK).
 */
export function isNativePlatform(): boolean {
  const cap = getCapacitorBridge();
  if (!cap) return false;
  try {
    if (typeof cap.isNativePlatform === 'function') {
      return Boolean(cap.isNativePlatform());
    }
    if (typeof cap.getPlatform === 'function') {
      const platform = cap.getPlatform();
      return platform === 'android' || platform === 'ios';
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Returns true when running on native Android Capacitor with the PinGrabWallpaper plugin bridge.
 */
export function isNativeAndroidWallpaperAvailable(): boolean {
  if (!isNativePlatform()) return false;
  const cap = getCapacitorBridge();
  if (!cap) return false;
  const platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : 'android';
  if (platform !== 'android') return false;
  return Boolean(
    cap.Plugins?.PinGrabWallpaper?.setWallpaper ||
      typeof cap.registerPlugin === 'function' ||
      cap.Plugins?.Wallpaper?.setWallpaper
  );
}

let cachedRegisteredPlugin: PinGrabWallpaperPlugin | null = null;

function resolveNativePlugin(): PinGrabWallpaperPlugin | null {
  const cap = getCapacitorBridge();
  if (!cap || !isNativePlatform()) return null;

  if (cap.Plugins?.PinGrabWallpaper?.setWallpaper) {
    return cap.Plugins.PinGrabWallpaper;
  }

  if (!cachedRegisteredPlugin && typeof cap.registerPlugin === 'function') {
    try {
      cachedRegisteredPlugin = cap.registerPlugin<PinGrabWallpaperPlugin>('PinGrabWallpaper');
    } catch {
      cachedRegisteredPlugin = null;
    }
  }

  if (cachedRegisteredPlugin && typeof cachedRegisteredPlugin.setWallpaper === 'function') {
    return cachedRegisteredPlugin;
  }

  if (cap.Plugins?.Wallpaper?.setWallpaper) {
    return {
      async setWallpaper(options: SetWallpaperOptions): Promise<SetWallpaperResult> {
        const res = await cap.Plugins!.Wallpaper!.setWallpaper!(options);
        return {
          success: res && typeof res.success === 'boolean' ? res.success : true,
        };
      },
    };
  }

  return null;
}

class PinGrabWallpaperWeb implements PinGrabWallpaperPlugin {
  async setWallpaper(options: SetWallpaperOptions): Promise<SetWallpaperResult> {
    if (!options?.base64) {
      return {
        success: false,
        fallback: true,
        message: 'Missing wallpaper image payload.',
      };
    }
    return {
      success: false,
      fallback: true,
      message: 'Direct WallpaperManager requires the PinGrab Android APK — using web download guide.',
    };
  }
}

const webFallbackPlugin = new PinGrabWallpaperWeb();

/**
 * Capacitor plugin interface for PinGrab's native Android WallpaperManager bridge
 * with a safe, zero-error web fallback.
 */
export const PinGrabWallpaper: PinGrabWallpaperPlugin = {
  async setWallpaper(options: SetWallpaperOptions): Promise<SetWallpaperResult> {
    const cleanBase64 = (options.base64 || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').trim();
    if (!cleanBase64) {
      return { success: false, fallback: true, message: 'Invalid base64 image data.' };
    }

    const nativePlugin = resolveNativePlugin();
    if (nativePlugin) {
      const result = await nativePlugin.setWallpaper({
        base64: cleanBase64,
        target: options.target,
      });
      return {
        success: Boolean(result?.success ?? true),
        fallback: false,
        message: result?.message,
      };
    }

    return webFallbackPlugin.setWallpaper({
      base64: cleanBase64,
      target: options.target,
    });
  },
};

export interface RenderedWallpaperPng {
  base64: string;
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
}

function loadImageElement(src: string, useCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors && !src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('Image decoded with zero dimensions'));
      }
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

async function fetchAsObjectUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/**
 * Renders any Blob or image URL onto an offscreen HTML5 <canvas> as a full-resolution PNG
 * and returns pure base64 (ready for Capacitor WallpaperManager), dataUrl, and Blob.
 */
export async function renderWallpaperToBase64Png(
  source: Blob | string,
  options?: {
    fallbackUrl?: string;
    targetWidth?: number;
    targetHeight?: number;
    dimPercent?: number;
  }
): Promise<RenderedWallpaperPng> {
  const tempUrls: string[] = [];

  try {
    let img: HTMLImageElement | null = null;

    if (source instanceof Blob) {
      const objUrl = URL.createObjectURL(source);
      tempUrls.push(objUrl);
      img = await loadImageElement(objUrl, false);
    } else {
      const candidates: string[] = [];
      const addCandidate = (u?: string) => {
        if (!u || candidates.includes(u)) return;
        candidates.push(u);
      };

      const raw = source.trim();
      const isLocalOrData =
        raw.startsWith('data:') ||
        raw.startsWith('blob:') ||
        raw.startsWith('/') ||
        (typeof window !== 'undefined' && raw.startsWith(window.location.origin));

      if (isLocalOrData) {
        addCandidate(raw);
      } else {
        // Prefer same-origin proxy when available, then direct CORS fetch
        addCandidate(`/api/download?url=${encodeURIComponent(raw)}&inline=1`);
        addCandidate(raw);
      }

      if (options?.fallbackUrl && options.fallbackUrl !== raw) {
        const fb = options.fallbackUrl.trim();
        if (fb.startsWith('data:') || fb.startsWith('blob:') || fb.startsWith('/')) {
          addCandidate(fb);
        } else {
          addCandidate(`/api/download?url=${encodeURIComponent(fb)}&inline=1`);
          addCandidate(fb);
        }
      }

      for (const candidate of candidates) {
        if (candidate.startsWith('data:') || candidate.startsWith('blob:')) {
          try {
            img = await loadImageElement(candidate, false);
            break;
          } catch {
            // Try next
          }
        } else {
          const objUrl = await fetchAsObjectUrl(candidate);
          if (objUrl) {
            tempUrls.push(objUrl);
            try {
              img = await loadImageElement(objUrl, false);
              break;
            } catch {
              // Try next
            }
          }
          try {
            img = await loadImageElement(candidate, true);
            break;
          } catch {
            // Try next
          }
        }
      }
    }

    if (!img) {
      throw new Error('Unable to decode wallpaper onto offscreen canvas.');
    }

    const nw = img.naturalWidth || 1080;
    const nh = img.naturalHeight || 2400;
    const maxEdge = 2560;
    let outW = options?.targetWidth || nw;
    let outH = options?.targetHeight || nh;

    if (Math.max(outW, outH) > maxEdge) {
      const ratio = maxEdge / Math.max(outW, outH);
      outW = Math.max(1, Math.round(outW * ratio));
      outH = Math.max(1, Math.round(outH * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    const scale = Math.max(outW / nw, outH / nh);
    const drawW = nw * scale;
    const drawH = nh * scale;
    const dx = (outW - drawW) / 2;
    const dy = (outH - drawH) / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, dx, dy, drawW, drawH);

    const dimPercent = Math.max(0, Math.min(80, Math.round(options?.dimPercent || 0)));
    if (dimPercent > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${dimPercent / 100})`;
      ctx.fillRect(0, 0, outW, outH);
    }

    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG blob encoding failed'))),
        'image/png'
      );
    });

    return {
      base64,
      dataUrl,
      blob,
      width: outW,
      height: outH,
    };
  } finally {
    for (const u of tempUrls) {
      URL.revokeObjectURL(u);
    }
  }
}
