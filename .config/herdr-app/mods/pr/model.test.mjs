// node --test ~/.config/herdr-app/mods/pr/model.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { branchInfo, otherJob, jenkinsBuild, checks, otherChecks, summary, minutes, parseContainers, deploymentsFor, deployKey, watchBranch, remember, clockText, workLook, rowActions, bandStates, nextRound, isDraft, hiddenDraft, sessionOf, watchSections, spaceShowing, realFolder, parseIcons, repoLetter, matchesFilter, chipLabel, menuItems, violetOf, readableOf, jiraKey, jiraKeys, jiraSearch, processRows, mainPort, stopState, STUCK_MS, processTip, portMatches, pidCheck, killNote, processName } from "./model.js";

test("jenkins build url", () => {
  assert.deepEqual(jenkinsBuild("https://jenkins.vidal.net/job/team.software/job/github/job/arthur/job/PR-5459/1/display/redirect"),
    { jobPath: "team.software/github/arthur/PR-5459", number: 1 });
  assert.deepEqual(jenkinsBuild("https://j/job/a%2Fb/7/"), { jobPath: "a/b", number: 7 });
  assert.equal(jenkinsBuild("https://github.com/x/y/actions/runs/1"), null);
});

test("checks other than the shown Jenkins build", () => {
  const list = [
    { name: "pr-merge", state: "ok", url: "https://j/job/a/job/PR-1/12/display/redirect" },
    { name: "pr-head", state: "ok", url: "https://j/job/a/job/PR-1/12/" },
    { name: "other job", state: "ko", url: "https://j/job/b/job/PR-1/3/" },
    { name: "sonar", state: "ok", url: "https://sonarcloud.io/x" },
    { name: "no url", state: "running", url: null },
  ];
  assert.deepEqual(otherChecks(list, { jobPath: "a/PR-1", number: 12 }).map((c) => c.name), ["other job", "sonar", "no url"]);
  assert.equal(otherChecks(list, null).length, 5);
});

test("checks summary", () => {
  assert.equal(summary([]), null);
  assert.deepEqual(summary([{ state: "ok" }, { state: "ok" }, { state: "ok" }]), { state: "ok", text: "3 ✓" });
  assert.deepEqual(summary([{ state: "ok" }, { state: "ko" }, { state: "running" }, { state: "ok" }]),
    { state: "ko", text: "1 en échec · 1 en cours · 2 ✓" });
  assert.deepEqual(summary([{ state: "running" }, { state: "ok" }]), { state: "running", text: "1 en cours · 1 ✓" });
});

test("checks of both kinds", () => {
  assert.deepEqual(checks([
    { __typename: "StatusContext", context: "jenkins", state: "ERROR", targetUrl: "u" },
    { __typename: "CheckRun", name: "sonar", status: "COMPLETED", conclusion: "SUCCESS", detailsUrl: "v" },
    { __typename: "CheckRun", name: "build", status: "IN_PROGRESS", conclusion: "" },
    { __typename: "StatusContext", context: "pending", state: "PENDING" },
  ]).map((c) => c.state), ["ko", "ok", "running", "running"]);
});

test("minutes", () => {
  assert.equal(minutes(1435659), "24 min");
  assert.equal(minutes(3 * 3600000 + 5 * 60000), "3 h 05");
});


test("deployments by repo and branch, or by host name", () => {
  const out = [
    `/karadoc-sprint|${JSON.stringify(["SECRET=x", "VIRTUAL_HOST=sprint-la-search.dockersw.vidal.net", "VIDAL_REPOSITORY=arthur", "VIDAL_GIT_REMOTE_BRANCH=sprint-la-search"])}`,
    `/karadoc-master|${JSON.stringify(["VIRTUAL_HOST=master.dockersw.vidal.net", "VIDAL_REPOSITORY=arthur", "VIDAL_GIT_REMOTE_BRANCH=master"])}`,
    `/mcp|${JSON.stringify(["VIRTUAL_HOST=mcp.dockersw2.vidal.fr", "VIDAL_REPOSITORY=vidal-mcp", "VIDAL_GIT_REMOTE_BRANCH=feat/x"])}`,
    `/lycos-pr-424|${JSON.stringify(["VIRTUAL_HOST=lycos-pr-424.dockerbo.vidal.net"])}`,
    `/lycos-pr-4245|${JSON.stringify(["VIRTUAL_HOST=lycos-pr-4245.dockerbo.vidal.net"])}`,
    `/no-host|${JSON.stringify(["A=b"])}`,
    `/broken|not json`,
  ].join("\n");
  const cs = parseContainers(out);
  assert.equal(cs.length, 5);
  assert.equal(JSON.stringify(cs).includes("SECRET"), false);
  assert.deepEqual(deploymentsFor(cs, { repo: "arthur", branch: "sprint-la-search", pr: 5 }), ["http://sprint-la-search.dockersw.vidal.net"]);
  assert.deepEqual(deploymentsFor(cs, { repo: "vidal-mcp", branch: "feat/x" }), ["https://mcp.dockersw2.vidal.fr"]);
  assert.deepEqual(deploymentsFor(cs, { repo: "lycos", branch: "fix", pr: 424 }), ["http://lycos-pr-424.dockerbo.vidal.net"]);
  assert.deepEqual(deploymentsFor(cs, { repo: "arthur", branch: "nope", pr: 424 }), []);
});

test("DockerBo deploy key from the PR title", () => {
  assert.equal(deployKey("MM-1505: (fix) Hide orphans [DEPLOY_PR][mm1505][DEPLOY_DB]"), "mm1505");
  assert.equal(deployKey("display tree [DEPLOY_PR][My_Tree.v-2]"), "mytreev2");
  assert.equal(deployKey("no deploy"), null);
  const cs = parseContainers([
    `/babel-mm1505|${JSON.stringify(["VIRTUAL_HOST=babel-mm1505.dockerbo.vidal.net"])}`,
    `/kisscool-mm1505|${JSON.stringify(["VIRTUAL_HOST=kisscool-mm1505.dockerbo.vidal.net"])}`,
  ].join("\n"));
  assert.deepEqual(deploymentsFor(cs, { repo: "babel", branch: "MM-1505-x", pr: 2415, title: "MM-1505: fix [DEPLOY_PR][mm1505]" }),
    ["http://babel-mm1505.dockerbo.vidal.net"]);
});

test("branch of a PR watch worktree", () => {
  assert.equal(watchBranch("/Users/jc/dev/agents-worktree/arthur/MERLIN-2321-watch"), "MERLIN-2321");
  assert.equal(watchBranch("/Users/jc/dev/agents-worktree/ordostruct/feat/local-posology-families-watch"), "feat/local-posology-families");
  assert.equal(watchBranch("/Volumes/sourcecode/arthur-5355"), null);
  assert.equal(watchBranch(null), null);
});

test("remember keeps the newest keys only", () => {
  const map = new Map();
  remember(map, "a", 1, 2); remember(map, "b", 2, 2);
  remember(map, "a", 3, 2); // rewritten: newest again
  remember(map, "c", 4, 2);
  assert.deepEqual([...map], [["a", 3], ["c", 4]]);
});

const MIN = 60000;

test("clockText says the running step, the time to ready, or that it waits on me", () => {
  assert.equal(clockText(null, 0), null);
  assert.equal(clockText({ yours: true }, 0), "dépend de toi");
  assert.equal(clockText({ step: "qa", since: 0, readyAt: 47 * MIN }, 12 * MIN), "qa depuis 12 min · prête à approuver dans ~35 min");
  assert.equal(clockText({ step: "CI", since: 0, readyAt: null }, 3 * MIN), "CI depuis 3 min");
  assert.equal(clockText({ step: null, since: null, readyAt: 1 }, 2), "prête à approuver bientôt");
  assert.equal(clockText({ step: null, since: null, readyAt: null }, 0), null);
});

test("workLook: missing, there, or shown by a space (sub-folders too, not a sibling prefix)", () => {
  assert.deepEqual(workLook(null, []), { tip: "Travailler dessus", missing: false, shown: false });
  assert.deepEqual(workLook({ folder: "/w/x-watch", exists: false }, []), { tip: "Créer le worktree et travailler dessus", missing: true, shown: false });
  assert.deepEqual(workLook({ folder: "/w/x-watch", exists: true }, ["/w/x-watch-old"]), { tip: "Ouvrir le worktree", missing: false, shown: false });
  assert.deepEqual(workLook({ folder: "/w/x-watch", exists: true }, ["/w/x-watch/src"]), { tip: "Aller au space", missing: false, shown: true });
  assert.equal(workLook({ folder: null, exists: false }, ["/w"]).shown, false);
});

test("rowActions: squash a PR's fixups unless one runs, arm a ready PR, disarm an armed one", () => {
  const ready = { draft: false, head: "abc", fixups: 2, approved: true };
  assert.deepEqual(rowActions(ready, null, null), { squash: true, arm: null }, "status-jc cancels a merge armed over fixup! commits");
  assert.equal(rowActions({ ...ready, fixups: 0 }, null, null).arm, "arm");
  assert.equal(rowActions(ready, { head: "abc", refused: true, error: "protected" }, null).arm, "refused");
  assert.deepEqual(rowActions(ready, { head: "abc" }, { state: "running" }), { squash: false, arm: "disarm" });
  assert.equal(rowActions(ready, null, { state: "error" }).squash, true, "a failed squash can be asked again");
  assert.deepEqual(rowActions({ draft: true, head: "abc", fixups: 0 }, null, null), { squash: false, arm: null });
  assert.equal(rowActions({ head: "abc" }, null, null).arm, null, "an entry from before the band has no draft flag");
  assert.equal(rowActions({ ...ready, approved: false }, null, null).squash, false, "before approval a force push wipes the reviewer's changes since last review: not on every row");
  assert.equal(rowActions({ ...ready, approved: false }, null, null, true).squash, true, "the row picked from the keyboard still offers it");
  const band = ["ok", "ok", "ok", "ok", "ok", "ok", "ok", "todo", "todo"];
  assert.equal(rowActions({ draft: false, head: "abc", fixups: 2, label: "ok", band }, null, null).squash, true, "approved, the squash is next: offered");
  assert.equal(rowActions({ draft: true, head: "abc", fixups: 2 }, null, null).squash, true, "a draft too, as the Pull request panel");
});

test("bandStates: nine slots, merge orange once armed, a draft's empty slots stay empty", () => {
  const band = ["ok", "ok", "ok", "ok", "ok", "ok", "ok", "wait", "todo"];
  assert.equal(bandStates(band, false)[8], "todo");
  assert.equal(bandStates(band, true)[8], "run");
  assert.equal(bandStates(band, { refused: true })[8], "ko", "a refused merge is not running");
  assert.equal(bandStates(band, { head: "abc" })[8], "run");
  assert.deepEqual(bandStates(["ok", "run", "skip"], true), ["ok", "run", "skip", null, null, null, null, null, null]);
});

test("nextRound: running, asked, due in, or never ran", () => {
  assert.equal(nextRound(null, false, 0), "pas encore de tour");
  assert.equal(nextRound({ running: true, at: 0 }, false, 0), "tour en cours");
  assert.equal(nextRound({ at: 0 }, true, 0), "tour en cours");
  assert.equal(nextRound({ at: 0 }, false, 0), "pas encore de tour", "a fresh registry's at is 0");
  assert.equal(nextRound({ at: 1000, every: 120000 }, false, 31000), "tour dans 2 min");
  assert.equal(nextRound({ at: 1000, every: 120000 }, false, 116000), "tour dans 1 min");
  assert.equal(nextRound({ at: 1000 }, false, 1000), "tour dans 5 min", "a registry from before every");
  assert.equal(nextRound({ at: 1000, every: 120000, next: 121000 }, false, 101000), "tour dans 1 min", "the timer's own schedule wins");
});

test("isDraft: a draft, paused or not, and one from a registry before the band", () => {
  assert.equal(isDraft({ draft: true, label: "en pause" }), true);
  assert.equal(isDraft({ label: "brouillon" }), true);
  assert.equal(isDraft({ draft: false, label: "ok" }), false);
});

test("hiddenDraft: hidden drafts keep the ones that need me", () => {
  assert.equal(hiddenDraft({ draft: true, label: "brouillon" }, true), true);
  assert.equal(hiddenDraft({ draft: true, label: "à toi" }, true), false);
  assert.equal(hiddenDraft({ draft: true, label: "erreur" }, true), false);
  assert.equal(hiddenDraft({ draft: true, label: "brouillon" }, false), false);
  assert.equal(hiddenDraft({ draft: false, label: "ok" }, true), false);
});

test("sessionOf: the last session launched for a band cell", () => {
  const sessions = { rebase: { id: "a", folder: "/w", at: 1 }, squash: { id: "b", folder: "/w", at: 2 }, "pr-demo": { id: "c", folder: "/w", at: 3 } };
  assert.deepEqual(sessionOf(sessions, "git"), { step: "squash", id: "b", folder: "/w", at: 2 });
  assert.deepEqual(sessionOf(sessions, "demo"), { step: "pr-demo", id: "c", folder: "/w", at: 3 });
  assert.equal(sessionOf(sessions, "qa"), null, "never launched");
  assert.equal(sessionOf(sessions, "appr"), null, "not an agent step");
  assert.equal(sessionOf(undefined, "git"), null, "entry from before sessions were kept");
});

test("moveSel: arrows walk the rows, stop at the ends, start on the first", async () => {
  const { moveSel } = await import("./model.js");
  assert.equal(moveSel([], "a", 1), null);
  assert.equal(moveSel(["a", "b", "c"], null, 1), "a");
  assert.equal(moveSel(["a", "b", "c"], "gone", -1), "a");
  assert.equal(moveSel(["a", "b", "c"], "a", 1), "b");
  assert.equal(moveSel(["a", "b", "c"], "c", 1), "c");
  assert.equal(moveSel(["a", "b", "c"], "a", -1), "a");
});

const rankOf = (l) => ["à toi", "erreur", "agent en cours", "en attente", "ok"].indexOf(l);
const E = (label) => ({ label });
test("watchSections: mine first, then repos by their most urgent PR, a PR shown once", () => {
  const s = watchSections([["o/b#1", E("ok")], ["o/a#2", E("en attente")], ["o/b#3", E("à toi")], ["o/a#4", E("ok")], ["o/b#5", E("erreur")]], {}, rankOf);
  assert.deepEqual(s.map((x) => [x.title, x.rows.map(([k]) => k)]), [["À toi", ["o/b#3"]], ["b", ["o/b#5", "o/b#1"]], ["a", ["o/a#2", "o/a#4"]]]);
});
test("watchSections: a refused merge goes to À toi", () => {
  assert.equal(watchSections([["o/a#1", E("ok")]], { "o/a#1": { refused: true } }, rankOf)[0].title, "À toi");
});
test("watchSections: no À toi section when nothing waits on me", () => {
  assert.deepEqual(watchSections([["o/a#1", E("ok")]], {}, rankOf).map((x) => x.title), ["a"]);
});
test("watchSections: two owners' repos of one name keep their owner", () => {
  assert.deepEqual(watchSections([["o/a#1", E("ok")], ["p/a#2", E("ok")]], {}, rankOf).map((x) => x.title), ["o/a", "p/a"]);
});
test("watchSections: repos of equal urgency by name", () => {
  assert.deepEqual(watchSections([["o/z#1", E("ok")], ["o/a#2", E("ok")]], {}, rankOf).map((x) => x.title), ["a", "z"]);
});
test("spaceShowing: the space whose folders hold the worktree", () => {
  const sp = [{ name: "renono", folders: ["/r/wt/x/src"] }];
  assert.equal(spaceShowing({ folder: "/r/wt/x" }, sp), "renono");
  assert.equal(spaceShowing({ folder: "/r/wt/y" }, sp), null);
  assert.equal(spaceShowing({ folder: "/r/wt/x" }, [{ name: "n", folders: ["/r/wt/x2"] }]), null);
  assert.equal(spaceShowing(null, sp), null);
});
test("realFolder: a folder under the ~/dev link takes git's resolved form", () => {
  assert.equal(realFolder("/Users/me/dev/arthur", "/Users/me/dev", "/Volumes/src"), "/Volumes/src/arthur");
  assert.equal(realFolder("/Users/me/dev", "/Users/me/dev", "/Volumes/src"), "/Volumes/src");
  assert.equal(realFolder("/Users/me/devel/x", "/Users/me/dev", "/Volumes/src"), "/Users/me/devel/x");
  assert.equal(realFolder("/Users/me/dev/x", "/Users/me/dev", null), "/Users/me/dev/x");
});
test("spaceShowing: a space on the ~/dev form of the worktree, once resolved", () => {
  const sp = [{ name: "arthur", folders: ["/Users/me/dev/agents-worktree/arthur/feat-x"].map((f) => realFolder(f, "/Users/me/dev", "/Volumes/src")) }];
  assert.equal(spaceShowing({ folder: "/Volumes/src/agents-worktree/arthur/feat-x" }, sp), "arthur");
});
test("realFolder: swapped arguments give the ~/dev form of a resolved folder", () => {
  assert.equal(realFolder("/Volumes/src/agents-worktree/a/x-watch", "/Volumes/src", "/Users/me/dev"), "/Users/me/dev/agents-worktree/a/x-watch");
});
test("parseIcons: name → light and dark icon paths, dark falling back to light", () => {
  assert.deepEqual(parseIcons("arthur\tarthur.svg\tarthur.dark.svg\nvidal-mcp\tvidal-mcp.png\t\n\n", "mods/pr/.icons"), {
    arthur: { light: "mods/pr/.icons/arthur.svg", dark: "mods/pr/.icons/arthur.dark.svg" },
    "vidal-mcp": { light: "mods/pr/.icons/vidal-mcp.png", dark: "mods/pr/.icons/vidal-mcp.png" },
  });
});
test("repoLetter: a repo without icon shows its first letter, as a space avatar", () => {
  assert.equal(repoLetter("vidal-gpt"), "V");
  assert.equal(repoLetter("softwarevidal/arthur"), "A");
  assert.equal(repoLetter(""), "?");
});
test("matchesFilter: every word must appear in the repo, title, space or #number", () => {
  const e = { title: "Serve a standalone deployment" };
  assert.equal(matchesFilter("softwarevidal/arthur#5523", e, "multi-url", ""), true);
  assert.equal(matchesFilter("softwarevidal/arthur#5523", e, "multi-url", "arthur deploy"), true);
  assert.equal(matchesFilter("softwarevidal/arthur#5523", e, "multi-url", "#5523"), true);
  assert.equal(matchesFilter("softwarevidal/arthur#5523", e, "multi-url", "5523"), true);
  assert.equal(matchesFilter("softwarevidal/arthur#5523", e, "multi-url", "MULTI"), true);
  assert.equal(matchesFilter("softwarevidal/arthur#5523", e, null, "arthur vidal-mcp"), false);
  assert.equal(matchesFilter("softwarevidal/arthur#5523", {}, null, "serve"), false);
});
test("chipLabel: an ok PR says who acts next, from its band's appr cell and its armed merge", () => {
  const band = (appr) => ["ok", "ok", "ok", "ok", "ok", "ok", "ok", appr, "todo"];
  assert.equal(chipLabel({ label: "ok", band: band("wait") }, null), "attend relecture");
  assert.equal(chipLabel({ label: "ok", band: band("ok") }, null), "prête à merger");
  assert.equal(chipLabel({ label: "ok", band: band("todo"), fixups: 2 }, null), "squash à venir");
  assert.equal(chipLabel({ label: "ok", band: band("ok") }, { head: "a" }), "merge armé");
  assert.equal(chipLabel({ label: "ok", band: band("ok") }, { refused: true }), "prête à merger");
  assert.equal(chipLabel({ label: "ok", band: band("todo") }, null), "ok");
  assert.equal(chipLabel({ label: "ok" }, null), "ok");
  assert.equal(chipLabel({ label: "en attente", band: band("wait") }, null), "en attente");
});
test("menuItems: a watched row's menu holds its actions, then open, work and pause", () => {
  const ids = (xs) => xs.map((x) => x.id);
  const draft = { draft: true, head: "a", fixups: 0, url: "u" };
  assert.deepEqual(ids(menuItems(draft, {})), ["ready", "rebase", "open", "work", "pause"]);
  const ready = { draft: false, head: "a", fixups: 0, url: "u" };
  assert.deepEqual(ids(menuItems(ready, { paused: true })), ["arm", "rebase", "open", "work", "resume"]);
  assert.deepEqual(ids(menuItems(ready, { merge: { head: "a" } })), ["disarm", "rebase", "open", "work", "pause"]);
  assert.deepEqual(ids(menuItems(ready, { merge: { refused: true } })), ["clear", "rebase", "open", "work", "pause"]);
  const blocked = { draft: false, head: "a", fixups: 2, label: "à toi", blocker: { url: "j", step: "jenkins" } };
  assert.deepEqual(ids(menuItems(blocked, {})), ["blocker", "squash", "open", "work", "pause"], "a deliberate menu offers the squash, as the picked row");
  assert.equal(menuItems(blocked, {})[0].label, "Ouvrir le log Jenkins");
  assert.equal(menuItems(blocked, {})[1].label, "Squasher 2 fixup! (push forcé)");
  assert.deepEqual(ids(menuItems(blocked, { squash: { state: "running" } })), ["blocker", "open", "work", "pause"], "no url: no rebase");
  assert.equal(menuItems(ready, {}).find((x) => x.id === "rebase").label, "Rebaser sur la base (push forcé)");
  const busy = (x) => ids(menuItems(x.entry ?? ready, x)).includes("rebase");
  assert.equal(busy({ entry: { ...ready, label: "agent en cours" } }), false, "no rebase under a watch agent");
  assert.equal(busy({ squash: { state: "agent" } }), false, "nor under a squash");
  assert.equal(busy({ squash: { state: "error" } }), true, "a failed squash holds nothing");
});
test("menuItems: a draft left aside can go ready for review, be opened or worked on", () => {
  assert.deepEqual(menuItems({ key: "o/a#1", url: "u", title: "T" }, { aside: true }).map((x) => x.id), ["ready", "open", "work"]);
});

test("violetOf: the theme's ansi5 turned to violet, its saturation and lightness kept", () => {
  assert.equal(violetOf("#b16286"), "#8a62b1"); // gruvbox's magenta, which read as the band's red
  assert.equal(violetOf("#888888"), "#888888"); // a gray has no hue to turn
  assert.equal(violetOf("#8b7cf68c"), "#8b7cf68c"); // not #rrggbb: kept as is
});

test("readableOf: a text color lifted to 4.5:1 on its background, toward white or black", () => {
  assert.equal(readableOf("#cc241d", "#282c34"), "#e07c77"); // gruvbox's red, 2.56:1 on a dark card
  assert.equal(readableOf("#ffffff", "#282c34"), "#ffffff"); // already readable: kept
  assert.equal(readableOf("#fb4934", "#fbf1c7"), "#bc3727"); // on a light theme it darkens
  assert.equal(readableOf("#cc241d", "#ffffff17", "#282c34"), "#e89c99"); // t.selected over the card: composited first
  assert.equal(readableOf("#cc241d", "#ffffff17"), "#cc241d"); // translucent, nothing under it: unknown, kept
});

test("jira key of a branch", () => {
  assert.equal(jiraKey("MERLIN-2321-corriger-le-tri"), "MERLIN-2321");
  assert.equal(jiraKey("feat/MERLIN-2321"), "MERLIN-2321");
  assert.equal(jiraKey("renovate/node-20.x"), null);
  assert.equal(jiraKey("jdk-21-upgrade"), null);
  assert.equal(jiraKey("RUNBO-15"), "RUNBO-15");
  assert.equal(jiraKey("fix/ci-master-12"), null);
  assert.equal(jiraKey("release/1.2-3"), null);
  assert.equal(jiraKey("5355-fix-login"), null);
  assert.equal(jiraKey("MERLIN-23210"), "MERLIN-23210");
  assert.equal(jiraKey(null), null);
});

test("jira keys of a PR", () => {
  const keys = (...a) => jiraKeys(...a).map((t) => t.key);
  assert.deepEqual(keys("prs-search-tickets", ["Reconnaissance de produits (PRS)", "PRS-5: Rank", "fixup! PRS-3: Order",
    "amend! fixup! PRS-2: Reach", "PRS-10: Fall back", "PRS-5: Again", "[MERLIN-12] Fix", "Use UTF-8 everywhere", "UTF-8 everywhere",
    "SHA-256 sums", "ISO-8859-1 input"]), ["MERLIN-12", "PRS-2", "PRS-3", "PRS-5", "PRS-10"]);
  // The branch's key first, whatever its rank; a later subject names it.
  assert.deepEqual(jiraKeys("RUNBO-90-tri", ["ABC-4: x", "fixup! RUNBO-90: y"]),
    [{ key: "RUNBO-90", subject: "RUNBO-90: y" }, { key: "ABC-4", subject: "ABC-4: x" }]);
  // The first subject wins, without its fixup! prefix.
  assert.deepEqual(jiraKeys(null, ["fixup! PRS-3: Order", "PRS-3: Other"]), [{ key: "PRS-3", subject: "PRS-3: Order" }]);
  assert.deepEqual(jiraKeys("MERLIN-1", []), [{ key: "MERLIN-1", subject: null }]);
  // Several leading keys, comma or bracket separated; a key later in the line still does not count.
  assert.deepEqual(keys(null, ["MERLIN-10, MERLIN-11: z", "[MERLIN-8][MERLIN-9] y", "MERLIN-5 MERLIN-6 fix", "MERLIN-1: see MERLIN-99"]),
    ["MERLIN-1", "MERLIN-5", "MERLIN-6", "MERLIN-8", "MERLIN-9", "MERLIN-10", "MERLIN-11"]);
  // The deny list holds for the branch too.
  assert.deepEqual(keys("fix/UTF-8-names", ["PRS-3: x"]), ["PRS-3"]);
  assert.deepEqual(jiraKeys(null, [null, undefined]), []);
  assert.deepEqual(jiraKeys("main"), []);
});

test("jira search of several keys", () => {
  assert.equal(jiraSearch("https://jira.example/", ["PRS-2", "PRS-3"]), "https://jira.example/issues/?jql=key%20in%20(PRS-2%2CPRS-3)");
});

test("processRows: one row per process with its ports, strays first, then spaces in sidebar order", () => {
  const spaces = [{ id: "s2", name: "harnais" }, { id: "s1", name: "merlin" }];
  const ports = [
    { pid: 2, port: 8088, space: "s1", command: "java", state: "up" },
    { pid: 2, port: 4000, space: "s1", command: "java", state: "starting" },
    { pid: 3, port: 3000, space: "s1", command: "node", state: "up" },
    { pid: 5, port: 5173, space: "s2", command: "node", state: "up" },
    { pid: 7, port: 9000, space: null, command: "java", cwd: "/repo/.git/wt/trash/x", state: "silent" },
    { pid: 4, port: 9001, space: "gone", command: "x", state: "up" },
  ];
  assert.deepEqual(processRows(ports, spaces).map((r) => [r.id, r.spaceName, r.ports.map((p) => p.port)]),
    [["7", null, [9000]], ["5", "harnais", [5173]], ["3", "merlin", [3000]], ["2", "merlin", [4000, 8088]]]);
  assert.deepEqual(processRows(undefined, spaces), []);
});

test("mainPort: the first port that answers, else one starting, never a silent one", () => {
  assert.equal(mainPort({ ports: [{ port: 4000, state: "starting" }, { port: 8088, state: "up" }] }), 8088);
  assert.equal(mainPort({ ports: [{ port: 4000, state: "silent" }, { port: 5005, state: "starting" }] }), 5005);
  assert.equal(mainPort({ ports: [{ port: 4000, state: "silent" }] }), null);
});

test("stopState: stopping right after the kill, stuck once the row outlives STUCK_MS", () => {
  assert.equal(stopState(undefined, 5000), null);
  assert.equal(stopState(1000, 1000 + STUCK_MS - 1), "stopping");
  assert.equal(stopState(1000, 1000 + STUCK_MS), "stuck");
});

test("processTip: the command line, cut, then the folder from ~", () => {
  assert.equal(processTip({ args: "java -jar api.jar", cwd: "/Users/me/dev/arthur" }, "/Users/me"), "java -jar api.jar\n~/dev/arthur");
  assert.equal(processTip({ args: "x".repeat(300), cwd: "" }, "/Users/me"), `${"x".repeat(199)}…`);
  assert.equal(processTip({ args: "", cwd: "" }, "/Users/me"), "");
});

test("portMatches: every typed word in the ports, space, process or folder", () => {
  const row = { ports: [{ port: 8080 }, { port: 4000 }], spaceName: "MERLIN-2303", command: "java", cwd: "/dev/merlin" };
  assert.equal(portMatches(row, ""), true);
  assert.equal(portMatches(row, "4000"), true);
  assert.equal(portMatches(row, ":80"), true);
  assert.equal(portMatches(row, "merlin java"), true);
  assert.equal(portMatches(row, "merlin node"), false);
  assert.equal(portMatches({ ports: [{ port: 9000 }], spaceName: null, command: "java", cwd: "/x" }, "hors"), true);
});

test("processRows keeps where each process's console goes, for the Logs action", () => {
  const rows = processRows([{ pid: 1, port: 8088, space: "s1", command: "java", state: "up", log: { file: "/g/daemon-9.out.log" } },
    { pid: 2, port: 3000, space: "s1", command: "node", state: "up", log: null }], [{ id: "s1", name: "arthur" }]);
  assert.deepEqual(rows.map((r) => r.log), [null, { file: "/g/daemon-9.out.log" }]);
});

test("pidCheck: gone, reused or the same process", () => {
  assert.equal(pidCheck("", "java -jar app.jar"), "gone");
  assert.equal(pidCheck("  java -jar app.jar\n", "java -jar app.jar"), "same");
  assert.equal(pidCheck("node vite\n", "java -jar app.jar"), "other");
  assert.equal(pidCheck("node vite\n", undefined), "same");
  // status-jc publishes a JVM's command line without its classpath, and a long one cut.
  assert.equal(pidCheck("java -cp /a.jar:/b.jar com.foo.App\n", "java -cp … com.foo.App"), "same");
  const long = `node ${"x".repeat(600)}`;
  assert.equal(pidCheck(long, `${long.slice(0, 200)} … ${long.slice(-300)}`), "same");
});

test("killNote: EPERM and ESRCH say what to do, anything else kill's own words", () => {
  assert.match(killNote("kill: 123: Operation not permitted\n", 1, 123), /sudo kill 123/);
  assert.equal(killNote("kill: 123: No such process", 1, 123), "Déjà arrêté.");
  assert.equal(killNote("", 2, 123), "kill 123 : code 2");
});

test("processName: what an interpreter runs, else the command", () => {
  assert.equal(processName({ command: "java", args: "/usr/bin/java -Xmx1g -jar /w/build/libs/arthur-1.2.jar" }), "arthur-1.2");
  assert.equal(processName({ command: "java", args: "/jdk/bin/java -cp /a.jar:/b.jar -Dx=y com.vidal.arthur.Application --port 4000" }), "arthur.Application");
  assert.equal(processName({ command: "java", args: "java -cp x.jar org.example.ExploradoraServer" }), "ExploradoraServer");
  assert.equal(processName({ command: "java", args: "/jdk/bin/java -Dk=org.Foo -cp /a/b.jar:/c/d … /x/jettison-1.0.1.jar com.vidal.gradle.tomcat.RunTomcat" }), "RunTomcat");
  assert.equal(processName({ command: "node", args: "node /w/node_modules/.bin/vite --port 5173" }), "vite");
  assert.equal(processName({ command: "node", args: "node /w/node_modules/@angular/cli/bin/ng serve" }), "@angular/cli");
  assert.equal(processName({ command: "node", args: "node server.mjs" }), "server");
  assert.equal(processName({ command: "Python", args: "/usr/bin/python3 -m http.server 8000" }), "http.server");
  assert.equal(processName({ command: "codebase-m", args: "/opt/bin/codebase-memory-mcp serve" }), "codebase-m");
  assert.equal(processName({ command: "java", args: undefined }), "java");
});

test("a branch without a PR: its GitHub page and the checks of its last pushed commit", () => {
  const reply = (ref) => JSON.stringify({ data: { repository: { url: "https://github.com/o/r", ref } } });
  const nodes = [
    { name: "Sonar", status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://s/1" },
    { name: "build", status: "IN_PROGRESS", conclusion: null, detailsUrl: "https://a/2" },
    { context: "jenkins/branch", state: "SUCCESS", targetUrl: "https://j/job/r/job/x/79/display/redirect" },
  ];
  const info = branchInfo(reply({ target: { statusCheckRollup: { contexts: { nodes } } } }), "feat/a#b");
  assert.equal(info.url, "https://github.com/o/r/tree/feat/a%23b");
  assert.deepEqual(checks(info.statusCheckRollup).map((c) => c.state), ["ko", "running", "ok"]);
  assert.deepEqual(branchInfo(reply({ target: { statusCheckRollup: null } }), "x"), { url: "https://github.com/o/r/tree/x", statusCheckRollup: [] });
  assert.deepEqual(branchInfo(reply(null), "x"), { url: null, statusCheckRollup: [] }); // never pushed
});

test("a build that is another branch's: its name, null for the branch's own", () => {
  assert.equal(otherJob("t/github/arthur/master", "feat/x"), "master");
  assert.equal(otherJob("t/github/arthur/release%2Fv4", "feat/x"), "release/v4");
  assert.equal(otherJob("t/github/arthur/feat%2Fx", "feat/x"), null); // Jenkins encodes the job's name twice in its URL
  assert.equal(otherJob("t/github/arthur/master", "master"), null);
});

test("a merged PR's build: its own PR-N job, or the base branch's after a fast-forward", () => {
  assert.equal(otherJob("t/github/ordostruct/main", "claude/java-rewrite", 46), "main");
  assert.equal(otherJob("t/github/ordostruct/PR-46", "claude/java-rewrite", 46), null);
  assert.equal(otherJob("t/github/ordostruct/PR-4", "claude/java-rewrite", 46), "PR-4");
});
