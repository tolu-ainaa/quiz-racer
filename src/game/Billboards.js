import * as THREE from 'three';
import { facingDriver, makeLabel } from './Label.js';

const WIDTH = 16;

/**
 * Where each billboard stands. In the track file, `s` is a point on the road,
 * `ahead` is metres straight on from there, and `left` is metres to the left.
 */
export function billboardSpots(track) {
  return (track.def.billboards ?? []).map((b) => {
    const p = track.sampleAt(b.s);
    const sin = Math.sin(p.h), cos = Math.cos(p.h);
    const at = (left) => ({ x: p.x + sin * b.ahead + cos * left, z: p.z + cos * b.ahead - sin * left });
    return { ...b, ...at(b.left), ends: [at(b.left - WIDTH / 2), at(b.left + WIDTH / 2)] };
  });
}

export function buildBillboards(track, scene) {
  const postMat = new THREE.MeshLambertMaterial({ color: '#2b2f38' });
  for (const spot of billboardSpots(track)) {
    const g = facingDriver(track, spot.s);
    g.position.set(spot.x, 0, spot.z);
    const add = (w, h, d, x, y) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), postMat);
      mesh.position.set(x, y, 0);
      mesh.castShadow = true;
      g.add(mesh);
    };
    add(0.5, 4, 0.5, -WIDTH / 3, 2);
    add(0.5, 4, 0.5, WIDTH / 3, 2);
    add(WIDTH, 4.4, 0.3, 0, 5.4);

    const label = makeLabel(1024, 256);
    label.draw(spot.text, spot.color, '#ffffff');
    const face = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH - 0.4, 4), new THREE.MeshBasicMaterial({ map: label.tex }));
    face.position.set(0, 5.4, 0.16);
    g.add(face);
    scene.add(g);
  }
}
