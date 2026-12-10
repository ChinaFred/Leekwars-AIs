#!/bin/bash
# Fiche 203 : mesure des règles de budget à 1 M sur les combats de Poireautecteur à 1 cœur (v33 à v43) : côtés R (base), A (plafond entre deux
# ennemis), C0.30 à C0.70 (part de la carte), puis R à 40 M (décision d'un tour complet).
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f203
B=$D/builds
IDS=$(cat $D/ids1.txt)
SIDES=R=$B/R/dist-hi,A=$B/A/dist-hi,C30=$B/C0.30/dist-hi,C40=$B/C0.40/dist-hi,C50=$B/C0.50/dist-hi,C70=$B/C0.70/dist-hi
FIGHTS=$IDS VERSIONS=0 LEEKS=Poireautecteur JOBS=2 bash $D/benchside203.sh $SIDES $D/split1M.jsonl
FIGHTS=$IDS VERSIONS=0 LEEKS=Poireautecteur MAXOPS=40000000 JOBS=2 bash $D/benchside203.sh R40=$B/R/dist-hi $D/split40M.jsonl
echo done > $D/runsplit203.done
