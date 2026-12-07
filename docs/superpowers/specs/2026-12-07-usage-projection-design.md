# Projection de l'usage Claude 5 h dans la barre Herdr

## Pourquoi

Savoir pendant la fenêtre de 5 h si, au rythme actuel, je vais atteindre la limite
avant le reset, pour me demander à temps ce dont j'aurai vraiment besoin jusque-là.

## Ce qui change

`status-jc` affiche, après `5 h N % jusqu'à HH:MM`, la projection linéaire
depuis le début de la fenêtre : `→ ~N %` (l'usage attendu au reset, orange à
partir de 90 %), ou un avertissement rouge `plein ~HH:MM` (couleur
`t.blocked`) quand elle atteint 100 % avant le reset.

- Début de fenêtre : `resets_at - 5 h`. Écoulé : `now - début`.
- Heure du plein : `début + écoulé × 100 / pct`. On l'affiche seulement si elle
  tombe avant `resets_at`.
- Rien avant 30 min écoulées (le rythme n'est pas encore fiable), ni à 0 %, ni à
  100 % ou plus (le pourcentage est déjà rouge).
- Le calcul prend `now` et pas l'heure de la dernière réponse : une pause fait
  vraiment baisser le rythme, donc la projection aussi.

Une fonction pure dans `usage.js` (ex. `fullAt(window, now)` → epoch ou `null`),
testée dans `usage.test.mjs`. `main.js` ajoute le libellé à la fenêtre 5 h. Il
faut mettre à jour le `README.md` du mod et `.config/herdr-app/README.md`.

## Approches envisagées

- A. Status line Claude (bash) : visible dans la session en cours, mais pas
  quand aucune session n'est devant moi.
- **B. Barre Herdr (choisie)** : toujours visible, et le calcul est dans un
  module pur facile à tester.
- C. Les deux : la même logique en double, en bash et en JS.

## Hors sujet

Fenêtre 7 jours, notification macOS, historique ou lissage du rythme, status
line Claude Code.

## Laissé au constructeur

Le libellé exact de l'infobulle.
