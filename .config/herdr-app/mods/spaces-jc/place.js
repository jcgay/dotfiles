// What spaces-jc reads and when, without Herdr: tested by place.test.mjs.

// One `git rev-parse --path-format=absolute --show-toplevel --git-common-dir --symbolic-full-name HEAD` for all three
// (Herdr's original starts three processes). null: its output can't be told apart, ask one by one (a folder name with a
// newline, a branch without a commit yet, a bare repo).
export function placeOf({ code, stdout }) {
  const lines = stdout.replace(/\n$/, "").split("\n");
  if (code !== 0 || lines.length !== 3) return null;
  const [top, repo, ref] = lines;
  return { top, repo, branch: ref === "HEAD" ? "(detached)" : ref.replace(/^refs\/heads\//, "") };
}

// The repos written to (`touched`) whose last look is at least `gap` old. The others stay in `touched` for a later call,
// so the last write of a burst is always seen.
export function repoLooks(touched, looked, now, gap) {
  const due = [...touched].filter((repo) => now - (looked.get(repo) ?? -Infinity) >= gap);
  for (const repo of due) { touched.delete(repo); looked.set(repo, now); }
  return due;
}
