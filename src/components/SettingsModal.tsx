import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  Eye,
  HardDrive,
  Home,
  LayoutGrid,
  Loader2,
  Lock,
  MonitorSmartphone,
  Moon,
  Palette,
  RefreshCw,
  Sliders,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  getLocalStorageUsageStats,
  LocalStorageUsageStats,
} from '../services/cacheService';
import { getOfflineLibraryCacheStats } from '../services/pwaLibraryCacheService';
import {
  DEVICE_PROFILES,
  DOWNLOAD_FORMAT_OPTIONS,
  formatRatioFromDimensions,
} from '../services/themeAccentService';
import {
  DefaultPreviewMode,
  DeviceProfileId,
  GridDensity,
  ThemeVariant,
  UserSettings,
} from '../types/pin';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: UserSettings;
  onUpdateSettings: (next: Partial<UserSettings>) => void;
  favoritesCount: number;
  customCollectionsCount: number;
  studioEditsCount: number;
  activeDynamicAccentHex?: string;
  onClearAllCache: () => void;
  onClearSearchCache?: () => void;
  onClearSearchHistory?: () => void;
  onClearDownloadHistory?: () => void;
  onClearRecentlyViewed?: () => void;
  onExportStashJson?: () => void;
  onImportStashJson?: (file: File) => void;
  onSyncOfflineLibrary?: () => Promise<number>;
}

const MANUAL_ACCENT_SWATCHES = [
  { name: 'Terracotta', hex: '#C86D51' },
  { name: 'Sage', hex: '#526A53' },
  { name: 'Cobalt', hex: '#3B82F6' },
  { name: 'Ochre', hex: '#D99B52' },
  { name: 'Crimson', hex: '#D9465F' },
  { name: 'Violet', hex: '#7C5CFA' },
];

function formatStorageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface M3SwitchRowProps {
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  trailingPreview?: React.ReactNode;
}

function M3SwitchRow({
  title,
  subtitle,
  checked,
  onChange,
  trailingPreview,
}: M3SwitchRowProps) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-[var(--pg-ink)]">{title}</span>
          {trailingPreview}
        </div>
        <p className="mt-0.5 text-[11px] font-medium text-[var(--pg-muted)] leading-snug">
          {subtitle}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pg-primary)] ${
          checked
            ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)]'
            : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full shadow-sm transition-transform duration-200 ${
            checked
              ? 'translate-x-[22px] bg-[var(--pg-primary-ink)]'
              : 'translate-x-[3px] bg-[var(--pg-muted)]'
          }`}
        />
      </button>
    </div>
  );
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  favoritesCount,
  customCollectionsCount,
  studioEditsCount,
  activeDynamicAccentHex,
  onClearAllCache,
  onExportStashJson,
  onImportStashJson,
  onSyncOfflineLibrary,
}) => {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [storageStats, setStorageStats] = useState<LocalStorageUsageStats>(() =>
    getLocalStorageUsageStats()
  );
  const [cacheJustCleared, setCacheJustCleared] = useState(false);
  const [offlineCachedCount, setOfflineCachedCount] = useState<number | null>(null);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);

  // Refresh real localStorage usage & PWA Cache Storage count whenever Settings opens
  useEffect(() => {
    if (!isOpen) return;
    setStorageStats(getLocalStorageUsageStats());
    void getOfflineLibraryCacheStats().then((stats) => {
      if (stats.cacheSupported) setOfflineCachedCount(stats.cachedAssets);
    });
  }, [isOpen, favoritesCount, customCollectionsCount, studioEditsCount, cacheJustCleared]);

  const activeThemeMode: 'light' | 'amoled' | 'system' | 'alpine-snow' | 'midnight-ridge' | 'nanda-devi' =
    settings.themeVariant === 'light' ||
    settings.themeVariant === 'alpine-snow' ||
    settings.themeVariant === 'midnight-ridge' ||
    settings.themeVariant === 'nanda-devi' ||
    settings.themeVariant === 'system'
      ? settings.themeVariant
      : 'amoled';

  const activeFormatSpec = useMemo(
    () =>
      DOWNLOAD_FORMAT_OPTIONS.find((f) => f.id === settings.downloadFormat) ||
      DOWNLOAD_FORMAT_OPTIONS[0],
    [settings.downloadFormat]
  );

  const calibratedRatio = useMemo(
    () => formatRatioFromDimensions(settings.deviceWidth, settings.deviceHeight),
    [settings.deviceWidth, settings.deviceHeight]
  );

  const sampleFilename = useMemo(() => {
    const ext = activeFormatSpec.ext;
    if (settings.smartFilename) {
      return `PinGrab-Obsidian-Dunes-${settings.deviceWidth}x${settings.deviceHeight}.${ext}`;
    }
    return `obsidian-dunes-01.${ext}`;
  }, [activeFormatSpec.ext, settings.smartFilename, settings.deviceWidth, settings.deviceHeight]);

  if (!isOpen) return null;

  const handleSelectDeviceProfile = (id: DeviceProfileId) => {
    const preset = DEVICE_PROFILES.find((p) => p.id === id);
    if (!preset) return;
    if (id === 'custom') {
      onUpdateSettings({ deviceProfileId: 'custom' });
    } else {
      onUpdateSettings({
        deviceProfileId: id,
        deviceWidth: preset.width,
        deviceHeight: preset.height,
      });
    }
  };

  const handleCustomDimensionChange = (axis: 'width' | 'height', rawValue: string) => {
    const parsed = parseInt(rawValue, 10);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.max(320, Math.min(7680, parsed));
    if (axis === 'width') {
      onUpdateSettings({ deviceProfileId: 'custom', deviceWidth: clamped });
    } else {
      onUpdateSettings({ deviceProfileId: 'custom', deviceHeight: clamped });
    }
  };

  const handleClearCacheClick = () => {
    onClearAllCache();
    setCacheJustCleared(true);
    setStorageStats(getLocalStorageUsageStats());
    window.setTimeout(() => setCacheJustCleared(false), 1800);
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pingrab-settings-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--pg-backdrop)] backdrop-blur-sm sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[92vh] sm:max-h-[88vh] bg-[var(--pg-surface)] border-t sm:border border-[var(--pg-border)] rounded-t-[28px] sm:rounded-[28px] overflow-hidden flex flex-col shadow-pg-xl text-[var(--pg-ink)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--pg-border)] bg-[var(--pg-surface)]">
          <div className="min-w-0">
            <h2
              id="pingrab-settings-title"
              className="font-display text-lg font-bold tracking-tight text-[var(--pg-ink)]"
            >
              Settings
            </h2>
            <p className="text-xs text-[var(--pg-muted)]">
              Display calibration, Material You theming &amp; local storage
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] text-[var(--pg-ink)] transition-colors hover:bg-[var(--pg-surface-alt)] active:scale-95 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Control Center Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-7">
          {/* SECTION 1: DEVICE RESOLUTION & DISPLAY CALIBRATION */}
          <section aria-labelledby="settings-section-device" className="space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3
                id="settings-section-device"
                className="flex items-center gap-2 font-display text-sm font-bold text-[var(--pg-ink)]"
              >
                <Smartphone className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                <span>Device Resolution &amp; Display</span>
              </h3>
              <span className="font-mono text-[11px] font-semibold text-[var(--pg-muted)] tabular-nums">
                {settings.deviceWidth} × {settings.deviceHeight} · {calibratedRatio}
              </span>
            </div>

            {/* My Device Profile */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--pg-muted)]">
                  My Device Profile
                </span>
                <span className="text-[11px] text-[var(--pg-muted)]">
                  Auto-fits Studio crops
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {DEVICE_PROFILES.map((profile) => {
                  const active = settings.deviceProfileId === profile.id;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => handleSelectDeviceProfile(profile.id)}
                      aria-pressed={active}
                      className={`flex min-h-[48px] flex-col items-start justify-center rounded-2xl border px-3.5 py-2 text-left transition-all active:scale-[0.98] cursor-pointer ${
                        active
                          ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm'
                          : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/70 text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                      }`}
                    >
                      <span className="w-full truncate text-xs font-bold tabular-nums">
                        {profile.label}
                      </span>
                      <span
                        className={`text-[10px] font-medium ${
                          active ? 'opacity-85' : 'text-[var(--pg-muted)]'
                        }`}
                      >
                        {profile.id === 'custom'
                          ? `${settings.deviceWidth}×${settings.deviceHeight} (${calibratedRatio})`
                          : `Aspect ${profile.ratioLabel}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {settings.deviceProfileId === 'custom' && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-[var(--pg-muted)]">
                      Custom Width (px)
                    </span>
                    <input
                      type="number"
                      min={320}
                      max={7680}
                      step={10}
                      value={settings.deviceWidth}
                      onChange={(e) => handleCustomDimensionChange('width', e.target.value)}
                      className="h-11 rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 font-mono text-xs font-bold text-[var(--pg-ink)] tabular-nums focus:border-[var(--pg-primary)] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-[var(--pg-muted)]">
                      Custom Height (px)
                    </span>
                    <input
                      type="number"
                      min={320}
                      max={7680}
                      step={10}
                      value={settings.deviceHeight}
                      onChange={(e) => handleCustomDimensionChange('height', e.target.value)}
                      className="h-11 rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 font-mono text-xs font-bold text-[var(--pg-ink)] tabular-nums focus:border-[var(--pg-primary)] focus:outline-none"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Default Preview Mode + Default Grid Columns */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[var(--pg-muted)]">
                  Default Preview Mode
                </span>
                <div
                  role="radiogroup"
                  aria-label="Default Preview Mode"
                  className="grid grid-cols-3 gap-1 rounded-2xl bg-[var(--pg-surface-alt)] p-1"
                >
                  {(
                    [
                      { id: 'clean', label: 'Clean', Icon: Eye },
                      { id: 'home', label: 'Home', Icon: Home },
                      { id: 'lock', label: 'Lock', Icon: Lock },
                    ] as Array<{
                      id: DefaultPreviewMode;
                      label: string;
                      Icon: React.ComponentType<{ className?: string }>;
                    }>
                  ).map(({ id, label, Icon }) => {
                    const active = settings.defaultPreviewMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onUpdateSettings({ defaultPreviewMode: id })}
                        className={`inline-flex h-10 items-center justify-center gap-1 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm'
                            : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pg-muted)]">
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Default Grid Columns</span>
                </span>
                <div
                  role="radiogroup"
                  aria-label="Default Grid Columns"
                  className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--pg-surface-alt)] p-1"
                >
                  {(
                    [
                      { id: 'standard', label: '2× Columns' },
                      { id: 'compact', label: '3× Columns' },
                    ] as Array<{ id: GridDensity; label: string }>
                  ).map((col) => {
                    const active =
                      col.id === 'standard'
                        ? settings.gridDensity === 'standard'
                        : settings.gridDensity !== 'standard';
                    return (
                      <button
                        key={col.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onUpdateSettings({ gridDensity: col.id })}
                        className={`inline-flex h-10 items-center justify-center rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm'
                            : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                        }`}
                      >
                        {col.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <hr className="border-[var(--pg-border-subtle)]" />

          {/* SECTION 2: APPEARANCE & DYNAMIC MATERIAL YOU ENGINE */}
          <section aria-labelledby="settings-section-appearance" className="space-y-4">
            <h3
              id="settings-section-appearance"
              className="flex items-center gap-2 font-display text-sm font-bold text-[var(--pg-ink)]"
            >
              <Palette className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
              <span>Appearance &amp; Material You</span>
            </h3>

            {/* 3-Way Theme Mode Segmented Selector */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[var(--pg-muted)]">Theme Mode</span>
              <div
                role="radiogroup"
                aria-label="Theme Mode"
                className="grid grid-cols-3 gap-1 rounded-2xl bg-[var(--pg-surface-alt)] p-1"
              >
                {(
                  [
                    { id: 'light', label: 'Light', Icon: Sun },
                    { id: 'amoled', label: 'AMOLED Pitch Black', Icon: Moon },
                    { id: 'system', label: 'System', Icon: MonitorSmartphone },
                  ] as Array<{
                    id: ThemeVariant;
                    label: string;
                    Icon: React.ComponentType<{ className?: string }>;
                  }>
                ).map(({ id, label, Icon }) => {
                  const active = activeThemeMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onUpdateSettings({ themeVariant: id })}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-[var(--pg-surface-white)] text-[var(--pg-ink)] shadow-pg-sm'
                          : 'text-[var(--pg-muted)] hover:text-[var(--pg-ink)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {id === 'amoled' ? 'AMOLED Black' : label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Curated Light & Dark Theme Palettes */}
              <div className="grid grid-cols-2 gap-2 pt-1.5 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'alpine-snow',
                      label: 'Alpine Snow',
                      modeLabel: 'Light',
                      swatchBg: '#F3F7FB',
                      swatchAccent: '#2B6CB0',
                    },
                    {
                      id: 'midnight-ridge',
                      label: 'Midnight Ridge',
                      modeLabel: 'Dark',
                      swatchBg: '#0B1018',
                      swatchAccent: '#60A5FA',
                    },
                    {
                      id: 'nanda-devi',
                      label: 'Nanda Devi Glacier & Copper',
                      modeLabel: 'Dark',
                      swatchBg: '#0E1518',
                      swatchAccent: '#D87A56',
                    },
                  ] as Array<{
                    id: ThemeVariant;
                    label: string;
                    modeLabel: string;
                    swatchBg: string;
                    swatchAccent: string;
                  }>
                ).map((preset) => {
                  const active = activeThemeMode === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onUpdateSettings({
                          themeVariant: preset.id,
                          accentColor: preset.swatchAccent,
                        })
                      }
                      className={`flex min-h-[44px] items-center gap-2 rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.98] cursor-pointer ${
                        active
                          ? 'border-[var(--pg-primary)] bg-[var(--pg-surface-white)] ring-2 ring-[var(--pg-primary)]/25 shadow-pg-sm'
                          : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/60 hover:bg-[var(--pg-surface-alt)]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          background: `linear-gradient(135deg, ${preset.swatchBg} 55%, ${preset.swatchAccent} 55%)`,
                        }}
                        className="h-5 w-5 shrink-0 rounded-full border border-black/20 dark:border-white/25"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-bold text-[var(--pg-ink)]">
                          {preset.label}
                        </span>
                        <span className="block text-[10px] font-medium text-[var(--pg-muted)]">
                          {preset.modeLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] text-[var(--pg-muted)]">
                AMOLED Pitch Black renders true <span className="font-mono">#000000</span> surfaces across all tabs for OLED power savings.
              </p>
            </div>

            {/* Dynamic Wallpaper Accent Switch + Manual Color Picker Fallback */}
            <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/55 px-4 py-1.5">
              <M3SwitchRow
                title="Dynamic Wallpaper Accent"
                subtitle="Adapts buttons, active pills, and sliders to the dominant color of your active wallpaper."
                checked={settings.dynamicWallpaperAccent}
                onChange={(checked) => onUpdateSettings({ dynamicWallpaperAccent: checked })}
                trailingPreview={
                  settings.dynamicWallpaperAccent && activeDynamicAccentHex ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[var(--pg-muted)]">
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-black/20"
                        style={{ backgroundColor: activeDynamicAccentHex }}
                      />
                      {activeDynamicAccentHex}
                    </span>
                  ) : null
                }
              />

              <div className="border-t border-[var(--pg-border-subtle)] py-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--pg-ink)]">
                    {settings.dynamicWallpaperAccent
                      ? 'Fallback Accent Color'
                      : 'Manual Accent Color'}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--pg-muted)] uppercase">
                    {settings.accentColor}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {MANUAL_ACCENT_SWATCHES.map((swatch) => {
                    const active =
                      settings.accentColor.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => onUpdateSettings({ accentColor: swatch.hex })}
                        aria-label={`Select ${swatch.name} accent color`}
                        aria-pressed={active}
                        title={swatch.name}
                        className={`flex h-9 w-9 items-center justify-center rounded-full border transition-transform active:scale-95 cursor-pointer ${
                          active
                            ? 'scale-105 border-[var(--pg-ink)] ring-2 ring-[var(--pg-primary)] ring-offset-2 ring-offset-[var(--pg-surface)]'
                            : 'border-black/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      >
                        {active && <Check className="h-4 w-4 text-white drop-shadow" aria-hidden="true" />}
                      </button>
                    );
                  })}

                  {/* Inline Native Color Picker Fallback */}
                  <label
                    title="Pick any custom accent hex color"
                    className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3 text-xs font-semibold text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)] cursor-pointer"
                  >
                    <span
                      className="h-4 w-4 rounded-full border border-black/20"
                      style={{ backgroundColor: settings.accentColor }}
                    />
                    <span>Custom</span>
                    <input
                      type="color"
                      value={settings.accentColor}
                      onChange={(e) => onUpdateSettings({ accentColor: e.target.value.toUpperCase() })}
                      aria-label="Custom accent color picker"
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            </div>
          </section>

          <hr className="border-[var(--pg-border-subtle)]" />

          {/* SECTION 3: EXPORT QUALITY, CACHE & LOCAL BACKUP */}
          <section aria-labelledby="settings-section-export" className="space-y-4">
            <h3
              id="settings-section-export"
              className="flex items-center gap-2 font-display text-sm font-bold text-[var(--pg-ink)]"
            >
              <Sliders className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
              <span>Export Quality, Cache &amp; Backup</span>
            </h3>

            {/* Download Format & Quality Selector */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[var(--pg-muted)]">
                Download Format &amp; Quality
              </span>
              <div
                role="radiogroup"
                aria-label="Download Format and Quality"
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              >
                {DOWNLOAD_FORMAT_OPTIONS.map((fmt) => {
                  const active = settings.downloadFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onUpdateSettings({ downloadFormat: fmt.id })}
                      className={`flex min-h-[52px] flex-col items-start justify-center rounded-2xl border px-3.5 py-2 text-left transition-all active:scale-[0.98] cursor-pointer ${
                        active
                          ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-ink)] shadow-pg-sm'
                          : 'border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/70 text-[var(--pg-ink)] hover:bg-[var(--pg-surface-alt)]'
                      }`}
                    >
                      <span className="text-xs font-bold">{fmt.label}</span>
                      <span
                        className={`text-[10px] font-medium ${
                          active ? 'opacity-85' : 'text-[var(--pg-muted)]'
                        }`}
                      >
                        {fmt.caption}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Smart Filename & Download Behavior Switches */}
            <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/55 px-4 py-1 divide-y divide-[var(--pg-border-subtle)]">
              <M3SwitchRow
                title="Smart Filename"
                subtitle={`Format as PinGrab-[Title]-[Resolution] · e.g. ${sampleFilename}`}
                checked={settings.smartFilename}
                onChange={(checked) => onUpdateSettings({ smartFilename: checked })}
              />
              <M3SwitchRow
                title="Prefer Original Uncompressed Stream"
                subtitle="Always prioritize full-resolution source URLs when downloading."
                checked={settings.preferOriginalQuality}
                onChange={(checked) => onUpdateSettings({ preferOriginalQuality: checked })}
              />
              <M3SwitchRow
                title="Skip Duplicate ZIP Entries"
                subtitle="Prevent duplicate filenames during multi-select ZIP exports."
                checked={settings.skipDuplicateDownloads}
                onChange={(checked) => onUpdateSettings({ skipDuplicateDownloads: checked })}
              />
              <M3SwitchRow
                title="Mobile Haptic Feedback"
                subtitle="Tactile vibration response for presets, sliders, and downloads."
                checked={settings.hapticsEnabled}
                onChange={(checked) => onUpdateSettings({ hapticsEnabled: checked })}
              />
            </div>

            {/* Live localStorage Usage + Backup & Clear Cache Controls */}
            <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/55 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--pg-ink)]">
                  <Database className="h-3.5 w-3.5 text-[var(--pg-sage)]" aria-hidden="true" />
                  <span>Local Storage</span>
                </span>
                <span className="font-mono text-[11px] font-semibold text-[var(--pg-muted)] tabular-nums">
                  {formatStorageBytes(storageStats.usedBytes)} / 5.0 MB ({storageStats.usedPercent}%)
                </span>
              </div>

              {/* Thin Material 3 Storage Bar */}
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--pg-border)]/50">
                <div
                  className="h-full rounded-full bg-[var(--pg-primary)] transition-all duration-300"
                  style={{ width: `${Math.max(2, storageStats.usedPercent)}%` }}
                />
              </div>

              {/* Clean Unboxed Tabular Counts */}
              <div className="grid grid-cols-3 gap-2 pt-0.5 text-center">
                <div className="rounded-xl bg-[var(--pg-surface)] py-2.5 px-2 border border-[var(--pg-border-subtle)]">
                  <div className="font-mono text-base font-bold text-[var(--pg-ink)] tabular-nums">
                    {favoritesCount}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--pg-muted)]">
                    Favorites
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--pg-surface)] py-2.5 px-2 border border-[var(--pg-border-subtle)]">
                  <div className="font-mono text-base font-bold text-[var(--pg-ink)] tabular-nums">
                    {customCollectionsCount}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--pg-muted)]">
                    Collections
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--pg-surface)] py-2.5 px-2 border border-[var(--pg-border-subtle)]">
                  <div className="font-mono text-base font-bold text-[var(--pg-ink)] tabular-nums">
                    {studioEditsCount}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--pg-muted)]">
                    Studio Edits
                  </div>
                </div>
              </div>

              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && onImportStashJson) {
                    onImportStashJson(file);
                  }
                  e.target.value = '';
                }}
                className="hidden"
              />

              {/* Explicit Library Backup (.json) Export / Import & Clear Cache Controls */}
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {onExportStashJson && (
                    <button
                      type="button"
                      onClick={onExportStashJson}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--pg-primary)] px-4 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Export Library Backup (.json)</span>
                    </button>
                  )}

                  {onImportStashJson && (
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-4 text-xs font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--pg-primary)]" aria-hidden="true" />
                      <span>Import Backup (.json)</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-[11px] text-[var(--pg-muted)] flex-1 min-w-[200px]">
                    Exports &amp; restores all saved wallpaper metadata, custom collections, and non-destructive Studio preset recipes locally.
                  </p>

                  <button
                    type="button"
                    onClick={handleClearCacheClick}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-[11px] font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all hover:border-[var(--pg-primary)] hover:text-[var(--pg-primary)] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {cacheJustCleared ? (
                      <>
                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--pg-sage)]" aria-hidden="true" />
                        <span>Cache Cleared</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Clear Temp Cache</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Offline PWA Library Cache Status + Sync */}
            <div className="rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-surface-alt)]/55 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-sage)] shadow-pg-sm">
                  <HardDrive className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--pg-ink)]">
                    Offline Library Cache
                  </div>
                  <p className="text-[11px] text-[var(--pg-muted)] tabular-nums">
                    {offlineCachedCount !== null
                      ? `${offlineCachedCount} cached media asset${offlineCachedCount === 1 ? '' : 's'} ready offline`
                      : 'Service Worker caches app shell & saved Library assets'}
                  </p>
                </div>
              </div>
              {onSyncOfflineLibrary && (
                <button
                  type="button"
                  disabled={isSyncingOffline}
                  onClick={() => {
                    if (isSyncingOffline) return;
                    setIsSyncingOffline(true);
                    void onSyncOfflineLibrary()
                      .then((count) => setOfflineCachedCount(count))
                      .finally(() => setIsSyncingOffline(false));
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface-white)] px-3.5 text-[11px] font-bold text-[var(--pg-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-surface-alt)] active:scale-[0.98] disabled:opacity-55 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSyncingOffline ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--pg-primary)]" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-[var(--pg-sage)]" aria-hidden="true" />
                  )}
                  <span>{isSyncingOffline ? 'Caching…' : 'Cache Library Offline'}</span>
                </button>
              )}
            </div>

            {/* PWA Standalone Install Card */}
            <PWAInstallButton variant="card" />
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-3.5 border-t border-[var(--pg-border)] bg-[var(--pg-surface)]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-full bg-[var(--pg-primary)] px-6 text-xs font-bold text-[var(--pg-primary-ink)] shadow-pg-sm transition-all hover:bg-[var(--pg-primary-hover)] active:scale-[0.98] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
