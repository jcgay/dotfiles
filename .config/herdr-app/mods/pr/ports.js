// The ports panel (view "ports"): every local space's listening ports, from status-jc's shared("ports").
// Runs no lsof or curl: setShared re-renders it when status-jc publishes a change. Only open and kill.
// Design: ~/.config/herdr-app/docs/2026-12-06-ports-panel-design.md
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, run, spaces, shared, home } from "herdr";
import { portRows, stopState, STUCK_MS, processTip } from "./model.js";

const CONFIRM_MS = 4000; // « Arrêter » arms « Confirmer ? » this long, as the PR panel's squash
const NOTE_MS = 300000; // a failed kill stays under its row this long

export class Ports {
  constructor() {
    this.confirms = {}; // row id -> time of the first click
    this.notes = {}; // row id -> { text, at }
    this.stopping = {}; // row id -> when kill returned 0: « arrêt… », then « toujours là »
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

  render(_cx, t) {
    const now = Date.now();
    const published = shared("ports");
    const rows = portRows(published, spaces());
    const here = spaces().find((s) => s.active)?.id;
    const error = shared("ports-error");
    // A gone row takes its state along: a later process on the same pid:port starts clean.
    const live = new Set(rows.map((r) => r.id));
    for (const map of [this.confirms, this.notes, this.stopping]) for (const id of Object.keys(map)) if (!live.has(id)) delete map[id];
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
        .on_click((_e, cx) => {
          cx.stop_propagation();
          if (armed) this.kill(cx, r);
          else { this.confirms[r.id] = Date.now(); cx.timer.after(CONFIRM_MS + 50, (cx) => cx.notify()); }
          cx.notify();
        })
        .child(armed ? "Confirmer ?" : svg("mods/pane/close.svg").size(12));
      return v_flex().gap(2)
        .child(h_flex().gap(8).items_center()
          // A fixed cell: :4000 and :5173 differ in width, and the dots and space names must line up.
          .child(link(`ports-open-${r.id}`, `:${r.port}`, "Ouvrir dans le navigateur", () => exec("open", [`http://localhost:${r.port}/`])).w(44).flex_none())
          .child(dot(`ports-state-${r.id}`, stop === "stopping" ? "stopping" : r.state))
          // The shown space in bold: its ports are also in the status bar, the others are why this panel exists.
          .child(h_flex().flex_1().min_w(0).gap(6).items_center()
            .child(link(`ports-space-${r.id}`, r.spaceName, r.spaceId === here ? "Space affiché" : "Aller au space", () => run("space.select", { id: r.spaceId }))
              .min_w(0).truncate().when(r.spaceId === here, (e) => e.font_semibold())))
          .child(div().id(`ports-process-${r.id}`).flex_none().text_size(11).text_color(t.dim)
            .when(Boolean(processTip(r, home())), (e) => e.tooltip(processTip(r, home()))).child(r.command))
          .child(stopButton))
        .when(Boolean(note), (e) => e.child(div().pl(15).text_size(11).text_color(t.muted).child(note)));
    };

    const header = h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().child("Ports des spaces")).child(div().flex_1())
      .when(Boolean(error), (e) => e.child(div().id("ports-error").min_w(0).truncate().text_size(11).text_color(t.blocked)
        .tooltip(`Liste du dernier tour réussi. status-jc : ${error}`).child("liste figée")))
      .when(!error && rows.length > 0, (e) => e.child(div().text_size(11).text_color(t.dim).child(`${rows.length} port${rows.length > 1 ? "s" : ""}`)));
    return v_flex().id("ports").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border)
      .text_color(t.foreground).text_size(13)
      .child(header)
      .child(v_flex().id("ports-body").flex_1().min_h(0).overflow_y_scroll().p(14).gap(6).text_size(12)
        .children(rows.length ? rows.map(row) : [div().text_color(t.muted).child(published === undefined ? "Lecture des ports…" : "Aucun port ouvert dans les spaces de cet ordinateur (ports sous 32768).")]));
  }
}
