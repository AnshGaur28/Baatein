let audio = null;

// Two short notes. Browsers keep it silent until the person has clicked somewhere.
export function chime() {
  try {
    audio ??= new AudioContext();
    audio.resume();
    [660, 880].forEach((frequency, index) => {
      const at = audio.currentTime + index * 0.12;
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.08, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      note.connect(volume).connect(audio.destination);
      note.start(at);
      note.stop(at + 0.3);
    });
  } catch {
    // No sound then. The badge still shows the message.
  }
}
