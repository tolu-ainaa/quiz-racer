import { loopDelta } from './Track.js';

// Quiz rules: when to ask, which lane counts as which answer, scoring and streaks.
// Pure logic (no DOM, no meshes). Left lane = YES, right lane = NO.
export const QUIZ_TUNING = {
  approach: 75,        // metres before a zone where the question appears
  deadZone: 0.5,       // this close to the divider counts as "no answer"
  boostTime: 1.5,
  bigBoostTime: 2.2,   // used once the streak has reached streakGoal
  streakGoal: 3,
  penaltyMult: 0.75,
  penaltyTime: 1.0,
};

export class QuizManager {
  constructor(track, questions, rng = Math.random, tuning = QUIZ_TUNING) {
    this.track = track;
    this.questions = questions;
    this.rng = rng;
    this.t = tuning;
    this.reset();
  }

  /** Start of a race: new shuffled questions, score back to zero. Same rng seed = same questions. */
  reset(rng = this.rng) {
    this.rng = rng;
    this.total = this.track.zones.length * this.track.laps;
    this.deck = this.buildDeck(this.total);
    this.active = null;        // { zone, question, inZone, remaining (1 → 0) }
    this.asked = new Set();    // "zone:lap", so respawning can't re-ask a zone
    this.answered = 0;
    this.correct = 0;
    this.streak = 0;
    this.bestStreak = 0;
  }

  // Half YES, half NO (give or take one), in random order, no repeats.
  buildDeck(count) {
    const yes = this.shuffle(this.questions.filter((q) => q.a));
    const no = this.shuffle(this.questions.filter((q) => !q.a));
    const extra = this.rng() < 0.5 ? 1 : 0;
    const nYes = Math.floor((count + extra) / 2);
    const deck = [...yes.slice(0, nYes), ...no.slice(0, count - nYes)];
    if (deck.length < count) throw new Error(`Not enough questions: need ${count} per race, balanced YES/NO`);
    return this.shuffle(deck);
  }

  shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** true = YES lane, false = NO lane, null = on the divider. */
  laneAt(lateral) {
    if (Math.abs(lateral) < this.t.deadZone) return null;
    return lateral > 0;
  }

  /**
   * Call every physics step. Returns a result object at the moment an answer
   * is locked in, otherwise null:
   * { correct, given, question, boostTime } (boostTime is 0 when wrong)
   */
  update(s, lateral, race) {
    if (race.lap === 0 || race.finished) {
      this.active = null;
      return null;
    }
    if (!this.active) this.tryAsk(s, race);
    if (!this.active) return null;

    const { zone, question } = this.active;
    const into = loopDelta(zone.startS, s, this.track.length);
    const len = zone.endS - zone.startS;
    this.active.inZone = into >= 0;
    this.active.remaining = 1 - Math.min(Math.max(into / len, 0), 1);
    if (into < len) return null;

    // Crossed the decision line: the lane you're in is your answer.
    this.active = null;
    const given = this.laneAt(lateral);
    const correct = given === question.a;
    const boostTime = !correct ? 0 : this.bigBoostReady ? this.t.bigBoostTime : this.t.boostTime;
    this.answered++;
    this.streak = correct ? this.streak + 1 : 0;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    if (correct) this.correct++;
    return { correct, given, question, boostTime };
  }

  get bigBoostReady() {
    return this.streak >= this.t.streakGoal;
  }

  tryAsk(s, race) {
    const L = this.track.length;
    for (const zone of this.track.zones) {
      const ahead = loopDelta(s, zone.startS, L);
      if (ahead <= 0 || ahead > this.t.approach) continue;
      // If the finish line sits between the car and the zone, this question belongs to the next lap.
      const toFinish = loopDelta(s, this.track.finishS, L);
      const lap = toFinish > 0 && toFinish < ahead ? race.lap + 1 : race.lap;
      const key = `${zone.index}:${lap}`;
      if (lap > race.totalLaps || this.asked.has(key)) continue;
      this.asked.add(key);
      this.active = { zone, question: this.deck.pop(), inZone: false, remaining: 1 };
      return;
    }
  }
}
