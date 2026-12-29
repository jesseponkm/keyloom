import type { KeyAttrs } from "../proto";

/** Where a point of the key lands once the key's rotation is applied. Units are 1/100 of a key. */
function place(k: KeyAttrs, px: number, py: number): [number, number] {
  if (!k.r) return [px, py];
  const a = (k.r / 100) * (Math.PI / 180);
  const [ox, oy] = [px - k.rx, py - k.ry];
  return [k.rx + ox * Math.cos(a) - oy * Math.sin(a), k.ry + ox * Math.sin(a) + oy * Math.cos(a)];
}

/** Bounding box of the whole board in key units, counting rotated corners. */
export function bounds(keys: KeyAttrs[]) {
  if (!keys.length) return { x: 0, y: 0, w: 0, h: 0 };
  const points = keys.flatMap((k) => [
    place(k, k.x, k.y),
    place(k, k.x + k.width, k.y),
    place(k, k.x, k.y + k.height),
    place(k, k.x + k.width, k.y + k.height),
  ]);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs) / 100;
  const y = Math.min(...ys) / 100;
  return { x, y, w: Math.max(...xs) / 100 - x, h: Math.max(...ys) / 100 - y };
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

/** The nearest key in an arrow's direction, or null if the key press isn't for us. */
export function neighbour(keys: KeyAttrs[], from: number | null, arrow: string): number | null {
  const dir = ARROWS[arrow];
  if (!dir) return null;
  if (from === null || !keys[from]) return 0;
  const centre = (k: KeyAttrs) => place(k, k.x + k.width / 2, k.y + k.height / 2);
  const [cx, cy] = centre(keys[from]);
  let best = from;
  let bestScore = Infinity;
  keys.forEach((k, i) => {
    const [x, y] = centre(k);
    const ahead = (x - cx) * dir[0] + (y - cy) * dir[1];
    const aside = Math.abs((x - cx) * dir[1]) + Math.abs((y - cy) * dir[0]);
    if (ahead < 25 || i === from) return;
    const score = ahead + aside * 2.5;
    if (score < bestScore) [best, bestScore] = [i, score];
  });
  return best;
}
