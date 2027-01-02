import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { board, pointsIn, quizFrom, ROUNDS, shown, type Quiz } from '../../src/lab/cluesday';

const made = (...teams: [table: number, name: string, ...points: number[]][]) =>
  quizFrom(teams.map(([table, name, ...points]) => ({ table, name, points })));

/** Each team's name and total, from the top. */
const order = (quiz: Quiz) => board(quiz).map(({ name, total }) => `${name} ${total}`);

describe('the points in a box', () => {
  test('whole, half and quarter points are allowed, and so are points taken away', () => {
    const typed = { '7': 7, '7.5': 7.5, ' 7.25 ': 7.25, '.75': 0.75, '7.': 7, '+2': 2, '-1.5': -1.5, '0': 0 };
    for (const [text, points] of Object.entries(typed)) expect(pointsIn(text), text).toBe(points);
  });

  test("an empty box has no points yet, which isn't the same as 0", () => {
    expect(pointsIn('')).toBeNull();
    expect(pointsIn('  ')).toBeNull();
  });

  test("anything else isn't a number", () => {
    for (const text of ['seven', '7x', '-', '.', '7,5', '1e3', '7 5', 'Infinity', '0x10']) {
      expect(pointsIn(text), text).toBeUndefined();
    }
  });

  test('are shown without zeros at the end', () => {
    expect([7, 7.5, 7.25, 0, -1.5, 7.999].map(shown)).toEqual(['7', '7.5', '7.25', '0', '-1.5', '8']);
    expect(shown(null)).toBe('—');
  });
});

describe('the scoreboard', () => {
  test('a new quiz has the rounds that came with points, and nothing in the others', () => {
    const quiz = made([1, 'A', 5, 6], [2, 'B', 7, 8]);
    expect(quiz.done).toEqual([true, true, false, false, false, false]);
    expect(quiz.teams[0].points).toEqual([5, 6, null, null, null, null]);
    expect(quiz.done).toHaveLength(ROUNDS);
  });

  test('half and quarter points add up, and the highest total is first', () => {
    expect(order(made([1, 'A', 5, 6.25], [2, 'B', 7.5, 8.25], [3, 'C', 9, 3.5]))).toEqual(['B 15.75', 'C 12.5', 'A 11.25']);
  });

  test('a tie goes to the lower table number, also when it came later', () => {
    expect(order(made([12, 'A', 8, 7], [3, 'B', 7.5, 7.5], [5, 'C', 9, 6]))).toEqual(['B 15', 'C 15', 'A 15']);
  });

  test("a round that isn't done doesn't count, and shows as empty", () => {
    const quiz = made([1, 'A', 5, 6], [2, 'B', 7, 8]);
    quiz.teams[0].points[2] = 10;
    expect(order(quiz)).toEqual(['B 15', 'A 11']);
    expect(board(quiz)[1].rounds).toEqual(['5', '6', '—', '—', '—', '—']);

    quiz.done[2] = true;
    expect(order(quiz)).toEqual(['A 21', 'B 15']);
    // B has no points in it yet.
    expect(board(quiz).map(({ rounds }) => rounds[2])).toEqual(['10', '—']);

    quiz.done[2] = false;
    expect(order(quiz)).toEqual(['B 15', 'A 11']);
  });

  test("rounds can be done in any order, and without any it's the order of the tables", () => {
    const quiz = made([4, 'A', 5], [2, 'B', 7]);
    quiz.teams[0].points[4] = 3;
    quiz.done = [false, false, false, false, true, false];
    expect(order(quiz)).toEqual(['A 3', 'B 0']);
    quiz.done[4] = false;
    expect(order(quiz)).toEqual(['B 0', 'A 0']);
  });

  test('two quizzes from the same teams share nothing', () => {
    const teams = [{ table: 1, name: 'A', points: [5, 6] }];
    const first = quizFrom(teams);
    first.teams[0].points[0] = 1;
    first.done[0] = false;
    expect(quizFrom(teams)).toEqual(quizFrom([{ table: 1, name: 'A', points: [5, 6] }]));
  });
});

test('the code asks no site for anything, and keeps nothing', () => {
  const code = readFileSync('src/lab/cluesday.ts', 'utf8') + readFileSync('src/pages/lab/cluesday.astro', 'utf8');
  expect(code).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|https?:|(local|session)Storage|indexedDB|cookie/i);
});
