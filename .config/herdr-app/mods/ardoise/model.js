// Today's Ardoise tasks against Herdr's spaces. Pure: no Herdr import.
// Only id, title, status and context: the rest of `ardoise list --json` is Ardoise's storage.

export function parseTasks(stdout) {
  let list;
  try { list = JSON.parse(stdout); } catch { list = null; }
  if (!Array.isArray(list)) throw new Error("réponse d'ardoise illisible");
  return list.map(({ id, title, status, context }) => ({ id, title, status, context: context ?? null }));
}

// One spelling for a path seen through a symlink: alias is [[link, real]] (~/dev and where it points).
// Ardoise stores real paths, Herdr reports a pane's cwd as it was typed.
export function canonical(path, alias = []) {
  for (const [link, real] of alias) if (path === link || path.startsWith(link + "/")) return real + path.slice(link.length);
  return path;
}

// The open space a herdr task belongs to: its id, else a local space with a pane in its folder
// (a reopened space has a new id, and Ardoise keeps the old one; a folder is only this computer's).
export function spaceOf(task, spaces, panes, alias = []) {
  const h = task.context?.kind === "herdr" ? task.context.herdr : null;
  if (!h) return null;
  if (spaces.some((s) => s.id === h.space)) return h.space;
  const local = spaces.filter((s) => !s.machine);
  if (!h.folder) return null;
  // A terminal that went down into the folder (cd src) still counts; a sibling folder (soup-cve for soup) does not.
  const folder = canonical(h.folder, alias), inside = (cwd) => cwd === folder || cwd.startsWith(`${folder}/`);
  const tabs = new Set(panes.filter((p) => p.cwd && inside(canonical(p.cwd, alias))).map((p) => p.tab));
  return local.find((s) => s.tabs.some((t) => tabs.has(t.id)))?.id ?? null;
}

export function arrange(tasks, spaces, panes, shown, alias = []) {
  const here = [], others = [];
  for (const t of tasks) (shown && spaceOf(t, spaces, panes, alias) === shown ? here : others).push(t);
  // Done ones last, so the open ones stay on top as the day fills up (sort is stable: Ardoise order otherwise).
  const doneLast = (list) => list.sort((a, b) => (a.status === "done") - (b.status === "done"));
  return { here: doneLast(here), others: doneLast(others) };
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
