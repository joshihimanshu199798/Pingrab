import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CloudSun, Lock } from 'lucide-react';

export type LockscreenClockStyle =
  | 'magazine'
  | 'adaptive'
  | 'bold'
  | 'minimal'
  | 'editorial'
  | 'outline';

export type ModalWidthTier = 'mobile' | 'tablet' | 'desktop';

export interface ResponsiveClockMetrics {
  modalWidth: number;
  screenWidth: number;
  tier: ModalWidthTier;
  useCompactDate: boolean;
  clockClassName: string;
  dateClassName: string;
  lockIconClassName: string;
  weatherIconClassName: string;
  haloClassName: string;
}

interface UseResponsiveClockOptions {
  modalContainerRef?: React.RefObject<HTMLElement | null>;
  screenContainerRef?: React.RefObject<HTMLElement | null>;
}

function getInitialModalWidth(): number {
  if (typeof window === 'undefined') return 390;
  return window.innerWidth;
}

function resolveModalTier(modalWidth: number): ModalWidthTier {
  if (modalWidth < 640) return 'mobile';
  if (modalWidth < 1024) return 'tablet';
  return 'desktop';
}

/**
 * Lightweight responsive sizing hook backed by CSS container queries (`cqw`).
 * Keeps React re-renders minimal while sizing oversized lockscreen clocks
 * proportionally across compact phone frames and full-screen viewports.
 */
export function useResponsiveClockSize({
  modalContainerRef,
  screenContainerRef,
}: UseResponsiveClockOptions): ResponsiveClockMetrics {
  const [modalWidth, setModalWidth] = useState<number>(getInitialModalWidth);
  const [screenWidth, setScreenWidth] = useState<number>(240);

  useEffect(() => {
    const readDimensions = () => {
      const modalEl = modalContainerRef?.current;
      const screenEl = screenContainerRef?.current;

      const nextModalWidth = modalEl
        ? Math.round(modalEl.getBoundingClientRect().width)
        : typeof window !== 'undefined'
          ? window.innerWidth
          : 390;

      if (nextModalWidth > 0) {
        setModalWidth((prev) => (Math.abs(prev - nextModalWidth) > 8 ? nextModalWidth : prev));
      }

      if (screenEl) {
        const nextScreenWidth = Math.round(screenEl.getBoundingClientRect().width);
        if (nextScreenWidth > 0) {
          setScreenWidth((prev) => (Math.abs(prev - nextScreenWidth) > 8 ? nextScreenWidth : prev));
        }
      }
    };

    readDimensions();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(readDimensions);
      if (modalContainerRef?.current) observer.observe(modalContainerRef.current);
      if (screenContainerRef?.current) observer.observe(screenContainerRef.current);
      window.addEventListener('resize', readDimensions, { passive: true });
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', readDimensions);
      };
    }

    window.addEventListener('resize', readDimensions, { passive: true });
    return () => window.removeEventListener('resize', readDimensions);
  }, [modalContainerRef, screenContainerRef]);

  return useMemo(() => {
    const tier = resolveModalTier(modalWidth);
    const useCompactDate = screenWidth < 210;

    if (tier === 'mobile') {
      return {
        modalWidth,
        screenWidth,
        tier,
        useCompactDate,
        clockClassName: 'text-[length:clamp(54px,37cqw,112px)] leading-[0.84] tracking-[-0.048em]',
        dateClassName: 'text-[length:clamp(9.5px,4.5cqw,13px)]',
        lockIconClassName: 'h-3 w-3',
        weatherIconClassName: 'h-2.5 w-2.5',
        haloClassName: '-inset-x-4 -top-3 -bottom-2',
      };
    }

    if (tier === 'tablet') {
      return {
        modalWidth,
        screenWidth,
        tier,
        useCompactDate,
        clockClassName: 'text-[length:clamp(64px,35cqw,124px)] leading-[0.85] tracking-[-0.045em]',
        dateClassName: 'text-[length:clamp(10.5px,4.3cqw,14px)]',
        lockIconClassName: 'h-3.5 w-3.5',
        weatherIconClassName: 'h-3 w-3',
        haloClassName: '-inset-x-5 -top-3.5 -bottom-2.5',
      };
    }

    return {
      modalWidth,
      screenWidth,
      tier,
      useCompactDate,
      clockClassName: 'text-[length:clamp(74px,34cqw,136px)] leading-[0.85] tracking-[-0.045em]',
      dateClassName: 'text-[length:clamp(11px,4.1cqw,14.5px)]',
      lockIconClassName: 'h-3.5 w-3.5',
      weatherIconClassName: 'h-3 w-3',
      haloClassName: '-inset-x-6 -top-4 -bottom-3',
    };
  }, [modalWidth, screenWidth]);
}

interface OversizedClockProps {
  timeText: string;
  dateText: string;
  compactDateText?: string;
  temperatureText?: string;
  tintColor?: string;
  clockStyle?: LockscreenClockStyle;
  modalContainerRef?: React.RefObject<HTMLElement | null>;
}

export const OversizedClock = React.memo(function OversizedClock({
  timeText,
  dateText,
  compactDateText,
  temperatureText = '22°',
  tintColor = '#FFFFFF',
  clockStyle = 'magazine',
  modalContainerRef,
}: OversizedClockProps) {
  const localWrapperRef = useRef<HTMLDivElement | null>(null);
  const {
    tier,
    useCompactDate,
    clockClassName,
    dateClassName,
    lockIconClassName,
    weatherIconClassName,
    haloClassName,
  } = useResponsiveClockSize({
    modalContainerRef,
    screenContainerRef: localWrapperRef,
  });

  const renderedDate = useCompactDate && compactDateText ? compactDateText : dateText;

  // MAGAZINE STYLE: Tall architectural editorial typography + tracked uppercase date
  if (clockStyle === 'magazine') {
    return (
      <div
        ref={localWrapperRef}
        data-clock-tier={tier}
        data-clock-style="magazine"
        className="relative flex w-full flex-col items-center text-center"
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.34)_0%,transparent_72%)] ${haloClassName}`}
        />

        <div
          style={{ color: tintColor }}
          className="relative flex items-center justify-center gap-1.5 whitespace-nowrap font-display text-[length:clamp(9px,3.9cqw,13.5px)] font-bold uppercase tracking-[0.2em] opacity-92 [text-shadow:0_2px_10px_rgba(0,0,0,0.75)]"
        >
          <span>{renderedDate}</span>
          <span aria-hidden="true" className="opacity-65">
            |
          </span>
          <span className="inline-flex items-center gap-0.5 tabular-nums tracking-[0.06em]">
            <CloudSun className={`shrink-0 text-amber-200 ${weatherIconClassName}`} />
            <span>{temperatureText}</span>
          </span>
        </div>

        <span
          style={{
            color: tintColor,
            transform: 'scaleY(1.14)',
            transformOrigin: 'top center',
          }}
          className="relative mt-1 inline-block font-display font-black tabular-nums text-[length:clamp(60px,40cqw,148px)] leading-[0.82] tracking-[-0.055em] [text-shadow:0_8px_32px_rgba(0,0,0,0.58),0_2px_6px_rgba(0,0,0,0.75)]"
        >
          {timeText}
        </span>
      </div>
    );
  }

  // ADAPTIVE STYLE: Clean geometric numerals + translucent date bar
  if (clockStyle === 'adaptive') {
    return (
      <div
        ref={localWrapperRef}
        data-clock-tier={tier}
        data-clock-style="adaptive"
        className="relative flex w-full flex-col items-center text-center"
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.32)_0%,transparent_72%)] ${haloClassName}`}
        />

        <Lock
          style={{ color: tintColor }}
          className={`relative mb-1 opacity-85 drop-shadow-[0_1px_5px_rgba(0,0,0,0.75)] ${lockIconClassName}`}
        />

        <span
          style={{ color: tintColor }}
          className="relative font-sans font-semibold tabular-nums text-[length:clamp(56px,37cqw,134px)] leading-[0.86] tracking-[-0.04em] [text-shadow:0_6px_26px_rgba(0,0,0,0.52),0_2px_6px_rgba(0,0,0,0.72)]"
        >
          {timeText}
        </span>

        <div
          style={{ color: tintColor }}
          className="relative mt-1.5 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-black/22 px-3 py-0.5 font-sans text-[length:clamp(9px,3.8cqw,13px)] font-medium tracking-wide backdrop-blur-sm [text-shadow:0_1px_6px_rgba(0,0,0,0.75)]"
        >
          <span>{renderedDate}</span>
          <span aria-hidden="true" className="opacity-65">
            ·
          </span>
          <span className="inline-flex items-center gap-0.5 tabular-nums">
            <CloudSun className={`shrink-0 text-amber-200 ${weatherIconClassName}`} />
            <span>{temperatureText}</span>
          </span>
        </div>
      </div>
    );
  }

  // CLASSIC / BOLD / MINIMAL / EDITORIAL / GLASS OUTLINE STYLES
  return (
    <div
      ref={localWrapperRef}
      data-clock-tier={tier}
      data-clock-style={clockStyle}
      className="relative flex w-full flex-col items-center text-center"
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.38)_0%,transparent_72%)] ${haloClassName}`}
      />

      <Lock
        style={{ color: tintColor }}
        className={`relative mb-1 opacity-90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] ${lockIconClassName}`}
      />

      <div
        style={{ color: tintColor }}
        className={`relative flex items-center justify-center gap-1 whitespace-nowrap font-semibold tracking-wide [text-shadow:0_2px_10px_rgba(0,0,0,0.8)] ${dateClassName}`}
      >
        <span>{renderedDate}</span>
        <span aria-hidden="true" className="opacity-70">
          ·
        </span>
        <span className="inline-flex items-center gap-0.5 tabular-nums">
          <CloudSun className={`shrink-0 text-amber-200 ${weatherIconClassName}`} />
          <span>{temperatureText}</span>
        </span>
      </div>

      <span
        style={
          clockStyle === 'outline'
            ? {
                color: 'rgba(255,255,255,0.14)',
                WebkitTextStroke: `2px ${tintColor}`,
                textShadow: '0 6px 24px rgba(0,0,0,0.58)',
              }
            : { color: tintColor }
        }
        className={`relative mt-1 tabular-nums [text-shadow:0_6px_28px_rgba(0,0,0,0.68),0_2px_6px_rgba(0,0,0,0.82)] ${
          clockStyle === 'minimal'
            ? 'font-sans font-light tracking-[-0.02em]'
            : clockStyle === 'editorial'
              ? 'font-serif font-bold tracking-[-0.03em]'
              : 'font-display font-extrabold'
        } ${clockClassName}`}
      >
        {timeText}
      </span>
    </div>
  );
});
