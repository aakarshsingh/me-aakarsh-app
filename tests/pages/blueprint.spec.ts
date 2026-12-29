import { readdirSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Read from the content file, so changing a word can't break a test.
const words = readFileSync('src/content/blueprint.yaml', 'utf8');
const values = (field: string) =>
  [...words.matchAll(new RegExp(`^[ -]+${field}: (.+?)\\s*$`, 'gm'))].map((match) => match[1]);
const plain = (text: string) => text.replace(/^"|"$/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
const [title] = values('title');
const headings = values('heading');
const paragraphs = [...words.matchAll(/^ +- (?!heading:)(.+?)\s*$/gm)].map((match) => plain(match[1]));

// Read from the build, so a new page is checked without being added here.
const paths = readdirSync('dist', { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.html'))
  .map((file) => (file === '404.html' ? '/no-such-page/' : `/${file.replace(/index\.html$/, '')}`));

const main = (page: Page) => page.getByRole('main');
const wayIn = (page: Page) => page.locator('#how-i-work').getByRole('link', { name: 'floor plans' });

const drawing = (page: Page) => page.locator('canvas');
const button = (page: Page, name: string) => main(page).getByRole('button', { name: values(name)[0] });
/** What's on the drawing now. */
const picture = (page: Page) =>
  drawing(page).evaluate(async (canvas: HTMLCanvasElement) => {
    await document.fonts.ready;
    return canvas.toDataURL();
  });
/** Whether the drawing changes within half a second. */
const isMoving = async (page: Page) => {
  const before = await picture(page);
  await page.waitForTimeout(500);
  return (await picture(page)) !== before;
};
/** The first plan and its words, and no other part of the story. */
const expectDrawing = async (page: Page) => {
  await expect(drawing(page)).toBeVisible();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText([headings[0]]);
  await expect(button(page, 'asText')).toBeVisible();
};
const expectText = async (page: Page) => {
  await expect(drawing(page)).toBeHidden();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(headings);
  for (const part of await main(page).locator('h1, h2, p').all()) await expect(part).toBeVisible();
};

type Transition = { parts: string[]; levels: string[] } | null;
/** Remembers the transition that opened each page, or null when there was none. */
const watch = (page: Page) =>
  page.addInitScript(() => {
    const seen = window as unknown as { transition: Promise<Transition> };
    seen.transition = new Promise((resolve) =>
      addEventListener('pagereveal', async ({ viewTransition }) => {
        if (!viewTransition) return resolve(null);
        await viewTransition.ready;
        const parts = document.getAnimations().map(({ effect }) => (effect as KeyframeEffect).pseudoElement!);
        const level = (name: string) =>
          getComputedStyle(document.documentElement, `::view-transition-group(${name})`).zIndex;
        resolve({ parts: [...new Set(parts)], levels: [level('root'), level('blueprint')] });
      }),
    );
  });
const transition = (page: Page) =>
  page.evaluate(() => (window as unknown as { transition: Promise<Transition> }).transition);
const lines = [1, 2, 3, 4, 5].map((line) => `::view-transition-group(line-${line})`);

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('the whole story can be read in order', async ({ page }) => {
    await page.goto('/blueprint/');
    await expect(page).toHaveTitle(`${title} | Aakarsh Singh`);
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText(title);
    // Three plans, then the signature.
    expect(headings).toHaveLength(4);
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(headings);
    await expect(main(page).locator('p:not(.back)')).toHaveText(paragraphs);
    for (const part of await main(page).locator('h1, h2, p').all()) await expect(part).toBeVisible();
    // There's nothing to draw, and nothing to press.
    await expect(drawing(page)).toBeHidden();
    for (const button of await main(page).locator('button').all()) await expect(button).toBeHidden();

    // They're for the people who edit the file.
    const shown = await main(page).innerText();
    for (const source of values('source')) expect(shown).not.toContain(source);
  });

  test('it opens directly, and again after a refresh', async ({ page }) => {
    const opened = await page.goto('/blueprint/');
    expect(opened?.status()).toBe(200);
    const refreshed = await page.reload();
    expect(refreshed?.status()).toBe(200);
    await expect(main(page).getByRole('heading', { level: 1 })).toBeInViewport();
  });

  test('How I work leads to it and back, and no other part of the site does', async ({ page }) => {
    for (const path of paths) {
      await page.goto(path);
      const links = page.locator('a[href^="/blueprint/"]');
      await expect(links, path).toHaveCount(path === '/' ? 1 : 0);
    }
    await page.goto('/');
    await wayIn(page).click();
    await expect(page).toHaveURL('/blueprint/');
    await main(page).locator('.back a').click();
    await expect(page).toHaveURL('/#how-i-work');
    await expect(page.locator('#how-i-work').getByRole('heading').first()).toBeInViewport();
  });
});

test('Back returns to the same place on the home page', async ({ page }) => {
  await page.goto('/');
  await wayIn(page).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(0);
  await wayIn(page).click();
  await expect(page).toHaveURL('/blueprint/');
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
});

test('the lines of How I work become the grid, and go back on leaving', async ({ page }) => {
  await watch(page);
  await page.goto('/');
  expect(await transition(page)).toBeNull();
  // A browser leaves out a line that's off the screen on both pages.
  const wide = page.viewportSize()!.width >= 768;
  const seen = wide ? lines : lines.slice(2);

  await wayIn(page).click();
  await expect(page).toHaveURL('/blueprint/');
  const opening = await transition(page);
  expect(opening?.parts).toEqual(
    expect.arrayContaining([...seen, '::view-transition-new(verticals)', '::view-transition-new(blueprint)']),
  );
  // Both pages are under the lines, or the new one would cover them.
  expect(opening?.levels).toEqual(['-1', '-1']);

  await page.goBack();
  await expect(page).toHaveURL('/');
  const leaving = await transition(page);
  expect(leaving?.parts).toEqual(
    expect.arrayContaining([...seen, '::view-transition-old(verticals)', '::view-transition-old(blueprint)']),
  );
  expect(leaving?.levels).toEqual(['-1', '-1']);
});

test('opening it directly or refreshing it needs no transition', async ({ page }) => {
  await watch(page);
  await page.goto('/blueprint/');
  expect(await transition(page)).toBeNull();
  await page.reload();
  expect(await transition(page)).toBeNull();
});

test('nothing moves when reduced motion is on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watch(page);
  await page.goto('/');
  await wayIn(page).click();
  await expect(page).toHaveURL('/blueprint/');
  expect(await transition(page)).toBeNull();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL('/');
  expect(await transition(page)).toBeNull();
});

test('only the home page and the blueprint have a transition', async ({ page }) => {
  const withOne: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    const has = await page.evaluate(() => {
      const find = (rules: CSSRuleList): boolean =>
        [...rules].some(
          (rule) =>
            rule.cssText.startsWith('@view-transition') ||
            (rule instanceof CSSGroupingRule && find(rule.cssRules)),
        );
      return [...document.styleSheets].some(({ cssRules }) => find(cssRules));
    });
    if (has) withOne.push(path);
  }
  expect(withOne.toSorted()).toEqual(['/', '/blueprint/']);
});

test('text is easy to read, also where lines of the grid cross, and prints as dark text', async ({ page }) => {
  await page.goto('/blueprint/');
  const lowest = await page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const root = getComputedStyle(document.documentElement);
    const paint = (...colors: string[]) => {
      for (const color of colors) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
        const part = value / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const value = (name: string) => root.getPropertyValue(`--${name}`).trim();
    const blue = getComputedStyle(document.body).backgroundColor;
    // Two strong lines over two faint ones.
    const crossing = paint(blue, value('faint'), value('faint'), value('strong'), value('strong'));
    return ['ink', 'heading', 'quiet', 'link', 'visited'].map((name) => ({
      name,
      contrast: (paint(value(name)) + 0.05) / (crossing + 0.05),
    }));
  });
  for (const { name, contrast } of lowest) {
    expect(contrast, `${name} on the blueprint`).toBeGreaterThanOrEqual(4.5);
  }

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.grid')).toBeHidden();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(main(page).locator('p').nth(1)).toHaveCSS('color', 'rgb(26, 26, 26)');
});

test('the first plan runs to its end, and then stays as it is', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.clock.install();
  await page.goto('/blueprint/');
  await expectDrawing(page);
  await expect(drawing(page)).toHaveAccessibleName(/three rooms/);
  await drawing(page).scrollIntoViewIfNeeded();

  const beginning = await picture(page);
  await page.clock.runFor(3000);
  const middle = await picture(page);
  expect(middle).not.toBe(beginning);
  await page.clock.runFor(27000);
  const end = await picture(page);
  expect(end).not.toBe(middle);
  await page.clock.runFor(2000);
  expect(await picture(page)).toBe(end);

  // With reduced motion, the same end is there at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expectDrawing(page);
  expect(await picture(page)).toBe(end);
  expect(errors).toEqual([]);
});

test('nothing on the drawing moves when reduced motion is on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blueprint/');
  await drawing(page).scrollIntoViewIfNeeded();
  expect(await isMoving(page)).toBe(false);
});

test('the code stops while nobody can see it', async ({ page }) => {
  // Short enough that the drawing can leave the screen.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 300 });
  await page.goto('/blueprint/');
  await drawing(page).scrollIntoViewIfNeeded();
  expect(await isMoving(page)).toBe(true);

  await page.evaluate(() => scrollTo(0, 0));
  await expect(drawing(page)).not.toBeInViewport();
  await expect.poll(() => isMoving(page)).toBe(false);
  await drawing(page).scrollIntoViewIfNeeded();
  await expect.poll(() => isMoving(page)).toBe(true);

  const setHidden = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await setHidden(true);
  expect(await isMoving(page)).toBe(false);
  await setHidden(false);
  expect(await isMoving(page)).toBe(true);
});

test('the story can be read as text, and the drawing comes back', async ({ page }) => {
  await page.goto('/blueprint/');
  await expectDrawing(page);
  await button(page, 'asText').press('Enter');
  await expectText(page);
  await expect(button(page, 'asDrawing')).toBeFocused();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);

  await button(page, 'asDrawing').press('Enter');
  await expectDrawing(page);
  await expect(button(page, 'asText')).toBeFocused();
});

test('the first plan can be left for the next one at any time', async ({ page }) => {
  await page.goto('/blueprint/');
  await button(page, 'next').press('Enter');
  await expectText(page);
  const heading = main(page).getByRole('heading', { name: headings[1] });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});

test('without its drawing, the page goes back to the text', async ({ page }) => {
  // The rest of the script doesn't arrive.
  await page.route(/\.js$/, (route) => route.abort());
  await page.goto('/blueprint/');
  await expectText(page);
  await expect(main(page).getByRole('button')).toHaveCount(0);

  // The browser can't draw.
  await page.unroute(/\.js$/);
  await page.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null));
  await page.goto('/blueprint/');
  await expectText(page);
  await expect(main(page).getByRole('button')).toHaveCount(0);
});

test('the names on the drawing are as large as the text of a page', async ({ page }) => {
  await page.goto('/blueprint/');
  const size = await drawing(page).evaluate((canvas) => parseFloat(getComputedStyle(canvas).fontSize));
  expect(size).toBeGreaterThanOrEqual(16);
});
