import { loopDelta, wrap } from './Track.js';

// Laps, checkpoints and timers. Pure logic: feed it the car's track distance each step.
// Only call update() while racing: the clock starts with the first call, at GO.
// Screens and countdown live in GameFlow.js.
export class RaceState {
  constructor(track) {
    this.track = track;
    this.reset();
  }

  reset() {
    this.lap = 0;              // 0 = between the grid and the start line
    this.nextCheckpoint = 0;   // index into track.checkpoints
    this.lastCheckpoint = -1;  // for respawning
    this.raceTime = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.finished = false;
    this.prevS = null;
    this.events = [];          // 'checkpoint' | 'lap' | 'finish', read by the UI each frame
  }

  get totalLaps() {
    return this.track.laps;
  }

  get currentLapTime() {
    return this.finished ? 0 : this.raceTime - this.lapStart;
  }

  get bestLap() {
    return this.lapTimes.length ? Math.min(...this.lapTimes) : null;
  }

  /** Call every physics step with the car's distance along the track. */
  update(dt, s) {
    if (!this.finished) this.raceTime += dt;

    if (this.prevS !== null && !this.finished) {
      const L = this.track.length;
      const moved = loopDelta(this.prevS, s, L);
      // Ignore big jumps (respawns) and reversing: only forward movement crosses checkpoints.
      if (moved > 0 && moved < 20) {
        const cpS = this.track.checkpoints[this.nextCheckpoint];
        const toCp = loopDelta(this.prevS, cpS, L);
        if (toCp > 0 && toCp <= moved) this.passCheckpoint();
      }
    }
    this.prevS = s;
  }

  passCheckpoint() {
    const cp = this.nextCheckpoint;
    this.lastCheckpoint = cp;
    this.nextCheckpoint = (cp + 1) % this.track.checkpoints.length;

    if (cp !== 0) {
      this.events.push('checkpoint');
      return;
    }
    // Crossed the start/finish line with every checkpoint done.
    if (this.lap === 0) {
      this.lap = 1; // its time already runs from GO, so the laps add up to the total
      return;
    }
    this.lapTimes.push(this.raceTime - this.lapStart);
    this.lapStart = this.raceTime;
    if (this.lap >= this.totalLaps) {
      this.finished = true;
      this.events.push('finish');
    } else {
      this.lap++;
      this.events.push('lap');
    }
  }

  /** Metres raced since the start line, given the car's distance along the track. */
  progress(s) {
    const { finishS, length } = this.track;
    if (this.finished) return this.totalLaps * length;
    if (this.lap === 0) return loopDelta(finishS, s, length);
    return (this.lap - 1) * length + wrap(s - finishS, length);
  }

  /** Live races don't wait: count time that passed while the game was asleep. */
  skip(seconds) {
    if (!this.finished) this.raceTime += seconds;
  }

  /** Respawn spot: the last checkpoint passed, or the grid. */
  respawnPose() {
    if (this.lastCheckpoint < 0) return this.track.startPose();
    return this.track.poseAt(this.track.checkpoints[this.lastCheckpoint] + 2);
  }

  /** Tell the tracker the car was teleported so the jump isn't read as movement. */
  teleported(s) {
    this.prevS = s;
  }
}

export function formatTime(t) {
  if (t == null) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
