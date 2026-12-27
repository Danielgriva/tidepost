/* Tidepost — Optimized Calm Coastal Music & Harbor Soundscape
 * Engineered for zero-lag, crackle-free playback on both mobile and desktop:
 * - Uses { latencyHint: "playback" } for comfortable mobile audio buffering.
 * - Replaces heavy stereo FFT ConvolverNode with a lightweight cross-coupled
 *   warm stereo delay space (~100x lower mobile audio-thread CPU, <1ms init).
 * - Cleans up every oscillator/gain via onended disconnect + caps polyphony.
 * - Suspends AudioContext automatically when muted, tab-hidden, or ducked for
 *   dedicated lantern songs so mobile never fights dual audio pipelines.
 */

window.Tidepost = window.Tidepost || {};

(function () {
  // Serene D-major coastal pentatonic scale (Hz) for water touches & melody
  const PENTATONIC = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99];

  // Warm nostalgic progression: Dmaj9 -> Bm9 -> Gmaj9 -> A6sus4
  const CHORD_PROGRESSION = [
    {
      pad: [146.83, 220.0, 329.63, 369.99],
      melody: [440.0, 493.88, 587.33, 659.25, 739.99, 880.0]
    },
    {
      pad: [123.47, 185.0, 220.0, 293.66],
      melody: [369.99, 440.0, 493.88, 587.33, 659.25, 739.99]
    },
    {
      pad: [98.0, 146.83, 220.0, 246.94],
      melody: [329.63, 369.99, 440.0, 493.88, 587.33, 739.99]
    },
    {
      pad: [110.0, 146.83, 164.81, 369.99],
      melody: [329.63, 440.0, 493.88, 587.33, 659.25, 739.99]
    }
  ];

  const ATMO_AUDIO = {
    "midnight": { waterFreq: 245, waterGain: 0.026, rainGain: 0.0 },
    "pre-dawn": { waterFreq: 230, waterGain: 0.026, rainGain: 0.0 },
    "first-light": { waterFreq: 360, waterGain: 0.025, rainGain: 0.0 },
    "morning": { waterFreq: 420, waterGain: 0.026, rainGain: 0.0 },
    "daylight": { waterFreq: 450, waterGain: 0.028, rainGain: 0.0 },
    "golden-hour": { waterFreq: 380, waterGain: 0.029, rainGain: 0.0 },
    "sunset": { waterFreq: 330, waterGain: 0.030, rainGain: 0.0 },
    "blue-hour": { waterFreq: 300, waterGain: 0.032, rainGain: 0.0 },
    "starlight": { waterFreq: 265, waterGain: 0.028, rainGain: 0.0 },
    "soft-rain": { waterFreq: 350, waterGain: 0.028, rainGain: 0.034 },
    "still-mist": { waterFreq: 220, waterGain: 0.026, rainGain: 0.0 }
  };

  const MAX_ACTIVE_VOICES = 10;

  class HarborAudio {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.ducked = false;
      this.atmosphere = "blue-hour";

      this.masterGain = null;
      this.musicBus = null;
      this.pianoBus = null;
      this.waterFilter = null;
      this.waterGain = null;
      this.rainGain = null;
      this.rainStarted = false;

      this.chordIndex = 0;
      this.chordTimer = null;
      this.melodyTimer = null;
      this.suspendTimer = null;
      this.lastMelodyFreq = 0;
      this.activeVoices = 0;
      this.lastRippleTime = 0;

      this.ignitionNodes = null;

      this._bindVisibility();
    }

    _bindVisibility() {
      document.addEventListener("visibilitychange", () => {
        if (!this.ctx) return;
        if (document.hidden) {
          this._stopMusicLoops();
          if (this.ctx.state === "running") {
            this.ctx.suspend().catch(() => {});
          }
        } else if (this.enabled && !this.ducked) {
          if (this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
          }
          this._startMusicLoops();
        }
      });
    }

    _cancelPendingSuspend() {
      if (this.suspendTimer) {
        clearTimeout(this.suspendTimer);
        this.suspendTimer = null;
      }
    }

    _scheduleSuspend(delayMs = 420) {
      this._cancelPendingSuspend();
      this.suspendTimer = setTimeout(() => {
        this.suspendTimer = null;
        if (!this.ctx) return;
        if ((!this.enabled || this.ducked) && this.ctx.state === "running") {
          this.ctx.suspend().catch(() => {});
        }
      }, delayMs);
    }

    _ensureContext() {
      this._cancelPendingSuspend();
      if (this.ctx) {
        if (this.ctx.state === "suspended" && !document.hidden) {
          this.ctx.resume().catch(() => {});
        }
        return true;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      try {
        try {
          this.ctx = new AudioCtx({ latencyHint: "playback" });
        } catch (_) {
          this.ctx = new AudioCtx();
        }

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.0001;
        this.masterGain.connect(this.ctx.destination);

        // Warm musical bus -> Dry + Lightweight Stereo Cross-Delay Hall Space
        // (Zero convolution FFT cost -> silky smooth on mobile audio threads!)
        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = 0.9;

        const dryGain = this.ctx.createGain();
        dryGain.gain.value = 0.76;
        this.musicBus.connect(dryGain);
        dryGain.connect(this.masterGain);

        const delayL = this.ctx.createDelay(0.6);
        const delayR = this.ctx.createDelay(0.6);
        delayL.delayTime.value = 0.27;
        delayR.delayTime.value = 0.41;

        const dampL = this.ctx.createBiquadFilter();
        dampL.type = "lowpass";
        dampL.frequency.value = 1480;

        const dampR = this.ctx.createBiquadFilter();
        dampR.type = "lowpass";
        dampR.frequency.value = 1320;

        const fbL = this.ctx.createGain();
        const fbR = this.ctx.createGain();
        fbL.gain.value = 0.36;
        fbR.gain.value = 0.36;

        const wetGain = this.ctx.createGain();
        wetGain.gain.value = 0.38;

        this.musicBus.connect(delayL);
        this.musicBus.connect(delayR);
        delayL.connect(dampL);
        delayR.connect(dampR);

        // Cross-feedback for lush, organic stereo bloom
        dampL.connect(fbL);
        fbL.connect(delayR);
        dampR.connect(fbR);
        fbR.connect(delayL);

        dampL.connect(wetGain);
        dampR.connect(wetGain);
        wetGain.connect(this.masterGain);

        // Shared felt-piano lowpass bus (avoids creating a BiquadFilter per note!)
        this.pianoBus = this.ctx.createBiquadFilter();
        this.pianoBus.type = "lowpass";
        this.pianoBus.frequency.value = 1350;
        this.pianoBus.Q.value = 0.5;
        this.pianoBus.connect(this.musicBus);

        // Defer ambient noise buffer synthesis slightly so first tap never blocks UI
        setTimeout(() => {
          if (this.ctx && !this.waterFilter) {
            this._setupWaterBed();
          }
        }, 60);
        return true;
      } catch (_) {
        return false;
      }
    }

    _createSeamlessNoiseBuffer(seconds, brown = true) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * seconds);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);

      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        if (brown) {
          last = (last + 0.025 * white) / 1.025;
          data[i] = last * 3.0;
        } else {
          last = last * 0.72 + white * 0.28;
          data[i] = last * 0.88;
        }
      }

      // Smooth 0.18s boundary crossfade so shorter loops never click
      const fadeLen = Math.min(Math.floor(sampleRate * 0.18), Math.floor(length * 0.2));
      for (let i = 0; i < fadeLen; i++) {
        const t = i / fadeLen;
        const idxEnd = length - fadeLen + i;
        data[idxEnd] = data[idxEnd] * (1 - t) + data[i] * t;
      }
      return buffer;
    }

    _setupWaterBed() {
      const now = this.ctx.currentTime;

      // Soft coastal harbor water bed (compact 1.6s seamless loop)
      const waterSource = this.ctx.createBufferSource();
      waterSource.buffer = this._createSeamlessNoiseBuffer(1.6, true);
      waterSource.loop = true;

      this.waterFilter = this.ctx.createBiquadFilter();
      this.waterFilter.type = "lowpass";
      this.waterFilter.frequency.value = 300;
      this.waterFilter.Q.value = 0.7;

      const lfo = this.ctx.createOscillator();
      const lfoDepth = this.ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.value = 0.11;
      lfoDepth.gain.value = 70;
      lfo.connect(lfoDepth);
      lfoDepth.connect(this.waterFilter.frequency);
      lfo.start(now);

      this.waterGain = this.ctx.createGain();
      this.waterGain.gain.value = 0.032;

      waterSource.connect(this.waterFilter);
      this.waterFilter.connect(this.waterGain);
      this.waterGain.connect(this.masterGain);
      waterSource.start(now);

      this._applyAtmosphereParams(0.05);
    }

    _ensureRainBed() {
      if (this.rainStarted || !this.ctx || !this.masterGain) return;
      this.rainStarted = true;
      const now = this.ctx.currentTime;

      const rainSource = this.ctx.createBufferSource();
      rainSource.buffer = this._createSeamlessNoiseBuffer(1.8, false);
      rainSource.loop = true;

      const rainBand = this.ctx.createBiquadFilter();
      rainBand.type = "bandpass";
      rainBand.frequency.value = 1850;
      rainBand.Q.value = 0.65;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0;

      rainSource.connect(rainBand);
      rainBand.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSource.start(now);
    }

    _applyAtmosphereParams(rampSeconds = 2.0) {
      if (!this.ctx || !this.waterFilter) return;
      const cfg = ATMO_AUDIO[this.atmosphere] || ATMO_AUDIO["blue-hour"];
      const now = this.ctx.currentTime;
      this.waterFilter.frequency.setTargetAtTime(cfg.waterFreq, now, rampSeconds * 0.45);
      this.waterGain.gain.setTargetAtTime(cfg.waterGain, now, rampSeconds * 0.45);

      if (cfg.rainGain > 0.001) {
        this._ensureRainBed();
      }
      if (this.rainGain) {
        this.rainGain.gain.setTargetAtTime(cfg.rainGain, now, rampSeconds * 0.45);
      }
    }

    // =========================================================================
    // Calm Generative Coastal Music (Warm Pad + Sparse Felt Piano)
    // =========================================================================

    _startMusicLoops() {
      this._stopMusicLoops();
      if (!this.enabled || this.ducked || document.hidden || !this.ctx) return;

      const triggerChord = () => {
        if (!this.enabled || this.ducked || document.hidden) return;
        const chord = CHORD_PROGRESSION[this.chordIndex % CHORD_PROGRESSION.length];
        this._playPadChord(chord.pad, 9.8);
        this.chordIndex = (this.chordIndex + 1) % CHORD_PROGRESSION.length;
        this.chordTimer = setTimeout(triggerChord, 8600);
      };

      const triggerMelody = () => {
        if (!this.enabled || this.ducked || document.hidden) return;
        const activeIdx = (this.chordIndex - 1 + CHORD_PROGRESSION.length) % CHORD_PROGRESSION.length;
        const pool = CHORD_PROGRESSION[activeIdx].melody;
        let pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick === this.lastMelodyFreq && pool.length > 1) {
          pick = pool[(pool.indexOf(pick) + 1) % pool.length];
        }
        this.lastMelodyFreq = pick;

        this._playFeltPianoNote(pick, { volume: 0.046 + Math.random() * 0.016, duration: 3.6 });

        // Occasional tender answering note a gentle breath later
        if (Math.random() < 0.38) {
          const second = pool[Math.floor(Math.random() * pool.length)];
          const delaySec = 0.78 + Math.random() * 0.62;
          this._playFeltPianoNote(second, {
            volume: 0.032 + Math.random() * 0.012,
            duration: 3.8,
            delay: delaySec
          });
        }

        const nextMs = 2800 + Math.random() * 2800;
        this.melodyTimer = setTimeout(triggerMelody, nextMs);
      };

      triggerChord();
      this.melodyTimer = setTimeout(triggerMelody, 1400);
    }

    _stopMusicLoops() {
      if (this.chordTimer) {
        clearTimeout(this.chordTimer);
        this.chordTimer = null;
      }
      if (this.melodyTimer) {
        clearTimeout(this.melodyTimer);
        this.melodyTimer = null;
      }
    }

    _playPadChord(freqs, duration) {
      if (!this.ctx || !this.musicBus || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime + 0.02;

      const chordFilter = this.ctx.createBiquadFilter();
      chordFilter.type = "lowpass";
      chordFilter.frequency.setValueAtTime(490, now);
      chordFilter.frequency.linearRampToValueAtTime(640, now + duration * 0.45);
      chordFilter.frequency.linearRampToValueAtTime(420, now + duration);

      const chordGain = this.ctx.createGain();
      chordGain.gain.setValueAtTime(0.0001, now);
      chordGain.gain.linearRampToValueAtTime(0.034, now + 2.8);
      chordGain.gain.setValueAtTime(0.034, now + duration - 3.2);
      chordGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      chordFilter.connect(chordGain);
      chordGain.connect(this.musicBus);

      let remaining = freqs.length;
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(f, now);
        osc.detune.setValueAtTime((idx % 2 === 0 ? 1 : -1) * 3.0, now);

        const voiceGain = this.ctx.createGain();
        voiceGain.gain.value = idx === 0 ? 0.34 : 0.21;

        osc.connect(voiceGain);
        voiceGain.connect(chordFilter);

        osc.onended = () => {
          try {
            osc.disconnect();
            voiceGain.disconnect();
          } catch (_) {}
          remaining -= 1;
          if (remaining <= 0) {
            try {
              chordFilter.disconnect();
              chordGain.disconnect();
            } catch (_) {}
          }
        };

        osc.start(now);
        osc.stop(now + duration + 0.08);
      });
    }

    _playFeltPianoNote(freq, { volume = 0.048, duration = 3.4, delay = 0 } = {}) {
      if (!this.enabled || this.ducked || !this.ctx || !this.pianoBus) return;
      if (this.ctx.state !== "running") return;
      if (this.activeVoices >= MAX_ACTIVE_VOICES) return;

      const now = this.ctx.currentTime + delay + 0.015;
      this.activeVoices += 1;

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();

      osc1.type = "sine";
      osc1.frequency.setValueAtTime(freq, now);

      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 2, now);

      const g2 = this.ctx.createGain();
      g2.gain.setValueAtTime(0.13, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.42);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(volume, now + 0.032);
      env.gain.exponentialRampToValueAtTime(volume * 0.34, now + 0.75);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc1.connect(env);
      osc2.connect(g2);
      g2.connect(env);
      env.connect(this.pianoBus);

      osc1.onended = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
        try {
          osc1.disconnect();
          osc2.disconnect();
          g2.disconnect();
          env.disconnect();
        } catch (_) {}
      };

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + duration + 0.06);
      osc2.stop(now + duration + 0.06);
    }

    // =========================================================================
    // Public Controls & Interactive Sound Moments
    // =========================================================================

    setEnabled(next) {
      this.enabled = Boolean(next);
      if (this.enabled) {
        if (!this._ensureContext()) {
          this.enabled = false;
          return false;
        }
        if (this.ducked) return true;
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.88, now, 0.48);
        this._applyAtmosphereParams(0.8);
        this._startMusicLoops();
      } else {
        this._stopMusicLoops();
        this.cancelIgnition();
        if (this.ctx && this.masterGain) {
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setTargetAtTime(0.0001, now, 0.12);
          this._scheduleSuspend(380);
        }
      }
      return this.enabled;
    }

    setDucked(isDucked) {
      const next = Boolean(isDucked);
      if (next === this.ducked) return;
      this.ducked = next;
      if (!this.enabled || !this.ctx || !this.masterGain) return;

      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);

      if (this.ducked) {
        // Pause procedural synthesis & suspend AudioContext while a dedicated lantern song plays
        // so mobile devices never crackle from dual Web Audio + HTML5 audio decoding!
        this._stopMusicLoops();
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.1);
        this._scheduleSuspend(340);
      } else {
        this._cancelPendingSuspend();
        if (this.ctx.state === "suspended" && !document.hidden) {
          this.ctx.resume().catch(() => {});
        }
        this.masterGain.gain.setTargetAtTime(0.88, now, 0.35);
        this._startMusicLoops();
      }
    }

    setAtmosphere(atmoId) {
      this.atmosphere = atmoId;
      this._applyAtmosphereParams(2.4);
    }

    playRipple(normX = 0.5) {
      if (!this.enabled || this.ducked) return;
      const nowMs = performance.now();
      if (nowMs - this.lastRippleTime < 130) return;
      this.lastRippleTime = nowMs;

      const idx = Math.min(
        PENTATONIC.length - 1,
        Math.max(0, Math.floor(normX * PENTATONIC.length))
      );
      const baseFreq = PENTATONIC[idx] * (0.996 + Math.random() * 0.008);
      this._playFeltPianoNote(baseFreq, { volume: 0.058, duration: 2.5 });
    }

    startIgnition() {
      if (!this.enabled || this.ducked || !this._ensureContext()) return;
      this.cancelIgnition();
      const now = this.ctx.currentTime + 0.01;

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc1.type = "triangle";
      osc1.frequency.setValueAtTime(146.83, now);
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(220.0, now);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(260, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.04, now + 0.35);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);

      osc1.onended = () => {
        try {
          osc1.disconnect();
          osc2.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch (_) {}
      };

      osc1.start(now);
      osc2.start(now);

      this.ignitionNodes = { osc1, osc2, filter, gain };
    }

    updateIgnition(progress) {
      if (!this.ignitionNodes || !this.ctx) return;
      const now = this.ctx.currentTime;
      const p = Math.max(0, Math.min(1, progress));
      this.ignitionNodes.filter.frequency.setTargetAtTime(260 + p * 650, now, 0.06);
      this.ignitionNodes.gain.gain.setTargetAtTime(0.036 + p * 0.046, now, 0.06);
    }

    cancelIgnition() {
      if (!this.ignitionNodes || !this.ctx) return;
      const { osc1, osc2, gain } = this.ignitionNodes;
      this.ignitionNodes = null;
      const now = this.ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.06);
        osc1.stop(now + 0.25);
        osc2.stop(now + 0.25);
      } catch (_) {}
    }

    completeIgnition() {
      this.cancelIgnition();
      if (!this.enabled || this.ducked) return;
      this._playFeltPianoNote(293.66, { volume: 0.07, duration: 3.1, delay: 0.0 });
      this._playFeltPianoNote(440.0, { volume: 0.062, duration: 3.3, delay: 0.16 });
      this._playFeltPianoNote(739.99, { volume: 0.046, duration: 3.6, delay: 0.32 });
    }

    playWitness() {
      if (!this.enabled || this.ducked) return;
      this._playFeltPianoNote(440.0, { volume: 0.056, duration: 2.6, delay: 0.0 });
      this._playFeltPianoNote(587.33, { volume: 0.05, duration: 2.9, delay: 0.2 });
    }

    playDissolve() {
      if (!this.enabled || this.ducked) return;
      this._playFeltPianoNote(659.25, { volume: 0.042, duration: 2.8, delay: 0.0 });
      this._playFeltPianoNote(493.88, { volume: 0.038, duration: 3.0, delay: 0.24 });
      this._playFeltPianoNote(369.99, { volume: 0.034, duration: 3.2, delay: 0.48 });
    }
  }

  window.Tidepost.HarborAudio = HarborAudio;
})();
