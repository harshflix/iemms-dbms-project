import React, { useCallback, useEffect, useState } from 'react';
import type { AudioConfig, AuthUser } from '../types/iemms';
import { playAccessGrantedChime, playAccessDeniedBuzz, playProcessingTick } from '../utils/audioSynth';

interface WorkOrderRow {
  wo_id: number;
  wo_number: string;
  asset_id: string;
  equipment_name: string;
  model_code: string;
  location: string;
  equipment_status: string;
  assigned_tech_id: number | null;
  tech_name: string | null;
  emp_code: string | null;
  skill_grade: string | null;
  specialty: string | null;
  hourly_rate: number | null;
  title: string;
  description: string;
  wo_type: string;
  status: string;
  priority: string;
  labor_hours: number;
  downtime_hours: number;
  labor_cost: number;
  parts_cost: number;
  actual_cost: number;
  notes: string;
  checklist_torque: number;
  checklist_bleed: number;
  checklist_loto: number;
  created_at: string;
  closed_at: string | null;
}

interface AllocatedPartRow {
  wop_id: number;
  wo_id: number;
  part_number: string;
  quantity_used: number;
  line_total: number;
  issued_by: string;
  description: string;
  spec_detail: string;
  bin_location: string;
  unit_price: number;
  stock_qty: number;
}

interface CatalogPartRow {
  part_number: string;
  description: string;
  bin_location: string;
  stock_qty: number;
  unit_price: number;
}

interface WorkOrdersViewProps {
  user: AuthUser;
  focusWoId?: number;
  audioConfig: AudioConfig;
  onRefreshMeta: () => void;
  refreshTick: number;
}

export const WorkOrdersView: React.FC<WorkOrdersViewProps> = ({
  user,
  focusWoId,
  audioConfig,
  onRefreshMeta,
  refreshTick,
}) => {
  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);
  const [partsByWo, setPartsByWo] = useState<AllocatedPartRow[]>([]);
  const [catalogParts, setCatalogParts] = useState<CatalogPartRow[]>([]);
  const [selectedWoId, setSelectedWoId] = useState<number>(focusWoId || 1);

  // Live Downtime Clock (starts at 03:24:18 matching Stitch reference)
  const [secondsElapsed, setSecondsElapsed] = useState(3 * 3600 + 24 * 60 + 18);

  // Editable Sign-off Fields
  const [laborHours, setLaborHours] = useState(4.0);
  const [downtimeHours, setDowntimeHours] = useState(3.5);
  const [notes, setNotes] = useState('');
  const [checkTorque, setCheckTorque] = useState(true);
  const [checkBleed, setCheckBleed] = useState(true);
  const [checkLoto, setCheckLoto] = useState(true);

  // Part Requisition Modal
  const [partModalOpen, setPartModalOpen] = useState(false);
  const [selectedPartNum, setSelectedPartNum] = useState('SP-VLV-904');
  const [issueQty, setIssueQty] = useState(1);

  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (focusWoId) setSelectedWoId(focusWoId);
  }, [focusWoId]);

  useEffect(() => {
    const t = setInterval(() => {
      setSecondsElapsed((s) => s + 1);
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const loadWorkOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/work-orders');
      if (res.ok) {
        const d = await res.json();
        setWorkOrders(d.workOrders || []);
        setPartsByWo(d.partsByWo || []);
        setCatalogParts(d.catalogParts || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadWorkOrders();
  }, [loadWorkOrders, refreshTick]);

  const activeWo = workOrders.find((w) => w.wo_id === selectedWoId) || workOrders[0] || null;
  const allocatedParts = activeWo ? partsByWo.filter((p) => p.wo_id === activeWo.wo_id) : [];

  useEffect(() => {
    if (!activeWo) return;
    setLaborHours(Number(activeWo.labor_hours || 0));
    setDowntimeHours(Number(activeWo.downtime_hours || 0));
    setNotes(activeWo.notes || '');
    setCheckTorque(Boolean(activeWo.checklist_torque));
    setCheckBleed(Boolean(activeWo.checklist_bleed));
    setCheckLoto(Boolean(activeWo.checklist_loto));
  }, [activeWo?.wo_id, activeWo?.labor_hours, activeWo?.downtime_hours, activeWo?.notes]);

  const formatClock = (totalSec: number) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const hourlyRate = Number(activeWo?.hourly_rate || 45);
  const liveLaborCost = Math.round(laborHours * hourlyRate * 100) / 100;
  const livePartsCost =
    allocatedParts.length > 0
      ? Math.round(allocatedParts.reduce((acc, p) => acc + Number(p.line_total), 0) * 100) / 100
      : Number(activeWo?.parts_cost || 0);
  const liveTotalCost = Math.round((liveLaborCost + livePartsCost) * 100) / 100;

  const handleIssuePart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWo) return;
    try {
      const res = await fetch(`/api/work-orders/${activeWo.wo_id}/parts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          part_number: selectedPartNum,
          quantity_used: issueQty,
          issued_by: `${user.full_name} (${user.role.toUpperCase()})`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        playAccessDeniedBuzz(audioConfig);
        setBanner({ type: 'err', text: data.error || 'Trigger trg_prevent_negative_stock rejected requisition.' });
      } else {
        playAccessGrantedChime(audioConfig);
        setPartModalOpen(false);
        setIssueQty(1);
        setBanner({
          type: 'ok',
          text: `Trigger [trg_wo_parts_after_insert] committed: ${selectedPartNum} issued & inventory decremented.`,
        });
        await loadWorkOrders();
        onRefreshMeta();
      }
    } catch (err) {
      playAccessDeniedBuzz(audioConfig);
      setBanner({ type: 'err', text: String(err) });
    }
  };

  const handleReturnPart = async (wopId: number, partNumber: string) => {
    if (!activeWo) return;
    try {
      const res = await fetch(`/api/work-orders/${activeWo.wo_id}/parts/${wopId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        playProcessingTick(audioConfig);
        setBanner({ type: 'ok', text: `Returned ${partNumber} to bin inventory and recalculated WO total.` });
        await loadWorkOrders();
        onRefreshMeta();
      }
    } catch {
      playAccessDeniedBuzz(audioConfig);
    }
  };

  const handleSaveOrClose = async (closeTicket: boolean) => {
    if (!activeWo) return;
    try {
      const res = await fetch(`/api/work-orders/${activeWo.wo_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          labor_hours: laborHours,
          downtime_hours: downtimeHours,
          notes,
          status: closeTicket ? 'CLOSED' : activeWo.status,
          checklist_torque: checkTorque ? 1 : 0,
          checklist_bleed: checkBleed ? 1 : 0,
          checklist_loto: checkLoto ? 1 : 0,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        playAccessDeniedBuzz(audioConfig);
        setBanner({ type: 'err', text: d.error || 'Failed to update work order.' });
      } else {
        playAccessGrantedChime(audioConfig);
        setBanner({
          type: 'ok',
          text: closeTicket
            ? `Work Order ${activeWo.wo_number} Closed · ${activeWo.asset_id} restored to OPERATIONAL.`
            : `Work Order ${activeWo.wo_number} labor & sign-off saved via trg_wo_after_update.`,
        });
        await loadWorkOrders();
        onRefreshMeta();
      }
    } catch (err) {
      playAccessDeniedBuzz(audioConfig);
      setBanner({ type: 'err', text: String(err) });
    }
  };

  return (
    <div className="flex flex-col w-full">
      {/* Work Order Switcher Bar */}
      <div className="px-6 py-2.5 bg-surface-container-lowest border-b border-outline-variant/20 flex items-center gap-2 overflow-x-auto">
        <span className="font-label-sm text-label-sm text-on-surface-variant uppercase shrink-0 mr-1">
          Ticket Queue ({workOrders.length}):
        </span>
        {workOrders.slice(0, 10).map((wo) => {
          const active = activeWo?.wo_id === wo.wo_id;
          return (
            <button
              key={wo.wo_id}
              type="button"
              onClick={() => setSelectedWoId(wo.wo_id)}
              className={`px-2.5 py-1 rounded-lg font-label-sm text-label-sm whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                active
                  ? 'bg-primary-container text-on-primary-container font-bold'
                  : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wo.status === 'CLOSED'
                    ? 'bg-tertiary'
                    : wo.priority === 'CRITICAL'
                      ? 'bg-error'
                      : 'bg-secondary'
                }`}
              />
              <span>{wo.wo_number}</span>
              <span className="opacity-75">· {wo.asset_id}</span>
            </button>
          );
        })}
      </div>

      {banner && (
        <div
          className={`mx-8 mt-4 px-4 py-2.5 rounded-xl flex items-center justify-between font-label-md text-label-md ${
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

      {activeWo && (
        <>
          {/* Top Command & Ticket Identity Banner */}
          <div className="px-8 py-6 bg-surface-container-low flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-label-sm text-label-sm uppercase tracking-wider px-2 py-0.5 rounded-lg bg-surface-container-high text-on-surface-variant">
                  Candidate Key: Primary
                </span>
                <span className="font-headline-lg text-headline-lg text-primary tracking-tight">
                  {activeWo.wo_number}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-lg font-label-md text-label-md flex items-center gap-1.5 ${
                    activeWo.priority === 'CRITICAL' || activeWo.priority === 'HIGH'
                      ? 'bg-error-container text-error'
                      : 'bg-surface-container-high text-primary'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">warning</span>
                  {activeWo.priority} / {activeWo.wo_type}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-lg font-label-md text-label-md flex items-center gap-1.5 ${
                    activeWo.status === 'CLOSED'
                      ? 'bg-tertiary/15 text-tertiary'
                      : 'bg-secondary-container/20 text-secondary'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      activeWo.status === 'CLOSED' ? 'bg-tertiary' : 'bg-secondary animate-pulse'
                    }`}
                  />
                  STATUS: {activeWo.status}
                </span>
              </div>

              {/* Live Active Downtime Counter */}
              <div className="flex items-center gap-4 bg-surface-container-lowest px-4 py-2 rounded-xl shadow-inner">
                <div className="flex flex-col text-right">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                    Active Machine Offline Downtime
                  </span>
                  <span className="font-label-lg text-label-lg text-error font-mono tracking-widest tabular-nums">
                    {activeWo.status === 'CLOSED' ? `${activeWo.downtime_hours}h CLOSED` : formatClock(secondsElapsed)}
                  </span>
                </div>
                <div className="w-10 h-10 rounded-lg bg-error/10 flex items-center justify-center text-error">
                  <span className="material-symbols-outlined text-[24px]">timer</span>
                </div>
              </div>
            </div>

            {/* Machine & Lead Tech Metadata Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-surface-container p-4 rounded-xl flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-surface-container-high text-primary shrink-0">
                  <span className="material-symbols-outlined text-[22px]">precision_manufacturing</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wide">
                    Target Asset
                  </span>
                  <span className="font-headline-sm text-headline-sm text-on-surface truncate">
                    {activeWo.equipment_name}
                  </span>
                  <span className="font-label-sm text-label-sm text-secondary font-mono">
                    {activeWo.asset_id} · {activeWo.location}
                  </span>
                </div>
              </div>

              <div className="bg-surface-container p-4 rounded-xl flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-surface-container-high text-tertiary shrink-0">
                  <span className="material-symbols-outlined text-[22px]">badge</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wide">
                    Lead Specialist
                  </span>
                  <span className="font-headline-sm text-headline-sm text-on-surface truncate">
                    {activeWo.tech_name || 'Raj Sharma'}
                  </span>
                  <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">
                    {activeWo.emp_code || 'EMP-402'} · {activeWo.skill_grade || 'Level 3'}
                  </span>
                </div>
              </div>

              <div className="bg-surface-container p-4 rounded-xl flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-surface-container-high text-primary-fixed shrink-0">
                  <span className="material-symbols-outlined text-[22px]">payments</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wide">
                    Standard Billing Rate
                  </span>
                  <span className="font-headline-sm text-headline-sm text-on-surface font-mono tabular-nums">
                    ${hourlyRate.toFixed(2)} / hr
                  </span>
                  <span className="font-label-sm text-label-sm text-tertiary truncate">
                    {activeWo.specialty || 'Heavy Spindle & Hydraulics'}
                  </span>
                </div>
              </div>

              <div className="bg-surface-container p-4 rounded-xl flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-surface-container-high text-secondary shrink-0">
                  <span className="material-symbols-outlined text-[22px]">sync_alt</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wide">
                    Relational FK State
                  </span>
                  <span className="font-headline-sm text-headline-sm text-on-surface font-mono">
                    {activeWo.equipment_status}
                  </span>
                  <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">
                    fk_wo_id: {activeWo.wo_id}
                  </span>
                </div>
              </div>
            </div>

            {/* Diagnostic Incident Telemetry */}
            <div className="bg-surface-container-lowest p-4 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-error text-[24px] mt-0.5">sensors_off</span>
                <div>
                  <span className="font-label-sm text-label-sm uppercase tracking-wide text-error font-semibold">
                    Incident Telemetry Snapshot — {activeWo.title}
                  </span>
                  <p className="font-body-md text-body-md text-on-surface mt-0.5">{activeWo.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-1 bg-surface-container-high rounded-lg font-label-sm text-label-sm text-secondary font-mono">
                  SCADA P1-VIB-02: TRIP
                </span>
                <span className="px-2 py-1 bg-surface-container-high rounded-lg font-label-sm text-label-sm text-error font-mono">
                  HYD-PRESS-VAL: {activeWo.status === 'CLOSED' ? 'CLEARED' : 'FAULT'}
                </span>
              </div>
            </div>
          </div>

          {/* Workspace Grid Layout */}
          <div className="p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left Column: Calculation, Spare Parts & Telemetry Proof */}
            <div className="lg:col-span-8 flex flex-col gap-8">
              {/* Automated Database Trigger Calculation Box */}
              <div className="bg-surface-container-low p-6 rounded-xl shadow-md relative overflow-hidden">
                <div className="absolute -right-6 -bottom-6 w-32 h-32 bg-primary/5 rounded-full blur-2xl pointer-events-none" />
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary text-[20px]">bolt</span>
                      <span className="font-label-md text-label-md text-primary font-mono font-semibold">
                        trg_wo_after_update
                      </span>
                    </div>
                    <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">
                      TRIGGER ON UPDATE OF labor_hours, parts_issued
                    </span>
                  </div>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    ⚡ Automatically recalculates <span className="font-mono text-on-surface">labor_cost + parts_cost</span>,
                    writes to cost ledger, and synchronizes asset{' '}
                    <span className="font-mono text-on-surface">{activeWo.asset_id}</span> state to{' '}
                    <span className="font-mono text-secondary">{activeWo.equipment_status}</span>.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                    <div className="bg-surface-container p-3 rounded-lg">
                      <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                        Labor Calculation
                      </span>
                      <div className="flex items-baseline justify-between mt-1">
                        <span className="font-headline-sm text-headline-sm text-on-surface font-mono tabular-nums">
                          ${liveLaborCost.toFixed(2)}
                        </span>
                        <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">
                          {laborHours.toFixed(1)}h × ${hourlyRate}
                        </span>
                      </div>
                    </div>
                    <div className="bg-surface-container p-3 rounded-lg">
                      <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                        Spare Parts Total
                      </span>
                      <div className="flex items-baseline justify-between mt-1">
                        <span className="font-headline-sm text-headline-sm text-on-surface font-mono tabular-nums">
                          ${livePartsCost.toFixed(2)}
                        </span>
                        <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">
                          {allocatedParts.length} line items
                        </span>
                      </div>
                    </div>
                    <div className="bg-surface-container-highest p-3 rounded-lg">
                      <span className="font-label-sm text-label-sm text-primary uppercase font-bold">
                        Total Work Order Cost
                      </span>
                      <div className="flex items-baseline justify-between mt-1">
                        <span className="font-headline-sm text-headline-sm text-primary font-mono font-bold tabular-nums">
                          ${liveTotalCost.toFixed(2)}
                        </span>
                        <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">USD Net</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Spare Parts Allocation (M:N Bridge: work_order_parts) */}
              <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-md flex flex-col">
                <div className="p-5 bg-surface-container flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-headline-sm text-headline-sm text-on-surface">
                        Spare Parts Allocation
                      </span>
                      <span className="font-label-sm text-label-sm px-2 py-0.5 rounded-lg bg-surface-container-high text-secondary font-mono">
                        M:N work_order_parts
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                      Physical items requisitioned from inventory ledger against ticket Candidate Key.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPartModalOpen(true)}
                    className="flex items-center gap-2 bg-primary-container text-on-primary-container px-3.5 py-2 rounded-lg font-label-lg text-label-lg hover:bg-primary transition-colors shrink-0 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">add_box</span>
                    <span>+ Issue Spare Part</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-surface-container-lowest font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Part Code</th>
                        <th className="py-3 px-4">Description</th>
                        <th className="py-3 px-4">Bin</th>
                        <th className="py-3 px-4 text-right">Unit Cost</th>
                        <th className="py-3 px-4 text-center">Qty</th>
                        <th className="py-3 px-4 text-right">Line Total</th>
                        <th className="py-3 px-4">Stock Gate Check</th>
                        <th className="py-3 px-4 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container font-body-sm text-body-sm text-on-surface">
                      {allocatedParts.map((part) => (
                        <tr key={part.wop_id} className="hover:bg-surface-container transition-colors">
                          <td className="py-3.5 px-4 font-mono font-medium text-secondary">{part.part_number}</td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-on-surface">{part.description}</div>
                            <div className="font-label-sm text-label-sm text-on-surface-variant">{part.spec_detail}</div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-on-surface-variant">{part.bin_location}</td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums">${part.unit_price.toFixed(2)}</td>
                          <td className="py-3.5 px-4 text-center font-mono font-bold tabular-nums">
                            {part.quantity_used}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-primary tabular-nums">
                            ${part.line_total.toFixed(2)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-surface-container-high text-tertiary font-label-sm text-label-sm">
                              <span className="material-symbols-outlined text-[14px]">check_circle</span>
                              <span>{part.stock_qty} Remaining (Verified)</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleReturnPart(part.wop_id, part.part_number)}
                              className="p-1.5 rounded text-on-surface-variant hover:text-error hover:bg-surface-container-highest transition-colors cursor-pointer"
                              title="Return Part to Bin"
                            >
                              <span className="material-symbols-outlined text-[18px]">undo</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                      {allocatedParts.length === 0 && (
                        <tr>
                          <td colSpan={8} className="py-6 text-center font-label-sm text-on-surface-variant">
                            No spare parts issued to {activeWo.wo_number} yet. Click "+ Issue Spare Part" to bridge inventory.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="px-5 py-3 bg-surface-container-lowest flex items-center justify-between text-on-surface-variant font-label-sm text-label-sm">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-tertiary">verified_user</span>
                    <span>
                      Constraint Check:{' '}
                      <code className="font-mono text-on-surface">trg_prevent_negative_stock</code> enforced before commit.
                    </span>
                  </div>
                  <span>
                    Allocated Total:{' '}
                    <span className="font-mono text-on-surface font-semibold tabular-nums">
                      ${livePartsCost.toFixed(2)}
                    </span>
                  </span>
                </div>
              </div>

              {/* Telemetry Proof Waveform */}
              <div className="bg-surface-container-low p-6 rounded-xl shadow-md flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-headline-sm text-headline-sm text-on-surface">
                      Telemetry Proof: Spindle Harmonic Signature
                    </span>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Real-time vibration spectral analysis compare: Pre-overhaul vs. Current Spindle Cycle.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1.5 font-label-sm text-label-sm text-error">
                      <span className="w-2 h-2 rounded-full bg-error" /> Pre-Repair (4.8 mm/s)
                    </span>
                    <span className="flex items-center gap-1.5 font-label-sm text-label-sm text-tertiary">
                      <span className="w-2 h-2 rounded-full bg-tertiary" /> Post-Repair (0.9 mm/s)
                    </span>
                  </div>
                </div>

                <div className="relative w-full h-44 bg-surface-container-lowest rounded-lg p-2 flex items-center justify-center overflow-hidden">
                  <svg className="w-full h-full" fill="none" preserveAspectRatio="none" viewBox="0 0 700 120">
                    <line stroke="#222a3d" strokeDasharray="4 4" x1="0" x2="700" y1="20" y2="20" />
                    <line stroke="#222a3d" strokeDasharray="4 4" x1="0" x2="700" y1="60" y2="60" />
                    <line stroke="#222a3d" strokeDasharray="4 4" x1="0" x2="700" y1="100" y2="100" />
                    <line stroke="#ffb95f" strokeDasharray="6 3" strokeWidth="1.5" x1="0" x2="700" y1="50" y2="50" />
                    <text className="text-[9px] font-mono" fill="#ffb95f" textAnchor="end" x="690" y="45">
                      CRITICAL THRESHOLD (2.2 mm/s)
                    </text>
                    <path
                      d="M 0,90 Q 60,10 120,85 T 240,15 T 360,95 T 480,10 T 600,80 T 700,20"
                      opacity="0.8"
                      stroke="#ffb4ab"
                      strokeWidth="2.5"
                    />
                    <path
                      d="M 0,105 Q 50,96 100,104 T 200,98 T 300,103 T 400,97 T 500,102 T 600,99 T 700,101"
                      stroke="#56e5a9"
                      strokeWidth="2.5"
                    />
                  </svg>
                  <div className="absolute bottom-2 left-3 font-label-sm text-label-sm text-on-surface-variant font-mono">
                    0 Hz (Rest)
                  </div>
                  <div className="absolute bottom-2 right-3 font-label-sm text-label-sm text-on-surface-variant font-mono">
                    10,000 RPM (Full Harmonic Span)
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1">
                  <div className="bg-surface-container p-2.5 rounded-lg flex flex-col">
                    <span className="font-label-sm text-label-sm text-on-surface-variant">Harmonics Peak</span>
                    <span className="font-label-lg text-label-lg font-mono text-tertiary">0.92 mm/s</span>
                  </div>
                  <div className="bg-surface-container p-2.5 rounded-lg flex flex-col">
                    <span className="font-label-sm text-label-sm text-on-surface-variant">Hydraulic Line Press</span>
                    <span className="font-label-lg text-label-lg font-mono text-tertiary">145 PSI (Nominal)</span>
                  </div>
                  <div className="bg-surface-container p-2.5 rounded-lg flex flex-col">
                    <span className="font-label-sm text-label-sm text-on-surface-variant">Bearing Runout</span>
                    <span className="font-label-lg text-label-lg font-mono text-tertiary">0.002 mm</span>
                  </div>
                  <div className="bg-surface-container p-2.5 rounded-lg flex flex-col">
                    <span className="font-label-sm text-label-sm text-on-surface-variant">Manifold Temp</span>
                    <span className="font-label-lg text-label-lg font-mono text-tertiary">38.4 °C</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Stepper & Execution Sign-off Form */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              <div className="bg-surface-container-low p-6 rounded-xl shadow-md flex flex-col gap-4">
                <span className="font-headline-sm text-headline-sm text-on-surface">Lifecycle Progress</span>
                <div className="flex flex-col gap-3 relative pl-4">
                  <div className="absolute left-7 top-4 bottom-4 w-0.5 bg-surface-container-highest" />
                  <div className="flex items-center gap-3 relative z-10">
                    <div className="w-7 h-7 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center font-label-sm font-bold">
                      <span className="material-symbols-outlined text-[16px]">done</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="font-label-md text-label-md font-semibold text-on-surface">
                        1. Inspection Completed
                      </span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant">
                        Acknowledge fault code SCADA-44
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 relative z-10">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center font-label-sm font-bold ${
                        activeWo.status === 'CLOSED'
                          ? 'bg-tertiary text-on-tertiary'
                          : 'bg-primary-container text-on-primary-container ring-4 ring-primary-container/20'
                      }`}
                    >
                      {activeWo.status === 'CLOSED' ? (
                        <span className="material-symbols-outlined text-[16px]">done</span>
                      ) : (
                        '2'
                      )}
                    </div>
                    <div className="flex flex-col">
                      <span
                        className={`font-label-md text-label-md font-semibold ${
                          activeWo.status === 'CLOSED' ? 'text-on-surface' : 'text-primary'
                        }`}
                      >
                        2. In Progress ({activeWo.status === 'CLOSED' ? 'Verified' : 'Active'})
                      </span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant">
                        Parts fitted &amp; seal torque verified
                      </span>
                    </div>
                  </div>
                  <div
                    className={`flex items-center gap-3 relative z-10 ${
                      activeWo.status === 'CLOSED' ? 'opacity-100' : 'opacity-50'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center font-label-sm font-bold ${
                        activeWo.status === 'CLOSED'
                          ? 'bg-tertiary text-on-tertiary ring-4 ring-tertiary/20'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {activeWo.status === 'CLOSED' ? (
                        <span className="material-symbols-outlined text-[16px]">done</span>
                      ) : (
                        '3'
                      )}
                    </div>
                    <div className="flex flex-col">
                      <span
                        className={`font-label-md text-label-md font-semibold ${
                          activeWo.status === 'CLOSED' ? 'text-tertiary' : 'text-on-surface'
                        }`}
                      >
                        3. Complete &amp; Close
                      </span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant">
                        Audit commit &amp; production release
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low p-6 rounded-xl shadow-md flex flex-col gap-5">
                <div className="flex items-center justify-between">
                  <span className="font-headline-sm text-headline-sm text-on-surface">Execution Sign-off Data</span>
                  <button
                    type="button"
                    onClick={() => handleSaveOrClose(false)}
                    className="px-2.5 py-1 rounded bg-surface-container hover:bg-surface-container-high font-label-sm text-secondary cursor-pointer"
                  >
                    Save Draft
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                      Actual Labor (Hours)
                    </label>
                    <div className="bg-surface-container px-3 py-2 rounded-lg flex items-center justify-between">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={laborHours}
                        onChange={(e) => setLaborHours(parseFloat(e.target.value) || 0)}
                        className="bg-transparent font-mono text-label-lg text-on-surface w-full focus:outline-none tabular-nums"
                      />
                      <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">HRS</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                      Machine Downtime
                    </label>
                    <div className="bg-surface-container px-3 py-2 rounded-lg flex items-center justify-between">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={downtimeHours}
                        onChange={(e) => setDowntimeHours(parseFloat(e.target.value) || 0)}
                        className="bg-transparent font-mono text-label-lg text-on-surface w-full focus:outline-none tabular-nums"
                      />
                      <span className="font-label-sm text-label-sm text-on-surface-variant font-mono">HRS</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                    Resolution &amp; Corrective Action Notes
                  </label>
                  <textarea
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Provide root-cause summary..."
                    className="w-full bg-surface-container text-body-md font-body-md text-on-surface rounded-lg p-3 focus:outline-none resize-none"
                  />
                </div>

                <div className="flex flex-col gap-2 pt-2">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                    Mechanical Verification
                  </span>
                  <label className="flex items-center gap-3 bg-surface-container p-3 rounded-lg cursor-pointer hover:bg-surface-container-high transition-colors">
                    <input
                      type="checkbox"
                      checked={checkTorque}
                      onChange={(e) => setCheckTorque(e.target.checked)}
                      className="w-4 h-4 accent-tertiary rounded"
                    />
                    <span className="font-body-md text-body-md text-on-surface select-none">
                      Torque wrench spec verified (85 N·m)
                    </span>
                  </label>
                  <label className="flex items-center gap-3 bg-surface-container p-3 rounded-lg cursor-pointer hover:bg-surface-container-high transition-colors">
                    <input
                      type="checkbox"
                      checked={checkBleed}
                      onChange={(e) => setCheckBleed(e.target.checked)}
                      className="w-4 h-4 accent-tertiary rounded"
                    />
                    <span className="font-body-md text-body-md text-on-surface select-none">
                      Hydraulic circuit bled of aeration
                    </span>
                  </label>
                  <label className="flex items-center gap-3 bg-surface-container p-3 rounded-lg cursor-pointer hover:bg-surface-container-high transition-colors">
                    <input
                      type="checkbox"
                      checked={checkLoto}
                      onChange={(e) => setCheckLoto(e.target.checked)}
                      className="w-4 h-4 accent-tertiary rounded"
                    />
                    <span className="font-body-md text-body-md text-on-surface select-none">
                      LOTO (Lockout/Tagout) locks released
                    </span>
                  </label>
                </div>

                <div className="pt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveOrClose(true)}
                    className={`w-full py-4 rounded-xl font-headline-sm text-headline-sm font-bold flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer ${
                      activeWo.status === 'CLOSED'
                        ? 'bg-tertiary-container text-on-tertiary-container'
                        : 'bg-primary-container text-on-primary-container hover:bg-primary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[24px]">
                      {activeWo.status === 'CLOSED' ? 'task_alt' : 'verified'}
                    </span>
                    <span>
                      {activeWo.status === 'CLOSED'
                        ? `Work Order Closed · ${activeWo.asset_id} OPERATIONAL`
                        : 'Authorize & Close Work Order'}
                    </span>
                  </button>
                  <span className="font-label-sm text-label-sm text-on-surface-variant text-center">
                    Triggers <code className="font-mono text-tertiary">Equipment -&gt; OPERATIONAL</code> &amp; logs
                    entry to <code className="font-mono text-secondary">maintenance_audit_log</code>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Requisition Spare Part Modal */}
      {partModalOpen && activeWo && (
        <div className="fixed inset-0 bg-surface-container-lowest/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleIssuePart}
            className="bg-surface-container-low border border-outline-variant/40 max-w-lg w-full rounded-2xl shadow-2xl p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[24px]">swap_horiz</span>
                <span className="font-headline-sm text-headline-sm text-on-surface">
                  Requisition Spare Part (M:N)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPartModalOpen(false)}
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Select Part from Inventory Catalog
              </label>
              <select
                value={selectedPartNum}
                onChange={(e) => setSelectedPartNum(e.target.value)}
                className="bg-surface-container text-on-surface font-body-md p-3 rounded-lg focus:outline-none"
              >
                {catalogParts.map((p) => (
                  <option key={p.part_number} value={p.part_number}>
                    {p.part_number} — {p.description} ({p.bin_location}) [{p.stock_qty} In Stock] — ${p.unit_price.toFixed(2)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                  Requisition Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  value={issueQty}
                  onChange={(e) => setIssueQty(Math.max(1, Number(e.target.value)))}
                  className="bg-surface-container text-on-surface font-mono p-3 rounded-lg focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                  Authorization Badge
                </label>
                <input
                  disabled
                  type="text"
                  value={`${user.full_name} (${user.role.toUpperCase()})`}
                  className="bg-surface-container-high text-on-surface-variant font-mono p-3 rounded-lg opacity-80"
                />
              </div>
            </div>

            <div className="bg-surface-container p-3 rounded-lg flex items-center gap-2 font-label-sm text-label-sm text-tertiary">
              <span className="material-symbols-outlined text-[18px]">verified</span>
              <span>Bridge Trigger will atomically reserve inventory and verify stock threshold.</span>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPartModalOpen(false)}
                className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-md text-on-surface cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md font-bold cursor-pointer"
              >
                Confirm Issue &amp; Recompute
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
