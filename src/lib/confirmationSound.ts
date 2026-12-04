let sharedAudioContext: AudioContext | undefined;

/** Play a short, soft two-note confirmation after the user submits a movement. */
export function playConfirmationSound() {
  try {
    const AudioContextConstructor = window.AudioContext
      || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;

    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new AudioContextConstructor();
    }

    const context = sharedAudioContext;
    const play = () => {
      try {
        const master = context.createGain();
        master.gain.setValueAtTime(0.72, context.currentTime);
        master.connect(context.destination);

        const start = context.currentTime;
        const notes = [
          { offset: 0, frequency: 620 },
          { offset: 0.085, frequency: 830 },
        ];

        notes.forEach(({ offset, frequency }, index) => {
          const noteStart = start + offset;
          const noteEnd = noteStart + 0.095;
          const oscillator = context.createOscillator();
          const envelope = context.createGain();
          oscillator.type = 'sine';
          oscillator.frequency.setValueAtTime(frequency, noteStart);
          envelope.gain.setValueAtTime(0.0001, noteStart);
          envelope.gain.linearRampToValueAtTime(0.045, noteStart + 0.012);
          envelope.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
          oscillator.connect(envelope);
          envelope.connect(master);
          oscillator.onended = () => {
            oscillator.disconnect();
            envelope.disconnect();
            if (index === notes.length - 1) master.disconnect();
          };
          oscillator.start(noteStart);
          oscillator.stop(noteEnd);
        });
      } catch {
        // Playback is decorative; never interrupt a valid movement registration.
      }
    };

    // AudioContext is first created/resumed only from the submit gesture, which
    // is permitted by browsers' autoplay policies. A rejected resume is harmless.
    const ready = context.state === 'suspended' ? context.resume() : Promise.resolve();
    void ready.then(play).catch(() => undefined);
  } catch {
    // Unsupported audio devices and browser APIs must not affect registration.
  }
}
