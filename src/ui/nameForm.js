/** Wires up a nickname form. onSave(name) may throw an Error to show under the box. */
export function setUpNameForm(form, onSave) {
  const input = form.querySelector('input');
  const button = form.querySelector('button');
  const error = form.querySelector('.error');
  const clear = () => { error.textContent = ''; };

  input.addEventListener('input', clear);
  // The phone's keyboard covers half the screen: keep the box in the half that's left.
  input.addEventListener('focus', () => setTimeout(() => input.scrollIntoView({ block: 'center' }), 300));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    if (input.value.trim().length < 2) {
      error.textContent = 'Use at least 2 characters';
      return;
    }
    clear();
    button.disabled = true;
    try {
      await onSave(input.value);
      input.blur(); // puts the keyboard away
    } catch (problem) {
      error.textContent = problem.message;
    } finally {
      button.disabled = false;
    }
  });
  return { fill(name) { input.value = name ?? ''; clear(); } };
}
