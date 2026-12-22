import { RaceLink } from './RaceLink.js';

// A race against a real person: finding them, starting together, who won, and rematches.
// No DOM or game code: it only calls the hooks it's given, so it can be tested in Node.
//
// hooks: {
//   connect(code), post(path, data), name(), screen (see onlineScreen.js),
//   onFound(rival, track), onStarting(), onRace(seed), onRivalSample(sample),
//   onNews(text) (during a race), onAlone() (the rival is gone for good),
//   onResult(summary) (see summary() below)
// }
export class LiveRace {
  constructor({ now, later, ...hooks }) {
    this.hooks = hooks;
    this.link = new RaceLink({ connect: hooks.connect, now, later, on: (event, data) => this[event](data) });
    this.clear();
  }

  clear() {
    this.waitStep = null;   // shows the right waiting screen
    this.showing = false;   // is it on screen?
    this.rival = null;
    this.pending = false;   // start agreed, countdown not showing yet
    this.racing = false;    // the countdown has started at least once
    this.mine = null;       // our { total, correct } once finished
    this.theirs = null;
    this.outcome = null;    // 'won', 'lost' or 'draw', from the server
    this.left = null;       // why the rival is gone
  }

  // ---- what the player presses
  find() {
    return this.enter('/match', () => this.hooks.screen.show('search'));
  }

  /** track: the id to race on. */
  invite(track) {
    return this.enter('/invite', (code) => this.hooks.screen.showInvite(code, track), track);
  }

  joinFriend(code) {
    this.stop();
    this.wait(code, () => this.hooks.screen.show('busy', 'Waiting for your friend to be back in the game…'));
  }

  async enter(path, step, track) {
    this.stop();
    const turn = (this.turn = {});
    this.hooks.screen.show('busy', 'Connecting…');
    try {
      const { code } = await this.hooks.post(path, {});
      if (turn === this.turn) this.wait(code, () => step(code), track);
    } catch (e) {
      if (turn === this.turn) this.hooks.screen.show('problem', e.message);
    }
  }

  wait(code, step, track) {
    this.waitStep = step;
    this.waiting();
    this.link.join(code, this.hooks.name(), track);
  }

  /** Back, quit, or off to do something else. */
  stop() {
    this.turn = null;
    this.link.leave();
    this.clear();
  }

  again() {
    if (!this.mine || !this.outcome || this.left) return;
    this.link.send('again');
    this.hooks.onResult({ ...this.summary(), button: null, note: `Waiting for ${this.rival.name}…` });
  }

  // ---- what the game tells us
  /** Every frame. Starts the countdown for its last three seconds. */
  update() {
    if (!this.pending || this.link.raceClock < -3) return;
    this.pending = false;
    this.racing = true;
    this.hooks.onRace(this.seed);
  }

  sendSample(d) {
    if (this.link.stage === 'racing') this.link.send('p', { d });
  }

  finish({ total, correct }) {
    this.mine = { total, correct };
    this.link.send('finish', this.mine);
    this.report();
  }

  // ---- events from the connection
  waiting() {
    if (this.racing) return this.left ?? this.gone('left'); // they left before the rematch began
    this.rival = null;
    if (this.showing) return;
    this.showing = true;
    this.waitStep?.();
  }

  found({ rival, seed, track }) {
    Object.assign(this, { rival, seed, showing: false, mine: null, theirs: null, outcome: null });
    this.hooks.screen.showFound(rival, track);
    this.hooks.onFound(rival, track);
  }

  start() {
    this.pending = true;
    this.hooks.onStarting();
  }

  rivalSample(d) {
    this.hooks.onRivalSample(d);
  }

  rivalDone({ total, correct }) {
    this.theirs = { total, correct };
    if (!this.mine) this.hooks.onNews(`${this.rival.name} FINISHED`);
  }

  result({ outcome, rival }) {
    this.outcome = outcome;
    if (rival) this.theirs = rival;
    if (this.mine) this.report();
  }

  rematch() {
    if (this.mine) this.hooks.onResult({ ...this.summary(), note: `${this.rival.name} wants a rematch!` });
  }

  gone(why) {
    this.pending = false;
    if (!this.racing) {
      // Paired up, but it fell through before the countdown.
      const name = this.rival?.name ?? 'Your opponent';
      this.stop();
      this.hooks.screen.show('problem', why === 'offline' ? 'The connection dropped. Check your signal and try again.' : `${name} left before the start.`);
      return;
    }
    this.left = why;
    this.link.leave();
    this.hooks.onAlone();
    if (this.mine) this.report();
    else this.hooks.onNews(why === 'offline' ? 'CONNECTION LOST' : `${this.rival.name} LEFT`);
  }

  problem(text) {
    this.stop();
    this.hooks.screen.show('problem', text);
  }

  // ---- who won
  report() {
    this.hooks.onResult(this.summary());
  }

  /** For the results screen. outcome and time are null while unknown; button is null when there's nothing to press. */
  summary() {
    const { name } = this.rival;
    const time = this.theirs?.total ?? null;
    if (this.left) {
      const note = this.left === 'offline' ? 'The connection dropped' : `${name} left`;
      let outcome = this.outcome;
      // They finished before leaving, or they quit and we didn't.
      if (!outcome && time !== null) outcome = this.mine.total < time ? 'won' : 'lost';
      if (!outcome && this.left === 'left') outcome = 'won';
      return { outcome, name, time, note, button: 'Race again' };
    }
    if (!this.outcome) return { outcome: null, name, time, note: `Waiting for ${name} to finish…`, button: null };
    return { outcome: this.outcome, name, time, note: '', button: 'Rematch' };
  }
}
