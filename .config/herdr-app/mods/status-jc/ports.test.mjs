// node --test ~/.config/herdr-app/mods/status-jc/ports.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseListeners, parseCommands, dropWorkers, parseArgs, parseStdouts, parseDaemonLogs, logOf, parseParents, parseCwds, spaceOf, health, stillMapped, healthPlan, REMAP_MS, RECHECK_MS, settle, SILENT_MS, underShells, spaceByCwd } from "./ports.js";

test("listeners dedupe IPv4/IPv6 and drop ephemeral ports", () => {
  const m = parseListeners("p10\nf5\nn*:8108\nf6\nn[::1]:8108\np11\nf3\nn127.0.0.1:52698\n");
  assert.deepEqual([...m.get(10)], [8108]);
  assert.equal(m.has(11), false);
});

test("a descendant of a space's shell belongs to it", () => {
  const parents = parseParents("  30    20\n  20    10\n  10     1\n");
  const shells = new Map([[10, "s1"]]);
  assert.equal(spaceOf(30, { parents, shells, cwds: new Map(), roots: [] }), "s1");
});

test("otherwise the deepest folder holding its cwd wins", () => {
  const cwds = parseCwds("p40\nfcwd\nn/src/arthur/.claude/worktrees/a/karadoc\n");
  const roots = [{ folder: "/src/arthur", space: "main" }, { folder: "/src/arthur/.claude/worktrees/a", space: "agent" }];
  assert.equal(spaceOf(40, { parents: new Map(), shells: new Map(), cwds, roots }), "agent");
  assert.equal(spaceOf(40, { parents: new Map(), shells: new Map(), cwds: new Map([[40, "/src/arthurx"]]), roots }), null);
});

test("health", () => {
  assert.equal(health("200", 0), "up");
  assert.equal(health("404", 0), "up");
  assert.equal(health("503", 0), "starting");
  assert.equal(health("000", 28), "starting");
  assert.equal(health("000", 52), "up");
});

test("stillMapped reuses ps and lsof while no listener is new, for a minute", () => {
  const mapped = { at: 1000, pids: new Set([1, 2]) };
  assert.equal(stillMapped(new Set([1]), mapped, 2000), true);
  assert.equal(stillMapped(new Set([1, 3]), mapped, 2000), false);
  assert.equal(stillMapped(new Set([1]), mapped, 1000 + REMAP_MS), false);
  assert.equal(stillMapped(new Set([1]), null, 2000), false);
});

test("healthPlan asks every space, and an up port every 30 s", () => {
  const previous = new Map([["1:8080", { state: "up", at: 1000 }], ["2:3000", { state: "starting", at: 1000 }]]);
  const found = [{ pid: 1, port: 8080, space: "a" }, { pid: 2, port: 3000, space: "a" }, { pid: 3, port: 5000, space: "b" }];
  const plan = (now) => healthPlan(found, previous, now).map((f) => [f.port, f.ask, f.state]);
  assert.deepEqual(plan(2000), [[8080, false, "up"], [3000, true, "starting"], [5000, true, "starting"]]);
  assert.deepEqual(plan(1000 + RECHECK_MS)[0], [8080, true, "up"]);
  // A silent port waits like an up one.
  const silent = new Map([["1:5005", { state: "silent", at: 1000 }]]);
  assert.equal(healthPlan([{ pid: 1, port: 5005, space: "a" }], silent, 2000)[0].ask, false);
  assert.equal(healthPlan([{ pid: 1, port: 5005, space: "a" }], silent, 1000 + RECHECK_MS)[0].ask, true);
  // A new pid on the same port is asked again.
  assert.equal(healthPlan([{ pid: 9, port: 8080, space: "a" }], previous, 2000)[0].ask, true);
});

test("healthPlan keeps when a listener was first seen", () => {
  const previous = new Map([["1:8080", { state: "starting", at: 1000, since: 500 }]]);
  const plan = healthPlan([{ pid: 1, port: 8080 }, { pid: 2, port: 3000 }], previous, 2000);
  assert.deepEqual(plan.map((f) => f.since), [500, 2000]);
});

test("settle: a port without HTTP answer a minute on is silent", () => {
  assert.equal(settle("starting", 0, SILENT_MS - 1), "starting");
  assert.equal(settle("starting", 0, SILENT_MS), "silent");
  assert.equal(settle("up", 0, SILENT_MS * 2), "up");
});

test("parseCommands keeps each listener's command name", () => {
  const m = parseCommands("p10\ncjava\nf5\nn*:8080\np11\ncnode\nf3\nn*:3000\n");
  assert.equal(m.get(10), "java");
  assert.equal(m.get(11), "node");
});

test("dropWorkers keeps a server's master, not the workers sharing its port", () => {
  const parents = new Map([[11, 10], [12, 10], [10, 1], [20, 1]]);
  const found = [{ pid: 10, port: 80 }, { pid: 11, port: 80 }, { pid: 12, port: 80 }, { pid: 20, port: 80 }, { pid: 11, port: 9000 }];
  // 20 is no child of 10: another process on the same port (IPv4 / IPv6) keeps its row.
  assert.deepEqual(dropWorkers(found, parents).map((f) => `${f.pid}:${f.port}`), ["10:80", "20:80", "11:9000"]);
});

test("parseArgs keeps each process's command line, and parseParents still reads its ppid", () => {
  const out = "  10     1 /usr/bin/java -jar build/libs/api.jar --server.port=8080\n  11    10 node  server.js\n";
  assert.equal(parseArgs(out).get(10), "/usr/bin/java -jar build/libs/api.jar --server.port=8080");
  assert.equal(parseArgs(out).get(11), "node  server.js");
  assert.equal(parseParents(out).get(11), 10);
});

test("parseStdouts reads each process's standard output, parseDaemonLogs each Gradle daemon's own log", () => {
  const std = parseStdouts("p10\nf1\ntCHR\nn/dev/ttys019\np11\nf1\ntREG\nn/tmp/app.log\np12\nf1\ntPIPE\nn->0xabc\n");
  assert.deepEqual(std.get(10), { type: "CHR", name: "/dev/ttys019" });
  assert.deepEqual(std.get(11), { type: "REG", name: "/tmp/app.log" });
  assert.equal(std.get(12).type, "PIPE");
  const logs = parseDaemonLogs("p25\nn/Users/me/.gradle/daemon/9.9.2/daemon-24.out.log\nn/Users/me/.gradle/daemon/9.9.2/daemon-25.out.log\np26\nn/x.jar\n");
  assert.equal(logs.get(25), "/Users/me/.gradle/daemon/9.9.2/daemon-25.out.log");
  assert.equal(logs.has(26), false);
});

test("logOf: the launching terminal, else the file it writes to, else its Gradle daemon's log", () => {
  const parents = new Map([[10, 9], [9, 8], [11, 1], [12, 25], [13, 1], [14, 3]]);
  const stdouts = new Map([
    [10, { type: "CHR", name: "/dev/ttys019" }], [11, { type: "REG", name: "/tmp/app.log" }],
    [12, { type: "PIPE", name: "->0xabc" }], [13, { type: "CHR", name: "/dev/null" }], [14, { type: "CHR", name: "/dev/ttys004" }],
  ]);
  const ctx = { parents, stdouts, daemonLogs: new Map([[25, "/g/daemon-25.out.log"]]), terminals: new Map([[8, "t1fx"]]) };
  assert.deepEqual(logOf(10, ctx), { terminal: "t1fx" });
  assert.deepEqual(logOf(11, ctx), { file: "/tmp/app.log" });
  assert.deepEqual(logOf(12, ctx), { file: "/g/daemon-25.out.log" });
  assert.equal(logOf(13, ctx), null); // /dev/null
  assert.equal(logOf(14, ctx), null); // a tty no Herdr terminal owns
  assert.equal(logOf(99, ctx), null);
});

test("underShells: every process below a Herdr shell, not the shell nor the rest", () => {
  const parents = new Map([[10, 1], [20, 10], [30, 20], [40, 1]]);
  assert.deepEqual(underShells(parents, new Map([[10, "s1"]])).sort(), [20, 30]);
});

test("spaceByCwd: the space of a terminal process in the server's folder, else null", () => {
  const parents = new Map([[10, 1], [20, 10], [40, 1]]);
  const shells = new Map([[10, "qa"]]);
  const cwds = new Map([[20, "/w/app-candidate"]]);
  assert.equal(spaceByCwd("/w/app-candidate", { parents, shells, cwds }), "qa");
  assert.equal(spaceByCwd("/w/other", { parents, shells, cwds }), null);
});
