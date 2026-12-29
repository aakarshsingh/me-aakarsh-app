---
# All the words are up here. Links are written as [words](address). `source` says where
# a fact comes from. It isn't shown on the page, but this file is public.
order: 1
title: How we upgraded 100+ services to Java 17
description: How we moved 100+ services from Java 8 to Java 17.
when: Work, 2025
story:
  # Under its title on the home page.
  short: It cleared about half of the known security issues.
  text: In 2025, we moved 100+ services from Java 8 to Java 17. Maintenance was getting really hard. Security findings kept increasing, the fixes only came for the latest versions, and the older Java and Spring Boot 2 limited a lot of our technical decisions. I worked out a lot of the strategy and did a lot of the upgrading too. The upgrade cleared about half of the known security issues.
  source: The upgrade in changelog.yaml, under 2025, and Aakarsh on 2026-12-29, and Aakarsh on 2026-12-30 for the wording

drawing:
  kind: lanes
  alt: Three lanes between Java 8 and Java 17. In the first, 100+ services move from Java 8 to Java 17. In the second, the client software stays on Java 8. The third is a hybrid, for the frameworks that both sides need. They are built with Java 17, and run on Java 17 and Java 8.
  before: Java 8
  after: Java 17
  move: { name: Move, detail: 100+ services }
  stay: { name: Stay, detail: The client software }
  hybrid: { name: Hybrid, detail: Frameworks for both sides, built: "built here, runs here", runs: runs here }
  source: Aakarsh on 2026-12-29

parts:
  - heading: What had to change
    paragraphs:
      - Java 8 came out in 2014, and 100+ of our services were still on it. We were also moving to Spring Boot 3, and that needs Java 17 or newer.
      - Spring Boot 3 also meant using new names. Many of the standard packages that Java services use had been renamed from javax to jakarta, and code that looks for one name doesn't recognise the other.
    source: The upgrade in changelog.yaml, Oracle's dates for Java, and the release notes of Spring Boot 3.0 and Jakarta EE 9, and Aakarsh on 2026-12-30 for the wording
  - heading: How we planned it
    paragraphs:
      - We started with a few small proofs of concept, and then I came up with three lanes. Services in the first lane moved to Java 17. The second was for client software, which mostly ran on computers that we don't control, so it stayed on Java 8. The third was a hybrid, only for the frameworks that were needed on both sides.
      - We shared that plan as a template with everyone, and a lot of the work was done together. Most of our server-side code moved to Java 17 cleanly.
    source: Aakarsh on 2026-12-29
  - heading: One decision
    paragraphs:
      - Some of our frameworks were used by the services on Java 17 and by the client software on Java 8. My idea was to build those with Java 17, but compile them so that they would still run on Java 8. Their code couldn't rely on newer Java features, and it couldn't use Spring Boot 3, which doesn't run on Java 8.
    source: Aakarsh on 2026-12-28 and 2026-12-29, and Spring Boot 3.0's release notes
  - heading: What went wrong
    paragraphs:
      - The old and new names clashed. In Java, @PostConstruct and @PreDestroy mark code that should run just after an object is set up, or just before it's removed. Both of them had moved from javax to jakarta too, and some libraries still used the old names while others used the new ones.
      - While testing, we found some problems during startup and shutdown because of that. We fixed them with a custom loader that handled both.
    source: Aakarsh on 2026-12-29
  - heading: How it turned out
    paragraphs:
      - Going from Java 8 to 17, and from Spring Boot 2 to 3, was the hard jump. All of the services are already on Spring Boot 4, and Java 25 is planned.
    source: Aakarsh on 2026-12-29, and Aakarsh on 2026-12-30 for the wording
---
