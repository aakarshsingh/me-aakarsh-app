import { existsSync, readFileSync } from 'node:fs';
import { defineCollection, reference } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { plans, type PlanName } from './blueprint/plans.ts';
import { ROUNDS } from './lab/cluesday.ts';
import { linkedText, periodSchema, splitLinks } from './lib/changelog.ts';

const text = z.string().trim().min(1);
const elsewhere = z.url({ protocol: /^https$/ });
const publicEmail = z.literal('mailto:hello@aakarsh.app');
const links = z.array(z.strictObject({ label: text, href: elsewhere.or(publicEmail) })).min(1);
// These can also lead to a page on this site, such as /talks/architect-typist/.
const projectLinks = z
  .array(z.strictObject({ label: text, href: elsewhere.or(z.string().regex(/^\/(?!\/)[^\s)]*$/)) }))
  .min(1);

const changelog = defineCollection({
  loader: file('src/content/changelog.yaml'),
  schema: periodSchema,
});

const site = defineCollection({
  loader: file('src/content/site.yaml'),
  schema: z.strictObject({
    name: text,
    description: text,
    intro: z.array(linkedText).min(1),
    printing: text,
    howChangesGetMade: z.strictObject({ heading: text, paragraphs: z.array(linkedText).min(1) }),
    knownIssues: z.strictObject({ heading: text, items: z.array(linkedText).min(1) }),
    links,
  }),
});

const paragraphs = z.array(linkedText).min(1);
const steps = z.strictObject({ note: text, steps: z.array(text).min(1) });
const drawing = z.strictObject({ alt: text, mine: steps, after: steps, shared: steps, source: text });

// Every part is required, so a page can't be built without one.
const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: 'src/content/projects' }),
  schema: ({ image }) =>
    z.strictObject({
      name: text,
      description: text,
      intro: paragraphs,
      picture: z.union([
        z.strictObject({
          src: image(),
          // A closer crop for phones, when the writing in the picture is small.
          phone: image().optional(),
          alt: text,
          caption: text,
        }),
        z.strictObject({ drawing, caption: text }),
      ]),
      audience: paragraphs,
      decision: paragraphs,
      broke: paragraphs,
      // For the page with every project.
      summary: z.strictObject({ audience: text, broke: text, links: projectLinks }),
      changelog: z
        .array(
          z.strictObject({
            title: text,
            entries: z
              .array(
                z.strictObject({
                  label: z.enum(['Added', 'Changed', 'Fixed', 'Removed']),
                  text: linkedText,
                  source: text,
                }),
              )
              .min(1),
          }),
        )
        .min(1),
    }),
});

const sourced = z.strictObject({ text: linkedText, source: text });
const named = sourced.extend({ name: text });

// One half of what they're working on now, and the link to the rest of it.
const highlights = z.strictObject({
  heading: text,
  link: text,
  highlights: z.array(named).min(1),
});

// Only what the landing page says that no other file does, and the words around the
// lists on /skills/ and /projects/.
const landing = defineCollection({
  loader: file('src/content/landing.yaml'),
  schema: ({ image }) =>
    z.strictObject({
      title: text,
      description: sourced,
      photo: z.strictObject({ src: image(), alt: text }),
      sections: z.strictObject({
        work: text,
        skills: text,
        deepDives: text,
        howIWork: text,
        projects: text,
        beyondWork: text,
        changelog: text,
      }),
      now: z.strictObject({
        heading: text,
        // Required, so that a visitor can always tell how recent this is.
        date: text,
        work: highlights,
        beyondWork: highlights,
      }),
      skills: z.strictObject({ link: text, description: sourced }),
      projectsPage: z.strictObject({ opening: sourced, description: sourced }),
      projects: z
        .array(
          z.strictObject({
            project: reference('projects'),
            // Left out when the project's changelog entry says it already.
            text: sourced.optional(),
            // Left out when the picture on the project's own page fits here too.
            picture: image().optional(),
          }),
        )
        .min(1),
      changelog: z.strictObject({
        link: text,
        entries: z.array(z.strictObject({ period: reference('changelog'), starts: text })).min(1),
      }),
    }),
});

// What /beyond-work/ says before its years, which come from the changelog.
const beyondWork = defineCollection({
  loader: file('src/content/beyond-work.yaml'),
  schema: z.strictObject({
    heading: text,
    opening: sourced,
    map: z.strictObject({ alt: text, was: text, wasTld: text, went: text, wentTld: text }),
    games: z.array(named).min(1),
    films: named,
    desk: named,
    years: text,
  }),
});

// A longer story about something at work. The whole of it comes first, and then the parts.
const lane = z.strictObject({ name: text, detail: text });
// BuildDrawing.astro
const lanes = z.strictObject({
  kind: z.literal('lanes'),
  alt: text,
  before: text,
  after: text,
  move: lane,
  stay: lane,
  hybrid: lane.extend({ built: text, runs: text }),
  source: text,
});
// SystemDrawing.astro
const system = z.strictObject({
  kind: z.literal('system'),
  alt: text,
  origin: text,
  boundary: text,
  broker: text,
  queue: text,
  framework: text,
  address: text,
  receiver: text,
  connection: text,
  message: text,
  acknowledgement: text,
  source: text,
});
// SequenceDrawing.astro
const sequence = z.strictObject({
  alt: text,
  broker: text,
  framework: text,
  receiver: text,
  message: text,
  loop: text,
  // When the loop goes on, as in UML, on two lines.
  while: z.tuple([text, text]),
  connect: text,
  again: text,
  optional: text,
  when: text,
  acknowledge: text,
  source: text,
});
const deepDives = defineCollection({
  loader: glob({ pattern: '*.md', base: 'src/content/deep-dives' }),
  schema: z.strictObject({
    // Its place in the row. Each one ends with a link to the next.
    order: z.int().min(1),
    title: text,
    description: text,
    when: text,
    // `short` is what the home page says under its title.
    story: sourced.extend({ short: text }),
    drawing: z.discriminatedUnion('kind', [lanes, system]).optional(),
    parts: z
      .array(z.strictObject({ heading: text, paragraphs, drawing: sequence.optional(), source: text }))
      .min(1),
  }),
});

// Sites that a skill can point to as proof.
const proofSites = [
  'https://github.com/aakarshsingh/',
  'https://www.linkedin.com/',
  'https://www.youtube.com/',
];

/** Whether an address is one of those sites, a project here, or a year of work here. */
function isKnownProof(href: string): boolean {
  const project = /^\/projects\/([\w-]+)\/$/.exec(href)?.[1];
  if (project) return existsSync(`src/content/projects/${project}.md`);

  const year = /^\/work\/#work-(\d{4})$/.exec(href)?.[1];
  if (year) {
    const periods = readFileSync('src/content/changelog.yaml', 'utf8').split(/^(?=\d{4}:)/m);
    return periods.some((period) => period.startsWith(year) && period.includes('kind: work'));
  }

  return proofSites.some((site) => href.startsWith(site));
}

// Strict, so a rating can't be added, and a skill can't be only a list of tools.
const skills = defineCollection({
  loader: file('src/content/skills.yaml'),
  schema: z
    .strictObject({
      // The large text at the top of the page. Each tool in it is a link.
      overview: sourced,
      skills: z
        .array(
          named.extend({
            // Its address on the page, such as /skills/#java.
            id: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
            // For the home page, which links to the rest.
            short: linkedText,
            tools: z.array(text).min(1).optional(),
            // The year of the work itself. A job title's years are too wide.
            lastUsed: z.int().min(2006).max(new Date().getFullYear()),
            // The longer story about it.
            deepDive: z
              .string()
              .refine((id) => existsSync(`src/content/deep-dives/${id}.md`), {
                error: 'There is no deep dive with this name',
              })
              .optional(),
            // What the industry calls parts of this, and what was done about each.
            themes: z.array(named).min(1).optional(),
            proof: z
              .array(
                z.strictObject({
                  text,
                  // The address isn't repeated, because build logs are public.
                  href: z.string().refine(isKnownProof, {
                    error: 'Not an address that can be proof of a skill',
                  }),
                }),
              )
              .min(1),
          }),
        )
        .min(1),
      learning: z.array(named).min(1).optional(),
    })
    .superRefine(({ overview, skills }, context) => {
      const ids = skills.map(({ id }) => id);
      for (const [at, id] of ids.entries()) {
        if (ids.indexOf(id) === at) continue;
        const message = 'Another skill has this id';
        context.addIssue({ code: 'custom', path: ['skills', at, 'id'], message });
      }

      const addresses = ['/work/', ...ids.map((id) => `/skills/#${id}`)];
      const links = splitLinks(overview.text).flatMap(({ href }) => href ?? []);
      const problems = links.flatMap((href, at) =>
        addresses.includes(href) || isKnownProof(href)
          ? []
          : `Link ${at + 1} leads to no skill, project or work here`,
      );
      if (!links.length) problems.push('Without links, this is only a list of tools');
      for (const message of problems) {
        context.addIssue({ code: 'custom', path: ['overview', 'text'], message });
      }
    }),
});

// One of these is a paragraph, a conversation, or a project's own drawing.
const slideContent = z.union([
  linkedText,
  z.strictObject({
    said: z
      .array(
        z.strictObject({
          // Me is in blue, and the others in typewriter type.
          by: z.enum(['Me', 'The coding agent', "The coding agent's notes"]),
          text,
        }),
      )
      .min(1),
  }),
  z.strictObject({ drawing: reference('projects') }),
]);

const slide = z
  .strictObject({
    // Its address on the page, such as /talks/architect-typist/#apply.
    id: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
    heading: text,
    content: z.array(slideContent).min(1),
    // Checked below instead, where the message can say which slide it is.
    source: z
      .string()
      .nullish()
      .transform((source) => source?.trim() ?? ''),
  })
  .refine(({ source }) => source !== '', {
    path: ['source'],
    error: (issue) => `No source for the slide "${(issue.input as { id: string }).id}"`,
  });

// Each talk is a page, named after the project it's about.
const slides = defineCollection({
  loader: file('src/content/slides.yaml'),
  schema: z.strictObject({
    description: text,
    // The heading of the first one is also the page's title.
    slides: z
      .array(slide)
      .min(1)
      .superRefine((all, context) => {
        const ids = all.map(({ id }) => id);
        for (const [at, id] of ids.entries()) {
          if (ids.indexOf(id) === at) continue;
          const message = 'Another slide has this id';
          context.addIssue({ code: 'custom', path: [at, 'id'], message });
        }
      }),
  }),
});

// The story on /blueprint/, and the link to it on the home page.
const told = z.strictObject({ paragraphs, source: text });
/** Words with places for what the script fills in. */
const withPlaces = (...places: string[]) =>
  text.refine((words) => places.every((place) => words.split(`{${place}}`).length === 2), {
    error: `This needs ${places.map((place) => `{${place}}`).join(' and ')} in it once`,
  });
const floorPlan = z
  .strictObject({
    plan: z.enum(Object.keys(plans) as PlanName[]),
    alt: text,
    // What each room is called, by its id in src/blueprint/plans.ts.
    rooms: z.record(z.string(), text),
    // What the visitor does, when it isn't only watching.
    how: text.optional(),
    // Only when the visitor can close its doorways.
    limits: z.strictObject({ room: text, keptOut: text }).optional(),
    // The button that leaves this plan.
    next: text,
  })
  .refine(
    ({ plan, rooms }) =>
      Object.keys(rooms).toSorted().join() === plans[plan].rooms.map(({ id }) => id).toSorted().join(),
    { path: ['rooms'], error: 'These have to be the rooms of the plan in src/blueprint/plans.ts' },
  )
  .refine(({ rooms, limits }) => !limits || limits.room in rooms, {
    path: ['limits', 'room'],
    error: 'This has to be one of the rooms of the plan',
  });
const blueprint = defineCollection({
  loader: file('src/content/blueprint.yaml'),
  schema: z.strictObject({
    title: text,
    label: text,
    description: text,
    wayIn: linkedText,
    opening: told,
    drawings: z.strictObject({
      asText: text,
      asDrawing: text,
      back: text,
      entrance: text,
      exit: text,
      limits: z.strictObject({
        send: text,
        again: text,
        undo: text,
        close: text,
        open: text,
        into: withPlaces('room'),
        allOpen: text,
        oneClosed: withPlaces('doorways'),
        manyClosed: withPlaces('doorways'),
        missed: text,
        onItsWay: text,
        wentInto: withPlaces('rooms'),
        wentAround: text,
      }),
      requests: z.strictObject({
        allClosed: text,
        ask: withPlaces('number', 'room'),
        allow: text,
        refuse: text,
        allowed: withPlaces('number'),
        refused: withPlaces('number'),
        whyOpen: withPlaces('number', 'room'),
        whyClosed: withPlaces('number', 'room'),
      }),
    }),
    plans: z.array(told.extend({ heading: text, drawing: floorPlan.optional() })).length(3),
    signature: told.extend({
      heading: text,
      how: text,
      cross: text,
      box: text,
      empty: text,
      entry: z.strictObject({
        closed: text,
        opened: text,
        keptClosed: text,
        one: withPlaces('doorways', 'room'),
        many: withPlaces('doorways', 'room'),
        some: withPlaces('doors', 'plan'),
        all: withPlaces('plan'),
        none: withPlaces('plan'),
      }),
      // What the box is for, what the text says of the entry, and what comes after it.
      paragraphs: z.array(linkedText).length(3),
    }),
  }),
});

// Cluesday's demo, which is a page here.
const cluesday = z.strictObject({
  title: text,
  description: sourced,
  bar: z.strictObject({ note: text, reset: text }),
  why: sourced,
  withoutScript: text,
  quizmaster: z.strictObject({
    heading: text,
    rounds: text,
    round: withPlaces('round'),
    done: text,
    table: withPlaces('table'),
    points: withPlaces('round'),
    publish: withPlaces('round'),
    published: withPlaces('round'),
    update: withPlaces('round'),
    invalid: text,
  }),
  scoreboard: z.strictObject({ heading: text, place: text, team: text, total: text }),
  said: z.strictObject({
    shown: withPlaces('round'),
    changed: text,
    first: withPlaces('team', 'total'),
    reset: withPlaces('round'),
  }),
  teams: z
    .array(z.strictObject({ table: z.int().min(1), name: text, points: z.array(z.number().multipleOf(0.25)) }))
    .min(2)
    .refine((teams) => new Set(teams.map(({ table }) => table)).size === teams.length, {
      error: 'Two teams are at the same table',
    })
    // At least one round is done, and one is left to play.
    .refine(
      (teams) =>
        teams.every(({ points }) => points.length === teams[0].points.length) &&
        teams[0].points.length > 0 &&
        teams[0].points.length < ROUNDS,
      { error: 'Each team needs points for the same rounds, and a round has to be left' },
    ),
  source: text,
});

// The room on /lab/, and the link to it on the home page.
const lab = defineCollection({
  loader: file('src/content/lab.yaml'),
  schema: ({ image }) =>
    z.strictObject({
      title: text,
      label: text,
      description: sourced,
      picture: z.strictObject({ src: image(), tall: image(), alt: text, source: text }),
      opening: z.strictObject({ first: linkedText, about: text, rest: linkedText, source: text }),
      // The second link of each project, which goes to its own page.
      read: withPlaces('name'),
      // One for each screen, in order.
      projects: z
        .array(
          sourced.extend({
            project: reference('projects'),
            // Its demo, which is on another site, or a page here when it has none.
            try: projectLinks.element,
          }),
        )
        .length(5)
        .refine((all) => new Set(all.map(({ project }) => project.id)).size === all.length, {
          error: 'A project is here twice',
        }),
      cluesday,
      waysIn: z.strictObject({ home: sourced }),
    }),
});

export const collections = {
  changelog,
  site,
  projects,
  landing,
  beyondWork,
  deepDives,
  skills,
  slides,
  blueprint,
  lab,
};
