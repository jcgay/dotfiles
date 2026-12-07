import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, panes, terminals, theme, run, window, keys, exec, home, shared, setShared, setBadge, readTextFile, appHome } from "herdr";
import { parseListeners, parseCommands, dropWorkers, parseArgs, parseStdouts, parseDaemonLogs, logOf, parseParents, parseCwds, spaceOf, health, stillMapped, healthPlan, settle, underShells, spaceByCwd } from "./ports.js";
import { round } from "./watcher.js";
import { waitingOnMe, parseConfig, CONFIG_ERROR, violetOf } from "./watch.js";
import { mergeRound } from "./merger.js";
import { openRound } from "./opener.js";
import { squashRound } from "./squasher.js";
import { usageWindows, resetLabel } from "./usage.js";
import { step, clickCommand } from "./alerts.js";

const WATCH = "pr-watch";
const NOW = "pr-watch-now"; // the PR panel's ↻ asks for a round now
const ROUND_MS = 120000;
const STUCK_MS = 600000; // a round still running after this may await an exec that never came back (seen across a Mac sleep): the next one starts, and takes over once the lease is 4 min old
// Agents as last seen, for the macOS notifications: module scope is shared by every copy of this mod,
// so a change notifies once however many copies look.
let seen = null;
const FRESH = { on: false, prs: {}, error: null, at: 0, paused: [] }; // the PR panel's switch turns it on

// macOS notifications for my agents (alerts.js). None while Herdr is in front: its own toasts show there.
function alertAgents(list) {
  const r = step(seen, list, Date.now());
  seen = r.seen;
  if (window()?.active) return;
  for (const a of r.alerts) // -group: a newer notification of the same agent replaces the older one
    exec("terminal-notifier", ["-title", a.title, ...(a.subtitle ? ["-subtitle", a.subtitle] : []), "-message", a.message, "-group", a.address, "-activate", "dev.herdr.app", "-execute", clickCommand(a, `${home()}/.local/bin/herdr-app`)]).catch(() => {});
}

function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

// workspace-status, plus the ports the shown space's programs listen on.

// A listener without a space worth showing: its folder is in a git checkout (git also answers inside .git,
// where wt puts a removed worktree) or no longer exists. Asked once per pid while mapped (the round's ps and lsof) lasts.
async function isStray(mapped, pid, cwd) {
  if (!cwd || cwd === "/") return false;
  const known = (mapped.strays ??= new Map());
  if (!known.has(pid)) {
    const git = await exec("git", ["-C", cwd, "rev-parse", "--git-dir"], { timeout: 4000 }).catch(() => null);
    const gone = git?.code !== 0 && (await exec("test", ["-d", cwd], { timeout: 4000 }).catch(() => null))?.code === 1;
    known.set(pid, git?.code === 0 || gone);
  }
  return known.get(pid);
}

// A command line for the ports panel: a JVM's classpath runs to kilobytes, so without it, then its start (the
// tooltip) and its end (the main class the panel names the row after, before the program's own arguments).
// The pr mod's model.js has a copy, for its check before a kill (a mod cannot import another's files).
const clip = (args) => {
  const short = args.replace(/(\s-(?:cp|classpath|-class-path)\s)\S+/, "$1…");
  return short.length > 500 ? `${short.slice(0, 200)} … ${short.slice(-300)}` : short;
};

// A listener no space claims, run from a folder where a process of a Herdr terminal also runs: that terminal's
// space (an agent's QA server, forked by the Gradle daemon, while its gradlew client waits). The terminals'
// processes' folders are read once per mapped, and only when such a listener shows up.

async function adoptedSpace(mapped, cwd, shells) {
  if (!cwd || cwd === "/" || cwd === home()) return null;
  if (!mapped.termCwds) {
    const pids = underShells(mapped.parents, shells);
    const out = pids.length ? await exec("lsof", ["-a", "-d", "cwd", "-Fn", "-p", pids.join(",")], { timeout: 4000 }).catch(() => null) : null;
    mapped.termCwds = parseCwds(out?.stdout ?? "");
  }
  return spaceByCwd(cwd, { parents: mapped.parents, shells, cwds: mapped.termCwds });
}

export default class WorkspaceStatus extends View {
  init(_props, cx) {
    this.ports = []; // [{ pid, port, space (null: a stray outside any space), state: "up" | "starting" | "silent", at, since }]
    this.mapped = null; // the last ps and lsof-cwd answers: { at, pids, parents, cwds }
    cx.timer.every(5000, (cx) => { this.refresh(cx); this.readUsage(cx); });
    cx.timer.every(2000, () => alertAgents(agents())); // timers run while the window is hidden; render may not
    this.refresh(cx);
    this.readUsage(cx);
    // The PR watch lives here: this bar is always shown, the PR panel is not.
    // nextAt: when the timer runs the next round, for the panel's "tour dans X" (a ↻ round does not move it).
    this.nextAt = Date.now() + 60000;
    cx.timer.after(60000, (cx) => { this.nextAt = Date.now() + 60000; this.watch(cx); });
    cx.timer.every(ROUND_MS, (cx) => { this.nextAt = Date.now() + ROUND_MS; this.watch(cx); });
    // ↻ (PR panel): picked up within 5 s, or once the running round ends (it may have read GitHub before the click).
    cx.timer.every(5000, (cx) => { if (shared(NOW) && !this.watching) { setShared(NOW, null); this.watch(cx); } });
    // Armed merges (PR panel): checked every minute, a merge should follow the end of a build closely.
    cx.timer.every(60000, (cx) => this.merge(cx));
    // "Travailler dessus" (PR panel): picked up within 5 s, the watch round waits 2 min.
    cx.timer.every(5000, (cx) => this.open(cx));
    // Squash button (PR panel): same pace as the openings.
    cx.timer.every(5000, (cx) => this.squash(cx));
  }

  // Claude's usage, written by ~/.claude/statusline-command.sh at each response of any session.
  // Unreadable or half-parsed: keep the last good value. Redraw only when the file changed.
  readUsage(cx) {
    cx.spawn(async (cx) => {
      const text = await readTextFile(`${home()}/.cache/claude-usage.json`).catch(() => null);
      if (!text || text === this.usageText) return;
      try { this.usage = JSON.parse(text); this.usageText = text; cx.notify(); } catch { /* keep the last value */ }
    });
  }

  // ~/.config/herdr-app/config.json, read at each round: a `yadm alt` applies without a restart.
  // Without it no loop touches GitHub: it would act on whatever account gh is logged in to.
  async config() {
    return parseConfig(await readTextFile(`${appHome()}/config.json`).catch(() => null));
  }

  squash(cx) {
    if (this.squashing) return;
    this.squashing = true;
    this.squashId ??= `${Date.now()}-${Math.random()}`;
    cx.spawn(async () => {
      try {
        if ((await this.config()).error) return;
        await squashRound(this.squashId);
      } catch (e) {
        console.log("squash:", e?.message ?? e);
      } finally {
        this.squashing = false;
      }
    });
  }

  open(cx) {
    if (this.opening) return;
    this.opening = true;
    this.openId ??= `${Date.now()}-${Math.random()}`;
    cx.spawn(async () => {
      try {
        if ((await this.config()).error) return;
        await openRound(this.openId);
      } catch (e) {
        console.log("open:", e?.message ?? e);
      } finally {
        this.opening = false;
      }
    });
  }

  merge(cx) {
    if (this.merging) return;
    this.merging = true;
    this.mergeLease ??= `${Date.now()}-${Math.random()}`;
    cx.spawn(async () => {
      try {
        if ((await this.config()).error) return;
        await mergeRound(this.mergeLease);
      } catch (e) {
        console.log("merge:", e?.message ?? e);
      } finally {
        this.merging = false;
      }
    });
  }

  // Rounds run while the watch is off too: the panel stays fresh, decide launches nothing.
  watch(cx) {
    if (this.watching && Date.now() - this.watching < STUCK_MS) return;
    const started = Date.now();
    this.watching = started;
    cx.spawn(async () => {
      let next;
      try {
        const { config, error } = await this.config();
        next = error ? { ...(shared(WATCH) ?? FRESH), error: CONFIG_ERROR, at: Date.now() } : await round(shared(WATCH) ?? FRESH, this, config.owners);
      } catch (e) {
        next = { ...(shared(WATCH) ?? FRESH), error: e?.message ?? String(e), at: Date.now() };
      }
      // A round replaced after STUCK_MS still writes if it kept the lease (slow, not stuck): round() returns null otherwise.
      if (this.watching === started) this.watching = false;
      // null: another round holds the lease. The panel's switch, pauses and agent count may have changed during the round: keep them.
      if (next) {
        // paused is never pruned: the search only sees PRs updated within 7 days, a quiet paused PR would lose its pause.
        const cur = shared(WATCH);
        // running (set by round() once it holds the lease) and next: the panel's header.
        setShared(WATCH, { ...next, on: cur?.on ?? next.on, paused: cur?.paused ?? next.paused ?? [], maxAgents: cur?.maxAgents ?? next.maxAgents, running: false, every: ROUND_MS, next: this.nextAt });
      }
    });
  }

  // lsof finds the listeners, their parents or folder name the space, curl says if they answer.
  refresh(cx) {
    // Asked while a round runs (a space switch): run again after it, or the new space waits for the next tick.
    if (this.busy) { this.again = true; return; }
    this.busy = true; this.again = false;
    cx.spawn(async (cx) => {
      try {
        const listen = await exec("lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcn"], { timeout: 4000 });
        this.portsError = null;
        const byPid = parseListeners(listen.stdout);
        if (byPid.size === 0) { this.ports = []; this.mapped = null; return; }
        const commands = parseCommands(listen.stdout);
        // The same listeners as last round: their parents and folders have not moved.
        const pids = new Set(byPid.keys());
        if (!stillMapped(pids, this.mapped, Date.now())) {
          const list = [...pids].join(",");
          const [ps, cwd, std] = await Promise.all([
            exec("ps", ["-axo", "pid=,ppid=,args="], { timeout: 4000 }),
            exec("lsof", ["-a", "-d", "cwd", "-Fn", "-p", list], { timeout: 4000 }),
            exec("lsof", ["-a", "-d", "1", "-Ftn", "-p", list], { timeout: 4000 }),
          ]);
          // Only the listeners' command lines are kept: a JVM's runs to kilobytes.
          const args = parseArgs(ps.stdout);
          const parents = parseParents(ps.stdout);
          // The Gradle daemons that forked a listener: their log holds its console (the ports panel's Logs).
          const daemons = [...new Set([...pids].map((p) => parents.get(p)).filter((pp) => args.get(pp)?.includes("GradleDaemon")))];
          const held = daemons.length ? await exec("lsof", ["-a", "-Fn", "-p", daemons.join(",")], { timeout: 4000 }) : { stdout: "" };
          this.mapped = { at: Date.now(), pids, parents, args: new Map([...pids].map((p) => [p, args.get(p)])), cwds: parseCwds(cwd.stdout), stdouts: parseStdouts(std.stdout), daemonLogs: parseDaemonLogs(held.stdout) };
        }
        const shells = new Map();
        const shellTerminals = new Map();
        for (const t of terminals()) if (t.pid && t.labels?.["herdr.space"]) { shells.set(t.pid, t.labels["herdr.space"]); shellTerminals.set(t.pid, t.address); }
        const logCtx = { parents: this.mapped.parents, stdouts: this.mapped.stdouts, daemonLogs: this.mapped.daemonLogs, terminals: shellTerminals };
        const roots = [];
        for (const s of spaces()) {
          if (s.machine) continue; // lsof only sees this computer
          const tabs = new Set(s.tabs.map((t) => t.id));
          for (const p of panes()) if (tabs.has(p.tab) && p.cwd && p.cwd !== home()) roots.push({ folder: p.cwd, space: s.id });
        }
        const ctx = { parents: this.mapped.parents, shells, cwds: this.mapped.cwds, roots };
        const found = [];
        for (const [pid, ports] of byPid) {
          const cwd = this.mapped.cwds.get(pid) ?? "";
          // No space: published (space null) only when it runs in a git checkout or a folder since deleted,
          // the server a removed worktree left behind; the system's listeners (sync, Docker, keybase) stay out.
          const space = spaceOf(pid, ctx) ?? (await isStray(this.mapped, pid, cwd) ? await adoptedSpace(this.mapped, cwd, shells) : undefined);
          if (space !== undefined) for (const port of ports) found.push({ pid, port, space, command: commands.get(pid) ?? "", args: clip(this.mapped.args.get(pid) ?? ""), cwd, log: logOf(pid, logCtx) });
        }
        found.sort((a, b) => a.port - b.port);
        const servers = dropWorkers(found, this.mapped.parents);
        // curl every space's ports (the ports panel lists them all); rebuilt from this round's listeners, so a gone one is dropped.
        const previous = new Map(this.ports.map((p) => [`${p.pid}:${p.port}`, p]));
        this.ports = await Promise.all(healthPlan(servers, previous, Date.now()).map(async ({ ask, ...f }) => {
          if (!ask) return f;
          const r = await exec("curl", ["-s", "-o", "/dev/null", "-w", "%{http_code}", "-m", "2", `http://127.0.0.1:${f.port}/`], { timeout: 4000 }).catch(() => null);
          return { ...f, state: r ? health(r.stdout.trim(), r.code) : "starting", at: Date.now() };
        }));
        this.ports = this.ports.map((f) => ({ ...f, state: settle(f.state, f.since, Date.now()) }));
      } catch (e) {
        console.log("ports:", e?.message ?? e);
        // The last list stays published: the ports panel says it is no longer current.
        this.portsError = String(e?.message ?? e);
      } finally {
        // The ports panel (pr, view "ports") reads them; setShared re-renders every mod, so only on a change.
        const list = this.ports.map(({ pid, port, space, command, args, cwd, log, state }) => ({ pid, port, space, command, args, cwd, log, state }));
        const text = JSON.stringify(list);
        if (text !== this.published) { this.published = text; setShared("ports", list); }
        // Against the shared value, not a field: shared state outlives a restart, and an error kept there would stay.
        if ((this.portsError ?? null) !== (shared("ports-error") ?? null)) setShared("ports-error", this.portsError ?? null);
        this.busy = false;
        if (this.again) this.refresh(cx);
        cx.notify();
      }
    });
  }

  // The palette key as actually bound, not a hardcoded one; without a
  // binding the hint stays useful ("commands") instead of lying.
  hint(t) {
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const key = formatShortcut(b?.keys, window()?.platform === "macos");
    return key ? `${key}  commandes` : "commandes";
  }

  render(cx) {
    const t = theme();
    const space = spaces().find(s => s.active);
    // Another space: its ports are curled now, not at the next tick.
    if (cx && space?.id !== this.space) { this.space = space?.id; this.refresh(cx); }
    const list = agents();
    alertAgents(list);
    const needs = list.filter(a => a.status === "blocked").length;
    // PRs the watch gave up on, or whose armed merge GitHub refused: only the PR panel listed them.
    const mine = waitingOnMe(shared(WATCH)?.prs, shared("pr-merge")).length;
    // The Dock icon shows both counts; setBadge only when it changes (it is not kept across restarts).
    const badge = needs + mine > 0 ? String(needs + mine) : null;
    if (badge !== this.badge) { this.badge = badge; setBadge(badge); }
    const shown = this.ports.filter((p) => p.space === space?.id);
    const now = Date.now();
    const usage = usageWindows(this.usage, now);
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    // A silent port is no link, as in the ports panel: nothing for a browser.
    const port = (p) => h_flex().id(`port-${p.port}`).gap(5).items_center()
      .when(p.state !== "silent", (e) => e.hover((s) => s.text_color(t.foreground)).on_click(() => exec("open", [`http://localhost:${p.port}/`])))
      .child(`:${p.port}`)
      .child(p.state === "up" ? div().size(6).rounded(3).bg(t.done)
        // silent: open, but no HTTP answer a minute on (a debugger, an MCP server); still, not blinking.
        : p.state === "silent" ? div().size(6).rounded(3).border_1().border_color(t.dim)
        : div().size(6).rounded(3).border_1().border_color(t.working).loop("opacity", { from: 0.3, to: 1, period: 1200 }));
    return h_flex().size_full().px(14).gap(16).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted)
      // This computer is the usual case: only a remote space names its machine.
      .when(Boolean(space?.machine), el => el.child(label("server", space.machine)))
      .when(Boolean(space?.branch), el => el.child(label("branch", space.branch)))
      .child(h_flex().gap(6).items_center().child(div().size(6).rounded(3).bg(t.dim)).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
        .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`· ${needs} t'attend${needs > 1 ? "ent" : ""}`))))
      // Violet as « à toi » in the PR panel (text from ansi13, legible; the dot from ansi5); red stays for an agent that waits on me.
      .when(mine > 0, el => el.child(h_flex().id("yours").gap(6).items_center().text_color(violetOf(t.ansi13)).cursor_pointer().hover((s) => s.opacity(0.8))
        .tooltip("Ouvrir la surveillance des PR")
        // Same as ⌘⇧U and the tab button (tabs-jc): the watch list takes the keyboard.
        .on_click(() => { run("layout.select", { stack: "panel-body", child: "watch" }); run("layout.show", { id: "panel" }); setShared("watch-focus", Date.now()); })
        .child(div().size(6).rounded(3).bg(violetOf(t.ansi5))).child(`${mine} PR à toi`)))
      .when(usage.length > 0, el => el.child(h_flex().id("claude-usage").gap(6).items_center()
        .tooltip(usage.map((w) => `Claude ${w.name === "5h" ? "5 heures" : "7 jours"} : ${w.pct} %${w.reset ? ` jusqu'à ${resetLabel(w.reset, now)}` : ""}${w.full ? `, plein vers ${resetLabel(w.full, now)} au rythme actuel` : w.end != null ? `, ~${w.end} % au reset au rythme actuel` : ""}`).join("\n"))
        // "Claude  5 h 6 % jusqu'à 10:40 · semaine 11 %": a label per window and a separator, not figures run together.
        .child(div().text_color(t.dim).child("Claude"))
        .children(usage.flatMap((w, i) => [
          ...(i > 0 ? [div().text_color(t.dim).child("·")] : []),
          h_flex().gap(4).items_center()
            .child(div().text_color(t.dim).child(w.name === "5h" ? "5 h" : "semaine"))
            .child(div().text_color(w.pct >= 90 ? t.blocked : w.pct >= 70 ? t.working : t.muted).child(`${w.pct} %`))
            .when(w.name === "5h" && Boolean(w.reset), el => el.child(div().text_color(t.dim).child(`jusqu'à ${resetLabel(w.reset, now)}`)))
            // Where the pace leads: the time it runs out, else the share used at the reset.
            .when(Boolean(w.full), el => el.child(div().text_color(t.blocked).child(`plein ~${resetLabel(w.full, now)}`)))
            .when(!w.full && w.end != null, el => el.child(div().text_color(w.end >= 90 ? t.working : t.dim).child(`→ ~${w.end} %`))),
        ]))))
      .child(div().flex_1())
      .when(shown.length > 0, el => el.child(h_flex().gap(12).items_center().children(shown.map(port))))
      .child(div().id("palette").text_color(t.dim).on_click(() => run("app.palette")).child(this.hint(t)));
  }
}
