import { applyOledCrushToImageData } from './amoledMeterService';

export type QuickAspectPreset = 'original' | '9:16' | '9:19.5' | '9:21';

export interface QuickRemixOptions {
  blurPx?: number; // 0..24
  dimPercent?: number; // 0..70
  vignettePercent?: number; // 0..70
  grainPercent?: number; // 0..50
  aspectPreset?: QuickAspectPreset;
  oledCrush?: boolean;
}

/**
 * Lightweight inline SVG noise pattern for instant GPU-composited film grain preview overlays.
 */
export const FILM_GRAIN_OVERLAY_DATA_URL = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='0.9'/%3E%3C/svg%3E")`;

let cachedGrainCanvas: HTMLCanvasElement | null = null;

/**
 * Reusable cached grain tile canvas for fast HTML5 Canvas baking during export.
 */
export function getSharedGrainTileCanvas(): HTMLCanvasElement {
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const ctx = tile.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(160, 160);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  cachedGrainCanvas = tile;
  return tile;
}

/**
 * Composites a subtle bottom-up progressive gradient blur onto a target 2D canvas
 * using offscreen canvas compositing (`destination-in` alpha gradient masking +
 * subtle bottom readability tint) to improve system icon legibility on home screens.
 */
export function compositeDockFrostMask(
  targetCtx: CanvasRenderingContext2D,
  sourceDrawable: HTMLCanvasElement | HTMLImageElement,
  targetW: number,
  targetH: number,
  options?: {
    /** Fraction of total canvas height spanned by the bottom-up frost fade (default 0.28) */
    heightRatio?: number;
    /** Optional framing geometry when compositing directly from an uncropped source image */
    sourceFrame?: {
      dx: number;
      dy: number;
      dw: number;
      dh: number;
      baseFilter?: string;
    };
    /** If true, clears targetCtx before drawing only the masked bottom-up frost layer (for live overlay canvas) */
    overlayOnly?: boolean;
  }
): void {
  if (typeof document === 'undefined' || targetW <= 0 || targetH <= 0) return;

  const heightRatio = Math.max(0.16, Math.min(0.45, options?.heightRatio ?? 0.28));
  const maskH = Math.max(24, Math.round(targetH * heightRatio));
  const maskY = targetH - maskH;
  const blurPx = Math.max(9, Math.round(Math.min(targetW, targetH) * 0.025));
  const pad = blurPx * 2;

  // Step 1: Render an overscanned blurred pass of the bottom wallpaper region into an offscreen buffer
  const blurBuffer = document.createElement('canvas');
  blurBuffer.width = targetW + pad * 2;
  blurBuffer.height = maskH + pad * 2;
  const blurCtx = blurBuffer.getContext('2d');
  if (!blurCtx) return;

  // Slight overscan prevents transparent edge bleed along left, right, and bottom canvas borders
  const edgeOverscan = 1 + (pad * 1.15) / Math.max(1, Math.min(targetW, targetH));
  const baseFilter =
    options?.sourceFrame?.baseFilter && options.sourceFrame.baseFilter !== 'none'
      ? `${options.sourceFrame.baseFilter} `
      : '';

  blurCtx.save();
  blurCtx.filter = `${baseFilter}blur(${blurPx}px) saturate(118%) brightness(92%)`;

  if (options?.sourceFrame) {
    const { dx, dy, dw, dh } = options.sourceFrame;
    const cx = dx + dw / 2;
    const cy = dy + dh / 2;
    const scaledW = dw * edgeOverscan;
    const scaledH = dh * edgeOverscan;
    blurCtx.drawImage(
      sourceDrawable,
      pad + (cx - scaledW / 2),
      pad - maskY + (cy - scaledH / 2),
      scaledW,
      scaledH
    );
  } else {
    const scaledW = targetW * edgeOverscan;
    const scaledH = targetH * edgeOverscan;
    const ox = (targetW - scaledW) / 2;
    const oy = (targetH - scaledH) / 2;
    blurCtx.drawImage(sourceDrawable, pad + ox, pad - maskY + oy, scaledW, scaledH);
  }
  blurCtx.restore();

  // Step 2: Feather the blurred strip bottom-up using Canvas `destination-in` compositing
  const maskedLayer = document.createElement('canvas');
  maskedLayer.width = targetW;
  maskedLayer.height = maskH;
  const maskCtx = maskedLayer.getContext('2d');
  if (!maskCtx) return;

  maskCtx.drawImage(blurBuffer, pad, pad, targetW, maskH, 0, 0, targetW, maskH);

  maskCtx.globalCompositeOperation = 'destination-in';
  const alphaMask = maskCtx.createLinearGradient(0, 0, 0, maskH);
  alphaMask.addColorStop(0, 'rgba(0, 0, 0, 0)');
  alphaMask.addColorStop(0.24, 'rgba(0, 0, 0, 0.16)');
  alphaMask.addColorStop(0.54, 'rgba(0, 0, 0, 0.68)');
  alphaMask.addColorStop(0.8, 'rgba(0, 0, 0, 0.94)');
  alphaMask.addColorStop(1, 'rgba(0, 0, 0, 1)');
  maskCtx.fillStyle = alphaMask;
  maskCtx.fillRect(0, 0, targetW, maskH);

  // Step 3: Composite the feathered gradient blur + subtle legibility frost onto the target canvas
  targetCtx.save();
  if (options?.overlayOnly) {
    targetCtx.clearRect(0, 0, targetW, targetH);
  }
  targetCtx.globalCompositeOperation = 'source-over';
  targetCtx.drawImage(maskedLayer, 0, maskY);

  // Subtle bottom-up dark readability scrim so white system dock labels & icons stay crisp
  const legibilityScrim = targetCtx.createLinearGradient(0, maskY, 0, targetH);
  legibilityScrim.addColorStop(0, 'rgba(8, 10, 14, 0)');
  legibilityScrim.addColorStop(0.45, 'rgba(8, 10, 14, 0.12)');
  legibilityScrim.addColorStop(0.82, 'rgba(8, 10, 14, 0.28)');
  legibilityScrim.addColorStop(1, 'rgba(6, 8, 12, 0.42)');
  targetCtx.fillStyle = legibilityScrim;
  targetCtx.fillRect(0, maskY, targetW, maskH);

  // Whisper-soft luminous frost sheen over the bottom dock zone for frosted glass depth
  const frostSheen = targetCtx.createLinearGradient(0, maskY, 0, targetH);
  frostSheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
  frostSheen.addColorStop(0.65, 'rgba(255, 255, 255, 0.05)');
  frostSheen.addColorStop(1, 'rgba(255, 255, 255, 0.09)');
  targetCtx.fillStyle = frostSheen;
  targetCtx.fillRect(0, maskY, targetW, maskH);
  targetCtx.restore();
}

export function getAspectPresetRatio(preset?: QuickAspectPreset): number | null {
  if (!preset || preset === 'original') return null;
  if (preset === '9:16') return 9 / 16;
  if (preset === '9:19.5') return 9 / 19.5;
  if (preset === '9:21') return 9 / 21;
  return null;
}

export function computeBakedDimensions(
  srcW: number,
  srcH: number,
  preset?: QuickAspectPreset
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(srcW || 1080));
  const safeH = Math.max(1, Math.round(srcH || 1920));
  const targetRatio = getAspectPresetRatio(preset);
  if (!targetRatio) return { width: safeW, height: safeH };

  const longEdge = Math.max(safeW, safeH);
  const height = Math.round(longEdge);
  const width = Math.max(1, Math.round(height * targetRatio));
  return { width, height };
}

export function hasActiveQuickRemix(options?: QuickRemixOptions): boolean {
  if (!options) return false;
  return Boolean(
    (options.blurPx && options.blurPx > 0) ||
      (options.dimPercent && options.dimPercent > 0) ||
      (options.vignettePercent && options.vignettePercent > 0) ||
      (options.grainPercent && options.grainPercent > 0) ||
      (options.aspectPreset && options.aspectPreset !== 'original') ||
      options.oledCrush
  );
}

/**
 * Bakes Gaussian blur (0-24px), dark dim overlay (0-70%), radial vignette (0-70%),
 * subtle film grain, aspect ratio center-crop (9:16 / 9:19.5 / 9:21), and 1-Tap OLED Crush
 * onto an HTML5 <canvas> for crisp client-side export.
 */
export async function bakeRemixedBlob(
  blob: Blob,
  options: QuickRemixOptions
): Promise<{ blob: Blob; width: number; height: number }> {
  if (typeof document === 'undefined') {
    return { blob, width: 1080, height: 1920 };
  }

  const blurPx = Math.max(0, Math.min(24, options.blurPx ?? 0));
  const dimPercent = Math.max(0, Math.min(70, options.dimPercent ?? 0));
  const vignettePercent = Math.max(0, Math.min(70, options.vignettePercent ?? 0));
  const grainPercent = Math.max(0, Math.min(50, options.grainPercent ?? 0));
  const aspectPreset = options.aspectPreset ?? 'original';
  const oledCrush = Boolean(options.oledCrush);

  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode wallpaper for remix baking'));
      el.src = bitmapUrl;
    });

    const srcW = img.naturalWidth || 1080;
    const srcH = img.naturalHeight || 1920;
    const { width: rawOutW, height: rawOutH } = computeBakedDimensions(srcW, srcH, aspectPreset);

    // Cap baked canvas edge at 3840px for fast, reliable browser canvas allocation
    const maxEdge = 3840;
    const longest = Math.max(rawOutW, rawOutH);
    const scale = longest > maxEdge ? maxEdge / longest : 1;
    const outW = Math.max(1, Math.round(rawOutW * scale));
    const outH = Math.max(1, Math.round(rawOutH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d', { willReadFrequently: oledCrush });
    if (!ctx) {
      return { blob, width: srcW, height: srcH };
    }

    // Center-cover crop calculation
    const targetRatio = outW / outH;
    const srcRatio = srcW / srcH;
    let drawW = outW;
    let drawH = outH;
    if (srcRatio > targetRatio) {
      drawH = outH;
      drawW = outH * srcRatio;
    } else {
      drawW = outW;
      drawH = outW / srcRatio;
    }

    ctx.save();
    if (blurPx > 0) {
      // Scale blur proportionally from preview viewport width (~400px) to full output width
      const scaledBlur = Math.max(1, Math.round((blurPx / 400) * outW));
      ctx.filter = `blur(${scaledBlur}px)`;
      // Slight overscan prevents translucent feathered edges around frame border
      const overscan = 1 + Math.min(0.14, blurPx * 0.005);
      drawW *= overscan;
      drawH *= overscan;
    }
    ctx.drawImage(img, (outW - drawW) / 2, (outH - drawH) / 2, drawW, drawH);
    ctx.restore();

    // Radial Vignette (0-70%)
    if (vignettePercent > 0) {
      ctx.save();
      const radius = Math.max(outW, outH) * 0.72;
      const grad = ctx.createRadialGradient(
        outW / 2,
        outH / 2,
        radius * 0.24,
        outW / 2,
        outH / 2,
        radius
      );
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, `rgba(0, 0, 0, ${Math.min(0.88, (vignettePercent / 100) * 1.15)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);
      ctx.restore();
    }

    // Dark Dim Overlay (0-70%)
    if (dimPercent > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${dimPercent / 100})`;
      ctx.fillRect(0, 0, outW, outH);
      ctx.restore();
    }

    // Subtle Organic Film Grain
    if (grainPercent > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.24, grainPercent / 210);
      ctx.globalCompositeOperation = 'overlay';
      const pattern = ctx.createPattern(getSharedGrainTileCanvas(), 'repeat');
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, outW, outH);
      }
      ctx.restore();
    }

    // 1-Tap OLED Crush toward pure #000000
    if (oledCrush) {
      try {
        const frame = ctx.getImageData(0, 0, outW, outH);
        applyOledCrushToImageData(frame, 1);
        ctx.putImageData(frame, 0, 0);
      } catch {
        // Ignore if pixel read unavailable
      }
    }

    const mimeType = blob.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const rendered = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mimeType, mimeType === 'image/jpeg' ? 0.95 : undefined)
    );
    return {
      blob: rendered || blob,
      width: outW,
      height: outH,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
