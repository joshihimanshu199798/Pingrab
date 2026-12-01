import { CheckSquare, Loader2, Smartphone, Sparkles, Tag } from 'lucide-react';
import { AspectFilter, SortOption } from '../types/pin';

interface FilterStripProps {
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  aspectFilter: AspectFilter;
  onAspectChange: (aspect: AspectFilter) => void;
  hdOnly: boolean;
  onToggleHdOnly: () => void;
  lockscreenSim: boolean;
  onToggleLockscreenSim: () => void;
  totalCount: number;
  rawTotalCount: number;
  hasMore: boolean;
  selectedCount: number;
  onSelectTop10: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  availableTags: Array<{ tag: string; count: number }>;
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
  isTagging: boolean;
}

const SORT_OPTIONS: Array<{ value: SortOption; label: string }> = [
  { value: 'fresh', label: 'Fresh Mix' },
  { value: 'popular', label: 'Popular' },
  { value: 'newest', label: 'Newest' },
  { value: 'amoled', label: 'AMOLED %' },
  { value: 'vertical-first', label: '9:16 Vertical' },
  { value: 'highest-res', label: 'Highest 4K' },
  { value: 'best-match', label: 'Best Match' },
];

const ASPECT_OPTIONS: Array<{ value: AspectFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'phone-9-16', label: '9:16 Phone' },
  { value: 'portrait', label: 'Portrait' },
  { value: 'square', label: 'Square' },
  { value: 'landscape', label: 'Desktop' },
];

export function FilterStrip({
  sortBy,
  onSortChange,
  aspectFilter,
  onAspectChange,
  hdOnly,
  onToggleHdOnly,
  lockscreenSim,
  onToggleLockscreenSim,
  totalCount,
  rawTotalCount,
  hasMore,
  selectedCount,
  onSelectTop10,
  onSelectAll,
  onClearSelection,
  availableTags,
  activeTag,
  onSelectTag,
  isTagging,
}: FilterStripProps) {
  const topTags = availableTags.slice(0, 12);
  const displayedTags =
    activeTag && !topTags.some((t) => t.tag.toLowerCase() === activeTag.toLowerCase())
      ? [
          {
            tag: activeTag,
            count:
              availableTags.find((t) => t.tag.toLowerCase() === activeTag.toLowerCase())
                ?.count ?? 1,
          },
          ...topTags,
        ]
      : topTags;

  return (
    <section
      aria-label="Wallpaper filter and ranking controls"
      className="mx-auto max-w-[1440px] px-4 pt-5 pb-4 sm:px-6 lg:px-8"
    >
      <div className="rounded-[24px] border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)] p-4 shadow-pg-lg">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Left group: Sort & Aspect Filter */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Sort Dropdown */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="sort-select"
                className="text-xs font-extrabold text-[var(--pg-muted)] whitespace-nowrap shrink-0"
              >
                Sort:
              </label>
              <select
                id="sort-select"
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as SortOption)}
                className="h-9 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-xs font-bold text-[var(--pg-ink)] focus:border-[var(--pg-sage)] focus:outline-none"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <span
              className="hidden h-5 w-[1.5px] bg-[var(--pg-border-subtle)] sm:inline-block"
              aria-hidden="true"
            />

            {/* Aspect Ratio Segmented Control */}
            <div
              className="flex flex-wrap items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-alt)] p-1"
              role="group"
              aria-label="Aspect ratio filter"
            >
              {ASPECT_OPTIONS.map((opt) => {
                const active = aspectFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onAspectChange(opt.value)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] cursor-pointer ${
                      active
                        ? 'border-[1.5px] border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-pg-sm'
                        : 'border-[1.5px] border-transparent text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right group: Lockscreen Sim, HD Originals Toggle, Result Count, Select Top 10 */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end">
            <button
              type="button"
              role="switch"
              aria-checked={lockscreenSim}
              onClick={onToggleLockscreenSim}
              title="Overlay a live mobile lockscreen clock on every wallpaper card in the grid"
              className={`flex h-9 items-center gap-2 rounded-full border-[1.5px] px-3.5 text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
                lockscreenSim
                  ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]'
                  : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lockscreen Sim</span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={hdOnly}
              onClick={onToggleHdOnly}
              className={`flex h-9 items-center gap-2 rounded-full border-[1.5px] px-3.5 text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
                hdOnly
                  ? 'border-[var(--pg-amber)] bg-[var(--pg-amber)] text-[var(--pg-amber-ink)]'
                  : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>HD Originals Only</span>
            </button>

            <span className="font-mono text-xs font-bold text-[var(--pg-muted)] tabular-nums whitespace-nowrap shrink-0">
              {totalCount !== rawTotalCount
                ? `${totalCount} of ${rawTotalCount}${hasMore ? '+' : ''} wallpapers`
                : `${rawTotalCount}${hasMore ? '+' : ''} wallpapers`}
            </span>

            <div className="flex items-center gap-2">
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="h-9 rounded-full border-[1.5px] border-[var(--pg-primary)] bg-[var(--pg-primary)] px-3.5 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear ({selectedCount})
                </button>
              )}

              <button
                type="button"
                onClick={onSelectTop10}
                disabled={totalCount === 0}
                className="flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-[var(--pg-sage)] bg-[var(--pg-sage)] px-3.5 text-xs font-bold text-[var(--pg-sage-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-sage-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Select Top 10</span>
              </button>

              {totalCount > 10 && (
                <button
                  type="button"
                  onClick={onSelectAll}
                  className="h-9 rounded-full border-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all duration-200 hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Select All ({totalCount})
                </button>
              )}
            </div>
          </div>
        </div>

        {(displayedTags.length > 0 || isTagging) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t-[1.5px] border-[var(--pg-border-subtle)] pt-3">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter by AI visual tags"
            >
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--pg-muted)] whitespace-nowrap shrink-0">
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Visual Tags:</span>
              </span>

              <button
                type="button"
                onClick={() => onSelectTag(null)}
                className={`rounded-full border-[1.5px] px-3 py-1 text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTag === null
                    ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                }`}
              >
                All
              </button>

              {displayedTags.map(({ tag, count }) => {
                const isActive = activeTag?.toLowerCase() === tag.toLowerCase();
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectTag(isActive ? null : tag)}
                    className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-xs font-bold shadow-pg-sm transition-all duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)]'
                        : 'border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                    }`}
                  >
                    <span>{tag}</span>
                    <span className="font-mono text-[10px] opacity-75 tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>

            {isTagging && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--pg-muted)] whitespace-nowrap shrink-0">
                <Loader2 className="h-3 w-3 animate-spin text-[var(--pg-sage)]" aria-hidden="true" />
                <span>Analyzing wallpaper tags…</span>
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
