// PRs of other authors I adopted into the watch: the keys the PR panel writes to watch-adopted.json. No herdr import.

// The file's text → its "owner/repo#N" keys; a missing or broken file is no adopted PR.
export function parseAdopted(text) {
  try {
    const keys = JSON.parse(text);
    return Array.isArray(keys) ? keys.filter((k) => typeof k === "string") : [];
  } catch {
    return [];
  }
}

// The adopted PRs this round must read itself: not already found by the search, and of an owner the config follows.
export function adoptedToRead(keys, found, owners) {
  return keys.map((key) => /^(([^/#]+)\/[^/#]+)#(\d+)$/.exec(key))
    .filter((m) => m && !found.includes(m[0]) && owners.some((o) => o.toLowerCase() === m[2].toLowerCase()))
    .map((m) => ({ key: m[0], repo: m[1], number: Number(m[3]) }));
}

// read: adoptedToRead's entries with pr, gh's { state, updatedAt } or null for a failed read. keep: the file's keys
// without the merged or closed ones. found: the PRs that join the round; a failed read joins too, so signals() records
// its error and the PR keeps its entry (attempts, sessions) instead of leaving the round as if merged.
export function settleAdopted(keys, read) {
  const gone = new Set(read.filter((a) => a.pr && a.pr.state !== "OPEN").map((a) => a.key));
  return {
    keep: keys.filter((k) => !gone.has(k)),
    found: read.filter((a) => !gone.has(a.key)).map((a) => ({ number: a.number, repository: { nameWithOwner: a.repo }, updatedAt: a.pr?.updatedAt ?? null })),
  };
}
