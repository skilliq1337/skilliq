const SOUND_STORAGE_KEY = 'skilliq_reload_sound_enabled';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockInstalled = false;

type WindowWithWebkitAudio = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as WindowWithWebkitAudio;
  return w.AudioContext || w.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function isReloadSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setReloadSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export async function unlockReloadAudio(): Promise<boolean> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

export function installReloadAudioUnlock(): () => void {
  if (typeof window === 'undefined' || audioUnlockInstalled) return () => {};
  audioUnlockInstalled = true;
  const unlock = () => {
    void unlockReloadAudio();
  };
  window.addEventListener('pointerdown', unlock, { passive: true, once: true });
  window.addEventListener('keydown', unlock, { passive: true, once: true });
  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    audioUnlockInstalled = false;
  };
}

function scheduleTone(
  ctx: AudioContext,
  {
    freq,
    endFreq,
    startTime,
    duration,
    gainPeak,
    type = 'sine',
  }: {
    freq: number;
    endFreq?: number;
    startTime: number;
    duration: number;
    gainPeak: number;
    type?: OscillatorType;
  }
): void {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(0.03, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  } catch {
    // ignore Web Audio node scheduling errors
  }
}

function scheduleAirShimmer(ctx: AudioContext, startTime: number, duration = 0.28): void {
  try {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.sin((i / sampleCount) * Math.PI);
      channel[i] = (Math.random() * 2 - 1) * env * 0.12;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, startTime);
    filter.frequency.exponentialRampToValueAtTime(3600, startTime + duration);
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.035, startTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(startTime);
    source.stop(startTime + duration + 0.02);
  } catch {
    // ignore noise buffer failure
  }
}

export async function playReloadStartSound(): Promise<void> {
  if (!isReloadSoundEnabled()) return;
  const ready = await unlockReloadAudio();
  const ctx = getOrCreateAudioContext();
  if (!ready || !ctx) return;

  const now = ctx.currentTime + 0.01;
  scheduleAirShimmer(ctx, now, 0.34);

  // Ascending warm glassy harmonic motif (C5 -> E5 -> G5 -> D6)
  const notes = [523.25, 659.25, 783.99, 1174.66];
  notes.forEach((freq, idx) => {
    scheduleTone(ctx, {
      freq,
      startTime: now + idx * 0.065,
      duration: 0.38,
      gainPeak: idx === notes.length - 1 ? 0.045 : 0.038,
      type: idx % 2 === 0 ? 'sine' : 'triangle',
    });
  });
}

export async function playReloadStageSound(stageIndex: number): Promise<void> {
  if (!isReloadSoundEnabled()) return;
  const ready = await unlockReloadAudio();
  const ctx = getOrCreateAudioContext();
  if (!ready || !ctx) return;

  const now = ctx.currentTime + 0.005;
  const stageNotes = [659.25, 783.99, 987.77];
  const baseFreq = stageNotes[Math.abs(stageIndex) % stageNotes.length];
  scheduleTone(ctx, {
    freq: baseFreq,
    endFreq: baseFreq * 1.015,
    startTime: now,
    duration: 0.16,
    gainPeak: 0.024,
    type: 'sine',
  });
}

export async function playReloadCompleteSound(): Promise<void> {
  if (!isReloadSoundEnabled()) return;
  const ready = await unlockReloadAudio();
  const ctx = getOrCreateAudioContext();
  if (!ready || !ctx) return;

  const now = ctx.currentTime + 0.01;
  // Crisp major chord resolve (E5 + B5 -> E6)
  scheduleTone(ctx, {
    freq: 659.25,
    startTime: now,
    duration: 0.42,
    gainPeak: 0.042,
    type: 'sine',
  });
  scheduleTone(ctx, {
    freq: 987.77,
    startTime: now + 0.055,
    duration: 0.44,
    gainPeak: 0.038,
    type: 'triangle',
  });
  scheduleTone(ctx, {
    freq: 1318.51,
    startTime: now + 0.11,
    duration: 0.56,
    gainPeak: 0.05,
    type: 'sine',
  });
}
