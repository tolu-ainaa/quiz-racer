import * as THREE from 'three';

const MIN_SIDE_VIEW = 50; // degrees seen left to right, at least

/**
 * Three.js cameras fix the up-and-down angle, so a tall narrow screen sees very little
 * of the road's width. Widen the view there; normal screens are unaffected.
 */
export function fovFor(fov, aspect) {
  const half = Math.tan(THREE.MathUtils.degToRad(MIN_SIDE_VIEW / 2));
  return Math.max(fov, THREE.MathUtils.radToDeg(2 * Math.atan(half / aspect)));
}

// Smooth third-person chase camera with speed-based FOV.
export class CameraRig {
  constructor(camera, car) {
    this.camera = camera;
    this.car = car;
    this.baseFov = 68;
    this.lookTarget = new THREE.Vector3();
    this.camHeading = car.heading;
    this.snap();
    this.fitScreen();
  }

  /** Call when the screen changes shape. */
  fitScreen() {
    this.camera.fov = fovFor(this.baseFov, this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  desired(out) {
    const car = this.car;
    const speedRatio = Math.min(car.speed / car.t.maxSpeed, 1.4);
    const dist = 6.2 + speedRatio * 1.6;
    const height = 2.6 + speedRatio * 0.4;
    out.set(
      car.position.x - Math.sin(this.camHeading) * dist,
      car.position.y + height,
      car.position.z - Math.cos(this.camHeading) * dist,
    );
    return out;
  }

  snap() {
    this.camHeading = this.car.heading;
    this.desired(this.camera.position);
    this.updateLook(1);
  }

  updateLook(k) {
    const car = this.car;
    const target = new THREE.Vector3(
      car.position.x + Math.sin(this.camHeading) * 3,
      car.position.y + 1.1,
      car.position.z + Math.cos(this.camHeading) * 3,
    );
    this.lookTarget.lerp(target, k);
    this.camera.lookAt(this.lookTarget);
  }

  update(dt) {
    const car = this.car;
    // Heading lags behind the car, so turns and drifts show the car's angle.
    let diff = car.heading - this.camHeading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.camHeading += diff * (1 - Math.exp(-5 * dt));

    const want = this.desired(new THREE.Vector3());
    this.camera.position.lerp(want, 1 - Math.exp(-12 * dt));
    this.updateLook(1 - Math.exp(-20 * dt));

    const speedRatio = Math.min(car.speed / car.t.maxSpeed, 1.5);
    const fov = fovFor(this.baseFov, this.camera.aspect) + speedRatio * 10 + (car.isBoosting ? 8 : 0);
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-6 * dt));
    this.camera.updateProjectionMatrix();
  }
}
