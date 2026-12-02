# Notifications macOS des agents

## Pourquoi

Quand je suis dans une autre app, rien ne me dit qu'un agent de Herdr a fini ou m'attend :
les toasts de Herdr sont dessinés dans sa fenêtre, ses sons sont remplacés par `silence.mp3`,
et je masque le Dock (donc son badge). Je veux une notification macOS, sans sapin de Noël.

## Le problème de « done »

Un agent « done » peut avoir fini une tâche dont je n'attends rien, ou être prêt pour la
suivante : seul moi le sais. Filtre retenu (choisi en discussion) :

- **Mes agents seulement** : jamais ceux que la surveillance des PR de `status-jc` lance
  (reconnus par le nom d'onglet qu'elle garde dans `entry.launched.tab`). Les agents
  « Corriger » du panneau ci comptent comme les miens : c'est moi qui clique.
- **Une durée** : un « done » ne notifie que si l'agent a travaillé au moins 2 minutes
  d'affilée ; une réponse courte, je l'ai vue passer. Le temps passé « blocked » à m'attendre ne compte pas : la durée repart quand l'agent reprend.
- « blocked » notifie toujours (agents à moi), y compris un agent tout neuf dont le premier état est « blocked ».
- Rien tant que Herdr est l'app active : ses propres toasts s'en chargent, une notification macOS en plus ferait doublon.

## Approches

- **Retenue : `status-jc` détecte les transitions et appelle `terminal-notifier`.** Il voit
  déjà `agents()` à chaque rendu et tient le badge du Dock.
- Écartée : un mod `toast` qui passe les toasts de Herdr au système. Ses `props()` ne disent
  ni la durée du travail ni qui a lancé l'agent : le filtre est impossible.
- Écartée pour l'instant : une icône SwiftBar dans la barre de menu. Indicateur à consulter,
  pas une interruption ; à reprendre si elle manque.

## Comportement

- Une notification par passage dans l'état (working → done, * → blocked), jamais répétée.
- Titre : l'espace ; sous-titre : le titre du terminal ; texte : « t'attend » ou « terminé (6 min) » avec le nom de l'onglet.
- Clic : `terminal-notifier -activate dev.herdr.app -execute "herdr-app do pane.focus …"` (montre aussi l'espace et l'onglet).
- Vérifié à chaque rendu et par un minuteur de 2 s : les minuteurs d'un mod tournent fenêtre cachée, le rendu peut s'arrêter.
- Inchangé : sons silencieux, toasts dans la fenêtre, badge du Dock.

## Laissé au builder

- La décision dans une fonction pure (`notify.js` ou dans `model.js` de status-jc) testée
  par `node:test` : durée, onglets de la surveillance, agent regardé, pas de doublon.
- Comment identifier un agent d'un rendu à l'autre (champs de `agents()`).
- `terminal-notifier` absent : rien ne part, sans erreur.
- README de `status-jc` et `~/.config/herdr-app/README.md` à jour.
- macOS peut demander d'autoriser `terminal-notifier` au premier envoi.
