// Canvas supplies a font outline, never an image for the renderer. Fit a
// staggered lattice to the ink area, then send one destination per grain.
const mask = document.createElement('canvas');
mask.width = 1400;
mask.height = 500;
const ctx = mask.getContext('2d', { willReadFrequently: true });

export function targets(text, count) {
  const word = text.trim() || 'BLOOD';
  ctx.resetTransform();
  ctx.clearRect(0, 0, mask.width, mask.height);
  ctx.font = '400 400px Anton, sans-serif';
  const box = ctx.measureText(word);
  const height = box.actualBoundingBoxAscent + box.actualBoundingBoxDescent;
  const width = box.actualBoundingBoxRight + box.actualBoundingBoxLeft;
  if (!width || !height) return null;
  const h = Math.min(385, 1300 * height / width * 2.2);
  const w = Math.min(1300, h * width / height * 1.42);
  ctx.translate(700 - w / 2, 242 - h / 2);
  ctx.scale(w / width, h / height);
  ctx.fillText(word, box.actualBoundingBoxLeft, box.actualBoundingBoxAscent);
  const ink = ctx.getImageData(0, 0, mask.width, mask.height).data;
  let area = 0;
  for (let i = 3; i < ink.length; i += 4) if (ink[i] >= 100) area++;
  if (!area) return null;
  // Pick the closest lattice that covers the inventory. Staggered rows
  // prevent vertical seams. A repeatable offset breaks up mechanical stripes.
  const pitch = Math.sqrt(area / (count * Math.sqrt(0.75)));
  let spacing = pitch;
  let best;
  for (let trial = 0; trial < 8; trial++) {
    const dots = [];
    const step = pitch * (1 - trial * 0.014);
    let row = 0;
    for (let y = 0; y < 500; y += step * Math.sqrt(0.75)) {
      let x = (row++ % 2) * step * 0.5;
      for (; x < 1400; x += step) {
        if (ink[(Math.floor(y) * 1400 + Math.floor(x)) * 4 + 3] >= 100) dots.push([x, y]);
      }
    }
    if (dots.length) { best = dots; spacing = step; }
    if (dots.length >= count) break;
  }
  if (!best) return null;
  const points = new Float32Array(2 * count);
  for (let i = 0; i < count; i++) {
    // Permute the spatial order so beads leave each scoop in different directions.
    const j = (i * 1337) % count;
    const [x, y] = best[Math.floor((j + 0.5) * best.length / count)];
    points[i * 2] = x + 0.145 * spacing * Math.sin(i * 71.17);
    points[i * 2 + 1] = y + 0.145 * spacing * Math.sin(i * 39.37);
  }
  return { points, diameter: Math.min(14, spacing * 1.06) };
}
