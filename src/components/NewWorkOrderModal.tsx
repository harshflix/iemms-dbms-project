import React, { useEffect, useState } from 'react';
import type { AudioConfig } from '../types/iemms';
import { playAccessGrantedChime, playAccessDeniedBuzz } from '../utils/audioSynth';

interface NewWorkOrderModalProps {
  open: boolean;
  onClose: () => void;
  presetAssetId?: string;
  presetPriority?: string;
  audioConfig: AudioConfig;
  onCreated: (woId?: number) => void;
}

interface EquipmentOption {
  asset_id: string;
  equipment_name: string;
  location: string;
}

interface TechOption {
  tech_id: number;
  emp_code: string;
  full_name: string;
  skill_grade: string;
}

export const NewWorkOrderModal: React.FC<NewWorkOrderModalProps> = ({
  open,
  onClose,
  presetAssetId,
  presetPriority,
  audioConfig,
  onCreated,
}) => {
  const [equipmentList, setEquipmentList] = useState<EquipmentOption[]>([]);
  const [techList, setTechList] = useState<TechOption[]>([]);
  const [assetId, setAssetId] = useState(presetAssetId || 'EQ-CNC-01');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState(presetPriority || 'HIGH');
  const [woType, setWoType] = useState('CORRECTIVE');
  const [techId, setTechId] = useState<number>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAssetId(presetAssetId || 'EQ-CNC-01');
    setPriority(presetPriority || 'HIGH');
    setTitle('');
    setDescription('');
    setError(null);
    fetch('/api/work-orders')
      .then((r) => r.json())
      .then((d) => {
        if (d.equipment) setEquipmentList(d.equipment);
        if (d.technicians) setTechList(d.technicians);
      })
      .catch(() => {});
  }, [open, presetAssetId, presetPriority]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Incident title / fault summary is required.');
      playAccessDeniedBuzz(audioConfig);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/work-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset_id: assetId,
          title: title.trim(),
          description: description.trim() || undefined,
          priority,
          wo_type: woType,
          assigned_tech_id: techId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to dispatch work order.');
        playAccessDeniedBuzz(audioConfig);
      } else {
        playAccessGrantedChime(audioConfig);
        onCreated(data.workOrder?.wo_id);
        onClose();
      }
    } catch (err) {
      setError(String(err));
      playAccessDeniedBuzz(audioConfig);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-surface-container-low border border-outline-variant/40 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-primary-container/20 text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">assignment_add</span>
            </div>
            <div>
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Dispatch New Work Order
              </h3>
              <p className="font-label-sm text-label-sm text-secondary">
                Triggers trg_wo_after_insert &amp; FK status sync
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-error-container/30 border border-error/40 text-error font-label-sm text-label-sm flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px]">error</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Target Asset (FK)
              </label>
              <select
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                className="bg-surface-container text-on-surface font-label-md p-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-secondary"
              >
                {equipmentList.length > 0 ? (
                  equipmentList.map((eq) => (
                    <option key={eq.asset_id} value={eq.asset_id}>
                      {eq.asset_id} — {eq.equipment_name}
                    </option>
                  ))
                ) : (
                  <option value={assetId}>{assetId}</option>
                )}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Assign Specialist
              </label>
              <select
                value={techId}
                onChange={(e) => setTechId(Number(e.target.value))}
                className="bg-surface-container text-on-surface font-label-md p-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-secondary"
              >
                {techList.map((t) => (
                  <option key={t.tech_id} value={t.tech_id}>
                    {t.full_name} ({t.emp_code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Priority Level
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="bg-surface-container text-on-surface font-label-md p-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="CRITICAL">CRITICAL (Immediate Stop)</option>
                <option value="HIGH">HIGH (Same Shift)</option>
                <option value="MEDIUM">MEDIUM (Scheduled)</option>
                <option value="LOW">LOW (Routine)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Workflow Type
              </label>
              <select
                value={woType}
                onChange={(e) => setWoType(e.target.value)}
                className="bg-surface-container text-on-surface font-label-md p-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-secondary"
              >
                <option value="CORRECTIVE">CORRECTIVE</option>
                <option value="PREVENTIVE">PREVENTIVE</option>
                <option value="CALIBRATION">CALIBRATION</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
              Fault / Work Order Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Hydraulic Pressure Drop on Ram Seal Assembly"
              className="bg-surface-container text-on-surface font-body-md p-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
              Diagnostic Notes / SCADA Snapshot
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Sensor deviation, lock status, or LOTO remarks..."
              className="bg-surface-container text-on-surface font-body-sm p-2.5 rounded-lg focus:outline-none resize-none focus:ring-1 focus:ring-secondary"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-md text-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md font-bold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]">bolt</span>
              <span>{submitting ? 'Committing...' : 'Commit & Dispatch'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
