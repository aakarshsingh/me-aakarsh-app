import { expect, test } from 'vitest';

test('fails on purpose, to prove a failed check blocks a merge', () => {
  expect(true).toBe(false);
});
