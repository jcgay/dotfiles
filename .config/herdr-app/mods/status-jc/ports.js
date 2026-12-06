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
// whose state is unknown, not up yet, or older than 30 s. The others keep their last state. previous: Map "pid:port" → { state, at }.
export const RECHECK_MS = 30000;
export function healthPlan(found, previous, now) {
  return found.map((f) => {
    const before = previous.get(`${f.pid}:${f.port}`);
    const ask = !before || before.state !== "up" || now - before.at >= RECHECK_MS;
    return { ...f, ask, state: before?.state ?? "starting", at: before?.at ?? 0 };
  });
}
