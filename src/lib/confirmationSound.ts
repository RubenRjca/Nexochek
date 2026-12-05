import type { ConfirmationSoundId } from '../types';

let sharedAudioContext: AudioContext | undefined;

export const DEFAULT_CONFIRMATION_SOUND: ConfirmationSoundId = 'default';

export const CONFIRMATION_SOUND_OPTIONS: ReadonlyArray<{
  id: ConfirmationSoundId;
  name: string;
  detail: string;
}> = [
  { id: 'default', name: 'Predeterminado', detail: 'Un impulso suave y dos notas cálidas que ascienden.' },
  { id: 'clean-pulse', name: 'Pulso limpio', detail: 'Un tono corto, claro y discreto.' },
  { id: 'double-tap', name: 'Doble toque', detail: 'Dos pulsos breves y ágiles.' },
  { id: 'light-chord', name: 'Acorde ligero', detail: 'Un acorde breve y agradable al sumar.' },
  { id: 'playful-spark', name: 'Cómico / chispa', detail: 'Un guiño divertido y muy corto para no interrumpir.' },
];

export function isConfirmationSound(value: unknown): value is ConfirmationSoundId {
  return CONFIRMATION_SOUND_OPTIONS.some((option) => option.id === value);
}

type Tone = {
  offset: number;
  frequency: number;
  duration: number;
  level?: number;
  waveform?: OscillatorType;
  frequencyEnd?: number;
};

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
    envelope.gain.exponentialRampToValueAtTime(tone.level || 0.04, start + Math.min(0.009, tone.duration / 4));
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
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

function scheduleSoftImpulse(context: AudioContext) {
  try {
    const duration = 0.018;
    const start = context.currentTime;
    const buffer = context.createBuffer(1, Math.max(1, Math.floor(context.sampleRate * duration)), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = (Math.random() * 2 - 1) * (1 - index / samples.length);
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1_800, start);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(0.025, start + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.buffer = buffer;
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(context.destination);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      envelope.disconnect();
    };
    source.start(start);
    source.stop(start + duration);
  } catch {
    // The transient is decorative; skip it if this browser does not support it.
  }
}

function scheduleSound(context: AudioContext, sound: ConfirmationSoundId) {
  switch (sound) {
    case 'clean-pulse':
      scheduleTone(context, { offset: 0, frequency: 720, duration: 0.105, level: 0.042 });
      break;
    case 'double-tap':
      scheduleTone(context, { offset: 0, frequency: 650, duration: 0.065, level: 0.04 });
      scheduleTone(context, { offset: 0.092, frequency: 760, duration: 0.062, level: 0.04 });
      break;
    case 'light-chord':
      [523.25, 659.25, 783.99].forEach((frequency) => {
        scheduleTone(context, { offset: 0, frequency, duration: 0.17, level: 0.022 });
      });
      break;
    case 'playful-spark':
      scheduleTone(context, { offset: 0, frequency: 690, frequencyEnd: 1_050, duration: 0.072, level: 0.038, waveform: 'triangle' });
      scheduleTone(context, { offset: 0.074, frequency: 1_020, frequencyEnd: 700, duration: 0.095, level: 0.033, waveform: 'triangle' });
      break;
    case 'default':
    default:
      scheduleSoftImpulse(context);
      scheduleTone(context, { offset: 0.006, frequency: 590, duration: 0.11, level: 0.04 });
      scheduleTone(context, { offset: 0.105, frequency: 790, duration: 0.12, level: 0.042 });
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
