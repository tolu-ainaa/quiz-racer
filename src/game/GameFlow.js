// Which screen the game is on, and which moves between screens are allowed.
// Phases: menu → countdown → racing → finished, with paused reachable from countdown or racing,
// and board (the leaderboard) reachable from menu or finished.
export const COUNTDOWN_SECONDS = 3;

export class GameFlow {
  /** hooks: { onMenu, onStart, onGo, onFinish, onBoard }, all optional. */
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.phase = 'menu';
    this.countdown = 0;
    this.resumeTo = null; // phase to go back to after a pause
    this.boardFrom = null; // phase to go back to from the leaderboard
  }

  /** Main action (Enter): start, resume or race again, depending on the screen. */
  confirm() {
    if (this.phase === 'menu' || this.phase === 'finished') this.start();
    else if (this.phase === 'paused') this.togglePause();
  }

  start() {
    this.phase = 'countdown';
    this.countdown = COUNTDOWN_SECONDS;
    this.hooks.onStart?.();
  }

  togglePause() {
    if (this.phase === 'paused') this.phase = this.resumeTo;
    else this.pause();
  }

  pause() {
    if (this.phase !== 'racing' && this.phase !== 'countdown') return;
    this.resumeTo = this.phase;
    this.phase = 'paused';
  }

  /** Only from the pause screen, so a stray key can't throw away a race. */
  restart() {
    if (this.phase === 'paused') this.start();
  }

  toMenu() {
    if (this.phase !== 'paused' && this.phase !== 'finished') return;
    this.phase = 'menu';
    this.hooks.onMenu?.();
  }

  openBoard() {
    if (this.phase !== 'menu' && this.phase !== 'finished') return;
    this.boardFrom = this.phase;
    this.phase = 'board';
    this.hooks.onBoard?.();
  }

  /** Back to the screen it was opened from. */
  closeBoard() {
    if (this.phase !== 'board') return;
    this.phase = this.boardFrom;
    this.boardFrom = null;
  }

  finish() {
    if (this.phase !== 'racing') return;
    this.phase = 'finished';
    this.hooks.onFinish?.();
  }

  tick(dt) {
    if (this.phase !== 'countdown') return;
    this.countdown -= dt;
    if (this.countdown > 0) return;
    this.countdown = 0;
    this.phase = 'racing';
    this.hooks.onGo?.();
  }
}
