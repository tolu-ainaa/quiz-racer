// Talks to the online server (see server/). In development Vite passes /api on to
// `npm run server`; the live build needs VITE_API_URL. Without it the online parts stay hidden.
const env = import.meta.env ?? {};
export const ONLINE = Boolean(env.DEV || env.VITE_API_URL);
const BASE = env.VITE_API_URL ?? '';

/** Returns the reply. Throws an Error with .status (0 = couldn't reach the server). */
export async function post(path, data) {
  const fail = (message, status) => Object.assign(new Error(message), { status });
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000); // phones on weak signal
  try {
    const response = await fetch(`${BASE}/api${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
      signal: stop.signal,
    });
    const reply = await response.json();
    if (!response.ok) throw fail(reply.error ?? 'Something went wrong', response.status);
    return reply;
  } catch (e) {
    throw e.status ? e : fail("Couldn't reach the server", 0);
  } finally {
    clearTimeout(timer);
  }
}

/** Opens the live connection to a race room. */
export function connectRoom(code) {
  return new WebSocket(`${(BASE || location.origin).replace(/^http/, 'ws')}/api/room/${code}`);
}
