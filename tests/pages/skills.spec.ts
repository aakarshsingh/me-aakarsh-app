import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { splitLinks } from '../../src/lib/changelog.ts';

// Read from the content file, so adding or rewording a skill can't break a test.
const content = readFileSync('src/content/skills.yaml', 'utf8');
const [listed, learning] = content.split(/^  learning:/m);
const values = (from: string, field: string) =>
  [...from.matchAll(new RegExp(`^[ -]+${field}: (.+?)\\s*$`, 'gm'))].map((match) => match[1]);

const names = [...listed.matchAll(/^    - name: (.+?)\s*$/gm)].map((match) => match[1]);
const ids = values(listed, 'id');
// A longer story comes before the rest, on the page as in the file.
const addresses = [...listed.matchAll(/^[ -]+(deepDive|href): (.+?)\s*$/gm)].map(([, field, value]) =>
  field === 'href' ? value : `/work/${value}/`,
);
const shorts = values(listed, 'short');
const learningNames = values(learning, 'name');

// The first text in the file. A link in it is written as [words](address).
const overview = splitLinks(values(content, 'text')[0]);
const plain = (text: string) =>
  splitLinks(text)
    .map((part) => part.text)
    .join('');
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

const main = (page: Page) => page.getByRole('main');
const skills = (page: Page) => main(page).locator('.skill');
const say = (page: Page) => main(page).locator('.overview');
const proof = (page: Page) => main(page).locator('.skill .proof a');

test('the content file has the skills that these tests are for', () => {
  expect(names.length).toBeGreaterThan(3);
  expect(addresses.length).toBeGreaterThanOrEqual(names.length);
  expect(ids).toHaveLength(names.length);
  expect(shorts).toHaveLength(names.length);
  expect(learningNames.length).toBeGreaterThan(1);
  expect(overview.filter(({ href }) => href).length).toBeGreaterThan(5);
});

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('every skill says what it is, how recent it is and where it was done', async ({ page }) => {
    await page.goto('/skills/');
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText([
      'Skills',
      'Still learning',
    ]);

    const years = values(listed, 'lastUsed');
    for (const [at, name] of names.entries()) {
      const skill = skills(page).nth(at);
      await expect(skill.getByRole('heading', { level: 3 })).toContainText(name);
      await expect(skill.getByRole('heading', { level: 3 })).toContainText(years[at]);
      await expect(skill.locator('.proof a')).not.toHaveCount(0);
    }

    // Skills, tools, themes and the last part, all of them on show.
    const shown = flat(await main(page).innerText());
    for (const text of [...values(content, 'name'), ...values(content, 'text')]) {
      expect(shown).toContain(plain(text));
    }
    const tools = values(listed, 'tools').flatMap((list) => list.slice(1, -1).split(', '));
    expect(tools).not.toEqual([]);
    for (const tool of tools) expect(shown).toContain(tool);
    // It's for the people who edit the file.
    for (const source of values(content, 'source')) expect(shown).not.toContain(source);
  });

  test('the overview comes first, and each link in it lands where it says', async ({ page }) => {
    await page.goto('/skills/');
    expect(flat(await say(page).innerText())).toBe(overview.map(({ text }) => text).join(''));
    await expect(page.locator('.overview ~ h2').first()).toHaveText('Skills');

    const expected = overview.filter(({ href }) => href);
    const links = say(page).getByRole('link');
    expect((await links.allInnerTexts()).map(flat)).toEqual(expected.map(({ text }) => text));

    for (const [at, { href }] of expected.entries()) {
      await page.goto('/skills/');
      await links.nth(at).click();
      await expect(page).toHaveURL(href!);
      const id = href!.split('#')[1];
      const place = id ? page.locator(':target') : main(page);
      await expect(place.getByRole('heading').first()).toBeInViewport();
      if (id) await expect(place).toContainText(names[ids.indexOf(id)]);
    }
  });

  test('every proof link leads to a place that exists', async ({ page }) => {
    await page.goto('/skills/');
    const links = await proof(page).evaluateAll((all) => all.map((a) => a.getAttribute('href')!));
    expect(links).toEqual(addresses);

    for (const [at, address] of links.entries()) {
      // Another site can be down, so only its address is checked, by the build.
      if (!address.startsWith('/')) continue;
      await page.goto('/skills/');
      await proof(page).nth(at).click();
      await expect(page).toHaveURL(address);
      const place = address.includes('#') ? page.locator(':target') : main(page);
      await expect(place).toBeInViewport();
      const year = address.match(/#work-(\d{4})$/)?.[1];
      if (year) {
        await expect(place.getByRole('heading')).toContainText(year);
        await expect(place.getByRole('listitem').first()).toBeInViewport();
      }
    }
  });

  test('each year of the changelog has its own address', async ({ page }) => {
    for (const path of ['/changelog/', '/work/', '/beyond-work/']) {
      await page.goto(path);
      const ids = await main(page)
        .locator('.period')
        .evaluateAll((periods) => periods.map(({ id }) => id));
      expect(ids).not.toEqual([]);
      for (const id of ids) expect(id).toMatch(/^(work|life)-\d{4}$/);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  test('the home page has all of them after Currently working on, and leads to their page', async ({
    page,
  }) => {
    await page.goto('/');
    const section = page.locator('#now + #skills');
    await expect(section.getByRole('heading', { level: 3 })).toHaveText(names);
    await section.locator('a[href="/skills/"]').click();
    await expect(page).toHaveURL('/skills/');
  });

  test('the home page has only the short text of each skill', async ({ page }) => {
    await page.goto('/');
    const short = page.locator('#skills p');
    await expect(short).toHaveText(shorts.map(plain));
    // A number stays on the same line as the word before it, such as Java 17.
    for (const text of await short.allTextContents()) expect(text).not.toMatch(/ \d/);
  });

  test('each skill on the home page is one tap from its details', async ({ page }) => {
    for (const [at, name] of names.entries()) {
      await page.goto('/');
      await page.locator('#skills').getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(`/skills/#${ids[at]}`);
      const heading = page.locator(':target').getByRole('heading', { level: 3 });
      await expect(heading).toContainText(name);
      await expect(heading).toBeInViewport();
    }
  });
});

test('nothing scrolls sideways, from the smallest phone to a wide screen', async ({ page }) => {
  for (const path of ['/skills/', '/']) {
    await page.goto(path);
    for (const width of [320, 344, 360, 390, 430, 560, 600, 768, 1024, 1280, 1600]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('the overview fits its lines, and keeps each word and version number whole', async ({ page }) => {
  await page.goto('/skills/');
  for (const size of ['100%', '200%']) {
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), size);
    for (const width of [320, 344, 360, 390, 430, 560, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const { overflow, broken } = await say(page).evaluate((element) => {
        const broken: string[] = [];
        const edge = element.getBoundingClientRect().right;
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode as Text;
          // A no-break space holds a version number to its name, so they count as
          // one word here.
          for (const { 0: word, index } of node.data.matchAll(/[^ \n]+/g)) {
            const range = document.createRange();
            range.setStart(node, index);
            range.setEnd(node, index + word.length);
            const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
            const outside = range.getBoundingClientRect().right > edge + 0.5;
            if (new Set(tops).size > 1 || outside) broken.push(word);
          }
        }
        const root = document.documentElement;
        return { broken, overflow: root.scrollWidth - root.clientWidth };
      });
      expect(overflow, `${size} at ${width}px`).toBeLessThanOrEqual(0);
      expect(broken, `${size} at ${width}px`).toEqual([]);
    }
  }
  const text = (await say(page).textContent())!;
  for (const { text: words, href } of overview) {
    if (href && /\d/.test(words)) expect(text).toContain(words.replace(/ (?=\d)/g, '\u00a0'));
  }
});

test('the links to each section share one line on a phone, whichever is open', async ({ page }) => {
  const links = page.getByRole('navigation', { name: 'Site' }).getByRole('listitem');
  for (const path of ['/skills/', '/work/', '/projects/', '/beyond-work/']) {
    await page.goto(path);
    // Text is up to 2% wider on other systems.
    await page.evaluate(() => (document.body.style.letterSpacing = '0.009em'));
    for (const width of [360, 375, 390, 412]) {
      await page.setViewportSize({ width, height: 800 });
      const tops = await links.evaluateAll((all) =>
        all.map((link) => Math.round(link.getBoundingClientRect().top)),
      );
      expect(new Set(tops).size, `lines on ${path} at ${width}px`).toBe(1);
    }
  }
});

test('on paper, it says whose skills they are and where to see them', async ({ page }) => {
  await page.goto('/skills/');
  await page.emulateMedia({ media: 'print' });
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Aakarsh Singh');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
  for (const whole of [say(page), ...(await skills(page).all())]) {
    await expect(whole).toHaveCSS('break-inside', 'avoid');
  }
  // Paper can't be clicked, so each link is followed by its address.
  const printed = await proof(page).evaluateAll((links) =>
    links.map((link) => getComputedStyle(link.closest('li')!, '::after').content),
  );
  expect(printed).toHaveLength(addresses.length);
  for (const [at, address] of addresses.entries()) {
    const whole = address.startsWith('/') ? `me.aakarsh.app${address}` : address.slice(8);
    expect(printed[at]).toContain(whole);
  }
});
