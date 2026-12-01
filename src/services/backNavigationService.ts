import { useEffect, useRef } from 'react';

interface BackEntry {
  id: string;
  onBack: () => void;
  closedByPopstate: boolean;
}

const backStack: BackEntry[] = [];
let listenerInitialized = false;
let ignorePopCount = 0;
let pendingBackSteps = 0;
let microtaskScheduled = false;

function schedulePendingHistoryBack() {
  if (microtaskScheduled || typeof window === 'undefined') return;
  microtaskScheduled = true;
  queueMicrotask(() => {
    microtaskScheduled = false;
    if (pendingBackSteps > 0) {
      const steps = pendingBackSteps;
      pendingBackSteps = 0;
      ignorePopCount += 1;
      try {
        window.history.go(-steps);
      } catch {
        ignorePopCount = Math.max(0, ignorePopCount - 1);
      }
    }
  });
}

function ensurePopstateListener() {
  if (typeof window === 'undefined' || listenerInitialized) return;
  listenerInitialized = true;

  try {
    if (!window.history.state || !window.history.state.__pgRoot) {
      window.history.replaceState(
        { ...(window.history.state || {}), __pgRoot: true },
        ''
      );
    }
  } catch {
    // Ignore restricted history environments
  }

  window.addEventListener('popstate', () => {
    if (ignorePopCount > 0) {
      ignorePopCount -= 1;
      return;
    }

    const top = backStack[backStack.length - 1];
    if (!top) return;

    top.closedByPopstate = true;
    backStack.pop();
    try {
      top.onBack();
    } catch {
      // Ignore handler errors
    }
  });
}

/**
 * Registers an in-app UI layer (modal, preview, sheet, sub-page, or non-home tab)
 * on the browser's history stack so mobile side-swipe / hardware Back closes the
 * layer smoothly instead of exiting the application.
 */
export function useBackHandler(isActive: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!isActive || typeof window === 'undefined') return;

    ensurePopstateListener();

    const id = `pg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const entry: BackEntry = {
      id,
      onBack: () => onBackRef.current(),
      closedByPopstate: false,
    };

    backStack.push(entry);

    try {
      window.history.pushState({ __pgLayerId: id }, '');
    } catch {
      // Ignore pushState restrictions
    }

    return () => {
      const idx = backStack.findIndex((e) => e.id === id);
      if (idx !== -1) {
        backStack.splice(idx, 1);
      }

      if (!entry.closedByPopstate) {
        pendingBackSteps += 1;
        schedulePendingHistoryBack();
      }
    };
  }, [isActive]);
}
