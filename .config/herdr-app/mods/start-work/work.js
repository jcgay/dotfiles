// The side effects of start-work, in order: take the Jira ticket, make the worktree with worktrunk,
// open a space with Claude, type the prompt without sending it.
import { exec, run, spaces, panes } from "herdr";
import { parseJiraIssues, pickStartTransition, promptFor, spaceIn, clipboardIsText, switchedPath, errorLine } from "./lib.js";

// Herdr starts programs without a locale, and pbcopy then reads its input as MacRoman (é → √©).
const UTF8 = "export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8;";

// The line of an error that says it (errorLine), without the colors jira-cli adds.
export const firstLine = (r) => errorLine((r.stderr || r.stdout || "").replace(/\x1b\[[0-9;]*m/g, ""));

export async function cmd(program, args, cwd, timeout = 30000) {
  const r = await exec(program, args, { cwd, timeout });
  if (r.code !== 0) throw new Error(firstLine(r) || `${program} a échoué`);
  return r.stdout;
}

// `jira` ({ url, me }) comes from config.json and serves the REST calls only: jira-cli reads its own
// ~/.config/.jira/.config.yml, set up per machine.
// jira-cli and the REST API through fish: Herdr starts programs without the fish environment,
// where JIRA_API_TOKEN lives (conf.d/secrets.fish).
export const jira = (args, cwd) => cmd("fish", ["-c", "jira $argv", ...args], cwd);
// My Jira display name: search results hide emails, mine included, so names are compared.
export const myName = (jira) => cmd("fish", ["-c", `curl -sf -u "${jira.me}:$JIRA_API_TOKEN" $argv`, `${jira.url}/rest/api/3/myself`]).then((out) => JSON.parse(out).displayName);
const transitions = (conf, key) => cmd("fish", ["-c", `curl -sf -u "${conf.me}:$JIRA_API_TOKEN" $argv`, `${conf.url}/rest/api/3/issue/${key}/transitions`]);

// Every checked-out branch of the repo and its folder.
async function checkouts(main) {
  const out = await cmd("git", ["worktree", "list", "--porcelain"], main);
  return new Map(out.split("\n\n").flatMap((block) => {
    const lines = block.split("\n");
    const branch = lines.find((l) => l.startsWith("branch refs/heads/"));
    return branch ? [[branch.slice("branch refs/heads/".length), lines[0].replace(/^worktree /, "")]] : [];
  }));
}

// Assign the ticket to me, then move it to In Progress if it was still to do. Only the assignment
// stops the run: the state is a comfort, and the assignment cannot be undone.
async function take(conf, key, main, notes) {
  const ticket = parseJiraIssues(await jira(["issue", "view", key, "--raw"], main))[0];
  if (ticket.assignee !== conf.me) {
    try { await jira(["issue", "assign", key, conf.me], main); }
    catch (e) { throw new Error(`Jira refuse de t'assigner ${key} : ${e.message}. Rien n'a été créé.`); }
  }
  if (ticket.category !== "new") return;
  try {
    const start = pickStartTransition(JSON.parse(await transitions(conf, key)).transitions ?? []);
    if (!start) return void notes.push(`${key} assigné, état inchangé : aucune transition « En cours » depuis « ${ticket.status} ».`);
    await jira(["issue", "move", key, start.name], main);
  } catch (e) { notes.push(`${key} assigné, état inchangé : ${e.message}`); }
}

export async function start(state, cx, phase = () => {}) {
  const { repo, item, base, branch } = state;
  const notes = [];
  const sleep = (ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));
  try { await cmd("git", ["check-ref-format", "--branch", branch], repo.main); }
  catch { throw new Error(`« ${branch} » n'est pas un nom de branche valide.`); }
  // Créer never lands on an existing branch: worktrunk would refuse it after Jira was taken, or an
  // old checkout of it would get the new work. A delivered branch keeps its name: rename the new one.
  // origin counts too: a delivered branch may be gone locally, and pushing the new one would collide.
  if (!state.resume)
    for (const ref of [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`])
      if ((await exec("git", ["show-ref", "--verify", "--quiet", ref], { cwd: repo.main })).code === 0)
        throw new Error(`La branche ${branch} existe déjà${ref.startsWith("refs/remotes/") ? " sur origin" : ""} : donne un autre nom à la nouvelle.`);
  const taking = state.take && !state.resume && item.kind === "jira" && Boolean(state.jira);
  if (taking) { phase("Jira…"); await take(state.jira, item.key, repo.main, notes); }
  const done = taking ? `${item.key} est déjà à toi. ` : "";

  // The worktree: one already checked out is used as is, work in progress and all.
  let trees = await checkouts(repo.main);
  let folder = trees.get(branch);
  if (!folder) {
    const args = state.resume ? ["switch", branch, "--no-cd"] : ["switch", "--create", branch, "--base", `origin/${base}`, "--no-cd"];
    phase("worktrunk…");
    try { folder = switchedPath(await cmd("wt", [...args, "--format=json"], repo.main, 600000)); }
    catch (e) { throw new Error(`${done}worktrunk : ${e.message}`); }
    // wt prints its path template (~/dev/…), git and spaceIn the physical one (/Volumes/sourcecode/…).
    if (folder) folder = (await cmd("realpath", [folder], repo.main)).trim();
    if (folder) trees = new Map([...trees, [branch, folder]]); // spaceIn below matches spaces against every checkout
  }
  if (!folder) throw new Error(`${done}worktrunk n'a pas sorti ${branch}.`);

  // A space already on it: show it, nothing else.
  const open = spaceIn(folder, [...trees.values()], panes(), spaces());
  if (open) {
    run("space.select", { id: open.space.id });
    if (open.tab) run("tab.select", { id: open.tab });
    return notes;
  }
  run("space.new", { folder, argv: ["claude"], machine: "" }); // the worktree is on this computer, even from a remote space
  if (state.resume) return notes;

  // The prompt, typed but not sent: Claude takes no draft on its command line, and hc send
  // presses Enter. So: the clipboard, then terminal.paste, then the clipboard as it was.
  const prompt = promptFor(item);
  const fallback = (why) => { notes.push(`Prompt à coller dans Claude (${why}) : ${prompt}`); return notes; };
  // The new space is the one started in the worktree; its pane holds Claude (documented fields only).
  const claudePane = () => {
    const space = spaces().find((s) => s.folder === folder && !s.machine);
    const tabs = new Set(space?.tabs.map((t) => t.id) ?? []);
    const pane = panes().find((p) => tabs.has(p.tab) && p.terminal);
    return pane ? { space, pane } : null;
  };
  phase("attente de Claude…");
  let claude = null;
  for (let waited = 0; waited < 30000 && !claude; waited += 500) {
    await sleep(500);
    const found = claudePane();
    if (found?.pane.status === "idle") claude = found;
  }
  if (!claude) return fallback("Claude n'était pas prêt");
  if (!claude.space.active) return fallback("tu as changé d'espace");
  const info = await cmd("osascript", ["-e", "clipboard info"]).catch(() => null);
  if (info === null || !clipboardIsText(info)) return fallback("le presse-papier contient autre chose que du texte");
  // Saved to a file, not passed through argv or exec's output: a large clipboard survives whole.
  const saved = (await cmd("mktemp", ["-t", "start-work-clipboard"])).trim();
  try {
    await cmd("sh", ["-c", `${UTF8} pbpaste > "$1"`, "sh", saved]);
    await cmd("sh", ["-c", `${UTF8} printf %s "$1" | pbcopy`, "sh", prompt]);
    run("pane.focus", { terminal: claude.pane.terminal });
    run("terminal.paste");
    await sleep(300); // the paste reads the clipboard: let it before putting it back
  } catch (e) { fallback(e.message); }
  finally {
    await cmd("sh", ["-c", `${UTF8} pbcopy < "$1" && rm -f "$1"`, "sh", saved]).catch(() => notes.push(`Le presse-papier n'a pas pu être remis : il est sauvé dans ${saved}.`));
  }
  return notes;
}
