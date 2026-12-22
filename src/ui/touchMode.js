// Is the player using a touchscreen or a keyboard? CSS reads <body data-input="touch|keys">.
// Starts from the device type, then follows whatever the player actually uses,
// so touchscreen laptops and tablets with keyboards both work.
export function createTouchMode() {
  const mode = { active: matchMedia('(pointer: coarse)').matches };
  const set = (active) => {
    mode.active = active;
    document.body.dataset.input = active ? 'touch' : 'keys';
  };
  set(mode.active);
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') set(true); }, true);
  window.addEventListener('keydown', (e) => {
    // A phone's on-screen keyboard also sends key presses.
    if (!(e.target instanceof HTMLInputElement)) set(false);
  }, true);
  return mode;
}
