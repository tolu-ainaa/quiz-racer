// What counts as a believable race. The browser reports its own times, so this can't stop
// a determined cheat, but it rejects impossible and faked-in-a-hurry results.
const LAPS = 3;
const QUESTIONS = 9;
// The fastest believable times on each track, by its id in the game's src/data/tracks/.
// They're about 10% quicker than a simulated perfect race. `npm run test:sim` checks they still fit.
export const TRACKS = {
  track1: { lap: 13.5, race: 44 },
  track2: { lap: 16, race: 52 },
  track3: { lap: 13, race: 43 },
};
export const isTrack = (id) => typeof id === 'string' && Object.hasOwn(TRACKS, id);
const MAX_RACE = 30 * 60;

const isTime = (v, min) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= MAX_RACE;

/** Returns a problem description, or null if the run looks real. */
export function problemWithRun({ total, laps, correct }, track = 'track1') {
  const min = TRACKS[track];
  if (!Array.isArray(laps) || laps.length !== LAPS || !laps.every((lap) => isTime(lap, min.lap))) return 'Those lap times are not possible';
  if (!isTime(total, min.race)) return 'That race time is not possible';
  if (Math.abs(laps.reduce((a, b) => a + b, 0) - total) > 0.01) return 'The laps do not add up';
  if (!Number.isInteger(correct) || correct < 0 || correct > QUESTIONS) return 'That score is not possible';
  return null;
}

const SAMPLE_SIZE = 9; // numbers per sample, see src/online/RacePath.js in the game

/** A recorded run has to be made of plain numbers, in order, and last as long as the race did. */
export function isRecording(samples, total) {
  if (!Array.isArray(samples) || samples.length < total * 5 || samples.length > total * 11 + 10) return false;
  const tidy = samples.every((s, i) => Array.isArray(s) && s.length === SAMPLE_SIZE
    && s.every((v) => typeof v === 'number' && Math.abs(v) < 10_000)
    && (i === 0 || s[0] > samples[i - 1][0]));
  return tidy && samples[0][0] >= 0 && samples[0][0] < 1 && Math.abs(samples.at(-1)[0] - total) < 0.5;
}

export const isPlayerId = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);

/** At most `max` calls per key in each window. Kept in memory only: addresses are never stored. */
export class RateLimit {
  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
    this.counts = new Map();
    this.windowEnds = 0;
  }

  allow(key, now) {
    if (now >= this.windowEnds) {
      this.counts.clear();
      this.windowEnds = now + this.windowMs;
    }
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    return n <= this.max;
  }
}
