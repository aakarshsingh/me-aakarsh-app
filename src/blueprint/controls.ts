// Shows a plan with its drawing in place of the text, runs the code through it, and goes
// back to the text when the visitor asks for it. Without this script the page is only text.
// blueprint.astro has the parts it uses.

import { drawingOn } from './draw.ts';
import type { PlanName } from './plans.ts';
import { finish, isFinished, start, step, STEP } from './rules.ts';

const page = document.querySelector<HTMLElement>('.blueprint')!;
const root = document.documentElement;
const change = page.querySelector<HTMLButtonElement>('.switch')!;
const sections = [...page.querySelectorAll('section')];
const canvas = page.querySelector('canvas')!;
const words = { text: change.textContent, drawing: change.dataset.drawing! };

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** A slow screen shows a slower run, and one that was asleep doesn't have to catch up. */
const MOST_STEPS = 4;

const plan = canvas.dataset.plan as PlanName;
const drawing = drawingOn(canvas, plan, JSON.parse(canvas.dataset.words!));
let state = start(plan);
let isOnScreen = false;
let frame = 0;
let last = 0;
/** Seconds that have passed and that no step has covered yet. */
let waiting = 0;

function run(now: number) {
  waiting += Math.max(0, now - last) / 1000;
  last = now;
  for (let steps = 0; waiting >= STEP; waiting -= STEP) {
    if (steps++ === MOST_STEPS) {
      waiting = 0;
      break;
    }
    state = step(state);
  }
  drawing.show(state);
  frame = 0;
  move();
}

/** Keeps the code moving while someone can see it, and stops it otherwise. */
function move() {
  if (still.matches && !isFinished(state)) {
    state = finish(state);
    drawing.show(state);
  }
  const isMoving = isOnScreen && !document.hidden && !isFinished(state);
  if (isMoving && !frame) {
    frame = requestAnimationFrame((now) => {
      // The first frame after a rest only starts the clock again.
      if (!last) last = now;
      run(now);
    });
  } else if (!isMoving) {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }
}

function fit() {
  // It has no size while the text shows, or on paper.
  if (!canvas.clientWidth) return;
  drawing.fit();
  drawing.show(state);
}

function show(asDrawing: boolean) {
  root.classList.toggle('drawing', asDrawing);
  change.textContent = asDrawing ? words.text : words.drawing;
}

change.addEventListener('click', () => show(!root.classList.contains('drawing')));

page.querySelector('.next')!.addEventListener('click', () => {
  // The next plan has no drawing yet, so the story goes on as text.
  const next = sections[sections.findIndex((section) => section.contains(canvas)) + 1];
  const heading = next.querySelector('h2')!;
  show(false);
  next.scrollIntoView();
  heading.focus({ preventScroll: true });
});

new ResizeObserver(fit).observe(canvas);
new IntersectionObserver((changes) => {
  isOnScreen = changes.at(-1)!.isIntersecting;
  move();
}).observe(canvas);
document.addEventListener('visibilitychange', move);
still.addEventListener('change', move);
// The names are drawn in the page's own font.
document.fonts.ready.then(fit);

fit();
move();
page.dataset.ready = '';
