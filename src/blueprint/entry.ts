// Turns what a visitor did on the plans into the lines of a changelog entry. It only says
// which doorways they closed or opened. Nothing here touches the page.

import { asks, doorways, roomOf, type State } from './rules.ts';

/** A plan as the visitor left it, with its name and those of its rooms. */
export interface Played {
  state: State;
  name: string;
  rooms: Record<string, string>;
}

/** The words of an entry, which are in blueprint.yaml. */
export type EntryWords = Record<
  'closed' | 'opened' | 'keptClosed' | 'one' | 'many' | 'some' | 'all' | 'none',
  string
>;

export interface Line {
  label: string;
  text: string;
}

const list = new Intl.ListFormat('en-GB');

/** A name as it's written in the middle of a sentence. */
export const inSentence = (name: string) => name[0].toLowerCase() + name.slice(1);
const atStart = (words: string) => words[0].toUpperCase() + words.slice(1);

/** Names the doorways by their numbers on the plan, together with the room they lead to. */
function name(ids: string[], { state, name, rooms }: Played, words: EntryWords): string {
  const all = doorways(state.plan);
  const plan = inSentence(name);
  if (!ids.length) return words.none.replace('{plan}', plan);
  if (ids.length === all.length) return words.all.replace('{plan}', plan);
  const doors = Object.keys(rooms).flatMap((room) => {
    const numbers = all.flatMap((id, at) => (ids.includes(id) && roomOf(id) === room ? [`${at + 1}`] : []));
    if (!numbers.length) return [];
    return (numbers.length === 1 ? words.one : words.many)
      .replace('{doorways}', list.format(numbers))
      .replace('{room}', inSentence(rooms[room]));
  });
  return atStart(words.some.replace('{doors}', list.format(doors)).replace('{plan}', plan));
}

function linesOf(played: Played, words: EntryWords): Line[] {
  const { plan, closed, requests } = played.state;
  if (!asks(plan).length) return [{ label: words.closed, text: name(closed, played, words) }];
  const answered = (opened: boolean) =>
    requests.filter((request) => request.opened === opened).map(({ doorway }) => doorway);
  const [opened, refused] = [answered(true), answered(false)];
  const lines: Line[] = [];
  // Someone who answered nothing opened nothing, and the entry says so.
  if (opened.length || !refused.length) lines.push({ label: words.opened, text: name(opened, played, words) });
  if (refused.length) lines.push({ label: words.keptClosed, text: name(refused, played, words) });
  return lines;
}

/** The entry's lines, for the plans whose doorways the visitor could close or open. */
export const entryOf = (plans: Played[], words: EntryWords): Line[] =>
  plans.flatMap((played) => linesOf(played, words));
