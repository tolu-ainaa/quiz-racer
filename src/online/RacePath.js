// Where a car was at each moment of a race. Used for the rival, for saved ghosts and for your
// own run, so the gap between two cars can be worked out. Pure logic, no meshes.
//
// A sample is a short list of numbers, to keep network messages and saved runs small:
const T = 0, X = 1, Z = 2, HEADING = 3, PROGRESS = 4, CORRECT = 5, BOOST = 6, SPEED = 7, TURN = 8;
export const SAMPLE_SIZE = 9;
export const SAMPLE_EVERY = 0.1; // seconds
const MAX_GUESS = 0.5;           // seconds to carry on past the newest sample

const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places;

/** t: seconds since GO. progress: metres raced so far. */
export function takeSample(t, car, progress, correct) {
  return [
    round(t, 3), round(car.position.x, 2), round(car.position.z, 2), round(car.heading, 3),
    round(progress, 1), correct, car.isBoosting ? 1 : 0, round(car.fwdSpeed, 1), round(car.yawRate, 2),
  ];
}

export class RacePath {
  constructor(samples = []) {
    this.samples = samples;
  }

  get last() {
    return this.samples.at(-1);
  }

  /** Late or repeated samples are ignored. */
  add(sample) {
    if (!this.last || sample[T] > this.last[T]) this.samples.push(sample);
  }

  /** First sample where column >= value, by halving. */
  find(column, value) {
    let lo = 0, hi = this.samples.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid][column] < value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Position at time t. Just past the newest sample it carries on along the same curve. */
  at(t) {
    const { samples, last } = this;
    if (!last) return null;
    const i = this.find(T, t);
    const b = samples[Math.min(i, samples.length - 1)];
    const a = samples[Math.max(i - 1, 0)];
    const pose = { correct: a[CORRECT], boost: a[BOOST] === 1, stale: Math.max(t - last[T], 0) };
    if (i < samples.length) {
      const k = b === a ? 0 : (t - a[T]) / (b[T] - a[T]);
      const mix = (c) => a[c] + (b[c] - a[c]) * k;
      return { ...pose, x: mix(X), z: mix(Z), h: mix(HEADING), v: mix(SPEED), progress: mix(PROGRESS) };
    }
    const guess = Math.min(pose.stale, MAX_GUESS);
    const h = last[HEADING] + last[TURN] * guess;
    const middle = last[HEADING] + (last[TURN] * guess) / 2;
    const moved = last[SPEED] * guess;
    return {
      ...pose, h, v: pose.stale > MAX_GUESS ? 0 : last[SPEED],
      x: last[X] + Math.sin(middle) * moved, z: last[Z] + Math.cos(middle) * moved, progress: last[PROGRESS] + moved,
    };
  }

  /** When the car reached this point of the race, or null if it hasn't. */
  timeAt(progress) {
    const i = this.samples.findIndex((s) => s[PROGRESS] >= progress);
    if (i < 0) return null;
    if (i === 0) return this.samples[0][T];
    const a = this.samples[i - 1], b = this.samples[i];
    return a[T] + ((b[T] - a[T]) * (progress - a[PROGRESS])) / (b[PROGRESS] - a[PROGRESS] || 1);
  }
}

/** Who's ahead, and by how many seconds: how long ago the leader was where the other car is now. */
export function compare(mine, rival, t) {
  const me = mine.at(t), them = rival.at(t);
  if (!me || !them) return null;
  const ahead = me.progress >= them.progress;
  const when = ahead ? mine.timeAt(them.progress) : rival.timeAt(me.progress);
  return { place: ahead ? 1 : 2, gap: Math.max(t - (when ?? t), 0), correct: them.correct };
}
