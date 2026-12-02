// node --test ~/.config/herdr-app/mods/status-jc/alerts.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { step, clickCommand } from "./alerts.js";

const ag = (status, extra = {}) => ({ address: "t1", pane: "p1", space_name: "soup", tab_name: "1", title: "fix login", status, ...extra });

// Feeds [time, status] pairs through step, after a first call that saw no agent, and returns every alert.
function run(states, extra = {}) {
  let seen = step(null, [], 0).seen, all = [];
  for (const [now, status] of states) {
    const r = step(seen, [ag(status, extra)], now);
    seen = r.seen;
    all.push(...r.alerts);
  }
  return all;
}

test("first call: agents already there never alert", () => {
  assert.deepEqual(step(null, [ag("blocked")], 0).alerts, []);
  assert.deepEqual(step(null, [ag("done")], 0).alerts, []);
});

test("a new agent that starts blocked alerts", () => {
  assert.deepEqual(run([[0, "blocked"]]).map((a) => a.kind), ["blocked"]);
});

test("blocked alerts", () => {
  const [a, ...rest] = run([[0, "working"], [1000, "blocked"]]);
  assert.equal(rest.length, 0);
  assert.deepEqual({ kind: a.kind, title: a.title, subtitle: a.subtitle, message: a.message, address: a.address, pane: a.pane },
    { kind: "blocked", title: "soup", subtitle: "fix login", message: "1 : t'attend", address: "t1", pane: "p1" });
});

test("long done", () => {
  const alerts = run([[0, "working"], [180000, "done"]]);
  assert.deepEqual(alerts.map((a) => [a.kind, a.message]), [["done", "1 : terminé (3 min)"]]);
});

test("short done", () => {
  assert.deepEqual(run([[0, "working"], [60000, "done"]]), []);
});

test("waiting on me is not work: the stretch restarts after blocked", () => {
  const alerts = run([[0, "working"], [60000, "blocked"], [1800000, "working"], [1810000, "done"]]);
  assert.deepEqual(alerts.map((a) => a.kind), ["blocked"]);
  assert.deepEqual(run([[0, "working"], [60000, "blocked"], [90000, "working"], [240000, "done"]]).map((a) => a.message), ["1 : t'attend", "1 : terminé (3 min)"]);
});

test("a new stretch starts after done", () => {
  assert.equal(run([[0, "working"], [180000, "done"], [190000, "idle"], [200000, "working"], [230000, "done"]]).length, 1);
});

test("watch tab", () => {
  assert.deepEqual(run([[0, "working"], [1000, "blocked"]], { tab_name: "⟳ #12 review" }), []);
  assert.equal(run([[0, "working"], [1000, "blocked"]], { tab_name: "↺ #12 review" }).length, 1);
});

test("no repeat", () => {
  assert.equal(run([[0, "working"], [1000, "blocked"], [2000, "blocked"]]).length, 1);
});

test("gone", () => {
  const { seen } = step(new Map(), [ag("working")], 0);
  assert.equal(step(seen, [], 1000).seen.size, 0);
});

test("a leading [ is escaped for terminal-notifier", () => {
  assert.equal(run([[0, "working"], [1000, "blocked"]], { tab_name: "[WIP] login" })[0].message, "\\[WIP] login : t'attend");
});

test("clickCommand focuses the pane, quoted for sh", () => {
  assert.equal(clickCommand({ pane: "p'1" }, "/h/herdr-app"), `'/h/herdr-app' do pane.focus '{"pane":"p'\\''1"}'`);
});
