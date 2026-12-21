# perf-journal: two weeks of machine metrics to show Sophos's cost

## Intent

The machine (M2 Max, 64 GB) freezes while typing. Measurements on 2026-12-16/17
showed Sophos taking 1 to 4 cores, holding program launches (`AUTH_TIMEOUT`
waves), adding ~280 ms to every new script even in the excluded
`/Volumes/sourcecode`, and `SophosOSQuery` restarting in a loop. The goal is a
two-week chart to send to the IT desk ("service micro"), asking for a lighter
Sophos setup (launch control covered by the exclusion, SophosOSQuery fixed).
The same data lists the other heavy consumers, as leads for me.

Sophos cannot be turned off, so there is no before/after: the proof is the
correlation over time between Sophos activity and stalls.

## Goals, non-goals, anti-goals

- Goal: measure only while I am at the machine, every 10 minutes, for two
  weeks; one command renders a self-contained HTML report with the charts.
- Non-goal: real-time dashboard, alerting, other machines.
- Anti-goal: the measuring itself loading the machine (seen with XProtect,
  which only woke up because of the probe), or measuring a sleeping Mac
  (every pass of 2026-12-18 fell into sleep).

## Approaches

1. **launchd job every 10 min + SQLite + HTML report (picked).** Fits the
   existing `fr.jcgay.*` jobs (`launchd-status`, `dot` reloads them), SQLite
   ships with macOS, 10 % duty cycle keeps the probe's own load small.
2. Continuous daemon sampling every second: finer data but the probe would
   run all the time and bias what it measures.
3. Netdata / Prometheus + Grafana: a stack to install and keep alive for two
   weeks of data, and a dashboard IT cannot open from a mail.

## Design

`~/.local/bin/perf-journal`, two subcommands, `Work` class only (Sophos is on
the work Mac):

- `perf-journal collect` (launchd `fr.jcgay.perf-journal`, `StartInterval`
  600, log `~/Library/Logs/perf-journal.log`):
  1. Skips when the keyboard/mouse were idle more than 5 minutes
     (`HIDIdleTime` from `ioreg`), so a sleeping or unattended Mac records
     nothing.
  2. Before any probe: `top -l 2 -s 3` snapshot, top 15 by CPU (pid, ppid,
     command, CPU %), and the load averages.
  3. Sophos late authorizations (`AUTH_TIMEOUT`/`AUTH_EXPIRED` `type:0`) in
     `log show` since the previous run.
  4. `stall-probe --duration 60 --cpu-match sophos` on
     `/Volumes/sourcecode` and `~/.cache`; keeps per metric (exec,
     exec:source, exec:home) median, p95, max and count over 1 s, Sophos CPU
     avg and max, and the distinct `SophosOSQuery` pids seen (restarts).
  5. One transaction into `~/.local/state/perf-journal/perf.db`.
- `perf-journal report [--since 14d] [--out FILE]` renders one HTML file
  with inline SVG (no CDN, opens offline from a mail): Sophos cores over
  time; worst launch and launches over 1 s against Sophos CPU; the fixed
  surcharge on a new script per folder; then, for me, the top consumers
  outside Sophos.

Bash for `collect` (like the other jobs), Python 3 stdlib for `report`
(SVG and stats are painful in bash). A self-check `perf-journal.test` with
fake `top`, `ioreg`, `log` and `stall-probe` runs in CI.

## Left to the builder

Schema details, chart layout (per the dataviz skill), exact `log show`
predicate window handling.
