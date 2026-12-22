import * as THREE from 'three';

/** Canvas texture with one line of text, sized to fit. Redraw it with draw(). */
export function makeLabel(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return {
    tex,
    draw(text, bg, fg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Largest size that fits the width.
      let size = height * 0.65;
      const font = () => (ctx.font = `900 ${size}px system-ui, "Segoe UI", sans-serif`);
      font();
      const fit = (width * 0.92) / ctx.measureText(text).width;
      if (fit < 1) { size *= fit; font(); }
      ctx.fillText(text, width / 2, height / 2);
      tex.needsUpdate = true;
    },
  };
}

/** Group on the track facing oncoming cars: +X is the driver's right, and text reads the right way round. */
export function facingDriver(track, s) {
  const p = track.sampleAt(s);
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.h + Math.PI;
  return g;
}
