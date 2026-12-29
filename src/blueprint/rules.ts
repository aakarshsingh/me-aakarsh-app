// How code moves through a floor plan. Each function takes a state and returns a new one,
// and nothing here draws or touches the page. The same seed always gives the same run.

import { entrance, exit, plans, type PlanName, type Room, type Side } from './plans.ts';

/** One character of code on its way through the plan. */
export interface Piece {
  x: number;
  y: number;
  /** How far it goes in a second. */
  speed: { x: number; y: number };
  /** Where it wanders towards. */
  angle: number;
  character: string;
  /** Rooms it still wants to see, the next one first. */
  visits: string[];
  /** Its own spot in every room, as parts of the room's width and height. */
  spot: { x: number; y: number };
  /** Seconds it stays there, and how long it has been there already. */
  stay: number;
  stayed: number;
}

/** A character that stays behind in a room, where a piece found its spot. */
export interface Left {
  x: number;
  y: number;
  character: string;
  room: string;
}

export interface Choice {
  doorway: string;
  closed: boolean;
}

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
  out: number;
  /** What the visitor has done, in order. */
  choices: Choice[];
}

/** Seconds in a step. It's fixed, so a slow screen shows the same run as a fast one. */
export const STEP = 1 / 60;

const PIECES = 110;
const EACH_SECOND = 14;
const SPEED = 0.2;
/** How much of that is in a direction of its own. */
const WANDER = 0.5;
/** A plan is about this much longer than it's wide. */
const SHAPE = 1.7;
const CHARACTERS = '{}();=<>[]/*&|!?:.,+-01ifnx';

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

/** The id of every doorway in a plan, such as `answers-left`. */
export const doorways = (plan: PlanName) =>
  roomsOf(plan).flatMap(({ id, doorways }) =>
    sides.filter((side) => doorways[side]).map((side) => `${id}-${side}`),
  );

const column = (x: number) => Math.min(COLUMNS - 1, Math.max(0, Math.floor(x * COLUMNS)));
const row = (y: number) => Math.min(ROWS - 1, Math.max(0, Math.floor(y * ROWS)));
const cell = ({ x, y }: { x: number; y: number }) => row(y) * COLUMNS + column(x);

const roomAt = (rooms: Room[], { x, y }: { x: number; y: number }) =>
  rooms.find((room) => x > room.x && x < room.x + room.width && y > room.y && y < room.y + room.height);

interface Layout {
  /** 1 where there's a wall. */
  walls: Uint8Array;
  /** Steps to the exit from each cell, and to the middle of each room. */
  toExit: Float32Array;
  toRoom: Record<string, Float32Array>;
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
  const middle = ({ x, y, width, height }: Room) => ({ x: x + width / 2, y: y + height / 2 });
  return {
    walls,
    toExit: stepsTo(exit),
    toRoom: Object.fromEntries(roomsOf(plan).map((room) => [room.id, stepsTo(middle(room))])),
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
  closed: [],
  pieces: [],
  left: [],
  reached: [],
  sent: 0,
  out: 0,
  choices: [],
});

export const isFinished = ({ sent, pieces }: State) => sent === PIECES && pieces.length === 0;

/** Closes a doorway, or opens it again. */
export function setDoorway(state: State, doorway: string, closed: boolean): State {
  if (!doorways(state.plan).includes(doorway)) throw new Error(`There's no doorway "${doorway}".`);
  if (state.closed.includes(doorway) === closed) return state;
  const next: State = {
    ...state,
    closed: closed ? [...state.closed, doorway] : state.closed.filter((id) => id !== doorway),
    choices: [...state.choices, { doorway, closed }],
  };
  // Code that can't get out any more is taken off the plan.
  const { toExit } = mapOf(next);
  return { ...next, pieces: state.pieces.filter((piece) => toExit[cell(piece)] !== Infinity) };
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
  const open = roomsOf(state.plan)
    .map(({ id }) => id)
    .filter((id) => steps[id][cell(entrance)] !== Infinity && random() < 0.8)
    .toSorted((a, b) => steps[a][cell(entrance)] - steps[b][cell(entrance)]);
  return {
    x: entrance.x,
    y: entrance.y + (random() - 0.5) * 0.05,
    speed: { x: SPEED, y: 0 },
    angle: random() * 2 * Math.PI,
    character: CHARACTERS[Math.floor(random() * CHARACTERS.length)],
    visits: open,
    spot: { x: 0.1 + random() * 0.8, y: 0.12 + random() * 0.76 },
    stay: 0.4 + random(),
    stayed: 0,
  };
}

function move(piece: Piece, map: Layout, rooms: Room[], random: () => number): Piece {
  let { x, y, angle, visits, stayed } = piece;
  const at = cell(piece);
  // A doorway on the way there may have been closed since.
  while (visits.length && map.toRoom[visits[0]][at] === Infinity) visits = visits.slice(1);
  const inside = visits.length ? roomAt(rooms, piece) : undefined;
  let way: { x: number; y: number };
  if (inside && inside.id === visits[0]) {
    // Nothing stands in a room, so it goes straight to its spot.
    const across = inside.x + inside.width * piece.spot.x - x;
    const down = inside.y + inside.height * piece.spot.y - y;
    const distance = Math.hypot(across * SHAPE, down);
    const pull = Math.min(1, distance * 12);
    way = { x: (across / (distance || 1)) * SHAPE * pull, y: (down / (distance || 1)) * pull };
    if (stayed || distance < 0.05) stayed += STEP;
    if (stayed > piece.stay) {
      visits = visits.slice(1);
      stayed = 0;
    }
  } else {
    way = towards(visits.length ? map.toRoom[visits[0]] : map.toExit, at);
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

  let { sent } = state;
  let pieces = state.pieces.map((piece) => move(piece, map, rooms, random));
  while (sent < PIECES && sent < time * EACH_SECOND) {
    pieces.push(enter(state, map, random));
    sent++;
  }
  const inside = pieces.length;
  pieces = pieces.filter((piece) => !isOut(piece));

  let { left, reached } = state;
  for (const { x, y, character, stayed } of pieces) {
    const room = roomAt(rooms, { x, y })?.id;
    if (!room) continue;
    if (!reached.includes(room)) reached = [...reached, room];
    // Once for each room, when it gets to its spot.
    if (stayed === STEP) left = [...left, { x, y, character, room }];
  }

  return {
    ...state,
    seed: random.seed,
    time,
    pieces,
    left,
    reached,
    sent,
    out: state.out + inside - pieces.length,
  };
}

/** The whole run at once, for a visitor who wants nothing to move. */
export function finish(state: State): State {
  while (!isFinished(state)) state = step(state);
  return state;
}
