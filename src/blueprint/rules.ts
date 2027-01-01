// How code moves through a floor plan. Each function takes a state and returns a new one,
// and nothing here draws or touches the page. The same seed always gives the same run.

import { entrance, exit, plans, type Plan, type PlanName, type Room, type Side } from './plans.ts';

/** A bit of code on its way through the plan. */
export interface Piece {
  x: number;
  y: number;
  /** How far it goes in a second. */
  speed: { x: number; y: number };
  /** Where it wanders towards. */
  angle: number;
  text: string;
  /** Rooms it still wants to see, the next one first. */
  visits: string[];
  /** The closed doorway that it goes to first, until the visitor has answered. */
  waits?: string;
  /** Its own spot in every room, as parts of the room's width and height. */
  spot: { x: number; y: number };
  /** Seconds it stays there, and how long it has been there already. */
  stay: number;
  stayed: number;
}

/** A bit of code that stays behind in a room, where a piece found its spot. */
export interface Left {
  x: number;
  y: number;
  text: string;
  room: string;
}

/** A closed doorway that code asks for. It has no `opened` until the visitor answers. */
export interface Request {
  doorway: string;
  opened?: boolean;
}

/** What one line or one button changed. A line can close more than one doorway. */
export interface Choice {
  doorways: string[];
  closed: boolean;
}

type Place = { x: number; y: number };
type Area = Pick<Room, 'x' | 'y' | 'width' | 'height'>;

export interface State {
  plan: PlanName;
  seed: number;
  /** Seconds since the start. */
  time: number;
  /** The doorways that are closed, by id. */
  closed: string[];
  pieces: Piece[];
  left: Left[];
  /** The rooms that code has been in, in the order it got there. */
  reached: string[];
  sent: number;
  /** Seconds in which code was coming in. */
  coming: number;
  out: number;
  /** What the visitor has done, in order. */
  choices: Choice[];
  /** What the code has asked for, in order, and the seconds until its next question.
      requests.ts looks after both. */
  requests: Request[];
  wait: number;
}

/** Seconds in a step. It's fixed, so a slow screen shows the same run as a fast one. */
export const STEP = 1 / 60;

const PIECES = 56;
/** How many of them come for each request. */
const GROUP = 9;
const EACH_SECOND = 8;
const SPEED = 0.2;
/** How much of that is in a direction of its own. */
const WANDER = 0.5;
/** A plan is about this much longer than it's wide. */
const SHAPE = 1.7;
/** How far from a doorway a line still closes it, less than halfway to the next one. */
const REACH = { x: 0.05, y: 0.07 };
const BITS = ['if (', 'else', 'null', 'return', '{ }', '=>', '();', 'new', 'int', 'for (', '&&', 'true', '[ ]', '!=', 'try {', 'void'];

const COLUMNS = 150;
const ROWS = 88;

/** Numbers from 0 to 1 that only look random, as in the old Lehmer generator. */
export function randomFrom(seed: number) {
  const next = () => (next.seed = (next.seed * 48271) % 2147483647) / 2147483647;
  next.seed = seed;
  return next;
}

/** The two ends of a wall, or of a part of it. */
export function wall({ x, y, width, height }: Room, side: Side, from = 0, to = 1) {
  if (side === 'left' || side === 'right') {
    const at = side === 'left' ? x : x + width;
    return [{ x: at, y: y + height * from }, { x: at, y: y + height * to }] as const;
  }
  const at = side === 'top' ? y : y + height;
  return [{ x: x + width * from, y: at }, { x: x + width * to, y: at }] as const;
}

export const sides: Side[] = ['left', 'right', 'top', 'bottom'];

const roomsOf = (plan: PlanName): Room[] => plans[plan].rooms;

/** The doorways that code asks for on a plan, in order. Most plans have none. */
export const asks = (plan: PlanName): string[] => (plans[plan] as Plan).asks ?? [];

/** The id of the room that a doorway leads into. */
export const roomOf = (doorway: string) => doorway.slice(0, doorway.lastIndexOf('-'));

/** The id of every doorway in a plan, such as `answers-left`. */
export const doorways = (plan: PlanName) =>
  roomsOf(plan).flatMap(({ id, doorways }) =>
    sides.filter((side) => doorways[side]).map((side) => `${id}-${side}`),
  );

const column = (x: number) => Math.min(COLUMNS - 1, Math.max(0, Math.floor(x * COLUMNS)));
const row = (y: number) => Math.min(ROWS - 1, Math.max(0, Math.floor(y * ROWS)));
const cell = ({ x, y }: { x: number; y: number }) => row(y) * COLUMNS + column(x);

/** Where code waits, outside a doorway. It's wider than the number that's drawn there. */
function inFrontOf(plan: PlanName, doorway: string): Area {
  const room = roomsOf(plan).find(({ id }) => id === roomOf(doorway))!;
  const side = doorway.slice(room.id.length + 1) as Side;
  const [from, to] = wall(room, side, ...room.doorways[side]!);
  const away = { left: [-0.1, 0], right: [0.1, 0], top: [0, -0.11], bottom: [0, 0.11] }[side];
  const [width, height] = side === 'left' || side === 'right' ? [0.04, 0.14] : [0.09, 0.08];
  return {
    x: (from.x + to.x) / 2 + away[0] - width / 2,
    y: (from.y + to.y) / 2 + away[1] - height / 2,
    width,
    height,
  };
}

const roomAt = (rooms: Room[], { x, y }: { x: number; y: number }) =>
  rooms.find((room) => x > room.x && x < room.x + room.width && y > room.y && y < room.y + room.height);

interface Layout {
  /** 1 where there's a wall. */
  walls: Uint8Array;
  /** Steps to the exit from each cell, to the middle of each room, and to where code waits. */
  toExit: Float32Array;
  toRoom: Record<string, Float32Array>;
  toWait: Record<string, Float32Array>;
  /** Where code waits, for each doorway that it asks for. */
  fronts: Record<string, Area>;
}

function layOut(plan: PlanName, closed: string[]): Layout {
  const walls = new Uint8Array(COLUMNS * ROWS);
  const build = ([from, to]: ReturnType<typeof wall>) => {
    for (let y = row(from.y); y <= row(to.y); y++) {
      for (let x = column(from.x); x <= column(to.x); x++) walls[y * COLUMNS + x] = 1;
    }
  };
  for (const room of roomsOf(plan)) {
    for (const side of sides) {
      const doorway = room.doorways[side];
      if (!doorway || closed.includes(`${room.id}-${side}`)) build(wall(room, side));
      else {
        build(wall(room, side, 0, doorway[0]));
        build(wall(room, side, doorway[1], 1));
      }
    }
  }

  const stepsTo = (goal: { x: number; y: number }) => {
    const steps = new Float32Array(COLUMNS * ROWS).fill(Infinity);
    const queue = [cell(goal)];
    steps[queue[0]] = 0;
    for (const at of queue) {
      for (const next of beside(at)) {
        if (walls[next] || steps[next] !== Infinity) continue;
        steps[next] = steps[at] + 1;
        queue.push(next);
      }
    }
    return steps;
  };
  const fronts = Object.fromEntries(asks(plan).map((id) => [id, inFrontOf(plan, id)]));
  const middle = ({ x, y, width, height }: Area) => ({ x: x + width / 2, y: y + height / 2 });
  return {
    walls,
    toExit: stepsTo(exit),
    toRoom: Object.fromEntries(roomsOf(plan).map((room) => [room.id, stepsTo(middle(room))])),
    toWait: Object.fromEntries(asks(plan).map((id) => [id, stepsTo(middle(fronts[id]))])),
    fronts,
  };
}

/** The cells next to a cell, without leaving the plan. */
function beside(at: number) {
  const x = at % COLUMNS;
  const cells: number[] = [];
  if (x > 0) cells.push(at - 1);
  if (x < COLUMNS - 1) cells.push(at + 1);
  if (at >= COLUMNS) cells.push(at - COLUMNS);
  if (at < COLUMNS * (ROWS - 1)) cells.push(at + COLUMNS);
  return cells;
}

// A map takes a while to work out and only changes with a doorway, so it isn't in the state.
const maps: Record<string, Layout> = {};
const mapOf = ({ plan, closed }: State) =>
  (maps[`${plan} ${closed.toSorted().join(' ')}`] ??= layOut(plan, closed));

export const start = (plan: PlanName, seed = 1): State => ({
  plan,
  seed,
  time: 0,
  closed: asks(plan),
  pieces: [],
  left: [],
  reached: [],
  sent: 0,
  coming: 0,
  out: 0,
  choices: [],
  requests: [],
  wait: 0,
});

/** How much code there is to send, so far. */
const due = ({ plan, requests }: State) => (asks(plan).length ? requests.length * GROUP : PIECES);

const isAnswered = ({ plan, requests }: State) =>
  requests.length === asks(plan).length && requests.every(({ opened }) => opened !== undefined);

export const isFinished = (state: State) =>
  state.sent === due(state) && !state.pieces.length && isAnswered(state);

/** Whether nothing more happens until the visitor does something. */
const isAtRest = (state: State) =>
  state.sent === due(state) && state.pieces.every(({ waits, stayed }) => waits && stayed > 1);

/** The same plan and the same limits, before the code comes in. */
export const again = ({ plan, closed, choices }: State): State => ({ ...start(plan), closed, choices });

function change(state: State, ids: string[], isClosing: boolean, choices: Choice[]): State {
  const others = state.closed.filter((id) => !ids.includes(id));
  const next = { ...state, closed: isClosing ? [...others, ...ids] : others, choices };
  // What the code left behind on its way through isn't true of these limits.
  if (isFinished(state)) return again(next);
  // Code that can't get out any more is taken off the plan.
  const { toExit } = mapOf(next);
  return { ...next, pieces: state.pieces.filter((piece) => toExit[cell(piece)] !== Infinity) };
}

/** Closes doorways, or opens them again, as one choice. */
export function setDoorways(state: State, ids: string[], closed: boolean): State {
  const all = doorways(state.plan);
  for (const id of ids) if (!all.includes(id)) throw new Error(`There's no doorway "${id}".`);
  const changed = ids.filter((id) => state.closed.includes(id) !== closed);
  if (!changed.length) return state;
  return change(state, changed, closed, [...state.choices, { doorways: changed, closed }]);
}

/** Takes back the last choice, as if it had never been made. */
export function undo(state: State): State {
  const last = state.choices.at(-1);
  return last ? change(state, last.doorways, !last.closed, state.choices.slice(0, -1)) : state;
}

/** Sends code to a closed doorway, to ask for it. */
export const call = (state: State, doorway: string): State => ({
  ...state,
  requests: [...state.requests, { doorway }],
});

/** Where code goes that has come for a doorway. */
const headingFor = ({ doorway, opened }: Request) => ({
  waits: opened === undefined ? doorway : undefined,
  visits: opened ? [roomOf(doorway)] : [],
});

/** Answers the last request, and lets the code go on that waits for it. */
export function reply(state: State, opened: boolean): State {
  const request = { doorway: state.requests.at(-1)!.doorway, opened };
  return {
    ...state,
    closed: opened ? state.closed.filter((id) => id !== request.doorway) : state.closed,
    requests: [...state.requests.slice(0, -1), request],
    pieces: state.pieces.map((piece) =>
      piece.waits === request.doorway ? { ...piece, ...headingFor(request), stayed: 0 } : piece,
    ),
  };
}

/** Whether a line from one place to another crosses the line between two others. */
function meet(from: Place, to: Place, a: Place, b: Place) {
  const isLeft = (p: Place, q: Place, r: Place) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) > 0;
  return isLeft(from, to, a) !== isLeft(from, to, b) && isLeft(a, b, from) !== isLeft(a, b, to);
}

/** The doorways that a drawn line goes through, or across on either side. */
export function crossed(plan: PlanName, line: Place[]): string[] {
  const crosses = (a: Place, b: Place) =>
    line.some((to, at) => at > 0 && meet(line[at - 1], to, a, b));
  return roomsOf(plan).flatMap((room) =>
    sides
      .filter((side) => {
        const doorway = room.doorways[side];
        if (!doorway) return false;
        const [from, to] = wall(room, side, ...doorway);
        const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        const across = side === 'left' || side === 'right' ? { x: REACH.x, y: 0 } : { x: 0, y: REACH.y };
        return (
          crosses(from, to) ||
          crosses(
            { x: middle.x - across.x, y: middle.y - across.y },
            { x: middle.x + across.x, y: middle.y + across.y },
          )
        );
      })
      .map((side) => `${room.id}-${side}`),
  );
}

/** Which way is downhill from here, on one of the maps. */
function towards(steps: Float32Array, at: number) {
  // How much nearer a neighbour is. Pieces never come close enough to the edge of the plan
  // for one of these to be on the other side.
  const nearer = (next: number) => (steps[next] === Infinity ? 0 : steps[at] - steps[next]);
  const x = nearer(at + 1) - nearer(at - 1);
  const y = nearer(at + COLUMNS) - nearer(at - COLUMNS);
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

function enter(state: State, map: Layout, random: () => number): Piece {
  const steps = map.toRoom;
  const request = state.requests[Math.floor(state.sent / GROUP)];
  const open = roomsOf(state.plan)
    .map(({ id }) => id)
    .filter((id) => steps[id][cell(entrance)] !== Infinity && random() < 0.8)
    .toSorted((a, b) => steps[a][cell(entrance)] - steps[b][cell(entrance)]);
  return {
    x: entrance.x,
    y: entrance.y + (random() - 0.5) * 0.05,
    speed: { x: SPEED, y: 0 },
    angle: random() * 2 * Math.PI,
    text: BITS[Math.floor(random() * BITS.length)],
    // With requests, it only goes where it asks to.
    ...(request ? headingFor(request) : { visits: open }),
    spot: { x: 0.1 + random() * 0.8, y: 0.12 + random() * 0.76 },
    stay: 0.4 + random(),
    stayed: 0,
  };
}

/** In an area, or a little outside it. */
const isNear = (area: Area, { x, y }: Place) =>
  x > area.x - 0.03 && x < area.x + area.width + 0.03 && y > area.y - 0.05 && y < area.y + area.height + 0.05;

function move(piece: Piece, state: State, map: Layout, random: () => number): Piece {
  const rooms = roomsOf(state.plan);
  const { waits } = piece;
  let { x, y, angle, visits, stayed } = piece;
  const at = cell(piece);
  // A doorway on the way there may have been closed since.
  while (visits.length && map.toRoom[visits[0]][at] === Infinity) visits = visits.slice(1);
  const inside = visits.length ? roomAt(rooms, piece) : undefined;
  let way: { x: number; y: number };
  // Near a doorway that it waits at, it has a spot of its own as well.
  const front = waits ? map.fronts[waits] : undefined;
  const isInFront = front && isNear(front, piece);
  if (isInFront || (inside && inside.id === visits[0])) {
    // Nothing stands in the way, so it goes straight to its spot.
    const area = isInFront ? front : inside!;
    const across = area.x + area.width * piece.spot.x - x;
    const down = area.y + area.height * piece.spot.y - y;
    const distance = Math.hypot(across * SHAPE, down);
    const pull = Math.min(1, distance * 12);
    way = { x: (across / (distance || 1)) * SHAPE * pull, y: (down / (distance || 1)) * pull };
    if (stayed || distance < 0.05) stayed += STEP;
    if (!waits && stayed > piece.stay) {
      visits = visits.slice(1);
      stayed = 0;
    }
  } else {
    way = towards(waits ? map.toWait[waits] : visits.length ? map.toRoom[visits[0]] : map.toExit, at);
  }
  angle += (random() - 0.5) * 7 * STEP;
  const ease = STEP * 5;
  const speed = {
    x: piece.speed.x + ((way.x + Math.cos(angle) * WANDER) * SPEED - piece.speed.x) * ease,
    y: piece.speed.y + ((way.y + Math.sin(angle) * WANDER) * SPEED * SHAPE - piece.speed.y) * ease,
  };

  const next = { x: x + speed.x * STEP, y: y + speed.y * STEP };
  const isClear = (place: { x: number; y: number }) =>
    place.x > 0.01 && place.x < 0.99 && place.y > 0.02 && place.y < 0.98 && !map.walls[cell(place)];
  if (isClear(next)) ({ x, y } = next);
  else {
    // Along the wall when it can, and in a new direction.
    if (isClear({ x: next.x, y })) x = next.x;
    else if (isClear({ x, y: next.y })) y = next.y;
    if (x !== next.x) speed.x *= -0.4;
    if (y !== next.y) speed.y *= -0.4;
    angle = random() * 2 * Math.PI;
  }
  return { ...piece, x, y, speed, angle, visits, stayed };
}

const isOut = ({ x, y }: Piece) => Math.hypot((x - exit.x) * SHAPE, y - exit.y) < 0.045;

/** The next sixtieth of a second. */
export function step(state: State): State {
  if (isFinished(state)) return state;
  const map = mapOf(state);
  const rooms = roomsOf(state.plan);
  const random = randomFrom(state.seed);
  const time = state.time + STEP;

  let { sent, coming } = state;
  let pieces = state.pieces.map((piece) => move(piece, state, map, random));
  if (sent < due(state)) coming += STEP;
  while (sent < due(state) && sent < coming * EACH_SECOND) {
    pieces.push(enter({ ...state, sent }, map, random));
    sent++;
  }
  const inside = pieces.length;
  pieces = pieces.filter((piece) => !isOut(piece));

  let { left, reached } = state;
  for (const { x, y, text, stayed } of pieces) {
    const room = roomAt(rooms, { x, y })?.id;
    if (!room) continue;
    if (!reached.includes(room)) reached = [...reached, room];
    // Once for each room, when it gets to its spot.
    if (stayed === STEP) left = [...left, { x, y, text, room }];
  }

  return {
    ...state,
    seed: random.seed,
    time,
    pieces,
    left,
    reached,
    sent,
    coming,
    out: state.out + inside - pieces.length,
  };
}

/** The whole run at once, for a visitor who wants nothing to move. With requests, that's
    up to the next one, with its code waiting at the doorway. */
export function finish(state: State): State {
  while (!isAtRest(state)) state = step(state);
  return state;
}
