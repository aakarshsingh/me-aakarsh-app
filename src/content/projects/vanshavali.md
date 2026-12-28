---
name: Vanshavali
description: An app for our family tree, in English and Hindi. This page covers who it's for, one decision behind it, one thing that broke, and how it has changed.

intro:
  - Vanshavali is an app for our family tree, in English and Hindi. The tree is drawn like the ones that used to be done by hand. The code is [on GitHub](https://github.com/aakarshsingh/katari-vanshavali).
  - I haven't linked the live one, because it has my relatives' names in it.

picture:
  src: ../../assets/projects/vanshavali.png
  alt: A family tree of three generations, titled An Invented Family. A couple is at the top, their two children and their spouses are below, and four grandchildren are at the bottom. Each generation has its own colour.
  caption: This is a family that I made up, shown in the same app.

audience:
  - It's for my family. They can look someone up, add or correct a name, and print the whole tree on a big sheet of paper.

decision:
  - Anyone who opens it can see people's names and how they're related. Birth and death years stay hidden unless I turn them on, and private notes are meant to stay hidden too.

broke:
  - The app also has a public list of what has been changed. When I edited someone's private notes, the edit showed up in that list, with the notes included.
  - The tree itself had been hiding those notes all along, but the list had a separate rule of its own. I found the problem by testing it, and now the tree and the list share one rule.

# Only for /projects/.
summary:
  audience: My family. They can look someone up, add or correct a name, and print the whole tree.
  broke: When I edited someone's private notes, the notes showed up in the app's public list of changes.
  links:
    - label: Code
      href: https://github.com/aakarshsingh/katari-vanshavali

changelog:
  - title: December 2026
    entries:
      - label: Fixed
        text: Private notes, which were showing up in [the public list of changes](https://github.com/aakarshsingh/katari-vanshavali/pull/6).
        source: https://github.com/aakarshsingh/katari-vanshavali/pull/6, and Aakarsh on 2026-12-26 for who found it
  - title: October 2026
    entries:
      - label: Fixed
        text: The Hindi spellings that Claude suggests when you type a name in English. They had [stopped working in June](https://github.com/aakarshsingh/katari-vanshavali/commit/09d3014), and the page only said that they were unavailable.
        source: https://github.com/aakarshsingh/katari-vanshavali/commit/09d3014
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
        text: A crash that stopped any of the names from being drawn, which left the tree blank.
        source: Vanshavali repo, 2026-06-02
      - label: Added
        text: The first version of the app.
        source: Vanshavali commits of 2026-06-01
---
