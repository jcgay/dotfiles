# spaces-jc

Clone du mod `spaces` de Herdr (version 0.1.16, voir `cloned_from` dans `mod.json`). C'est la liste des spaces en haut de la sidebar.

## Ce que le clone ajoute

Trois choses :

- un bouton dossier à gauche du `+` de l'en-tête, qui ouvre le mod [`projects`](../projects/README.md) (`⌘⇧O`) ; masquée en mode rail ;
- l'avatar d'un space devient l'icône JetBrains du dépôt (`.idea/icon.svg`, `icon.png`, `icon_dark.svg`) au lieu de la lettre colorée, détaillé ci-dessous ;
- moins de processus `git` lancés, détaillé dans « Quand git est relu ».

## L'icône du dépôt

- Tous les worktrees d'un dépôt prennent l'icône du checkout principal : pas besoin de `.idea` dans chaque worktree.
- Sur un thème sombre, `icon_dark.svg` s'il existe, sinon l'icône claire.
- Sans icône, la lettre colorée d'origine reste.
- Seuls les spaces locaux ont une icône : un space sur une autre machine garde sa lettre.
- Les lignes de worktree rangées sous leur dépôt (`├─`, `└─`) n'ont pas d'avatar, icône ou pas : elles montrent le glyphe de branche, comme l'original.
- Ce que chaque ligne dessine devant son nom est publié dans `shared("space.marks")` (`{ icon }`, `{ tree: true }` ou `{ letter, fill }`, par id de space, seulement quand ça change), pour que le panneau Ports du mod `pr` montre les mêmes icônes.
- Une icône ajoutée ou changée apparaît au prochain passage git du space une fois le cache d'une minute expiré. La fin d'une commande ou d'un tour d'agent dans le dépôt déclenche ce passage ; sinon c'est le passage de secours, toutes les 5 min (`WATCHED_FALLBACK`) et fenêtre active seulement.

## Quand git est relu

Sur cette machine, Sophos peut bloquer chaque lancement de programme : le clone en fait moins que l'original.

- **Par space, 2 processus au lieu de 4** : un seul `git rev-parse` donne le dossier, le dépôt et la branche (`placeOf`), puis `git rev-list` l'avance et le retard. Si la réponse ne fait pas trois lignes (dossier dont le nom contient un retour à la ligne, branche sans commit, dépôt bare), il repose les questions une par une, comme l'original.
- **Après une écriture dans le `.git` d'un dépôt** (surveillé par `watchFolder`), ses spaces sont relus tout de suite, puis au plus une fois toutes les 5 s (`WATCH_GAP`, `repoLooks`) : un fetch ou un rebase en écrit des dizaines. La dernière écriture est toujours relue.
- **Passage de secours** : toutes les 5 min pour un dépôt local surveillé (`WATCHED_FALLBACK`), toutes les 60 s (`FALLBACK`) pour un space distant, un dépôt dont la surveillance a échoué ou un space dont la dernière lecture git a échoué.
- Un nouveau space, un `cd`, la fin d'une commande ou d'un tour d'agent relisent tout de suite, comme l'original.

## Comment l'avatar est choisi

`check()` lit déjà le `git-common-dir` de chaque space. Quand il finit par `/.git`, le dossier parent est le checkout principal, et `iconOf()` cherche l'icône là.

```mermaid
flowchart TD
    A["check() d'un space"] --> B{"space local ?"}
    B -- non --> L["lettre colorée"]
    B -- oui --> C{"git-common-dir finit par /.git ?"}
    C -- "non (dépôt bare...)" --> L
    C -- oui --> D{"cache du dépôt < 60 s ?"}
    D -- oui --> R["réutilise la promesse en cache"]
    D -- non --> E["copyIcon(checkout principal)"]
    E --> F{"main/.idea existe ?"}
    F -- non --> N["aucun fichier : {}"]
    F -- oui --> G["claire : icon.svg, sinon icon.png"]
    G --> H["cmp avec icons/id.ext, cp seulement si différent"]
    H --> I["icon_dark.svg ? cmp puis cp vers icons/id.dark.svg, sinon rm"]
    I --> J["{ icon, iconDark: dark ?? icon }"]
    E -. "exec en erreur" .-> X["oublie le cache, {} cette fois"]
    R --> K
    J --> K{"isDark(t.chrome) ?"}
    N --> K
    X --> K
    K -- sombre --> KD["iconDark"]
    K -- clair --> KC["icon"]
    KD --> M{"une image ?"}
    KC --> M
    M -- oui --> IMG["image(icon), 18 px, coins arrondis"]
    M -- non --> L
```

Quelques détails :

- `<id>` est le chemin du checkout où chaque caractère non alphanumérique devient `_<code hexa>_` (`/Volumes/sourcecode/arthur` donne `_2f_Volumes_2f_sourcecode_2f_arthur`) : deux chemins différents n'ont jamais le même `<id>`.
- Le script `sh` supprime l'ancienne extension quand une icône passe de png à svg (ou l'inverse), et le `.dark.svg` quand `icon_dark.svg` disparaît.
- `isDark()` calcule la luminance de `t.chrome`, la couleur sous l'avatar. Il ne lit que `#rgb` ou `#rrggbb` : une autre forme de couleur serait vue comme claire.
- Le texte d'alerte (machine déconnectée, login requis) est le `blocked` du thème passé par `readableOf`, copie de celle du panneau PR : éclairci jusqu'à 4.5:1 sur `t.chrome`.

## Maintenance du clone

Herdr ne met jamais à jour un clone. L'original `mods/spaces/` est committé à côté : c'est la base de fusion. `herdr-upstream`, lancé par `dot`, fusionne dans `main.js` ce que Herdr a changé dans l'original depuis le dernier commit.

En cas de `main.js.conflict` : reporter à la main les changements dans `main.js`, supprimer le `.conflict`, `herdr-app check ~/.config/herdr-app/mods/spaces-jc`, puis committer le clone et le nouvel original ensemble. Détails dans `~/.config/CLAUDE.md`, section « Herdr desktop app ».

## Fichiers

| Fichier | Rôle |
|---|---|
| `main.js` | Le mod, original + `isDark`, `iconOf`, `copyIcon`, `fallback` |
| `place.js` | Lecture de la réponse de git et délai entre deux passages, testés par `place.test.mjs` |
| `mod.json` | `cloned_from` : ce que `herdr-upstream` lit pour trouver l'original |
| `icons/` | Copies des icônes, écrites par le mod. Pas committé |
| `gpui-kit.d.ts`, `jsconfig.json` | Écrits par Herdr, ne pas committer |

## Pièges

- `image()` ne lit que sous `~/.config/herdr-app` (`appHome()`) : d'où la copie dans `icons/` au lieu de pointer vers le `.idea` du dépôt.
- Écrire un fichier dans le dossier du mod recharge le mod et relance `init()`, qui vide le cache. Le script ne copie donc que si le contenu diffère (`cmp -s`) : sinon chaque copie déclencherait un rechargement, puis une nouvelle copie, en boucle.
- Pour la même raison, ne rien créer d'autre dans ce dossier pendant que Herdr tourne sans s'attendre à un rechargement.
- `icons/` est ignoré par yadm dans `~/.gitignore`.
- Un dépôt avec seulement `icon_dark.svg` n'a pas d'icône sur un thème clair : la lettre s'affiche.
