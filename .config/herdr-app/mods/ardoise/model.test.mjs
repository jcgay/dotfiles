// node --test ~/.config/herdr-app/mods/ardoise/model.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTasks, spaceOf, arrange, actionOf, reopenArgv, openCount, readableOf } from "./model.js";

const slack = { id: "0E06E69F-C262", title: "Tickets de Charles", status: "open", context: { kind: "slack", label: "Slack", url: "https://x" } };
const herdr = (id, space, folder, more = {}) => ({
  id, title: `t ${id}`, status: "open",
  context: { kind: "herdr", label: "soup-cve", herdr: { space, terminal: "t19t", folder, ...more } },
});
const soup = herdr("03033229", "spA", "/src/soup-cve", { claudeSession: "340758da" });
const search = herdr("718FCA40", "spGone", "/src/search");
const bare = { id: "AAAA", title: "sans contexte", status: "done", context: null };

const space = (id, tabs, machine = null) => ({ id, machine, tabs: tabs.map((t) => ({ id: t })) });
const spaces = [space("spA", ["tA"]), space("spB", ["tB"]), space("spR", ["tR"], "remote")];
const panes = [{ pane: "p1", tab: "tA", cwd: "/src/soup-cve" }, { pane: "p2", tab: "tB", cwd: "/src/search" }];

test("parseTasks keeps only id, title, status and context", () => {
  const json = JSON.stringify([{ ...soup, day: "2026-12-01", position: 0, createdAt: "x" }, { id: "B", title: "b", status: "done" }]);
  assert.deepEqual(parseTasks(json), [soup, { id: "B", title: "b", status: "done", context: null }]);
  assert.deepEqual(parseTasks("[]"), []);
});

test("parseTasks refuses what is not a JSON array", () => {
  assert.throws(() => parseTasks("oops"), /illisible/);
  assert.throws(() => parseTasks("{}"), /illisible/);
});

test("spaceOf finds the space by id, else by a pane in the task's folder", () => {
  assert.equal(spaceOf(soup, spaces, panes), "spA");
  assert.equal(spaceOf(search, spaces, panes), "spB"); // reopened: new id, same folder
  assert.equal(spaceOf(herdr("C", "spGone", "/nowhere"), spaces, panes), null);
  assert.equal(spaceOf(slack, spaces, panes), null);
  assert.equal(spaceOf(bare, spaces, panes), null);
});

test("spaceOf finds a space on another machine by its id, never by its folder", () => {
  assert.equal(spaceOf(herdr("D", "spR", "/src/remote"), spaces, []), "spR");
  assert.equal(spaceOf(herdr("D2", "spGone", "/src/remote"), spaces, [{ pane: "p3", tab: "tR", cwd: "/src/remote" }]), null);
});

test("arrange puts the shown space's tasks first, Ardoise order kept", () => {
  const other = herdr("E", "spA", "/src/soup-cve");
  assert.deepEqual(arrange([slack, soup, search, other], spaces, panes, "spA"), { here: [soup, other], others: [slack, search] });
  assert.deepEqual(arrange([slack, soup], spaces, panes, null), { here: [], others: [slack, soup] });
});

test("actionOf picks the button of a task", () => {
  assert.equal(actionOf({ ...soup, status: "done" }, "spB", "spA", true), null);
  assert.equal(actionOf(soup, "spA", "spA", true), null);
  assert.equal(actionOf(soup, "spA", "spB", true), "aller");
  assert.equal(actionOf(search, null, "spA", true), "rouvrir");
  assert.equal(actionOf(search, null, "spA", false), "commencer");
  assert.equal(actionOf(herdr("F", "spGone", undefined), null, "spA", true), "commencer");
  assert.equal(actionOf(slack, null, "spA", false), "commencer");
  assert.equal(actionOf({ ...bare, status: "open" }, null, "spA", false), "commencer");
});

test("reopenArgv resumes the Claude session when Ardoise kept it", () => {
  assert.deepEqual(reopenArgv(soup), ["claude", "--resume", "340758da"]);
  assert.deepEqual(reopenArgv(search), ["claude"]);
});

test("openCount counts open tasks", () => {
  assert.equal(openCount([slack, soup, bare]), 2);
});

test("spaceOf matches a folder seen through the ~/dev symlink", () => {
  const alias = [["/Users/x/dev", "/Volumes/src"]];
  const t = herdr("G", "spGone", "/Volumes/src/arthur-la-search");
  const ps = [{ pane: "p4", tab: "tB", cwd: "/Users/x/dev/arthur-la-search" }];
  assert.equal(spaceOf(t, spaces, ps, alias), "spB");
  assert.equal(spaceOf(herdr("H", "spGone", "/Users/x/dev/soup"), spaces, [{ pane: "p5", tab: "tB", cwd: "/Volumes/src/soup" }], alias), "spB");
  assert.equal(spaceOf(t, spaces, [{ pane: "p6", tab: "tB", cwd: "/Users/x/dev/arthur-la-search-2" }], alias), null);
  assert.deepEqual(arrange([t], spaces, ps, "spB", alias), { here: [t], others: [] });
});

test("arrange puts done tasks last in each group, order kept otherwise", () => {
  const doneSoup = { ...herdr("I", "spA", "/src/soup-cve"), status: "done" };
  const other = herdr("J", "spA", "/src/soup-cve");
  assert.deepEqual(arrange([doneSoup, bare, slack, other, search], spaces, panes, "spA"),
    { here: [other, doneSoup], others: [slack, search, bare] });
});

test("spaceOf matches a pane in a subfolder of the task's folder, not a sibling", () => {
  const t = herdr("K", "spGone", "/src/soup");
  assert.equal(spaceOf(t, spaces, [{ pane: "p7", tab: "tB", cwd: "/src/soup/src/main" }]), "spB");
  assert.equal(spaceOf(t, spaces, [{ pane: "p8", tab: "tB", cwd: "/src/soup-cve" }]), null);
});

test("readableOf: same as the PR panel's", () => {
  assert.equal(readableOf("#cc241d", "#282c34"), "#e07c77");
  assert.equal(readableOf("#ffffff", "#282c34"), "#ffffff");
});
