// What the five screens in the room show: each project's page, in a browser window of the
// time. On a phone a screen is as small as a fingernail, so each page is a few large shapes
// in the colours of the real one.

/** How large they are. The screens in the room have the same shape. */
export const SCREEN = [640, 512] as const;

const FACE = '#c0c0c0';
/** Where the page starts and ends, between the address and the line at the bottom. */
const TOP = 76;
const BOTTOM = 486;

type Fill = (colour: string, x: number, y: number, width: number, height: number) => void;

/** Its table: who had what, in blue, with the total of each at the bottom. */
function billSplitter(fill: Fill) {
  fill('#fff', 0, TOP, 640, BOTTOM - TOP);
  for (let step = 0; step < 6; step++) {
    fill(step < 3 ? '#4caf50' : step === 3 ? '#1f6fd0' : '#d5d5d5', 24 + step * 100, 94, 90, 34);
  }
  for (const [row, parts] of [[1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]].entries()) {
    const y = 148 + row * 62;
    fill('#444', 24, y + 14, [150, 120, 164, 130][row], 18);
    for (const [person, has] of parts.entries()) fill(has ? '#4a90d9' : '#e4e4e4', 226 + person * 134, y, 122, 46);
    fill('#ddd', 24, y + 53, 592, 3);
  }
  fill('#1f6fd0', 24, 406, 592, 58);
}

/** Its scoreboard: the answers that are turned over, and the runs of each team. */
function qui7(fill: Fill) {
  fill('#161212', 0, TOP, 640, BOTTOM - TOP);
  fill('#a01c48', 0, TOP, 640, 58);
  fill('#fff', 24, 94, 260, 22);
  for (const [row, colour] of ['#ffc933', '#a01c48', '#a01c48', '#ffc933', '#a01c48', '#4a4040'].entries()) {
    fill(colour, 24, 152 + row * 54, 350, 44);
    if (row < 5) fill(colour === '#ffc933' ? '#161212' : '#fff', 40, 166 + row * 54, [190, 150, 210, 170, 130][row], 16);
  }
  for (let team = 0; team < 3; team++) {
    const y = 152 + team * 108;
    fill('#a01c48', 398, y, 136, 98);
    fill('#fff', 412, y + 20, 92, 18);
    fill('#f7f1e1', 550, y, 66, 98);
    fill('#161212', 576, y + 20, 14, 58);
  }
}

/** Its tree: a couple, their two children and four grandchildren, each row in its colour. */
function vanshavali(fill: Fill) {
  fill('#fff8e1', 0, TOP, 640, BOTTOM - TOP);
  const person = (edge: string, inside: string, x: number, y: number, width: number) => {
    fill(edge, x, y, width, 84);
    fill(inside, x + 7, y + 7, width - 14, 70);
    fill('#3a2e26', x + 24, y + 35, width - 48, 14);
  };
  const line = (x: number, y: number, width: number, height: number) => fill('#3a2e26', x, y, width, height);
  line(317, 140, 6, 78);
  line(157, 212, 326, 6);
  for (const x of [157, 477]) {
    line(x, 212, 6, 140);
    line(x - 77, 346, 160, 6);
    for (const side of [-77, 77]) line(x + side, 346, 6, 30);
  }
  person('#b3263f', '#f6bcc6', 130, 98, 182);
  person('#b3263f', '#f6bcc6', 328, 98, 182);
  for (const x of [70, 390]) person('#c07a10', '#ffd27a', x, 234, 180);
  for (let child = 0; child < 4; child++) person('#4d7a3c', '#b4d6a0', 16 + child * 154, 372, 144);
}

/** Its scores on a dark page, with the team in front in yellow. */
function cluesday(fill: Fill) {
  fill('#0a0f24', 0, TOP, 640, BOTTOM - TOP);
  fill('#fff', 30, 98, 230, 30);
  fill('#2fd67a', 540, 98, 70, 30);
  for (let row = 0; row < 5; row++) {
    const y = 152 + row * 64;
    fill(row ? '#26376e' : '#6e5200', 24, y, 592, 54);
    fill(row ? '#9db4ff' : '#ffb21a', 44, y + 13, [220, 180, 210, 160, 190][row], 28);
    for (let round = 0; round < 3; round++) fill('#c3cbe8', 314 + round * 66, y + 15, 34, 24);
    fill(row ? '#fff' : '#ffb21a', 530, y + 10, 66, 34);
  }
}

/** Its five steps. The first three are ticked. */
function architectTypist(fill: Fill, page: CanvasRenderingContext2D) {
  fill('#f3ead6', 0, TOP, 640, BOTTOM - TOP);
  for (let step = 0; step < 5; step++) {
    const y = 92 + step * 78;
    const isMine = step < 3;
    if (step) fill('#1f5a41', 332, y - 14, 8, 14);
    fill('#1f5a41', 150, y, 400, 64);
    if (!isMine) fill('#f3ead6', 157, y + 7, 386, 50);
    fill(isMine ? '#f3ead6' : '#1f5a41', 186, y + 23, [230, 150, 120, 140, 170][step], 18);
    if (!isMine) continue;
    page.strokeStyle = '#1f5a41';
    page.lineWidth = 15;
    page.beginPath();
    page.moveTo(64, y + 32);
    page.lineTo(86, y + 54);
    page.lineTo(124, y + 8);
    page.stroke();
  }
}

/** The page of each project, by its name in the addresses. */
const pages: Record<string, (fill: Fill, page: CanvasRenderingContext2D) => void> = {
  'bill-splitter': billSplitter,
  qui7,
  vanshavali,
  cluesday,
  'architect-typist': architectTypist,
};

/** Draws the screen of a project. One without a page of its own has an empty one. */
export function drawScreen({ id, name }: { id: string; name: string }) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = SCREEN;
  const page = canvas.getContext('2d')!;
  const fill: Fill = (colour, x, y, width, height) => {
    page.fillStyle = colour;
    page.fillRect(x, y, width, height);
  };
  fill(FACE, 0, 0, ...SCREEN);
  fill('#000080', 4, 4, 632, 34);
  fill(FACE, 604, 9, 26, 24);
  fill('#fff', 76, 45, 556, 24);
  fill('#fff', 0, TOP, 640, BOTTOM - TOP);
  page.fillStyle = '#fff';
  page.font = 'bold 22px Tahoma, Verdana, sans-serif';
  page.textBaseline = 'middle';
  page.fillText(name, 14, 22);
  pages[id]?.(fill, page);
  return canvas;
}
