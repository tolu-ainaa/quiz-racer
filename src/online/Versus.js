import { RacePath, SAMPLE_EVERY, compare, takeSample } from './RacePath.js';

// The race against one other car, live or recorded. Without a rival it just records your run.
export class Versus {
  constructor(rivalCar) {
    this.rivalCar = rivalCar;
    this.rival = null; // { name, live, path, total }
    this.restart();
  }

  /** Where the rival's car is, or null without one. */
  get position() {
    return this.rival ? this.rivalCar.root.position : null;
  }

  /** live: the path fills up as they drive. Otherwise it's a saved run, and total is its time. */
  setRival({ name, live = false, samples = [], total = null }) {
    this.rival = { name, live, path: new RacePath(samples), total };
    this.rivalCar.show(name);
  }

  clear() {
    this.rival = null;
    this.rivalCar.hide();
  }

  restart() {
    this.mine = new RacePath();
    this.nextSample = 0;
  }

  /** Every frame while racing. Returns a new sample when one is due, to send to the rival. */
  record(t, car, progress, correct, force = false) {
    if (t < this.nextSample && !force) return null;
    this.nextSample = t + SAMPLE_EVERY;
    const sample = takeSample(t, car, progress, correct);
    this.mine.add(sample);
    return sample;
  }

  /** t: seconds since GO. Moves the rival's car. Returns { place, gap, correct } or null. */
  update(dt, t, camera, myPosition) {
    if (!this.rival) return null;
    this.rivalCar.update(dt, this.rival.path.at(t), camera, myPosition);
    return compare(this.mine, this.rival.path, t);
  }
}
