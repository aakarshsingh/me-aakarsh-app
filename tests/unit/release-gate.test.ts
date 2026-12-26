import { expect, test } from 'vitest';

test('fails on purpose, to prove a failed check blocks a release', () => {
  expect(true).toBe(false);
});
