---
id: "167"
titre: "Crédit d'un boost posé sans tir possible : la probabilité mesurée que le premier tir tombe pendant sa durée"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [123, 166]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 167 · Crédit d'un boost posé sans tir possible : la probabilité mesurée que le premier tir tombe pendant sa durée

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `idleBoostCredit` (`BeamVariants.ts`), `IDLE_BOOST_SHOT_WEIGHT` (`BeamTypes.ts`) et, si besoin, son appel dans `BookBeam.ts` ; la 223 (en même temps) touche `advanceSteps` (`BookEnemyModel.ts`). |
| Dépend de | 123 (boost crédité au-delà de l'horizon), 166 (dernière fiche du couloir) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (relecture du 5 décembre : passivité d'ouverture et boosts posés trop tôt ; décision de l'éleveur : « valeurs mesurées ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. La valeur n'est **gardée que si la validation croisée par version la confirme**. Pas de
déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par le stratège, à relire) : `idleBoostCredit` (`BeamVariants.ts`) place le premier tir au tour s = ⌈(distance − mes PM − portée
  max) / (mes PM + ses pas)⌉, les deux camps avançant de tous leurs PM, et crédite 0,75 × (durée − s) × gain. Le 0,75 (`IDLE_BOOST_SHOT_WEIGHT`,
  `BeamTypes.ts`) est repris des autres crédits de tours futurs, jamais mesuré pour cet usage ; aucun coût de recharge n'est compté. Le crédit ne
  s'applique que si le faisceau s'arrête au niveau 1 et qu'aucun tir n'est possible (`BookBeam.ts`) ; le plan vide valant 0, tout crédit positif
  fait poser le boost.
- **Mesuré par le stratège** (archive des versions 9 à 20, 5 décembre) :
  - premier tir de Kassbi dès le tour 2 selon la distance de départ : 49 % de 18 à 22 cases, 25 % de 23 à 27, 7 % à 28 et plus ; la formule
    place ce contact au tour 2 jusqu'à 28 cases (déduit) ;
  - protéine de Kassbi au tour 1 : 17 lancers, tous quand le faisceau s'est arrêté au niveau 1, aucun dans les 19 tours 1 qui atteignent la
    profondeur 2 ou 3 ; hors combats internes (15 lancers) : couvre le premier tir 7 fois, expire puis redevient prête 4 fois, expire et reste en
    recharge au premier tir 4 fois (55384938, 55389283, 55393315, 55408639 ; environ 187 dégâts perdus, déduit) ;
  - AIcoleek : protéine au tour 1 expirée 16 fois sur 36, en recharge au premier tir 5 fois ;
  - le niveau 1 au tour 1 est devenu rare depuis la garde de la version 15 (Kassbi 3 tours sur 11, GrosPoivreau 0 sur 18, Poireautecteur 4 sur 6) ;
    en version 20, Kassbi a posé la protéine dans ses 3 tours 1 au niveau 1 (55408639, 55408641, 55408642).
- Scripts du stratège (hors dépôt) : `depth.py`, `opening2.py`, `turns_all.py` dans le dossier `recul` du scratchpad (chemin dans le bloc commun).

## Travail demandé

1. **Mesurer d'abord** (archive des versions J9 à 20, tous nos poireaux) : la probabilité que le premier tir tombe au tour t (t = 1, 2, 3…), selon
   la distance de départ, mes PM et ceux de l'ennemi, et la portée de mes armes ; et pour chaque boost (protéine, motivation, casque…) la part des
   premiers tirs couverts, tombés après expiration pendant la recharge, ou après le retour de la puce.
2. **Variante** : crédit = gain × Σ_t P(premier tir au tour t) × (tirs couverts par le boost posé maintenant) − gain × P(premier tir pendant la
   recharge après expiration), avec les probabilités mesurées (table par distance ou modèle lisse appris), à la place de 0,75 × (durée − s).
   Le stratège estime pour Kassbi en moyenne +0,2 × gain environ, négatif au-delà de 23 cases (déduit, à remesurer). Comparer par validation
   croisée par version (dégâts réellement gagnés par le boost contre crédit, intervalle par bootstrap) contre la règle actuelle. Garder si la
   validation confirme ; sinon le dire, et proposer en dernier recours la règle « pas de crédit d'un boost seul au niveau 1 » comme variante à
   mesurer de la même façon (ce n'est pas un seuil : c'est le crédit 0).
3. **Coder seulement ce qui est gardé**, avec un test de régression qui échoue sans le changement : tour 1, distance 25, 7 PM, ennemi à 4 PM non
   observé, faisceau coupé au niveau 1 : la protéine n'est plus posée ; à 18 cases, elle l'est toujours.
4. **Docs** : `docs/strategies.md` (crédit des boosts), `docs/observation-et-faisceau.md` si le journal change ; une ligne au ChangeLog
   (condenser, ne jamais relever un budget).
5. **Banc de décision** `--from` l'état de départ sur les combats des versions 20, 15 et 11 : tours 1 changés, boost posé ou non, PT employés.

## Commits attendus

- `feat(livre): …` avec `Version:`, `Stratégie:` (crédit avant et après, tours changés) et `Tests:`.

## Hors périmètre

- L'avance d'un ennemi non observé (fiche 223, en même temps) ; les crédits des boosts au-delà de l'horizon quand un tir existe (123) ; les
  profils ; le repli gelé.

## Critères de fin

- Mesure, validation croisée avec intervalle, valeur gardée ou écartée avec la raison ; `npm run typecheck` et `npm test` passent ; banc
  présenté.
- Indicateurs en combat : boosts du tour 1 expirés ou en recharge au premier dégât (Kassbi 4 sur 15, AIcoleek 5 sur 36), en baisse ; PT
  employés au tour 1 sans perte de dégâts au premier tir.
