import {
  DualWallpaperPair,
  FavoriteDualPairRecord,
  OledCrushPreferences,
  PinItem,
  SavedStudioEditRecord,
  StudioLibraryEdit,
} from '../types/pin';

const FAVORITE_DUAL_PAIRS_KEY = 'pingrab_favorite_dual_pairs_v1';
const OLED_CRUSH_PREFS_KEY = 'pingrab_oled_crush_prefs_v1';
const SAVED_STUDIO_EDITS_KEY = 'pingrab_saved_studio_edits_v1';
const STUDIO_LIBRARY_EDITS_KEY = 'pingrab_studio_library_edits_v1';

const MAX_FAVORITE_DUAL_PAIRS = 80;
const MAX_OLED_CRUSH_ENTRIES = 160;
const MAX_SAVED_STUDIO_EDITS = 50;
const MAX_STUDIO_LIBRARY_EDITS = 24;

export const DEFAULT_OLED_CRUSH_PREFS: OledCrushPreferences = {
  defaultEnabled: false,
  byPinId: {},
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ===========================
   1. FAVORITE DUAL PAIRS
   =========================== */

export function getFavoriteDualPairs(): FavoriteDualPairRecord[] {
  const list = safeRead<FavoriteDualPairRecord[]>(FAVORITE_DUAL_PAIRS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function isDualPairFavorite(pairId?: string | null): boolean {
  if (!pairId) return false;
  return getFavoriteDualPairs().some((entry) => entry.pairId === pairId);
}

export function toggleFavoriteDualPair(
  lockPin: PinItem,
  dualPair: DualWallpaperPair
): { saved: boolean; pairs: FavoriteDualPairRecord[] } {
  const existing = getFavoriteDualPairs();
  const alreadySaved = existing.some((entry) => entry.pairId === dualPair.pairId);

  let next: FavoriteDualPairRecord[];
  if (alreadySaved) {
    next = existing.filter((entry) => entry.pairId !== dualPair.pairId);
  } else {
    const cleanPin: PinItem = {
      ...lockPin,
      dualPair,
      savedAt: Date.now(),
    };
    const record: FavoriteDualPairRecord = {
      pairId: dualPair.pairId,
      pairName: dualPair.pairName,
      category: dualPair.category,
      lockPin: cleanPin,
      dualPair,
      savedAt: Date.now(),
    };
    next = [record, ...existing].slice(0, MAX_FAVORITE_DUAL_PAIRS);
  }

  safeWrite(FAVORITE_DUAL_PAIRS_KEY, next);
  return { saved: !alreadySaved, pairs: next };
}

export function saveFavoriteDualPairs(pairs: FavoriteDualPairRecord[]): FavoriteDualPairRecord[] {
  const trimmed = pairs.slice(0, MAX_FAVORITE_DUAL_PAIRS);
  safeWrite(FAVORITE_DUAL_PAIRS_KEY, trimmed);
  return trimmed;
}

/* ===========================
   2. OLED CRUSH PREFERENCES
   =========================== */

export function getOledCrushPreferences(): OledCrushPreferences {
  const raw = safeRead<Partial<OledCrushPreferences>>(
    OLED_CRUSH_PREFS_KEY,
    DEFAULT_OLED_CRUSH_PREFS
  );
  return {
    defaultEnabled: Boolean(raw.defaultEnabled),
    byPinId: raw.byPinId && typeof raw.byPinId === 'object' ? raw.byPinId : {},
  };
}

export function getOledCrushEnabledForPin(pinId?: string | null): boolean {
  const prefs = getOledCrushPreferences();
  if (pinId && prefs.byPinId[pinId] !== undefined) {
    return Boolean(prefs.byPinId[pinId].enabled);
  }
  return prefs.defaultEnabled;
}

export function setOledCrushEnabledForPin(
  pinId: string,
  enabled: boolean
): OledCrushPreferences {
  const prefs = getOledCrushPreferences();
  const updatedMap = {
    ...prefs.byPinId,
    [pinId]: { enabled, updatedAt: Date.now() },
  };

  // Prune oldest entries if exceeding cap
  const entries = Object.entries(updatedMap)
    .sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0))
    .slice(0, MAX_OLED_CRUSH_ENTRIES);

  const next: OledCrushPreferences = {
    ...prefs,
    byPinId: Object.fromEntries(entries),
  };
  safeWrite(OLED_CRUSH_PREFS_KEY, next);
  return next;
}

export function saveOledCrushPreferences(prefs: OledCrushPreferences): OledCrushPreferences {
  safeWrite(OLED_CRUSH_PREFS_KEY, prefs);
  return prefs;
}

/* ===========================
   3. SAVED STUDIO EDITS
   =========================== */

export function getAllSavedStudioEdits(): Record<string, SavedStudioEditRecord> {
  const raw = safeRead<Record<string, SavedStudioEditRecord>>(SAVED_STUDIO_EDITS_KEY, {});
  return raw && typeof raw === 'object' ? raw : {};
}

export function getSavedStudioEdit<T extends Record<string, unknown>>(
  pinId?: string | null
): (SavedStudioEditRecord & { editState: T }) | null {
  if (!pinId) return null;
  const all = getAllSavedStudioEdits();
  const entry = all[pinId];
  if (!entry || !entry.editState) return null;
  return entry as SavedStudioEditRecord & { editState: T };
}

export function saveStudioEdit<T extends Record<string, unknown>>(
  pinId: string,
  pinTitle: string,
  editState: T,
  oledCrushEnabled?: boolean
): SavedStudioEditRecord {
  const all = getAllSavedStudioEdits();
  const record: SavedStudioEditRecord = {
    pinId,
    pinTitle,
    editState,
    oledCrushEnabled,
    updatedAt: Date.now(),
  };

  const nextEntries = Object.entries({ ...all, [pinId]: record })
    .sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0))
    .slice(0, MAX_SAVED_STUDIO_EDITS);

  safeWrite(SAVED_STUDIO_EDITS_KEY, Object.fromEntries(nextEntries));
  return record;
}

export function deleteSavedStudioEdit(pinId: string): void {
  const all = getAllSavedStudioEdits();
  if (!(pinId in all)) return;
  delete all[pinId];
  safeWrite(SAVED_STUDIO_EDITS_KEY, all);
}

export function saveAllStudioEdits(
  map: Record<string, SavedStudioEditRecord>
): Record<string, SavedStudioEditRecord> {
  const trimmed = Object.fromEntries(
    Object.entries(map)
      .sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0))
      .slice(0, MAX_SAVED_STUDIO_EDITS)
  );
  safeWrite(SAVED_STUDIO_EDITS_KEY, trimmed);
  return trimmed;
}

/* ===========================
   4. LIBRARY -> STUDIO EDITS
   =========================== */

export function getStudioLibraryEdits(): StudioLibraryEdit[] {
  const list = safeRead<StudioLibraryEdit[]>(STUDIO_LIBRARY_EDITS_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.filter((item) => item && typeof item.id === 'string');
}

export function saveStudioLibraryEdit(entry: StudioLibraryEdit): {
  saved: boolean;
  edits: StudioLibraryEdit[];
} {
  const existing = getStudioLibraryEdits().filter((item) => item.id !== entry.id);
  let next = [entry, ...existing].slice(0, MAX_STUDIO_LIBRARY_EDITS);

  // Gracefully trim oldest items if localStorage quota is tight on mobile
  let written = safeWrite(STUDIO_LIBRARY_EDITS_KEY, next);
  while (!written && next.length > 1) {
    next = next.slice(0, next.length - 1);
    written = safeWrite(STUDIO_LIBRARY_EDITS_KEY, next);
  }

  return { saved: written, edits: written ? next : existing };
}

export function deleteStudioLibraryEdit(id: string): StudioLibraryEdit[] {
  const next = getStudioLibraryEdits().filter((item) => item.id !== id);
  safeWrite(STUDIO_LIBRARY_EDITS_KEY, next);
  return next;
}

export function clearStudioLibraryEdits(): StudioLibraryEdit[] {
  safeWrite(STUDIO_LIBRARY_EDITS_KEY, []);
  return [];
}

export function saveAllStudioLibraryEdits(entries: StudioLibraryEdit[]): StudioLibraryEdit[] {
  let next = entries
    .filter((item) => item && typeof item.id === 'string')
    .slice(0, MAX_STUDIO_LIBRARY_EDITS);
  let written = safeWrite(STUDIO_LIBRARY_EDITS_KEY, next);
  while (!written && next.length > 1) {
    next = next.slice(0, next.length - 1);
    written = safeWrite(STUDIO_LIBRARY_EDITS_KEY, next);
  }
  return written ? next : getStudioLibraryEdits();
}


