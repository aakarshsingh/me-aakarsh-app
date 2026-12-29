// Draws a plan on a canvas: the brushed paper and the hand-ruled rooms once for each size,
// and the code on top of them each time it moves. The rules are in rules.ts.

import { entrance, exit, plans, type PlanName, type Room, type Side } from './plans.ts';
import { randomFrom, sides, wall, type State } from './rules.ts';

type Point = { x: number; y: number };

/** The names on the plan: each room's by its id, and those of the two ends. */
export type Words = Record<string, string>;

const TAIL = 0.12;
const RING = 11;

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

export function drawingOn(canvas: HTMLCanvasElement, plan: PlanName, words: Words) {
  const context = canvas.getContext('2d');
  const paper = document.createElement('canvas');
  const paperContext = paper.getContext('2d');
  if (!context || !paperContext) throw new Error("This browser can't draw on a canvas.");
  const rooms: Room[] = plans[plan].rooms;

  let width = 0;
  let height = 0;
  let font = '';
  let ink = '';
  let blue = '';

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

  function drawPaper(context: CanvasRenderingContext2D) {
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
        drawDoor(context, room, side, doorway);
      }
    }

    context.fillStyle = ink;
    context.font = font;
    for (const [end, name] of [[entrance, words.entrance], [exit, words.exit]] as const) {
      const { x, y } = place(end);
      for (const radius of [RING, RING - 4]) {
        context.lineWidth = 1.6;
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.stroke();
      }
      const half = context.measureText(name).width / 2;
      context.textBaseline = isTurned() ? 'middle' : 'top';
      context.textAlign = isTurned() ? 'left' : 'center';
      if (isTurned()) context.fillText(name, x + RING + 9, y);
      else context.fillText(name, Math.min(width - half - 6, Math.max(half + 6, x)), y + RING + 7);
    }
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
    const name = words[room.id];
    context.font = font;
    const size = context.measureText(name).width;
    context.fillStyle = blue;
    context.fillRect(x + width / 2 - size / 2 - 7, y + height / 2 - 14, size + 14, 28);
    context.fillStyle = ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(name, x + width / 2, y + height / 2);
  }

  return {
    /** Takes on the size that the canvas has on the page now. */
    fit() {
      const sharpness = Math.min(devicePixelRatio || 1, 2);
      const style = getComputedStyle(canvas);
      ({ clientWidth: width, clientHeight: height } = canvas);
      font = `600 ${style.fontSize} ${style.fontFamily}`;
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

    show({ left, pieces }: State) {
      context.clearRect(0, 0, width, height);
      context.drawImage(paper, 0, 0, width, height);
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = '600 13px ui-monospace, Consolas, Menlo, monospace';

      context.fillStyle = ink;
      context.globalAlpha = 0.62;
      for (const each of left) {
        const { x, y } = place(each);
        context.fillText(each.character, x, y);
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
        context.fillText(piece.character, x, y);
      }
      for (const room of rooms) drawName(context, room);
    },
  };
}
