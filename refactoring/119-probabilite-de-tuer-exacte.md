---
id: "119"
titre: "Juger la certitude d'une mise à mort sur le jet, pas sur la moyenne × 1,1"
couloir: FSC
priorite: P3
moteur: fable
reflexion: xhigh
taille: L
depend_de: [103, 118]
parallele_avec_precedente: non
etat: a-faire
---
# 119 · Juger la certitude d'une mise à mort sur le jet, pas sur la moyenne × 1,1

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (118) | Non : même couloir. |
| Dépend de | 103, 118 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Une mise à mort est dite certaine quand la moyenne dépasse 1,1 × les PV : des victoires certaines sont comptées mortelles, des victoires à 80 % sont comptées sûres. Remplacer la marge par la probabilité de tuer calculée sur les jets.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « victoire », constat nouveau 1.

**Ce qui est établi.** La certitude d'une mise à mort est jugée sur la moyenne x 1,1, pas sur le jet : des victoires certaines sont comptées mortelles, des victoires à 80 % comptées sûres

**Emplacements.** src/Classes/Plannification/BookBeam.ts:544, src/Classes/Plannification/BookBeam.ts:516, src/Classes/Plannification/BookBeam.ts:1217, src/Classes/Plannification/TacticalScore.ts:301, src/Classes/Plannification/CombatBook.ts:93

**Effet.** Une victoire certaine peut être refusée comme mortelle, et un tour annoncé gagnant échoue dans 3,8 % des cas mesurés en laissant le poireau sur une case dont le danger n'a pas été compté. Le rang de victoire s'appuie sur `won` : sa fiabilité devient plus importante une fois ce rang en place.

## Travail demandé

**Pour le constat 1.** Faire porter aux items leur jet minimal et leur étendue, puis remplacer le seuil par une probabilité de tuer dans le score : valeur = P x (issue gagnée) + (1 - P) x (issue exposée, pénalité mortelle comprise). Étape intermédiaire : `sure` = jet minimal >= PV, la marge de 10 % ne servant plus qu'à défaut. Tests : les deux cas de sure_test.mjs. Effort M à L (table, stepOf et chemin noté de expandTurn).

## Tests de régression attendus

- À définir par l'agent : un test qui échoue sans le changement (règle du dépôt), ou dire pourquoi aucun test ne s'applique.

## Risques et points d'attention

- Aucun risque particulier relevé par l'étude.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/CombatBook.ts
- src/Classes/Plannification/TacticalScore.ts (lecture seule si gelé)
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): la certitude d'une mise à mort vient de la probabilité de tuer`

## Hors périmètre

- Modifier le repli gelé.

## Critères de fin

- Le coût en opérations du calcul est mesuré.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Script sure_test.mjs sur dist/, kit réel de Kassbi (dossier verif-victoire).
Sens 1 : flash (32 à 35 x 2,6 = 83 à 91) sur un dernier ennemi à 80 PV tue à coup sûr (jet minimal 83), mais la moyenne 87,4 est sous 88. L'étape est notée exposée et mortelle (score -1 005) et le faisceau préfère ne rien faire (1,3). Sur 461 groupes candidats qui tuent sans la marge, 33 tuent pourtant à coup sûr.
Sens 2 : sur 1 042 tours 1 `won` retenus, 116 ont une probabilité exacte de tuer sous 100 % et 39 sous 90 % (spark x 3 sur 85 PV : 80,4 %), alors que `won` annule l'exposition et le caractère mortel.
Archive (killfail.py) : 4 tours `won` sur 105 ont laissé l'ennemi en vie (55007921 T11, 55055190 T8, 55082496 T12 avec 289 dégâts subis sur 327, 55085297 T5).

</details>
