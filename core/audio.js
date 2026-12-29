(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});
  let ac = null;
  let bgmTimer = null;
  let bgmStep = 0;

  function ctx() {
    if (!ac && (root.AudioContext || root.webkitAudioContext)) {
      const C = root.AudioContext || root.webkitAudioContext;
      ac = new C();
    }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }

  function sfxMuted() {
    return PB.State && PB.State.isMuted();
  }

  function bgmMuted() {
    if (!PB.State) return true;
    return PB.State.isMuted() || PB.State.isMusicMuted();
  }

  function tone(freq, dur, type, vol, delay, slide, forceChannel) {
    if (forceChannel === 'bgm' ? bgmMuted() : sfxMuted()) return;
    const c = ctx();
    if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.06, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.025);
  }

  function noise(dur, vol) {
    if (sfxMuted()) return;
    const c = ctx();
    if (!c) return;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1750;
    filt.Q.value = 1.4;
    const gain = c.createGain();
    gain.gain.value = vol || 0.09;
    src.connect(filt);
    filt.connect(gain);
    gain.connect(c.destination);
    src.start();
  }

  // Melodía chiptune cálida estilo taller GBA / Stardew (pentatónica en Fa mayor, muy discreta)
  const MELODY = [
    349.23, 0, 440.00, 523.25, 587.33, 0, 523.25, 440.00,
    392.00, 0, 440.00, 523.25, 440.00, 0, 349.23, 0,
    349.23, 440.00, 523.25, 659.25, 587.33, 523.25, 440.00, 0,
    392.00, 440.00, 349.23, 0, 293.66, 349.23, 0, 0,
  ];
  const BASS = [
    174.61, 0, 0, 0, 146.83, 0, 0, 0,
    130.81, 0, 0, 0, 174.61, 0, 130.81, 0,
    174.61, 0, 0, 0, 146.83, 0, 0, 0,
    196.00, 0, 130.81, 0, 174.61, 0, 0, 0,
  ];

  function tickBgm() {
    if (bgmMuted()) return;
    const c = ctx();
    if (!c || c.state !== 'running') return;
    const idx = bgmStep % MELODY.length;
    const m = MELODY[idx];
    const b = BASS[idx];
    if (m > 0) tone(m, 0.21, 'triangle', 0.015, 0, null, 'bgm');
    if (b > 0) tone(b, 0.28, 'sine', 0.013, 0, null, 'bgm');
    bgmStep++;
  }

  function ensureBgm() {
    if (bgmMuted()) {
      stopBgm();
      return;
    }
    ctx();
    if (!bgmTimer) {
      bgmTimer = root.setInterval(tickBgm, 270);
    }
  }

  function stopBgm() {
    if (bgmTimer) {
      root.clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  PB.Audio = {
    unlock: () => { ensureBgm(); },
    syncBgm: () => { if (bgmMuted()) stopBgm(); else ensureBgm(); },
    click: () => { ensureBgm(); tone(780, 0.028, 'triangle', 0.045, 0, 440); },
    blip: (who) => {
      if (sfxMuted()) return;
      const salt = ((Date.now() * 13) % 90);
      if (who === 'ada') tone(440 + salt, 0.028, 'triangle', 0.026, 0, 480 + salt * 0.5);
      else tone(660 + salt * 1.3, 0.026, 'sine', 0.024, 0, 740 + salt * 0.7);
    },
    inspect: () => { ensureBgm(); tone(587.33, 0.045, 'sine', 0.04, 0, 880); },
    snap: () => {
      ensureBgm();
      tone(620, 0.035, 'triangle', 0.065, 0, 980);
      tone(1240, 0.045, 'sine', 0.045, 0.015, 880);
    },
    solder: () => {
      ensureBgm();
      noise(0.08, 0.045);
      tone(520, 0.06, 'triangle', 0.045, 0, 1040);
      tone(1046.5, 0.08, 'sine', 0.04, 0.04, 1318.5);
    },
    warn: () => {
      ensureBgm();
      tone(280, 0.07, 'square', 0.035, 0, 190);
    },
    pop: () => { ensureBgm(); tone(480, 0.05, 'sine', 0.04, 0, 720); },
    step: () => { ensureBgm(); tone(330, 0.045, 'triangle', 0.06, 0, 420); },
    transfer: () => {
      tone(520, 0.055, 'sine', 0.045, 0, 660);
      tone(680, 0.07, 'triangle', 0.04, 0.04, 880);
    },
    spark: () => {
      ensureBgm();
      noise(0.22, 0.13);
      tone(180, 0.22, 'sawtooth', 0.09, 0, 52);
      tone(95, 0.18, 'square', 0.05, 0.05, 42);
    },
    star: (n) => {
      const f = n === 1 ? 659.25 : n === 2 ? 783.99 : 1046.5;
      tone(f, 0.13, 'triangle', 0.085, (n - 1) * 0.085);
    },
    ok: () => {
      ensureBgm();
      tone(523.25, 0.09, 'triangle', 0.08, 0);
      tone(659.25, 0.09, 'triangle', 0.08, 0.07);
      tone(783.99, 0.11, 'triangle', 0.09, 0.14);
      tone(1046.5, 0.30, 'sine', 0.10, 0.21);
      tone(1318.5, 0.24, 'triangle', 0.055, 0.28);
    },
    fanfare: () => {
      ensureBgm();
      const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5];
      const times = [0, 0.08, 0.16, 0.24, 0.38, 0.48, 0.60];
      notes.forEach((f, i) => tone(f, i === 6 ? 0.42 : 0.11, i >= 5 ? 'sine' : 'triangle', 0.09, times[i]));
    },
    fail: () => {
      ensureBgm();
      tone(210, 0.11, 'sawtooth', 0.055, 0, 145);
      tone(155, 0.15, 'sawtooth', 0.055, 0.11, 105);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
