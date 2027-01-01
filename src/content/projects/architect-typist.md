---
name: Architect-Typist
description: A set of instructions for AI coding tools, based on the way I work.

intro:
  - Architect-Typist is a set of instructions for AI coding tools, based on the way I work. I'm the architect, who makes the decisions, and the coding agent is the typist, which writes the code. There are separate instructions for each part of a job, such as working out what's needed, designing it, planning it, building it and checking the result. All of them are [on GitHub](https://github.com/aakarshsingh/architect-typist).
  - It isn't tied to one tool or one model, so you can install it in whichever coding agent you use. There are plugins for Claude Code, Antigravity and Codex. For anything else, the instructions are plain text files that you can load yourself.
  - There are also [slides](/talks/architect-typist/) that show how the work goes, with my bill splitter as the example. My [floor plans](/blueprint/) show how I think about what an agent may touch.

picture:
  # Drawn by Drawing.astro, on this page, the home page and /projects/.
  drawing:
    alt: "Five steps in a row: what's needed, design, plan, build and check. The first three are ticked, because I craft and lock these first. Then the coding agent does the typing. The check is shared, because that's when I try to break it."
    mine:
      note: I craft and lock these first
      steps: [What's needed, Design, Plan]
    after:
      note: then the agent does the typing
      steps: [Build]
    # Mine and the agent's.
    shared:
      note: then I try to break it
      steps: [Check]
    source: 'Aakarsh on 2026-12-27 for the first note and the shared check, "How I work" in site.yaml, and this page'
  caption: This is the order I work in. The coding agent asks questions and makes suggestions in the first three steps, and I decide what we build.

audience:
  - I wrote it for myself first, following the way I already worked without a coding agent. I'd work out what's needed, design it, break it into steps and then build it.
  - Anyone else who likes to work that way can use it too.

decision:
  - The coding agent is told to wait until the plan is finished, because I once let one start too soon and had to restart from scratch. The plan says at the top whether it's still a draft, and the agent is told to stop if it is.

broke:
  - In December, one of the models I test with reported that the tests hadn't run, but it put that under a heading that said READY. My new instructions gave it no other heading to use, so I added BLOCKED as well.

# Only for /projects/.
summary:
  audience: Me, first of all, and anyone else who wants to make the decisions and have a coding agent do the typing.
  broke: While I was trying out new instructions, the agent reported that the tests hadn't run, but put that under a heading that said READY.
  links:
    - label: Slides
      href: /talks/architect-typist/
    - label: Code
      href: https://github.com/aakarshsingh/architect-typist

changelog:
  - title: December 2026
    entries:
      - label: Added
        text: A plugin for Codex, alongside the ones for Claude Code and Antigravity.
        source: https://github.com/aakarshsingh/architect-typist/pull/5
      - label: Added
        text: A way to run [several steps in a row](https://github.com/aakarshsingh/architect-typist/pull/3), so that I don't have to start each one myself. It still stops whenever it needs me.
        source: https://github.com/aakarshsingh/architect-typist/pull/3
      - label: Fixed
        text: The report that said READY even though [a check hadn't run](https://github.com/aakarshsingh/architect-typist/pull/2).
        source: https://github.com/aakarshsingh/architect-typist/pull/2, and .state/maintain/2026-12-22-v8-wave2-trust/03-run-log.md in that repo
      - label: Changed
        text: The wording of the instructions, so that they aren't tied to [one model or one tool](https://github.com/aakarshsingh/architect-typist/pull/1).
        source: https://github.com/aakarshsingh/architect-typist/pull/1
      - label: Added
        text: A plugin for Antigravity, so it works outside Claude Code too.
        source: Architect-Typist commit bed5d5d, version 6.0.1, 2026-12-15
  - title: November 2026
    entries:
      - label: Added
        text: A plugin for Claude Code. Before that, the instructions were installed by a script that copied the files into place.
        source: Architect-Typist commit 2f5cb11, version 6, 2026-11-13
      - label: Added
        text: Three sets of instructions that make the agent question me, to test my ideas and check that I understand the work.
        source: Architect-Typist commit 0809c60, version 5, 2026-11-05
  - title: October 2026
    entries:
      - label: Fixed
        text: A gap that could have let the agent start building from a plan that was still a draft.
        source: Architect-Typist commit 21af7d8, version 4, 2026-10-28, and .state/maintain/2026-10-28-v4-audit/01-intake.md in that repo
  - title: March 2026
    entries:
      - label: Added
        text: The first version of the instructions.
        source: Architect-Typist commit 7709edd, version 1, 2026-03-26
---
