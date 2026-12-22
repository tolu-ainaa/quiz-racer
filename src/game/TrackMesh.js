import * as THREE from 'three';
import { makeLabel } from './Label.js';

// Builds the visible track (road, lane paint, curbs, walls, start/finish arch) from a TrackPath.
export function buildTrackMesh(track, scene) {
  const group = new THREE.Group();
  const S = track.samples;
  const hw = track.halfWidth;
  const wall = track.wallOffset;
  const curve = (i) => Math.abs(angleDiff(S[(i + 1) % S.length].h, S[i].h)) > 1e-4;

  // Asphalt.
  group.add(ribbon(S, -hw, hw, 0.02, () => '#4a4f5a'));
  const { verge } = track.def.theme;
  // Ground-coloured run-off strip between road edge and wall.
  group.add(ribbon(S, hw, wall, 0.015, () => verge));
  group.add(ribbon(S, -wall, -hw, 0.015, () => verge));
  // White edge lines, red/white curbs on the corners.
  const edge = (i) => (curve(i) ? (Math.floor(S[i].s / 3) % 2 ? '#e8e8e8' : '#d8363a') : '#f2f2f2');
  group.add(ribbon(S, hw - 0.5, hw, 0.03, edge));
  group.add(ribbon(S, -hw, -hw + 0.5, 0.03, edge));

  // Quiz zones: green YES lane (left), red NO lane (right), dashed centre divider.
  const inQuiz = (i) => S[i].kind === 'quiz';
  group.add(ribbon(S, 0.15, hw - 0.5, 0.025, () => '#3f8f52', inQuiz));
  group.add(ribbon(S, -hw + 0.5, -0.15, 0.025, () => '#a94442', inQuiz));
  group.add(ribbon(S, -0.15, 0.15, 0.03, () => '#ffffff', (i) => inQuiz(i) && Math.floor(S[i].s / 2) % 2 === 0));

  // Walls: low barriers, striped on corners.
  const wallColor = (i) => (curve(i) ? (Math.floor(S[i].s / 4) % 2 ? '#ffffff' : '#e8402e') : '#3b6fd6');
  group.add(wallRibbon(S, wall, 0.7, wallColor));
  group.add(wallRibbon(S, -wall, 0.7, wallColor));

  group.add(startArch(track));

  group.traverse((m) => { if (m.isMesh) m.receiveShadow = true; });
  scene.add(group);
  return group;
}

// Flat strip between two lateral offsets, coloured per sample.
function ribbon(S, a, b, y, colorOf, filter = () => true) {
  const pos = [], col = [];
  const c = new THREE.Color();
  const n = S.length;
  for (let i = 0; i < n; i++) {
    if (!filter(i)) continue;
    const p = S[i], q = S[(i + 1) % n];
    const pa = offset(p, a), pb = offset(p, b), qa = offset(q, a), qb = offset(q, b);
    // Two triangles, wound so the face points up.
    pos.push(pa.x, y, pa.z, qa.x, y, qa.z, pb.x, y, pb.z);
    pos.push(pb.x, y, pb.z, qa.x, y, qa.z, qb.x, y, qb.z);
    c.set(colorOf(i));
    for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
  }
  return meshFrom(pos, col);
}

// Vertical strip (wall) at a lateral offset, plus a top cap.
function wallRibbon(S, off, height, colorOf) {
  const pos = [], col = [];
  const c = new THREE.Color();
  const n = S.length;
  const t = 0.35; // half thickness
  for (let i = 0; i < n; i++) {
    const p = S[i], q = S[(i + 1) % n];
    c.set(colorOf(i));
    for (const o of [off - t, off + t]) {
      const a = offset(p, o), b = offset(q, o);
      pos.push(a.x, 0, a.z, b.x, 0, b.z, a.x, height, a.z);
      pos.push(a.x, height, a.z, b.x, 0, b.z, b.x, height, b.z);
    }
    const a1 = offset(p, off - t), a2 = offset(p, off + t), b1 = offset(q, off - t), b2 = offset(q, off + t);
    pos.push(a1.x, height, a1.z, b1.x, height, b1.z, a2.x, height, a2.z);
    pos.push(a2.x, height, a2.z, b1.x, height, b1.z, b2.x, height, b2.z);
    for (let k = 0; k < 18; k++) col.push(c.r, c.g, c.b);
  }
  const mesh = meshFrom(pos, col, true);
  mesh.castShadow = true;
  return mesh;
}

function meshFrom(pos, col, doubleSide = false) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide });
  return new THREE.Mesh(geo, mat);
}

function startArch(track) {
  const g = new THREE.Group();
  const p = track.sampleAt(track.finishS);
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.h;
  const w = track.wallOffset;

  // Checkered line across the road.
  const cells = 14;
  const tex = checker(cells, 2);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(track.halfWidth * 2, 2),
    new THREE.MeshLambertMaterial({ map: tex }),
  );
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.04;
  g.add(line);

  // Arch: two posts and a banner.
  const postMat = new THREE.MeshLambertMaterial({ color: '#2b2f38' });
  for (const x of [-w, w]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, 0.6), postMat);
    post.position.set(x, 3, 0);
    post.castShadow = true;
    g.add(post);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(w * 2 + 0.6, 1.4, 0.3),
    new THREE.MeshLambertMaterial({ map: checker(16, 2) }),
  );
  banner.position.set(0, 6, 0);
  banner.castShadow = true;
  g.add(banner);

  // Game name in the middle, on both sides, leaving the checkers showing at the ends.
  const label = makeLabel(1024, 128);
  label.draw('QUIZ RACER', '#1d2330', '#ffd54a');
  const nameMat = new THREE.MeshBasicMaterial({ map: label.tex });
  for (const side of [-1, 1]) {
    const name = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.4, 1.4), nameMat);
    name.position.set(0, 6, side * 0.16);
    if (side < 0) name.rotation.y = Math.PI;
    g.add(name);
  }
  return g;
}

function checker(cols, rows) {
  const c = document.createElement('canvas');
  c.width = cols * 8;
  c.height = rows * 8;
  const g = c.getContext('2d');
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      g.fillRect(x * 8, y * 8, 8, 8);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function offset(p, lateral) {
  // left = (cos h, -sin h)
  return { x: p.x + Math.cos(p.h) * lateral, z: p.z - Math.sin(p.h) * lateral };
}

function angleDiff(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}
