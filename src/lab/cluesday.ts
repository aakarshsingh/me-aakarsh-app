// A small copy of Cluesday, for /lab/cluesday/. The visitor is the quizmaster, and the
// scoreboard is next to their points. The page has all of it before this runs, as it is
// after two rounds. Nothing is sent anywhere, and nothing is kept.

export const ROUNDS = 6;

export interface Team {
  table: number;
  name: string;
  /** For each round, or null before there are any. */
  points: (number | null)[];
}

export interface Quiz {
  teams: Team[];
  /** Only these rounds are on the scoreboard. */
  done: boolean[];
}

/** What lab.yaml has of a team: its points in the rounds that are done at the start. */
export interface Start {
  table: number;
  name: string;
  points: number[];
}

/** What the script says, from lab.yaml. */
export interface Words {
  points: string;
  publish: string;
  published: string;
  update: string;
  invalid: string;
  said: { shown: string; changed: string; first: string; reset: string };
}

const each = <T>(make: (round: number) => T) => Array.from({ length: ROUNDS }, (_, round) => make(round));

export const quizFrom = (teams: Start[]): Quiz => ({
  teams: teams.map(({ table, name, points }) => ({ table, name, points: each((round) => points[round] ?? null) })),
  done: each((round) => round < teams[0].points.length),
});

/** The points that someone typed, null for none, or undefined when it isn't a number. */
export function pointsIn(text: string): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : undefined;
}

/** To two decimals, without zeros at the end. */
export const shown = (points: number | null) => (points === null ? '—' : String(Math.round(points * 100) / 100));

/** The teams in order. The highest total is first, and a tie goes to the lower table. */
export function board({ teams, done }: Quiz) {
  return teams
    .map(({ table, name, points }) => {
      const counted = points.map((value, round) => (done[round] ? value : null));
      return { table, name, counted, total: counted.reduce<number>((sum, value) => sum + (value ?? 0), 0) };
    })
    .sort((a, b) => b.total - a.total || a.table - b.table)
    .map(({ name, counted, total }) => ({ name, rounds: counted.map(shown), total: shown(total) }));
}

const fill = (words: string, places: Record<string, string | number>) =>
  words.replace(/\{(\w+)\}/g, (_, place: string) => String(places[place]));

export function play(demo: HTMLElement) {
  const find = <T extends HTMLElement>(selector: string) => demo.querySelector<T>(selector)!;
  const findAll = <T extends HTMLElement>(selector: string) => [...demo.querySelectorAll<T>(selector)];
  const teams = JSON.parse(demo.dataset.teams!) as Start[];
  const words = JSON.parse(demo.dataset.words!) as Words;

  const tabs = findAll<HTMLButtonElement>('.rounds button');
  const boxes = findAll<HTMLInputElement>('.points input');
  const legend = find('.legend');
  const error = find('.error');
  const mark = find<HTMLButtonElement>('.mark');
  const status = find('[role=status]');
  const table = find('table');
  const headings = findAll('thead .round');
  const rows = findAll('tbody tr').map((row) => ({
    name: row.querySelector('.team')!,
    rounds: [...row.querySelectorAll<HTMLElement>('.round')],
    total: row.querySelector('.total')!,
  }));

  const first = teams[0].points.length;
  let quiz = quizFrom(teams);
  /** What's in the boxes of every round. The scoreboard gets it with the button. */
  let typed = quizFrom(teams).teams.map(({ points }) => points);
  /** The round that the boxes are for, from 0. */
  let round = first;

  function showBoard() {
    table.classList.toggle('many', quiz.done.filter(Boolean).length > 3);
    for (const [at, heading] of headings.entries()) heading.hidden = !quiz.done[at];
    for (const [at, { name, rounds, total }] of board(quiz).entries()) {
      rows[at].name.textContent = name;
      rows[at].total.textContent = total;
      for (const [i, cell] of rows[at].rounds.entries()) {
        cell.textContent = rounds[i];
        cell.hidden = !quiz.done[i];
      }
    }
  }

  /** Marks the boxes that don't have a number in them, and says what should be there. */
  function showErrors() {
    for (const box of boxes) {
      if (pointsIn(box.value) === undefined) box.setAttribute('aria-invalid', 'true');
      else box.removeAttribute('aria-invalid');
    }
    const message = boxes.some((box) => box.hasAttribute('aria-invalid')) ? words.invalid : '';
    if (error.textContent !== message) error.textContent = message;
  }

  /** Whether a done round has other points in its boxes than on the scoreboard. */
  const isEdited = () => quiz.done[round] && quiz.teams.some(({ points }, at) => points[round] !== typed[at][round]);

  /** What the button does now. There's nothing to press while a done round stays as it is. */
  function showMark() {
    const isDone = quiz.done[round] && !isEdited();
    const label = isDone ? words.published : quiz.done[round] ? words.update : words.publish;
    mark.textContent = fill(label, { round: round + 1 });
    if (isDone) mark.setAttribute('aria-disabled', 'true');
    else mark.removeAttribute('aria-disabled');
  }

  function showTabs() {
    for (const [at, tab] of tabs.entries()) {
      tab.setAttribute('aria-pressed', String(at === round));
      for (const tick of tab.querySelectorAll<HTMLElement>('.done')) tick.hidden = !quiz.done[at];
    }
  }

  function showRound() {
    legend.textContent = fill(words.points, { round: round + 1 });
    for (const [at, box] of boxes.entries()) {
      const points = typed[at][round];
      box.value = points === null ? '' : String(points);
    }
    showErrors();
    showTabs();
    showMark();
  }

  /** Says what happened, and who is in front now. */
  function say(what: string) {
    const [{ name, total }] = board(quiz);
    status.textContent = `${fill(what, { round: round + 1 })} ${fill(words.said.first, { team: name, total })}`;
  }

  for (const [at, tab] of tabs.entries()) {
    tab.addEventListener('click', () => {
      round = at;
      showRound();
    });
  }

  for (const [at, box] of boxes.entries()) {
    box.addEventListener('input', () => {
      // What isn't a number doesn't count.
      typed[at][round] = pointsIn(box.value) ?? null;
      if (box.hasAttribute('aria-invalid')) showErrors();
      showMark();
    });
    box.addEventListener('change', showErrors);
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) (boxes[at + 1] ?? mark).focus();
    });
  }

  // A key that's held down in the last box would press it too.
  mark.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.repeat) event.preventDefault();
  });
  mark.addEventListener('click', () => {
    if (mark.hasAttribute('aria-disabled')) return;
    const wasDone = quiz.done[round];
    quiz.done[round] = true;
    for (const [at, { points }] of quiz.teams.entries()) points[round] = typed[at][round];
    showBoard();
    showTabs();
    showMark();
    say(wasDone ? words.said.changed : words.said.shown);
  });

  find('.reset').addEventListener('click', () => {
    quiz = quizFrom(teams);
    typed = quizFrom(teams).teams.map(({ points }) => points);
    round = first;
    showBoard();
    showRound();
    status.textContent = fill(words.said.reset, { round: round + 1 });
  });

  showBoard();
  showRound();
}
