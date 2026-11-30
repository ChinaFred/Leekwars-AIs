---
id: "125"
titre: "Exactitude de mes propres tirs : effets sur le lanceur, cibles des effets, vulnérabilité que je pose"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: M
depend_de: [121]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 125 · Exactitude de mes propres tirs : effets sur le lanceur, cibles des effets, vulnérabilité que je pose

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (124) | Non : même couloir, une fiche à la fois. |
| Dépend de | 121 |
| Couloir | FSC — livre et faisceau |
| Priorité | P2 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, sans relecture contre le
code par un tiers.

## Mission

La fiche 204 a rendu la carte de danger exacte pour les effets des items ennemis (vulnérabilité, poison des armes mixtes, cibles,
modificateurs). Son agent a relevé que **mes propres tirs**, dans le livre, n'ont pas reçu le même traitement. Par la règle de
l'éleveur (le code doit être exact pour tout item du jeu, contrat section 1), cette fiche l'applique au livre.

## Travail demandé

1. Relire comment `CombatBook.ts` (`bookItemOf`, `itemNet`, `buildOption`) et `BookBeam.ts` lisent les effets de mes items, et la
   façon dont la fiche 204 lit `feature.modifiers` et les cibles d'un effet côté carte (`ShotPlan.ts`, `threatCandidate`). Réutiliser
   cette lecture plutôt que d'en écrire une seconde.
2. **Effets sur le lanceur** (modificateur « sur le lanceur », par exemple `dark_katana` qui blesse son lanceur) : compter les
   dégâts que je m'inflige dans mes PV simulés et dans le danger de ma case.
3. **Cibles des effets** : un effet qui ne touche que certaines cibles (alliés, ennemis, invocations, lanceur exclu) n'est crédité
   que sur elles.
4. **Vulnérabilité que je pose** : un de mes items qui pose une vulnérabilité sur la cible augmente les coups suivants du même tour
   et des tours qu'elle couvre (même calcul que la fiche 204 côté ennemi : maximum exact sur l'ordre des lancers).
5. Le bonus de force d'une arme sur son lanceur est la fiche 112 : ne pas le refaire, le réutiliser.
6. Tests : un test par point, avec un item réel de la table officielle (`weapon/get-all`, `chip/get-all`), qui échoue aujourd'hui.
7. Banc de rejeu sur `7ed890c` et `f0b5f68` : nombre de tours 1 changés.

## Ajout du 30 novembre 2026 : le poison de mes armes mixtes

Relevé par l'agent de la fiche 121 : le livre ne compte pas le poison de mes items à dégâts et poison (double_gun, que Kassbi porte).
Même modèle de ticks que la fiche 121 (`blowOf`, `SimEnemy.poisoned`) ; un commit à part, mesuré au banc (il change les choix actuels).

## Commits attendus

Un par point (2, 3, 4), sujets de 72 caractères au plus.

## Hors périmètre

- Le repli gelé : seulement si un de ces écarts y est un bug à résultat faux, le dire et le corriger à part.

## Critères de fin

- Les tests de l'étape 6, chacun échouant sans son changement.
- `npm run typecheck` et `npm test` passent.
