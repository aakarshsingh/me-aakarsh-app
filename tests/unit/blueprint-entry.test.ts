import { describe, expect, test } from 'vitest';
import { entryOf, type EntryWords, type Played } from '../../src/blueprint/entry.ts';
import { answer, asked, begin, tick } from '../../src/blueprint/requests.ts';
import { again, doorways, finish, setDoorways, start, undo, type State } from '../../src/blueprint/rules.ts';

// Not the words of the page, so changing those can't break a test.
const words: EntryWords = {
  closed: 'Shut',
  opened: 'Open',
  keptClosed: 'Refused',
  one: 'door {doorways} of {room}',
  many: 'doors {doorways} of {room}',
  some: '{doors} on {plan}.',
  all: 'Every door on {plan}.',
  none: 'No door on {plan}.',
};
const quiz = (state: State): Played => ({
  state,
  name: 'The quiz',
  rooms: { answers: 'The answers', questions: 'The questions', scores: 'The scores' },
});
const family = (state: State): Played => ({
  state,
  name: 'The tree',
  rooms: { demo: 'The demo', one: 'One family', another: 'Another family' },
});
const close = (state: State, ...ids: string[]) => ids.reduce((state, id) => setDoorways(state, [id], true), state);
/** Answers the requests in order, for as many answers as there are. */
const reply = (...answers: boolean[]) =>
  answers.reduce((state, opened) => {
    while (!asked(state)) state = tick(state);
    return answer(state, opened);
  }, begin('family'));

describe('the live quiz in the entry', () => {
  test('says when nothing was closed', () => {
    const nothing = [{ label: 'Shut', text: 'No door on the quiz.' }];
    expect(entryOf([quiz(start('quiz'))], words)).toEqual(nothing);
    expect(entryOf([quiz(finish(start('quiz')))], words)).toEqual(nothing);
  });

  test('names the doors that were closed, in order, by the room they lead to', () => {
    const one = close(start('quiz'), 'questions-left');
    expect(entryOf([quiz(one)], words)).toEqual([{ label: 'Shut', text: 'Door 4 of the questions on the quiz.' }]);
    const more = close(one, 'answers-bottom', 'answers-left', 'answers-right', 'scores-right');
    expect(entryOf([quiz(more)], words)).toEqual([
      {
        label: 'Shut',
        text: 'Doors 1, 2 and 3 of the answers, door 4 of the questions and door 6 of the scores on the quiz.',
      },
    ]);
  });

  test('is the same before, during and after a run', () => {
    const state = close(start('quiz'), 'answers-left');
    const before = entryOf([quiz(state)], words);
    expect(entryOf([quiz(finish(state))], words)).toEqual(before);
    expect(entryOf([quiz(again(finish(state)))], words)).toEqual(before);
  });

  test('leaves out what was undone or opened again', () => {
    const one = close(start('quiz'), 'answers-left');
    const more = close(one, 'answers-right');
    expect(entryOf([quiz(undo(more))], words)).toEqual(entryOf([quiz(one)], words));
    expect(entryOf([quiz(setDoorways(more, ['answers-right'], false))], words)).toEqual(entryOf([quiz(one)], words));
    expect(entryOf([quiz(undo(undo(more)))], words)[0].text).toBe('No door on the quiz.');
  });

  test('is short when every door was closed', () => {
    expect(entryOf([quiz(close(start('quiz'), ...doorways('quiz')))], words)).toEqual([
      { label: 'Shut', text: 'Every door on the quiz.' },
    ]);
  });
});

describe('the family tree in the entry', () => {
  test('says when no door was opened, because the plan was skipped or nothing was answered', () => {
    const nothing = [{ label: 'Open', text: 'No door on the tree.' }];
    expect(entryOf([family(start('family'))], words)).toEqual(nothing);
    expect(entryOf([family(begin('family'))], words)).toEqual(nothing);
    let state = begin('family');
    while (!asked(state)) state = tick(state);
    expect(entryOf([family(state)], words)).toEqual(nothing);
  });

  test('has a line for the doors that were opened, and one for those that were refused', () => {
    expect(entryOf([family(reply(true, false, true, true, false, false))], words)).toEqual([
      { label: 'Open', text: 'Door 1 of the demo and doors 3 and 4 of one family on the tree.' },
      { label: 'Refused', text: 'Door 2 of the demo and doors 5 and 6 of another family on the tree.' },
    ]);
    const every = Array.from({ length: 6 }, () => true);
    expect(entryOf([family(reply(...every))], words)).toEqual([{ label: 'Open', text: 'Every door on the tree.' }]);
    expect(entryOf([family(reply(...every.map(() => false)))], words)).toEqual([
      { label: 'Refused', text: 'Every door on the tree.' },
    ]);
  });

  test('leaves out the doors that nobody answered for', () => {
    expect(entryOf([family(reply(true, false))], words)).toEqual([
      { label: 'Open', text: 'Door 1 of the demo on the tree.' },
      { label: 'Refused', text: 'Door 2 of the demo on the tree.' },
    ]);
  });
});

test('the plans come in the order they were played', () => {
  const lines = entryOf([quiz(start('quiz')), family(reply(true))], words);
  expect(lines.map(({ text }) => text)).toEqual(['No door on the quiz.', 'Door 1 of the demo on the tree.']);
});
