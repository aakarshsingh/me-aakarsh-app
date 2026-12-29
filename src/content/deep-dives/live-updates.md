---
# All the words are up here. Links are written as [words](address). `source` says where
# a fact comes from. It isn't shown on the page, but this file is public.
order: 2
title: How we sent live updates between systems
description: How we sent live notifications to the software in patient rooms.
when: Work, 2019 to 2022
story:
  # Under its title on the home page.
  short: Live notifications for the software in patient rooms, which we had never done before.
  text: Our platform sends notifications to the software that shows information in patient rooms. Doing that live was brand new for us, so I built a reusable WebSocket framework for it, with RabbitMQ behind it. If the receiver doesn't acknowledge a message, it's sent again on the next connection, until it expires.
  source: Live updates in changelog.yaml, under 2019, and Aakarsh on 2026-12-28 and 2026-12-29

drawing:
  kind: system
  alt: The system. New notifications come in from outside. Inside our platform, RabbitMQ has queues, and each address in the WebSocket framework is tied to one or more of them. Address 1 has queues 1 and 2, and address 2 has queue 3. Outside our platform, a receiver connects to each address over a WebSocket. Messages go from the queues to the receivers, and acknowledgements come back the same way.
  origin: New notifications
  boundary: Our platform
  broker: RabbitMQ
  queue: Queue
  framework: WebSocket framework
  address: Address
  receiver: Receiver
  connection: WebSocket
  message: Message
  acknowledgement: Acknowledgement
  source: Aakarsh on 2026-12-29. The numbers of queues and addresses are only an example.

parts:
  - heading: What we needed
    paragraphs:
      - The software that needed these notifications was outside our own system, and it had to get each one straight away, so we needed a connection that stays open.
      - We also didn't want to repeat the same work for every new kind of notification. So I made it a framework that could be extended, using Java's own standard for WebSockets.
    source: Aakarsh on 2026-12-28 and 2026-12-29, and the WebSocket standard, RFC 6455, and Aakarsh on 2026-12-30 for the wording
  - heading: How it worked
    paragraphs:
      - Each address in our WebSocket API was tied to one or more named RabbitMQ queues, so a receiver couldn't subscribe to just anything.
      - It took us a while to figure out how the receivers should announce themselves, when two of them subscribe to the same events. We ended up with an identifier as a parameter in the connection itself. If you come back with the same identifier, you get the queue that has your messages waiting.
      - Once a receiver was connected, it got each new message as soon as it was published. One side would also send a ping and the other would answer with a pong, to check that the connection still worked.
    source: Aakarsh on 2026-12-29, RabbitMQ's documentation, and RFC 6455 for the ping and pong, and Aakarsh on 2026-12-30 for the wording
  - heading: Why WebSockets
    paragraphs:
      - The conversation had to go both ways, because the receivers had to acknowledge what they got. [Server-sent events](https://www.linkedin.com/pulse/building-real-time-applications-server-sent-events-aakarsh-singh/) are simpler, but they only go one way. We also knew WebSockets already, and the receivers could use a WebSocket client that already existed.
    source: Aakarsh on 2026-12-29, and the article
  - heading: One decision
    paragraphs:
      - A receiver didn't have to acknowledge a message straight away. Until it did, the framework sent the message again on every new connection. The framework didn't acknowledge the message to RabbitMQ until the receiver had acknowledged it.
      - Each message also had a time limit in RabbitMQ, which we could configure. If it still wasn't acknowledged by then, it expired and RabbitMQ removed it.
    drawing:
      alt: A sequence diagram. A message goes from RabbitMQ to the framework, and from there to the receiver. In a loop, while it isn't acknowledged and hasn't expired, the receiver connects again and the framework sends the same message again. If the receiver acknowledges it to the framework, the framework acknowledges it to RabbitMQ.
      broker: RabbitMQ
      framework: Framework
      receiver: Receiver
      message: Message
      loop: loop
      while: ["[not acknowledged,", "not expired]"]
      connect: New connection
      again: Same message
      optional: opt
      when: "[acknowledged]"
      acknowledge: Acknowledge
      source: Aakarsh on 2026-12-29
    source: Aakarsh on 2026-12-29
  - heading: What we added later
    paragraphs:
      - The first version had no filters. We added them to the WebSocket API in a later version, so that a receiver could choose which messages it got.
    source: Aakarsh on 2026-12-29
  - heading: How it turned out
    paragraphs:
      - With the framework in place, we could build a new WebSocket API quickly. All it needed was a definition of its queues and its address.
    source: Aakarsh on 2026-12-29
---
