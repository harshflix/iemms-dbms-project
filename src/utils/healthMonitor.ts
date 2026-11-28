export type HealthSeverity = 'HEALTHY' | 'WARNING' | 'CRITICAL';

export interface EquipmentTelemetrySnapshot {
  asset_id: string;
  equipment_name: string;
  model_code?: string;
  location: string;
  department_name?: string;
  status: string;
  vibration_rms: number;
  spindle_temp: number;
  mtbf_hours: number;
}

export interface EquipmentHealthStatus extends EquipmentTelemetrySnapshot {
  healthScore: number; // 0 - 100
  severity: HealthSeverity;
  reasons: string[];
  healthDelta?: number; // negative means health dropped
}

/**
 * Pure deterministic condition health score calculator (0 - 100%)
 * Evaluates vibration RMS (ISO 10816), thermal core temp, MTBF reliability, and operational status.
 */
export function evaluateEquipmentHealth(
  eq: EquipmentTelemetrySnapshot,
  previousScore?: number
): EquipmentHealthStatus {
  let score = 100;
  const reasons: string[] = [];

  // Vibration penalty (ISO 10816: >2.2 mm/s warning, >3.5 mm/s critical)
  if (eq.vibration_rms >= 3.5) {
    score -= 42;
    reasons.push(`Critical vibration spike (${eq.vibration_rms.toFixed(2)} mm/s RMS)`);
  } else if (eq.vibration_rms > 2.2) {
    score -= 22;
    reasons.push(`Elevated vibration harmonics (${eq.vibration_rms.toFixed(2)} mm/s RMS)`);
  } else if (eq.vibration_rms > 1.7) {
    score -= 8;
  }

  // Thermal penalty (>62°C warning, >75°C critical)
  if (eq.spindle_temp >= 78) {
    score -= 34;
    reasons.push(`Thermal runaway risk (${eq.spindle_temp.toFixed(1)} °C)`);
  } else if (eq.spindle_temp >= 65) {
    score -= 18;
    reasons.push(`High operating temperature (${eq.spindle_temp.toFixed(1)} °C)`);
  } else if (eq.spindle_temp >= 55) {
    score -= 6;
  }

  // Status penalty
  if (eq.status === 'CRITICAL_FAULT') {
    score -= 30;
    reasons.push('Machine status locked in CRITICAL_FAULT');
  } else if (eq.status === 'IN_MAINTENANCE') {
    score -= 14;
    reasons.push('Active maintenance intervention underway');
  }

  // MTBF degradation penalty
  if (eq.mtbf_hours < 450) {
    score -= 10;
    reasons.push(`MTBF below 450h reliability floor (${eq.mtbf_hours}h)`);
  }

  const clampedScore = Math.max(5, Math.min(100, Math.round(score)));
  const healthDelta = previousScore !== undefined ? clampedScore - previousScore : undefined;

  if (healthDelta !== undefined && healthDelta <= -5) {
    reasons.unshift(`Condition health dropped ${Math.abs(healthDelta)}%`);
  }

  let severity: HealthSeverity = 'HEALTHY';
  if (eq.status === 'CRITICAL_FAULT' || clampedScore < 55) {
    severity = 'CRITICAL';
  } else if (clampedScore < 80 || (healthDelta !== undefined && healthDelta <= -8)) {
    severity = 'WARNING';
  }

  return {
    ...eq,
    healthScore: clampedScore,
    severity,
    reasons: reasons.length > 0 ? reasons : ['All SCADA parameters nominal'],
    healthDelta,
  };
}

/**
 * Evaluates a fleet of equipment and returns active alerts sorted by severity & lowest health first.
 */
export function collectHealthAlerts(
  fleet: EquipmentTelemetrySnapshot[],
  previousScores: Record<string, number> = {}
): {
  allStatuses: EquipmentHealthStatus[];
  activeAlerts: EquipmentHealthStatus[];
  newlyDegraded: EquipmentHealthStatus[];
} {
  const allStatuses = fleet.map((eq) => evaluateEquipmentHealth(eq, previousScores[eq.asset_id]));

  const severityWeight: Record<HealthSeverity, number> = {
    CRITICAL: 0,
    WARNING: 1,
    HEALTHY: 2,
  };

  allStatuses.sort((a, b) => {
    const diff = severityWeight[a.severity] - severityWeight[b.severity];
    if (diff !== 0) return diff;
    return a.healthScore - b.healthScore;
  });

  const activeAlerts = allStatuses.filter((item) => item.severity !== 'HEALTHY');
  const newlyDegraded = allStatuses.filter((item) => {
    const prev = previousScores[item.asset_id];
    if (prev === undefined) return false;
    return item.healthScore <= prev - 5 || (prev >= 80 && item.healthScore < 80);
  });

  return { allStatuses, activeAlerts, newlyDegraded };
}
