// What counts as a believable race. The browser reports its own times, so this can't stop
// a determined cheat, but it rejects impossible and faked-in-a-hurry results.
const LAPS = 3;
const QUESTIONS = 9;
// A perfect simulated race takes about 48 s, with 15 s laps. Cutting every corner saves a little more.
const MIN_LAP = 13.5;
const MIN_RACE = 44;
const MAX_RACE = 30 * 60;

const isTime = (v, min) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= MAX_RACE;

/** Returns a problem description, or null if the run looks real. */
export function problemWithRun({ total, laps, correct }) {
  if (!Array.isArray(laps) || laps.length !== LAPS || !laps.every((lap) => isTime(lap, MIN_LAP))) return 'Those lap times are not possible';
  if (!isTime(total, MIN_RACE)) return 'That race time is not possible';
  if (Math.abs(laps.reduce((a, b) => a + b, 0) - total) > 0.01) return 'The laps do not add up';
  if (!Number.isInteger(correct) || correct < 0 || correct > QUESTIONS) return 'That score is not possible';
  return null;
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
