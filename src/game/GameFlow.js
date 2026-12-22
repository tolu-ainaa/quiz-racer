// Which screen the game is on, and which moves between screens are allowed.
// Phases: menu → tracks (picking one) → countdown → racing → finished, with paused reachable from
// countdown or racing, board (the leaderboard) from menu or finished, and online (choosing an
// opponent) from menu. Online also goes through tracks to pick one for an invite or a ghost.
export const COUNTDOWN_SECONDS = 3;

export class GameFlow {
  /** hooks: { onMenu, onStart, onGo, onFinish, onBoard, onOnline, onTracks, onRematch }, all optional. */
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.phase = 'menu';
    this.countdown = 0;
    this.resumeTo = null; // phase to go back to after a pause
    this.live = false; // racing a real person: the clock can't be stopped
    this.boardFrom = null; // phase to go back to from the leaderboard
    this.tracksFrom = null; // and from the track picker
    this.picking = null; // what the track is for: 'race', 'invite' or 'ghost'
  }

  /** Main action (Enter): pick a track, resume or race again, depending on the screen. */
  confirm() {
    if (this.phase === 'finished' && this.live) this.hooks.onRematch?.();
    else if (this.phase === 'menu') this.openTracks('race');
    else if (this.phase === 'finished') this.start();
    else if (this.phase === 'paused') this.togglePause();
  }

  start({ live = false } = {}) {
    this.live = live;
    this.boardFrom = null; // a rematch can start while the leaderboard is open
    this.phase = 'countdown';
    this.countdown = COUNTDOWN_SECONDS;
    this.hooks.onStart?.();
  }

  togglePause() {
    if (this.phase === 'paused') this.phase = this.resumeTo;
    else this.pause();
  }

  /** auto: the player switched apps. A live race carries on, so there's nothing to pause. */
  pause({ auto = false } = {}) {
    if (this.phase !== 'racing' && this.phase !== 'countdown') return;
    if (this.live && (auto || this.phase === 'countdown')) return;
    this.resumeTo = this.phase;
    this.phase = 'paused';
  }

  /** Only from the pause screen, so a stray key can't throw away a race. */
  restart() {
    if (this.phase === 'paused' && !this.live) this.start();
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

  openTracks(picking) {
    if (this.phase !== 'menu' && this.phase !== 'online') return;
    this.tracksFrom = this.phase;
    this.picking = picking;
    this.phase = 'tracks';
    this.hooks.onTracks?.();
  }

  closeTracks() {
    if (this.phase === 'tracks') this.phase = this.tracksFrom;
  }

  openOnline() {
    if (this.phase !== 'menu') return;
    this.phase = 'online';
    this.hooks.onOnline?.();
  }

  closeOnline() {
    if (this.phase !== 'online') return;
    this.phase = 'menu';
    this.hooks.onMenu?.();
  }

  /** Back to the screen it was opened from. */
  closeBoard() {
    if (this.phase !== 'board') return;
    this.phase = this.boardFrom;
    this.boardFrom = null;
  }

  /** Is the race itself going on? A live one does, even behind the pause screen. */
  get driving() {
    return this.phase === 'racing' || (this.phase === 'paused' && this.live);
  }

  finish() {
    if (!this.driving) return;
    this.phase = 'finished';
    this.hooks.onFinish?.();
  }

  tick(dt) {
    if (this.phase !== 'countdown') return;
    this.countTo(this.countdown - dt);
  }

  /** Live races set the countdown from the shared clock instead of tick(). */
  countTo(seconds) {
    if (this.phase !== 'countdown') return;
    this.countdown = Math.min(seconds, COUNTDOWN_SECONDS);
    if (this.countdown > 0) return;
    this.countdown = 0;
    this.phase = 'racing';
    this.hooks.onGo?.();
  }
}
