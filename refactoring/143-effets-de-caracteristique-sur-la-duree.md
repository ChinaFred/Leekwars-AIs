---
id: "143"
titre: "Effets de caractéristique sur la durée : entraves, libération, antidote et boucliers d'arme, lancés et lus"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: L
depend_de: [141, 142]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: en-cours
---
# 143 · Effets de caractéristique sur la durée : entraves, libération, antidote et boucliers d'arme, lancés et lus

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (142) | Non : elle part de la branche de la 142. |
| Dépend de | 141, 142 |
| Couloir | FSC — livre et faisceau (effets ennemis : ENN) |
| Priorité | P2 (audit des effets, question 25) |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur l'audit des effets (agent
d'audit), à la demande de l'éleveur (question 25), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi (lu par l'agent d'audit, mesuré sur l'archive)

- **Entraves** absentes quand je les lance : SHACKLE_MP (17 : axe 110, slow_down 98), SHACKLE_TP (18 : tranquilizer 65), SHACKLE_STRENGTH
  (19 : destroyer 85), SHACKLE_AGILITY (47 : grapple 120). Côté ennemi, une entrave sur moi est lue à mon tour réel mais reste permanente aux
  tours simulés (`catalogFor.base` ne retire que les boosts). Mesuré : l'axe de porjon fait passer GrosPoivreau de 5 à 3 PM (55183447 T3).
- **DEBUFF** (9 : liberation 60, −40 % des effets réductibles) et **TOTAL_DEBUFF** (60) absents ; liberation ennemie : 38 combats, environ 12
  lancers sur un ennemi du lanceur.
- **ANTIDOTE** (23 : antidote 114) absent : mon poison est crédité en entier même contre un porteur d'antidote (6 combats, 10 lancers).
- **RAW_RELATIVE_SHIELD** (54 : sword 75, sur le lanceur, cumulable) ignoré (`BookItem.ts`, `continue`) ; un effet 54 actif sur moi n'est pas lu.
- **Prisme** (92) : magie (39) et science (40) absentes (`Buff.stat` n'a pas ces caractéristiques) ; une seule caractéristique par variante.
- **Effets actifs sur moi** : seuls les types 5 et 6 et les boosts sont lus ; une vulnérabilité active sur moi (neutrino, 2 tours) n'est pas lue.

## Travail demandé

1. **Mesurer d'abord** la fréquence de chaque effet dans l'archive, par lanceur (moi, mes bulbes, l'ennemi), et son effet réel (PM, PT, force
   perdus ; effets retirés).
2. **Une table « type d'effet → caractéristique, signe, échelle, durée »** tirée des `Effect*.java` du générateur (entrave × magie, boost ×
   science, brut) : chaque effet devient un bonus signé et daté sur l'entité, lu aux tours simulés et retiré à sa durée. Un seul code pour moi
   et pour l'ennemi.
3. **Valeur par le score** : une entrave que je pose vaut le danger relu à PM, PT ou force réduits (comme `withFewerTp`) et les dégâts ennemis
   évités ; DEBUFF et TOTAL_DEBUFF réduisent de x % les effets réductibles (mes boucliers, boosts et poisons, et ceux de l'ennemi) ; ANTIDOTE
   retire les poisons (mon poison contre un porteur d'antidote prêt vaut moins). Aucun seuil.
4. **Tous les effets actifs lus** : vulnérabilités sur moi, effets 37 et 54, entraves qui tombent à leur durée.
5. Tests : axe × 2 sur l'ennemi simulé : PM − 2 au tour suivant, danger relu ; destroyer : force de l'ennemi − 17 × magie sur 2 tours ;
   liberation ennemie prête : mon bouclier vaut 60 % ; neutrino actif sur moi : danger majoré ; garde : items sans ces effets inchangés.
6. Banc de rejeu ; coût.

## Commits attendus

- `feat(livre): les effets de caractéristique datés, lancés et lus`
- `feat(ennemi): entraves, libération et antidote ennemis attendus`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md`.

## Hors périmètre

- Déplacements (fiche 144) ; zone multi-cibles (fiche 145).

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
