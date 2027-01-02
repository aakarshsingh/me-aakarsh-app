// Where the camera stands in the room, and where that puts the five monitors in the picture.
// There are two places, one for wide screens and one for tall ones, each with its own still
// picture. From there it can fly to the front of a monitor. It's only arithmetic, so the page
// can use it when the site is built.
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

/** What the camera sees. */
export interface View {
  from: Vector;
  ahead: Vector;
  /** What it keeps looking at on its way here, if there's something. */
  target?: Vector;
  zoom: number;
  /** The shape of the picture, as in its place, and the part of it that's in view. */
  shape: number;
  crop: Part;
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
const mix = <Numbers extends number[]>(a: Numbers, b: Numbers, share: number) =>
  a.map((value, i) => value + (b[i] - value) * share) as Numbers;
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

/** How large the page on a monitor's glass is, in metres, as in shaders.ts. */
const GLASS = [0.356, 0.282] as const;
/** How far the camera stops from it. */
const CLOSE = 0.35;
/** How much of the window the glass takes, where the casing stays in view around it: its height,
    or its width on a window that's too narrow for that. */
const TALL = 0.86;
const WIDE = 0.9;
/** A smaller glass than this is too small to use, in pixels. */
const SMALLEST = [640, 480] as const;
/** The edge of the glass is dark, so it has to be larger than the window to fill it. */
const FILLED = 1.07;

/** Where the glass is in a window once the camera is in front of it, in pixels. Where it would
    be too small with its casing around it, it fills the window and goes past its edges. */
export function glassIn(width: number, height: number): Part & { fills: boolean } {
  const shape = GLASS[0] / GLASS[1];
  let down = Math.min(height * TALL, (width * WIDE) / shape);
  const fills = down * shape < SMALLEST[0] || down < SMALLEST[1];
  if (fills) down = Math.max(height, width / shape) * FILLED;
  const across = down * shape;
  return { x: (width - across) / 2, y: (height - down) / 2, width: across, height: down, fills };
}

/** The five screens in the front row, from left to right. */
const screens = Array.from({ length: boxes.near.length / NUMBERS }, (_, i) =>
  boxes.near.subarray(i * NUMBERS, (i + 1) * NUMBERS),
).filter(({ 9: material, 12: seat, 13: row }) => material === MATERIAL.screen && !row && Math.abs(seat) <= 2);

/** In front of one of the five monitors, which are 0 to 4 from left to right. `room` is where
    the whole room is in the window. It's larger than the window when the text is. */
export function inFront(monitor: number, place: Place, room: Part, width: number, height: number): View {
  const [x, y, z, turn, , , halfDepth] = screens[monitor];
  // Straight ahead, so that the glass is upright and has no slanted edges.
  const ahead: Vector = [Math.sin(turn), 0, Math.cos(turn)];
  const back = (by: number) => [x - ahead[0] * by, y, z - ahead[2] * by] as Vector;
  const crop = cropOf(place, room.width, room.height);
  return {
    from: back(halfDepth + CLOSE),
    ahead,
    target: back(halfDepth),
    zoom: (glassIn(width, height).height / room.height) * crop.height * ((2 * CLOSE) / GLASS[1]),
    shape: place.shape,
    // The middle of the picture is in the middle of the window.
    crop: {
      ...crop,
      x: 0.5 - ((width / 2 - room.x) / room.width) * crop.width,
      y: 0.5 - ((height / 2 - room.y) / room.height) * crop.height,
    },
  };
}

/** What the camera sees on its way from one view to another. `done` goes from 0 to 1. */
export function between(start: View, end: View, done: number): View {
  const eased = done * done * (3 - 2 * done);
  // What it flies to grows by as much at the end as at the start. The monitors are at z = 0.
  const ratio = end.from[2] / start.from[2];
  const share = Math.abs(ratio - 1) < 0.001 ? eased : (1 - ratio ** eased) / (1 - ratio);
  const from = mix(start.from, end.from, share);
  const [before, after] = [start, end].map(({ ahead, target }) => (target ? unitOf(minus(target, from)) : ahead));
  // It turns to a monitor early and away from it late, so that all of it stays in view.
  const turned = end.target ? 1 - (1 - share) ** 2 : share ** 2;
  const [x, y, width, height] = mix(
    ...([start, end].map(({ crop }) => [crop.x, crop.y, crop.width, crop.height]) as [number[], number[]]),
    share,
  );
  return {
    from,
    ahead: unitOf(mix(before, after, turned)),
    zoom: start.zoom + (end.zoom - start.zoom) * share,
    shape: end.shape,
    crop: { x, y, width, height },
  };
}
