// On-screen controls for touch players. CSS shows them only in touch mode while driving.
const PLAYING = new Set(['countdown', 'racing']);

export function createTouchControls(input) {
  const root = document.getElementById('touch');
  const steer = document.getElementById('steer');
  const sides = { left: steer.querySelector('.left'), right: steer.querySelector('.right') };

  // Whichever half of the screen a finger is on is the way the car turns.
  // Sliding across the middle switches sides without lifting.
  const follow = (e) => input.hold(e.pointerId, e.clientX < window.innerWidth / 2 ? 'left' : 'right');
  steer.addEventListener('pointerdown', (e) => {
    steer.setPointerCapture(e.pointerId);
    follow(e);
  });
  steer.addEventListener('pointermove', (e) => { if (input.fingers.has(e.pointerId)) follow(e); });

  // Buttons that work for as long as they're held.
  const buttons = [...root.querySelectorAll('[data-hold]')];
  const holding = new Map(); // pointer id → button, so only the touched button lights up
  for (const button of buttons) {
    button.addEventListener('pointerdown', (e) => {
      button.setPointerCapture(e.pointerId);
      holding.set(e.pointerId, button);
      input.hold(e.pointerId, button.dataset.hold);
      navigator.vibrate?.(12); // Android only; iPhones ignore it
    });
  }

  // Buttons that act once per tap.
  for (const button of root.querySelectorAll('[data-tap]')) {
    button.addEventListener('pointerdown', () => input.tap(button.dataset.tap));
  }

  // Covers lifting, the system taking the touch away, and the controls being hidden.
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    root.addEventListener(type, (e) => input.release(e.pointerId));
  }

  // Long presses shouldn't open menus or start text selection mid-corner.
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  return {
    /** Every frame: drop held fingers when play stops, and light up what's pressed. */
    update(phase) {
      if (!PLAYING.has(phase)) input.fingers.clear();
      for (const id of holding.keys()) if (!input.fingers.has(id)) holding.delete(id);
      const lit = new Set(holding.values());
      for (const button of buttons) button.classList.toggle('on', lit.has(button));
      for (const side in sides) sides[side].classList.toggle('on', input.touching(side));
    },
  };
}
