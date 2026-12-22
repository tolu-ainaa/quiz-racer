import * as THREE from 'three';
import { Input } from './game/Input.js';
import { Car } from './game/Car.js';
import { CameraRig } from './game/CameraRig.js';
import { TRACKS, loadTrack, trackById, saveTrack } from './game/tracks.js';
import { Stage } from './game/Stage.js';
import { RaceState } from './game/RaceState.js';
import { QuizManager, QUIZ_TUNING } from './game/QuizManager.js';
import { Smoke } from './game/Smoke.js';
import { RivalCar } from './game/RivalCar.js';
import { Sound } from './game/Sound.js';
import { GameFlow } from './game/GameFlow.js';
import { loadBest, mergeBest, saveBest } from './game/BestTimes.js';
import { createScreens } from './ui/screens.js';
import { createHud } from './ui/hud.js';
import { createMiniMap } from './ui/miniMap.js';
import { createTouchMode } from './ui/touchMode.js';
import { createTouchControls } from './ui/touchControls.js';
import { createTrackPicker } from './ui/trackPicker.js';
import { createLeaderboard } from './ui/leaderboard.js';
import { createOnlineResult } from './ui/onlineResult.js';
import { ONLINE, connectRoom, post } from './online/api.js';
import { loadProfile } from './online/profile.js';
import { RunSender } from './online/RunSender.js';
import { Versus } from './online/Versus.js';
import { LiveRace } from './online/LiveRace.js';
import { SeenQuestions } from './game/SeenQuestions.js';
import { seededRandom } from './game/seededRandom.js';
import { createOnlineScreen } from './ui/onlineScreen.js';
import questions from './data/questions.json';

const DEBUG = new URLSearchParams(location.search).has('debug');

// Phones and tablets: fewer pixels and a smaller shadow map keep it smooth and save battery.
const MOBILE = matchMedia('(pointer: coarse)').matches;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 600);

let chosen = loadTrack(); // the player's own pick; an online race may be on another one
let track = chosen;
const stage = new Stage(scene, { shadowSize: MOBILE ? 1024 : 2048 });
stage.load(track);
const smoke = new Smoke(scene);
const rivalCar = new RivalCar(scene);

const sound = new Sound();
const input = new Input();
const touchMode = createTouchMode();
const touchControls = createTouchControls(input);
const car = new Car(scene);
const race = new RaceState(track);
const quiz = new QuizManager(track, questions);
const seen = new SeenQuestions(questions);
const hud = createHud();
const miniMap = createMiniMap();
miniMap.setTrack(track);
const versus = new Versus(rivalCar);
let along = 0;       // metres along the track
let lateral = 0;     // metres left (+) or right (-) of the centreline
let trackIndex = -1; // last projection index, speeds up the next lookup

function placeCar(pose) {
  car.reset(new THREE.Vector3(pose.x, 0, pose.z), pose.heading);
  const proj = track.project(pose.x, pose.z);
  trackIndex = proj.index;
  along = proj.s;
  race.teleported(proj.s);
  smoke.clear();
  rig.snap();
}

// Lane answer locked in: boost or sputter.
function applyAnswer(result) {
  if (result.correct) {
    car.boost(result.boostTime);
    sound.correct(result.boostTime > QUIZ_TUNING.boostTime);
  } else {
    car.addSpeedModifier(QUIZ_TUNING.penaltyMult, QUIZ_TUNING.penaltyTime);
    smoke.start(QUIZ_TUNING.penaltyTime);
    sound.wrong();
  }
  hud.showAnswer(result, quiz);
}

const rig = new CameraRig(camera, car);
placeCar(track.startPose());

/** seed: a live race's, so both players get the same questions. */
function toGrid(seed) {
  race.reset();
  if (seed === undefined) quiz.reset(Math.random, seen);
  else quiz.reset(seededRandom(seed));
  hud.reset();
  versus.restart();
  lastCount = 0;
  placeCar(track.startPose());
}

/** Swap to another track and put the car on its grid. */
function useTrack(next) {
  if (next === track) return;
  track = race.track = quiz.track = next;
  stage.load(track);
  miniMap.setTrack(track);
  toGrid();
}

const trackPicker = createTrackPicker(TRACKS, {
  bestOf: (t) => loadBest(t.id),
  onPick(next) {
    chosen = next;
    saveTrack(next);
    useTrack(next);
    const { picking } = flow;
    if (picking === 'race') return flow.start();
    flow.closeTracks();
    if (picking === 'invite') live.invite(track.id);
    else raceGhost();
  },
});

let lastCount = 0;    // countdown number last beeped
let lastQuestion = null;
let bumpCooldown = 0; // seconds until another wall thud may play
document.body.dataset.online = ONLINE ? 'on' : 'off';
const profile = loadProfile();
const sender = new RunSender({ post, profile, onChange: (state) => onlineResult.show(state) });
const onlineResult = createOnlineResult(sender);
const leaderboard = createLeaderboard({ post, profile, tracks: TRACKS, saveName: (name) => sender.saveName(name) });
const sending = ONLINE && !DEBUG; // the test boost would make times meaningless

// Opened from a friend's invite link? Then tidy the address, so a refresh doesn't join again.
let invitedTo = new URLSearchParams(location.search).get('race')?.toUpperCase() ?? '';
if (!ONLINE || !/^[A-Z0-9]{6}$/.test(invitedTo)) invitedTo = null;
if (invitedTo) history.replaceState(null, '', location.pathname);

const onlineScreen = createOnlineScreen({
  raceGhost() {
    live.stop(); // may have been searching
    onlineScreen.show('choose');
    flow.openTracks('ghost');
  },
  find: () => live.find(),
  invite: () => flow.openTracks('invite'),
  joinFriend: () => live.joinFriend(invitedTo),
  choose() {
    invitedTo = null;
    onlineScreen.show('choose');
  },
  async saveName(name) {
    await sender.saveName(name);
    chooseRace();
  },
  cancel: () => flow.closeOnline(),
});

function chooseRace() {
  if (!profile.name) onlineScreen.show('name');
  else onlineScreen.show(invitedTo ? 'invited' : 'choose');
}

let seed; // of the live race being started
const live = new LiveRace({
  connect: connectRoom,
  post,
  name: () => profile.name,
  screen: onlineScreen,
  onFound({ name }, id) {
    invitedTo = null;
    useTrack(trackById(id)); // before the rival, who waits on its grid
    setRival({ name, live: true, samples: [gridSample()] });
  },
  onStarting: () => { if (sending) sender.start(track.id); },
  onRace(raceSeed) {
    seed = raceSeed;
    flow.start({ live: true });
  },
  onRivalSample: (sample) => versus.rival?.path.add(sample),
  onNews: (text) => hud.flash(text, 1800),
  onAlone() {
    flow.live = false; // from here on it's an ordinary race
    if (!race.finished) setRival(null);
  },
  onResult: (result) => screens.showVersusResult(result),
});

/** Where the rival waits until their first position arrives. */
function gridSample() {
  const { x, z, heading } = track.startPose();
  return [0, x, z, heading, -8, 0, 0, 0, 0];
}

function setRival(rival) {
  if (rival) versus.setRival(rival);
  else versus.clear();
  hud.setRival(rival?.name ?? null);
}

async function raceGhost() {
  onlineScreen.show('busy', 'Loading the fastest race…');
  try {
    const { name, time, samples } = await post('/ghost', { track: track.id });
    if (flow.phase !== 'online') return; // went back while it was loading
    setRival({ name, samples, total: time });
    flow.start();
  } catch (e) {
    onlineScreen.show('problem', e.message);
  }
}

function showWinner() {
  const { rival } = versus;
  if (live.racing) return; // LiveRace decides, with the server
  if (!rival) return screens.showVersusResult();
  screens.showVersusResult({ outcome: race.raceTime < rival.total ? 'won' : 'lost', name: `${rival.name}'s ghost`, time: rival.total });
}

const flow = new GameFlow({
  onBoard: () => leaderboard.open(track),
  onOnline: chooseRace,
  onTracks() {
    screens.update(flow); // the cards have to be visible to take the focus
    trackPicker.open(track);
  },
  onRematch: () => live.again(),
  onMenu() {
    live.stop();
    invitedTo = null;
    setRival(null);
    useTrack(chosen);
    toGrid();
  },
  onStart() {
    if (flow.live) return toGrid(seed);
    if (versus.rival?.live) setRival(null); // they left; this one's just you
    live.stop();
    toGrid();
    if (sending) sender.start(track.id);
  },
  onGo() {
    hud.flash('GO!', 800);
    sound.go();
  },
  onFinish() {
    sound.finish();
    const result = mergeBest(loadBest(track.id), race.raceTime, race.bestLap);
    if (DEBUG) {
      // The test boost would make records meaningless.
      result.newTotal = result.newLap = false;
    } else saveBest(track.id, result.best);
    screens.showResults(race, quiz, result);
    afterFinish = 0;
    showWinner();
    recordRun(true);
    if (live.racing) live.finish({ total: race.raceTime, correct: quiz.correct });
    if (sending) sender.finish({ total: race.raceTime, laps: [...race.lapTimes], correct: quiz.correct }, versus.mine.samples);
  },
});
const screens = createScreens({
  confirm: () => flow.confirm(),
  restart: () => flow.restart(),
  toMenu: () => flow.toMenu(),
  openBoard: () => flow.openBoard(),
  openOnline: () => flow.openOnline(),
  closeBoard: () => flow.closeBoard(),
  closeTracks: () => flow.closeTracks(),
  toggleMute,
  toggleMusic,
});
screens.showMuted(sound.muted);
screens.showMusic(sound.musicOn);

function toggleMusic() {
  sound.toggleMusic();
  screens.showMusic(sound.musicOn);
}

function toggleMute() {
  sound.toggleMute();
  screens.showMuted(sound.muted);
}

// Browsers only allow sound after a key press or click.
// Phones only count the end of a tap, not the start.
for (const type of ['keydown', 'pointerdown', 'pointerup', 'touchend', 'click']) window.addEventListener(type, () => sound.unlock());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flow.pause({ auto: true }); // switching apps or locking the phone
  sound.setHidden(document.hidden);
});

// Switching to another window pauses the race.
window.addEventListener('blur', () => flow.pause({ auto: true }));

function handleKeys() {
  if (input.pressed('mute')) toggleMute();
  if (input.pressed('music')) toggleMusic();
  if (input.pressed('confirm')) flow.confirm();
  else if (input.pressed('pause')) {
    if (flow.phase === 'finished') flow.toMenu();
    else if (flow.phase === 'board') flow.closeBoard();
    else if (flow.phase === 'online') flow.closeOnline();
    else if (flow.phase === 'tracks') flow.closeTracks();
    else flow.togglePause();
  } else if (input.pressed('quit') && flow.phase === 'paused') flow.toMenu();
  else if (input.pressed('reset')) {
    if (flow.phase === 'racing') placeCar(race.respawnPose());
    else flow.restart();
  }
  if (DEBUG && !flow.live && flow.phase === 'racing' && input.pressed('boost')) car.boost(1.5);
}

// After the finish the car brakes to a stop by itself.
const COAST = { held: (action) => action === 'handbrake', steer: 0 };

function simulate(dt) {
  acc += dt;
  while (acc >= STEP) {
    acc -= STEP;
    car.update(STEP, flow.phase === 'racing' ? input : COAST);
    const proj = track.constrain(car, trackIndex);
    trackIndex = proj.index;
    along = proj.s;
    lateral = proj.lateral;
    if (proj.impact > 3 && bumpCooldown <= 0) {
      sound.bump(Math.min(proj.impact / 12, 1));
      bumpCooldown = 0.25;
    }
    if (!flow.driving) continue;
    race.update(STEP, proj.s);
    const result = quiz.update(proj.s, lateral, race);
    if (result) applyAnswer(result);
    if (race.finished) flow.finish();
  }
  car.mesh.root.position.copy(car.position);
}

let afterFinish = 0; // seconds since crossing the line, so the rival drives on behind the results

function recordRun(force) {
  const sample = versus.record(race.raceTime, car, race.progress(along), quiz.correct, force);
  if (sample && flow.live) live.sendSample(sample);
}

function updateVersus(dt) {
  if (flow.driving) recordRun(false);
  if (flow.phase === 'paused' && !flow.live) return;
  if (race.finished) afterFinish += dt;
  const standing = versus.update(dt, race.raceTime + (race.finished ? afterFinish : 0), camera, car.position);
  if (standing && flow.phase === 'racing') hud.showVersus(standing);
}

// Sounds that follow the game state. Runs before hud.update, which clears race.events.
function updateSound(dt) {
  bumpCooldown -= dt;
  const count = flow.phase === 'countdown' ? Math.ceil(flow.countdown) : 0;
  if (count && count !== lastCount) sound.countdown();
  if (flow.phase !== 'paused') lastCount = count; // so resuming doesn't repeat a beep

  const question = quiz.active?.question ?? null;
  if (question && question !== lastQuestion) {
    sound.question();
    seen.add(question);
  }
  lastQuestion = question;
  if (race.events.includes('lap')) sound.lap();

  const speed = car.speed / car.t.maxSpeed;
  const racing = flow.phase === 'racing';
  // Steps back for the engine, and further back while there's a question to read.
  sound.setMusicLevel(flow.phase === 'paused' ? 0.45 : question ? 0.55 : racing ? 0.8 : 1);
  sound.update({
    running: racing || flow.phase === 'countdown' || (flow.phase === 'finished' && speed > 0.02),
    speed,
    throttle: (racing || flow.phase === 'countdown') && input.held('throttle'),
    boosting: car.isBoosting,
    drift: car.drift,
  });
}

/** The other player's race doesn't stop when this phone does, so neither does the clock. */
function keepUp() {
  const behind = live.link.raceClock - race.raceTime;
  if (behind > 0.1) race.skip(behind);
}

// Slow circle around the car behind the title screen.
let orbit = 0;
function orbitCamera(dt) {
  orbit += dt * 0.25;
  camera.position.set(car.position.x + Math.sin(orbit) * 8, 3.2, car.position.z + Math.cos(orbit) * 8);
  camera.lookAt(car.position.x, 0.8, car.position.z);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  rig.fitScreen();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Fixed-step physics so the car behaves the same at any frame rate.
const STEP = 1 / 120;
let acc = 0;
let last = performance.now();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  input.autoGas = touchMode.active;
  handleKeys();
  live.update();
  if (['menu', 'online', 'tracks'].includes(flow.phase) || flow.boardFrom === 'menu') {
    orbitCamera(dt);
  } else if (flow.phase !== 'paused' || flow.live) {
    if (flow.phase !== 'countdown') simulate(dt);
    else if (flow.live) flow.countTo(-live.link.raceClock);
    else flow.tick(dt);
    if (flow.live && flow.driving) keepUp();
    rig.update(dt);
    smoke.update(dt, car);
  }
  updateVersus(dt);
  stage.update(car, quiz.active);

  updateSound(dt);
  hud.update(car, race, quiz, lateral);
  miniMap.update(car, versus.position);
  screens.update(flow);
  touchControls.update(flow.phase);
  renderer.render(scene, camera);
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (invitedTo) flow.openOnline();

// Handy for tweaking from the browser console: window.game.car.t.grip = 10
window.game = { live, versus, car, rig, scene, stage, race, useTrack, TRACKS, renderer, quiz, flow, sound, input, touchMode };
