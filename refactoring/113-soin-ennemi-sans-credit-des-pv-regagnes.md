---
id: "113"
titre: "Le soin simulé de l'ennemi ne rend plus l'attente rentable"
couloir: FSC
priorite: P2
moteur: fable
reflexion: high
taille: M
depend_de: [112, 04]
parallele_avec_precedente: non
etat: a-faire
---
# 113 · Le soin simulé de l'ennemi ne rend plus l'attente rentable

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (112) | Non : même couloir. |
| Dépend de | 112, 04 |
| Débloque | 114 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Les PV que l'ennemi regagne par soin simulé sont crédités de nouveau comme dégâts utiles aux tours suivants : plus l'ennemi se soigne, plus attendre vaut. Ne créditer que les PV que l'ennemi avait au tour réel.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « victoire », verdict 3 ; constats d'audit : combats-equipe-2.

**Ce qui est établi.** Volet complémentaire de combats-equipe-2 : le soin ennemi simulé (BookBeam.ts:1752) rend des PV que les tours simulés suivants créditent de nouveau comme dégâts utiles, prime de mise à mort comprise. Plus l'ennemi se soigne, plus attendre vaut. La proposition est de ne pas créditer les PV regagnés.

**Ampleur.** MESURÉ : 8 combats archivés sur les 45 joués depuis l'introduction du soin simulé ont un ennemi soigneur ; les 2 refus certains de l'archive viennent de là. Par sonde : 3,8 % des états à ennemi soigneur après la correction principale. Nul contre un ennemi sans puce de soin.

## Travail demandé

**Pour le constat 1.** Après la correction principale, pas avant. Dans le score : le crédit de dégâts et la prime d'un tour simulé ne portent que sur les PV que l'ennemi avait au tour réel ; les PV regagnés restent à retirer pour tuer, sans crédit. Je n'ai pas validé de variante : le calcul existe en double (stepOf et chemin noté de expandTurn) et le changement modifie le jeu contre tout soigneur.
Libellé « lower score » : afficher les totaux d'enchaînement.

## Tests de régression attendus

- **Constat 1.** Équivalence stricte hors soin (mêmes faisceaux sur mondes aléatoires avec `healOf` nul), puis : ennemi à 60 PV, soin simulé 111, deux étincelles disponibles (62 de moyenne) : la tentative de mise à mort reste préférée au boost seul.

## Risques et points d'attention

- **Constat 1.** Moyen : face à un soigneur dont le soin dépasse mes dégâts, plus aucun tour simulé n'a de crédit de dégâts, ce qui peut rendre le poireau passif. À mesurer sur des états rejoués avant de publier.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts (`stepOf`, chemin noté de `expandTurn`)
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): les PV regagnés par le soin ennemi ne sont plus crédités comme dégâts`

## Hors périmètre

- Rien de particulier.

## Critères de fin

- Aucune variante n'a été validée pendant l'étude : mesurer sur le banc de la fiche 04 avant de livrer, et rendre le chiffre.
- Équivalence stricte quand l'ennemi n'a pas de soin.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Calcul refait : attendre vaut 0,6 x 1,5 x (PV + soin) contre 1,5 x PV, d'où le seuil « soin > 2/3 des PV » de l'auditeur (exact à deux tours ; 0,75 à trois).
Le rang de victoire règle le cas du dernier ennemi tuable avec la marge, pas le reste. Mesuré avec la variante V1 (heal_inflation.mjs) : sur 4 290 états à soin ennemi simulé sans victoire au tour 1, 165 (3,8 %) infligent moins de dégâts au tour 1 qu'avec le même état sans soin (22,6 de moins en moyenne). Exemples : mise à mort sans marge remplacée par un boost (ennemi à 60 PV, soin 111 : 93,9 contre 90,0) ; ennemi secondaire à 5 PV épargné jusqu'à ce qu'il remonte à 33 PV.
La demande annexe du constat est exacte : le libellé « lower score (19.5 < -15.5) » compare deux scores d'étape (BookPlanner.ts:440), pas les totaux d'enchaînement.

</details>
