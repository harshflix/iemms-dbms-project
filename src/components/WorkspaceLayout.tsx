import React, { useEffect, useState } from 'react';
import type { AuthUser, ModuleRoute } from '../types/iemms';
import type { EquipmentHealthStatus } from '../utils/healthMonitor';

interface MetaCounts {
  equipmentCount: number;
  criticalWorkOrders: number;
  openWorkOrders: number;
  duePmCount: number;
  dbSizeKb: number;
}

interface WorkspaceLayoutProps {
  activeRoute: Exclude<ModuleRoute, 'login'>;
  onNavigate: (route: ModuleRoute, focusId?: string | number) => void;
  user: AuthUser;
  selectedPlant: string;
  onChangePlant: (plant: string) => void;
  onOpenNewWorkOrder: () => void;
  onOpenTuner: () => void;
  meta: MetaCounts;
  healthStatuses: EquipmentHealthStatus[];
  activeAlerts: EquipmentHealthStatus[];
  watchdogOpen: boolean;
  onSetWatchdogOpen: (open: boolean) => void;
  onTriggerTelemetry: (assetId: string, mode: 'degrade' | 'recover') => Promise<void>;
  onDispatchAlertWo: (assetId: string, priority: string) => void;
  bannerNode?: React.ReactNode;
  children: React.ReactNode;
}

interface SearchResults {
  equipment: Array<{ asset_id: string; equipment_name: string; model_code: string; location: string; status: string }>;
  workOrders: Array<{ wo_id: number; wo_number: string; asset_id: string; title: string; status: string; priority: string }>;
  parts: Array<{ part_number: string; description: string; stock_qty: number; bin_location: string }>;
  schedules: Array<{ pm_id: number; schedule_code: string; task_title: string; asset_id: string }>;
}

export const WorkspaceLayout: React.FC<WorkspaceLayoutProps> = ({
  activeRoute,
  onNavigate,
  user,
  selectedPlant,
  onChangePlant,
  onOpenNewWorkOrder,
  onOpenTuner,
  meta,
  healthStatuses,
  activeAlerts,
  watchdogOpen,
  onSetWatchdogOpen,
  onTriggerTelemetry,
  onDispatchAlertWo,
  bannerNode,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults>({
    equipment: [],
    workOrders: [],
    parts: [],
    schedules: [],
  });
  const [profileOpen, setProfileOpen] = useState(false);
  const [busyAssetId, setBusyAssetId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        onSetWatchdogOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSetWatchdogOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          setSearchResults(await res.json());
        }
      } catch {
        // ignore search errors
      }
    }, 150);
    return () => clearTimeout(t);
  }, [searchQuery, searchOpen]);

  const navItems: Array<{
    route: Exclude<ModuleRoute, 'login'>;
    label: string;
    icon: string;
    badge?: string;
    badgeStyle?: string;
  }> = [
    { route: 'dashboard', label: 'Dashboard', icon: 'grid_view', badge: 'LIVE', badgeStyle: 'bg-surface-container-high text-tertiary' },
    {
      route: 'equipment-registry',
      label: 'Equipment Registry',
      icon: 'precision_manufacturing',
      badge: String(meta.equipmentCount),
      badgeStyle: 'bg-surface-container-high text-on-surface-variant',
    },
    {
      route: 'work-orders',
      label: 'Work Orders',
      icon: 'assignment',
      badge: `${meta.criticalWorkOrders} CRIT`,
      badgeStyle: 'bg-error-container text-error',
    },
    {
      route: 'pm-schedules',
      label: 'PM Schedules',
      icon: 'calendar_clock',
      badge: `${meta.duePmCount} DUE`,
      badgeStyle: 'bg-surface-container-high text-primary-fixed-dim',
    },
    { route: 'inventory-and-parts', label: 'Inventory & Parts', icon: 'inventory_2' },
    { route: 'organization-and-teams', label: 'Organization & Teams', icon: 'groups' },
    {
      route: 'dbms-sql-lab',
      label: 'DBMS SQL Lab',
      icon: 'terminal',
      badge: 'RAW',
      badgeStyle: 'bg-secondary-container/20 text-secondary',
    },
  ];

  const handleSelectNav = (route: Exclude<ModuleRoute, 'login'>) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-background text-on-surface flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
        />
      )}

      {/* Left Sidebar (w-72) */}
      <aside
        className={`fixed left-0 top-0 h-full w-72 bg-surface-container-low z-50 flex flex-col justify-between py-4 px-3 shadow-[0_1px_8px_rgba(0,0,0,0.3)] transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col gap-4 overflow-y-auto">
          <div className="px-3 pt-2">
            <div className="flex items-center gap-2 mb-1.5">
              <div className="w-3 h-3 rounded-full bg-primary-container animate-pulse" />
              <span className="font-headline-sm text-headline-sm text-primary tracking-tight font-bold uppercase">
                IEMMS v3.45
              </span>
            </div>
            <div className="inline-flex items-center px-2 py-0.5 rounded-lg bg-surface-container-highest text-secondary font-label-sm text-label-sm tracking-wide">
              <span className="material-symbols-outlined text-[12px] mr-1 text-secondary">database</span>
              SQLite 3.45.3 [FK: ON]
            </div>
          </div>

          <nav className="flex flex-col gap-1 mt-2">
            {navItems.map((item) => {
              const active = activeRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleSelectNav(item.route)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors font-label-md text-label-md cursor-pointer text-left ${
                    active
                      ? 'bg-primary-container text-on-primary-container font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="material-symbols-outlined text-[20px] shrink-0">{item.icon}</span>
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-lg font-label-sm text-label-sm shrink-0 ${
                        active && item.route === 'dashboard'
                          ? 'bg-surface-container-high text-tertiary'
                          : item.badgeStyle
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-2 pt-3">
          <div className="px-3 py-3 rounded-lg bg-surface-container-lowest flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">Core Telemetry</span>
              <span className="font-label-sm text-label-sm text-tertiary">42ms</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-tertiary" />
              <span className="font-label-sm text-label-sm text-on-surface">NODE: P1-SCADA-09</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onOpenTuner}
              className="flex items-center justify-center gap-1 px-2 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-secondary font-label-sm text-label-sm transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">tune</span>
              <span>Audio Tuner</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="flex items-center justify-center gap-1 px-2 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-primary font-label-sm text-label-sm transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">lock</span>
              <span>Terminal</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Top Fixed Header */}
        <header className="fixed top-0 left-0 lg:left-72 right-0 h-16 bg-surface-container-low/95 backdrop-blur-xl z-40 flex items-center justify-between px-4 lg:px-6 shadow-[0_1px_8px_rgba(0,0,0,0.2)] gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-xl min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high cursor-pointer"
              aria-label="Open navigation menu"
            >
              <span className="material-symbols-outlined text-[20px]">menu</span>
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 bg-surface-container hover:bg-surface-container-high px-3 py-1.5 rounded-lg w-full text-left transition-colors cursor-pointer min-w-0"
            >
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant shrink-0">search</span>
              <span className="font-body-sm text-body-sm text-on-surface-variant truncate">
                Search assets, work orders, telemetry...
              </span>
              <span className="ml-auto font-label-sm text-label-sm bg-surface-container-highest px-1.5 py-0.5 rounded text-on-surface-variant hidden sm:inline shrink-0">
                CTRL+K
              </span>
            </button>

            <div className="relative hidden md:flex items-center bg-surface-container px-3 py-1.5 rounded-lg shrink-0">
              <span className="material-symbols-outlined text-[18px] text-primary mr-2">factory</span>
              <select
                value={selectedPlant}
                onChange={(e) => onChangePlant(e.target.value)}
                aria-label="Select plant facility"
                className="bg-transparent font-label-md text-label-md text-on-surface pr-5 appearance-none focus:outline-none cursor-pointer"
              >
                <option className="bg-surface-container text-on-surface" value="Plant 01 - Heavy Machining">
                  Plant 01 - Heavy Machining
                </option>
                <option className="bg-surface-container text-on-surface" value="Plant 02 - Assembly & Robotics">
                  Plant 02 - Assembly &amp; Robotics
                </option>
                <option className="bg-surface-container text-on-surface" value="Plant 03 - Thermal Utilities">
                  Plant 03 - Thermal Utilities
                </option>
              </select>
              <span className="material-symbols-outlined text-[16px] text-on-surface-variant pointer-events-none -ml-4">
                unfold_more
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-surface-container">
              <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse" />
              <span className="font-label-sm text-label-sm text-tertiary uppercase tracking-wider whitespace-nowrap">
                Live Sync
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenNewWorkOrder}
              className="flex items-center gap-1.5 bg-primary-container text-on-primary-container px-3 py-1.5 rounded-lg font-label-lg text-label-lg hover:bg-primary transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span className="hidden sm:inline">New Work Order</span>
            </button>

            {/* Equipment Condition Health Alerts & Watchdog */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  onSetWatchdogOpen(!watchdogOpen);
                  setProfileOpen(false);
                }}
                className={`relative flex items-center gap-1.5 px-2 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  activeAlerts.length > 0
                    ? 'bg-error-container/30 hover:bg-error-container/45 text-error border border-error/40'
                    : 'bg-surface-container hover:bg-surface-container-high text-on-surface-variant'
                }`}
                aria-label="Equipment health alerts"
              >
                <span className="material-symbols-outlined text-[20px]">
                  {activeAlerts.length > 0 ? 'notifications_active' : 'notifications'}
                </span>
                {activeAlerts.length > 0 && (
                  <span className="font-label-sm text-label-sm font-bold tabular-nums px-1.5 py-0.2 rounded bg-error text-on-error">
                    {activeAlerts.length}
                  </span>
                )}
              </button>
              {watchdogOpen && (
                <div className="absolute right-0 mt-2 w-[min(92vw,420px)] bg-surface-container border border-outline-variant/40 rounded-xl shadow-2xl p-3 z-50 space-y-2.5">
                  <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
                    <div>
                      <div className="font-label-md text-label-md font-bold text-on-surface">
                        Equipment Health Watchdog
                      </div>
                      <div className="font-label-sm text-label-sm text-on-surface-variant">
                        Live condition monitor &amp; fault alert triggers
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-label-sm text-label-sm font-bold px-2 py-0.5 rounded ${
                          activeAlerts.length > 0
                            ? 'bg-error-container text-error'
                            : 'bg-tertiary/15 text-tertiary'
                        }`}
                      >
                        {activeAlerts.length > 0
                          ? `${activeAlerts.length} Alert${activeAlerts.length > 1 ? 's' : ''}`
                          : 'All Healthy'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSetWatchdogOpen(false)}
                        aria-label="Close health watchdog"
                        className="p-1 rounded hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">close</span>
                      </button>
                    </div>
                  </div>

                  <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                    {healthStatuses.map((eq) => {
                      const isCrit = eq.severity === 'CRITICAL';
                      const isWarn = eq.severity === 'WARNING';
                      const isBusy = busyAssetId === eq.asset_id;
                      return (
                        <div
                          key={eq.asset_id}
                          className={`p-2.5 rounded-lg border transition-colors ${
                            isCrit
                              ? 'bg-error-container/15 border-error/40'
                              : isWarn
                                ? 'bg-primary-container/10 border-primary/35'
                                : 'bg-surface-container-low border-outline-variant/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`font-label-sm font-bold whitespace-nowrap shrink-0 ${
                                    isCrit ? 'text-error' : isWarn ? 'text-primary' : 'text-secondary'
                                  }`}
                                >
                                  {eq.asset_id}
                                </span>
                                <span className="font-label-sm text-on-surface truncate">
                                  {eq.equipment_name}
                                </span>
                              </div>
                              <div className="font-body-sm text-body-sm text-on-surface-variant truncate mt-0.5">
                                {eq.reasons[0]}
                              </div>
                            </div>
                            <span
                              className={`font-label-sm font-bold tabular-nums px-2 py-0.5 rounded shrink-0 whitespace-nowrap ${
                                isCrit
                                  ? 'bg-error text-on-error'
                                  : isWarn
                                    ? 'bg-primary-container text-on-primary-container'
                                    : 'bg-tertiary/15 text-tertiary'
                              }`}
                            >
                              {eq.healthScore}%
                            </span>
                          </div>

                          <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden mt-2">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isCrit ? 'bg-error' : isWarn ? 'bg-primary' : 'bg-tertiary'
                              }`}
                              style={{ width: `${eq.healthScore}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-2">
                            <span className="text-[11px] font-mono text-on-surface-variant tabular-nums whitespace-nowrap">
                              {eq.vibration_rms.toFixed(2)} mm/s · {eq.spindle_temp.toFixed(1)}°C
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {eq.severity !== 'CRITICAL' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setBusyAssetId(eq.asset_id);
                                    try {
                                      await onTriggerTelemetry(eq.asset_id, 'degrade');
                                    } finally {
                                      setBusyAssetId(null);
                                    }
                                  }}
                                  className="px-2 py-1 rounded bg-error-container/30 hover:bg-error-container/50 text-error text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  Test Drop
                                </button>
                              )}
                              {eq.severity !== 'HEALTHY' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setBusyAssetId(eq.asset_id);
                                      try {
                                        await onTriggerTelemetry(eq.asset_id, 'recover');
                                      } finally {
                                        setBusyAssetId(null);
                                      }
                                    }}
                                    className="px-2 py-1 rounded bg-tertiary/15 hover:bg-tertiary/25 text-tertiary text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                                  >
                                    Stabilize
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSetWatchdogOpen(false);
                                      onDispatchAlertWo(eq.asset_id, isCrit ? 'CRITICAL' : 'HIGH');
                                    }}
                                    className="px-2 py-1 rounded bg-primary-container text-on-primary-container text-[11px] font-bold whitespace-nowrap cursor-pointer"
                                  >
                                    WO
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  onSetWatchdogOpen(false);
                                  onNavigate('equipment-registry', eq.asset_id);
                                }}
                                className="px-2 py-1 rounded bg-surface-container-high hover:bg-surface-variant text-secondary text-[11px] font-medium whitespace-nowrap cursor-pointer"
                              >
                                Inspect
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-outline-variant/20 flex items-center justify-between">
                    <span className="font-label-sm text-on-surface-variant">
                      {meta.duePmCount} PM schedules due · {meta.criticalWorkOrders} critical WOs
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSetWatchdogOpen(false);
                        onNavigate('equipment-registry');
                      }}
                      className="font-label-sm text-secondary hover:underline cursor-pointer"
                    >
                      Open Registry →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Operator Profile */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  onSetWatchdogOpen(false);
                }}
                className="flex items-center gap-2.5 pl-1 cursor-pointer text-left"
              >
                <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-on-primary text-[18px]">person</span>
                </div>
                <div className="hidden md:flex flex-col text-left">
                  <span className="font-label-md text-label-md text-on-surface font-semibold leading-tight whitespace-nowrap">
                    {user.full_name}
                  </span>
                  <span className="font-label-sm text-label-sm text-on-surface-variant leading-tight whitespace-nowrap">
                    {user.role_title}
                  </span>
                </div>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-surface-container border border-outline-variant/40 rounded-xl shadow-2xl p-3 z-50 space-y-2">
                  <div className="pb-2 border-b border-outline-variant/20">
                    <div className="font-label-md text-on-surface font-bold">{user.full_name}</div>
                    <div className="font-label-sm text-secondary">
                      @{user.username} · {user.role.toUpperCase()} ({user.skill_level})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenTuner();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-surface-container-high font-label-sm text-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px] text-secondary">tune</span>
                    <span>Sound &amp; Buzzer Tuner</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('login');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-error-container/30 font-label-sm text-error cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">logout</span>
                    <span>Switch Operator / Lock Terminal</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="relative pt-16 w-full bg-surface min-h-screen flex-1">
          {bannerNode}
          {children}
        </main>
      </div>

      {/* CTRL+K Global Search Modal */}
      {searchOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
          className="fixed inset-0 z-[75] flex items-start justify-center pt-20 bg-black/70 backdrop-blur-sm p-4"
        >
          <div className="bg-surface-container-low border border-outline-variant/40 rounded-xl max-w-2xl w-full shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 bg-surface-container border-b border-outline-variant/20">
              <span className="material-symbols-outlined text-secondary">search</span>
              <input
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search asset IDs (EQ-CNC-01), work orders (WO-2025-089), parts, or schedules..."
                className="w-full bg-transparent text-on-surface font-body-md focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="font-label-sm text-on-surface-variant hover:text-on-surface px-2 py-0.5 rounded bg-surface-container-high cursor-pointer"
              >
                ESC
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-3 space-y-3">
              {!searchQuery.trim() && (
                <div className="text-center py-6 font-body-sm text-on-surface-variant">
                  Type to search across 11 SQLite relational tables (Equipment, Work Orders, Parts, PM Schedules).
                </div>
              )}
              {searchResults.equipment.length > 0 && (
                <div>
                  <div className="font-label-sm text-secondary uppercase px-2 mb-1">Equipment</div>
                  {searchResults.equipment.map((eq) => (
                    <button
                      key={eq.asset_id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        onNavigate('equipment-registry', eq.asset_id);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-surface-container text-left cursor-pointer"
                    >
                      <div>
                        <span className="font-label-md text-secondary font-bold mr-2">{eq.asset_id}</span>
                        <span className="font-body-sm text-on-surface">{eq.equipment_name}</span>
                      </div>
                      <span className="font-label-sm text-on-surface-variant">{eq.location}</span>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.workOrders.length > 0 && (
                <div>
                  <div className="font-label-sm text-primary uppercase px-2 mb-1">Work Orders</div>
                  {searchResults.workOrders.map((wo) => (
                    <button
                      key={wo.wo_id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        onNavigate('work-orders', wo.wo_id);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-surface-container text-left cursor-pointer"
                    >
                      <div>
                        <span className="font-label-md text-primary font-bold mr-2">{wo.wo_number}</span>
                        <span className="font-body-sm text-on-surface">{wo.title}</span>
                      </div>
                      <span className="font-label-sm text-tertiary">{wo.status}</span>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.parts.length > 0 && (
                <div>
                  <div className="font-label-sm text-tertiary uppercase px-2 mb-1">Parts Inventory</div>
                  {searchResults.parts.map((p) => (
                    <button
                      key={p.part_number}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        onNavigate('inventory-and-parts');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-surface-container text-left cursor-pointer"
                    >
                      <div>
                        <span className="font-label-md text-tertiary font-bold mr-2">{p.part_number}</span>
                        <span className="font-body-sm text-on-surface">{p.description}</span>
                      </div>
                      <span className="font-label-sm text-on-surface-variant">{p.stock_qty} in stock</span>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.schedules.length > 0 && (
                <div>
                  <div className="font-label-sm text-primary-fixed-dim uppercase px-2 mb-1">PM Schedules</div>
                  {searchResults.schedules.map((s) => (
                    <button
                      key={s.pm_id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        onNavigate('pm-schedules');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-surface-container text-left cursor-pointer"
                    >
                      <div>
                        <span className="font-label-md text-primary-fixed-dim font-bold mr-2">{s.schedule_code}</span>
                        <span className="font-body-sm text-on-surface">{s.task_title}</span>
                      </div>
                      <span className="font-label-sm text-secondary">{s.asset_id}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
