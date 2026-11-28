import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioConfig, AuthUser, ModuleRoute } from './types/iemms';
import { WorkstationLogin } from './components/WorkstationLogin';
import { AudioTunerModal } from './components/AudioTunerModal';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import { DashboardView } from './components/DashboardView';
import { EquipmentRegistryView } from './components/EquipmentRegistryView';
import { WorkOrdersView } from './components/WorkOrdersView';
import { PmSchedulesView } from './components/PmSchedulesView';
import { DbmsSqlLabView } from './components/DbmsSqlLabView';
import { InventoryPartsView } from './components/InventoryPartsView';
import { OrganizationTeamsView } from './components/OrganizationTeamsView';
import { NewWorkOrderModal } from './components/NewWorkOrderModal';
import { EquipmentHealthAlertBar } from './components/EquipmentHealthAlertBar';
import {
  collectHealthAlerts,
  type EquipmentHealthStatus,
  type EquipmentTelemetrySnapshot,
} from './utils/healthMonitor';
import { playAccessGrantedChime, playHealthWarningAlert } from './utils/audioSynth';

const DEFAULT_USER: AuthUser = {
  user_id: 3,
  username: 'raj.sharma',
  full_name: 'Raj Sharma',
  role: 'manager',
  role_title: 'Maintenance Lead',
  skill_level: 'L4',
  assigned_plant: 'Plant 01 - Heavy Machining (Shop Floor B)',
  rfid_uid: '9A-4F-E0',
};

function getInitialRoute(): ModuleRoute {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'dashboard';
    }
  }
  return 'login';
}

export default function App() {
  const [route, setRoute] = useState<ModuleRoute>(getInitialRoute);
  const [user, setUser] = useState<AuthUser>(DEFAULT_USER);
  const [selectedPlant, setSelectedPlant] = useState('Plant 01 - Heavy Machining');

  const [audioConfig, setAudioConfig] = useState<AudioConfig>({
    muted: false,
    volume: 70,
    frequency: 880,
    waveform: 'square',
  });
  const audioConfigRef = useRef<AudioConfig>(audioConfig);
  useEffect(() => {
    audioConfigRef.current = audioConfig;
  }, [audioConfig]);

  const [tunerOpen, setTunerOpen] = useState(false);
  const [watchdogOpen, setWatchdogOpen] = useState(false);

  const [focusAssetId, setFocusAssetId] = useState<string | undefined>(undefined);
  const [focusWoId, setFocusWoId] = useState<number | undefined>(undefined);
  const [newWoModal, setNewWoModal] = useState<{
    open: boolean;
    presetAssetId?: string;
    presetPriority?: string;
  }>({ open: false });

  const [refreshTick, setRefreshTick] = useState(0);
  const [meta, setMeta] = useState({
    equipmentCount: 8,
    criticalWorkOrders: 4,
    openWorkOrders: 6,
    duePmCount: 5,
    dbSizeKb: 64,
  });

  // Real-time equipment condition health & warning state
  const [healthStatuses, setHealthStatuses] = useState<EquipmentHealthStatus[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<EquipmentHealthStatus[]>([]);
  const [liveDropAlert, setLiveDropAlert] = useState<EquipmentHealthStatus | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const prevScoresRef = useRef<Record<string, number>>({});
  const hasBootstrappedHealthRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const triggerDropToast = useCallback((alertItem: EquipmentHealthStatus) => {
    setBannerDismissed(false);
    setLiveDropAlert(alertItem);
    playHealthWarningAlert(audioConfigRef.current, alertItem.severity === 'CRITICAL');
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setLiveDropAlert(null);
    }, 12000);
  }, []);

  const fetchHealthMonitor = useCallback(
    async (explicitDegradeAssetId?: string) => {
      try {
        const res = await fetch('/api/health/monitor');
        if (!res.ok) return;
        const payload = await res.json();
        const fleet: EquipmentTelemetrySnapshot[] = payload.fleet || payload.equipment || [];
        const { allStatuses, activeAlerts: nextAlerts, newlyDegraded } = collectHealthAlerts(
          fleet,
          prevScoresRef.current
        );

        setHealthStatuses(allStatuses);
        setActiveAlerts(nextAlerts);

        if (hasBootstrappedHealthRef.current) {
          if (newlyDegraded.length > 0) {
            triggerDropToast(newlyDegraded[0]);
          } else if (explicitDegradeAssetId) {
            const matched = allStatuses.find((s) => s.asset_id === explicitDegradeAssetId);
            if (matched && matched.severity !== 'HEALTHY') {
              triggerDropToast(matched);
            }
          }
        }

        const nextScores: Record<string, number> = {};
        for (const item of allStatuses) {
          nextScores[item.asset_id] = item.healthScore;
        }
        prevScoresRef.current = nextScores;
        hasBootstrappedHealthRef.current = true;
      } catch {
        // ignore transient health polling failures
      }
    },
    [triggerDropToast]
  );

  const refreshMeta = useCallback(async () => {
    try {
      const res = await fetch('/api/meta');
      if (res.ok) {
        const d = await res.json();
        setMeta({
          equipmentCount: d.equipmentCount ?? 8,
          criticalWorkOrders: d.criticalWorkOrders ?? 4,
          openWorkOrders: d.openWorkOrders ?? 6,
          duePmCount: d.duePmCount ?? 5,
          dbSizeKb: d.dbSizeKb ?? 64,
        });
      }
    } catch {
      // ignore meta polling failure
    }
    await fetchHealthMonitor();
    setRefreshTick((t) => t + 1);
  }, [fetchHealthMonitor]);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    if (route === 'login') return;
    const interval = window.setInterval(() => {
      fetchHealthMonitor();
    }, 15000);
    return () => window.clearInterval(interval);
  }, [route, fetchHealthMonitor]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleTriggerTelemetry = useCallback(
    async (assetId: string, mode: 'degrade' | 'recover') => {
      try {
        const res = await fetch(`/api/equipment/${encodeURIComponent(assetId)}/telemetry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode }),
        });
        if (!res.ok) return;
        if (mode === 'recover') {
          playAccessGrantedChime(audioConfigRef.current);
        }
        await fetchHealthMonitor(mode === 'degrade' ? assetId : undefined);
        const metaRes = await fetch('/api/meta');
        if (metaRes.ok) {
          const d = await metaRes.json();
          setMeta({
            equipmentCount: d.equipmentCount ?? 8,
            criticalWorkOrders: d.criticalWorkOrders ?? 4,
            openWorkOrders: d.openWorkOrders ?? 6,
            duePmCount: d.duePmCount ?? 5,
            dbSizeKb: d.dbSizeKb ?? 64,
          });
        }
        setRefreshTick((t) => t + 1);
      } catch {
        // ignore network error
      }
    },
    [fetchHealthMonitor]
  );

  const handleNavigate = (nextRoute: ModuleRoute, focusId?: string | number) => {
    if (nextRoute === 'equipment-registry' && typeof focusId === 'string') {
      setFocusAssetId(focusId);
    } else if (nextRoute === 'work-orders' && typeof focusId === 'number') {
      setFocusWoId(focusId);
    }
    setRoute(nextRoute);
  };

  const handleLoginSuccess = (authenticatedUser: AuthUser, targetRoute: ModuleRoute = 'dashboard') => {
    setUser(authenticatedUser);
    if (authenticatedUser.assigned_plant.includes('Plant 02')) {
      setSelectedPlant('Plant 02 - Assembly & Robotics');
    } else if (authenticatedUser.assigned_plant.includes('Plant 03')) {
      setSelectedPlant('Plant 03 - Thermal Utilities');
    } else {
      setSelectedPlant('Plant 01 - Heavy Machining');
    }
    setBannerDismissed(false);
    setRoute(targetRoute);
    refreshMeta();
  };

  return (
    <>
      {route === 'login' ? (
        <WorkstationLogin
          audioConfig={audioConfig}
          onChangeAudioConfig={setAudioConfig}
          onOpenTuner={() => setTunerOpen(true)}
          onLoginSuccess={handleLoginSuccess}
          onQuickJump={(targetRoute) => {
            setBannerDismissed(false);
            setRoute(targetRoute);
            refreshMeta();
          }}
        />
      ) : (
        <WorkspaceLayout
          activeRoute={route}
          onNavigate={handleNavigate}
          user={user}
          selectedPlant={selectedPlant}
          onChangePlant={setSelectedPlant}
          onOpenNewWorkOrder={() => setNewWoModal({ open: true })}
          onOpenTuner={() => setTunerOpen(true)}
          meta={meta}
          healthStatuses={healthStatuses}
          activeAlerts={activeAlerts}
          watchdogOpen={watchdogOpen}
          onSetWatchdogOpen={setWatchdogOpen}
          onTriggerTelemetry={handleTriggerTelemetry}
          onDispatchAlertWo={(presetAssetId, presetPriority) =>
            setNewWoModal({ open: true, presetAssetId, presetPriority })
          }
          bannerNode={
            <EquipmentHealthAlertBar
              activeAlerts={activeAlerts}
              liveDropAlert={liveDropAlert}
              bannerDismissed={bannerDismissed}
              onDismissBanner={() => setBannerDismissed(true)}
              onDismissToast={() => setLiveDropAlert(null)}
              onInspectAsset={(assetId) => handleNavigate('equipment-registry', assetId)}
              onDispatchWo={(presetAssetId, presetPriority) =>
                setNewWoModal({ open: true, presetAssetId, presetPriority })
              }
              onRecoverAsset={(assetId) => {
                void handleTriggerTelemetry(assetId, 'recover');
              }}
              onOpenWatchdog={() => setWatchdogOpen(true)}
            />
          }
        >
          {route === 'dashboard' && (
            <DashboardView
              onNavigate={handleNavigate}
              onRefreshMeta={refreshMeta}
              onOpenNewWorkOrder={(presetAssetId, presetPriority) =>
                setNewWoModal({ open: true, presetAssetId, presetPriority })
              }
              refreshTick={refreshTick}
            />
          )}
          {route === 'equipment-registry' && (
            <EquipmentRegistryView
              user={user}
              focusAssetId={focusAssetId}
              audioConfig={audioConfig}
              onNavigate={handleNavigate}
              onOpenNewWorkOrder={(presetAssetId, presetPriority) =>
                setNewWoModal({ open: true, presetAssetId, presetPriority })
              }
              onRefreshMeta={refreshMeta}
              onTriggerTelemetry={handleTriggerTelemetry}
              refreshTick={refreshTick}
            />
          )}
          {route === 'work-orders' && (
            <WorkOrdersView
              user={user}
              focusWoId={focusWoId}
              audioConfig={audioConfig}
              onRefreshMeta={refreshMeta}
              refreshTick={refreshTick}
            />
          )}
          {route === 'pm-schedules' && (
            <PmSchedulesView
              audioConfig={audioConfig}
              onNavigate={handleNavigate}
              onRefreshMeta={refreshMeta}
              refreshTick={refreshTick}
            />
          )}
          {route === 'inventory-and-parts' && (
            <InventoryPartsView
              audioConfig={audioConfig}
              onRefreshMeta={refreshMeta}
              refreshTick={refreshTick}
            />
          )}
          {route === 'organization-and-teams' && (
            <OrganizationTeamsView audioConfig={audioConfig} refreshTick={refreshTick} />
          )}
          {route === 'dbms-sql-lab' && (
            <DbmsSqlLabView
              audioConfig={audioConfig}
              onRefreshMeta={refreshMeta}
              refreshTick={refreshTick}
            />
          )}
        </WorkspaceLayout>
      )}

      <AudioTunerModal
        open={tunerOpen}
        onClose={() => setTunerOpen(false)}
        config={audioConfig}
        onChange={setAudioConfig}
      />

      <NewWorkOrderModal
        open={newWoModal.open}
        onClose={() => setNewWoModal({ open: false })}
        presetAssetId={newWoModal.presetAssetId}
        presetPriority={newWoModal.presetPriority}
        audioConfig={audioConfig}
        onCreated={(woId) => {
          refreshMeta();
          if (woId) setFocusWoId(woId);
        }}
      />
    </>
  );
}
