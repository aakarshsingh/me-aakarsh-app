import { readdirSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// In the order on the page. Without a script, each link to try one goes straight to its
// demo, and Architect-Typist's goes to its slides.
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

      const links = item.getByRole('link');
      await expect(links).toHaveCount(2);
      await expect(links.nth(0)).toHaveAttribute('href', demo);
      await expect(links.nth(1)).toHaveAttribute('href', `/projects/${id}/`);
      await expect(links.nth(1)).toHaveText(new RegExp(`${name}$`));
      for (const link of await links.all()) {
        await expect(link).toBeVisible();
        // Easy to hit with a finger.
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
    // Heard on their own, no two links sound the same.
    const names = await list(page).getByRole('link').allInnerTexts();
    expect(new Set(names).size).toBe(projects.length * 2);
    expect(elsewhere).toEqual([]);
  });

  test('opens on the picture of the room, and says that it is an experiment', async ({ page }) => {
    await page.goto('/lab/');
    await expect(room(page)).toBeInViewport({ ratio: 1 });
    expect(await room(page).evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth))).toBeGreaterThan(0);
    await expect(main(page).getByRole('heading', { level: 1 })).toBeInViewport();
    await expect(main(page).getByText('Experimental', { exact: true })).toBeInViewport();

    const bottom = async (of: ReturnType<typeof room>) => {
      const { y, height } = (await of.boundingBox())!;
      return y + height;
    };
    expect(await bottom(room(page))).toBeLessThanOrEqual((await list(page).boundingBox())!.y);
  });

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

/** The window that a project opens in. */
const opened = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => opened(page).getByRole('button', { name, exact: true });
const status = (page: Page) => opened(page).getByRole('status');
/** Covers a picture with blocks until it has come in. */
const blocks = (page: Page) => opened(page).locator('canvas');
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
  const tab = context.waitForEvent('page');
  await toTry(page, 'vanshavali').click({ modifiers: ['ControlOrMeta'] });
  await expect(await tab).toHaveURL('https://vanshavali.aakarsh.app/mock');
  await expect(opened(page)).toBeHidden();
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

      await page.clock.runFor(3000);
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

  test('Stop leaves it as it is, and Refresh starts again', async ({ page }) => {
    await toTry(page, 'qui7').click();
    await page.clock.runFor(1000);
    await arrived(page);
    await page.clock.runFor(2500);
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
    await page.clock.runFor(2000);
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
      if (empty) gl.drawElementsInstanced = gl.drawArrays = gl.generateMipmap = gl.blitFramebuffer = () => {};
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

  test('stands where the tall picture was taken once that one is showing', async ({ page }) => {
    await page.route('**/room-tall.jpg', (route) => route.fulfill({ path: 'src/assets/lab/room-tall.jpg' }));
    await graphics(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await enter(page);
    await page.addStyleTag({ content: 'body > header { display: none } .lab .room { height: 100vh !important }' });
    // It starts at the wide one, and follows when the picture changes.
    await settled(page, 'on');
    const clip = (await view(page).boundingBox())!;
    const wide = await page.screenshot({ clip });
    await room(page).evaluate(async (img: HTMLImageElement) => {
      img.removeAttribute('srcset');
      img.src = '/room-tall.jpg';
      await img.decode();
    });
    await canvas(page).evaluate((canvas) => (canvas.style.visibility = 'hidden'));
    const tall = await page.screenshot({ clip });
    await canvas(page).evaluate((canvas) => (canvas.style.visibility = ''));
    await page.clock.runFor(200);

    const { apart, colours } = await compare(page, [tall, await page.screenshot({ clip })], [24, 52]);
    expect(colours).toBeGreaterThan(300);
    expect(apart).toBeGreaterThan(0);
    // A camera 30 cm further left or right gives about 5.
    expect(apart).toBeLessThan(3);
    // From the wide place it would look like this.
    expect((await compare(page, [tall, wide], [24, 52])).apart).toBeGreaterThan(10);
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
