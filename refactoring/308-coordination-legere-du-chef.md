---
id: "308"
titre: "Coordination légère du chef : une intention d'équipe (attaquer, soigner, booster)"
couloir: EQP
priorite: P2
moteur: fable
reflexion: xhigh
taille: M
depend_de: [301, 302, 109]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: oui
etat: ebauche
---
# 308 · Coordination légère du chef : une intention d'équipe (attaquer, soigner, booster)

**Ébauche.** Cette fiche n'est pas prête à être transmise à un agent d'exécution. Elle pose la demande, les contraintes et les
pistes. La conception détaillée reste à faire, puis à valider par l'éleveur.

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (307) | Non : même couloir, une fiche à la fois. |
| Dépend de | 301, 302, 109, et un combat d'éleveur de référence |
| Couloir | EQP — équipe, bulbes et déroulé du tour |
| Priorité | P2 — après les premières mesures |
| Agents | passe 1 : conception (`stratege`), puis décision de l'éleveur ; passe 2 : `developpeur`, puis `testeur` |

## Demande de l'éleveur (30 novembre 2026)

Chaque poireau calcule son propre plan (fiche 301). L'éleveur veut garder une coordination venue du chef : que le chef indique
une intention, « attaque », « soigne » ou « booste ». Ce n'est pas urgent : la fiche vient après 301 et 302.

## Ce que l'étude a établi et qui sert ici

- Le canal fonctionne en combat réel (55086002) et ne coûte presque rien : `sendAll` 40 opérations, lecture 100 + 100 par message.
- Un message est effacé à la fin du tour de son destinataire. Un ennemi joue entre le chef et le suiveur : une consigne doit
  rester juste après ce tour ennemi. Une intention y résiste mieux qu'un plan détaillé, qui était périmé à la lecture.
- Un bulbe lit le tableau du module de son invocateur, sans message.
- La fiche 302 retire la cible imposée et le soutien imposé, parce que ce sont des filtres durs posés à côté du score.
- La fiche 109 fait garder par le chef les dégâts de son enchaînement retenu : une donnée déjà calculée, sans recherche de plus.

## Contraintes

1. **Règle d'or.** L'intention n'interdit rien et n'impose rien. Elle entre dans le score de l'allié comme une donnée.
2. **Aucune recherche de plus pour le chef.** L'intention se tire de son propre plan et de son état.
3. **Robuste.** Sans message, ou avec un allié d'un autre éleveur, le comportement est celui d'aujourd'hui.
4. **Mesurable.** Elle ne se juge que sur des combats d'éleveur, avant et après.

## Pistes, non tranchées

| Piste | Idée | Pour | Contre |
|---|---|---|---|
| A. Échelle de poids | « soigne » multiplie le poids du soin d'allié de celui qui reçoit, pour ce tour | Très simple | Un réglage par consigne à calibrer ; peut devenir une règle déguisée |
| B. Donnée du chef | Le chef dit ce qu'il va faire et ce qu'il risque : cible et dégâts prévus, PV attendus après le tour ennemi, tirs prévus au tour suivant. Le score de l'allié en tire seul la concentration, la valeur d'un soin ou d'un boost | Conforme à la règle d'or ; prolonge les fiches 109 et 302 | Plus de travail ; une prévision peut être fausse |
| C. Départage | À score presque égal, l'allié suit la consigne | Sans risque | Effet faible |

La piste B paraît la plus cohérente avec le reste du plan : le mot « attaque », « soigne » ou « booste » devient alors le
résumé lisible, dans le journal, de ce que les données du chef font ressortir. À confirmer par la conception.

## Questions à trancher avant d'écrire la fiche d'exécution

- Une intention pour toute l'équipe, ou une par allié ?
- Qui décide, et quand : le chef à la fin de son tour, à partir de quoi exactement (PV, danger de sa case finale, plan retenu) ?
- Combien de temps vaut-elle, et que fait l'allié quand l'état a changé entre-temps ?
- Que devient-elle quand le chef meurt ?
- Les bulbes la lisent-ils sur le tableau du module ?
- Quels indicateurs en combat : tirs concentrés sur une même cible, soins reçus par un allié en danger, boosts suivis de dégâts.

## Prochaine étape

Après l'intégration des fiches 301 et 302 et un combat d'éleveur de référence : une passe de conception (aucun code), qui
compare les pistes sur le code et rend une proposition chiffrée. L'éleveur choisit. La fiche d'exécution est écrite ensuite.
