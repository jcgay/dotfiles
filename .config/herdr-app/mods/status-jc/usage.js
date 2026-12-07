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
  if (five) Object.assign(five, pace(limits.five_hour.used_percentage, five.reset, now));
  return [five, win(limits?.seven_day, "7j")].filter(Boolean);
}

// Where the 5 h window's pace since it opened (its reset minus 5 h) leads: `end`, the
// rounded % at the reset, and `full`, when it hits 100 % if that is before the reset
// (epoch s). Nothing in the first 30 min below 25 %, where a few % project far past the
// limit; nothing at 0 % nor once shown as 100 %.
export function pace(pct, resetS, now) {
  const none = { end: null, full: null };
  if (!resetS || pct <= 0 || Math.round(pct) >= 100) return none;
  const start = resetS - 5 * 3600, elapsed = now / 1000 - start;
  if (elapsed <= 0 || (elapsed < 30 * 60 && pct < 25)) return none;
  const full = Math.round(start + elapsed * 100 / pct);
  return { end: Math.round(pct * 5 * 3600 / elapsed), full: full < resetS ? full : null };
}

// The bar's tooltip: per window, in words, what the bar shortens or leaves out
// (the reset once the bar shows the full time, why a projection is missing).
export function usageTooltip(windows, now) {
  return windows.map((w) => {
    const head = `Claude ${w.name === "5h" ? "5 heures" : "7 jours"} : ${w.pct} %`;
    if (!w.reset) return head;
    const reset = resetLabel(w.reset, now);
    if (w.full) return `${head}, plein vers ${resetLabel(w.full, now)} au rythme actuel, remise à zéro à ${reset}`;
    if (w.end != null) return `${head}, ~${w.end} % à ${reset} au rythme actuel`;
    // Under 100 % with something used, only the first 30 min hide the projection.
    return `${head} jusqu'à ${reset}${w.name === "5h" && w.pct > 0 && w.pct < 100 ? ", projection après 30 min" : ""}`;
  }).join("\n");
}

// "HH:MM": enough for the 5 h window, never more than 5 h away.
export function clock(epochS) {
  const d = new Date(epochS * 1000), p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

// "HH:MM" today, "JJ/MM HH:MM" another day.
export function resetLabel(epochS, now) {
  const d = new Date(epochS * 1000), p = (n) => String(n).padStart(2, "0");
  return d.toDateString() === new Date(now).toDateString() ? clock(epochS) : `${p(d.getDate())}/${p(d.getMonth() + 1)} ${clock(epochS)}`;
}
