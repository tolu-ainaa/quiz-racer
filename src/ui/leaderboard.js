import { formatTime } from '../game/RaceState.js';
import { setUpNameForm } from './nameForm.js';

let countries = null;
try {
  countries = new Intl.DisplayNames(['en'], { type: 'region' });
} catch { /* very old browser: show the code instead */ }

/** "BR" → { flag, name }, or null when Cloudflare couldn't tell. */
function country(code) {
  if (!/^[A-Z]{2}$/.test(code ?? '') || code === 'XX') return null;
  const flag = String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
  return { flag, name: countries?.of(code) ?? code };
}

// The global leaderboard screen: race or lap, today or all time.
export function createLeaderboard({ post, profile, saveName }) {
  const el = (id) => document.getElementById(id);
  const list = el('board-list');
  const status = el('board-status');
  const retry = el('board-retry');
  const tabs = [...document.querySelectorAll('[data-board]')];
  const view = { kind: 'race', period: 'all' };
  let latest = 0; // ignores replies to a tab the player has already left

  const nameForm = el('board-name');
  const form = setUpNameForm(nameForm, async (name) => {
    await saveName(name);
    rename(false);
    load();
  });
  function rename(on) {
    nameForm.hidden = !on;
    nameForm.closest('.card').classList.toggle('renaming', on);
    el('board-rename').textContent = on ? 'Cancel' : 'Change';
    if (!on) return;
    form.fill(profile.name);
    nameForm.querySelector('input').focus();
  }
  el('board-rename').addEventListener('click', () => rename(nameForm.hidden));

  function cell(className, text) {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text; // never as HTML: other people chose these names
    return span;
  }

  function row({ rank, name, country: code, time, you }) {
    const li = document.createElement('li');
    if (you) li.className = 'you';
    const who = cell('who', name);
    if (you) who.append(cell('tag', 'You'));
    const from = country(code);
    const flag = cell('flag', from?.flag ?? '');
    if (from) {
      flag.title = from.name;
      flag.setAttribute('role', 'img');
      flag.setAttribute('aria-label', from.name);
    }
    li.append(cell('rank', rank), flag, who, cell('time', formatTime(time)));
    return li;
  }

  async function load() {
    const turn = ++latest;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(view[tab.dataset.board] === tab.value));
    el('board-player').hidden = !profile.name;
    el('board-player-name').textContent = profile.name ?? '';
    list.replaceChildren();
    el('board-you').textContent = '';
    retry.hidden = true;
    status.textContent = 'Loading…';
    try {
      const { rows, you } = await post('/board', { ...view, player: profile.id });
      if (turn !== latest) return;
      status.textContent = rows.length ? '' : view.period === 'today' ? 'No times yet today. Finish a race to be first.' : 'No times yet. Finish a race to be first.';
      list.replaceChildren(...rows.map(row));
      list.scrollTop = 0;
      if (you) el('board-you').textContent = `You're ${you.rank} of ${you.of} with ${formatTime(you.time)}`;
    } catch (e) {
      if (turn !== latest) return;
      status.textContent = e.message;
      retry.hidden = false;
    }
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      view[tab.dataset.board] = tab.value;
      load();
    });
  }
  retry.addEventListener('click', load);

  return {
    open() {
      rename(false);
      load();
    },
  };
}
