import sunny from '../data/tracks/track1.json' with { type: 'json' };
import desert from '../data/tracks/track2.json' with { type: 'json' };
import snow from '../data/tracks/track3.json' with { type: 'json' };
import { TrackPath } from './Track.js';

// Every track in the game, in the order they're offered. The ids are also used by the server
// (server/src/rules.js) and for saved times, so don't change one once people have raced on it.
export const TRACKS = [sunny, desert, snow].map((def) => new TrackPath(def));

/** Falls back to the first track, for example if a saved choice no longer exists. */
export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];

const CHOICE = 'quizracer.track';

/** The track picked last time. */
export function loadTrack(storage = globalThis.localStorage) {
  try {
    return trackById(storage.getItem(CHOICE));
  } catch {
    return TRACKS[0]; // storage blocked
  }
}

export function saveTrack(track, storage = globalThis.localStorage) {
  try {
    storage.setItem(CHOICE, track.id);
  } catch { /* storage blocked: it's just picked again next time */ }
}
