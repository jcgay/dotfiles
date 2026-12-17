#!/usr/bin/env bash
# Claude Code re-renders this on every change, often several times a second per session, and every
# program it starts waits on the endpoint security agent: so bash builtins and a single jq, no git,
# awk, date or cat (about 100 launches per render before).
IFS= read -r -d '' input

# Git branch, read from .git/HEAD like `git symbolic-ref --short HEAD`; a detached HEAD shows
# 7 characters of its sha (git's own abbreviation grows with the repo).
# shortcut: regex on the raw JSON, a path holding an escaped character (\", \\, \/, \u) is missed
# and shows no branch; use jq if one shows up.
cwd=""
if [[ $input =~ \"current_dir\"[[:space:]]*:[[:space:]]*\"([^\"]*)\" ]] \
  || [[ $input =~ \"cwd\"[[:space:]]*:[[:space:]]*\"([^\"]*)\" ]]; then
  cwd=${BASH_REMATCH[1]}
fi
branch=""
d=${cwd%/}
if [ -n "$cwd" ] && [ -d "$cwd" ]; then
  while :; do
    if [ -e "$d/.git" ]; then
      git_dir=$d/.git
      if [ -f "$git_dir" ]; then # worktree: "gitdir: <path>"
        read -r line < "$git_dir"
        git_dir=${line#gitdir: }
        [[ $git_dir = /* ]] || git_dir=$d/$git_dir
      fi
      head=""
      read -r head < "$git_dir/HEAD"
      case $head in
        "ref: refs/heads/"*) branch=${head#ref: refs/heads/} ;;
        "ref: "*) branch=${head#ref: } ;;
        *) branch=${head:0:7} ;;
      esac
      break
    fi
    [ -z "$d" ] && break
    d=${d%/*}
  done
fi

# Herdr's status bar (mod status-jc) shows the same limits. Every session writes the file:
# a temp file renamed in place (same folder, so atomic), never a half-written file.
# An idle session re-renders too (permission or vim mode change) with its old limits: jq returns
# them only when newer than the file (later reset, then higher use), so it never moves back.
# No file or an unreadable one: written. Same figures: nothing rewritten.
usage_file="$HOME/.cache/claude-usage.json"
old=""
[ -f "$usage_file" ] && IFS= read -r -d '' old < "$usage_file"

# Line 1: the limits to write (empty: none). Line 2: the status line.
# Colors: green(0,200,80) -> yellow(220,200,0) -> red(220,40,20), pct in 0..100.
res=$(jq -r --arg branch "$branch" --arg old "$old" '
  def k: [.five_hour.resets_at // 0, .five_hour.used_percentage // 0, .seven_day.resets_at // 0, .seven_day.used_percentage // 0];
  def esc(c): "\u001b[\(c)m";
  def rgb(c): esc("38;2;\(c[0]);\(c[1]);\(c[2])");
  def grad: (if . > 100 then 100 else . end) as $p
    | if $p <= 50 then ($p / 50) as $t | [220 * $t, 200, 80 - 80 * $t]
      else (($p - 50) / 50) as $t | [220, 200 - 160 * $t, 20 * $t] end
    | map(floor);
  # printf "%.0f": half to even
  def r0: floor as $f | (. - $f) as $d
    | if $d > 0.5 or ($d == 0.5 and $f % 2 == 1) then $f + 1 else $f end;
  # printf "%.2f" reads "1.205" exactly and rounds up; the double 1.205 is a hair below
  def f2: (. * 100 + 1e-7 | round) as $c | "\($c / 100 | floor).\($c % 100 | if . < 10 then "0\(.)" else tostring end)";
  esc("0") as $reset | (esc("2;90") + " | " + $reset) as $sep |
  (.workspace.current_dir // .cwd // "") as $cwd |
  (.rate_limits // null) as $n |
  # A file that is not JSON, or not limits, gets replaced.
  (if $n == null then ""
   else try ((try ($old | fromjson | k) catch null) as $ok
     | if $ok == null or ($n | k) > $ok then $n | tojson else "" end) catch ""
   end),
  # Each cell in its own try: an unexpected field loses that cell only.
  ([
    try ((.workspace.project_dir // "" | if . == "" then $cwd else . end) as $dir
      | esc("1;33") + (.workspace.repo.name // "" | if . == "" then $dir | rtrimstr("/") | sub(".*/"; "") else . end) + $reset) catch empty,
    (if $branch != "" then esc("1;36") + "🌿 (\($branch))" + $reset else empty end),
    try (.context_window.used_percentage // null | select(. != null) as $u
      | ($u / 100 * 20 + 0.5 | floor) as $fill
      | ($u | floor) as $i
      | ([range(1; 21) | if . <= $fill then rgb((. - 1) * 100 / 19 * 1e6 | round / 1e6 | grad) else rgb([60, 60, 60]) end + "█" + $reset] | add)
        + " " + (if $i >= 90 then "🚨" elif $i >= 70 then "🔥" elif $i >= 20 then "⚡" else "🟢" end)
        + " " + rgb($u | grad) + "\($i)%" + $reset) catch empty,
    # Past resets_at, the rate is stale until the next response refreshes it
    try (.rate_limits.five_hour as $l | select($l.used_percentage != null and ($l.resets_at == null or $l.resets_at >= (now | floor)))
      | "⏳ 5h " + rgb($l.used_percentage | grad) + "\($l.used_percentage | r0)%" + $reset
        + (if $l.resets_at != null then " " + esc("90") + "↻" + ($l.resets_at | strflocaltime("%H:%M")) + $reset else "" end)) catch empty,
    try (.cost.total_cost_usd // null | select(. != null) | esc("33") + "$" + f2 + $reset) catch empty,
    try ((.cost.total_lines_added // 0) as $a | (.cost.total_lines_removed // 0) as $r | select($a != 0 or $r != 0)
      | esc("32") + "+\($a)" + $reset + " " + esc("31") + "-\($r)" + $reset) catch empty,
    try (.model.display_name // "" | select(. != "") | "🤖 " + esc("35") + . + $reset) catch empty
  ] | join($sep))
' <<< "$input")
# No second line: jq failed (input not JSON), show nothing rather than the payload.
payload="" line=""
if [[ $res == *$'\n'* ]]; then
  payload=${res%%$'\n'*}
  line=${res#*$'\n'}
fi

if [ -n "$payload" ]; then
  [ -d "$HOME/.cache" ] || mkdir -p "$HOME/.cache"
  usage_tmp="$usage_file.$$"
  trap 'rm -f "$usage_tmp"' EXIT
  printf '%s\n' "$payload" > "$usage_tmp" && mv "$usage_tmp" "$usage_file"
  trap - EXIT
fi

printf "%s" "$line"
