import React, { useCallback, useEffect, useState } from 'react';
import type { AudioConfig, AuditLogEntry } from '../types/iemms';
import { playAccessGrantedChime, playAccessDeniedBuzz, playProcessingTick } from '../utils/audioSynth';

interface DbmsSqlLabViewProps {
  audioConfig: AudioConfig;
  onRefreshMeta: () => void;
  refreshTick: number;
}

const VIVA_PRESETS: Record<string, { label: string; sql: string }> = {
  q1: {
    label: 'Q1: Multi-Table Equipment Join',
    sql: `SELECT
  e.asset_id,
  e.equipment_name,
  d.department_name,
  COUNT(wo.wo_id) AS total_incidents,
  ROUND(SUM(wo.actual_cost), 2) AS total_spend_usd
FROM equipment e
INNER JOIN departments d ON e.dept_id = d.dept_id
LEFT JOIN work_orders wo ON e.asset_id = wo.asset_id
GROUP BY e.asset_id, e.equipment_name
ORDER BY total_spend_usd DESC;`,
  },
  q2: {
    label: 'Q2: GROUP BY + HAVING Costs',
    sql: `SELECT
  d.department_name,
  COUNT(wo.wo_id) AS heavy_repairs,
  ROUND(AVG(wo.actual_cost), 2) AS avg_repair_cost
FROM departments d
JOIN equipment e ON d.dept_id = e.dept_id
JOIN work_orders wo ON e.asset_id = wo.asset_id
GROUP BY d.dept_id, d.department_name
HAVING AVG(wo.actual_cost) > 1500.00
ORDER BY avg_repair_cost DESC;`,
  },
  q3: {
    label: 'Q3: Window RANK() Downtime',
    sql: `SELECT
  asset_id,
  duration_minutes,
  cause_code,
  RANK() OVER (PARTITION BY cause_code ORDER BY duration_minutes DESC) AS rank_within_cause
FROM downtime_events
WHERE duration_minutes >= 30;`,
  },
  q6: {
    label: 'Q6: Conditional Aggregation',
    sql: `SELECT
  e.equipment_name,
  SUM(CASE WHEN wo.priority = 'CRITICAL' THEN 1 ELSE 0 END) AS crit_count,
  SUM(CASE WHEN wo.priority = 'HIGH' THEN 1 ELSE 0 END) AS high_count,
  SUM(CASE WHEN wo.priority = 'LOW' THEN 1 ELSE 0 END) AS low_count
FROM equipment e
LEFT JOIN work_orders wo ON e.asset_id = wo.asset_id
GROUP BY e.asset_id;`,
  },
  q8: {
    label: 'Q8: CTE Running Total',
    sql: `WITH monthly_costs AS (
  SELECT
    strftime('%Y-%m', created_at) AS cost_month,
    ROUND(SUM(actual_cost), 2) AS monthly_spend
  FROM work_orders
  GROUP BY strftime('%Y-%m', created_at)
)
SELECT
  cost_month,
  monthly_spend,
  ROUND(SUM(monthly_spend) OVER (ORDER BY cost_month ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW), 2) AS running_total_usd
FROM monthly_costs;`,
  },
  q10: {
    label: 'Q10: M:N Bridge Part Costs',
    sql: `SELECT
  wo.wo_number,
  p.part_number,
  p.description,
  wop.quantity_used,
  p.unit_price,
  ROUND(wop.line_total, 2) AS line_total
FROM work_orders wo
JOIN work_order_parts wop ON wo.wo_id = wop.wo_id
JOIN parts_inventory p ON wop.part_number = p.part_number
ORDER BY line_total DESC;`,
  },
};

export const DbmsSqlLabView: React.FC<DbmsSqlLabViewProps> = ({
  audioConfig,
  onRefreshMeta,
  refreshTick,
}) => {
  const [sqlText, setSqlText] = useState(VIVA_PRESETS.q1.sql);
  const [activePreset, setActivePreset] = useState<string>('q1');
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<Array<Array<unknown>>>([]);
  const [statusMsg, setStatusMsg] = useState('Status: OK (200)');
  const [isError, setIsError] = useState(false);
  const [timeMs, setTimeMs] = useState(1.42);
  const [scanDesc, setScanDesc] = useState('Scan: COVERING INDEX (idx_equipment_dept)');

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [tableFilter, setTableFilter] = useState('ALL');

  const [schemaOpen, setSchemaOpen] = useState(false);
  const [schemaObjects, setSchemaObjects] = useState<Array<{ type: string; name: string; tbl_name: string; sql: string }>>([]);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const runQuery = useCallback(
    async (querySql: string, explain = false, silentAudio = false) => {
      try {
        setStatusMsg(explain ? 'Status: Running EXPLAIN QUERY PLAN...' : 'Status: Executing...');
        setIsError(false);
        const res = await fetch('/api/sql/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sql: querySql, explain }),
        });
        const data = await res.json();
        if (!res.ok) {
          setIsError(true);
          setStatusMsg(`SQLITE_ERROR: ${data.error}`);
          if (!silentAudio) playAccessDeniedBuzz(audioConfig);
          return;
        }
        setColumns(data.columns || []);
        setRows(data.rows || []);
        setTimeMs(data.timeMs ?? 1.2);
        setScanDesc(data.scan || 'Scan: SQLite 3.45 Engine');
        setStatusMsg(explain ? 'Status: EXPLAIN QUERY PLAN (Live)' : 'Status: OK (200)');
        if (data.auditLogs) setAuditLogs(data.auditLogs);
        if (!silentAudio) playProcessingTick(audioConfig);
        if (!/^\s*(select|with|explain|pragma)\b/i.test(querySql)) {
          onRefreshMeta();
        }
      } catch (err) {
        setIsError(true);
        setStatusMsg(`NETWORK_ERROR: ${String(err)}`);
        if (!silentAudio) playAccessDeniedBuzz(audioConfig);
      }
    },
    [audioConfig, onRefreshMeta]
  );

  const loadAuditStream = useCallback(async () => {
    try {
      const res = await fetch('/api/sql/audit');
      if (res.ok) {
        const d = await res.json();
        setAuditLogs(d.logs || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    runQuery(VIVA_PRESETS.q1.sql, false, true);
    loadAuditStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  const handleOpenSchema = async () => {
    setSchemaOpen(true);
    try {
      const res = await fetch('/api/sql/schema');
      if (res.ok) {
        const d = await res.json();
        setSchemaObjects(d.objects || []);
      }
    } catch {
      // ignore
    }
  };

  const handleClearLogs = async () => {
    try {
      const res = await fetch('/api/sql/audit', { method: 'DELETE' });
      if (res.ok) {
        setAuditLogs([]);
        playProcessingTick(audioConfig);
      }
    } catch {
      // ignore
    }
  };

  const handleResetSeed = async () => {
    try {
      const res = await fetch('/api/sql/reset', { method: 'POST' });
      if (res.ok) {
        setResetConfirmOpen(false);
        playAccessGrantedChime(audioConfig);
        await runQuery(sqlText, false, true);
        await loadAuditStream();
        onRefreshMeta();
        setStatusMsg('Status: Demo seed restored (iemms.db reset)');
      }
    } catch {
      playAccessDeniedBuzz(audioConfig);
    }
  };

  const handleExportCsv = () => {
    if (!columns.length) return;
    const lines = [
      columns.map((c) => `"${c}"`).join(','),
      ...rows.map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'iemms_query_projection.csv';
    a.click();
    URL.revokeObjectURL(url);
    playProcessingTick(audioConfig);
  };

  const lineCount = Math.max(8, sqlText.split('\n').length);

  const filteredLogs = auditLogs.filter((log) => {
    if (tableFilter !== 'ALL' && log.target_table !== tableFilter) return false;
    if (auditSearch.trim()) {
      const q = auditSearch.toLowerCase();
      return (
        log.trigger_name.toLowerCase().includes(q) ||
        log.target_table.toLowerCase().includes(q) ||
        log.action_type.toLowerCase().includes(q) ||
        log.record_ref.toLowerCase().includes(q) ||
        log.payload.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="flex flex-col w-full">
      {/* Top Engine Metadata & Viva Presets Strip */}
      <div className="w-full bg-surface-container-lowest px-6 py-4 flex flex-col gap-3 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-surface-container text-secondary font-label-md text-label-md">
              <span className="material-symbols-outlined text-[16px] text-secondary">database</span>
              <span>iemms.db</span>
              <span className="text-on-surface-variant font-label-sm text-label-sm">v3.45.3</span>
            </div>
            <div className="flex items-center gap-2 px-2 py-1 rounded bg-surface-container-high text-on-surface-variant font-label-sm text-label-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
              <span>DISK PERSISTENT</span>
            </div>
            <div className="px-2 py-1 rounded bg-surface-container-high text-primary font-label-sm text-label-sm">
              PRAGMA foreign_keys = ON
            </div>
            <div className="hidden xl:flex items-center gap-2 text-on-surface-variant font-label-sm text-label-sm">
              <span>Schema:</span>
              <span className="text-on-surface font-semibold">11 Tables</span>
              <span>•</span>
              <span className="text-on-surface font-semibold">5 Views</span>
              <span>•</span>
              <span className="text-on-surface font-semibold">7 Triggers</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenSchema}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-label-sm text-label-sm transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px] text-secondary">schema</span>
              <span>Schema Catalog</span>
            </button>
            <a
              href="/api/sql/download"
              download="iemms.db"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-label-sm text-label-sm transition-colors"
            >
              <span className="material-symbols-outlined text-[15px] text-primary">download</span>
              <span>Download .db</span>
            </a>
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container hover:bg-error-container text-on-surface hover:text-error font-label-sm text-label-sm transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">restart_alt</span>
              <span>Reset Demo Seed</span>
            </button>
          </div>
        </div>

        {/* Viva Presets */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1">
          <span className="text-on-surface-variant font-label-sm text-label-sm uppercase shrink-0 flex items-center gap-1">
            <span className="material-symbols-outlined text-[14px] text-primary">bolt</span> Viva Presets:
          </span>
          {Object.entries(VIVA_PRESETS).map(([key, preset]) => {
            const active = activePreset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActivePreset(key);
                  setSqlText(preset.sql);
                  runQuery(preset.sql, false);
                }}
                className={`px-2.5 py-1 rounded font-label-sm text-label-sm whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary-container text-on-primary-container font-semibold'
                    : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: SQL Editor + Projection Results */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-3 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary text-[18px]">terminal</span>
                <span className="font-label-md text-label-md text-on-surface font-semibold tracking-wide">
                  buffer: query.sql
                </span>
                <span className="font-label-sm text-label-sm px-1.5 py-0.5 rounded bg-surface-container text-tertiary">
                  READY
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => runQuery(sqlText, true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container hover:bg-surface-container-high text-secondary font-label-sm text-label-sm transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">account_tree</span>
                  <span>Explain Plan</span>
                </button>
                <button
                  type="button"
                  onClick={() => runQuery(sqlText, false)}
                  className="flex items-center gap-2 px-4 py-1.5 rounded bg-primary-container hover:bg-primary text-on-primary-container font-label-lg text-label-lg font-bold shadow transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                  <span>Execute (Ctrl+Enter)</span>
                </button>
              </div>
            </div>

            <div className="relative w-full rounded bg-surface-container-lowest p-3 min-h-[200px] font-label-md text-label-md flex">
              <div className="select-none text-surface-variant pr-3 text-right flex flex-col font-label-sm text-label-sm leading-6">
                {Array.from({ length: lineCount }).map((_, idx) => (
                  <span key={idx}>{String(idx + 1).padStart(2, '0')}</span>
                ))}
              </div>
              <div className="flex-1 overflow-x-auto">
                <textarea
                  value={sqlText}
                  onChange={(e) => setSqlText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      runQuery(sqlText, false);
                    }
                  }}
                  rows={lineCount}
                  spellCheck={false}
                  className="w-full h-full bg-transparent resize-none text-on-surface font-label-md text-label-md leading-6 focus:outline-none placeholder-surface-variant font-mono whitespace-pre"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between px-3 py-2 rounded bg-surface-container font-label-sm text-label-sm gap-2">
              <div className="flex items-center gap-4 text-on-surface-variant">
                <span className={`flex items-center gap-1.5 ${isError ? 'text-error' : 'text-tertiary'}`}>
                  <span className="material-symbols-outlined text-[14px]">
                    {isError ? 'error' : 'check_circle'}
                  </span>
                  <span>{statusMsg}</span>
                </span>
                <span className="text-on-surface tabular-nums">Time: {timeMs} ms</span>
                <span className="text-on-surface tabular-nums">Returned: {rows.length} rows</span>
              </div>
              <div className="flex items-center gap-1.5 text-secondary">
                <span className="material-symbols-outlined text-[14px]">speed</span>
                <span className="truncate max-w-md">{scanDesc}</span>
              </div>
            </div>
          </div>

          {/* Execution Results & Diagnostics */}
          <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-3 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[18px]">table_chart</span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Execution Results &amp; Diagnostics
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-label-sm text-label-sm text-on-surface-variant">Showing live SQLite projection</span>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-2.5 py-1 rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-label-sm text-label-sm transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">file_download</span> CSV
                </button>
              </div>
            </div>

            <div className="w-full overflow-x-auto rounded bg-surface-container-lowest max-h-[380px]">
              <table className="w-full text-left font-label-md text-label-md">
                <thead className="bg-surface-container-high text-on-surface-variant font-label-sm text-label-sm sticky top-0 uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">#</th>
                    {columns.map((col) => (
                      <th key={col} className="py-2.5 px-4 font-semibold text-secondary whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-on-surface divide-y divide-surface-container">
                  {rows.map((r, rIdx) => (
                    <tr key={rIdx} className="hover:bg-surface-container transition-colors">
                      <td className="py-2.5 px-3 text-center text-surface-variant font-label-sm text-label-sm">
                        {rIdx + 1}
                      </td>
                      {r.map((cell, cIdx) => {
                        const valStr = cell === null || cell === undefined ? 'NULL' : String(cell);
                        const isCurrency = columns[cIdx]?.includes('spend') || columns[cIdx]?.includes('cost') || columns[cIdx]?.includes('price') || columns[cIdx]?.includes('total');
                        return (
                          <td
                            key={cIdx}
                            className={`py-2.5 px-4 whitespace-nowrap ${
                              cIdx === 0 ? 'font-semibold text-primary' : ''
                            } ${isCurrency ? 'font-mono text-tertiary tabular-nums' : ''}`}
                          >
                            {isCurrency && !isNaN(Number(cell)) && cell !== null
                              ? `$${Number(cell).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : valStr}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={Math.max(2, columns.length + 1)} className="py-8 text-center font-label-sm text-on-surface-variant">
                        No rows returned by SQL projection.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
              <div className="bg-surface-container p-3 rounded-lg flex items-center justify-between">
                <div>
                  <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">Index Coverage</div>
                  <div className="font-headline-sm text-headline-sm text-tertiary font-bold">100%</div>
                </div>
                <span className="material-symbols-outlined text-[28px] text-tertiary">check_circle</span>
              </div>
              <div className="bg-surface-container p-3 rounded-lg flex items-center justify-between">
                <div>
                  <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">Page Cache</div>
                  <div className="font-headline-sm text-headline-sm text-secondary font-bold">384 KB</div>
                </div>
                <span className="material-symbols-outlined text-[28px] text-secondary">memory</span>
              </div>
              <div className="bg-surface-container p-3 rounded-lg flex items-center justify-between">
                <div>
                  <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">Lock State</div>
                  <div className="font-headline-sm text-headline-sm text-primary font-bold">SHARED</div>
                </div>
                <span className="material-symbols-outlined text-[28px] text-primary">lock_open</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Live Trigger Stream */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-3 shadow-lg">
            <div className="flex items-center justify-between pb-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-primary animate-ping" />
                <h2 className="font-headline-sm text-headline-sm text-on-surface">Live Trigger Stream</h2>
              </div>
              <span className="font-label-sm text-label-sm px-2 py-0.5 rounded bg-surface-container text-secondary">
                maintenance_audit_log
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 bg-surface-container-lowest px-2.5 py-1.5 rounded">
                <span className="material-symbols-outlined text-[16px] text-on-surface-variant">filter_list</span>
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter by table, trigger, action..."
                  className="bg-transparent border-0 text-on-surface font-label-sm text-label-sm focus:outline-none w-full placeholder-surface-variant"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap font-label-sm text-label-sm">
                {[
                  { id: 'ALL', label: 'ALL' },
                  { id: 'work_order_parts', label: 'parts' },
                  { id: 'work_orders', label: 'work_orders' },
                  { id: 'equipment', label: 'equipment' },
                  { id: 'users', label: 'users' },
                ].map((chip) => {
                  const active = tableFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setTableFilter(chip.id)}
                      className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                        active
                          ? 'bg-primary-container text-on-primary-container font-semibold'
                          : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2.5 max-h-[600px] overflow-y-auto pr-1">
              {filteredLogs.map((log) => (
                <div key={log.log_id} className="bg-surface-container rounded-lg p-3 flex flex-col gap-1.5 shadow-sm">
                  <div className="flex items-center justify-between font-label-sm text-label-sm">
                    <span
                      className={`font-semibold ${
                        log.action_type.includes('DENIED')
                          ? 'text-error'
                          : log.target_table === 'work_order_parts'
                            ? 'text-tertiary'
                            : log.target_table === 'work_orders'
                              ? 'text-primary-fixed-dim'
                              : 'text-secondary'
                      }`}
                    >
                      {log.trigger_name}
                    </span>
                    <span className="text-on-surface-variant font-mono">{log.log_time}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.2 rounded bg-surface-container-highest text-secondary font-label-sm text-label-sm">
                      {log.target_table}
                    </span>
                    <span className="px-1.5 py-0.2 rounded bg-tertiary-container/20 text-tertiary font-label-sm text-label-sm font-semibold">
                      {log.action_type}
                    </span>
                  </div>
                  <div className="bg-surface-container-lowest p-2 rounded text-on-surface font-label-sm text-label-sm flex flex-col gap-0.5">
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Ref: {log.record_ref}</span>
                    </div>
                    <div className="text-on-surface">
                      Old: <span className="text-error font-mono">{log.old_val}</span> → New:{' '}
                      <span className="text-tertiary font-mono">{log.new_val}</span>
                    </div>
                    <div className="text-on-surface-variant text-[10px] truncate">{log.payload}</div>
                  </div>
                </div>
              ))}
              {filteredLogs.length === 0 && (
                <div className="p-4 text-center text-surface-variant font-label-sm text-label-sm">
                  No recent trigger events. Stream idling...
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 text-on-surface-variant font-label-sm text-label-sm">
              <span>Buffer: RingBuffer ({filteredLogs.length} events)</span>
              <button
                type="button"
                onClick={handleClearLogs}
                className="hover:text-primary transition-colors flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[13px]">clear_all</span> Clear Stream
              </button>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-2 shadow-lg">
            <div className="flex items-center gap-2 text-on-surface">
              <span className="material-symbols-outlined text-secondary text-[18px]">verified_user</span>
              <span className="font-label-md text-label-md font-semibold">SQLite Constraints Diagnostic</span>
            </div>
            <div className="text-on-surface-variant font-body-sm text-body-sm">
              Strict foreign key cascades are active. Modifying{' '}
              <code className="text-primary bg-surface-container px-1 py-0.5 rounded font-mono">work_orders</code> or{' '}
              <code className="text-primary bg-surface-container px-1 py-0.5 rounded font-mono">parts_inventory</code>{' '}
              directly activates transactional rollback guarantees and populates the log stream.
            </div>
          </div>
        </div>
      </div>

      {/* Schema Catalog Modal */}
      {schemaOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant/40 rounded-xl max-w-3xl w-full p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary text-[22px]">schema</span>
                <h3 className="font-headline-sm text-headline-sm text-on-surface">sqlite_master Schema Catalog</h3>
              </div>
              <button
                type="button"
                onClick={() => setSchemaOpen(false)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded overflow-y-auto max-h-[420px] space-y-3 font-mono text-[11px] text-on-surface">
              {schemaObjects.map((obj) => (
                <div key={`${obj.type}-${obj.name}`} className="border-b border-surface-container pb-2">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-1.5 py-0.5 rounded bg-surface-container text-primary uppercase text-[10px]">
                      {obj.type}
                    </span>
                    <span className="text-secondary font-bold">{obj.name}</span>
                  </div>
                  <pre className="text-on-surface-variant whitespace-pre-wrap break-words">{obj.sql}</pre>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSchemaOpen(false)}
                className="px-4 py-2 rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Seed Confirm Modal */}
      {resetConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-error/40 rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-error">
              <span className="material-symbols-outlined">warning</span>
              <h3 className="font-headline-sm text-headline-sm font-bold">Reset Demo Database?</h3>
            </div>
            <p className="font-body-sm text-on-surface-variant">
              This will restore <code className="font-mono text-secondary">iemms.db</code> back to the baseline 3NF
              schema, seeded assets, work orders, parts inventory, and audit logs.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="px-4 py-2 rounded-lg bg-surface-container text-on-surface font-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetSeed}
                className="px-4 py-2 rounded-lg bg-error text-on-error font-label-md font-bold cursor-pointer"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
