// Draws a plan on a canvas: the brushed paper and the hand-ruled rooms once for each size,
// and the code on top of them each time it moves. The rules are in rules.ts.

import { entrance, exit, plans, type PlanName, type Room, type Side } from './plans.ts';
import { doorways, randomFrom, sides, wall, type State } from './rules.ts';

type Point = { x: number; y: number };

/** The names on the plan: each room's by its id, and those of the two ends. */
export type Words = Record<string, string>;

const TAIL = 0.12;
const RING = 11;
/** How near a tap has to be to a doorway or its number. */
const NEAR = 24;

/** A line drawn with a ruler by hand. It's drawn twice, wavers a little and overshoots. */
function rule(context: CanvasRenderingContext2D, from: Point, to: Point, width: number, random: () => number) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const over = 3;
  const parts = Math.max(2, Math.floor(length / 26));
  for (const thickness of [width, width / 2]) {
    context.lineWidth = thickness;
    context.beginPath();
    for (let part = 0; part <= parts; part++) {
      const at = -over + ((length + 2 * over) * part) / parts;
      const off = (random() - 0.5) * 1.1;
      context.lineTo(from.x + along.x * at - along.y * off, from.y + along.y * at + along.x * off);
    }
    context.stroke();
  }
}

/** With numbers, a visitor can tell which button closes which doorway. */
export function drawingOn(canvas: HTMLCanvasElement, plan: PlanName, words: Words, hasNumbers: boolean) {
  const context = canvas.getContext('2d');
  const paper = document.createElement('canvas');
  const paperContext = paper.getContext('2d');
  if (!context || !paperContext) throw new Error("This browser can't draw on a canvas.");
  const rooms: Room[] = plans[plan].rooms;

  let width = 0;
  let height = 0;
  let font = '';
  let family = '';
  /** The size of the names in pixels. The numbers are a little smaller. */
  let size = 0;
  let ink = '';
  let blue = '';
  /** The doorways that are closed on the paper as it's drawn now. */
  let drawn: string[] = [];

  /** On a phone the plan is turned, so its left is at the top. */
  const isTurned = () => height > width;
  const edge = 26;
  const place = ({ x, y }: Point): Point => {
    const [across, down] = isTurned() ? [y, x] : [x, y];
    return { x: edge + across * (width - 2 * edge), y: edge + down * (height - 2 * edge) };
  };
  /** A room as a rectangle on the screen. */
  const box = (room: Room) => {
    const from = place(room);
    const to = place({ x: room.x + room.width, y: room.y + room.height });
    return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y };
  };

  /** The middle of each doorway, and of its number, on the screen. */
  const doors = () =>
    doorways(plan).map((id) => {
      const room = rooms.find((room) => id.startsWith(`${room.id}-`))!;
      const side = id.slice(room.id.length + 1) as Side;
      const [from, to] = wall(room, side, ...room.doorways[side]!).map(place);
      const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      const { x, y, width, height } = box(room);
      // Just outside the room.
      const away = 1.05 * size;
      const isUpright = Math.abs(to.x - from.x) < Math.abs(to.y - from.y);
      const number = isUpright
        ? { x: middle.x + (middle.x > x + width / 2 ? away : -away), y: middle.y }
        : { x: middle.x, y: middle.y + (middle.y > y + height / 2 ? away : -away) };
      return { id, from, to, middle, number };
    });

  function drawPaper(context: CanvasRenderingContext2D) {
    context.clearRect(0, 0, width, height);
    const random = randomFrom(11);
    // Brushed on in strokes that overlap and end unevenly, as the blue of a blueprint is.
    context.fillStyle = '#7fb4d812';
    for (let y = 8; y < height - 6; y += 11) {
      const from = 2 + random() * 16;
      const to = width - 2 - random() * 18;
      context.beginPath();
      context.moveTo(from, y);
      for (let x = from; x < to; x += 46) context.lineTo(x, y - 8 + random() * 3);
      context.lineTo(to, y - 3);
      context.lineTo(to - random() * 14, y + 9);
      for (let x = to; x > from; x -= 46) context.lineTo(x, y + 8 + random() * 3);
      context.fill();
    }

    context.strokeStyle = ink;
    for (const room of rooms) {
      const { x, y, width, height } = box(room);
      context.save();
      context.beginPath();
      context.rect(x, y, width, height);
      context.clip();
      context.globalAlpha = 0.13;
      context.lineWidth = 1;
      context.beginPath();
      for (let at = 0; at < width + height; at += 11) {
        context.moveTo(x + at, y);
        context.lineTo(x + at - height, y + height);
      }
      context.stroke();
      context.restore();

      const line = (side: Side, from: number, to: number) => {
        const ends = wall(room, side, from, to);
        rule(context, place(ends[0]), place(ends[1]), 2.4, random);
      };
      for (const side of sides) {
        const doorway = room.doorways[side];
        if (!doorway) {
          line(side, 0, 1);
          continue;
        }
        line(side, 0, doorway[0]);
        line(side, doorway[1], 1);
        if (!drawn.includes(`${room.id}-${side}`)) drawDoor(context, room, side, doorway);
      }
    }

    // The limits, thicker than the walls. Each has its own wobble, so the rest stays as it is.
    for (const [at, { id, from, to }] of doors().entries()) {
      if (drawn.includes(id)) rule(context, from, to, 5, randomFrom(77 + at));
    }
  }

  /** Drawn after moving code so tokens never obscure Agent or Done. */
  function drawEnds(context: CanvasRenderingContext2D) {
    context.save();
    context.font = font;
    context.strokeStyle = ink;
    for (const [end, name] of [[entrance, words.entrance], [exit, words.exit]] as const) {
      const { x, y } = place(end);
      context.beginPath();
      context.arc(x, y, RING + 2, 0, 2 * Math.PI);
      context.fillStyle = blue;
      context.fill();
      for (const radius of [RING, RING - 4]) {
        context.lineWidth = 1.6;
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.stroke();
      }
      const half = context.measureText(name).width / 2;
      context.textBaseline = isTurned() ? 'middle' : 'top';
      context.textAlign = isTurned() ? 'left' : 'center';
      context.fillStyle = ink;
      if (isTurned()) {
        const metrics = context.measureText(name);
        const labelX = x + RING + 9;
        context.fillStyle = blue;
        context.fillRect(labelX - 3, y - size * 0.65, metrics.width + 6, size * 1.3);
        context.fillStyle = ink;
        context.fillText(name, labelX, y);
      } else {
        const labelX = Math.min(width - half - 6, Math.max(half + 6, x));
        context.fillStyle = blue;
        context.fillRect(labelX - half - 3, y + RING + 5, half * 2 + 6, size * 1.25);
        context.fillStyle = ink;
        context.fillText(name, labelX, y + RING + 7);
      }
    }
    context.restore();
  }

  /** An open door, with the quarter circle it swings through, outside its room. */
  function drawDoor(context: CanvasRenderingContext2D, room: Room, side: Side, doorway: [number, number]) {
    const [hinge, end] = wall(room, side, ...doorway).map(place);
    const { x, y, width, height } = box(room);
    const shut = Math.atan2(end.y - hinge.y, end.x - hinge.x);
    // Whichever way is further from the middle of the room.
    const away = { x: hinge.x - (x + width / 2), y: hinge.y - (y + height / 2) };
    const turn = Math.cos(shut + Math.PI / 2) * away.x + Math.sin(shut + Math.PI / 2) * away.y > 0 ? 1 : -1;
    const open = shut + (turn * Math.PI) / 2;
    const size = Math.hypot(end.x - hinge.x, end.y - hinge.y);
    context.save();
    context.globalAlpha = 0.6;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(hinge.x, hinge.y);
    context.lineTo(hinge.x + Math.cos(open) * size, hinge.y + Math.sin(open) * size);
    context.stroke();
    context.setLineDash([3, 5]);
    context.beginPath();
    context.arc(hinge.x, hinge.y, size, shut, open, turn < 0);
    context.stroke();
    context.restore();
  }

  function drawName(context: CanvasRenderingContext2D, room: Room) {
    const { x, y, width, height } = box(room);
    context.font = font;
    // On two lines when it's wider than its room, as on a phone.
    const name = words[room.id];
    const isWide = context.measureText(name).width + 14 > width;
    const lines = isWide ? name.split(/ (.*)/, 2) : [name];
    const across = Math.max(...lines.map((line) => context.measureText(line).width)) + 14;
    const tall = 1.25 * size;
    const down = 8 + tall * lines.length;
    context.fillStyle = blue;
    context.fillRect(x + width / 2 - across / 2, y + height / 2 - down / 2, across, down);
    context.fillStyle = ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const [at, line] of lines.entries()) {
      context.fillText(line, x + width / 2, y + height / 2 + tall * (at - (lines.length - 1) / 2));
    }
  }

  /** The number of a doorway that the code is asking for is the other way round. */
  function drawNumbers(context: CanvasRenderingContext2D, asked?: string) {
    context.save();
    context.font = `600 ${0.875 * size}px ${family}`;
    context.lineWidth = 1.4;
    context.strokeStyle = ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const [at, { id, number }] of doors().entries()) {
      context.beginPath();
      context.arc(number.x, number.y, (id === asked ? 0.85 : 0.66) * size, 0, 2 * Math.PI);
      context.fillStyle = id === asked ? ink : blue;
      context.fill();
      context.stroke();
      context.fillStyle = id === asked ? blue : ink;
      context.fillText(String(at + 1), number.x, number.y + 1);
    }
    context.restore();
  }

  return {
    /** Where a place on the screen is on the plan. */
    at({ x, y }: Point): Point {
      const across = (x - edge) / (width - 2 * edge);
      const down = (y - edge) / (height - 2 * edge);
      return isTurned() ? { x: down, y: across } : { x: across, y: down };
    },

    /** The doorway that a tap at a place on the screen is for. */
    doorwayAt({ x, y }: Point): string | undefined {
      const near = doors()
        .map(({ id, middle, number }) => ({
          id,
          distance: Math.min(...[middle, number].map((at) => Math.hypot(at.x - x, at.y - y))),
        }))
        .toSorted((a, b) => a.distance - b.distance)[0];
      return near.distance < NEAR ? near.id : undefined;
    },

    /** Takes on the size that the canvas has on the page now. */
    fit() {
      const sharpness = Math.min(devicePixelRatio || 1, 2);
      const style = getComputedStyle(canvas);
      ({ clientWidth: width, clientHeight: height } = canvas);
      family = style.fontFamily;
      // As large as the text of the page, until the names would cover a small plan.
      size = Math.min(parseFloat(style.fontSize), Math.max(16, width / 21));
      font = `600 ${size}px ${family}`;
      ink = style.getPropertyValue('--ink').trim();
      blue = style.getPropertyValue('--blue').trim();
      for (const each of [canvas, paper]) {
        each.width = Math.round(width * sharpness);
        each.height = Math.round(height * sharpness);
      }
      context.scale(sharpness, sharpness);
      paperContext.scale(sharpness, sharpness);
      drawPaper(paperContext);
    },

    /** The plan as it is now, with the line that a visitor is drawing on it, or the doorway
        that the code is asking for. */
    show({ left, pieces, closed }: State, line: Point[] = [], asked?: string) {
      if (closed.join() !== drawn.join()) {
        drawn = closed;
        drawPaper(paperContext);
      }
      context.clearRect(0, 0, width, height);
      context.drawImage(paper, 0, 0, width, height);
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = `600 ${isTurned() ? 10 : 12}px ui-monospace, Consolas, Menlo, monospace`;

      context.fillStyle = ink;
      context.globalAlpha = 0.62;
      for (const each of left) {
        const { x, y } = place(each);
        context.fillText(each.text, x, y);
      }
      context.globalAlpha = 0.35;
      context.strokeStyle = ink;
      context.lineWidth = 1;
      context.beginPath();
      for (const { x, y, speed } of pieces) {
        const from = place({ x: x - speed.x * TAIL, y: y - speed.y * TAIL });
        const to = place({ x, y });
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);
      }
      context.stroke();
      context.globalAlpha = 1;
      for (const piece of pieces) {
        const { x, y } = place(piece);
        context.fillText(piece.text, x, y);
      }
      for (const room of rooms) drawName(context, room);
      drawEnds(context);
      if (hasNumbers) drawNumbers(context, asked);

      context.lineWidth = 4;
      context.lineCap = context.lineJoin = 'round';
      context.beginPath();
      for (const each of line) {
        const { x, y } = place(each);
        context.lineTo(x, y);
      }
      context.stroke();
      context.lineCap = 'butt';
    },
  };
}
