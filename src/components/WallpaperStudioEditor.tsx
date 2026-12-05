import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Camera,
  Check,
  CloudSun,
  Crop,
  Download,
  Eye,
  Flashlight,
  Globe,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Lock,
  Mail,
  Moon,
  Move,
  Music,
  Phone,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Settings,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  applyOledCrushToImageData,
  computeLiveAmoledFromSample,
  detectTopStatusBarHotspot,
  measureAmoledFromDrawable,
  renderCrushedPreviewFromDrawable,
  sampleDrawableForStudio,
} from '../services/amoledMeterService';
import { recordDownloadHistory } from '../services/cacheService';
import { buildConfiguredFilename, triggerBlobDownload } from '../services/downloadService';
import { triggerHaptic } from '../services/hapticService';
import { getFastGridThumbnailUrl } from '../services/imagePrefetchService';
import { getM3Transition } from '../services/motionConfig';
import {
  deleteSavedStudioEdit,
  getOledCrushEnabledForPin,
  getSavedStudioEdit,
  saveStudioEdit,
  setOledCrushEnabledForPin,
} from '../services/localPersistenceService';
import {
  compositeDockFrostMask,
  FILM_GRAIN_OVERLAY_DATA_URL,
  getSharedGrainTileCanvas,
} from '../services/remixBakeService';
import {
  DailyWallpaperConfig,
  DownloadFormatQuality,
  PinItem,
  SmartCollection,
  StudioLibraryEdit,
  UserSettings,
} from '../types/pin';
import { Material3Slider } from './Material3Slider';
import { SetWallpaperSheet } from './SetWallpaperSheet';
import { StudioPickerTab, StudioWallpaperPickerSheet } from './StudioWallpaperPickerSheet';

export type StudioAspectFormat =
  | 'device'
  | '9:19.5'
  | '9:20'
  | 'tablet'
  | '16:9'
  | 'original'
  | '9:16'
  | '9:21';
export type StudioPreviewOverlay = 'clean' | 'home' | 'lock';
export type StudioExportFormat = 'image/png' | 'image/jpeg' | 'image/webp';
export type StudioExportScaleMode = 'original-4k' | 'device-fit' | '2k-standard';
export type StudioDeckTab = 'presets' | 'adjust' | 'crop' | 'export';

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function estimateExportBytes(
  width: number,
  height: number,
  format: StudioExportFormat,
  qualityPct: number,
  amoledPct: number,
  blurPx: number
): number {
  const pixels = Math.max(1, width * height);
  // Smoothness (blur) and pure black AMOLED pixels compress significantly tighter
  const amoledFactor = 1 - Math.min(0.45, Math.max(0, amoledPct) * 0.0042);
  const blurFactor = 1 - Math.min(0.26, Math.max(0, blurPx) * 0.01);
  const qNorm = Math.max(0.7, Math.min(1, qualityPct / 100));
  const qCurve = 0.42 + Math.pow((qNorm - 0.65) / 0.35, 1.55) * 1.15;

  if (format === 'image/png') {
    return Math.round(pixels * 1.42 * amoledFactor * blurFactor);
  }
  if (format === 'image/webp') {
    return Math.round(pixels * 0.19 * qCurve * amoledFactor * blurFactor);
  }
  return Math.round(pixels * 0.27 * qCurve * amoledFactor * blurFactor);
}

function detectExactDeviceResolution(): { width: number; height: number; dpr: number } {
  if (typeof window === 'undefined' || !window.screen) {
    return { width: 1080, height: 2400, dpr: 1 };
  }
  const dpr = Math.max(1, Number(window.devicePixelRatio) || 1);
  const rawW = Math.round((window.screen.width || window.innerWidth || 1080) * dpr);
  const rawH = Math.round((window.screen.height || window.innerHeight || 2400) * dpr);
  return {
    width: Math.max(320, Math.min(7680, rawW)),
    height: Math.max(320, Math.min(7680, rawH)),
    dpr: Number(dpr.toFixed(2)),
  };
}

function mapSettingsFormatToMime(fmt?: DownloadFormatQuality): StudioExportFormat {
  if (fmt === 'jpeg-high') return 'image/jpeg';
  if (fmt === 'webp-optimized') return 'image/webp';
  return 'image/png';
}

export interface StudioEditState {
  presetId: string;
  aspectFormat: StudioAspectFormat;
  blur: number; // 0..28 px
  brightness: number; // -50..+20 %
  contrast: number; // 80..140 %
  saturation: number; // 0..150 %
  grain: number; // 0..40 %
  oledCrush: number; // 0..100 %
  statusBarVignette: boolean; // Top status bar readability vignette
  dockFrostMask: boolean; // Bottom home-screen dock frosted glass mask
  zoom: number; // 1..2.5
  panX: number; // -1..1 normalized offset within available overflow
  panY: number; // -1..1 normalized offset within available overflow
  // Subtle editorial preset parameters (baked cleanly onto canvas too)
  vignette: number; // 0..60 %
  warmth: number; // -30..30
  liftShadows: number; // 0..35
  edgeGlow: number; // 0..100 (frosted glass rim)
}

export const DEFAULT_STUDIO_EDIT_STATE: StudioEditState = {
  presetId: 'original',
  aspectFormat: 'device',
  blur: 0,
  brightness: 0,
  contrast: 100,
  saturation: 100,
  grain: 0,
  oledCrush: 0,
  statusBarVignette: false,
  dockFrostMask: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  vignette: 0,
  warmth: 0,
  liftShadows: 0,
  edgeGlow: 0,
};

interface StudioPresetDefinition {
  id: string;
  label: string;
  caption: string;
  swatchFilter: string;
  swatchOverlay?: string;
  patch: Partial<StudioEditState>;
}

const STUDIO_PRESETS: StudioPresetDefinition[] = [
  {
    id: 'original',
    label: 'Original',
    caption: 'Clean raw image',
    swatchFilter: 'none',
    patch: {
      blur: 0,
      brightness: 0,
      contrast: 100,
      saturation: 100,
      grain: 0,
      oledCrush: 0,
      statusBarVignette: false,
      dockFrostMask: false,
      vignette: 0,
      warmth: 0,
      liftShadows: 0,
      edgeGlow: 0,
    },
  },
  {
    id: 'amoled-noir',
    label: 'AMOLED Noir',
    caption: 'Pure #000 blacks',
    swatchFilter: 'brightness(86%) contrast(130%) saturate(104%)',
    swatchOverlay: 'linear-gradient(180deg, rgba(0,0,0,0.08), rgba(0,0,0,0.52))',
    patch: {
      blur: 0,
      brightness: -12,
      contrast: 126,
      saturation: 104,
      grain: 0,
      oledCrush: 88,
      vignette: 18,
      warmth: 0,
      liftShadows: 0,
      edgeGlow: 0,
    },
  },
  {
    id: 'frosted-glass',
    label: 'Frosted Glass',
    caption: 'Silky blur · rim',
    swatchFilter: 'blur(3.5px) brightness(94%) saturate(112%)',
    swatchOverlay: 'inset 0 0 0 2px rgba(255,255,255,0.48)',
    patch: {
      blur: 18,
      brightness: -6,
      contrast: 102,
      saturation: 112,
      grain: 14,
      oledCrush: 0,
      vignette: 0,
      warmth: 0,
      liftShadows: 8,
      edgeGlow: 100,
    },
  },
  {
    id: 'nanda-copper',
    label: 'Nanda Copper',
    caption: 'Warm glacial bronze',
    swatchFilter: 'brightness(95%) contrast(112%) saturate(114%) sepia(18%)',
    swatchOverlay: 'linear-gradient(160deg, rgba(217,119,6,0.16), rgba(38,20,10,0.34))',
    patch: {
      blur: 0,
      brightness: -5,
      contrast: 112,
      saturation: 114,
      grain: 10,
      oledCrush: 0,
      vignette: 24,
      warmth: 24,
      liftShadows: 10,
      edgeGlow: 0,
    },
  },
  {
    id: 'glacier-mist',
    label: 'Glacier Mist',
    caption: 'Cool alpine haze',
    swatchFilter: 'blur(1px) brightness(104%) contrast(96%) saturate(88%) hue-rotate(-8deg)',
    swatchOverlay: 'linear-gradient(180deg, rgba(125,211,252,0.18), rgba(14,42,71,0.2))',
    patch: {
      blur: 3,
      brightness: 4,
      contrast: 96,
      saturation: 88,
      grain: 6,
      oledCrush: 0,
      vignette: 10,
      warmth: -22,
      liftShadows: 16,
      edgeGlow: 30,
    },
  },
  {
    id: 'cyber-neon',
    label: 'Cyber Neon',
    caption: 'Vivid punch · OLED',
    swatchFilter: 'brightness(96%) contrast(128%) saturate(146%)',
    swatchOverlay: 'linear-gradient(135deg, rgba(56,189,248,0.14), rgba(192,38,211,0.16))',
    patch: {
      blur: 0,
      brightness: -4,
      contrast: 128,
      saturation: 146,
      grain: 0,
      oledCrush: 36,
      vignette: 22,
      warmth: -12,
      liftShadows: 0,
      edgeGlow: 20,
    },
  },
  {
    id: 'matte-film',
    label: 'Matte Film',
    caption: '35mm grain · fade',
    swatchFilter: 'brightness(96%) contrast(106%) saturate(88%) sepia(12%)',
    swatchOverlay: 'radial-gradient(circle, rgba(255,214,165,0.08) 25%, rgba(20,14,10,0.4) 100%)',
    patch: {
      blur: 0,
      brightness: -4,
      contrast: 106,
      saturation: 88,
      grain: 26,
      oledCrush: 0,
      vignette: 32,
      warmth: 14,
      liftShadows: 24,
      edgeGlow: 0,
    },
  },
  {
    id: 'midnight-velvet',
    label: 'Midnight Velvet',
    caption: 'Dimmed home focus',
    swatchFilter: 'blur(1.5px) brightness(82%) contrast(114%) saturate(94%)',
    swatchOverlay: 'linear-gradient(180deg, rgba(15,23,42,0.18), rgba(2,6,23,0.48))',
    patch: {
      blur: 6,
      brightness: -18,
      contrast: 114,
      saturation: 94,
      grain: 8,
      oledCrush: 42,
      vignette: 28,
      warmth: -16,
      liftShadows: 4,
      edgeGlow: 0,
    },
  },
  {
    id: 'warm-sunset',
    label: 'Warm Sunset',
    caption: 'Golden hour glow',
    swatchFilter: 'brightness(102%) contrast(108%) saturate(128%) sepia(14%)',
    swatchOverlay: 'linear-gradient(180deg, rgba(251,146,60,0.18), rgba(124,45,18,0.22))',
    patch: {
      blur: 0,
      brightness: 2,
      contrast: 108,
      saturation: 128,
      grain: 8,
      oledCrush: 0,
      vignette: 16,
      warmth: 28,
      liftShadows: 12,
      edgeGlow: 0,
    },
  },
];

const STATIC_ASPECT_OPTIONS: Array<{
  id: StudioAspectFormat;
  label: string;
  sublabel?: string;
  ratio: number | null;
}> = [
  { id: '9:19.5', label: '19.5:9', sublabel: 'Modern Phone', ratio: 9 / 19.5 },
  { id: '9:20', label: '20:9', sublabel: 'Tall OLED', ratio: 9 / 20 },
  { id: 'tablet', label: 'Tablet', sublabel: '3:4', ratio: 3 / 4 },
  { id: '16:9', label: 'Desktop', sublabel: '16:9', ratio: 16 / 9 },
  { id: 'original', label: 'Original', ratio: null },
];

function normalizeSavedStudioEdit(
  raw: Record<string, unknown> | null | undefined,
  persistedOled: boolean
): StudioEditState {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_STUDIO_EDIT_STATE,
      oledCrush: persistedOled ? 85 : 0,
    };
  }

  const aspect = raw.aspectFormat;
  const validAspect: StudioAspectFormat =
    aspect === 'device' ||
    aspect === 'original' ||
    aspect === '9:16' ||
    aspect === '9:19.5' ||
    aspect === '9:20' ||
    aspect === '9:21' ||
    aspect === 'tablet' ||
    aspect === '16:9'
      ? aspect
      : DEFAULT_STUDIO_EDIT_STATE.aspectFormat;

  const rawContrast = typeof raw.contrast === 'number' ? raw.contrast : 100;
  // Support migrating legacy -100..100 contrast/saturation records cleanly
  const normalizedContrast =
    rawContrast < 60 ? Math.max(80, Math.min(140, 100 + rawContrast)) : Math.max(80, Math.min(140, rawContrast));

  const rawSaturation = typeof raw.saturation === 'number' ? raw.saturation : 100;
  const normalizedSaturation =
    rawSaturation < 0 ? Math.max(0, Math.min(150, 100 + rawSaturation)) : Math.max(0, Math.min(150, rawSaturation));

  const rawOled =
    typeof raw.oledCrush === 'number'
      ? Math.max(0, Math.min(100, raw.oledCrush))
      : raw.oledCrush === true || persistedOled
        ? 85
        : 0;

  return {
    presetId: typeof raw.presetId === 'string' ? raw.presetId : 'custom',
    aspectFormat: validAspect,
    blur: typeof raw.blur === 'number' ? Math.max(0, Math.min(28, raw.blur)) : 0,
    brightness:
      typeof raw.brightness === 'number' ? Math.max(-50, Math.min(20, raw.brightness)) : 0,
    contrast: normalizedContrast,
    saturation: normalizedSaturation,
    grain: typeof raw.grain === 'number' ? Math.max(0, Math.min(40, raw.grain)) : 0,
    oledCrush: rawOled,
    statusBarVignette: Boolean(raw.statusBarVignette),
    dockFrostMask: Boolean(raw.dockFrostMask),
    zoom: typeof raw.zoom === 'number' ? Math.max(1, Math.min(2.5, raw.zoom)) : 1,
    panX: typeof raw.panX === 'number' ? Math.max(-1, Math.min(1, raw.panX)) : 0,
    panY: typeof raw.panY === 'number' ? Math.max(-1, Math.min(1, raw.panY)) : 0,
    vignette: typeof raw.vignette === 'number' ? Math.max(0, Math.min(60, raw.vignette)) : 0,
    warmth: typeof raw.warmth === 'number' ? Math.max(-30, Math.min(30, raw.warmth)) : 0,
    liftShadows:
      typeof raw.liftShadows === 'number' ? Math.max(0, Math.min(35, raw.liftShadows)) : 0,
    edgeGlow: typeof raw.edgeGlow === 'number' ? Math.max(0, Math.min(100, raw.edgeGlow)) : 0,
  };
}

interface WallpaperStudioEditorProps {
  activePin: PinItem | null;
  availablePins: PinItem[];
  onSelectPinForStudio: (pin: PinItem) => void;
  onSaveExportToFavorites?: (pin: PinItem) => void;
  onSaveToStudioLibrary?: (entry: StudioLibraryEdit) => void;
  onReopenStudioEdit?: (entry: StudioLibraryEdit) => void;
  initialEditOverride?: {
    pinId: string;
    editState: Record<string, unknown>;
    nonce: number;
  } | null;
  favorites?: PinItem[];
  recentlyViewed?: PinItem[];
  studioEdits?: StudioLibraryEdit[];
  collections?: SmartCollection[];
  hasMoreDiscover?: boolean;
  isLoadingMoreDiscover?: boolean;
  onLoadMoreDiscover?: () => Promise<void> | void;
  dailyRotationConfig?: DailyWallpaperConfig;
  onUpdateDailyRotation?: (patch: Partial<DailyWallpaperConfig>) => void;
  onRotateDailyNow?: () => PinItem | null;
  onOpenInLockscreenStudio?: (pin: PinItem) => void;
  onApplyWallpaper?: (pin: PinItem) => void;
  userSettings?: UserSettings;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

function buildStudioAmbientGlow(dominantColor?: string, isDark = false): string {
  const cleaned = (dominantColor || '').trim();
  const safeHex = /^#[0-9a-f]{6}$/i.test(cleaned) ? cleaned : isDark ? '#5CA4A9' : '#2B6CB0';
  const primaryAlpha = isDark ? '38' : '22';
  const secondaryAlpha = isDark ? '18' : '10';
  return `radial-gradient(ellipse 84% 72% at 50% 44%, ${safeHex}${primaryAlpha} 0%, ${safeHex}${secondaryAlpha} 44%, transparent 76%)`;
}

export function WallpaperStudioEditor({
  activePin,
  availablePins,
  onSelectPinForStudio,
  onSaveToStudioLibrary,
  onReopenStudioEdit,
  initialEditOverride = null,
  favorites = [],
  recentlyViewed = [],
  studioEdits = [],
  collections = [],
  hasMoreDiscover = false,
  isLoadingMoreDiscover = false,
  onLoadMoreDiscover,
  onApplyWallpaper,
  userSettings,
  isDark = false,
  onToggleTheme,
}: WallpaperStudioEditorProps) {
  const prefersReducedMotion = useReducedMotion();
  const [detectedDevice, setDetectedDevice] = useState<{
    width: number;
    height: number;
    dpr: number;
  }>(() => detectExactDeviceResolution());

  useEffect(() => {
    const updateScreen = () => setDetectedDevice(detectExactDeviceResolution());
    window.addEventListener('resize', updateScreen);
    window.addEventListener('orientationchange', updateScreen);
    return () => {
      window.removeEventListener('resize', updateScreen);
      window.removeEventListener('orientationchange', updateScreen);
    };
  }, []);

  const deviceWidth = detectedDevice.width;
  const deviceHeight = detectedDevice.height;

  const aspectOptions = useMemo<
    Array<{ id: StudioAspectFormat; label: string; sublabel?: string; ratio: number | null }>
  >(
    () => [
      {
        id: 'device',
        label: 'My Device (Exact Fit)',
        sublabel: `${deviceWidth}×${deviceHeight}`,
        ratio: deviceWidth / Math.max(1, deviceHeight),
      },
      ...STATIC_ASPECT_OPTIONS,
    ],
    [deviceWidth, deviceHeight]
  );

  const [edit, setEdit] = useState<StudioEditState>(DEFAULT_STUDIO_EDIT_STATE);
  const editRef = useRef<StudioEditState>(edit);
  editRef.current = edit;
  const [historyPast, setHistoryPast] = useState<StudioEditState[]>([]);
  const [historyFuture, setHistoryFuture] = useState<StudioEditState[]>([]);
  const [activeDeckTab, setActiveDeckTab] = useState<StudioDeckTab>('adjust');
  const [isSwitchWallOpen, setIsSwitchWallOpen] = useState(false);
  const [pickerInitialTab, setPickerInitialTab] = useState<StudioPickerTab>('discover');
  const [previewOverlay, setPreviewOverlay] = useState<StudioPreviewOverlay>(
    userSettings?.defaultPreviewMode || 'clean'
  );
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);
  const [exportFormat, setExportFormat] = useState<StudioExportFormat>(() =>
    mapSettingsFormatToMime(userSettings?.downloadFormat)
  );
  const [exportScaleMode, setExportScaleMode] = useState<StudioExportScaleMode>('original-4k');
  const [exportQuality, setExportQuality] = useState<number>(92);
  const [exportIncludeAmoledOpt, setExportIncludeAmoledOpt] = useState<boolean>(false);

  useEffect(() => {
    if (userSettings?.defaultPreviewMode) {
      setPreviewOverlay(userSettings.defaultPreviewMode);
    }
  }, [userSettings?.defaultPreviewMode]);

  useEffect(() => {
    if (userSettings?.downloadFormat) {
      setExportFormat(mapSettingsFormatToMime(userSettings.downloadFormat));
    }
  }, [userSettings?.downloadFormat]);

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [isDecodingHighRes, setIsDecodingHighRes] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [oledPreviewUrl, setOledPreviewUrl] = useState<string | null>(null);
  const [liveAmoledPct, setLiveAmoledPct] = useState<number | null>(null);
  const [liveOledPowerSavedPct, setLiveOledPowerSavedPct] = useState<number | null>(null);
  const [hasTopStatusHotspot, setHasTopStatusHotspot] = useState<boolean>(false);

  const [isSavingLibrary, setIsSavingLibrary] = useState(false);
  const [justSavedLibrary, setJustSavedLibrary] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isDraggingPan, setIsDraggingPan] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageFrameRef = useRef<HTMLDivElement | null>(null);
  const dockFrostPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragPanRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);
  const lastHistoryPushRef = useRef<number>(0);
  const hydratedPinIdRef = useRef<string | null>(null);
  const lastOverrideNonceRef = useRef<number>(0);
  const statusTimerRef = useRef<number | null>(null);

  const currentPin = activePin || availablePins[0] || null;

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMessage(null), 3200);
  }, []);

  // Hydrate saved Studio edit state when activePin or explicit Library restore changes
  useEffect(() => {
    if (!currentPin?.id) return;

    if (
      initialEditOverride &&
      initialEditOverride.pinId === currentPin.id &&
      initialEditOverride.nonce !== lastOverrideNonceRef.current
    ) {
      lastOverrideNonceRef.current = initialEditOverride.nonce;
      setEdit(normalizeSavedStudioEdit(initialEditOverride.editState, false));
      setOledPreviewUrl(null);
      setHistoryPast([]);
      setHistoryFuture([]);
      hydratedPinIdRef.current = currentPin.id;
      return;
    }

    const saved = getSavedStudioEdit<Record<string, unknown>>(currentPin.id);
    const persistedOled = getOledCrushEnabledForPin(currentPin.id);
    setEdit(normalizeSavedStudioEdit(saved?.editState, persistedOled));
    setOledPreviewUrl(null);
    setHistoryPast([]);
    setHistoryFuture([]);
    hydratedPinIdRef.current = currentPin.id;
  }, [currentPin?.id, initialEditOverride]);

  // Debounced auto-save of current sliders to localStorage per pin
  useEffect(() => {
    if (!currentPin?.id || hydratedPinIdRef.current !== currentPin.id) return;
    const isDefault =
      edit.blur === DEFAULT_STUDIO_EDIT_STATE.blur &&
      edit.brightness === DEFAULT_STUDIO_EDIT_STATE.brightness &&
      edit.contrast === DEFAULT_STUDIO_EDIT_STATE.contrast &&
      edit.saturation === DEFAULT_STUDIO_EDIT_STATE.saturation &&
      edit.grain === DEFAULT_STUDIO_EDIT_STATE.grain &&
      edit.oledCrush === DEFAULT_STUDIO_EDIT_STATE.oledCrush &&
      !edit.statusBarVignette &&
      !edit.dockFrostMask &&
      edit.zoom === DEFAULT_STUDIO_EDIT_STATE.zoom &&
      edit.panX === 0 &&
      edit.panY === 0 &&
      edit.vignette === 0 &&
      edit.warmth === 0 &&
      edit.liftShadows === 0 &&
      edit.edgeGlow === 0 &&
      edit.aspectFormat === DEFAULT_STUDIO_EDIT_STATE.aspectFormat;

    const timer = window.setTimeout(() => {
      setOledCrushEnabledForPin(currentPin.id, edit.oledCrush > 0);
      if (isDefault) {
        deleteSavedStudioEdit(currentPin.id);
      } else {
        saveStudioEdit(
          currentPin.id,
          currentPin.title || 'Wallpaper',
          edit as unknown as Record<string, unknown>,
          edit.oledCrush > 0
        );
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [edit, currentPin?.id, currentPin?.title]);

  const baseAmoledSampleRef = useRef<ImageData | null>(null);
  const [baseAmoledSampleVersion, setBaseAmoledSampleVersion] = useState(0);

  // Load CORS-clean full-res HTMLImageElement in background so preview never blocks on load
  useEffect(() => {
    if (!currentPin) return;
    let cancelled = false;
    setIsDecodingHighRes(true);
    setLoadError(null);
    setLoadedImage(null);
    baseAmoledSampleRef.current = null;
    setLiveAmoledPct(currentPin.amoledBlackPercent ?? null);
    setLiveOledPowerSavedPct(null);
    setHasTopStatusHotspot(false);

    const loadViaUrl = (srcUrl: string): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img);
          else reject(new Error('Empty image'));
        };
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = srcUrl;
      });

    const loadBestSource = async () => {
      const candidates: string[] = [];
      if (currentPin.imageUrl) {
        if (currentPin.imageUrl.startsWith('https://')) {
          candidates.push(
            `/api/download?url=${encodeURIComponent(currentPin.imageUrl)}&inline=1`,
            currentPin.imageUrl
          );
        } else {
          candidates.push(currentPin.imageUrl);
        }
      }
      if (currentPin.fallbackUrl && currentPin.fallbackUrl !== currentPin.imageUrl) {
        if (currentPin.fallbackUrl.startsWith('https://')) {
          candidates.push(
            `/api/download?url=${encodeURIComponent(currentPin.fallbackUrl)}&inline=1`,
            currentPin.fallbackUrl
          );
        } else {
          candidates.push(currentPin.fallbackUrl);
        }
      }

      for (const candidate of candidates) {
        try {
          const img = await loadViaUrl(candidate);
          if (!cancelled) {
            setLoadedImage(img);
            setIsDecodingHighRes(false);
            const sample = sampleDrawableForStudio(img);
            baseAmoledSampleRef.current = sample;
            setBaseAmoledSampleVersion((v) => v + 1);
            const baseAnalysis = measureAmoledFromDrawable(img);
            if (baseAnalysis) {
              setLiveAmoledPct(baseAnalysis.amoledBlackPercent);
              setLiveOledPowerSavedPct(baseAnalysis.estimatedBatterySavePercent);
            }
          }
          return;
        } catch {
          // try next candidate
        }
      }

      if (!cancelled) {
        setLoadError('Unable to decode high-resolution canvas source for this image.');
        setIsDecodingHighRes(false);
      }
    };

    void loadBestSource();
    return () => {
      cancelled = true;
    };
  }, [currentPin]);

  // Synchronous 60fps real-time AMOLED %, OLED power savings & top-10% hotspot detection
  useEffect(() => {
    const sample = baseAmoledSampleRef.current;
    if (!sample) return;
    const toneOpts = {
      brightness: Math.max(10, 100 + edit.brightness),
      contrast: edit.contrast,
    };
    const liveResult = computeLiveAmoledFromSample(sample, edit.oledCrush, toneOpts);
    setLiveAmoledPct(liveResult.amoledBlackPercent);
    setLiveOledPowerSavedPct(liveResult.estimatedBatterySavePercent);

    const hotspot = detectTopStatusBarHotspot(sample, edit.oledCrush, toneOpts);
    setHasTopStatusHotspot(hotspot.hasHotspot);
  }, [edit.oledCrush, edit.brightness, edit.contrast, baseAmoledSampleVersion]);

  // Local in-memory HTML5 Canvas pixel crush preview from already-loaded image (zero network latency)
  useEffect(() => {
    if (!currentPin || !loadedImage || edit.oledCrush <= 0) {
      setOledPreviewUrl(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const rendered = renderCrushedPreviewFromDrawable(loadedImage, edit.oledCrush, 900);
      if (!cancelled && rendered?.dataUrl) {
        setOledPreviewUrl(rendered.dataUrl);
      }
    }, 32);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [currentPin?.id, loadedImage, edit.oledCrush]);

  // Pure history-aware state updater (no side-effect setStates inside setEdit updaters)
  const applyEditChange = useCallback(
    (updater: (prev: StudioEditState) => StudioEditState, forceSnapshot = false) => {
      const prev = editRef.current;
      const next = updater(prev);
      editRef.current = next;
      setEdit(next);

      const nowMs = Date.now();
      if (forceSnapshot || nowMs - lastHistoryPushRef.current > 420) {
        setHistoryPast((p) => [...p.slice(-24), prev]);
        setHistoryFuture([]);
        lastHistoryPushRef.current = nowMs;
      }
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      const curr = editRef.current;
      editRef.current = previous;
      setEdit(previous);
      setHistoryFuture((f) => [curr, ...f.slice(0, 24)]);
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      const curr = editRef.current;
      editRef.current = next;
      setEdit(next);
      setHistoryPast((p) => [...p.slice(-24), curr]);
      return future.slice(1);
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  const handleSelectPreset = (preset: StudioPresetDefinition) => {
    triggerHaptic(18);
    applyEditChange(
      (prev) => ({
        ...prev,
        ...preset.patch,
        presetId: preset.id,
      }),
      true
    );
  };

  const handleResetAll = () => {
    triggerHaptic(24);
    applyEditChange(() => ({ ...DEFAULT_STUDIO_EDIT_STATE }), true);
  };

  const handleImportLocalFileObject = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
          const uploadedPin: PinItem = {
            id: `local-${Date.now()}`,
            title: file.name.replace(/\.[^.]+$/, '') || 'Uploaded Photo',
            imageUrl: dataUrl,
            fallbackUrl: dataUrl,
            width: img.naturalWidth || 1080,
            height: img.naturalHeight || 1920,
            dominantColor: '#171717',
            sourceUrl: '',
            isHdOriginal: true,
          };
          onSelectPinForStudio(uploadedPin);
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    },
    [onSelectPinForStudio]
  );

  const handleUploadLocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    handleImportLocalFileObject(file);
    e.target.value = '';
  };

  // Source & target geometry calculations (shared 1:1 between live preview and canvas bake)
  const srcWidth = loadedImage?.naturalWidth || currentPin?.width || 1080;
  const srcHeight = loadedImage?.naturalHeight || currentPin?.height || 1920;

  const getTargetDimensions = useCallback(
    (w: number, h: number, maxEdgeCap = 3840): { width: number; height: number } => {
      const safeW = Math.max(1, Math.round(w || 1080));
      const safeH = Math.max(1, Math.round(h || 1920));

      if (edit.aspectFormat === 'device') {
        const longEdge = Math.max(deviceWidth, deviceHeight);
        const scale = longEdge > maxEdgeCap ? maxEdgeCap / longEdge : 1;
        return {
          width: Math.max(1, Math.round(deviceWidth * scale)),
          height: Math.max(1, Math.round(deviceHeight * scale)),
        };
      }

      const aspectEntry = aspectOptions.find((opt) => opt.id === edit.aspectFormat);
      const ratio = aspectEntry?.ratio ?? safeW / safeH;

      const desiredLongEdge = Math.min(maxEdgeCap, Math.max(2160, Math.max(safeW, safeH)));

      if (edit.aspectFormat === 'original') {
        const scale = Math.max(safeW, safeH) > maxEdgeCap ? maxEdgeCap / Math.max(safeW, safeH) : 1;
        return {
          width: Math.max(1, Math.round(safeW * scale)),
          height: Math.max(1, Math.round(safeH * scale)),
        };
      }

      if (ratio <= 1) {
        const outH = Math.round(desiredLongEdge);
        const outW = Math.max(1, Math.round(outH * ratio));
        return { width: outW, height: outH };
      }

      const outW = Math.round(desiredLongEdge);
      const outH = Math.max(1, Math.round(outW / ratio));
      return { width: outW, height: outH };
    },
    [edit.aspectFormat, aspectOptions, deviceWidth, deviceHeight]
  );

  const outputDims = useMemo(
    () => getTargetDimensions(srcWidth, srcHeight, 3840),
    [getTargetDimensions, srcWidth, srcHeight]
  );

  // Final export pixel dimensions honoring the selected Resolution Scale in the Export tab
  const exportTargetDims = useMemo<{ width: number; height: number }>(() => {
    if (exportScaleMode === 'device-fit') {
      return { width: deviceWidth, height: deviceHeight };
    }
    if (exportScaleMode === '2k-standard') {
      const base = getTargetDimensions(srcWidth, srcHeight, 2560);
      const longEdge = Math.max(base.width, base.height);
      if (longEdge > 2560) {
        const s = 2560 / longEdge;
        return {
          width: Math.max(1, Math.round(base.width * s)),
          height: Math.max(1, Math.round(base.height * s)),
        };
      }
      return base;
    }
    // Original 4K (100%)
    return getTargetDimensions(srcWidth, srcHeight, 4096);
  }, [exportScaleMode, deviceWidth, deviceHeight, getTargetDimensions, srcWidth, srcHeight]);

  const estimatedExportSizeLabel = useMemo(() => {
    const effectiveAmoled = exportIncludeAmoledOpt
      ? Math.max(liveAmoledPct ?? 0, 35)
      : (liveAmoledPct ?? 0);
    const bytes = estimateExportBytes(
      exportTargetDims.width,
      exportTargetDims.height,
      exportFormat,
      exportQuality,
      effectiveAmoled,
      edit.blur
    );
    return `~${formatByteSize(bytes)}`;
  }, [
    exportTargetDims.width,
    exportTargetDims.height,
    exportFormat,
    exportQuality,
    exportIncludeAmoledOpt,
    liveAmoledPct,
    edit.blur,
  ]);

  // Exact relative geometry for pixel-identical Zoom + Pan framing between DOM and Canvas
  const framingGeometry = useMemo(() => {
    const srcRatio = srcWidth / Math.max(1, srcHeight);
    const targetRatio = outputDims.width / Math.max(1, outputDims.height);
    const baseWRel = srcRatio > targetRatio ? srcRatio / targetRatio : 1;
    const baseHRel = srcRatio > targetRatio ? 1 : targetRatio / srcRatio;
    const scaledWRel = baseWRel * edit.zoom;
    const scaledHRel = baseHRel * edit.zoom;
    const maxPanXRel = Math.max(0, (scaledWRel - 1) / 2);
    const maxPanYRel = Math.max(0, (scaledHRel - 1) / 2);
    const canPan = maxPanXRel > 0.004 || maxPanYRel > 0.004;
    return {
      scaledWRel,
      scaledHRel,
      maxPanXRel,
      maxPanYRel,
      canPan,
    };
  }, [srcWidth, srcHeight, outputDims.width, outputDims.height, edit.zoom]);

  const isDesktopAspect = outputDims.width > outputDims.height;

  // Direct drag-to-pan on preview stage
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!framingGeometry.canPan || isComparingOriginal) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingPan(true);
    dragPanRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originPanX: edit.panX,
      originPanY: edit.panY,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragPanRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const frameEl = stageFrameRef.current;
    if (!frameEl) return;
    const rect = frameEl.getBoundingClientRect();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    const nextPanX =
      framingGeometry.maxPanXRel > 0.001
        ? Math.max(
            -1,
            Math.min(1, drag.originPanX + dx / (rect.width * framingGeometry.maxPanXRel))
          )
        : 0;
    const nextPanY =
      framingGeometry.maxPanYRel > 0.001
        ? Math.max(
            -1,
            Math.min(1, drag.originPanY + dy / (rect.height * framingGeometry.maxPanYRel))
          )
        : 0;

    setEdit((prev) => ({ ...prev, panX: nextPanX, panY: nextPanY }));
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPanRef.current && dragPanRef.current.pointerId === e.pointerId) {
      dragPanRef.current = null;
      setIsDraggingPan(false);
    }
  };

  // Offscreen HTML5 Canvas baker (1:1 match with live preview stage)
  const renderToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      img: HTMLImageElement,
      targetW: number,
      targetH: number,
      options?: { forceAmoledOptimization?: boolean }
    ) => {
      const effectiveOledCrush = options?.forceAmoledOptimization
        ? Math.max(edit.oledCrush, 65)
        : edit.oledCrush;
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d', { willReadFrequently: effectiveOledCrush > 0 });
      if (!ctx) return;

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, targetW, targetH);

      const sW = img.naturalWidth || targetW;
      const sH = img.naturalHeight || targetH;
      const srcRatio = sW / Math.max(1, sH);
      const targetRatio = targetW / Math.max(1, targetH);
      const baseWRel = srcRatio > targetRatio ? srcRatio / targetRatio : 1;
      const baseHRel = srcRatio > targetRatio ? 1 : targetRatio / srcRatio;
      const scaledWRel = baseWRel * edit.zoom;
      const scaledHRel = baseHRel * edit.zoom;
      const maxPanXRel = Math.max(0, (scaledWRel - 1) / 2);
      const maxPanYRel = Math.max(0, (scaledHRel - 1) / 2);

      const scaledBlurPx =
        edit.blur > 0
          ? Math.max(1, Math.round((edit.blur / 320) * Math.min(targetW, targetH)))
          : 0;
      const blurOverscan = scaledBlurPx > 0 ? 1 + Math.min(0.14, edit.blur * 0.0045) : 1;

      const drawW = targetW * scaledWRel * blurOverscan;
      const drawH = targetH * scaledHRel * blurOverscan;
      const cx = targetW * (0.5 + edit.panX * maxPanXRel);
      const cy = targetH * (0.5 + edit.panY * maxPanYRel);

      const brightnessPct = Math.max(10, 100 + edit.brightness);
      const contrastPct = Math.max(20, edit.contrast);
      const satPct = Math.max(0, edit.saturation);

      ctx.save();
      ctx.filter = `brightness(${brightnessPct}%) contrast(${contrastPct}%) saturate(${satPct}%) blur(${scaledBlurPx}px)`;
      ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
      ctx.restore();

      // Cinema Matte warm tone tint
      if (edit.warmth !== 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        const alpha = Math.min(0.38, Math.abs(edit.warmth) / 85);
        ctx.fillStyle =
          edit.warmth > 0
            ? `rgba(255, 168, 76, ${alpha})`
            : `rgba(76, 165, 255, ${alpha})`;
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.restore();
      }

      // Lifted shadows matte pass
      if (edit.liftShadows > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(34, 31, 30, ${Math.min(0.28, edit.liftShadows / 115)})`;
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.restore();
      }

      // Warm / dark radial vignette
      if (edit.vignette > 0) {
        ctx.save();
        const radius = Math.max(targetW, targetH) * 0.72;
        const grad = ctx.createRadialGradient(
          targetW / 2,
          targetH / 2,
          radius * 0.25,
          targetW / 2,
          targetH / 2,
          radius
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(
          1,
          edit.warmth > 0
            ? `rgba(20, 12, 6, ${Math.min(0.84, (edit.vignette / 100) * 1.15)})`
            : `rgba(0, 0, 0, ${Math.min(0.84, (edit.vignette / 100) * 1.15)})`
        );
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.restore();
      }

      // Frosted Glass crisp inner edge glow
      if (edit.edgeGlow > 0) {
        ctx.save();
        const edgeAlpha = Math.min(0.32, (edit.edgeGlow / 100) * 0.28);
        const topGlow = ctx.createLinearGradient(0, 0, 0, targetH * 0.22);
        topGlow.addColorStop(0, `rgba(255,255,255,${edgeAlpha})`);
        topGlow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = topGlow;
        ctx.fillRect(0, 0, targetW, targetH * 0.22);

        const rimThickness = Math.max(4, Math.round(Math.min(targetW, targetH) * 0.012));
        ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.42, (edit.edgeGlow / 100) * 0.36)})`;
        ctx.lineWidth = rimThickness;
        ctx.strokeRect(
          rimThickness / 2,
          rimThickness / 2,
          targetW - rimThickness,
          targetH - rimThickness
        );
        ctx.restore();
      }

      // Organic Film Grain
      if (edit.grain > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.24, edit.grain / 170);
        ctx.globalCompositeOperation = 'overlay';
        const pattern = ctx.createPattern(getSharedGrainTileCanvas(), 'repeat');
        if (pattern) {
          ctx.fillStyle = pattern;
          ctx.fillRect(0, 0, targetW, targetH);
        }
        ctx.restore();
      }

      // Pixel-level True-Black AMOLED Crush (0..100%)
      if (effectiveOledCrush > 0) {
        try {
          const frame = ctx.getImageData(0, 0, targetW, targetH);
          applyOledCrushToImageData(frame, effectiveOledCrush / 100);
          ctx.putImageData(frame, 0, 0);
        } catch {
          // ignore if canvas read blocked
        }
      }

      // Readability Mask 1: Status Bar Vignette (crisp white clock & battery icons at top edge)
      if (edit.statusBarVignette) {
        ctx.save();
        const topH = Math.round(targetH * 0.21);
        const topGrad = ctx.createLinearGradient(0, 0, 0, topH);
        topGrad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
        topGrad.addColorStop(0.48, 'rgba(0, 0, 0, 0.28)');
        topGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = topGrad;
        ctx.fillRect(0, 0, targetW, topH);
        ctx.restore();
      }

      // Readability Mask 2: Dock Frost Mask (canvas-composited bottom-up progressive gradient blur)
      if (edit.dockFrostMask) {
        const snapshot = document.createElement('canvas');
        snapshot.width = targetW;
        snapshot.height = targetH;
        const snapCtx = snapshot.getContext('2d');
        if (snapCtx) {
          snapCtx.drawImage(canvas, 0, 0);
          compositeDockFrostMask(ctx, snapshot, targetW, targetH, {
            heightRatio: 0.28,
          });
        }
      }
    },
    [edit]
  );

  // Full-resolution offscreen Blob export via canvas.toBlob with CORS-safe reload & dataURL fallbacks
  const handleDownloadEdited = async () => {
    if (!currentPin || isExporting) return;
    triggerHaptic(30);
    setIsExporting(true);
    let tempObjectUrl: string | null = null;
    try {
      const target = exportTargetDims;
      const qualityArg =
        exportFormat === 'image/png'
          ? undefined
          : Math.max(0.7, Math.min(1, exportQuality / 100));

      const canvasToBlobSafe = async (
        targetCanvas: HTMLCanvasElement,
        mime: StudioExportFormat,
        quality: number | undefined
      ): Promise<Blob | null> => {
        try {
          const direct = await new Promise<Blob | null>((resolve) => {
            try {
              targetCanvas.toBlob((b) => resolve(b), mime, quality);
            } catch {
              resolve(null);
            }
          });
          if (direct) return direct;
        } catch {
          // fallback below
        }
        try {
          const dataUrl = targetCanvas.toDataURL(mime, quality);
          const res = await fetch(dataUrl);
          return await res.blob();
        } catch {
          return null;
        }
      };

      const loadCleanExportImage = async (): Promise<HTMLImageElement> => {
        const rawSrc = currentPin.imageUrl || currentPin.fallbackUrl;
        if (!rawSrc) throw new Error('No source image URL');
        const fetchUrl =
          rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')
            ? rawSrc
            : `/api/download?url=${encodeURIComponent(rawSrc)}&inline=1`;
        const response = await fetch(fetchUrl);
        if (!response.ok) throw new Error('Proxy image fetch failed');
        const imgBlob = await response.blob();
        tempObjectUrl = URL.createObjectURL(imgBlob);
        return await new Promise<HTMLImageElement>((resolve, reject) => {
          const cleanImg = new Image();
          cleanImg.onload = () => resolve(cleanImg);
          cleanImg.onerror = () => reject(new Error('Clean image decode failed'));
          cleanImg.src = tempObjectUrl!;
        });
      };

      let blob: Blob | null = null;
      if (loadedImage) {
        const canvas = document.createElement('canvas');
        renderToCanvas(canvas, loadedImage, target.width, target.height, {
          forceAmoledOptimization: exportIncludeAmoledOpt,
        });
        blob = await canvasToBlobSafe(canvas, exportFormat, qualityArg);
      }

      // If canvas was tainted or loadedImage unavailable, reload via CORS-safe Blob and re-render
      if (!blob) {
        const cleanImg = await loadCleanExportImage();
        const cleanCanvas = document.createElement('canvas');
        renderToCanvas(cleanCanvas, cleanImg, target.width, target.height, {
          forceAmoledOptimization: exportIncludeAmoledOpt,
        });
        blob = await canvasToBlobSafe(cleanCanvas, exportFormat, qualityArg);
      }

      if (!blob) throw new Error('Canvas blob export returned null');

      const ext =
        exportFormat === 'image/png'
          ? 'png'
          : exportFormat === 'image/webp'
            ? 'webp'
            : 'jpg';
      const presetTag =
        edit.presetId && edit.presetId !== 'original' ? `studio-${edit.presetId}` : 'studio';
      const filename = buildConfiguredFilename(
        currentPin.title,
        target.width,
        target.height,
        ext,
        {
          smartFilename: userSettings?.smartFilename ?? true,
          suffix: presetTag,
        }
      );
      triggerBlobDownload(blob, filename);

      const scaleLabel =
        exportScaleMode === 'device-fit'
          ? `${deviceWidth}×${deviceHeight} Exact Fit`
          : exportScaleMode === '2k-standard'
            ? '2K Standard'
            : 'Original 4K';

      recordDownloadHistory(
        { ...currentPin, width: target.width, height: target.height },
        filename,
        `Studio ${scaleLabel} (${ext.toUpperCase()} · ${target.width}×${target.height})`
      );
      flashStatus(
        `Exported ${target.width}×${target.height} ${ext.toUpperCase()} · ${formatByteSize(blob.size)}`
      );
    } catch {
      flashStatus('Export failed. Try JPG format or re-selecting the wallpaper.');
    } finally {
      if (tempObjectUrl) {
        URL.revokeObjectURL(tempObjectUrl);
      }
      setIsExporting(false);
    }
  };

  const [isSetWallpaperOpen, setIsSetWallpaperOpen] = useState<boolean>(false);
  const [isPreparingWallpaper, setIsPreparingWallpaper] = useState<boolean>(false);
  const [studioWallpaperBlob, setStudioWallpaperBlob] = useState<Blob | null>(null);

  const handleOpenSetWallpaper = async () => {
    if (!currentPin || isPreparingWallpaper) return;
    triggerHaptic(24);
    setIsPreparingWallpaper(true);
    let tempObjectUrl: string | null = null;
    try {
      const target = exportTargetDims;
      const toPngBlob = async (canvas: HTMLCanvasElement): Promise<Blob | null> => {
        const direct = await new Promise<Blob | null>((resolve) => {
          try {
            canvas.toBlob((b) => resolve(b), 'image/png');
          } catch {
            resolve(null);
          }
        });
        if (direct) return direct;
        try {
          const res = await fetch(canvas.toDataURL('image/png'));
          return await res.blob();
        } catch {
          return null;
        }
      };

      let blob: Blob | null = null;
      if (loadedImage) {
        const canvas = document.createElement('canvas');
        renderToCanvas(canvas, loadedImage, target.width, target.height, {
          forceAmoledOptimization: exportIncludeAmoledOpt,
        });
        blob = await toPngBlob(canvas);
      }

      if (!blob) {
        const rawSrc = currentPin.imageUrl || currentPin.fallbackUrl;
        if (rawSrc) {
          const fetchUrl =
            rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')
              ? rawSrc
              : `/api/download?url=${encodeURIComponent(rawSrc)}&inline=1`;
          const response = await fetch(fetchUrl);
          if (response.ok) {
            const imgBlob = await response.blob();
            tempObjectUrl = URL.createObjectURL(imgBlob);
            const cleanImg = await new Promise<HTMLImageElement>((resolve, reject) => {
              const el = new Image();
              el.onload = () => resolve(el);
              el.onerror = () => reject(new Error('Image decode failed'));
              el.src = tempObjectUrl!;
            });
            const cleanCanvas = document.createElement('canvas');
            renderToCanvas(cleanCanvas, cleanImg, target.width, target.height, {
              forceAmoledOptimization: exportIncludeAmoledOpt,
            });
            blob = await toPngBlob(cleanCanvas);
          }
        }
      }

      setStudioWallpaperBlob(blob);
      setIsSetWallpaperOpen(true);
    } catch {
      setStudioWallpaperBlob(null);
      setIsSetWallpaperOpen(true);
    } finally {
      if (tempObjectUrl) {
        URL.revokeObjectURL(tempObjectUrl);
      }
      setIsPreparingWallpaper(false);
    }
  };

  // Save custom edit into localStorage under Library -> Studio Edits using compact preview thumbnail
  const handleSaveToLibrary = async () => {
    if (!loadedImage || !currentPin || isSavingLibrary) return;
    triggerHaptic(28);
    setIsSavingLibrary(true);
    try {
      const targetFull = getTargetDimensions(srcWidth, srcHeight, 3840);
      // Compact 540px thumbnail rendered via canvas.toBlob -> compact JPEG data URL for safe localStorage storage
      const thumbDims = getTargetDimensions(srcWidth, srcHeight, 540);
      const thumbCanvas = document.createElement('canvas');
      renderToCanvas(thumbCanvas, loadedImage, thumbDims.width, thumbDims.height);

      const thumbBlob = await new Promise<Blob | null>((resolve) =>
        thumbCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82)
      );
      if (!thumbBlob) throw new Error('Thumbnail generation failed');

      const previewDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('Preview encode failed'));
        reader.readAsDataURL(thumbBlob);
      });

      const activePreset =
        STUDIO_PRESETS.find((p) => p.id === edit.presetId)?.label || 'Custom Mix';

      const entry: StudioLibraryEdit = {
        id: `studio-edit-${currentPin.id}-${Date.now()}`,
        sourcePinId: currentPin.id,
        title: currentPin.title || 'Studio Remix',
        presetLabel: activePreset,
        aspectFormat:
          edit.aspectFormat === 'device'
            ? `My Device (${deviceWidth}×${deviceHeight})`
            : edit.aspectFormat === '16:9'
              ? '16:9 Desktop'
              : edit.aspectFormat,
        width: targetFull.width,
        height: targetFull.height,
        dominantColor: currentPin.dominantColor || '#171717',
        sourceImageUrl: currentPin.imageUrl,
        sourceFallbackUrl: currentPin.fallbackUrl || currentPin.imageUrl,
        previewDataUrl,
        editState: edit as unknown as Record<string, unknown>,
        createdAt: Date.now(),
      };

      onSaveToStudioLibrary?.(entry);
      setJustSavedLibrary(true);
      flashStatus('Saved to Library → Studio Edits');
      window.setTimeout(() => setJustSavedLibrary(false), 1800);
    } catch {
      flashStatus('Could not save edit to Library right now.');
    } finally {
      setIsSavingLibrary(false);
    }
  };

  // GPU preview CSS filter (instant 60fps during drags)
  const liveFilterCss = useMemo(() => {
    if (isComparingOriginal) return 'none';
    const b = Math.max(10, 100 + edit.brightness);
    // Subtle real-time contrast cue while OLED crush bitmap debounces
    const oledInterimContrast =
      edit.oledCrush > 0 && !oledPreviewUrl ? Math.round((edit.oledCrush / 100) * 14) : 0;
    const c = Math.max(20, edit.contrast + oledInterimContrast);
    const s = Math.max(0, edit.saturation);
    return `brightness(${b}%) contrast(${c}%) saturate(${s}%) blur(${edit.blur}px)`;
  }, [
    isComparingOriginal,
    edit.brightness,
    edit.contrast,
    edit.saturation,
    edit.blur,
    edit.oledCrush,
    oledPreviewUrl,
  ]);

  const blurOverscan = !isComparingOriginal && edit.blur > 0 ? 1 + Math.min(0.14, edit.blur * 0.0045) : 1;

  const previewImgSrc = useMemo(() => {
    if (!currentPin) return '';
    if (!isComparingOriginal && edit.oledCrush > 0 && oledPreviewUrl) {
      return oledPreviewUrl;
    }
    return loadedImage?.src || currentPin.fallbackUrl || currentPin.imageUrl;
  }, [currentPin, isComparingOriginal, edit.oledCrush, oledPreviewUrl, loadedImage]);

  // Live Canvas Compositing Pass for Dock Frost Mask (renders exact bottom-up gradient blur on preview stage)
  useEffect(() => {
    const overlayCanvas = dockFrostPreviewCanvasRef.current;
    if (!overlayCanvas) return;

    if (isComparingOriginal || !edit.dockFrostMask || !loadedImage) {
      const clearCtx = overlayCanvas.getContext('2d');
      if (clearCtx) {
        clearCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
      }
      return;
    }

    let rafId = 0;
    rafId = window.requestAnimationFrame(() => {
      const aspect = outputDims.width / Math.max(1, outputDims.height);
      const previewLongEdge = 520;
      const cw =
        aspect >= 1
          ? previewLongEdge
          : Math.max(160, Math.round(previewLongEdge * aspect));
      const ch =
        aspect >= 1
          ? Math.max(160, Math.round(previewLongEdge / aspect))
          : previewLongEdge;

      if (overlayCanvas.width !== cw || overlayCanvas.height !== ch) {
        overlayCanvas.width = cw;
        overlayCanvas.height = ch;
      }

      const ctx = overlayCanvas.getContext('2d');
      if (!ctx) return;

      const drawW = cw * framingGeometry.scaledWRel * blurOverscan;
      const drawH = ch * framingGeometry.scaledHRel * blurOverscan;
      const cx = cw * (0.5 + edit.panX * framingGeometry.maxPanXRel);
      const cy = ch * (0.5 + edit.panY * framingGeometry.maxPanYRel);
      const brightnessPct = Math.max(10, 100 + edit.brightness);
      const contrastPct = Math.max(20, edit.contrast);
      const satPct = Math.max(0, edit.saturation);
      const scaledPreviewBlur =
        edit.blur > 0 ? Math.max(1, Math.round((edit.blur / 320) * Math.min(cw, ch))) : 0;
      const baseFilter = `brightness(${brightnessPct}%) contrast(${contrastPct}%) saturate(${satPct}%)${
        scaledPreviewBlur > 0 ? ` blur(${scaledPreviewBlur}px)` : ''
      }`;

      compositeDockFrostMask(ctx, loadedImage, cw, ch, {
        heightRatio: 0.28,
        overlayOnly: true,
        sourceFrame: {
          dx: cx - drawW / 2,
          dy: cy - drawH / 2,
          dw: drawW,
          dh: drawH,
          baseFilter,
        },
      });
    });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    isComparingOriginal,
    edit.dockFrostMask,
    edit.blur,
    edit.brightness,
    edit.contrast,
    edit.saturation,
    edit.panX,
    edit.panY,
    edit.zoom,
    loadedImage,
    outputDims.width,
    outputDims.height,
    framingGeometry.scaledWRel,
    framingGeometry.scaledHRel,
    framingGeometry.maxPanXRel,
    framingGeometry.maxPanYRel,
    blurOverscan,
  ]);

  const [now] = useState<Date>(() => new Date());
  const clockMeta = useMemo(() => {
    const h = now.getHours() % 12 || 12;
    const m = String(now.getMinutes()).padStart(2, '0');
    return {
      time: `${String(h).padStart(2, '0')}:${m}`,
      date: now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
    };
  }, [now]);

  const isFramedModified =
    edit.zoom > 1.001 || Math.abs(edit.panX) > 0.01 || Math.abs(edit.panY) > 0.01;
  const hasAnyEdits =
    edit.blur > 0 ||
    edit.brightness !== 0 ||
    edit.contrast !== 100 ||
    edit.saturation !== 100 ||
    edit.grain > 0 ||
    edit.oledCrush > 0 ||
    edit.statusBarVignette ||
    edit.dockFrostMask ||
    edit.vignette > 0 ||
    edit.warmth !== 0 ||
    edit.liftShadows > 0 ||
    edit.edgeGlow > 0 ||
    isFramedModified;

  useEffect(() => {
    if (!isSwitchWallOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSwitchWallOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSwitchWallOpen]);

  const exportExtLabel =
    exportFormat === 'image/png'
      ? 'PNG (Lossless)'
      : exportFormat === 'image/webp'
        ? `WEBP (${exportQuality}%)`
        : `JPG (${exportQuality}%)`;

  const ambientStageGlow = useMemo(
    () => buildStudioAmbientGlow(currentPin?.dominantColor, isDark),
    [currentPin?.dominantColor, isDark]
  );

  const quickPickPins = useMemo(() => {
    const seen = new Set<string>();
    const list: PinItem[] = [];
    const pushIfNew = (pin: PinItem | null | undefined) => {
      if (!pin?.id || seen.has(pin.id)) return;
      seen.add(pin.id);
      list.push(pin);
    };
    pushIfNew(currentPin);
    for (const p of recentlyViewed) pushIfNew(p);
    for (const p of favorites) pushIfNew(p);
    for (const p of availablePins) {
      if (list.length >= 24) break;
      pushIfNew(p);
    }
    return list;
  }, [currentPin, recentlyViewed, favorites, availablePins]);

  const openWallpaperPicker = (tab: StudioPickerTab = 'discover') => {
    triggerHaptic(12);
    setPickerInitialTab(tab);
    setIsSwitchWallOpen(true);
  };

  return (
    <section
      aria-label="PinGrab Wallpaper Studio Remixer"
      className="mx-auto w-full max-w-[1440px]"
    >
      {/* Hidden local photo upload input shared across header & quick-pick strip */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadLocalFile}
        className="hidden"
      />

      {/* 1. MINIMALIST SINGLE-ROW TOP UTILITY BAR */}
      <header className="sticky top-0 z-30 pt-safe border-b border-[var(--pg-border-subtle)] bg-[var(--pg-canvas)]/90 backdrop-blur-xl transition-colors duration-200">
        <div className="mx-auto flex h-[50px] sm:h-[54px] w-full max-w-[1360px] items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
          {/* Left: Compact Switch Pill (with thumbnail preview) + Undo / Redo / Reset */}
          <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => openWallpaperPicker('discover')}
              aria-expanded={isSwitchWallOpen}
              aria-label="Choose wallpaper to edit"
              className={`inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-[11.5px] font-semibold transition-all active:scale-95 whitespace-nowrap cursor-pointer ${
                isSwitchWallOpen
                  ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm'
                  : 'border-[var(--pg-border-subtle)] bg-[var(--pg-surface)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)] shadow-pg-sm'
              }`}
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--pg-surface-alt)] ring-1 ring-black/10 dark:ring-white/15">
                {currentPin ? (
                  <img
                    src={getFastGridThumbnailUrl(currentPin)}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Upload className="h-3 w-3 opacity-75" aria-hidden="true" />
                )}
              </span>
              <span>Switch</span>
            </button>

            <div className="flex items-center">
              <button
                type="button"
                onClick={handleUndo}
                disabled={historyPast.length === 0}
                title="Undo (Ctrl+Z)"
                aria-label="Undo edit"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--pg-ink)] transition-colors hover:bg-[var(--pg-surface-alt)] active:scale-95 disabled:opacity-30 cursor-pointer"
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={historyFuture.length === 0}
                title="Redo (Ctrl+Shift+Z)"
                aria-label="Redo edit"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--pg-ink)] transition-colors hover:bg-[var(--pg-surface-alt)] active:scale-95 disabled:opacity-30 cursor-pointer"
              >
                <Redo2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                disabled={!hasAnyEdits}
                title="Reset all adjustments"
                aria-label="Reset all adjustments"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--pg-primary)] transition-colors hover:bg-[var(--pg-surface-alt)] active:scale-95 disabled:opacity-30 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Right: Live Resolution & AMOLED Readout + Theme Toggle */}
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            <div
              aria-label={`Resolution ${srcWidth} by ${srcHeight}${
                liveAmoledPct !== null ? `, ${liveAmoledPct}% AMOLED` : ''
              }${
                liveOledPowerSavedPct !== null
                  ? `, approximately ${liveOledPowerSavedPct}% OLED power saved`
                  : ''
              }`}
              className="flex min-w-0 items-center gap-1 sm:gap-1.5 font-mono text-[10px] sm:text-[11px] font-semibold tabular-nums text-[var(--pg-muted)]"
            >
              {isDecodingHighRes && currentPin && (
                <Loader2
                  className="h-3 w-3 shrink-0 animate-spin text-[var(--pg-primary)]"
                  aria-label="Preparing high-resolution canvas"
                />
              )}
              <span className="hidden md:inline truncate">
                {srcWidth}×{srcHeight}
              </span>
              {liveAmoledPct !== null ? (
                <>
                  <span aria-hidden="true" className="hidden md:inline opacity-45">
                    ·
                  </span>
                  <span className="shrink-0 text-[var(--pg-sage)]">
                    {liveAmoledPct}% AMOLED
                  </span>
                  {liveOledPowerSavedPct !== null && (
                    <>
                      <span aria-hidden="true" className="opacity-45">
                        ·
                      </span>
                      <span className="shrink-0 text-[var(--pg-ink)]">
                        ~{liveOledPowerSavedPct}%{' '}
                        <span className="hidden min-[400px]:inline">Power </span>Saved
                      </span>
                    </>
                  )}
                </>
              ) : (
                <span className="truncate">
                  {srcWidth}×{srcHeight}
                </span>
              )}
            </div>

            {onToggleTheme && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onToggleTheme();
                }}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                title={isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-[var(--pg-border-subtle)] bg-[var(--pg-surface)] text-[var(--pg-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-surface-alt)] active:scale-95 cursor-pointer"
              >
                {isDark ? (
                  <Sun className="h-3.5 w-3.5 text-[var(--pg-amber)]" aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-[var(--pg-ink)]" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Responsive Studio Workspace: Edge-to-Edge Live Preview Stage + Quick-Pick Strip + Sleek Material 3 Bottom Sheet */}
      <div className="mx-auto grid w-full max-w-[1360px] grid-cols-1 lg:grid-cols-12 lg:gap-7 lg:px-8 lg:pt-4 lg:items-start">
        {/* 2. LARGE EDGE-TO-EDGE LIVE PREVIEW STAGE + QUICK-PICK & UPLOAD STRIP */}
        <div className="sticky top-[calc(50px+env(safe-area-inset-top,0px))] sm:top-[calc(54px+env(safe-area-inset-top,0px))] lg:top-[70px] z-10 flex w-full flex-col bg-[var(--pg-canvas)] lg:col-span-6 xl:col-span-7 lg:bg-transparent">
          <div
            style={{ backgroundImage: ambientStageGlow }}
            className="relative flex h-[47dvh] min-h-[296px] max-h-[500px] w-full flex-col items-center justify-center overflow-hidden px-4 pt-2.5 pb-14 transition-colors duration-300 lg:h-[calc(100dvh-286px)] lg:min-h-[410px] lg:max-h-[600px] lg:rounded-[28px] lg:bg-[var(--pg-surface-alt)]/35 lg:pb-15"
          >
          {!currentPin ? (
            <div className="flex flex-col items-center gap-3 text-center text-xs text-[var(--pg-muted)]">
              <ImageIcon className="h-9 w-9 opacity-55" aria-hidden="true" />
              <p>Upload a photo or tap Switch to start editing.</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] px-4 text-xs font-semibold text-[var(--pg-ink)] shadow-pg-sm hover:bg-[var(--pg-surface-alt)] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload Photo</span>
              </button>
            </div>
          ) : (
            /* Sleek Borderless-Feeling Phone / Desktop Frame */
            <div
              className={`relative flex items-center justify-center transition-all duration-200 ${
                isDesktopAspect
                  ? 'w-full max-w-[360px] lg:max-w-[460px] rounded-[16px] p-[2px] bg-zinc-900/95 ring-1 ring-black/15 dark:ring-white/20 shadow-[0_24px_60px_rgba(0,0,0,0.3)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.68)]'
                  : 'h-full max-h-full rounded-[28px] sm:rounded-[34px] p-[2px] bg-zinc-900/95 ring-1 ring-black/15 dark:ring-white/20 shadow-[0_24px_60px_rgba(0,0,0,0.32)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.72)]'
              }`}
            >
              {/* Inner Screen Viewport */}
              <div
                ref={stageFrameRef}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                style={{
                  aspectRatio: `${outputDims.width} / ${outputDims.height}`,
                  height: isDesktopAspect ? 'auto' : '100%',
                  width: isDesktopAspect ? '100%' : 'auto',
                  maxWidth: '100%',
                  maxHeight: '100%',
                }}
                className={`relative overflow-hidden bg-black select-none ${
                  isDesktopAspect ? 'rounded-[14px]' : 'rounded-[26px] sm:rounded-[32px]'
                } ${
                  framingGeometry.canPan && !isComparingOriginal
                    ? isDraggingPan
                      ? 'cursor-grabbing touch-none'
                      : 'cursor-grab touch-none'
                    : ''
                }`}
              >
                {/* Primary GPU-Composited Wallpaper Layer */}
                {previewImgSrc && (
                  <img
                    src={previewImgSrc}
                    alt={currentPin.title || 'Studio wallpaper preview'}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    style={{
                      width: `${framingGeometry.scaledWRel * 100}%`,
                      height: `${framingGeometry.scaledHRel * 100}%`,
                      maxWidth: 'none',
                      left: `${50 + edit.panX * framingGeometry.maxPanXRel * 100}%`,
                      top: `${50 + edit.panY * framingGeometry.maxPanYRel * 100}%`,
                      transform: `translate(-50%, -50%) scale(${blurOverscan})`,
                      filter: liveFilterCss,
                    }}
                    className={`pointer-events-none absolute z-[1] object-cover will-change-[filter,transform] ${
                      !isDraggingPan ? 'transition-[filter,transform] duration-300 ease-out' : ''
                    }`}
                  />
                )}

                {/* Warm / Cool Editorial Tone Tint */}
                {!isComparingOriginal && edit.warmth !== 0 && (
                  <div
                    aria-hidden="true"
                    style={{
                      mixBlendMode: 'soft-light',
                      backgroundColor:
                        edit.warmth > 0
                          ? `rgba(255, 168, 76, ${Math.min(0.38, Math.abs(edit.warmth) / 85)})`
                          : `rgba(76, 165, 255, ${Math.min(0.38, Math.abs(edit.warmth) / 85)})`,
                    }}
                    className="pointer-events-none absolute inset-0 z-[2] transition-colors duration-300 ease-out"
                  />
                )}

                {/* Lifted Shadows Matte Overlay */}
                {!isComparingOriginal && edit.liftShadows > 0 && (
                  <div
                    aria-hidden="true"
                    style={{
                      mixBlendMode: 'lighten',
                      backgroundColor: `rgba(34, 31, 30, ${Math.min(0.28, edit.liftShadows / 115)})`,
                    }}
                    className="pointer-events-none absolute inset-0 z-[3] transition-colors duration-300 ease-out"
                  />
                )}

                {/* Warm / Dark Radial Vignette */}
                {!isComparingOriginal && edit.vignette > 0 && (
                  <div
                    aria-hidden="true"
                    style={{
                      background:
                        edit.warmth > 0
                          ? `radial-gradient(circle at center, rgba(0,0,0,0) 26%, rgba(20,12,6,${Math.min(0.84, (edit.vignette / 100) * 1.15)}) 100%)`
                          : `radial-gradient(circle at center, rgba(0,0,0,0) 26%, rgba(0,0,0,${Math.min(0.84, (edit.vignette / 100) * 1.15)}) 100%)`,
                    }}
                    className="pointer-events-none absolute inset-0 z-[4] transition-opacity duration-300 ease-out"
                  />
                )}

                {/* Frosted Glass Edge Glow */}
                {!isComparingOriginal && edit.edgeGlow > 0 && (
                  <div
                    aria-hidden="true"
                    style={{
                      boxShadow: `inset 0 0 0 2px rgba(255,255,255,${Math.min(0.42, (edit.edgeGlow / 100) * 0.36)}), inset 0 18px 28px rgba(255,255,255,${Math.min(0.26, (edit.edgeGlow / 100) * 0.22)})`,
                    }}
                    className={`pointer-events-none absolute inset-0 z-[5] transition-all duration-300 ease-out ${
                      isDesktopAspect ? 'rounded-[14px]' : 'rounded-[26px] sm:rounded-[32px]'
                    }`}
                  />
                )}

                {/* Organic Film Grain Overlay */}
                {!isComparingOriginal && edit.grain > 0 && (
                  <div
                    aria-hidden="true"
                    style={{
                      backgroundImage: FILM_GRAIN_OVERLAY_DATA_URL,
                      opacity: Math.min(0.32, edit.grain / 135),
                      mixBlendMode: 'overlay',
                    }}
                    className="pointer-events-none absolute inset-0 z-[6] transition-opacity duration-300 ease-out"
                  />
                )}

                {/* Readability Mask 1: Status Bar Vignette (live preview layer) */}
                {!isComparingOriginal && edit.statusBarVignette && (
                  <div
                    aria-hidden="true"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.28) 48%, rgba(0,0,0,0) 100%)',
                    }}
                    className="pointer-events-none absolute inset-x-0 top-0 z-[7] h-[21%]"
                  />
                )}

                {/* Readability Mask 2: Dock Frost Mask (Canvas-Composited Bottom-Up Gradient Blur) */}
                {!isComparingOriginal && edit.dockFrostMask && (
                  <canvas
                    ref={dockFrostPreviewCanvasRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-[7] h-full w-full"
                  />
                )}

                {/* Framing Alignment Grid while Panning */}
                {isDraggingPan && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-[8] grid grid-cols-3 grid-rows-3"
                  >
                    {Array.from({ length: 9 }).map((_, idx) => (
                      <div key={idx} className="border border-white/25" />
                    ))}
                  </div>
                )}

                {/* Subtle Original Compare Tag ONLY while holding Compare */}
                {isComparingOriginal && (
                  <div className="pointer-events-none absolute top-7 left-1/2 z-[14] -translate-x-1/2 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                    Original
                  </div>
                )}

                {/* Phone Micro Dynamic Island (Portrait only) */}
                {!isDesktopAspect && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 left-1/2 z-[12] h-2.5 w-10 sm:h-3 sm:w-12 -translate-x-1/2 rounded-full bg-black/95 ring-1 ring-white/10"
                  />
                )}

                {/* HOME SCREEN OVERLAY */}
                {previewOverlay === 'home' && !isDesktopAspect && (
                  <div className="pointer-events-none absolute inset-0 z-[10] flex flex-col justify-between px-3 sm:px-3.5 pt-7 sm:pt-9 pb-3.5 sm:pb-4 text-white">
                    <div className="space-y-2 sm:space-y-3">
                      <div className="flex items-center justify-between rounded-full bg-black/35 px-2.5 py-1 backdrop-blur-md border border-white/20">
                        <span className="flex items-center gap-1 text-[8px] sm:text-[9px] font-medium text-white/85">
                          <Search className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>Search</span>
                        </span>
                        <span className="text-[8px] sm:text-[9px] font-mono tabular-nums text-white/75">
                          {clockMeta.time}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                        {[
                          { name: 'Weather', Icon: CloudSun, bg: 'bg-sky-500/85' },
                          { name: 'Mail', Icon: Mail, bg: 'bg-rose-500/85' },
                          { name: 'Music', Icon: Music, bg: 'bg-emerald-500/85' },
                          { name: 'Settings', Icon: Settings, bg: 'bg-zinc-700/85' },
                          { name: 'Browser', Icon: Globe, bg: 'bg-amber-500/85' },
                          { name: 'Photos', Icon: ImageIcon, bg: 'bg-indigo-500/85' },
                          { name: 'Studio', Icon: Sliders, bg: 'bg-teal-500/85' },
                          { name: 'Camera', Icon: Camera, bg: 'bg-stone-700/85' },
                        ].map(({ name, Icon, bg }) => (
                          <div key={name} className="flex flex-col items-center gap-0.5">
                            <span
                              className={`flex h-6.5 w-6.5 sm:h-8 sm:w-8 items-center justify-center rounded-[9px] sm:rounded-[11px] ${bg} shadow-md ring-1 ring-white/20`}
                            >
                              <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-white" aria-hidden="true" />
                            </span>
                            <span className="hidden sm:block text-[7.5px] font-semibold tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                              {name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-around rounded-[14px] sm:rounded-[18px] bg-black/35 px-2 py-1.5 backdrop-blur-md border border-white/20">
                      {[
                        { Icon: Phone, bg: 'bg-emerald-500' },
                        { Icon: Globe, bg: 'bg-sky-500' },
                        { Icon: Mail, bg: 'bg-rose-500' },
                        { Icon: Camera, bg: 'bg-zinc-800' },
                      ].map(({ Icon, bg }, i) => (
                        <span
                          key={i}
                          className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-[8px] sm:rounded-[9px] ${bg} shadow-sm`}
                        >
                          <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-white" aria-hidden="true" />
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* LOCK SCREEN OVERLAY */}
                {previewOverlay === 'lock' && !isDesktopAspect && (
                  <div className="pointer-events-none absolute inset-0 z-[10] flex flex-col items-center justify-between px-3 pt-8 sm:pt-11 pb-4 sm:pb-5 text-white">
                    <div className="flex flex-col items-center text-center drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)]">
                      <Lock className="mb-0.5 h-3 w-3 opacity-85" aria-hidden="true" />
                      <span className="text-[9px] sm:text-[11px] font-semibold tracking-wide text-white/95">
                        {clockMeta.date}
                      </span>
                      <span className="mt-0.5 font-display text-[32px] sm:text-[42px] font-bold leading-none tracking-tight tabular-nums">
                        {clockMeta.time}
                      </span>
                    </div>

                    <div className="flex w-full items-center justify-between px-1.5">
                      <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-black/40 backdrop-blur-md border border-white/20">
                        <Flashlight className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-white" aria-hidden="true" />
                      </span>
                      <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-black/40 backdrop-blur-md border border-white/20">
                        <Camera className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-white" aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                )}

                {/* Phone Home Indicator Bar */}
                {!isDesktopAspect && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-1 left-1/2 z-[12] h-0.5 sm:h-1 w-12 sm:w-14 -translate-x-1/2 rounded-full bg-white/75"
                  />
                )}
              </div>
            </div>
          )}

          {loadError && (
            <div className="absolute inset-x-4 top-3 z-[18] rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface)]/95 px-3 py-1.5 text-center text-[11px] font-medium text-[var(--pg-ink)] shadow-pg-sm">
              {loadError}
            </div>
          )}

          {/* Floating Glassmorphic Pill Bar at Bottom Edge of Preview Stage: Clean | Home | Lock + Compare */}
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[22] flex items-center justify-center px-3">
            <div className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-white/15 bg-zinc-950/68 p-1 text-white backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_12px_32px_rgba(0,0,0,0.38)]">
              <div
                role="tablist"
                aria-label="Studio preview overlay mode"
                className="inline-flex items-center gap-0.5"
              >
                {(
                  [
                    { id: 'clean', label: 'Clean', Icon: Eye },
                    { id: 'home', label: 'Home', Icon: Home },
                    { id: 'lock', label: 'Lock', Icon: Lock },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = previewOverlay === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        triggerHaptic(12);
                        setPreviewOverlay(id);
                      }}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white/24 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                          : 'text-white/72 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/18" />

              {/* Tactile Press-and-Hold Compare Eye Button */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setIsComparingOriginal(true);
                }}
                onPointerUp={() => setIsComparingOriginal(false)}
                onPointerLeave={() => setIsComparingOriginal(false)}
                onPointerCancel={() => setIsComparingOriginal(false)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    setIsComparingOriginal(true);
                  }
                }}
                onKeyUp={() => setIsComparingOriginal(false)}
                onBlur={() => setIsComparingOriginal(false)}
                aria-pressed={isComparingOriginal}
                title="Hold to compare original wallpaper"
                aria-label="Hold to compare original wallpaper"
                className={`inline-flex h-8 select-none items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
                  isComparingOriginal
                    ? 'bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] scale-[0.97]'
                    : 'text-white/85 hover:bg-white/12 hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{isComparingOriginal ? 'Original' : 'Compare'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* VISIBLE HORIZONTAL QUICK-PICK & UPLOAD STRIP (Directly below Clean | Home | Lock | Compare pill) */}
        <div
          aria-label="Quick-pick and upload wallpapers"
          className="w-full px-3 pt-1.5 pb-3.5 lg:px-0 lg:pt-3 lg:pb-0"
        >
          <div className="flex items-center gap-2 overflow-x-auto py-1 px-0.5 no-scrollbar">
            {/* + Upload Tile */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                fileInputRef.current?.click();
              }}
              aria-label="Upload local photo from device"
              className="group flex h-[60px] w-[48px] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[var(--pg-primary)]/60 bg-[var(--pg-primary)]/8 text-[var(--pg-primary)] transition-all hover:bg-[var(--pg-primary)]/14 active:scale-95 cursor-pointer"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
              <span className="text-[9.5px] font-bold leading-none whitespace-nowrap">
                Upload
              </span>
            </button>

            {/* Browse Tile (opens complete 4-tab Choose Wallpaper to Edit sheet) */}
            <button
              type="button"
              onClick={() => openWallpaperPicker('discover')}
              aria-label="Browse all wallpapers to edit"
              className="group flex h-[60px] w-[48px] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-surface-alt)] active:scale-95 cursor-pointer"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
              <span className="text-[9.5px] font-semibold leading-none whitespace-nowrap">
                Browse
              </span>
            </button>

            <span aria-hidden="true" className="h-7 w-px shrink-0 bg-[var(--pg-border-subtle)]" />

            {/* Scrollable Thumbnails of Recent & Favorite Wallpapers with Coral Active Ring */}
            {quickPickPins.map((pin) => {
              const isSelected = currentPin?.id === pin.id;
              return (
                <button
                  key={`quick-pick-${pin.id}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic(12);
                    onSelectPinForStudio(pin);
                  }}
                  aria-label={`Switch to ${pin.title}`}
                  aria-pressed={isSelected}
                  className={`group relative h-[60px] w-[42px] shrink-0 overflow-hidden rounded-2xl bg-[var(--pg-surface-alt)] transition-all duration-150 active:scale-95 cursor-pointer ${
                    isSelected
                      ? 'ring-2 ring-[#E87A61] dark:ring-[#F08C74] ring-offset-2 ring-offset-[var(--pg-canvas)] shadow-pg-md'
                      : 'border border-[var(--pg-border-subtle)] opacity-85 hover:opacity-100'
                  }`}
                >
                  <img
                    src={getFastGridThumbnailUrl(pin)}
                    alt={pin.title}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  {isSelected && (
                    <span className="absolute top-1 right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#E87A61] text-white shadow-xs">
                      <Check className="h-2 w-2 stroke-[3]" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        </div>

        {/* 3. MODERN, SLEEK FLAT MATERIAL 3 BOTTOM EDITOR SHEET */}
        <div className="relative z-20 -mt-2 rounded-t-[26px] border-t border-[var(--pg-border-subtle)] bg-[var(--pg-surface)] pb-[calc(150px+env(safe-area-inset-bottom,0px))] shadow-[0_-10px_36px_rgba(0,0,0,0.06)] dark:shadow-[0_-12px_40px_rgba(0,0,0,0.42)] transition-colors duration-200 lg:col-span-6 xl:col-span-5 lg:mt-0 lg:mb-[152px] lg:rounded-[28px] lg:border lg:shadow-pg-lg lg:pb-4">
          {/* Subtle Sheet Drag Indicator (Mobile only) */}
          <div
            aria-hidden="true"
            className="mx-auto mt-2 mb-0.5 h-1 w-8 rounded-full bg-[var(--pg-ink)]/15 lg:hidden"
          />

          {/* Crisp Horizontal Underline Tool Tab Bar */}
          <div
            role="tablist"
            aria-label="Studio editing sections"
            className="grid grid-cols-4 border-b border-[var(--pg-border-subtle)] px-2 sm:px-4"
          >
            {(
              [
                { id: 'presets', label: 'Presets' },
                { id: 'adjust', label: 'Adjust' },
                { id: 'crop', label: 'Crop & Ratio' },
                { id: 'export', label: 'Export' },
              ] as const
            ).map(({ id, label }) => {
              const active = activeDeckTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    triggerHaptic(10);
                    setActiveDeckTab(id);
                  }}
                  className={`relative flex h-10 items-center justify-center px-1 text-xs font-semibold transition-[color,transform] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.97] whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-[var(--pg-primary)]'
                      : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  {active && (
                    <motion.span
                      layoutId={prefersReducedMotion ? undefined : 'studio-sheet-tab-underline'}
                      transition={getM3Transition(prefersReducedMotion)}
                      className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full bg-[var(--pg-primary)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Flat Sheet Body (No heavy nested cards or inner boxes) */}
          <div className="px-4 pt-3.5 pb-4 sm:px-5 sm:pt-4">
            <AnimatePresence mode="wait" initial={false}>
            {/* SUB-TAB 1: PRESETS (Live-Preview 1-Tap Editorial Presets) */}
            {activeDeckTab === 'presets' && (
              <motion.div
                key="studio-tab-presets"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={getM3Transition(prefersReducedMotion)}
                className="space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-[var(--pg-ink)]">
                      1-Tap Editorial Presets
                    </span>
                    <p className="text-[10.5px] text-[var(--pg-muted)]">
                      Live preview on your wallpaper · fine-tune in Adjust
                    </p>
                  </div>
                  {hasAnyEdits && (
                    <button
                      type="button"
                      onClick={handleResetAll}
                      className="inline-flex h-7 items-center gap-1 rounded-full bg-[var(--pg-surface-alt)] px-2.5 text-[11px] font-semibold text-[var(--pg-primary)] transition-opacity hover:opacity-85 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {STUDIO_PRESETS.map((preset) => {
                    const isActive = edit.presetId === preset.id;
                    const thumbSrc =
                      loadedImage?.src || currentPin?.fallbackUrl || currentPin?.imageUrl || '';
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        aria-pressed={isActive}
                        className="group flex flex-col items-start text-left transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                      >
                        <div
                          className={`relative mb-1.5 h-[72px] sm:h-[80px] w-full overflow-hidden rounded-2xl bg-[var(--pg-surface-alt)] transition-all duration-200 ${
                            isActive
                              ? 'ring-2 ring-[var(--pg-primary)] ring-offset-2 ring-offset-[var(--pg-surface)] shadow-pg-sm'
                              : 'border border-[var(--pg-border-subtle)] opacity-92 group-hover:opacity-100'
                          }`}
                        >
                          {thumbSrc && (
                            <img
                              src={thumbSrc}
                              alt=""
                              aria-hidden="true"
                              referrerPolicy="no-referrer"
                              style={{
                                filter: preset.swatchFilter,
                                transform:
                                  preset.id === 'frosted-glass' ? 'scale(1.12)' : undefined,
                              }}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          )}
                          {preset.swatchOverlay && preset.id !== 'frosted-glass' && (
                            <div
                              aria-hidden="true"
                              style={{ background: preset.swatchOverlay }}
                              className="absolute inset-0"
                            />
                          )}
                          {preset.id === 'frosted-glass' && (
                            <div
                              aria-hidden="true"
                              style={{ boxShadow: preset.swatchOverlay }}
                              className="absolute inset-0 rounded-2xl"
                            />
                          )}
                          {isActive && (
                            <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-sm">
                              <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                        <span
                          className={`w-full truncate text-[11.5px] font-semibold leading-tight ${
                            isActive ? 'text-[var(--pg-primary)]' : 'text-[var(--pg-ink)]'
                          }`}
                        >
                          {preset.label}
                        </span>
                        <span className="w-full truncate text-[10px] text-[var(--pg-muted)] leading-tight">
                          {preset.caption}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* SUB-TAB 2: ADJUST (2-column sleek Material 3 pro sliders + 16px bottom scroll breathing room) */}
            {activeDeckTab === 'adjust' && (
              <motion.div
                key="studio-tab-adjust"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={getM3Transition(prefersReducedMotion)}
                className="space-y-3 pb-4"
              >
                <div className="grid grid-cols-2 gap-x-4 sm:gap-x-6 gap-y-2.5">
                  <Material3Slider
                    id="studio-slider-blur"
                    label="Blur"
                    value={edit.blur}
                    min={0}
                    max={28}
                    step={1}
                    defaultValue={0}
                    formatValue={(v) => `${v}px`}
                    onChange={(v) =>
                      applyEditChange((prev) => ({ ...prev, blur: v, presetId: 'custom' }))
                    }
                  />

                  <Material3Slider
                    id="studio-slider-brightness"
                    label="Dim"
                    value={edit.brightness}
                    min={-50}
                    max={20}
                    step={1}
                    defaultValue={0}
                    formatValue={(v) => (v > 0 ? `+${v}%` : `${v}%`)}
                    onChange={(v) =>
                      applyEditChange((prev) => ({ ...prev, brightness: v, presetId: 'custom' }))
                    }
                  />

                  <Material3Slider
                    id="studio-slider-contrast"
                    label="Contrast"
                    value={edit.contrast}
                    min={80}
                    max={140}
                    step={1}
                    defaultValue={100}
                    formatValue={(v) => `${v}%`}
                    onChange={(v) =>
                      applyEditChange((prev) => ({ ...prev, contrast: v, presetId: 'custom' }))
                    }
                  />

                  <Material3Slider
                    id="studio-slider-saturation"
                    label="Saturation"
                    value={edit.saturation}
                    min={0}
                    max={150}
                    step={1}
                    defaultValue={100}
                    formatValue={(v) => `${v}%`}
                    onChange={(v) =>
                      applyEditChange((prev) => ({ ...prev, saturation: v, presetId: 'custom' }))
                    }
                  />

                  <Material3Slider
                    id="studio-slider-grain"
                    label="Grain"
                    value={edit.grain}
                    min={0}
                    max={40}
                    step={1}
                    defaultValue={0}
                    formatValue={(v) => `${v}%`}
                    accentTone="amber"
                    onChange={(v) =>
                      applyEditChange((prev) => ({ ...prev, grain: v, presetId: 'custom' }))
                    }
                  />

                  <Material3Slider
                    id="studio-slider-oled"
                    label="AMOLED Crush"
                    value={edit.oledCrush}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={0}
                    formatValue={(v) => `${v}%`}
                    accentTone="sage"
                    onChange={(v) =>
                      applyEditChange((prev) => ({ ...prev, oledCrush: v, presetId: 'custom' }))
                    }
                  />
                </div>

                {/* Auto-Detected Top 10% Bright Highlight Fix Chip (Recorded in Undo/Redo) */}
                {hasTopStatusHotspot && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--pg-amber)]/35 bg-[var(--pg-amber)]/10 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Sparkles
                        className="h-3.5 w-3.5 shrink-0 text-[var(--pg-amber)]"
                        aria-hidden="true"
                      />
                      <span className="truncate text-[11px] font-medium text-[var(--pg-ink)]">
                        {edit.statusBarVignette
                          ? 'Top status-bar highlight softened'
                          : 'Bright highlight detected behind status bar'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(14);
                        applyEditChange(
                          (prev) => ({
                            ...prev,
                            statusBarVignette: !prev.statusBarVignette,
                            presetId: 'custom',
                          }),
                          true
                        );
                      }}
                      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-all active:scale-95 whitespace-nowrap cursor-pointer ${
                        edit.statusBarVignette
                          ? 'bg-[var(--pg-sage)]/20 text-[var(--pg-sage)] hover:bg-[var(--pg-sage)]/30'
                          : 'bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm hover:bg-[var(--pg-primary-hover)]'
                      }`}
                    >
                      {edit.statusBarVignette ? (
                        <>
                          <Check className="h-3 w-3 stroke-[2.8]" aria-hidden="true" />
                          <span>Softened</span>
                        </>
                      ) : (
                        <span>Soften Top Hotspot</span>
                      )}
                    </button>
                  </div>
                )}

                {/* One-Tap Readability Masks: Status Bar Vignette & Dock Frost Mask */}
                <div className="border-t border-[var(--pg-border-subtle)] pt-2.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--pg-muted)]">
                      Readability Masks
                    </span>
                    {liveAmoledPct !== null && (
                      <span className="font-mono text-[10.5px] font-semibold text-[var(--pg-sage)] tabular-nums">
                        {liveAmoledPct}% AMOLED
                        {liveOledPowerSavedPct !== null
                          ? ` · ~${liveOledPowerSavedPct}% Power Saved`
                          : ''}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={edit.statusBarVignette}
                      onClick={() => {
                        triggerHaptic(14);
                        applyEditChange(
                          (prev) => ({
                            ...prev,
                            statusBarVignette: !prev.statusBarVignette,
                            presetId: 'custom',
                          }),
                          true
                        );
                      }}
                      className={`flex min-h-[44px] items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.98] cursor-pointer ${
                        edit.statusBarVignette
                          ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)]/12 text-[var(--pg-ink)] shadow-pg-sm'
                          : 'border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)]/65 text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block truncate text-[11.5px] font-semibold">
                          Status Bar Vignette
                        </span>
                        <span className="block truncate text-[10px] text-[var(--pg-muted)]">
                          Top clock scrim
                        </span>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                          edit.statusBarVignette
                            ? 'bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]'
                            : 'border border-[var(--pg-border)] bg-[var(--pg-surface)]'
                        }`}
                      >
                        {edit.statusBarVignette && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={edit.dockFrostMask}
                      onClick={() => {
                        triggerHaptic(14);
                        applyEditChange(
                          (prev) => ({
                            ...prev,
                            dockFrostMask: !prev.dockFrostMask,
                            presetId: 'custom',
                          }),
                          true
                        );
                      }}
                      className={`flex min-h-[44px] items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.98] cursor-pointer ${
                        edit.dockFrostMask
                          ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)]/12 text-[var(--pg-ink)] shadow-pg-sm'
                          : 'border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)]/65 text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block truncate text-[11.5px] font-semibold">
                          Dock Frost Mask
                        </span>
                        <span className="block truncate text-[10px] text-[var(--pg-muted)]">
                          Bottom gradient blur
                        </span>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                          edit.dockFrostMask
                            ? 'bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]'
                            : 'border border-[var(--pg-border)] bg-[var(--pg-surface)]'
                        }`}
                      >
                        {edit.dockFrostMask && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                    </button>
                  </div>
                </div>

                <p className="text-center text-[10.5px] text-[var(--pg-muted)]">
                  Double-tap any slider or value to reset
                </p>
              </motion.div>
            )}

            {/* SUB-TAB 3: CROP & RATIO */}
            {activeDeckTab === 'crop' && (
              <motion.div
                key="studio-tab-crop"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={getM3Transition(prefersReducedMotion)}
                className="space-y-3.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pg-ink)]">
                    <Crop className="h-3.5 w-3.5 text-[var(--pg-muted)]" aria-hidden="true" />
                    <span>Aspect Ratio</span>
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--pg-muted)] tabular-nums">
                    {outputDims.width} × {outputDims.height} px
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Target wallpaper aspect ratio"
                  className="space-y-2"
                >
                  {/* Auto-Detected Device Resolution Featured Pill */}
                  {aspectOptions
                    .filter((opt) => opt.id === 'device')
                    .map((option) => {
                      const active = edit.aspectFormat === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            triggerHaptic(14);
                            applyEditChange(
                              (prev) => ({
                                ...prev,
                                aspectFormat: option.id,
                                panX: 0,
                                panY: 0,
                              }),
                              true
                            );
                          }}
                          className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-full border px-3.5 py-2 text-left transition-all active:scale-[0.99] cursor-pointer ${
                            active
                              ? 'border-transparent bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-pg-sm'
                              : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/85 text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 text-xs font-semibold whitespace-nowrap">
                            <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{option.label}</span>
                          </span>
                          <span
                            className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                              active ? 'text-[var(--pg-sage-ink)]/90' : 'text-[var(--pg-muted)]'
                            }`}
                          >
                            {deviceWidth}×{deviceHeight} · {detectedDevice.dpr}×
                          </span>
                        </button>
                      );
                    })}

                  {/* Standard Ratio Pills: 19.5:9, 20:9, Tablet, Desktop, Original */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {aspectOptions
                      .filter((opt) => opt.id !== 'device')
                      .map((option) => {
                        const active = edit.aspectFormat === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              triggerHaptic(14);
                              applyEditChange(
                                (prev) => ({
                                  ...prev,
                                  aspectFormat: option.id,
                                  panX: 0,
                                  panY: 0,
                                }),
                                true
                              );
                            }}
                            className={`inline-flex h-9 items-center gap-1 rounded-full px-3 text-[11.5px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-pg-sm'
                                : 'bg-[var(--pg-surface-alt)]/85 text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                            }`}
                          >
                            <span>{option.label}</span>
                            {option.sublabel && (
                              <span
                                className={`text-[10px] font-normal ${
                                  active ? 'text-[var(--pg-sage-ink)]/80' : 'text-[var(--pg-muted)]'
                                }`}
                              >
                                {option.sublabel}
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div className="border-t border-[var(--pg-border-subtle)] pt-3">
                  <Material3Slider
                    id="studio-slider-zoom"
                    label="Framing Zoom"
                    value={edit.zoom}
                    min={1}
                    max={2.5}
                    step={0.05}
                    defaultValue={1}
                    formatValue={(v) => `${v.toFixed(2)}×`}
                    accentTone="sage"
                    onChange={(v) =>
                      applyEditChange((prev) => ({
                        ...prev,
                        zoom: v,
                        ...(v <= 1.001 ? { panX: 0, panY: 0 } : {}),
                      }))
                    }
                    onReset={() =>
                      applyEditChange((prev) => ({ ...prev, zoom: 1, panX: 0, panY: 0 }), true)
                    }
                  />

                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--pg-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Move className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {framingGeometry.canPan
                          ? 'Drag preview stage to pan framing'
                          : 'Zoom in or change ratio to pan'}
                      </span>
                    </span>
                    {isFramedModified && (
                      <button
                        type="button"
                        onClick={() =>
                          applyEditChange((prev) => ({ ...prev, zoom: 1, panX: 0, panY: 0 }), true)
                        }
                        className="font-semibold text-[var(--pg-primary)] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Center Frame
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* SUB-TAB 4: EXPORT (Full-Resolution Format, Scale, Quality & AMOLED Pass) */}
            {activeDeckTab === 'export' && (
              <motion.div
                key="studio-tab-export"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={getM3Transition(prefersReducedMotion)}
                className="space-y-4"
              >
                {/* 1. Format Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--pg-ink)]">
                      Export Format
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[var(--pg-muted)] tabular-nums">
                      {exportTargetDims.width}×{exportTargetDims.height} px ·{' '}
                      <span className="text-[var(--pg-primary)]">{estimatedExportSizeLabel}</span>
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Export image format"
                    className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[var(--pg-surface-alt)] p-1"
                  >
                    {(
                      [
                        { mime: 'image/png', shortLabel: 'PNG', subLabel: 'Lossless' },
                        { mime: 'image/webp', shortLabel: 'WEBP', subLabel: 'Optimized' },
                        { mime: 'image/jpeg', shortLabel: 'JPG', subLabel: 'Universal' },
                      ] as const
                    ).map((fmt) => {
                      const active = exportFormat === fmt.mime;
                      return (
                        <button
                          key={fmt.mime}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            triggerHaptic(10);
                            setExportFormat(fmt.mime);
                          }}
                          className={`flex flex-col items-center justify-center rounded-xl py-2 px-2 text-center transition-all cursor-pointer ${
                            active
                              ? 'bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm ring-1 ring-[var(--pg-primary)]/35'
                              : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                          }`}
                        >
                          <span className="text-[11.5px] font-bold leading-tight whitespace-nowrap">
                            {fmt.shortLabel}{' '}
                            <span className="font-medium opacity-80">({fmt.subLabel})</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Resolution Scale Selector */}
                <div className="space-y-2 border-t border-[var(--pg-border-subtle)] pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--pg-ink)]">
                      Resolution Scale
                    </span>
                    <span className="font-mono text-[10.5px] text-[var(--pg-muted)] tabular-nums">
                      {exportExtLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'original-4k',
                          label: 'Original 4K',
                          sublabel: '100% scale',
                        },
                        {
                          id: 'device-fit',
                          label: 'My Device Exact Fit',
                          sublabel: `${deviceWidth}×${deviceHeight}`,
                        },
                        {
                          id: '2k-standard',
                          label: '2K Standard',
                          sublabel: 'Up to 2560px',
                        },
                      ] as const
                    ).map((scaleOpt) => {
                      const active = exportScaleMode === scaleOpt.id;
                      return (
                        <button
                          key={scaleOpt.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic(12);
                            setExportScaleMode(scaleOpt.id);
                          }}
                          aria-pressed={active}
                          className={`flex flex-col items-start rounded-2xl border px-3 py-2 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)]/10 text-[var(--pg-ink)] shadow-pg-sm'
                              : 'border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)]/55 text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                          }`}
                        >
                          <span
                            className={`w-full truncate text-[11px] font-semibold leading-tight ${
                              active ? 'text-[var(--pg-primary)]' : 'text-[var(--pg-ink)]'
                            }`}
                          >
                            {scaleOpt.label}
                          </span>
                          <span className="mt-0.5 w-full truncate font-mono text-[10px] text-[var(--pg-muted)] tabular-nums">
                            {scaleOpt.sublabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Quality & AMOLED Optimization Options */}
                <div className="space-y-3 border-t border-[var(--pg-border-subtle)] pt-3">
                  {exportFormat === 'image/png' ? (
                    <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--pg-surface-alt)]/55 px-3.5 py-2.5">
                      <span className="text-[11.5px] font-semibold text-[var(--pg-ink)]">
                        Compression Quality
                      </span>
                      <span className="rounded-full bg-[var(--pg-surface-white)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--pg-sage)] tabular-nums">
                        Lossless · 100%
                      </span>
                    </div>
                  ) : (
                    <Material3Slider
                      id="studio-slider-export-quality"
                      label="Compression Quality"
                      value={exportQuality}
                      min={70}
                      max={100}
                      step={1}
                      defaultValue={92}
                      formatValue={(v) => `${v}%`}
                      onChange={(v) => setExportQuality(v)}
                    />
                  )}

                  {/* Include True-Black AMOLED Optimization Toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={exportIncludeAmoledOpt}
                    onClick={() => {
                      triggerHaptic(14);
                      setExportIncludeAmoledOpt((prev) => !prev);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                      exportIncludeAmoledOpt
                        ? 'border-[var(--pg-primary)]/60 bg-[var(--pg-primary)]/10'
                        : 'border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)]/55 hover:bg-[var(--pg-surface-alt)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block text-[11.5px] font-semibold text-[var(--pg-ink)]">
                        Include True-Black AMOLED Optimization
                      </span>
                      <span className="block text-[10px] text-[var(--pg-muted)]">
                        Crushes near-black shadow pixels to #000000 on final canvas export
                      </span>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-6 w-10.5 shrink-0 items-center rounded-full transition-colors duration-200 ${
                        exportIncludeAmoledOpt
                          ? 'bg-[var(--pg-primary)]'
                          : 'bg-[var(--pg-border)]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-[var(--pg-surface-white)] shadow-sm transition-transform duration-200 ${
                          exportIncludeAmoledOpt ? 'translate-x-[21px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {/* Live Output Summary Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pg-border-subtle)] pt-2.5 text-[11px] text-[var(--pg-muted)]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>
                      Look:{' '}
                      <strong className="font-semibold text-[var(--pg-ink)]">
                        {STUDIO_PRESETS.find((p) => p.id === edit.presetId)?.label || 'Custom Mix'}
                      </strong>
                    </span>
                    {liveAmoledPct !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {liveAmoledPct}% AMOLED black
                        </span>
                      </>
                    )}
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-[var(--pg-ink)] tabular-nums">
                    {exportTargetDims.width}×{exportTargetDims.height} · {estimatedExportSizeLabel}
                  </span>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* COMPLETE 4-TAB "CHOOSE WALLPAPER TO EDIT" BOTTOM SHEET */}
      <StudioWallpaperPickerSheet
        isOpen={isSwitchWallOpen}
        initialTab={pickerInitialTab}
        activePinId={currentPin?.id || null}
        discoverPins={availablePins}
        favorites={favorites}
        studioEdits={studioEdits}
        collections={collections}
        hasMoreDiscover={hasMoreDiscover}
        isLoadingMoreDiscover={isLoadingMoreDiscover}
        onLoadMoreDiscover={onLoadMoreDiscover}
        onSelectPin={(pin) => onSelectPinForStudio(pin)}
        onSelectStudioEdit={onReopenStudioEdit}
        onUploadLocalFile={handleImportLocalFileObject}
        onClose={() => setIsSwitchWallOpen(false)}
      />

      {/* 4. COMPACT DOCKED DUAL-ACTION BAR (Anchored directly above BottomNavBar) */}
      <div className="fixed inset-x-0 bottom-[calc(66px+env(safe-area-inset-bottom,0px))] z-20 border-t border-[var(--pg-border-subtle)] bg-[var(--pg-surface)]/95 backdrop-blur-xl transition-colors duration-200">
        {statusMessage && (
          <div
            role="status"
            className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--pg-sage)]/45 bg-[var(--pg-surface)]/95 px-3.5 py-1.5 text-[11px] font-semibold text-[var(--pg-ink)] shadow-pg-md backdrop-blur-md animate-fade-in"
          >
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--pg-sage)]/20 text-[var(--pg-sage)]">
              <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
            </span>
            <span className="tabular-nums">{statusMessage}</span>
          </div>
        )}

        <div className="mx-auto grid w-full max-w-[1360px] grid-cols-3 gap-2 px-3 py-2 sm:gap-2.5 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              void handleSaveToLibrary();
            }}
            disabled={!loadedImage || isSavingLibrary}
            className="inline-flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/75 px-2.5 sm:px-4 text-[11.5px] sm:text-xs font-semibold text-[var(--pg-ink)] transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-surface-alt)] active:scale-[0.97] disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            {isSavingLibrary ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : justSavedLibrary ? (
              <BookmarkCheck className="h-3.5 w-3.5 text-[var(--pg-sage)] shrink-0" aria-hidden="true" />
            ) : (
              <BookmarkPlus className="h-3.5 w-3.5 text-[var(--pg-sage)] shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {justSavedLibrary ? 'Saved' : 'Save'}
              <span className="hidden sm:inline">{justSavedLibrary ? '' : ' to Library'}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              void handleDownloadEdited();
            }}
            disabled={!currentPin || isExporting}
            className="inline-flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-2.5 sm:px-4 text-[11.5px] sm:text-xs font-semibold text-[var(--pg-ink)] transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:border-[var(--pg-primary)] active:scale-[0.97] disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5 shrink-0 text-[var(--pg-primary)]" aria-hidden="true" />
            )}
            <span className="truncate">
              {isExporting ? 'Exporting…' : 'Download'}
              <span className="hidden sm:inline">{isExporting ? '' : ' Edit'}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              void handleOpenSetWallpaper();
            }}
            disabled={!currentPin || isPreparingWallpaper}
            className="inline-flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--pg-primary)] px-3 sm:px-5 text-[11.5px] sm:text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-primary transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-primary-hover)] active:scale-[0.97] disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            {isPreparingWallpaper ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {isPreparingWallpaper ? 'Preparing…' : 'Set as Wallpaper'}
            </span>
          </button>
        </div>
      </div>

      {/* MATERIAL 3 SET AS WALLPAPER BOTTOM SHEET (Renders full-res edited Studio PNG) */}
      <SetWallpaperSheet
        isOpen={isSetWallpaperOpen}
        pin={currentPin}
        customBlob={studioWallpaperBlob}
        customBadgeLabel="Studio Edit"
        outputWidth={exportTargetDims.width}
        outputHeight={exportTargetDims.height}
        onClose={() => setIsSetWallpaperOpen(false)}
        onApplied={(target, result) => {
          const targetLabel =
            target === 'lockscreen'
              ? 'Lock Screen'
              : target === 'homescreen'
                ? 'Home Screen'
                : 'Home & Lock Screens';
          flashStatus(
            result.method === 'native-bridge'
              ? `Wallpaper applied to ${targetLabel}`
              : `Saved Studio PNG for ${targetLabel}`
          );
          if (currentPin) {
            onApplyWallpaper?.(currentPin);
          }
        }}
      />
    </section>
  );
}
