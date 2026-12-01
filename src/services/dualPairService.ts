import { DualWallpaperHomeFilter, DualWallpaperPair, PinItem } from '../types/pin';
import { applyOledCrushToImageData, loadCorsSafeImage } from './amoledMeterService';

/**
 * Curated Dual Wallpaper Pairs linking bold Lock Screen artwork with
 * softer, blurred, or lower-contrast matching Home Screen companions
 * so app icons & widgets remain crisp and legible.
 */
export const CURATED_DUAL_PAIRS_BY_PIN_ID: Record<string, DualWallpaperPair> = {
  'curated-amoled-crimson-silk': {
    pairId: 'pair-amoled-crimson-silk',
    pairName: 'Obsidian Crimson Silk Duo',
    category: 'amoled-dark',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Obsidian Crimson Silk — Soft Matte Home',
      imageUrl: '/src/assets/images/pin_aesthetic_wallpaper_1794872455350.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#050304',
      styleLabel: 'Soft Frosted Matte · Icon-Safe',
      homeFilter: {
        blurPx: 26,
        brightness: 0.62,
        contrast: 0.88,
        saturate: 0.82,
        tintOverlay: 'rgba(4, 2, 4, 0.42)',
      },
    },
  },
  'curated-luxury-obsidian-gold': {
    pairId: 'pair-luxury-obsidian-gold',
    pairName: 'Obsidian & 24K Gold Duo',
    category: 'amoled-dark',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Obsidian Gold — Deep Velvet Home',
      imageUrl: '/src/assets/images/luxury_obsidian_gold_1795750249826.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#050505',
      styleLabel: 'Velvet Dimmed · Icon-Safe',
      homeFilter: {
        blurPx: 24,
        brightness: 0.64,
        contrast: 0.86,
        saturate: 0.8,
        tintOverlay: 'rgba(5, 5, 5, 0.40)',
      },
    },
  },
  'curated-gothic-eclipse-spires': {
    pairId: 'pair-gothic-eclipse',
    pairName: 'Crimson Eclipse Spires Duo',
    category: 'amoled-dark',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Crimson Eclipse — Midnight Mist Home',
      imageUrl: '/src/assets/images/dark_gothic_aesthetic_1795750278122.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#040406',
      styleLabel: 'Atmospheric Blur · Icon-Safe',
      homeFilter: {
        blurPx: 28,
        brightness: 0.6,
        contrast: 0.85,
        saturate: 0.78,
        tintOverlay: 'rgba(4, 4, 7, 0.44)',
      },
    },
  },
  'curated-cyberpunk-tokyo-rain': {
    pairId: 'pair-cyberpunk-tokyo',
    pairName: 'Neon Tokyo Midnight Duo',
    category: 'cyberpunk-neon',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Neon Tokyo — Bokeh Rain Home',
      imageUrl: '/src/assets/images/cyberpunk_neon_vertical_1795750244998.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#060A12',
      styleLabel: 'Neon Bokeh Blur · Low-Glare',
      homeFilter: {
        blurPx: 30,
        brightness: 0.62,
        contrast: 0.84,
        saturate: 0.86,
        tintOverlay: 'rgba(6, 10, 18, 0.42)',
      },
    },
  },
  'curated-3d-liquid-glass': {
    pairId: 'pair-3d-liquid-glass',
    pairName: 'Dichroic Liquid Glass Duo',
    category: 'liquid-glass',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Dichroic Glass — Frosted Refraction Home',
      imageUrl: '/src/assets/images/cat_liquid_glass_1794931010010.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#0B0714',
      styleLabel: 'Frosted Glass Blur · Crisp Icons',
      homeFilter: {
        blurPx: 32,
        brightness: 0.68,
        contrast: 0.85,
        saturate: 0.85,
        tintOverlay: 'rgba(10, 6, 18, 0.36)',
      },
    },
  },
  'curated-minimalist-basalt-monolith': {
    pairId: 'pair-minimalist-basalt',
    pairName: 'Basalt & Alabaster Duo',
    category: 'minimalist',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Basalt Monolith — Quiet Matte Home',
      imageUrl: '/src/assets/images/minimalist_monolith_vertical_1795750246513.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#191918',
      styleLabel: 'Soft Studio Matte · Calm Grid',
      homeFilter: {
        blurPx: 26,
        brightness: 0.74,
        contrast: 0.84,
        saturate: 0.85,
        tintOverlay: 'rgba(18, 18, 17, 0.30)',
      },
    },
  },
  'curated-anime-twilight-clouds': {
    pairId: 'pair-anime-twilight',
    pairName: 'Twilight Cumulus Duo',
    category: 'anime-lockscreen',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Twilight Horizon — Soft Sky Wash Home',
      imageUrl: '/src/assets/images/cat_anime_scenic_1794931011142.jpg',
      width: 1440,
      height: 2560,
      dominantColor: '#0E1529',
      styleLabel: 'Dreamy Dusk Blur · Icon-Safe',
      homeFilter: {
        blurPx: 28,
        brightness: 0.7,
        contrast: 0.85,
        saturate: 0.88,
        tintOverlay: 'rgba(12, 18, 36, 0.34)',
      },
    },
  },
  'curated-moody-nordic-pines': {
    pairId: 'pair-moody-nordic',
    pairName: 'Nordic Pine Mist Duo',
    category: 'moody-nature',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Nordic Pine Valley — Alpine Fog Home',
      imageUrl: '/src/assets/images/cat_nordic_nature_1794931006497.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#0A1311',
      styleLabel: 'Alpine Mist Blur · Low-Contrast',
      homeFilter: {
        blurPx: 26,
        brightness: 0.68,
        contrast: 0.84,
        saturate: 0.82,
        tintOverlay: 'rgba(8, 16, 14, 0.36)',
      },
    },
  },
  'curated-supercar-gt3-night': {
    pairId: 'pair-supercar-gt3',
    pairName: 'Midnight GT3 RS Duo',
    category: 'supercars',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Midnight GT3 — Asphalt Bokeh Home',
      imageUrl: '/src/assets/images/cat_supercar_night_1794931007662.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#09090B',
      styleLabel: 'Dark Asphalt Blur · Crisp Dock',
      homeFilter: {
        blurPx: 28,
        brightness: 0.6,
        contrast: 0.86,
        saturate: 0.8,
        tintOverlay: 'rgba(8, 8, 10, 0.42)',
      },
    },
  },
  'curated-vaporwave-horizon-grid': {
    pairId: 'pair-vaporwave-outrun',
    pairName: 'Outrun Horizon Synth Duo',
    category: 'vaporwave-80s',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Outrun Horizon — Soft Synth Haze Home',
      imageUrl: '/src/assets/images/vaporwave_synth_vertical_1795750249832.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#080512',
      styleLabel: 'Synth Haze Blur · Low-Glare',
      homeFilter: {
        blurPx: 30,
        brightness: 0.62,
        contrast: 0.85,
        saturate: 0.84,
        tintOverlay: 'rgba(9, 5, 18, 0.40)',
      },
    },
  },
  'curated-deep-space-nebula': {
    pairId: 'pair-deep-space-nebula',
    pairName: 'Exoplanet Cosmos Duo',
    category: 'space-galaxy',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Deep Obsidian Starfield — Void Home',
      imageUrl: '/src/assets/images/cat_deep_space_1794931008238.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#05060E',
      styleLabel: 'Deep Void Blur · OLED Friendly',
      homeFilter: {
        blurPx: 26,
        brightness: 0.6,
        contrast: 0.86,
        saturate: 0.8,
        tintOverlay: 'rgba(4, 5, 12, 0.44)',
      },
    },
  },
  'curated-dark-brutalist-atrium': {
    pairId: 'pair-brutalist-atrium',
    pairName: 'Brutalist Atrium Duo',
    category: 'architecture',
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: 'Brutalist Concrete — Soft Shadow Home',
      imageUrl: '/src/assets/images/dark_architecture_vertical_1795750276851.jpg',
      width: 2160,
      height: 3840,
      dominantColor: '#0E1014',
      styleLabel: 'Soft Concrete Blur · Minimal',
      homeFilter: {
        blurPx: 26,
        brightness: 0.68,
        contrast: 0.85,
        saturate: 0.8,
        tintOverlay: 'rgba(10, 12, 16, 0.36)',
      },
    },
  },
};

const CURATED_DUAL_PAIRS_BY_IMAGE_URL: Record<string, DualWallpaperPair> = Object.values(
  CURATED_DUAL_PAIRS_BY_PIN_ID
).reduce<Record<string, DualWallpaperPair>>((acc, pair) => {
  if (pair.homeWallpaper.imageUrl) {
    acc[pair.homeWallpaper.imageUrl] = pair;
  }
  return acc;
}, {});

/**
 * Resolves a DualWallpaperPair for any pin that carries an explicit `dualPair`
 * or matches one of the curated dual-pair sets by ID or curated image URL.
 */
export function resolveDualPairForPin(pin: PinItem | null | undefined): DualWallpaperPair | null {
  if (!pin || pin.mediaType === 'video' || pin.videoUrl) return null;
  if (pin.dualPair) return pin.dualPair;
  if (CURATED_DUAL_PAIRS_BY_PIN_ID[pin.id]) {
    return CURATED_DUAL_PAIRS_BY_PIN_ID[pin.id];
  }
  if (pin.imageUrl && CURATED_DUAL_PAIRS_BY_IMAGE_URL[pin.imageUrl]) {
    return CURATED_DUAL_PAIRS_BY_IMAGE_URL[pin.imageUrl];
  }
  return null;
}

/**
 * Builds a clean curated dual pair object for synthesized curated studio wallpapers.
 */
export function createSynthesizedDualPair(
  id: string,
  title: string,
  imageUrl: string,
  category: string,
  dominantColor: string,
  width: number,
  height: number
): DualWallpaperPair {
  return {
    pairId: `pair-${id}`,
    pairName: `${title.split('—')[0].trim()} Duo`,
    category,
    lockLabel: 'Lock Wall',
    homeLabel: 'Home Wall',
    homeWallpaper: {
      title: `${title.split('—')[0].trim()} — Soft Home`,
      imageUrl,
      width,
      height,
      dominantColor,
      styleLabel: 'Soft Frosted Blur · Icon-Safe',
      homeFilter: {
        blurPx: 28,
        brightness: 0.64,
        contrast: 0.86,
        saturate: 0.82,
        tintOverlay: 'rgba(5, 6, 10, 0.38)',
      },
    },
  };
}

/**
 * Builds CSS filter string for instant zero-lag preview of a Home companion wall
 * when rendering via GPU-accelerated layer before/alongside canvas export.
 */
export function buildHomeCompanionCssFilter(filter?: DualWallpaperHomeFilter): string | undefined {
  if (!filter) return undefined;
  return `blur(${filter.blurPx}px) brightness(${filter.brightness}) contrast(${filter.contrast}) saturate(${filter.saturate})`;
}

const renderedHomeCompanionCache = new Map<string, string>();

/**
 * Renders the Home Screen companion wallpaper onto an offscreen canvas with its soft blur,
 * lowered contrast, tint scrim, and optional OLED crush + dimming so both preview and
 * downloaded Home Wall files match pixel-for-pixel.
 */
export async function renderHomeCompanionBlob(
  pin: PinItem,
  dualPair: DualWallpaperPair,
  options?: {
    width?: number;
    height?: number;
    dimPercent?: number;
    oledCrush?: boolean;
  }
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const companion = dualPair.homeWallpaper;
  const img = await loadCorsSafeImage(
    companion.imageUrl || pin.imageUrl,
    companion.fallbackUrl || pin.fallbackUrl
  );
  if (!img) return null;

  const targetW = options?.width || companion.width || img.naturalWidth || pin.width || 1080;
  const targetH = options?.height || companion.height || img.naturalHeight || pin.height || 1920;

  // Keep canvas within practical browser limits while staying crisp 2K/4K
  const maxLongEdge = 2560;
  const longest = Math.max(targetW, targetH);
  const scale = longest > maxLongEdge ? maxLongEdge / longest : 1;
  const outW = Math.max(1, Math.round(targetW * scale));
  const outH = Math.max(1, Math.round(targetH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: Boolean(options?.oledCrush) });
  if (!ctx) return null;

  const filter = companion.homeFilter;
  ctx.save();
  if (filter) {
    // Scale blur proportionally to output width so exported file matches preview softness
    const scaledBlur = Math.max(4, Math.round((filter.blurPx / 420) * outW));
    ctx.filter = `blur(${scaledBlur}px) brightness(${filter.brightness}) contrast(${filter.contrast}) saturate(${filter.saturate})`;
    // Slight overscan (1.08x) prevents translucent blur edges around the frame perimeter
    const padX = outW * 0.05;
    const padY = outH * 0.05;
    ctx.drawImage(img, -padX, -padY, outW + padX * 2, outH + padY * 2);
  } else {
    ctx.drawImage(img, 0, 0, outW, outH);
  }
  ctx.restore();

  if (filter?.tintOverlay) {
    ctx.fillStyle = filter.tintOverlay;
    ctx.fillRect(0, 0, outW, outH);
  }

  const dim = Math.max(0, Math.min(80, options?.dimPercent ?? 0));
  if (dim > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${dim / 100})`;
    ctx.fillRect(0, 0, outW, outH);
  }

  if (options?.oledCrush) {
    try {
      const frame = ctx.getImageData(0, 0, outW, outH);
      applyOledCrushToImageData(frame, 1);
      ctx.putImageData(frame, 0, 0);
    } catch {
      // ignore if canvas cannot be read
    }
  }

  return await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.94)
  );
}

/**
 * Generates and caches a crisp preview data URL for the Home Screen companion
 * (used when measuring its AMOLED pixel percentage or displaying with OLED crush).
 */
export async function renderHomeCompanionPreviewUrl(
  pin: PinItem,
  dualPair: DualWallpaperPair,
  options?: { oledCrush?: boolean }
): Promise<string | null> {
  const key = `${dualPair.pairId}|${Boolean(options?.oledCrush)}`;
  const cached = renderedHomeCompanionCache.get(key);
  if (cached) return cached;

  const blob = await renderHomeCompanionBlob(pin, dualPair, {
    width: 720,
    height: 1280,
    oledCrush: options?.oledCrush,
  });
  if (!blob) return null;

  const dataUrl = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });

  if (dataUrl) {
    if (renderedHomeCompanionCache.size > 20) {
      const firstKey = renderedHomeCompanionCache.keys().next().value;
      if (firstKey) renderedHomeCompanionCache.delete(firstKey);
    }
    renderedHomeCompanionCache.set(key, dataUrl);
  }

  return dataUrl;
}
