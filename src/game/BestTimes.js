// Best race time and best lap on each track, kept in the browser between visits.
const key = (track) => `quizracer.${track}.best`;
const EMPTY = { total: null, lap: null };
const valid = (t) => (typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : null);

/** Compare a finished race with the records. The two records are independent. */
export function mergeBest(old, total, lap) {
  const newTotal = old.total === null || total < old.total;
  const newLap = old.lap === null || lap < old.lap;
  return { best: { total: newTotal ? total : old.total, lap: newLap ? lap : old.lap }, newTotal, newLap };
}

export function loadBest(track, storage = globalThis.localStorage) {
  try {
    const data = JSON.parse(storage.getItem(key(track)));
    return { total: valid(data?.total), lap: valid(data?.lap) };
  } catch {
    return { ...EMPTY }; // storage blocked or data damaged: play on without records
  }
}

export function saveBest(track, best, storage = globalThis.localStorage) {
  try {
    storage.setItem(key(track), JSON.stringify(best));
  } catch { /* storage blocked: the record just lasts until the page closes */ }
}
