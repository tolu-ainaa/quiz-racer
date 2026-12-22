import { checkName } from './names.js';
import { TRACKS, isTrack } from './rules.js';

// The rules for one race between two players. No Cloudflare code, so it can be tested in Node.
// Phases: waiting → pairing → racing → over, and back to pairing for a rematch.
const READY_WAIT = 6_000;       // to answer once paired; phones that have gone to sleep don't
const START_DELAY = 4_500;      // from both ready to GO
const RACE_LIMIT = 10 * 60_000;
const FINISH_WAIT = 90_000;     // for the second car, after the first finishes
export const SAMPLE_SIZE = 9;   // see src/online/RacePath.js in the game

const other = (slot) => (slot === 'a' ? 'b' : 'a');

export class Room {
  /**
   * io: { now(), seed(), send(slot, message), drop(slot), alarm(time or null), waiting(yes), save(state) }
   * state: what save() was last given, if the server restarted.
   */
  constructor(io, state = null) {
    this.io = io;
    this.state = state ?? { phase: 'waiting', players: {}, startAt: 0, track: null };
  }

  get players() {
    return this.state.players;
  }

  tell(slot, t, data = {}) {
    if (this.players[slot]) this.io.send(slot, { t, ...data });
  }

  handle(slot, m, country) {
    if (m.t === 'ping') return this.io.send(slot, { t: 'pong', c: m.c, s: this.io.now() });
    if (m.t === 'hello') this.hello(slot, m, country);
    else if (!this.players[slot]) return;
    else if (m.t === 'p') return this.position(slot, m.d); // several times a second, so never saved
    else if (m.t === 'ready') this.ready(slot);
    else if (m.t === 'finish') this.finish(slot, m);
    else if (m.t === 'again') this.again(slot);
    else return;
    this.io.save(this.state);
  }

  hello(slot, { name: raw, me, v, track }, country) {
    const { name } = checkName(raw);
    if (!name || typeof me !== 'string') return this.io.drop(slot);
    // The same phone coming back before its old connection was noticed as dead.
    if (this.players[other(slot)]?.me === me) this.remove(other(slot), true);
    // Games from before there was a choice (no v) only have the first track.
    this.players[slot] = { name, me, country: country ?? null, track: isTrack(track) ? track : null, old: !(v >= 2) };
    this.pairOrWait();
  }

  /** Whoever made the invite picks. Strangers get a random track, and a rematch stays on the same one. */
  pickTrack(seed) {
    const { a, b } = this.players;
    const ids = Object.keys(TRACKS);
    if (a.old || b.old) return ids[0];
    return a.track ?? b.track ?? this.state.track ?? ids[seed % ids.length];
  }

  pairOrWait() {
    const { a, b } = this.players;
    if (!a || !b) {
      this.state.phase = 'waiting';
      this.state.track = null;
      this.io.alarm(null);
      for (const slot in this.players) this.tell(slot, 'wait');
      this.io.waiting(Boolean(a || b));
      return;
    }
    this.io.waiting(false);
    this.state.phase = 'pairing';
    const seed = this.io.seed();
    this.state.track = this.pickTrack(seed);
    for (const slot of ['a', 'b']) {
      Object.assign(this.players[slot], { ready: false, again: false, result: null });
      const rival = this.players[other(slot)];
      this.tell(slot, 'found', { seed, track: this.state.track, rival: { name: rival.name, country: rival.country } });
    }
    this.io.alarm(this.io.now() + READY_WAIT);
  }

  ready(slot) {
    if (this.state.phase !== 'pairing') return;
    this.players[slot].ready = true;
    if (!this.players.a?.ready || !this.players.b?.ready) return;
    this.state.phase = 'racing';
    this.state.startAt = this.io.now() + START_DELAY;
    for (const s of ['a', 'b']) this.tell(s, 'start', { at: this.state.startAt });
    this.io.alarm(this.state.startAt + RACE_LIMIT);
  }

  position(slot, d) {
    if (this.state.phase !== 'racing') return;
    if (!Array.isArray(d) || d.length !== SAMPLE_SIZE || !d.every((v) => Number.isFinite(v))) return;
    this.tell(other(slot), 'p', { d });
  }

  finish(slot, { total, correct }) {
    const me = this.players[slot];
    if (this.state.phase !== 'racing' || me.result) return;
    // Trust the game's own time when it fits our clock. Otherwise (a slow or paused phone) use ours.
    const elapsed = (this.io.now() - this.state.startAt) / 1000;
    if (elapsed < 20) return;
    const fits = Number.isFinite(total) && total > elapsed - 1.5 && total < elapsed + 0.3;
    me.result = { total: fits ? total : elapsed, correct: Number.isInteger(correct) ? correct : 0 };
    if (this.players[other(slot)]?.result) this.decide('finished');
    else {
      this.tell(other(slot), 'rivalDone', me.result);
      this.io.alarm(this.io.now() + FINISH_WAIT);
    }
  }

  decide(reason) {
    this.state.phase = 'over';
    this.io.alarm(null);
    const time = (slot) => this.players[slot]?.result?.total ?? Infinity;
    for (const slot of ['a', 'b']) {
      const mine = time(slot), theirs = time(other(slot));
      const outcome = mine === theirs ? 'draw' : mine < theirs ? 'won' : 'lost';
      this.tell(slot, 'result', { reason, outcome, rival: this.players[other(slot)]?.result ?? null });
    }
  }

  again(slot) {
    if (this.state.phase !== 'over') return;
    this.players[slot].again = true;
    if (this.players[other(slot)]?.again) this.pairOrWait();
    else this.tell(other(slot), 'again');
  }

  /** The connection closed. */
  leave(slot) {
    if (!this.players[slot]) return;
    this.remove(slot, false);
    this.io.save(this.state);
  }

  remove(slot, drop) {
    delete this.players[slot];
    if (drop) this.io.drop(slot);
    const { phase } = this.state;
    if (phase === 'racing' || phase === 'over') {
      this.tell(other(slot), 'left');
      this.state.phase = 'over';
      this.io.alarm(null);
      if (!this.players[other(slot)]) this.state.phase = 'waiting';
    } else this.pairOrWait();
  }

  alarm() {
    if (this.state.phase === 'pairing') {
      for (const slot of ['a', 'b']) if (this.players[slot] && !this.players[slot].ready) this.remove(slot, true);
    } else if (this.state.phase === 'racing') this.decide('timeout');
    this.io.save(this.state);
  }
}
