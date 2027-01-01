// Where the camera stands in the room, and where that puts the five monitors in the picture.
// There are two places, one for wide screens and one for tall ones, each with its own still
// picture. It's only arithmetic, so the page can use it when the site is built.
import { boxes, MATERIAL, NUMBERS, SEAT } from './shapes';

export type Vector = [number, number, number];

export interface Place {
  /** The width of its picture, divided by the height. */
  shape: number;
  /** Where the camera stands, what it looks at, and how far it's zoomed in. */
  from: Vector;
  to: Vector;
  zoom: number;
  /** Which part stays in view when the screen has another shape, as in `object-position`. */
  position: [number, number];
}

/** A part of the picture, measured from its top left corner. The whole picture is 1 by 1. */
export interface Part {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The tall picture is taller than most phones, so that the narrowest keep all five monitors. */
export const PLACES: Record<'wide' | 'tall', Place> = {
  wide: { shape: 1920 / 945, from: [-0.9, 1.95, -3.5], to: [0.12, 1.02, 1.9], zoom: 1.5, position: [0.5, 0.62] },
  tall: { shape: 1080 / 2700, from: [-0.4, 2.1, -5.2], to: [-0.085, 0.86, 0], zoom: 0.72, position: [0.5, 0.5] },
};

/** Screens up to this shape get the tall picture. The wide one would lose monitors there. */
export const TALLEST = 5 / 4;

/** The place for a screen. */
export const placeFor = (width: number, height: number) => PLACES[width / height <= TALLEST ? 'tall' : 'wide'];

/** The part of a picture that's in view when it fills a screen, as `object-fit: cover` and
    `object-position` leave it. */
export function cropOf({ shape, position }: Place, width: number, height: number, [x, y] = position): Part {
  const shown = width / height;
  const across = Math.min(1, shown / shape);
  const down = Math.min(1, shape / shown);
  return { x: x * (1 - across), y: y * (1 - down), width: across, height: down };
}

export const minus = (a: Vector, b: Vector) => a.map((value, i) => value - b[i]) as Vector;
export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unitOf = (a: Vector) => a.map((value) => value / Math.hypot(...a)) as Vector;
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Which way is right, up and ahead for a camera that looks in a direction. */
export function facing(ahead: Vector) {
  const right = unitOf(cross([0, 1, 0], ahead));
  return { right, up: cross(ahead, right), ahead };
}

/** The corners of every box that the monitors in the front row are made of, with the seat of each. */
function corners() {
  const all: { seat: number; corner: Vector }[] = [];
  for (let at = 0; at < boxes.near.length; at += NUMBERS) {
    const [x, y, z, turn, halfWidth, halfHeight, halfDepth, , taper, material] = boxes.near.subarray(at, at + NUMBERS);
    // The next row is over two metres behind.
    if (material !== MATERIAL.monitor || z > 1) continue;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    for (let i = 0; i < 8; i++) {
      const back = Boolean(i & 4);
      const size = back ? taper : 1;
      const dx = (i & 1 ? 1 : -1) * halfWidth * size;
      const dy = (i & 2 ? 1 : -1) * halfHeight * size;
      const dz = back ? halfDepth : -halfDepth;
      // Placed as in the shader.
      all.push({ seat: Math.round(x / SEAT), corner: [x + cos * dx + sin * dz, y + dy, z + cos * dz - sin * dx] });
    }
  }
  return all;
}

/** Where the five monitors are in the picture from a place, from left to right. */
export function monitors({ shape, from, to, zoom }: Place): Part[] {
  const { right, up, ahead } = facing(unitOf(minus(to, from)));
  const seen = corners().map(({ seat, corner }) => {
    const way = minus(corner, from);
    const far = dot(way, ahead);
    return { seat, x: 0.5 + (dot(way, right) * zoom) / shape / far / 2, y: 0.5 - (dot(way, up) * zoom) / far / 2 };
  });
  return [-2, -1, 0, 1, 2].map((seat) => {
    const own = seen.filter((corner) => corner.seat === seat);
    const [xs, ys] = [own.map(({ x }) => x), own.map(({ y }) => y)];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  });
}
