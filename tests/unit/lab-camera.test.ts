import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { cropOf, dot, facing, minus, monitors, placeFor, PLACES, unitOf, type Vector } from '../../src/lab/camera';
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
