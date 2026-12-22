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
      const live = flow.live ? 'on' : 'off';
      if (document.body.dataset.live !== live) {
        document.body.dataset.live = live;
        el('pause-title').textContent = flow.live ? 'The race is still going!' : 'Paused';
        el('pause-resume').textContent = flow.live ? 'Back to the race' : 'Resume';
      }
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
    /**
     * Who won, above the results. Without a rival it's just "Finished!".
     * button: what the main button says, or null while there's nothing to press.
     */
    showVersusResult({ outcome = null, name, time = null, note = '', button = 'Race again' } = {}) {
      el('result-title').textContent = { won: 'You won!', lost: `${name} won`, draw: "It's a draw!" }[outcome] ?? 'Finished!';
      el('result-versus').textContent = [time === null ? '' : `${name}: ${formatTime(time)}`, note].filter(Boolean).join(' · ');
      el('result-again').hidden = button === null;
      el('result-again-label').textContent = button ?? '';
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
