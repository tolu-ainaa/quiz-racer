// Leaderboard tests: rules, nicknames, rankings and sending results. Run with: npm run test:server
// Uses Node's built-in SQLite in place of Cloudflare's, so no account or network is needed.
import { DatabaseSync } from 'node:sqlite';
import { Store, dayOf } from './src/store.js';
import { RateLimit, isPlayerId, problemWithRun } from './src/rules.js';
import { checkName } from './src/names.js';
import { Room } from './src/Room.js';
import { pickRoom } from './src/lobby-rules.js';
import { TRACKS, isRecording, isTrack } from './src/rules.js';
import { LiveRace } from '../src/online/LiveRace.js';
import { RunSender } from '../src/online/RunSender.js';
import { loadProfile } from '../src/online/profile.js';
import { rankText } from '../src/ui/onlineResult.js';

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
}
function newStore() {
  const db = new DatabaseSync(':memory:');
  return new Store({
    exec(query, ...values) {
      const rows = db.prepare(query).all(...values); // runs straight away, like Cloudflare's
      return { toArray: () => rows };
    },
  });
}
const id = (letter) => letter.repeat(32);
const NOW = Date.UTC(2026, 11, 22, 12);
const DAY = 86400_000;

console.log('\nRules');
{
  const good = { total: 70.05, laps: [24, 23.05, 23], correct: 7 };
  check('a normal race is accepted', problemWithRun(good) === null);
  check('a near-perfect race is accepted', problemWithRun({ total: 48.4, laps: [18.2, 15.1, 15.1], correct: 9 }) === null);
  const bad = [
    { ...good, total: 40, laps: [13, 13, 14] }, { ...good, total: 60 }, { ...good, laps: [35, 35.05] },
    { ...good, total: '70' }, { ...good, total: NaN }, { ...good, laps: null }, { ...good, correct: 10 }, { ...good, correct: 1.5 }, {},
  ];
  check('impossible and malformed races are refused', bad.every((run) => problemWithRun(run) !== null));
  check('each track has its own fastest believable time', problemWithRun({ total: 48.4, laps: [18.2, 15.1, 15.1], correct: 9 }, 'track2') !== null
    && problemWithRun({ total: 58, laps: [20, 19, 19], correct: 9 }, 'track2') === null);
  check('unknown tracks are refused', Object.keys(TRACKS).every(isTrack) && !['track9', 'toString', null, 1].some(isTrack));
  check('player ids must be 32 hex characters', isPlayerId(id('a')) && !isPlayerId('a') && !isPlayerId(null) && !isPlayerId(id('z')));
  const limit = new RateLimit(2, 1000);
  const tries = [limit.allow('x', 0), limit.allow('x', 1), limit.allow('x', 2), limit.allow('y', 3), limit.allow('x', 1001)];
  check('spam is limited per address, then allowed again', tries.join() === 'true,true,false,true,true');
}

console.log('\nNicknames');
{
  const fine = ['Tolu', 'José 7', 'りんご', 'Speedy_Fox', 'Scunthorpe', 'अमित'];
  check('names from any language are fine', fine.every((n) => checkName(n).name === n), fine.filter((n) => !checkName(n).name).join());
  check('spaces are tidied', checkName('  Big   Al ').name === 'Big Al');
  const refused = ['', 'a', 'x'.repeat(17), '<b>hi</b>', '...', 'fuck', 'F.u.c.k', 'f u c k', 'sh1t', null, 5];
  check('rude, blank and odd names are refused', refused.every((n) => checkName(n).error), refused.filter((n) => !checkName(n).error).join());
}

console.log('\nRankings');
{
  const store = newStore();
  for (const [letter, name, total] of [['a', 'Ana', 70], ['b', 'Ben', 66], ['c', 'Cy', 80]]) {
    store.savePlayer(id(letter), name, 'BR');
    store.saveRun(id(letter), { total, lap: total / 3.2 }, NOW);
  }
  const names = (period) => store.top('race', period, id('a')).map((r) => r.name).join();
  check('fastest first', names('all') === 'Ben,Ana,Cy');
  store.saveRun(id('a'), { total: 90, lap: 30 }, NOW);
  check('a slower race does not replace your best', store.rank(id('a'), 'race', 'all').time === 70);
  store.saveRun(id('c'), { total: 60, lap: 19 }, NOW + DAY);
  check('a faster race moves you up', names('all') === 'Cy,Ben,Ana');
  check('today only has today', names(dayOf(NOW + DAY)) === 'Cy');
  const mine = store.rank(id('a'), 'race', 'all');
  check('your rank and the number of players', mine.rank === 3 && mine.of === 3);
  check('no rank before your first race', store.rank(id('d'), 'race', 'all') === null);
  const rows = store.top('race', 'all', id('a'));
  check('private ids never leave the server', !JSON.stringify(rows).includes(id('b')) && rows.filter((r) => r.you).length === 1);
  store.rename(id('b'), 'Benny');
  check('renaming updates the board', names('all') === 'Cy,Benny,Ana');
  store.savePlayer(id('e'), 'Eve', null);
  store.saveRun(id('e'), { total: 66, lap: 21 }, NOW + 5);
  check('ties go to whoever got there first', names('all') === 'Cy,Benny,Eve,Ana' && store.rank(id('e'), 'race', 'all').rank === 3);

  store.addTicket('t1', id('a'), NOW);
  check('a ticket only works for its own player', store.ticket('t1', id('a'), NOW + 1) && !store.ticket('t1', id('b'), NOW + 1));
  store.tidy(NOW + 10 * DAY);
  check('old days and tickets are cleared, all-time stays', names(dayOf(NOW)) === '' && names('all').length > 0 && !store.ticket('t1', id('a'), NOW + 1));
}

console.log('\nSending results');
{
  const memory = () => {
    const data = {};
    return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  };
  const storage = memory();
  const profile = loadProfile(storage);
  profile.setName('Tolu');
  check('your player id and nickname survive a reload', loadProfile(storage).id === profile.id && loadProfile(storage).name === 'Tolu');
  check('a browser that blocks storage still works', isPlayerId(loadProfile({ getItem() { throw new Error(); }, setItem() { throw new Error(); } }).id));

  const RUN = { total: 70, laps: [24, 23, 23], correct: 7 };
  const SAVED = { all: { rank: 1, of: 1 }, today: { rank: 1, of: 1 } };
  const make = (replies, name = 'Tolu') => {
    const calls = [], tracks = [];
    const player = loadProfile(memory());
    if (name) player.setName(name);
    const sender = new RunSender({
      profile: player,
      post: async (path, data) => {
        calls.push(path);
        tracks.push(data.track);
        const reply = replies[path];
        const value = typeof reply === 'function' ? reply(data) : reply;
        if (value instanceof Error) throw value;
        return value;
      },
    });
    return { sender, calls, tracks, player };
  };
  const offline = Object.assign(new Error('no signal'), { status: 0 });

  const normal = make({ '/runs/start': { ticket: 't' }, '/runs/finish': SAVED });
  normal.sender.start('track2');
  await normal.sender.finish(RUN);
  check('a finished race is saved', normal.sender.state.name === 'saved' && normal.calls.length === 2);
  check('and goes to the leaderboard of its own track', normal.tracks.join() === 'track2,track2');

  const first = make({ '/runs/start': { ticket: 't' }, '/name': ({ name }) => ({ name: name.trim() }), '/runs/finish': SAVED }, null);
  first.sender.start();
  await first.sender.finish(RUN);
  const asked = first.sender.state.name === 'needName';
  await first.sender.saveName(' Zed ');
  check('new players pick a name first, then the race is saved', asked && first.sender.state.name === 'saved' && first.player.name === 'Zed');

  let signal = false;
  const patchy = make({ '/runs/start': { ticket: 't' }, '/runs/finish': () => (signal ? SAVED : offline) });
  patchy.sender.start();
  await patchy.sender.finish(RUN);
  const failed = patchy.sender.state;
  signal = true;
  await patchy.sender.send();
  check('losing signal at the finish can be retried', failed.name === 'failed' && failed.canRetry && patchy.sender.state.name === 'saved');

  const away = make({ '/runs/start': offline });
  away.sender.start();
  await away.sender.finish(RUN);
  check('racing offline explains itself and offers no useless retry', away.sender.state.name === 'failed' && !away.sender.state.canRetry);

  let release;
  const slow = make({ '/runs/start': { ticket: 't' }, '/runs/finish': () => new Promise((r) => { release = () => r(SAVED); }) });
  slow.sender.start();
  const pending = slow.sender.finish(RUN);
  await new Promise((r) => setTimeout(r, 5));
  slow.sender.start();
  release();
  await pending;
  check('a late reply does not show up in the next race', slow.sender.state.name === 'idle');
  check('rank text', rankText({ all: { rank: 27, of: 1300 }, today: { rank: 2, of: 9 } }) === 'World rank 27 of 1,300 · Today 2 of 9');
}

console.log('\nRecorded runs');
{
  const store = newStore();
  const samples = (total) => Array.from({ length: Math.floor(total * 10) }, (_, i) => [i / 10 + 0.01, 1, 2, 3, i, 0, 0, 30, 0]);
  check('real recordings are accepted, junk is refused', isRecording(samples(50), 50)
    && ![null, [], samples(20), [[1, 2]], samples(50).reverse(), samples(50).map((s) => [...s.slice(0, 8), 'x'])].some((s) => isRecording(s, 50)));
  store.savePlayer(id('a'), 'Ana', 'BR');
  const first = store.beatsGhost(60);
  store.saveGhost(id('a'), 60, samples(5));
  check('only a faster run replaces the ghost', first && !store.beatsGhost(60) && store.beatsGhost(59.9) && store.ghost().name === 'Ana' && store.ghost().samples.length === 50);
}

// Two phones and one room, with a pretend clock and network. Each phone's own clock is different.
function world() {
  const w = { time: 1_000_000, timers: [], sockets: {}, alarmAt: null };
  const later = (fn, ms) => w.timers.push({ at: w.time + ms, fn });
  const room = new Room({
    now: () => w.time,
    seed: () => w.seed ?? 42,
    send: (slot, m) => { const s = w.sockets[slot]; later(() => s.readyState === 1 && s.onmessage({ data: JSON.stringify(m) }), 40); },
    drop: (slot) => close(slot, 4000),
    alarm: (at) => { w.alarmAt = at; },
    waiting: (yes) => { w.waiting = yes; },
    save: () => {},
  });
  function close(slot, code) {
    const s = w.sockets[slot];
    if (!s) return;
    delete w.sockets[slot];
    s.readyState = 3;
    later(() => s.onclose({ code }), 40);
  }
  function connect() {
    const socket = { readyState: 0 };
    const slot = ['a', 'b'].find((x) => !w.sockets[x]);
    if (!slot) {
      later(() => socket.onclose({ code: 4001 }), 40);
      return Object.assign(socket, { close() {} });
    }
    w.sockets[slot] = socket;
    later(() => { socket.readyState = 1; socket.onopen(); }, 40);
    socket.send = (data) => later(() => w.sockets[slot] === socket && room.handle(slot, JSON.parse(data), 'BR'), 40);
    socket.close = () => { if (w.sockets[slot] === socket) { close(slot, 1000); room.leave(slot); } };
    return socket;
  }
  w.cut = (slot) => { close(slot, 1006); room.leave(slot); };
  w.sleep = (slot) => { w.sockets[slot].send = () => {}; w.sockets[slot].onmessage = () => {}; };
  w.run = (ms) => {
    for (const end = w.time + ms; w.time < end; w.time += 5) {
      for (const t of w.timers.filter((t) => t.at <= w.time)) { w.timers.splice(w.timers.indexOf(t), 1); t.fn(); }
      if (w.alarmAt !== null && w.time >= w.alarmAt) { w.alarmAt = null; room.alarm(); }
      for (const p of w.phones) p.live.update();
    }
  };
  w.phones = [];
  w.phone = (name, clockError) => {
    const p = { step: null, samples: [], news: [] };
    p.live = new LiveRace({
      connect, later, now: () => w.time + clockError, name: () => name,
      post: async () => ({ code: 'ABCDEF' }),
      screen: { show: (step) => { p.step = step; }, showInvite: () => { p.step = 'invite'; }, showFound: () => { p.step = 'found'; } },
      onFound: (_, track) => { p.track = track; }, onStarting() {}, onAlone: () => { p.alone = true; },
      onRace: (seed) => { p.seed = seed; p.shown = w.time; p.goAt = w.time - p.live.link.raceClock * 1000; p.result = null; },
      onRivalSample: (d) => p.samples.push(d), onNews: (t) => p.news.push(t), onResult: (r) => { p.result = r; },
    });
    w.phones.push(p);
    return p;
  };
  return w;
}
function pair(seed) {
  const w = world();
  w.seed = seed;
  const ana = w.phone('Ana', 5_000), ben = w.phone('Ben', -90_000);
  ana.live.joinFriend('ABCDEF');
  w.run(1000);
  ben.live.joinFriend('ABCDEF');
  w.run(4000);
  return { w, ana, ben };
}

console.log('\nLive races');
{
  const { w, ana, ben } = pair();
  check('two phones with different clocks start at the same moment', Math.abs(ana.goAt - ben.goAt) < 20 && ana.shown && ben.shown, `${Math.abs(ana.goAt - ben.goAt).toFixed(0)} ms apart`);
  check('both get the same questions', ana.seed === 42 && ben.seed === 42);
  ana.live.sendSample([1, 2, 3, 4, 5, 6, 0, 30, 0]);
  ana.live.sendSample(['x']);
  w.run(200);
  check('positions reach the other phone, junk does not', ben.samples.length === 1 && ana.samples.length === 0);

  w.run(60_000);
  const time = () => (w.time - ana.goAt) / 1000;
  const anaTime = time();
  ana.live.finish({ total: anaTime, correct: 8 });
  w.run(200);
  check('first across the line waits for the other', ana.result.outcome === null && ana.result.button === null && ben.news.join() === 'Ana FINISHED');
  w.run(3000);
  ben.live.finish({ total: 20, correct: 9 });
  w.run(200);
  check('the winner is decided by the server, not a made-up time', ana.result.outcome === 'won' && ben.result.outcome === 'lost' && ana.result.time > anaTime);

  ben.live.again();
  w.run(200);
  check('a rematch needs both players', /wants a rematch/.test(ana.result.note) && ben.result.button === null);
  const before = ana.goAt;
  ana.live.again();
  w.run(5000);
  check('and then starts a new race', ana.goAt > before && Math.abs(ana.goAt - ben.goAt) < 20 && ana.result === null);

  w.cut('b');
  w.run(300);
  check('leaving mid-race tells the other player', ana.alone && ana.news.includes('Ben LEFT') && ben.news.includes('CONNECTION LOST'));
  ana.live.finish({ total: 50, correct: 5 });
  check('who then wins, and can race again', ana.result.outcome === 'won' && ana.result.button === 'Race again');
}
{
  const { w, ana, ben } = pair();
  w.run(60_000);
  ana.live.finish({ total: (w.time - ana.goAt) / 1000, correct: 8 });
  w.run(91_000);
  check("a player who never finishes can't keep the winner waiting", ana.result.outcome === 'won' && ben.live.outcome === 'lost');
}
{
  const w = world();
  const ana = w.phone('Ana', 0), ben = w.phone('Ben', 0);
  ana.live.joinFriend('ABCDEF');
  w.run(500);
  w.sleep('a');
  ben.live.joinFriend('ABCDEF');
  w.run(7000);
  check('a phone that has gone to sleep is dropped, not waited for', !ben.shown && ben.step === 'busy');
  w.run(5000);
  check('and gets back in when it wakes up', ana.shown && ben.shown);
}
{
  const { w, ana } = pair();
  const cy = w.phone('Cy', 0);
  cy.live.joinFriend('ABCDEF');
  w.run(15_000);
  check("a third player can't join", cy.step === 'problem' && ana.live.racing && !ana.alone);
}
{
  const tracks = [42, 43, 44].map((seed) => {
    const { ana, ben } = pair(seed);
    return ana.track === ben.track && ana.track;
  });
  check('strangers get a random track, the same for both', tracks.join() === 'track1,track2,track3');

  const w = world();
  const ana = w.phone('Ana', 0), ben = w.phone('Ben', 0);
  ana.live.invite('track3');
  await new Promise((r) => setTimeout(r)); // the invite code arrives
  w.run(1000);
  ben.live.joinFriend('ABCDEF');
  w.run(4000);
  check("an invite uses the inviter's track", ana.track === 'track3' && ben.track === 'track3' && ana.shown && ben.shown);
  w.run(60_000);
  for (const p of [ana, ben]) p.live.finish({ total: (w.time - p.goAt) / 1000, correct: 8 });
  w.run(200);
  ana.track = ben.track = null;
  ana.live.again();
  ben.live.again();
  w.run(1000);
  check('and so does the rematch', ana.track === 'track3' && ben.track === 'track3');
}
{
  // Someone whose page was open since before there was a choice of tracks.
  const sent = [];
  const room = new Room({ now: () => 0, seed: () => 44, send: (slot, m) => sent.push(m), drop() {}, alarm() {}, waiting() {}, save() {} });
  room.handle('a', { t: 'hello', v: 2, name: 'Ana', me: 'a', track: 'track2' });
  room.handle('b', { t: 'hello', name: 'Ben', me: 'b' });
  check('an older version of the game still gets a track it has', sent.filter((m) => m.t === 'found').every((m) => m.track === 'track1'));
}
{
  const first = pickRoom([], 0);
  const second = pickRoom(first.queue, 1000);
  check('two people searching meet in the same room', second.code === first.code && second.queue.length === 0);
  check('rooms nobody came back to are forgotten', pickRoom(first.queue, 31 * 60_000).code !== first.code);
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
