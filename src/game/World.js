import * as THREE from 'three';

// Scenery: sky, lights, ground and trees. The track itself is built by TrackMesh.js.
// isClear(x, z) says whether a tree may go there; center is the middle of the track.
export function buildWorld(scene, { isClear = () => true, center = { x: 0, z: 0 }, shadowSize = 2048 } = {}) {
  scene.background = new THREE.Color('#8fd3ff');
  scene.fog = new THREE.Fog('#8fd3ff', 120, 380);

  // Lighting: soft sky fill plus one sun that casts shadows around the player.
  scene.add(new THREE.HemisphereLight('#dff4ff', '#5c8a3a', 1.1));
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
    new THREE.MeshLambertMaterial({ map: checkerTexture('#7cc35a', '#72b852', 4) }),
  );
  ground.material.map.repeat.set(125, 125);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Low-poly scenery: trees scattered around the track, kept off the road.
  const trunkGeo = new THREE.CylinderGeometry(0.4, 0.5, 2.5, 6);
  const leafGeo = new THREE.IcosahedronGeometry(2.2, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ color: '#7a5130' });
  const leafMat = new THREE.MeshLambertMaterial({ color: '#3f9a43', flatShading: true });
  const rand = mulberry32(7);
  // Instanced: every tree is drawn in two calls (trunks, leaves) instead of two calls each.
  const MAX_TREES = 260;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, MAX_TREES);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, MAX_TREES);
  const tree = new THREE.Object3D();
  const part = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  const place = (mesh, i) => {
    part.updateMatrix();
    mesh.setMatrixAt(i, matrix.multiplyMatrices(tree.matrix, part.matrix));
  };
  let placed = 0;
  for (let tries = 0; placed < MAX_TREES && tries < 3000; tries++) {
    const x = center.x + (rand() - 0.5) * 480;
    const z = center.z + (rand() - 0.5) * 480;
    if (!isClear(x, z)) continue;
    const turn = [rand(), rand(), rand()];
    tree.position.set(x, 0, z);
    tree.scale.setScalar(0.8 + rand() * 0.8);
    tree.updateMatrix();
    part.position.set(0, 1.25, 0);
    part.rotation.set(0, 0, 0);
    place(trunks, placed);
    part.position.set(0, 3.6, 0);
    part.rotation.set(...turn);
    place(leaves, placed);
    placed++;
  }
  for (const mesh of [trunks, leaves]) {
    mesh.count = placed;
    mesh.castShadow = true;
    scene.add(mesh);
  }

  return { sun };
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
