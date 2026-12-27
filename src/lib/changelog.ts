// The rules for the changelog: what an entry needs, and which ones to show.

import { z } from 'astro/zod';

export type Kind = z.infer<typeof entrySchema>['kind'];
export type Entry = z.infer<typeof entrySchema>;

export interface Period {
  id: string;
  title: string;
  role?: string;
  entries: Entry[];
}

/** Part of a sentence. It's a link when it has an address. */
export interface TextPart {
  text: string;
  href?: string;
}

// Links are written as [words](address), to another site or a page on this one.
const link = /\[([^\]]+)\]\((https:\/\/[^\s)]+|\/(?!\/)[^\s)]*)\)/g;

export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;
  for (const match of text.matchAll(link)) {
    if (match.index > end) parts.push({ text: text.slice(end, match.index) });
    parts.push({ text: match[1], href: match[2] });
    end = match.index + match[0].length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts;
}

function withoutLinks(text: string): string {
  return splitLinks(text)
    .map((part) => part.text)
    .join('');
}

export const linkedText = z
  .string()
  .trim()
  .min(1)
  .refine((text) => !withoutLinks(text).includes(']('), {
    error: 'A link must look like [words](https://address) or [words](/page/)',
  });

const entrySchema = z
  .strictObject({
    kind: z.enum(['work', 'life']),
    label: z.enum(['Added', 'Changed', 'Fixed', 'Removed']),
    text: linkedText,
    // Checked below instead, where the message can say which entry it is.
    source: z
      .string()
      .nullish()
      .transform((source) => source?.trim() ?? ''),
  })
  .refine((entry) => entry.source !== '', {
    path: ['source'],
    error: (issue) => `No source for "${withoutLinks((issue.input as { text: string }).text)}"`,
  });

export const periodSchema = z.strictObject({
  title: z.string().trim().min(1),
  role: z.string().trim().min(1).optional(),
  entries: z.array(entrySchema).min(1),
});

/** Periods with something to show, newest first. Each is named by the year it starts. */
export function selectPeriods(
  periods: { id: string; data: z.infer<typeof periodSchema> }[],
  kind?: Kind,
): Period[] {
  for (const { id } of periods) {
    if (!/^\d{4}$/.test(id)) throw new Error(`Name the period "${id}" by the year it starts.`);
  }
  return periods
    .map(({ id, data }) => ({
      ...data,
      id,
      entries: data.entries.filter((entry) => !kind || entry.kind === kind),
    }))
    .filter(({ entries }) => entries.length > 0)
    .sort((a, b) => Number(b.id) - Number(a.id));
}
