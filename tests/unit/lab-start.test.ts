import { describe, expect, test } from 'vitest';
import { LEAST, pacer, reasonToKeep } from '../../src/lab/start';

const chip = 'ANGLE (Intel, Intel(R) UHD Graphics (0x00009A78) Direct3D11 vs_5_0 ps_5_0, D3D11)';

describe('whether to ask for the room', () => {
  test('it runs on a graphics chip', () => {
    for (const name of [chip, 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2)', 'Adreno (TM) 740', 'Mali-G78']) {
      expect(reasonToKeep(false, () => name), name).toBeUndefined();
    }
  });

  test('a browser that hides the name of the chip gets to try', () => {
    expect(reasonToKeep(false, () => '')).toBeUndefined();
  });

  test('the picture stays with reduced motion, and WebGL is never asked for', () => {
    const ask = () => {
      throw new Error('asked for WebGL');
    };
    expect(reasonToKeep(true, ask)).toBe('reduced motion');
  });

  test('the picture stays without WebGL2', () => {
    expect(reasonToKeep(false, () => undefined)).toBe('no WebGL2');
  });

  test('the picture stays when the graphics are done in software', () => {
    for (const name of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'softpipe',
      'Apple Software Renderer',
    ]) {
      expect(reasonToKeep(false, () => name), name).toBe('software');
    }
  });
});

describe('how large the room is drawn', () => {
  /** Draws until the size changes or the room is too slow. Gives that, and how long it took. */
  const until = (pace: ReturnType<typeof pacer>, ms: number, longest = 60_000) => {
    const start = pace(ms);
    for (let time = ms; time < longest; time += ms) {
      const next = pace(ms);
      if (next !== start) return { next, time };
    }
    return { next: start, time: longest };
  };

  test('it stays at full size when it keeps up', () => {
    expect(until(pacer(), 27).next).toBe(1);
    // Every second frame of a 60 Hz screen.
    expect(until(pacer(), 33.3).next).toBe(1);
  });

  test('it gets smaller step by step when it is slow, and never below the least', () => {
    const pace = pacer();
    const sizes: unknown[] = [];
    for (let step = 0; step < 20; step++) sizes.push(until(pace, 45, 5000).next);
    expect(sizes[0]).toBeLessThan(1);
    expect(sizes).toEqual(sizes.toSorted((a, b) => Number(b) - Number(a)));
    // 45 ms is 22 frames a second, which is enough.
    expect(sizes.at(-1)).toBe(LEAST);
  });

  test('below 20 frames a second at the smallest size, it is too slow', () => {
    const pace = pacer();
    let last: unknown;
    let time = 0;
    while (last !== 'slow' && time < 60_000) {
      last = pace(100);
      time += 100;
    }
    expect(last).toBe('slow');
    // Nobody looks at it for long.
    expect(time).toBeLessThan(8000);
  });

  test('it is not given up before a smaller size was tried', () => {
    const { next } = until(pacer(), 1000);
    expect(next).toBeGreaterThanOrEqual(LEAST);
    expect(next).toBeLessThan(1);
  });

  test('one long pause does not end it', () => {
    const pace = pacer();
    for (let frame = 0; frame < 40; frame++) pace(27);
    expect(pace(9000)).toBe(1);
    expect(until(pace, 27).next).toBe(1);
  });

  test('it gets larger again once there is time, and does not go back and forth', () => {
    const pace = pacer();
    const small = until(pace, 45).next;
    const larger = until(pace, 14).next;
    expect(larger).toBeGreaterThan(Number(small));
    // The larger size was too much, so it isn't tried again.
    const back = until(pace, 45).next;
    expect(back).toBeLessThan(Number(larger));
    expect(until(pace, 14).next).toBe(back);
  });
});
