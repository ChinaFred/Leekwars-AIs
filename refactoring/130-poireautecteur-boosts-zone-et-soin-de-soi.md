---
id: "130"
titre: "Poireautecteur : ses boosts valent ses dégâts prévus, sa zone de soutien ne garde que l'aide possible, son soin de soi est juste"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [126, 129]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 130 · Poireautecteur : ses boosts valent ses dégâts prévus, sa zone de soutien ne garde que l'aide possible, son soin de soi est juste

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (129) | Non : même couloir, une fiche à la fois. |
| Dépend de | 126, 129 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026 sur le brief du
`stratege` (analyse de J5.1, failles 1 et 3, constat B de l'éleveur : « Poireautecteur a glandé »), à la demande de l'éleveur.

## Ce qui est établi (mesuré par le stratège, J5.1 `ad5441b`)

- **Inactivité** : 74 tours de Poireautecteur à 0 PT sur 124 journalisés (J4 : 17 sur 50) ; part de ses PT employés 11,7 % (J4
  19,5 %). 55133602 : 0 PT du tour 2 au tour 31, à 2 à 6 cases de Kassbi indemne, `[Book] support walk: Kassbi #0 exposed`, chosen
  `[428>428 - … s 0.0]`. 55133604 T10-T11 : il entre dans un danger de 151 puis 187 sans rien faire.
- **Cause 1, zone sans action** : `needyAllies` (`BookPlanner.ts`) met dans la zone un allié indemne mais « exposé » (majorant
  `reachOf`) ; `supportCells` (`BookBeam.ts`) la trace avec toutes les puces de soin ou de bouclier (bandage portée 6, casque
  portée 4) ; mais `allyOptions` (tour 1) ne propose qu'un soin sur un blessé ou un boost, jamais un bouclier sur un allié. Dans la
  zone, rien ne rapporte et le progrès vaut 0.
- **Cause 2, boucle du soin de soi** : entrer dans un danger D coûte 0,5 × D (`defense` 1) ; l'état simulé suivant perd 0,8 × D PV
  (`HIT_LOSS_FRACTION`) ; il se crédite ensuite le soin de ces PV à `selfHeal` 2 (plafond `maxLife − state.life` dans `stepOf`).
  55133604 T10 : −70,6 + 0,6 × 97 + 0,4 × 102 = 28,4 contre 0 pour rester (déduit) ; 10 tours de ce type en J5.1, 261 PV perdus
  (mesuré). Même défaut relevé par l'agent de la fiche 126 (55109808 tour 4).
- **Boosts sur Poireautecteur sans effet** : 31 boosts reçus en J5.1 (Kassbi 7 protéines et 7 motivations, 49 PT ; bulbes 17
  protéines, 51 PT), 1 seul suivi d'un dégât de Poireautecteur dans ses deux tours. Cause : `allyBoostValue` / `allyBoostGain`
  (`AllySupport.ts`) : pour un autre poireau, `plannedDamageOf` est vide, et un modèle de contact (meilleur item répété × 0,33,
  `BULB_BEHAVIOR.boost`) le remplace. Coût : 55133604 T4 (3 étincelles à 116,9 écartées pour une protéine sur lui), 55133601 T7
  (Kassbi entre dans un danger de 162 pour le motiver).
- **Aucun tir contre un soigneur** (hypothèse, à mesurer) : ses tirs simulés sont crédités nets du soin simulé de la cible (55133602 :
  89,9 − 30,6 contre un soin de 117), soin que chaque allié se voit retirer séparément.
- **Ce qui existe** : l'annonce de profil de Poireautecteur à chaque tour (`TeamProfiles.ts`, `exchangeProfiles`, `encodeProfile`),
  que personne ne lit (`announcedProfile` sans appelant) ; les dégâts prévus de Kassbi pour ses bulbes (`notePlannedDamage`, même
  module).

## Travail demandé

1. **Mesurer d'abord** les trois causes sur J4, J5 (15 combats de Poireautecteur seul : 43 % de ses PT employés) et J5.1.
2. **Ses dégâts prévus dans son annonce.** Poireautecteur ajoute à son annonce de profil les dégâts prévus de sa chaîne retenue,
   par tour ; un boost sur lui vaut le gain lu sur ce plan (0 s'il ne tire pas). Le modèle de contact ne sert que sans message.
   Coût en opérations : envoi environ 40, lecture 100 + 100 par message (prix moteur) ; le dire.
3. **Zone de soutien de l'aide possible.** La zone ne garde que les couples puce-allié que le tour 1 sait noter (soin sur un blessé,
   boost de valeur positive, bouclier d'allié seulement s'il est noté) ; un allié seulement « exposé » n'y entre plus, sauf si un
   bouclier d'allié devient une option notée (le dire).
4. **Soin de soi juste.** Aux tours simulés, le soin de soi n'est crédité que sur les PV manquants au tour réel, la perte simulée étant
   déjà payée par `defense`. Une seule règle pour tout profil.
5. **Soin ennemi compté une fois** : si la mesure confirme que le soin ennemi est retiré à chaque allié séparément, le corriger ;
   sinon, le dire.
6. Tests : 55133604 T4 avec une annonce sans dégâts : la protéine sur Poireautecteur vaut 0 ; 55133602 T10 : plus de ligne
   `support walk` sans action ; 55133604 T10 : le plan retenu n'est plus « rien, danger 151 » ; Kassbi seul inchangé (garde).
7. Banc de rejeu sur `ad5441b`, `8423fa7`, `f877e74` ; coût.

## Commits attendus

- `feat(equipe): Poireautecteur annonce ses dégâts prévus, ses boosts les lisent`
- `fix(livre): la zone de soutien ne garde que l'aide notée au tour 1`
- `fix(livre): le soin de soi ne se crédite que sur les PV manquants réels`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md`.

## Hors périmètre

- Les ordres du chef aux bulbes (fiche 308) ; le rang mortel (fiche 129).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests de l'étape 6 ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs : part des PT de Poireautecteur employés (J5.1 : 11,7 %), tours à 0 PT dans le danger (10), boosts sur lui suivis de
  ses dégâts (1 sur 31).
