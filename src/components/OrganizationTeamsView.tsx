import React, { useCallback, useEffect, useState } from 'react';
import type { AudioConfig } from '../types/iemms';
import { playAccessGrantedChime, playAccessDeniedBuzz } from '../utils/audioSynth';

interface DeptCostRow {
  dept_id: number;
  department_name: string;
  plant_id: string;
  budget_usd: number;
  total_spent_usd: number;
  utilization_pct: number;
  work_order_count: number;
}

interface TechnicianRow {
  tech_id: number;
  emp_code: string;
  full_name: string;
  initials: string;
  specialty: string;
  skill_grade: string;
  hourly_rate: number;
  shift: string;
  dept_id: number;
  department_name: string;
  status: string;
}

interface UserRow {
  user_id: number;
  username: string;
  full_name: string;
  role: string;
  role_title: string;
  skill_level: string;
  rfid_uid: string;
  assigned_plant: string;
  is_active: number;
  last_login_at: string;
}

interface OrganizationTeamsViewProps {
  audioConfig: AudioConfig;
  refreshTick: number;
}

export const OrganizationTeamsView: React.FC<OrganizationTeamsViewProps> = ({
  audioConfig,
  refreshTick,
}) => {
  const [departments, setDepartments] = useState<DeptCostRow[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [addTechOpen, setAddTechOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Form
  const [empCode, setEmpCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [specialty, setSpecialty] = useState('PLC & SCADA Telemetry');
  const [skillGrade, setSkillGrade] = useState('Level 3');
  const [hourlyRate, setHourlyRate] = useState(46);
  const [shift, setShift] = useState('Shift A (06:00 - 14:00)');
  const [deptId, setDeptId] = useState(104);

  const loadOrg = useCallback(async () => {
    try {
      const res = await fetch('/api/organization');
      if (res.ok) {
        const d = await res.json();
        setDepartments(d.departments || []);
        setTechnicians(d.technicians || []);
        setUsers(d.users || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadOrg();
  }, [loadOrg, refreshTick]);

  const handleAddTech = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/organization/technicians', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emp_code: empCode,
          full_name: fullName,
          specialty,
          skill_grade: skillGrade,
          hourly_rate: hourlyRate,
          shift,
          dept_id: deptId,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        playAccessDeniedBuzz(audioConfig);
        setBanner({ type: 'err', text: d.error || 'Could not add technician.' });
      } else {
        playAccessGrantedChime(audioConfig);
        setAddTechOpen(false);
        setEmpCode('');
        setFullName('');
        setBanner({ type: 'ok', text: `Technician ${fullName} registered into relational workforce table.` });
        await loadOrg();
      }
    } catch (err) {
      playAccessDeniedBuzz(audioConfig);
      setBanner({ type: 'err', text: String(err) });
    }
  };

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
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Departments & Budget Utilization Grid */}
      <div className="bg-surface-container-low rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">domain</span>
            <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
              Plant Cost Centers &amp; Departments (vw_dept_maintenance_costs)
            </h2>
          </div>
          <span className="font-label-sm text-secondary">{departments.length} Departments</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {departments.map((d) => (
            <div key={d.dept_id} className="bg-surface-container p-4 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-label-md font-bold text-on-surface">{d.department_name}</span>
                <span className="font-label-sm text-secondary font-mono">DEPT-{d.dept_id}</span>
              </div>
              <div className="flex items-baseline justify-between font-label-sm text-on-surface-variant">
                <span>{d.plant_id}</span>
                <span className="text-on-surface font-mono tabular-nums">
                  ${d.total_spent_usd.toLocaleString()} / ${d.budget_usd.toLocaleString()}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-container-lowest overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    d.utilization_pct > 85 ? 'bg-error' : d.utilization_pct > 65 ? 'bg-primary' : 'bg-tertiary'
                  }`}
                  style={{ width: `${Math.min(100, d.utilization_pct)}%` }}
                />
              </div>
              <div className="flex justify-between font-label-sm text-on-surface-variant">
                <span>{d.utilization_pct}% Budget Utilized</span>
                <span>{d.work_order_count} Work Orders</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Technicians Roster */}
      <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-lg">
        <div className="p-5 bg-surface-container flex items-center justify-between">
          <div>
            <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
              Maintenance Engineering Technicians
            </h2>
            <p className="font-body-sm text-on-surface-variant">
              Assigned shift specialists &amp; hourly billing rates linked to work_orders
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddTechOpen(true)}
            className="px-4 py-2 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">person_add</span>
            <span>Add Technician</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-surface-container-lowest font-label-sm text-on-surface-variant uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Technician</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Specialty</th>
                <th className="py-3 px-4">Shift</th>
                <th className="py-3 px-4 text-right">Rate ($/hr)</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container font-body-sm text-on-surface">
              {technicians.map((t) => (
                <tr key={t.tech_id} className="hover:bg-surface-container transition-colors">
                  <td className="py-3.5 px-4 font-mono text-secondary font-bold">{t.emp_code}</td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-surface-container-highest flex items-center justify-center text-primary font-label-sm font-bold">
                        {t.initials}
                      </div>
                      <div>
                        <div className="font-semibold">{t.full_name}</div>
                        <div className="font-label-sm text-on-surface-variant">{t.skill_grade}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{t.department_name}</td>
                  <td className="py-3.5 px-4">{t.specialty}</td>
                  <td className="py-3.5 px-4 font-label-sm text-on-surface-variant">{t.shift}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">${t.hourly_rate.toFixed(2)}</td>
                  <td className="py-3.5 px-4 text-center">
                    <span
                      className={`px-2 py-0.5 rounded font-label-sm font-bold ${
                        t.status === 'AVAILABLE'
                          ? 'bg-tertiary/15 text-tertiary'
                          : 'bg-primary-container/20 text-primary'
                      }`}
                    >
                      {t.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* RBAC Terminal Access Directory */}
      <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-lg">
        <div className="p-5 bg-surface-container flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-secondary">badge</span>
            <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
              RBAC Terminal Accounts &amp; RFID Badge Registry
            </h2>
          </div>
          <span className="font-label-sm text-tertiary">PBKDF2-SHA256 Verified</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-surface-container-lowest font-label-sm text-on-surface-variant uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Operator</th>
                <th className="py-3 px-4">Role / Cert</th>
                <th className="py-3 px-4">RFID UID</th>
                <th className="py-3 px-4">Assigned Workstation</th>
                <th className="py-3 px-4">Last Auth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container font-body-sm text-on-surface">
              {users.map((u) => (
                <tr key={u.user_id} className="hover:bg-surface-container transition-colors">
                  <td className="py-3 px-4 font-mono text-primary font-bold">@{u.username}</td>
                  <td className="py-3 px-4 font-semibold">{u.full_name}</td>
                  <td className="py-3 px-4 font-label-sm">
                    <span className="px-2 py-0.5 rounded bg-surface-container-high text-secondary uppercase">
                      {u.role} · {u.skill_level}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-tertiary">{u.rfid_uid}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{u.assigned_plant}</td>
                  <td className="py-3 px-4 font-mono text-on-surface-variant text-[11px]">{u.last_login_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Technician Modal */}
      {addTechOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddTech}
            className="bg-surface-container-low border border-outline-variant/40 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Onboard Maintenance Technician
              </h3>
              <button type="button" onClick={() => setAddTechOpen(false)} className="cursor-pointer text-on-surface-variant">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Employee Code</label>
                <input
                  required
                  value={empCode}
                  onChange={(e) => setEmpCode(e.target.value)}
                  placeholder="EMP-820"
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Full Name</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Elena Rostova"
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-body-md"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Department FK</label>
                <select
                  value={deptId}
                  onChange={(e) => setDeptId(Number(e.target.value))}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-md"
                >
                  {departments.map((d) => (
                    <option key={d.dept_id} value={d.dept_id}>
                      {d.department_name} ({d.dept_id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Hourly Rate ($)</label>
                <input
                  type="number"
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(Number(e.target.value))}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Specialty</label>
                <input
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-body-sm"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Skill Grade</label>
                <input
                  value={skillGrade}
                  onChange={(e) => setSkillGrade(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-sm"
                />
              </div>
            </div>
            <div>
              <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Assigned Shift</label>
              <input
                value={shift}
                onChange={(e) => setShift(e.target.value)}
                className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-label-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddTechOpen(false)}
                className="px-4 py-2 rounded-lg bg-surface-container text-on-surface font-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md font-bold cursor-pointer"
              >
                Register Technician
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
