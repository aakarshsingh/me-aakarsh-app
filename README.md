# me.aakarsh.app

The source for Aakarsh Singh's personal site,
[me.aakarsh.app](https://me.aakarsh.app). It's a static site built with
[Astro](https://astro.build).

## Set up

You need Node 24.

```sh
npm ci
npx playwright install --only-shell chromium
```

The second command downloads the browser that the page tests use.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the site locally and reloads on changes |
| `npm run check` | Checks types |
| `npm test` | Runs the unit tests |
| `npm run build` | Builds the site into `dist/` |
| `npm run check:site` | Checks `dist/` for broken internal links, phone numbers and email addresses |
| `npm run share-images` | Makes the pictures shown with shared links, from `dist/` |
| `npm run test:pages` | Opens the built site in a browser at 390px and 1280px |
| `npm run verify` | Runs all the checks in order, including the build |

`check:site`, `test:pages` and `share-images` read `dist/`, so build first. CI
runs `npm run verify` on every pull request and every push to `main`.
Before you run `verify` yourself, stop any `astro preview` of this project,
because Astro allows only one at a time.

`tests/pages/every-page.spec.ts` checks every page in the build, including new
ones: accessibility with [axe](https://github.com/dequelabs/axe-core), sideways
scrolling, reduced motion, the Tab key, JavaScript off, printing, and what a
shared link shows.

## Changing the words

The words are in `src/content/`, apart from a few headings, the filter and the 404
page.

| File | What it holds |
|---|---|
| `changelog.yaml` | Every changelog entry |
| `landing.yaml` | What the landing page says that no other file does |
| `site.yaml` | The opening, how changes get made, known issues and the links at the bottom |
| `projects/*.md` | One file for each project page |

**To add a changelog entry,** put it under its period in `changelog.yaml`:

```yaml
- kind: life
  label: Added
  text: A [link](https://example.com) and some words.
  source: Where the fact comes from
```

- `kind` is `work` or `life`. `label` is `Added`, `Changed`, `Fixed` or `Removed`.
- `source` is required, or the build fails. It isn't on the page, but this repo is
  public, so anyone can read it.
- Entries appear in the order they're written. A new period is named by the year
  it starts. On `/changelog/`, periods that start before 2023 are folded.
- The landing page finds some entries by how they start. If you reword the start of
  one of those, the build fails and says which.

**After changing a project's name or the first sentence of a description,** or
adding a project, remake the share images and look at them. No check notices an
old one.

```sh
npm run build && npm run share-images
```

## Hosting

[Railway](https://railway.com) serves the site as a static Website service. Its
config files can't describe a Website yet, so these settings live in the
dashboard:

| Setting | Value |
|---|---|
| Project and service | `me-aakarsh-app`, `site` |
| Source | `aakarshsingh/me-aakarsh-app`, branch `main` |
| Website type | Static site |
| Output directory | `dist` |
| Fallback file | `none`, so an unknown address returns 404 |
| Wait for CI | On |
| PR environments | On |
| Custom domain | `me.aakarsh.app`, with its DNS records at name.com |

- **Releases:** a push to `main` goes live only after its GitHub checks pass.
- **Previews:** each pull request gets its own temporary public address.
- **Headers:** `public/_headers` sets them on every page.
- **Search engines:** every page has a `noindex` tag unless
  `RAILWAY_ENVIRONMENT_NAME` is `production` during the build. Railway sets that
  name, so previews and local builds stay hidden. `robots.txt` allows crawling
  because search engines have to open a page to see the tag.
