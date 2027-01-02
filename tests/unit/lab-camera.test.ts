import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  between,
  cropOf,
  dot,
  facing,
  glassIn,
  inFront,
  minus,
  monitors,
  placeFor,
  PLACES,
  unitOf,
  type Vector,
  type View,
} from '../../src/lab/camera';
import { boxes, MATERIAL, NUMBERS, SEAT } from '../../src/lab/shapes';

/** Phones upright and on their side, tablets, laptops and wide screens. The last one is the
    narrowest phone there is, a folded one. */
const SIZES = [
  [320, 568],
  [360, 640],
  [390, 844],
  [430, 932],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
  [344, 882],
] as const;

/** Where the five monitors are on a screen that the picture fills, in pixels. */
function onScreen(width: number, height: number) {
  const place = placeFor(width, height);
  const crop = cropOf(place, width, height);
  return monitors(place).map((monitor) => ({
    left: ((monitor.x - crop.x) / crop.width) * width,
    right: ((monitor.x + monitor.width - crop.x) / crop.width) * width,
    top: ((monitor.y - crop.y) / crop.height) * height,
    bottom: ((monitor.y + monitor.height - crop.y) / crop.height) * height,
  }));
}

describe('the five monitors', () => {
  test.each(SIZES)('at %ix%i all are inside, in order, and none is over another', (width, height) => {
    const all = onScreen(width, height);
    expect(all).toHaveLength(5);
    for (const [i, { left, right, top, bottom }] of all.entries()) {
      // The camera moves a little, so they keep away from the edges.
      expect(left).toBeGreaterThan(width * 0.01);
      expect(right).toBeLessThan(width * 0.99);
      expect(top).toBeGreaterThan(height * 0.01);
      expect(bottom).toBeLessThan(height * 0.99);
      if (!i) continue;
      const before = all[i - 1];
      expect(left).toBeGreaterThan(before.right);
      // Far enough apart for a link as wide as a finger over each.
      expect((left + right) / 2 - (before.left + before.right) / 2).toBeGreaterThanOrEqual(44);
    }
  });

  test.each([
    // Measured in room.jpg, which is 1920 by 945: the left, right, top and bottom of each.
    ['wide', 1920, 945, [
      [409, 535, 503, 599],
      [706, 803, 493, 582],
      [962, 1047, 485, 567],
      [1172, 1266, 478, 554],
      [1354, 1459, 470, 544],
    ]],
    // And in room-tall.jpg, which is 1080 by 2700.
    ['tall', 1080, 2700, [
      [35, 134, 1280, 1360],
      [278, 366, 1278, 1357],
      [515, 596, 1276, 1353],
      [738, 824, 1274, 1350],
      [945, 1045, 1271, 1347],
    ]],
  ] as const)('are where the %s picture shows them', (name, across, down, measured) => {
    for (const [i, { x, y, width, height }] of monitors(PLACES[name]).entries()) {
      const edges = [x * across, (x + width) * across, y * down, (y + height) * down];
      for (const [side, edge] of edges.entries()) {
        expect(Math.abs(edge - measured[i][side]), `monitor ${i + 1}, side ${side + 1}`).toBeLessThan(5);
      }
    }
  });
});

test.each(['wide', 'tall'] as const)('lab.css has the corners of each screen in the %s picture', (name) => {
  const css = readFileSync('src/styles/lab.css', 'utf8');
  const written = [...css.matchAll(new RegExp(`--${name}-glass: (.+);`, 'g'))].map(([, corners]) =>
    corners.split(', ').map((corner) => corner.split(' ').map(parseFloat)),
  );
  expect(written).toHaveLength(5);

  const { from, to, zoom, shape } = PLACES[name];
  const { right, up, ahead } = facing(unitOf(minus(to, from)));
  const all = monitors(PLACES[name]);
  for (let at = 0; at < boxes.near.length; at += NUMBERS) {
    const [x, y, z, turn, , , halfDepth, , , material] = boxes.near.subarray(at, at + NUMBERS);
    const seat = Math.round(x / SEAT);
    if (material !== MATERIAL.screen || z > 1 || Math.abs(seat) > 2) continue;
    const monitor = all[seat + 2];
    // The page on it is 356 by 282 mm, as in shaders.ts.
    for (const [i, [dx, dy]] of [[-0.178, 0.141], [0.178, 0.141], [0.178, -0.141], [-0.178, -0.141]].entries()) {
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const corner: Vector = [x + cos * dx - sin * halfDepth, y + dy, z - cos * halfDepth - sin * dx];
      const way = minus(corner, from);
      const far = dot(way, ahead);
      const across = 0.5 + (dot(way, right) * zoom) / shape / far / 2;
      const down = 0.5 - (dot(way, up) * zoom) / far / 2;
      const [left, top] = written[seat + 2][i];
      expect(Math.abs(((across - monitor.x) / monitor.width) * 100 - left)).toBeLessThan(0.2);
      expect(Math.abs(((down - monitor.y) / monitor.height) * 100 - top)).toBeLessThan(0.2);
    }
  }
});

test('a tall picture has the ceiling above the monitors and the floor below them', () => {
  const all = monitors(PLACES.tall);
  expect(Math.min(...all.map(({ y }) => y))).toBeGreaterThan(0.38);
  expect(Math.max(...all.map(({ y, height }) => y + height))).toBeLessThan(0.6);
});

describe('the part of a picture that is in view', () => {
  test('is all of it when the screen has the same shape', () => {
    for (const place of Object.values(PLACES)) {
      const { x, y, width, height } = cropOf(place, place.shape * 500, 500);
      for (const [value, whole] of [[x, 0], [y, 0], [width, 1], [height, 1]]) expect(value).toBeCloseTo(whole, 6);
    }
  });

  test('fills the screen, and leaves out the sides or the top and bottom', () => {
    const half = { ...PLACES.wide, shape: 2, position: [0.5, 0.75] as [number, number] };
    expect(cropOf(half, 100, 100)).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
    expect(cropOf(half, 400, 100)).toEqual({ x: 0, y: 0.375, width: 1, height: 0.5 });
    expect(cropOf(half, 400, 100, [0.5, 0])).toEqual({ x: 0, y: 0, width: 1, height: 0.5 });
  });
});

describe('the flight to a monitor', () => {
  const WHOLE = { x: 0, y: 0, width: 1, height: 1 };
  /** The camera's place for a window, with the room as large as `grown` times its height. */
  function setting(width: number, height: number, grown = 1, scrolled = 0) {
    const place = placeFor(width, height);
    const room = { x: 0, y: -scrolled, width, height: height * grown };
    const { from, to, zoom, shape } = place;
    const rest: View = { from, ahead: unitOf(minus(to, from)), zoom, shape, crop: cropOf(place, room.width, room.height) };
    return { rest, room, at: (monitor: number) => inFront(monitor, place, room, width, height) };
  }

  /** Where a point of the room is in the window, in pixels, drawn as in engine.ts. */
  function pixelOf(point: Vector, { from, ahead, zoom, shape, crop }: View, room: typeof WHOLE) {
    const { right, up } = facing(ahead);
    const way = minus(point, from);
    const far = dot(way, ahead);
    const across = 0.5 + (dot(way, right) * zoom) / shape / far / 2;
    const down = 0.5 - (dot(way, up) * zoom) / far / 2;
    return {
      x: room.x + ((across - crop.x) / crop.width) * room.width,
      y: room.y + ((down - crop.y) / crop.height) * room.height,
      far,
    };
  }

  const near = Array.from({ length: boxes.near.length / NUMBERS }, (_, i) => boxes.near.subarray(i * NUMBERS, (i + 1) * NUMBERS));
  /** The corners of a rectangle on the front of a box, as in the test of the corners above. */
  const front = ([x, y, z, turn, , , halfDepth]: Float32Array, halfWidth: number, halfHeight: number) =>
    [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]): Vector => {
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const dx = i * halfWidth;
      return [x + cos * dx - sin * halfDepth, y + j * halfHeight, z - cos * halfDepth - sin * dx];
    });
  const screens = near.filter((box) => box[9] === MATERIAL.screen && box[2] < 1 && Math.abs(Math.round(box[0] / SEAT)) <= 2);
  const glassOf = (monitor: number) => front(screens[monitor], 0.178, 0.141);
  const middleOf = (monitor: number) => {
    const [a, , c] = glassOf(monitor);
    return a.map((value, i) => (value + c[i]) / 2) as Vector;
  };

  const LAPTOPS = [[1024, 768], [1280, 720], [1920, 1080], [2560, 1440], [3440, 1440]] as const;
  const FILLED = [[320, 568], [360, 640], [390, 844], [430, 932], [844, 390], [344, 882], [1280, 550]] as const;

  /** The glass is upright, where glassIn says, whichever monitor it is. */
  function expectGlass(width: number, height: number, grown?: number, scrolled?: number) {
    const { room, at } = setting(width, height, grown, scrolled);
    const glass = glassIn(width, height);
    for (const monitor of [0, 1, 2, 3, 4]) {
      const corners = glassOf(monitor).map((corner) => pixelOf(corner, at(monitor), room));
      const [left, right, top, bottom] = [glass.x, glass.x + glass.width, glass.y, glass.y + glass.height];
      for (const [i, [x, y]] of [[left, top], [right, top], [right, bottom], [left, bottom]].entries()) {
        expect(Math.abs(corners[i].x - x), `monitor ${monitor + 1}, across`).toBeLessThan(0.5);
        expect(Math.abs(corners[i].y - y), `monitor ${monitor + 1}, down`).toBeLessThan(0.5);
      }
    }
    return glass;
  }

  test.each(LAPTOPS)('at %ix%i ends with the whole glass and some of the casing in view', (width, height) => {
    const { fills, ...glass } = expectGlass(width, height);
    expect(fills).toBe(false);
    expect(glass.height / height).toBeGreaterThanOrEqual(0.85);
    expect(glass.width).toBeGreaterThanOrEqual(640);
    for (const gap of [glass.x, width - glass.x - glass.width, glass.y, height - glass.y - glass.height]) {
      expect(gap).toBeGreaterThan(height * 0.05);
    }

    const { room, at } = setting(width, height);
    for (const monitor of [0, 1, 2, 3, 4]) {
      // The casing goes on past the glass on every side.
      const seat = near.filter((box) => box[9] === MATERIAL.monitor && box[2] < 1 && Math.round(box[0] / SEAT) === monitor - 2);
      const casing = seat.slice(1, 5).flatMap((box) => front(box, box[4], box[5])).map((corner) => pixelOf(corner, at(monitor), room));
      const [xs, ys] = [casing.map(({ x }) => x), casing.map(({ y }) => y)];
      expect(glass.x - Math.min(...xs)).toBeGreaterThan(height * 0.05);
      expect(Math.max(...xs) - glass.x - glass.width).toBeGreaterThan(height * 0.05);
      expect(glass.y - Math.min(...ys)).toBeGreaterThan(height * 0.05);
      expect(Math.max(...ys) - glass.y - glass.height).toBeGreaterThan(height * 0.05);
      // And the room shows beside it, where the window is wide enough.
      if (width / height > 1.5) {
        expect(Math.min(...xs)).toBeGreaterThan(width * 0.02);
        expect(Math.max(...xs)).toBeLessThan(width * 0.98);
      }
    }
  });

  test.each(FILLED)('at %ix%i goes on until the glass fills the window', (width, height) => {
    const { fills, ...glass } = expectGlass(width, height);
    expect(fills).toBe(true);
    // Also without the dark edge, which is 3% of it on each side.
    expect(glass.x + glass.width * 0.03).toBeLessThanOrEqual(0);
    expect(glass.y + glass.height * 0.03).toBeLessThanOrEqual(0);
    expect(glass.x + glass.width * 0.97).toBeGreaterThanOrEqual(width);
    expect(glass.y + glass.height * 0.97).toBeGreaterThanOrEqual(height);
  });

  test('keeps the casing on an upright tablet, where the glass is as wide as fits', () => {
    const { fills, x, width } = expectGlass(768, 1024);
    expect(fills).toBe(false);
    expect(width).toBeGreaterThanOrEqual(640);
    expect(x).toBeGreaterThan(20);
  });

  test('ends in the middle of the window when larger text makes the room taller than that', () => {
    expectGlass(1280, 720, 1.8, 300);
    expectGlass(390, 844, 2, 500);
  });

  test.each([[1280, 720], [844, 390], [390, 844], [768, 1024]])('at %ix%i keeps its monitor in view, and hits nothing', (width, height) => {
    const { rest, room, at } = setting(width, height);
    const chairs = near.filter((box) => box[9] === MATERIAL.chair);
    const highest = Math.max(...chairs.map((box) => box[1] + box[5]));
    for (const monitor of [0, 1, 2, 3, 4]) {
      const ways = [[rest, at(monitor)], [at(monitor), rest]];
      for (const [way, [start, end]] of ways.entries()) {
        let size = 0;
        for (let step = 0; step <= 40; step++) {
          const view = between(start, end, step / 40);
          const { x, y, far } = pixelOf(middleOf(monitor), view, room);
          const when = `monitor ${monitor + 1}, ${way ? 'back' : 'there'}, ${step} of 40`;
          expect(x, when).toBeGreaterThan(0);
          expect(x, when).toBeLessThan(width);
          expect(y, when).toBeGreaterThan(0);
          expect(y, when).toBeLessThan(height);
          // Over the chairs and in front of the monitors.
          expect(view.from[1], when).toBeGreaterThan(highest + 0.1);
          expect(far, when).toBeGreaterThan(0.3);
          // It only gets closer on the way there, and further away on the way back.
          if (step) expect(way ? far : -far, when).toBeGreaterThanOrEqual(size - 1e-6);
          size = way ? far : -far;
        }
      }
    }
  });

  test('starts and ends exactly at its two views', () => {
    const { rest, at } = setting(1280, 720);
    for (const [start, end] of [[rest, at(0)], [at(4), rest], [at(1), at(3)]]) {
      for (const [done, view] of [[0, start], [1, end]] as const) {
        const now = between(start, end, done);
        const numbers = ({ from, ahead, zoom, crop }: View) => [...from, ...ahead, zoom, ...Object.values(crop)];
        for (const [i, value] of numbers(now).entries()) expect(value).toBeCloseTo(numbers(view)[i], 6);
      }
    }
  });
});
