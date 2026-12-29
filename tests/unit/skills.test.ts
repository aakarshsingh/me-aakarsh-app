import { describe, expect, test, vi } from 'vitest';
import { collections } from '../../src/content.config.ts';

// Astro makes this module during a build, so it doesn't exist here.
vi.mock('astro:content', () => ({
  defineCollection: (collection: unknown) => collection,
  reference: (collection: string) => collection,
}));

const skill = {
  id: 'quizzes',
  name: 'Running quizzes',
  text: 'I write quizzes and run them for friends.',
  short: 'I run quizzes.',
  tools: ['Paper'],
  lastUsed: 2026,
  proof: [{ text: 'The quiz', href: '/projects/qui7/' }],
  source: 'The quiz repo',
};
const learning = { name: 'Singing', text: 'I am still learning to sing.', source: 'The neighbours' };
const overview = { text: 'I write quizzes for [work](/work/).', source: 'The quiz repo' };

/** What the build would say about a skills file. */
function problemsIn(file: object) {
  const { schema } = collections.skills;
  if (!schema || typeof schema === 'function') throw new Error('Expected a plain schema.');
  return (schema.safeParse({ overview, ...file }).error?.issues ?? []).map(({ path, message }) => ({
    path: path.join('.'),
    message,
  }));
}

const problemsWith = (change: object) => problemsIn({ skills: [{ ...skill, ...change }] });
const problemsWithProof = (href: string) => problemsWith({ proof: [{ text: 'Proof', href }] });

describe('a skill', () => {
  test('with everything it needs is accepted', () => {
    expect(problemsWith({})).toEqual([]);
  });

  test('can leave out its tools', () => {
    expect(problemsWith({ tools: undefined })).toEqual([]);
  });

  test.each([
    ['no address of its own', { id: undefined }, 'skills.0.id'],
    ['an address with a space', { id: 'my quizzes' }, 'skills.0.id'],
    ['no name', { name: ' ' }, 'skills.0.name'],
    ['no text, only tools', { text: undefined }, 'skills.0.text'],
    ['no short text for the home page', { short: undefined }, 'skills.0.short'],
    ['a blank short text', { short: ' ' }, 'skills.0.short'],
    ['an empty list of tools', { tools: [] }, 'skills.0.tools'],
    ['no year', { lastUsed: undefined }, 'skills.0.lastUsed'],
    ['a year that has not come yet', { lastUsed: 2999 }, 'skills.0.lastUsed'],
    ['no proof', { proof: undefined }, 'skills.0.proof'],
    ['an empty list of proof', { proof: [] }, 'skills.0.proof'],
    ['proof with no words', { proof: [{ text: '', href: '/projects/qui7/' }] }, 'skills.0.proof.0.text'],
    ['no source', { source: undefined }, 'skills.0.source'],
    ['a blank source', { source: '  ' }, 'skills.0.source'],
    ['a rating', { rating: 5 }, 'skills.0'],
    [
      'a theme with no source',
      { themes: [{ name: 'Grilling', text: 'The AI asks first.' }] },
      'skills.0.themes.0.source',
    ],
  ])('is rejected with %s', (_name, change, path) => {
    expect(problemsWith(change)).toMatchObject([{ path }]);
  });
});

test('two skills cannot share an address', () => {
  expect(problemsIn({ skills: [skill, { ...skill, name: 'Another' }] })).toMatchObject([
    { path: 'skills.1.id' },
  ]);
});

describe('the overview', () => {
  const problemsWithText = (text: string) =>
    problemsIn({ overview: { ...overview, text }, skills: [skill] });

  test.each([
    '/skills/#quizzes',
    '/work/',
    '/work/#work-2019',
    '/projects/architect-typist/',
  ])('can lead to a place that exists: %s', (href) => {
    expect(problemsWithText(`I did [this](${href}).`)).toEqual([]);
  });

  test.each([
    ['a skill that is not in the list', '/skills/#juggling'],
    ['a skill with no name', '/skills/#'],
    ['a project with no page', '/projects/quiz/'],
    ['a year with no work in it', '/work/#work-2006'],
    ['a page that does not exist', '/juggling/'],
    ['a site that is not theirs', 'https://example.com/'],
  ])('is rejected, without repeating the address, when a link leads to %s', (_name, href) => {
    expect(problemsWithText(`I write [quizzes](/skills/#quizzes) and [this](${href}).`)).toEqual([
      { path: 'overview.text', message: 'Link 2 leads to no skill, project or work here' },
    ]);
  });

  test('is rejected when it is missing, has no source or has no links', () => {
    expect(problemsIn({ overview: undefined, skills: [skill] })).toMatchObject([
      { path: 'overview' },
    ]);
    expect(problemsIn({ overview: { text: overview.text }, skills: [skill] })).toMatchObject([
      { path: 'overview.source' },
    ]);
    expect(problemsIn({ overview: { ...overview, source: ' ' }, skills: [skill] })).toMatchObject([
      { path: 'overview.source' },
    ]);
    expect(problemsWithText('Java, Terraform, RabbitMQ.')).toMatchObject([
      { path: 'overview.text' },
    ]);
  });
});

describe('a longer story', () => {
  test('is accepted when there is one with that name', () => {
    expect(problemsWith({ deepDive: 'java-upgrade' })).toEqual([]);
  });

  test('is rejected when there is none', () => {
    expect(problemsWith({ deepDive: 'no-such-story' })).toEqual([
      { path: 'skills.0.deepDive', message: 'There is no deep dive with this name' },
    ]);
  });
});

describe('an address for proof', () => {
  test.each([
    '/projects/architect-typist/',
    '/work/#work-2019',
    'https://github.com/aakarshsingh/qui7',
    'https://www.youtube.com/watch?v=wHgK3xAu2fY',
  ])('is accepted when it is known: %s', (href) => {
    expect(problemsWithProof(href)).toEqual([]);
  });

  test.each([
    ['a project with no page', '/projects/quiz/'],
    ['a year with no work in it', '/work/#work-2006'],
    ['a year that is not in the changelog', '/work/#work-2020'],
    ['a page that proves nothing', '/changelog/'],
    ['a site that is not theirs', 'https://example.com/'],
    ['a site with a similar name', 'https://github.com.example.com/aakarshsingh'],
    ['somebody else on GitHub', 'https://github.com/someone/qui7'],
    ['an insecure address', 'http://github.com/aakarshsingh/qui7'],
    ['an unsafe address', 'javascript:void'],
    ['an email address', 'mailto:someone@example.com'],
  ])('is rejected, without repeating it, when it is %s', (_name, href) => {
    expect(problemsWithProof(href)).toEqual([
      { path: 'skills.0.proof.0.href', message: 'Not an address that can be proof of a skill' },
    ]);
  });
});

test('a list with no skills is rejected', () => {
  expect(problemsIn({ skills: [] })).toMatchObject([{ path: 'skills' }]);
});

test('each thing they are still learning needs a source too', () => {
  expect(problemsIn({ skills: [skill], learning: [learning, learning] })).toEqual([]);
  expect(
    problemsIn({ skills: [skill], learning: [learning, { ...learning, source: '' }] }),
  ).toMatchObject([{ path: 'learning.1.source' }]);
});
