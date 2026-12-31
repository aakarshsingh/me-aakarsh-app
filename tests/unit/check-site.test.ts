import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { checkSite } from '../../scripts/check-site.ts';

const site = 'https://example.com';
const folders: string[] = [];

/** Writes a made-up built site to a temporary folder and checks it. */
async function check(files: Record<string, string>) {
  const folder = await mkdtemp(path.join(tmpdir(), 'check-site-'));
  folders.push(folder);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(folder, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  return checkSite(folder, site);
}

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true })));
});

test('a clean site passes', async () => {
  const problems = await check({
    'index.html': `
      <link rel="stylesheet" href="/_astro/base.css">
      <a href="#main">Skip</a>
      <main id="main">
        <a href="/work/">Work</a>
        <a href="work/#y2015">2015</a>
        <a href="${site}/work/">Full address</a>
        <a href="https://github.com/example">Elsewhere</a>
        <a href="https://social.example/@some.name">Handle</a>
        <img src="/photo@2x.png" srcset="/photo@2x.png 2x, /photo.png 1x" alt="">
        <time datetime="2015-06-09">2015-06-09</time> 2019 2020 2021, 1234567890
        <!-- <a href="/old/">Not a link any more</a> -->
        <code>&lt;a href="/example/"&gt;</code>
      </main>`,
    'work/index.html': '<h2 id="y2015">2015</h2><a href="../">Back</a>',
    '404.html': '<a href="/">Home</a>',
    '_astro/base.css': '@media print { a { color: #000 } }',
    'photo.png': '',
    'photo@2x.png': '',
  });
  expect(problems).toEqual([]);
});

describe('broken internal links', () => {
  test.each([
    ['a missing page', '<a href="/missing/">x</a>'],
    ['a missing page with a full address', `<a href="${site}/missing/">x</a>`],
    ['a missing relative page', '<a href="missing/">x</a>'],
    ['an unquoted address', '<a href=/missing/>x</a>'],
    ['a missing picture', '<img src="/missing.png" alt="">'],
    ['a missing larger picture', '<img srcset="/missing.png 2x" alt="">'],
    ['a missing place on this page', '<a href="#missing">x</a>'],
    ['a missing place on another page', '<a href="/work/#missing">x</a>'],
    ['an address that cannot be read', '<a href="/%E0%A4%A/">x</a>'],
  ])('%s is caught', async (_name, html) => {
    const problems = await check({ 'index.html': html, 'work/index.html': '<p>Work</p>' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ file: 'index.html', kind: 'broken link' });
  });
});

describe('phone numbers', () => {
  test.each([
    '+91 98765 43210',
    '+919876543210',
    '+44 20 7946 0958',
    '9876543210',
    '98765-43210',
    '09876543210',
    '(555) 010-1234',
    '555-010-1234',
    '555.010.1234',
    '&#43;91&nbsp;98765&nbsp;43210',
    '98765\n43210',
  ])('%s is caught', async (phone) => {
    const problems = await check({ 'index.html': `<p>Call ${phone}.</p>` });
    expect(problems.map((problem) => problem.kind)).toEqual(['phone number']);
  });

  test('a phone link is caught whatever its number looks like', async () => {
    const problems = await check({ 'index.html': '<a href="tel:100">Call</a>' });
    expect(problems.map((problem) => problem.kind)).toEqual(['phone number']);
  });
});

describe('email addresses', () => {
  test.each([
    'someone@example.com',
    'some.one+site@mail.example.co.uk',
    'someone&#64;example.com',
    'someone&#x40;example.com',
    'someone&commat;example.com',
    'someone%40example.com',
  ])('%s is caught', async (email) => {
    const problems = await check({ 'index.html': `<p>Write to ${email}.</p>` });
    expect(problems.map((problem) => problem.kind)).toEqual(['email address']);
  });

  test('an email link is caught whatever its address looks like', async () => {
    const problems = await check({ 'index.html': '<a href="mailto:someone">Write</a>' });
    expect(problems.map((problem) => problem.kind)).toEqual(['email address']);
  });

  test('hello@aakarsh.app is allowed as the public forwarding address', async () => {
    const problems = await check({
      'index.html': '<a href="mailto:hello@aakarsh.app">Email</a><p>hello@aakarsh.app</p>',
    });
    expect(problems).toEqual([]);
  });

  test('other addresses on aakarsh.app are still caught and hidden', async () => {
    const problems = await check({
      'index.html': '<a href="mailto:other@aakarsh.app">other@aakarsh.app</a>',
    });
    expect(problems.map((problem) => problem.kind)).toEqual(['email address']);
    expect(JSON.stringify(problems)).not.toContain('other@aakarsh.app');
  });

  test.each(['_astro/page.js', 'robots.txt', '_headers', 'share.svg'])(
    'one inside %s is caught',
    async (name) => {
      const problems = await check({ 'index.html': '<p>Hi</p>', [name]: '"someone@example.com"' });
      expect(problems).toMatchObject([{ file: name, kind: 'email address' }]);
    },
  );
});

test('a report never repeats the contact detail it found', async () => {
  const problems = await check({
    'index.html': `
      <a href="mailto:someone@example.com">someone@example.com</a>
      <a href="tel:+919876543210">98765 43210</a>
      <a href="/someone@example.com/">x</a>`,
  });
  expect(problems.length).toBeGreaterThan(0);
  expect(JSON.stringify(problems)).not.toMatch(/someone|98765/);
});

test('a folder with no pages is an error, not a pass', async () => {
  await expect(check({ 'robots.txt': 'User-agent: *' })).rejects.toThrow(/no pages/i);
});

test('a missing folder is an error, not a pass', async () => {
  await expect(checkSite(path.join(tmpdir(), 'check-site-missing'), site)).rejects.toThrow();
});
