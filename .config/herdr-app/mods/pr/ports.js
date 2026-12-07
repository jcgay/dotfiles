// The ports panel (view "ports"): every local space's listening ports, from status-jc's shared("ports").
// Runs no lsof or curl: setShared re-renders it when status-jc publishes a change. Only open and kill, and Logs.
// Keyboard as the watch list: ⌘⇧K (tabs-jc stamps shared("ports-focus")) or a click gives it the keys.
// Design: ~/.config/herdr-app/docs/2026-12-06-ports-panel-design.md
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { exec, run, spaces, shared, home, focused } from "herdr";
import { portRows, stopState, STUCK_MS, processTip, portMatches, moveSel } from "./model.js";

const CONFIRM_MS = 4000; // the ✕ arms « Confirmer ? » this long, as the PR panel's squash
const NOTE_MS = 300000; // a failed kill stays under its row this long

export class Ports {
  constructor(cx) {
    this.confirms = {}; // row id -> time of the first click
    this.notes = {}; // row id -> { text, at }
    this.stopping = {}; // row id -> when kill returned 0: « arrêt… », then « toujours là »
    this.handle = cx.focus_handle(); this.sel = null; this.focusAsked = null;
    this.scroll = ScrollHandle.new();
    this.query = InputState.new({ placeholder: "Filtrer (/) : port, space, process" });
    this.queryFocused = false;
    this.query.on("change", (_e, cx) => { this.sel = null; this.scroll.scroll_to_item(0); cx.notify(); });
    this.query.on("focus", (_e, cx) => { this.queryFocused = true; cx.notify(); });
    this.query.on("blur", (_e, cx) => { this.queryFocused = false; cx.notify(); });
    // Enter in the field opens the first match, as Enter on the watch's filter does.
    this.query.on("submit", () => { const r = this.shownRows?.[0]; if (r) this.open(r); });
  }

  open(r) { exec("open", [`http://localhost:${r.port}/`]); }
  go(r) { run("space.select", { id: r.spaceId }); }
  // Its console: the terminal that started it, peeked over the tab; else a new tab following the file it writes to
  // (its own log, or its Gradle daemon's, which also holds the builds run before it: the last 200 lines only).
  logs(r) {
    if (r.log?.terminal) run("terminal.peek", { terminal: r.log.terminal });
    else if (r.log?.file) run("terminal.open", { argv: ["tail", "-n", "200", "-F", r.log.file], name: `logs :${r.port}` });
  }
  // The ✕ or x: the first press arms « Confirmer ? », the second within CONFIRM_MS kills.
  stopPress(cx, r) {
    if (this.stopping[r.id] && stopState(this.stopping[r.id], Date.now()) === "stopping") return;
    if (Date.now() - (this.confirms[r.id] ?? 0) < CONFIRM_MS) this.kill(cx, r);
    else { this.confirms[r.id] = Date.now(); cx.timer.after(CONFIRM_MS + 50, (cx) => cx.notify()); }
  }

  kill(cx, r) {
    delete this.confirms[r.id];
    cx.spawn(async (cx) => {
      // SIGTERM: the server can close cleanly; status-jc drops the row at its next round.
      const res = await exec("kill", [String(r.pid)]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (res.code !== 0) this.notes[r.id] = { text: `kill ${r.pid} : ${(res.stderr || `code ${res.code}`).trim().split("\n")[0]}`, at: Date.now() };
      else { this.stopping[r.id] = Date.now(); delete this.notes[r.id]; cx.timer.after(STUCK_MS + 50, (cx) => cx.notify()); }
      cx.notify();
    });
  }

  // Back to the focused terminal; release() would free the handle that track_focus still uses.
  backToTerminal() { const f = focused(); if (f?.pane) run("pane.focus", { pane: f.pane }); }

  render(cx, t, shown) {
    const now = Date.now();
    const published = shared("ports");
    const all = portRows(published, spaces());
    const query = this.query.value().trim();
    const rows = all.filter((r) => portMatches(r, query));
    this.shownRows = rows;
    const here = spaces().find((s) => s.active)?.id;
    const error = shared("ports-error");
    // A gone row takes its state along: a later process on the same pid:port starts clean.
    const live = new Set(all.map((r) => r.id));
    for (const map of [this.confirms, this.notes, this.stopping]) for (const id of Object.keys(map)) if (!live.has(id)) delete map[id];
    if (this.sel && !rows.some((r) => r.id === this.sel)) this.sel = null;

    // ⌘⇧K opened the panel (tabs-jc stamps shared("ports-focus")): take the keys, once per stamp and only while fresh.
    const asked = shared("ports-focus") ?? null;
    if (shown && asked !== this.focusAsked) {
      this.focusAsked = asked;
      if (asked && now - asked < 3000) cx.timer.after(30, () => this.handle.focus());
    }
    const keyboard = shown && (this.handle.is_focused() || this.queryFocused);
    // Closed while it held the keys: give them back to the terminal, as Escape does.
    if (!shown && (this.handle.is_focused() || this.queryFocused)) {
      this.sel = null; this.queryFocused = false;
      cx.timer.after(0, () => this.backToTerminal());
    }

    const DOT_TIP = { up: "Répond", starting: "Démarre : pas encore de réponse HTTP", stopping: "Arrêt en cours" };
    const dot = (id, state) => (state === "up" ? div().bg(t.done)
      : div().border_1().border_color(t.working).loop("opacity", { from: 0.3, to: 1, period: 1200 }))
      .id(id).size(7).rounded(4).flex_none().tooltip(DOT_TIP[state]).accessibility_label(DOT_TIP[state]);
    // Underlined on hover, as a link: the port opens the browser, the space goes there.
    const link = (id, text, tip, onClick) => div().id(id).cursor_pointer().hover((s) => s.text_color(t.accent).underline())
      .role("link").tooltip(tip).accessibility_label(`${tip} : ${text}`).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); }).child(text);

    const row = (r) => {
      const armed = now - (this.confirms[r.id] ?? 0) < CONFIRM_MS;
      const stop = stopState(this.stopping[r.id], now);
      const note = stop === "stuck" ? "Toujours là après 10 s : SIGTERM ignoré, ou relancé par un superviseur (nodemon, devtools, bootRun)."
        : this.notes[r.id] && now - this.notes[r.id].at < NOTE_MS ? this.notes[r.id].text : null;
      // A ✕ at rest, as the CI panel's row icons: the word « Arrêter » on every row outweighed the ports.
      // Armed, it says « Confirmer ? » in full: the second click kills.
      const stopTip = `Arrêter ${r.command || "le process"} (kill ${r.pid})`;
      const stopButton = stop === "stopping" ? div().flex_none().h(20).px(4).text_size(11).text_color(t.dim).child("arrêt…")
        : h_flex().id(`ports-kill-${r.id}`).flex_none().h(20).items_center().justify_center().rounded(4).text_size(11)
        .when(armed, (e) => e.px(4)).when(!armed, (e) => e.w(20))
        .text_color(armed ? t.blocked : t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(armed ? t.blocked : t.foreground))
        .tooltip(armed ? "Cliquer encore pour arrêter" : stopTip).accessibility_label(armed ? "Confirmer l'arrêt" : stopTip)
        .on_click((_e, cx) => { cx.stop_propagation(); this.stopPress(cx, r); cx.notify(); })
        .child(armed ? "Confirmer ?" : svg("mods/pane/close.svg").size(12));
      const logsTip = r.log?.terminal ? "Logs : son terminal (l)" : `Logs : suivre ${r.log?.file?.split("/").pop()} (l)`;
      const logsButton = h_flex().id(`ports-logs-${r.id}`).flex_none().w(20).h(20).items_center().justify_center().rounded(4)
        .text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(logsTip).accessibility_label(logsTip)
        .on_click((_e, cx) => { cx.stop_propagation(); this.logs(r); cx.notify(); })
        .child(svg("mods/workspace-chrome/file-text.svg").size(12));
      return v_flex().gap(2).px(6).py(3).rounded(6).when(r.id === this.sel, (e) => e.bg(t.selected))
        .child(h_flex().gap(8).items_center()
          // A fixed cell: :4000 and :5173 differ in width, and the dots and space names must line up.
          .child(link(`ports-open-${r.id}`, `:${r.port}`, "Ouvrir dans le navigateur (Entrée)", () => this.open(r)).w(44).flex_none())
          .child(dot(`ports-state-${r.id}`, stop === "stopping" ? "stopping" : r.state))
          // The shown space in bold: its ports are also in the status bar, the others are why this panel exists.
          .child(h_flex().flex_1().min_w(0).gap(6).items_center()
            .child(link(`ports-space-${r.id}`, r.spaceName, r.spaceId === here ? "Space affiché" : "Aller au space (g)", () => this.go(r))
              .min_w(0).truncate().when(r.spaceId === here, (e) => e.font_semibold())))
          .child(div().id(`ports-process-${r.id}`).flex_none().text_size(11).text_color(t.dim)
            .when(Boolean(processTip(r, home())), (e) => e.tooltip(processTip(r, home()))).child(r.command))
          .when(Boolean(r.log), (e) => e.child(logsButton))
          .child(stopButton))
        .when(Boolean(note), (e) => e.child(div().pl(15).text_size(11).text_color(t.muted).child(note)));
    };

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
      if (k === "up" || k === "down") this.pick(rows, this.sel, k === "up" ? -1 : 1);
      else if (k === "/") this.query.focus();
      else if (k === "enter" && r) this.open(r);
      else if (k === "g" && r) this.go(r);
      else if (k === "l" && r?.log) this.logs(r);
      else if (k === "x" && r) this.stopPress(cx, r);
      else if (k === "escape") this.backToTerminal();
      else return;
      cx.stop_propagation(); cx.notify();
    };

    const count = query ? `${rows.length} / ${all.length}` : `${all.length} port${all.length > 1 ? "s" : ""}`;
    const header = h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().child("Ports des spaces")).child(div().flex_1())
      .when(Boolean(error), (e) => e.child(div().id("ports-error").min_w(0).truncate().text_size(11).text_color(t.blocked)
        .tooltip(`Liste du dernier tour réussi. status-jc : ${error}`).child("liste figée")))
      .when(!error && all.length > 0, (e) => e.child(div().text_size(11).text_color(t.dim).child(count)));
    // The panel's own mouse down takes the keyboard for the list (track_focus below): a click in the field stops there.
    const filterField = h_flex().id("ports-filter").gap(6).items_center().mx(14).mt(10).h(28).px(8).rounded(6).flex_none()
      .border_1().border_color(this.queryFocused ? t.accent : t.border)
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.query.focus(); })
      .child(svg("mods/workspace-chrome/search.svg").size(12).flex_none().text_color(t.dim))
      .child(Input.new(this.query).flex_1().min_w(0).text_size(12).text_color(t.foreground));
    const empty = published === undefined ? "Lecture des ports…"
      : all.length === 0 ? "Aucun port ouvert dans les spaces de cet ordinateur (ports sous 32768)."
      : `Aucun port ne correspond à « ${query} ».`;
    // Only while it holds the keys: the panel otherwise stays a plain list.
    const keysHint = div().px(14).pb(10).flex_none().text_size(11).text_color(t.dim)
      .child("↑↓ choisir · Entrée ouvrir · g aller au space · l logs · x x arrêter · / filtrer · Échap terminal");
    // The accent border says the list holds the keyboard, as the watch's.
    return v_flex().id("ports").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1()
      .border_color(keyboard ? t.accent : t.border).text_color(t.foreground).text_size(13)
      .track_focus(this.handle).on_key_down(onKey).on_mouse_down("left", () => this.handle.focus())
      .child(header)
      // Five rows read at a glance: the field shows past that, or once the list has the keys (/ must reach it), or while it filters.
      .when(all.length > 5 || (keyboard && all.length > 0) || Boolean(query), (e) => e.child(filterField))
      .child(v_flex().id("ports-body").flex_1().min_h(0).overflow_y_scroll().track_scroll(this.scroll).px(8).py(10).gap(2).text_size(12)
        .children(rows.length ? rows.map(row) : [div().px(6).text_color(t.muted).child(empty)]))
      .when(keyboard, (e) => e.child(keysHint));
  }

  pick(rows, from, delta) {
    this.sel = moveSel(rows.map((r) => r.id), from, delta);
    const i = rows.findIndex((r) => r.id === this.sel);
    if (i >= 0) this.scroll.scroll_to_item(i);
  }
}
