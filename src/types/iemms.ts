export type ModuleRoute =
  | 'login'
  | 'dashboard'
  | 'equipment-registry'
  | 'work-orders'
  | 'pm-schedules'
  | 'inventory-and-parts'
  | 'organization-and-teams'
  | 'dbms-sql-lab';

export interface AuthUser {
  user_id: number;
  username: string;
  full_name: string;
  role: 'admin' | 'manager' | 'tech' | 'viewer';
  role_title: string;
  skill_level: string;
  assigned_plant: string;
  rfid_uid?: string;
}

export interface AuditLogEntry {
  log_id: number;
  trigger_name: string;
  target_table: string;
  action_type: string;
  record_ref: string;
  old_val: string;
  new_val: string;
  payload: string;
  log_time: string;
}

export interface AudioConfig {
  muted: boolean;
  volume: number; // 0 - 100
  frequency: number; // 120 - 2200 Hz
  waveform: OscillatorType;
}
