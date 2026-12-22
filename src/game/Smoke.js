import * as THREE from 'three';

// Pool of puffs: grey engine smoke after a wrong answer, white tire smoke while drifting.
export class Smoke {
  constructor(scene, count = 64) {
    const geo = new THREE.IcosahedronGeometry(0.35, 0);
    this.puffs = Array.from({ length: count }, () => {
      const mat = new THREE.MeshLambertMaterial({ transparent: true, flatShading: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, life: 0, vx: 0, vz: 0 };
    });
    this.next = 0;
    this.emitFor = 0;
    this.timer = 0;
    this.tireTimer = 0;
    this.tireSide = 1;
  }

  start(duration) {
    this.emitFor = duration;
  }

  clear() {
    this.emitFor = 0;
    for (const p of this.puffs) { p.life = 0; p.mesh.visible = false; }
  }

  update(dt, car) {
    if (this.emitFor > 0) {
      this.emitFor -= dt;
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = 0.05;
        this.spawn(car, '#6b6f78', (Math.random() - 0.5) * 0.8, 1.5, 0.7, 0.5);
      }
    }
    if (car.drift > 0) {
      this.tireTimer -= dt;
      if (this.tireTimer <= 0) {
        this.tireTimer = 0.03;
        this.tireSide *= -1; // alternate between the rear wheels
        this.spawn(car, '#f1f3f5', this.tireSide * 0.85, 1, 0.3, 0.15, 0.3 + car.drift * 0.4);
      }
    }
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt / 0.8;
      p.mesh.visible = p.life > 0;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += 1.8 * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(1 + (1 - p.life) * 2);
      p.mesh.material.opacity = Math.max(p.life, 0) * p.opacity;
    }
  }

  /** left / back / height place the puff on the car; follow is how much of the car's speed it keeps. */
  spawn(car, color, left, back, height, follow, opacity = 0.7) {
    const p = this.puffs[this.next];
    this.next = (this.next + 1) % this.puffs.length;
    const f = car.forward;
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading);
    p.life = 1;
    p.opacity = opacity;
    p.mesh.material.color.set(color);
    p.mesh.position.set(
      car.position.x - f.x * back + cos * left,
      height,
      car.position.z - f.z * back - sin * left,
    );
    p.vx = car.vel.x * follow;
    p.vz = car.vel.y * follow;
  }
}
