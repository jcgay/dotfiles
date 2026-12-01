// Today's Ardoise tasks against Herdr's spaces. Pure: no Herdr import.
// Only id, title, status and context: the rest of `ardoise list --json` is Ardoise's storage.

export function parseTasks(stdout) {
  let list;
  try { list = JSON.parse(stdout); } catch { list = null; }
  if (!Array.isArray(list)) throw new Error("réponse d'ardoise illisible");
  return list.map(({ id, title, status, context }) => ({ id, title, status, context: context ?? null }));
}

// The open local space a herdr task belongs to: its id, else a space with a pane in its folder
// (a reopened space has a new id, and Ardoise keeps the old one).
export function spaceOf(task, spaces, panes) {
  const h = task.context?.kind === "herdr" ? task.context.herdr : null;
  if (!h) return null;
  const local = spaces.filter((s) => !s.machine);
  if (local.some((s) => s.id === h.space)) return h.space;
  if (!h.folder) return null;
  const tabs = new Set(panes.filter((p) => p.cwd === h.folder).map((p) => p.tab));
  return local.find((s) => s.tabs.some((t) => tabs.has(t.id)))?.id ?? null;
}

export function arrange(tasks, spaces, panes, shown) {
  const here = [], others = [];
  for (const t of tasks) (shown && spaceOf(t, spaces, panes) === shown ? here : others).push(t);
  return { here, others };
}

export function actionOf(task, spaceId, shown, folderExists) {
  if (task.status !== "open" || (spaceId && spaceId === shown)) return null;
  if (spaceId) return "aller";
  return task.context?.kind === "herdr" && task.context.herdr?.folder && folderExists ? "rouvrir" : "commencer";
}

export function reopenArgv(task) {
  const s = task.context?.herdr?.claudeSession;
  return s ? ["claude", "--resume", s] : ["claude"];
}

export const openCount = (tasks) => tasks.filter((t) => t.status === "open").length;
