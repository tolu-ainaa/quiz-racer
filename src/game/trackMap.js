const SIZE = 100;
const MARGIN = 9;

/**
 * Flat drawing of a track seen from above, for the mini-map and the track cards.
 * Fits a 100 × 100 square, with the start straight pointing up.
 * Returns { path (SVG), start, place(x, z) }. No DOM, so it can be tested in Node.
 */
export function trackMap(track) {
  const xs = track.samples.map((p) => p.x), zs = track.samples.map((p) => p.z);
  const [left, right, bottom, top] = [Math.max(...xs), Math.min(...xs), Math.min(...zs), Math.max(...zs)];
  const scale = (SIZE - MARGIN * 2) / Math.max(left - right, top - bottom);
  // Facing +Z, +X is on the driver's left, so both directions flip to match the screen.
  const place = (x, z) => ({
    x: SIZE / 2 + ((left + right) / 2 - x) * scale,
    y: SIZE / 2 + ((top + bottom) / 2 - z) * scale,
  });
  const points = track.samples.filter((_, i) => i % 5 === 0).map((p) => place(p.x, p.z));
  const path = `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;
  const s = track.sampleAt(track.finishS);
  return { path, start: { ...place(s.x, s.z), turn: headingOnMap(s.h) }, place };
}

/** Degrees clockwise from "up" on the map, for an SVG rotate(). */
export const headingOnMap = (heading) => (-heading * 180) / Math.PI;
