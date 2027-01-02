import { readdirSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { cropOf, glassIn, inFront, monitors, placeFor, PLACES, type Vector } from '../../src/lab/camera';

// In the order on the page. Without a script, each label, monitor and link to try one goes
// straight to its demo, and Architect-Typist's goes to its slides.
const projects = [
  { id: 'bill-splitter', demo: 'https://split.aakarsh.app/demo' },
  { id: 'qui7', demo: 'https://qui7.aakarsh.app/rules/' },
  { id: 'vanshavali', demo: 'https://vanshavali.aakarsh.app/mock' },
  { id: 'cluesday', demo: 'https://cluesday.aakarsh.app/demo' },
  { id: 'architect-typist', demo: '/talks/architect-typist/' },
].map((project) => ({
  ...project,
  name: readFileSync(`src/content/projects/${project.id}.md`, 'utf8').match(/^name: (.+?)\s*$/m)![1],
}));

const main = (page: Page) => page.getByRole('main');
const list = (page: Page) => main(page).getByRole('list');
const room = (page: Page) => main(page).getByRole('img', { name: /computer lab/ });
const label = (page: Page, id: string) => page.locator(`#${id} .label`);
const monitor = (page: Page, id: string) => page.locator(`#${id} .monitor`);

/** Phones upright and on their side, tablets, laptops and wide screens, as in lab-camera.test.ts. */
const SIZES = [
  [320, 568],
  [360, 640],
  [390, 844],
  [430, 932],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
] as const;

/** The room fills the window, with the picture that's for its shape. */
async function expectFilled(page: Page, width: number, height: number) {
  const size = `${width}x${height}`;
  const place = placeFor(width, height);
  // Another picture can arrive later than the change that it's for.
  await expect(room(page), size).toHaveJSProperty('complete', true);
  await expect
    .poll(() => room(page).evaluate((img: HTMLImageElement) => img.naturalWidth < img.naturalHeight), { message: size })
    .toBe(place === PLACES.tall);
  await expect(room(page)).toHaveCSS('object-fit', 'cover');
  for (const part of [view(page), room(page), ...(await canvas(page).all())]) {
    const { x, y, width: across, height: down } = (await part.boundingBox())!;
    for (const [value, whole] of [[x, 0], [y, 0], [across, width], [down, height]]) expect(value, size).toBeCloseTo(whole, 1);
  }

  // Each monitor's link is over its monitor.
  const crop = cropOf(place, width, height);
  for (const [at, { x, y, ...part }] of monitors(place).entries()) {
    const link = monitor(page, projects[at].id);
    const box = (await link.boundingBox())!;
    // The camera in the room is never quite still, and the links go with it.
    const [right, down] = await link.evaluate((a) =>
      ['x', 'y'].map((side) => parseFloat(a.closest('li')!.style.getPropertyValue(`--move-${side}`) || '0') / 100),
    );
    const expected = [
      ((x + right - crop.x) / crop.width) * width,
      ((y + down - crop.y) / crop.height) * height,
      (part.width / crop.width) * width,
      (part.height / crop.height) * height,
    ];
    for (const [i, value] of [box.x, box.y, box.width, box.height].entries()) {
      expect(Math.abs(value - expected[i]), `monitor ${at + 1} at ${size}`).toBeLessThan(1);
    }
  }
}

/** Which of the words, links and monitors over the room are on top of each other, or not
    whole on the page. With larger text, only the monitors may be behind something. */
const crowded = (page: Page, monitors = true) =>
  page.evaluate((monitors) => {
    const words = '.home span, nav li a, h1, .experimental, .first, summary, .label, body > footer a';
    const all = [...document.querySelectorAll(monitors ? `${words}, .monitor` : words)]
      .filter((element) => element.checkVisibility())
      .map((element) => ({
        name: `${element.className || element.tagName} ${element.textContent!.trim().slice(0, 12)}`,
        box: element.getBoundingClientRect(),
      }));
    const { scrollHeight, clientWidth } = document.documentElement;
    const problems = all
      // A page's height is a whole number of pixels, and a link's isn't.
      .filter(({ box }) => box.left < 0 || box.top < 0 || box.right > clientWidth || box.bottom > scrollHeight + 1)
      .map(({ name }) => `${name} is cut off`);
    for (const [i, { name, box }] of all.entries()) {
      for (const other of all.slice(i + 1)) {
        const across = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
        const down = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
        if (across > 0.5 && down > 0.5) problems.push(`${name} is over ${other.name}`);
      }
    }
    return { count: all.length, problems };
  }, monitors);

/** How much further the page goes than the window. */
const scrolls = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, scrollHeight } = document.documentElement;
    return [scrollWidth - innerWidth, scrollHeight - innerHeight];
  });

/** Everything fits over the room at once. */
async function expectFits(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await expectFilled(page, width, height);
  const size = `${width}x${height}`;
  expect(await scrolls(page), size).toEqual([0, 0]);
  const { count, problems } = await crowded(page);
  expect(problems, size).toEqual([]);
  // The tile, five links at the top, the title, Experimental, About this room, five labels,
  // five monitors and five links at the bottom, and the opening where there's height for it.
  const low = height <= 480 || (width <= 560 && height <= 592);
  expect(count, size).toBe(low ? 24 : 25);
}

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('has the five projects in order, each with a link to try it and one to read about it', async ({
    page,
    baseURL,
  }) => {
    // The other sites aren't opened here, and the page doesn't ask them for anything.
    const elsewhere: string[] = [];
    await page.route(
      (url) => url.origin !== baseURL,
      (route) => {
        elsewhere.push(route.request().url());
        return route.abort();
      },
    );
    const response = await page.goto('/lab/');
    expect(response?.status()).toBe(200);
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(projects.map(({ name }) => name));

    const items = list(page).getByRole('listitem');
    await expect(items).toHaveCount(projects.length);
    for (const [at, { id, name, demo }] of projects.entries()) {
      const item = items.nth(at);
      await expect(item).toHaveAttribute('id', id);
      await expect(item.getByRole('heading', { level: 2 })).toHaveText(name);

      // Its label over the room, and the two links of the list.
      const links = item.getByRole('link');
      await expect(links).toHaveCount(3);
      await expect(links.nth(0)).toHaveText(new RegExp(`^${name}`));
      await expect(links.nth(0)).toHaveAttribute('href', demo);
      await expect(links.nth(1)).toHaveAttribute('href', demo);
      await expect(links.nth(2)).toHaveAttribute('href', `/projects/${id}/`);
      await expect(links.nth(2)).toHaveText(new RegExp(`${name}$`));
      for (const link of await links.all()) {
        await expect(link).toBeVisible();
        // Easy to hit with a finger.
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
    // Heard on their own, no two links sound the same.
    const names = await list(page).getByRole('link').allInnerTexts();
    expect(new Set(names).size).toBe(projects.length * 3);
    expect(elsewhere).toEqual([]);
  });

  test('opens on the picture of the room, and says that it is an experiment', async ({ page }) => {
    await page.goto('/lab/');
    await expect(room(page)).toBeInViewport({ ratio: 1 });
    expect(await room(page).evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth))).toBeGreaterThan(0);
    await expect(main(page).getByRole('heading', { level: 1 })).toBeInViewport();
    await expect(main(page).getByText('Experimental', { exact: true })).toBeInViewport();

    // It fills the window, and the list is below it.
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await expectFilled(page, width, height);
      const headings = await main(page).getByRole('heading', { level: 2 }).all();
      for (const heading of headings) expect((await heading.boundingBox())!.y).toBeGreaterThan(height);
    }
  });

  // One test for each, and no tab is left open. Every tab is a program of its own, and with
  // eight of them and little memory free, a new one took up to 11 seconds to be ready.
  for (const { id, name, demo } of projects) {
    test(`the label and the monitor of ${name} both go to its demo`, async ({ page, context }) => {
      await context.route('https://**', (route) => route.fulfill({ body: 'A demo' }));
      for (const link of [label(page, id), monitor(page, id)]) {
        await page.goto('/lab/');
        if (demo.startsWith('/')) {
          await link.click();
          await expect(page).toHaveURL(demo);
          continue;
        }
        const opening = context.waitForEvent('page');
        await link.click();
        const tab = await opening;
        await expect(tab).toHaveURL(demo);
        await tab.close();
      }
    });
  }

  test("goes to one project at that project's address", async ({ page }) => {
    for (const { id, name } of projects) {
      await page.goto(`/lab/#${id}`);
      await expect(main(page).getByRole('heading', { level: 2, name, exact: true })).toBeInViewport();
      await expect(list(page).locator(':target')).toHaveAttribute('id', id);
    }
  });

  test('warns that Cluesday can be slow to start, beside its link', async ({ page }) => {
    await page.goto('/lab/');
    await expect(page.locator('#cluesday')).toContainText('20 seconds');
  });
});

test('paper shows where each link goes', async ({ page }) => {
  await page.goto('/lab/');
  await page.emulateMedia({ media: 'print' });
  for (const { id, demo } of projects) {
    const addresses = await page
      .locator(`#${id} [data-address]`)
      .evaluateAll((all) => all.map((element) => getComputedStyle(element, '::after').content));
    const shown = demo.startsWith('/') ? `me.aakarsh.app${demo}` : demo.replace('https://', '');
    expect(addresses).toEqual([`" ${shown}"`, `" me.aakarsh.app/projects/${id}/"`]);
  }
});

test.describe('the layout', () => {
  test('fits every screen with the still picture, and after a turn', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lab/');
    for (const [width, height] of SIZES) await expectFits(page, width, height);
    for (const [width, height] of [[390, 844], [844, 390], [390, 844]]) await expectFits(page, width, height);
  });

  test('fits every screen with the room, and after a turn', async ({ page }) => {
    await graphics(page, { empty: true });
    await enter(page);
    await settled(page, 'on');
    for (const [width, height] of [...SIZES, [390, 844], [844, 390], [390, 844]] as const) {
      await expectFits(page, width, height);
      // What's drawn has the same shape as the window. The browser tells the room about its new
      // size in a picture of its own, which the clock of the test doesn't wait for.
      const off = () => canvas(page).evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.height / (innerWidth / innerHeight) - 1);
      await expect
        .poll(() => page.clock.runFor(50).then(off).then(Math.abs), { message: `${width}x${height}`, intervals: [20] })
        .toBeLessThan(0.01);
    }
    await expect(view(page)).toHaveAttribute('data-room', 'on');
  });

  test('with larger text the room grows, and nothing is on top of anything else', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lab/');
    for (const size of ['150%', '200%', '250%']) {
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), size);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        const at = `${width}x${height}, ${size}`;
        expect((await crowded(page, false)).problems, at).toEqual([]);
        const [across, down] = await scrolls(page);
        expect(across, at).toBeLessThanOrEqual(0);
        const box = (await view(page).boundingBox())!;
        expect(Math.abs(box.height - height - down), at).toBeLessThanOrEqual(1);
      }
    }
  });

  test('About this room opens the rest of the opening, and all of it where there is little height', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lab/');
    const experiment = main(page).getByText('This page is an experiment.').filter({ visible: true });
    const school = main(page).getByText('The computer lab at my school');
    const about = main(page).getByText('About this room');
    for (const [width, height, low] of [[390, 844, false], [1280, 720, false], [844, 390, true]] as const) {
      await page.setViewportSize({ width, height });
      await expect(experiment).toHaveCount(low ? 0 : 1);
      await expect(school).toBeHidden();
      await about.click();
      await expect(experiment).toHaveCount(1);
      await expect(school).toBeVisible();
      // Nothing lies over it.
      for (const text of [experiment, school]) {
        await text.scrollIntoViewIfNeeded();
        const isOnTop = await text.evaluate((p) => {
          const { left, right, top, bottom } = p.getBoundingClientRect();
          return [top + 4, (top + bottom) / 2, bottom - 4].every((y) =>
            p.contains(document.elementFromPoint((left + right) / 2, y)),
          );
        });
        expect(isOnTop, `${width}x${height}`).toBe(true);
      }
      await about.click();
    }
  });

  /** The lowest contrast of each piece of text over the room with the lightest spot behind it. */
  async function contrasts(page: Page) {
    const texts = await page.evaluate(() => {
      const all: { text: string; colour: string; boxes: number[][] }[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const element = walker.currentNode.parentElement!;
        const text = walker.currentNode.textContent!.trim();
        if (!text || !element.checkVisibility() || element.closest('.skip, .new-tab, script, style, noscript')) continue;
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        const boxes = [...range.getClientRects()].map(({ x, y, width, height }) => [x, y, width, height]);
        all.push({ text, colour: getComputedStyle(element).color, boxes });
      }
      return all;
    });
    // The same page without its words.
    const hide = await page.addStyleTag({ content: 'body * { color: transparent !important }' });
    const behind = (await page.screenshot({ scale: 'css' })).toString('base64');
    await hide.evaluate((style) => style.parentNode!.removeChild(style));
    return page.evaluate(
      async ({ texts, behind }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${behind}`;
        await image.decode();
        const sheet = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })!;
        sheet.drawImage(image, 0, 0);
        const light = (rgb: ArrayLike<number>) =>
          [0.2126, 0.7152, 0.0722].reduce((sum, share, i) => {
            const part = rgb[i] / 255;
            return sum + share * (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
          }, 0);
        return texts.map(({ text, colour, boxes }) => {
          let lightest = 0;
          for (const [x, y, width, height] of boxes) {
            const { data } = sheet.getImageData(x, y, Math.ceil(width), Math.ceil(height));
            for (let i = 0; i < data.length; i += 4) lightest = Math.max(lightest, light(data.subarray(i, i + 3)));
          }
          return { text: text.slice(0, 30), ratio: (light(colour.match(/[\d.]+/g)!.map(Number)) + 0.05) / (lightest + 0.05) };
        });
      },
      { texts, behind },
    );
  }

  async function expectContrast(page: Page, at: string) {
    const all = await contrasts(page);
    expect(all.length).toBeGreaterThan(17);
    expect(all.filter(({ ratio }) => ratio < 4.5), at).toEqual([]);
  }

  test('its words have enough contrast with the lightest spot of the picture behind them', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lab/');
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await expectFilled(page, width, height);
      await room(page).evaluate((img: HTMLImageElement) => img.decode());
      await expectContrast(page, `${width}x${height}`);
      await main(page).getByText('About this room').click();
      await expectContrast(page, `${width}x${height}, with the rest of the opening`);
      await main(page).getByText('About this room').click();
    }
  });

  for (const [width, height] of [[390, 844], [844, 390], [1280, 720]]) {
    test(`its words have enough contrast with the lightest spot of the room, at ${width}x${height}`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height });
      await graphics(page);
      await enter(page);
      await settled(page, 'on');
      // Drawn in software it can take longer than the usual five seconds.
      await expect(canvas(page)).toHaveCSS('opacity', '1', { timeout: 30_000 });
      await expectContrast(page, `${width}x${height}`);
    });
  }
});

test('a monitor is a second way to its label, for a mouse or a finger only', async ({ page }) => {
  await page.goto('/lab/');
  await expect(list(page).getByRole('link')).toHaveCount(projects.length);
  for (const { id, demo } of projects) {
    const attributes = (link: ReturnType<typeof label>) =>
      link.evaluate((a) => ['href', 'target', 'rel'].map((name) => a.getAttribute(name)));
    expect(await attributes(monitor(page, id))).toEqual(await attributes(label(page, id)));
    await expect(monitor(page, id)).toHaveAttribute('href', demo);
    await expect(monitor(page, id)).toHaveAttribute('aria-hidden', 'true');
    await expect(monitor(page, id)).toHaveAttribute('tabindex', '-1');
  }
});

test('pointing at a label or its monitor lights up the label, and no other', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A finger points at nothing');
  await page.goto('/lab/');
  const lit = () =>
    page
      .locator('.label')
      .evaluateAll((all) =>
        all
          .filter((element) => getComputedStyle(element).backgroundColor === 'rgb(255, 243, 214)')
          .map((element) => element.closest('li')!.id),
      );
  for (const [width, height] of [[1280, 720], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await page.mouse.move(2, height / 2);
    expect(await lit()).toEqual([]);
    for (const { id } of projects) {
      await label(page, id).hover();
      expect(await lit()).toEqual([id]);
      await monitor(page, id).hover();
      expect(await lit()).toEqual([id]);
      await expect(monitor(page, id)).toHaveCSS('cursor', 'pointer');
    }
  }
});

/** The most that any part of a colour differs between two pictures, out of 255. */
function difference(page: Page, pictures: Buffer[]) {
  return page.evaluate(
    async (pictures) => {
      const [one, other] = await Promise.all(
        pictures.map(async (picture) => {
          const image = new Image();
          image.src = `data:image/png;base64,${picture}`;
          await image.decode();
          const sheet = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
          sheet.drawImage(image, 0, 0);
          return sheet.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      return one.reduce((most, part, i) => Math.max(most, Math.abs(part - other[i])), 0);
    },
    pictures.map((picture) => picture.toString('base64')),
  );
}

/** How light each dot of a part of the page is, from 0 to 255, row by row. */
async function lights(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const picture = (await page.screenshot({ clip, scale: 'css' })).toString('base64');
  return page.evaluate(async (picture) => {
    const image = new Image();
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    const { width, height } = image;
    const sheet = new OffscreenCanvas(width, height).getContext('2d')!;
    sheet.drawImage(image, 0, 0);
    const { data } = sheet.getImageData(0, 0, width, height);
    const rows = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => {
        const at = (y * width + x) * 4;
        return 0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2];
      }),
    );
    return rows;
  }, picture);
}

const mean = (all: number[]) => all.reduce((sum, value) => sum + value, 0) / all.length;

/** How light the glass of each monitor is, without its edges. Only the lightest quarter of it
    counts, because some pages are dark. */
async function glasses(page: Page) {
  const all: number[] = [];
  for (const { id } of projects) {
    const { x, y, width, height } = (await monitor(page, id).boundingBox())!;
    const clip = { x: x + width * 0.25, y: y + height * 0.2, width: width * 0.5, height: height * 0.45 };
    const sorted = (await lights(page, clip)).flat().sort((a, b) => b - a);
    all.push(mean(sorted.slice(0, sorted.length / 4)));
  }
  return all;
}

/** Only one monitor is brighter than at rest, or none. */
async function expectLit(page: Page, rest: number[], id: string | undefined, when: string) {
  for (const [at, light] of (await glasses(page)).entries()) {
    const message = `${projects[at].id}, ${when}`;
    if (projects[at].id === id) expect(light / rest[at], message).toBeGreaterThan(1.15);
    else expect(Math.abs(light / rest[at] - 1), message).toBeLessThan(0.05);
  }
}

/** Goes through every way to choose a monitor. `settle` waits until the light has changed. */
async function expectEachLights(page: Page, settle: () => Promise<unknown>) {
  const away = () => page.mouse.move(2, page.viewportSize()!.height * 0.75);
  await away();
  await settle();
  const rest = await glasses(page);
  for (const { id } of projects) {
    for (const [when, part] of [['pointed at', monitor(page, id)], ['with its label pointed at', label(page, id)]] as const) {
      await part.hover();
      await settle();
      await expectLit(page, rest, id, when);
    }
  }
  await away();
  await settle();
  await expectLit(page, rest, undefined, 'with the mouse gone');

  await page.getByText('About this room').focus();
  for (const { id } of projects) {
    await page.keyboard.press('Tab');
    await expect(label(page, id)).toBeFocused();
    await settle();
    await expectLit(page, rest, id, 'with the Tab key at its label');
  }
  // The last thing that somebody did counts, and the label still has focus after that.
  await monitor(page, 'qui7').hover();
  await settle();
  await expectLit(page, rest, 'qui7', 'pointed at while another has focus');
  await away();
  await settle();
  await expectLit(page, rest, 'architect-typist', 'with focus, and the mouse gone');
  await page.keyboard.press('Tab');
  await settle();
  await expectLit(page, rest, undefined, 'with focus on the next link');
}

test.describe('the chosen monitor', () => {
  for (const [width, height] of [[1280, 720], [844, 390], [390, 844]]) {
    test(`is the only bright one in the still picture, at ${width}x${height}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/lab/');
      await page.setViewportSize({ width, height });
      await expectFilled(page, width, height);
      await room(page).evaluate((img: HTMLImageElement) => img.decode());
      await expectEachLights(page, async () => {});
    });
  }

  test('is the only bright one in the room', async ({ page }) => {
    test.setTimeout(300_000);
    if (page.viewportSize()!.width > 390) await page.setViewportSize({ width: 844, height: 390 });
    await graphics(page);
    // What the shader is told about the five screens.
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const { uniform1fv } = gl;
      gl.uniform1fv = function (place, values, ...rest) {
        Object.assign(window, { power: [...values] });
        return uniform1fv.call(this, place, values, ...rest);
      };
    });
    await enter(page);
    await settled(page, 'on');
    await expect(canvas(page)).toHaveCSS('opacity', '1', { timeout: 30_000 });
    const power = await page.evaluate(() => (window as unknown as { power: number[] }).power);
    expect(power).toHaveLength(projects.length);
    expect(new Set(power).size).toBe(1);
    await expectEachLights(page, () => draw(page, LIGHT));
  });

  test('stays bright after its window is closed, until something else is touched', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'Needs a finger');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lab/');
    await room(page).evaluate((img: HTMLImageElement) => img.decode());
    const rest = await glasses(page);
    for (const { id } of projects) {
      for (const part of [monitor(page, id), label(page, id)]) {
        await part.tap();
        await expect(opened(page)).toBeVisible();
        await button(page, 'Close').tap();
        await expect(opened(page)).toBeHidden();
        await expectLit(page, rest, id, 'after a tap');
      }
    }
    await page.touchscreen.tap(195, 200);
    await expectLit(page, rest, undefined, 'after a tap on the room');
  });

  test.describe('with JavaScript off', () => {
    test.use({ javaScriptEnabled: false });
    test('is bright too, in the still picture', async ({ page, isMobile }) => {
      test.skip(isMobile, 'A finger points at nothing');
      await page.goto('/lab/');
      const box = (await monitor(page, 'vanshavali').boundingBox())!;
      const before = await page.screenshot({ clip: box });
      const light = () => page.locator('#vanshavali .monitor').evaluate((a) => getComputedStyle(a, '::before').opacity);
      expect(await light()).toBe('0');
      await monitor(page, 'vanshavali').hover();
      await expect.poll(light).toBe('1');
      expect((await page.screenshot({ clip: box })).equals(before)).toBe(false);
      await expect.poll(() => page.locator('#qui7 .monitor').evaluate((a) => getComputedStyle(a, '::before').opacity)).toBe('0');
    });
  });

  test('has no line or square around it, whether it or its label is pointed at, has focus or is pressed', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lab/');
    for (const [width, height] of [[1280, 720], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await expectFilled(page, width, height);
      await room(page).evaluate((img: HTMLImageElement) => img.decode());
      for (const { id } of projects) {
        const box = (await monitor(page, id).boundingBox())!;
        // The label's own outline comes to 3 pixels above it.
        const [x, y] = [Math.floor(box.x) - 6, Math.ceil(box.y) - 2];
        const clip = { x, y, width: Math.ceil(box.width) + 12, height: Math.ceil(box.height) + 8 };
        await page.mouse.move(2, height / 2);
        await page.evaluate(() => (document.activeElement as HTMLElement).blur());
        const before = await lights(page, clip);
        const expectSoft = async (when: string) => {
          const more = (await lights(page, clip)).map((row, down) => row.map((light, across) => light - before[down][across]));
          // How much the light changes from one dot to the next, at the edge of the monitor and
          // around it. Its glass starts further in.
          let sharpest = 0;
          for (const [down, row] of more.entries()) {
            for (const [across, light] of row.entries()) {
              if (across > 6 && across < row.length - 7 && down > 2 && down < more.length - 7) continue;
              for (const next of [row[across + 1], more[down + 1]?.[across]]) {
                if (next !== undefined) sharpest = Math.max(sharpest, Math.abs(next - light));
              }
            }
          }
          const message = `${id}, ${when}, at ${width}x${height}`;
          expect(sharpest, message).toBeLessThan(14);
          expect(Math.min(...more.flat()), message).toBeGreaterThan(-4);
          expect(mean(more.flat()), message).toBeGreaterThan(5);
        };

        await label(page, id).hover();
        await expectSoft('with its label pointed at');
        await monitor(page, id).hover();
        await expectSoft('pointed at');
        await page.mouse.down();
        await expectSoft('pressed');
        // Let go somewhere else, so that it isn't opened.
        await page.mouse.move(2, height / 2);
        await page.mouse.up();
        // A key before it, so that the browser shows where the focus is.
        await page.keyboard.press('Shift');
        await monitor(page, id).focus();
        await expectSoft('with focus');
        await label(page, id).focus();
        await expect(label(page, id)).toHaveCSS('outline-style', 'solid');
        await expect(label(page, id)).toHaveCSS('outline-width', '2px');
        await expectSoft('with focus on its label');
      }
    }
  });
});

/** Goes on by a few pictures of the room, as fast as it does by itself. Slower ones would make
    it smaller. Only the last one is really drawn, because in software that takes long. */
async function draw(page: Page, pictures: number) {
  const skip = (skips: boolean) => page.evaluate((skips) => Object.assign(window, { skipsDrawing: skips }), skips);
  await skip(true);
  for (let i = 1; i < pictures; i++) await page.clock.fastForward(30);
  await skip(false);
  await page.clock.fastForward(30);
}

/** How many it takes until the light of a screen has changed. */
const LIGHT = 12;

/** Lights up each screen in turn, and expects that light at the link of its own monitor. */
async function expectLinksOverScreens(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await draw(page, LIGHT);
  for (const { id } of projects) {
    let box = (await monitor(page, id).boundingBox())!;
    // With room beside it, to see where the light is if it's somewhere else. The label is above.
    const x = Math.max(0, Math.floor(box.x - box.width / 2));
    const width = Math.min(page.viewportSize()!.width - x, Math.ceil(box.width * 2));
    const clip = { x, y: Math.ceil(box.y), width, height: Math.floor(box.height) };
    const before = await lights(page, clip);
    await label(page, id).focus();
    await draw(page, LIGHT);
    const after = await lights(page, clip);
    // The camera is never quite still.
    box = (await monitor(page, id).boundingBox())!;
    const more = after.map((row, down) => row.map((light, across) => light - before[down][across]));
    const most = Math.max(...more.flat());
    expect(most, id).toBeGreaterThan(25);
    const columns = more[0].map((_, across) => Math.max(...more.map((row) => row[across]))).map((light) => light > most / 2);
    const middle = x + (columns.indexOf(true) + columns.lastIndexOf(true) + 1) / 2;
    // The middle of its glass, which isn't the middle of a monitor that's seen from the side.
    const glass = await monitor(page, id).evaluate((a) => {
      const corners = getComputedStyle(a, '::before').clipPath.match(/[\d.]+(?=% [\d.]+%)/g)!;
      return corners.reduce((sum, across) => sum + Number(across) / 100, 0) / corners.length;
    });
    expect(Math.abs(middle - box.x - box.width * glass), `the middle of ${id}`).toBeLessThan(4);
    expect(columns.lastIndexOf(true) - columns.indexOf(true), `the width of ${id}`).toBeLessThan(box.width);
  }
}

test('the links stay over the monitors while the camera follows the mouse', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A phone has no mouse');
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await graphics(page);
  await enter(page);
  await settled(page, 'on');
  const places = async () =>
    Promise.all(projects.map(async ({ id }) => [(await monitor(page, id).boundingBox())!, (await label(page, id).boundingBox())!]));
  const before = await places();
  for (const [x, y] of [[1275, 300], [5, 700]]) {
    await page.mouse.move(x, y);
    await draw(page, 90);
    const now = await places();
    for (const [i, [link, words]] of now.entries()) {
      const across = link.x + link.width / 2 - before[i][0].x - before[i][0].width / 2;
      expect(Math.abs(across), projects[i].id).toBeGreaterThan(2);
      // Its label goes with it.
      expect(Math.abs(words.x - before[i][1].x - across), projects[i].id).toBeLessThan(1);
    }
    await expectLinksOverScreens(page);
  }
});

test('the links are over the monitors straight after a turn, before the other picture is there', async ({ page }) => {
  test.setTimeout(180_000);
  await page.route(/room-tall/, () => {});
  await graphics(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await enter(page);
  await settled(page, 'on');
  await page.setViewportSize({ width: 390, height: 844 });
  await draw(page, 3);
  await expect(room(page)).toHaveJSProperty('complete', false);
  await expectLinksOverScreens(page);
});

test.describe('the mouse', () => {
  type Point = [number, number];

  const middle = async (part: Locator): Promise<Point> => {
    const { x, y, width, height } = (await part.boundingBox())!;
    return [x + width / 2, y + height / 2];
  };
  const selected = (page: Page) => page.evaluate(() => getSelection()!.toString());

  /** The words that lie over the room, in the opening. */
  const overRoom = ['h1', '.experimental', '.intro .first', 'summary'];

  /** Drags with few steps, and gives what's selected before the button is let go. */
  async function drag(page: Page, from: Point, to: Point) {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
    await page.mouse.move(...to);
    const words = await selected(page);
    await page.mouse.up();
    return words;
  }

  /** Counts what the browser picks up. */
  const count = (page: Page) =>
    page.addInitScript(() => {
      const all: string[] = [];
      addEventListener('dragstart', ({ target }) => all.push((target as Element).outerHTML.slice(0, 80)), true);
      Object.assign(window, { pickedUp: all });
    });
  const pickedUp = (page: Page) => page.evaluate(() => (window as unknown as { pickedUp: string[] }).pickedUp);

  for (const script of [true, false]) {
    test(`selects nothing and picks nothing up in a fast drag over the room, ${script ? 'with' : 'without'} its script`, async ({
      page,
    }) => {
      if (!script) await page.route('**/*.js', (route) => route.abort());
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await count(page);
      await page.goto('/lab/');
      for (const [width, height] of [[1280, 720], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await expectFilled(page, width, height);
        const starts: [string, Point][] = [
          ['the room', [width * 0.3, height * 0.62]],
          ['the room beside the links at the top', [width * 0.25, 4]],
          ['a link at the top', await middle(page.getByRole('banner').getByRole('link').last())],
          ['a link at the bottom', await middle(page.getByRole('contentinfo').getByRole('link').first())],
          ['a link in the opening', await middle(page.locator('.intro .first a'))],
        ];
        for (const part of overRoom) {
          const { x, y } = (await page.locator(part).boundingBox())!;
          starts.push([part, [x + 2, y + 8]]);
        }
        for (const { id } of projects) {
          starts.push([`the monitor of ${id}`, await middle(monitor(page, id))]);
          starts.push([`the label of ${id}`, await middle(label(page, id))]);
        }
        for (const [name, from] of starts) {
          // To each side of it, past the words, the labels and the links.
          for (const to of [[width - 3, 3], [3, height - 3], [width - 3, height - 3], [3, 3]] as Point[]) {
            expect(await drag(page, from, to), `from ${name} to ${to}`).toBe('');
            expect(await selected(page), `after one from ${name} to ${to}`).toBe('');
          }
        }
      }
      expect(await pickedUp(page)).toEqual([]);
      await expect(page).toHaveURL('/lab/');
    });
  }

  test('selects nothing with two or three clicks, and neither does Ctrl+A', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lab/');
    for (const [width, height] of [[1280, 720], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await expectFilled(page, width, height);
      await room(page).evaluate((img: HTMLImageElement) => img.decode());
      // With the rest of the opening too.
      await page.getByText('About this room').click();
      const parts = ['.view', ...overRoom.filter((part) => part !== 'summary'), '.intro details p:last-child'];
      for (const part of parts) {
        const { x, y } = (await page.locator(part).boundingBox())!;
        const at: Point = part === '.view' ? [width * 0.3, height * 0.62] : [x + 12, y + 10];
        for (const clickCount of [2, 3]) {
          await page.mouse.click(...at, { clickCount });
          expect(await selected(page), `${clickCount} clicks on ${part}`).toBe('');
        }
      }
      await page.mouse.move(2, height / 2);
      const before = await page.screenshot();
      await page.keyboard.press('ControlOrMeta+a');
      expect(await selected(page)).toBe('');
      // The picture can turn blue without any words.
      expect(await difference(page, [before, await page.screenshot()])).toBeLessThanOrEqual(2);
      await page.getByText('About this room').click();
    }
  });

  test('can still select the words in the window', async ({ page }) => {
    await page.goto('/lab/#qui7');
    const words = opened(page).locator('p:visible');
    await words.click({ clickCount: 3, position: { x: 12, y: 10 } });
    expect((await selected(page)).trim()).toBe((await words.innerText()).trim());
  });

  test.describe('with JavaScript off', () => {
    test.use({ javaScriptEnabled: false });
    test('can still select the words in the list', async ({ page }) => {
      await page.goto('/lab/');
      const words = page.locator('#qui7 .about p');
      await words.click({ clickCount: 3, position: { x: 12, y: 10 } });
      expect((await selected(page)).trim()).toBe((await words.innerText()).trim());
    });
  });

  test('and the keyboard still reach what the opening has', async ({ page, hasTouch }) => {
    await page.goto('/lab/');
    const about = page.getByText('About this room');
    const rest = page.getByText('The computer lab at my school');
    await about.focus();
    await page.keyboard.press('Enter');
    await expect(rest).toBeVisible();
    await (hasTouch ? about.tap() : about.click());
    await expect(rest).toBeHidden();
    const link = page.locator('.intro .first a');
    const href = (await link.getAttribute('href'))!;
    for (const follow of [() => (hasTouch ? link.tap() : link.click()), () => link.press('Enter')]) {
      await follow();
      await expect(page).toHaveURL(href);
      await page.goBack();
    }
  });

  test('opens a project when it moves a little during a click', async ({ page }) => {
    await page.goto('/lab/');
    for (const { id } of projects) {
      for (const part of [monitor(page, id), label(page, id)]) {
        const [x, y] = await middle(part);
        await drag(page, [x, y], [x + 8, y + 5]);
        await expect(page).toHaveURL(`/lab/#${id}`);
        await expect(opened(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(opened(page)).toBeHidden();
        await expect(page).toHaveURL('/lab/');
      }
    }
  });
});

/** The window that a project opens in. */
const opened = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => opened(page).getByRole('button', { name, exact: true });
const status = (page: Page) => opened(page).getByRole('status');
/** Covers a picture with blocks until it has come in. */
const blocks = (page: Page) => opened(page).locator('canvas');
/** Moves the clock until the picture starts to come in. The browser gets it ready in its own time,
    which a busy computer makes longer, and the clock of the test doesn't wait for that. */
const starts = (page: Page) =>
  expect
    .poll(() => page.clock.runFor(50).then(() => status(page).innerText()), { intervals: [20], timeout: 20_000 })
    .toBe('1 picture left...');
/** The link in the list that opens a project's window. */
const toTry = (page: Page, id: string) => page.locator(`.screens #${id} a`).first();

async function expectOpen(page: Page, { id, name, demo }: (typeof projects)[number]) {
  await expect(opened(page)).toHaveAccessibleName(name);
  await expect(page).toHaveURL(`/lab/#${id}`);
  await expect(opened(page).getByRole('heading')).toHaveText([name]);
  await expect(opened(page).getByRole('combobox', { name: 'Address' })).toHaveValue(id);
  // What the list says about it, and where the same two links go.
  await expect(opened(page).locator('p:visible')).toHaveText(await page.locator(`.screens #${id} p`).innerText());
  const links = opened(page).getByRole('link');
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toHaveAttribute('href', demo);
  await expect(links.nth(1)).toHaveAttribute('href', `/projects/${id}/`);
  await expect(opened(page).getByRole('img')).toHaveCount(1);
}

/** How far each side of the window is from where it should be, in pixels. */
const off = (page: Page, { x, y, width, height }: { x: number; y: number; width: number; height: number }) =>
  opened(page).evaluate(
    (dialog, [x, y, width, height]) => {
      const box = dialog.getBoundingClientRect();
      return Math.max(
        ...[box.x - x, box.y - y, box.right - x - width, box.bottom - y - height].map((value) => Math.abs(value)),
      );
    },
    [x, y, width, height],
  );
/** What lies between the window and the room. */
const behind = (page: Page) => opened(page).evaluate((dialog) => getComputedStyle(dialog, '::backdrop').backgroundColor);

/** The window takes the whole screen, with no casing and no gap around it. */
async function expectWhole(page: Page) {
  const { width, height } = page.viewportSize()!;
  await expect.poll(() => off(page, { x: 0, y: 0, width, height }), { message: `${width}x${height}` }).toBeLessThan(0.5);
}

/** The window is on the glass of the monitor, where the camera says, and not past its edges. */
async function expectOnGlass(page: Page) {
  const { width, height } = page.viewportSize()!;
  const glass = glassIn(width, height);
  const at = `${width}x${height}`;
  expect(glass.fills, at).toBe(false);
  await expect.poll(() => off(page, glass), { message: at }).toBeLessThan(1);
  const box = (await opened(page).boundingBox())!;
  expect(box.x, at).toBeGreaterThan(glass.x - 0.1);
  expect(box.y, at).toBeGreaterThan(glass.y - 0.1);
  expect(box.x + box.width, at).toBeLessThan(glass.x + glass.width + 0.1);
  expect(box.y + box.height, at).toBeLessThan(glass.y + glass.height + 0.1);
  expect(await behind(page), at).toBe('rgba(0, 0, 0, 0)');
}

/** The window is in the middle, with the picture of the room around it. */
async function expectOverPicture(page: Page) {
  const { width, height } = page.viewportSize()!;
  const size = { width: Math.min(992, width - 48), height: Math.min(736, height - 48) };
  const middle = { x: (width - size.width) / 2, y: (height - size.height) / 2, ...size };
  await expect.poll(() => off(page, middle), { message: `${width}x${height}` }).toBeLessThan(1);
  expect(await behind(page)).toBe('rgba(0, 0, 0, 0)');
  await expect(room(page)).toBeVisible();
  // No words stick out from behind it.
  for (const words of ['body > header', 'body > footer', '.lab .intro', '#qui7 .label']) {
    await expect(page.locator(words)).toBeHidden();
  }
}

/** Back in the list, at the link of the project that was open. */
async function expectClosed(page: Page, id: string) {
  await expect(opened(page)).toBeHidden();
  await expect(toTry(page, id)).toBeFocused();
  await expect(toTry(page, id)).toBeInViewport();
  await expect(page).toHaveURL('/lab/');
}

test.describe('the window, with reduced motion', () => {
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  test('opens and closes for each project by keyboard, and focus goes back to its link', async ({ page }) => {
    await page.goto('/lab/');
    const ways = [
      () => page.keyboard.press('Escape'),
      () => button(page, 'Close').press('Enter'),
      () => button(page, 'Back').press('Enter'),
    ];
    for (const [at, project] of projects.entries()) {
      // It no longer leaves the page, so a screen reader isn't told that it does.
      await expect(toTry(page, project.id)).not.toHaveAccessibleName(/new tab/);
      await toTry(page, project.id).press('Enter');
      await expectOpen(page, project);
      await expect(button(page, 'Back')).toBeFocused();
      await ways[at % ways.length]();
      await expectClosed(page, project.id);
    }
  });

  test('opens from each label and each monitor, by mouse or touch', async ({ page, hasTouch }) => {
    await page.goto('/lab/');
    for (const [width, height] of [[390, 844], [844, 390], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      await expectFilled(page, width, height);
      for (const project of projects) {
        for (const link of [label(page, project.id), monitor(page, project.id)]) {
          // At its middle, whatever is there.
          const box = (await link.boundingBox())!;
          const middle = [box.x + box.width / 2, box.y + box.height / 2] as const;
          await (hasTouch ? page.touchscreen.tap(...middle) : page.mouse.click(...middle));
          await expectOpen(page, project);
          await button(page, 'Close').click();
          await expectClosed(page, project.id);
        }
      }
    }
  });

  test('a monitor is easy to hit with a finger', async ({ page }) => {
    await page.goto('/lab/');
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await expectFilled(page, width, height);
      for (const { id } of projects) {
        const box = (await monitor(page, id).boundingBox())!;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        // Just inside a square of 44 pixels around its middle.
        const hit = await page.evaluate(
          ([x, y]) =>
            [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]].map(
              ([x, y]) => document.elementFromPoint(x, y)?.closest('li')?.id,
            ),
          [x, y],
        );
        expect(hit, `${width}x${height}`).toEqual([id, id, id, id]);
      }
    }
  });

  test('opens again when it is chosen as it closes', async ({ page }) => {
    await page.goto('/lab/');
    await toTry(page, 'vanshavali').press('Enter');
    await expectOpen(page, projects[2]);
    const before = await page.evaluate(() => history.length);
    for (const project of [projects[2], projects[3]]) {
      await page.evaluate((id) => {
        document.querySelector<HTMLDialogElement>('.lab .window')!.close();
        document.querySelector<HTMLElement>(`#${id} .label`)!.click();
      }, project.id);
      await expectOpen(page, project);
    }
    expect(await page.evaluate(() => history.length)).toBe(before);
    await page.keyboard.press('Escape');
    await expectClosed(page, 'cluesday');
  });

  test('keeps the Tab key inside, and reaches every part', async ({ page }) => {
    await page.goto('/lab/#qui7');
    await expectOpen(page, projects[1]);
    const parts = await opened(page).locator('button:visible, select:visible, a:visible').count();
    const reached = new Set<string>();
    for (let press = 0; press < parts * 2 + 4; press++) {
      const where = await page.evaluate(() => {
        const element = document.activeElement!;
        return element.closest('dialog') ? element.outerHTML : element.tagName;
      });
      // The browser's own buttons come after the last part.
      if (where !== 'BODY') reached.add(where);
      await page.keyboard.press('Tab');
    }
    expect(reached.size).toBe(parts);
    for (const html of reached) expect(html).toMatch(/^<(button|select|a)/);
  });

  test("opens at once at each project's own address, and closes to the list", async ({ page }) => {
    for (const project of projects) {
      await page.goto('/projects/');
      await page.goto(`/lab/#${project.id}`);
      await expectOpen(page, project);
      await expect(status(page)).toHaveText('Done');
      await button(page, 'Back').click();
      await expectClosed(page, project.id);
    }
  });

  test('is over the picture of the room on a laptop, and the whole screen on a phone', async ({ page }) => {
    for (const address of ['/lab/#qui7', '/lab/']) {
      await page.goto('/projects/');
      await page.goto(address);
      if (address === '/lab/') await toTry(page, 'qui7').press('Enter');
      await expectOpen(page, projects[1]);
      // It follows the size of the page while it's open.
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        if (glassIn(width, height).fills) await expectWhole(page);
        else await expectOverPicture(page);
      }
    }
  });

  test('goes to another project from the address list', async ({ page }) => {
    await page.goto('/lab/');
    await toTry(page, 'bill-splitter').click();
    const address = opened(page).getByRole('combobox', { name: 'Address' });
    await expect(address.getByRole('option')).toHaveText(
      projects.map(({ demo }) => (demo.startsWith('/') ? `me.aakarsh.app${demo}` : demo.replace('https://', ''))),
    );
    for (const project of projects.slice(1)) {
      await address.selectOption(project.id);
      await expectOpen(page, project);
    }
    await button(page, 'Close').click();
    await expectClosed(page, 'architect-typist');
  });

  test("the browser's own back and forward close it and open it again", async ({ page }) => {
    await page.goto('/lab/');
    await toTry(page, 'vanshavali').click();
    await expectOpen(page, projects[2]);
    await page.goBack();
    await expectClosed(page, 'vanshavali');
    await page.goForward();
    await expectOpen(page, projects[2]);
  });

  test('has no accessibility violations', async ({ page }) => {
    for (const { id, name } of projects) {
      await page.goto('/projects/');
      await page.goto(`/lab/#${id}`);
      await expect(opened(page)).toHaveAccessibleName(name);
      const { violations, passes } = await new AxeBuilder({ page }).include('dialog').analyze();
      expect(passes.length).toBeGreaterThan(0);
      expect(violations.map(({ id, nodes }) => ({ id, where: nodes.map(({ target }) => target) }))).toEqual([]);
    }
  });

  test('fits a small phone with larger text', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const { id, name } of projects) {
      await page.goto('/projects/');
      await page.goto(`/lab/#${id}`);
      for (const size of ['100%', '200%']) {
        await page.evaluate((size) => (document.documentElement.style.fontSize = size), size);
        for (const part of ['Close', 'Back', 'Stop', 'Refresh']) {
          await expect(button(page, part), `${name}, ${size}`).toBeInViewport({ ratio: 1 });
        }
        const overflow = await opened(page).evaluate((dialog) =>
          [dialog, ...dialog.querySelectorAll('.page')].map(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth),
        );
        expect(Math.max(...overflow), `${name}, ${size}`).toBeLessThanOrEqual(0);
        await opened(page).getByRole('link').last().scrollIntoViewIfNeeded();
        // Scrolling stops at a whole pixel, and the link doesn't.
        await expect(opened(page).getByRole('link').last()).toBeInViewport({ ratio: 0.98 });
      }
    }
  });

  test('is clear of the camera, the bottom bar and the rounded corners of a phone, and so is the page', async ({
    page,
    context,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const phone = await context.newCDPSession(page);
    const none = { top: 0, right: 0, bottom: 0, left: 0 };
    for (const [width, height, insets] of [
      [448, 875, { ...none, bottom: 24 }],
      // The browser's own bar is gone, so the page is behind the camera too.
      [448, 875, { ...none, top: 48, bottom: 24 }],
      [390, 844, none],
      [875, 448, { ...none, left: 48, bottom: 24 }],
      [875, 448, { ...none, right: 48, bottom: 24 }],
      [600, 448, { ...none, left: 48, bottom: 24 }],
      // A tablet, which has room for more than the window.
      [1024, 768, { ...none, left: 48, bottom: 24 }],
    ] as const) {
      await page.setViewportSize({ width, height });
      await phone.send('Emulation.setSafeAreaInsetsOverride', { insets });
      for (const [address, parts, least] of [
        ['/lab/', 'header a, h1, .experimental, summary, .label, footer a', 18],
        ['/lab/#qui7', '.window :is(.name, button, select, .page, .bar > *)', 9],
      ] as const) {
        await page.goto('/projects/');
        await page.goto(address);
        const { checked, covered } = await page.locator('body').evaluate(
          (body, { parts, insets, width, height }) => {
            // How round the corners are, in pixels. The browser's own bar is above the top ones.
            const ROUND = 50;
            const isCovered = (x: number, y: number) => {
              if (x < insets.left || x > width - insets.right || y < insets.top || y > height - insets.bottom) return true;
              const across = ROUND - Math.min(x, width - x);
              const down = ROUND - (insets.top ? Math.min(y, height - y) : height - y);
              return across > 0 && down > 0 && Math.hypot(across, down) > ROUND;
            };
            const shown = [...body.querySelectorAll<HTMLElement>(parts)].filter((part) => part.checkVisibility());
            const covered = shown.filter((part) => {
              // Of a link, the words that show.
              const range = document.createRange();
              const words = [...part.childNodes].find((node) => node.nodeName === '#text' && node.textContent!.trim());
              range.selectNodeContents(words ?? part);
              const { left, right, top, bottom } = (part.matches('a') ? range : part).getBoundingClientRect();
              return [left, right].some((x) => [top, bottom].some((y) => isCovered(x, y)));
            });
            return { checked: shown.length, covered: covered.map((part) => part.className || part.textContent!.trim()) };
          },
          { parts, insets, width, height },
        );
        const at = `${address} at ${width}x${height}, with ${JSON.stringify(insets)}`;
        expect(checked, at).toBeGreaterThanOrEqual(least);
        expect(covered, at).toEqual([]);
      }
      // It takes what's left, and nothing of it has to be scrolled to.
      const [across, down, hidden] = await opened(page).evaluate((dialog) => {
        const { width, height } = dialog.getBoundingClientRect();
        return [width, height, dialog.scrollHeight - dialog.clientHeight];
      });
      expect(hidden).toBeLessThanOrEqual(0);
      const { fills } = glassIn(width, height);
      expect(across).toBeCloseTo(fills ? width : width - 48 - 24, 0);
      expect(down).toBeCloseTo(fills ? height : height - 48, 0);
    }
  });

  test("isn't on paper, where the list is", async ({ page }) => {
    await page.goto('/lab/#cluesday');
    await expect(opened(page)).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(opened(page)).toBeHidden();
    await expect(page.locator('.screens #cluesday h2')).toBeVisible();
  });
});

test('a link still opens in its own tab with the Ctrl key', async ({ page, context, isMobile }) => {
  test.skip(isMobile, 'A phone has no Ctrl key');
  await context.route('https://**', (route) => route.fulfill({ body: 'A demo' }));
  await page.goto('/lab/');
  for (const link of [label(page, 'vanshavali'), monitor(page, 'vanshavali')]) {
    const tab = context.waitForEvent('page');
    await link.click({ modifiers: ['ControlOrMeta'] });
    await expect(await tab).toHaveURL('https://vanshavali.aakarsh.app/mock');
    await expect(opened(page)).toBeHidden();
  }
});

test.describe('the window, as it loads', () => {
  // The clock only moves when a test moves it.
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: 0 });
    await page.goto('/lab/');
    await page.clock.pauseAt(60_000);
  });

  /** The picture comes from the server, and the clock doesn't wait for that. */
  const arrived = (page: Page) =>
    expect
      .poll(() => opened(page).locator('img:visible').evaluateAll((all) => all.every((img) => (img as HTMLImageElement).complete)))
      .toBe(true);

  /** How many different colours the blocks have. The blank sheet before them has one. */
  const colours = (page: Page) =>
    blocks(page).evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      return new Set(new Uint32Array(data.buffer)).size;
    });

  test('the words come first, and then the picture, in blocks and then sharp', async ({ page }) => {
    for (const { id, name } of projects) {
      await toTry(page, id).click();
      await expect(status(page)).toHaveText(/^Connecting to \S+\.aakarsh\.app/);
      await expect(opened(page).getByRole('heading')).toHaveCount(0);

      await page.clock.runFor(1000);
      await expect(opened(page).getByRole('heading')).toHaveText([name]);
      await expect(blocks(page)).toBeVisible();
      expect(await colours(page)).toBe(1);
      await arrived(page);

      await starts(page);
      await page.clock.runFor(2000);
      await expect(status(page)).toHaveText('1 picture left...');
      expect(await colours(page), name).toBeGreaterThan(5);

      await page.clock.runFor(6000);
      await expect(status(page)).toHaveText('Done');
      await expect(blocks(page)).toHaveCount(0);
      await expect(opened(page).getByRole('img')).toBeVisible();
      await page.keyboard.press('Escape');
      await expectClosed(page, id);
    }
  });

  test('the picture takes three turns, and each one is sharper', async ({ page }) => {
    await page.evaluate(() => {
      const turns: number[] = Object.assign(window, { turns: [] }).turns;
      const sheet = CanvasRenderingContext2D.prototype;
      const { drawImage, clearRect } = sheet;
      const note = (size: number) => {
        if (turns.at(-1) !== size) turns.push(size);
      };
      sheet.drawImage = function (this: CanvasRenderingContext2D, ...all: unknown[]) {
        // Of a row of blocks, how wide it gets and how wide it was.
        if (all.length === 9) note(Number(all[7]) / Number(all[3]));
        return Reflect.apply(drawImage, this, all);
      } as typeof drawImage;
      // The sharp picture is under the sheet.
      sheet.clearRect = function (...all) {
        note(1);
        return clearRect.apply(this, all);
      };
    });
    for (const id of ['qui7', 'architect-typist']) {
      await page.evaluate(() => ((window as unknown as { turns: number[] }).turns.length = 0));
      await toTry(page, id).click();
      await page.clock.runFor(1000);
      await arrived(page);
      const seen = () => page.evaluate(() => (window as unknown as { turns: number[] }).turns);
      await expect.poll(() => page.clock.runFor(50).then(seen), { intervals: [20] }).not.toEqual([]);
      // Sooner than the four turns of before, which took five seconds.
      await page.clock.runFor(4200);
      await expect(status(page)).toHaveText('Done');
      const turns = await seen();
      expect(turns, id).toHaveLength(3);
      expect(turns, id).toEqual(turns.toSorted((a, b) => b - a));
      expect(turns[2], id).toBe(1);
      await page.keyboard.press('Escape');
      await expectClosed(page, id);
    }
  });

  test('Stop leaves it as it is, and Refresh starts again', async ({ page }) => {
    await toTry(page, 'qui7').click();
    await page.clock.runFor(1000);
    await arrived(page);
    await starts(page);
    await page.clock.runFor(1500);
    await button(page, 'Stop').press('Enter');
    await expect(status(page)).toHaveText('Stopped');
    // It stays, so focus does too.
    await expect(button(page, 'Stop')).toBeFocused();
    await expect(button(page, 'Stop')).toHaveAttribute('aria-disabled', 'true');
    const half = await colours(page);
    await page.clock.runFor(10_000);
    expect(await colours(page)).toBe(half);
    await expect(status(page)).toHaveText('Stopped');

    await button(page, 'Refresh').press('Enter');
    await expect(status(page)).toHaveText(/^Connecting/);
    await expect(button(page, 'Stop')).toHaveAttribute('aria-disabled', 'false');
    await page.clock.runFor(1000);
    await expect(blocks(page)).toHaveCount(1);
    await arrived(page);
    await starts(page);
    await page.clock.runFor(10_000);
    await expect(status(page)).toHaveText('Done');
    await expect(blocks(page)).toHaveCount(0);
  });

  test('can be read when it is stopped before anything came', async ({ page }) => {
    await toTry(page, 'bill-splitter').click();
    await button(page, 'Stop').click();
    await expectOpen(page, projects[0]);
    await expect(status(page)).toHaveText('Stopped');
  });

  test('a picture that never comes does not hold it up', async ({ page }) => {
    await page.route(/\.(webp|png|jpg)$/, (route) => route.abort());
    await toTry(page, 'cluesday').click();
    await page.clock.runFor(1000);
    await expect.poll(() => page.clock.runFor(100).then(() => status(page).innerText())).toBe('Done');
    await expectOpen(page, projects[3]);
  });

  test('has no accessibility violations on the way', async ({ page }) => {
    await toTry(page, 'cluesday').click();
    await page.clock.runFor(1000);
    await arrived(page);
    await starts(page);
    await page.clock.runFor(1000);
    await expect(status(page)).toHaveText('1 picture left...');
    await page.clock.resume();
    await button(page, 'Stop').click();
    const { violations } = await new AxeBuilder({ page }).include('dialog').analyze();
    expect(violations.map(({ id, nodes }) => ({ id, where: nodes.map(({ target }) => target) }))).toEqual([]);
  });
});

/** The room's own code, which has the shaders in it. */
const roomCode = readdirSync('dist/_astro').filter(
  (file) => file.endsWith('.js') && readFileSync(`dist/_astro/${file}`, 'utf8').includes('gl_Position'),
);

/** Notes every script that the page asks for. */
function scripts(page: Page) {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') asked.push(new URL(request.url()).pathname.replace('/_astro/', ''));
  });
  return asked;
}

const view = (page: Page) => page.locator('.lab .view');
const canvas = (page: Page) => view(page).locator('canvas');

interface Graphics {
  /** What the browser says draws its graphics. These tests draw in software, which has a
      rule of its own, so the room only runs here once another name turns that off. */
  chip?: string;
  /** How long each picture takes, in milliseconds of the test's clock. */
  takes?: number;
  /** Skips the drawing itself, for tests of the time it takes. */
  empty?: boolean;
}

/** Changes the page's graphics before its own code runs. */
const graphics = (page: Page, { chip = 'A graphics chip', takes = 0, empty = false }: Graphics = {}) =>
  page.addInitScript(
    ({ chip, takes, empty }) => {
      const gl = WebGL2RenderingContext.prototype;
      const { getParameter, fenceSync } = gl;
      const NAME = 0x9246; // UNMASKED_RENDERER_WEBGL
      gl.getParameter = function (name) {
        return name === NAME ? chip : getParameter.call(this, name);
      };
      let asked = 0;
      gl.fenceSync = function (...all) {
        asked = performance.now();
        return fenceSync.apply(this, all);
      };
      // A picture is ready when the test's clock says so, however fast this computer is.
      gl.clientWaitSync = function () {
        if (performance.now() - asked < takes) return this.TIMEOUT_EXPIRED;
        this.finish();
        return this.CONDITION_SATISFIED;
      };
      const page = Object.assign(window, { skipsDrawing: empty });
      for (const name of ['drawElementsInstanced', 'drawArrays', 'generateMipmap', 'blitFramebuffer'] as const) {
        const real = gl[name] as (...all: unknown[]) => void;
        Object.assign(gl, {
          [name](this: WebGL2RenderingContext, ...all: unknown[]) {
            if (!page.skipsDrawing) real.apply(this, all);
          },
        });
      }
    },
    { chip, takes, empty },
  );

/** Opens the lab with a clock that only the test moves. It stands still before the page
    opens, because moving it later would draw every picture in between. */
async function enter(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/lab/');
}

/** Moves the clock until the room is on, or until the picture stays for a reason. */
const settled = (page: Page, state: string, step = 50) =>
  expect
    .poll(() => page.clock.runFor(step).then(() => view(page).getAttribute('data-room')), { intervals: [20], timeout: 20_000 })
    .toBe(state);

/** Only the picture is left, and a project still opens. */
async function expectPicture(page: Page) {
  await expect(canvas(page)).toHaveCount(0);
  await expect(room(page)).toBeVisible();
  await toTry(page, 'qui7').click();
  await expect(opened(page)).toHaveAccessibleName('QUI7');
}

test.describe('the picture stays, and the code of the room is not asked for', () => {
  const reasons: Record<string, (page: Page) => Promise<unknown>> = {
    'no WebGL2': (page) =>
      page.addInitScript(() => {
        const { getContext } = HTMLCanvasElement.prototype;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
          return type === 'webgl2' ? null : Reflect.apply(getContext, this, [type, ...rest]);
        } as typeof getContext;
      }),
    software: (page) => graphics(page, { chip: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)' }),
    'reduced motion': async (page) => {
      await graphics(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
    },
  };
  for (const [reason, prepare] of Object.entries(reasons)) {
    test(`with ${reason}`, async ({ page }) => {
      const asked = scripts(page);
      await prepare(page);
      await page.goto('/lab/');
      await expect(view(page)).toHaveAttribute('data-room', reason);
      await expectPicture(page);
      await page.waitForLoadState('networkidle');
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.filter((file) => roomCode.includes(file))).toEqual([]);
    });
  }

  test('in the browser of these tests, with nothing changed', async ({ page }) => {
    await page.goto('/lab/');
    await expect(view(page)).toHaveAttribute('data-room', 'software');
  });
});

test.describe('the room', () => {
  /** How far apart two pictures of the page are, and how many colours the second one has. */
  const compare = (page: Page, pictures: Buffer[], [width, height] = [48, 24]) =>
    page.evaluate(
      async ({ sources, width, height }) => {
        // Small enough that the grain and the pages on the screens don't count.
        const [before, after] = await Promise.all(
          sources.map(async (source) => {
            const image = new Image();
            image.src = `data:image/png;base64,${source}`;
            await image.decode();
            const small = new OffscreenCanvas(width, height).getContext('2d')!;
            small.imageSmoothingQuality = 'high';
            small.drawImage(image, 0, 0, width, height);
            return small.getImageData(0, 0, width, height).data;
          }),
        );
        const apart = after.reduce((sum, value, i) => sum + Math.abs(value - before[i]), 0) / (width * height * 3);
        return { apart, colours: new Set(new Uint32Array(after.buffer)).size };
      },
      { sources: pictures.map((picture) => picture.toString('base64')), width, height },
    );

  /** Leaves only the room, because the words over it are the same in every picture. */
  const bare = (page: Page) =>
    page.addStyleTag({
      content: `body > :is(header, footer), .lab :is(.intro, .screens) { visibility: hidden }
        .lab::before, .lab::after { display: none !important }`,
    });

  test('fades in over the picture, and shows the same place', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      // Said about reading a picture back in software, which only happens here.
      if (!message.text().includes('GPU stall due to ReadPixels')) problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(error.message));
    const asked = scripts(page);
    await graphics(page);
    await enter(page);
    await bare(page);
    await room(page).evaluate((img: HTMLImageElement) => img.decode());
    const clip = (await view(page).boundingBox())!;
    const before = await page.screenshot({ clip });

    await settled(page, 'on');
    expect(asked.filter((file) => roomCode.includes(file))).toEqual(roomCode);
    await expect(canvas(page)).toHaveCSS('opacity', '1');
    const { apart, colours } = await compare(page, [before, await page.screenshot({ clip })]);
    expect(colours).toBeGreaterThan(300);
    expect(apart).toBeGreaterThan(0);
    // A camera 30 cm further left or right gives about 5 or more.
    expect(apart).toBeLessThan(4.5);

    // It's only something to look at. What it shows is in the description of the picture.
    await expect(canvas(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(room(page)).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('stands where the picture was taken that a turned phone shows, and back again', async ({ page }) => {
    await graphics(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await enter(page);
    await bare(page);
    await settled(page, 'on');
    for (const [width, height] of [[390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await expectFilled(page, width, height);
      await room(page).evaluate((img: HTMLImageElement) => img.decode());
      await canvas(page).evaluate((canvas) => (canvas.style.visibility = 'hidden'));
      const still = await page.screenshot();
      await canvas(page).evaluate((canvas) => (canvas.style.visibility = ''));
      await page.clock.runFor(200);

      const small: [number, number] = width < height ? [24, 52] : [52, 24];
      const { apart, colours } = await compare(page, [still, await page.screenshot()], small);
      expect(colours).toBeGreaterThan(300);
      expect(apart).toBeGreaterThan(0);
      // A camera 30 cm further left or right gives over 4.
      expect(apart, `${width}x${height}`).toBeLessThan(3.5);
    }
  });

  test('is drawn smaller when it is slow, and gives way to the picture when that is not enough', async ({ page }) => {
    await graphics(page, { takes: 100, empty: true });
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const { renderbufferStorageMultisample } = gl;
      const widths: number[] = [];
      Object.assign(window, { widths });
      gl.renderbufferStorageMultisample = function (...all) {
        widths.push(all[3]);
        return renderbufferStorageMultisample.apply(this, all);
      };
    });
    await enter(page);
    await settled(page, 'on');
    await settled(page, 'slow', 500);
    const widths = [...new Set(await page.evaluate(() => (window as unknown as { widths: number[] }).widths))];
    expect(widths.length).toBeGreaterThan(1);
    expect(widths).toEqual(widths.toSorted((a, b) => b - a));
    await expectPicture(page);
  });

  test('is given up when its first picture takes over five seconds', async ({ page }) => {
    await graphics(page, { takes: 60_000, empty: true });
    await enter(page);
    await page.clock.runFor(4000);
    await expect(canvas(page)).toHaveCount(1);
    await expect(canvas(page)).toHaveCSS('opacity', '0');
    await settled(page, 'slow', 500);
    await expectPicture(page);
  });

  test('gives way to the picture when the graphics are lost', async ({ page }) => {
    await graphics(page, { empty: true });
    await enter(page);
    await settled(page, 'on');
    await canvas(page).evaluate((canvas: HTMLCanvasElement) =>
      canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext(),
    );
    await settled(page, 'lost');
    await expectPicture(page);
  });

  test('gives way to the picture when reduced motion is turned on', async ({ page }) => {
    await graphics(page, { empty: true });
    await enter(page);
    await settled(page, 'on');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(view(page)).toHaveAttribute('data-room', 'reduced motion');
    await expectPicture(page);
  });

  test('leaves the picture when its code does not arrive', async ({ page }) => {
    await graphics(page);
    await page.route(`**/${roomCode[0]}`, (route) => route.abort());
    await page.goto('/lab/');
    await expect(view(page)).toHaveAttribute('data-room', 'failed');
    await expectPicture(page);
  });

  test('leaves the picture when a shader does not work', async ({ page }) => {
    await graphics(page);
    await page.route(`**/${roomCode[0]}`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll('gl_Position', 'gl_Nowhere') });
    });
    await page.goto('/lab/');
    await expect(view(page)).toHaveAttribute('data-room', 'failed');
    await expectPicture(page);
  });

  test('does not hold up the links while it is on its way', async ({ page }) => {
    await graphics(page);
    // Never answered.
    await page.route(`**/${roomCode[0]}`, () => {});
    await page.goto('/lab/');
    await toTry(page, 'vanshavali').click();
    await expect(opened(page)).toHaveAccessibleName('Vanshavali');
    await expect(view(page)).not.toHaveAttribute('data-room');
  });

  test("isn't on paper, where the picture is", async ({ page }) => {
    await graphics(page, { empty: true });
    await enter(page);
    await settled(page, 'on');
    await page.emulateMedia({ media: 'print' });
    await expect(canvas(page)).toBeHidden();
    await expect(room(page)).toBeVisible();
  });
});

test.describe('the flight to a monitor', () => {
  /** Notes where the camera is in each picture of the room, and how many there are. */
  const watch = (page: Page) =>
    page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const { getUniformLocation, uniform3fv, fenceSync } = gl;
      const eyes = new WeakSet<WebGLUniformLocation>();
      const seen = Object.assign(window, { eye: [0, 0, 0], pictures: 0 });
      gl.getUniformLocation = function (program, name) {
        const place = getUniformLocation.call(this, program, name);
        if (place && name === 'eye') eyes.add(place);
        return place;
      };
      gl.uniform3fv = function (place, values, ...rest) {
        if (place && eyes.has(place)) seen.eye = [...values];
        return uniform3fv.call(this, place, values, ...rest);
      };
      gl.fenceSync = function (...all) {
        seen.pictures++;
        return fenceSync.apply(this, all);
      };
    });
  const camera = (page: Page) => page.evaluate(() => (window as unknown as { eye: Vector }).eye);
  const pictures = (page: Page) => page.evaluate(() => (window as unknown as { pictures: number }).pictures);
  const apart = (a: Vector, b: Vector) => Math.hypot(...a.map((value, i) => value - b[i]));

  /** Where the camera should stop for a project, in the window that the page has now. */
  function stopFor(page: Page, id: string) {
    const { width, height } = page.viewportSize()!;
    const at = projects.findIndex((project) => project.id === id);
    return inFront(at, placeFor(width, height), { x: 0, y: 0, width, height }, width, height).from;
  }
  const expectInFront = async (page: Page, id: string) => expect(apart(await camera(page), stopFor(page, id))).toBeLessThan(0.001);
  /** In its place again, where it moves by a few centimetres. */
  async function expectAtRest(page: Page) {
    const { width, height } = page.viewportSize()!;
    const { from } = placeFor(width, height);
    // It only moves up, down and sideways there.
    const away = () => page.clock.runFor(100).then(() => camera(page)).then(([, , z]) => Math.abs(z - from[2]));
    await expect.poll(away, { intervals: [20] }).toBeLessThan(0.00001);
    expect(apart(await camera(page), from)).toBeLessThan(0.3);
    for (const part of await words(page)) expect(part).toBe('1');
  }
  /** How much of each part over the room shows. */
  const words = (page: Page) =>
    page.evaluate(() => {
      const parts = ['body > header', 'body > footer', '.lab .intro', '.lab .screens'].map((part) => document.querySelector(part)!);
      const lab = document.querySelector('.lab')!;
      return [...parts.map((part) => getComputedStyle(part)), getComputedStyle(lab, '::before'), getComputedStyle(lab, '::after')].map(
        ({ opacity }) => opacity,
      );
    });

  /** Opens the room, which isn't really drawn. */
  async function prepare(page: Page) {
    await graphics(page, { empty: true });
    await watch(page);
    await enter(page);
    await settled(page, 'on');
  }

  /** The window only opens once the camera is there. */
  async function expectFlight(page: Page, project: (typeof projects)[number]) {
    await page.clock.runFor(900);
    await expect(page).toHaveURL(`/lab/#${project.id}`);
    await expect(opened(page)).toBeHidden();
    expect(apart(await camera(page), stopFor(page, project.id))).toBeGreaterThan(0.1);
    await page.clock.runFor(900);
    await expect(opened(page)).toHaveAccessibleName(project.name);
    await expect(button(page, 'Back')).toBeFocused();
    await expectInFront(page, project.id);
    for (const part of await words(page)) expect(part).toBe('0');
  }

  for (const [width, height] of [[390, 844], [844, 390], [1280, 720]]) {
    test(`goes to each from its monitor and its label, and back, at ${width}x${height}`, async ({ page, hasTouch }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await prepare(page);
      const ways = [
        () => page.keyboard.press('Escape'),
        () => (hasTouch ? button(page, 'Close').tap() : button(page, 'Close').click()),
        () => button(page, 'Back').press('Enter'),
        () => page.goBack(),
      ];
      let way = 0;
      for (const project of projects) {
        for (const choose of [
          async () => {
            const { x, y, width, height } = (await monitor(page, project.id).boundingBox())!;
            const middle = [x + width / 2, y + height / 2] as const;
            await (hasTouch ? page.touchscreen.tap(...middle) : page.mouse.click(...middle));
          },
          async () => {
            await toTry(page, project.id).press('Enter');
            await page.clock.runFor(100);
            await expect(toTry(page, project.id)).toBeFocused();
          },
        ]) {
          await choose();
          await expectFlight(page, project);
          await ways[way++ % ways.length]();
          await expectClosed(page, project.id);
          await expectAtRest(page);
        }
      }
    });
  }

  test('ends with the glass where the camera says, and the casing around it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'The glass fills a phone');
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await graphics(page);
    await enter(page);
    await settled(page, 'on');
    await expect(canvas(page)).toHaveCSS('opacity', '1', { timeout: 30_000 });
    await toTry(page, 'bill-splitter').press('Enter');
    // The one in which it arrives has to be drawn, whichever it is.
    await draw(page, 46);
    for (let i = 0; i < 10 && !(await opened(page).isVisible()); i++) await page.clock.fastForward(30);
    await expect(opened(page)).toBeVisible();
    await page.addStyleTag({ content: '.lab .window, .lab .window::backdrop { visibility: hidden; background: none !important }' });
    const picture = (await page.screenshot({ scale: 'css' })).toString('base64');
    const glass = glassIn(1280, 720);
    /** How much more blue than red a row of dots has, at a height of the glass from 0 to 1. */
    const blue = (down: number) =>
      page.evaluate(
        async ({ picture, x, y, width }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${picture}`;
          await image.decode();
          const sheet = new OffscreenCanvas(width, 1).getContext('2d')!;
          sheet.drawImage(image, -x, -y);
          const { data } = sheet.getImageData(0, 0, width, 1);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) sum += data[i + 2] - data[i];
          return sum / width;
        },
        {
          picture,
          x: Math.round(glass.x + glass.width * 0.4),
          y: Math.round(glass.y + glass.height * down),
          width: Math.round(glass.width * 0.4),
        },
      );
    // The page on the glass starts with a dark blue bar, and the casing is yellowish.
    expect(await blue(0.045)).toBeGreaterThan(30);
    expect(await blue(-0.04)).toBeLessThan(5);
    expect(await blue(1.04)).toBeLessThan(5);
  });

  /** Every part of the window can be reached where it is, with nothing over it. */
  async function expectUsable(page: Page) {
    const covered = await opened(page).evaluate((dialog) =>
      [...dialog.querySelectorAll<HTMLElement>('button, select, .page a')]
        .filter((part) => part.checkVisibility())
        .filter((part) => {
          part.scrollIntoView({ block: 'nearest' });
          const { left, top } = part.getClientRects()[0];
          return !part.contains(document.elementFromPoint(left + 6, top + 6));
        })
        .map((part) => part.textContent),
    );
    expect(covered).toEqual([]);
    const [across, down] = await opened(page).evaluate((dialog) => [
      dialog.scrollWidth - dialog.clientWidth,
      dialog.scrollHeight - dialog.clientHeight,
    ]);
    expect([across, down]).toEqual([0, 0]);
  }

  /** Loads to its end with nothing else done. The clock doesn't wait for the picture. */
  async function expectLoads(page: Page) {
    await expect(status(page)).toHaveText(/^Connecting/);
    await expect
      .poll(() => page.clock.runFor(200).then(() => status(page).innerText()), { intervals: [20], timeout: 20_000 })
      .toBe('Done');
    await expect(blocks(page)).toHaveCount(0);
  }

  for (const [width, height] of SIZES) {
    const { fills } = glassIn(width, height);
    test(`the browser ${fills ? 'fills the screen' : 'is on the glass'}, loads by itself and can be used, at ${width}x${height}`, async ({
      page,
      hasTouch,
    }) => {
      await page.setViewportSize({ width, height });
      await prepare(page);
      const project = projects[2];
      const press = (name: string) => (hasTouch ? button(page, name).tap() : button(page, name).click());
      const { x, y, ...box } = (await monitor(page, project.id).boundingBox())!;
      const middle = [x + box.width / 2, y + box.height / 2] as const;
      await (hasTouch ? page.touchscreen.tap(...middle) : page.mouse.click(...middle));
      await expectFlight(page, project);
      await (fills ? expectWhole(page) : expectOnGlass(page));
      await expectLoads(page);
      await expectOpen(page, project);
      await expectUsable(page);

      await press('Refresh');
      await expect(status(page)).toHaveText(/^Connecting/);
      await press('Stop');
      await expect(status(page)).toHaveText('Stopped');
      await opened(page).getByRole('combobox', { name: 'Address' }).selectOption('cluesday');
      await expectLoads(page);
      await expectOpen(page, projects[3]);
      await (fills ? expectWhole(page) : expectOnGlass(page));
      await press('Close');
      await expectClosed(page, 'cluesday');
      await expectAtRest(page);
    });
  }

  test('the browser stays on the glass when the window changes its size', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await prepare(page);
    await toTry(page, 'bill-splitter').press('Enter');
    await expectFlight(page, projects[0]);
    for (const [width, height] of [[1920, 1080], [844, 390], [1024, 768], [390, 844], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      await (glassIn(width, height).fills ? expectWhole(page) : expectOnGlass(page));
      // The room's last picture is for the same size.
      await expect
        .poll(() => page.clock.runFor(50).then(() => camera(page)).then((eye) => apart(eye, stopFor(page, 'bill-splitter'))))
        .toBeLessThan(0.001);
    }
  });

  test('the browser moves off the glass when the room has to stop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await prepare(page);
    await toTry(page, 'qui7').press('Enter');
    await expectFlight(page, projects[1]);
    await expectOnGlass(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(view(page)).toHaveAttribute('data-room', 'reduced motion');
    await expectOverPicture(page);
    await page.keyboard.press('Escape');
    await expectClosed(page, 'qui7');
  });

  test('a project that opened before the room was there is not on a glass', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await graphics(page, { empty: true });
    await enter(page);
    await toTry(page, 'qui7').press('Enter');
    await expect(opened(page)).toBeVisible();
    await settled(page, 'on');
    await expectOverPicture(page);
    await page.keyboard.press('Escape');
    await expectClosed(page, 'qui7');
    await toTry(page, 'qui7').press('Enter');
    await page.clock.runFor(1800);
    await expectOnGlass(page);
  });

  test('the browser on the glass has no accessibility violations', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await prepare(page);
    await toTry(page, 'cluesday').press('Enter');
    await expectFlight(page, projects[3]);
    await expectLoads(page);
    await expectOnGlass(page);
    await page.clock.resume();
    const { violations, passes } = await new AxeBuilder({ page }).include('dialog').analyze();
    expect(passes.length).toBeGreaterThan(0);
    expect(violations.map(({ id, nodes }) => ({ id, where: nodes.map(({ target }) => target) }))).toEqual([]);
  });

  test('can be called off on the way, with Escape or the way back of the browser', async ({ page }) => {
    await prepare(page);
    for (const back of [() => page.keyboard.press('Escape'), () => page.goBack()]) {
      await toTry(page, 'cluesday').press('Enter');
      await page.clock.runFor(700);
      const halfway = await camera(page);
      await back();
      await expectClosed(page, 'cluesday');
      // It turns round where it is.
      await page.clock.runFor(70);
      expect(apart(await camera(page), halfway)).toBeLessThan(0.5);
      await expectAtRest(page);
      await page.clock.runFor(2000);
      await expect(opened(page)).toBeHidden();
    }
    // And another one can be chosen before it's back.
    await toTry(page, 'cluesday').press('Enter');
    await page.clock.runFor(700);
    await page.keyboard.press('Escape');
    await expectClosed(page, 'cluesday');
    await page.clock.runFor(200);
    await toTry(page, 'qui7').press('Enter');
    await expectFlight(page, projects[1]);
  });

  test('a second click on the way changes nothing', async ({ page }) => {
    await prepare(page);
    const before = await page.evaluate(() => history.length);
    await toTry(page, 'vanshavali').press('Enter');
    await page.clock.runFor(300);
    await toTry(page, 'vanshavali').press('Enter');
    await toTry(page, 'qui7').press('Enter');
    await page.clock.runFor(2500);
    await expectOpen(page, projects[2]);
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await button(page, 'Close').click();
    await expectClosed(page, 'vanshavali');
  });

  /** Closes the window in the same moment as something is chosen, before anything else happens. */
  const closeAndChoose = (page: Page, id: string) =>
    page.evaluate((id) => {
      document.querySelector<HTMLDialogElement>('.lab .window')!.close();
      document.querySelector<HTMLElement>(`#${id} .label`)!.click();
    }, id);

  test('opens a project again that was closed before the room drew another picture', async ({ page }) => {
    await prepare(page);
    await toTry(page, 'vanshavali').press('Enter');
    await expectFlight(page, projects[2]);
    const before = await page.evaluate(() => history.length);
    const again: [string, (typeof projects)[number], () => Promise<unknown>][] = [
      ['Escape and then Enter', projects[2], () => page.keyboard.press('Escape').then(() => page.keyboard.press('Enter'))],
      ['a click as it closes', projects[2], () => closeAndChoose(page, 'vanshavali')],
      ['back and forward', projects[2], () => page.goBack().then(() => page.goForward())],
      ['another one as it closes', projects[4], () => closeAndChoose(page, 'architect-typist')],
      ['the first one as it closes', projects[0], () => closeAndChoose(page, 'bill-splitter')],
    ];
    for (const [how, project, reopen] of again) {
      // The clock stands still, so the room draws nothing until it's chosen again.
      await reopen();
      await expect(page, how).toHaveURL(`/lab/#${project.id}`);
      await page.clock.runFor(1800);
      await expect(opened(page), how).toHaveAccessibleName(project.name);
      await expectInFront(page, project.id);
      expect(await page.evaluate(() => history.length), how).toBe(before);
    }
    // One step back is still the list, and nothing opens by itself after that.
    await page.keyboard.press('Escape');
    await expectClosed(page, 'bill-splitter');
    await expectAtRest(page);
    await page.clock.runFor(2000);
    await expect(opened(page)).toBeHidden();
  });

  test('a click after a project was closed or called off starts from the beginning', async ({ page }) => {
    await prepare(page);
    /** It opens, with nothing of its page there yet, and then it loads to its end. */
    async function expectFresh(project: (typeof projects)[number], how: string) {
      await expect.poll(() => page.clock.runFor(50).then(() => opened(page).isVisible()), { message: how, intervals: [20] }).toBe(true);
      await expect(status(page), how).toHaveText(/^Connecting/);
      await expect(opened(page), how).toHaveAccessibleName(project.name);
      await expect(opened(page).getByRole('heading'), how).toHaveCount(0);
      await expect(blocks(page), how).toHaveCount(0);
      await expect(button(page, 'Stop'), how).toHaveAttribute('aria-disabled', 'false');
      expect(await opened(page).locator('.page').evaluate((part) => part.scrollTop), how).toBe(0);
    }
    /** Loads about half of its picture. */
    async function loadHalf() {
      await page.clock.runFor(1000);
      await expect
        .poll(() => opened(page).locator('img:visible').evaluateAll((all) => all.every((img) => (img as HTMLImageElement).complete)))
        .toBe(true);
      await starts(page);
      await page.clock.runFor(1500);
      await expect(status(page)).toHaveText('1 picture left...');
      await expect(blocks(page)).toHaveCount(1);
      await opened(page).locator('.page').evaluate((part) => part.scrollTo(0, 40));
    }

    await toTry(page, 'qui7').press('Enter');
    await expectFresh(projects[1], 'the first time');
    for (const [how, leave] of [
      ['closed halfway', () => button(page, 'Close').click()],
      ['stopped, and then closed', () => button(page, 'Stop').click().then(() => button(page, 'Close').click())],
      ['closed once it was all there', () => page.clock.runFor(8000).then(() => button(page, 'Close').click())],
    ] as const) {
      await loadHalf();
      await leave();
      await expectClosed(page, 'qui7');
      // The camera is still on its way back.
      await page.clock.runFor(300);
      expect(Math.abs((await camera(page))[2])).toBeLessThan(3);
      await toTry(page, 'qui7').press('Enter');
      await expectFresh(projects[1], how);
    }

    await loadHalf();
    await closeAndChoose(page, 'qui7');
    await expectFresh(projects[1], 'closed and chosen at once');

    // Called off on the way, and chosen again before the camera is back.
    await page.keyboard.press('Escape');
    await expectAtRest(page);
    await toTry(page, 'qui7').press('Enter');
    await page.clock.runFor(700);
    await page.keyboard.press('Escape');
    await expectClosed(page, 'qui7');
    await page.clock.runFor(100);
    await toTry(page, 'qui7').press('Enter');
    await expectFlight(page, projects[1]);
    await page.clock.runFor(1000);
    await expectOpen(page, projects[1]);
  });

  test('the room stands still while a project is open, and follows the window', async ({ page }) => {
    await prepare(page);
    await toTry(page, 'qui7').press('Enter');
    await page.clock.runFor(1800);
    await expect(opened(page)).toBeVisible();
    const before = await pictures(page);
    await page.clock.runFor(3000);
    expect(await pictures(page)).toBe(before);

    // Another one in its list doesn't move the camera, and closing it goes back to that one.
    await opened(page).getByRole('combobox', { name: 'Address' }).selectOption('cluesday');
    await page.clock.runFor(500);
    expect(await pictures(page)).toBe(before);

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect.poll(() => page.clock.runFor(50).then(() => pictures(page))).toBe(before + 1);
    await expectInFront(page, 'qui7');
    await page.clock.runFor(1000);
    expect(await pictures(page)).toBe(before + 1);

    await button(page, 'Close').click();
    await expectClosed(page, 'cluesday');
    await expectAtRest(page);
    await page.clock.runFor(500);
    expect(await pictures(page)).toBeGreaterThan(before + 10);
  });

  test('goes on when the window changes on the way', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await toTry(page, 'vanshavali').press('Enter');
    await page.clock.runFor(600);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.clock.runFor(1200);
    await expect(opened(page)).toBeVisible();
    await expectInFront(page, 'vanshavali');

    // Also when it was called off before that.
    await page.keyboard.press('Escape');
    await expectClosed(page, 'vanshavali');
    await expectAtRest(page);
    await toTry(page, 'vanshavali').press('Enter');
    await page.clock.runFor(700);
    await page.keyboard.press('Escape');
    await page.clock.runFor(100);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAtRest(page);
  });

  test('paper has the words of the page while a project is open', async ({ page }) => {
    await prepare(page);
    await toTry(page, 'qui7').press('Enter');
    await page.clock.runFor(1800);
    await expect(opened(page)).toBeVisible();
    expect(new Set(await words(page))).toEqual(new Set(['0']));
    await page.emulateMedia({ media: 'print' });
    await expect.poll(async () => new Set(await words(page))).toEqual(new Set(['1']));
    await page.emulateMedia({ media: null });
    await expect.poll(async () => new Set(await words(page))).toEqual(new Set(['0']));
  });

  test('ends at once when the room has to stop, and the window opens', async ({ page }) => {
    for (const [reason, end] of [
      [
        'lost',
        () =>
          canvas(page).evaluate((canvas: HTMLCanvasElement) =>
            canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext(),
          ),
      ],
      ['reduced motion', () => page.emulateMedia({ reducedMotion: 'reduce' })],
    ] as const) {
      await page.goto('about:blank');
      await prepare(page);
      await toTry(page, 'qui7').press('Enter');
      await page.clock.runFor(600);
      await expect(opened(page)).toBeHidden();
      await end();
      await expect(view(page)).toHaveAttribute('data-room', reason);
      await expect(opened(page)).toHaveAccessibleName('QUI7');
      expect(new Set(await words(page))).toEqual(new Set(['1']));
      await page.keyboard.press('Escape');
      await expectClosed(page, 'qui7');
    }
  });

  test("the room isn't asked for at a project's own address, until its window is closed", async ({ page }) => {
    const asked = scripts(page);
    await graphics(page, { empty: true });
    await watch(page);
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await page.goto('/lab/#vanshavali', { waitUntil: 'networkidle' });
    await expect(opened(page)).toHaveAccessibleName('Vanshavali');
    await page.clock.runFor(8000);
    await expect(view(page)).not.toHaveAttribute('data-room');
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.filter((file) => roomCode.includes(file))).toEqual([]);

    await button(page, 'Close').click();
    await expectClosed(page, 'vanshavali');
    await settled(page, 'on');
    expect(asked.filter((file) => roomCode.includes(file))).toEqual(roomCode);
    await expectAtRest(page);
    await toTry(page, 'vanshavali').press('Enter');
    await expectFlight(page, projects[2]);
  });
});

test("no other page loads any of the lab's code", async ({ page }) => {
  expect(roomCode).toHaveLength(1);
  const asked = scripts(page);
  await graphics(page, { empty: true });
  await enter(page);
  await settled(page, 'on');
  const lab = new Set(asked.splice(0));
  expect([...lab]).toEqual(expect.arrayContaining(roomCode));

  const others = readdirSync('dist', { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => file.endsWith('index.html') && file !== 'lab/index.html');
  expect(others.length).toBeGreaterThan(10);
  for (const file of others) {
    await page.goto(`/${file.replace('index.html', '')}`, { waitUntil: 'networkidle' });
    const shared = asked.splice(0).filter((script) => lab.has(script));
    expect(shared, file).toEqual([]);
  }
});

test('names no company that made such windows', async ({ page }) => {
  await page.goto('/lab/');
  expect(await page.content()).not.toMatch(/microsoft|internet explorer|windows|netscape/i);
});
