import { describe, expect, test } from 'vitest';
import { periodSchema, selectPeriods, splitLinks } from '../../src/lib/changelog.ts';

const entry = { kind: 'life', label: 'Added', text: 'A quiz.', source: 'The quiz repo' };

/** What the build would say about a period holding just this entry. */
function problemsWith(candidate: object) {
  const result = periodSchema.safeParse({ title: '2026', entries: [candidate] });
  return (result.error?.issues ?? []).map(({ path, message }) => ({
    path: path.join('.'),
    message,
  }));
}

describe('an entry', () => {
  test('with everything it needs is accepted', () => {
    expect(problemsWith(entry)).toEqual([]);
  });

  test.each([
    ['missing', undefined],
    ['empty', null],
    ['blank', '  '],
  ])('is rejected by name when its source is %s', (_name, source) => {
    const text = 'A [quiz](https://example.com/) for friends.';
    expect(problemsWith({ ...entry, text, source })).toEqual([
      { path: 'entries.0.source', message: 'No source for "A quiz for friends."' },
    ]);
  });

  test.each([
    ['an unknown kind', { kind: 'hobby' }, 'entries.0.kind'],
    ['an unknown label', { label: 'Improved' }, 'entries.0.label'],
    ['no text', { text: ' ' }, 'entries.0.text'],
    ['a link that is not finished', { text: 'A [quiz](https://example.com' }, 'entries.0.text'],
    ['a link with an unsafe address', { text: '[Quiz](javascript:void)' }, 'entries.0.text'],
    ['a misspelt field', { sauce: 'The quiz repo' }, 'entries.0'],
  ])('is rejected with %s', (_name, change, path) => {
    expect(problemsWith({ ...entry, ...change })).toMatchObject([{ path }]);
  });
});

test('a period with no entries is rejected', () => {
  expect(periodSchema.safeParse({ title: '2026', entries: [] }).success).toBe(false);
});

describe('choosing what to show', () => {
  const period = (id: string, ...kinds: string[]) => ({
    id,
    data: periodSchema.parse({
      title: `Since ${id}`,
      entries: kinds.map((kind, index) => ({ ...entry, kind, text: `${id} ${kind} ${index}` })),
    }),
  });
  // Deliberately out of order, because Astro doesn't promise one.
  const log = [
    period('2006', 'life'),
    period('2026', 'life', 'work', 'life'),
    period('2023', 'work', 'work'),
  ];
  const shown = (kind?: 'work' | 'life') =>
    selectPeriods(log, kind).map(({ id, entries }) => [id, entries.map(({ text }) => text)]);

  test('everything is shown newest first, with entries in the order written', () => {
    expect(shown()).toEqual([
      ['2026', ['2026 life 0', '2026 work 1', '2026 life 2']],
      ['2023', ['2023 work 0', '2023 work 1']],
      ['2006', ['2006 life 0']],
    ]);
  });

  test('work shows only work, without the periods that have none', () => {
    expect(shown('work')).toEqual([
      ['2026', ['2026 work 1']],
      ['2023', ['2023 work 0', '2023 work 1']],
    ]);
  });

  test('beyond work shows only the rest, without the periods that have none', () => {
    expect(shown('life')).toEqual([
      ['2026', ['2026 life 0', '2026 life 2']],
      ['2006', ['2006 life 0']],
    ]);
  });

  test('choosing leaves the log itself unchanged', () => {
    const before = structuredClone(log);
    selectPeriods(log, 'work');
    expect(log).toEqual(before);
  });

  test('a period that is not named by a year is an error, not a guess', () => {
    expect(() => selectPeriods([period('college', 'life')])).toThrow(/college/);
  });
});

describe('links in text', () => {
  test('text and links are split in order', () => {
    expect(splitLinks('A [quiz](https://example.com/), and [notes](/notes/).')).toEqual([
      { text: 'A ' },
      { text: 'quiz', href: 'https://example.com/' },
      { text: ', and ' },
      { text: 'notes', href: '/notes/' },
      { text: '.' },
    ]);
  });

  test('text without links stays whole', () => {
    expect(splitLinks('Facts [in brackets] stay.')).toEqual([{ text: 'Facts [in brackets] stay.' }]);
  });
});
