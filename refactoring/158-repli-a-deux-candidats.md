---
id: "158"
titre: "Repli à deux candidats : au tour joué, chaque groupe d'actions garde sa case de repli et gagne la case de meilleure sortie ; le score choisit"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [152, 155, 156, 157]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 158 · Repli à deux candidats : au tour joué, chaque groupe d'actions garde sa case de repli et gagne la case de meilleure sortie ; le score choisit

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : les fiches 316 et 317 (couloir EQP, bulbes) travaillent en même temps ; rester dans `src/Classes/Plannification/`. |
| Dépend de | 155 (mesures, patch), 152 (groupes de diversité), 156, 157 (version 3) |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (question 40 : « oui pour les deux ») |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis les fiches 151 et 155. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur le
résultat de la 155, sans relecture contre le code par un tiers : relire chaque emplacement cité. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **La 155 (mesuré par son agent, non intégrée)** : remplacer, au niveau 1, la case de repli de chaque groupe (`bestRetreat`, `BeamRefine.ts` :
  moindre danger, puis moindre coût) par la case de moindre « danger + perte de sa meilleure sortie » :
  - 55324915 T13 reste au coin ; lire la vraie carte (`enemyMemory.getThreatMap()`) ne règle pas 55324908 T52 ;
  - 55154104 T9 : la chaîne que la recherche profonde préférait (219,5) sort du faisceau, la chaîne jouée vaut 183,3 ;
  - à N = 4 cases lues par groupe : +84 recherches coupées.
  Cause probable (déduite) : un remplacement retire au faisceau une option qu'il préférait ; un candidat de plus ne retire rien.
- **Travail de la 155 gardé** : `refactoring/outils/patches/155-repli-sortie.patch` (diff depuis `7a85188`, version 2 + fiches 156 et 157 non
  encore intégrées). Contient : le terme du dernier niveau de la 151 (`BeamExit.ts`, non gardé), la lecture de sortie au niveau 1
  (`BeamRetreatExit.ts`), une ébauche de la partie bulbe (`src/Team/ChiefExit.ts`, reprise par la fiche 317), des tests (`retreat-exit*.test.mjs`,
  `tests/data/items-55324908.json`, `items-55324909.json`) et une correction : dans `BeamExpand.expandTurn`, `budget.tick(candidates)` est hors
  du `try`, une coupure à cet endroit sort de la recherche sans être rattrapée (bogue latent, à vérifier sur la version 3).
- **Diversité** : `BeamRank.selectTop(items, width, compare, groupOf)` ; la 152 a montré qu'un candidat qui ouvre son propre groupe de diversité
  chasse le meilleur enchaînement (13 tours de J9) ; sa correction : un seul groupe pour les candidats ajoutés.
- **Taille** : `BookPlanner.ts` 49,2 Ko, `BeamTypes.ts` 49,6 Ko ; limite 50 000 octets testée : nouveau fichier.

## Travail demandé

1. **Partir de la version 3** (`1a77a01` ou plus récent sur la branche d'intégration). Reprendre du patch seulement ce qui sert : la lecture de
   sortie (`BeamRetreatExit.ts`), les données et les tests de T52 et T13, la correction de `budget.tick` (avec son test). Ne pas reprendre
   `BeamExit.ts` (terme du dernier niveau : tours cibles inchangés, +3,6 %).
2. **Mesurer d'abord** (rejeu sur 55324908 T52, 55324915 T13, 55154104 T9) : pour chaque groupe, la case de repli actuelle et la case de
   meilleure sortie, avec leur danger, la perte de leur meilleure sortie, le score final de la chaîne et son rang dans le faisceau. Lire la
   sortie de deux façons (ennemi à sa place ; ennemi avancé comme dans la 151) ; garder celle qui prédit le mieux les PV réellement perdus aux
   phases suivantes sur J9 et J9.2 (même mesure que la 151 : Spearman, aire), et le dire.
3. **Deuxième candidat** : au niveau 1, quand la case de meilleure sortie diffère de la case de repli actuelle, le groupe porte les deux
   replis ; la case de repli actuelle reste telle quelle. Les deux chaînes restent dans le même groupe de diversité (`groupOf`) : le candidat
   ajouté ne prend pas la place d'un autre enchaînement. Le choix entre elles se fait par le score existant (danger aux phases simulées, poids
   `defense`, `TURN_WEIGHTS`) ; aucun seuil, aucun terme nouveau dans le score. Niveaux 2 et 3 inchangés.
4. **Garde de budget chiffrée** : sortie lue pour au plus N cases par groupe (N mesuré au banc de coût) ; quand il ne reste pas assez
   d'opérations, le 2e candidat est sauté, avec une ligne `COUPURE` en clair.
5. **Journal** : une ligne bon marché (contexte PLANNING) quand le 2e candidat est retenu : case, danger, perte de sortie des deux.
   Mettre à jour `docs/observation-et-faisceau.md` et `docs/strategies.md`.
6. **Ne pas régresser** : 129, 131 (55154104 T10), 140, 150, 152, 154, 156, 157 ; 55154104 T9 garde la chaîne 219,5. Banc sur la version 2
   (combats archivés de `4dde5ee`) et sur `d4edf84` : tours changés, cases finales en coin avant / après, tours qui échangent davantage
   (danger 0 → > 0) avec les PV réellement perdus aux 3 phases suivantes quand la mémoire est fidèle, invocations perdues ; coût par `bench:ops`.
7. Tests : 55324908 T52 et 55324915 T13, la case ouverte bat le coin à tir égal (dire si un des deux reste impossible et pourquoi) ;
   55154104 T9 inchangé ; garde : terrain ouvert, décision inchangée ; `budget.tick` dans le `try`.

## Commits attendus

- `fix(livre): une coupure au comptage des candidats est rattrapée` (si le bogue est confirmé sur la version 3)
- `feat(livre): le repli de chaque groupe a un 2e candidat, sa meilleure sortie`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md` (condenser, ne jamais relever un
budget).

## Hors périmètre

- Le bulbe qui ferme une sortie (fiche 317) ; le bulbe simulé ; allonger l'horizon ; changer `TURN_WEIGHTS` ; le repli gelé.

## Critères de fin

- Chiffres de l'étape 2 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : replis en coin (version 2 : 3 sur 166) ; morts de Kassbi après un tour en coin ; résultats contre Radio.
