import { DurableObject } from 'cloudflare:workers';
import { Room } from './Room.js';

const MAX_MESSAGE = 400;
const MAX_PER_SECOND = 40;
export const isPublicRoom = (code) => code.length === 8; // made by the lobby; invites are shorter

// One of these runs for each race, connected to both phones.
export class RaceRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.recent = new Map(); // slot → messages this second
    this.second = 0;
    const io = {
      now: () => Date.now(),
      seed: () => crypto.getRandomValues(new Uint32Array(1))[0],
      send: (slot, message) => {
        try {
          this.socket(slot)?.send(JSON.stringify(message));
        } catch { /* closing: webSocketClose follows */ }
      },
      drop: (slot) => {
        const ws = this.socket(slot);
        if (!ws) return;
        ws.serializeAttachment({ gone: true });
        ws.close(4000, 'no answer');
      },
      alarm: (time) => (time === null ? ctx.storage.deleteAlarm() : ctx.storage.setAlarm(time)),
      waiting: (yes) => {
        if (this.code && isPublicRoom(this.code)) ctx.waitUntil(env.LOBBY.getByName('world').setWaiting(this.code, yes));
      },
      save: (state) => {
        if (Object.keys(state.players).length) ctx.storage.put({ room: state, code: this.code });
        else ctx.storage.deleteAll();
      },
    };
    ctx.blockConcurrencyWhile(async () => {
      this.code = await ctx.storage.get('code');
      this.room = new Room(io, await ctx.storage.get('room'));
    });
  }

  socket(slot) {
    return this.ctx.getWebSockets().find((ws) => ws.deserializeAttachment()?.slot === slot);
  }

  fetch(request) {
    this.code = new URL(request.url).pathname.split('/').at(-1);
    const { 0: client, 1: server } = new WebSocketPair();
    const slot = ['a', 'b'].find((s) => !this.socket(s));
    if (slot) {
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ slot, country: request.cf?.country ?? null });
    } else {
      server.accept();
      server.close(4001, 'full');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, data) {
    const { slot, country } = ws.deserializeAttachment() ?? {};
    if (!slot || typeof data !== 'string' || data.length > MAX_MESSAGE || this.tooMany(slot)) return;
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (message && typeof message === 'object') this.room.handle(slot, message, country);
  }

  tooMany(slot) {
    const second = Math.floor(Date.now() / 1000);
    if (second !== this.second) {
      this.second = second;
      this.recent.clear();
    }
    const n = (this.recent.get(slot) ?? 0) + 1;
    this.recent.set(slot, n);
    return n > MAX_PER_SECOND;
  }

  webSocketClose(ws) {
    const { slot } = ws.deserializeAttachment() ?? {};
    if (!slot) return;
    ws.serializeAttachment({ gone: true });
    this.room.leave(slot);
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }

  alarm() {
    this.room.alarm();
  }
}
