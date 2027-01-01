// Shows a talk's slides one at a time, and moves between them by keys, buttons, marks,
// swipes and a mouse that drags. Without this script, and on paper, every slide is on the
// page in order. Slides.astro has the parts it uses, and how they look.

const talk = document.querySelector<HTMLElement>('.talk')!;
const part = <Part extends HTMLElement>(name: string) => talk.querySelector<Part>(name)!;
const track = part('.track');
const slides = [...track.querySelectorAll<HTMLElement>('.slide')];
const back = part<HTMLButtonElement>('.back');
const next = part<HTMLButtonElement>('.next');
const full = part<HTMLButtonElement>('.full');
const asText = part<HTMLButtonElement>('.as-text');
const readingBar = part('.reading-bar');
const toSlides = part<HTMLButtonElement>('.to-slides');
const mobileSwitch = document.querySelector<HTMLElement>('.mobile-switch')!;
const asTextMobile = mobileSwitch.querySelector<HTMLButtonElement>('.as-text-mobile')!;
const below = part('.below');
const marks = [...part('.marks').children];
const headings = slides.map((slide) => slide.querySelector('h1, h2')!);

const still = matchMedia('(prefers-reduced-motion: reduce)');
const paper = matchMedia('print');
let current = -1;
let resting: ReturnType<typeof setTimeout>;
/** Where and when a mouse took hold of the row. */
let held: { x: number; left: number; time: number } | undefined;
let dragged = false;

const smooth = (): ScrollBehavior => (still.matches ? 'instant' : 'smooth');

/** The slide that the address names, or -1. */
const named = () => slides.findIndex(({ id }) => `#${id}` === location.hash);

/** Fits the slides to the screen, and says when the open one has more than fits. */
function measure() {
  const top = talk.getBoundingClientRect().top + scrollY;
  document.documentElement.style.setProperty('--top', `${top}px`);
  const { scrollHeight, clientHeight, scrollTop } = slides[current];
  below.hidden = scrollHeight - clientHeight - scrollTop <= 2;
  // The keyboard needs a place to stop here, to scroll the slide or the row of them.
  const stops = scrollHeight > clientHeight + 2 || !slides[current].querySelector('a');
  slides.forEach((slide, at) => (slide.tabIndex = at === current && stops ? 0 : -1));
}

function show(at: number) {
  if (at === current) return;
  // The address stays as it was until the visitor moves. It's replaced, so that the
  // browser's Back leaves the slides.
  if (current !== -1) history.replaceState(null, '', `#${slides[at].id}`);
  current = at;
  slides.forEach((slide, i) => {
    slide.inert = i !== at;
    marks[i].classList.toggle('on', i === at);
  });
  part('.count').textContent = `${at + 1} of ${slides.length}`;
  part('.heading').textContent = `, ${headings[at].textContent}`;
  measure();
  for (const [button, isLast] of [
    [back, at === 0],
    [next, at === slides.length - 1],
  ] as const) {
    // The button goes away, and the keyboard carries on from the slide.
    if (isLast && document.activeElement === button) slides[at].focus({ preventScroll: true });
    button.disabled = isLast;
  }
}

function go(at: number, behavior = smooth()) {
  const slide = slides[at];
  if (!slide) return;
  const left = slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2;
  if (behavior === 'smooth' && Math.abs(left - track.scrollLeft) > 1) track.classList.add('moving');
  show(at);
  track.scrollTo({ left, behavior });
  if (Math.abs(left - track.scrollLeft) <= 1) track.classList.remove('dragging');
}

/** Opens the slide nearest the middle, once the row comes to rest. */
function settle() {
  if (!isDeck() || paper.matches || held) return;
  track.classList.remove('moving', 'dragging');
  const middle = track.scrollLeft + track.clientWidth / 2;
  const away = slides.map((slide) => Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - middle));
  show(away.indexOf(Math.min(...away)));
}

const isDeck = () => talk.classList.contains('deck');

function setHeadingRoles(deckMode: boolean) {
  for (const heading of headings) {
    if (deckMode) {
      heading.role = 'heading';
      heading.ariaLevel = '1';
    } else {
      heading.removeAttribute('role');
      heading.removeAttribute('aria-level');
    }
  }
}

function showText() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  talk.classList.remove('deck');
  readingBar.hidden = false;
  mobileSwitch.hidden = true;
  asText.hidden = true;
  below.hidden = true;
  setHeadingRoles(false);
  for (const slide of slides) {
    slide.inert = false;
    slide.tabIndex = -1;
  }
  const target = current > 0 ? slides[current] : readingBar;
  target.scrollIntoView({ behavior: 'instant', block: 'start' });
  (current > 0 ? slides[current] : toSlides).focus({ preventScroll: true });
}

function showSlides() {
  const target = Math.max(0, current);
  talk.classList.add('deck');
  readingBar.hidden = true;
  mobileSwitch.hidden = false;
  asText.hidden = false;
  setHeadingRoles(true);
  current = -1;
  go(target, 'instant');
  slides[target].focus({ preventScroll: true });
}

talk.classList.add('deck');
asText.hidden = false;
mobileSwitch.hidden = false;
// Each slide is a page of its own now, so its heading is the main one.
setHeadingRoles(true);

asText.addEventListener('click', showText);
asTextMobile.addEventListener('click', showText);
toSlides.addEventListener('click', showSlides);

back.addEventListener('click', () => go(current - 1));
next.addEventListener('click', () => go(current + 1));
marks.forEach((mark, at) => mark.addEventListener('click', () => go(at)));

// The edge of the sheet beside this one also leads to it. Letting go after a drag isn't a
// click, and neither is Enter on a link.
track.addEventListener('click', ({ clientX, target }) => {
  if (!isDeck() || dragged || target !== track) return;
  const { left, right } = slides[current].getBoundingClientRect();
  if (clientX > right) go(current + 1);
  else if (clientX < left) go(current - 1);
});

track.addEventListener('scroll', () => {
  track.classList.add('moving');
  if ('onscrollend' in window) return;
  clearTimeout(resting);
  resting = setTimeout(settle, 150);
});
track.addEventListener('scrollend', settle);

// Left to itself, the browser goes back after a short, slow swipe.
let start = 0;
track.addEventListener('touchstart', () => (start = track.scrollLeft), { passive: true });
track.addEventListener('touchend', ({ touches }) => {
  if (!isDeck()) return;
  const moved = track.scrollLeft - start;
  if (!touches.length && Math.abs(moved) > track.clientWidth * 0.1) go(current + Math.sign(moved));
});

// A mouse drags the row from where there are no words. With the pointer captured, letting go
// is noticed outside the window as well.
track.addEventListener('pointerdown', (event) => {
  dragged = false;
  if (!isDeck()) return;
  const from = event.target as Element;
  const isScrollbar = from === slides[current] && event.offsetX > from.clientWidth;
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  if (isScrollbar || from.closest('.sheet > *')) return;
  held = { x: event.clientX, left: track.scrollLeft, time: event.timeStamp };
  track.setPointerCapture(event.pointerId);
});
track.addEventListener('pointermove', ({ clientX }) => {
  if (!held || (!dragged && Math.abs(clientX - held.x) < 5)) return;
  dragged = true;
  track.classList.add('dragging');
  track.scrollLeft = held.left + held.x - clientX;
});
track.addEventListener('lostpointercapture', ({ timeStamp }) => {
  if (!held) return;
  const moved = track.scrollLeft - held.left;
  const isFlick = timeStamp - held.time < 300 && Math.abs(moved) > 20;
  const isFar = Math.abs(moved) > track.clientWidth * 0.1;
  // The browser first reports the end of the last move, which settle has to ignore.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      held = undefined;
      if (dragged) go(current + (isFlick || isFar ? Math.sign(moved) : 0));
    }),
  );
});

part('.more').addEventListener('click', () => {
  const slide = slides[current];
  slide.scrollBy({ top: slide.clientHeight * 0.7, behavior: smooth() });
  // The button goes away at the end, and the arrow keys then carry on from here.
  slide.focus({ preventScroll: true });
});
for (const slide of slides) slide.addEventListener('scroll', measure);

addEventListener('pointerdown', () => talk.classList.remove('keys'));
addEventListener('keydown', (event) => {
  if (!isDeck()) return;
  talk.classList.add('keys');
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  go(current + step);
});

full.hidden = !document.fullscreenEnabled;
full.addEventListener('click', () => {
  // A browser can still refuse, and then the slides stay as they are.
  const change = document.fullscreenElement ? document.exitFullscreen() : talk.requestFullscreen();
  change.catch(() => {});
});
document.addEventListener('fullscreenchange', () => {
  full.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
});

addEventListener('hashchange', () => {
  if (isDeck()) go(named());
});
go(Math.max(0, named()), 'instant');

// Also after the fonts load, or when the visitor changes the text size.
const sizes = new ResizeObserver(() => {
  if (!isDeck() || paper.matches) return;
  measure();
  if (!track.classList.contains('moving')) go(current, 'instant');
});
for (const each of [document.querySelector('header')!, track, ...track.querySelectorAll('.sheet')]) {
  sizes.observe(each);
}
