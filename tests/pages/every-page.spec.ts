import { readdirSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Read from the build, so a new page is checked without being added here.
const paths = readdirSync('dist', { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.html'))
  .map((file) => (file === '404.html' ? '/no-such-page/' : `/${file.replace(/index\.html$/, '')}`))
  .sort();

const main = (page: Page) => page.getByRole('main');

/** The value of a tag that apps read to show a preview of a link. */
const preview = (page: Page, property: string) =>
  page.locator(`meta[property="${property}"]`).getAttribute('content', { timeout: 5000 });

test('the build has the pages these tests are for', () => {
  expect(paths).toEqual(
    expect.arrayContaining([
      '/',
      '/changelog/',
      '/no-such-page/',
      '/not-work/',
      '/projects/',
      '/projects/qui7/',
      '/work/',
    ]),
  );
});

test('an unknown address says so, and links to the changelog', async ({ page }) => {
  for (const path of ['/no-such-page/', '/projects/no-such-project/', '/no-such-file.html']) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle('Page not found | Aakarsh Singh');
  }
  await main(page).getByRole('link').click();
  await expect(page).toHaveURL('/changelog/');
});

test('a name in the links at the bottom never means two places', async ({ page }) => {
  await page.goto('/');
  const bottom = await page.getByRole('contentinfo').getByRole('link').allInnerTexts();
  expect(bottom).not.toEqual([]);
  const projects = await page.locator('#projects h3').allInnerTexts();
  expect(bottom.filter((name) => projects.includes(name.trim()))).toEqual([]);
});

test('each project and the skills page has its own share image, and the other pages have one between them', async ({
  page,
}) => {
  const images: Record<string, string | null> = {};
  for (const path of paths) {
    await page.goto(path);
    images[path] = await preview(page, 'og:image');
  }
  const own = paths.filter((path) => /^\/projects\/./.test(path) || path === '/skills/');
  expect(new Set(own.map((path) => images[path])).size).toBe(own.length);
  for (const path of own) expect(images[path]).not.toBe(images['/']);
  for (const path of paths.filter((path) => !own.includes(path))) {
    expect(images[path]).toBe(images['/']);
  }
});

for (const path of paths) {
  test.describe(path, () => {
    test('has no accessibility violations', async ({ page }) => {
      await page.goto(path);
      const { violations, passes } = await new AxeBuilder({ page }).analyze();
      expect(passes.length).toBeGreaterThan(0);
      expect(
        violations.map(({ id, nodes }) => ({ id, where: nodes.map(({ target }) => target) })),
      ).toEqual([]);
    });

    test('has a title, a description and a share image', async ({ page, baseURL }) => {
      await page.goto(path);
      const title = await page.title();
      const description = await page.locator('meta[name="description"]').getAttribute('content');
      expect(title).toMatch(/Aakarsh Singh/);
      expect(description).toMatch(/\S/);
      expect(await preview(page, 'og:title')).toBe(title);
      expect(await preview(page, 'og:description')).toBe(description);
      expect(await preview(page, 'og:image:alt')).toMatch(/\S/);
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
        'content',
        'summary_large_image',
      );

      // Apps need a full address. The same file is on the server being tested.
      const image = new URL((await preview(page, 'og:image'))!);
      expect(image.origin).toBe('https://me.aakarsh.app');
      const response = await page.request.get(`${baseURL}${image.pathname}`);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toBe('image/png');
      // A PNG keeps its width and height at these places in its header.
      const file = await response.body();
      expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([1200, 630]);
      expect([
        await preview(page, 'og:image:width'),
        await preview(page, 'og:image:height'),
      ]).toEqual(['1200', '630']);
    });

    test('fits the screen, also with larger text', async ({ page }) => {
      await page.goto(path);
      const overflow = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
      expect(await overflow()).toBeLessThanOrEqual(0);
      // What the page inherits when a visitor doubles the browser's text size.
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
      expect(await overflow()).toBeLessThanOrEqual(0);
      // More than WCAG asks for, on the smallest phone.
      await page.setViewportSize({ width: 320, height: 640 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '250%';
        for (const folded of document.querySelectorAll('details')) folded.open = true;
      });
      expect(await overflow()).toBeLessThanOrEqual(0);
    });

    test('says that a list without bullets is a list', async ({ page }) => {
      await page.goto(path);
      // Safari stops calling it one, unless the role says so.
      const unmarked = await page
        .locator('ul, ol')
        .evaluateAll((lists) =>
          lists
            .filter((list) => getComputedStyle(list).listStyleType === 'none')
            .filter((list) => list.getAttribute('role') !== 'list')
            .map((list) => list.outerHTML.slice(0, 80)),
        );
      expect(unmarked).toEqual([]);
    });

    test('is still when reduced motion is on', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path);
      const moving = await page.evaluate(() =>
        [...document.querySelectorAll('*')]
          .filter((element) => {
            const { animationName, transitionDuration, scrollBehavior } = getComputedStyle(element);
            const instant = transitionDuration.split(',').every((time) => parseFloat(time) === 0);
            return animationName !== 'none' || !instant || scrollBehavior === 'smooth';
          })
          .map((element) => element.outerHTML.slice(0, 80)),
      );
      expect(moving).toEqual([]);
    });

    test('can be read in order with the Tab key, and shows where you are', async ({ page }) => {
      await page.goto(path);
      const expected = await page
        .locator('a[href], button, input, select, textarea, summary')
        // Tab skips what's inside a folded year. changelog.spec.ts opens them.
        .evaluateAll((elements) =>
          elements
            .filter((element) => !element.closest('details:not([open]) > :not(summary)'))
            .map((element) => element.outerHTML),
        );
      expect(expected.length).toBeGreaterThan(1);

      for (const html of expected) {
        await page.keyboard.press('Tab');
        const focused = await page.evaluate(() => {
          const element = document.activeElement!;
          const { outlineStyle, outlineWidth } = getComputedStyle(element);
          const { top, bottom, left, right } = element.getBoundingClientRect();
          return {
            html: element.outerHTML,
            outlined: outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2,
            onScreen: bottom > 0 && right > 0 && top < innerHeight && left < innerWidth,
          };
        });
        expect(focused).toEqual({ html, outlined: true, onScreen: true });
      }
    });

    test('has the same text and links with JavaScript off', async ({ page, browser, baseURL }) => {
      const read = async (from: Page) => {
        await from.goto(`${baseURL}${path}`);
        return {
          text: await from.locator('body').innerText(),
          links: await from
            .locator('a')
            .evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
        };
      };
      const withScript = await read(page);
      const context = await browser.newContext({ javaScriptEnabled: false });
      const withoutScript = await read(await context.newPage());
      await context.close();

      expect(withoutScript.text).toMatch(/\S/);
      expect(withoutScript).toEqual(withScript);
    });

    test('prints its words without the parts for using the page', async ({ page }) => {
      await page.goto(path);
      const words = await main(page).locator('h1, h2, h3, li, p').allInnerTexts();
      const controls = 'nav, .back';
      const left = await main(page).locator(controls).locator('a').allInnerTexts();

      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('link', { name: 'Skip to the content' })).toBeHidden();
      for (const control of await main(page).locator(controls).all()) {
        await expect(control).toBeHidden();
      }
      const printed = await main(page).innerText();
      for (const text of words.filter((text) => !left.includes(text.trim()))) {
        for (const line of text.split('\n')) expect(printed).toContain(line.trim());
      }
      // Paper can't be clicked, so the links at the bottom show their addresses.
      for (const link of await page.getByRole('contentinfo').getByRole('link').all()) {
        const address = await link.evaluate((a) => getComputedStyle(a, '::after').content);
        expect(address).toContain((await link.getAttribute('href'))!);
      }
    });
  });
}
