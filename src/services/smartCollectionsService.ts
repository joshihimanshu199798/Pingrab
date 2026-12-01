import { PinItem, StudioLibraryEdit } from '../types/pin';
import { getCachedAmoledAnalysis } from './amoledMeterService';
import { hexToRgb } from './colorMatchService';
import { resolveDualPairForPin } from './dualPairService';
import { getFavoriteDualPairs } from './localPersistenceService';

export type AutoSmartCollectionKind =
  | 'pure-amoled'
  | 'dual-pairs'
  | 'studio-edits'
  | 'color-group';

export interface AutoSmartCollection {
  id: string;
  title: string;
  subtitle: string;
  kind: AutoSmartCollectionKind;
  accentHex: string;
  pins: PinItem[];
  studioEditByPinId?: Record<string, StudioLibraryEdit>;
  badgeLabel: string;
}

interface ColorFamilyDef {
  id: string;
  title: string;
  subtitle: string;
  accentHex: string;
}

const COLOR_FAMILIES: Record<string, ColorFamilyDef> = {
  obsidian: {
    id: 'smart-color-obsidian',
    title: 'Obsidian & Noir',
    subtitle: 'Deep charcoal & pitch black tones',
    accentHex: '#18181B',
  },
  cobalt: {
    id: 'smart-color-cobalt',
    title: 'Glacier & Cobalt',
    subtitle: 'Alpine blues, teal & midnight sky',
    accentHex: '#2563EB',
  },
  crimsonCopper: {
    id: 'smart-color-crimson-copper',
    title: 'Crimson & Copper',
    subtitle: 'Warm terracotta, ruby & sunset hues',
    accentHex: '#C86D51',
  },
  emerald: {
    id: 'smart-color-emerald',
    title: 'Emerald & Sage',
    subtitle: 'Forest moss, botanical & pine palettes',
    accentHex: '#10B981',
  },
  amberGold: {
    id: 'smart-color-amber-gold',
    title: 'Amber & Warm Gold',
    subtitle: 'Golden hour, ochre & sunlit warmth',
    accentHex: '#D97706',
  },
  violetNeon: {
    id: 'smart-color-violet-neon',
    title: 'Violet & Neon',
    subtitle: 'Cyberpunk magenta, indigo & ultraviolet',
    accentHex: '#8B5CF6',
  },
  alpineLight: {
    id: 'smart-color-alpine-light',
    title: 'Alpine & Ivory',
    subtitle: 'Crisp snow, mist & minimal light tones',
    accentHex: '#94A3B8',
  },
};

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;

  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }

  return { h: h * 60, s, l };
}

/**
 * Estimates/resolves AMOLED pure-black percentage for a saved Library pin
 * using cached pixel measurements first, then pin metadata + dominant luminance fallback.
 */
export function resolvePinAmoledPercent(pin: PinItem): number {
  const cached =
    getCachedAmoledAnalysis(pin.fallbackUrl || pin.imageUrl) ||
    getCachedAmoledAnalysis(pin.imageUrl);
  if (cached && typeof cached.amoledBlackPercent === 'number') {
    return cached.amoledBlackPercent;
  }
  if (typeof pin.amoledBlackPercent === 'number' && Number.isFinite(pin.amoledBlackPercent)) {
    return pin.amoledBlackPercent;
  }

  const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();
  const rgb = pin.dominantColor ? hexToRgb(pin.dominantColor) : null;
  const luma = rgb ? 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b : 120;

  if (pin.isAmoled || /\b(amoled|oled|pitch[- ]?black|true[- ]?black|void)\b/.test(corpus)) {
    if (luma <= 18) return 82;
    if (luma <= 32) return 74;
    return 66;
  }
  if (luma <= 12) return 76;
  return 0;
}

/**
 * Classifies a saved wallpaper into a clean dominant color family using its dominant RGB/HSL
 * value plus lightweight semantic fallbacks when dominantColor is neutral.
 */
export function classifyPinColorFamily(pin: PinItem): keyof typeof COLOR_FAMILIES {
  const rgb = pin.dominantColor ? hexToRgb(pin.dominantColor) : null;
  const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();

  if (rgb) {
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);

    // Very dark or very light neutral tones
    if (l <= 0.14 && s <= 0.35) {
      if (/\b(neon|cyberpunk|magenta|violet|purple)\b/.test(corpus)) return 'violetNeon';
      if (/\b(crimson|ruby|red|copper)\b/.test(corpus)) return 'crimsonCopper';
      if (/\b(emerald|forest|green)\b/.test(corpus)) return 'emerald';
      if (/\b(cobalt|glacier|blue|cyan|ocean)\b/.test(corpus)) return 'cobalt';
      return 'obsidian';
    }
    if (l >= 0.78 && s <= 0.22) {
      return 'alpineLight';
    }
    if (s <= 0.12) {
      return l < 0.5 ? 'obsidian' : 'alpineLight';
    }

    // Hue-based perceptual families
    if (h >= 340 || h < 26) return 'crimsonCopper';
    if (h >= 26 && h < 66) return 'amberGold';
    if (h >= 66 && h < 166) return 'emerald';
    if (h >= 166 && h < 252) return 'cobalt';
    if (h >= 252 && h < 340) return 'violetNeon';
  }

  if (/\b(violet|purple|neon|magenta|cyberpunk|synthwave)\b/.test(corpus)) return 'violetNeon';
  if (/\b(blue|cobalt|cyan|glacier|ice|ocean|sky|midnight)\b/.test(corpus)) return 'cobalt';
  if (/\b(red|crimson|copper|terracotta|coral|rust)\b/.test(corpus)) return 'crimsonCopper';
  if (/\b(green|emerald|forest|sage|moss|nature|leaf)\b/.test(corpus)) return 'emerald';
  if (/\b(gold|amber|yellow|sunset|warm|sand)\b/.test(corpus)) return 'amberGold';
  if (/\b(snow|white|ivory|alabaster|minimal)\b/.test(corpus)) return 'alpineLight';
  return 'obsidian';
}

function studioEditToPinItem(entry: StudioLibraryEdit): PinItem {
  const previewSrc = entry.previewDataUrl || entry.sourceFallbackUrl || entry.sourceImageUrl;
  const editOled =
    entry.editState && typeof entry.editState.oledCrush === 'number'
      ? entry.editState.oledCrush
      : undefined;
  return {
    id: entry.id.startsWith('studio-edit-') ? entry.id : `studio-edit-${entry.id}`,
    title: entry.title || 'Studio Remix',
    imageUrl: previewSrc,
    fallbackUrl: entry.sourceFallbackUrl || entry.sourceImageUrl || previewSrc,
    width: entry.width || 1080,
    height: entry.height || 2400,
    dominantColor: entry.dominantColor || '#171717',
    sourceUrl: '',
    isHdOriginal: true,
    isAmoled: typeof editOled === 'number' && editOled >= 50,
    createdAt: entry.createdAt,
    tags: Array.from(
      new Set(['Studio Edit', entry.presetLabel || 'Custom Grade', entry.aspectFormat || '4K'])
    ).slice(0, 6),
  };
}

/**
 * Dynamically builds Auto-Curated Smart Collections strictly from the user's saved Library items
 * (favoritePins, studioEdits, and saved favoriteDualPairs) with zero manual tagging.
 */
export function buildAutoCuratedSmartCollections(
  favoritePins: PinItem[],
  studioEdits: StudioLibraryEdit[]
): AutoSmartCollection[] {
  const results: AutoSmartCollection[] = [];

  // 1. Pure AMOLED (70%+ Black)
  const pureAmoledPins = favoritePins
    .filter((pin) => resolvePinAmoledPercent(pin) >= 70)
    .sort((a, b) => resolvePinAmoledPercent(b) - resolvePinAmoledPercent(a));

  results.push({
    id: 'smart-pure-amoled',
    title: 'Pure AMOLED (70%+ Black)',
    subtitle: 'True-black battery savers from your Library',
    kind: 'pure-amoled',
    accentHex: '#10B981',
    pins: pureAmoledPins,
    badgeLabel: '70%+ OLED',
  });

  // 2. Dual Screen Pairs
  const dualMap = new Map<string, PinItem>();
  for (const pin of favoritePins) {
    if (pin.dualPair || resolveDualPairForPin(pin)) {
      dualMap.set(pin.id, pin);
    }
  }
  const savedDualEntries = getFavoriteDualPairs();
  for (const entry of savedDualEntries) {
    if (entry.lockPin && !dualMap.has(entry.lockPin.id)) {
      dualMap.set(entry.lockPin.id, entry.lockPin);
    }
  }

  results.push({
    id: 'smart-dual-pairs',
    title: 'Dual Screen Pairs',
    subtitle: 'Matched Lock & Home wallpaper duos',
    kind: 'dual-pairs',
    accentHex: '#C86D51',
    pins: Array.from(dualMap.values()),
    badgeLabel: 'DUAL',
  });

  // 3. Studio Edits
  const studioEditByPinId: Record<string, StudioLibraryEdit> = {};
  const studioPins: PinItem[] = studioEdits.map((entry) => {
    const mapped = studioEditToPinItem(entry);
    studioEditByPinId[mapped.id] = entry;
    return mapped;
  });

  results.push({
    id: 'smart-studio-edits',
    title: 'Studio Edits',
    subtitle: 'Non-destructive color & AMOLED grades',
    kind: 'studio-edits',
    accentHex: '#6366F1',
    pins: studioPins,
    studioEditByPinId,
    badgeLabel: 'STUDIO',
  });

  // 4. Dominant Color Groupings (auto-clustered from saved Library items)
  const colorBuckets = new Map<keyof typeof COLOR_FAMILIES, PinItem[]>();
  for (const pin of favoritePins) {
    const familyKey = classifyPinColorFamily(pin);
    const existing = colorBuckets.get(familyKey);
    if (existing) {
      existing.push(pin);
    } else {
      colorBuckets.set(familyKey, [pin]);
    }
  }

  const sortedColorGroups = Array.from(colorBuckets.entries())
    .filter(([, pins]) => pins.length > 0)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 4);

  for (const [familyKey, pins] of sortedColorGroups) {
    const def = COLOR_FAMILIES[familyKey];
    results.push({
      id: def.id,
      title: def.title,
      subtitle: def.subtitle,
      kind: 'color-group',
      accentHex: def.accentHex,
      pins,
      badgeLabel: 'COLOR',
    });
  }

  return results;
}
