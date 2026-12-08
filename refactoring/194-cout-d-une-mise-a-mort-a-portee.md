---
id: "194"
titre: "Coût d'une mise à mort à portée : préparation et niveau 1 du faisceau dans les combats réels de la version 40"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [186, 187, 189, 190, 193]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 194 · Coût d'une mise à mort à portée : préparation et niveau 1 du faisceau dans les combats réels de la version 40

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : la 195 (valeur du monde gagné) tourne en parallèle, sur d'autres fichiers. |
| Dépend de | 186 et 187 (P lue une fois par état, borne au jet maximal), 189 (garde par parent), 190 et 193 (version 41) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : signal rouge de coût dans les combats réels v40, stratège de la session parallèle ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les fiches 186, 187 et 189. Pas de déploiement par l'agent.

## Ce qui est établi (journaux réels de 31 combats v40, `f3c318f`, copiés dans `LWGarden/Data/hq-fights`)

- **Kassbi en équipe** : niveau 2 sauté faute d'opérations 6 % des tours en v39 → **12,5 %** en v40 (16/274 → 19/152) ; profondeur 3 aux
  tours 6 à 15 : 48 % → 32 %. Kassbi seul : rien ne bouge. Le banc à état égal ne l'avait pas vu (COUPURE −0,2 %).
- Aux tours avec une tentative au tour joué (n = 21) : niveau 1 médian 1,57 M contre 1,22 M ; `prepare` 624 k contre 247 k.
- **55579830 T4** (Kassbi, duo) : `prepare 1319060` (59 343 au T3), niveau 1 à 2,56 M (`cand 1202998` contre 271 031), `skipped level 2:
  remaining ops 1205857 < 1894667`, tour fini à 75 % des ops.
- 17 % des marques `kill`/`win` des faisceaux ont p < 0,005 (affichées 0,00), dont 12 au tour joué : des mondes tués sont construits pour une
  contribution presque nulle.
- Un parent du niveau 2 coûte en médiane 0,58 × le nœud du niveau 1 hors repli (p75 0,90, p90 1,27) ; l'ouverture exige 1,0 × (fiche 189).
- **Tour coupé par le jeu** : 55580286 T2 (Poireautecteur, tournoi, 5 ennemis ; journal arrêté pendant la carte de danger ; au T1 `COUPURE
  [tactique] : données de la carte incomplètes` à 710 k / 1 M). 0 sur 78 combats en v39, 3 sur 43 en v38 : coût de la carte à 5 ennemis
  [supposé], pas un mécanisme v40.

## Travail demandé

1. **Profiler** sur l'état actuel (version 41) les tours repères (55579830 T4, et des tours d'équipe de Kassbi avec tentative) : ce qui coûte
   dans `prepare` et au niveau 1 quand une mise à mort est à portée (lectures de P, mondes tués et ratés, crédit d'équipe, part de la 193).
2. **Réduire sans changer les choix** : calculs partagés, lectures paresseuses, coupes exactes (une borne prouve qu'un monde ne peut pas
   changer le rang ou le score retenu). Aucun seuil sur P ni sur les opérations. Les choix du banc restent identiques, ou chaque écart est
   expliqué (budget).
3. **Garde par parent (189)** : comparer l'estimation au coût réel d'un parent du niveau 2 sur les journaux v40 ; corriger le modèle s'il
   surestime (mesure, validation croisée par version), sans seuil.
4. **Carte de danger à 5 ennemis** (55580286 T1-T2) : mesurer son coût et le réduire si possible ; sinon dire ce qu'il faudrait.
5. **Mesure** : banc de référence (v33 à v39, contre la version 41) et rejeu des combats v40 réels : ops moyennes, pics, niveau 2 sauté,
   profondeur, COUPURE, par poireau et seul/équipe. Les mises à mort au tour joué et les tirs des bulbes ne doivent pas bouger.
6. **Docs** : `docs/observation-et-faisceau.md` si le journal ou la recherche change, ChangeLog (condenser).

## Commits attendus

- `perf(livre): …` avec `Version:`, `Stratégie:` (avant/après au banc et sur les combats réels) et `Tests:` ; un commit par réduction.

## Hors périmètre

- Les valeurs du score (P, c_k, chance de vie, base de la prime, monde gagné : fiche 195) ; les poids de profil ; la courbe de mort d'un poireau
  et la part de la perte (session parallèle) ; le repli gelé.

## Critères de fin

- Kassbi en équipe : niveau 2 sauté et COUPURE au niveau de la v39 ou mieux, au banc et au rejeu des combats réels ; choix inchangés ;
  `npm run typecheck` et `npm test` passent ; empreintes sous Node 24 si elles changent ; documents au budget.
