import { PinItem } from '../types/pin';
import {
  createSynthesizedDualPair,
  CURATED_DUAL_PAIRS_BY_PIN_ID,
} from './dualPairService';
import imgAmoledCrimsonSilk from '../assets/images/pin_aesthetic_wallpaper_1794872455350.jpg';
import imgAmoledEmeraldOrbit from '../assets/images/amoled_emerald_orbit_1796078406197.jpg';
import imgAmoledCobaltEclipse from '../assets/images/amoled_cobalt_eclipse_1796078425583.jpg';
import imgAbstractAuroraGradient from '../assets/images/abstract_aurora_gradient_1796078405329.jpg';
import imgAbstractWarmTerracotta from '../assets/images/abstract_warm_terracotta_1796078425029.jpg';
import imgLiquidGlassPrism from '../assets/images/liquid_glass_prism_1796078406730.jpg';
import imgLiquidGlassSapphire from '../assets/images/liquid_glass_sapphire_1796078425185.jpg';
import imgMinimalistAlpineDawn from '../assets/images/minimalist_alpine_dawn_1796078407305.jpg';
import imgMinimalistSeaStacks from '../assets/images/minimalist_sea_stacks_1796078425068.jpg';
import imgSpaceSaturnNebula from '../assets/images/space_saturn_nebula_1796078407901.jpg';
import imgModernArchCurves from '../assets/images/modern_arch_curves_1796078407769.jpg';
import imgArchSpiralAtrium from '../assets/images/arch_spiral_atrium_1796078426066.jpg';
import imgCyberpunkChromeRain from '../assets/images/cyberpunk_chrome_rain_1796078408955.jpg';
import imgLuxuryObsidianGold from '../assets/images/luxury_obsidian_gold_1795750249826.jpg';
import imgDarkGothicAesthetic from '../assets/images/dark_gothic_aesthetic_1795750278122.jpg';
import imgCyberpunkNeonVertical from '../assets/images/cyberpunk_neon_vertical_1795750244998.jpg';
import imgCatLiquidGlass from '../assets/images/cat_liquid_glass_1794931010010.jpg';
import imgMinimalistMonolith from '../assets/images/minimalist_monolith_vertical_1795750246513.jpg';
import imgCatAnimeScenic from '../assets/images/cat_anime_scenic_1794931011142.jpg';
import imgCatNordicNature from '../assets/images/cat_nordic_nature_1794931006497.jpg';
import imgCatSupercarNight from '../assets/images/cat_supercar_night_1794931007662.jpg';
import imgVaporwaveSynth from '../assets/images/vaporwave_synth_vertical_1795750249832.jpg';
import imgCatDeepSpace from '../assets/images/cat_deep_space_1794931008238.jpg';
import imgDarkArchitecture from '../assets/images/dark_architecture_vertical_1795750276851.jpg';

export interface CuratedCategoryDefinition {
  id: string;
  label: string;
  query: string;
  includeKeywords: string[];
  excludeKeywords: string[];
  isAmoled?: boolean;
  palettes: Array<{
    bg: string;
    mid: string;
    glow: string;
    accent: string;
    rim: string;
    title: string;
    tags: string[];
    amoledPct?: number;
  }>;
}

export interface CuratedPortraitAsset {
  id: string;
  categoryIds: string[];
  title: string;
  imageUrl: string;
  width: number;
  height: number;
  dominantColor: string;
  tags: string[];
  isAmoled?: boolean;
  amoledBlackPercent?: number;
  popularityScore: number;
  createdAt?: number;
  sourceUrl: string;
}

/**
 * Generates a fresh entropy seed on every app launch or manual feed refresh.
 */
export function createSessionSeed(): number {
  let randBits = Math.floor(Math.random() * 0xffffffff) >>> 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    randBits = buf[0] >>> 0;
  }
  const mixed = (Date.now() ^ randBits ^ 0x9e3779b9) >>> 0;
  return mixed || 1;
}

/**
 * Seeded Mulberry32 PRNG returning floats in [0, 1).
 */
export function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Non-mutating Fisher-Yates shuffle driven by a deterministic session seed.
 */
export function fisherYatesShuffle<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  const rng = createSeededRng(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Stable partition pushing already-seen wallpapers lower in the feed so unseen
 * wallpapers always appear first on subsequent launches or refreshes.
 */
export function deprioritizeSeenPins<T extends { id: string }>(
  items: readonly T[],
  seenIds?: ReadonlySet<string> | null
): T[] {
  if (!seenIds || seenIds.size === 0) return [...items];
  const unseen: T[] = [];
  const seen: T[] = [];
  for (const item of items) {
    if (seenIds.has(item.id)) {
      seen.push(item);
    } else {
      unseen.push(item);
    }
  }
  return [...unseen, ...seen];
}

const CATALOG_EPOCH_BASE = 1764460800000; // Base reference timestamp for relative recency

/**
 * Expanded editorial-grade portrait-only (9:16 to 9:20) local high-resolution catalog.
 * Covers AMOLED Dark 4K, Cyberpunk Neon, 3D Liquid Glass, Minimalist Nature,
 * Abstract Gradients, Space & Galaxy, Architecture, Anime, Supercars & Synthwave.
 */
export const CURATED_PORTRAIT_ASSETS: CuratedPortraitAsset[] = [
  {
    id: 'curated-amoled-crimson-silk',
    categoryIds: ['amoled-dark', 'dark-aesthetic'],
    title: 'Obsidian & Crimson Satin Wave — True AMOLED 4K',
    imageUrl: imgAmoledCrimsonSilk,
    width: 2160,
    height: 3840,
    dominantColor: '#0A0608',
    tags: ['amoled', 'dark', 'oled', 'crimson', 'satin', '4k'],
    isAmoled: true,
    amoledBlackPercent: 68,
    popularityScore: 99,
    createdAt: CATALOG_EPOCH_BASE + 24 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=AMOLED%20Dark%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-amoled-emerald-orbit',
    categoryIds: ['amoled-dark', 'liquid-glass'],
    title: 'Emerald Refractive Orbital Ring — True AMOLED 4K',
    imageUrl: imgAmoledEmeraldOrbit,
    width: 2160,
    height: 3840,
    dominantColor: '#000000',
    tags: ['amoled', 'oled', 'emerald', 'glass', 'black', '4k'],
    isAmoled: true,
    amoledBlackPercent: 81,
    popularityScore: 98,
    createdAt: CATALOG_EPOCH_BASE + 36 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=AMOLED%20Dark%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-amoled-cobalt-eclipse',
    categoryIds: ['amoled-dark', 'space-galaxy'],
    title: 'Cobalt & Violet Corona Eclipse — True AMOLED 4K',
    imageUrl: imgAmoledCobaltEclipse,
    width: 2160,
    height: 3840,
    dominantColor: '#000000',
    tags: ['amoled', 'oled', 'cobalt', 'eclipse', 'space', '4k'],
    isAmoled: true,
    amoledBlackPercent: 84,
    popularityScore: 98,
    createdAt: CATALOG_EPOCH_BASE + 38 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=AMOLED%20Dark%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-abstract-aurora-gradient',
    categoryIds: ['abstract-gradients', 'amoled-dark'],
    title: 'Cobalt, Emerald & Violet Aurora Mesh — Abstract 4K',
    imageUrl: imgAbstractAuroraGradient,
    width: 2160,
    height: 3840,
    dominantColor: '#070B16',
    tags: ['abstract', 'gradient', 'aurora', 'cobalt', 'emerald', '4k'],
    isAmoled: true,
    amoledBlackPercent: 52,
    popularityScore: 97,
    createdAt: CATALOG_EPOCH_BASE + 40 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Abstract%20Mesh%20Gradient%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-abstract-warm-terracotta',
    categoryIds: ['abstract-gradients', 'minimalist'],
    title: 'Terracotta Silk & Copper Satin Flow — Abstract Gradient 4K',
    imageUrl: imgAbstractWarmTerracotta,
    width: 2160,
    height: 3840,
    dominantColor: '#3B1C12',
    tags: ['abstract', 'gradient', 'terracotta', 'copper', 'warm', '4k'],
    amoledBlackPercent: 18,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 37 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Abstract%20Mesh%20Gradient%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-liquid-glass-prism',
    categoryIds: ['liquid-glass', 'abstract-gradients'],
    title: 'Coral & Sapphire Dichroic Glass Ribbons — 3D Render 4K',
    imageUrl: imgLiquidGlassPrism,
    width: 2160,
    height: 3840,
    dominantColor: '#14151A',
    tags: ['3d', 'liquid', 'glass', 'crystal', 'coral', '4k'],
    isAmoled: true,
    amoledBlackPercent: 46,
    popularityScore: 97,
    createdAt: CATALOG_EPOCH_BASE + 35 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=3D%20Liquid%20Glass%20iPhone%20Wallpaper%204K',
  },
  {
    id: 'curated-liquid-glass-sapphire',
    categoryIds: ['liquid-glass', 'amoled-dark'],
    title: 'Frosted Sapphire & Chrome Glass Wave — 3D 4K',
    imageUrl: imgLiquidGlassSapphire,
    width: 2160,
    height: 3840,
    dominantColor: '#0A101D',
    tags: ['3d', 'liquid', 'glass', 'sapphire', 'chrome', '4k'],
    isAmoled: true,
    amoledBlackPercent: 48,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 34 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=3D%20Liquid%20Glass%20iPhone%20Wallpaper%204K',
  },
  {
    id: 'curated-minimalist-alpine-dawn',
    categoryIds: ['moody-nature', 'minimalist'],
    title: 'Misty Alpine Ridges at Golden Dawn — Minimalist Nature 4K',
    imageUrl: imgMinimalistAlpineDawn,
    width: 2160,
    height: 3840,
    dominantColor: '#364559',
    tags: ['nature', 'minimalist', 'alpine', 'mountain', 'mist', '4k'],
    amoledBlackPercent: 8,
    popularityScore: 97,
    createdAt: CATALOG_EPOCH_BASE + 33 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Minimalist%20Nature%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-minimalist-sea-stacks',
    categoryIds: ['moody-nature', 'minimalist'],
    title: 'Basalt Sea Stacks & Silver Mist — Minimalist Nature 4K',
    imageUrl: imgMinimalistSeaStacks,
    width: 2160,
    height: 3840,
    dominantColor: '#2E3945',
    tags: ['nature', 'minimalist', 'ocean', 'nordic', 'mist', '4k'],
    amoledBlackPercent: 14,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 32 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Minimalist%20Nature%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-space-saturn-nebula',
    categoryIds: ['space-galaxy', 'amoled-dark'],
    title: 'Golden Ringed Saturn & Teal Orion Nebula — Cosmos 4K',
    imageUrl: imgSpaceSaturnNebula,
    width: 2160,
    height: 3840,
    dominantColor: '#05070C',
    tags: ['space', 'galaxy', 'planet', 'nebula', 'cosmos', 'amoled'],
    isAmoled: true,
    amoledBlackPercent: 74,
    popularityScore: 98,
    createdAt: CATALOG_EPOCH_BASE + 31 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Deep%20Space%20Galaxy%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-arch-travertine-curves',
    categoryIds: ['architecture', 'minimalist'],
    title: 'Sunlit Travertine & Concrete Arches — Architecture 4K',
    imageUrl: imgModernArchCurves,
    width: 2160,
    height: 3840,
    dominantColor: '#283A52',
    tags: ['architecture', 'minimalist', 'arch', 'travertine', 'cobalt', '4k'],
    amoledBlackPercent: 12,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 30 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Minimal%20Architecture%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-arch-spiral-atrium',
    categoryIds: ['architecture', 'dark-aesthetic'],
    title: 'Spiral Brutalist Atrium & Skylight Slit — Architecture 4K',
    imageUrl: imgArchSpiralAtrium,
    width: 2160,
    height: 3840,
    dominantColor: '#13161B',
    tags: ['architecture', 'brutalist', 'spiral', 'monochrome', 'dark', '4k'],
    amoledBlackPercent: 38,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 29 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Dark%20Architecture%20Vertical%20Wallpaper%204K',
  },
  {
    id: 'curated-cyberpunk-chrome-rain',
    categoryIds: ['cyberpunk-neon', 'dark-aesthetic', 'architecture'],
    title: 'Glass Canyon Neon Skyscrapers in Rain — Cyberpunk 4K',
    imageUrl: imgCyberpunkChromeRain,
    width: 2160,
    height: 3840,
    dominantColor: '#0A131C',
    tags: ['cyberpunk', 'neon', 'skyline', 'rain', 'cyan', '4k'],
    isAmoled: true,
    amoledBlackPercent: 56,
    popularityScore: 98,
    createdAt: CATALOG_EPOCH_BASE + 28 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Cyberpunk%20Neon%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-luxury-obsidian-gold',
    categoryIds: ['amoled-dark', 'luxury-watches', 'dark-aesthetic'],
    title: 'Obsidian Silk & 24K Gold Volcanic Vein — AMOLED 4K',
    imageUrl: imgLuxuryObsidianGold,
    width: 2160,
    height: 3840,
    dominantColor: '#080808',
    tags: ['amoled', 'luxury', 'gold', 'obsidian', 'black', '4k'],
    isAmoled: true,
    amoledBlackPercent: 72,
    popularityScore: 97,
    createdAt: CATALOG_EPOCH_BASE + 23 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Luxury%20Matte%20Black%20Gold%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-gothic-eclipse-spires',
    categoryIds: ['amoled-dark', 'dark-aesthetic'],
    title: 'Crimson Crescent Eclipse Over Obsidian Spires — AMOLED 4K',
    imageUrl: imgDarkGothicAesthetic,
    width: 2160,
    height: 3840,
    dominantColor: '#070709',
    tags: ['amoled', 'dark', 'gothic', 'eclipse', 'crimson', 'moody'],
    isAmoled: true,
    amoledBlackPercent: 70,
    popularityScore: 98,
    createdAt: CATALOG_EPOCH_BASE + 22 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Dark%20Aesthetic%20Gothic%20Moody%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-cyberpunk-tokyo-rain',
    categoryIds: ['cyberpunk-neon', 'dark-aesthetic'],
    title: 'Rain-Soaked Neon Tokyo Midnight Alley — Cyberpunk 4K',
    imageUrl: imgCyberpunkNeonVertical,
    width: 2160,
    height: 3840,
    dominantColor: '#0A101A',
    tags: ['cyberpunk', 'neon', 'tokyo', 'rain', 'night', '4k'],
    isAmoled: true,
    amoledBlackPercent: 54,
    popularityScore: 98,
    createdAt: CATALOG_EPOCH_BASE + 21 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Cyberpunk%20Neon%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-3d-liquid-glass',
    categoryIds: ['liquid-glass', 'amoled-dark'],
    title: 'Dichroic Liquid Glass Refractive Wave — 3D 4K',
    imageUrl: imgCatLiquidGlass,
    width: 2160,
    height: 3840,
    dominantColor: '#120C1F',
    tags: ['3d', 'liquid', 'glass', 'abstract', 'fluid', '4k'],
    isAmoled: true,
    amoledBlackPercent: 50,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 20 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=3D%20Liquid%20Glass%20iPhone%20Wallpaper%204K',
  },
  {
    id: 'curated-minimalist-basalt-monolith',
    categoryIds: ['minimalist', 'architecture'],
    title: 'Basalt & Warm Alabaster Sculptural Monolith — Minimalist 4K',
    imageUrl: imgMinimalistMonolith,
    width: 2160,
    height: 3840,
    dominantColor: '#242423',
    tags: ['minimalist', 'minimal', 'geometric', 'monolith', 'clean', '4k'],
    amoledBlackPercent: 26,
    popularityScore: 95,
    createdAt: CATALOG_EPOCH_BASE + 19 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Minimalist%20Geometric%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-anime-twilight-clouds',
    categoryIds: ['anime-lockscreen'],
    title: 'Golden Twilight Cumulus Horizon — Anime Scenic 4K',
    imageUrl: imgCatAnimeScenic,
    width: 1440,
    height: 2560,
    dominantColor: '#131D36',
    tags: ['anime', 'sky', 'clouds', 'scenic', 'twilight', 'lockscreen'],
    amoledBlackPercent: 12,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 18 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Anime%20Aesthetic%20Phone%20Wallpaper%20HD',
  },
  {
    id: 'curated-moody-nordic-pines',
    categoryIds: ['moody-nature', 'minimalist'],
    title: 'Nordic Misty Pine Valley & Alpine Ridge — Moody Nature 4K',
    imageUrl: imgCatNordicNature,
    width: 2160,
    height: 3840,
    dominantColor: '#0E1B18',
    tags: ['nature', 'forest', 'pines', 'mist', 'mountain', 'moody'],
    amoledBlackPercent: 32,
    popularityScore: 95,
    createdAt: CATALOG_EPOCH_BASE + 17 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Moody%20Nature%20Vertical%20Phone%20Wallpaper',
  },
  {
    id: 'curated-supercar-gt3-night',
    categoryIds: ['supercars', 'amoled-dark'],
    title: 'Midnight Matte GT3 RS Wet Asphalt Tail Lights — 4K',
    imageUrl: imgCatSupercarNight,
    width: 2160,
    height: 3840,
    dominantColor: '#111114',
    tags: ['supercar', 'car', 'gt3', 'porsche', 'night', 'motorsport'],
    isAmoled: true,
    amoledBlackPercent: 58,
    popularityScore: 97,
    createdAt: CATALOG_EPOCH_BASE + 16 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Supercar%20Vertical%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-vaporwave-horizon-grid',
    categoryIds: ['vaporwave-80s', 'cyberpunk-neon'],
    title: 'Crimson Outrun Horizon Sun & Midnight Grid — Synthwave 4K',
    imageUrl: imgVaporwaveSynth,
    width: 2160,
    height: 3840,
    dominantColor: '#0C0818',
    tags: ['vaporwave', 'synthwave', 'retro', '80s', 'outrun', 'neon'],
    isAmoled: true,
    amoledBlackPercent: 49,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 15 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Retro%20Synthwave%20Vaporwave%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-deep-space-nebula',
    categoryIds: ['space-galaxy', 'amoled-dark'],
    title: 'Ringed Exoplanet & Deep Obsidian Starfield — Cosmos 4K',
    imageUrl: imgCatDeepSpace,
    width: 2160,
    height: 3840,
    dominantColor: '#080915',
    tags: ['space', 'galaxy', 'nebula', 'planet', 'cosmos', 'amoled'],
    isAmoled: true,
    amoledBlackPercent: 69,
    popularityScore: 96,
    createdAt: CATALOG_EPOCH_BASE + 14 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Deep%20Space%20Galaxy%20Phone%20Wallpaper%204K',
  },
  {
    id: 'curated-dark-brutalist-atrium',
    categoryIds: ['architecture', 'minimalist', 'dark-aesthetic'],
    title: 'Brutalist Concrete Monoliths & Amber Light Slit — 4K',
    imageUrl: imgDarkArchitecture,
    width: 2160,
    height: 3840,
    dominantColor: '#14171C',
    tags: ['architecture', 'brutalist', 'concrete', 'dark', 'minimalist', '4k'],
    amoledBlackPercent: 42,
    popularityScore: 95,
    createdAt: CATALOG_EPOCH_BASE + 13 * 3600_000,
    sourceUrl: 'https://www.pinterest.com/search/pins/?q=Dark%20Architecture%20Vertical%20Wallpaper%204K',
  },
];

export const WALLPAPER_CATEGORIES: CuratedCategoryDefinition[] = [
  {
    id: 'amoled-dark',
    label: 'AMOLED Dark 4K',
    query: 'AMOLED Dark Phone Wallpaper 4K',
    includeKeywords: ['amoled', 'oled', 'dark', 'black', 'obsidian', 'noir', 'shadow', 'night', 'midnight', 'minimal'],
    excludeKeywords: ['pastel', 'kawaii', 'pink cute', 'watercolor floral', 'bright white'],
    isAmoled: true,
    palettes: [
      { bg: '#000000', mid: '#09090D', glow: '#D91B42', accent: '#FF335C', rim: '#4C0D1D', title: 'Pitch-Black OLED Crimson Horizon', tags: ['amoled', 'oled', 'dark', 'crimson'], amoledPct: 82 },
      { bg: '#000000', mid: '#060A12', glow: '#0EA5E9', accent: '#38BDF8', rim: '#0B2840', title: 'True Black Cobalt Aura Eclipse', tags: ['amoled', 'black', 'cobalt', 'aura'], amoledPct: 86 },
      { bg: '#000000', mid: '#0A0710', glow: '#8B5CF6', accent: '#C084FC', rim: '#2A124C', title: 'Deep Obsidian Violet Halo', tags: ['amoled', 'obsidian', 'violet', 'oled'], amoledPct: 84 },
      { bg: '#000000', mid: '#060D0B', glow: '#10B981', accent: '#34D399', rim: '#093125', title: 'Pure Black Emerald Filament', tags: ['amoled', 'emerald', 'minimal', 'dark'], amoledPct: 88 },
      { bg: '#000000', mid: '#0D0A06', glow: '#F59E0B', accent: '#FBBF24', rim: '#3D2608', title: 'Matte Onyx Amber Solar Rim', tags: ['amoled', 'onyx', 'amber', 'eclipse'], amoledPct: 85 },
      { bg: '#000000', mid: '#0A0A0C', glow: '#E4E4E7', accent: '#FFFFFF', rim: '#27272A', title: 'Monochrome Silver Arc on True Black', tags: ['amoled', 'monochrome', 'silver', 'oled'], amoledPct: 89 },
    ],
  },
  {
    id: 'cyberpunk-neon',
    label: 'Cyberpunk Neon',
    query: 'Cyberpunk Neon Phone Wallpaper 4K',
    includeKeywords: ['cyberpunk', 'neon', 'tokyo', 'futuristic', 'sci-fi', 'scifi', 'synth', 'hologram', 'city', 'cyber', 'blade'],
    excludeKeywords: ['farmhouse', 'boho', 'cottagecore', 'wedding', 'watercolor flower'],
    isAmoled: true,
    palettes: [
      { bg: '#050711', mid: '#120826', glow: '#06B6D4', accent: '#EC4899', rim: '#3B0764', title: 'Neo-Tokyo Cyan & Magenta Rain', tags: ['cyberpunk', 'neon', 'cyan', 'magenta'], amoledPct: 62 },
      { bg: '#060612', mid: '#1E0836', glow: '#F43F5E', accent: '#22D3EE', rim: '#500724', title: 'Holographic Alley Chrome Reflection', tags: ['cyberpunk', 'hologram', 'neon', 'night'], amoledPct: 58 },
      { bg: '#040814', mid: '#081F36', glow: '#38BDF8', accent: '#A855F7', rim: '#172554', title: 'Shibuya Laser Grid Horizon', tags: ['cyberpunk', 'tokyo', 'neon', 'futuristic'], amoledPct: 60 },
      { bg: '#090412', mid: '#260830', glow: '#E879F9', accent: '#00F5D4', rim: '#4A044E', title: 'Electric Plasma Conduit 2099', tags: ['cyberpunk', 'plasma', 'neon', 'scifi'], amoledPct: 55 },
      { bg: '#050912', mid: '#111827', glow: '#F59E0B', accent: '#06B6D4', rim: '#1E293B', title: 'Dystopian Amber & Teal Skyline', tags: ['cyberpunk', 'skyline', 'neon', 'rain'], amoledPct: 57 },
      { bg: '#04040C', mid: '#180A2E', glow: '#FB7185', accent: '#818CF8', rim: '#312E81', title: 'Midnight Cybernetic Pulse Wave', tags: ['cyberpunk', 'cyber', 'neon', 'dark'], amoledPct: 61 },
    ],
  },
  {
    id: 'liquid-glass',
    label: '3D Liquid Glass',
    query: '3D Liquid Glass iPhone Wallpaper 4K',
    includeKeywords: ['liquid', 'glass', '3d', 'fluid', 'abstract', 'iridescent', 'chrome', 'crystal', 'wave', 'refract', 'render', 'glossy'],
    excludeKeywords: ['quote text', 'meme', 'comic', 'cartoon'],
    isAmoled: true,
    palettes: [
      { bg: '#07060F', mid: '#160E2E', glow: '#A855F7', accent: '#38BDF8', rim: '#3B0764', title: 'Dichroic Prism Fluid Ribbon', tags: ['3d', 'liquid', 'glass', 'iridescent'], amoledPct: 54 },
      { bg: '#05090E', mid: '#0C1E2E', glow: '#22D3EE', accent: '#F472B6', rim: '#164E63', title: 'Molten Sapphire Chrome Silk', tags: ['3d', 'liquid', 'chrome', 'abstract'], amoledPct: 51 },
      { bg: '#0A060B', mid: '#220E24', glow: '#EC4899', accent: '#FBBF24', rim: '#500724', title: 'Opalescent Rose Quartz Caustics', tags: ['3d', 'glass', 'fluid', 'caustics'], amoledPct: 48 },
      { bg: '#060A0B', mid: '#0F2224', glow: '#14B8A6', accent: '#818CF8', rim: '#134E4A', title: 'Refractive Jade Glass Torus', tags: ['3d', 'glass', 'render', 'abstract'], amoledPct: 53 },
      { bg: '#09090D', mid: '#181826', glow: '#C084FC', accent: '#60A5FA', rim: '#312E81', title: 'Obsidian Mercury Liquid Fold', tags: ['3d', 'liquid', 'mercury', 'oled'], amoledPct: 56 },
      { bg: '#0B080A', mid: '#241418', glow: '#FB7185', accent: '#38BDF8', rim: '#4C0519', title: 'Translucent Coral Glass Wave', tags: ['3d', 'liquid', 'glass', 'wave'], amoledPct: 49 },
    ],
  },
  {
    id: 'abstract-gradients',
    label: 'Abstract Gradients',
    query: 'Abstract Mesh Gradient Phone Wallpaper 4K',
    includeKeywords: ['abstract', 'gradient', 'mesh', 'aurora', 'mesh gradient', 'silk', 'color', 'pastel', 'iridescent', 'blur', 'glow'],
    excludeKeywords: ['car', 'watch', 'architecture', 'text'],
    palettes: [
      { bg: '#090D1F', mid: '#1B2B65', glow: '#22D3EE', accent: '#A855F7', rim: '#0F172A', title: 'Boreal Cobalt & Violet Aurora Flow', tags: ['abstract', 'gradient', 'aurora', 'cobalt'], amoledPct: 36 },
      { bg: '#1D100C', mid: '#4D2316', glow: '#F97316', accent: '#FBBF24', rim: '#2A120B', title: 'Copper Terracotta Satin Bloom', tags: ['abstract', 'gradient', 'warm', 'copper'], amoledPct: 19 },
      { bg: '#0B1615', mid: '#143832', glow: '#10B981', accent: '#38BDF8', rim: '#092226', title: 'Seafoam Jade & Azure Mesh Haze', tags: ['abstract', 'gradient', 'emerald', 'mesh'], amoledPct: 28 },
      { bg: '#180B1C', mid: '#3B144A', glow: '#F472B6', accent: '#FB923C', rim: '#1F0C29', title: 'Velvet Rose & Sunset Amber Silk', tags: ['abstract', 'gradient', 'rose', 'sunset'], amoledPct: 24 },
      { bg: '#0D0E14', mid: '#1F2338', glow: '#818CF8', accent: '#2DD4BF', rim: '#111827', title: 'Indigo Twilight Satin Drift', tags: ['abstract', 'gradient', 'indigo', 'minimal'], amoledPct: 34 },
      { bg: '#161311', mid: '#2E251F', glow: '#E7DDD3', accent: '#D97757', rim: '#1F1B18', title: 'Warm Alabaster & Clay Mist', tags: ['abstract', 'gradient', 'clay', 'minimal'], amoledPct: 16 },
    ],
  },
  {
    id: 'minimalist',
    label: 'Minimalist',
    query: 'Minimalist Geometric Phone Wallpaper 4K',
    includeKeywords: ['minimal', 'minimalist', 'geometric', 'clean', 'simple', 'abstract', 'monolith', 'line', 'calm', 'aesthetic', 'modern'],
    excludeKeywords: ['anime', 'supercar', 'gaming', 'cluttered', 'collage'],
    palettes: [
      { bg: '#141517', mid: '#1E2024', glow: '#D4CFC7', accent: '#C86D51', rim: '#33363C', title: 'Swiss Basalt & Terracotta Arc', tags: ['minimalist', 'geometric', 'clean', 'modern'], amoledPct: 26 },
      { bg: '#1A1917', mid: '#282521', glow: '#E6DEC8', accent: '#A68A64', rim: '#3D3830', title: 'Warm Travertine Monolith Curve', tags: ['minimalist', 'warm', 'minimal', 'stone'], amoledPct: 18 },
      { bg: '#0F1312', mid: '#18211E', glow: '#98B4A6', accent: '#D8E3DC', rim: '#273630', title: 'Muted Sage Architectural Plane', tags: ['minimalist', 'sage', 'calm', 'geometric'], amoledPct: 29 },
      { bg: '#111318', mid: '#1B1F28', glow: '#94A3B8', accent: '#E2E8F0', rim: '#2D3444', title: 'Nordic Slate Horizon Line', tags: ['minimalist', 'slate', 'clean', 'minimal'], amoledPct: 27 },
      { bg: '#181615', mid: '#262220', glow: '#E7DDD3', accent: '#D97757', rim: '#3A3431', title: 'Matte Clay & Obsidian Balance', tags: ['minimalist', 'matte', 'geometric', 'editorial'], amoledPct: 22 },
      { bg: '#0E0F11', mid: '#1A1C20', glow: '#CBD5E1', accent: '#F8FAFC', rim: '#2A2D34', title: 'Quiet Monochrome Bauhaus Ring', tags: ['minimalist', 'monochrome', 'bauhaus', 'clean'], amoledPct: 33 },
    ],
  },
  {
    id: 'moody-nature',
    label: 'Minimalist Nature',
    query: 'Minimalist Nature Phone Wallpaper 4K',
    includeKeywords: ['nature', 'forest', 'mountain', 'pine', 'mist', 'fog', 'ocean', 'lake', 'alpine', 'landscape', 'tree', 'nordic', 'waterfall', 'peak'],
    excludeKeywords: ['anime', 'neon', 'cyberpunk', 'supercar', 'watch'],
    palettes: [
      { bg: '#091210', mid: '#122621', glow: '#6EE7B7', accent: '#A7F3D0', rim: '#1C3B33', title: 'Misty Pacific Pine Canopy', tags: ['nature', 'forest', 'mist', 'moody'], amoledPct: 35 },
      { bg: '#0B1016', mid: '#172330', glow: '#93C5FD', accent: '#E2E8F0', rim: '#26384B', title: 'Icelandic Basalt Fjord Fog', tags: ['nature', 'nordic', 'mountain', 'fog'], amoledPct: 29 },
      { bg: '#0E120D', mid: '#1F291D', glow: '#A3E635', accent: '#D9F99D', rim: '#2F3E2C', title: 'Emerald Moss Woodland Dawn', tags: ['nature', 'woodland', 'forest', 'organic'], amoledPct: 26 },
      { bg: '#101215', mid: '#21262D', glow: '#CBD5E1', accent: '#F59E0B', rim: '#323A44', title: 'Alpine Ridge First Light', tags: ['nature', 'alpine', 'peak', 'mountain'], amoledPct: 24 },
      { bg: '#071117', mid: '#0F2430', glow: '#38BDF8', accent: '#7DD3FC', rim: '#1B3B4B', title: 'Midnight Glacial Lake Reflection', tags: ['nature', 'lake', 'ocean', 'moody'], amoledPct: 32 },
      { bg: '#12100E', mid: '#26211D', glow: '#FDBA74', accent: '#FED7AA', rim: '#3D342D', title: 'Autumn Cedar Valley Mist', tags: ['nature', 'valley', 'forest', 'autumn'], amoledPct: 21 },
    ],
  },
  {
    id: 'space-galaxy',
    label: 'Space & Galaxy',
    query: 'Deep Space Galaxy Phone Wallpaper 4K',
    includeKeywords: ['space', 'galaxy', 'nebula', 'planet', 'cosmos', 'star', 'moon', 'astronaut', 'black hole', 'eclipse', 'universe', 'milky way'],
    excludeKeywords: ['car', 'watch', 'interior', 'food'],
    isAmoled: true,
    palettes: [
      { bg: '#03040A', mid: '#0D1029', glow: '#818CF8', accent: '#C084FC', rim: '#1E1B4B', title: 'Deep Orion Nebula Starfield', tags: ['space', 'galaxy', 'nebula', 'cosmos'], amoledPct: 76 },
      { bg: '#020308', mid: '#0A1324', glow: '#38BDF8', accent: '#7DD3FC', rim: '#0C4A6E', title: 'Event Horizon Accretion Ring', tags: ['space', 'black hole', 'cosmos', 'amoled'], amoledPct: 80 },
      { bg: '#05030A', mid: '#1B0D2E', glow: '#F472B6', accent: '#A855F7', rim: '#4C1D95', title: 'Andromeda Violet Dust Cloud', tags: ['space', 'galaxy', 'stars', '4k'], amoledPct: 73 },
      { bg: '#030508', mid: '#101826', glow: '#FBBF24', accent: '#FDE68A', rim: '#374151', title: 'Saturn Eclipse Golden Limb', tags: ['space', 'planet', 'eclipse', 'cosmos'], amoledPct: 75 },
      { bg: '#020507', mid: '#091A22', glow: '#2DD4BF', accent: '#5EEAD4', rim: '#134E4A', title: 'Pulsar Teal Deep Void', tags: ['space', 'nebula', 'amoled', 'stars'], amoledPct: 78 },
      { bg: '#040409', mid: '#141124', glow: '#E2E8F0', accent: '#94A3B8', rim: '#1E293B', title: 'Lunar Crater Terminator Shadow', tags: ['space', 'moon', 'cosmos', 'dark'], amoledPct: 72 },
    ],
  },
  {
    id: 'architecture',
    label: 'Architecture',
    query: 'Dark Architecture Vertical Wallpaper 4K',
    includeKeywords: ['architecture', 'building', 'concrete', 'brutalist', 'facade', 'monolith', 'urban', 'skyscraper', 'bridge', 'arch', 'interior', 'minimal'],
    excludeKeywords: ['anime', 'cartoon', 'galaxy', 'flower'],
    palettes: [
      { bg: '#0D0F12', mid: '#1A1E24', glow: '#CBD5E1', accent: '#F59E0B', rim: '#2C333D', title: 'Brutalist Concrete Skylight Slit', tags: ['architecture', 'brutalist', 'concrete', 'dark'], amoledPct: 44 },
      { bg: '#111214', mid: '#202226', glow: '#E5E7EB', accent: '#9CA3AF', rim: '#343840', title: 'Monolithic Steel Atrium Symmetry', tags: ['architecture', 'monolith', 'minimal', 'urban'], amoledPct: 39 },
      { bg: '#0E1014', mid: '#1C222D', glow: '#93C5FD', accent: '#E2E8F0', rim: '#2A3342', title: 'Midnight Glass Curtain Wall', tags: ['architecture', 'glass', 'skyscraper', 'dark'], amoledPct: 41 },
      { bg: '#141210', mid: '#25211D', glow: '#E7DDD3', accent: '#C86D51', rim: '#3A332D', title: 'Sculptural Limestone Shadow Study', tags: ['architecture', 'limestone', 'editorial', 'minimal'], amoledPct: 24 },
      { bg: '#0B0C0E', mid: '#181A1F', glow: '#D4D4D8', accent: '#A1A1AA', rim: '#27272A', title: 'Spiral Concrete Stairwell Void', tags: ['architecture', 'spiral', 'monochrome', '4k'], amoledPct: 47 },
      { bg: '#0F1214', mid: '#1D2429', glow: '#94A3B8', accent: '#38BDF8', rim: '#2D3740', title: 'Nordic Pavilion Twilight Facade', tags: ['architecture', 'facade', 'twilight', 'modern'], amoledPct: 35 },
    ],
  },
  {
    id: 'anime-lockscreen',
    label: 'Anime Lockscreen',
    query: 'Anime Aesthetic Phone Wallpaper HD',
    includeKeywords: ['anime', 'manga', 'shinkai', 'ghibli', 'samurai', 'tokyo', 'sky', 'clouds', 'sunset', 'cyber', 'illustration', 'art'],
    excludeKeywords: ['car', 'watch', 'interior design', 'kitchen'],
    palettes: [
      { bg: '#0C1226', mid: '#1B2A52', glow: '#FB923C', accent: '#F472B6', rim: '#312E81', title: 'Twilight Comet Sky Silhouette', tags: ['anime', 'sky', 'twilight', 'scenic'], amoledPct: 22 },
      { bg: '#08121E', mid: '#122B45', glow: '#38BDF8', accent: '#FDE68A', rim: '#1E3A5F', title: 'Summer Cloudburst Horizon', tags: ['anime', 'clouds', 'summer', 'aesthetic'], amoledPct: 18 },
      { bg: '#140B1C', mid: '#2B133D', glow: '#F43F5E', accent: '#A855F7', rim: '#4C1D95', title: 'Sakura Midnight Torii Moon', tags: ['anime', 'sakura', 'moon', 'night'], amoledPct: 36 },
      { bg: '#0A101B', mid: '#18243A', glow: '#60A5FA', accent: '#E879F9', rim: '#1E293B', title: 'Starlit Rooftop Overlook', tags: ['anime', 'stars', 'night', 'lockscreen'], amoledPct: 33 },
      { bg: '#170E14', mid: '#321B28', glow: '#F59E0B', accent: '#FB7185', rim: '#581C37', title: 'Golden Hour Train Crossing Glow', tags: ['anime', 'sunset', 'golden', 'scenic'], amoledPct: 20 },
      { bg: '#070D14', mid: '#122230', glow: '#2DD4BF', accent: '#93C5FD', rim: '#164E63', title: 'Rainy Neon Train Window Reflection', tags: ['anime', 'rain', 'aesthetic', 'moody'], amoledPct: 34 },
    ],
  },
  {
    id: 'supercars',
    label: 'Supercars 9:16',
    query: 'Supercar Vertical Phone Wallpaper 4K',
    includeKeywords: ['supercar', 'car', 'porsche', 'ferrari', 'lamborghini', 'gt3', 'bmw', 'mclaren', 'automotive', 'motorsport', 'racing', 'audi', 'bugatti', 'nissan', 'gtr'],
    excludeKeywords: ['anime', 'flower', 'botanical', 'quote', 'interior'],
    isAmoled: true,
    palettes: [
      { bg: '#070709', mid: '#141419', glow: '#EF4444', accent: '#F87171', rim: '#450A0A', title: 'Matte Carbon GT3 Tail Light Streak', tags: ['supercar', 'car', 'gt3', 'night'], amoledPct: 68 },
      { bg: '#08090C', mid: '#161922', glow: '#F59E0B', accent: '#FBBF24', rim: '#451A03', title: 'Midnight Track Amber Headlight Glow', tags: ['supercar', 'motorsport', 'night', '4k'], amoledPct: 64 },
      { bg: '#06080D', mid: '#101827', glow: '#38BDF8', accent: '#7DD3FC', rim: '#0C4A6E', title: 'Wet Asphalt Hypercar Silhouette', tags: ['supercar', 'hypercar', 'rain', 'automotive'], amoledPct: 62 },
      { bg: '#09090B', mid: '#1C1917', glow: '#E4E4E7', accent: '#FFFFFF', rim: '#27272A', title: 'Forged Carbon Studio Rim Light', tags: ['supercar', 'carbon', 'dark', 'luxury'], amoledPct: 66 },
      { bg: '#0A0608', mid: '#210C14', glow: '#E11D48', accent: '#FB7185', rim: '#4C0519', title: 'Crimson Brake Caliper Tunnel Blur', tags: ['supercar', 'racing', 'crimson', 'car'], amoledPct: 63 },
      { bg: '#070A09', mid: '#121E1A', glow: '#10B981', accent: '#34D399', rim: '#064E3B', title: 'British Racing Green Pitlane Night', tags: ['supercar', 'car', 'motorsport', 'dark'], amoledPct: 60 },
    ],
  },
  {
    id: 'vaporwave-80s',
    label: 'Vaporwave 80s',
    query: 'Retro Synthwave Vaporwave Phone Wallpaper 4K',
    includeKeywords: ['vaporwave', 'synthwave', 'retro', '80s', 'outrun', 'neon', 'sunset', 'grid', 'chrome', 'wave', 'aesthetic'],
    excludeKeywords: ['minimal white', 'botanical', 'nature forest'],
    isAmoled: true,
    palettes: [
      { bg: '#090518', mid: '#220B45', glow: '#F43F5E', accent: '#A855F7', rim: '#4C1D95', title: 'Outrun 1984 Crimson Horizon Grid', tags: ['vaporwave', 'synthwave', '80s', 'outrun'], amoledPct: 54 },
      { bg: '#07071A', mid: '#1A1148', glow: '#EC4899', accent: '#22D3EE', rim: '#3B0764', title: 'Chrome Palm Midnight Arcade', tags: ['vaporwave', 'retro', 'neon', 'chrome'], amoledPct: 52 },
      { bg: '#0C061C', mid: '#2E0E4F', glow: '#FB923C', accent: '#E879F9', rim: '#581C87', title: 'Laser Sunset VHS Twilight', tags: ['synthwave', 'sunset', 'retro', '80s'], amoledPct: 47 },
      { bg: '#060A1D', mid: '#131E4A', glow: '#38BDF8', accent: '#F472B6', rim: '#1E3A8A', title: 'Electric Indigo Vector Sea', tags: ['vaporwave', 'vector', 'neon', 'retro'], amoledPct: 50 },
      { bg: '#0D0514', mid: '#310C3A', glow: '#FB7185', accent: '#FDE047', rim: '#701A75', title: 'Miami Midnight Neon Horizon', tags: ['synthwave', 'outrun', '80s', 'neon'], amoledPct: 49 },
      { bg: '#080614', mid: '#1D123B', glow: '#C084FC', accent: '#2DD4BF', rim: '#312E81', title: 'Holographic Cassette Wave', tags: ['vaporwave', 'retro', 'synthwave', '4k'], amoledPct: 53 },
    ],
  },
  {
    id: 'dark-aesthetic',
    label: 'Dark Aesthetic',
    query: 'Dark Aesthetic Gothic Moody Phone Wallpaper 4K',
    includeKeywords: ['dark', 'gothic', 'moody', 'noir', 'black', 'obsidian', 'shadow', 'crimson', 'eclipse', 'aesthetic', 'velvet', 'night'],
    excludeKeywords: ['pastel', 'bright yellow', 'kawaii', 'kids'],
    isAmoled: true,
    palettes: [
      { bg: '#060508', mid: '#170B12', glow: '#BE123C', accent: '#FB7185', rim: '#4C0519', title: 'Velvet Noir Crimson Halo', tags: ['dark', 'gothic', 'moody', 'crimson'], amoledPct: 71 },
      { bg: '#050609', mid: '#12141C', glow: '#94A3B8', accent: '#E2E8F0', rim: '#1E293B', title: 'Midnight Mist Obsidian Silhouette', tags: ['dark', 'noir', 'aesthetic', 'shadow'], amoledPct: 68 },
      { bg: '#08050A', mid: '#1B0F24', glow: '#9333EA', accent: '#C084FC', rim: '#3B0764', title: 'Cathedral Dusk Violet Shadow', tags: ['dark', 'gothic', 'violet', 'moody'], amoledPct: 64 },
      { bg: '#070707', mid: '#161616', glow: '#D4D4D8', accent: '#FAFAFA', rim: '#27272A', title: 'Charcoal Smoke & Silver Grain', tags: ['dark', 'aesthetic', 'monochrome', 'amoled'], amoledPct: 74 },
      { bg: '#090605', mid: '#1F120E', glow: '#EA580C', accent: '#FDBA74', rim: '#431407', title: 'Ember Ash Nocturne Horizon', tags: ['dark', 'ember', 'moody', 'noir'], amoledPct: 66 },
      { bg: '#05080A', mid: '#0E1A22', glow: '#38BDF8', accent: '#94A3B8', rim: '#164E63', title: 'Rainlit Midnight Slate Fog', tags: ['dark', 'rain', 'moody', 'aesthetic'], amoledPct: 65 },
    ],
  },
  {
    id: 'luxury-watches',
    label: 'Luxury & Watches',
    query: 'Luxury Matte Black Gold Phone Wallpaper 4K',
    includeKeywords: ['luxury', 'gold', 'watch', 'marble', 'black gold', 'obsidian', 'titanium', 'carbon', 'horology', 'matte black', 'bespoke', 'rolex', 'omega'],
    excludeKeywords: ['anime', 'cartoon', 'vaporwave', 'kids'],
    isAmoled: true,
    palettes: [
      { bg: '#070707', mid: '#161411', glow: '#D4AF37', accent: '#FDE68A', rim: '#423310', title: 'Matte Obsidian & Brushed 24K Gold', tags: ['luxury', 'gold', 'obsidian', 'amoled'], amoledPct: 73 },
      { bg: '#08080A', mid: '#17171C', glow: '#E4E4E7', accent: '#D4AF37', rim: '#2E2B24', title: 'Skeleton Tourbillon Titanium Dial', tags: ['luxury', 'watch', 'titanium', 'horology'], amoledPct: 69 },
      { bg: '#0A0807', mid: '#1C1612', glow: '#C88A4B', accent: '#F5CBA7', rim: '#452B14', title: 'Rose Gold & Nero Marquina Vein', tags: ['luxury', 'marble', 'gold', 'dark'], amoledPct: 65 },
      { bg: '#060708', mid: '#121519', glow: '#94A3B8', accent: '#E2E8F0', rim: '#262B33', title: 'Forged Carbon & Platinum Bezel', tags: ['luxury', 'carbon', 'platinum', 'minimal'], amoledPct: 71 },
      { bg: '#070606', mid: '#181212', glow: '#B45309', accent: '#FBBF24', rim: '#451A03', title: 'Espresso Leather & Brass Stitch', tags: ['luxury', 'bespoke', 'gold', 'matte'], amoledPct: 67 },
      { bg: '#050606', mid: '#101614', glow: '#D4AF37', accent: '#34D399', rim: '#14332A', title: 'Emerald Sunburst & Obsidian Crown', tags: ['luxury', 'watch', 'gold', 'amoled'], amoledPct: 72 },
    ],
  },
];

export function resolveCategoryForQuery(query: string): CuratedCategoryDefinition | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  // Exact label or query match first
  const exact = WALLPAPER_CATEGORIES.find(
    (c) => c.query.toLowerCase() === q || c.label.toLowerCase() === q || c.id === q
  );
  if (exact) return exact;

  // Strong token match against category keywords
  let bestCat: CuratedCategoryDefinition | null = null;
  let bestScore = 0;

  for (const cat of WALLPAPER_CATEGORIES) {
    let score = 0;
    if (q.includes(cat.label.toLowerCase())) score += 5;
    for (const kw of cat.includeKeywords.slice(0, 7)) {
      if (q.includes(kw)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  return bestScore >= 2 ? bestCat : null;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function renderCuratedEditorialWallpaper(
  width: number,
  height: number,
  palette: CuratedCategoryDefinition['palettes'][number],
  variantIndex: number,
  seed: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const rng = createSeededRng(seed + variantIndex * 7919);

  // Base deep vertical atmospheric gradient (keeps upper third clean for lockscreen clock legibility)
  const baseGrad = ctx.createLinearGradient(0, 0, width * (0.2 + rng() * 0.25), height);
  baseGrad.addColorStop(0, palette.bg);
  baseGrad.addColorStop(0.38, palette.mid);
  baseGrad.addColorStop(0.78, palette.rim);
  baseGrad.addColorStop(1, palette.bg);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  const motif = (variantIndex + Math.floor(rng() * 8)) % 8;
  ctx.save();

  if (motif === 0) {
    // Sweeping refractive orb + caustic halo
    const cx = width * (0.32 + rng() * 0.36);
    const cy = height * (0.54 + rng() * 0.16);
    const rad1 = ctx.createRadialGradient(cx, cy, width * 0.02, cx, cy, width * 0.8);
    rad1.addColorStop(0, palette.accent + 'CC');
    rad1.addColorStop(0.32, palette.glow + '66');
    rad1.addColorStop(0.7, palette.rim + '22');
    rad1.addColorStop(1, 'transparent');
    ctx.fillStyle = rad1;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = palette.accent + '70';
    ctx.lineWidth = Math.max(2, width * 0.0035);
    ctx.beginPath();
    ctx.arc(cx, cy, width * 0.28, 0, Math.PI * 2);
    ctx.stroke();
  } else if (motif === 1) {
    // Silk wave folds across lower two-thirds
    for (let layer = 0; layer < 5; layer++) {
      const yBase = height * (0.42 + layer * 0.11);
      const waveGrad = ctx.createLinearGradient(0, yBase - 180, width, yBase + 260);
      waveGrad.addColorStop(0, palette.bg + '00');
      waveGrad.addColorStop(0.45, (layer % 2 === 0 ? palette.glow : palette.accent) + '60');
      waveGrad.addColorStop(1, palette.bg + 'EE');

      ctx.fillStyle = waveGrad;
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, yBase);
      ctx.bezierCurveTo(
        width * (0.28 + rng() * 0.08),
        yBase - 140 + layer * 28,
        width * (0.65 + rng() * 0.08),
        yBase + 130 - layer * 22,
        width,
        yBase - 40
      );
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    }
  } else if (motif === 2) {
    // Architectural light beam & crescent eclipse
    const beamX = width * (0.42 + rng() * 0.12);
    const beamGrad = ctx.createLinearGradient(beamX, height * 0.25, beamX + width * 0.06, height);
    beamGrad.addColorStop(0, 'transparent');
    beamGrad.addColorStop(0.4, palette.glow + '88');
    beamGrad.addColorStop(0.75, palette.accent + '55');
    beamGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(beamX, height * 0.2, width * 0.1, height * 0.8);

    const cx = width * 0.5;
    const cy = height * 0.54;
    const halo = ctx.createRadialGradient(cx, cy, width * 0.14, cx, cy, width * 0.58);
    halo.addColorStop(0, palette.accent + 'BB');
    halo.addColorStop(0.45, palette.glow + '40');
    halo.addColorStop(1, 'transparent');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = palette.bg;
    ctx.beginPath();
    ctx.arc(cx, cy, width * 0.19, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 3) {
    // Diagonal prism planes with subtle rim lighting
    for (let p = 0; p < 4; p++) {
      const grad = ctx.createLinearGradient(0, height * 0.3, width, height * 0.9);
      grad.addColorStop(0, (p % 2 === 0 ? palette.glow : palette.accent) + '40');
      grad.addColorStop(0.5, palette.rim + '66');
      grad.addColorStop(1, palette.bg + 'DD');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, height * (0.34 + p * 0.14));
      ctx.lineTo(width, height * (0.5 + p * 0.12));
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fill();
    }
  } else if (motif === 4) {
    // Fluid Aurora Mesh Gradient ribbons
    const blobConfigs = [
      { x: 0.25, y: 0.58, r: 0.65, c: palette.glow },
      { x: 0.78, y: 0.72, r: 0.62, c: palette.accent },
      { x: 0.48, y: 0.85, r: 0.58, c: palette.rim },
    ];
    for (const blob of blobConfigs) {
      const bx = width * (blob.x + (rng() - 0.5) * 0.14);
      const by = height * (blob.y + (rng() - 0.5) * 0.1);
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, width * blob.r);
      g.addColorStop(0, blob.c + 'B8');
      g.addColorStop(0.48, blob.c + '44');
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (motif === 5) {
    // Minimalist Alpine Ridges & Horizon Mist
    const sunY = height * 0.48;
    const sunGrad = ctx.createRadialGradient(width * 0.5, sunY, 0, width * 0.5, sunY, width * 0.7);
    sunGrad.addColorStop(0, palette.accent + '88');
    sunGrad.addColorStop(0.5, palette.glow + '33');
    sunGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, width, height);

    for (let ridge = 0; ridge < 4; ridge++) {
      const baseY = height * (0.56 + ridge * 0.1);
      ctx.fillStyle = ridge === 3 ? palette.bg : ridge % 2 === 0 ? palette.rim + 'E0' : palette.mid + 'EC';
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, baseY);
      const steps = 6;
      for (let s = 1; s <= steps; s++) {
        const px = (width / steps) * s;
        const py = baseY + (rng() - 0.5) * height * 0.08 - (s === 3 ? height * 0.04 : 0);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    }
  } else if (motif === 6) {
    // Deep Cosmos Ringed Planet & Starfield
    for (let s = 0; s < 140; s++) {
      const sx = rng() * width;
      const sy = rng() * height * 0.85;
      const sr = 0.6 + rng() * 1.4;
      ctx.fillStyle = `rgba(255,255,255,${0.2 + rng() * 0.65})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    const px = width * 0.5;
    const py = height * 0.62;
    const nebula = ctx.createRadialGradient(px, py, width * 0.08, px, py, width * 0.7);
    nebula.addColorStop(0, palette.glow + '99');
    nebula.addColorStop(0.5, palette.accent + '33');
    nebula.addColorStop(1, 'transparent');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = palette.bg;
    ctx.beginPath();
    ctx.arc(px, py, width * 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = palette.accent + 'AA';
    ctx.lineWidth = Math.max(2, width * 0.006);
    ctx.beginPath();
    ctx.ellipse(px, py, width * 0.36, width * 0.085, -0.22, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Cyberpunk Neon Horizon & Perspective Grid
    const horizonY = height * 0.56;
    const glow = ctx.createRadialGradient(width * 0.5, horizonY, 0, width * 0.5, horizonY, width * 0.65);
    glow.addColorStop(0, palette.accent + 'CC');
    glow.addColorStop(0.45, palette.glow + '55');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = palette.glow + '55';
    ctx.lineWidth = 1.5;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(width * 0.5 + i * width * 0.04, horizonY);
      ctx.lineTo(width * 0.5 + i * width * 0.28, height);
      ctx.stroke();
    }
    for (let row = 1; row <= 7; row++) {
      const t = (row / 7) ** 1.65;
      const y = horizonY + t * (height - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Delicate film grain so gradients never band on OLED displays
  ctx.save();
  for (let i = 0; i < 1400; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const size = 1 + rng() * 1.6;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.92);
}

function mapAssetToPinItem(
  asset: CuratedPortraitAsset,
  overrideCategory?: string
): PinItem {
  return {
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
    category: overrideCategory || asset.categoryIds[0],
    isAmoled: asset.isAmoled,
    amoledBlackPercent: asset.amoledBlackPercent,
    popularityScore: asset.popularityScore,
    createdAt: asset.createdAt || CATALOG_EPOCH_BASE,
    dualPair:
      CURATED_DUAL_PAIRS_BY_PIN_ID[asset.id] ||
      createSynthesizedDualPair(
        asset.id,
        asset.title,
        asset.imageUrl,
        overrideCategory || asset.categoryIds[0],
        asset.dominantColor,
        asset.width,
        asset.height
      ),
  };
}

/**
 * Generates a rich, cross-category client-side Discover catalog (40+ high-res vertical wallpapers)
 * spanning AMOLED Dark 4K, Cyberpunk Neon, 3D Liquid Glass, Minimalist Nature,
 * Abstract Gradients, Space, Architecture, and more.
 * Shuffled per sessionSeed via Fisher-Yates, with seen wallpapers pushed lower.
 */
export function generateDiscoverCatalogPins(
  sessionSeed: number = createSessionSeed(),
  seenIds?: ReadonlySet<string> | null
): PinItem[] {
  const pins: PinItem[] = CURATED_PORTRAIT_ASSETS.map((asset) => mapAssetToPinItem(asset));

  const verticalResolutions: Array<[number, number, number, number]> = [
    [1080, 1920, 2160, 3840], // 9:16 4K
    [1080, 2340, 1440, 3120], // 9:19.5 2K+
    [1080, 2400, 1440, 3200], // 9:20 2K+
  ];

  // Add 18 freshly seeded studio-crafted vertical wallpapers distributed evenly across all categories
  if (typeof document !== 'undefined') {
    const rng = createSeededRng(sessionSeed ^ 0x517cc1b7);
    const featuredCategoryOrder = fisherYatesShuffle(WALLPAPER_CATEGORIES, sessionSeed ^ 0xa5a5a5a5);

    featuredCategoryOrder.forEach((cat, catIdx) => {
      // Pick 2 distinct palettes per category dynamically using the session seed
      const shuffledPalettes = fisherYatesShuffle(
        cat.palettes,
        (sessionSeed + catIdx * 131) >>> 0
      ).slice(0, 2);

      shuffledPalettes.forEach((palette, pIdx) => {
        const resTuple =
          verticalResolutions[(catIdx + pIdx) % verticalResolutions.length];
        const [renderW, renderH, metaW, metaH] = resTuple;
        const variantIdx = (catIdx * 3 + pIdx + Math.floor(rng() * 8)) % 8;
        const dataUrl = renderCuratedEditorialWallpaper(
          Math.round(renderW * 0.62),
          Math.round(renderH * 0.62),
          palette,
          variantIdx,
          sessionSeed + catIdx * 977 + pIdx * 313
        );
        if (!dataUrl) return;

        const paletteKey = palette.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 24);
        const pinId = `studio-edition-${cat.id}-${paletteKey}`;
        const pinTitle = `${palette.title} — ${cat.label}`;

        pins.push({
          id: pinId,
          title: pinTitle,
          imageUrl: dataUrl,
          fallbackUrl: dataUrl,
          width: metaW,
          height: metaH,
          dominantColor: palette.bg,
          sourceUrl: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(cat.query)}`,
          isHdOriginal: true,
          tags: [...palette.tags, '4k', 'mobile'],
          category: cat.id,
          isAmoled: Boolean(cat.isAmoled || palette.bg === '#000000'),
          amoledBlackPercent: palette.amoledPct,
          popularityScore: 86 + ((catIdx + pIdx) % 11),
          createdAt: CATALOG_EPOCH_BASE + (42 - catIdx - pIdx) * 1800_000,
          dualPair: createSynthesizedDualPair(
            pinId,
            pinTitle,
            dataUrl,
            cat.id,
            palette.bg,
            metaW,
            metaH
          ),
        });
      });
    });
  }

  const shuffled = fisherYatesShuffle(pins, sessionSeed);
  return deprioritizeSeenPins(shuffled, seenIds);
}

/**
 * Generates an additional paginated batch (15 distinct vertical wallpapers) for infinite scroll
 * when live endpoints reach their cursor end, are rate-limited, or the app is offline.
 */
export function generateDiscoverCatalogPage(
  page: number,
  sessionSeed: number = createSessionSeed(),
  seenIds?: ReadonlySet<string> | null
): PinItem[] {
  if (typeof document === 'undefined' || page <= 1) return [];

  const pageSeed = (sessionSeed ^ Math.imul(page, 0x9e3779b9)) >>> 0;
  const rng = createSeededRng(pageSeed);
  const verticalResolutions: Array<[number, number, number, number]> = [
    [1080, 1920, 2160, 3840],
    [1080, 2340, 1440, 3120],
    [1080, 2400, 1440, 3200],
  ];

  const categories = fisherYatesShuffle(WALLPAPER_CATEGORIES, pageSeed ^ 0x243f6a88);
  const pins: PinItem[] = [];

  for (let i = 0; i < 15; i++) {
    const cat = categories[i % categories.length];
    const paletteIdx = (page * 3 + Math.floor(i / categories.length) + i) % cat.palettes.length;
    const palette = cat.palettes[paletteIdx];
    const [renderW, renderH, metaW, metaH] =
      verticalResolutions[(i + page) % verticalResolutions.length];
    const variantIdx = (page * 5 + i + Math.floor(rng() * 8)) % 8;

    const dataUrl = renderCuratedEditorialWallpaper(
      Math.round(renderW * 0.6),
      Math.round(renderH * 0.6),
      palette,
      variantIdx,
      pageSeed + i * 1103
    );
    if (!dataUrl) continue;

    const pinId = `studio-page-${page}-${cat.id}-${paletteIdx}-${i}`;
    const pinTitle = `${palette.title} · Edition ${page} — ${cat.label}`;

    pins.push({
      id: pinId,
      title: pinTitle,
      imageUrl: dataUrl,
      fallbackUrl: dataUrl,
      width: metaW,
      height: metaH,
      dominantColor: palette.bg,
      sourceUrl: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(cat.query)}`,
      isHdOriginal: true,
      tags: [...palette.tags, '4k', 'mobile'],
      category: cat.id,
      isAmoled: Boolean(cat.isAmoled || palette.bg === '#000000'),
      amoledBlackPercent: palette.amoledPct,
      popularityScore: 80 + ((page + i) % 16),
      createdAt: CATALOG_EPOCH_BASE + (100 - page * 12 - i) * 900_000,
      dualPair:
        i % 4 === 0
          ? createSynthesizedDualPair(
              pinId,
              pinTitle,
              dataUrl,
              cat.id,
              palette.bg,
              metaW,
              metaH
            )
          : undefined,
    });
  }

  const shuffled = fisherYatesShuffle(pins, pageSeed ^ 0x85ebca6b);
  return deprioritizeSeenPins(shuffled, seenIds);
}

/**
 * Generates an editorial-grade, portrait-only (9:16 to 9:20) curated mobile wallpaper set
 * strictly matched to the active category/query for offline or failed-network fallback.
 */
export function generatePreviewPins(
  query: string,
  sessionSeed?: number,
  seenIds?: ReadonlySet<string> | null
): PinItem[] {
  const cleanQuery = query.trim() || 'Fresh Mix';
  const normalized = cleanQuery.toLowerCase();

  if (
    normalized === 'fresh mix' ||
    normalized === '__discover_mix__' ||
    normalized === 'discover fresh mix'
  ) {
    return generateDiscoverCatalogPins(sessionSeed ?? createSessionSeed(), seenIds);
  }

  const matchedCategory = resolveCategoryForQuery(cleanQuery);
  const queryTokens = cleanQuery
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  // 1. Prioritize curated high-resolution vertical local photography matching this category
  const primaryAssets = matchedCategory
    ? CURATED_PORTRAIT_ASSETS.filter((asset) => asset.categoryIds.includes(matchedCategory.id))
    : CURATED_PORTRAIT_ASSETS.filter((asset) =>
        queryTokens.some(
          (tok) =>
            asset.title.toLowerCase().includes(tok) ||
            asset.tags.some((t) => t.includes(tok) || tok.includes(t))
        )
      );

  const selectedAssets =
    primaryAssets.length > 0 ? primaryAssets : CURATED_PORTRAIT_ASSETS.slice(0, 10);

  const pins: PinItem[] = selectedAssets.map((asset) =>
    mapAssetToPinItem(asset, matchedCategory?.id || asset.categoryIds[0])
  );

  // 2. Append strictly portrait (9:16 and 9:19.5 / 9:20) high-resolution studio editions for this exact category
  const activeCategory = matchedCategory || WALLPAPER_CATEGORIES[0];
  const baseSeed = (hashString(cleanQuery) ^ (sessionSeed ?? 0)) >>> 0;
  // Strict mobile vertical aspect ratios only: 9:16 (0.5625), 9:19.5 (0.4615), 9:20 (0.45)
  const verticalResolutions: Array<[number, number, number, number]> = [
    [1080, 1920, 2160, 3840], // 9:16 4K
    [1080, 2340, 1440, 3120], // 9:19.5 2K+
    [1080, 2400, 1440, 3200], // 9:20 2K+
    [1080, 1920, 2160, 3840], // 9:16 4K
    [1080, 2340, 1440, 3120], // 9:19.5 2K+
    [1080, 1920, 2160, 3840], // 9:16 4K
  ];

  if (typeof document !== 'undefined') {
    activeCategory.palettes.forEach((palette, idx) => {
      const [renderW, renderH, metaW, metaH] =
        verticalResolutions[idx % verticalResolutions.length];
      const dataUrl = renderCuratedEditorialWallpaper(
        Math.round(renderW * 0.65),
        Math.round(renderH * 0.65),
        palette,
        idx,
        baseSeed
      );
      if (!dataUrl) return;
      const pinId = `curated-${activeCategory.id}-${idx}`;
      const pinTitle = `${palette.title} — ${activeCategory.label}`;
      pins.push({
        id: pinId,
        title: pinTitle,
        imageUrl: dataUrl,
        fallbackUrl: dataUrl,
        width: metaW,
        height: metaH,
        dominantColor: palette.bg,
        sourceUrl: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(cleanQuery)}`,
        isHdOriginal: true,
        tags: [...palette.tags, '4k', 'mobile'],
        category: activeCategory.id,
        isAmoled: Boolean(activeCategory.isAmoled || palette.bg === '#000000'),
        amoledBlackPercent: palette.amoledPct,
        popularityScore: 90 - idx * 2,
        createdAt: CATALOG_EPOCH_BASE + (20 - idx) * 3600_000,
        // Curate Dual Pairs on the top 2 studio editions per category as well
        dualPair:
          idx < 2
            ? createSynthesizedDualPair(
                pinId,
                pinTitle,
                dataUrl,
                activeCategory.id,
                palette.bg,
                metaW,
                metaH
              )
            : undefined,
      });
    });
  }

  const ordered = sessionSeed ? fisherYatesShuffle(pins, sessionSeed) : pins;
  return deprioritizeSeenPins(ordered, seenIds);
}
