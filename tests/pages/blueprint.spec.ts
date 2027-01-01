import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Read from the content file, so changing a word can't break a test.
const words = readFileSync('src/content/blueprint.yaml', 'utf8');
const values = (field: string) =>
  [...words.matchAll(new RegExp(`^[ -]+${field}: (.+?)\\s*$`, 'gm'))].map((match) => match[1].replace(/^"(.*)"$/, '$1'));
const plain = (text: string) =>
  text
    .replace(/^"|"$/g, '')
    .replace(/\[([^\]]+)\]\(https:\/\/[^)]+\)/g, '$1 opens in a new tab')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
const roomName = (room: string) =>
  words.match(new RegExp(`^ {10}${room}: (.+?)\\s*$`, 'm'))![1].replace(/^"(.*)"$/, '$1');
const [title] = values('title');
const headings = values('heading');
const paragraphs = [...words.matchAll(/^ +- (?!heading:)(.+?)\s*$/gm)].map((match) => plain(match[1]));

// Read from the build, so a new page is checked without being added here.
const paths = readdirSync('dist', { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.html'))
  .map((file) => (file === '404.html' ? '/no-such-page/' : `/${file.replace(/index\.html$/, '')}`));

const main = (page: Page) => page.getByRole('main');
const box = (page: Page) => page.locator('.sign svg');
const wayIn = (page: Page) => page.locator('#how-i-work').getByRole('link', { name: 'floor plans' });

/** The plan that shows, or that would if the text didn't. */
const current = (page: Page) => page.locator('section.current');
const drawing = (page: Page) => current(page).locator('canvas');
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
/** As if the visitor went to another tab, or came back. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
/** One plan and its words, or the signature, and no other part of the story. */
const expectDrawing = async (page: Page, plan = 0) => {
  await expect(plan === 3 ? box(page) : drawing(page)).toBeVisible();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText([headings[plan]]);
  await expect(button(page, 'asText')).toBeVisible();
};
const expectText = async (page: Page) => {
  await expect(drawing(page)).toBeHidden();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(headings);
  for (const part of await main(page).locator('h1, h2, p').all()) await expect(part).toBeVisible();
};

/** The live quiz, with every doorway open and no code on its way. */
const openQuiz = async (page: Page) => {
  await page.goto('/blueprint/');
  await current(page).locator('.next').press('Enter');
  await expectDrawing(page, 1);
};
/** The family tree, before the code comes in. */
const openFamily = async (page: Page) => {
  await openQuiz(page);
  await current(page).locator('.next').press('Enter');
  await expectDrawing(page, 2);
};
/** The signature, right after the family tree. */
const openSignature = async (page: Page) => {
  await openFamily(page);
  await current(page).locator('.next').press('Enter');
  await expectDrawing(page, 3);
};
const allow = (page: Page) => button(page, 'allow');
const refuse = (page: Page) => button(page, 'refuse');
/** The room that each door of the family tree leads to, as it's called on the page. */
const behind = ['demo', 'demo', 'one', 'one', 'another', 'another'].map((room) => {
  const name = roomName(room);
  return name[0].toLowerCase() + name.slice(1);
});
/** What the page says about one of those doors. */
const about = (field: string, number: number) =>
  values(field)[0].replace('{number}', String(number)).replace('{room}', behind[number - 1]);
/** Seconds that are longer than any wait for a request. */
const WHILE = 5000;

/** What the page says about the plan, also to a screen reader. */
const now = (page: Page) => current(page).getByRole('status');
const send = (page: Page) => current(page).locator('.send');
const undo = (page: Page) => button(page, 'undo');
const say = (field: string) => values(field)[0];
const doorway = (page: Page, does: 'close' | 'open', number: number) =>
  current(page).getByRole('button', { name: `${say(does)} ${number}`, exact: true });
const press = (page: Page, does: 'close' | 'open', number: number) => doorway(page, does, number).press('Enter');
const list = (items: (string | number)[]) => new Intl.ListFormat('en-GB').format(items.map(String));
const closed = (...numbers: number[]) =>
  say(numbers.length > 1 ? 'manyClosed' : 'oneClosed').replace('{doorways}', list(numbers));
const wentInto = (...rooms: string[]) =>
  say('wentInto').replace('{rooms}', list(rooms.map((room) => say(room)[0].toLowerCase() + say(room).slice(1))));
const wentEverywhere = wentInto('answers', 'questions', 'scores');
const ownDoorways = [1, 2, 3];
const kept = `${wentInto('questions', 'scores')} ${say('keptOut')}`;

/** Where a place on the quiz's plan is on the screen. The plan is turned on a phone. */
const placeOn = async (page: Page, [x, y]: number[]) => {
  const box = (await drawing(page).boundingBox())!;
  const edge = 26;
  const [across, down] = box.height > box.width ? [y, x] : [x, y];
  return {
    x: box.x + edge + across * (box.width - 2 * edge),
    y: box.y + edge + down * (box.height - 2 * edge),
  };
};
const draw = async (page: Page, ...places: number[][]) => {
  await drawing(page).scrollIntoViewIfNeeded();
  const [from, ...rest] = await Promise.all(places.map((place) => placeOn(page, place)));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const { x, y } of rest) await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
};
/** Moves a finger over the plan, from one place on it to another part of the screen. */
const swipe = async (page: Page, place: number[], [across, down]: number[]) => {
  const { x, y } = await placeOn(page, place);
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', part = 0) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: x + across * part, y: y + down * part }],
    });
  await send('touchStart');
  for (let step = 1; step <= 20; step++) {
    await send('touchMove', step / 20);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(150);
  await send('touchEnd');
};

const cross = (page: Page) => button(page, 'cross');
const entry = (page: Page) => page.locator('.entry');
/** The numbers of some doors and the room that they lead to, as the entry has them. */
const entryWords = words.split(/^    entry:\r?\n/m)[1];
const entrySay = (field: string) =>
  entryWords.match(new RegExp(`^      ${field}: (.+?)\\s*$`, 'm'))![1].replace(/^"(.*)"$/, '$1');
const doorsTo = (room: string, ...numbers: number[]) =>
  entrySay(numbers.length > 1 ? 'many' : 'one')
    .replace('{doorways}', list(numbers))
    .replace('{room}', roomName(room)[0].toLowerCase() + roomName(room).slice(1));
/** A line of the entry, as its label and its text. */
const line = (label: string, plan: number, doors: string[] | 'all' | 'none') => {
  const name = headings[plan][0].toLowerCase() + headings[plan].slice(1);
  const text = Array.isArray(doors) ? plain(say('some')).replace('{doors}', list(doors)) : say(doors);
  return `${say(label)} ${text[0].toUpperCase()}${text.slice(1).replace('{plan}', name)}`;
};
const expectEntry = async (page: Page, ...lines: string[]) => {
  await expect(entry(page).getByRole('listitem')).toHaveText(lines);
};
/** Draws in the box, from one part of it to others. */
const write = async (page: Page, ...places: number[][]) => {
  await box(page).scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await box(page).boundingBox())!;
  const [from, ...rest] = places.map(([across, down]) => [x + across * width, y + down * height]);
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  for (const [across, down] of rest) await page.mouse.move(across, down, { steps: 8 });
  await page.mouse.up();
};
const ink = (page: Page) => page.locator('.sign .ink').getAttribute('d');
const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);
};
const expectNoSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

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
    for (const part of await main(page).locator('.on-screen').all()) await expect(part).toBeHidden();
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

  test('How I work leads to it and back, and two other pages lead to it', async ({ page }) => {
    const from = ['/', '/projects/architect-typist/', '/work/rebuild/'];
    for (const path of paths) {
      await page.goto(path);
      const links = page.locator('a[href^="/blueprint/"]');
      await expect(links, path).toHaveCount(from.includes(path) ? 1 : 0);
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

test('the lines become the grid when the page arrives in two parts', async ({ page }) => {
  // The preview server sends a page whole, and a real one often doesn't.
  const html = readFileSync('dist/blueprint/index.html', 'utf8');
  const start = html.indexOf('<main');
  expect(start).toBeGreaterThan(0);
  const types: Record<string, string> = {
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    svg: 'image/svg+xml',
  };
  // Straight from the build, because pictures can still be loading when the test ends.
  const files = new Map([['/', 'dist/index.html']]);
  for (const name of readdirSync('dist/_astro')) files.set(`/_astro/${name}`, `dist/_astro/${name}`);
  const server = createServer(({ url }, response) => {
    if (url === '/blueprint/') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.write(html.slice(0, start));
      setTimeout(() => response.end(html.slice(start)), 200);
      return;
    }
    const file = files.get(url!);
    if (!file) return response.writeHead(404).end();
    const type = types[file.split('.').at(-1)!];
    response.writeHead(200, type ? { 'content-type': type } : {});
    response.end(readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  try {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await watch(page);
    await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
    await wayIn(page).click();
    await expect(page).toHaveURL(/\/blueprint\/$/);
    expect((await transition(page))?.parts).toContain('::view-transition-new(blueprint)');
    expect(errors).toEqual([]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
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
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 200 });
  await page.goto('/blueprint/');
  await drawing(page).scrollIntoViewIfNeeded();
  expect(await isMoving(page)).toBe(true);

  await page.evaluate(() => scrollTo(0, 0));
  await expect(drawing(page)).not.toBeInViewport();
  await expect.poll(() => isMoving(page)).toBe(false);
  await drawing(page).scrollIntoViewIfNeeded();
  await expect.poll(() => isMoving(page)).toBe(true);

  await setHidden(page, true);
  expect(await isMoving(page)).toBe(false);
  await setHidden(page, false);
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
  await expectDrawing(page, 1);
  const heading = main(page).getByRole('heading', { name: headings[1] });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});

test('closing the doorways by keyboard keeps the answers private', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.clock.install();
  await openQuiz(page);
  await expect(now(page)).toHaveText(say('allOpen'));
  for (const number of ownDoorways) await press(page, 'close', number);
  await expect(now(page)).toHaveText(closed(1, 2, 3));

  await send(page).press('Enter');
  await drawing(page).scrollIntoViewIfNeeded();
  await expect(now(page)).toHaveText(say('onItsWay'));
  await page.clock.runFor(35000);
  await expect(now(page)).toHaveText(kept);

  // With one of them open, the code goes in there. The plan says so, and nothing more.
  await press(page, 'open', 2);
  await expect(now(page)).toHaveText(closed(1, 3));
  await send(page).press('Enter');
  await page.clock.runFor(35000);
  await expect(now(page)).toHaveText(wentEverywhere);
  expect(errors).toEqual([]);
});

test('Tab reaches every part of the quiz, in order', async ({ page }) => {
  await openQuiz(page);
  const reached: string[] = [];
  for (let at = 0; at < 12; at++) {
    await page.keyboard.press('Tab');
    reached.push(await page.evaluate(() => document.activeElement!.textContent!.trim()));
  }
  const doorways = [1, 2, 3, 4, 5, 6, 7].map((number) => `${say('close')} ${number}`);
  expect(reached).toEqual(['QUI7', say('send'), say('undo'), ...doorways, values('next')[1], say('back')]);
});

test('a visitor who closes nothing can still move on', async ({ page }) => {
  await openFamily(page);
  await expect(main(page).getByRole('heading', { name: headings[2] })).toBeFocused();
  await expect(main(page).getByRole('heading', { name: headings[2] })).toBeInViewport();
});

test('a line across a doorway does the same as its button, and undo works for both', async ({ page }) => {
  await openQuiz(page);
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
  await undo(page).press('Enter');
  const open = await picture(page);

  await press(page, 'close', 1);
  const withOne = await picture(page);
  expect(withOne).not.toBe(open);
  await undo(page).press('Enter');
  await expect(now(page)).toHaveText(say('allOpen'));
  // It keeps the focus, although there's nothing left to undo.
  await expect(undo(page)).toBeFocused();
  expect(await picture(page)).toBe(open);

  await draw(page, [0.28, 0.26], [0.28, 0.46]);
  await expect(now(page)).toHaveText(closed(1));
  await expect(doorway(page, 'open', 1)).toBeVisible();
  expect(await picture(page)).toBe(withOne);

  // Around the whole room. One undo takes back the line, and leaves the one before it.
  await draw(page, [0.25, 0.12], [0.51, 0.12], [0.51, 0.56], [0.25, 0.56], [0.25, 0.12]);
  await expect(now(page)).toHaveText(closed(1, 2, 3));
  await undo(page).press('Enter');
  expect(await picture(page)).toBe(withOne);
  await undo(page).press('Enter');
  expect(await picture(page)).toBe(open);
});

test('a line that closes nothing leaves no mark, and a click on a number closes its doorway', async ({
  page,
}) => {
  await openQuiz(page);
  const open = await picture(page);
  await draw(page, [0.1, 0.08], [0.9, 0.08]);
  await expect(now(page)).toHaveText(say('missed'));
  expect(await picture(page)).toBe(open);

  const { x, y } = await placeOn(page, [0.28, 0.36]);
  await page.mouse.click(x, y);
  await expect(now(page)).toHaveText(closed(1));
  await page.mouse.click(x, y);
  expect(await picture(page)).toBe(open);
  const corner = await placeOn(page, [0.1, 0.08]);
  await page.mouse.click(corner.x, corner.y);
  await expect(now(page)).toHaveText(say('allOpen'));
});

test('a finger draws sideways, and still scrolls the page over the plan', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'needs a touch screen');
  await openQuiz(page);
  const open = await picture(page);
  const top = () => page.evaluate(() => scrollY);
  const before = await top();
  // Along doorway 1, and then through 3. On a phone the first is at the top of its room.
  await swipe(page, [0.28, 0.24], [80, 0]);
  await expect(now(page)).toHaveText(closed(1));
  await swipe(page, [0.38, 0.44], [50, 4]);
  await expect(now(page)).toHaveText(closed(1, 3));
  expect(await top()).toBe(before);
  await undo(page).tap();
  await undo(page).tap();
  expect(await picture(page)).toBe(open);

  // Starting on a doorway, too.
  await swipe(page, [0.38, 0.52], [0, -150]);
  expect(await top()).toBeGreaterThan(before + 80);
  await expect(now(page)).toHaveText(say('allOpen'));
  expect(await picture(page)).toBe(open);
});

test('doorways can be closed while the code is moving', async ({ page }) => {
  await page.clock.install();
  await openQuiz(page);
  await send(page).press('Enter');
  await drawing(page).scrollIntoViewIfNeeded();
  await page.clock.runFor(4000);
  for (const number of [1, 2, 3, 4, 5, 6, 7]) await press(page, 'close', number);
  await expect(now(page)).toHaveText(closed(1, 2, 3, 4, 5, 6, 7));
  await page.clock.runFor(35000);
  // It got there before the doorways were closed.
  await expect(now(page)).toContainText(say('answers').slice(1));
});

test('with reduced motion, the quiz shows where the code went at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openQuiz(page);
  for (const number of ownDoorways) await press(page, 'close', number);
  const before = await picture(page);
  await send(page).press('Enter');
  await expect(now(page)).toHaveText(kept);
  const end = await picture(page);
  expect(end).not.toBe(before);
  expect(await isMoving(page)).toBe(false);

  // A change takes the last run off the plan, because it isn't true any more.
  await undo(page).press('Enter');
  await press(page, 'close', 3);
  expect(await picture(page)).toBe(before);
  for (const number of [4, 5, 6, 7]) await press(page, 'close', number);
  await send(page).press('Enter');
  await expect(now(page)).toHaveText(say('wentAround'));
});

/** Everything that a screen reader says about the plan from now on. */
const listen = async (page: Page) => {
  await now(page).evaluate((element) => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver(() => heard.push(element.textContent!)).observe(element, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
};

test('a screen reader hears about a run twice, and not all the way through', async ({ page }) => {
  await page.clock.install();
  await openQuiz(page);
  const heard = await listen(page);
  await send(page).press('Enter');
  await drawing(page).scrollIntoViewIfNeeded();
  await page.clock.runFor(35000);
  expect(await heard()).toEqual([say('onItsWay'), wentEverywhere]);
});

for (const [plan, open] of [
  ['the quiz', openQuiz],
  ['the family tree', openFamily],
  ['the signature', openSignature],
] as const) {
  test(`${plan} has no accessibility violations, its buttons are large, and it fits the screen`, async ({ page }) => {
    await open(page);
    for (const isLarge of [false, true]) {
      if (isLarge) await page.addStyleTag({ content: 'html { font-size: 200% }' });
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id }) => id)).toEqual([]);
      for (const each of await main(page).getByRole('button').all()) {
        const { width, height } = (await each.boundingBox())!;
        expect(Math.min(width, height), await each.innerText()).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });
}

for (const [ending, answer, said, question] of [
  ['allowed', allow, 'allowed', 'whyOpen'],
  ['refused', refuse, 'refused', 'whyClosed'],
] as const) {
  test(`the family tree can be finished by keyboard with every request ${ending}`, async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.clock.install();
    await openFamily(page);
    await expect(now(page)).toHaveText(say('allClosed'));
    const heard = await listen(page);

    // Vanshavali's link, the demo link, the button that starts it, and then the two that answer.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(send(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    if (ending === 'refused') await page.keyboard.press('Tab');
    await expect(answer(page)).toBeFocused();
    for (let number = 1; number <= 6; number++) {
      await expect(answer(page)).toHaveAttribute('aria-disabled', 'true');
      await page.clock.runFor(WHILE);
      await expect(now(page)).toHaveText(about('ask', number));
      await expect(answer(page)).toHaveAttribute('aria-disabled', 'false');
      await page.keyboard.press('Enter');
      await expect(now(page)).toHaveText(about(said, number));
      // The visitor can stay on the same button.
      await expect(answer(page)).toBeFocused();
    }
    await page.clock.runFor(WHILE);
    await expect(now(page)).toHaveText(about(question, 6));
    await page.clock.runFor(20000);

    // Each request, what came of it, and the last question, once.
    const each = [1, 2, 3, 4, 5, 6].flatMap((number) => [about('ask', number), about(said, number)]);
    expect(await heard()).toEqual([say('onItsWay'), ...each, about(question, 6)]);
    expect(errors).toEqual([]);

    // The two buttons are gone, and Tab goes on from the question.
    await expect(answer(page)).toBeHidden();
    await expect(now(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(current(page).locator('.next')).toBeFocused();
    await page.keyboard.press('Enter');
    await expectDrawing(page, 3);
    await expect(main(page).getByRole('heading', { name: headings[3] })).toBeFocused();
  });
}

test('the last question is about a door that was opened, and the plan can start again', async ({ page }) => {
  await page.clock.install();
  await openFamily(page);
  await send(page).press('Enter');
  for (let number = 1; number <= 6; number++) {
    await page.clock.runFor(WHILE);
    await expect(now(page)).toHaveText(about('ask', number));
    await (number === 1 || number === 3 ? allow : refuse)(page).press('Enter');
  }
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(about('whyOpen', 3));

  await send(page).press('Enter');
  await expect(now(page)).toHaveText(say('onItsWay'));
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(about('ask', 1));
});

test('a request waits for its answer, and one press answers one request', async ({ page }) => {
  await page.clock.install();
  await openFamily(page);
  await send(page).press('Enter');
  // Nothing is asked yet, so there's nothing to answer.
  await allow(page).press('Enter');
  await expect(now(page)).toHaveText(say('onItsWay'));
  await page.clock.runFor(WHILE);
  await page.clock.runFor(30000);
  await expect(now(page)).toHaveText(about('ask', 1));

  // A key that's held down, which presses the button again and again.
  await allow(page).focus();
  await page.keyboard.down('Enter');
  await expect(now(page)).toHaveText(about('allowed', 1));
  await page.clock.runFor(WHILE);
  await page.keyboard.down('Enter');
  await expect(now(page)).toHaveText(about('ask', 2));
  await page.keyboard.up('Enter');
  await allow(page).dblclick();
  await expect(now(page)).toHaveText(about('allowed', 2));
});

test('a visitor can leave the family tree while something is asked, and come back to it', async ({ page }) => {
  await page.clock.install();
  await openFamily(page);
  await send(page).press('Enter');
  await page.clock.runFor(WHILE);
  await allow(page).press('Enter');
  await button(page, 'asText').press('Enter');
  await expectText(page);
  // The next request waits for the drawing.
  await page.waitForTimeout(300);
  await page.clock.runFor(WHILE);
  await button(page, 'asDrawing').press('Enter');
  await expectDrawing(page, 2);
  await expect(now(page)).toHaveText(about('allowed', 1));
  await drawing(page).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(about('ask', 2));
});

test('no request comes while nobody can see the plan, and its buttons are enough to go on', async ({ page }) => {
  // Short enough that the drawing and its buttons can't both be on the screen.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 200 });
  await page.clock.install();
  await openFamily(page);
  await send(page).press('Enter');
  await page.evaluate(() => scrollTo(0, 0));
  await expect(send(page)).not.toBeInViewport();
  await page.waitForTimeout(300);
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(say('onItsWay'));

  // Someone who zooms in a lot sees the buttons without the drawing.
  await page.evaluate(() => document.querySelector('.current .refuse')!.scrollIntoView({ block: 'start' }));
  await expect(drawing(page)).not.toBeInViewport();
  await page.waitForTimeout(300);
  await setHidden(page, true);
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(say('onItsWay'));
  await setHidden(page, false);
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(about('ask', 1));
});

test('with reduced motion, the family tree still asks, and nothing on it moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await openFamily(page);
  await send(page).press('Enter');
  const pictures: string[] = [];
  for (let number = 1; number <= 6; number++) {
    await page.clock.runFor(WHILE);
    await expect(now(page)).toHaveText(about('ask', number));
    pictures.push(await picture(page));
    await page.clock.runFor(1000);
    expect(await picture(page)).toBe(pictures.at(-1));
    await (number % 2 ? allow : refuse)(page).press('Enter');
  }
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(about('whyOpen', 5));
  // Each request shows its own doorway, with the code in front of it.
  expect(new Set(pictures).size).toBe(6);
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

test('the signature is made by keyboard, undone, and made again without losing the focus', async ({ page }) => {
  await openSignature(page);
  await expect(main(page).getByRole('heading', { name: headings[3] })).toBeFocused();
  await expect(main(page).getByRole('heading', { name: headings[3] })).toBeInViewport();
  await expect(entry(page)).toHaveCount(0);
  await expect(now(page)).toHaveText(say('empty'));
  const heard = await listen(page);

  await page.keyboard.press('Tab');
  await expect(cross(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cross(page)).toBeFocused();
  await expect(entry(page)).toBeInViewport();
  const signed = await ink(page);
  expect(signed).toBeTruthy();
  // Once is enough, also with a key that's held down.
  await page.keyboard.press('Enter');
  expect(await ink(page)).toBe(signed);

  const back = current(page).locator('.undo');
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(entry(page)).toHaveCount(0);
  await expect(now(page)).toHaveText(say('empty'));
  expect(await ink(page)).toBe('');
  await expect(back).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await expect(back).toBeFocused();
  // A screen reader hears the entry once, and then that it's gone.
  expect(await heard()).toHaveLength(2);
});

test('a visitor who did nothing can sign, and the entry says so', async ({ page }) => {
  await openSignature(page);
  await cross(page).press('Enter');
  await expectEntry(page, line('closed', 1, 'none'), line('opened', 2, 'none'));
  const today = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(new Date());
  await expect(entry(page).getByRole('heading', { level: 3 })).toHaveText(today);
  // The link to the slides comes after the entry, in the page and on the screen.
  const slides = current(page).getByRole('link');
  await expect(slides).toHaveAttribute('href', '/talks/architect-typist/');
  const [above, below] = [(await entry(page).boundingBox())!, (await slides.boundingBox())!];
  expect(below.y).toBeGreaterThan(above.y + above.height);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(slides).toBeFocused();
});

test('the entry leaves out what was undone, and has only the last round of the family tree', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await openQuiz(page);
  for (const number of [1, 4, 5]) await press(page, 'close', number);
  await undo(page).press('Enter');
  await send(page).press('Enter');
  await current(page).locator('.next').press('Enter');

  await send(page).press('Enter');
  for (let number = 1; number <= 6; number++) {
    await page.clock.runFor(WHILE);
    await allow(page).press('Enter');
  }
  // The second round stops while the third door is asked for.
  await send(page).press('Enter');
  await page.clock.runFor(WHILE);
  await refuse(page).press('Enter');
  await page.clock.runFor(WHILE);
  await allow(page).press('Enter');
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(about('ask', 3));
  await current(page).locator('.next').press('Enter');
  await cross(page).press('Enter');
  await expectEntry(
    page,
    line('closed', 1, [doorsTo('answers', 1), doorsTo('questions', 4)]),
    line('opened', 2, [doorsTo('demo', 2)]),
    line('keptClosed', 2, [doorsTo('demo', 1)]),
  );
});

test('a visitor can go back to an earlier plan, change a door, and find the entry up to date', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  const goBack = async (plan: number) => {
    await button(page, 'back').press('Enter');
    await expectDrawing(page, plan);
    const heading = main(page).getByRole('heading', { name: headings[plan] });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
  };
  const signedWith = (...numbers: number[]) => [
    line('closed', 1, [doorsTo('answers', ...numbers)]),
    line('opened', 2, 'none'),
  ];
  await openQuiz(page);
  await press(page, 'close', 1);
  await goBack(0);
  // There's nothing before the first plan.
  await expect(button(page, 'back')).toHaveCount(0);
  await current(page).locator('.next').press('Enter');
  await expect(now(page)).toHaveText(closed(1));
  await current(page).locator('.next').press('Enter');
  await current(page).locator('.next').press('Enter');
  await cross(page).press('Enter');
  await expectEntry(page, ...signedWith(1));
  const signed = await ink(page);

  await goBack(2);
  await goBack(1);
  await expect(now(page)).toHaveText(closed(1));
  await press(page, 'close', 2);
  // The text shows the entry as well, whichever plan the visitor is on.
  await button(page, 'asText').press('Enter');
  await expectEntry(page, ...signedWith(1, 2));
  await button(page, 'asDrawing').press('Enter');
  await press(page, 'close', 3);
  await current(page).locator('.next').press('Enter');
  await current(page).locator('.next').press('Enter');
  await expectEntry(page, ...signedWith(1, 2, 3));
  expect(await ink(page)).toBe(signed);
  expect(errors).toEqual([]);
});

test('the signature can be drawn in more than one mark, and a click alone signs nothing', async ({ page }) => {
  await openSignature(page);
  await write(page, [0.5, 0.5]);
  await expect(entry(page)).toHaveCount(0);
  expect(await ink(page)).toBe('');

  await write(page, [0.2, 0.6], [0.3, 0.2], [0.4, 0.7]);
  await expect(entry(page)).toBeVisible();
  const first = await ink(page);
  const top = (await box(page).boundingBox())!.y;
  const heard = await listen(page);
  await write(page, [0.5, 0.6], [0.7, 0.3]);
  // Now a dot counts, as on an i.
  await write(page, [0.6, 0.1]);
  const all = (await ink(page))!;
  expect(all.startsWith(first!)).toBe(true);
  expect(all.match(/M/g)).toHaveLength(3);
  // The entry is the same, and the box stays under the hand.
  expect(await heard()).toEqual([]);
  expect((await box(page).boundingBox())!.y).toBe(top);

  for (const _ of [1, 2]) await current(page).locator('.undo').press('Enter');
  expect(await ink(page)).toBe(first);
  await expect(entry(page)).toBeVisible();
});

test('a finger can sign in any direction without moving the page', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'needs a touch screen');
  await openSignature(page);
  const { x, y, width, height } = (await box(page).boundingBox())!;
  const before = await page.evaluate(() => scrollY);
  const touch = await page.context().newCDPSession(page);
  for (const [type, at] of [['touchStart', 0.1], ['touchMove', 0.4], ['touchMove', 0.7], ['touchMove', 0.9]] as const) {
    await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: x + width / 2, y: y + at * height }] });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(entry(page)).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(before);
});

test('signing asks nobody for anything and keeps nothing', async ({ page, context }) => {
  await openSignature(page);
  await page.waitForLoadState('networkidle');
  const asked: string[] = [];
  context.on('request', (request) => asked.push(request.url()));
  await cross(page).press('Enter');
  await write(page, [0.2, 0.6], [0.4, 0.3]);
  await expect(entry(page)).toBeVisible();
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
  const kept = await page.evaluate(async () => [
    document.cookie,
    localStorage.length,
    sessionStorage.length,
    (await indexedDB.databases()).length,
    (await caches.keys()).length,
    location.search + location.hash,
  ]);
  expect(kept).toEqual(['', 0, 0, 0, 0, '']);
});

test('a signed entry stays with the text and prints with its signature, and an empty box does neither', async ({
  page,
}) => {
  await openSignature(page);
  await button(page, 'asText').press('Enter');
  await expectText(page);
  await expect(box(page)).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(box(page)).toBeHidden();
  await page.emulateMedia({ media: null });

  await button(page, 'asDrawing').press('Enter');
  await expectDrawing(page, 3);
  await cross(page).press('Enter');
  await button(page, 'asText').press('Enter');
  await expectText(page);
  await expect(entry(page)).toBeVisible();
  await expect(box(page)).toBeVisible();
  await expect(cross(page)).toBeHidden();
  await expectAccessible(page);

  await button(page, 'asDrawing').press('Enter');
  await page.emulateMedia({ media: 'print' });
  await expect(entry(page)).toBeVisible();
  await expect(box(page)).toBeVisible();
  await expect(page.locator('.sign .ink')).toHaveCSS('stroke', 'rgb(26, 26, 26)');
  await expect(main(page).getByRole('button')).toHaveCount(0);
  for (const heading of headings) await expect(main(page).getByRole('heading', { name: heading })).toBeVisible();
  await page.emulateMedia({ media: null });
  for (const format of ['A4', 'Letter']) {
    const sheets = (await page.pdf({ format })).toString('latin1').match(/\/Type\s*\/Page\b/g);
    expect(sheets, format).toHaveLength(1);
  }
});

test('all three plans and the signature can be finished with only a keyboard', async ({ page }) => {
  test.slow();
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  /** Presses Tab until something has the focus, and then Enter. */
  const go = async (target: Locator) => {
    const isFocused = () => target.evaluate((element) => element === document.activeElement);
    for (let tabs = 0; !(await isFocused()); tabs++) {
      expect(tabs, 'presses of Tab').toBeLessThan(25);
      await page.keyboard.press('Tab');
    }
    await expect(target).toBeInViewport();
    await page.keyboard.press('Enter');
  };
  const check = async (plan: number) => {
    await expectDrawing(page, plan);
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
  };

  await page.goto('/');
  await go(wayIn(page));
  await expect(page).toHaveURL('/blueprint/');
  await check(0);
  await go(current(page).locator('.next'));

  await check(1);
  await page.clock.install();
  await go(send(page));
  await page.waitForTimeout(300);
  await page.clock.runFor(35000);
  // Everything was open the first time.
  await expect(now(page)).toHaveText(wentEverywhere);
  await page.keyboard.press('Shift+Tab');
  for (const number of ownDoorways) await go(current(page).locator('[data-doorway]').nth(number - 1));
  await expect(now(page)).toHaveText(closed(1, 2, 3));
  await expectAccessible(page);
  await go(current(page).locator('.next'));

  await check(2);
  await go(send(page));
  const answers = [true, true, false, true, false, false];
  for (const [at, opened] of answers.entries()) {
    await page.waitForTimeout(100);
    await page.clock.runFor(WHILE);
    await expect(now(page)).toHaveText(about('ask', at + 1));
    if (!at) await expectAccessible(page);
    const target = opened ? allow(page) : refuse(page);
    // Back to the first of the two buttons, when that's the one.
    if (opened && (await refuse(page).evaluate((element) => element === document.activeElement))) {
      await page.keyboard.press('Shift+Tab');
    }
    await go(target);
  }
  await page.clock.runFor(WHILE);
  await expect(now(page)).toHaveText(about('whyOpen', 4));
  await expectAccessible(page);
  await go(current(page).locator('.next'));

  await check(3);
  await go(cross(page));
  await expectEntry(
    page,
    line('closed', 1, [doorsTo('answers', 1, 2, 3)]),
    line('opened', 2, [doorsTo('demo', 1, 2), doorsTo('one', 4)]),
    line('keptClosed', 2, [doorsTo('one', 3), doorsTo('another', 5, 6)]),
  );
  await check(3);
  // Before leaving, because Chrome reports that the next page has no transition.
  expect(errors).toEqual([]);
  await go(current(page).getByRole('link'));
  await expect(page).toHaveURL(/^[^#]+\/talks\/architect-typist\//);
});

test('Back returns to the same place in the changelog after signing', async ({ page }) => {
  const top = () => page.evaluate(() => Math.round(scrollY));
  // The page moves by a few pixels when its font arrives, to keep the words where they were.
  const expectAt = (place: number) =>
    expect.poll(async () => Math.abs((await top()) - place)).toBeLessThanOrEqual(4);
  await page.goto('/changelog/');
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  await page.evaluate(() => scrollTo(0, 900));
  const inChangelog = await top();
  expect(inChangelog).toBeGreaterThan(500);
  // The changelog leads to the home page, and that leads here.
  await page.getByRole('link', { name: 'AS, Aakarsh Singh' }).evaluate((link: HTMLElement) => link.click());
  await expect(page).toHaveURL('/');
  await wayIn(page).scrollIntoViewIfNeeded();
  const onHome = await top();
  await wayIn(page).click();
  await expect(page).toHaveURL('/blueprint/');
  await expectDrawing(page);
  for (let plan = 1; plan <= 3; plan++) {
    await current(page).locator('.next').press('Enter');
    await expectDrawing(page, plan);
  }
  await cross(page).press('Enter');
  await expect(entry(page)).toBeVisible();

  // Moving through the plans adds no steps to go back through.
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expectAt(onHome);
  await page.goBack();
  await expect(page).toHaveURL('/changelog/');
  await expectAt(inChangelog);
});
