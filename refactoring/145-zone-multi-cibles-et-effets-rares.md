---
id: "145"
titre: "Un lancer de zone vaut la somme sur toutes les entités de sa zone ; effets rares lus (NOVA_DAMAGE, KILL, invincible, passifs)"
couloir: FSC
priorite: P3
moteur: opus
reflexion: high
taille: M
depend_de: [141, 142]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: en-cours
---
# 145 · Un lancer de zone vaut la somme sur toutes les entités de sa zone ; effets rares lus (NOVA_DAMAGE, KILL, invincible, passifs)

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (144) | Non : elle part de la branche de la 144. |
| Dépend de | 141, 142 |
| Couloir | FSC — livre et faisceau |
| Priorité | P3 (audit des effets, question 25) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur l'audit des effets (agent
d'audit), à la demande de l'éleveur (question 25), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi (lu par l'agent d'audit, mesuré sur l'archive)

- **Dégâts de zone et laser** : exacts sur une seule cible ; la case voisine n'est visée que si je serais dans la zone ou si la cible est
  cachée (`BookAim.triggered`), jamais à « portée + rayon » ; capsaicin (portée 0) jamais lancée. Mesuré : 29 des 1 206 lancers de zone ou de
  laser ont touché au moins 2 ennemis ; iceberg et rockfall : 5 sur 103.
- **NOVA_DAMAGE** (30 : alteration 53) absent des deux côtés ; **KILL** (16) et **ADD_STATE** invincible (59) : items hors marché (boss,
  supposé) ; **CRITICAL_TO_HEAL** (58, passif de unstable_destroyer, hors marché) : les effets passifs d'arme ne sont jamais lus.

## Travail demandé

1. **Mesurer d'abord** : lancers de zone de l'archive où une autre case visée aurait touché plus d'entités, et ce qu'elle aurait rapporté.
2. **Zone exacte** : un lancer de zone vaut la somme, sur toutes les entités de sa zone (prédicat de la fiche 141, facteur de zone du moteur),
   de ses effets sur chacune (ennemis, alliés, moi) ; la case visée est choisie parmi toutes celles dont la zone touche un ennemi. Coût mesuré,
   borne chiffrée si nécessaire.
3. **Effets rares** : NOVA_DAMAGE (vie max retirée, ≤ PV manquants, × science), KILL, état invincible (dégâts 0 sur une entité invincible),
   CRITICAL_TO_HEAL (effets passifs d'arme : fonction officielle de lecture des effets passifs à vérifier dans la documentation), lus des deux côtés.
4. Tests : iceberg visé sur une case voisine qui touche deux ennemis : la somme ; entité invincible : 0 ; garde : un seul ennemi, inchangé.
5. Banc de rejeu ; coût.

## Commits attendus

- `feat(livre): un lancer de zone vaut la somme sur toutes les entités touchées`
- `feat(livre): effets rares lus des deux côtés`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md`.

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
