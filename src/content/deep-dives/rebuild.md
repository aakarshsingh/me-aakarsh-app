---
# All the words are up here. Links are written as [words](address). `source` says where
# a fact comes from. It isn't shown on the page, but this file is public.
order: 3
title: How rebuilding a project shaped my AI philosophy
description: How I let a coding agent start too soon, restarted from scratch, and what that taught me about using AI.
when: Work, 2025
story:
  # Under its title on the home page.
  short: The second time, I worked on the design before a coding agent wrote the code.
  text: In 2025, I let Cline, a coding agent in VS Code, write the code for a Java project before I understood the design. The data model became so complicated that I couldn't fix it by hand, so I restarted it from scratch with the same agent, but this time I worked on the design first, and it went live as planned. I still work that way with coding agents.
  source: The three entries about it in changelog.yaml, under 2025, the planning skill in skills.yaml, and Aakarsh on 2026-12-30 for restarting it

parts:
  - heading: What went wrong
    paragraphs:
      - A data model describes the information that a program works with. The ones for the business were complicated to begin with. A web API often has data models of its own too, for what it sends and receives. They're called DTOs, which is short for data transfer objects.
      - I gave the agent too little guidance, and the DTOs it made were even more complicated. They were also disconnected from the data models of the business.
    source: Aakarsh on 2026-12-29
  - heading: What I did differently
    paragraphs:
      - Before the agent wrote any code, I thought about an easier way to represent the DTOs, and I built a flat structure for them by hand. I also worked out how the flat DTOs would work with the APIs.
      - Then I put all of that into the plan for the agent. It still wrote the rest of the code, but I had much more control over it.
    source: Aakarsh on 2026-12-29, and the entry in changelog.yaml, under 2025
  - heading: One decision
    paragraphs:
      - The main decision was to make the DTOs flat, so that they had fewer layers and were simpler. I also kept the details of the business data models out of the API.
    source: Aakarsh on 2026-12-29
  - heading: My AI philosophy
    paragraphs:
      - I learned that you can't rush into development and expect some magic to happen. The first time, I was excited to try a new tool, so I dived too deep into the implementation without thinking enough about the design. I used to spend more of my time writing code. Now I spend more of it on the design before that, and on testing afterwards.
      - Going faster only helps if I still understand the code and still own it. A coding agent types most of it now, but I try to break it, and then other people test it thoroughly too. I'm as responsible for it as if I'd typed it myself.
      - I wrote this way of working down as [Architect-Typist](/projects/architect-typist/), a set of instructions for AI coding tools. My [slides](/talks/architect-typist/) walk through it.
    source: The last slide in slides.yaml, the planning skill in skills.yaml, how changes get made in site.yaml, Architect-Typist's README, and Aakarsh on 2026-12-29 for the title
---
