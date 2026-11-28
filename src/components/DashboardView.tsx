import React, { useEffect, useState } from 'react';
import type { ModuleRoute } from '../types/iemms';

interface DashboardData {
  kpis: {
    healthPct: number;
    operational: number;
    totalEq: number;
    inMaint: number;
    fault: number;
    avgMtbf: number;
    activeWoCount: number;
    critHighWos: number;
    routineWos: number;
    lowStockCount: number;
    ytdCost: number;
    laborCost: number;
    partsCost: number;
    downtimeHours: number;
  };
  overdueSchedules: Array<{
    pm_id: number;
    schedule_code: string;
    task_title: string;
    asset_id: string;
    equipment_name: string;
    department_name: string;
    assigned_tech: string;
    priority: string;
    computed_status: string;
    days_overdue: number;
  }>;
  recentWorkOrders: Array<{
    wo_id: number;
    wo_number: string;
    title: string;
    status: string;
    priority: string;
    created_at: string;
    asset_id: string;
    equipment_name: string;
    tech_name: string;
  }>;
  deptBudgets: Array<{
    dept_id: number;
    department_name: string;
    budget_usd: number;
    total_spent_usd: number;
    utilization_pct: number;
  }>;
  lowStock: Array<{
    part_number: string;
    description: string;
    supplier: string;
    stock_qty: number;
    reorder_level: number;
    unit_label: string;
  }>;
  primaryNode: {
    node_id: string;
    acoustic_db: number;
    spindle_temp: number;
    bearing_wear: number;
  } | null;
  technicians: Array<{
    tech_id: number;
    emp_code: string;
    full_name: string;
    specialty: string;
    status: string;
  }>;
}

interface DashboardViewProps {
  onNavigate: (route: ModuleRoute, focusId?: string | number) => void;
  onRefreshMeta: () => void;
  onOpenNewWorkOrder: (presetAssetId?: string, presetPriority?: string) => void;
  refreshTick: number;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onRefreshMeta,
  onOpenNewWorkOrder,
  refreshTick,
}) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [dispatchedMap, setDispatchedMap] = useState<Record<number, string>>({});
  const [dispatchingId, setDispatchingId] = useState<number | null>(null);
  const [restockingPart, setRestockingPart] = useState<string | null>(null);
  const [dispatchTechModal, setDispatchTechModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadDashboard = async () => {
    const res = await fetch('/api/dashboard');
    if (res.ok) {
      setData(await res.json());
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [refreshTick]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleQuickGenWo = async (pmId: number) => {
    setDispatchingId(pmId);
    try {
      const res = await fetch(`/api/pm-schedules/${pmId}/generate-wo`, { method: 'POST' });
      const json = await res.json();
      if (res.ok) {
        setDispatchedMap((m) => ({ ...m, [pmId]: json.woNumber }));
        showToast(`Atomic transaction committed: ${json.woNumber} created and next_due incremented.`);
        await loadDashboard();
        onRefreshMeta();
      }
    } finally {
      setDispatchingId(null);
    }
  };

  const handleRestock = async (partNumber: string) => {
    setRestockingPart(partNumber);
    try {
      const res = await fetch(`/api/parts/${encodeURIComponent(partNumber)}/restock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qty: 10 }),
      });
      if (res.ok) {
        showToast(`Restock requisition fulfilled for ${partNumber} (+10 units).`);
        await loadDashboard();
        onRefreshMeta();
      }
    } finally {
      setRestockingPart(null);
    }
  };

  const handleDownloadReport = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value'],
      ['Fleet Health %', `${data.kpis.healthPct}%`],
      ['Operational Units', `${data.kpis.operational}/${data.kpis.totalEq}`],
      ['Active Work Orders', String(data.kpis.activeWoCount)],
      ['Low Stock SKUs', String(data.kpis.lowStockCount)],
      ['YTD Maintenance Cost', `$${data.kpis.ytdCost}`],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iemms_plant_report_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Plant Engineering Telemetry CSV report generated.');
  };

  if (!data) {
    return (
      <div className="p-6 space-y-6 animate-pulse">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-surface-container rounded-xl" />
          ))}
        </div>
        <div className="h-80 bg-surface-container rounded-xl" />
      </div>
    );
  }

  const { kpis } = data;
  const opPct = kpis.totalEq ? (kpis.operational / kpis.totalEq) * 100 : 0;
  const maintPct = kpis.totalEq ? (kpis.inMaint / kpis.totalEq) * 100 : 0;
  const faultPct = kpis.totalEq ? (kpis.fault / kpis.totalEq) * 100 : 0;

  return (
    <div className="flex flex-col w-full">
      {/* Sub-Header Technical Bar */}
      <div className="w-full bg-surface-container-lowest px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-6 overflow-x-auto text-nowrap">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-tertiary animate-pulse" />
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
              DBMS Engine:
            </span>
            <span className="font-label-sm text-label-sm text-secondary bg-surface-container-high px-2 py-0.5 rounded">
              SQLite 3.45.3 [PRAGMA foreign_keys = ON]
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[15px] text-tertiary">bolt</span>
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">API:</span>
            <span className="font-label-sm text-label-sm text-tertiary">Express + WAL Persistent</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[15px] text-primary">schema</span>
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
              Schema Objects:
            </span>
            <span className="font-label-sm text-label-sm text-on-surface font-semibold">
              11 Tables · 5 Views · 7 Triggers Active
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[15px] text-secondary">storage</span>
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
              Storage Target:
            </span>
            <span className="font-label-sm text-label-sm text-on-surface">
              iemms.db <span className="text-on-surface-variant">(Disk Persistent)</span>
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">CYCLE: 850ms</span>
          <span className="px-2 py-0.5 rounded bg-tertiary-container text-on-tertiary-container font-label-sm text-label-sm font-semibold tracking-wider uppercase">
            Healthy
          </span>
        </div>
      </div>

      {toast && (
        <div className="mx-6 mt-4 px-4 py-2.5 rounded-lg bg-tertiary-container/20 border border-tertiary text-tertiary font-label-sm text-label-sm flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">check_circle</span>
          <span>{toast}</span>
        </div>
      )}

      <div className="p-6 flex flex-col gap-6">
        {/* Top KPI Matrix (4 Units) */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* KPI 1 */}
          <div className="bg-surface-container p-5 rounded-xl flex flex-col justify-between shadow-md relative overflow-hidden">
            <div className="absolute -right-6 -bottom-6 w-28 h-28 bg-tertiary/5 rounded-full blur-2xl pointer-events-none" />
            <div className="flex items-start justify-between">
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                  Fleet Operational Health
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums">
                    {kpis.healthPct}%
                  </span>
                  <span className="font-label-md text-label-md text-tertiary font-semibold tabular-nums">
                    {kpis.operational} / {kpis.totalEq} Units
                  </span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-surface-container-high text-tertiary">
                <span className="material-symbols-outlined text-[24px]">precision_manufacturing</span>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2">
              <div className="w-full bg-surface-container-lowest h-2 rounded-full overflow-hidden flex">
                <div className="bg-tertiary h-full transition-all" style={{ width: `${opPct}%` }} />
                <div className="bg-primary-container h-full transition-all" style={{ width: `${maintPct}%` }} />
                <div className="bg-error h-full transition-all" style={{ width: `${faultPct}%` }} />
              </div>
              <div className="flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant">
                <span>
                  {kpis.inMaint} Under PM · <span className="text-error font-semibold">{kpis.fault} Fault</span>
                </span>
                <span className="text-on-surface font-mono">MTBF: {kpis.avgMtbf} hrs</span>
              </div>
            </div>
          </div>

          {/* KPI 2 */}
          <div className="bg-surface-container p-5 rounded-xl flex flex-col justify-between shadow-md">
            <div className="flex items-start justify-between">
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                  Active Work Orders
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-headline-lg text-headline-lg text-primary tabular-nums">
                    {kpis.activeWoCount}
                  </span>
                  <span className="font-label-md text-label-md text-on-surface-variant">Open Directives</span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-surface-container-high text-primary">
                <span className="material-symbols-outlined text-[24px]">engineering</span>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between pt-2 bg-surface-container-low px-3 py-2 rounded-lg">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-error animate-ping" />
                <span className="font-label-sm text-label-sm text-error font-bold">{kpis.critHighWos} CRIT/HIGH</span>
                <span className="text-outline">|</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">{kpis.routineWos} Routine</span>
              </div>
              <span className="font-label-sm text-label-sm text-secondary bg-surface-container px-2 py-0.5 rounded font-mono">
                Techs: {data.technicians.length}/8
              </span>
            </div>
          </div>

          {/* KPI 3 */}
          <div className="bg-surface-container p-5 rounded-xl flex flex-col justify-between shadow-md">
            <div className="flex items-start justify-between">
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                  Spare Parts Deficit
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-headline-lg text-headline-lg text-error tabular-nums">
                    {kpis.lowStockCount}
                  </span>
                  <span className="font-label-md text-label-md text-error">SKUs Below Min</span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-surface-container-high text-error">
                <span className="material-symbols-outlined text-[24px]">production_quantity_limits</span>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between font-label-sm text-label-sm">
              <button
                type="button"
                onClick={() => onNavigate('inventory-and-parts')}
                className="flex items-center gap-1.5 text-primary-fixed-dim hover:text-primary cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_forward</span>
                <span>Auto PO Trigger Armed</span>
              </button>
              <span className="px-2 py-0.5 rounded bg-error-container text-on-error-container font-semibold uppercase">
                Reorder Req
              </span>
            </div>
          </div>

          {/* KPI 4 */}
          <div className="bg-surface-container p-5 rounded-xl flex flex-col justify-between shadow-md">
            <div className="flex items-start justify-between">
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                  YTD Financial Impact
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums">
                    ${kpis.ytdCost.toLocaleString()}
                  </span>
                  <span className="font-label-sm text-label-sm text-tertiary">-14% vs FY24</span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-surface-container-high text-secondary">
                <span className="material-symbols-outlined text-[24px]">query_stats</span>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant bg-surface-container-lowest p-2 rounded-lg">
              <span>
                Labor: <span className="text-on-surface font-mono">${(kpis.laborCost / 1000).toFixed(1)}k</span>
              </span>
              <span>
                Parts: <span className="text-on-surface font-mono">${(kpis.partsCost / 1000).toFixed(1)}k</span>
              </span>
              <span className="text-secondary font-mono">Downtime: {kpis.downtimeHours}h</span>
            </div>
          </div>
        </div>

        {/* Main Command Room Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Cols */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            {/* 1. Urgent Preventive & Overdue Maintenance */}
            <div className="bg-surface-container rounded-xl shadow-md overflow-hidden">
              <div className="px-6 py-4 bg-surface-container-high flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-error text-[22px]">warning</span>
                  <div>
                    <h2 className="font-headline-sm text-headline-sm text-on-surface">
                      Urgent Preventive &amp; Overdue Maintenance
                    </h2>
                    <p className="font-label-sm text-label-sm text-on-surface-variant">
                      Direct view abstraction: <code className="text-secondary">vw_overdue_maintenance</code>
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded bg-error-container text-on-error-container font-label-sm text-label-sm font-bold whitespace-nowrap">
                  {data.overdueSchedules.length} PRIORITY TASKS
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-body-sm text-body-sm">
                  <thead className="bg-surface-container-lowest text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Equipment &amp; Tag</th>
                      <th className="py-3 px-4">Deficit Window</th>
                      <th className="py-3 px-4">Assigned Lead</th>
                      <th className="py-3 px-4">Urgency</th>
                      <th className="py-3 px-4 text-right">Direct Pipeline</th>
                    </tr>
                  </thead>
                  <tbody className="text-on-surface">
                    {data.overdueSchedules.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-tertiary font-label-md">
                          All preventive maintenance schedules are currently within compliance windows.
                        </td>
                      </tr>
                    ) : (
                      data.overdueSchedules.map((sch, idx) => {
                        const isOverdue = sch.computed_status === 'OVERDUE';
                        const generatedWo = dispatchedMap[sch.pm_id];
                        return (
                          <tr
                            key={sch.pm_id}
                            className={`${
                              idx % 2 === 0 ? 'bg-surface-container' : 'bg-surface-container-low'
                            } hover:bg-surface-container-high transition-colors`}
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-headline-sm text-headline-sm text-on-surface leading-snug">
                                {sch.equipment_name}
                              </div>
                              <div className="font-label-sm text-label-sm text-secondary tracking-wide">
                                {sch.asset_id} · {sch.schedule_code}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-label-sm text-label-sm font-bold whitespace-nowrap ${
                                  isOverdue
                                    ? 'bg-error-container text-error'
                                    : 'bg-surface-container-highest text-primary'
                                }`}
                              >
                                {isOverdue && <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping" />}
                                {isOverdue
                                  ? `OVERDUE BY ${Math.max(1, sch.days_overdue)} DAYS`
                                  : `DUE IN ${Math.abs(sch.days_overdue)} DAYS`}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 font-label-md text-label-md">
                              <div className="text-on-surface">{sch.assigned_tech || 'Rotational Pool'}</div>
                              <div className="font-label-sm text-label-sm text-on-surface-variant">
                                {sch.department_name}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded font-label-sm text-label-sm font-bold uppercase tracking-wide whitespace-nowrap ${
                                  sch.priority.includes('P1')
                                    ? 'bg-error text-surface'
                                    : sch.priority.includes('P2')
                                      ? 'bg-primary text-on-primary'
                                      : 'bg-surface-variant text-on-surface-variant'
                                }`}
                              >
                                {sch.priority}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              {generatedWo ? (
                                <button
                                  type="button"
                                  onClick={() => onNavigate('work-orders')}
                                  className="px-3 py-1.5 rounded bg-tertiary-container text-on-tertiary-container font-label-md text-label-md font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-[16px]">check</span>
                                  <span>{generatedWo}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={dispatchingId === sch.pm_id}
                                  onClick={() => handleQuickGenWo(sch.pm_id)}
                                  className="px-3 py-1.5 rounded bg-primary-container text-on-primary-container font-label-md text-label-md font-bold hover:bg-primary transition-all shadow-sm active:scale-95 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                                >
                                  <span className="material-symbols-outlined text-[16px]">
                                    {dispatchingId === sch.pm_id ? 'sync' : 'bolt'}
                                  </span>
                                  <span>{dispatchingId === sch.pm_id ? 'Dispatching...' : '1-Click Gen WO'}</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2. Vibration & Acoustic Telemetry Aggregator */}
            <div className="bg-surface-container rounded-xl p-5 shadow-md flex flex-col gap-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-secondary animate-pulse" />
                    <h3 className="font-headline-sm text-headline-sm text-on-surface">
                      Vibration &amp; Acoustic Telemetry Aggregator (24h Waveform)
                    </h3>
                  </div>
                  <p className="font-label-sm text-label-sm text-on-surface-variant">
                    SCADA Sensor Ring telemetry sync · Haas 5-Axis CNC [P1-NODE-09]
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-1 bg-surface-container-lowest rounded text-secondary font-label-sm text-label-sm font-mono">
                    RMS Nom: &lt;1.2 mm/s
                  </span>
                  <span className="px-2 py-1 bg-error-container text-error rounded font-label-sm text-label-sm font-mono font-bold">
                    PEAK TRANSIENT: 4.82 mm/s
                  </span>
                </div>
              </div>

              <div className="w-full bg-surface-container-lowest rounded-lg p-4 relative overflow-hidden flex flex-col justify-end">
                <div className="absolute inset-0 flex flex-col justify-between p-4 opacity-15 pointer-events-none">
                  <div className="border-b border-secondary border-dashed w-full" />
                  <div className="border-b border-primary border-dashed w-full" />
                  <div className="border-b border-tertiary border-dashed w-full" />
                  <div className="border-b border-secondary border-dashed w-full" />
                </div>
                <div className="relative z-10 w-full h-36 flex items-end">
                  <svg className="w-full h-full text-secondary overflow-visible" preserveAspectRatio="none" viewBox="0 0 700 120">
                    <defs>
                      <linearGradient id="telemetryGrad" x1="0%" x2="0%" y1="0%" y2="100%">
                        <stop offset="0%" stopColor="#4cd7f6" stopOpacity="0.35" />
                        <stop offset="100%" stopColor="#4cd7f6" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M 0,90 Q 35,80 70,88 T 140,85 T 210,92 T 280,75 T 350,82 T 420,50 T 450,20 T 480,110 T 520,85 T 590,80 T 660,86 T 700,82 L 700,120 L 0,120 Z"
                      fill="url(#telemetryGrad)"
                    />
                    <line opacity="0.6" stroke="#ffb95f" strokeDasharray="4,4" strokeWidth="1" x1="0" x2="700" y1="45" y2="45" />
                    <path
                      d="M 0,90 Q 35,80 70,88 T 140,85 T 210,92 T 280,75 T 350,82 T 420,50 T 450,20 T 480,110 T 520,85 T 590,80 T 660,86 T 700,82"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="2.5"
                    />
                    <circle className="animate-ping" cx="450" cy="20" fill="#ffb4ab" r="5" />
                    <circle cx="450" cy="20" fill="#93000a" r="4" />
                  </svg>
                </div>
                <div className="flex items-center justify-between pt-3 font-label-sm text-label-sm text-on-surface-variant font-mono z-10">
                  <span>-24h (T-00:00)</span>
                  <span className="hidden sm:inline">-18h</span>
                  <span className="hidden sm:inline">-12h</span>
                  <span className="text-error font-bold">SPIKE: T-04h (Harmonic Bearing Res.)</span>
                  <span className="hidden sm:inline">-6h</span>
                  <span className="text-secondary font-bold">LIVE (NOW)</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-surface-container-low p-3 rounded-lg flex items-center justify-between">
                  <span className="font-label-sm text-label-sm text-on-surface-variant">Acoustic dB:</span>
                  <span className="font-label-md text-label-md text-on-surface font-mono font-bold">
                    {data.primaryNode?.acoustic_db ?? 78.4} dB <span className="text-tertiary text-label-sm">NOM</span>
                  </span>
                </div>
                <div className="bg-surface-container-low p-3 rounded-lg flex items-center justify-between">
                  <span className="font-label-sm text-label-sm text-on-surface-variant">Spindle Temp:</span>
                  <span className="font-label-md text-label-md text-primary font-mono font-bold">
                    {data.primaryNode?.spindle_temp ?? 64.8} °C <span className="text-primary-fixed text-label-sm">+3.2°</span>
                  </span>
                </div>
                <div className="bg-surface-container-low p-3 rounded-lg flex items-center justify-between">
                  <span className="font-label-sm text-label-sm text-on-surface-variant">Bearing Wear Ind:</span>
                  <span className="font-label-md text-label-md text-error font-mono font-bold">
                    {data.primaryNode?.bearing_wear ?? 0.88} / 1.0{' '}
                    <span className="text-error text-label-sm">FAIL RISK</span>
                  </span>
                </div>
              </div>
            </div>

            {/* 3. Recent Work Orders Dynamic Feed */}
            <div className="bg-surface-container rounded-xl p-5 shadow-md flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary text-[22px]">format_list_bulleted</span>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">
                    Recent Work Orders Dynamic Feed
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('work-orders')}
                  className="text-secondary hover:text-secondary-fixed text-label-md font-label-md flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Inspect All ({kpis.activeWoCount} Active)</span>
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </button>
              </div>
              <div className="flex flex-col gap-2.5">
                {data.recentWorkOrders.map((wo) => (
                  <button
                    key={wo.wo_id}
                    type="button"
                    onClick={() => onNavigate('work-orders', wo.wo_id)}
                    className="w-full text-left p-3.5 bg-surface-container-low rounded-lg flex items-center justify-between gap-4 hover:bg-surface-container-high transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`px-2 py-1 rounded font-label-sm text-label-sm font-bold font-mono shrink-0 ${
                          wo.status === 'CLOSED'
                            ? 'bg-tertiary-container/20 text-tertiary'
                            : wo.status === 'INSPECTING'
                              ? 'bg-primary-container/20 text-primary'
                              : 'bg-secondary-container/20 text-secondary'
                        }`}
                      >
                        {wo.wo_number}
                      </span>
                      <div className="min-w-0">
                        <div className="font-label-lg text-label-lg text-on-surface font-semibold truncate">
                          {wo.title}
                        </div>
                        <div className="font-label-sm text-label-sm text-on-surface-variant truncate">
                          {wo.equipment_name} · Assigned to{' '}
                          <span className="text-on-surface">{wo.tech_name || 'Unassigned'}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full font-label-sm text-label-sm font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                          wo.status === 'CLOSED'
                            ? 'bg-tertiary-container/30 text-tertiary'
                            : wo.status === 'INSPECTING'
                              ? 'bg-surface-container-highest text-primary-fixed-dim'
                              : 'bg-secondary-container/30 text-secondary'
                        }`}
                      >
                        {wo.status === 'CLOSED' ? (
                          <span className="material-symbols-outlined text-[14px]">done_all</span>
                        ) : (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              wo.status === 'INSPECTING' ? 'bg-primary-fixed-dim' : 'bg-secondary animate-pulse'
                            }`}
                          />
                        )}
                        {wo.status}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right 4 Cols */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            {/* 1. Fast Operational Dispatch */}
            <div className="bg-surface-container rounded-xl p-5 shadow-md flex flex-col gap-3">
              <div className="flex items-center justify-between mb-1">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider font-semibold">
                  Fast Operational Dispatch
                </span>
                <span className="material-symbols-outlined text-primary text-[20px]">flash_on</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenNewWorkOrder('EQ-HYD-04', 'CRITICAL')}
                  className="p-3 rounded-lg bg-surface-container-high hover:bg-error-container hover:text-on-error-container text-on-surface flex flex-col items-center justify-center gap-1 transition-all group cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px] text-error group-hover:scale-110 transition-transform">
                    report_problem
                  </span>
                  <span className="font-label-md text-label-md font-semibold">Log Fault</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDispatchTechModal(true)}
                  className="p-3 rounded-lg bg-surface-container-high hover:bg-secondary-container/40 text-on-surface flex flex-col items-center justify-center gap-1 transition-all group cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px] text-secondary group-hover:scale-110 transition-transform">
                    person_pin
                  </span>
                  <span className="font-label-md text-label-md font-semibold">Dispatch Tech</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dbms-sql-lab')}
                  className="p-3 rounded-lg bg-surface-container-high hover:bg-primary-container hover:text-on-primary-container text-on-surface flex flex-col items-center justify-center gap-1 transition-all group cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary group-hover:scale-110 transition-transform">
                    terminal
                  </span>
                  <span className="font-label-md text-label-md font-semibold">Emergency SQL</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="p-3 rounded-lg bg-surface-container-high hover:bg-tertiary-container hover:text-on-tertiary-container text-on-surface flex flex-col items-center justify-center gap-1 transition-all group cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px] text-tertiary group-hover:scale-110 transition-transform">
                    summarize
                  </span>
                  <span className="font-label-md text-label-md font-semibold">Gen Report</span>
                </button>
              </div>
            </div>

            {/* 2. Budget Utilization */}
            <div className="bg-surface-container rounded-xl p-5 shadow-md flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">Budget Utilization</h3>
                  <p className="font-label-sm text-label-sm text-on-surface-variant">
                    <code className="text-secondary">vw_dept_maintenance_costs</code>
                  </p>
                </div>
                <span className="font-label-sm text-label-sm text-tertiary font-mono font-bold">FY25 Q2</span>
              </div>
              <div className="flex flex-col gap-4">
                {data.deptBudgets.slice(0, 3).map((dept, i) => {
                  const barColor = i === 0 ? 'bg-secondary' : i === 1 ? 'bg-tertiary' : 'bg-primary-container';
                  return (
                    <div key={dept.dept_id} className="flex flex-col gap-1.5">
                      <div className="flex justify-between items-center font-label-md text-label-md">
                        <span className="text-on-surface">{dept.department_name}</span>
                        <span className="font-mono text-on-surface font-semibold tabular-nums">
                          ${(dept.total_spent_usd / 1000).toFixed(2)}k{' '}
                          <span className="text-on-surface-variant font-normal">
                            / ${(dept.budget_usd / 1000).toFixed(1)}k
                          </span>
                        </span>
                      </div>
                      <div className="w-full bg-surface-container-lowest h-2 rounded-full overflow-hidden">
                        <div
                          className={`${barColor} h-full rounded-full`}
                          style={{ width: `${Math.min(100, dept.utilization_pct)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-label-sm font-label-sm text-on-surface-variant">
                        <span>{dept.utilization_pct}% Utilized</span>
                        <span className={i === 2 ? 'text-primary' : 'text-tertiary'}>
                          {i === 2 ? 'Burn Rate Alert' : i === 0 ? 'Within Limits' : 'Nominal'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Low Stock Inventory */}
            <div className="bg-surface-container rounded-xl shadow-md overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 bg-surface-container-high flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-error text-[20px]">inventory_2</span>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">Low Stock Inventory</h3>
                </div>
                <span className="font-label-sm text-label-sm text-secondary">
                  <code>vw_low_stock_parts</code>
                </span>
              </div>
              <div className="p-4 flex flex-col gap-3">
                {data.lowStock.slice(0, 3).map((part) => (
                  <div key={part.part_number} className="p-3 bg-surface-container-lowest rounded-lg flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-label-md text-label-md text-secondary font-mono font-bold">
                          {part.part_number}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-label-sm text-label-sm font-bold ${
                            part.stock_qty <= 1
                              ? 'bg-error-container text-error'
                              : 'bg-primary-container text-on-primary-container'
                          }`}
                        >
                          {part.stock_qty} {part.unit_label === 'Liters' ? 'L Left' : 'In Stock'}
                        </span>
                      </div>
                      <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">
                        Min: {part.reorder_level} {part.unit_label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label-sm text-label-sm text-on-surface truncate">{part.supplier}</span>
                      <button
                        type="button"
                        disabled={restockingPart === part.part_number}
                        onClick={() => handleRestock(part.part_number)}
                        className="px-2.5 py-1 rounded bg-secondary text-on-secondary font-label-sm text-label-sm font-semibold hover:bg-secondary-fixed transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        {restockingPart === part.part_number ? 'Ordering...' : 'Restock Requisition'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dispatch Technician Modal */}
      {dispatchTechModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-surface-container-low border border-outline-variant/40 rounded-xl max-w-lg w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline-sm text-headline-sm text-on-surface">Dispatch Field Technician</h3>
              <button
                type="button"
                onClick={() => setDispatchTechModal(false)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {data.technicians.map((t) => (
                <div
                  key={t.tech_id}
                  className="p-3 rounded-lg bg-surface-container flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-label-md text-on-surface font-semibold">
                      {t.full_name} <span className="text-secondary">({t.emp_code})</span>
                    </div>
                    <div className="font-label-sm text-on-surface-variant">{t.specialty}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDispatchTechModal(false);
                      showToast(`Dispatched ${t.full_name} (${t.emp_code}) to active plant fault queue.`);
                    }}
                    className="px-3 py-1.5 rounded bg-primary-container text-on-primary-container font-label-sm font-bold hover:bg-primary cursor-pointer"
                  >
                    Assign Bay
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
