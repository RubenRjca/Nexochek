import type { ConfirmationSoundId } from '../types';

let sharedAudioContext: AudioContext | undefined;
let sharedAudioBus: GainNode | undefined;

export const DEFAULT_CONFIRMATION_SOUND: ConfirmationSoundId = 'default';

export const CONFIRMATION_SOUND_OPTIONS: ReadonlyArray<{
  id: ConfirmationSoundId;
  name: string;
  detail: string;
}> = [
  { id: 'default', name: 'Predeterminado (NexoCheck)', detail: 'Firma NexoCheck: tres notas ascendentes, cálidas y brillantes.' },
  { id: 'cash-register', name: 'Caja registradora', detail: '¡Plin! Campana metálica con cuerpo y un destello agudo.' },
  { id: 'electronic', name: 'Electrónico', detail: 'Pulso moderno, definido y enérgico.' },
  { id: 'funny', name: 'Chistoso', detail: 'Rebote cómico breve, ágil y muy audible.' },
  { id: 'nature', name: 'Naturaleza', detail: 'Gota resonante y toque orgánico, claro y brillante.' },
  { id: 'lightning', name: 'Rayo', detail: 'Chispa eléctrica rápida, contundente y llamativa.' },
];

const LEGACY_CONFIRMATION_SOUNDS: Record<string, ConfirmationSoundId> = {
  'clean-pulse': 'electronic',
  'double-tap': 'funny',
  'light-chord': 'nature',
  'playful-spark': 'funny',
};

export function isConfirmationSound(value: unknown): value is ConfirmationSoundId {
  return CONFIRMATION_SOUND_OPTIONS.some((option) => option.id === value);
}

/** Convert saved selections from the previous five-sound catalog to the closest new preset. */
export function normalizeConfirmationSound(value: unknown): ConfirmationSoundId | undefined {
  if (isConfirmationSound(value)) return value;
  return typeof value === 'string' ? LEGACY_CONFIRMATION_SOUNDS[value] : undefined;
}

type Tone = {
  offset: number;
  frequency: number;
  duration: number;
  level?: number;
  waveform?: OscillatorType;
  frequencyEnd?: number;
};

type Transient = {
  offset?: number;
  duration?: number;
  level?: number;
  filter?: BiquadFilterType;
  frequency?: number;
  quality?: number;
};

function getAudioBus(context: AudioContext) {
  if (sharedAudioBus) return sharedAudioBus;

  const inputGain = context.createGain();
  const compressor = context.createDynamicsCompressor();
  const outputGain = context.createGain();
  const now = context.currentTime;

  // A moderate clean pre-gain raises the synth on small phone speakers. The
  // compressor catches coincident harmonics before a conservative output trim.
  inputGain.gain.setValueAtTime(1.5, now);
  compressor.threshold.setValueAtTime(-9, now);
  compressor.knee.setValueAtTime(8, now);
  compressor.ratio.setValueAtTime(6, now);
  compressor.attack.setValueAtTime(0.003, now);
  compressor.release.setValueAtTime(0.14, now);
  outputGain.gain.setValueAtTime(0.92, now);

  inputGain.connect(compressor);
  compressor.connect(outputGain);
  outputGain.connect(context.destination);
  sharedAudioBus = inputGain;
  return inputGain;
}

function scheduleTone(context: AudioContext, tone: Tone) {
  try {
    const start = context.currentTime + tone.offset;
    const end = start + tone.duration;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = tone.waveform || 'sine';
    oscillator.frequency.setValueAtTime(tone.frequency, start);
    if (tone.frequencyEnd && tone.frequencyEnd > 0) {
      oscillator.frequency.exponentialRampToValueAtTime(tone.frequencyEnd, end);
    }
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(tone.level ?? 0.2, start + Math.min(0.008, tone.duration / 4));
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(envelope);
    envelope.connect(getAudioBus(context));
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(start);
    oscillator.stop(end);
  } catch {
    // A browser-specific Web Audio limitation must never block saving a movement.
  }
}

function scheduleTransient(context: AudioContext, transient: Transient = {}) {
  try {
    const duration = transient.duration ?? 0.016;
    const start = context.currentTime + (transient.offset ?? 0);
    const end = start + duration;
    const sampleCount = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, sampleCount, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = (Math.random() * 2 - 1) * (1 - index / samples.length);
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    filter.type = transient.filter ?? 'lowpass';
    filter.frequency.setValueAtTime(transient.frequency ?? 2_600, start);
    if (transient.quality) filter.Q.setValueAtTime(transient.quality, start);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(transient.level ?? 0.1, start + Math.min(0.004, duration / 4));
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    source.buffer = buffer;
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(getAudioBus(context));
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      envelope.disconnect();
    };
    source.start(start);
    source.stop(end);
  } catch {
    // A transient adds texture only; skip it if this browser does not support it.
  }
}

function scheduleSound(context: AudioContext, sound: ConfirmationSoundId) {
  switch (sound) {
    case 'cash-register':
      scheduleTransient(context, { duration: 0.018, level: 0.1, filter: 'bandpass', frequency: 2_400, quality: 1.2 });
      scheduleTone(context, { offset: 0, frequency: 784, duration: 0.2, level: 0.2 });
      scheduleTone(context, { offset: 0.004, frequency: 1_568, duration: 0.24, level: 0.14 });
      scheduleTone(context, { offset: 0.008, frequency: 2_637, duration: 0.17, level: 0.075 });
      scheduleTone(context, { offset: 0.012, frequency: 3_136, duration: 0.12, level: 0.05 });
      break;
    case 'electronic':
      scheduleTone(context, { offset: 0, frequency: 587, duration: 0.08, level: 0.21, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.07, frequency: 880, duration: 0.1, level: 0.22, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.16, frequency: 1_175, duration: 0.14, level: 0.21, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.16, frequency: 1_760, duration: 0.1, level: 0.06 });
      break;
    case 'funny':
      scheduleTone(context, { offset: 0, frequency: 659, frequencyEnd: 880, duration: 0.075, level: 0.2, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.073, frequency: 880, frequencyEnd: 587, duration: 0.095, level: 0.22, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.165, frequency: 587, frequencyEnd: 988, duration: 0.11, level: 0.22, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.25, frequency: 1_318, frequencyEnd: 1_047, duration: 0.1, level: 0.09 });
      break;
    case 'nature':
      scheduleTransient(context, { duration: 0.015, level: 0.065, filter: 'bandpass', frequency: 2_000, quality: 1.1 });
      scheduleTone(context, { offset: 0, frequency: 1_047, frequencyEnd: 659, duration: 0.16, level: 0.19 });
      scheduleTone(context, { offset: 0.005, frequency: 1_568, frequencyEnd: 988, duration: 0.12, level: 0.065 });
      scheduleTone(context, { offset: 0.035, frequency: 523, duration: 0.17, level: 0.13, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.09, frequency: 784, duration: 0.12, level: 0.08 });
      break;
    case 'lightning':
      scheduleTransient(context, { duration: 0.017, level: 0.11, filter: 'highpass', frequency: 1_600 });
      scheduleTone(context, { offset: 0, frequency: 1_648, frequencyEnd: 523, duration: 0.12, level: 0.21, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.008, frequency: 2_079, frequencyEnd: 830, duration: 0.09, level: 0.075 });
      scheduleTone(context, { offset: 0.025, frequency: 415, duration: 0.12, level: 0.13, waveform: 'triangle' });
      break;
    case 'default':
    default:
      scheduleTransient(context, { duration: 0.014, level: 0.08, filter: 'lowpass', frequency: 2_800 });
      scheduleTone(context, { offset: 0.008, frequency: 494, duration: 0.125, level: 0.19, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.092, frequency: 698, duration: 0.15, level: 0.19 });
      scheduleTone(context, { offset: 0.17, frequency: 988, duration: 0.21, level: 0.18, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.17, frequency: 1_482, duration: 0.12, level: 0.055 });
      break;
  }
}

/**
 * Starts/resumes Web Audio synchronously from the caller's tap/click handler,
 * then schedules the notes immediately without waiting for the resume promise.
 */
export function playConfirmationSound(soundId: ConfirmationSoundId = DEFAULT_CONFIRMATION_SOUND) {
  try {
    if (typeof window === 'undefined') return;
    const AudioContextConstructor = window.AudioContext
      || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;

    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new AudioContextConstructor();
      sharedAudioBus = undefined;
    }

    const context = sharedAudioContext;
    if (context.state !== 'running') {
      try {
        // Calling resume itself (not awaiting it) must stay in the user gesture.
        const resumeResult = context.resume();
        if (resumeResult && typeof resumeResult.catch === 'function') {
          void resumeResult.catch(() => undefined);
        }
      } catch {
        // Keep the valid movement action successful if autoplay policy blocks audio.
      }
    }

    scheduleSound(context, isConfirmationSound(soundId) ? soundId : DEFAULT_CONFIRMATION_SOUND);
  } catch {
    // Unsupported audio devices and browser APIs must not affect registration.
  }
}
