import { describe, expect, test } from 'vitest';
import { plans } from '../../src/blueprint/plans.ts';
import { answer, asked, askWhy, begin, tick } from '../../src/blueprint/requests.ts';
import { doorways, finish, isFinished, start, step, STEP, type State } from '../../src/blueprint/rules.ts';

const all = plans.family.asks;
const roomOf = (doorway: string) => doorway.split('-')[0];

/** Waits for the next request, and says how many seconds that took. */
function untilAsked(state: State, next = (state: State) => step(tick(state))) {
  let seconds = 0;
  while (!asked(state)) {
    if (seconds > 60) throw new Error('Nothing was asked.');
    state = next(state);
    seconds += STEP;
  }
  return { state, seconds };
}

/** Plays the whole plan, opening the doorways that are named. */
function play(open: string[], seed = 1) {
  let state = begin('family', seed);
  for (const doorway of all) {
    state = untilAsked(state).state;
    expect(asked(state)).toBe(doorway);
    state = answer(state, open.includes(doorway));
  }
  return finish(state);
}

/** Every way of answering all of the requests. */
const ways = Array.from({ length: 2 ** all.length }, (_, way) => all.filter((_, at) => way & (2 ** at)));

describe('the requests', () => {
  test('ask for each doorway of the plan once, and all of them start closed', () => {
    expect(all.toSorted()).toEqual(doorways('family').toSorted());
    expect(start('family').closed).toEqual(all);
    expect(begin('family').closed).toEqual(all);
  });

  test('come sooner each time, and never too soon to see', () => {
    let state = begin('family');
    const waits: number[] = [];
    for (const _ of all) {
      const { state: now, seconds } = untilAsked(state);
      waits.push(seconds);
      state = answer(now, true);
    }
    for (const [at, wait] of waits.entries()) {
      if (at) expect(wait).toBeLessThan(waits[at - 1] - 0.2);
      // Longer than a double click, so that one can't answer two requests.
      expect(wait).toBeGreaterThan(0.7);
    }
  });

  test('come as fast for a slow reader as for a quick one, and wait for as long as it takes', () => {
    let state = untilAsked(begin('family')).state;
    for (let time = 0; time < 120; time += STEP) state = step(tick(state));
    expect(asked(state)).toBe(all[0]);
    expect(state.reached).toEqual([]);
    expect(isFinished(state)).toBe(false);
    const { seconds } = untilAsked(answer(state, true));
    expect(seconds).toBeCloseTo(untilAsked(answer(untilAsked(begin('family')).state, true)).seconds);
  });

  test("can't be answered before they're asked, or twice", () => {
    const early = begin('family');
    expect(answer(early, true)).toBe(early);
    const once = answer(untilAsked(early).state, true);
    expect(answer(once, false)).toBe(once);
    const end = play(all);
    expect(answer(end, false)).toBe(end);
  });

  test('are remembered with their answers, in order', () => {
    expect(play(['demo-left', 'another-bottom']).requests).toEqual(
      all.map((doorway) => ({ doorway, opened: ['demo-left', 'another-bottom'].includes(doorway) })),
    );
  });
});

describe('the closing question', () => {
  test('waits until every request is answered', () => {
    let state = begin('family');
    for (const _ of all) {
      expect(askWhy(state)).toBeUndefined();
      state = answer(untilAsked(state, tick).state, true);
    }
    // And a little longer, so that it doesn't come as one more request.
    expect(askWhy(state)).toBeUndefined();
    for (let time = 0; time < 3.1; time += STEP) state = tick(state);
    expect(askWhy(state)).toBeDefined();
  });

  test('is about a doorway that was opened, or one that was refused when none were', () => {
    expect(ways).toHaveLength(64);
    for (const open of ways) {
      let state = begin('family');
      for (const doorway of all) state = answer(untilAsked(state, tick).state, open.includes(doorway));
      while (state.wait) state = tick(state);
      const about = askWhy(state)!;
      expect(about.opened, open.join()).toBe(open.length > 0);
      expect(all).toContain(about.doorway);
      expect(open.includes(about.doorway)).toBe(about.opened);
      expect(state.closed.includes(about.doorway)).toBe(!about.opened);
    }
  });
});

describe('the code', () => {
  test('only gets into a room through a doorway that was opened, and all of it comes out', () => {
    for (const open of [[], all, ['demo-right'], ['one-left', 'another-bottom'], ['another-left']]) {
      for (let seed = 1; seed <= 4; seed++) {
        const end = play(open, seed);
        expect(end.reached.toSorted()).toEqual([...new Set(open.map(roomOf))].toSorted());
        expect(isFinished(end)).toBe(true);
        expect(end.out).toBe(end.sent);
        expect(end.sent).toBeGreaterThan(50);
      }
    }
  });

  test('stands outside the doorway that it asks for', () => {
    for (let seed = 1; seed <= 4; seed++) {
      let state = begin('family', seed);
      for (const doorway of all) {
        state = finish(untilAsked(state).state);
        expect(state.pieces.length).toBeGreaterThan(5);
        const room = plans.family.rooms.find(({ id }) => id === roomOf(doorway))!;
        for (const { x, y } of state.pieces) {
          expect(x > room.x && x < room.x + room.width && y > room.y && y < room.y + room.height).toBe(false);
          expect(Math.max(room.x - x, x - room.x - room.width)).toBeLessThan(0.14);
          expect(Math.max(room.y - y, y - room.y - room.height)).toBeLessThan(0.2);
        }
        state = answer(state, false);
      }
      expect(isFinished(finish(state))).toBe(true);
    }
  });
});
