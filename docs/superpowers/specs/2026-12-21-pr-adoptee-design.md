# PR adoptée dans la Surveillance des PR

## Pourquoi

La Surveillance (`status-jc`, panneau `pr`) ne suit que les PR dont je suis l'auteur (`gh search prs --author=@me`). Certaines PR ouvertes par un autre, surtout des bots (Renovate : `softwarevidal/arthur#5631`, auteur `vidal-rm`, commits de moi et de Claude), je les reprends et veux qu'elles passent par le même circuit : corrections Jenkins/Sonar, rebase, reviews, qa, demo, pr-risk, squash, merge armé.

## Objectifs

- Un geste explicite pour faire entrer une PR d'un autre dans la Surveillance, et un pour l'en sortir.
- Une PR adoptée est traitée exactement comme une des miennes par `decide()` : mêmes étapes, mêmes pushs, y compris rebase et squash en `--force-with-lease`.

## Non-objectifs

- Aucune règle automatique (PR où j'ai poussé, PR assignée) : seulement le bouton.
- Pas de traitement à part pour la PR d'un humain : le bouton vaut consentement.

## Anti-objectifs

- Une PR qui entre sans que je l'aie demandé.
- Une PR adoptée qui disparaît d'elle-même tant qu'elle est ouverte (redémarrage de Herdr, 7 jours sans activité).

## Approches

1. **Liste dans le registre `shared("pr-watch")`**, à côté de `paused` : le panneau l'écrit, status-jc la lit. Écartée : `shared` vit en mémoire, un redémarrage de Herdr repart de `FRESH` et vide la liste (comme `paused` aujourd'hui).
2. **Label GitHub** (`surveillance`) cherché par `gh search prs --label` : survit à tout, mais écrit sur la PR, visible des collègues, pour un réglage qui n'est qu'à moi. Écartée.
3. **Fichier local** `~/.config/herdr-app/watch-adopted.json` (gitignoré, état de la machine), écrit par le panneau, relu par status-jc à chaque tour. **Retenue** : survit au redémarrage, ne touche pas GitHub, `fs` des mods écrit sous `~/.config/herdr-app`.

## Ce qui est décidé

- **Entrée** : bouton « Surveiller cette PR » dans le résumé de la PR affichée (panneau `pr`), quand elle est ouverte et que je n'en suis pas l'auteur. Sur une PR adoptée, il devient « Ne plus surveiller ». Le clic écrit le fichier puis demande un tour (`shared("pr-watch-now")`).
- **Fichier** : une liste de clés `owner/repo#N`.
- **Tour** (`watcher.js`) : après la recherche `--author=@me`, chaque clé adoptée dont le propriétaire est dans `owners` est lue (`gh pr view`) ; ouverte, elle rejoint `found` sous la même forme, sans la borne des 7 jours ; mergée ou fermée, elle sort du fichier. Une clé déjà trouvée par la recherche n'est pas doublée. Une lecture en échec garde la clé.
- **Le reste du circuit est inchangé** : règle des brouillons, pause, merge armé, marqueurs (seuls mes commentaires comptent).
- **Panneau** : la ligne d'une PR adoptée porte « de <auteur> » ; elle compte dans « N PR à toi » comme les autres.

## Laissé au constructeur

- Où l'auteur est lu (champ `author` ajouté à `VIEW_FIELDS` et au registre, ou au `FIELDS` du panneau).
- Le module pur qui fusionne recherche et adoptées, testé avec `node:test`.
- Mise à jour des README de `status-jc`, `pr` et de `.config/herdr-app/README.md`, et l'entrée `.gitignore`.
