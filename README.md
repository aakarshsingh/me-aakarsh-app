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
| `npm run check:site` | Checks `dist/` for broken internal links, phone numbers and email addresses other than `hello@aakarsh.app` |
| `npm run share-images` | Makes the pictures shown with shared links, from `dist/` |
| `npm run test:pages` | Opens the built site in a browser at 390px and 1280px |
| `npm run verify` | Runs all the checks in order, including the build |

`check:site`, `test:pages` and `share-images` read `dist/`, so build first. CI
runs `npm run verify` on every pull request and every push to `main`.
Before you run `verify` yourself, stop any `astro preview` of this project,
because Astro allows only one at a time.

`tests/pages/every-page.spec.ts` checks every page in the build, including new
ones: accessibility with [axe](https://github.com/dequelabs/axe-core), sideways
scrolling, reduced motion, the Tab key, JavaScript off, printing, what a shared
link shows, its main address, and that only links to other sites open a new tab.

## Changing the words

The words are in `src/content/`, apart from a few headings, the filter and the 404
page.

| File | What it holds |
|---|---|
| `changelog.yaml` | Every changelog entry |
| `beyond-work.yaml` | The map, the games, the films and the desk at the top of `/beyond-work/` |
| `skills.yaml` | The overview, every skill with where it was used, and the items under Still learning |
| `landing.yaml` | What the landing page says that no other file does, and the openings of `/skills/` and `/projects/` |
| `site.yaml` | The opening, how changes get made, known issues and the links at the bottom |
| `projects/*.md` | One file for each project page, with its lines and links on `/projects/` |
| `deep-dives/*.md` | One file for each longer story about work, such as `/work/java-upgrade/` |
| `slides.yaml` | Every slide of the talk at `/talks/architect-typist/` |
| `blueprint.yaml` | The floor plans, the signature and the visitor's entry at `/blueprint/`, and the link to it on the landing page |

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

**To add a skill,** put it in the list in `skills.yaml`:

```yaml
- name: The skill
  id: the-skill
  text: All of it, for the skills page.
  short: What it means in a sentence or two, for the landing page.
  tools: [Java 17]
  lastUsed: 2026
  proof:
    - text: Words for the link
      href: /work/#work-2023
  source: Where the facts come from
```

- `id` is the skill's own address on the page, such as `/skills/#the-skill`.
- `short` is required too. On the landing page, the skill's name links to the rest.
- `lastUsed` is the year of the work itself, not of the job title. `tools` can be
  left out.
- `deepDive` can name a file in `deep-dives/`, such as `java-upgrade`. Its link then shows
  with the skill on `/skills/`. The build fails when there's no such file.
- `proof` is required, or the build fails. It can be a project page here, a year of
  work in the changelog, such as `/work/#work-2023`, a page on Aakarsh's GitHub, or
  something of theirs on LinkedIn or YouTube.
- `source` works as it does in the changelog.
- Skills appear in the order they're written, and the landing page shows every one.
- `overview` is the large text at the top of the page. Each tool in it is a link to
  its skill, a project or the work page, and the build fails when one leads nowhere.
- `learning` holds the items under Still learning.

**To change "Currently working on",** edit `now` in `landing.yaml`:

```yaml
date: December 2026
work:
  highlights:
    - name: What it is
      text: What I'm doing, in a sentence or two.
      source: Where the facts come from
```

- `date` is shown beside the heading. Change it whenever you change a highlight,
  because nothing else tells a visitor how recent they are.
- `work` and `beyondWork` each need at least one highlight, and each ends with a link to
  its own changelog page.
- The build fails when the date or a `source` is missing.

**To change what `/projects/` says about a project,** edit `summary` in its file:

```yaml
summary:
  audience: Who it's for, in a sentence or two.
  broke: One thing that broke, in a sentence or two.
  links:
    - label: Code
      href: https://github.com/aakarshsingh/the-project
```

- All of it is required, with at least one link, or the build fails. The landing page
  doesn't show it.
- A link goes to an `https` address, or to a page on this site, such as
  `/talks/architect-typist/`. One that stays on this site opens in the same tab.
- Keep it true to the rest of the file, which has the longer version.
- A project has a picture, or a `drawing` like the one in `architect-typist.md`. The
  landing page uses the same one, unless `landing.yaml` has another picture for it.

**To add or change a game on `/beyond-work/`,** edit `games` in `beyond-work.yaml`:

```yaml
- name: The game
  text: What I do in it. [My profile](https://example.com)
  source: Where the facts come from
```

- The first one is beside the map, so it stays GeoGuessr. The others are in a row below
  it with `films`, where four fit on one line on a computer. `desk` has its own row.
- `source` is required, or the build fails. It works as it does in the changelog.
- The years on that page are the entries in `changelog.yaml` with `kind: life`.

**To add a deep dive,** put a file in `src/content/deep-dives/`, such as `java-upgrade.md`.
Its name is its address, as in `/work/java-upgrade/`:

```yaml
order: 2
title: What it's about
description: One sentence for search engines and shared links.
when: Work, 2025
story:
  short: One sentence for the home page, which has the title above it.
  text: All of it, in three or four sentences.
  source: Where the facts come from
parts:
  - heading: What had to change
    paragraphs:
      - A paragraph, which can have a [link](https://example.com).
    source: Where the facts come from
```

- `order` is its place in the row, and each needs its own. Each page ends with a link to
  the next one, so adding a page never means changing the one before it.
- Every `source` is required, or the build fails. It works as it does in the changelog.
- The home page and `/work/` list it by themselves. Name it as the `deepDive` of a skill
  if it belongs to one, and link to it from its entry in `changelog.yaml`.
- `drawing` can be left out. With `kind: lanes`, as in `java-upgrade.md`, it shows what moved
  to a new version, what stayed on the old one, and what was built with one to run on the
  other. With `kind: system`, as in `live-updates.md`, it shows the parts of a system and
  its boundary. A part can have a `drawing` too, which is a sequence diagram.

**To add or change a slide,** edit the list in `slides.yaml`:

```yaml
- id: the-slide
  heading: What it's about
  content:
    - A paragraph, which can have a [link](https://example.com).
    - said:
        - by: The coding agent
          text: What the agent says, in typewriter type.
        - by: Me
          text: What Aakarsh says, in blue.
    - drawing: architect-typist
  source: Where the facts come from
```

- Slides appear in the order they're written.
- `id` is the slide's own address, such as `/talks/architect-typist/#the-slide`.
  Changing it breaks links that people have shared.
- `content` is any mix of paragraphs, conversations and a project's drawing. `by` is
  `Me`, `The coding agent` or `The coding agent's notes`.
- `source` is required, or the build fails. It isn't on the page, but anyone can read it
  here.
- A slide with a reconstructed conversation or story has a link to the first one, which
  says that this is a retelling.
- Look at a changed slide on a phone. When the words don't fit, the slide scrolls and
  shows "More below".

**To change a word on `/blueprint/`,** edit `blueprint.yaml`:

- `paragraphs` is the story as text, which has to be complete without a script. With the
  drawings, `how` takes the place of the second paragraph.
- Words in `{braces}` are filled in by the script, and the build fails when one is missing.
- The rooms and their doors are in `src/blueprint/plans.ts`. Look at a changed plan at
  360, 390 and 768px.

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
| Custom domain | `me.aakarsh.app`. Railway manages its DNS records |
| Edge rules | One, which answers 403 to bots that collect text for AI training |

- **Releases:** a push to `main` goes live only after its GitHub checks pass.
- **Previews:** each pull request gets its own temporary public address.
- **Headers:** `public/_headers` sets them on every page.
- **Old addresses:** `public/_redirects` forwards them. `astro preview` ignores that file,
  so try one on a preview.
- **Search engines:** every page has a `noindex` tag unless
  `RAILWAY_ENVIRONMENT_NAME` is `production` during the build. Railway sets that
  name, so previews and local builds stay hidden. `robots.txt` allows crawling
  because search engines have to open a page to see the tag. Every page except the
  404 page also names its address on `me.aakarsh.app` as the main one.
- **AI training:** `robots.txt` asks the bots that collect text for AI training to stay
  out. It's a request, so the edge rule also refuses GPTBot, ClaudeBot, CCBot,
  meta-externalagent and Amazonbot by the name they send, everywhere except
  `robots.txt`. Google and Apple have no separate bot to refuse. A bot that gives
  another name still gets in.
