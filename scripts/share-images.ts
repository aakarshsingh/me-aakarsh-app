// Makes the pictures that apps show when someone shares a link: one for each
// project, one for the skills, one for the blueprint, and one for every other page.
// Each has the page's name and the first sentence of its description, read from the
// built site.
//
// The pictures are kept in the repo, so run this again after changing either.
//
// Usage: npm run build && npm run share-images

import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import astroConfig from '../astro.config.ts';

const output = 'public/share';

async function dataUrl(file: string, type: string): Promise<string> {
  return `data:${type};base64,${(await readFile(file)).toString('base64')}`;
}

const font = await dataUrl(
  'node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2',
  'font/woff2',
);
const paper = await dataUrl('src/assets/landing/paper.webp', 'image/webp');
const favicon = await dataUrl('public/favicon.svg', 'image/svg+xml');
const address = new URL(astroConfig.site!).host;

const card = `<!doctype html>
<style>
  @font-face {
    font-family: 'Source Serif 4';
    font-weight: 200 900;
    src: url('${font}');
  }
  body {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    box-sizing: border-box;
    height: 100vh;
    margin: 0;
    padding: 84px 96px 72px;
    font: 400 46px/1.35 'Source Serif 4';
    color: #1a1a1a;
    background: url('${paper}') 0 0 / 400px;
  }
  h1 {
    margin: 0 0 24px;
    font-size: 104px;
    font-weight: 600;
    line-height: 1.1;
    letter-spacing: -0.01em;
  }
  p { margin: 0; }
  footer {
    display: flex;
    align-items: center;
    gap: 18px;
    padding-top: 30px;
    border-top: 8px double #1a1a1a;
    font-size: 34px;
  }
  img { width: 44px; }
</style>
<main><h1></h1><p></p></main>
<footer><img src="${favicon}" alt="">${address}</footer>`;

// Each project has a folder. The page that lists them all is a file beside those.
const projects = (await readdir('dist/projects', { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name);
const pages = [
  { name: 'changelog', file: 'dist/index.html' },
  { name: 'skills', file: 'dist/skills/index.html' },
  { name: 'blueprint', file: 'dist/blueprint/index.html' },
  ...projects.map((name) => ({ name, file: `dist/projects/${name}/index.html` })),
];

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const { name, file } of pages) {
    await access(file);
    await page.goto(pathToFileURL(path.resolve(file)).href);
    const heading = await page.locator('h1').innerText();
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    const sentence = description?.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? description;
    if (!heading || !sentence) throw new Error(`${file} has no name or description.`);

    await page.setContent(card);
    await page.locator('h1').evaluate((element, text) => (element.textContent = text), heading);
    await page.locator('p').evaluate((element, text) => (element.textContent = text), sentence);
    const fonts = await page.evaluate(
      async () => (await document.fonts.load('400 46px "Source Serif 4"')).length,
    );
    if (fonts === 0) throw new Error('The font did not load.');
    const fits = await page.evaluate(
      () =>
        document.documentElement.scrollHeight <= innerHeight &&
        document.documentElement.scrollWidth <= innerWidth,
    );
    if (!fits) throw new Error(`The words for ${name} are too long for its picture.`);

    await writeFile(path.join(output, `${name}.png`), await page.screenshot());
    console.log(`${name}.png: ${heading}. ${sentence}`);
  }
} finally {
  await browser.close();
}
