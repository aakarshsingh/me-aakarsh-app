---
# All the words are up here. Links are written as [words](address). `source` says where
# a fact comes from. It isn't shown on the page, but this file is public.
order: 3
title: How rebuilding a project shaped my AI philosophy
description: How I let a coding agent start too soon, restarted from scratch, and what that taught me about using AI.
when: Work, 2025
story:
  # Under its title on the home page.
  short: I let a coding agent start too soon, and had to restart from scratch.
  text: In 2025, I let Cline, a coding agent in VS Code, write the code for a Java project before I understood the design. The data model became so complicated that I couldn't fix it by hand, so I restarted it from scratch with the same agent. This time I worked on the design first, and it went live as planned.
  source: The three entries about it in changelog.yaml, under 2025, the planning skill in skills.yaml, and Aakarsh on 2026-12-30 for restarting it, and Aakarsh on 2026-12-30 for the wording

parts:
  - heading: What went wrong
    paragraphs:
      - I gave the agent too little guidance, and the DTOs it made were over-designed. They had too many layers, and they were disconnected from the data models of the business. It didn't make sense for an object like that to go out over the web.
      - I also drew this project as the first of three [floor plans](/blueprint/), with all of its doors open.
    source: Aakarsh on 2026-12-29, and Aakarsh on 2026-12-30 for the wording
  - heading: What I did differently
    paragraphs:
      - Before the agent wrote any code, I built a flat version of the DTOs by hand, and worked out how it would work with the APIs. That was easier for us to manage in our code, and easier for the people on the other side to understand. I also kept the details of the business data models out of the API.
      - Then I put all of that into the plan for the agent. It still wrote the rest of the code, but I had much more control over it.
    source: Aakarsh on 2026-12-29, and the entry in changelog.yaml, under 2025, and Aakarsh on 2026-12-30 for the wording
  - heading: My AI philosophy
    paragraphs:
      - You cannot just rush into the development and then just think that some magic will happen. The first time, I was excited to try a new tool, so I dived too deep into the implementation without thinking enough about the design.
      - Everyone is telling you to be faster, and to leave agents running all night. I want to be more intentional and more pragmatic than that. Going faster only helps if I have a coherent understanding of the system, and confidence that it works as intended.
      - When an agent is done, the first thing I want to see is how I can verify it. That could be integration tests, manual testing, or just playing around with it and trying to break it. Then I come to my own decision that it's truly done. Other people test it thoroughly too, and I'm as responsible for it as if I'd typed it myself.
      - I wrote this way of working down as [Architect-Typist](/projects/architect-typist/). My [slides](/talks/architect-typist/) walk through it.
    source: The last slide in slides.yaml, the planning skill in skills.yaml, how changes get made in site.yaml, Architect-Typist's README, and Aakarsh on 2026-12-29 for the title, and Aakarsh on 2026-12-30 for the wording
---
