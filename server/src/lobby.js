import { DurableObject } from 'cloudflare:workers';
import { makeCode, pickRoom } from './lobby-rules.js';
import { RateLimit } from './rules.js';

// Introduces players who are looking for a race, anywhere in the world.
export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.limit = new RateLimit(60, 10 * 60_000);
  }

  async match(address) {
    if (!this.limit.allow(address, Date.now())) return { error: 'Too many tries. Wait a few minutes.', status: 429 };
    const { code, queue } = pickRoom((await this.ctx.storage.get('queue')) ?? [], Date.now());
    await this.ctx.storage.put('queue', queue);
    return { code };
  }

  invite(address) {
    if (!this.limit.allow(address, Date.now())) return { error: 'Too many tries. Wait a few minutes.', status: 429 };
    return { code: makeCode(6) };
  }

  /** Rooms call this when someone is alone in them, and when they no longer are. */
  async setWaiting(code, waiting) {
    const queue = ((await this.ctx.storage.get('queue')) ?? []).filter((r) => r.code !== code);
    if (waiting) queue.push({ code, at: Date.now() });
    await this.ctx.storage.put('queue', queue);
  }
}
