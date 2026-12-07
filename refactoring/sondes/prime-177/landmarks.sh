#!/bin/bash
# Tours repères de la fiche 177 : lm/<combat>-<tour>-<nom>-<variante>.txt ; 2 processus node au plus.   ./landmarks.sh <liste> <variante>...
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f177
export KASSBI_FIGHTS=${KASSBI_FIGHTS:-/home/user/Leekwars-AIs/LWGarden/Data/hq-fights}
export WIDTH=1500
L=$1; shift
for v in "$@"; do while read id name round; do echo "$id $name $round $v"; done < $L; done |
  xargs -P 2 -L 1 bash -c 'node '$S'/probe.mjs '$S'/var-$3/dist $0 $1 $2 > '$S'/lm/$0-$2-$1-$3.txt 2>&1'
