// Which listening TCP ports belong to which space. Pure: fed with command output.

// `lsof -nP -iTCP -sTCP:LISTEN -Fpcn` → Map pid → Set of ports.
export function parseListeners(out) {
  const byPid = new Map();
  let pid = null;
  for (const line of out.split("\n")) {
    if (line[0] === "p") pid = Number(line.slice(1));
    else if (line[0] === "n" && pid) {
      const port = Number(line.slice(line.lastIndexOf(":") + 1));
      // shortcut: ephemeral ports (daemons, IDE helpers) are dropped; a dev server on one won't show.
      if (port > 0 && port < 32768) (byPid.get(pid) ?? byPid.set(pid, new Set()).get(pid)).add(port);
    }
  }
  return byPid;
}

// `lsof -Fpcn` → Map pid → command name (`java`, `node`): who holds a port.
export function parseCommands(out) {
  const commands = new Map();
  let pid = null;
  for (const line of out.split("\n")) {
    if (line[0] === "p") pid = Number(line.slice(1));
    else if (line[0] === "c" && pid) commands.set(pid, line.slice(1));
  }
  return commands;
}

// `ps -axo pid=,ppid=,args=` → Map pid → ppid (the args column is ignored).
export function parseParents(out) {
  const parents = new Map();
  for (const line of out.trim().split("\n")) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    if (pid) parents.set(pid, ppid);
  }
  return parents;
}

// `ps -axo pid=,ppid=,args=` → Map pid → command line: tells two `java` of one space apart.
export function parseArgs(out) {
  const args = new Map();
  for (const line of out.split("\n")) {
    const m = line.match(/^\s*(\d+)\s+\d+\s(.*)$/);
    if (m) args.set(Number(m[1]), m[2].trim());
  }
  return args;
}

// `lsof -a -d cwd -Fn -p ...` → Map pid → cwd.
export function parseCwds(out) {
  const cwds = new Map();
  let pid = null;
  for (const line of out.split("\n")) {
    if (line[0] === "p") pid = Number(line.slice(1));
    else if (line[0] === "n" && pid) cwds.set(pid, line.slice(1));
  }
  return cwds;
}

// `lsof -a -d 1 -Ftn -p ...` → Map pid → { type, name } of its standard output (CHR /dev/ttys019, REG a file, PIPE).
export function parseStdouts(out) {
  const stdouts = new Map();
  let pid = null, type = null;
  for (const line of out.split("\n")) {
    if (line[0] === "p") pid = Number(line.slice(1));
    else if (line[0] === "t") type = line.slice(1);
    else if (line[0] === "n" && pid) stdouts.set(pid, { type, name: line.slice(1) });
  }
  return stdouts;
}

// `lsof -Fn -p <daemons>` → Map pid → the Gradle daemon's own log, daemon-<pid>.out.log: it holds the
// console of the JVMs it forks (bootRun, runTomcat), whose output only reaches it through a pipe.
export function parseDaemonLogs(out) {
  const logs = new Map();
  let pid = null;
  for (const line of out.split("\n")) {
    if (line[0] === "p") pid = Number(line.slice(1));
    else if (line[0] === "n" && pid && line.endsWith(`/daemon-${pid}.out.log`)) logs.set(pid, line.slice(1));
  }
  return logs;
}

// Where a listener's console goes: { terminal } (a Herdr terminal among its ancestors, its output on a tty),
// { file } (redirected to a file, or its Gradle daemon's log), else null.
// terminals: Map shell pid → terminal address.
export function logOf(pid, { parents, stdouts, daemonLogs, terminals }) {
  const out = stdouts.get(pid);
  if (out?.type === "CHR" && out.name.startsWith("/dev/tty")) {
    for (let p = pid, hops = 0; p > 1 && hops < 64; p = parents.get(p), hops++) {
      if (terminals.has(p)) return { terminal: terminals.get(p) };
    }
    return null;
  }
  if (out?.type === "REG") return { file: out.name };
  const daemon = daemonLogs.get(parents.get(pid));
  return daemon ? { file: daemon } : null;
}

// The space a listener belongs to: a terminal among its ancestors (npm run dev), else the
// space whose folder holds its working folder, deepest first (a JVM forked by the Gradle
// daemon is no descendant, but runs in the worktree). shells: Map pid → space id;
// roots: [{ folder, space }].
export function spaceOf(pid, { parents, shells, cwds, roots }) {
  for (let p = pid, hops = 0; p > 1 && hops < 64; p = parents.get(p), hops++) {
    if (shells.has(p)) return shells.get(p);
  }
  const cwd = cwds.get(pid);
  if (!cwd) return null;
  const hit = roots
    .filter((r) => cwd === r.folder || cwd.startsWith(r.folder + "/"))
    .sort((a, b) => b.folder.length - a.folder.length)[0];
  return hit?.space ?? null;
}

// The processes started from a Herdr terminal (shells: Map shell pid → space id), the shells left out:
// where a server forked away from its terminal (bootRun by the Gradle daemon) may still have its launcher.
export function underShells(parents, shells) {
  const under = [];
  for (const pid of parents.keys()) {
    if (shells.has(pid)) continue;
    for (let p = parents.get(pid), hops = 0; p > 1 && hops < 64; p = parents.get(p), hops++) {
      if (shells.has(p)) { under.push(pid); break; }
    }
  }
  return under;
}

// The space of a server no terminal is an ancestor of, from a process of a terminal running in the same
// folder: an agent's `./gradlew bootRun` client waits there while the daemon's JVM serves the port.
// cwds: Map pid → cwd of underShells' processes.
export function spaceByCwd(cwd, { parents, shells, cwds }) {
  for (const [pid, c] of cwds) {
    if (c !== cwd) continue;
    for (let p = pid, hops = 0; p > 1 && hops < 64; p = parents.get(p), hops++) {
      if (shells.has(p)) return shells.get(p);
    }
  }
  return null;
}

// A server whose workers share its socket (nginx, gunicorn, node cluster) lists each worker on its port:
// keep the process whose parent does not hold that port too, so one row, one curl, and Arrêter hits the master.
// found: [{ pid, port, ... }]; parents: Map pid → ppid.
export function dropWorkers(found, parents) {
  const holders = new Set(found.map((f) => `${f.pid}:${f.port}`));
  return found.filter((f) => !holders.has(`${parents.get(f.pid)}:${f.port}`));
}

// curl's verdict on http://127.0.0.1:<port>/ → "up" | "starting".
// Not HTTP at all (a database: empty reply, 52/56) still counts as up: the port is open.
export function health(httpCode, exitCode) {
  if (exitCode === 52 || exitCode === 56) return "up";
  const code = Number(httpCode);
  return code > 0 && code < 500 ? "up" : "starting";
}

// Whether the ps and lsof-cwd answers of an earlier round still place every listener: none of
// them is new, and they are younger than a minute (a parent that died, a cwd that moved).
export const REMAP_MS = 60000;
export function stillMapped(pids, mapped, now) {
  return Boolean(mapped) && now - mapped.at < REMAP_MS && [...pids].every((p) => mapped.pids.has(p));
}

// Which listeners curl asks this round, in every space (the ports panel lists them all): those
// whose state is unknown, still starting, or older than 30 s (a silent one too: no curl every round
// for a debugger). The others keep their last state.
// since: when the listener was first seen. previous: Map "pid:port" → { state, at, since }.
export const RECHECK_MS = 30000;
export function healthPlan(found, previous, now) {
  return found.map((f) => {
    const before = previous.get(`${f.pid}:${f.port}`);
    const ask = !before || before.state === "starting" || now - before.at >= RECHECK_MS;
    return { ...f, ask, state: before?.state ?? "starting", at: before?.at ?? 0, since: before?.since ?? now };
  });
}

// A port that still gives no HTTP answer a minute after it opened is no web server starting up
// (a debugger, an MCP or RPC server): "silent", not a dot that blinks forever.
export const SILENT_MS = 60000;
export function settle(state, since, now) {
  return state === "starting" && now - since >= SILENT_MS ? "silent" : state;
}
