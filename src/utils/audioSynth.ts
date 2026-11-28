import type { AudioConfig } from '../types/iemms';

class IndustrialAudioSynth {
  private ctx: AudioContext | null = null;

  private getCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.ctx = new Ctx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getGainScalar(config: AudioConfig): number {
    if (config.muted || config.volume <= 0) return 0;
    return (config.volume / 100) * 0.22;
  }

  public playArmingChirp(config: AudioConfig): void {
    const scalar = this.getGainScalar(config);
    if (scalar <= 0) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = config.waveform;
    osc.frequency.setValueAtTime(Math.max(120, config.frequency * 0.5), now);
    osc.frequency.exponentialRampToValueAtTime(config.frequency, now + 0.12);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(scalar * 0.5, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playScanCardTone(config: AudioConfig): void {
    const scalar = this.getGainScalar(config);
    if (scalar <= 0) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = config.waveform;
    osc.frequency.setValueAtTime(config.frequency, now);
    osc.frequency.exponentialRampToValueAtTime(Math.min(2400, config.frequency * 1.5), now + 0.12);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(scalar * 0.75, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playProcessingTick(config: AudioConfig): void {
    const scalar = this.getGainScalar(config);
    if (scalar <= 0) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.min(2200, config.frequency * 1.8), now);
    osc.frequency.setValueAtTime(Math.min(2400, config.frequency * 2.1), now + 0.03);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(scalar * 0.35, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playAccessGrantedChime(config: AudioConfig): void {
    const scalar = this.getGainScalar(config);
    if (scalar <= 0) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const ratios = [1, 1.25, 1.5, 2];
    const base = Math.max(261.63, Math.min(880, config.frequency * 0.6));

    ratios.forEach((r, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const noteStart = now + idx * 0.045;

      osc.type = config.waveform;
      osc.frequency.setValueAtTime(base * r, noteStart);

      gain.gain.setValueAtTime(0.001, noteStart);
      gain.gain.linearRampToValueAtTime((scalar * 0.8) / (idx + 1), noteStart + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(noteStart);
      osc.stop(noteStart + 0.56);
    });
  }

  public playAccessDeniedBuzz(config: AudioConfig): void {
    const scalar = this.getGainScalar(config);
    if (scalar <= 0) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    [0, 0.18].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const buzzStart = now + offset;

      osc.type = config.waveform === 'sine' ? 'sawtooth' : config.waveform;
      osc.frequency.setValueAtTime(Math.max(110, Math.min(220, config.frequency * 0.2)), buzzStart);
      osc.frequency.linearRampToValueAtTime(110, buzzStart + 0.12);

      gain.gain.setValueAtTime(0.001, buzzStart);
      gain.gain.linearRampToValueAtTime(scalar, buzzStart + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, buzzStart + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(buzzStart);
      osc.stop(buzzStart + 0.15);
    });
  }

  public playTestTone(config: AudioConfig): void {
    const scalar = this.getGainScalar(config);
    if (scalar <= 0) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = config.waveform;
    osc.frequency.setValueAtTime(config.frequency, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(scalar * 0.7, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playHealthWarningAlert(config: AudioConfig, isCritical = false): void {
    const scalar = this.getGainScalar(config);
    if (scalar <= 0) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const pulses = isCritical ? [0, 0.16, 0.32] : [0, 0.2];
    const baseFreq = isCritical
      ? Math.max(440, Math.min(1800, config.frequency * 1.1))
      : Math.max(320, Math.min(1200, config.frequency * 0.85));

    pulses.forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + offset;
      osc.type = isCritical ? 'sawtooth' : config.waveform;
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.linearRampToValueAtTime(isCritical ? baseFreq * 0.72 : baseFreq * 0.9, start + 0.12);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(scalar * (isCritical ? 0.9 : 0.65), start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  }
}

export const audioSynth = new IndustrialAudioSynth();

export const playArmingChirp = (cfg: AudioConfig) => audioSynth.playArmingChirp(cfg);
export const playScanCardTone = (cfg: AudioConfig) => audioSynth.playScanCardTone(cfg);
export const playProcessingTick = (cfg: AudioConfig) => audioSynth.playProcessingTick(cfg);
export const playAccessGrantedChime = (cfg: AudioConfig) => audioSynth.playAccessGrantedChime(cfg);
export const playAccessDeniedBuzz = (cfg: AudioConfig) => audioSynth.playAccessDeniedBuzz(cfg);
export const playTestTone = (cfg: AudioConfig) => audioSynth.playTestTone(cfg);
export const playHealthWarningAlert = (cfg: AudioConfig, isCritical = false) =>
  audioSynth.playHealthWarningAlert(cfg, isCritical);

export function volumeToDbLabel(vol: number): string {
  if (vol <= 0) return 'Mute (0 dB)';
  const db = Math.round(55 + (vol / 100) * 40);
  return `${db} dB SPL (${vol}%)`;
}
