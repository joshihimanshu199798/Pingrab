import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  Check,
  Columns2,
  FolderPlus,
  Loader2,
  Plus,
  X,
} from 'lucide-react';
import { formatEstimatedZipMb } from '../services/downloadService';
import { SmartCollection } from '../types/pin';

interface BatchDownloadBarProps {
  isSelectMode: boolean;
  selectedCount: number;
  estimatedZipBytes?: number;
  isBundling: boolean;
  progress: { completed: number; total: number } | null;
  collections: SmartCollection[];
  onClear: () => void;
  onDownloadZip: () => void;
  onAddToCollection: (collectionId: string) => void;
  onCreateCollection: (name: string) => void;
  onCompareSelected: () => void;
}

export function BatchDownloadBar({
  isSelectMode,
  selectedCount,
  estimatedZipBytes = 0,
  isBundling,
  progress,
  collections,
  onClear,
  onDownloadZip,
  onAddToCollection,
  onCreateCollection,
  onCompareSelected,
}: BatchDownloadBarProps) {
  const [isCollectionPickerOpen, setIsCollectionPickerOpen] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');

  const isVisible = isSelectMode || selectedCount > 0;
  const canCompare = selectedCount === 2 && !isBundling;
  const pct =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  useEffect(() => {
    if (!isVisible || selectedCount === 0) {
      setIsCollectionPickerOpen(false);
    }
  }, [isVisible, selectedCount]);

  const handleCreateCollectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCollectionName.trim() || `Collection (${selectedCount})`;
    onCreateCollection(trimmed);
    setNewCollectionName('');
    setIsCollectionPickerOpen(false);
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="batch-selection-bar"
          initial={{ y: 96, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 96, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          role="region"
          aria-label="Batch selection actions"
          aria-live="polite"
          className="fixed inset-x-3 bottom-[80px] z-40 mx-auto max-w-xl rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)]/95 px-3.5 py-3 text-[var(--pg-ink)] shadow-pg-xl backdrop-blur-xl"
        >
          {/* Inline Existing / New Collection Picker Drawer */}
          <AnimatePresence initial={false}>
            {isCollectionPickerOpen && (
              <motion.div
                key="batch-collection-picker"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="mb-3 space-y-2.5 border-b border-[var(--pg-border)] pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--pg-ink)]">
                      <FolderPlus className="h-3.5 w-3.5 text-[var(--pg-sage)]" aria-hidden="true" />
                      <span>Save {selectedCount} to Collection</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsCollectionPickerOpen(false)}
                      aria-label="Close collection picker"
                      className="flex h-6.5 w-6.5 items-center justify-center rounded-full text-[var(--pg-muted)] hover:bg-[var(--pg-surface-alt)] hover:text-[var(--pg-ink)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Existing local collections */}
                  {collections.length > 0 && (
                    <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pr-1">
                      {collections.map((col) => (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            onAddToCollection(col.id);
                            setIsCollectionPickerOpen(false);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 py-1.5 text-[11px] font-semibold text-[var(--pg-ink)] shadow-xs transition-all hover:border-[var(--pg-sage)] hover:bg-[var(--pg-surface-alt)] active:scale-[0.97] whitespace-nowrap cursor-pointer"
                        >
                          <span className="max-w-[140px] truncate">{col.name}</span>
                          <span className="font-mono text-[10px] font-bold text-[var(--pg-muted)] tabular-nums">
                            {col.pinIds.length}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Create new collection inline form */}
                  <form onSubmit={handleCreateCollectionSubmit} className="flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                      <Plus
                        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pg-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={newCollectionName}
                        onChange={(e) => setNewCollectionName(e.target.value)}
                        placeholder="New collection name…"
                        aria-label="New collection name"
                        className="h-9 w-full rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] pl-8 pr-3 text-xs font-semibold text-[var(--pg-ink)] placeholder-[var(--pg-muted)]/75 focus:border-[var(--pg-sage)] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--pg-sage)] px-3.5 text-xs font-bold text-[var(--pg-sage-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-sage-hover)] active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Create</span>
                    </button>
                  </form>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="space-y-2.5">
            {/* Top Status Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCollectionPickerOpen(false);
                    onClear();
                  }}
                  disabled={isBundling}
                  aria-label="Exit selection mode"
                  title="Exit selection mode"
                  className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] transition-all hover:bg-[var(--pg-surface-alt)] active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <div className="min-w-0 flex items-baseline gap-2">
                  <span className="truncate text-xs font-bold text-[var(--pg-ink)] tabular-nums">
                    {selectedCount > 0
                      ? `${selectedCount} selected`
                      : 'Tap wallpapers to select'}
                  </span>
                  {isBundling && progress ? (
                    <span className="truncate font-mono text-[10px] font-semibold text-[var(--pg-primary)] tabular-nums">
                      PinGrab-Pack.zip · {progress.completed}/{progress.total} ({pct}%)
                    </span>
                  ) : selectedCount > 0 ? (
                    <span className="shrink-0 font-mono text-[10px] font-semibold text-[var(--pg-muted)] tabular-nums">
                      ~{formatEstimatedZipMb(estimatedZipBytes)}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Three Material 3 Working Action Buttons */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {/* 1. Download ZIP -> PinGrab-Pack.zip */}
              <button
                type="button"
                onClick={onDownloadZip}
                disabled={selectedCount === 0 || isBundling}
                className="inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-transparent bg-[var(--pg-primary)] px-2.5 sm:px-3 text-[11px] sm:text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
              >
                {isBundling ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                    <span className="tabular-nums">{pct}%</span>
                  </>
                ) : (
                  <>
                    <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Download ZIP</span>
                  </>
                )}
              </button>

              {/* 2. Add to Collection (existing or new) */}
              <button
                type="button"
                onClick={() => setIsCollectionPickerOpen((prev) => !prev)}
                disabled={selectedCount === 0 || isBundling}
                aria-expanded={isCollectionPickerOpen}
                className={`inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border-[1.5px] px-2.5 sm:px-3 text-[11px] sm:text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer ${
                  isCollectionPickerOpen
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                }`}
              >
                <FolderPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Add to Collection</span>
              </button>

              {/* 3. Compare (2) -> Split-Screen Side-by-Side Modal */}
              <button
                type="button"
                onClick={onCompareSelected}
                disabled={!canCompare}
                title={
                  selectedCount === 2
                    ? 'Compare 2 selected wallpapers side-by-side'
                    : 'Select exactly 2 wallpapers to compare side-by-side'
                }
                className={`inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border-[1.5px] px-2.5 sm:px-3 text-[11px] sm:text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer ${
                  canCompare
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] hover:bg-[var(--pg-sage-hover)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate tabular-nums">Compare (2)</span>
              </button>
            </div>

            {/* Live ZIP Bundling Progress Bar */}
            {isBundling && progress && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--pg-surface-alt)]">
                <div
                  className="h-full rounded-full bg-[var(--pg-primary)] transition-all duration-150"
                  style={{ width: `${Math.max(6, pct)}%` }}
                />
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
