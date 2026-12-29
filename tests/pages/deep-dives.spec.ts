import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Read from the content files, so a new deep dive is checked without being added here.
const folder = 'src/content/deep-dives';
const deepDives = readdirSync(folder)
  .map((file) => {
    const words = readFileSync(`${folder}/${file}`, 'utf8');
    const values = (field: string) =>
      [...words.matchAll(new RegExp(`^[ -]+${field}: "?(.+?)"?\\s*$`, 'gm'))].map((match) => match[1]);
    const value = (field: string) => new RegExp(`^${field}: (.+?)\\s*$`, 'm').exec(words)![1];
    return {
      path: `/work/${file.replace('.md', '')}/`,
      order: Number(value('order')),
      title: value('title'),
      when: value('when'),
      short: values('short')[0],
      story: values('text')[0].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'),
      headings: values('heading'),
      alts: values('alt'),
      sources: values('source'),
    };
  })
  .sort((a, b) => a.order - b.order);

const main = (page: Page) => page.getByRole('main');

for (const [at, { path, title, when, story, headings, alts, sources }] of deepDives.entries()) {
  test.describe(path, () => {
    test('has the whole story before its first part', async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveTitle(`${title} | Aakarsh Singh`);
      await expect(main(page).getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(main(page).locator('.when')).toHaveText(when);
      await expect(main(page).locator('.opening > p')).toHaveText(story);
      expect(headings).not.toEqual([]);
      await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(headings);

      const bottom = async (selector: string) => {
        const { y, height } = (await main(page).locator(selector).first().boundingBox())!;
        return y + height;
      };
      expect(await bottom('.opening')).toBeLessThan(await bottom('h2'));
      // They're for the people who edit the file.
      const shown = await main(page).innerText();
      for (const source of sources) expect(shown).not.toContain(source);
    });

    test('leads back to the work changelog, and on to the next one', async ({ page }) => {
      await page.goto(path);
      const next = main(page).locator('.next a');
      const following = deepDives.at(at + 1);
      if (following) {
        await expect(next).toHaveText(following.title);
        await expect(next).toHaveAttribute('href', following.path);
      } else await expect(next).toHaveCount(0);

      await main(page).getByRole('link', { name: 'All my work' }).click();
      await expect(page).toHaveURL('/work/');
    });

    test('has drawings that can be read, on paper too', async ({ page }) => {
      test.skip(!alts.length, 'has no drawing');
      await page.goto(path);
      for (const alt of alts) {
        const drawing = main(page).getByRole('img', { name: alt, exact: true });
        await expect(drawing).toBeVisible();
        const whole = (await drawing.boundingBox())!;
        const labels = [];
        for (const label of await drawing.locator('text').all()) {
          const { x, y, width, height } = (await label.boundingBox())!;
          expect(height).toBeGreaterThanOrEqual(18);
          expect(x).toBeGreaterThanOrEqual(whole.x);
          expect(x + width).toBeLessThanOrEqual(whole.x + whole.width);
          labels.push({ x, y, width, height });
        }
        // Side by side on one line, two labels never touch.
        for (const [at, one] of labels.entries()) {
          for (const other of labels.slice(at + 1).filter(({ y }) => Math.abs(y - one.y) < 2)) {
            expect(other.x > one.x + one.width || one.x > other.x + other.width).toBe(true);
          }
        }
      }
      await page.emulateMedia({ media: 'print' });
      for (const alt of alts) {
        const drawing = main(page).getByRole('img', { name: alt, exact: true });
        await expect(drawing).toBeVisible();
        // Its lines as well. A class that's hidden on paper once took some of them away.
        const hidden = await drawing.evaluate(
          (svg) => [...svg.querySelectorAll('*')].filter((part) => !part.checkVisibility()).length,
        );
        expect(hidden).toBe(0);
      }
    });
  });
}

test('the home page lists them all, in order, in a section of their own', async ({ page }) => {
  await page.goto('/');
  const section = page.locator('#skills + #deep-dives');
  await expect(section.getByRole('heading', { level: 3 })).toHaveText(deepDives.map(({ title }) => title));
  await expect(section.locator('p')).toHaveText(deepDives.map(({ short }) => short));
});

test('the work changelog lists them all, in order, above the years', async ({ page }) => {
  await page.goto('/work/');
  const links = main(page).locator('.deep-dives a');
  await expect(links).toHaveText(deepDives.map(({ title }) => title));
  const last = (await links.last().boundingBox())!;
  const years = (await main(page).locator('.period').first().boundingBox())!;
  expect(last.y + last.height).toBeLessThan(years.y);
  await links.first().click();
  await expect(page).toHaveURL(deepDives[0].path);
  for (const path of ['/changelog/', '/beyond-work/']) {
    await page.goto(path);
    await expect(main(page).locator('.deep-dives')).toHaveCount(0);
  }
});

test('each deep dive has its own place in the row', () => {
  expect(new Set(deepDives.map(({ order }) => order)).size).toBe(deepDives.length);
});

// One about a skill is on all three.
const skills = readFileSync('src/content/skills.yaml', 'utf8');
for (const [, name] of skills.matchAll(/^ +deepDive: (.+?)\s*$/gm)) {
  const { path, title } = deepDives.find((deepDive) => deepDive.path === `/work/${name}/`)!;
  for (const from of ['/', '/skills/', '/work/']) {
    test(`${path} is one tap from ${from}`, async ({ page }) => {
      await page.goto(from);
      // The work changelog also has a list of them, which has its own test, and the home
      // page can have the changelog entry that links to one.
      const link = main(page).locator('a:not(.deep-dives *, .log *)').filter({ hasText: title });
      await expect(link).toHaveCount(1);
      await expect(link).toBeVisible();
      await link.click();
      await expect(page).toHaveURL(path);
    });
  }
}
