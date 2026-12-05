export function triggerHaptic(duration = 10) {
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate(duration);
    }
  } catch {
    // Ignore if vibration is restricted or not supported
  }
}
