import { expect, test } from '@playwright/test';

test('the home page shows the name and fits the screen', async ({ page }, testInfo) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aakarsh Singh');

  const width = await page.evaluate(() => ({
    screen: window.innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(width.screen).toBe(testInfo.project.use.viewport?.width);
  expect(width.content).toBeLessThanOrEqual(width.screen);
});
