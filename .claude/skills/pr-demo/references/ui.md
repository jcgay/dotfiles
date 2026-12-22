# Capture a UI change

Record the browser with `playwright-cli` (see the `playwright-cli` skill for
its commands). Load that skill before the first command.

```bash
playwright-cli -s=pr-demo open <app URL from the ## Demo section>
playwright-cli -s=pr-demo video-start <capture dir>/pr-<N>.webm --cursor --size 1280x720
# the scenario steps: goto, fill, click, wait for what the PR changes
playwright-cli -s=pr-demo video-stop
playwright-cli -s=pr-demo close
```

- Always `-s=pr-demo`: the default session may be a browser the user opened.
- Run it from the capture dir: it writes snapshots to `.playwright-cli/` in
  the current directory.
- The file name goes to `video-start`. `video-stop` takes no argument.
- `--cursor` shows where each click lands. Keep it: the reviewer follows the
  pointer.
- Before `video-start`, log in and reach the first page of the scenario:
  the video starts where the change starts.
- Aim for less than 60 seconds. Pause about 2 seconds on the result the PR
  changes, so the reviewer can read it.
- A page that refreshes itself (polling, `setInterval`) can undo what a
  step shows, such as an expanded row. Look for a timer in the page's code,
  then run the step's action right after a refresh, in one `run-code`:
  `await page.waitForResponse(r => r.url().endsWith('<polled path>')); await page.click('<selector>')`.
- `--compare`: record the same steps on the base app into
  `<capture dir>/pr-<N>-base.webm`, then on the PR app.
- Check each file: `ffprobe -v error -show_entries format=duration -of csv=p=0 <file>`
  prints a duration. Watch for an error page in a final
  `playwright-cli -s=pr-demo screenshot --filename <capture dir>/final.png`: if the
  app shows an error, see the guardrail.

GitHub accepts `.webm` as it is. Do not convert it.

Besides the video, take a screenshot of each moment the PR changes, with
`--compare` the same moment on both apps:
`playwright-cli -s=pr-demo screenshot --filename <capture dir>/<moment>.png`
(`<moment>-base.png` for the base). A reviewer reads a still at a glance,
where a video has to be played.

- Open each screenshot and check that it shows what it is for: the field
  the scenario filled in and the message that answers it, in the same
  image. One of them off screen: scroll it into view, or make the window
  taller (`resize 1280 1100`), and take it again.

Capture block for the comment: a table of the screenshots, one row per
moment with a one-line caption (with `--compare`, one column for the base
and one for the PR). Put it right after **Scenario**, before the 📹 block:
the stills come first.
