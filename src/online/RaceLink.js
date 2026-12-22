// The live connection to a race room. No DOM, so it can be tested in Node.
//
// Events passed to on(event, data):
//   waiting, found { rival, seed, track }, start, rivalSample (a list, see RacePath.js), rivalDone { total, correct },
//   result { outcome, rival }, rematch (they want one), gone ('left' or 'offline'), problem (text)
const PINGS = 5;
const RETRY = 1500;
const MAX_RETRIES = 40; // about a minute with the screen on
const MAX_FULL = 6;     // a full room may just be holding our own old connection for a moment
const FULL = 4001;      // see server/src/raceRoom.js

export class RaceLink {
  constructor({ connect, on, now = () => performance.now(), later = (fn, ms) => setTimeout(fn, ms) }) {
    this.connect = connect; // (code) → WebSocket
    this.on = on;
    this.now = now;
    this.later = later;
    this.me = Math.random().toString(36).slice(2); // tells the room this is the same phone coming back
    this.socket = null;
    this.stage = 'off'; // off, waiting, found, racing, over
  }

  /** track: the id this player picked for an invite. Otherwise the room decides. */
  join(code, name, track = null) {
    this.leave();
    Object.assign(this, { code, name, track, retries: 0, full: 0, stage: 'waiting' });
    this.open();
  }

  open() {
    const socket = this.connect(this.code);
    this.socket = socket;
    this.clock = null; // { offset, delay } of the quickest ping so far
    this.pongs = 0;
    this.answered = false;
    socket.onopen = () => {
      this.send('hello', { v: 2, name: this.name, me: this.me, track: this.track ?? undefined });
      this.ping();
    };
    socket.onmessage = (e) => { if (socket === this.socket) this.receive(JSON.parse(e.data)); };
    socket.onclose = (e) => { if (socket === this.socket) this.dropped(e?.code); };
  }

  send(t, data = {}) {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify({ t, ...data }));
  }

  ping() {
    this.send('ping', { c: this.now() });
  }

  /** The server's clock, so both phones agree on when GO is. */
  serverNow() {
    return this.now() + (this.clock?.offset ?? 0);
  }

  /** Seconds since GO (negative before it). */
  get raceClock() {
    return (this.serverNow() - this.startAt) / 1000;
  }

  receive(m) {
    if (m.t === 'pong') return this.pong(m);
    if (m.t === 'p') return this.on('rivalSample', m.d);
    if (m.t === 'wait') {
      this.stage = 'waiting';
      this.retries = this.full = 0;
      this.on('waiting');
    } else if (m.t === 'found') {
      this.stage = 'found';
      this.answered = false;
      this.on('found', m);
      this.answer();
    } else if (m.t === 'start') {
      this.stage = 'racing';
      this.startAt = m.at;
      this.on('start', m);
    } else if (m.t === 'result') {
      this.stage = 'over';
      this.on('result', m);
    } else if (m.t === 'left') {
      this.leave(); // nobody left to race in this room
      this.on('gone', 'left');
    } else if (m.t === 'again') this.on('rematch');
    else if (m.t === 'rivalDone') this.on('rivalDone', m);
  }

  pong({ c, s }) {
    const now = this.now();
    const delay = now - c;
    // The quickest round trip gives the most accurate clock.
    if (!this.clock || delay < this.clock.delay) this.clock = { delay, offset: s + delay / 2 - now };
    this.pongs++;
    if (this.pongs < PINGS) this.ping();
    this.answer();
  }

  /** "Ready", once the clocks agree. */
  answer() {
    if (this.stage !== 'found' || this.answered || this.pongs < PINGS) return;
    this.answered = true;
    this.send('ready');
  }

  dropped(code) {
    this.socket = null;
    if (this.stage === 'racing' || this.stage === 'over') {
      this.stage = 'off';
      this.on('gone', 'offline');
      return;
    }
    // Phones cut the connection when you switch apps, for example to send the invite. Reconnect.
    if (this.stage === 'off') return;
    this.stage = 'waiting';
    if (code === FULL && ++this.full > MAX_FULL) {
      this.stage = 'off';
      this.on('problem', 'That race already has two players. Ask for a new link.');
      return;
    }
    if (this.retries++ >= MAX_RETRIES) {
      this.stage = 'off';
      this.on('problem', "Couldn't connect. Check your signal and try again.");
      return;
    }
    this.on('waiting');
    const turn = (this.turn = {});
    this.later(() => { if (this.stage === 'waiting' && turn === this.turn) this.open(); }, RETRY);
  }

  leave() {
    const { socket } = this;
    this.turn = null;
    this.stage = 'off';
    this.socket = null;
    socket?.close();
  }
}
