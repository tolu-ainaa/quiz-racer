import { formatTime } from '../game/RaceState.js';
import { trackMap } from '../game/trackMap.js';

// The "Pick a track" screen: one card per track, and tapping a card picks it.
export function createTrackPicker(tracks, { bestOf, onPick }) {
  const list = document.getElementById('track-cards');
  const cards = tracks.map((track) => {
    const { path } = trackMap(track);
    const card = document.createElement('button');
    card.className = 'track';
    card.innerHTML = `
      <svg viewBox="0 0 100 100" aria-hidden="true" style="background: ${track.def.theme.ground[0]}">
        <path class="edge" d="${path}" /><path class="road" d="${path}" />
      </svg>
      <span class="about"><b>${track.name}</b><span>${track.def.feel}</span><span class="best"></span></span>`;
    card.addEventListener('click', () => onPick(track));
    return { track, card, best: card.querySelector('.best') };
  });
  list.append(...cards.map((c) => c.card));

  // Arrow keys move between the cards; Enter picks (it presses the focused one).
  list.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    const i = cards.findIndex((c) => c.card === document.activeElement);
    cards[(i + step + cards.length) % cards.length].card.focus();
  });

  return {
    /** Call once the screen is showing. Starts on the current track. */
    open(current) {
      for (const { track, best } of cards) {
        const { total } = bestOf(track);
        best.textContent = total === null ? 'No time yet' : `Best ${formatTime(total)}`;
      }
      cards.find((c) => c.track === current).card.focus({ preventScroll: true });
    },
  };
}
