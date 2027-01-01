# Z-Prac for Chrome

**The score log is public.** The helper publishes only for the configured owner. Anyone else can review the code and run the tracker locally without installing the helper.

## Update on this Mac

Finish any active round. If you’re installing this update from a download, replace the files in the existing extension folder and run the new `mac/install.command` to update the score helper. An older helper cannot process exclusions.

Open `chrome://extensions` in the Chrome profile you play in, turn on **Developer mode** and click the circular **Reload** button on the existing tracker. Confirm **Z-Prac 4.0.0**. Refresh any open Zetamac and tracker tabs. Version 4 uses the same Chrome permissions as 3.2.

Keep the existing extension installed. Removing it can erase its detailed local history. The extension ID stays the same through this upgrade.

[Chrome’s illustrated guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#reload) shows the reload control.

## First install on a new Mac

1. This personal build uses the GitHub CLI at `/opt/homebrew/bin/gh` and `/usr/bin/python3`. The helper requires the GitHub CLI account that owns `Bhavya2025/z-prac`.
2. Extract the project if needed. Run `mac/install.command` once to register the helper for this Chrome extension. The helper only runs when Chrome requests a backup.
3. Open `chrome://extensions`, enable **Developer mode**, select **Load unpacked** and choose the **extension** folder containing `manifest.json`. Keep that folder in place.
4. Pin **Z-Prac** in the Chrome toolbar. Refresh any existing [Zetamac](https://arithmetic.zetamac.com/) tabs before playing.

## Public daily scores

On first activation, the owner’s Mac helper publishes existing counted timed scores to the [public GitHub score log](scores/). After that it groups changes into one commit at local midnight. If Chrome is closed or your Mac is asleep, the pending batch runs when Chrome is available again. The popup shows the queue, next backup or last successful backup.

Only the local day, score, timer length, enabled operations and a random round ID go to GitHub. Guesses, exact question times, detailed settings, goals, active minutes and redo attempts stay in this profile. Anyone can read or copy the published scores and their commit history.

If the network or login fails, queued scores remain in Chrome. Z-Prac retries in an hour. You can also use **Retry** in the popup. If the helper is missing, run `mac/install.command` again. If the repository has been renamed, made private or archived, the helper stops before writing. Backups do not restore individual questions or sync Chrome profiles.

## Daily training

Open **Z-Prac → Today’s practice**. The ring starts with a 40-minute goal including active redos. **Edit goal** changes the minutes or switches the goal to timed play only. **120s focus** is the two-minute portion of timed play. It never adds time twice. Select a weekday or pick an earlier date to inspect it.

Use **Session pace** to compare groups of three, then **Practice patterns → Next day** to check how your next opening scores changed after shorter and longer days. Look for repeated patterns. The [training guide](TRAINING.md) explains the sample sizes, training ideas and limits.

If you were interrupted, choose **Exclude round** on the game result or in **Round review**. For past rounds use **Training → Practice log → All rounds**, check the date and time, and choose **Exclude**. Stats, drills and time update immediately. Use **Undo** or go to **Excluded → Restore** later. Answers stay available in the excluded round.

The next daily sync removes the matching timed score from the current public CSV. Restoring a score queues it for the next sync. Previously published commits remain visible. Redos only affect local data. Scores below 20 always stay outside the counted log.

## After playing

- Let the timer reach zero. The extension saves the displayed score, settings and questions. Closing or reloading a game early discards the unfinished round.
- The minimum score is 20 for every timed game, including the first one. Your average, timer, operations and number ranges do not affect the cutoff.
- On reload, Z-Prac removes scores of 0–19 from existing history, graphs and pending GitHub uploads. You can still review an excluded round locally from the result screen and redo any mistakes.
- Click **Review round** on the result screen. Select a bar, or focus the chart and use the arrow keys. Open **Mistakes** to see your entries and the correct answers. The last unfinished question is separate from average solve time.
- **Redo mistakes** shuffles the questions you changed or got wrong. Enter the right answer to continue. Each completed redo saves separately. Try again on any that still need work.
- Open the toolbar icon for your latest timed result and **History**. The score trend compares the same timer, operations and number ranges. The best 10-round average uses consecutive matching timed rounds. Redos do not count toward records.

## Using the graphs

- **Progress** lets you compare score, average solve time, first-try rate and mistakes for matching settings. Choose the last 10, 30 or 100 rounds, the last 7 or 30 calendar days, or all rounds. The page updates when you finish a game in another tab.
- Hover over the line, click to keep a round selected or use the arrow keys. **View round** opens the original questions and guesses. Green shows a rolling average of that round and the nine preceding matching rounds, including earlier games outside the visible range. **Best 10 avg.** on this page only uses groups entirely inside your selection.
- **Score goal** starts at 60 solves in two minutes, scaled to other timers. Edit it separately for each setup. **Round pace** shows your cumulative score every second against that goal. Click a point, then choose **View #** to inspect the question you were working on at that second.
- **First try** is the share of measured solves without a wrong entry or edit. The **Mistakes** graph counts questions to revisit, once per question. An unfinished wrong guess can appear here. Solve time excludes the unfinished question. Missing solve data creates a gap in the time and first-try graphs.
- **Where time went** averages time to the first digit, further typing and time spent after the first wrong entry or edit. **Longest corrections** lists up to ten distinct equations with the longest recorded correction times. Choose an operation, open a date to inspect the original answer or use **Redo** to practice the list in random order.

## How recording works

Zetamac accepts the right answer automatically. Z-Prac observes only the numeric answer field during active play. It keeps the number before a deletion or replacement, including repeated guesses and leading zeros. Holding Backspace counts as one change. Editing a correct prefix is marked as an edit. A correct prefix at timeout alone does not trigger a redo. Times are measured in the browser. Background tabs may delay updates.
