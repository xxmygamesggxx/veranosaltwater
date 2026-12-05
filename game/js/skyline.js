// Skyline heightmap: the tallest solid thing in each 25 m cell (towers, pylons, the spire), built from the
// static colliders. AI aircraft ask it how high they must be to clear everything along their path ahead.
import { G } from './game.js';

const CELL = 25;
let map = null, built = 0;
function build() {
  map = new Map();
  for (const b of G.static.boxes) {
    if (b.maxY < 12 || b.rail) continue;   // bridge side rails are tall invisible walls, not buildings
    for (let cx = Math.floor(b.minX / CELL); cx <= Math.floor(b.maxX / CELL); cx++)
      for (let cz = Math.floor(b.minZ / CELL); cz <= Math.floor(b.maxZ / CELL); cz++) {
        const k = cx * 100003 + cz;
        if ((map.get(k) || 0) < b.maxY) map.set(k, b.maxY);
      }
  }
  built = G.static.boxes.length;
}
export function skyAt(x, z) {
  if (!map || Math.abs(G.static.boxes.length - built) > 40) build();
  return map.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)) || 0;
}
// highest rooftop in a corridor `ahead` metres long and `half` metres either side of the heading
export function skyAhead(x, z, heading, ahead = 800, half = 60) {
  const fx = Math.sin(heading), fz = Math.cos(heading);
  let top = 0;
  for (let a = -CELL; a <= ahead; a += CELL * 0.8)
    for (let s = -half; s <= half; s += CELL * 0.8) {
      const h = skyAt(x + fx * a + fz * s, z + fz * a - fx * s);
      if (h > top) top = h;
    }
  return top;
}
G.skyAhead = skyAhead;
