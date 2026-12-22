// Keyboard and on-screen control state: what's held right now, plus one-shot "pressed" events.
const BINDS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  boost: ['ShiftLeft', 'ShiftRight'],
  reset: ['KeyR'],
  confirm: ['Enter', 'NumpadEnter'],
  pause: ['Escape', 'KeyP'],
  quit: ['KeyQ'],
  mute: ['KeyM'],
  music: ['KeyN'],
};

export class Input {
  constructor() {
    this.down = new Set();
    this.pressedThisFrame = new Set();
    this.fingers = new Map(); // pointer id → action that finger is holding
    this.tapped = new Set();  // on-screen buttons tapped this frame
    this.autoGas = false;     // touch players: the car accelerates by itself

    window.addEventListener('keydown', (e) => {
      // Leave browser shortcuts (Ctrl+R...) alone, and let a focused button handle its own keys.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return; // typing a nickname
      if (e.target instanceof HTMLButtonElement && ['Enter', 'NumpadEnter', 'Space'].includes(e.code)) return;
      if (Object.values(BINDS).some((codes) => codes.includes(e.code))) e.preventDefault();
      if (!this.down.has(e.code)) this.pressedThisFrame.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => {
      this.down.clear();
      this.fingers.clear();
    });
  }

  /** A finger starts holding an on-screen control. Several fingers can hold different ones. */
  hold(finger, action) {
    this.fingers.set(finger, action);
  }

  release(finger) {
    this.fingers.delete(finger);
  }

  /** One-shot on-screen button, like a single key press. */
  tap(action) {
    this.tapped.add(action);
  }

  touching(action) {
    for (const a of this.fingers.values()) if (a === action) return true;
    return false;
  }

  held(action) {
    if (this.autoGas) {
      // Both sides at once means brake (and then reverse); otherwise the gas is always on.
      const braking = this.touching('left') && this.touching('right');
      if (action === 'brake' && braking) return true;
      if (action === 'throttle') return !braking;
    }
    return this.touching(action) || BINDS[action].some((c) => this.down.has(c));
  }

  pressed(action) {
    return this.tapped.has(action) || BINDS[action].some((c) => this.pressedThisFrame.has(c));
  }

  /** Call once at the end of each rendered frame. */
  endFrame() {
    this.pressedThisFrame.clear();
    this.tapped.clear();
  }

  get steer() {
    return (this.held('left') ? 1 : 0) - (this.held('right') ? 1 : 0);
  }
}
