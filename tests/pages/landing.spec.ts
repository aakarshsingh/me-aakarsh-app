import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const sections = [
  { name: 'Work', id: 'work' },
  { name: 'How I work', id: 'how-i-work' },
  { name: 'Projects', id: 'projects' },
  { name: 'Changelog', id: 'changelog' },
];

// Read from the build, so a new page is checked without being added here.
const paths = readdirSync('dist', { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.html'))
  .map((file) => (file === '404.html' ? '/no-such-page/' : `/${file.replace(/index\.html$/, '')}`));

const projectFiles = readdirSync('src/content/projects').map((file) => file.replace(/\.md$/, ''));

const main = (page: Page) => page.getByRole('main');
const siteNav = (page: Page) => page.getByRole('navigation', { name: 'Site' });
const siteLinks = (page: Page) => siteNav(page).getByRole('link');

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('the sections come in order, after the name, photo and opening', async ({ page }) => {
    await page.goto('/');
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Aakarsh Singh');
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText([
      'Work',
      'How I work',
      'Known issues',
      'Projects',
      'Changelog',
    ]);
    for (const { name, id } of sections) {
      await expect(page.locator(`#${id}`).getByRole('heading', { level: 2 }).first()).toHaveText(name);
    }

    const photo = main(page).getByRole('img').first();
    await expect(photo).toHaveAttribute('alt', /Aakarsh/);
    const width = () => photo.evaluate((img: HTMLImageElement) => img.naturalWidth);
    await expect.poll(width).toBeGreaterThan(0);
    // Both come before the first section.
    const text = await main(page).innerText();
    expect(text.indexOf('principal engineer in Bengaluru')).toBeLessThan(text.indexOf('How I work'));
    expect((await photo.boundingBox())!.y).toBeLessThan(
      (await page.locator('#work').boundingBox())!.y,
    );
  });

  test('every section has something in it', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#work').getByRole('heading', { level: 3 })).toHaveCount(2);
    await expect(page.locator('#work')).toContainText('since October 2023.');
    await expect(page.locator('#how-i-work p')).not.toHaveCount(0);
    await expect(page.locator('#how-i-work').getByRole('listitem')).not.toHaveCount(0);
    await expect(page.locator('#changelog').getByRole('listitem')).not.toHaveCount(0);
  });

  test('QUI7 is first, and every project is there once with its picture', async ({ page }) => {
    await page.goto('/');
    const projects = page.locator('#projects');
    await expect(projects.getByRole('heading', { level: 3 }).first()).toHaveText('QUI7');
    const links = await projects
      .getByRole('link')
      .evaluateAll((all) => all.map((link) => link.getAttribute('href')));
    expect(links.toSorted()).toEqual(projectFiles.map((name) => `/projects/${name}/`).toSorted());

    // The drawing for Architect-Typist isn't a file, so it's described here.
    await expect(projects.locator('img')).toHaveCount(projectFiles.length - 1);
    const drawing = projects.locator('svg[role="img"]').filter({ visible: true });
    await expect(drawing).toHaveCount(1);
    const isPhone = page.viewportSize()!.width < 768;
    await expect(drawing).toHaveAttribute('aria-label', isPhone ? /^The first three/ : /^Five steps/);
    await expect(drawing).toContainText('Plan');
    // Both can be read. A phone has room for only the first three steps.
    await expect(drawing.getByText('Check')).toHaveCount(isPhone ? 0 : 1);
    const edge = (await drawing.boundingBox())!;
    for (const word of await drawing.locator('text').all()) {
      const box = (await word.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(12);
      expect(box.x + box.width).toBeLessThan(edge.x + edge.width - 4);
    }
    for (const picture of await projects.locator('img').all()) {
      await picture.scrollIntoViewIfNeeded();
      const width = () => picture.evaluate((img: HTMLImageElement) => img.naturalWidth);
      await expect.poll(width).toBeGreaterThan(0);
    }
  });

  test('on a phone, the small pictures start at their left edge', async ({ page }) => {
    await page.goto('/');
    const isPhone = page.viewportSize()!.width < 768;
    const small = page.locator('#projects li:not(:first-child) img');
    await expect(small).not.toHaveCount(0);
    for (const picture of await small.all()) {
      await expect(picture).toHaveCSS('object-position', isPhone ? '0% 0%' : '50% 0%');
    }
  });

  test('on a phone, QUI7 has the closer crop from its own page, and all of it shows', async ({ page }) => {
    await page.goto('/');
    const picture = page.locator('#projects li:first-child img');
    await picture.scrollIntoViewIfNeeded();
    const shown = () => picture.evaluate((img: HTMLImageElement) => img.complete && img.currentSrc);
    if (page.viewportSize()!.width < 560) {
      await expect.poll(shown).toMatch(/\/qui7-phone\./);
      const shapes = await picture.evaluate((img: HTMLImageElement) => [
        img.clientWidth / img.clientHeight,
        img.naturalWidth / img.naturalHeight,
      ]);
      expect(shapes[0]).toBeCloseTo(shapes[1], 1);
    } else {
      await expect.poll(shown).toMatch(/\/qui7\./);
    }
  });

  test('the short changelog repeats nothing from the rest of the page', async ({ page }) => {
    await page.goto('/changelog/');
    const whole = await main(page).locator('.period li > :last-child').allInnerTexts();

    await page.goto('/');
    const entries = await page.locator('#changelog li > :last-child').allInnerTexts();
    expect(entries).not.toEqual([]);
    expect(new Set(entries).size).toBe(entries.length);
    // Each is an entry from the changelog, in the same words.
    expect(whole).toEqual(expect.arrayContaining(entries));

    const elsewhere = await main(page).locator('section:not(#changelog)').allInnerTexts();
    for (const entry of entries) expect(elsewhere.join('\n')).not.toContain(entry);
    // An entry that links to a project's page is the one that introduces it.
    await expect(page.locator('#changelog li a[href^="/projects/"]')).toHaveCount(0);
  });

  test('it links to the whole changelog, and to the work entries', async ({ page }) => {
    for (const [section, address] of [
      ['#work', '/work/'],
      ['#changelog', '/changelog/'],
    ]) {
      await page.goto('/');
      await page.locator(`${section} a[href="${address}"]`).click();
      await expect(page).toHaveURL(address);
    }
  });

  for (const path of paths) {
    test(`${path} has the same links at the top`, async ({ page }) => {
      await page.goto(path);
      await expect(siteLinks(page)).toHaveText(['Aakarsh Singh', ...sections.map(({ name }) => name)]);
      const addresses = await siteLinks(page).evaluateAll((links) =>
        links.map((link) => link.getAttribute('href')),
      );
      expect(addresses).toEqual(['/', ...sections.map(({ id }) => `/#${id}`)]);
      for (const link of await siteLinks(page).all()) {
        await expect(link).toBeVisible();
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('banner')).toBeHidden();
    });
  }

  test('the links at the top lead home and to each section', async ({ page }) => {
    for (const { name, id } of sections) {
      await page.goto('/projects/qui7/');
      await siteNav(page).getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(`/#${id}`);
      await expect(page.locator(`#${id}`).getByRole('heading').first()).toBeInViewport();
    }
    await page.goto('/work/');
    await siteLinks(page).first().click();
    await expect(page).toHaveURL('/');
  });
});

test('no copy of the photo says where or how it was taken', () => {
  const built = readdirSync('dist', { recursive: true, encoding: 'utf8' }).filter((file) =>
    /aakarsh\.[^\\/]*\.(avif|jpe?g|png|webp)$/i.test(file),
  );
  expect(built).not.toEqual([]);
  for (const file of ['src/assets/aakarsh.jpg', ...built.map((name) => `dist/${name}`)]) {
    const bytes = readFileSync(file).toString('latin1');
    // Where JPEG and WebP files keep camera and location details.
    for (const mark of ['Exif', 'EXIF', 'XMP ', 'ns.adobe.com', 'Photoshop']) {
      expect(bytes.includes(mark), `${file} has ${mark}`).toBe(false);
    }
  }
});

test('text is easy to read on every speck of the paper, which stays off print', async ({ page }) => {
  await page.goto('/');
  const lowest = await page.evaluate(async () => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const luminance = (rgb: ArrayLike<number>) => {
      const [r, g, b] = [rgb[0], rgb[1], rgb[2]].map((value) => {
        const part = value / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

    const root = getComputedStyle(document.documentElement);
    const names = ['ink', 'heading', 'quiet', 'link', 'visited', 'added', 'changed', 'fixed', 'removed'];
    const text = names.map((name) => {
      context.fillStyle = root.getPropertyValue(`--${name}`);
      context.fillRect(0, 0, 1, 1);
      return { name, value: luminance(context.getImageData(0, 0, 1, 1).data) };
    });

    const paper = new Image();
    paper.src = getComputedStyle(document.body).backgroundImage.match(/url\("(.+)"\)/)![1];
    await paper.decode();
    context.canvas.width = paper.width;
    context.canvas.height = paper.height;
    context.drawImage(paper, 0, 0);
    const { data } = context.getImageData(0, 0, paper.width, paper.height);
    let [darkest, lightest] = [1, 0];
    for (let at = 0; at < data.length; at += 4) {
      const value = luminance(data.subarray(at, at + 3));
      darkest = Math.min(darkest, value);
      lightest = Math.max(lightest, value);
    }
    return text.map(({ name, value }) => ({
      name,
      contrast: Math.min(contrast(value, darkest), contrast(value, lightest)),
    }));
  });
  expect(lowest).toHaveLength(9);
  for (const { name, contrast } of lowest) {
    expect(contrast, `${name} on the paper`).toBeGreaterThanOrEqual(4.5);
  }

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('body')).toHaveCSS('background-image', 'none');
});
