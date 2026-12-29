import { readFileSync } from 'node:fs';
import { z } from 'astro/zod';
import { describe, expect, test, vi } from 'vitest';
import { collections } from '../../src/content.config.ts';

// Astro makes this module during a build, so it doesn't exist here.
vi.mock('astro:content', () => ({
  defineCollection: (collection: unknown) => collection,
  reference: () => z.string(),
}));

/** The rules for a file, with every picture as only its address. */
function rulesFor(name: 'projects' | 'landing'): z.ZodType {
  const { schema } = collections[name];
  if (typeof schema !== 'function') throw new Error('Expected a schema with pictures.');
  return schema({ image: () => z.string() } as never) as unknown as z.ZodType;
}

/** Where the build would find a problem in a project's file. */
const problemsWith = (change: object) =>
  (rulesFor('projects').safeParse({ ...project, ...change }).error?.issues ?? []).map(({ path }) =>
    path.join('.'),
  );

const link = { label: 'Code', href: 'https://github.com/aakarshsingh/qui7' };
const summary = { audience: 'My friends.', broke: 'The buzzer.', links: [link] };
const steps = { note: 'A note', steps: ['One'] };
const drawing = { alt: 'One step.', mine: steps, after: steps, shared: steps, source: 'The quiz' };
const project = {
  name: 'A quiz',
  description: 'A quiz for friends.',
  intro: ['A quiz.'],
  picture: { src: 'quiz.png', alt: 'A quiz.', caption: 'A quiz.' },
  audience: ['My friends.'],
  decision: ['No phones.'],
  broke: ['The buzzer.'],
  summary,
  changelog: [
    { title: '2026', entries: [{ label: 'Added', text: 'The quiz.', source: 'The quiz' }] },
  ],
};

describe('a project', () => {
  test('with everything it needs is accepted', () => {
    expect(problemsWith({})).toEqual([]);
  });

  test.each([
    ['nothing for the page with every project', undefined, 'summary'],
    ['no words on who it is for', { ...summary, audience: undefined }, 'summary.audience'],
    ['blank words on what broke', { ...summary, broke: ' ' }, 'summary.broke'],
    ['no links', { ...summary, links: undefined }, 'summary.links'],
    ['an empty list of links', { ...summary, links: [] }, 'summary.links'],
    ['a link with no words', { ...summary, links: [{ ...link, label: '' }] }, 'summary.links.0.label'],
    [
      'a link with an unsafe address',
      { ...summary, links: [{ ...link, href: 'javascript:void' }] },
      'summary.links.0.href',
    ],
    [
      'a link to another site without its https',
      { ...summary, links: [{ ...link, href: '//github.com/aakarshsingh/qui7' }] },
      'summary.links.0.href',
    ],
  ])('is rejected with %s', (_name, change, path) => {
    expect(problemsWith({ summary: change })).toEqual([path]);
  });

  test('can link to a page on this site', () => {
    const slides = { label: 'Slides', href: '/talks/architect-typist/' };
    expect(problemsWith({ summary: { ...summary, links: [slides, link] } })).toEqual([]);
  });

  test('can have a drawing in place of a picture, but not both or neither', () => {
    const { picture } = project;
    expect(problemsWith({ picture: { drawing, caption: 'A quiz.' } })).toEqual([]);
    expect(problemsWith({ picture: { ...picture, drawing } })).toEqual(['picture']);
    expect(problemsWith({ picture: { caption: 'A quiz.' } })).toEqual(['picture']);
  });
});

test('the page with every project needs its opening and description', () => {
  const content = readFileSync('src/content/landing.yaml', 'utf8');
  expect(content).toMatch(/^  projectsPage:/m);
  const problems = rulesFor('landing').safeParse({}).error!.issues.map(({ path }) => path.join('.'));
  expect(problems).toContain('projectsPage');
});
