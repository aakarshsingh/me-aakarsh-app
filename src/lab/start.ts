// Decides whether the room on /lab/ runs. The still picture is there first, and it stays
// whenever the room can't run well. The room's own code is only asked for when it may run.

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

/** Fades the room in over the picture, if it may run, and back out once it can't. */
export function start() {
  const view = document.querySelector<HTMLElement>('.lab .view')!;
  const canvas = view.querySelector('canvas')!;
  const picture = view.querySelector('img')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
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
      pace: pacer(),
      signal,
      shown() {
        view.dataset.room = 'on';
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
