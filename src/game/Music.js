// Calm background beat: soft drums, warm electric piano, round bass and a sparse melody.
// The tune is written below as data, played once into a recording when sound first starts, and
// then looped. That keeps the beat steady on slow phones and costs next to nothing to play.
const BPM = 82;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const SWING = 0.12; // how late the off-beats fall, in beats: what makes it relaxed
const RATE = 22050; // plenty for a mellow sound, and half the memory
const TAIL = 3;     // seconds for the last notes to ring out over the start of the loop

// One chord per bar, as MIDI notes: bass first, then the piano.
const CHORDS = {
  F: [41, 57, 60, 64, 67], Em: [40, 55, 59, 62, 67], Dm: [38, 57, 60, 65, 69], C: [36, 55, 59, 64, 67],
  Am: [45, 55, 60, 64, 67], G: [43, 57, 59, 62, 67],
};
const SONG = ['F', 'Em', 'Dm', 'C', 'F', 'Em', 'Dm', 'C', 'F', 'G', 'Em', 'Am', 'Dm', 'G', 'C', 'C'];

// bar: [beat, note, beats long]. Bars without one leave room for the chords.
const MELODY = {
  4: [[0.5, 76, 1], [1.5, 79, 0.5], [2, 81, 1.5]],
  5: [[0.5, 79, 1], [2, 74, 1.5]],
  6: [[0.5, 72, 0.5], [1, 74, 0.5], [1.5, 76, 1], [3, 74, 1]],
  7: [[0, 72, 2]],
  8: [[1.5, 81, 0.5], [2, 84, 1.5]],
  9: [[0.5, 83, 0.5], [1, 79, 1.5]],
  10: [[1.5, 79, 0.5], [2, 76, 1.5]],
  11: [[0.5, 74, 0.5], [1, 72, 1.5]],
  12: [[0.5, 69, 0.5], [1, 72, 0.5], [1.5, 74, 1], [3, 77, 1]],
  13: [[0, 76, 1], [1.5, 74, 1.5]],
  14: [[0, 72, 2.5]],
};

export const LOOP = SONG.length * BAR; // seconds
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** The whole tune as a list of { play, t (seconds), midi, length, volume }. */
export function arrange() {
  const events = [];
  SONG.forEach((name, bar) => {
    const add = (play, beat, volume, midi, beats = 1) => {
      const late = beat % 1 === 0.5 ? SWING : 0;
      events.push({ play, t: bar * BAR + (beat + late) * BEAT, volume, midi, length: beats * BEAT });
    };
    const [bass, ...keys] = CHORDS[name];
    // Notes of a chord land a touch apart, like fingers do.
    keys.forEach((midi, i) => {
      add('keys', i * 0.02, 0.15, midi, 2.6);
      if (bar % 2) add('keys', 2.5 + i * 0.02, 0.09, midi, 1.4);
    });
    add('bass', 0, 0.34, bass, 1.6);
    add('bass', 2.5, 0.26, bass, 1);
    add('kick', 0, 0.5);
    add('kick', 2.5, 0.36);
    add('snare', 1, 0.13);
    add('snare', 3, 0.14);
    for (let beat = 0; beat < 4; beat += 0.5) add('hat', beat, beat % 1 ? 0.035 : 0.022);
    for (const [beat, midi, beats] of MELODY[bar] ?? []) add('lead', beat, 0.13, midi, beats);
  });
  return events;
}

/** How each instrument sounds: (context, where it goes, event, noise). */
const INSTRUMENTS = {
  keys(ctx, out, e) {
    tone(ctx, out, e, 'sine', 1, e.volume, e.length);
    tone(ctx, out, e, 'sine', 2, e.volume * 0.25, e.length * 0.4);
  },
  lead(ctx, out, e) {
    tone(ctx, out, e, 'triangle', 1, e.volume, e.length + 0.35);
  },
  bass(ctx, out, e) {
    tone(ctx, out, e, 'triangle', 1, e.volume, e.length);
  },
  kick(ctx, out, e) {
    const osc = tone(ctx, out, { ...e, midi: 45 }, 'sine', 1, e.volume, 0.28);
    osc.frequency.exponentialRampToValueAtTime(46, e.t + 0.1);
  },
  snare(ctx, out, e, noise) {
    hiss(ctx, out, e, noise, 'bandpass', 1700, 0.16);
  },
  hat(ctx, out, e, noise) {
    hiss(ctx, out, e, noise, 'highpass', 6500, 0.045);
  },
};

/** Soft start and a long natural fade, so nothing clicks or stabs. */
function fade(ctx, out, t, volume, length, attack) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(volume, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0005, t + attack + length);
  g.connect(out);
  return g;
}

function tone(ctx, out, { t, midi }, type, ratio, volume, length) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(hz(midi) * ratio, t);
  osc.connect(fade(ctx, out, t, volume, length, 0.012));
  osc.start(t);
  osc.stop(t + length + 0.05);
  return osc;
}

function hiss(ctx, out, { t, volume }, noise, type, frequency, length) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  src.connect(filter).connect(fade(ctx, out, t, volume, length, 0.002));
  src.start(t, (t * 0.37) % 0.5);
  src.stop(t + length + 0.05);
}

/** Plays the tune into a recording whose end runs smoothly into its start. */
export async function recordMusic() {
  const ctx = new OfflineAudioContext(1, Math.ceil((LOOP + TAIL) * RATE), RATE);
  const noise = ctx.createBuffer(1, RATE, RATE);
  noise.getChannelData(0).forEach((_, i, data) => { data[i] = Math.random() * 2 - 1; });
  // Takes the edge off everything, like a warm old speaker.
  const warm = ctx.createBiquadFilter();
  warm.type = 'lowpass';
  warm.frequency.value = 3800;
  warm.Q.value = 0.3;
  warm.connect(ctx.destination);
  for (const e of arrange()) INSTRUMENTS[e.play](ctx, warm, e, noise);
  const full = (await ctx.startRendering()).getChannelData(0);

  const length = Math.round(LOOP * RATE);
  const loop = ctx.createBuffer(1, length, RATE);
  const data = loop.getChannelData(0);
  data.set(full.subarray(0, length));
  for (let i = length; i < full.length; i++) data[i - length] += full[i];
  return loop;
}
