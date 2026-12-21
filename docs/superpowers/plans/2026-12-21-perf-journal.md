# perf-journal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record the work Mac's stalls and Sophos load every 10 minutes while I am at it, and render a two-week HTML chart for the IT desk.

**Architecture:** One Python 3 script `~/.local/bin/perf-journal` with two subcommands. `collect`, run by a launchd job every 600 s, skips when idle, snapshots `top`, counts Sophos late authorizations, runs `stall-probe` for 60 s, and writes one run into SQLite. `report` reads the database and writes one self-contained HTML file with inline SVG charts.

**Tech Stack:** Python 3.9 stdlib only (`sqlite3`, `subprocess`, `statistics`, `argparse`), launchd, bash self-check.

**Spec:** `~/docs/superpowers/specs/2026-12-21-perf-journal-design.md`. One deviation: the whole script is Python (the spec had bash for `collect`); a single language and the `sqlite3` module beat bash plus a second file.

## Global Constraints

- Python 3.9 compatible (`/usr/bin/python3` on macOS is 3.9.6): no `match`, no `X | Y` types.
- Database: `$PERF_JOURNAL_DB`, default `~/.local/state/perf-journal/perf.db` (parent created on first run).
- Probe: `$PERF_JOURNAL_PROBE`, default `/Users/jcgay/.local/share/toolsmith/tools/bin/stall-probe`; run as `<probe> --duration 60 --dir source=/Volumes/sourcecode --dir home=$HOME/.cache --cpu-match sophos --out <tmp.tsv>`.
- External commands are called by bare name (`top`, `ioreg`, `log`, `sysctl`) so the test can fake them through `PATH`.
- Idle threshold: 300 s of `HIDIdleTime` (ns in `ioreg -c IOHIDSystem`). Idle: print `idle <N>s, skipped` and exit 0, touching nothing.
- The `top` snapshot is taken before the probe (the probe wakes XProtect and Spotlight).
- Late authorizations: `log show --last 10m --style compact --predicate 'eventMessage CONTAINS "AUTH_TIMEOUT" OR eventMessage CONTAINS "AUTH_EXPIRED"'`, lines containing `type:0`.
- Report text in French (its readers are the IT desk). Commit messages: Conventional Commits, `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, straight on yadm `master`.
- `Work` class only for the launchd job.

## Review Focus

- Probe fails or the volume `/Volumes/sourcecode` is missing: `collect` must exit non-zero without writing a half run (one transaction, written only after every step succeeded). Test in Task 1.
- A metric with no sample (e.g. `exec:source` absent): its row is simply not written, the report must not crash on a missing series. Test in Task 2.
- Gaps (nights, weekends, idle): the report must not draw lines across a gap over 30 min. Test in Task 2 (two runs 2 days apart → two separate polyline segments).
- Empty database or `--since` window with no run: `report` writes a page saying "Aucune mesure" and exits 0. Test in Task 2.
- Two `collect` at once (launchd catch-up on wake): SQLite `timeout=30` on connect, and `ts` primary key so a duplicate second is rejected rather than doubled. Covered by the schema; no test.

---

### Task 1: `perf-journal collect`

**Files:**
- Create: `~/.local/bin/perf-journal` (executable)
- Create: `~/.local/bin/perf-journal.test` (executable bash, silent on success, like `addition.test`)

**Interfaces:**
- Produces the schema later tasks read:
  - `runs(ts TEXT PRIMARY KEY, load1 REAL, load5 REAL, load15 REAL, idle_s REAL, late_auth INTEGER, sophos_cpu_avg REAL, sophos_cpu_max REAL, osquery_pids INTEGER)`; `ts` is local ISO `YYYY-MM-DDTHH:MM:SS`.
  - `metrics(ts TEXT, metric TEXT, n INTEGER, median REAL, p95 REAL, max REAL, over1s INTEGER, PRIMARY KEY(ts, metric))` for `exec`, `sleep`, `exec:source`, `exec:home`; values in ms.
  - `procs(ts TEXT, pid INTEGER, ppid INTEGER, command TEXT, cpu REAL)`: the 15 rows of `top`'s second sample.
- Probe TSV (from `stall-probe --out`): header `timestamp\tmetric\tvalue`; latency metrics as above; CPU rows `cpu:<name>[<pid>]` per Sophos process and `cpu:total`, in % (100 = one core).
- Sophos CPU avg/max = mean/max of `cpu:total`. `osquery_pids` = distinct `cpu:SophosOSQuery[` names (the `.ext` excluded): more than 2 means it restarted.
- `top` call: `top -l 2 -s 3 -o cpu -n 15 -stats pid,ppid,command,cpu`; parse the rows after the second header line `PID`.
- Load: `sysctl -n vm.loadavg` → `{ 4.23 4.72 4.96 }`.

- [ ] **Step 1: Write the failing test** in `perf-journal.test`: a temp dir with fakes `top`, `ioreg`, `log`, `sysctl` on `PATH` and a fake probe in `PERF_JOURNAL_PROBE` that writes a fixed TSV (3 rounds: exec 3, 5, 1200 ms; exec:source 280, 290, 300; sleep 6; `cpu:total` 100, 200, 300; `cpu:SophosOSQuery[1]`, `[2]`, `[3]`). Assertions:
  - idle fake (`HIDIdleTime` 600e9): `perf-journal collect` prints `idle 600s, skipped`, exits 0, no db file.
  - active fake (1e9): exits 0; `sqlite3 "$db" 'select load1, late_auth, sophos_cpu_avg, sophos_cpu_max, osquery_pids from runs'` = `4.23|2|200.0|300.0|3` (fake `log` prints 2 `type:0` lines and 1 `type:1`).
  - `select median, max, over1s from metrics where metric='exec'` = `5.0|1200.0|1`.
  - `select count(*) from procs` = `15`, and the first row's command is the fake's first command of the second sample.
  - fake probe exiting 1: `collect` exits non-zero and `select count(*) from runs` is unchanged.
- [ ] **Step 2: Run** `bash ~/.local/bin/perf-journal.test`. Expected: FAIL (`perf-journal` missing).
- [ ] **Step 3: Implement** `collect()` in `~/.local/bin/perf-journal`: `argparse` subcommands `collect` and `report`; helpers `idle_seconds() -> float`, `load() -> tuple`, `top_snapshot() -> list`, `late_auth() -> int`, `probe() -> list of (metric, value)`, then one `with conn:` transaction. p95 by nearest rank on sorted values; `statistics.median` for the median.
- [ ] **Step 4: Run** the test. Expected: silent, exit 0.
- [ ] **Step 5: Commit** `feat(perf-journal): record stalls and Sophos load every run`.

### Task 2: `perf-journal report`

**Files:**
- Modify: `~/.local/bin/perf-journal`
- Modify: `~/.local/bin/perf-journal.test`

**Interfaces:**
- Consumes: the Task 1 schema.
- Produces: `perf-journal report [--since 14d] [--out FILE]`; `--since` takes `Nd`; default out `~/Downloads/perf-journal-<YYYY-MM-DD>.html`; prints the path.

Page content (French, read the `dataviz` skill before drawing):
1. Header numbers over the window: hours measured (runs × 10 min), Sophos average in cores and as % of the 12 cores, share of runs with a launch over 1 s, late authorizations total, runs where SophosOSQuery restarted (`osquery_pids > 2`).
2. Chart "Cœurs pris par Sophos": `sophos_cpu_avg/100` per run, `sophos_cpu_max/100` as a lighter series.
3. Chart "Pire lancement de programme (ms)": `max` of `exec` per run, with a 1 s reference line, on the same time axis as chart 2 so the two read together.
4. Chart "Surcoût sur un nouveau script": per day, median of `exec`, `exec:source`, `exec:home` medians, as grouped bars; caption says `/Volumes/sourcecode` is excluded from scanning.
5. Section "Autres pistes": table of the 10 commands outside Sophos (`command NOT LIKE '%ophos%'`) with the highest mean `cpu` across snapshots, with how many snapshots they appear in.
- Time series break into a new segment when two runs are more than 30 min apart.
- Inline SVG and CSS only: no script, no external URL.

- [ ] **Step 1: Write the failing tests:** seed the db with two runs 2 days apart and one run without `exec:source`; `report --since 14d --out $tmp/r.html` exits 0; the file contains `<svg`, `Cœurs pris par Sophos`, `Autres pistes`, no `http`; the Sophos chart holds 2 `<polyline` (gap split); an empty db gives a page with `Aucune mesure`, exit 0.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement** `report()`: queries per section, a small `svg_line(series, ...) -> str` and `svg_bars(...) -> str`.
- [ ] **Step 4: Run** the test, then render once against the real db (after Task 3 has some runs, or a copy of the test db) and open it in a browser to check it reads well.
- [ ] **Step 5: Commit** `feat(perf-journal): render a two-week HTML report`.

### Task 3: launchd job, bootstrap, CI and docs

**Files:**
- Create: `~/Library/LaunchAgents/fr.jcgay.perf-journal.plist##class.Work` (pattern of `fr.jcgay.wt-prune.plist`: `ProgramArguments` `/Users/jcgay/.local/bin/perf-journal collect`, `StartInterval` 600, `PATH` `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin`, log `~/Library/Logs/perf-journal.log` for both streams)
- Modify: `~/.config/yadm/bootstrap` (Work block next to `jira-merged`: bootout then bootstrap)
- Modify: `~/.github/workflows/test.yml` and the test loop in `~/.config/CLAUDE.md` (add `.local/bin/perf-journal.test`)
- Modify: `~/.config/CLAUDE.md` "Where things live": one sentence on `perf-journal` (what, when, db path, `report`, how to stop: `launchctl bootout gui/$(id -u)/fr.jcgay.perf-journal`)
- Check: `.gitignore` ignores the rendered `fr.jcgay.perf-journal.plist` like the other `##class.Work` plists; add it if the rule is per file.

- [ ] **Step 1:** Write the plist, run `yadm alt`, `plutil -lint` the rendered file. Expected: `OK`.
- [ ] **Step 2:** `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/fr.jcgay.perf-journal.plist`, then `launchctl kickstart gui/$(id -u)/fr.jcgay.perf-journal` while active. Expected after ~70 s: `launchd-status perf-journal` exit 0 and `sqlite3 ~/.local/state/perf-journal/perf.db 'select count(*) from runs'` ≥ 1.
- [ ] **Step 3:** Bootstrap, CI, CLAUDE.md edits; run the full local test loop from `~`. Expected: no `FAIL`.
- [ ] **Step 4: Commit** `feat(perf-journal): run every 10 minutes on the work Mac`.
