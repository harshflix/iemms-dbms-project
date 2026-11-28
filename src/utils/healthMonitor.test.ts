import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateEquipmentHealth, collectHealthAlerts } from './healthMonitor';

test('nominal equipment scores as HEALTHY', () => {
  const res = evaluateEquipmentHealth({
    asset_id: 'EQ-CNC-01',
    equipment_name: '5-Axis CNC Mill',
    location: 'Bay 4',
    status: 'OPERATIONAL',
    vibration_rms: 1.2,
    spindle_temp: 38.5,
    mtbf_hours: 540,
  });
  assert.equal(res.severity, 'HEALTHY');
  assert.ok(res.healthScore >= 85);
});

test('elevated vibration and heat produce WARNING severity', () => {
  const res = evaluateEquipmentHealth({
    asset_id: 'EQ-CMP-02',
    equipment_name: 'Rotary Compressor',
    location: 'Room C',
    status: 'OPERATIONAL',
    vibration_rms: 2.6,
    spindle_temp: 68.0,
    mtbf_hours: 520,
  });
  assert.equal(res.severity, 'WARNING');
  assert.ok(res.healthScore < 80 && res.healthScore >= 55);
  assert.ok(res.reasons.some((r) => r.includes('vibration')));
});

test('critical fault and high vibration trigger CRITICAL alert', () => {
  const res = evaluateEquipmentHealth({
    asset_id: 'EQ-HYD-04',
    equipment_name: 'Denison 200T Press',
    location: 'Press Line 2',
    status: 'CRITICAL_FAULT',
    vibration_rms: 4.18,
    spindle_temp: 68.9,
    mtbf_hours: 410,
  });
  assert.equal(res.severity, 'CRITICAL');
  assert.ok(res.healthScore < 55);
});

test('collectHealthAlerts detects newly degraded equipment and sorts critical first', () => {
  const fleet = [
    {
      asset_id: 'EQ-CNC-01',
      equipment_name: 'CNC Mill',
      location: 'Bay 4',
      status: 'OPERATIONAL',
      vibration_rms: 2.8,
      spindle_temp: 67.0,
      mtbf_hours: 520,
    },
    {
      asset_id: 'EQ-HYD-04',
      equipment_name: 'Hydraulic Press',
      location: 'Press Line 2',
      status: 'CRITICAL_FAULT',
      vibration_rms: 4.2,
      spindle_temp: 80.5,
      mtbf_hours: 410,
    },
    {
      asset_id: 'EQ-CVR-07',
      equipment_name: 'Conveyor',
      location: 'Hall',
      status: 'OPERATIONAL',
      vibration_rms: 0.72,
      spindle_temp: 33.1,
      mtbf_hours: 812,
    },
  ];

  const { activeAlerts, newlyDegraded } = collectHealthAlerts(fleet, {
    'EQ-CNC-01': 92,
    'EQ-HYD-04': 5,
    'EQ-CVR-07': 100,
  });

  assert.equal(activeAlerts.length, 2);
  assert.equal(activeAlerts[0].asset_id, 'EQ-HYD-04');
  assert.equal(activeAlerts[1].asset_id, 'EQ-CNC-01');
  assert.equal(newlyDegraded.length, 1);
  assert.equal(newlyDegraded[0].asset_id, 'EQ-CNC-01');
  assert.ok((newlyDegraded[0].healthDelta ?? 0) <= -20);
});
