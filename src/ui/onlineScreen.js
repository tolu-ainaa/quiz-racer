// The "Race online" screen. One step shows at a time: choose, busy, problem.
export function createOnlineScreen(actions) {
  const el = (id) => document.getElementById(id);
  const steps = [...document.querySelectorAll('#screen-online [data-step]')];
  el('online-ghost').addEventListener('click', () => actions.raceGhost());
  el('online-cancel').addEventListener('click', () => actions.cancel());
  el('online-again').addEventListener('click', () => show('choose'));

  function show(step, text = '') {
    for (const s of steps) s.hidden = s.dataset.step !== step;
    const message = el(`online-${step}`);
    if (message) message.textContent = text;
  }
  return { show };
}
