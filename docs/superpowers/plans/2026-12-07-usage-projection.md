# Projection de l'usage Claude 5 h Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show `plein ~HH:MM` in red after the 5 h window in Herdr's status bar when, at the pace since the window opened, usage reaches 100 % before the reset.

**Architecture:** A pure `fullAt` in `status-jc/usage.js`; `usageWindows` adds its result as `full` on the 5 h window; `main.js` renders it.

**Tech Stack:** Herdr mod JS, `node:test`.

**Spec:** `~/docs/superpowers/specs/2026-12-07-usage-projection-design.md`

## Global Constraints

- Window length 5 h (18000 s); start = `resets_at - 18000`.
- Nothing before 30 min (1800 s) elapsed, at 0 %, or at 100 % or more.
- Shown only when the projected full time is before `resets_at`.
- Projection uses `now`, not the last response time.
- Commit straight to master with yadm, Conventional Commits.

## Review Focus

- File with `resets_at` missing on 5 h: no `full`, no crash.
- Raw percentage (not rounded) feeds the projection.
- Projected exactly at reset: not shown (strictly before).

---

### Task 1: Projection and display

**Files:**
- Modify: `~/.config/herdr-app/mods/status-jc/usage.js`
- Modify: `~/.config/herdr-app/mods/status-jc/main.js:349-357`
- Test: `~/.config/herdr-app/mods/status-jc/usage.test.mjs`
- Docs: `status-jc/README.md:17,232`, `~/.config/herdr-app/README.md:41`

**Interfaces:**
- Produces: `fullAt(pct: number, resetS: number|null, now: ms) -> epoch seconds | null`; 5 h window gains `full: number|null`, 7 j window has none.

- [ ] **Step 1: Failing tests** in `usage.test.mjs`: `fullAt` returns `start + elapsed*100/pct` (e.g. reset in 2 h, 75 % → full in 3 h·100/75 − 3 h = 1 h from now); null before 30 min, at 0, at ≥ 100, when projected ≥ reset, when resetS null; `usageWindows` 5 h window carries `full` from the raw percentage; existing deepEquals updated.
- [ ] **Step 2:** `node --test usage.test.mjs` → FAIL.
- [ ] **Step 3:** implement `fullAt`, wire into `usageWindows`, render `plein ~${resetLabel(w.full, now)}` in `t.blocked` after `jusqu'à`, add tooltip line.
- [ ] **Step 4:** `node --test ~/.config/herdr-app/mods/*/*.test.mjs` → PASS; `herdr-app check ~/.config/herdr-app/mods/status-jc` → OK.
- [ ] **Step 5:** update the READMEs, commit with yadm.
