# Panneau Pull request : une branche sans PR

**Pourquoi** : passer d'une branche sans PR (`master`, un sprint, une branche pas encore en PR) à GitHub, son build ou son analyse Sonar sans chercher l'URL.

**Ce qu'on voit** : en-tête « Branche », le nom de la branche (clic : GitHub), « Pas de PR », puis les lignes Build, Déployée, Checks et Jira d'une PR, chacune seulement si elle a une donnée, et « Créer la PR ». « Pas poussée sous ce nom » sans lien si GitHub ne connaît pas la branche.

**Approches**

- Retenue : un appel GraphQL `gh api` quand `gh pr view` ne trouve pas de PR. Le `statusCheckRollup` du dernier commit poussé a la même forme que celui d'une PR : mêmes lignes, même code, et Sonar, Deployment Finder et GitHub Actions viennent avec.
- Écartée : chercher le job avec `jk`. Il faudrait deviner son dossier (arthur en a dans `github` et `Docker CI`), et ni Sonar ni Actions n'en sortent.

**Limites** : l'état est celui du commit ; une branche neuve sans commit à elle montre le build de sa branche d'origine, nommée sur la ligne et sans relance. La branche est cherchée sous son nom local, dans le dépôt du remote qu'elle suit. Une branche dont `gh pr view` trouve la PR, même mergée, garde l'affichage PR.
