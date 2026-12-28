---
name: Bill splitter
description: A web app that splits a restaurant bill by what each person had. This page covers who it's for, one decision behind it, one thing that broke, and how it has changed.

intro:
  - This is a web app that splits a restaurant bill by what each person had. I take a photo of the bill and Claude reads it. Once I've filled in who had what, the app works out each person's share with the right tax. The code is [on GitHub](https://github.com/aakarshsingh/bill-splitter).
  - The live version asks for a password, because Claude reads the bills on my account.

picture:
  src: ../../assets/projects/bill-splitter.png
  phone: ../../assets/projects/bill-splitter-phone.png
  alt: A table with dishes down the side and four people across the top. Each box holds how many parts of a dish that person had, with their share of the price below it. Totals for each person run along the bottom.
  caption: This is the step where I fill in who had which dish. The bill and the names in it are made up.

audience:
  - It's for me, and for whoever I'm out to dinner with. I used to split bills in an Excel sheet, and I wouldn't have bothered to make an app for it without a coding agent.
  - It's built for Indian bills, where food and alcohol are taxed differently, and where there's often tax on the service charge too.

decision:
  - Claude reads the bill, and that's all it does. I check the dishes, prices and taxes that it found, and then I tap to fill in who had what. Someone who ate more of a dish can take a bigger share of it. The sums are then done by ordinary code.

broke:
  - In the first version, Claude also guessed who ate what. The app kept a record of what each person usually eats and drinks, and I could give it instructions in plain English.
  - I found that limiting, and I kept resetting its guesses, because it was faster to do it by hand. After seven months, I took that part out.

# Only for /projects/.
summary:
  audience: Me, and whoever I'm out to dinner with.
  broke: Claude used to guess who ate what. I kept resetting its guesses, so I took that part out.
  links:
    - label: Code
      href: https://github.com/aakarshsingh/bill-splitter

changelog:
  - title: December 2026
    entries:
      - label: Changed
        text: The Claude model that reads the bills, which is now [a newer one](https://github.com/aakarshsingh/bill-splitter/pull/9). I tested it on two real receipts, and both came out right.
        source: https://github.com/aakarshsingh/bill-splitter/pull/9
  - title: October 2026
    entries:
      - label: Removed
        text: Claude's guesses about who ate what, along with the saved preferences and old bills that went with them.
        source: Bill splitter repo, October 2026
      - label: Changed
        text: The way taxes are worked out. Food and alcohol now have their own rates, so a bill from Goa works as well as one from Bengaluru.
        source: Bill splitter repo, October 2026
      - label: Fixed
        text: The boxes for typing in prices, which were mangling the numbers that I typed.
        source: Bill splitter repo, October 2026
      - label: Fixed
        text: The photo of the bill, which was [covering part of the table](https://github.com/aakarshsingh/bill-splitter/pull/8) of dishes and prices.
        source: https://github.com/aakarshsingh/bill-splitter/pull/8
  - title: March 2026
    entries:
      - label: Added
        text: Discounts, which are shared out according to [how much each person owes](https://github.com/aakarshsingh/bill-splitter/pull/4).
        source: Bill splitter repo, March 2026, and https://github.com/aakarshsingh/bill-splitter/pull/4
      - label: Added
        text: The first version of the app.
        source: Bill splitter repo, March 2026
---
