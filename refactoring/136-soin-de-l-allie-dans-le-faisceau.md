---
id: "136"
titre: "Le faisceau simule le soin d'un poireau allié soigneur : rester à sa portée vaut quelque chose"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [312, 132]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 136 · Le faisceau simule le soin d'un poireau allié soigneur : rester à sa portée vaut quelque chose

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : couloir EQP, mais les fichiers touchés sont ceux du faisceau (`BeamNext.ts`, `BeamSummon.ts`) |
| Dépend de | 312, 132 |
| Couloir | EQP — équipe (fichiers du livre) |
| Priorité | P1 (J7) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J6.1, faille N2), à la demande de l'éleveur (question 21).

## Ce qui est établi (mesuré par le stratège)

- Kassbi blessé (50 PV manquants ou plus) et à plus de 10 cases de Poireautecteur (4 PM + bandage à 6) en fin de son tour : 12 tours sur 26
  en J6.1 (46 %), 29 sur 120 en J6, 37 sur 48 en J5.2. Kassbi sort lui-même de cette portée dans 5 de ses 40 tours en J6.1.
- **55167577 (défaite d'éleveur)** : distance Kassbi–Poireautecteur 15, 17, 16, 14, 12 aux tours 1 à 5 ; elle passe de 10 à 12 au T5 alors
  que Kassbi a 214 PV ; Poireautecteur, objectif `heal:bandage #0 value 102` aux T3 et T4, n'emploie aucun PT ; Kassbi meurt au T6 alors que
  BulbiwanKenobi était tombé à 80 PV : un bandage d'environ 50 PV aux T4 ou T5 le gardait en vie (déduit). Autres cas : 55167575 T9, 55167576
  T10, 55167578 T6.
- **Cause** : après mon tour, le faisceau ne simule que mes bulbes (`bulbsRound`, `BeamSummon.ts`, soin reçu) ; le tour d'un poireau allié
  soigneur n'y est pas : rester à sa portée ne vaut rien dans le score.

## Travail demandé

1. **Mesurer d'abord** sur les combats d'éleveur de J4 à J6.1 l'indicateur ci-dessus et les soins reçus de Poireautecteur.
2. **Soin d'un poireau allié dans `nextState`**, comme pour mes bulbes : si ma case finale est à sa portée (ses PM + la portée de sa puce de
   soin pur prête, ligne de vue depuis une case qu'il atteint, exact pour tout item de soin), je regagne min(PV manquants ; soin moyen × (1 +
   sagesse / 100)), pesé par la probabilité qu'il le fasse (mesurée sur l'archive : part des tours où il soigne Kassbi blessé à portée, dite
   comme telle) ; ce soin entre dans mes PV simulés des tours suivants et dans le coût de mort. Lecture des puces et de la sagesse de l'allié
   une fois par tour. Aucun seuil.
3. **Une seule règle** avec le soin de mes bulbes simulés si c'est possible.
4. Tests : état de 55167577 T2 : la case finale retenue reste à 10 cases ou moins de Poireautecteur, ou la ligne du faisceau montre le crédit de
   soin ; Kassbi seul : inchangé (garde) ; allié sans puce de soin : inchangé (garde).
5. Banc et rejeu instrumenté des combats d'éleveur (le banc ne voit pas les tours d'équipe ; outils du stratège) ; coût.

## Commits attendus

- `feat(livre): le faisceau compte le soin d'un poireau allié soigneur`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md`.

## Hors périmètre

- La garde de budget (fiche 135, FSC, en parallèle : `BeamSummon.ts` est touché par les deux : garde des unités ajoutées par la 135).

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc et rejeu ; `npm run typecheck` et `npm test`. Indicateurs : Kassbi blessé hors de portée de
  Poireautecteur (46 %), soin de Poireautecteur sur Kassbi par tour (9,6 PV).
