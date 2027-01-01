import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

const folder = 'src/content/projects';

// Read from the content files, so rewording a page can't break a test.
const projects = readdirSync(folder).map((file) => {
  const content = readFileSync(`${folder}/${file}`, 'utf8').replaceAll('\r\n', '\n');
  const summary = content.split(/^summary:\n/m)[1]?.split(/^\w/m)[0] ?? '';
  const values = (field: string) =>
    [...summary.matchAll(new RegExp(`^[ -]+${field}: (.+)$`, 'gm'))].map((match) => match[1]);
  return {
    path: `/projects/${file.replace(/\.md$/, '')}/`,
    name: content.match(/^name: (.+?)\s*$/m)![1],
    changes: [...content.matchAll(/^\s+- label: (Added|Changed|Fixed|Removed)$/gm)].length,
    hasDrawing: /^  drawing:$/m.test(content),
    // What only the page with every project shows.
    audience: values('audience')[0],
    broke: values('broke')[0],
    links: values('label').map((label, at) => ({ label, href: values('href')[at] })),
  };
});
const withPictures = projects.filter(({ hasDrawing }) => !hasDrawing);

const main = (page: Page) => page.getByRole('main');

/** Whether a link stays on this site, so it opens in the same tab. */
const staysHere = (href: string) => href.startsWith('/');
/** How paper shows where a link goes. */
const printed = (href: string) =>
  staysHere(href) ? `me.aakarsh.app${href}` : href.replace('https://', '');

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

  test('starts with its own opening, and has its own description', async ({ page }) => {
    const description = page.locator('meta[name="description"]');
    await page.goto('/work/');
    const general = (await description.getAttribute('content'))!;
    await page.goto('/projects/');
    const opening = main(page).locator('h1 + p');
    await expect(opening).toHaveText(/^These are things I've built, mostly for friends and family\./);
    expect((await opening.boundingBox())!.y).toBeLessThan(
      (await main(page).getByRole('list').first().boundingBox())!.y,
    );
    await expect(description).toHaveAttribute('content', /^Things I've built, .+ a family tree/);
    await expect(description).not.toHaveAttribute('content', general);
  });

  test("says who each project is for and what broke, and has its links, which the home page doesn't", async ({
    page,
  }) => {
    for (const { path, audience, broke, links } of projects) {
      await page.goto('/projects/');
      const project = main(page).locator('li').filter({ has: page.locator(`a[href="${path}"]`) });
      await expect(project.locator('dt')).toHaveText(["Who it's for", 'What broke']);
      await expect(project.locator('dd')).toHaveText([audience, broke]);

      expect(links.at(-1)!.label).toBe('Code');
      const shown = project.locator('.links').getByRole('link');
      await expect(shown).toHaveText(
        links.map(({ label, href }) => (staysHere(href) ? label : `${label} opens in a new tab`)),
      );
      for (const [at, { label, href }] of links.entries()) {
        const link = shown.nth(at);
        await expect(link).toHaveAttribute('href', href);
        await link.scrollIntoViewIfNeeded();
        const box = (await link.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        if (label.includes(' ')) {
          const gap = await link.evaluate((element) => {
            const span = element.querySelector('span');
            const text = element.firstChild;
            if (!span || text?.nodeType !== Node.TEXT_NODE) return 0;
            const trimmed = (text.textContent ?? '').trimEnd();
            if (!trimmed.length) return 0;
            const range = document.createRange();
            range.setStart(text, 0);
            range.setEnd(text, trimmed.length);
            const prefix = [...range.getClientRects()].at(-1);
            const suffix = span.getBoundingClientRect();
            if (!prefix) return 0;
            return Math.abs(prefix.top - suffix.top) < prefix.height / 2
              ? suffix.left - prefix.right
              : 4;
          });
          expect(gap, `${label} lost its space before the last word`).toBeGreaterThan(1);
        }
        // The rest of a project leads to its page, but a tap here has to reach this link.
        const reached = await link.evaluate((element) => {
          const { left, top, width, height } = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
        });
        expect(reached, `${href} is covered`).toBe(true);
      }

      // Each address is on the site already, on the project's page or in its changelog entry.
      const known: (string | null)[] = [];
      for (const place of [path, '/changelog/']) {
        await page.goto(place);
        known.push(
          ...(await main(page)
            .locator('a')
            .evaluateAll((all) => all.map((link) => link.getAttribute('href')))),
        );
      }
      expect(known).toEqual(expect.arrayContaining(links.map(({ href }) => href)));
    }

    await page.goto('/');
    await expect(page.locator('#projects dt')).toHaveCount(0);
    await expect(page.locator('#projects .links')).toHaveCount(0);
  });

  test("Architect-Typist's slides open in the same tab", async ({ page }) => {
    await page.goto('/projects/');
    await main(page).getByRole('link', { name: 'Slides', exact: true }).click();
    await expect(page).toHaveURL('/talks/architect-typist/');
  });

  test('on paper, each link has its address', async ({ page }) => {
    await page.goto('/projects/');
    await page.emulateMedia({ media: 'print' });
    const shown = await main(page)
      .locator('.links li')
      .evaluateAll((all) => all.map((link) => getComputedStyle(link, '::after').content));
    const addresses = projects.flatMap(({ links }) => links.map(({ href }) => href));
    expect(addresses).not.toEqual([]);
    expect(shown).toHaveLength(addresses.length);
    expect(shown.toSorted()).toEqual(addresses.map((href) => `" ${printed(href)}"`).toSorted());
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

test('with room, the text of a project lines up with its changelog', async ({ page }) => {
  const left = async (selector: string) =>
    Math.round((await main(page).locator(selector).first().boundingBox())!.x);
  for (const { path } of projects) {
    for (const width of [768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      expect(await left('.part p'), `${path} at ${width}`).toBe(await left('.log .label'));
      expect(await left('.part h2')).toBe(await left('.log h3'));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await left('.part p'), `${path} on a phone`).toBe(await left('.part h2'));
  }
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
  for (const { path } of withPictures) {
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

test("Architect-Typist's page has the drawing from the home page, with its own caption", async ({ page }) => {
  const read = async (from: Locator) => {
    const drawing = from.locator('svg[role="img"]').filter({ visible: true });
    await expect(drawing).toHaveCount(1);
    return {
      described: await drawing.getAttribute('aria-label'),
      words: await drawing.locator('text').allTextContents(),
    };
  };
  await page.goto('/');
  const home = await read(page.locator('#projects'));
  await page.goto('/projects/architect-typist/');
  const figure = main(page).locator('figure');
  expect(await read(figure)).toEqual(home);
  expect(home.described).toMatch(/\S/);
  await expect(figure.locator('img')).toHaveCount(0);
  await expect(figure.locator('figcaption')).toHaveText(
    'This is the order I work in. The coding agent asks questions and makes suggestions in the first three steps, and I decide what we build.',
  );
  // Big enough to read.
  for (const word of await figure.locator('text').filter({ visible: true }).all()) {
    expect((await word.boundingBox())!.height).toBeGreaterThanOrEqual(16);
  }
});

test("Architect-Typist's page links to its slides near the top, and shows their address on paper", async ({
  page,
}) => {
  await page.goto('/projects/architect-typist/');
  const link = main(page).locator('.opening p a[href="/talks/architect-typist/"]');
  await expect(link).toHaveText('slides');
  const after = () => link.evaluate((element) => getComputedStyle(element, '::after').content);
  expect(await after()).toBe('none');
  await page.emulateMedia({ media: 'print' });
  // Its two halves are put together from the site's address and the link's own.
  expect((await after()).replaceAll('" "', '')).toContain('me.aakarsh.app/talks/architect-typist/');
  await page.emulateMedia({ media: null });
  await link.click();
  await expect(page).toHaveURL('/talks/architect-typist/');
});

for (const { path, name, changes, hasDrawing } of projects) {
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
        test.skip(hasDrawing, 'A drawing is as sharp at any size, so it has nothing to open.');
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
