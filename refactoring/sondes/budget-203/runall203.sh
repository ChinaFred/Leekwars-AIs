#!/bin/bash
# Fiche 203 : banc final, côtés R (72a54b9) et N (plafond de la carte avant chaque ennemi), tous nos poireaux, maximum réel de chacun :
# 1) combats v40 à v42 copiés + échantillon v43 (les 39 combats où Poireautecteur a 1 cœur) ; 2) banc v33 à v39 (comme f196/runall196.sh).
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f203
B=$D/builds
SIDES=R=$B/R/dist-hi,N=$B/N/dist-hi
V43=$(python3 -I -c "
import json, ast
d = json.load(open('$D/ids.json'))
print(','.join(sorted(f for k, v in d.items() for f in v if ast.literal_eval(k)[0] == 43 and ast.literal_eval(k)[2] == 1)))")
VERSIONS=40,41,42 FIGHTS=$V43 JOBS=2 bash $D/benchside203.sh $SIDES $D/r203.jsonl
VERSIONS=33,34,35,36,37,38,39 FIGHTS=55427139 JOBS=2 bash $D/benchside203.sh $SIDES $D/bench203.jsonl
echo done > $D/runall203.done
