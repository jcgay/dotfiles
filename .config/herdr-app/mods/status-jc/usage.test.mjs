import { test } from "node:test";
import assert from "node:assert/strict";
import { usageWindows, resetLabel, fullAt, projectedAt } from "./usage.js";

const now = Date.UTC(2026, 10, 24, 10, 0);
const s = (ms) => Math.floor(ms / 1000);

test("both windows, rounded", () => {
  const limits = { five_hour: { used_percentage: 41.6, resets_at: s(now) + 3600 }, seven_day: { used_percentage: 18, resets_at: s(now) + 86400 } };
  assert.deepEqual(usageWindows(limits, now), [
    { name: "5h", pct: 42, reset: s(now) + 3600, end: 52, full: null },
    { name: "7j", pct: 18, reset: s(now) + 86400 },
  ]);
});

test("a window past its reset is dropped", () => {
  const limits = { five_hour: { used_percentage: 90, resets_at: s(now) - 1 }, seven_day: { used_percentage: 18 } };
  assert.deepEqual(usageWindows(limits, now), [{ name: "7j", pct: 18, reset: null }]);
});

test("nothing to show", () => {
  assert.deepEqual(usageWindows(null, now), []);
  assert.deepEqual(usageWindows({ five_hour: {} }, now), []);
});

test("reset label: time today, date another day", () => {
  const today = new Date(now); today.setHours(14, 5, 0, 0);
  assert.equal(resetLabel(s(today.getTime()), now), "14:05");
  const later = new Date(today); later.setDate(later.getDate() + 3);
  const p = (n) => String(n).padStart(2, "0");
  assert.equal(resetLabel(s(later.getTime()), now), `${p(later.getDate())}/${p(later.getMonth() + 1)} 14:05`);
});

test("full at: projected from the window start", () => {
  // Reset in 2 h: 3 h elapsed, 75 % used -> 100 % after 4 h, an hour from now.
  assert.equal(fullAt(75, s(now) + 7200, now), s(now) + 3600);
});

test("full at: nothing when the pace is not known or holds", () => {
  const reset = s(now) + 5 * 3600 - 1799; // 29 min 59 s elapsed
  assert.equal(fullAt(50, reset, now), null);
  assert.equal(fullAt(0, s(now) + 7200, now), null);
  assert.equal(fullAt(100, s(now) + 7200, now), null);
  assert.equal(fullAt(60, s(now) + 7200, now), null); // exactly 100 % at reset
  assert.equal(fullAt(30, s(now) + 7200, now), null);
  assert.equal(fullAt(75, null, now), null);
});

test("5 h window carries its full time from the raw percentage", () => {
  const limits = { five_hour: { used_percentage: 74.6, resets_at: s(now) + 7200 }, seven_day: { used_percentage: 18 } };
  const [five, week] = usageWindows(limits, now);
  assert.equal(five.pct, 75);
  assert.equal(five.full, s(now) + 3677); // 75 % rounded would give + 3600
  assert.equal(five.end, 124);
  assert.equal(week.full, undefined);
});

test("projected at reset: under and over the limit", () => {
  // Reset in 2 h: 3 h elapsed of 5.
  assert.equal(projectedAt(30, s(now) + 7200, now), 50);
  assert.equal(projectedAt(75, s(now) + 7200, now), 125);
  assert.equal(projectedAt(0, s(now) + 7200, now), 0);
});

test("projected at reset: nothing early, once full, or without a reset", () => {
  assert.equal(projectedAt(50, s(now) + 5 * 3600 - 1799, now), null);
  assert.equal(projectedAt(100, s(now) + 7200, now), null);
  assert.equal(projectedAt(30, null, now), null);
});
