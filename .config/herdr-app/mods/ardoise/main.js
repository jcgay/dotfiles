// ardoise: today's Ardoise tasks in the side panel; tick one done, go to its space, reopen it, or start work.
// Only the `ardoise` CLI, never its data file. Design: ~/.config/herdr-app/docs/2026-12-02-ardoise-panel-design.md

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { exec, home, layout, run, theme, spaces, panes, focused, shared, openOverlay, checking } from "herdr";
import { parseTasks, spaceOf, arrange, actionOf, reopenArgv, openCount, readableOf } from "./model.js";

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
    this.doneError = null; // { id, text } of the last failed `ardoise done`, shown under its row: kept until the next tick or ↻
    this.alias = []; // [[~/dev, its real path]]: Ardoise stores real paths, panes report ~/dev ones
    this.folders = new Set(); // folders of herdr tasks without an open space that still exist
    this.ticking = new Set(); // ids ticked, `ardoise done` not answered yet
    this.seq = 0; // the latest read: an older one finishing last is dropped
    this.handle = cx.focus_handle(); this.scroll = ScrollHandle.new();
    this.sel = null; // the task picked from the keyboard
    this.focusAsked = null; // the last shared("ardoise-focus") stamp acted on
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
        // Rouvrir only for a folder still on disk (a removed worktree falls back to Commencer). Every herdr
        // folder, open space or not: a space closed before the next read must still offer Rouvrir.
        const wanted = [...new Set(tasks.map((t) => t.context?.herdr?.folder).filter(Boolean))];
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
      if (r.code !== 0) this.doneError = { id: task.id, text: failure(r, "ardoise done a échoué") };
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
    const t = theme(), red = readableOf(t.ansi1, t.background);
    const { here, others } = arrange(this.tasks, sp, ps, active, this.alias);
    const rows = [...here, ...others];
    if (this.sel && !rows.some((r) => r.id === this.sel)) this.sel = null;
    // ⌘⇧A or the tab button opened the panel (tabs-jc stamps shared("ardoise-focus")): take the keys, once per stamp.
    const asked = shared("ardoise-focus") ?? null;
    if (shown && asked !== this.focusAsked) {
      this.focusAsked = asked;
      if (asked && Date.now() - asked < 3000) cx.timer.after(30, () => this.handle.focus());
    }
    const keyboard = shown && this.handle.is_focused();
    // Closed while it held the keys: give them back to the terminal, as Escape does.
    if (!shown && this.handle.is_focused()) { this.sel = null; cx.timer.after(0, () => { const f = focused(); if (f?.pane) run("pane.focus", { pane: f.pane }); }); }
    const label = { aller: "Aller", rouvrir: "Rouvrir", commencer: "Commencer…" }; // … : it opens a dialog first
    const tip = { aller: "Aller au space de la tâche", rouvrir: "Rouvrir un space sur son dossier, avec Claude", commencer: "Choisir un dépôt, puis start-work" };

    const acts = {};
    const row = (task) => {
      const ticking = this.ticking.has(task.id), isDone = task.status === "done" || ticking;
      const spaceId = spaceOf(task, sp, ps, this.alias);
      const action = ticking ? null : actionOf(task, spaceId, active, this.folders.has(task.context?.herdr?.folder));
      acts[task.id] = { action, spaceId }; // Enter runs what the row shows, nothing while ticking
      // A 14 px box in a 22 px target: ticking cannot be undone from here, a near miss must not land on it or miss it.
      const box = div().id(`box-${task.id}`).size(22).flex_none().flex().items_center().justify_center().rounded(5)
        .role("check_box").accessibility_label(isDone ? "Fait" : "Marquer comme fait")
        .when(!isDone, (b) => b.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Marquer comme fait").on_click((_e, cx) => this.done(task, cx)))
        .child(div().size(14).rounded(3).border_1().flex().items_center().justify_center()
          .border_color(isDone ? t.dim : t.muted).text_color(t.dim).when(isDone, (b) => b.child(svg("mods/workspace-chrome/check.svg").size(10))));
      // The title is what you read: full width, its context under it, smaller and dimmed.
      const text = v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().tooltip(task.title).text_color(isDone ? t.dim : t.foreground).when(isDone, (d) => d.line_through()).child(task.title))
        .when(Boolean(task.context?.label), (v) => v.child(div().truncate().text_size(11).text_color(isDone ? t.dim : t.muted).tooltip(task.context.label).child(task.context.label)));
      const picked = keyboard && task.id === this.sel;
      return h_flex().id(`task-${task.id}`).gap(6).px(2).py(3).items_center().rounded(6).text_size(12)
        .role("list_box_option").accessibility_label(task.title).aria_selected(picked)
        .border_1().border_color(picked ? t.accent : t.background).when(picked, (r) => r.bg(t.hover).aria_active_descendant())
        .child(box)
        .child(text)
        .when(Boolean(action), (r) => r.child(div().id(`act-${task.id}`).flex_none().h(22).px(8).flex().items_center().rounded(6).cursor_pointer().text_size(11)
          .bg(t.raised).text_color(t.foreground).hover((s) => s.opacity(0.85)).tooltip(tip[action]).role("button")
          .on_click(() => this.act(action, task, spaceId)).child(label[action])));
    };
    const heading = (text) => h_flex().gap(8).pt(6).pb(2).items_center().text_size(11).text_color(t.muted)
      .child(text).child(div().flex_1().h(1).bg(t.border));

    // Each heading and row is a direct child of the scroll area: scroll_to_item reaches the picked row.
    const items = [], at = {};
    const errorLine = (text) => div().pb(6).text_size(11).text_color(red).child(text);
    // A failed tick shows under its task; on top only when that task left the list.
    const doneElsewhere = this.doneError && !rows.some((r) => r.id === this.doneError.id) ? this.doneError.text : null;
    for (const e of [doneElsewhere, this.error].filter(Boolean)) items.push(errorLine(e));
    if (this.tasks.length === 0 && !this.error && !this.loading) items.push(div().text_size(12).text_color(t.muted).child("Rien aujourd'hui"));
    const group = (title, list) => { if (title) items.push(heading(title)); for (const task of list) {
      at[task.id] = items.length; items.push(row(task));
      if (this.doneError?.id === task.id) items.push(errorLine(this.doneError.text).pl(30));
    } };
    if (here.length) group(sp.find((s) => s.id === active)?.name || "ce space", here);
    group(here.length && others.length ? "autres" : null, others);

    // ↑/↓ pick a task, space ticks it, Enter runs its button, Escape gives the keys back to the terminal.
    const onKey = (e, cx) => {
      const k = e.keystroke, task = rows.find((r) => r.id === this.sel);
      if (k === "up" || k === "down") {
        const i = rows.findIndex((r) => r.id === this.sel), next = i < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, i + (k === "up" ? -1 : 1)));
        this.sel = rows[next]?.id ?? null;
        if (this.sel) this.scroll.scroll_to_item(at[this.sel]);
      }
      else if ((k === "space" || k === " ") && task && task.status === "open" && !this.ticking.has(task.id)) this.done(task, cx);
      else if (k === "enter" && acts[this.sel]?.action) this.act(acts[this.sel].action, task, acts[this.sel].spaceId);
      else if (k === "escape") { const f = focused(); if (f?.pane) run("pane.focus", { pane: f.pane }); }
      else return;
      cx.stop_propagation(); cx.notify();
    };

    const open = openCount(this.tasks);
    // The accent border says the panel holds the keyboard.
    return v_flex().id("ardoise").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(keyboard ? t.accent : t.border).text_color(t.foreground).text_size(13)
      .track_focus(this.handle).on_key_down(onKey).on_mouse_down("left", () => this.handle.focus())
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Ardoise"))
        // No count on an empty day ("Rien aujourd'hui" says it); a finished day says so.
        .when(this.tasks.length > 0, (h) => h.child(div().text_size(11).text_color(t.muted).child(open === 0 ? "Tout est fait" : `${open} ouverte${open > 1 ? "s" : ""}`)))
        .child(div().flex_1())
        .when(this.loading, (h) => h.child(div().text_size(11).text_color(t.muted).child("…")))
        .child(div().id("ardoise-refresh").size(22).flex().items_center().justify_center().rounded(6).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover)).tooltip("Relire").role("button").accessibility_label("Relire").on_click((_e, cx) => { this.doneError = null; this.read(cx); }).child(svg("mods/pr/refresh.svg").size(13))))
      .child(v_flex().id("ardoise-body").flex_1().min_h(0).overflow_y_scroll().track_scroll(this.scroll).role("list_box").accessibility_label("Tâches du jour").p(14).gap(1).children(items))
      .when(keyboard, (v) => v.child(div().flex_none().px(14).py(8).border_t(1).border_color(t.border).text_size(11).text_color(t.muted)
        .child("↑ ↓ choisir · espace fait · ↵ bouton · esc terminal")));
  }
}
