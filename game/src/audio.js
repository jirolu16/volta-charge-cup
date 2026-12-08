// All sound is synthesized with WebAudio: no audio files, nothing to download.
// A kick is a short low thump, a pass a soft tick, the whistle two tones, and a
// goal is a burst of filtered noise (the crowd) over a rising chord.
export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context === null) {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        context = new AudioContext();
      } catch {
        context = null;
      }
    }
    if (context !== null && context.state === 'suspended') context.resume();
    return context;
  }

  function tone(freq, dur, type, gainValue, slideTo) {
    const ctx = ensure();
    if (ctx === null || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  function noise(dur, gainValue, filterFreq) {
    const ctx = ensure();
    if (ctx === null || muted) return;
    const length = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    kick(charged) {
      tone(charged ? 130 : 95, 0.12, 'sine', 0.5, 45);
      noise(0.05, 0.2, 900);
    },
    pass() {
      tone(420, 0.06, 'triangle', 0.22, 300);
    },
    whistle(long) {
      tone(2350, long ? 0.7 : 0.22, 'square', 0.12);
      if (long) tone(2350, 0.5, 'square', 0.12);
    },
    goal() {
      noise(1.4, 0.5, 1100);
      tone(523, 0.35, 'triangle', 0.25);
      tone(659, 0.35, 'triangle', 0.25);
      tone(784, 0.6, 'triangle', 0.28);
    },
    save() {
      tone(300, 0.15, 'sawtooth', 0.18, 140);
      noise(0.3, 0.25, 700);
    },
    tackle() {
      noise(0.12, 0.3, 500);
    },
  };
}
