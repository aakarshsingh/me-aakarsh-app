import { defineCollection, reference } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { linkedText, periodSchema } from './lib/changelog.ts';

const text = z.string().trim().min(1);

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
    howChangesGetMade: z.strictObject({ heading: text, paragraphs: z.array(linkedText).min(1) }),
    knownIssues: z.strictObject({ heading: text, items: z.array(linkedText).min(1) }),
    links: z.array(z.strictObject({ label: text, href: z.url({ protocol: /^https$/ }) })).min(1),
  }),
});

const paragraphs = z.array(linkedText).min(1);

// Every part is required, so a page can't be built without one.
const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: 'src/content/projects' }),
  schema: ({ image }) =>
    z.strictObject({
      name: text,
      description: text,
      intro: paragraphs,
      picture: z.strictObject({
        src: image(),
        // A closer crop for phones, when the writing in the picture is small.
        phone: image().optional(),
        alt: text,
        caption: text,
      }),
      audience: paragraphs,
      decision: paragraphs,
      broke: paragraphs,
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

// Only what the landing page says that no other file does.
const landing = defineCollection({
  loader: file('src/content/landing.yaml'),
  schema: ({ image }) =>
    z.strictObject({
      description: sourced,
      photo: z.strictObject({ src: image(), alt: text }),
      sections: z.strictObject({ work: text, howIWork: text, projects: text, changelog: text }),
      work: z.strictObject({
        link: text,
        stories: z.array(sourced.extend({ heading: text })).min(1),
        since: sourced,
      }),
      projects: z
        .array(
          z.strictObject({
            project: reference('projects'),
            // Left out when the project's changelog entry says it already.
            text: sourced.optional(),
            // Left out when the picture on the project's own page fits here too.
            picture: image().optional(),
            drawing: z
              .strictObject({
                alt: text,
                // Phones show only my steps, so they're described on their own.
                phoneAlt: text,
                mine: z.strictObject({ note: text, steps: z.array(text).min(1) }),
                after: z.strictObject({ note: text, steps: z.array(text).min(1) }),
                shared: z.strictObject({ note: text, steps: z.array(text).min(1) }),
                source: text,
              })
              .optional(),
          }),
        )
        .min(1),
      changelog: z.strictObject({
        link: text,
        entries: z.array(z.strictObject({ period: reference('changelog'), starts: text })).min(1),
      }),
    }),
});

export const collections = { changelog, site, projects, landing };
