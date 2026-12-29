// Shows a talk's slides one at a time, and moves between them by keys, buttons and
// swipes. Without this script, and on paper, every slide is on the page in order.
// Slides.astro has the parts it uses, and how they look.

const talk = document.querySelector<HTMLElement>('.talk')!;
const part = <Part extends HTMLElement>(name: string) => talk.querySelector<Part>(name)!;
const track = part('.track');
const slides = [...track.querySelectorAll<HTMLElement>('.slide')];
const back = part<HTMLButtonElement>('.back');
const next = part<HTMLButtonElement>('.next');
const full = part<HTMLButtonElement>('.full');
const below = part('.below');
const marks = [...part('.marks').children];
const headings = slides.map((slide) => slide.querySelector('h1, h2')!);

const still = matchMedia('(prefers-reduced-motion: reduce)');
const paper = matchMedia('print');
let current = -1;
let resting: ReturnType<typeof setTimeout>;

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
}

/** Opens the slide nearest the middle, once the row comes to rest. */
function settle() {
  if (paper.matches) return;
  track.classList.remove('moving');
  const middle = track.scrollLeft + track.clientWidth / 2;
  const away = slides.map((slide) => Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - middle));
  show(away.indexOf(Math.min(...away)));
}

talk.classList.add('deck');
// Each slide is a page of its own now, so its heading is the main one.
for (const heading of headings) {
  heading.role = 'heading';
  heading.ariaLevel = '1';
}

back.addEventListener('click', () => go(current - 1));
next.addEventListener('click', () => go(current + 1));

// The edge of the sheet beside this one also leads to it.
track.addEventListener('click', ({ clientX }) => {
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
  const moved = track.scrollLeft - start;
  if (!touches.length && Math.abs(moved) > track.clientWidth * 0.1) go(current + Math.sign(moved));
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

addEventListener('hashchange', () => go(named()));
go(Math.max(0, named()), 'instant');

// Also after the fonts load, or when the visitor changes the text size.
const sizes = new ResizeObserver(() => {
  if (paper.matches) return;
  measure();
  if (!track.classList.contains('moving')) go(current, 'instant');
});
for (const each of [document.querySelector('header')!, track, ...track.querySelectorAll('.sheet')]) {
  sizes.observe(each);
}
