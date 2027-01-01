# Z-Prac

A personal Chrome extension for [Zetamac](https://arithmetic.zetamac.com/). Play as usual. Open **Training** for daily minutes, session pace and a short drill based on your own questions. **Progress** compares scores over time and **Round review** shows individual attempts.

[Public score log](scores/) · [Setup and usage](SETUP.md) · [Training guide and research](TRAINING.md) · [Extension](extension/)

## Practice

- Track every timed round, its settings and how long each question took.
- Set a daily goal and see timed play, two-minute practice and redo time separately. Older rounds contribute estimated minutes.
- Check for a slowdown after six matching rounds. Compare session patterns with your opening scores the next day.
- Exclude a distracted round from the result screen, practice log or review. Restore it anytime under **Training → Practice log → Excluded**.
- See the exact numeric guesses you changed. Redo missed questions in a shuffled, untimed drill.
- Compare matching rounds by score, solve time, first-try rate and mistakes. The green line shows a three-round median in Training and a ten-round average in Progress.
- Set a target, then pick a second on the pace graph to inspect the question you were solving.
- Only scores of 20 or more count toward history, stats and the public log. You can still review a lower score and redo mistakes from the result screen.

## Public daily score log

This is Bhavya2025’s public practice log. The first upload includes counted timed scores from the owner’s Chrome profile. New scores, exclusions and restorations are grouped into one update at local midnight. If Chrome is closed, the next launch catches up. An unchanged log creates no commit. Excluding a published score removes its row from the current CSV on the next sync. Earlier commits remain public.

Each [monthly CSV](scores/) contains the local date, score, timer, operations and a random round ID that prevents duplicates. **Exact guesses, equations, question timings, number ranges, goals, redos and time away stay in Chrome.** This is a one-way score log. It cannot restore the detailed practice history.

The Mac helper uses the current GitHub CLI login. Only the configured owner can publish to this log. The helper checks the account, repository ID, public visibility and branch before writing. There is no GitHub token in the extension.

## Tests

Run from the project root. Tests use simulated score data and never commit it.

```sh
node --test tests/*.test.mjs
/usr/bin/python3 -m unittest discover -s tests
```
