import React, { useEffect, useState } from 'react';
import type { AudioConfig, AuthUser, ModuleRoute } from '../types/iemms';
import { audioSynth } from '../utils/audioSynth';

interface WorkstationLoginProps {
  audioConfig: AudioConfig;
  onChangeAudioConfig: (next: AudioConfig) => void;
  onOpenTuner: () => void;
  onLoginSuccess: (user: AuthUser, targetRoute?: ModuleRoute) => void;
  onQuickJump: (route: ModuleRoute) => void;
}

const BADGE_PROFILES = [
  {
    username: 'tech',
    workstation: 'Plant 02 - Assembly & Robotics',
    name: 'Raj Sharma',
    roleTitle: 'Lead Tech',
    uid: 'UID: 9A-4F-E2',
    rfid: '9A-4F-E2',
    color: 'text-secondary border-secondary',
  },
  {
    username: 'manager',
    workstation: 'Plant 01 - Heavy Machining (Shop Floor B)',
    name: 'Sarah Ahmed',
    roleTitle: 'Plant Mgr',
    uid: 'UID: B1-3C-78',
    rfid: 'B1-3C-78',
    color: 'text-primary-container border-primary-container',
  },
  {
    username: 'admin',
    workstation: 'Plant 01 - Heavy Machining (Shop Floor B)',
    name: 'A. Kowalski',
    roleTitle: 'Chief Control',
    uid: 'UID: FF-01-A9',
    rfid: 'FF-01-A9',
    color: 'text-tertiary border-tertiary',
  },
  {
    username: 'viewer',
    workstation: 'Plant 01 - Heavy Machining (Shop Floor B)',
    name: 'Safety Auditor',
    roleTitle: 'Inspection',
    uid: 'UID: 44-7C-10',
    rfid: '44-7C-10',
    color: 'text-outline border-outline',
  },
];

export const WorkstationLogin: React.FC<WorkstationLoginProps> = ({
  audioConfig,
  onChangeAudioConfig,
  onOpenTuner,
  onLoginSuccess,
  onQuickJump,
}) => {
  const [username, setUsername] = useState('raj.sharma');
  const [password, setPassword] = useState('manager123');
  const [workstation, setWorkstation] = useState('Plant 01 - Heavy Machining (Shop Floor B)');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberShift, setRememberShift] = useState(true);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState<{ type: 'error' | 'info' | 'success'; msg: string } | null>(null);

  // RFID Modal state
  const [rfidOpen, setRfidOpen] = useState(false);
  const [rfidStage, setRfidStage] = useState<'idle' | 'scanning' | 'granted' | 'denied'>('idle');
  const [rfidHeadline, setRfidHeadline] = useState('Tap Badge to Sensor');
  const [rfidSubtext, setRfidSubtext] = useState('Hold certified operator badge or physical keyfob against terminal target.');
  const [rfidProgress, setRfidProgress] = useState(0);
  const [wavePulse, setWavePulse] = useState<'idle' | 'active' | 'success' | 'error'>('idle');

  // Request Access modal
  const [reqOpen, setReqOpen] = useState(false);
  const [reqName, setReqName] = useState('');
  const [reqEmpId, setReqEmpId] = useState('');
  const [reqRole, setReqRole] = useState('tech');

  useEffect(() => {
    if (!rfidOpen && !reqOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRfidOpen(false);
        setReqOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rfidOpen, reqOpen]);

  const fillCredentials = (u: string, p: string, ws: string) => {
    setUsername(u);
    setPassword(p);
    setWorkstation(ws);
    setAlert(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setAlert({ type: 'error', msg: 'AUTHENTICATION_FAILED: Operator ID and security passphrase are required.' });
      audioSynth.playAccessDeniedBuzz(audioConfig);
      return;
    }
    setLoading(true);
    setAlert(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, workstation }),
      });
      const data = await res.json();
      if (!res.ok) {
        audioSynth.playAccessDeniedBuzz(audioConfig);
        setAlert({ type: 'error', msg: data.error || 'Authentication failed.' });
        setLoading(false);
        return;
      }
      audioSynth.playAccessGrantedChime(audioConfig);
      setAlert({
        type: 'success',
        msg: `AUTH_GRANTED: Session initialized for ${data.user.full_name} (${data.user.role_title}). Launching plant dashboard...`,
      });
      setTimeout(() => {
        onLoginSuccess(data.user, 'dashboard');
      }, 550);
    } catch {
      setAlert({ type: 'error', msg: 'Network error connecting to workstation authentication service.' });
      setLoading(false);
    }
  };

  const openRfid = () => {
    setRfidStage('idle');
    setRfidHeadline('Tap Badge to Sensor');
    setRfidSubtext('Hold certified operator badge or physical keyfob against terminal target.');
    setRfidProgress(0);
    setWavePulse('idle');
    setRfidOpen(true);
    audioSynth.playArmingChirp(audioConfig);
    setWavePulse('active');
    setTimeout(() => setWavePulse('idle'), 300);
  };

  const simulateBadge = (profile: (typeof BADGE_PROFILES)[number]) => {
    audioSynth.playScanCardTone(audioConfig);
    setRfidStage('scanning');
    setRfidHeadline(`Card Detected: ${profile.uid}`);
    setRfidSubtext('Reading cryptographic ISO 14443A signature & token...');
    setRfidProgress(45);
    setWavePulse('active');

    setTimeout(() => {
      audioSynth.playProcessingTick(audioConfig);
      setRfidProgress(85);
      setRfidSubtext(`Authorizing credentials for ${profile.name} (${profile.roleTitle})...`);
    }, 320);

    setTimeout(async () => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rfidUid: profile.rfid, workstation: profile.workstation }),
        });
        const data = await res.json();
        if (res.ok && data.user) {
          audioSynth.playAccessGrantedChime(audioConfig);
          setWavePulse('success');
          setRfidStage('granted');
          setRfidProgress(100);
          setRfidHeadline('Access Granted');
          setRfidSubtext(`${profile.name} authenticated as ${profile.roleTitle}. Transferring token...`);
          setUsername(profile.username);
          setWorkstation(profile.workstation);
          setTimeout(() => {
            setRfidOpen(false);
            onLoginSuccess(data.user, 'dashboard');
          }, 700);
        }
      } catch {
        setRfidStage('denied');
      }
    }, 680);
  };

  const simulateInvalidBadge = () => {
    audioSynth.playScanCardTone(audioConfig);
    setRfidStage('denied');
    setRfidHeadline('Access Denied: Unregistered RFID');
    setRfidSubtext('UID: 00-AA-ERR not associated with active plant clearance.');
    setRfidProgress(100);
    setWavePulse('error');
    setTimeout(() => {
      audioSynth.playAccessDeniedBuzz(audioConfig);
    }, 220);
    setTimeout(() => {
      setRfidStage('idle');
      setRfidHeadline('Tap Badge to Sensor');
      setRfidSubtext('Hold certified operator badge or physical keyfob against terminal target.');
      setRfidProgress(0);
      setWavePulse('idle');
    }, 2000);
  };

  const submitAccessRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/auth/request-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: reqName,
        employeeId: reqEmpId,
        requestedRole: reqRole,
        plant: workstation,
      }),
    });
    const data = await res.json();
    setReqOpen(false);
    setReqName('');
    setReqEmpId('');
    setAlert({ type: 'info', msg: data.message || 'Access request queued.' });
  };

  const waveHeights =
    wavePulse === 'error'
      ? [16, 18, 14, 18, 12, 18, 16, 14]
      : wavePulse === 'success'
        ? [8, 12, 16, 18, 14, 16, 10, 8]
        : wavePulse === 'active'
          ? [10, 14, 12, 16, 14, 15, 11, 9]
          : [4, 6, 8, 12, 7, 10, 5, 4];

  return (
    <div className="min-h-screen w-full bg-surface flex flex-col justify-between">
      {/* Top Bar */}
      <header className="w-full bg-surface-container-lowest border-b border-outline-variant/20 px-4 py-2.5 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded bg-primary-container/10 border border-primary-container/30 flex items-center justify-center">
                <span className="material-symbols-outlined text-primary-container text-headline-sm">factory</span>
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="font-headline-sm text-headline-sm text-on-surface tracking-wider font-bold">IEMMS</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-label-sm bg-primary-container text-on-primary-fixed font-bold">
                    v3.45
                  </span>
                </div>
                <span className="text-[11px] font-body-sm text-on-surface-variant hidden sm:inline">
                  Industrial Equipment &amp; Maintenance Management System
                </span>
              </div>
            </div>
            <div className="hidden md:flex items-center gap-1.5 text-label-sm font-label-sm text-tertiary bg-surface-container-low px-2.5 py-1 rounded border border-outline-variant/20">
              <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse" />
              <span>System Operational · SQLite 3.45</span>
            </div>
          </div>

          <div className="flex items-center gap-2 font-label-sm text-label-sm">
            <button
              type="button"
              onClick={onOpenTuner}
              className="flex items-center gap-1.5 text-secondary bg-surface-container-low hover:bg-surface-container border border-secondary/30 hover:border-secondary px-2.5 py-1.5 rounded transition-all cursor-pointer group shadow-sm"
            >
              <span className="material-symbols-outlined text-body-sm text-secondary group-hover:rotate-45 transition-transform">
                tune
              </span>
              <span className="text-on-surface font-semibold hidden sm:inline">Sound &amp; Buzzer Tuner</span>
              <span className={`w-1.5 h-1.5 rounded-full ${audioConfig.muted ? 'bg-outline' : 'bg-secondary animate-pulse'}`} />
            </button>
            <div className="hidden sm:flex items-center gap-1 text-on-surface-variant bg-surface-container-low px-2.5 py-1.5 rounded border border-outline-variant/20">
              <span className="material-symbols-outlined text-body-sm text-secondary">location_on</span>
              <span className="text-on-surface">Bay 04 — Heavy Machining</span>
            </div>
            <div className="flex items-center gap-1 text-tertiary-fixed-dim bg-surface-container px-2.5 py-1.5 rounded">
              <span className="material-symbols-outlined text-body-sm">lock</span>
              <span className="hidden sm:inline">TLS 1.3 / PBKDF2</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Centered Login Card + Direct Plant Module Shortcuts */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-8">
        <div className="w-full max-w-lg bg-surface-container-low border border-outline-variant/30 rounded-xl p-6 shadow-xl relative overflow-hidden mb-5">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-secondary to-tertiary" />

          <div className="text-center mb-4 pt-1">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container text-primary-container mb-2 border border-outline-variant/30">
              <span className="material-symbols-outlined text-headline-sm">login</span>
            </div>
            <h1 className="font-headline-md text-headline-md text-on-surface tracking-tight font-bold">
              Sign in to Workstation
            </h1>
            <p className="font-body-md text-body-sm text-on-surface-variant mt-1">
              Access plant telemetry, equipment management, and work orders.
            </p>
          </div>

          {/* Quick Role Login Presets */}
          <div className="mb-4 bg-surface-container-lowest p-2 rounded-lg border border-outline-variant/20">
            <div className="flex items-center justify-between px-1 py-0.5 mb-1">
              <span className="font-label-sm text-[11px] text-on-surface-variant tracking-wider uppercase font-semibold flex items-center gap-1">
                <span className="material-symbols-outlined text-body-sm text-primary-container">flash_on</span>
                Quick Role Login
              </span>
              <span className="font-label-sm text-[10px] text-outline">1-Click Fill</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => fillCredentials('admin', 'admin123', 'Plant 01 - Heavy Machining (Shop Floor B)')}
                className="p-2 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/10 hover:border-primary-container text-left transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-primary font-bold">Admin</span>
                  <span className="text-[9px] px-1 rounded bg-surface-container-highest text-on-surface-variant">L5</span>
                </div>
                <span className="font-body-sm text-[10px] text-on-surface-variant block truncate">DDL / Control</span>
              </button>
              <button
                type="button"
                onClick={() => fillCredentials('manager', 'manager123', 'Plant 01 - Heavy Machining (Shop Floor B)')}
                className="p-2 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/10 hover:border-secondary text-left transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-secondary font-bold">Manager</span>
                  <span className="text-[9px] px-1 rounded bg-surface-container-highest text-on-surface-variant">L4</span>
                </div>
                <span className="font-body-sm text-[10px] text-on-surface-variant block truncate">Approvals &amp; WO</span>
              </button>
              <button
                type="button"
                onClick={() => fillCredentials('tech', 'tech123', 'Plant 02 - Assembly & Robotics')}
                className="p-2 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/10 hover:border-tertiary text-left transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-tertiary font-bold">Tech</span>
                  <span className="text-[9px] px-1 rounded bg-surface-container-highest text-on-surface-variant">L3</span>
                </div>
                <span className="font-body-sm text-[10px] text-on-surface-variant block truncate">Field Execution</span>
              </button>
              <button
                type="button"
                onClick={() => fillCredentials('viewer', 'viewer123', 'Plant 01 - Heavy Machining (Shop Floor B)')}
                className="p-2 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/10 hover:border-outline text-left transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-on-surface-variant font-bold">Viewer</span>
                  <span className="text-[9px] px-1 rounded bg-surface-container-highest text-on-surface-variant">L1</span>
                </div>
                <span className="font-body-sm text-[10px] text-on-surface-variant block truncate">Read-Only</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label htmlFor="username" className="block font-label-sm text-label-sm text-on-surface-variant mb-1 font-semibold tracking-wide">
                Operator ID or Username
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-on-surface-variant">
                  <span className="material-symbols-outlined text-body-md">person</span>
                </div>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. raj.sharma or admin"
                  className="w-full pl-9 pr-3 py-2.5 bg-surface-container-lowest text-on-surface font-label-md text-label-md rounded border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary-container focus:border-primary-container"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="password" className="font-label-sm text-label-sm text-on-surface-variant font-semibold tracking-wide">
                  Security Passphrase
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={openRfid}
                    className="inline-flex items-center gap-1 font-label-sm text-[11px] text-secondary bg-surface-container hover:bg-surface-container-high border border-secondary/30 hover:border-secondary px-2 py-0.5 rounded transition-all shadow-sm cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px] text-secondary animate-pulse">contactless</span>
                    <span>RFID badge login</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenTuner}
                    title="Tone & Buzzer Synthesizer Configuration"
                    className="inline-flex items-center p-1 font-label-sm text-on-surface-variant hover:text-secondary bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 hover:border-secondary/50 rounded transition-all cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px]">tune</span>
                  </button>
                </div>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-on-surface-variant">
                  <span className="material-symbols-outlined text-body-md">lock</span>
                </div>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-9 pr-10 py-2.5 bg-surface-container-lowest text-on-surface font-label-md text-label-md rounded border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary-container focus:border-primary-container"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="workstation" className="block font-label-sm text-label-sm text-on-surface-variant mb-1 font-semibold tracking-wide">
                Assigned Workstation
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-on-surface-variant">
                  <span className="material-symbols-outlined text-body-md">domain</span>
                </div>
                <select
                  id="workstation"
                  value={workstation}
                  onChange={(e) => setWorkstation(e.target.value)}
                  className="w-full pl-9 pr-8 py-2.5 bg-surface-container-lowest text-on-surface font-label-md text-label-md rounded border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary-container appearance-none cursor-pointer"
                >
                  <option value="Plant 01 - Heavy Machining (Shop Floor B)">Plant 01 - Heavy Machining (Shop Floor B)</option>
                  <option value="Plant 02 - Assembly & Robotics">Plant 02 - Assembly &amp; Robotics</option>
                  <option value="Plant 03 - Thermal Utilities & Boilers">Plant 03 - Thermal Utilities &amp; Boilers</option>
                </select>
                <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none text-on-surface-variant">
                  <span className="material-symbols-outlined text-body-md">unfold_more</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberShift}
                  onChange={(e) => setRememberShift(e.target.checked)}
                  className="w-4 h-4 rounded bg-surface-container-lowest accent-amber-500 cursor-pointer"
                />
                <span className="font-body-sm text-body-sm text-on-surface-variant">Remember for 12h Shift</span>
              </label>
              <button
                type="button"
                onClick={() => setReqOpen(true)}
                className="font-label-sm text-[11px] text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
              >
                Request ID / Access
              </button>
            </div>

            {alert && (
              <div
                className={`p-2.5 rounded font-label-sm text-label-sm flex items-start gap-2 ${
                  alert.type === 'error'
                    ? 'bg-error-container text-error'
                    : alert.type === 'success'
                      ? 'bg-tertiary-container/20 text-tertiary'
                      : 'bg-surface-container-high text-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-body-md">
                  {alert.type === 'error' ? 'error' : alert.type === 'success' ? 'verified' : 'info'}
                </span>
                <div className="flex-1">{alert.msg}</div>
              </div>
            )}

            <div className="pt-1">
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 bg-primary-container text-on-primary-fixed font-label-lg text-label-lg font-bold rounded hover:bg-surface-tint focus:outline-none focus:ring-2 focus:ring-primary shadow flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-70"
              >
                <span className={`material-symbols-outlined text-headline-sm ${loading ? 'animate-spin' : ''}`}>
                  {loading ? 'sync' : 'bolt'}
                </span>
                <span className="tracking-wide">
                  {loading ? 'VERIFYING PBKDF2 HASH & RBAC...' : 'Sign In to Terminal'}
                </span>
              </button>
            </div>
          </form>
        </div>

        {/* Direct Plant Module Shortcuts */}
        <div className="w-full max-w-2xl bg-surface-container rounded-xl p-4 border border-outline-variant/20">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5 font-label-sm text-label-sm text-on-surface font-semibold">
              <span className="material-symbols-outlined text-primary-container text-body-md">grid_view</span>
              <span>Direct Plant Module Shortcuts</span>
            </div>
            <span className="font-label-sm text-[11px] text-tertiary bg-surface-container-low px-2 py-0.5 rounded border border-outline-variant/10">
              Direct Jump Enabled
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {(
              [
                { route: 'dashboard', icon: 'monitoring', title: 'Dashboard', sub: 'Plant Overview', color: 'text-primary hover:border-primary-container' },
                { route: 'equipment-registry', icon: 'precision_manufacturing', title: 'Equipment', sub: 'Asset Registry', color: 'text-secondary hover:border-secondary' },
                { route: 'work-orders', icon: 'assignment_turned_in', title: 'Work Orders', sub: 'Maintenance', color: 'text-tertiary hover:border-tertiary' },
                { route: 'pm-schedules', icon: 'calendar_month', title: 'PM Plans', sub: 'Schedules', color: 'text-primary-fixed-dim hover:border-primary-fixed-dim' },
                { route: 'dbms-sql-lab', icon: 'terminal', title: 'SQL Lab', sub: 'Database Tools', color: 'text-secondary-container hover:border-secondary-container' },
              ] as const
            ).map((item, idx) => (
              <button
                key={item.route}
                type="button"
                onClick={() => onQuickJump(item.route)}
                className={`flex flex-col items-center justify-center p-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/10 transition-all group text-center cursor-pointer ${
                  item.color.split(' ')[1]
                } ${idx === 4 ? 'col-span-2 sm:col-span-1' : ''}`}
              >
                <span className={`material-symbols-outlined text-headline-sm mb-1 group-hover:scale-110 transition-transform ${item.color.split(' ')[0]}`}>
                  {item.icon}
                </span>
                <span className="font-label-sm text-label-sm text-on-surface font-semibold">{item.title}</span>
                <span className="font-body-sm text-[10px] text-on-surface-variant">{item.sub}</span>
              </button>
            ))}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full bg-surface-container-lowest py-2.5 px-4 border-t border-outline-variant/20">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-on-surface-variant font-label-sm text-label-sm">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5 text-on-surface font-semibold">
              <span className="w-2 h-2 rounded-full bg-tertiary" />
              Plant Node: Terminal 04
            </span>
            <span className="text-outline">·</span>
            <span>SQLite 3.45 WAL</span>
            <span className="text-outline">·</span>
            <span>Express API Port 3000</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-tertiary flex items-center gap-1">
              <span className="material-symbols-outlined text-body-sm">verified</span>
              All Services Operational
            </span>
            <span className="text-outline">·</span>
            <span className="text-on-surface-variant text-[11px]">Encrypted Session</span>
          </div>
        </div>
      </footer>

      {/* RFID Badge Reader Modal */}
      {rfidOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="RFID Badge Reader"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRfidOpen(false);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-surface-container-lowest/80 backdrop-blur-sm p-3 sm:p-4"
        >
          <div className="bg-surface-container border border-outline-variant/30 rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 relative">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-secondary to-tertiary" />
            <div className="flex items-center justify-between pb-3 border-b border-outline-variant/30 mb-4">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-secondary text-headline-sm">contactless</span>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                    RFID / NFC Badge Reader
                  </h3>
                </div>
                <p className="font-label-sm text-[11px] text-tertiary flex items-center gap-1 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse" />
                  <span>Ready — 13.56 MHz ISO 14443A · Node Terminal 04</span>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeAudioConfig({ ...audioConfig, muted: !audioConfig.muted })}
                  className="inline-flex items-center gap-1.5 font-label-sm text-[11px] bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/30 text-on-surface px-2 py-1 rounded transition-colors cursor-pointer"
                >
                  <span className={`material-symbols-outlined text-[15px] ${audioConfig.muted ? 'text-outline' : 'text-secondary'}`}>
                    {audioConfig.muted ? 'volume_off' : 'volume_up'}
                  </span>
                  <span>{audioConfig.muted ? 'Audio: Muted' : 'Audio: 85 dB'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenTuner}
                  aria-label="Open Tone and Buzzer Synthesizer"
                  className="text-on-surface-variant hover:text-secondary p-1 rounded hover:bg-surface-container-high transition-colors cursor-pointer"
                  title="Tone & Buzzer Synthesizer Configuration"
                >
                  <span className="material-symbols-outlined text-body-lg">tune</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRfidOpen(false)}
                  aria-label="Close RFID Badge Reader"
                  className="text-on-surface-variant hover:text-on-surface p-1 rounded hover:bg-surface-container-high transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-lg">close</span>
                </button>
              </div>
            </div>

            {/* Scanner Target */}
            <div className="relative flex flex-col items-center justify-center py-6 px-4 bg-surface-container-lowest rounded-xl border border-outline-variant/20 mb-4 overflow-hidden">
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40">
                <div className="w-48 h-48 rounded-full border border-secondary/20 animate-ping" style={{ animationDuration: '3s' }} />
                <div className="w-36 h-36 rounded-full border border-secondary/30 animate-ping" style={{ animationDuration: '2.2s' }} />
              </div>
              <div
                className={`relative z-10 w-24 h-24 rounded-full flex items-center justify-center mb-3 shadow-lg transition-all border-2 ${
                  rfidStage === 'granted'
                    ? 'bg-tertiary-container/30 border-tertiary scale-105'
                    : rfidStage === 'denied'
                      ? 'bg-error-container/20 border-error scale-105'
                      : rfidStage === 'scanning'
                        ? 'bg-secondary-container/20 border-secondary scale-110'
                        : 'bg-surface-container/90 border-secondary/40'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-4xl ${
                    rfidStage === 'granted'
                      ? 'text-tertiary'
                      : rfidStage === 'denied'
                        ? 'text-error animate-bounce'
                        : rfidStage === 'scanning'
                          ? 'text-secondary animate-spin'
                          : 'text-secondary'
                  }`}
                >
                  {rfidStage === 'granted'
                    ? 'check_circle'
                    : rfidStage === 'denied'
                      ? 'error'
                      : rfidStage === 'scanning'
                        ? 'sync'
                        : 'contactless'}
                </span>
              </div>
              <div className="text-center relative z-10">
                <div className="font-label-md text-label-md font-bold text-on-surface mb-0.5">{rfidHeadline}</div>
                <div className="font-body-sm text-body-sm text-on-surface-variant max-w-xs">{rfidSubtext}</div>
              </div>

              {/* Soundwave Visualizer */}
              <div className="relative z-10 flex flex-col items-center mt-3 pt-2 border-t border-outline-variant/10 w-full max-w-xs">
                <div className="flex items-center justify-between w-full mb-1.5 px-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-label-sm text-[10px] text-on-surface-variant uppercase tracking-wider flex items-center gap-1">
                      <span className="material-symbols-outlined text-[13px] text-secondary">graphic_eq</span>
                      Soundwave Synthesizer
                    </span>
                    <button
                      type="button"
                      onClick={onOpenTuner}
                      className="font-label-sm text-[10px] text-secondary underline hover:text-secondary-fixed cursor-pointer"
                    >
                      [Tune Tone]
                    </button>
                  </div>
                  <span
                    className={`font-label-sm text-[10px] text-tertiary bg-surface-container px-1.5 py-0.5 rounded border border-outline-variant/20 transition-opacity ${
                      wavePulse !== 'idle' ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    Audio Cue Active
                  </span>
                </div>
                <div className="flex items-end justify-center gap-1 h-6 w-full bg-surface-container/60 rounded px-3 py-1 border border-outline-variant/20">
                  {waveHeights.map((h, idx) => (
                    <span
                      key={idx}
                      style={{ height: `${h}px` }}
                      className={`w-1 rounded-full transition-all duration-150 ${
                        wavePulse === 'error'
                          ? 'bg-error'
                          : wavePulse === 'success'
                            ? 'bg-tertiary'
                            : idx === 3
                              ? 'bg-primary-container'
                              : 'bg-secondary'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {rfidProgress > 0 && (
                <div className="w-full max-w-xs mt-3 h-1 bg-surface-container-high rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${rfidStage === 'denied' ? 'bg-error' : 'bg-secondary'}`}
                    style={{ width: `${rfidProgress}%` }}
                  />
                </div>
              )}
            </div>

            {/* Badge Simulate List */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="font-label-sm text-[11px] text-on-surface-variant tracking-wider uppercase font-semibold flex items-center gap-1">
                  <span className="material-symbols-outlined text-body-sm text-primary-container">bolt</span>
                  Simulate Badge Tap (Quick Test)
                </span>
                <span className="font-label-sm text-[10px] text-outline">Industrial Acoustic Emulation</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {BADGE_PROFILES.map((bp) => (
                  <button
                    key={bp.uid}
                    type="button"
                    onClick={() => simulateBadge(bp)}
                    className="flex items-center p-2 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/10 hover:border-secondary transition-all text-left group cursor-pointer"
                  >
                    <span className={`material-symbols-outlined mr-2 group-hover:scale-110 transition-transform ${bp.color.split(' ')[0]}`}>
                      badge
                    </span>
                    <div>
                      <div className="font-label-sm text-label-sm text-on-surface font-semibold truncate">{bp.name}</div>
                      <div className="font-body-sm text-[10px] text-on-surface-variant">
                        {bp.roleTitle} · {bp.uid}
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-2 pt-2 border-t border-outline-variant/20 flex items-center justify-between gap-2">
                <span className="font-label-sm text-[10px] text-on-surface-variant">Test Audio Warnings:</span>
                <button
                  type="button"
                  onClick={simulateInvalidBadge}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-error-container/20 hover:bg-error-container/40 border border-error/30 text-error font-label-sm text-[11px] transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">gpp_bad</span>
                  <span>Simulate Invalid / Unrecognized RFID (Error Buzz)</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-outline-variant/20">
              <div className="flex items-center gap-1.5 text-label-sm text-[11px] text-on-surface-variant">
                <span className="material-symbols-outlined text-body-sm text-outline">nfc</span>
                <span>NFC Reader: Polling active &amp; acoustic cues enabled</span>
              </div>
              <button
                type="button"
                onClick={() => setRfidOpen(false)}
                className="px-3 py-1.5 bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/30 text-on-surface font-label-sm text-label-sm rounded transition-all cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Operator ID Modal */}
      {reqOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-surface-container-lowest/85 backdrop-blur-sm p-4">
          <form
            onSubmit={submitAccessRequest}
            className="bg-surface-container border border-outline-variant/40 rounded-xl max-w-md w-full p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline-sm text-headline-sm text-on-surface">Request Operator ID</h3>
              <button type="button" onClick={() => setReqOpen(false)} className="text-on-surface-variant hover:text-on-surface cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">Full Name</label>
                <input
                  required
                  value={reqName}
                  onChange={(e) => setReqName(e.target.value)}
                  placeholder="e.g. Elena Rostova"
                  className="w-full px-3 py-2 bg-surface-container-lowest rounded border border-outline-variant/30 text-on-surface text-body-sm focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">Employee Badge Code</label>
                <input
                  required
                  value={reqEmpId}
                  onChange={(e) => setReqEmpId(e.target.value)}
                  placeholder="e.g. EMP-804"
                  className="w-full px-3 py-2 bg-surface-container-lowest rounded border border-outline-variant/30 text-on-surface text-body-sm focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">Requested Clearance</label>
                <select
                  value={reqRole}
                  onChange={(e) => setReqRole(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-lowest rounded border border-outline-variant/30 text-on-surface text-body-sm focus:outline-none"
                >
                  <option value="tech">Field Technician (L3)</option>
                  <option value="manager">Plant Manager (L4)</option>
                  <option value="viewer">Safety Auditor (L1)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReqOpen(false)}
                className="px-3 py-1.5 rounded bg-surface-container-high text-on-surface font-label-sm text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-primary-container text-on-primary-container font-label-sm text-label-sm font-bold cursor-pointer"
              >
                Submit Queue Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
