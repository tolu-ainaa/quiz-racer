import * as THREE from 'three';

// Arcade car tuning. Units: metres, seconds, radians.
export const CAR_TUNING = {
  maxSpeed: 32,          // m/s top speed (~115 km/h on the speedo)
  engineAccel: 22,       // m/s² at standstill, tapers toward top speed
  brakeDecel: 38,
  reverseAccel: 12,
  maxReverse: 9,
  rollingDrag: 3.5,      // coasting slowdown
  airDrag: 0.003,        // * v² slowdown

  wheelBase: 2.2,
  maxSteerLow: 0.55,     // steer angle at low speed
  maxSteerHigh: 0.075,   // steer angle at top speed (keeps high speed stable)
  steerSpeed: 6,         // how fast the wheels turn toward the target angle
  steerReturn: 10,       // how fast they centre when released

  grip: 14,              // how fast sideways sliding dies out
  handbrakeGrip: 6,      // lower = longer, wilder drifts
  handbrakeYaw: 1.5,     // extra turn rate while handbraking
  handbrakeDrag: 6,
  driftStart: 4,         // sideways m/s where tire smoke and screech begin

  boostMult: 1.35,       // top speed multiplier while boosting
  boostAccel: 24,        // extra push while boosting
};

const _fwd = new THREE.Vector3();

export class Car {
  constructor(scene, tuning = CAR_TUNING) {
    this.t = tuning;
    this.mesh = buildCarMesh();
    scene.add(this.mesh.root);

    this.position = new THREE.Vector3();
    this.heading = 0;           // 0 = facing +Z, positive turns left
    this.vel = new THREE.Vector2(); // world velocity in x/z
    this.steer = 0;
    this.speedMods = [];        // { mult, time } — boosts & penalties from the quiz system later
    this.boostTime = 0;
    this.wheelSpin = 0;
    this.pitch = 0;
    this.roll = 0;
    this.fwdSpeed = 0;
    this.prevFwdSpeed = 0;
    this.yawRate = 0;

    this.reset();
  }

  reset(pos = new THREE.Vector3(0, 0, 0), heading = 0) {
    this.position.copy(pos);
    this.heading = heading;
    this.vel.set(0, 0);
    this.steer = 0;
    this.speedMods.length = 0;
    this.boostTime = 0;
    this.fwdSpeed = this.prevFwdSpeed = 0;
    this.syncMesh(0);
  }

  /** Speed boost (correct answer). */
  boost(duration = 1.5) {
    this.boostTime = Math.max(this.boostTime, duration);
  }

  /** Generic speed modifier, e.g. mult 0.75 for a wrong-answer sputter. */
  addSpeedModifier(mult, duration) {
    this.speedMods.push({ mult, time: duration });
  }

  get forward() {
    return _fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  get speed() {
    return this.vel.length();
  }

  /** How hard the tires are sliding sideways: 0 = gripping (normal cornering), 1 = full drift. */
  get drift() {
    const slide = Math.abs(this.vel.x * Math.cos(this.heading) - this.vel.y * Math.sin(this.heading));
    return THREE.MathUtils.clamp((slide - this.t.driftStart) / 5, 0, 1);
  }

  get isBoosting() {
    return this.boostTime > 0;
  }

  update(dt, input) {
    const t = this.t;
    const throttle = input.held('throttle');
    const brake = input.held('brake');
    const handbrake = input.held('handbrake');

    // Timers for boosts & modifiers.
    this.boostTime = Math.max(0, this.boostTime - dt);
    let mult = 1;
    for (const m of this.speedMods) { m.time -= dt; mult *= m.mult; }
    this.speedMods = this.speedMods.filter((m) => m.time > 0);
    if (this.isBoosting) mult *= t.boostMult;
    const maxSpeed = t.maxSpeed * mult;

    // Split velocity into forward and sideways parts in car space.
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    let vF = this.vel.x * sh + this.vel.y * ch;
    let vL = this.vel.x * ch - this.vel.y * sh;

    // --- Longitudinal ---
    if (throttle) {
      if (vF < -0.5) vF += t.brakeDecel * dt;            // braking out of reverse
      else {
        const ratio = Math.min(Math.max(vF / maxSpeed, 0), 1);
        vF += t.engineAccel * (1 - ratio * ratio) * dt;
      }
    } else if (brake) {
      if (vF > 0.5) vF -= t.brakeDecel * dt;
      else vF = Math.max(vF - t.reverseAccel * dt, -t.maxReverse);
    } else {
      vF -= Math.sign(vF) * Math.min(Math.abs(vF), t.rollingDrag * dt);
    }
    if (this.isBoosting && vF > 0) vF += t.boostAccel * dt;
    if (handbrake) vF -= Math.sign(vF) * Math.min(Math.abs(vF), t.handbrakeDrag * dt);
    vF -= Math.sign(vF) * t.airDrag * vF * vF * dt;
    // Soft cap: bleed off speed above the current max (e.g. when a boost ends).
    if (vF > maxSpeed) vF = Math.max(maxSpeed, vF - 25 * dt);

    // --- Steering ---
    const speedRatio = Math.min(Math.abs(vF) / t.maxSpeed, 1);
    const maxSteer = THREE.MathUtils.lerp(t.maxSteerLow, t.maxSteerHigh, speedRatio);
    const target = input.steer * maxSteer;
    const rate = input.steer === 0 ? t.steerReturn : t.steerSpeed;
    this.steer += THREE.MathUtils.clamp(target - this.steer, -rate * dt, rate * dt);

    let yawRate = (vF * Math.tan(this.steer)) / t.wheelBase;
    if (handbrake) yawRate *= t.handbrakeYaw;
    this.heading += yawRate * dt;
    this.yawRate = yawRate;

    // --- Lateral grip: sideways slide dies out (slowly when handbraking = drift) ---
    if (handbrake) {
      // The nose turns but the car keeps travelling the old way, so part of the speed becomes a slide.
      const turn = yawRate * dt;
      const cos = Math.cos(turn), sin = Math.sin(turn);
      [vF, vL] = [vF * cos + vL * sin, vL * cos - vF * sin];
    }
    const grip = handbrake ? t.handbrakeGrip : t.grip;
    vL *= Math.exp(-grip * dt);

    // Rebuild world velocity from the new heading.
    const nsh = Math.sin(this.heading), nch = Math.cos(this.heading);
    this.vel.set(vF * nsh + vL * nch, vF * nch - vL * nsh);

    this.position.x += this.vel.x * dt;
    this.position.z += this.vel.y * dt;

    // Keep inside the world.
    const lim = 480;
    this.position.x = THREE.MathUtils.clamp(this.position.x, -lim, lim);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -lim, lim);

    this.prevFwdSpeed = this.fwdSpeed;
    this.fwdSpeed = vF;
    this.syncMesh(dt);
  }

  syncMesh(dt) {
    const m = this.mesh;
    m.root.position.copy(this.position);
    m.root.rotation.y = this.heading;

    if (dt > 0) {
      // Body pitches under accel/brake and rolls in corners.
      const accel = (this.fwdSpeed - this.prevFwdSpeed) / dt;
      const targetPitch = THREE.MathUtils.clamp(-accel * 0.004, -0.08, 0.08);
      const targetRoll = THREE.MathUtils.clamp(this.yawRate * this.fwdSpeed * 0.004, -0.12, 0.12);
      const k = 1 - Math.exp(-10 * dt);
      this.pitch += (targetPitch - this.pitch) * k;
      this.roll += (targetRoll - this.roll) * k;
      this.wheelSpin += (this.fwdSpeed / 0.42) * dt;
    }
    m.body.rotation.set(this.pitch, 0, this.roll);

    for (const w of m.wheels) {
      w.spinner.rotation.x = this.wheelSpin;
      if (w.front) w.pivot.rotation.y = this.steer;
    }

    const flicker = 0.8 + Math.random() * 0.4;
    for (const f of m.flames) {
      f.visible = this.isBoosting;
      f.scale.set(1, flicker, 1);
    }
  }
}

function buildCarMesh() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const paint = new THREE.MeshLambertMaterial({ color: '#e8402e', flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: '#23262e' });
  const glass = new THREE.MeshLambertMaterial({ color: '#2b3a55' });
  const accent = new THREE.MeshLambertMaterial({ color: '#ffd54a' });

  const add = (parent, geo, mat, x, y, z) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Chassis plate, body shell, cockpit, nose, spoiler.
  add(body, new THREE.BoxGeometry(1.5, 0.18, 2.7), dark, 0, 0.38, 0);
  add(body, new THREE.BoxGeometry(1.25, 0.38, 2.1), paint, 0, 0.66, -0.05);
  add(body, new THREE.BoxGeometry(0.9, 0.34, 0.95), glass, 0, 0.98, -0.2);
  add(body, new THREE.BoxGeometry(1.1, 0.22, 0.6), paint, 0, 0.56, 1.25);
  add(body, new THREE.BoxGeometry(1.6, 0.08, 0.45), accent, 0, 1.25, -1.2);
  add(body, new THREE.BoxGeometry(0.08, 0.4, 0.3), dark, -0.55, 1.02, -1.2);
  add(body, new THREE.BoxGeometry(0.08, 0.4, 0.3), dark, 0.55, 1.02, -1.2);
  add(body, new THREE.BoxGeometry(0.2, 0.04, 2.2), accent, 0, 0.86, -0.05); // racing stripe

  // Boost flames (hidden until boosting).
  const flameMat = new THREE.MeshBasicMaterial({ color: '#5fd0ff', transparent: true, opacity: 0.85 });
  const flames = [-0.35, 0.35].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.55, -1.4);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 8), flameMat);
    cone.rotation.x = -Math.PI / 2;
    cone.position.z = -0.45;
    pivot.add(cone);
    pivot.visible = false;
    body.add(pivot);
    return pivot;
  });

  // Chunky RC wheels.
  const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.38, 14);
  const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.4, 8);
  const wheels = [];
  for (const [x, z, front] of [[-0.85, 0.95, true], [0.85, 0.95, true], [-0.85, -0.95, false], [0.85, -0.95, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.42, z);
    const spinner = new THREE.Group();
    pivot.add(spinner);
    const tire = add(spinner, tireGeo, dark, 0, 0, 0);
    tire.rotation.z = Math.PI / 2;
    const hub = add(spinner, hubGeo, accent, 0, 0, 0);
    hub.rotation.z = Math.PI / 2;
    root.add(pivot);
    wheels.push({ pivot, spinner, front });
  }

  return { root, body, wheels, flames };
}
