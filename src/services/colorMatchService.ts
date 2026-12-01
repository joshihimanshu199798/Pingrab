import { PinItem } from '../types/pin';

export interface ExtractedPaletteColor {
  r: number;
  g: number;
  b: number;
  hex: string;
  weight: number;
}

export interface VisualVibePalette {
  colors: ExtractedPaletteColor[];
  fileName: string;
  extractedAt: number;
}

interface LabColor {
  l: number;
  a: number;
  b: number;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = (hex || '').replace('#', '').trim();
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return { r, g, b };
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    const num = parseInt(clean, 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255,
    };
  }
  return null;
}

/**
 * Converts sRGB (0-255) to CIE L*a*b* (D65 illuminant) for perceptually uniform color distance.
 */
export function rgbToLab(r: number, g: number, b: number): LabColor {
  const srgbToLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };

  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);

  // sRGB -> XYZ (D65)
  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175;
  const z = (rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

export function deltaE76(c1: LabColor, c2: LabColor): number {
  const dl = c1.l - c2.l;
  const da = c1.a - c2.a;
  const db = c1.b - c2.b;
  return Math.sqrt(dl * dl + da * da + db * db);
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode selected image file.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Extracts the top N (default 3) visually distinct dominant RGB/hex colors from a local image file
 * completely client-side using an offscreen HTML5 <canvas> and quantized perceptual clustering.
 */
export async function extractDominantColorsFromImageFile(
  file: File,
  count = 3
): Promise<VisualVibePalette> {
  const img = await loadImageFromFile(file);
  const maxDim = 96;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || 64) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || 64) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }

  ctx.drawImage(img, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  // Quantize into 5-bit per channel RGB buckets (32x32x32) for ultra-fast histogram clustering
  const buckets = new Map<number, { rSum: number; gSum: number; bSum: number; count: number }>();
  let totalValidPixels = 0;

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const existing = buckets.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
    } else {
      buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
    }
    totalValidPixels += 1;
  }

  if (totalValidPixels === 0 || buckets.size === 0) {
    return {
      colors: [
        { r: 24, g: 24, b: 27, hex: '#18181B', weight: 0.5 },
        { r: 82, g: 82, b: 91, hex: '#52525B', weight: 0.3 },
        { r: 212, g: 212, b: 216, hex: '#D4D4D8', weight: 0.2 },
      ],
      fileName: file.name || 'Uploaded photo',
      extractedAt: Date.now(),
    };
  }

  // Convert top 48 buckets into weighted RGB/Lab entries
  const bucketList = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 48)
    .map((entry) => {
      const r = entry.rSum / entry.count;
      const g = entry.gSum / entry.count;
      const b = entry.bSum / entry.count;
      return {
        r,
        g,
        b,
        lab: rgbToLab(r, g, b),
        count: entry.count,
      };
    });

  // Merge buckets that are perceptually very close (Delta E < 16) into clean clusters
  const mergedClusters: Array<{
    rSum: number;
    gSum: number;
    bSum: number;
    count: number;
    lab: LabColor;
  }> = [];

  for (const item of bucketList) {
    let bestClusterIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < mergedClusters.length; i++) {
      const dist = deltaE76(item.lab, mergedClusters[i].lab);
      if (dist < 16 && dist < bestDist) {
        bestDist = dist;
        bestClusterIdx = i;
      }
    }

    if (bestClusterIdx >= 0) {
      const cluster = mergedClusters[bestClusterIdx];
      cluster.rSum += item.r * item.count;
      cluster.gSum += item.g * item.count;
      cluster.bSum += item.b * item.count;
      cluster.count += item.count;
      cluster.lab = rgbToLab(
        cluster.rSum / cluster.count,
        cluster.gSum / cluster.count,
        cluster.bSum / cluster.count
      );
    } else {
      mergedClusters.push({
        rSum: item.r * item.count,
        gSum: item.g * item.count,
        bSum: item.b * item.count,
        count: item.count,
        lab: item.lab,
      });
    }
  }

  // Rank clusters by dominance with a mild boost for chroma so signature accent tones aren't lost
  const ranked = mergedClusters
    .map((c) => {
      const r = clampByte(c.rSum / c.count);
      const g = clampByte(c.gSum / c.count);
      const b = clampByte(c.bSum / c.count);
      const lab = rgbToLab(r, g, b);
      const chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
      const share = c.count / totalValidPixels;
      const score = share * (1 + Math.min(0.45, chroma / 140));
      return { r, g, b, lab, weight: share, score };
    })
    .sort((a, b) => b.score - a.score);

  // Pick up to `count` perceptually distinct swatches (Delta E >= 18 first, relaxing if monochrome)
  const chosen: Array<{ r: number; g: number; b: number; lab: LabColor; weight: number }> = [];
  for (const threshold of [20, 10, 0]) {
    for (const candidate of ranked) {
      if (chosen.length >= count) break;
      const tooClose = chosen.some((c) => deltaE76(c.lab, candidate.lab) < threshold);
      if (!tooClose) {
        chosen.push(candidate);
      }
    }
    if (chosen.length >= count) break;
  }

  // Normalize weights across chosen swatches
  const weightSum = chosen.reduce((acc, c) => acc + c.weight, 0) || 1;
  const colors: ExtractedPaletteColor[] = chosen.slice(0, count).map((c) => ({
    r: c.r,
    g: c.g,
    b: c.b,
    hex: rgbToHex(c.r, c.g, c.b),
    weight: Number((c.weight / weightSum).toFixed(3)),
  }));

  return {
    colors,
    fileName: file.name || 'Uploaded photo',
    extractedAt: Date.now(),
  };
}

// Secondary semantic color cues for pins whose dominantColor is a single dark or neutral swatch
const KEYWORD_COLOR_HINTS: Array<{ regex: RegExp; hex: string }> = [
  { regex: /\b(amoled|oled|pitch[- ]?black|true[- ]?black|obsidian|void|noir)\b/i, hex: '#050507' },
  { regex: /\b(crimson|ruby|scarlet|blood|red|vermilion)\b/i, hex: '#DC2626' },
  { regex: /\b(coral|terracotta|rust|copper|clay|peach)\b/i, hex: '#C86D51' },
  { regex: /\b(gold|amber|sunset|honey|ochre|yellow|solar|warm)\b/i, hex: '#EAB308' },
  { regex: /\b(emerald|forest|jade|pine|sage|moss|mint|green|botanical|leaf)\b/i, hex: '#10B981' },
  { regex: /\b(cyan|teal|aqua|turquoise|glacier|ice|frost)\b/i, hex: '#06B6D4' },
  { regex: /\b(cobalt|sapphire|blue|azure|ocean|sky|midnight|indigo)\b/i, hex: '#2563EB' },
  { regex: /\b(purple|violet|amethyst|lavender|plum|ultraviolet)\b/i, hex: '#8B5CF6' },
  { regex: /\b(magenta|pink|rose|neon|synthwave|vaporwave|cyberpunk|sakura)\b/i, hex: '#EC4899' },
  { regex: /\b(snow|ivory|cream|pearl|white|marble|alabaster)\b/i, hex: '#F4F4F0' },
  { regex: /\b(silver|chrome|slate|concrete|ash|monochrome|titanium|grey|gray)\b/i, hex: '#71717A' },
];

const labCache = new Map<string, LabColor>();

function getLabForHex(hex: string): LabColor | null {
  const key = hex.trim().toUpperCase();
  const cached = labCache.get(key);
  if (cached) return cached;
  const rgb = hexToRgb(key);
  if (!rgb) return null;
  const lab = rgbToLab(rgb.r, rgb.g, rgb.b);
  labCache.set(key, lab);
  return lab;
}

/**
 * Computes perceptual color distance (CIELAB Delta E) between a wallpaper pin and the extracted
 * 3-color visual vibe palette. Lower scores mean closer visual color harmony.
 */
export function computePinPaletteDistance(
  pin: PinItem,
  palette: ExtractedPaletteColor[]
): number {
  if (!palette.length) return 0;

  const targetLabs = palette.map((c, idx) => ({
    lab: rgbToLab(c.r, c.g, c.b),
    // Slight preference for matching the #1 dominant swatch while allowing strong #2/#3 accent matches
    priorityFactor: 1 + idx * 0.08,
  }));

  const pinLabs: Array<{ lab: LabColor; penalty: number }> = [];

  if (pin.dominantColor) {
    const primaryLab = getLabForHex(pin.dominantColor);
    if (primaryLab) {
      pinLabs.push({ lab: primaryLab, penalty: 0 });
    }
  }

  if (pin.isAmoled) {
    const blackLab = getLabForHex('#040406');
    if (blackLab) pinLabs.push({ lab: blackLab, penalty: 4 });
  }

  const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')}`;
  for (const hint of KEYWORD_COLOR_HINTS) {
    if (hint.regex.test(corpus)) {
      const hintLab = getLabForHex(hint.hex);
      if (hintLab) {
        pinLabs.push({ lab: hintLab, penalty: 6 });
      }
    }
  }

  if (pinLabs.length === 0) {
    return 95;
  }

  let bestDistance = Infinity;
  let secondaryDistance = Infinity;

  for (const target of targetLabs) {
    let minForTarget = Infinity;
    for (const pLab of pinLabs) {
      const d = deltaE76(pLab.lab, target.lab) * target.priorityFactor + pLab.penalty;
      if (d < minForTarget) minForTarget = d;
    }
    if (minForTarget < bestDistance) {
      secondaryDistance = bestDistance;
      bestDistance = minForTarget;
    } else if (minForTarget < secondaryDistance) {
      secondaryDistance = minForTarget;
    }
  }

  // Blend closest color match (78%) with second-closest palette harmony (22%)
  if (Number.isFinite(secondaryDistance)) {
    return bestDistance * 0.78 + secondaryDistance * 0.22;
  }
  return bestDistance;
}

/**
 * Ranks and filters Discover wallpapers by perceptual CIELAB distance to the extracted 3-color palette.
 */
export function rankAndFilterPinsByVibePalette(
  pins: PinItem[],
  palette: ExtractedPaletteColor[]
): PinItem[] {
  if (!palette.length || pins.length === 0) return pins;

  const scored = pins.map((pin, idx) => ({
    pin,
    idx,
    distance: computePinPaletteDistance(pin, palette),
  }));

  scored.sort((a, b) => {
    if (Math.abs(a.distance - b.distance) > 0.25) {
      return a.distance - b.distance;
    }
    return a.idx - b.idx;
  });

  // Filter out clearly clashing wallpapers (Delta E > 46), while ensuring at least 12 closest matches stay visible
  const closeMatches = scored.filter((entry) => entry.distance <= 46);
  if (closeMatches.length >= 12) {
    return closeMatches.map((entry) => entry.pin);
  }

  const moderateMatches = scored.filter((entry) => entry.distance <= 62);
  if (moderateMatches.length >= 8) {
    return moderateMatches.map((entry) => entry.pin);
  }

  return scored.slice(0, Math.min(24, scored.length)).map((entry) => entry.pin);
}
