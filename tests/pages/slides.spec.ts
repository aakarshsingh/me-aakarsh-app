import { readdirSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const talk = '/talks/architect-typist/';

const slides = (page: Page) => page.locator('.slide');
const open = (page: Page) => page.locator('.slide:not([inert])');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** The address of every slide, in order. */
const ids = (page: Page) => slides(page).evaluateAll((all) => all.map(({ id }) => id));

/** Waits until this slide is the open one, and in the middle of the screen. */
async function expectOpen(page: Page, id: string) {
  await expect(open(page)).toHaveAttribute('id', id);
  await expect
    .poll(() =>
      open(page).evaluate((slide) => {
        const { left, right } = slide.getBoundingClientRect();
        return Math.abs(left + right - document.documentElement.clientWidth);
      }),
    )
    .toBeLessThanOrEqual(2);
  await expect(page.locator('.moving')).toHaveCount(0);
}

/** Moves a finger across the screen by a share of its width, and rests before it lifts.
    Without the script's help, the browser then goes back unless it's past halfway. */
async function swipe(page: Page, across: number, down = 0) {
  const touch = await page.context().newCDPSession(page);
  const { width, height } = page.viewportSize()!;
  const at = (done: number) => ({
    x: width / 2 + width * across * (done - 0.5),
    y: height / 2 + height * down * (done - 0.5),
  });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0)] });
  for (let step = 1; step <= 30; step++) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(step / 30)] });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(150);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Drags with the mouse by a share of the screen's width, from a part of the open slide that
    has no words. */
async function drag(page: Page, across: number, { slowly = true } = {}) {
  const { width } = page.viewportSize()!;
  const { y, height } = (await open(page).boundingBox())!;
  const at = (x: number) => page.mouse.move(x, y + height - 6);
  await at(width / 2);
  await page.mouse.down();
  const steps = slowly ? 8 : 2;
  for (let step = 1; step <= steps; step++) await at(width * (0.5 + (across * step) / steps));
  // Longer than a quick flick takes.
  if (slowly) await page.waitForTimeout(400);
  await page.mouse.up();
}

const count = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;

test('opens on the first slide, which says that this is a retelling', async ({ page }) => {
  await page.goto(talk);
  const [first] = await ids(page);
  await expectOpen(page, first);
  await expect(open(page)).toContainText('This is a retelling');
  await expect(page.locator('.count')).toHaveText(/^1 of \d+$/);
  await expect(button(page, 'Back')).toBeHidden();
  // The address only changes once the visitor moves.
  await expect(page).toHaveURL(talk);
});

test('moves with the arrow keys, and stops at both ends', async ({ page }) => {
  await page.goto(talk);
  const all = await ids(page);
  expect(all.length).toBeGreaterThan(2);
  await page.keyboard.press('ArrowLeft');
  await expectOpen(page, all[0]);
  for (const id of all.slice(1)) {
    await page.keyboard.press('ArrowRight');
    await expectOpen(page, id);
    await expect(page).toHaveURL(`${talk}#${id}`);
  }
  await page.keyboard.press('ArrowRight');
  await expectOpen(page, all.at(-1)!);
  await page.keyboard.press('ArrowLeft');
  await expectOpen(page, all.at(-2)!);
  // These belong to the browser, such as Alt and an arrow for the page before.
  await page.keyboard.press('Shift+ArrowLeft');
  await expectOpen(page, all.at(-2)!);
});

test('moves with the buttons, and says which slide is open', async ({ page }) => {
  await page.goto(talk);
  const all = await ids(page);
  const spoken = page.locator('[aria-live]');
  for (const [at, id] of all.entries()) {
    if (at > 0) await button(page, 'Next').press('Enter');
    await expectOpen(page, id);
    const heading = await open(page).locator('h1, h2').innerText();
    await expect(spoken).toHaveText(`${at + 1} of ${all.length}, ${heading}`);
    await expect(page.locator('.marks .on')).toHaveCount(1);
    await expect(page.locator('.marks i').nth(at)).toHaveClass('on');
  }
  // Next goes away on the last slide, so the keyboard's place moves to the slide.
  await expect(button(page, 'Next')).toBeHidden();
  await expect(open(page)).toBeFocused();
  await button(page, 'Back').click();
  await expectOpen(page, all.at(-2)!);
});

test('moves with a swipe, also a short one, but not when scrolling down', async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'needs a touch screen');
  await page.goto(talk);
  const all = await ids(page);
  await swipe(page, -0.6);
  await expectOpen(page, all[1]);
  await swipe(page, -0.2);
  await expectOpen(page, all[2]);
  await swipe(page, 0.2);
  await expectOpen(page, all[1]);
  await expect(page).toHaveURL(`${talk}#${all[1]}`);
  await swipe(page, 0, -0.3);
  await expectOpen(page, all[1]);
});

test('moves with a click on the edge of the next sheet', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the edge is too narrow to press on a phone');
  await page.goto(talk);
  const all = await ids(page);
  const { width, height } = page.viewportSize()!;
  await page.mouse.click(width - 8, height / 2);
  await expectOpen(page, all[1]);
  await page.mouse.click(8, height / 2);
  await expectOpen(page, all[0]);
});

test('moves with a click on a mark, also to a slide further away', async ({ page, isMobile }) => {
  await page.goto(talk);
  const all = await ids(page);
  const marks = page.locator('.marks i');
  // A screen reader and the Tab key have the buttons.
  await expect(page.locator('.marks')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.marks').locator('a, button, [tabindex]')).toHaveCount(0);
  // The last one is the open slide's own.
  for (const at of [7, 2, 2]) {
    const { x, y, width } = (await marks.nth(at).boundingBox())!;
    // Not on the thin line itself.
    await page.mouse.click(x + width / 2, y + 9);
    // They're too narrow for a finger.
    if (isMobile) return expectOpen(page, all[0]);
    await expectOpen(page, all[at]);
    await expect(page).toHaveURL(`${talk}#${all[at]}`);
    await expect(marks.nth(at)).toHaveCSS('cursor', 'pointer');
    await expect(marks.nth(at)).toHaveAttribute('title', await open(page).locator('h1, h2').innerText());
  }
});

test('a mark can be clicked only where each has enough room', async ({ page, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes, so once is enough');
  for (const [width, height, room] of [
    [1366, 620, true],
    [1300, 685, true],
    [1920, 950, true],
    [1024, 768, true],
    [800, 1200, true],
    [844, 340, false],
    [390, 844, false],
    [360, 600, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(talk);
    await page.evaluate(() => document.fonts.ready);
    // Does a click reach each one in every corner of the 24 pixels around it?
    const reached = await page.locator('.marks i').evaluateAll((marks) =>
      marks.map((mark) => {
        const { left, right, top, bottom } = mark.getBoundingClientRect();
        const [x, y] = [(left + right) / 2, (top + bottom) / 2];
        return [-11, 11].every((across) =>
          [-11, 11].every((down) => document.elementFromPoint(x + across, y + down) === mark),
        );
      }),
    );
    expect([...new Set(reached)], `${width}x${height}`).toEqual([room]);
  }
});

test('the bar lines up with the sheet on a wide screen', async ({ page, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes, so once is enough');
  for (const [width, height] of [
    [1920, 1080],
    [2560, 1440],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(talk);
    await page.evaluate(() => document.fonts.ready);
    const all = await ids(page);
    // Back is missing on the first slide and Next on the last, but both keep their place.
    for (const id of [all[0], all[5], all.at(-1)!]) {
      await page.goto(`${talk}#${id}`);
      await expectOpen(page, id);
      const off = await open(page).evaluate((slide) => {
        const edges = (name: string) => document.querySelector(name)!.getBoundingClientRect();
        const middle = ({ left, right }: DOMRect) => (left + right) / 2;
        const sheet = slide.getBoundingClientRect();
        return {
          back: edges('.back').left - sheet.left,
          count: middle(edges('.where')) - middle(sheet),
          marks: middle(edges('.marks')) - middle(sheet),
          next: edges('.next').right - sheet.right,
        };
      });
      for (const [part, pixels] of Object.entries(off)) {
        expect.soft(Math.abs(pixels), `${part} on ${id} at ${width}x${height}`).toBeLessThanOrEqual(1);
      }
    }
  }
});

test('moves when a mouse drags or flicks it, one slide at a time', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a mouse');
  await page.goto(`${talk}#needs`);
  const all = await ids(page);
  const at = all.indexOf('needs');
  await expectOpen(page, all[at]);
  await drag(page, -0.45);
  await expectOpen(page, all[at + 1]);
  await expect(page).toHaveURL(`${talk}#${all[at + 1]}`);
  // It ends on the edge of the next sheet, where a click would go forward again.
  await drag(page, 0.49);
  await expectOpen(page, all[at]);
  // Too short, unless it's quick.
  await drag(page, -0.05);
  await expectOpen(page, all[at]);
  await drag(page, -0.05, { slowly: false });
  await expectOpen(page, all[at + 1]);
  // Let go outside the window.
  await drag(page, 0.6);
  await expectOpen(page, all[at]);
  // There's nothing after the last one.
  await page.goto(`${talk}#${all.at(-1)}`);
  await expectOpen(page, all.at(-1)!);
  await drag(page, -0.4);
  await expectOpen(page, all.at(-1)!);
});

test('the row follows a mouse, and words can still be selected', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a mouse');
  await page.goto(`${talk}#needs`);
  await expectOpen(page, 'needs');
  const selected = () => page.evaluate(() => getSelection()!.toString());
  const place = () => open(page).evaluate((slide) => slide.getBoundingClientRect().left);
  const before = await place();

  const words = (await open(page).locator('p').first().boundingBox())!;
  await page.mouse.move(words.x + 2, words.y + 12);
  await page.mouse.down();
  await page.mouse.move(words.x + 300, words.y + 12, { steps: 8 });
  expect(await place()).toBe(before);
  await page.mouse.up();
  await expectOpen(page, 'needs');
  expect(await selected()).toMatch(/^Bill splitter is/);
  await page.evaluate(() => getSelection()!.empty());

  const { x, y, width, height } = (await open(page).boundingBox())!;
  await page.mouse.move(x + width / 2, y + height - 6);
  await expect(open(page)).toHaveCSS('cursor', 'grab');
  await page.mouse.down();
  await page.mouse.move(x + width / 2 - 200, words.y, { steps: 8 });
  await expect.poll(place).toBeCloseTo(before - 200, 0);
  expect(await selected()).toBe('');
  await page.mouse.up();
  await expectOpen(page, 'apply');
});

test('opens the slide that a shared address names, and Back leaves the talk', async ({ page }) => {
  await page.goto('/projects/');
  await page.goto(talk);
  const all = await ids(page);
  await page.goto('about:blank');
  await page.goto(`${talk}#${all[4]}`);
  await expectOpen(page, all[4]);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await button(page, 'Next').click();
  await expectOpen(page, all[5]);
  await button(page, 'Next').click();
  await expectOpen(page, all[6]);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');

  await page.goto(`${talk}#no-such-slide`);
  await expectOpen(page, all[0]);
});

test('a link to another slide opens it, and Back returns from it', async ({ page }) => {
  await page.goto(talk);
  const [first] = await ids(page);
  const from = await page.locator(`.slide:has(a[href$="#${first}"])`).first().getAttribute('id');
  await page.goto('about:blank');
  await page.goto(`${talk}#${from}`);
  const link = open(page).locator(`a[href$="#${first}"]`);
  for (const follow of [() => link.click(), () => link.press('Enter')]) {
    await follow();
    await expectOpen(page, first);
    await page.goBack();
    await expectOpen(page, from!);
  }
});

test('changes slides without moving when reduced motion is on', async ({ page }) => {
  await page.goto(talk);
  const step = (press: string) =>
    page.evaluate(async (press) => {
      const track = document.querySelector('.track')!;
      const before = track.scrollLeft;
      document.querySelector<HTMLElement>(press)!.click();
      const after = track.scrollLeft;
      // Long enough for a slide that is further away.
      await new Promise((done) => setTimeout(done, 2000));
      return { jumps: after !== before, moves: track.scrollLeft !== after };
    }, press);
  const mark = '.marks :nth-child(6)';
  expect(await step('.next')).toEqual({ jumps: false, moves: true });
  expect(await step(mark)).toEqual({ jumps: false, moves: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await step('.back')).toEqual({ jumps: true, moves: false });
  expect(await step(mark)).toEqual({ jumps: true, moves: false });
});

test('a drag also changes slides without moving when reduced motion is on', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'needs a mouse');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(talk);
  const all = await ids(page);
  await expectOpen(page, all[0]);
  await drag(page, -0.3);
  const soon = await page.evaluate(async () => {
    for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
    return document.querySelector('.track')!.scrollLeft;
  });
  await expectOpen(page, all[1]);
  await page.waitForTimeout(500);
  expect(await page.locator('.track').evaluate((track) => track.scrollLeft)).toBe(soon);
});

test('has no accessibility violations on any slide', async ({ page }) => {
  await page.goto(talk);
  for (const id of await ids(page)) {
    await page.goto(`${talk}#${id}`);
    await expectOpen(page, id);
    // By its attributes, because Playwright takes the level of an h2 from its name alone.
    await expect(open(page).locator('h1, [role="heading"][aria-level="1"]')).toHaveCount(1);
    // The keyboard can always stop on the slide, to scroll it or to read on from it.
    await expect(open(page).locator('a').or(page.locator('.slide[tabindex="0"]'))).not.toHaveCount(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => ({ id, where: nodes.map((n) => n.target) })), id).toEqual(
      [],
    );
  }
});

test('goes full screen where the browser can', async ({ page, isMobile }) => {
  await page.goto(talk);
  // There's no room for the button on a phone.
  if (isMobile) return expect(button(page, 'Full screen')).toBeHidden();
  const isFull = () => page.evaluate(() => document.fullscreenElement?.className ?? '');
  await button(page, 'Full screen').click();
  await expect.poll(isFull).toContain('talk');
  await page.keyboard.press('ArrowRight');
  await expectOpen(page, (await ids(page))[1]);
  await button(page, 'Exit full screen').click();
  await expect.poll(isFull).toBe('');
  await expectOpen(page, (await ids(page))[1]);

  await page.addInitScript(() =>
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => undefined }),
  );
  await page.reload();
  await expect(button(page, 'Next')).toBeVisible();
  await expect(button(page, 'Full screen')).toBeHidden();
});

/** Where the words of the open slide end, compared with what can be seen of it. */
const fit = (page: Page) =>
  open(page).evaluate((slide) => {
    const words = document.createRange();
    words.selectNodeContents(slide.querySelector('.sheet')!);
    const { top, bottom } = words.getBoundingClientRect();
    const sheet = slide.getBoundingClientRect();
    const bar = document.querySelector('.bar')!.getBoundingClientRect();
    return {
      isCut: top < sheet.top || bottom > Math.min(sheet.bottom, bar.top) + 0.5,
      isBarSeen: bar.top >= sheet.bottom && bar.bottom <= innerHeight + 1,
      // A little can be left when the sheet is a part of a pixel taller.
      scrolls: slide.scrollHeight - slide.clientHeight > 2,
      isWide: slide.scrollWidth > slide.clientWidth,
      isPageWide: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      saysMore: !document.querySelector<HTMLElement>('.below')!.hidden,
    };
  });

const whole = {
  isCut: false,
  isBarSeen: true,
  scrolls: false,
  isWide: false,
  isPageWide: false,
  saysMore: false,
};

test('every slide fits the screens it was made for', async ({ page, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes, so once is enough');
  // The tablet and the laptop's browser that a slide once didn't fit, and the smallest phone.
  for (const [width, height] of [
    [1318, 696],
    [1366, 620],
    [1920, 950],
    [800, 1200],
    [390, 660],
    [360, 600],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(talk);
    await page.evaluate(() => document.fonts.ready);
    for (const id of await ids(page)) {
      await page.goto(`${talk}#${id}`);
      await expectOpen(page, id);
      expect(await fit(page), `${id} at ${width}x${height}`).toEqual(whole);
    }
  }
});

test('a slide that cannot fit scrolls above the bar, and says so', async ({ page, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes, so once is enough');
  for (const [width, height, text] of [
    [844, 340, '100%'],
    [1280, 720, '200%'],
    [390, 844, '200%'],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`${talk}#apply`);
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), text);
    await expect.poll(() => fit(page), `${width}x${height}`).toEqual({
      ...whole,
      isCut: true,
      scrolls: true,
      saysMore: true,
    });
    const more = button(page, 'More below');
    // It goes away at the end of the slide, where the last words can be read.
    for (let press = 0; press < 20 && (await more.isVisible()); press++) {
      const before = await open(page).evaluate((slide) => slide.scrollTop);
      await more.click();
      await expect.poll(() => open(page).evaluate((slide) => slide.scrollTop)).toBeGreaterThan(before);
      await page.waitForTimeout(400);
    }
    await expect(more).toBeHidden();
    await expect(open(page)).toBeFocused();
    await expect(open(page).locator('.sheet > :last-child')).toBeInViewport({ ratio: 1 });
  }
});

test('defaults to slides and switches cleanly to a readable text view and back', async ({ page }) => {
  await page.goto(talk);
  const all = await ids(page);
  await expectOpen(page, all[0]);
  await expect(page.locator('.talk')).toHaveClass(/\bdeck\b/);

  const toText = page.getByRole('button', { name: 'Read it as text' });
  await expect(toText).toBeVisible();
  await toText.click();

  await expect(page.locator('.talk')).not.toHaveClass(/\bdeck\b/);
  let above = 0;
  for (const slide of await slides(page).all()) {
    await expect(slide.locator('.sheet')).toBeVisible();
    const { y, height } = (await slide.boundingBox())!;
    expect(y).toBeGreaterThanOrEqual(above - 1);
    above = y + height;
  }
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);

  const toSlides = page.getByRole('button', { name: 'See the slides' });
  await expect(toSlides).toBeFocused();
  await toSlides.click();
  await expect(page.locator('.talk')).toHaveClass(/\bdeck\b/);
  await expectOpen(page, all[0]);
});

test('keeps focus on screen from a later slide and ignores hashchange in text view', async ({
  page,
}) => {
  await page.goto(talk);
  const all = await ids(page);
  await page.goto(`${talk}#${all[4]}`);
  await expectOpen(page, all[4]);

  await page.getByRole('button', { name: 'Read it as text' }).click();
  await expect(page.locator('.talk')).not.toHaveClass(/\bdeck\b/);
  await expect(slides(page).nth(4)).toBeFocused();
  await expect(slides(page).nth(4)).toBeInViewport();

  await page.evaluate((id) => {
    location.hash = `#${id}`;
  }, all[1]);
  await expect(page.locator('.slide[inert]')).toHaveCount(0);
  await expect(slides(page).nth(4).locator('.sheet')).toBeVisible();
  await expect(slides(page).nth(1).locator('.sheet')).toBeVisible();

  await page.getByRole('button', { name: 'See the slides' }).click();
  await expect(page.locator('.talk')).toHaveClass(/\bdeck\b/);
  await expectOpen(page, all[4]);
});

test('shows every slide in order with JavaScript off, and no controls', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${baseURL}${talk}`);
  let above = 0;
  for (const slide of await slides(page).all()) {
    await expect(slide.locator('.sheet')).toBeVisible();
    const { y, height } = (await slide.boundingBox())!;
    expect(y).toBeGreaterThanOrEqual(above);
    above = y + height;
  }
  await expect(page.locator('.talk button')).not.toHaveCount(0);
  for (const control of await page.locator('.bar, .talk button').all()) {
    await expect(control).toBeHidden();
  }
  await context.close();
});

test('prints every slide on a sheet of its own, whichever is open', async ({ page }) => {
  await page.goto(talk);
  const all = await ids(page);
  for (const id of [all[0], all[4], all.at(-1)!]) {
    await page.goto(`${talk}#${id}`);
    await expectOpen(page, id);
    expect(count(await page.pdf({ format: 'A4', preferCSSPageSize: true }))).toBe(all.length);

    await page.emulateMedia({ media: 'print' });
    for (const slide of await slides(page).all()) {
      for (const words of await slide.locator('h1, h2, p, dd').all()) await expect(words).toBeVisible();
    }
    for (const control of await page.locator('.bar, .talk button').all()) {
      await expect(control).toBeHidden();
    }
    // The address moved the focus to this slide, which shouldn't leave a frame on paper.
    await expect(open(page)).toHaveCSS('outline-style', 'none');
    // Not 'screen', which the next sheet of paper would then use as well.
    await page.emulateMedia({ media: null });
    await expectOpen(page, id);
  }
});

test("only the talk, the blueprint, the lab and Cluesday's demo load a script", () => {
  const pages = readdirSync('dist', { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => file.endsWith('.html'));
  expect(pages.length).toBeGreaterThan(10);
  const withScript = pages.filter((file) => /<script|\.m?js\b/i.test(readFileSync(`dist/${file}`, 'utf8')));
  expect(withScript.toSorted()).toEqual([
    'blueprint/index.html',
    'lab/cluesday/index.html',
    'lab/index.html',
    'talks/architect-typist/index.html',
  ]);
});
