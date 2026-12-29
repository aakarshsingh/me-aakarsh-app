import { describe, expect, test } from 'vitest';
import { plans, type PlanName } from '../../src/blueprint/plans.ts';
import {
  again,
  asks,
  crossed,
  doorways,
  finish,
  isFinished,
  setDoorways,
  start,
  step,
  undo,
  type State,
} from '../../src/blueprint/rules.ts';

/** Every moment of a plan, until all of its code has come out. */
function* moments(state: State) {
  yield state;
  while (!isFinished(state)) {
    state = step(state);
    yield state;
  }
}

const closeAll = (state: State, but?: string) =>
  setDoorways(state, doorways(state.plan).filter((id) => id !== but), true);
/** The doorways into the answers. */
const own = ['answers-left', 'answers-right', 'answers-bottom'];

/** The room that a place is in, not counting its walls. */
const roomAt = (plan: PlanName, { x, y }: { x: number; y: number }) =>
  plans[plan].rooms.find(
    (room) => x > room.x && x < room.x + room.width && y > room.y && y < room.y + room.height,
  )?.id;

describe('the project I restarted', () => {
  test('has nothing closed, and the code goes into every room', () => {
    const end = finish(start('restarted'));
    expect(end.closed).toEqual([]);
    expect(end.reached.toSorted()).toEqual(['api', 'dtos', 'model']);
    for (const { id } of plans.restarted.rooms) {
      // Enough of it stays behind to see on the plan.
      expect(end.left.filter(({ room }) => room === id).length, id).toBeGreaterThan(50);
    }
  });

  test('ends by itself, in less than half a minute', () => {
    const end = finish(start('restarted'));
    expect(isFinished(end)).toBe(true);
    expect(end.pieces).toEqual([]);
    expect(end.time).toBeLessThan(30);
    expect(step(end)).toBe(end);
  });

  test('whatever the seed is', () => {
    for (let seed = 1; seed <= 5; seed++) {
      expect(finish(start('restarted', seed)).reached, `seed ${seed}`).toHaveLength(3);
    }
  });
});

describe('the live quiz', () => {
  test('with every doorway closed, no code gets to the answers, and all of it comes out', () => {
    for (let seed = 1; seed <= 5; seed++) {
      for (const state of moments(closeAll(start('quiz', seed)))) {
        const inside = [...state.pieces, ...state.left].filter((at) => roomAt('quiz', at));
        expect(inside).toEqual([]);
        expect(state.reached).toEqual([]);
        if (isFinished(state)) expect(state.out).toBe(state.sent);
      }
    }
  });

  test('closing only the doorways of the answers leaves the other rooms open', () => {
    expect(doorways('quiz').filter((id) => id.startsWith('answers-'))).toEqual(own);
    const state = setDoorways(start('quiz'), own, true);
    expect(finish(state).reached.toSorted()).toEqual(['questions', 'scores']);
  });

  test.each(own)(
    'leaving only %s open lets the code in',
    (doorway) => {
      expect(finish(closeAll(start('quiz'), doorway)).reached).toEqual(['answers']);
    },
  );

  test('closing a doorway while the code is moving traps none of it', () => {
    let state = start('quiz');
    while (!state.pieces.some((piece) => roomAt('quiz', piece) === 'answers')) state = step(state);
    const after = closeAll(state);
    expect(after.pieces.length).toBeLessThan(state.pieces.length);
    expect(after.pieces.some((piece) => roomAt('quiz', piece))).toBe(false);
    expect(isFinished(finish(after))).toBe(true);
  });
});

describe('any plan', () => {
  /** With requests, no code comes by itself. blueprint-requests.test.ts has those. */
  const byItself = (Object.keys(plans) as PlanName[]).filter((plan) => !asks(plan).length);

  test.each(byItself)('%s goes the same way twice with one seed', (plan) => {
    expect(finish(start(plan, 7))).toEqual(finish(start(plan, 7)));
    expect(finish(start(plan, 7)).left).not.toEqual(finish(start(plan, 8)).left);
  });

  test('a step or a choice leaves the state before it as it was', () => {
    let state = start('quiz');
    for (let i = 0; i < 300; i++) state = step(state);
    const before = structuredClone(state);
    step(state);
    undo(setDoorways(state, ['answers-left'], true));
    again(state);
    expect(state).toEqual(before);
  });

  test("remembers the visitor's choices in order", () => {
    let state = start('quiz');
    expect(state.choices).toEqual([]);
    state = setDoorways(state, ['answers-left', 'answers-bottom'], true);
    state = setDoorways(state, ['answers-right'], true);
    state = setDoorways(state, ['answers-left'], false);
    const choices = [
      { doorways: ['answers-left', 'answers-bottom'], closed: true },
      { doorways: ['answers-right'], closed: true },
      { doorways: ['answers-left'], closed: false },
    ];
    expect(state.choices).toEqual(choices);
    expect(state.closed.toSorted()).toEqual(['answers-bottom', 'answers-right']);
    // Closing it again changes nothing, so it isn't a choice.
    expect(setDoorways(state, ['answers-right'], true)).toBe(state);
    // Only the doorway that was open is part of the next one.
    expect(setDoorways(state, ['answers-right', 'answers-left'], true).choices.at(-1)).toEqual({
      doorways: ['answers-left'],
      closed: true,
    });
    // They're still there after the code has gone through, and when it's sent in again.
    expect(finish(state).choices).toEqual(choices);
    expect(again(finish(state))).toEqual({ ...start('quiz'), closed: state.closed, choices });
  });

  test('undo takes back one choice at a time, however many doorways it closed', () => {
    const one = setDoorways(start('quiz'), ['answers-left'], true);
    const three = setDoorways(one, own, true);
    expect(three.closed).toEqual(own);
    expect(undo(three)).toEqual(one);
    expect(undo(undo(three))).toEqual(start('quiz'));
    expect(undo(setDoorways(one, ['answers-left'], false))).toEqual(one);
    const nothing = start('quiz');
    expect(undo(nothing)).toBe(nothing);
  });

  test("a change after the code has come out takes the last run off the plan, as it isn't true any more", () => {
    const end = finish(start('quiz'));
    expect(end.reached).toContain('answers');
    const changed = setDoorways(end, own, true);
    expect(changed).toEqual(setDoorways(start('quiz'), own, true));
    expect(undo(finish(changed))).toEqual(start('quiz'));
  });

  test('has no doorway that is on no wall', () => {
    expect(() => setDoorways(start('quiz'), ['answers-top'], true)).toThrow('answers-top');
  });
});

describe('a line that a visitor draws', () => {
  /** A line through these places, as a hand draws it, with many points on the way. */
  const line = (...places: [number, number][]) =>
    places.slice(1).flatMap(([toX, toY], at) => {
      const [x, y] = places[at];
      return Array.from({ length: 21 }, (_, part) => ({
        x: x + ((toX - x) * part) / 20,
        y: y + ((toY - y) * part) / 20,
      }));
    });

  test('closes the doorway that it goes along or through', () => {
    // Along the opening, a little outside it, a little inside it, and straight through.
    expect(crossed('quiz', line([0.28, 0.27], [0.28, 0.47]))).toEqual(['answers-left']);
    expect(crossed('quiz', line([0.25, 0.27], [0.245, 0.47]))).toEqual(['answers-left']);
    expect(crossed('quiz', line([0.31, 0.27], [0.31, 0.47]))).toEqual(['answers-left']);
    expect(crossed('quiz', line([0.18, 0.34], [0.33, 0.36]))).toEqual(['answers-left']);
    expect(crossed('quiz', line([0.33, 0.54], [0.43, 0.54]))).toEqual(['answers-bottom']);
  });

  test('closes every doorway of a room that it goes around, and of no other', () => {
    const around = line([0.25, 0.12], [0.51, 0.12], [0.51, 0.56], [0.25, 0.56], [0.25, 0.12]);
    expect(crossed('quiz', around)).toEqual(own);
  });

  test('closes nothing anywhere else', () => {
    expect(crossed('quiz', [])).toEqual([]);
    expect(crossed('quiz', [{ x: 0.28, y: 0.36 }])).toEqual([]);
    expect(crossed('quiz', line([0.1, 0.08], [0.9, 0.08]))).toEqual([]);
    // Over a wall, and exactly along one, next to its doorway.
    expect(crossed('quiz', line([0.23, 0.2], [0.33, 0.2]))).toEqual([]);
    expect(crossed('quiz', line([0.28, 0.14], [0.28, 0.24]))).toEqual([]);
  });

  test.each(Object.keys(plans) as PlanName[])('can close each doorway of %s by itself', (plan) => {
    for (const room of plans[plan].rooms) {
      for (const [side, [from, to]] of Object.entries(room.doorways)) {
        const upright = side === 'left' || side === 'right';
        const at = side === 'left' ? room.x : side === 'right' ? room.x + room.width : side === 'top' ? room.y : room.y + room.height;
        const end = (part: number): [number, number] =>
          upright ? [at, room.y + room.height * part] : [room.x + room.width * part, at];
        expect(crossed(plan, line(end(from), end(to)))).toEqual([`${room.id}-${side}`]);
      }
    }
  });
});
