# Plan de bataille — IA Kassbi

Ce dossier est le résultat de l'étude du 29 novembre 2026 (code au commit `791ed05`) : un rapport, un contrat commun et
167 fiches de tâche. Chaque fiche peut être transmise telle quelle à un agent, avec `CONTRAT.md`.

| Fichier | Rôle |
|---|---|
| [00-rapport.md](00-rapport.md) | Ce que l'étude a trouvé, avec ce qui est mesuré, déduit ou supposé |
| [CONTRAT.md](CONTRAT.md) | Règles communes à toutes les fiches : à donner à chaque agent avec sa fiche |
| [DECISIONS.md](DECISIONS.md) | Les questions que seul l'éleveur peut trancher, avec la recommandation de l'étude |
| [ORCHESTRATION.md](ORCHESTRATION.md) | État d'avancement, questions en attente, et comment lancer et intégrer une fiche |
| `outils/` | Scripts de l'orchestrateur : table des fiches, index, contrôle, résolution des conflits, scripts de workflow |
| `NN-*.md`, `1NN-*.md`… | Une fiche par tâche |
| [sondes/](sondes/README.md) | Scripts de vérification de l'étude, gardés comme points de départ (non maintenus) |

Dossier temporaire : à supprimer quand le plan est soldé, avec l'exception `refactoring/` de `.claude/hooks/guard-docs.mjs`.

## Mode d'emploi

**Une seule règle de parallélisme.** Les fiches sont rangées par couloir. Un couloir traite une fiche à la fois ; les couloirs
avancent en parallèle. Les fiches de préparation (01 à 07) se développent toutes en parallèle.

```
Préparation   01  02  03  04 ► 05  06  07
                  │              │
                  └──────┬───────┘     02 (journal) et 06 (document de stratégie) ouvrent les couloirs
                         │
                         ├─► FSC  livre et faisceau     101 ► 102 ► 103 ► 104 ► 105 ► 106 ► 107 ► … ► 120
                         ├─► ENN  ennemi et danger      201 ► 202 ► 203 ► 204 ► 205 ► 206 ► 207
                         ├─► EQP  équipe, bulbes, tour  301 ► 302 ► 303 ► 304 ► 305     306 ► 307     308 (ébauche)
                         └─► REP  repli gelé            401
```

- **« Dépend de »** ne liste que les vrais préalables. Une fiche peut partir dès qu'ils sont intégrés et que son couloir est libre.
- **Dans un couloir**, prendre la fiche de plus petit numéro dont les préalables sont intégrés. Une fiche qui attend des combats
  ou une décision de l'éleveur libère son couloir (c'est le cas de 302 après son premier commit, et de 304 après sa passe 1).
- **« // précédente »** répond à « puis-je lancer cette fiche pendant que la précédente tourne ? ».
- **02 et 06 d'abord.** 02 ajoute des lignes de journal dans un fichier de chaque couloir. 06 restructure `docs/strategies.md`,
  que toutes les fiches modifient et qui est à 250 lignes sur 250 : sans elle, chaque rebase est en conflit.
- **Fiches qui touchent un autre couloir** : 106 (EQP), 109 (EQP), 114 (ENN), 116 (ENN et EQP), 120 (ENN), 202 (FSC), 204 (FSC et REP), 207 (FSC), 303 (ENN), 304 (FSC), 305 (ENN et FSC), 306 (ENN et FSC), 307 (FSC). Leur en-tête (`autres_couloirs`) et leurs « Critères de fin » le disent.
  Elles se développent en parallèle, mais s'intègrent quand l'autre couloir n'a rien en cours d'intégration.
- L'intégration se fait une fiche à la fois (rebase, puis `npm run typecheck` et `npm test`), voir `CONTRAT.md` section 3.
- Les questions ouvertes sont dans [DECISIONS.md](DECISIONS.md) et dans chaque fiche (`decision_eleveur: oui`).

**Moteur et niveau de réflexion.** Ce sont des recommandations, à passer telles quelles à l'outil qui lance l'agent
(`model` et `effort`).

| Moteur | Quand |
|---|---|
| Sonnet | Tâche bornée, correction décrite presque ligne par ligne, tests fournis |
| Opus | Changement exact de modèle ou de performance, avec équivalence à prouver |
| Fable | Score du faisceau, architecture, plusieurs fichiers en interaction, ou décision à prendre sur des mesures |

Réflexion : `low`, `medium`, `high`, `xhigh`. En cas de doute, monter d'un cran plutôt que descendre : une erreur dans
`BookBeam.ts` coûte des combats.

**Agents du dépôt.** Sauf mention contraire : `developpeur` pour écrire, puis `testeur` pour valider. Le `stratege` ne sert
qu'aux fiches qui lisent des combats (01, 116, 304).

**Priorités.** P1 : à faire d'abord, le constat est mesuré ou la correction est sûre. P2 : après les premières mesures.
P3 : à décider sur mesures, gain non démontré.

**Tailles.** S : moins d'une demi-journée d'agent. M : une journée. L : plusieurs sessions.

## Fiches

### Préparation — mesure, outillage, documents

| Fiche | Tâche | Priorité | Moteur | Réflexion | // précédente | Dépend de | Taille | État |
|---|---|---|---|---|---|---|---|---|
| [01](01-archive-et-combats-de-reference.md) | Rattraper l'archive et jouer les combats de référence | P1 | Sonnet | `low` | — | — | S | fait (partie B couverte par les jalons J1 à J9.3 : 1 207 combats archivés) |
| [02](02-instrumentation-des-operations.md) | Journaliser le coût de l'observation, du tour de bulbe et des phases non comptées du faisceau | P1 | Opus | `medium` | oui | — | S | fait |
| [03](03-fightsummary-bulbes-et-bilan-par-poireau.md) | FightSummary : tours de bulbe lus correctement et bilan séparé par poireau | P1 | Sonnet | `high` | oui | — | S | fait |
| [04](04-banc-de-rejeu-des-decisions.md) | Banc d'essai hors ligne : rejouer les décisions des combats archivés | P1 | Fable | `high` | oui | — | L | fait |
| [05](05-banc-de-cout-en-operations.md) | Mesurer le coût en opérations hors ligne et retirer les aides de mesure mortes | P2 | Opus | `high` | non | 04, 02 | M | fait |
| [06](06-strategies-md-lisible-et-a-jour.md) | Rendre `docs/strategies.md` lisible, à jour, et modifiable par plusieurs fiches à la fois | P1 | Opus | `high` | oui | — | L | fait |
| [07](07-tests-des-constantes-non-figees.md) | Figer par des tests les seize constantes que rien ne protège | P2 | Sonnet | `medium` | oui | — | S | fait |
| [08](08-retrait-de-debugpause.md) | Retirer `debugPause`, qui n'a plus d'appelant | P2 | Sonnet | `medium` | oui | 05 | S | fait |
| [09](09-condenser-observation-et-faisceau.md) | Condenser `docs/observation-et-faisceau.md` pour redonner de la marge à son budget | P1 | Sonnet | `high` | non | 06 | S | fait |
| [10](10-combats-lus-depuis-hq.md) | Combats lus depuis HQ : copie temporaire non suivie, chemin réglable pour le banc et le résumé, combats des tests en fixtures | P1 | Opus | `high` | oui | 04, 05 | M | fait (intégrée, c897804 + 22822e0 pagination : HqCopy.py, KASSBI_FIGHTS, 30 combats en fixtures ; banc identique archive/copie sur les 23 combats v9 ; l'archive Git reste le défaut) |

### Couloir FSC — livre et faisceau

| Fiche | Tâche | Priorité | Moteur | Réflexion | // précédente | Dépend de | Taille | État |
|---|---|---|---|---|---|---|---|---|
| [101](101-correctifs-surs-du-livre.md) | Quatre correctifs sûrs du livre (plan de soutien jeté, coupure avec bulbe, nom de groupe, pénalité de fuite) | P1 | Sonnet | `high` | oui | 02, 06 | S | fait |
| [102](102-rang-de-victoire-au-tour-joue.md) | Une mise à mort certaine du dernier ennemi passe devant toute autre étape | P1 | Fable | `high` | non | 101 | S | fait |
| [103](103-departage-des-etapes-gagnantes.md) | Entre deux étapes gagnantes, garder celle dont le jet minimal tue | P1 | Opus | `high` | non | 102 | S | fait |
| [104](104-perf-du-livre-trois-economies-exactes.md) | Trois économies d'opérations exactes dans le livre | P1 | Opus | `high` | non | 02, 06 | M | fait |
| [105](105-pt-pm-de-base-des-tours-simules.md) | Les tours simulés partent des PT et PM pleins, pas de ce qu'il me reste | P2 | Sonnet | `high` | non | 02, 06 | S | fait |
| [106](106-plan-vide-execute-sans-repli.md) | Quand le meilleur enchaînement commence par attendre, exécuter ce choix au lieu d'appeler le repli gelé | P1 | Fable | `high` | non | 102, 04 | M | fait |
| [107](107-budget-du-faisceau-garde-par-parent.md) | Budget du faisceau : garde par parent, niveau partiel gardé, fin de la règle des 30 % | P1 | Fable | `high` | non | 02, 06 | L | fait |
| [108](108-invocation-plafonnee-par-les-pv-ennemis.md) | La valeur d'une invocation dépend des PV qu'il reste aux ennemis | P1 | Opus | `high` | non | 102 | S | fait |
| [109](109-valeur-de-la-proteine-du-bulbe.md) | La protéine d'un bulbe vaut les dégâts que le chef prévoit vraiment | P1 | Fable | `high` | non | 108, 301 | L | fait |
| [110](110-suite-avec-le-meme-item.md) | « Achever puis entamer » : le même item peut servir sur la cible suivante | P2 | Opus | `high` | non | 02, 06 | S | fait |
| [111](111-seuil-de-pv-des-boosts-retire-du-livre.md) | Sous 50 % de PV, le livre examine de nouveau les boosts | P1 | Opus | `medium` | non | 107 | S | fait |
| [112](112-exactitude-du-livre-epee-large-et-bouclier.md) | Exactitude du livre : bonus de force de l'épée large, et mon bouclier qui n'est plus « consommé » | P2 | Opus | `high` | non | 02, 06 | M | fait |
| [113](113-soin-ennemi-sans-credit-des-pv-regagnes.md) | Contre un soigneur, le score compte la baisse nette des PV, pas les dégâts bruts | P1 | Fable | `high` | non | 102, 04 | M | fait (lecture a) ; baisse nette abandonnée (30/11) ; la suite est passée par 149 et 150 |
| [114](114-danger-des-tours-simules-qui-suit-l-ennemi.md) | Aux tours simulés, le danger de ma case suit la position simulée de l'ennemi | P2 | Fable | `xhigh` | non | 02, 06, 04 | L | fait |
| [115](115-eclaireur-d-approche.md) | Un candidat d'approche dans le faisceau quand aucun tir n'existe | P1 | Fable | `high` | non | 105, 107, 114 | M | fait |
| [116](116-perte-attendue-et-garde-letale.md) | Séparer la perte attendue de la garde létale, puis caler la fraction sur les combats | P1 | Fable | `xhigh` | non | 04, 01 | M | fait (passe 2 : perte attendue apprise par ennemi ; garde du tour joué à part) |
| [117](117-parents-adaptatifs.md) | Réinvestir les opérations libres : plus de parents développés par niveau | P2 | Fable | `high` | non | 107, 04 | M | caduque : sous la garde de temps (147), plus de parents coûteraient de la profondeur ; largeur par poireau à reprendre |
| [118](118-boucliers-adverses-duree-et-relance.md) | Aux tours simulés, le bouclier de la cible expire et se relance | P3 | Fable | `high` | non | 115 | L | fait |
| [119](119-probabilite-de-tuer-exacte.md) | Juger une mise à mort sur ses jets, pas sur la moyenne × 1,1 : la mise à mort sans marge qui finit le combat garde sa valeur | P1 | Opus | `xhigh` | non | 103, 118, 177, 178, 179, 180, 181, 182 | M | fait (intégrée e89bd03, non déployée ; version 40 = 119 + 185 + 186 si aucun signal rouge) |
| [185](185-une-mise-a-mort-vaut-pour-toute-l-equipe.md) | Une mise à mort vaut pour toute l'équipe : le score compte les dégâts que l'ennemi tué ne fera plus à nos autres entités | P1 | Opus | `xhigh` | non | 119, 128, 146, 176, 178, 179, 181, 184 | M | fait (intégrée bc05b36, non déployée : contre la version 39, ops +4,9 %, COUPURE +7,8 %, 6 mises à mort perdues dont 2 par la lecture prudente ; correction : fiche 186) |
| [186](186-version-40-sans-signal-rouge.md) | Version 40 sans signal rouge : coût de la chance de tuer et mises à mort sûres cédées à une tentative | P1 | Opus | `xhigh` | non | 119, 185 | M | fait (intégrée 59b2823, critère de coût non atteint : contre la version 39, ops +2,6 %, COUPURE +4,6 % ; P calibrée au tour joué, pas aux tours suivants ; seuil KILL_ODDS_FLOOR à remplacer par une borne exacte : fiche 187) |
| [187](187-cout-de-la-version-40.md) | Coût de la version 40 au niveau de la version 39, sans seuil sur la chance de tuer | P1 | Opus | `xhigh` | non | 119, 185, 186 | M | fait (intégrée 96a9790, close par l'orchestrateur : contre la version 39, ops +0,74 % (critère atteint), COUPURE +2,6 % (garde par parent : fiche 189), 55452514 T2 retrouvée, 55528903 T3 perdue par le budget) |
| [188](188-certitude-des-tours-simules.md) | Certitude des tours simulés : une mise à mort prévue un ou deux tours plus loin vaut ce qu'elle se réalise | P1 | Opus | `xhigh` | non | 119, 185, 186, 187 | M | fait (intégrée 85f6312 : c_k = 1 ; 0,79 ; 0,49 mesurés v15 à v39, validation croisée ; 55487810 T11 retrouvée ; contre l'état de départ : ops +0,66 %, COUPURE +8 ; 2 mises à mort immédiates perdues contre la v39 par la décote c_2, chaînes presque à égalité : 55528835 T7, 55452094 T5) |
| [189](189-garde-par-parent-du-faisceau.md) | Garde par parent du faisceau : développer autant de parents que le budget le permet, sans relever le budget | P1 | Opus | `xhigh` | oui | 187 | S | fait (intégrée 67f72ff : garde par parent sur le coût estimé du parent suivant, modèle en log validé par version ; sur la 187 : COUPURE 5 470 -> 5 304 (v39 5 330), ops +0,40 % ; 55528903 T3 toujours perdue, niveau 3 coupé par le plafond) |
| [190](190-une-cible-ratee-ne-vit-plus-qu-a-1-moins-p.md) | Une cible visée au jet incertain ne vit plus qu'à 1 − P : ce qu'on gagne encore sur elle aux tours suivants à ce poids | P1 | Opus | `xhigh` | non | 119, 177, 185, 186, 187, 188 | M | fait (intégrée aef92ec, déployée en version 41 avec la 193) |
| [191](191-ce-que-vaut-la-mort-d-un-ennemi.md) | Ce que vaut la mort d'un ennemi : les PV qu'il n'ôtera plus à mon équipe, mesurés | P1 | Opus | `xhigh` | oui | 177, 185 | M | fait (c564ff2, mesure seule : mort d'un poireau ennemi ≈ 160 + 0,19 × part au-delà de l'horizon, invocation ≈ 13 PV ; prototype M1 sur la v40 : 19 mises à mort perdues, 7 gagnées ; soins, boucliers et boosts donnés à son camp non mesurés : fiche 192) |
| [192](192-ce-qu-un-ennemi-donne-a-son-camp.md) | Ce qu'un ennemi donne à son camp au-delà de l'horizon (soins, boucliers, boosts) : la valeur de sa mort complétée, rejouée sur la 190 | P1 | Opus | `xhigh` | non | 177, 185, 190, 191 | M | fait (cdf223e, mesure seule : dons d'un poireau ennemi presque mort 275 PV au-delà de l'horizon (IC 117-507, 45 % d'un combat), d'une invocation 67 ; base complétée poireau 434 + 0,19 × part, invocation 74 + 0,53 × part ; banc sur la 190 : (b) espérance +4,40, 12 gagnées / 7 perdues ; (c) +5,08, 8 / 3 ; pertes voulues par la mesure ; question à l'éleveur) |
| [193](193-prime-de-mise-a-mort-sur-la-base-mesuree.md) | Prime de mise à mort d'un poireau ennemi sur la base mesurée : ce que sa mort épargne à l'équipe au-delà de l'horizon | P1 | Opus | `xhigh` | non | 177, 190, 191, 192 | M | fait (intégrée 748764e, version 41 avec la 190 : base 434 + 0,19 × part pour un poireau ennemi non dernier ; contre la v40 : 8 mises à mort gagnées, 3 perdues acceptées, ops +0,1 %, COUPURE 5 318 -> 5 322, bulbes sur poireaux 143 -> 143) |
| [194](194-cout-d-une-mise-a-mort-a-portee.md) | Coût d'une mise à mort à portée : préparation et niveau 1 du faisceau dans les combats réels de la version 40 | P1 | Opus | `xhigh` | oui | 186, 187, 189, 190, 193 | M | fait (intégrée 4dabfcc, déployée en version 42, tag leek-20261208-2043) |
| [195](195-une-victoire-presque-sure-vaut-la-victoire.md) | Une victoire presque sûre vaut la victoire : le monde gagné d'une tentative sur le dernier ennemi | P1 | Opus | `xhigh` | oui | 119, 181, 186, 190, 193 | M | fait (9903945, mesure seule : prototype W perd 2 mises à mort et tente des victoires à P faible depuis des cases à risque ; en attente, piste « meilleure étape qui ne gagne pas + mise à mort ») |
| [196](196-poison-pose-dans-la-limite-letale.md) | Le poison déjà posé compte dans la limite létale du tour joué | P1 | Opus | `high` | oui | 150, 181 | S | fait |
| [197](197-base-de-la-prime-d-un-poireau-faible.md) | Base de la prime d'un poireau ennemi faible : la constante 434 surpaie-t-elle un ennemi qui frappe peu ? | P1 | Opus | `xhigh` | non | 191, 192, 193, 196 | M | fait |
| [203](203-budget-d-un-poireau-a-un-million.md) | Budget d'un poireau à 1 M d'opérations : tours perdus de Poireautecteur, plafond de la carte entre deux ennemis | P2 | Opus | `xhigh` | oui | 199 | M | fait |
| [204](204-poison-pose-credit-symetrique.md) | Poison posé : crédit symétrique entre l'antidote, la victoire et la mort de l'empoisonneur | P1 | Opus | `xhigh` | non | 196, 201 | M | fait |
| [120](120-valeur-des-bulbes-ennemis.md) | Donner une valeur à la mort d'un bulbe ennemi au lieu de l'exclure des cibles | P3 | Fable | `xhigh` | non | 109, 119, 04 | L | remplacée par la 160 |
| [121](121-exactitude-generique-des-items.md) | Exactitude pour tout item du jeu : poison, critique, plancher, vol de vie, mes boucliers coup par coup, grands livres | P2 | Opus | `xhigh` | non | 112 | L | 6 commits sur 7 faits |
| [122](122-victoire-avec-bulbes-ennemis.md) | La victoire est reconnue quand le dernier poireau ennemi meurt, même si ses bulbes vivent | P1 | Opus | `high` | non | 102 | S | fait |
| [123](123-boost-credite-au-dela-de-l-horizon.md) | Un boost est crédité sur tous les tours qu'il couvre, même au-delà de l'horizon du faisceau | P2 | Opus | `xhigh` | non | 105, 111 | M | fait |
| [124](124-valeur-complete-de-l-invocation.md) | Valeur complète de l'invocation : protéine prévue, leurre et réinvocation | P2 | Opus | `xhigh` | non | 109, 123 | M | fait |
| [125](125-exactitude-de-mes-propres-tirs.md) | Exactitude de mes propres tirs : effets sur le lanceur, cibles des effets, vulnérabilité que je pose | P2 | Opus | `xhigh` | non | 121 | M | fait |
| [126](126-marche-vers-la-portee-de-soin.md) | La marche d'un poireau qui soigne vise aussi la portée de ses soins | P1 | Fable | `high` | non | 307 | M | fait |
| [127](127-marche-hors-de-la-zone-des-coffres.md) | La marche vers la zone de tir contourne la zone d'un coffre vivant | P1 | Opus | `high` | non | 307, 126 | S | fait |
| [128](128-mes-coups-de-zone-sur-mes-allies.md) | Mes coups de zone comptent les dégâts qu'ils font à mes alliés | P1 | Opus | `high` | non | 125, 213 | M | fait |
| [129](129-tours-mortels-selon-le-profil.md) | Le risque de mourir est un coût du score, pesé par la survie du profil, et non un tri avant le score | P1 | Opus | `xhigh` | non | 128, 310 | M | fait |
| [130](130-poireautecteur-boosts-zone-et-soin-de-soi.md) | Poireautecteur : ses boosts valent ses dégâts prévus, sa zone de soutien ne garde que l'aide possible, son soin de soi est juste | P1 | Opus | `xhigh` | non | 126, 129 | M | fait |
| [131](131-tir-perdu-avec-la-perte-apprise.md) | Avec la perte attendue apprise, une chaîne qui tire ne perd plus devant une fuite sans tir | P1 | Opus | `xhigh` | non | 116 | S | fait |
| [132](132-cout-de-mort-d-un-bulbe.md) | Un bulbe ne meurt plus pour rien : sa mort coûte ce qu'il vaut encore | P1 | Opus | `xhigh` | non | 129, 131 | M | fait |
| [133](133-valeur-du-second-bulbe.md) | Un deuxième bulbe vaut aussi son soin selon le besoin restant, et son caillou après le bouclier de la cible | P2 | Opus | `xhigh` | non | 124, 309, 132 | S | fait |
| [134](134-decoupage-des-gros-fichiers-du-livre.md) | Découper les gros fichiers du livre (BookBeam, BookPlanner, CombatBook) en modules de 50 Ko au plus | P1 | Opus | `high` | non | 133 | L | fait |
| [135](135-garde-de-budget-du-livre.md) | La garde de budget du livre contrôle chaque étape et réserve la fin du tour | P1 | Opus | `xhigh` | non | 134 | M | fait |
| [137](137-progres-pese-par-zone.md) | Le progrès en marche est pesé par zone : chaque pas compte vers ce que chaque zone rapporte | P1 | Opus | `xhigh` | non | 126, 312, 135 | M | fait |
| [138](138-progres-sur-une-etape-qui-tire.md) | Le progrès compte aussi sur une étape qui tire : à score égal, Kassbi ne recule plus après ses tirs sans raison | P1 | Opus | `xhigh` | non | 137 | S | fait |
| [139](139-cout-du-niveau-1-par-cible.md) | Le coût du niveau 1 quand des invocations presque mortes deviennent des cibles : mesurer par cible, puis réduire sans changer le choix | P1 | Opus | `xhigh` | oui | 135, 137 | M | fait |
| [140](140-zone-de-tir-par-ennemi.md) | Une zone de tir par ennemi visé, pesée par le meilleur tir sur lui : reculer loin de la vraie cible coûte des pas | P1 | Opus | `xhigh` | non | 137, 138, 139, 314 | M | fait |
| [141](141-lancer-legal-et-cibles-exactes.md) | Lancer légal et cibles exactes : un seul prédicat dit où un item se lance et quels effets atteignent quelle entité | P1 | Opus | `xhigh` | non | 140 | L | fait |
| [142](142-soins-vie-et-protections-selon-le-moteur.md) | Soins, vie et protections selon les formules du moteur : un seul lecteur, pour moi, mes bulbes, mes alliés et l'ennemi | P1 | Opus | `xhigh` | non | 141 | L | fait |
| [143](143-effets-de-caracteristique-sur-la-duree.md) | Effets de caractéristique sur la durée : entraves, libération, antidote et boucliers d'arme, lancés et lus | P2 | Opus | `xhigh` | non | 141, 142 | L | fait ; puces sans dégâts lancées par moi reprises par la 152 |
| [144](144-deplacements-par-effet.md) | Déplacements par effet : saut et attraction, lancés par moi et attendus de l'ennemi | P2 | Opus | `xhigh` | non | 141 | M | fait ; mon grappin repris par la 152 |
| [145](145-zone-multi-cibles-et-effets-rares.md) | Un lancer de zone vaut la somme sur toutes les entités de sa zone ; effets rares lus (NOVA_DAMAGE, KILL, invincible, passifs) | P3 | Opus | `high` | non | 141, 142 | M | fait ; effets rares de l'ennemi repris par la 152 |
| [150](150-letalite-apprise.md) | Létalité apprise : le coût de mort d'un tour vaut la probabilité mesurée d'y mourir, puis le danger d'un soigneur n'est réduit qu'une fois | P1 | Opus | `xhigh` | non | 129, 131, 132, 149 | L | fait (déployée : version 1, leek-20261203-2311) |
| [154](154-groupe-sans-candidat.md) | Un groupe sans candidat ne fait plus planter la recherche du livre | P0 | Opus | `high` | oui | 139, 147 | S | fait (déployée : version 1, leek-20261203-2311) |
| [151](151-les-sorties-comptent.md) | Les sorties comptent : la case finale du dernier tour simulé vaut aussi la perte attendue de sa meilleure sortie, et un bulbe paie la sortie qu'il ferme à son chef | P1 | Opus | `xhigh` | non | 116, 150, 154, 308 | L | en cours : terme du dernier niveau fait (17fdbdd), non intégré (tours cibles inchangés, +3,6 %) ; suite : 155 |
| [155](155-repli-qui-regarde-sa-sortie.md) | Le repli regarde sa sortie : la case de repli de chaque groupe d'actions vaut aussi la perte de sa meilleure sortie, et un bulbe paie la sortie qu'il ferme à son chef | P1 | Opus | `xhigh` | non | 151, 152, 153 | L | close : repli repris par la 158 (intégrée), bulbe par la 317 ; patch 155-repli-sortie.patch |
| [156](156-fin-du-combat-au-tour-64.md) | Fin du combat au tour 64 : le faisceau s'arrête au dernier tour et note la feuille sur l'issue (victoire, nul, mort) | P1 | Opus | `xhigh` | oui | 150, 152, 153 | L | fait (déployée : version 3, leek-20261204-1053) |
| [158](158-repli-a-deux-candidats.md) | Repli à deux candidats : au tour joué, chaque groupe d'actions garde sa case de repli et gagne la case de meilleure sortie ; le score choisit | P1 | Opus | `xhigh` | oui | 152, 155, 156, 157 | L | fait (intégrée, 139592e : version 2 22/440 et J9.2 10/594 tours changés, replis en coin 1 -> 0, +3 %, profondeur 3 -4,6 points) |
| [159](159-carte-coupee-le-livre-joue.md) | Carte de danger coupée : le livre joue quand même, une case non lue prend le danger le plus fort lu à la limite de la carte | P1 | Opus | `xhigh` | non | 147, 154, 156, 158 | M | fait (intégrée, fa8e3c7 : 21 refus de J9 à v3 rejoués, 0 plan B, danger final 9 370 -> 3 985 ; carte complète 0 tour changé) |
| [160](160-bulbes-de-soutien-ennemis.md) | Bulbes de soutien ennemis : un bulbe qui a lancé un effet sur un ennemi de l'état devient une cible, et sa mort retire ce qu'il a lancé | P1 | Opus | `xhigh` | non | 118, 149, 152, 157, 158, 159, 218 | L | fait (intégrée, 77462ca : v3 16/286, v2 16/444, d4edf84 44/594 tours changés ; 0 tir sur un bulbe sans effet ; tours à bulbe de soutien +23,6 %) |
| [161](161-temps-reel-du-tour.md) | Temps réel du tour : moins de travail non compté dans les boucles chaudes, pour pouvoir relever la garde de temps | P1 | Opus | `xhigh` | non | 147, 160 | L | fait (intégrée, 9d48101 : opérations -2,1 % au poireau, -9 % aux bulbes, 0 tour changé ; temps Node inchangé, garde laissée à 4 M ; c2, vie max lue une fois, abandonné) |
| [162](162-fuite-sans-tir-jugee-par-le-score.md) | Fuite sans tir : elle ne paie le tempo perdu que si tirer valait mieux que rester sans tirer | P1 | Opus | `xhigh` | oui | 139, 158, 160, 318 | S | fait (intégrée, 49790e4 : voie (a) ; banc v9 2/37 tours changés, les deux visés (danger 151 et 104 -> 0), v3 1/326, v2 1/444) |
| [163](163-cout-du-repli-a-deux-candidats.md) | Coût du repli à deux candidats : la lecture des sorties de la 158 ne mange plus les niveaux 2 et 3 | P1 | Opus | `xhigh` | oui | 107, 158, 161 | M | fait (intégrée, 92f1372 : 0 tour changé à horizon égal ; repli du niveau 1 -24 %, 3e tour simulé 62 -> 68 % pour Kassbi seul, modélisé ; pas de garde) |
| [164](164-cout-du-niveau-2-du-livre.md) | Coût du niveau 2 du livre : GrosPoivreau atteint la profondeur 3 sous la garde de 8 M | P1 | Opus | `xhigh` | oui | 147, 161, 163, 320, 321 | M | fait (intégrée, 875fb24 puis suite par la 165, 4f1f83b : GrosPoivreau niveau 2 -3,2 % puis -6,5 %, 0 tour changé) |
| [165](165-partie-commune-des-ensembles-d-aides.md) | Partie commune des ensembles d'aides : une étape lit une fois ce qui ne dépend pas des soins et boucliers essayés | P1 | Opus | `xhigh` | oui | 164, 146, 318, 320 | M | fait (intégrée, 4f1f83b : partie commune d'une étape lue une fois par combo relu, effet des soins mémoïsé ; GrosPoivreau niveau 2 -6,5 %, soutien -19,5 %, Kassbi +0,2 % ; 0 tour changé sur 514) |
| [166](166-carte-elargie-jamais-construite-pour-rien.md) | Carte élargie jamais construite pour rien : un poireau à 1 M d'opérations ne paie plus une carte de danger que le livre jette | P1 | Opus | `xhigh` | oui | 219, 164, 165 | S | fait (intégrée, 372254e : carte élargie coupée d'avance non construite ; 0 tour changé sur 449 ; Poireautecteur v20 : 8 des 17 cartes jetées évitées, plan none 3 -> 0 au banc ; reste : 5 à 9 cartes coupées en cours d'évaluation ; décision de l'éleveur : compter les coupures de Poireautecteur dans les combats de la version 22 avant toute carte élargie lue en partie) |
| [167](167-credit-d-un-boost-sans-tir-mesure.md) | Crédit d'un boost posé sans tir possible : la probabilité mesurée que le premier tir tombe pendant sa durée | P1 | Opus | `xhigh` | oui | 123, 166 | M | fait (intégrée, c45ba98 : crédit mesuré, M2 − règle actuelle −0,286 [−0,433 ; −0,117] ; banc officiel 0 changé ; niveau 1 : 8 tours 1 de Kassbi, protéines 13 -> 5 ; question à l'éleveur : couplage avec la protéine du bulbe, BookSummonValue) |
| [168](168-proteine-du-bulbe-apres-la-mienne.md) | Protéine du bulbe après la mienne : elle compte les tours que ma protéine ne couvre pas, au lieu de 0 | P1 | Opus | `xhigh` | non | 167, 133 | S | fait (intégrée, a5c8939 : protéine du bulbe après ma force boostée, comptée sur les tours que mon boost ne couvre plus ; banc 0 tour 1 changé, bulbe seul reste devant de 4,4 à 5,7 points ; questions : taux BULB_BEHAVIOR.boost 0,33 sur 10 bulbes, prix d'un bulbe ami dans friendsOf) |
| [169](169-taux-d-usage-de-la-proteine-du-bulbe.md) | Taux d'usage de la protéine du bulbe : remesuré sur l'archive, et non plus sur 10 bulbes | P1 | Opus | `xhigh` | non | 168, 124, 133 | M | fait (intégrée : taux 0,29 [0,23 ; 0,34] sur 404 premiers bulbes ; décision de l'éleveur : 0,33 gardé ; soin et caillou : fiche 171) |
| [170](170-prix-du-bulbe-ami-et-ma-force-boostee.md) | Prix d'un bulbe ami dans un coup de zone : sa protéine n'est plus retirée quand ma force est boostée | P2 | Opus | `high` | non | 169, 168, 132, 128 | S | fait (intégrée, cd45cc0, déployée en version 29 : prix d'un bulbe ami en zone, protéine gardée sous ma force boostée ; banc 0 tour changé ; suite : fiche 172) |
| [171](171-soin-et-caillou-du-bulbe-mesures.md) | Soin et caillou du bulbe : leurs taux d'usage mesurés sur l'archive, par type de bulbe | P1 | Opus | `xhigh` | non | 169, 124, 133, 309 | M | fait (intégrée, c584a38, déployée en version 29 : soin 0,48 -> 0,75 ; caillou par modèle, chétif 0,13 -> 0,04, rocheux 0,21 ; banc 27 tours changés sur 449 ; décisions de l'éleveur : moindres carrés comme règle d'estimation, un seul taux pour le rocheux, modèle de contact du chétif selon son rôle attendu des combats de la version 29) |
| [172](172-une-seule-lecture-d-un-bulbe-vivant.md) | Une seule lecture d'un bulbe vivant : son prix en zone et le coût de sa mort lisent les mêmes faits | P2 | Opus | `high` | non | 171, 170, 168, 132, 128 | S | fait (intégrée, 08e680c, déployée en version 30, leek-20261206-1037 : une seule lecture d'un bulbe vivant ; banc 1 tour changé sur 449) |
| [173](173-mort-de-mon-bulbe-a-mes-poids.md) | Mort de mon propre bulbe : comptée avec mes poids, comme l'aide qu'il m'apporte | P2 | Opus | `high` | non | 172, 132 | S | fait (intégrée, 88b9e9b, déployée en version 30, leek-20261206-1037 : mort de mon propre bulbe à mes poids ; banc 0 tour changé) |
| [174](174-promesses-d-ouverture-mesurees.md) | Promesses d'ouverture : les dégâts d'un tour simulé avant le premier coup comptent pour la part mesurée | P1 | Opus | `xhigh` | non | 167, 173, 214, 217, 223 | M | fait (intégrée, 94a2dda, déployée en version 32, leek-20261206-1206 : promesse au tour simulé 2, en ouverture et sans saut prêt, comptée × 0,595, IC95 [0,475 ; 0,728] ; banc 19 tours changés sur 816 ; décisions de l'éleveur : test 160 à mémoire forcée accepté, déployée avec l'annonce du profil, TURN_WEIGHTS et part par profil attendent les combats de la version 31) |
| [175](175-recul-exempte-par-un-soutien-qui-rapporte.md) | Recul sans tir : seul un soutien qui rapporte au score exempte de la pénalité de fuite | P1 | Opus | `high` | oui | 162, 130, 174 | S | fait (intégrée, 450af4d, déployée en version 33, leek-20261206-1500, par-dessus la 324 : un soutien n'exempte le recul sans tir que si l'étape le crédite ; banc 4 tours changés à mémoire fidèle, 55449964 T5 tire 357 ; coût +0,17 % ; décisions de l'éleveur : bouclier lu au tour joué seulement, à suivre en combat ; banc corrigé pour rejouer chaque poireau avec sa propre IA) |
| [176](176-vie-des-tours-simules-a-la-fraction-apprise.md) | Vie des tours simulés : la perte retranchée suit ce que l'ennemi prend vraiment, sans compter deux fois son coup | P1 | Opus | `xhigh` | non | 132, 143, 150, 221, 175, 324 | M | fait (intégrée, ffcd9a2, déployée en version 34, leek-20261207-1034 : PV des tours simulés à la perte attendue, biais −98 -> +5 ; banc v33 51 tours changés sur 1 276, dégâts +1,2 % relus par le stratège ; décisions de l'éleveur : survie du poireau aux tours simulés, fiche 178 ; fraction des bulbes, fiche 179 ; test 55183452 réécrit accepté, la 178 le reprend ; brief du stratège : 55449885 T6 correct, 10 des 14 tours plus faibles viennent de la recherche) |
| [178](178-survie-du-poireau-aux-tours-simules.md) | Ma vie a un prix pour un poireau aussi : après un tour mortel, les tours simulés suivants pèsent ma chance d'y être encore en vie | P1 | Opus | `xhigh` | non | 132, 150, 176 | M | fait (intégrée, c2c2636, déployée en version 35, leek-20261207-1228 : survie multipliée, poireau et bulbes, crédits d'invocation compris ; banc v33 classés 6/423 changés, +595, mortels 8 -> 9 accepté, bulbes mortels 768 -> 711 ; coût +202 opérations par tour ; questions tranchées par les recommandations : 55451887 T3 gardé (même coup sur la mémoire réelle), correction de protéine à a_k acceptée, 55452059 T2 et 55451489 T11 acceptés) |
| [180](180-diversite-du-faisceau-par-tour-1.md) | Le faisceau explore des tours 1 différents : un enchaînement gagnant en plusieurs copies ne cache plus les autres tours 1 | P1 | Opus | `xhigh` | non | 129, 176, 178 | M | fait (intégrée, 6681c1f, déployée en version 36, leek-20261207-1616 : selectNodes ne garde que la meilleure copie finie de chaque tour 1 ; banc v33 classés 2/423 changés, 55452070 T4 gagne au tour 3, 807,7 contre 701,7 ; COUPURE Kassbi 294 -> 297, pics inchangés ; questions tranchées par les recommandations : victoire plus tard acceptée quand le score le dit, 55452080 T4 laissé, diversité complète trop chère) |
| [181](181-tour-suivant-sur-deux-mondes.md) | Le tour simulé suivant est jugé sur deux mondes : l'ennemi touche, ou ne touche pas, au lieu d'une vie moyenne | P1 | Opus | `xhigh` | non | 150, 176, 178, 180, 221 | M | fait (intégrée, 8d5dc84, déployée en version 36, leek-20261207-1616 : deux mondes pour le tour simulé suivant du poireau ; Brier hors version 0,085 -> 0,065 ; banc v33 classés 15/423 changés, dégâts -1,1 %, équipe -1,6 %, acceptés par l'éleveur ; COUPURE 416 -> 419, pics inchangés, lu comme du bruit ; taille des fichiers : fiche 182 ; deux mondes pour les bulbes : mesurés dans la 179 (décision de l'éleveur)) |
| [182](182-decoupage-des-fichiers-du-faisceau-au-plafond.md) | Découper les fichiers du faisceau arrivés au plafond de 50 000 octets avant la prime de mise à mort | P1 | Opus | `high` | non | 134, 216, 181 | S | fait (intégrée, e37dd3f : BeamExpand, BeamTypes, BookPlanner et EnemyMemory découpés sous 40 000 octets ; banc 0 tour changé, rejeu complet 0 tour différent (poireaux et bulbes) ; +527 opérations par tour, +0,03 % ; questions tranchées par les recommandations : code de liaison et héritage EnemyAttribution acceptés (rejeu complet identique), pas de garde à 40 000 octets (la règle reste 50 000)) |
| [183](183-le-contact-d-un-bulbe-se-mesure.md) | Le contact d'un bulbe se mesure, et sa vie le lit : le chef n'invoque plus trop tôt, le bulbe vivant ne se croit plus déjà au contact | P1 | Opus | `xhigh` | non | 132, 171, 172, 177, 182 | M | fait (intégrée 69a2ae9, déployée en version 38, tag leek-20261207-2209 ; tests réécrits acceptés par l'éleveur) |
| [184](184-un-bulbe-garde-son-coup-de-grace.md) | Un bulbe garde son coup de grâce : les mises à mort perdues par la 179 se lisent terme par terme et se corrigent par le score | P1 | Opus | `xhigh` | non | 132, 176, 178, 179, 181, 183 | S | fait (diagnostic, aucun code : la chaîne qui tue garde sa valeur, la concurrente monte car la chance de mort simulée du bulbe se lit sur ses PV à sa fraction mesurée ; aucun terme à la mauvaise fraction ; manque au modèle : la valeur d'une mise à mort pour nos autres entités ; signal rouge de la 179 toujours allumé) |
| [179](179-fraction-de-perte-des-bulbes.md) | Nos bulbes savent ce que l'ennemi leur prend : leur perte attendue suit une fraction mesurée, non plus 0,5 du danger | P1 | Opus | `xhigh` | non | 132, 150, 176, 177, 178, 181, 183, 221 | M | fait (intégrée 4396678, déployée en version 39, tag leek-20261207-2249, malgré 3 mises à mort prévues perdues sur des invocations : décision de l'éleveur après le diagnostic de la 184) |
| [177](177-prime-de-mise-a-mort-sur-les-pv-de-la-cible.md) | Prime de mise à mort : les PV de la cible au poids du tour où elle meurt, sans payer le report des dégâts | P1 | Opus | `xhigh` | non | 119, 174, 176, 178, 180, 185, 186, 187, 188, 310, 319 | M | fait (relancée sur la v40, af84cb7 : règle d'arrêt, K 4 mises à mort perdues et 10 sûres devenues P, Kc 6 et 6 ; corrigés 54/35 et 53/29 ; deux défauts : type 1 base de la prime (7 tours), type 2 monde raté à poids plein (10 tours) ; fiches 190 et 191) |
| [152](152-puces-sans-degats-candidates.md) | Puces sans dégâts candidates : la libération (puis l'entrave pure et l'antidote) notée par ce qu'elle change aux tirs et au danger | P1 | Opus | `xhigh` | oui | 118, 143, 150 | L | fait (déployée : version 2, leek-20261204-0057 ; correction de diversité 5c6001f) |
| [147](147-garde-de-temps-par-tour.md) | Garde de temps par tour : rester loin des 5 s du moteur, quel que soit le plafond d'opérations | P0 | Opus | `xhigh` | non | 135, 146 | M | fait (déployée, leek-20261203-1634) |
| [148](148-soin-ennemi-qui-aurait-eu-lieu.md) | Le soin ennemi qui aurait eu lieu de toute façon ne retire rien à mes tirs : contre un soigneur blessé, tirer vaut plus qu'attendre | P1 | Opus | `xhigh` | non | 113, 116, 142, 147 | S | remplacée par la 149 (voies a et b arrêtées au banc) |
| [318](318-recharge-d-une-aide.md) | Recharge d'une aide : les aides d'allié comptent aussi aux tours simulés, et une puce lancée au tour joué paie l'aide que sa recharge empêche | P2 | Opus | `xhigh` | non | 146, 150, 153, 317, 160, 161 | M | fait (intégrée, 38834d2 : bulbes v3 76/882 tours changés, casques sur soi 10,1 -> 6,8 % ; poireaux v3 0/286 ; bulbes +12,7 % d'opérations ; reste : guardCredit lit le danger du tour de lancer pour ses deux phases) |
| [320](320-casque-reporte-de-tour-en-tour.md) | Casque reporté de tour en tour : chaque phase couverte par une protection est notée au danger de son propre tour | P1 | Opus | `xhigh` | oui | 146, 150, 153, 317, 318 | M | fait (intégrée, 8532514 : séries de tours vides avant une protection 8 -> 4 ; reste : phases couvertes sans escompte, protections posées tôt à 1re phase 0, 17 des 21 tours fidèles changés) |
| [321](321-phases-d-une-aide-escomptees-au-poids-de-leur-tour.md) | Phases d'une aide d'allié escomptées au poids de leur tour : poser maintenant ou plus tard pèse pareil pour un même tour couvert | P1 | Opus | `xhigh` | non | 146, 141, 318, 320 | S | fait |
| [329](329-motif-affiche-du-plan-ecarte.md) | Journal : le motif affiché du plan écarté est celui qui a décidé (total d'enchaînement), sa létalité en complément | P2 | Sonnet | `medium` | oui | — | S | fait (intégrée, 805a2cc : journal seul, motif du plan écarté avec le total d'enchaînement d'abord) |

### Couloir ENN — modèle de l'ennemi et carte de danger

| Fiche | Tâche | Priorité | Moteur | Réflexion | // précédente | Dépend de | Taille | État |
|---|---|---|---|---|---|---|---|---|
| [201](201-recharge-exacte-des-puces-ennemies.md) | Lire la recharge exacte des puces ennemies | P1 | Opus | `high` | oui | 02, 06 | S | fait |
| [202](202-perf-observation-memo-et-caches-d-items.md) | Deux économies exactes : soin attendu de l'ennemi mémorisé, caractéristiques d'items lues une fois | P1 | Opus | `high` | non | 02, 06 | M | fait |
| [203](203-pt-pm-force-courants-de-l-ennemi.md) | PT, PM et force de l'ennemi : la valeur courante moins les boosts qui expirent | P1 | Fable | `high` | non | 201 | M | fait |
| [204](204-degats-ennemis-exacts-dans-la-carte.md) | Carte de danger : vulnérabilité, poison des armes mixtes, puissance, force négative | P2 | Opus | `high` | non | 02, 06 | M | fait |
| [205](205-laser-ennemi-en-ligne-et-corps-du-tireur.md) | Le laser ennemi traverse les entités ; le tireur ne se bloque plus lui-même | P2 | Opus | `high` | non | 02, 06 | M | fait |
| [206](206-petites-exactitudes-de-la-carte.md) | Quatre petites exactitudes de la carte de danger | P2 | Sonnet | `high` | non | 02, 06 | M | fait |
| [207](207-perf-carte-coordonnees-et-zones.md) | Économies d'opérations de la carte : coordonnées en champs, zones à la demande | P3 | Opus | `high` | non | 05, 104 | M | fait |
| [208](208-degats-ennemis-sur-pv-et-par-cibles.md) | Carte de danger : dégâts selon les PV (LIFE_DAMAGE) et multipliés par le nombre de cibles | P2 | Opus | `high` | non | 204 | S | fait |
| [209](209-cout-du-soin-ennemi.md) | Le soin simulé d'un ennemi lui coûte des PT, donc des tirs | P1 | Opus | `xhigh` | non | 204, 113 | M | fait |
| [210](210-corps-bloquants-et-pm-ennemis.md) | Carte de danger : un corps que l'ennemi peut tuer ne protège pas, et ses puces de PM comptent | P1 | Opus | `xhigh` | non | 205 | M | fait |
| [211](211-soin-ennemi-borne-par-ses-pt.md) | Le soin attendu d'un ennemi est borné par ses PT | P2 | Opus | `high` | non | 209 | S | fait |
| [212](212-corps-qui-joue-avant-le-tireur.md) | Carte de danger : un corps qui joue avant le tireur ne lui bouche plus la vue | P1 | Opus | `xhigh` | non | 210 | M | fait |
| [213](213-camp-des-entites-et-battle-royale.md) | Le camp de chaque entité lu par le jeu, battle royale comprise | P2 | Opus | `high` | non | 208, 212 | M | fait |
| [214](214-deplacement-ennemi-selon-ses-approches.md) | L'ennemi simulé avance selon ses approches observées, pas selon son seul dernier tour | P1 | Opus | `xhigh` | non | 114, 123 | M | fait |
| [215](215-coups-de-zone-sur-mes-allies-voisins.md) | Un coup de zone ennemi qui me vise touche aussi mes alliés voisins : la carte le compte | P1 | Opus | `xhigh` | non | 208, 212, 213 | M | fait |
| [216](216-decoupage-des-gros-fichiers-de-la-carte.md) | Découper les gros fichiers de la carte et de la mémoire ennemie (ThreatMap, EnemyMemory) en modules de 50 Ko au plus | P1 | Opus | `high` | non | 215 | M | fait |
| [217](217-recul-de-l-ennemi-a-mon-approche.md) | L'ennemi simulé peut garder sa distance quand j'approche : deux mondes pesés par ce qu'il a fait | P1 | Opus | `xhigh` | non | 214, 216 | M | fait |
| [218](218-vol-de-vie-de-l-ennemi.md) | Vol de vie de l'ennemi : à la phase adverse simulée, l'ennemi qui me touche regagne ses dégâts × sagesse / 1000 et le soin de ses passifs | P1 | Opus | `xhigh` | oui | 121, 145, 149, 156, 157 | M | fait (intégrée, bba642a : version 3 8/286, version 2 17/444, J9.2 7/594 tours changés ; +0,14 % ; a priori du soin 0,55) |
| [219](219-cout-de-la-carte-de-danger-en-equipe.md) | Coût de la carte de danger en équipe : rendre à la recherche les opérations que la carte prend sous la garde de temps | P1 | Opus | `xhigh` | oui | 216, 147, 161 | M | fait |
| [220](220-perte-attendue-remesuree.md) | Perte attendue remesurée : les a priori de la fiche 116 face aux combats récents | P1 | Opus | `xhigh` | oui | 116, 149, 218 | M | fait (intégrée, d1e1f96 : a priori non contredits par la validation croisée, aucun changement de src/ ; Kassbi seul subi / prévu 1,16 à 200-500 d'exposition ; trois questions de modèle : perte brute, partage en équipe, phases pesées par l'exposition) |
| [221](221-modele-de-la-perte-attendue.md) | Modèle de la perte attendue : perte brute, part des tirs en équipe, phases pesées par leur exposition | P1 | Opus | `xhigh` | oui | 116, 220 | L | fait (intégrée, f51c993 : perte apprise avant les soins lus, équipe n^-0,4, rapport en PV a priori pesé 1 000 PV ; erreur par ennemi 96,06 -> 92,38, subi / prévu 1,19 -> 1,015 ; 11 tours changés sur 514, aucun plus offensif ; équipe sous 200 : 0,67, à suivre) |
| [222](222-fraction-de-perte-selon-l-exposition.md) | Fraction de perte selon l'exposition : une case très exposée n'est plus payée au taux d'un ennemi qui s'est retenu | P1 | Opus | `xhigh` | oui | 116, 220, 221 | L | fait (intégrée, 668afa2 : aucune variante confirmée par la validation croisée, src/ inchangé ; seul, la fraction réelle ne dépend pas de l'exposition ; décision de l'éleveur : attendre au moins 20 combats du code de la version 22, puis refaire la validation croisée avec et sans les phases où mon poireau meurt) |
| [223](223-avance-d-un-ennemi-pas-encore-observe.md) | Avance d'un ennemi pas encore observé : la part mesurée de ses PM, et non tous ses PM | P1 | Opus | `xhigh` | oui | 214, 217, 221 | M | fait (intégrée, dc39414 : règle « tous ses PM » gardée ; décisions de l'éleveur : erreur absolue gardée comme critère ; fiche « deux mondes pondérés » attendue des combats de 167 + 168) |
| [149](149-soigneur-ennemi-juste.md) | Soigneur ennemi juste : son soin appris, sa recharge et sa vitalité lues, son danger réduit une seule fois | P1 | Opus | `xhigh` | non | 113, 116, 142, 147 | L | fait (étapes 2, 3, 5 déployées) ; étape 4 reprise par la 150 |
| [157](157-trop-d-ennemis.md) | Trop d'ennemis : le livre garde les ennemis les plus dangereux comme cibles au lieu de rendre la main, et un bulbe n'est suspect que si son item explique la perte | P1 | Opus | `xhigh` | oui | 147, 152, 153 | M | fait (déployée : version 3, leek-20261204-1053) |

### Couloir EQP — équipe, bulbes et déroulé du tour

| Fiche | Tâche | Priorité | Moteur | Réflexion | // précédente | Dépend de | Taille | État |
|---|---|---|---|---|---|---|---|---|
| [198](198-convoitise-et-gain-de-pt.md) | Convoitise (item 120) : le livre crédite un gain de PT que le jeu ne donne pas | P1 | Opus | `high` | oui | — | S | fait |
| [199](199-cout-de-poireautecteur-en-equipe.md) | Coût de Poireautecteur en équipe et carte de danger à 5 ennemis | P1 | Opus | `xhigh` | non | 194, 198 | M | fait |
| [200](200-boosts-vises-sur-une-zone-ennemie.md) | Boosts visés : un boost brut multiplié par les cibles lancé sur une zone ennemie (Convoitise, Précipitation) | P2 | Opus | `high` | non | 198 | M | fait |
| [201](201-antidote-et-soins-poses-sur-moi.md) | Antidote et soins posés sur moi : retirer un poison sûr devient un candidat | P1 | Opus | `high` | oui | 196 | M | fait |
| [202](202-lancer-vise-forme-moins-chere.md) | Lancer visé d'un boost × cibles : la forme moins chère (option du raffinement) | P2 | Opus | `xhigh` | non | 200, 201 | M | fait |
| [301](301-arret-des-plans-du-chef-pour-les-poireaux.md) | Le chef ne calcule plus de plan complet pour un poireau allié | P1 | Fable | `high` | oui | 02, 06 | M | fait |
| [302](302-fin-de-la-cible-et-du-soutien-imposes.md) | Plus de cible ni de soutien imposés : le livre de chaque allié choisit | P1 | Fable | `high` | non | 301 | M | fait (commit 2 et retrait des options focus et allyAid, J6) |
| [303](303-budget-des-tours-de-bulbe.md) | Tour de bulbe : observation à la demande et plafond de carte relatif au compteur d'entrée | P1 | Opus | `high` | non | 301 | M | fait |
| [304](304-bulbes-plan-du-chef-ou-recherche-propre.md) | Bulbes : décider sur mesures entre le plan du chef et la recherche propre | P2 | Fable | `xhigh` | non | 303, 01, 101, 106 | M | fait |
| [305](305-nettoyage-du-code-d-equipe.md) | Supprimer le code d'équipe que plus rien n'appelle | P2 | Opus | `high` | non | 304, 302 | M | fait |
| [306](306-regles-du-tour-hors-score.md) | Trois règles du tour à remettre à leur place : salutation, fuite du coffre, compteurs de passivité et de duel | P1 | Sonnet | `high` | oui | 02, 06 | M | fait |
| [307](307-approche-passive-jugee-par-le-score.md) | L'approche passive n'écarte plus le livre : le score décide d'avancer | P1 | Fable | `xhigh` | non | 306, 115, 106, 401, 04 | L | fait |
| [308](308-coordination-legere-du-chef.md) | Le chef donne à chaque bulbe un objectif, choisi par le score, sans plan | P1 | Fable | `xhigh` | non | 304, 305, 309, 126, 310, 129 | L | fait |
| [309](309-bulbes-sans-contact-et-journal.md) | Un bulbe ne vaut ses dégâts qu'au contact ; un journal de bulbe plus court | P1 | Opus | `high` | non | 124, 304 | M | fait (commit 2, budget d'un tour de bulbe : cause non trouvée) |
| [310](310-niveaux-nommes-du-profil.md) | Les poids du profil s'écrivent par des niveaux nommés, lisibles par l'éleveur | P1 | Opus | `high` | non | 305 | S | fait |
| [311](311-proteine-du-bulbe-et-pt-epargnes.md) | La protéine d'un bulbe vaut les PT qu'elle épargne au chef qui comptait lancer la sienne | P1 | Opus | `high` | non | 308 | S | fait |
| [312](312-objectif-de-poireautecteur.md) | Poireautecteur reçoit lui aussi un objectif : soigner ou tirer, ses tirs nets des boucliers | P1 | Opus | `xhigh` | non | 308, 311, 302 | M | fait |
| [313](313-panne-too-much-ops.md) | Un dépassement d'opérations n'arrête plus l'IA jusqu'à la fin du combat | P1 | Opus | `max` | non | 304, 309, 132 | M | fait |
| [146](146-boucliers-et-vie-sur-un-allie.md) | Boucliers et vie max sur un allié ou un bulbe : des options notées par le score, la perte qu'elles évitent | P1 | Opus | `xhigh` | non | 141, 142, 145 | M | fait |
| [314](314-zone-soin-recu.md) | Kassbi blessé marche aussi vers la portée de son soigneur : une zone « soin reçu » dans sa marche | P1 | Opus | `xhigh` | non | 136, 137, 138 | M | fait |
| [315](315-cout-de-la-preparation-du-duo.md) | Préparation du livre moins coûteuse quand les corps alliés se multiplient, à résultat identique | P1 | Opus | `xhigh` | oui | 128, 136, 140, 147, 308 | M | fait (déployée : version 2, leek-20261204-0057 ; aucun changement de comportement) |
| [316](316-casques-des-bulbes.md) | Casques des bulbes : la part servie d'une protection vaut pour toute entité protégée, bulbe compris, et non plus pour un poireau seulement | P1 | Opus | `xhigh` | oui | 146, 153, 156, 157 | M | abandonnée : la mesure contredit la fiche (casques sur soi venus de la 150, 3 morts évitées pour 1,55 prévues) ; suite : recharge |
| [317](317-le-bulbe-paie-la-sortie-qu-il-ferme.md) | Le bulbe paie la sortie qu'il ferme : à son tour réel, une case finale qui retire une sortie à son chef coûte la perte attendue que le chef y gagne | P1 | Opus | `xhigh` | non | 155, 316 | M | fait (intégrée, 2e088d5 : cases de bulbe qui ferment la sortie du chef 78 -> 10 sur J9 à v2, 27 -> 7 sur v3 ; +17 600 ops par tour de bulbe) |
| [319](319-plus-de-niveaux-de-profil.md) | Plus de niveaux nommés pour chaque poids du profil, lisibles par HQ, sans changer aucun profil | P2 | Opus | `high` | oui | 310 | S | fait (intégrée, 8be88f5 : 5 à 7 niveaux par poids, lus par HQ ; aucun profil changé ; reste : commentaire de SURVIVAL, risque 0,24 remplacé par BULB_DEATH (150)) |
| [322](322-tourelle-ennemie-hors-du-plafond-de-cibles.md) | Tourelle ennemie hors du plafond de cibles : en équipe, quatre poireaux et leur tourelle ne renvoient plus le livre au plan B | P1 | Opus | `xhigh` | oui | 157 | S | fait (intégrée, 7d5a507 : tourelle écartée après les invocations ; v20 rejeu : 36 tours rendus au livre, GrosPoivreau 54 -> 80 % des PT ; décision de l'éleveur : lire les combats d'équipe de la version 22 avant toute fiche « victoire par la tourelle ») |
| [323](323-bulbes-ennemis-qui-frappent-nos-bulbes.md) | Bulbes ennemis qui frappent nos bulbes : une invocation qui a blessé notre camp devient la cible de nos bulbes | P1 | Opus | `xhigh` | non | 157, 160, 174, 302 | M | fait (intégrée, journal seulement : motif collatéral ; règle des cibles non codée, rappel 48,5 % sous la condition d'arrêt ; questions à l'éleveur) |
| [324](324-ordres-du-chef-a-chaque-bulbe.md) | Ordres du chef à chaque bulbe : le chef choisit par son score l'ordre de chacun de ses bulbes, bulbes ennemis compris | P1 | Opus | `xhigh` | non | 160, 302, 308, 323 | M | fait (intégrée, 401f4b8, déployée en version 33, leek-20261206-1500 : sous un ordre du chef, chaque bulbe tire sur l'ennemi que son score place devant, cible du chef d'abord ; banc 223 tours de bulbe changés sur 3 132, lancers sur bulbes ennemis 44 -> 211 ; décisions de l'éleveur : calcul au tour du bulbe gardé, critère « part de danger > 0 » accepté, baisse 497 -> 479 sur poireaux acceptable à suivre en combat, poireau suiveur inchangé) |
| [325](325-le-livre-du-bulbe-voit-les-cibles-de-son-ordre.md) | Le livre du bulbe voit toutes les cibles que son ordre compte : un ordre hors de portée ne laisse plus le bulbe inactif | P1 | Opus | `high` | oui | 160, 302, 324 | S | fait (intégrée, 158afbf, déployée en version 34, leek-20261207-1034 : le livre du bulbe voit tout ennemi que l'ordre compte ; banc 242 tours de bulbe changés sur 5 111, 149 inactifs tirent ; coût +17 % en test v33, +1,6 % en classé ; questions tranchées par le stratège sur les combats v34 et v35 : contactDamage « atteignable ce tour » non (aucun tir créé), coût du livre du bulbe non (14 à 19 % du plafond en médiane)) |
| [326](326-les-bulbes-visent-les-invocations-de-soutien.md) | Nos bulbes comptent aussi les invocations ennemies de soutien dont la mort a une valeur au livre | P1 | Opus | `high` | non | 160, 324, 325, 182 | S | fait (intégrée b47bf50, non déployée : inactifs devenus tirs 11 et 7, lancers sur invocations 187 -> 197, sur poireaux 196 -> 193, signal rouge ; cause : objectif sans portée) |
| [327](327-l-ordre-d-un-bulbe-lit-ce-qu-il-peut-toucher.md) | L'ordre d'un bulbe lit ce qu'il peut toucher ce tour : le poireau touchable garde son ordre face à une invocation hors de portée | P1 | Opus | `high` | oui | 324, 325, 326 | S | fait (intégrée c354bed, version 37 : lancers sur poireaux 196 -> 193 (326) -> 197, inactifs devenus tirs 20, coupures 48 -> 47, mises à mort prévues 46 -> 47 ; question 2 de la 326 mesurée, variante C2 non gardée) |
| [328](328-le-bulbe-paie-le-tir-qu-il-bouche.md) | Le bulbe paie le tir qu'il bouche : le chef publie la route de son prochain tour, une case finale de bulbe qui la ferme coûte les dégâts que le chef y perd | P1 | Opus | `xhigh` | oui | 317, 324 | M | fait (intégrée, c42b435 : routes du tour 2 fermées par nos bulbes 35 -> 14 sur v43 au rejeu, dégâts perdus 8 201 -> 2 043 ; ops du chef +1,2 %) |
| [153](153-aides-apprises.md) | Aides apprises : le crédit d'un casque ou d'un boost donné à un allié est multiplié par la part mesurée qui sert vraiment | P1 | Opus | `xhigh` | oui | 116, 146, 308, 312 | M | fait (déployée : version 2, leek-20261204-0057) |
| [136](136-soin-de-l-allie-dans-le-faisceau.md) | Le faisceau simule le soin d'un poireau allié soigneur : rester à sa portée vaut quelque chose | P1 | Opus | `xhigh` | oui | 312, 132 | M | fait |

### Couloir REP — repli gelé

| Fiche | Tâche | Priorité | Moteur | Réflexion | // précédente | Dépend de | Taille | État |
|---|---|---|---|---|---|---|---|---|
| [401](401-repli-gele-deux-correctifs.md) | Repli gelé : ne plus tirer des salves absorbées, et arrêter plus tôt le parcours de progression | P1 | Sonnet | `high` | oui | 06 | S | fait |

## Jalons de validation en combat

Aucun combat archivé ne porte le code actuel : sans jalons, les fiches s'empilent sans preuve. Le déploiement reste une
décision de l'éleveur (`déploie sur leek`).

| Jalon | Contenu | Ce qu'on regarde dans au moins 20 combats de Kassbi |
|---|---|---|
| J0 — base | 02, 03 et 06 (journal et documents, aucun changement de jeu), puis les combats de la fiche 01 | Lignes `[Observe] ops` et `[Bulb] ops` ; bilan par poireau ; combat d'éleveur Kassbi + Poireautecteur |
| J1 — sûr | 101, 102, 103, 201, 306, 401 | Plus de mise à mort certaine refusée ; plus de plan de soutien jeté ; danger non nul face à une puce prête ; plus de salve du plan B à 0 dégât ; 10 PT au tour 1 |
| J2 — équipe | 301, 302, 303 | Opérations du chef en équipe (96 % avant) ; tours de bulbe coupés ; combat d'éleveur rejoué |
| J3 — budget | 104, 105, 106, 107, 202, puis 111 | Part des tours à la profondeur 3 ; niveaux coupés et jetés ; tours finis par le repli gelé (3,6 % avant) ; boosts lancés sous 50 % de PV et coût de ces tours |
| J4 — ennemi | 203 seule | Kassbi devient moins prudent : dégâts subis par tour, cases finales, bilan |
| J5 — valeurs | 108, 109 | Part des protéines de bulbe suivies de dégâts (1 sur 9 avant) ; invocations lancées sur un ennemi presque mort |
| ensuite | P2 et P3, deux à quatre fiches par jalon | Indicateur écrit dans chaque fiche |

Règle : jamais deux changements tactiques larges dans le même jalon (106, 114, 203, 301 et 302, 307). Le banc de la fiche 04
permet de trier les réglages de recherche sans attendre un jalon.

## Décisions qui reviennent à l'éleveur

Quatre décisions bloquent le départ ; les 23 autres arrivent avec leur fiche. Liste complète et recommandations :
[DECISIONS.md](DECISIONS.md).

1. **Budget de `docs/strategies.md` (fiche 06).** Le contenu demande environ 357 lignes de 400 caractères pour un budget de
   250. Condenser fort, relever le budget, ou découper. Recommandation : découper, le repli gelé en annexe.
2. **Combats de référence (fiche 01).** Recommandation : archiver tout de suite ; déployer 02 et 03 (journal seul) ; puis jouer
   20 combats de Kassbi et un combat d'éleveur Kassbi + Poireautecteur.
3. **Architecture d'équipe (fiche 301).** Recommandation : aucun plan transmis entre poireaux, chacun cherche sur l'état réel.
4. **Rang « étape gagnante d'abord » (fiche 102).** Il est posé hors du score, comme le rang « mortel en dernier ».
   Recommandation : l'accepter, c'est la fin du combat et non un seuil.

## Écarté par la vérification

À ne pas refaire sans élément nouveau. Chaque ligne a été essayée ou mesurée pendant l'étude.

| Proposition | Pourquoi elle est écartée |
|---|---|
| Créditer les tours restants au nœud gagnant, ou donner une valeur finie à la victoire | 415 refus de victoire sur 577 subsistent ; change 3,6 % des états sans victoire et ajoute de l'exposition |
| N'appeler le repli que « si les tours simulés ont des dégâts » | Règle de plus à côté du score ; le repli n'a rien apporté dans les 7 tours concernés |
| Reporter les puces sur un autre ennemi quand la cible meurt trop tôt | 4 étincelles récupérables en 443 combats ; choisit une cible hors du score |
| Terme « leurre » dans la valeur d'une invocation | Deux combats, résultats contraires |
| Réserve d'opérations « bulbes » chez le chef | Aucune mesure ; attendre `[Bulb] ops` |
| Profondeur 4, plus de groupes raffinés, deux cases par groupe | Profondeur 4 change le modèle ; les deux autres mesurés à 0 % ou négatifs |
| Recalibrer seulement la marge de coût d'un nœud (0,55) | Il fallait 1,88 pour éviter la seule coupure récente ; c'est la garde par parent qui corrige |
| Messages d'« intentions » entre poireaux | Le contenu (cible, dégâts, case finale) est déjà visible au tour de l'allié |
| Compléter les contrôles de validité d'un plan reçu, réserver des cases | Grossit le message ; ne couvre pas les lignes de vue ; le plan reste périmé |
| Soin ennemi débité à la phase où il a lieu, pour la part que mon enchaînement a ôtée (11 décembre, brief du stratège sur les changements de cible en défaite) | Même écueil que la 148 : au rejeu v45 à v48.1 (1 777 tours), tirs au tour 1 801 → 669, dégâts prévus −19 %, 138 tours 1 sans tir, 31 tests rouges dont une mise à mort sûre ; une variante « seul le soin rendu possible par mes dégâts » reste à 801 → 754. Patch `outils/patches/205-soin-debite-a-sa-phase.patch` |
| « Le chef avance seul et meurt en premier » (constat sur 167 combats d'éleveur) | 156 combats d'éleveur v43 à v48 : même écart d'avance en victoire et en défaite, équipes groupées ou étirées à 46 % et 44 % de victoires ; qui meurt en premier suit l'écart de niveau (−20 à −24 contre −6 à −10) |
| Prime de concentration des tirs | Poids arbitraire ; la mise à mort plus proche est déjà dans le score |
| Progrès « au prorata des dégâts manquants », ou somme attaque + progrès | Nouveau terme heuristique ; récompense de rester près après un tir |
| Fonctions `cx(cell)` / `cy(cell)` globales | Ne rendent presque rien : il faut des champs sur nos entrées et des clés par `cell.id` |
| Ne calculer la carte du boost de PM que « si le niveau 1 ne donne aucun tir » | Règle à seuil qui retire une variante au faisceau |
| Attribuer une frappe à tous les ennemis à portée | Fabrique des frappes pour des bulbes inoffensifs |
| Couper le livre au-delà de 13 items | Retire le livre aux poireaux mieux équipés |
| Retirer l'approche passive avant que le faisceau sache avancer | Rouvre le cycle du combat 55039476 (64 tours, nul) ; 55085902 : aucun tir du livre en 22 tours. D'où l'ordre 115 puis 307 |
| Corriger seule la durée du boost d'un allié (durée − 1 devient durée) | Double une valeur déjà trop haute (81 devient 162 contre 29,6 pour le soin) : à faire avec la fiche 109 |
| Supprimer la fuite du coffre « pour gagner 44 dégâts » | Le gain venait d'une comparaison avec un monde sans coffre ; la suppression reste justifiée (fiche 306), pas le gain |

## Plus rien n'est différé pour cause d'équipement

Décision de l'éleveur (30 novembre 2026) : l'équipement change souvent, le code doit être exact pour tout item du jeu, sans
refactoring à chaque changement. Les défauts autrefois « latents avec l'équipement actuel » sont dans la fiche 121 (poison pur,
critique et plancher, vol de vie, mes boucliers coup par coup, livres de plus de 13 items, carte du boost de PM) et dans la fiche
112 (bonus de force d'une arme sur son lanceur).

Restent écartés, pour une autre raison que l'équipement :

| Défaut | Pourquoi on ne le traite pas |
|---|---|
| Progrès annulé dès le premier dégât | Jamais vu sur 1 238 plans ; la correction change le score de tous les tours à petit tir |
| Frappes non attribuées à plusieurs ennemis (posture) | Aucune API ne nomme l'auteur d'un coup ; 6 tours ennemis sur 4 624 changent |
