import React, { useCallback, useEffect, useState } from 'react';
import type { AudioConfig, ModuleRoute } from '../types/iemms';
import { playAccessGrantedChime, playAccessDeniedBuzz, playProcessingTick } from '../utils/audioSynth';

interface PmScheduleRow {
  pm_id: number;
  schedule_code: string;
  task_title: string;
  spec_meta: string;
  asset_id: string;
  equipment_name: string;
  model_code: string;
  location: string;
  department_name: string;
  cadence_days: number;
  cadence_label: string;
  last_service: string;
  next_due: string;
  priority: string;
  assigned_tech_id: number | null;
  assigned_tech: string | null;
  emp_code: string | null;
  initials: string | null;
  skill_grade: string | null;
  is_paused: number;
  last_wo_code: string;
  computed_status: 'OVERDUE' | 'DUE_SOON' | 'SCHEDULED' | 'PAUSED';
  days_overdue: number;
}

interface PmSchedulesViewProps {
  audioConfig: AudioConfig;
  onNavigate: (route: ModuleRoute, focusId?: string | number) => void;
  onRefreshMeta: () => void;
  refreshTick: number;
}

export const PmSchedulesView: React.FC<PmSchedulesViewProps> = ({
  audioConfig,
  onNavigate,
  onRefreshMeta,
  refreshTick,
}) => {
  const [schedules, setSchedules] = useState<PmScheduleRow[]>([]);
  const [equipment, setEquipment] = useState<Array<{ asset_id: string; equipment_name: string }>>([]);
  const [technicians, setTechnicians] = useState<Array<{ tech_id: number; emp_code: string; full_name: string }>>([]);

  const [tab, setTab] = useState<'ALL' | 'OVERDUE' | 'DUE_SOON' | 'MONTHLY' | 'QUARTERLY' | 'PAUSED'>('ALL');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [prioFilter, setPrioFilter] = useState('ALL');

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [editSchedule, setEditSchedule] = useState<PmScheduleRow | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // New PM fields
  const [newAsset, setNewAsset] = useState('EQ-CNC-01');
  const [newTitle, setNewTitle] = useState('');
  const [newSpec, setNewSpec] = useState('ISO VG 68 • LASER CHECK');
  const [newCadence, setNewCadence] = useState(30);
  const [newDue, setNewDue] = useState('2025-06-05');
  const [newPriority, setNewPriority] = useState('P2 - HIGH');
  const [newTechId, setNewTechId] = useState<number>(1);

  // Edit PM fields
  const [editCadence, setEditCadence] = useState(30);
  const [editDue, setEditDue] = useState('');
  const [editPriority, setEditPriority] = useState('P2 - HIGH');
  const [editTechId, setEditTechId] = useState<string>('');

  const loadSchedules = useCallback(async () => {
    try {
      const res = await fetch('/api/pm-schedules');
      if (res.ok) {
        const d = await res.json();
        setSchedules(d.schedules || []);
        setEquipment(d.equipment || []);
        setTechnicians(d.technicians || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules, refreshTick]);

  const overdueCount = schedules.filter((s) => s.computed_status === 'OVERDUE').length;
  const dueSoonCount = schedules.filter((s) => s.computed_status === 'DUE_SOON').length;
  const scheduledCount = schedules.filter((s) => s.computed_status === 'SCHEDULED').length;
  const pausedCount = schedules.filter((s) => s.computed_status === 'PAUSED').length;
  const compliancePct = schedules.length ? Math.round((scheduledCount / schedules.length) * 100) : 100;

  const departments = Array.from(new Set(schedules.map((s) => s.department_name)));

  const filtered = schedules.filter((s) => {
    if (tab === 'OVERDUE' && s.computed_status !== 'OVERDUE') return false;
    if (tab === 'DUE_SOON' && s.computed_status !== 'DUE_SOON') return false;
    if (tab === 'MONTHLY' && s.cadence_days > 30) return false;
    if (tab === 'QUARTERLY' && s.cadence_days < 60) return false;
    if (tab === 'PAUSED' && s.computed_status !== 'PAUSED') return false;
    if (deptFilter !== 'ALL' && s.department_name !== deptFilter) return false;
    if (prioFilter !== 'ALL' && !s.priority.includes(prioFilter)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        s.schedule_code.toLowerCase().includes(q) ||
        s.task_title.toLowerCase().includes(q) ||
        s.asset_id.toLowerCase().includes(q) ||
        (s.assigned_tech || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleGenerateWo = async (s: PmScheduleRow) => {
    try {
      const res = await fetch(`/api/pm-schedules/${s.pm_id}/generate-wo`, { method: 'POST' });
      const d = await res.json();
      if (!res.ok) {
        playAccessDeniedBuzz(audioConfig);
        setBanner({ type: 'err', text: d.error || 'Failed to generate PM work order.' });
      } else {
        playAccessGrantedChime(audioConfig);
        setBanner({
          type: 'ok',
          text: `Atomic commit: ${d.woNumber} dispatched for ${s.asset_id} & ${s.schedule_code} next_due shifted +${s.cadence_days}d.`,
        });
        await loadSchedules();
        onRefreshMeta();
      }
    } catch (err) {
      playAccessDeniedBuzz(audioConfig);
      setBanner({ type: 'err', text: String(err) });
    }
  };

  const handleBatchAutomate = async () => {
    try {
      const res = await fetch('/api/pm-schedules/batch-automate', { method: 'POST' });
      const d = await res.json();
      if (res.ok) {
        playAccessGrantedChime(audioConfig);
        setBanner({
          type: 'ok',
          text:
            d.count > 0
              ? `Batch Automation committed ${d.count} overdue work orders (${d.generated.join(', ')}).`
              : 'No overdue schedules remaining — compliance sweep clean.',
        });
        await loadSchedules();
        onRefreshMeta();
      }
    } catch {
      playAccessDeniedBuzz(audioConfig);
    }
  };

  const handleTogglePause = async (s: PmScheduleRow) => {
    try {
      const res = await fetch(`/api/pm-schedules/${s.pm_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_paused: s.is_paused ? 0 : 1 }),
      });
      if (res.ok) {
        playProcessingTick(audioConfig);
        await loadSchedules();
        onRefreshMeta();
      }
    } catch {
      playAccessDeniedBuzz(audioConfig);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/pm-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset_id: newAsset,
          task_title: newTitle,
          spec_meta: newSpec,
          cadence_days: newCadence,
          next_due: newDue,
          priority: newPriority,
          assigned_tech_id: newTechId,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        playAccessDeniedBuzz(audioConfig);
        setBanner({ type: 'err', text: d.error || 'Failed to create schedule.' });
      } else {
        playAccessGrantedChime(audioConfig);
        setNewModalOpen(false);
        setNewTitle('');
        setBanner({ type: 'ok', text: `PM Schedule ${d.schedule_code} added to SQLite automation matrix.` });
        await loadSchedules();
        onRefreshMeta();
      }
    } catch (err) {
      playAccessDeniedBuzz(audioConfig);
      setBanner({ type: 'err', text: String(err) });
    }
  };

  const openEdit = (s: PmScheduleRow) => {
    setEditSchedule(s);
    setEditCadence(s.cadence_days);
    setEditDue(s.next_due);
    setEditPriority(s.priority);
    setEditTechId(s.assigned_tech_id ? String(s.assigned_tech_id) : '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSchedule) return;
    try {
      const res = await fetch(`/api/pm-schedules/${editSchedule.pm_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cadence_days: editCadence,
          next_due: editDue,
          priority: editPriority,
          assigned_tech_id: editTechId ? Number(editTechId) : null,
        }),
      });
      if (res.ok) {
        playAccessGrantedChime(audioConfig);
        setEditSchedule(null);
        setBanner({ type: 'ok', text: `Updated schedule ${editSchedule.schedule_code} parameters.` });
        await loadSchedules();
        onRefreshMeta();
      }
    } catch {
      playAccessDeniedBuzz(audioConfig);
    }
  };

  return (
    <div className="p-6 flex flex-col gap-6 max-w-[1720px] mx-auto w-full">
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
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Top View Telemetry & DBMS Schema Metadata Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-xl bg-surface-container-low shadow-sm">
        <div className="flex items-start lg:items-center gap-3">
          <div className="p-2 rounded-lg bg-surface-container-high text-secondary flex items-center justify-center">
            <span className="material-symbols-outlined text-[20px]">view_timeline</span>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-headline-sm text-headline-sm text-on-surface font-semibold tracking-tight">
                Preventive Maintenance Schedules &amp; Automation
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-surface-container-highest text-secondary font-label-sm text-label-sm uppercase tracking-wide">
                AUTO-CRON ACTIVE
              </span>
            </div>
            <p className="font-label-sm text-label-sm text-on-surface-variant flex items-center gap-1.5 mt-0.5">
              <span className="material-symbols-outlined text-[14px] text-outline">database</span>
              <span>
                Backed by view: <span className="text-secondary font-semibold">vw_overdue_maintenance</span> &amp;
                table: <span className="text-primary font-semibold">pm_schedules</span> (FK → asset_id, assigned_tech_id)
              </span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-end lg:self-center">
          <div className="px-2.5 py-1.5 rounded-lg bg-surface-container-lowest flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse" />
            <span className="font-label-sm text-label-sm text-tertiary">TRIGGERS: COMPILED [0 DRIFT]</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-surface-container-lowest flex items-center gap-1.5 text-on-surface-variant">
            <span className="material-symbols-outlined text-[14px]">sync</span>
            <span className="font-label-sm text-label-sm">EVAL: 60s INTERVAL</span>
          </div>
        </div>
      </div>

      {/* Section 1: Top Metrics Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="font-label-sm text-label-sm uppercase tracking-wider">Total Active Schedules</span>
            <span className="material-symbols-outlined text-[18px] text-secondary">calendar_month</span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-headline-lg font-bold text-on-surface font-headline-lg tabular-nums">
              {schedules.length}
            </span>
            <span className="font-label-md text-label-md text-secondary">Defined PMs</span>
          </div>
          <div className="mt-3 pt-3 flex items-center justify-between text-on-surface-variant bg-surface-container-lowest/60 px-2 py-1.5 rounded-lg">
            <span className="font-label-sm text-label-sm">Recurrence Scope</span>
            <span className="font-label-sm text-label-sm text-on-surface font-semibold">14d • 30d • 45d • 90d</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-4 -bottom-4 w-20 h-20 bg-error-container/20 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="font-label-sm text-label-sm uppercase tracking-wider text-error">Overdue PMs</span>
            <span className="material-symbols-outlined text-[18px] text-error">warning</span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-headline-lg font-bold text-error font-headline-lg tabular-nums">{overdueCount}</span>
            <span className="font-label-md text-label-md text-error">Overdue</span>
            {overdueCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-lg bg-error-container text-on-error-container font-label-sm text-label-sm animate-pulse ml-auto font-semibold">
                ACTION REQ
              </span>
            )}
          </div>
          <div className="mt-3 pt-3 flex items-center justify-between text-on-surface-variant bg-surface-container-lowest/60 px-2 py-1.5 rounded-lg">
            <span className="font-label-sm text-label-sm text-error">Max Deviation: -3 Days</span>
            <span className="font-label-sm text-label-sm text-error font-semibold">Haas VF-4SS + Denison</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-4 -bottom-4 w-20 h-20 bg-primary-container/20 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary">Due in Next 7 Days</span>
            <span className="material-symbols-outlined text-[18px] text-primary">pending_actions</span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-headline-lg font-bold text-primary font-headline-lg tabular-nums">{dueSoonCount}</span>
            <span className="font-label-md text-label-md text-primary">Approaching</span>
            <span className="px-1.5 py-0.5 rounded-lg bg-surface-container-highest text-primary-fixed-dim font-label-sm text-label-sm ml-auto">
              P1 • P2 Prioritized
            </span>
          </div>
          <div className="mt-3 pt-3 flex items-center justify-between text-on-surface-variant bg-surface-container-lowest/60 px-2 py-1.5 rounded-lg">
            <span className="font-label-sm text-label-sm">Next Trigger</span>
            <span className="font-label-sm text-label-sm text-primary font-semibold">Tomorrow (08:00 UTC)</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="font-label-sm text-label-sm uppercase tracking-wider text-tertiary">
              On-Track / Compliant
            </span>
            <span className="material-symbols-outlined text-[18px] text-tertiary">verified</span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-headline-lg font-bold text-tertiary font-headline-lg tabular-nums">
              {scheduledCount}
            </span>
            <span className="font-label-md text-label-md text-tertiary">Nominal</span>
            <span className="px-1.5 py-0.5 rounded-lg bg-tertiary-container/20 text-tertiary font-label-sm text-label-sm ml-auto font-semibold tabular-nums">
              {compliancePct}% ON-TIME
            </span>
          </div>
          <div className="mt-3 pt-3 flex items-center justify-between text-on-surface-variant bg-surface-container-lowest/60 px-2 py-1.5 rounded-lg">
            <span className="font-label-sm text-label-sm">Compliance Target</span>
            <span className="font-label-sm text-label-sm text-on-surface font-semibold">&gt; 90.0% Operational</span>
          </div>
        </div>
      </div>

      {/* Section 2: Operational Controls & Filter Toolbar */}
      <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="flex items-center gap-1 overflow-x-auto bg-surface-container-lowest p-1 rounded-lg">
            {[
              { key: 'ALL', label: 'All', count: schedules.length },
              { key: 'OVERDUE', label: 'Overdue', count: overdueCount, err: true },
              { key: 'DUE_SOON', label: 'Due This Week', count: dueSoonCount },
              { key: 'MONTHLY', label: `Monthly (${schedules.filter((s) => s.cadence_days <= 30).length})` },
              { key: 'QUARTERLY', label: `Quarterly (${schedules.filter((s) => s.cadence_days >= 60).length})` },
              { key: 'PAUSED', label: `Paused/Inactive (${pausedCount})` },
            ].map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key as typeof tab)}
                  className={`px-3 py-1.5 rounded-lg font-label-sm text-label-sm flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary-container text-on-primary-container font-semibold'
                      : t.err
                        ? 'text-error hover:bg-surface-container'
                        : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.count !== undefined && (
                    <span
                      className={`px-1.5 py-0.2 rounded-lg text-label-sm ${
                        active
                          ? 'bg-surface-container-lowest/30 text-on-primary-container'
                          : t.err
                            ? 'bg-error-container text-error font-semibold'
                            : 'bg-surface-container-high text-primary-fixed-dim'
                      }`}
                    >
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBatchAutomate}
              className="h-10 px-3.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-secondary flex items-center gap-2 font-label-md text-label-md transition-colors shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">bolt</span>
              <span>Run Batch Schedule Automation</span>
            </button>
            <button
              type="button"
              onClick={() => setNewModalOpen(true)}
              className="h-10 px-4 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md text-label-md font-semibold flex items-center gap-2 transition-colors shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>New PM Schedule</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2">
          <div className="md:col-span-6 lg:col-span-7 flex items-center bg-surface-container-lowest px-3 py-2 rounded-lg">
            <span className="material-symbols-outlined text-[18px] text-on-surface-variant mr-2">search</span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search task title, equipment tag, assigned technician..."
              className="bg-transparent text-on-surface font-body-sm text-body-sm w-full focus:outline-none placeholder:text-on-surface-variant"
            />
          </div>

          <div className="md:col-span-3 flex items-center bg-surface-container-lowest px-3 py-2 rounded-lg">
            <span className="material-symbols-outlined text-[16px] text-primary mr-2">domain</span>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="bg-transparent font-label-sm text-label-sm text-on-surface w-full focus:outline-none cursor-pointer"
            >
              <option className="bg-surface-container" value="ALL">
                Dept: All Departments
              </option>
              {departments.map((d) => (
                <option className="bg-surface-container" key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 lg:col-span-2 flex items-center bg-surface-container-lowest px-3 py-2 rounded-lg">
            <span className="material-symbols-outlined text-[16px] text-error mr-2">flag</span>
            <select
              value={prioFilter}
              onChange={(e) => setPrioFilter(e.target.value)}
              className="bg-transparent font-label-sm text-label-sm text-on-surface w-full focus:outline-none cursor-pointer"
            >
              <option className="bg-surface-container" value="ALL">
                Priority: All
              </option>
              <option className="bg-surface-container" value="P1">
                P1 - CRITICAL / URGENT
              </option>
              <option className="bg-surface-container" value="P2">
                P2 - HIGH
              </option>
              <option className="bg-surface-container" value="P3">
                P3 - MEDIUM / ROUTINE
              </option>
            </select>
          </div>
        </div>
      </div>

      {/* Section 3: Main Interactive PM Schedules Table */}
      <div className="rounded-xl bg-surface-container-low shadow-sm overflow-hidden flex flex-col">
        <div className="px-5 py-3 bg-surface-container flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">tune</span>
            <span className="font-headline-sm text-headline-sm text-on-surface text-[15px] font-semibold">
              Active Schedules Execution Matrix
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm">
              {filtered.length} of {schedules.length} displaying
            </span>
          </div>
          <span className="font-label-sm text-label-sm text-on-surface-variant">
            SORT: <span className="text-on-surface">next_due ASC (Urgency First)</span>
          </span>
        </div>

        <div className="overflow-x-auto w-full">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                <th className="py-3 px-4">Schedule ID &amp; Task Title</th>
                <th className="py-3 px-4">Target Equipment &amp; Dept</th>
                <th className="py-3 px-4">Cadence</th>
                <th className="py-3 px-4">Last Performed</th>
                <th className="py-3 px-4">Next Due &amp; Status</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Technician</th>
                <th className="py-3 px-4 text-right">Automation Pipeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container font-body-sm text-body-sm text-on-surface">
              {filtered.map((s) => {
                const isOverdue = s.computed_status === 'OVERDUE';
                const isDueSoon = s.computed_status === 'DUE_SOON';
                const isPaused = s.computed_status === 'PAUSED';

                return (
                  <tr key={s.pm_id} className="hover:bg-surface-container transition-colors">
                    <td className="py-4 px-4 align-top">
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                            isOverdue
                              ? 'bg-error animate-pulse'
                              : isDueSoon
                                ? 'bg-primary animate-ping'
                                : isPaused
                                  ? 'bg-outline'
                                  : 'bg-tertiary'
                          }`}
                        />
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-label-md text-label-md font-semibold ${
                                isOverdue
                                  ? 'text-error'
                                  : isDueSoon
                                    ? 'text-primary'
                                    : isPaused
                                      ? 'text-on-surface-variant'
                                      : 'text-tertiary'
                              }`}
                            >
                              {s.schedule_code}
                            </span>
                            <span
                              className={`px-1.5 py-0.2 rounded-lg font-label-sm text-label-sm font-semibold ${
                                isOverdue
                                  ? 'bg-error-container text-error'
                                  : isDueSoon
                                    ? 'bg-surface-container-highest text-primary'
                                    : isPaused
                                      ? 'bg-surface-container-highest text-on-surface-variant'
                                      : 'bg-tertiary-container/20 text-tertiary'
                              }`}
                            >
                              {s.computed_status}
                            </span>
                          </div>
                          <div className="font-body-md text-body-md font-semibold text-on-surface mt-0.5 max-w-sm">
                            {s.task_title}
                          </div>
                          <div className="font-label-sm text-label-sm text-on-surface-variant mt-1">{s.spec_meta}</div>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4 align-top">
                      <button
                        type="button"
                        onClick={() => onNavigate('equipment-registry', s.asset_id)}
                        className="flex flex-col text-left hover:text-primary cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-label-md text-label-md text-secondary font-semibold">{s.asset_id}</span>
                          <span className="material-symbols-outlined text-[14px] text-on-surface-variant">
                            open_in_new
                          </span>
                        </div>
                        <span className="font-body-sm text-body-sm text-on-surface">{s.model_code}</span>
                        <span className="font-label-sm text-label-sm text-on-surface-variant mt-0.5">
                          {s.department_name}
                        </span>
                      </button>
                    </td>

                    <td className="py-4 px-4 align-top">
                      <div className="flex flex-col">
                        <span className="font-label-md text-label-md text-on-surface font-semibold">
                          Every {s.cadence_days} Days
                        </span>
                        <span className="font-label-sm text-label-sm text-on-surface-variant">{s.cadence_label}</span>
                        <div className="w-20 bg-surface-container-highest h-1 rounded-full mt-2 overflow-hidden">
                          <div
                            className={`h-full ${
                              isOverdue ? 'bg-error w-full' : isDueSoon ? 'bg-primary w-[95%]' : 'bg-tertiary w-[72%]'
                            }`}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4 align-top">
                      <div className="flex flex-col">
                        <span className="font-label-md text-label-md text-on-surface">{s.last_service}</span>
                        <span className="font-label-sm text-label-sm text-on-surface-variant">{s.last_wo_code}</span>
                      </div>
                    </td>

                    <td className="py-4 px-4 align-top">
                      <div className="flex flex-col">
                        <div
                          className={`flex items-center gap-1 font-semibold font-label-md text-label-md ${
                            isOverdue ? 'text-error' : isDueSoon ? 'text-primary' : 'text-tertiary'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            {isOverdue ? 'error' : isDueSoon ? 'schedule' : 'check_circle'}
                          </span>
                          <span>{s.next_due}</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-lg font-label-sm text-label-sm font-semibold w-fit mt-1 ${
                            isOverdue
                              ? 'bg-error-container text-error'
                              : isDueSoon
                                ? 'bg-surface-container-highest text-primary'
                                : 'bg-surface-container-highest text-tertiary'
                          }`}
                        >
                          {s.days_overdue > 0
                            ? `-${s.days_overdue} Days Overdue`
                            : s.days_overdue === 0
                              ? 'Due Today'
                              : `In ${Math.abs(s.days_overdue)} Days`}
                        </span>
                      </div>
                    </td>

                    <td className="py-4 px-4 align-top">
                      <span
                        className={`px-2 py-0.5 rounded-lg font-label-sm text-label-sm font-semibold w-fit inline-block ${
                          s.priority.includes('P1')
                            ? 'bg-error-container text-error'
                            : s.priority.includes('P2')
                              ? 'bg-surface-container-highest text-primary'
                              : 'bg-surface-container-highest text-on-surface-variant'
                        }`}
                      >
                        {s.priority}
                      </span>
                    </td>

                    <td className="py-4 px-4 align-top">
                      {s.assigned_tech ? (
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-surface-container-highest flex items-center justify-center text-primary font-label-sm font-semibold">
                            {s.initials}
                          </div>
                          <div className="flex flex-col">
                            <span className="font-label-md text-label-md text-on-surface font-semibold">
                              {s.assigned_tech}
                            </span>
                            <span className="font-label-sm text-label-sm text-on-surface-variant">
                              {s.emp_code} • {s.skill_grade}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="h-8 px-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-secondary font-label-sm font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">person_add</span>
                          <span>Assign Tech</span>
                        </button>
                      )}
                    </td>

                    <td className="py-4 px-4 align-top text-right">
                      <div className="flex flex-col items-end gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleGenerateWo(s)}
                            className={`h-9 px-3 rounded-lg font-label-md text-label-md font-semibold flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer ${
                              isOverdue
                                ? 'bg-primary-container text-on-primary-container hover:bg-primary'
                                : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              {isOverdue ? 'bolt' : 'add_task'}
                            </span>
                            <span>{isOverdue ? '1-Click Gen WO' : 'Queue Work Order'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePause(s)}
                            className="p-2 rounded-lg bg-surface-container hover:bg-surface-container-highest text-on-surface-variant hover:text-on-surface cursor-pointer"
                            title={s.is_paused ? 'Resume Schedule' : 'Pause Schedule'}
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              {s.is_paused ? 'play_arrow' : 'pause'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            className="p-2 rounded-lg bg-surface-container hover:bg-surface-container-highest text-on-surface-variant hover:text-on-surface cursor-pointer"
                            title="Edit Schedule Parameters"
                          >
                            <span className="material-symbols-outlined text-[18px]">edit</span>
                          </button>
                        </div>
                        <span className="font-label-sm text-label-sm text-on-surface-variant text-[11px]">
                          Calls trg_wo_after_insert &amp; next_due +{s.cadence_days}d
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 bg-surface-container-lowest flex flex-col sm:flex-row items-center justify-between gap-3 text-on-surface-variant font-label-sm text-label-sm">
          <div className="flex items-center gap-2">
            <span>Showing {filtered.length} of {schedules.length} total registered PM schedules</span>
            <span className="text-outline">•</span>
            <span className="text-tertiary">Indexed via idx_schedules_next_due</span>
          </div>
        </div>
      </div>

      {/* Section 4: Bottom Dual Diagnostics & Automation Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Card: 30-Day Horizon Gantt */}
        <div className="lg:col-span-7 p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[20px] text-primary">calendar_view_week</span>
                <div>
                  <span className="font-headline-sm text-headline-sm text-on-surface font-semibold text-[16px] block">
                    Preventive Maintenance Horizon (Next 30 Days)
                  </span>
                  <span className="font-label-sm text-label-sm text-on-surface-variant">
                    Continuous distribution of forecasted recurring tasks across rolling weeks
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-surface-container-lowest text-secondary font-label-sm text-label-sm">
                30d FORECAST
              </span>
            </div>

            <div className="flex flex-col gap-3 my-2">
              <div className="grid grid-cols-4 gap-2 text-center font-label-sm text-label-sm uppercase tracking-wider bg-surface-container-lowest/50 p-2 rounded-lg">
                <div className="flex flex-col">
                  <span className="font-semibold text-error">Week 1 (Current)</span>
                  <span className="text-[10px] text-on-surface-variant">May 25 - May 31</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-semibold text-primary">Week 2</span>
                  <span className="text-[10px] text-on-surface-variant">Jun 01 - Jun 07</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-semibold text-tertiary">Week 3</span>
                  <span className="text-[10px] text-on-surface-variant">Jun 08 - Jun 14</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-semibold text-tertiary">Week 4</span>
                  <span className="text-[10px] text-on-surface-variant">Jun 15 - Jun 21</span>
                </div>
              </div>

              {schedules.slice(0, 5).map((s, idx) => {
                const isOver = s.computed_status === 'OVERDUE';
                const isSoon = s.computed_status === 'DUE_SOON';
                const colOffset = isOver || isSoon ? 0 : idx % 3 === 0 ? 1 : idx % 3 === 1 ? 2 : 3;
                return (
                  <div key={s.pm_id} className="p-2.5 rounded-lg bg-surface-container-lowest flex flex-col gap-1.5">
                    <div className="flex items-center justify-between font-label-sm text-label-sm">
                      <span
                        className={`font-semibold flex items-center gap-1.5 ${
                          isOver ? 'text-error' : isSoon ? 'text-primary' : 'text-tertiary'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isOver ? 'bg-error animate-pulse' : isSoon ? 'bg-primary' : 'bg-tertiary'
                          }`}
                        />
                        <span>
                          {s.schedule_code} {s.task_title}
                        </span>
                      </span>
                      <span className={isOver ? 'text-error font-semibold' : isSoon ? 'text-primary' : 'text-tertiary'}>
                        {s.days_overdue > 0 ? `LATE (-${s.days_overdue}d)` : s.next_due}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 h-3.5 bg-surface-container-high rounded-full overflow-hidden p-0.5">
                      {colOffset > 0 && <div style={{ gridColumn: `span ${colOffset}` }} />}
                      <div
                        className={`h-full rounded-full col-span-1 ${
                          isOver ? 'bg-error' : isSoon ? 'bg-primary' : 'bg-tertiary'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 text-on-surface-variant font-label-sm text-label-sm bg-surface-container px-3 py-2 rounded-lg mt-3">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded bg-error" />
                <span>Overdue (Breach)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded bg-primary" />
                <span>Imminent (&lt;7d)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded bg-tertiary" />
                <span>Nominal Window</span>
              </div>
            </div>
            <span className="font-semibold text-secondary">Atomic Drift Protection</span>
          </div>
        </div>

        {/* Right Card: Relational Schema & Trigger Guarantees */}
        <div className="lg:col-span-5 p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-secondary">terminal</span>
                <span className="font-headline-sm text-headline-sm text-on-surface font-semibold text-[16px]">
                  Relational Schema &amp; Trigger Guarantees
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-surface-container-highest text-secondary font-label-sm text-label-sm uppercase">
                SQLite 3.45
              </span>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant mb-4">
              Automated schedule incrementation runs inside an isolated atomic transaction, strictly preventing schedule
              drift and duplicate maintenance generation.
            </p>

            <div className="rounded-lg bg-surface-container-lowest p-3 font-label-sm text-label-sm flex flex-col gap-1.5 text-on-surface-variant overflow-x-auto shadow-inner mb-3">
              <div className="flex items-center justify-between text-[11px] text-secondary pb-1">
                <span>SQL VIEW: vw_overdue_maintenance</span>
                <span className="text-tertiary">STRICT / DETERMINISTIC</span>
              </div>
              <pre className="text-[12px] leading-relaxed text-on-surface font-mono">{`SELECT s.pm_id, s.schedule_code, s.task_title,
  CASE
    WHEN s.is_paused = 1 THEN 'PAUSED'
    WHEN julianday(s.next_due) < julianday('2025-05-25') THEN 'OVERDUE'
    WHEN julianday(s.next_due) <= julianday('2025-06-01') THEN 'DUE_SOON'
    ELSE 'SCHEDULED'
  END AS computed_status
FROM pm_schedules s;`}</pre>
            </div>

            <div className="rounded-lg bg-surface-container-lowest p-3 font-label-sm text-label-sm flex flex-col gap-1.5 text-on-surface-variant overflow-x-auto shadow-inner">
              <div className="flex items-center justify-between text-[11px] text-primary pb-1">
                <span>TRANSACTION: 1-Click Atomic Gen &amp; Reschedule</span>
                <span className="text-secondary">ACID COMPLIANT</span>
              </div>
              <pre className="text-[12px] leading-relaxed text-on-surface font-mono">{`BEGIN TRANSACTION;
INSERT INTO work_orders (wo_number, asset_id, wo_type)
VALUES (:wo_num, :asset_id, 'PREVENTIVE');

UPDATE pm_schedules
SET next_due = date(next_due, '+' || cadence_days || ' days'),
    last_service = date('2025-05-25')
WHERE pm_id = :pm_id;
COMMIT;`}</pre>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-4">
            <div className="p-2.5 rounded-lg bg-surface-container flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-tertiary">lock</span>
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface font-semibold">Zero Interval Drift</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant text-[10px]">
                  Calculated from previous due
                </span>
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-surface-container flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-secondary">cable</span>
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface font-semibold">Foreign Key Cascades</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant text-[10px]">
                  asset_id ON RESTRICT
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* New PM Schedule Modal */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSchedule}
            className="bg-surface-container-low border border-outline-variant/40 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Create New PM Schedule
              </h3>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Asset FK</label>
                <select
                  value={newAsset}
                  onChange={(e) => setNewAsset(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md"
                >
                  {equipment.map((eq) => (
                    <option key={eq.asset_id} value={eq.asset_id}>
                      {eq.asset_id} — {eq.equipment_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Technician</label>
                <select
                  value={newTechId}
                  onChange={(e) => setNewTechId(Number(e.target.value))}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md"
                >
                  {technicians.map((t) => (
                    <option key={t.tech_id} value={t.tech_id}>
                      {t.full_name} ({t.emp_code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Task Title</label>
              <input
                required
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Ballscrew Preload & Backlash Check"
                className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-body-md"
              />
            </div>
            <div>
              <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Spec Metadata</label>
              <input
                type="text"
                value={newSpec}
                onChange={(e) => setNewSpec(e.target.value)}
                className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Cadence (Days)</label>
                <input
                  type="number"
                  min={7}
                  value={newCadence}
                  onChange={(e) => setNewCadence(Number(e.target.value))}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Next Due Date</label>
                <input
                  type="date"
                  value={newDue}
                  onChange={(e) => setNewDue(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Priority</label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-sm"
                >
                  <option value="P1 - CRITICAL">P1 - CRITICAL</option>
                  <option value="P2 - HIGH">P2 - HIGH</option>
                  <option value="P3 - MEDIUM">P3 - MEDIUM</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-surface-container text-on-surface font-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md font-bold cursor-pointer"
              >
                Insert Schedule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit PM Schedule Modal */}
      {editSchedule && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-surface-container-low border border-outline-variant/40 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Edit {editSchedule.schedule_code}
              </h3>
              <button
                type="button"
                onClick={() => setEditSchedule(null)}
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div>
              <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Assigned Technician</label>
              <select
                value={editTechId}
                onChange={(e) => setEditTechId(e.target.value)}
                className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md"
              >
                <option value="">-- Unassigned (Rotational Pool) --</option>
                {technicians.map((t) => (
                  <option key={t.tech_id} value={String(t.tech_id)}>
                    {t.full_name} ({t.emp_code})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Cadence (Days)</label>
                <input
                  type="number"
                  min={7}
                  value={editCadence}
                  onChange={(e) => setEditCadence(Number(e.target.value))}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Next Due Date</label>
                <input
                  type="date"
                  value={editDue}
                  onChange={(e) => setEditDue(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
            </div>
            <div>
              <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Priority</label>
              <select
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value)}
                className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md"
              >
                <option value="P1 - CRITICAL">P1 - CRITICAL</option>
                <option value="P1 - URGENT">P1 - URGENT</option>
                <option value="P2 - HIGH">P2 - HIGH</option>
                <option value="P3 - MEDIUM">P3 - MEDIUM</option>
                <option value="P3 - ROUTINE">P3 - ROUTINE</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditSchedule(null)}
                className="px-4 py-2 rounded-lg bg-surface-container text-on-surface font-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
