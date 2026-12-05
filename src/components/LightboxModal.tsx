import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGesture } from '@use-gesture/react';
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
  Calendar,
  CalendarClock,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudSun,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Flashlight,
  Folder,
  Globe,
  Heart,
  Image as ImageIcon,
  Loader2,
  Mail,
  Maximize2,
  MessageCircle,
  Music,
  Phone,
  RotateCcw,
  Settings,
  Sliders,
  Smartphone,
  Sparkles,
  Wallet,
  Wifi,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getTrueResolutionTier,
  recordDownloadHistory,
} from '../services/cacheService';
import { slugifyQuery, triggerBlobDownload } from '../services/downloadService';
import {
  decodeWallpaperImage,
  getDecodedAssetSync,
  getFastGridThumbnailUrl,
  prefetchWallpaperImage,
} from '../services/imagePrefetchService';
import {
  getDeviceScreenSpec,
  prepareScreenFittedWallpaperFile,
  toCorsCleanProxyUrl,
} from '../services/wallpaperApplyService';
import {
  DailyWallpaperConfig,
  DefaultPreviewMode,
  PinItem,
  SmartCollection,
} from '../types/pin';
import { DailyRotationPanel } from './DailyRotationPanel';
import {
  formatAspectRatioLabel,
  FullscreenOverlayMode,
  FullscreenWallpaperPreview,
} from './FullscreenWallpaperPreview';
import { OversizedClock } from './OversizedClock';
import { VideoFramingMode, VideoLoopControls } from './VideoLoopControls';

interface LightboxModalProps {
  pin: PinItem | null;
  prevPin?: PinItem | null;
  nextPin?: PinItem | null;
  pinIndex: number;
  totalPins: number;
  initialFullscreen?: boolean;
  defaultPreviewMode?: DefaultPreviewMode;
  isSelected: boolean;
  isFavorite: boolean;
  activeTag: string | null;
  onSelectTag: (tag: string) => void;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleSelect: (id: string) => void;
  onToggleFavorite: (pin: PinItem) => void;
  onDownload: (pin: PinItem, index: number, dimPercent?: number) => Promise<void>;
  onDownload916Crop: (pin: PinItem, index: number, dimPercent: number) => Promise<void>;
  onApplyWallpaper?: (pin: PinItem, dimPercent?: number) => void;
  onOpenInStudio?: (pin: PinItem) => void;
  onFindSimilar?: (pin: PinItem) => void;
  onDimensionsLoaded?: (id: string, width: number, height: number) => void;
  collections?: SmartCollection[];
  favorites?: PinItem[];
  allKnownPins?: PinItem[];
  dailyRotationConfig?: DailyWallpaperConfig;
  onUpdateDailyRotation?: (patch: Partial<DailyWallpaperConfig>) => void;
  onRotateDailyNow?: () => PinItem | null;
  onPreviewRotatedPin?: (pin: PinItem) => void;
  onTogglePinInCollection?: (collectionId: string, pin: PinItem) => void;
  onCreateCollectionWithPin?: (name: string, pin: PinItem) => void;
}

type StudioOverlayMode = 'lockscreen' | 'homescreen';
type StudioPanelTab = 'preview' | 'daily';

function formatCleanHeadline(rawTitle: string): string {
  const cleaned = (rawTitle || 'Untitled 4K Wallpaper')
    .replace(/#[^\s#]+/g, '')
    .replace(/[|•·—–]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return 'Curated 4K Mobile Wallpaper';

  const seen = new Set<string>();
  const words: string[] = [];
  for (const word of cleaned.split(' ')) {
    const key = word.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!key || !seen.has(key)) {
      if (key) seen.add(key);
      words.push(word);
    }
  }
  return words.join(' ').trim() || cleaned;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function hexToRgbTuple(hex: string): [number, number, number] {
  let clean = (hex || '#C86D51').replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [200, 109, 81];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildFallbackPalette(baseHex: string): string[] {
  const [r, g, b] = hexToRgbTuple(baseHex);
  const candidates = [
    rgbToHex(r, g, b),
    rgbToHex(r * 0.45, g * 0.45, b * 0.45),
    rgbToHex(r + (255 - r) * 0.28, g + (255 - g) * 0.28, b + (255 - b) * 0.28),
    rgbToHex(r * 0.75 + 28, g * 0.7 + 20, b * 0.82 + 34),
    rgbToHex(Math.min(255, r + 54), Math.max(0, g - 12), Math.min(255, b + 38)),
  ];
  const unique = Array.from(new Set(candidates));
  const safety = ['#18181B', '#C86D51', '#526A53', '#E5AA62', '#A1A1AA'];
  for (const s of safety) {
    if (unique.length >= 5) break;
    if (!unique.includes(s)) unique.push(s);
  }
  return unique.slice(0, 5);
}

function extractDominantPalette(imageUrl: string, baseHex: string): Promise<string[]> {
  const fallback = buildFallbackPalette(baseHex);

  return new Promise((resolve) => {
    const sameOriginSrc = toCorsCleanProxyUrl(imageUrl);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(fallback), 2600);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const natW = img.naturalWidth || 1080;
        const natH = img.naturalHeight || 1920;
        const ratio = natW / Math.max(1, natH);
        const ch = 48;
        const cw = Math.max(20, Math.min(72, Math.round(ch * ratio)));

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }

        ctx.drawImage(img, 0, 0, cw, ch);
        const data = ctx.getImageData(0, 0, cw, ch).data;

        const buckets = new Map<
          string,
          { count: number; rSum: number; gSum: number; bSum: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const key = `${Math.floor(r / 24)}-${Math.floor(g / 24)}-${Math.floor(b / 24)}`;
          const existing = buckets.get(key);
          if (existing) {
            existing.count += 1;
            existing.rSum += r;
            existing.gSum += g;
            existing.bSum += b;
          } else {
            buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b });
          }
        }

        const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
        const picked: Array<[number, number, number]> = [];
        for (const bucket of sorted) {
          const avg: [number, number, number] = [
            bucket.rSum / bucket.count,
            bucket.gSum / bucket.count,
            bucket.bSum / bucket.count,
          ];
          const tooClose = picked.some(
            ([pr, pg, pb]) =>
              Math.hypot(avg[0] - pr, avg[1] - pg, avg[2] - pb) < 40
          );
          if (!tooClose) picked.push(avg);
          if (picked.length >= 5) break;
        }

        const hexes = picked.map(([r, g, b]) => rgbToHex(r, g, b));
        for (const fb of fallback) {
          if (hexes.length >= 5) break;
          if (!hexes.includes(fb)) hexes.push(fb);
        }
        resolve(hexes.slice(0, 5));
      } catch {
        resolve(fallback);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(fallback);
    };

    img.src = sameOriginSrc;
  });
}

function formatStudioClockAndDate(now: Date): {
  timeText: string;
  dateText: string;
  compactDateText: string;
} {
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const timeText = `${String(hour12).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const dateText = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const compactDateText = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return { timeText, dateText, compactDateText };
}

const HOMESCREEN_GRID_APPS: Array<{
  name: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { name: 'Photos', Icon: ImageIcon },
  { name: 'Camera', Icon: Camera },
  { name: 'Maps', Icon: Compass },
  { name: 'Weather', Icon: CloudSun },
  { name: 'Notes', Icon: FileText },
  { name: 'Calendar', Icon: Calendar },
  { name: 'Clock', Icon: Clock },
  { name: 'Files', Icon: Folder },
  { name: 'Music', Icon: Music },
  { name: 'Mail', Icon: Mail },
  { name: 'Wallet', Icon: Wallet },
  { name: 'Health', Icon: Heart },
  { name: 'Studio', Icon: Sliders },
  { name: 'Saved', Icon: Bookmark },
  { name: 'Browser', Icon: Globe },
  { name: 'Settings', Icon: Settings },
];

const HOMESCREEN_DOCK_APPS: Array<{
  name: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { name: 'Phone', Icon: Phone },
  { name: 'Browser', Icon: Globe },
  { name: 'Messages', Icon: MessageCircle },
  { name: 'Music', Icon: Music },
];

export function LightboxModal({
  pin,
  prevPin = null,
  nextPin = null,
  pinIndex,
  totalPins,
  initialFullscreen = false,
  defaultPreviewMode = 'clean',
  isSelected,
  isFavorite,
  onClose,
  onPrev,
  onNext,
  onToggleSelect,
  onToggleFavorite,
  onDownload,
  onApplyWallpaper,
  onOpenInStudio,
  onDimensionsLoaded,
  collections = [],
  favorites = [],
  allKnownPins = [],
  dailyRotationConfig,
  onUpdateDailyRotation,
  onRotateDailyNow,
  onPreviewRotatedPin,
}: LightboxModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [overlayMode, setOverlayMode] = useState<StudioOverlayMode>(
    defaultPreviewMode === 'home' ? 'homescreen' : 'lockscreen'
  );
  const [panelTab, setPanelTab] = useState<StudioPanelTab>('preview');
  const isOpenNow = Boolean(pin);
  const [prevIsOpen, setPrevIsOpen] = useState<boolean>(isOpenNow);
  const [prevPinIdForMorph, setPrevPinIdForMorph] = useState<string | null>(pin?.id ?? null);
  const [useSharedCardMorph, setUseSharedCardMorph] = useState<boolean>(true);
  const [isFullscreenOpen, setIsFullscreenOpen] = useState<boolean>(initialFullscreen);
  const [openedDirectlyFullscreen, setOpenedDirectlyFullscreen] = useState<boolean>(
    initialFullscreen
  );

  if (isOpenNow !== prevIsOpen) {
    setPrevIsOpen(isOpenNow);
    if (isOpenNow) {
      setIsFullscreenOpen(Boolean(initialFullscreen));
      setOpenedDirectlyFullscreen(Boolean(initialFullscreen));
      setPrevPinIdForMorph(pin?.id ?? null);
      setUseSharedCardMorph(true);
    } else {
      setIsFullscreenOpen(false);
      setOpenedDirectlyFullscreen(false);
      setPrevPinIdForMorph(null);
      setUseSharedCardMorph(true);
    }
  } else if (isOpenNow && (pin?.id ?? null) !== prevPinIdForMorph) {
    setPrevPinIdForMorph(pin?.id ?? null);
    setUseSharedCardMorph(false);
  }

  useEffect(() => {
    if (defaultPreviewMode === 'home') {
      setOverlayMode('homescreen');
    } else if (defaultPreviewMode === 'lock') {
      setOverlayMode('lockscreen');
    }
  }, [defaultPreviewMode]);

  const mappedFullscreenInitialMode: FullscreenOverlayMode = openedDirectlyFullscreen
    ? defaultPreviewMode === 'home'
      ? 'homescreen'
      : defaultPreviewMode === 'lock'
        ? 'lockscreen'
        : 'clean'
    : overlayMode;
  const [isDraggingPeek, setIsDraggingPeek] = useState<boolean>(false);
  const [peekPreset, setPeekPreset] = useState<'clock' | 'split' | 'raw'>('split');
  const [imgSrc, setImgSrc] = useState<string>('');
  const [hiResImgSrc, setHiResImgSrc] = useState<string | null>(null);
  const [hiResVisible, setHiResVisible] = useState<boolean>(false);
  const [isUpgradingHiRes, setIsUpgradingHiRes] = useState<boolean>(false);
  const [isPreviewIntersecting, setIsPreviewIntersecting] = useState<boolean>(false);
  const [previewElement, setPreviewElement] = useState<HTMLDivElement | null>(null);
  const [naturalDims, setNaturalDims] = useState<{ width: number; height: number } | null>(null);
  const [paletteSwatches, setPaletteSwatches] = useState<string[]>([]);
  const [ambientColor, setAmbientColor] = useState<string>('#C86D51');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSavedFlash, setIsSavedFlash] = useState(false);
  const [isUrlCopied, setIsUrlCopied] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  // Video Wallpaper Loop Studio State
  const [localVideoClip, setLocalVideoClip] = useState<{
    url: string;
    file: File;
    name: string;
  } | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(10);
  const [videoCurrentTime, setVideoCurrentTime] = useState<number>(0);
  const [loopStartTime, setLoopStartTime] = useState<number>(0);
  const [loopEndTime, setLoopEndTime] = useState<number>(10);
  const [videoFraming, setVideoFraming] = useState<VideoFramingMode>('cover');
  const [isVideoMuted, setIsVideoMuted] = useState<boolean>(true);
  const [isExportingVideo, setIsExportingVideo] = useState<boolean>(false);

  // Pinch-to-Zoom & Pan state (powered by @use-gesture/react + Motion spring values)
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 4;
  const [zoomDisplay, setZoomDisplay] = useState<number>(1);
  const [isPanningImage, setIsPanningImage] = useState<boolean>(false);
  const zoomScaleRef = useRef<number>(1);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const rawZoom = useMotionValue<number>(1);
  const rawPanX = useMotionValue<number>(0);
  const rawPanY = useMotionValue<number>(0);
  const smoothZoom = useSpring(rawZoom, { stiffness: 320, damping: 32, mass: 0.5 });
  const smoothPanX = useSpring(rawPanX, { stiffness: 360, damping: 36, mass: 0.45 });
  const smoothPanY = useSpring(rawPanY, { stiffness: 360, damping: 36, mass: 0.45 });
  const isZoomed = zoomDisplay > 1.02;

  // Smooth spring-driven Drag-to-Peek animation values (zero React re-renders during drag!)
  const rawPeekPos = useMotionValue<number>(48);
  const smoothPeekPos = useSpring(rawPeekPos, {
    stiffness: 340,
    damping: 33,
    mass: 0.55,
  });
  const rawSideClipPath = useTransform(
    smoothPeekPos,
    (v) => `inset(0 ${(100 - v).toFixed(2)}% 0 0)`
  );
  const overlaySideClipPath = useTransform(
    smoothPeekPos,
    (v) => `inset(0 0 0 ${v.toFixed(2)}%)`
  );
  const dividerLeft = useTransform(smoothPeekPos, (v) => `${v.toFixed(2)}%`);
  const clockPeekOpacity = useTransform(smoothPeekPos, [0, 68, 95], [1, 0.94, 0.22]);
  const clockPeekScale = useTransform(smoothPeekPos, [0, 75, 100], [1, 0.985, 0.955]);
  const clockPeekShiftX = useTransform(smoothPeekPos, [0, 100], [0, 10]);

  const modalStageRef = useRef<HTMLDivElement | null>(null);
  const phoneScreenRef = useRef<HTMLDivElement | null>(null);
  const setPhoneScreenRef = useCallback((node: HTMLDivElement | null) => {
    phoneScreenRef.current = node;
    setPreviewElement(node);
  }, []);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgBlurVideoRef = useRef<HTMLVideoElement | null>(null);
  const isDraggingSliderRef = useRef(false);
  const modalSwipeRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const wasOpenRef = useRef(false);
  const pinRef = useRef<PinItem | null>(pin);
  pinRef.current = pin;
  const toastTimerRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);
  const urlTimerRef = useRef<number | null>(null);

  const pinId = pin?.id ?? null;

  const { timeText, dateText, compactDateText } = useMemo(
    () => formatStudioClockAndDate(now),
    [now]
  );

  const activeVideoSrc = useMemo(() => {
    if (localVideoClip) return localVideoClip.url;
    if (pin?.videoUrl) {
      return toCorsCleanProxyUrl(pin.videoUrl);
    }
    return null;
  }, [localVideoClip, pin?.videoUrl]);

  const isVideoMode = Boolean(activeVideoSrc);

  useEffect(() => {
    if (!pinId) return;
    setNow(new Date());
    const interval = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(interval);
  }, [pinId]);

  const showModalToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  const animatePeekTo = useCallback(
    (pct: number, preset: 'clock' | 'split' | 'raw') => {
      rawPeekPos.set(pct);
      setPeekPreset(preset);
    },
    [rawPeekPos]
  );

  const clampPanToBounds = useCallback((x: number, y: number, scale: number) => {
    const el = phoneScreenRef.current;
    if (!el || scale <= 1.01) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const maxX = Math.max(0, ((scale - 1) * rect.width) / 2);
    const maxY = Math.max(0, ((scale - 1) * rect.height) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }, []);

  const applyZoomAndPan = useCallback(
    (nextScale: number, nextX: number, nextY: number) => {
      const clampedScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextScale));
      if (clampedScale <= 1.01) {
        zoomScaleRef.current = 1;
        rawZoom.set(1);
        rawPanX.set(0);
        rawPanY.set(0);
        setZoomDisplay((prev) => (prev === 1 ? prev : 1));
        return;
      }
      const clampedPan = clampPanToBounds(nextX, nextY, clampedScale);
      zoomScaleRef.current = clampedScale;
      rawZoom.set(clampedScale);
      rawPanX.set(clampedPan.x);
      rawPanY.set(clampedPan.y);
      const rounded = Math.round(clampedScale * 10) / 10;
      setZoomDisplay((prev) => (prev === rounded ? prev : rounded));
    },
    [clampPanToBounds, rawPanX, rawPanY, rawZoom]
  );

  const resetZoom = useCallback(() => {
    applyZoomAndPan(1, 0, 0);
  }, [applyZoomAndPan]);

  const stepZoom = useCallback(
    (delta: number) => {
      const targetScale = Number((zoomScaleRef.current + delta).toFixed(2));
      applyZoomAndPan(targetScale, rawPanX.get(), rawPanY.get());
    },
    [applyZoomAndPan, rawPanX, rawPanY]
  );

  const toggleDoubleTapZoom = useCallback(
    (clientX: number, clientY: number) => {
      if (isVideoMode) return;
      if (zoomScaleRef.current > 1.05) {
        resetZoom();
        return;
      }
      const el = phoneScreenRef.current;
      const targetScale = 2.5;
      if (!el) {
        applyZoomAndPan(targetScale, 0, 0);
        return;
      }
      const rect = el.getBoundingClientRect();
      const offsetX = clientX - (rect.left + rect.width / 2);
      const offsetY = clientY - (rect.top + rect.height / 2);
      applyZoomAndPan(targetScale, -offsetX * (targetScale - 1), -offsetY * (targetScale - 1));
    },
    [applyZoomAndPan, isVideoMode, resetZoom]
  );

  useGesture(
    {
      onPinch: ({ first, last, offset: [scale], origin: [ox, oy], memo }) => {
        if (first) {
          isDraggingSliderRef.current = false;
          setIsDraggingPeek(false);
          const el = phoneScreenRef.current;
          const rect = el?.getBoundingClientRect();
          const cx = rect ? rect.left + rect.width / 2 : ox;
          const cy = rect ? rect.top + rect.height / 2 : oy;
          return {
            startScale: zoomScaleRef.current,
            startX: rawPanX.get(),
            startY: rawPanY.get(),
            originOffsetX: ox - cx,
            originOffsetY: oy - cy,
          };
        }

        const state = memo as
          | {
              startScale: number;
              startX: number;
              startY: number;
              originOffsetX: number;
              originOffsetY: number;
            }
          | undefined;

        if (last && scale < 1.08) {
          resetZoom();
          return state;
        }

        if (state && state.startScale > 0) {
          const ratio = scale / state.startScale;
          const nextX = state.startX * ratio - state.originOffsetX * (ratio - 1);
          const nextY = state.startY * ratio - state.originOffsetY * (ratio - 1);
          applyZoomAndPan(scale, nextX, nextY);
        } else {
          applyZoomAndPan(scale, rawPanX.get(), rawPanY.get());
        }
        return state;
      },
      onDrag: ({ first, last, offset: [ox, oy], pinching, touches }) => {
        if (pinching || touches > 1 || zoomScaleRef.current <= 1.02) {
          if (last) setIsPanningImage(false);
          return;
        }
        if (first) {
          setIsPanningImage(true);
        }
        const clamped = clampPanToBounds(ox, oy, zoomScaleRef.current);
        rawPanX.set(clamped.x);
        rawPanY.set(clamped.y);
        if (last) {
          setIsPanningImage(false);
        }
      },
      onWheel: ({ event, delta: [, dy], ctrlKey }) => {
        if (!ctrlKey && zoomScaleRef.current <= 1.02) return;
        event.preventDefault();
        const step = ctrlKey ? -dy * 0.012 : -dy * 0.0035;
        applyZoomAndPan(zoomScaleRef.current + step, rawPanX.get(), rawPanY.get());
      },
    },
    {
      target: phoneScreenRef,
      enabled: Boolean(pinId && !isVideoMode && !isFullscreenOpen),
      eventOptions: { passive: false },
      pinch: {
        scaleBounds: { min: MIN_ZOOM, max: MAX_ZOOM },
        rubberband: true,
        from: () => [zoomScaleRef.current, 0],
      },
      drag: {
        enabled: Boolean(pinId && !isVideoMode && isZoomed),
        from: () => [rawPanX.get(), rawPanY.get()],
        filterTaps: true,
      },
    }
  );

  // Reset per-pin studio state strictly when pinId changes
  useEffect(() => {
    resetZoom();
    setIsPanningImage(false);
    const activePin = pinRef.current;
    if (!pinId || !activePin) {
      wasOpenRef.current = false;
      if (localVideoClip) {
        URL.revokeObjectURL(localVideoClip.url);
        setLocalVideoClip(null);
      }
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      rawPeekPos.set(48);
      setPeekPreset('split');
    }

    const baseColor = activePin.dominantColor || '#C86D51';
    const syncHit = getDecodedAssetSync(activePin);
    const fastBaseSrc = getFastGridThumbnailUrl(activePin) || activePin.imageUrl;
    setImgSrc(syncHit ? syncHit.url : fastBaseSrc);
    setHiResImgSrc(syncHit ? syncHit.url : null);
    setHiResVisible(Boolean(syncHit));
    setIsUpgradingHiRes(false);
    setNaturalDims(syncHit ? { width: syncHit.width, height: syncHit.height } : null);
    setPaletteSwatches(buildFallbackPalette(baseColor));
    setAmbientColor(baseColor);
    setIsSavedFlash(false);
    setIsUrlCopied(false);
    setVideoDuration(activePin.videoDuration || 10);
    setLoopStartTime(0);
    setLoopEndTime(activePin.videoDuration || 10);
    setVideoCurrentTime(0);
    setIsVideoMuted(true);

    if (localVideoClip) {
      URL.revokeObjectURL(localVideoClip.url);
      setLocalVideoClip(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinId]);

  // Observe preview viewport visibility so 4K decode and heavy tasks run only when intersecting
  useEffect(() => {
    if (!pinId || isFullscreenOpen || isVideoMode || !previewElement) {
      setIsPreviewIntersecting(false);
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      setIsPreviewIntersecting(true);
      return;
    }

    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!active) return;
        const entry = entries[0];
        if (entry) {
          setIsPreviewIntersecting(entry.isIntersecting || entry.intersectionRatio > 0);
        }
      },
      {
        root: null,
        rootMargin: '80px',
        threshold: 0.05,
      }
    );

    observer.observe(previewElement);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [previewElement, pinId, isFullscreenOpen, isVideoMode]);

  // Lazy-load and off-paint decode the full 4K asset once the preview container intersects viewport
  useEffect(() => {
    const activePin = pinRef.current;
    if (!pinId || !activePin || isFullscreenOpen || isVideoMode || !isPreviewIntersecting) {
      return;
    }

    const syncHit = getDecodedAssetSync(activePin);
    if (syncHit) {
      setHiResImgSrc(syncHit.url);
      setNaturalDims((prev) => prev || { width: syncHit.width, height: syncHit.height });
      setHiResVisible(true);
      setIsUpgradingHiRes(false);
      return;
    }

    const controller = new AbortController();
    let rafId = 0;
    setIsUpgradingHiRes(true);

    void decodeWallpaperImage(activePin, controller.signal)
      .then((asset) => {
        if (controller.signal.aborted) return;
        if (asset) {
          setHiResImgSrc(asset.url);
          setNaturalDims({ width: asset.width, height: asset.height });
          if (asset.width !== activePin.width || asset.height !== activePin.height) {
            onDimensionsLoaded?.(activePin.id, asset.width, asset.height);
          }
          rafId = window.requestAnimationFrame(() => {
            if (!controller.signal.aborted) {
              setHiResVisible(true);
            }
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsUpgradingHiRes(false);
        }
      });

    return () => {
      controller.abort();
      if (rafId) window.cancelAnimationFrame(rafId);
      setIsUpgradingHiRes(false);
    };
  }, [pinId, isFullscreenOpen, isVideoMode, isPreviewIntersecting, onDimensionsLoaded]);

  // Idle-prefetch adjacent prev/next pins only after active 4K preview is visible and decoded
  useEffect(() => {
    if (!pinId || isFullscreenOpen || isVideoMode || !isPreviewIntersecting || !hiResVisible) {
      return;
    }
    let cancelled = false;
    const warmAdjacent = () => {
      if (cancelled) return;
      if (nextPin) prefetchWallpaperImage(nextPin);
      if (prevPin) prefetchWallpaperImage(prevPin);
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(warmAdjacent, { timeout: 600 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(warmAdjacent, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [pinId, isFullscreenOpen, isVideoMode, isPreviewIntersecting, hiResVisible, nextPin, prevPin]);

  // Extract dominant palette ONLY when the preview stage is intersecting and settled
  useEffect(() => {
    const activePin = pinRef.current;
    if (!pinId || !activePin || isFullscreenOpen || !isPreviewIntersecting) return;
    let cancelled = false;
    const baseColor = activePin.dominantColor || '#C86D51';
    const sampleUrl = activePin.fallbackUrl || activePin.imageUrl;
    const timer = window.setTimeout(() => {
      void extractDominantPalette(sampleUrl, baseColor).then((swatches) => {
        if (!cancelled) {
          setPaletteSwatches(swatches);
          if (swatches[0]) {
            setAmbientColor(swatches[0]);
          }
        }
      });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pinId, isFullscreenOpen, isPreviewIntersecting]);

  // Seamless Video Loop Trimmer enforcement via requestAnimationFrame
  useEffect(() => {
    if (!isVideoMode) return;
    let rafId = 0;

    const tick = () => {
      const vid = videoRef.current;
      if (vid && !vid.paused && videoDuration > 0) {
        const cur = vid.currentTime;
        const safeEnd = Math.max(loopStartTime + 0.5, Math.min(loopEndTime, videoDuration));
        if (cur >= safeEnd - 0.04 || cur < loopStartTime - 0.05) {
          vid.currentTime = loopStartTime;
          if (bgBlurVideoRef.current) {
            bgBlurVideoRef.current.currentTime = loopStartTime;
          }
        }
        setVideoCurrentTime(vid.currentTime);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isVideoMode, loopStartTime, loopEndTime, videoDuration]);

  // Keyboard navigation & Escape close
  useEffect(() => {
    if (!pin || isFullscreenOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && totalPins > 1) {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight' && totalPins > 1) {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pin, isFullscreenOpen, totalPins, onClose, onPrev, onNext]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      if (urlTimerRef.current) window.clearTimeout(urlTimerRef.current);
    };
  }, []);

  const displayWidth = naturalDims?.width || pin?.width || 1080;
  const displayHeight = naturalDims?.height || pin?.height || 1920;
  const resTier = getTrueResolutionTier(displayWidth, displayHeight);
  const aspectRatioLabel = useMemo(
    () => formatAspectRatioLabel(displayWidth, displayHeight),
    [displayWidth, displayHeight]
  );

  const cleanHeadline = useMemo(
    () => (localVideoClip ? localVideoClip.name : pin ? formatCleanHeadline(pin.title) : ''),
    [pin, localVideoClip]
  );

  const originalPinUrl = pin
    ? pin.sourceUrl && pin.sourceUrl.startsWith('https://www.pinterest.com/pin/')
      ? pin.sourceUrl
      : `https://www.pinterest.com/pin/${pin.id}/`
    : '';

  const updateSliderFromClientX = useCallback(
    (clientX: number) => {
      const el = phoneScreenRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      rawPeekPos.set(pct);
    },
    [rawPeekPos]
  );

  const handleSliderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isVideoMode) return;
    if ((e.target as HTMLElement).closest('button')) return;

    // Detect quick double-tap / double-click on the preview to toggle 2.5x inspection zoom
    const nowMs = Date.now();
    const prevTap = lastTapRef.current;
    const tapDist = Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y);
    if (e.isPrimary && nowMs - prevTap.time < 300 && tapDist < 28) {
      lastTapRef.current = { time: 0, x: 0, y: 0 };
      e.stopPropagation();
      toggleDoubleTapZoom(e.clientX, e.clientY);
      return;
    }
    if (e.isPrimary) {
      lastTapRef.current = { time: nowMs, x: e.clientX, y: e.clientY };
    }

    // When zoomed in or using secondary touch finger (pinch), yield completely to @use-gesture/react
    if (zoomScaleRef.current > 1.02 || !e.isPrimary) {
      isDraggingSliderRef.current = false;
      setIsDraggingPeek(false);
      return;
    }

    e.stopPropagation();
    isDraggingSliderRef.current = true;
    setIsDraggingPeek(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture
    }
    updateSliderFromClientX(e.clientX);
  };

  const handleSliderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isVideoMode || zoomScaleRef.current > 1.02 || !isDraggingSliderRef.current) return;
    updateSliderFromClientX(e.clientX);
  };

  const handleSliderPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSliderRef.current) return;
    isDraggingSliderRef.current = false;
    setIsDraggingPeek(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    // Gentle magnetic snap at edges for effortless full-lockscreen or full-raw peek
    const current = rawPeekPos.get();
    if (current < 8) {
      animatePeekTo(0, 'clock');
    } else if (current > 92) {
      animatePeekTo(100, 'raw');
    } else {
      setPeekPreset('split');
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (!pin) return;
    const nw = e.currentTarget.naturalWidth;
    const nh = e.currentTarget.naturalHeight;
    if (nw > 0 && nh > 0) {
      const currentArea = naturalDims ? naturalDims.width * naturalDims.height : 0;
      const loadedArea = nw * nh;
      if (loadedArea >= currentArea) {
        setNaturalDims({ width: nw, height: nh });
        if (
          loadedArea >= (pin.width || 0) * (pin.height || 0) &&
          (nw !== pin.width || nh !== pin.height)
        ) {
          onDimensionsLoaded?.(pin.id, nw, nh);
        }
      }
    }
  };

  const handleImageError = () => {
    if (!pin) return;
    if (imgSrc !== pin.fallbackUrl && pin.fallbackUrl) {
      setImgSrc(pin.fallbackUrl);
    } else if (
      !imgSrc.startsWith('/api/download') &&
      (pin.fallbackUrl || pin.imageUrl).startsWith('https://')
    ) {
      const target = pin.fallbackUrl || pin.imageUrl;
      setImgSrc(`/api/download?url=${encodeURIComponent(target)}&inline=1`);
    }
  };

  const handleCopyHex = async (hex: string) => {
    const upper = hex.toUpperCase();
    setAmbientColor(upper);
    try {
      await navigator.clipboard.writeText(upper);
    } catch {
      // Fallback toast still confirms selected hex
    }
    showModalToast(`Copied ${upper}`);
  };

  const handleDownloadWallpaper = async () => {
    if (!pin || isDownloading) return;
    setIsDownloading(true);
    try {
      await onDownload(
        {
          ...pin,
          width: displayWidth,
          height: displayHeight,
        },
        pinIndex,
        0
      );
      setIsSavedFlash(true);
      showModalToast(`Saved ${resTier} wallpaper`);
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => {
        setIsSavedFlash(false);
      }, 2200);
    } finally {
      setIsDownloading(false);
    }
  };

  // Fullscreen launch & shared-element morph flags are synced synchronously during render above.

  // Proactively pre-warm screen-fitted wallpaper file ONLY when intersecting and high-res settled
  useEffect(() => {
    if (!pin || isVideoMode || isFullscreenOpen || !isPreviewIntersecting || !hiResVisible) return;
    const spec = getDeviceScreenSpec();
    const timer = window.setTimeout(() => {
      void prepareScreenFittedWallpaperFile(pin, {
        dimPercent: 0,
        outputWidth: spec.width,
        outputHeight: spec.height,
      }).catch(() => {});
    }, 360);
    return () => window.clearTimeout(timer);
  }, [pin, isVideoMode, isFullscreenOpen, isPreviewIntersecting, hiResVisible]);

  const handleUploadLocalVideo = (file: File) => {
    if (localVideoClip) {
      URL.revokeObjectURL(localVideoClip.url);
    }
    const url = URL.createObjectURL(file);
    setLocalVideoClip({
      url,
      file,
      name: file.name.replace(/\.[^.]+$/, '') || 'Local Video Loop',
    });
    setOverlayMode('lockscreen');
    setIsVideoMuted(true);
    showModalToast('Video loaded into Loop Studio');
  };

  const handleExportVideoWallpaper = async () => {
    if (!activeVideoSrc || isExportingVideo) return;
    setIsExportingVideo(true);
    try {
      let blob: Blob;
      let ext = 'mp4';
      let mime = 'video/mp4';

      if (localVideoClip) {
        blob = localVideoClip.file;
        mime = localVideoClip.file.type || 'video/mp4';
        ext = mime.includes('webm') ? 'webm' : 'mp4';
      } else {
        const res = await fetch(activeVideoSrc);
        if (!res.ok) throw new Error('Video fetch failed');
        blob = await res.blob();
        mime = blob.type || 'video/mp4';
        ext = mime.includes('webm') ? 'webm' : 'mp4';
      }

      const filename = `pingrab-loop-${slugifyQuery(cleanHeadline)}-${loopStartTime.toFixed(1)}s-${loopEndTime.toFixed(1)}s.${ext}`;
      const videoFile = new File([blob], filename, { type: mime });

      let sharedViaSheet = false;
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function'
      ) {
        try {
          if (navigator.canShare({ files: [videoFile] })) {
            await navigator.share({
              files: [videoFile],
              title: `${cleanHeadline} — PinGrab Video Wallpaper`,
              text: `Muted loop (${loopStartTime.toFixed(1)}s – ${loopEndTime.toFixed(1)}s)`,
            });
            sharedViaSheet = true;
            showModalToast('Handed off to mobile share sheet');
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            setIsExportingVideo(false);
            return;
          }
        }
      }

      if (!sharedViaSheet) {
        triggerBlobDownload(blob, filename);
        showModalToast(`Video loop saved (${ext.toUpperCase()})`);
      }

      if (pin) {
        recordDownloadHistory(
          pin,
          filename,
          `Video Loop ${loopStartTime.toFixed(1)}–${loopEndTime.toFixed(1)}s`
        );
      }
    } catch {
      showModalToast('Unable to export video wallpaper');
    } finally {
      setIsExportingVideo(false);
    }
  };

  const handleCopyImageUrl = async () => {
    if (!pin) return;
    const targetUrl = pin.videoUrl || pin.imageUrl || pin.fallbackUrl;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setIsUrlCopied(true);
      showModalToast(pin.videoUrl ? 'Video URL copied' : 'Image URL copied');
      if (urlTimerRef.current) window.clearTimeout(urlTimerRef.current);
      urlTimerRef.current = window.setTimeout(() => {
        setIsUrlCopied(false);
      }, 2000);
    } catch {
      showModalToast('Unable to copy URL');
    }
  };

  const handleModalPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      isFullscreenOpen ||
      isDraggingSliderRef.current ||
      zoomScaleRef.current > 1.02 ||
      (e.target as HTMLElement).closest('button, input, select, a, aside, [data-peek-slider="true"]')
    ) {
      return;
    }
    modalSwipeRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  };

  const handleModalPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = modalSwipeRef.current;
    modalSwipeRef.current = null;
    if (
      !start ||
      isFullscreenOpen ||
      isDraggingSliderRef.current ||
      zoomScaleRef.current > 1.02
    ) {
      return;
    }

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const elapsed = Date.now() - start.time;

    if (dy > 90 && dy > Math.abs(dx) * 1.3 && elapsed < 1000) {
      onClose();
      return;
    }

    if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.25 && elapsed < 1000 && totalPins > 1) {
      if (dx < 0) onNext();
      else onPrev();
    }
  };

  return (
    <>
      <AnimatePresence>
        {pin && !isFullscreenOpen && (
          <motion.div
            key="studio-peel-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Wallpaper Studio Preview: ${cleanHeadline}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={onClose}
            onPointerDown={handleModalPointerDown}
            onPointerUp={handleModalPointerUp}
            onPointerCancel={() => {
              modalSwipeRef.current = null;
            }}
            className="fixed inset-0 z-50 flex h-[100dvh] w-screen items-center justify-center overflow-y-auto overflow-x-hidden bg-black/82 backdrop-blur-md py-4 text-white overscroll-contain"
          >
          {/* Ambient Frosted Glass Color Aura */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 transition-all duration-700"
            style={{
              background: `radial-gradient(circle at 34% 48%, ${hexToRgba(ambientColor, 0.28)} 0%, transparent 56%), radial-gradient(circle at 72% 44%, ${hexToRgba(ambientColor, 0.16)} 0%, transparent 52%)`,
            }}
          />

          {/* Top-Right Frosted Glass Close (X) Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Close wallpaper studio"
            className="fixed top-4 right-4 z-[60] flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.11] text-white/95 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_12px_32px_rgba(0,0,0,0.45)] transition-all duration-200 hover:bg-white/[0.20] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          {/* Frosted Glass Gallery Prev/Next Controls */}
          {totalPins > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPrev();
                }}
                aria-label="Previous wallpaper"
                className="fixed left-4 top-1/2 z-[55] hidden -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-white/[0.10] text-white/90 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_32px_rgba(0,0,0,0.45)] transition-all duration-200 hover:bg-white/[0.18] active:scale-95 sm:flex cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNext();
                }}
                aria-label="Next wallpaper"
                className="fixed right-4 top-1/2 z-[55] hidden -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-white/[0.10] text-white/90 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_32px_rgba(0,0,0,0.45)] transition-all duration-200 hover:bg-white/[0.18] active:scale-95 sm:flex cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}

          {/* Floating Glass Toast */}
          <AnimatePresence>
            {toastMessage && (
              <motion.div
                initial={{ opacity: 0, y: -14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.96 }}
                transition={{ duration: 0.16 }}
                role="status"
                className="pointer-events-none fixed top-5 left-1/2 z-[70] -translate-x-1/2 inline-flex items-center gap-2 rounded-full bg-white/92 px-4 py-1.5 text-xs font-semibold text-zinc-950 backdrop-blur-xl shadow-2xl"
              >
                <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                <span>{toastMessage}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Two-Column Glass-Morphism Studio Stage */}
          <motion.div
            ref={modalStageRef}
            key="studio-stage"
            initial={useSharedCardMorph ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 mx-auto my-auto flex w-full max-w-4xl flex-col items-center justify-center gap-4 px-4 sm:gap-6 md:flex-row md:gap-9"
          >
            {/* COLUMN 1: FRAMELESS GLASS PREVIEW STAGE WITH SPRING DRAG-TO-PEEK */}
            <div className="flex flex-col items-center gap-2.5 shrink-0">
              <div className="aspect-[9/19.5] h-[48dvh] max-h-[78vh] w-auto rounded-[36px] bg-white/[0.06] p-1.5 backdrop-blur-2xl shadow-[0_36px_100px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.24)] sm:h-[56dvh] md:h-[76vh]">
                <motion.div
                  ref={setPhoneScreenRef}
                  data-peek-slider="true"
                  data-studio-peel-id={pin.id}
                  layoutId={
                    !prefersReducedMotion && (useSharedCardMorph || !openedDirectlyFullscreen)
                      ? `pin-shared-media-${pin.id}`
                      : undefined
                  }
                  transition={{
                    layout: {
                      type: 'spring',
                      stiffness: 330,
                      damping: 32,
                      mass: 0.85,
                    },
                  }}
                  role={isVideoMode ? 'region' : 'slider'}
                  tabIndex={0}
                  aria-label={
                    isVideoMode
                      ? 'Video Wallpaper Loop Preview'
                      : 'Drag to peek between raw wallpaper and live lockscreen clock overlay'
                  }
                  aria-valuemin={isVideoMode ? undefined : 0}
                  aria-valuemax={isVideoMode ? undefined : 100}
                  onPointerDown={handleSliderPointerDown}
                  onPointerMove={handleSliderPointerMove}
                  onPointerUp={handleSliderPointerEnd}
                  onPointerCancel={handleSliderPointerEnd}
                  onKeyDown={(e) => {
                    if (isVideoMode) return;
                    if (e.key === '+' || e.key === '=') {
                      e.preventDefault();
                      e.stopPropagation();
                      stepZoom(0.5);
                    } else if (e.key === '-') {
                      e.preventDefault();
                      e.stopPropagation();
                      stepZoom(-0.5);
                    } else if (e.key === '0') {
                      e.preventDefault();
                      e.stopPropagation();
                      resetZoom();
                    } else if (e.key === 'ArrowLeft' && !isZoomed) {
                      e.stopPropagation();
                      rawPeekPos.set(Math.max(0, rawPeekPos.get() - 8));
                    } else if (e.key === 'ArrowRight' && !isZoomed) {
                      e.stopPropagation();
                      rawPeekPos.set(Math.min(100, rawPeekPos.get() + 8));
                    }
                  }}
                  style={{
                    containerType: 'inline-size',
                    borderRadius: 30,
                    backgroundColor: pin.dominantColor || '#000000',
                  }}
                  className={`relative h-full w-full select-none overflow-hidden rounded-[30px] bg-black touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                    isVideoMode
                      ? 'cursor-default'
                      : isZoomed
                        ? isPanningImage
                          ? 'cursor-grabbing'
                          : 'cursor-grab'
                        : 'cursor-ew-resize'
                  }`}
                >
                  {/* Floating Glass 'Quick Info' Pill (Resolution + Ratio) */}
                  <div
                    aria-label={`Quick info: ${resTier}, ${displayWidth} by ${displayHeight}, ratio ${aspectRatioLabel}`}
                    className="pointer-events-none absolute top-3 left-3 z-40 inline-flex items-center gap-1.5 rounded-full bg-black/42 px-2.5 py-1 text-[10px] font-medium text-white/95 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_18px_rgba(0,0,0,0.35)] tabular-nums"
                  >
                    {isUpgradingHiRes && !isVideoMode && (
                      <Loader2
                        className="h-2.5 w-2.5 animate-spin text-white/90 shrink-0"
                        aria-label="Loading 4K image"
                      />
                    )}
                    <span className="font-mono font-bold text-white">
                      {isVideoMode ? 'LOOP' : resTier}
                    </span>
                    <span aria-hidden="true" className="text-white/40">
                      ·
                    </span>
                    <span className="font-mono text-white/85">
                      {displayWidth}×{displayHeight}
                    </span>
                    <span aria-hidden="true" className="text-white/40">
                      ·
                    </span>
                    <span className="font-mono text-white/80">{aspectRatioLabel}</span>
                  </div>

                  {/* One-Tap Expand to Edge-to-Edge Full-Screen Glass Preview */}
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setUseSharedCardMorph(true);
                      setIsFullscreenOpen(true);
                    }}
                    aria-label="Open full screen wallpaper preview"
                    title="Full Screen Preview"
                    className="absolute top-3 right-3 z-40 flex h-7 w-7 items-center justify-center rounded-full bg-black/42 text-white/95 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_18px_rgba(0,0,0,0.35)] transition-all hover:bg-white/25 active:scale-95 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  {isVideoMode && activeVideoSrc ? (
                    /* VIDEO WALLPAPER LOOP PLAYER */
                    <>
                      {videoFraming === 'contain' && (
                        <video
                          ref={bgBlurVideoRef}
                          src={activeVideoSrc}
                          poster={hiResImgSrc || imgSrc || pin.imageUrl}
                          playsInline
                          autoPlay
                          loop
                          muted
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-0 h-full w-full scale-110 object-cover blur-2xl opacity-75"
                        />
                      )}

                      <video
                        ref={videoRef}
                        src={activeVideoSrc}
                        poster={hiResImgSrc || imgSrc || pin.imageUrl}
                        playsInline
                        autoPlay
                        loop
                        muted={isVideoMuted}
                        onLoadedMetadata={(e) => {
                          const dur = e.currentTarget.duration;
                          if (Number.isFinite(dur) && dur > 0) {
                            setVideoDuration(dur);
                            setLoopStartTime(0);
                            setLoopEndTime(dur);
                          }
                        }}
                        onTimeUpdate={(e) => {
                          const cur = e.currentTarget.currentTime;
                          const safeEnd = Math.max(
                            loopStartTime + 0.5,
                            Math.min(loopEndTime, videoDuration)
                          );
                          if (cur >= safeEnd - 0.04 || cur < loopStartTime - 0.05) {
                            e.currentTarget.currentTime = loopStartTime;
                          }
                          setVideoCurrentTime(e.currentTarget.currentTime);
                        }}
                        className={`absolute inset-0 z-10 h-full w-full ${
                          videoFraming === 'cover' ? 'object-cover' : 'object-contain'
                        }`}
                      />

                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-[15] bg-gradient-to-b from-black/40 via-transparent to-black/40"
                      />

                      {overlayMode === 'lockscreen' ? (
                        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between px-3 pt-12 pb-3 text-white md:px-4 md:pt-14 md:pb-4">
                          <OversizedClock
                            timeText={timeText}
                            dateText={dateText}
                            compactDateText={compactDateText}
                            tintColor="#FFFFFF"
                            clockStyle="magazine"
                            modalContainerRef={modalStageRef}
                          />
                          <div className="flex flex-col items-center gap-2.5">
                            <div className="flex w-full items-center justify-between px-1.5">
                              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.14] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] md:h-9 md:w-9">
                                <Flashlight className="h-3.5 w-3.5 text-white md:h-4 md:w-4" />
                              </span>
                              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.14] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] md:h-9 md:w-9">
                                <Camera className="h-3.5 w-3.5 text-white md:h-4 md:w-4" />
                              </span>
                            </div>
                            <div className="h-1 w-16 rounded-full bg-white/80 md:w-24" />
                          </div>
                        </div>
                      ) : (
                        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between px-2.5 pt-12 pb-2.5 text-white md:px-3 md:pt-14 md:pb-3">
                          <div className="grid grid-cols-4 gap-x-1.5 gap-y-2 md:gap-x-2.5">
                            {HOMESCREEN_GRID_APPS.slice(0, 12).map((app) => {
                              const IconComp = app.Icon;
                              return (
                                <div key={app.name} className="flex flex-col items-center gap-0.5">
                                  <span className="flex aspect-square w-full max-w-[32px] items-center justify-center rounded-[10px] bg-white/[0.15] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] sm:max-w-[36px] md:max-w-[40px] md:rounded-[12px]">
                                    <IconComp className="h-3.5 w-3.5 text-white md:h-[17px] md:w-[17px]" />
                                  </span>
                                  <span className="max-w-full truncate text-[7px] font-medium text-white/90 md:text-[8.5px]">
                                    {app.name}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                          <div className="flex flex-col items-center gap-1.5">
                            <div className="grid w-full grid-cols-4 gap-1.5 rounded-[16px] bg-white/[0.14] p-1.5 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] md:gap-2 md:p-2">
                              {HOMESCREEN_DOCK_APPS.map((dockApp) => {
                                const DockIcon = dockApp.Icon;
                                return (
                                  <div
                                    key={dockApp.name}
                                    className="flex items-center justify-center"
                                  >
                                    <span className="flex aspect-square w-full max-w-[32px] items-center justify-center rounded-[10px] bg-white/[0.16] backdrop-blur-xl sm:max-w-[36px] md:max-w-[40px] md:rounded-[12px]">
                                      <DockIcon className="h-3.5 w-3.5 text-white md:h-[17px] md:w-[17px]" />
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                            <div className="h-1 w-16 rounded-full bg-white/80 md:w-24" />
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    /* SMOOTH SPRING DRAG-TO-PEEK + PINCH-TO-ZOOM & PAN HIGH-RES VIEW */
                    <>
                      {/* LEFT SIDE: RAW UNOBSTRUCTED WALLPAPER (Pinch-to-Zoom & Pan enabled) */}
                      <motion.div
                        style={{
                          scale: smoothZoom,
                          x: smoothPanX,
                          y: smoothPanY,
                        }}
                        className="pointer-events-none absolute inset-0 origin-center will-change-transform"
                      >
                        <img
                          src={imgSrc || pin.fallbackUrl || pin.imageUrl}
                          alt={cleanHeadline}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          onLoad={handleImageLoad}
                          onError={handleImageError}
                          className="h-full w-full object-cover"
                        />
                        {hiResImgSrc && hiResImgSrc !== (imgSrc || pin.fallbackUrl || pin.imageUrl) && (
                          <img
                            src={hiResImgSrc}
                            alt={cleanHeadline}
                            referrerPolicy="no-referrer"
                            decoding="async"
                            draggable={false}
                            onLoad={handleImageLoad}
                            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
                              hiResVisible ? 'opacity-100' : 'opacity-0'
                            }`}
                          />
                        )}
                      </motion.div>

                      {/* Subtle Raw Indicator clipped to Left Side (hidden while zoomed in) */}
                      <motion.div
                        aria-hidden="true"
                        style={{ clipPath: rawSideClipPath }}
                        className={`pointer-events-none absolute inset-0 z-10 will-change-[clip-path] transition-opacity duration-200 ${
                          isZoomed ? 'opacity-0' : 'opacity-100'
                        }`}
                      >
                        <span className="absolute bottom-3 left-3 rounded-full bg-black/45 px-2.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wide text-white/90 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                          Original
                        </span>
                      </motion.div>

                      {/* RIGHT SIDE: SMOOTH SPRING-CLIPPED LOCKSCREEN / HOMESCREEN OVERLAY (fades out while inspecting zoomed pixels) */}
                      <motion.div
                        aria-hidden="true"
                        style={{
                          clipPath: overlaySideClipPath,
                          containerType: 'inline-size',
                        }}
                        className={`pointer-events-none absolute inset-0 z-10 overflow-hidden will-change-[clip-path] transition-opacity duration-200 ${
                          isZoomed ? 'opacity-0' : 'opacity-100'
                        }`}
                      >
                        <img
                          src={imgSrc || pin.fallbackUrl || pin.imageUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                        {hiResImgSrc && hiResImgSrc !== (imgSrc || pin.fallbackUrl || pin.imageUrl) && (
                          <img
                            src={hiResImgSrc}
                            alt=""
                            referrerPolicy="no-referrer"
                            decoding="async"
                            draggable={false}
                            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
                              hiResVisible ? 'opacity-100' : 'opacity-0'
                            }`}
                          />
                        )}

                        <div className="absolute inset-0 bg-gradient-to-b from-black/46 via-black/10 to-black/42" />

                        <div className="absolute inset-x-0 top-11 z-20 flex items-center justify-between px-4 text-[9px] font-medium text-white/85 md:text-[10px]">
                          <span className="tabular-nums">{timeText}</span>
                          <div className="flex items-center gap-1">
                            <Wifi className="h-2.5 w-2.5 md:h-3 md:w-3" />
                            <BatteryFull className="h-3 w-3 md:h-3.5 md:w-3.5" />
                          </div>
                        </div>

                        {overlayMode === 'lockscreen' ? (
                          <div className="absolute inset-0 z-10 flex flex-col justify-between px-3 pt-16 pb-3 text-white md:px-4 md:pt-18 md:pb-4">
                            {/* Smooth spring-choreographed Lockscreen Clock */}
                            <motion.div
                              style={{
                                opacity: clockPeekOpacity,
                                scale: clockPeekScale,
                                x: clockPeekShiftX,
                              }}
                              className="will-change-transform"
                            >
                              <OversizedClock
                                timeText={timeText}
                                dateText={dateText}
                                compactDateText={compactDateText}
                                tintColor="#FFFFFF"
                                clockStyle="magazine"
                                modalContainerRef={modalStageRef}
                              />
                            </motion.div>

                            <div className="flex flex-col items-center gap-2.5">
                              <div className="w-full rounded-2xl bg-white/[0.12] px-3 py-2 text-left backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_8px_24px_rgba(0,0,0,0.28)]">
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md bg-white/20 text-white">
                                      <Sparkles className="h-2.5 w-2.5" />
                                    </span>
                                    <span className="truncate text-[10px] font-semibold text-white">
                                      PinGrab Preview
                                    </span>
                                  </div>
                                  <span className="shrink-0 text-[8.5px] text-white/70">now</span>
                                </div>
                                <p className="mt-0.5 truncate text-[9px] text-white/85">
                                  Drag smoothly to peek clock contrast
                                </p>
                              </div>

                              <div className="flex w-full items-center justify-between px-1.5">
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.14] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] md:h-9 md:w-9">
                                  <Flashlight className="h-3.5 w-3.5 text-white md:h-4 md:w-4" />
                                </span>
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.14] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] md:h-9 md:w-9">
                                  <Camera className="h-3.5 w-3.5 text-white md:h-4 md:w-4" />
                                </span>
                              </div>
                              <div className="h-1 w-16 rounded-full bg-white/80 md:w-24" />
                            </div>
                          </div>
                        ) : (
                          <div className="absolute inset-0 z-10 flex flex-col justify-between px-2.5 pt-16 pb-2.5 text-white md:px-3 md:pt-18 md:pb-3">
                            <div className="space-y-2">
                              <div className="flex items-center justify-between rounded-2xl bg-white/[0.13] px-3 py-2 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_8px_22px_rgba(0,0,0,0.24)]">
                                <div>
                                  <p className="text-[8.5px] font-medium text-white/80">
                                    {compactDateText}
                                  </p>
                                  <p className="font-display text-base font-bold leading-tight tabular-nums md:text-lg">
                                    22°
                                  </p>
                                </div>
                                <div className="flex flex-col items-end text-right">
                                  <CloudSun className="h-4 w-4 text-white/90" />
                                  <span className="text-[8px] font-medium text-white/85">
                                    Clear
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-4 gap-x-1.5 gap-y-1.5 md:gap-x-2.5 md:gap-y-2">
                                {HOMESCREEN_GRID_APPS.map((app) => {
                                  const IconComp = app.Icon;
                                  return (
                                    <div
                                      key={app.name}
                                      className="flex flex-col items-center gap-0.5"
                                    >
                                      <span className="flex aspect-square w-full max-w-[30px] items-center justify-center rounded-[10px] bg-white/[0.15] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_6px_14px_rgba(0,0,0,0.24)] sm:max-w-[34px] md:max-w-[40px] md:rounded-[12px]">
                                        <IconComp className="h-3 w-3 text-white/95 sm:h-3.5 sm:w-3.5 md:h-[17px] md:w-[17px]" />
                                      </span>
                                      <span className="max-w-full truncate text-[7px] font-medium text-white/90 [text-shadow:0_1px_3px_rgba(0,0,0,0.85)] md:text-[8.5px]">
                                        {app.name}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="flex flex-col items-center gap-1.5">
                              <div className="grid w-full grid-cols-4 gap-1.5 rounded-[16px] bg-white/[0.13] p-1.5 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_20px_rgba(0,0,0,0.28)] md:gap-2 md:rounded-[18px] md:p-2">
                                {HOMESCREEN_DOCK_APPS.map((dockApp) => {
                                  const DockIcon = dockApp.Icon;
                                  return (
                                    <div
                                      key={dockApp.name}
                                      className="flex items-center justify-center"
                                    >
                                      <span className="flex aspect-square w-full max-w-[30px] items-center justify-center rounded-[10px] bg-white/[0.16] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] sm:max-w-[34px] md:max-w-[40px] md:rounded-[12px]">
                                        <DockIcon className="h-3 w-3 text-white/95 sm:h-3.5 sm:w-3.5 md:h-[17px] md:w-[17px]" />
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                              <div className="h-1 w-16 rounded-full bg-white/80 md:w-24" />
                            </div>
                          </div>
                        )}
                      </motion.div>

                      {/* LUMINOUS GLASS DRAG-TO-PEEK DIVIDER & SPRING HANDLE (hidden while zoomed in) */}
                      <motion.div
                        aria-hidden="true"
                        style={{ left: dividerLeft }}
                        className={`pointer-events-none absolute inset-y-0 z-20 -translate-x-1/2 flex items-center justify-center will-change-[left] transition-opacity duration-200 ${
                          isZoomed ? 'opacity-0' : 'opacity-100'
                        }`}
                      >
                        <div
                          className={`h-full w-px transition-all duration-150 ${
                            isDraggingPeek
                              ? 'bg-white shadow-[0_0_14px_rgba(255,255,255,0.75)]'
                              : 'bg-white/75 shadow-[0_0_10px_rgba(0,0,0,0.55)]'
                          }`}
                        />
                        <motion.div
                          animate={{
                            scale: isDraggingPeek ? 1.14 : 1,
                          }}
                          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                          className={`absolute flex h-10 w-6 items-center justify-center rounded-full backdrop-blur-2xl transition-colors ${
                            isDraggingPeek
                              ? 'bg-white/30 text-white shadow-[0_0_24px_rgba(255,255,255,0.35),inset_0_1px_0_rgba(255,255,255,0.45)]'
                              : 'bg-black/45 text-white shadow-[0_8px_22px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.3)]'
                          }`}
                        >
                          <ChevronLeft className="h-3 w-3 -mr-1" />
                          <ChevronRight className="h-3 w-3 -ml-1" />
                        </motion.div>
                      </motion.div>

                      {/* Floating Zoom HUD Pill when inspecting high-res details */}
                      <AnimatePresence>
                        {isZoomed && (
                          <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 8 }}
                            transition={{ duration: 0.16 }}
                            className="absolute inset-x-3 bottom-3 z-40 flex items-center justify-between gap-2"
                          >
                            <span className="pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[10px] font-semibold text-white/95 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] tabular-nums">
                              <span>{zoomDisplay.toFixed(1)}×</span>
                              <span aria-hidden="true" className="text-white/40">
                                ·
                              </span>
                              <span className="font-sans text-[9.5px] text-white/80">
                                Drag to pan
                              </span>
                            </span>
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                resetZoom();
                              }}
                              aria-label="Reset zoom to 1x"
                              className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold text-zinc-950 shadow-md transition-transform hover:bg-white active:scale-95 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>Reset</span>
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </>
                  )}
                </motion.div>
              </div>

              {/* Quick Spring-Animated Peek Preset Strip + Pinch/Zoom Controls */}
              {!isVideoMode && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <div className="inline-flex items-center gap-0.5 rounded-full bg-white/[0.08] p-1 text-[11px] font-medium backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_10px_28px_rgba(0,0,0,0.38)]">
                    {(
                      [
                        { id: 'clock', label: overlayMode === 'lockscreen' ? 'Full Clock' : 'Full Home', pct: 0 },
                        { id: 'split', label: 'Drag Peek', pct: 48 },
                        { id: 'raw', label: 'Raw Image', pct: 100 },
                      ] as const
                    ).map((item) => {
                      const active = !isZoomed && peekPreset === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (isZoomed) resetZoom();
                            animatePeekTo(item.pct, item.id);
                          }}
                          className={`rounded-full px-3 py-1 transition-all duration-150 cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-white/[0.20] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                              : 'text-white/65 hover:text-white'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Compact Pinch/Zoom Toolbar */}
                  <div className="inline-flex items-center gap-0.5 rounded-full bg-white/[0.08] p-1 text-[11px] font-medium backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_10px_28px_rgba(0,0,0,0.38)]">
                    <button
                      type="button"
                      onClick={() => stepZoom(-0.5)}
                      disabled={zoomDisplay <= MIN_ZOOM}
                      aria-label="Zoom out"
                      title="Zoom out"
                      className="flex h-6.5 w-6.5 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/[0.14] hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-default"
                    >
                      <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={resetZoom}
                      aria-label="Reset zoom"
                      title="Click to reset zoom (pinch or double-tap preview)"
                      className="min-w-[38px] rounded-full px-1.5 py-0.5 text-center font-mono text-[10.5px] font-semibold text-white/90 tabular-nums transition-colors hover:bg-white/[0.14] cursor-pointer"
                    >
                      {zoomDisplay.toFixed(1)}×
                    </button>
                    <button
                      type="button"
                      onClick={() => stepZoom(0.5)}
                      disabled={zoomDisplay >= MAX_ZOOM}
                      aria-label="Zoom in"
                      title="Zoom in"
                      className="flex h-6.5 w-6.5 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/[0.14] hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-default"
                    >
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* COLUMN 2: FROSTED GLASS-MORPHISM CONTROL PANEL (NO STATIC OPAQUE BORDERS) */}
            <motion.aside
              initial={prefersReducedMotion ? false : { opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.22,
                delay: prefersReducedMotion ? 0 : 0.05,
                ease: [0.16, 1, 0.3, 1],
              }}
              aria-label="Wallpaper studio controls"
              className="w-full max-w-[360px] max-h-[44dvh] md:max-h-[82vh] overflow-y-auto space-y-4 rounded-[28px] bg-white/[0.08] p-5 text-white backdrop-blur-2xl shadow-[0_32px_90px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.22)]"
            >
              {/* Top Studio Panel Switcher: Preview | Daily Auto-Rotate */}
              {dailyRotationConfig && onUpdateDailyRotation && onRotateDailyNow && (
                <div
                  role="tablist"
                  aria-label="Studio panel section"
                  className="grid grid-cols-2 gap-1 rounded-full bg-black/28 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === 'preview'}
                    onClick={() => setPanelTab('preview')}
                    className={`inline-flex h-8.5 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      panelTab === 'preview'
                        ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === 'daily'}
                    onClick={() => setPanelTab('daily')}
                    className={`inline-flex h-8.5 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      panelTab === 'daily'
                        ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Daily Rotate</span>
                  </button>
                </div>
              )}

              {panelTab === 'daily' &&
              dailyRotationConfig &&
              onUpdateDailyRotation &&
              onRotateDailyNow ? (
                <div className="rounded-2xl bg-black/25 p-3">
                  <DailyRotationPanel
                    config={dailyRotationConfig}
                    favorites={favorites}
                    collections={collections}
                    extraKnownPins={allKnownPins}
                    onUpdateConfig={onUpdateDailyRotation}
                    onRotateNow={() => {
                      const rotated = onRotateDailyNow();
                      if (rotated) {
                        showModalToast(`Rotated to “${formatCleanHeadline(rotated.title)}”`);
                        onPreviewRotatedPin?.(rotated);
                      } else {
                        showModalToast('No eligible wallpapers in selected pool');
                      }
                    }}
                    onPreviewPin={(p) => {
                      onPreviewRotatedPin?.(p);
                      setPanelTab('preview');
                    }}
                    compact
                  />
                </div>
              ) : (
                <>
                  {/* Header: Clean Unboxed Title + Resolution / Ratio Metadata */}
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="line-clamp-2 font-display text-base font-bold leading-snug tracking-tight text-white">
                        {cleanHeadline}
                      </h2>
                      <button
                        type="button"
                        onClick={() =>
                          onToggleFavorite({
                            ...pin,
                            width: displayWidth,
                            height: displayHeight,
                          })
                        }
                        aria-label={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
                        title={isFavorite ? 'Saved to favorites' : 'Save to favorites'}
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full backdrop-blur-xl transition-all duration-200 active:scale-95 cursor-pointer ${
                          isFavorite
                            ? 'bg-rose-500/85 text-white shadow-[0_8px_20px_rgba(244,63,94,0.35)]'
                            : 'bg-white/[0.12] text-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:bg-white/[0.20]'
                        }`}
                      >
                        <Heart
                          className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-white/70 tabular-nums">
                      <span className="font-mono font-semibold text-white/95">
                        {isVideoMode ? `Video ${videoDuration.toFixed(1)}s` : `${resTier} UHD`}
                      </span>
                      <span aria-hidden="true" className="text-white/35">
                        ·
                      </span>
                      <span className="font-mono">
                        {displayWidth}×{displayHeight}
                      </span>
                      <span aria-hidden="true" className="text-white/35">
                        ·
                      </span>
                      <span className="font-mono">{aspectRatioLabel}</span>
                      <span aria-hidden="true" className="text-white/35">
                        ·
                      </span>
                      <a
                        href={originalPinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-white/85 underline decoration-white/30 underline-offset-2 transition-colors hover:text-white"
                      >
                        <span>Source</span>
                        <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  {/* Overlay Mode Switcher (Lockscreen | Homescreen) + Local Video Loop Trigger */}
                  <div className="space-y-2.5">
                    <div
                      role="tablist"
                      aria-label="Preview overlay mode"
                      className="grid grid-cols-2 gap-1 rounded-full bg-black/28 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={overlayMode === 'lockscreen'}
                        onClick={() => {
                          setOverlayMode('lockscreen');
                          if (rawPeekPos.get() > 88) animatePeekTo(48, 'split');
                        }}
                        className={`inline-flex h-8.5 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-all duration-200 active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                          overlayMode === 'lockscreen'
                            ? 'bg-white text-zinc-950 shadow-sm'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Lockscreen</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={overlayMode === 'homescreen'}
                        onClick={() => {
                          setOverlayMode('homescreen');
                          if (rawPeekPos.get() > 88) animatePeekTo(48, 'split');
                        }}
                        className={`inline-flex h-8.5 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-all duration-200 active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                          overlayMode === 'homescreen'
                            ? 'bg-white text-zinc-950 shadow-sm'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Homescreen</span>
                      </button>
                    </div>

                    {!isVideoMode ? (
                      <label
                        title="Open local MP4/WebM in Video Wallpaper Loop Studio"
                        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-white/[0.09] px-3 text-xs font-medium text-white/90 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all hover:bg-white/[0.15] active:scale-[0.98] cursor-pointer"
                      >
                        <Film className="h-3.5 w-3.5 text-white/80" aria-hidden="true" />
                        <span>Load Local Video Loop</span>
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadLocalVideo(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    ) : (
                      localVideoClip && (
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(localVideoClip.url);
                            setLocalVideoClip(null);
                          }}
                          className="inline-flex h-7.5 items-center gap-1.5 rounded-full bg-white/[0.10] px-3 text-[11px] font-medium text-white/85 hover:bg-white/[0.18] cursor-pointer"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                          <span>Return to Photo</span>
                        </button>
                      )
                    )}
                  </div>

                  {/* Video Wallpaper Loop Studio Controls */}
                  {isVideoMode && (
                    <div className="rounded-2xl bg-black/28 p-3">
                      <VideoLoopControls
                        duration={videoDuration}
                        currentTime={videoCurrentTime}
                        startTime={loopStartTime}
                        endTime={loopEndTime}
                        framing={videoFraming}
                        isMuted={isVideoMuted}
                        isExporting={isExportingVideo}
                        onChangeStartTime={(v) => {
                          setLoopStartTime(v);
                          if (videoRef.current) videoRef.current.currentTime = v;
                        }}
                        onChangeEndTime={(v) => setLoopEndTime(v)}
                        onChangeFraming={setVideoFraming}
                        onToggleMute={() => setIsVideoMuted((m) => !m)}
                        onExportVideo={() => void handleExportVideoWallpaper()}
                        onUploadLocalVideo={handleUploadLocalVideo}
                      />
                    </div>
                  )}

                  {/* 1-Click Dominant Palette HEX Swatches */}
                  {!isVideoMode && (
                    <div className="space-y-2.5 pt-0.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white/90">Palette Swatches</span>
                        <span className="font-mono text-[11px] text-white/65 tabular-nums">
                          {ambientColor.toUpperCase()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        {paletteSwatches.slice(0, 5).map((hex) => {
                          const isActiveAmbient =
                            ambientColor.toUpperCase() === hex.toUpperCase();
                          return (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => void handleCopyHex(hex)}
                              title={`Copy ${hex}`}
                              aria-label={`Copy ${hex} and tint ambient glass`}
                              style={{ backgroundColor: hex }}
                              className={`h-8 w-8 rounded-full shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_6px_16px_rgba(0,0,0,0.35)] transition-all duration-200 hover:scale-108 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white md:h-9 md:w-9 cursor-pointer ${
                                isActiveAmbient ? 'scale-108 ring-2 ring-white/90 ring-offset-2 ring-offset-black/40' : ''
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Primary & Secondary Glass Action Buttons */}
                  <div className="space-y-2 pt-1">
                    {!isVideoMode && (
                      <>
                        {/* Primary Download 4K CTA */}
                        <button
                          type="button"
                          onClick={() => void handleDownloadWallpaper()}
                          disabled={isDownloading}
                          className={`flex h-11 w-full items-center justify-center gap-2 rounded-full px-4 text-xs font-bold shadow-[0_12px_32px_rgba(0,0,0,0.45)] transition-all duration-200 active:scale-[0.98] disabled:opacity-65 whitespace-nowrap cursor-pointer ${
                            isSavedFlash
                              ? 'bg-emerald-400 text-zinc-950'
                              : 'bg-white text-zinc-950 hover:bg-zinc-100'
                          }`}
                        >
                          {isDownloading ? (
                            <>
                              <Loader2
                                className="h-4 w-4 animate-spin shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">Saving…</span>
                            </>
                          ) : isSavedFlash ? (
                            <>
                              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span className="truncate">Saved</span>
                            </>
                          ) : (
                            <>
                              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span className="truncate">Download 4K</span>
                            </>
                          )}
                        </button>

                        {/* Full-Screen Preview */}
                        <button
                          type="button"
                          onClick={() => {
                            setUseSharedCardMorph(true);
                            setIsFullscreenOpen(true);
                          }}
                          className="flex h-9.5 w-full items-center justify-center gap-1.5 rounded-full bg-white/[0.14] px-3 text-xs font-semibold text-white backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition-all duration-200 hover:bg-white/[0.22] active:scale-[0.98] whitespace-nowrap cursor-pointer"
                        >
                          <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">Full Screen Preview</span>
                        </button>
                      </>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleSelect(pin.id);
                          showModalToast(
                            isSelected ? 'Removed from Batch ZIP' : 'Added to Batch ZIP'
                          );
                        }}
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-medium backdrop-blur-xl transition-all duration-200 active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-400/90 text-zinc-950 font-semibold'
                            : 'bg-white/[0.08] text-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-white/[0.15] hover:text-white'
                        }`}
                      >
                        {isSelected ? (
                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {isSelected ? 'In Batch ZIP' : 'Batch ZIP'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyImageUrl()}
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-medium backdrop-blur-xl transition-all duration-200 active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                          isUrlCopied
                            ? 'bg-emerald-400/90 text-zinc-950 font-semibold'
                            : 'bg-white/[0.08] text-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-white/[0.15] hover:text-white'
                        }`}
                      >
                        {isUrlCopied ? (
                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {isUrlCopied ? 'Copied' : 'Copy URL'}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </motion.aside>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>

      {/* Edge-to-Edge Glass-Morphism Full-Screen Wallpaper Preview */}
      <FullscreenWallpaperPreview
        isOpen={Boolean(pin && isFullscreenOpen)}
        pin={pin}
        prevPin={prevPin}
        nextPin={nextPin}
        pinIndex={pinIndex}
        totalPins={totalPins}
        isFavorite={isFavorite}
        initialOverlayMode={mappedFullscreenInitialMode}
        enableBackHandler={!openedDirectlyFullscreen}
        useSharedMorph={useSharedCardMorph}
        onClose={() => {
          if (openedDirectlyFullscreen) {
            setIsFullscreenOpen(false);
            onClose();
          } else {
            setIsFullscreenOpen(false);
          }
        }}
        onPrev={onPrev}
        onNext={onNext}
        onToggleFavorite={onToggleFavorite}
        onOpenStudio={(targetPin) => {
          setIsFullscreenOpen(false);
          if (onOpenInStudio) {
            onOpenInStudio(targetPin);
          } else {
            setUseSharedCardMorph(true);
            setOpenedDirectlyFullscreen(false);
          }
        }}
        onApplyWallpaper={(targetPin) => {
          onApplyWallpaper?.(targetPin);
        }}
      />
    </>
  );
}
