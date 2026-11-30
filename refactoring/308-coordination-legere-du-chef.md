---
id: "308"
titre: "Le chef donne à chaque bulbe un objectif, choisi par le score, sans plan"
couloir: EQP
priorite: P1
moteur: fable
reflexion: xhigh
taille: L
depend_de: [304, 305, 309, 126, 310, 129]
parallele_avec_precedente: non
autres_couloirs: [FSC, ENN]
decision_eleveur: prise
etat: a-faire
---
# 308 · Le chef donne à chaque bulbe un objectif, choisi par le score, sans plan

| | |
|---|---|
| Moteur | **Fable** (lancée sur Opus `max` tant que le quota Fable est épuisé) |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (307) | Non : même couloir, une fiche à la fois. |
| Dépend de | 304, 305, 309, 126, 310, 129 |
| Couloir | EQP — équipe, bulbes et déroulé du tour |
| Priorité | P1 |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche réécrite par l'orchestrateur le 30 novembre 2026 (l'ébauche du même
numéro posait la demande), sur les décisions de l'éleveur ci-dessous, sans relecture contre le code par un tiers : relire chaque
emplacement cité.

## Décisions de l'éleveur (30 novembre 2026)

- Constat : « les bulbes se boostent eux-mêmes » ; un casque ou une protéine qu'un bulbe se lance ne vaut rien.
- Demande : à chaque tour, le chef (Kassbi) donne à **chaque bulbe** un objectif : « booste-moi », « soigne-moi », « soigne ou booste
  Poireautecteur », « tire sur l'ennemi ». Le bulbe calcule son tour pour remplir cet objectif.
- **Question 15, réponse (b)** : l'objectif est celui qui vaut le plus **selon le même score**, sans plan et sans seuil de distance ou
  de PV (règle d'or).
- **Et un poids de direction** : le bulbe ne reste pas trop loin, mais à plus d'une case des poireaux amis et des autres bulbes amis
  (« éclair actuellement »). L'orchestrateur lit cet écart comme la conséquence des items de zone : `flash` (éclair) a une zone de
  rayon 1 (`area` 3) et touche alliés et ennemis (cibles 31). Règle d'équipement de l'éleveur : l'écart vient de la zone des items en
  jeu, exacte pour tout item, et non d'une constante « 1 case ». Les fiches 215 (zone ennemie sur mes alliés voisins) et 128 (ma
  zone sur mes alliés) portent ce modèle ; cette fiche s'en sert.
- **Après l'analyse de J5.1 (question 16, réponse de l'éleveur)** : le stratège a montré qu'un objectif n'aurait changé aucun des cas
  mesurés (le livre du bulbe classait déjà le soutien devant ; la cause est le rang mortel, fiche 129). L'éleveur garde la
  coordination, sous cette forme : **l'ordre se combine avec le profil, il ne l'écrase pas** (« les ordres pourraient écraser ces
  poids ou s'y combiner ») : un ordre multiplie, pour ce tour et vers l'allié nommé, le poids du profil de l'action demandée ; sans
  ordre, le profil seul joue. L'ordre dit aussi ce que Kassbi a prévu (sa propre protéine, l'action de bulbe que sa chaîne suppose),
  pour que le bulbe ne la double pas. Le facteur de l'ordre est un niveau nommé (fiche 310), réglé à la main au départ puis mesuré.

## Ce qui est établi

- **Mesuré par l'orchestrateur** (lancers de puce d'un bulbe dont la case visée est la sienne) : J4 84 sur 646 tours de bulbe (64
  dans 55129193) ; J5.1 (`ad5441b`) 10 sur 294 (8 casques, 2 protéines), contre 115 bandages et protéines sur Kassbi et 21 sur
  Poireautecteur. Exemple : 55133582, actions 20 et 115 : `[Book] chosen: [500>500 - support:helmet dmg 0.0 heal 0.0 danger 0 s -1.3]`
  puis `… s 0.0` : une option à score nul ou négatif retenue.
- **Ce qui existe** : depuis la 304 (voie A), chaque bulbe cherche son plan dans son livre (`src/Team/BulbTurn.ts`, `planBeam`,
  poids `BULB_WEIGHTS`) ; le chef publie la cible désignée sur le tableau du module (`TeamOrders.ts` : `issueOrders`,
  `publishOrders`, lue par `followerFocus`) ; un bulbe joue juste après son invocateur (`getEntityTurnOrder`, fiche 212) ; la marche
  d'un soigneur vise la portée de soin d'un allié blessé ou exposé (fiche 126, `needyAllies`, `walkOf`) ; le caillou ne vaut qu'au
  contact (fiche 309).
- **Analyse de J5.1 par le stratège** : en cours au moment d'écrire ; ses cas (ce que chaque bulbe pouvait faire d'autre, la cause
  du choix à score nul) sont à reprendre dans l'étape 1.

## Travail demandé

1. **Mesurer d'abord** sur J4 et J5.1 : pour chaque tour de bulbe, l'action retenue, son score, et ce qu'un objectif aurait demandé
   (booster ou soigner Kassbi ou Poireautecteur, tirer) ; les tours où deux bulbes ont fait la même chose inutilement (deux protéines
   non cumulables) ; la cause d'une option à score nul ou négatif retenue plutôt que rien.
2. **Valeur de chaque objectif, sans plan** (pour choisir l'ordre de chaque bulbe). À la fin de son tour (ou au tour du bulbe, avec les mêmes données), le chef estime pour
   chaque objectif possible sa valeur avec les termes du score existant : booster un allié = gain de ses dégâts prévus (le crédit de
   boost des fiches 123 et 124) ; soigner un allié = PV manquants qu'il garde face au danger de sa case (perte attendue) ; protéger
   (bouclier) = perte attendue évitée ; tirer = dégâts du bulbe au contact. Pour tout item de soutien que le bulbe porte, exact par
   ses effets et cibles. Coût : quelques lectures par bulbe, aucune recherche.
3. **Un objectif par bulbe.** Les bulbes de la manche reçoivent des objectifs qui ne se doublent pas sans gain (une protéine non
   cumulable déjà prévue par un bulbe ne vaut plus rien pour le suivant). Publication sur le tableau du module, comme la cible
   désignée ; sans chef vivant ou sans tableau, le bulbe garde son comportement d'aujourd'hui.
4. **L'ordre se combine avec le profil.** Dans le livre du bulbe, l'ordre multiplie le poids du profil de l'action demandée vers
   l'allié nommé (`allyHeal`, `allyBoost`, ou `attack` vers la cible), pour ce tour seulement, par un facteur nommé (fiche 310) ;
   l'action reste jugée par le score (pas de filtre). Ce que Kassbi a prévu (sa propre protéine, ses tirs) entre dans la valeur : une
   protéine non cumulable que Kassbi lance lui-même vaut 0 pour le bulbe. Hors de portée, la marche vise la zone d'où l'action sera
   possible (même champ que la fiche 126). Proposer la valeur de départ du facteur et la mesure qui la fixera.
5. **Direction et écart.** Le progrès du bulbe vers la zone de son objectif est son « poids de direction ». L'écart avec les poireaux
   et bulbes amis vient du modèle de zone des fiches 215 et 128 (dégâts de zone ennemis et miens sur les entités amies voisines),
   s'il est intégré ; sinon, dire ce qui manque et ne pas poser de constante de distance.
6. **Journal** : une ligne courte par bulbe, `[Team] objective #bulbe: <objectif> #cible value v` (contexte essentiel de la 309).
7. **Coût** : mesurer par `bench:ops` et le rejeu instrumenté des tours de bulbe ; le dire.
8. Tests (`tests/team-bulbs.test.mjs` et un monde de combat) :
   - Kassbi blessé à portée de bandage, protéine de Kassbi prête : l'ordre du bulbe est celui qui vaut le plus, et le bulbe le
     remplit ;
   - Kassbi lance sa protéine lui-même ce tour : le bulbe ne lance pas la sienne sur lui ;
   - sans ordre : la décision est celle du profil seul (garde) ;
   - deux bulbes, une seule protéine utile : le second reçoit un autre objectif ;
   - objectif hors de portée : le bulbe marche vers sa zone, sans lancer d'option sans valeur ;
   - chef mort ou tableau absent : comportement d'aujourd'hui (garde) ;
9. Banc de rejeu sur `ad5441b`, `8423fa7`, `f877e74` (tours de Kassbi inchangés attendus, sauf l'effet des fiches 215 et 128).

## Commits attendus

- `feat(equipe): le chef donne à chaque bulbe l'objectif qui vaut le plus`
- `feat(bulbes): le bulbe remplit son objectif ou marche vers sa zone`

Documents : `docs/strategies.md` (Équipe et bulbes), `docs/observation-et-faisceau.md` (journal, tableau du module), une ligne par
commit dans `ChangeLog.md`.

## Hors périmètre

- Les objectifs de Poireautecteur (un poireau garde son livre ; fiche 302).
- Toute règle « si PV < x alors soigner » ou « rester à n cases » : seuil à côté du score, exclu par la réponse (b).
- Le modèle de zone lui-même (fiches 215 et 128) ; le rang mortel (fiche 129) ; Poireautecteur (fiche 130).

## Critères de fin

- Les chiffres de l'étape 1, avec leur étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 8, ceux qui doivent échouer sans le changement échouant.
- Les chiffres du banc et du coût.
- `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre en combat : lancers d'un bulbe sur lui-même (J5.1 : 10 sur 294), PT des bulbes employés utilement, soins et
  protéines reçus par Kassbi et Poireautecteur, objectifs remplis par tour.
