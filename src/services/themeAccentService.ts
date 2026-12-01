import { DeviceProfileId, DownloadFormatQuality } from '../types/pin';

export interface DeviceProfilePreset {
  id: DeviceProfileId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  ratioLabel: string;
}

export const DEVICE_PROFILES: DeviceProfilePreset[] = [
  {
    id: 'fhd-plus',
    label: '1080 × 2400 FHD+',
    shortLabel: 'FHD+',
    width: 1080,
    height: 2400,
    ratioLabel: '9:20',
  },
  {
    id: '1.5k',
    label: '1220 × 2712 1.5K',
    shortLabel: '1.5K',
    width: 1220,
    height: 2712,
    ratioLabel: '9:20',
  },
  {
    id: 'qhd-plus',
    label: '1440 × 3120 QHD+',
    shortLabel: 'QHD+',
    width: 1440,
    height: 3120,
    ratioLabel: '9:19.5',
  },
  {
    id: 'iphone-pro',
    label: '1290 × 2796',
    shortLabel: '1290×2796',
    width: 1290,
    height: 2796,
    ratioLabel: '9:19.5',
  },
  {
    id: 'desktop-4k',
    label: '3840 × 2160 4K Desktop',
    shortLabel: '4K Desktop',
    width: 3840,
    height: 2160,
    ratioLabel: '16:9',
  },
  {
    id: 'custom',
    label: 'Custom Width × Height',
    shortLabel: 'Custom',
    width: 1080,
    height: 2400,
    ratioLabel: 'Custom',
  },
];

export const DOWNLOAD_FORMAT_OPTIONS: Array<{
  id: DownloadFormatQuality;
  label: string;
  caption: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  ext: 'png' | 'jpg' | 'webp';
  quality?: number;
}> = [
  {
    id: 'png-lossless',
    label: 'PNG Lossless',
    caption: 'Uncompressed pixel clarity',
    mimeType: 'image/png',
    ext: 'png',
  },
  {
    id: 'jpeg-high',
    label: 'JPEG 95% High',
    caption: 'Crisp quality, smaller file',
    mimeType: 'image/jpeg',
    ext: 'jpg',
    quality: 0.95,
  },
  {
    id: 'webp-optimized',
    label: 'WebP Optimized',
    caption: 'Modern lightweight compression',
    mimeType: 'image/webp',
    ext: 'webp',
    quality: 0.92,
  },
];

export function formatRatioFromDimensions(width: number, height: number): string {
  const w = Math.max(1, Math.round(width || 1080));
  const h = Math.max(1, Math.round(height || 2400));
  const r = w / h;
  if (Math.abs(r - 16 / 9) < 0.04) return '16:9';
  if (Math.abs(r - 9 / 16) < 0.025) return '9:16';
  if (Math.abs(r - 9 / 19.5) < 0.015) return '9:19.5';
  if (Math.abs(r - 9 / 20) < 0.015) return '9:20';
  if (Math.abs(r - 9 / 21) < 0.015) return '9:21';
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const g = gcd(w, h);
  const rw = Math.round(w / g);
  const rh = Math.round(h / g);
  if (rw <= 32 && rh <= 32) return `${rw}:${rh}`;
  return w >= h ? `${(w / h).toFixed(2)}:1` : `1:${(h / w).toFixed(2)}`;
}

/* ===========================
   MATERIAL YOU COLOR ENGINE
   =========================== */

function parseHexToRgb(hex: string): [number, number, number] | null {
  const clean = (hex || '').replace('#', '').trim();
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function relativeLuminance(r: number, g: number, b: number): number {
  const srgb = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

export interface MaterialYouAccentPalette {
  primary: string;
  hover: string;
  ink: '#FFFFFF' | '#0E100E';
  shadowRgba: string;
}

/**
 * Harmonizes any wallpaper dominant color or user manual hex into a WCAG-safe
 * Material You accent token pair (primary, hover, ink, and shadow tint).
 * If a wallpaper's dominant color is pitch-black/achromatic (e.g. AMOLED #000000),
 * smoothly falls back to the user's manual accent color so buttons never vanish.
 */
export function buildMaterialYouAccent(
  rawHex: string | null | undefined,
  isDarkSurface: boolean,
  fallbackHex = '#C86D51'
): MaterialYouAccentPalette {
  const fallbackRgb = parseHexToRgb(fallbackHex) || [200, 109, 81];
  const candidateRgb = parseHexToRgb(rawHex || '') || fallbackRgb;
  const maxChannel = Math.max(candidateRgb[0], candidateRgb[1], candidateRgb[2]);
  const minChannel = Math.min(candidateRgb[0], candidateRgb[1], candidateRgb[2]);
  const channelSpread = maxChannel - minChannel;

  let [h, s, l] = rgbToHsl(candidateRgb[0], candidateRgb[1], candidateRgb[2]);

  // If the wallpaper is nearly pure black, deep obsidian shadow noise, or pure greyscale,
  // fall back to the configured accent (Terracotta / Sage / user selection) so buttons stay cohesive.
  if ((s < 8 && (l < 14 || l > 90)) || (l < 18 && channelSpread < 28)) {
    [h, s, l] = rgbToHsl(fallbackRgb[0], fallbackRgb[1], fallbackRgb[2]);
  }

  // Clamp lightness & saturation for crisp legibility on light vs AMOLED pitch-black surfaces
  const tunedSat = Math.max(28, Math.min(82, s < 14 ? 22 : s));
  const tunedLight = isDarkSurface
    ? Math.max(54, Math.min(68, l < 42 ? 60 : l))
    : Math.max(36, Math.min(52, l > 58 ? 44 : l));

  const primary = hslToHex(h, tunedSat, tunedLight);
  const hover = hslToHex(h, tunedSat, isDarkSurface ? Math.max(46, tunedLight - 7) : Math.max(28, tunedLight - 7));

  const pRgb = parseHexToRgb(primary) || fallbackRgb;
  const lum = relativeLuminance(pRgb[0], pRgb[1], pRgb[2]);
  // Pick ink with higher WCAG contrast ratio
  const contrastWhite = (1.05) / (lum + 0.05);
  const contrastDark = (lum + 0.05) / (0.055);
  const ink: '#FFFFFF' | '#0E100E' = contrastWhite >= contrastDark ? '#FFFFFF' : '#0E100E';

  return {
    primary,
    hover,
    ink,
    shadowRgba: `rgba(${pRgb[0]}, ${pRgb[1]}, ${pRgb[2]}, ${isDarkSurface ? 0.34 : 0.24})`,
  };
}
