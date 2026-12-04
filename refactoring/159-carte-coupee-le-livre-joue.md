---
id: "159"
titre: "Carte de danger coupée : le livre joue quand même, une case non lue prend le danger le plus fort lu à la limite de la carte"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [147, 154, 156, 158]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 159 · Carte de danger coupée : le livre joue quand même, une case non lue prend le danger le plus fort lu à la limite de la carte

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : elle part de la version intégrée après la 158 (même fichier `BookPlanner.ts`). La 218 (couloir ENN) peut tourner en même temps. |
| Dépend de | 147 (garde de temps), 154, 156, 158 |
| Couloir | FSC — livre et faisceau (duo : EQP) |
| Priorité | P1 (question 42 : « OK pr ce que tu proposes » ; faille F1 de l'analyse de la version 3) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur l'analyse de la version 3 (agent
`stratege`, faille F1, `refactoring/ORCHESTRATION.md`), emplacements relus par l'orchestrateur. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Mesuré (stratège, version 3)** : en duo, la carte de danger de Poireautecteur (plafond 1 M d'opérations) est coupée dans 15 de ses 38 tours
  (version 2 : 7 sur 112). Le livre rend alors la main et le plan B avance à l'aveugle (`[Reserve] start; danger unknown; geometric fallback`) :
  55360525 T2 (8 → 3 cases de l'ennemi, 609 → 215 PV, mort T4), 55360526 T3 (mort T6), 55360522 T7 (mort T9). Après un tour de ce plan B,
  Poireautecteur perd 295 PV en moyenne à la phase suivante (5 tours) ; après un tour du livre, 47 (32 tours). De J9 à la version 3 : 20 tours
  de ce plan B, 173 PV perdus en moyenne contre environ 20. Duo de la version 3 : 1 victoire sur 5, −0,32 point par combat corrigé du talent.
- **Code (relu par l'orchestrateur)** : `BookPlanner.planBeam` rend `null` quand `reachable?.truncated || threat?.truncated ||
  threat?.inputsTruncated` (ligne rouge `truncated data (…)`). La carte s'arrête à `OPS_BUDGET.THREAT_MAP` = 0,60 du budget (`Budgets.ts`) ;
  elle parcourt les cases par coût croissant : les cases manquantes sont les plus lointaines, celles où le plan B gelé (`ReservePlan.ts`) envoie
  le poireau. Une case non évaluée se lit déjà sur la case connue la plus proche (`nearestKnownOf`, `BookPlanner.ts`).
- **Journal (stratège)** : la ligne `[Book] fight end` (`BeamEnd.endLine`, fiche 156) est une ligne ordinaire du contexte PLANNING ; le quota
  du journal (fiche 313) la coupe en fin de combat long : absente de 55360495 dès T60.

## Travail demandé

1. **Mesurer d'abord** sur J9 à version 3 : tours où le livre rend la main pour données coupées (carte, zone atteignable, entrées de la
   carte), par poireau ; cases lues / cases de la zone ; case finale du plan B lue ou non ; PV perdus à la phase suivante. Pour 55360525 T2,
   dire quelle case le livre aurait choisie avec la règle de l'étape 2.
2. **Le livre joue sur une carte coupée** : une case non évaluée prend le danger le plus fort lu sur l'anneau extérieur des cases évaluées
   (au moins celui de sa case connue la plus proche) : une lecture prudente, pas un seuil. Le score choisit ensuite entre rester sur les cases
   lues et avancer. Zone atteignable ou entrées coupées : mesurer si la même règle tient ; sinon garder le refus, et le dire.
3. **Budget** : aucune garde nouvelle sans chiffre ; si le livre n'a plus de quoi jouer même au niveau 1, la coupure reste, en clair (`COUPURE`).
   Le coût de la carte elle-même (le baisser pour Poireautecteur) est une autre voie : la chiffrer seulement.
4. **Journal** : une ligne bon marché quand le livre joue sur une carte coupée (cases lues / zone, danger retenu pour les cases non lues).
   Rendre la ligne `[Book] fight end` essentielle sur les 3 derniers tours (commit à part). Mettre à jour `docs/observation-et-faisceau.md`
   et `docs/strategies.md`.
5. **Ne pas régresser** : 147, 154, 156, 157, 158. Banc sur la version 3 (`1a77a01`, duos 55360522 à 55360529) et la version 2 (`4dde5ee`) :
   tours changés, tours au plan B avant / après, PV perdus à la phase suivante quand la mémoire est fidèle ; coût par `bench:ops` (Poireautecteur).
6. Tests : état de 55360525 T2 : le livre rend un plan, qui ne finit pas sur une case non lue à 6 PM et qui dépense ses PT (échoue aujourd'hui) ;
   garde : carte complète, tour inchangé ; journal de 55360495 T62 à T64 sous quota : `[Book] fight end` présente.

## Commits attendus

- `feat(livre): sur une carte de danger coupée, le livre joue au lieu du plan B`
- `fix(journal): la ligne de fin de combat reste sous le quota du journal`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md` (condenser, ne jamais relever un
budget).

## Hors périmètre

- Le repli gelé (plan conjoint `TacticalPlanner.ts`, plan B `ReservePlan.ts`) ; changer `OPS_BUDGET.THREAT_MAP` sans mesure.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : tours de plan B pour carte coupée (version 3 : 5) ; PV perdus par Poireautecteur à la phase suivante (295, cible :
  près de 47) ; morts de Poireautecteur avant le tour 10 en duo (4 sur 5) ; écart corrigé du duo (−0,32).
