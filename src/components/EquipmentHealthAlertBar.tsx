import React from 'react';
import type { EquipmentHealthStatus } from '../utils/healthMonitor';

interface EquipmentHealthAlertBarProps {
  activeAlerts: EquipmentHealthStatus[];
  liveDropAlert: EquipmentHealthStatus | null;
  bannerDismissed: boolean;
  onDismissBanner: () => void;
  onDismissToast: () => void;
  onInspectAsset: (assetId: string) => void;
  onDispatchWo: (assetId: string, priority: string) => void;
  onRecoverAsset: (assetId: string) => void;
  onOpenWatchdog: () => void;
}

export const EquipmentHealthAlertBar: React.FC<EquipmentHealthAlertBarProps> = ({
  activeAlerts,
  liveDropAlert,
  bannerDismissed,
  onDismissBanner,
  onDismissToast,
  onInspectAsset,
  onDispatchWo,
  onRecoverAsset,
  onOpenWatchdog,
}) => {
  const leadAlert = activeAlerts[0] || null;
  const isLeadCritical = leadAlert?.severity === 'CRITICAL';
  const extraCount = Math.max(0, activeAlerts.length - 1);

  return (
    <>
      {/* Persistent Top-of-Workspace Condition Health Warning Banner */}
      {leadAlert && !bannerDismissed && (
        <div
          role="alert"
          aria-live="assertive"
          className={`mx-4 lg:mx-6 mt-4 rounded-xl border px-4 py-3 shadow-lg transition-all ${
            isLeadCritical
              ? 'bg-error-container/25 border-error/50 text-on-surface'
              : 'bg-primary-container/15 border-primary/45 text-on-surface'
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  isLeadCritical ? 'bg-error text-on-error' : 'bg-primary-container text-on-primary-container'
                }`}
              >
                <span className="material-symbols-outlined text-[20px] animate-pulse">
                  {isLeadCritical ? 'gpp_maybe' : 'warning'}
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-label-sm text-label-sm font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                      isLeadCritical
                        ? 'bg-error text-on-error'
                        : 'bg-primary-container text-on-primary-container'
                    }`}
                  >
                    {isLeadCritical ? 'Critical Condition Alert' : 'Condition Health Warning'}
                  </span>
                  <span className="font-label-md text-label-md font-bold text-on-surface">
                    {leadAlert.asset_id} · {leadAlert.equipment_name}
                  </span>
                  <span
                    className={`font-label-sm text-label-sm font-bold tabular-nums px-2 py-0.5 rounded bg-surface-container-lowest ${
                      isLeadCritical ? 'text-error' : 'text-primary'
                    }`}
                  >
                    Health: {leadAlert.healthScore}%
                    {leadAlert.healthDelta !== undefined && leadAlert.healthDelta < 0
                      ? ` (${leadAlert.healthDelta}%)`
                      : ''}
                  </span>
                  {extraCount > 0 && (
                    <button
                      type="button"
                      onClick={onOpenWatchdog}
                      className="font-label-sm text-label-sm text-secondary hover:underline cursor-pointer"
                    >
                      +{extraCount} more degraded asset{extraCount > 1 ? 's' : ''}
                    </button>
                  )}
                </div>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                  {leadAlert.reasons[0]} · Vib:{' '}
                  <span className="text-on-surface font-semibold tabular-nums">
                    {leadAlert.vibration_rms.toFixed(2)} mm/s
                  </span>{' '}
                  · Temp:{' '}
                  <span className="text-on-surface font-semibold tabular-nums">
                    {leadAlert.spindle_temp.toFixed(1)}°C
                  </span>{' '}
                  · {leadAlert.location}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onInspectAsset(leadAlert.asset_id)}
                className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-secondary font-label-sm text-label-sm font-semibold transition-colors cursor-pointer"
              >
                Inspect Asset
              </button>
              <button
                type="button"
                onClick={() =>
                  onDispatchWo(leadAlert.asset_id, isLeadCritical ? 'CRITICAL' : 'HIGH')
                }
                className={`px-3 py-1.5 rounded-lg font-label-sm text-label-sm font-bold transition-all cursor-pointer ${
                  isLeadCritical
                    ? 'bg-error text-on-error hover:brightness-110'
                    : 'bg-primary-container text-on-primary-container hover:bg-primary'
                }`}
              >
                Dispatch WO
              </button>
              <button
                type="button"
                onClick={() => onRecoverAsset(leadAlert.asset_id)}
                className="px-2.5 py-1.5 rounded-lg bg-tertiary/15 hover:bg-tertiary/25 text-tertiary font-label-sm text-label-sm font-semibold transition-colors cursor-pointer"
                title="Stabilize telemetry & restore nominal condition"
              >
                Stabilize
              </button>
              <button
                type="button"
                onClick={onDismissBanner}
                aria-label="Dismiss condition warning banner"
                className="p-1.5 rounded-lg bg-surface-container/70 hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Real-Time Health Degradation Toast */}
      {liveDropAlert && (
        <div
          role="alert"
          aria-live="assertive"
          className={`fixed bottom-5 right-5 z-[70] w-[min(92vw,410px)] rounded-xl border p-4 shadow-2xl backdrop-blur-md transition-all ${
            liveDropAlert.severity === 'CRITICAL'
              ? 'bg-surface-container-lowest/95 border-error/70'
              : 'bg-surface-container-lowest/95 border-primary/70'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  liveDropAlert.severity === 'CRITICAL'
                    ? 'bg-error text-on-error'
                    : 'bg-primary-container text-on-primary-container'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">notification_important</span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-label-sm text-label-sm font-bold uppercase tracking-wider ${
                      liveDropAlert.severity === 'CRITICAL' ? 'text-error' : 'text-primary'
                    }`}
                  >
                    {liveDropAlert.severity === 'CRITICAL'
                      ? 'Equipment Fault Warning'
                      : 'Health Drop Detected'}
                  </span>
                  <span className="font-label-sm text-label-sm text-on-surface-variant tabular-nums">
                    {liveDropAlert.healthScore}%
                  </span>
                </div>
                <div className="font-label-md text-label-md font-bold text-on-surface truncate mt-0.5">
                  {liveDropAlert.asset_id} — {liveDropAlert.equipment_name}
                </div>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                  {liveDropAlert.reasons[0]}
                </p>
                <div className="flex items-center gap-3 mt-1.5 font-label-sm text-label-sm tabular-nums text-secondary">
                  <span>Vib: {liveDropAlert.vibration_rms.toFixed(2)} mm/s</span>
                  <span>Temp: {liveDropAlert.spindle_temp.toFixed(1)}°C</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissToast}
              aria-label="Close equipment health warning toast"
              className="p-1 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>

          <div className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden mt-3">
            <div
              className={`h-full rounded-full transition-all ${
                liveDropAlert.severity === 'CRITICAL' ? 'bg-error' : 'bg-primary'
              }`}
              style={{ width: `${liveDropAlert.healthScore}%` }}
            />
          </div>

          <div className="flex items-center justify-end gap-2 mt-3">
            <button
              type="button"
              onClick={() => {
                onInspectAsset(liveDropAlert.asset_id);
                onDismissToast();
              }}
              className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-secondary font-label-sm text-label-sm font-semibold cursor-pointer"
            >
              Inspect
            </button>
            <button
              type="button"
              onClick={() => {
                onDispatchWo(
                  liveDropAlert.asset_id,
                  liveDropAlert.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH'
                );
                onDismissToast();
              }}
              className={`px-3 py-1 rounded-lg font-label-sm text-label-sm font-bold cursor-pointer ${
                liveDropAlert.severity === 'CRITICAL'
                  ? 'bg-error text-on-error'
                  : 'bg-primary-container text-on-primary-container'
              }`}
            >
              Dispatch WO
            </button>
          </div>
        </div>
      )}
    </>
  );
};
