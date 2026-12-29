import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

const views = [
  { path: '/changelog/', filter: 'Everything', heading: 'Changelog' },
  { path: '/work/', filter: 'Work', heading: 'Work' },
  { path: '/beyond-work/', filter: 'Beyond work', heading: 'Year by year' },
];
// This one has an opening of its own, which beyond-work.spec.ts checks.
const withOpening = views.filter(({ path }) => path !== '/beyond-work/');

// Counted from the content file, so adding or rewording an entry can't break a test.
const content = readFileSync('src/content/changelog.yaml', 'utf8');
const written = (kind: string) =>
  [...content.matchAll(new RegExp(`^\\s+- kind: ${kind}\\s*$`, 'gm'))].length;

// The changelog page folds every period that started before this year.
const openFrom = 2023;
/** The names of the periods that have this kind of entry, newest first. */
const titles = (kind: string, isShown: (year: number) => boolean) =>
  content
    .split(/^(?=\d{4}:)/m)
    .filter((period) => new RegExp(`^\\s+- kind: ${kind}\\s*$`, 'm').test(period))
    .map((period) => ({
      year: Number(period.slice(0, 4)),
      title: period.match(/^  title: "?(.+?)"?\s*$/m)![1],
    }))
    .filter(({ year }) => isShown(year))
    .sort((a, b) => b.year - a.year)
    .map(({ title }) => title);

const main = (page: Page) => page.getByRole('main');
const filter = (page: Page) => page.getByRole('navigation', { name: 'Which entries to show' });
const periods = (page: Page) => main(page).locator('.period');
const halves = (page: Page) => main(page).locator('section.half');
const folded = (page: Page) => main(page).locator('details.period');
/** How changes get made now, and Known issues. */
const notes = (page: Page) => main(page).locator('details.note');
const isPhone = (page: Page) => page.viewportSize()!.width < 560;

/** The words in the page itself, so it also reads what's folded. */
const words = async (from: Locator) =>
  (await from.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim());

async function entriesAt(page: Page, path: string): Promise<string[]> {
  await page.goto(path);
  return words(periods(page).locator('li'));
}

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('each address shows only its own entries', async ({ page }) => {
    const all = await entriesAt(page, '/changelog/');
    const work = await entriesAt(page, '/work/');
    const beyondWork = await entriesAt(page, '/beyond-work/');

    expect(written('work')).toBeGreaterThan(0);
    expect(written('life')).toBeGreaterThan(0);
    expect(work).toHaveLength(written('work'));
    expect(beyondWork).toHaveLength(written('life'));
    expect([...work, ...beyondWork].sort()).toEqual(all.sort());
  });

  test('the changelog page shows work first, then the rest, each like its own page', async ({ page }) => {
    const read = async (from: Locator) => ({
      years: await words(from.locator('.period :is(h3, h4)')),
      entries: await words(from.locator('.period li')),
    });
    await page.goto('/work/');
    const work = await read(main(page));
    await page.goto('/beyond-work/');
    const beyondWork = await read(main(page));

    await page.goto('/changelog/');
    await expect(halves(page)).toHaveCount(2);
    await expect(main(page).getByRole('heading', { level: 3 })).toHaveText(['Work', 'Beyond work']);
    await expect(halves(page).first().getByRole('heading').first()).toHaveText('Work');
    await expect(halves(page).last().getByRole('heading').first()).toHaveText('Beyond work');
    expect(await read(halves(page).first())).toEqual(work);
    expect(await read(halves(page).last())).toEqual(beyondWork);
    // Nothing is left outside the two halves, and no year is repeated inside one.
    await expect(periods(page)).toHaveCount(work.years.length + beyondWork.years.length);
    for (const { years } of [work, beyondWork]) expect(new Set(years).size).toBe(years.length);
  });

  test('job titles show only beside work', async ({ page }) => {
    await page.goto('/work/');
    const roles = await words(periods(page).locator('small'));
    expect(roles).not.toEqual([]);
    await page.goto('/beyond-work/');
    await expect(periods(page)).not.toHaveCount(0);
    await expect(periods(page).locator('small')).toHaveCount(0);
    await page.goto('/changelog/');
    await expect(halves(page).first().locator('small')).toHaveText(roles);
    await expect(halves(page).last().locator('small')).toHaveCount(0);
  });

  test('on paper, each half keeps its heading with its first year', async ({ page }) => {
    await page.goto('/changelog/');
    await page.emulateMedia({ media: 'print' });
    const headings = main(page).getByRole('heading', { level: 3 });
    await expect(headings).toHaveText(['Work', 'Beyond work']);
    for (const heading of await headings.all()) await expect(heading).toHaveCSS('break-after', 'avoid');
    for (const year of await periods(page).getByRole('heading').all()) {
      await expect(year).toBeVisible();
      // Otherwise every year is tied to the next, and page one is left nearly empty.
      await expect(year).toHaveCSS('break-after', 'auto');
    }
  });

  test('older years start folded on the changelog page, and nowhere else', async ({ page }) => {
    await page.goto('/changelog/');
    for (const [kind, half] of [
      ['work', halves(page).first()],
      ['life', halves(page).last()],
    ] as const) {
      const older = titles(kind, (year) => year < openFrom);
      const recent = titles(kind, (year) => year >= openFrom);
      expect(older).not.toEqual([]);
      expect(recent).not.toEqual([]);
      await expect(half.locator('details.period summary')).toContainText(older);
      await expect(half.locator('.period:not(details) :is(h3, h4)')).toContainText(recent);
    }
    for (const period of await folded(page).all()) {
      await expect(period).not.toHaveAttribute('open');
      await expect(period.getByRole('heading')).toBeVisible();
      for (const entry of await period.locator('li').all()) await expect(entry).toBeHidden();
    }
    for (const entry of await main(page).locator('.period:not(details) li').all()) {
      await expect(entry).toBeVisible();
    }

    for (const path of ['/work/', '/beyond-work/']) {
      await page.goto(path);
      await expect(folded(page)).toHaveCount(0);
      for (const entry of await periods(page).locator('li').all()) await expect(entry).toBeVisible();
    }
  });

  test('a folded year has its job title and a sign, on lines that fit', async ({ page }) => {
    await page.goto('/changelog/');
    const rows = folded(page).locator('summary');
    await expect(rows).not.toHaveCount(0);
    expect(await words(halves(page).first().locator('summary small'))).toHaveLength(
      titles('work', (year) => year < openFrom).length,
    );
    for (const row of await rows.all()) {
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const { sign, spare, lines } = await row.evaluate((summary) => {
        const { paddingTop, paddingBottom } = getComputedStyle(summary);
        const heading = summary.querySelector('h3, h4')!.getBoundingClientRect().height;
        return {
          sign: getComputedStyle(summary.querySelector('small, h3, h4:not(:has(small))')!, '::after')
            .content,
          // Any more than this means the sign has gone onto a line of its own.
          lines: heading / parseFloat(getComputedStyle(summary).lineHeight),
          spare: summary.clientHeight - heading - parseFloat(paddingTop) - parseFloat(paddingBottom),
        };
      });
      // It comes right after the last word, and a space that can't break keeps it there.
      expect(sign).toMatch(/^"\u00a0+\+"/);
      expect(Math.abs(spare)).toBeLessThan(2);
      // A phone has room for two at most, and a computer needs only one.
      expect(Math.round(lines)).toBeLessThanOrEqual(page.viewportSize()!.width < 1000 ? 2 : 1);
    }
  });

  test('a folded year opens and closes by click and by keyboard', async ({ page }) => {
    await page.goto('/changelog/');
    await expect(folded(page)).not.toHaveCount(0);
    for (const period of await folded(page).all()) {
      const entries = period.locator('li');
      const row = period.locator('summary');
      const isOpen = async (open: boolean) => {
        for (const entry of await entries.all()) await expect(entry).toBeVisible({ visible: open });
      };
      await row.click();
      await isOpen(true);
      // The entries line up with those of the years that aren't folded.
      const { x } = (await entries.first().boundingBox())!;
      expect(x).toBeCloseTo((await main(page).locator('section.period li').first().boundingBox())!.x);
      await row.click();
      await isOpen(false);
      for (const key of ['Enter', 'Space']) {
        await row.focus();
        await page.keyboard.press(key);
        await isOpen(true);
        await page.keyboard.press(key);
        await isOpen(false);
      }
    }
  });

  test('a link inside a folded year can be reached with Tab once it is open', async ({ page }) => {
    await page.goto('/changelog/');
    const period = folded(page).filter({ has: page.locator('li a') }).first();
    await period.locator('summary').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(period.locator('li a').first()).toBeFocused();
  });

  test('every entry is on the changelog page once, and all of them print', async ({ page }) => {
    const all = await entriesAt(page, '/changelog/');
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(written('work') + written('life'));

    await page.emulateMedia({ media: 'print' });
    for (const entry of await periods(page).locator('li').all()) await expect(entry).toBeVisible();
    // On paper, a folded year looks like the others, with nothing to press.
    for (const row of await folded(page).locator('summary').all()) {
      const signs = await row.evaluate((summary) =>
        [summary, ...summary.querySelectorAll('*')].map((e) => getComputedStyle(e, '::after').content),
      );
      expect(new Set(signs)).toEqual(new Set(['none']));
    }
    const columns = await periods(page)
      .locator('ul')
      .evaluateAll((lists) => lists.map((list) => Math.round(list.getBoundingClientRect().left)));
    expect(new Set(columns).size).toBe(1);
  });

  for (const { path, heading } of withOpening) {
    test(`${path} says what a changelog is, without the whole opening`, async ({ page }) => {
      await page.goto('/');
      const opening = await main(page).locator('.hero p').first().innerText();
      const about = await page.locator('#changelog p').first().innerText();
      await page.goto(path);
      await expect(main(page).locator('h1 + p')).toHaveText(about);
      await expect(main(page)).not.toContainText(opening);
    });

    test(`${path} starts with Aakarsh and what it shows`, async ({ page }) => {
      await page.goto(path);
      await expect(main(page).getByRole('heading').first()).toHaveText('Aakarsh Singh');
      await expect(main(page).getByRole('heading', { level: 2 })).toHaveText([
        'How changes get made now',
        'Known issues',
        ...(path === '/work/' ? ['Deep dives'] : []),
        heading,
      ]);
    });

    test(`${path} has both notes between the opening and the years, open only where there's room`, async ({
      page,
    }) => {
      await page.goto(path);
      const box = async (from: Locator) => (await from.boundingBox())!;
      await expect(notes(page)).toHaveCount(2);
      const [first, second] = [await box(notes(page).first()), await box(notes(page).last())];
      const opening = await box(main(page).locator('h1 ~ p').last());
      const years = await box(periods(page).first());
      for (const { y, height } of [first, second]) {
        expect(y).toBeGreaterThanOrEqual(opening.y + opening.height);
        expect(y + height).toBeLessThan(years.y);
      }

      for (const note of await notes(page).all()) {
        const row = note.locator('summary');
        const inside = note.locator('p, li');
        await expect(note.getByRole('heading', { level: 2 })).toBeVisible();
        await expect(inside).not.toHaveCount(0);
        for (const text of await inside.all()) {
          await expect(text).toBeVisible({ visible: !isPhone(page) });
          // Once in the page, however it's shown.
          const [said] = await words(text);
          const everything = (await words(main(page)))[0];
          expect(everything.split(said)).toHaveLength(2);
        }
        // Where the note can't be closed, there's nothing to press, or for Tab to stop at.
        await row.focus();
        if (isPhone(page)) await expect(row).toBeFocused();
        else await expect(row).not.toBeFocused();
      }
      if (isPhone(page)) {
        expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
        // Two screens at most before the first year.
        expect(years.y).toBeLessThan(page.viewportSize()!.height * 2);
      } else {
        expect(second.y).toBe(first.y);
        expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
      }
    });

    test(`${path} prints both notes open, after the entries`, async ({ page }) => {
      await page.goto(path);
      await page.emulateMedia({ media: 'print' });
      await expect(notes(page)).toHaveCount(2);
      let end = (await periods(page).last().boundingBox())!;
      for (const note of await notes(page).all()) {
        await expect(note).not.toHaveAttribute('open');
        for (const text of await note.locator('h2, p, li').all()) await expect(text).toBeVisible();
        const signs = await note
          .locator('summary, summary *')
          .evaluateAll((all) => all.map((element) => getComputedStyle(element, '::after').content));
        expect(new Set(signs)).toEqual(new Set(['none']));
        const box = (await note.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(end.y + end.height);
        end = box;
      }
      const links = (await page.getByRole('contentinfo').boundingBox())!;
      expect(links.y).toBeGreaterThanOrEqual(end.y + end.height);
    });

  }

  for (const { path, filter: current } of views) {
    test(`${path} has no empty periods`, async ({ page }) => {
      await page.goto(path);
      for (const period of await periods(page).all()) {
        await expect(period.locator('li')).not.toHaveCount(0);
      }
    });

    test(`${path} marks ${current} as the current filter`, async ({ page }) => {
      await page.goto(path);
      await expect(filter(page).getByRole('link')).toHaveText(views.map((view) => view.filter));
      await expect(filter(page).locator('[aria-current="page"]')).toHaveText([current]);
    });
  }

  test('on a phone, each note opens and closes by tap and by keyboard', async ({ page }) => {
    test.skip(!isPhone(page), 'A wide screen has them open all the time.');
    await page.goto('/work/');
    await expect(notes(page)).toHaveCount(2);
    for (const note of await notes(page).all()) {
      const row = note.locator('summary');
      const inside = note.locator('p, li');
      const isOpen = async (open: boolean) => {
        for (const text of await inside.all()) await expect(text).toBeVisible({ visible: open });
        const sign = await row
          .locator('h2')
          .evaluate((heading) => getComputedStyle(heading, '::after').content);
        expect(sign).toContain(open ? '\u2212' : '+');
      };
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await isOpen(false);
      await row.tap();
      await isOpen(true);
      await row.tap();
      await isOpen(false);
      for (const key of ['Enter', 'Space']) {
        await row.focus();
        await page.keyboard.press(key);
        await isOpen(true);
        await page.keyboard.press(key);
        await isOpen(false);
      }
    }
  });

  test('only the work page says that it prints as a résumé, and not on paper', async ({ page }) => {
    const note = main(page).getByText('If you print this page, it comes out as a résumé.', { exact: true });
    for (const { path } of views) {
      await page.goto(path);
      await expect(note).toHaveCount(path === '/work/' ? 1 : 0);
    }
    await page.goto('/work/');
    await expect(note).toBeVisible();
    await expect(main(page).locator('h1 + p + p')).toHaveText(await note.innerText());
    await page.emulateMedia({ media: 'print' });
    await expect(note).toBeHidden();
  });

  test('each kind of change has the colour it has on the home page, and none on paper', async ({ page }) => {
    const colours = async (label: string) =>
      main(page)
        .locator('.label')
        .getByText(label, { exact: true })
        .evaluateAll((all) => [...new Set(all.map((element) => getComputedStyle(element).color))]);
    await page.goto('/');
    const home: Record<string, string[]> = {};
    for (const label of ['Added', 'Changed', 'Fixed', 'Removed']) home[label] = await colours(label);
    expect(new Set(Object.values(home).flat()).size).toBe(4);

    for (const path of ['/changelog/', '/work/', '/beyond-work/', '/projects/qui7/']) {
      await page.emulateMedia({ media: 'screen' });
      await page.goto(path);
      for (const [label, colour] of Object.entries(home)) {
        const found = await colours(label);
        if (found.length) expect(found, `${label} on ${path}`).toEqual(colour);
      }
      await page.emulateMedia({ media: 'print' });
      const onPaper = await main(page)
        .locator('.label')
        .evaluateAll((all) => [...new Set(all.map((element) => getComputedStyle(element).color))]);
      expect(onPaper, `${path} on paper`).toHaveLength(1);
    }
  });

  test('the filter changes the address', async ({ page }) => {
    await page.goto('/changelog/');
    for (const { path, filter: name } of [...views].reverse()) {
      await filter(page).getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(path);
    }
  });
});

for (const { path } of views) {
  test(`${path} asks nobody else for anything, and uses its own font`, async ({ page, baseURL }) => {
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      const { protocol, origin } = new URL(request.url());
      if (protocol !== 'data:' && origin !== baseURL) elsewhere.push(request.url());
    });
    await page.goto(path, { waitUntil: 'networkidle' });

    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((font) => font.status === 'loaded').map((f) => f.family);
    });
    expect(fonts.join()).toContain('Source Serif 4');
    expect(elsewhere).toEqual([]);
    await expect(page.locator('script')).toHaveCount(0);
  });

  test(`${path} is described, and hidden from search engines`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(/Aakarsh Singh/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
    // The tests run on a build made outside production.
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  });

  test(`${path} fits the screen, also with larger text`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    const measure = () =>
      page.evaluate(() => ({
        screen: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
        text: Number.parseFloat(getComputedStyle(document.body).fontSize),
      }));
    const normal = await measure();
    expect(normal.content).toBeLessThanOrEqual(normal.screen);

    // What the page inherits when a visitor doubles the browser's text size.
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    const doubled = await measure();
    expect(doubled.text).toBeCloseTo(normal.text * 2);
    expect(doubled.content).toBeLessThanOrEqual(doubled.screen);
  });
}

test('every page is as wide as the landing page, with shorter lines of text', async ({ page }) => {
  const edges = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => {
        const { left, right } = element.getBoundingClientRect();
        return [left, right].map(Math.round);
      });
  await page.goto('/');
  const landing = await edges('main .inner');
  for (const path of [...views.map((view) => view.path), '/projects/qui7/', '/no-such-page/']) {
    await page.goto(path);
    for (const part of ['nav.inner', 'main.inner', 'footer.inner']) {
      expect(await edges(part), `${part} on ${path}`).toEqual(landing);
    }
    const longest = await main(page)
      .locator('p, li > :last-child, figcaption')
      .evaluateAll((all) =>
        Math.max(
          ...all.map((text) => text.clientWidth / parseFloat(getComputedStyle(text).fontSize)),
        ),
      );
    expect(longest).toBeLessThanOrEqual(42);
  }
});

test('the first Tab offers a way past the top of the page', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to the content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(main(page)).toBeFocused();
});

test('footer links are easy to tap', async ({ page }) => {
  await page.goto('/');
  const links = page.getByRole('contentinfo').getByRole('link');
  await expect(links).not.toHaveCount(0);
  for (const link of await links.all()) {
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
});

test('on the changelog pages it goes past the filter, to the entries', async ({ page }) => {
  for (const { path } of withOpening) {
    await page.goto(path);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    const first = halves(page).first();
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport();
    await page.keyboard.press('Tab');
    await expect(periods(page).first().getByRole('link').first()).toBeFocused();
  }
});
