---
id: "161"
titre: "Temps réel du tour : moins de travail non compté dans les boucles chaudes, pour pouvoir relever la garde de temps"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [147, 160]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 161 · Temps réel du tour : moins de travail non compté dans les boucles chaudes, pour pouvoir relever la garde de temps

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : elle part de l'état intégré après la 160 ; ses fichiers chauds (`Beam*.ts`, `Book*.ts`) sont ceux du livre. La 318 part de son état intégré. |
| Dépend de | 147 (garde de temps), 160 |
| Couloir | FSC — livre et faisceau (tours de bulbe : EQP) |
| Priorité | P1 (décision de l'éleveur du 4 décembre 2026 : optimiser le code plutôt que traduire en LeekScript) |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis la fiche 147 (faite) pour ses mesures et son étape 2. Fiche écrite par l'orchestrateur
le 4 décembre 2026. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Mesuré le 4 décembre 2026 (agent de l'orchestrateur, 12 combats de test du scénario 0)** :
  - `System.maxOperations` vaut 7 M par tour, en TypeScript comme en LeekScript.
  - À travail égal, TypeScript ne coûte pas plus d'opérations que LeekScript (souvent 27 à 45 % de moins), mais il est bien plus lent en
    temps réel : combats de 5 à 36 s pour 6,9 M d'opérations, contre 0,75 s au plus pour 8,1 M en LeekScript.
  - L'éleveur a choisi de rester en TypeScript.
- **Garde de temps (fiche 147, `Budgets.ts`)** :
  - le moteur coupe un tour TypeScript au-delà de 5 s de temps réel et neutralise l'IA au 3e dépassement ;
  - la garde borne donc le tour à `TIME_GUARD` 4 M d'opérations (2,3 M au premier tour, code froid) ;
  - pire rythme mesuré en J9 : 0,85 µs par opération (1,07 µs à froid) ;
  - au rejeu, la profondeur 3 n'est atteinte que dans 61 % des tours de Kassbi.
- **Banc de la version 4 (combats de la version 3)** : environ 330 des 721 tours rejoués ont une recherche coupée par le budget
  (231 `beam nodes bound`, 48 `remaining ops < node cost`, 25 `operations reserve`, 24 plafond de la carte de danger).
- **Déduit par la 147, non traité** : le temps perdu vient du travail que le moteur ne compte pas en opérations (tableaux créés, fermetures,
  `map`/`filter`, `Map`/`Set`, copies). L'étape 2 de la 147 n'a réduit que les appels au jeu (-0,97 % d'opérations, commit `00ca58b`).
- **Prix en opérations d'une réécriture (même mesure, TypeScript)** :

  | Forme | Opérations |
  |---|---|
  | parcours `for of` | 6 par élément |
  | lecture et écriture par index | 13 par élément |
  | appel de petite fonction | 14 |
  | objet littéral | 12 |
  | instance de classe et méthode | 24 |
  | `indexOf` ou `includes` | environ 7 par appel, quelle que soit la taille du tableau |

  Une réécriture plus rapide peut donc coûter plus d'opérations.
- L'IA ne peut pas lire l'heure (`Date.now` gelé). Un tour isolé n'est pas chronométrable en combat ; un combat entier l'est (délai
  lancement → combat prêt, en alternant avec une IA vide).

## Travail demandé

1. **Mesurer d'abord, hors du jeu** :
   - temps CPU par phase et par module sur les tours rejoués de la version 4 (`node --cpu-prof` sur le banc, ou un chronomètre par phase dans
     un outil hors dépôt) ;
   - rapport temps / opération modélisée (`bench:ops`) par module ;
   - les 5 modules où ce rapport est le plus haut, et le travail non compté qui l'explique.

   Node (V8) n'est pas le moteur du jeu : dire ce que cette mesure vaut, et ne retenir que les écarts nets.
2. **Réduire ce travail sans changer une décision** :
   - valeurs et tables calculées une fois par recherche ;
   - aucun tableau, objet ni fermeture créé dans une boucle chaude ;
   - tableaux indexés par case au lieu de `Map` quand c'est possible ;
   - pas de copie (`slice`, décomposition) dans une boucle.

   Pour chaque changement, donner :
   - le temps CPU avant et après ;
   - les opérations modélisées avant et après (`bench:ops --build`). Si elles montent, le gain de temps doit le payer : le dire en chiffres.

   Ne garder que les changements qui gagnent du temps net.
3. **Ne rien changer au jeu** : banc de rejeu à 0 tour changé (version 4 et version 3) ; unités de travail identiques à budget égal.
4. **Garde de temps : ne pas la changer dans cette fiche.** Donner le gain de temps par opération mesuré hors du jeu et la valeur de
   `TIME_GUARD` qu'il permettrait au même temps de pire cas (3,4 s). La mesure en combat de test et le choix de la valeur reviennent à
   l'orchestrateur et à l'éleveur.
5. **Tests** : les tests d'équivalence existants passent (`book-beam-equivalence`, `combat-book-beam`) ; un test par module réécrit si sa
   sortie n'était pas déjà couverte.

## Commits attendus

- `perf(livre): moins de travail non compté dans les boucles chaudes` : un commit par module ou par famille de changements, chacun avec
  `Stratégie: aucun changement de décision` et ses chiffres de temps et d'opérations.

Documents : `docs/strategies.md` (budgets, si un chiffre change), une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- Traduire en LeekScript ; changer une garde ou un plafond ; le repli gelé ; toute requête autre que GET vers leekwars.com.

## Critères de fin

- Les chiffres des étapes 1 et 2 sont étiquetés (mesuré, déduit ou supposé). Le banc rend 0 tour changé, `npm run typecheck` et `npm test`
  passent, et la valeur de garde proposée est donnée avec son calcul.
- Indicateurs en combat, après la mesure en combat de test et la décision de l'éleveur : `COUPURE` de la garde, profondeur 3 atteinte,
  tours coupés par le moteur (`too_much_ops`).
