import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const folder = 'src/content/projects';

// Read from the content files, so rewording a page can't break a test.
const projects = readdirSync(folder).map((file) => {
  const content = readFileSync(`${folder}/${file}`, 'utf8');
  return {
    path: `/projects/${file.replace(/\.md$/, '')}/`,
    name: content.match(/^name: (.+?)\s*$/m)![1],
    changes: [...content.matchAll(/^\s+- label: /gm)].length,
  };
});

const main = (page: Page) => page.getByRole('main');

test('the five projects have pages, and the changelog links to each', async ({ page }) => {
  expect(projects.map(({ path }) => path)).toEqual([
    '/projects/architect-typist/',
    '/projects/bill-splitter/',
    '/projects/cluesday/',
    '/projects/qui7/',
    '/projects/vanshavali/',
  ]);
  await page.goto('/changelog/');
  for (const { path } of projects) {
    await expect(main(page).locator(`a[href="${path}"]`)).toHaveCount(1);
  }
});

test.describe('/projects/ with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('has every project, as the home page does, and links to each page', async ({ page }) => {
    await page.goto('/');
    const names = await page.locator('#projects h3').allInnerTexts();
    const texts = await page.locator('#projects li p').allInnerTexts();
    expect(names).toHaveLength(projects.length);

    const response = await page.goto('/projects/');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle('Projects | Aakarsh Singh');
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Projects');
    // The same order and words, one heading level higher.
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(names);
    expect(await main(page).locator('li p').allInnerTexts()).toEqual(texts);

    for (const { path, name } of projects) {
      await page.goto('/projects/');
      const link = main(page).locator(`a[href="${path}"]`);
      await expect(link).toHaveCount(1);
      await link.click();
      await expect(page).toHaveURL(path);
      await expect(main(page).getByRole('heading', { level: 1 })).toHaveText(name);
    }
  });

  test('shows a picture for every project', async ({ page }) => {
    await page.goto('/projects/');
    const pictures = main(page).locator('li :is(img, svg[role="img"])').filter({ visible: true });
    await expect(pictures).toHaveCount(projects.length);
    for (const picture of await main(page).locator('li img').all()) {
      await picture.scrollIntoViewIfNeeded();
      const width = () => picture.evaluate((img: HTMLImageElement) => img.naturalWidth);
      await expect.poll(width).toBeGreaterThan(0);
    }
  });
});

test('a phone gets a closer crop of the pictures with small writing', async ({ page }) => {
  for (const name of ['bill-splitter', 'qui7']) {
    await page.goto(`/projects/${name}/`);
    const picture = main(page).getByRole('img');
    await picture.scrollIntoViewIfNeeded();
    const shown = () => picture.evaluate((img: HTMLImageElement) => img.complete && img.currentSrc);
    const isPhone = page.viewportSize()!.width < 560;
    const crop = new RegExp(`/${name}-phone\\.`);
    if (isPhone) await expect.poll(shown).toMatch(crop);
    else await expect.poll(shown).not.toMatch(crop);
    // Either way, it opens the whole picture.
    await expect(main(page).locator('figure a')).not.toHaveAttribute('href', crop);
  }
});

test('on paper, the picture has its border on all four sides', async ({ page }) => {
  await page.emulateMedia({ media: 'print' });
  for (const { path } of projects) {
    await page.goto(path);
    const picture = main(page).getByRole('img');
    // An outline is drawn on top, where the picture can't cover it.
    await expect(picture).toHaveCSS('outline-style', 'solid');
    await expect(picture).toHaveCSS('outline-width', '1px');
    await expect(picture).toHaveCSS('outline-offset', '-1px');
    // The page cuts off a line that touches its right edge.
    const space = await picture.evaluate(
      (img) => img.closest('figure')!.getBoundingClientRect().right - img.getBoundingClientRect().right,
    );
    expect(space, path).toBeGreaterThanOrEqual(1.5);
  }
});

for (const { path, name, changes } of projects) {
  test.describe(path, () => {
    test.describe('with JavaScript off', () => {
      test.use({ javaScriptEnabled: false });

      test('has every part', async ({ page }) => {
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(page).toHaveTitle(`${name} | Aakarsh Singh`);
        await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
        await expect(main(page).getByRole('heading', { level: 1 })).toHaveText(name);

        const parts = main(page).getByRole('heading', { level: 2 });
        await expect(parts).toHaveText([
          "Who it's for",
          'One decision',
          'One thing that broke',
          'Changelog',
        ]);
        for (const part of await parts.all()) {
          await expect(part.locator('xpath=following-sibling::*[1]')).toHaveText(/\S/);
        }
        expect(changes).toBeGreaterThan(0);
        await expect(main(page).locator('section.period').getByRole('listitem')).toHaveCount(changes);
      });

      test('shows a described picture that opens at full size', async ({ page }) => {
        await page.goto(path);
        const picture = main(page).getByRole('img');
        await expect(picture).toHaveAttribute('alt', /\S/);
        await picture.scrollIntoViewIfNeeded();
        const width = () => picture.evaluate((img: HTMLImageElement) => img.naturalWidth);
        await expect.poll(width).toBeGreaterThan(0);

        const full = await main(page).locator('figure a').getAttribute('href');
        const response = await page.request.get(full!);
        expect(response.status()).toBe(200);
        expect(response.headers()['content-type']).toMatch(/^image\//);
      });

      test('links its repo, and goes back to all the projects', async ({ page }) => {
        await page.goto(path);
        const repo = main(page).locator('a[href^="https://github.com/aakarshsingh/"]');
        await expect(repo).not.toHaveCount(0);
        await main(page).getByRole('link', { name: 'All projects', exact: true }).click();
        await expect(page).toHaveURL('/projects/');
      });
    });

    test('asks nobody else for anything', async ({ page, baseURL }) => {
      const elsewhere: string[] = [];
      page.on('request', (request) => {
        const { protocol, origin } = new URL(request.url());
        if (protocol !== 'data:' && origin !== baseURL) elsewhere.push(request.url());
      });
      const response = await page.goto(path, { waitUntil: 'networkidle' });
      expect(response?.status()).toBe(200);
      expect(elsewhere).toEqual([]);
      await expect(page.locator('script')).toHaveCount(0);
    });

    test('fits the screen, also with larger text', async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      const overflow = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
      expect(await overflow()).toBeLessThanOrEqual(0);
      // What the page inherits when a visitor doubles the browser's text size.
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
      expect(await overflow()).toBeLessThanOrEqual(0);
    });
  });
}
