import { test } from "node:test";
import assert from "node:assert/strict";
import { usageWindows, resetLabel, pace, clock, usageTooltip } from "./usage.js";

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

test("pace: where the window is at its reset, and when it runs out first", () => {
  // Reset in 2 h: 3 h elapsed of 5.
  assert.deepEqual(pace(30, s(now) + 7200, now), { end: 50, full: null });
  assert.deepEqual(pace(60, s(now) + 7200, now), { end: 100, full: null }); // exactly 100 % at reset
  assert.deepEqual(pace(75, s(now) + 7200, now), { end: 125, full: s(now) + 3600 });
});

test("pace: early on, only a pace already high enough to mean something", () => {
  const reset = s(now) + 5 * 3600 - 1200; // 20 min elapsed
  assert.deepEqual(pace(10, reset, now), { end: null, full: null });
  // 60 % in 20 min: full 13 min from now, no reason to wait for the 30 min.
  assert.deepEqual(pace(60, reset, now), { end: 900, full: s(now) + 800 });
});

test("pace: nothing at 0 %, once shown full, or without a reset", () => {
  const none = { end: null, full: null };
  assert.deepEqual(pace(0, s(now) + 7200, now), none);
  assert.deepEqual(pace(99.6, s(now) + 7200, now), none); // shown as 100 %
  assert.deepEqual(pace(30, null, now), none);
});

test("clock: HH:MM whatever the day", () => {
  const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(0, 40, 0, 0);
  assert.equal(clock(s(d.getTime())), "00:40");
});

test("tooltip: one line per window, saying what the bar leaves out", () => {
  const at = (h, m) => { const d = new Date(now); d.setHours(h, m, 0, 0); return s(d.getTime()); };
  const tip = (w) => usageTooltip([w], now);
  assert.equal(tip({ name: "5h", pct: 13, reset: at(15, 40), end: 16, full: null }), "Claude 5 heures : 13 %, ~16 % à 15:40 au rythme actuel");
  assert.equal(tip({ name: "5h", pct: 62, reset: at(17, 0), end: 124, full: at(15, 40) }), "Claude 5 heures : 62 %, plein vers 15:40 au rythme actuel, remise à zéro à 17:00");
  assert.equal(tip({ name: "5h", pct: 4, reset: at(15, 40), end: null, full: null }), "Claude 5 heures : 4 % jusqu'à 15:40, projection après 30 min");
  assert.equal(tip({ name: "5h", pct: 100, reset: at(15, 40), end: null, full: null }), "Claude 5 heures : 100 % jusqu'à 15:40");
  assert.equal(tip({ name: "5h", pct: 0, reset: at(15, 40), end: null, full: null }), "Claude 5 heures : 0 % jusqu'à 15:40");
  assert.equal(tip({ name: "7j", pct: 14, reset: null }), "Claude 7 jours : 14 %");
});
