import { readFileSync } from 'node:fs';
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

test('names no company that made such windows', async ({ page }) => {
  await page.goto('/lab/');
  expect(await page.content()).not.toMatch(/microsoft|internet explorer|windows|netscape/i);
});
