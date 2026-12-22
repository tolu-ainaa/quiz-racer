// Headless game-logic tests. Run with: npm run test:sim
// Steps the real game modules at 120 Hz with scripted input; no browser needed.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Car } from '../src/game/Car.js';
import { loopDelta } from '../src/game/Track.js';
import { QuizManager, QUIZ_TUNING } from '../src/game/QuizManager.js';
import { GameFlow } from '../src/game/GameFlow.js';
import { loadBest, mergeBest, saveBest } from '../src/game/BestTimes.js';
import { TRACKS, trackById } from '../src/game/tracks.js';
import { TRACKS as LIMITS, problemWithRun } from '../server/src/rules.js';
import { trackMap } from '../src/game/trackMap.js';
import { Sound, engineTone } from '../src/game/Sound.js';
import { LOOP, arrange } from '../src/game/Music.js';
import { billboardSpots } from '../src/game/Billboards.js';
import { Input } from '../src/game/Input.js';
import { fovFor } from '../src/game/CameraRig.js';
import { RacePath, compare } from '../src/online/RacePath.js';
import { SeenQuestions } from '../src/game/SeenQuestions.js';
import { seededRandom } from '../src/game/seededRandom.js';
import { RaceState, formatTime } from '../src/game/RaceState.js';

const STEP = 1 / 120;
const questions = JSON.parse(readFileSync(new URL('../src/data/questions.json', import.meta.url), 'utf8'));

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
}
const kmh = (v) => Math.round(v * 3.6);
const keys = (held, steer = 0) => ({ held: (a) => held.includes(a), steer });
const newCar = () => new Car(new THREE.Scene());
const run = (car, sec, inp) => { for (let i = 0; i < sec * 120; i++) car.update(STEP, inp); };

// ---------------------------------------------------------------- car
console.log('\nCar handling');
{
  const car = newCar();
  run(car, 1.5, keys(['throttle']));
  const at1_5 = kmh(car.speed);
  check('accelerates briskly (70–100 km/h after 1.5 s)', at1_5 >= 70 && at1_5 <= 100, `${at1_5} km/h`);

  run(car, 1.5, keys(['throttle']));
  car.hitWall();
  run(car, 1, keys(['throttle']));
  const base = kmh(car.speed);
  check('touching a wall drops top speed back to about 108 km/h', base >= 105 && base <= 114, `${base} km/h`);

  run(car, 6, keys(['throttle']));
  const halfway = kmh(car.speed);
  run(car, 14, keys(['throttle']));
  const top = kmh(car.speed);
  check('clean driving builds gradually to 156 km/h', halfway > 120 && halfway < 145 && Math.abs(top - 156) <= 2, `${base} → ${halfway} → ${top} km/h`);

  const h0 = car.heading;
  run(car, 1, keys(['throttle'], 1));
  const turn = Math.round(((car.heading - h0) * 180) / Math.PI);
  check('steering at top speed is stable (50–110°/s)', turn >= 50 && turn <= 110, `${turn}°/s`);

  run(car, 2, keys(['throttle']));
  const before = car.speed;
  car.boost(1.5);
  run(car, 1.5, keys(['throttle']));
  check('boost jumps to about 170 km/h', Math.abs(kmh(car.speed) - 170) <= 2, `${kmh(before)} → ${kmh(car.speed)} km/h`);
  run(car, 3, keys(['throttle']));
  check('speed settles back after boost', kmh(car.speed) <= top + 3, `${kmh(car.speed)} km/h`);

  const pre = car.speed;
  car.addSpeedModifier(0.75, 1.0);
  run(car, 1.0, keys(['throttle']));
  check('wrong-answer slowdown drops speed ~25%', car.speed < pre * 0.85, `${kmh(pre)} → ${kmh(car.speed)} km/h`);
  run(car, 3, keys(['throttle']));
  check('recovers after slowdown', kmh(car.speed) >= top - 3, `${kmh(car.speed)} km/h`);

  run(car, 1, keys(['brake']));
  check('brakes hard (under 30 km/h after 1 s)', kmh(car.speed) < 30, `${kmh(car.speed)} km/h`);
  run(car, 3, keys(['brake']));
  check('reverses', car.fwdSpeed < -5, `${kmh(car.fwdSpeed)} km/h`);
}

// ---------------------------------------------------------------- track
console.log('\nTrack');
let track = TRACKS[0]; // most checks run on the first track; "Every track" below switches
{
  const p = track.samples[50];
  const left = track.project(p.x + Math.cos(p.h) * 3, p.z - Math.sin(p.h) * 3);
  check('projection: point 3 m left reads lateral +3', Math.abs(left.lateral - 3) < 0.05, left.lateral.toFixed(2));
}

// Simple autopilot: aim at a point ahead on the centreline (with an optional lateral offset).
function drive(car, proj, lane = 0) {
  const target = track.sampleAt(proj.s + 14);
  const tx = target.x + Math.cos(target.h) * lane, tz = target.z - Math.sin(target.h) * lane;
  const want = Math.atan2(tx - car.position.x, tz - car.position.z);
  const err = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading));
  return keys(['throttle'], Math.max(-1, Math.min(1, err * 4)));
}

function placeOnTrack(car, race, pose) {
  car.reset(new THREE.Vector3(pose.x, 0, pose.z), pose.heading);
  const proj = track.project(pose.x, pose.z);
  race.teleported(proj.s);
  return proj;
}

// ---------------------------------------------------------------- full race
console.log('\nRace');
{
  const car = newCar();
  const race = new RaceState(track);
  let proj = placeOnTrack(car, race, track.startPose());
  let maxLateral = 0, wallHits = 0, t = 0;
  while (!race.finished && t < 300) {
    car.update(STEP, drive(car, proj));
    proj = track.constrain(car, proj.index);
    if (proj.hitWall) wallHits++;
    maxLateral = Math.max(maxLateral, Math.abs(proj.lateral));
    race.update(STEP, proj.s);
    t += STEP;
  }
  check('autopilot finishes 3 laps', race.finished && race.lapTimes.length === 3,
    `laps ${race.lapTimes.map(formatTime).join(', ')}, total ${formatTime(race.raceTime)}`);
  check('lap time 14–45 s', race.lapTimes.every((l) => l > 14 && l < 45));
  check('stays on the road', maxLateral <= track.wallOffset, `max lateral ${maxLateral.toFixed(2)} m, wall touches ${wallHits}`);
}

// ---------------------------------------------------------------- shortcut
{
  const car = newCar();
  const race = new RaceState(track);
  let proj = placeOnTrack(car, race, track.startPose());
  // Cross the start line, then teleport to just before the finish (skipping checkpoints 1–3).
  for (let i = 0; i < 4 * 120; i++) {
    car.update(STEP, drive(car, proj));
    proj = track.constrain(car, proj.index);
    race.update(STEP, proj.s);
  }
  const lapBefore = race.lap;
  proj = placeOnTrack(car, race, track.poseAt(track.finishS - 20));
  for (let i = 0; i < 2 * 120; i++) {
    car.update(STEP, drive(car, proj));
    proj = track.constrain(car, proj.index);
    race.update(STEP, proj.s);
  }
  check('shortcut does not count a lap', lapBefore === 1 && race.lap === 1 && race.lapTimes.length === 0,
    `lap ${race.lap}, completed ${race.lapTimes.length}`);
}

// ---------------------------------------------------------------- walls
{
  const car = newCar();
  const race = new RaceState(track);
  const pose = track.poseAt(120);
  let proj = placeOnTrack(car, race, pose);
  // Point the car 40° toward the left wall and floor it.
  car.heading += 0.7;
  car.pace = 1;
  let maxLateral = 0;
  for (let i = 0; i < 3 * 120; i++) {
    car.update(STEP, keys(['throttle']));
    proj = track.constrain(car, proj.index);
    maxLateral = Math.max(maxLateral, Math.abs(proj.lateral));
  }
  check('wall keeps a car driving into it on the track', maxLateral <= track.wallOffset - 0.9,
    `max lateral ${maxLateral.toFixed(2)} m`);
  check('hitting a wall on the track ends the clean run', car.pace < 0.2);
}

// ---------------------------------------------------------------- respawn
{
  const race = new RaceState(track);
  const grid = race.respawnPose();
  const g = track.startPose();
  check('respawn before start goes to the grid', grid.x === g.x && grid.z === g.z);
  race.lastCheckpoint = 2;
  const r = race.respawnPose();
  const proj = track.project(r.x, r.z);
  check('respawn after checkpoint 2 is at checkpoint 2',
    Math.abs(loopDelta(track.checkpoints[2], proj.s, track.length)) < 3);
}

// ---------------------------------------------------------------- quiz
console.log('\nQuiz');
{
  const long = questions.filter((q) => q.q.split(/\s+/).length > 8);
  check('questions are 8 words or fewer', long.length === 0, long.map((q) => q.q).join(' | '));
  check('no duplicate questions', new Set(questions.map((q) => q.q)).size === questions.length, `${questions.length} questions`);
  // Work out the arithmetic ones, so a typo in the answer key can't slip through.
  const wrong = questions.filter(({ q, a }) => {
    const percent = q.match(/^(\d+)% of (\d+) = (\d+)\?$/);
    if (percent) return (percent[1] * percent[2] === percent[3] * 100) !== a;
    const m = q.match(/^(\d+) ([×÷+−]) (\d+) = (\d+)\?$/);
    if (!m) return false;
    const [x, y, r] = [+m[1], +m[3], +m[4]];
    return ({ '×': x * y, '÷': x / y, '+': x + y, '−': x - y }[m[2]] === r) !== a;
  });
  check('arithmetic answers are correct', wrong.length === 0, wrong.map((q) => q.q).join(' | '));

  const counts = [1, 2, 3].map((level) => [true, false].map((a) => questions.filter((q) => q.level === level && q.a === a).length));
  check('each level has plenty of YES and NO questions', counts.flat().every((n) => n >= 100), counts.join(' / '));

  let balanced = true, unique = true, harder = true;
  for (let i = 0; i < 300; i++) {
    const { deck } = new QuizManager(track, questions);
    const yes = deck.filter((q) => q.a).length;
    if (deck.length !== 9 || yes < 4 || yes > 5) balanced = false;
    if (new Set(deck).size !== 9) unique = false;
    if (deck.map((q) => q.level).join('') !== '111222333') harder = false;
  }
  check('each race has 9 questions, 4–5 of them YES', balanced);
  check('no repeats within a race', unique);
  check('lap 1 is easiest, lap 3 is hardest', harder);

  // Someone playing 80 solo races, closing the page after each one.
  let saved = null;
  const storage = { getItem: () => saved, setItem: (_, v) => { saved = v; } };
  const solo = new QuizManager(track, questions);
  const games = [];
  for (let i = 0; i < 80; i++) {
    const seen = new SeenQuestions(questions, storage);
    solo.reset(Math.random, seen);
    solo.deck.forEach((q) => seen.add(q));
    games.push(solo.deck);
  }
  const all = games.flat();
  const firstRepeat = all.findIndex((q, i) => all.indexOf(q) !== i);
  check('playing alone, nothing comes back for a long time', firstRepeat >= 50 * 9, `first repeat in game ${Math.floor(firstRepeat / 9) + 1}`);
  check('and never in the next game, even once the pool runs out', games.every((g, i) => i === 0 || !g.some((q) => games[i - 1].includes(q))));
  const damaged = new SeenQuestions(questions, { getItem: () => '{oops', setItem() { throw new Error('blocked'); } });
  damaged.add(questions[0]);
  check('works with browser storage blocked or damaged', damaged.has(questions[0]) && !damaged.has(questions[1]));

  const order = (seed) => new QuizManager(track, questions, seededRandom(seed)).deck.map((q) => q.q).join();
  check('two players with the same seed get the same questions in the same order', order(7) === order(7) && order(7) !== order(8));

  const quiz = new QuizManager(track, questions);
  check('left = YES, right = NO, divider = no answer',
    quiz.laneAt(3) === true && quiz.laneAt(-3) === false && quiz.laneAt(0.3) === null);
}

// Full race where pick(question) chooses the lane offset to drive in.
function quizRace(pick) {
  const car = newCar();
  const race = new RaceState(track);
  const quiz = new QuizManager(track, questions);
  let proj = placeOnTrack(car, race, track.startPose());
  const results = [], windows = [];
  let t = 0, wallHits = 0, seenFor = 0, inZoneFor = 0;
  while (!race.finished && t < 300) {
    car.update(STEP, drive(car, proj, quiz.active ? pick(quiz.active.question) : 0));
    proj = track.constrain(car, proj.index);
    if (proj.hitWall) wallHits++;
    race.update(STEP, proj.s);
    const r = quiz.update(proj.s, proj.lateral, race);
    if (quiz.active) { seenFor += STEP; if (quiz.active.inZone) inZoneFor += STEP; }
    if (r) {
      results.push(r);
      windows.push({ seenFor, inZoneFor });
      seenFor = inZoneFor = 0;
      if (r.correct) car.boost(r.boostTime);
      else car.addSpeedModifier(QUIZ_TUNING.penaltyMult, QUIZ_TUNING.penaltyTime);
    }
    t += STEP;
  }
  return { race, quiz, results, windows, wallHits };
}
{
  const good = quizRace((q) => (q.a ? 3.5 : -3.5));
  check('right lanes: 9/9 correct', good.race.finished && good.results.length === 9 && good.quiz.correct === 9 && good.quiz.bestStreak === 9,
    `${good.quiz.correct}/${good.results.length}, wall touches ${good.wallHits}`);
  check('longer boost only after 3 in a row',
    good.results.every((r, i) => r.boostTime === (i < 3 ? QUIZ_TUNING.boostTime : QUIZ_TUNING.bigBoostTime)));
  const min = (k) => Math.min(...good.windows.map((w) => w[k])).toFixed(2);
  check('at least 1.2 s in the zone and 2.3 s from first sight', min('inZoneFor') >= 1.2 && min('seenFor') >= 2.3,
    `shortest: ${min('inZoneFor')} s in zone, ${min('seenFor')} s in view`);

  const bad = quizRace((q) => (q.a ? -3.5 : 3.5));
  check('wrong lanes: 0/9, no boosts', bad.results.length === 9 && bad.quiz.correct === 0 && bad.results.every((r) => r.boostTime === 0));
  const none = quizRace(() => 0);
  check('driving on the divider counts as no answer', none.results.length === 9 && none.results.every((r) => r.given === null && !r.correct));
  check('answering well wins races', good.race.raceTime < bad.race.raceTime - 5,
    `all right ${formatTime(good.race.raceTime)}, all wrong ${formatTime(bad.race.raceTime)}`);
}
{
  // Respawning: mid-zone keeps the same question; after answering, the zone stays used up.
  const quiz = new QuizManager(track, questions);
  const race = { lap: 1, finished: false, totalLaps: 3 };
  const z = track.zones[1];
  quiz.update(z.startS - 20, 0, race);
  const q = quiz.active.question;
  quiz.update(z.startS + 20, 3, race);
  quiz.update(z.startS - 34, 0, race);
  check('respawn mid-zone keeps the same question', quiz.active?.question === q && !quiz.active.inZone);
  quiz.update(z.endS + 0.1, 3, race);
  quiz.update(z.startS - 20, 0, race);
  check("respawn after answering can't re-ask the zone", quiz.active === null && quiz.answered === 1);
  race.lap = 3;
  quiz.update(track.finishS - 5, 0, race);
  check('no new question just before the final finish', quiz.active === null);
}

// ---------------------------------------------------------------- menus
console.log('\nMenus and best times');
{
  const log = [];
  const flow = new GameFlow({
    onMenu: () => log.push('menu'), onStart: () => log.push('start'),
    onGo: () => log.push('go'), onFinish: () => log.push('finish'),
  });
  flow.pause(); flow.restart(); flow.toMenu(); flow.finish();
  check('title screen ignores pause, restart, quit and finish', flow.phase === 'menu' && log.length === 0);

  flow.confirm();
  const picking = flow.phase === 'tracks' && flow.picking === 'race';
  flow.closeTracks();
  const back = flow.phase === 'menu';
  flow.openOnline(); flow.openTracks('invite'); flow.closeTracks();
  check('start asks for a track, and back returns where you came from', picking && back && flow.phase === 'online');
  flow.closeOnline();
  log.length = 0;
  flow.start();
  let t = 0;
  while (flow.phase === 'countdown' && t < 10) { flow.tick(STEP); t += STEP; }
  check('countdown lasts 3 s, then GO', flow.phase === 'racing' && Math.abs(t - 3) < 0.02 && log.join() === 'start,go', `${t.toFixed(2)} s`);

  flow.confirm(); flow.restart(); flow.toMenu();
  check("Enter, restart and quit do nothing mid-race", flow.phase === 'racing');
  flow.togglePause();
  const paused = flow.phase;
  flow.confirm();
  check('pause and resume', paused === 'paused' && flow.phase === 'racing');

  flow.pause(); flow.restart(); flow.tick(1); flow.pause(); flow.tick(5);
  const held = flow.countdown;
  flow.confirm();
  check('pausing the countdown holds it', flow.phase === 'countdown' && held === 2);

  flow.tick(5); flow.finish(); flow.pause();
  check('finish leads to results', flow.phase === 'finished' && log.at(-1) === 'finish');
  flow.confirm();
  const again = flow.phase;
  flow.tick(5); flow.finish(); flow.toMenu();
  check('race again and back to title', again === 'countdown' && flow.phase === 'menu');
}
{
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const first = mergeBest(loadBest('track1', storage), 70, 23);
  saveBest('track1', first.best, storage);
  check('first race sets both records, and they reload', first.newTotal && first.newLap && loadBest('track1', storage).total === 70 && loadBest('track1', storage).lap === 23);
  check('each track has its own records, and older ones are kept', loadBest('track2', storage).total === null && store.has('quizracer.track1.best'));
  const second = mergeBest(loadBest('track1', storage), 72, 22);
  check('slower race with a faster lap only beats the lap', !second.newTotal && second.newLap && second.best.total === 70 && second.best.lap === 22);
  store.set([...store.keys()][0], '{broken');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  saveBest('track1', first.best, blocked);
  check('damaged or blocked storage is ignored', loadBest('track1', storage).total === null && loadBest('track1', blocked).lap === null);
}
{
  const { race } = quizRace((q) => (q.a ? 3.5 : -3.5));
  const sum = race.lapTimes.reduce((a, b) => a + b, 0);
  check('lap times add up to the race time', Math.abs(sum - race.raceTime) < 1e-6, formatTime(race.raceTime));
}

// ---------------------------------------------------------------- sound, drift, scenery
console.log('\nSound, drift and scenery');
{
  const idle = engineTone(0, false, false), fast = engineTone(1, true, false), boost = engineTone(1.3, true, true);
  check('engine pitch rises with speed and again with a boost', idle.freq < fast.freq && fast.freq < boost.freq,
    `${idle.freq.toFixed(0)} / ${fast.freq.toFixed(0)} / ${boost.freq.toFixed(0)} Hz`);

  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const sound = new Sound(storage);
  sound.toggleMute();
  sound.correct(true); sound.wrong(); sound.bump(1); // before the first key press: must do nothing, not crash
  sound.update({ running: true, speed: 1, throttle: true, boosting: false, drift: 1 });
  check('mute is remembered, and sounds before the first key press are ignored', new Sound(storage).muted && !sound.ctx);
  const before = new Sound(storage).musicOn;
  sound.toggleMusic();
  sound.setMusicLevel(0.5);
  check('music starts on, and switching it off is remembered separately', before && !new Sound(storage).musicOn && new Sound(storage).muted);
  const tune = arrange();
  const inKey = tune.filter((e) => e.midi).every((e) => [0, 2, 4, 5, 7, 9, 11].includes(e.midi % 12)); // C major, like the answer chimes
  check('the music stays in key with the chimes and inside its loop', inKey && tune.every((e) => e.t >= 0 && e.t < LOOP), `${tune.length} notes, ${LOOP.toFixed(0)} s loop`);
}
{
  const car = newCar();
  run(car, 4, keys(['throttle']));
  let grip = 0, slide = 0;
  for (let i = 0; i < 120; i++) { car.update(STEP, keys(['throttle'], 1)); grip = Math.max(grip, car.drift); }
  for (let i = 0; i < 90; i++) { car.update(STEP, keys(['throttle', 'handbrake'], 1)); slide = Math.max(slide, car.drift); }
  check('normal cornering makes no tire smoke, a handbrake drift does', grip === 0 && slide > 0.3, `${grip.toFixed(2)} / ${slide.toFixed(2)}`);
}
// ---------------------------------------------------------------- touch controls
console.log('\nTouch controls');
{
  globalThis.window ??= { addEventListener() {} }; // Input listens for keys; Node has no window
  const input = new Input();
  check('no automatic gas for keyboard players', !input.held('throttle'));

  input.autoGas = true;
  check('touch players get automatic gas', input.held('throttle') && !input.held('brake') && input.steer === 0);
  input.hold(1, 'left');
  check('left side turns left, still on the gas', input.steer === 1 && input.held('throttle'));
  input.hold(2, 'handbrake');
  check('steer with one thumb, drift with the other', input.steer === 1 && input.held('handbrake') && input.held('throttle'));
  input.hold(2, 'right');
  check('both sides brake instead of steering', input.steer === 0 && input.held('brake') && !input.held('throttle'));
  input.release(1);
  check('lifting one thumb goes back to steering', input.steer === -1 && !input.held('brake') && input.held('throttle'));
  input.release(2);

  input.tap('pause');
  const tapped = input.pressed('pause');
  input.endFrame();
  check('a tapped button acts once', tapped && !input.pressed('pause'));

}
// A whole race using only left / right taps: automatic gas must be drivable flat out.
function tapRace() {
  const input = new Input();
  input.autoGas = true;
  const car = newCar();
  const race = new RaceState(track);
  let proj = placeOnTrack(car, race, track.startPose());
  let walls = 0, t = 0;
  for (; !race.finished && t < 200; t += STEP) {
    const p = track.sampleAt(proj.s + 6 + car.speed * 0.35);
    const want = Math.atan2(p.x - car.position.x, p.z - car.position.z);
    const off = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading));
    input.release(1);
    if (Math.abs(off) > 0.03) input.hold(1, off > 0 ? 'left' : 'right');
    car.update(STEP, input);
    proj = track.constrain(car, proj.index);
    if (proj.hitWall) walls++;
    race.update(STEP, proj.s);
  }
  return { race, walls };
}
{
  const side = (aspect) => 2 * Math.atan(Math.tan((fovFor(68, aspect) * Math.PI) / 360) * aspect) * (180 / Math.PI);
  check('upright phones see enough road; wide screens are unchanged', side(375 / 812) > 49.9 && fovFor(68, 16 / 9) === 68, `${side(375 / 812).toFixed(0)}° across`);
}

// ---------------------------------------------------------------- every track
check('unknown saved track falls back to the first', trackById('gone') === TRACKS[0] && trackById('track3').name === 'Snow Twist');
for (track of TRACKS) {
  console.log(`\nEvery track: ${track.name}`);
  check('loop closes', track.closureError < 0.5 && track.headingError < 0.01, `${track.length.toFixed(0)} m, gap ${track.closureError.toFixed(3)} m`);
  const seconds = track.zones.map((z) => (z.endS - z.startS) / (110 / 3.6));
  check('3 quiz zones, each about 2 s long at 110 km/h', track.zones.length === 3 && seconds.every((t) => Math.abs(t - 2) < 0.4));

  // Separate bits of road must not run into each other.
  let nearest = Infinity;
  for (const p of track.samples.filter((_, i) => i % 4 === 0)) {
    for (const q of track.samples) {
      if (Math.abs(loopDelta(p.s, q.s, track.length)) > 80) nearest = Math.min(nearest, Math.hypot(p.x - q.x, p.z - q.z));
    }
  }
  check('the road never comes close to itself', nearest > track.wallOffset * 2 + 6, `${nearest.toFixed(0)} m apart`);

  const spots = billboardSpots(track);
  const gap = Math.min(...spots.flatMap((b) => [b, ...b.ends]).map((p) => Math.abs(track.project(p.x, p.z).lateral) - track.wallOffset));
  check('billboards stand clear of the walls', spots.length === 4 && gap > 2, `${gap.toFixed(1)} m`);

  const map = trackMap(track);
  const spotsOnMap = track.samples.map((p) => map.place(p.x, p.z));
  check('fits on the mini-map', spotsOnMap.every((p) => p.x >= 8.9 && p.x <= 91.1 && p.y >= 8.9 && p.y <= 91.1));
  const grid = track.startPose();
  const [here, ahead] = [0, 10].map((d) => map.place(grid.x + Math.sin(grid.heading) * d, grid.z + Math.cos(grid.heading) * d));
  check('and starts off pointing up', ahead.y < here.y && Math.abs(ahead.x - here.x) < 0.01);

  const taps = tapRace();
  check('a full race works with taps alone', taps.race.finished && taps.walls === 0, `${formatTime(taps.race.raceTime)}, best lap ${formatTime(taps.race.bestLap)}`);

  const good = quizRace((q) => (q.a ? 3.5 : -3.5));
  const min = (k) => Math.min(...good.windows.map((w) => w[k]));
  check('all 9 questions can be answered', good.race.finished && good.quiz.correct === 9, `${formatTime(good.race.raceTime)}`);
  const fastest = [taps.race, good.race].sort((a, b) => a.raceTime - b.raceTime)[0];
  const slack = fastest.raceTime / LIMITS[track.id]?.race;
  check('the leaderboard accepts a perfect race, but nothing much faster', slack > 1.08 && slack < 1.25
    && problemWithRun({ total: fastest.raceTime, laps: fastest.lapTimes, correct: 9 }, track.id) === null, `limit ${LIMITS[track.id]?.race} s`);
  check('at least 1.2 s in the zone and 2.3 s from first sight', min('inZoneFor') >= 1.2 && min('seenFor') >= 2.3, `${min('inZoneFor').toFixed(2)} s in zone, ${min('seenFor').toFixed(2)} s in view`);
}
[track] = TRACKS;

console.log('\nLeaderboard screen');
{
  const flow = new GameFlow();
  flow.openBoard();
  flow.confirm();
  const open = flow.phase === 'board';
  flow.closeBoard();
  const back = flow.phase === 'menu';
  flow.start();
  flow.openBoard();
  const blocked = flow.phase === 'countdown';
  flow.tick(5);
  flow.finish();
  flow.openBoard();
  flow.closeBoard();
  check('opens from the title or results, returns there, never mid-race', open && back && blocked && flow.phase === 'finished');
}

console.log('\nRacing a rival');
{
  // Someone driving at a steady 40 m/s along x, sampled ten times a second.
  const path = new RacePath();
  for (let i = 0; i <= 20; i++) path.add([i / 10, i * 4, 0, Math.PI / 2, i * 4, 0, 0, 40, 0]);
  path.add([0.5, 999, 0, 0, 999, 0, 0, 0, 0]);
  check('late positions are ignored', path.samples.length === 21);
  check('between samples the car is in between', Math.abs(path.at(1.05).x - 42) < 0.01);
  check('a late update carries on at the same speed, but not for long', Math.abs(path.at(2.2).x - 88) < 0.1 && Math.abs(path.at(9).x - 100) < 0.1);
  const behind = new RacePath(path.samples.map((s) => [s[0] + 0.5, ...s.slice(1)]));
  const lead = compare(path, behind, 2), chase = compare(behind, path, 2);
  check('place and gap in seconds', lead.place === 1 && chase.place === 2 && Math.abs(lead.gap - 0.5) < 0.02 && Math.abs(chase.gap - 0.5) < 0.02);

  const flow = new GameFlow();
  flow.start({ live: true });
  flow.pause();
  flow.countTo(-0.2);
  const went = flow.phase === 'racing';
  flow.pause({ auto: true });
  const stayed = flow.phase === 'racing';
  flow.pause();
  flow.restart();
  check("a live race can't be stopped or restarted, and carries on behind the menu", went && stayed && flow.phase === 'paused' && flow.driving);
  flow.finish();
  check('it can finish behind the menu', flow.phase === 'finished');
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
