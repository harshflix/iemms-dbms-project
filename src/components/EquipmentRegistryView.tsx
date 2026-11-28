import React, { useCallback, useEffect, useState } from 'react';
import type { AudioConfig, AuthUser, ModuleRoute } from '../types/iemms';
import { playAccessGrantedChime, playAccessDeniedBuzz, playProcessingTick } from '../utils/audioSynth';
import { evaluateEquipmentHealth } from '../utils/healthMonitor';

interface EquipmentRow {
  asset_id: string;
  equipment_name: string;
  model_code: string;
  serial_number: string;
  category: string;
  criticality: string;
  dept_id: number;
  department_name: string;
  location: string;
  status: string;
  run_hours: number;
  mtbf_hours: number;
  power_rating: string;
  axis_spec: string;
  vendor_name: string;
  vendor_rating: number;
  warranty_expiry: string;
  install_date: string;
  image_url: string | null;
  vibration_rms: number;
  spindle_temp: number;
  wo_count: number;
  lifetime_cost: number;
  active_wo_number: string | null;
  active_tech_name: string | null;
  next_pm_date: string | null;
}

interface RecentLogRow {
  wo_number: string;
  asset_id: string;
  title: string;
  status: string;
  notes: string;
  created_at: string;
  tech_name: string | null;
}

interface EquipmentResponse {
  equipment: EquipmentRow[];
  departments: Array<{ dept_id: number; department_name: string }>;
  recentLogs: RecentLogRow[];
  counts: {
    total: number;
    operational: number;
    inMaintenance: number;
    criticalFault: number;
    decommissioned: number;
    avgMtbf: number;
  };
}

interface EquipmentRegistryViewProps {
  user: AuthUser;
  focusAssetId?: string;
  audioConfig: AudioConfig;
  onNavigate: (route: ModuleRoute, focusId?: string | number) => void;
  onOpenNewWorkOrder: (presetAssetId?: string, presetPriority?: string) => void;
  onRefreshMeta: () => void;
  onTriggerTelemetry?: (assetId: string, mode: 'degrade' | 'recover') => Promise<void>;
  refreshTick: number;
}

export const EquipmentRegistryView: React.FC<EquipmentRegistryViewProps> = ({
  user,
  focusAssetId,
  audioConfig,
  onNavigate,
  onOpenNewWorkOrder,
  onRefreshMeta,
  onTriggerTelemetry,
  refreshTick,
}) => {
  const [data, setData] = useState<EquipmentResponse | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [criticalityFilter, setCriticalityFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(focusAssetId || 'EQ-CNC-01');
  const [imgErrorIds, setImgErrorIds] = useState<Record<string, boolean>>({});

  // Modals & Banners
  const [registerOpen, setRegisterOpen] = useState(false);
  const [telemetryAsset, setTelemetryAsset] = useState<EquipmentRow | null>(null);
  const [batchDiagOpen, setBatchDiagOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Registration Form State
  const [regAssetId, setRegAssetId] = useState('');
  const [regName, setRegName] = useState('');
  const [regModel, setRegModel] = useState('');
  const [regSerial, setRegSerial] = useState('');
  const [regCategory, setRegCategory] = useState('5-Axis Milling');
  const [regCriticality, setRegCriticality] = useState('TIER-1 CRITICAL');
  const [regDeptId, setRegDeptId] = useState(104);
  const [regLocation, setRegLocation] = useState('');
  const [regPower, setRegPower] = useState('22.4 kW (30 HP)');
  const [regAxis, setRegAxis] = useState('1270 × 508 × 635 mm');
  const [regVendor, setRegVendor] = useState('Haas Automation Inc');

  useEffect(() => {
    if (focusAssetId) setExpandedId(focusAssetId);
  }, [focusAssetId]);

  const loadEquipment = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        search,
        status: statusFilter,
        deptId: deptFilter,
        category: categoryFilter,
        criticality: criticalityFilter,
      });
      const res = await fetch(`/api/equipment?${qs.toString()}`);
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      // ignore fetch error
    }
  }, [search, statusFilter, deptFilter, categoryFilter, criticalityFilter]);

  useEffect(() => {
    loadEquipment();
  }, [loadEquipment, refreshTick]);

  const handleExportCsv = () => {
    if (!data?.equipment.length) return;
    const headers = ['asset_id', 'equipment_name', 'model_code', 'serial_number', 'department_name', 'location', 'status', 'run_hours', 'mtbf_hours', 'vendor_name'];
    const csvRows = [
      headers.join(','),
      ...data.equipment.map((eq) =>
        [
          eq.asset_id,
          eq.equipment_name,
          eq.model_code,
          eq.serial_number,
          eq.department_name,
          eq.location,
          eq.status,
          eq.run_hours,
          eq.mtbf_hours,
          eq.vendor_name,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'iemms_equipment_registry.csv';
    a.click();
    URL.revokeObjectURL(url);
    playProcessingTick(audioConfig);
    setBanner({ type: 'ok', text: `Exported ${data.equipment.length} 3NF equipment rows to CSV.` });
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/equipment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset_id: regAssetId,
          equipment_name: regName,
          model_code: regModel,
          serial_number: regSerial,
          category: regCategory,
          criticality: regCriticality,
          dept_id: regDeptId,
          location: regLocation,
          power_rating: regPower,
          axis_spec: regAxis,
          vendor_name: regVendor,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        playAccessDeniedBuzz(audioConfig);
        setBanner({ type: 'err', text: result.error || 'Registration rejected by constraint check.' });
      } else {
        playAccessGrantedChime(audioConfig);
        setRegisterOpen(false);
        setExpandedId(result.asset_id);
        setRegAssetId('');
        setRegName('');
        setRegModel('');
        setRegSerial('');
        setRegLocation('');
        setBanner({ type: 'ok', text: `3NF Asset ${result.asset_id} committed to SQLite registry.` });
        await loadEquipment();
        onRefreshMeta();
      }
    } catch (err) {
      playAccessDeniedBuzz(audioConfig);
      setBanner({ type: 'err', text: String(err) });
    }
  };

  const handleStatusToggle = async (assetId: string, nextStatus: string) => {
    try {
      const res = await fetch(`/api/equipment/${encodeURIComponent(assetId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        playProcessingTick(audioConfig);
        setBanner({ type: 'ok', text: `Asset ${assetId} transitioned to ${nextStatus}.` });
        await loadEquipment();
        onRefreshMeta();
      }
    } catch {
      playAccessDeniedBuzz(audioConfig);
    }
  };

  const counts = data?.counts || {
    total: 8,
    operational: 5,
    inMaintenance: 2,
    criticalFault: 1,
    decommissioned: 0,
    avgMtbf: 548,
  };
  const availability = counts.total > 0 ? Math.round((counts.operational / counts.total) * 1000) / 10 : 100;

  return (
    <div className="p-6 flex flex-col gap-6 max-w-[1600px] mx-auto w-full">
      {banner && (
        <div
          className={`px-4 py-2.5 rounded-xl flex items-center justify-between font-label-md text-label-md ${
            banner.type === 'ok'
              ? 'bg-tertiary/15 border border-tertiary/40 text-tertiary'
              : 'bg-error-container/30 border border-error/40 text-error'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">
              {banner.type === 'ok' ? 'check_circle' : 'error'}
            </span>
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Top Metric Ribbon & Relational State Banner */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between shadow-sm relative overflow-hidden">
          <div className="absolute -right-4 -bottom-4 w-20 h-20 bg-secondary/5 rounded-full pointer-events-none" />
          <div>
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider block mb-1">
              Catalog Architecture
            </span>
            <div className="flex items-baseline gap-2">
              <span className="font-headline-md text-headline-md text-on-surface">3NF / BCNF</span>
              <span className="font-label-sm text-label-sm text-tertiary font-medium">STRICT FK</span>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">0 transitive anomalies</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-secondary">
            <span className="material-symbols-outlined text-[22px]">schema</span>
          </div>
        </div>

        <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between shadow-sm relative overflow-hidden">
          <div>
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider block mb-1">
              Fleet Availability
            </span>
            <div className="flex items-baseline gap-2">
              <span className="font-headline-md text-headline-md text-on-surface tabular-nums">{availability}%</span>
              <span className="font-label-sm text-label-sm text-tertiary flex items-center">
                <span className="material-symbols-outlined text-[14px]">arrow_upward</span> +0.4%
              </span>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-1 tabular-nums">
              {counts.operational} / {counts.total} Units Live
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-tertiary">
            <span className="material-symbols-outlined text-[22px]">speed</span>
          </div>
        </div>

        <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between shadow-sm relative overflow-hidden">
          <div>
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider block mb-1">
              Mean Time Between Failure
            </span>
            <div className="flex items-baseline gap-2">
              <span className="font-headline-md text-headline-md text-primary tabular-nums">
                {counts.avgMtbf}
                <span className="font-body-sm text-body-sm ml-1 text-on-surface-variant">HRS</span>
              </span>
              <span className="font-label-sm text-label-sm text-primary-fixed-dim">Nominal</span>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">Target MTBF: 500h</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-[22px]">avg_time</span>
          </div>
        </div>

        <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between shadow-sm relative overflow-hidden">
          <div>
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider block mb-1">
              Immediate Overhauls
            </span>
            <div className="flex items-baseline gap-2">
              <span className="font-headline-md text-headline-md text-error tabular-nums">
                {counts.criticalFault} CRIT
              </span>
              <span className="font-label-sm text-label-sm text-on-surface-variant tabular-nums">
                {counts.inMaintenance} IN-SERVICE
              </span>
            </div>
            <p className="font-body-sm text-body-sm text-error mt-1">EQ-HYD-04 PM 3d Overdue</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-error-container/20 flex items-center justify-center text-error">
            <span className="material-symbols-outlined text-[22px]">warning</span>
          </div>
        </div>
      </div>

      {/* Main Filtering and Operations Toolbar */}
      <div className="bg-surface-container-low p-5 rounded-xl flex flex-col gap-4 shadow-md">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          {/* Search and Filter Chips */}
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative min-w-[260px] flex-1 max-w-md">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-variant">
                search
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by asset UID, serial, location, department..."
                className="w-full bg-surface-container py-2 pl-9 pr-4 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-1 focus:ring-secondary transition-all"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto py-1">
              {[
                { key: 'ALL', label: `All (${counts.total})`, dot: null, color: 'text-on-surface-variant' },
                { key: 'OPERATIONAL', label: `Operational (${counts.operational})`, dot: 'bg-tertiary', color: 'text-tertiary' },
                { key: 'IN_MAINTENANCE', label: `In Maintenance (${counts.inMaintenance})`, dot: 'bg-primary-fixed-dim', color: 'text-primary-fixed-dim' },
                { key: 'CRITICAL_FAULT', label: `Critical Fault (${counts.criticalFault})`, dot: 'bg-error', color: 'text-error' },
                { key: 'DECOMMISSIONED', label: `Decommissioned (${counts.decommissioned})`, dot: null, color: 'text-on-surface-variant' },
              ].map((chip) => {
                const active = statusFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setStatusFilter(chip.key)}
                    className={`px-3 py-1.5 rounded-lg font-label-md text-label-md transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-primary-container text-on-primary-container font-semibold'
                        : `bg-surface-container hover:bg-surface-container-high ${chip.color}`
                    }`}
                  >
                    {chip.dot && <span className={`w-2 h-2 rounded-full ${active ? 'bg-on-primary-container' : chip.dot}`} />}
                    <span>{chip.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Master Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 bg-surface-container hover:bg-surface-container-high text-on-surface px-3 py-2 rounded-lg font-label-md text-label-md transition-colors shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px] text-secondary">database</span>
              <span>Export Schema (CSV)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playProcessingTick(audioConfig);
                setBatchDiagOpen(true);
              }}
              className="flex items-center gap-1.5 bg-surface-container hover:bg-surface-container-high text-on-surface px-3 py-2 rounded-lg font-label-md text-label-md transition-colors shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px] text-primary">multiline_chart</span>
              <span>Batch Diagnostics</span>
            </button>
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="flex items-center gap-1.5 bg-primary-container text-on-primary-container hover:bg-primary px-4 py-2 rounded-lg font-label-md text-label-md font-bold transition-all shadow-md cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add_circle</span>
              <span>Register Equipment (3NF)</span>
            </button>
          </div>
        </div>

        {/* Relational Dimensions (Dropdown Filters) */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <div className="flex items-center gap-2">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">Dept (1:N):</span>
            <div className="relative">
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="bg-surface-container text-on-surface text-label-md font-label-md pl-3 pr-8 py-1.5 rounded-lg appearance-none cursor-pointer focus:outline-none focus:ring-1 focus:ring-secondary"
              >
                <option value="ALL">All Departments</option>
                {(data?.departments || []).map((d) => (
                  <option key={d.dept_id} value={String(d.dept_id)}>
                    {d.department_name} ({d.dept_id})
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-[16px] text-on-surface-variant pointer-events-none">
                expand_more
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">Category (M:1):</span>
            <div className="relative">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-surface-container text-on-surface text-label-md font-label-md pl-3 pr-8 py-1.5 rounded-lg appearance-none cursor-pointer focus:outline-none focus:ring-1 focus:ring-secondary"
              >
                <option value="ALL">All Equipment Types</option>
                <option value="5-Axis Milling">5-Axis Milling</option>
                <option value="Industrial Robotics">Industrial Robotics</option>
                <option value="Rotary Compressors">Rotary Compressors</option>
                <option value="Hydraulic Presses">Hydraulic Presses</option>
                <option value="Thermal Systems">Thermal Systems</option>
                <option value="Material Handling">Material Handling</option>
              </select>
              <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-[16px] text-on-surface-variant pointer-events-none">
                expand_more
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">Criticality:</span>
            <div className="relative">
              <select
                value={criticalityFilter}
                onChange={(e) => setCriticalityFilter(e.target.value)}
                className="bg-surface-container text-on-surface text-label-md font-label-md pl-3 pr-8 py-1.5 rounded-lg appearance-none cursor-pointer focus:outline-none focus:ring-1 focus:ring-secondary"
              >
                <option value="ALL">All Criticalities</option>
                <option value="TIER-1 CRITICAL">Tier-1 Critical (Zero Redundancy)</option>
                <option value="TIER-2 STANDARD">Tier-2 Standard</option>
                <option value="BALANCE OF PLANT">Balance of Plant (BOP)</option>
              </select>
              <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-[16px] text-on-surface-variant pointer-events-none">
                expand_more
              </span>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2 text-on-surface-variant font-label-sm text-label-sm">
            <span className="material-symbols-outlined text-[16px] text-tertiary">check_circle</span>
            <span>BCNF Normal Form Enforced: No Composite Keys in Asset Primary Cluster</span>
          </div>
        </div>
      </div>

      {/* Advanced Industrial Data Grid with Expandable Rows */}
      <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-lg flex flex-col">
        <div className="grid grid-cols-12 gap-3 px-6 py-3.5 bg-surface-container text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider items-center select-none">
          <div className="col-span-12 lg:col-span-3 flex items-center gap-2">
            <span>Asset Tag &amp; Nomenclature</span>
            <span className="material-symbols-outlined text-[14px]">arrow_downward</span>
          </div>
          <div className="hidden lg:block col-span-2">Location &amp; Dept Mapping</div>
          <div className="hidden lg:block col-span-2">Functional Status</div>
          <div className="hidden lg:block col-span-2">Reliability Metrics</div>
          <div className="hidden lg:block col-span-2">Vendor / Warranty Link</div>
          <div className="hidden lg:block col-span-1 text-right">Controls</div>
        </div>

        <div className="flex flex-col divide-y divide-surface-container">
          {(data?.equipment || []).map((eq) => {
            const isExpanded = expandedId === eq.asset_id;
            const isCrit = eq.status === 'CRITICAL_FAULT';
            const isMaint = eq.status === 'IN_MAINTENANCE';
            const hasImage = Boolean(eq.image_url) && !imgErrorIds[eq.asset_id];
            const health = evaluateEquipmentHealth(eq);

            return (
              <div
                key={eq.asset_id}
                className={`flex flex-col transition-colors ${
                  isExpanded
                    ? 'bg-surface-container/60'
                    : isCrit
                      ? 'bg-error-container/5 hover:bg-error-container/10'
                      : 'bg-surface-container-low hover:bg-surface-container/50'
                }`}
              >
                {/* Collapsed Summary Row */}
                <div className="grid grid-cols-12 gap-3 px-6 py-4 items-center">
                  <div className="col-span-12 lg:col-span-3 flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : eq.asset_id)}
                      className="mt-0.5 text-secondary hover:text-on-surface transition-colors cursor-pointer"
                      aria-label={`Toggle details for ${eq.asset_id}`}
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {isExpanded ? 'keyboard_arrow_down' : 'keyboard_arrow_right'}
                      </span>
                    </button>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`font-label-md text-label-md font-bold tracking-tight ${
                            isCrit ? 'text-error' : 'text-secondary'
                          }`}
                        >
                          {eq.asset_id}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-label-sm text-label-sm ${
                            isCrit
                              ? 'bg-error-container text-error'
                              : 'bg-surface-container-highest text-on-surface-variant'
                          }`}
                        >
                          {eq.model_code}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : eq.asset_id)}
                        className="font-headline-sm text-headline-sm text-on-surface mt-0.5 text-left hover:text-primary transition-colors cursor-pointer truncate"
                      >
                        {eq.equipment_name}
                      </button>
                      <span className="font-label-sm text-label-sm text-on-surface-variant">
                        SN: {eq.serial_number}
                      </span>
                    </div>
                  </div>

                  <div className="col-span-6 lg:col-span-2 flex flex-col">
                    <div className="flex items-center gap-1.5 text-on-surface font-body-md text-body-md">
                      <span className="material-symbols-outlined text-[16px] text-on-surface-variant">location_on</span>
                      <span className="truncate">{eq.location}</span>
                    </div>
                    <span className="font-label-sm text-label-sm text-on-surface-variant mt-0.5">
                      Dept: {eq.department_name} <span className="text-secondary">(id: {eq.dept_id})</span>
                    </span>
                  </div>

                  <div className="col-span-6 lg:col-span-2 flex flex-col gap-1">
                    {eq.status === 'OPERATIONAL' && (
                      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-tertiary/10 text-tertiary w-fit">
                        <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
                        <span className="font-label-sm text-label-sm font-bold uppercase">OPERATIONAL</span>
                      </div>
                    )}
                    {isMaint && (
                      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-primary-container/20 text-primary-fixed-dim w-fit">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary-fixed-dim animate-pulse" />
                        <span className="font-label-sm text-label-sm font-bold uppercase">IN MAINTENANCE</span>
                      </div>
                    )}
                    {isCrit && (
                      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-error-container text-error w-fit">
                        <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping" />
                        <span className="font-label-sm text-label-sm font-bold uppercase">CRITICAL / OVERDUE</span>
                      </div>
                    )}
                    {eq.status === 'DECOMMISSIONED' && (
                      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-surface-container-highest text-on-surface-variant w-fit">
                        <span className="font-label-sm text-label-sm font-bold uppercase">DECOMMISSIONED</span>
                      </div>
                    )}
                    <div className="inline-flex items-center gap-1 text-primary-fixed-dim font-label-sm text-label-sm">
                      <span className="material-symbols-outlined text-[14px]">shield</span>
                      <span>{eq.criticality}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 max-w-[160px]">
                      <div className="flex-1 h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            health.severity === 'CRITICAL'
                              ? 'bg-error'
                              : health.severity === 'WARNING'
                                ? 'bg-primary'
                                : 'bg-tertiary'
                          }`}
                          style={{ width: `${health.healthScore}%` }}
                        />
                      </div>
                      <span
                        className={`font-label-sm text-label-sm font-bold tabular-nums ${
                          health.severity === 'CRITICAL'
                            ? 'text-error'
                            : health.severity === 'WARNING'
                              ? 'text-primary'
                              : 'text-tertiary'
                        }`}
                      >
                        {health.healthScore}%
                      </span>
                    </div>
                  </div>

                  <div className="col-span-6 lg:col-span-2 flex flex-col">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-label-md text-label-md text-on-surface font-semibold tabular-nums">
                        {eq.run_hours.toLocaleString()}
                      </span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant">Run Hours</span>
                    </div>
                    <div className={`font-label-sm text-label-sm ${isCrit ? 'text-error' : 'text-tertiary'}`}>
                      {eq.active_wo_number
                        ? `Active: ${eq.active_wo_number}`
                        : eq.next_pm_date
                          ? `Next PM: ${eq.next_pm_date}`
                          : `Vib: ${eq.vibration_rms} mm/s`}
                    </div>
                  </div>

                  <div className="col-span-6 lg:col-span-2 flex flex-col">
                    <span className="font-body-md text-body-md text-on-surface font-medium truncate">{eq.vendor_name}</span>
                    <div className="flex items-center gap-1 font-label-sm text-label-sm text-primary mt-0.5">
                      <span className="material-symbols-outlined text-[14px]">star</span>
                      <span>{eq.vendor_rating.toFixed(1)} ★ Reliability</span>
                      <span className="text-on-surface-variant ml-1">• Active SLA</span>
                    </div>
                  </div>

                  <div className="col-span-12 lg:col-span-1 flex items-center justify-end gap-1">
                    {isCrit ? (
                      <button
                        type="button"
                        onClick={() => onOpenNewWorkOrder(eq.asset_id, 'CRITICAL')}
                        className="px-2.5 py-1.5 rounded bg-error text-on-error font-label-sm text-label-sm font-bold hover:brightness-110 transition-all cursor-pointer"
                      >
                        DISPATCH
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setTelemetryAsset(eq)}
                          className="p-2 rounded-lg bg-surface-container-high text-on-surface hover:text-secondary hover:bg-surface-variant transition-colors cursor-pointer"
                          title="Quick Telemetry"
                        >
                          <span className="material-symbols-outlined text-[18px]">query_stats</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : eq.asset_id)}
                          className="p-2 rounded-lg bg-surface-container-high text-on-surface hover:text-primary transition-colors cursor-pointer"
                          title="Toggle Specification Drawer"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            {isExpanded ? 'expand_less' : 'more_vert'}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Expanded Detail Sub-Panel (3NF Inset Specification) */}
                {isExpanded && (
                  <div className="px-6 pb-6 pt-2 grid grid-cols-12 gap-5 bg-surface-container-lowest/80">
                    {/* Spec Card & Image Preview */}
                    <div className="col-span-12 lg:col-span-4 bg-surface-container p-4 rounded-xl flex flex-col gap-4 shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-label-sm text-label-sm text-secondary font-bold uppercase tracking-wider">
                          Asset Physical Representation
                        </span>
                        <span className="font-label-sm text-label-sm bg-surface-container-highest px-2 py-0.5 rounded text-on-surface-variant">
                          3NF Normal Node
                        </span>
                      </div>

                      <div className="relative w-full h-44 rounded-lg overflow-hidden bg-surface-container-high">
                        {hasImage ? (
                          <img
                            src={eq.image_url!}
                            alt={`${eq.equipment_name} (${eq.model_code})`}
                            referrerPolicy="no-referrer"
                            onError={() => setImgErrorIds((prev) => ({ ...prev, [eq.asset_id]: true }))}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-surface-container-lowest relative overflow-hidden">
                            <svg className="w-40 h-28 text-secondary/50" viewBox="0 0 180 120" fill="none">
                              <rect x="15" y="15" width="150" height="90" rx="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" />
                              <circle cx="90" cy="60" r="26" stroke="#ffc174" strokeWidth="2" />
                              <circle cx="90" cy="60" r="10" stroke="#56e5a9" strokeWidth="1.5" />
                              <line x1="20" y1="60" x2="160" y2="60" stroke="currentColor" strokeWidth="0.8" />
                              <line x1="90" y1="15" x2="90" y2="105" stroke="currentColor" strokeWidth="0.8" />
                            </svg>
                            <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider">
                              CAD SCHEMATIC · {eq.model_code}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-surface-container-lowest/90 via-transparent to-transparent pointer-events-none" />
                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between font-label-sm text-label-sm text-on-surface">
                          <span className="bg-surface-container/90 px-2 py-0.5 rounded">{eq.power_rating}</span>
                          <span
                            className={`flex items-center gap-1 ${
                              isCrit ? 'text-error' : isMaint ? 'text-primary' : 'text-tertiary'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isCrit ? 'bg-error' : isMaint ? 'bg-primary' : 'bg-tertiary'
                              }`}
                            />
                            {eq.status}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-left font-label-sm text-label-sm bg-surface-container-low p-3 rounded-lg">
                        <div>
                          <span className="text-on-surface-variant block">Power Rating:</span>
                          <span className="text-on-surface font-semibold">{eq.power_rating}</span>
                        </div>
                        <div>
                          <span className="text-on-surface-variant block">Envelope / Spec:</span>
                          <span className="text-on-surface font-semibold">{eq.axis_spec}</span>
                        </div>
                        <div className="mt-1">
                          <span className="text-on-surface-variant block">Warranty Expiry:</span>
                          <span className="text-tertiary font-semibold">{eq.warranty_expiry}</span>
                        </div>
                        <div className="mt-1">
                          <span className="text-on-surface-variant block">Install Date:</span>
                          <span className="text-on-surface font-semibold">{eq.install_date}</span>
                        </div>
                      </div>
                    </div>

                    {/* Live Diagnostic Telemetry & Work Order Aggregates */}
                    <div className="col-span-12 lg:col-span-5 flex flex-col gap-4">
                      <div className="grid grid-cols-3 gap-3">
                        <div className="bg-surface-container p-3 rounded-xl">
                          <span className="font-label-sm text-label-sm text-on-surface-variant uppercase block">
                            Lifetime Maint.
                          </span>
                          <span className="font-headline-sm text-headline-sm text-on-surface mt-1 block tabular-nums">
                            ${Number(eq.lifetime_cost || 0).toLocaleString()}
                          </span>
                          <span className="font-label-sm text-label-sm text-on-surface-variant">
                            Across {eq.wo_count} Work Orders
                          </span>
                        </div>
                        <div className="bg-surface-container p-3 rounded-xl">
                          <span className="font-label-sm text-label-sm text-on-surface-variant uppercase block">
                            Calculated MTBF
                          </span>
                          <span className="font-headline-sm text-headline-sm text-tertiary mt-1 block tabular-nums">
                            {eq.mtbf_hours} HRS
                          </span>
                          <span className="font-label-sm text-label-sm text-on-surface-variant">
                            Standard 500h benchmark
                          </span>
                        </div>
                        <div className="bg-surface-container p-3 rounded-xl">
                          <span className="font-label-sm text-label-sm text-on-surface-variant uppercase block">
                            Vibration RMS
                          </span>
                          <span
                            className={`font-headline-sm text-headline-sm mt-1 block tabular-nums ${
                              eq.vibration_rms > 2.2 ? 'text-error' : 'text-on-surface'
                            }`}
                          >
                            {eq.vibration_rms.toFixed(2)}{' '}
                            <span className="text-label-sm font-label-sm text-on-surface-variant">mm/s</span>
                          </span>
                          <span
                            className={`font-label-sm text-label-sm ${
                              eq.vibration_rms > 2.2 ? 'text-error' : 'text-tertiary'
                            }`}
                          >
                            {eq.vibration_rms > 2.2 ? 'Exceeds ISO 10816 Limit' : 'Within ISO 10816 Zone A'}
                          </span>
                        </div>
                      </div>

                      <div className="bg-surface-container p-4 rounded-xl flex flex-col gap-2 flex-1">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[18px] text-secondary">show_chart</span>
                            <span className="font-label-md text-label-md text-on-surface font-semibold">
                              Spindle Thermal &amp; Vibration Profile (24h Stream)
                            </span>
                          </div>
                          <span className="font-label-sm text-label-sm text-on-surface-variant">
                            SCADA-{eq.asset_id}
                          </span>
                        </div>
                        <div className="w-full h-24 pt-2">
                          <svg className="w-full h-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 500 80">
                            <defs>
                              <linearGradient id={`streamGrad-${eq.asset_id}`} x1="0" x2="0" y1="0" y2="1">
                                <stop offset="0%" stopColor="#4cd7f6" stopOpacity="0.3" />
                                <stop offset="100%" stopColor="#4cd7f6" stopOpacity="0.0" />
                              </linearGradient>
                            </defs>
                            <line
                              className="text-surface-container-high"
                              stroke="currentColor"
                              strokeDasharray="2,2"
                              strokeWidth="1"
                              x1="0"
                              x2="500"
                              y1="20"
                              y2="20"
                            />
                            <line
                              className="text-surface-container-high"
                              stroke="currentColor"
                              strokeDasharray="2,2"
                              strokeWidth="1"
                              x1="0"
                              x2="500"
                              y1="50"
                              y2="50"
                            />
                            <polygon
                              fill={`url(#streamGrad-${eq.asset_id})`}
                              points="0,60 40,55 80,45 120,48 160,35 200,42 240,30 280,38 320,25 360,32 400,28 440,34 480,22 500,24 500,80 0,80"
                            />
                            <polyline
                              fill="none"
                              points="0,60 40,55 80,45 120,48 160,35 200,42 240,30 280,38 320,25 360,32 400,28 440,34 480,22 500,24"
                              stroke="#4cd7f6"
                              strokeWidth="2"
                            />
                            <circle cx="320" cy="25" fill="#f59e0b" r="3.5" />
                          </svg>
                        </div>
                        <div className="flex items-center justify-between text-label-sm font-label-sm text-on-surface-variant pt-1">
                          <span>-24 Hours [Cold Boot]</span>
                          <span className="text-primary flex items-center gap-1">
                            <span className="material-symbols-outlined text-[14px]">info</span> Peak {(eq.spindle_temp + 3.8).toFixed(1)}°C @ 14:20
                          </span>
                          <span>Live: {eq.spindle_temp.toFixed(1)}°C</span>
                        </div>
                      </div>
                    </div>

                    {/* Action Toolbar & Work Order Lifecycle Link */}
                    <div className="col-span-12 lg:col-span-3 bg-surface-container p-4 rounded-xl flex flex-col justify-between gap-4 shadow-sm">
                      <div className="flex flex-col gap-2">
                        <span className="font-label-sm text-label-sm text-primary font-bold uppercase tracking-wider">
                          Asset Lifecycle Procedures
                        </span>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          Authorized actions for {user.full_name} ({user.skill_level} Cert).
                        </p>
                      </div>

                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => setTelemetryAsset(eq)}
                          className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-surface-container-high hover:bg-surface-variant text-on-surface font-label-md text-label-md transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[18px] text-secondary">insights</span>
                            <span>Diagnose Telemetry</span>
                          </div>
                          <span className="material-symbols-outlined text-[16px] text-on-surface-variant">chevron_right</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenNewWorkOrder(eq.asset_id, isCrit ? 'CRITICAL' : 'HIGH')}
                          className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md text-label-md font-bold transition-all shadow-sm cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[18px]">assignment_add</span>
                            <span>Create Work Order</span>
                          </div>
                          <span className="font-label-sm text-label-sm bg-on-primary-container/20 px-1.5 py-0.5 rounded">
                            PRIO: 1
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onNavigate('pm-schedules')}
                          className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-surface-container-high hover:bg-surface-variant text-on-surface font-label-md text-label-md transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[18px] text-primary">calendar_month</span>
                            <span>PM Schedule ({eq.next_pm_date || 'View'})</span>
                          </div>
                          <span className="material-symbols-outlined text-[16px] text-on-surface-variant">chevron_right</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onNavigate('dbms-sql-lab')}
                          className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-surface-container-high hover:bg-surface-variant text-on-surface font-label-md text-label-md transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[18px] text-tertiary">history</span>
                            <span>View Audit Trail</span>
                          </div>
                          <span className="material-symbols-outlined text-[16px] text-on-surface-variant">open_in_new</span>
                        </button>

                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleStatusToggle(eq.asset_id, 'OPERATIONAL')}
                            className="px-2 py-1.5 rounded bg-tertiary/15 hover:bg-tertiary/25 text-tertiary font-label-sm text-label-sm font-semibold cursor-pointer"
                          >
                            Set Operational
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusToggle(eq.asset_id, 'IN_MAINTENANCE')}
                            className="px-2 py-1.5 rounded bg-primary-container/20 hover:bg-primary-container/30 text-primary font-label-sm text-label-sm font-semibold cursor-pointer"
                          >
                            Set Maint.
                          </button>
                        </div>

                        <div className="pt-2 border-t border-outline-variant/20 space-y-1.5">
                          <div className="flex items-center justify-between font-label-sm text-label-sm">
                            <span className="text-on-surface-variant uppercase">Condition Health</span>
                            <span
                              className={`font-bold tabular-nums ${
                                health.severity === 'CRITICAL'
                                  ? 'text-error'
                                  : health.severity === 'WARNING'
                                    ? 'text-primary'
                                    : 'text-tertiary'
                              }`}
                            >
                              {health.healthScore}% · {health.severity}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                if (onTriggerTelemetry) {
                                  await onTriggerTelemetry(eq.asset_id, 'degrade');
                                }
                                await loadEquipment();
                              }}
                              className="px-2 py-1.5 rounded bg-error-container/30 hover:bg-error-container/50 text-error font-label-sm text-label-sm font-semibold cursor-pointer"
                            >
                              Test Health Drop
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (onTriggerTelemetry) {
                                  await onTriggerTelemetry(eq.asset_id, 'recover');
                                }
                                await loadEquipment();
                              }}
                              className="px-2 py-1.5 rounded bg-secondary/15 hover:bg-secondary/25 text-secondary font-label-sm text-label-sm font-semibold cursor-pointer"
                            >
                              Restore Nominal
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="px-2 py-1.5 rounded bg-surface-container-lowest flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant">
                        <span>Relational Parent:</span>
                        <span className="text-secondary font-mono">DEPT_{eq.dept_id}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {data && data.equipment.length === 0 && (
            <div className="p-10 text-center font-body-md text-on-surface-variant">
              No registered equipment matches the selected filters.
            </div>
          )}
        </div>

        {/* Grid Footer */}
        <div className="px-6 py-3 bg-surface-container flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant">
          <div className="flex items-center gap-4">
            <span>
              Showing <strong className="text-on-surface">1 - {data?.equipment.length || 0}</strong> of{' '}
              {counts.total} Registered Assets
            </span>
            <span className="hidden md:inline text-outline">• 3NF Live SQLite Query</span>
          </div>
          <span className="text-tertiary font-semibold">Indexed via idx_equipment_dept</span>
        </div>
      </div>

      {/* Bottom Inspector & Relational Schema Integrity Monitor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
        <div className="lg:col-span-6 bg-surface-container-low p-5 rounded-xl flex flex-col gap-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-tertiary">verified_user</span>
              <span className="font-headline-sm text-headline-sm text-on-surface">
                Schema &amp; Normalization Health
              </span>
            </div>
            <span className="px-2 py-0.5 rounded bg-tertiary/10 text-tertiary font-label-sm text-label-sm font-bold">
              BCNF VERIFIED
            </span>
          </div>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            All equipment entity states adhere to 3rd Normal Form. Dependent tables{' '}
            <code className="font-mono text-secondary">work_orders</code>,{' '}
            <code className="font-mono text-secondary">pm_schedules</code>, and{' '}
            <code className="font-mono text-secondary">telemetry_nodes</code> hold explicit foreign key cascades.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="flex items-center gap-2.5 bg-surface-container p-3 rounded-lg">
              <span className="material-symbols-outlined text-[18px] text-tertiary">check_circle</span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md text-on-surface">0 Transitive Anomalies</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">dept_name derived via dept_id</span>
              </div>
            </div>
            <div className="flex items-center gap-2.5 bg-surface-container p-3 rounded-lg">
              <span className="material-symbols-outlined text-[18px] text-tertiary">check_circle</span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md text-on-surface">FK RESTRICT Active</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">Orphan asset deletion prevented</span>
              </div>
            </div>
            <div className="flex items-center gap-2.5 bg-surface-container p-3 rounded-lg">
              <span className="material-symbols-outlined text-[18px] text-tertiary">check_circle</span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md text-on-surface">Unique Serial Constraints</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">
                  Zero collision across {counts.total} assets
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2.5 bg-surface-container p-3 rounded-lg">
              <span className="material-symbols-outlined text-[18px] text-secondary">sync</span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md text-on-surface">SQLite Persistence</span>
                <span className="font-label-sm text-label-sm text-secondary">3.45.3 Synchronous: NORMAL</span>
              </div>
            </div>
          </div>
        </div>

        {/* Global Asset Maintenance Log */}
        <div className="lg:col-span-6 bg-surface-container-low p-5 rounded-xl flex flex-col gap-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-secondary">history_toggle_off</span>
              <span className="font-headline-sm text-headline-sm text-on-surface">
                Global Asset Maintenance Log
              </span>
            </div>
            <span className="font-label-sm text-label-sm text-on-surface-variant">Latest Database Events</span>
          </div>
          <div className="flex flex-col gap-3">
            {(data?.recentLogs || []).slice(0, 3).map((log) => (
              <div key={log.wo_number} className="flex items-start gap-3 bg-surface-container p-2.5 rounded-lg">
                <div
                  className={`w-8 h-8 rounded flex items-center justify-center shrink-0 mt-0.5 ${
                    log.status === 'CLOSED'
                      ? 'bg-tertiary/10 text-tertiary'
                      : 'bg-primary-container/20 text-primary-fixed-dim'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {log.status === 'CLOSED' ? 'task_alt' : 'build'}
                  </span>
                </div>
                <div className="flex flex-col flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label-md text-label-md text-on-surface font-semibold truncate">
                      {log.wo_number} ({log.asset_id})
                    </span>
                    <span className="font-label-sm text-label-sm text-on-surface-variant shrink-0">{log.status}</span>
                  </div>
                  <span className="font-body-sm text-body-sm text-on-surface-variant truncate">
                    {log.notes || log.title}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Register Equipment (3NF Wizard) Modal */}
      {registerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant/40 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-primary text-[22px]">precision_manufacturing</span>
                <div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                    Register Equipment (3NF Asset Wizard)
                  </h3>
                  <p className="font-label-sm text-label-sm text-secondary">
                    Enforces UNIQUE(serial_number) &amp; REFERENCES departments(dept_id)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRegisterOpen(false)}
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Asset ID (PK)</label>
                  <input
                    required
                    type="text"
                    value={regAssetId}
                    onChange={(e) => setRegAssetId(e.target.value)}
                    placeholder="EQ-CNC-05"
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Equipment Name</label>
                  <input
                    required
                    type="text"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Mazak Variaxis i-700 5-Axis Mill"
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-body-md focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Model Code</label>
                  <input
                    type="text"
                    value={regModel}
                    onChange={(e) => setRegModel(e.target.value)}
                    placeholder="Mazak Variaxis i-700"
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                    Serial Number (UNIQUE)
                  </label>
                  <input
                    required
                    type="text"
                    value={regSerial}
                    onChange={(e) => setRegSerial(e.target.value)}
                    placeholder="MZK-JP-2025-8821"
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md focus:outline-none focus:ring-1 focus:ring-secondary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Department FK</label>
                  <select
                    value={regDeptId}
                    onChange={(e) => setRegDeptId(Number(e.target.value))}
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md focus:outline-none"
                  >
                    {(data?.departments || []).map((d) => (
                      <option key={d.dept_id} value={d.dept_id}>
                        {d.department_name} ({d.dept_id})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Category</label>
                  <select
                    value={regCategory}
                    onChange={(e) => setRegCategory(e.target.value)}
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md focus:outline-none"
                  >
                    <option value="5-Axis Milling">5-Axis Milling</option>
                    <option value="Industrial Robotics">Industrial Robotics</option>
                    <option value="Rotary Compressors">Rotary Compressors</option>
                    <option value="Hydraulic Presses">Hydraulic Presses</option>
                    <option value="Thermal Systems">Thermal Systems</option>
                    <option value="Material Handling">Material Handling</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Criticality</label>
                  <select
                    value={regCriticality}
                    onChange={(e) => setRegCriticality(e.target.value)}
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md focus:outline-none"
                  >
                    <option value="TIER-1 CRITICAL">TIER-1 CRITICAL</option>
                    <option value="TIER-2 STANDARD">TIER-2 STANDARD</option>
                    <option value="BALANCE OF PLANT">BALANCE OF PLANT</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Location</label>
                  <input
                    required
                    type="text"
                    value={regLocation}
                    onChange={(e) => setRegLocation(e.target.value)}
                    placeholder="Shop Floor B, Bay 6"
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-body-sm focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Power Rating</label>
                  <input
                    type="text"
                    value={regPower}
                    onChange={(e) => setRegPower(e.target.value)}
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-label-sm focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">Vendor</label>
                  <input
                    type="text"
                    value={regVendor}
                    onChange={(e) => setRegVendor(e.target.value)}
                    className="bg-surface-container p-2.5 rounded-lg text-on-surface font-body-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRegisterOpen(false)}
                  className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-md text-on-surface cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md font-bold cursor-pointer"
                >
                  Insert Into 3NF Catalog
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Telemetry Modal */}
      {telemetryAsset && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant/40 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-label-sm text-secondary uppercase">Live SCADA Probe · {telemetryAsset.asset_id}</span>
                <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                  {telemetryAsset.equipment_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTelemetryAsset(null)}
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-surface-container p-3 rounded-lg">
                <span className="font-label-sm text-on-surface-variant block">Vibration RMS</span>
                <span className="font-headline-sm text-secondary font-bold tabular-nums">
                  {telemetryAsset.vibration_rms.toFixed(2)} mm/s
                </span>
              </div>
              <div className="bg-surface-container p-3 rounded-lg">
                <span className="font-label-sm text-on-surface-variant block">Thermal Core</span>
                <span className="font-headline-sm text-primary font-bold tabular-nums">
                  {telemetryAsset.spindle_temp.toFixed(1)} °C
                </span>
              </div>
              <div className="bg-surface-container p-3 rounded-lg">
                <span className="font-label-sm text-on-surface-variant block">MTBF Rating</span>
                <span className="font-headline-sm text-tertiary font-bold tabular-nums">
                  {telemetryAsset.mtbf_hours} hrs
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const id = telemetryAsset.asset_id;
                  setTelemetryAsset(null);
                  onOpenNewWorkOrder(id, 'HIGH');
                }}
                className="px-4 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md font-bold cursor-pointer"
              >
                Create Diagnostic Work Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Diagnostics Modal */}
      {batchDiagOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant/40 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">multiline_chart</span>
                <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                  Plant Fleet Batch Diagnostics Sweep
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBatchDiagOpen(false)}
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(data?.equipment || []).map((eq) => (
                <div key={eq.asset_id} className="flex items-center justify-between bg-surface-container p-2.5 rounded-lg">
                  <div>
                    <span className="font-label-md text-secondary font-bold mr-2">{eq.asset_id}</span>
                    <span className="font-body-sm text-on-surface">{eq.equipment_name}</span>
                  </div>
                  <span
                    className={`font-label-sm font-bold ${
                      eq.vibration_rms > 2.2 ? 'text-error' : 'text-tertiary'
                    }`}
                  >
                    {eq.vibration_rms.toFixed(2)} mm/s · {eq.spindle_temp.toFixed(1)}°C
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setBatchDiagOpen(false)}
                className="px-4 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md font-bold cursor-pointer"
              >
                Close Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
