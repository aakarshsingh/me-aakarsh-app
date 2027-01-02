import AxeBuilder from '@axe-core/playwright';
import { expect, test, type FrameLocator, type Page } from '@playwright/test';

const path = '/lab/cluesday/';

// The order after two rounds. Jugaadesque and Supernovas are level, and have tables 5 and 7.
const atStart = [
  'Silly Point 7 8.5 15.5',
  'Jugaadesque 8 7.25 15.25',
  'Supernovas 6.5 8.75 15.25',
  'Les Quizérables 9 6 15',
  'Table Manners 7.5 7 14.5',
  'Only Guesses 5 8.25 13.25',
];
// As the boxes go, by table. Table Manners come from fifth to first.
const round3 = ['5', '6.5', '7.25', '8', '10', '9.5'];
const afterRound3 = [
  'Table Manners 7.5 7 10 24.5',
  'Les Quizérables 9 6 8 23',
  'Only Guesses 5 8.25 9.5 22.75',
  'Supernovas 6.5 8.75 7.25 22.5',
  'Jugaadesque 8 7.25 6.5 21.75',
  'Silly Point 7 8.5 5 20.5',
];

type Place = Page | FrameLocator;
const boxes = (at: Place) => at.getByRole('group', { name: /^Points for round/ }).getByRole('textbox');
const button = (at: Place, name: string) => at.getByRole('button', { name, exact: true });
/** The button under the points, whatever it says now. */
const mark = (at: Place) => at.locator('.mark');
const status = (at: Place) => at.getByRole('status');
const scoreboard = (at: Place) => at.getByRole('table', { name: 'Scoreboard' });

/** Each row that shows, without its place. */
const rows = (at: Place) =>
  scoreboard(at)
    .locator('tbody tr')
    .evaluateAll((all) =>
      all.map((row) =>
        [...row.children]
          .slice(1)
          .filter((cell) => cell.checkVisibility())
          .map((cell) => cell.textContent)
          .join(' '),
      ),
    );

const expectRows = (at: Place, expected: string[]) => expect.poll(() => rows(at)).toEqual(expected);

async function type(at: Place, points: string[]) {
  for (const [i, value] of points.entries()) await boxes(at).nth(i).fill(value);
}

test('starts with two rounds done, and round 3 waiting for its points', async ({ page }) => {
  await page.goto(path);
  await expectRows(page, atStart);
  await expect(button(page, 'Round 2, done')).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Round 3')).toHaveAttribute('aria-pressed', 'true');
  await expect(boxes(page)).toHaveCount(6);
  for (const box of await boxes(page).all()) await expect(box).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Table 11 Les Quizérables' })).toBeVisible();
  await expect(status(page)).toBeEmpty();
});

// By finger on the phone.
test('a round can be played with a mouse or a finger, and only shows once it is done', async ({ page, hasTouch }) => {
  await page.goto(path);
  const press = (name: string) => (hasTouch ? button(page, name).tap() : button(page, name).click());
  await type(page, round3);
  await expectRows(page, atStart);
  await expect(status(page)).toBeEmpty();

  await press('Mark round 3 as done');
  await expectRows(page, afterRound3);
  await expect(status(page)).toHaveText('Round 3 is on the scoreboard. In first place: Table Manners, with 24.5.');
  await expect(button(page, 'Round 3, done')).toBeVisible();

  // There's nothing left to press until the points change.
  await expect(mark(page)).toHaveText('Round 3 ✓');
  await expect(mark(page)).toHaveAttribute('aria-disabled', 'true');
  for (const [i, value] of round3.entries()) await expect(boxes(page).nth(i)).toHaveValue(value);

  await press('Reset Demo');
  await expectRows(page, atStart);
  await expect(status(page)).toHaveText('The demo is back at round 3.');
  await expect(button(page, 'Round 3')).toHaveAttribute('aria-pressed', 'true');
  for (const box of await boxes(page).all()) await expect(box).toHaveValue('');
});

test('a round can be played with only the keyboard', async ({ page }) => {
  await page.goto(path);
  await button(page, 'Round 3').focus();
  await page.keyboard.press('Enter');
  for (let tabs = 0; tabs < 4; tabs++) await page.keyboard.press('Tab');
  await expect(boxes(page).first()).toBeFocused();
  // Enter goes to the next table, and then to the button.
  for (const value of round3) {
    await page.keyboard.type(value);
    await page.keyboard.press('Enter');
  }
  await expect(button(page, 'Mark round 3 as done')).toBeFocused();
  await expectRows(page, atStart);
  await page.keyboard.press('Enter');
  await expectRows(page, afterRound3);
  // The focus stays, and pressing it again does nothing.
  await expect(mark(page)).toBeFocused();
  await expect(mark(page)).toHaveText('Round 3 ✓');
  await status(page).evaluate((said) => (said.textContent = ''));
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expectRows(page, afterRound3);
  await expect(status(page)).toBeEmpty();
});

test('a key held down in the last box never reaches the button', async ({ page }) => {
  await page.goto(path);
  await boxes(page).last().focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(button(page, 'Mark round 3 as done')).toBeFocused();
  await expect(status(page)).toBeEmpty();
});

test('the other rounds work too, in any order', async ({ page }) => {
  await page.goto(path);
  await button(page, 'Round 6').click();
  await type(page, ['1', '', '', '', '', '4.25']);
  await button(page, 'Mark round 6 as done').click();
  await expectRows(page, [
    'Only Guesses 5 8.25 4.25 17.5',
    'Silly Point 7 8.5 1 16.5',
    'Jugaadesque 8 7.25 — 15.25',
    'Supernovas 6.5 8.75 — 15.25',
    'Les Quizérables 9 6 — 15',
    'Table Manners 7.5 7 — 14.5',
  ]);
  expect(await scoreboard(page).getByRole('columnheader').allInnerTexts()).toEqual(
    ['#', 'Team', 'R1', 'R2', 'R6', 'Total'].map((name) => expect.stringContaining(name)),
  );
});

test('new points in a done round wait for the button, which then shows that it is done again', async ({ page }) => {
  await page.goto(path);
  await button(page, 'Round 2, done').click();
  await expect(mark(page)).toHaveText('Round 2 ✓');
  await expect(boxes(page).first()).toHaveValue('8.5');

  await boxes(page).first().fill('4');
  await expect(mark(page)).toHaveText('Update round 2 scores');
  await expect(mark(page)).not.toHaveAttribute('aria-disabled');
  await boxes(page).first().blur();
  await expectRows(page, atStart);
  await expect(status(page)).toBeEmpty();

  // The same points as before are no change, however they're written.
  await boxes(page).first().fill('8.50');
  await expect(mark(page)).toHaveText('Round 2 ✓');

  // They're still there after a look at another round, which has its own button.
  await boxes(page).first().fill('4');
  await button(page, 'Round 1, done').click();
  await expect(mark(page)).toHaveText('Round 1 ✓');
  await button(page, 'Round 3').click();
  await expect(mark(page)).toHaveText('Mark round 3 as done');
  await mark(page).click();
  await expect.poll(async () => (await rows(page))[0]).toBe('Silly Point 7 8.5 — 15.5');
  await button(page, 'Round 2, done').click();
  await expect(boxes(page).first()).toHaveValue('4');

  await button(page, 'Update round 2 scores').click();
  await expect.poll(async () => (await rows(page)).at(-1)).toBe('Silly Point 7 4 — 11');
  await expect(status(page)).toHaveText('The scoreboard has changed. In first place: Jugaadesque, with 15.25.');
  await expect(mark(page)).toHaveText('Round 2 ✓');
  await expect(button(page, 'Round 2, done')).toBeVisible();

  // Reset also forgets points that were typed and not used.
  await boxes(page).first().fill('1');
  await button(page, 'Reset Demo').click();
  await expectRows(page, atStart);
  await button(page, 'Round 2, done').click();
  await expect(boxes(page).first()).toHaveValue('8.5');
  await expect(mark(page)).toHaveText('Round 2 ✓');
});

test("what isn't a number is marked, and doesn't count", async ({ page }) => {
  await page.goto(path);
  const wrong = page.getByText('Points have to be a number');
  await type(page, ['7x', '5']);
  await button(page, 'Mark round 3 as done').click();
  await expect(wrong).toBeVisible();
  await expect(boxes(page).first()).toHaveAttribute('aria-invalid', 'true');
  await expect(boxes(page).nth(1)).not.toHaveAttribute('aria-invalid');
  await expect.poll(async () => (await rows(page))[1]).toBe('Silly Point 7 8.5 — 15.5');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, where: nodes.map(({ target }) => target) }))).toEqual([]);

  await boxes(page).first().fill('7.5');
  await expect(wrong).toBeHidden();
  await button(page, 'Update round 3 scores').click();
  await expect.poll(async () => (await rows(page))[0]).toBe('Silly Point 7 8.5 7.5 23');
});

test('asks no other site for anything, and stores nothing', async ({ page, baseURL, context }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto(path, { waitUntil: 'networkidle' });
  expect(asked.length).toBeGreaterThan(0);
  const arrived = asked.length;
  await type(page, round3);
  await button(page, 'Mark round 3 as done').click();
  await expectRows(page, afterRound3);
  await page.waitForLoadState('networkidle');
  expect(asked.filter((url) => new URL(url).origin !== baseURL)).toEqual([]);
  // Nothing at all once the page is there.
  expect(asked.slice(arrived)).toEqual([]);
  expect(await page.evaluate(async () => [localStorage.length, sessionStorage.length, (await indexedDB.databases()).length])).toEqual([0, 0, 0]);
  expect(await context.cookies()).toEqual([]);
});

/** The demo in a frame of this size, as in the lab's window. */
async function framed(page: Page, width: number, height: number) {
  await page.setViewportSize({ width: width + 40, height: height + 40 });
  await page.route('**/frame-test', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Frame</title><iframe title="Demo" src="${path}" style="width:${width}px;height:${height}px;border:0"></iframe>`,
    }),
  );
  await page.goto('/frame-test');
  const frame = page.frameLocator('iframe');
  await expectRows(frame, atStart);
  return frame;
}

for (const [width, height, isSideBySide] of [
  [745, 460, true],
  [360, 630, false],
  [820, 230, true],
] as const) {
  test(`fits the lab's window at ${width}x${height}, also with every round done`, async ({ page, hasTouch }) => {
    const frame = await framed(page, width, height);

    // The window has its own buttons, so the site's links aren't there.
    await expect(frame.getByRole('navigation')).toHaveCount(0);
    await expect(frame.getByRole('contentinfo')).toHaveCount(0);
    await expect(frame.getByRole('link')).toHaveCount(0);

    const sides = frame.locator('.side');
    const [left, right] = [(await sides.nth(0).boundingBox())!, (await sides.nth(1).boundingBox())!];
    expect(right.x > left.x + left.width - 1).toBe(isSideBySide);
    expect(right.y > left.y + left.height - 1).toBe(!isSideBySide);

    const expectFits = async () => {
      const { across, board, cut } = await frame.locator('html').evaluate((html) => {
        const board = html.querySelector('.board')!;
        // Names on the quizmaster's side and on the scoreboard, and what each has room for.
        const cut = [...html.querySelectorAll('.name, tbody .team')]
          .filter((name) => {
            const range = document.createRange();
            range.selectNodeContents(name);
            const words = range.getBoundingClientRect();
            const room = name.closest('th, label')!.getBoundingClientRect();
            return !words.width || words.left < room.left - 1 || words.right > room.right + 1;
          })
          .map((name) => name.textContent);
        return { across: html.scrollWidth - html.clientWidth, board: board.scrollWidth - board.clientWidth, cut };
      });
      expect({ across, board, cut }).toEqual({ across: 0, board: 0, cut: [] });
      await expect(frame.locator('tbody .team')).toHaveCount(6);
      await expect(frame.locator('.name')).toHaveCount(6);
    };
    await expectFits();
    // On a laptop the whole round can be played without scrolling. A finger gets taller buttons.
    if (height === 460 && !hasTouch) await expect(button(frame, 'Mark round 3 as done')).toBeInViewport({ ratio: 1 });

    for (const round of [3, 4, 5, 6]) {
      await button(frame, `Round ${round}`).click();
      await type(frame, ['7.25', '8.75', '10.5', '9.25', '6.75', '8.25']);
      await button(frame, `Mark round ${round} as done`).click();
    }
    await expect.poll(async () => (await rows(frame))[0]).toBe('Supernovas 6.5 8.75 10.5 10.5 10.5 10.5 57.25');
    await expectFits();
  });
}

test("has the site's links in its own tab", async ({ page }) => {
  await page.goto(path);
  await expect(page.getByRole('navigation', { name: 'Site' })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toBeVisible();
});

test('without a script it shows the scoreboard, and says what it needs', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${baseURL}${path}`);
  await expect(page.getByText('This demo needs JavaScript.')).toBeVisible();
  await expect(scoreboard(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quizmaster' })).toBeHidden();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await context.close();
});

test('prints the scoreboard on one sheet, without the controls', async ({ page }) => {
  await page.goto(path);
  await page.emulateMedia({ media: 'print' });
  await expect(scoreboard(page)).toBeVisible();
  for (const control of await page.locator('.cluesday :is(button, input)').all()) await expect(control).toBeHidden();
  await page.emulateMedia({ media: null });
  for (const format of ['A4', 'Letter']) {
    const sheets = (await page.pdf({ format })).toString('latin1').match(/\/Type\s*\/Page\b/g);
    expect(sheets, format).toHaveLength(1);
  }
});
