# Z-Prac for Chrome

**The score log is public.** The helper publishes only for the configured owner. Anyone else can review the code and run the tracker locally without installing the helper.

## Update on this Mac

Finish any active round. Open `chrome://extensions` in the Chrome profile you play in, turn on **Developer mode** and click the circular **Reload** button on the existing tracker. Accept the new permission to communicate with the Mac helper if Chrome asks. If Chrome disabled the extension after the update, enable it again. Confirm the name is **Z-Prac** and the version is **3.1.0**. Refresh any open Zetamac and tracker tabs.

Keep the existing extension installed. Removing it can erase its detailed local history. The extension ID stays the same through this upgrade.

[Chrome’s illustrated guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#reload) shows the reload control.

## First install on a new Mac

1. This personal build uses the GitHub CLI at `/opt/homebrew/bin/gh` and `/usr/bin/python3`. The helper requires the GitHub CLI account that owns `Bhavya2025/z-prac`.
2. Extract the project if needed. Run `mac/install.command` once to register the helper for this Chrome extension. The helper only runs when Chrome requests a backup.
3. Open `chrome://extensions`, enable **Developer mode**, select **Load unpacked** and choose the **extension** folder containing `manifest.json`. Keep that folder in place.
4. Pin **Z-Prac** in the Chrome toolbar. Refresh any existing [Zetamac](https://arithmetic.zetamac.com/) tabs before playing.

## Public daily scores

On first activation, the owner’s Mac helper publishes existing timed scores to the [public GitHub score log](scores/). After that it groups new scores into one commit at local midnight. If Chrome is closed or your Mac is asleep, the pending batch runs when Chrome is available again. The popup shows the queue, next backup or last successful backup.

Only the local day, score, duration, enabled operations and a random round ID go to GitHub. Guesses, exact question times, detailed settings, goals and redo attempts stay in this profile. Anyone can read or copy the published scores and their commit history.

If the network or login fails, queued scores remain in Chrome. Z-Prac retries in an hour. You can also use **Retry** in the popup. If the helper is missing, run `mac/install.command` again. If the repository has been renamed, made private or archived, the helper stops before writing. Backups do not restore individual questions or sync Chrome profiles.

## After playing

- Let the timer reach zero. The extension saves the displayed score, settings and questions. Closing or reloading a game early discards the unfinished round.
- If you leave the timer running and score 0–9, Z-Prac checks your earlier timed games with the same settings. An average strictly above 20 marks the round as interrupted. A score of 10 still counts, as does a 9 when the previous average is exactly 20. The first game with each setup always counts.
- This rule also checks existing games in chronological order. Redos and interrupted games never affect the next average. Interrupted games stay in local storage for review and are removed from normal history, analytics and pending GitHub uploads.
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
