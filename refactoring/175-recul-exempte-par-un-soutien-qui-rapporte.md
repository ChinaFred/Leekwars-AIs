---
id: "175"
titre: "Recul sans tir : seul un soutien qui rapporte au score exempte de la pénalité de fuite"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [162, 130, 174]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 175 · Recul sans tir : seul un soutien qui rapporte au score exempte de la pénalité de fuite

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Oui : lancée pendant la 324 (fichiers distincts : `BookBeam.ts` seul côté code). |
| Dépend de | 162 (fuite sans tir jugée par le score), 130 (soin de soi crédité), 174 |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (analyse des combats classés v32 de GrosPoivreau, 6 décembre ; décision de l'éleveur : ouvrir les trois fiches 175, 176, 177) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 162. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) : `penalizeFleeNoShot` (`src/Classes/Plannification/BookBeam.ts`, l. 57-79) retranche
  `FLEE_NO_SHOT_WEIGHT` × (dégâts du meilleur tir non létal) à une étape du tour 1 sans dégâts qui recule, **sauf** si elle lance un soin ou un
  bouclier (`step.supports.length === 0`, l. 73), un soutien d'allié ou une invocation, quelle que soit la valeur de ce lancer. Un PT n'a aucun
  prix dans le score : le soutien qui ne rapporte rien est gratuit et efface la pénalité. Documenté dans `BeamTypes.ts` (l. 58-64) et
  `docs/strategies.md` (« Fuite sans tir », l. 41).
- **Mesuré par le stratège** (rejeu instrumenté du build fc603c3, qui reproduit le choix réel sur 163 tours sur 163) :
  - 55449964 T5 (classé v32, perdu) : recul seul −543,6 (pénalité 531,6) ; recul + vaccine à PV pleins (soin crédité 0) −12,0, joué ;
    alternative stalactite + rockfall, 357 dégâts, non létale au tour joué. 55449964 T6 : l'armure (danger 230) évite 338 de pénalité.
  - Même forme dans les journaux v29, non rejouée : 55427108 T2 (casque à danger 0, tir non létal de 252) et 55427109 T23 (armure à danger 0).
  - Rejeu d'une variante proche (règles de fuite existantes) : un seul tour change en classé (55449964 T5 → 357 dégâts), aucun en test. La
    forme exacte proposée ci-dessous n'a pas été rejouée.
- Scripts du stratège (hors dépôt) : `replay.mjs`, `trace.py`, `clean.py`, `mkvar3.py`, `runvar.sh` et le dossier `instr/` dans le dossier
  `gp32` du scratchpad, copiés dans `refactoring/sondes/grospoivreau-v32/` (build `fc603c3` instrumenté par `instr-BookBeam.js.patch`) ; combat copié dans `LWGarden/Data/hq-fights/55449964`. Attention : dans un rejeu de
  variante, la fraction de perte apprise diverge dès le premier tour qui change ; ne compter que les tours d'avant.

## Travail demandé

1. Le soutien n'exempte la fuite que **s'il rapporte au score** de l'étape : soin crédité (`outcome.heal` > 0), bouclier lancé qui réduit le
   danger de la case finale, soutien d'allié ou invocation crédités (dire comment chacun se lit sur `TurnStep`). Aucun seuil : c'est le terme
   du score qui décide (règle d'or). Un soutien crédité 0 laisse la pénalité entière.
2. **Tests** qui échouent sans le changement : rejeu de 55449964 T5 (fixture comme `tests/fixtures/fights/55428082/`) : le recul + vaccine à
   PV pleins reçoit la même pénalité que le recul pur, et le plan joué tire ; test unitaire de `penalizeFleeNoShot` : soutien crédité 0 pénalisé,
   soin crédité > 0 exempté.
3. **Banc** `--from` l'état de départ sur les combats classés v32, v29, 20 et 15 et les combats de test v29 à v32 : tours changés, dégâts
   ajoutés, PT dépensés en soin et bouclier sans tir, coût en opérations.
4. **Docs** : `BeamTypes.ts` (commentaire de `FLEE_NO_SHOT_WEIGHT`), `docs/strategies.md` (« Fuite sans tir »), une ligne au ChangeLog (condenser,
   ne jamais relever un budget).

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (exemption avant/après, tours changés au banc) et `Tests:`.

## Hors périmètre

- La valeur de `FLEE_NO_SHOT_WEIGHT` ; la vie des tours simulés (176) ; la prime de mise à mort (177) ; le prix d'un PT ; le repli gelé.

## Critères de fin

- Tests de rejeu et unitaire ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc présenté.
- Indicateurs en combat : tours « recul + soutien sans valeur alors qu'un tir non létal existait » (v29 : 2 sur 15 combats ; v32 : 1 sur 4)
  → 0 ; part des PT en soin et bouclier sans tir (29 % en classés v32).
