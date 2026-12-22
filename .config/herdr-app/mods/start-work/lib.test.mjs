// node --test ~/.config/herdr-app/mods/start-work/lib.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { slug, branchName, branchFor, chosenBranch, existingWork, parseQuery, jiraProjects, jql, parseJiraIssues, parseGhIssues, parseGhPr, promptFor, queryOf, switchedPath, errorLine, readableOf } from "./lib.js";

test("a PR resumes on its own branch, whatever was typed", () => {
  const pr = { kind: "pr", number: 5471, title: "t", branch: "feat/x" };
  assert.equal(chosenBranch(pr, "feat/autre"), "feat/x");
  assert.equal(chosenBranch({ kind: "jira", key: "MM-1", title: "t" }, "  MM-1-mon-nom "), "MM-1-mon-nom");
  assert.equal(chosenBranch(null, " x "), "x");
});

test("branchName keeps a typed branch git- and shell-safe", () => {
  assert.equal(branchName("feat/POSO-12 corriger  l'export"), "feat/POSO-12-corriger-l-export");
  assert.equal(branchName("a`id`$(id);b|c\\d\tE_f"), "a-id-id-b-c-d-E_f");
  assert.equal(branchName("-.x..y@{1}//z/.w"), "x.y-1/z/w");
  assert.equal(branchName("wip/"), "wip/");
  assert.equal(branchName("feat/./export"), "feat/export"); // pasted: the strip must not leave "//"
  assert.equal(branchName("a/-/b"), "a/b");
  assert.equal(branchName("-/x"), "x");
  assert.equal(branchName(branchName("x/-.-/y")), branchName("x/-.-/y"));
  assert.equal(branchName("fix/acce\u0300s"), "fix/acces"); // the accent typed apart, as macOS does
});

test("slug drops accents, emoji and punctuation", () => {
  assert.equal(slug("Données : 🐛 Fix l'accès"), "donnees-fix-l-acces");
});

test("slug stays under 50 characters, cut at a dash", () => {
  const s = slug("Uniformiser les types acceptés dans les URIs de médicament pack package et plus");
  assert.ok(s.length <= 50, s);
  assert.ok(!s.endsWith("-"), s);
  assert.ok("uniformiser-les-types-acceptes-dans-les-uris-de-medicament".startsWith(s), s);
});

test("branch names", () => {
  assert.equal(branchFor({ kind: "jira", key: "MERLIN-2330", title: "Inflexions des noms composés" }), "MERLIN-2330-inflexions-des-noms-composes");
  assert.equal(branchFor({ kind: "issue", number: 5355, title: "Inflections dans la recherche" }), "5355-inflections-dans-la-recherche");
  assert.equal(branchFor({ kind: "free", title: "Ma super idée" }), "ma-super-idee");
});

test("query kinds", () => {
  assert.deepEqual(parseQuery(""), { kind: "empty" });
  assert.deepEqual(parseQuery("  "), { kind: "empty" });
  assert.deepEqual(parseQuery("merlin-2321"), { kind: "key", key: "MERLIN-2321" });
  assert.deepEqual(parseQuery("#5355"), { kind: "issue", number: 5355 });
  assert.deepEqual(parseQuery("https://github.com/softwarevidal/arthur/pull/5471"), { kind: "issue", number: 5471 });
  assert.deepEqual(parseQuery("https://github.com/o/r/issues/12#issuecomment-1"), { kind: "issue", number: 12 });
  assert.deepEqual(parseQuery("inflexions"), { kind: "text", text: "inflexions" });
});

test("jira projects from commit subjects, most frequent first", () => {
  const subjects = ["MERLIN-1: a", "MERLIN-2: b", "MERLIN-3: c", "APIREST-9: d", "Fix x", "ZAPI-1: y"];
  assert.deepEqual(jiraProjects(subjects), ["MERLIN"]);
  assert.deepEqual(jiraProjects(subjects, 1), ["MERLIN", "APIREST", "ZAPI"]);
});

test("jql for my tickets", () => {
  assert.equal(jql({ projects: ["MERLIN", "APIREST"], mine: true }),
    'project in ("MERLIN", "APIREST") AND assignee = currentUser() AND statusCategory != Done');
});

test("jql text is quoted and escaped, never a second clause", () => {
  const q = jql({ projects: ["MERLIN"], text: 'say "hi" \\ AND x' });
  assert.ok(q.includes('text ~ "say \\"hi\\" \\\\ AND x"'), q);
  assert.equal(q.match(/project in/g).length, 1);
  assert.ok(!/ORDER BY/i.test(q), "jira-cli adds its own ORDER BY: --order-by updated");
});

const jiraOne = { key: "MERLIN-2321", fields: { summary: "Uniformiser les URIs", status: { name: "Ouvert", statusCategory: { key: "new" } }, assignee: null } };

test("jira issues from list and view output", () => {
  const item = { kind: "jira", key: "MERLIN-2321", title: "Uniformiser les URIs", status: "Ouvert", category: "new", assignee: null, assigneeName: null, bug: false };
  assert.deepEqual(parseJiraIssues(JSON.stringify([jiraOne])), [item]);
  assert.deepEqual(parseJiraIssues(JSON.stringify(jiraOne)), [item]);
  const mine = { ...jiraOne, fields: { ...jiraOne.fields, assignee: { emailAddress: "me@x.fr" } } };
  assert.equal(parseJiraIssues(JSON.stringify([mine]))[0].assignee, "me@x.fr");
});

test("github issues", () => {
  assert.deepEqual(parseGhIssues('[{"number":5446,"title":"t","url":"u","assignees":[{"login":"jcgay"}]}]'),
    [{ kind: "issue", number: 5446, title: "t", url: "u", assignees: ["jcgay"], bug: false }]);
  assert.equal(parseGhIssues('{"number":1,"title":"t","url":"u","assignees":[]}').length, 1);
});

test("a github PR resumes on its own branch", () => {
  const [pr] = parseGhPr('{"number":5471,"title":"Update error_prone","url":"u","headRefName":"renovate/error-prone"}');
  assert.deepEqual(pr, { kind: "pr", number: 5471, title: "Update error_prone", url: "u", branch: "renovate/error-prone" });
  assert.equal(branchFor(pr), "renovate/error-prone");
  assert.deepEqual(existingWork(pr, [], [], new Set()), { branch: "renovate/error-prone", pr });
});

test("prompts", () => {
  assert.equal(promptFor({ kind: "jira", key: "MERLIN-2321", title: "T" }), "/superpowers:brainstorming MERLIN-2321 : T");
  assert.equal(promptFor({ kind: "issue", number: 1, url: "https://g/1", title: "T" }), "/superpowers:brainstorming https://g/1 : T");
  assert.equal(promptFor({ kind: "free", title: "idée" }), "/superpowers:brainstorming idée");
});

test("a bug, by its Jira type or its GitHub type or label, starts with systematic-debugging", () => {
  const [list] = parseJiraIssues(JSON.stringify([{ key: "M-1", fields: { summary: "T", issueType: { name: "Bug" } } }]));
  const [view] = parseJiraIssues(JSON.stringify({ key: "M-2", fields: { summary: "T", issuetype: { name: "Amélioration" } } }));
  assert.equal(promptFor(list), "/superpowers:systematic-debugging M-1 : T");
  assert.equal(promptFor(view), "/superpowers:brainstorming M-2 : T");
  const [label, type, feat, notBug] = parseGhIssues(JSON.stringify([
    { number: 1, title: "T", url: "u1", labels: [{ name: "bug" }] },
    { number: 2, title: "T", url: "u2", issueType: { name: "Bug" }, labels: [] },
    { number: 3, title: "T", url: "u3", labels: [{ name: "debugger" }] },
    { number: 4, title: "T", url: "u4", labels: [{ name: "not a bug" }] },
  ]));
  assert.equal(promptFor(label), "/superpowers:systematic-debugging u1 : T");
  assert.equal(promptFor(type), "/superpowers:systematic-debugging u2 : T");
  assert.equal(promptFor(feat), "/superpowers:brainstorming u3 : T");
  assert.equal(promptFor(notBug), "/superpowers:brainstorming u4 : T");
});

import { pickStartTransition, baseChoices, spaceIn } from "./lib.js";

const t = (name, to, cat) => ({ id: name, name, to: { name: to, statusCategory: { key: cat } } });
const merlin = [
  t("Selected for Development", "Selected for Development", "new"),
  t("Attente Validation", "En Validation PO", "indeterminate"),
  t("En validation", "En validation", "indeterminate"),
  t("In Progress", "En cours", "indeterminate"),
  t("Bloqué", "Bloqué", "indeterminate"),
  t("Invalid", "Invalid", "done"),
  t("Done Dev", "Done Dev", "indeterminate"),
];

test("the start transition is the in-progress one, not any indeterminate", () => {
  assert.equal(pickStartTransition(merlin).name, "In Progress");
  assert.equal(pickStartTransition([t("Bloqué", "Bloqué", "indeterminate"), t("Open", "Ouvert", "new")]), null);
  assert.equal(pickStartTransition([t("Démarrer", "En Cours", "indeterminate")]).name, "Démarrer");
  assert.equal(pickStartTransition([t("In Progress", "En cours", "done")]), null);
});

const jira = { kind: "jira", key: "MERLIN-2321", title: "T" };

test("existing work: an open PR titled with the key wins", () => {
  const pr = { number: 9, title: "MERLIN-2321: Accept pack", headRefName: "x" };
  assert.deepEqual(existingWork(jira, [], [pr], new Set()), { branch: "x", pr });
});

test("existing work: newest undelivered branch, never backup/ nor a longer key", () => {
  const branches = ["backup/MERLIN-2321", "MERLIN-23210-other", "MERLIN-2321-old", "MERLIN-2321"];
  assert.deepEqual(existingWork(jira, branches, [], new Set(["MERLIN-2321-old"])), { branch: "MERLIN-2321", pr: null });
  assert.equal(existingWork(jira, branches, [], new Set(["MERLIN-2321-old", "MERLIN-2321"])), null);
});

test("existing work for issues and free work", () => {
  const issue = { kind: "issue", number: 5355, title: "T" };
  assert.equal(existingWork(issue, ["15355-x", "5355-inflections"], [], new Set()).branch, "5355-inflections");
  assert.equal(existingWork({ kind: "free", title: "x" }, ["x"], [], new Set()), null);
});

test("base choices: the default branch, then sprint branches", () => {
  assert.deepEqual(baseChoices("master", ["origin/HEAD", "origin/master", "origin/sprint-la-search", "origin/sprint-old", "origin/feature"]),
    ["master", "sprint-la-search", "sprint-old"]);
});

test("spaceIn: the space with a terminal in the checkout", () => {
  const spaces = [{ id: "s1", folder: "/r", tabs: [{ id: "t1" }] }, { id: "s2", folder: "/w/a", tabs: [{ id: "t2" }] }];
  assert.deepEqual(spaceIn("/w/a", ["/r", "/w/a"], [{ tab: "t2", cwd: "/w/a/sub" }], spaces), { space: spaces[1], tab: "t2" });
});

test("spaceIn: a nested checkout is not its parent", () => {
  const spaces = [{ id: "s1", folder: "/r", tabs: [{ id: "t1" }] }];
  assert.deepEqual(spaceIn("/r", ["/r", "/r/.claude/worktrees/a"], [{ tab: "t1", cwd: "/r/.claude/worktrees/a" }], spaces), { space: spaces[0], tab: null });
});

test("spaceIn: a space on another machine does not count", () => {
  const spaces = [{ id: "s1", folder: "/w/a", machine: "m", tabs: [{ id: "t1" }] }];
  assert.equal(spaceIn("/w/a", ["/w/a"], [{ tab: "t1", cwd: "/w/a" }], spaces), null);
});

test("spaceIn: a space started in the folder with no terminal there", () => {
  const spaces = [{ id: "s1", folder: "/w/a", tabs: [{ id: "t1" }] }];
  assert.deepEqual(spaceIn("/w/a", ["/w/a"], [{ tab: "t1", cwd: "/elsewhere" }], spaces), { space: spaces[0], tab: null });
});

import { clipboardIsText } from "./lib.js";

test("clipboard: plain text only, as osascript's clipboard info lists it", () => {
  assert.equal(clipboardIsText("«class utf8», 15, «class ut16», 32, string, 15, Unicode text, 30"), true);
  assert.equal(clipboardIsText(""), true);
  assert.equal(clipboardIsText("«class PNGf», 1024, TIFF picture, 4096"), false);
  assert.equal(clipboardIsText("«class furl», 40, «class utf8», 20"), false);
  assert.equal(clipboardIsText("«class RTF », 300, «class utf8», 15, string, 15"), false);
});

test("a colleague's ticket keeps their name when Jira hides their email", () => {
  const theirs = { ...jiraOne, fields: { ...jiraOne.fields, assignee: { emailAddress: null, displayName: "Charles Metivier" } } };
  const [item] = parseJiraIssues(JSON.stringify([theirs]));
  assert.equal(item.assignee, null);
  assert.equal(item.assigneeName, "Charles Metivier");
  assert.equal(parseJiraIssues(JSON.stringify([jiraOne]))[0].assigneeName, null);
});

test("jiraOf: Jira from config.json, an error only when the file is missing or unreadable", async () => {
  const { jiraOf, CONFIG_ERROR } = await import("./lib.js");
  assert.equal(CONFIG_ERROR, "~/.config/herdr-app/config.json absent ou invalide : lance yadm alt");
  assert.deepEqual(jiraOf(null), { jira: null, error: CONFIG_ERROR });
  assert.deepEqual(jiraOf("{"), { jira: null, error: CONFIG_ERROR });
  assert.deepEqual(jiraOf('{"owners":["a"]}'), { jira: null, error: null });
  assert.deepEqual(jiraOf('{"jira":{"url":"u","me":"m"}}'), { jira: { url: "u", me: "m" }, error: null });
});

test("parseQuery without Jira: a key-shaped text is text", () => {
  assert.deepEqual(parseQuery("utf-8", false), { kind: "text", text: "utf-8" });
  assert.deepEqual(parseQuery("ABC-12"), { kind: "key", key: "ABC-12" });
});

test("jiraOf: a jira entry without url or me is no Jira", async () => {
  const { jiraOf } = await import("./lib.js");
  assert.deepEqual(jiraOf('{"jira":{"url":"u"}}'), { jira: null, error: null });
  assert.deepEqual(jiraOf('{"jira":{"url":"u","me":""}}'), { jira: null, error: null });
});

test("queryOf finds a ticket, a PR or an issue inside an Ardoise task title", () => {
  assert.equal(queryOf("corriger MERLIN-1234 NPE", ["MERLIN"]), "MERLIN-1234");
  assert.equal(queryOf("passer à JDK-21 et UTF-8", ["MERLIN"]), "passer à JDK-21 et UTF-8"); // not a project of the repo
  assert.equal(queryOf("corriger MERLIN-1234 NPE"), "corriger MERLIN-1234 NPE"); // no Jira
  assert.equal(queryOf("relire https://github.com/o/r/pull/5526 vite"), "https://github.com/o/r/pull/5526");
  assert.equal(queryOf("voir #5471 demain"), "#5471");
  assert.equal(queryOf("revue de soup"), "revue de soup");
  assert.equal(queryOf("Tickets de Charles : https://vidalgroup.slack.com/archives/D3BMMUUF5/p1796134131415049"), "Tickets de Charles : https://vidalgroup.slack.com/archives/D3BMMUUF5/p1796134131415049");
});

test("switchedPath reads wt switch's JSON", () => {
  assert.equal(switchedPath('{"action":"created","branch":"b","path":"/w/b"}\n'), "/w/b");
  assert.equal(switchedPath(""), null);
  assert.equal(switchedPath("not json"), null);
  assert.equal(switchedPath('{"action":"existing"}'), null);
});

test("errorLine prefers wt's ✗ line", () => {
  assert.equal(errorLine("◎ Running pre-start user:copy @ /w\n✗ pre-start project:boom failed\n↳ hint"), "✗ pre-start project:boom failed");
  assert.equal(errorLine("fatal: bad ref\nmore"), "fatal: bad ref");
  assert.equal(errorLine(""), null);
  assert.equal(errorLine(undefined), null);
});

test("readableOf: same as the PR panel's", () => {
  assert.equal(readableOf("#cc241d", "#282c34"), "#e07c77");
  assert.equal(readableOf("#ffffff", "#282c34"), "#ffffff");
});
