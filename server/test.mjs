// Leaderboard tests: rules, nicknames, rankings and sending results. Run with: npm run test:server
// Uses Node's built-in SQLite in place of Cloudflare's, so no account or network is needed.
import { DatabaseSync } from 'node:sqlite';
import { Store, dayOf } from './src/store.js';
import { RateLimit, isPlayerId, problemWithRun } from './src/rules.js';
import { checkName } from './src/names.js';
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
    const calls = [];
    const player = loadProfile(memory());
    if (name) player.setName(name);
    const sender = new RunSender({
      profile: player,
      post: async (path, data) => {
        calls.push(path);
        const reply = replies[path];
        const value = typeof reply === 'function' ? reply(data) : reply;
        if (value instanceof Error) throw value;
        return value;
      },
    });
    return { sender, calls, player };
  };
  const offline = Object.assign(new Error('no signal'), { status: 0 });

  const normal = make({ '/runs/start': { ticket: 't' }, '/runs/finish': SAVED });
  normal.sender.start();
  await normal.sender.finish(RUN);
  check('a finished race is saved', normal.sender.state.name === 'saved' && normal.calls.length === 2);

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

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
