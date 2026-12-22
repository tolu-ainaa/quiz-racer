import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const paint = (color, flatShading = false) => new THREE.MeshLambertMaterial({ color, flatShading });

// What can stand around a track. Each is a list of parts: shape, colour, height above the ground,
// and how each copy is turned ('any' way, 'round' its own axis, or not at all).
export const SCENERY = {
  tree: () => [
    { geo: new THREE.CylinderGeometry(0.4, 0.5, 2.5, 6), mat: paint('#7a5130'), y: 1.25 },
    { geo: new THREE.IcosahedronGeometry(2.2, 0), mat: paint('#3f9a43', true), y: 3.6, turns: 'any' },
  ],
  cactus: () => [
    { geo: cactusShape(), mat: paint('#4f8a4a', true), y: 0, turns: 'round' },
  ],
  rock: () => [
    { geo: new THREE.DodecahedronGeometry(1.5, 0).scale(1.3, 0.7, 1), mat: paint('#b5713f', true), y: 0.5, turns: 'round' },
  ],
  pine: () => [
    { geo: new THREE.CylinderGeometry(0.35, 0.45, 1.4, 6), mat: paint('#6b4a30'), y: 0.7 },
    { geo: cones([[2.3, 2.8, 2.6], [1.8, 2.4, 4.2]]), mat: paint('#2f6b4f', true), y: 0, turns: 'round' },
    { geo: cones([[1.35, 2, 5.7]]), mat: paint('#f4f8fc', true), y: 0, turns: 'round' }, // snow on top
  ],
  snowman: () => [
    { geo: stack([1.2, 0.85, 0.6]), mat: paint('#fbfdff'), y: 0 },
    { geo: new THREE.ConeGeometry(0.13, 0.8, 6).rotateX(Math.PI / 2).translate(0, 3.75, 0.85), mat: paint('#ef7d22'), y: 0, turns: 'round' },
  ],
};

/** A trunk with two arms bent upwards. */
function cactusShape() {
  const post = (radius, height, x, y) => new THREE.CylinderGeometry(radius, radius * 1.1, height, 7).translate(x, y, 0);
  const elbow = (x, y) => new THREE.CylinderGeometry(0.28, 0.28, 1.1, 7).rotateZ(Math.PI / 2).translate(x, y, 0);
  return mergeGeometries([
    post(0.5, 5, 0, 2.5),
    elbow(0.9, 2.2), post(0.3, 1.7, 1.4, 2.9),
    elbow(-0.9, 3), post(0.3, 1.4, -1.4, 3.6),
  ]);
}

/** sizes: [radius, height, middle] of each cone. */
const cones = (sizes) => mergeGeometries(sizes.map(([r, h, y]) => new THREE.ConeGeometry(r, h, 7).translate(0, y, 0)));

/** Balls on top of each other, biggest first. */
function stack(radii) {
  let y = 0;
  return mergeGeometries(radii.map((r) => {
    const ball = new THREE.IcosahedronGeometry(r, 1).translate(0, y + r * 0.9, 0);
    y += r * 1.55;
    return ball;
  }));
}
