import React from 'react';
import {
  BatteryCharging,
  Film,
  Loader2,
  Maximize2,
  Minimize2,
  Share2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';

export type VideoFramingMode = 'cover' | 'contain';

interface VideoLoopControlsProps {
  duration: number;
  currentTime: number;
  startTime: number;
  endTime: number;
  framing: VideoFramingMode;
  isMuted: boolean;
  isExporting: boolean;
  onChangeStartTime: (val: number) => void;
  onChangeEndTime: (val: number) => void;
  onChangeFraming: (mode: VideoFramingMode) => void;
  onToggleMute: () => void;
  onExportVideo: () => void;
  onUploadLocalVideo?: (file: File) => void;
}

function formatSeconds(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function VideoLoopControls({
  duration,
  currentTime,
  startTime,
  endTime,
  framing,
  isMuted,
  isExporting,
  onChangeStartTime,
  onChangeEndTime,
  onChangeFraming,
  onToggleMute,
  onExportVideo,
  onUploadLocalVideo,
}: VideoLoopControlsProps) {
  const safeDuration = Math.max(1, duration || 10);
  const clampedStart = Math.max(0, Math.min(startTime, safeDuration - 0.5));
  const clampedEnd = Math.max(clampedStart + 0.5, Math.min(endTime || safeDuration, safeDuration));
  const startPct = (clampedStart / safeDuration) * 100;
  const endPct = (clampedEnd / safeDuration) * 100;
  const playheadPct = Math.max(
    startPct,
    Math.min(endPct, (Math.max(clampedStart, currentTime) / safeDuration) * 100)
  );
  const loopLength = Math.max(0.5, clampedEnd - clampedStart);

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/75 p-3">
      {/* Header + Battery-Safe Badge */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[var(--pg-ink)]">
          <Film className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
          <span>Video Loop Studio</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pg-sage)]/18 px-2 py-0.5 text-[10px] font-bold text-[var(--pg-sage)]">
          <BatteryCharging className="h-3 w-3" aria-hidden="true" />
          <span>Battery-Safe Muted Export</span>
        </span>
      </div>

      {/* Dual-Handle Loop Trimmer */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between font-mono text-[10px] font-semibold text-[var(--pg-muted)] tabular-nums">
          <span>In {formatSeconds(clampedStart)}</span>
          <span className="text-[var(--pg-ink)] font-bold">
            Loop {loopLength.toFixed(1)}s
          </span>
          <span>Out {formatSeconds(clampedEnd)}</span>
        </div>

        {/* Visual Trim Track with Dual Sliders */}
        <div className="relative h-7 flex items-center select-none">
          {/* Base Track */}
          <div className="h-2 w-full rounded-full bg-[var(--pg-border)]/70 overflow-hidden relative">
            {/* Active Loop Window */}
            <div
              className="absolute inset-y-0 rounded-full bg-[var(--pg-sage)]"
              style={{
                left: `${startPct}%`,
                width: `${Math.max(2, endPct - startPct)}%`,
              }}
            />
            {/* Live Playhead */}
            <div
              className="absolute inset-y-0 w-0.5 bg-white shadow"
              style={{ left: `${playheadPct}%` }}
            />
          </div>

          {/* Start Handle Input */}
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.1}
            value={clampedStart}
            aria-label="Loop start time"
            onChange={(e) => {
              const next = parseFloat(e.target.value);
              onChangeStartTime(Math.min(next, clampedEnd - 0.5));
            }}
            className="pointer-events-none absolute inset-0 h-full w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[var(--pg-sage)] [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:cursor-ew-resize [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[var(--pg-sage)] [&::-moz-range-thumb]:cursor-ew-resize"
          />

          {/* End Handle Input */}
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.1}
            value={clampedEnd}
            aria-label="Loop end time"
            onChange={(e) => {
              const next = parseFloat(e.target.value);
              onChangeEndTime(Math.max(next, clampedStart + 0.5));
            }}
            className="pointer-events-none absolute inset-0 h-full w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[var(--pg-primary)] [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:cursor-ew-resize [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[var(--pg-primary)] [&::-moz-range-thumb]:cursor-ew-resize"
          />
        </div>
      </div>

      {/* Framing & Audio Preview Controls */}
      <div className="flex items-center gap-1.5">
        <div
          role="group"
          aria-label="Video framing mode"
          className="grid flex-1 grid-cols-2 gap-1 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] p-0.5"
        >
          <button
            type="button"
            onClick={() => onChangeFraming('cover')}
            className={`inline-flex h-7 items-center justify-center gap-1 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
              framing === 'cover'
                ? 'bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-sm'
                : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
            }`}
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            <span>Fill Screen</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeFraming('contain')}
            className={`inline-flex h-7 items-center justify-center gap-1 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
              framing === 'contain'
                ? 'bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-sm'
                : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
            }`}
          >
            <Minimize2 className="h-3 w-3" aria-hidden="true" />
            <span>Fit Full Frame</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute video preview' : 'Mute video preview'}
          title={isMuted ? 'Unmute preview audio' : 'Mute preview audio'}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--pg-border)] transition-all active:scale-95 cursor-pointer ${
            isMuted
              ? 'bg-[var(--pg-surface)] text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
              : 'bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] border-transparent'
          }`}
        >
          {isMuted ? (
            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {onUploadLocalVideo && (
          <label
            title="Load local MP4/WebM video clip"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)] transition-all active:scale-95 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadLocalVideo(f);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>

      {/* Export / Set Video Wallpaper Button (Web Share API -> Fallback Download) */}
      <button
        type="button"
        onClick={onExportVideo}
        disabled={isExporting}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[var(--pg-primary)] px-4 text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] disabled:opacity-65 cursor-pointer"
      >
        {isExporting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Preparing Video Wallpaper…</span>
          </>
        ) : (
          <>
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export / Set Video Wallpaper</span>
          </>
        )}
      </button>
    </div>
  );
}
