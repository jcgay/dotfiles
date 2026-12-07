// Claude's usage limits, as ~/.claude/statusline-command.sh last wrote them
// (`rate_limits` of the status line input: https://code.claude.com/docs/en/statusline).
// Pure: no Herdr import.

// The windows still current: one past its reset is stale until a session's next
// response rewrites the file, so it is dropped rather than shown wrong.
export function usageWindows(limits, now) {
  const win = (w, name) => typeof w?.used_percentage === "number" && !(w.resets_at && w.resets_at * 1000 <= now)
    ? { name, pct: Math.round(w.used_percentage), reset: w.resets_at ?? null }
    : null;
  const five = win(limits?.five_hour, "5h");
  if (five) five.full = fullAt(limits.five_hour.used_percentage, five.reset, now);
  return [five, win(limits?.seven_day, "7j")].filter(Boolean);
}

// When the 5 h window hits 100 % at the pace since it opened (epoch s), or null when
// that is not before its reset. Nothing in the first 30 min: the pace means little yet.
export function fullAt(pct, resetS, now) {
  if (!resetS || pct <= 0 || pct >= 100) return null;
  const start = resetS - 5 * 3600, elapsed = now / 1000 - start;
  if (elapsed < 30 * 60) return null;
  const full = Math.round(start + elapsed * 100 / pct);
  return full < resetS ? full : null;
}

// "HH:MM" today, "JJ/MM HH:MM" another day.
export function resetLabel(epochS, now) {
  const d = new Date(epochS * 1000), p = (n) => String(n).padStart(2, "0");
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.toDateString() === new Date(now).toDateString() ? hm : `${p(d.getDate())}/${p(d.getMonth() + 1)} ${hm}`;
}
