import * as THREE from 'three';
import { buildCarMesh } from './Car.js';
import { makeLabel } from './Label.js';

const OPACITY = 0.45;

// The other player: a see-through car with their name above it. It never touches yours.
export class RivalCar {
  constructor(scene) {
    this.car = buildCarMesh('#2f7de0');
    this.root = this.car.root;
    this.root.visible = false;
    this.materials = new Set();
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.material.transparent = true;
      this.materials.add(o.material);
    });

    this.label = makeLabel(256, 56);
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.label.tex, transparent: true, depthWrite: false }));
    this.tag.scale.set(3.4, 0.74, 1);
    this.tag.position.y = 2.3;
    this.root.add(this.tag);
    scene.add(this.root);
    this.wheelSpin = 0;
    this.placed = false;
  }

  show(name) {
    this.label.draw(name, '#0b2f5c', '#ffffff');
    this.placed = false;
  }

  hide() {
    this.root.visible = false;
  }

  /** pose: { x, z, h, v, boost, stale } from RacePath.at(), or null when there's nothing to show. */
  update(dt, pose, camera, myPosition) {
    this.root.visible = Boolean(pose);
    if (!pose) return;
    const p = this.root.position;
    // Carry on at the rival's speed, then ease towards where they really are, so late or
    // uneven network updates don't make the car jump about.
    p.x += Math.sin(pose.h) * pose.v * dt;
    p.z += Math.cos(pose.h) * pose.v * dt;
    const far = Math.hypot(pose.x - p.x, pose.z - p.z) > 8;
    const k = !this.placed || far ? 1 : 1 - Math.exp(-10 * dt);
    p.x += (pose.x - p.x) * k;
    p.z += (pose.z - p.z) * k;
    const turn = Math.atan2(Math.sin(pose.h - this.root.rotation.y), Math.cos(pose.h - this.root.rotation.y));
    this.root.rotation.y += turn * k;
    this.placed = true;

    this.wheelSpin += (pose.v / 0.42) * dt;
    for (const w of this.car.wheels) w.spinner.rotation.x = this.wheelSpin;
    for (const f of this.car.flames) f.visible = pose.boost;

    // Fade when it's on top of your car or between you and the camera, or when their signal drops.
    const near = THREE.MathUtils.clamp(Math.min((camera.position.distanceTo(p) - 2) / 6, myPosition.distanceTo(p) / 3), 0.2, 1);
    const signal = THREE.MathUtils.clamp(2 - pose.stale, 0, 1);
    for (const m of this.materials) m.opacity = OPACITY * near * signal;
    this.tag.material.opacity = near * signal;
  }
}
