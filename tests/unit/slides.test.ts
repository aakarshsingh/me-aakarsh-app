import { z } from 'astro/zod';
import { describe, expect, test, vi } from 'vitest';
import { collections } from '../../src/content.config.ts';

// Astro makes this module during a build, so it doesn't exist here.
vi.mock('astro:content', () => ({
  defineCollection: (collection: unknown) => collection,
  reference: () => z.string(),
}));

const said = { by: 'Me', text: 'I want a button.' };
const slide = {
  id: 'start',
  heading: 'A discount',
  content: ['I wanted a discount, as [the code](https://github.com/aakarshsingh/) shows.'],
  source: 'The bill',
};
const talk = { description: 'Slides about a bill.', slides: [slide] };

/** What the build would say about a talk. */
function problemsIn(change: object) {
  const { schema } = collections.slides;
  if (!schema || typeof schema === 'function') throw new Error('Expected a plain schema.');
  return (schema.safeParse({ ...talk, ...change }).error?.issues ?? []).map(({ path, message }) => ({
    path: path.join('.'),
    message,
  }));
}

const problemsWith = (change: object) => problemsIn({ slides: [{ ...slide, ...change }] });

describe('a slide', () => {
  test('with everything it needs is accepted', () => {
    expect(problemsWith({})).toEqual([]);
  });

  test('can have a conversation and a drawing between its paragraphs', () => {
    const content = ['It asks me.', { said: [said] }, { drawing: 'architect-typist' }, 'I answer.'];
    expect(problemsWith({ content })).toEqual([]);
  });

  test.each([
    ['is missing', undefined],
    ['has nothing after it', null],
    ['is blank', '  '],
  ])('is rejected by name when its source %s', (_name, source) => {
    expect(problemsIn({ slides: [slide, { ...slide, id: 'apply', source }] })).toEqual([
      { path: 'slides.1.source', message: 'No source for the slide "apply"' },
    ]);
  });

  test.each([
    ['no address of its own', { id: undefined }, 'slides.0.id'],
    ['an address with a space', { id: 'my slide' }, 'slides.0.id'],
    ['no heading', { heading: ' ' }, 'slides.0.heading'],
    ['nothing under its heading', { content: [] }, 'slides.0.content'],
    ['a blank paragraph', { content: [' '] }, 'slides.0.content.0'],
    ['a link that goes nowhere', { content: ['[This](start).'] }, 'slides.0.content.0'],
    ['an empty conversation', { content: [{ said: [] }] }, 'slides.0.content.0.said'],
    ['a stranger speaking', { content: [{ said: [{ ...said, by: 'Bob' }] }] }, 'slides.0.content.0'],
    ['a field that nothing shows', { notes: 'Speak up.' }, 'slides.0'],
  ])('is rejected with %s', (_name, change, path) => {
    expect(problemsWith(change)).toMatchObject([{ path }]);
  });
});

test('two slides cannot share an address', () => {
  expect(problemsIn({ slides: [slide, { ...slide, heading: 'Another' }] })).toEqual([
    { path: 'slides.1.id', message: 'Another slide has this id' },
  ]);
});

test('a talk needs a description and at least one slide', () => {
  expect(problemsIn({ description: ' ' })).toMatchObject([{ path: 'description' }]);
  expect(problemsIn({ slides: [] })).toMatchObject([{ path: 'slides' }]);
});
