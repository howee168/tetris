(function (root) {
  'use strict';

  // Classic Korobeiniki-inspired arcade melody [midiNote, beats] (0 = rest)
  const MELODY = [
    [76, 1], [71, 0.5], [72, 0.5], [74, 1], [72, 0.5], [71, 0.5],
    [69, 1], [69, 0.5], [72, 0.5], [76, 1], [74, 0.5], [72, 0.5],
    [71, 1.5], [72, 0.5], [74, 1], [76, 1],
    [72, 1], [69, 1], [69, 1], [0, 1],
    [0, 0.5], [74, 1], [77, 0.5], [81, 1], [79, 0.5], [77, 0.5],
    [76, 1.5], [72, 0.5], [76, 1], [74, 0.5], [72, 0.5],
    [71, 1], [71, 0.5], [72, 0.5], [74, 1], [76, 1],
    [72, 1], [69, 1], [69, 1], [0, 1]
  ];

  const BASS = [
    [40, 0.5], [52, 0.5], [40, 0.5], [52, 0.5], [40, 0.5], [52, 0.5], [40, 0.5], [52, 0.5],
    [45, 0.5], [57, 0.5], [45, 0.5], [57, 0.5], [45, 0.5], [57, 0.5], [45, 0.5], [57, 0.5],
    [44, 0.5], [56, 0.5], [44, 0.5], [56, 0.5], [40, 0.5], [52, 0.5], [40, 0.5], [52, 0.5],
    [45, 0.5], [57, 0.5], [45, 0.5], [57, 0.5], [45, 1], [0, 1],
    [50, 0.5], [62, 0.5], [50, 0.5], [62, 0.5], [53, 0.5], [65, 0.5], [53, 0.5], [65, 0.5],
    [48, 0.5], [60, 0.5], [48, 0.5], [60, 0.5], [48, 0.5], [60, 0.5], [48, 0.5], [60, 0.5],
    [44, 0.5], [56, 0.5], [44, 0.5], [56, 0.5], [40, 0.5], [52, 0.5], [40, 0.5], [52, 0.5],
    [45, 0.5], [57, 0.5], [45, 0.5], [57, 0.5], [45, 1], [0, 1]
  ];

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  class TetrisAudio {
    constructor() {
      this.ctx = null;
      this.sfxEnabled = true;
      this.musicEnabled = false;
      this.lastSoftDropAt = 0;

      this.musicTimer = null;
      this.melodyIdx = 0;
      this.bassIdx = 0;
      this.nextMelodyTime = 0;
      this.nextBassTime = 0;
      this.bpm = 144;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone(freq, endFreq, duration, type, volume, delay) {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const t0 = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
      }

      gain.gain.setValueAtTime(volume || 0.12, t0);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t0);
      osc.stop(t0 + duration + 0.01);
    }

    move() {
      this.playTone(300, 220, 0.028, 'triangle', 0.08);
    }

    rotate(tspin) {
      if (tspin) {
        this.playTone(587.33, 880, 0.09, 'sawtooth', 0.11, 0);
        this.playTone(880, 1174.66, 0.12, 'triangle', 0.12, 0.04);
      } else {
        this.playTone(480, 680, 0.055, 'triangle', 0.1);
      }
    }

    softDrop() {
      const now = performance.now();
      if (now - this.lastSoftDropAt < 35) return;
      this.lastSoftDropAt = now;
      this.playTone(190, 150, 0.022, 'sine', 0.06);
    }

    hardDrop() {
      this.playTone(185, 48, 0.11, 'triangle', 0.22);
      this.playTone(95, 38, 0.09, 'square', 0.08);
    }

    hold() {
      this.playTone(392, 523.25, 0.06, 'sine', 0.1, 0);
      this.playTone(523.25, 659.25, 0.07, 'triangle', 0.09, 0.045);
    }

    lock() {
      this.playTone(145, 95, 0.035, 'sine', 0.08);
    }

    lineClear(ev) {
      const pitchMult = Math.pow(1.059463, Math.min(Math.max(0, ev.combo || 0), 12));
      if (ev.perfectClear) {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
        notes.forEach((n, i) => {
          this.playTone(n, n * 1.01, 0.18, 'triangle', 0.15, i * 0.055);
        });
        return;
      }

      if (ev.count === 4 || ev.tspin) {
        const baseNotes = ev.tspin
          ? [440, 554.37, 659.25, 880]
          : [523.25, 659.25, 783.99, 1046.5];
        baseNotes.forEach((n, i) => {
          const f = n * pitchMult;
          this.playTone(f, f * 1.02, 0.16, 'square', 0.1, i * 0.055);
          this.playTone(f * 0.5, f * 0.5, 0.18, 'triangle', 0.12, i * 0.055);
        });
      } else {
        const chords = [
          [440, 554.37],
          [493.88, 622.25, 739.99],
          [523.25, 659.25, 783.99]
        ];
        const chord = chords[Math.min(ev.count, 3) - 1] || chords[0];
        chord.forEach((n, i) => {
          const f = n * pitchMult;
          this.playTone(f, f, 0.13, 'triangle', 0.12, i * 0.04);
        });
      }
    }

    tspinNoLines() {
      this.playTone(523.25, 783.99, 0.1, 'sawtooth', 0.09);
    }

    levelUp() {
      const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this.playTone(n, n, 0.11, 'triangle', 0.11, i * 0.05);
      });
    }

    victory() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      const delays = [0, 0.08, 0.16, 0.24, 0.38, 0.48];
      notes.forEach((n, i) => {
        this.playTone(n, n, 0.22, 'triangle', 0.14, delays[i]);
      });
    }

    gameOver() {
      const notes = [440, 415.3, 392, 349.23];
      notes.forEach((n, i) => {
        this.playTone(n, n * 0.96, 0.24, 'sawtooth', 0.09, i * 0.16);
      });
    }

    setMusicEnabled(enabled) {
      this.musicEnabled = Boolean(enabled);
      if (this.musicEnabled) {
        this.startMusic();
      } else {
        this.stopMusic();
      }
    }

    startMusic() {
      if (!this.musicEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      if (this.musicTimer) return;

      this.melodyIdx = 0;
      this.bassIdx = 0;
      this.nextMelodyTime = ctx.currentTime + 0.05;
      this.nextBassTime = ctx.currentTime + 0.05;

      const schedule = () => {
        if (!this.musicEnabled || !this.ctx) return;
        const beatSec = 60 / this.bpm;
        const horizon = this.ctx.currentTime + 0.25;

        while (this.nextMelodyTime < horizon) {
          const [midi, beats] = MELODY[this.melodyIdx];
          const dur = beats * beatSec;
          if (midi > 0) {
            this.scheduleMusicNote(midiToFreq(midi), this.nextMelodyTime, dur * 0.86, 'square', 0.04);
          }
          this.nextMelodyTime += dur;
          this.melodyIdx = (this.melodyIdx + 1) % MELODY.length;
        }

        while (this.nextBassTime < horizon) {
          const [midi, beats] = BASS[this.bassIdx];
          const dur = beats * beatSec;
          if (midi > 0) {
            this.scheduleMusicNote(midiToFreq(midi), this.nextBassTime, dur * 0.8, 'triangle', 0.055);
          }
          this.nextBassTime += dur;
          this.bassIdx = (this.bassIdx + 1) % BASS.length;
        }
      };

      schedule();
      this.musicTimer = setInterval(schedule, 80);
    }

    scheduleMusicNote(freq, startTime, duration, type, volume) {
      const ctx = this.ctx;
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(volume, startTime);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.01);
    }

    stopMusic() {
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }

    setTempoForLevel(level) {
      this.bpm = Math.min(188, 140 + (level - 1) * 3);
    }
  }

  root.TetrisAudio = TetrisAudio;
})(typeof self !== 'undefined' ? self : this);
