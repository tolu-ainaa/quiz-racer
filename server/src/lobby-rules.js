const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ23456789'; // no vowels, so codes don't spell words
const FORGET = 30 * 60_000;

export function makeCode(length) {
  return [...crypto.getRandomValues(new Uint32Array(length))].map((n) => LETTERS[n % LETTERS.length]).join('');
}

/** Take a waiting room for a new player, or open one. Returns { code, queue }. */
export function pickRoom(queue, now) {
  const [first, ...rest] = queue.filter((r) => now - r.at < FORGET);
  if (first) return { code: first.code, queue: rest };
  // Listed straight away, so two people searching at the same moment find each other.
  const code = makeCode(8);
  return { code, queue: [{ code, at: now }] };
}
