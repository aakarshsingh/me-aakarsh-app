---
name: Cluesday
description: A live scoreboard for quiz nights. This page covers who it's for, one decision behind it, one thing that broke, and how it has changed.

intro:
  - Cluesday is a live scoreboard for quiz nights. The quizmaster types in the scores on a phone or a laptop, and the teams follow along on their own screens.
  - The code is [on GitHub](https://github.com/aakarshsingh/cluesday-scoreboard), and you can also [open the live scoreboard](https://cluesday.aakarsh.app/). It goes to sleep when nobody is using it, so the first page can take 20 seconds to load. If you get an error, refresh the page once.

picture:
  src: ../../assets/projects/cluesday.png
  alt: A dark scoreboard headed Cluesday 9999, with a green light that says live. Six teams are listed in order, with their scores for three rounds and a total. The team in front is in yellow.
  caption: This is the scoreboard that the teams see. The teams and scores on it are made up.

audience:
  - It's for the quizmasters and teams at Cluesday, which is a quiz night on Tuesdays.

decision:
  - The teams don't see the scores for a round until the quizmaster marks that round as done. Until then, the scores can be typed in and corrected as often as needed, and the public scoreboard doesn't change.

broke:
  - During testing, an old page that had been left open on a phone wiped a score that everyone could already see. The phone still had the old scores on it, and it saved them over the new ones.
  - Now a page has to say what it thinks the current score is before it can change it. If that's out of date, the change is refused, and the page shows the right score instead.

# Only for /projects/.
summary:
  audience: The quizmasters and teams at Cluesday, which is a quiz night on Tuesdays.
  broke: During testing, an old page left open on a phone wiped a score that everyone could already see.
  links:
    - label: Open the live scoreboard
      href: https://cluesday.aakarsh.app/
    - label: Code
      href: https://github.com/aakarshsingh/cluesday-scoreboard

changelog:
  - title: December 2026
    entries:
      - label: Changed
        text: The hours that the scoreboard is awake. It now [sleeps when nobody is using it](https://github.com/aakarshsingh/cluesday-scoreboard/pull/4), and it stays awake on quiz night.
        source: https://github.com/aakarshsingh/cluesday-scoreboard/pull/4
      - label: Fixed
        text: A mistake in that change, which could still have let it [fall asleep on quiz night](https://github.com/aakarshsingh/cluesday-scoreboard/pull/6). A test caught it before it could happen during a quiz.
        source: https://github.com/aakarshsingh/cluesday-scoreboard/pull/6
  - title: October 2026
    entries:
      - label: Fixed
        text: A bug that let an old page [wipe a newer score](https://github.com/aakarshsingh/cluesday-scoreboard/commit/cbb9648).
        source: https://github.com/aakarshsingh/cluesday-scoreboard/commit/cbb9648
      - label: Fixed
        text: A bug that lost every score if you [changed which tables were playing](https://github.com/aakarshsingh/cluesday-scoreboard/commit/ef602a9) halfway through a quiz.
        source: https://github.com/aakarshsingh/cluesday-scoreboard/commit/ef602a9
  - title: May 2026
    entries:
      - label: Removed
        text: Scoring one question at a time. The quizmaster now types in [one total for each round](https://github.com/aakarshsingh/cluesday-scoreboard/commit/e919e33).
        source: https://github.com/aakarshsingh/cluesday-scoreboard/commit/e919e33
      - label: Added
        text: The first version of the scoreboard.
        source: Cluesday commits of 2026-05-05
---
