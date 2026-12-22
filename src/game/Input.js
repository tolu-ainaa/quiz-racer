// Keyboard state. Exposes analog-ish axes for the car plus one-shot "pressed" events.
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
};

export class Input {
  constructor() {
    this.down = new Set();
    this.pressedThisFrame = new Set();

    window.addEventListener('keydown', (e) => {
      // Leave browser shortcuts (Ctrl+R...) alone, and let a focused button handle its own keys.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLButtonElement && ['Enter', 'NumpadEnter', 'Space'].includes(e.code)) return;
      if (Object.values(BINDS).some((codes) => codes.includes(e.code))) e.preventDefault();
      if (!this.down.has(e.code)) this.pressedThisFrame.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }

  held(action) {
    return BINDS[action].some((c) => this.down.has(c));
  }

  pressed(action) {
    return BINDS[action].some((c) => this.pressedThisFrame.has(c));
  }

  /** Call once at the end of each rendered frame. */
  endFrame() {
    this.pressedThisFrame.clear();
  }

  get steer() {
    return (this.held('left') ? 1 : 0) - (this.held('right') ? 1 : 0);
  }
}
