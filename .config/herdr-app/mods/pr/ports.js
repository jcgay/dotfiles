// The ports panel (view "ports"): every local space's listening ports, from status-jc's shared("ports").
// Runs no lsof or curl: setShared re-renders it when status-jc publishes a change. Only open and kill, and Logs.
// Keyboard as the watch list: ⌘⇧K (tabs-jc stamps shared("ports-focus")) or a click gives it the keys.
// Design: ~/.config/herdr-app/docs/2026-12-06-ports-panel-design.md
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { exec, run, spaces, shared, home, focused, settings } from "herdr";
import { processRows, mainPort, stopState, STUCK_MS, processTip, portMatches, moveSel, pidCheck, killNote, processName, readableOf } from "./model.js";

const tilde = (path, home) => (path && home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path ?? "");

const CONFIRM_MS = 4000; // the ✕ arms « Confirmer ? » this long, as the PR panel's squash
const NOTE_MS = 300000; // a failed kill stays under its row this long
const FLASH_MS = 4000; // « java arrêté » stays in the header this long once its row is gone

export class Ports {
  constructor(cx) {
    this.confirms = {}; // row id (pid), or `space:<id>` for a group's Arrêter tout -> time of the first click
    this.fading = {}; // same keys -> the confirms time whose fade has started
    this.notes = {}; // row id -> { text, at }
    this.stopping = {}; // row id -> { at: when kill returned 0, label }: « arrêt… », then « toujours là » and Forcer
    this.flash = null; // { text, at }: the last stop that went through, said in the header
    this.error = null; this.errorSince = null; this.errorOpen = false; // « liste figée »: since when, its reason unfolded
    this.handle = cx.focus_handle(); this.sel = null; this.focusAsked = null;
    this.byKeys = false; // the list took the keys from ⌘⇧K, not from a click: only then the filter field shows unasked
    this.scroll = ScrollHandle.new();
    this.query = InputState.new({ placeholder: "Filtrer (/) : port, space, process" });
    this.queryFocused = false;
    this.query.on("change", (_e, cx) => { this.sel = null; this.selIndex = 0; this.scroll.scroll_to_item(0); cx.notify(); });
    this.query.on("focus", (_e, cx) => { this.queryFocused = true; cx.notify(); });
    this.query.on("blur", (_e, cx) => { this.queryFocused = false; cx.notify(); });
    // Enter in the field opens the first match, as Enter on the watch's filter does.
    this.query.on("submit", () => { const port = this.shownRows?.[0] && mainPort(this.shownRows[0]); if (port) this.open(port); });
  }

  open(port) { exec("open", [`http://localhost:${port}/`]); }
  // Its space; a stray has none: a new one on its folder (refused by Herdr when the folder is gone).
  go(r) {
    if (r.spaceId) run("space.select", { id: r.spaceId });
    else if (r.cwd) run("space.new", { folder: r.cwd, name: r.cwd.split("/").pop() });
  }
  // Its console: the terminal that started it, peeked over the tab; else a new tab following the file it writes to
  // (its own log, or its Gradle daemon's, which also holds the builds run before it: the last 200 lines only).
  logs(r) {
    if (r.log?.terminal) run("terminal.peek", { terminal: r.log.terminal });
    else if (r.log?.file) {
      // Its tab when one is already open in the shown space: a second l goes back to it, not a second tail.
      const name = `logs ${processName(r) || r.pid}`;
      const open = spaces().find((s) => s.active)?.tabs.find((t) => t.named && t.name === name);
      if (open) run("tab.select", { id: open.id });
      else run("terminal.open", { argv: ["tail", "-n", "200", "-F", r.log.file], name });
    }
  }
  // The ✕ or x: the first press arms « Confirmer ? », the second within CONFIRM_MS kills; once SIGTERM was
  // ignored (stuck), the same two presses send SIGKILL. Never from a frozen list: its pids may be stale.
  stopPress(cx, r) {
    if (this.error) return;
    const stop = stopState(this.stopping[r.id]?.at, Date.now());
    if (stop === "stopping") return;
    if (Date.now() - (this.confirms[r.id] ?? 0) < CONFIRM_MS) this.kill(cx, r, stop === "stuck");
    else this.arm(cx, r.id);
  }
  // A group's Arrêter tout: the same two presses, then every process of the group not already stopping; a stuck one
  // gets SIGKILL, as from its own ✕.
  stopAllPress(cx, key, group) {
    if (this.error) return;
    if (Date.now() - (this.confirms[key] ?? 0) < CONFIRM_MS) {
      delete this.confirms[key];
      for (const r of group) { const stop = stopState(this.stopping[r.id]?.at, Date.now()); if (stop !== "stopping") this.kill(cx, r, stop === "stuck"); }
    }
    else this.arm(cx, key);
  }
  // Armed, the words fade over CONFIRM_MS: drawn whole first, then their fading target (a transition runs on a change).
  arm(cx, key) {
    const at = this.confirms[key] = Date.now();
    cx.timer.after(30, (cx) => { this.fading[key] = at; cx.notify(); });
    cx.timer.after(CONFIRM_MS + 50, (cx) => cx.notify());
  }
  // The armed words of key: their own id, so the fade starts fresh and the name comes back at once.
  armedWords(el, key) {
    const fading = this.fading[key] === this.confirms[key];
    return el.opacity(fading ? 0.6 : 1).transition("opacity", { duration: CONFIRM_MS - 30, easing: "linear" });
  }

  kill(cx, r, force = false) {
    delete this.confirms[r.id];
    const args = force ? ["-9", String(r.pid)] : [String(r.pid)];
    const stopped = () => {
      this.stopping[r.id] = { at: Date.now(), label: `${processName(r) || r.pid} ${r.ports.map((p) => `:${p.port}`).join(" ")}` };
      delete this.notes[r.id]; cx.timer.after(STUCK_MS + 50, (cx) => cx.notify());
    };
    cx.spawn(async (cx) => {
      // The list is up to 5 s old: the pid may be gone, or reused by another process since.
      const ps = await exec("ps", ["-o", "args=", "-p", String(r.pid)]).catch(() => null);
      const check = ps ? pidCheck(ps.stdout, r.args) : "same";
      if (check === "other") { this.notes[r.id] = { text: `Arrêt annulé : le pid ${r.pid} est maintenant un autre process.`, at: Date.now() }; cx.notify(); return; }
      if (check === "gone") { stopped(); cx.notify(); return; }
      // SIGTERM first: the server can close cleanly; status-jc drops the row at its next round.
      const res = await exec("kill", args).catch((e) => ({ code: 1, stderr: String(e) }));
      if (res.code !== 0) this.notes[r.id] = { text: killNote(res.stderr, res.code, args.join(" ")), at: Date.now() };
      else stopped();
      cx.notify();
    });
  }

  // Back to the focused terminal; release() would free the handle that track_focus still uses.
  backToTerminal() { const f = focused(); if (f?.pane) run("pane.focus", { pane: f.pane }); }

  render(cx, t, shown) {
    const now = Date.now(), alarm = readableOf(t.blocked, t.selected, t.background); // text only, on a picked row too; borders keep t.blocked
    const published = shared("ports");
    const all = processRows(published, spaces());
    const query = this.query.value().trim();
    const rows = all.filter((r) => portMatches(r, query));
    this.shownRows = rows;
    const here = spaces().find((s) => s.active)?.id;
    const error = shared("ports-error");
    // Since when the list is frozen: from the first render that saw this error, near enough to its round.
    if (error !== this.error) { this.error = error; this.errorSince = error ? now : null; this.errorOpen = false; }
    // « depuis N min » moves once a minute: one timer at a time, not one per render.
    if (error && !this.frozenTick) { this.frozenTick = true; cx.timer.after(60000, (cx) => { this.frozenTick = false; cx.notify(); }); }
    // What the sidebar draws before each space's name, as spaces-jc publishes it.
    const marks = shared("space.marks") ?? {};
    // A gone row takes its state along: a later process with the same pid starts clean.
    const live = new Set([...all.map((r) => r.id), ...all.map((r) => `space:${r.spaceId}`)]);
    // A stopping pid gone from what status-jc publishes (not only from the rows, which also drop a closed space's):
    // the stop went through, said a moment in the header.
    const running = new Set((published ?? []).map((p) => String(p.pid)));
    for (const [id, s] of Object.entries(this.stopping)) if (!live.has(id) && !running.has(id)) { this.flash = { text: `${s.label} arrêté`, at: now }; cx.timer.after(FLASH_MS + 50, (cx) => cx.notify()); }
    for (const map of [this.confirms, this.fading, this.notes, this.stopping]) for (const id of Object.keys(map)) if (!live.has(id)) delete map[id];
    // The picked row gone (stopped): the one now at its place, so x x goes on down the list.
    if (this.sel && !rows.some((r) => r.id === this.sel)) this.sel = rows[Math.min(this.selIndex ?? 0, rows.length - 1)]?.id ?? null;

    // ⌘⇧K opened the panel (tabs-jc stamps shared("ports-focus")): take the keys, once per stamp and only while fresh.
    const asked = shared("ports-focus") ?? null;
    if (shown && asked !== this.focusAsked) {
      this.focusAsked = asked;
      // With the first row picked: Enter, g, l and x act at once.
      if (asked && now - asked < 3000) {
        this.byKeys = true;
        cx.timer.after(30, (cx) => { this.handle.focus(); if (!this.sel) this.pick(this.shownRows ?? [], null, 1); cx.notify(); });
      }
    }
    const keyboard = shown && (this.handle.is_focused() || this.queryFocused);
    if (!keyboard) this.byKeys = false;
    // Closed while it held the keys: give them back to the terminal, as Escape does.
    if (!shown && (this.handle.is_focused() || this.queryFocused)) {
      this.sel = null; this.queryFocused = false;
      cx.timer.after(0, () => this.backToTerminal());
    }

    const DOT_TIP = { up: "Répond", starting: "Démarre : pas encore de réponse HTTP", silent: "Ouvert, sans réponse HTTP depuis 1 min (débogueur, MCP, base…)", stopping: "Arrêt en cours" };
    // Stopping blinks in the stop's red, apart from starting's ring.
    const dot = (id, state) => (state === "up" ? div().bg(t.done)
      : state === "silent" ? div().border_1().border_color(t.dim)
      : div().border_1().border_color(state === "stopping" ? t.blocked : t.working).loop("opacity", { from: 0.3, to: 1, period: state === "stopping" ? 600 : 1200 }))
      .id(id).size(7).rounded(4).flex_none().tooltip(DOT_TIP[state]).accessibility_label(DOT_TIP[state]);
    // Underlined on hover, as a link: the port opens the browser, the space goes there.
    const link = (id, text, tip, onClick) => div().id(id).cursor_pointer().hover((s) => s.text_color(t.accent).underline())
      .role("link").tooltip(tip).accessibility_label(`${tip} : ${text}`).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); }).child(text);
    // A port and its dot; a silent one is no link (nothing to open in a browser).
    const mono = settings().font_family ?? "JetBrains Mono";
    const portCell = (r, p, stopping) => {
      const state = stopping ? "stopping" : p.state;
      return h_flex().gap(5).items_center().flex_none()
        .child(dot(`ports-state-${r.id}-${p.port}`, state))
        // The terminal's font: a port is a number to read, and its digits line up from row to row.
        .child((p.state === "silent" ? div().text_color(t.muted).child(`:${p.port}`)
          : link(`ports-open-${r.id}-${p.port}`, `:${p.port}`, "Ouvrir dans le navigateur", () => this.open(p.port))).font_family(mono));
    };

    const row = (r) => {
      const armed = now - (this.confirms[r.id] ?? 0) < CONFIRM_MS;
      const stop = stopState(this.stopping[r.id]?.at, now);
      const failed = this.notes[r.id] && now - this.notes[r.id].at < NOTE_MS ? this.notes[r.id].text : null;
      const name = processName(r) || "le process";
      // 10 s is short for a JVM closing cleanly: not yet stopped, not « SIGTERM ignored ».
      const note = stop === "stuck" ? `Pas encore arrêté après 10 s. ${r.log ? "Ses logs (l) peuvent dire pourquoi ; " : ""}le ✕ rouge force l'arrêt (SIGKILL), sans le laisser fermer proprement.` : failed;
      // A ✕ at rest, as the CI panel's row icons: the word « Arrêter » on every row outweighed the ports.
      // Armed, the name's slot asks « Arrêter vite ? »: the target stays named at the second click.
      const portsText = r.ports.map((p) => `:${p.port}`).join(" ");
      const stopTip = error ? "Liste figée : arrêt désactivé, son pid peut avoir changé"
        : stop === "stuck" ? `Forcer l'arrêt de ${name} (kill -9 ${r.pid})`
        : `Arrêter ${name} (kill ${r.pid}) : ${r.ports.length > 1 ? `ses ports ${portsText}` : portsText}`;
      // A fixed 20px ✕ in every state, so nothing moves under the pointer between the two clicks: the words
      // (« Arrêter vite ? », « arrêt… ») take the process name's place. Red once stuck: the next stop is SIGKILL.
      const stopButton = h_flex().id(`ports-kill-${r.id}`).flex_none().w(20).h(20).items_center().justify_center().rounded(4)
        .when(stop === "stopping", (e) => e.opacity(0))
        .when(Boolean(error) && stop !== "stopping", (e) => e.opacity(0.4).tooltip(stopTip).accessibility_label(stopTip))
        .when(!error && stop !== "stopping", (e) => e.cursor_pointer().hover((s) => s.bg(t.hover).text_color(armed || stop === "stuck" ? alarm : t.foreground))
          .tooltip(armed ? `Cliquer encore pour arrêter ${name}` : stopTip).accessibility_label(armed ? `Confirmer l'arrêt de ${name}` : stopTip)
          .on_click((_e, cx) => { cx.stop_propagation(); this.stopPress(cx, r); cx.notify(); }))
        .text_color(armed || stop === "stuck" ? alarm : t.muted)
        .child(svg("mods/pane/close.svg").size(13));
      const processText = stop === "stopping" ? "arrêt…" : armed ? `${stop === "stuck" ? "Forcer" : "Arrêter"} ${name} ?` : name;
      const logsTip = r.log?.terminal ? "Logs : son terminal (l)" : `Logs : suivre ${r.log?.file?.split("/").pop()} (l)`;
      const logsButton = h_flex().id(`ports-logs-${r.id}`).flex_none().w(20).h(20).items_center().justify_center().rounded(4)
        .text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(logsTip).accessibility_label(logsTip)
        .on_click((_e, cx) => { cx.stop_propagation(); this.logs(r); cx.notify(); })
        .child(svg("mods/workspace-chrome/file-text.svg").size(13));
      // A click on the row picks it (the keys then act on it); hover answers the pointer, as the CI view's rows.
      // The pick shows only while the list holds the keys: elsewhere it would say where keys go that go elsewhere.
      const picked = keyboard && r.id === this.sel;
      return v_flex().id(`ports-row-${r.id}`).gap(2).px(6).py(3).rounded(6).when(picked, (e) => e.bg(t.selected))
        .when(!picked, (e) => e.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => { this.sel = r.id; this.selIndex = rows.findIndex((x) => x.id === r.id); cx.notify(); })
        .child(h_flex().gap(8).items_center()
          // Wrapped: a JVM with its app, management, debug and JMX ports does not fit beside the name.
          .child(h_flex().flex_1().min_w(0).flex_wrap().gap_x(12).gap_y(2).items_center().children(r.ports.map((p) => portCell(r, p, stop === "stopping"))))
          // At most 140px: a long name (codebase-memory-mcp) never squeezes the ports; the tooltip has it whole.
          .child(div().id(`ports-${armed ? "armed" : "process"}-${r.id}`).flex_none().max_w(140).truncate().text_size(11).text_color(armed ? alarm : t.muted)
            .when(armed, (e) => this.armedWords(e, r.id))
            // « arrêt… » says when it will end: the row goes at status-jc's next round.
            .when(stop === "stopping", (e) => e.tooltip("Signal envoyé : la ligne part au prochain tour de status-jc (toutes les 5 s)"))
            .when(stop !== "stopping" && Boolean(processTip(r, home())), (e) => e.tooltip(processTip(r, home()))).child(processText))
          // The logs slot is kept without logs: the process names end on one edge.
          .child(r.log ? logsButton : div().w(20).flex_none())
          .child(stopButton))
        // A stray has no space to name it: its folder says where it comes from. The picked row shows it too, and its
        // command line: what the tooltip says, for the keyboard.
        .when((r.spaceId === null || picked) && Boolean(r.cwd), (e) => e.child(div().pl(12).min_w(0).truncate().text_ellipsis_start().text_size(11).text_color(t.muted).child(tilde(r.cwd, home()))))
        .when(picked && Boolean(r.args), (e) => e.child(div().pl(12).min_w(0).truncate().text_size(11).text_color(t.muted).font_family(mono).child(r.args)))
        // A refused kill is an error; the stuck note explains.
        .when(Boolean(note), (e) => e.child(div().pl(12).text_size(11).text_color(note === failed ? alarm : t.muted).child(note)));
    };

    // A group's header: the space's mark and name (the shown one in bold), or « Hors space » for the strays,
    // and Arrêter tout once it holds two processes.
    const groupHeader = (first, group) => {
      const key = `space:${first.spaceId}`;
      const armed = now - (this.confirms[key] ?? 0) < CONFIRM_MS;
      // The sidebar's own mark: the repo's icon, the branch glyph of a worktree, else its letter on its color
      // (the accent until spaces-jc has published, or without spaces-jc in the layout).
      const m = marks[first.spaceId] ?? {};
      const mark = first.spaceId === null ? null
        : m.icon ? image(m.icon).size(16).flex_none().rounded(4)
        : m.tree ? svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)
        : h_flex().size(16).flex_none().rounded(4).bg(m.fill ?? t.accent).items_center().justify_center()
          .text_size(9.5).font_bold().text_color("#ffffff").child(m.letter ?? [...first.spaceName][0]?.toUpperCase() ?? "?");
      const name = first.spaceId === null
        ? div().id("ports-strays").text_color(alarm).tooltip("Ni space ni terminal ne les a lancés, depuis un dépôt git ou un dossier supprimé : un serveur oublié, un worktree retiré").child("Hors space")
        : link(`ports-space-${first.spaceId}`, first.spaceName, first.spaceId === here ? "Space affiché" : "Aller au space (g)", () => this.go(first))
          .min_w(0).truncate().when(first.spaceId === here, (e) => e.font_semibold());
      const stopAllTip = armed ? `Cliquer encore pour arrêter ${group.map((r) => processName(r)).join(", ")}` : `Arrêter ses ${group.length} process`;
      const stopAll = group.length > 1 && !error && h_flex().id(`ports-stopall-${armed ? "armed-" : ""}${first.spaceId}`).flex_none().h(20).px(4).items_center().rounded(4).text_size(11)
        .text_color(armed ? alarm : t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(armed ? alarm : t.foreground))
        .tooltip(stopAllTip).accessibility_label(stopAllTip)
        .on_click((_e, cx) => { cx.stop_propagation(); this.stopAllPress(cx, key, group); cx.notify(); })
        .when(armed, (e) => this.armedWords(e, key))
        .child(armed ? `Arrêter les ${group.length} ?` : "Arrêter tout");
      return h_flex().gap(6).px(6).pt(8).pb(2).items_center().text_size(12)
        .when(Boolean(mark), (e) => e.child(mark)).child(name).child(div().flex_1())
        .when(Boolean(stopAll), (e) => e.child(stopAll));
    };
    // Rows come sorted by group: a header before each run of one space.
    const body = [];
    rows.forEach((r, i) => {
      if (i === 0 || rows[i - 1].spaceId !== r.spaceId) body.push(groupHeader(r, rows.filter((x) => x.spaceId === r.spaceId)));
      body.push(row(r));
    });

    // ↑/↓ pick a row, Enter opens its port, g goes to its space, l shows its logs, x stops it (twice), / filters, Escape gives the keys back.
    const onKey = (e, cx) => {
      const k = e.keystroke, r = rows.find((x) => x.id === this.sel);
      // Typing in the filter field: its own keys, except Escape (clears it, then back to the list) and ↓ (to the list).
      if (this.queryFocused) {
        if (k === "escape" && this.query.value()) this.query.set_value("");
        else if (k === "escape" || k === "down") { this.handle.focus(); if (k === "down") this.pick(rows, null, 1); }
        else return;
        cx.stop_propagation(); cx.notify(); return;
      }
      // An arrow folds the help, as the watch's, so the picked row stays in sight.
      if (k === "up" || k === "down") { this.helpOpen = false; this.pick(rows, this.sel, k === "up" ? -1 : 1); }
      // The field may not be drawn yet (keys from a click): draw it, then focus it once laid out.
      else if (k === "/") { this.byKeys = true; cx.timer.after(30, () => this.query.focus()); }
      else if (k === "enter" && r && mainPort(r)) this.open(mainPort(r));
      else if (k === "g" && r && (r.spaceId || r.cwd)) this.go(r);
      // 1 to 9: that port of the row, when it answers or starts (a silent one is no link either).
      else if (/^[1-9]$/.test(k) && r?.ports[Number(k) - 1] && r.ports[Number(k) - 1].state !== "silent") this.open(r.ports[Number(k) - 1].port);
      // Shift-x: the group's Arrêter tout, when it has one.
      else if (k === "shift-x" && r && !error) {
        const group = rows.filter((x) => x.spaceId === r.spaceId);
        if (group.length > 1) this.stopAllPress(cx, `space:${r.spaceId}`, group);
      }
      else if (k === "l" && r?.log) this.logs(r);
      else if (k === "x" && r) this.stopPress(cx, r);
      // Escape undoes the nearest thing first: an armed stop, then the filter, then the keys go back to the terminal.
      else if (k === "escape" && r && now - (this.confirms[r.id] ?? 0) < CONFIRM_MS) delete this.confirms[r.id];
      else if (k === "escape" && r && now - (this.confirms[`space:${r.spaceId}`] ?? 0) < CONFIRM_MS) delete this.confirms[`space:${r.spaceId}`];
      else if (k === "escape" && this.query.value()) this.query.set_value("");
      else if (k === "escape") this.backToTerminal();
      else return;
      cx.stop_propagation(); cx.notify();
    };

    const portCount = (list) => list.reduce((n, r) => n + r.ports.length, 0);
    // Ports and processes both: a row is a process, Arrêter tout counts processes.
    const ports = portCount(all), count = query ? `${portCount(rows)} / ${ports} ports`
      : `${ports} port${ports > 1 ? "s" : ""}${all.length !== ports ? ` · ${all.length} process` : ""}`;
    const flash = this.flash && now - this.flash.at < FLASH_MS ? this.flash.text : null;
    const frozenFor = error ? Math.floor((now - this.errorSince) / 60000) : 0;
    // The « ? » help, as the watch's: what a dot, a group and each control mean, kept out of the list's way.
    // Text in muted, not dim: at 11px dim reads at 3:1.
    const section = (title) => div().pt(8).pb(2).font_semibold().text_color(t.muted).child(title.toUpperCase());
    const legend = (items) => v_flex().gap(4).children(items.map(([mark, text]) => h_flex().gap(8).items_start()
      .child(h_flex().w(44).flex_none().h(16).items_center().child(mark)).child(div().flex_1().min_w(0).text_color(t.muted).child(text))));
    const help = v_flex().gap(2).mx(6).mt(8).mb(4).p(10).rounded(8).bg(t.raised).text_size(11)
      .child(div().text_color(t.muted).child("Les ports ouverts par les programmes des spaces de cet ordinateur, une ligne par process (l'arrêter ferme tous ses ports), relus par status-jc toutes les 5 s."))
      .child(section("Points"))
      .child(legend([
        [dot("help-up", "up"), "répond en HTTP (ou une base : le port accepte la connexion)"],
        [dot("help-starting", "starting"), "démarre : pas encore de réponse"],
        [dot("help-silent", "silent"), "ouvert sans réponse HTTP depuis 1 min (débogueur, MCP) : pas un lien"],
        [dot("help-stopping", "stopping"), "arrêt en cours"],
      ]))
      .child(section("Groupes"))
      .child(legend([
        [div().text_color(alarm).child("Hors"), "Hors space : ni un space ni un terminal ne les a lancés, depuis un dépôt git ou un dossier supprimé (un serveur oublié, un worktree retiré)"],
        ["tout", "Arrêter tout, dans l'en-tête d'un groupe de deux process ou plus"],
      ]))
      .child(section("Clavier"))
      .child(legend([
        ["⌘⇧K", "ouvre le panneau et lui donne le clavier (un clic aussi)"],
        ["↑ ↓", "choisit une ligne"],
        ["⏎", "ouvre son port qui répond dans le navigateur ; 1 à 9 : son 1er, 2e… port"],
        ["g", "va à son space ; pour un process hors space, en ouvre un sur son dossier"],
        ["l", "ses logs : le terminal qui l'a lancé, sinon son fichier de log (l'onglet déjà ouvert, s'il y en a un)"],
        ["x x", "l'arrête (kill), deux fois en 4 s ; s'il est encore là après 10 s, kill -9 ; ⇧X deux fois : Arrêter tout de son groupe"],
        ["/", "filtre : port, space, process ou dossier"],
        ["Échap", "défait un arrêt armé, vide le filtre, puis rend le clavier au terminal"],
      ]));
    const header = h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().child("Ports des spaces")).child(div().flex_1())
      // Frozen: how long, and a click unfolds status-jc's reason under the header.
      .when(Boolean(error), (e) => e.child(div().id("ports-error").min_w(0).truncate().text_size(11).text_color(alarm).cursor_pointer()
        .tooltip(this.errorOpen ? "Replier la raison" : "Voir pourquoi")
        .on_click((_e, cx) => { cx.stop_propagation(); this.errorOpen = !this.errorOpen; cx.notify(); })
        .child(`liste figée${frozenFor ? ` · depuis ${frozenFor} min` : ""}`)))
      .when(!error && Boolean(flash), (e) => e.child(div().min_w(0).truncate().text_size(11).text_color(t.done).child(flash)))
      .when(!error && !flash && all.length > 0, (e) => e.child(div().text_size(11).text_color(t.muted).child(count)))
      .child(h_flex().id("ports-help").flex_none().w(20).h(20).items_center().justify_center().rounded(10).border_1().border_color(t.border).text_size(11).cursor_pointer()
        .text_color(this.helpOpen ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).tooltip(this.helpOpen ? "Masquer l'aide" : "Aide").accessibility_label(this.helpOpen ? "Masquer l'aide" : "Aide")
        .on_click((_e, cx) => { cx.stop_propagation(); this.helpOpen = !this.helpOpen; cx.notify(); }).child("?"));
    const errorNote = div().px(14).pt(8).text_size(11).text_color(alarm).child(`La liste est celle du dernier tour réussi. status-jc : ${error}`);
    // The panel's own mouse down takes the keyboard for the list (track_focus below): a click in the field stops there.
    const filterField = h_flex().id("ports-filter").gap(6).items_center().mx(14).mt(10).h(28).px(8).rounded(6).flex_none()
      .border_1().border_color(this.queryFocused ? t.accent : t.border)
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.query.focus(); })
      .child(svg("mods/workspace-chrome/search.svg").size(12).flex_none().text_color(t.dim))
      .child(Input.new(this.query).flex_1().min_w(0).text_size(12).text_color(t.foreground));
    const empty = published === undefined ? "Lecture des ports…"
      : all.length === 0 ? "Aucun port ouvert dans les spaces de cet ordinateur (ports sous 32768)."
      : `Aucun port ne correspond à « ${query} ». Échap pour effacer.`;
    // Only while it holds the keys, right under the last row where the eye is: the panel otherwise stays a plain list.
    // It wraps: at the side panel's width one line would cut off « Échap rendre la main », the way back to the terminal.
    // Text at 11px reads in muted (5.4:1 on the background); dim (3.1:1) is kept for icons.
    const keysHint = div().px(6).pt(10).text_size(11).text_color(t.muted)
      .child("↑↓ choisir · ⏎ ou 1-9 ouvrir · g space · l logs · x×2 arrêter (⇧X le groupe) · / filtrer · Échap rendre la main");
    // The accent border says the list holds the keyboard, as the watch's.
    return v_flex().id("ports").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1()
      .border_color(keyboard ? t.accent : t.border).text_color(t.foreground).text_size(13)
      .track_focus(this.handle).on_key_down(onKey).on_mouse_down("left", () => this.handle.focus())
      .child(header)
      .when(Boolean(error) && this.errorOpen, (e) => e.child(errorNote))
      // Five rows read at a glance: the field shows past that, when ⌘⇧K gave the list the keys, on / or while it filters.
      // Never on a click: the field would push the rows down under the pointer between press and release.
      .when(all.length > 5 || (this.byKeys && all.length > 0) || this.queryFocused || Boolean(query), (e) => e.child(filterField))
      // Frozen rows are no longer live: dimmed, not below readable (« liste figée » in red already says it).
      .child(v_flex().id("ports-body").when(Boolean(error), (e) => e.opacity(0.8)).flex_1().min_h(0).overflow_y_scroll().track_scroll(this.scroll).px(8).pb(10).pt(2).gap(2).text_size(12)
        .when(this.helpOpen, (e) => e.child(help))
        .children(rows.length ? body : [div().px(6).pt(8).text_color(t.muted).child(empty)])
        .when(keyboard && rows.length > 0, (e) => e.child(keysHint)));
  }

  pick(rows, from, delta) {
    this.sel = moveSel(rows.map((r) => r.id), from, delta);
    const i = rows.findIndex((r) => r.id === this.sel);
    this.selIndex = Math.max(i, 0);
    // The body's children are the help when open, then the rows with a header before each group: count them up to this row.
    const headers = rows.slice(0, i + 1).filter((r, j) => j === 0 || rows[j - 1].spaceId !== r.spaceId).length;
    if (i >= 0) this.scroll.scroll_to_item(i + headers + (this.helpOpen ? 1 : 0));
  }
}
