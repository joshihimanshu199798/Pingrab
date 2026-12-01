import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  Clock,
  CopyCheck,
  Download,
  Edit3,
  ExternalLink,
  Folder,
  FolderPlus,
  Heart,
  Search,
  Sliders,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  findDuplicateSavedPins,
  formatRelativeTime,
  getTrueResolutionTier,
} from '../services/cacheService';
import {
  DownloadHistoryEntry,
  GridDensity,
  PinItem,
  SmartCollection,
  StudioLibraryEdit,
} from '../types/pin';
import { PinCard } from './PinCard';

interface SmartLibraryViewProps {
  favoritePins: PinItem[];
  collections: SmartCollection[];
  studioEdits?: StudioLibraryEdit[];
  recentlyViewed: PinItem[];
  downloadHistory: DownloadHistoryEntry[];
  selectedIds: Set<string>;
  favoriteIds: Set<string>;
  downloadedIds: Set<string>;
  isSelectMode: boolean;
  activeLightboxPinId?: string | null;
  lockscreenSim: boolean;
  gridDensity: GridDensity;
  activeTag: string | null;
  onSelectTag: (tag: string) => void;
  onToggleSelect: (id: string) => void;
  onLongPressSelect?: (id: string) => void;
  onToggleFavorite: (pin: PinItem) => void;
  onRemoveDuplicateFavorites: (idsToRemove: Set<string>) => void;
  onOpenLightbox: (pin: PinItem, openInFullscreen?: boolean) => void;
  onDownloadSingle: (pin: PinItem, index: number) => Promise<void>;
  onOpenInStudio: (pin: PinItem) => void;
  onReopenStudioEdit?: (entry: StudioLibraryEdit) => void;
  onDeleteStudioEdit?: (id: string) => void;
  onOpenStudioTab?: () => void;
  onCreateCollection: (name: string, description: string) => void;
  onRenameCollection: (id: string, name: string) => void;
  onDeleteCollection: (id: string) => void;
  onTogglePinInCollection: (collectionId: string, pin: PinItem) => void;
  onUpdatePinNote: (pinId: string, note: string) => void;
  onClearRecentlyViewed: () => void;
  onClearDownloadHistory: () => void;
  onNavigateExplore: () => void;
}

type LibrarySubTab = 'vault' | 'studio' | 'collections' | 'recent' | 'downloads' | 'duplicates';
export type CollectionSortOption = 'recent' | 'resolution' | 'alphabetical';

export const SmartLibraryView: React.FC<SmartLibraryViewProps> = ({
  favoritePins,
  collections,
  studioEdits = [],
  recentlyViewed,
  downloadHistory,
  selectedIds,
  favoriteIds,
  downloadedIds,
  isSelectMode,
  activeLightboxPinId = null,
  lockscreenSim,
  gridDensity,
  activeTag,
  onSelectTag,
  onToggleSelect,
  onLongPressSelect,
  onToggleFavorite,
  onRemoveDuplicateFavorites,
  onOpenLightbox,
  onDownloadSingle,
  onOpenInStudio,
  onReopenStudioEdit,
  onDeleteStudioEdit,
  onOpenStudioTab,
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
  onTogglePinInCollection,
  onUpdatePinNote,
  onClearRecentlyViewed,
  onClearDownloadHistory,
  onNavigateExplore,
}) => {
  const [subTab, setSubTab] = useState<LibrarySubTab>('vault');
  const [activeCollectionId, setActiveCollectionId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<CollectionSortOption>('recent');

  // New Collection Modal State
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');

  // Rename Collection State
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editingColName, setEditingColName] = useState('');

  // Note / Collection Assignment Drawer for a specific Pin
  const [managingPin, setManagingPin] = useState<PinItem | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const duplicateGroups = useMemo(
    () => findDuplicateSavedPins(favoritePins),
    [favoritePins]
  );

  // Map each collection to its peak resolution metrics and sorted list
  const sortedCollections = useMemo(() => {
    const favoriteMap = new Map(favoritePins.map((p) => [p.id, p]));
    const enriched = collections.map((col) => {
      const colPins = col.pinIds
        .map((id) => favoriteMap.get(id))
        .filter((p): p is PinItem => Boolean(p));
      const maxPixels = colPins.reduce(
        (max, p) => Math.max(max, (p.width || 0) * (p.height || 0)),
        0
      );
      const peakPin = colPins.reduce<PinItem | null>((best, p) => {
        if (!best) return p;
        return p.width * p.height > best.width * best.height ? p : best;
      }, null);
      return {
        col,
        colPins,
        maxPixels,
        peakTier: peakPin ? getTrueResolutionTier(peakPin.width, peakPin.height) : null,
      };
    });

    enriched.sort((a, b) => {
      if (sortBy === 'resolution') {
        if (b.maxPixels !== a.maxPixels) return b.maxPixels - a.maxPixels;
        return b.col.pinIds.length - a.col.pinIds.length;
      }
      if (sortBy === 'alphabetical') {
        return a.col.name.localeCompare(b.col.name, undefined, { sensitivity: 'base' });
      }
      return (
        Math.max(b.col.updatedAt || 0, b.col.createdAt || 0) -
        Math.max(a.col.updatedAt || 0, a.col.createdAt || 0)
      );
    });

    return enriched;
  }, [collections, favoritePins, sortBy]);

  const filteredVaultPins = useMemo(() => {
    let list = [...favoritePins];

    if (activeCollectionId !== 'all') {
      const col = collections.find((c) => c.id === activeCollectionId);
      if (col) {
        const idSet = new Set(col.pinIds);
        list = list.filter((p) => idSet.has(p.id));
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.note && p.note.toLowerCase().includes(q)) ||
          (p.tags && p.tags.some((t) => t.toLowerCase().includes(q)))
      );
    }

    list.sort((a, b) => {
      if (sortBy === 'resolution') {
        return b.width * b.height - a.width * a.height;
      }
      if (sortBy === 'alphabetical') {
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      }
      return (b.savedAt || 0) - (a.savedAt || 0);
    });

    return list;
  }, [favoritePins, activeCollectionId, collections, searchQuery, sortBy]);

  const gridClass =
    gridDensity === 'ultra'
      ? 'grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-2 sm:gap-2.5'
      : gridDensity === 'compact'
        ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 sm:gap-3'
        : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4';

  const handleCreateCollectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    onCreateCollection(newColName.trim(), newColDesc.trim());
    setNewColName('');
    setNewColDesc('');
    setShowNewCollection(false);
  };

  const openManagePinModal = (pin: PinItem) => {
    setManagingPin(pin);
    setNoteDraft(pin.note || '');
  };

  const handleSaveNote = () => {
    if (!managingPin) return;
    onUpdatePinNote(managingPin.id, noteDraft);
    setManagingPin({ ...managingPin, note: noteDraft.trim() || undefined });
  };

  const handleRemoveDuplicateCopies = () => {
    const idsToRemove = new Set<string>();
    duplicateGroups.forEach((group) => {
      group.duplicates.forEach((dup) => idsToRemove.add(dup.id));
    });
    if (idsToRemove.size > 0) {
      onRemoveDuplicateFavorites(idsToRemove);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pt-2 pb-20 sm:px-6 lg:px-8 space-y-5">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg rounded-[24px] p-4 sm:p-5">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-amber)] bg-[var(--pg-amber)] px-2.5 py-0.5">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--pg-amber-ink)]">
              Smart Vault &amp; Collections
            </span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--pg-ink)] mt-2">
            Personal Wallpaper Library
          </h1>
          <p className="text-xs sm:text-sm font-medium text-[var(--pg-muted)] mt-0.5">
            Organize saved wallpapers into custom collections, attach notes, and review history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewCollection(true)}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] hover:bg-[var(--pg-primary-hover)] text-[var(--pg-primary-ink)] text-xs font-extrabold shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>New Collection</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1.5">
        <button
          type="button"
          onClick={() => setSubTab('vault')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full border-[1.5px] text-xs font-extrabold whitespace-nowrap shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
            subTab === 'vault'
              ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
              : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
          }`}
        >
          <Heart className="w-3.5 h-3.5" />
          <span>Saved Vault ({favoritePins.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('studio')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full border-[1.5px] text-xs font-extrabold whitespace-nowrap shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
            subTab === 'studio'
              ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
              : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Studio Edits ({studioEdits.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('collections')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full border-[1.5px] text-xs font-extrabold whitespace-nowrap shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
            subTab === 'collections'
              ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
              : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
          }`}
        >
          <Folder className="w-3.5 h-3.5" />
          <span>Collections ({collections.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('recent')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full border-[1.5px] text-xs font-extrabold whitespace-nowrap shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
            subTab === 'recent'
              ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
              : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Recently Viewed ({recentlyViewed.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('downloads')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full border-[1.5px] text-xs font-extrabold whitespace-nowrap shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
            subTab === 'downloads'
              ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
              : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Downloads ({downloadHistory.length})</span>
        </button>

        {duplicateGroups.length > 0 && (
          <button
            type="button"
            onClick={() => setSubTab('duplicates')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-full border-[1.5px] text-xs font-extrabold whitespace-nowrap shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
              subTab === 'duplicates'
                ? 'border-[var(--pg-amber)] bg-[var(--pg-amber)] text-[var(--pg-amber-ink)]'
                : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-amber)] hover:bg-[var(--pg-surface-alt)]'
            }`}
          >
            <CopyCheck className="w-3.5 h-3.5" />
            <span>Duplicates ({duplicateGroups.length})</span>
          </button>
        )}
      </div>

      {/* Create New Collection Modal */}
      {showNewCollection && (
        <div
          onClick={() => setShowNewCollection(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pg-backdrop)] backdrop-blur-sm p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateCollectionSubmit}
            className="w-full max-w-md bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] rounded-[24px] p-5 space-y-4 shadow-pg-xl text-[var(--pg-ink)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold text-[var(--pg-ink)] flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-[var(--pg-primary)]" />
                Create Smart Collection
              </h3>
              <button
                type="button"
                onClick={() => setShowNewCollection(false)}
                className="w-8 h-8 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] hover:border-[var(--pg-primary)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] shadow-pg-sm flex items-center justify-center text-[var(--pg-ink)] transition-all duration-200 active:scale-95 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-[var(--pg-muted)] mb-1">
                Collection Name
              </label>
              <input
                type="text"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="e.g., Cyberpunk Lockscreens, Minimal Desk"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--pg-surface-white)] border-[1.5px] border-[var(--pg-border)] text-sm font-semibold text-[var(--pg-ink)] placeholder-[var(--pg-muted)]/60 focus:outline-none focus:border-[var(--pg-primary)]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-[var(--pg-muted)] mb-1">
                Description (optional)
              </label>
              <input
                type="text"
                value={newColDesc}
                onChange={(e) => setNewColDesc(e.target.value)}
                placeholder="Notes about this aesthetic moodboard..."
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--pg-surface-white)] border-[1.5px] border-[var(--pg-border)] text-sm font-medium text-[var(--pg-ink)] placeholder-[var(--pg-muted)]/60 focus:outline-none focus:border-[var(--pg-primary)]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewCollection(false)}
                className="px-4 py-2 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] text-xs font-extrabold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
              >
                Create Collection
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Pin Note & Collections Drawer */}
      {managingPin && (
        <div
          onClick={() => setManagingPin(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pg-backdrop)] backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] rounded-[24px] p-5 space-y-4 shadow-pg-xl text-[var(--pg-ink)]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={managingPin.fallbackUrl || managingPin.imageUrl}
                  alt={managingPin.title}
                  className="w-11 h-14 object-cover rounded-xl border-[1.5px] border-[var(--pg-border)] shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-[var(--pg-ink)] truncate">
                    {managingPin.title}
                  </h3>
                  <p className="text-[11px] font-mono font-bold text-[var(--pg-muted)]">
                    {managingPin.width} × {managingPin.height} •{' '}
                    {getTrueResolutionTier(managingPin.width, managingPin.height)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setManagingPin(null)}
                className="w-8 h-8 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] hover:border-[var(--pg-primary)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] shadow-pg-sm flex items-center justify-center text-[var(--pg-ink)] transition-all duration-200 active:scale-95 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Personal Note */}
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold text-[var(--pg-ink)] flex items-center gap-1.5">
                <StickyNote className="w-3.5 h-3.5 text-[var(--pg-primary)]" />
                Personal Note / Memo
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Add a note (e.g., Home screen setup, OLED black)..."
                  className="flex-1 px-3.5 py-2 rounded-full bg-[var(--pg-surface-white)] border-[1.5px] border-[var(--pg-border)] text-xs font-semibold text-[var(--pg-ink)] focus:outline-none focus:border-[var(--pg-primary)]"
                />
                <button
                  type="button"
                  onClick={handleSaveNote}
                  className="px-4 py-2 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] text-xs font-extrabold shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>

            {/* Assign to Collections */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold text-[var(--pg-ink)] flex items-center gap-1.5">
                <Folder className="w-3.5 h-3.5 text-[var(--pg-sage)]" />
                Assign to Smart Collections
              </label>
              {collections.length === 0 ? (
                <p className="text-xs font-medium text-[var(--pg-muted)]">
                  No collections yet. Click &ldquo;New Collection&rdquo; above to create one.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {collections.map((col) => {
                    const inCol = col.pinIds.includes(managingPin.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => onTogglePinInCollection(col.id, managingPin)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl border-[1.5px] text-left shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                          inCol
                            ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                            : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              inCol ? 'bg-white' : 'bg-[var(--pg-amber)]'
                            }`}
                          />
                          <span className="text-xs font-extrabold truncate">{col.name}</span>
                          <span className={`text-[10px] font-mono ${inCol ? 'opacity-85' : 'text-[var(--pg-muted)]'}`}>
                            ({col.pinIds.length})
                          </span>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full border-[1.5px] flex items-center justify-center ${
                            inCol
                              ? 'border-white/70 bg-white text-[var(--pg-sage)]'
                              : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)] text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t-[1.5px] border-[var(--pg-border-subtle)]">
              <button
                type="button"
                onClick={() => {
                  const target = managingPin;
                  setManagingPin(null);
                  onOpenInStudio(target);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] hover:bg-[var(--pg-surface-alt)] text-xs font-extrabold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5 text-[var(--pg-sage)]" />
                Edit in Studio
              </button>
              <button
                type="button"
                onClick={() => setManagingPin(null)}
                className="px-5 py-2 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] text-xs font-extrabold shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 1: SAVED VAULT */}
      {subTab === 'vault' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Collection Pills */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setActiveCollectionId('all')}
                className={`px-3.5 py-1.5 rounded-full border-[1.5px] text-xs font-extrabold whitespace-nowrap shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                  activeCollectionId === 'all'
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                }`}
              >
                All Saved ({favoritePins.length})
              </button>
              {collections.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => setActiveCollectionId(col.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-[1.5px] text-xs font-extrabold whitespace-nowrap shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                    activeCollectionId === col.id
                      ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                      : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-[var(--pg-amber)]" />
                  <span>{col.name}</span>
                  <span className="opacity-75">({col.pinIds.length})</span>
                </button>
              ))}
            </div>

            {/* Search & Sort Controls */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-[var(--pg-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search saved or notes..."
                  className="w-full pl-9 pr-7 py-2 rounded-full bg-[var(--pg-surface-white)] border-[1.5px] border-[var(--pg-border)] text-xs font-semibold text-[var(--pg-ink)] placeholder-[var(--pg-muted)]/65 shadow-pg-sm focus:outline-none focus:border-[var(--pg-sage)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--pg-muted)] hover:text-[var(--pg-primary)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 bg-[var(--pg-surface-white)] border-[1.5px] border-[var(--pg-border)] shadow-pg-sm rounded-full px-3 py-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-[var(--pg-sage)]" />
                <select
                  aria-label="Sort wallpapers"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as CollectionSortOption)}
                  className="bg-transparent text-xs font-extrabold text-[var(--pg-ink)] focus:outline-none cursor-pointer"
                >
                  <option value="recent">Most Recent</option>
                  <option value="resolution">Highest Resolution</option>
                  <option value="alphabetical">Alphabetical</option>
                </select>
              </div>
            </div>
          </div>

          {filteredVaultPins.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg rounded-[24px] p-6">
              <div className="w-14 h-14 rounded-2xl bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm flex items-center justify-center mb-3">
                <Heart className="w-6 h-6" />
              </div>
              <h3 className="font-display text-base font-extrabold text-[var(--pg-ink)] mb-1">
                {favoritePins.length === 0
                  ? 'Your Saved Vault is Empty'
                  : 'No Matching Wallpapers Found'}
              </h3>
              <p className="text-xs font-medium text-[var(--pg-muted)] max-w-sm mb-5">
                {favoritePins.length === 0
                  ? 'Tap the heart icon on any wallpaper to save it to your personal vault and organize it into collections.'
                  : 'Try clearing your search filter or switching to All Saved.'}
              </p>
              <button
                type="button"
                onClick={onNavigateExplore}
                className="px-5 py-2.5 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] text-xs font-extrabold shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
              >
                Explore Wallpapers
              </button>
            </div>
          ) : (
            <div className={`grid ${gridClass}`}>
              {filteredVaultPins.map((pin, idx) => (
                <div key={pin.id} className="space-y-1.5">
                  <PinCard
                    pin={pin}
                    index={idx}
                    isSelected={selectedIds.has(pin.id)}
                    isHighlighted={false}
                    isFavorite={favoriteIds.has(pin.id)}
                    isDownloaded={downloadedIds.has(pin.id)}
                    isActiveInLightbox={activeLightboxPinId === pin.id}
                    lockscreenSim={lockscreenSim}
                    isSelectMode={isSelectMode}
                    gridDensity={gridDensity}
                    activeTag={activeTag}
                    onSelectTag={onSelectTag}
                    onToggleSelect={onToggleSelect}
                    onLongPressSelect={onLongPressSelect}
                    onToggleFavorite={onToggleFavorite}
                    onOpenLightbox={onOpenLightbox}
                    onOpenInStudio={onOpenInStudio}
                    onDownload={onDownloadSingle}
                  />
                  {/* Quick Collection / Note Footer */}
                  <div className="flex items-center justify-between px-1.5">
                    <button
                      type="button"
                      onClick={() => openManagePinModal(pin)}
                      className="flex items-center gap-1 text-[11px] font-bold text-[var(--pg-muted)] hover:text-[var(--pg-ink)] truncate cursor-pointer"
                    >
                      <Folder className="w-3 h-3 text-[var(--pg-sage)] shrink-0" />
                      <span className="truncate">
                        {pin.note ? pin.note : 'Organize / Note'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(pin)}
                      className="text-[11px] font-extrabold text-[var(--pg-primary)] hover:underline shrink-0 cursor-pointer"
                    >
                      Studio
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: COLLECTIONS MANAGER */}
      {subTab === 'collections' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-extrabold text-[var(--pg-ink)]">
              Custom Collections ({sortedCollections.length})
            </h3>
            <div className="flex items-center gap-1.5 bg-[var(--pg-surface-white)] border-[1.5px] border-[var(--pg-border)] shadow-pg-sm rounded-full px-3.5 py-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-[var(--pg-sage)]" />
              <span className="text-[11px] font-bold text-[var(--pg-muted)]">Sort by:</span>
              <select
                aria-label="Sort custom collections"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CollectionSortOption)}
                className="bg-transparent text-xs font-extrabold text-[var(--pg-ink)] focus:outline-none cursor-pointer"
              >
                <option value="recent">Most Recent</option>
                <option value="resolution">Highest Resolution</option>
                <option value="alphabetical">Alphabetical</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedCollections.length === 0 ? (
              <div className="col-span-full py-16 text-center bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg rounded-[24px]">
                <Folder className="w-8 h-8 text-[var(--pg-muted)] mx-auto mb-2" />
                <p className="text-sm font-extrabold text-[var(--pg-ink)]">No Smart Collections Created Yet</p>
                <p className="text-xs font-medium text-[var(--pg-muted)] mt-1 mb-4">
                  Create custom moodboards and lockscreen packs from your saved wallpapers.
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewCollection(true)}
                  className="px-5 py-2 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] text-xs font-extrabold shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                >
                  Create First Collection
                </button>
              </div>
            ) : (
              sortedCollections.map(({ col, colPins, peakTier }) => {
                const previewUrl =
                  col.coverImageUrl || colPins[0]?.fallbackUrl || colPins[0]?.imageUrl;
                return (
                  <div
                    key={col.id}
                    className="bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg rounded-[24px] overflow-hidden flex flex-col justify-between group"
                  >
                    <div
                      onClick={() => {
                        setActiveCollectionId(col.id);
                        setSubTab('vault');
                      }}
                      className="relative h-36 bg-[var(--pg-surface-alt)] cursor-pointer overflow-hidden border-b-[1.5px] border-[var(--pg-border)]"
                    >
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt={col.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[var(--pg-muted)]">
                          <Folder className="w-10 h-10 opacity-50" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#2C332D]/90 via-[#2C332D]/25 to-transparent" />
                      <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-extrabold text-white leading-tight truncate">
                            {col.name}
                          </h3>
                          {col.description && (
                            <p className="text-[11px] text-white/80 line-clamp-1">
                              {col.description}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {peakTier && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--pg-amber)] text-[10px] font-mono font-extrabold text-[var(--pg-amber-ink)]">
                              {peakTier}
                            </span>
                          )}
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] text-[11px] font-mono font-extrabold text-[var(--pg-ink)]">
                            {col.pinIds.length} pins
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 flex items-center justify-between bg-[var(--pg-surface)]">
                      {editingColId === col.id ? (
                        <div className="flex items-center gap-1.5 w-full">
                          <input
                            type="text"
                            value={editingColName}
                            onChange={(e) => setEditingColName(e.target.value)}
                            className="flex-1 px-3 py-1.5 rounded-full bg-[var(--pg-surface-white)] border-[1.5px] border-[var(--pg-border)] text-xs font-bold text-[var(--pg-ink)]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (editingColName.trim()) {
                                onRenameCollection(col.id, editingColName.trim());
                              }
                              setEditingColId(null);
                            }}
                            className="p-1.5 rounded-full bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingColId(null)}
                            className="p-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)] text-[var(--pg-ink)] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveCollectionId(col.id);
                              setSubTab('vault');
                            }}
                            className="text-xs font-extrabold text-[var(--pg-sage)] hover:underline cursor-pointer"
                          >
                            View Wallpapers →
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingColId(col.id);
                                setEditingColName(col.name);
                              }}
                              className="p-1.5 rounded-full border-[1.5px] border-transparent hover:border-[var(--pg-border)] hover:bg-[var(--pg-surface-alt)] text-[var(--pg-muted)] hover:text-[var(--pg-ink)] cursor-pointer"
                              title="Rename Collection"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteCollection(col.id)}
                              className="p-1.5 rounded-full border-[1.5px] border-transparent hover:border-[var(--pg-primary)] hover:bg-[var(--pg-primary)] text-[var(--pg-muted)] hover:text-[var(--pg-primary-ink)] cursor-pointer"
                              title="Delete Collection"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: RECENTLY VIEWED */}
      {subTab === 'recent' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[var(--pg-ink)]">
              Recently Inspected Wallpapers ({recentlyViewed.length})
            </h3>
            {recentlyViewed.length > 0 && (
              <button
                type="button"
                onClick={onClearRecentlyViewed}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] hover:border-[var(--pg-primary)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] text-xs font-bold text-[var(--pg-primary)] shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear History
              </button>
            )}
          </div>

          {recentlyViewed.length === 0 ? (
            <div className="py-16 text-center bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg rounded-[24px]">
              <Clock className="w-8 h-8 text-[var(--pg-muted)] mx-auto mb-2" />
              <p className="text-sm font-extrabold text-[var(--pg-ink)]">No Recently Viewed Wallpapers</p>
              <p className="text-xs font-medium text-[var(--pg-muted)] mt-1">
                Wallpapers you preview in the Studio will appear here automatically.
              </p>
            </div>
          ) : (
            <div className={`grid ${gridClass}`}>
              {recentlyViewed.map((pin, idx) => (
                <PinCard
                  key={pin.id}
                  pin={pin}
                  index={idx}
                  isSelected={selectedIds.has(pin.id)}
                  isHighlighted={false}
                  isFavorite={favoriteIds.has(pin.id)}
                  isDownloaded={downloadedIds.has(pin.id)}
                  isActiveInLightbox={activeLightboxPinId === pin.id}
                  lockscreenSim={lockscreenSim}
                  isSelectMode={isSelectMode}
                  gridDensity={gridDensity}
                  activeTag={activeTag}
                  onSelectTag={onSelectTag}
                  onToggleSelect={onToggleSelect}
                  onLongPressSelect={onLongPressSelect}
                  onToggleFavorite={onToggleFavorite}
                  onOpenLightbox={onOpenLightbox}
                  onOpenInStudio={onOpenInStudio}
                  onDownload={onDownloadSingle}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: DOWNLOAD HISTORY */}
      {subTab === 'downloads' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[var(--pg-ink)]">
              Downloaded Wallpapers ({downloadHistory.length})
            </h3>
            {downloadHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearDownloadHistory}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] hover:border-[var(--pg-primary)] hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] text-xs font-bold text-[var(--pg-primary)] shadow-pg-sm transition-all duration-200 active:scale-[0.98] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Download Log
              </button>
            )}
          </div>

          {downloadHistory.length === 0 ? (
            <div className="py-16 text-center bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg rounded-[24px]">
              <Download className="w-8 h-8 text-[var(--pg-muted)] mx-auto mb-2" />
              <p className="text-sm font-extrabold text-[var(--pg-ink)]">No Downloads Logged Yet</p>
              <p className="text-xs font-medium text-[var(--pg-muted)] mt-1">
                Downloaded wallpapers and studio exports are tracked here to prevent duplicates.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {downloadHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center gap-3 p-3 rounded-[20px] bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg"
                >
                  <img
                    src={entry.fallbackUrl || entry.imageUrl}
                    alt={entry.title}
                    className="w-14 h-20 object-cover rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-extrabold text-[var(--pg-ink)] truncate">{entry.title}</h4>
                    <p className="text-[11px] font-mono font-bold text-[var(--pg-muted)] mt-0.5">
                      {entry.width} × {entry.height} •{' '}
                      {getTrueResolutionTier(entry.width, entry.height)} • {entry.formatLabel}
                    </p>
                    <p className="text-[10px] font-medium text-[var(--pg-muted)] truncate mt-0.5">
                      {entry.filename} · {formatRelativeTime(entry.downloadedAt)}
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <a
                        href={entry.sourceUrl || entry.imageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[var(--pg-sage)] hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Source Pin
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 5: DUPLICATE DETECTOR */}
      {subTab === 'duplicates' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-[20px] bg-[var(--pg-amber)] border-[1.5px] border-[var(--pg-amber)] shadow-pg-lg">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[var(--pg-amber-ink)] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-extrabold text-[var(--pg-amber-ink)]">
                  {duplicateGroups.length} Duplicate Wallpaper Group
                  {duplicateGroups.length > 1 ? 's' : ''} Found
                </h3>
                <p className="text-xs font-semibold text-[var(--pg-amber-ink)]/85">
                  PinGrab detected identical image URLs or matching titles &amp; dimensions in your Saved Vault.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRemoveDuplicateCopies}
              className="px-4 py-2 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] text-xs font-extrabold shadow-pg-sm transition-all duration-200 active:scale-[0.98] shrink-0 cursor-pointer"
            >
              Clean Up Duplicates
            </button>
          </div>

          <div className="space-y-3">
            {duplicateGroups.map((group, idx) => {
              const allInGroup = [group.original, ...group.duplicates];
              return (
                <div
                  key={group.signature}
                  className="p-4 rounded-[20px] bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg space-y-2.5"
                >
                  <p className="text-xs font-extrabold text-[var(--pg-ink)]">
                    Duplicate Set #{idx + 1} ({allInGroup.length} copies)
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {allInGroup.map((pin, pinIdx) => (
                      <div
                        key={`${pin.id}-${pinIdx}`}
                        className="flex items-center gap-2.5 p-2 rounded-2xl bg-[var(--pg-surface-alt)] border-[1.5px] border-[var(--pg-border)]"
                      >
                        <img
                          src={pin.fallbackUrl || pin.imageUrl}
                          alt={pin.title}
                          className="w-10 h-14 object-cover rounded-xl border border-[var(--pg-border)]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[var(--pg-ink)] truncate">
                            {pin.title}
                          </p>
                          <p className="text-[10px] font-mono text-[var(--pg-muted)]">
                            {pin.width}×{pin.height}
                          </p>
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(pin)}
                            className="text-[10px] font-extrabold text-[var(--pg-primary)] hover:underline mt-1 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB: STUDIO EDITS */}
      {subTab === 'studio' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[var(--pg-ink)]">
                Saved Studio Edits ({studioEdits.length})
              </h3>
              <p className="text-xs text-[var(--pg-muted)]">
                Custom remixes saved from Wallpaper Studio. Tap any edit to reopen its sliders and framing.
              </p>
            </div>
            {onOpenStudioTab && (
              <button
                type="button"
                onClick={onOpenStudioTab}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] whitespace-nowrap cursor-pointer"
              >
                <Sliders className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                <span>Open Studio</span>
              </button>
            )}
          </div>

          {studioEdits.length === 0 ? (
            <div className="py-16 px-4 text-center bg-[var(--pg-surface)] border-[1.5px] border-[var(--pg-border)] shadow-pg-lg rounded-[24px]">
              <Sliders className="w-8 h-8 text-[var(--pg-muted)] mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-extrabold text-[var(--pg-ink)]">No Saved Studio Edits Yet</p>
              <p className="text-xs font-medium text-[var(--pg-muted)] mt-1 max-w-sm mx-auto">
                Apply a preset, blur, OLED black crush, or custom crop in Wallpaper Studio and tap “Save to Library”.
              </p>
              {onOpenStudioTab && (
                <button
                  type="button"
                  onClick={onOpenStudioTab}
                  className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--pg-primary)] px-5 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                >
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Go to Wallpaper Studio</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {studioEdits.map((entry) => (
                <div
                  key={entry.id}
                  className="overflow-hidden rounded-[22px] border border-[var(--pg-border)] bg-[var(--pg-surface)] shadow-pg-lg flex flex-col"
                >
                  <div className="flex items-start gap-3.5 p-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLightbox({
                          id: entry.id,
                          title: `${entry.title} (${entry.presetLabel})`,
                          imageUrl: entry.previewDataUrl || entry.sourceImageUrl,
                          fallbackUrl: entry.previewDataUrl || entry.sourceFallbackUrl,
                          width: entry.width,
                          height: entry.height,
                          dominantColor: entry.dominantColor,
                          sourceUrl: '',
                          isHdOriginal: true,
                        })
                      }
                      aria-label={`Preview ${entry.title} studio edit`}
                      className="relative h-28 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--pg-border)] bg-black cursor-pointer group"
                    >
                      <img
                        src={entry.previewDataUrl || entry.sourceFallbackUrl}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <h4 className="text-sm font-bold text-[var(--pg-ink)] truncate">
                        {entry.title}
                      </h4>
                      <p className="text-xs text-[var(--pg-muted)] flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--pg-ink)]">{entry.presetLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{entry.aspectFormat}</span>
                      </p>
                      <p className="font-mono text-[11px] text-[var(--pg-muted)] tabular-nums">
                        {entry.width}×{entry.height} · {formatRelativeTime(entry.createdAt)}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2">
                        {onReopenStudioEdit && (
                          <button
                            type="button"
                            onClick={() => onReopenStudioEdit(entry)}
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--pg-primary)] px-3 text-[11px] font-bold text-[var(--pg-primary-ink)] transition-all hover:bg-[var(--pg-primary-hover)] active:scale-95 whitespace-nowrap cursor-pointer"
                          >
                            <Sliders className="h-3 w-3" aria-hidden="true" />
                            <span>Remix</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void onDownloadSingle(
                              {
                                id: entry.id,
                                title: `${entry.title}-${entry.presetLabel}`,
                                imageUrl: entry.previewDataUrl || entry.sourceImageUrl,
                                fallbackUrl: entry.previewDataUrl || entry.sourceFallbackUrl,
                                width: entry.width,
                                height: entry.height,
                                dominantColor: entry.dominantColor,
                                sourceUrl: '',
                                isHdOriginal: true,
                              },
                              0
                            )
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 text-[11px] font-bold text-[var(--pg-ink)] transition-all hover:bg-[var(--pg-surface-alt)] active:scale-95 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>Save</span>
                        </button>
                        {onDeleteStudioEdit && (
                          <button
                            type="button"
                            onClick={() => onDeleteStudioEdit(entry.id)}
                            aria-label={`Delete ${entry.title} studio edit`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-muted)] transition-colors hover:text-[var(--pg-primary)] active:scale-95 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
