export type SearchMode = 'live' | 'cached' | 'preview';

export type SortOption =
  | 'fresh'
  | 'popular'
  | 'newest'
  | 'amoled'
  | 'vertical-first'
  | 'highest-res'
  | 'best-match';

export type AspectFilter = 'all' | 'phone-9-16' | 'portrait' | 'square' | 'landscape';

export type ResolutionFilter = 'all' | 'hd-720p' | 'fhd-1080p' | 'qhd-2k' | 'uhd-4k';

export type PreviewFrameMode = 'lockscreen' | 'homescreen' | 'raw' | 'fullscreen';

export type GridDensity = 'standard' | 'compact' | 'ultra';

export type AppTab =
  | 'explore'
  | 'categories'
  | 'studio'
  | 'favorites'
  | 'lockscreen-feed';

export type ThemeVariant =
  | 'amoled'
  | 'dark-slate'
  | 'light'
  | 'system'
  | 'alpine-snow'
  | 'midnight-ridge'
  | 'nanda-devi';

export type DeviceProfileId =
  | 'fhd-plus'
  | '1.5k'
  | 'qhd-plus'
  | 'iphone-pro'
  | 'desktop-4k'
  | 'custom';

export type DefaultPreviewMode = 'clean' | 'home' | 'lock';

export type DownloadFormatQuality = 'png-lossless' | 'jpeg-high' | 'webp-optimized';

export interface UserSettings {
  themeVariant: ThemeVariant;
  accentColor: string;
  dynamicWallpaperAccent: boolean;
  gridDensity: GridDensity;
  deviceProfileId: DeviceProfileId;
  deviceWidth: number;
  deviceHeight: number;
  defaultPreviewMode: DefaultPreviewMode;
  downloadFormat: DownloadFormatQuality;
  smartFilename: boolean;
  hapticsEnabled: boolean;
  preferOriginalQuality: boolean;
  skipDuplicateDownloads: boolean;
}

export interface FeedFilterConfig {
  cleanFeedEnabled: boolean;
  mobilePortraitRatioMax: number;
  blockedDomains: string[];
  blockedKeywords: string[];
}

export interface DualWallpaperHomeFilter {
  blurPx: number;
  brightness: number; // e.g. 0.72
  contrast: number; // e.g. 0.86
  saturate: number; // e.g. 0.88
  tintOverlay?: string; // e.g. 'rgba(6, 8, 12, 0.34)'
}

export interface DualWallpaperCompanion {
  title: string;
  imageUrl: string;
  fallbackUrl?: string;
  width?: number;
  height?: number;
  dominantColor?: string;
  styleLabel: string;
  homeFilter?: DualWallpaperHomeFilter;
}

export interface DualWallpaperPair {
  pairId: string;
  pairName: string;
  category: string;
  lockLabel?: string;
  homeLabel?: string;
  homeWallpaper: DualWallpaperCompanion;
}

export interface AmoledAnalysisResult {
  /** Percentage (0-100) of pixels with R, G, B all <= 10 */
  amoledBlackPercent: number;
  /** Percentage (0-100) of pixels with R === 0, G === 0, B === 0 */
  pureBlackPercent: number;
  /** Estimated OLED power savings percentage */
  estimatedBatterySavePercent: number;
  /** True when wallpaper qualifies for an AMOLED badge */
  qualifiesAmoled: boolean;
  sampledAt: number;
}

export interface FavoriteDualPairRecord {
  pairId: string;
  pairName: string;
  category: string;
  lockPin: PinItem;
  dualPair: DualWallpaperPair;
  savedAt: number;
}

export interface OledCrushPreferences {
  defaultEnabled: boolean;
  byPinId: Record<string, { enabled: boolean; updatedAt: number }>;
}

export interface SavedStudioEditRecord {
  pinId: string;
  pinTitle: string;
  editState: Record<string, unknown>;
  oledCrushEnabled?: boolean;
  updatedAt: number;
}

export interface StudioLibraryEdit {
  id: string;
  sourcePinId: string;
  title: string;
  presetLabel: string;
  aspectFormat: string;
  width: number;
  height: number;
  dominantColor: string;
  sourceImageUrl: string;
  sourceFallbackUrl: string;
  previewDataUrl: string;
  editState: Record<string, unknown>;
  createdAt: number;
}

export interface PinItem {
  id: string;
  title: string;
  imageUrl: string;
  fallbackUrl: string;
  width: number;
  height: number;
  dominantColor: string;
  sourceUrl: string;
  isHdOriginal?: boolean;
  tags?: string[];
  category?: string;
  popularityScore?: number;
  isAmoled?: boolean;
  amoledBlackPercent?: number;
  dualPair?: DualWallpaperPair;
  savedAt?: number;
  createdAt?: number;
  note?: string;
  mediaType?: 'image' | 'video';
  videoUrl?: string;
  videoDuration?: number;
}

export type RotationCadence = 'daily-hour' | 'every-12h' | 'every-24h' | 'on-app-open';

export interface DailyWallpaperConfig {
  enabled: boolean;
  source: 'all-stash' | string;
  includePhotos: boolean;
  includeVideos: boolean;
  cadence: RotationCadence;
  dailyHour: number; // 0..23
  seenPinIds: string[];
  activePinId: string | null;
  activePinSnapshot: PinItem | null;
  lastRotatedAt: number | null;
  nextScheduledAt: number | null;
}

export interface LocalStashBackup {
  version: number;
  exportedAt: number;
  favorites: PinItem[];
  collections: SmartCollection[];
  userSettings?: UserSettings;
  feedFilterConfig?: FeedFilterConfig;
  dailyWallpaper?: DailyWallpaperConfig;
  favoriteDualPairs?: FavoriteDualPairRecord[];
  oledCrushPrefs?: OledCrushPreferences;
  savedStudioEdits?: Record<string, SavedStudioEditRecord>;
  studioLibraryEdits?: StudioLibraryEdit[];
}

export interface SmartCollection {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  pinIds: string[];
  coverImageUrl?: string;
  orientation?: 'mobile' | 'desktop' | 'both';
  seedQuery?: string;
}

export interface DownloadHistoryEntry {
  id: string;
  pinId: string;
  title: string;
  imageUrl: string;
  fallbackUrl: string;
  width: number;
  height: number;
  dominantColor: string;
  sourceUrl: string;
  filename: string;
  downloadedAt: number;
  formatLabel: string;
}

export interface VisualAnalysisResult {
  subject: string;
  category: string;
  dominantColors: string[];
  tags: string[];
  recommendedQueries: string[];
  moodDescription: string;
}

export interface SearchMeta {
  detectedLanguage?: string;
  translatedQuery?: string | null;
  isDirectPin?: boolean;
  resolvedPinId?: string;
  source?: string;
  sourcesUsed?: string[];
  rateLimitedFallback?: boolean;
}

export interface RecentSearchEntry {
  query: string;
  timestamp: number;
  resultCount: number;
  detectedLanguage?: string;
  hasCachedResults: boolean;
}

export interface CachedSearchEntry {
  query: string;
  pins: PinItem[];
  meta?: SearchMeta;
  cachedAt: number;
}

export interface SearchResponse {
  pins: PinItem[];
  mode: SearchMode;
  meta?: SearchMeta;
  fromCache?: boolean;
  liveFetchFailed?: boolean;
  cachedAt?: number;
  nextCursor?: string | null;
  activeSearchQuery?: string;
  hasMore?: boolean;
}
