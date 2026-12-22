import { DurableObject } from 'cloudflare:workers';
import { KINDS, Store, dayOf } from './store.js';

// One shared leaderboard for the whole world.
export class Leaderboard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = new Store(ctx.storage.sql);
  }

  finishRun({ player, name, total, laps }, country) {
    const now = Date.now();
    this.store.savePlayer(player, name, country);
    this.store.saveRun(player, { total, lap: Math.min(...laps) }, now);
    this.store.tidy(now);
    return { all: this.store.rank(player, 'race', 'all'), today: this.store.rank(player, 'race', dayOf(now)) };
  }

  board({ kind, period, player }) {
    if (!KINDS.includes(kind)) return { error: 'Unknown board', status: 400 };
    const when = period === 'today' ? dayOf(Date.now()) : 'all';
    return { rows: this.store.top(kind, when, player), you: this.store.rank(player, kind, when) };
  }
}
