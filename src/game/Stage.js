import * as THREE from 'three';
import { buildWorld } from './World.js';
import { buildTrackMesh } from './TrackMesh.js';
import { billboardSpots, buildBillboards } from './Billboards.js';
import { buildQuizZones } from './QuizZone.js';

// Everything you can see that belongs to one track: scenery, road, billboards and question boards.
// load() swaps it for another track's and frees the old one's graphics memory.
export class Stage {
  constructor(scene, { shadowSize } = {}) {
    this.scene = scene;
    this.shadowSize = shadowSize;
    this.group = null;
  }

  load(track) {
    this.clear();
    const group = new THREE.Group();
    const xs = track.samples.map((p) => p.x), zs = track.samples.map((p) => p.z);
    const billboards = billboardSpots(track);
    const { sun } = buildWorld(group, {
      theme: track.def.theme,
      shadowSize: this.shadowSize,
      center: { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 },
      isClear: (x, z) => Math.abs(track.project(x, z).lateral) > track.wallOffset + 6
        && billboards.every((b) => Math.hypot(b.x - x, b.z - z) > 14),
    });
    buildTrackMesh(track, group);
    buildBillboards(track, group);
    this.quizZones = buildQuizZones(track, group);
    this.sun = sun;
    this.group = group;

    const { sky } = track.def.theme;
    this.scene.background = new THREE.Color(sky);
    this.scene.fog = new THREE.Fog(sky, 120, 380);
    this.scene.add(group);
  }

  clear() {
    if (!this.group) return;
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
      o.dispose?.(); // lights (their shadow maps) and instanced scenery
    });
    this.group = null;
  }

  /** Every frame: the active question goes on its board, and the shadows follow the car. */
  update(car, activeQuestion) {
    this.quizZones.update(activeQuestion);
    this.sun.position.set(car.position.x + 40, 80, car.position.z + 25);
    this.sun.target.position.copy(car.position);
  }
}
