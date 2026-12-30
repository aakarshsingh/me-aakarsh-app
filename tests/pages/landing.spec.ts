import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const sections = [
  { name: 'Currently working on', id: 'now' },
  { name: 'Skills', id: 'skills' },
  { name: 'Deep dives', id: 'deep-dives' },
  { name: 'How I work', id: 'how-i-work' },
  { name: 'Projects', id: 'projects' },
  { name: 'Changelog', id: 'changelog' },
];

// How I work leads to its section of this page. The others have their own.
const topLinks = [
  { name: 'Work', href: '/work/' },
  { name: 'Skills', href: '/skills/' },
  { name: 'How I work', href: '/#how-i-work' },
  { name: 'Projects', href: '/projects/' },
  { name: 'Beyond work', href: '/beyond-work/' },
];

/**
 * The link at the top for the page that's open. The home page, the whole changelog
 * and the 404 page have none. */
const currentLink = (path: string): string | undefined => {
  if (/^\/(projects|talks)\//.test(path)) return '/projects/';
  if (path.startsWith('/work/')) return '/work/';
  const others: Record<string, string> = {
    '/skills/': '/skills/',
    '/beyond-work/': '/beyond-work/',
    '/blueprint/': '/#how-i-work',
  };
  return others[path];
};

// Read from the content file, so changing a highlight can't break a test.
const now = readFileSync('src/content/landing.yaml', 'utf8')
  .split(/^  now:/m)[1]
  .split(/^  \w/m)[0];
const values = (from: string, field: string) =>
  [...from.matchAll(new RegExp(`^[ -]+${field}: (.+?)\\s*$`, 'gm'))].map((match) => match[1]);
const [date] = values(now, 'date');
const parts = [
  { id: 'work', heading: 'Work', address: '/work/', words: now.split(/^    beyondWork:/m)[0] },
  { id: 'beyond-work', heading: 'Beyond work', address: '/beyond-work/', words: now.split(/^    beyondWork:/m)[1] },
].map(({ words, ...part }) => ({
  ...part,
  link: values(words, 'link')[0],
  highlights: values(words, 'name'),
  texts: values(words, 'text'),
}));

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
      'Currently working on',
      'Skills',
      'Deep dives',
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
    expect(text.indexOf('principal application software engineer in Bengaluru')).toBeLessThan(text.indexOf('How I work'));
    expect((await photo.boundingBox())!.y).toBeLessThan(
      (await page.locator('#now').boundingBox())!.y,
    );
  });

  test('every section has something in it', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hero')).toContainText('in Bengaluru.');
    await expect(page.locator('#how-i-work p')).not.toHaveCount(0);
    await expect(page.locator('#how-i-work').getByRole('listitem')).not.toHaveCount(0);
    await expect(page.locator('#changelog').getByRole('listitem')).not.toHaveCount(0);
  });

  test('Currently working on has its date, and highlights from work and from outside it', async ({
    page,
  }) => {
    await page.goto('/');
    const section = page.locator('#now');
    expect(date).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    await expect(section.locator('.head')).toContainText(date);
    // Work comes first, also on a phone.
    await expect(section.getByRole('heading', { level: 3 })).toHaveText(['Work', 'Beyond work']);

    for (const { id, heading, link, highlights, texts } of parts) {
      expect(highlights).not.toEqual([]);
      expect(texts).toHaveLength(highlights.length);
      const part = section.locator(`#${id}`);
      await expect(part.getByRole('heading', { level: 3 })).toHaveText(heading);
      await expect(part.getByRole('heading', { level: 4 })).toHaveText(highlights);
      await expect(part.locator('.highlight p')).toHaveText(texts);
      await expect(part.getByRole('link')).toHaveText(link);
    }
    // They're for the people who edit the file.
    const shown = await section.innerText();
    for (const source of values(now, 'source')) expect(shown).not.toContain(source);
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
    await expect(drawing).toHaveAttribute('aria-label', /^Five steps/);
    // A phone has its own drawing, with the same steps and notes as the wide one.
    const said = (await drawing.locator('text').allTextContents()).join(' ').replace(/\s+/g, ' ');
    for (const words of ['Design', 'Plan', 'Build', 'Check', "What's needed"]) {
      expect(said).toContain(words);
    }
    for (const note of [
      'I craft and lock these first',
      'then the agent does the typing',
      'then I try to break it',
    ]) {
      expect(said).toContain(note);
    }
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

  test('on a phone, every picture is as wide as the section', async ({ page }) => {
    test.skip(page.viewportSize()!.width >= 768, 'A wide screen has the words beside the pictures.');
    await page.goto('/');
    const width = (await page.locator('#projects ul').boundingBox())!.width;
    const pictures = page.locator('#projects li :is(img, svg)').filter({ visible: true });
    await expect(pictures).toHaveCount(projectFiles.length);
    for (const picture of await pictures.all()) {
      // Each has a line of 1px on both sides.
      expect((await picture.boundingBox())!.width).toBeGreaterThanOrEqual(width - 2.5);
    }
  });

  for (const project of ['qui7', 'bill-splitter']) {
    test(`on a phone, ${project} has the closer crop from its own page, and all of it shows`, async ({ page }) => {
      await page.goto('/');
      const picture = page.locator(`#projects li:has(a[href="/projects/${project}/"]) img`);
      await picture.scrollIntoViewIfNeeded();
      const shown = () => picture.evaluate((img: HTMLImageElement) => img.complete && img.currentSrc);
      if (page.viewportSize()!.width < 560) {
        await expect.poll(shown).toMatch(new RegExp(`/${project}-phone\\.`));
        const shapes = await picture.evaluate((img: HTMLImageElement) => [
          img.clientWidth / img.clientHeight,
          img.naturalWidth / img.naturalHeight,
        ]);
        expect(shapes[0]).toBeCloseTo(shapes[1], 1);
      } else {
        await expect.poll(shown).toMatch(new RegExp(`/${project}\\.`));
      }
    });
  }

  test("each project's picture is clearly nearer to its own words than to another's", async ({ page }) => {
    await page.goto('/');
    const gaps = await page.locator('#projects li').evaluateAll((projects) => {
      const gap = (a: DOMRect, b: DOMRect) =>
        Math.hypot(
          Math.max(0, a.left - b.right, b.left - a.right),
          Math.max(0, a.top - b.bottom, b.top - a.bottom),
        );
      const parts = projects.map((project) => ({
        name: project.querySelector('h3')!.textContent!.trim(),
        picture: project.querySelector('.picture')!.getBoundingClientRect(),
        words: [...project.querySelectorAll('h3, p')].map((part) => part.getBoundingClientRect()),
      }));
      return parts.map(({ name, picture, words }) => ({
        name,
        // The far one of its name and its text, and the near one of everyone else's.
        own: Math.max(...words.map((part) => gap(picture, part))),
        other: Math.min(
          ...parts
            .filter((project) => project.name !== name)
            .flatMap((project) => project.words.map((part) => gap(picture, part))),
        ),
      }));
    });
    expect(gaps).toHaveLength(projectFiles.length);
    for (const { name, own, other } of gaps) {
      expect(other, `${name}: ${own}px from its own words`).toBeGreaterThanOrEqual(own * 2);
    }
  });

  test('each part of Currently working on and How I work stays with its own heading', async ({ page }) => {
    await page.goto('/');
    const edges = async (selector: string) => {
      const box = (await page.locator(selector).boundingBox())!;
      return { top: box.y, bottom: box.y + box.height };
    };
    for (const { id, highlights } of parts) {
      for (let at = 1; at < highlights.length; at += 1) {
        const before = await edges(`#${id} .highlight >> nth=${at - 1} >> p`);
        const heading = await edges(`#${id} .highlight >> nth=${at} >> h4`);
        const words = await edges(`#${id} .highlight >> nth=${at} >> p`);
        expect(heading.top - before.bottom).toBeGreaterThanOrEqual((words.top - heading.bottom) * 2);
      }
    }
    const [work, beyondWork] = [await edges('#work'), await edges('#beyond-work')];

    // The two parts are side by side on a wide screen.
    if (page.viewportSize()!.width >= 768) {
      expect(beyondWork.top).toBe(work.top);
      return;
    }
    expect(beyondWork.top - work.bottom).toBeGreaterThanOrEqual(24);
    const howIWork = await edges('#how-i-work p:last-child');
    const knownIssues = await edges('#how-i-work .two > :nth-child(2) .head');
    const issues = await edges('#how-i-work .issues');
    expect(knownIssues.top - howIWork.bottom).toBeGreaterThanOrEqual(
      (issues.top - knownIssues.bottom) * 2,
    );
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

  test('it links to the whole changelog, and each part to its own', async ({ page }) => {
    for (const [section, address] of [
      ...parts.map(({ id, address }) => [`#${id}`, address]),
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
      await expect(siteLinks(page)).toHaveText(['AS', ...topLinks.map(({ name }) => name)]);
      // A screen reader also says the whole name. The initials stay in it, for
      // someone who picks a link by saying the words they see.
      await expect(siteLinks(page).first()).toHaveAccessibleName('AS, Aakarsh Singh');
      const addresses = await siteLinks(page).evaluateAll((links) =>
        links.map((link) => link.getAttribute('href')),
      );
      expect(addresses).toEqual(['/', ...topLinks.map(({ href }) => href)]);
      for (const link of await siteLinks(page).all()) {
        await expect(link).toBeVisible();
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('banner')).toBeHidden();
    });

    test(`${path} shows which of the links at the top is open`, async ({ page }) => {
      await page.goto(path);
      const marked = await siteLinks(page).evaluateAll((links) =>
        links
          .filter((link) => link.hasAttribute('aria-current'))
          .map((link) => [link.getAttribute('href'), link.getAttribute('aria-current')]),
      );
      const current = currentLink(path);
      // A project's page is under Projects, but it isn't the page that Projects opens. A deep
      // dive is under Work in the same way, and the blueprint is under How I work.
      expect(marked).toEqual(current ? [[current, current === path ? 'page' : 'true']] : []);

      // A line under it, so that colour isn't the only sign.
      for (const link of await siteLinks(page).all()) {
        const isCurrent = (await link.getAttribute('href')) === current;
        await expect(link).toHaveCSS('text-decoration-line', isCurrent ? 'underline' : 'none');
      }
    });
  }

  test('the links at the top lead home, to their own pages and to a section of the home page', async ({ page }) => {
    for (const { name, href } of topLinks) {
      await page.goto('/projects/qui7/');
      await siteNav(page).getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(href);
      const place = href.startsWith('/#') ? page.locator(href.slice(1)) : main(page);
      await expect(place.getByRole('heading').first()).toBeInViewport();
    }
    // From the page that Work opens.
    await page.goto('/work/');
    await siteLinks(page).first().click();
    await expect(page).toHaveURL('/');
  });
});

test('on paper, each highlight has its name and stays whole', async ({ page }) => {
  await page.goto('/');
  await page.emulateMedia({ media: 'print' });
  const highlights = page.locator('#now .highlight');
  await expect(highlights).toHaveCount(parts.flatMap(({ highlights }) => highlights).length);
  for (const highlight of await highlights.all()) {
    await expect(highlight).toHaveCSS('break-inside', 'avoid');
    await expect(highlight.getByRole('heading', { level: 4 })).toBeVisible();
  }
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
