---
id: "312"
titre: "Poireautecteur reçoit lui aussi un objectif : soigner ou tirer, ses tirs nets des boucliers"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [308, 311, 302]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 312 · Poireautecteur reçoit lui aussi un objectif : soigner ou tirer, ses tirs nets des boucliers

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (311) | Non : même couloir, une fiche à la fois. |
| Dépend de | 308, 311, 302 |
| Couloir | EQP — équipe, bulbes et déroulé du tour |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J5.2, faille 1 : les deux nuls), à la demande de l'éleveur (question 17).

## Ce qui est établi (mesuré par le stratège, J5.2 `bc1df04`)

- **Nuls 55154153 et 55154146** (même adversaire, GudrunePrurt : soigneuse, magie 240, puces bandage, cure, shield, helmet, wall,
  solidification, knowledge, venom). Kassbi meurt du poison (790 des 993 PV perdus ; 1 599 des 1 710). Poireautecteur reste à 0 PT du T7
  au T17 (55154153 : il s'éloigne de Kassbi de 12 à 32 cases, Kassbi blessé de 46 à 741 PV) et du T12 au T32 (55154146). Journal :
  `[Book] support walk: Kassbi #0 missing N`, puis `[Book] chosen: [x>x - dmg 0.0 heal 0.0 danger 0 s 0.0 à 5.0]`.
- Poireautecteur n'avait rien à tirer : le bouclier absolu de Gudrun (38 à 178) est retiré à chaque coup (moteur `EffectDamage.java`) et
  ses meilleurs coups font 46-47 (roc), 18-24 (pistolet). Sur 51 tours où Kassbi vit, son faisceau ne voit des dégâts au tour joué qu'une
  fois. 27 tours où Kassbi est blessé d'au moins un bandage avec Poireautecteur à plus de 6 cases sans soin : environ 1 380 PV de soin
  perdus (déduit). 55154153 : quatre bandages de plus gardaient Kassbi en vie (Gudrun à 51 PV après le T17).
- **Cause** : `walkOf`, `progressOf` (`BookBeam.ts`) visent la zone la plus proche, zone de tir comprise ; `firingCells` ne lit que la
  géométrie (ni dégâts ni bouclier) ; la zone de soutien n'existe que si un allié est blessé (`needyAids`) ; le soin d'allié n'est noté
  qu'au tour joué. Poireautecteur a 4 PM, Kassbi 6 : distancé, il ne rattrape plus. J6 (`09a8094`) ne change aucune de ses décisions sur
  144 tours. Essai du stratège (zone de soutien seule dès qu'un allié est blessé) : nécessaire, pas suffisant.
- **Ce qui existe** (fiche 308) : `bulbObjective` (`src/Team/BulbObjectives.ts`) choisit l'action qui vaut le plus selon les poids,
  `contactDamage`, `BeamEnv.order` (zone de l'objectif pour la marche du tour joué), facteur `ORDER.suivi`.

## Travail demandé

1. **Mesurer d'abord** sur les combats d'éleveur de J5.2, J5.1 et J4 : tours où Kassbi est blessé d'au moins un soin de Poireautecteur et
   où Poireautecteur est hors de portée sans soigner (J5.2 : 33 sur 41 ; J5.1 : 19 sur 43).
2. **Un objectif pour Poireautecteur**, avec la même règle que les bulbes (une seule fonction pour tout allié qui suit un chef) : valeur du
   soin = `allyHeal` × min(PV manquants, soin moyen) ; valeur du tir = `attack` × dégâts du meilleur combo à portée **nets des boucliers
   de la cible** (exact pour tout item) ; si le soin l'emporte, la marche du tour joué vise la seule zone de soutien (`BeamEnv.order.zone`).
   L'ordre se combine avec le profil (facteur nommé), il n'impose rien. Aucun seuil.
3. **Kassbi indemne** : dire ce que fait l'objectif (rien, soin à 0) et si la mesure justifie de noter aussi un soin aux tours simulés (ne pas
   le faire sans chiffres).
4. Tests : monde de 55154146 T22 : la case choisie rapproche Poireautecteur de la zone de soutien de Kassbi (échoue sur J5.2 et J6) ;
   garde : ennemi touchable, le tir garde sa valeur ; Kassbi seul inchangé.
5. Rejeu instrumenté des combats d'éleveur (le banc ne voit pas les tours d'équipe) ; coût.

## Commits attendus

- `feat(equipe): Poireautecteur reçoit lui aussi l'objectif qui vaut le plus`

Documents : `docs/strategies.md` (équipe), `docs/observation-et-faisceau.md` (journal `[Team] objective`), une ligne dans `ChangeLog.md`.

## Hors périmètre

- Toute règle « rester à moins de N cases du chef » (seuil, interdit). Le progrès pesé par zone (suite de la 126) : à proposer si l'objectif
  ne suffit pas, chiffres à l'appui.

## Critères de fin

- Chiffres de l'étape 1 ; tests de l'étape 4 ; rejeu et coût ; `npm run typecheck` et `npm test` passent. Indicateurs : l'indicateur de
  l'étape 1, PV soignés sur Kassbi par tour (J5.2 : 5,4), nuls d'éleveur.
