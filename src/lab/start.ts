// Decides whether the room on /lab/ runs. The still picture is there first, and it stays
// whenever the room can't run well. The room's own code is only asked for when it may run.
// window.ts asks it to fly to a monitor before its window opens, and back once that closes.

/** Why the picture stays. */
export type Reason = 'reduced motion' | 'no WebGL2' | 'software' | 'failed' | 'lost' | 'slow';

/** How long the room's first picture may take, in milliseconds. */
const FIRST = 5000;
/** How long one picture may take at most, which is 20 a second. */
const LONGEST = 50;
/** The smallest size that the room is drawn at, as a part of its full width. */
export const LEAST = 0.45;

/** Why the room shouldn't even be asked for, if there's a reason. `chip` gives the name of
    what draws the graphics, or nothing without WebGL2. */
export function reasonToKeep(still: boolean, chip: () => string | undefined): Reason | undefined {
  if (still) return 'reduced motion';
  const name = chip();
  if (name === undefined) return 'no WebGL2';
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) return 'software';
}

/** Takes how long each picture took, in milliseconds, and gives the size to draw the next
    one at. It gets smaller when that's slow, and 'slow' means that even the smallest is. */
export function pacer() {
  let scale = 1;
  let most = 1;
  let raised = false;
  let frames = 0;
  let total = 0;
  const change = (to: number) => {
    scale = to;
    // The first two at a new size also make room for it, so they don't count.
    frames = -2;
    total = 0;
  };
  change(1);

  return (ms: number): number | 'slow' => {
    if (++frames <= 0) return scale;
    // One long pause, such as a laptop that slept, says nothing about the room.
    total += Math.min(ms, 200);
    if (frames < 15 && total < 1500) return scale;
    const mean = total / frames;
    if (mean > 34) {
      if (scale === LEAST) {
        if (mean > LONGEST) return 'slow';
        change(scale);
      } else {
        change(Math.max(LEAST, scale * Math.min(0.9, Math.max(0.5, Math.sqrt(30 / mean)))));
        // A larger size was tried and was too much, so it isn't tried again.
        if (raised) most = scale;
      }
    } else if (frames >= 60) {
      const larger = Math.min(most, scale * 1.1);
      if (mean < 24 && larger > scale) {
        raised = true;
        change(larger);
      } else {
        change(scale);
      }
    }
    return scale;
  };
}

/** The name of what draws the graphics. Some browsers hide it, and then it's empty. */
function chipOf(gl: WebGL2RenderingContext) {
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}

/** Notes which project is chosen: the one that was last pointed at, tapped or reached with the
    Tab key. lab.css lights up its monitor in the still picture, and the room asks for it. */
function choosing(items: HTMLElement[], dialog: HTMLElement) {
  let chosen: HTMLElement | undefined;
  let pointed: HTMLElement | undefined;
  let focused: HTMLElement | undefined;
  const itemOf = (target: EventTarget | null) => items.find((item) => target instanceof Node && item.contains(target));
  // In the window nothing is chosen, so the one that it was opened from stays lit.
  const isInside = (target: EventTarget | null) => target instanceof Node && dialog.contains(target);
  const choose = (item: HTMLElement | undefined) => {
    delete chosen?.dataset.chosen;
    chosen = item;
    if (chosen) chosen.dataset.chosen = '';
  };
  const point = (target: EventTarget | null) => {
    const item = itemOf(target);
    if (isInside(target) || item === pointed) return;
    pointed = item;
    choose(pointed ?? focused);
  };
  const focus = (target: EventTarget | null) => {
    const item = itemOf(target);
    if (isInside(target) || item === focused) return;
    focused = item;
    choose(focused ?? pointed);
  };

  document.addEventListener('pointerover', ({ target }) => point(target));
  document.addEventListener('pointerout', ({ target, relatedTarget, pointerType }) => {
    // A finger that's lifted has chosen something, and a mouse that leaves the page hasn't.
    if (pointerType === 'mouse' && !relatedTarget && !isInside(target)) point(null);
  });
  document.addEventListener('focusin', ({ target }) => focus(target));
  document.addEventListener('focusout', ({ target, relatedTarget }) => {
    if (!isInside(target)) focus(relatedTarget);
  });
  focus(document.activeElement);
  return () => (chosen ? items.indexOf(chosen) : -1);
}

/** Fades what lies over the room as the camera leaves, so that it isn't in the way, and brings
    it back with the camera. Takes how close the camera is to a monitor, from 0 to 1. */
function fading() {
  const lab = document.querySelector<HTMLElement>('.lab')!;
  const paper = matchMedia('print');
  let fades: Animation[] = [];
  let hidden = 0;
  const change = () => {
    // Paper always has the words.
    if (!hidden || paper.matches) {
      for (const fade of fades) fade.cancel();
      fades = [];
      return;
    }
    if (!fades.length) {
      const fade = (element: Element, pseudoElement?: string) => {
        const made = element.animate({ opacity: [1, 0] }, { duration: 1, fill: 'both', pseudoElement });
        made.pause();
        return made;
      };
      const words = document.querySelectorAll('body > :is(header, footer), .lab > :is(.intro, .screens)');
      fades = [...words].map((element) => fade(element));
      // The darker parts behind the words.
      fades.push(fade(lab, '::before'), fade(lab, '::after'));
    }
    for (const fade of fades) fade.currentTime = hidden;
  };
  paper.addEventListener('change', change);
  return (near: number) => {
    const before = hidden;
    hidden = Math.min(1, Math.max(0, near * 2.5));
    if (hidden !== before) change();
  };
}

/** Whether the room is there, which project's monitor its camera should be in front of, or -1
    for all five, and what to do once it is. */
let isOn = false;
let goal = -1;
let then: ((isThere: boolean) => void) | undefined;

/** Flies to the monitor of a project, and calls `arrived` once the camera is there. Without the
    room that's at once, and then it says that the camera isn't there. */
export function flyTo(project: number, arrived: (isThere: boolean) => void) {
  if (!isOn) return arrived(false);
  goal = project;
  then = arrived;
}

/** Flies back to all five, also from halfway. */
export function flyBack() {
  goal = -1;
  then = undefined;
}

function arrive() {
  const now = then;
  then = undefined;
  now?.(isOn);
}

/** Fades the room in over the picture, if it may run, and back out once it can't. */
export function start() {
  const dialog = document.querySelector<HTMLDialogElement>('.lab .window')!;
  // Somebody who came straight to a project doesn't see the room until they close it.
  if (dialog.open) return dialog.addEventListener('close', start, { once: true });

  const view = document.querySelector<HTMLElement>('.lab .view')!;
  const canvas = view.querySelector('canvas')!;
  const picture = view.querySelector('img')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const items = [...document.querySelectorAll<HTMLElement>('.lab .screens li')];
  const chosen = choosing(items, dialog);
  const near = fading();
  const over = new AbortController();
  const { signal } = over;
  let gl: WebGL2RenderingContext | null = null;
  let timer = 0;

  /** Goes back to the picture, for good. */
  async function keep(reason: Reason) {
    if (signal.aborted) return;
    over.abort();
    clearTimeout(timer);
    view.dataset.room = reason;
    isOn = false;
    goal = -1;
    near(0);
    // Whoever is on the way to a project gets its window now.
    arrive();
    // The picture has the monitors where they were at first.
    for (const { style } of items) for (const side of ['x', 'y']) style.removeProperty(`--move-${side}`);
    // Lost graphics leave nothing to fade.
    if (reason === 'lost') canvas.hidden = true;
    await Promise.allSettled(canvas.getAnimations().map(({ finished }) => finished));
    canvas.remove();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  const reason = reasonToKeep(still.matches, () => {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    return gl ? chipOf(gl) : undefined;
  });
  if (reason || !gl) return keep(reason ?? 'no WebGL2');

  // Time that the tab spends in the background doesn't count.
  const wait = () => {
    clearTimeout(timer);
    if (view.dataset.room !== 'on' && !document.hidden) timer = window.setTimeout(keep, FIRST, 'slow');
  };
  wait();
  document.addEventListener('visibilitychange', wait, { signal });
  canvas.addEventListener('webglcontextlost', () => keep('lost'), { signal });
  still.addEventListener('change', () => keep('reduced motion'), { signal });

  const begin = async (gl: WebGL2RenderingContext) => {
    const { run } = await import('./engine');
    await run(gl, {
      picture,
      projects: items.map((item) => ({ id: item.id, name: item.querySelector('h2')!.textContent })),
      chosen,
      goal: () => goal,
      arrived: arrive,
      paused: () => dialog.open,
      near,
      moved(by) {
        for (const [i, [x, y]] of by.entries()) {
          items[i].style.setProperty('--move-x', `${(x * 100).toFixed(3)}%`);
          items[i].style.setProperty('--move-y', `${(y * 100).toFixed(3)}%`);
        }
      },
      pace: pacer(),
      signal,
      shown() {
        view.dataset.room = 'on';
        isOn = true;
        clearTimeout(timer);
      },
      slow: () => keep('slow'),
    });
  };
  begin(gl).catch((error) => {
    // It also fails when it's stopped halfway, which has its own reason.
    if (!signal.aborted) console.warn('The room stopped, so its picture stays.', error);
    keep('failed');
  });
}
