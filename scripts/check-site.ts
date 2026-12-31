// Reads the built site and fails on a broken internal link, a phone number or an
// email address. Reports say where a contact detail is but never repeat it,
// because CI logs on a public repo can be read by anyone.
//
// Usage: node scripts/check-site.ts [folder]

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import astroConfig from '../astro.config.ts';

export interface Problem {
  file: string;
  line: number;
  kind: 'broken link' | 'phone number' | 'email address';
  detail: string;
}

interface Page {
  html: string;
  ids: Set<string>;
}

// Everything else is read as text, so a new text format is checked by default.
const binaryFile = /\.(avif|gif|ico|jpe?g|mp4|otf|pdf|png|ttf|webm|webp|woff2?)$/i;

// The lookbehind keeps long unbroken text, such as inlined images, fast to search.
const email = /(?<![a-z0-9._%+-])[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)+([a-z]{2,})/gi;
// photo@2x.png has the same shape as an email address.
const fileEnding = /^(avif|css|gif|ico|jpe?g|js|json|mjs|png|svg|webp)$/i;
const allowedEmails = new Set(['hello@aakarsh.app']);

const gap = String.raw`[\s.\-\u2010-\u2015]?`;
const phones = [
  // With a country code: +91 98765 43210, +44 20 7946 0958
  /(?<![\w)\]])\+\d{1,3}(?:[\s().\-\u2010-\u2015]{0,2}\d){7,12}(?!\w)/g,
  // Indian mobile, with or without a leading 0 or 91: 98765-43210
  new RegExp(String.raw`(?<![\w.+])(?:(?:0|91)${gap})?[6-9]\d{4}${gap}\d{5}(?![\w])`, 'g'),
  // Three, three and four digits: (555) 010-1234
  /(?<![\w.+])(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?!\w)/g,
];

const namedEntities: Record<string, string> = {
  amp: '&',
  commat: '@',
  gt: '>',
  lt: '<',
  nbsp: ' ',
  period: '.',
  plus: '+',
  quot: '"',
};

function decodeEntities(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (whole, hex, decimal, name) => {
    if (name) return namedEntities[name.toLowerCase()] ?? whole;
    const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** Blanks out matches but keeps their line breaks, so line numbers stay right. */
function blank(text: string, pattern: RegExp): string {
  return text.replace(pattern, (match) => match.replace(/[^\n]/g, ' '));
}

function lineAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

function findContactDetails(file: string, content: string): Problem[] {
  // Searched whole, because a phone number can wrap onto the next line.
  const text = decodeEntities(content).replace(/%40/g, '@');

  const emails = [...text.matchAll(email)].filter(
    (match) => !fileEnding.test(match[1]) && !allowedEmails.has(match[0].toLowerCase()),
  );
  emails.push(
    ...[...text.matchAll(/mailto:([^\s"'<>?#]*)/gi)].filter(
      (match) => !allowedEmails.has(match[1].toLowerCase()),
    ),
  );
  const numbers = [...phones, /["'=]\s*tel:/gi].flatMap((phone) => [...text.matchAll(phone)]);

  // One report per line is enough, however many patterns match there.
  const report = (kind: Problem['kind'], matches: RegExpExecArray[]): Problem[] =>
    [...new Set(matches.map((match) => lineAt(text, match.index)))].map((line) => ({
      file,
      line,
      kind,
      detail: 'hidden from this report',
    }));

  return [...report('email address', emails), ...report('phone number', numbers)];
}

/** Every address a page points to, with where it was found. */
function findLinks(html: string): { address: string; index: number }[] {
  const links: { address: string; index: number }[] = [];
  const tag = /<[a-z]((?:[^"'>]|"[^"]*"|'[^']*')*)>/gi;
  const attribute = /([^\s"'>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

  for (const { 1: attributes, index } of html.matchAll(tag)) {
    for (const [, name, double, single, bare] of attributes.matchAll(attribute)) {
      const value = decodeEntities(double ?? single ?? bare).trim();
      if (/^(href|src|poster)$/i.test(name)) links.push({ address: value, index });
      if (/^srcset$/i.test(name)) {
        for (const candidate of value.split(/,\s+/)) {
          links.push({ address: candidate.trim().split(/\s+/)[0], index });
        }
      }
    }
  }
  return links;
}

/** The built file a path is served from, or undefined if there isn't one. */
function servedFile(pathname: string, files: Set<string>): string | undefined {
  const name = pathname.replace(/^\/+/, '');
  const folder = name === '' || name.endsWith('/') ? name : `${name}/`;
  return [name, `${folder}index.html`].find((candidate) => files.has(candidate));
}

function findBrokenLinks(
  file: string,
  pages: Map<string, Page>,
  files: Set<string>,
  site: string,
): Problem[] {
  const { html } = pages.get(file)!;
  const base = new URL(file.replace(/(^|\/)index\.html$/, '$1'), `${new URL(site).origin}/`);
  const problems: Problem[] = [];

  for (const { address, index } of findLinks(html)) {
    const report = (reason: string) =>
      problems.push({ file, line: lineAt(html, index), kind: 'broken link', detail: reason });

    let url: URL;
    let pathname: string;
    let place: string;
    try {
      url = new URL(address, base);
      if (url.origin !== base.origin) continue;
      pathname = decodeURIComponent(url.pathname);
      place = decodeURIComponent(url.hash.slice(1));
    } catch {
      report('the address cannot be read');
      continue;
    }

    // An address can hold a contact detail too, so don't repeat that either.
    const shown = findContactDetails(file, address).length > 0 ? 'hidden address' : address;
    const target = servedFile(pathname, files);
    if (!target) {
      report(`${shown} does not exist`);
    } else if (place && place !== 'top' && pages.has(target) && !pages.get(target)!.ids.has(place)) {
      report(`${shown} points to a place that is not on that page`);
    }
  }
  return problems;
}

export async function checkSite(folder: string, site: string): Promise<Problem[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)))
    .map((name) => name.split(path.sep).join('/'))
    .sort();

  const pages = new Map<string, Page>();
  const problems: Problem[] = [];

  for (const file of files.filter((name) => !binaryFile.test(name))) {
    const content = await readFile(path.join(folder, file), 'utf8');
    problems.push(...findContactDetails(file, content));

    if (file.endsWith('.html')) {
      // Comments and script text can look like links without being any.
      const html = blank(
        blank(content, /<!--[\s\S]*?-->/g),
        /(?<=<(script|style)\b[^>]*>)[\s\S]*?(?=<\/\1>)/gi,
      );
      const ids = [...html.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)];
      pages.set(file, {
        html,
        ids: new Set(ids.map((id) => decodeEntities(id[1] ?? id[2] ?? id[3]))),
      });
    }
  }

  // Checking nothing must not look like a pass.
  if (pages.size === 0) throw new Error(`There are no pages in ${folder}. Run the build first.`);

  const allFiles = new Set(files);
  for (const file of pages.keys()) {
    problems.push(...findBrokenLinks(file, pages, allFiles, site));
  }
  return problems;
}

if (import.meta.main) {
  const folder = process.argv[2] ?? 'dist';
  if (!astroConfig.site) throw new Error('Set `site` in astro.config.ts.');

  const problems = await checkSite(folder, astroConfig.site);
  for (const { file, line, kind, detail } of problems) {
    console.error(`${file}:${line} ${kind}: ${detail}`);
  }
  if (problems.length > 0) {
    console.error(`\nThe site check found ${problems.length} problem(s).`);
    process.exitCode = 1;
  } else {
    console.log('The site check found no problems.');
  }
}
