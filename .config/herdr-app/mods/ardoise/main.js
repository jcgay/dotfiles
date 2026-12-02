// ardoise: today's Ardoise tasks in the side panel; tick one done, go to its space, reopen it, or start work.
// Only the `ardoise` CLI, never its data file. Design: ~/.config/herdr-app/docs/2026-12-02-ardoise-panel-design.md

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, home, layout, run, theme, spaces, panes, openOverlay, checking } from "herdr";
import { parseTasks, spaceOf, arrange, actionOf, reopenArgv, openCount } from "./model.js";

const ARDOISE = "ardoise"; // in ~/.local/bin, on the PATH Herdr gives mods

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) { const found = find(child, id); if (found) return found; }
  return null;
}
// A hidden copy reads nothing: only while the panel shows this block.
function visible() {
  const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
  return Boolean(panel && !panel.hidden && body?.active === "ardoise");
}

const failure = (r, fallback) => (r.stderr ?? "").trim() || fallback;

export default class Ardoise extends View {
  init(_props, cx) {
    this.tasks = []; this.error = null; this.loading = false;
    this.doneError = null; // the last failed `ardoise done`: kept until the next tick or ↻, a read does not clear it
    this.alias = []; // [[~/dev, its real path]]: Ardoise stores real paths, panes report ~/dev ones
    this.folders = new Set(); // folders of herdr tasks without an open space that still exist
    this.ticking = new Set(); // ids ticked, `ardoise done` not answered yet
    this.seq = 0; // the latest read: an older one finishing last is dropped
    if (checking()) return;
    cx.spawn(async (cx) => {
      const dev = `${home()}/dev`, r = await exec("realpath", [dev]).catch(() => null);
      const real = r?.code === 0 ? r.stdout.trim() : "";
      if (real && real !== dev) { this.alias = [[dev, real]]; cx.notify(); }
    });
    // To follow what I tick in the Ardoise app itself.
    cx.timer.every(60000, (cx) => { if (visible()) this.read(cx); });
  }

  read(cx) {
    const id = ++this.seq;
    this.loading = true;
    cx.spawn(async (cx) => {
      const r = await exec(ARDOISE, ["list", "--json"], { timeout: 5000 }).catch((e) => ({ code: -1, stderr: e?.message ?? String(e) }));
      if (id !== this.seq) return;
      let tasks = null;
      try { if (r.code === 0) tasks = parseTasks(r.stdout); else this.error = failure(r, "ardoise list a échoué"); }
      catch (e) { this.error = e.message; }
      if (tasks) {
        // Rouvrir only for a folder still on disk (a removed worktree falls back to Commencer).
        const sp = spaces(), ps = panes();
        const wanted = [...new Set(tasks.filter((t) => t.context?.herdr?.folder && !spaceOf(t, sp, ps, this.alias)).map((t) => t.context.herdr.folder))];
        const d = wanted.length ? await exec("sh", ["-c", 'for d; do [ -d "$d" ] && echo "$d"; done; exit 0', "sh", ...wanted], { timeout: 5000 }).catch(() => null) : null;
        if (id !== this.seq) return;
        this.folders = new Set((d?.stdout ?? "").split("\n").filter(Boolean));
        this.tasks = tasks; this.error = null;
      }
      this.loading = false;
      cx.notify();
    });
  }

  done(task, cx) {
    this.ticking.add(task.id); this.doneError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await exec(ARDOISE, ["done", task.id], { timeout: 5000 }).catch((e) => ({ code: -1, stderr: e?.message ?? String(e) }));
      if (r.code === 0) task.status = "done"; // no flicker back to open until the read below lands
      this.ticking.delete(task.id);
      // Exit 1 may still end done once a just-launched app catches up: the next read says.
      if (r.code !== 0) this.doneError = failure(r, "ardoise done a échoué");
      this.read(cx);
    });
  }

  act(action, task, spaceId) {
    if (action === "aller") return run("space.select", { id: spaceId });
    if (action === "rouvrir") {
      run("space.new", { folder: task.context.herdr.folder, machine: "" }); // the folder is on this computer, whatever space is shown
      return run("pane.split", { direction: "down", argv: reopenArgv(task) });
    }
    openOverlay({ mod: "projects", kind: "dialog", width: 520, height: 420, props: { pick: { text: task.title } } });
  }

  render(cx) {
    const shown = visible(), sp = spaces(), ps = panes(), active = sp.find((s) => s.active)?.id ?? null;
    if (shown && (!this.shown || active !== this.active)) this.read(cx);
    this.shown = shown; this.active = active;
    const t = theme();
    const { here, others } = arrange(this.tasks, sp, ps, active, this.alias);
    const label = { aller: "Aller", rouvrir: "Rouvrir", commencer: "Commencer" };
    const tip = { aller: "Aller au space de la tâche", rouvrir: "Rouvrir un space sur son dossier, avec Claude", commencer: "Choisir un dépôt, puis start-work" };

    const row = (task) => {
      const ticking = this.ticking.has(task.id), isDone = task.status === "done" || ticking;
      const spaceId = spaceOf(task, sp, ps, this.alias);
      const action = ticking ? null : actionOf(task, spaceId, active, this.folders.has(task.context?.herdr?.folder));
      const box = div().id(`box-${task.id}`).size(14).flex_none().rounded(3).border_1().flex().items_center().justify_center().text_size(10)
        .border_color(isDone ? t.dim : t.muted).text_color(t.dim).accessibility_label(isDone ? "Fait" : "Marquer comme fait").when(isDone, (b) => b.child("✓"))
        .when(!isDone, (b) => b.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Marquer comme fait").on_click((_e, cx) => this.done(task, cx)));
      // The title is what you read: full width, its context under it, smaller and dimmed.
      const text = v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().tooltip(task.title).text_color(isDone ? t.dim : t.foreground).when(isDone, (d) => d.line_through()).child(task.title))
        .when(Boolean(task.context?.label), (v) => v.child(div().truncate().text_size(11).text_color(t.dim).tooltip(task.context.label).child(task.context.label)));
      return h_flex().id(`task-${task.id}`).gap(8).px(4).py(4).items_center().rounded(6).text_size(12)
        .child(box)
        .child(text)
        .when(Boolean(action), (r) => r.child(div().id(`act-${task.id}`).flex_none().h(22).px(8).flex().items_center().rounded(6).cursor_pointer().text_size(11)
          .bg(t.raised).text_color(t.foreground).hover((s) => s.opacity(0.85)).tooltip(tip[action])
          .on_click(() => this.act(action, task, spaceId)).child(label[action])));
    };
    const heading = (text) => h_flex().gap(8).pt(6).pb(2).items_center().text_size(11).text_color(t.dim)
      .child(text).child(div().flex_1().h(1).bg(t.border));

    const body = v_flex().gap(1)
      .children([this.doneError, this.error].filter(Boolean).map((e) => div().pb(6).text_size(11).text_color(t.ansi1).child(e)))
      .when(this.tasks.length === 0 && !this.error && !this.loading, (b) => b.child(div().text_size(12).text_color(t.dim).child("Rien aujourd'hui")))
      .when(here.length > 0, (b) => b.child(heading(sp.find((s) => s.id === active)?.name || "ce space")).children(here.map(row)))
      .when(here.length > 0 && others.length > 0, (b) => b.child(heading("autres")))
      .children(others.map(row));

    const open = openCount(this.tasks);
    return v_flex().id("ardoise").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Ardoise"))
        .child(div().text_size(11).text_color(t.dim).child(`${open} ouverte${open > 1 ? "s" : ""}`))
        .child(div().flex_1())
        .when(this.loading, (h) => h.child(div().text_size(11).text_color(t.dim).child("…")))
        .child(div().id("ardoise-refresh").size(22).flex().items_center().justify_center().rounded(6).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover)).tooltip("Relire").accessibility_label("Relire").on_click((_e, cx) => { this.doneError = null; this.read(cx); }).child("↻")))
      .child(v_flex().id("ardoise-body").flex_1().min_h(0).overflow_y_scroll().p(14).child(body));
  }
}
