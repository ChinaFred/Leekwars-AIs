---
id: "309"
titre: "Un bulbe ne vaut ses dégâts qu'au contact ; un journal de bulbe plus court"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [124, 304]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 309 · Un bulbe ne vaut ses dégâts qu'au contact ; un journal de bulbe plus court

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (308) | Non : même couloir, une fiche à la fois. |
| Dépend de | 124, 304 |
| Couloir | EQP — équipe, bulbes et déroulé du tour |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026 sur le brief du
`stratege` (analyse des combats de J4, faille 3), à la demande de l'éleveur, sans relecture contre le code par un tiers : relire
chaque emplacement cité.

## Mission

La valeur d'une invocation compte les dégâts du bulbe (le caillou) même quand aucun ennemi ne sera à sa portée : un bulbe de plus,
loin de tout, bat « rester ». En impasse, Kassbi empile les bulbes ; un tour de bulbe dépasse son budget d'opérations et le journal du
combat est plein avant la moitié. **Décision de l'éleveur (30 novembre 2026) :** ouvrir cette fiche, qui donne au caillou un modèle
de contact, sans limite du nombre de bulbes, et allège le journal des bulbes.

## Ce qui est établi

- **Combat 55129193 (J4, mesuré par le stratège).** Jusqu'à 8 bulbes vivants. Tour 49 : erreur `too_much_ops` au tour du bulbe #9
  (4e sur 8 bulbes vivants). Journal plein au tour 30 (445 674 caractères) : les tours 31 à 64 ne sont pas journalisés. 55129213 a
  frôlé le quota (434 592 caractères).
- **Journal** : les bulbes écrivent 3 114 caractères par tour en médiane (J3 : 1 712), soit 45 % du journal de J4 (mesuré).
- **Opérations des bulbes en J4** (mesuré) : fin de tour médiane 30 %, maximum journalisé 59,5 % ; médiane par rang dans la manche
  26 %, 30 %, 32 %, 33 %, 36 %, 39 %, puis 43 % au 7e bulbe ; recherche propre d'un bulbe environ 0,55 M. La tendance par rang
  n'explique pas le dépassement du tour 49 (déduit) : sa cause est inconnue.
- **Cause de l'empilement (vérifiée par le stratège).** `summonValue` (`src/Classes/Plannification/BookSummonValue.ts`) : le terme
  caillou (`stone`, `worth.pebble`) n'a pas de modèle de contact, contrairement à la protéine (fiche 124). Un 8e bulbe à plus de 15
  cases de l'ennemi vaut 8,8 points, plus que « rester » (0).
- **Risque mesuré** : les 24 bulbes valorisés au caillou seul ont soigné 1 494 PV ailleurs ; le modèle les sous-estime déjà de ce côté.

## Travail demandé

1. **Mesurer d'abord**, hors dépôt : pour chaque invocation de J4 et J3, la valeur de chaque terme (`summonValue`) et le premier tour
   où un ennemi a été à portée du bulbe ; la cause du dépassement du tour 49 de 55129193 (rejeu de ce tour si possible : quelle phase
   consomme, et pourquoi la garde de budget du bulbe ne l'a pas arrêté).
2. **Caillou au contact.** Le caillou ne compte qu'à partir du premier tour de bulbe où un ennemi est à sa portée (même modèle de
   contact que la protéine de la fiche 124, une seule règle pour les termes de dégâts). Les autres termes (soin, protéine, leurre)
   gardent leur modèle ; vérifier qu'ils ont chacun le leur. Aucune limite du nombre de bulbes : le score décide.
3. **Budget d'un tour de bulbe.** Corriger la cause trouvée à l'étape 1 pour qu'un tour de bulbe ne dépasse jamais son budget, par une
   garde exacte (lecture des opérations), pas par une limite sur le nombre de bulbes.
4. **Journal des bulbes.** Au tour d'un bulbe, ne journaliser que `[Book] chosen` et `[Bulb] … ops` (plus les erreurs) ; les lignes
   du faisceau restent pour Kassbi et Poireautecteur. Dire le gain en caractères par tour de bulbe.
5. **Coût** : mesurer par `bench:ops` et le dire.
6. Tests (`tests/team-bulbs.test.mjs` ou le fichier des tests de la fiche 124) :
   - 7 bulbes vivants, ennemi hors d'atteinte pendant 3 tours : le caillou du candidat « invoquer » vaut 0 (aujourd'hui 2,8 par tour
     de bulbe) ; échoue aujourd'hui ;
   - invocation au contact : valeur inchangée (garde) ;
   - journal d'un tour de bulbe : seulement les lignes gardées ;
   - si la cause du dépassement est reproduite : le tour de bulbe s'arrête sous son budget.
7. Banc de rejeu sur `8423fa7`, `f877e74` et `37e41a9` : invocations retirées ou gardées, et sens du changement.

## Commits attendus

- `fix(bulbes): le caillou d'un bulbe ne compte qu'au contact`
- `fix(bulbes): un tour de bulbe tient dans son budget` (si la cause est trouvée)
- `perf(journal): le tour d'un bulbe n'écrit que son choix et ses opérations`

Documents : `docs/strategies.md` (valeur de l'invocation), `docs/observation-et-faisceau.md` (journal), une ligne par commit dans
`ChangeLog.md`.

## Hors périmètre

- Toute limite du nombre de bulbes ou de la distance d'invocation : seuil à côté du score, interdit par la règle d'or.
- Le soin des bulbes sous-estimé (1 494 PV) : à mesurer, fiche à part si besoin.
- Le retrait du code mort des plans de bulbe (fiche 305).

## Critères de fin

- Les chiffres de l'étape 1, avec leur étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 6, le premier échouant sans le changement.
- Les chiffres du banc et du coût.
- `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre en combat : aucun `too_much_ops`, journal des bulbes sous 1 800 caractères par tour, aucun quota de journal
  atteint, nombre de bulbes vivants en impasse.
