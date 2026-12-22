import * as THREE from 'three';

const paint = (color, flatShading = false) => new THREE.MeshLambertMaterial({ color, flatShading });

// What can stand around a track. Each is a list of parts: shape, colour, height above the ground,
// and how each copy is turned ('any' way, 'round' its own axis, or not at all).
export const SCENERY = {
  tree: () => [
    { geo: new THREE.CylinderGeometry(0.4, 0.5, 2.5, 6), mat: paint('#7a5130'), y: 1.25 },
    { geo: new THREE.IcosahedronGeometry(2.2, 0), mat: paint('#3f9a43', true), y: 3.6, turns: 'any' },
  ],
};
