import { Compass, FolderHeart, LayoutGrid, Sliders } from 'lucide-react';
import { AppTab } from '../types/pin';
export type { PackDeviceOrientation, WallpaperCategoryPack } from './BottomNavBarData';

interface BottomNavBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  favoritesCount: number;
}

export function BottomNavBar({
  activeTab,
  onSelectTab,
  favoritesCount,
}: BottomNavBarProps) {
  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: typeof Compass;
    badge?: number | string;
  }> = [
    {
      id: 'explore',
      label: 'Discover',
      icon: Compass,
    },
    {
      id: 'categories',
      label: 'Collections',
      icon: LayoutGrid,
    },
    {
      id: 'studio',
      label: 'Studio',
      icon: Sliders,
    },
    {
      id: 'favorites',
      label: 'Library',
      icon: FolderHeart,
      badge: favoritesCount > 0 ? favoritesCount : undefined,
    },
  ];

  return (
    <nav
      aria-label="PinGrab primary bottom navigation"
      className="fixed inset-x-0 bottom-0 z-30 h-[calc(66px+env(safe-area-inset-bottom,0px))] w-full border-t-[1.5px] border-[var(--pg-border)] bg-[var(--pg-surface)]/95 backdrop-blur-md px-1.5 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))] shadow-pg-lg transition-colors duration-200"
    >
      <div className="mx-auto grid h-[52px] w-full max-w-lg grid-cols-4 gap-1.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`group relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-[18px] border-[1.5px] px-1.5 py-1.5 text-xs font-bold transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-sage)] cursor-pointer ${
                isActive
                  ? 'border-[var(--pg-sage)] bg-[var(--pg-sage)] text-[var(--pg-sage-ink)] shadow-pg-sm'
                  : 'border-transparent bg-transparent text-[var(--pg-muted)] hover:bg-[var(--pg-surface-alt)] hover:text-[var(--pg-ink)]'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon
                  className="h-4.5 w-4.5 transition-transform duration-150 group-hover:scale-105"
                  aria-hidden="true"
                />
                {item.badge !== undefined && (
                  <span
                    className={`absolute -top-1.5 -right-3.5 inline-flex min-w-[17px] items-center justify-center rounded-full px-1 py-0.5 font-mono text-[8px] font-bold leading-none tabular-nums ${
                      isActive
                        ? 'bg-white text-[var(--pg-ink)]'
                        : 'bg-[var(--pg-primary)] text-[var(--pg-primary-ink)]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="truncate text-[10px] sm:text-[11px] font-bold tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
