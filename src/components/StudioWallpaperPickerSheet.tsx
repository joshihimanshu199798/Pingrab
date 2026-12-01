import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Compass,
  FolderHeart,
  Heart,
  Image as ImageIcon,
  Link2,
  Loader2,
  Search,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { getTrueResolutionTier } from '../services/cacheService';
import { triggerHaptic } from '../services/hapticService';
import { getFastGridThumbnailUrl } from '../services/imagePrefetchService';
import { buildAutoCuratedSmartCollections } from '../services/smartCollectionsService';
import { PinItem, SmartCollection, StudioLibraryEdit } from '../types/pin';

export type StudioPickerTab = 'discover' | 'library' | 'collections' | 'upload';

interface StudioWallpaperPickerSheetProps {
  isOpen: boolean;
  initialTab?: StudioPickerTab;
  activePinId: string | null;
  discoverPins: PinItem[];
  favorites: PinItem[];
  studioEdits: StudioLibraryEdit[];
  collections: SmartCollection[];
  hasMoreDiscover?: boolean;
  isLoadingMoreDiscover?: boolean;
  onLoadMoreDiscover?: () => Promise<void> | void;
  onSelectPin: (pin: PinItem) => void;
  onSelectStudioEdit?: (edit: StudioLibraryEdit) => void;
  onUploadLocalFile: (file: File) => void;
  onClose: () => void;
}

const PICKER_CATEGORIES: Array<{ id: string; label: string; keywords: string[] }> = [
  { id: 'all', label: 'All', keywords: [] },
  { id: 'amoled', label: 'AMOLED Dark', keywords: ['amoled', 'oled', 'noir', 'black', 'dark'] },
  { id: 'cyberpunk', label: 'Cyberpunk', keywords: ['cyber', 'neon', 'synthwave', 'sci-fi', 'futuristic'] },
  { id: 'glass', label: '3D Glass', keywords: ['glass', 'liquid', '3d', 'chrome', 'crystal', 'refract'] },
  { id: 'minimal', label: 'Minimalist', keywords: ['minimal', 'clean', 'zen', 'matte', 'pastel', 'monochrome'] },
  { id: 'nature', label: 'Nature', keywords: ['nature', 'mountain', 'alpine', 'forest', 'glacier', 'ocean', 'sunset'] },
  { id: 'abstract', label: 'Abstract', keywords: ['abstract', 'gradient', 'wave', 'fluid', 'silk', 'aurora'] },
  { id: 'space', label: 'Space', keywords: ['space', 'galaxy', 'nebula', 'cosmos', 'planet', 'moon', 'star'] },
  { id: 'architecture', label: 'Architecture', keywords: ['architecture', 'brutalist', 'building', 'city', 'tokyo', 'urban'] },
];

function pinMatchesCategory(pin: PinItem, categoryId: string): boolean {
  if (categoryId === 'all') return true;
  if (categoryId === 'amoled' && (pin.isAmoled || (pin.amoledBlackPercent ?? 0) >= 40)) {
    return true;
  }
  const cat = PICKER_CATEGORIES.find((c) => c.id === categoryId);
  if (!cat) return true;
  const haystack = `${pin.title || ''} ${pin.category || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();
  return cat.keywords.some((kw) => haystack.includes(kw));
}

function pinMatchesSearch(pin: PinItem, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const haystack = `${pin.title || ''} ${pin.category || ''} ${(pin.tags || []).join(' ')}`.toLowerCase();
  return q.split(/\s+/).every((token) => haystack.includes(token));
}

export function StudioWallpaperPickerSheet({
  isOpen,
  initialTab = 'discover',
  activePinId,
  discoverPins,
  favorites,
  studioEdits,
  collections,
  hasMoreDiscover = false,
  isLoadingMoreDiscover = false,
  onLoadMoreDiscover,
  onSelectPin,
  onSelectStudioEdit,
  onUploadLocalFile,
  onClose,
}: StudioWallpaperPickerSheetProps) {
  const [activeTab, setActiveTab] = useState<StudioPickerTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [directUrlInput, setDirectUrlInput] = useState('');
  const [isLoadingUrl, setIsLoadingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setUrlError(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Deduplicated full Discover catalog (zero hardcoded 6-item or 24-item cap)
  const uniqueDiscoverPins = useMemo(() => {
    const seen = new Set<string>();
    const list: PinItem[] = [];
    for (const pin of discoverPins) {
      if (!pin?.id || seen.has(pin.id)) continue;
      seen.add(pin.id);
      list.push(pin);
    }
    return list;
  }, [discoverPins]);

  const filteredDiscoverPins = useMemo(() => {
    return uniqueDiscoverPins.filter(
      (pin) => pinMatchesCategory(pin, selectedCategory) && pinMatchesSearch(pin, searchQuery)
    );
  }, [uniqueDiscoverPins, selectedCategory, searchQuery]);

  // Auto-curated smart collections built from user's Library & Studio edits
  const autoSmartCollections = useMemo(
    () => buildAutoCuratedSmartCollections(favorites, studioEdits).filter((c) => c.pins.length > 0),
    [favorites, studioEdits]
  );

  // Lookup map to resolve pin IDs inside custom collections
  const pinById = useMemo(() => {
    const map = new Map<string, PinItem>();
    for (const p of uniqueDiscoverPins) map.set(p.id, p);
    for (const p of favorites) map.set(p.id, p);
    return map;
  }, [uniqueDiscoverPins, favorites]);

  const resolvedCustomCollections = useMemo(() => {
    return collections.map((col) => {
      const items: PinItem[] = [];
      const seen = new Set<string>();
      for (const id of col.pinIds) {
        if (seen.has(id)) continue;
        const found = pinById.get(id);
        if (found) {
          seen.add(id);
          items.push(found);
        }
      }
      return {
        ...col,
        resolvedPins: items,
      };
    });
  }, [collections, pinById]);

  const savedLibraryCount = favorites.length + studioEdits.length;
  const totalCollectionsCount = collections.length + autoSmartCollections.length;

  const handleLoadDirectUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = directUrlInput.trim();
    setUrlError(null);
    if (!cleaned) {
      setUrlError('Paste a direct image URL starting with https:// or http://');
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(cleaned);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Invalid protocol');
      }
    } catch {
      setUrlError('Please enter a valid http:// or https:// image URL.');
      return;
    }

    setIsLoadingUrl(true);
    try {
      const loadImageDims = (src: string, withCors: boolean) =>
        new Promise<{ width: number; height: number }>((resolve, reject) => {
          const img = new Image();
          if (withCors) img.crossOrigin = 'anonymous';
          img.referrerPolicy = 'no-referrer';
          img.onload = () => {
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              resolve({ width: img.naturalWidth, height: img.naturalHeight });
            } else {
              reject(new Error('Invalid image dimensions'));
            }
          };
          img.onerror = () => reject(new Error('Image load error'));
          img.src = src;
        });

      let dims: { width: number; height: number } | null = null;
      try {
        dims = await loadImageDims(cleaned, true);
      } catch {
        try {
          dims = await loadImageDims(cleaned, false);
        } catch {
          // Optional same-origin proxy fallback if remote host blocks hotlinking
          dims = await loadImageDims(
            `/api/download?url=${encodeURIComponent(cleaned)}&inline=1`,
            false
          );
        }
      }

      const rawName = decodeURIComponent(parsed.pathname.split('/').pop() || '')
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .trim();

      const customPin: PinItem = {
        id: `url-${Date.now()}`,
        title: rawName || 'Imported Web Wallpaper',
        imageUrl: cleaned,
        fallbackUrl: cleaned,
        width: dims.width,
        height: dims.height,
        dominantColor: '#171717',
        sourceUrl: cleaned,
        isHdOriginal: Math.max(dims.width, dims.height) >= 1440,
        category: 'custom-url',
        tags: ['url', 'imported'],
      };

      triggerHaptic(18);
      onSelectPin(customPin);
      setDirectUrlInput('');
      onClose();
    } catch {
      setUrlError(
        'Could not load that image. Make sure the link points directly to a JPG, PNG, or WEBP image.'
      );
    } finally {
      setIsLoadingUrl(false);
    }
  };

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      triggerHaptic(18);
      onUploadLocalFile(file);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-choose-wallpaper-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--pg-backdrop)] p-0 sm:p-4 backdrop-blur-sm animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[88dvh] sm:h-[82dvh] max-h-[760px] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px] border border-[var(--pg-border)] bg-[var(--pg-surface)] shadow-pg-xl transition-colors duration-200"
      >
        {/* Hidden local file input inside sheet */}
        <input
          ref={localFileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              triggerHaptic(18);
              onUploadLocalFile(file);
              onClose();
            }
            e.target.value = '';
          }}
          className="hidden"
        />

        {/* Mobile Sheet Drag Handle */}
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 mb-0.5 h-1 w-9 rounded-full bg-[var(--pg-ink)]/15 sm:hidden"
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2.5 sm:px-5 sm:pt-4">
          <div className="min-w-0">
            <h2
              id="studio-choose-wallpaper-title"
              className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--pg-ink)]"
            >
              Choose Wallpaper to Edit
            </h2>
            <p className="text-[11px] text-[var(--pg-muted)]">
              Browse the full Discover catalog, your Library, Collections, or import your own
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Choose Wallpaper to Edit"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)] text-[var(--pg-ink)] transition-colors hover:bg-[var(--pg-surface-white)] active:scale-95 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* 4 Material 3 Tabs with Live Counts */}
        <div
          role="tablist"
          aria-label="Wallpaper source tabs"
          className="flex items-center gap-1 overflow-x-auto border-b border-[var(--pg-border-subtle)] px-3 pb-2.5 sm:px-5 no-scrollbar"
        >
          {(
            [
              {
                id: 'discover',
                label: 'All Discover',
                count: uniqueDiscoverPins.length,
                Icon: Compass,
              },
              {
                id: 'library',
                label: 'Saved Library',
                count: savedLibraryCount,
                Icon: Bookmark,
              },
              {
                id: 'collections',
                label: 'Collections',
                count: totalCollectionsCount,
                Icon: FolderHeart,
              },
              {
                id: 'upload',
                label: 'Upload / URL',
                count: null,
                Icon: Upload,
              },
            ] as const
          ).map(({ id, label, count, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic(10);
                  setActiveTab(id);
                }}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm'
                    : 'bg-[var(--pg-surface-alt)]/75 text-[var(--pg-muted)] hover:bg-[var(--pg-surface-alt)] hover:text-[var(--pg-ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
                {count !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
                      active
                        ? 'bg-black/15 text-[var(--pg-primary-ink)]'
                        : 'bg-[var(--pg-surface)] text-[var(--pg-ink)]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 pb-safe">
          {/* TAB 1: ALL DISCOVER */}
          {activeTab === 'discover' && (
            <div className="space-y-3.5">
              {/* Live Search Input */}
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pg-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search loaded Discover wallpapers by title, vibe, or tag…"
                  aria-label="Search loaded Discover wallpapers"
                  className="h-10 w-full rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/65 pl-10 pr-9 text-xs font-medium text-[var(--pg-ink)] placeholder:text-[var(--pg-muted)] focus:border-[var(--pg-primary)] focus:bg-[var(--pg-surface-white)] focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--pg-surface)] text-[var(--pg-muted)] hover:text-[var(--pg-ink)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {PICKER_CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        setSelectedCategory(cat.id);
                      }}
                      aria-pressed={active}
                      className={`inline-flex h-7.5 shrink-0 items-center rounded-full px-3 text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[var(--pg-ink)] text-[var(--pg-canvas)] shadow-xs'
                          : 'border border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)]/55 text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Result Count Readout */}
              <div className="flex items-center justify-between text-[11px] text-[var(--pg-muted)]">
                <span className="tabular-nums">
                  Showing <strong className="text-[var(--pg-ink)]">{filteredDiscoverPins.length}</strong>{' '}
                  of <strong className="text-[var(--pg-ink)]">{uniqueDiscoverPins.length}</strong>{' '}
                  wallpapers
                </span>
                {(searchQuery || selectedCategory !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                    }}
                    className="font-semibold text-[var(--pg-primary)] hover:underline cursor-pointer"
                  >
                    Clear filters
                  </button>
                )}
              </div>

              {/* Full Portrait Grid (No 6-item cap!) */}
              {filteredDiscoverPins.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/35 py-10 px-4 text-center">
                  <ImageIcon className="h-7 w-7 text-[var(--pg-muted)] opacity-65" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[var(--pg-ink)]">
                    No wallpapers match your filter
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                    }}
                    className="inline-flex h-8 items-center rounded-full bg-[var(--pg-primary)] px-3.5 text-[11px] font-semibold text-[var(--pg-primary-ink)] cursor-pointer"
                  >
                    Show All Discover
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {filteredDiscoverPins.map((pin) => {
                    const isSelected = activePinId === pin.id;
                    const tier = getTrueResolutionTier(pin.width || 1080, pin.height || 1920);
                    return (
                      <button
                        key={pin.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(14);
                          onSelectPin(pin);
                          onClose();
                        }}
                        aria-label={`Edit ${pin.title} in Studio`}
                        aria-pressed={isSelected}
                        className={`group relative aspect-[9/19.5] w-full overflow-hidden rounded-2xl bg-[var(--pg-surface-alt)] transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                          isSelected
                            ? 'ring-2 ring-[var(--pg-primary)] ring-offset-2 ring-offset-[var(--pg-surface)] shadow-pg-md'
                            : 'border border-[var(--pg-border-subtle)] hover:border-[var(--pg-ink)]/35'
                        }`}
                      >
                        <img
                          src={getFastGridThumbnailUrl(pin)}
                          alt={pin.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
                        />
                        <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-white backdrop-blur-md">
                          {tier}
                        </span>
                        {isSelected && (
                          <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-sm">
                            <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Load More Button */}
              {hasMoreDiscover && onLoadMoreDiscover && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={isLoadingMoreDiscover}
                    onClick={() => void onLoadMoreDiscover()}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/80 px-5 text-xs font-semibold text-[var(--pg-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-primary)] hover:text-[var(--pg-primary-ink)] hover:border-transparent active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    {isLoadingMoreDiscover ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Loading More…</span>
                      </>
                    ) : (
                      <span>Load More Wallpapers</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SAVED LIBRARY (Favorites + Saved Studio Edits) */}
          {activeTab === 'library' && (
            <div className="space-y-5">
              {savedLibraryCount === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/35 py-12 px-4 text-center">
                  <Heart className="h-8 w-8 text-[var(--pg-muted)] opacity-60" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--pg-ink)]">
                      Your Saved Library is empty
                    </p>
                    <p className="text-[11px] text-[var(--pg-muted)]">
                      Favorite wallpapers in Discover or save custom Studio edits to access them here.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('discover')}
                      className="inline-flex h-8.5 items-center rounded-full bg-[var(--pg-primary)] px-4 text-xs font-semibold text-[var(--pg-primary-ink)] cursor-pointer"
                    >
                      Browse Discover
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('upload')}
                      className="inline-flex h-8.5 items-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] px-4 text-xs font-semibold text-[var(--pg-ink)] cursor-pointer"
                    >
                      Upload Photo
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Saved Studio Edits */}
                  {studioEdits.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--pg-ink)]">
                          <Sliders className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                          <span>Saved Studio Edits</span>
                        </span>
                        <span className="font-mono text-[11px] text-[var(--pg-muted)] tabular-nums">
                          {studioEdits.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                        {studioEdits.map((entry) => (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic(14);
                              if (onSelectStudioEdit) {
                                onSelectStudioEdit(entry);
                              } else {
                                onSelectPin({
                                  id: entry.sourcePinId || entry.id,
                                  title: entry.title,
                                  imageUrl: entry.sourceImageUrl || entry.previewDataUrl,
                                  fallbackUrl: entry.sourceFallbackUrl || entry.previewDataUrl,
                                  width: entry.width,
                                  height: entry.height,
                                  dominantColor: entry.dominantColor || '#171717',
                                  sourceUrl: '',
                                  isHdOriginal: true,
                                });
                              }
                              onClose();
                            }}
                            aria-label={`Reopen Studio edit ${entry.title}`}
                            className="group relative aspect-[9/19.5] w-full overflow-hidden rounded-2xl border border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)] text-left transition-all hover:border-[var(--pg-primary)] active:scale-[0.97] cursor-pointer"
                          >
                            <img
                              src={entry.previewDataUrl || entry.sourceFallbackUrl || entry.sourceImageUrl}
                              alt={entry.title}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/82 via-black/35 to-transparent"
                            />
                            <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5">
                              <span className="inline-block max-w-full truncate rounded-full bg-[var(--pg-primary)]/90 px-1.5 py-0.5 text-[8.5px] font-bold text-white">
                                {entry.presetLabel}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Favorited Wallpapers */}
                  {favorites.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--pg-ink)]">
                          <Heart className="h-3.5 w-3.5 text-rose-500 fill-current" aria-hidden="true" />
                          <span>Favorited Wallpapers</span>
                        </span>
                        <span className="font-mono text-[11px] text-[var(--pg-muted)] tabular-nums">
                          {favorites.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                        {favorites.map((pin) => {
                          const isSelected = activePinId === pin.id;
                          return (
                            <button
                              key={pin.id}
                              type="button"
                              onClick={() => {
                                triggerHaptic(14);
                                onSelectPin(pin);
                                onClose();
                              }}
                              aria-label={`Edit favorite ${pin.title}`}
                              aria-pressed={isSelected}
                              className={`group relative aspect-[9/19.5] w-full overflow-hidden rounded-2xl bg-[var(--pg-surface-alt)] transition-all active:scale-[0.97] cursor-pointer ${
                                isSelected
                                  ? 'ring-2 ring-[var(--pg-primary)] ring-offset-2 ring-offset-[var(--pg-surface)] shadow-pg-md'
                                  : 'border border-[var(--pg-border-subtle)] hover:border-[var(--pg-ink)]/35'
                              }`}
                            >
                              <img
                                src={getFastGridThumbnailUrl(pin)}
                                alt={pin.title}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                              {isSelected && (
                                <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-sm">
                                  <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: COLLECTIONS (Custom + Auto-Curated Smart Collections) */}
          {activeTab === 'collections' && (
            <div className="space-y-5">
              {resolvedCustomCollections.length === 0 && autoSmartCollections.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/35 py-12 px-4 text-center">
                  <FolderHeart className="h-8 w-8 text-[var(--pg-muted)] opacity-60" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--pg-ink)]">
                      No collections yet
                    </p>
                    <p className="text-[11px] text-[var(--pg-muted)]">
                      Create custom collections or favorite wallpapers to unlock auto-curated Smart Collections.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('discover')}
                    className="inline-flex h-8.5 items-center rounded-full bg-[var(--pg-primary)] px-4 text-xs font-semibold text-[var(--pg-primary-ink)] cursor-pointer"
                  >
                    Browse Discover
                  </button>
                </div>
              ) : (
                <>
                  {/* Custom Collections */}
                  {resolvedCustomCollections.map((col) => (
                    <div key={col.id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-xs font-bold text-[var(--pg-ink)]">
                            {col.name}
                          </h3>
                          {col.description && (
                            <p className="truncate text-[10.5px] text-[var(--pg-muted)]">
                              {col.description}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full bg-[var(--pg-surface-alt)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--pg-muted)] tabular-nums">
                          {col.resolvedPins.length}
                        </span>
                      </div>
                      {col.resolvedPins.length === 0 ? (
                        <p className="rounded-xl bg-[var(--pg-surface-alt)]/45 px-3 py-2 text-[11px] text-[var(--pg-muted)]">
                          No wallpapers added to this collection yet.
                        </p>
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {col.resolvedPins.map((pin) => {
                            const isSelected = activePinId === pin.id;
                            return (
                              <button
                                key={`${col.id}-${pin.id}`}
                                type="button"
                                onClick={() => {
                                  triggerHaptic(14);
                                  onSelectPin(pin);
                                  onClose();
                                }}
                                aria-label={`Edit ${pin.title} from ${col.name}`}
                                aria-pressed={isSelected}
                                className={`group relative aspect-[9/19.5] w-full overflow-hidden rounded-xl bg-[var(--pg-surface-alt)] transition-all active:scale-[0.97] cursor-pointer ${
                                  isSelected
                                    ? 'ring-2 ring-[var(--pg-primary)] ring-offset-2 ring-offset-[var(--pg-surface)]'
                                    : 'border border-[var(--pg-border-subtle)]'
                                }`}
                              >
                                <img
                                  src={getFastGridThumbnailUrl(pin)}
                                  alt={pin.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                                {isSelected && (
                                  <span className="absolute top-1.5 right-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]">
                                    <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Auto-Curated Smart Collections */}
                  {autoSmartCollections.length > 0 && (
                    <div className="space-y-4 pt-1">
                      <div className="flex items-center gap-1.5 border-t border-[var(--pg-border-subtle)] pt-3">
                        <Sparkles className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--pg-muted)]">
                          Auto-Curated Smart Collections
                        </span>
                      </div>
                      {autoSmartCollections.map((smart) => (
                        <div key={smart.id} className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                aria-hidden="true"
                                style={{ backgroundColor: smart.accentHex }}
                                className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-[var(--pg-border)]"
                              />
                              <div className="min-w-0">
                                <h3 className="truncate text-xs font-bold text-[var(--pg-ink)]">
                                  {smart.title}
                                </h3>
                                <p className="truncate text-[10.5px] text-[var(--pg-muted)]">
                                  {smart.subtitle}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 rounded-full bg-[var(--pg-surface-alt)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--pg-muted)] tabular-nums">
                              {smart.pins.length}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                            {smart.pins.map((pin) => {
                              const isSelected = activePinId === pin.id;
                              const linkedEdit = smart.studioEditByPinId?.[pin.id];
                              return (
                                <button
                                  key={`${smart.id}-${pin.id}`}
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic(14);
                                    if (linkedEdit && onSelectStudioEdit) {
                                      onSelectStudioEdit(linkedEdit);
                                    } else {
                                      onSelectPin(pin);
                                    }
                                    onClose();
                                  }}
                                  aria-label={`Edit ${pin.title} from ${smart.title}`}
                                  aria-pressed={isSelected}
                                  className={`group relative aspect-[9/19.5] w-full overflow-hidden rounded-xl bg-[var(--pg-surface-alt)] transition-all active:scale-[0.97] cursor-pointer ${
                                    isSelected
                                      ? 'ring-2 ring-[var(--pg-primary)] ring-offset-2 ring-offset-[var(--pg-surface)]'
                                      : 'border border-[var(--pg-border-subtle)]'
                                  }`}
                                >
                                  <img
                                    src={getFastGridThumbnailUrl(pin)}
                                    alt={pin.title}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                  {isSelected && (
                                    <span className="absolute top-1.5 right-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]">
                                      <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 4: UPLOAD / URL */}
          {activeTab === 'upload' && (
            <div className="space-y-5">
              {/* Local Device File Upload Card */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={handleFileDrop}
                className={`flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed p-7 text-center transition-all ${
                  isDraggingFile
                    ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)]/10'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/45 hover:border-[var(--pg-primary)]/60'
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--pg-primary)]/15 text-[var(--pg-primary)]">
                  <Upload className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--pg-ink)]">
                    Upload Photo from Device
                  </h3>
                  <p className="max-w-xs text-[11.5px] text-[var(--pg-muted)]">
                    Import any photo from your gallery or drop an image here. Stays 100% private on your device.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => localFileInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--pg-primary)] px-5 text-xs font-semibold text-[var(--pg-primary-ink)] shadow-pg-primary transition-all hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Choose Local Photo</span>
                </button>
              </div>

              {/* Paste Direct Image URL */}
              <form
                onSubmit={(e) => void handleLoadDirectUrl(e)}
                className="space-y-2.5 rounded-3xl border border-[var(--pg-border-subtle)] bg-[var(--pg-surface-alt)]/45 p-4 sm:p-5"
              >
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                  <label
                    htmlFor="studio-direct-image-url"
                    className="text-xs font-bold text-[var(--pg-ink)]"
                  >
                    Paste Direct Image URL
                  </label>
                </div>
                <p className="text-[11px] text-[var(--pg-muted)]">
                  Load any direct JPG, PNG, or WEBP wallpaper link straight into the Studio canvas.
                </p>
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    id="studio-direct-image-url"
                    type="url"
                    value={directUrlInput}
                    onChange={(e) => {
                      setDirectUrlInput(e.target.value);
                      if (urlError) setUrlError(null);
                    }}
                    placeholder="https://i.redd.it/example-wallpaper.jpg"
                    className="h-10 flex-1 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] px-4 text-xs font-medium text-[var(--pg-ink)] placeholder:text-[var(--pg-muted)] focus:border-[var(--pg-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isLoadingUrl || !directUrlInput.trim()}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--pg-ink)] px-5 text-xs font-semibold text-[var(--pg-canvas)] transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                  >
                    {isLoadingUrl ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Loading…</span>
                      </>
                    ) : (
                      <span>Load Image</span>
                    )}
                  </button>
                </div>
                {urlError && (
                  <p role="alert" className="text-[11px] font-medium text-rose-500">
                    {urlError}
                  </p>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
