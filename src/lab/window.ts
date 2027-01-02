// Opens a project in a browser window from 1998, in place of following its link. The words
// come first, and then the picture, in blocks that get sharper, as on a slow connection.
// Where the room runs, its camera flies to the project's monitor first, and the window is on
// the glass of that monitor. Otherwise it's over the picture of the room, and on a phone it
// takes the whole screen. Each project's own address, such as /lab/#vanshavali, opens its
// window at once. Without this script the links go straight to the demos. lab.astro has the
// parts it uses.
import { glassIn } from './camera';
import { flyBack, flyTo } from './start';

const lab = document.querySelector<HTMLElement>('.lab')!;
const dialog = lab.querySelector<HTMLDialogElement>('.window')!;
const part = <Part extends HTMLElement>(name: string) => dialog.querySelector<Part>(name)!;
const heading = part('.name');
const stop = part<HTMLButtonElement>('.stop');
const address = part<HTMLSelectElement>('select');
const view = part('.page');
const status = part('[role=status]');
const progress = part('.progress');
const projects = [...view.querySelectorAll<HTMLElement>('[data-project]')];
const words: Record<'connecting' | 'opening' | 'picture' | 'stopped' | 'done', string> = JSON.parse(
  status.dataset.words!,
);

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** When the words are there, and when the picture starts, in milliseconds. */
const WORDS = 900;
const PICTURE = 1500;
/** How long the picture takes, in seconds. */
const LONG = 3.75;
/** The size of the blocks each time the picture comes in. The last time, it's sharp. */
const BLOCKS = [24, 8, 1];
/** How much of the picture comes in at once, from the top. */
const ROW = 24;

/** The project in the window. */
let current = projects[0];
/** What's going on: nothing, its window waits for the camera, its window is open, or the browser
    is still going back to the address of the list, which takes a moment. */
let state: 'list' | 'coming' | 'open' | 'returning' = 'list';
/** Whether the camera flew to a monitor for the window that's open. */
let isAtMonitor = false;
/** The one that was chosen while the browser was going back. */
let next: HTMLElement | undefined;
let frame = 0;
/** Goes up when a load starts or ends, so that a late picture can tell it's too late. */
let turn = 0;

/** The project that the address names, if it does. */
const named = () => projects.find(({ dataset }) => `#${dataset.project}` === location.hash);
const linkTo = (project: HTMLElement) =>
  lab.querySelector<HTMLAnchorElement>(`.screens #${project.dataset.project} .links a`)!;

/** Shows how it's going. The same words aren't put in twice, as some screen readers would
    say them again. */
function say(text: string, done = 0) {
  if (status.textContent !== text) status.textContent = text;
  progress.style.setProperty('--done', `${Math.round(done * 20) / 20}`);
}

/** Something that can be drawn in blocks. A drawing in the page can't, so it's copied into
    a picture with the styles it has. */
async function drawable(picture: HTMLImageElement | SVGSVGElement) {
  if (picture instanceof HTMLImageElement) {
    await picture.decode();
    return picture;
  }
  const copy = picture.cloneNode(true) as SVGSVGElement;
  const { width, height } = picture.getBoundingClientRect();
  copy.setAttribute('width', `${width}`);
  copy.setAttribute('height', `${height}`);
  const copies = copy.querySelectorAll<SVGElement>('*');
  for (const [at, element] of picture.querySelectorAll('*').entries()) {
    const { fill, stroke, strokeWidth, fontSize, fontFamily } = getComputedStyle(element);
    Object.assign(copies[at].style, { fill, stroke, strokeWidth, fontSize, fontFamily });
  }
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await image.decode();
  return image;
}

/** Covers a picture with a white sheet. Returns a way to bring in some of it, from 0 to 1. */
function cover(picture: HTMLImageElement | SVGSVGElement) {
  const { width, height } = picture.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  canvas.ariaHidden = 'true';
  const sheet = canvas.getContext('2d')!;
  sheet.fillStyle = '#fff';
  sheet.fillRect(0, 0, canvas.width, canvas.height);
  sheet.imageSmoothingEnabled = false;
  picture.closest('.picture')!.append(canvas);

  const small = document.createElement('canvas');
  const rows = Math.ceil(canvas.height / ROW);
  let row = 0;
  return (source: CanvasImageSource, share: number) => {
    for (; row < share * rows * BLOCKS.length; row++) {
      const block = BLOCKS[Math.floor(row / rows)];
      const top = (row % rows) * ROW;
      // The real picture is under the sheet.
      if (block === 1) {
        sheet.clearRect(0, top, canvas.width, ROW);
        continue;
      }
      if (top === 0) {
        small.width = Math.ceil(canvas.width / block);
        small.height = Math.ceil(canvas.height / block);
        small.getContext('2d')!.drawImage(source, 0, 0, small.width, small.height);
      }
      const from = [0, top / block, small.width, ROW / block] as const;
      sheet.drawImage(small, ...from, 0, top, small.width * block, ROW);
    }
  };
}

function uncover() {
  for (const sheet of view.querySelectorAll('canvas')) sheet.remove();
}

function halt() {
  cancelAnimationFrame(frame);
  return ++turn;
}

/** Ends the loading, whether everything is there or the visitor stopped it. */
function finish(text: string) {
  halt();
  current.hidden = false;
  stop.ariaDisabled = 'true';
  say(text);
}

/** Loads the page of the current project from the start. */
function load() {
  const mine = halt();
  for (const project of projects) project.hidden = true;
  uncover();
  view.scrollTop = 0;
  // They wait until somebody opens the window.
  for (const image of current.querySelectorAll('img')) image.loading = 'eager';
  if (still.matches) return finish(words.done);

  const host = address.selectedOptions[0].text.split('/')[0];
  let started = performance.now();
  let source: CanvasImageSource | undefined;
  let bringIn: ReturnType<typeof cover> | undefined;
  stop.ariaDisabled = 'false';

  const tick = () => {
    frame = requestAnimationFrame(tick);
    const time = performance.now() - started;
    if (time < WORDS) return say(words.connecting.replace('{host}', host), 0.05);
    if (!bringIn) {
      current.hidden = false;
      // A drawing has one for wide screens and one for phones.
      const picture = [...current.querySelectorAll<HTMLImageElement | SVGSVGElement>('.picture :is(img, svg)')].find(
        (picture) => picture.checkVisibility(),
      )!;
      bringIn = cover(picture);
      drawable(picture).then(
        (ready) => (source = ready),
        // Its description shows in its place.
        () => {
          if (mine !== turn) return;
          uncover();
          finish(words.done);
        },
      );
    }
    if (time < PICTURE) return say(words.opening, 0.1);
    // The time it takes only starts once the picture is here.
    if (!source) {
      started = performance.now() - PICTURE;
      return;
    }
    // The line is quicker in some seconds than in others.
    const seconds = (time - PICTURE) / 1000;
    const share = Math.min(1, (seconds - 0.22 * Math.sin(seconds * 2.3) - 0.12 * Math.sin(seconds * 5.1)) / LONG);
    bringIn(source, share);
    say(words.picture, 0.15 + 0.85 * share);
    if (share < 1) return;
    uncover();
    finish(words.done);
  };
  tick();
}

/** Puts the window where it belongs at this size of the page. lab.css has the three places. */
function fit() {
  const { fills, ...glass } = glassIn(innerWidth, innerHeight);
  dialog.dataset.place = fills ? 'screen' : isAtMonitor ? 'glass' : 'room';
  for (const [name, value] of Object.entries(glass)) dialog.style.setProperty(`--glass-${name}`, `${value}px`);
}

function open(project: HTMLElement) {
  current = project;
  state = 'open';
  fit();
  heading.textContent = project.querySelector('h2')!.textContent;
  address.value = project.dataset.project!;
  if (!dialog.open) dialog.showModal();
  load();
}

/** Opens a project once the camera is at its monitor. */
function visit(project: HTMLElement) {
  current = project;
  state = 'coming';
  flyTo(projects.indexOf(project), (isThere) => {
    isAtMonitor = isThere;
    open(project);
  });
}

/** Starts a visit from the list. */
function choose(project: HTMLElement) {
  // The window can have closed just now, without its event.
  settle();
  // A second click while the camera is on its way changes nothing.
  if (state === 'coming') return;
  // The address of a new visit has to come after that of the list.
  if (state === 'returning') {
    next = project;
    return;
  }
  history.pushState({ fromList: true }, '', `#${project.dataset.project}`);
  visit(project);
}

/** Goes back to the list and to all five monitors, from the window or on the way to it. */
function leave() {
  halt();
  state = 'list';
  flyBack();
  linkTo(current).focus();
  if (!named()) return;
  // Somebody who came straight to this address has no list to go back to.
  if (!history.state?.fromList) return history.replaceState(null, '', location.pathname + location.search);
  // Going back also returns to where the page was scrolled, which another project can be far from.
  addEventListener('hashchange', () => linkTo(current).scrollIntoView({ block: 'nearest' }), { once: true });
  state = 'returning';
  history.back();
}

/** Leaves a window that has closed, once. Its event can come after the next visit has started. */
function settle() {
  if (state === 'open' && !dialog.open) leave();
}

/** The browser is back at the list, where another one may have been chosen already. */
function returned() {
  if (state !== 'returning') return;
  state = 'list';
  const project = next;
  next = undefined;
  if (project) choose(project);
}

for (const project of projects) {
  const link = linkTo(project);
  // It no longer opens a tab, so a screen reader shouldn't say that it does.
  const newTab = link.querySelector('.new-tab');
  if (newTab) link.ariaLabel = link.textContent!.replace(newTab.textContent!, '').replace(/\s+/g, ' ').trim();
  link.ariaHasPopup = 'dialog';
  link.addEventListener('click', (event) => {
    // With one of these keys, the visitor asks for a new tab or a download.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    choose(project);
  });
}

address.addEventListener('change', () => {
  history.replaceState(history.state, '', `#${address.value}`);
  open(named()!);
});
stop.addEventListener('click', () => {
  if (stop.ariaDisabled === 'false') finish(words.stopped);
});
part('.refresh').addEventListener('click', load);
for (const name of ['.back', '.close']) part(name).addEventListener('click', () => dialog.close());

addEventListener('resize', () => {
  if (dialog.open) fit();
});

// Also after Escape, and after the browser's own Back.
dialog.addEventListener('close', settle);
addEventListener('keydown', ({ key }) => {
  if (key !== 'Escape') return;
  next = undefined;
  if (state === 'coming') leave();
});
addEventListener('popstate', returned);
// A page that's kept while the visitor is elsewhere may never have got back to the list.
addEventListener('pageshow', ({ persisted }) => {
  if (persisted) returned();
});

/** Shows what the address asks for. */
function follow() {
  const project = named();
  // It's there already, when it was chosen while the browser was going back.
  if (project === current && (state === 'coming' || state === 'open')) return;
  if (project && dialog.open) open(project);
  else if (project) visit(project);
  else if (state === 'coming') leave();
  else {
    dialog.close();
    settle();
  }
}
addEventListener('hashchange', follow);
if (named()) follow();
