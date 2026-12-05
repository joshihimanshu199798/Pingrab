/**
 * Material 3 Standard Motion Tokens for PinGrab 2.0
 *
 * Uses crisp 180ms standard easing (`cubic-bezier(0.2, 0, 0, 1)`) for UI
 * transitions and capped 25ms card staggers (max 6 cards) so feeds feel
 * responsive and alive without delaying interaction.
 */

export const M3_EASE: [number, number, number, number] = [0.2, 0, 0, 1];
export const M3_DURATION = 0.18;
export const M3_STAGGER_STEP = 0.025;
export const M3_STAGGER_CAP = 6;

export const M3_TRANSITION = {
  duration: M3_DURATION,
  ease: M3_EASE,
} as const;

export const M3_REDUCED_TRANSITION = {
  duration: 0,
} as const;

export function getM3Transition(prefersReducedMotion: boolean | null | undefined) {
  return prefersReducedMotion ? M3_REDUCED_TRANSITION : M3_TRANSITION;
}

/**
 * Returns a crisp 25ms stagger delay capped at 6 cards (0..125ms).
 * Cards beyond index 5 animate immediately so scrolling or large grids
 * never feel sluggish, and reduced-motion users always receive 0ms delay.
 */
export function getCardStaggerDelay(
  index: number,
  prefersReducedMotion: boolean | null | undefined
): number {
  if (prefersReducedMotion || index < 0 || index >= M3_STAGGER_CAP) {
    return 0;
  }
  return index * M3_STAGGER_STEP;
}
