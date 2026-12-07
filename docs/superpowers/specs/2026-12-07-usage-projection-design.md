# Projection de l'usage Claude 5 h dans la barre Herdr

## Pourquoi

Savoir pendant la fenêtre de 5 h si, au rythme actuel, je vais atteindre la limite
avant le reset, pour me demander à temps ce dont j'aurai vraiment besoin jusque-là.

## Ce qui change

`status-jc` affiche la fenêtre de 5 h de gauche à droite : où elle en est, où
le rythme depuis son début mène et quand, `5 h 13 % → ~16 % à 15:40` (la
projection orange à partir de 90 %). Quand ce rythme atteint 100 % avant le
reset : `5 h 62 % plein ~15:40` en rouge (`t.blocked`), sans l'heure du reset,
pour n'avoir qu'une heure dans la barre. Pendant les 30 premières minutes et
une fois pleine : `5 h 4 % jusqu'à 19:48`. L'infobulle redit tout en toutes
lettres, avec ce que la barre omet (reset, « projection après 30 min »).

- Début de fenêtre : `resets_at - 5 h`. Écoulé : `now - début`.
- Heure du plein : `début + écoulé × 100 / pct`. On l'affiche seulement si elle
  tombe avant `resets_at`.
- Rien avant 30 min écoulées sous 25 % (le rythme n'est pas encore fiable ; à
  25 % il l'est assez pour prévenir), ni à 0 %, ni une fois affiché à 100 % (le
  pourcentage est déjà rouge).
- Le calcul prend `now` et pas l'heure de la dernière réponse : une pause fait
  vraiment baisser le rythme, donc la projection aussi.

Une fonction pure dans `usage.js`, `pace(pct, resetS, now)` → `{ end, full }`,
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
