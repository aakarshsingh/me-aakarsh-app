---
name: Vanshavali
description: An app for family trees, in English and Hindi.

intro:
  - Vanshavali is an app for family trees, in English and Hindi. The trees are drawn like the ones that used to be done by hand. It started as a single tree for my own family, and it now supports multiple family trees, each kept separate from the others. The code is [on GitHub](https://github.com/aakarshsingh/vanshavali).
  - You can [try a demo family tree](https://vanshavali.aakarsh.app/mock) right in your browser. It uses a made-up family and keeps every change in your browser session, so you can edit the tree or try the admin page and reset it afterwards.

picture:
  src: ../../assets/projects/vanshavali.png
  alt: A family tree of three generations, titled An Invented Family. A couple is at the top, their two children and their spouses are below, and four grandchildren are at the bottom. Each generation has its own colour.
  caption: A family that I made up, shown in the same app.

audience:
  - It's for families who want a place to look someone up, add or correct a name, and print the whole tree on a big sheet of paper.

decision:
  - Anyone who opens it can see people's names and how they're related. Birth and death years stay hidden unless I turn them on, and private notes are meant to stay hidden too.

broke:
  - The app also has a public list of what has been changed. When I edited someone's private notes, the edit showed up in that list, with the notes included.
  - The tree itself had been hiding those notes all along, but the list had a separate rule of its own. I found the problem by testing it, and now the tree and the list share one rule.

# Only for /projects/.
summary:
  audience: Families who want to look someone up, add or correct a name, and print their tree.
  broke: When I edited someone's private notes, the notes showed up in the app's public list of changes. I've fixed that since.
  links:
    - label: Try the demo
      href: https://vanshavali.aakarsh.app/mock
    - label: Code
      href: https://github.com/aakarshsingh/vanshavali

changelog:
  - title: December 2026
    entries:
      - label: Added
        text: Support for multiple family trees in one app, each with its own address and optional passcode.
        source: https://github.com/aakarshsingh/vanshavali, December 2026
      - label: Added
        text: A [browser-only demo](https://vanshavali.aakarsh.app/mock) with a made-up family, where every edit stays in your browser and can be reset.
        source: https://github.com/aakarshsingh/vanshavali, December 2026
      - label: Fixed
        text: Private notes were showing up in the public list of changes.
        source: Earlier private Vanshavali repo, and Aakarsh on 2026-12-26 for who found it, and Aakarsh on 2026-12-30 for the wording
  - title: October 2026
    entries:
      - label: Fixed
        text: The Hindi spellings that Claude suggests when you type a name in English. They had stopped working in June, and the page only said that they were unavailable.
        source: Earlier private Vanshavali repo, October 2026
  - title: June 2026
    entries:
      - label: Added
        text: A way to print the tree, on paper as large as A1.
        source: Vanshavali repo, 2026-06-10
      - label: Added
        text: A way for me to approve people's changes before they show up, and to undo them afterwards.
        source: Vanshavali repo, 2026-06-07
      - label: Added
        text: A search box, a small map of the tree, and branches that can be folded away.
        source: Vanshavali repo, 2026-06-02
      - label: Fixed
        text: A crash stopped any of the names from being drawn, so the tree was blank.
        source: Vanshavali repo, 2026-06-02, and Aakarsh on 2026-12-30 for the wording
      - label: Added
        text: The first version of the app.
        source: Vanshavali commits of 2026-06-01
---
