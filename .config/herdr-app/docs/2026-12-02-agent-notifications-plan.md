# Notifications macOS des agents : plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** une notification macOS quand un de mes agents m'attend, ou a fini après au moins 2 minutes de travail.

**Architecture:** une fonction pure `step()` (`mods/status-jc/alerts.js`) compare l'état des agents d'un rendu au précédent et rend les alertes ; `status-jc/main.js` l'appelle là où il met déjà le badge du Dock et passe chaque alerte à `terminal-notifier`.

**Tech Stack:** mod Herdr (QuickJS), `node:test`, `terminal-notifier` (Homebrew, déjà installé).

**Spec:** `~/.config/herdr-app/docs/2026-12-02-agent-notifications-design.md`

## Global Constraints

- Jamais d'alerte pour un onglet de la surveillance : `tab_name` commence par `"⟳ "`. Les onglets `"↺ "` (reprise par moi depuis le panneau pr) alertent.
- « done » alerte seulement si l'agent a été occupé (working ou blocked) au moins `DONE_MIN_MS = 120000` ms d'affilée.
- « blocked » alerte sauf si je le regarde : `window()?.active && a.focused`.
- Une alerte par passage dans l'état ; un agent vu pour la première fois n'alerte pas (redémarrage de Herdr).
- Texte : titre = `space_name` ; message = `` `${tab_name} : t'attend` `` ou `` `${tab_name} : terminé (${min} min)` `` (minutes arrondies, au moins 2).
- Clic : Herdr devant (`-activate dev.herdr.app`) et l'agent montré (`space.select`, `tab.select`, `pane.focus` via `herdr-app do`).
- `alerts.js` n'importe rien de `herdr`.
- Commits : Conventional Commits, `feat(status-jc): …`, directement sur master (yadm), trailer de la session.

## Review Focus

- Herdr redémarre avec des agents déjà blocked/done : aucune rafale (test `first sight` de la tâche 1).
- Plusieurs copies de status-jc : l'état vit au niveau du module, partagé par les copies, donc une seule notification (tâche 2, commentaire + vérification manuelle).
- `terminal-notifier` absent ou refusé : `exec` échoue sans erreur visible ni plantage du rendu (tâche 2, `.catch`).
- Un agent blocked au milieu d'un long travail puis done : la durée compte depuis le début (test `blocked inside a stretch` de la tâche 1).
- Un id ou un nom avec une apostrophe dans la commande du clic : quoté pour `sh` (test `clickCommand quotes`).

---

### Task 1: décider des alertes (`alerts.js`)

**Files:**
- Create: `mods/status-jc/alerts.js`
- Test: `mods/status-jc/alerts.test.mjs`

**Interfaces:**
- Produces:
  - `step(seen: Map<string,{status,since}>, agents: AgentInfo[], now: number, looking: string|null) -> { seen: Map, alerts: Alert[] }`. `seen` est rendu neuf (les agents disparus en sortent). `since` : début de la période occupée (entrée en working/blocked depuis idle/done ou première vue), `null` sinon. `looking` : `address` de l'agent regardé, ou null.
  - `Alert = { kind: "blocked"|"done", address, space, tab, pane, title, message }` (`space`/`tab` : ids ; `pane` : id de pane).
  - `clickCommand(alert, herdr: string) -> string` : la ligne `sh` pour `terminal-notifier -execute`, trois `herdr-app do <cmd> '<json>'` joints par ` && `, chaque argument quoté `'…'` (`'` → `'\''`).
  - `DONE_MIN_MS = 120000`.

- [ ] **Step 1: tests** (`node:test`, agents faits par un helper `ag(address, status, extra)` avec `tab_name: "1"`, `space_name: "soup"`) :
  - `first sight`: seen vide, agent blocked → `alerts` vide.
  - `blocked alerts`: working → blocked, looking null → une alerte `{ kind: "blocked", title: "soup", message: "1 : t'attend" }`.
  - `blocked while looking`: idem avec `looking` = son address → aucune.
  - `long done`: working à t=0, done à t=180000 → message `"1 : terminé (3 min)"`.
  - `short done`: working à t=0, done à t=60000 → aucune.
  - `blocked inside a stretch`: working t=0, blocked t=60000, working t=90000, done t=150000 → une alerte blocked puis une done.
  - `watch tab`: `tab_name: "⟳ #12 review"`, working → blocked → aucune ; `"↺ #12 review"` → alerte.
  - `no repeat`: blocked → blocked → une seule alerte en tout.
  - `gone`: un agent absent du second appel n'est plus dans `seen`.
  - `clickCommand quotes`: un `space` `"a'b"` donne `'{"id":"a'\''b"}'` et la chaîne commence par le chemin `herdr` donné.
- [ ] **Step 2:** `node --test mods/status-jc/alerts.test.mjs` → FAIL (module absent).
- [ ] **Step 3:** écrire `alerts.js`.
- [ ] **Step 4:** même commande → PASS ; puis `node --test ~/.config/herdr-app/mods/*/*.test.mjs` → tout vert.
- [ ] **Step 5:** commit `feat(status-jc): decide which agent changes deserve a notification` (avec la tâche 2 si exécutée d'une traite : un seul commit fonctionnel est acceptable).

### Task 2: envoyer les notifications

**Files:**
- Modify: `mods/status-jc/main.js` (près du `setBadge`, ~l.198-204)
- Modify: `mods/status-jc/README.md`, `~/.config/herdr-app/README.md`, `~/.config/CLAUDE.md` si la description de status-jc y change

**Interfaces:**
- Consumes: `step`, `clickCommand` de la tâche 1.

- [ ] **Step 1:** au niveau du module de `main.js`, `let seen = new Map()` (commentaire : partagé par les copies, une seule notification). Dans `render`, après `const list = agents()` : `looking = window()?.active ? list.find(a => a.focused)?.address ?? null : null`, `({ seen, alerts } = step(seen, list, Date.now(), looking))`, puis pour chaque alerte `exec("terminal-notifier", ["-title", a.title, "-message", a.message, "-group", a.address, "-activate", "dev.herdr.app", "-execute", clickCommand(a, `${home()}/.local/bin/herdr-app`)]).catch(() => {})`. Pas de `await` dans `render`.
- [ ] **Step 2:** `herdr-app check ~/.config/herdr-app/mods/status-jc` → aucune erreur ; `herdr-app status` → pas d'erreur de mod.
- [ ] **Step 3 (manuel):** dans un terminal Herdr, lancer `claude`, lui demander une commande qui demande permission, passer sur une autre app → notification « t'attend » ; clic → Herdr devant, sur le bon terminal. Une tâche de plus de 2 min → « terminé (N min) ». Noter si macOS demande l'autorisation.
- [ ] **Step 4:** READMEs : status-jc (notifications macOS, filtre, `terminal-notifier`), cheatsheet Herdr.
- [ ] **Step 5:** tests complets verts, commit `feat(status-jc): notify macOS when my agents wait or finish`, push non demandé.
