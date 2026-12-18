# Paliers des entraves et des buffs de PT et de PM

Le jeu décrit une entrave ou un buff par une fourchette, par exemple « ôte de 0,3 à 0,4 PT ». Ce document dit combien de magie ou de science il faut pour ôter ou donner vraiment 1, 2, 3 points. Les valeurs sont tirées du catalogue des armes et des puces que le jeu publie (`scripts/compat/catalogue-du-jeu.json`) ; `npm run paliers` régénère ce document.

## Comment le jeu calcule

- Le jeu tire un nombre au hasard, uniformément, dans la fourchette de l'objet. Il le multiplie par (1 + stat / 100), puis par 1,3 en cas de coup critique, puis par le facteur de zone. Il arrondit enfin à l'entier le plus proche : 0,5 donne 1.
- La stat est la **magie** du lanceur pour une entrave (puces violettes et armes qui entravent) et sa **science** pour un buff (puces bleues).
- Le facteur de zone vaut 1 sur la case visée, puis perd 0,2 par case de distance : 0,8 à une case, 0,6 à deux, 0,4 à trois.
- Une stat ne dépasse pas 960 (niveau 301). Une valeur au-delà est marquée « — ».
- Les buffs à valeur fixe (Bottes ailées, Bottes en cuir, Adrénaline, Motivation, Affranchissement) ne dépendent d'aucune stat : ils ne sont pas dans ce document.

## Lire un tableau

Chaque case donne deux stats : « possible dès / sûr dès ». La première est la stat à partir de laquelle un bon tirage atteint ce nombre de points. La seconde est la stat à partir de laquelle même le plus mauvais tirage l'atteint. Entre les deux, le résultat dépend du tirage ; au milieu, les deux valeurs sont à peu près équiprobables.

Exemple : le Ralentissement sur la cible, sans critique, affiche « 25 / 67 » pour 1 PM. Sous 25 de magie, il n'ôte rien. De 25 à 67, il ôte 0 ou 1 PM selon le tirage. À partir de 67, il ôte au moins 1 PM.

## Tableaux

### Katana

Entrave de PT : de 0,3 à 0,4 PT, multipliés par (1 + magie / 100) ; niveau 257, 7 PT, cumulable, 1 tour.

| Cas | 1 PT | 2 PT | 3 PT | 4 PT | 5 PT | 6 PT |
|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 25 / 67 | 275 / 400 | 525 / 734 | 775 / — | — | — |
| Cible au centre, critique | 0 / 29 | 189 / 285 | 381 / 542 | 574 / 798 | 766 / — | 958 / — |

### Bazooka au plutonium

Entrave de PT : de 1 à 1,3 PT, multipliés par (1 + magie / 100) ; niveau 169, 11 PT, cumulable, 2 tours.

| Cas | 1 PT | 2 PT | 3 PT | 4 PT | 5 PT | 6 PT | 7 PT | 8 PT | 9 PT | 10 PT | 11 PT | 12 PT | 13 PT | 14 PT | 15 PT | 16 PT | 17 PT | 18 PT |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 0 | 16 / 50 | 93 / 150 | 170 / 250 | 247 / 350 | 324 / 450 | 400 / 550 | 477 / 650 | 554 / 750 | 631 / 850 | 708 / 950 | 785 / — | 862 / — | 939 / — | — | — | — | — |
| Cible au centre, critique | 0 / 0 | 0 / 16 | 48 / 93 | 108 / 170 | 167 / 247 | 226 / 324 | 285 / 400 | 344 / 477 | 403 / 554 | 463 / 631 | 522 / 708 | 581 / 785 | 640 / 862 | 699 / 939 | 758 / — | 818 / — | 877 / — | 936 / — |
| Zone, distance 1, sans critique | 0 / 0 | 45 / 88 | 141 / 213 | 237 / 338 | 333 / 463 | 429 / 588 | 525 / 713 | 622 / 838 | 718 / — | 814 / — | 910 / — | — | — | — | — | — | — | — |
| Zone, distance 1, critique | 0 / 0 | 11 / 45 | 85 / 141 | 159 / 237 | 233 / 333 | 307 / 429 | 381 / 525 | 455 / 622 | 529 / 718 | 603 / 814 | 677 / 910 | 751 / — | 825 / — | 899 / — | — | — | — | — |
| Zone, distance 2, sans critique | 0 / 0 | 93 / 150 | 221 / 317 | 349 / 484 | 477 / 650 | 606 / 817 | 734 / — | 862 / — | — | — | — | — | — | — | — | — | — | — |
| Zone, distance 2, critique | 0 / 0 | 48 / 93 | 147 / 221 | 246 / 349 | 344 / 477 | 443 / 606 | 542 / 734 | 640 / 862 | 739 / — | 837 / — | 936 / — | — | — | — | — | — | — | — |
| Zone, distance 3, sans critique | 0 / 25 | 189 / 275 | 381 / 525 | 574 / 775 | 766 / — | 958 / — | — | — | — | — | — | — | — | — | — | — | — | — |
| Zone, distance 3, critique | 0 / 0 | 122 / 189 | 270 / 381 | 418 / 574 | 566 / 766 | 714 / 958 | 862 / — | — | — | — | — | — | — | — | — | — | — | — |

### Feu d'artifice

Entrave de PT : de 0,2 à 0,3 PT, multipliés par (1 + magie / 100) ; niveau 99, 8 PT, cumulable, 1 tour.

| Cas | 1 PT | 2 PT | 3 PT | 4 PT |
|---|---|---|---|---|
| Cible au centre, sans critique | 67 / 150 | 400 / 650 | 734 / — | — |
| Cible au centre, critique | 29 / 93 | 285 / 477 | 542 / 862 | 798 / — |
| Zone, distance 1, sans critique | 109 / 213 | 525 / 838 | 942 / — | — |
| Zone, distance 1, critique | 61 / 141 | 381 / 622 | 702 / — | — |
| Zone, distance 2, sans critique | 178 / 317 | 734 / — | — | — |
| Zone, distance 2, critique | 114 / 221 | 542 / 862 | — | — |
| Zone, distance 3, sans critique | 317 / 525 | — | — | — |
| Zone, distance 3, critique | 221 / 381 | 862 / — | — | — |

### Tranquillisant

Entrave de PT : de 0,5 à 0,6 PT, multipliés par (1 + magie / 100) ; niveau 65, 3 PT, non cumulable, 1 tour.

| Cas | 1 PT | 2 PT | 3 PT | 4 PT | 5 PT | 6 PT | 7 PT | 8 PT |
|---|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 0 | 150 / 200 | 317 / 400 | 484 / 600 | 650 / 800 | 817 / — | — | — |
| Cible au centre, critique | 0 / 0 | 93 / 131 | 221 / 285 | 349 / 439 | 477 / 593 | 606 / 747 | 734 / 900 | 862 / — |
| Zone, distance 1, sans critique | 5 / 25 | 213 / 275 | 421 / 525 | 630 / 775 | 838 / — | — | — | — |
| Zone, distance 1, critique | 0 / 0 | 141 / 189 | 301 / 381 | 461 / 574 | 622 / 766 | 782 / 958 | 942 / — | — |

### Somnifère

Entrave de PT : de 0,4 à 0,5 PT, multipliés par (1 + magie / 100) ; niveau 145, 5 PT, cumulable, 3 tours.

| Cas | 1 PT | 2 PT | 3 PT | 4 PT | 5 PT | 6 PT | 7 PT |
|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 25 | 200 / 275 | 400 / 525 | 600 / 775 | 800 / — | — | — |
| Cible au centre, critique | 0 / 0 | 131 / 189 | 285 / 381 | 439 / 574 | 593 / 766 | 747 / 958 | 900 / — |
| Zone, distance 1, sans critique | 25 / 57 | 275 / 369 | 525 / 682 | 775 / — | — | — | — |
| Zone, distance 1, critique | 0 / 21 | 189 / 261 | 381 / 501 | 574 / 742 | 766 / — | 958 / — | — |
| Zone, distance 2, sans critique | 67 / 109 | 400 / 525 | 734 / 942 | — | — | — | — |
| Zone, distance 2, critique | 29 / 61 | 285 / 381 | 542 / 702 | 798 / — | — | — | — |
| Zone, distance 3, sans critique | 150 / 213 | 650 / 838 | — | — | — | — | — |
| Zone, distance 3, critique | 93 / 141 | 477 / 622 | 862 / — | — | — | — | — |

### Hache

Entrave de PM : de 0,7 à 0,8 PM, multipliés par (1 + magie / 100) ; niveau 110, 6 PT, cumulable, 1 tour.

| Cas | 1 PM | 2 PM | 3 PM | 4 PM | 5 PM | 6 PM | 7 PM | 8 PM | 9 PM | 10 PM | 11 PM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 0 | 88 / 115 | 213 / 258 | 338 / 400 | 463 / 543 | 588 / 686 | 713 / 829 | 838 / — | — | — | — |
| Cible au centre, critique | 0 / 0 | 45 / 65 | 141 / 175 | 237 / 285 | 333 / 395 | 429 / 505 | 525 / 615 | 622 / 725 | 718 / 835 | 814 / 944 | 910 / — |

### Ralentissement

Entrave de PM : de 0,3 à 0,4 PM, multipliés par (1 + magie / 100) ; niveau 98, 3 PT, cumulable, 1 tour.

| Cas | 1 PM | 2 PM | 3 PM | 4 PM | 5 PM | 6 PM |
|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 25 / 67 | 275 / 400 | 525 / 734 | 775 / — | — | — |
| Cible au centre, critique | 0 / 29 | 189 / 285 | 381 / 542 | 574 / 798 | 766 / — | 958 / — |

### Boulet

Entrave de PM : de 0,4 à 0,5 PM, multipliés par (1 + magie / 100) ; niveau 184, 5 PT, cumulable, 2 tours.

| Cas | 1 PM | 2 PM | 3 PM | 4 PM | 5 PM | 6 PM | 7 PM |
|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 25 | 200 / 275 | 400 / 525 | 600 / 775 | 800 / — | — | — |
| Cible au centre, critique | 0 / 0 | 131 / 189 | 285 / 381 | 439 / 574 | 593 / 766 | 747 / 958 | 900 / — |
| Zone, distance 1, sans critique | 25 / 57 | 275 / 369 | 525 / 682 | 775 / — | — | — | — |
| Zone, distance 1, critique | 0 / 21 | 189 / 261 | 381 / 501 | 574 / 742 | 766 / — | 958 / — | — |
| Zone, distance 2, sans critique | 67 / 109 | 400 / 525 | 734 / 942 | — | — | — | — |
| Zone, distance 2, critique | 29 / 61 | 285 / 381 | 542 / 702 | 798 / — | — | — | — |

### Rage

Buff de PT : de 0,5 à 0,6 PT, multipliés par (1 + science / 100) ; niveau 226, 4 PT, non cumulable, 3 tours.

| Cas | 1 PT | 2 PT | 3 PT | 4 PT | 5 PT | 6 PT | 7 PT | 8 PT |
|---|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 0 | 150 / 200 | 317 / 400 | 484 / 600 | 650 / 800 | 817 / — | — | — |
| Cible au centre, critique | 0 / 0 | 93 / 131 | 221 / 285 | 349 / 439 | 477 / 593 | 606 / 747 | 734 / 900 | 862 / — |
| Zone, distance 1, sans critique | 5 / 25 | 213 / 275 | 421 / 525 | 630 / 775 | 838 / — | — | — | — |
| Zone, distance 1, critique | 0 / 0 | 141 / 189 | 301 / 381 | 461 / 574 | 622 / 766 | 782 / 958 | 942 / — | — |
| Zone, distance 2, sans critique | 39 / 67 | 317 / 400 | 595 / 734 | 873 / — | — | — | — | — |
| Zone, distance 2, critique | 7 / 29 | 221 / 285 | 435 / 542 | 648 / 798 | 862 / — | — | — | — |
| Zone, distance 3, sans critique | 109 / 150 | 525 / 650 | 942 / — | — | — | — | — | — |
| Zone, distance 3, critique | 61 / 93 | 381 / 477 | 702 / 862 | — | — | — | — | — |

### Fouet

Buff de PT : de 0,6 à 0,7 PT, multipliés par (1 + science / 100) ; niveau 119, 4 PT, non cumulable, 2 tours.

| Cas | 1 PT | 2 PT | 3 PT | 4 PT | 5 PT | 6 PT | 7 PT | 8 PT | 9 PT | 10 PT |
|---|---|---|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 0 | 115 / 150 | 258 / 317 | 400 / 484 | 543 / 650 | 686 / 817 | 829 / — | — | — | — |
| Cible au centre, critique | 0 / 0 | 65 / 93 | 175 / 221 | 285 / 349 | 395 / 477 | 505 / 606 | 615 / 734 | 725 / 862 | 835 / — | 944 / — |

### Bottes de sept lieues

Buff de PM : de 0,4 à 0,5 PM, multipliés par (1 + science / 100) ; niveau 203, 4 PT, non cumulable, 3 tours.

| Cas | 1 PM | 2 PM | 3 PM | 4 PM | 5 PM | 6 PM | 7 PM |
|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 25 | 200 / 275 | 400 / 525 | 600 / 775 | 800 / — | — | — |
| Cible au centre, critique | 0 / 0 | 131 / 189 | 285 / 381 | 439 / 574 | 593 / 766 | 747 / 958 | 900 / — |
| Zone, distance 1, sans critique | 25 / 57 | 275 / 369 | 525 / 682 | 775 / — | — | — | — |
| Zone, distance 1, critique | 0 / 21 | 189 / 261 | 381 / 501 | 574 / 742 | 766 / — | 958 / — | — |
| Zone, distance 2, sans critique | 67 / 109 | 400 / 525 | 734 / 942 | — | — | — | — |
| Zone, distance 2, critique | 29 / 61 | 285 / 381 | 542 / 702 | 798 / — | — | — | — |

### Accélération

Buff de PM : de 0,4 à 0,5 PM, multipliés par (1 + science / 100) ; niveau 143, 4 PT, non cumulable, 2 tours.

| Cas | 1 PM | 2 PM | 3 PM | 4 PM | 5 PM | 6 PM | 7 PM |
|---|---|---|---|---|---|---|---|
| Cible au centre, sans critique | 0 / 25 | 200 / 275 | 400 / 525 | 600 / 775 | 800 / — | — | — |
| Cible au centre, critique | 0 / 0 | 131 / 189 | 285 / 381 | 439 / 574 | 593 / 766 | 747 / 958 | 900 / — |
