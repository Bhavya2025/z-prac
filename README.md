# Z-Prac

A personal Chrome extension for [Zetamac](https://arithmetic.zetamac.com/). Play as usual. Open **Review round** to inspect your answers or **Progress** to compare scores over time.

[Score log](scores/) · [Setup and usage](SETUP.md) · [Extension](extension/)

## Practice

- Track every timed round, its settings and how long each question took.
- See the exact numeric guesses you changed. Redo missed questions in a shuffled, untimed drill.
- Compare matching rounds by score, solve time, first-try rate and mistakes. The green line shows a rolling ten-round average.
- Set a target, then pick a second on the pace graph to inspect the question you were solving.

## Daily score log

The first backup includes the timed scores already in this Chrome profile. New scores are batched at local midnight. If Chrome is closed, the next launch catches up. No new scores means no commit.

Each [monthly CSV](scores/) contains the local date, score, timer, operations and a random round ID that prevents duplicates. **Exact guesses, equations, question timings, number ranges, goals and redos stay in Chrome.** This is a one-way score log. It cannot restore the detailed practice history.

The Mac helper uses the current GitHub CLI login and checks the account and private repository before writing. There is no GitHub token in the extension.

## Tests

Run from the project root. Tests use simulated score data and never commit it.

```sh
node --test tests/*.test.mjs
/usr/bin/python3 -m unittest discover -s tests
```
