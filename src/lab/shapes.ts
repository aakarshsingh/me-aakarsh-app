// What the room is made of: boxes, some with rounded edges. Measurements are in metres.
// x goes right, y up and z into the room, and the windows are on the left.

/** What a box is made of. The shaders colour it by this number. */
export const MATERIAL = {
  floor: 1,
  ceiling: 2,
  wall: 3,
  desk: 4,
  monitor: 5,
  screen: 6,
  computer: 7,
  keyboard: 8,
  chair: 9,
  fan: 10,
} as const;

/** The distance between two seats in a row, and between two rows. */
export const SEAT = 1.25;
export const ROW = 2.2;
const ROWS = 18;
/** How many rows at the front have rounded edges. */
const ROUNDED = 4;

type Vector = [number, number, number];

interface Extra {
  /** How wide the back of the box is, as a part of its front. */
  taper?: number;
  /** How fast it turns. */
  spin?: number;
  /** How far it is from the point that it turns around. */
  arm?: number;
  /** Which seat of the room it belongs to. The middle one is 0. */
  seat?: number;
  row?: number;
}

/** How many numbers each box has. */
export const NUMBERS = 16;

const near: number[] = [];
const far: number[] = [];
const shell: number[] = [];

/** Adds a box. `half` is half of its width, height and depth. */
function box(
  to: number[],
  material: number,
  [x, y, z]: Vector,
  half: Vector,
  { turn = 0, edge = 0, taper = 1, spin = 0, arm = 0, seat = 9, row = 9 }: Extra & { turn?: number; edge?: number } = {},
) {
  to.push(x, y, z, turn, ...half, edge, taper, material, spin, arm, seat, row, 0, 0);
}

/** The same small differences between the seats each time. */
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;

/** Places boxes around a point, turned together. */
function turned(to: number[], x: number, z: number, turn: number) {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return (material: number, [dx, y, dz]: Vector, half: Vector, edge: number, extra: Extra = {}) =>
    box(to, material, [x + cos * dx + sin * dz, y, z + cos * dz - sin * dx], half, { turn, edge, ...extra });
}

for (let row = 0; row < ROWS; row++) {
  const to = row < ROUNDED ? near : far;
  const z = row * ROW;
  box(to, MATERIAL.desk, [0, 0.72, z - 0.06], [4.4, 0.02, 0.44], { edge: 0.006 });

  for (let seat = -3; seat <= 3; seat++) {
    const x = seat * SEAT;
    // Nobody leaves a monitor quite straight. The one in the middle of the front row is.
    const put = turned(to, x, z, row || seat ? random() * 0.16 : 0);
    const { desk, monitor, computer, keyboard, screen, chair } = MATERIAL;
    for (const side of [-1, 1]) put(desk, [side * 0.52, 0.35, 0.1], [0.015, 0.35, 0.26], 0.004);
    put(monitor, [0, 1.068, 0.2], [0.197, 0.17, 0.172], 0.035, { taper: 0.66 });
    for (const side of [-1, 1]) put(monitor, [side * 0.197, 1.068, 0], [0.021, 0.19, 0.05], 0.012);
    put(monitor, [0, 1.2385, 0], [0.2, 0.0195, 0.05], 0.012);
    put(monitor, [0, 0.9095, 0], [0.2, 0.0315, 0.05], 0.012);
    put(screen, [0, 1.08, -0.028], [0.181, 0.144, 0.006], 0.002, { seat, row });
    put(monitor, [0, 0.868, 0.05], [0.11, 0.018, 0.11], 0.01);
    put(computer, [0, 0.797, 0.05], [0.225, 0.054, 0.21], 0.008);
    put(keyboard, [0, 0.752, -0.33], [0.225, 0.011, 0.075], 0.006);

    const turn = random() * 0.8;
    const sit = turned(to, x + random() * 0.2, z - 0.8, turn);
    const own = { seat, row };
    sit(chair, [0, 0.45, 0], [0.19, 0.014, 0.18], 0.004, own);
    sit(chair, [0, 0.8, -0.19], [0.18, 0.1, 0.011], 0.004, own);
    for (const side of [-1, 1]) {
      sit(chair, [side * 0.17, 0.22, 0.16], [0.011, 0.22, 0.011], 0.004, own);
      sit(chair, [side * 0.17, 0.405, -0.172], [0.011, 0.405, 0.011], 0.004, own);
    }
  }
}

for (let pair = -1; pair < 8; pair++) {
  const to = pair < 3 ? near : far;
  const z = 3.2 + pair * 4.4;
  for (const side of [-1, 1]) {
    const x = side * 2.1;
    const spin = -1.1 * side;
    box(to, MATERIAL.fan, [x, 2.72, z], [0.09, 0.05, 0.09], { edge: 0.045, spin });
    box(to, MATERIAL.fan, [x, 3.02, z], [0.012, 0.3, 0.012], { edge: 0.01 });
    for (let blade = 0; blade < 3; blade++) {
      box(to, MATERIAL.fan, [x, 2.72, z], [0.3, 0.004, 0.06], {
        turn: (blade * 2 * Math.PI) / 3,
        edge: 0.003,
        spin,
        arm: 0.38,
      });
    }
  }
}

box(shell, MATERIAL.floor, [0, -0.05, 20], [5.3, 0.05, 30]);
box(shell, MATERIAL.ceiling, [0, 3.35, 20], [5.3, 0.05, 30]);
for (const side of [-1, 1]) box(shell, MATERIAL.wall, [side * 5.25, 1.65, 20], [0.05, 1.7, 30]);
box(shell, MATERIAL.ceiling, [0, 1.65, 48], [5.3, 1.7, 0.05]);

/** Every box. The ones in `near` are drawn with rounded edges. */
export const boxes = {
  near: new Float32Array(near),
  far: new Float32Array(far),
  /** The floor, ceiling and walls. */
  shell: new Float32Array(shell),
};

// One box that all of them are drawn from. Each of its 8 corners is there three times, once
// for each side that meets there, so that the edges between them can be rounded.
const corners: number[] = [];
const normals: number[] = [];
for (let corner = 0; corner < 8; corner++) {
  const at = [corner & 1 ? 1 : -1, corner & 2 ? 1 : -1, corner & 4 ? 1 : -1];
  for (let axis = 0; axis < 3; axis++) {
    corners.push(...at);
    normals.push(...at.map((side, i) => (i === axis ? side : 0)));
  }
}

/** Where a point is once the edges are rounded, which shows which way a triangle faces. */
const point = (i: number) => [0, 1, 2].map((k) => corners[i * 3 + k] * 0.7 + normals[i * 3 + k] * 0.3);

/** Adds a triangle, in the order that makes its front face outwards. */
function triangle(to: number[], a: number, b: number, c: number) {
  const [p, q, r] = [a, b, c].map(point);
  const u = q.map((value, i) => value - p[i]);
  const v = r.map((value, i) => value - p[i]);
  const faces = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const outwards = faces.reduce((sum, value, i) => sum + value * (p[i] + q[i] + r[i]), 0) > 0;
  to.push(a, ...(outwards ? [b, c] : [c, b]));
}

const sides: number[] = [];
for (let axis = 0; axis < 3; axis++) {
  for (const end of [0, 1]) {
    const [a, b, c, d] = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => ((i >> axis) & 1) === end).map((i) => i * 3 + axis);
    triangle(sides, a, b, d);
    triangle(sides, a, d, c);
  }
}
const edges: number[] = [];
for (let axis = 0; axis < 3; axis++) {
  const b = (axis + 1) % 3;
  const c = (axis + 2) % 3;
  for (let i = 0; i < 8; i++) {
    if ((i >> axis) & 1) continue;
    const j = i | (1 << axis);
    triangle(edges, i * 3 + b, i * 3 + c, j * 3 + b);
    triangle(edges, i * 3 + c, j * 3 + b, j * 3 + c);
  }
}
for (let i = 0; i < 8; i++) triangle(edges, i * 3, i * 3 + 1, i * 3 + 2);

/** The box itself. Its flat sides come first, and then what rounds its edges. */
export const unit = {
  corners: new Float32Array(corners),
  normals: new Float32Array(normals),
  triangles: new Uint16Array([...sides, ...edges]),
  /** How many of the numbers in `triangles` are for the flat sides. */
  flat: sides.length,
};
