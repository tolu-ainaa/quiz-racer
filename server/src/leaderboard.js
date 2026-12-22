import { DurableObject } from 'cloudflare:workers';
import { checkName } from './names.js';
import { RateLimit, isPlayerId, isRecording, problemWithRun } from './rules.js';
import { KINDS, Store, dayOf } from './store.js';

// The world leaderboard and fastest ghost of one track. There's one of these per track.
export class Leaderboard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = new Store(ctx.storage.sql);
    this.limit = new RateLimit(120, 10 * 60_000); // per address, generous for shared Wi-Fi
  }

  /** Called at the countdown. The ticket is handed back with the result. */
  startRun({ player }, address) {
    const now = Date.now();
    if (!isPlayerId(player)) return { error: 'Bad request', status: 400 };
    if (!this.limit.allow(address, now)) return { error: 'Too many races from here. Try again in a few minutes.', status: 429 };
    const ticket = crypto.randomUUID();
    this.store.addTicket(ticket, player, now);
    return { ticket };
  }

  /** Check a nickname, and rename the player if they're already on the board. */
  setName({ player, name: raw }, address) {
    if (!isPlayerId(player)) return { error: 'Bad request', status: 400 };
    if (!this.limit.allow(address, Date.now())) return { error: 'Too many tries. Wait a few minutes.', status: 429 };
    const { name, error } = checkName(raw);
    if (error) return { error, status: 422 };
    this.store.rename(player, name);
    return { name };
  }

  finishRun({ ticket: id, player, name: raw, total, laps, correct, track }, country, address) {
    const now = Date.now();
    if (!isPlayerId(player) || typeof id !== 'string') return { error: 'Bad request', status: 400 };
    if (!this.limit.allow(address, now)) return { error: 'Too many races from here. Try again in a few minutes.', status: 429 };
    const { name, error } = checkName(raw);
    if (error) return { error, status: 422 };
    const problem = problemWithRun({ total, laps, correct }, track);
    if (problem) return { error: problem, status: 422 };
    const ticket = this.store.ticket(id, player, now);
    if (!ticket) return { error: 'This race has expired', status: 422 };
    if (now - ticket.started < total * 1000 - 500) return { error: 'That race finished too soon', status: 422 };

    // A used ticket means the phone lost signal and is asking again: just answer.
    if (!ticket.used) {
      this.store.savePlayer(player, name, country);
      this.store.saveRun(player, { total, lap: Math.min(...laps) }, now);
      this.store.useTicket(id, total);
      this.store.tidy(now);
    }
    return {
      all: this.store.rank(player, 'race', 'all'),
      today: this.store.rank(player, 'race', dayOf(now)),
      wantRecording: this.store.beatsGhost(total), // the game then sends saveGhost
    };
  }

  /** The recording of a race that was just saved, if it's the fastest one yet. */
  saveGhost({ ticket: id, player, samples }) {
    const ticket = isPlayerId(player) && typeof id === 'string' ? this.store.ticket(id, player, Date.now()) : null;
    if (!ticket?.used || !isRecording(samples, ticket.total)) return { error: 'Bad request', status: 400 };
    if (this.store.beatsGhost(ticket.total)) this.store.saveGhost(player, ticket.total, samples);
    return { ok: true };
  }

  ghost() {
    return this.store.ghost() ?? { error: 'Nobody has recorded a race on this track yet. Finish one to be the first.', status: 404 };
  }

  board({ kind, period, player }) {
    if (!KINDS.includes(kind)) return { error: 'Unknown board', status: 400 };
    const when = period === 'today' ? dayOf(Date.now()) : 'all';
    return { rows: this.store.top(kind, when, player), you: this.store.rank(player, kind, when) };
  }
}
