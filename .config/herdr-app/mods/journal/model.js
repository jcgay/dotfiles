// Reading the watch journal (~/Library/Logs/herdr-watch.log, written by status-jc). Pure: no Herdr import.

export const PAGE = 20;
export const JOURNAL_FILE = "Library/Logs/herdr-watch.log"; // under home(); same as status-jc/journal.js

const LINE = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})  (\S+)  (.*)$/;
const PR = /^([^/\s]+\/[^#\s]+)#(\d+)$/;

// The lines of `tail`, newest first; malformed lines are skipped.
export function parseTail(text) {
  const out = [];
  for (const line of text.split("\n")) {
    const m = LINE.exec(line);
    if (!m) continue;
    const [, date, time, key, said] = m;
    const pr = PR.exec(key);
    out.push({
      date, time, key: pr ? key : null, repo: pr ? pr[1] : null, number: pr ? Number(pr[2]) : null,
      text: said.replace(/ \(session [0-9a-f-]+\)$/, ""), // for addition (~/.local/bin), not for me,
      url: pr ? `https://github.com/${pr[1]}/pull/${pr[2]}` : null,
    });
  }
  return out.reverse();
}

// shortcut: no year for an older line, fine while the journal is read within the year.
export const when = (e, today) => (e.date === today ? e.time : `${e.date.slice(8)}/${e.date.slice(5, 7)} ${e.time}`);

// Lines past the read marker (shared "journal-read"). A file shorter than the marker was recreated: all unread.
export function unread(lines, read) {
  const total = lines ?? 0;
  return read === undefined || read === null || read > total ? total : total - read;
}

// A line that asks me to act; same rule as urgent() in status-jc/journal.js (a mod cannot import another's files).
export const urgent = (text) => /^(à toi|erreur|merge refusé)(?![\p{L}\p{N}])/u.test(text ?? "");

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
