import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Read from the content file, so changing a word can't break a test.
const content = readFileSync('src/content/beyond-work.yaml', 'utf8');
const values = (field: string) =>
  [...content.matchAll(new RegExp(`^[ -]+${field}: "?(.+?)"?\\s*$`, 'gm'))].map((match) => match[1]);
/** Without the addresses of its links. */
const plain = (text: string) => text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

const names = values('name');
const [heading] = values('heading');
const [years] = values('years');

const main = (page: Page) => page.getByRole('main');
const map = (page: Page) => main(page).getByRole('img', { name: values('alt')[0], exact: true });
const box = async (page: Page, selector: string) => (await main(page).locator(selector).boundingBox())!;

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('it starts with its name, then the games, films and desk, then the years', async ({ page }) => {
    await page.goto('/beyond-work/');
    expect(names).toHaveLength(6);
    await expect(page).toHaveTitle(`${heading} | Aakarsh Singh`);
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText([...names, years]);
    await expect(main(page).locator('.period')).not.toHaveCount(0);

    const shown = (await main(page).locator('p').allTextContents())
      .map((text) => text.replace(/\s*opens in a new tab/g, '').replace(/\s+/g, ' ').trim());
    expect(shown).toEqual(values('text').map(plain));
    // They're for the people who edit the file.
    for (const source of values('source')) expect(shown.join('\n')).not.toContain(source);
  });

  test('the map says where it was and where I went', async ({ page }) => {
    await page.goto('/beyond-work/');
    await expect(map(page)).toBeVisible();
    for (const field of ['was', 'wasTld', 'went', 'wentTld']) {
      const label = map(page).getByText(values(field)[0], { exact: true });
      await expect(label).toBeVisible();
      // A map that's cropped to fit must never cut off its words.
      const [words, whole] = [(await label.boundingBox())!, (await map(page).boundingBox())!];
      expect(words.x).toBeGreaterThan(whole.x);
      expect(words.y).toBeGreaterThan(whole.y);
      expect(words.x + words.width).toBeLessThan(whole.x + whole.width);
      expect(words.y + words.height).toBeLessThan(whole.y + whole.height);
      // Small letters in an SVG shrink with it, so this is the size on the screen.
      expect(words.height).toBeGreaterThanOrEqual(14);
    }
  });

  test('its words can be read on their backgrounds', async ({ page }) => {
    await page.goto('/beyond-work/');
    const lightness = (rgb: number[]) =>
      rgb
        .map((value) => value / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
        .reduce((sum, value, at) => sum + value * [0.2126, 0.7152, 0.0722][at], 0);
    const colours = await main(page)
      .locator('h1, h2, h3, p, a, .label, .label + span')
      .evaluateAll((all) => [...new Set(all.map((element) => getComputedStyle(element).color))]);
    expect(colours.length).toBeGreaterThan(3);
    // Where two lines of the grid cross behind the years. axe can't judge text on a gradient.
    const darkest = [208, 224, 227];
    for (const colour of colours) {
      const text = lightness(colour.match(/\d+/g)!.slice(0, 3).map(Number));
      const contrast = (lightness(darkest) + 0.05) / (text + 0.05);
      expect(contrast, colour).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('on paper, it has the words without the map', async ({ page }) => {
    await page.goto('/beyond-work/');
    await page.emulateMedia({ media: 'print' });
    await expect(main(page).locator('svg[role="img"]')).toBeHidden();
    for (const name of [heading, ...names, years]) {
      await expect(main(page).getByRole('heading', { name, exact: true })).toBeVisible();
    }
  });
});

test('the map is beside the words on a computer, and above them everywhere else', async ({ page, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes, so once is enough');
  await page.goto('/beyond-work/');
  for (const [width, isBeside] of [
    [360, false],
    [390, false],
    [800, false],
    [1024, false],
    [1160, true],
    [1280, true],
    [1920, true],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    const [picture, words] = [await box(page, 'svg[role="img"]'), await box(page, '.words')];
    if (isBeside) expect(words.x, `${width}px`).toBeGreaterThanOrEqual(picture.x + picture.width - 1);
    else expect(words.y, `${width}px`).toBeGreaterThanOrEqual(picture.y + picture.height - 1);
    // The whole map is still in view when it's cropped to another shape.
    for (const label of await map(page).locator('text').all()) {
      const { x, width: wide } = (await label.boundingBox())!;
      expect(x, `${width}px`).toBeGreaterThan(picture.x);
      expect(x + wide, `${width}px`).toBeLessThan(picture.x + picture.width);
    }
  }
});

test('the desk has a row of its own, with a line above it and none beside it', async ({ page }) => {
  await page.goto('/beyond-work/');
  const cards = main(page).locator('.cards > div');
  const desk = cards.last();
  await expect(desk).toHaveCSS('border-top-width', '1px');
  await expect(desk).toHaveCSS('border-left-width', '0px');
  const [last, whole] = [(await desk.boundingBox())!, await box(page, '.cards')];
  expect(last.width).toBeGreaterThanOrEqual(whole.width - 4);
  // The first row has the frame above it, so a line there would be a second one.
  const top = (await cards.first().boundingBox())!.y;
  for (const card of await cards.all()) {
    if ((await card.boundingBox())!.y === top) await expect(card).toHaveCSS('border-top-width', '0px');
  }
});

test('the old address leads to this page', () => {
  // The host reads this file. The server that these tests use doesn't.
  const rules = readFileSync('dist/_redirects', 'utf8').trim().split('\n');
  expect(rules).toEqual(['/not-work /beyond-work/ 301', '/not-work/ /beyond-work/ 301']);
});
