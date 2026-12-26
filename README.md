# me.aakarsh.app

The source for Aakarsh Singh's personal site. It's a static site built with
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
| `npm run test:pages` | Opens the built site in a browser at 390px and 1280px |
| `npm run verify` | Runs all the checks above in order, including the build |

`check:site` and `test:pages` read `dist/`, so build first. CI runs
`npm run verify` on every pull request and every push to `main`.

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

- **Releases:** a push to `main` goes live only after its GitHub checks pass.
- **Previews:** each pull request gets its own temporary public address.
- **Headers:** `public/_headers` sets them on every page. It includes `noindex`,
  which keeps the site out of search engines and has to be removed at launch.
