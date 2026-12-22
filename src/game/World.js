import * as THREE from 'three';
import { SCENERY } from './Scenery.js';

// Lights, ground and scenery. The track itself is built by TrackMesh.js.
// theme: from the track file. isClear(x, z) says whether something may stand there;
// center is the middle of the track.
export function buildWorld(scene, { theme, isClear = () => true, center = { x: 0, z: 0 }, shadowSize = 2048 }) {
  // Lighting: soft sky fill plus one sun that casts shadows around the player.
  scene.add(new THREE.HemisphereLight('#dff4ff', theme.bounce, 1.1));
  const sun = new THREE.DirectionalLight('#fff6e0', 2.2);
  sun.position.set(40, 80, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const s = 45;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 200 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  // Ground with a checker texture so speed is readable.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    new THREE.MeshLambertMaterial({ map: checkerTexture(...theme.ground, 4) }),
  );
  ground.material.map.repeat.set(125, 125);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Low-poly scenery scattered around the track, kept off the road.
  const rand = mulberry32(7);
  for (const [kind, count] of theme.scenery) scatter(scene, SCENERY[kind](), { count, rand, isClear, center });

  return { sun };
}

/** Instanced: a whole forest is drawn in one call per part (trunks, leaves), not one per tree. */
function scatter(scene, parts, { count, rand, isClear, center }) {
  const meshes = parts.map(({ geo, mat }) => new THREE.InstancedMesh(geo, mat, count));
  const item = new THREE.Object3D();
  const part = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  let placed = 0;
  for (let tries = 0; placed < count && tries < 3000; tries++) {
    const x = center.x + (rand() - 0.5) * 480;
    const z = center.z + (rand() - 0.5) * 480;
    if (!isClear(x, z)) continue;
    const turn = [rand(), rand(), rand()];
    item.position.set(x, 0, z);
    item.scale.setScalar(0.8 + rand() * 0.8);
    item.updateMatrix();
    parts.forEach(({ y, turns }, i) => {
      part.position.set(0, y, 0);
      if (turns === 'any') part.rotation.set(...turn);
      else part.rotation.set(0, turns === 'round' ? turn[1] * Math.PI * 2 : 0, 0);
      part.updateMatrix();
      meshes[i].setMatrixAt(placed, matrix.multiplyMatrices(item.matrix, part.matrix));
    });
    placed++;
  }
  for (const mesh of meshes) {
    mesh.count = placed;
    mesh.castShadow = true;
    scene.add(mesh);
  }
}

function checkerTexture(a, b, cells) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const step = size / cells;
  for (let y = 0; y < cells; y++)
    for (let x = 0; x < cells; x++) {
      g.fillStyle = (x + y) % 2 ? a : b;
      g.fillRect(x * step, y * step, step, step);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
