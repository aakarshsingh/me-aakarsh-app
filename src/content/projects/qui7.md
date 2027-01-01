---
name: QUI7
description: A live quiz with scoring that works like a Test match in cricket.

intro:
  - QUI7 is a live quiz with scoring that works like a Test match in cricket. There are seven questions, and each one has a list of eleven answers. The first answer on the list scores the fewest runs, and the seventh scores the most. An answer from the eighth to the eleventh loses runs instead. Each team names one answer, and tries to land as close to seventh place as it can without going past it.
  - To see how it works, you can [play a sample question](https://qui7.aakarsh.app/rules/).
  - You can [open the live quiz here](https://qui7.aakarsh.app/).
  - The code is [on GitHub](https://github.com/aakarshsingh/qui7).

picture:
  src: ../../assets/projects/qui7.png
  phone: ../../assets/projects/qui7-phone.png
  alt: A quiz screen in the colours of a cricket scoreboard. The question asks for made-up railway stations with the longest names. Seven of the eleven answers have been turned over, and three are lit in yellow with a team's name. Four teams are listed beside them with their runs.
  caption: The shared screen, while the answers are being turned over. I made up the stations and the teams.

audience:
  - I built it for hosting quizzes, for myself or a friend hosting in my place, and for up to five teams. It works over a video call or with everyone in the same room.

decision:
  - There are two screens. My own screen has the answers on it. The other is the one I share with the teams, and the server doesn't send it an answer until it's time to show it.
  - My own screen also opens locked, in case I share the wrong window by mistake.

broke:
  - In the middle of running a quiz, I found that the answer box on my screen was auto-completing what I typed into a similar answer that I didn't want. It was picking the closest one on the list.
  - Now it only fills in an answer when what I typed is the start of that answer, or of a word in it. Otherwise it keeps what I typed. If another answer is close, it asks me whether the team meant that one.

# Only for /projects/.
summary:
  audience: Me, or a friend who's hosting in my place, and up to five teams.
  broke: The answer box was auto-completing what I typed into a similar answer that I didn't want. I found out in the middle of a quiz.
  links:
    - label: Play a sample question
      href: https://qui7.aakarsh.app/rules/
    - label: Open the live quiz
      href: https://qui7.aakarsh.app/
    - label: Code
      href: https://github.com/aakarshsingh/qui7

changelog:
  - title: 21 December 2026
    entries:
      - label: Fixed
        text: The answer box was [auto-completing what I typed](https://github.com/aakarshsingh/qui7/pull/15) into answers that I didn't want.
        source: https://github.com/aakarshsingh/qui7/pull/15, and Aakarsh on 2026-12-27 for who found it and when, and Aakarsh on 2026-12-30 for the wording
      - label: Changed
        text: The badge for a team that can still ask for a review is green now, not white. A review stops one answer from losing runs. When it was white, the room thought that the team had just asked for one.
        source: https://github.com/aakarshsingh/qui7/pull/15, and Aakarsh on 2026-12-30 for the wording
  - title: 15 December 2026
    entries:
      - label: Fixed
        text: The gasp from the crowd [didn't sound like a gasp](https://github.com/aakarshsingh/qui7/pull/13), so I replaced it.
        source: https://github.com/aakarshsingh/qui7/pull/13, and Aakarsh on 2026-12-30 for the wording
      - label: Changed
        text: The murmur of the crowd only plays while the clock is running.
        source: https://github.com/aakarshsingh/qui7/pull/13, and Aakarsh on 2026-12-30 for the wording
  - title: 13 December 2026
    entries:
      - label: Added
        text: A way for a friend to [write a quiz of their own, or host one](https://github.com/aakarshsingh/qui7/pull/11) in my place.
        source: https://github.com/aakarshsingh/qui7/pull/11
      - label: Fixed
        text: Teams that were still taking up a place after I had removed them. That came up in [the first game](https://github.com/aakarshsingh/qui7/pull/9).
        source: https://github.com/aakarshsingh/qui7/pull/9
  - title: 10 December 2026
    entries:
      - label: Added
        text: The [first version](https://github.com/aakarshsingh/qui7/pull/1) of the quiz.
        source: https://github.com/aakarshsingh/qui7/pull/1
---
