// audio-engine.js — original WebAudio sound: piston engine, wind, ring
// chime, crate thud, stall warner. No audio files, everything synthesized.
export function createAudio() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 620;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    // Wind: looping filtered noise.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(ctx.destination);
    wind.start();
    return true;
  }

  function tone(freq, dur, type = "sine", gain = 0.16, when = 0, slideTo = null) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  return {
    unlock() { ensure(); },
    setMuted(m) { muted = m; if (engineGain) engineGain.gain.value = 0; if (windGain) windGain.gain.value = 0; },
    get muted() { return muted; },
    update(plane, flying) {
      if (!ctx || muted) return;
      const rpm = 46 + plane.throttle * 92 + plane.speed * 0.22;
      engineOsc.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.028 + plane.throttle * 0.05 : 0, ctx.currentTime, 0.1);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.07, plane.speed / 1400) : 0, ctx.currentTime, 0.15);
    },
    ring() { tone(880, 0.28, "sine", 0.18); tone(1318, 0.4, "sine", 0.16, 0.09); },
    cargoHit() { tone(659, 0.22, "triangle", 0.2); tone(988, 0.42, "triangle", 0.2, 0.12); },
    thud() { tone(92, 0.32, "sine", 0.3, 0, 46); },
    crash() { tone(160, 0.7, "sawtooth", 0.22, 0, 38); tone(70, 0.9, "sine", 0.32, 0, 34); },
    stall() { tone(1180, 0.16, "square", 0.05); },
    click() { tone(520, 0.07, "triangle", 0.1); },
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, "triangle", 0.18, i * 0.14));
    },
  };
}
