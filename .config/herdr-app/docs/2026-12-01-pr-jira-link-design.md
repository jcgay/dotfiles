# Lien Jira dans le panneau PR

## Pourquoi

Quand je travaille sur un ticket Jira, je veux rouvrir ce ticket d'un clic depuis le panneau PR, sans le chercher dans Jira.

## Ce qu'on fait

- `jiraKey(branch)` dans `mods/pr/model.js` (pur, testé dans `model.test.mjs`) : la clé `ABC-123` au début du nom de branche ou après un `/`, sans chiffre derrière, casse ignorée, rendue en majuscules. C'est la règle de `start-work` (`branchFor`). `MERLIN-2321-tri` et `feat/merlin-2321` donnent `MERLIN-2321`, `fix/ci-master-12` rien.
- Le panneau PR affiche une puce cliquable `MERLIN-2321` (infobulle « Ouvrir le ticket dans Jira ») qui fait `exec("open", [`${jira.url}/browse/${clé}`])` :
  - avec une PR : sur la ligne `#N · état · +/−` sous le titre ;
  - sans PR : sous « Pas de PR pour … » (mon choix : le ticket sert avant que la PR existe).
- Pas de puce sans `jira.url` dans `config.json` (machine perso) ni sans clé dans la branche.
- `mods/pr/README.md` et la section « Panneau PR » de `herdr-app/README.md` mis à jour.

## Approches

- **Retenue :** la clé lue dans le nom de branche, l'URL dans `config.json` que le panneau lit déjà. Aucun appel réseau.
- Écartée : la clé lue dans le titre de la PR, qui ne la porte pas toujours, et qui n'existe pas encore avant la PR.
- Écartée : appeler Jira pour afficher titre et état du ticket. Un appel et un token de plus pour un besoin de lien.

## Hors champ

Titre ou état du ticket, lien dans la barre d'état ou la sidebar.
