import { headingOnMap, trackMap } from '../game/trackMap.js';

// The little map on the race display: the track, you (arrow) and your rival (dot).
export function createMiniMap() {
  const el = (id) => document.getElementById(id);
  const me = el('map-me');
  const rival = el('map-rival');
  let map = null;

  return {
    setTrack(track) {
      map = trackMap(track);
      el('map-edge').setAttribute('d', map.path);
      el('map-road').setAttribute('d', map.path);
      el('map-start').setAttribute('transform', `translate(${map.start.x} ${map.start.y}) rotate(${map.start.turn})`);
    },
    /** Every frame. them: the rival's position, or null when there isn't one. */
    update(car, them) {
      const p = map.place(car.position.x, car.position.z);
      me.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${headingOnMap(car.heading).toFixed(0)})`);
      rival.style.display = them ? '' : 'none';
      if (!them) return;
      const r = map.place(them.x, them.z);
      rival.setAttribute('transform', `translate(${r.x.toFixed(1)} ${r.y.toFixed(1)})`);
    },
  };
}
