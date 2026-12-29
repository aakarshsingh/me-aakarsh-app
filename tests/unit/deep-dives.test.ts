import { z } from 'astro/zod';
import { describe, expect, test, vi } from 'vitest';
import { collections } from '../../src/content.config.ts';

// Astro makes this module during a build, so it doesn't exist here.
vi.mock('astro:content', () => ({
  defineCollection: (collection: unknown) => collection,
  reference: () => z.string(),
}));

const lane = { name: 'Move', detail: 'The kettle' };
const drawing = {
  kind: 'lanes',
  alt: 'Three lanes.',
  before: 'Old',
  after: 'New',
  move: lane,
  stay: lane,
  hybrid: { ...lane, built: 'built here', runs: 'runs here' },
  source: 'The kitchen',
};
const part = { heading: 'What had to change', paragraphs: ['The plug.'], source: 'The kitchen' };
const deepDive = {
  order: 1,
  title: 'How we changed the kettle',
  description: 'A new kettle.',
  when: 'Work, 2025',
  story: { short: 'It boils faster.', text: 'We changed the kettle.', source: 'The kitchen' },
  drawing,
  parts: [part],
};

const { story } = deepDive;

/** Where the build would find a problem in a deep dive's file. */
function problemsWith(change: object) {
  const { schema } = collections.deepDives;
  if (!schema || typeof schema === 'function') throw new Error('Expected a plain schema.');
  const { error } = schema.safeParse({ ...deepDive, ...change });
  return (error?.issues ?? []).map(({ path }) => path.join('.'));
}

describe('a deep dive', () => {
  test('with everything it needs is accepted, also without a drawing', () => {
    expect(problemsWith({})).toEqual([]);
    expect(problemsWith({ drawing: undefined })).toEqual([]);
  });

  test.each([
    ['the story', { story: { ...story, source: undefined } }, 'story.source'],
    ['the drawing', { drawing: { ...drawing, source: undefined } }, 'drawing.source'],
    ['a part', { parts: [part, { ...part, source: undefined }] }, 'parts.1.source'],
    ['a part, with only a space', { parts: [{ ...part, source: ' ' }] }, 'parts.0.source'],
  ])('is rejected without a source for %s', (_name, change, path) => {
    expect(problemsWith(change)).toEqual([path]);
  });

  test.each([
    ['no title', { title: undefined }, 'title'],
    ['no story', { story: undefined }, 'story'],
    ['no sentence for the home page', { story: { ...story, short: undefined } }, 'story.short'],
    ['no place in the row', { order: undefined }, 'order'],
    ['no parts', { parts: [] }, 'parts'],
    ['a part with nothing under its heading', { parts: [{ ...part, paragraphs: [] }] }, 'parts.0.paragraphs'],
    ['a link that goes nowhere', { story: { ...story, text: '[This](kettle).' } }, 'story.text'],
    ['a drawing of a kind that there is none of', { drawing: { ...drawing, kind: 'map' } }, 'drawing.kind'],
    ['a drawing that a screen reader has no words for', { drawing: { ...drawing, alt: '' } }, 'drawing.alt'],
  ])('is rejected with %s', (_name, change, path) => {
    expect(problemsWith(change)).toEqual([path]);
  });
});
