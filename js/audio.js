/* Tidepost — Procedural Calm Coastal Music & Harbor Soundscape
 * Synthesizes a tender felt-piano & warm evolving ambient pad in D major
 * through a procedural hall reverb, layered with soft harbor water & passing rain.
 * Zero external files — works 100% offline.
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
    "blue-hour": { waterFreq: 300, waterGain: 0.032, rainGain: 0.0 },
    "soft-rain": { waterFreq: 350, waterGain: 0.028, rainGain: 0.036 },
    "still-mist": { waterFreq: 220, waterGain: 0.026, rainGain: 0.0 },
    "first-light": { waterFreq: 390, waterGain: 0.024, rainGain: 0.0 }
  };

  class HarborAudio {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.atmosphere = "blue-hour";

      this.masterGain = null;
      this.musicBus = null;
      this.reverbNode = null;
      this.waterFilter = null;
      this.waterGain = null;
      this.rainGain = null;

      this.chordIndex = 0;
      this.chordTimer = null;
      this.melodyTimer = null;
      this.lastMelodyFreq = 0;

      this.ignitionNodes = null;
    }

    _ensureContext() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return true;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.0001;
        this.masterGain.connect(this.ctx.destination);

        // Warm musical bus (dry + lush procedural hall reverb)
        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = 0.9;

        const dryGain = this.ctx.createGain();
        dryGain.gain.value = 0.68;

        this.reverbNode = this.ctx.createConvolver();
        this.reverbNode.buffer = this._createReverbImpulse(3.4, 2.5);

        const wetFilter = this.ctx.createBiquadFilter();
        wetFilter.type = "lowpass";
        wetFilter.frequency.value = 1850;

        const wetGain = this.ctx.createGain();
        wetGain.gain.value = 0.54;

        this.musicBus.connect(dryGain);
        dryGain.connect(this.masterGain);

        this.musicBus.connect(this.reverbNode);
        this.reverbNode.connect(wetFilter);
        wetFilter.connect(wetGain);
        wetGain.connect(this.masterGain);

        this._setupAmbientBed();
        return true;
      } catch (_) {
        return false;
      }
    }

    _createReverbImpulse(duration, decay) {
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * duration);
      const impulse = this.ctx.createBuffer(2, length, rate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        let smooth = 0;
        for (let i = 0; i < length; i++) {
          const env = Math.pow(1 - i / length, decay);
          const white = Math.random() * 2 - 1;
          smooth = smooth * 0.62 + white * 0.38;
          data[i] = smooth * env;
        }
      }
      return impulse;
    }

    _createNoiseBuffer(seconds, brown = true) {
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
          data[i] = last * 0.9;
        }
      }
      return buffer;
    }

    _setupAmbientBed() {
      const now = this.ctx.currentTime;

      // Soft coastal harbor water bed
      const waterSource = this.ctx.createBufferSource();
      waterSource.buffer = this._createNoiseBuffer(6, true);
      waterSource.loop = true;

      this.waterFilter = this.ctx.createBiquadFilter();
      this.waterFilter.type = "lowpass";
      this.waterFilter.frequency.value = 300;
      this.waterFilter.Q.value = 0.7;

      const lfo = this.ctx.createOscillator();
      const lfoDepth = this.ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.value = 0.11;
      lfoDepth.gain.value = 75;
      lfo.connect(lfoDepth);
      lfoDepth.connect(this.waterFilter.frequency);
      lfo.start(now);

      this.waterGain = this.ctx.createGain();
      this.waterGain.gain.value = 0.032;

      waterSource.connect(this.waterFilter);
      this.waterFilter.connect(this.waterGain);
      this.waterGain.connect(this.masterGain);
      waterSource.start(now);

      // Gentle passing rain shimmer
      const rainSource = this.ctx.createBufferSource();
      rainSource.buffer = this._createNoiseBuffer(5, false);
      rainSource.loop = true;

      const rainBand = this.ctx.createBiquadFilter();
      rainBand.type = "bandpass";
      rainBand.frequency.value = 1850;
      rainBand.Q.value = 0.65;

      const rainShelf = this.ctx.createBiquadFilter();
      rainShelf.type = "lowpass";
      rainShelf.frequency.value = 3300;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0;

      rainSource.connect(rainBand);
      rainBand.connect(rainShelf);
      rainShelf.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSource.start(now);

      this._applyAtmosphereParams(0.05);
    }

    _applyAtmosphereParams(rampSeconds = 2.0) {
      if (!this.ctx || !this.waterFilter) return;
      const cfg = ATMO_AUDIO[this.atmosphere] || ATMO_AUDIO["blue-hour"];
      const now = this.ctx.currentTime;
      this.waterFilter.frequency.setTargetAtTime(cfg.waterFreq, now, rampSeconds * 0.45);
      this.waterGain.gain.setTargetAtTime(cfg.waterGain, now, rampSeconds * 0.45);
      this.rainGain.gain.setTargetAtTime(cfg.rainGain, now, rampSeconds * 0.45);
    }

    // =========================================================================
    // Calm Generative Coastal Music (Warm Pad + Sparse Felt Piano)
    // =========================================================================

    _startMusicLoops() {
      this._stopMusicLoops();
      if (!this.enabled || !this.ctx) return;

      const triggerChord = () => {
        if (!this.enabled) return;
        const chord = CHORD_PROGRESSION[this.chordIndex % CHORD_PROGRESSION.length];
        this._playPadChord(chord.pad, 10.6);
        this.chordIndex = (this.chordIndex + 1) % CHORD_PROGRESSION.length;
        this.chordTimer = setTimeout(triggerChord, 8600);
      };

      const triggerMelody = () => {
        if (!this.enabled) return;
        const activeIdx = (this.chordIndex - 1 + CHORD_PROGRESSION.length) % CHORD_PROGRESSION.length;
        const pool = CHORD_PROGRESSION[activeIdx].melody;
        let pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick === this.lastMelodyFreq && pool.length > 1) {
          pick = pool[(pool.indexOf(pick) + 1) % pool.length];
        }
        this.lastMelodyFreq = pick;

        const pan = (Math.random() - 0.5) * 0.7;
        this._playFeltPianoNote(pick, { volume: 0.044 + Math.random() * 0.018, duration: 4.1, pan });

        // Occasional tender answering note a gentle breath later
        if (Math.random() < 0.42) {
          const second = pool[Math.floor(Math.random() * pool.length)];
          const delaySec = 0.75 + Math.random() * 0.65;
          this._playFeltPianoNote(second, {
            volume: 0.032 + Math.random() * 0.012,
            duration: 4.4,
            pan: -pan * 0.6,
            delay: delaySec
          });
        }

        const nextMs = 2600 + Math.random() * 2900;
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
      if (!this.ctx || !this.musicBus) return;
      const now = this.ctx.currentTime;

      const chordFilter = this.ctx.createBiquadFilter();
      chordFilter.type = "lowpass";
      chordFilter.frequency.setValueAtTime(520, now);
      chordFilter.frequency.linearRampToValueAtTime(680, now + duration * 0.45);
      chordFilter.frequency.linearRampToValueAtTime(440, now + duration);

      const chordGain = this.ctx.createGain();
      chordGain.gain.setValueAtTime(0.0001, now);
      chordGain.gain.linearRampToValueAtTime(0.036, now + 3.0);
      chordGain.gain.setValueAtTime(0.036, now + duration - 3.6);
      chordGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      chordFilter.connect(chordGain);
      chordGain.connect(this.musicBus);

      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(f, now);
        // Subtle organic detune warmth
        osc.detune.setValueAtTime((idx % 2 === 0 ? 1 : -1) * 3.5, now);

        const voiceGain = this.ctx.createGain();
        voiceGain.gain.value = idx === 0 ? 0.34 : 0.22;

        osc.connect(voiceGain);
        voiceGain.connect(chordFilter);

        osc.start(now);
        osc.stop(now + duration + 0.15);
      });
    }

    _playFeltPianoNote(freq, { volume = 0.048, duration = 4.0, pan = 0, delay = 0 } = {}) {
      if (!this.enabled || !this.ctx || !this.musicBus) return;
      const now = this.ctx.currentTime + delay;

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const osc3 = this.ctx.createOscillator();

      osc1.type = "sine";
      osc1.frequency.setValueAtTime(freq, now);

      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 2, now);

      osc3.type = "sine";
      osc3.frequency.setValueAtTime(freq * 3, now);

      const g2 = this.ctx.createGain();
      g2.gain.setValueAtTime(0.15, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.45);

      const g3 = this.ctx.createGain();
      g3.gain.setValueAtTime(0.035, now);
      g3.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.28);

      const feltFilter = this.ctx.createBiquadFilter();
      feltFilter.type = "lowpass";
      feltFilter.frequency.setValueAtTime(1450, now);
      feltFilter.frequency.exponentialRampToValueAtTime(480, now + duration * 0.75);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(volume, now + 0.032); // soft felt hammer attack
      env.gain.exponentialRampToValueAtTime(volume * 0.35, now + 0.85);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc1.connect(feltFilter);
      osc2.connect(g2);
      g2.connect(feltFilter);
      osc3.connect(g3);
      g3.connect(feltFilter);
      feltFilter.connect(env);

      if (typeof this.ctx.createStereoPanner === "function") {
        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-0.7, Math.min(0.7, pan)), now);
        env.connect(panner);
        panner.connect(this.musicBus);
      } else {
        env.connect(this.musicBus);
      }

      osc1.start(now);
      osc2.start(now);
      osc3.start(now);
      osc1.stop(now + duration + 0.08);
      osc2.stop(now + duration + 0.08);
      osc3.stop(now + duration + 0.08);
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
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(this.ducked ? 0.14 : 0.88, now, 0.55);
        this._applyAtmosphereParams(0.8);
        this._startMusicLoops();
      } else {
        this._stopMusicLoops();
        this.cancelIgnition();
        if (this.ctx && this.masterGain) {
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setTargetAtTime(0.0001, now, 0.25);
        }
      }
      return this.enabled;
    }

    setDucked(isDucked) {
      this.ducked = Boolean(isDucked);
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.ducked ? 0.12 : 0.88, now, 0.42);
    }

    setAtmosphere(atmoId) {
      this.atmosphere = atmoId;
      this._applyAtmosphereParams(2.4);
    }

    playRipple(normX = 0.5) {
      if (!this.enabled) return;
      const idx = Math.min(
        PENTATONIC.length - 1,
        Math.max(0, Math.floor(normX * PENTATONIC.length))
      );
      const baseFreq = PENTATONIC[idx] * (0.996 + Math.random() * 0.008);
      const pan = (normX - 0.5) * 1.05;
      this._playFeltPianoNote(baseFreq, { volume: 0.062, duration: 2.8, pan });
    }

    startIgnition() {
      if (!this.enabled || !this._ensureContext()) return;
      this.cancelIgnition();
      const now = this.ctx.currentTime;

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
      } catch (_) {
        // already stopped
      }
    }

    completeIgnition() {
      this.cancelIgnition();
      if (!this.enabled) return;
      this._playFeltPianoNote(293.66, { volume: 0.072, duration: 3.4, delay: 0.0, pan: -0.15 });
      this._playFeltPianoNote(440.0, { volume: 0.065, duration: 3.6, delay: 0.16, pan: 0.05 });
      this._playFeltPianoNote(739.99, { volume: 0.048, duration: 4.0, delay: 0.32, pan: 0.18 });
    }

    playWitness() {
      if (!this.enabled) return;
      this._playFeltPianoNote(440.0, { volume: 0.058, duration: 2.8, delay: 0.0, pan: -0.1 });
      this._playFeltPianoNote(587.33, { volume: 0.052, duration: 3.2, delay: 0.2, pan: 0.12 });
    }

    playDissolve() {
      if (!this.enabled) return;
      this._playFeltPianoNote(659.25, { volume: 0.044, duration: 3.0, delay: 0.0, pan: 0.1 });
      this._playFeltPianoNote(493.88, { volume: 0.040, duration: 3.2, delay: 0.24, pan: 0.16 });
      this._playFeltPianoNote(369.99, { volume: 0.036, duration: 3.5, delay: 0.48, pan: 0.2 });
    }
  }

  window.Tidepost.HarborAudio = HarborAudio;
})();
