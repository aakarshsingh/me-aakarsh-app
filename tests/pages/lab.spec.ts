import { readFileSync } from 'node:fs';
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
