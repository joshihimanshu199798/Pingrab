import React, { useMemo } from 'react';
import { ArrowUpRight, Flame } from 'lucide-react';
import { prefetchWallpaperImage } from '../services/imagePrefetchService';
import {
  deprioritizeSeenPins,
  fisherYatesShuffle,
} from '../services/previewPinGenerator';
import { PinItem } from '../types/pin';

export interface TrendingTrendItem {
  id: string;
  title: string;
  tagline: string;
  query: string;
  badge: string;
  resBadge: '4K' | '2K';
  isAmoled?: boolean;
  amoledBlackPercent?: number;
  badgeType: 'trending' | 'organic';
  gradient: string;
  imageUrl: string;
  dominantColor: string;
  tags: string[];
}

export const FEATURED_TODAY_TRENDS: TrendingTrendItem[] = [
  {
    id: 'curated-abstract-aurora-gradient',
    title: 'Boreal Aurora Mesh',
    tagline: 'Luminous cobalt, emerald & violet gradients on obsidian',
    query: 'Abstract Mesh Gradient Phone Wallpaper 4K',
    badge: 'Fresh Drop',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 52,
    badgeType: 'trending',
    gradient: 'from-[#070B16] via-[#1B2B65] to-[#0B2840]',
    imageUrl: '/src/assets/images/abstract_aurora_gradient_1796078405329.jpg',
    dominantColor: '#070B16',
    tags: ['abstract', 'gradient', 'aurora', 'cobalt', '4k'],
  },
  {
    id: 'curated-amoled-emerald-orbit',
    title: 'Emerald Orbital Ring',
    tagline: 'True pitch-black OLED void with refractive emerald glass',
    query: 'AMOLED Dark Phone Wallpaper 4K',
    badge: 'AMOLED 4K',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 81,
    badgeType: 'trending',
    gradient: 'from-[#000000] via-[#062C22] to-[#000000]',
    imageUrl: '/src/assets/images/amoled_emerald_orbit_1796078406197.jpg',
    dominantColor: '#000000',
    tags: ['amoled', 'oled', 'emerald', 'glass', '4k'],
  },
  {
    id: 'curated-minimalist-alpine-dawn',
    title: 'Alpine Dawn Peaks',
    tagline: 'Serene mountain ridges wrapped in golden morning mist',
    query: 'Minimalist Nature Phone Wallpaper 4K',
    badge: 'Nature 4K',
    resBadge: '4K',
    amoledBlackPercent: 8,
    badgeType: 'organic',
    gradient: 'from-[#1B2735] via-[#364559] to-[#7D5A4F]',
    imageUrl: '/src/assets/images/minimalist_alpine_dawn_1796078407305.jpg',
    dominantColor: '#364559',
    tags: ['nature', 'minimalist', 'alpine', 'mountain', '4k'],
  },
  {
    id: 'curated-liquid-glass-prism',
    title: 'Coral Dichroic Ribbons',
    tagline: '3D translucent crystal ribbons & warm amber caustics',
    query: '3D Liquid Glass iPhone Wallpaper 4K',
    badge: '3D Glass',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 46,
    badgeType: 'trending',
    gradient: 'from-[#14151A] via-[#2C1A1D] to-[#0F1B2B]',
    imageUrl: '/src/assets/images/liquid_glass_prism_1796078406730.jpg',
    dominantColor: '#14151A',
    tags: ['3d', 'liquid', 'glass', 'crystal', '4k'],
  },
  {
    id: 'curated-space-saturn-nebula',
    title: 'Saturn & Teal Nebula',
    tagline: 'Golden-rimmed ringed planet against deep starry space',
    query: 'Deep Space Galaxy Phone Wallpaper 4K',
    badge: 'Cosmos 4K',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 74,
    badgeType: 'organic',
    gradient: 'from-[#05070C] via-[#0B2530] to-[#1E1B4B]',
    imageUrl: '/src/assets/images/space_saturn_nebula_1796078407901.jpg',
    dominantColor: '#05070C',
    tags: ['space', 'galaxy', 'planet', 'nebula', 'amoled'],
  },
  {
    id: 'curated-arch-travertine-curves',
    title: 'Sunlit Travertine Arches',
    tagline: 'Minimalist concrete curves against twilight cobalt sky',
    query: 'Dark Architecture Vertical Wallpaper 4K',
    badge: 'Editorial 4K',
    resBadge: '4K',
    amoledBlackPercent: 12,
    badgeType: 'organic',
    gradient: 'from-[#162336] via-[#283A52] to-[#594230]',
    imageUrl: '/src/assets/images/modern_arch_curves_1796078407769.jpg',
    dominantColor: '#283A52',
    tags: ['architecture', 'minimalist', 'arch', 'travertine', '4k'],
  },
  {
    id: 'curated-cyberpunk-chrome-rain',
    title: 'Chrome Canyon Rain',
    tagline: 'Wet obsidian towers glowing with cyan & amber neon',
    query: 'Cyberpunk Neon Phone Wallpaper 4K',
    badge: 'Trending',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 56,
    badgeType: 'trending',
    gradient: 'from-[#0A131C] via-[#12263A] to-[#2B1233]',
    imageUrl: '/src/assets/images/cyberpunk_chrome_rain_1796078408955.jpg',
    dominantColor: '#0A131C',
    tags: ['cyberpunk', 'neon', 'skyline', 'rain', '4k'],
  },
  {
    id: 'curated-amoled-cobalt-eclipse',
    title: 'Cobalt Corona Eclipse',
    tagline: 'Pure black OLED silhouette with electric cobalt flare',
    query: 'AMOLED Dark Phone Wallpaper 4K',
    badge: 'AMOLED 4K',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 84,
    badgeType: 'trending',
    gradient: 'from-[#000000] via-[#0B1B4A] to-[#000000]',
    imageUrl: '/src/assets/images/amoled_cobalt_eclipse_1796078425583.jpg',
    dominantColor: '#000000',
    tags: ['amoled', 'oled', 'cobalt', 'eclipse', '4k'],
  },
  {
    id: 'curated-abstract-warm-terracotta',
    title: 'Terracotta Silk Flow',
    tagline: 'Warm copper & burnt amber satin light waves',
    query: 'Abstract Mesh Gradient Phone Wallpaper 4K',
    badge: 'Editorial 4K',
    resBadge: '4K',
    amoledBlackPercent: 18,
    badgeType: 'organic',
    gradient: 'from-[#2A120B] via-[#592616] to-[#3B1C12]',
    imageUrl: '/src/assets/images/abstract_warm_terracotta_1796078425029.jpg',
    dominantColor: '#3B1C12',
    tags: ['abstract', 'gradient', 'terracotta', 'copper', '4k'],
  },
  {
    id: 'curated-minimalist-sea-stacks',
    title: 'Basalt Sea Stacks',
    tagline: 'Silky misty Nordic ocean & calm silver horizon',
    query: 'Minimalist Nature Phone Wallpaper 4K',
    badge: 'Nature 4K',
    resBadge: '4K',
    amoledBlackPercent: 14,
    badgeType: 'organic',
    gradient: 'from-[#1F2933] via-[#2E3945] to-[#111820]',
    imageUrl: '/src/assets/images/minimalist_sea_stacks_1796078425068.jpg',
    dominantColor: '#2E3945',
    tags: ['nature', 'minimalist', 'ocean', 'nordic', '4k'],
  },
  {
    id: 'curated-liquid-glass-sapphire',
    title: 'Frosted Sapphire Wave',
    tagline: 'Iridescent silver & sapphire 3D glass folds',
    query: '3D Liquid Glass iPhone Wallpaper 4K',
    badge: '3D Glass',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 48,
    badgeType: 'trending',
    gradient: 'from-[#0A101D] via-[#17284A] to-[#0A101D]',
    imageUrl: '/src/assets/images/liquid_glass_sapphire_1796078425185.jpg',
    dominantColor: '#0A101D',
    tags: ['3d', 'liquid', 'glass', 'sapphire', '4k'],
  },
  {
    id: 'curated-arch-spiral-atrium',
    title: 'Spiral Atrium Skylight',
    tagline: 'Symmetrical brutalist concrete & cool steel zenith',
    query: 'Dark Architecture Vertical Wallpaper 4K',
    badge: 'Editorial 4K',
    resBadge: '4K',
    amoledBlackPercent: 38,
    badgeType: 'organic',
    gradient: 'from-[#0D0F12] via-[#1C222B] to-[#0D0F12]',
    imageUrl: '/src/assets/images/arch_spiral_atrium_1796078426066.jpg',
    dominantColor: '#13161B',
    tags: ['architecture', 'brutalist', 'spiral', 'dark', '4k'],
  },
  {
    id: 'curated-amoled-crimson-silk',
    title: 'Obsidian & Crimson Silk',
    tagline: 'Pitch-black OLED waves with deep satin highlights',
    query: 'AMOLED Dark Phone Wallpaper 4K',
    badge: 'AMOLED 4K',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 68,
    badgeType: 'trending',
    gradient: 'from-[#090A0D] via-[#1F0910] to-[#3B0A18]',
    imageUrl: '/src/assets/images/pin_aesthetic_wallpaper_1794872455350.jpg',
    dominantColor: '#0A0608',
    tags: ['amoled', 'dark', 'crimson', 'oled', '4k'],
  },
  {
    id: 'curated-supercar-gt3-night',
    title: 'Midnight GT3 Supercar',
    tagline: 'Matte black bodywork & wet asphalt tail light glow',
    query: 'Supercar Vertical Phone Wallpaper 4K',
    badge: 'Motorsports 4K',
    resBadge: '4K',
    isAmoled: true,
    amoledBlackPercent: 58,
    badgeType: 'organic',
    gradient: 'from-[#090A0D] via-[#18181B] to-[#3F0D16]',
    imageUrl: '/src/assets/images/cat_supercar_night_1794931007662.jpg',
    dominantColor: '#111114',
    tags: ['supercar', 'car', 'gt3', 'night', '4k'],
  },
];

export const FEATURED_TODAY_PINS: PinItem[] = FEATURED_TODAY_TRENDS.map((trend, idx) => ({
  id: trend.id,
  title: `${trend.title} — ${trend.tagline}`,
  imageUrl: trend.imageUrl,
  fallbackUrl: trend.imageUrl,
  width: trend.resBadge === '4K' ? 2160 : 1440,
  height: trend.resBadge === '4K' ? 3840 : 2560,
  dominantColor: trend.dominantColor,
  sourceUrl: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(trend.query)}`,
  isHdOriginal: true,
  isAmoled: trend.isAmoled,
  amoledBlackPercent: trend.amoledBlackPercent,
  tags: trend.tags,
  popularityScore: 100 - idx,
}));

interface FeaturedTodaySectionProps {
  activeQuery: string;
  sessionSeed?: number;
  seenPinIds?: ReadonlySet<string>;
  liveFeaturedPins?: PinItem[];
  onSelectTrendQuery: (query: string) => void;
  onPreviewFeaturedPin?: (pin: PinItem, allFeaturedPins: PinItem[]) => void;
}

export const FeaturedTodaySection = React.memo(function FeaturedTodaySection({
  activeQuery,
  sessionSeed = 1,
  seenPinIds,
  liveFeaturedPins,
  onSelectTrendQuery,
  onPreviewFeaturedPin,
}: FeaturedTodaySectionProps) {
  const { orderedTrends, orderedPins } = useMemo(() => {
    const basePaired = FEATURED_TODAY_TRENDS.map((trend, idx) => ({
      id: trend.id,
      trend,
      pin: FEATURED_TODAY_PINS[idx],
    }));

    const existingUrls = new Set(basePaired.map((item) => item.pin.imageUrl));
    const livePaired = (liveFeaturedPins || [])
      .filter((pin) => pin.imageUrl && !existingUrls.has(pin.imageUrl))
      .slice(0, 5)
      .map((pin) => {
        const resBadge: '4K' | '2K' = Math.max(pin.width, pin.height) >= 3000 ? '4K' : '2K';
        const trend: TrendingTrendItem = {
          id: pin.id,
          title: pin.title,
          tagline: `${pin.width}×${pin.height} · Live Community Drop`,
          query: pin.isAmoled ? 'AMOLED Dark Phone Wallpaper 4K' : 'Fresh Mix',
          badge: pin.isAmoled ? 'Live AMOLED' : 'Live Drop',
          resBadge,
          isAmoled: pin.isAmoled,
          amoledBlackPercent: pin.amoledBlackPercent,
          badgeType: 'trending',
          gradient: 'from-[#0A0C12] via-[#171C28] to-[#0A0C12]',
          imageUrl: pin.fallbackUrl || pin.imageUrl,
          dominantColor: pin.dominantColor || '#11151C',
          tags: pin.tags || ['wallpaper', '4k'],
        };
        return {
          id: pin.id,
          trend,
          pin,
        };
      });

    const combined = [...livePaired, ...basePaired];
    const shuffled = fisherYatesShuffle(combined, sessionSeed ^ 0x4f1bbcdc);
    const prioritized = deprioritizeSeenPins(shuffled, seenPinIds);
    return {
      orderedTrends: prioritized.map((item) => item.trend),
      orderedPins: prioritized.map((item) => item.pin),
    };
  }, [sessionSeed, seenPinIds, liveFeaturedPins]);

  return (
    <section
      aria-label="Featured Today Trending Wallpapers"
      className="mx-auto w-full max-w-[1440px] pt-3 pb-1 overflow-hidden"
    >
      <div className="mb-3 flex items-center justify-between gap-3 px-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-amber)] text-[var(--pg-amber-ink)] shadow-pg-sm">
            <Flame className="h-4.5 w-4.5 fill-current" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold tracking-tight text-[var(--pg-ink)] sm:text-lg truncate">
              Featured Today
            </h2>
            <p className="text-xs font-medium text-[var(--pg-muted)] truncate">
              Freshly shuffled 4K vertical wallpapers ready for instant lockscreen preview
            </p>
          </div>
        </div>
      </div>

      {/* Horizontal Scrollable Editorial Featured Cards */}
      <div
        className="flex w-full max-w-full items-center gap-3.5 overflow-x-auto pb-3 no-scrollbar [-webkit-overflow-scrolling:touch] px-3 sm:px-6 lg:px-8"
        style={{
          scrollPaddingInline: '0.75rem',
          scrollSnapType: 'x mandatory',
        }}
      >
        {orderedTrends.map((trend, idx) => {
          const isActive = activeQuery.toLowerCase() === trend.query.toLowerCase();
          const pin = orderedPins[idx];

          return (
            <div
              key={trend.id}
              role="button"
              tabIndex={0}
              onPointerEnter={() => prefetchWallpaperImage(pin)}
              onTouchStart={() => prefetchWallpaperImage(pin)}
              onClick={() => {
                if (onPreviewFeaturedPin) {
                  onPreviewFeaturedPin(pin, orderedPins);
                } else {
                  onSelectTrendQuery(trend.query);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (onPreviewFeaturedPin) {
                    onPreviewFeaturedPin(pin, orderedPins);
                  } else {
                    onSelectTrendQuery(trend.query);
                  }
                }
              }}
              style={{
                scrollSnapAlign: 'start',
                backgroundColor: trend.dominantColor,
              }}
              aria-label={`Preview featured wallpaper: ${trend.title}`}
              className={`group relative flex h-[156px] w-[256px] sm:h-[168px] sm:w-[284px] shrink-0 flex-col justify-between overflow-hidden rounded-[24px] border-[1.5px] p-4 text-left transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] cursor-pointer ${
                isActive
                  ? 'border-[var(--pg-primary)] ring-2 ring-[var(--pg-primary)]/35 shadow-pg-primary'
                  : 'border-[var(--pg-border)] shadow-pg-lg'
              }`}
            >
              <img
                src={trend.imageUrl}
                alt={trend.title}
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
              />
              {/* Crisp bottom & top editorial gradient scrim for badge and title legibility */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-t from-black/85 via-black/30 to-black/20"
              />

              <div className="relative z-10 flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold shadow-pg-sm ${
                      trend.badgeType === 'trending'
                        ? 'bg-[var(--pg-amber)] text-[var(--pg-amber-ink)]'
                        : 'bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                    }`}
                  >
                    {trend.badge}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-black/60 px-2 py-0.5 font-mono text-[9.5px] font-extrabold tracking-wider text-white backdrop-blur-md border border-white/15">
                    {trend.resBadge}
                  </span>
                  {trend.isAmoled && (
                    <span className="inline-flex items-center rounded-full bg-black/70 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-emerald-300 backdrop-blur-md border border-emerald-400/25">
                      AMOLED
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTrendQuery(trend.query);
                  }}
                  title={`Filter Discover feed by ${trend.title}`}
                  aria-label={`Explore ${trend.title} collection`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white shadow-pg-sm backdrop-blur-md transition-colors duration-200 hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] hover:border-transparent cursor-pointer"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="relative z-10 min-w-0">
                <h3 className="font-display text-sm sm:text-base font-bold leading-snug text-white drop-shadow truncate">
                  {trend.title}
                </h3>
                <p className="mt-0.5 line-clamp-1 text-[11px] font-medium text-white/85 drop-shadow">
                  {trend.tagline}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
});
