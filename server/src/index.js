export { Leaderboard } from './leaderboard.js';

// Online server for Quiz Racer. The game itself is hosted separately, so the game's
// address has to be on this list for browsers to allow it to talk to us.
const GAME_SITES = /^https:\/\/([a-z0-9-]+--)?quiz-racer\.netlify\.app$/;

function reply(request, data, status = 200) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
  const origin = request.headers.get('origin') ?? '';
  if (GAME_SITES.test(origin)) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-headers'] = 'content-type';
    headers['access-control-max-age'] = '86400';
  }
  return new Response(data === null ? null : JSON.stringify(data), { status, headers });
}

const MAX_BODY = 2000;
const MAX_RECORDING = 120_000; // about three minutes of racing

async function readJson(request, max) {
  const text = await request.text();
  if (text.length > max) return null;
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return reply(request, null, 204);
    const route = `${request.method} ${new URL(request.url).pathname}`;
    if (route === 'GET /api/health') return reply(request, { ok: true });

    const board = env.LEADERBOARD.get(env.LEADERBOARD.idFromName('track1'));
    const country = request.cf?.country ?? null; // two letters, worked out by Cloudflare
    const address = request.headers.get('cf-connecting-ip') ?? 'local';
    // POST for reading too: the player's private id mustn't end up in addresses or logs.
    const actions = {
      'POST /api/runs/start': (data) => board.startRun(data, address),
      'POST /api/runs/finish': (data) => board.finishRun(data, country, address),
      'POST /api/ghost/save': (data) => board.saveGhost(data),
      'POST /api/ghost': () => board.ghost(),
      'POST /api/name': (data) => board.setName(data, address),
      'POST /api/board': (data) => board.board(data),
    };
    const action = actions[route];
    if (!action) return reply(request, { error: 'Not found' }, 404);
    const data = await readJson(request, route === 'POST /api/ghost/save' ? MAX_RECORDING : MAX_BODY);
    if (!data) return reply(request, { error: 'Bad request' }, 400);
    const { status = 200, ...result } = await action(data);
    return reply(request, result, status);
  },
};
