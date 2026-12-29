import { describe, expect, test } from 'vitest';
import { plans, type PlanName } from '../../src/blueprint/plans.ts';
import { doorways, finish, isFinished, setDoorway, start, step, type State } from '../../src/blueprint/rules.ts';

/** Every moment of a plan, until all of its code has come out. */
function* moments(state: State) {
  yield state;
  while (!isFinished(state)) {
    state = step(state);
    yield state;
  }
}

const closeAll = (state: State, but?: string) =>
  doorways(state.plan)
    .filter((id) => id !== but)
    .reduce((closing, id) => setDoorway(closing, id, true), state);

/** The room that a place is in, not counting its walls. */
const roomAt = (plan: PlanName, { x, y }: { x: number; y: number }) =>
  plans[plan].rooms.find(
    (room) => x > room.x && x < room.x + room.width && y > room.y && y < room.y + room.height,
  )?.id;

describe('the project I deleted', () => {
  test('has nothing closed, and the code goes into every room', () => {
    const end = finish(start('deleted'));
    expect(end.closed).toEqual([]);
    expect(end.reached.toSorted()).toEqual(['api', 'dtos', 'model']);
    for (const { id } of plans.deleted.rooms) {
      // Enough of it stays behind to see on the plan.
      expect(end.left.filter(({ room }) => room === id).length, id).toBeGreaterThan(50);
    }
  });

  test('ends by itself, in less than half a minute', () => {
    const end = finish(start('deleted'));
    expect(isFinished(end)).toBe(true);
    expect(end.pieces).toEqual([]);
    expect(end.time).toBeLessThan(30);
    expect(step(end)).toBe(end);
  });

  test('whatever the seed is', () => {
    for (let seed = 1; seed <= 5; seed++) {
      expect(finish(start('deleted', seed)).reached, `seed ${seed}`).toHaveLength(3);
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
    const own = doorways('quiz').filter((id) => id.startsWith('answers-'));
    expect(own).toHaveLength(3);
    const state = own.reduce((closing, id) => setDoorway(closing, id, true), start('quiz'));
    expect(finish(state).reached.toSorted()).toEqual(['questions', 'scores']);
  });

  test.each(['answers-left', 'answers-right', 'answers-bottom'])(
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
  test.each(Object.keys(plans) as PlanName[])('%s goes the same way twice with one seed', (plan) => {
    expect(finish(start(plan, 7))).toEqual(finish(start(plan, 7)));
    expect(finish(start(plan, 7)).left).not.toEqual(finish(start(plan, 8)).left);
  });

  test('a step or a choice leaves the state before it as it was', () => {
    let state = start('quiz');
    for (let i = 0; i < 300; i++) state = step(state);
    const before = structuredClone(state);
    step(state);
    setDoorway(state, 'answers-left', true);
    expect(state).toEqual(before);
  });

  test("remembers the visitor's choices in order", () => {
    let state = start('quiz');
    expect(state.choices).toEqual([]);
    state = setDoorway(state, 'answers-left', true);
    state = setDoorway(state, 'answers-right', true);
    state = setDoorway(state, 'answers-left', false);
    expect(state.choices).toEqual([
      { doorway: 'answers-left', closed: true },
      { doorway: 'answers-right', closed: true },
      { doorway: 'answers-left', closed: false },
    ]);
    expect(state.closed).toEqual(['answers-right']);
    // Closing it again changes nothing, so it isn't a choice.
    expect(setDoorway(state, 'answers-right', true)).toBe(state);
  });

  test('has no doorway that is on no wall', () => {
    expect(() => setDoorway(start('quiz'), 'answers-top', true)).toThrow('answers-top');
  });
});
