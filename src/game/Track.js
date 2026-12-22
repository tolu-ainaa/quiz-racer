// Track logic: turns a list of pieces into a sampled centreline, and answers
// "where am I on the track?" questions. No DOM / rendering here, so it runs in Node tests.
//
// Conventions: heading 0 = facing +Z, positive heading turns left.
// forward = (sin h, cos h), left = (cos h, -sin h) in (x, z).

const SAMPLE_STEP = 1; // metres between centreline samples

export class TrackPath {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.laps = def.laps ?? 3;
    this.halfWidth = def.roadHalfWidth ?? 7;
    this.wallOffset = def.wallOffset ?? this.halfWidth + 1;
    this.samples = [];
    this.zones = []; // quiz zones: { index, startS, endS }
    this.build();

    // (this.length is set in build(): the true lap distance.)
    this.finishS = def.finishS ?? 0;
    const n = def.checkpoints ?? 4;
    // Checkpoint 0 is the start/finish line; the rest are spread evenly around the lap.
    this.checkpoints = Array.from({ length: n }, (_, i) => wrap(this.finishS + (this.length * i) / n, this.length));
  }

  build() {
    let x = 0, z = 0, h = 0, s = 0;
    let carry = 0; // distance since the last recorded sample
    const push = (kind, zone) => this.samples.push({ x, z, h, s, kind, zone });

    for (const seg of this.def.segments) {
      const kind = seg.type === 'quiz' ? 'quiz' : 'road';
      let zone = -1;
      if (kind === 'quiz') {
        zone = this.zones.length;
        this.zones.push({ index: zone, startS: s, endS: s + seg.length });
      }

      const length = seg.type === 'turn' ? Math.abs((seg.angle * Math.PI) / 180) * seg.radius : seg.length;
      const turnSign = seg.type === 'turn' ? Math.sign(seg.angle) : 0;
      const sub = 0.25; // integration step
      for (let d = 0; d < length - 1e-6; d += sub) {
        const ds = Math.min(sub, length - d);
        if (carry <= 1e-6) push(kind, zone);
        if (turnSign) {
          // Exact arc step: move along the chord at the mid heading.
          const dh = (ds / seg.radius) * turnSign;
          const chord = 2 * seg.radius * Math.sin(Math.abs(dh) / 2);
          x += Math.sin(h + dh / 2) * chord;
          z += Math.cos(h + dh / 2) * chord;
          h += dh;
        } else {
          x += Math.sin(h) * ds;
          z += Math.cos(h) * ds;
        }
        s += ds;
        carry += ds;
        if (carry >= SAMPLE_STEP - 1e-6) carry = 0;
      }
    }
    this.length = s;
    this.closureError = Math.hypot(x - this.samples[0].x, z - this.samples[0].z);
    this.headingError = Math.abs(Math.atan2(Math.sin(h), Math.cos(h)));
  }

  /** Sample nearest to distance s along the lap (wraps around). */
  sampleAt(s) {
    s = wrap(s, this.length);
    const S = this.samples;
    // Binary search for the last sample at or before s, then pick the nearer neighbour.
    let lo = 0, hi = S.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (S[mid].s <= s) lo = mid; else hi = mid - 1;
    }
    const next = (lo + 1) % S.length;
    const nextS = next === 0 ? this.length : S[next].s;
    return nextS - s < s - S[lo].s ? S[next] : S[lo];
  }

  /**
   * Project a world point onto the track.
   * Returns { index, s, lateral (+ = left of centre), sample }.
   * Pass the previous index as `hint` to search only nearby samples.
   */
  project(x, z, hint = -1) {
    const n = this.samples.length;
    let best = -1, bestD = Infinity;
    const scan = (i) => {
      const p = this.samples[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    };
    if (hint >= 0) {
      for (let k = -40; k <= 40; k++) scan((hint + k + n) % n);
      if (bestD > 30 * 30) hint = -1; // lost track (teleport) → full search
    }
    if (hint < 0) { bestD = Infinity; for (let i = 0; i < n; i++) scan(i); }

    const p = this.samples[best];
    const dx = x - p.x, dz = z - p.z;
    const along = dx * Math.sin(p.h) + dz * Math.cos(p.h);
    const lateral = dx * Math.cos(p.h) - dz * Math.sin(p.h);
    return { index: best, s: wrap(p.s + along, this.length), lateral, sample: p };
  }

  /**
   * Keep the car between the walls. Pushes it back in and removes outward speed.
   * Returns the projection, with `hitWall` set when it touched a wall
   * and `impact` = how fast it was moving into the wall (m/s).
   */
  constrain(car, hint = -1) {
    const proj = this.project(car.position.x, car.position.z, hint);
    const limit = this.wallOffset - 0.95; // car half-width
    proj.hitWall = false;
    proj.impact = 0;
    if (Math.abs(proj.lateral) > limit) {
      const { h } = proj.sample;
      const sign = Math.sign(proj.lateral);
      const lx = Math.cos(h) * sign, lz = -Math.sin(h) * sign; // outward normal
      const excess = Math.abs(proj.lateral) - limit;
      car.position.x -= lx * excess;
      car.position.z -= lz * excess;
      const vOut = car.vel.x * lx + car.vel.y * lz;
      if (vOut > 0) {
        proj.impact = vOut;
        car.vel.x -= lx * vOut * 1.2; // small bounce
        car.vel.y -= lz * vOut * 1.2;
        car.vel.multiplyScalar(0.985); // scraping the wall costs a little speed
      }
      proj.lateral = sign * limit;
      proj.hitWall = true;
      car.hitWall();
    }
    return proj;
  }

  /** Where to put the car at a given distance: on the centreline, facing along the track. */
  poseAt(s) {
    const p = this.sampleAt(s);
    return { x: p.x, z: p.z, heading: p.h };
  }

  startPose() {
    return this.poseAt(this.finishS - 8);
  }
}

/** Signed shortest distance from a to b along a loop of length L. */
export function loopDelta(a, b, L) {
  let d = wrap(b - a, L);
  if (d > L / 2) d -= L;
  return d;
}

export function wrap(v, L) {
  return ((v % L) + L) % L;
}
