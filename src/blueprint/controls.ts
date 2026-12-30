// Shows a plan with its drawing in place of the text, runs the code through it, and lets the
// visitor close its doorways, or answer when the code asks for them. At the end they can sign,
// and get what they did as a changelog entry. It goes back to the text when the visitor asks
// for it. Without this script the page is only text. blueprint.astro has the parts it uses.

import { drawingOn } from './draw.ts';
import { entryOf, inSentence, type EntryWords, type Played } from './entry.ts';
import type { PlanName } from './plans.ts';
import { answer, asked, askWhy, begin, tick } from './requests.ts';
import {
  again,
  crossed,
  doorways,
  finish,
  isFinished,
  roomOf,
  setDoorways,
  start,
  step,
  STEP,
  undo,
} from './rules.ts';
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
/** The X for a visitor who doesn't draw, in the units of the box to sign. */
const CROSS = 'M129 25Q147 44 171 75M170 22Q150 47 126 78';

/** Makes a plan work: its drawing, and its buttons when it has them. Returns a way to ask
    how the visitor left it, if there was something to do. */
function open(canvas: HTMLCanvasElement) {
  const plan = canvas.dataset.plan as PlanName;
  const names: Record<string, string> = JSON.parse(canvas.dataset.words!);
  const board = canvas.parentElement!;
  const limits = board.querySelector<HTMLElement>('.limits');
  const requests = board.querySelector<HTMLElement>('.requests');
  const drawing = drawingOn(canvas, plan, names, Boolean(limits || requests));
  let state = start(plan);
  /** A plan with buttons waits until the visitor sends the code in. */
  let isSent = !limits && !requests;
  let line: { x: number; y: number }[] = [];
  let isOnScreen = false;
  let frame = 0;
  let last = 0;
  /** Seconds that have passed and that no step has covered yet. */
  let waiting = 0;

  const show = () => drawing.show(state, line, asked(state));

  function run(now: number) {
    waiting += Math.max(0, now - last) / 1000;
    last = now;
    for (let steps = 0; waiting >= STEP; waiting -= STEP) {
      if (steps++ === MOST_STEPS) {
        waiting = 0;
        break;
      }
      state = tick(state);
      if (!still.matches) state = step(state);
    }
    show();
    controls?.hasMoved();
    frame = 0;
    move();
  }

  /** Keeps the code moving while someone can see it, and stops it otherwise. */
  function move() {
    if (still.matches && isSent && !isFinished(state)) {
      state = finish(state);
      show();
      controls?.hasMoved();
    }
    // With reduced motion, only the time until the next request goes on.
    const isDone = !state.wait && (still.matches || isFinished(state));
    const isMoving = isSent && isOnScreen && !document.hidden && !isDone;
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

  const controls = limits ? letDraw(limits) : requests && letAnswer(requests);

  /** The buttons and the lines, which close the same doorways in the same way. */
  function letDraw(limits: HTMLElement) {
    const words: Record<string, string> = JSON.parse(limits.dataset.words!);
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
      const went = words.wentInto.replace('{rooms}', list.format(rooms.map((room) => inSentence(names[room]))));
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
      hasMoved() {
        if (isFinished(state)) now.textContent = whereItWent();
      },
    };
  }

  /** The requests and the two buttons that answer them. The buttons are only there from the
      first request to the last, and only work while something is asked. */
  function letAnswer(requests: HTMLElement) {
    const words: Record<string, string> = JSON.parse(requests.dataset.words!);
    const now = requests.querySelector<HTMLElement>('.now')!;
    const send = requests.querySelector('.send')!;
    const row = requests.querySelector('.row')!;
    const buttons = [...row.querySelectorAll('button')];
    const numbers = doorways(plan);
    /** The doorway that the words on the page ask for, and whether the last question is there. */
    let shown: string | undefined;
    let isAtEnd = false;

    const say = (words: string, doorway: string) => {
      now.textContent = words
        .replace('{number}', String(numbers.indexOf(doorway) + 1))
        .replace('{room}', inSentence(names[roomOf(doorway)]));
    };
    function hasMoved() {
      const doorway = asked(state);
      if (doorway !== shown) {
        shown = doorway;
        if (doorway) say(words.ask, doorway);
        for (const button of buttons) button.setAttribute('aria-disabled', String(!doorway));
        show();
      }
      const last = askWhy(state);
      if (last && !isAtEnd) {
        say(last.opened ? words.whyOpen : words.whyClosed, last.doorway);
        // The buttons go, so someone who was on one is on the question, and Tab goes on from there.
        if (row.contains(document.activeElement)) now.focus({ preventScroll: true });
        row.classList.remove('asking');
      }
      isAtEnd = Boolean(last);
    }

    for (const button of buttons) {
      button.addEventListener('click', () => {
        const doorway = asked(state);
        if (!doorway) return;
        const opened = button.matches('.allow');
        state = answer(state, opened);
        say(opened ? words.allowed : words.refused, doorway);
        hasMoved();
        move();
      });
    }
    // A key that's held down would go on to answer the requests after this one.
    requests.addEventListener('keydown', (event) => {
      if (event.repeat && event.key === 'Enter') event.preventDefault();
    });
    send.addEventListener('click', () => {
      state = begin(plan);
      isSent = true;
      waiting = 0;
      send.textContent = words.again;
      now.textContent = words.onItsWay;
      row.classList.add('asking');
      // On a phone, the buttons that answer can be below the screen.
      requests.scrollIntoView({ block: 'nearest' });
      hasMoved();
      show();
      move();
    });

    return { hasMoved };
  }

  new ResizeObserver(fit).observe(canvas);
  new IntersectionObserver((changes) => {
    isOnScreen = changes.at(-1)!.isIntersecting;
    move();
    // A small screen can show the buttons without the drawing, and answering has to work then.
  }).observe(requests ? board : canvas);
  document.addEventListener('visibilitychange', move);
  still.addEventListener('change', move);
  // The names are drawn in the page's own font.
  document.fonts.ready.then(fit);
  fit();
  move();
  return controls && ((): Played => ({ state, name: canvas.dataset.name!, rooms: names }));
}

/** A signature is one mark or more, each written as a path in the box. Returns a way to bring
    a signed entry up to date, for a visitor who went back and changed a door. */
function letSign(part: HTMLElement, played: () => Played[]) {
  const words: EntryWords & { empty: string } = JSON.parse(part.dataset.words!);
  const box = part.querySelector('svg')!;
  const ink = box.querySelector('.ink')!;
  const now = part.querySelector('.now')!;
  const back = part.querySelector('.undo')!;
  let marks: string[] = [];
  /** The mark that's being drawn, in the box's own units. */
  let line: DOMPoint[] = [];
  let isTap = true;
  let from = { x: 0, y: 0 };

  /** A path through the middle of each two points, so that it's round where the hand was. */
  const path = ([first, ...rest]: DOMPoint[]) => {
    const at = ({ x, y }: { x: number; y: number }) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    // On its own, the first point is a dot.
    if (!rest.length) return `M${at(first)}h0`;
    const curves = rest.slice(0, -1).map((point, index) => {
      const next = rest[index + 1];
      return `Q${at(point)} ${at({ x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 })}`;
    });
    return `M${at(first)}${curves.join('')}L${at(rest.at(-1)!)}`;
  };
  const write = () => ink.setAttribute('d', [...marks, ...(line.length ? [path(line)] : [])].join(''));

  function entry() {
    const heading = document.createElement('h3');
    heading.textContent = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(new Date());
    const list = document.createElement('ul');
    // Safari stops calling it a list without its bullets, unless the role says so.
    list.setAttribute('role', 'list');
    for (const { label, text } of entryOf(played(), words)) {
      const item = document.createElement('li');
      const [name, rest] = [label, text].map((words) => {
        const part = document.createElement('span');
        part.textContent = words;
        return part;
      });
      name.className = 'label';
      item.append(name, ' ', rest);
      list.append(item);
    }
    const whole = document.createElement('div');
    whole.className = 'entry';
    whole.append(heading, list);
    return whole;
  }

  function sign(next: string[]) {
    const wasSigned = marks.length > 0;
    const isSigned = next.length > 0;
    marks = next;
    write();
    back.setAttribute('aria-disabled', String(!isSigned));
    // A second mark doesn't change the entry, so a screen reader doesn't say it again.
    if (isSigned === wasSigned) return;
    part.classList.toggle('signed', isSigned);
    now.replaceChildren(isSigned ? entry() : words.empty);
  }

  part.querySelector('.cross')!.addEventListener('click', () => {
    if (!marks.includes(CROSS)) sign([...marks, CROSS]);
  });
  back.addEventListener('click', () => sign(marks.slice(0, -1)));

  const placeOf = ({ clientX, clientY }: PointerEvent) =>
    new DOMPoint(clientX, clientY).matrixTransform(box.getScreenCTM()!.inverse());
  box.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    box.setPointerCapture(event.pointerId);
    from = { x: event.clientX, y: event.clientY };
    isTap = true;
    line = [placeOf(event)];
  });
  box.addEventListener('pointermove', (event) => {
    if (!line.length || !event.isPrimary) return;
    if (Math.hypot(event.clientX - from.x, event.clientY - from.y) >= TAP) isTap = false;
    line.push(placeOf(event));
    write();
  });
  box.addEventListener('pointerup', (event) => {
    if (!line.length || !event.isPrimary) return;
    const drawn = path(line);
    line = [];
    // A dot can be part of a signature, but someone who only tapped the box hasn't signed.
    if (isTap && !marks.length) write();
    else sign([...marks, drawn]);
  });
  box.addEventListener('pointercancel', () => {
    line = [];
    write();
  });

  return () => {
    if (!marks.length) return;
    // Only when it's different, so that a screen reader doesn't say the same entry again.
    const next = entry();
    if (next.textContent !== now.textContent) now.replaceChildren(next);
  };
}

function show(asDrawing: boolean) {
  root.classList.toggle('drawing', asDrawing);
  change.textContent = asDrawing ? words.text : words.drawing;
}

const plans = [...page.querySelectorAll('canvas')].flatMap((canvas) => open(canvas) ?? []);
const updateEntry = letSign(page.querySelector<HTMLElement>('.sign')!, () => plans.map((played) => played()));

// The entry also shows with the text and on paper, so it's brought up to date for those too.
change.addEventListener('click', () => {
  updateEntry();
  show(!root.classList.contains('drawing'));
});
addEventListener('beforeprint', updateEntry);

for (const [at, section] of sections.entries()) {
  const goTo = (other: HTMLElement) => {
    updateEntry();
    section.classList.remove('current');
    other.classList.add('current');
    other.scrollIntoView();
    other.querySelector('h2')!.focus({ preventScroll: true });
  };
  section.querySelector('.next')?.addEventListener('click', () => goTo(sections[at + 1]));
  section.querySelector('.earlier')?.addEventListener('click', () => goTo(sections[at - 1]));
}
page.dataset.ready = '';
