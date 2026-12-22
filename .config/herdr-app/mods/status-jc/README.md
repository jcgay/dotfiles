# status-jc

Clone perso du mod `workspace-status` de Herdr (version 0.1.15, voir `mod.json`), la barre d'état en bas du layout `jc`.

## Ce que fait le mod

Il affiche la barre d'état : machine, branche, nombre d'agents et combien t'attendent, puis les ports ouverts par les programmes du space affiché, et le raccourci de la palette. Il héberge aussi la surveillance des PR : toutes les 2 minutes, et à la demande depuis le panneau, il lit tes PR ouvertes et lance des agents Claude dans des onglets visibles pour réparer Jenkins ou Sonar, puis pour la revue. Le panneau PR (`mods/pr/`) n'en est que l'affichage et l'interrupteur. Il fusionne aussi, toutes les minutes, les PR armées depuis le panneau dès que leurs checks sont verts (voir « Merge armé »).

## Barre d'état

De gauche à droite :

- le nom de la machine pour un space distant (rien pour ce Mac), la branche du space ;
- `N agents`, et `· N t'attend(ent)` pour les agents `blocked`. Ce nombre part aussi en pastille sur l'icône du Dock (`setBadge`, rappelé seulement quand il change) ;
- `N PR à toi`, en violet comme « à toi » dans le panneau PR (le rouge reste aux agents qui t'attendent), quand la surveillance a abandonné des PR (étiquette « à toi ») ou qu'un merge armé d'une PR surveillée a été refusé (`waitingOnMe` dans `watch.js`). Un clic ouvre le panneau Surveillance des PR, qui prend le clavier (`shared("watch-focus")`, comme `⌘⇧U`). Ce nombre s'ajoute à celui des agents dans la pastille du Dock ;
- une **notification macOS** (`terminal-notifier`) quand un de mes agents m'attend, ou a fini après au moins 2 min de travail d'affilée (`alerts.js`) : un « done » plus court, je l'ai vu passer, et le temps passé à m'attendre ne compte pas. Rien tant que Herdr est devant (ses propres toasts s'en chargent), ni pour un onglet `⟳` de la surveillance ; les agents déjà là au démarrage de Herdr ne notifient pas. Vérifié à chaque rendu et toutes les 2 s (un minuteur tourne même fenêtre cachée). Le titre est l'espace, le sous-titre le titre du terminal. Un clic ramène Herdr sur l'agent (`herdr-app do pane.focus`), et une notification remplace la précédente du même agent. Sans `terminal-notifier`, rien ne part ;
- `Claude 5 h N % → ~N % à HH:MM · semaine N %` : l'usage Claude (fenêtres de 5 heures et de 7 jours), le pourcentage orange à partir de 70 %, rouge à partir de 90 %. Ce rouge, comme celui de « N t'attendent », est le `blocked` du thème éclairci jusqu'à 4.5:1 sur la barre (`readableOf` de `watch.js`, copie de celle du panneau PR). Pour la fenêtre de 5 heures, la projection au rythme tenu depuis son ouverture (sa remise à zéro moins 5 h) : `→ ~N % à HH:MM`, l'usage attendu à la remise à zéro (orange à partir de 90 % seulement : une projection plus basse n'appelle rien), ou `5 h N % plein ~HH:MM` en rouge quand elle atteindrait 100 % avant, sans l'heure de remise à zéro pour n'avoir qu'une heure dans la barre. Pendant ses 30 premières minutes sous 25 % (quelques % y projettent bien au-delà de la limite ; à 25 % le rythme parle déjà), à 0 % et une fois affichée à 100 % : `jusqu'à HH:MM`. Les heures de la fenêtre de 5 heures restent en `HH:MM` dans la barre, même après minuit (jamais à plus de 5 h). L'infobulle redit chaque fenêtre en toutes lettres, avec ce que la barre omet (remise à zéro, « projection après 30 min »). Le calcul prend l'heure courante, pas celle de la dernière réponse : une pause fait baisser le rythme, donc la projection. Lu toutes les 5 s dans `~/.cache/claude-usage.json`, que `~/.claude/statusline-command.sh` réécrit à chaque réponse de n'importe quelle session Claude Code (`rate_limits` de son entrée), seulement quand ses chiffres sont plus récents que ceux du fichier (remise à zéro plus tardive, puis usage plus haut) : une session inactive qui se redessine (changement de mode) ne remet pas ses vieux chiffres. Écriture en fichier temporaire puis `mv`, jamais un fichier à moitié écrit ; un fichier illisible garde la dernière valeur. Une fenêtre passée sa remise à zéro disparaît jusqu'à la prochaine réponse d'une session ;
- les ports du space affiché, triés : point vert plein = répond, cercle qui clignote = démarre, cercle gris fixe = ouvert mais sans réponse HTTP depuis une minute (débogueur, serveur MCP). Un clic ouvre `http://localhost:<port>/`, sauf sur un port muet ;
- le raccourci de la palette tel qu'il est vraiment lié dans `keys.json` (`commandes` seul s'il n'y en a pas). Un clic l'ouvre.

Les icônes viennent de `mods/workspace-chrome/*.svg` (mod livré par Herdr).

Les ports sont relus toutes les 5 s, et tout de suite quand tu changes de space :

1. `lsof -nP -iTCP -sTCP:LISTEN -Fpcn` donne les process qui écoutent, leur nom (`java`, `node`) et leurs ports. Les ports à partir de 32768 (éphémères : démons, aides d'IDE) sont ignorés.
2. `ps -axo pid=,ppid=,args=` et `lsof -a -d cwd` donnent les parents, la ligne de commande et le dossier courant de chaque process. Ces deux réponses sont réutilisées tant qu'aucun nouveau listener n'apparaît, pendant une minute au plus.
3. Le space d'un listener : le premier terminal Herdr parmi ses ancêtres (`npm run dev` lancé dans un tab). Sinon, le space dont un pane a pour dossier le plus profond qui contient son dossier courant (un JVM lancé par le démon Gradle n'est pas un descendant, mais tourne dans le worktree). Les spaces distants et les panes ouverts sur `~` ne comptent pas. Sans space, un listener n'est gardé (avec `space: null`, « Hors space » dans le panneau Ports) que si son dossier courant est dans un dépôt git (`git -C <dossier> rev-parse --git-dir`, qui répond aussi dans `.git/wt/trash` où `wt` range un worktree retiré) ou n'existe plus : le serveur qu'un worktree supprimé a laissé tourner. Avant de le dire hors space, un process descendant d'un terminal Herdr qui tourne dans le même dossier lui donne le space de ce terminal : le serveur QA d'un agent, lancé par le démon Gradle pendant que son client `gradlew` attend (`lsof -d cwd` des process sous les terminaux, une fois par lecture de `ps`, et seulement quand un tel listener apparaît). Les autres (Syncthing, Docker, keybase) restent dehors. Vérifié une fois par process tant que `ps` et les dossiers sont réutilisés. Un process dont le parent écoute sur le même port (workers de nginx, gunicorn, cluster node) est écarté : une ligne et un `curl` par serveur, et Arrêter vise le maître. La ligne de commande publiée perd le classpath d'un JVM (`-cp …`) puis, au-delà de 500 caractères, garde son début et ses 300 derniers : la classe main, d'après laquelle le panneau nomme la ligne.
4. Les ports de tous les spaces (le panneau Ports les liste tous) sont interrogés par `curl -m 2 http://127.0.0.1:<port>/` : un port inconnu ou qui démarre à chaque tour, un port `up` ou `silent` toutes les 30 s.
5. `up` si le code HTTP est entre 1 et 499, ou si curl sort en 52/56 (réponse vide ou coupée : une base de données, pas du HTTP, mais le port est ouvert). Tout le reste (500+, refus, timeout) : `starting`, puis `silent` une minute après la première apparition du port (`settle`) : ce n'est pas un serveur web qui démarre.
6. Où part la console de chaque listener, pour le bouton Logs du panneau : sa sortie standard (`lsof -a -d 1 -Ftn`) sur un tty donne le terminal Herdr parmi ses ancêtres (`{ terminal }`) ; sur un fichier, ce fichier (`{ file }`) ; sinon, si son parent est un démon Gradle (`GradleDaemon` dans sa ligne de commande : `bootRun`, `runTomcat`), le journal du démon, `~/.gradle/daemon/<version>/daemon-<pid>.out.log`, que le démon garde ouvert (`{ file }`) ; sinon `null`. Relu avec `ps` et les dossiers, seulement quand les listeners changent.
7. La liste de tous les spaces est publiée dans `shared("ports")` (`{ pid, port, space, command, args, cwd, log, state }`, triée par port), seulement quand elle change : `setShared` redessine tous les mods. Un tour qui échoue (`lsof` qui dépasse 4 s, un `ps` en erreur) laisse la dernière liste et publie son erreur dans `shared("ports-error")` (`null` au tour réussi suivant, comparé à la valeur partagée : une erreur gardée par `shared.json` d'un lancement d'avant s'efface aussi). La vue `ports` du mod `pr` lit les deux.

## Surveillance des PR

### Quand et quoi

Un premier tour 60 s après le démarrage du mod, puis toutes les 2 min, et dans les 5 s quand le rafraîchissement de la Surveillance des PR écrit `shared("pr-watch-now")` (ou dès la fin du tour en cours s'il y en a un). Les tours tournent aussi surveillance coupée : le panneau reste à jour, mais aucun agent ne part.

Chaque tour (Surveillance, merge armé, « Travailler dessus », squash) relit d'abord `~/.config/herdr-app/config.json`, rendu par `yadm alt` selon la classe de la machine : un changement s'applique sans redémarrer. Absent ou sans `owners`, aucune boucle n'appelle GitHub ni ne lance d'agent (elles agiraient sur le compte où `gh` est connecté), le registre reste tel quel et le panneau affiche « ~/.config/herdr-app/config.json absent ou invalide : lance yadm alt ».

Un tour prend un bail `shared("pr-watch-lease")`, renouvelé à chaque PR : si une autre copie du mod en tient un de moins de 4 min, le tour ne fait rien, et un tour qui a perdu le sien (lectures de plus de 4 min) s'arrête sans rien écrire. Chaque tour a son propre id de bail. Après 10 min, un tour encore en cours (un `exec` jamais revenu, vu après une veille du Mac) n'empêche plus le suivant de démarrer : celui-ci prend le bail s'il n'a pas été renouvelé depuis 4 min, sinon il ne fait rien et le tour lent finit et écrit son résultat. L'ancien tour, s'il reprend sans le bail, s'arrête au retour de son `exec` sans lancer d'agent, fermer d'onglet ni écrire le journal ou le registre. L'interrupteur est relu en direct : couper la surveillance pendant un tour arrête ses lancements, ses squashes et ses fermetures d'onglets. Il lit ensuite :

- `gh search prs --author=@me --state=open --owner=<o1> --owner=<o2> … --updated=>=<aujourd'hui - 7 j>`, un `--owner` par propriétaire de `owners` dans `~/.config/herdr-app/config.json` : une PR sans activité depuis 7 jours sort de la liste (et du panneau) ;
- les PR **adoptées** : les clés `owner/repo#N` de `~/.config/herdr-app/watch-adopted.json` (gitignoré), que le bouton « Surveiller cette PR » du panneau `pr` écrit pour une PR dont je ne suis pas l'auteur. Chacune que la recherche n'a pas trouvée et dont le propriétaire est dans `owners` est lue par `gh pr view` ; ouverte, elle rejoint la liste sans la limite des 7 jours et suit ensuite le même circuit que les miennes (rebase, squash et merge armé compris) ; mergée ou fermée, elle sort du fichier ; une lecture en échec la garde. Le fichier n'est réécrit que s'il n'a pas changé depuis sa lecture (`writeTextFile` avec le texte lu) : un clic du panneau pendant le tour l'emporte, la PR sort au tour suivant ;
- pour chaque PR, `gh pr view --json ...` (checks, commentaires, reviews) et `gh api .../commits/<sha>/check-runs` (Sonar) ;
- pour chaque dépôt, son clone local (dossiers des spaces locaux et de leurs panes, `~/dev/agents-worktree/<repo>/*`, `/Volumes/sourcecode/<repo>`, reconnu par son remote `origin`), s'il a une CI (`Jenkinsfile` ou `.github/workflows/`), une section `## Demo` dans `AGENTS.md` ou `CLAUDE.md`, le contrat QA (`.agents/qa/README.md`, que lit le skill `testing-pull-requests` de harnais, compté seulement si ce skill est installé dans `~/.claude/harnais`, classe `Work`) et un dossier `karadoc/`. Tout est lu avec git sur la branche de base de chaque PR au dernier fetch (`origin/<base>`, fetchée une fois si le clone ne l'a pas encore ; sinon, fetch en échec, la branche par défaut : `origin/HEAD`, `origin/main`, `origin/master`), jamais sur la branche checkout. Ce qui a été lu est gardé en mémoire tant que la branche de base reste sur le même commit (`cache.facts`) : un tour sans nouveau commit ne lance que 3 `git` par dépôt (son remote, ses branches `origin`, ses worktrees), car Sophos peut bloquer chaque lancement de programme. Une lecture en échec n'est pas gardée : le tour reprend la réponse du commit précédent s'il en a une, et relit au tour suivant. Pourquoi pas la branche checkout : le clone peut être sur une PR qui ajoute le premier `Jenkinsfile`, et le dépôt n'a pas de CI tant qu'elle n'est pas mergée.

Un **brouillon** n'est surveillé que si un space local ou une de ses panes montre un checkout de sa branche (son dossier ou un sous-dossier, d'après `git worktree list` du clone : `draftShown` ; chaque dossier est comparé aussi sous sa forme résolue par `realpath`, `~/dev` étant un lien vers `/Volumes/sourcecode`). Sinon il est laissé de côté comme une PR mergée : pas d'agent, pas de ligne dans `prs`, ses onglets `⟳` se ferment, le journal note « sortie de la surveillance » et il ne compte pas dans « N PR à toi ». Il revient au premier tour où un space le montre, avec son entrée d'avant (essais, sessions, durées, gardés dans `hidden` du registre tant que le brouillon est ouvert) : rouvrir son space ne redonne pas 2 essais à ses agents de correction. Une lecture GitHub en échec ne le fait pas revenir en « erreur » : seule une PR déjà surveillée garde sa ligne d'erreur (`watchedNow`). `realpath` ne tourne que dans un tour qui lit au moins un brouillon, une seule fois pour tous les dossiers (un par dossier si cet appel dépasse 30 s, pour qu'un volume réseau bloqué ne fasse pas perdre les autres). Sans cette règle, un brouillon délaissé restait dans la fenêtre des 7 jours par les pushs des agents de rebase et de Sonar. Tant que la disposition locale n'est pas restaurée (démarrage de Herdr), un brouillon déjà suivi le reste et un nouveau attend. Un brouillon ouvert par **Corriger** (vue CI) n'est donc plus suivi une fois son space fermé.

Jenkins = un check dont l'URL est un build Jenkins (un contexte `ko` l'emporte s'il y en a plusieurs). Sonar = le check-run `SonarCloud Code Analysis` ou `SonarQube Code Analysis` : `ko` si sa conclusion est `failure` ou si son résumé annonce au moins une nouvelle issue ou un hotspot. Un check Jenkins ou Sonar déjà vu sur un ancien commit et absent du nouveau compte comme « en cours ». Sauf sur une PR dont le titre contient `[SKIP_CI]` : le `Jenkinsfile` annule son build, que Jenkins rapporte à GitHub en `ERROR`, et Sonar ne tourne pas ; ce Jenkins `ERROR` compte alors comme vert et un check absent n'est pas attendu. Les marqueurs (`<!-- pr-risk -->`, `<!-- pr-review -->`, `<!-- pr-demo -->`, `<!-- testing-api-pull-requests -->`) ne comptent qu'en tête de tes propres commentaires ou reviews.

### Décision pour une PR

`decide()` dans `watch.js`. Une PR en conflit avec sa base (`mergeable` à `CONFLICTING`) passe avant tout : GitHub n'y lance aucune CI. Tant que GitHub répond `UNKNOWN` (juste après un push sur la base), la PR attend sans rien lancer ni remettre à 0. L'agent `rebase` rebase sur `origin/<base>` sans autosquash et pousse en `--force-with-lease` sur le commit d'où il est parti ; un conflit ambigu, il abandonne. Ses tentatives repartent à 0 dès que la PR n'est plus en conflit. Une PR approuvée par un humain (`reviewDecision` à `APPROVED`) qui a encore des commits `fixup!`/`amend!`/`squash!` passe, une fois ses étapes de revue faites, par l'étape `squash` : pas d'agent, `autosquash` dans `watcher.js` fait dans le worktree de surveillance `git rebase -i --autosquash --no-update-refs` sur le merge-base avec `origin/<base>` (la base ne bouge pas, le code non plus : un arbre différent de celui du head, commit de merge par exemple, est refusé sans rien pousser), puis le même push `--force-with-lease` sur le head. Si le rebase s'arrête sur un conflit, il l'abandonne et lance l'agent `squash`, qui doit retrouver le même arbre. Avant l'approbation, les fixups restent : le relecteur garde ses « changements depuis ma dernière revue ». Un verdict `pr-risk` à 0 revue humaine tient lieu d'approbation (squash, case `appr`) tant qu'il porte sur le code du head : `riskOf` lit le nombre d'humains du titre et le commit jugé sur la 2e ligne du commentaire (`<!-- pr-risk-head: <sha> -->`), `watcher.js` compare l'arbre de ce commit à celui du head (`gh api repos/<repo>/commits/<sha>`, gardé par sha), si bien que le squash, qui garde l'arbre, ne périme pas le verdict. Une demande de changements d'un humain (`reviewDecision` à `CHANGES_REQUESTED`) l'emporte sur le verdict. Un verdict à 0 humain sur un autre arbre (`staleRisk`) échange son marqueur contre `pr-risk-stale` : l'étape `pr-risk` n'est plus faite et repart, sauf sur une PR déjà approuvée ; l'onglet de cet agent se ferme une fois l'agent `done` ou `idle` (pas juste lancé), et un agent arrêté sans verdict frais est noté `silent` sur ce head, sans relance. Un verdict à 1 ou 2 humains n'est jamais relancé (pr-risk demande lui-même la revue aux relecteurs que GitHub suggère, Copilot exclu) ; un commentaire sans 2e ligne, ou un commit que gh ne trouve plus, laisse la PR attendre son approbation comme avant. La PR finit « ok » avec « pr-risk : 0 revue humaine, merge à toi » : la surveillance n'arme jamais le merge. Un refus (arbre différent, push rejeté, après quoi le worktree revient sur le head) compte comme une tentative. Deux tentatives, remises à 0 quand il n'y a plus de fixup. Son push change le head : un merge armé sur la PR est désarmé. Ton checkout de la branche, à jour avant ce push, ne compte pas comme du travail non poussé (les anciennes positions de `origin/<branche>` sont exclues). Les tentatives Jenkins et Sonar repartent à 0 quand le check est vert ou quand un nouveau commit arrive sans qu'un onglet d'agent correcteur de la PR (rebase, jenkins, sonar, squash, pr-review) soit ouvert : c'est ton push. Un commit apparu pendant que cet onglet existe est celui de l'agent, le budget reste.

```mermaid
flowchart TD
  A["PR lue par gh"] --> B{"lecture en erreur ?"}
  B -->|oui| Lerr["erreur"]
  B -->|non| C{"l'agent lancé tient encore la PR ?"}
  C -->|oui| K{"qa ou pr-demo ouvert depuis 45 min, arrêté, PR pas en pause ?"}
  K -->|oui| Lstuck["à toi, toast une fois par lancement"]
  K -->|non| Lrun["agent en cours"]
  C -->|non| D{"un autre onglet de cette PR tient ?"}
  D -->|oui| Lrun
  D -->|non| E{"PR en pause ?"}
  E -->|oui| Lpause["en pause, sans toast ni comptage"]
  E -->|non| X0{"GitHub calcule encore le conflit ?"}
  X0 -->|oui| Lwait0["en attente"]
  X0 -->|non| X{"en conflit avec sa base ?"}
  X -->|"oui, moins de 2 tentatives"| Sx["étape rebase"]
  X -->|"oui, 2 tentatives"| Lyours0["à toi, toast une fois"]
  X -->|non| F{"Jenkins ko ?"}
  F -->|oui| F1{"quality gate Sonar en échec, moins de 2 tentatives Sonar ?"}
  F1 -->|"oui : il fait échouer le build"| Ss
  F1 -->|non| F2{"déjà 2 tentatives Jenkins ?"}
  F2 -->|oui| Lyours1["à toi, toast une fois"]
  F2 -->|non| Sj["étape jenkins"]
  F -->|non| G{"Jenkins, Sonar ou un autre check en cours ?"}
  G -->|oui| Lwait1["en attente : CI en cours"]
  G -->|non| H{"Sonar ko ?"}
  H -->|"oui, moins de 2 tentatives"| Ss["étape sonar"]
  H -->|"oui, 2 tentatives"| H3{"quality gate en échec ?"}
  H3 -->|oui| Lyours2["à toi, toast une fois"]
  H3 -->|"non : à toi noté, toast"| I
  H -->|non| I{"brouillon ?"}
  I -->|oui| N
  I -->|non| K{"un autre check ko ?"}
  K -->|oui| Lyours3["à toi, sans toast"]
  K -->|non| M{"aucun check et le clone a une CI ?"}
  M -->|oui| Lwait2["en attente de la CI"]
  M -->|non| R{"première étape de revue à faire ?"}
  R -->|trouvée| Sr["étape pr-review, qa, pr-demo ou pr-risk"]
  R -->|aucune| Q{"approuvée, ou pr-risk à 0 humain sur ce code, avec des fixup! ?"}
  Q -->|"oui, moins de 2 tentatives"| Sq["étape squash : git, agent si conflit"]
  Q -->|"oui, 2 tentatives"| Lyours5["à toi, toast une fois"]
  Q -->|non| N{"Sonar noté à toi ?"}
  N -->|oui| Lyours4["à toi"]
  N -->|"non, brouillon"| Ldraft["brouillon"]
  N -->|"non, pas brouillon"| Lok["ok"]
```

L'étape de revue est la première, dans l'ordre `pr-review`, `qa`, `pr-demo`, `pr-risk`, qui n'a pas son marqueur sur la PR (un verdict `pr-risk` à 0 humain sur un autre code compte comme absent, voir plus haut) et n'a pas été fermée sans commentaire sur ce commit. `pr-demo` seulement si `AGENTS.md` ou `CLAUDE.md` de la branche de base de la PR a une section `## Demo` (le skill s'arrête sans elle), `qa` seulement si la branche de base de la PR a `.agents/qa/README.md` et que la machine a le skill (le rapport de `testing-pull-requests` commence par son marqueur `<!-- testing-pull-requests -->` ; l'ancien `<!-- testing-api-pull-requests -->` compte aussi). Un brouillon n'a jamais de revue, même avec un check en échec : il reste « brouillon ».

« L'agent lancé tient encore » : une étape de correction (rebase, jenkins, sonar) tant que son agent est `working` ou `blocked` ; `pr-review` tant que son onglet existe (il pose son marqueur avant de corriger) ; les autres étapes de revue tant que leur onglet existe sans leur marqueur. Une étape de revue dont l'onglet est fermé sans marqueur est notée « fermée sans commentaire » pour ce commit : elle ne repart pas, la suivante peut partir, et un nouveau commit la relance.

### Lancement d'une étape

```mermaid
flowchart TD
  S["étape choisie"] --> G{"surveillance coupée, maximum d'agents de surveillance pris (3 par défaut, réglable dans le panneau pr), ou, pour pr-demo et qa, karadoc pris ou un autre qa/pr-demo du même dépôt en cours ?"}
  G -->|oui| W["en attente, ou à toi si Sonar noté à toi"]
  G -->|non| P["tentative comptée pour rebase, jenkins, sonar et squash, onglet noté"]
  P --> C{"clone local trouvé ?"}
  C -->|non| Lnc["pas de clone local, tentative rendue"]
  C -->|oui| F["git fetch origin branche"]
  F --> B{"la branche est checkout ailleurs avec du travail pas poussé ?"}
  B -->|oui| Ly["à toi : tu travailles sur la branche, tentative rendue"]
  B -->|non| X{"worktree -watch existe ?"}
  X -->|non| Add["git worktree add --detach sur origin/branche, puis hooks pre-start de wt"]
  X -->|oui| D{"il a des modifs ou des commits pas poussés ?"}
  D -->|oui| Ly2["à toi : worktree de surveillance sale, tentative rendue"]
  D -->|non| Co["git checkout --detach origin/branche"]
  Add --> T["onglet claude en arrière-plan avec le prompt"]
  Co --> T
  T --> Lr["agent en cours"]
```

Une erreur git pendant la préparation donne « erreur », tentative rendue. Le worktree est `~/dev/agents-worktree/<repo>/<branche>-watch`. À sa création, `startHooks` (`watcher.js`) lance les hooks `pre-start` de worktrunk (`wt -C <dossier> hook pre-start user:` : copie du `.worktreeinclude`, `mise trust` ; ceux du `.config/wt.toml` du dépôt, venus de la branche de la PR, ne tournent pas), que `git worktree add` ne lance pas ; un échec est écrit au journal et n'arrête pas la PR. L'onglet s'appelle `⟳ #<n> <étape>` ; il s'ouvre dans le space déjà ouvert sur ce dossier, sinon dans un nouveau space, sans prendre le focus. Le prompt (`promptFor`) : jenkins lit le log avec `jk log` puis corrige et pousse, ou relance avec `jk run rerun` ; sonar corrige toutes les issues et hotspots ; puis `/pr-review <url> --fix --copilot` (une revue Copilot demandée au départ, lue avec les autres, chacun de ses commentaires reçoit une réponse), `/testing-pull-requests <url>` arrêté au rapport, son environnement démonté pour rendre les ports et les worktrees à la QA suivante (son `$QA_DIR` reste, pour corriger en reprenant sa session), `/pr-demo <url> --narrate --auto` en français (sans attendre l'accord sur le scénario) et `/pr-risk <url>`. Les pushes passent par `git push origin HEAD:refs/heads/<branche>`. Une fois son marqueur posté et son agent arrêté, l'onglet d'une étape de revue (`pr-risk`, `pr-review`, `pr-demo` ; pas `qa`) se ferme à la fin du tour suivant (surveillance allumée), et son space avec s'il était son seul onglet ; de même quand la PR a été mergée ou fermée entre-temps. Une étape de correction (rebase, squash, jenkins, sonar) n'a pas de marqueur : son onglet se ferme dès que son agent est `done` ou `idle` (sans statut, il n'a peut-être pas encore reçu sa tâche). Aucun onglet lancé depuis moins d'une minute (par un tour de n'importe quelle copie de status-jc ou par le bouton squash) n'est fermé, ni compté comme un `qa` arrêté : un Claude qui démarre est `idle` un instant avant que sa tâche lui parvienne, et le fermer alors le tuait sans session. La fermeture vient après les décisions du tour : `decide()` voit encore l'onglet d'un agent qui a poussé puis s'est arrêté, et garde le budget de tentatives. Ce que l'agent a fait se relit depuis sa case dans le panneau `pr`, qui reprend sa session Claude (chaque agent est lancé avec `claude --session-id`, l'id est gardé dans `sessions`). Jamais l'onglet affiché à l'écran, ni un onglet où tu as ouvert un autre pane. La PR d'un onglet se retrouve par son numéro et le dossier de son space (`…/agents-worktree/<repo>/<branche>-watch`). Une étape de revue arrêtée sans marqueur (pr-demo arrêté faute de section `## Demo`, port pris…) garde son onglet, qui dit pourquoi, sauf `qa` : arrêté (`done` ou `idle`) sans son rapport deux tours de suite (les marqueurs sont lus au début du tour : un rapport posté pendant le tour n'y est pas), son onglet se ferme, sans quoi il bloquerait l'appli du dépôt (« fermée sans commentaire »). Un `qa` qui a posté son rapport garde son onglet, pour y corriger les bugs.

Pas d'autre ménage : la surveillance ne supprime aucun worktree (`wt-prune` retire chaque matin un `-watch` inactif depuis 3 jours, même avec son onglet `⟳` encore ouvert, et elle le recrée au besoin), et les onglets `⟳` restés ouverts (qa avec son rapport, une autre étape arrêtée sans marqueur) sont à toi de fermer. Le seul toast est celui de « à toi » après 2 tentatives de rebase, Jenkins, Sonar ou squash (une fois par étape, jusqu'au retour au vert, à ton push, à la fin du conflit ou des fixups).

## Le registre `shared("pr-watch")`

```js
{
  on: false,          // interrupteur Surveillance ; un registre neuf démarre coupé
  me: "jcgay",        // mon login gh, pour le bouton « Surveiller cette PR » du panneau
  paused: ["owner/repo#N"],
  at: 1763300000000,  // début du dernier tour (ms)
  every: 120000,      // période des tours ; next : quand le minuteur lance le suivant ; running: true pendant un tour (bandeau du panneau)
  maxAgents: 4,                       // écrit par le panneau pr (− / +), lu en direct ; absent : 3
  agents: { busy: 2, max: 4 },        // agents de surveillance occupés en fin de tour, max suit maxAgents
  karadoc: "⟳ #5471 qa" | null,        // l'onglet qui tient karadoc
  durations: { "agent:qa": [ms, …], "ci:jenkins": [ms, …] }, // 10 dernières durées par étape
  hidden: { "owner/repo#N": { … } }, // l'entrée des brouillons ouverts qu'aucun space ne montre, reprise à leur retour
  aside: [{ key, url, title }],      // ces brouillons laissés de côté ce tour, pour le pli « Brouillons hors surveillance » du panneau
  sonarRepos: ["owner/repo"],         // repos où Sonar a déjà rapporté : ailleurs, case sonar en pointillé
  error: null,        // erreur du tour entier (gh search, gh api user), suivie de sa piste (readHint)
  searchFails: 0,     // tours d'affilée où la recherche des PR a échoué : le journal l'écrit au 2e
  journalOn: false,   // `on` vu par le dernier tour, pour journaliser l'interrupteur
  prs: {
    "owner/repo#N": {
      url, title, head,                  // dernier commit de tête vu
      author,                            // login de l'auteur (gardé pendant une erreur de lecture) : « de <auteur> » dans le panneau
      attempts: { jenkins: 0, sonar: 0 },
      told: { jenkins: false, sonar: false }, // toast « à toi » déjà montré
      seen: { jenkins: false, sonar: false }, // ce check a déjà rapporté sur la PR
      launched: { step, head, tab, at } | null, // étape en cours ou dernière lancée, at : son lancement
      silent: { "<sha>": ["pr-demo"] },       // fermées sans commentaire, commit courant seulement
      sessions: { "<étape>": { id, folder, at } }, // dernière session Claude de chaque étape, reprise par le panneau pr
      label, why, error,                      // étiquette, ligne d'explication, erreur de la PR
      band: ["ok", "run", …],                 // 9 cases (3 pour un brouillon) : ok run wait ko me todo skip
      ci: { jenkins: { head, since } | null, sonar }, // check vu tourner depuis since, pour sa durée
      clock: { step, since, readyAt } | { yours: true } | null, // étape en cours, prête à approuver vers
      fixups, draft,                          // pour Squasher et Merger quand tout est vert du panneau
      work: { folder, exists } | null,        // dossier qu'ouvrirait ⌨ (null : pas de clone)
      blocker: { step, url } | null,          // check abandonné (jenkins : sa console, sonar : son analyse), ouvert par le clic du panneau sur une PR à toi
      errorRounds,                            // tours d'affilée où GitHub n'a pas pu lire la PR
    },
  },
}
```

status-jc réécrit tout le registre en fin de tour, sauf `on` et `paused` qu'il relit juste avant d'écrire pour ne pas écraser un clic fait pendant le tour. `prs` est reconstruit à chaque tour avec les seules PR trouvées par la recherche. Le panneau PR lit le registre, n'écrit que `on` (interrupteur) et `paused` (boutons pause et lecture), et demande un tour par `shared("pr-watch-now")`.

La bande, les durées et l'estimation viennent de `pipeline.js`. Une durée d'agent va de son lancement au tour qui le voit s'arrêter (une review seulement avec son marqueur) ; celle de Jenkins ou Sonar du premier tour qui le voit tourner au premier qui le voit fini sur le même commit, ou les horodatages du check-run de Sonar (sans Jenkins, ceux des checks GitHub Actions, sous `ci:jenkins`). L'estimation est la médiane des 10 dernières durées, à partir de 3, et ajoute un passage de CI après un `pr-review` à faire (ses fixups relancent la CI). Le panneau trie les lignes par étiquette : à toi, erreur, pas de clone local, agent en cours, en attente, brouillon, en pause, ok. Sa pastille « Brouillons (N) » masque les brouillons, sauf ceux à toi, en erreur ou sans clone local ; ce choix vit dans `shared("pr-watch-view")`, que status-jc ne réécrit pas. Un clic sur une ligne va à l'agent de `launched.tab` s'il existe, sinon ouvre la PR.

`shared("pr-watch-lease")` vaut `{ at, id }` pendant un tour, `null` sinon.

## Squash à la demande

L'action **Squasher** (confirmée par un second clic) de la ligne Squash ou d'une PR de la Surveillance écrit `{ state: "asked", at }` sous `"<owner>/<repo>#<N>"` dans `shared("pr-squash")`. Toutes les 5 s, `squasher.js` en prend une (`running`), lit la PR avec gh, prépare le worktree de surveillance comme pour un agent (refusé si tu travailles sur la branche sans avoir poussé, si ce worktree est sale, si la PR est en pause ou si un onglet `⟳ #N` est ouvert) et appelle le même `autosquash` que l'étape `squash`, sans attendre d'approbation. Un conflit ouvre l'onglet `⟳ #N squash` et passe l'entrée à `{ state: "agent", tab }` : elle reste, bouton masqué, jusqu'à ce que cet onglet se ferme, qu'il n'y ait plus d'agent dedans (Claude quitté, un shell reste) ou que son agent soit `done` ou `idle` (`squashAgentOver` dans `watch.js`), jamais dans ses 15 premières secondes : l'onglet et l'agent n'apparaissent pas tout de suite. Succès : l'entrée disparaît et un tour de surveillance part aussitôt (`shared("pr-watch-now")`, comme ↻), sans quoi le bouton « Squasher N fixup! » de la Surveillance resterait jusqu'au tour suivant ; un échec y laisse `error`, affichée 5 min sous la ligne. Après le push forcé, ton checkout de la branche est en retard : `git pull --rebase` le remet sur la PR.

## Merge armé

Le bouton « Merger quand tout est vert » du résumé de la PR (panneau `pr`) écrit la PR dans `shared("pr-merge")` : `{ "<owner>/<repo>#<N>": { head, at, why, error } }`, `head` étant le commit de tête au moment du clic, et `at` l'heure du clic. Ce mod le relit toutes les minutes, sans appel gh si rien n'est armé, que la surveillance soit coupée ou non et quel que soit l'auteur de la PR. Pour chaque PR, `gh pr view --json state,headRefOid,statusCheckRollup,commits` puis `mergeStep` :

| Situation | Effet |
|---|---|
| PR fusionnée ou fermée | désarmée, sans toast |
| commit de tête ≠ celui armé | désarmée, toast « nouveau commit, merge annulé » |
| un commit `fixup!`, `amend!` ou `squash!` | désarmée, toast |
| aucun check, un check en cours ou en échec | on attend (`why` le dit au panneau) ; un build instable relancé peut repasser vert |
| un `Jenkinsfile` au commit de tête, mais Jenkins n'a pas encore rapporté (build en file) | on attend |
| PR armée avant tout tour de la surveillance depuis l'armement (`shared("pr-watch").at` ≤ `at`), absente de ses `prs` | on attend ce tour : une PR qu'on vient d'ouvrir n'y est pas encore ; après, absente, elle merge sur ses seuls checks (raccourci : une PR que `gh search` n'indexe pas encore à ce tour aussi) |
| PR suivie (`shared("pr-watch").prs`), surveillance coupée ou PR en pause | on attend, `why` le dit : aucun agent ne remplira la bande (allumer la surveillance ou merger à la main) |
| PR suivie : son entrée n'a pas encore vu le commit de tête, ou une case rev, qa, demo, risk ou appr n'est ni `ok` ni `skip`, ou est `skip` parce que son onglet s'est fermé sans commentaire (`silent`) | on attend, `why` nomme les étapes pas finies (« Merger quand tout est vert » veut dire toute la bande). git, jenk et sonar sont des checks, déjà attendus ci-dessus |
| tout vert (checks, et bande si suivie) | `gh pr merge --rebase --match-head-commit <head armé>` ; succès : désarmée, toast « fusionnée » (un échec sur une PR déjà `MERGED` compte comme un succès) ; refus : toast « merge refusé », l'entrée reste avec `refused` et l'erreur, plus jamais retentée, jusqu'à **Effacer** dans le panneau |
| `gh pr view` échoue | toujours armée, `error` gardée, sans toast |

En fin de tour, `applyResults` ne modifie une entrée que si son `at` n'a pas changé : un désarmement ou un nouvel armement fait pendant le tour l'emporte. Le tour revérifie aussi `at` juste avant un toast ou un merge. Un bail `shared("pr-merge-lease")`, renouvelé à chaque PR, évite deux merges par deux copies du mod.

## Travailler sur une PR

Le bouton ⌨ « Travailler dessus » d'une ligne de la Surveillance (panneau PR) écrit `{ state: "asked" }` sous la clé de la PR (`owner/repo#N`) dans `shared("pr-open")`. Un minuteur de 5 s (`opener.js`) la prend, une à la fois :

| PR | Worktree | Pause |
|---|---|---|
| brouillon | celui de la branche ; sinon `wt switch <branche> --no-cd --format=json` le crée, son dossier lu dans le JSON | aucune (la surveillance ne fait rien sur un brouillon) |
| prête | `…/agents-worktree/<repo>/<branche>-watch` tel quel, jamais remis sur origin ; absent : recréé détaché sur `origin/<branche>`, avec les hooks `pre-start` de wt | ajoutée à `pr-watch.paused`, entrée `held` avec le dossier |

Un espace local déjà sur ce dossier est sélectionné, sinon un espace s'ouvre avec `claude`. Dès qu'aucun espace local (son dossier ou le cwd d'une de ses panes, sous-dossiers compris, `~/dev` comme `/Volumes/sourcecode`) ne montre plus le dossier d'une entrée `held`, la pause est levée et l'entrée effacée ; rien n'est levé tant que le layout local n'est pas lu (démarrage, reconnexion). Une PR déjà en pause à la main n'est pas `held` : elle reste en pause. Un nouveau clic sur une PR `held` garde la pause à l'ouverture, même si la réouverture échoue. Un tour de surveillance relit la pause juste avant de décider puis avant de lancer : un clic pendant le tour suffit. Une erreur (pas de clone local, gh, git, wt) devient `{ state: "error", error }`, affichée 5 min sur la ligne ; rien n'est ouvert ni mis en pause.

Deux copies de `status-jc` : la demande passe à `opening` avec l'id de la copie avant tout appel, l'autre la laisse. Une ouverture de plus de 15 min (copie morte) redevient demandée. L'état vit hors de `pr-watch` : le tour de surveillance réécrit ce registre en fin de tour (il garde `on` et `paused`).

## Journal

Chaque tour de surveillance et chaque merge armé ajoutent leurs lignes à `~/Library/Logs/herdr-watch.log` (`AAAA-MM-JJ HH:MM  owner/repo#N  texte`, `-` à la place de la PR pour l'interrupteur), que le panneau Journal (`mods/journal/`) affiche. Au plus une ligne par PR et par tour, et seulement surveillance active : un agent lancé (`agent <étape> lancé (session <uuid>)`, l'id de sa session Claude que `addition` lit pour son `--by step`, même quand deux s'enchaînent sous « agent en cours »), sinon un changement d'étiquette (`<étiquette> : <pourquoi>`, ou le pourquoi seul quand il commence par l'étiquette ; ce qui dit aussi la fin d'un agent), sinon le toast du tour. Une PR qui alterne entre deux étiquettes sur le même commit ne remplit plus le journal : un changement d'étiquette qui redonne l'une de ses deux dernières lignes (gardées dans `logged` de son entrée, avec le commit de tête) n'est pas réécrit si ces deux lignes sont du même commit, sans lancement d'agent ni ligne urgente. Un nouveau push, un agent lancé ou une ligne « à toi », « erreur » ou « merge refusé » s'écrit toujours. Une PR que GitHub n'a pas pu lire dit pourquoi et quoi faire (`readHint` de `watch.js`, d'après la 1re ligne de l'erreur de gh : « réseau ou VPN ? », « connexion gh expirée, lance gh auth status », limite de l'API, PR introuvable, sinon « réessayé au prochain tour » ; un jeton refusé par le SAML de l'organisation et un `gh` absent du PATH ont leur propre piste) et attend son 2e tour d'erreur d'affilée (`errorRounds`, compté par `decide`) : un raté passager n'écrit rien. Quand toutes les PR surveillées échouent (au moins 2), c'est GitHub : une seule ligne `erreur : GitHub injoignable depuis 2 tours, N PR non lues`, sans clé de PR. Quand c'est la recherche des PR elle-même qui échoue (réseau coupé, `gh` déconnecté : le cas le plus courant, le tour s'arrête avant toute PR), une ligne `erreur : recherche des PR sur GitHub impossible : <piste>` s'écrit au 2e échec d'affilée. La ligne de panne s'écrit une fois par panne ; une PR encore en erreur quand la panne finit a ensuite sa propre ligne, une fois. Le retour à l'état écrit avant l'erreur ne s'écrit pas. Les autres erreurs (squash refusé, surveillance plantée sur une PR) s'écrivent tout de suite. Une PR nouvelle écrit son état, une PR qui sort de la recherche `sortie de la surveillance`. L'interrupteur est écrit au tour suivant, en comparant `on` au `journalOn` gardé dans le registre (jusqu'à 2 min de retard, un aller-retour rapide est perdu). Le merge écrit `fusionnée` ou `merge refusé : <erreur>`. Une écriture ratée part dans la console du mod, le tour continue. Après chaque écriture, le nombre de lignes du fichier (`wc -l`) part dans `shared("journal-lines")`, et les numéros des lignes qui demandent d'agir (« à toi », « erreur », « merge refusé » : `urgent()` de `journal.js`, les 200 derniers) dans `shared("journal-urgent")`, pour la pastille du bouton Journal. Le fichier n'est jamais tronqué.

## Fichiers et tests

| Fichier | Rôle |
|---|---|
| `mod.json` | Origine du clone (`workspace-status` 0.1.15). |
| `main.js` | La vue : barre d'état, minuteurs des ports et de l'usage Claude (5 s), de la surveillance (60 s puis 2 min, et la demande de tour relevée toutes les 5 s), du merge armé (1 min), des ouvertures et des squashs (5 s), écriture du registre. |
| `ports.js` | Fonctions pures des ports : lecture de lsof et ps, space d'un listener, où part sa console, santé, quoi interroger. |
| `watch.js` | Fonctions pures de la surveillance : signaux d'une PR, `decide`, prompts, lecture de git. Sans import Herdr. |
| `pipeline.js` | Fonctions pures de la bande d'étapes : cases, mesures de durée, médiane, estimation, worktree de ⌨. Sans import Herdr. |
| `watcher.js` | Un tour : bail, appels gh et git, clone local, worktree `-watch`, ouverture des onglets. |
| `merge.js` | Fonctions pures du merge armé : `mergeStep`, `applyResults`. Sans import Herdr. |
| `merger.js` | Un tour de merge armé : bail, appels gh, toasts. |
| `squasher.js` | Un passage de squash à la demande : demande du panneau, gh, worktree, `autosquash`, agent sur conflit. |
| `open.js` | Fonctions pures de l'ouverture : chemin du `-watch`, pause posée, pauses à lever. Sans import Herdr. |
| `opener.js` | Un passage d'ouverture : demande, gh, worktree, espace, pause. |
| `journal.js` | Fonctions pures du journal : lignes d'un tour, format d'une ligne. Sans import Herdr. |
| `journal-file.js` | Ajout des lignes au fichier du journal. |
| `usage.js` | Fonctions pures de l'usage Claude : fenêtres encore valides, heure de remise à zéro, rythme de la fenêtre de 5 heures (usage projeté à la remise à zéro, heure du plein), texte de l'infobulle. Sans import Herdr. |
| `ports.test.mjs`, `watch.test.mjs`, `pipeline.test.mjs`, `merge.test.mjs`, `open.test.mjs`, `journal.test.mjs`, `usage.test.mjs` | Tests `node:test` des fichiers purs. |

```sh
node --test ~/.config/herdr-app/mods/status-jc/*.test.mjs
herdr-app check ~/.config/herdr-app/mods/status-jc
```

`watcher.js`, `merger.js`, `squasher.js` et `main.js` n'ont pas de test : ils parlent à Herdr, gh et git.

## À savoir

- Herdr refuse un import hors du dossier du mod (`resolves outside the application directory`). D'où `jenkinsBuild` et `checks` copiés depuis `mods/pr/model.js`, et les étiquettes recopiées dans le panneau : renommer une étiquette dans `LABELS` sans toucher `looks` de `mods/pr/main.js` la classe en dernier.
- `shared()` est persisté par Herdr dans `~/.config/herdr-app/shared.json` : le registre, l'interrupteur et les pauses survivent à un redémarrage. La pause n'est jamais nettoyée, exprès : une PR calme sortirait de la recherche à 7 jours et perdrait sa pause.
- La surveillance est ici et pas dans le panneau parce qu'une copie de mod ne démarre qu'à son premier affichage ; la barre d'état est toujours affichée dans `jc`. Deux copies (deux fenêtres, changement de layout) : le bail évite les doubles lancements.
- `tab.new` ne rend pas d'id : les onglets sont retrouvés par leur nom `⟳ #<n> <étape>`. Ne pas les renommer.
- Un Claude qui attend une réponse texte (scénario de `pr-demo` à approuver) se lit `idle` ou `done`, pas `blocked` : d'où les étapes de revue qui tiennent la PR tant que leur onglet existe.
- Pas de `structuredClone` dans le runtime Herdr : `decide` copie l'entrée en JSON. Pas de `setTimeout` : `cx.timer`.
- `pr-demo` et `qa` démarrent karadoc sur des ports fixes : un seul des deux à la fois, toutes PR confondues, et seulement pour un repo dont le clone a un dossier `karadoc/` (arthur) ; ailleurs (ordostruct…) ils partent sans attendre karadoc. Dans tous les dépôts, ils démarrent l'appli sur les ports que fixe `.agents/qa/README.md` : un seul `qa` ou `pr-demo` à la fois par dépôt (`appTaken`), les autres attendent avec « #N occupe déjà l'appli de ce dépôt », y compris derrière un agent qui tourne encore pour une PR mergée ou fermée. Un `qa` ou `pr-demo` dont l'onglet tient encore sa PR 45 min après son lancement (`KARADOC_MAX_MIN`, ils durent 30 min au plus) sans que son agent travaille (une question, une demande de permission) passe la PR « à toi », avec un toast une fois par lancement (pas sur une PR en pause) : une question restée sans réponse dans son onglet bloquerait sinon tous les autres `qa` et `pr-demo` sans que rien ne le dise. Un clic sur la ligne va à son onglet.
- Jenkins n'est lisible qu'avec le VPN ; sans, l'agent jenkins doit le dire et s'arrêter.
- Le login GitHub (`gh api user`) et les clones trouvés sont gardés en mémoire jusqu'au redémarrage du mod.
- Un worktree `-watch` laissé avec du travail pas poussé bloque la PR en « à toi » jusqu'à ce que tu le pousses ou le nettoies.

## Conception

- [Surveillance des PR](../../docs/2026-11-14-pr-watch-design.md) et son [plan](../../docs/2026-11-14-pr-watch-plan.md)
- [Mettre une PR en pause](../../docs/2026-11-16-pr-watch-pause-design.md)
- [Ne pas lancer d'agent sur une branche où je travaille](../../docs/2026-11-16-pr-watch-busy-branch-design.md)
- [Merge armé](../../docs/2026-11-17-pr-armed-merge-design.md)
- [Journal](../../docs/2026-11-18-watch-journal-design.md)

Les conceptions peuvent être en retard sur le code : le code fait foi.
