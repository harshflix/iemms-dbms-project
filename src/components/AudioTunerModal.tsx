import React, { useEffect, useState } from 'react';
import type { AudioConfig } from '../types/iemms';
import { audioSynth, volumeToDbLabel } from '../utils/audioSynth';

interface AudioTunerModalProps {
  open: boolean;
  onClose: () => void;
  config: AudioConfig;
  onChange: (next: AudioConfig) => void;
}

export const AudioTunerModal: React.FC<AudioTunerModalProps> = ({
  open,
  onClose,
  config,
  onChange,
}) => {
  const [testStatus, setTestStatus] = useState('Standby • Ready');
  const [vuActive, setVuActive] = useState<'idle' | 'standard' | 'granted' | 'denied'>('idle');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const triggerVu = (kind: 'standard' | 'granted' | 'denied', label: string) => {
    setVuActive(kind);
    setTestStatus(label);
    setTimeout(() => {
      setVuActive('idle');
      setTestStatus('Standby • Ready');
    }, 650);
  };

  const applyPreset = (preset: 'factory_floor' | 'control_room' | 'mechanical_buzzer' | 'silent_optical') => {
    let next: AudioConfig = config;
    if (preset === 'factory_floor') {
      next = { muted: false, volume: 100, frequency: 1200, waveform: 'sawtooth' };
    } else if (preset === 'control_room') {
      next = { muted: false, volume: 45, frequency: 880, waveform: 'sine' };
    } else if (preset === 'mechanical_buzzer') {
      next = { muted: false, volume: 70, frequency: 220, waveform: 'square' };
    } else {
      next = { muted: true, volume: 0, frequency: 880, waveform: 'sine' };
    }
    onChange(next);
    if (!next.muted) {
      audioSynth.playTestTone(next);
      triggerVu('standard', `Preset Applied (${next.frequency} Hz)`);
    } else {
      setTestStatus('Silent / Optical LED Mode');
    }
  };

  const handleTest = (kind: 'standard' | 'granted' | 'denied') => {
    const activeCfg = { ...config, muted: false, volume: config.volume || 70 };
    if (kind === 'standard') {
      audioSynth.playTestTone(activeCfg);
      triggerVu('standard', `Outputting ${activeCfg.frequency} Hz ${activeCfg.waveform.toUpperCase()}`);
    } else if (kind === 'granted') {
      audioSynth.playAccessGrantedChime(activeCfg);
      triggerVu('granted', 'Harmonic Chime Active');
    } else {
      audioSynth.playAccessDeniedBuzz(activeCfg);
      triggerVu('denied', 'Warning Double-Buzz Active');
    }
  };

  const vuHeights =
    vuActive === 'denied'
      ? [22, 24, 20, 26, 22, 24, 18, 22, 24]
      : vuActive === 'granted'
        ? [12, 16, 20, 24, 26, 22, 18, 14, 10]
        : vuActive === 'standard'
          ? [14, 18, 22, 24, 20, 18, 16, 12, 8]
          : [6, 8, 12, 16, 20, 16, 12, 8, 6];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Acoustic Synthesizer Tuner"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-surface-container-lowest/85 backdrop-blur-sm p-3 sm:p-4"
    >
      <div className="bg-surface-container border border-outline-variant/40 rounded-xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-secondary via-primary-container to-tertiary z-10" />

        {/* Sticky Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-outline-variant/30 shrink-0 bg-surface-container">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded bg-secondary/10 border border-secondary/30 flex items-center justify-center text-secondary">
              <span className="material-symbols-outlined text-headline-sm">graphic_eq</span>
            </div>
            <div>
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Acoustic Synthesizer Tuner
              </h3>
              <p className="font-label-sm text-[11px] text-on-surface-variant">
                Real-time Web Audio API Hardware Tone Generator
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Acoustic Synthesizer Tuner"
            className="flex items-center gap-1 text-on-surface-variant hover:text-on-surface px-2 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/30 transition-colors cursor-pointer"
          >
            <span className="font-label-sm text-[11px] hidden sm:inline">Close</span>
            <span className="material-symbols-outlined text-body-lg">close</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="space-y-3 px-5 py-4 overflow-y-auto flex-1">
          {/* Presets */}
          <div className="bg-surface-container-lowest p-2.5 rounded-lg border border-outline-variant/20">
            <div className="flex items-center justify-between px-1 py-0.5 mb-1.5">
              <span className="font-label-sm text-[11px] text-on-surface-variant tracking-wider uppercase font-semibold flex items-center gap-1">
                <span className="material-symbols-outlined text-body-sm text-primary-container">tune</span>
                Audio Preset Profiles
              </span>
              <span className="font-label-sm text-[10px] text-outline">Industrial Acoustic Presets</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('factory_floor')}
                className="p-2 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/20 hover:border-secondary text-left transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between mb-0.5">
                  <span className="font-label-sm text-[11px] text-secondary font-bold">Factory High SPL</span>
                  <span className="text-[9px] px-1 rounded bg-surface-container-highest text-on-surface-variant font-mono">95dB</span>
                </div>
                <span className="font-body-sm text-[10px] text-on-surface-variant block truncate">Sawtooth · 1200 Hz</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('control_room')}
                className="p-2 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/20 hover:border-tertiary text-left transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between mb-0.5">
                  <span className="font-label-sm text-[11px] text-tertiary font-bold">Control Room</span>
                  <span className="text-[9px] px-1 rounded bg-surface-container-highest text-on-surface-variant font-mono">75dB</span>
                </div>
                <span className="font-body-sm text-[10px] text-on-surface-variant block truncate">Sine Chime · 880 Hz</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('mechanical_buzzer')}
                className="p-2 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/20 hover:border-primary text-left transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between mb-0.5">
                  <span className="font-label-sm text-[11px] text-primary font-bold">Relay Buzzer</span>
                  <span className="text-[9px] px-1 rounded bg-surface-container-highest text-on-surface-variant font-mono">85dB</span>
                </div>
                <span className="font-body-sm text-[10px] text-on-surface-variant block truncate">Square · 220 Hz</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('silent_optical')}
                className="p-2 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/20 hover:border-outline text-left transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between mb-0.5">
                  <span className="font-label-sm text-[11px] text-outline font-bold">Silent / LED</span>
                  <span className="text-[9px] px-1 rounded bg-surface-container-highest text-on-surface-variant font-mono">0dB</span>
                </div>
                <span className="font-body-sm text-[10px] text-on-surface-variant block truncate">Visual Cue Only</span>
              </button>
            </div>
          </div>

          {/* Volume */}
          <div className="bg-surface-container-low p-3 rounded-lg border border-outline-variant/20">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="slider-volume" className="font-label-sm text-label-sm text-on-surface font-semibold flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-secondary">volume_up</span>
                Buzzer Volume Gain
              </label>
              <span className="font-label-sm text-[11px] px-1.5 py-0.5 rounded bg-surface-container-highest text-secondary font-mono">
                {volumeToDbLabel(config.muted ? 0 : config.volume)}
              </span>
            </div>
            <input
              id="slider-volume"
              type="range"
              min={0}
              max={100}
              step={1}
              value={config.muted ? 0 : config.volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                onChange({ ...config, volume: v, muted: v === 0 });
              }}
              className="w-full h-1.5 bg-surface-container-highest rounded-lg appearance-none cursor-pointer tuner-slider accent-secondary"
            />
            <div className="flex items-center justify-between mt-1.5 text-[10px] font-label-sm text-on-surface-variant">
              <button type="button" onClick={() => onChange({ ...config, volume: 0, muted: true })} className="hover:text-secondary cursor-pointer">
                Mute (0 dB)
              </button>
              <button type="button" onClick={() => onChange({ ...config, volume: 45, muted: false })} className="hover:text-secondary cursor-pointer">
                75 dB SPL (Quiet)
              </button>
              <button type="button" onClick={() => onChange({ ...config, volume: 70, muted: false })} className="hover:text-secondary text-secondary font-semibold cursor-pointer">
                85 dB SPL (Normal)
              </button>
              <button type="button" onClick={() => onChange({ ...config, volume: 100, muted: false })} className="hover:text-secondary cursor-pointer">
                95 dB SPL (Loud)
              </button>
            </div>
          </div>

          {/* Frequency */}
          <div className="bg-surface-container-low p-3 rounded-lg border border-outline-variant/20">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="slider-frequency" className="font-label-sm text-label-sm text-on-surface font-semibold flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-primary-container">speed</span>
                Tone Pitch &amp; Frequency
              </label>
              <span className="font-label-sm text-[11px] px-1.5 py-0.5 rounded bg-surface-container-highest text-primary-container font-mono">
                {config.frequency} Hz
              </span>
            </div>
            <input
              id="slider-frequency"
              type="range"
              min={120}
              max={2200}
              step={10}
              value={config.frequency}
              onChange={(e) => onChange({ ...config, frequency: Number(e.target.value) })}
              className="w-full h-1.5 bg-surface-container-highest rounded-lg appearance-none cursor-pointer tuner-slider tuner-slider-amber accent-amber-500"
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 mt-2">
              {[
                { label: 'Deep LOTO (160 Hz)', hz: 160 },
                { label: 'Std Plant (880 Hz)', hz: 880 },
                { label: 'Piercing (1450 Hz)', hz: 1450 },
                { label: 'Harmonics (2 kHz)', hz: 2000 },
              ].map((item) => (
                <button
                  key={item.hz}
                  type="button"
                  onClick={() => onChange({ ...config, frequency: item.hz })}
                  className={`px-1.5 py-1 text-[10px] font-label-sm rounded border truncate text-center cursor-pointer transition-colors ${
                    config.frequency === item.hz
                      ? 'bg-primary-container/20 border-primary text-primary'
                      : 'bg-surface-container hover:bg-surface-container-high border-outline-variant/20 text-on-surface-variant'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Waveform */}
          <div className="bg-surface-container-low p-3 rounded-lg border border-outline-variant/20">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-label-sm text-label-sm text-on-surface font-semibold flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-tertiary">multiline_chart</span>
                Acoustic Timbre / Oscillator Waveform
              </span>
              <span className="font-label-sm text-[10px] text-tertiary uppercase tracking-wider font-mono">
                {config.waveform.toUpperCase()} WAVE
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'sine', label: 'Sine (Chime)', icon: 'waves' },
                  { id: 'square', label: 'Square (Relay)', icon: 'view_stream' },
                  { id: 'sawtooth', label: 'Saw (Warning)', icon: 'show_chart' },
                  { id: 'triangle', label: 'Triangle (Pulse)', icon: 'change_history' },
                ] as const
              ).map((w) => {
                const active = config.waveform === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onChange({ ...config, waveform: w.id })}
                    className={`flex flex-col items-center justify-center p-2 rounded font-label-sm text-[11px] transition-all cursor-pointer ${
                      active
                        ? 'bg-surface-container-high border-2 border-secondary text-secondary'
                        : 'bg-surface-container border border-outline-variant/30 text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-body-lg mb-0.5">{w.icon}</span>
                    <span>{w.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live VU & Test */}
          <div className="bg-surface-container-lowest p-3 rounded-lg border border-outline-variant/20 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-[11px] text-on-surface-variant flex items-center gap-1 font-semibold uppercase tracking-wider">
                <span className="material-symbols-outlined text-[14px] text-secondary">equalizer</span>
                Live VU Level &amp; Acoustic Output Test
              </span>
              <span className="font-label-sm text-[10px] text-tertiary font-mono">{testStatus}</span>
            </div>
            <div className="flex items-end justify-center gap-1.5 h-8 w-full bg-surface-container/80 rounded px-3 py-1 border border-outline-variant/20">
              {vuHeights.map((h, i) => (
                <span
                  key={i}
                  style={{ height: `${h}px` }}
                  className={`w-2 rounded-sm transition-all duration-150 ${
                    vuActive === 'denied'
                      ? 'bg-error'
                      : vuActive === 'granted'
                        ? 'bg-tertiary'
                        : i < 4
                          ? 'bg-secondary'
                          : i < 6
                            ? 'bg-primary-container'
                            : i < 8
                              ? 'bg-tertiary'
                              : 'bg-error-container'
                  }`}
                />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleTest('standard')}
                className="flex items-center justify-center gap-1 py-2 px-2 bg-secondary-container/20 hover:bg-secondary-container/30 border border-secondary text-secondary rounded font-label-sm text-[11px] font-semibold transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">play_arrow</span>
                <span>Test Tone</span>
              </button>
              <button
                type="button"
                onClick={() => handleTest('granted')}
                className="flex items-center justify-center gap-1 py-2 px-2 bg-tertiary-container/20 hover:bg-tertiary-container/30 border border-tertiary text-tertiary rounded font-label-sm text-[11px] font-semibold transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">check_circle</span>
                <span>Sample Chime</span>
              </button>
              <button
                type="button"
                onClick={() => handleTest('denied')}
                className="flex items-center justify-center gap-1 py-2 px-2 bg-error-container/20 hover:bg-error-container/30 border border-error/50 text-error rounded font-label-sm text-[11px] font-semibold transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">gpp_bad</span>
                <span>Sample Buzzer</span>
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-outline-variant/20 shrink-0 bg-surface-container">
          <span className="font-label-sm text-[11px] text-on-surface-variant flex items-center gap-1">
            <span className="material-symbols-outlined text-[14px] text-tertiary">check</span>
            <span>Synthesizer parameters automatically applied</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-secondary text-on-secondary font-label-sm text-label-sm font-bold rounded hover:bg-secondary-fixed transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
