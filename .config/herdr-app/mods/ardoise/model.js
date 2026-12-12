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

// A theme color made readable as text on bg: mixed toward white (dark bg) or black (light bg) until 4.5:1, WCAG AA for
// small text. Gruvbox's ansi1 #cc241d is 2.56:1 on #282c34. A color already readable is kept; fills keep the raw one.
// Copy of pr/model.js readableOf (a mod cannot import another's files).
const rgbOf = (hex) => /^#[0-9a-f]{6}$/i.test(hex ?? "") ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : null;
const lum = (rgb) => rgb.map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
// bg may be a translucent overlay (#rrggbbaa, as t.hover and t.selected): it is composited over under, the surface it
// is painted on; without under it stays unknown and the color is kept.
export function readableOf(hex, bg, under) {
  const over = /^#[0-9a-f]{8}$/i.test(bg ?? "") ? rgbOf(bg.slice(0, 7)) : null, base = rgbOf(under);
  const alpha = over && parseInt(bg.slice(7), 16) / 255;
  const fg = rgbOf(hex), back = over ? base && base.map((v, i) => v + (over[i] - v) * alpha) : rgbOf(bg);
  if (!fg || !back) return hex;
  const lb = lum(back), to = lb < 0.18 ? 1 : 0; // 0.18: where white and black contrast alike
  for (let i = 0; i <= 20; i++) {
    const c = fg.map((v) => v + (to - v) * i / 20), l = lum(c);
    if ((Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05) >= 4.5)
      return i === 0 ? hex : `#${c.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
  }
  return to ? "#ffffff" : "#000000";
}
