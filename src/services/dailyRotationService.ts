import {
  DailyWallpaperConfig,
  PinItem,
  RotationCadence,
  SmartCollection,
} from '../types/pin';

export const DAILY_WALLPAPER_STORAGE_KEY = 'pingrab_daily_wallpaper_v1';

export const DEFAULT_DAILY_WALLPAPER_CONFIG: DailyWallpaperConfig = {
  enabled: false,
  source: 'all-stash',
  includePhotos: true,
  includeVideos: true,
  cadence: 'daily-hour',
  dailyHour: 7, // 7:00 AM default
  seenPinIds: [],
  activePinId: null,
  activePinSnapshot: null,
  lastRotatedAt: null,
  nextScheduledAt: null,
};

export function computeNextScheduledAt(
  cadence: RotationCadence,
  dailyHour: number,
  fromTs: number = Date.now()
): number | null {
  if (cadence === 'on-app-open') return null;
  if (cadence === 'every-12h') return fromTs + 12 * 60 * 60 * 1000;
  if (cadence === 'every-24h') return fromTs + 24 * 60 * 60 * 1000;

  // 'daily-hour': next occurrence of dailyHour:00 local time strictly after fromTs
  const next = new Date(fromTs);
  next.setMinutes(0, 0, 0);
  next.setHours(Math.max(0, Math.min(23, Math.floor(dailyHour))));
  if (next.getTime() <= fromTs) {
    next.setDate(next.getDate() + 1);
  }
  return next.getTime();
}

export function getDailyWallpaperConfig(): DailyWallpaperConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_DAILY_WALLPAPER_CONFIG };
    }
    const raw = window.localStorage.getItem(DAILY_WALLPAPER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DAILY_WALLPAPER_CONFIG };
    const parsed = JSON.parse(raw) as Partial<DailyWallpaperConfig>;
    return {
      ...DEFAULT_DAILY_WALLPAPER_CONFIG,
      ...parsed,
      seenPinIds: Array.isArray(parsed.seenPinIds)
        ? parsed.seenPinIds.filter((id): id is string => typeof id === 'string')
        : [],
      dailyHour:
        typeof parsed.dailyHour === 'number' && parsed.dailyHour >= 0 && parsed.dailyHour <= 23
          ? Math.floor(parsed.dailyHour)
          : DEFAULT_DAILY_WALLPAPER_CONFIG.dailyHour,
    };
  } catch {
    return { ...DEFAULT_DAILY_WALLPAPER_CONFIG };
  }
}

export function saveDailyWallpaperConfig(config: DailyWallpaperConfig): DailyWallpaperConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DAILY_WALLPAPER_STORAGE_KEY, JSON.stringify(config));
    }
  } catch {
    // Ignore storage errors
  }
  return config;
}

export function isPinVideo(pin: PinItem): boolean {
  return pin.mediaType === 'video' || Boolean(pin.videoUrl);
}

export function getEligibleRotationPins(
  config: DailyWallpaperConfig,
  favorites: PinItem[],
  collections: SmartCollection[],
  extraKnownPins: PinItem[] = []
): PinItem[] {
  // Build map of all known pins so collections resolve cleanly
  const knownMap = new Map<string, PinItem>();
  for (const p of extraKnownPins) knownMap.set(p.id, p);
  for (const p of favorites) knownMap.set(p.id, p);

  let pool: PinItem[] = [];
  if (config.source === 'all-stash') {
    pool = favorites.length > 0 ? [...favorites] : [...extraKnownPins];
  } else {
    const col = collections.find((c) => c.id === config.source);
    if (col) {
      pool = col.pinIds
        .map((id) => knownMap.get(id))
        .filter((p): p is PinItem => Boolean(p));
    }
  }

  // Deduplicate by ID
  const deduped: PinItem[] = [];
  const seen = new Set<string>();
  for (const pin of pool) {
    if (!seen.has(pin.id)) {
      seen.add(pin.id);
      deduped.push(pin);
    }
  }

  return deduped.filter((pin) => {
    const video = isPinVideo(pin);
    if (video) return config.includeVideos;
    return config.includePhotos;
  });
}

export function isRotationDue(
  config: DailyWallpaperConfig,
  trigger: 'mount' | 'visibility',
  now: number = Date.now()
): boolean {
  if (!config.enabled) return false;
  if (!config.activePinId || !config.lastRotatedAt) return true;

  if (config.cadence === 'on-app-open') {
    // Rotate on initial app mount, or when returning after > 60 seconds away
    if (trigger === 'mount') return true;
    return now - config.lastRotatedAt >= 60_000;
  }

  if (config.nextScheduledAt && now >= config.nextScheduledAt) {
    return true;
  }

  // Safety fallback if nextScheduledAt was missing
  if (config.cadence === 'every-12h') {
    return now - config.lastRotatedAt >= 12 * 60 * 60 * 1000;
  }
  if (config.cadence === 'every-24h') {
    return now - config.lastRotatedAt >= 24 * 60 * 60 * 1000;
  }

  // daily-hour check
  const todayTarget = new Date(now);
  todayTarget.setHours(config.dailyHour, 0, 0, 0);
  return now >= todayTarget.getTime() && config.lastRotatedAt < todayTarget.getTime();
}

/**
 * Non-repeating shuffle queue (`seenPinIds`):
 * Cycles through every eligible pin in the pool before resetting and starting a fresh shuffle.
 */
export function rotateDailyWallpaper(
  config: DailyWallpaperConfig,
  eligiblePins: PinItem[],
  now: number = Date.now()
): { config: DailyWallpaperConfig; selectedPin: PinItem | null; cycleReset: boolean } {
  if (eligiblePins.length === 0) {
    return { config, selectedPin: null, cycleReset: false };
  }

  const eligibleIds = new Set(eligiblePins.map((p) => p.id));
  const prunedSeen = config.seenPinIds.filter((id) => eligibleIds.has(id));
  const seenSet = new Set(prunedSeen);

  let unseen = eligiblePins.filter((p) => !seenSet.has(p.id));
  let cycleReset = false;
  let nextSeen = [...prunedSeen];

  if (unseen.length === 0) {
    // Full cycle completed — reset queue while avoiding immediate back-to-back repeat
    cycleReset = true;
    nextSeen = [];
    unseen =
      eligiblePins.length > 1 && config.activePinId
        ? eligiblePins.filter((p) => p.id !== config.activePinId)
        : [...eligiblePins];
  }

  const picked = unseen[Math.floor(Math.random() * unseen.length)] || eligiblePins[0];
  nextSeen.push(picked.id);

  const nextConfig: DailyWallpaperConfig = {
    ...config,
    seenPinIds: nextSeen,
    activePinId: picked.id,
    activePinSnapshot: picked,
    lastRotatedAt: now,
    nextScheduledAt: computeNextScheduledAt(config.cadence, config.dailyHour, now),
  };

  saveDailyWallpaperConfig(nextConfig);
  return { config: nextConfig, selectedPin: picked, cycleReset };
}

export function checkAndRunScheduledRotation(
  favorites: PinItem[],
  collections: SmartCollection[],
  trigger: 'mount' | 'visibility',
  extraKnownPins: PinItem[] = []
): { config: DailyWallpaperConfig; rotated: boolean; selectedPin: PinItem | null } {
  const current = getDailyWallpaperConfig();
  if (!current.enabled) {
    return { config: current, rotated: false, selectedPin: current.activePinSnapshot };
  }

  const eligible = getEligibleRotationPins(current, favorites, collections, extraKnownPins);
  if (eligible.length === 0) {
    return { config: current, rotated: false, selectedPin: current.activePinSnapshot };
  }

  const now = Date.now();
  if (isRotationDue(current, trigger, now)) {
    const res = rotateDailyWallpaper(current, eligible, now);
    return { config: res.config, rotated: Boolean(res.selectedPin), selectedPin: res.selectedPin };
  }

  return { config: current, rotated: false, selectedPin: current.activePinSnapshot };
}

export function formatHour12(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}
