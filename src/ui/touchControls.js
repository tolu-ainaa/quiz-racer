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

  // Covers lifting, the system taking the touch away, and the controls being hidden.
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    root.addEventListener(type, (e) => input.release(e.pointerId));
  }

  return {
    /** Every frame: drop held fingers when play stops, and light up what's pressed. */
    update(phase) {
      if (!PLAYING.has(phase)) input.fingers.clear();
      for (const side in sides) sides[side].classList.toggle('on', input.touching(side));
    },
  };
}
