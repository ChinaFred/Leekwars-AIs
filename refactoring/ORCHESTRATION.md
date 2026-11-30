# Orchestration du plan — état et mode d'emploi

Note de passation, tenue par l'orchestrateur. Elle suffit à reprendre le travail avec un autre modèle ou dans une autre session.
Dernière mise à jour : 30 novembre 2026, après l'intégration des fiches 104, 105 et 202.

## Où on en est

Branche d'intégration : `ccr-0456101e-5seoxz`. `Master` ne contient que le plan (`3607fa2`) et l'archive des combats.

| Jalon | Commit | Contenu | État |
|---|---|---|---|
| J0 | `942bb1b` | 02, 03, 04, 06, 07 (aucun changement de jeu) | Intégré, validé |
| J1 | `f16127e` | 101, 102, 103, 201, 306, 401 | Intégré, validé |
| — | `2a8e489` | 05, puis 104, 105, 202 | Intégré, validé |

- **Développée, non intégrée :** 301, sur la branche locale `refactoring/301-arret-des-plans-du-chef-pour-les-poireaux` (elle
  contient aussi 306, déjà intégrée). Elle n'existe que dans ce conteneur. Elle attend la réponse de l'éleveur à la question 1.
- **À relancer :** 106 puis 107 (interrompues avant tout commit, pour épargner le quota Fable).
- **Accord donné, à faire :** retirer `debugPause` et `DEBUGS.CONST_DEBUG_PAUSE` (fiche 08).
- **Bloquées par 301 :** 302, 303, 304, 305. **Bloquée par 115 et 106 :** 307.
- **Fusion dans `Master` et déploiement :** seulement à la demande de l'éleveur, jalon par jalon (fusionner le commit du jalon).

## Quota Fable épuisé

L'éleveur a demandé de continuer sur un autre modèle. Les fiches marquées « Fable » se lancent sur **Opus avec un cran de
réflexion de plus** (`high` devient `xhigh`). Les champs `moteur` des fiches restent l'idéal ; ne pas les modifier.

## Questions à poser à l'éleveur, une à une, avec leur contexte

Il l'a demandé le 30 novembre. Poser la suivante seulement après la réponse à la précédente. Détail : `DECISIONS.md`.

1. **Fiche 301 : l'intégrer maintenant, ou après les fiches qui allègent la recherche (107 surtout) ?** Contexte : dans 21
   combats à deux poireaux, 58 % des plans du chef ont été exécutés tels quels par Poireautecteur, qui n'y dépense que 13 % de ses
   opérations ; seul, sa recherche est coupée dans 64 tours sur 112. En face, un plan coûte à Kassbi 0,62 M en médiane.
   Recommandation : garder la décision, intégrer 301 après 107, juger sur un combat d'éleveur.
2. **Fiche 112 (bonus de force de l'épée large).** Kassbi a changé d'équipement (double_gun, laser, stalactite). L'épée large
   est-elle encore équipée ? Sinon, ne garder que le second commit de la fiche (mon bouclier n'est plus « consommé »).
3. **Déployer J0 ou J1 ?** Le déploiement donne des combats avec les nouvelles lignes de journal, utiles aux fiches 303 et 304.
4. **Fiche 102 :** faut-il une fiche pour reconnaître la victoire quand le dernier poireau ennemi meurt alors qu'un de ses
   bulbes est encore une cible vivante ?
5. **Fiche 301, détail :** si `farmerID` ne se lit pas en combat, nos propres bulbes restent « à nous » (choix de l'agent ; la
   fiche prévoyait « rien n'est à nous »). Convient-il ?
6. **Fiche 04 :** le banc rejoue le vrai `turn()` et valide aussi la ligne `[History]` (plus strict que la fiche). Garder ?
7. **Fiche 03 :** un combat à deux de nos poireaux est rangé sous « Kassbi + Poireautecteur », sans être crédité à chacun.
8. **Fiche 06 :** budgets choisis par l'agent (260 lignes pour `docs/repli-gele.md`, 400 pour `docs/observation-et-faisceau.md`).

## Lancer des fiches

Outil `Workflow`, script `refactoring/outils/executer-couloirs.js` (les couloirs en parallèle, les fiches d'un couloir à la
suite, chaque agent `developpeur` dans son répertoire git). Arguments :

```json
{ "base": "<commit de départ>", "commun": "<ce qui a changé depuis l'écriture des fiches>",
  "couloirs": [ { "nom": "FSC", "fiches": [ { "id": "106", "fichier": "106-plan-vide-execute-sans-repli.md",
    "branche": "refactoring/106-plan-vide-execute-sans-repli", "moteur": "opus", "effort": "xhigh", "consignes": "…" } ] } ] }
```

- Deux agents tournent à la fois (4 processeurs). Une fiche prend 15 à 30 minutes.
- `commun` doit toujours rappeler : les fiches déjà intégrées, les budgets des documents, les hooks, le banc.
- Une fiche suivante d'un couloir part de la branche de la précédente ; la première part du commit courant.
- Avant de relancer une fiche interrompue : supprimer son répertoire (`git worktree remove --force`) et sa branche.

## Intégrer une fiche

1. `git merge --no-ff --no-commit refactoring/<branche>`
2. Conflits attendus : `python3 refactoring/outils/union.py ChangeLog.md` (garde les deux côtés), puis
   `python3 refactoring/outils/versions.py refactoring/<branche>` (`// file version` = le plus grand des deux, plus un).
   Un conflit de document se résout à la main, en gardant les deux apports sous 400 caractères par ligne.
3. Commit de fusion `chore(merge): intègre la fiche N (…)`. **S'il touche `src/`, il porte `Version:`, `Stratégie:` et
   `Tests:`** : Garden publie le dernier commit qui touche `src/`.
4. Une seule fois par état intégré : `npm run typecheck`, `npm test`, `npm run docs:check`,
   `node scripts/sync-agents.mjs --check` ; si `LWGarden/` change : `python -m unittest discover -s LWGarden/tests -p "test*.py"`.
5. Mettre l'état de la fiche dans `refactoring/outils/taches.py` (bloc « avancement »), lancer
   `python3 refactoring/outils/index.py`, puis commit et push de la branche d'intégration.

## Pièges rencontrés

- Les hooks git sont lus dans le dépôt principal (chemin absolu) : dans son répertoire, un agent doit lancer lui-même
  `npm run docs:check` et `node scripts/sync-agents.mjs --check` avant chaque commit.
- Les répertoires des agents sont sous `.claude/worktrees/`. Dans un conteneur neuf, les ignorer localement :
  `printf 'node_modules\n.claude/worktrees/\n' >> .git/info/exclude`.
- `docs/strategies.md` (250 lignes), `docs/repli-gele.md` (260) et `docs/observation-et-faisceau.md` (400) sont presque
  pleins : modifier en place, condenser.
- Le modèle de coût (`npm run bench:ops`) sous-estime d'environ 10 %. Le banc de rejeu (`npm run bench`) dit où une décision
  change, pas si elle est meilleure.
- L'étude avait sous-estimé l'usage des plans du chef (un seul combat à l'époque) : voir la question 1.
- Les numéros de ligne des fiches valent pour `791ed05` : chercher par nom de fonction.
- Ne jamais présenter une validation non exécutée comme réussie. Répondre à l'éleveur en français.
