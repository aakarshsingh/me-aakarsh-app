// Shows a plan with its drawing in place of the text, runs the code through it, and lets the
// visitor close its doorways. It goes back to the text when the visitor asks for it. Without
// this script the page is only text. blueprint.astro has the parts it uses.

import { drawingOn } from './draw.ts';
import type { PlanName } from './plans.ts';
import { again, crossed, doorways, finish, isFinished, setDoorways, start, step, STEP, undo } from './rules.ts';
import type { State } from './rules.ts';

const page = document.querySelector<HTMLElement>('.blueprint')!;
const root = document.documentElement;
const change = page.querySelector<HTMLButtonElement>('.switch')!;
const sections = [...page.querySelectorAll('section')];
const words = { text: change.textContent, drawing: change.dataset.drawing! };

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** A slow screen shows a slower run, and one that was asleep doesn't have to catch up. */
const MOST_STEPS = 4;
/** A finger or a mouse that moves less than this has pressed one place. */
const TAP = 8;

/** Makes a plan work: its drawing, and its buttons when it has them. */
function open(canvas: HTMLCanvasElement) {
  const plan = canvas.dataset.plan as PlanName;
  const limits = canvas.parentElement!.querySelector<HTMLElement>('.limits');
  const drawing = drawingOn(canvas, plan, JSON.parse(canvas.dataset.words!), limits !== null);
  let state = start(plan);
  /** A plan with limits waits until the visitor sends the code in. */
  let isSent = !limits;
  let line: { x: number; y: number }[] = [];
  let isOnScreen = false;
  let frame = 0;
  let last = 0;
  /** Seconds that have passed and that no step has covered yet. */
  let waiting = 0;

  const show = () => drawing.show(state, line);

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
    show();
    if (isFinished(state)) controls?.hasEnded();
    frame = 0;
    move();
  }

  /** Keeps the code moving while someone can see it, and stops it otherwise. */
  function move() {
    if (still.matches && isSent && !isFinished(state)) {
      state = finish(state);
      show();
      controls?.hasEnded();
    }
    const isMoving = isSent && isOnScreen && !document.hidden && !isFinished(state);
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
    show();
  }

  const controls = limits && letDraw(limits);

  /** The buttons and the lines, which close the same doorways in the same way. */
  function letDraw(limits: HTMLElement) {
    const words: Record<string, string> = JSON.parse(limits.dataset.words!);
    const names: Record<string, string> = JSON.parse(canvas.dataset.words!);
    const now = limits.querySelector('.now')!;
    const send = limits.querySelector('.send')!;
    const back = limits.querySelector('.undo')!;
    const buttons = [...limits.querySelectorAll<HTMLElement>('[data-doorway]')];
    const numbers = doorways(plan);
    const list = new Intl.ListFormat('en-GB');

    const whatIsClosed = () => {
      const closed = numbers.flatMap((id, at) => (state.closed.includes(id) ? [`${at + 1}`] : []));
      if (!closed.length) return words.allOpen;
      return (closed.length === 1 ? words.oneClosed : words.manyClosed).replace('{doorways}', list.format(closed));
    };
    const whereItWent = () => {
      if (!state.reached.length) return words.wentAround;
      const rooms = Object.keys(names).filter((room) => state.reached.includes(room));
      const inSentence = rooms.map((room) => names[room][0].toLowerCase() + names[room].slice(1));
      const went = words.wentInto.replace('{rooms}', list.format(inSentence));
      return state.reached.includes(words.room) ? went : `${went} ${words.keptOut}`;
    };

    function choose(next: State) {
      const wasMoving = isSent && !isFinished(state);
      state = next;
      now.textContent = whatIsClosed();
      if (!wasMoving) isSent = false;
      // The last of the code can be in a room that has just been closed.
      else if (isFinished(state)) now.textContent += ` ${whereItWent()}`;
      send.textContent = isSent ? words.again : words.send;
      back.setAttribute('aria-disabled', String(!state.choices.length));
      for (const button of buttons) {
        const id = button.dataset.doorway!;
        const isClosed = state.closed.includes(id);
        button.textContent = `${isClosed ? words.open : words.close} ${numbers.indexOf(id) + 1}`;
      }
      show();
      move();
    }
    const press = (id: string) => choose(setDoorways(state, [id], !state.closed.includes(id)));

    for (const button of buttons) button.addEventListener('click', () => press(button.dataset.doorway!));
    back.addEventListener('click', () => {
      if (state.choices.length) choose(undo(state));
    });
    send.addEventListener('click', () => {
      state = again(state);
      isSent = true;
      waiting = 0;
      send.textContent = words.again;
      now.textContent = words.onItsWay;
      show();
      move();
    });

    // A finger that moves down the page scrolls it, because of `touch-action` in
    // blueprint.css. The browser then takes the line back with `pointercancel`.
    let from = { x: 0, y: 0 };
    let isTap = true;
    const placeOf = ({ offsetX: x, offsetY: y }: PointerEvent) => ({ x, y });
    canvas.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      from = placeOf(event);
      isTap = true;
      line = [drawing.at(from)];
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!line.length || !event.isPrimary) return;
      const to = placeOf(event);
      if (Math.hypot(to.x - from.x, to.y - from.y) >= TAP) isTap = false;
      line.push(drawing.at(to));
      if (!isTap) show();
    });
    canvas.addEventListener('pointerup', (event) => {
      if (!line.length || !event.isPrimary) return;
      const drawn = line;
      line = [];
      if (isTap) {
        const id = drawing.doorwayAt(from);
        if (id) press(id);
        return;
      }
      const ids = crossed(plan, drawn);
      if (ids.length) choose(setDoorways(state, ids, true));
      else {
        now.textContent = words.missed;
        show();
      }
    });
    canvas.addEventListener('pointercancel', () => {
      line = [];
      show();
    });

    return {
      hasEnded() {
        now.textContent = whereItWent();
      },
    };
  }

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
}

function show(asDrawing: boolean) {
  root.classList.toggle('drawing', asDrawing);
  change.textContent = asDrawing ? words.text : words.drawing;
}

change.addEventListener('click', () => show(!root.classList.contains('drawing')));

for (const [at, section] of sections.entries()) {
  section.querySelector('.next')?.addEventListener('click', () => {
    const next = sections[at + 1];
    // A plan that has no drawing yet goes on as text.
    if (next.querySelector('canvas')) {
      section.classList.remove('current');
      next.classList.add('current');
    } else show(false);
    next.scrollIntoView();
    next.querySelector('h2')!.focus({ preventScroll: true });
  });
}

for (const canvas of page.querySelectorAll('canvas')) open(canvas);
page.dataset.ready = '';
