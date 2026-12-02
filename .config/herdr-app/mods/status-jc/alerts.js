// Which agent changes deserve a macOS notification. Pure: no Herdr import.
// Design: ~/.config/herdr-app/docs/2026-12-02-agent-notifications-design.md

// A "done" only counts after this long working in a row: a short answer was seen going by.
export const DONE_MIN_MS = 120000;

// terminal-notifier reads a leading [ as markup.
const esc = (s) => s.replace(/^\[/, "\\[");

// seen: address -> { status, since } from the previous call (since: when the agent started working
// this time, so time spent blocked on me is not work), or null on the first call: the agents
// already there (Herdr just started, the mod reloaded) never alert.
export function step(seen, agents, now) {
  const next = new Map(), alerts = [];
  for (const a of agents) {
    const before = seen?.get(a.address);
    const since = a.status === "working" ? (before?.status === "working" ? before.since : now) : null;
    next.set(a.address, { status: a.status, since });
    if (!seen || before?.status === a.status || a.tab_name.startsWith("⟳ ")) continue; // ⟳: the PR watch's own tabs
    const base = { address: a.address, pane: a.pane, title: a.space_name, subtitle: a.title };
    if (a.status === "blocked") alerts.push({ ...base, kind: "blocked", message: esc(`${a.tab_name} : t'attend`) });
    if (a.status === "done" && before?.since != null && now - before.since >= DONE_MIN_MS)
      alerts.push({ ...base, kind: "done", message: esc(`${a.tab_name} : terminé (${Math.round((now - before.since) / 60000)} min)`) });
  }
  return { seen: next, alerts };
}

const q = (s) => `'${s.replace(/'/g, "'\\''")}'`;

// The sh line terminal-notifier runs on a click: pane.focus also shows the pane's space and tab.
export const clickCommand = (alert, herdr) => `${q(herdr)} do pane.focus ${q(JSON.stringify({ pane: alert.pane }))}`;
