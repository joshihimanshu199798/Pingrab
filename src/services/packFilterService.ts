import { WallpaperCategoryPack } from '../components/BottomNavBarData';
import { AmoledAnalysisResult, FeedFilterConfig, PinItem } from '../types/pin';
import { filterWallpaperFeed } from './cacheService';
import {
  CURATED_PORTRAIT_ASSETS,
  generatePreviewPins,
  WALLPAPER_CATEGORIES,
} from './previewPinGenerator';
import {
  createSynthesizedDualPair,
  CURATED_DUAL_PAIRS_BY_PIN_ID,
} from './dualPairService';

export interface PackFilterRule {
  includeKeywords: string[];
  excludeKeywords: string[];
  curatedCategoryIds: string[];
  strictAmoled?: boolean;
  minAmoledPercent?: number;
  maxDominantLuminance?: number;
  allowTextQuotes?: boolean;
}

/**
 * Global non-wallpaper noise filter (prayers, devotional cards, motivational quotes,
 * portraits/selfies, product flyers, memes) applied to every curated pack except Typography.
 */
const GLOBAL_NON_WALLPAPER_RE =
  /\b(prayer|prayers|bible|verse|psalm|scripture|god bless|jesus|christ|quran|allah|shiva|hanuman|ganesh|radha|krishna|bhakti|devotional|blessing|blessings|good morning|good night|happy birthday|anniversary|motivational quote|inspirational quote|daily quote|affirmation|affirmations|shayari|whatsapp status|status dp|dp for|profile pic|selfie|bridal|wedding|makeup|outfit|fashion lookbook|recipe|infographic|worksheet|flyer|poster template|coupon|meme|funny text|greeting card)\b/i;

const GENERIC_QUOTE_TEXT_RE =
  /\b(quote|quotes|saying|sayings|typography poster|wording|text wallpaper|lettering|calligraphy quote|motivational text|inspirational text)\b/i;

/**
 * Bright, daytime, painting, light-portrait, and text cues strictly banned from
 * the AMOLED Wallpapers curated pack.
 */
const AMOLED_STRICT_BAN_RE =
  /\b(daytime|daylight|sunny|sunshine|blue sky|bright sky|white background|light background|pastel|watercolor|oil painting|acrylic painting|canvas painting|portrait of|woman portrait|man portrait|girl portrait|boy portrait|couple|wedding|flower bouquet|floral pastel|kawaii|cute pink|spring meadow|beach day|cloudy day|quote|quotes|prayer|bible|verse|psalm|scripture|blessing|affirmation|good morning|motivational|inspirational|text wallpaper|wording|lettering|cartoon cute|anime girl bright)\b/i;

const AMOLED_POSITIVE_RE =
  /\b(amoled|oled|true black|pitch black|pure black|obsidian|void|noir|eclipse|dark minimal|black minimal|black abstract|black aesthetic|dark neon|dark space|dark art|black gold|black crimson|dark oled|black background|amoledbackgrounds)\b/i;

export const PACK_FILTER_RULES: Record<string, PackFilterRule> = {
  'amoled-wallpapers': {
    strictAmoled: true,
    minAmoledPercent: 50,
    maxDominantLuminance: 50,
    curatedCategoryIds: ['amoled-dark'],
    includeKeywords: [
      'amoled',
      'oled',
      'true black',
      'pitch black',
      'pure black',
      'obsidian',
      'void',
      'eclipse',
      'noir',
      'dark',
      'black',
      'amoledbackgrounds',
    ],
    excludeKeywords: [
      'pastel',
      'watercolor',
      'oil painting',
      'daytime',
      'daylight',
      'sunny',
      'white background',
      'light background',
      'kawaii',
      'cute pink',
      'wedding',
      'flower bouquet',
      'portrait',
      'selfie',
      'quote',
      'prayer',
      'bible',
      'verse',
    ],
  },
  'cyberpunk-neon': {
    curatedCategoryIds: ['cyberpunk-neon'],
    maxDominantLuminance: 130,
    includeKeywords: [
      'cyberpunk',
      'neon',
      'tokyo',
      'futuristic',
      'sci-fi',
      'scifi',
      'hologram',
      'cyber',
      'blade',
      'synth',
      'shibuya',
      'dystopian',
      'city night',
      'neon rain',
    ],
    excludeKeywords: ['farmhouse', 'cottagecore', 'boho', 'wedding', 'watercolor', 'pastel floral'],
  },
  nature: {
    curatedCategoryIds: ['moody-nature'],
    includeKeywords: [
      'nature',
      'forest',
      'mountain',
      'alpine',
      'pine',
      'lake',
      'ocean',
      'sea',
      'waterfall',
      'valley',
      'mist',
      'fog',
      'landscape',
      'tree',
      'nordic',
      'peak',
      'fjord',
      'canyon',
      'sunset',
      'meadow',
    ],
    excludeKeywords: ['cyberpunk', 'supercar', 'watch', 'gaming', 'anime character', 'neon city'],
  },
  minimal: {
    curatedCategoryIds: ['minimalist'],
    includeKeywords: [
      'minimal',
      'minimalist',
      'geometric',
      'clean',
      'simple',
      'monolith',
      'bauhaus',
      'line',
      'calm',
      'modern',
      'abstract',
      'matte',
      'slate',
    ],
    excludeKeywords: ['cluttered', 'collage', 'anime', 'supercar', 'gaming', 'meme'],
  },
  abstract: {
    curatedCategoryIds: ['liquid-glass', 'abstract-gradients'],
    includeKeywords: [
      'abstract',
      'liquid',
      'glass',
      '3d',
      'fluid',
      'iridescent',
      'chrome',
      'crystal',
      'wave',
      'ribbon',
      'render',
      'gradient',
      'mesh',
      'silk',
      'satin',
      'caustics',
      'prism',
    ],
    excludeKeywords: ['portrait', 'car', 'watch', 'building', 'cartoon', 'comic'],
  },
  'japanese-ukiyoe': {
    curatedCategoryIds: ['anime-lockscreen', 'dark-aesthetic'],
    includeKeywords: [
      'japan',
      'japanese',
      'kyoto',
      'torii',
      'ukiyo',
      'fuji',
      'shrine',
      'sakura',
      'samurai',
      'woodblock',
      'wave',
      'tokyo',
      'pagoda',
      'temple',
      'koi',
    ],
    excludeKeywords: ['supercar', 'watch', 'brutalist', 'spaceship'],
  },
  cars: {
    curatedCategoryIds: ['supercars'],
    includeKeywords: [
      'car',
      'cars',
      'supercar',
      'hypercar',
      'porsche',
      'gt3',
      'ferrari',
      'lamborghini',
      'bmw',
      'mclaren',
      'audi',
      'bugatti',
      'nissan',
      'gtr',
      'mercedes',
      'automotive',
      'motorsport',
      'racing',
      'asphalt',
      'jdm',
    ],
    excludeKeywords: ['anime', 'flower', 'botanical', 'watch', 'interior'],
  },
  anime: {
    curatedCategoryIds: ['anime-lockscreen'],
    includeKeywords: [
      'anime',
      'manga',
      'shinkai',
      'ghibli',
      'scenic',
      'sky',
      'clouds',
      'samurai',
      'sakura',
      'tokyo',
      'illustration',
      'twilight',
      'otaku',
      'makoto',
    ],
    excludeKeywords: ['supercar', 'watch', 'interior design', 'kitchen', 'brutalist'],
  },
  gaming: {
    curatedCategoryIds: ['cyberpunk-neon', 'space-galaxy'],
    includeKeywords: [
      'gaming',
      'game',
      'cyberpunk',
      'sci-fi',
      'scifi',
      'armor',
      'mech',
      'futuristic',
      'neon',
      'esports',
      'halo',
      'elden',
      'cyber',
      'hud',
      'warrior',
      'knight',
    ],
    excludeKeywords: ['floral', 'wedding', 'watercolor', 'kitchen', 'cottagecore'],
  },
  space: {
    curatedCategoryIds: ['space-galaxy'],
    maxDominantLuminance: 100,
    includeKeywords: [
      'space',
      'galaxy',
      'nebula',
      'planet',
      'cosmos',
      'star',
      'stars',
      'starfield',
      'moon',
      'astronaut',
      'black hole',
      'eclipse',
      'universe',
      'milky way',
      'saturn',
      'orion',
      'exoplanet',
      'pulsar',
    ],
    excludeKeywords: ['car', 'watch', 'interior', 'food', 'flower', 'portrait'],
  },
  'silk-gradients': {
    curatedCategoryIds: ['abstract-gradients', 'liquid-glass'],
    includeKeywords: [
      'gradient',
      'aura',
      'mesh',
      'silk',
      'satin',
      'orb',
      'glow',
      'blur',
      'blend',
      'abstract',
      'aurora',
      'haze',
      'frosted',
      'wave',
    ],
    excludeKeywords: ['car', 'watch', 'architecture', 'portrait', 'anime'],
  },
  'vaporwave-synthwave': {
    curatedCategoryIds: ['vaporwave-80s', 'cyberpunk-neon'],
    includeKeywords: [
      'vaporwave',
      'synthwave',
      'retro',
      '80s',
      'outrun',
      'neon',
      'sunset',
      'grid',
      'chrome',
      'vhs',
      'arcade',
      'miami',
      'laser',
      'horizon',
    ],
    excludeKeywords: ['minimal white', 'botanical', 'forest', 'wedding'],
  },
  architecture: {
    curatedCategoryIds: ['architecture'],
    includeKeywords: [
      'architecture',
      'architectural',
      'building',
      'concrete',
      'brutalist',
      'facade',
      'monolith',
      'urban',
      'skyscraper',
      'bridge',
      'arch',
      'atrium',
      'stairwell',
      'travertine',
      'pavilion',
      'minimal',
    ],
    excludeKeywords: ['anime', 'cartoon', 'galaxy', 'flower', 'supercar'],
  },
  'dark-botanical': {
    curatedCategoryIds: ['moody-nature', 'dark-aesthetic'],
    maxDominantLuminance: 110,
    includeKeywords: [
      'botanical',
      'leaf',
      'leaves',
      'monstera',
      'fern',
      'foliage',
      'forest',
      'plant',
      'flora',
      'bloom',
      'petal',
      'moss',
      'pine',
      'dew',
      'dark nature',
    ],
    excludeKeywords: ['supercar', 'cyberpunk', 'watch', 'neon city', 'pastel bright'],
  },
  technology: {
    curatedCategoryIds: ['cyberpunk-neon', 'architecture'],
    includeKeywords: [
      'tech',
      'technology',
      'circuit',
      'cyber',
      'futuristic',
      'hardware',
      'hud',
      'matrix',
      'chip',
      'processor',
      'digital',
      'server',
      'ai',
      'neon',
      'hologram',
    ],
    excludeKeywords: ['floral', 'watercolor', 'wedding', 'pastel', 'cottagecore'],
  },
  'dark-aesthetic': {
    curatedCategoryIds: ['dark-aesthetic', 'amoled-dark'],
    maxDominantLuminance: 95,
    includeKeywords: [
      'dark',
      'noir',
      'moody',
      'shadow',
      'obsidian',
      'black',
      'midnight',
      'rain',
      'velvet',
      'gothic',
      'eclipse',
      'crimson',
      'charcoal',
      'night',
      'amoled',
    ],
    excludeKeywords: ['pastel', 'sunny', 'daylight', 'kawaii', 'bright yellow', 'watercolor'],
  },
  'gothic-noir': {
    curatedCategoryIds: ['dark-aesthetic', 'amoled-dark'],
    maxDominantLuminance: 90,
    includeKeywords: [
      'gothic',
      'noir',
      'cathedral',
      'crimson',
      'moon',
      'raven',
      'spire',
      'spires',
      'dark',
      'shadow',
      'eclipse',
      'obsidian',
      'mist',
      'castle',
      'arch',
    ],
    excludeKeywords: ['pastel', 'kawaii', 'sunny', 'beach', 'bright'],
  },
  'street-urban': {
    curatedCategoryIds: ['cyberpunk-neon', 'architecture'],
    includeKeywords: [
      'street',
      'urban',
      'city',
      'skyline',
      'night',
      'crosswalk',
      'subway',
      'rooftop',
      'rain',
      'alley',
      'tokyo',
      'new york',
      'neon',
      'asphalt',
      'building',
    ],
    excludeKeywords: ['flower', 'botanical', 'wedding', 'watercolor', 'galaxy'],
  },
  'wildlife-macro': {
    curatedCategoryIds: ['moody-nature'],
    includeKeywords: [
      'wildlife',
      'animal',
      'macro',
      'owl',
      'leopard',
      'wolf',
      'tiger',
      'lion',
      'jellyfish',
      'eagle',
      'bird',
      'panther',
      'butterfly',
      'nature',
      'forest',
    ],
    excludeKeywords: ['supercar', 'watch', 'architecture', 'cyberpunk', 'anime'],
  },
  'vintage-film': {
    curatedCategoryIds: ['moody-nature', 'minimalist'],
    includeKeywords: [
      'vintage',
      '35mm',
      'film',
      'analog',
      'kodak',
      'portra',
      'retro',
      'grain',
      'coastal',
      'sunset',
      'highway',
      'cinematic',
      'nostalgic',
      'warm',
    ],
    excludeKeywords: ['cyberpunk', '3d render', 'neon grid', 'gaming'],
  },
  'horology-edc': {
    curatedCategoryIds: ['luxury-watches'],
    includeKeywords: [
      'watch',
      'horology',
      'tourbillon',
      'chronograph',
      'mechanical',
      'titanium',
      'carbon',
      'rolex',
      'omega',
      'dial',
      'bezel',
      'luxury',
      'obsidian',
      'gold',
      'edc',
    ],
    excludeKeywords: ['anime', 'cartoon', 'flower', 'vaporwave'],
  },
  luxury: {
    curatedCategoryIds: ['luxury-watches', 'amoled-dark'],
    includeKeywords: [
      'luxury',
      'gold',
      'obsidian',
      'marble',
      'black gold',
      'platinum',
      'carbon',
      'matte black',
      'bespoke',
      'brass',
      'velvet',
      'silk',
      'watch',
      'emerald',
    ],
    excludeKeywords: ['anime', 'cartoon', 'vaporwave', 'kids', 'kawaii'],
  },
  cinematic: {
    curatedCategoryIds: ['moody-nature', 'dark-aesthetic'],
    includeKeywords: [
      'cinematic',
      'anamorphic',
      'film',
      'moody',
      'atmospheric',
      'grain',
      'dusk',
      'twilight',
      'fog',
      'mist',
      'rain',
      'noir',
      'dramatic',
      'landscape',
    ],
    excludeKeywords: ['cartoon', 'kawaii', 'meme', 'clipart'],
  },
  typography: {
    curatedCategoryIds: ['minimalist', 'dark-aesthetic'],
    allowTextQuotes: true,
    includeKeywords: [
      'typography',
      'type',
      'swiss',
      'quote',
      'lettering',
      'font',
      'poster',
      'minimalist',
      'word',
      'graphic',
      'monochrome',
      'bauhaus',
    ],
    excludeKeywords: ['supercar', 'wildlife', 'wedding'],
  },
};

export function getHexLuminance(hex?: string | null): number | null {
  if (!hex) return null;
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Checks whether a single pin strictly qualifies for the AMOLED Wallpapers pack:
 * - Never allows bright daytime paintings, light-background portraits, or text/prayer/quote images.
 * - Requires verified true-black pixel ratio >= 50% (when measured or known) OR explicitly tagged dark AMOLED art
 *   with a genuinely dark dominant color (luminance <= 36) pending live canvas verification.
 */
export function isStrictAmoledPackCandidate(
  pin: PinItem,
  measured?: AmoledAnalysisResult | null
): boolean {
  const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')} ${pin.category || ''}`.toLowerCase();

  if (GLOBAL_NON_WALLPAPER_RE.test(corpus) || GENERIC_QUOTE_TEXT_RE.test(corpus)) {
    return false;
  }
  if (AMOLED_STRICT_BAN_RE.test(corpus)) {
    return false;
  }

  // 1. Live client-side canvas pixel measurement is ground truth (>= 50% true-black/near-black pixels)
  if (measured) {
    return measured.amoledBlackPercent >= 50;
  }

  // 2. If the pin already carries a numeric amoledBlackPercent (curated catalog or Reddit flair), enforce >= 50%
  if (typeof pin.amoledBlackPercent === 'number' && Number.isFinite(pin.amoledBlackPercent)) {
    return pin.amoledBlackPercent >= 50;
  }

  // 3. Reject bright or mid-tone dominant colors immediately (even if upstream labeled it AMOLED)
  const domLuma = getHexLuminance(pin.dominantColor);
  if (domLuma !== null && domLuma > 46) {
    return false;
  }

  // 4. Must be genuinely dark (luminance <= 24) OR explicitly tagged dark/AMOLED art with dark dominant color
  const isRedditAmoled =
    pin.sourceUrl?.toLowerCase().includes('r/amoledbackgrounds') ||
    (pin.tags || []).some((t) => t.toLowerCase() === 'amoledbackgrounds');
  if (isRedditAmoled) return true;

  const hasExplicitAmoledCue = AMOLED_POSITIVE_RE.test(corpus);
  if (hasExplicitAmoledCue && (domLuma === null || domLuma <= 40)) {
    return true;
  }

  if (domLuma !== null && domLuma <= 20) {
    return true;
  }

  return false;
}

/**
 * Generates strictly matched curated & studio portrait wallpapers for any pack so
 * strict filtering never leaves a pack empty or off-topic.
 */
export function getCuratedFallbackPinsForPack(
  pack: WallpaperCategoryPack,
  sessionSeed = 1
): PinItem[] {
  const rule = PACK_FILTER_RULES[pack.id];
  const targetCatIds = rule?.curatedCategoryIds || [];

  // 1. Pull strictly matching high-resolution curated photography assets
  const matchingAssets = CURATED_PORTRAIT_ASSETS.filter((asset) => {
    if (rule?.strictAmoled) {
      if ((asset.amoledBlackPercent ?? 0) < (rule.minAmoledPercent ?? 50)) {
        return false;
      }
      return Boolean(asset.isAmoled || asset.categoryIds.includes('amoled-dark'));
    }
    if (targetCatIds.some((cid) => asset.categoryIds.includes(cid))) {
      return true;
    }
    if (!rule) return false;
    const corpus = `${asset.title} ${asset.tags.join(' ')}`.toLowerCase();
    return (
      rule.includeKeywords.some((kw) => corpus.includes(kw)) &&
      !rule.excludeKeywords.some((bad) => corpus.includes(bad))
    );
  });

  const assetPins: PinItem[] = matchingAssets.map((asset) => ({
    id: asset.id,
    title: asset.title,
    imageUrl: asset.imageUrl,
    fallbackUrl: asset.imageUrl,
    width: asset.width,
    height: asset.height,
    dominantColor: asset.dominantColor,
    sourceUrl: asset.sourceUrl,
    isHdOriginal: true,
    tags: asset.tags,
    category: targetCatIds[0] || asset.categoryIds[0],
    isAmoled: asset.isAmoled,
    amoledBlackPercent: asset.amoledBlackPercent,
    popularityScore: asset.popularityScore,
    createdAt: asset.createdAt,
    dualPair:
      CURATED_DUAL_PAIRS_BY_PIN_ID[asset.id] ||
      createSynthesizedDualPair(
        asset.id,
        asset.title,
        asset.imageUrl,
        targetCatIds[0] || asset.categoryIds[0],
        asset.dominantColor,
        asset.width,
        asset.height
      ),
  }));

  // 2. Supplement with studio-crafted editorial wallpapers matching the primary category
  const primaryCat =
    WALLPAPER_CATEGORIES.find((c) => targetCatIds.includes(c.id)) || WALLPAPER_CATEGORIES[0];
  const studioGenerated = generatePreviewPins(primaryCat.query, sessionSeed).filter((pin) => {
    if (rule?.strictAmoled) {
      return isStrictAmoledPackCandidate(pin);
    }
    return true;
  });

  const seenIds = new Set<string>();
  const combined: PinItem[] = [];
  for (const pin of [...assetPins, ...studioGenerated]) {
    if (seenIds.has(pin.id)) continue;
    seenIds.add(pin.id);
    combined.push(pin);
  }
  return combined;
}

/**
 * Deduplicates pins by ID and normalized filename/URL key.
 */
export function dedupePackPins(pins: PinItem[]): PinItem[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const out: PinItem[] = [];
  for (const pin of pins) {
    const key = (pin.imageUrl || '').split('?')[0].toLowerCase();
    if (seenIds.has(pin.id) || (key && seenUrls.has(key))) continue;
    seenIds.add(pin.id);
    if (key) seenUrls.add(key);
    out.push(pin);
  }
  return out;
}

/**
 * Enforces strict content filtering & category accuracy for every curated pack in CollectionsView.
 */
export function filterCuratedPackPins(
  pins: PinItem[],
  pack: WallpaperCategoryPack,
  feedConfig: FeedFilterConfig,
  options?: {
    query?: string;
    isMobileCategory?: boolean;
    allowLandscape?: boolean;
    verifiedAmoledMap?: Record<string, AmoledAnalysisResult>;
  }
): PinItem[] {
  if (!pins.length) return [];

  const rule = PACK_FILTER_RULES[pack.id];
  const verifiedMap = options?.verifiedAmoledMap;

  // Step 1: Run standard ad/domain/orientation feed filter
  const baseFiltered = filterWallpaperFeed(pins, feedConfig, {
    query: options?.query || pack.query,
    isMobileCategory: options?.isMobileCategory ?? true,
    allowLandscape: options?.allowLandscape ?? false,
  });

  // Step 2: Apply strict pack-level filtering and enrich with live measured AMOLED stats
  const strictFiltered: PinItem[] = [];
  for (const rawPin of baseFiltered) {
    const measured = verifiedMap?.[rawPin.id] || null;
    const pin: PinItem = measured
      ? {
          ...rawPin,
          amoledBlackPercent: measured.amoledBlackPercent,
          isAmoled: measured.qualifiesAmoled,
        }
      : rawPin;

    const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')} ${pin.category || ''}`.toLowerCase();

    // Always block prayers, devotionals, greeting cards, selfies, product flyers
    if (!rule?.allowTextQuotes) {
      if (GLOBAL_NON_WALLPAPER_RE.test(corpus) || GENERIC_QUOTE_TEXT_RE.test(corpus)) {
        continue;
      }
    }

    // Strict AMOLED Wallpapers pack enforcement (>= 50% true-black, zero daytime/portraits/quotes)
    if (rule?.strictAmoled) {
      if (!isStrictAmoledPackCandidate(pin, measured)) {
        continue;
      }
      strictFiltered.push(pin);
      continue;
    }

    // Exclude cross-category noise for every other curated pack
    if (rule?.excludeKeywords.some((bad) => corpus.includes(bad))) {
      continue;
    }

    // Enforce dark luminance ceiling for inherently dark/noir/space packs
    if (typeof rule?.maxDominantLuminance === 'number') {
      const domLuma = getHexLuminance(pin.dominantColor);
      if (domLuma !== null && domLuma > rule.maxDominantLuminance) {
        continue;
      }
    }

    strictFiltered.push(pin);
  }

  // Step 3: For non-AMOLED packs, prioritize strictly category-matched items when enough exist
  let result = strictFiltered;
  if (rule && !rule.strictAmoled) {
    const keywordMatched = strictFiltered.filter((pin) => {
      if (pin.category && rule.curatedCategoryIds.includes(pin.category)) return true;
      const corpus = `${pin.title || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();
      return rule.includeKeywords.some((kw) => corpus.includes(kw));
    });
    if (keywordMatched.length >= 6) {
      result = keywordMatched;
    }
  }

  // Step 4: For AMOLED pack, sort highest verified true-black percentage first
  if (rule?.strictAmoled) {
    result = [...result].sort((a, b) => {
      const aPct = a.amoledBlackPercent ?? 0;
      const bPct = b.amoledBlackPercent ?? 0;
      if (bPct !== aPct) return bPct - aPct;
      return (b.popularityScore ?? 0) - (a.popularityScore ?? 0);
    });
  }

  return dedupePackPins(result);
}
