---
name: Architect-Typist
description: A set of instructions for AI coding tools, based on the way I work. This page covers who it's for, one decision behind it, one thing that broke, and how it has changed.

intro:
  - Architect-Typist is a set of instructions for AI coding tools, based on the way I work. I'm the architect, who makes the decisions, and the coding agent is the typist, which writes the code. There's a separate set for each part of a job, such as working out what's needed, planning it, building it and checking the result. All of them are [on GitHub](https://github.com/aakarshsingh/architect-typist).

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
  caption: This is the order I work in. The coding agent is told not to start building until I've approved the plan.

audience:
  - It's for me, first of all. It follows the way I would have worked without a coding agent, which is to work out what's needed, design it, break it into steps, and only then build it.
  - It's also for anyone else who wants to make the decisions themselves and have a coding agent do the typing.

decision:
  - The coding agent isn't allowed to start building anything until I've approved the plan.
  - The instructions always asked for my approval, but until October nothing made the agent check that it actually had it, so it could have started building from a draft. Now it looks for the word "Approved" in the plan, and it stops if the word isn't there. The agent is told to write that word only after I've said yes. That's an instruction and not a lock, so I test that it stops when a plan is only a draft.

broke:
  - After a small job, the agent writes a short report. In December, one of the three models I test with wrote that the tests hadn't run, but it put that under a heading that said READY.
  - I had just changed my instructions for the report, and READY was the only heading in them. Now the agent can say BLOCKED instead, and it's told to say READY only when every planned check ran and passed. The repo's own tests caught this before I released it.

# Only for /projects/.
summary:
  audience: Me, first of all, and anyone else who wants to make the decisions and have a coding agent do the typing.
  broke: The agent reported that the tests hadn't run, but put that under a heading that said READY.
  links:
    - label: Walkthrough
      href: https://github.com/aakarshsingh/architect-typist/blob/main/docs/tech-talk/README.md
    - label: Code
      href: https://github.com/aakarshsingh/architect-typist

changelog:
  - title: December 2026
    entries:
      - label: Added
        text: A way for me to approve [several steps at once](https://github.com/aakarshsingh/architect-typist/pull/3), instead of one at a time. It still stops whenever it needs me.
        source: https://github.com/aakarshsingh/architect-typist/pull/3
      - label: Fixed
        text: The report that said READY even though [a check hadn't run](https://github.com/aakarshsingh/architect-typist/pull/2).
        source: https://github.com/aakarshsingh/architect-typist/pull/2, and .state/maintain/2026-12-22-v8-wave2-trust/03-run-log.md in that repo
      - label: Changed
        text: The wording of the instructions, so that they aren't tied to [one model or one tool](https://github.com/aakarshsingh/architect-typist/pull/1).
        source: https://github.com/aakarshsingh/architect-typist/pull/1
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
        text: A gap that let the agent start building from a plan that I hadn't approved.
        source: Architect-Typist commit 21af7d8, version 4, 2026-10-28, and .state/maintain/2026-10-28-v4-audit/01-intake.md in that repo
  - title: March 2026
    entries:
      - label: Added
        text: The first version of the instructions.
        source: Architect-Typist commit 7709edd, version 1, 2026-03-26
---
