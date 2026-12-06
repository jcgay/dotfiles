import { View, div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, openOverlay, theme, window, shared, setShared, layout, settings, nextCommand, focused } from "herdr";

// What reading mode hides around the focused pane (the tab bar stays: it hosts the command that brings them back).
const READING_HIDE = ["sidebar", "panel", "status"];

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

export default class Tabs extends View {
  init(_p, cx) {
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    try { this.reading = JSON.parse(localStorage.getItem("reading") ?? "null"); } catch { this.reading = null; }
    // keys.json binds "tabs-jc.panel:<id>", same toggle as the panel buttons.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (typeof c === "string" && c.startsWith("panel:")) this.togglePanel(c.slice(6));
        else if (c === "reading") this.toggleReading();
        cx.notify();
      }
    });
  }

  togglePanel(id) {
    const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
    if (panel && !panel.hidden && body?.active === id) run("layout.hide", { id: "panel" });
    else {
      run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" });
      // The watch list, the ports and Ardoise take the keyboard when opened on purpose (button, key), not when a space switch restores them.
      if (id === "watch" || id === "ports" || id === "ardoise") setShared(`${id}-focus`, Date.now());
    }
  }

  // Reading mode: hides the sidebar, the side panel and the status bar, zooms the
  // focused pane, then the second press shows what was shown and unzooms what it zoomed.
  // The state is kept in localStorage: Herdr keeps hidden blocks across a restart,
  // a mod reload or a layout switch, and the key must still bring them back.
  setReading(state) {
    this.reading = state;
    if (state) localStorage.setItem("reading", JSON.stringify(state));
    else localStorage.removeItem("reading");
  }

  toggleReading() {
    const root = layout();
    const hidden = (id) => { const n = find(root, id); return !n || !!n.hidden; }; // no `hidden` field: shown
    if (this.reading) {
      const { shown = [], zoomed = null, space = null } = this.reading;
      const live = shown.some(hidden) || (zoomed && panes().find((p) => p.pane === zoomed)?.zoomed);
      this.setReading(null);
      // Everything put back by hand: a stale state, this press enters again.
      if (live) {
        // Another space now: syncPanel restores that space's own panel instead.
        const other = space !== spaces().find((s) => s.active)?.id;
        for (const id of shown) if (!(id === "panel" && other)) run("layout.show", { id });
        if (zoomed && panes().find((p) => p.pane === zoomed)?.zoomed) run("pane.zoom", { pane: zoomed });
        return;
      }
    }
    // The side panel may have the keyboard (watch list, Ardoise): give it to the tab's pane, or it stays in a hidden block.
    const tab = focused()?.tab, inTab = panes().filter((p) => p.tab === tab);
    let pane = panes().find((p) => p.pane === focused()?.pane);
    if (!pane) {
      pane = inTab.find((p) => p.focused) ?? inTab[0];
      if (pane) run("pane.focus", { pane: pane.pane });
    }
    const shown = READING_HIDE.filter((id) => !hidden(id));
    // pane.zoom on a zoomed pane unzooms it, and a lone pane does not zoom.
    const zoomed = pane && !pane.zoomed && inTab.some((p) => p.pane !== pane.pane) ? pane.pane : null;
    if (!shown.length && !zoomed) return; // nothing to do: no mode to leave later
    this.setReading({ shown, zoomed, space: spaces().find((s) => s.active)?.id ?? null });
    for (const id of shown) run("layout.hide", { id });
    if (zoomed) run("pane.zoom", { pane: zoomed });
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    if (this.reading) return; // the panel hidden by reading mode is not a choice for this space
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  render() {
    const t = theme();
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const item = (c, i) => {
      const lead = panes().find(p => p.tab === c.id && p.program?.agent) ?? panes().find(p => p.tab === c.id);
      const program = lead?.program;
      const name = label(c, lead);
      return h_flex().id(`tab-${c.id}`).h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)
        // A rename or status dot on this or an earlier tab can push the active one out.
        .when(i <= active, el => el.on_size_change((_size, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
        .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex(x => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
    };
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 10;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    this.syncPanel(space, panel, body, [...enabled, "pr", "watch", "ci", "ports", "journal", "ardoise"]);
    // Icon only: three labels took a lot of the tab bar.
    // badge: a count (urgent, in the alert color) or a bare dot (something new, nothing to act on).
    const panelButton = (id, icon, label, badge = 0, dot = false) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).relative().tooltip(label).accessibility_label(label).size(26).flex_none().items_center().justify_center().rounded(6)
        .bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => this.togglePanel(id)).child(svg(icon).size(14))
        .when(badge > 0, el => el.child(div().absolute().top(-2).right(-3).min_w(14).h(14).px(3).rounded(7).flex().items_center().justify_center()
          .bg(t.blocked).text_color(t.background).text_size(9).font_semibold().child(badge > 99 ? "99+" : String(badge))))
        .when(badge === 0 && dot, el => el.child(div().absolute().top(2).right(2).size(6).rounded(3).bg(t.accent)));
    };
    // Unread journal lines: status-jc publishes the file's line count, the Journal panel the read marker.
    // Same rule as unread() in mods/journal/model.js: a file shorter than the marker was recreated, all unread.
    const lines = shared("journal-lines") ?? 0, read = shared("journal-read");
    const unreadLines = read == null || read > lines ? lines : lines - read;
    // status-jc also publishes the numbers of the lines that ask me to act (à toi, erreur, merge refusé): only those get a count.
    const since = read == null || read > lines ? 0 : read;
    const urgent = (shared("journal-urgent") ?? []).filter((n) => n > since && n <= lines).length;
    const journalTip = urgent > 0 ? `Journal : ${urgent} à traiter sur ${unreadLines} non lue${unreadLines > 1 ? "s" : ""}`
      : unreadLines > 0 ? `Journal : ${unreadLines} non lue${unreadLines > 1 ? "s" : ""}, rien à traiter` : "Journal";
    return h_flex().size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => this.wheel(e))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } })
        .children(shown.map(item)))
      .child(button("tab-new", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .when(enabled.includes("files"), el => el.child(panelButton("files", "mods/files/file.svg", "Files")))
      .when(enabled.includes("changes"), el => el.child(panelButton("changes", "mods/changes/changes.svg", "Changes")))
      .child(panelButton("pr", "mods/tabs-jc/pull-request.svg", "Pull request")) // not in workspace.panels: Settings knows only Files and Changes
      .child(panelButton("watch", "mods/tabs-jc/watch.svg", "Surveillance des PR"))
      .child(panelButton("ci", "mods/tabs-jc/ci.svg", "CI des branches longues"))
      .child(panelButton("ports", "mods/tabs-jc/ports.svg", "Ports des spaces"))
      .child(panelButton("journal", "mods/tabs-jc/journal.svg", journalTip, urgent, unreadLines > 0))
      .child(panelButton("ardoise", "mods/tabs-jc/ardoise.svg", "Ardoise"))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/tabs-jc/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/tabs-jc/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/tabs-jc/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
