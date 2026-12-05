import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  Archive,
  BatteryFull,
  Bookmark,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Contrast,
  Download,
  ExternalLink,
  Eye,
  Flashlight,
  Globe,
  Heart,
  Home,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  MessageCircle,
  Mic,
  Minimize2,
  MonitorSmartphone,
  Music,
  Palette,
  Phone,
  Play,
  ScanSearch,
  Search,
  Settings,
  Sliders,
  Smartphone,
  Sun,
  Wifi,
  X,
} from 'lucide-react';
import {
  analyzeAmoledBlackPixels,
  getCachedAmoledAnalysis,
  OledCrushRenderResult,
  renderOledCrushedWallpaper,
} from '../services/amoledMeterService';
import { useBackHandler } from '../services/backNavigationService';
import { getTrueResolutionTier } from '../services/cacheService';
import {
  downloadDualWallpaperPair,
  downloadPreviewWallpaper,
} from '../services/downloadService';
import {
  buildHomeCompanionCssFilter,
  renderHomeCompanionPreviewUrl,
  resolveDualPairForPin,
} from '../services/dualPairService';
import { triggerHaptic } from '../services/hapticService';
import { getM3Transition, M3_DURATION, M3_EASE } from '../services/motionConfig';
import {
  decodeWallpaperImage,
  getDecodedAssetSync,
  getFastGridThumbnailUrl,
  prefetchWallpaperImage,
} from '../services/imagePrefetchService';
import {
  getOledCrushEnabledForPin,
  isDualPairFavorite,
  setOledCrushEnabledForPin,
  toggleFavoriteDualPair,
} from '../services/localPersistenceService';
import {
  bakeRemixedBlob,
  computeBakedDimensions,
  FILM_GRAIN_OVERLAY_DATA_URL,
  getAspectPresetRatio,
  QuickAspectPreset,
} from '../services/remixBakeService';
import {
  ApplyWallpaperResult,
  enterBrowserFullscreen,
  exitBrowserFullscreen,
  isBrowserFullscreenActive,
  toCorsCleanProxyUrl,
  WallpaperTarget,
} from '../services/wallpaperApplyService';
import { AmoledAnalysisResult, PinItem } from '../types/pin';
import { SetWallpaperSheet } from './SetWallpaperSheet';
import { OversizedClock } from './OversizedClock';

export type FullscreenOverlayMode = 'clean' | 'lockscreen' | 'homescreen';

type DownloadStatus = 'idle' | 'downloading' | 'completed';
type DualWallRole = 'lock' | 'home';
type HomeIconStyle = 'themed' | 'color';

interface PreviewToast {
  id: number;
  message: string;
  variant: 'success' | 'fallback' | 'error';
}

interface FullscreenWallpaperPreviewProps {
  isOpen: boolean;
  pin: PinItem | null;
  prevPin?: PinItem | null;
  nextPin?: PinItem | null;
  pinIndex?: number;
  totalPins?: number;
  isFavorite?: boolean;
  initialOverlayMode?: FullscreenOverlayMode;
  initialDimPercent?: number;
  enableBackHandler?: boolean;
  useSharedMorph?: boolean;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onToggleFavorite?: (pin: PinItem) => void;
  onOpenStudio?: (pin: PinItem) => void;
  onApplyWallpaper?: (pin: PinItem, target: WallpaperTarget, result: ApplyWallpaperResult) => void;
}

function hasVisiblePinCardInViewport(pinId: string): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  const escapedId =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(pinId) : pinId;
  const el = document.querySelector(`[data-pin-card-id="${escapedId}"]`);
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 24 &&
    rect.top < window.innerHeight - 24
  );
}

function hasSharedMorphSourceInDom(pinId: string): boolean {
  if (typeof document === 'undefined') return false;
  const escapedId =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(pinId) : pinId;
  return Boolean(
    document.querySelector(
      `[data-pin-card-id="${escapedId}"], [data-studio-peel-id="${escapedId}"]`
    )
  );
}

function formatClockParts(date: Date) {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const timeText = `${String(displayHour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const dateText = date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const compactDateText = date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return { timeText, dateText, compactDateText };
}

export function formatAspectRatioLabel(width: number, height: number): string {
  if (!width || !height) return '9:16';
  const ratio = width / height;
  const known: Array<{ label: string; value: number }> = [
    { label: '9:21', value: 9 / 21 },
    { label: '9:20', value: 9 / 20 },
    { label: '9:19.5', value: 9 / 19.5 },
    { label: '9:18', value: 9 / 18 },
    { label: '9:16', value: 9 / 16 },
    { label: '2:3', value: 2 / 3 },
    { label: '3:4', value: 3 / 4 },
    { label: '4:5', value: 4 / 5 },
    { label: '1:1', value: 1 },
    { label: '4:3', value: 4 / 3 },
    { label: '3:2', value: 3 / 2 },
    { label: '16:10', value: 16 / 10 },
    { label: '16:9', value: 16 / 9 },
    { label: '21:9', value: 21 / 9 },
  ];
  for (const k of known) {
    if (Math.abs(ratio - k.value) / k.value < 0.04) {
      return k.label;
    }
  }
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const w = Math.round(width);
  const h = Math.round(height);
  const d = gcd(w, h) || 1;
  const rw = Math.round(w / d);
  const rh = Math.round(h / d);
  if (rw <= 24 && rh <= 24) return `${rw}:${rh}`;
  return ratio < 1 ? `9:${(9 / ratio).toFixed(1)}` : `${(ratio * 9).toFixed(1)}:9`;
}

function isLandscapeViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth > window.innerHeight * 1.05;
}

function buildGlassAmbientBackdrop(dominantColor?: string): string {
  const base = dominantColor && /^#[0-9a-f]{6}$/i.test(dominantColor) ? dominantColor : '#262B28';
  return `radial-gradient(ellipse 72% 62% at 50% 42%, ${base}42 0%, rgba(10,11,14,0.94) 64%, rgba(4,4,6,0.98) 100%)`;
}

interface HomeMaterialYouPalette {
  widgetBg: string;
  widgetBorder: string;
  widgetAccent: string;
  widgetPillBg: string;
  themedIconBg: string;
  themedIconBorder: string;
  themedIconFg: string;
  searchBg: string;
  searchBorder: string;
  searchAccent: string;
}

function deriveHomeMaterialYouPalette(rawHex?: string): HomeMaterialYouPalette {
  let r = 122;
  let g = 162;
  let b = 228;
  const cleaned = (rawHex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(cleaned)) {
    r = parseInt(cleaned.slice(0, 2), 16);
    g = parseInt(cleaned.slice(2, 4), 16);
    b = parseInt(cleaned.slice(4, 6), 16);
  } else if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    r = parseInt(cleaned[0] + cleaned[0], 16);
    g = parseInt(cleaned[1] + cleaned[1], 16);
    b = parseInt(cleaned[2] + cleaned[2], 16);
  }

  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 216;
  let s = 0;
  if (d > 0.001) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
        break;
      case gn:
        h = ((bn - rn) / d + 2) * 60;
        break;
      default:
        h = ((rn - gn) / d + 4) * 60;
        break;
    }
  }

  // If wallpaper is near-pure black/grey, gently default to a cool serene Pixel slate-blue tint
  const isNeutral = s < 0.09 || l < 0.05;
  const hue = Math.round(isNeutral ? 215 : h);
  const sat = isNeutral ? 36 : Math.round(Math.max(32, Math.min(72, s * 100)));

  return {
    widgetBg: `hsla(${hue}, ${Math.round(sat * 0.65)}%, 16%, 0.44)`,
    widgetBorder: `hsla(${hue}, ${Math.min(82, sat + 16)}%, 84%, 0.24)`,
    widgetAccent: `hsl(${hue}, ${Math.min(86, sat + 18)}%, 84%)`,
    widgetPillBg: `hsla(${hue}, ${Math.round(sat * 0.7)}%, 78%, 0.16)`,
    themedIconBg: `hsla(${hue}, ${Math.round(sat * 0.58)}%, 20%, 0.84)`,
    themedIconBorder: `hsla(${hue}, ${Math.min(84, sat + 14)}%, 86%, 0.26)`,
    themedIconFg: `hsl(${hue}, ${Math.min(88, sat + 22)}%, 86%)`,
    searchBg: `hsla(${hue}, ${Math.round(sat * 0.52)}%, 14%, 0.48)`,
    searchBorder: `hsla(${hue}, ${Math.min(80, sat + 12)}%, 86%, 0.22)`,
    searchAccent: `hsl(${hue}, ${Math.min(86, sat + 18)}%, 82%)`,
  };
}

type HomeAppId =
  | 'camera'
  | 'photos'
  | 'maps'
  | 'play'
  | 'youtube'
  | 'music'
  | 'chrome'
  | 'settings'
  | 'phone'
  | 'messages'
  | 'browser';

const HOME_GRID_APPS: Array<{ id: HomeAppId; label: string }> = [
  { id: 'camera', label: 'Camera' },
  { id: 'photos', label: 'Photos' },
  { id: 'maps', label: 'Maps' },
  { id: 'play', label: 'Play Store' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'music', label: 'Music' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'settings', label: 'Settings' },
];

const HOME_DOCK_APPS: Array<{ id: HomeAppId; label: string }> = [
  { id: 'phone', label: 'Phone' },
  { id: 'messages', label: 'Messages' },
  { id: 'browser', label: 'Browser' },
  { id: 'camera', label: 'Camera' },
];

function HomeAppIconTile({
  appId,
  iconStyle,
  palette,
  compact = false,
}: {
  appId: HomeAppId;
  iconStyle: HomeIconStyle;
  palette: HomeMaterialYouPalette;
  compact?: boolean;
}) {
  const sizeClass = compact
    ? 'h-[50px] w-[50px] sm:h-[54px] sm:w-[54px] rounded-[17px]'
    : 'h-[56px] w-[56px] sm:h-[60px] sm:w-[60px] rounded-[19px]';

  if (iconStyle === 'themed') {
    const iconClass = compact ? 'h-[22px] w-[22px]' : 'h-[25px] w-[25px]';
    return (
      <span
        style={{
          backgroundColor: palette.themedIconBg,
          borderColor: palette.themedIconBorder,
          color: palette.themedIconFg,
        }}
        className={`relative flex ${sizeClass} items-center justify-center border backdrop-blur-xl shadow-[0_8px_20px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.22)]`}
      >
        {appId === 'camera' && <Camera className={`${iconClass} stroke-[1.9]`} />}
        {appId === 'photos' && (
          <svg viewBox="0 0 24 24" className={iconClass} fill="currentColor" aria-hidden="true">
            <path d="M12 2a4.5 4.5 0 0 1 4.5 4.5V11H12V2Z" opacity="0.95" />
            <path d="M22 12a4.5 4.5 0 0 1-4.5 4.5H13V12h9Z" opacity="0.82" />
            <path d="M12 22a4.5 4.5 0 0 1-4.5-4.5V13H12v9Z" opacity="0.9" />
            <path d="M2 12a4.5 4.5 0 0 1 4.5-4.5H11V12H2Z" opacity="0.72" />
          </svg>
        )}
        {appId === 'maps' && <MapPin className={`${iconClass} stroke-[1.9]`} />}
        {appId === 'play' && <Play className={`${iconClass} translate-x-[1px] fill-current`} />}
        {appId === 'youtube' && (
          <span className="flex h-6 w-8 items-center justify-center rounded-[7px] border-[1.8px] border-current">
            <Play className="h-3 w-3 translate-x-[0.5px] fill-current" />
          </span>
        )}
        {appId === 'music' && <Music className={`${iconClass} stroke-[1.9]`} />}
        {(appId === 'chrome' || appId === 'browser') && (
          <Globe className={`${iconClass} stroke-[1.85]`} />
        )}
        {appId === 'settings' && <Settings className={`${iconClass} stroke-[1.85]`} />}
        {appId === 'phone' && <Phone className={`${iconClass} stroke-[1.9]`} />}
        {appId === 'messages' && <MessageCircle className={`${iconClass} stroke-[1.9]`} />}
      </span>
    );
  }

  // Full Color modern Android / Pixel icons
  const baseShadow =
    'shadow-[0_8px_18px_rgba(0,0,0,0.36),inset_0_1px_0_rgba(255,255,255,0.34)] border border-white/15';

  switch (appId) {
    case 'camera':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-gradient-to-b from-[#3A4048] to-[#1C1F24] text-white`}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#20262E] to-[#0D1014] ring-[2.5px] ring-zinc-300/80 shadow-inner">
            <span className="h-3.5 w-3.5 rounded-full bg-gradient-to-tr from-sky-500/80 via-indigo-400/70 to-cyan-200/90" />
          </span>
          <span className="absolute top-2 right-2.5 h-1.5 w-1.5 rounded-full bg-amber-300" />
        </span>
      );
    case 'photos':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-white`}
        >
          <svg viewBox="0 0 24 24" className="h-8 w-8" aria-hidden="true">
            <path d="M12 2.5A4.75 4.75 0 0 1 16.75 7.25V12H12V2.5Z" fill="#EA4335" />
            <path d="M21.5 12A4.75 4.75 0 0 1 16.75 16.75H12V12h9.5Z" fill="#4285F4" />
            <path d="M12 21.5A4.75 4.75 0 0 1 7.25 16.75V12H12v9.5Z" fill="#34A853" />
            <path d="M2.5 12A4.75 4.75 0 0 1 7.25 7.25H12V12H2.5Z" fill="#FBBC05" />
          </svg>
        </span>
      );
    case 'maps':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center overflow-hidden bg-[#F8FAFC]`}
        >
          <span className="absolute inset-0 bg-[linear-gradient(135deg,#34A853_0%,#34A853_35%,#FBBC05_35%,#FBBC05_52%,#E2E8F0_52%)] opacity-30" />
          <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-b from-[#EA4335] via-[#FBBC05] to-[#34A853] p-[3px] shadow-sm">
            <span className="flex h-full w-full items-center justify-center rounded-full bg-white">
              <MapPin className="h-4.5 w-4.5 fill-[#4285F4] text-[#4285F4]" />
            </span>
          </span>
        </span>
      );
    case 'play':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-white`}
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7 translate-x-[1px]" aria-hidden="true">
            <path d="M4.5 3.6 14.3 12 4.5 20.4A1.4 1.4 0 0 1 4 19.3V4.7c0-.45.18-.85.5-1.1Z" fill="#4285F4" />
            <path d="m14.3 12 3.4-2.9-11.2-6.1c-.7-.38-1.45-.18-2 .6L14.3 12Z" fill="#34A853" />
            <path d="M14.3 12 4.5 20.4c.55.78 1.3.98 2 .6l11.2-6.1-3.4-2.9Z" fill="#EA4335" />
            <path d="m17.7 9.1 2.7 1.5c.9.5.9 2.3 0 2.8l-2.7 1.5L14.3 12l3.4-2.9Z" fill="#FBBC05" />
          </svg>
        </span>
      );
    case 'youtube':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-white`}
        >
          <span className="flex h-7 w-10 items-center justify-center rounded-[8px] bg-[#FF0000] shadow-sm">
            <Play className="h-3.5 w-3.5 translate-x-[1px] fill-white text-white" />
          </span>
        </span>
      );
    case 'music':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-gradient-to-br from-[#FF3B5C] via-[#F43F5E] to-[#D9164B] text-white`}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white/85">
            <Music className="h-4.5 w-4.5 stroke-[2.2]" />
          </span>
        </span>
      );
    case 'chrome':
    case 'browser':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-white`}
        >
          <svg viewBox="0 0 24 24" className="h-8.5 w-8.5" aria-hidden="true">
            <path d="M12 2a10 10 0 0 1 8.66 5H12a5 5 0 0 0-4.33 2.5L4.84 4.6A9.96 9.96 0 0 1 12 2Z" fill="#EA4335" />
            <path d="M20.66 7A10 10 0 0 1 12 22l3.6-6.24A5 5 0 0 0 17 12c0-.95-.27-1.84-.74-2.6L20.66 7Z" fill="#FBBC05" />
            <path d="M12 22A10 10 0 0 1 4.84 4.6L8.4 10.76A5 5 0 0 0 12 17c.54 0 1.06-.09 1.54-.25L12 22Z" fill="#34A853" />
            <circle cx="12" cy="12" r="4.1" fill="#FFFFFF" />
            <circle cx="12" cy="12" r="3.2" fill="#4285F4" />
          </svg>
        </span>
      );
    case 'settings':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-gradient-to-br from-[#64748B] to-[#334155] text-white`}
        >
          <Settings className="h-7 w-7 stroke-[1.9]" />
        </span>
      );
    case 'phone':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-gradient-to-br from-[#34D399] to-[#059669] text-white`}
        >
          <Phone className="h-6 w-6 fill-white/95 stroke-[1.6]" />
        </span>
      );
    case 'messages':
      return (
        <span
          className={`relative flex ${sizeClass} ${baseShadow} items-center justify-center bg-gradient-to-br from-[#38BDF8] to-[#2563EB] text-white`}
        >
          <MessageCircle className="h-6 w-6 fill-white/95 stroke-[1.6]" />
        </span>
      );
  }
}

export function FullscreenWallpaperPreview({
  isOpen,
  pin,
  prevPin = null,
  nextPin = null,
  pinIndex = 0,
  totalPins = 1,
  isFavorite = false,
  initialOverlayMode = 'lockscreen',
  initialDimPercent = 0,
  enableBackHandler = true,
  useSharedMorph = true,
  onClose,
  onPrev,
  onNext,
  onToggleFavorite,
  onOpenStudio,
  onApplyWallpaper,
}: FullscreenWallpaperPreviewProps) {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageCanvasRef = useRef<HTMLDivElement | null>(null);
  const downloadResetTimerRef = useRef<number | null>(null);
  const pairDownloadResetTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const heartBurstTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const wheelSwipeCooldownRef = useRef<number>(0);
  const slideDirectionRef = useRef<-1 | 0 | 1>(0);
  const swipeStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    axis: 'none' | 'x' | 'y';
  } | null>(null);

  const activeDualPair = useMemo(() => resolveDualPairForPin(pin), [pin]);

  const initialDecoded = getDecodedAssetSync(pin);
  const [decodedHiResUrl, setDecodedHiResUrl] = useState<string | null>(
    () => initialDecoded?.url || null
  );
  const [hiResVisible, setHiResVisible] = useState<boolean>(() => Boolean(initialDecoded));
  const [naturalDims, setNaturalDims] = useState<{ width: number; height: number } | null>(() =>
    initialDecoded ? { width: initialDecoded.width, height: initialDecoded.height } : null
  );
  const [overlayMode, setOverlayMode] = useState<FullscreenOverlayMode>(initialOverlayMode);
  const [homeIconStyle, setHomeIconStyle] = useState<HomeIconStyle>('themed');
  const [dualWallRole, setDualWallRole] = useState<DualWallRole>('lock');
  const [isPairFavorited, setIsPairFavorited] = useState<boolean>(() =>
    isDualPairFavorite(resolveDualPairForPin(pin)?.pairId)
  );
  const homeMaterialPalette = useMemo(
    () => deriveHomeMaterialYouPalette(pin?.dominantColor),
    [pin?.dominantColor]
  );
  const [oledCrushEnabled, setOledCrushEnabled] = useState<boolean>(() =>
    getOledCrushEnabledForPin(pin?.id)
  );
  const [isCrushingOled, setIsCrushingOled] = useState<boolean>(false);
  const [crushedLockAsset, setCrushedLockAsset] = useState<OledCrushRenderResult | null>(null);
  const [crushedHomeDataUrl, setCrushedHomeDataUrl] = useState<string | null>(null);
  const [baseAmoledMetrics, setBaseAmoledMetrics] = useState<AmoledAnalysisResult | null>(() =>
    getCachedAmoledAnalysis(pin?.fallbackUrl || pin?.imageUrl)
  );
  const [homeAmoledMetrics, setHomeAmoledMetrics] = useState<AmoledAnalysisResult | null>(null);
  const [showHud, setShowHud] = useState<boolean>(true);
  const [isSetWallpaperOpen, setIsSetWallpaperOpen] = useState<boolean>(false);
  const [dimPercent, setDimPercent] = useState<number>(initialDimPercent);
  const [vignettePercent, setVignettePercent] = useState<number>(0);
  const [blurPx, setBlurPx] = useState<number>(0);
  const [grainPercent, setGrainPercent] = useState<number>(0);
  const [aspectPreset, setAspectPreset] = useState<QuickAspectPreset>('original');
  const [showDimSlider, setShowDimSlider] = useState<boolean>(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState<boolean>(false);
  const [heartBurst, setHeartBurst] = useState<{
    id: number;
    liked: boolean;
    x: number;
    y: number;
  } | null>(null);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [fillLandscape, setFillLandscape] = useState<boolean>(false);
  const [isLandscape, setIsLandscape] = useState<boolean>(isLandscapeViewport);
  const [downloadState, setDownloadState] = useState<DownloadStatus>('idle');
  const [pairDownloadState, setPairDownloadState] = useState<DownloadStatus>('idle');
  const [previewToast, setPreviewToast] = useState<PreviewToast | null>(null);
  const [swipeUpStudioReady, setSwipeUpStudioReady] = useState<boolean>(false);
  const [now, setNow] = useState<Date>(() => new Date());

  useBackHandler(enableBackHandler && isOpen, onClose);

  // Smooth swipe-down-to-dismiss, swipe-up-to-Studio & horizontal swipe-to-navigate feedback
  const rawStageY = useMotionValue<number>(0);
  const rawStageX = useMotionValue<number>(0);
  const smoothStageY = useSpring(rawStageY, { stiffness: 360, damping: 32, mass: 0.45 });
  const smoothStageX = useSpring(rawStageX, { stiffness: 380, damping: 34, mass: 0.45 });
  const stageDragScale = useTransform(smoothStageY, [-140, 0, 260], [0.95, 1, 0.88]);

  const isVideo = Boolean(pin && (pin.mediaType === 'video' || pin.videoUrl));

  useEffect(() => {
    const onResize = () => setIsLandscape(isLandscapeViewport());
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const showPreviewToast = useCallback(
    (message: string, variant: PreviewToast['variant'] = 'success') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setPreviewToast({ id: Date.now(), message, variant });
      toastTimerRef.current = window.setTimeout(() => {
        setPreviewToast(null);
        toastTimerRef.current = null;
      }, 3200);
    },
    []
  );

  // Reset per-wallpaper states & restore persisted OLED crush + favorite dual-pair flags
  useEffect(() => {
    setIsSetWallpaperOpen(false);
    setDownloadState('idle');
    setPairDownloadState('idle');
    setDualWallRole('lock');
    setBlurPx(0);
    setVignettePercent(0);
    setGrainPercent(0);
    setAspectPreset('original');
    setCrushedLockAsset(null);
    setCrushedHomeDataUrl(null);
    setHomeAmoledMetrics(null);
    setOledCrushEnabled(getOledCrushEnabledForPin(pin?.id));
    setIsPairFavorited(isDualPairFavorite(resolveDualPairForPin(pin)?.pairId));
    setBaseAmoledMetrics(getCachedAmoledAnalysis(pin?.fallbackUrl || pin?.imageUrl));

    if (downloadResetTimerRef.current) {
      window.clearTimeout(downloadResetTimerRef.current);
      downloadResetTimerRef.current = null;
    }
    if (pairDownloadResetTimerRef.current) {
      window.clearTimeout(pairDownloadResetTimerRef.current);
      pairDownloadResetTimerRef.current = null;
    }
  }, [pin?.id, isOpen]);

  useEffect(() => {
    return () => {
      if (downloadResetTimerRef.current) window.clearTimeout(downloadResetTimerRef.current);
      if (pairDownloadResetTimerRef.current) window.clearTimeout(pairDownloadResetTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (heartBurstTimerRef.current) window.clearTimeout(heartBurstTimerRef.current);
    };
  }, []);

  // Fast, CORS-safe AMOLED pure-black pixel analysis (64x114 offscreen canvas)
  useEffect(() => {
    if (!isOpen || !pin || isVideo) return;
    let cancelled = false;

    const cached = getCachedAmoledAnalysis(pin.fallbackUrl || pin.imageUrl);
    if (cached) {
      setBaseAmoledMetrics(cached);
    } else {
      void analyzeAmoledBlackPixels(pin.fallbackUrl || pin.imageUrl, pin.imageUrl, {
        priority: 'high',
      }).then((res) => {
        if (!cancelled && res) {
          setBaseAmoledMetrics(res);
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, pin?.id, pin?.imageUrl, pin?.fallbackUrl, isVideo]);

  // 1-Tap OLED Crush canvas synthesis (Lock Wall or Home Wall)
  useEffect(() => {
    if (!isOpen || !pin || isVideo || !oledCrushEnabled) {
      setIsCrushingOled(false);
      return;
    }
    let cancelled = false;
    setIsCrushingOled(true);

    const runCrush = async () => {
      if (dualWallRole === 'home' && activeDualPair) {
        const homeDataUrl = await renderHomeCompanionPreviewUrl(pin, activeDualPair, {
          oledCrush: true,
        });
        if (cancelled) return;
        setCrushedHomeDataUrl(homeDataUrl);
        if (homeDataUrl) {
          const metrics = await analyzeAmoledBlackPixels(homeDataUrl, undefined, {
            priority: 'high',
          });
          if (!cancelled && metrics) {
            setHomeAmoledMetrics(metrics);
          }
        }
        setIsCrushingOled(false);
      } else {
        const result = await renderOledCrushedWallpaper(
          decodedHiResUrl || pin.imageUrl || pin.fallbackUrl,
          pin.fallbackUrl || pin.imageUrl,
          { maxEdge: 1440, strength: 1 }
        );
        if (cancelled) return;
        if (result) {
          setCrushedLockAsset(result);
        }
        setIsCrushingOled(false);
      }
    };

    void runCrush();
    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    pin,
    isVideo,
    oledCrushEnabled,
    dualWallRole,
    activeDualPair,
    decodedHiResUrl,
  ]);

  // Measure uncrushed Home Wall AMOLED % when viewing a Dual Pair's Home Wall
  useEffect(() => {
    if (!isOpen || !pin || isVideo || !activeDualPair || dualWallRole !== 'home' || oledCrushEnabled) {
      return;
    }
    let cancelled = false;
    void renderHomeCompanionPreviewUrl(pin, activeDualPair, { oledCrush: false }).then(
      async (url) => {
        if (cancelled || !url) return;
        const metrics = await analyzeAmoledBlackPixels(url, undefined, { priority: 'high' });
        if (!cancelled && metrics) {
          setHomeAmoledMetrics(metrics);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [isOpen, pin, isVideo, activeDualPair, dualWallRole, oledCrushEnabled]);

  // Progressive full-resolution background load & decode (`new Image()` + `img.decode()`),
  // keeping the already-cached grid thumbnail visible immediately on frame 1.
  useEffect(() => {
    if (!isOpen || !pin || isVideo) return;

    const syncHit = getDecodedAssetSync(pin);
    if (syncHit) {
      setDecodedHiResUrl(syncHit.url);
      setNaturalDims({ width: syncHit.width, height: syncHit.height });
      setHiResVisible(true);
      return;
    }

    setDecodedHiResUrl(null);
    setHiResVisible(false);
    setNaturalDims(null);

    const controller = new AbortController();
    let rafId = 0;

    void decodeWallpaperImage(pin, controller.signal).then((asset) => {
      if (controller.signal.aborted || !asset) return;
      setDecodedHiResUrl(asset.url);
      setNaturalDims({ width: asset.width, height: asset.height });
      // Trigger smooth 150ms opacity crossfade on next paint frame once mounted
      rafId = window.requestAnimationFrame(() => {
        if (!controller.signal.aborted) {
          setHiResVisible(true);
        }
      });
    });

    return () => {
      controller.abort();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isOpen, pin?.id, pin?.imageUrl, isVideo]);

  // Background prefetch adjacent wallpapers so horizontal swipes render instantly
  useEffect(() => {
    if (!isOpen) return;
    if (nextPin) prefetchWallpaperImage(nextPin);
    if (prevPin) prefetchWallpaperImage(prevPin);
  }, [isOpen, prevPin, nextPin]);

  useEffect(() => {
    if (isOpen) {
      slideDirectionRef.current = 0;
      setOverlayMode(initialOverlayMode);
      setDimPercent(initialDimPercent);
      setShowHud(true);
      setShowDimSlider(false);
      setShowDownloadMenu(false);
    } else if (isBrowserFullscreenActive()) {
      void exitBrowserFullscreen();
    }
  }, [isOpen, initialOverlayMode, initialDimPercent]);

  useEffect(() => {
    if (!isOpen) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onFsChange = () => setIsNativeFullscreen(isBrowserFullscreenActive());
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && onPrev && totalPins > 1) {
        e.preventDefault();
        e.stopPropagation();
        slideDirectionRef.current = -1;
        onPrev();
      } else if (e.key === 'ArrowRight' && onNext && totalPins > 1) {
        e.preventDefault();
        e.stopPropagation();
        slideDirectionRef.current = 1;
        onNext();
      } else if (e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        setShowHud((v) => !v);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, onClose, onPrev, onNext, totalPins]);

  const handleToggleTrueFullscreen = useCallback(async () => {
    if (isBrowserFullscreenActive()) {
      await exitBrowserFullscreen();
      setIsNativeFullscreen(false);
    } else {
      const ok = await enterBrowserFullscreen(containerRef.current);
      setIsNativeFullscreen(ok);
    }
  }, []);

  const navigateAdjacent = useCallback(
    (direction: -1 | 1) => {
      if (totalPins <= 1) return;
      slideDirectionRef.current = direction;
      if (direction > 0) onNext?.();
      else onPrev?.();
    },
    [onNext, onPrev, totalPins]
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (totalPins <= 1) return;
      if ((e.target as HTMLElement).closest('button, input, [data-hud-control="true"]')) return;
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX < 36 || absX < absY * 1.35) return;
      const nowMs = Date.now();
      if (nowMs - wheelSwipeCooldownRef.current < 420) return;
      wheelSwipeCooldownRef.current = nowMs;
      navigateAdjacent(e.deltaX > 0 ? 1 : -1);
    },
    [totalPins, navigateAdjacent]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, [data-hud-control="true"]')) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now(), axis: 'none' };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (start.axis === 'none') {
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        start.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
    }

    if (start.axis === 'y' && dy > 0) {
      rawStageY.set(Math.min(220, dy * 0.72));
      if (swipeUpStudioReady) setSwipeUpStudioReady(false);
    } else if (start.axis === 'y' && dy < 0 && onOpenStudio) {
      rawStageY.set(Math.max(-135, dy * 0.56));
      setSwipeUpStudioReady(dy < -68);
    } else if (start.axis === 'x' && totalPins > 1) {
      rawStageX.set(Math.max(-110, Math.min(110, dx * 0.42)));
      if (swipeUpStudioReady) setSwipeUpStudioReady(false);
    }
  };

  const resetStageGestures = () => {
    swipeStartRef.current = null;
    rawStageY.set(0);
    rawStageX.set(0);
    setSwipeUpStudioReady(false);
  };

  const triggerHeartBurst = useCallback((liked: boolean, x: number, y: number) => {
    if (heartBurstTimerRef.current) {
      window.clearTimeout(heartBurstTimerRef.current);
    }
    setHeartBurst({ id: Date.now(), liked, x, y });
    heartBurstTimerRef.current = window.setTimeout(() => {
      setHeartBurst(null);
      heartBurstTimerRef.current = null;
    }, prefersReducedMotion ? 320 : 480);
  }, [prefersReducedMotion]);

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current) {
      resetStageGestures();
      return;
    }
    const start = swipeStartRef.current;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const elapsed = Date.now() - start.time;
    resetStageGestures();

    // Swipe down to dismiss preview
    if (dy > 85 && dy > Math.abs(dx) * 1.25 && elapsed < 1200) {
      triggerHaptic(10);
      onClose();
      return;
    }

    // Swipe up to open directly in Wallpaper Studio
    if (dy < -75 && Math.abs(dy) > Math.abs(dx) * 1.2 && elapsed < 1200 && pin && onOpenStudio) {
      triggerHaptic(10);
      onOpenStudio(pin);
      return;
    }

    // Horizontal swipe left/right to navigate next/prev wallpaper
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.15 && elapsed < 1200 && totalPins > 1) {
      triggerHaptic(10);
      navigateAdjacent(dx < 0 ? 1 : -1);
      return;
    }

    // Double-tap toggles favorite with brief heart burst; single tap toggles HUD
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && elapsed < 380) {
      const nowMs = Date.now();
      const prevTap = lastTapRef.current;
      const isDoubleTap =
        Boolean(prevTap) &&
        nowMs - (prevTap?.time || 0) < 280 &&
        Math.hypot(e.clientX - (prevTap?.x || 0), e.clientY - (prevTap?.y || 0)) < 36;

      if (isDoubleTap && pin && onToggleFavorite) {
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        const willBeLiked = !isFavorite;
        triggerHaptic(10);
        onToggleFavorite(pin);
        triggerHeartBurst(willBeLiked, e.clientX, e.clientY);
        showPreviewToast(willBeLiked ? 'Added to Favorites' : 'Removed from Favorites', 'success');
        return;
      }

      lastTapRef.current = { time: nowMs, x: e.clientX, y: e.clientY };
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }
      singleTapTimerRef.current = window.setTimeout(() => {
        setShowHud((prev) => !prev);
        setShowDimSlider(false);
        setShowDownloadMenu(false);
        singleTapTimerRef.current = null;
      }, onToggleFavorite ? 230 : 0);
    }
  };

  const { timeText, dateText, compactDateText } = useMemo(() => formatClockParts(now), [now]);
  const usePhoneFitFrame = isLandscape && !fillLandscape;
  const cachedThumbUrl = getFastGridThumbnailUrl(pin);
  const rawDisplayWidth = naturalDims?.width || pin?.width || 1080;
  const rawDisplayHeight = naturalDims?.height || pin?.height || 1920;
  const bakedDisplayDims = useMemo(
    () => computeBakedDimensions(rawDisplayWidth, rawDisplayHeight, aspectPreset),
    [rawDisplayWidth, rawDisplayHeight, aspectPreset]
  );
  const displayWidth = bakedDisplayDims.width;
  const displayHeight = bakedDisplayDims.height;
  const resTier = getTrueResolutionTier(displayWidth, displayHeight);
  const aspectRatioLabel = useMemo(
    () => (aspectPreset !== 'original' ? aspectPreset : formatAspectRatioLabel(displayWidth, displayHeight)),
    [aspectPreset, displayWidth, displayHeight]
  );
  const hasQuickRemixActive =
    blurPx > 0 ||
    dimPercent > 0 ||
    vignettePercent > 0 ||
    grainPercent > 0 ||
    aspectPreset !== 'original';

  const activeAmoledMetrics = useMemo(() => {
    if (dualWallRole === 'home' && homeAmoledMetrics) {
      return homeAmoledMetrics;
    }
    if (oledCrushEnabled && crushedLockAsset?.analysis) {
      return crushedLockAsset.analysis;
    }
    return baseAmoledMetrics;
  }, [dualWallRole, homeAmoledMetrics, oledCrushEnabled, crushedLockAsset, baseAmoledMetrics]);

  const handleToggleOledCrush = useCallback(() => {
    if (!pin || isVideo) return;
    const next = !oledCrushEnabled;
    setOledCrushEnabled(next);
    setOledCrushEnabledForPin(pin.id, next);
    showPreviewToast(
      next
        ? '1-Tap OLED Crush enabled — deepening blacks to #000000'
        : 'OLED Crush disabled — showing original tones',
      'success'
    );
  }, [pin, isVideo, oledCrushEnabled, showPreviewToast]);

  const handleToggleFavoritePair = useCallback(() => {
    if (!pin || !activeDualPair) return;
    const { saved } = toggleFavoriteDualPair(pin, activeDualPair);
    setIsPairFavorited(saved);
    showPreviewToast(
      saved
        ? `Saved dual pair "${activeDualPair.pairName}"`
        : `Removed "${activeDualPair.pairName}" from saved pairs`,
      'success'
    );
  }, [pin, activeDualPair, showPreviewToast]);

  const handleDirectDownload = useCallback(async () => {
    if (!pin || downloadState === 'downloading') return;
    setDownloadState('downloading');
    if (downloadResetTimerRef.current) {
      window.clearTimeout(downloadResetTimerRef.current);
      downloadResetTimerRef.current = null;
    }

    try {
      const result = await downloadPreviewWallpaper(pin, {
        width: rawDisplayWidth,
        height: rawDisplayHeight,
        dimPercent,
        vignettePercent,
        blurPx,
        grainPercent,
        aspectPreset,
        oledCrush: oledCrushEnabled,
        dualWallRole,
        dualPair: activeDualPair,
      });

      setDownloadState('completed');
      if (result.status === 'downloaded') {
        showPreviewToast(`Saved ${result.filename}`, 'success');
      } else {
        showPreviewToast(
          'Host restricted direct download — opened full-res image in a new tab.',
          'fallback'
        );
      }

      downloadResetTimerRef.current = window.setTimeout(() => {
        setDownloadState('idle');
        downloadResetTimerRef.current = null;
      }, 2400);
    } catch {
      setDownloadState('idle');
      showPreviewToast('Could not download this wallpaper right now.', 'error');
    }
  }, [
    pin,
    downloadState,
    rawDisplayWidth,
    rawDisplayHeight,
    dimPercent,
    vignettePercent,
    blurPx,
    grainPercent,
    aspectPreset,
    oledCrushEnabled,
    dualWallRole,
    activeDualPair,
    showPreviewToast,
  ]);

  const handleDownloadDualPairBundle = useCallback(async () => {
    if (!pin || !activeDualPair || pairDownloadState === 'downloading') return;
    setPairDownloadState('downloading');
    if (pairDownloadResetTimerRef.current) {
      window.clearTimeout(pairDownloadResetTimerRef.current);
      pairDownloadResetTimerRef.current = null;
    }

    try {
      const result = await downloadDualWallpaperPair(pin, activeDualPair, {
        width: rawDisplayWidth,
        height: rawDisplayHeight,
        dimPercent,
        vignettePercent,
        blurPx,
        grainPercent,
        aspectPreset,
        oledCrush: oledCrushEnabled,
      });

      setPairDownloadState('completed');
      if (result.status === 'zip') {
        showPreviewToast(`Saved Dual Pair ZIP (${result.filesCount} wallpapers)`, 'success');
      } else if (result.status === 'separate') {
        showPreviewToast('Saved Lock & Home wallpapers as separate files', 'success');
      } else {
        showPreviewToast(
          'Host restricted direct bundle — opened full-res wallpaper in a new tab.',
          'fallback'
        );
      }

      pairDownloadResetTimerRef.current = window.setTimeout(() => {
        setPairDownloadState('idle');
        pairDownloadResetTimerRef.current = null;
      }, 2400);
    } catch {
      setPairDownloadState('idle');
      showPreviewToast('Could not bundle dual wallpaper pair right now.', 'error');
    }
  }, [
    pin,
    activeDualPair,
    pairDownloadState,
    rawDisplayWidth,
    rawDisplayHeight,
    dimPercent,
    vignettePercent,
    blurPx,
    grainPercent,
    aspectPreset,
    oledCrushEnabled,
    showPreviewToast,
  ]);

  const handleRenderActivePreviewBlob = useCallback(async (): Promise<Blob | null> => {
    if (!pin || isVideo) return null;
    const viewingHome = Boolean(activeDualPair && dualWallRole === 'home');
    const needsCustomBake = hasQuickRemixActive || oledCrushEnabled || viewingHome;
    if (!needsCustomBake) return null;

    const rawUrl =
      viewingHome && activeDualPair
        ? activeDualPair.homeWallpaper.imageUrl || activeDualPair.homeWallpaper.fallbackUrl || pin.imageUrl
        : pin.imageUrl || pin.fallbackUrl;
    const candidates = [
      toCorsCleanProxyUrl(rawUrl),
      rawUrl,
      pin.fallbackUrl && pin.fallbackUrl !== rawUrl ? toCorsCleanProxyUrl(pin.fallbackUrl) : '',
    ].filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx);

    let sourceBlob: Blob | null = null;
    for (const candidate of candidates) {
      try {
        const res = await fetch(candidate, { credentials: 'same-origin' });
        if (!res.ok) continue;
        const b = await res.blob();
        if (b && b.size > 0) {
          sourceBlob = b;
          break;
        }
      } catch {
        // try next URL
      }
    }
    if (!sourceBlob) return null;

    const baked = await bakeRemixedBlob(sourceBlob, {
      blurPx,
      dimPercent,
      vignettePercent,
      grainPercent,
      aspectPreset,
      oledCrush: oledCrushEnabled,
    });
    return baked.blob;
  }, [
    pin,
    isVideo,
    activeDualPair,
    dualWallRole,
    hasQuickRemixActive,
    oledCrushEnabled,
    blurPx,
    dimPercent,
    vignettePercent,
    grainPercent,
    aspectPreset,
  ]);

  const isViewingHomeCompanion = Boolean(activeDualPair && dualWallRole === 'home');
  const lockImageFilterStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (blurPx <= 0) return undefined;
    const scale = 1 + Math.min(0.14, 0.06 + blurPx * 0.004);
    return {
      filter: `blur(${blurPx}px)`,
      transform: `scale(${scale.toFixed(3)})`,
    };
  }, [blurPx]);

  const homeCompanionFilterStyle = useMemo<React.CSSProperties | undefined>(() => {
    const parts: string[] = [];
    let needsOverscan = false;

    if (activeDualPair?.homeWallpaper.homeFilter) {
      const homeCss = buildHomeCompanionCssFilter(activeDualPair.homeWallpaper.homeFilter);
      if (homeCss) parts.push(homeCss);
      needsOverscan = true;
    }

    if (blurPx > 0) {
      parts.push(`blur(${blurPx}px)`);
      needsOverscan = true;
    }

    if (parts.length === 0) return undefined;
    const scale = needsOverscan ? 1 + Math.min(0.14, 0.06 + blurPx * 0.004) : 1;
    return {
      filter: parts.join(' '),
      transform: `scale(${scale.toFixed(3)})`,
    };
  }, [activeDualPair, blurPx]);

  const oledLayerFilterStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (blurPx <= 0) return undefined;
    const scale = 1 + Math.min(0.14, blurPx * 0.005);
    return {
      filter: `blur(${blurPx}px)`,
      transform: `scale(${scale.toFixed(3)})`,
    };
  }, [blurPx]);

  const activePresetRatio = getAspectPresetRatio(aspectPreset);
  const stageAspectStyle = useMemo<React.CSSProperties>(() => {
    const base: React.CSSProperties = {
      containerType: 'inline-size',
      contain: 'layout paint',
    };
    if (activePresetRatio) {
      base.aspectRatio = `${activePresetRatio}`;
    }
    return base;
  }, [activePresetRatio]);

  const ambientBgStyle = useMemo(
    () => ({ background: buildGlassAmbientBackdrop(pin?.dominantColor) }),
    [pin?.dominantColor]
  );

  const isHorizontalSwipe = slideDirectionRef.current !== 0;
  const canUseSharedLayout = Boolean(
    !prefersReducedMotion &&
      pin &&
      !isHorizontalSwipe &&
      (useSharedMorph || hasVisiblePinCardInViewport(pin.id))
  );
  const hasSourceInDom = Boolean(pin && hasSharedMorphSourceInDom(pin.id));
  const sharedStageLayoutId = canUseSharedLayout && pin ? `pin-shared-media-${pin.id}` : undefined;
  const stageBorderRadius = usePhoneFitFrame || activePresetRatio ? 38 : 0;

  const previewNode = (
    <AnimatePresence>
      {isOpen && pin && (
        <motion.div
          ref={containerRef}
          key="fullscreen-wallpaper-preview"
          role="dialog"
          aria-modal="true"
          aria-label={`Wallpaper preview: ${pin.title}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: 'easeOut' }}
          style={ambientBgStyle}
          onClick={(e) => e.stopPropagation()}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={resetStageGestures}
          className="fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center select-none overflow-hidden text-white touch-none will-change-[opacity]"
        >
          {/* GESTURE + HORIZONTAL SWIPE WRAPPER */}
          <motion.div
            key={pin.id}
            initial={
              !isHorizontalSwipe && canUseSharedLayout && hasSourceInDom
                ? false
                : {
                    opacity: isHorizontalSwipe ? 0.72 : 0,
                    scale: isHorizontalSwipe ? 0.99 : 0.96,
                    x: slideDirectionRef.current * 36,
                  }
            }
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={
              canUseSharedLayout && hasVisiblePinCardInViewport(pin.id)
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.97 }
            }
            onAnimationComplete={() => {
              slideDirectionRef.current = 0;
            }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: 'easeOut' }}
            style={{
              x: smoothStageX,
              y: smoothStageY,
              scale: stageDragScale,
            }}
            className="relative flex h-full w-full items-center justify-center will-change-[transform,opacity]"
          >
            {/* GLASS-MORPHISM WALLPAPER STAGE — Shared-element layoutId morph target */}
            <motion.div
              ref={stageCanvasRef}
              layoutId={sharedStageLayoutId}
              transition={{
                layout: {
                  type: 'spring',
                  stiffness: 330,
                  damping: 32,
                  mass: 0.85,
                },
              }}
              style={{
                ...stageAspectStyle,
                borderRadius: stageBorderRadius,
                backgroundColor: pin.dominantColor || '#000000',
              }}
              className={`relative overflow-hidden bg-black/80 will-change-[transform] ${
                usePhoneFitFrame || activePresetRatio
                  ? `h-[86dvh] max-h-[880px] ${
                      activePresetRatio ? '' : 'aspect-[9/19.5]'
                    } rounded-[38px] shadow-[0_40px_120px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.22)]`
                  : 'h-full w-full'
              }`}
            >
            {/* BASE LAYER (z-[5]): Instant already-cached grid thumbnail (zero black screen, zero UI stall) */}
            {cachedThumbUrl && !isVideo && (
              <img
                src={cachedThumbUrl}
                alt={pin.title}
                referrerPolicy="no-referrer"
                decoding="sync"
                draggable={false}
                style={lockImageFilterStyle}
                className="pointer-events-none absolute inset-0 z-[5] h-full w-full object-cover object-center transition-[filter,transform] duration-100 ease-out"
              />
            )}

            {/* TOP LAYER (z-[6]): Pre-decoded 2K/4K full-resolution Lock wallpaper crossfading smoothly over 150ms */}
            {isVideo && pin.videoUrl ? (
              <video
                src={pin.videoUrl}
                poster={pin.imageUrl || pin.fallbackUrl}
                autoPlay
                loop
                muted
                playsInline
                className="pointer-events-none absolute inset-0 z-10 h-full w-full object-cover object-center"
              />
            ) : (
              decodedHiResUrl && (
                <img
                  src={decodedHiResUrl}
                  alt={pin.title}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  draggable={false}
                  style={lockImageFilterStyle}
                  className={`pointer-events-none absolute inset-0 z-[6] h-full w-full object-cover object-center transition-[opacity,filter,transform] duration-150 ease-out will-change-[opacity] ${
                    hiResVisible ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )
            )}

            {/* 1-TAP OLED CRUSH LOCK LAYER (z-[7]): Deepens near-black pixels to pure #000000 */}
            {!isVideo && oledCrushEnabled && crushedLockAsset?.dataUrl && (
              <img
                src={crushedLockAsset.dataUrl}
                alt={`${pin.title} OLED crushed`}
                draggable={false}
                style={oledLayerFilterStyle}
                className="pointer-events-none absolute inset-0 z-[7] h-full w-full object-cover object-center transition-[filter,transform] duration-100 ease-out"
              />
            )}

            {/* DUAL PAIR HOME COMPANION LAYER (z-[10]): Pre-mounted for instant zero-flash crossfade */}
            {activeDualPair && !isVideo && (
              <motion.div
                aria-hidden={!isViewingHomeCompanion}
                initial={false}
                animate={{ opacity: isViewingHomeCompanion ? 1 : 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.32,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="pointer-events-none absolute inset-0 z-[10] overflow-hidden will-change-[opacity]"
              >
                <img
                  src={
                    activeDualPair.homeWallpaper.imageUrl ||
                    decodedHiResUrl ||
                    cachedThumbUrl ||
                    pin.imageUrl
                  }
                  alt={`${pin.title} Home Screen Companion`}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  draggable={false}
                  style={homeCompanionFilterStyle}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-[filter,transform] duration-100 ease-out"
                />
                {activeDualPair.homeWallpaper.homeFilter?.tintOverlay &&
                  !(oledCrushEnabled && crushedHomeDataUrl) && (
                    <div
                      aria-hidden="true"
                      style={{ backgroundColor: activeDualPair.homeWallpaper.homeFilter.tintOverlay }}
                      className="pointer-events-none absolute inset-0"
                    />
                  )}
                {oledCrushEnabled && crushedHomeDataUrl && (
                  <img
                    src={crushedHomeDataUrl}
                    alt={`${pin.title} Home Screen OLED crushed`}
                    draggable={false}
                    style={oledLayerFilterStyle}
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-[filter,transform] duration-100 ease-out"
                  />
                )}
              </motion.div>
            )}

            {/* GPU Radial Vignette Overlay (0-70%) */}
            {!isVideo && vignettePercent > 0 && (
              <div
                aria-hidden="true"
                style={{
                  background: `radial-gradient(circle at center, rgba(0,0,0,0) 26%, rgba(0,0,0,${Math.min(0.88, (vignettePercent / 100) * 1.15)}) 100%)`,
                }}
                className="pointer-events-none absolute inset-0 z-[12]"
              />
            )}

            {/* GPU Dark Dimming Overlay (0-70%) */}
            {!isVideo && dimPercent > 0 && (
              <div
                aria-hidden="true"
                style={{ backgroundColor: `rgba(0, 0, 0, ${dimPercent / 100})` }}
                className="pointer-events-none absolute inset-0 z-[12]"
              />
            )}

            {/* GPU Subtle Film Grain Overlay */}
            {!isVideo && grainPercent > 0 && (
              <div
                aria-hidden="true"
                style={{
                  backgroundImage: FILM_GRAIN_OVERLAY_DATA_URL,
                  opacity: Math.min(0.32, grainPercent / 150),
                  mixBlendMode: 'overlay',
                }}
                className="pointer-events-none absolute inset-0 z-[13]"
              />
            )}

            {/* PREVIEW OVERLAY LAYER (Clean shows raw wallpaper; Lock / Home show their respective overlays) */}
            <AnimatePresence mode="wait" initial={false}>
            {overlayMode !== 'clean' && (
              <motion.div
                key={`preview-overlay-${overlayMode}`}
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={getM3Transition(prefersReducedMotion)}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 h-full w-full select-none"
              >
                {overlayMode === 'lockscreen' ? (
                  <>
                    <div className="absolute inset-x-0 top-0 h-[36%] bg-gradient-to-b from-black/38 via-black/12 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 h-[22%] bg-gradient-to-t from-black/40 to-transparent" />

                    {/* Minimal Top Status Row */}
                    {(!showHud || usePhoneFitFrame) && (
                      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-6 pt-3.5 text-[11px] font-medium tracking-tight text-white/90">
                        <span className="tabular-nums">{timeText}</span>
                        <div className="flex items-center gap-1.5 opacity-90">
                          <Wifi className="h-3.5 w-3.5" />
                          <BatteryFull className="h-4 w-4" />
                        </div>
                      </div>
                    )}

                    {/* Oversized Lockscreen Clock */}
                    <div
                      style={{ top: '11%' }}
                      className="absolute inset-x-0 flex flex-col items-center px-4 text-center"
                    >
                      <div className="w-full max-w-[420px]">
                        <OversizedClock
                          timeText={timeText}
                          dateText={dateText}
                          compactDateText={compactDateText}
                          tintColor="#FFFFFF"
                          clockStyle="magazine"
                          modalContainerRef={stageCanvasRef}
                        />
                      </div>
                    </div>

                    {/* Frosted Glass Lockscreen Bottom Controls */}
                    {(!showHud || usePhoneFitFrame) && (
                      <div className="absolute inset-x-0 bottom-5 flex flex-col items-center gap-4 px-7">
                        <div className="flex w-full max-w-md items-center justify-between">
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.14] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_8px_20px_rgba(0,0,0,0.28)]">
                            <Flashlight className="h-4 w-4 text-white/95" />
                          </span>
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.14] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_8px_20px_rgba(0,0,0,0.28)]">
                            <Camera className="h-4 w-4 text-white/95" />
                          </span>
                        </div>
                        <div className="h-1 w-28 rounded-full bg-white/75" />
                      </div>
                    )}
                  </>
                ) : (
                  <div
                    className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-between bg-gradient-to-b from-black/26 via-transparent to-black/30 px-4 sm:px-6 ${
                      usePhoneFitFrame
                        ? 'pt-9 pb-5'
                        : showHud
                          ? 'pt-[62px] sm:pt-[72px] pb-[82px] sm:pb-[88px]'
                          : 'pt-[54px] sm:pt-[64px] pb-6'
                    }`}
                  >
                    {/* UPPER HOME ZONE: Borderless "At a Glance" + Material You Clock/Weather + 4x2 App Grid */}
                    <div className="flex w-full max-w-[356px] flex-col gap-4 sm:gap-5">
                      {/* Top Borderless "At a Glance" + Dynamically Tinted Material You Clock/Weather Widget */}
                      <div className="space-y-2.5 px-1">
                        {/* Borderless At a Glance Header */}
                        <div className="flex items-center gap-1.5 text-[13px] font-medium tracking-tight text-white/95 [text-shadow:0_1px_6px_rgba(0,0,0,0.65)]">
                          <span>{compactDateText}</span>
                          <span aria-hidden="true" className="text-white/55">
                            ·
                          </span>
                          <CloudSun
                            className="h-4 w-4 shrink-0 text-amber-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.5)]"
                            aria-hidden="true"
                          />
                          <span className="tabular-nums">22°C</span>
                        </div>

                        {/* Crisp Material You Clock & Weather Pill Widget (Wallpaper-Tinted) */}
                        <div
                          style={{
                            backgroundColor: homeMaterialPalette.widgetBg,
                            borderColor: homeMaterialPalette.widgetBorder,
                          }}
                          className="flex items-center justify-between rounded-[26px] border px-4.5 py-3 backdrop-blur-2xl shadow-[0_14px_34px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.24)]"
                        >
                          <div className="min-w-0">
                            <p
                              style={{ color: homeMaterialPalette.widgetAccent }}
                              className="font-display text-[36px] sm:text-[40px] font-semibold leading-none tracking-tight tabular-nums drop-shadow-[0_2px_10px_rgba(0,0,0,0.28)]"
                            >
                              {timeText}
                            </p>
                            <p className="mt-1 text-[11px] font-medium text-white/80">
                              Mostly Clear · H:24° L:16°
                            </p>
                          </div>

                          <div
                            style={{ backgroundColor: homeMaterialPalette.widgetPillBg }}
                            className="flex flex-col items-center justify-center rounded-[18px] px-3 py-2 text-center"
                          >
                            <CloudSun
                              style={{ color: homeMaterialPalette.widgetAccent }}
                              className="h-5.5 w-5.5"
                              aria-hidden="true"
                            />
                            <span className="mt-0.5 text-[11px] font-semibold text-white/90 tabular-nums">
                              22°
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 4x2 Realistic Modern Android / Pixel App Grid */}
                      <div className="grid grid-cols-4 gap-x-3 gap-y-3.5 sm:gap-x-4 sm:gap-y-4">
                        {HOME_GRID_APPS.map((app) => (
                          <div key={app.id} className="flex flex-col items-center gap-1.5">
                            <HomeAppIconTile
                              appId={app.id}
                              iconStyle={homeIconStyle}
                              palette={homeMaterialPalette}
                            />
                            <span className="max-w-full truncate text-[11px] font-medium tracking-tight text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.92),0_0_8px_rgba(0,0,0,0.5)]">
                              {app.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* LOWER HOME ZONE: Translucent Search Pill + Page Dots + Frosted Glass Dock */}
                    <div className="flex w-full max-w-[356px] flex-col items-center gap-2.5">
                      {/* Translucent Pixel-Style Search Pill */}
                      <div
                        style={{
                          backgroundColor: homeMaterialPalette.searchBg,
                          borderColor: homeMaterialPalette.searchBorder,
                        }}
                        className="flex h-11 w-full items-center justify-between rounded-full border px-4 backdrop-blur-xl shadow-[0_8px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.20)]"
                      >
                        <div className="flex items-center gap-2.5">
                          <Search
                            style={
                              homeIconStyle === 'themed'
                                ? { color: homeMaterialPalette.searchAccent }
                                : undefined
                            }
                            className={`h-4 w-4 ${
                              homeIconStyle === 'color' ? 'text-sky-300' : ''
                            }`}
                            aria-hidden="true"
                          />
                          <span className="text-[12px] font-medium text-white/65">
                            Search apps &amp; web
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <Mic
                            style={
                              homeIconStyle === 'themed'
                                ? { color: homeMaterialPalette.searchAccent }
                                : undefined
                            }
                            className={`h-4 w-4 ${
                              homeIconStyle === 'color' ? 'text-emerald-300' : ''
                            }`}
                            aria-hidden="true"
                          />
                          <ScanSearch
                            style={
                              homeIconStyle === 'themed'
                                ? { color: homeMaterialPalette.searchAccent }
                                : undefined
                            }
                            className={`h-4 w-4 ${
                              homeIconStyle === 'color' ? 'text-amber-300' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      {/* Subtle Home Page Indicator Dots */}
                      <div className="flex items-center justify-center gap-1.5 py-0.5">
                        <span className="h-1.5 w-4 rounded-full bg-white/95 shadow-sm" />
                        <span className="h-1.5 w-1.5 rounded-full bg-white/45" />
                        <span className="h-1.5 w-1.5 rounded-full bg-white/45" />
                      </div>

                      {/* Frosted Translucent Glass Dock Holding 4 Icons */}
                      <div className="flex w-full items-center justify-around rounded-[28px] border border-white/20 bg-white/15 px-3 py-2.5 backdrop-blur-xl shadow-[0_14px_36px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.24)]">
                        {HOME_DOCK_APPS.map((dockApp) => (
                          <HomeAppIconTile
                            key={dockApp.id}
                            appId={dockApp.id}
                            iconStyle={homeIconStyle}
                            palette={homeMaterialPalette}
                            compact
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
            </AnimatePresence>
            </motion.div>
          </motion.div>

          {/* GLASS-MORPHISM FLOATING HUD */}
          <AnimatePresence>
            {showHud && (
              <>
                {/* TOP BAR: Single Clean Row (Close Left · Compact Metadata Center · Action Pill Right) */}
                <motion.div
                  data-hud-control="true"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={getM3Transition(prefersReducedMotion)}
                  onClick={(e) => e.stopPropagation()}
                  className="pointer-events-none fixed inset-x-0 top-0 z-[108] flex items-center justify-between gap-1.5 sm:gap-2 px-3 pt-3 sm:px-7 sm:pt-4"
                >
                  {/* Far Left: Dedicated shrink-0 Circular Close Button + Desktop Quiet Title */}
                  <div className="pointer-events-auto flex shrink-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClose();
                      }}
                      aria-label="Close preview"
                      className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.12] text-white/95 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_10px_28px_rgba(0,0,0,0.42)] transition-all hover:bg-white/[0.20] active:scale-95 cursor-pointer"
                    >
                      <X className="h-4 w-4 sm:h-4.5 sm:w-4.5" aria-hidden="true" />
                    </button>

                    <div className="hidden xl:flex flex-col min-w-0">
                      <span className="truncate max-w-[190px] text-[13px] font-semibold tracking-tight text-white/95 drop-shadow-sm">
                        {pin.title || 'Wallpaper'}
                      </span>
                      {totalPins > 1 && (
                        <span className="text-[11px] text-white/60 tabular-nums">
                          {pinIndex + 1} / {totalPins}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Center Gap: Compact Resolution + AMOLED Metadata Pill (flex-1 min-w-0 prevents any collision) */}
                  <div className="flex min-w-0 flex-1 justify-center overflow-hidden">
                    <div
                      aria-label={`Quick info: ${resTier}, ${displayWidth} by ${displayHeight}, aspect ratio ${aspectRatioLabel}${
                        activeAmoledMetrics && (activeAmoledMetrics.qualifiesAmoled || oledCrushEnabled)
                          ? `, ${activeAmoledMetrics.amoledBlackPercent}% AMOLED`
                          : ''
                      }`}
                      className="pointer-events-auto inline-flex min-w-0 max-w-full items-center gap-1 sm:gap-1.5 rounded-full bg-zinc-950/50 px-2 sm:px-3 py-1 text-[10.5px] sm:text-[11px] font-medium text-white/95 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_24px_rgba(0,0,0,0.42)] tabular-nums"
                    >
                      <span className="shrink-0 font-mono font-bold tracking-tight text-white">
                        {isVideo ? 'VIDEO' : resTier}
                      </span>
                      <span aria-hidden="true" className="shrink-0 text-white/35">
                        ·
                      </span>
                      <span className="truncate font-mono text-white/85">
                        {displayWidth}×{displayHeight}
                      </span>
                      <span aria-hidden="true" className="hidden lg:inline shrink-0 text-white/35">
                        ·
                      </span>
                      <span className="hidden lg:inline shrink-0 font-mono text-white/80">
                        {aspectRatioLabel}
                      </span>
                      {!isVideo &&
                        activeAmoledMetrics &&
                        (activeAmoledMetrics.qualifiesAmoled || oledCrushEnabled) && (
                          <>
                            <span aria-hidden="true" className="shrink-0 text-white/35">
                              ·
                            </span>
                            <span
                              title={`True-black OLED pixels (${activeAmoledMetrics.pureBlackPercent}% pure #000000)`}
                              className="shrink-0 font-mono font-bold text-emerald-300"
                            >
                              {activeAmoledMetrics.amoledBlackPercent}% AMOLED
                            </span>
                          </>
                        )}
                    </div>
                  </div>

                  {/* Far Right: Dedicated shrink-0 Frosted-Glass Action Bar */}
                  <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.12] p-0.5 sm:p-1 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_32px_rgba(0,0,0,0.45)]">
                    {!isVideo && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleOledCrush();
                        }}
                        aria-pressed={oledCrushEnabled}
                        aria-label={
                          oledCrushEnabled
                            ? 'Disable 1-Tap OLED Crush'
                            : 'Enable 1-Tap OLED Crush'
                        }
                        title={
                          oledCrushEnabled
                            ? '1-Tap OLED Crush: ON (Pure #000000)'
                            : '1-Tap OLED Crush (Deepen blacks for OLED)'
                        }
                        className={`flex h-7.5 w-7.5 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full transition-colors active:scale-95 cursor-pointer ${
                          oledCrushEnabled
                            ? 'bg-emerald-400/25 text-emerald-300 shadow-[inset_0_1px_0_rgba(167,243,208,0.35)]'
                            : 'text-white/85 hover:bg-white/[0.14] hover:text-white'
                        }`}
                      >
                        {isCrushingOled ? (
                          <Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Contrast className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                        )}
                      </button>
                    )}

                    {!isVideo && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowDownloadMenu(false);
                          setShowDimSlider((v) => !v);
                        }}
                        aria-label="Quick remix controls (Blur, Dim, Grain, Aspect)"
                        title="Quick Remix (Blur, Dim, Grain, Aspect)"
                        className={`flex h-7.5 w-7.5 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full transition-colors active:scale-95 cursor-pointer ${
                          showDimSlider || hasQuickRemixActive
                            ? 'bg-white/[0.22] text-amber-200'
                            : 'text-white/85 hover:bg-white/[0.14] hover:text-white'
                        }`}
                      >
                        <Sun className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      </button>
                    )}

                    {isLandscape && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFillLandscape((v) => !v);
                        }}
                        aria-label={fillLandscape ? 'Fit phone frame' : 'Fill screen'}
                        title={fillLandscape ? 'Phone Frame View' : 'Fill Screen'}
                        className={`flex h-7.5 w-7.5 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full transition-colors active:scale-95 cursor-pointer ${
                          fillLandscape
                            ? 'bg-white text-zinc-950'
                            : 'text-white/85 hover:bg-white/[0.14] hover:text-white'
                        }`}
                      >
                        <MonitorSmartphone className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      </button>
                    )}

                    {/* Direct Full-Resolution Wallpaper Download (opens Pair ZIP / Dual Wall menu when wallpaper has a Dual Pair) */}
                    <button
                      type="button"
                      disabled={downloadState === 'downloading' && !activeDualPair}
                      aria-busy={downloadState === 'downloading' || pairDownloadState === 'downloading'}
                      aria-haspopup={activeDualPair && !isVideo ? 'menu' : undefined}
                      aria-expanded={activeDualPair && !isVideo ? showDownloadMenu : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (activeDualPair && !isVideo) {
                          setShowDimSlider(false);
                          setShowDownloadMenu((v) => !v);
                        } else {
                          void handleDirectDownload();
                        }
                      }}
                      aria-label={
                        activeDualPair && !isVideo
                          ? 'Download options and Dual Pair ZIP'
                          : downloadState === 'downloading'
                            ? 'Downloading wallpaper'
                            : downloadState === 'completed'
                              ? 'Wallpaper downloaded'
                              : 'Download wallpaper'
                      }
                      title={
                        activeDualPair && !isVideo
                          ? 'Download Wallpaper or Pair ZIP'
                          : downloadState === 'downloading'
                            ? 'Downloading…'
                            : downloadState === 'completed'
                              ? 'Downloaded'
                              : 'Download Wallpaper'
                      }
                      className={`relative flex h-7.5 w-7.5 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full transition-colors active:scale-95 disabled:opacity-65 disabled:cursor-wait cursor-pointer ${
                        downloadState === 'completed' || pairDownloadState === 'completed'
                          ? 'bg-emerald-400/25 text-emerald-300'
                          : showDownloadMenu
                            ? 'bg-white/[0.22] text-white'
                            : 'text-white/90 hover:bg-white/[0.14] hover:text-white'
                      }`}
                    >
                      {downloadState === 'downloading' || pairDownloadState === 'downloading' ? (
                        <Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin" aria-hidden="true" />
                      ) : downloadState === 'completed' || pairDownloadState === 'completed' ? (
                        <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      ) : (
                        <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      )}
                      {activeDualPair && !isVideo && downloadState === 'idle' && pairDownloadState === 'idle' && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-sky-300 ring-1 ring-black/60"
                        />
                      )}
                    </button>

                    {onToggleFavorite && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(pin);
                        }}
                        aria-label={isFavorite ? 'Remove favorite' : 'Favorite'}
                        title={isFavorite ? 'Saved' : 'Save'}
                        className={`flex h-7.5 w-7.5 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full transition-colors active:scale-95 cursor-pointer ${
                          isFavorite
                            ? 'text-rose-400 hover:bg-white/[0.14]'
                            : 'text-white/85 hover:bg-white/[0.14] hover:text-white'
                        }`}
                      >
                        <Heart
                          className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isFavorite ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    )}

                    {onOpenStudio && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic(18);
                          onOpenStudio(pin);
                        }}
                        aria-label="Open in Wallpaper Studio"
                        title="Edit in Wallpaper Studio (or swipe up)"
                        className="flex h-7.5 w-7.5 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/[0.14] hover:text-white active:scale-95 cursor-pointer"
                      >
                        <Sliders className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleTrueFullscreen();
                      }}
                      aria-label={isNativeFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                      title={isNativeFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                      className="flex h-7.5 w-7.5 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/[0.14] hover:text-white active:scale-95 cursor-pointer"
                    >
                      {isNativeFullscreen ? (
                        <Minimize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      ) : (
                        <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </motion.div>

                {/* DOWNLOAD & DUAL PAIR POPOVER MENU (Keeps bottom bar minimal while keeping Pair ZIP & Lock/Home wall switcher 1 tap away) */}
                {showDownloadMenu && activeDualPair && !isVideo && (
                  <motion.div
                    data-hud-control="true"
                    role="menu"
                    aria-label="Download and Dual Wallpaper Pair options"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    onClick={(e) => e.stopPropagation()}
                    className="fixed top-[58px] sm:top-[64px] right-3 sm:right-7 z-[112] w-64 space-y-2.5 rounded-2xl bg-zinc-950/82 p-3 text-white backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_20px_56px_rgba(0,0,0,0.7)]"
                  >
                    <div className="flex items-center justify-between px-1">
                      <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-sky-300/90">
                        <Layers className="h-3 w-3" aria-hidden="true" />
                        <span>Dual Wallpaper Pair</span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleFavoritePair();
                        }}
                        aria-pressed={isPairFavorited}
                        aria-label={isPairFavorited ? 'Remove saved dual pair' : 'Save dual pair'}
                        title={isPairFavorited ? 'Pair Saved' : 'Save Dual Pair'}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
                          isPairFavorited
                            ? 'bg-sky-400/25 text-sky-300'
                            : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.15] hover:text-white'
                        }`}
                      >
                        <Bookmark
                          className={`h-3 w-3 ${isPairFavorited ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{isPairFavorited ? 'Saved' : 'Save'}</span>
                      </button>
                    </div>

                    {/* Lock Wall / Home Wall Switcher */}
                    <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.07] p-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDualWallRole('lock');
                        }}
                        aria-pressed={dualWallRole === 'lock'}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                          dualWallRole === 'lock'
                            ? 'bg-white/[0.22] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.26)]'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {activeDualPair.lockLabel || 'Lock Wall'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDualWallRole('home');
                        }}
                        aria-pressed={dualWallRole === 'home'}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                          dualWallRole === 'home'
                            ? 'bg-white/[0.22] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.26)]'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {activeDualPair.homeLabel || 'Home Wall'}
                      </button>
                    </div>

                    <div className="space-y-1.5 pt-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={downloadState === 'downloading'}
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowDownloadMenu(false);
                          void handleDirectDownload();
                        }}
                        className="flex w-full items-center justify-between rounded-xl bg-white/[0.11] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.18] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Download {dualWallRole === 'home' ? 'Home Wall' : 'Lock Wall'}
                          </span>
                        </span>
                        <span className="font-mono text-[10px] text-white/60">{resTier}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        disabled={pairDownloadState === 'downloading'}
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowDownloadMenu(false);
                          void handleDownloadDualPairBundle();
                        }}
                        className="flex w-full items-center justify-between rounded-xl bg-emerald-400/18 px-3 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/26 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Download Pair ZIP</span>
                        </span>
                        <span className="font-mono text-[10px] text-emerald-200/75">2 walls</span>
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* QUICK REMIX POPOVER: Blur (0-24px), Dim/Vignette (0-70%), Subtle Film Grain & Aspect Presets */}
                {showDimSlider && !isVideo && (
                  <motion.div
                    data-hud-control="true"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    onClick={(e) => e.stopPropagation()}
                    className="fixed top-[62px] right-3 sm:right-7 z-[112] w-72 space-y-3 rounded-2xl bg-zinc-950/78 p-4 text-white backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_20px_56px_rgba(0,0,0,0.68)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
                        Quick Remix
                      </span>
                      {hasQuickRemixActive && (
                        <button
                          type="button"
                          onClick={() => {
                            setBlurPx(0);
                            setDimPercent(0);
                            setVignettePercent(0);
                            setGrainPercent(0);
                            setAspectPreset('original');
                          }}
                          className="text-[11px] font-semibold text-amber-200/90 hover:text-amber-100 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    {/* Gaussian Blur (0-24px) */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs font-medium">
                        <span className="text-white/90">Blur</span>
                        <span className="font-mono text-[11px] text-white/70 tabular-nums">
                          {blurPx}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        step={1}
                        value={blurPx}
                        onChange={(e) => setBlurPx(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer accent-white"
                      />
                    </div>

                    {/* Dark Dim Overlay (0-70%) */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs font-medium">
                        <span className="text-white/90">Dim Overlay</span>
                        <span className="font-mono text-[11px] text-white/70 tabular-nums">
                          {dimPercent === 0 ? 'Off' : `${dimPercent}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={70}
                        step={2}
                        value={dimPercent}
                        onChange={(e) => setDimPercent(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer accent-white"
                      />
                    </div>

                    {/* Edge Vignette (0-70%) */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs font-medium">
                        <span className="text-white/90">Vignette</span>
                        <span className="font-mono text-[11px] text-white/70 tabular-nums">
                          {vignettePercent === 0 ? 'Off' : `${vignettePercent}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={70}
                        step={2}
                        value={vignettePercent}
                        onChange={(e) => setVignettePercent(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer accent-white"
                      />
                    </div>

                    {/* Subtle Film Grain Toggle + Intensity Slider */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs font-medium">
                        <span className="text-white/90">Film Grain</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-white/70 tabular-nums">
                            {grainPercent}%
                          </span>
                          <button
                            type="button"
                            onClick={() => setGrainPercent((g) => (g > 0 ? 0 : 22))}
                            aria-pressed={grainPercent > 0}
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                              grainPercent > 0
                                ? 'bg-white text-zinc-950'
                                : 'bg-white/[0.12] text-white/75 hover:bg-white/[0.18]'
                            }`}
                          >
                            {grainPercent > 0 ? 'On' : 'Off'}
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={50}
                        step={2}
                        value={grainPercent}
                        onChange={(e) => setGrainPercent(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer accent-white"
                      />
                    </div>

                    {/* Aspect Ratio Preset Selector (9:16, 9:19.5, 9:21) */}
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                        <span className="text-white/90">Aspect Ratio</span>
                        <span className="font-mono text-[10.5px] text-white/65">
                          {aspectPreset === 'original' ? 'Auto' : aspectPreset}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: 'original', label: 'Orig' },
                            { id: '9:16', label: '9:16' },
                            { id: '9:19.5', label: '9:19.5' },
                            { id: '9:21', label: '9:21' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAspectPreset(opt.id)}
                            className={`rounded-lg py-1 font-mono text-[10.5px] font-semibold transition-colors cursor-pointer ${
                              aspectPreset === opt.id
                                ? 'bg-white text-zinc-950'
                                : 'bg-white/[0.10] text-white/80 hover:bg-white/[0.18]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* FROSTED SIDE PREV / NEXT NAVIGATION */}
                {totalPins > 1 && onPrev && onNext && (
                  <>
                    <button
                      type="button"
                      data-hud-control="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigateAdjacent(-1);
                      }}
                      aria-label="Previous wallpaper"
                      className="fixed left-5 top-1/2 z-[108] hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/[0.09] text-white/90 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_12px_32px_rgba(0,0,0,0.4)] transition-all hover:bg-white/[0.18] hover:text-white active:scale-95 sm:flex cursor-pointer"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-hud-control="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigateAdjacent(1);
                      }}
                      aria-label="Next wallpaper"
                      className="fixed right-5 top-1/2 z-[108] hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/[0.09] text-white/90 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_12px_32px_rgba(0,0,0,0.4)] transition-all hover:bg-white/[0.18] hover:text-white active:scale-95 sm:flex cursor-pointer"
                    >
                      <ChevronRight className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </>
                )}

                {/* BOTTOM THUMB-ZONE HUD: Mode Bar (Clean / Home / Lock) + Prominent Set as Wallpaper CTA */}
                <motion.div
                  data-hud-control="true"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  transition={getM3Transition(prefersReducedMotion)}
                  onClick={(e) => e.stopPropagation()}
                  className="pointer-events-none fixed inset-x-0 bottom-4 sm:bottom-5 z-[108] flex flex-col sm:flex-row items-center justify-center gap-2 px-3"
                >
                  <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                    {activeDualPair && !isVideo && (
                      <div className="pointer-events-auto inline-flex items-center justify-center rounded-[20px] bg-white/[0.11] p-1.5 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_24px_64px_rgba(0,0,0,0.65)]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic(10);
                            setDualWallRole((prev) => (prev === 'lock' ? 'home' : 'lock'));
                          }}
                          aria-pressed={isViewingHomeCompanion}
                          aria-label={
                            isViewingHomeCompanion
                              ? 'Dual Pair: Home Pair active. Tap to switch to Lock Pair.'
                              : 'Dual Pair: Lock Pair active. Tap to switch to Home Pair.'
                          }
                          title={
                            isViewingHomeCompanion
                              ? `Home Pair (${activeDualPair.pairName}) — Tap for Lock Pair`
                              : `Lock Pair (${activeDualPair.pairName}) — Tap for Home Pair`
                          }
                          className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[14px] px-2.5 sm:px-3 text-xs font-medium transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.97] cursor-pointer whitespace-nowrap ${
                            isViewingHomeCompanion
                              ? 'bg-white/[0.22] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.26)]'
                              : 'bg-white/[0.08] text-white/90 hover:bg-white/[0.14] hover:text-white'
                          }`}
                        >
                          <Layers
                            className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                              isViewingHomeCompanion ? 'text-sky-300' : 'text-white/85'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-semibold tracking-wide text-[11px] sm:text-xs">
                            DUAL
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold leading-none transition-colors ${
                              isViewingHomeCompanion
                                ? 'bg-sky-300/25 text-sky-200'
                                : 'bg-white/[0.14] text-white/80'
                            }`}
                          >
                            {isViewingHomeCompanion ? 'Home' : 'Lock'}
                            <span className="hidden min-[430px]:inline">&nbsp;Pair</span>
                          </span>
                        </button>
                      </div>
                    )}

                    <div
                      role="tablist"
                      aria-label="Wallpaper preview mode"
                      className="pointer-events-auto inline-flex items-center justify-center gap-0.5 sm:gap-1 rounded-[20px] bg-white/[0.11] p-1.5 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_24px_64px_rgba(0,0,0,0.65)]"
                    >
                      {(
                        [
                          { id: 'clean', label: 'Clean', Icon: Eye },
                          { id: 'homescreen', label: 'Home', Icon: Home },
                          { id: 'lockscreen', label: 'Lock', Icon: Lock },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const active = overlayMode === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic(10);
                              setOverlayMode(id);
                            }}
                            className={`relative inline-flex h-9 items-center justify-center gap-1.5 rounded-[14px] text-xs font-medium transition-[color,transform] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.97] cursor-pointer whitespace-nowrap ${
                              activeDualPair && !isVideo
                                ? 'min-w-[56px] min-[430px]:min-w-[66px] sm:min-w-[74px] px-2.5 sm:px-4'
                                : 'min-w-[74px] px-3.5 sm:px-4'
                            } ${
                              active
                                ? 'text-white'
                                : 'text-white/70 hover:bg-white/[0.08] hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId={prefersReducedMotion ? undefined : 'preview-mode-active-pill'}
                                transition={getM3Transition(prefersReducedMotion)}
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 rounded-[14px] bg-white/[0.22] shadow-[inset_0_1px_0_rgba(255,255,255,0.26)]"
                              />
                            )}
                            <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="relative z-10">{label}</span>
                          </button>
                        );
                      })}

                      {/* Inline Compact Icon Style Toggle (Themed Icons ↔ Full Color) only on Home preview */}
                      {overlayMode === 'homescreen' && (
                        <>
                          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-white/15" />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic(10);
                              setHomeIconStyle((prev) => (prev === 'themed' ? 'color' : 'themed'));
                            }}
                            aria-pressed={homeIconStyle === 'themed'}
                            aria-label={
                              homeIconStyle === 'themed'
                                ? 'Themed Icons active — tap for Full Color icons'
                                : 'Full Color icons active — tap for Themed Icons'
                            }
                            title={
                              homeIconStyle === 'themed'
                                ? 'Icons: Material You Themed (tap for Full Color)'
                                : 'Icons: Full Color (tap for Material You Themed)'
                            }
                            className={`inline-flex h-9 items-center gap-1 rounded-[14px] px-2 sm:px-2.5 text-[11px] font-medium transition-[color,background-color,transform] duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.97] cursor-pointer whitespace-nowrap ${
                              homeIconStyle === 'themed'
                                ? 'bg-white/[0.14] text-white'
                                : 'text-white/80 hover:bg-white/[0.10] hover:text-white'
                            }`}
                          >
                            <Palette className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">
                              {homeIconStyle === 'themed' ? 'Themed' : 'Color'}
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Prominent Material 3 "Set as Wallpaper" Primary CTA */}
                  {!isVideo && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerHaptic(10);
                        setShowDimSlider(false);
                        setShowDownloadMenu(false);
                        setIsSetWallpaperOpen(true);
                      }}
                      className="pointer-events-auto inline-flex h-11 min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--pg-primary)] px-5 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-[0_14px_36px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)] hover:bg-[var(--pg-primary-hover)] active:scale-[0.97] whitespace-nowrap cursor-pointer"
                    >
                      <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Set as Wallpaper</span>
                    </button>
                  )}
                </motion.div>
              </>
            )}
          </AnimatePresence>

          {/* SWIPE-UP TO OPEN STUDIO GESTURE CUE */}
          <AnimatePresence>
            {swipeUpStudioReady && (
              <motion.div
                key="swipe-up-studio-cue"
                aria-live="polite"
                initial={{ opacity: 0, y: 12, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.94 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="pointer-events-none fixed inset-x-0 bottom-20 z-[116] flex justify-center px-4"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-zinc-950/85 px-4 py-2 text-xs font-semibold text-white backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
                  <Sliders className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                  <span>Release to open in Wallpaper Studio</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* DOUBLE-TAP FAVORITE MATERIAL 3 HEART PULSE ANIMATION */}
          <AnimatePresence>
            {heartBurst && (
              <motion.div
                key={heartBurst.id}
                aria-hidden="true"
                initial={prefersReducedMotion ? { opacity: 0.9, scale: 1 } : { opacity: 0, scale: 0.5 }}
                animate={
                  prefersReducedMotion
                    ? { opacity: [0.9, 0] }
                    : { opacity: [0, 1, 1, 0], scale: [0.5, 1.28, 0.96, 1.08] }
                }
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{
                  duration: prefersReducedMotion ? 0.28 : 0.44,
                  ease: M3_EASE,
                }}
                style={{ left: heartBurst.x, top: heartBurst.y }}
                className="pointer-events-none fixed z-[118] -translate-x-1/2 -translate-y-1/2"
              >
                <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-black/48 backdrop-blur-xl shadow-[0_14px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.24)]">
                  {heartBurst.liked && !prefersReducedMotion && (
                    <motion.span
                      initial={{ scale: 0.78, opacity: 0.8 }}
                      animate={{ scale: 1.7, opacity: 0 }}
                      transition={{ duration: 0.4, ease: M3_EASE }}
                      className="absolute inset-0 rounded-full border-2 border-rose-400/75"
                    />
                  )}
                  <Heart
                    className={`h-10 w-10 ${
                      heartBurst.liked
                        ? 'fill-rose-400 text-rose-400 drop-shadow-[0_0_20px_rgba(251,113,133,0.75)]'
                        : 'text-white/80'
                    }`}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* DOWNLOAD & FEEDBACK TOAST (visible across Clean, Home, Lock, and native fullscreen) */}
          <AnimatePresence>
            {previewToast && (
              <motion.div
                key={previewToast.id}
                role="status"
                aria-live="polite"
                initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : M3_DURATION,
                  ease: M3_EASE,
                }}
                className="pointer-events-none fixed inset-x-0 top-[62px] z-[115] flex justify-center px-4"
              >
                <div className="inline-flex max-w-[min(92vw,420px)] items-center gap-2 rounded-full bg-zinc-950/82 px-4 py-2 text-xs font-medium text-white backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_16px_44px_rgba(0,0,0,0.65)]">
                  {previewToast.variant === 'success' ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                  ) : previewToast.variant === 'fallback' ? (
                    <ExternalLink
                      className="h-3.5 w-3.5 shrink-0 text-sky-300"
                      aria-hidden="true"
                    />
                  ) : (
                    <X className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                  )}
                  <span className="truncate">{previewToast.message}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {/* MATERIAL 3 SET AS WALLPAPER BOTTOM SHEET */}
          <SetWallpaperSheet
            isOpen={isSetWallpaperOpen}
            pin={pin}
            dimPercent={dimPercent}
            onChangeDimPercent={setDimPercent}
            onRenderCustomBlob={
              hasQuickRemixActive || oledCrushEnabled || isViewingHomeCompanion
                ? handleRenderActivePreviewBlob
                : undefined
            }
            customBadgeLabel={
              oledCrushEnabled
                ? 'OLED Crushed'
                : hasQuickRemixActive
                  ? 'Quick Remix'
                  : isViewingHomeCompanion
                    ? 'Dual Home Wall'
                    : undefined
            }
            onClose={() => setIsSetWallpaperOpen(false)}
            onApplied={(target, result) => {
              const targetLabel =
                target === 'lockscreen'
                  ? 'Lock Screen'
                  : target === 'homescreen'
                    ? 'Home Screen'
                    : 'Home & Lock Screens';
              showPreviewToast(
                result.method === 'native-bridge'
                  ? `Wallpaper applied to ${targetLabel}`
                  : `Saved high-res wallpaper for ${targetLabel}`,
                'success'
              );
              onApplyWallpaper?.(pin, target, result);
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(previewNode, document.body);
}
