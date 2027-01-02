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

// Said after a link to another site, for people who can't see that it left this one.
const newTab = 'opens in a new tab';
const withoutNewTab = (text: string) => text.replaceAll(newTab, '').trim();

/** The value of a tag that apps read to show a preview of a link. */
const preview = (page: Page, property: string) =>
  page.locator(`meta[property="${property}"]`).getAttribute('content', { timeout: 5000 });

test('the build has the pages these tests are for', () => {
  expect(paths).toEqual(
    expect.arrayContaining([
      '/',
      '/beyond-work/',
      '/changelog/',
      '/no-such-page/',
      '/projects/',
      '/projects/qui7/',
      '/work/',
    ]),
  );
});

test('an unknown address says so, and links to the home page', async ({ page }) => {
  for (const path of ['/no-such-page/', '/projects/no-such-project/', '/no-such-file.html']) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle('Page not found | Aakarsh Singh');
  }
  await main(page).getByRole('link').click();
  await expect(page).toHaveURL('/');
});

test('a name in the links at the bottom never means two places', async ({ page }) => {
  await page.goto('/');
  const links = await page.getByRole('contentinfo').getByRole('link').allInnerTexts();
  const bottom = links.map(withoutNewTab);
  expect(bottom).toContain('LinkedIn');
  const projects = await page.locator('#projects h3').allInnerTexts();
  expect(bottom.filter((name) => projects.includes(name))).toEqual([]);
});

test("each project, the skills page and the blueprint have their own share image, a talk has its project's, and the other pages have one between them", async ({
  page,
}) => {
  const images: Record<string, string | null> = {};
  for (const path of paths) {
    await page.goto(path);
    images[path] = await preview(page, 'og:image');
  }
  const own = paths.filter((path) => /^\/projects\/./.test(path) || ['/skills/', '/blueprint/'].includes(path));
  expect(new Set(own.map((path) => images[path])).size).toBe(own.length);
  for (const path of own) expect(images[path]).not.toBe(images['/']);
  const talks = paths.filter((path) => path.startsWith('/talks/'));
  for (const path of talks) expect(images[path]).toBe(images[path.replace('/talks/', '/projects/')]);
  for (const path of paths.filter((path) => !own.includes(path) && !talks.includes(path))) {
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

    test('names its one main address', async ({ page }) => {
      await page.goto(path);
      const canonical = page.locator('link[rel="canonical"]');
      // There's no page at an address that doesn't exist.
      if (path === '/no-such-page/') return expect(canonical).toHaveCount(0);
      expect(path).toMatch(/\/$/);
      await expect(canonical).toHaveCount(1);
      await expect(canonical).toHaveAttribute('href', `https://me.aakarsh.app${path}`);
    });

    test('opens other sites in a new tab and says so, and its own pages in the same one', async ({
      page,
      baseURL,
    }) => {
      await page.goto(path);
      // A hidden one is a second way to the link beside it. lab.spec.ts checks those.
      const links = await page.locator('a:not([aria-hidden=true])').evaluateAll((all) =>
        (all as HTMLAnchorElement[]).map((link) => {
          const words = link.querySelector('.new-tab')?.getBoundingClientRect();
          const url = new URL(link.href);
          return {
            origin: url.origin,
            protocol: url.protocol,
            target: link.getAttribute('target'),
            rel: link.getAttribute('rel'),
            text: link.textContent!.replace(/\s+/g, ' ').trim(),
            isHidden: words && words.width <= 1 && words.height <= 1,
            icons: link.querySelectorAll('.icon').length,
          };
        }),
      );
      const own = links.filter(({ origin }) => origin === baseURL);
      const mail = links.filter(({ protocol }) => protocol === 'mailto:');
      const others = links.filter(({ origin, protocol }) => origin !== baseURL && protocol !== 'mailto:');
      expect(own).not.toEqual([]);
      expect(mail).not.toEqual([]);
      expect(others).not.toEqual([]);
      for (const { target, text } of own) {
        expect(target, text).toBeNull();
        expect(text).not.toContain(newTab);
      }
      for (const { target, rel, text, icons } of mail) {
        expect({ target, rel, icons }, text).toEqual({ target: null, rel: null, icons: 1 });
        expect(text).not.toContain(newTab);
      }
      for (const { target, rel, text, isHidden, icons } of others) {
        expect({ target, rel, isHidden, icons }, text).toEqual({
          target: '_blank',
          rel: 'noopener',
          isHidden: true,
          icons: 1,
        });
        expect(text).toMatch(new RegExp(`\\S ${newTab}$`));
      }
      // They're part of what a screen reader says for the link.
      const bottom = page.getByRole('contentinfo');
      await expect(bottom.getByRole('link', { name: `LinkedIn ${newTab}`, exact: true })).toBeVisible();
      await expect(bottom.getByRole('link', { name: 'Email', exact: true })).toHaveAttribute(
        'href',
        'mailto:hello@aakarsh.app',
      );

      await page.emulateMedia({ media: 'print' });
      expect(await page.locator('body').innerText()).not.toContain(newTab);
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
        .locator('a[href]:not([tabindex="-1"]), button, input, select, textarea, summary')
        // Tab skips what's folded, and a row that can't be pressed. changelog.spec.ts opens them.
        .evaluateAll((elements) =>
          elements
            .filter((element) => element.checkVisibility({ visibilityProperty: true }))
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

    test('keeps its height while its pictures load', async ({ page }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\.(webp|png|jpg|svg)$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      // The styles can arrive after the page's own words.
      await page.waitForFunction(() =>
        [...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].every(({ sheet }) => sheet),
      );
      const height = () =>
        page.evaluate(async () => {
          await document.fonts.ready;
          return document.documentElement.scrollHeight;
        });
      const before = await height();
      release();
      await page.evaluate(async () => {
        for (const img of document.images) img.loading = 'eager';
        // A picture inside something folded or hidden never has to load.
        const shown = [...document.images].filter((img) => img.checkVisibility());
        await Promise.all(shown.map((img) => img.decode()));
      });
      // The smaller copies of a picture are rounded to whole pixels.
      expect(Math.abs((await height()) - before)).toBeLessThanOrEqual(1);
    });

    test('has the same text and links with JavaScript off', async ({ page, browser, baseURL }) => {
      // With a script, a talk shows one slide at a time, so its slides are read whether
      // they show or not. slides.spec.ts checks that they all show without one.
      const isTalk = path.startsWith('/talks/');
      // The blueprint shows one plan and its drawing in place of the rest of its story.
      const isBlueprint = path === '/blueprint/';
      // The lab has its list of projects in a window, and below the room without one.
      const isLab = path === '/lab/';
      // Cluesday's demo says that it needs a script, in place of the quizmaster's side.
      const isCluesday = path === '/lab/cluesday/';
      const parts = isTalk
        ? '.slide'
        : isBlueprint || isLab
          ? 'main :is(h1, h2, p)'
          : isCluesday
            ? 'main :is(h1, h2, p, th, td)'
            : undefined;
      const read = async (from: Page) => {
        await from.goto(`${baseURL}${path}`);
        return {
          text: parts
            ? (await from.locator(`body > header, ${parts}, body > footer`).allTextContents()).join('\n')
            : await from.locator('body').innerText(),
          slides: await from.locator('.slide').evaluateAll((slides) => slides.map(({ id }) => id)),
          links: await from
            .locator('a')
            .evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
        };
      };
      const withScript = await read(page);
      const context = await browser.newContext({ javaScriptEnabled: false });
      const plain = await context.newPage();
      const withoutScript = await read(plain);
      if (isBlueprint) {
        const story = await plain.locator(parts!).all();
        expect(story.length).toBeGreaterThan(10);
        for (const part of story) await expect(part).toBeVisible();
      }
      if (isLab) {
        const projects = await plain.locator('.about :is(h2, p)').all();
        expect(projects).toHaveLength(10);
        for (const part of projects) await expect(part).toBeVisible();
      }
      if (isCluesday) {
        await expect(plain.getByText('This demo needs JavaScript.')).toBeVisible();
        await expect(plain.getByRole('table')).toBeVisible();
      }
      await context.close();

      expect(withoutScript.text).toMatch(/\S/);
      expect(withoutScript.slides.length > 0).toBe(isTalk);
      expect(withoutScript).toEqual(withScript);
    });

    test('prints its words without the parts for using the page', async ({ page }) => {
      await page.goto(path);
      // On the home page, a whole section is only for the screen.
      const words = await main(page)
        .locator(':is(h1, h2, h3, li, p):not(.on-screen *)')
        .allInnerTexts();
      const controls = 'nav, .back, .on-screen';
      const left = await main(page)
        .locator('nav a, .back a, .on-screen')
        .allInnerTexts();

      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('link', { name: 'Skip to the content' })).toBeHidden();
      for (const control of await main(page).locator(controls).all()) {
        await expect(control).toBeHidden();
      }
      const printed = await main(page).innerText();
      for (const text of words.filter((text) => !left.includes(text.trim()))) {
        // The hidden words after a link are only for a screen reader.
        for (const line of text.split(newTab).join('\n').split('\n')) {
          expect(printed).toContain(line.trim());
        }
      }
      // Paper can't be clicked, so the links at the bottom show their addresses.
      for (const link of await page.getByRole('contentinfo').getByRole('link').all()) {
        const address = await link.evaluate((a) => getComputedStyle(a, '::after').content);
        // The email address is shown without what a browser needs in front of it.
        expect(address).toBe(JSON.stringify((await link.getAttribute('href'))!.replace('mailto:', '')));
      }
    });
  });
}

test('robots.txt keeps out the bots that train AI, and no search engine or link preview', async ({ request }) => {
  const lines = (await (await request.get('/robots.txt')).text()).split('\n').filter((line) => !line.startsWith('#'));
  const groups = lines.join('\n').trim().split(/\n\n+/);
  const refused = groups
    .filter((group) => /^Disallow: \/$/m.test(group))
    .flatMap((group) => [...group.matchAll(/^User-agent: (.+)$/gm)].map((match) => match[1]));
  expect(refused.toSorted()).toEqual([
    'Amazonbot',
    'Applebot-Extended',
    'CCBot',
    'ClaudeBot',
    'GPTBot',
    'Google-Extended',
    'meta-externalagent',
  ]);
  // Everyone else, such as Googlebot, Bingbot and LinkedInBot.
  expect(groups[0]).toBe('User-agent: *\nAllow: /');
});
