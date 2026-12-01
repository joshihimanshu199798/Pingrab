import React, { useCallback, useRef, useState } from 'react';

interface Material3SliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  formatValue: (val: number) => string;
  onChange: (val: number) => void;
  onReset?: () => void;
  accentTone?: 'primary' | 'sage' | 'amber';
}

/**
 * Sleek Material 3 / Lightroom-style Pro Slider:
 * - Single-line inline label + unboxed tabular numeric readout
 * - Slim 3px track with active accent fill & non-colliding bipolar center dot
 * - Smooth 16px circular scrubber thumb with tactile drag halo
 * - Instant onInput updates and double-tap-to-reset
 */
export function Material3Slider({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  formatValue,
  onChange,
  onReset,
  accentTone = 'primary',
}: Material3SliderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [justReset, setJustReset] = useState(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const suppressInputUntilRef = useRef<number>(0);
  const resetFlashTimerRef = useRef<number | null>(null);

  const range = Math.max(0.0001, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / range) * 100));
  const defaultPct = Math.max(0, Math.min(100, ((defaultValue - min) / range) * 100));
  const isModified = Math.abs(value - defaultValue) > step * 0.25;
  const isBipolar = min < defaultValue && max > defaultValue;
  const distFromCenterPct = Math.abs(pct - defaultPct);

  // Align circular 16px scrubber thumb center cleanly inside track edges (8px radius inset)
  const thumbCenterCss = `calc(8px + (100% - 16px) * ${(pct / 100).toFixed(4)})`;
  const zeroCenterCss = `calc(8px + (100% - 16px) * ${(defaultPct / 100).toFixed(4)})`;

  const fillStartPct = isBipolar ? Math.min(pct, defaultPct) : 0;
  const fillEndPct = isBipolar ? Math.max(pct, defaultPct) : pct;
  const showFill = isBipolar ? distFromCenterPct >= 0.45 : pct > 0.25;

  const triggerReset = useCallback(() => {
    suppressInputUntilRef.current = Date.now() + 140;
    if (onReset) {
      onReset();
    } else {
      onChange(defaultValue);
    }
    setJustReset(true);
    if (resetFlashTimerRef.current) {
      window.clearTimeout(resetFlashTimerRef.current);
    }
    resetFlashTimerRef.current = window.setTimeout(() => setJustReset(false), 520);
  }, [defaultValue, onChange, onReset]);

  const handleSliderInput = useCallback(
    (nextVal: number) => {
      if (Date.now() < suppressInputUntilRef.current) return;
      if (Math.abs(nextVal - value) < step * 0.05) return;
      onChange(nextVal);
    },
    [onChange, step, value]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const now = Date.now();
    const prev = lastTapRef.current;
    if (
      prev &&
      now - prev.time < 340 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 26
    ) {
      lastTapRef.current = null;
      e.preventDefault();
      setIsDragging(false);
      triggerReset();
      return;
    }
    setIsDragging(true);
    lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
  };

  const activeFillBg =
    accentTone === 'sage'
      ? 'bg-[var(--pg-sage)]'
      : accentTone === 'amber'
        ? 'bg-[var(--pg-amber)]'
        : 'bg-[var(--pg-primary)]';

  const activeTextColor =
    accentTone === 'sage'
      ? 'text-[var(--pg-sage)]'
      : accentTone === 'amber'
        ? 'text-[var(--pg-amber)]'
        : 'text-[var(--pg-primary)]';

  return (
    <div
      className="group select-none py-0.5"
      onDoubleClick={(e) => {
        e.preventDefault();
        triggerReset();
      }}
    >
      {/* Inline Label + Tabular Value Readout on one clean line */}
      <div className="mb-0.5 flex items-baseline justify-between gap-2">
        <label
          htmlFor={id}
          className="truncate text-[11.5px] font-medium tracking-tight text-[var(--pg-ink)] cursor-pointer"
        >
          {label}
        </label>

        <button
          type="button"
          onClick={() => {
            if (isModified) triggerReset();
          }}
          title={
            isModified ? `Tap or double-tap to reset ${label}` : `${label} at default`
          }
          aria-label={
            isModified
              ? `${label} ${formatValue(value)}. Click or double-tap to reset.`
              : `${label} ${formatValue(value)}`
          }
          className={`shrink-0 font-mono text-[11.5px] font-semibold tabular-nums transition-colors duration-150 ${
            justReset
              ? 'text-[var(--pg-sage)]'
              : isModified
                ? `${activeTextColor} cursor-pointer hover:opacity-80`
                : 'text-[var(--pg-muted)] cursor-default'
          }`}
        >
          {justReset ? 'Reset' : formatValue(value)}
        </button>
      </div>

      {/* Slim 3px Material 3 Track + Smooth Circular Scrubber Thumb (36px touch area) */}
      <div className="relative flex h-8 w-full items-center touch-pan-y">
        {/* 3px Inactive Track */}
        <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-[var(--pg-ink)]/14">
          {/* Active Accent Fill */}
          {showFill && (
            <div
              className={`absolute top-0 bottom-0 rounded-full ${activeFillBg}`}
              style={{
                left: `calc(8px + (100% - 16px) * ${(fillStartPct / 100).toFixed(4)} - ${
                  !isBipolar ? '8px' : '0px'
                })`,
                width: `calc((100% - 16px) * ${((fillEndPct - fillStartPct) / 100).toFixed(4)} + ${
                  !isBipolar ? '8px' : '0px'
                })`,
              }}
            />
          )}

          {/* Subtle Center Zero-Point Dot for Bipolar Sliders */}
          {isBipolar && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--pg-ink)]/45 transition-opacity duration-150 ${
                distFromCenterPct < 6 ? 'opacity-0' : 'opacity-100'
              }`}
              style={{ left: zeroCenterCss }}
            />
          )}
        </div>

        {/* Circular Scrubber Thumb */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 z-[2] -translate-x-1/2 -translate-y-1/2"
          style={{ left: thumbCenterCss }}
        >
          {isDragging && (
            <span
              className={`absolute top-1/2 left-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-20 ${activeFillBg}`}
            />
          )}
          <span
            className={`relative block h-4 w-4 rounded-full ring-2 ring-[var(--pg-surface)] shadow-sm transition-transform duration-100 ${activeFillBg} ${
              isDragging ? 'scale-125' : 'group-hover:scale-110'
            }`}
          />
        </div>

        {/* Accessible Range Input Overlay */}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onInput={(e) => handleSliderInput(Number((e.target as HTMLInputElement).value))}
          onChange={(e) => handleSliderInput(Number(e.target.value))}
          onPointerDown={handlePointerDown}
          onPointerUp={() => setIsDragging(false)}
          onPointerCancel={() => setIsDragging(false)}
          onBlur={() => setIsDragging(false)}
          aria-valuetext={formatValue(value)}
          className="absolute inset-0 z-[3] h-full w-full cursor-pointer opacity-0 focus-visible:outline-none"
        />
      </div>
    </div>
  );
}
