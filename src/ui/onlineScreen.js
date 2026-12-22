import { setUpNameForm } from './nameForm.js';
import { country } from './country.js';
import { trackById } from '../game/tracks.js';

const LONELY = 15_000; // how long to search before suggesting something else

// The "Race online" screen. One step shows at a time:
// name, choose, invited, invite (waiting for a friend), search (waiting for anyone), found, busy, problem.
export function createOnlineScreen(actions) {
  const el = (id) => document.getElementById(id);
  const steps = [...document.querySelectorAll('#screen-online [data-step]')];
  let lonely = 0;

  for (const [id, action] of [
    ['online-find', 'find'], ['online-invite-new', 'invite'], ['online-join', 'joinFriend'], ['online-cancel', 'cancel'],
    ['online-ghost', 'raceGhost'], ['online-ghost-instead', 'raceGhost'], ['online-again', 'choose'],
  ]) el(id).addEventListener('click', () => actions[action]());

  setUpNameForm(el('online-name'), (name) => actions.saveName(name));

  el('invite-share').addEventListener('click', async () => {
    const url = el('invite-link').value;
    try {
      if (navigator.share) await navigator.share({ title: 'Quiz Racer', text: 'Race me on Quiz Racer!', url });
      else await copy(url);
    } catch { /* closed the share sheet */ }
  });
  el('invite-link').addEventListener('focus', (e) => e.target.select());

  async function copy(url) {
    try {
      await navigator.clipboard.writeText(url);
      el('invite-share').textContent = 'Copied';
    } catch {
      el('invite-link').focus(); // selected, ready to copy by hand
    }
  }

  function show(step, text) {
    clearTimeout(lonely);
    for (const s of steps) s.hidden = s.dataset.step !== step;
    el('online-title').textContent = step === 'found' ? 'Opponent found' : 'Race online';
    if (step === 'busy' || step === 'problem') el(`online-${step}`).textContent = text;
    if (step === 'search') {
      el('online-lonely').hidden = true;
      lonely = setTimeout(() => { el('online-lonely').hidden = false; }, LONELY);
    }
  }

  return {
    show,
    showInvite(code, track) {
      el('invite-track').textContent = trackById(track).name;
      const url = `${location.origin}${location.pathname}?race=${code}`;
      el('invite-link').value = url;
      el('invite-share').textContent = navigator.share ? 'Share link' : 'Copy link';
      show('invite');
    },
    showFound({ name, country: code }, track) {
      const from = country(code);
      show('found');
      el('found-name').textContent = name;
      el('found-from').textContent = from ? `from ${from.name}` : '';
      el('found-track').textContent = trackById(track).name;
    },
  };
}
