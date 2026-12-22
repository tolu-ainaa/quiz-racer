import * as THREE from 'three';
import { facingDriver, makeLabel } from './Label.js';

const YES = '#2f9e4f';
const NO = '#c93a3a';

// Visible part of the quiz zones: an arch with a question board at each entry,
// and YES / NO painted on the lanes. (The lane colours come from TrackMesh.js.)
export function buildQuizZones(track, scene) {
  const boards = track.zones.map((zone) => {
    const board = makeArch(track, zone, scene);
    const len = zone.endS - zone.startS;
    for (const f of [0.15, 0.5, 0.85]) paintLanes(track, zone.startS + len * f, scene);
    return board;
  });

  let shown = null; // the active question object currently on a board
  return {
    /** Show the active question on its zone's board; the others stay idle. */
    update(active) {
      if (active === shown) return;
      if (shown) boards[shown.zone.index].draw('?');
      if (active) boards[active.zone.index].draw(active.question.q);
      shown = active;
    },
  };
}

function makeArch(track, zone, scene) {
  const g = facingDriver(track, zone.startS);
  scene.add(g);
  const w = track.wallOffset;
  const dark = new THREE.MeshLambertMaterial({ color: '#2b2f38' });
  for (const x of [-w, w]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), dark);
    post.position.set(x, 3.5, 0);
    post.castShadow = true;
    g.add(post);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 0.5, 2.4, 0.25), dark);
  back.position.set(0, 6.4, 0);
  back.castShadow = true;
  g.add(back);

  const label = makeLabel(1024, 144);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, 2.25), new THREE.MeshBasicMaterial({ map: label.tex }));
  face.position.set(0, 6.4, 0.14);
  g.add(face);
  const draw = (text) => label.draw(text, '#1d2330', '#ffd54a');
  draw('?');
  return { draw };
}

function paintLanes(track, s, scene) {
  const g = facingDriver(track, s);
  scene.add(g);
  const lane = track.halfWidth / 2;
  for (const [text, x, color] of [['YES', -lane, YES], ['NO', lane, NO]]) {
    const label = makeLabel(256, 256);
    label.draw(text, color, '#ffffff');
    const paint = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 7), // stretched lengthways so it reads at a low angle
      new THREE.MeshLambertMaterial({ map: label.tex }),
    );
    paint.rotation.x = -Math.PI / 2;
    paint.position.set(x, 0.05, 0);
    paint.receiveShadow = true;
    g.add(paint);
  }
}
