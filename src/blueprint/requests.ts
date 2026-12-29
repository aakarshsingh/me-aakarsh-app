// The requests on the family tree's plan. The code asks for one doorway at a time, sooner
// each time, and a request stays until the visitor has answered it. Like rules.ts, this
// takes a state and returns a new one.

import type { PlanName } from './plans.ts';
import { asks, call, reply, start, STEP, type Request, type State } from './rules.ts';

/** Seconds before each request, counted from the answer to the one before it. */
const WAITS = [2, 1.75, 1.5, 1.25, 1, 0.78];
/** And before the question at the end. */
const LAST_WAIT = 1.5;

/** Sends code to the next doorway in line, if there's one left. */
function goOn(state: State): State {
  const doorway = asks(state.plan)[state.requests.length];
  return doorway
    ? { ...call(state, doorway), wait: WAITS[state.requests.length] }
    : { ...state, wait: LAST_WAIT };
}

/** The plan with its doorways closed, and the first code on its way. */
export const begin = (plan: PlanName, seed?: number) => goOn(start(plan, seed));

/** A sixtieth of a second of waiting. */
export const tick = (state: State): State =>
  state.wait ? { ...state, wait: Math.max(0, state.wait - STEP) } : state;

/** The doorway that the code is asking for now. */
export function asked({ requests, wait }: State): string | undefined {
  const last = requests.at(-1);
  return last && last.opened === undefined && !wait ? last.doorway : undefined;
}

/** Opens the doorway that the code is asking for, or keeps it closed. */
export const answer = (state: State, opened: boolean): State =>
  asked(state) ? goOn(reply(state, opened)) : state;

/** The request to ask about at the end: the last one opened, or the last one if none were. */
export function askWhy({ plan, requests, wait }: State): Request | undefined {
  const answered = requests.filter(({ opened }) => opened !== undefined);
  if (wait || answered.length < asks(plan).length) return undefined;
  return answered.findLast(({ opened }) => opened) ?? answered.at(-1);
}
