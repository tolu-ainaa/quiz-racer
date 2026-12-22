import { setUpNameForm } from './nameForm.js';

/** What the player gets to read after a race is saved: { all, today } are { rank, of }. */
export function rankText({ all, today }) {
  const count = (n) => n.toLocaleString('en');
  if (all.rank === 1) return 'You hold the world record on this track!';
  return `World rank ${count(all.rank)} of ${count(all.of)} · Today ${count(today.rank)} of ${count(today.of)}`;
}

// The leaderboard part of the results screen.
export function createOnlineResult(sender) {
  const el = (id) => document.getElementById(id);
  const form = el('result-name');
  setUpNameForm(form, (name) => sender.saveName(name));
  el('result-retry').addEventListener('click', () => sender.send());

  const text = {
    sending: () => 'Saving to the leaderboard…',
    saved: rankText,
    failed: (state) => state.message,
  };
  return {
    show(state) {
      form.hidden = state.name !== 'needName';
      el('result-online').textContent = text[state.name]?.(state) ?? '';
      el('result-online').classList.toggle('rank', state.name === 'saved');
      el('result-retry').hidden = !(state.name === 'failed' && state.canRetry);
    },
  };
}
