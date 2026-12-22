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

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return reply(request, null, 204);
    const route = `${request.method} ${new URL(request.url).pathname}`;
    if (route === 'GET /api/health') return reply(request, { ok: true });
    return reply(request, { error: 'Not found' }, 404);
  },
};
