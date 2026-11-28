import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { getDb, resetDb, persistDatabase, queryAll, queryOne, verifyPassword, getDbFilePath } from './server/db.ts';

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json());

  // Ensure DB is initialized on startup
  await getDb();

  // --- AUTHENTICATION & TERMINAL ACCESS ---
  app.post('/api/auth/login', async (req, res) => {
    try {
      const db = await getDb();
      const { username, password, rfidUid, workstation } = req.body as {
        username?: string;
        password?: string;
        rfidUid?: string;
        workstation?: string;
      };

      let user: Record<string, unknown> | null = null;
      if (rfidUid) {
        user = queryOne(db, 'SELECT * FROM users WHERE rfid_uid = ? AND is_active = 1', [rfidUid]);
      } else if (username && password) {
        user = queryOne(db, 'SELECT * FROM users WHERE username = ? AND is_active = 1', [username.trim()]);
        if (user && !verifyPassword(password.trim(), String(user.password_hash))) {
          user = null;
        }
      }

      if (!user) {
        db.run(
          `INSERT INTO maintenance_audit_log (trigger_name, target_table, action_type, record_ref, old_val, new_val, payload, log_time)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            'auth_guard',
            'users',
            'AUTH_DENIED',
            rfidUid || username || 'UNKNOWN',
            'TERMINAL_04',
            'REJECTED',
            `Invalid credentials or unrecognized RFID presented at ${workstation || 'Bay 04'}`,
            new Date().toTimeString().slice(0, 8) + '.120',
          ]
        );
        persistDatabase();
        return res.status(401).json({ error: 'AUTHENTICATION_FAILED: Invalid operator credentials or unregistered RFID.' });
      }

      const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
      db.run('UPDATE users SET last_login_at = ?, assigned_plant = ? WHERE user_id = ?', [
        nowStr,
        workstation || String(user.assigned_plant),
        Number(user.user_id),
      ]);
      db.run(
        `INSERT INTO maintenance_audit_log (trigger_name, target_table, action_type, record_ref, old_val, new_val, payload, log_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'auth_session_init',
          'users',
          'AUTH_SUCCESS',
          String(user.username),
          'LOCKED',
          String(user.role).toUpperCase(),
          `Session initialized for ${user.full_name} (${user.role_title}) @ ${workstation || user.assigned_plant}`,
          new Date().toTimeString().slice(0, 8) + '.302',
        ]
      );
      persistDatabase();

      return res.json({
        user: {
          user_id: user.user_id,
          username: user.username,
          full_name: user.full_name,
          role: user.role,
          role_title: user.role_title,
          skill_level: user.skill_level,
          assigned_plant: workstation || user.assigned_plant,
          rfid_uid: user.rfid_uid,
        },
      });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/auth/request-access', async (req, res) => {
    try {
      const db = await getDb();
      const { fullName, employeeId, requestedRole, plant } = req.body as {
        fullName?: string;
        employeeId?: string;
        requestedRole?: string;
        plant?: string;
      };
      if (!fullName || !employeeId) {
        return res.status(400).json({ error: 'Full name and employee ID are required.' });
      }
      db.run(
        `INSERT INTO maintenance_audit_log (trigger_name, target_table, action_type, record_ref, old_val, new_val, payload, log_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'rbac_access_queue',
          'users',
          'ACCESS_REQUEST',
          employeeId,
          'NONE',
          'PENDING_ADMIN',
          `${fullName} requested ${requestedRole || 'tech'} access @ ${plant || 'Plant 01'}`,
          new Date().toTimeString().slice(0, 8) + '.401',
        ]
      );
      persistDatabase();
      return res.json({ ok: true, message: `Access request queued for Admin approval (${employeeId}).` });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // --- GLOBAL SEARCH & METADATA ---
  app.get('/api/meta', async (_req, res) => {
    try {
      const db = await getDb();
      const eqCount = queryOne<{ c: number }>(db, 'SELECT COUNT(*) as c FROM equipment')?.c ?? 0;
      const critWoCount = queryOne<{ c: number }>(
        db,
        `SELECT COUNT(*) as c FROM work_orders WHERE status != 'CLOSED' AND priority IN ('CRITICAL','HIGH')`
      )?.c ?? 0;
      const duePmCount = queryOne<{ c: number }>(
        db,
        `SELECT COUNT(*) as c FROM vw_overdue_maintenance WHERE computed_status IN ('OVERDUE','DUE_SOON')`
      )?.c ?? 0;
      const openWoCount = queryOne<{ c: number }>(
        db,
        `SELECT COUNT(*) as c FROM work_orders WHERE status != 'CLOSED'`
      )?.c ?? 0;
      const schemaCounts = queryAll<{ type: string; c: number }>(
        db,
        `SELECT type, COUNT(*) as c FROM sqlite_master WHERE type IN ('table','view','trigger') AND name NOT LIKE 'sqlite_%' GROUP BY type`
      );
      const dbSizeBytes = fs.existsSync(getDbFilePath()) ? fs.statSync(getDbFilePath()).size : 0;

      return res.json({
        equipmentCount: eqCount,
        criticalWorkOrders: critWoCount,
        openWorkOrders: openWoCount,
        duePmCount,
        schemaCounts,
        dbSizeKb: Math.round((dbSizeBytes / 1024) * 10) / 10,
      });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.get('/api/search', async (req, res) => {
    try {
      const db = await getDb();
      const q = String(req.query.q || '').trim();
      if (!q) {
        return res.json({ equipment: [], workOrders: [], parts: [], schedules: [] });
      }
      const like = `%${q}%`;
      const equipment = queryAll(
        db,
        `SELECT asset_id, equipment_name, model_code, location, status FROM equipment WHERE asset_id LIKE ? OR equipment_name LIKE ? OR location LIKE ? LIMIT 6`,
        [like, like, like]
      );
      const workOrders = queryAll(
        db,
        `SELECT wo_id, wo_number, asset_id, title, status, priority FROM work_orders WHERE wo_number LIKE ? OR title LIKE ? OR asset_id LIKE ? LIMIT 6`,
        [like, like, like]
      );
      const parts = queryAll(
        db,
        `SELECT part_number, description, stock_qty, bin_location FROM parts_inventory WHERE part_number LIKE ? OR description LIKE ? LIMIT 6`,
        [like, like]
      );
      const schedules = queryAll(
        db,
        `SELECT pm_id, schedule_code, task_title, asset_id FROM pm_schedules WHERE schedule_code LIKE ? OR task_title LIKE ? OR asset_id LIKE ? LIMIT 6`,
        [like, like, like]
      );
      return res.json({ equipment, workOrders, parts, schedules });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // --- DASHBOARD ---
  app.get('/api/dashboard', async (_req, res) => {
    try {
      const db = await getDb();
      const equipmentList = queryAll<{ status: string; mtbf_hours: number }>(db, 'SELECT status, mtbf_hours FROM equipment');
      const totalEq = equipmentList.length;
      const operational = equipmentList.filter((e) => e.status === 'OPERATIONAL').length;
      const inMaint = equipmentList.filter((e) => e.status === 'IN_MAINTENANCE').length;
      const fault = equipmentList.filter((e) => e.status === 'CRITICAL_FAULT').length;
      const avgMtbf = totalEq ? Math.round(equipmentList.reduce((acc, e) => acc + Number(e.mtbf_hours), 0) / totalEq) : 0;

      const activeWos = queryAll<{ priority: string }>(db, `SELECT priority FROM work_orders WHERE status != 'CLOSED'`);
      const critHighWos = activeWos.filter((w) => w.priority === 'CRITICAL' || w.priority === 'HIGH').length;
      const routineWos = activeWos.length - critHighWos;

      const lowStock = queryAll(db, 'SELECT * FROM vw_low_stock_parts');
      const totalCost = queryOne<{ total: number; labor: number; parts: number; downtime: number }>(
        db,
        `SELECT ROUND(SUM(actual_cost), 2) as total, ROUND(SUM(labor_cost), 2) as labor, ROUND(SUM(parts_cost), 2) as parts, ROUND(SUM(downtime_hours), 1) as downtime FROM work_orders`
      );

      const overdueSchedules = queryAll(
        db,
        `SELECT * FROM vw_overdue_maintenance WHERE computed_status IN ('OVERDUE', 'DUE_SOON') ORDER BY days_overdue DESC LIMIT 5`
      );
      const recentWorkOrders = queryAll(
        db,
        `SELECT wo.wo_id, wo.wo_number, wo.title, wo.status, wo.priority, wo.created_at, e.asset_id, e.equipment_name, t.full_name as tech_name
         FROM work_orders wo
         JOIN equipment e ON wo.asset_id = e.asset_id
         LEFT JOIN technicians t ON wo.assigned_tech_id = t.tech_id
         ORDER BY wo.wo_id DESC LIMIT 5`
      );
      const deptBudgets = queryAll(db, 'SELECT * FROM vw_dept_maintenance_costs ORDER BY budget_usd DESC LIMIT 4');
      const primaryNode = queryOne(db, `SELECT * FROM telemetry_nodes WHERE node_id = 'P1-SCADA-09'`);
      const technicians = queryAll(db, 'SELECT * FROM technicians');

      return res.json({
        kpis: {
          healthPct: totalEq ? Math.round((operational / totalEq) * 1000) / 10 : 100,
          operational,
          totalEq,
          inMaint,
          fault,
          avgMtbf,
          activeWoCount: activeWos.length,
          critHighWos,
          routineWos,
          lowStockCount: lowStock.length,
          ytdCost: totalCost?.total ?? 28450,
          laborCost: totalCost?.labor ?? 14800,
          partsCost: totalCost?.parts ?? 13600,
          downtimeHours: totalCost?.downtime ?? 42.5,
        },
        overdueSchedules,
        recentWorkOrders,
        deptBudgets,
        lowStock,
        primaryNode,
        technicians,
      });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // --- EQUIPMENT REGISTRY ---
  app.get('/api/equipment', async (req, res) => {
    try {
      const db = await getDb();
      const { search, status, deptId, category, criticality } = req.query as Record<string, string>;

      const where: string[] = [];
      const params: Array<string | number> = [];

      if (search && search.trim()) {
        const like = `%${search.trim()}%`;
        where.push(`(e.asset_id LIKE ? OR e.equipment_name LIKE ? OR e.serial_number LIKE ? OR e.location LIKE ? OR d.department_name LIKE ?)`);
        params.push(like, like, like, like, like);
      }
      if (status && status !== 'ALL') {
        where.push(`e.status = ?`);
        params.push(status);
      }
      if (deptId && deptId !== 'ALL') {
        where.push(`e.dept_id = ?`);
        params.push(Number(deptId));
      }
      if (category && category !== 'ALL') {
        where.push(`e.category = ?`);
        params.push(category);
      }
      if (criticality && criticality !== 'ALL') {
        where.push(`e.criticality = ?`);
        params.push(criticality);
      }

      const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = queryAll(
        db,
        `SELECT e.*, d.department_name,
          COALESCE((SELECT COUNT(*) FROM work_orders wo WHERE wo.asset_id = e.asset_id), 0) AS wo_count,
          COALESCE((SELECT ROUND(SUM(actual_cost), 2) FROM work_orders wo WHERE wo.asset_id = e.asset_id), 0) AS lifetime_cost,
          (SELECT wo.wo_number FROM work_orders wo WHERE wo.asset_id = e.asset_id AND wo.status != 'CLOSED' ORDER BY wo.wo_id DESC LIMIT 1) AS active_wo_number,
          (SELECT t.full_name || ' (' || t.skill_grade || ')' FROM work_orders wo JOIN technicians t ON wo.assigned_tech_id = t.tech_id WHERE wo.asset_id = e.asset_id AND wo.status != 'CLOSED' ORDER BY wo.wo_id DESC LIMIT 1) AS active_tech_name,
          (SELECT pm.next_due FROM pm_schedules pm WHERE pm.asset_id = e.asset_id ORDER BY pm.next_due ASC LIMIT 1) AS next_pm_date
         FROM equipment e
         JOIN departments d ON e.dept_id = d.dept_id
         ${whereClause}
         ORDER BY e.asset_id ASC`,
        params
      );

      const allEq = queryAll<{ status: string; mtbf_hours: number }>(db, 'SELECT status, mtbf_hours FROM equipment');
      const departments = queryAll(db, 'SELECT dept_id, department_name FROM departments ORDER BY dept_id');
      const recentLogs = queryAll(
        db,
        `SELECT wo.wo_number, wo.asset_id, wo.title, wo.status, wo.notes, wo.created_at, t.full_name as tech_name
         FROM work_orders wo
         LEFT JOIN technicians t ON wo.assigned_tech_id = t.tech_id
         ORDER BY wo.wo_id DESC LIMIT 4`
      );

      return res.json({
        equipment: rows,
        departments,
        recentLogs,
        counts: {
          total: allEq.length,
          operational: allEq.filter((x) => x.status === 'OPERATIONAL').length,
          inMaintenance: allEq.filter((x) => x.status === 'IN_MAINTENANCE').length,
          criticalFault: allEq.filter((x) => x.status === 'CRITICAL_FAULT').length,
          decommissioned: allEq.filter((x) => x.status === 'DECOMMISSIONED').length,
          avgMtbf: allEq.length ? Math.round(allEq.reduce((a, b) => a + Number(b.mtbf_hours), 0) / allEq.length) : 0,
        },
      });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/equipment', async (req, res) => {
    try {
      const db = await getDb();
      const {
        asset_id,
        equipment_name,
        model_code,
        serial_number,
        category,
        criticality,
        dept_id,
        location,
        power_rating,
        axis_spec,
        vendor_name,
      } = req.body as Record<string, string | number>;

      if (!asset_id || !equipment_name || !serial_number || !dept_id) {
        return res.status(400).json({ error: 'Asset ID, Equipment Name, Serial Number, and Department FK are required.' });
      }

      db.run(
        `INSERT INTO equipment (asset_id, equipment_name, model_code, serial_number, category, criticality, dept_id, location, status, run_hours, mtbf_hours, power_rating, axis_spec, vendor_name, vendor_rating, warranty_expiry, install_date, vibration_rms, spindle_temp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPERATIONAL', 0, 550, ?, ?, ?, 4.7, 'Nov 28, 2027 (Active)', '2025-05-25', 0.85, 36.2)`,
        [
          String(asset_id).toUpperCase(),
          String(equipment_name),
          String(model_code || 'STD-IND-01'),
          String(serial_number),
          String(category || '5-Axis Milling'),
          String(criticality || 'TIER-2 STANDARD'),
          Number(dept_id),
          String(location || 'Shop Floor A'),
          String(power_rating || '15.0 kW'),
          String(axis_spec || 'Standard Spec'),
          String(vendor_name || 'OEM Direct'),
        ]
      );
      db.run(
        `INSERT INTO maintenance_audit_log (trigger_name, target_table, action_type, record_ref, old_val, new_val, payload, log_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'trg_equipment_register',
          'equipment',
          'ASSET_REGISTERED',
          String(asset_id).toUpperCase(),
          'NONE',
          'OPERATIONAL',
          `3NF Asset ${equipment_name} linked to dept_id=${dept_id}`,
          new Date().toTimeString().slice(0, 8) + '.204',
        ]
      );
      persistDatabase();
      return res.json({ ok: true, asset_id: String(asset_id).toUpperCase() });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  app.patch('/api/equipment/:assetId/status', async (req, res) => {
    try {
      const db = await getDb();
      const { assetId } = req.params;
      const { status } = req.body as { status: string };
      db.run('UPDATE equipment SET status = ? WHERE asset_id = ?', [status, assetId]);
      persistDatabase();
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  // --- LIVE EQUIPMENT CONDITION HEALTH MONITOR & SENSOR ALERTS ---
  app.get('/api/health/monitor', async (_req, res) => {
    try {
      const db = await getDb();
      const fleet = queryAll(
        db,
        `SELECT e.asset_id, e.equipment_name, e.model_code, e.location, d.department_name,
                e.status, e.vibration_rms, e.spindle_temp, e.mtbf_hours
         FROM equipment e
         JOIN departments d ON e.dept_id = d.dept_id
         ORDER BY e.asset_id ASC`
      );
      return res.json({ fleet, checkedAt: new Date().toISOString() });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/equipment/:assetId/telemetry', async (req, res) => {
    try {
      const db = await getDb();
      const { assetId } = req.params;
      const eq = queryOne<Record<string, unknown>>(db, 'SELECT * FROM equipment WHERE asset_id = ?', [assetId]);
      if (!eq) return res.status(404).json({ error: 'Equipment not found.' });

      const { mode, vibration_rms, spindle_temp } = req.body as {
        mode?: 'degrade' | 'critical' | 'recover';
        vibration_rms?: number;
        spindle_temp?: number;
      };

      let nextVib = Number(eq.vibration_rms || 1.2);
      let nextTemp = Number(eq.spindle_temp || 38.6);
      let nextStatus = String(eq.status);
      let actionType = 'TELEMETRY_UPDATE';
      let detail = '';

      if (mode === 'degrade') {
        nextVib = Math.min(4.9, Math.round((Math.max(nextVib, 1.8) + 1.15) * 100) / 100);
        nextTemp = Math.min(89.0, Math.round((Math.max(nextTemp, 48.0) + 19.5) * 10) / 10);
        if (nextVib >= 3.6 || nextTemp >= 78) {
          nextStatus = 'CRITICAL_FAULT';
          actionType = 'HEALTH_CRITICAL';
        } else {
          actionType = 'HEALTH_WARNING';
        }
        detail = `Condition health drop detected: vib=${nextVib} mm/s RMS, temp=${nextTemp}°C`;
      } else if (mode === 'critical') {
        nextVib = 4.45;
        nextTemp = 82.4;
        nextStatus = 'CRITICAL_FAULT';
        actionType = 'HEALTH_CRITICAL';
        detail = `Critical SCADA anomaly on ${assetId}: vib=4.45 mm/s RMS, temp=82.4°C`;
      } else if (mode === 'recover') {
        nextVib = 0.92;
        nextTemp = 37.8;
        nextStatus = 'OPERATIONAL';
        actionType = 'HEALTH_RECOVERED';
        detail = `Equipment ${assetId} stabilized: vib=0.92 mm/s RMS, temp=37.8°C (OPERATIONAL)`;
      } else {
        if (vibration_rms !== undefined) nextVib = Number(vibration_rms);
        if (spindle_temp !== undefined) nextTemp = Number(spindle_temp);
        if (nextVib >= 3.6 || nextTemp >= 78) {
          nextStatus = 'CRITICAL_FAULT';
          actionType = 'HEALTH_CRITICAL';
        } else if (nextVib > 2.2 || nextTemp >= 65) {
          actionType = 'HEALTH_WARNING';
        }
        detail = `Telemetry updated: vib=${nextVib} mm/s RMS, temp=${nextTemp}°C`;
      }

      db.run('UPDATE equipment SET vibration_rms = ?, spindle_temp = ?, status = ? WHERE asset_id = ?', [
        nextVib,
        nextTemp,
        nextStatus,
        assetId,
      ]);

      db.run(
        `INSERT INTO maintenance_audit_log (trigger_name, target_table, action_type, record_ref, old_val, new_val, payload, log_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'scada_health_watchdog',
          'equipment',
          actionType,
          assetId,
          `vib=${Number(eq.vibration_rms).toFixed(2)}, temp=${Number(eq.spindle_temp).toFixed(1)}`,
          `vib=${nextVib.toFixed(2)}, temp=${nextTemp.toFixed(1)}`,
          detail,
          new Date().toTimeString().slice(0, 8) + '.601',
        ]
      );

      persistDatabase();
      const updated = queryOne(
        db,
        `SELECT e.asset_id, e.equipment_name, e.model_code, e.location, d.department_name,
                e.status, e.vibration_rms, e.spindle_temp, e.mtbf_hours
         FROM equipment e JOIN departments d ON e.dept_id = d.dept_id WHERE e.asset_id = ?`,
        [assetId]
      );
      return res.json({ ok: true, equipment: updated });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  // --- WORK ORDERS & EXECUTION ---
  app.get('/api/work-orders', async (_req, res) => {
    try {
      const db = await getDb();
      const workOrders = queryAll(
        db,
        `SELECT wo.*, e.equipment_name, e.model_code, e.location, e.status as equipment_status,
          t.full_name as tech_name, t.emp_code, t.skill_grade, t.specialty, t.hourly_rate
         FROM work_orders wo
         JOIN equipment e ON wo.asset_id = e.asset_id
         LEFT JOIN technicians t ON wo.assigned_tech_id = t.tech_id
         ORDER BY wo.wo_id DESC`
      );
      const partsByWo = queryAll(
        db,
        `SELECT wop.*, p.description, p.spec_detail, p.bin_location, p.unit_price, p.stock_qty
         FROM work_order_parts wop
         JOIN parts_inventory p ON wop.part_number = p.part_number
         ORDER BY wop.wop_id ASC`
      );
      const catalogParts = queryAll(db, 'SELECT * FROM parts_inventory ORDER BY part_number');
      const equipment = queryAll(db, 'SELECT asset_id, equipment_name, location FROM equipment ORDER BY asset_id');
      const technicians = queryAll(db, 'SELECT tech_id, emp_code, full_name, skill_grade, hourly_rate FROM technicians ORDER BY tech_id');

      return res.json({ workOrders, partsByWo, catalogParts, equipment, technicians });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/work-orders', async (req, res) => {
    try {
      const db = await getDb();
      const { asset_id, title, description, priority, wo_type, assigned_tech_id } = req.body as {
        asset_id: string;
        title: string;
        description?: string;
        priority?: string;
        wo_type?: string;
        assigned_tech_id?: number;
      };
      if (!asset_id || !title) {
        return res.status(400).json({ error: 'asset_id and title are required.' });
      }
      const nextNum = (queryOne<{ m: number }>(db, 'SELECT COALESCE(MAX(wo_id), 89) + 1 as m FROM work_orders')?.m ?? 90) + 89;
      const woNumber = `WO-2025-${String(nextNum).padStart(3, '0')}`;
      const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
      const prio = priority || 'HIGH';

      db.run(
        `INSERT INTO work_orders (wo_number, asset_id, assigned_tech_id, title, description, wo_type, status, priority, labor_hours, downtime_hours, labor_cost, parts_cost, actual_cost, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'IN_PROGRESS', ?, 1.0, 0.5, 45.0, 0.0, 45.0, ?, ?)`,
        [
          woNumber,
          asset_id,
          assigned_tech_id || 1,
          title,
          description || `Dispatched corrective workflow for ${asset_id}`,
          wo_type || 'CORRECTIVE',
          prio,
          `Initial diagnostic dispatch created for ${title}.`,
          nowStr,
        ]
      );
      if (prio === 'CRITICAL' || prio === 'HIGH') {
        db.run(`UPDATE equipment SET status = 'IN_MAINTENANCE' WHERE asset_id = ?`, [asset_id]);
      }
      persistDatabase();
      const created = queryOne(db, 'SELECT * FROM work_orders WHERE wo_number = ?', [woNumber]);
      return res.json({ ok: true, workOrder: created });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  app.patch('/api/work-orders/:woId', async (req, res) => {
    try {
      const db = await getDb();
      const woId = Number(req.params.woId);
      const existing = queryOne<Record<string, unknown>>(
        db,
        `SELECT wo.*, COALESCE(t.hourly_rate, 45.0) as hourly_rate FROM work_orders wo LEFT JOIN technicians t ON wo.assigned_tech_id = t.tech_id WHERE wo.wo_id = ?`,
        [woId]
      );
      if (!existing) {
        return res.status(404).json({ error: 'Work order not found.' });
      }

      const {
        labor_hours,
        downtime_hours,
        notes,
        status,
        checklist_torque,
        checklist_bleed,
        checklist_loto,
      } = req.body as Record<string, unknown>;

      const newLaborHours = labor_hours !== undefined ? Number(labor_hours) : Number(existing.labor_hours);
      const newDowntime = downtime_hours !== undefined ? Number(downtime_hours) : Number(existing.downtime_hours);
      const rate = Number(existing.hourly_rate || 45);
      const newLaborCost = Math.round(newLaborHours * rate * 100) / 100;
      const partsCost = Number(existing.parts_cost || 0);
      const newTotal = Math.round((newLaborCost + partsCost) * 100) / 100;
      const newStatus = status ? String(status) : String(existing.status);
      const closedAt = newStatus === 'CLOSED' ? new Date().toISOString().replace('T', ' ').slice(0, 19) : existing.closed_at;

      db.run(
        `UPDATE work_orders
         SET labor_hours = ?, downtime_hours = ?, labor_cost = ?, actual_cost = ?, notes = ?, status = ?,
             checklist_torque = ?, checklist_bleed = ?, checklist_loto = ?, closed_at = ?
         WHERE wo_id = ?`,
        [
          newLaborHours,
          newDowntime,
          newLaborCost,
          newTotal,
          notes !== undefined ? String(notes) : String(existing.notes),
          newStatus,
          checklist_torque !== undefined ? Number(checklist_torque) : Number(existing.checklist_torque),
          checklist_bleed !== undefined ? Number(checklist_bleed) : Number(existing.checklist_bleed),
          checklist_loto !== undefined ? Number(checklist_loto) : Number(existing.checklist_loto),
          closedAt ? String(closedAt) : null,
          woId,
        ]
      );

      if (newStatus === 'CLOSED') {
        db.run(`UPDATE equipment SET status = 'OPERATIONAL', vibration_rms = 0.92 WHERE asset_id = ?`, [
          String(existing.asset_id),
        ]);
      }

      persistDatabase();
      const updated = queryOne(db, 'SELECT * FROM work_orders WHERE wo_id = ?', [woId]);
      return res.json({ ok: true, workOrder: updated });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  app.post('/api/work-orders/:woId/parts', async (req, res) => {
    try {
      const db = await getDb();
      const woId = Number(req.params.woId);
      const { part_number, quantity_used, issued_by } = req.body as {
        part_number: string;
        quantity_used: number;
        issued_by?: string;
      };
      const qty = Number(quantity_used);
      if (!part_number || !qty || qty <= 0) {
        return res.status(400).json({ error: 'Valid part_number and quantity > 0 are required.' });
      }
      const part = queryOne<{ unit_price: number; stock_qty: number }>(
        db,
        'SELECT unit_price, stock_qty FROM parts_inventory WHERE part_number = ?',
        [part_number]
      );
      if (!part) {
        return res.status(404).json({ error: 'Part not found.' });
      }
      const lineTotal = Math.round(qty * Number(part.unit_price) * 100) / 100;
      const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);

      db.run(
        `INSERT INTO work_order_parts (wo_id, part_number, quantity_used, line_total, issued_by, issued_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [woId, part_number, qty, lineTotal, issued_by || 'EMP-402 (Sharma)', nowStr]
      );
      persistDatabase();
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  app.delete('/api/work-orders/:woId/parts/:wopId', async (req, res) => {
    try {
      const db = await getDb();
      const woId = Number(req.params.woId);
      const wopId = Number(req.params.wopId);
      const line = queryOne<{ part_number: string; quantity_used: number }>(
        db,
        'SELECT part_number, quantity_used FROM work_order_parts WHERE wop_id = ? AND wo_id = ?',
        [wopId, woId]
      );
      if (!line) {
        return res.status(404).json({ error: 'Allocated part line not found.' });
      }
      db.run('BEGIN TRANSACTION;');
      db.run('UPDATE parts_inventory SET stock_qty = stock_qty + ? WHERE part_number = ?', [
        line.quantity_used,
        line.part_number,
      ]);
      db.run('DELETE FROM work_order_parts WHERE wop_id = ?', [wopId]);
      db.run(
        `UPDATE work_orders
         SET parts_cost = COALESCE((SELECT SUM(line_total) FROM work_order_parts WHERE wo_id = ?), 0),
             actual_cost = labor_cost + COALESCE((SELECT SUM(line_total) FROM work_order_parts WHERE wo_id = ?), 0)
         WHERE wo_id = ?`,
        [woId, woId, woId]
      );
      db.run(
        `INSERT INTO maintenance_audit_log (trigger_name, target_table, action_type, record_ref, old_val, new_val, payload, log_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'trg_wo_parts_return',
          'work_order_parts',
          'PART_RETURNED',
          line.part_number,
          `issued=${line.quantity_used}`,
          'RETURNED_TO_BIN',
          `Returned ${line.quantity_used}x ${line.part_number} from WO #${woId}`,
          new Date().toTimeString().slice(0, 8) + '.190',
        ]
      );
      db.run('COMMIT;');
      persistDatabase();
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  // --- PM SCHEDULES ---
  app.get('/api/pm-schedules', async (_req, res) => {
    try {
      const db = await getDb();
      const schedules = queryAll(
        db,
        `SELECT v.*, s.spec_meta, s.cadence_label, s.is_paused, s.last_wo_code, s.assigned_tech_id, t.emp_code, t.initials, t.skill_grade
         FROM vw_overdue_maintenance v
         JOIN pm_schedules s ON v.pm_id = s.pm_id
         LEFT JOIN technicians t ON s.assigned_tech_id = t.tech_id
         ORDER BY
           CASE v.computed_status WHEN 'OVERDUE' THEN 1 WHEN 'DUE_SOON' THEN 2 WHEN 'SCHEDULED' THEN 3 ELSE 4 END,
           v.next_due ASC`
      );
      const equipment = queryAll(db, 'SELECT asset_id, equipment_name FROM equipment ORDER BY asset_id');
      const technicians = queryAll(db, 'SELECT tech_id, emp_code, full_name FROM technicians ORDER BY tech_id');
      return res.json({ schedules, equipment, technicians });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/pm-schedules', async (req, res) => {
    try {
      const db = await getDb();
      const { asset_id, task_title, spec_meta, cadence_days, next_due, priority, assigned_tech_id } = req.body as {
        asset_id: string;
        task_title: string;
        spec_meta?: string;
        cadence_days: number;
        next_due: string;
        priority?: string;
        assigned_tech_id?: number | null;
      };
      if (!asset_id || !task_title || !cadence_days || !next_due) {
        return res.status(400).json({ error: 'Asset, task title, cadence days, and next due date are required.' });
      }
      const nextNum = (queryOne<{ c: number }>(db, 'SELECT COUNT(*) + 45 as c FROM pm_schedules')?.c ?? 45);
      const code = `SCH-${String(nextNum).padStart(3, '0')}`;
      const label =
        cadence_days <= 14
          ? 'Bi-weekly Cadence'
          : cadence_days <= 30
            ? 'Monthly Cadence'
            : cadence_days <= 60
              ? 'Bi-monthly Cadence'
              : 'Quarterly PM';
      db.run(
        `INSERT INTO pm_schedules (schedule_code, asset_id, task_title, spec_meta, cadence_days, cadence_label, last_service, next_due, priority, assigned_tech_id, is_paused, last_wo_code)
         VALUES (?, ?, ?, ?, ?, ?, '2025-05-25', ?, ?, ?, 0, 'NEW [SEEDED]')`,
        [
          code,
          asset_id,
          task_title,
          spec_meta || 'STD INSPECTION • ISO SPEC',
          Number(cadence_days),
          label,
          next_due,
          priority || 'P2 - HIGH',
          assigned_tech_id || null,
        ]
      );
      persistDatabase();
      return res.json({ ok: true, schedule_code: code });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  app.post('/api/pm-schedules/:pmId/generate-wo', async (req, res) => {
    try {
      const db = await getDb();
      const pmId = Number(req.params.pmId);
      const sch = queryOne<Record<string, unknown>>(db, 'SELECT * FROM pm_schedules WHERE pm_id = ?', [pmId]);
      if (!sch) {
        return res.status(404).json({ error: 'PM schedule not found.' });
      }
      const nextNum = (queryOne<{ m: number }>(db, 'SELECT COALESCE(MAX(wo_id), 89) + 1 as m FROM work_orders')?.m ?? 90) + 95;
      const woNumber = `WO-2025-${String(nextNum).padStart(3, '0')}`;
      const prio = String(sch.priority).includes('P1') ? 'CRITICAL' : String(sch.priority).includes('P2') ? 'HIGH' : 'MEDIUM';

      db.run('BEGIN TRANSACTION;');
      db.run(
        `INSERT INTO work_orders (wo_number, asset_id, assigned_tech_id, title, description, wo_type, status, priority, labor_hours, downtime_hours, labor_cost, parts_cost, actual_cost, notes, created_at)
         VALUES (?, ?, ?, ?, ?, 'PREVENTIVE', 'OPEN', ?, 2.0, 1.0, 90.0, 0.0, 90.0, ?, datetime('now'))`,
        [
          woNumber,
          String(sch.asset_id),
          sch.assigned_tech_id ? Number(sch.assigned_tech_id) : 1,
          `[PM ${sch.schedule_code}] ${sch.task_title}`,
          `Automated PM generation from ${sch.schedule_code} (${sch.spec_meta})`,
          prio,
          `Auto-generated from ${sch.schedule_code} atomic transaction.`,
        ]
      );
      db.run(
        `UPDATE pm_schedules
         SET next_due = date(next_due, '+' || cadence_days || ' days'),
             last_service = '2025-05-25',
             last_wo_code = ?
         WHERE pm_id = ?`,
        [`${woNumber} [OPEN]`, pmId]
      );
      db.run('COMMIT;');
      persistDatabase();
      return res.json({ ok: true, woNumber });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  app.post('/api/pm-schedules/batch-automate', async (_req, res) => {
    try {
      const db = await getDb();
      const overdue = queryAll<Record<string, unknown>>(
        db,
        `SELECT * FROM vw_overdue_maintenance WHERE computed_status = 'OVERDUE'`
      );
      const generated: string[] = [];
      db.run('BEGIN TRANSACTION;');
      for (const sch of overdue) {
        const nextNum = (queryOne<{ m: number }>(db, 'SELECT COALESCE(MAX(wo_id), 89) + 1 as m FROM work_orders')?.m ?? 90) + 95;
        const woNumber = `WO-2025-${String(nextNum).padStart(3, '0')}`;
        db.run(
          `INSERT INTO work_orders (wo_number, asset_id, assigned_tech_id, title, description, wo_type, status, priority, labor_hours, downtime_hours, labor_cost, parts_cost, actual_cost, notes, created_at)
           VALUES (?, ?, 1, ?, 'Batch PM Automation Sweep', 'PREVENTIVE', 'OPEN', 'CRITICAL', 2.0, 1.0, 90.0, 0.0, 90.0, 'Batch scheduled automation', datetime('now'))`,
          [woNumber, String(sch.asset_id), `[PM ${sch.schedule_code}] ${sch.task_title}`]
        );
        db.run(
          `UPDATE pm_schedules SET next_due = date(next_due, '+' || cadence_days || ' days'), last_service = '2025-05-25', last_wo_code = ? WHERE pm_id = ?`,
          [`${woNumber} [OPEN]`, Number(sch.pm_id)]
        );
        generated.push(woNumber);
      }
      db.run('COMMIT;');
      persistDatabase();
      return res.json({ ok: true, count: generated.length, generated });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  app.patch('/api/pm-schedules/:pmId', async (req, res) => {
    try {
      const db = await getDb();
      const pmId = Number(req.params.pmId);
      const { is_paused, assigned_tech_id, cadence_days, next_due, priority } = req.body as Record<string, unknown>;
      const cur = queryOne<Record<string, unknown>>(db, 'SELECT * FROM pm_schedules WHERE pm_id = ?', [pmId]);
      if (!cur) return res.status(404).json({ error: 'Schedule not found.' });

      db.run(
        `UPDATE pm_schedules SET is_paused = ?, assigned_tech_id = ?, cadence_days = ?, next_due = ?, priority = ? WHERE pm_id = ?`,
        [
          is_paused !== undefined ? Number(is_paused) : Number(cur.is_paused),
          assigned_tech_id !== undefined ? (assigned_tech_id ? Number(assigned_tech_id) : null) : (cur.assigned_tech_id as number | null),
          cadence_days !== undefined ? Number(cadence_days) : Number(cur.cadence_days),
          next_due !== undefined ? String(next_due) : String(cur.next_due),
          priority !== undefined ? String(priority) : String(cur.priority),
          pmId,
        ]
      );
      persistDatabase();
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  // --- INVENTORY & PARTS ---
  app.get('/api/parts', async (_req, res) => {
    try {
      const db = await getDb();
      const parts = queryAll(db, 'SELECT * FROM parts_inventory ORDER BY stock_qty ASC, part_number ASC');
      const lowStock = queryAll(db, 'SELECT * FROM vw_low_stock_parts');
      return res.json({ parts, lowStock });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/parts', async (req, res) => {
    try {
      const db = await getDb();
      const { part_number, description, spec_detail, supplier, bin_location, stock_qty, reorder_level, unit_price, unit_label } =
        req.body as Record<string, string | number>;
      if (!part_number || !description) {
        return res.status(400).json({ error: 'part_number and description are required.' });
      }
      db.run(
        `INSERT INTO parts_inventory (part_number, description, spec_detail, supplier, bin_location, stock_qty, reorder_level, unit_price, unit_label)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(part_number).toUpperCase(),
          String(description),
          String(spec_detail || 'OEM Spec'),
          String(supplier || 'SKF Precision GmbH'),
          String(bin_location || 'Bin A1'),
          Number(stock_qty || 10),
          Number(reorder_level || 4),
          Number(unit_price || 50.0),
          String(unit_label || 'Units'),
        ]
      );
      persistDatabase();
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  app.post('/api/parts/:partNumber/restock', async (req, res) => {
    try {
      const db = await getDb();
      const { partNumber } = req.params;
      const qty = Number((req.body as { qty?: number }).qty || 10);
      const existing = queryOne<{ stock_qty: number }>(db, 'SELECT stock_qty FROM parts_inventory WHERE part_number = ?', [partNumber]);
      if (!existing) return res.status(404).json({ error: 'Part not found.' });

      db.run('UPDATE parts_inventory SET stock_qty = stock_qty + ? WHERE part_number = ?', [qty, partNumber]);
      db.run(
        `INSERT INTO maintenance_audit_log (trigger_name, target_table, action_type, record_ref, old_val, new_val, payload, log_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'po_restock_commit',
          'parts_inventory',
          'RESTOCK_RECEIVED',
          partNumber,
          `stock_qty = ${existing.stock_qty}`,
          `stock_qty = ${existing.stock_qty + qty}`,
          `PO Requisition fulfilled: +${qty} units into inventory`,
          new Date().toTimeString().slice(0, 8) + '.512',
        ]
      );
      persistDatabase();
      return res.json({ ok: true, newQty: existing.stock_qty + qty });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  // --- ORGANIZATION & TEAMS ---
  app.get('/api/organization', async (_req, res) => {
    try {
      const db = await getDb();
      const departments = queryAll(db, 'SELECT * FROM vw_dept_maintenance_costs ORDER BY dept_id');
      const technicians = queryAll(
        db,
        `SELECT t.*, d.department_name FROM technicians t JOIN departments d ON t.dept_id = d.dept_id ORDER BY t.tech_id`
      );
      const users = queryAll(
        db,
        `SELECT user_id, username, full_name, role, role_title, skill_level, rfid_uid, assigned_plant, is_active, last_login_at FROM users ORDER BY user_id`
      );
      return res.json({ departments, technicians, users });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/organization/technicians', async (req, res) => {
    try {
      const db = await getDb();
      const { emp_code, full_name, specialty, skill_grade, hourly_rate, shift, dept_id } = req.body as Record<
        string,
        string | number
      >;
      if (!emp_code || !full_name || !dept_id) {
        return res.status(400).json({ error: 'Employee code, full name, and department are required.' });
      }
      const initials = String(full_name)
        .split(' ')
        .map((p) => p[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
      db.run(
        `INSERT INTO technicians (emp_code, full_name, initials, specialty, skill_grade, hourly_rate, shift, dept_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'AVAILABLE')`,
        [
          String(emp_code).toUpperCase(),
          String(full_name),
          initials,
          String(specialty || 'General Plant Maintenance'),
          String(skill_grade || 'Level 3'),
          Number(hourly_rate || 45),
          String(shift || 'Shift A (06:00 - 14:00)'),
          Number(dept_id),
        ]
      );
      persistDatabase();
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({ error: String(err) });
    }
  });

  // --- DBMS SQL LAB & AUDIT STREAM ---
  app.get('/api/sql/schema', async (_req, res) => {
    try {
      const db = await getDb();
      const objects = queryAll(
        db,
        `SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name`
      );
      return res.json({ objects });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/sql/execute', async (req, res) => {
    try {
      const db = await getDb();
      const { sql, explain } = req.body as { sql?: string; explain?: boolean };
      if (!sql || !sql.trim()) {
        return res.status(400).json({ error: 'SQL query cannot be empty.' });
      }
      const queryToRun = explain ? `EXPLAIN QUERY PLAN ${sql.trim()}` : sql.trim();
      const t0 = performance.now();
      const results = db.exec(queryToRun);
      const elapsed = Math.max(0.18, Math.round((performance.now() - t0) * 100) / 100);

      // Persist if query mutated data
      if (!explain && !/^\s*select\b/i.test(queryToRun) && !/^\s*with\b/i.test(queryToRun) && !/^\s*pragma\b/i.test(queryToRun)) {
        persistDatabase();
      }

      // Inspect plan for scan descriptor
      let scanDesc = explain ? 'Scan: B-Tree Diagnostic Trace Complete' : 'Scan: COVERING INDEX / SQLite 3.45 Engine';
      if (!explain && /^\s*(select|with)\b/i.test(sql.trim())) {
        try {
          const plan = db.exec(`EXPLAIN QUERY PLAN ${sql.trim()}`);
          if (plan.length && plan[0].values.length) {
            const details = plan[0].values.map((r) => String(r[r.length - 1])).join(' · ');
            scanDesc = `Scan: ${details.slice(0, 72)}${details.length > 72 ? '...' : ''}`;
          }
        } catch {
          // ignore explain errors on multi-statement queries
        }
      }

      const first = results[0] || { columns: ['status'], values: [['Statement executed (0 result rows returned)']] };
      const auditLogs = queryAll(db, 'SELECT * FROM maintenance_audit_log ORDER BY log_id DESC LIMIT 50');

      return res.json({
        columns: first.columns,
        rows: first.values,
        timeMs: elapsed,
        scan: scanDesc,
        auditLogs,
      });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message || String(err) });
    }
  });

  app.get('/api/sql/audit', async (_req, res) => {
    try {
      const db = await getDb();
      const logs = queryAll(db, 'SELECT * FROM maintenance_audit_log ORDER BY log_id DESC LIMIT 50');
      return res.json({ logs });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.delete('/api/sql/audit', async (_req, res) => {
    try {
      const db = await getDb();
      db.run('DELETE FROM maintenance_audit_log');
      persistDatabase();
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.get('/api/sql/download', async (_req, res) => {
    try {
      await getDb();
      persistDatabase();
      return res.download(getDbFilePath(), 'iemms.db');
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/sql/reset', async (_req, res) => {
    try {
      await resetDb();
      return res.json({ ok: true, message: 'iemms.db reset to clean 3NF demo seed.' });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // --- VITE / STATIC SERVING ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IEMMS Server running at http://localhost:${PORT}`);
  });
}

startServer();
