import { setUpNameForm } from './nameForm.js';

// The leaderboard part of the results screen.
export function createOnlineResult(sender) {
  const el = (id) => document.getElementById(id);
  const form = el('result-name');
  setUpNameForm(form, (name) => sender.saveName(name));
  el('result-retry').addEventListener('click', () => sender.send());

  const text = {
    sending: () => 'Saving to the leaderboard…',
    saved: () => 'Saved to the leaderboard',
    failed: (state) => state.message,
  };
  return {
    show(state) {
      form.hidden = state.name !== 'needName';
      el('result-online').textContent = text[state.name]?.(state) ?? '';
      el('result-retry').hidden = !(state.name === 'failed' && state.canRetry);
    },
  };
}
