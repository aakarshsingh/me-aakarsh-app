import { describe, expect, test } from 'vitest';
import { cropOf, monitors, placeFor, PLACES } from '../../src/lab/camera';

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

  test('are where the wide picture shows them', () => {
    // Measured in room.jpg, which is 1920 by 945: the left, right, top and bottom of each.
    const measured = [
      [411, 534, 499, 591],
      [707, 807, 489, 575],
      [965, 1050, 481, 561],
      [1173, 1268, 472, 548],
      [1357, 1455, 467, 536],
    ];
    for (const [i, { x, y, width, height }] of monitors(PLACES.wide).entries()) {
      const edges = [x * 1920, (x + width) * 1920, y * 945, (y + height) * 945];
      for (const [side, edge] of edges.entries()) {
        expect(Math.abs(edge - measured[i][side]), `monitor ${i + 1}, side ${side + 1}`).toBeLessThan(12);
      }
    }
  });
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
