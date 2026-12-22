import { formatTime } from '../game/RaceState.js';

// Title, countdown, pause and results screens. CSS shows the right one from <body data-phase>.
export function createScreens(actions) {
  const el = (id) => document.getElementById(id);
  for (const button of document.querySelectorAll('[data-action]')) {
    button.addEventListener('click', () => actions[button.dataset.action]());
  }
  const countdown = el('countdown');

  return {
    update(flow) {
      if (document.body.dataset.phase !== flow.phase) document.body.dataset.phase = flow.phase;
      const text = flow.phase === 'countdown' ? String(Math.ceil(flow.countdown)) : '';
      if (countdown.textContent !== text) {
        countdown.textContent = text;
        // Restart the pop animation for each number.
        countdown.classList.remove('pop');
        void countdown.offsetWidth;
        countdown.classList.add('pop');
      }
    },
    showMuted(muted) {
      el('mute-icon').textContent = muted ? '🔇' : '🔊';
      el('mute-label').textContent = muted ? 'Sound off (M)' : 'Sound on (M)';
      el('mute').blur(); // otherwise Space (handbrake) would press the button again
    },
    showBest(best) {
      el('title-best').textContent = best.total === null
        ? 'No best time yet'
        : `Best race ${formatTime(best.total)} · Best lap ${formatTime(best.lap)}`;
    },
    /** Who won, above the results. Without a rival it's just "Finished!". */
    showVersusResult(title = 'Finished!', detail = '') {
      el('result-title').textContent = title;
      el('result-versus').textContent = detail;
    },
    showResults(race, quiz, { newTotal, newLap }) {
      el('result-total').textContent = formatTime(race.raceTime);
      el('result-lap').textContent = formatTime(race.bestLap);
      el('result-correct').textContent = `${quiz.correct} / ${quiz.total}`;
      el('result-streak').textContent = quiz.bestStreak;
      el('new-total').hidden = !newTotal;
      el('new-lap').hidden = !newLap;
    },
  };
}
