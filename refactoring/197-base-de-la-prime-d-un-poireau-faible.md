---
id: "197"
titre: "Base de la prime d'un poireau ennemi faible : la constante 434 surpaie-t-elle un ennemi qui frappe peu ?"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [191, 192, 193, 196]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 197 · Base de la prime d'un poireau ennemi faible : la constante 434 surpaie-t-elle un ennemi qui frappe peu ?

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 196 dans le couloir FSC. |
| Dépend de | 191 et 192 (mesure de la base), 193 (base codée, version 41), 196 |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : combats réels v41 et v42, stratège de la session parallèle ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les sections « Mesure » des fiches 191 et 192, puis la 193. Pas de déploiement par
l'agent. La base mesurée est la décision de l'éleveur (8 décembre) : ne la change que si une mesure le confirme hors version.

## Ce qui est établi (journaux réels, stratège, non rejoué)

- En trio, après une mise à mort réelle d'un non-dernier, perte réelle / prévue ×2,96 en v41 (12 tours, danger moyen 479), ×1,18 en v42
  (15 tours), contre ×1,43 en v38-v39. La cible avait moins de 434 PV dans 29 cas sur 38.
- **55583951 T6** : le chef, à 1 167 PV, saute tuer un poireau de niveau 20 à 144 PV sous un danger de 1 010. Aussi 55583949 T5 et
  55586427 T3. Combats dans `LWGarden/Data/hq-fights`.
- La 191 n'a pas confirmé les dégâts par tour mesurés de l'ennemi ; la 192 n'a pas confirmé une capacité tirée de l'équipement. Mais leurs
  échantillons avaient peu d'écarts de niveau ; un ennemi de niveau 20 ne peut pas ôter 434 PV au-delà de l'horizon s'il frappe peu.

## Travail demandé

1. **Rejouer et décomposer** les 3 tours (terme par terme, outils de `sondes/prime-177-v40/`) : quelle part du choix vient de la prime, du
   danger, de la perte attendue ; la mise à mort était-elle mauvaise (perte réelle) ?
2. **Mesurer** sur l'archive (v15 à v42, mêmes paires que la 191 et la 192, outils de `sondes/mort-191/` et `sondes/dons-192/`) si la base
   dépend de la force de l'ennemi : dégâts qu'il peut faire par tour (armes et puces de son équipement, niveau), ses dégâts observés. Moindres
   carrés, validation croisée par version. Garder la constante si rien ne la bat hors version.
3. **Si une forme est confirmée** : la coder dans `killBaseOf`, tests (un des 3 tours, un test unitaire), banc contre la version 42. Sinon :
   présenter la mesure (section « Mesure », `etat: fait`, commit `docs(refactoring)`).
4. **Docs** : `docs/strategies.md`, textes `@simple` de `KILL` seulement si le sens change, ChangeLog.

## Commits attendus

- `fix(score): …` avec `Version:`, `Stratégie:` et `Tests:`, ou la mesure seule.

## Hors périmètre

- Les valeurs des niveaux `KILL` et les profils ; la base des invocations et du dernier poireau ; la perte attendue et sa part selon la
  position (session parallèle) ; le repli gelé.

## Critères de fin

- Contre la v42 : aucune mise à mort au tour joué perdue hors celles que la mesure veut (chacune décomposée) ; tirs des bulbes sans baisse ; ops
  et COUPURE sans hausse nette ; `npm run typecheck` et `npm test` passent ; documents au budget.
